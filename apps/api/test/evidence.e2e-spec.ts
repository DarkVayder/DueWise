import { INestApplication } from '@nestjs/common';
import type { FindingView } from '@duewise/shared';
import { ResearchWorkerService } from '../src/modules/research/research-worker.service';
import { api, auth, createTestApp, makeUser, personalWorkspaceId, TestUser } from './helpers';

describe('Evidence engine: findings, analysis, reports and comparisons (e2e)', () => {
  let app: INestApplication;
  let worker: ResearchWorkerService;
  let alice: TestUser;
  let bob: TestUser;
  let ws: string;

  const research = async (body: Record<string, unknown>) => {
    const inv = await api(app)
      .post('/api/v1/investigations')
      .set(auth(alice))
      .send({ workspaceId: ws, ...body })
      .expect(201);
    await api(app)
      .post(`/api/v1/investigations/${inv.body.id}/run`)
      .set(auth(alice))
      .send({ providerMode: 'DEMO' })
      .expect(202);
    await worker.drain();
    return inv.body.id as string;
  };
  const findings = async (id: string) =>
    (await api(app).get(`/api/v1/investigations/${id}/findings`).set(auth(alice)).expect(200))
      .body as FindingView[];
  const byField = (list: FindingView[], key: string) => list.find((f) => f.fieldKey === key);

  beforeAll(async () => {
    app = await createTestApp();
    worker = app.get(ResearchWorkerService);
    alice = await makeUser('Alice');
    bob = await makeUser('Bob');
    ws = await personalWorkspaceId(app, alice);
    await personalWorkspaceId(app, bob);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('company investigation', () => {
    let id: string;
    let list: FindingView[];

    beforeAll(async () => {
      id = await research({
        title: 'Should I join Northwind Analytics?',
        category: 'company',
        query: 'Northwind Analytics company reviews',
        region: 'NG',
      });
      list = await findings(id);
    });

    it('classifies sources during selection', async () => {
      const sources = (
        await api(app).get(`/api/v1/investigations/${id}/sources`).set(auth(alice)).expect(200)
      ).body.items;
      const types = Object.fromEntries(
        sources.map((s: { domain: string; id: string }) => [s.domain, s.id]),
      );
      expect(Object.keys(types)).toEqual(
        expect.arrayContaining([
          'northwind-analytics.example',
          'registry.ng-business.example',
          'workvoices.example',
        ]),
      );
    });

    it('reports the conflicting founding year with attributed evidence', () => {
      const founded = byField(list, 'foundedYear')!;
      expect(founded).toMatchObject({
        kind: 'fact',
        status: 'CONFLICTING_EVIDENCE',
        claim: 'Founding year: sources disagree (2015 vs 2017 vs 2016)',
        label: 'Founding year',
      });
      expect(founded.sources).toHaveLength(3);
      expect(founded.sources.map((s) => s.excerpt)).toContain(
        'Date of incorporation: 14 March 2017',
      );
      expect(
        founded.sources.find((s) => s.domain === 'registry.ng-business.example')?.sourceType,
      ).toBe('registry');
    });

    it('supports facts confirmed by independent domains', () => {
      expect(byField(list, 'registrationNumber')).toMatchObject({
        status: 'SUPPORTED',
        claim: 'Registration number: RC-1849203',
      });
      expect(byField(list, 'address')).toMatchObject({ status: 'SUPPORTED' });
      expect(byField(list, 'companyStatus')).toMatchObject({
        status: 'PARTIALLY_SUPPORTED',
        claim: 'Registration status: active',
      });
    });

    it('surfaces warning signs as warnings, not verdicts', () => {
      const late = byField(list, 'warning:late-salaries')!;
      expect(late).toMatchObject({ kind: 'warning', status: 'PARTIALLY_SUPPORTED' });
      expect(late.explanation).toMatch(/not proof/);
      expect(late.sources[0]?.domain).toBe('workvoices.example');
    });

    it('filters findings by status and kind', async () => {
      const warnings = (
        await api(app)
          .get(`/api/v1/investigations/${id}/findings`)
          .query({ kind: 'warning' })
          .set(auth(alice))
          .expect(200)
      ).body as FindingView[];
      expect(warnings.length).toBeGreaterThan(0);
      expect(warnings.every((f) => f.kind === 'warning')).toBe(true);
      await api(app)
        .get(`/api/v1/investigations/${id}/findings`)
        .query({ status: 'MAYBE' })
        .set(auth(alice))
        .expect(400);
    });

    it('summarises evidence coverage and attention points', async () => {
      const analysis = (
        await api(app).get(`/api/v1/investigations/${id}/analysis`).set(auth(alice)).expect(200)
      ).body;
      expect(analysis).toMatchObject({
        mode: 'INVESTIGATE',
        providerMode: 'DEMO',
        sources: { retrieved: 4, failed: 1, independentDomains: 4 },
        coverage: { missing: [] },
      });
      expect(analysis.coverage.expected.sort()).toEqual([
        'companyStatus',
        'foundedYear',
        'registrationNumber',
      ]);
      expect(analysis.attention.map((a: { claim: string }) => a.claim)).toEqual(
        expect.arrayContaining([
          'Founding year: sources disagree (2015 vs 2017 vs 2016)',
          'Reports of late or unpaid salaries',
        ]),
      );
      expect(analysis.limitations).toEqual(
        expect.arrayContaining(['Based on demo data, not live web research.']),
      );
      expect(analysis.method).toMatch(/No AI model is used/);
    });

    it('produces a versioned, traceable report', async () => {
      const report = (
        await api(app).get(`/api/v1/investigations/${id}/report`).set(auth(alice)).expect(200)
      ).body;
      expect(report.version).toBe(1);
      const { content, markdown } = report;
      expect(content.sources).toHaveLength(5);
      expect(content.conflicts.map((c: { label: string }) => c.label)).toContain('Founding year');
      const conflict = content.conflicts.find(
        (c: { label: string }) => c.label === 'Founding year',
      );
      expect(conflict.mentions.length).toBe(3);
      expect(conflict.mentions.every((n: number) => n >= 1 && n <= content.sources.length)).toBe(
        true,
      );
      expect(content.limitations[0]).toMatch(/demo data.*Fictional sample data/);
      expect(content.methodology[0]).toMatch(
        /^Searches run: "Northwind Analytics company reviews"/,
      );
      expect(content.disclaimer).toMatch(/not a verified truth/);
      expect(markdown.startsWith('# Should I join Northwind Analytics?\n')).toBe(true);
      expect(markdown).toContain('## Conflicting evidence');
      expect(markdown).toContain('## Sources');

      // Re-running creates a new version; the earlier one stays available unchanged.
      await api(app)
        .post(`/api/v1/investigations/${id}/run`)
        .set(auth(alice))
        .send({ providerMode: 'DEMO' })
        .expect(202);
      await worker.drain();
      const versions = (
        await api(app).get(`/api/v1/investigations/${id}/reports`).set(auth(alice)).expect(200)
      ).body;
      expect(versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
      const v1 = (await api(app).get(`/api/v1/reports/${report.id}`).set(auth(alice)).expect(200))
        .body;
      expect(v1.content.generatedAt).toBe(content.generatedAt);
    });

    it('hides findings, analysis and reports from non-members', async () => {
      const report = (
        await api(app).get(`/api/v1/investigations/${id}/report`).set(auth(alice)).expect(200)
      ).body;
      await api(app).get(`/api/v1/investigations/${id}/findings`).set(auth(bob)).expect(404);
      await api(app).get(`/api/v1/investigations/${id}/analysis`).set(auth(bob)).expect(404);
      await api(app).get(`/api/v1/investigations/${id}/report`).set(auth(bob)).expect(404);
      await api(app).get(`/api/v1/investigations/${id}/reports`).set(auth(bob)).expect(404);
      await api(app).get(`/api/v1/reports/${report.id}`).set(auth(bob)).expect(404);
    });
  });

  it('assesses the claim in VERIFY mode', async () => {
    const id = await research({
      title: 'Founding year check',
      category: 'company',
      mode: 'VERIFY',
      query: 'Was Northwind Analytics really founded in 2015?',
    });
    const list = await findings(id);
    expect(list[0]).toMatchObject({
      kind: 'claim',
      fieldKey: 'foundedYear',
      claim: 'Founding year: 2015',
      status: 'CONFLICTING_EVIDENCE',
    });
    const relationships = list[0]!.sources.map((s) => `${s.domain}:${s.relationship}`).sort();
    expect(relationships).toEqual([
      'northwind-analytics.example:SUPPORTS',
      'registry.ng-business.example:CONTRADICTS',
      'techdesk-africa.example:CONTRADICTS',
    ]);
    const report = (
      await api(app).get(`/api/v1/investigations/${id}/report`).set(auth(alice)).expect(200)
    ).body;
    expect(report.content.claimAssessment).toMatchObject({
      status: 'CONFLICTING_EVIDENCE',
      supports: [expect.any(Number)],
    });
    expect(report.content.summary.headline).toMatch(
      /^Claim checked \(Founding year: 2015\): conflicting evidence\./,
    );
  });

  it('flags the lookalike scholarship site and the fee conflict', async () => {
    const id = await research({
      title: 'Global Futures Fellowship check',
      category: 'opportunity',
      query: 'Global Futures Fellowship scholarship application fee',
    });
    const list = await findings(id);
    const fee = byField(list, 'applicationFee')!;
    expect(fee.status).toBe('CONFLICTING_EVIDENCE');
    expect(fee.explanation).toMatch(/common warning sign/);
    expect(byField(list, 'warning:multiple-subject-domains')?.explanation).toMatch(
      /globalfutures-foundation\.example.*global-futures-fellowship-apply\.example|global-futures-fellowship-apply\.example.*globalfutures-foundation\.example/,
    );
    for (const key of [
      'gift-card-payment',
      'messaging-app',
      'pressure-to-act',
      'advises-not-to-pay',
    ]) {
      expect(byField(list, `warning:${key}`)).toBeDefined();
    }
    expect(byField(list, 'deadline')).toMatchObject({
      status: 'PARTIALLY_SUPPORTED',
      claim: 'Deadline: 31 January',
    });
  });

  describe('comparisons', () => {
    let lumen: string;
    let corvo: string;

    beforeAll(async () => {
      lumen = await research({
        title: 'Lumen 14',
        category: 'product',
        query: 'Lumen 14 laptop review battery life',
      });
      corvo = await research({
        title: 'Corvo 14',
        category: 'product',
        query: 'Corvo 14 laptop review battery life',
      });
    });

    it('compares options side by side with evidence and trade-offs', async () => {
      const res = await api(app)
        .post(`/api/v1/investigations/${lumen}/compare`)
        .set(auth(alice))
        .send({ optionIds: [corvo] })
        .expect(201);
      const comparison = res.body;
      expect(comparison.title).toBe('Lumen 14 vs Corvo 14');
      expect(comparison.options.map((o: { label: string }) => o.label)).toEqual([
        'Lumen 14',
        'Corvo 14',
      ]);
      expect(comparison.criteria).toEqual(
        expect.arrayContaining(['price', 'rating', 'batteryLife', 'weight', 'memory', 'storage']),
      );

      const row = (key: string) =>
        comparison.result.rows.find((r: { fieldKey: string }) => r.fieldKey === key);
      const best = (key: string) => row(key).cells.map((c: { isBest: boolean }) => c.isBest);
      expect(best('price')).toEqual([false, true]);
      expect(best('weight')).toEqual([true, false]);
      // Lumen's battery evidence conflicts (advertised vs measured), so it is not ranked.
      expect(row('batteryLife').cells[0].status).toBe('CONFLICTING_EVIDENCE');
      expect(best('batteryLife')).toEqual([false, false]);
      // Identical specs are not a trade-off.
      expect(best('memory')).toEqual([false, false]);
      expect(row('price').cells[1].sourceIds.length).toBeGreaterThan(0);

      const lumenTradeOffs = comparison.result.tradeOffs[0];
      expect(lumenTradeOffs.strengths).toContain('Weight');
      expect(lumenTradeOffs.weaknesses).toContain('Price');
      expect(lumenTradeOffs.unknowns).toContain('Battery life');

      const listed = (
        await api(app)
          .get(`/api/v1/investigations/${lumen}/comparisons`)
          .set(auth(alice))
          .expect(200)
      ).body;
      expect(listed[0].id).toBe(comparison.id);
      await api(app).get(`/api/v1/comparisons/${comparison.id}`).set(auth(alice)).expect(200);
      await api(app).get(`/api/v1/comparisons/${comparison.id}`).set(auth(bob)).expect(404);
    });

    it('accepts explicit criteria and rejects unknown ones', async () => {
      const res = await api(app)
        .post(`/api/v1/investigations/${lumen}/compare`)
        .set(auth(alice))
        .send({ optionIds: [corvo], criteria: ['weight'], title: 'Weight only' })
        .expect(201);
      expect(res.body.criteria).toEqual(['weight']);
      await api(app)
        .post(`/api/v1/investigations/${lumen}/compare`)
        .set(auth(alice))
        .send({ optionIds: [corvo], criteria: ['foundedYear'] })
        .expect(400);
    });

    it('requires completed research and the same workspace', async () => {
      const draft = await api(app)
        .post('/api/v1/investigations')
        .set(auth(alice))
        .send({
          workspaceId: ws,
          title: 'Not yet run',
          category: 'product',
          query: 'Lumen 14 laptop',
        })
        .expect(201);
      await api(app)
        .post(`/api/v1/investigations/${lumen}/compare`)
        .set(auth(alice))
        .send({ optionIds: [draft.body.id] })
        .expect(409);

      const team = await api(app)
        .post('/api/v1/workspaces')
        .set(auth(alice))
        .send({ name: 'Other team' })
        .expect(201);
      const elsewhere = await api(app)
        .post('/api/v1/investigations')
        .set(auth(alice))
        .send({
          workspaceId: team.body.id,
          title: 'Elsewhere',
          category: 'product',
          query: 'Corvo 14 laptop',
        })
        .expect(201);
      await api(app)
        .post(`/api/v1/investigations/${lumen}/compare`)
        .set(auth(alice))
        .send({ optionIds: [elsewhere.body.id] })
        .expect(400);

      // Bob cannot use Alice's investigations as options.
      const bobWs = await personalWorkspaceId(app, bob);
      const bobInv = await api(app)
        .post('/api/v1/investigations')
        .set(auth(bob))
        .send({ workspaceId: bobWs, title: 'Bob', category: 'product', query: 'Lumen 14 laptop' })
        .expect(201);
      await api(app)
        .post(`/api/v1/investigations/${bobInv.body.id}/compare`)
        .set(auth(bob))
        .send({ optionIds: [corvo] })
        .expect(404);
    });
  });
});
