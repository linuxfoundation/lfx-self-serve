// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Unit tests for the shared RSVP scope resolver (LFXV2-2864).
//
// These tests pin the exact shape of the production state observed at the time
// LFXV2-2864 was reported: the affected user held a base `all` accept, a
// `this_and_following` accept anchored at Jul 21 UTC, and a single-occurrence
// decline for Aug 11 UTC (= Aug 12 in their local tz). Under the pre-fix strict
// equality on `occurrence_id`, the ITX endpoint's seconds-encoded ids never
// matched the RSVP records' millisecond-encoded ids, so the single decline was
// invisible and the "Your RSVP" chip fell through to whichever RSVP happened to
// come first in the query-service response.
//
// Identifiers below are synthetic (`series-1`, `reg-1`, `rsvp-N`,
// `user@example.com`); the value comes from the response-type + scope +
// occurrence_id + timestamp arrangement, not from any specific meeting or user.
// See LFXV2-2864 for the original data breakdown.

import { describe, expect, it } from 'vitest';

import { MeetingRegistrant, MeetingResponseReset, MeetingRsvp } from '../interfaces';
import {
  buildAttendeePreviewFromRegistrants,
  buildAttendeePreviewFromRsvps,
  calculateRsvpCounts,
  countRegistrantAttendance,
  filterStaleRsvps,
  getRegistrantAttendanceStatus,
  getPreviousRsvpHint,
  getRegistrantStatusLabel,
  isRsvpStale,
  isRsvpSupersededBy,
  isSameOccurrenceId,
  occurrenceIdToMs,
  occurrenceIdToSeconds,
  retainConfirmedRsvp,
  selectApplicableRsvp,
  selectPreviousRsvp,
} from './rsvp-calculator.util';

/**
 * Build a MeetingRsvp with just the fields the resolver reads. Any other required
 * fields on the interface are cast on — the resolver never looks at them.
 */
function rsvp(overrides: Partial<MeetingRsvp>): MeetingRsvp {
  return {
    id: overrides.id || 'rsvp-1',
    meeting_id: overrides.meeting_id || 'series-1',
    registrant_id: overrides.registrant_id || 'reg-1',
    username: '',
    email: 'user@example.com',
    response_type: overrides.response_type || 'accepted',
    scope: overrides.scope || 'all',
    occurrence_id: overrides.occurrence_id,
    created_at: overrides.created_at || '2026-07-10T20:40:37Z',
    modified_at: overrides.modified_at,
    updated_at: overrides.updated_at,
    meeting_and_occurrence_id: overrides.meeting_and_occurrence_id,
    ...overrides,
  } as MeetingRsvp;
}

/**
 * Synthetic reproduction of the 3-RSVP prod fingerprint from LFXV2-2864:
 * base `all` accept + Jul-21 T&F accept + Aug-11 `single` decline.
 */
const BASE_ALL_ACCEPT = rsvp({
  id: 'rsvp-1',
  response_type: 'accepted',
  scope: 'all',
  occurrence_id: undefined,
  meeting_and_occurrence_id: 'series-1',
  created_at: '2026-07-10T20:40:37Z',
  modified_at: '2026-07-10T20:40:37Z',
});

const TAF_JUL_21_ACCEPT = rsvp({
  id: 'rsvp-2',
  response_type: 'accepted',
  scope: 'this_and_following',
  occurrence_id: '1784642400000', // Jul 21 14:00 UTC (ms)
  meeting_and_occurrence_id: 'series-1-1784642400000',
  created_at: '2026-07-21T02:17:23Z',
  modified_at: '2026-07-21T02:17:23Z',
});

const SINGLE_AUG_11_DECLINE = rsvp({
  id: 'rsvp-3',
  response_type: 'declined',
  scope: 'single',
  occurrence_id: '1786456800000', // Aug 11 14:00 UTC (ms)
  meeting_and_occurrence_id: 'series-1-1786456800000',
  created_at: '2026-07-27T21:43:07Z',
  modified_at: '2026-07-27T21:43:07Z',
});

const MIXED_UNIT_RSVPS = [BASE_ALL_ACCEPT, TAF_JUL_21_ACCEPT, SINGLE_AUG_11_DECLINE];

// The meeting-service occurrence calculator emits occurrence_id in Unix SECONDS
// (10 digits), matching what /itx/meetings/{id} returns to the frontend. These
// are the ids the resolver will actually receive from the caller — the affected
// user's RSVPs store their occurrence_id as MILLISECONDS (13 digits) so we
// intentionally mix units to reproduce the wire reality.
const OCC_JUL_28_SECONDS = '1785247200';
const OCC_AUG_04_SECONDS = '1785852000';
const OCC_AUG_11_SECONDS = '1786456800';
const OCC_AUG_18_SECONDS = '1787061600';
const OCC_JUL_14_SECONDS = '1784037600';

describe('occurrenceIdToSeconds', () => {
  it('converts a millisecond id to seconds and keeps a seconds id', () => {
    expect(occurrenceIdToSeconds('1786456800000')).toBe('1786456800');
    expect(occurrenceIdToSeconds('1786456800')).toBe('1786456800');
  });

  it('returns null for an unparseable id', () => {
    expect(occurrenceIdToSeconds(undefined)).toBeNull();
    expect(occurrenceIdToSeconds('abc')).toBeNull();
  });
});

describe('occurrenceIdToMs', () => {
  it('leaves ms-encoded ids alone', () => {
    expect(occurrenceIdToMs('1786456800000')).toBe(1786456800000);
  });

  it('widens seconds-encoded ids into ms', () => {
    expect(occurrenceIdToMs('1786456800')).toBe(1786456800 * 1000);
  });

  it('returns null for nullish / empty / unparseable input', () => {
    expect(occurrenceIdToMs(null)).toBeNull();
    expect(occurrenceIdToMs(undefined)).toBeNull();
    expect(occurrenceIdToMs('')).toBeNull();
    expect(occurrenceIdToMs('not-a-number')).toBeNull();
    expect(occurrenceIdToMs('0')).toBeNull();
    expect(occurrenceIdToMs('-1')).toBeNull();
  });
});

describe('isSameOccurrenceId', () => {
  it('matches identical seconds strings', () => {
    expect(isSameOccurrenceId('1786456800', '1786456800')).toBe(true);
  });

  it('matches identical ms strings', () => {
    expect(isSameOccurrenceId('1786456800000', '1786456800000')).toBe(true);
  });

  it('matches seconds against ms for the same instant (the LFXV2-2864 case)', () => {
    expect(isSameOccurrenceId('1786456800', '1786456800000')).toBe(true);
    expect(isSameOccurrenceId('1786456800000', '1786456800')).toBe(true);
  });

  it('does not match different instants regardless of unit', () => {
    expect(isSameOccurrenceId('1786456800', '1785247200000')).toBe(false); // Aug 11 sec vs Jul 28 ms
    expect(isSameOccurrenceId('1786456800000', '1785247200')).toBe(false); // Aug 11 ms vs Jul 28 sec
  });

  it('returns false when either side is nullish', () => {
    expect(isSameOccurrenceId(null, '1786456800000')).toBe(false);
    expect(isSameOccurrenceId('1786456800000', undefined)).toBe(false);
    expect(isSameOccurrenceId(undefined, undefined)).toBe(false);
    expect(isSameOccurrenceId('', '1786456800000')).toBe(false);
  });

  it('returns false for equal-but-malformed strings (no string fast-path)', () => {
    // Both sides go through occurrenceIdToMs — malformed equal strings must not
    // shortcut to `true` via reference equality; that would let a malformed
    // single-occurrence RSVP falsely match its own bogus occurrence_id.
    expect(isSameOccurrenceId('0', '0')).toBe(false);
    expect(isSameOccurrenceId('not-a-number', 'not-a-number')).toBe(false);
    expect(isSameOccurrenceId('-1', '-1')).toBe(false);
  });
});

describe('selectApplicableRsvp — LFXV2-2864 prod fingerprint', () => {
  it('returns declined for the Aug 11 occurrence (single decline in ms) when the caller passes seconds', () => {
    // Pre-fix: strict equality failed ("1786456800000" !== "1786456800"),
    // resolver walked past the single decline, returned the older T&F accept.
    // Post-fix: the resolver normalises both sides to ms and matches.
    const result = selectApplicableRsvp(OCC_AUG_11_SECONDS, MIXED_UNIT_RSVPS);
    expect(result?.id).toBe(SINGLE_AUG_11_DECLINE.id);
    expect(result?.response_type).toBe('declined');
  });

  it('returns accepted for Jul 28 (single decline does NOT apply, T&F does)', () => {
    // Sanity check on the shape of the bug the ticket describes: a single-occurrence
    // decline must not bleed onto other occurrences. Jul 28 is after the T&F anchor
    // (Jul 21) so the T&F accept wins over the base `all`.
    const result = selectApplicableRsvp(OCC_JUL_28_SECONDS, MIXED_UNIT_RSVPS);
    expect(result?.id).toBe(TAF_JUL_21_ACCEPT.id);
    expect(result?.response_type).toBe('accepted');
  });

  it('returns accepted for Aug 4 (T&F applies, single decline for Aug 11 does not)', () => {
    const result = selectApplicableRsvp(OCC_AUG_04_SECONDS, MIXED_UNIT_RSVPS);
    expect(result?.id).toBe(TAF_JUL_21_ACCEPT.id);
    expect(result?.response_type).toBe('accepted');
  });

  it('returns accepted for Aug 18 (post-decline occurrence — T&F still applies)', () => {
    const result = selectApplicableRsvp(OCC_AUG_18_SECONDS, MIXED_UNIT_RSVPS);
    expect(result?.id).toBe(TAF_JUL_21_ACCEPT.id);
    expect(result?.response_type).toBe('accepted');
  });

  it('returns the base `all` accept for Jul 14 (pre-T&F-anchor occurrence)', () => {
    // Anchor is Jul 21; Jul 14 is before it, so T&F does not apply. Single decline
    // is for Aug 11 only. Only the base `all` remains — this is the historical
    // "declined by association" trap the old T&F comparison-against-created_at
    // could fall into, since created_at (Jul 21T02:17) is also after Jul 14.
    const result = selectApplicableRsvp(OCC_JUL_14_SECONDS, MIXED_UNIT_RSVPS);
    expect(result?.id).toBe(BASE_ALL_ACCEPT.id);
    expect(result?.response_type).toBe('accepted');
  });
});

describe('selectApplicableRsvp — scope precedence and edges', () => {
  const meetingId = 'meeting-1';
  const registrantId = 'reg-1';

  it('returns null for an empty RSVP list', () => {
    expect(selectApplicableRsvp('1786456800', [])).toBeNull();
  });

  it('returns the most recent RSVP when no occurrence is provided (non-recurring or aggregate view)', () => {
    const older = rsvp({
      id: 'older',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'all',
      response_type: 'accepted',
      occurrence_id: undefined,
      modified_at: '2026-01-01T00:00:00Z',
    });
    const newer = rsvp({
      id: 'newer',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'all',
      response_type: 'declined',
      occurrence_id: undefined,
      modified_at: '2026-06-01T00:00:00Z',
    });

    const result = selectApplicableRsvp(undefined, [older, newer]);
    expect(result?.id).toBe('newer');
  });

  it('picks a fresher `all` over an older matching `single` for the same occurrence', () => {
    // Regression guard for the "newest applicable wins" semantic: if a user
    // previously declined a specific occurrence via `single` and then re-accepted
    // the entire series via `all`, the newer series-wide answer must win — the
    // resolver is not a strict single > all hierarchy.
    const olderSingleDecline = rsvp({
      id: 'older-single',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'single',
      response_type: 'declined',
      occurrence_id: OCC_JUL_28_SECONDS,
      modified_at: '2026-06-01T00:00:00Z',
    });
    const newerAllAccept = rsvp({
      id: 'newer-all',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'all',
      response_type: 'accepted',
      occurrence_id: undefined,
      modified_at: '2026-07-01T00:00:00Z',
    });

    const result = selectApplicableRsvp(OCC_JUL_28_SECONDS, [olderSingleDecline, newerAllAccept]);
    expect(result?.id).toBe('newer-all');
    expect(result?.response_type).toBe('accepted');
  });

  it('picks a fresher this_and_following over an older `all` for a covered occurrence', () => {
    // Regression guard: original three-tier "check all first, then single, then T&F"
    // ordering would surface the `all` RSVP even after the user had explicitly
    // overridden it via a T&F starting at or before the target occurrence.
    const staleAllDecline = rsvp({
      id: 'stale-all',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'all',
      response_type: 'declined',
      occurrence_id: undefined,
      modified_at: '2026-01-01T00:00:00Z',
    });
    const freshTafAccept = rsvp({
      id: 'fresh-taf',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'this_and_following',
      response_type: 'accepted',
      occurrence_id: OCC_JUL_28_SECONDS, // anchor exactly on target
      modified_at: '2026-07-27T00:00:00Z',
    });

    const result = selectApplicableRsvp(OCC_JUL_28_SECONDS, [staleAllDecline, freshTafAccept]);
    expect(result?.id).toBe('fresh-taf');
  });

  it('does not apply a this_and_following whose anchor is after the target occurrence', () => {
    const futureTaf = rsvp({
      id: 'future-taf',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'this_and_following',
      response_type: 'declined',
      occurrence_id: OCC_AUG_11_SECONDS, // anchored Aug 11
      modified_at: '2026-08-11T00:00:00Z',
    });
    const baseAllAccept = rsvp({
      id: 'base-all',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'all',
      response_type: 'accepted',
      occurrence_id: undefined,
      modified_at: '2026-01-01T00:00:00Z',
    });

    // Target is Jul 28 — before the T&F anchor at Aug 11 — so T&F must not apply.
    const result = selectApplicableRsvp(OCC_JUL_28_SECONDS, [futureTaf, baseAllAccept]);
    expect(result?.id).toBe('base-all');
    expect(result?.response_type).toBe('accepted');
  });

  it('gates this_and_following by anchor time rather than created_at (LFXV2-2864 T&F subtlety)', () => {
    // Row was WRITTEN long before the anchor occurrence (retroactive sync) — the
    // pre-fix `created_at <= occurrenceDate` check would have wrongly applied it
    // to a Jul 14 occurrence. The correct semantic is anchor-vs-target.
    const retroactiveTaf = rsvp({
      id: 'retro-taf',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'this_and_following',
      response_type: 'declined',
      occurrence_id: OCC_AUG_11_SECONDS, // anchor Aug 11
      created_at: '2026-06-01T00:00:00Z', // WRITTEN before Jul 14 target
      modified_at: '2026-06-01T00:00:00Z',
    });

    // Target Jul 14 is before the Aug 11 anchor → T&F does not apply → null.
    const result = selectApplicableRsvp(OCC_JUL_14_SECONDS, [retroactiveTaf]);
    expect(result).toBeNull();
  });

  it('matches single-scope RSVPs across seconds/ms boundaries symmetrically', () => {
    const singleDeclineMs = rsvp({
      id: 'single-ms',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'single',
      response_type: 'declined',
      occurrence_id: '1786456800000',
      modified_at: '2026-07-27T21:43:07Z',
    });
    const singleDeclineSeconds = rsvp({
      id: 'single-sec',
      meeting_id: 'meeting-2',
      registrant_id: registrantId,
      scope: 'single',
      response_type: 'declined',
      occurrence_id: '1786456800',
      modified_at: '2026-07-27T21:43:07Z',
    });

    // Caller passes seconds against a ms-stored RSVP: matches.
    expect(selectApplicableRsvp('1786456800', [singleDeclineMs])?.id).toBe('single-ms');
    // Caller passes ms against a seconds-stored RSVP: matches.
    expect(selectApplicableRsvp('1786456800000', [singleDeclineSeconds])?.id).toBe('single-sec');
  });

  it('skips a this_and_following RSVP that has no anchor (malformed data)', () => {
    const malformed = rsvp({
      id: 'malformed',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'this_and_following',
      response_type: 'declined',
      occurrence_id: undefined,
    });
    expect(selectApplicableRsvp(OCC_JUL_28_SECONDS, [malformed])).toBeNull();
  });

  it('matches a single-scope RSVP that carries only the composite key (empty occurrence_id)', () => {
    // Defensive fallback for a query-service shape we can't fully prove from
    // code: every known write path sets `occurrence_id` directly, but if a
    // `single`-scope row ever arrives with only the `meeting_and_occurrence_id`
    // composite populated, the resolver must still match on the composite's
    // suffix — otherwise the chip silently degrades to the invite_accepted
    // fallback and we reintroduce LFXV2-2864.
    const compositeOnly = rsvp({
      id: 'composite-only',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'single',
      response_type: 'declined',
      occurrence_id: '',
      meeting_and_occurrence_id: `${meetingId}-1786456800000`,
      modified_at: '2026-07-27T21:43:07Z',
    });
    // Caller supplies seconds; composite suffix is ms. Fallback + unit
    // normalisation must both fire to match.
    const result = selectApplicableRsvp(OCC_AUG_11_SECONDS, [compositeOnly]);
    expect(result?.id).toBe('composite-only');
    expect(result?.response_type).toBe('declined');
  });

  it('gates a this_and_following anchor from the composite suffix when occurrence_id is empty', () => {
    // Same fallback for T&F: the anchor lives in the composite suffix. Rows
    // anchored after the target must still be excluded, and rows anchored
    // at/before the target must apply.
    const compositeTafPostAnchor = rsvp({
      id: 'composite-taf-post',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'this_and_following',
      response_type: 'declined',
      occurrence_id: '',
      meeting_and_occurrence_id: `${meetingId}-1786456800000`, // anchor Aug 11 ms
      modified_at: '2026-08-11T00:00:00Z',
    });
    // Jul 28 target is before the Aug 11 anchor → does not apply.
    expect(selectApplicableRsvp(OCC_JUL_28_SECONDS, [compositeTafPostAnchor])).toBeNull();
    // Aug 18 target is after the anchor → applies.
    expect(selectApplicableRsvp(OCC_AUG_18_SECONDS, [compositeTafPostAnchor])?.id).toBe('composite-taf-post');
  });

  it('does not match when neither occurrence_id nor composite carry a usable id', () => {
    const noOccurrenceIdentifiers = rsvp({
      id: 'no-ids',
      meeting_id: meetingId,
      registrant_id: registrantId,
      scope: 'single',
      response_type: 'declined',
      occurrence_id: '',
      meeting_and_occurrence_id: `${meetingId}-`, // trailing dash, no suffix
      modified_at: '2026-07-27T21:43:07Z',
    });
    expect(selectApplicableRsvp(OCC_AUG_11_SECONDS, [noOccurrenceIdentifiers])).toBeNull();
  });
});

describe('getRegistrantAttendanceStatus', () => {
  it('returns accepted when the RSVP is accepted', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: { response_type: 'accepted' }, invite_accepted: null })).toBe('accepted');
  });

  it('returns declined when the RSVP is declined', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: { response_type: 'declined' }, invite_accepted: null })).toBe('declined');
  });

  it('returns maybe when the RSVP is maybe', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: { response_type: 'maybe' }, invite_accepted: null })).toBe('maybe');
  });

  it('falls back to invite_accepted=true when there is no applicable RSVP', () => {
    // The exact LFXV2-2864 shape: single-scope decline for a future occurrence
    // resolves to `rsvp: null` on today's occurrence, but the calendar invite
    // itself was accepted. The chip renders "accepted"; counts must agree.
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: true })).toBe('accepted');
    expect(getRegistrantAttendanceStatus({ rsvp: undefined, invite_accepted: true })).toBe('accepted');
  });

  it('falls back to invite_accepted=false when there is no applicable RSVP', () => {
    // Inverse of the case above: Google Calendar decline sets invite_accepted=false
    // on the registrant, and the resulting single-scope decline may not apply to
    // the currently-rendered occurrence. Chip shows declined; counts must too.
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: false })).toBe('declined');
    expect(getRegistrantAttendanceStatus({ rsvp: undefined, invite_accepted: false })).toBe('declined');
  });

  it('returns pending when both RSVP and invite_accepted are absent', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: null })).toBe('pending');
    expect(getRegistrantAttendanceStatus({})).toBe('pending');
  });

  it('prefers RSVP response over invite_accepted (deliberate action wins)', () => {
    // Declining series-wide via calendar then explicitly accepting a single
    // occurrence via LFX RSVP: the deliberate per-occurrence action wins.
    expect(getRegistrantAttendanceStatus({ rsvp: { response_type: 'accepted' }, invite_accepted: false })).toBe('accepted');
    expect(getRegistrantAttendanceStatus({ rsvp: { response_type: 'declined' }, invite_accepted: true })).toBe('declined');
  });

  it('does not treat calendar invite_accepted as an RSVP when invite responses are disabled', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: true }, { inviteResponsesEnabled: false })).toBe('pending');
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: false }, { inviteResponsesEnabled: false })).toBe('pending');
  });

  it('still honours an explicit LFX RSVP when invite responses are disabled', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: { response_type: 'accepted' }, invite_accepted: false }, { inviteResponsesEnabled: false })).toBe('accepted');
  });
});

describe('countRegistrantAttendance', () => {
  it('returns zeros for an empty registrant list', () => {
    expect(countRegistrantAttendance([])).toEqual({ accepted: 0, declined: 0, maybe: 0, total: 0 });
  });

  it('counts each registrant into exactly one bucket, including pending in total', () => {
    const registrants = [
      { rsvp: { response_type: 'accepted' }, invite_accepted: null },
      { rsvp: { response_type: 'declined' }, invite_accepted: null },
      { rsvp: { response_type: 'maybe' }, invite_accepted: null },
      { rsvp: null, invite_accepted: null }, // pending — no info at all
    ];
    expect(countRegistrantAttendance(registrants)).toEqual({ accepted: 1, declined: 1, maybe: 1, total: 4 });
  });

  it('honours invite_accepted fallback for registrants with no applicable RSVP', () => {
    // Reproduces the meeting-card list-view bug (LFXV2-2864): guest chip shows 1
    // declined because invite_accepted=false, but pre-fix counts stayed at 0/0/0.
    const registrants = [
      { rsvp: null, invite_accepted: false }, // Google Calendar decline, no matching RSVP
      { rsvp: null, invite_accepted: true }, // Google Calendar accept, no matching RSVP
      { rsvp: { response_type: 'declined' }, invite_accepted: null }, // Explicit LFX decline
    ];
    expect(countRegistrantAttendance(registrants)).toEqual({ accepted: 1, declined: 2, maybe: 0, total: 3 });
  });

  it('does not count calendar invite_accepted when invite responses are disabled', () => {
    const registrants = [
      { rsvp: null, invite_accepted: true },
      { rsvp: null, invite_accepted: false },
      { rsvp: { response_type: 'accepted' }, invite_accepted: null },
    ];
    expect(countRegistrantAttendance(registrants, { inviteResponsesEnabled: false })).toEqual({
      accepted: 1,
      declined: 0,
      maybe: 0,
      total: 3,
    });
  });
});

describe('buildAttendeePreviewFromRegistrants', () => {
  type PreviewRegistrant = Pick<MeetingRegistrant, 'uid' | 'email' | 'first_name' | 'last_name' | 'avatar_url' | 'rsvp' | 'invite_accepted'>;
  const registrant = (uid: string, overrides: Partial<PreviewRegistrant> = {}): PreviewRegistrant => ({
    uid,
    email: `${uid}@example.com`,
    first_name: uid.toUpperCase(),
    last_name: 'Doe',
    avatar_url: null,
    rsvp: null,
    invite_accepted: null,
    ...overrides,
  });
  const rsvpOf = (response_type: MeetingRsvp['response_type']): MeetingRsvp =>
    ({ id: 'x', meeting_id: 'm', registrant_id: 'r', username: 'u', email: 'e', response_type, scope: 'all', created_at: '' }) as MeetingRsvp;

  it('puts attending people first, then maybe, no reply, and declined', () => {
    const people = buildAttendeePreviewFromRegistrants(
      [
        registrant('d', { rsvp: rsvpOf('declined') }),
        registrant('p'),
        registrant('m', { rsvp: rsvpOf('maybe') }),
        registrant('a', { rsvp: rsvpOf('accepted') }),
      ],
      { inviteResponsesEnabled: true }
    );
    expect(people.map((p) => p.key)).toEqual(['a', 'm', 'p', 'd']);
  });

  it('falls back to the email when the name is blank and keeps the avatar', () => {
    const [person] = buildAttendeePreviewFromRegistrants([registrant('x', { first_name: '', last_name: '', avatar_url: 'https://img/x.png' })]);
    expect(person).toEqual({ key: 'x', name: 'x@example.com', avatarUrl: 'https://img/x.png' });
  });
});

describe('buildAttendeePreviewFromRsvps', () => {
  it('orders RSVP rows by response and uses the name or email', () => {
    const people = buildAttendeePreviewFromRsvps([
      rsvp({ id: '1', registrant_id: 'reg-no', email: 'no@example.com', name: 'No One', response_type: 'declined' }),
      rsvp({ id: '2', registrant_id: 'reg-yes', email: 'yes@example.com', name: '', response_type: 'accepted' }),
    ]);
    expect(people).toEqual([
      { key: 'reg-yes', name: 'yes@example.com', avatarUrl: null },
      { key: 'reg-no', name: 'No One', avatarUrl: null },
    ]);
  });

  it('shows each registrant once, with the response for the displayed occurrence', () => {
    const series = MIXED_UNIT_RSVPS.map((row) => ({ ...row, name: 'Ada Lovelace' }));
    const other = rsvp({ id: 'rsvp-9', registrant_id: 'reg-2', email: 'grace@example.com', name: 'Grace Hopper', response_type: 'maybe' });

    const people = buildAttendeePreviewFromRsvps([...series, other], OCC_AUG_11_SECONDS);

    // Ada's Aug-11 `single` decline applies, so she sorts after Grace's maybe, and appears once.
    expect(people).toEqual([
      { key: 'reg-2', name: 'Grace Hopper', avatarUrl: null },
      { key: 'reg-1', name: 'Ada Lovelace', avatarUrl: null },
    ]);
  });
});

describe('retainConfirmedRsvp', () => {
  const allDates = rsvp({ id: 'rsvp-all', registrant_id: 'reg-1', scope: 'all' });
  const single = rsvp({
    id: 'rsvp-single',
    registrant_id: 'reg-2',
    scope: 'single',
    occurrence_id: OCC_AUG_11_SECONDS,
    modified_at: '2026-07-11T00:00:00Z',
  });

  it('keeps answers from other registrations when a scoped answer is confirmed', () => {
    expect(retainConfirmedRsvp([allDates], single)).toEqual([single, allDates]);
  });

  it('replaces an earlier copy of the same response, stamped after it when the acknowledgement reuses its timestamp', () => {
    const changed = { ...single, response_type: 'declined' as const };
    const retained = retainConfirmedRsvp([single, allDates], changed);

    expect(retained).toEqual([{ ...changed, modified_at: '2026-07-11T00:00:00.001Z' }, allDates]);
    // The superseded copy can still resurface from the card or roster index; the update must win the tie.
    expect(selectApplicableRsvp(OCC_AUG_11_SECONDS, [single, ...retained])?.response_type).toBe('declined');
  });

  it('lets a new all-dates answer supersede every retained answer, across registrations', () => {
    const newAll = rsvp({ id: 'rsvp-new-all', registrant_id: 'reg-2', scope: 'all' });
    expect(retainConfirmedRsvp([single, allDates], newAll)).toEqual([{ ...newAll, modified_at: '2026-07-11T00:00:00.001Z' }]);
  });

  it('stamps a scoped answer with a stale timestamp after the retained all-dates answer it follows', () => {
    const laterAll = rsvp({ id: 'rsvp-all', registrant_id: 'reg-1', scope: 'all', modified_at: '2026-07-12T00:00:00Z' });
    const staleSingle = rsvp({
      id: 'rsvp-single',
      registrant_id: 'reg-1',
      response_type: 'declined',
      scope: 'single',
      occurrence_id: OCC_AUG_11_SECONDS,
      modified_at: '2026-07-11T00:00:00Z',
    });

    const retained = retainConfirmedRsvp([laterAll], staleSingle);

    expect(retained).toEqual([{ ...staleSingle, modified_at: '2026-07-12T00:00:00.001Z' }, laterAll]);
    expect(selectApplicableRsvp(OCC_AUG_11_SECONDS, retained)?.id).toBe('rsvp-single');
    expect(selectApplicableRsvp(OCC_AUG_18_SECONDS, retained)?.id).toBe('rsvp-all');
  });

  it('stamps an all-dates answer with a stale timestamp after the date-specific answer it replaces', () => {
    const laterSingle = { ...single, registrant_id: 'reg-1', modified_at: '2026-07-12T00:00:00Z' };
    const staleAll = rsvp({ id: 'rsvp-all', registrant_id: 'reg-1', response_type: 'declined', scope: 'all', modified_at: '2026-07-11T00:00:00Z' });

    const retained = retainConfirmedRsvp([laterSingle], staleAll);

    expect(retained).toEqual([{ ...staleAll, modified_at: '2026-07-12T00:00:00.001Z' }]);
    // The replaced answer can still resurface from the card or roster index; the new answer must win there too.
    expect(selectApplicableRsvp(OCC_AUG_11_SECONDS, [...retained, laterSingle])?.id).toBe('rsvp-all');
  });

  it('ignores unparseable retained timestamps when ordering a scoped answer', () => {
    const malformed = rsvp({ id: 'rsvp-all', scope: 'all', modified_at: 'not-a-date' });
    expect(retainConfirmedRsvp([malformed], single)).toEqual([single, malformed]);
  });
});

describe('isRsvpSupersededBy', () => {
  const single = rsvp({ id: 'rsvp-single', scope: 'single', occurrence_id: OCC_AUG_11_SECONDS, modified_at: '2026-07-11T00:00:00Z' });
  const later = (overrides: Partial<MeetingRsvp>) => rsvp({ id: 'rsvp-later', modified_at: '2026-07-12T00:00:00Z', ...overrides });

  it('treats a newer all-dates answer or a newer rewrite of the same row as covering', () => {
    expect(isRsvpSupersededBy(single, later({ scope: 'all', registrant_id: 'reg-2' }))).toBe(true);
    expect(isRsvpSupersededBy(single, later({ id: 'rsvp-single', scope: 'this_and_following', occurrence_id: OCC_JUL_28_SECONDS }))).toBe(true);
  });

  it('matches the same registration, scope and date across second and millisecond ids', () => {
    expect(isRsvpSupersededBy(single, later({ scope: 'single', occurrence_id: `${OCC_AUG_11_SECONDS}000` }))).toBe(true);
    expect(isRsvpSupersededBy(single, later({ scope: 'single', occurrence_id: OCC_AUG_18_SECONDS }))).toBe(false);
  });

  it.each(['single', 'this_and_following'] as const)('keeps a %s answer when another registration answers the same normalized date', (scope) => {
    const older = { ...single, scope, registrant_id: 'reg-A' };
    const newer = later({ scope, registrant_id: 'reg-B', occurrence_id: `${OCC_AUG_11_SECONDS}000` });

    expect(isRsvpSupersededBy(older, newer)).toBe(false);
    expect([older].filter((saved) => !isRsvpSupersededBy(saved, newer))).toEqual([older]);
    expect(isRsvpSupersededBy(older, { ...newer, registrant_id: 'reg-A' })).toBe(true);
  });

  it.each(['single', 'this_and_following'] as const)('retires a %s answer fully covered by a newer following range on the same registration', (scope) => {
    const older = { ...single, scope };
    for (const anchor of [OCC_JUL_28_SECONDS, `${OCC_AUG_11_SECONDS}000`]) {
      const newer = later({ scope: 'this_and_following', occurrence_id: anchor });
      expect(isRsvpSupersededBy(older, newer)).toBe(true);
      expect(isRsvpSupersededBy(older, { ...newer, registrant_id: 'reg-other' })).toBe(false);
    }
  });

  it('preserves earlier dates of a following range when a newer answer only partly covers it', () => {
    const older = { ...single, scope: 'this_and_following' as const, occurrence_id: OCC_JUL_28_SECONDS };
    expect(isRsvpSupersededBy(older, later({ scope: 'this_and_following', occurrence_id: OCC_AUG_11_SECONDS }))).toBe(false);
    expect(isRsvpSupersededBy(older, later({ scope: 'single', occurrence_id: OCC_JUL_28_SECONDS }))).toBe(false);
  });

  it('compares composite anchors and refuses to infer coverage from malformed anchors', () => {
    const newer = later({ scope: 'this_and_following', meeting_and_occurrence_id: `series-1-${OCC_JUL_28_SECONDS}000` });
    expect(isRsvpSupersededBy(single, newer)).toBe(true);
    expect(isRsvpSupersededBy(single, { ...newer, occurrence_id: 'not-a-date' })).toBe(false);
    expect(isRsvpSupersededBy({ ...single, occurrence_id: 'not-a-date' }, newer)).toBe(false);
  });

  it('keeps an answer that a newer one only partly covers, or that is not strictly older', () => {
    const allDates = rsvp({ id: 'rsvp-all', scope: 'all', modified_at: '2026-07-11T00:00:00Z' });
    expect(isRsvpSupersededBy(allDates, later({ scope: 'single', occurrence_id: OCC_AUG_11_SECONDS }))).toBe(false);
    expect(isRsvpSupersededBy(single, later({ scope: 'this_and_following', occurrence_id: OCC_AUG_18_SECONDS }))).toBe(false);
    expect(isRsvpSupersededBy(single, { ...single, id: 'rsvp-same-time', scope: 'all' })).toBe(false);
    expect(isRsvpSupersededBy(single, later({ scope: 'all', modified_at: 'not-a-date' }))).toBe(false);
  });
});

describe('getRegistrantStatusLabel', () => {
  it.each([
    ['accepted RSVP', { rsvp: { response_type: 'accepted' }, invite_accepted: null }, 'Accepted'],
    ['maybe RSVP', { rsvp: { response_type: 'maybe' }, invite_accepted: null }, 'Maybe'],
    ['declined RSVP', { rsvp: { response_type: 'declined' }, invite_accepted: null }, 'Declined'],
    ['declined RSVP even when the invite was also declined', { rsvp: { response_type: 'declined' }, invite_accepted: false }, 'Declined'],
    ['accepted RSVP over a declined invite', { rsvp: { response_type: 'accepted' }, invite_accepted: false }, 'Accepted'],
    ['accepted invite with no RSVP', { rsvp: null, invite_accepted: true }, 'Accepted'],
    ['declined invite with no RSVP', { rsvp: null, invite_accepted: false }, 'Invite declined'],
    ['declined invite with an RSVP lacking a response', { rsvp: { response_type: null }, invite_accepted: false }, 'Invite declined'],
    ['nothing recorded', {}, 'Pending'],
  ])('labels %s', (_name, registrant, expected) => {
    expect(getRegistrantStatusLabel(registrant)).toBe(expected);
  });

  it('is Pending, not Invite declined, when invite responses are not collected for the meeting', () => {
    expect(getRegistrantStatusLabel({ rsvp: null, invite_accepted: false }, { inviteResponsesEnabled: false })).toBe('Pending');
  });

  it('is Needs reconfirmation when only a stale previous answer exists', () => {
    expect(getRegistrantStatusLabel({ rsvp: null, previous_rsvp: { response_type: 'declined' } })).toBe('Needs reconfirmation');
  });

  it('prefers a current answer over a previous one', () => {
    expect(getRegistrantStatusLabel({ rsvp: { response_type: 'accepted' }, previous_rsvp: { response_type: 'declined' } })).toBe('Accepted');
  });

  it('does not show Needs reconfirmation when invite responses are not collected', () => {
    expect(getRegistrantStatusLabel({ rsvp: null, previous_rsvp: { response_type: 'declined' } }, { inviteResponsesEnabled: false })).toBe('Pending');
  });
});

describe('getPreviousRsvpHint', () => {
  it('names the previous answer', () => {
    expect(getPreviousRsvpHint({ response_type: 'declined' })).toBe('previously Declined');
    expect(getPreviousRsvpHint({ response_type: 'maybe' })).toBe('previously Maybe');
  });

  it('is empty without a usable previous answer', () => {
    expect(getPreviousRsvpHint(null)).toBe('');
    expect(getPreviousRsvpHint({ response_type: null })).toBe('');
  });
});

describe('response resets', () => {
  // Answers as the indexed records carry them: the SEQUENCE of the invite each one answered.
  const oldAnswer = rsvp({ id: 'old', scope: 'all', response_type: 'declined', modified_at: '2026-12-15T23:46:15Z', ics_sequence: 4 });
  const resets: MeetingResponseReset[] = [{ from_occurrence_id: '1797552000', reset_at: '2026-12-16T00:10:40Z', ics_sequence: 5 }];
  // A reset recorded before sequences were tracked.
  const legacyResets: MeetingResponseReset[] = [{ from_occurrence_id: '1797552000', reset_at: '2026-12-16T00:10:40Z' }];

  it('treats an answer to an older invite as stale, in seconds or milliseconds', () => {
    expect(isRsvpStale(oldAnswer, '1797552000', resets)).toBe(true);
    expect(isRsvpStale(oldAnswer, '1797552000000', resets)).toBe(true);
    expect(isRsvpStale(oldAnswer, '1798156800', resets)).toBe(true);
  });

  it('keeps answers on dates before the reset starts', () => {
    expect(isRsvpStale(oldAnswer, '1796947200', resets)).toBe(false);
  });

  it('keeps an answer to the updated invite or a later one', () => {
    expect(isRsvpStale(rsvp({ id: 'a', ics_sequence: 5 }), '1797552000', resets)).toBe(false);
    expect(isRsvpStale(rsvp({ id: 'b', ics_sequence: 9 }), '1797552000', resets)).toBe(false);
  });

  it('judges a late reply to the old invite by its sequence, not by when it arrived', () => {
    const late = rsvp({ id: 'late', ics_sequence: 4, modified_at: '2026-12-20T00:00:00Z' });
    expect(isRsvpStale(late, '1797552000', resets)).toBe(true);
  });

  it('does not count an answer with no sequence under a covering reset, but keeps it for earlier dates', () => {
    const unmatched = rsvp({ id: 'unmatched', modified_at: '2026-12-20T00:00:00Z' });
    expect(isRsvpStale(unmatched, '1797552000', resets)).toBe(true);
    expect(isRsvpStale(unmatched, '1796947200', resets)).toBe(false);
  });

  it('limits a single-occurrence reset to its own date', () => {
    const single: MeetingResponseReset[] = [{ from_occurrence_id: '1797552000', single_occurrence: true, reset_at: '2026-12-16T00:10:40Z', ics_sequence: 5 }];
    expect(isRsvpStale(oldAnswer, '1797552000', single)).toBe(true);
    expect(isRsvpStale(oldAnswer, '1798156800', single)).toBe(false);
  });

  it('falls back to the reset time for a reset recorded without a sequence', () => {
    expect(isRsvpStale(rsvp({ id: 'before', modified_at: '2026-12-15T23:46:15Z' }), '1797552000', legacyResets)).toBe(true);
    expect(isRsvpStale(rsvp({ id: 'after', modified_at: '2026-12-16T01:00:00Z' }), '1797552000', legacyResets)).toBe(false);
  });

  it('never marks an answer stale without an occurrence, resets, or a readable reset', () => {
    expect(isRsvpStale(oldAnswer, undefined, resets)).toBe(false);
    expect(isRsvpStale(oldAnswer, '1797552000', [])).toBe(false);
    expect(isRsvpStale(oldAnswer, '1797552000', undefined)).toBe(false);
    expect(isRsvpStale(oldAnswer, '1797552000', [{ from_occurrence_id: 'nope', reset_at: '2026-12-16T00:10:40Z', ics_sequence: 5 }])).toBe(false);
    expect(isRsvpStale(oldAnswer, '1797552000', [{ from_occurrence_id: '1797552000', reset_at: 'nope' }])).toBe(false);
  });

  it('selects no answer when the only candidate is stale, and a newer one when present', () => {
    expect(selectApplicableRsvp('1797552000', [oldAnswer], resets)).toBeNull();
    const fresh = rsvp({ id: 'fresh', scope: 'single', occurrence_id: '1797552000000', modified_at: '2026-12-16T01:00:00Z', ics_sequence: 5 });
    expect(selectApplicableRsvp('1797552000', [oldAnswer, fresh], resets)?.id).toBe('fresh');
  });

  it('filters stale answers per occurrence and leaves the list alone without an occurrence', () => {
    expect(filterStaleRsvps([oldAnswer], '1797552000', resets)).toEqual([]);
    const all = [oldAnswer];
    expect(filterStaleRsvps(all, undefined, resets)).toBe(all);
  });

  it('leaves stale answers out of the counts', () => {
    const fresh = rsvp({ id: 'fresh', registrant_id: 'reg-2', scope: 'all', ics_sequence: 5 });
    const occurrence = { occurrence_id: '1797552000' } as Parameters<typeof calculateRsvpCounts>[0];
    expect(calculateRsvpCounts(occurrence, [oldAnswer, fresh], resets)).toEqual({ accepted: 1, declined: 0, maybe: 0, total: 1 });
    expect(calculateRsvpCounts(occurrence, [oldAnswer, fresh])).toEqual({ accepted: 1, declined: 1, maybe: 0, total: 2 });
  });

  describe('selectPreviousRsvp', () => {
    it('returns the stale answer that would apply to the date', () => {
      expect(selectPreviousRsvp('1797552000', [oldAnswer], resets)?.id).toBe('old');
    });

    it('returns the newest stale answer that applies to the date', () => {
      const older = rsvp({ id: 'older', scope: 'all', modified_at: '2026-12-01T00:00:00Z', ics_sequence: 2 });
      const otherDate = rsvp({ id: 'other', scope: 'single', occurrence_id: '1798156800000', modified_at: '2026-12-15T23:59:00Z', ics_sequence: 4 });
      expect(selectPreviousRsvp('1797552000', [older, oldAnswer, otherDate], resets)?.id).toBe('old');
    });

    it('returns nothing when no answer is stale, there are no resets, or there is no occurrence', () => {
      const current = rsvp({ id: 'current', ics_sequence: 5 });
      expect(selectPreviousRsvp('1797552000', [current], resets)).toBeNull();
      expect(selectPreviousRsvp('1797552000', [oldAnswer], [])).toBeNull();
      expect(selectPreviousRsvp(undefined, [oldAnswer], resets)).toBeNull();
      expect(selectPreviousRsvp('1796947200', [oldAnswer], resets)).toBeNull();
    });
  });
});

describe('getRegistrantAttendanceStatus with a stale previous answer', () => {
  const previous = { response_type: 'declined' };

  it('is pending, not accepted, when the invite was accepted but the answer needs reconfirming', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: true, previous_rsvp: previous })).toBe('pending');
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: false, previous_rsvp: previous })).toBe('pending');
  });

  it('keeps the invite-based status when there is no previous answer', () => {
    expect(getRegistrantAttendanceStatus({ rsvp: null, invite_accepted: true, previous_rsvp: null })).not.toBe('pending');
  });
});
