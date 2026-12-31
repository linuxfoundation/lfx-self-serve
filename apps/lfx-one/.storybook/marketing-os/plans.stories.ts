// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import type { MarketingOsPlanDocument } from '@lfx-one/shared/interfaces';
import { MarketingOsPlansComponent } from '@modules/marketing-os/components/marketing-os-plans/marketing-os-plans.component';
import { MarketingOsService } from '@services/marketing-os.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';

type Scene = 'catalog' | 'reader' | 'review' | 'stale' | 'empty' | 'emptyReader' | 'emptyRestricted' | 'missingSource' | 'loading' | 'failed';

function sample(scene: Scene) {
  const id = '0a8a45a7-bd33-488a-ad24-a186e0865216';
  const owner = scene !== 'reader' && scene !== 'emptyReader';
  const materials = scene === 'missingSource' ? [{ id: '36443465-57c2-424a-ad77-625ca7ef7517', name: 'Community brief', characters: 240 }] : [];
  const unanswered = { state: 'unanswered', text: '' } as const;
  const doc: MarketingOsPlanDocument = {
    owner,
    canEdit: owner,
    sharedRevision: 1,
    plan: {
      id,
      revision: owner ? 2 : 1,
      name: 'Contributor onboarding and developer forum outreach across regional chapters',
      period: { kind: 'Quarterly', start: '2027-01-01', end: '2027-03-31' },
      status: 'Draft',
      summary: 'Bring new developers into the community by pairing each newcomer with a maintainer.',
      answers: {
        objective: { state: 'written', text: 'Help 50 contributors open a first pull request.' },
        audience: { state: 'written', text: 'First-time contributors at the developer forum.' },
        measures: unanswered,
        campaigns: unanswered,
        channels: unanswered,
        budget: unanswered,
        team: unanswered,
        calendar: unanswered,
      },
      costs: [{ name: 'Meeting room', amount: 0, basis: 'Donated by the venue' }],
      milestones: [],
      decisions: [],
    },
    ...(owner ? { sources: { brief: 'Invite all regional chapters.', references: [], materials } } : {}),
  };
  const turns = [
    {
      id: 'd39a6fdc-7c90-4e41-9a47-4d8963faa619',
      revision: 2,
      state: 'done',
      disposition: null,
      proposals: [
        { topic: 'objective', text: 'Pair 50 new contributors with a mentor and invite each pair to submit a documentation change by March.' },
        { topic: 'channels', text: 'Invite newcomers through the forum newsletter and monthly community call.' },
      ],
    },
  ];
  return {
    generation: signal(1),
    status: signal('ready'),
    ended$: NEVER,
    session: signal({ role: owner ? 'marketing_admin' : 'viewer', features: { plans: true }, foundation: { name: 'Example Foundation' } }),
    get: (path: string) => {
      if (scene === 'loading') return NEVER;
      if (scene === 'failed') return throwError(() => ({ status: 503, message: 'Plans are unavailable. Try again in a moment.' }));
      if (path === '/plans')
        return of({ canCreate: owner && scene !== 'emptyRestricted', plans: scene.startsWith('empty') ? [] : [{ ...doc.plan, reviewed: 2, owner, sharedRevision: 1 }] });
      if (path.endsWith('/slides')) return throwError(() => ({ status: 404, code: 'PLAN_SLIDES_NOT_FOUND' }));
      if (path.endsWith('/conversation')) return of({ turns });
      return of(doc);
    },
    post: () => throwError(() => ({ status: scene === 'stale' ? 409 : 503, message: 'This sample does not save changes.' })),
    failure: (error: unknown) => error,
  };
}

const meta: Meta<MarketingOsPlansComponent> = {
  title: 'Marketing OS/Plans',
  component: MarketingOsPlansComponent,
  parameters: {
    docs: { description: { component: 'Sample plan revisions in memory. No account, model or service is contacted. Writes are disabled in these examples.' } },
  },
};
export default meta;
type Story = StoryObj<MarketingOsPlansComponent>;

function scene(name: Scene): Story {
  return {
    decorators: [
      applicationConfig({ providers: [provideRouter([]), provideLocationMocks(), { provide: MarketingOsService, useFactory: () => sample(name) }] }),
    ],
  };
}

export const Catalog: Story = scene('catalog');
export const Loading: Story = scene('loading');
export const Empty: Story = {
  ...scene('empty'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('plans-empty')).toHaveTextContent('No plans yet');
    await expect(canvas.getByTestId('plans-new')).toBeVisible();
  },
};
export const EmptyReader: Story = {
  ...scene('emptyReader'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('plans-empty')).toHaveTextContent('No plans have been shared with you yet');
    await expect(canvas.queryByTestId('plans-new')).toBeNull();
  },
};
export const EmptyRestricted: Story = {
  ...scene('emptyRestricted'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('plans-empty')).toHaveTextContent(/^No plans yet\.$/);
    await expect(canvas.queryByTestId('plans-new')).toBeNull();
  },
};
export const Unavailable: Story = scene('failed');

export const MissingSource: Story = {
  ...scene('missingSource'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('plans-open'));
    await userEvent.click(await canvas.findByText('Private sources'));
    await userEvent.click(await canvas.findByRole('button', { name: 'Read Community brief' }));
    await expect(await canvas.findByTestId('plans-error')).toHaveTextContent('This source is no longer available');
    await expect(canvas.getByRole('button', { name: 'Edit Objective' })).toBeEnabled();
    await expect(canvas.getByText('Invite all regional chapters.')).toBeVisible();
  },
};

export const SharedRevision: Story = {
  ...scene('reader'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('plans-open'));
    await expect(await canvas.findByText('Shared with you · Read only')).toBeVisible();
    await expect(canvas.queryByTestId('plans-sources')).toBeNull();
    await expect(canvas.queryByTestId('plans-edit-objective')).toBeNull();
  },
};

export const ReviewSuggestions: Story = {
  ...scene('review'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('plans-open'));
    await userEvent.click(await canvas.findByRole('button', { name: 'Review suggestions' }));
    await userEvent.click(await canvas.findByRole('checkbox', { name: 'Objective' }));
    await expect(canvas.getByRole('button', { name: 'Save selected changes (1)' })).toBeEnabled();
  },
};

export const StaleRevision: Story = {
  ...scene('stale'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('plans-open'));
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit Objective' }));
    const textarea = await canvas.findByRole('textbox', { name: 'Objective' });
    await userEvent.clear(textarea);
    await userEvent.type(textarea, 'Welcome every new contributor.');
    await userEvent.click(canvas.getByRole('button', { name: 'Save revision' }));
    await expect(await canvas.findByTestId('plans-latest')).toBeVisible();
    await expect(textarea).toHaveValue('Welcome every new contributor.');
  },
};
