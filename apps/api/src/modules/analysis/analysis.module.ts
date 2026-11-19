import { Module } from '@nestjs/common';
import { ExtractionModule } from '../extraction/extraction.module';
import { InvestigationAccessModule } from '../investigations/investigation-access.module';
import { ReportsModule } from '../reports/reports.module';
import { AnalysisController } from './analysis.controller';
import { AnalysisService } from './analysis.service';
import { EvidenceEvaluatorService } from './evidence-evaluator.service';

@Module({
  imports: [ExtractionModule, ReportsModule, InvestigationAccessModule],
  controllers: [AnalysisController],
  providers: [AnalysisService, EvidenceEvaluatorService],
  exports: [AnalysisService],
})
export class AnalysisModule {}
