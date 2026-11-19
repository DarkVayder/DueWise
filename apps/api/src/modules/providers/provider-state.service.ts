import { Inject, Injectable, Logger } from '@nestjs/common';
import { LiveProviderHealth } from '@duewise/shared';
import { APP_ENV, AppEnv } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { UsageMeterService } from '../usage/usage-meter.service';

export const OXYLABS = 'oxylabs';

export interface LiveAvailability {
  available: boolean;
  /** User-safe explanation when unavailable. */
  reason: string | null;
}

/**
 * Decides whether live research may run. Live mode requires all of:
 * an API key, the global kill switch on, no automatic disablement, and remaining usage.
 */
@Injectable()
export class ProviderStateService {
  private readonly logger = new Logger(ProviderStateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly meter: UsageMeterService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  get configured(): boolean {
    return Boolean(this.env.OXYLABS_WEB_API_KEY);
  }

  async liveAvailability(): Promise<LiveAvailability> {
    if (!this.configured) {
      return { available: false, reason: 'Live research is not configured on this server.' };
    }
    if (!this.env.OXYLABS_LIVE_ENABLED) {
      return { available: false, reason: 'Live research is switched off on this server.' };
    }
    const state = await this.prisma.providerState.findUnique({ where: { provider: OXYLABS } });
    if (state?.autoDisabled) {
      return {
        available: false,
        reason: state.disabledReason ?? 'Live research has been disabled automatically.',
      };
    }
    const usage = await this.meter.counters(OXYLABS);
    if (usage.total >= this.env.OXYLABS_MAX_REQUESTS_TOTAL) {
      return {
        available: false,
        reason: 'The lifetime limit for live research requests has been reached.',
      };
    }
    if (usage.today >= this.env.OXYLABS_MAX_REQUESTS_PER_DAY) {
      return {
        available: false,
        reason: 'The daily limit for live research requests has been reached. Try again tomorrow.',
      };
    }
    return { available: true, reason: null };
  }

  /** Persistently disables live mode, e.g. after a 401 or an exhausted quota. */
  async autoDisable(reason: string): Promise<void> {
    this.logger.warn(`Disabling live provider ${OXYLABS}: ${reason}`);
    await this.prisma.providerState.upsert({
      where: { provider: OXYLABS },
      create: {
        provider: OXYLABS,
        autoDisabled: true,
        disabledReason: reason,
        disabledAt: new Date(),
      },
      update: { autoDisabled: true, disabledReason: reason, disabledAt: new Date() },
    });
  }

  /** Clears automatic disablement. Exposed through `npm run provider:reset`. */
  async reset(): Promise<void> {
    await this.prisma.providerState.upsert({
      where: { provider: OXYLABS },
      create: { provider: OXYLABS, autoDisabled: false },
      update: { autoDisabled: false, disabledReason: null, disabledAt: null },
    });
  }

  async health(): Promise<LiveProviderHealth> {
    const [availability, state, usage, lastSuccess, lastFailure] = await Promise.all([
      this.liveAvailability(),
      this.prisma.providerState.findUnique({ where: { provider: OXYLABS } }),
      this.meter.counters(OXYLABS),
      this.prisma.usageRecord.findFirst({
        where: { provider: OXYLABS, status: 'SUCCEEDED' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.usageRecord.findFirst({
        where: { provider: OXYLABS, status: 'FAILED' },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);
    return {
      provider: OXYLABS,
      configured: this.configured,
      enabled: this.env.OXYLABS_LIVE_ENABLED,
      autoDisabled: state?.autoDisabled ?? false,
      disabledReason: state?.autoDisabled ? state.disabledReason : null,
      available: availability.available,
      usage: {
        requestsToday: usage.today,
        requestsTotal: usage.total,
        limitPerDay: this.env.OXYLABS_MAX_REQUESTS_PER_DAY,
        limitTotal: this.env.OXYLABS_MAX_REQUESTS_TOTAL,
      },
      lastSuccessAt: lastSuccess?.createdAt.toISOString() ?? null,
      lastFailureAt: lastFailure?.createdAt.toISOString() ?? null,
    };
  }
}
