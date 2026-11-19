import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Workspace, WorkspaceRole as DbRole } from '@prisma/client';
import { AssignableRole, WorkspaceMemberView, WorkspaceSummary } from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { generateWorkspaceSlug } from './slug';
import { WorkspaceAccessService } from './workspace-access.service';

function toSummary(w: Workspace, role: DbRole): WorkspaceSummary {
  return {
    id: w.id,
    name: w.name,
    slug: w.slug,
    type: w.type,
    ownerId: w.ownerId,
    createdAt: w.createdAt.toISOString(),
    role,
  };
}

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
    private readonly audit: AuditService,
  ) {}

  async listForUser(userId: string): Promise<WorkspaceSummary[]> {
    const memberships = await this.prisma.workspaceMember.findMany({
      where: { userId },
      include: { workspace: true },
      orderBy: [{ workspace: { type: 'asc' } }, { joinedAt: 'asc' }],
    });
    return memberships.map((m) => toSummary(m.workspace, m.role));
  }

  async create(userId: string, name: string): Promise<WorkspaceSummary> {
    return this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name,
          slug: generateWorkspaceSlug(name),
          type: 'TEAM',
          ownerId: userId,
          members: { create: { userId, role: 'OWNER' } },
        },
      });
      await this.audit.record(
        {
          workspaceId: workspace.id,
          actorId: userId,
          action: 'workspace.created',
          entityType: 'Workspace',
          entityId: workspace.id,
          metadata: { name },
        },
        tx,
      );
      return toSummary(workspace, 'OWNER');
    });
  }

  async get(workspaceId: string, userId: string): Promise<WorkspaceSummary> {
    const membership = await this.access.requireMembership(workspaceId, userId);
    const workspace = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    return toSummary(workspace, membership.role);
  }

  async rename(workspaceId: string, userId: string, name: string): Promise<WorkspaceSummary> {
    const membership = await this.access.requireMembership(workspaceId, userId, 'ADMIN');
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
      const workspace = await tx.workspace.update({ where: { id: workspaceId }, data: { name } });
      await this.audit.record(
        {
          workspaceId,
          actorId: userId,
          action: 'workspace.renamed',
          entityType: 'Workspace',
          entityId: workspaceId,
          metadata: { from: before.name, to: name },
        },
        tx,
      );
      return toSummary(workspace, membership.role);
    });
  }

  async listMembers(workspaceId: string, userId: string): Promise<WorkspaceMemberView[]> {
    await this.access.requireMembership(workspaceId, userId);
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: true },
      orderBy: { joinedAt: 'asc' },
    });
    return members.map((m) => ({
      id: m.id,
      userId: m.userId,
      email: m.user.email,
      displayName: m.user.displayName,
      avatarUrl: m.user.avatarUrl,
      role: m.role,
      joinedAt: m.joinedAt.toISOString(),
    }));
  }

  /**
   * Adds an existing Duewise user to a team workspace (ADMIN or OWNER). There is no email
   * delivery in this release, so the person must already have signed up.
   */
  async addMember(
    workspaceId: string,
    actorId: string,
    email: string,
    role: AssignableRole,
  ): Promise<WorkspaceMemberView> {
    await this.access.requireMembership(workspaceId, actorId, 'ADMIN');
    const workspace = await this.prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
    if (workspace.type === 'PERSONAL') {
      throw new BadRequestException(
        'Personal workspaces cannot be shared. Create a team workspace instead.',
      );
    }

    // Limits probing for which email addresses have accounts.
    const recentAdds = await this.prisma.auditLog.count({
      where: {
        actorId,
        action: { in: ['workspace.member_added', 'workspace.member_add_failed'] },
        createdAt: { gte: new Date(Date.now() - 3_600_000) },
      },
    });
    if (recentAdds >= 30) {
      throw new HttpException(
        'Too many member changes. Please wait and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
    });
    if (!user) {
      await this.audit.record({
        workspaceId,
        actorId,
        action: 'workspace.member_add_failed',
        entityType: 'Workspace',
        entityId: workspaceId,
      });
      throw new NotFoundException(
        'No Duewise account uses that email. Ask the person to sign up first.',
      );
    }
    const existing = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: user.id } },
    });
    if (existing) throw new ConflictException('That person is already a member of this workspace.');

    const member = await this.prisma.$transaction(async (tx) => {
      const created = await tx.workspaceMember.create({
        data: { workspaceId, userId: user.id, role },
        include: { user: true },
      });
      await this.audit.record(
        {
          workspaceId,
          actorId,
          action: 'workspace.member_added',
          entityType: 'WorkspaceMember',
          entityId: created.id,
          metadata: { userId: user.id, role },
        },
        tx,
      );
      return created;
    });
    return toMemberView(member);
  }

  async updateMemberRole(
    workspaceId: string,
    actorId: string,
    memberId: string,
    role: AssignableRole,
  ): Promise<WorkspaceMemberView> {
    await this.access.requireMembership(workspaceId, actorId, 'ADMIN');
    const member = await this.findMember(workspaceId, memberId);
    if (member.role === 'OWNER') throw new ForbiddenException('The owner role cannot be changed.');
    if (member.userId === actorId) throw new ForbiddenException('You cannot change your own role.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.workspaceMember.update({
        where: { id: memberId },
        data: { role },
        include: { user: true },
      });
      await this.audit.record(
        {
          workspaceId,
          actorId,
          action: 'workspace.member_role_changed',
          entityType: 'WorkspaceMember',
          entityId: memberId,
          metadata: { from: member.role, to: role },
        },
        tx,
      );
      return toMemberView(updated);
    });
  }

  /** Admins can remove members; any non-owner can remove themselves (leave). */
  async removeMember(workspaceId: string, actorId: string, memberId: string): Promise<void> {
    const actor = await this.access.requireMembership(workspaceId, actorId);
    const member = await this.findMember(workspaceId, memberId);
    if (member.role === 'OWNER') throw new ForbiddenException('The owner cannot be removed.');
    const leaving = member.userId === actorId;
    if (!leaving && actor.role !== 'OWNER' && actor.role !== 'ADMIN') {
      throw new ForbiddenException('Only workspace admins can remove members.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.workspaceMember.delete({ where: { id: memberId } });
      await this.audit.record(
        {
          workspaceId,
          actorId,
          action: leaving ? 'workspace.member_left' : 'workspace.member_removed',
          entityType: 'WorkspaceMember',
          entityId: memberId,
          metadata: { userId: member.userId },
        },
        tx,
      );
    });
  }

  private async findMember(workspaceId: string, memberId: string) {
    const member = await this.prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!member) throw new NotFoundException('Member not found');
    return member;
  }
}

function toMemberView(m: {
  id: string;
  userId: string;
  role: WorkspaceMemberView['role'];
  joinedAt: Date;
  user: { email: string; displayName: string | null; avatarUrl: string | null };
}): WorkspaceMemberView {
  return {
    id: m.id,
    userId: m.userId,
    email: m.user.email,
    displayName: m.user.displayName,
    avatarUrl: m.user.avatarUrl,
    role: m.role,
    joinedAt: m.joinedAt.toISOString(),
  };
}
