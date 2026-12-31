// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, linkedSignal, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import {
  MENTORSHIP_ACTIVITY_LOG_FLAG,
  MENTORSHIP_ADMIN_PROGRAM_LOAD_ERROR_MESSAGE,
  MENTORSHIP_ADMIN_PROGRAM_NO_ACCESS_MESSAGE,
  MENTORSHIP_ADMIN_PROGRAM_NO_ACCESS_TITLE,
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTOR_REQUESTS_OFF_MESSAGE,
  MENTORSHIP_MENTOR_REQUESTS_ON_MESSAGE,
  MENTORSHIP_MENTOR_REQUESTS_SAVE_FAILED_MESSAGE,
  MENTORSHIP_PROGRAM_HIDDEN_MESSAGE,
  MENTORSHIP_PROGRAM_HIDE_BLOCKED_MESSAGE,
  MENTORSHIP_PROGRAM_PUBLISHED_STATUSES,
  MENTORSHIP_PROGRAM_UNHIDDEN_MESSAGE,
  MENTORSHIP_PROGRAM_UNHIDE_BLOCKED_MESSAGE,
  MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE,
} from '@lfx-one/shared/constants';
import {
  Lens,
  MentorshipAdminProgramPage,
  MentorshipProgram,
  MentorshipProgramDetailTab,
  MentorshipProgramDetailTabSource,
  MentorshipProgramVisibilityAction,
} from '@lfx-one/shared/interfaces';
import { getMentorshipAdminBasePath, getMentorshipLensQueryParams, getMentorshipProgramDetailTabs } from '@lfx-one/shared/utils';
import { FeatureFlagService } from '@services/feature-flag.service';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { catchError, map, of, startWith, switchMap, take, tap } from 'rxjs';

import { ProgramTabUrlService } from '../../services/program-tab-url.service';
import { ActivityTabComponent } from './components/activity-tab/activity-tab.component';
import { CurrentMenteesTabComponent } from './components/current-mentees-tab/current-mentees-tab.component';
import { MentorsTabComponent } from './components/mentors-tab/mentors-tab.component';
import { PastMenteesTabComponent } from './components/past-mentees-tab/past-mentees-tab.component';
import { ProgramDetailHeaderComponent } from './components/program-detail-header/program-detail-header.component';
import { TermsTabComponent } from './components/terms-tab/terms-tab.component';

/** Why the page could not be shown: the caller may not manage the program, it does not exist, or the read failed. */
type ProgramPageError = 'no-access' | 'not-found' | 'failed';

/**
 * Admin program-detail page. Loads a program by id and hosts the underline tabs (current mentees, past mentees,
 * mentors, terms); a pending program has no mentees or mentors yet, so it shows Terms only. The header, the four
 * counts and the term options come from one BFF read; Current Mentees then reads its own pages. A failed read shows
 * an inline error with Retry, or a no-access or not-found state for a 403 or a 404. Past Mentees, Mentors and Terms
 * each read their own pages.
 */
@Component({
  selector: 'lfx-mentorship-program-detail',
  imports: [
    ButtonComponent,
    EmptyStateComponent,
    RouteLoadingComponent,
    ProgramDetailHeaderComponent,
    CurrentMenteesTabComponent,
    PastMenteesTabComponent,
    MentorsTabComponent,
    TermsTabComponent,
    ActivityTabComponent,
  ],
  templateUrl: './program-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgramDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly mentorshipAdminService = inject(MentorshipAdminService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly programTabUrlService = inject(ProgramTabUrlService);

  protected readonly isLoading = signal(true);
  protected readonly page = signal<MentorshipAdminProgramPage | null>(null);
  protected readonly pageError = signal<ProgramPageError | null>(null);
  protected readonly visibilityBusy = signal(false);
  protected readonly mentorRequestsBusy = signal(false);
  protected readonly noAccessTitle = MENTORSHIP_ADMIN_PROGRAM_NO_ACCESS_TITLE;
  protected readonly noAccessMessage = MENTORSHIP_ADMIN_PROGRAM_NO_ACCESS_MESSAGE;
  protected readonly loadErrorMessage = MENTORSHIP_ADMIN_PROGRAM_LOAD_ERROR_MESSAGE;
  private readonly lens = this.route.snapshot.data['lens'] as Lens | undefined;
  /** The lens's program list and edit wizard: the Me lens's Admin, or the Project lens's Mentorship Programs (lfx-mentorship#398). */
  protected readonly basePath = getMentorshipAdminBasePath(this.lens);
  /** The lens's project in `?project=` on the back link and Edit; this page has route params, so nothing backfills it. */
  protected readonly lensQueryParams = computed(() => getMentorshipLensQueryParams(this.lens, this.projectContextService.activeContext()?.slug));

  private readonly reloadCount = signal(0);
  /** Bumped by every page read and silent refresh; only the latest one may write the page. */
  private pageRequest = 0;

  protected readonly programId = toSignal(this.route.paramMap.pipe(map((params) => params.get('programId') ?? '')), { initialValue: '' });
  /**
   * Whether the Activity tab is listed: the flag is on and the access route says the viewer can read the program's history
   * (`auditor`). Read once per program. A mentor reaches this page as a manager but is not an auditor, so they never see it.
   */
  protected readonly showActivity: Signal<boolean> = this.initShowActivity();
  protected readonly terms = computed(() => this.page()?.terms ?? []);
  /** Upstream `published` programs are the only ones whose mentors have public pages. */
  protected readonly programPublished = computed(() => {
    const status = this.page()?.program.status;
    return status !== undefined && MENTORSHIP_PROGRAM_PUBLISHED_STATUSES.includes(status);
  });
  protected readonly tabCounts = computed(() => this.page()?.tabCounts ?? { currentMentees: null, pastMentees: null, mentors: null, terms: null });
  /** The loaded program and the tabs it shows: all four, or Terms only for a pending program, then Activity when listed. */
  private readonly tabSource = computed<MentorshipProgramDetailTabSource>(() => {
    const page = this.page();
    return {
      programId: page?.program.id ?? '',
      tabs: getMentorshipProgramDetailTabs(page?.program.status ?? 'in-progress', this.showActivity()).map((tab) => tab.value),
    };
  });
  /** The tab the URL's `?tab=` names, until the admin picks one; another program reads its own URL again. */
  private readonly requestedTab = linkedSignal<string, string | null>({
    source: this.programId,
    computation: () => this.route.snapshot.queryParamMap.get('tab'),
  });
  /**
   * Opens on the requested tab when the program shows it, else on the program's first tab: Current Mentees, or Terms for
   * a pending program. A read of the same program keeps the open tab while the program still shows it, so a status change
   * on refresh only moves the admin off a tab that is gone. Activity alone may still open later: it is listed only once
   * its access read answers. Another program, reached by a route change that reuses this page, opens on its own tab.
   */
  protected readonly activeTab = linkedSignal<MentorshipProgramDetailTabSource & { requested: string | null }, MentorshipProgramDetailTab>({
    source: () => ({ ...this.tabSource(), requested: this.requestedTab() }),
    computation: ({ programId, tabs, requested }, previous): MentorshipProgramDetailTab => {
      const requestedTab = tabs.find((tab) => tab === requested);
      const settled = previous && previous.source.programId === programId && previous.source.requested === requested ? previous.value : null;
      if (requestedTab && (settled === null || requestedTab === 'activity')) return requestedTab;
      return settled !== null && tabs.includes(settled) ? settled : tabs[0];
    },
  });
  /** Where a mentee's name opens Mentee details: this path plus the application id. */
  protected readonly menteeDetailsPath = computed(() => `${this.basePath}/${this.programId()}/applications`);
  /** Names the tab to come back to, and the lens's project. */
  protected readonly menteeDetailsQueryParams = computed((): Record<string, string> => ({ ...this.lensQueryParams(), tab: this.activeTab() }));
  /** Handed to Current Mentees, which may call it after it has been destroyed; once this page is gone it reads nothing. */
  protected readonly countsRefresh: () => void = this.refreshCounts.bind(this);

  public constructor() {
    this.initPageReads();
  }

  /** The tab goes into the URL too, so Back from a mentee's details, or a refresh, lands on it again. */
  protected onTabChange(tab: MentorshipProgramDetailTab): void {
    this.requestedTab.set(tab);
    // Set too: picking the tab the URL named but the program did not show changes no request.
    this.activeTab.set(tab);
    this.programTabUrlService.write(tab);
  }

  /** Opens the enroll wizard in edit mode for this program. */
  protected onEditProgram(): void {
    void this.router.navigate([this.basePath, 'enroll'], { queryParams: { ...this.lensQueryParams(), programId: this.programId() } });
  }

  /**
   * Hides or unhides the program, then reads the header again so the status badge follows. A 409 (a hide meeting active
   * applications, or a status that no longer allows the change) shows why and reads the header again too; an impersonation
   * 403 shows the server's text; anything else shows a generic failure. The write is not tied to this page, so leaving it
   * after the confirm still lands the change and its toast, as the tabs' writes do.
   */
  protected onVisibilityChange(action: MentorshipProgramVisibilityAction): void {
    const programId = this.programId();
    if (!programId || this.visibilityBusy()) return;
    this.visibilityBusy.set(true);
    this.mentorshipAdminService.setProgramVisibility(programId, action).subscribe({
      next: () => {
        this.visibilityBusy.set(false);
        this.showToast('success', 'Success', action === 'hide' ? MENTORSHIP_PROGRAM_HIDDEN_MESSAGE : MENTORSHIP_PROGRAM_UNHIDDEN_MESSAGE);
        this.refreshCounts();
      },
      error: (err: unknown) => {
        this.visibilityBusy.set(false);
        this.onVisibilityError(action, err);
      },
    });
  }

  /**
   * Saves the "Accept mentor requests" setting. The toggle shows the new value at once, with whether requests are open
   * unknown until upstream says, and goes back to the old values when the save fails. Either way the header is read again,
   * for upstream's `mentorRequestsOpen` or for anything a dropped read missed. An impersonation 403 shows the server's text,
   * anything else a generic failure. Like the other header writes, it is not tied to this page.
   */
  protected onMentorRequestsChange(accept: boolean): void {
    const programId = this.programId();
    const program = this.page()?.program;
    if (!programId || !program || this.mentorRequestsBusy()) return;
    const previous = { acceptMentorRequests: program.acceptMentorRequests, mentorRequestsOpen: program.mentorRequestsOpen };
    this.mentorRequestsBusy.set(true);
    this.patchProgram({ acceptMentorRequests: accept, mentorRequestsOpen: undefined });
    this.mentorshipAdminService.setMentorRequests(programId, accept).subscribe({
      next: () => {
        this.mentorRequestsBusy.set(false);
        this.showToast('success', 'Success', accept ? MENTORSHIP_MENTOR_REQUESTS_ON_MESSAGE : MENTORSHIP_MENTOR_REQUESTS_OFF_MESSAGE);
        this.refreshCounts();
      },
      error: (err: unknown) => {
        this.mentorRequestsBusy.set(false);
        if (programId === this.programId()) this.patchProgram(previous);
        this.refreshCounts();
        const isImpersonation = err instanceof HttpErrorResponse && err.status === 403 && err.error?.code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE;
        this.showToast(
          'error',
          'Error',
          isImpersonation ? serverAuthoredMessage(err, MENTORSHIP_MENTOR_REQUESTS_SAVE_FAILED_MESSAGE) : MENTORSHIP_MENTOR_REQUESTS_SAVE_FAILED_MESSAGE
        );
      },
    });
  }

  /** Reads the page again, keeping the tab the admin is on. */
  protected onRetry(): void {
    this.reloadCount.update((count) => count + 1);
  }

  /**
   * Reads the header, counts and terms again without the loading state, so the open tab keeps its page, filters and
   * toasts. A failed read keeps the numbers on screen; the next decision or Retry reads them again. An answer is
   * dropped once a later refresh, a Retry or a route change to another program has started its own read.
   */
  protected refreshCounts(): void {
    const programId = this.programId();
    if (!programId) return;
    const request = ++this.pageRequest;
    this.mentorshipAdminService
      .getProgram(programId)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          if (request === this.pageRequest && programId === this.programId()) this.page.set(page);
        },
        error: () => undefined,
      });
  }

  private initShowActivity(): Signal<boolean> {
    const activityFlag = this.featureFlagService.getBooleanFlag(MENTORSHIP_ACTIVITY_LOG_FLAG, false);
    const source = computed(() => ({ programId: this.programId(), enabled: activityFlag() }));
    return toSignal(
      toObservable(source).pipe(
        switchMap(({ programId, enabled }) =>
          // Hidden until this program's answer arrives, so a reused page never lists the tab on the last program's access.
          enabled && programId ? this.mentorshipAdminService.getProgramActivityAccess(programId).pipe(startWith(false)) : of(false)
        )
      ),
      { initialValue: false }
    );
  }

  /** Reads the page for the route's program, again on a retry; a read still in flight is dropped. */
  private initPageReads(): void {
    const query = computed(() => ({ programId: this.programId(), reload: this.reloadCount() }));

    toObservable(query)
      .pipe(
        tap(() => {
          this.pageRequest++;
          this.isLoading.set(true);
          this.pageError.set(null);
        }),
        switchMap(({ programId }) => {
          if (!programId) return of({ page: null, error: 'not-found' as ProgramPageError });
          return this.mentorshipAdminService.getProgram(programId).pipe(
            map((page) => ({ page, error: null })),
            catchError((error: HttpErrorResponse) => of({ page: null, error: this.errorKind(error) }))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ page, error }) => {
        this.page.set(page);
        this.pageError.set(error);
        this.isLoading.set(false);
      });
  }

  private onVisibilityError(action: MentorshipProgramVisibilityAction, err: unknown): void {
    const status = err instanceof HttpErrorResponse ? err.status : 0;
    if (status === 409) {
      this.refreshCounts();
      this.showToast('error', 'Error', action === 'hide' ? MENTORSHIP_PROGRAM_HIDE_BLOCKED_MESSAGE : MENTORSHIP_PROGRAM_UNHIDE_BLOCKED_MESSAGE);
      return;
    }
    const isImpersonation = status === 403 && (err as HttpErrorResponse).error?.code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE;
    this.showToast(
      'error',
      'Error',
      isImpersonation ? serverAuthoredMessage(err, MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE) : MENTORSHIP_PROGRAM_VISIBILITY_FAILED_MESSAGE
    );
  }

  /**
   * Shows the mentor requests values on the loaded program, ahead of the header re-read. A page read already on its way is
   * dropped, since it may carry the old values; the caller reads the header again.
   */
  private patchProgram(values: Pick<MentorshipProgram, 'acceptMentorRequests' | 'mentorRequestsOpen'>): void {
    this.pageRequest++;
    this.page.update((page) => (page ? { ...page, program: { ...page.program, ...values } } : page));
  }

  private showToast(severity: 'success' | 'error', summary: string, detail: string): void {
    this.messageService.add({ severity, summary, detail, life: severity === 'error' ? 5000 : 3000 });
  }

  private errorKind(error: HttpErrorResponse): ProgramPageError {
    if (error.status === 403) return 'no-access';
    if (error.status === 404) return 'not-found';
    return 'failed';
  }
}
