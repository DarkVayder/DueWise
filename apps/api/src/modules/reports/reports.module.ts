import { Module } from '@nestjs/common';
import { InvestigationAccessModule } from '../investigations/investigation-access.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ReportGeneratorService } from './report-generator.service';
import { ReportsController } from './reports.controller';

@Module({
  imports: [InvestigationAccessModule, WorkspacesModule],
  controllers: [ReportsController],
  providers: [ReportGeneratorService],
  exports: [ReportGeneratorService],
})
export class ReportsModule {}
