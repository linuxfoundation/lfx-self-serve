// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import { FORMATION_TEAM_REQUIRED_CODE, WEEKLY_BRIEF_ERROR_REASON } from '@lfx-one/shared/constants';
import type { FormationStatusBriefResponse, FormationStatusCardState, FormationStatusCardView, WeeklyBriefActionItem } from '@lfx-one/shared/interfaces';
import { formatIsoDateLabel, formatUtcDateRangeLabel } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { FormationService } from '@services/formation.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, combineLatest, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';

/**
 * "Formation status" (#7896): the formation committee's current weekly brief and its action items in the "Project in formation" block.
 * Formation team only, and read only: generating, editing and sharing stay on the group page, which this card links to.
 */
@Component({
  selector: 'lfx-formation-brief-card',
  imports: [CardComponent, TagComponent, RouterLink, SkeletonModule],
  templateUrl: './formation-brief-card.component.html',
})
export class FormationBriefCardComponent {
  private readonly formationService = inject(FormationService);
  private readonly weeklyBriefService = inject(WeeklyBriefService);
  /** The group page's own brief flag: while it is off, the brief is not shown here either. */
  private readonly enabled = inject(FeatureFlagService).getBooleanFlag('wg-weekly-brief', false);

  public readonly projectUid = input.required<string>();
  public readonly projectSlug = input<string>('');
  /** The project's writer flag plus formation-team membership: offers the committee pick and Create group. */
  public readonly canEditRecord = input<boolean>(false);
  /** Bumped by the host after the formation committee is saved, to read again. */
  public readonly reloadKey = input<number>(0);
  public readonly editDetailsRequested = output<void>();

  private readonly refreshCount = signal(0);
  private readonly state: Signal<FormationStatusCardState> = this.initState();
  protected readonly hidden = computed(() => !this.enabled() || this.state().status === 'hidden');
  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly failed = computed(() => this.state().status === 'error');
  protected readonly view: Signal<FormationStatusCardView | null> = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? this.toView(state.data) : null;
  });
  protected readonly projectParams = computed(() => ({ project: this.projectSlug() }));
  protected readonly actionItems: Signal<WeeklyBriefActionItem[]> = this.initActionItems();

  protected refresh(): void {
    this.refreshCount.update((count) => count + 1);
  }

  private initState(): Signal<FormationStatusCardState> {
    const uid$ = toObservable(computed(() => (this.enabled() ? this.projectUid() : null))).pipe(distinctUntilChanged());
    return toSignal(
      combineLatest([uid$, toObservable(this.reloadKey), toObservable(this.refreshCount)]).pipe(
        switchMap(([uid]) => {
          if (!uid) return of<FormationStatusCardState>({ status: 'loading' });
          return this.formationService.getFormationStatusBrief(uid).pipe(
            map((data): FormationStatusCardState => ({ status: 'ready', data })),
            catchError((error: HttpErrorResponse) => of<FormationStatusCardState>({ status: isNotTeam(error) ? 'hidden' : 'error' })),
            startWith<FormationStatusCardState>({ status: 'loading' })
          );
        })
      ),
      { initialValue: { status: 'loading' } as FormationStatusCardState }
    );
  }

  /** Read from the group page's own endpoint once a brief is on screen; it answers an empty list on any failure. */
  private initActionItems(): Signal<WeeklyBriefActionItem[]> {
    return toSignal(
      toObservable(this.view).pipe(
        switchMap((view) => {
          const committee = view?.text ? view.data.committee : null;
          if (!committee) return of<WeeklyBriefActionItem[]>([]);
          return this.weeklyBriefService.getActionItems(committee.uid).pipe(
            map(({ items }) => items),
            startWith<WeeklyBriefActionItem[]>([])
          );
        })
      ),
      { initialValue: [] as WeeklyBriefActionItem[] }
    );
  }

  private toView(data: FormationStatusBriefResponse): FormationStatusCardView {
    const brief = data.brief;
    const text = brief && brief.state !== 'generating' && brief.brief_text?.trim() ? brief.brief_text : null;
    return {
      data,
      text,
      emptyMessage: emptyMessage(data),
      weekLabel: brief && text ? formatUtcDateRangeLabel(brief.window_start, brief.window_end) : '',
      statusLabel: brief && text ? statusLabel(brief.state) : '',
      updatedLabel: brief && text && brief.updated_at ? `Updated ${dayLabel(brief.updated_at)}` : '',
      sharedLabel: text ? sharedLabel(data) : null,
      groupLinkLabel: data.can_edit_group ? 'Generate, edit or share in group' : 'Open in group',
    };
  }
}

/** Only the team refusal hides the card; a refused committee read is a failed read like any other. */
function isNotTeam(error: HttpErrorResponse): boolean {
  return error.status === 403 && (error.error as { code?: string } | null)?.code === FORMATION_TEAM_REQUIRED_CODE;
}

function emptyMessage(data: FormationStatusBriefResponse): string {
  const brief = data.brief;
  if (brief?.state === 'generating') return 'This week’s brief is being generated.';
  if (brief?.state === 'error') {
    return brief.error_reason === WEEKLY_BRIEF_ERROR_REASON.NO_SOURCES
      ? 'Quiet week: no group activity to summarize.'
      : 'Brief generation failed for this week.';
  }
  return 'No brief yet for this week.';
}

function statusLabel(state: string): string {
  if (state === 'approved') return 'Approved';
  if (state === 'edited') return 'Edited';
  return 'Not reviewed yet';
}

function sharedLabel({ brief, emailed_at: emailedAt }: FormationStatusBriefResponse): string | null {
  if (emailedAt === undefined) return null;
  if (emailedAt === null) return 'No email share on record. Slack shares are not recorded.';
  const changed = !!brief && Date.parse(brief.updated_at) > Date.parse(emailedAt);
  return `Emailed to the group on ${dayLabel(emailedAt)}${changed ? ', changed since' : ''}`;
}

/** The UTC day of a timestamp, matching the brief's own UTC week labels. */
function dayLabel(timestamp: string): string {
  return formatIsoDateLabel(timestamp.slice(0, 10));
}
