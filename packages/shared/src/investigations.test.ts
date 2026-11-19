import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInvestigationSchema,
  getCategory,
  INVESTIGATION_CATEGORY_KEYS,
  isAssignedCountryCode,
} from './investigations';

test('isAssignedCountryCode accepts assigned codes only', () => {
  for (const code of ['NG', 'US', 'GB', 'KE', 'DE'])
    assert.equal(isAssignedCountryCode(code), true);
  for (const code of ['XX', 'ZZ', 'EU', 'UN', 'ng', 'NGA', '']) {
    assert.equal(isAssignedCountryCode(code), false, code);
  }
});

test('category registry is consistent', () => {
  assert.equal(new Set(INVESTIGATION_CATEGORY_KEYS).size, INVESTIGATION_CATEGORY_KEYS.length);
  assert.equal(getCategory('company')?.label, 'Company');
  assert.equal(getCategory('unknown'), undefined);
});

test('createInvestigationSchema normalises and validates input', () => {
  const parsed = createInvestigationSchema.parse({
    workspaceId: '6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b',
    title: '  Check Acme  ',
    category: 'company',
    query: ' Acme Technologies reviews ',
    region: 'ng',
  });
  assert.equal(parsed.title, 'Check Acme');
  assert.equal(parsed.query, 'Acme Technologies reviews');
  assert.equal(parsed.region, 'NG');
  assert.equal(parsed.mode, 'INVESTIGATE');

  const bad = createInvestigationSchema.safeParse({
    workspaceId: 'nope',
    title: 'x',
    category: 'astrology',
    query: 'a',
    region: 'EU',
  });
  assert.equal(bad.success, false);
  if (!bad.success) {
    const paths = bad.error.issues.map((i) => i.path[0]);
    for (const field of ['workspaceId', 'title', 'category', 'query', 'region']) {
      assert.ok(paths.includes(field), `expected an issue for ${field}`);
    }
  }
});
