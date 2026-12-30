// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { computed, DestroyRef, inject, Injectable, linkedSignal, PLATFORM_ID, signal, type Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import {
  COMPOSER_ATTENDEE_LOCK,
  DEFAULT_ARTIFACT_VISIBILITY,
  DEFAULT_DURATION,
  DEFAULT_EARLY_JOIN_TIME,
  DEFAULT_EMAIL_REMINDER_HOURS,
  DEFAULT_EMAIL_REMINDER_MINUTES,
  DEFAULT_MEETING_TOOL,
  MAX_MEETING_DURATION,
  MAX_EARLY_JOIN_TIME,
  MAX_EMAIL_REMINDER_HOURS,
  MAX_EMAIL_REMINDER_MINUTES,
  MAX_EMAIL_REMINDER_TIME,
  MEETING_AGENDA_MAX_LENGTH,
  MEETING_ATTACHMENT_WRITE_CONCURRENCY,
  MEETING_COMPOSER_OCCURRENCE_SECTIONS,
  MEETING_COMPOSER_SECTIONS,
  MEETING_DURATION_CHIP_OPTIONS,
  MIN_CUSTOM_DURATION,
  MIN_EARLY_JOIN_TIME,
  MIN_EMAIL_REMINDER_HOURS,
  MIN_EMAIL_REMINDER_MINUTES,
  YOUTUBE_MAX_MEETING_TITLE_LENGTH,
  ZOOM_EXPIRY_MESSAGE,
} from '@lfx-one/shared/constants';
import { CancelOnCommitteeRemoval, MeetingType, MeetingVisibility } from '@lfx-one/shared/enums';
import {
  BatchRegistrantOperationResponse,
  Committee,
  CommitteeMember,
  CreateMeetingRequest,
  ImportantLinkFormValue,
  Meeting,
  MeetingAttachment,
  MeetingAttachmentOperationResults,
  MeetingComposerContext,
  MeetingComposerInitOptions,
  MeetingComposerLoadFailure,
  MeetingComposerMode,
  MeetingComposerMovedOccurrence,
  MeetingComposerSection,
  MeetingComposerSectionId,
  MeetingOccurrence,
  MeetingOwnerInput,
  MeetingRecurrence,
  MeetingRegistrant,
  MeetingRegistrantOperationResult,
  MeetingRegistrantWithState,
  MeetingUserInfo,
  OccurrenceOverrideInfo,
  PastMeeting,
  PendingAttachment,
  RegistrantPendingChanges,
  UpdateMeetingOccurrenceRequest,
  UpdateMeetingRequest,
} from '@lfx-one/shared/interfaces';
import {
  combineDateTime,
  describeGuestsWithoutGroup,
  detectBrowserTimezoneOption,
  formatShortDateInTimezone,
  formatTo12HourInTimezone,
  generateRecurrenceObject,
  generateTempId,
  getActiveOccurrences,
  getUpcomingMeetingStartTime,
  getUserTimezone,
  getMeetingCommitteeSelectionKey,
  isNoCompanyOrganization,
  isRecurrenceNeverEndSentinel,
  isSameMinute,
  isSameOccurrenceId,
  isZoomExpiryRefusal,
  mapRecurrenceToFormValue,
  markMeetingFormForValidation,
  normalizeMeetingApiVotingStatuses,
  getSavedAttendeeVisibility,
  resolveMeetingOwner,
  sanitizeMeetingCommittees,
  syncShowMeetingAttendeesLock,
  toZonedDateCarrier,
  withLiveMeetingSettings,
  wallTimeExistsInTimezone,
} from '@lfx-one/shared/utils';
import {
  editModeDateTimeValidator,
  futureDateTimeValidator,
  recurrenceMatchesStartDateValidator,
  timeFormatValidator,
  zoomExpiryHorizonValidator,
} from '@lfx-one/shared/validators';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { extractErrorMessage, getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import {
  catchError,
  concat,
  EMPTY,
  finalize,
  forkJoin,
  from,
  map,
  merge,
  mergeMap,
  Observable,
  of,
  Subject,
  Subscription,
  switchMap,
  take,
  takeUntil,
  tap,
  toArray,
} from 'rxjs';

import { MeetingComposerService } from './meeting-composer.service';

/**
 * Form state and persistence for the meeting composer (GH-1452).
 * @description Owns the single meeting FormGroup, edit-mode hydration, the create/update request
 * payload, and the attachment + registrant operations that run alongside the meeting save.
 * Provided by `MeetingComposerHostComponent`, so `initialize()` fully resets state on every open.
 */
@Injectable()
export class MeetingComposerFormService {
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly committeeService = inject(CommitteeService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly composer = inject(MeetingComposerService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly youtubeMaxLengthValidator = Validators.maxLength(YOUTUBE_MAX_MEETING_TITLE_LENGTH);

  public readonly form = signal<FormGroup>(this.createMeetingFormGroup());
  /**
   * Create or edit, tracking the context the entry point opened with.
   * @description Derived rather than plain, because {@link initialize} runs from a `toObservable`
   * subscription and so lands a tick after `open()` writes the context. Everything the host renders
   * from this — the title, the footer buttons, the rail — spent that tick showing the previous
   * open's mode: reopening in create mode straight after an edit flashed "Edit meeting" and a "Save
   * changes" button over an empty form. A `linkedSignal` recomputes synchronously with the context
   * and stays writable, so `initialize`'s own `set` below is still what settles it, and a test that
   * drives the mode directly still can.
   */
  public readonly mode = linkedSignal<MeetingComposerMode>(() => this.composer.context()?.mode ?? 'create');
  public readonly meetingId = signal<string | null>(null);
  public readonly isEditMode = computed(() => this.mode() === 'edit');
  /**
   * Whether this open hydrates from an existing record before the organizer can see or save it.
   * @description Edit hydrates from the meeting being edited; duplicate hydrates from the source meeting
   * it's copying (#6847). Create needs neither — it starts from the group's construction defaults.
   */
  public readonly needsHydration: Signal<boolean> = computed(() => this.isEditMode() || this.mode() === 'duplicate');
  /**
   * The source a duplicate-mode open is copying, kept so {@link retryLoadMeeting} can re-fetch it.
   * @description `null` outside duplicate mode. Written once by {@link initialize}, never by the retry
   * itself, so a retry always re-reads the same source the open started with.
   */
  private readonly duplicateSource = signal<{ meetingUid?: string; sourcePastMeetingUid?: string } | null>(null);

  public readonly meeting = signal<Meeting | null>(null);
  public readonly loading = signal<boolean>(false);
  /**
   * How the edit-mode fetch failed, or `null` when it hasn't.
   * @description Two outcomes, not one: a 403 is permanent, so the drawer explains and stops there,
   * while anything else keeps its Retry. A single boolean offered "Try again" on a meeting no retry
   * could reach and labelled a 500 "not found" — the pair of mistakes #2037 fixed on the page this
   * composer replaced. A 404 reaches neither state: it closes the composer instead, so there is no
   * drawer left to describe it.
   */
  public readonly meetingLoadFailure = signal<MeetingComposerLoadFailure | null>(null);
  /** Whether the edit-mode fetch failed, so the drawer can say so instead of showing an empty form. */
  public readonly meetingLoadFailed: Signal<boolean> = computed(() => this.meetingLoadFailure() !== null);
  /**
   * Whether the form is backed by real data.
   * @description Always true in create mode; in edit mode it takes a loaded meeting. Save writes the
   * whole form, so submitting one that never hydrated would overwrite the stored meeting with the
   * group's construction defaults.
   */
  public readonly isHydrated: Signal<boolean> = computed(() => !this.needsHydration() || this.meeting() !== null);
  /**
   * Id of the single occurrence being edited, or `null` when the edit covers the whole series.
   * @description Written by {@link initialize} alone, from `context.occurrenceId` — and only in edit mode,
   * since an occurrence has nothing to mean for a create.
   */
  public readonly occurrenceId = signal<string | null>(null);
  /** Whether this open edits one occurrence of a recurring meeting rather than the meeting itself. */
  public readonly isOccurrenceEdit: Signal<boolean> = computed(() => this.isEditMode() && this.occurrenceId() !== null);
  /**
   * The occurrence being edited, as the hydrating fetch read it.
   * @description Its values are what the form opens on and what {@link occurrenceHasChanges} compares
   * against; `null` until the meeting has loaded, and always `null` outside an occurrence edit.
   */
  public readonly occurrence = signal<MeetingOccurrence | null>(null);
  /**
   * The series edit's payload as hydrated, serialized — what {@link hasSeriesChanges} diffs against.
   * @description `null` until the meeting has loaded, and outside a series edit.
   */
  private readonly savedSnapshot = signal<string | null>(null);
  /**
   * Sections this open puts in front of the organizer, in rail order.
   * @description An occurrence edit drops the sections upstream's occurrence update has no field for, so
   * the rail, the footer and the compact chip row all walk the same shorter list.
   */
  public readonly visibleSections: Signal<readonly MeetingComposerSection[]> = computed(() =>
    this.isOccurrenceEdit()
      ? MEETING_COMPOSER_SECTIONS.filter((section) => (MEETING_COMPOSER_OCCURRENCE_SECTIONS as readonly string[]).includes(section.id))
      : MEETING_COMPOSER_SECTIONS
  );
  public readonly submitting = signal<boolean>(false);

  /**
   * Set when a save is rejected as stale: a 409 (upstream conditions a meeting write on the version read at
   * the start of the request, PCC-1672/PCC-1676) or a 412 (the `If-Match` the form was opened with no
   * longer matches the meeting's revision). Either way a second edit landing first means this one is stale.
   * @description A host renders this as a dismissible prompt offering Reload, not a toast -- the form stays
   * on screen exactly as the organizer left it (LFXV2-3393: "don't drop the user's input silently") until
   * they choose to reload, which {@link reloadAfterConflict} does by reopening the composer through the
   * normal `initialize()` path with fresh data, not a page reload -- see that method's own doc comment.
   */
  public readonly saveConflict = signal<boolean>(false);

  /**
   * Whether `startDate` currently conflicts with the recurrence pattern (e.g. a `monthly_week`/
   * `monthly_week_day` pattern that doesn't land on this date) — see `recurrenceMatchesStartDateValidator`
   * in `@lfx-one/shared/validators` (linuxfoundation/lfx-self-serve-ops#2143). Read via `revision` because
   * `FormGroup.errors` isn't itself a signal.
   */
  public readonly recurrenceStartDateMismatch: Signal<boolean> = computed(() => {
    this.revision();
    return !!this.form().errors?.['recurrenceStartDateMismatch'];
  });

  /**
   * The series' currently-moved occurrences (single-occurrence overrides), formatted for a
   * "this series has moved occurrences" warning banner (linuxfoundation/lfx-self-serve-ops#2143).
   * Only non-cancelled occurrences are listed: a cancelled one is already gone from the series
   * regardless of what a whole-series save does to it. Empty on create, and for a single-occurrence
   * edit -- the override there is the point of that edit, not something to warn about. Depends on
   * `Meeting.occurrences[].overridden`, which only the live ITX detail GET populates today
   * (linuxfoundation/lfx-v2-meeting-service#386); the indexed query-service payload doesn't carry
   * it yet (#385 is the list-view half of the same feature), so this stays empty on any surface
   * hydrating from that payload instead.
   */
  public readonly movedOccurrences: Signal<MeetingComposerMovedOccurrence[]> = computed(() => {
    const meeting = this.meeting();
    // Series edits only: a duplicate hydrates from its source, whose moved dates don't carry over.
    if (!meeting || !this.isEditMode() || this.isOccurrenceEdit()) {
      return [];
    }
    const timezone = meeting.timezone;
    return getActiveOccurrences(meeting.occurrences ?? [], meeting.cancelled_occurrences)
      .filter((occurrence): occurrence is MeetingOccurrence & { overridden: OccurrenceOverrideInfo } => !!occurrence.overridden)
      .map((occurrence) => ({
        // The template tracks rows by this, not by originalDate + currentDate: those are short,
        // year-less display strings (e.g. "Jan 15"), so two moved occurrences a year apart can
        // collide and have one silently dropped by @for's track (PR #6759 review -- Cursor, lfx-one).
        occurrenceId: occurrence.occurrence_id,
        originalDate: formatShortDateInTimezone(new Date(occurrence.overridden.original_start_time), timezone),
        currentDate: formatShortDateInTimezone(new Date(occurrence.start_time), timezone),
      }));
  });

  public readonly attachments = signal<MeetingAttachment[]>([]);
  public readonly pendingAttachmentDeletions = signal<string[]>([]);

  public readonly registrantUpdates = signal<RegistrantPendingChanges>({ toAdd: [], toUpdate: [], toDelete: [] });

  /**
   * Working guest list for the open composer, including rows queued for deletion.
   * @description Owned here rather than by the Guests section because the host's `@switch` destroys the
   * section on every section change — section-local state would silently drop pending guests.
   */
  public readonly guests = signal<MeetingRegistrantWithState[]>([]);
  public readonly guestsLoading = signal<boolean>(false);
  public readonly guestsLoadFailed = signal<boolean>(false);
  /**
   * Duplicate-of-a-past-meeting only: the original's recurrence, AI-summary and YouTube settings could not be confirmed.
   * @description The past-meeting record omits them, so they are read from the live meeting. When that lookup is
   * impossible (no `meeting_id`, or it failed), the form opens with those settings off and this is `true`, so the
   * composer can say so rather than let an organizer duplicate a recurring meeting and get a one-off.
   */
  public readonly duplicateSettingsUnverified = signal<boolean>(false);
  /**
   * Whether a picked group's members are buffered because the guest list isn't trustworthy yet.
   * @description Blocks save. `syncCommitteeMembers` holds the snapshot back rather than reconciling it
   * against a guest list that is empty for the wrong reason, which leaves the committee on the form and
   * its members out of `registrantUpdates` — a save there stores the group and invites nobody from it,
   * silently. The two surfaces that gate save read this, and `isSectionValid('guests')` reports it so the
   * rail says which section the block is in.
   *
   * An empty buffer is not that situation and must not block. The group picker emits `[]` for a settled
   * empty selection as well as for one the organizer just cleared, so mounting Guests on a meeting with
   * no groups — while the guest load is down — buffers `[]` with nothing selected. There are no members
   * being withheld from the payload in that case, so gating on the buffer's existence rather than its
   * contents would disable Save and claim a group was waiting when none was.
   */
  public readonly hasUnreconciledGroupSelection = computed<boolean>(() => {
    this.revision();
    if (this.committeeMembersPending() || (this.deferredCommitteeMembers()?.length ?? 0) > 0) {
      return true;
    }

    const selected = this.selectedCommitteeUids();
    const resolved = this.resolvedCommitteeUids();

    // Nothing picked and nothing ever reported: an ordinary create that never opens Guests owes
    // nothing, and must not be dead-ended waiting for a picker that was never mounted.
    if (resolved === null) {
      return selected.length > 0;
    }

    // Compared both ways, because the debt runs in both directions. A group the report does not name
    // has members still to fetch. A group the report names that the form no longer carries is the
    // mirror image: dropping a group refetches the remainder, and until that lands `registrantUpdates`
    // still holds the dropped group's people, so a save in the gap unlinks the group and keeps them.
    return (
      selected.some((uid) => !resolved.includes(uid)) ||
      resolved.some((uid) => !selected.includes(uid)) ||
      this.resolvedCommitteeSelectionKey() !== getMeetingCommitteeSelectionKey(this.form().getRawValue().committees)
    );
  });

  /**
   * The group uids currently on the form.
   * @description `getRawValue()` rather than `value` because a scoped create disables the control once
   * its context lands, and a disabled control is absent from `value` — reading that would make the very
   * selection this gate exists for look like no selection at all. Keyed on `revision` so it re-derives
   * on the value and status changes that carry it, `disable()` included.
   */
  public readonly selectedCommitteeUids = computed<string[]>(() => {
    this.revision();

    return sanitizeMeetingCommittees(this.form().getRawValue().committees).map((committee) => committee.uid);
  });

  /**
   * The groups the meeting was saved with: empty on a create and until an edit has loaded.
   * @description Read from the loaded meeting, not the form. The live `committees` control loses a group
   * the moment it is unticked, and `resolvedCommitteeUids` is rewritten by the picker, so neither can say
   * what was saved. This one is fixed for the edit session and survives the Guests section remounting.
   */
  public readonly savedCommitteeUids = computed<string[]>(() => sanitizeMeetingCommittees(this.meeting()?.committees).map((committee) => committee.uid));

  /** Emails of unsaved guests the organizer removed, so a group re-emission can't resurrect them. */
  public readonly suppressedGuestEmails = signal<Set<string>>(new Set());

  public readonly committeeContext = signal<Committee | null>(null);
  /** Whether the opening group context is still being fetched. */
  public readonly committeeContextLoading = signal<boolean>(false);
  /**
   * Whether the opening group context could not be fetched.
   * @description Terminal until retried. The lookup is what puts the group on the form and locks the
   * field, so a failure leaves the committees control empty and editable on a create that exists only
   * because of that group — a save then stores an unscoped meeting that looks like the one asked for.
   */
  public readonly committeeContextFailed = signal<boolean>(false);
  /**
   * Whether the group context is not usable yet, either way.
   * @description Blocks save. Both halves are fail-closed: in flight, the group has not reached the
   * form yet; failed, it never will without a retry. Neither is a state a create scoped to that group
   * can be saved from.
   */
  public readonly committeeContextUnresolved = computed<boolean>(() => this.committeeContextLoading() || this.committeeContextFailed());
  public readonly originalStartTime = signal<string | null>(null);
  // The same start date hydration patches into the startDate control, kept alongside it so
  // composer-date-schedule's minDate() can let a past-dated meeting's own start date stay
  // selectable (GH-4944) without re-deriving it from the raw timestamp.
  public readonly originalStartDate = signal<Date | null>(null);
  // The series' own raw start_time (edit mode only), distinct from originalStartTime once that
  // defaults to the next occurrence (GH-4944): the whole-series save resends this verbatim instead
  // of the displayed next-occurrence stand-in when the organizer never touched Start date/time, so
  // an untouched save never moves the series anchor or risks the upstream "time changed" update
  // path an edited-and-unchanged next-occurrence value could trigger (an override's moved time, or
  // one inside the no-buffer window right after an occurrence ends, does not equal the pattern's
  // own next slot upstream compares against).
  private readonly seriesOriginStartTime = signal<string | null>(null);
  // The timezone the displayed next-occurrence default was computed in (edit mode only). The
  // "untouched Start date" substitution must not apply once this no longer matches the form's
  // current timezone -- otherwise a timezone-only change can leave the displayed local time
  // looking unchanged (same UTC instant under the old zone) while the resent origin, computed
  // under the *old* zone, is paired with the *new* one and means a different local time than the
  // organizer picked.
  private readonly originalTimezone = signal<string | null>(null);
  // The series' own stored recurrence pattern (edit mode only), alongside seriesOriginStartTime and
  // originalTimezone: together they let recurrenceMatchesStartDateValidator's resolver mirror the
  // BFF's isRecurrencePatternUnchanged exemption (meeting.service.ts) client-side -- an
  // already-inconsistent legacy series (recurrenceMatchesStartDate predates this validator, so one
  // can exist whose start_time never matched its own pattern) must stay editable for an unrelated
  // field like title, not have Save permanently disabled by a mismatch this save didn't introduce.
  private readonly originalRecurrence = signal<MeetingRecurrence | null>(null);

  /**
   * Owner hydrated from the loaded meeting, and the baseline the save diffs the picker against.
   * @description Upstream replaces `owner` as a whole object, so re-sending an unchanged one would drop
   * the stored `profile_picture` — the form carries no control for it (`UserSearchResult` has no avatar
   * field). `prepareOwnerData()` compares against this and omits the key when the picker is untouched.
   * Null on create, and for a stored owner that resolves to a service account or a zero-valued record.
   */
  public readonly hydratedOwner = signal<MeetingUserInfo | null>(null);

  /**
   * Whether the organizer picker is in hand-typed mode rather than directory search.
   * @description Owned here for the same reason `guests` is: the host's `@switch` destroys the Details &
   * Access section on every section change, so a section-local flag would silently drop the organizer
   * back into search mode — and out of the only inputs that can reach a non-committee-member — the first
   * time they stepped away and back.
   */
  public readonly ownerManualEntry = signal<boolean>(false);

  /**
   * Project the composer was opened against, when the entry point knew it.
   * @description Preferred over `ProjectContextService.activeContextUid()`, which resolves
   * asynchronously. Deep links carry a project slug rather than a uid, so those opens still fall back
   * to the ambient context.
   */
  private readonly contextProjectUid = signal<string | null>(null);

  /**
   * Project uid the submit payload will actually be written against.
   * @description The single source for that resolution — `prepareMeetingData()` reads this rather than
   * repeating the expression, so callers that need to describe "the meeting's project" (the AI agenda
   * prompt, for one) cannot describe a different project from the one the save writes to. Empty when
   * nothing has resolved yet.
   */
  public readonly effectiveProjectUid: Signal<string> = computed(
    () => this.meeting()?.project_uid || this.contextProjectUid() || this.projectContextService.activeContextUid()
  );

  /**
   * Bumped on every form value/status change, and explicitly by `validateForSubmit()`.
   * @description FormGroup state is not reactive, so template computeds that depend on section validity —
   * or on a control's `pristine` flag — must read this signal to re-evaluate. `validateForSubmit()` needs
   * the explicit bump because `markAsTouched`/`markAsDirty` emit on neither `valueChanges` nor
   * `statusChanges`, and it writes no values of its own. The only other writer that marks —
   * `setDuration()` — needs no bump: its own `setValue` calls provide one.
   */
  public readonly revision = signal<number>(0);

  public readonly hasRegistrantUpdates = computed(() => {
    const updates = this.registrantUpdates();
    return updates.toAdd.length > 0 || updates.toUpdate.length > 0 || updates.toDelete.length > 0;
  });

  private formSubscriptions = new Subscription();

  /**
   * Emits on every `initialize()`, cancelling work started by the previous open.
   * @description The host outlives each open, so `takeUntilDestroyed` alone would let a slow load from a
   * closed composer resolve into the next one's form.
   */
  private readonly reset$ = new Subject<void>();

  /**
   * Incremented on every `initialize()` so callers can detect a submit that outlived its open.
   * @description Deliberately not incremented on close. A close on its own leaves nothing for a
   * resolving save to corrupt — every piece of state it writes is reset by the next `initialize()` —
   * and cancelling there would swallow the emission the host turns into the "Meeting created" toast,
   * which is the only route back to a meeting now that creating no longer navigates. What the guard
   * is actually for is a close *followed by a reopen*, where the resolving save would write into a
   * different meeting's form. Covered in `meeting-composer-form.service.spec.ts`.
   */
  private generation = 0;

  /**
   * Incremented on every guest fetch, so a response that is no longer the newest one is dropped.
   * @description `generation` above covers a close and reopen; this covers two fetches inside a single
   * open. "Try again" fires a second `loadGuests` for the same meeting while the first may still be in
   * flight, and nothing orders two upstream responses — so without a stamp the slow first attempt can
   * land on top of the retry that replaced it, and its `finalize` can clear the loading flag while the
   * newer fetch is still running.
   */
  private guestsLoadGeneration = 0;

  /**
   * Duplicate mode only: the specific occurrence id being duplicated, when the source is a past
   * occurrence of a recurring series. `null` for a live-meeting duplicate, where there is no single
   * occurrence to scope to.
   * @description Set once in {@link loadDuplicateSource} and read back by every later
   * {@link loadGuests} call for this open, including a guests-only retry, which re-fetches without
   * going through `loadDuplicateSource` again (#6847).
   */
  private duplicateOccurrenceId: string | null = null;

  /**
   * The newest group-member snapshot that arrived while the saved guests were still loading.
   * @description Only the newest is worth keeping: reconciliation is a full pass over the selection,
   * so an older snapshot has nothing to add once a later one has landed. Cleared by `resetState` and
   * consumed once the load settles.
   */
  private readonly deferredCommitteeMembers = signal<CommitteeMember[] | null>(null);

  /**
   * The group uids whose members have actually reached the form; `null` until anything has.
   * @description Reported by the picker, which writes the selection to the form synchronously and
   * fetches its members afterwards. Pending reports invalidate coverage; failed fetches never report
   * successful coverage. Both surfaces feed
   * it here rather than each gating on their own copy, so the rail, the section state and the save
   * button answer from one place.
   *
   * Uids rather than a `pending` boolean because the picker is not always mounted: the drawer renders
   * it only while Guests is the active section, so a scoped create can put a group on the form with
   * the picker never having existed, and a section switch can unmount it mid-fetch. A boolean would
   * read "settled" in both cases — nobody is claiming to be pending — while the selection it was
   * meant to describe sits on the form with nobody in `registrantUpdates`. Uids are compared against
   * the form instead, so an unreported selection is unresolved by construction.
   */
  private readonly resolvedCommitteeUids = signal<string[] | null>(null);
  private readonly resolvedCommitteeSelectionKey = signal<string | null>(null);
  private readonly committeeMembersPending = signal(false);

  /** The group this open was scoped to, kept so a failed context lookup can be retried. */
  private readonly committeeContextUid = signal<string | null>(null);

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.formSubscriptions.unsubscribe();
      this.reset$.next();
      this.reset$.complete();
    });
  }

  private get pendingAttachments(): PendingAttachment[] {
    return this.form().get('attachments')?.value || [];
  }

  /** Resets every piece of composer state and, in edit mode, hydrates from the saved meeting. */
  public initialize(context: MeetingComposerContext, options: MeetingComposerInitOptions = {}): void {
    this.formSubscriptions.unsubscribe();
    this.formSubscriptions = new Subscription();
    this.reset$.next();
    this.generation++;

    this.mode.set(context.mode);
    this.meetingId.set(context.mode === 'duplicate' ? null : (context.meetingUid ?? null));
    this.occurrenceId.set(context.mode === 'edit' ? (context.occurrenceId ?? null) : null);
    this.duplicateSource.set(context.mode === 'duplicate' ? { meetingUid: context.meetingUid, sourcePastMeetingUid: context.sourcePastMeetingUid } : null);
    this.duplicateOccurrenceId = null;
    this.duplicateSettingsUnverified.set(false);
    this.occurrence.set(null);
    this.savedSnapshot.set(null);
    this.meeting.set(null);
    this.originalStartTime.set(null);
    this.originalStartDate.set(null);
    this.seriesOriginStartTime.set(null);
    this.originalTimezone.set(null);
    this.originalRecurrence.set(null);
    this.attachments.set([]);
    this.pendingAttachmentDeletions.set([]);
    this.registrantUpdates.set({ toAdd: [], toUpdate: [], toDelete: [] });
    this.guests.set([]);
    this.meetingLoadFailure.set(null);
    this.guestsLoading.set(false);
    this.guestsLoadFailed.set(false);
    this.suppressedGuestEmails.set(new Set());
    this.deferredCommitteeMembers.set(null);
    this.resolvedCommitteeUids.set(null);
    this.resolvedCommitteeSelectionKey.set(null);
    this.committeeMembersPending.set(false);
    this.committeeContext.set(null);
    this.committeeContextLoading.set(false);
    this.committeeContextFailed.set(false);
    this.committeeContextUid.set(context.mode === 'create' ? (context.committeeUid ?? null) : null);
    this.hydratedOwner.set(null);
    this.ownerManualEntry.set(false);
    this.contextProjectUid.set(context.projectUid ?? null);
    this.submitting.set(false);
    this.saveConflict.set(false);
    this.loading.set(false);
    this.form.set(this.createMeetingFormGroup());
    this.revision.set(0);
    this.wireFormSubscriptions(context.mode === 'create');

    // Create only: the group context pre-fills and locks the committees field. In edit mode the saved
    // meeting owns that field, and locking it to a single committee would drop the others on save.
    if (context.mode === 'create' && context.committeeUid) {
      this.loadCommitteeContext(context.committeeUid);
    }

    if (context.mode === 'edit' && context.meetingUid) {
      this.loadMeeting(context.meetingUid);
      // Loaded for an occurrence edit too: it lists who attends that occurrence, and invites to it alone.
      this.loadGuests(context.meetingUid);
    }

    if (context.mode === 'duplicate') {
      this.loadDuplicateSource({ meetingUid: context.meetingUid, sourcePastMeetingUid: context.sourcePastMeetingUid });
    }

    // Create only: preselect the organizer's own timezone, read from the browser (the OS setting). Left
    // empty when nothing usable is detected, or during SSR, where `Intl` would report the server's zone.
    // `setValue` doesn't mark the control dirty, so the composer still reads as untouched.
    if (context.mode === 'create' && isPlatformBrowser(this.platformId)) {
      const detectedTimezone = detectBrowserTimezoneOption();

      if (detectedTimezone) {
        this.form().get('timezone')?.setValue(detectedTimezone);
      }
    }

    // Create only, and only for the surfaces that ask: recording and AI summary start on.
    if (context.mode === 'create' && options.featureDefaultsOn) {
      const form = this.form();
      form.patchValue({ recording_enabled: true, zoom_ai_enabled: true });
      form.get('transcript_enabled')?.enable();
      form.get('youtube_upload_enabled')?.enable();
    }

    // Set after the subscriptions are wired so the type's visibility/restriction defaults still apply.
    if (context.mode === 'create' && context.meetingType) {
      this.form().get('meeting_type')?.setValue(context.meetingType);
    }
  }

  /**
   * Replaces the guest list and re-derives the pending registrant changes from it.
   * @description Single write path, so `registrantUpdates` can never drift from `guests`. `toUpdate` holds
   * the saved guests flagged `'modified'`, which today is only a Meeting Host toggle from the Guests section.
   */
  public setGuests(next: MeetingRegistrantWithState[]): void {
    this.guests.set(next);

    const meetingUid = this.meetingId() ?? '';

    this.registrantUpdates.set({
      // `occurrence_id` is added here rather than by the shared mapper, which the meeting card's guest list uses
      // too: only the occurrence edit ever sets it on a new guest (see `newGuestDefaults`).
      toAdd: next
        .filter((guest) => guest.state === 'new')
        .map((guest) => ({
          ...this.meetingService.stripMetadata(meetingUid, guest),
          ...(guest.occurrence_id ? { occurrence_id: guest.occurrence_id } : {}),
        })),
      toUpdate: next.filter((guest) => guest.state === 'modified').map((guest) => ({ uid: guest.uid, changes: this.meetingService.getChangedFields(guest) })),
      toDelete: next.filter((guest) => guest.state === 'deleted').map((guest) => guest.uid),
    } satisfies RegistrantPendingChanges);
  }

  public updateGuests(reducer: (current: MeetingRegistrantWithState[]) => MeetingRegistrantWithState[]): void {
    this.setGuests(reducer(this.guests()));
  }

  /** Records a removed group guest's email so group reconciliation treats the removal as intentional. */
  public suppressGuestEmail(email: string | null | undefined): void {
    if (!email) {
      return;
    }

    this.suppressedGuestEmails.update((current) => new Set(current).add(email.toLowerCase()));
  }

  /** Lets group reconciliation invite these removed group guests again, for a group's Add all. */
  public unsuppressGuestEmails(emails: readonly string[]): void {
    const restored = new Set(emails.map((email) => email.toLowerCase()));
    this.suppressedGuestEmails.update((current) => new Set([...current].filter((email) => !restored.has(email))));
  }

  public isSectionValid(section: MeetingComposerSectionId): boolean {
    const form = this.form();

    if (this.isOccurrenceEdit()) {
      return this.isOccurrenceSectionValid(section);
    }

    switch (section) {
      case 'details-access':
        return !!(
          form.get('title')?.value &&
          form.get('title')?.valid &&
          form.get('meeting_type')?.value &&
          form.get('meeting_type')?.valid &&
          form.get('visibility')?.valid &&
          form.get('restricted')?.valid &&
          // Optional field, so `?? true` rather than `.valid`: absent means nothing to block on. Only a
          // hand-typed organizer email can fail it, and the error only renders in manual-entry mode.
          (form.get('ownerEmail')?.valid ?? true)
        );

      case 'date-schedule':
        return !!(
          form.get('startDate')?.value &&
          form.get('startTime')?.value &&
          form.get('timezone')?.value &&
          form.get('startDate')?.valid &&
          form.get('startTime')?.valid &&
          form.get('duration')?.valid &&
          form.get('customDuration')?.valid &&
          // Same `invalid ?? true` shape as the reminder controls below: an out-of-range stored value
          // (min 10 / max 60) fails whole-form validity, so this section has to be the one that says so.
          // Edit mode reaches it — the API, PCC and Zoom all accept early-join values outside our range,
          // and `populateFormWithMeetingData` patches whatever is stored verbatim.
          !(form.get('early_join_time_minutes')?.invalid ?? true) &&
          !form.errors?.['futureDateTime'] &&
          // Same reason as the two checks around it: a group-level error, so without this the section
          // reports complete while Save stays disabled for a reason nothing on screen explains.
          !form.errors?.['zoomExpiryHorizon'] &&
          // recurrenceMatchesStartDateValidator is a group-level cross-field validator -- it sets
          // form.errors, not startDate/startTime's own .valid, so without this the section could
          // report complete while Save stayed disabled for a reason nothing on screen explained
          // (linuxfoundation/lfx-self-serve#6641 review -- Greptile, Copilot).
          !form.errors?.['recurrenceStartDateMismatch']
        );

      case 'platform-features':
        // Reminder controls use `invalid ?? true` (not `.valid`) because a disabled control (toggle off,
        // or minutes locked at the 24h max) reports valid === false and would wrongly block the section;
        // the ?? true fallback still fails closed if the controls are ever missing from the form.
        return (form.get('platform')?.valid ?? false) && !(form.get('reminderHours')?.invalid ?? true) && !(form.get('reminderMinutes')?.invalid ?? true);

      case 'agenda-resources':
        // `description` carries `maxLength(MEETING_AGENDA_MAX_LENGTH)`. The template's `maxlength`
        // attribute only constrains typing, so an over-cap agenda still arrives two ways: a stored one
        // in edit mode, and an AI generation that came back long. Either kills whole-form validity, so
        // without this the organizer gets a dead Save button and nothing pointing at the cause.
        return !(form.get('description')?.invalid ?? true);

      case 'guests':
        // Guests are a list, not a form, so this owns no control validity. The one thing it can report
        // is a group selection the composer could not honour: `syncCommitteeMembers` buffers the members
        // while the saved list is loading or has failed, and until that buffer drains the meeting would
        // save with the group attached and none of its members invited. Reported here so the block has
        // a section to point at — the rail dot and the compact badge are the only thing telling the
        // organizer which of five sections a disabled Save belongs to. The group context lookup lands in
        // the same field and fails the same way to the eye — a committees control that carries nothing —
        // so it reports here too rather than leaving that block without a section.
        return !this.hasUnreconciledGroupSelection() && !this.committeeContextUnresolved();

      default:
        return false;
    }
  }

  /**
   * Whether a section should be flagged as blocking save, for both the rail's dots and the compact badge.
   * @description Single rule so the two surfaces can't drift. Create mode only counts sections already
   * visited — flagging one the stepper hasn't reached yet would report the form as broken before it has
   * been filled. Edit mode drops that gate: every section is reachable from the start and Save is gated
   * on all of them, so an unvisited invalid one is exactly the case where the organizer has no other way
   * to find out why Save is disabled. An edit whose meeting hasn't arrived is excluded — that form is
   * empty because of the fetch, not because of anything the organizer did. Callers must read `revision`
   * themselves: this is a plain method, so it carries no reactive dependency of its own.
   *
   * `section.required` is deliberately not consulted. Save is gated on whole-form validity, and an
   * optional section can still hold an invalid control — `platform-features` is the live case, since
   * its reminder inputs carry validators and are enabled in edit mode. Skipping optional sections here
   * is what previously left a disabled Save button with nothing on screen explaining it. `isSectionValid`
   * covers every control that carries a validator, so `form.valid === false` always flags some section.
   * `guests` owns no validated control, and nags for one thing only: a group selection still waiting on
   * the saved guest list. That case blocks save without invalidating any control, so without it the
   * organizer would get a disabled Save and five clean sections.
   */
  public sectionNeedsAttention(section: MeetingComposerSection, visitedSections: ReadonlySet<MeetingComposerSectionId>): boolean {
    const needsHydration = this.needsHydration();

    if (needsHydration && !this.meeting()) {
      return false;
    }

    return (needsHydration || visitedSections.has(section.id)) && !this.isSectionValid(section.id);
  }

  /**
   * Index of the first section create mode must not advance past, or the section count when none blocks.
   * @description One rule for two surfaces. The rail locked later sections behind an incomplete
   * required one while the footer's Next kept walking straight through them, so the lock was a
   * suggestion: turning on YouTube auto-upload from Platform & features adds a title-length
   * validator that invalidates Details & access behind the organizer's back, and Next still moved
   * on. Callers must read `revision` themselves — this is a plain method and carries no reactive
   * dependency of its own.
   */
  public sectionAdvanceLimit(): number {
    const sections = this.visibleSections();
    const blocking = sections.findIndex((section) => section.required && !this.isSectionValid(section.id));

    return blocking === -1 ? sections.length : blocking;
  }

  /**
   * Whether the form as it stands may be saved, before any touched-marking.
   * @description Whole-form validity for a series edit or a create. An occurrence edit asks only its own
   * sections: the hidden series-level controls are never sent, so a stored value they reject — a legacy
   * `None` meeting type, an early-join window outside today's range — must not hold the occurrence's Save
   * hostage behind a control the organizer cannot see. It also stays closed until something has changed —
   * an occurrence field, or a pending occurrence-scoped guest change — because upstream stores every occurrence
   * update as an override of the series, even an identical one.
   * Closed for the duration of {@link guestsLoading} too: a save that lands mid-fetch would submit
   * whatever partial or stale guest state is on the form right now, silently dropping the rest.
   * Callers must read `revision` themselves — this is a plain method.
   */
  public isSavable(): boolean {
    if (this.guestsLoading()) {
      return false;
    }

    if (this.isOccurrenceEdit()) {
      return (
        !!this.occurrence() &&
        this.visibleSections().every((section) => this.isSectionValid(section.id)) &&
        (this.occurrenceHasChanges() || this.hasRegistrantUpdates())
      );
    }

    // A series edit stays closed until something differs from what was loaded — saving an untouched
    // meeting still sends upstream a full update, and with it the update emails to every registrant.
    return this.form().valid && (!this.isEditMode() || this.hasSeriesChanges());
  }

  /**
   * Whether a series edit differs from the meeting it was opened on.
   * @description Diffs the update payload rather than control dirtiness: hydration patches, the duration
   * pair and the group picker all write controls without the organizer doing anything, while the payload
   * is exactly what Save would send. `project_uid` is left out because it follows the ambient project
   * context, which can settle after the snapshot. Pending guest, attachment and link work counts too —
   * those live outside the payload and are saved alongside it.
   */
  public hasSeriesChanges(): boolean {
    const snapshot = this.savedSnapshot();

    if (!this.isEditMode() || this.isOccurrenceEdit() || snapshot === null) {
      return false;
    }

    return this.hasPendingDependentWork() || this.serializeMeetingData() !== snapshot;
  }

  /** Whether the occurrence form differs from the occurrence it was opened on. Always false outside an occurrence edit. */
  public occurrenceHasChanges(): boolean {
    const occurrence = this.occurrence();

    if (!this.isOccurrenceEdit() || !occurrence) {
      return false;
    }

    const payload = this.prepareOccurrenceData(occurrence);

    return (
      payload.title !== undefined ||
      payload.description !== undefined ||
      payload.duration !== this.occurrenceBaselineDuration(occurrence) ||
      new Date(payload.start_time).getTime() !== new Date(occurrence.start_time).getTime()
    );
  }

  /**
   * Re-runs the hydrating fetch after a failure, so retrying doesn't mean reopening the composer.
   * @description Edit and duplicate only (see {@link needsHydration}): `meetingId` is also set by a
   * successful create, and re-fetching there would hydrate a create form from the meeting it just saved.
   * The two fetches are independent, so a guest list that arrived fine isn't thrown away here; a
   * guests-only failure has {@link retryLoadGuests}, since the meeting-level error state this one backs
   * never renders for it.
   */
  public retryLoadMeeting(): void {
    // `denied` never retries: the 403 that produced it will produce it again, and the drawer
    // doesn't render the action for it. Guarded here too so a caller can't route around that.
    if (!this.needsHydration() || this.loading() || this.meetingLoadFailure() === 'denied') {
      return;
    }

    if (this.mode() === 'duplicate') {
      const source = this.duplicateSource();
      if (source) {
        this.loadDuplicateSource(source);
      }
      return;
    }

    const meetingUid = this.meetingId();
    if (!meetingUid) {
      return;
    }

    this.loadMeeting(meetingUid);

    if (this.guestsLoadFailed()) {
      this.loadGuests(meetingUid);
    }
  }

  /**
   * Re-runs the guest fetch after a guests-only failure.
   * @description The meeting itself loaded, so {@link retryLoadMeeting}'s banner never appears and its
   * piggybacked guest retry is unreachable. Without a retry of its own the failure is terminal for the
   * open: the buffered group members in {@link hasUnreconciledGroupSelection} have nothing to drain
   * into, so the organizer's only way out is to close the composer and lose the rest of their edit.
   *
   * Edit and duplicate only, on the same reasoning as {@link retryLoadMeeting}: `meetingId` is also set
   * by a successful create, where there is no saved roster to fetch. `guestsLoading` is deliberately not
   * guarded against — `loadGuests` stamps each fetch with a generation and drops the superseded one.
   */
  public retryLoadGuests(): void {
    const meetingUid = this.meetingId();

    if (!this.needsHydration() || !meetingUid) {
      return;
    }

    this.loadGuests(meetingUid);
  }

  /**
   * Reopens the composer fresh after a {@link saveConflict}, discarding the organizer's edits on their
   * explicit choice.
   * @description Not `window.location.reload()`: the composer's edit deep link (`MeetingComposerRouteComponent`)
   * immediately `replaceUrl`s the address bar to the meetings list, so a real page reload would land there,
   * not back in the composer -- it would close the editor instead of showing the latest version as promised.
   * Re-`open()`ing with a shallow copy of the current context instead goes through the exact in-app path
   * every other open of this composer does: the host's own subscription on `composer.context()` calls
   * `initialize()` again, which re-fetches the meeting and resets the form (participants, committees, parsed
   * recurrence, attachments, and `saveConflict` itself, all included) -- the copy only exists to give the
   * signal a new reference to notice, since the context's own field values haven't changed.
   * "Re-fetches" depends on `MeetingService.updateMeeting`/`updateOccurrence` evicting the meeting detail
   * cache on the failed write that set `saveConflict` in the first place -- without that, this reopen would
   * hit the cache within its short TTL and rebuild the form from the same pre-conflict payload.
   * A no-op if the composer isn't open or a save is in flight: reinitializing mid-save would reset the very
   * state `submit()`'s in-flight attachment/registrant writes are reading, same reasoning as disabling Save.
   */
  public reloadAfterConflict(): void {
    if (this.submitting()) {
      return;
    }

    const context = this.composer.context();
    if (context) {
      this.composer.open({ ...context });
    }
  }

  /**
   * Re-runs the opening group-context lookup after a failure.
   * @description The only way out of {@link committeeContextFailed}, which is otherwise terminal for the
   * open: the composer was opened from a group, and nothing else in either surface fetches it.
   */
  public retryLoadCommitteeContext(): void {
    const committeeUid = this.committeeContextUid();

    if (!committeeUid || this.committeeContextLoading()) {
      return;
    }

    this.loadCommitteeContext(committeeUid);
  }

  /** A null report invalidates in-flight coverage; a successful roster records its full group/filter selection. */
  public setResolvedCommitteeUids(uids: string[] | null): void {
    if (uids === null) {
      this.committeeMembersPending.set(true);
      return;
    }
    this.resolvedCommitteeUids.set(uids);
    this.resolvedCommitteeSelectionKey.set(getMeetingCommitteeSelectionKey(this.form().getRawValue().committees));
    this.committeeMembersPending.set(false);
  }

  /** Marks the whole form touched so validation messages surface; returns whether submit may proceed. */
  public validateForSubmit(): boolean {
    // An edit whose fetch failed has a form full of defaults, not of the stored meeting. Saving it
    // would be a silent overwrite, and there is nothing to mark touched that would explain that.
    if (!this.isHydrated()) {
      return false;
    }

    // Nothing to mark touched here either: the group is on the form and looks accepted, and the members
    // it stands for are held in a buffer no control knows about. Saving would store the committee and
    // invite none of its members, which is the one failure the organizer cannot see afterwards.
    // `isSectionValid('guests')` carries the same answer, so the rail names the section.
    if (this.hasUnreconciledGroupSelection()) {
      return false;
    }

    // The create was opened from a group, and that group is not on the form: either the lookup is still
    // running or it failed and was never retried. Both save an unscoped meeting under a name that reads
    // like the group's, which no later edit surfaces as wrong.
    if (this.committeeContextUnresolved()) {
      return false;
    }

    const form = this.form();
    markMeetingFormForValidation(form);

    // `markAsTouched`/`markAsDirty` emit on neither `valueChanges` nor `statusChanges`, so the bump has
    // to be explicit for anything reading control state through `revision`.
    this.revision.update((value) => value + 1);

    return this.isSavable();
  }

  /**
   * Saves the meeting plus its pending attachment and registrant operations.
   * Emits the created meeting in create mode and `null` in edit mode. Completes without emitting when
   * the request fails (the error toast is raised here) or when the save outlived its open — callers
   * rely on that silence to skip their success toast and their close of a composer they no longer own.
   */
  public submit(): Observable<Meeting | null> {
    if (this.isOccurrenceEdit()) {
      return this.submitOccurrence();
    }

    const generation = this.generation;
    const wasEditMode = this.isEditMode();
    const hadDependentWork = this.hasPendingDependentWork();
    const meetingData = this.prepareMeetingData();

    if (!meetingData.project_uid) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Project is required. Please select a project before saving.',
      });
      return EMPTY;
    }

    this.submitting.set(true);
    // Clear a conflict banner left over from a previous failed attempt: the organizer chose to retry
    // rather than reload, so the stale warning must not keep offering Reload while this new save is
    // itself in flight (that button is also guarded on submitting(), but this is the real fix --
    // there is no reason for the old banner to survive a deliberate retry).
    this.saveConflict.set(false);
    const existingMeetingId = this.meetingId();
    const save$: Observable<Meeting | null> =
      this.isEditMode() && existingMeetingId
        ? this.meetingService.updateMeeting(existingMeetingId, meetingData as UpdateMeetingRequest).pipe(map(() => null))
        : this.meetingService.createMeeting(meetingData as CreateMeetingRequest).pipe(map((meeting) => meeting));

    return save$.pipe(
      switchMap((meeting) => {
        // The save can only be cancelled upstream, so it keeps running after a close+reopen. Everything
        // below reads and writes live composer state, which by now belongs to a different meeting.
        if (generation !== this.generation) {
          if (hadDependentWork) {
            this.messageService.add({
              severity: 'warn',
              summary: 'Partially saved',
              detail: 'An earlier meeting was saved, but its guests and resources were not attached because the composer moved on.',
            });
          }

          return EMPTY;
        }

        // `existingMeetingId` is only the same meeting as `meeting` in edit mode (an update) — in
        // duplicate mode it's the *source* meeting's id, left over from hydrating the guest list, and
        // falling back to it here would attach this save's pending guests/attachments to that other
        // meeting instead of treating a missing id as the no-id case below.
        const meetingId = meeting?.id ?? (wasEditMode ? existingMeetingId : undefined);
        if (!meetingId) {
          // Create succeeded but returned no id, so pending attachments and registrants have nothing to
          // attach to. Still emit: leaving the composer open with no id to save against invites a
          // duplicate create.
          if (hadDependentWork) {
            this.messageService.add({
              severity: 'warn',
              summary: 'Partially saved',
              detail: 'The meeting was saved, but guests and resources could not be attached. Open the meeting from the list to add them.',
            });
          }

          return of(meeting);
        }

        this.meetingId.set(meetingId);

        return forkJoin({
          attachments: this.processAttachmentOperations(meetingId),
          registrants: this.processRegistrantOperations(meetingId),
        }).pipe(
          switchMap((results) => {
            // The composer can move on while these requests are in flight. Emitting then would close that
            // open with a toast for the old meeting, so this branch never returns the meeting. What it
            // does still owe the organizer is the bad news: guests and resources that failed to save are
            // failures either way, and swallowing them meant a meeting quietly missing half its invitees.
            // The wording says which meeting, since the drawer on screen is now a different one.
            if (generation !== this.generation) {
              this.reportStaleDependentResults(results.attachments, results.registrants, wasEditMode);

              return EMPTY;
            }

            this.reportDependentResults(results.attachments, results.registrants, wasEditMode);

            return of(meeting);
          })
        );
      }),
      catchError((error: unknown) => {
        console.error('Error saving meeting:', error);
        const isStale = generation !== this.generation;

        // Only a same-open edit conflict gets the reload prompt: a stale save is for a meeting the
        // organizer has already moved on from (reloading would discard the *new* one they're on now,
        // not recover the old one), and a 409 on create means something else entirely (the meeting
        // already exists), not a version conflict this composer can resolve by reloading.
        if (!isStale && wasEditMode && error instanceof HttpErrorResponse && (error.status === 409 || error.status === 412)) {
          this.saveConflict.set(true);
          return EMPTY;
        }

        // A stale failure still gets reported, but worded so the user doesn't read it as their current
        // draft failing and hit Save again — that would duplicate the meeting.
        const pastVerb = wasEditMode ? 'updated' : 'created';
        const verb = wasEditMode ? 'update' : 'create';
        // The meetings API refuses a start beyond Zoom's 12-month expiry. It is the one 400 here that tells the
        // organizer exactly what to change, so say it rather than the generic retry text (PCC-1739). An edit is
        // measured from the meeting's last start, not from today, so the API's own sentence (which carries the
        // reference date) is shown, with the shared text as a fallback. Not shown for a stale save, which is no
        // longer their draft.
        const apiDetail = error instanceof HttpErrorResponse ? getHttpErrorDetail(error, '') : '';
        const isZoomExpiry = !isStale && error instanceof HttpErrorResponse && error.status === 400 && isZoomExpiryRefusal(apiDetail);
        let detail = `Failed to ${verb} meeting. Please try again.`;
        if (isStale) {
          detail = `An earlier meeting could not be ${pastVerb}. Your current draft is unaffected.`;
        } else if (isZoomExpiry) {
          detail = apiDetail || ZOOM_EXPIRY_MESSAGE;
        } else if (wasEditMode) {
          // Any other refusal on an edit that names its reason (a time zone change that would discard later
          // changes, a recurrence that doesn't match the start date): retrying the same change would only fail
          // again (PCC-1700). A create keeps the generic line, as before.
          detail = this.saveFailureDetail(error, detail);
        }
        this.messageService.add({ severity: 'error', summary: 'Error', detail });
        return EMPTY;
      }),
      finalize(() => {
        if (generation === this.generation) {
          this.submitting.set(false);
        }
      }),
      take(1)
    );
  }

  /**
   * Switches the organizer picker to hand-typed name/email.
   * @description The search pool is the committee-member directory Invite Guests uses, so manual entry
   * is what covers anyone outside it — an external organizer, say. Any lingering username is dropped on
   * the first manual edit (see `wireFormSubscriptions`), not here, so switching modes without typing
   * anything stays side-effect free and still saves as "unchanged".
   */
  public switchToOwnerManualEntry(): void {
    this.ownerManualEntry.set(true);
  }

  /** Returns the organizer picker to directory search, discarding an invalid hand-typed email. */
  public backToOwnerSearch(): void {
    // An invalid manual email would keep gating the section invisibly after the switch: its error
    // message only renders in manual mode, and the remounted search box is a separate control that
    // cannot edit `ownerEmail`. A typed name stays — name-only owners are valid upstream — and remains
    // visible and clearable through the picker's own display value.
    const ownerEmailControl = this.form().get('ownerEmail');
    if (ownerEmailControl?.invalid) {
      ownerEmailControl.setValue(null);
    }

    this.ownerManualEntry.set(false);
  }

  /**
   * Clears the organizer picker, reverting to the stored owner when there is one.
   * @description On an edit with a saved organizer, "clearing" restores it rather than emptying the
   * field: upstream has no owner-removal path, so once an owner is saved there is no true empty state to
   * revert to. Without one (create, or an edit whose owner was never set) this empties all three
   * controls, and the save omits the `owner` key either way.
   */
  public revertOwnerToSaved(): void {
    const form = this.form();
    const saved = this.hydratedOwner();

    // Also the manual-entry mode's only clear affordance (no autocomplete there, so no in-field cross),
    // so flip the mode *before* patching. The manual-edit guard in `wireFormSubscriptions` only drops
    // `ownerUsername` while `ownerManualEntry()` is true; patching name and email first would make it
    // read this programmatic revert as a hand edit and wipe the username it just restored.
    this.ownerManualEntry.set(false);
    form.get('ownerUsername')?.setValue(saved?.username || null);
    form.get('ownerName')?.setValue(saved?.name || null);
    form.get('ownerEmail')?.setValue(saved?.email || null);
  }

  public deleteAttachment(attachmentId: string): void {
    this.pendingAttachmentDeletions.update((current) => [...current, attachmentId]);
  }

  public undoDeleteAttachment(attachmentId: string): void {
    this.pendingAttachmentDeletions.update((current) => current.filter((id) => id !== attachmentId));
  }

  /** A link removed from the form still has an attachment upstream; queue it for deletion on save. */
  public deleteLinkAttachment(attachmentId: string): void {
    this.pendingAttachmentDeletions.update((current) => [...current, attachmentId]);
  }

  /** Recurrence the current form state would submit — for read-only summaries such as the preview. */
  public recurrencePayload(): MeetingRecurrence | null {
    return this.buildRecurrencePayload(this.form().getRawValue());
  }

  /**
   * Writes a duration in minutes across the chip control and its custom companion.
   * @description Duration lives in two controls, so every writer outside Date & Schedule — the agenda
   * template estimate, the AI estimate, the quick create prefill — has to set both or leave the pair
   * inconsistent. Values off the chip scale land in `customDuration` and mark it touched, so its
   * range error is visible rather than silently deadening submit.
   */
  public setDuration(minutes: number): void {
    const isChipValue = MEETING_DURATION_CHIP_OPTIONS.some((option) => option.value === minutes);
    const form = this.form();

    // The mark sits with the writes rather than after them purely for reading order: it needs no
    // `revision` bump of its own, since the `setValue` calls below bump it in the same synchronous task
    // and change detection reads `touched` only once that task has finished.
    if (!isChipValue) {
      form.get('customDuration')?.markAsTouched();
    }

    form.get('duration')?.setValue(isChipValue ? minutes : 'custom');
    form.get('customDuration')?.setValue(isChipValue ? null : minutes);
  }

  /**
   * Reconciles the guest list against the members of the currently selected groups.
   * @description Members already invited keep their saved state so they aren't deleted and re-created,
   * members that dropped out of every selected group are queued for deletion, and the rest are added.
   * Lives here rather than in the Guests section because the quick create dialog selects groups too.
   */
  public syncCommitteeMembers(members: CommitteeMember[]): void {
    // A failed guest load leaves `guests()` empty while the meeting still has saved registrants
    // upstream. Reconciling against that empty list reads every group member as uninvited and queues
    // them as `state: 'new'`, so saving would re-invite people who are already registered. Skip the
    // pass entirely until a retry populates the list — the section already surfaces the failure and
    // offers "Try again", and the group selection is re-applied once that succeeds.
    //
    // Buffer rather than drop: the banner is up for as long as the organizer keeps working, and the
    // groups they pick while it is up are the ones the retry has to reconcile. Returning without
    // replacing the snapshot would replay whichever selection happened to be in flight when the load
    // failed — inviting members of a group they have since dropped, and omitting the one they added.
    if (this.guestsLoadFailed()) {
      // Duplicate mode promises an empty-list fallback for a failed guest load (the composer still
      // opens, with an inline notice, rather than dead-ending) — see `loadDuplicateSource` and
      // `composer-guests-redesign.component.html`'s unavailable-vs-retry split. Buffering here instead
      // would hold the group selection until a retry the organizer may never click, leaving
      // `hasUnreconciledGroupSelection` stuck and Save/Duplicate disabled with no way out. Edit mode has
      // no such fallback — a failed edit-mode load always has a real saved roster to retry against — so
      // it keeps buffering below.
      if (this.mode() === 'duplicate') {
        this.reconcileCommitteeMembers(members);
        return;
      }

      this.deferredCommitteeMembers.set(members);
      return;
    }

    // Same hazard one step earlier: mid-flight, `guests()` is still empty but nothing has failed yet,
    // so every group member reads as uninvited and is queued as `state: 'new'`. `mergeLoadedGuests`
    // drops those rows once the fetch lands, but a save that beats the fetch would re-invite people
    // who are already registered. Hold the snapshot instead and reconcile against the real list.
    if (this.guestsLoading()) {
      this.deferredCommitteeMembers.set(members);
      return;
    }

    this.reconcileCommitteeMembers(members);
  }

  /** Fields shared by every locally-added guest; `created_at` / `updated_at` are stamped upstream. */
  public newGuestDefaults(): MeetingRegistrantWithState {
    return {
      uid: '',
      meeting_id: this.meetingId() ?? '',
      // An occurrence edit invites to that occurrence alone; everywhere else a new guest covers every occurrence.
      occurrence_id: this.isOccurrenceEdit() ? (this.occurrence()?.occurrence_id ?? this.occurrenceId()) : null,
      email: '',
      first_name: '',
      last_name: '',
      job_title: null,
      org_name: null,
      host: false,
      org_is_member: false,
      org_is_project_member: false,
      avatar_url: null,
      username: null,
      linkedin_profile: null,
      created_at: '',
      updated_at: '',
      type: 'direct',
      invite_accepted: null,
      attended: null,
      state: 'new',
      tempId: generateTempId(),
    };
  }

  /**
   * Minutes the form currently resolves to, whichever of the two duration controls holds it.
   * @description `customDuration` starts out as an empty string and holds whatever the numeric input
   * produces, so it is coerced rather than cast.
   */
  public effectiveDuration(): number | null {
    const duration = this.form().get('duration')?.value as number | 'custom' | null;

    if (duration !== 'custom') {
      return duration ?? null;
    }

    const customDuration = Number(this.form().get('customDuration')?.value);

    return Number.isFinite(customDuration) && customDuration > 0 ? customDuration : null;
  }

  /**
   * The reconciliation itself, with the "is the guest list trustworthy yet" guards already answered.
   * @description Split out so the deferred replay can run it directly: `take(1)` hands the loaded
   * guests to the subscriber before it completes, so `finalize` has not yet flipped `guestsLoading`
   * back to false and `syncCommitteeMembers` would defer the same snapshot forever.
   */
  private reconcileCommitteeMembers(members: CommitteeMember[]): void {
    const memberByEmail = new Map<string, CommitteeMember>();
    members.forEach((member) => {
      if (member.email) {
        memberByEmail.set(member.email.toLowerCase(), member);
      }
    });

    const suppressed = this.suppressedGuestEmails();

    this.updateGuests((current) => {
      const reconciled = current.reduce<MeetingRegistrantWithState[]>((kept, guest) => {
        if (guest.type !== 'committee') {
          kept.push(guest);
          return kept;
        }

        const email = guest.email?.toLowerCase() ?? '';
        const member = memberByEmail.get(email);
        if (member) {
          memberByEmail.delete(email);
          // Reconciliation has to be idempotent: a guest queued for deletion because they left every
          // selected group is restored when they turn up in one again. A guest the organizer removed by
          // hand is suppressed, so their deletion survives re-emission.
          const restore = guest.state === 'deleted' && !suppressed.has(email);
          // Re-read the attribution off the member the *current* selection emitted, but only for a row
          // that has not been written yet. Someone who belongs to two groups matches here after the
          // group that first added them is deselected, and keeping an unsaved row verbatim would carry
          // that group's `committee_uid` into the create write — where `resolveRegistrantCommitteeUids`
          // strips a UID no longer attached to the meeting and the guest lands as `direct`, losing
          // attribution outright.
          //
          // A saved row is left exactly as upstream stored it, because no write here can change what
          // it says: `setGuests` queues an update only for a `'modified'` guest, and even then
          // `UpdateMeetingRegistrantRequest` carries no `committee_uid` — `MeetingController` strips
          // one that arrives anyway, and re-attribution is one-way by upstream design (see the
          // `UpdateMeetingRegistrantRequest` contract note in `meeting.interface.ts`). Overwriting the
          // attribution locally would only make the "via <group>" chip claim a move that never reaches
          // the API and disappears on the next load. Re-attributing a saved guest means removing and
          // re-adding them.
          // A restored guest keeps a host or attendance change made before they were queued for deletion, so it
          // has to stay `modified` for `setGuests` to queue the update; `originalData` is the saved copy.
          const original = guest.originalData;
          const changed = !!original && (!!guest.host !== !!original.host || (guest.attendance === 'optional') !== (original.attendance === 'optional'));
          const restoredState = changed ? ('modified' as const) : ('existing' as const);

          kept.push({
            ...guest,
            ...(guest.state === 'new' ? this.groupAttribution(member) : {}),
            ...(restore ? { state: restoredState } : {}),
          });
          return kept;
        }

        if (guest.state !== 'new') {
          kept.push({ ...guest, state: 'deleted' });
        }

        return kept;
      }, []);

      const invited = new Set(reconciled.filter((guest) => guest.state !== 'deleted').map((guest) => guest.email?.toLowerCase() ?? ''));

      // Whatever is left in the map is a member nobody has invited or explicitly removed yet.
      const additions = Array.from(memberByEmail.values())
        .filter((member) => {
          const email = member.email?.toLowerCase() ?? '';
          return !invited.has(email) && !suppressed.has(email);
        })
        .map((member) => this.toGroupGuest(member));

      return [...reconciled, ...additions];
    });
  }

  private toGroupGuest(member: CommitteeMember): MeetingRegistrantWithState {
    return {
      ...this.newGuestDefaults(),
      email: member.email,
      first_name: member.first_name,
      last_name: member.last_name,
      job_title: member.job_title || null,
      org_name: isNoCompanyOrganization(member.organization) ? null : member.organization?.name || null,
      username: member.username || null,
      linkedin_profile: member.linkedin_profile || null,
      type: 'committee',
      ...this.groupAttribution(member),
    };
  }

  /**
   * The four fields that say which group a guest came in through.
   *
   * Shared by the add path and the re-match path in `reconcileCommitteeMembers` so an unsaved guest who
   * moves between two selected groups ends up with exactly the attribution a freshly added one would get.
   *
   * This repairs the *pending* write only, and the re-match path applies it to `'new'` rows alone for
   * that reason. An already-saved registrant keeps whatever upstream stored, because the edit endpoint
   * deliberately refuses to carry attribution:
   * `UpdateMeetingRegistrantRequest` declares no `committee_uid` and `MeetingController` strips one
   * that arrives anyway, so `PUT` cannot route around the meeting-scoped allowlist the create path
   * enforces. Re-attributing a saved guest means removing and re-adding them.
   */
  private groupAttribution(
    member: CommitteeMember
  ): Pick<MeetingRegistrantWithState, 'committee_uid' | 'committee_name' | 'committee_role' | 'committee_voting_status'> {
    return {
      committee_uid: member.committee_uid,
      committee_name: member.committee_name,
      committee_role: member.role?.name || null,
      committee_voting_status: member.voting?.status || null,
    };
  }

  // Private initializer functions

  private createMeetingFormGroup(): FormGroup {
    return new FormGroup(
      {
        meeting_type: new FormControl('', [Validators.required]),
        // No default: the organizer has to choose both, so neither is saved without a conscious pick.
        visibility: new FormControl<MeetingVisibility | null>(null, [Validators.required]),
        restricted: new FormControl<boolean | null>(null, [Validators.required]),

        title: new FormControl('', [Validators.required]),
        // Optional meeting organizer (owner). No profile_picture control — `UserSearchResult` carries no
        // avatar; upstream keeps the stored one as long as the `owner` key is omitted from the payload.
        ownerUsername: new FormControl<string | null>(null),
        ownerName: new FormControl<string | null>(null),
        ownerEmail: new FormControl<string | null>(null, [Validators.email]),
        description: new FormControl('', [Validators.maxLength(MEETING_AGENDA_MAX_LENGTH)]),
        // Deliberately carries no validator, and must stay that way. `aiPrompt` is a scratch field
        // that never reaches the save payload, but it lives in the group `validateForSubmit()` reads,
        // so a validator here would block the meeting from saving over a value the meeting doesn't
        // even carry — with the Save button still enabled and no error UI to explain it. The cap is
        // enforced where it can't do that damage: a native `maxlength` attribute on the textarea
        // (see `TextareaComponent.maxlength`, bound as `[attr.maxlength]` precisely so it does not
        // become a validator), and a server-side truncation in `MeetingController.readPromptField`.
        aiPrompt: new FormControl(''),
        // When the meeting happens is the organizer's call, never ours: a seeded date or time reads as an
        // answer already given, and the one that gets shipped by accident is the one nobody looked at. They
        // stay empty on a new meeting and required, so the composer asks for them. Timezone is the
        // exception: `initialize()` preselects the browser's own zone on create, since that is a fact
        // about the organizer rather than a guess about the meeting.
        startDate: new FormControl<Date | null>(null, [Validators.required]),
        // `timeFormatValidator` is what stops a free-typed time from saving blank. The picker's
        // blur handler returns unconvertible input unchanged (`TimePicker.convertTimeFormat`), so a
        // value like "13:99 PM" survives `Validators.required`; `combineDateTime` then returns ''
        // and `futureDateTimeValidator` reads that as nothing to check, leaving Create enabled and
        // posting an empty `start_time`. Same guard, and same reason, as the newsletter schedule
        // form (`newsletter-manage.component.ts`). The error is rendered in Date & Schedule, so
        // this validator cannot block the save silently.
        startTime: new FormControl('', [Validators.required, timeFormatValidator()]),
        duration: new FormControl(DEFAULT_DURATION, [Validators.required]),
        customDuration: new FormControl(''),
        timezone: new FormControl('', [Validators.required]),
        early_join_time_minutes: new FormControl(DEFAULT_EARLY_JOIN_TIME, [Validators.min(MIN_EARLY_JOIN_TIME), Validators.max(MAX_EARLY_JOIN_TIME)]),
        isRecurring: new FormControl(false),
        recurrenceType: new FormControl('none'),
        patternTypeUI: new FormControl('weekly'),
        recurrence: new FormGroup({
          type: new FormControl(null),
          repeat_interval: new FormControl(1),
          weekly_days: new FormControl(null),
          monthly_day: new FormControl(null),
          monthly_week: new FormControl(null),
          monthly_week_day: new FormControl(null),
          end_date_time: new FormControl(null),
          end_times: new FormControl(null),
          // UI helper controls
          monthlyTypeUI: new FormControl('dayOfMonth'),
          endTypeUI: new FormControl('never'),
        }),

        platform: new FormControl(DEFAULT_MEETING_TOOL, [Validators.required]),
        recording_enabled: new FormControl(false),
        transcript_enabled: new FormControl({ value: false, disabled: true }),
        youtube_upload_enabled: new FormControl({ value: false, disabled: true }),
        show_meeting_attendees: new FormControl(false),
        zoom_ai_enabled: new FormControl(false),
        require_ai_summary_approval: new FormControl(false),
        artifact_visibility: new FormControl(DEFAULT_ARTIFACT_VISIBILITY),
        // Only ever rendered by `lfx-meeting-committee-manager`, which both composer surfaces mount and
        // which binds this name unconditionally once a group is linked on a public meeting. It has to
        // exist in the group whether or not that block is on screen: `lfx-select` binds through
        // `formControlName`, so a missing control throws rather than degrading.
        cancel_on_committee_removal: new FormControl(CancelOnCommitteeRemoval.INHERIT),
        auto_email_reminder_enabled: new FormControl(false),
        reminderHours: new FormControl({ value: DEFAULT_EMAIL_REMINDER_HOURS, disabled: true }, [
          Validators.required,
          Validators.pattern(/^\d+$/),
          Validators.min(MIN_EMAIL_REMINDER_HOURS),
          Validators.max(MAX_EMAIL_REMINDER_HOURS),
        ]),
        reminderMinutes: new FormControl({ value: DEFAULT_EMAIL_REMINDER_MINUTES, disabled: true }, [
          Validators.required,
          Validators.pattern(/^\d+$/),
          Validators.min(MIN_EMAIL_REMINDER_MINUTES),
          Validators.max(MAX_EMAIL_REMINDER_MINUTES),
        ]),

        attachments: new FormControl<PendingAttachment[]>([]),
        important_links: new FormArray([]),
        committees: new FormControl([]),
      },
      // recurrenceMatchesStartDateValidator here covers create, where updateFormValidator() (the
      // edit-mode hydration path) never runs; that path replaces this whole array via
      // setValidators() and re-adds it unconditionally for anything but an occurrence edit, so this
      // initial copy only has to cover create. The default resolver (raw `startDate` control) is
      // correct here: GH-4944's next-occurrence stand-in only exists once edit-mode hydration has
      // populated it, so there is nothing to substitute yet on a create. Using
      // effectiveStartDateForRecurrenceCheck here instead would throw -- this validator runs
      // synchronously as part of the `this.form` signal's own initializer, before originalStartTime,
      // seriesOriginStartTime, isEditMode and the other signals that method reads are assigned.
      { validators: [futureDateTimeValidator(), zoomExpiryHorizonValidator(), recurrenceMatchesStartDateValidator()] }
    );
  }

  private wireFormSubscriptions(appliesTypeDefaults: boolean): void {
    const form = this.form();

    this.formSubscriptions.add(form.valueChanges.subscribe(() => this.revision.update((value) => value + 1)));
    this.formSubscriptions.add(form.statusChanges.subscribe(() => this.revision.update((value) => value + 1)));

    // A real edit to committees (not hydration's silent `{ emitEvent: false }` patch) permanently
    // invalidates the resolved selection once it diverges from what was last reconciled, even if the
    // organizer edits their way back to that exact value afterward — reverting the filter is not the
    // same as never having changed it, and only a fresh `setResolvedCommitteeUids` call (a real roster
    // round trip) may clear the invalidation. Comparing against the live `resolvedCommitteeSelectionKey`
    // signal here, rather than caching our own last-seen baseline, avoids going stale the moment
    // hydration patches the control without emitting.
    const committeesControl = form.get('committees');
    if (committeesControl) {
      this.formSubscriptions.add(
        committeesControl.valueChanges.subscribe((committees) => {
          const resolvedKey = this.resolvedCommitteeSelectionKey();
          if (resolvedKey !== null && resolvedKey !== getMeetingCommitteeSelectionKey(committees)) {
            this.resolvedCommitteeSelectionKey.set(null);
          }
        })
      );
    }

    // Watch youtube_upload_enabled and enforce title length limit when enabled. Hydration patches
    // this control with `{ emitEvent: false }` (see populateFormWithMeetingData), so this subscription
    // never fires for an edit-mode load — populateFormWithMeetingData resyncs the validator directly
    // after that patch instead of relying on this valueChanges callback.
    const youtubeControl = form.get('youtube_upload_enabled');
    if (youtubeControl) {
      this.formSubscriptions.add(youtubeControl.valueChanges.subscribe((youtubeEnabled: boolean) => this.syncYoutubeTitleValidator(form, youtubeEnabled)));
    }

    // Owned here rather than by the Date & Schedule section: the host's `@switch` destroys that
    // section, so a section-scoped subscription would leave `customDuration` unvalidated whenever a
    // duration is written from elsewhere (a template or AI estimate applied in Agenda & Resources).
    const durationControl = form.get('duration');
    if (durationControl) {
      this.syncCustomDurationValidators(form, durationControl.value);
      this.formSubscriptions.add(durationControl.valueChanges.subscribe((value) => this.syncCustomDurationValidators(form, value)));
    }

    // A hand-edited name or email can no longer be tied to an LFID, so the first actual edit in manual
    // mode drops any username left over from a search pick or from hydration. Clearing on edit rather
    // than on the mode switch keeps an accidental "manual -> back to search" round trip a no-op:
    // `prepareOwnerData()` still sees the hydrated owner unchanged and omits the key. Wired here rather
    // than in the Details & Access section because `@switch` destroys that section on every section
    // change, which would take the subscription with it.
    const ownerNameControl = form.get('ownerName');
    const ownerEmailControl = form.get('ownerEmail');
    const ownerUsernameControl = form.get('ownerUsername');
    if (ownerNameControl && ownerEmailControl && ownerUsernameControl) {
      this.formSubscriptions.add(
        merge(ownerNameControl.valueChanges, ownerEmailControl.valueChanges).subscribe(() => {
          if (this.ownerManualEntry() && ownerUsernameControl.value) {
            ownerUsernameControl.setValue(null);
          }
        })
      );
    }

    // Selecting Board pre-selects private + restricted; switching away from it clears both back to the
    // form's unselected default, so the organizer makes their own choice for the new type. The user can
    // freely override visibility and restriction after the Board default is applied.
    //
    // Both create surfaces, so a board meeting is private whichever one the organizer used. Not edit
    // mode: hydration writes `meeting_type` like any other field, so the subscription would fire
    // mid-patch and overwrite the access settings the meeting was actually saved with.
    const meetingTypeControl = appliesTypeDefaults ? form.get('meeting_type') : null;
    if (meetingTypeControl) {
      let previousType = meetingTypeControl.value as string;
      this.formSubscriptions.add(
        meetingTypeControl.valueChanges.subscribe((currentType: string) => {
          if (currentType === MeetingType.BOARD) {
            form.patchValue({ visibility: MeetingVisibility.PRIVATE, restricted: true });
          } else if (previousType === MeetingType.BOARD) {
            form.patchValue({ visibility: null, restricted: null });
          }
          previousType = currentType;
        })
      );
    }

    const restrictedControl = form.get('restricted');
    const attendeesTypeControl = form.get('meeting_type');
    if (restrictedControl && attendeesTypeControl) {
      syncShowMeetingAttendeesLock(form, COMPOSER_ATTENDEE_LOCK);
      this.formSubscriptions.add(
        merge(restrictedControl.valueChanges, attendeesTypeControl.valueChanges).subscribe(() => syncShowMeetingAttendeesLock(form, COMPOSER_ATTENDEE_LOCK))
      );
    }
  }

  private syncYoutubeTitleValidator(form: FormGroup, youtubeEnabled: boolean, options: { emitEvent: boolean } = { emitEvent: true }): void {
    const titleControl = form.get('title');
    if (!titleControl) return;

    if (youtubeEnabled) {
      titleControl.addValidators(this.youtubeMaxLengthValidator);
    } else {
      titleControl.removeValidators(this.youtubeMaxLengthValidator);
    }
    titleControl.updateValueAndValidity(options);
  }

  private syncCustomDurationValidators(form: FormGroup, duration: unknown): void {
    const customDuration = form.get('customDuration');
    if (!customDuration) {
      return;
    }

    if (duration === 'custom') {
      customDuration.setValidators([Validators.required, Validators.min(MIN_CUSTOM_DURATION), Validators.max(MAX_MEETING_DURATION)]);
    } else {
      customDuration.clearValidators();
    }

    customDuration.updateValueAndValidity();
  }

  private loadMeeting(meetingUid: string): void {
    this.loading.set(true);
    this.meetingLoadFailure.set(null);

    forkJoin({
      meeting: this.meetingService.getMeeting(meetingUid),
      attachments: this.meetingService.getMeetingAttachments(meetingUid).pipe(catchError(() => of([] as MeetingAttachment[]))),
    })
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntil(this.reset$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ meeting, attachments }) => {
          // Revoked organizer access arrives as a 200, not the 403 the error branch below handles:
          // `GET /api/meetings/:uid` carries no permission middleware, and `organizer` is a separate
          // non-throwing FGA check the controller normalizes to `false`. So the payload is the only
          // place the loss shows up, and hydrating past it populates an editable form that fails
          // only at Save. `!== true` rather than `=== false` so a payload without the field fails
          // closed too — same read as the meeting card's pre-edit probe.
          if (meeting.organizer !== true) {
            this.meetingLoadFailure.set('denied');
            return;
          }

          // Attachments first — populateExistingLinks() reads them to seed the important_links array.
          this.attachments.set(attachments);
          this.populateFormWithMeetingData(meeting);

          const occurrenceId = this.occurrenceId();
          if (occurrenceId && !this.populateFormWithOccurrenceData(meeting, occurrenceId)) {
            this.composer.close();
            this.messageService.add({
              severity: 'warn',
              summary: 'Occurrence changed',
              detail: 'This occurrence was moved or cancelled. Reopen the meeting to pick another one.',
            });
            return;
          }

          // Set last, so `isHydrated` never reads true over a form still showing the series' values.
          this.meeting.set(meeting);

          if (!occurrenceId) {
            this.savedSnapshot.set(this.serializeMeetingData());
          }
        },
        error: (error: unknown) => {
          console.error('Error getting meeting:', error);
          const status = error instanceof HttpErrorResponse ? error.status : null;

          // A 404 is the one outcome that still ejects. There is no meeting to edit, so a drawer
          // left standing over the list is a form for something that does not exist — and #2037's
          // second criterion is that a genuinely missing meeting says so and returns the organizer
          // to the meetings list. The composer route already redirected there underneath, so
          // closing is what lands them on it; the toast carries the message the drawer no longer can.
          if (status === 404) {
            this.composer.close();
            this.messageService.add({
              severity: 'error',
              summary: 'Error',
              detail: 'Meeting not found',
            });

            return;
          }

          // A 403 is permanent too — access went away and no retry here can restore it — but the
          // meeting is still there, and announcing it as missing is the other half of the
          // mislabelling #2037 fixed. It keeps the drawer, which states the real reason and offers
          // no Try again. Everything else — a 5xx, a dropped connection — is worth another attempt,
          // and the drawer keeps its own state for that too: otherwise the organizer is left with
          // an empty form and a disabled Save and nothing saying why.
          this.meetingLoadFailure.set(status === 403 ? 'denied' : 'retryable');
        },
      });
  }

  /**
   * Hydrates a duplicate-mode open from the meeting it's copying — a past meeting record when
   * `sourcePastMeetingUid` is set, otherwise the live detail of an upcoming `meetingUid` (#6847).
   * @description Reuses {@link populateFormWithMeetingData} unmodified: it only ever writes
   * configuration/metadata controls (title, type, description, agenda, duration, timezone, platform
   * features, visibility, join restriction, recurrence), never recording/transcript/summary *content* or
   * attendance — so excluding recordings, summaries and attendance from the duplicate falls out of reusing
   * that method rather than needing separate stripping logic. The date/time it populates is cleared right
   * after, since the organizer must choose a new one before this can be saved.
   */
  private loadDuplicateSource(source: { meetingUid?: string; sourcePastMeetingUid?: string }): void {
    this.loading.set(true);
    this.meetingLoadFailure.set(null);
    this.duplicateSettingsUnverified.set(false);

    const source$: Observable<Meeting | PastMeeting> = source.sourcePastMeetingUid
      ? this.loadPastDuplicateSource(source.sourcePastMeetingUid)
      : this.meetingService.getMeeting(source.meetingUid ?? '');

    source$
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntil(this.reset$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (sourceMeeting) => {
          // Same non-throwing FGA check as `loadMeeting()` above: a revoked organizer still gets a 200
          // with `organizer: false`, and duplicating is itself an organizer-only action.
          if (sourceMeeting.organizer !== true) {
            this.meetingLoadFailure.set('denied');
            return;
          }

          this.populateFormWithMeetingData(sourceMeeting);
          this.clearStartDateTimeForDuplicate();
          this.meeting.set(sourceMeeting);

          // Registrants (invited guests), never past-meeting attendance — see `sourcePastMeetingUid`'s
          // doc comment on `MeetingComposerContext`.
          const guestSourceUid = source.sourcePastMeetingUid ? (sourceMeeting as PastMeeting).meeting_id : source.meetingUid;

          // A past occurrence only ever invites series-wide guests plus whoever was added to that one
          // date; duplicating it must not also pull in guests scoped to the series' *other* occurrences,
          // which the unscoped registrant fetch below would otherwise include (#6847).
          this.duplicateOccurrenceId = source.sourcePastMeetingUid ? (sourceMeeting as PastMeeting).occurrence_id : null;

          if (guestSourceUid) {
            this.meetingId.set(guestSourceUid);
            this.loadGuests(guestSourceUid);
          } else {
            // No live series left to fetch guests from (e.g. an orphaned source meeting) — the duplicate
            // still opens, with an empty guest list and the usual retry banner, rather than dead-ending.
            this.guestsLoadFailed.set(true);
          }
        },
        error: (error: unknown) => {
          console.error('Error loading duplicate source meeting:', error);
          const status = error instanceof HttpErrorResponse ? error.status : null;
          this.meetingLoadFailure.set(status === 403 ? 'denied' : 'retryable');
        },
      });
  }

  /**
   * Loads a past meeting for duplication, with the settings its record omits restored from the live meeting.
   * @description Recurrence, AI-summary and YouTube-upload settings are dropped by the upstream past-meeting
   * converter, so hydrating from the past record alone would silently turn a recurring meeting into a one-off
   * (#6996). The live meeting is looked up by `meeting_id`; when it can't be (no id, deleted series, request
   * failed) the past record is used as is and {@link duplicateSettingsUnverified} is raised.
   */
  private loadPastDuplicateSource(pastMeetingUid: string): Observable<PastMeeting> {
    return this.meetingService.getPastMeetingById(pastMeetingUid).pipe(
      switchMap((past) => {
        if (!past.meeting_id) {
          this.duplicateSettingsUnverified.set(true);
          return of(past);
        }

        return this.meetingService.getMeeting(past.meeting_id).pipe(
          map((live) => withLiveMeetingSettings(past, live)),
          catchError(() => {
            this.duplicateSettingsUnverified.set(true);
            return of(past);
          })
        );
      })
    );
  }

  /** Clears the start date/time a duplicate inherited from its source, so saving requires a new one (#6847). */
  private clearStartDateTimeForDuplicate(): void {
    this.form().patchValue({ startDate: null, startTime: '' });
  }

  /**
   * Loads the saved guests for an edit-mode open, or a duplicate-mode open's source guests, merging them
   * over whatever the organizer has already done to the list.
   * @description A plain replace would be correct only for the first fetch of an open. "Try again"
   * re-runs this against a list the organizer has meanwhile added to, removed from and edited, so every
   * loaded row is reconciled against its local counterpart rather than overwriting it: the fetch is the
   * authority on what is *saved*, the local row is the authority on what the organizer has *changed*.
   */
  private loadGuests(meetingUid: string): void {
    const generation = ++this.guestsLoadGeneration;

    this.guestsLoading.set(true);
    this.guestsLoadFailed.set(false);

    this.meetingService
      // fail_on_partial: a truncated page reads as "these people are not registered yet", and the
      // organizer's next act is to invite them again — duplicate invites to guests who already have
      // one. An error is the honest answer, and this component already has somewhere to put it: the
      // `catchError` below raises `guestsLoadFailed`, which renders the retry banner.
      // include_committee: the Guests rows render a "via [Group]" chip, which needs the committee
      // metadata the plain projection omits.
      .getMeetingRegistrants(meetingUid, false, undefined, true, undefined, true)
      .pipe(
        take(1),
        catchError((error: unknown) => {
          console.error('Error getting meeting guests:', error);
          // A superseded fetch failing says nothing about the one that replaced it — reporting it
          // would put the retry banner back over a load that is still running, or one that succeeded.
          if (generation === this.guestsLoadGeneration) {
            this.guestsLoadFailed.set(true);
          }

          return of([] as MeetingRegistrant[]);
        }),
        finalize(() => {
          if (generation === this.guestsLoadGeneration) {
            this.guestsLoading.set(false);
          }
        }),
        takeUntil(this.reset$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((loaded) => {
        if (generation !== this.guestsLoadGeneration) {
          return;
        }

        // A failed fetch never merges. `catchError` substitutes an empty list so `finalize` still
        // clears `guestsLoading` and the retry banner gets to render, but an empty list is not an
        // answer about what is saved, and `mergeLoadedGuests` treats the fetch as the authority on
        // exactly that. Nothing is lost by it today — the only way back into this method is a retry,
        // which requires a failure, at which point every row on screen is `new` and survives the
        // merge's `pending` filter — but that invariant is held up by where the retry button is
        // rendered, three files away. Held here instead, it stays true for whatever calls
        // `retryLoadGuests` next.
        if (this.guestsLoadFailed()) {
          // Duplicate mode's failure fallback is immediate (see `syncCommitteeMembers`), so a group
          // selection buffered while this fetch was still in flight — mid-flight and failure share the
          // same "guests() reads empty" hazard — has nothing left to wait for: drain it against the same
          // empty list `syncCommitteeMembers` would have reconciled against, or it stays stuck until a
          // retry the organizer may never trigger. Edit mode keeps buffering: it always has a real saved
          // roster to retry against.
          if (this.mode() === 'duplicate') {
            const deferredOnFailure = this.deferredCommitteeMembers();
            if (deferredOnFailure) {
              this.deferredCommitteeMembers.set(null);
              this.reconcileCommitteeMembers(deferredOnFailure);
            }
          }

          return;
        }

        const scoped = loaded.map((registrant) => this.withOccurrenceScope(registrant));

        // Duplicating a past occurrence: keep series-wide guests (no scope) plus guests scoped to the
        // occurrence being duplicated, and drop everyone scoped to one of the series' other occurrences.
        const filtered =
          this.mode() === 'duplicate' && this.duplicateOccurrenceId !== null
            ? scoped.filter((registrant) => !registrant.occurrence_id || isSameOccurrenceId(registrant.occurrence_id, this.duplicateOccurrenceId))
            : scoped;

        this.setGuests(this.mergeLoadedGuests(filtered));

        // Straight to `reconcileCommitteeMembers`, not back through `syncCommitteeMembers`: `take(1)`
        // hands the value to this subscriber before it completes, so `finalize` has not yet flipped
        // `guestsLoading` back to false and the public entry point would buffer the same snapshot again.
        // Only on success. A failed load leaves the snapshot buffered so the retry reconciles it
        // against the real list rather than against the empty one `catchError` substituted.
        const deferred = this.deferredCommitteeMembers();
        if (deferred && !this.guestsLoadFailed()) {
          this.deferredCommitteeMembers.set(null);
          this.reconcileCommitteeMembers(deferred);
        }
      });
  }

  /**
   * Single-occurrence edit, and a past-occurrence duplicate, only: reads a listed guest's occurrence
   * scope into `occurrence_id`.
   * @description The registrant list comes from the query-service index, which stores the scope as
   * `occurrence` (empty = every occurrence) and does not rename it, so a listed guest never carries
   * `occurrence_id`. An occurrence edit needs it to tell series guests from this occurrence's own, and a
   * past-occurrence duplicate needs it to filter out guests scoped to the series' other occurrences
   * (#6847) — so the rename happens here, for those cases alone, rather than on the shared list everyone
   * else reads.
   */
  private withOccurrenceScope(registrant: MeetingRegistrant): MeetingRegistrant {
    const occurrence = (registrant as MeetingRegistrant & { occurrence?: unknown }).occurrence;
    const needsScope = this.isOccurrenceEdit() || (this.mode() === 'duplicate' && this.duplicateOccurrenceId !== null);

    if (!needsScope || registrant.occurrence_id || typeof occurrence !== 'string' || !occurrence) {
      return registrant;
    }

    return { ...registrant, occurrence_id: occurrence };
  }

  /**
   * Reconciles a guest fetch against the rows already on screen.
   * @description Keyed on the saved row's `uid`, falling back to a lowercased email for a local row a
   * fetch has not given a `uid` yet. What each local state contributes:
   *
   * - `new` — kept, ahead of the saved rows, unless the fetch turns out to have returned it after all.
   *   A group emission can add someone mid-flight, and a retry then loads them as saved.
   * - `deleted` — stays deleted. The organizer removed a saved guest; hydrating the freshly loaded
   *   copy as `existing` would drop that removal from `registrantUpdates` without saying so. A
   *   suppressed email counts as removed too, which covers a group guest removed while still unsaved.
   * - `modified` — the organizer's edits win, but `originalData` is refreshed from the loaded copy so
   *   `getChangedFields` diffs against what is stored now rather than against a stale snapshot.
   * - anything else, or no local row at all — hydrated from the fetch as `existing` (or `new` in
   *   duplicate mode (#6847): these rows belong to the *source* meeting, not the one being created, so
   *   they must flow through {@link MeetingComposerFormService#setGuests}'s `toAdd` path rather than
   *   read as already-saved on a meeting that doesn't exist yet).
   *
   * Duplicate mode also dedupes the fetch itself by email and clears each row's `occurrence_id` first
   * (#6847): the new meeting has none of the source's occurrences, and without this, a guest registered
   * both series-wide and for one specific occurrence would otherwise survive the fetch as two rows for
   * the same person.
   */
  private mergeLoadedGuests(loaded: MeetingRegistrant[]): MeetingRegistrantWithState[] {
    const restoredState: MeetingRegistrantWithState['state'] = this.mode() === 'duplicate' ? 'new' : 'existing';
    const effectiveLoaded = this.mode() === 'duplicate' ? this.dedupeDuplicateGuestsByEmail(loaded) : loaded;
    const localByUid = new Map<string, MeetingRegistrantWithState>();
    const localByEmail = new Map<string, MeetingRegistrantWithState>();
    this.guests().forEach((guest) => {
      if (guest.uid) {
        localByUid.set(guest.uid, guest);
      }

      const email = guest.email?.toLowerCase();
      if (email) {
        localByEmail.set(email, guest);
      }
    });

    const suppressed = this.suppressedGuestEmails();
    const loadedEmails = new Set(effectiveLoaded.map((registrant) => registrant.email?.toLowerCase() ?? ''));
    const pending = this.guests().filter((guest) => guest.state === 'new' && !loadedEmails.has(guest.email?.toLowerCase() ?? ''));

    const restored = effectiveLoaded
      .map((registrant): MeetingRegistrantWithState | null => {
        const email = registrant.email?.toLowerCase() ?? '';
        const local = (registrant.uid ? localByUid.get(registrant.uid) : undefined) ?? localByEmail.get(email);
        const originalData = { ...registrant };

        if (local?.state === 'deleted' || suppressed.has(email)) {
          // Duplicate mode has no live registrant on the new meeting yet, so there is nothing on the
          // backend `registrant.uid` could identify — queuing it as `deleted` would send `setGuests`'
          // `toDelete` a source-meeting uid and the save's `deleteMeetingRegistrants` call would fail
          // against the new meeting. Dropping the row is enough to leave them off the invite (#6991
          // review). Edit mode keeps the row deleted: that uid is real and must still be removed.
          if (this.mode() === 'duplicate') {
            return null;
          }

          return { ...registrant, state: 'deleted' as const, originalData };
        }

        if (local?.state === 'modified') {
          return { ...local, originalData };
        }

        // Duplicate mode only: a `new` row can be either an untouched group/committee default or one the
        // organizer has since edited (host/attendance) via `patchGuest`. Each field is merged independently,
        // keyed by the `hostEdited`/`attendanceEdited` flags `patchGuest` sets on the field it actually
        // touched — an edited field keeps its local value across a guest-load retry, an untouched field is
        // refreshed from the freshly loaded source (name, org, job title, host, attendance, ...) (#6991
        // review). Value-diffing local against either the source or a default baseline can't tell these
        // apart: an edit that lands on the default value (e.g. explicitly turning Host off) is
        // indistinguishable from never having touched it, and a single-field edit was wrongly treated as
        // license to keep the whole row, letting an untouched `host: false` default overwrite a real source
        // host (#6991 review, round 3). The row stays `new` (not `modified`): the new meeting doesn't exist
        // yet, so there is still nothing for `setGuests`' `toUpdate` to update against.
        if (this.mode() === 'duplicate' && local?.state === 'new') {
          // Committee attribution (`type`/`committee_uid`/...) and `selfAdded` are organizer-driven,
          // unsaved-row state the source registrant fetch cannot speak to: `reconcileCommitteeMembers`
          // only re-derives a committee row's attribution when the composer's own committee selection
          // changes, not on every guest-load retry, so a `new` row's `type` must always carry forward
          // from `local`, not just when it is `committee` — otherwise a direct or self-added row whose
          // email happens to match a *source* committee member comes back re-typed as that group's
          // guest, with its role and voting status, once the retry's source fetch resolves (#6991
          // review, round 6).
          const attribution: Partial<MeetingRegistrantWithState> = {
            type: local.type,
            ...(local.selfAdded ? { selfAdded: true } : {}),
          };
          if (local.type === 'committee') {
            attribution.committee_uid = local.committee_uid;
            attribution.committee_name = local.committee_name;
            attribution.committee_role = local.committee_role;
            attribution.committee_voting_status = local.committee_voting_status;
          } else {
            attribution.committee_uid = undefined;
            attribution.committee_name = undefined;
            attribution.committee_role = undefined;
            attribution.committee_voting_status = undefined;
          }

          if (local.hostEdited || local.attendanceEdited) {
            return {
              ...registrant,
              state: restoredState,
              originalData,
              tempId: local.tempId,
              host: local.hostEdited ? local.host : registrant.host,
              attendance: local.attendanceEdited ? local.attendance : registrant.attendance,
              hostEdited: local.hostEdited,
              attendanceEdited: local.attendanceEdited,
              ...attribution,
            };
          }

          return { ...registrant, state: restoredState, originalData, ...attribution };
        }

        return { ...registrant, state: restoredState, originalData };
      })
      .filter((guest): guest is MeetingRegistrantWithState => guest !== null);

    return [...pending, ...restored];
  }

  /**
   * Duplicate mode only: collapses a fetch down to one row per email and clears its `occurrence_id`.
   * @description The new meeting has none of the source's occurrences, so a stale scope would only
   * confuse the guest list, and a person registered both series-wide and for one specific occurrence
   * would otherwise come through as two rows. When both exist, the occurrence-specific row wins —
   * someone explicitly re-added for that date is the more deliberate signal — breaking any further tie
   * in favor of a host row, since host access is the one setting worth not silently dropping.
   */
  private dedupeDuplicateGuestsByEmail(loaded: MeetingRegistrant[]): MeetingRegistrant[] {
    const byEmail = new Map<string, MeetingRegistrant>();

    loaded.forEach((registrant) => {
      const email = registrant.email?.toLowerCase();
      if (!email) {
        return;
      }

      const existing = byEmail.get(email);
      if (!existing) {
        byEmail.set(email, registrant);
        return;
      }

      const existingIsSpecific = !!existing.occurrence_id;
      const candidateIsSpecific = !!registrant.occurrence_id;

      if (candidateIsSpecific && !existingIsSpecific) {
        byEmail.set(email, registrant);
      } else if (candidateIsSpecific === existingIsSpecific && registrant.host && !existing.host) {
        byEmail.set(email, registrant);
      }
    });

    return Array.from(byEmail.values()).map((registrant) => ({ ...registrant, occurrence_id: null }));
  }

  /**
   * Pre-populates the committees field from the opening group context and locks it.
   * @description Both outcomes are recorded, not just the happy one. Until this resolves the committees
   * control is empty and unlocked, which is indistinguishable from a create nobody scoped to a group —
   * so a save in that window, or after a failure, quietly produces an unscoped meeting. The flags feed
   * {@link committeeContextUnresolved}, which holds the save until the lookup actually lands, and the
   * picker renders a retry off the failure rather than an empty field.
   */
  private loadCommitteeContext(committeeUid: string): void {
    this.committeeContextLoading.set(true);
    this.committeeContextFailed.set(false);

    this.committeeService
      .getCommittee(committeeUid)
      .pipe(
        catchError(() => {
          this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to load group context.' });
          this.committeeContextFailed.set(true);
          return of(null);
        }),
        take(1),
        // `take(1)` upstream, so a value reaches the subscriber before completion gets here: the flag is
        // cleared after the committee is on the form, never in the gap between the two.
        finalize(() => this.committeeContextLoading.set(false)),
        takeUntil(this.reset$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((committee) => {
        if (!committee) return;
        this.committeeContext.set(committee);
        const committeesControl = this.form().get('committees');
        committeesControl?.setValue([{ uid: committee.uid, name: committee.name }]);
        committeesControl?.disable();
      });
  }

  // Other private helper methods

  /**
   * Saves an occurrence edit: its own fields through upstream's occurrence update, then its guests.
   * @description Nothing here ever reaches the series. New guests carry the occurrence's id, so they are
   * invited to it alone, and only guests scoped to this occurrence can be removed — series guests are
   * read-only. Documents and links are not saved at all, since upstream cannot scope them to an
   * occurrence, and series settings are never sent. Emits `null` on success, like a series edit, and follows
   * {@link submit}'s contract otherwise — silent on a failure it has already toasted, or on a save that
   * outlived its open.
   */
  private submitOccurrence(): Observable<Meeting | null> {
    const generation = this.generation;
    const meetingId = this.meetingId();
    const occurrence = this.occurrence();

    if (!meetingId || !occurrence) {
      return EMPTY;
    }

    this.submitting.set(true);
    // See submit()'s identical line: clears a leftover conflict banner on a deliberate retry.
    this.saveConflict.set(false);

    // The occurrence itself is only written when one of its own fields changed: upstream stores every
    // occurrence update as an override of the series, so a guests-only save must not create one.
    const writesOccurrence = this.occurrenceHasChanges();
    const update$: Observable<unknown> = writesOccurrence
      ? this.meetingService.updateOccurrence(meetingId, occurrence.occurrence_id, this.prepareOccurrenceData(occurrence))
      : of(null);

    return update$.pipe(
      switchMap(() => {
        if (generation !== this.generation) {
          return EMPTY;
        }

        // Guests only — never attachments, which upstream cannot scope to an occurrence. Every queued guest
        // change here is occurrence-scoped: adds carry the occurrence id, and only guests invited to this
        // occurrence alone can be removed.
        return this.processRegistrantOperations(meetingId).pipe(
          switchMap((registrants) => {
            if (generation !== this.generation) {
              this.reportStaleDependentResults(null, registrants, true);
              return EMPTY;
            }

            // A guests-only save where every guest change failed saved nothing at all. Emitting would raise
            // "Occurrence updated" and close the drawer over the organizer's lost changes, so it stays open.
            if (!writesOccurrence && registrants.length > 0 && registrants.every((result) => result.success === 0)) {
              this.messageService.add({
                severity: 'error',
                summary: 'Error',
                detail: 'The guest changes for this occurrence could not be saved. Please try again.',
              });
              return EMPTY;
            }

            this.reportDependentResults(null, registrants, true);
            return of(null);
          })
        );
      }),
      catchError((error: unknown) => {
        console.error('Error saving meeting occurrence:', error);
        const isStale = generation !== this.generation;

        // Same reasoning as submit()'s catchError: only a same-open conflict gets the reload prompt.
        if (!isStale && error instanceof HttpErrorResponse && (error.status === 409 || error.status === 412)) {
          this.saveConflict.set(true);
          return EMPTY;
        }

        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: isStale
            ? 'An earlier occurrence could not be updated. Your current draft is unaffected.'
            : // Same reasoning as submit(): show the reason a 4xx gives, keep the generic line otherwise.
              this.saveFailureDetail(error, 'Failed to update occurrence. Please try again.'),
        });
        return EMPTY;
      }),
      finalize(() => {
        if (generation === this.generation) {
          this.submitting.set(false);
        }
      }),
      take(1)
    );
  }

  /**
   * The toast line for a save that failed.
   * @description An HTTP failure's own reason when it gives one (`extractErrorMessage` reads a body written for a
   * person, skips a 5xx, and adds no status default such as "This resource already exists."), else `fallback`.
   * A non-HTTP error is never shown: its message is a developer string such as "x is not a function", which
   * `extractErrorMessage` would return as-is.
   */
  private saveFailureDetail(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse ? extractErrorMessage(error, fallback) : fallback;
  }

  /**
   * The occurrence update payload, built the way the reschedule dialog builds it.
   * @description Start time and duration always go; title and agenda only when they differ from what
   * the occurrence shows today, so an untouched field keeps following the series. Times are read in the
   * series' timezone, which the occurrence endpoint takes implicitly — the timezone control is locked.
   */
  private prepareOccurrenceData(occurrence: MeetingOccurrence): UpdateMeetingOccurrenceRequest {
    const formValue = this.form().getRawValue();
    const meeting = this.meeting();
    const timezone = meeting?.timezone || getUserTimezone();
    const duration = formValue.duration === 'custom' ? Number(formValue.customDuration) : Number(formValue.duration);
    const startTime = formValue.startDate && formValue.startTime ? combineDateTime(formValue.startDate, formValue.startTime, timezone) : occurrence.start_time;
    const payload: UpdateMeetingOccurrenceRequest = { start_time: startTime, duration };

    const title = ((formValue.title as string | null) ?? '').trim();
    if (title !== (occurrence.title || meeting?.title || '').trim()) {
      payload.title = title;
    }

    const description = ((formValue.description as string | null) ?? '').trim();
    if (description !== (occurrence.description || meeting?.description || '').trim()) {
      payload.description = description;
    }

    return payload;
  }

  /**
   * Section validity for an occurrence edit: only the fields upstream's occurrence update carries.
   * @description Mirrors the series checks for those fields and drops the rest — the type, organizer,
   * early-join and reminder controls are hidden in this mode and are never sent.
   */
  private isOccurrenceSectionValid(section: MeetingComposerSectionId): boolean {
    const form = this.form();

    switch (section) {
      case 'details-access':
        return !!(form.get('title')?.value && form.get('title')?.valid);

      case 'date-schedule':
        return !!(
          form.get('startDate')?.value &&
          form.get('startTime')?.value &&
          form.get('startDate')?.valid &&
          form.get('startTime')?.valid &&
          form.get('duration')?.valid &&
          form.get('customDuration')?.valid &&
          !form.errors?.['futureDateTime'] &&
          !form.errors?.['nonexistentWallTime']
        );

      case 'agenda-resources':
        return !(form.get('description')?.invalid ?? true);

      // Same rule as a series edit: the group picker is hidden here, so this only ever trips on a guest
      // list that failed to load.
      case 'guests':
        return !this.hasUnreconciledGroupSelection() && !this.committeeContextUnresolved();

      default:
        return false;
    }
  }

  /**
   * Finds the occurrence being edited in the freshly loaded meeting and lays its values over the form.
   * @description Runs after {@link populateFormWithMeetingData}, which has already patched the series —
   * so only the four fields an occurrence can override are rewritten here. Returns `false` when the
   * occurrence is no longer active: another organizer moved or cancelled it after the scope dialog read
   * it, and editing a stand-in would silently retarget the save.
   */
  private populateFormWithOccurrenceData(meeting: Meeting, occurrenceId: string): boolean {
    const occurrence = getActiveOccurrences(meeting.occurrences ?? [], meeting.cancelled_occurrences).find((candidate) =>
      isSameOccurrenceId(candidate.occurrence_id, occurrenceId)
    );

    if (!occurrence) {
      return false;
    }

    const form = this.form();
    const timezone = meeting.timezone || getUserTimezone();
    const start = new Date(occurrence.start_time);
    const description = occurrence.description || meeting.description || '';

    this.occurrence.set(occurrence);
    this.originalStartTime.set(occurrence.start_time);
    // A carrier, not `toZonedTime`: the latter can normalize the wall time when it falls in the browser
    // zone's own DST gap, reopening the untouched form on the wrong calendar day.
    const occurrenceStartDate = toZonedDateCarrier(start, timezone);
    this.originalStartDate.set(occurrenceStartDate);

    form.patchValue({
      title: occurrence.title || meeting.title,
      description,
      startDate: occurrenceStartDate,
      startTime: formatTo12HourInTimezone(start, timezone),
    });
    this.setDuration(this.occurrenceBaselineDuration(occurrence, meeting));

    // Upstream drops an empty agenda on an occurrence update, so one that exists can be changed but not cleared.
    if (description.trim()) {
      form.get('description')?.addValidators([Validators.required, Validators.pattern(/\S/)]);
      form.get('description')?.updateValueAndValidity();
    }

    this.updateFormValidator();

    return true;
  }

  /** The update payload as {@link hasSeriesChanges} compares it — everything Save sends except the project. */
  private serializeMeetingData(): string {
    return JSON.stringify({ ...this.prepareMeetingData(), project_uid: undefined });
  }

  /**
   * The `start_time` ISO string {@link prepareMeetingData} actually submits.
   * @description Editing the entire series hydrates Start date/time from the next occurrence
   * (GH-4944), not the series' own `start_time`, so an organizer who never touches those fields
   * must still resend the true, unmodified origin -- not the displayed next-occurrence stand-in.
   * Submitting the next occurrence's date unconditionally would move the series anchor on every
   * save, and when that date came from an individually-rescheduled occurrence (or one just past the
   * no-buffer reconciliation window) it no longer equals the pattern slot upstream's change-detection
   * compares against, so the save would be misread as a deliberate time change and re-email every
   * registrant. Comparing against `originalStartTime` (the same next-occurrence default actually
   * displayed), not `seriesOriginStartTime` itself, correctly treats a deliberate edit back to the
   * original date as a real, intentional change.
   * The substitution must also stand down once the meeting stops being recurring (turning off
   * "Recurring Meeting" makes this a one-time meeting on the displayed date, not the historical
   * series) and once the timezone the organizer is saving under no longer matches the one the
   * displayed default was computed in (otherwise the origin, computed under the old zone, could
   * be paired with the new one and mean a different local time than what's shown on screen).
   * Split out from {@link prepareMeetingData} so {@link recurrenceMatchesStartDateValidator}'s
   * resolver can validate what will really be saved, not the displayed stand-in -- see
   * `updateFormValidator`.
   * @param group Defaults to `this.form()` for {@link prepareMeetingData}'s own call. The resolver
   * `updateFormValidator()` installs must instead pass through the `FormGroup` Angular hands it,
   * rather than default to `this.form()`: it is the same group, but reading it as a parameter keeps
   * this method usable by a resolver that could run before `this.form()` is safe to call (as
   * `createMeetingFormGroup()`'s own validators do, synchronously, as part of the `this.form`
   * signal's own initializer -- see that method's comment for why it uses the validator's default
   * resolver instead of this one).
   */
  private effectiveStartDateTimeIso(group: FormGroup = this.form()): string {
    const formValue = group.getRawValue();
    const combinedStartDateTime = combineDateTime(formValue.startDate, formValue.startTime, formValue.timezone);
    const original = this.originalStartTime();
    const seriesOrigin = this.seriesOriginStartTime();
    const startUnchanged =
      this.isEditMode() &&
      !!formValue.isRecurring &&
      !!combinedStartDateTime &&
      !!original &&
      formValue.timezone === this.originalTimezone() &&
      isSameMinute(combinedStartDateTime, original);
    return startUnchanged && seriesOrigin ? seriesOrigin : combinedStartDateTime;
  }

  /**
   * The start date {@link recurrenceMatchesStartDateValidator} should actually check, as a
   * wall-clock carrier -- resolves {@link effectiveStartDateTimeIso}'s ISO string the same way
   * {@link recurrenceMatchesStartDate} would for a genuine instant (the series origin case),
   * since unlike the composer's own `startDate` control that ISO string is a real instant, not
   * already a carrier.
   */
  private effectiveStartDateForRecurrenceCheck(group: FormGroup = this.form()): Date | null {
    const iso = this.effectiveStartDateTimeIso(group);
    if (!iso) {
      return null;
    }
    const timezone = group.get('timezone')?.value as string | null;
    if (!timezone) {
      return null;
    }
    const recurrence = group.get('recurrence')?.value as MeetingRecurrence | null;
    if (recurrence && this.isStoredRecurrencePatternUnchanged(iso, timezone, recurrence)) {
      // Returning null (a no-op per recurrenceMatchesStartDateValidator's own doc) mirrors the
      // BFF's isRecurrencePatternUnchanged exemption (meeting.service.ts): this save's effective
      // start/timezone/pattern are identical to what's already stored, so any mismatch is one this
      // save didn't introduce. Without this, an already-inconsistent legacy series (one that
      // predates this validator) could never save again, even for an unrelated field like title
      // (linuxfoundation/lfx-self-serve#6641 review -- Greptile, Copilot).
      return null;
    }
    return toZonedDateCarrier(new Date(iso), timezone);
  }

  /** Mirrors meeting.service.ts's isRecurrencePatternUnchanged client-side, for
   * effectiveStartDateForRecurrenceCheck's exemption. */
  private isStoredRecurrencePatternUnchanged(effectiveStartIso: string, timezone: string, recurrence: MeetingRecurrence): boolean {
    const storedRecurrence = this.originalRecurrence();
    const storedStart = this.seriesOriginStartTime();
    if (!storedRecurrence || !storedStart || effectiveStartIso !== storedStart || timezone !== this.originalTimezone()) {
      return false;
    }
    return (
      recurrence.type === storedRecurrence.type &&
      recurrence.weekly_days === storedRecurrence.weekly_days &&
      recurrence.monthly_day === storedRecurrence.monthly_day &&
      recurrence.monthly_week === storedRecurrence.monthly_week &&
      recurrence.monthly_week_day === storedRecurrence.monthly_week_day
    );
  }

  private prepareMeetingData(): CreateMeetingRequest | UpdateMeetingRequest {
    // Use getRawValue() to include disabled controls (e.g., locked committees from group context)
    const formValue = this.form().getRawValue();
    const duration = formValue.duration === 'custom' ? Number(formValue.customDuration) : Number(formValue.duration);
    const startDateTime = this.effectiveStartDateTimeIso();
    const recurrenceObject = this.buildRecurrencePayload(formValue);

    return {
      project_uid: this.effectiveProjectUid(),
      title: formValue.title,
      description: formValue.description || '',
      start_time: startDateTime,
      duration: duration,
      timezone: formValue.timezone,
      meeting_type: formValue.meeting_type,
      early_join_time_minutes: this.parseEarlyJoinTime(formValue.early_join_time_minutes),
      visibility: formValue.visibility || MeetingVisibility.PRIVATE,
      restricted: formValue.restricted || false,
      recording_enabled: formValue.recording_enabled || false,
      transcript_enabled: formValue.recording_enabled ? formValue.transcript_enabled || false : false,
      youtube_upload_enabled: formValue.recording_enabled ? formValue.youtube_upload_enabled || false : false,
      show_meeting_attendees: formValue.show_meeting_attendees || false,
      ai_summary_enabled: formValue.zoom_ai_enabled || false,
      require_ai_summary_approval: formValue.zoom_ai_enabled ? formValue.require_ai_summary_approval || false : false,
      artifact_visibility: formValue.recording_enabled || formValue.zoom_ai_enabled ? formValue.artifact_visibility || DEFAULT_ARTIFACT_VISIBILITY : null,
      // Upstream reads this only for public meetings with linked groups; anywhere else the override has
      // nothing to act on, so a stale non-inherit value left over from an earlier edit is sent back as
      // `inherit` rather than being carried forward invisibly.
      cancel_on_committee_removal:
        formValue.visibility === MeetingVisibility.PUBLIC && formValue.committees?.length
          ? formValue.cancel_on_committee_removal || CancelOnCommitteeRemoval.INHERIT
          : CancelOnCommitteeRemoval.INHERIT,
      auto_email_reminder_enabled: formValue.auto_email_reminder_enabled || false,
      // Total whole minutes before start, clamped to the upstream 120-1440 range. Omitted when disabled:
      // ITX resets the stored time to 0 whenever enabled is explicitly false, so no time value is needed.
      auto_email_reminder_time: formValue.auto_email_reminder_enabled ? this.clampReminderTime(formValue.reminderHours, formValue.reminderMinutes) : undefined,
      recurrence: recurrenceObject,
      platform: formValue.platform || DEFAULT_MEETING_TOOL,
      // Canonicalize stored voting statuses at the save boundary: the form hydrates committees verbatim,
      // so a legacy row would otherwise resubmit display values ('Voting Rep') on an unrelated edit (GH-1796).
      committees: sanitizeMeetingCommittees(formValue.committees).map((committee) => ({
        ...committee,
        allowed_voting_statuses: normalizeMeetingApiVotingStatuses(committee.allowed_voting_statuses),
      })),
      ...this.prepareOwnerData(formValue),
    };
  }

  /**
   * Contributes `owner` to the payload only when the picker was actually used.
   * @description Empty controls omit the key entirely: on create upstream defaults the owner to the
   * creator, and on update the stored owner is preserved (there is no unset path). An edit whose picker
   * still matches `hydratedOwner` omits it too, so upstream keeps the stored owner object intact —
   * including the `profile_picture` this form never carries and would otherwise blank out.
   *
   * Duplicate mode skips that "unchanged" short-circuit: it hydrates the picker from the source
   * meeting's owner (#6847) but always calls `createMeeting()`, where an omitted key defaults to the
   * *creator* rather than preserving anything — so leaving it out here would silently reassign the
   * duplicate to whoever clicked Duplicate instead of keeping the original organizer.
   */
  private prepareOwnerData(formValue: Record<string, any>): { owner?: MeetingOwnerInput } {
    const username = ((formValue['ownerUsername'] as string | null) || '').trim();
    const name = ((formValue['ownerName'] as string | null) || '').trim();
    const email = ((formValue['ownerEmail'] as string | null) || '').trim();

    if (!username && !name && !email) {
      return {};
    }

    const hydrated = this.hydratedOwner();
    if (this.mode() !== 'duplicate' && hydrated && hydrated.username === username && hydrated.name === name && hydrated.email === email) {
      return {};
    }

    return {
      owner: {
        ...(username ? { username } : {}),
        ...(name ? { name } : {}),
        ...(email ? { email } : {}),
      },
    };
  }

  private parseEarlyJoinTime(value: string): number {
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? DEFAULT_EARLY_JOIN_TIME : parsed;
  }

  private clampReminderTime(hours: unknown, minutes: unknown): number {
    const total = Math.round(Number(hours || DEFAULT_EMAIL_REMINDER_HOURS) * 60 + Number(minutes || 0));
    return Math.min(Math.max(total, MIN_EMAIL_REMINDER_HOURS * 60), MAX_EMAIL_REMINDER_TIME);
  }

  private buildRecurrencePayload(formValue: Record<string, any>): MeetingRecurrence | null {
    const recurrence = formValue['recurrence'] as Record<string, any>;
    const recurrenceType = formValue['recurrenceType'] as string;

    if (recurrenceType === 'custom' && recurrence['type']) {
      return this.stripRecurrenceUiKeys(recurrence);
    }

    if (!recurrenceType || recurrenceType === 'none') {
      return null;
    }

    if (recurrence['type'] && recurrence['repeat_interval'] > 0) {
      return this.stripRecurrenceUiKeys(recurrence);
    }

    // `generateRecurrenceObject` reads the weekday and week-of-month straight off the start date, so
    // a null one throws. The date is no longer seeded on a new meeting, and the live preview asks for
    // this payload on every keystroke — long before anyone picks a date — so an unset date has to
    // read as "no recurrence yet" rather than take the composer down.
    const startDate = formValue['startDate'] as Date | null;
    if (!startDate) {
      return null;
    }

    return generateRecurrenceObject(recurrenceType, startDate) ?? null;
  }

  /** Drops empty values and the `*UI` helper controls, which are form-only and not part of the API. */
  private stripRecurrenceUiKeys(recurrence: Record<string, any>): MeetingRecurrence {
    return Object.keys(recurrence)
      .filter((key) => recurrence[key] !== null && recurrence[key] !== undefined && !key.endsWith('UI'))
      .reduce(
        (payload, key) => {
          payload[key] = recurrence[key];
          return payload;
        },
        {} as Record<string, any>
      ) as MeetingRecurrence;
  }

  private populateFormWithMeetingData(meeting: Meeting): void {
    const form = this.form();
    // A hydrated value is not an edit. The group picker reads this control's `dirty` flag to tell
    // the organizer's own choice from a patch, and `dirty` is sticky: `validateForSubmit` marks
    // every control dirty in bulk, so a reload after a failed submit would otherwise let the patch
    // below read as a choice. Cleared before the patch rather than after, because the patch is
    // loud and the picker decides as it arrives.
    form.get('show_meeting_attendees')?.markAsPristine();
    // Editing the entire series shows the next upcoming occurrence, not the series' original
    // start_time -- for an ongoing weekly series that can be edited months or years after it
    // first started, so defaulting to the origin meant Start date routinely landed deep in the
    // past (GH-4944). Falls back to start_time itself once no future occurrence remains. Mirrors
    // PCC and the same precedent already used for the join-page host-key window and dashboard
    // cards (see getUpcomingMeetingStartTime()).
    const effectiveStartTime = getUpcomingMeetingStartTime(meeting);
    this.originalStartTime.set(effectiveStartTime);
    this.seriesOriginStartTime.set(meeting.start_time ?? null);

    // Parse the effective start time into the meeting's own timezone so the date and time
    // pickers show the values the organizer chose, not the viewer's local equivalents.
    let startDate: Date | null = null;
    let startTime = '';

    if (effectiveStartTime) {
      const utcDate = new Date(effectiveStartTime);
      const meetingTimezone = meeting.timezone || getUserTimezone();
      // A carrier, not `toZonedTime`: the latter can normalize the wall time when it falls in the
      // browser zone's own DST gap, hydrating Start date one calendar day off the organizer's own
      // series -- a mismatch that `effectiveStartDateTimeIso`'s series-origin substitution normally
      // hides (it skips validating this field whenever the save keeps the stored timezone), so it only
      // ever surfaced as a false "doesn't match the recurrence pattern" block, or a rejected whole-series
      // save, once the organizer also changed the timezone (lfx-self-serve-ops#2374). Same fix as
      // `populateFormWithOccurrenceData` already applies for occurrence edits.
      startDate = toZonedDateCarrier(utcDate, meetingTimezone);
      this.originalStartDate.set(startDate);
      this.originalTimezone.set(meetingTimezone);
      startTime = formatTo12HourInTimezone(utcDate, meetingTimezone);
    }

    const recurrenceValue = mapRecurrenceToFormValue(meeting.recurrence);
    const isCustomRecurrence = this.needsCustomRecurrence(meeting.recurrence);
    const finalRecurrenceValue = isCustomRecurrence ? 'custom' : recurrenceValue;

    if (meeting.recording_enabled) {
      form.get('transcript_enabled')?.enable();
      form.get('youtube_upload_enabled')?.enable();
    }

    // Map the stored reminder time (total minutes) back to the hours/minutes helper controls
    let reminderTotalMinutes = DEFAULT_EMAIL_REMINDER_HOURS * 60;
    if (meeting.auto_email_reminder_enabled && meeting.auto_email_reminder_time) {
      reminderTotalMinutes = meeting.auto_email_reminder_time;
    }
    const reminderHours = Math.floor(reminderTotalMinutes / 60);
    if (meeting.auto_email_reminder_enabled) {
      form.get('reminderHours')?.enable();
      if (reminderHours !== MAX_EMAIL_REMINDER_HOURS) {
        form.get('reminderMinutes')?.enable();
      }
    }

    // Hydrate the organizer picker from the stored owner. Zero-valued records (meetings that predate
    // the field) and service accounts resolve to null, so the picker shows empty and `prepareOwnerData()`
    // omits the key on save rather than overwriting whatever upstream holds.
    const ownerInfo = resolveMeetingOwner(meeting);
    this.hydratedOwner.set(ownerInfo);

    form.patchValue(
      {
        title: meeting.title,
        ownerUsername: ownerInfo?.username || null,
        ownerName: ownerInfo?.name || null,
        ownerEmail: ownerInfo?.email || null,
        description: meeting.description,
        // Blank the legacy `None` sentinel so the required validator fires and the field shows its own
        // error instead of silently blocking save. Any other stored value is kept verbatim and the
        // details section synthesizes an option for it, so an unrecognized category stays visible and
        // replaceable rather than being re-classified behind the organizer's back.
        meeting_type: meeting.meeting_type === MeetingType.NONE ? '' : meeting.meeting_type,
        startDate: startDate,
        startTime: startTime,
        timezone: meeting.timezone || getUserTimezone(),
        early_join_time_minutes: meeting.early_join_time_minutes || DEFAULT_EARLY_JOIN_TIME,
        isRecurring: Boolean(meeting.recurrence && finalRecurrenceValue !== 'none'),
        visibility: meeting.visibility || MeetingVisibility.PRIVATE,
        restricted: meeting.restricted ?? false,
        recording_enabled: meeting.recording_enabled || false,
        transcript_enabled: meeting.transcript_enabled || false,
        youtube_upload_enabled: meeting.youtube_upload_enabled || false,
        // Read through the composer lock, the rule this form writes with: a restricted (invite-only) meeting
        // reopens with the organizer's stored choice, and only a Board meeting reads as undecided (off).
        show_meeting_attendees: getSavedAttendeeVisibility(meeting, COMPOSER_ATTENDEE_LOCK) ?? false,
        zoom_ai_enabled: meeting.ai_summary_enabled || false,
        require_ai_summary_approval: meeting.require_ai_summary_approval ?? false,
        artifact_visibility: meeting.artifact_visibility ?? DEFAULT_ARTIFACT_VISIBILITY,
        cancel_on_committee_removal: meeting.cancel_on_committee_removal ?? CancelOnCommitteeRemoval.INHERIT,
        auto_email_reminder_enabled: meeting.auto_email_reminder_enabled ?? false,
        reminderHours: reminderHours,
        reminderMinutes: reminderTotalMinutes % 60,
        recurrenceType: finalRecurrenceValue,
        committees: sanitizeMeetingCommittees(meeting.committees),
      },
      { emitEvent: false }
    );

    // The patch above suppresses `youtube_upload_enabled`'s valueChanges, so the title-length
    // validator wired in wireFormSubscriptions() never (re-)fires for it — resync directly.
    this.syncYoutubeTitleValidator(form, meeting.youtube_upload_enabled || false, { emitEvent: false });

    // The stored groups count as resolved on arrival. Their members were registered when the meeting
    // was saved and are hydrated with the rest of the guest list, so nothing is owed for them — and
    // without this an edit that never opens Guests, which "Save changes" does not require, would find
    // its own groups unaccounted for and refuse to save an unrelated change.
    this.resolvedCommitteeUids.set(sanitizeMeetingCommittees(meeting.committees).map((committee) => committee.uid));
    this.resolvedCommitteeSelectionKey.set(getMeetingCommitteeSelectionKey(meeting.committees));

    // Duration is set through `setDuration()` rather than patched, because it lives in two controls.
    // Patching `duration` alone left an off-chip stored value (20 or 75 minutes) selecting no chip at
    // all while the form still read as valid, so the UI silently disagreed with what was saved.
    this.setDuration(meeting.duration || DEFAULT_DURATION);

    if (meeting.recurrence) {
      this.populateRecurrenceGroup(meeting, isCustomRecurrence);
    }

    this.populateExistingLinks();
    this.updateFormValidator();
    syncShowMeetingAttendeesLock(form, COMPOSER_ATTENDEE_LOCK);
  }

  private populateRecurrenceGroup(meeting: Meeting, isCustomRecurrence: boolean): void {
    const form = this.form();
    const recurrence = meeting.recurrence!;

    let patternTypeUI = 'weekly';
    if (recurrence.type === 1) patternTypeUI = 'daily';
    else if (recurrence.type === 3) patternTypeUI = 'monthly';

    let monthlyTypeUI = 'dayOfMonth';
    if (recurrence.monthly_week && recurrence.monthly_week_day && !recurrence.monthly_day) {
      monthlyTypeUI = 'dayOfWeek';
    }

    const isSentinel = isRecurrenceNeverEndSentinel(recurrence.end_date_time);
    let endTypeUI = 'never';
    if (recurrence.end_date_time && !isSentinel) endTypeUI = 'date';
    else if (recurrence.end_times) endTypeUI = 'occurrences';

    if (isCustomRecurrence) {
      form.get('patternTypeUI')?.setValue(patternTypeUI);
    }

    form.get('recurrence')?.patchValue(
      {
        type: recurrence.type || null,
        repeat_interval: recurrence.repeat_interval || 1,
        weekly_days: recurrence.weekly_days || null,
        monthly_day: recurrence.monthly_day || null,
        monthly_week: recurrence.monthly_week || null,
        monthly_week_day: recurrence.monthly_week_day || null,
        end_date_time: recurrence.end_date_time && !isSentinel ? new Date(recurrence.end_date_time) : null,
        end_times: recurrence.end_times || null,
        monthlyTypeUI: monthlyTypeUI,
        endTypeUI: endTypeUI,
      },
      { emitEvent: false }
    );
    // Read back the control's own just-patched value, not `meeting.recurrence` directly: the API's
    // raw shape and this control's normalized one (`|| null` above) disagree on how an inapplicable
    // field reads (undefined vs. null), which would make `isStoredRecurrencePatternUnchanged`'s
    // comparison spuriously fail for a perfectly unchanged series.
    this.originalRecurrence.set(form.get('recurrence')?.value as MeetingRecurrence | null);
  }

  private populateExistingLinks(): void {
    const linkAttachments = this.attachments().filter((attachment) => attachment.type === 'link');
    if (linkAttachments.length === 0) {
      return;
    }

    const importantLinksArray = this.form().get('important_links') as FormArray;
    while (importantLinksArray.length > 0) {
      importantLinksArray.removeAt(0);
    }

    linkAttachments.forEach((linkAttachment) => {
      importantLinksArray.push(
        new FormGroup({
          id: new FormControl(crypto.randomUUID()),
          title: new FormControl(linkAttachment.name),
          url: new FormControl(linkAttachment.link || ''),
          // Tracks the upstream attachment so the link isn't recreated on save
          uid: new FormControl(linkAttachment.uid),
        })
      );
    });
  }

  private needsCustomRecurrence(recurrence: MeetingRecurrence | null | undefined): boolean {
    if (!recurrence) return false;

    if (recurrence.repeat_interval && recurrence.repeat_interval !== 1) return true;
    if (recurrence.weekly_days && recurrence.weekly_days.split(',').length > 1) return true;
    // End conditions (end date or occurrence count) — exclude the sentinel, which means "never ends"
    if (recurrence.end_date_time && !isRecurrenceNeverEndSentinel(recurrence.end_date_time)) return true;
    if ((recurrence.end_times ?? 0) > 0) return true;

    return false;
  }

  private updateFormValidator(): void {
    const form = this.form();
    const originalStartTime = this.originalStartTime();

    if (this.isEditMode() && originalStartTime) {
      form.setValidators(editModeDateTimeValidator(originalStartTime));
    } else {
      // A new or duplicated meeting is measured from now. An edit is not checked here: its limit depends on the
      // meeting's last start, which only the API can read, so the API's refusal is shown instead (PCC-1739).
      form.setValidators([futureDateTimeValidator(), zoomExpiryHorizonValidator()]);
    }

    if (this.isOccurrenceEdit()) {
      form.addValidators(this.occurrenceWallTimeValidator());
    } else {
      // A single-occurrence edit's start date is explicitly meant to diverge from the series
      // pattern (that's what an override is) — this check only applies to a create or a
      // whole-series save, matching lfx-pcc#3874's precedent. The resolver reads what
      // prepareMeetingData() will actually submit, not the raw displayed next-occurrence stand-in
      // (GH-4944) -- see effectiveStartDateForRecurrenceCheck.
      form.addValidators(recurrenceMatchesStartDateValidator((group) => this.effectiveStartDateForRecurrenceCheck(group as FormGroup)));
    }

    form.updateValueAndValidity();
  }

  /**
   * The duration an occurrence edit opens on: its own, else the series' it inherits.
   * @description One source for hydration and {@link occurrenceHasChanges}, so an occurrence with no
   * duration of its own does not read as changed the moment it opens — which would enable Save and store
   * a needless override. `meeting` is passed during hydration, before {@link meeting} is set.
   */
  private occurrenceBaselineDuration(occurrence: MeetingOccurrence, meeting: Meeting | null = this.meeting()): number {
    return occurrence.duration || meeting?.duration || DEFAULT_DURATION;
  }

  /**
   * Rejects an occurrence start that falls in the series zone's spring-forward gap.
   * @description `combineDateTime` silently normalizes such a time (2:30 AM on a spring-forward day becomes
   * 3:30 AM), so it would pass the future check and move the occurrence to an instant the organizer never
   * picked. The same guard the reschedule-occurrence dialog applies; occurrence mode only, since the occurrence
   * endpoint always reads the time in the series zone.
   */
  private occurrenceWallTimeValidator(): ValidatorFn {
    return (group: AbstractControl): ValidationErrors | null => {
      const startDate: Date | null = group.get('startDate')?.value;
      const startTime: string | null = group.get('startTime')?.value;
      const timezone = this.meeting()?.timezone || group.get('timezone')?.value || getUserTimezone();

      if (!startDate || !startTime || group.get('startTime')?.invalid) {
        return null;
      }

      return wallTimeExistsInTimezone(startDate, startTime, timezone) ? null : { nonexistentWallTime: true };
    };
  }

  private processRegistrantOperations(meetingId: string): Observable<MeetingRegistrantOperationResult[]> {
    const operations = this.buildRegistrantOperations(meetingId);
    if (operations.length === 0) {
      return of([]);
    }

    return concat(...operations).pipe(toArray(), take(1));
  }

  private buildRegistrantOperations(meetingId: string): Observable<MeetingRegistrantOperationResult>[] {
    const operations: Observable<MeetingRegistrantOperationResult>[] = [];
    const registrantUpdates = this.registrantUpdates();

    if (registrantUpdates.toDelete.length > 0) {
      operations.push(
        this.meetingService.deleteMeetingRegistrants(meetingId, registrantUpdates.toDelete).pipe(
          map((response: BatchRegistrantOperationResponse<string>) => ({
            type: 'delete' as const,
            success: response.summary.successful,
            failed: response.summary.failed,
          })),
          catchError((error: unknown) => {
            console.error('Error deleting guests:', error);
            return of({ type: 'delete' as const, success: 0, failed: registrantUpdates.toDelete.length });
          })
        )
      );
    }

    if (registrantUpdates.toUpdate.length > 0) {
      operations.push(
        this.meetingService.updateMeetingRegistrants(meetingId, registrantUpdates.toUpdate).pipe(
          map((response: BatchRegistrantOperationResponse<MeetingRegistrant>) => ({
            type: 'update' as const,
            success: response.summary.successful,
            failed: response.summary.failed,
          })),
          catchError((error: unknown) => {
            console.error('Error updating guests:', error);
            return of({ type: 'update' as const, success: 0, failed: registrantUpdates.toUpdate.length });
          })
        )
      );
    }

    if (registrantUpdates.toAdd.length > 0) {
      // Guests can be queued before the meeting exists, so the payloads carry an empty `meeting_id`.
      // This is the first point that knows the saved id.
      const toAdd = registrantUpdates.toAdd.map((registrant) => ({ ...registrant, meeting_id: meetingId }));

      operations.push(
        this.meetingService.addMeetingRegistrants(meetingId, toAdd).pipe(
          map((response: BatchRegistrantOperationResponse<MeetingRegistrant>) => ({
            type: 'add' as const,
            success: response.summary.successful,
            failed: response.summary.failed,
            ...(response.without_group?.length ? { withoutGroup: response.without_group } : {}),
          })),
          catchError((error: unknown) => {
            console.error('Error inviting guests:', error);
            return of({ type: 'add' as const, success: 0, failed: registrantUpdates.toAdd.length });
          })
        )
      );
    }

    return operations;
  }

  private processAttachmentOperations(meetingId: string): Observable<MeetingAttachmentOperationResults | null> {
    // Snapshot every collection up front. These steps run between HTTP round-trips, and `initialize()`
    // swaps in a fresh FormGroup — re-reading per step would upload a later open's files and links
    // against this meeting's id, and would silently drop this open's own queue.
    const generation = this.generation;
    const attachmentIdsToDelete = this.pendingAttachmentDeletions();
    const attachmentsToUpload = this.unsavedAttachments();
    const linksToSave = this.unsavedLinks();

    if (attachmentIdsToDelete.length === 0 && attachmentsToUpload.length === 0 && linksToSave.length === 0) {
      return of(null);
    }

    // Deletions before uploads before links, so a removed link isn't re-created in the same pass.
    return this.deletePendingAttachments(meetingId, attachmentIdsToDelete).pipe(
      // Same reason the snapshot exists: by the time the deletes come back the composer may have been
      // reopened, and the queue this would edit belongs to that new open, not to this save.
      tap((deletions) => {
        if (generation === this.generation) {
          this.dropDeletedFromQueue(attachmentIdsToDelete, deletions.failures);
        }
      }),
      switchMap((deletions) =>
        this.savePendingAttachments(meetingId, attachmentsToUpload).pipe(
          switchMap((uploads) => this.saveLinkAttachments(meetingId, linksToSave).pipe(map((links) => ({ deletions, uploads, links }))))
        )
      ),
      take(1)
    );
  }

  private deletePendingAttachments(meetingId: string, attachmentIdsToDelete: string[]): Observable<MeetingAttachmentOperationResults['deletions']> {
    if (attachmentIdsToDelete.length === 0) {
      return of({ successes: 0, failures: [] });
    }

    return from(attachmentIdsToDelete).pipe(
      mergeMap(
        (attachmentId) =>
          this.meetingService.deleteMeetingAttachment(meetingId, attachmentId).pipe(
            map(() => ({ success: attachmentId, failure: null as string | null })),
            catchError(() => of({ success: null as string | null, failure: attachmentId }))
          ),
        MEETING_ATTACHMENT_WRITE_CONCURRENCY
      ),
      toArray(),
      map((results) => ({
        successes: results.filter((result) => result.success).length,
        failures: results.filter((result) => result.failure).map((result) => result.failure!),
      })),
      take(1)
    );
  }

  private savePendingAttachments(meetingId: string, attachmentsToSave: PendingAttachment[]): Observable<MeetingAttachmentOperationResults['uploads']> {
    if (attachmentsToSave.length === 0) {
      return of({ successes: [], failures: [] });
    }

    return from(attachmentsToSave).pipe(
      mergeMap(
        (attachment) =>
          this.meetingService
            .uploadMeetingFile(meetingId, attachment.file, {
              name: attachment.fileName,
              file_size: attachment.fileSize,
              file_type: attachment.mimeType,
            })
            .pipe(
              map((result) => ({ success: result, failure: null })),
              catchError((error: unknown) => of({ success: null, failure: { fileName: attachment.fileName, error } }))
            ),
        MEETING_ATTACHMENT_WRITE_CONCURRENCY
      ),
      toArray(),
      map((results) => ({
        successes: results.filter((result) => result.success).map((result) => result.success!),
        failures: results.filter((result) => result.failure).map((result) => result.failure!),
      })),
      take(1)
    );
  }

  /**
   * Drops the ids this pass deleted from the queue, keeping the ones it failed on.
   * @description Anything queued while the save was in flight is left alone — clearing the whole queue
   * would discard it silently.
   */
  private dropDeletedFromQueue(attemptedIds: string[], failedIds: string[]): void {
    const deleted = new Set(attemptedIds.filter((id) => !failedIds.includes(id)));

    if (deleted.size === 0) {
      return;
    }

    this.pendingAttachmentDeletions.update((ids) => ids.filter((id) => !deleted.has(id)));
  }

  /** Files picked in this open that haven't been uploaded yet. */
  private unsavedAttachments(): PendingAttachment[] {
    return this.pendingAttachments.filter((attachment) => !attachment.uploading && !attachment.uploadError && !attachment.uploaded && attachment.file);
  }

  /** Links that still need creating upstream — a uid means the link already exists there. */
  private unsavedLinks(): ImportantLinkFormValue[] {
    const importantLinksArray = this.form().get('important_links') as FormArray;

    return (importantLinksArray.value as ImportantLinkFormValue[]).filter((link) => link.title && link.url && !link.uid);
  }

  private hasUnsavedLinks(): boolean {
    return this.unsavedLinks().length > 0;
  }

  private saveLinkAttachments(meetingId: string, linksToSave: ImportantLinkFormValue[]): Observable<MeetingAttachmentOperationResults['links']> {
    if (linksToSave.length === 0) {
      return of({ successes: [], failures: [] });
    }

    return from(linksToSave).pipe(
      mergeMap(
        (link) =>
          this.meetingService.createMeetingAttachment(meetingId, { type: 'link', category: 'Other', name: link.title, link: link.url }).pipe(
            map((result) => ({ success: result, failure: null })),
            catchError((error: unknown) => of({ success: null, failure: { linkName: link.title, error } }))
          ),
        MEETING_ATTACHMENT_WRITE_CONCURRENCY
      ),
      toArray(),
      map((results) => ({
        successes: results.filter((result) => result.success).map((result) => result.success!),
        failures: results.filter((result) => result.failure).map((result) => result.failure!),
      })),
      take(1)
    );
  }

  /** Whether anything queued on the form still needs the saved meeting's id to be persisted. */
  private hasPendingDependentWork(): boolean {
    const registrants = this.registrantUpdates();

    return (
      this.unsavedAttachments().length > 0 ||
      this.pendingAttachmentDeletions().length > 0 ||
      this.hasUnsavedLinks() ||
      registrants.toAdd.length > 0 ||
      registrants.toUpdate.length > 0 ||
      registrants.toDelete.length > 0
    );
  }

  /** Warns when attachment or registrant work partially failed; the caller owns the success toast. */
  private reportDependentResults(
    attachments: MeetingAttachmentOperationResults | null,
    registrants: MeetingRegistrantOperationResult[],
    wasEditMode: boolean
  ): void {
    this.reportGuestsWithoutGroup(registrants);

    const failures = this.describeDependentFailures(attachments, registrants);

    if (!failures) {
      return;
    }

    this.messageService.add({
      severity: 'warn',
      summary: wasEditMode ? 'Meeting Updated' : 'Meeting Created',
      detail: `${failures} could not be saved. You can manage them later.`,
    });
  }

  /**
   * Warns about a partial save whose composer has already moved on.
   * @description Same failures, different framing. The drawer on screen belongs to another meeting by
   * now, so "you can manage them later" would point at the wrong form; this says which meeting the
   * warning is about and that the open draft is untouched. Nothing here reads or writes the current
   * open's state — the queues it would have mutated are the new open's.
   */
  private reportStaleDependentResults(
    attachments: MeetingAttachmentOperationResults | null,
    registrants: MeetingRegistrantOperationResult[],
    wasEditMode: boolean
  ): void {
    this.reportGuestsWithoutGroup(registrants);

    const failures = this.describeDependentFailures(attachments, registrants);

    if (!failures) {
      return;
    }

    this.messageService.add({
      severity: 'warn',
      summary: 'Partially saved',
      detail: `The meeting you ${wasEditMode ? 'updated' : 'created'} saved, but ${failures} did not. Your current draft is unaffected.`,
    });
  }

  /**
   * Tells the organizer which guests were added without the group they were picked from (PCC-1745).
   * @description Runs ahead of the failure reporters' early return, because a save where every guest was added
   * has no failures to report yet still needs this notice. It names guests and groups only, not the form, so
   * it is the same for a save whose composer has since moved on. The text carries guest emails, so the toast is
   * masked from Session Replay like the other guest toasts.
   */
  private reportGuestsWithoutGroup(registrants: MeetingRegistrantOperationResult[]): void {
    const detail = describeGuestsWithoutGroup(registrants.flatMap((result) => result.withoutGroup ?? []));

    if (detail) {
      this.messageService.add({ severity: 'warn', summary: 'Guests not linked to their group', detail, life: 10000, styleClass: 'dd-privacy-mask' });
    }
  }

  /**
   * Tallies and logs the guest and resource failures from one save, or `null` when there were none.
   * @description The counting and the `console.error` calls are shared by both reporters, so the two
   * can't drift into disagreeing about what counts as a failure.
   */
  private describeDependentFailures(attachments: MeetingAttachmentOperationResults | null, registrants: MeetingRegistrantOperationResult[]): string | null {
    const registrantFailures = registrants.reduce((sum, result) => sum + result.failed, 0);
    let attachmentFailures = 0;

    if (attachments) {
      attachmentFailures = attachments.deletions.failures.length + attachments.uploads.failures.length + attachments.links.failures.length;

      attachments.uploads.failures.forEach((failure) => console.error(`Failed to upload attachment ${failure.fileName}:`, failure.error));
      attachments.links.failures.forEach((failure) => console.error(`Failed to add link ${failure.linkName}:`, failure.error));
      attachments.deletions.failures.forEach((attachmentId) => console.error(`Failed to delete attachment ${attachmentId}`));
    }

    if (registrantFailures === 0 && attachmentFailures === 0) {
      return null;
    }

    const failureParts: string[] = [];
    if (registrantFailures > 0) failureParts.push(`${registrantFailures} guest(s)`);
    if (attachmentFailures > 0) failureParts.push(`${attachmentFailures} resource(s)`);

    return failureParts.join(' and ');
  }
}
