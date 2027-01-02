// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { computed, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import type { MarketingOsApproval, MarketingOsApprovalDecisionRequest, MarketingOsFailure } from '@lfx-one/shared/interfaces';
import { MarketingOsApprovalsComponent } from '@modules/marketing-os/components/marketing-os-approvals/marketing-os-approvals.component';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { of, throwError } from 'rxjs';
import { expect, userEvent, within } from 'storybook/test';

type Scene = 'queue' | 'loading' | 'empty' | 'failed';

function inboxFixture(scene: Scene) {
  const now = Date.now();
  const request: MarketingOsApproval = {
    id: 'invitation',
    title: 'Send the community forum invitation',
    status: 'pending',
    digest: 'sample-invitation-v1',
    details: [
      { label: 'To', value: 'contributors@example.org' },
      { label: 'Subject', value: 'Community forum workshop' },
      {
        label: 'Message',
        value:
          'Bring your first pull request to our community forum. A maintainer will help you get it ready for review. If this is your first contribution, join the walkthrough before the workshop.',
      },
    ],
    createdAt: new Date(now - 600000).toISOString(),
    expiresAt: new Date(now + 3600000).toISOString(),
    note: null,
    result: null,
    decidedAt: null,
  };
  const queue = [
    request,
    {
      ...request,
      id: 'reminder',
      digest: 'sample-reminder-v1',
      title: 'Schedule a reminder for the first-time contributor workshop and maintainer office hours',
      details: [{ label: 'When', value: 'Tomorrow at 10 AM Pacific' }],
    },
  ];
  const approvals = signal<MarketingOsApproval[] | null>(null);
  const approvalsFailure = signal<MarketingOsFailure | null>(null);
  const receipts = signal<MarketingOsApproval[]>([]);
  let firstLoad = true;
  const workspace = {
    session: signal({ features: { approvals: true, brand: false } }),
    approvals,
    approvalsFailure,
    brandReviewsFailed: signal(false),
    brandWaiting: signal([]),
    brandReviewed: signal([]),
    pendingCount: computed(() => approvals()?.length ?? 0),
    receipts,
    loadApprovals: () => {
      if (scene === 'loading') return;
      if (firstLoad && scene === 'failed') {
        firstLoad = false;
        approvalsFailure.set({ status: 503, code: 'UNAVAILABLE', message: 'Your Inbox couldn’t be loaded.' });
        return;
      }
      approvalsFailure.set(null);
      approvals.set(scene === 'empty' ? [] : queue.filter((row) => !receipts().some((receipt) => receipt.id === row.id)));
    },
    decide: (id: string, action: MarketingOsApprovalDecisionRequest) => {
      const item = approvals()?.find((row) => row.id === id && row.digest === action.digest);
      if (!item) return throwError(() => new Error('No matching sample request'));
      const saved: MarketingOsApproval = {
        ...item,
        status: action.decision === 'approve' ? 'done' : 'declined',
        note: action.decision === 'decline' ? (action.note ?? null) : null,
        decidedAt: new Date().toISOString(),
      };
      receipts.update((rows) => [saved, ...rows]);
      approvals.update((rows) => rows?.filter((row) => row.id !== id) ?? null);
      return of(saved);
    },
  };
  // The standalone story has no workspace shell to start the first request.
  workspace.loadApprovals();
  return workspace;
}

const meta: Meta<MarketingOsApprovalsComponent> = {
  title: 'Marketing OS/Inbox',
  component: MarketingOsApprovalsComponent,
  parameters: {
    docs: {
      story: { inline: false, height: '540px' },
      description: { component: 'Synthetic requests. Decisions update this canvas only. Open Reviewed to see an example receipt. Reload to reset.' },
    },
  },
};
export default meta;
type Story = StoryObj<MarketingOsApprovalsComponent>;

function inbox(scene: Scene): Story {
  return {
    decorators: [
      applicationConfig({
        providers: [
          provideRouter([]),
          provideLocationMocks(),
          { provide: MarketingOsService, useFactory: () => inboxFixture(scene) },
          { provide: MarketingOsChatService, useFactory: () => ({ bots: signal([]), conversations: signal([]) }) },
        ],
      }),
    ],
  };
}

export const OpenRequests: Story = inbox('queue');
export const Loading: Story = inbox('loading');
export const Empty: Story = inbox('empty');
export const Retry: Story = inbox('failed');

/** Stop before submission so the reviewer can try Back or enter a reason. */
export const DeclineConfirmation: Story = {
  ...inbox('queue'),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByTestId('marketing-os-approval-invitation'));
    const review = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-approval-drawer'));
    await expect(review.getByTestId('marketing-os-approval-details')).toHaveTextContent('contributors@example.org');
    await userEvent.click(within(review.getByTestId('marketing-os-decline')).getByRole('button'));
    await expect(await review.findByTestId('marketing-os-approval-note')).toBeVisible();
    await expect(review.getByTestId('marketing-os-confirm-decline')).toBeVisible();
  },
};
