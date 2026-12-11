// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { TRAVEL_FUND_PENDING_APPLICATION_KEY, TRAVEL_FUND_PENDING_APPLICATION_TTL_MS } from '@lfx-one/shared/constants';
import { TravelFundAboutMe, TravelFundPendingApplication } from '@lfx-one/shared/interfaces';

import {
  buildTravelFundGithubConnectUrl,
  githubConnectOutcomeFrom,
  savePendingTravelFundApplication,
  takePendingTravelFundApplication,
  toPendingAboutMe,
} from './pending-travel-fund-application.util';

/** In-memory Storage, so each test starts empty and can make the browser refuse writes. */
function memoryStorage(refuse = false): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key: string) => items.get(key) ?? null,
    key: (index: number) => [...items.keys()][index] ?? null,
    removeItem: (key: string) => void items.delete(key),
    setItem: (key: string, value: string) => {
      if (refuse) throw new Error('QuotaExceededError');
      items.set(key, value);
    },
  };
}

const NOW = 1_800_000_000_000;
const OWNER = 'auth0|applicant';
const application: TravelFundPendingApplication = {
  savedAt: NOW,
  ownerSub: OWNER,
  eventId: 'evt-1',
  step: 'about-me',
  aboutMe: { firstName: 'Ada', githubId: '' } as TravelFundAboutMe,
};

describe('pending travel fund application', () => {
  it('round-trips a saved application once, then forgets it', () => {
    const storage = memoryStorage();

    expect(savePendingTravelFundApplication(storage, application)).toBe(true);
    expect(takePendingTravelFundApplication(storage, OWNER, NOW + 1000)).toEqual(application);
    expect(takePendingTravelFundApplication(storage, OWNER, NOW + 1000)).toBeNull();
  });

  it('reports a refused write instead of throwing', () => {
    expect(savePendingTravelFundApplication(memoryStorage(true), application)).toBe(false);
  });

  it('drops an application past the TTL, and clears it', () => {
    const storage = memoryStorage();
    savePendingTravelFundApplication(storage, application);

    expect(takePendingTravelFundApplication(storage, OWNER, NOW + TRAVEL_FUND_PENDING_APPLICATION_TTL_MS + 1)).toBeNull();
    expect(storage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY)).toBeNull();
  });

  it("never hands one applicant another applicant's saved answers, and clears them", () => {
    const storage = memoryStorage();
    savePendingTravelFundApplication(storage, application);

    expect(takePendingTravelFundApplication(storage, 'auth0|someone-else', NOW)).toBeNull();
    expect(storage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY)).toBeNull();

    savePendingTravelFundApplication(storage, application);
    expect(takePendingTravelFundApplication(storage, undefined, NOW)).toBeNull();
  });

  it('keeps the answers worth restoring, the chosen email included, without the underrepresented-group answers', () => {
    const kept = toPendingAboutMe({
      firstName: 'Ada',
      email: 'ada@acme-motors.example',
      isLgbtqia: true,
      isWoman: true,
      isPersonWithDisability: true,
      isDiversityOther: true,
      diversityOtherDescription: 'Example group',
      preferNotToAnswer: false,
      githubId: '11',
    } as TravelFundAboutMe);

    expect(kept).toEqual({ firstName: 'Ada', email: 'ada@acme-motors.example', githubId: '11' });
  });

  it.each([
    ['not JSON', '{'],
    ['no event', JSON.stringify({ ...application, eventId: '' })],
    ['an unknown step', JSON.stringify({ ...application, step: 'payment' })],
    ['no About Me answers', JSON.stringify({ ...application, aboutMe: null })],
    ['a save time in the future', JSON.stringify({ ...application, savedAt: NOW + 60_000 })],
  ])('drops a saved value with %s', (_label, raw) => {
    const storage = memoryStorage();
    storage.setItem(TRAVEL_FUND_PENDING_APPLICATION_KEY, raw);

    expect(takePendingTravelFundApplication(storage, OWNER, NOW)).toBeNull();
  });
});

describe('githubConnectOutcomeFrom', () => {
  it.each([
    [null, null, 'none'],
    ['social_auth_cancelled', null, 'none'],
    ['social_auth_failed', null, 'failed'],
    ['already_linked', null, 'already-linked'],
    ['invalid_state', null, 'failed'],
    [null, 'identity_linked', 'linked'],
    [null, 'identity_already_connected', 'linked'],
    [null, 'profile_token_obtained', 'none'],
  ])('error=%s success=%s is %s', (error, success, outcome) => {
    expect(githubConnectOutcomeFrom(error, success)).toBe(outcome);
  });
});

describe('buildTravelFundGithubConnectUrl', () => {
  it('starts the GitHub social connect and returns to My Events', () => {
    expect(buildTravelFundGithubConnectUrl()).toBe('/api/profile/identities/social/connect?provider=github&returnTo=%2Fevents');
  });
});
