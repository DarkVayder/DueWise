'use client';

import type { WorkspaceSummary } from '@duewise/shared';
import { Select } from '@/components/ui/primitives';
import { switchWorkspace } from './actions';

export function WorkspaceSwitcher({
  workspaces,
  activeId,
}: {
  workspaces: WorkspaceSummary[];
  activeId: string;
}) {
  return (
    <form action={switchWorkspace}>
      <label htmlFor="workspace-switcher" className="sr-only">
        Active workspace
      </label>
      <Select
        id="workspace-switcher"
        name="workspaceId"
        defaultValue={activeId}
        className="h-9 max-w-[14rem] text-sm"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        {workspaces.map((w) => (
          <option key={w.id} value={w.id}>
            {w.type === 'PERSONAL' ? `${w.name} (personal)` : w.name}
          </option>
        ))}
      </Select>
    </form>
  );
}
