// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED } from '@lfx-one/shared/constants';
import type { RedditRetargetingAudienceCreateOutcome, RedditRetargetingAudienceResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RedditRetargetingAudienceCreateGuardService } from './reddit-retargeting-audience-create-guard.service';

const REQUEST = { name: 'Site visitors', type: 'PIXEL_RETARGETING' as const, lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT' as const] };
const CREATED: RedditRetargetingAudienceResult = {
  accountId: 't2_synthaccount',
  id: 'ca.1001',
  name: 'Site visitors',
  type: 'PIXEL_RETARGETING',
  status: null,
};

// The release rule is table rows in `campaign-reddit-retargeting-audience.utils.spec.ts`; this tests the keyed store and
// that the guard, not the form, owns the create's subscription.
describe('RedditRetargetingAudienceCreateGuardService (#7567)', () => {
  function setup(answers: Subject<RedditRetargetingAudienceResult>[]): {
    guard: RedditRetargetingAudienceCreateGuardService;
    outcomes: RedditRetargetingAudienceCreateOutcome[];
  } {
    const create = vi.fn(() => answers.shift() as Subject<RedditRetargetingAudienceResult>);
    TestBed.configureTestingModule({ providers: [{ provide: CampaignService, useValue: { createRedditRetargetingAudience: create } }] });
    const guard = TestBed.inject(RedditRetargetingAudienceCreateGuardService);
    const outcomes: RedditRetargetingAudienceCreateOutcome[] = [];
    guard.outcomes$.subscribe((outcome) => outcomes.push(outcome));
    return { guard, outcomes };
  }

  it("holds a project's create while pending and once unconfirmed, until a reload requested after it settled reads the list", () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answer = new Subject<RedditRetargetingAudienceResult>();
    const { guard } = setup([answer]);

    guard.create('tlf', REQUEST);
    guard.create('tlf', REQUEST);
    expect(guard.lockFor('tlf')).toMatchObject({ state: 'pending', name: 'Site visitors' });
    expect(guard.lockFor('cncf')).toBeNull();

    const early = guard.requestReload('tlf');
    guard.readSucceeded('tlf', { reload: early, truncated: false, audiences: [] });
    answer.error(new HttpErrorResponse({ status: 503 }));
    guard.readSucceeded('tlf', { reload: early, truncated: false, audiences: [] });
    expect(guard.lockFor('tlf')).toMatchObject({ state: 'unconfirmed', failure: { message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED } });

    const later = guard.requestReload('tlf');
    guard.readSucceeded('tlf', { reload: 0, truncated: false, audiences: [] });
    guard.readSucceeded('cncf', { reload: later, truncated: false, audiences: [] });
    guard.readSucceeded('tlf', { reload: later, truncated: true, audiences: [] });
    expect(guard.lockFor('tlf')).toMatchObject({ incompleteRead: true });
    guard.readSucceeded('tlf', { reload: later, truncated: false, audiences: [] });
    expect(guard.lockFor('tlf')).toBeNull();
  });

  it('lets go and reports a created or definitely refused create, and an acknowledged incomplete list', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answers = [
      new Subject<RedditRetargetingAudienceResult>(),
      new Subject<RedditRetargetingAudienceResult>(),
      new Subject<RedditRetargetingAudienceResult>(),
    ];
    const [created, refused, lost] = answers;
    const { guard, outcomes } = setup([...answers]);

    guard.create('tlf', REQUEST);
    created.next(CREATED);
    guard.create('tlf', REQUEST);
    refused.error(new HttpErrorResponse({ status: 400, error: { error: 'reddit refused', code: 'VALIDATION_ERROR' } }));
    expect(outcomes.map((o) => (o.created ? 'created' : o.refused.state))).toEqual(['created', 'failed']);
    expect(guard.lockFor('tlf')).toBeNull();

    guard.create('tlf', REQUEST);
    guard.acknowledge('tlf');
    expect(guard.lockFor('tlf')?.state).toBe('pending');
    lost.error(new HttpErrorResponse({ status: 0 }));
    guard.acknowledge('tlf');
    expect(guard.lockFor('tlf')).toBeNull();
  });
});
