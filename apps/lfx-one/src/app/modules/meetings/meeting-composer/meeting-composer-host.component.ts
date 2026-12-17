// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { DialogRef } from '@angular/cdk/dialog';
import { Component, computed, DestroyRef, inject, type Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { MessageComponent } from '@components/message/message.component';
import { MEETING_COMPOSER_TOAST_POSITION, MEETINGS_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import type {
  EntityWithProject,
  Meeting,
  MeetingComposerDeleteDialogData,
  MeetingComposerEditScope,
  MeetingComposerSection,
  MeetingComposerSectionId,
  MeetingComposerToastData,
  UiToastConfig,
  UiToastRef,
} from '@lfx-one/shared/interfaces';
import { combineDateTime, formatMeetingOccurrenceLabel, formatMeetingToastWhen, resolveMeetingBaseCount } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { MeetingService } from '@services/meeting.service';
import { OverlayStateService } from '@services/overlay-state.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { syncEntityProjectContext, syncEntityProjectContextFallback } from '@shared/utils/entity-project-context.util';
import { MessageService } from 'primeng/api';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { filter, pairwise, take } from 'rxjs';

import { MeetingComposerFormService } from './meeting-composer-form.service';
import { MeetingComposerPreviewComponent } from './meeting-composer-preview.component';
import { MeetingComposerRailComponent } from './meeting-composer-rail.component';
import { MeetingComposerService } from './meeting-composer.service';
import { QuickCreateDialogComponent } from './quick-create-dialog.component';
import { MeetingComposerDeleteDialogComponent } from './redesign/meeting-composer-delete-dialog.component';
import { MeetingComposerModalComponent } from './redesign/meeting-composer-modal.component';
import { ComposerAgendaResourcesComponent } from './sections/composer-agenda-resources.component';
import { ComposerDateScheduleComponent } from './sections/composer-date-schedule.component';
import { ComposerDetailsAccessComponent } from './sections/composer-details-access.component';
import { ComposerGuestsComponent } from './sections/composer-guests.component';
import { ComposerPlatformFeaturesComponent } from './sections/composer-platform-features.component';

/**
 * Globally mounted host for the meeting composer drawer (GH-1452).
 * @description Mounted on first open via `@defer` in `app.component.html` and retained thereafter, so
 * opening the composer never unmounts the page underneath. Sections are reachable from both the rail
 * and the footer navigation; the live preview is create-mode only. Below `lg` the drawer goes full
 * width, the rail column and the preview drop out, and the rail's compact chip row takes over section
 * navigation — the preview has no narrow-viewport equivalent.
 */
@Component({
  selector: 'lfx-meeting-composer-host',
  imports: [
    DrawerModule,
    DrawerOverlayDirective,
    MeetingComposerRailComponent,
    MeetingComposerPreviewComponent,
    ButtonComponent,
    MessageComponent,
    ComposerDetailsAccessComponent,
    ComposerDateScheduleComponent,
    ComposerPlatformFeaturesComponent,
    ComposerGuestsComponent,
    ComposerAgendaResourcesComponent,
    QuickCreateDialogComponent,
    MeetingComposerModalComponent,
  ],
  templateUrl: './meeting-composer-host.component.html',
  providers: [MeetingComposerFormService],
})
export class MeetingComposerHostComponent {
  private readonly messageService = inject(MessageService);
  private readonly toast = inject(UiToastService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectService = inject(ProjectService);
  private readonly meetingService = inject(MeetingService);
  private readonly lensService = inject(LensService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly modal = inject(UiModalService);
  private readonly overlayState = inject(OverlayStateService);
  private readonly overlayId = 'meeting-composer';

  private deleteDialog: DialogRef<boolean, MeetingComposerDeleteDialogComponent> | null = null;

  protected readonly composer = inject(MeetingComposerService);
  protected readonly formService = inject(MeetingComposerFormService);

  /** Opens every composer in the redesigned modal instead of the drawer or the quick create dialog. */
  protected readonly redesign: Signal<boolean> = this.featureFlagService.getBooleanFlag(MEETINGS_REDESIGN_FLAG, false);

  /** Narrower for a single-occurrence edit, which drops the series-only sections. */
  protected readonly sections: Signal<readonly MeetingComposerSection[]> = this.formService.visibleSections;

  /**
   * Single mode source for the chrome, matching what the rail reads.
   * @description Taken from the form service, which is also what the rail's row locking and
   * `sectionNeedsAttention` read, so the header, footer and section rows cannot describe different modes.
   * `composer.context()` is the other candidate and is written first — `initialize()` only runs from the
   * subscription in this constructor — so a context-derived reader would lead this one by a flush on every
   * open, and would hold a different value whenever the new mode differs from the retained one. The
   * enforceable part is that nothing reads both.
   * The form service is the lagging side, and because `initialize()` is the only writer of `mode` and only
   * runs for a non-null context, it also keeps the previous mode across a close. Fixing that means
   * deriving `mode` from the context rather than writing it in `initialize()`.
   */
  protected readonly isEditMode: Signal<boolean> = this.formService.isEditMode;
  protected readonly isOccurrenceEdit: Signal<boolean> = this.formService.isOccurrenceEdit;
  /**
   * Whether this open hydrates from an existing record before the organizer sees it (#6847).
   * @description Edit and duplicate both load a meeting before the form can be used, which is why the
   * free-navigation chrome (no stepper lock, no live preview, no Back) is gated on this rather than on
   * {@link isEditMode} alone — see {@link MeetingComposerFormService#needsHydration}.
   */
  protected readonly needsHydration: Signal<boolean> = this.formService.needsHydration;
  /** Drawer header title — the only one of the three modes without its own save-button label to match. */
  protected readonly headerTitle: Signal<string> = computed(() => {
    switch (this.formService.mode()) {
      case 'edit':
        return 'Edit meeting';
      case 'duplicate':
        return 'Duplicate meeting';
      default:
        return 'Create meeting';
    }
  });
  /** Footer submit button label, matching {@link headerTitle}'s per-mode wording. */
  protected readonly submitLabel: Signal<string> = computed(() => {
    switch (this.formService.mode()) {
      case 'edit':
        return 'Save changes';
      case 'duplicate':
        return 'Duplicate meeting';
      default:
        return 'Create meeting';
    }
  });
  /**
   * What the edit-scope banner says this open changes, or `null` when there is no scope to state.
   * @description Only a recurring meeting has two scopes, so a one-off edit and a create show no banner.
   * `occurrence` names the occurrence by its *saved* start in the series timezone — the form's start is
   * the thing being edited and would make the banner move as the organizer types.
   */
  protected readonly editScope: Signal<MeetingComposerEditScope | null> = computed(() => {
    const meeting = this.formService.meeting();

    if (!this.isEditMode() || !meeting) {
      return null;
    }

    const occurrence = this.formService.occurrence();
    if (this.isOccurrenceEdit() && occurrence) {
      return { kind: 'occurrence', label: formatMeetingOccurrenceLabel(occurrence, meeting.timezone) };
    }

    return meeting.recurrence ? { kind: 'series' } : null;
  });

  protected readonly activeIndex: Signal<number> = computed(() => this.sections().findIndex((section) => section.id === this.composer.activeSection()));
  protected readonly isLastSection: Signal<boolean> = computed(() => this.activeIndex() === this.sections().length - 1);
  /**
   * Whether the footer's Next may advance from the section on screen.
   * @description Two conditions, not one. The section in front of the organizer has to be valid,
   * and — in create mode — the one they would land on has to be inside the same window the rail
   * locks: an earlier required section can go invalid without them touching it (turning on YouTube
   * auto-upload adds a title-length rule to Details & access), and Next used to walk straight past
   * a step the rail had already greyed out.
   */
  protected readonly canProceed: Signal<boolean> = computed(() => {
    // `revision` makes this recompute on every form value/status change — FormGroup validity is not a signal.
    this.formService.revision();

    if (!this.formService.isSectionValid(this.composer.activeSection())) {
      return false;
    }

    return this.needsHydration() || this.activeIndex() + 1 <= this.formService.sectionAdvanceLimit();
  });
  /**
   * Gated on whole-form validity, which is the same rule `validateForSubmit()` applies.
   * @description It used to check only the sections flagged `required`, which let the button and the
   * submit path disagree: `platform-features` is not a required section, but its reminder controls
   * carry validators and are enabled in edit mode, so a bad reminder value left Save clickable and
   * `onSubmit()` returned silently. Anything that makes the form invalid now disables the button, and
   * `sectionNeedsAttention()` no longer skips optional sections, so the reason is still findable.
   */
  protected readonly canSubmit: Signal<boolean> = computed(() => {
    // `revision` makes this recompute on every form value/status change — FormGroup validity is not a signal.
    this.formService.revision();
    // A failed edit-mode fetch leaves a valid form full of construction defaults, which would save
    // over the stored meeting. `validateForSubmit()` refuses it too; this keeps the button honest.
    // The group-selection gate is the same contract for a case no control can express: the committee
    // is on the form and valid, but the members it stands for are buffered out of `registrantUpdates`
    // until the saved guest list arrives, so the save would store the group and invite nobody. The
    // context gate covers the mirror case: a create opened from a group whose lookup has not landed,
    // where the committees control is empty for a reason no validator can see.
    // `isSavable` is whole-form validity everywhere but an occurrence edit, which saves only its own fields.
    return (
      this.formService.isHydrated() &&
      this.formService.isSavable() &&
      !this.formService.hasUnreconciledGroupSelection() &&
      !this.formService.committeeContextUnresolved()
    );
  });
  protected readonly activeSectionLabel: Signal<string> = computed(() => this.sections()[this.activeIndex()]?.label ?? '');
  /** Whether any required section is flagged as blocking save, on the same rule as the rail's dots. */
  protected readonly hasAttention: Signal<boolean> = computed(() => {
    this.formService.revision();

    const visited = this.composer.visitedSections();

    return this.sections().some((section) => this.formService.sectionNeedsAttention(section, visited));
  });
  /**
   * Why the toast's Edit action can't act, or `null` when it can. Defensive only: opening the composer retires the toast.
   * @description One question only: reopening while another meeting is part-way through the composer
   * would discard that draft. Permission is deliberately not asked here — see
   * {@link initEditFromToastBlockedReason}.
   */
  protected readonly editFromToastBlockedReason: Signal<string | null> = this.initEditFromToastBlockedReason();
  /**
   * The open meeting reshaped for the project-context syncs, or `null` when nothing should drive them.
   */
  private readonly meetingEntityContext: Signal<EntityWithProject | null> = this.initMeetingEntityContext();
  private createdToast: UiToastRef | null = null;
  private createdToastPath = '';

  public constructor() {
    toObservable(this.composer.context)
      .pipe(
        filter((context) => !!context),
        takeUntilDestroyed()
      )
      // Recording and AI summary start on in the redesigned modal; the drawer keeps today's defaults.
      .subscribe((context) => this.formService.initialize(context, { featureDefaultsOn: this.redesign() }));

    // Losing write access while the composer is open would make submit fail upstream; close it instead
    // of evicting the user from the page underneath. `canWriteMeetings`, not `canWrite`: the latter is
    // writer-only, so a meeting coordinator — who may open this composer and whose submit upstream
    // accepts — reads as false on it throughout and would never produce the transition below anyway.
    // Only a true -> false transition counts: it starts false and reports false while the grants
    // request is unresolved, so reacting to any false would close a composer opened from a deep link
    // before access ever resolved.
    //
    // The context uid rides along because the answer is per-project, and `syncEntityProjectContext`
    // below deliberately moves the context to the meeting's own project on a context-less edit link.
    // That move re-asks the question about a different project, so a true -> false across it says
    // nothing about the grant this composer was opened under: a committee writer editing a group
    // meeting, or anyone admitted on one project and editing a meeting in another, would be shut out
    // of an edit `writerGuard` had just admitted. Only a loss within one project is a loss.
    // Read as the service's own paired signal, not recomposed here from `activeContextUid()` and
    // `canWriteMeetings()`: those two move at different times, so for one tick after a context
    // change the old project's verdict wears the new project's uid and the comparison below reads
    // a cross-project move as a revocation.
    //
    // No persona exemption rides along. `evictOnWriteAccessLoss` carries one because it fires on the
    // first false after boot, which an executive director admitted by `writerGuard`'s FGA-less fast
    // path produces without ever having been granted anything. This is a pairwise true -> false, so
    // that ED never reaches it: with no grant the signal never emits true, and there is no
    // transition. What is left is an ED whose grant demonstrably existed and is now gone — a real
    // revocation, and closing is the right answer to it. Personas shape presentation, not access
    // (docs/architecture/frontend/permission-persona-navigation-model-preread.md), so exempting one
    // here would only hold someone in a composer whose save upstream has already stopped accepting.
    //
    // `editAuthorityStands` is the last leg, because the project-level answer is not the one an edit
    // is authorized on — the meeting's own `organizer` relation is, and the two can disagree in
    // exactly the direction that costs a draft: an organizer who also held project-level write and
    // has since lost it still edits this meeting upstream. The toast's Edit action meets that same
    // mismatch from the other side and answers it by asking no permission question at all — the
    // reasoning is on {@link initEditFromToastBlockedReason}, which gates on an already-open composer
    // and nothing else. Closing is for the case where nothing authorizes the save any more, so a
    // meeting that still answers for itself keeps the composer.
    //
    // `editHydrationInFlight` rides alongside it because that meeting-scoped answer does not exist
    // yet while the edit's fetch is still running, and an absent answer reads here as a no.
    toObservable(this.projectContextService.meetingWriteAccess)
      .pipe(
        pairwise(),
        filter(
          ([before, after]) =>
            before.contextUid === after.contextUid &&
            before.canWrite &&
            !after.canWrite &&
            this.composer.isOpen() &&
            !this.editAuthorityStands() &&
            !this.editHydrationInFlight()
        ),
        takeUntilDestroyed()
      )
      .subscribe(() => this.composer.close());

    // The create picker aligns the ambient lens to the picked target with `setContextLens`, whose
    // persona bypass is meant to last one flow and self-clears on that flow's terminal Router
    // event. The meeting branch has none — it raises this overlay in place instead of navigating —
    // so the overlay's own end is what has to end the override. Unconditional because the clear
    // is a no-op when nothing set one, and because the picker is the only caller: every other
    // branch of it navigates, and that navigation has already cleared its own override by the
    // time anything gets here.
    toObservable(this.composer.isOpen)
      .pipe(
        pairwise(),
        filter(([wasOpen, isOpen]) => wasOpen && !isOpen),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.lensService.clearContextLens();
        // Goes with the composer; a delete already running keeps it open until it settles.
        this.deleteDialog?.close();
      });

    // Intercom's launcher bubble covers the composer's footer actions (#5416), so the composer registers as an open overlay and
    // AppComponent hides the bubble (#5676). This is the only registration for the quick-create <p-dialog> and the inline
    // redesign modal, which neither DrawerOverlayDirective nor UiModalService registers; on the legacy drawer path the
    // directive's second registration, under another id, is harmless.
    toObservable(this.composer.isOpen)
      .pipe(takeUntilDestroyed())
      .subscribe((isOpen) => {
        if (isOpen) {
          this.overlayState.register(this.overlayId);
        } else {
          this.overlayState.unregister(this.overlayId);
        }
      });
    this.destroyRef.onDestroy(() => this.overlayState.unregister(this.overlayId));

    // The create toast sits above the drawer, so opening the composer retires it; only the newest survives.
    toObservable(this.composer.isOpen)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => this.createdToast?.dismiss());

    // Leaving the route retires it too, so it never lingers over a later page's drawers and dialogs.
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        filter((event) => event.urlAfterRedirects.split(/[?#]/)[0] !== this.createdToastPath),
        takeUntilDestroyed()
      )
      .subscribe(() => this.createdToast?.dismiss());

    // Derive the project context from the meeting being edited so a context-less edit link
    // (/project/meetings/:id/edit) lands in the meeting's project, not the cookie-restored
    // last-visited project. The route component redirects to the meetings list and opens the
    // composer over it, so nothing else on that navigation carries the meeting's project.
    // The fallback covers BFF project-enrichment failure.
    // preferEntityKind: a foundation-owned meeting can be edited under a /project/* URL, so the
    // meeting's own is_foundation (not the route prefix) picks the slot and re-points the route
    // lens kind. Opt-in — the other syncEntityProjectContext callers keep URL-prefix behavior.
    syncEntityProjectContext(this.meetingEntityContext, this.projectContextService, this.router, this.destroyRef, { preferEntityKind: true });
    syncEntityProjectContextFallback(this.meetingEntityContext, this.projectService, this.projectContextService, this.router, this.destroyRef, {
      entityKind: 'meeting',
      freshFetch: (uid) => this.meetingService.getMeetingDetail(uid, { skipCache: true }),
    });
  }

  protected onVisibleChange(visible: boolean): void {
    if (!visible) {
      this.composer.close();
    }
  }

  /**
   * Continues a quick create in the drawer, carrying the answers over.
   * @description Only the surface moves: both are fed by the one form service instance, and nothing
   * here touches the form, which is why every answer survives. The active section is left where the
   * open put it — a quick open never leaves the first one — so the drawer lands on Details & Access
   * with the rest still to visit.
   */
  protected onSwitchToAdvanced(): void {
    this.composer.switchToAdvanced();
  }

  protected onNext(): void {
    // The button is bound to the same signal, so this only catches a keyboard activation that
    // raced the disable — but a create walking past a locked section is exactly what it must not do.
    if (!this.canProceed()) {
      return;
    }

    const next = this.sections()[this.activeIndex() + 1];
    if (next) {
      this.composer.setSection(next.id);
    }
  }

  protected onBack(): void {
    // Same reason as `onNext()`: the button is bound to `submitting()`, so this only catches a keyboard
    // activation that raced the disable — but leaving the last section mid-save takes the Create meeting
    // button and its spinner with it while the write is still going.
    if (this.formService.submitting()) {
      return;
    }

    const previous = this.sections()[this.activeIndex() - 1];
    if (previous) {
      this.composer.setSection(previous.id);
    }
  }

  /**
   * Swaps an occurrence edit for an edit of the whole series.
   * @description Reopens rather than widening in place: the series edit hydrates guests, resources and
   * every series setting the occurrence form never loaded, so an in-place switch would save defaults
   * over them. Anything typed into the occurrence form is discarded, which the banner's copy says.
   */
  protected onEditSeriesInstead(section?: MeetingComposerSectionId): void {
    const context = this.composer.context();

    if (this.formService.submitting() || !context?.meetingUid) {
      return;
    }

    this.composer.open({ mode: 'edit', meetingUid: context.meetingUid, projectUid: context.projectUid, ...(section ? { section } : {}) });
  }

  /** Jumps to the section that owns the title field. */
  protected onGoToTitleSection(): void {
    this.composer.setSection('details-access');
  }

  /** Jumps to the section that owns the start date and recurrence pattern. */
  protected onGoToDateScheduleSection(): void {
    this.composer.setSection('date-schedule');
  }

  protected onSubmit(): void {
    if (this.formService.submitting() || !this.formService.validateForSubmit()) {
      return;
    }

    const wasEditMode = this.formService.isEditMode();
    const wasOccurrenceEdit = this.formService.isOccurrenceEdit();
    const context = this.composer.context();
    const saved = context ? { mode: context.mode, meetingUid: context.meetingUid } : null;
    const savedEdit = this.redesign() && wasEditMode ? this.redesignEditToast() : null;

    // `submit()` completes without emitting when the save outlived its open, so reaching here always
    // means the current open is the one that was saved. `take(1)` because the stream is single-shot and
    // this handler closes the composer: nothing downstream should ever run twice.
    this.formService
      .submit()
      .pipe(take(1))
      .subscribe((meeting) => {
        if (savedEdit) {
          this.toast.show(savedEdit);
        } else if (wasOccurrenceEdit) {
          this.messageService.add({
            severity: 'success',
            summary: 'Occurrence updated',
            detail: 'Only this occurrence was changed. The rest of the series is unchanged.',
          });
        } else if (wasEditMode) {
          this.messageService.add({ severity: 'success', summary: 'Meeting updated', detail: 'Your changes have been saved.' });
        } else {
          this.announceCreatedMeeting(meeting);
        }

        this.composer.notifySaved(saved);
        this.composer.close();
      });
  }

  /** The occurrence is gone, so there is nothing left to edit; the cancel dialog has already confirmed it. */
  protected onOccurrenceCancelled(): void {
    const context = this.composer.context();
    this.composer.notifySaved(context ? { mode: context.mode, meetingUid: context.meetingUid } : null);
    this.composer.close();
  }

  /** Opened here, not in the modal, so a delete that settles after the composer closes still reports. */
  protected onDeleteRequested(): void {
    const meeting = this.formService.meeting();
    if (!meeting) {
      return;
    }

    // The saved count, as the meetings list's delete reads it; the draft roster includes unsaved guests.
    const data: MeetingComposerDeleteDialogData = { meeting, guestCount: meeting.rsvp_summary?.invited ?? resolveMeetingBaseCount(meeting) ?? null };
    const ref = this.modal.open<boolean, MeetingComposerDeleteDialogData, MeetingComposerDeleteDialogComponent>(
      MeetingComposerDeleteDialogComponent,
      { data, role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' },
      { closePredicate: (_result, _config, dialog) => !(dialog instanceof MeetingComposerDeleteDialogComponent && dialog.busy()) }
    );
    this.deleteDialog = ref;
    ref.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((done) => {
      this.deleteDialog = null;
      if (done) {
        this.onDeleted(data);
      }
    });
  }

  /**
   * Reopens the composer on the meeting the toast was raised for.
   * @description Guarded by `editFromToastBlockedReason`; running the action dismisses the toast.
   */
  protected onEditCreatedMeeting(data: MeetingComposerToastData): void {
    if (this.editFromToastBlockedReason()) {
      return;
    }

    this.composer.open({ mode: 'edit', meetingUid: data.meetingUid });
  }

  /**
   * Maps the meeting being edited to the {@link EntityWithProject} shape the project-context syncs
   * consume — Meeting carries `id`, not `uid`, and pre-enrichment payloads can lack the project
   * fields entirely, so absent values map to null there.
   * @description Gated on the composer being open in edit mode, which the route-scoped page this
   * replaced got for free from its own lifetime. This host is mounted once and retained, and both
   * syncs re-apply on every NavigationEnd for as long as they live — without the gate the last
   * meeting edited would keep re-pointing the project context long after its composer closed.
   */
  private initMeetingEntityContext(): Signal<EntityWithProject | null> {
    return computed(() => {
      const meeting = this.formService.meeting();
      if (!meeting || !this.composer.isOpen() || !this.formService.isEditMode()) {
        return null;
      }

      return {
        uid: meeting.id,
        project_uid: meeting.project_uid,
        project_slug: meeting.project_slug,
        project_name: meeting.project_name,
        is_foundation: meeting.is_foundation ?? null,
      };
    });
  }

  /**
   * The one thing that can stop the toast's Edit action: a composer already open on something else.
   * @description No permission leg, deliberately. This toast only exists because a create just
   * succeeded, and `MeetingService.createMeeting` writes the caller into the meeting's `organizers`,
   * so the person looking at it holds the meeting's own organizer permission by construction. Every
   * project-level answer available here asks a different question and gets it wrong in both
   * directions: a committee writer who created a group meeting is not a project writer or meeting
   * coordinator, so the ambient signal denies them a meeting they organize, while an organizer who
   * has since switched context is judged against a project their meeting was never in. The
   * meeting-scoped check that is actually authoritative lives on the path this action opens — a
   * revoked reopen comes back 200 with `organizer: false`, which the composer's own load path treats
   * as `denied` and lands on its "you don't have permission" panel.
   */
  private initEditFromToastBlockedReason(): Signal<string | null> {
    return computed(() => (this.composer.isOpen() ? 'Close the open composer first' : null));
  }

  /**
   * Whether the meeting in the composer authorizes its own edit, whatever the project context says.
   * @description Read off the edit payload's `organizer` flag — the meeting-scoped FGA answer that
   * `GET /api/meetings/:uid` resolves and that the save is checked against upstream. Deliberately
   * not a refetch: the only caller asks this on a *project* grant transition, and a project-level
   * change cannot revoke a meeting-scoped organizer tuple, so the loaded flag is as current as a
   * fresh probe for the question being put to it. A real organizer revocation is answered where it
   * has to be — by the save, which 403s and says so, without discarding the draft to find out.
   *
   * False for a create, which has no meeting to answer for and rests on the project grant alone,
   * and false while an edit is still hydrating — neither has a meeting-scoped yes to offer.
   */
  private editAuthorityStands(): boolean {
    return this.formService.isEditMode() && this.formService.meeting()?.organizer === true;
  }

  /**
   * Whether an edit is still fetching the meeting it was opened over.
   * @description {@link editAuthorityStands} reads the loaded payload's `organizer` flag, and there is
   * no payload until `loadMeeting`'s `forkJoin` resolves — so for the length of that fetch a meeting
   * that authorizes its own edit is indistinguishable from one that refuses it, and a project-level
   * revocation landing in the window would close the composer on nothing but timing.
   *
   * Waiting is safe rather than merely kinder: the load path already refuses a payload that comes back
   * `organizer: false` and lands on its own "you don't have permission" panel, so a meeting that turns
   * out not to authorize the edit is stopped there whether or not this transition was seen. What the
   * guard drops is the one verdict that was never the composer's to give.
   */
  private editHydrationInFlight(): boolean {
    return this.formService.isEditMode() && this.formService.meeting() === null;
  }

  /** The redesigned composer's edit toast, read from the form before the save resets it. */
  private redesignEditToast(): UiToastConfig {
    const value = this.formService.form().getRawValue();
    const title = `“${value.title ?? ''}”`;

    if (!this.isOccurrenceEdit() && this.formService.recurrencePayload()) {
      return { variant: 'dark', message: 'Series updated', description: `${title} · changes apply to every upcoming occurrence` };
    }

    const when = formatMeetingToastWhen(combineDateTime(value.startDate, value.startTime, value.timezone), value.timezone);
    return {
      variant: 'dark',
      message: this.isOccurrenceEdit() ? 'Occurrence updated' : 'Meeting updated',
      description: when ? `${title} · ${when}` : title,
    };
  }

  /**
   * Raises the post-create toast (GH-1461).
   * @description Creating no longer navigates to the saved meeting, so this toast is the only route back
   * to it. A create that returned no meeting has nothing to link to, and falls back to a plain
   * confirmation rather than a toast whose actions would dead-end.
   */
  private announceCreatedMeeting(meeting: Meeting | null): void {
    if (!meeting?.id) {
      this.messageService.add({ severity: 'success', summary: 'Meeting created', detail: 'Open it from the list to review the details.' });
      return;
    }

    const data: MeetingComposerToastData = {
      meetingUid: meeting.id,
      meetingTitle: meeting.title ?? 'Untitled meeting',
      meetingUrl: `/meetings/${meeting.id}`,
      // The join page rejects a private or restricted meeting without its password and redirects to
      // `/meetings/not-found`, which every BOARD meeting would hit since those are forced private.
      // Carried as router state rather than a query param so the password never reaches the address
      // bar, the history entry's URL, an outbound `Referer`, or a proxy log — see
      // {@link MeetingComposerToastData.meetingLinkState}. The organizer's click is always a
      // client-side navigation, which is the only journey this link is for.
      ...(meeting.password ? { meetingLinkState: { password: meeting.password } } : {}),
    };

    this.createdToastPath = this.router.url.split(/[?#]/)[0];

    if (this.redesign()) {
      const when = formatMeetingToastWhen(meeting.start_time, meeting.timezone);
      this.createdToast = this.toast.show({
        variant: 'dark',
        message: 'Meeting created',
        description: when ? `“${data.meetingTitle}” · ${when}` : `“${data.meetingTitle}”`,
        actions: [
          { label: 'View meeting', run: () => void this.router.navigateByUrl(data.meetingUrl, { state: data.meetingLinkState }) },
          { label: 'Edit', run: () => this.onEditCreatedMeeting(data) },
        ],
      });
      return;
    }

    this.createdToast = this.toast.show({
      variant: 'success',
      position: MEETING_COMPOSER_TOAST_POSITION,
      message: 'Meeting created',
      description: data.meetingTitle,
      actions: [
        { label: 'Edit meeting', run: () => this.onEditCreatedMeeting(data) },
        { label: 'View meeting', run: () => void this.router.navigateByUrl(data.meetingUrl, { state: data.meetingLinkState }) },
      ],
    });
  }

  private onDeleted({ meeting, guestCount }: MeetingComposerDeleteDialogData): void {
    const description = [`“${meeting.title}”`];
    if (guestCount !== null) {
      description.push(`${guestCount} ${guestCount === 1 ? 'guest' : 'guests'} notified`);
    }

    this.toast.show({ variant: 'dark', message: 'Meeting deleted', description: description.join(' · ') });
    this.composer.notifySaved({ mode: 'edit', meetingUid: meeting.id });
    // A late result must not close a composer opened since for another meeting.
    if (!this.composer.isOpen() || this.composer.context()?.meetingUid === meeting.id) {
      this.composer.close();
    }
  }
}
