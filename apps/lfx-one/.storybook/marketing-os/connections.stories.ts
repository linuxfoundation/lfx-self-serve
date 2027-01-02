// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import type { MarketingOsUserConnection } from '@lfx-one/shared/interfaces';
import { MarketingOsConnectionsComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-connections.component';
import type { Meta, StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';

import { page, StoryPageComponent } from './story-page';

const meta: Meta<StoryPageComponent> = {
  title: 'Marketing OS/Connections',
  component: StoryPageComponent,
  parameters: { docs: { description: { component: 'Sample connections in memory. Testing or connecting an app never contacts a provider.' } } },
};
export default meta;
type Story = StoryObj<StoryPageComponent>;
type Scene = 'personal' | 'admin' | 'empty' | 'loading' | 'retry';

function sample(scene: Scene) {
  let unavailable = scene === 'retry';
  let connected = false;
  const apps: MarketingOsUserConnection[] = [
    {
      key: 'lfx-mcp',
      name: 'LFX Data (MCP)',
      description: 'Read membership activity for projects you can access.',
      authKind: 'user-oidc',
      enabled: true,
      connected: true,
      accountLabel: 'Sample contributor',
      tools: ['lfx_member_counts'],
      grantedBots: ['general-assistant'],
    },
    {
      key: 'calendar',
      name: 'Community calendar',
      description: 'Check your calendar for conflicts with upcoming events.',
      authKind: 'user-oauth',
      enabled: true,
      connected: false,
      accountLabel: '',
      tools: ['list_events'],
      grantedBots: [],
    },
    {
      key: 'archive',
      name: 'Conference recording archive',
      description: 'Find recordings from past developer conferences and local meetups.',
      authKind: 'foundation-key',
      enabled: false,
      connected: false,
      accountLabel: '',
      tools: [],
      grantedBots: [],
    },
  ];
  return {
    session: signal({ role: scene === 'admin' ? 'admin' : 'viewer' }),
    ended$: NEVER,
    get: () => {
      if (scene === 'loading') return NEVER;
      if (unavailable) {
        unavailable = false;
        return throwError(() => ({ status: 503, message: 'The connection list is temporarily unavailable.' }));
      }
      const available = scene === 'empty' ? apps.filter((app) => !app.connected) : apps;
      return of({ connections: available.map((app) => (app.key === 'calendar' ? { ...app, connected } : app)) });
    },
    post: (path: string, body: { connected?: boolean }) => {
      if (path.endsWith('/test')) return of({ ok: true, detail: 'Sample account is available.' });
      if (path !== '/connections/calendar/toggle') return throwError(() => ({ status: 403, message: 'Only the sample calendar can change.' }));
      connected = !!body.connected;
      return of({ key: 'calendar', connected });
    },
    failure: (error: unknown) => error,
  };
}

function scene(name: Scene): Story {
  return {
    decorators: [page('connections', MarketingOsConnectionsComponent, () => sample(name))],
  };
}

export const Personal: Story = {
  ...scene('personal'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Uses your LFX permissions')).toBeVisible();
    await expect(canvas.queryByTestId('marketing-os-connection-toggle-lfx-mcp')).toBeNull();
    await expect(canvas.queryByText('Manage Plugins')).toBeNull();
    await expect(canvas.getByText('Ask an admin to enable')).toBeVisible();
  },
};
export const Admin: Story = {
  ...scene('admin'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('Manage Plugins')).toBeVisible();
    await expect(canvas.getByText('Configure in Admin')).toBeVisible();
  },
};
export const NoActiveConnections: Story = scene('empty');
export const Loading: Story = scene('loading');
export const Retry: Story = {
  ...scene('retry'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }));
    await expect(await canvas.findByTestId('marketing-os-connection-row')).toHaveTextContent('LFX Data (MCP)');
  },
};
export const ConnectCalendar: Story = {
  ...scene('empty'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Connect' }));
    await expect(await canvas.findByTestId('marketing-os-connections-notice')).toHaveTextContent('Connected Community calendar for your account.');
    await expect(canvas.getByRole('button', { name: 'Disconnect' })).toBeEnabled();
    await expect(canvas.getByTestId('marketing-os-connection-row')).toHaveTextContent('Community calendar');
  },
};
