// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  COMMITTEE_SETTINGS_FEATURES,
  GROUP_JOIN_MODE_CHOICES,
  GROUP_MEMBER_VISIBILITY_CHOICES,
  GROUP_NAME_MAX_LENGTH,
  GROUP_SETTINGS_TABS,
} from '@lfx-one/shared/constants';
import { Committee, CommitteeUpdateData, ParentCommitteeOption } from '@lfx-one/shared/interfaces';
import { buildParentCommitteeOptions, canGroupGrantSocialListening, getEditableCommitteeCategories } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { PersonaService } from '@services/persona.service';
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
import { catchError, finalize, map, of, Subscription, switchMap, take, tap } from 'rxjs';

import { GroupFeatureTogglesComponent } from '../../../components/group-feature-toggles/group-feature-toggles.component';

/** Fields the drawer edits; the feature toggles are keyed by `COMMITTEE_SETTINGS_FEATURES`. */
const GENERAL_KEYS = ['name', 'description', 'category', 'parent_uid', 'member_visibility', 'join_mode'] as const;

/**
 * The 720px Group settings drawer of the groups redesign: General and Features tabs over the group's saved settings, saved together.
 * Only the fields that changed are sent, so a stale drawer never reverts another writer's edit. Delete hands back to the opener.
 */
@Component({
  selector: 'lfx-group-settings-drawer',
  imports: [
    ReactiveFormsModule,
    GroupFeatureTogglesComponent,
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
  private readonly drawerService = inject(UiDrawerService);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly content = viewChild.required<TemplateRef<unknown>>('content');
  private readonly typeDialog = viewChild.required<TemplateRef<unknown>>('typeDialog');
  private drawerRef: DialogRef | null = null;
  private loadSubscription: Subscription | null = null;
  /** The values the form was seeded with, which a save compares against. */
  private seeded: Record<string, unknown> = {};

  // Inputs and outputs
  public readonly group = input.required<Committee>();
  public readonly saved = output<void>();
  /** Delete Group was pressed; the drawer has closed and the opener confirms the delete. */
  public readonly deleteRequested = output<void>();

  // Form
  protected readonly form = new FormGroup<Record<string, FormControl>>({
    // pattern(/\S/) rejects a whitespace-only name, which `required` alone accepts.
    name: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
    description: new FormControl(''),
    category: new FormControl(''),
    parent_uid: new FormControl(''),
    member_visibility: new FormControl(''),
    join_mode: new FormControl(''),
    ...Object.fromEntries(COMMITTEE_SETTINGS_FEATURES.map((feature) => [feature.key, new FormControl(false)])),
  });

  protected readonly tabs = GROUP_SETTINGS_TABS;
  protected readonly joinModes = GROUP_JOIN_MODE_CHOICES;
  protected readonly visibilities = GROUP_MEMBER_VISIBILITY_CHOICES;
  protected readonly nameMaxLength = GROUP_NAME_MAX_LENGTH;

  // Simple WritableSignals
  protected readonly activeTab = signal('general');
  protected readonly committee = signal<Committee | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly parentLoadFailed = signal(false);
  protected readonly parentOptions = signal<ParentCommitteeOption[]>([]);
  protected readonly saving = signal(false);

  // Complex computed signals
  private readonly formSignal = signal(this.form);
  private readonly nameInvalid = touchedInvalidSignal(this.formSignal, 'name');
  private readonly description = controlValueSignal<string>(this.formSignal, 'description');
  protected readonly category = controlValueSignal<string>(this.formSignal, 'category');
  protected readonly nameError: Signal<string> = computed(() => (this.nameInvalid() ? 'Group name is required' : ''));
  protected readonly descriptionCount: Signal<number> = computed(() => (this.description() ?? '').length);
  protected readonly categoryOptions: Signal<{ label: string; value: string }[]> = computed(() =>
    getEditableCommitteeCategories(this.personaService.currentPersona(), this.committee()?.category)
  );

  public constructor() {
    this.destroyRef.onDestroy(() => this.drawerRef?.close());
  }

  /** Opens the drawer on the General tab and loads the group's current settings. */
  public open(): void {
    if (this.drawerRef) return;
    this.activeTab.set('general');
    this.load();
    const ref = this.drawerService.open(this.content(), { width: 720, describedBy: true, canClose: () => !this.saving() });
    this.drawerRef = ref;
    ref.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.drawerRef = null;
      this.loadSubscription?.unsubscribe();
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
        error: () => this.loadFailed.set(true),
      });
  }

  protected close(): void {
    this.drawerRef?.close();
  }

  protected requestDelete(): void {
    this.drawerRef?.close();
    this.deleteRequested.emit();
  }

  /** Saves; a changed type is confirmed first because it re-labels the group and every member record. */
  protected save(): void {
    this.form.markAllAsTouched();
    if (this.saving() || this.form.invalid) return;
    const changes = this.changes();
    if (!Object.keys(changes).length) {
      this.close();
      return;
    }
    if (!changes.category) {
      this.persist(changes);
      return;
    }
    const ref = this.modal.open(this.typeDialog(), { role: 'alertdialog', describedBy: true });
    ref.closed.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((confirmed) => {
      if (confirmed === true) this.persist(changes);
    });
  }

  private persist(changes: CommitteeUpdateData): void {
    const group = this.group();
    this.saving.set(true);
    this.committeeService
      .updateCommittee(group.uid, changes)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.toast.show({ variant: 'dark', message: 'Settings saved' });
          this.drawerRef?.close();
          this.saved.emit();
        },
        // The drawer stays open so the edits can be saved again.
        error: (error: HttpErrorResponse) => {
          this.toast.show({
            variant: 'error',
            message: 'Unable to Save',
            description: getHttpErrorDetail(error, 'Failed to save settings. Please try again.'),
          });
        },
      });
  }

  private seed(committee: Committee): void {
    const values: Record<string, unknown> = {
      name: committee.name ?? '',
      description: committee.description ?? '',
      category: committee.category ?? '',
      parent_uid: committee.parent_uid ?? '',
      member_visibility: committee.member_visibility || 'hidden',
      join_mode: committee.join_mode || 'invite_only',
      ...Object.fromEntries(COMMITTEE_SETTINGS_FEATURES.map((feature) => [feature.key, committee[feature.key as keyof Committee] === true])),
    };
    this.seeded = values;
    this.form.reset(values);
    this.committee.set(committee);
  }

  // Parent options are the project's top-level groups; a failure keeps the select with only "No parent group".
  private loadParentOptions(committee: Committee) {
    const none: ParentCommitteeOption = { label: 'No parent group', value: null };
    if (!committee.project_uid) return of([none]);
    return this.committeeService.getCommitteesByProjectOrThrow(committee.project_uid).pipe(
      map((list) => [none, ...buildParentCommitteeOptions(list, committee.uid, 'group').filter((option) => option.value !== null)]),
      catchError(() => {
        this.parentLoadFailed.set(true);
        return of([none]);
      })
    );
  }

  /** The edited fields that differ from what the drawer loaded. */
  private changes(): CommitteeUpdateData {
    const values = this.form.getRawValue() as Record<string, unknown>;
    values['name'] = String(values['name'] ?? '').trim();
    values['description'] = String(values['description'] ?? '').trim();
    // Social listening applies to Board groups only, so another type turns it off.
    if (!canGroupGrantSocialListening(String(values['category'] || this.committee()?.category || ''))) {
      values['members_can_view_social_listening'] = false;
    }
    const keys = [...GENERAL_KEYS, ...COMMITTEE_SETTINGS_FEATURES.map((feature) => feature.key)];
    const changes = Object.fromEntries(keys.filter((key) => values[key] !== this.seeded[key]).map((key) => [key, values[key]]));
    // An empty type is never sent, and an empty parent detaches the group.
    if (!changes['category']) delete changes['category'];
    if ('parent_uid' in changes) changes['parent_uid'] = changes['parent_uid'] || null;
    return changes as CommitteeUpdateData;
  }
}
