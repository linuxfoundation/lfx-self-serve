// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_CLA_EDIT_COPY, PROJECT_CLA_WIZARD_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupEditDialogData, ProjectClaGroupUpdate } from '@lfx-one/shared/interfaces';
import { claGroupDescriptionError, claGroupNameError } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { startWith } from 'rxjs';

/**
 * PCC's Edit CLA Group: the name and the description, with the wizard's rules. The CLA types cannot change.
 * Closes with the new values on Save and `null` otherwise. The page owns the request.
 */
@Component({
  selector: 'lfx-project-cla-group-edit-dialog',
  imports: [ButtonComponent, InputTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-edit-dialog.component.html',
})
export class ProjectClaGroupEditDialogComponent {
  public static readonly headingId = 'project-cla-group-edit-dialog-heading';

  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly original = inject<DynamicDialogConfig<ProjectClaGroupEditDialogData>>(DynamicDialogConfig).data ?? { name: '', description: '' };

  protected readonly copy = PROJECT_CLA_EDIT_COPY;
  protected readonly headingId = ProjectClaGroupEditDialogComponent.headingId;

  protected readonly form = new FormGroup({
    name: new FormControl(this.original.name, { nonNullable: true }),
    description: new FormControl(this.original.description, { nonNullable: true }),
  });
  private readonly values = toSignal(this.form.valueChanges.pipe(startWith(this.form.getRawValue())), { initialValue: this.form.getRawValue() });

  protected readonly nameMessage = computed((): string | null => {
    const error = claGroupNameError(this.values().name ?? '');
    return error ? PROJECT_CLA_WIZARD_COPY.nameErrors[error] : null;
  });

  protected readonly descriptionMessage = computed((): string | null => {
    const description = (this.values().description ?? '').trim();
    // EasyCLA has no way to clear a description, so an emptied one would silently stay.
    if (description === '' && this.original.description.trim() !== '') return this.copy.descriptionCannotBeRemoved;
    const error = claGroupDescriptionError(description);
    return error ? PROJECT_CLA_WIZARD_COPY.descriptionErrors[error] : null;
  });

  protected readonly update = computed((): ProjectClaGroupUpdate | null => {
    if (this.nameMessage() !== null || this.descriptionMessage() !== null) return null;
    const name = (this.values().name ?? '').trim();
    const description = (this.values().description ?? '').trim();
    const unchanged = name === this.original.name.trim() && description === this.original.description.trim();
    return unchanged ? null : { name, description };
  });

  protected onSave(): void {
    const update = this.update();
    if (update) this.dialogRef.close(update);
  }

  protected onClose(): void {
    this.dialogRef.close(null);
  }
}
