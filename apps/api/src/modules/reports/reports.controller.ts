import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import type { Response } from 'express';
import {
  EXPORT_FORMATS,
  ExportFormat,
  Paginated,
  ReportContent,
  ReportSummaryView,
  ReportView,
} from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthIdentity } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { InvestigationAccessService } from '../investigations/investigation-access.service';
import { PaginationDto } from '../usage/usage.dto';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { toReportView } from './report-generator.service';
import { renderReportPdf } from './report-pdf';

const uuid = new ParseUUIDPipe();

export class ExportReportDto {
  @ApiProperty({ enum: EXPORT_FORMATS })
  @IsIn(EXPORT_FORMATS)
  format: ExportFormat;

  @ApiPropertyOptional({ description: 'Report version to export. Defaults to the latest.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}

export class ListReportsQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  workspaceId: string;

  @ApiPropertyOptional({ description: 'Case-insensitive search in investigation titles.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

function fileSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'report'
  );
}

@ApiTags('reports')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Not found, or the caller is not a member of its workspace.' })
@Controller()
export class ReportsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InvestigationAccessService,
    private readonly workspaces: WorkspaceAccessService,
  ) {}

  @Get('reports')
  @ApiOperation({ summary: 'Latest report of every investigation in a workspace, newest first' })
  async list(
    @CurrentUser() user: AuthIdentity,
    @Query() q: ListReportsQueryDto,
  ): Promise<Paginated<ReportSummaryView>> {
    await this.workspaces.requireMembership(q.workspaceId, user.userId);
    const where: Prisma.ReportWhereInput = {
      investigation: {
        workspaceId: q.workspaceId,
        ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
      },
    };
    const latest = await this.prisma.report.findMany({
      where,
      distinct: ['investigationId'],
      orderBy: [{ investigationId: 'asc' }, { version: 'desc' }],
      include: { investigation: { select: { title: true, category: true } } },
    });
    latest.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const page = latest.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
    return {
      items: page.map((r) => {
        const content = r.content as unknown as ReportContent;
        return {
          reportId: r.id,
          investigationId: r.investigationId,
          title: r.investigation.title,
          category: r.investigation.category,
          version: r.version,
          createdAt: r.createdAt.toISOString(),
          headline: content.summary.headline,
          providerMode: content.providerMode,
          findingsByStatus: content.summary.findingsByStatus,
        };
      }),
      total: latest.length,
      page: q.page,
      pageSize: q.pageSize,
    };
  }

  @Get('investigations/:id/report')
  @ApiOperation({
    summary: 'Latest report for an investigation',
    description:
      'Reports are immutable, versioned snapshots produced after each completed analysis.',
  })
  @ApiOkResponse({ description: 'Structured report content plus a Markdown rendering.' })
  async latest(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<ReportView> {
    await this.access.load(id, user.userId);
    const report = await this.prisma.report.findFirst({
      where: { investigationId: id },
      orderBy: { version: 'desc' },
    });
    if (!report) {
      throw new NotFoundException('No report has been generated yet. Run the research first.');
    }
    return toReportView(report);
  }

  @Get('investigations/:id/reports')
  @ApiOperation({
    summary: 'All report versions for an investigation (newest first, without content)',
  })
  async versions(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
  ): Promise<Array<{ id: string; version: number; createdAt: string }>> {
    await this.access.load(id, user.userId);
    const rows = await this.prisma.report.findMany({
      where: { investigationId: id },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, createdAt: true },
    });
    return rows.map((r) => ({
      id: r.id,
      version: r.version,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  @Post('investigations/:id/export')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Download a report as PDF or Markdown',
    description: 'Generated on the server with pdfkit; no external service is used.',
  })
  @ApiProduces('application/pdf', 'text/markdown')
  async export(
    @CurrentUser() user: AuthIdentity,
    @Param('id', uuid) id: string,
    @Body() dto: ExportReportDto,
    @Res() res: Response,
  ): Promise<void> {
    const { investigation } = await this.access.load(id, user.userId);
    const report = await this.prisma.report.findFirst({
      where: { investigationId: id, ...(dto.version ? { version: dto.version } : {}) },
      orderBy: { version: 'desc' },
    });
    if (!report) throw new NotFoundException('No report is available to export.');

    const name = `duewise-${fileSlug(investigation.title)}-v${report.version}`;
    res.status(200);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (dto.format === 'markdown') {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.md"`);
      res.send(report.markdown);
      return;
    }
    const pdf = await renderReportPdf(report.content as unknown as ReportContent, report.version);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${name}.pdf"`);
    res.setHeader('Content-Length', String(pdf.length));
    res.end(pdf);
  }

  @Get('reports/:id')
  @ApiOperation({ summary: 'A specific report version' })
  async get(@CurrentUser() user: AuthIdentity, @Param('id', uuid) id: string): Promise<ReportView> {
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw new NotFoundException('Report not found');
    try {
      await this.access.load(report.investigationId, user.userId);
    } catch (err) {
      if (err instanceof NotFoundException) throw new NotFoundException('Report not found');
      throw err;
    }
    return toReportView(report);
  }
}
