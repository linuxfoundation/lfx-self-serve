// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FORMATION_CONTRIBUTION_AGREEMENT_NEEDED_VALUES,
  FORMATION_DATA_LICENSES,
  FORMATION_DEFINITION_ERROR_MESSAGES,
  FORMATION_DEFINITION_URL_MAX_LENGTH,
  FORMATION_DOCUMENTATION_LICENSES,
  FORMATION_SOFTWARE_LICENSES,
  FORMATION_SPECIFICATION_LICENSES,
} from '@lfx-one/shared/constants';
import type { FormationDefinition, FormationDefinitionEditDrawerData, FormationDefinitionFields } from '@lfx-one/shared/interfaces';
import { ProjectService } from '@services/project.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { MessageService } from 'primeng/api';
import { finalize } from 'rxjs';

/**
 * Edit panel for a project's licensing and governance fields, opened from the Formation card. The fields are read with a
 * version when the drawer opens and written back together under it, because the write replaces the whole definition: a
 * field left empty is cleared. The card owns the write (`data.save`), so it completes even if this drawer is dismissed
 * mid-request. Closes with `true` after a save.
 */
@Component({
  selector: 'lfx-formation-definition-edit-drawer',
  imports: [UiDrawerComponent, UiButtonComponent, UiCheckboxComponent, UiInputComponent, UiSelectComponent, UiOptionComponent],
  templateUrl: './formation-definition-edit-drawer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormationDefinitionEditDrawerComponent {
  private readonly data = inject<FormationDefinitionEditDrawerData>(DIALOG_DATA);
  private readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  private readonly projectService = inject(ProjectService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  /** '' selects "Not set", which clears the field. */
  protected readonly softwareLicense = signal('');
  protected readonly specificationLicense = signal('');
  protected readonly documentationLicense = signal('');
  protected readonly dataLicense = signal('');
  protected readonly agreementNeeded = signal('');
  protected readonly agreementUrl = signal('');
  protected readonly governanceUrl = signal('');
  protected readonly hasRepositories = signal(true);

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly conflict = signal(false);
  protected readonly agreementUrlError = signal('');
  protected readonly governanceUrlError = signal('');

  protected readonly softwareLicenseOptions = FORMATION_SOFTWARE_LICENSES;
  protected readonly specificationLicenseOptions = FORMATION_SPECIFICATION_LICENSES;
  protected readonly documentationLicenseOptions = FORMATION_DOCUMENTATION_LICENSES;
  protected readonly dataLicenseOptions = FORMATION_DATA_LICENSES;
  protected readonly agreementNeededOptions = FORMATION_CONTRIBUTION_AGREEMENT_NEEDED_VALUES;

  private etag = '';
  private storedHasRepositories: boolean | undefined;
  /** The fields as loaded, serialized in the same shape as a save, to tell whether anything changed. */
  private baseline = '';

  public constructor() {
    this.load();
  }

  protected onReload(): void {
    this.errorMessage.set(null);
    this.conflict.set(false);
    this.load();
  }

  protected onCancel(): void {
    this.dialogRef.close(false);
  }

  protected onSave(): void {
    if (this.saving() || this.loading() || this.loadFailed()) return;
    this.errorMessage.set(null);

    const fields = this.collectFields();
    this.agreementUrlError.set(this.urlError(fields.contribution_agreement_url));
    this.governanceUrlError.set(this.urlError(fields.governance_document_url));
    if (this.agreementUrlError() || this.governanceUrlError()) return;

    if (JSON.stringify(fields) === this.baseline) {
      this.messageService.add({ severity: 'info', summary: 'Nothing to save', detail: 'No changes were made.' });
      return;
    }

    this.saving.set(true);
    // UI-only subscription: tearing the drawer down stops listening, not the write (the card owns it).
    this.data
      .save(fields, this.etag)
      .pipe(
        finalize(() => this.saving.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: (error: HttpErrorResponse) => this.showError(error),
      });
  }

  private load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.projectService
      .getFormationDefinition(this.data.projectUid)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ definition, etag }) => {
          // Without a version the fields cannot be saved safely.
          if (!etag) {
            this.loadFailed.set(true);
            return;
          }
          this.etag = etag;
          this.apply(definition);
        },
        error: () => this.loadFailed.set(true),
      });
  }

  private apply(definition: FormationDefinition): void {
    this.storedHasRepositories = definition.has_repositories;
    this.softwareLicense.set(definition.software_license ?? '');
    this.specificationLicense.set(definition.specification_license ?? '');
    this.documentationLicense.set(definition.documentation_license ?? '');
    this.dataLicense.set(definition.data_license ?? '');
    this.agreementNeeded.set(definition.contribution_agreement_needed ?? '');
    this.agreementUrl.set(definition.contribution_agreement_url ?? '');
    this.governanceUrl.set(definition.governance_document_url ?? '');
    this.hasRepositories.set(definition.has_repositories !== false);
    this.agreementUrlError.set('');
    this.governanceUrlError.set('');
    this.baseline = JSON.stringify(this.collectFields());
  }

  /** Every set field: the write replaces the whole definition, so an unchanged field must be sent again to be kept. */
  private collectFields(): FormationDefinitionFields {
    const values: Record<string, string> = {
      software_license: this.softwareLicense(),
      specification_license: this.specificationLicense(),
      documentation_license: this.documentationLicense(),
      data_license: this.dataLicense(),
      contribution_agreement_needed: this.agreementNeeded(),
      contribution_agreement_url: this.agreementUrl(),
      governance_document_url: this.governanceUrl(),
    };
    const fields: Record<string, string | boolean> = {};
    for (const [key, value] of Object.entries(values)) {
      const trimmed = value.trim();
      if (trimmed) fields[key] = trimmed;
    }
    // Unset already means "has repositories", so it is only sent once stored or switched off.
    if (this.storedHasRepositories !== undefined || !this.hasRepositories()) {
      fields['has_repositories'] = this.hasRepositories();
    }
    return fields as FormationDefinitionFields;
  }

  private urlError(value: string | undefined): string {
    if (!value) return '';
    const valid = value.length <= FORMATION_DEFINITION_URL_MAX_LENGTH && /^https?:\/\/\S+$/i.test(value);
    return valid ? '' : FORMATION_DEFINITION_ERROR_MESSAGES.invalidUrl;
  }

  private showError(error: HttpErrorResponse): void {
    // 412: changed since it was read. 428: the version did not arrive. A reload fixes both.
    const conflict = error.status === 412 || error.status === 428;
    this.conflict.set(conflict);
    this.errorMessage.set(conflict ? FORMATION_DEFINITION_ERROR_MESSAGES.conflict : this.messageForStatus(error.status));
  }

  private messageForStatus(status: number): string {
    if (status === 400) return FORMATION_DEFINITION_ERROR_MESSAGES.invalidValue;
    if (status === 403) return FORMATION_DEFINITION_ERROR_MESSAGES.notAllowed;
    if (status === 404) return FORMATION_DEFINITION_ERROR_MESSAGES.notFound;
    return FORMATION_DEFINITION_ERROR_MESSAGES.generic;
  }
}
