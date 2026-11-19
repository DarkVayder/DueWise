import { ProviderError } from '../providers/interfaces/research-provider';

/**
 * Failure of a research job. `message` is shown to users and must stay free of internals.
 * `retryable` failures are re-queued with backoff until the job's attempts are exhausted.
 */
export class ResearchError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ResearchError';
  }

  static from(err: unknown): ResearchError {
    if (err instanceof ResearchError) return err;
    if (err instanceof ProviderError) return new ResearchError(err.message, err.retryable);
    return new ResearchError(
      'Research failed because of an unexpected error. Please try again.',
      true,
    );
  }
}

/** Provider failures that make continuing the current run pointless. */
export function isFatalProviderError(err: unknown): boolean {
  return (
    err instanceof ProviderError &&
    (err.kind === 'auth' || err.kind === 'quota' || err.kind === 'limit')
  );
}
