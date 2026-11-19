import { Inject, Injectable } from '@nestjs/common';
import { UsageOperation, UsageStatus } from '@prisma/client';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { ProviderCallContext, ProviderError } from '../providers/interfaces/research-provider';

/** Arbitrary constant key for the advisory lock that serialises usage reservations. */
const USAGE_LOCK_KEY = 72_018_402;

const COUNTED: UsageStatus[] = ['RESERVED', 'SUCCEEDED', 'FAILED'];

export function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function startOfUtcMonth(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * Accounts for every live provider request *before* it is sent.
 *
 * Reservations are taken under a transaction-scoped Postgres advisory lock, so concurrent
 * workers can never exceed the configured daily or lifetime caps. Every attempt counts,
 * including failed ones: the caps are deliberately conservative to protect paid credits.
 */
@Injectable()
export class UsageMeterService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async counters(provider: string): Promise<{ today: number; total: number }> {
    const [today, total] = await Promise.all([
      this.prisma.usageRecord.count({
        where: { provider, status: { in: COUNTED }, createdAt: { gte: startOfUtcDay() } },
      }),
      this.prisma.usageRecord.count({ where: { provider, status: { in: COUNTED } } }),
    ]);
    return { today, total };
  }

  /** Returns a reservation id, or throws `ProviderError('limit')` after recording a BLOCKED entry. */
  async reserve(
    ctx: ProviderCallContext,
    provider: string,
    operation: UsageOperation,
  ): Promise<string> {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(${USAGE_LOCK_KEY})::text`;
      const base = { provider, status: { in: COUNTED } };
      const [today, total] = await Promise.all([
        tx.usageRecord.count({ where: { ...base, createdAt: { gte: startOfUtcDay() } } }),
        tx.usageRecord.count({ where: base }),
      ]);

      let blockedReason: string | null = null;
      if (total >= this.env.OXYLABS_MAX_REQUESTS_TOTAL) {
        blockedReason = 'The lifetime limit for live research requests has been reached.';
      } else if (today >= this.env.OXYLABS_MAX_REQUESTS_PER_DAY) {
        blockedReason = 'The daily limit for live research requests has been reached.';
      }

      const record = await tx.usageRecord.create({
        data: {
          userId: ctx.userId,
          workspaceId: ctx.workspaceId,
          investigationId: ctx.investigationId,
          provider,
          operation,
          status: blockedReason ? 'BLOCKED' : 'RESERVED',
          detail: blockedReason,
        },
      });
      return { id: record.id, blockedReason };
    });

    if (outcome.blockedReason) throw new ProviderError('limit', outcome.blockedReason);
    return outcome.id;
  }

  async finalize(
    id: string,
    status: 'SUCCEEDED' | 'FAILED',
    httpStatus: number | null,
    detail?: string,
  ): Promise<void> {
    await this.prisma.usageRecord.update({
      where: { id },
      data: { status, httpStatus, detail: detail?.slice(0, 200) },
    });
  }

  /** Records a blocked call that never reached the reservation stage (e.g. kill switch). */
  async recordBlocked(
    ctx: ProviderCallContext,
    provider: string,
    operation: UsageOperation,
    detail: string,
  ): Promise<void> {
    await this.prisma.usageRecord.create({
      data: {
        userId: ctx.userId,
        workspaceId: ctx.workspaceId,
        investigationId: ctx.investigationId,
        provider,
        operation,
        status: 'BLOCKED',
        detail: detail.slice(0, 200),
      },
    });
  }
}
