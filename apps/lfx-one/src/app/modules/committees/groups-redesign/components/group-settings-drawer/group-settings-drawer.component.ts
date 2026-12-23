// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  COMMITTEE_SETTINGS_FEATURES,
  GROUP_CHAT_CHANNEL_MAX_LENGTH,
  GROUP_JOIN_MODE_CHOICES,
  GROUP_MEMBER_VISIBILITY_CHOICES,
  GROUP_NAME_MAX_LENGTH,
  GROUP_SETTINGS_LINK_KEYS,
  GROUP_SETTINGS_TABS,
  GROUP_WEBHOOK_SAVE_REJECT_CODES,
  SLACK_INCOMING_WEBHOOK_URL_PATTERN,
  WG_WEEKLY_BRIEF_SLACK_FLAG,
} from '@lfx-one/shared/constants';
import { Committee, CommitteeUpdateData, GroupSettingsUpdate, ParentCommitteeOption } from '@lfx-one/shared/interfaces';
import {
  buildGroupSettingsChanges,
  buildParentCommitteeOptions,
  getEditableCommitteeCategories,
  seedGroupSettings,
  withFollowedDisplayName,
} from '@lfx-one/shared/utils';
import { groupLinkUrl } from '@lfx-one/shared/validators';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { UserService } from '@services/user.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChoiceboxGroupComponent } from '@shared/uikit/choicebox/choicebox-group.component';
import { UiChoiceboxComponent } from '@shared/uikit/choicebox/choicebox.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { controlValueSignal, touchedInvalidSignal } from '@shared/utils/form-control-signals.util';
import { catchError, finalize, firstValueFrom, map, of, Subscription, switchMap, take, tap } from 'rxjs';

import { GroupFeatureTogglesComponent } from '../../../components/group-feature-toggles/group-feature-toggles.component';
import { GroupMailingListsComponent } from '../group-mailing-lists/group-mailing-lists.component';

/**
 * The 720px Group settings drawer of the groups redesign: General, Channels and Features tabs over the group's saved settings, saved together.
 * Only the fields that changed are sent, so a stale drawer never reverts another writer's edit. Delete hands back to the opener.
 */
@Component({
  selector: 'lfx-group-settings-drawer',
  imports: [
    ReactiveFormsModule,
    GroupFeatureTogglesComponent,
    GroupMailingListsComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiChoiceboxComponent,
    UiChoiceboxGroupComponent,
    UiDrawerComponent,
    UiInputComponent,
    UiModalComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSkeletonComponent,
    UiTabsComponent,
    UiTextareaComponent,
  ],
  templateUrl: './group-settings-drawer.component.html',
  host: { class: 'contents' },
})
export class GroupSettingsDrawerComponent {
  // Private injections
  private readonly committeeService = inject(CommitteeService);
  private readonly personaService = inject(PersonaService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly userService = inject(UserService);
  private readonly drawerService = inject(UiDrawerService);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly content = viewChild.required<TemplateRef<unknown>>('content');
  private readonly discardDialog = viewChild.required<TemplateRef<unknown>>('discardDialog');
  private readonly mailingListsPanel = viewChild(GroupMailingListsComponent);
  private drawerRef: DialogRef | null = null;
  /** The open discard prompt's answer, so a second close request waits on it instead of stacking another. */
  private discardAnswer: Promise<boolean> | null = null;
  /** `saved` already refreshed the opener for this open, so the close doesn't again. */
  private savedThisOpen = false;
  private loadSubscription: Subscription | null = null;
  /** The values the form was seeded with, which a save compares against. */
  private seeded: Record<string, unknown> = {};

  // Inputs and outputs
  public readonly group = input.required<Committee>();
  /** The saved fields, once the update succeeds. */
  public readonly saved = output<CommitteeUpdateData>();
  /** Delete Group was pressed; the drawer has closed and the opener confirms the delete. */
  public readonly deleteRequested = output<void>();
  /** Channels was opened, so its lists or members may have changed; emitted once the drawer closes. */
  public readonly committeeUpdated = output<void>();

  // Form
  protected readonly form = new FormGroup<Record<string, FormControl>>({
    // pattern(/\S/) rejects a whitespace-only name, which `required` alone accepts.
    name: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
    description: new FormControl(''),
    category: new FormControl(''),
    parent_uid: new FormControl(''),
    member_visibility: new FormControl(''),
    join_mode: new FormControl(''),
    chat_channel: new FormControl('', [groupLinkUrl(), Validators.maxLength(GROUP_CHAT_CHANNEL_MAX_LENGTH)]),
    repository: new FormControl('', groupLinkUrl()),
    website: new FormControl('', groupLinkUrl()),
    // Write-only: never seeded, since reads only say whether a webhook is set.
    chat_webhook_url: new FormControl<string | null>(null, Validators.pattern(SLACK_INCOMING_WEBHOOK_URL_PATTERN)),
    ...Object.fromEntries(COMMITTEE_SETTINGS_FEATURES.map((feature) => [feature.key, new FormControl(false)])),
  });

  protected readonly tabs = GROUP_SETTINGS_TABS;
  protected readonly joinModes = GROUP_JOIN_MODE_CHOICES;
  protected readonly visibilities = GROUP_MEMBER_VISIBILITY_CHOICES;
  protected readonly nameMaxLength = GROUP_NAME_MAX_LENGTH;
  protected readonly chatMaxLength = GROUP_CHAT_CHANNEL_MAX_LENGTH;
  protected readonly webhookEnabled: Signal<boolean> = this.featureFlagService.getBooleanFlag(WG_WEEKLY_BRIEF_SLACK_FLAG, false);
  protected readonly impersonating = this.userService.impersonating;

  // Simple WritableSignals
  protected readonly activeTab = signal('general');
  protected readonly committee = signal<Committee | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly parentLoadFailed = signal(false);
  protected readonly parentOptions = signal<ParentCommitteeOption[]>([]);
  protected readonly saving = signal(false);
  /** The mailing lists load once Channels is first shown, then stay for the drawer's life. */
  protected readonly channelsShown = signal(false);
  /** Replace was pressed on a configured webhook, showing the input for a new URL. */
  protected readonly webhookEditing = signal(false);
  /** Remove was pressed; only this, not an emptied input, deletes the webhook on save. */
  protected readonly webhookRemovalStaged = signal(false);

  // Complex computed signals
  private readonly formSignal = signal(this.form);
  private readonly nameInvalid = touchedInvalidSignal(this.formSignal, 'name');
  private readonly webhookInvalid = touchedInvalidSignal(this.formSignal, 'chat_webhook_url');
  private readonly description = controlValueSignal<string>(this.formSignal, 'description');
  protected readonly category = controlValueSignal<string>(this.formSignal, 'category');
  protected readonly nameError: Signal<string> = computed(() => (this.nameInvalid() ? 'Group name is required' : ''));
  protected readonly descriptionCount: Signal<number> = computed(() => (this.description() ?? '').length);
  protected readonly chatError: Signal<string> = this.linkError('chat_channel');
  protected readonly repositoryError: Signal<string> = this.linkError('repository');
  protected readonly websiteError: Signal<string> = this.linkError('website');
  protected readonly webhookError: Signal<string> = computed(() =>
    this.webhookInvalid() ? 'Must be a Slack Incoming Webhook URL (https://hooks.slack.com/services/...)' : ''
  );
  protected readonly listsBusy: Signal<boolean> = computed(() => this.mailingListsPanel()?.busy() ?? false);
  protected readonly webhookConfigured: Signal<boolean> = computed(() => !!this.committee()?.has_slack_webhook);
  protected readonly webhookInputVisible: Signal<boolean> = computed(() => this.webhookEditing() || !this.webhookConfigured());
  protected readonly categoryOptions: Signal<{ label: string; value: string }[]> = computed(() =>
    getEditableCommitteeCategories(this.personaService.currentPersona(), this.committee()?.category)
  );

  public constructor() {
    this.destroyRef.onDestroy(() => this.drawerRef?.close());
    // A typed URL replaces the staged removal.
    this.form.controls['chat_webhook_url'].valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (value) this.webhookRemovalStaged.set(false);
    });
  }

  /** Opens the drawer on `tab` (General by default) and loads the group’s current settings. */
  public open(tab = 'general'): void {
    if (this.drawerRef) return;
    this.channelsShown.set(false);
    this.savedThisOpen = false;
    this.onTabChange(tab);
    this.load();
    const ref = this.drawerService.open(this.content(), {
      width: 720,
      describedBy: true,
      canClose: () => this.canClose(),
    });
    this.drawerRef = ref;
    ref.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.drawerRef = null;
      this.loadSubscription?.unsubscribe();
      if (this.channelsShown() && !this.savedThisOpen) this.committeeUpdated.emit();
    });
  }

  protected load(): void {
    this.loadSubscription?.unsubscribe();
    this.loading.set(true);
    this.loadFailed.set(false);
    this.parentLoadFailed.set(false);
    this.committee.set(null);
    this.loadSubscription = this.committeeService
      .getCommitteeDetail(this.group().uid, { skipCache: true })
      .pipe(
        tap((committee) => this.seed(committee)),
        switchMap((committee) => this.loadParentOptions(committee)),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (options) => this.parentOptions.set(options),
        error: (error: unknown) => {
          console.error('Failed to load the group for the group settings drawer', error);
          this.loadFailed.set(true);
        },
      });
  }

  protected close(): void {
    this.drawerRef?.close();
  }

  /** Cancel is an explicit choice to leave, so it closes without the discard question; X and Escape still ask. */
  protected cancel(): void {
    if (!this.saving() && !this.listsBusy()) this.drawerRef?.close();
  }

  protected onTabChange(tab: string): void {
    this.activeTab.set(tab);
    if (tab === 'channels') this.channelsShown.set(true);
  }

  protected removeWebhook(): void {
    const control = this.form.controls['chat_webhook_url'];
    control.setValue(null);
    control.markAsDirty();
    this.webhookRemovalStaged.set(true);
    this.webhookEditing.set(true);
  }

  protected cancelWebhookEdit(): void {
    this.form.controls['chat_webhook_url'].reset(null);
    this.webhookEditing.set(false);
    this.webhookRemovalStaged.set(false);
  }

  /** Stores a link without the spaces a paste can bring along. */
  protected trimLink(name: string): void {
    const control = this.form.controls[name];
    const value = control.value ?? '';
    if (value !== value.trim()) control.setValue(value.trim());
  }

  protected requestDelete(): void {
    const ref = this.drawerRef;
    if (!ref || this.listsBusy()) return;
    // A delete is not a settings change, so the opener isn't refreshed on this close.
    this.channelsShown.set(false);
    // Hands off once the drawer has slid out and returned focus, so the confirmation returns focus to the menu trigger.
    ref.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.deleteRequested.emit());
    ref.close();
  }

  protected save(): void {
    this.form.markAllAsTouched();
    if (this.saving()) return;
    if (this.form.invalid) {
      this.showInvalidTab();
      return;
    }
    const changes = this.changes();
    if (!Object.keys(changes).length) {
      this.close();
      return;
    }
    this.persist(changes);
  }

  // Refused while saving, under a mailing-list dialog or during a link change; unsaved edits are only dropped once the user agrees.
  private canClose(): boolean | Promise<boolean> {
    if (this.saving() || this.listsBusy()) return false;
    if (!this.committee() || !Object.keys(this.changes()).length) return true;
    if (this.discardAnswer) return this.discardAnswer;
    const ref = this.modal.open<boolean>(this.discardDialog(), {
      role: 'alertdialog',
      describedBy: true,
      autoFocus: '[data-autofocus] button',
    });
    // The prompt goes with the drawer, which then keeps nothing to discard.
    const closePrompt = this.destroyRef.onDestroy(() => ref.close(false));
    this.discardAnswer = firstValueFrom(ref.closed.pipe(map((discard) => discard === true))).finally(() => {
      closePrompt();
      this.discardAnswer = null;
    });
    return this.discardAnswer;
  }

  private persist(changes: GroupSettingsUpdate): void {
    const group = this.group();
    this.saving.set(true);
    // Locked while saving, so no edit lands after `changes` was taken.
    this.form.disable();
    // A rename reads the group again, so the display name rule sees another writer's latest alias.
    const update$ = changes.name
      ? this.committeeService.getCommitteeDetail(group.uid, { skipCache: true }).pipe(map((current) => withFollowedDisplayName(changes, current)))
      : of(changes);
    update$
      .pipe(
        switchMap((update) => this.committeeService.updateCommittee(group.uid, update).pipe(map(() => update))),
        finalize(() => {
          this.saving.set(false);
          this.enableForm();
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (update) => {
          this.toast.show({ variant: 'dark', message: 'Settings saved' });
          this.savedThisOpen = true;
          this.drawerRef?.close();
          // The webhook URL is a credential, so it never leaves the drawer.
          const saved: GroupSettingsUpdate = { ...update };
          delete saved.chat_webhook_url;
          this.saved.emit(saved);
        },
        // The drawer stays open so the edits can be saved again.
        error: (error: HttpErrorResponse) => {
          const detail = getHttpErrorDetail(error, 'Failed to save settings. Please try again.');
          const rejected = GROUP_WEBHOOK_SAVE_REJECT_CODES.includes(error.error?.code);
          this.toast.show({
            variant: 'error',
            message: 'Unable to Save',
            description: rejected ? `${detail.replace(/\.$/, '')}. No changes were saved.` : detail,
          });
        },
      });
  }

  private seed(committee: Committee): void {
    this.seeded = seedGroupSettings(committee);
    this.form.reset(this.seeded);
    this.webhookEditing.set(false);
    this.webhookRemovalStaged.set(false);
    this.enableForm();
    this.committee.set(committee);
  }

  // The server rejects a whole save that carries a webhook while impersonating, so its input stays locked.
  private enableForm(): void {
    this.form.enable();
    if (this.impersonating()) this.form.controls['chat_webhook_url'].disable();
  }

  // Errors only show on their own tab, so an invalid save opens the tab that holds the first one.
  private showInvalidTab(): void {
    const onChannels = [...GROUP_SETTINGS_LINK_KEYS, 'chat_webhook_url'].some((key) => this.form.controls[key].invalid);
    this.onTabChange(this.form.controls['name'].invalid || !onChannels ? 'general' : 'channels');
  }

  private linkError(name: string): Signal<string> {
    const invalid = touchedInvalidSignal(this.formSignal, name);
    return computed(() => (invalid() ? 'Please enter a valid URL' : ''));
  }

  // Parent options are the project's top-level groups; a failure keeps the select with only "No parent group".
  private loadParentOptions(committee: Committee) {
    const none: ParentCommitteeOption = { label: 'No parent group', value: null };
    if (!committee.project_uid) return of([none]);
    return this.committeeService.getCommitteesByProjectOrThrow(committee.project_uid).pipe(
      map((list) => [none, ...buildParentCommitteeOptions(list, committee.uid, 'group').filter((option) => option.value !== null)]),
      catchError((error: unknown) => {
        console.error('Failed to load parent groups for the group settings drawer', error);
        this.parentLoadFailed.set(true);
        return of([none]);
      })
    );
  }

  /** The edited fields that differ from what the drawer loaded, plus a typed or removed webhook. */
  private changes(): GroupSettingsUpdate {
    const changes: GroupSettingsUpdate = buildGroupSettingsChanges(this.form.getRawValue(), this.seeded);
    const webhook = this.form.controls['chat_webhook_url'];
    const url = (webhook.value ?? '').trim();
    if (webhook.enabled && webhook.dirty && (url || this.webhookRemovalStaged())) changes.chat_webhook_url = url || null;
    return changes;
  }
}
