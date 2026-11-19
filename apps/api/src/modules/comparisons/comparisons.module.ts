import { Module } from '@nestjs/common';
import { InvestigationAccessModule } from '../investigations/investigation-access.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ComparisonService } from './comparison.service';
import { ComparisonsController } from './comparisons.controller';

@Module({
  imports: [InvestigationAccessModule, WorkspacesModule],
  controllers: [ComparisonsController],
  providers: [ComparisonService],
})
export class ComparisonsModule {}
