// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, output, signal, Signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import { Committee, CommitteeUpdateData, JoinMode, ValidationError } from '@lfx-one/shared/interfaces';
import { CommitteeMemberVisibility } from '@lfx-one/shared/enums';
import { SLACK_INCOMING_WEBHOOK_URL_PATTERN, WG_WEEKLY_BRIEF_SLACK_FLAG } from '@lfx-one/shared/constants';
import { canGroupGrantSocialListening } from '@lfx-one/shared/utils';
import { groupLinkUrl } from '@lfx-one/shared/validators';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService } from 'primeng/dynamicdialog';
import { combineLatest, filter, finalize } from 'rxjs';

import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';

import { MailingListSyncSettingsComponent } from '../../../mailing-lists/components/mailing-list-sync-settings/mailing-list-sync-settings.component';
import { CommitteeGeneralSettingsComponent } from '../committee-general-settings/committee-general-settings.component';
import { CommitteeSettingsComponent } from '../committee-settings/committee-settings.component';
import { MailingListEmailPipe } from '../../pipes/mailing-list-email.pipe';
import { CommitteeMailingListsService } from '../../services/committee-mailing-lists.service';
import { MailingListTypePipe } from './pipes/mailing-list-type.pipe';

@Component({
  selector: 'lfx-committee-settings-tab',
  imports: [
    CommitteeGeneralSettingsComponent,
    CommitteeSettingsComponent,
    ButtonComponent,
    TagComponent,
    ConfirmDialogModule,
    MailingListEmailPipe,
    MailingListTypePipe,
    UiDrawerComponent,
    UiButtonComponent,
    UiNoteComponent,
    MailingListSyncSettingsComponent,
  ],
  providers: [DialogService, CommitteeMailingListsService],
  templateUrl: './committee-settings-tab.component.html',
  styleUrl: './committee-settings-tab.component.scss',
})
export class CommitteeSettingsTabComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);

  // Inputs
  public committee = input.required<Committee>();
  public canEdit = input<boolean>(false);

  // Outputs
  public readonly committeeUpdated = output<void>();

  // Linked mailing lists and the Auto Sync drawer.
  public readonly mailingLists = inject(CommitteeMailingListsService);

  // State
  public saving = signal(false);
  public deleting = signal(false);
  /** Whether the Slack webhook "Replace" affordance is open, revealing the input for a new URL. Reset to false on a successful save, or on a committee refresh unless the control has an unsaved (dirty) edit in progress — see the constructor. */
  public editingSlackWebhookUrl = signal(false);
  /**
   * True only when the user clicked Remove (`removeSlackWebhookStaged`), not merely when the
   * control is dirty-and-empty — Replace also leaves the control empty if the user types then
   * backspaces everything, and that should NOT be treated as "delete the webhook" on save. Reset
   * to false on Cancel, on a successful save, and the moment the user types a non-empty value
   * (typing a real URL supersedes a staged removal — see the constructor's valueChanges
   * subscription). Also reset alongside `editingSlackWebhookUrl` on a committee refresh as a
   * defensive backstop, though that branch can't currently fire while true: `onRemoveSlackWebhook`
   * always marks the control dirty, so a staged removal keeps `preserveWebhookEdit` true until
   * one of the three active resets above already cleared this flag.
   */
  public slackWebhookRemovalStaged = signal(false);

  // Form
  public form = new FormGroup({
    // pattern(/\S/) rejects a whitespace-only name, which `required` alone accepts and persistSettings would then silently drop.
    name: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
    // Not required: a legacy group can have no category, and an empty value is left out of the save payload, so it must not block unrelated settings.
    category: new FormControl(''),
    parent_uid: new FormControl<string | null>(null),
    member_visibility: new FormControl(''),
    join_mode: new FormControl(''),
    business_email_required: new FormControl(false),
    enable_voting: new FormControl(false),
    is_audit_enabled: new FormControl(false),
    public: new FormControl(false),
    sso_group_enabled: new FormControl(false),
    show_meeting_attendees: new FormControl(false),
    members_can_view_social_listening: new FormControl(false),
    chat_channel: new FormControl<string | null>(null),
    repository: new FormControl<string | null>(null, groupLinkUrl()),
    // Write-only — never patched from the committee (Committee.has_slack_webhook is the only
    // read signal). Reset to null when `committee` refreshes, unless the control has an unsaved
    // (dirty) edit in progress; see the constructor.
    chat_webhook_url: new FormControl<string | null>(null, [Validators.pattern(SLACK_INCOMING_WEBHOOK_URL_PATTERN)]),
  });

  // Dark-launch gate for the whole Slack webhook card — mirrors committee-overview.component.ts's
  // 'wg-weekly-brief' flag on the brief card itself, but as its own flag. Purely a UI-visibility
  // gate: the real enforcement boundary is the server-side kill switch
  // (ServerFeatureFlag.WeeklyBriefSlack, committee.service.ts's updateCommittee — env-var only,
  // defaults off, this OpenFeature/GrowthBook flag can't reach it). Both must be on for a save to
  // actually succeed; this flag alone controls whether the card renders at all, so it stays off
  // until the feature is ready to roll out to users, independent of when the server flag flips.
  public slackWebhookEnabled: Signal<boolean> = this.featureFlagService.getBooleanFlag(WG_WEEKLY_BRIEF_SLACK_FLAG, false);

  // Inline template passed to UiDrawerService.open() — see drawer.stories.ts for the pattern.
  public readonly autoSyncDrawerTemplate = viewChild.required<TemplateRef<unknown>>('autoSyncDrawer');

  // Server-blocked (committee.service.ts's updateCommittee) as well — surfaced here too so the
  // control renders visible-but-disabled instead of accepting an edit that will 403, matching the
  // established pattern (weekly-brief-card, profile-panel) of gating on
  // `userService.impersonating()` directly, not on module input plumbing.
  public readonly impersonating = this.userService.impersonating;

  // Category being edited (falls back to the saved one) — the Social Listening toggle is Board only.
  public readonly editedCategory = toSignal(this.form.controls.category.valueChanges, { initialValue: this.form.controls.category.value });
  public readonly settingsCategory = computed(() => this.editedCategory() || this.committee()?.category);

  // Whether the committee already has a Slack webhook configured — drives the settings card's Configured/Replace vs. empty-input display.
  public slackWebhookConfigured = computed(() => !!this.committee()?.has_slack_webhook);

  // Whether the webhook-URL input is currently rendered/editable — passed straight to
  // CommitteeSettingsComponent as its single source of truth for that decision (not re-derived
  // independently in the child from two separately-passed inputs, which is how the "input
  // visible but the save didn't send it" bug happened in the first place).
  public slackWebhookInputVisible = computed(() => this.editingSlackWebhookUrl() || !this.slackWebhookConfigured());

  // Last committee uid seen by the constructor's patch subscription below — lets it tell "this
  // component instance got reused for a different committee via route param navigation" apart
  // from "the same committee's data just refreshed". Undefined only before the first emission.
  private lastCommitteeUid: string | undefined;

  public constructor() {
    this.mailingLists.connect(this.committee, this.canEdit, () => this.committeeUpdated.emit());

    // Patch form when committee input changes
    toObservable(this.committee)
      .pipe(
        filter((c): c is Committee => !!c),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((c) => {
        // A dirty chat_webhook_url means the user has an unsaved edit in progress. Preserve it
        // across the resulting refresh instead of silently discarding what they typed; a
        // successful save already reset the control itself (see saveSettings' next handler), so
        // this only ever preserves a genuinely unsaved value.
        // But only within the SAME committee: this component instance can be reused across a
        // route navigation from one committee to another (e.g. /groups/:id -> /groups/:id2)
        // without being destroyed, and `dirty` alone can't tell that apart from a same-committee
        // refresh — an unsaved edit for committee A must never survive onto committee B's form,
        // let alone ride along into committee B's save payload.
        const committeeChanged = this.lastCommitteeUid !== undefined && this.lastCommitteeUid !== c.uid;
        this.lastCommitteeUid = c.uid;
        const preserveWebhookEdit = !committeeChanged && this.form.controls.chat_webhook_url.dirty;
        const incomingValues = {
          name: c.name,
          category: c.category,
          parent_uid: c.parent_uid ?? null,
          member_visibility: c.member_visibility || 'hidden',
          join_mode: c.join_mode || 'invite_only',
          business_email_required: c.business_email_required || false,
          enable_voting: c.enable_voting || false,
          is_audit_enabled: c.is_audit_enabled || false,
          public: c.public || false,
          sso_group_enabled: c.sso_group_enabled || false,
          show_meeting_attendees: c.show_meeting_attendees || false,
          members_can_view_social_listening: c.members_can_view_social_listening || false,
          chat_channel: c.chat_channel ?? null,
          repository: c.repository ?? null,
          ...(preserveWebhookEdit ? {} : { chat_webhook_url: null }),
        };
        // On a same-committee refresh (e.g. after a reverse mailing-list sync via openSyncPreviewDialog),
        // drop any field the admin has a dirty, unsaved edit on from the patch instead of clobbering it —
        // chat_webhook_url already got this treatment above; this extends it to every other control
        // (copilot, #4911 review). A committee-changed navigation still fully repatches: an unsaved edit
        // for committee A must never survive onto committee B's form.
        const patchValues = committeeChanged
          ? incomingValues
          : (Object.fromEntries(Object.entries(incomingValues).filter(([key]) => !this.form.get(key)?.dirty)) as typeof incomingValues);
        this.form.patchValue(patchValues);
        if (!preserveWebhookEdit) {
          this.editingSlackWebhookUrl.set(false);
          this.slackWebhookRemovalStaged.set(false);
        }
      });

    // Typing a non-empty value after clicking Remove means the user changed their mind and is
    // entering a replacement URL instead — the staged removal no longer applies, and saveSettings'
    // payload gate must go back to keying off the typed value rather than the removal flag.
    this.form.controls.chat_webhook_url.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (value) {
        this.slackWebhookRemovalStaged.set(false);
      }
    });

    // Disable form fields for read-only (Auditor) access, and — independently — keep
    // chat_webhook_url specifically disabled during impersonation even when the rest of the form
    // is editable. Server-side, committee.service.ts's updateCommittee rejects the *whole request*
    // when chat_webhook_url is present during impersonation, not just that field — disabling only
    // this one control client-side keeps the rest of the form saveable by simply excluding the
    // webhook value from what saveSettings sends (it's gated on the control's own dirty flag,
    // which a disabled-but-untouched control never sets). form.enable() re-enables every child
    // control including chat_webhook_url, so the impersonation re-disable must run after it, in
    // the same subscription, rather than as a separate independent one that could race.
    combineLatest([toObservable(this.canEdit), toObservable(this.impersonating)])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([editable, impersonating]) => {
        if (editable) {
          this.form.enable();
          if (impersonating) {
            this.form.controls.chat_webhook_url.disable();
          }
        } else {
          this.form.disable();
        }
      });
  }

  public openAutoSyncDrawer(): void {
    this.mailingLists.openAutoSyncDrawer(this.autoSyncDrawerTemplate());
  }

  public confirmDelete(): void {
    this.confirmationService.confirm({
      message: `Are you sure you want to permanently delete "${this.committee().name}"? This will remove all associated meetings, votes, surveys, and member records. This action cannot be undone.`,
      header: 'Delete Group',
      icon: 'fa-light fa-triangle-exclamation',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-outlined p-button-sm',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      accept: () => {
        this.deleting.set(true);
        this.committeeService
          .deleteCommittee(this.committee().uid)
          .pipe(finalize(() => this.deleting.set(false)))
          .subscribe({
            next: () => {
              this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `"${this.committee().name}" has been deleted` });
              this.router.navigate(['/', 'groups']);
            },
            error: () => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete group' });
            },
          });
      },
    });
  }

  /** Saves the form; a changed type is confirmed first because it re-labels the group and every member record. */
  public saveSettings(): void {
    const currentCategory = this.committee().category;
    const nextCategory = this.form.getRawValue().category;
    if (!nextCategory || nextCategory === currentCategory) {
      this.persistSettings();
      return;
    }

    this.confirmationService.confirm({
      message: `Change the type of "${this.committee().name}"${currentCategory ? ` from ${currentCategory}` : ''} to ${nextCategory}? This updates how the group is labeled and governed, including on its members' records.`,
      header: 'Change Group Type',
      icon: 'fa-light fa-triangle-exclamation',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-outlined p-button-sm',
      acceptLabel: 'Change Type',
      rejectLabel: 'Cancel',
      accept: () => this.persistSettings(),
    });
  }

  private persistSettings(): void {
    this.saving.set(true);
    const values = this.form.getRawValue();
    // Gated on the control's own dirty flag, not on whether the input happens to be rendered —
    // patchValue (constructor) never marks a control dirty, only a real user edit does, so this
    // is "the user actually typed something" rather than "the input was visible". Gating on
    // visibility alone would send chat_webhook_url: null on every save for a not-yet-configured
    // committee (untouched or not), forcing a needless read-back round trip and risking
    // clobbering a webhook someone else configured after this page loaded.
    //
    // A dirty-but-empty control is ambiguous on its own: it's what an explicit Remove looks
    // like, but it's also what Replace looks like if the user types then backspaces everything
    // without hitting Cancel. Requiring either a real typed value OR the explicit
    // slackWebhookRemovalStaged flag (set only by Remove — see that signal's doc comment) keeps
    // the latter case from silently deleting an already-configured webhook.
    //
    // `.enabled`, not just `.dirty`: getRawValue() (unlike .value) includes disabled controls'
    // values, and disable() never clears .dirty — so a URL typed before impersonation starts
    // stays dirty and present in `values` even after the impersonation subscription above
    // disables the control. Without this check, that stale value would still be sent, and the
    // server rejects the *entire* request (IMPERSONATION_READ_ONLY), blocking every other field
    // on the same save over a value the user can no longer edit or even see change.
    //
    // Captured once, reused in both the payload below AND the success handler: the success
    // handler resetting the control whenever it's merely *dirty* (regardless of whether this
    // save actually included it) would silently wipe out a URL that was excluded by the
    // `.enabled` check above — the user typed it, it was never sent, and then it vanished from
    // the form too, on a save of completely unrelated fields.
    const chatWebhookUrlIncludedInSave = !!(
      this.form.controls.chat_webhook_url.enabled &&
      this.form.controls.chat_webhook_url.dirty &&
      (values.chat_webhook_url || this.slackWebhookRemovalStaged())
    );
    // name / type / parent are sent only when they differ from the loaded committee. The server merges
    // the payload over the latest record, so echoing untouched values from a stale page would silently
    // revert another writer's change (and a reverted type would skip the confirmation above, which
    // compares against that same stale page data).
    const committee = this.committee();
    const name = values.name?.trim();
    const parentUid = values.parent_uid || null;
    const changedGeneralFields: Pick<CommitteeUpdateData, 'name' | 'category' | 'parent_uid'> = {
      ...(name && name !== committee.name ? { name } : {}),
      ...(values.category && values.category !== committee.category ? { category: values.category } : {}),
      ...(parentUid !== (committee.parent_uid || null) ? { parent_uid: parentUid } : {}),
    };
    this.committeeService
      .updateCommittee(committee.uid, {
        ...changedGeneralFields,
        member_visibility: (values.member_visibility as CommitteeMemberVisibility) || undefined,
        join_mode: (values.join_mode as JoinMode) || undefined,
        business_email_required: values.business_email_required ?? false,
        enable_voting: values.enable_voting ?? false,
        is_audit_enabled: values.is_audit_enabled ?? false,
        public: values.public ?? false,
        sso_group_enabled: values.sso_group_enabled ?? false,
        show_meeting_attendees: values.show_meeting_attendees ?? false,
        members_can_view_social_listening:
          canGroupGrantSocialListening(values.category || committee.category) && (values.members_can_view_social_listening ?? false),
        chat_channel: values.chat_channel || null,
        repository: values.repository?.trim() || null,
        ...(chatWebhookUrlIncludedInSave ? { chat_webhook_url: values.chat_webhook_url || null } : {}),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Settings saved' });
          // Reset locally rather than relying on the refresh triggered by the emit below — that
          // refresh is async (a refetch round-trip) and its timing shouldn't be what keeps this
          // control's dirty/value state correct. Only when this save actually included the
          // webhook — see chatWebhookUrlIncludedInSave's comment above.
          if (chatWebhookUrlIncludedInSave) {
            this.form.controls.chat_webhook_url.reset(null);
            this.editingSlackWebhookUrl.set(false);
            this.slackWebhookRemovalStaged.set(false);
          }
          // Mark every other successfully-saved control pristine, only if its current value still
          // equals what was actually submitted. Without this, the constructor's same-committee
          // dirty filter (above) treats a saved control as "still has an unsaved edit" forever —
          // the server-normalized value never lands, and a later unrelated save resends the stale
          // value, reverting any change another writer made in between (cursor, greptile, copilot,
          // dealako [blocking], #4911 review). Checking against `values` (captured at submit time)
          // rather than unconditionally resetting dirty keeps a genuinely new edit — typed while
          // this request was still in flight — marked dirty, since that one was never submitted.
          Object.keys(values).forEach((key) => {
            if (key === 'chat_webhook_url') return;
            const control = this.form.get(key);
            if (control?.dirty && control.value === (values as Record<string, unknown>)[key]) {
              control.markAsPristine();
            }
          });
          this.committeeUpdated.emit();
        },
        error: (err: any) => {
          const code = err?.error?.code;
          const status = err?.status;
          let detail = 'Failed to save settings';
          if (status === 403 && code === 'IMPERSONATION_READ_ONLY') {
            // Backstop only — the control is already disabled during impersonation (see the
            // constructor's combineLatest subscription), so this path shouldn't normally be
            // reachable from this form. Kept for direct-API-caller parity with the server guard.
            detail = 'Configuring the Slack webhook is unavailable while impersonating another user.';
          } else if (status === 403 && code === 'NOT_PROJECT_WRITER') {
            // Unlike IMPERSONATION_READ_ONLY above, this one IS reachable from this form: canEdit
            // (committee-view.component.ts) is true for a direct committee-writer grant, which
            // updateCommittee's project-writer check on chat_webhook_url (committee.service.ts)
            // does not accept — a committee writer without project-writer access sees an editable
            // field with no reliable client-side signal to disable it against (see that commit's
            // PR-description trade-off note). This branch is the only explanation the user gets.
            // Explicit "nothing was saved" clause: unlike the 409 branch above, this check runs
            // before updateWithETag/updateCommitteeSettings, so every other field on this same
            // save (visibility, join mode, chat_channel, etc.) was rejected too, not just the
            // webhook — without saying so, this reads like the 409 branch's "other changes saved".
            detail = 'Only project writers can configure the Slack webhook. No changes were saved. Contact a project administrator.';
          } else if (status === 409 && code === 'FEATURE_DISABLED') {
            // committee.service.ts's ServerFeatureFlag.WeeklyBriefSlack kill switch — checked
            // first in updateCommittee, before any write, so — like NOT_PROJECT_WRITER above —
            // nothing on this save persisted, not just the webhook field.
            detail = 'Slack webhook sharing is not enabled in this environment yet. No changes were saved.';
          } else if (status === 400) {
            const fieldErrors = err?.error?.errors as ValidationError[] | undefined;
            detail = fieldErrors?.[0]?.message ?? detail;
          }
          this.messageService.add({ severity: 'error', summary: 'Error', detail });
        },
      });
  }

  // -- Private methods --
}
