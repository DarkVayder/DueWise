import { normalizeUrl } from './url-normalizer';
import { prepareContent, toCandidate } from './source-normalizer';

describe('normalizeUrl', () => {
  it.each([
    ['https://www.Example.com/About/', 'https://example.com/About'],
    ['http://example.com:80/a', 'https://example.com/a'],
    ['https://example.com:443/', 'https://example.com'],
    ['https://example.com/a?utm_source=x&b=2&a=1&gclid=z#section', 'https://example.com/a?a=1&b=2'],
    ['https://example.com//a//b/', 'https://example.com/a/b'],
    ['https://example.com:8443/x', 'https://example.com:8443/x'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeUrl(input)?.normalized).toBe(expected);
  });

  it('extracts the domain without www', () => {
    expect(normalizeUrl('https://www.news.example.org/x')?.domain).toBe('news.example.org');
  });

  it('rejects non-http URLs', () => {
    expect(normalizeUrl('mailto:a@b.co')).toBeNull();
    expect(normalizeUrl('nope')).toBeNull();
  });
});

describe('toCandidate', () => {
  it('cleans titles and snippets', () => {
    const c = toCandidate({
      url: 'https://a.example/',
      position: 1,
      title: '  A\n\tTitle  ',
      snippet: 'x'.repeat(5000),
    });
    expect(c?.title).toBe('A Title');
    expect(c?.snippet).toHaveLength(1000);
  });
});

describe('prepareContent', () => {
  it('strips control characters, hashes and truncates', () => {
    const prepared = prepareContent('  # Title\u0000\u0007\n\nBody\t text  ', 10);
    expect(prepared.markdown).toBe('# Title\n\nB');
    expect(prepared.length).toBe('# Title\n\nBody\t text'.length);
    expect(prepared.truncated).toBe(true);
    expect(prepared.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('produces stable hashes for identical content', () => {
    expect(prepareContent('same', 100).hash).toBe(prepareContent(' same ', 100).hash);
  });
});
