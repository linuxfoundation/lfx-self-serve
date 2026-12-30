// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, input, signal, type Signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { UserSearchComponent } from '@components/user-search/user-search.component';
import { COMPOSER_ATTENDEE_LOCK, PEOPLE_SEARCH_MEETINGS_HELP, PEOPLE_SEARCH_PLACEHOLDER, SHOW_MEETING_ATTENDEES_FEATURE } from '@lfx-one/shared/constants';
import type {
  ComposerGuestRemovalBatch,
  ComposerGuestRow,
  CommitteeMember,
  ManualGuestDialogResult,
  MeetingCommittee,
  MeetingGuestAttendance,
  MeetingRegistrantWithState,
  MeetingSelfGuest,
} from '@lfx-one/shared/interfaces';
import {
  avatarInitials,
  getPersonCompanyName,
  getSavedAttendeeVisibility,
  getShowMeetingAttendeesLockedNote,
  isMeetingInviteResponsesEnabled,
  isMeetingSelfGuestListed,
  isSameOccurrenceId,
} from '@lfx-one/shared/utils';
import { MeetingInviteResendService } from '@services/meeting-invite-resend.service';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { controlValueSignal } from '@shared/utils/form-control-signals.util';
import { updateTruncatedKeys } from '@shared/utils/truncation.util';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { take } from 'rxjs';

import { MeetingCommitteeManagerComponent } from '../../components/meeting-committee-manager/meeting-committee-manager.component';
import { ManualGuestDialogComponent } from '../manual-guest-dialog/manual-guest-dialog.component';
import { MeetingComposerFormService } from '../meeting-composer-form.service';

/**
 * Guests section of the meeting composer (GH-1457).
 * @description Guests are editable before the meeting exists: the list lives on
 * `MeetingComposerFormService`, which derives the `RegistrantPendingChanges` persisted in the same
 * submit that creates the meeting. That removes the wizard's "create the meeting first" gate.
 */
@Component({
  selector: 'lfx-composer-guests',
  imports: [ButtonComponent, ConfirmDialogModule, InputTextComponent, ToggleComponent, UserSearchComponent, MeetingCommitteeManagerComponent, TooltipModule],
  providers: [ConfirmationService],
  templateUrl: './composer-guests.component.html',
})
export class ComposerGuestsComponent {
  private readonly meetingService = inject(MeetingService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  /** Adds and removes are otherwise silent rows changing below; it re-announces a repeated message, which a bound region would not. */
  protected readonly liveAnnouncer = inject(LiveAnnouncer);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly formService = inject(MeetingComposerFormService);
  protected readonly inviteResend = inject(MeetingInviteResendService);
  private readonly userService = inject(UserService);

  public readonly form = input.required<FormGroup>();

  protected readonly quickAddForm = this.meetingService.createRegistrantFormGroup();

  /** Free-text filter over the invited list; local to the view, never part of the meeting form. */
  protected readonly guestFilterForm = new FormGroup({ query: new FormControl('', { nonNullable: true }) });
  protected readonly guestFilter: Signal<string> = toSignal(this.guestFilterForm.controls.query.valueChanges, { initialValue: '' });
  /** Removals since the last add or dismiss, undone together; see `undoBatch` for when that is still safe. */
  protected readonly removalBatch = signal<ComposerGuestRemovalBatch | null>(null);
  /** Group chips whose label is currently cut off, by row `trackId`; only those get a tooltip. */
  protected readonly truncatedGroupChips = signal<ReadonlySet<string>>(new Set());

  protected readonly showMeetingAttendeesFeature = SHOW_MEETING_ATTENDEES_FEATURE;
  /** The guest search's shared copy (#7346): it searches the `v1_meeting_registrant` index. */
  protected readonly guestSearchPlaceholder = PEOPLE_SEARCH_PLACEHOLDER;
  protected readonly guestSearchHelp = PEOPLE_SEARCH_MEETINGS_HELP;

  private readonly meetingTypeValue: Signal<string | null> = controlValueSignal<string>(this.form, 'meeting_type');
  private readonly restrictedValue: Signal<boolean | null> = controlValueSignal<boolean>(this.form, 'restricted');
  protected readonly showAttendeesToggleNote: Signal<string | null> = computed(() =>
    getShowMeetingAttendeesLockedNote(this.meetingTypeValue(), this.restrictedValue(), COMPOSER_ATTENDEE_LOCK)
  );
  /**
   * The loaded meeting's sharing decision for the group picker; `null` when there is none to report.
   * @description Read through the composer lock, like hydration, so the picker and the toggle agree. A
   * restricted meeting reports its stored choice (a missing flag reads as decided *off*), so a linked
   * group's default can't switch sharing on for an existing meeting just because it was opened here. A
   * board meeting reports no decision, as everywhere else; `null` on a create.
   */
  protected readonly savedAttendeeVisibility: Signal<boolean | null> = computed(() =>
    getSavedAttendeeVisibility(this.formService.meeting(), COMPOSER_ATTENDEE_LOCK)
  );

  /**
   * The committees currently on the form, for the group manager to render as selected.
   * @description A named signal rather than `form().get(...)` in the template: only signal reads,
   * computed values and pipes belong there (`docs/reviews/frontend-checklist.md` section 4). Empty
   * rather than null while the control is unset, since the manager takes a list.
   */
  private readonly committeesValue: Signal<MeetingCommittee[] | null> = controlValueSignal<MeetingCommittee[]>(this.form, 'committees');
  protected readonly selectedCommittees: Signal<MeetingCommittee[]> = computed(() => this.committeesValue() ?? []);

  protected readonly isOccurrenceEdit: Signal<boolean> = this.formService.isOccurrenceEdit;
  /**
   * Guests on screen: every live guest, or — editing one occurrence — those invited to every occurrence
   * plus those invited to this one. Guests scoped to other occurrences are left out but stay in
   * `formService.guests()`, so nothing is queued against them.
   */
  protected readonly visibleGuests = computed(() =>
    this.formService.guests().filter((guest) => guest.state !== 'deleted' && this.appliesToEditedOccurrence(guest))
  );
  protected readonly guestCount = computed(() => this.visibleGuests().length);

  /**
   * The guests an invitation has actually gone out to.
   * @description `invite_accepted` only means something for a registrant that exists upstream: a
   * row still in the `new` state has not been asked yet, so counting it as unaccepted would read
   * as a wall of non-responses the moment somebody adds a group. It is the denominator of the
   * acceptance summary for that reason, not `guestCount()`.
   */
  protected readonly invitedGuests: Signal<MeetingRegistrantWithState[]> = computed(() => this.visibleGuests().filter((guest) => guest.state !== 'new'));
  protected readonly invitedGuestCount: Signal<number> = computed(() => this.invitedGuests().length);
  protected readonly acceptedGuestCount: Signal<number> = computed(() => this.invitedGuests().filter((guest) => guest.invite_accepted === true).length);
  protected readonly declinedGuestCount: Signal<number> = computed(() => this.invitedGuests().filter((guest) => guest.invite_accepted === false).length);
  /**
   * Invited, but neither a yes nor a no yet.
   * @description Derived by exclusion rather than as `=== null` so a registrant that arrives with
   * the field absent lands here instead of vanishing from the breakdown: "awaiting a reply" is
   * true of an unknown response, and the three counts have to add up to `invitedGuestCount()`.
   */
  protected readonly pendingGuestCount: Signal<number> = computed(
    () => this.invitedGuests().filter((guest) => guest.invite_accepted !== true && guest.invite_accepted !== false).length
  );

  /**
   * The full RSVP split, for the tooltip on the acceptance summary.
   * @description The visible line answers "how many are in?" — the number issue #1457 asks for —
   * and hiding the rest keeps a stats line that already carries the group/direct split to one
   * row. The difference between a decline and a silence is what an organizer chases, though, so
   * it is a hover away rather than gone.
   */
  protected readonly acceptanceBreakdown: Signal<string> = computed(
    () => `${this.acceptedGuestCount()} accepted \u00b7 ${this.declinedGuestCount()} declined \u00b7 ${this.pendingGuestCount()} awaiting a reply`
  );

  protected readonly acceptanceSummary: Signal<string> = computed(() => `${this.acceptedGuestCount()} of ${this.invitedGuestCount()} accepted`);

  /**
   * The visible line and the hover detail, joined for assistive tech.
   * @description The breakdown hangs off `pTooltip`, which renders a styled element of its own —
   * not the native `title` affordance a screen reader announces. `tooltipEvent="both"` puts it in
   * front of a keyboard user; this label is what puts it in front of a screen-reader user, and it
   * has to repeat the visible text because `aria-label` replaces an element's content rather than
   * adding to it. Reading the breakdown alone would drop the summary entirely, not de-duplicate it.
   * The span carries `role="note"` for the same label to be honoured at all — see the template.
   */
  protected readonly acceptanceLabel: Signal<string> = computed(() => `${this.acceptanceSummary()} \u00b7 ${this.acceptanceBreakdown()}`);

  /**
   * Whether this meeting collects RSVPs at all.
   * @description `invite_accepted` is only ever populated for a meeting with invite responses
   * enabled. With the toggle off nobody can answer, so every invited guest stays "awaiting a
   * reply" forever and the summary reads as a guest list ignoring the organizer — a number they
   * cannot act on and did not ask for. Same gate the other RSVP surfaces apply
   * (`meeting-card.component.ts:191`, `meeting-registrants-display.component.ts:77`). In create
   * mode there is no meeting yet, which the util already answers `false` for, and nothing has
   * been invited there to summarise either.
   */
  protected readonly inviteResponsesEnabled: Signal<boolean> = computed(() => isMeetingInviteResponsesEnabled(this.formService.meeting()));

  /** The acceptance line needs both an RSVP worth reporting and somebody to report it for. */
  protected readonly showAcceptanceSummary: Signal<boolean> = computed(() => this.inviteResponsesEnabled() && this.invitedGuestCount() > 0);

  /**
   * The guest list, with every derived string resolved once per change.
   * @description Rendered instead of `visibleGuests()` directly: these strings used to be method
   * calls in the template, which Angular re-evaluates on every change-detection pass — the display
   * name three times per row and the secondary line twice. Computing them here runs each once per
   * guest, and only when the list itself changes.
   */
  protected readonly guestRows: Signal<ComposerGuestRow[]> = this.initGuestRows();
  /** The invited rows narrowed by {@link guestFilter}, from the first character typed. */
  protected readonly filteredGuestRows: Signal<ComposerGuestRow[]> = this.initFilteredGuestRows();

  /**
   * Grid for the step; see the template comment for the row/column placement.
   * @description From `lg` up: a main column plus a 340px groups rail, rows of search / list (fills the rest,
   * never under 320px) / switch. Below `lg`: one column in DOM order — search, groups, list, switch. Editing
   * one occurrence drops the groups and the switch, leaving search and list.
   */
  protected readonly layoutClass: Signal<string> = computed(() =>
    this.isOccurrenceEdit()
      ? 'grid flex-1 grid-cols-1 grid-rows-[auto_minmax(320px,1fr)] gap-y-4'
      : 'grid flex-1 grid-cols-1 grid-rows-[auto_auto_minmax(320px,1fr)_auto] gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_minmax(320px,1fr)_auto]'
  );

  /** Accessible name for the compact attendees switch, carrying the lock note when there is one. */
  protected readonly showAttendeesAriaLabel: Signal<string> = computed(() => {
    const note = this.showAttendeesToggleNote();
    return note ? `${this.showMeetingAttendeesFeature.title}. ${note}` : this.showMeetingAttendeesFeature.title;
  });

  /**
   * Emails already on the meeting, for the duplicate guard.
   * @description Built from every live guest, not just the visible ones: editing one occurrence hides guests
   * scoped to other occurrences, and adding one of them here again could be rejected upstream at save time.
   */
  protected readonly invitedEmails: Signal<Set<string>> = computed(
    () =>
      new Set(
        this.formService
          .guests()
          .filter((guest) => guest.state !== 'deleted')
          .map((guest) => guest.email?.toLowerCase() ?? '')
      )
  );

  /** The signed-in user as a guest, for "Add myself"; `null` until the lookup resolves, and on the server. */
  protected readonly selfGuest: Signal<MeetingSelfGuest | null> = toSignal(this.userService.getMeetingSelfGuest(), { initialValue: null });

  /**
   * Whether to offer "Add myself".
   * @description Hidden while the list is loading or failed to load, since it may be incomplete, and when
   * the user is already invited under one of their known emails or their LFID, so they can't get a second
   * invite at another address. Checked against every live guest, like the duplicate guard in `addDirectGuest`.
   */
  protected readonly canAddSelf: Signal<boolean> = computed(() => {
    const self = this.selfGuest();
    if (!self || this.formService.guestsLoading() || this.formService.guestsLoadFailed()) {
      return false;
    }

    return !isMeetingSelfGuestListed(
      self,
      this.formService.guests().filter((guest) => guest.state !== 'deleted')
    );
  });

  /**
   * The removals Undo can still put back; `null` once the list has changed in any other way.
   * @description Undo restores the list as it was before the first removal, which is only right while
   * those removals are all that changed it. A group pick, a filter change or an add rewrites rows Undo
   * would then clobber or duplicate, so any of them withdraws it rather than trying to merge.
   */
  protected readonly undoBatch: Signal<ComposerGuestRemovalBatch | null> = computed(() => {
    const batch = this.removalBatch();
    return batch && this.isBatchCurrent(batch) ? batch : null;
  });

  /** One removal names the guest; more are counted, since Undo brings them all back together. */
  protected readonly undoMessage: Signal<string> = computed(() => {
    const labels = this.undoBatch()?.labels ?? [];
    return labels.length === 1 ? `${labels[0]} removed.` : `${labels.length} guests removed.`;
  });

  /** Each selected group with its voting-status filter: narrowing a filter can drop a group guest as surely as deselecting the group. */
  private readonly committeeKey: Signal<string> = computed(() =>
    this.selectedCommittees()
      .map((committee) => `${committee.uid}:${[...(committee.allowed_voting_statuses ?? [])].sort().join('|')}`)
      .sort()
      .join(',')
  );

  /**
   * Adds the person picked from search straight to the invited list.
   * @description The directory can return a person without a usable first/last name, which the add
   * payload requires. Handing those to the dialog prefilled beats dropping the pick silently.
   * No per-pick confirmation: nothing is sent until the composer's Next / Save changes.
   */
  protected onUserSelected(): void {
    if (this.quickAddForm.valid) {
      const guest = this.quickAddForm.value as Record<string, unknown>;
      this.quickAddForm.reset();
      this.addDirectGuest(guest);
      return;
    }

    const prefill = this.quickAddForm.value;
    this.quickAddForm.reset();
    this.openManualDialog(prefill);
  }

  protected onOpenManualDialog(): void {
    this.openManualDialog(null);
  }

  /**
   * Adds the signed-in user as a regular guest, with their profile details.
   * @description The add payload requires both names, so a profile missing one opens the manual dialog
   * prefilled instead, as a search pick does. The guest added that way is an ordinary one: the LFID and
   * avatar are only sent for a guest whose identity came straight from the user's own profile.
   */
  protected onAddSelf(): void {
    const self = this.selfGuest();
    if (!self) return;

    const details = { email: self.email, first_name: self.first_name, last_name: self.last_name, job_title: self.job_title, org_name: self.org_name };
    if (!self.first_name || !self.last_name) {
      this.openManualDialog(details);
      return;
    }

    const added = this.addDirectGuest({ ...details, host: false, username: self.username, avatar_url: self.avatar_url, selfAdded: true });
    if (added?.tempId) {
      this.focusGuestRemoveButton(added.tempId);
    }
  }

  /** Puts back every guest removed since the last add or dismiss, exactly as the list was before them. */
  protected onUndoRemove(): void {
    const batch = this.undoBatch();
    this.removalBatch.set(null);
    if (!batch) return;

    this.formService.setGuests(batch.before);
    // Group guests' emails were suppressed as they were removed; without this, reconciliation would keep them out.
    this.formService.suppressedGuestEmails.set(batch.suppressedBefore);

    const count = batch.labels.length;
    const message = count === 1 ? `${batch.labels[0]} restored to the guest list.` : `${count} guests restored to the guest list.`;
    void this.liveAnnouncer.announce(message, 'polite');
    this.focusGuestRemoveButton(batch.focusTrackId);
  }

  protected onDismissUndo(): void {
    this.removalBatch.set(null);
    // The dismiss button held focus and is gone with the notice; no row to return to, so the search takes it.
    this.focusGuestRemoveButton(null);
  }

  /**
   * Resend is only offered once the meeting exists upstream (edit mode) and the guest is saved.
   * @description Edit-only, not {@link MeetingComposerFormService#needsHydration} — a duplicate's
   * guests are tagged `'new'` (#6847) and the meeting itself doesn't exist until the organizer saves,
   * so there is no upstream invite yet to resend.
   */
  protected canResendInvite(guest: MeetingRegistrantWithState): boolean {
    return this.formService.isEditMode() && !!this.formService.meetingId() && this.inviteResend.canResend(guest);
  }

  protected onRequestResendInvite(guest: MeetingRegistrantWithState): void {
    const meetingId = this.formService.meetingId();
    if (meetingId) {
      this.inviteResend.confirmAndResend(this.confirmationService, meetingId, guest);
    }
  }

  /**
   * Flips a guest's Meeting Host flag in place.
   * @description A saved guest becomes `'modified'`, which `setGuests` turns into an update on save; a guest
   * that was never saved stays `'new'` and carries the flag into its create. Matched by the same
   * `uid`/`tempId` identity the remove handler uses, so a keyless row can't flip another keyless row.
   */
  protected onToggleHost(guest: MeetingRegistrantWithState): void {
    const host = !guest.host;
    this.patchGuest(guest, { host, hostEdited: true });

    void this.liveAnnouncer.announce(
      `${this.guestLabel(guest)} ${host ? 'is now a meeting host' : 'is no longer a meeting host'}. Save the meeting to apply.`,
      'polite'
    );
  }

  /** Sets a guest's attendance in place, saved the same way as a host change. */
  protected onSetAttendance(guest: MeetingRegistrantWithState, value: string | null): void {
    const attendance: MeetingGuestAttendance = value === 'optional' ? 'optional' : 'required';
    if ((guest.attendance ?? 'required') !== attendance) {
      this.patchGuest(guest, { attendance, attendanceEdited: true });
    }
  }

  protected onRemoveGuest(guest: MeetingRegistrantWithState): void {
    const label = this.guestLabel(guest);
    // When editing or duplicating, Undo appears above the list (#6847 — a duplicate starts with a
    // prefilled list the same way edit does); focus goes to a neighbouring row, so say Undo is there.
    const undoHint = this.formService.needsHydration() ? ' Undo is available above the list.' : '';
    void this.liveAnnouncer.announce(`${label} removed from the guest list.${undoHint}`, 'polite');

    // Null, not `undefined`, so the reduce below can tell "no identity" apart from a key that
    // happens to be missing on the candidate: `undefined === undefined` matched every other
    // keyless row, and removing one such guest dropped all of them.
    const key = guest.uid || guest.tempId || null;

    // The focused remove button goes with its row, so hand focus to the nearest row after it that still
    // has one (or before it), keeping the place for removing several in a row. Rows without a remove
    // button (series-wide guests in an occurrence edit) are skipped, and so are keyless rows, whose track
    // id is their index and shifts with the removal. With none left, focus falls back to the search.
    const rows = this.filteredGuestRows();
    const at = rows.findIndex((row) => row.guest === guest);
    const focusable = (row: ComposerGuestRow): boolean => row.removable && !!(row.guest.uid || row.guest.tempId);
    const neighbour = at === -1 ? undefined : (rows.slice(at + 1).find(focusable) ?? rows.slice(0, at).reverse().find(focusable));
    // `trackId` is exactly what the template builds the button's test id from, so the two can't drift apart.
    this.focusGuestRemoveButton(neighbour?.trackId ?? null);

    // Undo only when editing or duplicating: a removed guest there is pulled from an existing invite
    // list (the source meeting's own guests, for a duplicate — #6847), so losing one to a stray click
    // shouldn't mean re-finding them by search. On a create nobody is invited yet, and picking the
    // person again is the whole way back. A removal joins the current batch while the list is still as
    // the last one left it; otherwise it starts a new one.
    const ongoing = this.formService.needsHydration() ? this.undoBatch() : null;
    const base = ongoing ?? {
      before: this.formService.guests(),
      suppressedBefore: new Set(this.formService.suppressedGuestEmails()),
      committeeKey: this.committeeKey(),
      labels: [],
      focusTrackId: key,
    };

    // A group re-emission would otherwise undo the removal — re-adding an unsaved group guest, or
    // un-deleting a saved one who is still a member of a selected group. Only group guests are
    // suppressed: a removed direct guest with the same email must stay addable through a group later.
    if (guest.type === 'committee') {
      this.formService.suppressGuestEmail(guest.email);
    }

    this.formService.updateGuests((current) =>
      current.reduce<MeetingRegistrantWithState[]>((kept, candidate) => {
        // The same two rungs `guestRows` tracks by, with the same last resort: a guest carrying
        // neither is only identifiable by reference. `guestRows` can fall back to the render index
        // because it is keying a list it is iterating; this is mutating the array that list came
        // from, so the object itself is the only stable handle left.
        const isRemoved = key === null ? candidate === guest : (candidate.uid || candidate.tempId) === key;

        if (!isRemoved) {
          kept.push(candidate);
          return kept;
        }

        // A guest that was never saved upstream just disappears; a saved one has to be reported as a
        // deletion, so it stays in the list carrying the 'deleted' state.
        if (candidate.state !== 'new') {
          kept.push({ ...candidate, state: 'deleted' });
        }

        return kept;
      }, [])
    );

    if (this.formService.needsHydration()) {
      this.removalBatch.set({ ...base, labels: [...base.labels, label], signature: this.guestListSignature() });
    }
  }

  protected onCommitteeMembersChange(members: CommitteeMember[]): void {
    this.formService.syncCommitteeMembers(members);
  }

  /** Records whether a group chip's label is cut off, so its tooltip only shows when it adds something. */
  protected onGroupChipEnter(trackId: string, event: Event): void {
    this.truncatedGroupChips.set(updateTruncatedKeys(this.truncatedGroupChips(), trackId, event.currentTarget as HTMLElement));
  }

  /**
   * @param hostEdited Set when `formValue['host']` came from a form that showed the organizer an explicit
   *   "Meeting Host" checkbox (the manual dialog) rather than a default the caller hardcoded (quick-add
   *   search, which never renders the checkbox, and "Add myself") — so a duplicate guest-load retry can
   *   tell this guest's host choice was a deliberate edit even when it matches a freshly loaded source
   *   registrant's own `host: false` default (#6991 review).
   */
  protected addDirectGuest(formValue: Record<string, unknown>, announce = true, hostEdited = false): MeetingRegistrantWithState | null {
    const email = (formValue['email'] as string | null) ?? '';

    if (email && this.invitedEmails().has(email.toLowerCase())) {
      const onScreen = this.visibleGuests().some((guest) => guest.email?.toLowerCase() === email.toLowerCase());
      const detail = onScreen ? `${email} is already on the guest list.` : `${email} is already invited to another occurrence of this meeting.`;
      this.messageService.add({ severity: 'warn', summary: 'Already invited', detail });
      return null;
    }

    const guest: MeetingRegistrantWithState = {
      ...this.formService.newGuestDefaults(),
      email,
      first_name: (formValue['first_name'] as string | null) ?? '',
      last_name: (formValue['last_name'] as string | null) ?? '',
      job_title: (formValue['job_title'] as string | null) || null,
      org_name: (formValue['org_name'] as string | null) || null,
      host: (formValue['host'] as boolean | null) ?? false,
      avatar_url: (formValue['avatar_url'] as string | null) || null,
      username: (formValue['username'] as string | null) || null,
      type: 'direct',
      ...(formValue['selfAdded'] === true ? { selfAdded: true } : {}),
      ...(hostEdited ? { hostEdited: true } : {}),
    };

    this.formService.updateGuests((current) => [guest, ...current]);
    // Undo restores the list as it was before the removals, so it would drop this guest again.
    this.removalBatch.set(null);
    if (announce) {
      void this.liveAnnouncer.announce(`${this.guestLabel(guest)} added to the guest list.`, 'polite');
    }
    return guest;
  }

  /**
   * Opens the manual guest dialog and adds the guest it returns.
   * @description With `onDone`, the guest is handed there instead, once the dialog is destroyed: PrimeNG won't open a second one until then.
   */
  protected openManualDialog(prefill: Record<string, unknown> | null, onDone?: (guest: Record<string, unknown> | null) => void): void {
    const dialogRef = this.dialogService.open(ManualGuestDialogComponent, {
      header: 'Add guest manually',
      width: 'min(560px, 94vw)',
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { prefill },
    }) as DynamicDialogRef;

    let returned: Record<string, unknown> | null = null;
    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result: ManualGuestDialogResult | undefined) => {
      returned = result?.guest ?? null;
      if (returned && !onDone) {
        this.addDirectGuest(returned, true, true);
      }
    });
    if (onDone) {
      dialogRef.onDestroy.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => onDone(returned));
    }
  }

  protected guestLabel(guest: MeetingRegistrantWithState): string {
    return [guest.first_name, guest.last_name].filter(Boolean).join(' ') || guest.email || 'Guest';
  }

  /**
   * Matches the start of any word in the name, the secondary line (email · title · org) or the email — so "a"
   * narrows to Anna and Andre rather than every name containing an "a" — and also the start of each whole
   * value, so a typed or pasted email ("ada.byron@…") or hyphenated name still matches.
   */
  private initFilteredGuestRows(): Signal<ComposerGuestRow[]> {
    return computed(() => {
      const term = this.guestFilter().trim().toLowerCase();

      if (!term) {
        return this.guestRows();
      }

      const matches = (value: string | null | undefined): boolean => {
        const text = (value ?? '').toLowerCase();
        return text.startsWith(term) || text.split(/[\s@._\-·,()]+/).some((word) => word.startsWith(term));
      };

      return this.guestRows().filter((row) => matches(row.displayName) || matches(row.secondaryLine) || matches(row.guest.email));
    });
  }

  private initGuestRows(): Signal<ComposerGuestRow[]> {
    return computed(() =>
      this.visibleGuests().map((guest, index) => {
        // Filtered and joined rather than interpolated into a template literal. The template this
        // replaced rendered the two names with `{{ }}`, which prints nothing for a nullish value; a
        // literal prints the string `"undefined"`. Both names are typed as required, so this only
        // matters for a registrant that arrives from upstream without one — but that is exactly the
        // row where a visible `"undefined"` would be worst.
        const displayName = [guest.first_name, guest.last_name].filter(Boolean).join(' ');

        return {
          guest,
          // The index is the last resort, not the preferred key: it is unstable across a reorder,
          // which is exactly what `track` exists to survive. It is still better than the `''` it
          // replaced — two uid-less, tempId-less guests would both key on the empty string, and a
          // duplicate `track` key is a runtime error rather than a degraded animation. Nothing
          // produces such a guest today (`newGuestDefaults` always stamps a `tempId`, and loaded
          // registrants carry a `uid`), so this arm only fires if upstream returns one with neither.
          //
          // The email is deliberately not a rung between the two: it is not an identity here. The
          // same address can appear twice — once carried in from a committee and once added by
          // hand — and two rows keyed alike is the runtime error the index arm exists to avoid.
          trackId: guest.uid || guest.tempId || `guest-${index}`,
          initials: avatarInitials(guest.first_name, guest.last_name, guest.email),
          displayName,
          secondaryLine: [guest.email, getPersonCompanyName(guest.org_name)].filter(Boolean).join(' · '),
          // The button's only content is an icon, so this string is the whole accessible name. A
          // nameless registrant would otherwise announce a bare "Remove", leaving a screen-reader
          // user to count rows to find out which guest they are about to drop — the email is what
          // identifies the row on screen in that case, so it identifies the button too.
          removeLabel: `Remove ${displayName || guest.email || 'guest'}`,
          hostLabel: guest.host
            ? `Remove ${displayName || guest.email || 'guest'} as meeting host`
            : `Make ${displayName || guest.email || 'guest'} a meeting host`,
          hostTooltip: guest.host ? 'Remove host' : 'Make host',
          scopeLabel: this.scopeLabel(guest),
          // Editing one occurrence, only guests invited to it alone can go: upstream can't drop a series
          // guest from a single occurrence, so those rows are read-only.
          removable: !this.isOccurrenceEdit() || !!guest.occurrence_id,
        };
      })
    );
  }

  private appliesToEditedOccurrence(guest: MeetingRegistrantWithState): boolean {
    if (!this.isOccurrenceEdit() || !guest.occurrence_id) {
      return true;
    }

    return isSameOccurrenceId(guest.occurrence_id, this.formService.occurrence()?.occurrence_id ?? this.formService.occurrenceId());
  }

  private scopeLabel(guest: MeetingRegistrantWithState): string | null {
    if (!this.isOccurrenceEdit()) {
      return null;
    }

    return guest.occurrence_id ? 'This occurrence' : 'All occurrences';
  }

  /** Whether the list is still exactly as the batch's latest removal left it, under the same groups. */
  private isBatchCurrent(batch: ComposerGuestRemovalBatch): boolean {
    return batch.signature === this.guestListSignature() && batch.committeeKey === this.committeeKey();
  }

  /**
   * Each row's identity, state and group attribution, in order.
   * @description Compared rather than the array itself: group reconciliation rebuilds the array on every
   * emission even when nothing changed, which would withdraw Undo for no visible reason. The attribution
   * fields are the ones reconciliation rewrites on an unsaved group guest, so a re-attribution counts.
   */
  private guestListSignature(): string {
    return this.formService
      .guests()
      .map((guest) =>
        [
          guest.uid || guest.tempId || guest.email,
          guest.state,
          guest.type,
          guest.committee_uid,
          guest.committee_name,
          guest.committee_role,
          guest.committee_voting_status,
        ].join(':')
      )
      .join('|');
  }

  /**
   * Moves focus to a row's remove button, or the guest search when there is no row to give it to.
   * @description Remove, Undo and dismiss each destroy the button that held focus, which would drop
   * keyboard users back to the top of the document. `afterNextRender` only runs in the browser, so this
   * is SSR-safe.
   */
  private focusGuestRemoveButton(trackId: string | null): void {
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const removeButton = trackId ? root.querySelector<HTMLElement>(`[data-testid="composer-guest-remove-${CSS.escape(trackId)}"]`) : null;
        (removeButton ?? root.querySelector<HTMLElement>('#composer-guest-search'))?.focus();
      },
      { injector: this.injector }
    );
  }

  /** Edits one guest by uid/tempId and drops Undo, which would otherwise revert the edit. */
  private patchGuest(guest: MeetingRegistrantWithState, patch: Partial<MeetingRegistrantWithState>): void {
    const key = guest.uid || guest.tempId || null;

    this.formService.updateGuests((current) =>
      current.map((candidate) => {
        const isTarget = key === null ? candidate === guest : (candidate.uid || candidate.tempId) === key;
        return isTarget ? { ...candidate, ...patch, state: candidate.state === 'new' ? 'new' : 'modified' } : candidate;
      })
    );
    this.removalBatch.set(null);
  }
}
