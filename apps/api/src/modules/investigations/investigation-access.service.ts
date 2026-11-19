import { Injectable, NotFoundException } from '@nestjs/common';
import { Investigation } from '@prisma/client';
import { WorkspaceRole } from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';

/**
 * Resolves an investigation the caller may access. Used by every module that serves
 * investigation-owned data (sources, findings, analysis, comparisons, reports).
 * Non-members receive 404, exactly as if the investigation did not exist.
 */
@Injectable()
export class InvestigationAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
  ) {}

  async load(
    id: string,
    userId: string,
    minimumRole: WorkspaceRole = 'VIEWER',
  ): Promise<{ investigation: Investigation; role: WorkspaceRole }> {
    const investigation = await this.prisma.investigation.findUnique({ where: { id } });
    if (!investigation) throw new NotFoundException('Investigation not found');
    try {
      const membership = await this.access.requireMembership(
        investigation.workspaceId,
        userId,
        minimumRole,
      );
      return { investigation, role: membership.role };
    } catch (err) {
      if (err instanceof NotFoundException) throw new NotFoundException('Investigation not found');
      throw err;
    }
  }
}
