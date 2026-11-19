import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Comparison, Finding, Investigation, Prisma } from '@prisma/client';
import {
  ComparisonCell,
  ComparisonResult,
  ComparisonRow,
  ComparisonView,
  ExtractedValue,
  ExtractionFieldDefinition,
  fieldsForCategory,
  getField,
} from '@duewise/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { numericValue, unitOf } from '../extraction/values';
import { InvestigationAccessService } from '../investigations/investigation-access.service';

export interface CreateComparisonInput {
  title?: string;
  optionIds: string[];
  criteria?: string[];
}

const COMPARABLE = new Set(['SUPPORTED', 'PARTIALLY_SUPPORTED']);

export function toComparisonView(c: Comparison): ComparisonView {
  return {
    id: c.id,
    investigationId: c.investigationId,
    title: c.title,
    options: c.options as ComparisonView['options'],
    criteria: c.criteria as string[],
    result: c.result as unknown as ComparisonResult,
    createdAt: c.createdAt.toISOString(),
  };
}

/** Numeric representative of a finding's value: the value itself, or a range's midpoint. */
export function representative(value: unknown): { numeric: number; unit: string } | null {
  const values = (Array.isArray(value) ? value : [value]).filter(
    (v): v is ExtractedValue => typeof v === 'object' && v !== null && 'kind' in v,
  );
  const numbers = values
    .map((v) => ({ n: numericValue(v), unit: unitOf(v) }))
    .filter((x): x is { n: number; unit: string } => x.n !== null);
  if (!numbers.length) return null;
  const units = new Set(numbers.map((x) => x.unit));
  if (units.size !== 1) return null;
  const sorted = numbers.map((x) => x.n).sort((a, b) => a - b);
  return { numeric: (sorted[0]! + sorted[sorted.length - 1]!) / 2, unit: numbers[0]!.unit };
}

/**
 * Compares completed investigations against the same criteria, using only their persisted
 * findings. "Best" is only marked for criteria with a clear preferred direction, comparable
 * units and non-conflicting evidence; everything else is shown without a ranking.
 */
@Injectable()
export class ComparisonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: InvestigationAccessService,
  ) {}

  async create(
    hostId: string,
    userId: string,
    input: CreateComparisonInput,
  ): Promise<ComparisonView> {
    const { investigation: host } = await this.access.load(hostId, userId, 'MEMBER');
    const optionIds = [...new Set([hostId, ...input.optionIds])];
    if (optionIds.length < 2)
      throw new BadRequestException('Choose at least one other investigation to compare.');
    if (optionIds.length > 5)
      throw new BadRequestException('A comparison can include at most five options.');

    const options: Investigation[] = [host];
    for (const id of optionIds.slice(1)) {
      const { investigation } = await this.access.load(id, userId);
      if (investigation.workspaceId !== host.workspaceId) {
        throw new BadRequestException(
          'All compared investigations must belong to the same workspace.',
        );
      }
      options.push(investigation);
    }
    const incomplete = options.filter((o) => o.status !== 'COMPLETED');
    if (incomplete.length) {
      throw new ConflictException(
        `Research must be completed before comparing: ${incomplete.map((o) => o.title).join(', ')}.`,
      );
    }

    const findings = await this.prisma.finding.findMany({
      where: { investigationId: { in: optionIds }, kind: { in: ['fact', 'claim', 'gap'] } },
      include: { sources: { select: { sourceId: true } } },
    });

    const available = fieldsForCategory(host.category);
    let criteria: ExtractionFieldDefinition[];
    if (input.criteria?.length) {
      const unknown = input.criteria.filter((k) => !available.some((f) => f.key === k));
      if (unknown.length) {
        throw new BadRequestException(
          `Unknown criteria for ${host.category}: ${unknown.join(', ')}`,
        );
      }
      criteria = available.filter((f) => input.criteria!.includes(f.key));
    } else {
      criteria = defaultCriteria(available, findings, optionIds);
    }
    if (!criteria.length) {
      throw new ConflictException(
        'These investigations have no findings in common to compare yet.',
      );
    }

    const result = buildComparison(options, criteria, findings);
    const comparison = await this.prisma.comparison.create({
      data: {
        investigationId: hostId,
        createdById: userId,
        title: (input.title?.trim() || options.map((o) => o.title).join(' vs ')).slice(0, 200),
        options: options.map((o) => ({ investigationId: o.id, label: o.title })),
        criteria: criteria.map((c) => c.key),
        result: result as unknown as Prisma.InputJsonValue,
      },
    });
    return toComparisonView(comparison);
  }

  async listForInvestigation(investigationId: string, userId: string): Promise<ComparisonView[]> {
    await this.access.load(investigationId, userId);
    const rows = await this.prisma.comparison.findMany({
      where: { investigationId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toComparisonView);
  }

  /** Caller must have verified workspace membership. */
  async listForWorkspace(workspaceId: string): Promise<ComparisonView[]> {
    const rows = await this.prisma.comparison.findMany({
      where: { investigation: { workspaceId } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(toComparisonView);
  }

  async get(id: string, userId: string): Promise<ComparisonView> {
    const comparison = await this.prisma.comparison.findUnique({ where: { id } });
    if (!comparison) throw new NotFoundException('Comparison not found');
    try {
      await this.access.load(comparison.investigationId, userId);
    } catch (err) {
      if (err instanceof NotFoundException) throw new NotFoundException('Comparison not found');
      throw err;
    }
    return toComparisonView(comparison);
  }
}

function defaultCriteria(
  available: ExtractionFieldDefinition[],
  findings: Finding[],
  optionIds: string[],
): ExtractionFieldDefinition[] {
  const coverage = (key: string) =>
    new Set(
      findings
        .filter((f) => f.fieldKey === key && f.status !== 'INSUFFICIENT_EVIDENCE')
        .map((f) => f.investigationId),
    ).size;
  const shared = available.filter((f) => coverage(f.key) >= 2);
  return shared.length
    ? shared
    : available.filter((f) => coverage(f.key) >= 1 && optionIds.length > 0);
}

export function buildComparison(
  options: Investigation[],
  criteria: ExtractionFieldDefinition[],
  findings: Array<Finding & { sources: Array<{ sourceId: string }> }>,
): ComparisonResult {
  const rows: ComparisonRow[] = criteria.map((field) => {
    const cells: ComparisonCell[] = options.map((option) => {
      const finding = findings.find(
        (f) => f.investigationId === option.id && f.fieldKey === field.key,
      );
      if (!finding) {
        return {
          investigationId: option.id,
          display: null,
          numeric: null,
          status: 'INSUFFICIENT_EVIDENCE',
          confidence: 0,
          findingId: null,
          sourceIds: [],
          isBest: false,
        };
      }
      const rep = COMPARABLE.has(finding.status) ? representative(finding.value) : null;
      return {
        investigationId: option.id,
        display:
          finding.status === 'INSUFFICIENT_EVIDENCE'
            ? null
            : finding.claim.split(': ').slice(1).join(': ') || finding.claim,
        numeric: rep?.numeric ?? null,
        status: finding.status,
        confidence: finding.confidence,
        findingId: finding.id,
        sourceIds: [...new Set(finding.sources.map((s) => s.sourceId))],
        isBest: false,
      };
    });

    // Mark the best value only when it is meaningful.
    const better = field.better ?? null;
    if (better) {
      const comparable = cells
        .map((c) => {
          const finding = findings.find((f) => f.id === c.findingId);
          return {
            cell: c,
            rep: finding && COMPARABLE.has(finding.status) ? representative(finding.value) : null,
          };
        })
        .filter(
          (x): x is { cell: ComparisonCell; rep: { numeric: number; unit: string } } =>
            x.rep !== null,
        );
      const units = new Set(comparable.map((x) => x.rep.unit));
      if (comparable.length >= 2 && units.size === 1) {
        const values = comparable.map((x) => x.rep.numeric);
        const target = better === 'higher' ? Math.max(...values) : Math.min(...values);
        if (new Set(values).size > 1)
          comparable.forEach((x) => (x.cell.isBest = x.rep.numeric === target));
      }
    }
    return {
      fieldKey: field.key,
      label: field.label,
      better,
      note: getField(field.key)?.note ?? null,
      cells,
    };
  });

  const tradeOffs = options.map((option) => {
    const strengths: string[] = [];
    const weaknesses: string[] = [];
    const unknowns: string[] = [];
    for (const row of rows) {
      const cell = row.cells.find((c) => c.investigationId === option.id)!;
      if (
        cell.status === 'INSUFFICIENT_EVIDENCE' ||
        cell.status === 'CONFLICTING_EVIDENCE' ||
        cell.display === null
      ) {
        unknowns.push(row.label);
      } else if (cell.isBest) {
        strengths.push(row.label);
      } else if (row.cells.some((c) => c.isBest) && cell.numeric !== null) {
        weaknesses.push(row.label);
      }
    }
    return { investigationId: option.id, label: option.title, strengths, weaknesses, unknowns };
  });

  return {
    rows,
    tradeOffs,
    notes: [
      'Values come only from each investigation’s own sources; see the linked findings for the evidence.',
      'Ranges (such as prices from several sellers) are compared by their midpoint.',
      'Conflicting or missing values are never marked as best or worst.',
      '“Best” only reflects the stated direction for that criterion and is not a recommendation.',
    ],
  };
}
