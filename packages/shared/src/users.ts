import type { RequestedProviderMode } from './investigations';

export interface UserPreferences {
  /** ISO 3166-1 alpha-2 country used to prefill new investigations. */
  defaultRegion: string | null;
  /** BCP 47 language tag used to prefill new investigations. */
  defaultLanguage: string | null;
  /** Provider mode preselected when starting research. */
  defaultProviderMode: RequestedProviderMode;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  defaultRegion: null,
  defaultLanguage: null,
  defaultProviderMode: 'AUTO',
};

export interface UserProfile {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateProfileInput {
  displayName?: string | null;
  preferences?: Partial<UserPreferences>;
}
