// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, model } from '@angular/core';
import { REDDIT_EVENT_TRACKER_TYPE_LABELS, REDDIT_EVENT_TRACKER_TYPES, REDDIT_MAX_EVENT_TRACKERS } from '@lfx-one/shared/constants';
import type { RedditEventTracker } from '@lfx-one/shared/interfaces';
import { redditEventTrackerUrlRefusal } from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';

/**
 * Reddit third-party trackers on the Implement tab (D14): up to 10 rows, each a CLICK or VIEW type and an https URL, sent
 * as `redditConfig.eventTrackers` on every ad. The parent shows this only on an explicit yes
 * (`redditEventTrackersEnabled`), owns the list, keeps it in the draft and holds Create on the list's refusal; each row
 * shows its own URL's refusal (`redditEventTrackerUrlRefusal`). Reddit checks each URL's domain when the campaign is
 * created. The URLs are masked in Session Replay, since they can carry a measurement provider's account parameters.
 */
@Component({
  selector: 'lfx-reddit-event-trackers',
  imports: [UiButtonComponent, UiInputComponent, UiOptionComponent, UiSelectComponent],
  templateUrl: './reddit-event-trackers.component.html',
})
export class RedditEventTrackersComponent {
  public readonly trackers = model.required<RedditEventTracker[]>();

  protected readonly types = REDDIT_EVENT_TRACKER_TYPES;
  protected readonly typeLabels = REDDIT_EVENT_TRACKER_TYPE_LABELS;
  protected readonly maxTrackers = REDDIT_MAX_EVENT_TRACKERS;
  /** Each row with its URL's refusal, or `''` (the `[error]` input's "no error"). */
  protected readonly rows = computed(() => this.trackers().map((tracker) => ({ ...tracker, error: redditEventTrackerUrlRefusal(tracker.url) ?? '' })));

  protected add(): void {
    this.trackers.update((held) => (held.length >= REDDIT_MAX_EVENT_TRACKERS ? held : [...held, { type: 'CLICK', url: '' }]));
  }

  protected remove(index: number): void {
    this.trackers.update((held) => held.filter((_, i) => i !== index));
  }

  /** The select offers only `REDDIT_EVENT_TRACKER_TYPES`, so anything else (a cleared value) is ignored. */
  protected onTypeChange(index: number, value: string | null): void {
    const type = REDDIT_EVENT_TRACKER_TYPES.find((known) => known === value);
    if (type === undefined) return;
    this.trackers.update((held) => held.map((tracker, i) => (i === index ? { ...tracker, type } : tracker)));
  }

  protected onUrlChange(index: number, url: string): void {
    this.trackers.update((held) => held.map((tracker, i) => (i === index ? { ...tracker, url } : tracker)));
  }
}
