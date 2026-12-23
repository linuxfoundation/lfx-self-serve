// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { RadioButtonComponent } from '@components/radio-button/radio-button.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX,
  MENTORSHIP_ADMIN_END_MENTORSHIP_CAN_APPLY_AGAIN,
  MENTORSHIP_ADMIN_END_MENTORSHIP_CANNOT_APPLY_AGAIN,
  MENTORSHIP_ADMIN_END_MENTORSHIP_EMAILS_MENTEE,
  MENTORSHIP_ADMIN_END_MENTORSHIP_NO_EMAIL,
  MENTORSHIP_ADMIN_END_MENTORSHIP_NOTE_HINT,
  MENTORSHIP_ADMIN_END_MENTORSHIP_NOTE_LABEL,
  MENTORSHIP_ADMIN_END_MENTORSHIP_REASON_LABEL,
  MENTORSHIP_ADMIN_END_MENTORSHIP_REASON_REQUIRED_MESSAGE,
  MENTORSHIP_ADMIN_END_MENTORSHIP_REASONS,
  MENTORSHIP_MENTEE_STATUS_LABELS,
} from '@lfx-one/shared/constants';
import { MentorshipEndMentorshipDecision, MentorshipEndMentorshipDialogData, MentorshipEndMentorshipStatus } from '@lfx-one/shared/interfaces';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';

/**
 * End without graduating dialog of the Current Mentees tab. The admin answers why an accepted mentee did not graduate,
 * which sets the status, and may add a note. The dialog closes with the status and the note to send, the reason followed
 * by the additional note when given, which upstream appends to the application's private note; or with nothing when
 * dismissed.
 */
@Component({
  selector: 'lfx-mentorship-end-mentorship-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, RadioButtonComponent, TextareaComponent],
  templateUrl: './end-mentorship-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EndMentorshipDialogComponent {
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly dialogConfig = inject<DynamicDialogConfig<MentorshipEndMentorshipDialogData>>(DynamicDialogConfig);

  protected readonly data: MentorshipEndMentorshipDialogData = this.dialogConfig.data ?? { personName: '' };
  protected readonly reasonLabel = MENTORSHIP_ADMIN_END_MENTORSHIP_REASON_LABEL;
  protected readonly reasonRequiredMessage = MENTORSHIP_ADMIN_END_MENTORSHIP_REASON_REQUIRED_MESSAGE;
  protected readonly noteLabel = MENTORSHIP_ADMIN_END_MENTORSHIP_NOTE_LABEL;
  protected readonly noteHint = MENTORSHIP_ADMIN_END_MENTORSHIP_NOTE_HINT;
  protected readonly noteMax = MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX;
  protected readonly reasons = MENTORSHIP_ADMIN_END_MENTORSHIP_REASONS.map((option) => ({
    ...option,
    statusLabel: MENTORSHIP_MENTEE_STATUS_LABELS[option.status],
    applyAgainLabel: option.canApplyAgain ? MENTORSHIP_ADMIN_END_MENTORSHIP_CAN_APPLY_AGAIN : MENTORSHIP_ADMIN_END_MENTORSHIP_CANNOT_APPLY_AGAIN,
    emailLabel: option.emailsMentee ? MENTORSHIP_ADMIN_END_MENTORSHIP_EMAILS_MENTEE : MENTORSHIP_ADMIN_END_MENTORSHIP_NO_EMAIL,
  }));

  protected readonly form = new FormGroup({
    status: new FormControl<MentorshipEndMentorshipStatus | null>(null, { validators: [Validators.required] }),
    note: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX)] }),
  });

  private readonly formSnapshot = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly noteLength = computed(() => String(this.formSnapshot().note ?? '').length);

  protected onConfirm(): void {
    const status = this.form.controls.status.value;
    if (this.form.invalid || !status) {
      this.form.markAllAsTouched();
      return;
    }
    const reason = MENTORSHIP_ADMIN_END_MENTORSHIP_REASONS.find((option) => option.status === status)?.reason ?? '';
    const additionalNote = this.form.controls.note.value.trim();
    const decision: MentorshipEndMentorshipDecision = { status, note: additionalNote ? `${reason} ${additionalNote}` : reason };
    this.dialogRef.close(decision);
  }

  protected onCancel(): void {
    this.dialogRef.close();
  }
}
