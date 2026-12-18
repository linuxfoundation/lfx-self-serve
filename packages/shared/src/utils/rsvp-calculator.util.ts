// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ITXMeetingResponseResult,
  MeetingAttendeePreviewPerson,
  MeetingResponseReset,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRsvp,
  RegistrantStatusLabel,
  RsvpCounts,
} from '../interfaces/meeting.interface';

/**
 * Convert an `occurrence_id` string into a millisecond epoch, regardless of the
 * unit the caller happens to hold.
 *
 * Two units live in the LFX system for the same instant (see LFXV2-2864):
 * - Zoom / ITX `/itx/meetings/{id}` occurrences and the meeting-service
 *   `occurrence_calculator.go` output emit **Unix seconds** (10 digits).
 * - `v1_meeting_rsvp` and `v1_past_meeting` records (and every
 *   `meeting_and_occurrence_id` composite) store **Unix milliseconds** (13 digits).
 *
 * Any string equality between an occurrence-side id and an rsvp-side id will fail
 * unless one is normalised first. Normalisation policy: always widen to ms so the
 * result is directly comparable to `Date.getTime()`.
 *
 * Returns `null` when the input is empty or unparseable; callers must treat that
 * as "cannot compare" and skip the RSVP rather than pretend equality.
 */
export function occurrenceIdToMs(occurrenceId: string | null | undefined): number | null {
  if (typeof occurrenceId !== 'string' || occurrenceId.length === 0) return null;
  const n = Number(occurrenceId);
  if (!Number.isFinite(n) || n <= 0) return null;
  // Values below 1e12 ms (~Sep 2001) are Unix seconds; at/above are already ms.
  // Magnitude cutoff is unit-correct regardless of string formatting (padded zeros,
  // scientific notation) and avoids reading .length on a potentially-tainted value.
  return n < 1e12 ? n * 1000 : n;
}

/**
 * Normalize an `occurrence_id` to the Unix-seconds form Zoom/ITX expect, accepting seconds or milliseconds.
 * Returns `null` for anything {@link occurrenceIdToMs} can't parse.
 */
export function occurrenceIdToSeconds(occurrenceId: string | null | undefined): string | null {
  const ms = occurrenceIdToMs(occurrenceId);
  return ms === null ? null : String(Math.floor(ms / 1000));
}

/**
 * Compare two `occurrence_id` strings while treating seconds and milliseconds as
 * the same instant. Prefer this over `===` anywhere an occurrence-side id may be
 * compared against an rsvp-side id (LFXV2-2864).
 *
 * Both sides go through `occurrenceIdToMs`, so malformed inputs (empty strings,
 * `"0"`, non-numeric) resolve to `null` and the comparison returns `false` —
 * callers must treat a malformed RSVP as unmatched rather than accidentally
 * equal via a string fast-path.
 */
export function isSameOccurrenceId(a: string | null | undefined, b: string | null | undefined): boolean {
  const am = occurrenceIdToMs(a);
  const bm = occurrenceIdToMs(b);
  return am !== null && bm !== null && am === bm;
}

/**
 * Return the effective occurrence id for a per-occurrence RSVP row, preferring
 * `rsvp.occurrence_id` and falling back to the suffix of the
 * `meeting_and_occurrence_id` composite (`${meeting_id}-${occurrence_id_ms}`)
 * when the direct field is empty.
 *
 * Every known write path (`mapITXResponseToMeetingRsvp` and the meeting-service
 * registrant handler) populates `occurrence_id` directly, but the query-service
 * `v1_meeting_rsvp` shape isn't provable from code — this defensive fallback
 * prevents a `single`/`this_and_following` row with only the composite from
 * silently dropping and degrading the chip to the `invite_accepted` fallback
 * (LFXV2-2864).
 */
export function getRsvpOccurrenceId(rsvp: Pick<MeetingRsvp, 'occurrence_id' | 'meeting_and_occurrence_id'>): string | null {
  const direct = rsvp.occurrence_id;
  if (typeof direct === 'string' && direct.length > 0) return direct;
  const composite = rsvp.meeting_and_occurrence_id;
  if (typeof composite !== 'string' || composite.length === 0) return null;
  const idx = composite.lastIndexOf('-');
  if (idx < 0 || idx === composite.length - 1) return null;
  const suffix = composite.slice(idx + 1);
  return suffix.length > 0 ? suffix : null;
}

/** Effective write time of an RSVP: API sends `modified_at`; older payloads fall back through `updated_at` then `created_at`. */
export function getRsvpTimestampMs(rsvp: Pick<MeetingRsvp, 'modified_at' | 'updated_at' | 'created_at'>): number {
  return new Date(rsvp.modified_at || rsvp.updated_at || rsvp.created_at).getTime();
}

/**
 * True when a schedule change covering `occurrenceId` asked guests to confirm again after `rsvp` was given, so the
 * stored answer no longer applies to that date. Mirrors the rule the ITX service applies to its own invite responses.
 *
 * Which invite an answer belongs to is decided by its ICS SEQUENCE, never by when it arrived, because a late reply to
 * an older invite can arrive after the update:
 * - an answer with a SEQUENCE counts when it is at least the reset's `ics_sequence`;
 * - an answer without one cannot be matched to the updated invite, so it does not count under a covering reset;
 * - a reset without an `ics_sequence` (recorded before sequences were tracked) falls back to comparing `reset_at` with
 *   the answer's write time.
 *
 * Returns `false` when there is no occurrence to judge against (aggregate views), and never lets an unreadable reset
 * hide an answer.
 */
export function isRsvpStale(
  rsvp: Pick<MeetingRsvp, 'modified_at' | 'updated_at' | 'created_at' | 'ics_sequence'>,
  occurrenceId: string | null | undefined,
  resets: MeetingResponseReset[] | null | undefined
): boolean {
  if (!resets || resets.length === 0) return false;
  const occurrenceMs = occurrenceIdToMs(occurrenceId);
  if (occurrenceMs === null) return false;

  return resets.some((reset) => {
    const fromMs = occurrenceIdToMs(reset.from_occurrence_id);
    if (fromMs === null) return false;
    const covers = reset.single_occurrence ? occurrenceMs === fromMs : occurrenceMs >= fromMs;
    if (!covers) return false;

    if (typeof reset.ics_sequence === 'number' && reset.ics_sequence > 0) {
      return typeof rsvp.ics_sequence !== 'number' || rsvp.ics_sequence < reset.ics_sequence;
    }
    const resetAtMs = new Date(reset.reset_at).getTime();
    const respondedAtMs = getRsvpTimestampMs(rsvp);
    return Number.isFinite(resetAtMs) && Number.isFinite(respondedAtMs) && resetAtMs > respondedAtMs;
  });
}

/** Drops the RSVPs a schedule change has made stale for `occurrenceId`; returns the input untouched when nothing applies. */
export function filterStaleRsvps(
  rsvps: MeetingRsvp[],
  occurrenceId: string | null | undefined,
  resets: MeetingResponseReset[] | null | undefined
): MeetingRsvp[] {
  if (!resets || resets.length === 0 || !occurrenceId) return rsvps;
  return rsvps.filter((rsvp) => !isRsvpStale(rsvp, occurrenceId, resets));
}

/**
 * The answer a schedule change has made stale for `occurrenceId`: the newest of the user's answers that would apply to
 * that date but for a covering reset. Lets the UI say "needs reconfirmation, previously X". Returns `null` when no
 * answer is stale, or when there is no occurrence to judge against.
 */
export function selectPreviousRsvp(
  occurrenceId: string | null | undefined,
  userRsvps: MeetingRsvp[],
  resets: MeetingResponseReset[] | null | undefined
): MeetingRsvp | null {
  if (!resets || resets.length === 0 || !occurrenceId) return null;
  return selectApplicableRsvp(
    occurrenceId,
    userRsvps.filter((rsvp) => isRsvpStale(rsvp, occurrenceId, resets))
  );
}

/**
 * Pick the single RSVP that applies to a given occurrence for one user.
 *
 * Shared between the frontend counts calculator (`calculateRsvpCounts` → per-user
 * grouping) and the BFF single-user lookup (`getMeetingRsvpForCurrentUser`). Both
 * paths were previously doing their own string-equality on `occurrence_id` and
 * both were silently wrong for the same unit-mismatch reason — consolidating
 * here keeps them from drifting apart again.
 *
 * Algorithm: walk the user's RSVPs newest-first (by `modified_at` → `updated_at`
 * → `created_at`) and return the first one that is applicable to `occurrenceId`.
 * Applicability by scope:
 * - `all`: always applicable (series-wide).
 * - `single`: applicable iff `rsvp.occurrence_id` matches (unit-normalised).
 * - `this_and_following`: applicable iff the anchor occurrence (encoded in
 *   `rsvp.occurrence_id`) is at or before `occurrenceId`'s start.
 *
 * This is a "newest applicable wins" resolver, **not** a strict scope hierarchy —
 * a newer `all` will beat an older matching `single`, and a newer `single`
 * beats an older `this_and_following` on that specific occurrence. That mirrors
 * how Google Calendar / Zoom themselves resolve overlapping responses: the most
 * recent action the user took is the one that stands.
 *
 * @param occurrenceId Occurrence id in either seconds or milliseconds; nullish
 *   means the caller has no per-occurrence context (non-recurring meeting or
 *   aggregate view) — most recent RSVP wins.
 * @param userRsvps All RSVPs from a single user for this meeting.
 * @param resets The meeting's `response_resets`; answers a reset has made stale for `occurrenceId` are ignored.
 */
export function selectApplicableRsvp(
  occurrenceId: string | null | undefined,
  allUserRsvps: MeetingRsvp[],
  resets?: MeetingResponseReset[] | null
): MeetingRsvp | null {
  const userRsvps = filterStaleRsvps(allUserRsvps, occurrenceId, resets);
  if (userRsvps.length === 0) return null;

  const sortedRsvps = [...userRsvps].sort((a, b) => getRsvpTimestampMs(b) - getRsvpTimestampMs(a));

  if (!occurrenceId) {
    return sortedRsvps[0] || null;
  }

  const occurrenceMs = occurrenceIdToMs(occurrenceId);

  for (const rsvp of sortedRsvps) {
    if (rsvp.scope === 'all') {
      return rsvp;
    }

    if (rsvp.scope === 'single') {
      if (isSameOccurrenceId(getRsvpOccurrenceId(rsvp), occurrenceId)) {
        return rsvp;
      }
      continue;
    }

    if (rsvp.scope === 'this_and_following') {
      // The anchor is the specific occurrence at which the T&F starts applying,
      // encoded in `rsvp.occurrence_id` (falling back to the composite suffix
      // when the direct field is empty — see `getRsvpOccurrenceId`).
      // Comparing against `rsvp.created_at` (the previous behaviour) drifts
      // whenever the row was written before or after the anchor date — e.g.
      // a retroactive T&F or a delayed sync. The anchor itself is the correct
      // semantic gate.
      const anchorMs = occurrenceIdToMs(getRsvpOccurrenceId(rsvp));
      if (anchorMs === null || occurrenceMs === null) continue;
      if (anchorMs <= occurrenceMs) {
        return rsvp;
      }
      continue;
    }
  }

  return null;
}

/**
 * True when `newer` was written strictly after `older` and covers every date `older` answers,
 * so newest-applicable selection ({@link selectApplicableRsvp}) can never pick `older` again.
 * Coverage includes a rewrite of the same row or an `all` answer. On the same registration,
 * a `single` answer covers only that date; a `this_and_following` answer covers a single date
 * or following range anchored at or after its normalized anchor. Partial overlaps and scoped
 * answers from other registrations are not treated as superseding.
 */
export function isRsvpSupersededBy(older: MeetingRsvp, newer: MeetingRsvp): boolean {
  if (!(getRsvpTimestampMs(newer) > getRsvpTimestampMs(older))) return false;
  if (newer.id === older.id || newer.scope === 'all') return true;
  if (older.registrant_id !== newer.registrant_id) return false;
  if (newer.scope === 'single') {
    return older.scope === 'single' && isSameOccurrenceId(getRsvpOccurrenceId(newer), getRsvpOccurrenceId(older));
  }
  if (newer.scope !== 'this_and_following' || older.scope === 'all') return false;
  const newerAnchorMs = occurrenceIdToMs(getRsvpOccurrenceId(newer));
  const olderAnchorMs = occurrenceIdToMs(getRsvpOccurrenceId(older));
  return newerAnchorMs !== null && olderAnchorMs !== null && newerAnchorMs <= olderAnchorMs;
}

/**
 * Add a newly confirmed RSVP to one viewer's retained answers for a meeting, newest first.
 *
 * A viewer can hold several live registrations for one meeting, so answers saved through
 * another registration stay retained: an older all-dates answer keeps covering the dates a
 * newer single-date answer does not. An answer whose stored timestamp is not later than every
 * retained answer is stamped just after the newest one, so {@link selectApplicableRsvp} keeps
 * confirmation order against those answers wherever they resurface (the card's `my_rsvp`, the
 * roster index). A new `all` answer covers every date, so after stamping it supersedes every
 * retained answer. Ended registrations are filtered by callers, not here.
 *
 * @param retained Previously confirmed answers for the same viewer and meeting.
 * @param rsvp The newly confirmed answer; read the stored copy from the head of the result.
 */
export function retainConfirmedRsvp(retained: MeetingRsvp[], rsvp: MeetingRsvp): MeetingRsvp[] {
  const others = retained.filter((saved) => saved.id !== rsvp.id);
  // Include the copy being replaced: an update acknowledgement can reuse its id without a newer timestamp.
  const newestMs = retained.reduce((newest, saved) => {
    const savedMs = getRsvpTimestampMs(saved);
    return Number.isFinite(savedMs) && savedMs > newest ? savedMs : newest;
  }, -Infinity);
  const confirmed = newestMs === -Infinity || getRsvpTimestampMs(rsvp) > newestMs ? rsvp : { ...rsvp, modified_at: new Date(newestMs + 1).toISOString() };
  return confirmed.scope === 'all' ? [confirmed] : [confirmed, ...others];
}

/**
 * Calculate RSVP counts for a specific occurrence.
 *
 * Groups RSVPs by registrant, resolves each user's applicable RSVP for the
 * occurrence via {@link selectApplicableRsvp} (scope-aware, unit-normalised),
 * and tallies the resulting `response_type` values.
 *
 * @param occurrence - The meeting occurrence to calculate for (or null for non-recurring meetings)
 * @param allRsvps - All RSVPs for the meeting
 * @param resets - The meeting's `response_resets`; answers made stale for the occurrence are not counted
 * @returns Object with accepted, declined, maybe, and total counts
 */
export function calculateRsvpCounts(occurrence: MeetingOccurrence | null, allRsvps: MeetingRsvp[], resets?: MeetingResponseReset[] | null): RsvpCounts {
  if (allRsvps.length === 0) {
    return { accepted: 0, declined: 0, maybe: 0, total: 0 };
  }

  const rsvpsByRegistrant = new Map<string, MeetingRsvp[]>();

  for (const rsvp of allRsvps) {
    const key = rsvp.registrant_id;
    if (!rsvpsByRegistrant.has(key)) {
      rsvpsByRegistrant.set(key, []);
    }
    rsvpsByRegistrant.get(key)!.push(rsvp);
  }

  const applicableRsvps: MeetingRsvp[] = [];

  for (const userRsvps of rsvpsByRegistrant.values()) {
    const applicableRsvp = selectApplicableRsvp(occurrence?.occurrence_id, userRsvps, resets);
    if (applicableRsvp) {
      applicableRsvps.push(applicableRsvp);
    }
  }

  const counts: RsvpCounts = {
    accepted: 0,
    declined: 0,
    maybe: 0,
    total: applicableRsvps.length,
  };

  for (const rsvp of applicableRsvps) {
    if (rsvp.response_type === 'accepted') {
      counts.accepted++;
    } else if (rsvp.response_type === 'declined') {
      counts.declined++;
    } else if (rsvp.response_type === 'maybe') {
      counts.maybe++;
    }
  }

  return counts;
}

export type RegistrantAttendanceStatus = 'accepted' | 'declined' | 'maybe' | 'pending';

/**
 * Combined attendance status for a single registrant, mirroring the meeting-card
 * / guest-drawer chip logic and the meetings-dashboard RSVP filter:
 *
 * - An explicit RSVP `response_type` (accepted / declined / maybe) is authoritative.
 * - When there is no RSVP response — either the registrant has no RSVP at all,
 *   or none of their RSVPs are applicable to the target occurrence — fall back
 *   to `invite_accepted` (the series-level Google Calendar / Zoom invite state)
 *   unless `options.inviteResponsesEnabled` is `false` (pre-feature meetings
 *   never collected LFX RSVPs; GH-1951).
 * - Otherwise pending.
 *
 * The caller is responsible for pre-resolving the passed-in `rsvp` (typically
 * via {@link selectApplicableRsvp} against the target occurrence) — this helper
 * doesn't know about scopes.
 */
export function getRegistrantAttendanceStatus(
  registrant: {
    rsvp?: { response_type?: string | null } | null;
    invite_accepted?: boolean | null;
    previous_rsvp?: { response_type?: string | null } | null;
  },
  options?: { inviteResponsesEnabled?: boolean }
): RegistrantAttendanceStatus {
  const rsvpResponse = registrant.rsvp?.response_type;
  if (rsvpResponse === 'accepted' || rsvpResponse === 'declined' || rsvpResponse === 'maybe') {
    return rsvpResponse;
  }
  // Pre-feature meetings never collected LFX RSVPs; calendar invite state is not an RSVP (GH-1951).
  if (options?.inviteResponsesEnabled === false) {
    return 'pending';
  }
  // A schedule change made the answer stale, and the calendar answer it came with is just as old: the guest has to
  // confirm again, so neither counts until they do.
  if (getPreviousRsvpHint(registrant.previous_rsvp)) return 'pending';
  if (registrant.invite_accepted === true) return 'accepted';
  if (registrant.invite_accepted === false) return 'declined';
  return 'pending';
}

/**
 * "previously Accepted" style hint for an answer that a schedule change made
 * stale, or '' when there is no usable previous answer.
 */
export function getPreviousRsvpHint(previous?: { response_type?: string | null } | null): string {
  const labels: Record<string, string> = { accepted: 'Accepted', declined: 'Declined', maybe: 'Maybe' };
  const label = labels[previous?.response_type ?? ''];
  return label ? `previously ${label}` : '';
}

/**
 * Text label for the status returned by {@link getRegistrantAttendanceStatus}.
 * The status collapses an RSVP decline and an invite decline into `declined`;
 * the label separates them: a `declined` status with no RSVP response and
 * `invite_accepted === false` is an invite decline.
 */
export function getRegistrantStatusLabel(
  registrant: {
    rsvp?: { response_type?: string | null } | null;
    invite_accepted?: boolean | null;
    previous_rsvp?: { response_type?: string | null } | null;
  },
  options?: { inviteResponsesEnabled?: boolean }
): RegistrantStatusLabel {
  const status = getRegistrantAttendanceStatus(registrant, options);
  if (status === 'pending' && options?.inviteResponsesEnabled !== false && getPreviousRsvpHint(registrant.previous_rsvp)) {
    return 'Needs reconfirmation';
  }
  const rsvpResponse = registrant.rsvp?.response_type;
  const hasRsvpResponse = rsvpResponse === 'accepted' || rsvpResponse === 'declined' || rsvpResponse === 'maybe';
  const labels: Record<Exclude<RegistrantAttendanceStatus, 'declined'>, RegistrantStatusLabel> = {
    accepted: 'Accepted',
    maybe: 'Maybe',
    pending: 'Pending',
  };
  if (status !== 'declined') {
    return labels[status];
  }
  return !hasRsvpResponse && registrant.invite_accepted === false ? 'Invite declined' : 'Declined';
}

/**
 * Tally attendance across a list of registrants using the same combined
 * semantics as {@link getRegistrantAttendanceStatus} (RSVP + `invite_accepted`
 * fallback). Use this instead of {@link calculateRsvpCounts} when the caller
 * has registrants in hand — otherwise a registrant with no applicable RSVP
 * but `invite_accepted === false` is invisible to the count even though their
 * chip renders as "declined" (LFXV2-2864).
 *
 * The caller must pre-resolve each registrant's `.rsvp` to the one applicable
 * to the target occurrence — the BFF's occurrence-aware
 * `getMeetingRegistrants(uid, includeRsvp, occurrenceId)` does that server-side.
 *
 * `total` counts every registrant (accepted + declined + maybe + pending), so
 * the denominator matches the meeting's invited count.
 */
export function countRegistrantAttendance(
  registrants: ReadonlyArray<{ rsvp?: { response_type?: string | null } | null; invite_accepted?: boolean | null }>,
  options?: { inviteResponsesEnabled?: boolean }
): RsvpCounts {
  const counts: RsvpCounts = { accepted: 0, declined: 0, maybe: 0, total: registrants.length };
  for (const r of registrants) {
    const status = getRegistrantAttendanceStatus(r, options);
    if (status === 'accepted') counts.accepted++;
    else if (status === 'declined') counts.declined++;
    else if (status === 'maybe') counts.maybe++;
  }
  return counts;
}

/**
 * Map an ITX meeting response result to the MeetingRsvp shape used throughout the UI
 *
 * @param result - The raw response from the ITX endpoint
 * @returns A MeetingRsvp object compatible with the rest of the application
 */
export function mapITXResponseToMeetingRsvp(result: ITXMeetingResponseResult): MeetingRsvp {
  return {
    id: result.id,
    meeting_id: result.meeting_id,
    registrant_id: result.registrant_id,
    username: result.username,
    email: result.email,
    response_type: result.response,
    scope: result.scope,
    occurrence_id: result.occurrence_id,
    created_at: result.created_at,
    updated_at: result.updated_at,
    ics_sequence: result.ics_sequence,
  };
}

/** Preview order: people coming first, then undecided, then no reply, then declined. */
const ATTENDEE_PREVIEW_STATUS_ORDER: Record<RegistrantAttendanceStatus, number> = { accepted: 0, maybe: 1, pending: 2, declined: 3 };

/**
 * Orders registrants for a meeting card's attendee preview and maps them to display-only faces.
 * @description Uses the same combined RSVP / `invite_accepted` status as the guest drawer chips
 * ({@link getRegistrantAttendanceStatus}), so the first faces shown are the people attending.
 * The sort is stable, so ties keep the caller's (host-then-name) order.
 */
export function buildAttendeePreviewFromRegistrants(
  registrants: ReadonlyArray<Pick<MeetingRegistrant, 'uid' | 'email' | 'first_name' | 'last_name' | 'avatar_url' | 'rsvp' | 'invite_accepted'>>,
  options?: { inviteResponsesEnabled?: boolean }
): MeetingAttendeePreviewPerson[] {
  return registrants
    .map((registrant) => ({ registrant, rank: ATTENDEE_PREVIEW_STATUS_ORDER[getRegistrantAttendanceStatus(registrant, options)] }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ registrant }) => ({
      key: registrant.uid || registrant.email,
      name: `${registrant.first_name ?? ''} ${registrant.last_name ?? ''}`.trim() || registrant.email,
      avatarUrl: registrant.avatar_url ?? null,
    }));
}

/**
 * RSVP-only fallback for surfaces that have responses but no registrant roster (the project and
 * foundation lens cards, whose counts come from the meeting record). Same ordering as
 * {@link buildAttendeePreviewFromRegistrants}; RSVP rows carry no profile picture.
 *
 * A recurring series returns several rows per registrant (`all`, `single`, `this_and_following`),
 * so rows are grouped by registrant and each person shows once, with the response that applies to
 * `occurrenceId` — the same resolution {@link calculateRsvpCounts} uses for the counts beside it.
 */
export function buildAttendeePreviewFromRsvps(rsvps: ReadonlyArray<MeetingRsvp>, occurrenceId?: string | null): MeetingAttendeePreviewPerson[] {
  const rsvpsByRegistrant = new Map<string, MeetingRsvp[]>();
  for (const rsvp of rsvps) {
    const key = rsvp.registrant_id || rsvp.email;
    if (!rsvpsByRegistrant.has(key)) {
      rsvpsByRegistrant.set(key, []);
    }
    rsvpsByRegistrant.get(key)!.push(rsvp);
  }

  return [...rsvpsByRegistrant.entries()]
    .map(([key, rows]) => ({ key, rsvp: selectApplicableRsvp(occurrenceId, rows) }))
    .filter((entry): entry is { key: string; rsvp: MeetingRsvp } => entry.rsvp !== null)
    .sort((a, b) => ATTENDEE_PREVIEW_STATUS_ORDER[a.rsvp.response_type] - ATTENDEE_PREVIEW_STATUS_ORDER[b.rsvp.response_type])
    .map(({ key, rsvp }) => ({ key, name: rsvp.name?.trim() || rsvp.email, avatarUrl: null }));
}
