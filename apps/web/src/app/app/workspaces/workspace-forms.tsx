'use client';

import { useActionState } from 'react';
import { WORKSPACE_NAME_MAX, WORKSPACE_NAME_MIN } from '@duewise/shared';
import { Button } from '@/components/ui/button';
import { Alert, Input, Label } from '@/components/ui/primitives';
import { createWorkspace, renameWorkspace, type FormState } from './actions';

export function CreateWorkspaceForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(createWorkspace, {});
  return (
    <form action={action} className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="new-workspace-name">Workspace name</Label>
        <Input
          id="new-workspace-name"
          name="name"
          placeholder="e.g. Lagos property search"
          minLength={WORKSPACE_NAME_MIN}
          maxLength={WORKSPACE_NAME_MAX}
          required
        />
      </div>
      {state.error && <Alert>{state.error}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? 'Creating…' : 'Create workspace'}
      </Button>
    </form>
  );
}

export function RenameWorkspaceForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameWorkspace, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <div className="space-y-1.5">
        <Label htmlFor="workspace-name">Name</Label>
        <Input
          id="workspace-name"
          name="name"
          defaultValue={name}
          minLength={WORKSPACE_NAME_MIN}
          maxLength={WORKSPACE_NAME_MAX}
          required
        />
      </div>
      {state.error && <Alert>{state.error}</Alert>}
      {state.ok && <Alert tone="info">Workspace renamed.</Alert>}
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? 'Saving…' : 'Save name'}
      </Button>
    </form>
  );
}
