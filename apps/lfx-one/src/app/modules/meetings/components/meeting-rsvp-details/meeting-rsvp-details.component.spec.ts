// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Meeting, MeetingRegistrant, MeetingRsvp, PastMeeting } from '@lfx-one/shared/interfaces';
import { MeetingService } from '@services/meeting.service';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { attachRsvpsToRegistrants } from '../../../../../server/helpers/meeting-rsvp.helper';
import { MeetingRsvpDetailsComponent } from './meeting-rsvp-details.component';

// Regression coverage for GH-1731: the parent join page already fetches the registrant roster via
// getMyMeetingRegistrants(); this component must reuse it (via initialRegistrants) rather than
// re-fetching, and must not double-count the parent's optimistic pad on top of the supplied roster.
describe('MeetingRsvpDetailsComponent', () => {
  const MEETING_ID = 'meeting-1';

  let getMeetingRegistrants: ReturnType<typeof vi.fn>;
  let getMeetingRsvps: ReturnType<typeof vi.fn>;
  let getPastMeetingParticipants: ReturnType<typeof vi.fn>;

  const buildMeeting = (overrides: Partial<Meeting> = {}) =>
    ({
      id: MEETING_ID,
      uid: MEETING_ID,
      individual_registrants_count: undefined,
      committee_members_count: undefined,
      registrant_count: undefined,
      ...overrides,
    }) as unknown as Meeting;

  let registrantUidCounter = 0;

  const buildRegistrant = (overrides: Partial<MeetingRegistrant> = {}) =>
    ({
      uid: `reg-${++registrantUidCounter}`,
      meeting_id: MEETING_ID,
      email: 'attendee@example.com',
      first_name: 'Test',
      last_name: 'Attendee',
      type: 'direct',
      ...overrides,
    }) as unknown as MeetingRegistrant;

  // No whenStable() here: the required `meeting` input must be set (see each test's setInput
  // call, made synchronously right after this returns) before the constructor's toObservable(this.meeting)
  // effect first flushes — otherwise it reads the required signal with no value, throws NG0950, and
  // permanently kills that observable before setInput ever lands.
  const createComponent = () => TestBed.createComponent(MeetingRsvpDetailsComponent);

  beforeEach(() => {
    registrantUidCounter = 0;
    getMeetingRegistrants = vi.fn().mockReturnValue(of([]));
    getMeetingRsvps = vi.fn().mockReturnValue(of([]));
    getPastMeetingParticipants = vi.fn().mockReturnValue(of([]));

    TestBed.configureTestingModule({
      providers: [
        {
          provide: MeetingService,
          useValue: { getMeetingRegistrants, getMeetingRsvps, getPastMeetingParticipants },
        },
      ],
    });
  });

  it('never fetches registrants or RSVPs when the parent supplies the roster', async () => {
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput('initialRegistrants', [buildRegistrant(), buildRegistrant()]);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(getMeetingRegistrants).not.toHaveBeenCalled();
    expect(getMeetingRsvps).not.toHaveBeenCalled();
  });

  it('adds the optimistic pad on top of the supplied roster length without double-counting', async () => {
    const registrants = Array.from({ length: 10 }, () => buildRegistrant());
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput('initialRegistrants', registrants);
    fixture.componentRef.setInput('additionalRegistrantsCount', 1);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(11);
  });

  it('reads count 11 with no flicker to 12 as the roster grows and the pad drops', async () => {
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput(
      'initialRegistrants',
      Array.from({ length: 10 }, () => buildRegistrant())
    );
    fixture.componentRef.setInput('additionalRegistrantsCount', 1);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(11);

    fixture.componentRef.setInput(
      'initialRegistrants',
      Array.from({ length: 11 }, () => buildRegistrant())
    );
    fixture.componentRef.setInput('additionalRegistrantsCount', 0);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(11);
  });

  it.each([
    { uid: '', supplied: true },
    { uid: '', supplied: false },
    { uid: 'optimistic-rejoin', supplied: true },
    { uid: 'optimistic-rejoin', supplied: false },
  ])('does not acknowledge a re-invitation against a known deleted row: %j', async ({ uid, supplied }) => {
    const old = buildRegistrant({ uid: 'deleted-self', email: 'self@example.com' });
    const rejoined = { ...old, uid };
    const indexed = { ...old, uid: 'new-self' };
    const roster$ = new BehaviorSubject<MeetingRegistrant[]>([old]);
    getMeetingRegistrants.mockReturnValue(roster$);
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    if (supplied) fixture.componentRef.setInput('initialRegistrants', [old]);
    await fixture.whenStable();

    fixture.componentRef.setInput('confirmedRemovedRegistrantIds', ['deleted-self']);
    fixture.componentRef.setInput('confirmedRegistrants', [rejoined]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([rejoined]);

    if (supplied) fixture.componentRef.setInput('initialRegistrants', [old, indexed]);
    else roster$.next([old, indexed]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([indexed]);
    if (supplied) fixture.componentRef.setInput('initialRegistrants', [old]);
    else roster$.next([old]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([]);
    roster$.complete();
  });

  it.each(['', 'optimistic-self'])('retires a fallback confirmation after its indexed row appears then disappears: %j', async (uid) => {
    const fallback = buildRegistrant({ uid, email: 'self@example.com' });
    const indexed = { ...fallback, uid: 'indexed-self', email: ' SELF@example.com ' };
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput('initialRegistrants', []);
    fixture.componentRef.setInput('confirmedRegistrants', [fallback]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([fallback]);
    fixture.componentRef.setInput('initialRegistrants', [indexed]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([indexed]);
    fixture.componentRef.setInput('initialRegistrants', []);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([]);
    const reinvited = { ...fallback };
    fixture.componentRef.setInput('confirmedRegistrants', [reinvited]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([reinvited]);
  });

  it('does not retire a fallback for another invitation scope with the same email', async () => {
    const allDates = buildRegistrant({ uid: '', email: 'self@example.com', occurrence_id: null });
    const singleDate = { ...allDates, occurrence_id: '4071031200' };
    const indexed = { ...allDates, uid: 'indexed-self' };
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput('initialRegistrants', [indexed]);
    fixture.componentRef.setInput('confirmedRegistrants', [allDates, singleDate]);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual(expect.arrayContaining([indexed, singleDate]));
    fixture.componentRef.setInput('initialRegistrants', []);
    await fixture.whenStable();
    expect(fixture.componentInstance.registrants()).toEqual([singleDate]);
  });

  it('reconciles an unindexed self-add and its removal without doubling fallback totals', async () => {
    const other = buildRegistrant({ uid: 'other', email: 'other@example.com' });
    const saved = buildRegistrant({ uid: 'saved-self', email: 'self@example.com' });
    const roster$ = new BehaviorSubject<MeetingRegistrant[]>([other]);
    getMeetingRegistrants.mockReturnValue(roster$);
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting({ is_invite_responses_enabled: true }));
    fixture.componentRef.setInput('confirmedRegistrants', [saved]);
    fixture.componentRef.setInput('confirmedCountAdjustment', 1);
    await fixture.whenStable();
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
    expect(fixture.componentInstance.previewPeople().map((person) => person.key)).toContain('saved-self');
    expect(fixture.componentInstance.acceptedCount()).toBe(0);

    roster$.next([other, saved]);
    await fixture.whenStable();
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
    expect(fixture.componentInstance.registrants().filter((row) => row.uid === saved.uid)).toHaveLength(1);
    fixture.componentRef.setInput('confirmedRegistrants', []);
    fixture.componentRef.setInput('confirmedRemovedRegistrantIds', ['saved-self']);
    fixture.componentRef.setInput('confirmedCountAdjustment', 0);
    await fixture.whenStable();
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(1);
    expect(fixture.componentInstance.previewPeople().map((person) => person.key)).not.toContain('saved-self');
    roster$.complete();
  });

  it.each(['roster', 'rsvps'] as const)('removes stale self responses and previews without hiding other guests from %s data', async (source) => {
    const selfRsvp = {
      id: 'self-answer',
      meeting_id: MEETING_ID,
      registrant_id: 'saved-self',
      email: 'self@example.com',
      username: 'synthetic-self',
      first_name: 'Self',
      last_name: 'Guest',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-11-19T10:00:00Z',
    } as MeetingRsvp;
    const otherRsvp = { ...selfRsvp, id: 'other-answer', registrant_id: 'other', email: 'other@example.com', response_type: 'maybe' } as MeetingRsvp;
    const saved = buildRegistrant({ uid: 'saved-self', email: 'self@example.com', rsvp: selfRsvp });
    const other = buildRegistrant({ uid: 'other', email: 'other@example.com', rsvp: otherRsvp });
    getMeetingRegistrants.mockReturnValue(of([saved, other]));
    getMeetingRsvps.mockReturnValue(of([selfRsvp, otherRsvp]));
    const fixture = createComponent();
    fixture.componentRef.setInput(
      'meeting',
      buildMeeting({ is_invite_responses_enabled: true, ...(source === 'rsvps' ? { individual_registrants_count: 2 } : {}) })
    );
    fixture.componentRef.setInput('confirmedRemovedRegistrantIds', ['saved-self']);
    fixture.componentRef.setInput('confirmedCountAdjustment', -1);
    fixture.componentRef.setInput('confirmedRsvps', [selfRsvp]);
    const pending = buildRegistrant({ uid: 'pending', email: 'pending@example.com', rsvp: null });
    fixture.componentRef.setInput('confirmedRegistrants', [pending]);
    await fixture.whenStable();
    expect(fixture.componentInstance.acceptedCount()).toBe(0);
    expect(fixture.componentInstance.maybeCount()).toBe(1);
    expect(fixture.componentInstance.previewPeople().map((person) => person.key)).toEqual(expect.arrayContaining(['other', 'pending']));
    expect(fixture.componentInstance.previewPeople().map((person) => person.key)).not.toContain('saved-self');
  });

  it('uses the live drawer roster without adding its already-included numeric adjustment', async () => {
    const roster = [buildRegistrant(), buildRegistrant()];
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting({ individual_registrants_count: 3 }));
    fixture.componentRef.setInput('initialRegistrants', roster);
    fixture.componentRef.setInput('confirmedCountAdjustment', -1);
    await fixture.whenStable();
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
  });

  it('derives response counts from the supplied registrants', async () => {
    const currentUserEmail = 'me@example.com';
    const registrants = [
      buildRegistrant({ email: currentUserEmail, rsvp: { response_type: 'accepted', email: currentUserEmail } as never }),
      buildRegistrant({ rsvp: { response_type: 'declined', email: 'other@example.com' } as never }),
    ];

    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput('initialRegistrants', registrants);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.acceptedCount()).toBe(1);
    expect(fixture.componentInstance.declinedCount()).toBe(1);
  });

  it.each([
    { label: 'a populated', roster: () => [buildRegistrant({ rsvp: { response_type: 'maybe', email: 'other@example.com' } as never })] },
    { label: 'an empty', roster: () => [] },
  ])('counts and previews a confirmed guest whose registration is missing from $label supplied roster', async ({ roster }) => {
    const confirmed = {
      id: 'synthetic-confirmed',
      meeting_id: MEETING_ID,
      registrant_id: 'synthetic-unindexed-registration',
      username: 'synthetic-viewer',
      name: 'Synthetic Viewer',
      email: 'viewer@example.com',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-10-12T10:00:00Z',
    } as MeetingRsvp;
    const registrants = roster();

    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting({ is_invite_responses_enabled: true }));
    fixture.componentRef.setInput('initialRegistrants', registrants);
    fixture.componentRef.setInput('confirmedRsvps', [confirmed]);
    await TestBed.inject(ApplicationRef).whenStable();

    const component = fixture.componentInstance;
    expect(component.acceptedCount()).toBe(1);
    expect(component.rsvpCounts().total).toBe(registrants.length + 1);
    expect(component.meetingRegistrantCount()).toBe(registrants.length + 1);
    expect(component.previewPeople().map((person) => person.name)).toContain('Synthetic Viewer');
  });

  it('does not add rows for confirmed answers when no roster exists and RSVP rows drive the counts', async () => {
    const confirmed = {
      id: 'synthetic-confirmed',
      meeting_id: MEETING_ID,
      registrant_id: 'synthetic-unindexed-registration',
      email: 'viewer@example.com',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-10-12T10:00:00Z',
    } as MeetingRsvp;
    const other = { ...confirmed, id: 'synthetic-other', registrant_id: 'synthetic-other', email: 'other@example.com', response_type: 'maybe' } as MeetingRsvp;
    getMeetingRsvps.mockReturnValue(of([other]));

    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting({ is_invite_responses_enabled: true, individual_registrants_count: 2 }));
    fixture.componentRef.setInput('confirmedRsvps', [confirmed]);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.registrants()).toEqual([]);
    expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 1, declined: 0, maybe: 1, total: 2 });
  });

  it('drives loading() from initialRegistrantsLoading with no HTTP call', async () => {
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    fixture.componentRef.setInput('initialRegistrants', []);
    fixture.componentRef.setInput('initialRegistrantsLoading', true);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.loading()).toBe(true);

    fixture.componentRef.setInput('initialRegistrantsLoading', false);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(fixture.componentInstance.loading()).toBe(false);
    expect(getMeetingRegistrants).not.toHaveBeenCalled();
  });

  describe('guest list on demand (#6978)', () => {
    const inviteeCount = (fixture: ReturnType<typeof createComponent>) =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="rsvp-details-invitee-count"]')?.textContent?.trim() ?? null;

    it('shows only the invited count, padded, with no fetch while the guest list is not loaded', async () => {
      const fixture = createComponent();
      fixture.componentRef.setInput('meeting', buildMeeting({ registrant_count: 4 }));
      fixture.componentRef.setInput('breakdownDeferred', true);
      fixture.componentRef.setInput('deferredRegistrantCount', 4);
      fixture.componentRef.setInput('additionalRegistrantsCount', 1);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect(inviteeCount(fixture)).toBe('5 invited');
      expect(fixture.componentInstance.loading()).toBe(false);
      expect(getMeetingRegistrants).not.toHaveBeenCalled();
      expect(getMeetingRsvps).not.toHaveBeenCalled();
    });

    it('reads "Invited" when the page has no count', async () => {
      const fixture = createComponent();
      fixture.componentRef.setInput('meeting', buildMeeting());
      fixture.componentRef.setInput('breakdownDeferred', true);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect(inviteeCount(fixture)).toBe('Invited');
      expect(getMeetingRegistrants).not.toHaveBeenCalled();
    });

    it('switches to the breakdown from the supplied roster once it loads, still without a fetch', async () => {
      const fixture = createComponent();
      // Responses on, so the loaded card shows the Yes/Maybe/No breakdown rather than the
      // pre-RSVP-tracking "N invited" line that shares the invitee-count test id.
      fixture.componentRef.setInput('meeting', buildMeeting({ registrant_count: 2, is_invite_responses_enabled: true }));
      fixture.componentRef.setInput('breakdownDeferred', true);
      fixture.componentRef.setInput('deferredRegistrantCount', 2);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();
      expect(inviteeCount(fixture)).toBe('2 invited');

      fixture.componentRef.setInput('initialRegistrants', [buildRegistrant(), buildRegistrant()]);
      fixture.componentRef.setInput('breakdownDeferred', false);
      await TestBed.inject(ApplicationRef).whenStable();
      fixture.detectChanges();

      expect(fixture.componentInstance.deferred()).toBe(false);
      expect(inviteeCount(fixture)).toBeNull();
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
      expect(getMeetingRegistrants).not.toHaveBeenCalled();
    });
  });

  it('falls back to its own registrant fetch when initialRegistrants is left null', async () => {
    const registrants = [buildRegistrant(), buildRegistrant(), buildRegistrant()];
    getMeetingRegistrants.mockReturnValue(of(registrants));

    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting());
    await TestBed.inject(ApplicationRef).whenStable();

    expect(getMeetingRegistrants).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(3);
  });

  it.each(['single', 'this_and_following'] as const)(
    'keeps older all counts and preview from the real BFF selection without a confirmed %s overlay',
    async (scope) => {
      const all = { id: 'all', registrant_id: 'all-guest', response_type: 'accepted', scope: 'all', modified_at: '2026-01-01T00:00:00Z' } as MeetingRsvp;
      const scoped = {
        ...all,
        id: 'scoped',
        scope,
        response_type: 'declined',
        occurrence_id: '4071031200000',
        modified_at: '2026-02-01T00:00:00Z',
      } as MeetingRsvp;
      const scopedOnly = { ...scoped, registrant_id: 'scoped-guest' };
      const roster = [buildRegistrant({ uid: 'scoped-guest' }), buildRegistrant({ uid: 'all-guest' })];
      getMeetingRegistrants.mockImplementation((_id, _includeRsvp, occurrenceId, _partial, _committee, _enrich, allDatesOnly) =>
        of(attachRsvpsToRegistrants(roster, [all, scoped, scopedOnly], occurrenceId, allDatesOnly))
      );
      const fixture = createComponent();
      fixture.componentRef.setInput(
        'meeting',
        buildMeeting({ is_invite_responses_enabled: true, recurrence: { type: 2, repeat_interval: 1 }, occurrences: [] })
      );
      await fixture.whenStable();

      expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 1, declined: 0, maybe: 0, total: 2 });
      expect(fixture.componentInstance.previewPeople().map((person) => person.key)).toEqual(['all-guest', 'scoped-guest']);
      expect(getMeetingRegistrants).toHaveBeenCalledWith(MEETING_ID, true, undefined, true, undefined, false, true);
    }
  );

  it('still uses past participants for a past meeting even when initialRegistrants is supplied', async () => {
    getPastMeetingParticipants.mockReturnValue(of([{ is_attended: true }, { is_attended: false }]));

    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', { id: MEETING_ID, uid: MEETING_ID } as unknown as PastMeeting);
    fixture.componentRef.setInput('pastMeeting', true);
    fixture.componentRef.setInput('initialRegistrants', [buildRegistrant(), buildRegistrant()]);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(getPastMeetingParticipants).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
    expect(fixture.componentInstance.attendedCount()).toBe(1);
  });

  it('reads a past meeting’s own counts without loading its participants (#6978)', async () => {
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', { id: MEETING_ID, uid: MEETING_ID, participant_count: 12, attended_count: 9 } as unknown as PastMeeting);
    fixture.componentRef.setInput('pastMeeting', true);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(fixture.componentInstance.meetingRegistrantCount()).toBe(12);
    expect(fixture.componentInstance.attendedCount()).toBe(9);
  });

  it('renders the attendee preview only when asked, attending people first, and forwards View all', async () => {
    const registrants = [
      buildRegistrant({ uid: 'declined', rsvp: { response_type: 'declined' } as never }),
      buildRegistrant({ uid: 'accepted', rsvp: { response_type: 'accepted' } as never }),
    ];
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', buildMeeting({ is_invite_responses_enabled: true }));
    fixture.componentRef.setInput('initialRegistrants', registrants);
    await TestBed.inject(ApplicationRef).whenStable();

    const preview = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="attendee-preview"]');
    expect(preview()).toBeNull();

    fixture.componentRef.setInput('showAttendeePreview', true);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(preview()).not.toBeNull();
    expect(fixture.componentInstance.previewPeople().map((p) => p.key)).toEqual(['accepted', 'declined']);

    let viewAll = 0;
    fixture.componentInstance.viewAllClicked.subscribe(() => viewAll++);
    (fixture.nativeElement.querySelector('[data-testid="attendee-preview-view-all"]') as HTMLButtonElement).click();
    expect(viewAll).toBe(1);
  });

  it('reconciles confirmed responses by date without losing other guests or newer roster data', async () => {
    const firstDate = { occurrence_id: '4071031200', start_time: '2099-01-02T10:00:00Z', duration: 30 };
    const secondDate = { occurrence_id: '4071636000', start_time: '2099-01-09T10:00:00Z', duration: 30 };
    const accepted: MeetingRsvp = {
      id: 'synthetic-all',
      meeting_id: MEETING_ID,
      registrant_id: 'synthetic-viewer',
      username: 'synthetic-viewer',
      email: 'viewer@example.com',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-10-10T10:00:00Z',
    };
    const declined: MeetingRsvp = {
      ...accepted,
      id: 'synthetic-single',
      response_type: 'declined',
      scope: 'single',
      occurrence_id: firstDate.occurrence_id,
      modified_at: '2026-10-10T11:00:00Z',
    };
    const other: MeetingRsvp = { ...accepted, id: 'synthetic-other', registrant_id: 'synthetic-other', email: 'other@example.com', response_type: 'maybe' };
    getMeetingRegistrants.mockReturnValue(
      of([
        buildRegistrant({ uid: accepted.registrant_id, email: accepted.email, rsvp: accepted }),
        buildRegistrant({ uid: other.registrant_id, email: other.email, rsvp: other }),
      ])
    );
    const meeting = buildMeeting({
      is_invite_responses_enabled: true,
      recurrence: { type: 2, repeat_interval: 1 },
      occurrences: [firstDate, secondDate],
    });
    const fixture = createComponent();
    fixture.componentRef.setInput('meeting', meeting);
    fixture.componentRef.setInput('currentOccurrence', firstDate);
    await TestBed.inject(ApplicationRef).whenStable();
    fixture.componentRef.setInput('confirmedRsvps', [declined, accepted]);
    await fixture.whenStable();
    expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 0, declined: 1, maybe: 1, total: 2 });

    fixture.componentRef.setInput('currentOccurrence', secondDate);
    await fixture.whenStable();
    expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 1, declined: 0, maybe: 1, total: 2 });

    const newer = { ...accepted, response_type: 'declined' as const, modified_at: '2026-10-10T12:00:00Z' };
    getMeetingRegistrants.mockReturnValue(
      of([
        buildRegistrant({ uid: newer.registrant_id, email: newer.email, rsvp: newer }),
        buildRegistrant({ uid: other.registrant_id, email: other.email, rsvp: other }),
      ])
    );
    fixture.componentRef.setInput('meeting', { ...meeting });
    await fixture.whenStable();
    expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 0, declined: 1, maybe: 1, total: 2 });
  });

  it('refetches the roster when the displayed date changes so an older all-dates answer returns', async () => {
    const firstDate = { occurrence_id: '4071031200', start_time: '2099-01-02T10:00:00Z', duration: 30 };
    const secondDate = { occurrence_id: '4071636000', start_time: '2099-01-09T10:00:00Z', duration: 30 };
    const all = { id: 'all', registrant_id: 'guest', response_type: 'accepted', scope: 'all', modified_at: '2026-01-01T00:00:00Z' } as MeetingRsvp;
    const single = {
      ...all,
      id: 'single',
      scope: 'single',
      response_type: 'declined',
      occurrence_id: firstDate.occurrence_id,
      modified_at: '2026-02-01T00:00:00Z',
    };
    const roster = [buildRegistrant({ uid: 'guest' })];
    getMeetingRegistrants.mockImplementation((_id, _includeRsvp, occurrenceId, _partial, _committee, _enrich, allDatesOnly) =>
      of(attachRsvpsToRegistrants(roster, [all, single as MeetingRsvp], occurrenceId, allDatesOnly))
    );
    const fixture = createComponent();
    fixture.componentRef.setInput(
      'meeting',
      buildMeeting({ is_invite_responses_enabled: true, recurrence: { type: 2, repeat_interval: 1 }, occurrences: [firstDate, secondDate] })
    );
    fixture.componentRef.setInput('currentOccurrence', firstDate);
    await fixture.whenStable();
    expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 0, declined: 1, maybe: 0, total: 1 });

    fixture.componentRef.setInput('currentOccurrence', secondDate);
    await fixture.whenStable();

    expect(getMeetingRegistrants).toHaveBeenLastCalledWith(MEETING_ID, true, secondDate.occurrence_id, true, undefined, false, false);
    expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 1, declined: 0, maybe: 0, total: 1 });
  });

  describe('recurring meeting total (#7903)', () => {
    const FIRST = { occurrence_id: '4071031200', start_time: '2099-01-02T10:00:00Z', duration: 30 };
    const SECOND = { occurrence_id: '4071636000', start_time: '2099-01-09T10:00:00Z', duration: 30 };
    const recurring = (overrides: Partial<Meeting> = {}): Meeting =>
      buildMeeting({
        is_invite_responses_enabled: true,
        registrant_count: 10,
        recurrence: { type: 2, repeat_interval: 1 },
        occurrences: [FIRST, SECOND],
        ...overrides,
      });
    const guests = (count: number): MeetingRegistrant[] => Array.from({ length: count }, () => buildRegistrant());
    const mount = async (meeting: Meeting, inputs: Record<string, unknown> = {}) => {
      const fixture = createComponent();
      fixture.componentRef.setInput('meeting', meeting);
      fixture.componentRef.setInput('currentOccurrence', FIRST);
      for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
      await fixture.whenStable();
      return fixture;
    };
    const query = (fixture: ReturnType<typeof createComponent>, testId: string): Element | null =>
      (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

    it.each([
      ['with RSVPs', {}],
      ['without RSVPs', { is_invite_responses_enabled: false }],
      ['with split counts', { individual_registrants_count: 6, committee_members_count: 4 }],
    ])('counts the date’s guests, not the series, %s', async (_label, overrides) => {
      getMeetingRegistrants.mockReturnValue(of(guests(2)));
      const fixture = await mount(recurring(overrides), { additionalRegistrantsCount: 3, confirmedCountAdjustment: 2 });

      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
      // The fourth argument asks for the complete list, so a short one fails instead of reading as the total.
      expect(getMeetingRegistrants.mock.calls.map((call) => [call[2], call[3]])).toEqual([[FIRST.occurrence_id, true]]);
      expect(getMeetingRsvps).not.toHaveBeenCalled();
    });

    it('asks for the next date’s guests when the meeting lists no occurrences', async () => {
      getMeetingRegistrants.mockReturnValue(of(guests(2)));
      const fixture = await mount(recurring({ occurrences: [], next_occurrence_start_time: FIRST.start_time }), { currentOccurrence: null });
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);

      fixture.componentRef.setInput('meeting', recurring({ occurrences: [], next_occurrence_start_time: SECOND.start_time }));
      await fixture.whenStable();
      expect(getMeetingRegistrants.mock.calls.map((call) => call[2])).toEqual(
        [FIRST, SECOND].map((occurrence) => String(Date.parse(occurrence.start_time) / 1000))
      );
    });

    it('loads the list again on request, and keeps a saved guest it does not have yet', async () => {
      getMeetingRegistrants.mockReturnValue(of(guests(2)));
      const fixture = await mount(recurring());
      fixture.componentRef.setInput('confirmedRegistrants', [buildRegistrant({ uid: 'saved', email: 'saved@example.com' })]);
      fixture.componentRef.setInput('reloadRequest', 1);
      await fixture.whenStable();

      expect(getMeetingRegistrants).toHaveBeenCalledTimes(2);
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(3);
    });

    it('loads until the new date’s list arrives and ignores a late answer for the old one', async () => {
      const lists: Record<string, Subject<MeetingRegistrant[]>> = { [FIRST.occurrence_id]: new Subject(), [SECOND.occurrence_id]: new Subject() };
      getMeetingRegistrants.mockImplementation((_id: string, _includeRsvp: boolean, occurrenceId: string) => lists[occurrenceId]);
      const fixture = await mount(recurring());
      expect(fixture.componentInstance.loading()).toBe(true);

      fixture.componentRef.setInput('currentOccurrence', SECOND);
      expect(fixture.componentInstance.loading()).toBe(true);
      await fixture.whenStable();
      lists[FIRST.occurrence_id].next(guests(2));
      await fixture.whenStable();
      expect(fixture.componentInstance.loading()).toBe(true);

      lists[SECOND.occurrence_id].next(guests(3));
      await fixture.whenStable();
      expect(fixture.componentInstance.loading()).toBe(false);
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(3);

      // Moving back shows loading at once, before the new request has even started.
      fixture.componentRef.setInput('currentOccurrence', FIRST);
      expect(fixture.componentInstance.loading()).toBe(true);
    });

    it('fetches the date’s list again when the parent releases its own', async () => {
      getMeetingRegistrants.mockReturnValue(of(guests(2)));
      const fixture = await mount(recurring(), { initialRegistrants: guests(4) });
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(4);
      expect(getMeetingRegistrants).not.toHaveBeenCalled();

      fixture.componentRef.setInput('initialRegistrants', null);
      expect(fixture.componentInstance.loading()).toBe(true);
      await fixture.whenStable();
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
    });

    it('counts a saved guest who is not listed yet only on the date they were invited to', async () => {
      getMeetingRegistrants.mockImplementation(() => of(guests(2)));
      const saved = buildRegistrant({ uid: 'saved', email: 'saved@example.com', occurrence_id: FIRST.occurrence_id });
      const fixture = await mount(recurring(), { confirmedRegistrants: [saved] });
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(3);

      fixture.componentRef.setInput('currentOccurrence', SECOND);
      await fixture.whenStable();
      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(2);
    });

    it.each([0, 2])('does not count an all-dates answer from someone missing from a list of %i', async (count) => {
      getMeetingRegistrants.mockReturnValue(of(guests(count)));
      const answer = { id: 'answer', meeting_id: MEETING_ID, registrant_id: 'other-date', response_type: 'accepted', scope: 'all' } as MeetingRsvp;
      const fixture = await mount(recurring(), { confirmedRsvps: [answer] });

      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(count);
      expect(fixture.componentInstance.acceptedCount()).toBe(0);
      expect(fixture.componentInstance.previewPeople()).toHaveLength(count);
    });

    it('says the count is unavailable when the list fails to load, then recovers on another date', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      getMeetingRegistrants.mockReturnValueOnce(throwError(() => new Error('upstream down')));
      const fixture = await mount(recurring(), { showAttendeePreview: true, showAddButton: true });

      expect(query(fixture, 'rsvp-details-count-unavailable')?.textContent?.trim()).toBe('Guest count unavailable');
      expect((fixture.nativeElement as HTMLElement).textContent).not.toMatch(/\d/);
      expect(query(fixture, 'rsvp-details-breakdown')).toBeNull();
      expect(query(fixture, 'attendee-preview')).toBeNull();
      expect(query(fixture, 'add-participant-button')).not.toBeNull();

      getMeetingRegistrants.mockReturnValue(of(guests(2)));
      fixture.componentRef.setInput('currentOccurrence', SECOND);
      await fixture.whenStable();
      expect(query(fixture, 'rsvp-details-count-unavailable')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('0 of 2 attending');
    });

    it('still accepts a partial list for a one-time meeting', async () => {
      await mount(recurring({ recurrence: null }));

      expect(getMeetingRegistrants.mock.calls.map((call) => call[3])).toEqual([false]);
    });

    it('still reads a one-time meeting’s own count, without a fetch when it does not collect RSVPs', async () => {
      const fixture = await mount(recurring({ recurrence: null, is_invite_responses_enabled: false }), { confirmedCountAdjustment: 1 });

      expect(fixture.componentInstance.meetingRegistrantCount()).toBe(11);
      expect(getMeetingRegistrants).not.toHaveBeenCalled();
    });
  });

  describe.each(['roster', 'supplied'] as const)('unresolved recurring dates with %s data', (source) => {
    it.each([
      ['confirmed', 'single'],
      ['confirmed', 'this_and_following'],
      ['indexed', 'single'],
      ['indexed', 'this_and_following'],
    ] as const)('ignores %s %s responses until the date resolves', async (origin, scope) => {
      const occurrence = { occurrence_id: '4071031200', start_time: '2099-01-02T10:00:00Z', duration: 30 };
      const accepted: MeetingRsvp = {
        id: 'synthetic-all',
        meeting_id: MEETING_ID,
        registrant_id: 'synthetic-viewer',
        username: 'synthetic-viewer',
        email: 'viewer@example.com',
        response_type: 'accepted',
        scope: 'all',
        created_at: '2026-10-10T10:00:00Z',
      };
      const scoped: MeetingRsvp = {
        ...accepted,
        id: 'synthetic-scoped',
        response_type: 'declined',
        scope,
        occurrence_id: occurrence.occurrence_id,
        modified_at: '2026-10-10T11:00:00Z',
      };
      const scopedOnly: MeetingRsvp = {
        ...scoped,
        id: 'synthetic-scoped-only',
        registrant_id: 'synthetic-scoped-only',
        email: 'scoped@example.com',
        response_type: 'accepted',
      };
      const other: MeetingRsvp = {
        ...accepted,
        id: 'synthetic-other',
        registrant_id: 'synthetic-other',
        email: 'other@example.com',
        response_type: 'maybe',
      };
      const indexed = origin === 'indexed' ? [scoped, scopedOnly, other] : [accepted, other];
      const registrants = [
        buildRegistrant({ uid: accepted.registrant_id, email: accepted.email, rsvp: indexed[0] }),
        buildRegistrant({ uid: other.registrant_id, email: other.email, rsvp: other }),
        buildRegistrant({ uid: scopedOnly.registrant_id, email: scopedOnly.email, rsvp: origin === 'indexed' ? scopedOnly : null }),
      ];
      getMeetingRegistrants.mockReturnValue(of(registrants));
      const fixture = createComponent();
      fixture.componentRef.setInput(
        'meeting',
        buildMeeting({
          is_invite_responses_enabled: true,
          recurrence: { type: 2, repeat_interval: 1 },
          occurrences: [],
        })
      );
      if (source === 'supplied') fixture.componentRef.setInput('initialRegistrants', registrants);
      fixture.componentRef.setInput('confirmedRsvps', origin === 'confirmed' ? [scoped, scopedOnly] : [accepted]);
      await fixture.whenStable();

      expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 1, declined: 0, maybe: 1, total: 3 });
      expect(fixture.componentInstance.previewPeople().map((person) => person.key)).toEqual([
        accepted.registrant_id,
        other.registrant_id,
        scopedOnly.registrant_id,
      ]);

      fixture.componentRef.setInput('currentOccurrence', occurrence);
      await fixture.whenStable();
      expect(fixture.componentInstance.rsvpCounts()).toEqual({ accepted: 1, declined: 1, maybe: 1, total: 3 });
      expect(fixture.componentInstance.previewPeople().map((person) => person.key)).toEqual([
        scopedOnly.registrant_id,
        other.registrant_id,
        accepted.registrant_id,
      ]);
    });
  });
});
