import { Module } from '@nestjs/common';
import { AnalysisModule } from '../analysis/analysis.module';
import { SourceRankingService } from '../sources/source-ranking.service';
import { JobQueueService } from './job-queue.service';
import { QueryGeneratorService } from './query-generator.service';
import { ResearchPipelineService } from './research-pipeline.service';
import { ResearchWorkerService } from './research-worker.service';

@Module({
  imports: [AnalysisModule],
  providers: [
    JobQueueService,
    QueryGeneratorService,
    SourceRankingService,
    ResearchPipelineService,
    ResearchWorkerService,
  ],
  exports: [JobQueueService, ResearchWorkerService],
})
export class ResearchModule {}
