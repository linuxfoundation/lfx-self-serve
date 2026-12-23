// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';

/** Asks before the Create Group composer closes with unsaved work; closes with `true` to discard. */
@Component({
  selector: 'lfx-group-composer-discard-dialog',
  imports: [UiModalComponent, UiButtonComponent],
  templateUrl: './group-composer-discard-dialog.component.html',
})
export class GroupComposerDiscardDialogComponent {
  protected readonly dialogRef = inject<DialogRef<boolean>>(DialogRef);
}
