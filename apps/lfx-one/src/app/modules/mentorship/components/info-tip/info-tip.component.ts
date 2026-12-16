// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';

/**
 * An info icon that explains the control beside it. It is a real button, so keyboard users reach it: the tooltip opens on
 * hover and on focus, the button is named by `ariaLabel`, and a visually hidden copy of the text is its accessible
 * description, so a screen reader reads the whole explanation.
 */
@Component({
  selector: 'lfx-mentorship-info-tip',
  imports: [TooltipModule],
  templateUrl: './info-tip.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InfoTipComponent {
  /** The explanation, shown in the tooltip and read as the button's description. */
  public readonly text = input.required<string>();
  /** The button's accessible name, e.g. "About Accept mentor requests". */
  public readonly ariaLabel = input.required<string>();
  /** Id of the hidden copy of the text; unique on the page. */
  public readonly descriptionId = input.required<string>();
  public readonly testId = input('mentorship-info-tip');
}
