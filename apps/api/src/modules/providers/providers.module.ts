import { Global, Module } from '@nestjs/common';
import { UsageModule } from '../usage/usage.module';
import { DemoDatasetService } from './demo/demo-datasets.service';
import { PROVIDER_FETCH, PROVIDER_SLEEP, ProviderFactory } from './provider.factory';
import { ProviderStateService } from './provider-state.service';

@Global()
@Module({
  imports: [UsageModule],
  providers: [
    { provide: DemoDatasetService, useFactory: () => new DemoDatasetService() },
    // Overridable in tests (fake HTTP transport, instant backoff).
    { provide: PROVIDER_FETCH, useValue: null },
    { provide: PROVIDER_SLEEP, useValue: null },
    ProviderStateService,
    ProviderFactory,
  ],
  exports: [DemoDatasetService, ProviderStateService, ProviderFactory],
})
export class ProvidersModule {}
