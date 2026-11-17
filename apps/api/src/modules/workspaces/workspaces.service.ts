import { Injectable } from '@nestjs/common';
import { Workspace, WorkspaceRole as DbRole } from '@prisma/client';
import { WorkspaceMemberView, WorkspaceSummary } from '@duewise/shared';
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
}
