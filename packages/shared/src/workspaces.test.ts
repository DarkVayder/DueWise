import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceSchema, hasRoleAtLeast, slugifyWorkspaceName } from './workspaces';

test('slugifyWorkspaceName produces URL-safe slugs', () => {
  assert.equal(slugifyWorkspaceName('Acme Research Team'), 'acme-research-team');
  assert.equal(slugifyWorkspaceName('  Lagos -- Property  Search!! '), 'lagos-property-search');
  assert.equal(slugifyWorkspaceName('Café Société'), 'cafe-societe');
  assert.equal(slugifyWorkspaceName('!!!'), 'workspace');
  assert.ok(slugifyWorkspaceName('x'.repeat(200)).length <= 48);
});

test('hasRoleAtLeast respects role hierarchy', () => {
  assert.equal(hasRoleAtLeast('OWNER', 'ADMIN'), true);
  assert.equal(hasRoleAtLeast('ADMIN', 'ADMIN'), true);
  assert.equal(hasRoleAtLeast('MEMBER', 'ADMIN'), false);
  assert.equal(hasRoleAtLeast('VIEWER', 'MEMBER'), false);
});

test('createWorkspaceSchema trims and bounds names', () => {
  assert.deepEqual(createWorkspaceSchema.parse({ name: '  My team  ' }), { name: 'My team' });
  assert.equal(createWorkspaceSchema.safeParse({ name: ' a ' }).success, false);
  assert.equal(createWorkspaceSchema.safeParse({ name: 'x'.repeat(81) }).success, false);
});
