import type { ProviderMode, RequestedProviderMode } from '@duewise/shared';

export interface ModeInputs {
  requested: RequestedProviderMode;
  live: { available: boolean; reason: string | null };
  /** A demo dataset exists for this investigation. */
  demoAvailable: boolean;
}

export type ModeDecision =
  { state: 'LIVE' | 'DEMO'; mode: ProviderMode } | { state: 'DISABLED'; reason: string };

const NO_DEMO =
  'No demo data is available for this subject. Try one of the sample investigations, or use live research when it is available.';

/**
 * Resolves which provider a run uses. Pure function so the policy is easy to test.
 *
 * - LIVE: only when live research is available; never silently downgraded.
 * - DEMO: only when a demo dataset matches the investigation.
 * - AUTO: LIVE when available, otherwise DEMO, otherwise DISABLED.
 */
export function resolveProviderMode({ requested, live, demoAvailable }: ModeInputs): ModeDecision {
  if (requested === 'LIVE') {
    return live.available
      ? { state: 'LIVE', mode: 'LIVE' }
      : { state: 'DISABLED', reason: live.reason ?? 'Live research is unavailable.' };
  }
  if (requested === 'DEMO') {
    return demoAvailable ? { state: 'DEMO', mode: 'DEMO' } : { state: 'DISABLED', reason: NO_DEMO };
  }
  if (live.available) return { state: 'LIVE', mode: 'LIVE' };
  if (demoAvailable) return { state: 'DEMO', mode: 'DEMO' };
  return {
    state: 'DISABLED',
    reason: `${live.reason ?? 'Live research is unavailable.'} ${NO_DEMO}`,
  };
}
