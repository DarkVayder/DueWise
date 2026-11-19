import { Injectable } from '@nestjs/common';
import { ExtractedValue, fieldsForCategory, getField } from '@duewise/shared';
import { detectWarnings, FIELD_EXTRACTORS } from './extractors';
import { markdownToSentences } from './text';
import { valuesAgree } from './values';

export interface Observation {
  fieldKey: string;
  value: ExtractedValue;
  /** The sentence the value came from (untrusted text). */
  excerpt: string;
  sourceId: string;
}

export interface WarningObservation {
  warningId: string;
  label: string;
  excerpt: string;
  sourceId: string;
}

export interface ExtractionResult {
  observations: Observation[];
  warnings: WarningObservation[];
}

export interface ClaimTarget {
  fieldKey: string;
  value: ExtractedValue;
}

const MAX_EXCERPT = 300;

/**
 * Schema-driven, category-specific extraction. The category decides which fields are looked
 * for (see EXTRACTION_FIELDS in @duewise/shared); each field has a deterministic extractor.
 * Only retrieved page content is used — search snippets are discovery material, not evidence.
 */
@Injectable()
export class EvidenceExtractorService {
  extract(
    source: { id: string; contentMarkdown: string | null },
    category: string,
  ): ExtractionResult {
    const result: ExtractionResult = { observations: [], warnings: [] };
    if (!source.contentMarkdown) return result;

    const fields = fieldsForCategory(category);
    for (const sentence of markdownToSentences(source.contentMarkdown)) {
      const excerpt = sentence.slice(0, MAX_EXCERPT);
      for (const field of fields) {
        const extractor = FIELD_EXTRACTORS[field.key as keyof typeof FIELD_EXTRACTORS];
        for (const value of extractor(sentence)) {
          // One observation per distinct value per source keeps repeated mentions from inflating evidence.
          const duplicate = result.observations.some(
            (o) => o.fieldKey === field.key && valuesAgree(o.value, value),
          );
          if (!duplicate)
            result.observations.push({ fieldKey: field.key, value, excerpt, sourceId: source.id });
        }
      }
      for (const warning of detectWarnings(sentence, category)) {
        if (!result.warnings.some((w) => w.warningId === warning.id)) {
          result.warnings.push({
            warningId: warning.id,
            label: warning.label,
            excerpt,
            sourceId: source.id,
          });
        }
      }
    }
    return result;
  }

  /**
   * Finds a checkable claim in the user's question (VERIFY mode), e.g.
   * "Was Northwind Analytics founded in 2015?" → foundedYear = 2015. Returns null when none.
   */
  extractClaim(text: string, category: string): ClaimTarget | null {
    const fields = fieldsForCategory(category);
    for (const sentence of markdownToSentences(text)) {
      for (const field of fields) {
        const extractor = FIELD_EXTRACTORS[field.key as keyof typeof FIELD_EXTRACTORS];
        const [value] = extractor(sentence);
        if (value && getField(field.key)?.aggregation === 'single')
          return { fieldKey: field.key, value };
      }
    }
    return null;
  }
}
