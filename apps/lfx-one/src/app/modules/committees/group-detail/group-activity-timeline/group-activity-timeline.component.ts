// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';
import { ActivityFeedItem, GroupActivityRow } from '@lfx-one/shared/interfaces';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

/** Activity rows drawn as a timeline: icon circles joined by a vertical line. */
@Component({
  selector: 'lfx-group-activity-timeline',
  imports: [UiTooltipDirective],
  templateUrl: './group-activity-timeline.component.html',
})
export class GroupActivityTimelineComponent {
  public readonly rows = input.required<GroupActivityRow[]>();
  public readonly itemSelected = output<ActivityFeedItem>();
}
