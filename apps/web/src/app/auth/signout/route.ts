import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * POST-only so that sign-out cannot be triggered by a cross-site link or image.
 * Redirects with a relative Location so the CSP `form-action 'self'` check always matches the
 * origin the browser used (an absolute URL built from the request can name a different host).
 */
export async function POST() {
  const supabase = await createSupabaseServerClient();
  await supabase?.auth.signOut();
  return new Response(null, { status: 303, headers: { Location: '/login' } });
}
