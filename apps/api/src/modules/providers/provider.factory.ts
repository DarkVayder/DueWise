import { Inject, Injectable } from '@nestjs/common';
import type { ProviderMode } from '@duewise/shared';
import { APP_ENV, AppEnv } from '../../config/env';
import { UsageMeterService } from '../usage/usage-meter.service';
import { DemoDatasetService } from './demo/demo-datasets.service';
import { DemoProvider } from './demo/demo.provider';
import { ProviderCallContext, ResearchProvider } from './interfaces/research-provider';
import { OxylabsClient, FetchLike } from './oxylabs/oxylabs.client';
import { OxylabsProvider, Sleep } from './oxylabs/oxylabs.provider';
import { ProviderStateService } from './provider-state.service';

export const PROVIDER_FETCH = Symbol('PROVIDER_FETCH');
export const PROVIDER_SLEEP = Symbol('PROVIDER_SLEEP');

/** Creates a provider bound to the caller's context (for usage accounting). */
@Injectable()
export class ProviderFactory {
  constructor(
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly meter: UsageMeterService,
    private readonly state: ProviderStateService,
    private readonly demoDatasets: DemoDatasetService,
    @Inject(PROVIDER_FETCH) private readonly fetchImpl: FetchLike | null,
    @Inject(PROVIDER_SLEEP) private readonly sleep: Sleep | null,
  ) {}

  create(mode: ProviderMode, ctx: ProviderCallContext): ResearchProvider {
    if (mode === 'DEMO') return new DemoProvider(this.demoDatasets);

    const apiKey = this.env.OXYLABS_WEB_API_KEY;
    if (!apiKey) throw new Error('Live provider requested without OXYLABS_WEB_API_KEY');
    const client = new OxylabsClient({
      baseUrl: this.env.OXYLABS_BASE_URL,
      apiKey,
      fetch: this.fetchImpl ?? undefined,
    });
    return new OxylabsProvider(
      client,
      this.meter,
      this.state,
      {
        searchTimeoutMs: this.env.OXYLABS_SEARCH_TIMEOUT_MS,
        scrapeTimeoutMs: this.env.OXYLABS_SCRAPE_TIMEOUT_MS,
        renderTimeoutMs: this.env.OXYLABS_RENDER_TIMEOUT_MS,
        maxAttempts: this.env.OXYLABS_MAX_ATTEMPTS,
        retryBaseMs: this.env.OXYLABS_RETRY_BASE_MS,
        quota429WindowMs: this.env.OXYLABS_QUOTA_429_WINDOW_MS,
      },
      ctx,
      this.sleep ?? undefined,
    );
  }
}
