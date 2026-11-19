'use client';

import { useActionState } from 'react';
import type { UserProfile } from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Field, Input, Select } from '@/components/ui/primitives';
import { updatePreferences, updateProfile, type SettingsState } from './actions';

function Feedback({ state }: { state: SettingsState }) {
  if (state.error) return <Alert>{state.error}</Alert>;
  if (state.ok) return <Alert tone="success">{state.ok}</Alert>;
  return null;
}

export function ProfileForm({ me }: { me: UserProfile }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(updateProfile, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Email" htmlFor="email" hint="Managed by your sign-in provider.">
        <Input id="email" value={me.email} disabled readOnly />
      </Field>
      <Field label="Display name" htmlFor="displayName">
        <Input
          id="displayName"
          name="displayName"
          defaultValue={me.displayName ?? ''}
          maxLength={120}
        />
      </Field>
      <Feedback state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save profile'}
      </Button>
    </form>
  );
}

export function PreferencesForm({
  me,
  countries,
  liveAvailable,
}: {
  me: UserProfile;
  countries: Array<{ code: string; name: string }>;
  liveAvailable: boolean;
}) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(updatePreferences, {});
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Default country focus"
          htmlFor="defaultRegion"
          hint="Prefills new investigations."
        >
          <Select
            id="defaultRegion"
            name="defaultRegion"
            defaultValue={me.preferences.defaultRegion ?? ''}
          >
            <option value="">Global</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Default language" htmlFor="defaultLanguage" hint="BCP 47 tag, e.g. en.">
          <Input
            id="defaultLanguage"
            name="defaultLanguage"
            defaultValue={me.preferences.defaultLanguage ?? ''}
            maxLength={20}
          />
        </Field>
      </div>
      <Field
        label="Default data source"
        htmlFor="defaultProviderMode"
        hint={
          liveAvailable
            ? undefined
            : 'Live research is currently unavailable on this server; Automatic will use demo data.'
        }
      >
        <Select
          id="defaultProviderMode"
          name="defaultProviderMode"
          defaultValue={me.preferences.defaultProviderMode}
        >
          <option value="AUTO">Automatic (live if available, else demo)</option>
          <option value="LIVE">Live web research</option>
          <option value="DEMO">Demo data only</option>
        </Select>
      </Field>
      <Feedback state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? 'Saving…' : 'Save preferences'}
      </Button>
    </form>
  );
}
