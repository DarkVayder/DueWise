import { Injectable } from '@nestjs/common';
import {
  EvidenceRelationship,
  ExtractedValue,
  ExtractionFieldDefinition,
  FindingKind,
  FindingStatus,
  fieldsForCategory,
  getField,
  SOURCE_TYPE_LABELS,
  SourceType,
} from '@duewise/shared';
import {
  ClaimTarget,
  Observation,
  WarningObservation,
} from '../extraction/evidence-extractor.service';
import { displayValue, numericValue, unitOf, valuesAgree } from '../extraction/values';
import { registrableDomain, SOURCE_TYPE_WEIGHT } from '../sources/source-ranking.service';

export interface EvaluatedSource {
  id: string;
  domain: string;
  sourceType: SourceType;
  title: string;
  url: string;
}

export interface FindingLink {
  sourceId: string;
  relationship: EvidenceRelationship;
  excerpt: string;
  value: ExtractedValue | null;
}

export interface DraftFinding {
  fieldKey: string;
  kind: FindingKind;
  claim: string;
  explanation: string;
  status: FindingStatus;
  confidence: number;
  value: unknown;
  links: FindingLink[];
}

export interface EvaluationInput {
  category: string;
  sources: EvaluatedSource[];
  observations: Observation[];
  warnings: WarningObservation[];
  claim: ClaimTarget | null;
}

interface Cluster {
  value: ExtractedValue;
  observations: Observation[];
}

const STATUS_ORDER: Record<FindingStatus, number> = {
  CONTRADICTED: 0,
  CONFLICTING_EVIDENCE: 1,
  SUPPORTED: 3,
  PARTIALLY_SUPPORTED: 4,
  INSUFFICIENT_EVIDENCE: 5,
};
const KIND_ORDER: Record<FindingKind, number> = { claim: 0, warning: 2, fact: 1, gap: 3 };

/**
 * Turns observations into findings with an evidence status, an internal confidence score and
 * explicit links to supporting and contradicting sources.
 *
 * Rules (documented in the report methodology):
 * - Agreement across at least two independent domains → SUPPORTED.
 * - A single domain, or only websites using the subject's own name → PARTIALLY_SUPPORTED.
 * - Disagreeing values for a single-valued attribute → CONFLICTING_EVIDENCE.
 * - A user claim that only disagreeing values address → CONTRADICTED.
 * - Expected attributes no source states → INSUFFICIENT_EVIDENCE (absence is not disproof).
 *
 * Confidence is an evidence-quality heuristic derived from source-type weights and the number
 * of independent domains. It is not a probability that the statement is true.
 */
@Injectable()
export class EvidenceEvaluatorService {
  evaluate(input: EvaluationInput): DraftFinding[] {
    const byId = new Map(input.sources.map((s) => [s.id, s]));
    const findings: DraftFinding[] = [];
    const fields = fieldsForCategory(input.category);

    for (const field of fields) {
      const observations = input.observations.filter((o) => o.fieldKey === field.key);
      const isClaim = input.claim?.fieldKey === field.key;
      if (observations.length === 0) {
        if (isClaim || (field.expectedIn as readonly string[]).includes(input.category)) {
          findings.push(this.gap(field, input.sources.length, isClaim ? input.claim : null));
        }
        continue;
      }
      const clusters = cluster(observations);
      if (isClaim && input.claim) {
        findings.push(this.claimFinding(field, input.claim, clusters, byId));
      } else if (field.aggregation === 'single') {
        findings.push(this.singleFinding(field, clusters, byId));
      } else {
        findings.push(this.multiFinding(field, clusters, byId));
      }
    }

    findings.push(...this.warningFindings(input.warnings, byId));
    const lookalikes = this.subjectDomainWarning(input.sources);
    if (lookalikes) findings.push(lookalikes);

    return findings.sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    );
  }

  // --- Field findings -----------------------------------------------------------------

  private claimFinding(
    field: ExtractionFieldDefinition,
    claim: ClaimTarget,
    clusters: Cluster[],
    byId: Map<string, EvaluatedSource>,
  ): DraftFinding {
    const supporting = clusters
      .filter((c) => valuesAgree(c.value, claim.value))
      .flatMap((c) => c.observations);
    const contradicting = clusters
      .filter((c) => !valuesAgree(c.value, claim.value))
      .flatMap((c) => c.observations);
    const claimText = `${field.label}: ${displayValue(claim.value)}`;
    const supDomains = domains(supporting, byId);
    const conDomains = domains(contradicting, byId);

    let status: FindingStatus;
    let confidence: number;
    let explanation: string;
    if (supporting.length && !contradicting.length) {
      status = this.isIndependent(supporting, byId) ? 'SUPPORTED' : 'PARTIALLY_SUPPORTED';
      confidence = this.confidence(status, supporting, byId);
      explanation = `${describeAgreement(supporting, byId)}${status === 'PARTIALLY_SUPPORTED' ? ' It has not been confirmed by an independent source.' : ''}`;
    } else if (!supporting.length && contradicting.length) {
      status = 'CONTRADICTED';
      confidence = this.confidence(status, contradicting, byId);
      explanation =
        `No retrieved source states ${displayValue(claim.value)}. ${listValues(clusters, byId)} ${conDomains.length < 2 ? 'Only one source addresses this, so treat the contradiction with caution.' : ''}`.trim();
    } else {
      status = 'CONFLICTING_EVIDENCE';
      confidence = 0.25;
      explanation = `Sources disagree. Supporting: ${supDomains.join(', ')}. Disagreeing: ${listValues(
        clusters.filter((c) => !valuesAgree(c.value, claim.value)),
        byId,
      )}`;
    }
    return {
      fieldKey: field.key,
      kind: 'claim',
      claim: claimText,
      explanation: withNote(explanation, field),
      status,
      confidence,
      value: { claimed: claim.value, observed: clusters.map((c) => c.value) },
      links: [
        ...supporting.map((o) => link(o, 'SUPPORTS')),
        ...contradicting.map((o) => link(o, 'CONTRADICTS')),
      ],
    };
  }

  private singleFinding(
    field: ExtractionFieldDefinition,
    clusters: Cluster[],
    byId: Map<string, EvaluatedSource>,
  ): DraftFinding {
    if (clusters.length === 1) {
      const [only] = clusters as [Cluster];
      const status: FindingStatus = this.isIndependent(only.observations, byId)
        ? 'SUPPORTED'
        : 'PARTIALLY_SUPPORTED';
      let explanation = describeAgreement(only.observations, byId);
      if (status === 'PARTIALLY_SUPPORTED') {
        explanation += onlySubjectDomains(only.observations, byId)
          ? ' It is self-published by a website using the subject’s name and has not been independently confirmed.'
          : ' It has not been confirmed by an independent source.';
      }
      if (only.value.kind === 'hours' && only.value.qualifier) {
        explanation += ' The figure is a best-case ("up to") claim.';
      }
      return {
        fieldKey: field.key,
        kind: 'fact',
        claim: `${field.label}: ${displayValue(only.value)}`,
        explanation:
          status === 'PARTIALLY_SUPPORTED' ? explanation : withNote(explanation, field, false),
        status,
        confidence: this.confidence(status, only.observations, byId),
        value: only.value,
        links: only.observations.map((o) => link(o, 'SUPPORTS')),
      };
    }

    let explanation = `Sources disagree: ${listValues(clusters, byId)}`;
    if (field.kind === 'fee') explanation += feeWarning(clusters, byId);
    return {
      fieldKey: field.key,
      kind: 'fact',
      claim: `${field.label}: sources disagree (${clusters.map((c) => displayValue(c.value)).join(' vs ')})`,
      explanation: withNote(explanation, field),
      status: 'CONFLICTING_EVIDENCE',
      confidence: 0.25,
      value: clusters.map((c) => c.value),
      links: clusters.flatMap((c) => c.observations.map((o) => link(o, 'MENTIONS'))),
    };
  }

  private multiFinding(
    field: ExtractionFieldDefinition,
    clusters: Cluster[],
    byId: Map<string, EvaluatedSource>,
  ): DraftFinding {
    const all = clusters.flatMap((c) => c.observations);
    const status: FindingStatus = this.isIndependent(all, byId)
      ? 'SUPPORTED'
      : 'PARTIALLY_SUPPORTED';
    let claim: string;
    if (field.aggregation === 'range') {
      const units = groupBy(clusters, (c) => unitOf(c.value));
      const parts = [...units.values()].map((group) => {
        const sorted = [...group].sort(
          (a, b) => (numericValue(a.value) ?? 0) - (numericValue(b.value) ?? 0),
        );
        const low = displayValue(sorted[0]!.value);
        const high = displayValue(sorted[sorted.length - 1]!.value);
        return low === high ? low : `${low} to ${high}`;
      });
      claim = `${field.label}: ${parts.join('; ')}`;
    } else {
      claim = `${field.label}: ${clusters.map((c) => displayValue(c.value)).join(', ')}`;
    }
    const explanation =
      clusters.length > 1
        ? `Observed values: ${listValues(clusters, byId)}`
        : describeAgreement(all, byId) +
          (status === 'PARTIALLY_SUPPORTED'
            ? ' It has not been confirmed by an independent source.'
            : '');
    return {
      fieldKey: field.key,
      kind: 'fact',
      claim,
      explanation: withNote(explanation, field),
      status,
      confidence: this.confidence(status, all, byId),
      value: clusters.map((c) => c.value),
      links: all.map((o) => link(o, 'SUPPORTS')),
    };
  }

  private gap(
    field: ExtractionFieldDefinition,
    sourceCount: number,
    claim: ClaimTarget | null,
  ): DraftFinding {
    return {
      fieldKey: field.key,
      kind: claim ? 'claim' : 'gap',
      claim: claim ? `${field.label}: ${displayValue(claim.value)}` : `${field.label}: not found`,
      explanation: `None of the ${sourceCount} retrieved source${sourceCount === 1 ? '' : 's'} stated the ${field.label.toLowerCase()}. This does not mean the information is false or does not exist; it was not found in the pages that were checked.`,
      status: 'INSUFFICIENT_EVIDENCE',
      confidence: 0,
      value: claim ? { claimed: claim.value, observed: [] } : null,
      links: [],
    };
  }

  // --- Warnings -----------------------------------------------------------------------

  private warningFindings(
    warnings: WarningObservation[],
    byId: Map<string, EvaluatedSource>,
  ): DraftFinding[] {
    const groups = groupBy(warnings, (w) => w.warningId);
    return [...groups.entries()].map(([id, list]) => {
      const pseudo = list.map((w) => ({ sourceId: w.sourceId }));
      const status: FindingStatus = this.isIndependent(pseudo, byId, true)
        ? 'SUPPORTED'
        : 'PARTIALLY_SUPPORTED';
      const where = domains(pseudo, byId);
      return {
        fieldKey: `warning:${id}`,
        kind: 'warning' as const,
        claim: list[0]!.label,
        explanation: `Found on ${where.join(', ')}. Warning signs are patterns often associated with scams or problems; they are not proof on their own. Read the quoted text in context.`,
        status,
        confidence: this.confidence(status, pseudo, byId),
        value: null,
        links: list.map((w) => ({
          sourceId: w.sourceId,
          relationship: 'SUPPORTS' as const,
          excerpt: w.excerpt,
          value: null,
        })),
      };
    });
  }

  /** Several different domains carrying the subject's name can indicate lookalike sites. */
  private subjectDomainWarning(sources: EvaluatedSource[]): DraftFinding | null {
    const subjectSources = sources.filter((s) => s.sourceType === 'subject_domain');
    const byDomain = groupBy(subjectSources, (s) => registrableDomain(s.domain));
    if (byDomain.size < 2) return null;
    const representatives = [...byDomain.values()].map((list) => list[0]!);
    return {
      fieldKey: 'warning:multiple-subject-domains',
      kind: 'warning',
      claim: 'Several different websites use the subject’s name',
      explanation: `${byDomain.size} different domains use the subject’s name: ${[...byDomain.keys()].join(', ')}. Only one of them may be official. Confirm which website is genuine before sharing personal information or paying.`,
      status: 'SUPPORTED',
      confidence: 0.7,
      value: [...byDomain.keys()],
      links: representatives.map((s) => ({
        sourceId: s.id,
        relationship: 'MENTIONS' as const,
        excerpt: `${s.title} (${s.url})`.slice(0, 300),
        value: null,
      })),
    };
  }

  // --- Scoring ------------------------------------------------------------------------

  /** At least two registrable domains, not all of them sites named after the subject. */
  private isIndependent(
    observations: Array<{ sourceId: string }>,
    byId: Map<string, EvaluatedSource>,
    allowSubjectOnly = false,
  ): boolean {
    if (domains(observations, byId).length < 2) return false;
    return allowSubjectOnly || !onlySubjectDomains(observations, byId);
  }

  private confidence(
    status: FindingStatus,
    observations: Array<{ sourceId: string }>,
    byId: Map<string, EvaluatedSource>,
  ): number {
    if (status === 'INSUFFICIENT_EVIDENCE') return 0;
    if (status === 'CONFLICTING_EVIDENCE') return 0.25;
    const perDomain = new Map<string, number>();
    for (const o of observations) {
      const source = byId.get(o.sourceId);
      if (!source) continue;
      const key = registrableDomain(source.domain);
      perDomain.set(key, Math.max(perDomain.get(key) ?? 0, SOURCE_TYPE_WEIGHT[source.sourceType]));
    }
    const quality = 1 - [...perDomain.values()].reduce((acc, w) => acc * (1 - 0.6 * w), 1);
    const cap = status === 'PARTIALLY_SUPPORTED' ? 0.6 : 0.95;
    return Math.round(Math.min(cap, quality) * 100) / 100;
  }
}

// --- Helpers ---------------------------------------------------------------------------

function cluster(observations: Observation[]): Cluster[] {
  const clusters: Cluster[] = [];
  for (const o of observations) {
    const existing = clusters.find((c) => valuesAgree(c.value, o.value));
    if (existing) existing.observations.push(o);
    else clusters.push({ value: o.value, observations: [o] });
  }
  return clusters;
}

function link(o: Observation, relationship: EvidenceRelationship): FindingLink {
  return { sourceId: o.sourceId, relationship, excerpt: o.excerpt, value: o.value };
}

function domains(
  observations: Array<{ sourceId: string }>,
  byId: Map<string, EvaluatedSource>,
): string[] {
  const set = new Set<string>();
  for (const o of observations) {
    const s = byId.get(o.sourceId);
    if (s) set.add(registrableDomain(s.domain));
  }
  return [...set];
}

function onlySubjectDomains(
  observations: Array<{ sourceId: string }>,
  byId: Map<string, EvaluatedSource>,
): boolean {
  return observations.every((o) => byId.get(o.sourceId)?.sourceType === 'subject_domain');
}

function describeSource(s: EvaluatedSource | undefined): string {
  if (!s) return 'an unknown source';
  return `${s.domain} (${SOURCE_TYPE_LABELS[s.sourceType].toLowerCase()})`;
}

function describeAgreement(
  observations: Observation[],
  byId: Map<string, EvaluatedSource>,
): string {
  const uniqueSources = [
    ...new Map(observations.map((o) => [o.sourceId, byId.get(o.sourceId)])).values(),
  ];
  const n = domains(observations, byId).length;
  const list = uniqueSources.map(describeSource).join(', ');
  return n >= 2
    ? `${n} independent sources agree: ${list}.`
    : `Stated by ${uniqueSources.length === 1 ? 'one source' : 'sources on one domain'}: ${list}.`;
}

function listValues(clusters: Cluster[], byId: Map<string, EvaluatedSource>): string {
  return (
    clusters
      .map((c) => {
        const where = [
          ...new Set(c.observations.map((o) => byId.get(o.sourceId)?.domain ?? 'unknown')),
        ];
        return `${displayValue(c.value)} (${where.join(', ')})`;
      })
      .join('; ') + '.'
  );
}

function feeWarning(clusters: Cluster[], byId: Map<string, EvaluatedSource>): string {
  const none = clusters.find((c) => c.value.kind === 'fee' && c.value.none);
  const paid = clusters.filter((c) => c.value.kind === 'fee' && !c.value.none);
  if (!none || !paid.length) return '';
  const officialSaysFree = none.observations.some(
    (o) => byId.get(o.sourceId)?.sourceType === 'subject_domain',
  );
  return officialSaysFree
    ? ' A website using the subject’s name says there is no fee, while another source mentions a fee. A fee requested outside the official channel is a common warning sign.'
    : '';
}

function withNote(explanation: string, field: ExtractionFieldDefinition, include = true): string {
  return include && field.note ? `${explanation} Note: ${field.note}` : explanation;
}

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    map.set(k, [...(map.get(k) ?? []), item]);
  }
  return map;
}

export function fieldLabel(fieldKey: string, fallback: string): string {
  return getField(fieldKey)?.label ?? fallback;
}
