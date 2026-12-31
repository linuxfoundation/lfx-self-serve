// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { PROJECT_ICLA_INVALIDATE_DIALOG_COPY, PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH, PROJECT_ICLA_SIGNATURES_COPY } from '@lfx-one/shared/constants';
import type { ProjectIclaInvalidateDialogData, ProjectIclaInvalidateDialogResult } from '@lfx-one/shared/interfaces';
import { formatClaSignedOn, iclaInvalidationReasonFrom } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

/**
 * Closes with the reason on confirm and `null` on cancel or dismiss. The list owns the request,
 * so a dismissed dialog cannot leave a write half-done.
 */
@Component({
  selector: 'lfx-project-icla-invalidate-dialog',
  imports: [ButtonComponent, TextareaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-icla-invalidate-dialog.component.html',
})
export class ProjectIclaInvalidateDialogComponent {
  public static readonly headingId = 'project-icla-invalidate-dialog-heading';

  private readonly dialogRef = inject(DynamicDialogRef);
  protected readonly signature = inject<DynamicDialogConfig<ProjectIclaInvalidateDialogData>>(DynamicDialogConfig).data?.signature ?? null;

  protected readonly signedOnLabel = this.signature ? formatClaSignedOn(this.signature.signedOn) : '—';

  protected readonly copy = PROJECT_ICLA_INVALIDATE_DIALOG_COPY;
  protected readonly columns = PROJECT_ICLA_SIGNATURES_COPY;
  protected readonly headingId = ProjectIclaInvalidateDialogComponent.headingId;
  protected readonly maxLength = PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH;

  protected readonly form = new FormGroup({ reason: new FormControl('', { nonNullable: true }) });
  private readonly reasonText = toSignal(this.form.controls.reason.valueChanges, { initialValue: '' });
  protected readonly reason = computed((): string | null => iclaInvalidationReasonFrom(this.reasonText()));
  // UTF-16 units, as the field's maxlength counts; the shared validator counts code points, so it accepts anything the field does.
  protected readonly reasonLength = computed((): number => this.reasonText().length);
  protected readonly showTooShort = computed((): boolean => this.reasonText().trim() !== '' && this.reason() === null);

  protected onConfirm(): void {
    const reason = this.reason();
    if (!this.signature || reason === null) return;
    const result: ProjectIclaInvalidateDialogResult = { reason };
    this.dialogRef.close(result);
  }

  protected onCancel(): void {
    this.dialogRef.close(null);
  }
}
