import { Module } from '@nestjs/common';
import { EvidenceExtractorService } from './evidence-extractor.service';

@Module({ providers: [EvidenceExtractorService], exports: [EvidenceExtractorService] })
export class ExtractionModule {}
