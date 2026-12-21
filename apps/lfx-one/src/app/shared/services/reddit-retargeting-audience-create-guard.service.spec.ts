// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED } from '@lfx-one/shared/constants';
import type { RedditRetargetingAudienceResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { RedditRetargetingAudienceCreateGuardService } from './reddit-retargeting-audience-create-guard.service';

const REQUEST = { name: 'Site visitors', type: 'PIXEL_RETARGETING' as const, lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT' as const] };
const FORM = {};
const OTHER_FORM = {};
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
    create: ReturnType<typeof vi.fn>;
  } {
    const create = vi.fn(() => answers.shift() as Subject<RedditRetargetingAudienceResult>);
    TestBed.configureTestingModule({ providers: [{ provide: CampaignService, useValue: { createRedditRetargetingAudience: create } }] });
    return { guard: TestBed.inject(RedditRetargetingAudienceCreateGuardService), create };
  }

  it("holds a project's create while pending and once unconfirmed, until a reload requested after it settled reads the list", () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answer = new Subject<RedditRetargetingAudienceResult>();
    const { guard } = setup([answer]);

    guard.create('tlf', REQUEST, FORM);
    guard.create('tlf', REQUEST, FORM);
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

  it('keeps a created or refused create for its project until a form shows it once, sending nothing meanwhile, and lets an acknowledged incomplete list go', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const answers = [
      new Subject<RedditRetargetingAudienceResult>(),
      new Subject<RedditRetargetingAudienceResult>(),
      new Subject<RedditRetargetingAudienceResult>(),
    ];
    const [created, refused, lost] = answers;
    const { guard, create } = setup([...answers]);

    // Settled while its form is mounted: kept for that form alone (another brief's form cannot take it), once, and no
    // second create is sent meanwhile.
    guard.create('tlf', REQUEST, FORM);
    created.next(CREATED);
    expect(guard.lockFor('tlf')).toBeNull();
    guard.create('tlf', REQUEST, OTHER_FORM);
    expect(create).toHaveBeenCalledTimes(1);
    expect(guard.hasOutcome('cncf')).toBe(false);
    expect(guard.consumeOutcome('tlf', OTHER_FORM)).toBeNull();
    expect(guard.consumeOutcome('tlf', FORM)).toEqual({ outcome: { created: CREATED, refused: null }, own: true });
    expect(guard.consumeOutcome('tlf', FORM)).toBeNull();

    // Settled after its form went: any form for the project shows it, as not its own.
    guard.create('tlf', REQUEST, FORM);
    guard.releaseOwner(FORM);
    refused.error(new HttpErrorResponse({ status: 400, error: { error: 'reddit refused', code: 'VALIDATION_ERROR' } }));
    expect(guard.consumeOutcome('tlf', OTHER_FORM)).toMatchObject({ outcome: { created: null, refused: { state: 'failed' } }, own: false });

    guard.create('tlf', REQUEST, FORM);
    guard.acknowledge('tlf');
    expect(guard.lockFor('tlf')?.state).toBe('pending');
    lost.error(new HttpErrorResponse({ status: 0 }));
    guard.acknowledge('tlf');
    expect(guard.lockFor('tlf')).toBeNull();
    expect(create).toHaveBeenCalledTimes(3);
  });
});
