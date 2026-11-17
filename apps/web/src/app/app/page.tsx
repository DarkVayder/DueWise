import { redirect } from 'next/navigation';

// The research dashboard arrives in Milestone 4; until then the app opens on workspaces.
export default function AppHome() {
  redirect('/app/workspaces');
}
