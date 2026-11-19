import { Injectable } from '@nestjs/common';
import { Finding, FindingSource, Investigation, Prisma, Report, Source } from '@prisma/client';
import {
  FINDING_STATUS_LABELS,
  FINDING_STATUSES,
  FindingKind,
  FindingStatus,
  getCategory,
  getField,
  ReportContent,
  ReportFindingEntry,
  ReportSourceEntry,
  ReportView,
  SOURCE_TYPE_LABELS,
  SourceType,
} from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { DemoDatasetService } from '../providers/demo/demo-datasets.service';
import { registrableDomain } from '../sources/source-ranking.service';

export const REPORT_DISCLAIMER =
  'Duewise organises publicly available evidence to support your own judgement. It does not provide ' +
  'legal, financial, employment or investment advice, and a well-presented report is not a verified truth.';

type FindingWithSources = Finding & { sources: FindingSource[] };

export function toReportView(r: Report): ReportView {
  return {
    id: r.id,
    investigationId: r.investigationId,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    content: r.content as unknown as ReportContent,
    markdown: r.markdown,
  };
}

/**
 * Builds an immutable report snapshot from persisted findings and sources. Each call creates a
 * new version; earlier versions are kept so a shared report never changes underneath its reader.
 * The report only restates what the findings say: it adds no conclusions of its own.
 */
@Injectable()
export class ReportGeneratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly demo: DemoDatasetService,
  ) {}

  async generate(investigationId: string): Promise<Report> {
    const investigation = await this.prisma.investigation.findUniqueOrThrow({
      where: { id: investigationId },
    });
    const [findings, sources, queries] = await Promise.all([
      this.prisma.finding.findMany({
        where: { investigationId },
        include: { sources: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.source.findMany({
        where: { investigationId },
        orderBy: [{ searchPosition: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.searchQuery.findMany({
        where: { investigationId },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const content = this.build(
      investigation,
      findings,
      sources,
      queries.map((q) => q.query),
    );
    const markdown = renderMarkdown(content);

    // Retry on the (rare) race where two analyses pick the same version number.
    for (let attempt = 0; ; attempt++) {
      const latest = await this.prisma.report.findFirst({
        where: { investigationId },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      try {
        return await this.prisma.report.create({
          data: {
            investigationId,
            version: (latest?.version ?? 0) + 1,
            content: content as unknown as Prisma.InputJsonValue,
            markdown,
          },
        });
      } catch (err) {
        if (
          attempt < 2 &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        )
          continue;
        throw err;
      }
    }
  }

  build(
    investigation: Investigation,
    findings: FindingWithSources[],
    sources: Source[],
    queries: string[],
  ): ReportContent {
    const listed = sources.filter((s) => s.status !== 'DISCOVERED');
    const refs = new Map<string, number>();
    const sourceEntries: ReportSourceEntry[] = listed.map((s, i) => {
      refs.set(s.id, i + 1);
      return {
        ref: i + 1,
        sourceId: s.id,
        title: s.title,
        url: s.url,
        domain: s.domain,
        sourceType: s.sourceType as SourceType,
        status: s.status,
        retrievedAt: s.retrievedAt?.toISOString() ?? null,
      };
    });

    const entry = (f: FindingWithSources): ReportFindingEntry => {
      const pick = (rel: string) =>
        [
          ...new Set(
            f.sources.filter((l) => l.relationship === rel).map((l) => refs.get(l.sourceId)),
          ),
        ]
          .filter((n): n is number => typeof n === 'number')
          .sort((a, b) => a - b);
      return {
        findingId: f.id,
        label: getField(f.fieldKey)?.label ?? (f.kind === 'warning' ? 'Warning sign' : f.fieldKey),
        kind: f.kind as FindingKind,
        claim: f.claim,
        status: f.status,
        confidence: f.confidence,
        explanation: f.explanation,
        supports: pick('SUPPORTS'),
        contradicts: pick('CONTRADICTS'),
        mentions: pick('MENTIONS'),
      };
    };

    const findingsByStatus = Object.fromEntries(FINDING_STATUSES.map((s) => [s, 0])) as Record<
      FindingStatus,
      number
    >;
    findings.forEach((f) => findingsByStatus[f.status]++);

    const claimFinding = findings.find((f) => f.kind === 'claim') ?? null;
    const facts = findings.filter((f) => f.kind === 'fact');
    const retrieved = sources.filter((s) => s.status === 'RETRIEVED');
    const independentDomains = new Set(retrieved.map((s) => registrableDomain(s.domain))).size;
    const warnings = findings.filter((f) => f.kind === 'warning');
    const conflicts = facts.filter(
      (f) => f.status === 'CONFLICTING_EVIDENCE' || f.status === 'CONTRADICTED',
    );

    return {
      title: investigation.title,
      question: investigation.query,
      category: getCategory(investigation.category)?.label ?? investigation.category,
      mode: investigation.mode,
      providerMode: investigation.providerMode,
      region: investigation.region,
      generatedAt: new Date().toISOString(),
      summary: {
        headline: headline(
          claimFinding,
          findingsByStatus,
          conflicts.length,
          warnings.length,
          retrieved.length,
          independentDomains,
        ),
        findingsByStatus,
        sourcesRetrieved: retrieved.length,
        independentDomains,
      },
      claimAssessment: claimFinding ? entry(claimFinding) : null,
      keyFindings: facts
        .filter((f) => f.status === 'SUPPORTED' || f.status === 'PARTIALLY_SUPPORTED')
        .sort((a, b) => b.confidence - a.confidence)
        .map(entry),
      conflicts: conflicts.map(entry),
      warnings: warnings.map(entry),
      gaps: findings.filter((f) => f.kind === 'gap').map(entry),
      sources: sourceEntries,
      limitations: this.limitations(investigation, sources, claimFinding),
      methodology: [
        `Searches run: ${queries.length ? queries.map((q) => `"${q}"`).join(', ') : 'none recorded'}.`,
        'Search results were ranked by relevance to the subject, a heuristic source type and search position, preferring a mix of domains. Search snippets were not used as evidence.',
        'Facts were extracted from retrieved page text with deterministic, category-specific pattern rules. No AI model was used.',
        'Supported: the same value was found on at least two independent domains (not only on websites using the subject’s name). Partially supported: one domain, or only self-published. Conflicting: sources state different values. Contradicted: sources state a value different from the claim being checked. Insufficient evidence: no retrieved source stated it.',
        'Confidence (0–1) is an internal evidence-quality score based on source type and the number of independent domains. It is not a probability that a statement is true.',
      ],
      disclaimer: REPORT_DISCLAIMER,
    };
  }

  private limitations(
    investigation: Investigation,
    sources: Source[],
    claim: Finding | null,
  ): string[] {
    const out: string[] = [];
    if (investigation.providerMode === 'DEMO') {
      const dataset = this.demo.match(investigation.query);
      out.push(
        `This report uses demo data, not live web research. ${dataset?.notice ?? ''}`.trim(),
      );
    }
    const retrieved = sources.filter((s) => s.status === 'RETRIEVED');
    const unusable = sources.filter((s) => s.status === 'FAILED' || s.status === 'SKIPPED');
    if (unusable.length) {
      out.push(
        `${unusable.length} selected source${unusable.length === 1 ? ' was' : 's were'} not used because ${unusable.length === 1 ? 'it' : 'they'} could not be retrieved or redirected to a disallowed address.`,
      );
    }
    if (retrieved.length < 3)
      out.push('Fewer than three sources were retrieved, so findings rest on limited evidence.');
    if (retrieved.some((s) => s.contentTruncated))
      out.push('Some long pages were truncated before analysis.');
    if (investigation.mode === 'VERIFY' && !claim) {
      out.push(
        'No checkable claim was recognised in the question, so general findings are reported instead.',
      );
    }
    out.push(
      'Pattern-based extraction can miss information phrased in unexpected ways and can misread context. Check the quoted excerpts behind each finding.',
    );
    out.push('Not finding information is not evidence that it is false or does not exist.');
    const dates = retrieved
      .map((s) => s.retrievedAt?.getTime())
      .filter((t): t is number => typeof t === 'number');
    if (dates.length) {
      out.push(
        `Sources reflect the pages as retrieved on ${new Date(Math.min(...dates)).toISOString().slice(0, 10)}${Math.max(...dates) - Math.min(...dates) > 86_400_000 ? ` to ${new Date(Math.max(...dates)).toISOString().slice(0, 10)}` : ''}; they may have changed since.`,
      );
    }
    return out;
  }
}

function headline(
  claim: Finding | null,
  byStatus: Record<FindingStatus, number>,
  conflicts: number,
  warnings: number,
  retrieved: number,
  domains: number,
): string {
  const parts: string[] = [];
  if (claim)
    parts.push(
      `Claim checked (${claim.claim}): ${FINDING_STATUS_LABELS[claim.status].toLowerCase()}.`,
    );
  const tally = [
    byStatus.SUPPORTED ? `${byStatus.SUPPORTED} supported by independent sources` : null,
    byStatus.PARTIALLY_SUPPORTED ? `${byStatus.PARTIALLY_SUPPORTED} partially supported` : null,
    conflicts ? `${conflicts} with conflicting or contradicting evidence` : null,
    warnings ? `${warnings} warning sign${warnings === 1 ? '' : 's'}` : null,
    byStatus.INSUFFICIENT_EVIDENCE ? `${byStatus.INSUFFICIENT_EVIDENCE} not found` : null,
  ].filter(Boolean);
  parts.push(
    `${tally.length ? `Findings: ${tally.join(', ')}.` : 'No findings could be extracted.'} Based on ${retrieved} retrieved source${retrieved === 1 ? '' : 's'} from ${domains} independent domain${domains === 1 ? '' : 's'}.`,
  );
  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Markdown rendering (untrusted text is escaped)
// ---------------------------------------------------------------------------

export function escapeMarkdown(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/([\\`*_{}[\]()#+!|<>~])/g, '\\$1');
}

function refs(e: ReportFindingEntry): string {
  const part = (label: string, list: number[]) =>
    list.length ? `${label} ${list.map((n) => `[${n}]`).join('')}` : null;
  return [
    part('Supported by', e.supports),
    part('Contradicted by', e.contradicts),
    part('Mentioned in', e.mentions),
  ]
    .filter(Boolean)
    .join('; ');
}

function findingLines(list: ReportFindingEntry[]): string[] {
  return list.map((e) => {
    const sources = refs(e);
    return `- **${escapeMarkdown(e.claim)}** — ${FINDING_STATUS_LABELS[e.status]} (confidence ${e.confidence.toFixed(2)}). ${escapeMarkdown(e.explanation)}${sources ? ` _${sources}._` : ''}`;
  });
}

export function renderMarkdown(r: ReportContent): string {
  const lines: string[] = [
    `# ${escapeMarkdown(r.title)}`,
    '',
    `**Question:** ${escapeMarkdown(r.question)}  `,
    `**Category:** ${escapeMarkdown(r.category)} · **Mode:** ${r.mode.toLowerCase()} · **Data:** ${r.providerMode === 'DEMO' ? 'demo data' : 'live web research'}${r.region ? ` · **Region:** ${r.region}` : ''}  `,
    `**Generated:** ${r.generatedAt}`,
    '',
    '## Summary',
    '',
    escapeMarkdown(r.summary.headline),
    '',
  ];
  const section = (title: string, list: ReportFindingEntry[]) => {
    if (!list.length) return;
    lines.push(`## ${title}`, '', ...findingLines(list), '');
  };
  if (r.claimAssessment) section('Claim assessment', [r.claimAssessment]);
  section('Key findings', r.keyFindings);
  section('Conflicting evidence', r.conflicts);
  section('Warning signs', r.warnings);
  section('Not found', r.gaps);

  lines.push('## Sources', '');
  for (const s of r.sources) {
    lines.push(
      `${s.ref}. ${escapeMarkdown(s.title)} — ${escapeMarkdown(s.domain)} (${SOURCE_TYPE_LABELS[s.sourceType].toLowerCase()}${s.status === 'RETRIEVED' ? '' : `, ${s.status.toLowerCase()}`}). <${encodeURI(s.url)}>`,
    );
  }
  lines.push('', '## Limitations', '', ...r.limitations.map((l) => `- ${escapeMarkdown(l)}`), '');
  lines.push('## Method', '', ...r.methodology.map((m) => `- ${escapeMarkdown(m)}`), '');
  lines.push('---', '', `_${escapeMarkdown(r.disclaimer)}_`, '');
  return lines.join('\n');
}
