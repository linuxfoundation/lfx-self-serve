// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import type { MarketingOsBrandBook, MarketingOsBrandBookSaveDraftRequest, MarketingOsBrandBookState } from '@lfx-one/shared/interfaces';
import { marketingOsDraftFromBook } from '@lfx-one/shared/utils';
import { MarketingOsBrandBookComponent } from '@modules/marketing-os/components/marketing-os-brand-book/marketing-os-brand-book.component';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import type { Meta, StoryObj } from '@storybook/angular';
import { NEVER, of, throwError } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';

import { page, StoryPageComponent } from './story-page';

const meta: Meta<StoryPageComponent> = {
  title: 'Marketing OS/Brand Book',
  component: StoryPageComponent,
  parameters: {
    docs: {
      story: { inline: false, height: '760px' },
      description: {
        component: 'A sample foundation and its approved book. Draft editing stays in memory. Publishing, model calls, and remote downloads are disabled.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<StoryPageComponent>;
type Scene = 'reader' | 'manager' | 'draft' | 'outdated' | 'empty' | 'website' | 'loading' | 'error';

function sample(scene: Scene) {
  const foundationName = 'Open Field Foundation';
  const current: MarketingOsBrandBook = {
    id: 'approved',
    version: 3,
    approvedAt: '2026-11-08T12:00:00Z',
    guidance: {
      summary: 'Open Field helps community groups map and restore local habitats.',
      audience: 'Volunteer coordinators, field researchers and first-time contributors.',
      voice: 'Write as a fellow volunteer. Explain technical terms the first time you use them.',
      keyMessages: 'Each field observation contributes to a map that everyone can use.',
      terminology: 'Call people who share field notes contributors.',
      framework: {
        tagline: 'Map the places you care about.',
        vision: 'Every neighborhood can see how its habitats change.',
        mission: 'Give volunteers open tools to collect and share field observations.',
        positioning: 'A shared field guide for community conservation teams.',
        pillars: [
          { title: 'Local knowledge', message: 'Start with the places you know.', proofPoints: ['Community stewards review each map update.'] },
          {
            title: 'Open methods',
            message: 'Anyone can trace an observation back to its field notes.',
            proofPoints: ['The project publishes its collection guide.'],
          },
        ],
      },
      kit: {
        name: foundationName,
        website: 'https://example.org',
        boilerplate: 'Open Field Foundation maintains an open field guide and hosts seasonal mapping days for volunteers.',
        colors: [
          { name: 'Forest', value: '#166534' },
          { name: 'Water', value: '#0369A1' },
        ],
        fonts: [{ name: 'Body', family: 'Inter' }],
        traits: [{ name: 'Specific', description: 'Use a familiar place or example.' }],
        vocabulary: [{ avoid: 'Crowdsource data', use: 'Share field notes' }],
        rules: ['Ask before naming a volunteer in a public story.'],
        copy: [{ id: 'copy-1', audience: 'Volunteers', purpose: 'Invitation', text: 'Join our next mapping day to record the trees on your street.' }],
        audiences: [{ name: 'Volunteers', description: 'First-time mappers who want a simple way to get started.' }],
      },
    },
  };
  const canManage = ['manager', 'draft', 'outdated', 'website'].includes(scene);
  const source = { title: 'Contributor guide', text: current.guidance.summary };
  const draft = marketingOsDraftFromBook(current);
  const updatedAt = '2026-11-10T12:00:00Z';
  const empty = scene === 'empty' || scene === 'website';
  const book: MarketingOsBrandBookState = {
    foundationName,
    canManage,
    current: empty ? null : current,
    revisions:
      canManage && !empty
        ? [{ id: current.id, createdAt: current.approvedAt, approvedAt: current.approvedAt, declinedAt: null, declineNote: null, baseId: null, source, draft }]
        : [],
    privateDraft: null,
  };
  if (scene === 'draft' || scene === 'outdated') {
    book.privateDraft = {
      id: 'mine',
      revision: 2,
      baseId: scene === 'outdated' ? 'previous' : current.id,
      origin: 'manual',
      updatedAt,
      source,
      draft: { ...draft, summary: { text: 'Open Field helps volunteers map local habitats and share their observations.', excerpt: null } },
    };
  }
  if (scene === 'website') {
    book.canGenerateFromWebsite = true;
    book.draftModel = { provider: 'Sample provider', models: ['Sample writing model'] };
  }
  const disabled = () => throwError(() => ({ status: 403 }));
  let failed = scene === 'error';
  return {
    session: signal({ features: { brand: true }, foundation: { id: 'example', name: foundationName }, role: canManage ? 'marketing_admin' : 'viewer' }),
    status: signal('ready'),
    generation: signal(1),
    ended$: NEVER,
    getBrandBook: () => {
      if (scene === 'loading') return NEVER;
      if (failed) {
        failed = false;
        return throwError(() => ({ status: 503 }));
      }
      return of({ ...book });
    },
    saveDraft: (request: MarketingOsBrandBookSaveDraftRequest) => {
      if (!canManage) return disabled();
      book.privateDraft = {
        id: 'mine',
        revision: (book.privateDraft?.revision ?? 0) + 1,
        baseId: current.id,
        origin: request.origin,
        source: request.source,
        updatedAt,
        draft: request.draft,
      };
      return of({ privateDraft: book.privateDraft });
    },
    downloadBrandBook: disabled,
    restorePrivateDraft: disabled,
    submitDraft: disabled,
    discardDraft: disabled,
    requestBrandAccess: disabled,
    readBrandDocument: disabled,
    readWebsite: disabled,
    generateDraft: disabled,
    failure: (_error: unknown, message: string) => ({ status: 503, message }),
  };
}

function scene(name: Scene): Story {
  return {
    decorators: [
      page('spaces/brand-manager', MarketingOsBrandBookComponent, () => sample(name), [
        { provide: MarketingOsChatService, useValue: { chooseBrandManager: () => undefined, prepareBrandBuild: () => undefined } },
      ]),
    ],
  };
}

export const ApprovedReader: Story = {
  ...scene('reader'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('marketing-os-brand-status')).toHaveTextContent('Approved');
    await expect(canvas.getByRole('button', { name: 'Request edit access' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: 'Manage' })).toBeNull();
    await expect(canvas.queryByTestId('marketing-os-edit-identity')).toBeNull();
  },
};
export const MessagingFramework: Story = {
  ...scene('reader'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Explore messaging' }));
    const messaging = within(await canvas.findByTestId('marketing-os-book-messaging'));
    await expect(messaging.getAllByTestId('marketing-os-pillar')).toHaveLength(2);
    await expect(messaging.getByText('Local knowledge')).toBeVisible();
  },
};
export const VisualIdentity: Story = {
  ...scene('reader'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Explore visuals' }));
    const visual = within(await canvas.findByTestId('marketing-os-book-visual'));
    await expect(visual.getAllByTestId('marketing-os-swatch')).toHaveLength(2);
  },
};
export const Manage: Story = {
  ...scene('manager'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Manage' }));
    await expect(await canvas.findByRole('button', { name: 'Preview as reader' })).toBeVisible();
  },
};
export const EditIdentity: Story = {
  ...scene('manager'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit Identity' }));
    const editor = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-brand-editor'));
    const summary = within(editor.getByTestId('marketing-os-editor-chapter.summary')).getByRole('textbox');
    await userEvent.clear(summary);
    await userEvent.type(summary, 'Open Field makes local maps with volunteer teams.');
    await userEvent.click(editor.getByRole('button', { name: 'Review changes' }));
    await expect(await editor.findByTestId('marketing-os-editor-comparison')).toHaveTextContent('volunteer teams');
  },
};
export const PrivateDraft: Story = {
  ...scene('draft'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Review changes' }));
    const drawer = await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-compare-draft');
    await expect(within(drawer).getByRole('button', { name: 'Request review' })).toBeVisible();
  },
};
export const OutdatedDraft: Story = {
  ...scene('outdated'),
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByTestId('marketing-os-draft-outdated')).toBeVisible();
  },
};
export const EmptyReader: Story = scene('empty');
export const WebsiteSource: Story = {
  ...scene('website'),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Start the brand book' }));
    const source = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-brand-website'));
    await expect(source.getByTestId('marketing-os-draft-model')).toHaveTextContent('Sample provider');
    const input = within(source.getByTestId('marketing-os-website-url')).getByRole('textbox');
    await userEvent.type(input, 'https://example.org');
    await expect(within(source.getByTestId('marketing-os-website-generate')).getByRole('button')).toBeEnabled();
  },
};
export const Loading: Story = scene('loading');
export const Retry: Story = {
  ...scene('error'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Try Again' }));
    await expect(await canvas.findByTestId('marketing-os-brand-status')).toHaveTextContent('Approved');
  },
};
