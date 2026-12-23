// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, input, output, PLATFORM_ID, Signal, signal, viewChild } from '@angular/core';
import { MenuComponent } from '@components/menu/menu.component';
import {
  VOTE_DEADLINE_SOON_DAYS,
  VOTE_LABEL,
  VOTE_LIST_OUTCOME_STATE,
  VOTE_NEXT_STEP_COPY,
  VOTE_NEXT_STEP_KIND,
  VOTE_NEXT_STEP_NAMED_RESULTS,
  VOTE_NEXT_STEP_OUTCOME_TEXT,
} from '@lfx-one/shared/constants';
import { PollStatus } from '@lfx-one/shared/enums';
import {
  Vote,
  VoteAwaitingVotesSummary,
  VoteClosingSoonNextStep,
  VoteListOutcomeEntry,
  VoteMePendingNextStep,
  VoteNextStep,
  VoteNextStepClosingRow,
  VoteNextStepIcon,
  VoteNextStepRemindMenuRow,
  VoteNextStepRing,
  VoteNextStepTextPart,
  VoteRecentlyClosedSummary,
} from '@lfx-one/shared/interfaces';
import { getVoteDeadlineLabel, getVoteSavedLabel, getVoteTurnoutPercent } from '@lfx-one/shared/utils';
import { computeParticipationPercent } from '@lfx-one/shared/utils/vote-participation.utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiGaugeComponent } from '@shared/uikit/gauge/gauge.component';
import { MenuItem } from 'primeng/api';

/**
 * The redesigned votes list's next-step banner (#6223): one state, chosen by the dashboard, above the toolbar.
 * @description Presentational: it only emits intents. Voters see what still needs their ballot and Start voting; vote managers see
 * the most urgent next step (votes closing soon and missing voters, else unsent drafts, else results of recently closed votes (#7445), else
 * all quiet), or a retry when the summary failed. With several closing-soon votes, Remind voters opens a menu that asks which vote (mirrors `VoteCreateMenuComponent`).
 */
@Component({
  selector: 'lfx-votes-next-step-banner',
  imports: [MenuComponent, UiButtonComponent, UiGaugeComponent],
  templateUrl: './votes-next-step-banner.component.html',
})
export class VotesNextStepBannerComponent {
  private readonly platformId = inject(PLATFORM_ID);

  /** The state to show */
  public readonly step = input.required<VoteNextStep>();
  /** Evaluation instant for deadline text, in epoch ms */
  public readonly nowMs = input<number>(Date.now());
  /** Viewer time zone for deadline text */
  public readonly timeZone = input<string>('UTC');
  /** Outcomes of the recently closed votes by uid (#7445); a held one reads as pending, a vote without one is named alone */
  public readonly outcomes = input<ReadonlyMap<string, VoteListOutcomeEntry>>(new Map());

  /** Start voting: the uid of the vote that closes soonest among those needing the viewer's ballot */
  public readonly startVoting = output<string>();
  /** Remind voters of one vote, after the manager picked it when several are listed */
  public readonly remind = output<string>();
  /** Extend the deadline of the single closing-soon vote */
  public readonly extend = output<VoteAwaitingVotesSummary>();
  /** Review drafts: open the Drafts tab (#7445) */
  public readonly reviewDrafts = output<void>();
  /** See results (#7445): the uid when exactly one vote closed, else null for the Closed tab */
  public readonly seeResults = output<string | null>();
  /** Reload the votes summary */
  public readonly retry = output<void>();

  protected readonly copy = VOTE_NEXT_STEP_COPY;
  protected readonly kind = VOTE_NEXT_STEP_KIND;

  /** Whether the Remind menu is showing, for the trigger's `aria-expanded`. */
  protected readonly remindMenuOpen = signal(false);

  protected readonly mePending: Signal<VoteMePendingNextStep | null> = computed(() => {
    const step = this.step();
    return step.kind === VOTE_NEXT_STEP_KIND.ME_PENDING ? step : null;
  });
  protected readonly closingSoon: Signal<VoteClosingSoonNextStep | null> = computed(() => {
    const step = this.step();
    return step.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON ? step : null;
  });
  protected readonly containerClass: Signal<string> = this.initContainerClass();
  protected readonly closingRows: Signal<VoteNextStepClosingRow[]> = this.initClosingRows();
  protected readonly ring: Signal<VoteNextStepRing | null> = this.initRing();
  /** The round icon of a state that never has a ring */
  protected readonly icon: Signal<VoteNextStepIcon | null> = this.initIcon();
  protected readonly heading: Signal<string> = this.initHeading();
  /** The line under the heading, split into runs so vote names can be bold; empty when there is none */
  protected readonly detailParts: Signal<VoteNextStepTextPart[]> = this.initDetailParts();
  /** The detail line as plain text, the tooltip for when it truncates */
  protected readonly detailText: Signal<string> = computed(() =>
    this.detailParts()
      .map((part) => part.text)
      .join('')
  );
  protected readonly remindMenuItems: Signal<MenuItem[]> = this.initRemindMenuItems();
  /** "Remind 5 voters" on the single closing-soon vote */
  protected readonly remindLabel: Signal<string> = computed(() => {
    const count = this.closingRows()[0]?.not_responded ?? 0;
    return `Remind ${count} ${count === 1 ? 'voter' : 'voters'}`;
  });

  /** Smallest gap left between the popup and either viewport edge, in px. */
  private readonly viewportGutter = 8;
  private readonly remindMenu = viewChild<MenuComponent>('remindMenu');
  /** The control the panel is aligned against, captured while its click is still being dispatched. */
  private remindTrigger: HTMLElement | null = null;
  /** The panel last shown, kept after it closes so focus left inside it can still be recognised while it is removed. */
  private remindPanel: HTMLElement | null = null;

  /** Opens or closes the several-votes Remind menu against the clicked trigger; call it synchronously from the click. */
  protected toggleRemindMenu(event: Event): void {
    this.remindTrigger = (event.currentTarget ?? event.target) as HTMLElement | null;
    this.remindMenu()?.toggle(event);
  }

  /** Lines the panel's right edge up with the trigger's, next frame so it doesn't race PrimeNG's own `left` (see `VoteCreateMenuComponent.onShow`). */
  protected onRemindMenuShow(): void {
    this.remindMenuOpen.set(true);
    this.remindPanel = this.remindMenu()?.overlayElement() ?? null;
    if (!isPlatformBrowser(this.platformId)) return;
    const trigger = this.remindTrigger;
    requestAnimationFrame(() => {
      const panel = this.remindMenu()?.overlayElement() ?? null;
      if (!trigger || !panel) return;
      const triggerRect = trigger.getBoundingClientRect();
      const furthestLeft = document.documentElement.clientWidth - panel.offsetWidth - this.viewportGutter;
      panel.style.left = `${window.scrollX + Math.max(Math.min(triggerRect.right - panel.offsetWidth, furthestLeft), this.viewportGutter)}px`;
    });
  }

  /** Extend for the single closing-soon vote, with the summary entry the extend dialog reads (not the banner's display row). */
  protected onExtend(): void {
    const vote = this.closingSoon()?.votes[0];
    if (vote) this.extend.emit(vote);
  }

  protected onSeeResults(): void {
    const step = this.step();
    if (step.kind !== VOTE_NEXT_STEP_KIND.RESULTS_READY) return;
    this.seeResults.emit(step.votes.length === 1 ? step.votes[0].uid : null);
  }

  /**
   * PrimeNG returns focus to the clicked element, here the button's non-focusable host, so Escape would leave focus on the page. When the
   * menu closes with focus on the page or still in its own panel, it goes back to the Remind button (as `VotesPageHeaderComponent` does
   * for Create vote); focus that moved anywhere else stays.
   */
  protected onRemindMenuHide(): void {
    this.remindMenuOpen.set(false);
    if (!isPlatformBrowser(this.platformId)) return;
    const active = document.activeElement;
    if (!active || active === document.body || this.remindPanel?.contains(active)) {
      this.remindTrigger?.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }

  private initContainerClass(): Signal<string> {
    return computed(() => {
      const tones: Record<VoteNextStep['kind'], string> = {
        [VOTE_NEXT_STEP_KIND.ME_PENDING]: 'border-blue-200 bg-gradient-to-r from-blue-100 via-blue-50 to-white',
        [VOTE_NEXT_STEP_KIND.CLOSING_SOON]: 'border-amber-200 bg-gradient-to-r from-amber-50 to-white',
        [VOTE_NEXT_STEP_KIND.DRAFTS]: 'border-blue-200 bg-gradient-to-r from-blue-100 via-blue-50 to-white',
        [VOTE_NEXT_STEP_KIND.RESULTS_READY]: 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-white',
        [VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP]: 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-white',
        [VOTE_NEXT_STEP_KIND.ALL_QUIET]: 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-white',
        [VOTE_NEXT_STEP_KIND.SUMMARY_ERROR]: 'border-gray-200 bg-gradient-to-r from-gray-50 to-white',
      };
      return tones[this.step().kind];
    });
  }

  private initRing(): Signal<VoteNextStepRing | null> {
    return computed(() => {
      const step = this.step();
      switch (step.kind) {
        case VOTE_NEXT_STEP_KIND.ME_PENDING: {
          if (step.openCount <= 0) return null;
          const voted = Math.max(0, step.openCount - step.needsVote);
          return {
            value: Math.round((100 * voted) / step.openCount),
            label: `Voted on ${voted} of ${step.openCount} open ${this.votesWord(step.openCount)}`,
            tone: 'accent',
            level: null,
          };
        }
        case VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP:
          return step.openCount > 0 ? { value: 100, label: `Voted on every open ${this.votesWord(1)}`, tone: 'level', level: 'high' } : null;
        case VOTE_NEXT_STEP_KIND.CLOSING_SOON: {
          const percent = this.closingTurnoutPercent(step);
          return { value: percent, label: `${percent}% turnout`, tone: 'level', level: 'mid' };
        }
        case VOTE_NEXT_STEP_KIND.ALL_QUIET: {
          const percent = getVoteTurnoutPercent(step.turnout);
          return percent === null ? null : { value: percent, label: `${percent}% average turnout`, tone: 'level', level: 'high' };
        }
        default:
          return null;
      }
    });
  }

  private initIcon(): Signal<VoteNextStepIcon | null> {
    return computed(() => {
      switch (this.step().kind) {
        case VOTE_NEXT_STEP_KIND.DRAFTS:
          return { icon: 'fa-light fa-pen-to-square', toneClass: 'bg-white text-blue-600' };
        case VOTE_NEXT_STEP_KIND.RESULTS_READY:
          return { icon: 'fa-light fa-chart-bar', toneClass: 'bg-emerald-100 text-emerald-600' };
        case VOTE_NEXT_STEP_KIND.SUMMARY_ERROR:
          return { icon: 'fa-light fa-triangle-exclamation', toneClass: 'bg-gray-100 text-gray-600' };
        default:
          return null;
      }
    });
  }

  private initHeading(): Signal<string> {
    return computed(() => {
      const step = this.step();
      switch (step.kind) {
        case VOTE_NEXT_STEP_KIND.ME_PENDING:
          return `${step.needsVote} of ${step.openCount} open ${this.votesWord(step.openCount)} ${step.needsVote === 1 ? 'needs' : 'need'} your vote`;
        case VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP:
          return VOTE_NEXT_STEP_COPY.CAUGHT_UP_HEADING;
        case VOTE_NEXT_STEP_KIND.CLOSING_SOON: {
          const rows = this.closingRows();
          if (rows.length === 1) return `${rows[0].name} ${rows[0].deadline}`;
          return `${rows.length} ${this.votesWord(rows.length)} close within ${VOTE_DEADLINE_SOON_DAYS} days and ${VOTE_NEXT_STEP_COPY.CLOSING_SOON_MISSING_VOTERS}`;
        }
        case VOTE_NEXT_STEP_KIND.DRAFTS:
          return step.count === 1 ? VOTE_NEXT_STEP_COPY.DRAFTS_HEADING_ONE : `${step.count} ${VOTE_NEXT_STEP_COPY.DRAFTS_HEADING_MANY_SUFFIX}`;
        case VOTE_NEXT_STEP_KIND.RESULTS_READY:
          return this.resultsHeading(step.votes);
        case VOTE_NEXT_STEP_KIND.ALL_QUIET:
          return VOTE_NEXT_STEP_COPY.ALL_QUIET_HEADING;
        default:
          return VOTE_NEXT_STEP_COPY.SUMMARY_ERROR_HEADING;
      }
    });
  }

  private initDetailParts(): Signal<VoteNextStepTextPart[]> {
    return computed(() => {
      const step = this.step();
      const plain = (text: string): VoteNextStepTextPart => ({ text, strong: false });
      const strong = (text: string): VoteNextStepTextPart => ({ text, strong: true });
      switch (step.kind) {
        case VOTE_NEXT_STEP_KIND.ME_PENDING: {
          if (!step.nextVote) return [];
          const deadline = getVoteDeadlineLabel(step.nextVote, this.nowMs(), this.timeZone())?.text.toLowerCase();
          return [plain(`${VOTE_NEXT_STEP_COPY.NEXT_UP_PREFIX} `), strong(step.nextVote.name), ...(deadline ? [plain(`, ${deadline}`)] : [])];
        }
        case VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP:
          return [plain(VOTE_NEXT_STEP_COPY.CAUGHT_UP_DETAIL)];
        case VOTE_NEXT_STEP_KIND.CLOSING_SOON:
          return this.closingDetailParts(step, plain, strong);
        case VOTE_NEXT_STEP_KIND.DRAFTS: {
          const saved = getVoteSavedLabel(step.oldest.saved_at, this.nowMs(), this.timeZone());
          return [plain(`${VOTE_NEXT_STEP_COPY.DRAFTS_OLDEST_PREFIX} `), strong(step.oldest.name), ...(saved ? [plain(` · ${saved}`)] : [])];
        }
        case VOTE_NEXT_STEP_KIND.RESULTS_READY:
          return this.resultsDetailParts(step.votes, plain, strong);
        case VOTE_NEXT_STEP_KIND.ALL_QUIET: {
          const parts = [`${step.openCount} open ${this.votesWord(step.openCount)}`];
          const percent = getVoteTurnoutPercent(step.turnout);
          if (percent !== null) parts.push(`${percent}% average turnout`);
          if (step.nextCloseTime) parts.push(`next ${this.deadlineText(step.nextCloseTime)}`);
          return [plain(parts.join(' · '))];
        }
        default:
          return [plain(VOTE_NEXT_STEP_COPY.SUMMARY_ERROR_DETAIL)];
      }
    });
  }

  private initClosingRows(): Signal<VoteNextStepClosingRow[]> {
    return computed(() => (this.closingSoon()?.votes ?? []).map((vote) => ({ ...vote, deadline: this.deadlineText(vote.end_time) })));
  }

  private initRemindMenuItems(): Signal<MenuItem[]> {
    return computed(() =>
      this.closingRows().map((row): MenuItem & VoteNextStepRemindMenuRow => ({
        label: row.name,
        detail: `${row.not_responded} ${VOTE_NEXT_STEP_COPY.NOT_VOTED} · ${row.deadline}`,
        testId: `votes-next-step-remind-${row.uid}`,
        command: () => this.remind.emit(row.uid),
      }))
    );
  }

  /** One vote: its missing voters, turnout and quorum need. Several: the first two names, how many more, and the total missing. */
  private closingDetailParts(
    step: VoteClosingSoonNextStep,
    plain: (text: string) => VoteNextStepTextPart,
    strong: (text: string) => VoteNextStepTextPart
  ): VoteNextStepTextPart[] {
    const rows = this.closingRows();
    const notVoted = VOTE_NEXT_STEP_COPY.NOT_VOTED;
    if (rows.length === 1) {
      const [row] = rows;
      const quorum = row.votes_needed_for_quorum === null ? '' : ` · ${row.votes_needed_for_quorum} more needed for quorum`;
      return [plain(`${row.not_responded} of ${row.invited} invited voters ${notVoted} · ${this.closingTurnoutPercent(step)}% turnout${quorum}`)];
    }
    const missing = plain(` · ${step.notResponded} voters ${notVoted}`);
    if (rows.length === 2) return [strong(rows[0].name), plain(' and '), strong(rows[1].name), missing];
    return [strong(rows[0].name), plain(', '), strong(rows[1].name), plain(` and ${rows.length - 2} more`), missing];
  }

  /**
   * Says results are ready only when every vote's outcome is known to be final. Outcomes are requested for the named votes only and load after
   * this state shows, so an outcome still loading, failed, unavailable or held, or a vote the banner does not name, reads as closed recently.
   */
  private resultsHeading(votes: readonly VoteRecentlyClosedSummary[]): string {
    const count = `${votes.length} ${this.votesWord(votes.length)}`;
    const ready = votes.length <= VOTE_NEXT_STEP_NAMED_RESULTS && votes.every((vote) => this.outcomes().get(vote.uid)?.state === VOTE_LIST_OUTCOME_STATE.FINAL);
    return ready ? `${VOTE_NEXT_STEP_COPY.RESULTS_READY_HEADING_PREFIX} ${count}` : `${count} ${VOTE_NEXT_STEP_COPY.RESULTS_CLOSED_HEADING_SUFFIX}`;
  }

  /** One vote: its outcome and when it closed. Several: the first two with their outcomes, and how many more. */
  private resultsDetailParts(
    votes: readonly VoteRecentlyClosedSummary[],
    plain: (text: string) => VoteNextStepTextPart,
    strong: (text: string) => VoteNextStepTextPart
  ): VoteNextStepTextPart[] {
    const named = votes.slice(0, VOTE_NEXT_STEP_NAMED_RESULTS).map((vote) => {
      const outcome = this.outcomeText(vote.uid);
      return outcome ? [strong(vote.name), plain(` ${outcome}`)] : [strong(vote.name)];
    });
    if (votes.length === 1) {
      const closed = this.closedText(votes[0].closed_at);
      return [...named[0], ...(closed ? [plain(` · ${closed}`)] : [])];
    }
    const more = votes.length - named.length;
    return [...named[0], plain(more ? ', ' : ' and '), ...named[1], ...(more ? [plain(` and ${more} more`)] : [])];
  }

  /** "passed", "did not pass" or "decided" for a final outcome, "(results pending)" for a held one; null while unavailable or not loaded. */
  private outcomeText(uid: string): string | null {
    const entry = this.outcomes().get(uid);
    if (entry?.state === VOTE_LIST_OUTCOME_STATE.HELD) return VOTE_NEXT_STEP_COPY.RESULTS_HELD_NOTE;
    return entry?.state === VOTE_LIST_OUTCOME_STATE.FINAL && entry.tag ? (VOTE_NEXT_STEP_OUTCOME_TEXT[entry.tag] ?? null) : null;
  }

  /** When a vote closed, in lower case ("closed 2 days ago"). */
  private closedText(closedAt: string): string {
    const closedVote = { end_time: closedAt, early_end_time: closedAt, status: PollStatus.ENDED } as Vote;
    return getVoteDeadlineLabel(closedVote, this.nowMs(), this.timeZone())?.text.toLowerCase() ?? '';
  }

  /** Turnout of the closing-soon votes, rounded like the rows' participation labels. */
  private closingTurnoutPercent(step: VoteClosingSoonNextStep): number {
    return step.turnout.invited > 0 ? computeParticipationPercent(step.turnout.responses, step.turnout.invited) : 0;
  }

  /** An open vote's deadline text in lower case ("closes in 7h"); `getVoteDeadlineLabel` reads only `status` and `end_time`. */
  private deadlineText(endTime: string): string {
    const openVote = { end_time: endTime, status: PollStatus.ACTIVE } as Vote;
    return getVoteDeadlineLabel(openVote, this.nowMs(), this.timeZone())?.text.toLowerCase() ?? '';
  }

  private votesWord(count: number): string {
    return (count === 1 ? VOTE_LABEL.singular : VOTE_LABEL.plural).toLowerCase();
  }
}
