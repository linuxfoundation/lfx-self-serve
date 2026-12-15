// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PollStatus } from '@lfx-one/shared';
import { VOTE_DEADLINE_TONE, VOTE_LIST_ROW_MIDDLE_KIND, VOTE_METHOD_LABELS } from '@lfx-one/shared/constants';
import { GroupLinkState, VoteListRowView, VoteTableRow } from '@lfx-one/shared/interfaces';
import { normalizeVotePollType } from '@lfx-one/shared/utils';
import { LongTimezonePipe } from '@pipes/long-timezone.pipe';
import { TooltipModule } from 'primeng/tooltip';

/**
 * One row of the redesigned votes list (#7101): title with a New tag, a group · project · method line, the persona middle column
 * and the deadline column. Presentational: the votes table owns the data, the actions and the dialogs, and projects its existing
 * action buttons (`[voteRowActions]`), the sending-summary status (`[voteRowTitleSuffix]`) and the ended-early info button
 * (`[voteRowDeadlineSuffix]`) into it.
 */
@Component({
  selector: 'lfx-vote-list-row',
  imports: [RouterLink, TooltipModule, LongTimezonePipe],
  templateUrl: './vote-list-row.component.html',
  host: { class: 'block' },
})
export class VoteListRowComponent {
  // === Inputs ===
  public readonly view = input.required<VoteListRowView<VoteTableRow>>();
  public readonly viewerTimezone = input.required<string>();
  /** Router state for the group link, so the group page returns to this list. */
  public readonly groupLinkState = input<GroupLinkState>();

  // === Outputs ===
  public readonly viewVote = output<string>();

  // === Constants ===
  protected readonly PollStatus = PollStatus;
  protected readonly middleKind = VOTE_LIST_ROW_MIDDLE_KIND;

  // === Computed Signals ===
  protected readonly methodLabel: Signal<string | null> = this.initMethodLabel();
  protected readonly middleToneClass: Signal<string> = this.initMiddleToneClass();
  protected readonly deadlineToneClass: Signal<string> = this.initDeadlineToneClass();

  // === Private Initializers ===
  /** The voting method's label, or null for a method this app doesn't know. */
  private initMethodLabel(): Signal<string | null> {
    return computed(() => {
      const pollType = normalizeVotePollType(this.view().row.poll_type);
      return pollType ? VOTE_METHOD_LABELS[pollType] : null;
    });
  }

  private initMiddleToneClass(): Signal<string> {
    return computed(() => {
      switch (this.view().middle.kind) {
        case VOTE_LIST_ROW_MIDDLE_KIND.WAITING:
          return 'font-medium text-blue-700';
        case VOTE_LIST_ROW_MIDDLE_KIND.VOTED:
          return 'text-emerald-700';
        case VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT:
          return 'text-gray-700';
        default:
          return 'text-gray-500';
      }
    });
  }

  /** Red under a day, amber under three days, muted once closed (design `.due .r`). */
  private initDeadlineToneClass(): Signal<string> {
    return computed(() => {
      switch (this.view().deadline?.tone) {
        case VOTE_DEADLINE_TONE.URGENT:
          return 'font-medium text-red-700';
        case VOTE_DEADLINE_TONE.SOON:
          return 'font-medium text-amber-700';
        case VOTE_DEADLINE_TONE.PAST:
          return 'font-normal text-gray-600';
        default:
          return 'font-medium text-gray-800';
      }
    });
  }
}
