// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, PLATFORM_ID, Signal, viewChildren } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_MENTEE_FIND_PROGRAM_LABEL,
  MENTORSHIP_MENTEE_SHELL_TITLE,
  MENTORSHIP_MENTEE_STIPEND_TAB,
  MENTORSHIP_MENTEE_TABS,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeApplication, MentorshipMenteeOverview, MentorshipMenteePageTab, TabOption } from '@lfx-one/shared/interfaces';
import { buildMentorshipMenteeOverview, buildMentorshipProgramsUrl, findMentorshipMenteeStipendApplication } from '@lfx-one/shared/utils';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { catchError, filter, map, of, switchMap } from 'rxjs';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

/**
 * Shell for the mentee experience — owns the page H1 ("My Mentorship"), the
 * "Find a Program" button, and the underline tab bar (Overview, My Tasks, Mentee
 * Profile — always all three; My Tasks renders its own empty state — then Stipend,
 * only for an accepted or graduated mentee of a paid program, until 6 months after the term ends).
 *
 * The shell reads the same cached applications as its tabs to decide whether to show
 * "Find a Program", the "N open" badge on My Tasks and the Stipend tab. A failed read
 * hides all three; the routed tab shows the error and its Retry refreshes the shell
 * through `menteeApplicationsRevision`. The shell also re-reads after each navigation,
 * so a read that succeeds in another tab after the shell's failed brings them back.
 */
@Component({
  selector: 'lfx-mentorship-mentee-page',
  imports: [RouterOutlet, PageHeaderComponent],
  templateUrl: './mentee-page.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenteePageComponent {
  private readonly router = inject(Router);
  private readonly menteeService = inject(MentorshipMenteeService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly tabBtns = viewChildren<ElementRef<HTMLButtonElement>>('tabBtn');

  protected readonly title = MENTORSHIP_MENTEE_SHELL_TITLE;
  protected readonly findProgramLabel = MENTORSHIP_MENTEE_FIND_PROGRAM_LABEL;
  protected readonly findProgramUrl = buildMentorshipProgramsUrl(environment.urls.mentorship);
  private readonly currentUrl: Signal<string> = this.initCurrentUrl();
  /** The mentee's applications, or null while loading or after a failed read. */
  private readonly applications: Signal<MentorshipMenteeApplication[] | null> = this.initApplications();

  /** The overview derived from the mentee's applications, or null while loading or after a failed read. */
  private readonly overview = computed<MentorshipMenteeOverview | null>(() => {
    const applications = this.applications();
    return applications ? buildMentorshipMenteeOverview(applications) : null;
  });

  protected readonly tabs = computed<readonly TabOption<MentorshipMenteePageTab>[]>(() => {
    const applications = this.applications();
    return applications && findMentorshipMenteeStipendApplication(applications)
      ? [...MENTORSHIP_MENTEE_TABS, MENTORSHIP_MENTEE_STIPEND_TAB]
      : MENTORSHIP_MENTEE_TABS;
  });

  protected readonly showFindProgram = computed(() => this.overview()?.phase === 'applicant');

  protected readonly openTaskCount = computed(() => this.overview()?.openTaskCount ?? 0);

  protected readonly activeTab = computed<MentorshipMenteePageTab>(() => this.resolveActiveTab(this.currentUrl()));

  /** The tab value that should show the open-task count badge, or null if none. */
  protected readonly tabWithCount = computed<MentorshipMenteePageTab | null>(() => (this.openTaskCount() > 0 ? 'tasks' : null));

  protected onTabClick(tab: MentorshipMenteePageTab): void {
    void this.router.navigate(['/mentorship/mentee', tab]);
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const tabValues = this.tabs().map((tab) => tab.value);
    const current = tabValues.indexOf(this.activeTab());
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (current + 1) % tabValues.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + tabValues.length) % tabValues.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabValues.length - 1;
    if (next === null) return;

    event.preventDefault();
    this.onTabClick(tabValues[next]);
    if (isPlatformBrowser(this.platformId)) {
      this.tabBtns()[next]?.nativeElement.focus();
    }
  }

  private initApplications(): Signal<MentorshipMenteeApplication[] | null> {
    // A cached response replays without a request, so re-reading on navigation only fetches
    // when the slot is empty, as it is after a failed read.
    const reread = computed(() => [this.menteeService.menteeApplicationsRevision(), this.currentUrl()]);
    return toSignal(
      toObservable(reread).pipe(
        switchMap(() =>
          this.menteeService.getMenteeApplications().pipe(
            map((response): MentorshipMenteeApplication[] | null => response.data),
            // The routed tab surfaces the failure; the shell just hides its extras.
            catchError(() => of(null))
          )
        )
      ),
      { initialValue: null }
    );
  }

  private initCurrentUrl(): Signal<string> {
    return toSignal(
      this.router.events.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        map((event) => event.urlAfterRedirects),
        takeUntilDestroyed(this.destroyRef)
      ),
      { initialValue: this.router.url }
    );
  }

  private resolveActiveTab(url: string): MentorshipMenteePageTab {
    const segments = this.router.parseUrl(url).root.children['primary']?.segments ?? [];
    const last = segments[segments.length - 1]?.path;
    if (last === 'tasks') return 'tasks';
    if (last === 'profile') return 'profile';
    if (last === 'stipend') return 'stipend';
    return 'overview';
  }
}
