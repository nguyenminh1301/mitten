import { AppShell } from '../shell/AppShell.js';
import { EMPTY_ART } from '../ui/art.js';
import { EmptyState, LinkButton, Panel } from '../ui/kit.js';

export function NotFound() {
  return (
    <AppShell active="overview">
      <Panel>
        <EmptyState art={EMPTY_ART} title="Page not found" text="This page does not exist or has moved.">
          <LinkButton to="/">Back to overview</LinkButton>
        </EmptyState>
      </Panel>
    </AppShell>
  );
}
