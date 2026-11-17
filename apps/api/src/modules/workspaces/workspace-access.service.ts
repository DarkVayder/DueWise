import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { WorkspaceMember } from '@prisma/client';
import { hasRoleAtLeast, WorkspaceRole } from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Single authority for workspace-level authorisation. Every module that touches
 * workspace-owned data must resolve access through this service.
 *
 * Non-members receive 404 (not 403) so that record IDs never reveal existence.
 */
@Injectable()
export class WorkspaceAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async requireMembership(
    workspaceId: string,
    userId: string,
    minimumRole: WorkspaceRole = 'VIEWER',
  ): Promise<WorkspaceMember> {
    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!membership) throw new NotFoundException('Workspace not found');
    if (!hasRoleAtLeast(membership.role, minimumRole)) {
      throw new ForbiddenException(`This action requires the ${minimumRole} role or higher`);
    }
    return membership;
  }
}
