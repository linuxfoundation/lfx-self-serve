// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_CLA_EDIT_COPY, PROJECT_CLA_TEMPLATE_COPY, PROJECT_CLA_WIZARD_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupTemplateUpdate, ProjectClaTemplateEditDialogData } from '@lfx-one/shared/interfaces';
import { isValidEmail } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

/**
 * PCC's Edit Template: the template stays and only the contact e-mail is asked for. EasyCLA does not hand the
 * current one back, so the field starts empty. Closes with the e-mail on Update Template and `null` otherwise.
 */
@Component({
  selector: 'lfx-project-cla-template-edit-dialog',
  imports: [ButtonComponent, InputTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-template-edit-dialog.component.html',
})
export class ProjectClaTemplateEditDialogComponent {
  public static readonly headingId = 'project-cla-template-edit-dialog-heading';

  private readonly dialogRef = inject(DynamicDialogRef);
  protected readonly data = inject<DynamicDialogConfig<ProjectClaTemplateEditDialogData>>(DynamicDialogConfig).data ?? { templateName: '', projectName: '' };

  protected readonly copy = PROJECT_CLA_EDIT_COPY;
  protected readonly templateLabel = PROJECT_CLA_TEMPLATE_COPY.templateLabel;
  protected readonly emailInvalid = PROJECT_CLA_WIZARD_COPY.emailInvalid;
  protected readonly headingId = ProjectClaTemplateEditDialogComponent.headingId;

  protected readonly form = new FormGroup({ contactEmail: new FormControl('', { nonNullable: true }) });
  private readonly email = toSignal(this.form.controls.contactEmail.valueChanges, { initialValue: '' });

  protected readonly update = computed((): ProjectClaGroupTemplateUpdate | null => {
    const contactEmail = this.email().trim();
    return isValidEmail(contactEmail) ? { contactEmail } : null;
  });
  protected readonly showInvalid = computed((): boolean => this.email().trim() !== '' && this.update() === null);

  protected onSave(): void {
    const update = this.update();
    if (update) this.dialogRef.close(update);
  }

  protected onCancel(): void {
    this.dialogRef.close(null);
  }
}
