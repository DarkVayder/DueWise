import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AnalysisView,
  EvidenceRelationship,
  ExtractedValue,
  FINDING_STATUSES,
  FindingKind,
  FindingStatus,
  FindingView,
  fieldsForCategory,
  getField,
  SourceType,
} from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import {
  EvidenceExtractorService,
  Observation,
  WarningObservation,
} from '../extraction/evidence-extractor.service';
import { ReportGeneratorService } from '../reports/report-generator.service';
import { registrableDomain } from '../sources/source-ranking.service';
import { EvidenceEvaluatorService } from './evidence-evaluator.service';

export const ANALYSIS_METHOD =
  'Findings are extracted from retrieved page text with deterministic, category-specific pattern rules ' +
  'and evaluated by agreement across independent domains. No AI model is used. Extraction can miss or ' +
  'misread information; every finding links to the quoted text it came from.';

@Injectable()
export class AnalysisService {
  private readonly logger = new Logger(AnalysisService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly extractor: EvidenceExtractorService,
    private readonly evaluator: EvidenceEvaluatorService,
    private readonly reports: ReportGeneratorService,
  ) {}

  /**
   * Re-derives all findings for an investigation from its persisted sources and produces a new
   * report version. Idempotent: existing findings are replaced in one transaction.
   */
  async analyse(investigationId: string): Promise<{ findings: number; reportVersion: number }> {
    const investigation = await this.prisma.investigation.findUniqueOrThrow({
      where: { id: investigationId },
    });
    const sources = await this.prisma.source.findMany({
      where: { investigationId, status: 'RETRIEVED' },
      orderBy: [{ searchPosition: 'asc' }, { createdAt: 'asc' }],
    });

    const observations: Observation[] = [];
    const warnings: WarningObservation[] = [];
    for (const source of sources) {
      const result = this.extractor.extract(source, investigation.category);
      observations.push(...result.observations);
      warnings.push(...result.warnings);
    }
    const claim =
      investigation.mode === 'VERIFY'
        ? this.extractor.extractClaim(
            [investigation.query, investigation.description].filter(Boolean).join('. '),
            investigation.category,
          )
        : null;

    const drafts = this.evaluator.evaluate({
      category: investigation.category,
      sources: sources.map((s) => ({
        id: s.id,
        domain: s.domain,
        sourceType: s.sourceType as SourceType,
        title: s.title,
        url: s.url,
      })),
      observations,
      warnings,
      claim,
    });

    const extractedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.finding.deleteMany({ where: { investigationId } });
      for (const draft of drafts) {
        await tx.finding.create({
          data: {
            investigationId,
            fieldKey: draft.fieldKey,
            kind: draft.kind,
            claim: draft.claim.slice(0, 500),
            explanation: draft.explanation.slice(0, 2000),
            status: draft.status,
            confidence: draft.confidence,
            category: investigation.category,
            value: (draft.value ?? Prisma.JsonNull) as Prisma.InputJsonValue,
            extractedAt,
            sources: {
              create: draft.links.map((l) => ({
                sourceId: l.sourceId,
                relationship: l.relationship,
                evidenceExcerpt: l.excerpt.slice(0, 300),
                value: (l.value ?? Prisma.JsonNull) as Prisma.InputJsonValue,
              })),
            },
          },
        });
      }
    });

    const report = await this.reports.generate(investigationId);
    this.logger.debug(
      `Analysed ${investigationId}: ${drafts.length} findings, report v${report.version}`,
    );
    return { findings: drafts.length, reportVersion: report.version };
  }

  async findings(
    investigationId: string,
    filter: { status?: FindingStatus; kind?: FindingKind } = {},
  ): Promise<FindingView[]> {
    const rows = await this.prisma.finding.findMany({
      where: {
        investigationId,
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.kind ? { kind: filter.kind } : {}),
      },
      include: { sources: { include: { source: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((f) => ({
      id: f.id,
      fieldKey: f.fieldKey,
      label: getField(f.fieldKey)?.label ?? (f.kind === 'warning' ? 'Warning sign' : f.fieldKey),
      kind: f.kind as FindingKind,
      claim: f.claim,
      explanation: f.explanation,
      status: f.status,
      confidence: f.confidence,
      value: f.value,
      extractedAt: f.extractedAt.toISOString(),
      sources: f.sources.map((fs) => ({
        sourceId: fs.sourceId,
        title: fs.source.title,
        url: fs.source.url,
        domain: fs.source.domain,
        sourceType: fs.source.sourceType as SourceType,
        relationship: fs.relationship as EvidenceRelationship,
        excerpt: fs.evidenceExcerpt,
        value: (fs.value as ExtractedValue | null) ?? null,
      })),
    }));
  }

  async analysis(investigationId: string): Promise<AnalysisView> {
    const investigation = await this.prisma.investigation.findUniqueOrThrow({
      where: { id: investigationId },
    });
    const [findings, sources] = await Promise.all([
      this.prisma.finding.findMany({ where: { investigationId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.source.findMany({ where: { investigationId } }),
    ]);

    const findingsByStatus = Object.fromEntries(FINDING_STATUSES.map((s) => [s, 0])) as Record<
      FindingStatus,
      number
    >;
    findings.forEach((f) => findingsByStatus[f.status]++);

    const retrieved = sources.filter((s) => s.status === 'RETRIEVED');
    const sourcesByType: Partial<Record<SourceType, number>> = {};
    retrieved.forEach((s) => {
      const t = s.sourceType as SourceType;
      sourcesByType[t] = (sourcesByType[t] ?? 0) + 1;
    });

    const expected = fieldsForCategory(investigation.category)
      .filter((f) => (f.expectedIn as readonly string[]).includes(investigation.category))
      .map((f) => f.key);
    const found = [
      ...new Set(
        findings
          .filter((f) => f.status !== 'INSUFFICIENT_EVIDENCE' && getField(f.fieldKey))
          .map((f) => f.fieldKey),
      ),
    ];

    const attention = findings
      .filter(
        (f) =>
          f.status === 'CONTRADICTED' ||
          f.status === 'CONFLICTING_EVIDENCE' ||
          f.kind === 'warning',
      )
      .map((f) => ({
        findingId: f.id,
        status: f.status,
        kind: f.kind as FindingKind,
        claim: f.claim,
      }));

    const limitations: string[] = [];
    const failed = sources.filter((s) => s.status === 'FAILED' || s.status === 'SKIPPED').length;
    if (failed)
      limitations.push(`${failed} selected source${failed === 1 ? '' : 's'} could not be used.`);
    if (retrieved.length < 3)
      limitations.push(
        'Fewer than three sources were retrieved; findings rest on limited evidence.',
      );
    if (investigation.mode === 'VERIFY' && !findings.some((f) => f.kind === 'claim')) {
      limitations.push(
        'No checkable claim was recognised in the question, so general findings are shown instead.',
      );
    }
    if (investigation.providerMode === 'DEMO')
      limitations.push('Based on demo data, not live web research.');

    return {
      investigationId,
      mode: investigation.mode,
      providerMode: investigation.providerMode,
      findingsByStatus,
      sourcesByType,
      sources: {
        total: sources.length,
        retrieved: retrieved.length,
        failed,
        independentDomains: new Set(retrieved.map((s) => registrableDomain(s.domain))).size,
      },
      coverage: {
        expected,
        found: found.filter((k) => expected.includes(k)),
        missing: expected.filter((k) => !found.includes(k)),
      },
      attention,
      limitations,
      method: ANALYSIS_METHOD,
    };
  }
}
