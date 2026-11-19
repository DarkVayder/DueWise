import { resolveProviderMode } from './provider-mode';

const up = { available: true, reason: null };
const down = { available: false, reason: 'Live research is switched off on this server.' };

describe('resolveProviderMode', () => {
  it('AUTO prefers live, then demo, then disabled', () => {
    expect(resolveProviderMode({ requested: 'AUTO', live: up, demoAvailable: true })).toEqual({
      state: 'LIVE',
      mode: 'LIVE',
    });
    expect(resolveProviderMode({ requested: 'AUTO', live: down, demoAvailable: true })).toEqual({
      state: 'DEMO',
      mode: 'DEMO',
    });
    const disabled = resolveProviderMode({ requested: 'AUTO', live: down, demoAvailable: false });
    expect(disabled.state).toBe('DISABLED');
    expect(disabled.state === 'DISABLED' && disabled.reason).toMatch(/switched off.*No demo data/);
  });

  it('LIVE is never silently downgraded to demo', () => {
    expect(resolveProviderMode({ requested: 'LIVE', live: down, demoAvailable: true })).toEqual({
      state: 'DISABLED',
      reason: down.reason,
    });
  });

  it('DEMO never uses live credits', () => {
    expect(resolveProviderMode({ requested: 'DEMO', live: up, demoAvailable: true })).toEqual({
      state: 'DEMO',
      mode: 'DEMO',
    });
    expect(resolveProviderMode({ requested: 'DEMO', live: up, demoAvailable: false }).state).toBe(
      'DISABLED',
    );
  });
});
