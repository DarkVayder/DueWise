/**
 * Converts untrusted Markdown into plain sentences for pattern-based extraction.
 * Nothing here interprets or executes content; it only strips formatting.
 */

const MAX_SENTENCE = 400;

function stripInline(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images → alt text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links → text
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, '$1$2')
    .replace(/<[^>]+>/g, ' ') // stray HTML tags
    .replace(/\s+/g, ' ')
    .trim();
}

function tableRow(line: string): string | null {
  if (!line.startsWith('|')) return null;
  if (/^\|?[\s:|-]+\|?$/.test(line)) return ''; // separator row
  const cells = line
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => stripInline(c))
    .filter((c) => c.length > 0);
  if (cells.length === 0) return '';
  if (cells.length === 2) return `${cells[0]}: ${cells[1]}`;
  return cells.join('; ');
}

export function markdownToSentences(markdown: string): string[] {
  const withoutCode = markdown.replace(/```[\s\S]*?```/g, ' ');
  const sentences: string[] = [];
  for (const rawLine of withoutCode.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    let line = tableRow(trimmed);
    if (line === null) {
      line = stripInline(
        trimmed
          .replace(/^#{1,6}\s+/, '')
          .replace(/^>\s*/, '')
          .replace(/^([-*+]|\d+[.)])\s+/, ''),
      );
    }
    if (!line) continue;
    for (const part of line.split(/(?<=[.!?])\s+(?=["“(]?[A-Z0-9$€£₦])/)) {
      const sentence = part.trim();
      if (sentence.length >= 2) sentences.push(sentence.slice(0, MAX_SENTENCE));
    }
  }
  return sentences;
}

/** True when a negation word appears shortly before `index`. */
export function negatedBefore(sentence: string, index: number): boolean {
  const before = sentence.slice(Math.max(0, index - 30), index).toLowerCase();
  return /\b(no|not|never|without|free of|zero)\b[^.]*$/.test(before);
}
