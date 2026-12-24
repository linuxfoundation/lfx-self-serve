// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The pasted-list name lookup and the bulk member create are refused while impersonating (#7154).

import { describe, expect, it, vi } from 'vitest';

const controllers = vi.hoisted(() => ({
  stub: () =>
    vi.fn(function () {
      return {};
    }),
}));

vi.mock('../controllers/committee.controller', () => ({ CommitteeController: controllers.stub() }));
vi.mock('../controllers/committee-activity.controller', () => ({ CommitteeActivityController: controllers.stub() }));
vi.mock('../controllers/committee-engagement.controller', () => ({ CommitteeEngagementController: controllers.stub() }));
vi.mock('../middleware/upload-body.middleware', () => ({ uploadBodyParser: vi.fn() }));

import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { committeeMemberNameLookupRateLimiter } from '../middleware/rate-limit.middleware';
import committeesRouter from './committees.route';

/** The handlers registered for a POST route, in the order they run. */
function handlers(path: string): unknown[] {
  const layer = committeesRouter.stack.find((entry) => entry.route?.path === path && entry.route.stack.some((handler) => handler.method === 'post'));
  return layer?.route?.stack.map((handler) => handler.handle) ?? [];
}

describe('committee member routes', () => {
  it('refuses the name lookup while impersonating before it is rate limited', () => {
    expect(handlers('/:id/members/name-lookup').slice(0, 2)).toEqual([blockDuringImpersonation, committeeMemberNameLookupRateLimiter]);
  });

  it('refuses the bulk create while impersonating', () => {
    expect(handlers('/:id/members/bulk')[0]).toBe(blockDuringImpersonation);
  });
});
