/** Identity established from a verified Supabase access token. */
export interface AuthIdentity {
  userId: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface AuthenticatedRequest {
  user: AuthIdentity;
}
