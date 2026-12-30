// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { WEEKLY_BRIEF_EMAIL_CONFIRM_HEADING, WEEKLY_BRIEF_IMPERSONATION_NOTE } from '@lfx-one/shared/constants';
import { BriefActionItemsCardComponent } from '@components/brief-action-items-card/brief-action-items-card.component';
import { BriefSummaryCardComponent } from '@components/brief-summary-card/brief-summary-card.component';
import { GroupWeeklyBriefShareRequest, GroupWeeklyBriefStatus } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { weeklyBriefEmailConfirmMessage } from '@shared/utils/weekly-brief-messages.util';

import { ToastMessageOptions } from 'primeng/api';
import { distinctUntilChanged, filter, skip, take } from 'rxjs';

import { GroupPastBriefsComponent } from '../group-past-briefs/group-past-briefs.component';
import { SourceChipContextDirective } from '../weekly-brief-card/source-chip-context.directive';
import { WeeklyBriefCardComponent } from '../weekly-brief-card/weekly-brief-card.component';

/**
 * The weekly brief on the redesigned group page's Activity tab. It keeps the v1 card's loading, polling, generate, rating and
 * share logic, which it inherits, and draws the redesign on top. The provider lets the overview's `viewChild` query find it.
 */
@Component({
  selector: 'lfx-group-weekly-brief',
  imports: [
    BriefActionItemsCardComponent,
    BriefSummaryCardComponent,
    NgTemplateOutlet,
    GroupPastBriefsComponent,
    SourceChipContextDirective,
    UiBadgeComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiModalComponent,
    UiNoteComponent,
    UiSkeletonComponent,
    UiTextareaComponent,
    UiTooltipDirective,
  ],
  providers: [{ provide: WeeklyBriefCardComponent, useExisting: GroupWeeklyBriefComponent }],
  templateUrl: './group-weekly-brief.component.html',
  styleUrl: './group-weekly-brief.component.scss',
  host: { class: 'block' },
})
export class GroupWeeklyBriefComponent extends WeeklyBriefCardComponent {
  private readonly modal = inject(UiModalService);
  private readonly drawer = inject(UiDrawerService);
  private readonly toast = inject(UiToastService);
  private readonly briefDestroyRef = inject(DestroyRef);
  private readonly editDialog = viewChild.required<TemplateRef<unknown>>('editDialog');
  private readonly shareDialog = viewChild.required<TemplateRef<unknown>>('shareDialog');
  private readonly pastBriefsDrawer = viewChild.required<TemplateRef<unknown>>('pastBriefsDrawer');
  private dialogRef: DialogRef | null = null;
  private dialogKind: 'edit' | 'share' | 'drawer' | null = null;
  /** Set while this component closes a dialog itself, which the edit modal's save guard lets through. */
  private forcingClose = false;

  // The redesign drops the "This week so far" tally, so brief loads skip its server fan-out.
  protected override readonly includeCurrentActivity: Signal<boolean> = computed(() => false);

  /** The text in the edit modal. */
  protected readonly draft = signal('');
  protected readonly draftError = signal('');
  /** The share waiting for the confirm modal's Send. */
  protected readonly pendingShare = signal<GroupWeeklyBriefShareRequest | null>(null);

  /** The state shown in place of the brief, or null while loading or when there is a brief to show. */
  protected readonly status: Signal<GroupWeeklyBriefStatus | null> = this.initStatus();
  protected readonly emailBlocked: Signal<boolean> = computed(() => !this.committee().has_mailing_list || this.shareBlockedByAccess());
  protected readonly slackBlocked: Signal<boolean> = computed(() => !this.committee().has_slack_webhook || this.impersonating());
  protected readonly emailHint: Signal<string> = this.initEmailHint();
  /** The Email item's disabled reason, which also covers a failed access check. */
  protected readonly emailReason: Signal<string> = computed(
    () => this.emailHint() || (this.shareAccessFailed() ? 'Unable to verify sharing access. Please retry.' : '')
  );
  protected readonly slackHint: Signal<string> = this.initSlackHint();
  protected readonly emailConfirmHeading = WEEKLY_BRIEF_EMAIL_CONFIRM_HEADING;
  protected readonly emailConfirmMessage: Signal<string> = computed(() => weeklyBriefEmailConfirmMessage(this.shareAudienceLabel()));

  public constructor() {
    super();
    // A save (or a 409 reload) ends edit mode, which closes the edit modal.
    toObservable(this.editMode)
      .pipe(
        filter((editing) => !editing),
        takeUntilDestroyed(this.briefDestroyRef)
      )
      .subscribe(() => {
        if (this.dialogKind === 'edit') this.closeDialog();
      });
    // The card is reused across groups, so a modal or drawer opened for one group closes when another loads.
    toObservable(computed(() => this.committee().uid))
      .pipe(distinctUntilChanged(), skip(1), takeUntilDestroyed(this.briefDestroyRef))
      .subscribe(() => this.closeDialog());
    this.briefDestroyRef.onDestroy(() => this.closeDialog());
  }

  public override onEdit(): void {
    super.onEdit();
    this.draft.set(this.editForm.controls.briefText.value);
    this.draftError.set('');
    this.openDialog(this.editDialog(), 'edit');
  }

  public override onShareToMailingList(): void {
    this.confirmShare('email');
  }

  public override onShareToSlack(): void {
    this.confirmShare('slack');
  }

  public override onOpenArchive(): void {
    this.closeDialog();
    this.track(this.drawer.open(this.pastBriefsDrawer(), { width: 640, describedBy: true }), 'drawer');
  }

  protected onStatusAction(action: GroupWeeklyBriefStatus['action']): void {
    if (action === 'generate') {
      this.onGenerate();
    } else {
      this.onRetry();
    }
  }

  protected saveDraft(): void {
    if (this.saving()) return;
    const text = this.draft().trim();
    if (!text) {
      this.draftError.set('Brief text cannot be empty.');
      return;
    }
    this.editForm.controls.briefText.setValue(text);
    this.onSave();
  }

  protected sendShare(): void {
    const share = this.pendingShare();
    this.closeDialog();
    if (share) this.sendConfirmedShare(share.channel, share.committeeUid, share.revision);
  }

  protected closeDialog(): void {
    this.forcingClose = true;
    this.dialogRef?.close();
    this.forcingClose = false;
  }

  /** The meetings redesign's toast pattern: dark one-liners for success, titled toasts otherwise. */
  protected override notify({ severity, summary = '', detail }: ToastMessageOptions): void {
    switch (severity) {
      case 'success':
        this.toast.show({ variant: 'dark', message: detail || summary });
        return;
      case 'error':
        this.toast.show({ variant: 'error', position: 'bottom-center', message: summary, description: detail });
        return;
      case 'warn':
        this.toast.show({ variant: 'warning', position: 'bottom-center', message: summary, description: detail });
        return;
      default:
        this.toast.show({ message: summary, description: detail });
    }
  }

  private confirmShare(channel: GroupWeeklyBriefShareRequest['channel']): void {
    // Fixed now, so Send targets the brief and group the modal names even if a poll lands while it is open.
    const committeeUid = this.committee()?.uid;
    const revision = this.brief()?.revision;
    if (!committeeUid || revision === undefined) return;
    this.pendingShare.set({ channel, committeeUid, revision });
    this.openDialog(this.shareDialog(), 'share', 'alertdialog');
  }

  private openDialog(content: TemplateRef<unknown>, kind: 'edit' | 'share', role: 'dialog' | 'alertdialog' = 'dialog'): void {
    this.closeDialog();
    // While a save runs, Escape and the backdrop can't drop the edit modal, so a late reply can't close a reopened one.
    const guard = kind === 'edit' ? { closePredicate: () => this.forcingClose || !this.saving() } : {};
    const autoFocus = kind === 'edit' ? '[data-autofocus] textarea' : '[data-autofocus] button';
    this.track(this.modal.open(content, { role, describedBy: true, autoFocus }, guard), kind);
  }

  private track(ref: DialogRef, kind: 'edit' | 'share' | 'drawer'): void {
    this.dialogRef = ref;
    this.dialogKind = kind;
    ref.closed.pipe(take(1)).subscribe(() => {
      if (this.dialogRef !== ref) return;
      this.dialogRef = null;
      this.dialogKind = null;
      if (kind === 'edit' && this.editMode()) this.onCancelEdit();
    });
  }

  private initStatus(): Signal<GroupWeeklyBriefStatus | null> {
    return computed(() => {
      if (this.fetchLoading()) return null;
      const none = { text: '', actionLabel: '', actionVariant: 'primary' as const, actionDisabled: false, action: 'retry' as const, footnote: '' };
      if (this.generating() || this.brief()?.state === 'generating' || this.pollTimedOut()) {
        // No poll running in this tab, or it gave up: offer a refresh instead of an endless spinner.
        const stuck = this.pollTimedOut() || !this.generating();
        return {
          ...none,
          key: 'generating',
          icon: 'fa-solid fa-sparkles',
          iconClass: 'text-ui-feature-600 motion-safe:animate-pulse',
          title: 'Generating your brief…',
          titleClass: 'text-ui-neutral-600',
          text: stuck ? 'This is taking longer than expected.' : '',
          actionLabel: stuck ? 'Refresh' : '',
          actionVariant: 'secondary',
        };
      }
      if (this.isQuietWeek()) {
        return {
          ...none,
          key: 'quiet',
          icon: 'fa-light fa-sparkles',
          iconClass: 'text-ui-neutral-300',
          title: 'Quiet week',
          titleClass: 'font-medium text-ui-neutral-500',
          text: "No committee activity to summarize. We'll check again next week.",
          actionLabel: 'Check again',
          actionVariant: 'tertiary',
        };
      }
      if (this.brief()?.state === 'error') {
        const canRetry = this.canRegenerate();
        return {
          ...none,
          key: 'error',
          icon: 'fa-light fa-triangle-exclamation',
          iconClass: 'text-ui-danger-500',
          title: 'Brief generation failed for this week.',
          titleClass: 'text-ui-neutral-700',
          actionLabel: this.canEdit() ? 'Try again' : '',
          actionDisabled: !canRetry,
          action: 'generate',
          footnote: this.canEdit() ? this.regenerateDisabledReason() : '',
        };
      }
      if (this.renderableBrief()) return null;
      if (this.fetchError()) {
        return {
          ...none,
          key: 'unavailable',
          icon: 'fa-light fa-triangle-exclamation',
          iconClass: 'text-ui-neutral-400',
          title: "Couldn't load this week's brief — the service may be temporarily unavailable.",
          titleClass: 'text-ui-neutral-700',
          actionLabel: 'Retry',
          actionVariant: 'secondary',
        };
      }
      return {
        ...none,
        key: 'empty',
        icon: 'fa-light fa-sparkles',
        iconClass: 'text-ui-accent-500',
        title: 'No brief yet for this week',
        titleClass: 'text-ui-neutral-600',
        actionLabel: this.canEdit() ? 'Generate Brief' : '',
        actionDisabled: !this.canGenerate(),
        action: 'generate',
        footnote: this.canEdit() ? this.generateDisabledReason() : '',
      };
    });
  }

  private initEmailHint(): Signal<string> {
    return computed(() => {
      if (this.impersonating()) return WEEKLY_BRIEF_IMPERSONATION_NOTE;
      if (!this.committee().has_mailing_list) return 'No mailing list configured for this committee';
      if (this.shareAccessDenied()) return 'Only project writers can email the brief to group members. Ask a project administrator.';
      return '';
    });
  }

  private initSlackHint(): Signal<string> {
    return computed(() => {
      if (this.impersonating()) return 'Sharing to Slack is unavailable while impersonating another user';
      if (!this.committee().has_slack_webhook) return 'No Slack webhook configured for this committee';
      return '';
    });
  }
}
