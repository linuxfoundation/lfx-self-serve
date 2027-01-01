// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { Component, computed, inject, input, InputSignal, output, signal, Signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MeetingAttendeePreviewComponent } from '@app/modules/meetings/components/meeting-attendee-preview/meeting-attendee-preview.component';
import { ButtonComponent } from '@components/button/button.component';
import {
  calculateRsvpCounts,
  countRegistrantAttendance,
  Meeting,
  MeetingAttendeePreviewPerson,
  MeetingOccurrence,
  MeetingRegistrant,
  MeetingRsvp,
  PastMeeting,
  PastMeetingParticipant,
  Project,
  RsvpCounts,
} from '@lfx-one/shared';
import {
  buildAttendeePreviewFromRegistrants,
  buildAttendeePreviewFromRsvps,
  filterUnindexedMeetingRegistrants,
  resolveMeetingBaseCount,
  getCurrentOrNextOccurrence,
  hasPastMeetingCounts,
  isMeetingInviteResponsesEnabled,
  isMeetingMessageGuestOfOccurrence,
  occurrenceIdToSeconds,
  resolveGuestListOccurrenceId,
  selectApplicableRsvp,
  selectMeetingRsvp,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { catchError, map, of, switchMap, tap } from 'rxjs';

@Component({
  selector: 'lfx-meeting-rsvp-details',
  imports: [NgClass, ButtonComponent, MeetingAttendeePreviewComponent],
  templateUrl: './meeting-rsvp-details.component.html',
})
export class MeetingRsvpDetailsComponent {
  private readonly meetingService = inject(MeetingService);

  public readonly meeting: InputSignal<Meeting | PastMeeting> = input.required<Meeting | PastMeeting>();
  public readonly project: InputSignal<Partial<Project> | null> = input<Partial<Project> | null>(null);
  public readonly currentOccurrence: InputSignal<MeetingOccurrence | null> = input<MeetingOccurrence | null>(null);
  public readonly pastMeeting: InputSignal<boolean> = input<boolean>(false);
  public readonly showAddButton: InputSignal<boolean> = input<boolean>(false);
  /** Fixed-height faces row with "View all"; off where the page already lists guests (join page). */
  public readonly showAttendeePreview: InputSignal<boolean> = input<boolean>(false);

  public readonly backgroundColor: InputSignal<string | undefined> = input<string | undefined>(undefined);
  public readonly borderColor: InputSignal<string | undefined> = input<string | undefined>(undefined);
  public readonly additionalRegistrantsCount: InputSignal<number> = input<number>(0);
  // When supplied (non-null), the parent already fetched the roster (e.g. the join page's
  // getMyMeetingRegistrants() call) — this component reuses it instead of fetching its own,
  // avoiding a duplicate full-roster request. Null means "self-managed" (legacy behavior).
  public readonly initialRegistrants: InputSignal<MeetingRegistrant[] | null> = input<MeetingRegistrant[] | null>(null);
  public readonly initialRegistrantsLoading: InputSignal<boolean> = input<boolean>(false);
  /** Successful local writes, retained while the roster's query index catches up. */
  public readonly confirmedRsvps = input<MeetingRsvp[]>([]);
  /** Confirmed registrations are reconciled separately from numeric backend-count adjustments. */
  public readonly confirmedRegistrants = input<MeetingRegistrant[]>([]);
  public readonly confirmedRemovedRegistrantIds = input<string[]>([]);
  public readonly confirmedCountAdjustment = input(0);
  /** Changing this loads a recurring meeting's guest list again, for a save the parent has no list for (#7903). */
  public readonly reloadRequest = input(0);
  public readonly addClicked = output<void>();
  public readonly viewAllClicked = output<void>();
  public readonly disabled: InputSignal<boolean> = input<boolean>(false);
  public readonly disabledMessage: InputSignal<string> = input<string>('RSVP not available for this meeting');
  /**
   * The parent has not loaded the guest list yet (join page, #6978): show only the invited count and make no fetch.
   * The attending/maybe/declined breakdown renders once the parent sets this back to false with a roster.
   */
  public readonly breakdownDeferred: InputSignal<boolean> = input<boolean>(false);
  /** The invited count to show while the breakdown is deferred; null hides the number. */
  public readonly deferredRegistrantCount: InputSignal<number | null> = input<number | null>(null);

  private readonly externallyManaged: Signal<boolean> = computed(() => this.initialRegistrants() !== null);
  /** Counts stored on a recurring meeting cover every date, so its summary reads the shown date's guest list instead (#7903). */
  private readonly usesDateRoster: Signal<boolean> = computed(() => !this.pastMeeting() && !!this.meeting().recurrence);
  private readonly internalLoading: WritableSignal<boolean> = signal(true);
  // The meeting and date the fetched roster belongs to (a `rosterKey`), or null when none is loaded.
  private readonly loadedRosterKey = signal<string | null>(null);
  private readonly rosterLoadFailed = signal(false);
  private readonly acknowledgedConfirmedRegistrants = signal<MeetingRegistrant[]>([]);
  public readonly deferred: Signal<boolean> = computed(() => this.breakdownDeferred() && !this.pastMeeting());
  public readonly deferredInviteeLabel: Signal<string> = this.initializeDeferredInviteeLabel();
  public readonly loading: Signal<boolean> = computed(() => {
    if (this.deferred()) return false;
    if (this.externallyManaged() && !this.pastMeeting()) return this.initialRegistrantsLoading();
    // Another date's roster must not show while this date's is on its way.
    if (this.usesDateRoster() && !this.rosterLoadFailed() && this.loadedRosterKey() !== this.rosterKey()) return true;
    return this.internalLoading();
  });
  /** The shown date's guest list failed to load, so there is no total to show. */
  public readonly guestCountUnavailable: Signal<boolean> = computed(
    () => this.usesDateRoster() && !this.externallyManaged() && !this.deferred() && !this.loading() && this.rosterLoadFailed()
  );
  private readonly resolvedOccurrenceId: Signal<string | undefined> = computed(() => resolveGuestListOccurrenceId(this.meeting(), this.currentOccurrence()));
  private readonly rosterKey: Signal<string> = computed(() => JSON.stringify([this.meeting().id, occurrenceIdToSeconds(this.resolvedOccurrenceId())]));
  // Private source: one observable, two derived signals. One call loads the guests with their RSVPs.
  // Only a one-time meeting that carries split guest counts loads RSVPs alone, and the server no longer
  // sends those counts for upcoming meetings (GH-1731).
  private readonly upcomingData: Signal<{ rsvps: MeetingRsvp[]; registrants: MeetingRegistrant[] }> = this.initializeUpcomingData();
  public readonly pastParticipants: Signal<PastMeetingParticipant[]> = this.initializePastParticipants();
  // Prefer the parent-supplied roster (when present and not viewing past-meeting data, which
  // always self-fetches participants) so a stale in-flight internal fetch can't win.
  public readonly registrants: Signal<MeetingRegistrant[]> = this.initializeRegistrants();
  public readonly rsvps: Signal<MeetingRsvp[]> = computed(() => {
    if ((this.externallyManaged() && !this.pastMeeting()) || this.usesDateRoster()) {
      return this.registrants()
        .map((r) => r.rsvp)
        .filter((r): r is MeetingRsvp => r != null);
    }
    const removed = new Set(this.confirmedRemovedRegistrantIds());
    return [...this.applicableConfirmedRsvps(), ...this.upcomingData().rsvps.filter((rsvp) => this.isApplicableRsvp(rsvp))].filter(
      (rsvp) => !removed.has(rsvp.registrant_id)
    );
  });
  public readonly inviteResponsesEnabled: Signal<boolean> = computed(() => isMeetingInviteResponsesEnabled(this.meeting()));
  // The guest list when it was loaded; with split guest counts, also the RSVP rows, which still name
  // the people who responded.
  public readonly previewPeople: Signal<MeetingAttendeePreviewPerson[]> = computed(() => {
    const registrants = this.registrants();
    const rosterPreview = buildAttendeePreviewFromRegistrants(registrants, { inviteResponsesEnabled: this.inviteResponsesEnabled() });
    if ((this.externallyManaged() || !this.hasBackendRegistrantCounts(this.meeting())) && registrants.length > 0) return rosterPreview;
    // Backend-count cards may have only RSVP history: pending additions must not hide those other people.
    const responsePreview = buildAttendeePreviewFromRsvps(this.rsvps(), this.resolvedOccurrenceId());
    return [...new Map([...rosterPreview, ...responsePreview].map((person) => [person.key, person])).values()];
  });
  public readonly rsvpCounts: Signal<RsvpCounts> = this.initializeRsvpCounts();
  public readonly acceptedCount: Signal<number> = computed(() => this.rsvpCounts().accepted);
  public readonly maybeCount: Signal<number> = computed(() => this.rsvpCounts().maybe);
  public readonly declinedCount: Signal<number> = computed(() => this.rsvpCounts().declined);
  public readonly meetingRegistrantCount: Signal<number> = this.initializeMeetingRegistrantCount();
  public readonly attendedCount: Signal<number> = this.initializeAttendedCount();
  public readonly attendancePercentage: Signal<number> = this.initializeAttendancePercentage();
  public readonly showPoorAttendanceWarning: Signal<boolean> = computed(() => this.pastMeeting() && this.attendancePercentage() < 50);
  public readonly backgroundClasses: Signal<string> = this.initializeBackgroundClasses();
  public readonly borderClasses: Signal<string> = this.initializeBorderClasses();
  public readonly headerTextClasses: Signal<string> = computed(() => (this.showPoorAttendanceWarning() ? 'text-amber-600' : 'text-gray-600'));
  public readonly summaryTextClasses: Signal<string> = computed(() => (this.showPoorAttendanceWarning() ? 'text-amber-900' : 'text-gray-900'));

  public constructor() {
    toObservable(
      computed(() => {
        const removed = new Set(this.confirmedRemovedRegistrantIds());
        const roster = this.externallyManaged() ? (this.initialRegistrants() ?? []) : this.upcomingData().registrants;
        return { roster: roster.filter((row) => !removed.has(row.uid)), confirmed: this.confirmedRegistrants() };
      })
    )
      .pipe(takeUntilDestroyed())
      .subscribe(({ roster, confirmed }) => {
        const known = this.acknowledgedConfirmedRegistrants();
        const candidates = this.unacknowledgedConfirmedRegistrants(confirmed);
        const pending = filterUnindexedMeetingRegistrants(candidates, roster);
        const acknowledged = candidates.filter((row) => !pending.includes(row));
        if (acknowledged.length) this.acknowledgedConfirmedRegistrants.set([...known, ...acknowledged]);
      });
  }

  private initializeRegistrants(): Signal<MeetingRegistrant[]> {
    return computed(() => {
      const parentRoster = this.externallyManaged() && !this.pastMeeting();
      const source = parentRoster ? (this.initialRegistrants() ?? []) : this.upcomingData().registrants;
      const removed = new Set(this.confirmedRemovedRegistrantIds());
      const indexed = source.filter((row) => !removed.has(row.uid));
      const pending = filterUnindexedMeetingRegistrants(
        this.unacknowledgedConfirmedRegistrants().filter(
          (row) => !removed.has(row.uid) && (!this.usesDateRoster() || isMeetingMessageGuestOfOccurrence(row, this.resolvedOccurrenceId()))
        ),
        indexed
      );
      const registrants = [...pending, ...indexed];
      const confirmed = this.applicableConfirmedRsvps();
      if (confirmed.length === 0 && !this.meeting().recurrence) return registrants;
      const occurrenceId = this.resolvedOccurrenceId();
      const rows = registrants.map((registrant) => {
        const responses = confirmed.filter((rsvp) => rsvp.registrant_id === registrant.uid);
        if (registrant.rsvp && this.isApplicableRsvp(registrant.rsvp)) responses.push(registrant.rsvp);
        const rsvp = selectApplicableRsvp(occurrenceId, responses);
        return rsvp !== (registrant.rsvp ?? null) ? { ...registrant, rsvp } : registrant;
      });
      // Without a guest list, the RSVP-only tally already counts confirmed answers.
      if (!parentRoster && registrants.length === 0) return rows;
      // The date's own roster is the full list: an all-dates answer can come from someone invited to another date only.
      if (!parentRoster && this.usesDateRoster()) return rows;
      // A confirmed answer can precede its registration's first roster row; count and preview that guest too.
      const known = new Set(registrants.map((registrant) => registrant.uid));
      const unindexed = new Map<string, MeetingRsvp[]>();
      for (const rsvp of confirmed) {
        if (!known.has(rsvp.registrant_id)) unindexed.set(rsvp.registrant_id, [...(unindexed.get(rsvp.registrant_id) ?? []), rsvp]);
      }
      for (const responses of unindexed.values()) {
        const rsvp = selectApplicableRsvp(occurrenceId, responses);
        if (rsvp) rows.push(this.toUnindexedRegistrant(rsvp));
      }
      return rows;
    });
  }

  private toUnindexedRegistrant(rsvp: MeetingRsvp): MeetingRegistrant {
    return {
      uid: rsvp.registrant_id,
      meeting_id: rsvp.meeting_id,
      email: rsvp.email,
      first_name: rsvp.name?.trim() ?? '',
      last_name: '',
      host: false,
      job_title: null,
      org_name: null,
      occurrence_id: null,
      org_is_member: false,
      org_is_project_member: false,
      avatar_url: null,
      username: rsvp.username || null,
      linkedin_profile: null,
      created_at: rsvp.created_at,
      updated_at: rsvp.updated_at ?? rsvp.created_at,
      type: 'direct',
      invite_accepted: null,
      attended: null,
      rsvp,
    };
  }

  private applicableConfirmedRsvps(): MeetingRsvp[] {
    if (this.pastMeeting()) return [];
    const meeting = this.meeting();
    const removed = new Set(this.confirmedRemovedRegistrantIds());
    return this.confirmedRsvps().filter((rsvp) => rsvp.meeting_id === meeting.id && !removed.has(rsvp.registrant_id) && this.isApplicableRsvp(rsvp));
  }

  private isApplicableRsvp(rsvp: MeetingRsvp): boolean {
    const occurrenceId = this.resolvedOccurrenceId();
    if (this.meeting().recurrence && !occurrenceId) return rsvp.scope === 'all';
    return !!selectMeetingRsvp(this.meeting(), occurrenceId, [rsvp]);
  }

  private initializeUpcomingData(): Signal<{ rsvps: MeetingRsvp[]; registrants: MeetingRegistrant[] }> {
    // The roster carries one answer per guest for the requested date, so a date change must refetch it.
    // For a recurring meeting, so must the parent releasing its list.
    const source = computed(() => ({
      meeting: this.meeting(),
      occurrenceId: this.resolvedOccurrenceId(),
      deferred: this.deferred(),
      rosterKey: this.rosterKey(),
      parentRoster: this.usesDateRoster() && this.externallyManaged(),
      reload: this.usesDateRoster() ? this.reloadRequest() : 0,
    }));
    return toSignal(
      toObservable(source).pipe(
        tap(() => {
          if (!this.pastMeeting()) this.internalLoading.set(true);
          this.loadedRosterKey.set(null);
          this.rosterLoadFailed.set(false);
        }),
        switchMap(({ meeting, occurrenceId, deferred, rosterKey }) => {
          if (this.pastMeeting() || this.externallyManaged() || deferred) {
            return of({ rsvps: [] as MeetingRsvp[], registrants: [] as MeetingRegistrant[] });
          }
          const inviteResponsesEnabled = isMeetingInviteResponsesEnabled(meeting);
          // No split guest counts on the meeting — one call for both registrants + RSVPs.
          if (!this.hasBackendRegistrantCounts(meeting)) {
            // Pre-feature one-time cards already carry aggregate `registrant_count`; the
            // invitee-count-only UI reads that field, so skip the roster fetch (GH-1951).
            if (!inviteResponsesEnabled && meeting.registrant_count !== undefined && !this.usesDateRoster()) {
              return of({ rsvps: [] as MeetingRsvp[], registrants: [] as MeetingRegistrant[] });
            }
            // Resolve RSVPs against the target occurrence so a `single` decline for a
            // future date doesn't overwrite the current occurrence's per-registrant
            // chip (LFXV2-2864). Skip attaching RSVPs when tracking is disabled (GH-1951).
            const allDatesOnly = inviteResponsesEnabled && !!meeting.recurrence && !occurrenceId;
            // The list is a recurring meeting's only total, so a short or hidden one must fail, not read as a count (#7903).
            const failOnPartial = this.usesDateRoster();
            return this.meetingService
              .getMeetingRegistrants(meeting.id, inviteResponsesEnabled, occurrenceId, failOnPartial, undefined, false, allDatesOnly)
              .pipe(
                tap(() => this.loadedRosterKey.set(rosterKey)),
                map((registrants) => ({
                  registrants,
                  rsvps: inviteResponsesEnabled ? registrants.map((r) => r.rsvp).filter((r): r is MeetingRsvp => r != null) : [],
                })),
                catchError((error) => {
                  console.error('Failed to fetch meeting registrants:', error);
                  this.rosterLoadFailed.set(true);
                  return of({ rsvps: [] as MeetingRsvp[], registrants: [] as MeetingRegistrant[] });
                })
              );
          }
          if (!inviteResponsesEnabled) {
            return of({ rsvps: [] as MeetingRsvp[], registrants: [] as MeetingRegistrant[] });
          }
          // Split guest counts are already on the meeting object, only need RSVPs.
          return this.meetingService.getMeetingRsvps(meeting.id).pipe(
            map((rsvps) => ({ rsvps, registrants: [] as MeetingRegistrant[] })),
            catchError((error) => {
              console.error('Failed to fetch meeting RSVPs:', error);
              return of({ rsvps: [] as MeetingRsvp[], registrants: [] as MeetingRegistrant[] });
            })
          );
        }),
        tap(() => {
          if (!this.pastMeeting()) this.internalLoading.set(false);
        })
      ),
      { initialValue: { rsvps: [] as MeetingRsvp[], registrants: [] as MeetingRegistrant[] } }
    );
  }

  private initializePastParticipants(): Signal<PastMeetingParticipant[]> {
    return toSignal(
      toObservable(this.meeting).pipe(
        tap(() => {
          if (this.pastMeeting()) this.internalLoading.set(true);
        }),
        switchMap((meeting) => {
          // The ended meeting's own counts stand in for the list, so it loads only without them (#6978).
          if (!this.pastMeeting() || hasPastMeetingCounts(meeting)) {
            return of([] as PastMeetingParticipant[]);
          }
          return this.meetingService.getPastMeetingParticipants(meeting.id).pipe(
            catchError((error) => {
              console.error('Failed to fetch past meeting participants:', error);
              return of([] as PastMeetingParticipant[]);
            })
          );
        }),
        tap(() => {
          if (this.pastMeeting()) this.internalLoading.set(false);
        })
      ),
      { initialValue: [] }
    );
  }

  private hasBackendRegistrantCounts(meeting: Meeting | PastMeeting): boolean {
    if (this.usesDateRoster()) return false;
    return meeting.individual_registrants_count !== undefined || meeting.committee_members_count !== undefined;
  }

  private initializeRsvpCounts(): Signal<RsvpCounts> {
    return computed(() => {
      // With a guest list: registrants are already hydrated with their occurrence-applicable
      // RSVP by the BFF. Tally via the registrant-aware counter so
      // `invite_accepted` (series-level Google Calendar invite state) falls back
      // in the same cases the guest chip does — keeps "N of M attending" in sync
      // with the drawer's per-registrant chips (LFXV2-2864).
      const registrants = this.registrants();
      if ((this.externallyManaged() || !this.hasBackendRegistrantCounts(this.meeting())) && registrants.length > 0) {
        return countRegistrantAttendance(registrants, { inviteResponsesEnabled: this.inviteResponsesEnabled() });
      }
      // The guest list is empty, or the meeting carries split guest counts and only its RSVPs were
      // loaded. Tally the RSVPs alone; the `invite_accepted` fallback needs registrants.
      const rsvps = this.rsvps();
      const occurrence = this.currentOccurrence() ?? getCurrentOrNextOccurrence(this.meeting());
      return calculateRsvpCounts(occurrence, rsvps, this.meeting().response_resets);
    });
  }

  private initializeDeferredInviteeLabel(): Signal<string> {
    return computed(() => {
      const count = this.deferredRegistrantCount();
      return count === null ? 'Invited' : `${count + this.additionalRegistrantsCount()} invited`;
    });
  }

  private initializeMeetingRegistrantCount(): Signal<number> {
    return computed(() => {
      const meeting = this.meeting();
      const additionalCount = this.additionalRegistrantsCount();

      if (this.pastMeeting()) {
        return (hasPastMeetingCounts(meeting) ? meeting.participant_count : this.pastParticipants().length) + additionalCount;
      }

      // Parent-owned roster is already the live count — the base/additional split below only
      // applies to a one-time card that loads its own data, which this bypasses.
      if (this.externallyManaged()) {
        return this.registrants().length + additionalCount;
      }

      // The merged roster already holds the guests the two adjustments below stand for.
      if (this.usesDateRoster()) return this.registrants().length;

      const baseCount = resolveMeetingBaseCount(meeting);
      if (baseCount !== undefined) return Math.max(0, baseCount + additionalCount + this.confirmedCountAdjustment());
      // With no backend aggregate, the merged roster already includes acknowledged card writes.
      return Math.max(0, this.registrants().length + additionalCount);
    });
  }

  private initializeAttendedCount(): Signal<number> {
    return computed(() => {
      if (!this.pastMeeting()) return 0;
      const meeting = this.meeting();
      return hasPastMeetingCounts(meeting) ? meeting.attended_count : this.pastParticipants().filter((p) => p.is_attended).length;
    });
  }

  private initializeAttendancePercentage(): Signal<number> {
    return computed(() => {
      const total = this.meetingRegistrantCount();
      if (total === 0) {
        return 0;
      }

      if (this.pastMeeting()) {
        return Math.round((this.attendedCount() / total) * 100);
      }

      return Math.round((this.acceptedCount() / total) * 100);
    });
  }

  private initializeBackgroundClasses(): Signal<string> {
    return computed(() => {
      if (this.showPoorAttendanceWarning()) {
        return 'bg-amber-50';
      }
      return this.backgroundColor() || 'bg-gray-100/60';
    });
  }

  private initializeBorderClasses(): Signal<string> {
    return computed(() => {
      if (this.showPoorAttendanceWarning()) {
        return 'border border-amber-200';
      }
      if (this.borderColor()) {
        return `border ${this.borderColor()}`;
      }
      return '';
    });
  }

  /** Real UIDs persist across row copies; a UID-less acknowledgement belongs only to that saved write. */
  private unacknowledgedConfirmedRegistrants(rows = this.confirmedRegistrants()): MeetingRegistrant[] {
    const known = this.acknowledgedConfirmedRegistrants();
    return rows.filter((row) => !known.includes(row) && (!row.uid || row.uid.startsWith('optimistic-') || !known.some((saved) => saved.uid === row.uid)));
  }
}
