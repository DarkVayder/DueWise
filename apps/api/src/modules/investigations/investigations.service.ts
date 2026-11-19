import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Investigation, Prisma, ResearchJob, Source } from '@prisma/client';
import {
  InvestigationStatusView,
  InvestigationView,
  Paginated,
  RequestedProviderMode,
  ResearchJobView,
  SourceDetailView,
  SourceView,
  WorkspaceRole,
} from '@duewise/shared';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DemoDatasetService } from '../providers/demo/demo-datasets.service';
import { resolveProviderMode } from '../providers/provider-mode';
import { ProviderStateService } from '../providers/provider-state.service';
import { assertResolvesPublic } from '../sources/url-safety';
import { UsageService } from '../usage/usage.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import {
  CreateInvestigationDto,
  ListInvestigationsQueryDto,
  ListSourcesQueryDto,
  UpdateInvestigationDto,
} from './investigations.dto';

export const URL_RESOLVER = Symbol('URL_RESOLVER');
export type UrlResolver = (host: string) => Promise<string[]>;

const ACTIVE_STATUSES = ['QUEUED', 'RUNNING'] as const;

function toView(i: Investigation): InvestigationView {
  return {
    id: i.id,
    workspaceId: i.workspaceId,
    createdById: i.createdById,
    title: i.title,
    description: i.description,
    category: i.category,
    mode: i.mode,
    query: i.query,
    subjectUrl: i.subjectUrl,
    region: i.region,
    language: i.language,
    status: i.status,
    providerMode: i.providerMode,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
    completedAt: i.completedAt?.toISOString() ?? null,
  };
}

function toJobView(j: ResearchJob): ResearchJobView {
  return {
    id: j.id,
    status: j.status,
    providerMode: j.providerMode,
    progress: j.progress,
    stage: j.stage,
    attempts: j.attempts,
    maxAttempts: j.maxAttempts,
    errorMessage: j.errorMessage,
    createdAt: j.createdAt.toISOString(),
    startedAt: j.startedAt?.toISOString() ?? null,
    completedAt: j.completedAt?.toISOString() ?? null,
  };
}

function toSourceView(s: Source): SourceView {
  return {
    id: s.id,
    title: s.title,
    url: s.url,
    finalUrl: s.finalUrl,
    domain: s.domain,
    snippet: s.snippet,
    searchPosition: s.searchPosition,
    status: s.status,
    providerMode: s.providerMode,
    sourceType: s.sourceType,
    relevanceScore: s.relevanceScore,
    contentLength: s.contentLength,
    contentTruncated: s.contentTruncated,
    contentHash: s.contentHash,
    reused: s.reusedFromId !== null,
    failureReason: s.failureReason,
    retrievedAt: s.retrievedAt?.toISOString() ?? null,
    createdAt: s.createdAt.toISOString(),
  };
}

@Injectable()
export class InvestigationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
    private readonly audit: AuditService,
    private readonly providerState: ProviderStateService,
    private readonly demo: DemoDatasetService,
    private readonly usage: UsageService,
    @Inject(APP_ENV) private readonly env: AppEnv,
    @Inject(URL_RESOLVER) private readonly resolveHost: UrlResolver | null,
  ) {}

  // --- Access -------------------------------------------------------------------------

  /** Loads an investigation the user may access. Non-members get 404 like missing records. */
  private async load(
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

  private async validateSubjectUrl(url: string | null | undefined): Promise<void> {
    if (!url) return;
    const check = await assertResolvesPublic(url, this.resolveHost ?? undefined);
    if (!check.ok) throw new BadRequestException(`subjectUrl is not allowed: ${check.reason}`);
  }

  private tooMany(message: string): HttpException {
    return new HttpException(
      { statusCode: HttpStatus.TOO_MANY_REQUESTS, message, error: 'Too Many Requests' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  // --- CRUD ---------------------------------------------------------------------------

  async create(userId: string, dto: CreateInvestigationDto): Promise<InvestigationView> {
    await this.access.requireMembership(dto.workspaceId, userId, 'MEMBER');

    const recent = await this.prisma.investigation.count({
      where: { createdById: userId, createdAt: { gte: new Date(Date.now() - 3_600_000) } },
    });
    if (recent >= this.env.INVESTIGATION_CREATE_LIMIT_PER_HOUR) {
      throw this.tooMany('You are creating investigations too quickly. Please wait and try again.');
    }
    await this.validateSubjectUrl(dto.subjectUrl);

    return this.prisma.$transaction(async (tx) => {
      const investigation = await tx.investigation.create({
        data: {
          workspaceId: dto.workspaceId,
          createdById: userId,
          title: dto.title,
          description: dto.description || null,
          category: dto.category,
          mode: dto.mode ?? 'INVESTIGATE',
          query: dto.query,
          subjectUrl: dto.subjectUrl || null,
          region: dto.region ?? null,
          language: dto.language ?? null,
        },
      });
      await this.audit.record(
        {
          workspaceId: dto.workspaceId,
          actorId: userId,
          action: 'investigation.created',
          entityType: 'Investigation',
          entityId: investigation.id,
        },
        tx,
      );
      return toView(investigation);
    });
  }

  async list(userId: string, q: ListInvestigationsQueryDto): Promise<Paginated<InvestigationView>> {
    await this.access.requireMembership(q.workspaceId, userId);
    const where: Prisma.InvestigationWhereInput = {
      workspaceId: q.workspaceId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(q.q
        ? {
            OR: [
              { title: { contains: q.q, mode: 'insensitive' } },
              { query: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.investigation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.investigation.count({ where }),
    ]);
    return { items: items.map(toView), total, page: q.page, pageSize: q.pageSize };
  }

  async get(id: string, userId: string): Promise<InvestigationView> {
    return toView((await this.load(id, userId)).investigation);
  }

  async update(
    id: string,
    userId: string,
    dto: UpdateInvestigationDto,
  ): Promise<InvestigationView> {
    const { investigation } = await this.load(id, userId, 'MEMBER');
    if ((ACTIVE_STATUSES as readonly string[]).includes(investigation.status)) {
      throw new ConflictException('An investigation cannot be edited while research is running.');
    }
    if (dto.subjectUrl) await this.validateSubjectUrl(dto.subjectUrl);

    const data: Prisma.InvestigationUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.mode !== undefined) data.mode = dto.mode;
    if (dto.query !== undefined) data.query = dto.query;
    if (dto.subjectUrl !== undefined) data.subjectUrl = dto.subjectUrl;
    if (dto.region !== undefined) data.region = dto.region;
    if (dto.language !== undefined) data.language = dto.language;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.investigation.update({ where: { id }, data });
      await this.audit.record(
        {
          workspaceId: investigation.workspaceId,
          actorId: userId,
          action: 'investigation.updated',
          entityType: 'Investigation',
          entityId: id,
          metadata: { fields: Object.keys(data) },
        },
        tx,
      );
      return toView(updated);
    });
  }

  /** The creator, or an ADMIN/OWNER of the workspace, may delete. */
  async remove(id: string, userId: string): Promise<void> {
    const { investigation, role } = await this.load(id, userId, 'MEMBER');
    const isAdmin = role === 'OWNER' || role === 'ADMIN';
    if (!isAdmin && investigation.createdById !== userId) {
      throw new HttpException(
        'Only the creator or a workspace admin can delete this investigation',
        HttpStatus.FORBIDDEN,
      );
    }
    if (investigation.status === 'RUNNING') {
      throw new ConflictException('An investigation cannot be deleted while research is running.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.investigation.delete({ where: { id } });
      await this.audit.record(
        {
          workspaceId: investigation.workspaceId,
          actorId: userId,
          action: 'investigation.deleted',
          entityType: 'Investigation',
          entityId: id,
          metadata: { title: investigation.title },
        },
        tx,
      );
    });
  }

  // --- Research runs ------------------------------------------------------------------

  async run(
    id: string,
    userId: string,
    requested: RequestedProviderMode = 'AUTO',
  ): Promise<InvestigationStatusView> {
    const { investigation } = await this.load(id, userId, 'MEMBER');

    const active = await this.prisma.researchJob.findFirst({
      where: { investigationId: id, status: { in: [...ACTIVE_STATUSES] } },
    });
    if (active)
      throw new ConflictException('Research is already in progress for this investigation.');

    const recentRuns = await this.prisma.researchJob.count({
      where: { requestedById: userId, createdAt: { gte: new Date(Date.now() - 3_600_000) } },
    });
    if (recentRuns >= this.env.INVESTIGATION_RUN_LIMIT_PER_HOUR) {
      throw this.tooMany('You are starting research too quickly. Please wait and try again.');
    }

    let live = await this.providerState.liveAvailability();
    if (live.available) {
      const liveRunsToday = await this.usage.countLiveRunsToday(userId);
      if (liveRunsToday >= this.env.LIVE_RUNS_PER_USER_PER_DAY) {
        live = {
          available: false,
          reason: `You have used all ${this.env.LIVE_RUNS_PER_USER_PER_DAY} live research runs for today.`,
        };
      }
    }
    const decision = resolveProviderMode({
      requested,
      live,
      demoAvailable: this.demo.match(investigation.query) !== null,
    });
    if (decision.state === 'DISABLED') {
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        error: 'PROVIDER_UNAVAILABLE',
        message: decision.reason,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      // A run starts from a clean slate so live and demo data are never mixed.
      await tx.source.deleteMany({ where: { investigationId: id } });
      await tx.searchQuery.deleteMany({ where: { investigationId: id } });
      await tx.researchJob.create({
        data: {
          investigationId: id,
          requestedById: userId,
          providerMode: decision.mode,
          maxAttempts: this.env.RESEARCH_JOB_MAX_ATTEMPTS,
        },
      });
      await tx.investigation.update({
        where: { id },
        data: { status: 'QUEUED', providerMode: decision.mode, completedAt: null },
      });
      await this.audit.record(
        {
          workspaceId: investigation.workspaceId,
          actorId: userId,
          action: 'investigation.run',
          entityType: 'Investigation',
          entityId: id,
          metadata: { requested, providerMode: decision.mode },
        },
        tx,
      );
    });
    return this.status(id, userId);
  }

  async status(id: string, userId: string): Promise<InvestigationStatusView> {
    const { investigation } = await this.load(id, userId);
    const [job, searchQueries, sources, sourcesRetrieved] = await Promise.all([
      this.prisma.researchJob.findFirst({
        where: { investigationId: id },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.searchQuery.count({ where: { investigationId: id } }),
      this.prisma.source.count({ where: { investigationId: id } }),
      this.prisma.source.count({ where: { investigationId: id, status: 'RETRIEVED' } }),
    ]);
    return {
      investigationId: id,
      status: investigation.status,
      providerMode: investigation.providerMode,
      job: job ? toJobView(job) : null,
      counts: { searchQueries, sources, sourcesRetrieved },
    };
  }

  // --- Sources ------------------------------------------------------------------------

  async sources(
    id: string,
    userId: string,
    q: ListSourcesQueryDto,
  ): Promise<Paginated<SourceView>> {
    await this.load(id, userId);
    const where: Prisma.SourceWhereInput = {
      investigationId: id,
      ...(q.status ? { status: q.status } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.source.findMany({
        where,
        orderBy: [{ searchPosition: 'asc' }, { createdAt: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.source.count({ where }),
    ]);
    return { items: items.map(toSourceView), total, page: q.page, pageSize: q.pageSize };
  }

  async source(id: string, sourceId: string, userId: string): Promise<SourceDetailView> {
    await this.load(id, userId);
    const source = await this.prisma.source.findFirst({
      where: { id: sourceId, investigationId: id },
    });
    if (!source) throw new NotFoundException('Source not found');
    return { ...toSourceView(source), contentMarkdown: source.contentMarkdown };
  }
}
