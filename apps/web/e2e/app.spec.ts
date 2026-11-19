import { expect, test, type Page } from '@playwright/test';

const unique = () => Math.random().toString(36).slice(2, 8);
const password = 'correct-horse-battery';

async function signUp(page: Page, name: string): Promise<string> {
  const email = `${name.toLowerCase()}-${unique()}@example.com`;
  await page.goto('/signup');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/app$/);
  return email;
}

async function runSample(page: Page, title: RegExp) {
  await page.goto('/app');
  const row = page.locator('li').filter({ hasText: title });
  await row.getByRole('button', { name: 'Run' }).click();
  await expect(page).toHaveURL(/\/app\/investigations\/[0-9a-f-]{36}$/);
  // Progress is shown while the background worker runs, then the page refreshes itself.
  await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible({
    timeout: 45_000,
  });
}

test.describe('public site', () => {
  test('landing, product, features and example report render', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Know before you commit.' })).toBeVisible();
    await page.getByRole('link', { name: 'See an example report' }).click();
    await expect(page.getByRole('heading', { name: 'Example report' })).toBeVisible();
    await expect(
      page.getByText('Founding year: sources disagree (2015 vs 2017 vs 2016)'),
    ).toBeVisible();
    await expect(page.getByText(/fictional company/i).first()).toBeVisible();
    await page.goto('/product');
    await expect(page.getByRole('heading', { name: 'How Duewise works' })).toBeVisible();
    await page.goto('/features');
    await expect(page.getByRole('heading', { name: 'Features' })).toBeVisible();
  });

  test('protected pages redirect to login', async ({ page }) => {
    await page.goto('/app/investigations');
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Finvestigations/);
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  });

  test('sets security headers', async ({ request }) => {
    const res = await request.get('/');
    expect(res.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers()['x-frame-options']).toBe('DENY');
  });
});

test.describe('research workflow', () => {
  test('sign up, run a sample investigation, explore evidence and export the report', async ({
    page,
  }) => {
    await signUp(page, 'Ada');
    await expect(page.getByRole('heading', { name: /Welcome back, Ada/ })).toBeVisible();
    await expect(page.getByLabel('Active workspace').locator('option:checked')).toHaveText(
      'Personal (personal)',
    );

    await runSample(page, /Northwind Analytics/);
    await expect(
      page.getByRole('heading', { name: 'Sample: Northwind Analytics Ltd' }),
    ).toBeVisible();
    await expect(page.getByText('Demo data').first()).toBeVisible();

    // Overview highlights the conflict and the warning sign.
    await expect(
      page.getByText('Founding year: sources disagree (2015 vs 2017 vs 2016)').first(),
    ).toBeVisible();
    await expect(page.getByText('Reports of late or unpaid salaries').first()).toBeVisible();

    // Findings tab with quoted evidence.
    await page.getByRole('link', { name: 'findings', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Registration number: RC-1849203' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Conflicting evidence', exact: true }).click();
    await expect(page.getByText('Date of incorporation: 14 March 2017')).toBeVisible();

    // Sources tab shows retrieved text as plain text.
    await page.getByRole('link', { name: 'sources', exact: true }).click();
    await page.getByRole('link', { name: /NORTHWIND ANALYTICS LIMITED/ }).click();
    await expect(page.getByText(/Retrieved text \(\d[\d,]* characters/)).toBeVisible();

    // Report tab and PDF export.
    await page.getByRole('link', { name: 'report', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Conflicting evidence' })).toBeVisible();
    await expect(page.getByText('based on demo data about fictional subjects')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(
      /^duewise-sample-northwind-analytics-ltd-v1\.pdf$/,
    );

    // Report library lists it.
    await page.getByRole('link', { name: 'Reports', exact: true }).first().click();
    await expect(page.getByRole('link', { name: 'Sample: Northwind Analytics Ltd' })).toBeVisible();
  });

  test('create an investigation with the form, verify a claim, and compare two products', async ({
    page,
  }) => {
    await signUp(page, 'Grace');

    // Full form: verify mode with demo data.
    await page.goto('/app/investigations/new');
    await page.getByText('Verify a claim').click();
    await page.getByLabel('Title').fill('Founding year check');
    await page.getByLabel('Claim to check').fill('Was Northwind Analytics really founded in 2015?');
    await page.getByLabel('Data source').selectOption('DEMO');
    await page.getByRole('button', { name: 'Create investigation' }).click();
    await expect(page).toHaveURL(/\/app\/investigations\/[0-9a-f-]{36}/);
    await expect(page.getByText('Completed', { exact: true }).first()).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.getByText('Claim assessment')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Founding year: 2015' })).toBeVisible();

    // Two products, then compare.
    await runSample(page, /Lumen 14 laptop/);
    await runSample(page, /Corvo 14 laptop/);
    await page.goto('/app/compare');
    await page.getByText('Sample: Lumen 14 laptop').click();
    await page.getByText('Sample: Corvo 14 laptop').click();
    await page.getByRole('button', { name: /Compare 2 options/ }).click();
    await expect(page).toHaveURL(/\/app\/comparisons\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('rowheader', { name: /Price/ })).toBeVisible();
    await expect(page.getByText('Best').first()).toBeVisible();
    await expect(page.getByText('Trade-offs').first()).toBeVisible();

    // Investigations list search.
    await page.goto('/app/investigations?q=founding');
    await expect(page.getByRole('link', { name: 'Founding year check' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sample: Lumen 14 laptop' })).toHaveCount(0);
  });

  test('settings, team workspace and isolation between users', async ({ page, browser }) => {
    const ownerEmail = await signUp(page, 'Owner');

    await page.goto('/app/settings');
    await page.getByLabel('Default country focus').selectOption('NG');
    await page.getByLabel('Default data source').selectOption('DEMO');
    await page.getByRole('button', { name: 'Save preferences' }).click();
    await expect(page.getByText('Research preferences saved.')).toBeVisible();

    // A private investigation in the owner's personal workspace.
    await runSample(page, /Global Futures Fellowship/);
    const privateUrl = page.url();
    await expect(page.getByText('Payment requested in gift cards').first()).toBeVisible();

    // A second user cannot open it.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const otherEmail = await signUp(otherPage, 'Mallory');
    await otherPage.goto(privateUrl);
    await expect(otherPage.getByRole('heading', { name: 'Page not found' })).toBeVisible();

    // The owner creates a team workspace and adds the second user as a viewer.
    await page.goto('/app/workspaces');
    await page.getByLabel('Workspace name').fill('Due diligence team');
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await expect(page.getByRole('heading', { name: 'Due diligence team' })).toBeVisible();
    await page.getByLabel('Email').fill(otherEmail);
    await page.getByLabel('Role').selectOption('VIEWER');
    await page.getByRole('button', { name: 'Add member' }).click();
    await expect(page.getByText('Member added.')).toBeVisible();
    await expect(page.getByRole('cell', { name: new RegExp(otherEmail) })).toBeVisible();

    // The viewer sees the team workspace but cannot start research there.
    await otherPage.goto('/app');
    await otherPage.getByLabel('Active workspace').selectOption({ label: 'Due diligence team' });
    await expect(otherPage.getByText('You have view-only access to this workspace.')).toBeVisible();
    expect(ownerEmail).not.toBe(otherEmail);
    await other.close();

    // Sign out and back in.
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel('Email').fill(ownerEmail);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page).toHaveURL(/\/app$/);
  });
});
