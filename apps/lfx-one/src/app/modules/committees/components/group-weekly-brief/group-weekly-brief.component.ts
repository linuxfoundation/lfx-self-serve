// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, Signal } from '@angular/core';
import { GroupWeeklyBriefStatus } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

import { SourceChipContextDirective } from '../weekly-brief-card/source-chip-context.directive';
import { WeeklyBriefCardComponent } from '../weekly-brief-card/weekly-brief-card.component';

/**
 * The weekly brief on the redesigned group page's Activity tab. It keeps the v1 card's loading, polling, generate, rating and
 * share logic, which it inherits, and draws the redesign on top. The provider lets the overview's `viewChild` query find it.
 */
@Component({
  selector: 'lfx-group-weekly-brief',
  imports: [
    NgTemplateOutlet,
    SourceChipContextDirective,
    UiBadgeComponent,
    UiButtonComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiNoteComponent,
    UiSkeletonComponent,
    UiTooltipDirective,
  ],
  providers: [{ provide: WeeklyBriefCardComponent, useExisting: GroupWeeklyBriefComponent }],
  templateUrl: './group-weekly-brief.component.html',
  styleUrl: './group-weekly-brief.component.scss',
  host: { class: 'block' },
})
export class GroupWeeklyBriefComponent extends WeeklyBriefCardComponent {
  // The redesign drops the "This week so far" tally, so the brief load skips its server fan-out.
  public override readonly isGoverningBoardCommittee: Signal<boolean> = computed(() => false);

  /** The state shown in place of the brief, or null while loading or when there is a brief to show. */
  protected readonly status: Signal<GroupWeeklyBriefStatus | null> = this.initStatus();
  /** Why menu items are disabled, listed under the brief for managers. */
  protected readonly menuHints: Signal<string[]> = computed(() => (this.canRegenerate() ? [] : ['Weekly regeneration limit reached']));

  protected onStatusAction(action: GroupWeeklyBriefStatus['action']): void {
    if (action === 'generate') {
      this.onGenerate();
    } else {
      this.onRetry();
    }
  }

  private initStatus(): Signal<GroupWeeklyBriefStatus | null> {
    return computed(() => {
      if (this.fetchLoading()) return null;
      const none = { text: '', actionLabel: '', actionVariant: 'primary' as const, actionDisabled: false, action: 'retry' as const, footnote: '' };
      if (this.generating() || this.brief()?.state === 'generating' || this.pollTimedOut()) {
        // No poll running in this tab, or it gave up: offer a refresh instead of an endless spinner.
        const stuck = this.pollTimedOut() || !this.generating();
        return {
          ...none,
          key: 'generating',
          icon: 'fa-solid fa-sparkles',
          iconClass: 'text-ui-feature-600 motion-safe:animate-pulse',
          title: 'Generating your brief…',
          titleClass: 'text-ui-neutral-600',
          text: stuck ? 'This is taking longer than expected.' : '',
          actionLabel: stuck ? 'Refresh' : '',
          actionVariant: 'secondary',
        };
      }
      if (this.isQuietWeek()) {
        return {
          ...none,
          key: 'quiet',
          icon: 'fa-light fa-sparkles',
          iconClass: 'text-ui-neutral-300',
          title: 'Quiet week',
          titleClass: 'font-medium text-ui-neutral-500',
          text: "No committee activity to summarize. We'll check again next week.",
          actionLabel: 'Check again',
          actionVariant: 'tertiary',
        };
      }
      if (this.brief()?.state === 'error') {
        const canRetry = this.canRegenerate();
        return {
          ...none,
          key: 'error',
          icon: 'fa-light fa-triangle-exclamation',
          iconClass: 'text-ui-danger-500',
          title: 'Brief generation failed for this week.',
          titleClass: 'text-ui-neutral-700',
          actionLabel: this.canEdit() ? 'Try again' : '',
          actionDisabled: !canRetry,
          action: 'generate',
          footnote: this.canEdit() && !canRetry ? 'Weekly regeneration limit reached' : '',
        };
      }
      if (this.renderableBrief()) return null;
      if (this.fetchError()) {
        return {
          ...none,
          key: 'unavailable',
          icon: 'fa-light fa-triangle-exclamation',
          iconClass: 'text-ui-neutral-400',
          title: "Couldn't load this week's brief — the service may be temporarily unavailable.",
          titleClass: 'text-ui-neutral-700',
          actionLabel: 'Retry',
          actionVariant: 'secondary',
        };
      }
      const throttle = this.throttle();
      return {
        ...none,
        key: 'empty',
        icon: 'fa-light fa-sparkles',
        iconClass: 'text-ui-accent-500',
        title: 'No brief yet for this week',
        titleClass: 'text-ui-neutral-600',
        actionLabel: this.canEdit() ? 'Generate Brief' : '',
        actionDisabled: !this.canGenerate(),
        action: 'generate',
        footnote: this.canEdit() && throttle ? `${throttle.generates_used}/${throttle.generates_limit} generates used this week` : '',
      };
    });
  }
}
