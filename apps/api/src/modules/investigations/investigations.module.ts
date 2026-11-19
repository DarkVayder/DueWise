import { Module } from '@nestjs/common';
import { UsageModule } from '../usage/usage.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { InvestigationsController } from './investigations.controller';
import { InvestigationsService, URL_RESOLVER } from './investigations.service';

@Module({
  imports: [WorkspacesModule, UsageModule],
  controllers: [InvestigationsController],
  providers: [
    InvestigationsService,
    // null = system DNS. Tests override this to avoid network lookups.
    { provide: URL_RESOLVER, useValue: null },
  ],
})
export class InvestigationsModule {}
