// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FORMATION_LEAD_EMAIL_REGEX,
  FORMATION_RECORD_CONFIRM_STAGES,
  FORMATION_RECORD_DATE_PATTERN,
  FORMATION_RECORD_DISSOLUTION_DATE_REQUIRED_CODE,
  FORMATION_RECORD_EDITABLE_KEYS,
  FORMATION_RECORD_ERROR_MESSAGES,
  FORMATION_RECORD_SELECTABLE_STAGES,
  FORMATION_SOURCES_ERROR_MESSAGES,
  FORMATION_TEAM_REQUIRED_CODE,
  IMPERSONATION_READ_ONLY_ERROR_CODE,
  INVALID_FORMATION_SOURCE_CODE,
  PROJECT_FORMATION_STAGE_LABELS,
  PROJECT_LEGAL_ENTITY_TYPES,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import { getFormationStageDisplayLabel } from '@lfx-one/shared/utils';
import type {
  FormationLeadContact,
  FormationRecordEditDrawerData,
  FormationRecordValues,
  FormationSourceOption,
  FormationSourcePickerOption,
  FormationSourcesPart,
  FormationWriteError,
  FormationWriteOutcome,
  Project,
  UpdateFormationRecordRequest,
  UpdateFormationSourcesRequest,
} from '@lfx-one/shared/interfaces';
import { FormationService } from '@services/formation.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { MessageService } from 'primeng/api';
import { catchError, defaultIfEmpty, finalize, forkJoin, map, Observable, of, Subscription } from 'rxjs';

import { FormationLeadFieldComponent } from '../formation-lead-field/formation-lead-field.component';

/**
 * Edit panel for a project's formation details (#5134): stage, Formation Lead (#7827) and legal entity, opened from the Formation sidebar card through `UiDrawerService`
 * (`docs/architecture/frontend/drawer-pattern.md`: new drawers use the uikit drawer so focus entry/return, the dialog name and
 * Escape are handled). For the formation team it also sets the Formation Lead and the project's formation committee and
 * formation mailing list (#7190). Those values live in project settings, a different upstream resource from the record, so they are loaded and written separately:
 * the record and the settings values are sent together and each reports its own outcome. The record is read once when the drawer opens;
 * only the fields the user actually changed are sent (the BFF merges them onto the stored record). Both writes are owned by the card
 * (`data.save` and `data.saveSources`) so they complete even if this drawer is dismissed mid-request; the drawer only reports the
 * outcomes. Moving to Active, Archived or Formation - Disengaged asks for a confirmation first —
 * warn, never block — since those complete or freeze the checklist. Closes with `true` after a save.
 */
@Component({
  selector: 'lfx-formation-record-edit-drawer',
  imports: [UiDrawerComponent, UiButtonComponent, UiInputComponent, UiSelectComponent, UiOptionComponent, FormationLeadFieldComponent],
  templateUrl: './formation-record-edit-drawer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormationRecordEditDrawerComponent {
  private readonly data = inject<FormationRecordEditDrawerData>(DIALOG_DATA);
  private readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly projectService = inject(ProjectService);
  private readonly formationService = inject(FormationService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** Both writes are refused while impersonating (#7864), so Save is off and nothing is sent. */
  protected readonly impersonating = inject(UserService).impersonating;

  protected readonly stage = signal<string | null>(null);
  protected readonly legalEntityType = signal<string | null>(null);
  protected readonly legalEntityName = signal('');
  protected readonly formationDate = signal('');
  protected readonly dissolutionDate = signal('');
  protected readonly documentUrl = signal('');

  /** The picked formation committee / mailing list; '' selects "Not set", which is how a marker is cleared. */
  protected readonly formationCommitteeUid = signal('');
  protected readonly formationMailingListUid = signal('');
  protected readonly committeeOptions = signal<FormationSourceOption[]>([]);
  protected readonly mailingListOptions = signal<FormationSourceOption[]>([]);
  protected readonly sourcesLoading = signal(true);
  protected readonly sourcesLoadFailed = signal(false);
  private sourcesLoadSubscription: Subscription | null = null;
  /** A write failed but the inline outcome was not shown yet (the other write is still pending). */
  private unshownFailure = false;
  protected readonly sourcesLoadFailedMessage = FORMATION_SOURCES_ERROR_MESSAGES.loadFailed;
  private readonly sourcesBaseline = signal<UpdateFormationSourcesRequest>({});

  /** The Formation Lead as edited, and as stored. It is read and written with the markers, in one settings write. */
  protected readonly formationLead = signal<FormationLeadContact | null>(null);
  protected readonly leadError = signal<string | null>(null);
  private readonly leadBaseline = signal<FormationLeadContact | null>(null);
  private readonly leadField = viewChild(FormationLeadFieldComponent);

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  /** The stage the confirmation was shown for; it only counts while that stage is still the pick. */
  private readonly confirmingStage = signal<string | null>(null);
  protected readonly confirming = computed(() => this.confirmingStage() !== null && this.confirmingStage() === this.stage());
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly conflict = signal(false);
  protected readonly dissolutionDateError = signal<string | null>(null);

  protected readonly legalEntityTypeOptions = PROJECT_LEGAL_ENTITY_TYPES;

  private readonly baseline = signal<FormationRecordValues | null>(null);

  protected readonly stageOptions = computed(() => {
    const current = this.baseline()?.stage ?? '';
    const options = FORMATION_RECORD_SELECTABLE_STAGES.map((value) => ({ value: value as string, label: value as string, disabled: false }));
    // A stored stage outside the selectable set (Prospect, a legacy Confidential) stays visible so the form never
    // misreports the record, but cannot be re-picked once changed away from. A stored Prospect reads "Draft" (#5619); its value is unchanged.
    return current && !options.some((option) => option.value === current)
      ? [{ value: current, label: getFormationStageDisplayLabel(current), disabled: true }, ...options]
      : options;
  });
  protected readonly showDissolutionDate = computed(() => this.stage() === ProjectStage.Archived);
  protected readonly confirmationMessage = computed(() => this.buildConfirmationMessage(this.stage() ?? ''));

  /** A stored marker that is not among the project's own records stays visible (and clearable) rather than reading as "Not set". */
  protected readonly committeePickerOptions = computed(() => this.withStoredOption(this.committeeOptions(), this.sourcesBaseline().formation_committee_uid));
  protected readonly mailingListPickerOptions = computed(() =>
    this.withStoredOption(this.mailingListOptions(), this.sourcesBaseline().formation_mailing_list_uid)
  );

  public constructor() {
    this.loadRecord();
    this.loadSources();
  }

  protected onReload(): void {
    this.errorMessage.set(null);
    this.conflict.set(false);
    this.loadRecord();
    this.loadSources();
  }

  protected onReloadSources(): void {
    this.loadSources();
  }

  protected onCancel(): void {
    this.dialogRef.close(false);
  }

  protected onBack(): void {
    this.confirmingStage.set(null);
  }

  protected onSave(): void {
    if (this.saving() || this.loading() || this.impersonating()) return;
    this.errorMessage.set(null);
    this.dissolutionDateError.set(null);
    this.leadError.set(null);

    // Text typed in the lead search but never picked would otherwise be dropped without a word.
    if (this.leadField()?.consumeDiscardedText()) {
      this.leadError.set(FORMATION_SOURCES_ERROR_MESSAGES.unselectedLead);
      return;
    }

    const changes = this.collectChanges();
    const sourceChanges = this.collectSourceChanges();
    const hasRecordChanges = Object.keys(changes).length > 0;
    if (!hasRecordChanges && Object.keys(sourceChanges).length === 0) {
      this.messageService.add({ severity: 'info', summary: 'Nothing to save', detail: 'No changes were made.' });
      return;
    }

    const lead = sourceChanges.formation_lead;
    if (lead && 'email' in lead && (!lead.name || !FORMATION_LEAD_EMAIL_REGEX.test(lead.email))) {
      this.leadError.set(FORMATION_SOURCES_ERROR_MESSAGES.invalidLead);
      return;
    }

    // The record rules below apply only when a record field changed; a markers-only save must not be blocked by them.
    if (hasRecordChanges && this.recordChecksStopSave(changes)) {
      return;
    }

    this.submit(changes, sourceChanges);
  }

  /** Runs the record checks and surfaces the first failure inline (or asks for the stage confirmation). Returns true when the save must stop. */
  private recordChecksStopSave(changes: UpdateFormationRecordRequest): boolean {
    // Validated on the effective values the user sees — a stored date satisfies Archived without being resent.
    if (this.normalize(this.stage()) === ProjectStage.Archived && !this.normalize(this.dissolutionDate())) {
      this.dissolutionDateError.set(FORMATION_RECORD_ERROR_MESSAGES.archivedNeedsDissolutionDate);
      return true;
    }
    const invalidDate = (['formation_date', 'entity_dissolution_date'] as const).some(
      (key) => !!changes[key] && !FORMATION_RECORD_DATE_PATTERN.test(changes[key] as string)
    );
    if (invalidDate) {
      this.errorMessage.set(FORMATION_RECORD_ERROR_MESSAGES.invalidValue);
      return true;
    }

    if (changes.stage && FORMATION_RECORD_CONFIRM_STAGES.includes(changes.stage as ProjectStage) && !this.confirming()) {
      this.confirmingStage.set(changes.stage);
      return true;
    }

    return false;
  }

  /**
   * Sends the record and the markers together, each only when it changed. They are different upstream resources, so neither depends on
   * the other and both writes are in flight before either answers (the card owns both, so dismissing the drawer cannot drop one). Each
   * reports its own outcome: when only one fails, the one that saved is kept as the new baseline and the message says which is which.
   */
  private submit(changes: UpdateFormationRecordRequest, sourceChanges: UpdateFormationSourcesRequest): void {
    this.saving.set(true);
    const sent = this.currentSourceValues();
    const sentLead = this.currentLead();
    const part = this.sourcesPart(sourceChanges);
    const sentRecord = this.currentValues();
    // UI-only subscription: tearing the drawer down stops listening, not the writes (the card owns those).
    forkJoin([
      this.settle(Object.keys(changes).length > 0 ? this.data.save(changes) : null),
      this.settle(Object.keys(sourceChanges).length > 0 ? this.data.saveSources(sourceChanges) : null),
    ])
      .pipe(
        finalize(() => {
          this.saving.set(false);
          // The drawer went away while one write was still pending after another had already failed: nobody saw that failure inline.
          if (this.unshownFailure) {
            this.unshownFailure = false;
            this.messageService.add({ severity: 'error', summary: 'Not saved', detail: FORMATION_RECORD_ERROR_MESSAGES.generic });
          }
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(([record, sources]) => {
        this.unshownFailure = false;
        const failures = [record, sources].filter((outcome): outcome is FormationWriteOutcome => !!outcome && !outcome.ok);
        if (failures.length === 0) {
          this.dialogRef.close(true);
          return;
        }
        this.confirmingStage.set(null);
        if (record?.ok) this.baseline.set(sentRecord);
        if (sources?.ok) {
          this.sourcesBaseline.set(sent);
          this.leadBaseline.set(sentLead);
        }
        // A conflict on either write wins, so "Reload latest" is offered even when the other write failed for another reason.
        const conflictError = failures.map((outcome) => outcome.error).find((error) => error?.status === 409);
        const error: FormationWriteError = conflictError ?? failures[0].error ?? { status: 0 };
        this.conflict.set(!!conflictError);
        if (record?.ok && sources && !sources.ok) {
          this.errorMessage.set(`${FORMATION_SOURCES_ERROR_MESSAGES.savedRecordOnly[part]} ${this.messageForError(error, part)}`);
        } else if (sources?.ok && record && !record.ok) {
          this.errorMessage.set(`${FORMATION_SOURCES_ERROR_MESSAGES.savedSourcesOnly[part]} ${this.messageForError(error)}`);
        } else {
          this.errorMessage.set(this.messageForError(error, !record && sources ? part : null));
        }
      });
  }

  /** Turns one write into a value that never errors, so both writes can be waited on together and told apart. */
  private settle(write$: Observable<void> | null): Observable<FormationWriteOutcome | null> {
    if (!write$) {
      return of(null);
    }
    const ok: FormationWriteOutcome = { ok: true };
    return write$.pipe(
      map(() => ok),
      catchError((error: HttpErrorResponse) => {
        this.unshownFailure = true;
        return of<FormationWriteOutcome>({ ok: false, error });
      }),
      defaultIfEmpty(null)
    );
  }

  /** Reads the project's markers and the committees and mailing lists to pick from. A failed read shows a retry and never blocks the record fields. */
  private loadSources(): void {
    // A newer read replaces an older one still in flight, so a late response or failure cannot overwrite the newer result.
    this.sourcesLoadSubscription?.unsubscribe();
    this.sourcesLoading.set(true);
    this.sourcesLoadFailed.set(false);
    this.sourcesLoadSubscription = this.formationService
      .getFormationSources(this.data.projectUid)
      .pipe(
        finalize(() => this.sourcesLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (response) => {
          const stored: UpdateFormationSourcesRequest = {
            formation_committee_uid: response.formation_committee_uid ?? '',
            formation_mailing_list_uid: response.formation_mailing_list_uid ?? '',
          };
          this.committeeOptions.set(response.committees);
          this.mailingListOptions.set(response.mailing_lists);
          this.sourcesBaseline.set(stored);
          this.formationCommitteeUid.set(stored.formation_committee_uid ?? '');
          this.formationMailingListUid.set(stored.formation_mailing_list_uid ?? '');
          this.leadBaseline.set(response.formation_lead);
          this.formationLead.set(response.formation_lead);
        },
        error: () => this.sourcesLoadFailed.set(true),
      });
  }

  /** Only the markers and lead that differ from what was loaded; `''` and `{}` clear. Nothing is sent while the settings failed to load. */
  private collectSourceChanges(): UpdateFormationSourcesRequest {
    if (this.sourcesLoading() || this.sourcesLoadFailed()) {
      return {};
    }
    const baseline = this.sourcesBaseline();
    const current = this.currentSourceValues();
    const changes: UpdateFormationSourcesRequest = {};
    if (current.formation_committee_uid !== (baseline.formation_committee_uid ?? '')) {
      changes.formation_committee_uid = current.formation_committee_uid;
    }
    if (current.formation_mailing_list_uid !== (baseline.formation_mailing_list_uid ?? '')) {
      changes.formation_mailing_list_uid = current.formation_mailing_list_uid;
    }
    const lead = this.currentLead();
    const storedLead = this.leadBaseline();
    if (lead?.name !== storedLead?.name?.trim() || lead?.email !== storedLead?.email?.trim()) {
      changes.formation_lead = lead ?? {};
    }
    return changes;
  }

  /** The edited lead as it would be sent: trimmed name and email, or `null` for none. */
  private currentLead(): FormationLeadContact | null {
    const lead = this.formationLead();
    return lead ? { name: this.normalize(lead.name), email: this.normalize(lead.email) } : null;
  }

  private sourcesPart(changes: UpdateFormationSourcesRequest): FormationSourcesPart {
    if (!('formation_lead' in changes)) return 'markers';
    return Object.keys(changes).length > 1 ? 'both' : 'lead';
  }

  private currentSourceValues(): UpdateFormationSourcesRequest {
    return {
      formation_committee_uid: this.normalize(this.formationCommitteeUid()),
      formation_mailing_list_uid: this.normalize(this.formationMailingListUid()),
    };
  }

  private withStoredOption(options: FormationSourceOption[], storedUid: string | undefined): FormationSourcePickerOption[] {
    const mapped = options.map((option) => ({ value: option.uid, label: option.name, disabled: false }));
    if (storedUid && !options.some((option) => option.uid === storedUid)) {
      return [{ value: storedUid, label: 'Not on this project', disabled: true }, ...mapped];
    }
    return mapped;
  }

  /** Reads the stored record once for this open; a failed read shows a retry instead of a stale form. */
  private loadRecord(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.confirmingStage.set(null);
    this.projectService
      .getProjectRecord(this.data.projectUid)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (project) => this.applyRecord(project),
        error: () => this.loadFailed.set(true),
      });
  }

  /** Only fields whose normalized value differs from the normalized stored value; `''` means clear. */
  private collectChanges(): UpdateFormationRecordRequest {
    const baseline = this.baseline();
    const current = this.currentValues();
    const changes: Record<string, string> = {};
    for (const key of FORMATION_RECORD_EDITABLE_KEYS) {
      if (current[key] !== (baseline?.[key] ?? '')) {
        changes[key] = current[key];
      }
    }
    return changes as UpdateFormationRecordRequest;
  }

  private currentValues(): FormationRecordValues {
    return {
      stage: this.normalize(this.stage()),
      legal_entity_type: this.normalize(this.legalEntityType()),
      legal_entity_name: this.normalize(this.legalEntityName()),
      formation_date: this.normalize(this.formationDate()),
      entity_dissolution_date: this.normalize(this.dissolutionDate()),
      entity_formation_document_url: this.normalize(this.documentUrl()),
    };
  }

  private applyRecord(project: Project): void {
    const stored: FormationRecordValues = {
      stage: this.normalize(project.stage),
      legal_entity_type: this.normalize(project.legal_entity_type),
      legal_entity_name: this.normalize(project.legal_entity_name),
      formation_date: this.normalize(project.formation_date),
      entity_dissolution_date: this.normalize(project.entity_dissolution_date),
      entity_formation_document_url: this.normalize(project.entity_formation_document_url),
    };
    this.baseline.set(stored);
    this.stage.set(stored.stage);
    // '' selects the "Not set" option, which is how the type is cleared (None is a real stored value).
    this.legalEntityType.set(stored.legal_entity_type);
    this.legalEntityName.set(stored.legal_entity_name);
    this.formationDate.set(stored.formation_date);
    this.dissolutionDate.set(stored.entity_dissolution_date);
    this.documentUrl.set(stored.entity_formation_document_url);
  }

  private normalize(value: string | null | undefined): string {
    return (value ?? '').trim();
  }

  private messageForError(error: FormationWriteError, part: FormationSourcesPart | null = null): string {
    const code = (error.error as { code?: string } | null)?.code;
    if (error.status === 403 && part && code === FORMATION_TEAM_REQUIRED_CODE) {
      return FORMATION_SOURCES_ERROR_MESSAGES.notFormationTeam[part];
    }
    if (error.status === 403 && code === IMPERSONATION_READ_ONLY_ERROR_CODE) {
      return FORMATION_SOURCES_ERROR_MESSAGES.impersonating;
    }
    if (error.status === 403) {
      return code === FORMATION_TEAM_REQUIRED_CODE ? FORMATION_RECORD_ERROR_MESSAGES.notFormationTeam : FORMATION_RECORD_ERROR_MESSAGES.notWriter;
    }
    if (error.status === 400 && (error.error as { code?: string } | null)?.code === INVALID_FORMATION_SOURCE_CODE) {
      return FORMATION_SOURCES_ERROR_MESSAGES.invalidSource;
    }
    if (error.status === 400) {
      // Only the Archived rule (e.g. another writer cleared the stored date) has its own code; a malformed date on the same field stays generic.
      const errors = (error.error as { errors?: { code?: string }[] } | null)?.errors;
      return errors?.some((entry) => entry.code === FORMATION_RECORD_DISSOLUTION_DATE_REQUIRED_CODE)
        ? FORMATION_RECORD_ERROR_MESSAGES.archivedNeedsDissolutionDate
        : FORMATION_RECORD_ERROR_MESSAGES.invalidValue;
    }
    if (error.status === 404) return FORMATION_RECORD_ERROR_MESSAGES.notFound;
    if (error.status === 409) return FORMATION_RECORD_ERROR_MESSAGES.conflict;
    return FORMATION_RECORD_ERROR_MESSAGES.generic;
  }

  private buildConfirmationMessage(stage: string): string {
    const label = PROJECT_FORMATION_STAGE_LABELS[stage as ProjectStage] ?? stage;
    return stage === ProjectStage.Active
      ? 'Moving this project to Active completes its formation.'
      : `Moving this project to ${label} changes its formation stage.`;
  }
}
