// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { RedditRetargetingAudienceCreateGuardService } from './reddit-retargeting-audience-create-guard.service';

// The release rule is table rows in `campaign-reddit-retargeting-audience.utils.spec.ts`; this tests the keyed store.
describe('RedditRetargetingAudienceCreateGuardService (#7567)', () => {
  const failure = { state: 'unconfirmed' as const, message: REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED };

  it("holds a project's create until the read serving its own reload succeeds, ignoring other reads and projects", () => {
    const guard = TestBed.inject(RedditRetargetingAudienceCreateGuardService);

    guard.hold('tlf', failure);
    expect(guard.lockFor('tlf')).toEqual({ failure, awaitedReload: null });
    expect(guard.lockFor('cncf')).toBeNull();

    const own = guard.nextReloadId();
    const reload = guard.requestReload('tlf');
    expect(reload).toBeGreaterThan(own);
    guard.readSucceeded('tlf', 0);
    guard.readSucceeded('tlf', own);
    guard.readSucceeded('cncf', reload);
    expect(guard.lockFor('tlf')).toEqual({ failure, awaitedReload: reload });

    guard.readSucceeded('tlf', reload);
    expect(guard.lockFor('tlf')).toBeNull();
  });
});
