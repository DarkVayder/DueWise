import { pdfSafe } from './report-pdf';

describe('pdfSafe', () => {
  it('keeps Latin-1 and WinAnsi punctuation', () => {
    expect(pdfSafe('Café — “quoted” … 50 €')).toBe('Café — “quoted” … 50 €');
  });

  it('maps or replaces characters the built-in fonts cannot draw', () => {
    expect(pdfSafe('₦45,000 → ok ≥ 2')).toBe('NGN 45,000 -> ok >= 2');
    expect(pdfSafe('Łódź')).toBe('?ódz');
    expect(pdfSafe('名字')).toBe('??');
  });
});
