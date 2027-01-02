// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import type {
  MarketingOsComputerLimits,
  MarketingOsComputerLimitsOverview,
  MarketingOsComputeUsageRow,
  MarketingOsModelUsageResponse,
} from '@lfx-one/shared/interfaces';
import { MarketingOsAdminComputersComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-admin-computers.component';
import { MarketingOsAdminShellComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-admin-shell.component';
import { MarketingOsModelUsageComponent } from '@modules/marketing-os/components/marketing-os-admin/marketing-os-model-usage.component';
import type { Meta, StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';

import { page, StoryPageComponent } from './story-page';

const meta: Meta<StoryPageComponent> = {
  title: 'Marketing OS/Admin computers',
  component: StoryPageComponent,
  parameters: { docs: { description: { component: 'Sample people and figures in memory. Nothing starts, stops or charges for a real computer.' } } },
};
export default meta;
type Story = StoryObj<StoryPageComponent>;
type Scene = 'running' | 'empty' | 'used-up' | 'no-price' | 'conflict' | 'loading' | 'failed' | 'stopping' | 'export-failed';

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function overview(scene: Scene): MarketingOsComputerLimitsOverview {
  const awake = [
    { id: '1', personId: 'sample-contributor', botId: 'brand-manager', isolated: false, startedAt: minutesAgo(134), stopping: false },
    { id: '2', personId: 'sample-maintainer-with-a-very-long-account-name-that-wraps', botId: null, isolated: false, startedAt: minutesAgo(12), stopping: false },
    { id: '3', personId: 'sample-events-lead', botId: 'event-pacing', isolated: true, startedAt: minutesAgo(41), stopping: true },
  ];
  const sample: MarketingOsComputerLimitsOverview = {
    limits: { revision: 1, awake: 5, monthlyBudget: 60, personHours: 40, idleMinutes: 30, warnPercent: 80, savedAt: null },
    maximum: { awake: 10, monthlyBudget: 200 },
    hourlyRate: 0.12,
    awake,
    waiting: 2,
    month: { seconds: 1_533_600, cost: 51.12, unpricedSeconds: 0, budget: 60, resetsAt: '2027-02-01T00:00:00Z' },
  };
  if (scene === 'empty') return { ...sample, awake: [], waiting: 0, month: { ...sample.month, seconds: 0, cost: 0 } };
  if (scene === 'used-up') return { ...sample, limits: { ...sample.limits, awake: 2 }, month: { ...sample.month, cost: 61.4 } };
  if (scene === 'no-price') {
    const limits = { ...sample.limits, monthlyBudget: null, personHours: null };
    return { ...sample, limits, hourlyRate: null, maximum: { awake: 10, monthlyBudget: null }, month: { ...sample.month, cost: null, unpricedSeconds: 1_533_600, budget: null } };
  }
  return sample;
}

const rows: MarketingOsComputeUsageRow[] = [
  { day: '2026-12-29', personId: 'sample-contributor', botId: 'brand-manager', computer: 'person', seconds: 18_900, cost: 0.63 },
  { day: '2026-12-30', personId: 'sample-events-lead', botId: 'event-pacing', computer: 'agent:event-pacing', seconds: 7_380, cost: 0.246 },
  { day: '2026-12-31', personId: 'sample-maintainer-with-a-very-long-account-name-that-wraps', botId: null, computer: 'person', seconds: 2_400, cost: null },
];

function modelUsage(from: string, to: string): MarketingOsModelUsageResponse {
  const group = (key: string, calls: number, inputTokens: number, outputTokens: number, cost: number, failed = 0, name?: string) => {
    return { key, name, calls, inputTokens, outputTokens, cost, failed, unreported: 0, cachedTokens: null };
  };
  return {
    from,
    to,
    total: group('total', 412, 1_284_000, 196_500, 7.42, 3),
    gaps: { tokens: 2, cached: 0, outcome: 0 },
    models: [group('sample/large-model', 260, 912_000, 148_000, 6.18, 2), group('sample/small-model', 152, 372_000, 48_500, 1.24, 1)],
    bots: [
      group('general-assistant', 231, 744_000, 120_500, 4.37, 2, 'CMO Agent'),
      group('brand-manager', 118, 361_000, 52_000, 2.11, 1, 'Brand Manager'),
      group('event-pacing', 63, 179_000, 24_000, 0.94, 0, 'Event Manager'),
    ],
    people: [
      group('sample-contributor', 287, 905_000, 139_500, 5.31, 2),
      group('sample-maintainer-with-a-very-long-account-name-that-wraps', 125, 379_000, 57_000, 2.11, 1),
    ],
    days: [group('2026-12-31', 198, 611_000, 92_500, 3.56, 1), group('2026-12-30', 214, 673_000, 104_000, 3.86, 2)],
    activity: [],
    paidCalls: 'available',
    spending: { limit: 25, used: 7.42, held: 0.2, left: 17.38, next: 'sent', close: false, shared: false, holds: { least: 0.01, long: 0.05 } },
  };
}

function sample(scene: Scene) {
  let now = overview(scene);
  return {
    session: signal({ role: 'admin', features: { usage: true, modelSettings: true } }),
    ended$: NEVER,
    get: () => {
      if (scene === 'loading') return NEVER;
      if (scene === 'failed') return throwError(() => ({ status: 503, code: 'DOWN', message: 'The service is temporarily unavailable.' }));
      return of(now);
    },
    put: (_path: string, limits: MarketingOsComputerLimits) => {
      if (scene === 'conflict' && now.limits.revision === 1) {
        now = { ...now, limits: { ...now.limits, revision: 2, awake: 8 } };
        return throwError(() => ({ status: 409, code: 'COMPUTER_LIMITS_CHANGED', message: 'Somebody else changed these limits.' }));
      }
      now = { ...now, limits: { ...now.limits, ...limits, revision: limits.revision + 1 } };
      return of({ revision: now.limits.revision });
    },
    post: (path: string) => {
      if (scene === 'stopping') return NEVER;
      now = { ...now, awake: now.awake.map((computer) => (path.includes(`/${computer.id}/`) ? { ...computer, stopping: true } : computer)) };
      return of({});
    },
    getModelUsage: (from: string, to: string) => of(modelUsage(from, to)),
    getComputeUsage: (from: string, to: string) => of({ from, to, timeZone: 'UTC', currency: 'USD', rows: scene === 'empty' ? [] : rows }),
    exportComputeCsv: (from: string, to: string) =>
      scene === 'export-failed'
        ? throwError(() => ({ status: 503, code: 'DOWN', message: 'The service is temporarily unavailable.' }))
        : of({ csv: 'sample', filename: `computer-usage-${from}-to-${to}.csv` }),
    failure: (error: unknown) => error,
  };
}

const computers = (name: Scene): Story => ({
  decorators: [page('admin/computers', MarketingOsAdminComputersComponent, () => sample(name), [], MarketingOsAdminShellComponent)],
});
const usage = (name: Scene): Story => ({
  decorators: [page('admin/model-usage', MarketingOsModelUsageComponent, () => sample(name), [], MarketingOsAdminShellComponent)],
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('tab', { name: 'Compute' }));
  },
});

export const Running: Story = computers('running');
export const NobodyAwake: Story = computers('empty');
export const BudgetUsedUp: Story = computers('used-up');
export const NoPriceYet: Story = computers('no-price');
export const Loading: Story = computers('loading');
export const Failed: Story = computers('failed');
export const ChangedBySomebodyElse: Story = {
  ...computers('conflict'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByLabelText('Awake at the same time');
    await userEvent.clear(field);
    await userEvent.type(field, '4');
    await userEvent.click(canvas.getByRole('button', { name: 'Save limits' }));
    await expect(await canvas.findByTestId('marketing-os-computers-newer')).toHaveTextContent('Awake limit: 8.');
    await expect(field).toHaveValue('4');
  },
};
export const CheckedForm: Story = {
  ...computers('running'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByLabelText('Awake at the same time');
    await userEvent.clear(field);
    await userEvent.type(field, '40');
    await userEvent.click(canvas.getByRole('button', { name: 'Save limits' }));
    await expect(await canvas.findByText('Enter a whole number from 0 to 10.')).toBeVisible();
    await waitFor(() => expect(field).toHaveFocus());
  },
};
export const AmbiguousBudget: Story = {
  ...computers('running'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByLabelText('Monthly budget');
    await userEvent.clear(field);
    await userEvent.type(field, '1,50');
    await userEvent.click(canvas.getByRole('button', { name: 'Save limits' }));
    await expect(await canvas.findByText(/such as 1500 or 1.50/)).toBeVisible();
    await expect(field).toHaveValue('1,50');
  },
};
export const StopQuestion: Story = {
  ...computers('running'),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Stop sample-contributor’s computer' }));
    await expect(await screen.findByRole('button', { name: 'Cancel' })).toHaveFocus();
  },
};
export const Stopping: Story = {
  ...computers('stopping'),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Stop sample-contributor’s computer' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Stop computer' }));
    await expect(await within(canvasElement).findByRole('button', { name: 'Stopping sample-contributor’s computer' })).toHaveAttribute('aria-busy', 'true');
  },
};
export const ModelUsage: Story = { ...usage('running'), play: undefined };
export const ComputeUsage: Story = usage('running');
export const ComputeUsageEmpty: Story = usage('empty');
export const ExportFailed: Story = {
  ...usage('export-failed'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('tab', { name: 'Compute' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Export CSV' }));
    await expect(await canvas.findByRole('button', { name: 'Retry export' })).toBeVisible();
  },
};
