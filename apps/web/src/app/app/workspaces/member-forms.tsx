'use client';

import { useActionState } from 'react';
import type { WorkspaceRole } from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Field, Input, Select } from '@/components/ui/primitives';
import { addMember, changeMemberRole, removeMember, type FormState } from './actions';

export function AddMemberForm({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addMember, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <Field
        label="Email"
        htmlFor="member-email"
        hint="The person must already have a Duewise account."
      >
        <Input id="member-email" name="email" type="email" required maxLength={254} />
      </Field>
      <Field label="Role" htmlFor="member-role">
        <Select id="member-role" name="role" defaultValue="MEMBER">
          <option value="ADMIN">Admin: manage members and settings</option>
          <option value="MEMBER">Member: create and run investigations</option>
          <option value="VIEWER">Viewer: read only</option>
        </Select>
      </Field>
      {state.error && <Alert>{state.error}</Alert>}
      {state.ok && <Alert tone="success">Member added.</Alert>}
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? 'Adding…' : 'Add member'}
      </Button>
    </form>
  );
}

export function MemberRoleSelect({
  workspaceId,
  memberId,
  role,
}: {
  workspaceId: string;
  memberId: string;
  role: WorkspaceRole;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(changeMemberRole, {});
  return (
    <form action={action}>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="memberId" value={memberId} />
      <label className="sr-only" htmlFor={`role-${memberId}`}>
        Role
      </label>
      <Select
        id={`role-${memberId}`}
        name="role"
        defaultValue={role}
        disabled={pending}
        className="h-8 w-auto text-xs"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        <option value="ADMIN">admin</option>
        <option value="MEMBER">member</option>
        <option value="VIEWER">viewer</option>
      </Select>
      {state.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  );
}

export function RemoveMemberButton({
  workspaceId,
  memberId,
  leaving,
}: {
  workspaceId: string;
  memberId: string;
  leaving: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(removeMember, {});
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (
          !window.confirm(
            leaving ? 'Leave this workspace?' : 'Remove this member from the workspace?',
          )
        )
          e.preventDefault();
      }}
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="memberId" value={memberId} />
      <input type="hidden" name="leaving" value={String(leaving)} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending} className="text-danger">
        {leaving ? 'Leave' : 'Remove'}
      </Button>
      {state.error && <p className="mt-1 text-xs text-danger">{state.error}</p>}
    </form>
  );
}
