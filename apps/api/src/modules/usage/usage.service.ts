import { Inject, Injectable } from '@nestjs/common';
import { Paginated, UsageRecordView, UsageSummary } from '@duewise/shared';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { WorkspaceAccessService } from '../workspaces/workspace-access.service';
import { startOfUtcDay, startOfUtcMonth, UsageMeterService } from './usage-meter.service';

const LIVE_PROVIDER = 'oxylabs';

@Injectable()
export class UsageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: WorkspaceAccessService,
    private readonly meter: UsageMeterService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async summary(workspaceId: string, userId: string): Promise<UsageSummary> {
    await this.access.requireMembership(workspaceId, userId);
    const month = startOfUtcMonth();
    const live = { workspaceId, provider: LIVE_PROVIDER, createdAt: { gte: month } };
    const [searches, scrapes, blocked, runsToday, demoRuns, global] = await Promise.all([
      this.prisma.usageRecord.count({
        where: { ...live, operation: 'SEARCH', status: { in: ['SUCCEEDED', 'FAILED'] } },
      }),
      this.prisma.usageRecord.count({
        where: { ...live, operation: 'SCRAPE', status: { in: ['SUCCEEDED', 'FAILED'] } },
      }),
      this.prisma.usageRecord.count({ where: { ...live, status: 'BLOCKED' } }),
      this.countLiveRunsToday(userId),
      this.prisma.researchJob.count({
        where: { providerMode: 'DEMO', createdAt: { gte: month }, investigation: { workspaceId } },
      }),
      this.meter.counters(LIVE_PROVIDER),
    ]);
    return {
      workspaceId,
      live: {
        searchesThisMonth: searches,
        scrapesThisMonth: scrapes,
        blockedThisMonth: blocked,
        runsToday,
        runsPerUserPerDay: this.env.LIVE_RUNS_PER_USER_PER_DAY,
      },
      demo: { runsThisMonth: demoRuns },
      global: {
        requestsToday: global.today,
        requestsTotal: global.total,
        limitPerDay: this.env.OXYLABS_MAX_REQUESTS_PER_DAY,
        limitTotal: this.env.OXYLABS_MAX_REQUESTS_TOTAL,
      },
    };
  }

  async history(
    workspaceId: string,
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<Paginated<UsageRecordView>> {
    await this.access.requireMembership(workspaceId, userId);
    const where = { workspaceId };
    const [items, total] = await Promise.all([
      this.prisma.usageRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.usageRecord.count({ where }),
    ]);
    return {
      items: items.map((r) => ({
        id: r.id,
        provider: r.provider,
        operation: r.operation,
        status: r.status,
        units: r.units,
        httpStatus: r.httpStatus,
        investigationId: r.investigationId,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }

  /** Live runs this user started today (UTC), across all workspaces. */
  countLiveRunsToday(userId: string): Promise<number> {
    return this.prisma.researchJob.count({
      where: { requestedById: userId, providerMode: 'LIVE', createdAt: { gte: startOfUtcDay() } },
    });
  }
}
