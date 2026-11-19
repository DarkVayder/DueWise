import PDFDocument from 'pdfkit';
import {
  FINDING_STATUS_LABELS,
  FindingStatus,
  ReportContent,
  ReportFindingEntry,
  SOURCE_TYPE_LABELS,
} from '@duewise/shared';

/**
 * Server-side PDF rendering with pdfkit (MIT, no external service). Built from the structured
 * report content, never from HTML, so untrusted page text cannot inject markup or scripts.
 */

const NAVY = '#0f1b2d';
const MUTED = '#5b6678';
const ACCENT = '#0e7c7b';
const STATUS_COLOUR: Record<FindingStatus, string> = {
  SUPPORTED: '#1f7a4d',
  PARTIALLY_SUPPORTED: '#8a6d1d',
  CONFLICTING_EVIDENCE: '#b45309',
  CONTRADICTED: '#b42318',
  INSUFFICIENT_EVIDENCE: '#5b6678',
};

// Characters beyond Latin-1 that the standard PDF fonts (WinAnsi) can still draw.
const WIN_ANSI_EXTRAS = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);
const REPLACEMENTS: Record<string, string> = {
  '₦': 'NGN ',
  '→': '->',
  '←': '<-',
  '≥': '>=',
  '≤': '<=',
  '≈': '~',
  '✓': 'v',
};

/** Maps text onto what the built-in Helvetica font can render. */
export function pdfSafe(text: string): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0)!;
    if (
      code === 9 ||
      code === 10 ||
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 255) ||
      WIN_ANSI_EXTRAS.has(ch)
    ) {
      out += ch;
    } else if (REPLACEMENTS[ch]) {
      out += REPLACEMENTS[ch];
    } else {
      const stripped = ch.normalize('NFKD').replace(/[̀-ͯ]/g, '');
      out += /^[\x20-\x7e]+$/.test(stripped) ? stripped : '?';
    }
  }
  return out;
}

export function renderReportPdf(report: ReportContent, version: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 56, bottom: 64, left: 56, right: 56 },
      bufferPages: true,
      info: {
        Title: pdfSafe(report.title),
        Author: 'Duewise',
        Subject: pdfSafe(report.question),
        Creator: 'Duewise report generator',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const text = (value: string, opts: PDFKit.Mixins.TextOptions = {}) =>
      doc.text(pdfSafe(value), { width, ...opts });

    // --- Header ---------------------------------------------------------------------
    doc.font('Helvetica-Bold').fontSize(9).fillColor(ACCENT);
    text('DUEWISE EVIDENCE REPORT');
    doc.moveDown(0.3);
    doc.font('Helvetica-Bold').fontSize(20).fillColor(NAVY);
    text(report.title);
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(9.5).fillColor(MUTED);
    text(`Question: ${report.question}`);
    text(
      [
        `Category: ${report.category}`,
        `Mode: ${report.mode.toLowerCase()}`,
        `Data: ${report.providerMode === 'DEMO' ? 'demo data (fictional)' : 'live web research'}`,
        report.region ? `Region: ${report.region}` : null,
        `Version ${version}`,
        `Generated ${report.generatedAt.slice(0, 16).replace('T', ' ')} UTC`,
      ]
        .filter(Boolean)
        .join('  |  '),
    );
    doc.moveDown(0.8);

    const heading = (title: string) => {
      if (doc.y > doc.page.height - 140) doc.addPage();
      doc.moveDown(0.6);
      doc.font('Helvetica-Bold').fontSize(13).fillColor(NAVY);
      text(title);
      doc
        .moveTo(doc.page.margins.left, doc.y + 2)
        .lineTo(doc.page.margins.left + width, doc.y + 2)
        .strokeColor('#dfe3ea')
        .lineWidth(0.7)
        .stroke();
      doc.moveDown(0.5);
    };

    const refs = (e: ReportFindingEntry) =>
      [
        e.supports.length ? `Supported by ${e.supports.map((n) => `[${n}]`).join('')}` : null,
        e.contradicts.length
          ? `Contradicted by ${e.contradicts.map((n) => `[${n}]`).join('')}`
          : null,
        e.mentions.length ? `Mentioned in ${e.mentions.map((n) => `[${n}]`).join('')}` : null,
      ]
        .filter(Boolean)
        .join('; ');

    const finding = (e: ReportFindingEntry) => {
      if (doc.y > doc.page.height - 120) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(NAVY);
      text(e.claim);
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(STATUS_COLOUR[e.status]);
      text(
        `${FINDING_STATUS_LABELS[e.status].toUpperCase()}  ·  confidence ${e.confidence.toFixed(2)}`,
      );
      doc.font('Helvetica').fontSize(9.5).fillColor('#2b3647');
      text(e.explanation);
      const r = refs(e);
      if (r) {
        doc.font('Helvetica-Oblique').fontSize(8.5).fillColor(MUTED);
        text(r);
      }
      doc.moveDown(0.6);
    };

    const section = (title: string, list: ReportFindingEntry[]) => {
      if (!list.length) return;
      heading(title);
      list.forEach(finding);
    };

    heading('Summary');
    doc.font('Helvetica').fontSize(10.5).fillColor(NAVY);
    text(report.summary.headline);

    if (report.claimAssessment) section('Claim assessment', [report.claimAssessment]);
    section('Key findings', report.keyFindings);
    section('Conflicting evidence', report.conflicts);
    section('Warning signs', report.warnings);
    section('Not found', report.gaps);

    heading('Sources');
    for (const s of report.sources) {
      if (doc.y > doc.page.height - 100) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY);
      text(`[${s.ref}] ${s.title}`);
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED);
      text(
        `${s.domain} · ${SOURCE_TYPE_LABELS[s.sourceType]}${s.status === 'RETRIEVED' ? '' : ` · ${s.status.toLowerCase()}`}${
          s.retrievedAt ? ` · retrieved ${s.retrievedAt.slice(0, 10)}` : ''
        }`,
      );
      doc.fillColor(ACCENT);
      text(s.url, /^https?:\/\//i.test(s.url) ? { link: s.url, underline: true } : {});
      doc.moveDown(0.4);
    }

    heading('Limitations');
    doc.font('Helvetica').fontSize(9.5).fillColor('#2b3647');
    report.limitations.forEach((l) => text(`•  ${l}`, { paragraphGap: 3 }));

    heading('Method');
    report.methodology.forEach((m) => text(`•  ${m}`, { paragraphGap: 3 }));

    doc.moveDown(1);
    doc.font('Helvetica-Oblique').fontSize(9).fillColor(MUTED);
    text(report.disclaimer);

    // --- Footer on every page ---------------------------------------------------------
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(8).fillColor(MUTED);
      doc.text(
        pdfSafe(
          `Duewise · ${report.providerMode === 'DEMO' ? 'Demo data · ' : ''}Page ${i - range.start + 1} of ${range.count}`,
        ),
        doc.page.margins.left,
        doc.page.height - 40,
        { width, align: 'center', lineBreak: false },
      );
      doc.page.margins.bottom = bottom;
    }
    doc.end();
  });
}
