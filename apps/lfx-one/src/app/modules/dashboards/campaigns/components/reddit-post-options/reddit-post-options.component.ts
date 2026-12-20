// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, model } from '@angular/core';
import { REDDIT_ATTRIBUTION_WINDOW_LABELS, REDDIT_ATTRIBUTION_WINDOWS } from '@lfx-one/shared/constants';
import type { RedditPostOptionsDraft, RedditPostOptionsOffered } from '@lfx-one/shared/interfaces';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';

/**
 * The Reddit post options on the Implement tab (#7477): comments on the authored post, the display URL and the
 * conversions attribution window, each shown only where `offered` says (`redditPostOptionsOffered`). Every control starts
 * on campaign-service's default, which the request leaves out. The parent owns the draft, sends it and holds Create; the
 * rules live in `campaign-reddit-post-options.utils.ts`.
 */
@Component({
  selector: 'lfx-reddit-post-options',
  imports: [UiInputComponent, UiOptionComponent, UiSelectComponent, UiToggleComponent],
  templateUrl: './reddit-post-options.component.html',
})
export class RedditPostOptionsComponent {
  public readonly offered = input<RedditPostOptionsOffered>({ allowComments: false, displayUrl: false, attributionWindow: false });
  /** Why the display URL holds Create (`redditPostOptionsDraftRefusal`), or `null`. */
  public readonly refusal = input<string | null>(null);

  public readonly postOptions = model.required<RedditPostOptionsDraft>();

  protected readonly windows = REDDIT_ATTRIBUTION_WINDOWS;
  protected readonly windowLabels = REDDIT_ATTRIBUTION_WINDOW_LABELS;

  protected onAllowCommentsChange(allowComments: boolean): void {
    this.update({ allowComments });
  }

  protected onDisplayUrlChange(displayUrl: string): void {
    this.update({ displayUrl });
  }

  /** The select offers only `REDDIT_ATTRIBUTION_WINDOWS`, so anything else (a cleared value) is ignored. */
  protected onAttributionWindowChange(value: string | null): void {
    const attributionWindow = REDDIT_ATTRIBUTION_WINDOWS.find((window) => window === value);
    if (attributionWindow === undefined) return;
    this.update({ attributionWindow });
  }

  private update(change: Partial<RedditPostOptionsDraft>): void {
    this.postOptions.update((current) => ({ ...current, ...change }));
  }
}
