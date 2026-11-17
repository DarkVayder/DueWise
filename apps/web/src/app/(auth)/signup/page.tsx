import type { Metadata } from 'next';
import Link from 'next/link';
import { getSiteUrl } from '@/lib/env';
import { SignupForm } from './signup-form';

export const metadata: Metadata = { title: 'Create account' };

export default function SignupPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">Create your account</h1>
      <p className="mt-1 text-sm text-muted">Free to use. No payment details required.</p>
      <SignupForm redirectTo={`${getSiteUrl()}/auth/callback?next=/app`} />
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-accent hover:underline">
          Log in
        </Link>
      </p>
    </>
  );
}
