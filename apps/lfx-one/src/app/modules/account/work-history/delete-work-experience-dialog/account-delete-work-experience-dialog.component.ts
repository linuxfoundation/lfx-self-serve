// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';

/** Confirms deleting a work experience on Account & Settings › Work history & Affiliations (#6073). Closes with `true` to delete it. */
@Component({
  selector: 'lfx-account-delete-work-experience-dialog',
  imports: [UiModalComponent, UiButtonComponent],
  templateUrl: './account-delete-work-experience-dialog.component.html',
})
export class AccountDeleteWorkExperienceDialogComponent {
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
  protected readonly entry = inject<WorkExperienceEntry>(DIALOG_DATA);
  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;
  /** The job title and dates, for the title of the line that may be cut short. */
  protected readonly detailLine = [this.entry.jobTitle, `${this.entry.startDate} – ${this.entry.endDate || 'Present'}`].filter(Boolean).join(' · ');
}
