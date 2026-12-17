// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, input, output, PLATFORM_ID, Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PollStatus } from '@lfx-one/shared';
import {
  VOTE_DEADLINE_TONE,
  VOTE_LIST_OUTCOME_TAG,
  VOTE_LIST_QUORUM_TONE,
  VOTE_LIST_ROW_INTERACTIVE_SELECTOR,
  VOTE_LIST_ROW_MIDDLE_KIND,
  VOTE_METHOD_LABELS,
} from '@lfx-one/shared/constants';
import { GroupLinkState, VoteListRowView, VoteTableRow } from '@lfx-one/shared/interfaces';
import { normalizeVotePollType } from '@lfx-one/shared/utils';
import { LongTimezonePipe } from '@pipes/long-timezone.pipe';
import { TooltipModule } from 'primeng/tooltip';

/**
 * One row of the redesigned votes list (#7101): title with a New tag, a group · project · method line, the persona middle column
 * and the deadline column. Presentational: the votes table owns the data, the actions and the dialogs, and projects its persona
 * action buttons (`[voteRowActions]`, #7201), the sending-summary status (`[voteRowTitleSuffix]`) and the ended-early info button
 * (`[voteRowDeadlineSuffix]`) into it.
 * A click anywhere in the row outside its own links and buttons opens the vote (`viewVote`, #7201); the title button is the keyboard
 * target, so the row itself is not focusable. A row awaiting the viewer's ballot carries a decorative blue accent bar.
 */
@Component({
  selector: 'lfx-vote-list-row',
  imports: [RouterLink, TooltipModule, LongTimezonePipe],
  templateUrl: './vote-list-row.component.html',
  host: { class: 'block' },
})
export class VoteListRowComponent {
  // === Injections ===
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);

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
  protected readonly rowClass: Signal<string> = this.initRowClass();
  protected readonly quorumLabelClass: Signal<string> = this.initQuorumLabelClass();
  protected readonly barFillClass: Signal<string> = this.initBarFillClass();
  protected readonly outcomeTagClass: Signal<string> = this.initOutcomeTagClass();

  // === Protected Methods ===
  /**
   * Opens the vote from a click on the row (#7201), unless the click started on one of the row's own controls (the title, group
   * link, projected actions or info button do their own thing) or ended a text selection.
   */
  protected onRowClick(event: MouseEvent): void {
    if (!isPlatformBrowser(this.platformId)) return;
    const target = event.target instanceof Element ? event.target : null;
    const control = target?.closest(VOTE_LIST_ROW_INTERACTIVE_SELECTOR);
    if (control && (event.currentTarget as Element | null)?.contains(control)) return;
    if (this.document.getSelection()?.toString()) return;
    this.viewVote.emit(this.view().row.uid);
  }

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

  /** The design's `.row.needs::before` bar: 3px blue, inset 14px top and bottom, on a row awaiting the viewer's ballot (#7201). */
  private initRowClass(): Signal<string> {
    return computed(() =>
      this.view().needsBallot
        ? "before:absolute before:bottom-[14px] before:left-0 before:top-[14px] before:w-[3px] before:rounded-r-[3px] before:bg-blue-500 before:content-['']"
        : ''
    );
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

  /** The quorum label (#6781): muted, amber and medium below quorum when the vote closes soon (design `.lbl .q`, `.q.low`). */
  private initQuorumLabelClass(): Signal<string> {
    return computed(() => (this.view().middle.quorum?.tone === VOTE_LIST_QUORUM_TONE.LOW ? 'font-medium text-amber-700' : 'text-gray-500'));
  }

  /** The turnout bar's fill (#6781): blue, amber below quorum when the vote closes soon, green once the quorum is met (design `.bar .fill`). */
  private initBarFillClass(): Signal<string> {
    return computed(() => {
      switch (this.view().middle.quorum?.tone) {
        case VOTE_LIST_QUORUM_TONE.LOW:
          return 'bg-amber-500';
        case VOTE_LIST_QUORUM_TONE.MET:
          return 'bg-emerald-500';
        default:
          return 'bg-blue-500';
      }
    });
  }

  /** The closed-vote outcome pill (#6221): green Passed, red Did not pass, gray Decided and Results pending (design `.p-pass`, `.p-fail`, `.p-closed`). */
  private initOutcomeTagClass(): Signal<string> {
    return computed(() => {
      switch (this.view().outcome?.tag) {
        case VOTE_LIST_OUTCOME_TAG.PASSED:
          return 'bg-emerald-50 text-emerald-700';
        case VOTE_LIST_OUTCOME_TAG.DID_NOT_PASS:
          return 'bg-red-50 text-red-700';
        default:
          return 'bg-gray-100 text-gray-600';
      }
    });
  }
}
