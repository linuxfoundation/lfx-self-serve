// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PEOPLE_SEARCH_LF_ACCOUNT_LABEL } from '@lfx-one/shared/constants';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';

/**
 * The one LF Account marker every people picker shows on a result linked to an LF account (#7612): the uikit accent pill
 * with a shield icon. Pickers set their own `data-testid` on this element; the unlinked note stays each picker's own gray text.
 */
@Component({
  selector: 'lfx-lf-account-badge',
  imports: [UiBadgeComponent],
  templateUrl: './lf-account-badge.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
})
export class LfAccountBadgeComponent {
  protected readonly label = PEOPLE_SEARCH_LF_ACCOUNT_LABEL;
}
