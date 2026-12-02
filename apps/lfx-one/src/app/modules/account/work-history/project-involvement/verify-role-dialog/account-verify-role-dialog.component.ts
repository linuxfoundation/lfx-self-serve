// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { MaintainerConfirmationResult } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';

/**
 * Asks whether the user maintains a project whose maintainer role was detected automatically (#6073). Closes with `maintainer` or
 * `contributor`, or nothing when dismissed.
 */
@Component({
  selector: 'lfx-account-verify-role-dialog',
  imports: [UiModalComponent, UiButtonComponent],
  templateUrl: './account-verify-role-dialog.component.html',
})
export class AccountVerifyRoleDialogComponent {
  protected readonly dialogRef = inject<DialogRef<MaintainerConfirmationResult>>(DialogRef);
  protected readonly projectName = inject<string>(DIALOG_DATA);
  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;
}
