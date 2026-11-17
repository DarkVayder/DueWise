import { generateWorkspaceSlug } from './slug';

describe('generateWorkspaceSlug', () => {
  it('appends a random hex suffix to the slugified name', () => {
    expect(generateWorkspaceSlug('Acme Research')).toMatch(/^acme-research-[0-9a-f]{6}$/);
  });

  it('produces different slugs for the same name', () => {
    const slugs = new Set(Array.from({ length: 20 }, () => generateWorkspaceSlug('Same')));
    expect(slugs.size).toBeGreaterThan(1);
  });
});
