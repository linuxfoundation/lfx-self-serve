// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CdkScrollable } from '@angular/cdk/scrolling';
import { Component, computed, Signal } from '@angular/core';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';

import { AffiliationTimelineDialogComponent } from '../../../../profile/components/affiliation-timeline-dialog/affiliation-timeline-dialog.component';

/**
 * Edits one project's affiliations on Account & Settings › Work history & Affiliations (#6073): a card per company from the work
 * history with a switch and its affiliation periods. It keeps the hub dialog's periods, year limits, validation, overlap check and
 * independent-period trimming by extending it; the description, warning, footer note and buttons stay put while the companies scroll.
 */
@Component({
  selector: 'lfx-account-affiliation-dialog',
  imports: [CdkScrollable, UiButtonComponent, UiCheckboxComponent, UiModalComponent, UiNoteComponent, UiOptionComponent, UiSelectComponent, UiToggleComponent],
  templateUrl: './account-affiliation-dialog.component.html',
})
export class AccountAffiliationDialogComponent extends AffiliationTimelineDialogComponent {
  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;
  protected readonly saveDisabled: Signal<boolean> = computed(
    () => this.hasNoWorkExperience() || this.hasOverlap() || this.hasValidationErrors() || this.hasIncompletePeriods()
  );
  /** Companies whose periods are all complete, so another can be added. */
  protected readonly completeOrgs: Signal<Set<string>> = computed(
    () =>
      new Set(
        this.organizations()
          .filter((org) => this.areAllPeriodsComplete(org.organization))
          .map((org) => org.organization)
      )
  );

  /** Saves only when nothing is wrong, whatever reached the button. */
  public override save(): void {
    if (this.saveDisabled()) return;
    super.save();
  }
}
