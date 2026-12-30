// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, PLATFORM_ID, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { BriefActionItemsCardComponent } from '@components/brief-action-items-card/brief-action-items-card.component';
import { BriefSummaryCardComponent } from '@components/brief-summary-card/brief-summary-card.component';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  FORMATION_TEAM_REQUIRED_CODE,
  WEEKLY_BRIEF_EMAIL_CONFIRM_HEADING,
  WEEKLY_BRIEF_ERROR_REASON,
  WEEKLY_BRIEF_IMPERSONATION_NOTE,
  WEEKLY_BRIEF_MAX_POLL_ATTEMPTS,
  WEEKLY_BRIEF_POLL_INTERVAL_MS,
  WEEKLY_BRIEF_SHAREABLE_STATES,
  WEEKLY_BRIEF_SOURCE_KIND_LABELS,
  WEEKLY_BRIEF_TERMINAL_STATES,
} from '@lfx-one/shared/constants';
import type {
  FormationStatusBriefResponse,
  FormationStatusCardState,
  FormationStatusCardView,
  WeeklyBriefActionItem,
  WeeklyBriefState,
  WeeklyBriefStatusLine,
} from '@lfx-one/shared/interfaces';
import { formatIsoDateLabel, formatUtcDateRangeLabel } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { FormationService } from '@services/formation.service';
import { UserService } from '@services/user.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import {
  weeklyBriefAudienceLabel,
  weeklyBriefEmailConfirmMessage,
  weeklyBriefGenerateErrorDetail,
  weeklyBriefShareError,
} from '@shared/utils/weekly-brief-messages.util';
import { SkeletonModule } from 'primeng/skeleton';
import {
  catchError,
  combineLatest,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  map,
  of,
  startWith,
  Subject,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  tap,
  timeout,
  TimeoutError,
  timer,
} from 'rxjs';

/**
 * "Launch status summary" (#7896, #7927): the formation committee's current weekly brief and its action items in the
 * "Project in formation" block. Formation team only. A writer of the committee can generate the brief and, as a writer
 * of its project too, email it to the group from here; editing and Slack sharing stay on the group page.
 */
@Component({
  selector: 'lfx-formation-brief-card',
  imports: [
    BriefActionItemsCardComponent,
    BriefSummaryCardComponent,
    ButtonComponent,
    TagComponent,
    RouterLink,
    SkeletonModule,
    UiButtonComponent,
    UiModalComponent,
  ],
  templateUrl: './formation-brief-card.component.html',
})
export class FormationBriefCardComponent {
  private readonly formationService = inject(FormationService);
  private readonly weeklyBriefService = inject(WeeklyBriefService);
  private readonly modal = inject(UiModalService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  /** The group page's own brief flag: while it is off, the brief is not shown here either. */
  private readonly enabled = inject(FeatureFlagService).getBooleanFlag('wg-weekly-brief', false);
  private readonly shareDialog = viewChild.required<TemplateRef<unknown>>('shareDialog');

  public readonly projectUid = input.required<string>();
  public readonly projectSlug = input<string>('');
  /** The project's writer flag plus formation-team membership: offers the committee pick and Create group. */
  public readonly canEditRecord = input<boolean>(false);
  /** Bumped by the host after the formation committee is saved, to read again. */
  public readonly reloadKey = input<number>(0);
  public readonly editDetailsRequested = output<void>();

  protected readonly impersonating = inject(UserService).impersonating;
  protected readonly impersonationNote = WEEKLY_BRIEF_IMPERSONATION_NOTE;
  protected readonly confirmHeading = WEEKLY_BRIEF_EMAIL_CONFIRM_HEADING;

  private readonly refresh$ = new Subject<void>();
  /** Fires when the card moves to another project or committee pick: anything in flight belongs to the old one. */
  private readonly reset$ = new Subject<void>();
  private pollActive = false;
  private dialogRef: DialogRef | null = null;

  protected readonly generating = signal(false);
  protected readonly pollTimedOut = signal(false);
  /** A re-read failed, so what is on screen may be behind: offers Refresh. */
  protected readonly refreshFailed = signal(false);
  protected readonly sharing = signal(false);
  protected readonly notice = signal<{ kind: 'success' | 'error'; text: string } | null>(null);
  /** The share waiting for the dialog's Send, fixed when it opens so Send targets the brief the dialog was opened for. */
  protected readonly pendingShare = signal<{ committeeUid: string; briefKey: string; revision: number; message: string } | null>(null);
  /** A send made from this card: the newsletter history the server reads lags behind it. */
  private readonly sent = signal<{ briefKey: string; at: string } | null>(null);

  private readonly state: Signal<FormationStatusCardState> = this.initState();
  protected readonly hidden = computed(() => !this.enabled() || this.state().status === 'hidden');
  protected readonly loading = computed(() => this.state().status === 'loading');
  protected readonly failed = computed(() => this.state().status === 'error');
  protected readonly view: Signal<FormationStatusCardView | null> = computed(() => {
    const state = this.state();
    return state.status === 'ready' ? this.toView(state.data) : null;
  });
  /** The view while it has a committee to describe. */
  protected readonly committeeView = computed(() => (this.view()?.data.committee ? this.view() : null));
  protected readonly projectParams = computed(() => ({ project: this.projectSlug() }));
  protected readonly busy = computed(() => this.generating() || this.view()?.data.brief?.state === 'generating');
  protected readonly sharedLabel: Signal<string | null> = computed(() => this.initSharedLabel());
  /** The last generation or read was never confirmed, so nothing is changed or sent until a read succeeds. */
  protected readonly unsettled = computed(() => this.pollTimedOut() || this.refreshFailed());
  protected readonly hasBrief = computed(() => {
    const brief = this.view()?.data.brief;
    return !!brief && brief.state !== 'empty';
  });
  /** A quiet week has nothing to generate from: the group page only reads it again, so no Generate here either. */
  protected readonly quietWeek = computed(() => {
    const brief = this.view()?.data.brief;
    return brief?.state === 'error' && brief.error_reason === WEEKLY_BRIEF_ERROR_REASON.NO_SOURCES;
  });
  protected readonly generateLabel = computed(() => (this.hasBrief() ? 'Regenerate brief' : 'Generate brief'));
  protected readonly generateReason: Signal<string> = computed(() => {
    if (this.impersonating()) return WEEKLY_BRIEF_IMPERSONATION_NOTE;
    if (this.quietWeek()) return '';
    const throttle = this.view()?.data.throttle;
    if (!throttle) return '';
    if (this.hasBrief()) return throttle.regenerations_used < throttle.regenerations_limit ? '' : 'Weekly regeneration limit reached';
    return throttle.generates_used < throttle.generates_limit ? '' : 'Weekly generation limit reached';
  });
  /** Why Email is disabled, when there is something to explain. */
  protected readonly emailReason: Signal<string> = computed(() => {
    const data = this.view()?.data;
    if (this.impersonating() || !data) return '';
    if (data.has_mailing_list === false) return 'No mailing list configured for this committee';
    if (data.can_share === null) return 'Unable to verify your access to email this brief.';
    if (!data.can_share) return 'Only project writers can email the brief to group members. Ask a project administrator.';
    if (data.has_mailing_list === null) return 'Unable to verify the mailing list.';
    return '';
  });
  /** Whether that reason is a check that failed, which reading again can settle. */
  protected readonly emailCheckFailed = computed(() => {
    const data = this.view()?.data;
    return !!data?.can_edit_group && (data.can_share === null || (data.has_mailing_list === null && !!data.can_share));
  });
  protected readonly emailDisabled = computed(() => {
    const data = this.view()?.data;
    const state = data?.brief?.state;
    return (
      this.impersonating() ||
      this.busy() ||
      this.unsettled() ||
      this.sharing() ||
      !data?.can_share ||
      data.has_mailing_list !== true ||
      !state ||
      !WEEKLY_BRIEF_SHAREABLE_STATES.includes(state) ||
      !this.view()?.text
    );
  });
  /** The brief the AI reads run against: they are read again when its committee or revision changes. */
  private readonly briefKey = computed(() => {
    const view = this.view();
    const committee = view?.data.committee;
    const brief = view?.data.brief;
    // Revisions count within one week's brief, so the week is part of the key.
    return view?.text && committee && brief ? `${committee.uid}|${brief.window_start}|${brief.revision}` : '';
  });
  protected readonly actionItems: Signal<WeeklyBriefActionItem[]> = this.initActionItems();
  protected readonly statusLine: Signal<WeeklyBriefStatusLine | null> = this.initStatusLine();

  public constructor() {
    // The dialog is opened on the modal service, so it would outlive a card removed while it is open.
    this.destroyRef.onDestroy(() => this.closeDialog());
  }

  protected refresh(): void {
    this.refresh$.next();
  }

  protected generate(): void {
    const data = this.view()?.data;
    const committeeUid = data?.committee?.uid;
    if (!committeeUid || !data.can_edit_group || this.busy() || this.unsettled() || this.quietWeek() || this.generateReason()) return;
    const regenerating = this.hasBrief();
    const priorRevision = regenerating ? data.brief?.revision : undefined;
    this.generating.set(true);
    this.pollTimedOut.set(false);
    this.notice.set(null);
    this.weeklyBriefService
      .generateWeeklyBrief(committeeUid, regenerating ? { force: true } : {})
      .pipe(timeout(WEEKLY_BRIEF_POLL_INTERVAL_MS * 2), take(1), takeUntil(this.reset$), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.poll(committeeUid, priorRevision),
        error: (err: HttpErrorResponse | TimeoutError) => {
          // A timed-out POST may still have been accepted, so it is polled like an accepted one.
          if (err instanceof TimeoutError) {
            this.poll(committeeUid, priorRevision);
            return;
          }
          this.generating.set(false);
          this.notice.set({ kind: 'error', text: weeklyBriefGenerateErrorDetail(err.status, regenerating) });
          if (err.status === 429 || err.status === 409) this.refresh$.next();
        },
      });
  }

  protected confirmShare(): void {
    const data = this.view()?.data;
    const revision = data?.brief?.revision;
    if (this.emailDisabled() || !data?.committee || revision === undefined) return;
    this.pendingShare.set({
      committeeUid: data.committee.uid,
      briefKey: this.briefKey(),
      revision,
      message: weeklyBriefEmailConfirmMessage(weeklyBriefAudienceLabel(data.committee.name)),
    });
    this.dialogRef = this.modal.open(this.shareDialog(), { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' });
  }

  protected sendShare(): void {
    const pending = this.pendingShare();
    this.closeDialog();
    if (!pending || this.impersonating() || this.sharing()) return;
    this.sharing.set(true);
    this.notice.set(null);
    this.weeklyBriefService
      .shareWeeklyBrief(pending.committeeUid, pending.revision)
      .pipe(
        take(1),
        takeUntil(this.reset$),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.sharing.set(false))
      )
      .subscribe({
        next: ({ total_recipients: recipients }) => {
          if (recipients === 0) {
            this.notice.set({ kind: 'error', text: 'No recipients were found for this committee — nothing was sent.' });
            return;
          }
          this.sent.set({ briefKey: pending.briefKey, at: new Date().toISOString() });
          this.notice.set({ kind: 'success', text: `Brief queued for delivery to ${recipients} recipient${recipients === 1 ? '' : 's'}.` });
        },
        error: (err: HttpErrorResponse) => {
          const { detail, reload } = weeklyBriefShareError(err);
          this.notice.set({ kind: 'error', text: detail });
          if (reload) this.refresh$.next();
        },
      });
  }

  protected closeDialog(): void {
    this.dialogRef?.close();
    this.dialogRef = null;
  }

  /**
   * Polls the group's brief until it reaches a new terminal state, then reads the card again. Browser only, one at a
   * time, and bounded, as on the group page.
   */
  private poll(committeeUid: string, priorRevision: number | undefined): void {
    if (!isPlatformBrowser(this.platformId) || this.pollActive) return;
    this.pollActive = true;
    this.generating.set(true);
    this.pollTimedOut.set(false);
    let done = false;
    let ticks = 0;
    // A terminal state at the earlier revision is the brief that was there before, a failed one included.
    const isNewTerminal = (state: WeeklyBriefState | undefined, revision: number | undefined): boolean =>
      !!state && WEEKLY_BRIEF_TERMINAL_STATES.has(state) && (priorRevision === undefined || revision !== priorRevision);
    timer(WEEKLY_BRIEF_POLL_INTERVAL_MS, WEEKLY_BRIEF_POLL_INTERVAL_MS)
      .pipe(
        take(WEEKLY_BRIEF_MAX_POLL_ATTEMPTS),
        tap(() => (ticks += 1)),
        exhaustMap(() =>
          this.weeklyBriefService.getWeeklyBrief(committeeUid, { includeCurrentActivity: false }).pipe(
            timeout(WEEKLY_BRIEF_POLL_INTERVAL_MS),
            catchError((error: unknown) => {
              console.error('[formation-brief-card] poll tick failed, will retry', error);
              return of(null);
            })
          )
        ),
        filter((response) => response !== null),
        map((response) => isNewTerminal(response.brief?.state, response.brief?.revision)),
        takeWhile((terminal) => !terminal, true),
        takeUntil(this.reset$),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => (this.pollActive = false))
      )
      .subscribe({
        next: (terminal) => {
          if (!terminal) return;
          done = true;
          // Still busy until the card has read the new brief: what is on screen is the old revision.
          this.refresh$.next();
        },
        complete: () => {
          if (done || ticks < WEEKLY_BRIEF_MAX_POLL_ATTEMPTS) return;
          this.generating.set(false);
          this.pollTimedOut.set(true);
        },
      });
  }

  private reset(): void {
    this.reset$.next();
    this.closeDialog();
    this.generating.set(false);
    this.pollTimedOut.set(false);
    this.refreshFailed.set(false);
    this.sharing.set(false);
    this.notice.set(null);
    this.sent.set(null);
  }

  private initState(): Signal<FormationStatusCardState> {
    const uid$ = toObservable(computed(() => (this.enabled() ? this.projectUid() : null))).pipe(distinctUntilChanged());
    return toSignal(
      combineLatest([uid$, toObservable(this.reloadKey)]).pipe(
        tap(() => this.reset()),
        switchMap(([uid]) => {
          if (!uid) return of<FormationStatusCardState>({ status: 'loading' });
          return this.refresh$.pipe(
            map(() => true),
            startWith(false),
            switchMap((isRefresh) => this.readState(uid, isRefresh))
          );
        })
      ),
      { initialValue: { status: 'loading' } as FormationStatusCardState }
    );
  }

  /** A refresh keeps what is on screen: no skeleton, and a failed read leaves the card as it was. */
  private readState(uid: string, isRefresh: boolean) {
    const read$ = this.formationService.getFormationStatusBrief(uid).pipe(
      tap((data) => {
        this.generating.set(false);
        this.pollTimedOut.set(false);
        this.refreshFailed.set(false);
        // Someone else's generation, or one from before this page load.
        if (data.brief?.state === 'generating' && data.committee) this.poll(data.committee.uid, undefined);
      }),
      map((data): FormationStatusCardState => ({ status: 'ready', data })),
      catchError((error: HttpErrorResponse) => {
        if (isNotTeam(error)) return of<FormationStatusCardState>({ status: 'hidden' });
        console.error('[formation-brief-card] failed to read the brief', error);
        if (!isRefresh) return of<FormationStatusCardState>({ status: 'error' });
        this.generating.set(false);
        this.refreshFailed.set(true);
        return EMPTY;
      })
    );
    return isRefresh ? read$ : read$.pipe(startWith<FormationStatusCardState>({ status: 'loading' }));
  }

  /** Read from the group page's own endpoint once a brief is on screen; it answers an empty list on any failure. */
  private initActionItems(): Signal<WeeklyBriefActionItem[]> {
    return toSignal(
      toObservable(this.briefKey).pipe(
        switchMap((key) => {
          if (!key) return of<WeeklyBriefActionItem[]>([]);
          return this.weeklyBriefService.getActionItems(key.split('|')[0]).pipe(
            map(({ items }) => items),
            startWith<WeeklyBriefActionItem[]>([])
          );
        })
      ),
      { initialValue: [] as WeeklyBriefActionItem[] }
    );
  }

  private initStatusLine(): Signal<WeeklyBriefStatusLine | null> {
    return toSignal(
      toObservable(this.briefKey).pipe(
        switchMap((key) => {
          if (!key) return of(null);
          return this.weeklyBriefService.getStatusLine(key.split('|')[0]).pipe(
            map(({ status_line: line }) => line),
            startWith(null)
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initSharedLabel(): string | null {
    const view = this.view();
    const sent = this.sent();
    if (view?.text && sent && sent.briefKey === this.briefKey()) return `Emailed to the group on ${dayLabel(sent.at)}`;
    return view?.sharedLabel ?? null;
  }

  private toView(data: FormationStatusBriefResponse): FormationStatusCardView {
    const brief = data.brief;
    const text = brief && brief.state !== 'generating' && brief.brief_text?.trim() ? brief.brief_text : null;
    return {
      data,
      text,
      committeeLabel: committeeLabel(data),
      emptyMessage: emptyMessage(data),
      weekLabel: brief && text ? formatUtcDateRangeLabel(brief.window_start, brief.window_end) : '',
      statusLabel: brief && text ? statusLabel(brief.state) : '',
      footerLabel: brief && text ? footerLabel(brief.source_kinds ?? [], brief.updated_at) : '',
      sharedLabel: text ? sharedLabel(data) : null,
      groupLinkLabel: data.can_edit_group ? 'Edit in group' : 'Open in group',
    };
  }
}

/** Only the team refusal hides the card; a refused committee read is a failed read like any other. */
function isNotTeam(error: HttpErrorResponse): boolean {
  return error.status === 403 && (error.error as { code?: string } | null)?.code === FORMATION_TEAM_REQUIRED_CODE;
}

function committeeLabel({ committee, committee_state: state }: FormationStatusBriefResponse): string {
  if (!committee) return '';
  return state === 'only' ? `Using ${committee.name} (the only group on this project)` : committee.name;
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

/** "Sources: … · Updated <date>", from only what the brief itself carries. */
function footerLabel(kinds: string[], updatedAt: string): string {
  const labels = kinds.map((kind) => WEEKLY_BRIEF_SOURCE_KIND_LABELS[kind]).filter(Boolean);
  const sources = labels.length ? `Sources: ${labels.join(', ')}` : '';
  return [sources, updatedAt ? `Updated ${dayLabel(updatedAt)}` : ''].filter(Boolean).join(' · ');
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
