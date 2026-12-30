// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgClass } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, PLATFORM_ID, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { RouteLoadingComponent } from '@components/loading/route-loading.component';
import { environment } from '@environments/environment';
import {
  MENTORSHIP_EXPENSIFY_URL,
  MENTORSHIP_MENTEE_APPLICATION_STATUS_CLASSES,
  MENTORSHIP_MENTEE_APPLICATION_STATUS_LABELS,
  MENTORSHIP_MENTEE_STIPEND_AMOUNTS_DESCRIPTION,
  MENTORSHIP_MENTEE_STIPEND_AMOUNTS_LABEL,
  MENTORSHIP_MENTEE_STIPEND_CONTACT,
  MENTORSHIP_MENTEE_STIPEND_EXPENSIFY_LABEL,
  MENTORSHIP_MENTEE_STIPEND_GET_PAID_DESCRIPTION,
  MENTORSHIP_MENTEE_STIPEND_GET_PAID_LABEL,
  MENTORSHIP_MENTEE_STIPEND_GUIDES_TITLE,
  MENTORSHIP_MENTEE_STIPEND_INTRO,
  MENTORSHIP_MENTEE_STIPEND_STEPS,
  MENTORSHIP_MENTEE_STIPEND_STEPS_TITLE,
  MENTORSHIP_MENTEE_STIPEND_TITLE,
  MENTORSHIP_STIPEND_AMOUNTS_PATH,
  MENTORSHIP_STIPEND_GET_PAID_PATH,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeApplication } from '@lfx-one/shared/interfaces';
import { buildMentorshipDocsUrl, findMentorshipMenteeStipendApplication, mentorshipMenteeDisplayStatus } from '@lfx-one/shared/utils';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { catchError, map, of, switchMap, tap } from 'rxjs';

import { ProgramLinkComponent } from '../../components/program-link/program-link.component';

/**
 * The Stipend tab (linuxfoundation/lfx-mentorship#521): how an accepted or graduated mentee of a paid program claims the
 * stipend, until 6 months after the term ends (linuxfoundation/lfx-mentorship#551). The text is the same for every paid program,
 * with no amounts, dates or payment status.
 *
 * `menteeStipendGuard` lets only such a mentee in. The tab reads the same cached applications, and sends the mentee to Overview
 * when they no longer have such an application, or the read fails there, where its error shows. Only the browser redirects: the
 * server render may read the applications without the session cookie, and the browser runs the same check.
 */
@Component({
  selector: 'lfx-mentorship-mentee-stipend',
  imports: [NgClass, ProgramLinkComponent, RouteLoadingComponent],
  templateUrl: './mentee-stipend.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenteeStipendComponent {
  private readonly menteeService = inject(MentorshipMenteeService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly title = MENTORSHIP_MENTEE_STIPEND_TITLE;
  protected readonly intro = MENTORSHIP_MENTEE_STIPEND_INTRO;
  protected readonly stepsTitle = MENTORSHIP_MENTEE_STIPEND_STEPS_TITLE;
  protected readonly steps = MENTORSHIP_MENTEE_STIPEND_STEPS;
  protected readonly guidesTitle = MENTORSHIP_MENTEE_STIPEND_GUIDES_TITLE;
  protected readonly contact = MENTORSHIP_MENTEE_STIPEND_CONTACT;
  protected readonly expensifyLabel = MENTORSHIP_MENTEE_STIPEND_EXPENSIFY_LABEL;
  protected readonly expensifyUrl = MENTORSHIP_EXPENSIFY_URL;
  protected readonly getPaidLabel = MENTORSHIP_MENTEE_STIPEND_GET_PAID_LABEL;
  protected readonly getPaidUrl = buildMentorshipDocsUrl(environment.urls.mentorship, MENTORSHIP_STIPEND_GET_PAID_PATH);
  protected readonly guides = [
    { label: this.getPaidLabel, description: MENTORSHIP_MENTEE_STIPEND_GET_PAID_DESCRIPTION, url: this.getPaidUrl, testId: 'mentee-stipend-get-paid' },
    {
      label: MENTORSHIP_MENTEE_STIPEND_AMOUNTS_LABEL,
      description: MENTORSHIP_MENTEE_STIPEND_AMOUNTS_DESCRIPTION,
      url: buildMentorshipDocsUrl(environment.urls.mentorship, MENTORSHIP_STIPEND_AMOUNTS_PATH),
      testId: 'mentee-stipend-amounts',
    },
  ] as const;

  /** The application the tab is about; `undefined` while it loads. */
  protected readonly application: Signal<MentorshipMenteeApplication | null | undefined> = this.initApplication();

  protected readonly status = computed(() => {
    const application = this.application();
    return application ? mentorshipMenteeDisplayStatus(application) : null;
  });
  protected readonly statusLabel = computed(() => {
    const status = this.status();
    return status ? MENTORSHIP_MENTEE_APPLICATION_STATUS_LABELS[status] : '';
  });
  protected readonly statusClass = computed(() => {
    const status = this.status();
    return status ? MENTORSHIP_MENTEE_APPLICATION_STATUS_CLASSES[status] : '';
  });

  private initApplication(): Signal<MentorshipMenteeApplication | null | undefined> {
    return toSignal(
      toObservable(this.menteeService.menteeApplicationsRevision).pipe(
        switchMap(() =>
          this.menteeService.getMenteeApplications().pipe(
            map((response) => findMentorshipMenteeStipendApplication(response.data)),
            catchError(() => of(null))
          )
        ),
        tap((application) => {
          if (!application && isPlatformBrowser(this.platformId)) void this.router.navigate(['/mentorship/mentee/overview'], { replaceUrl: true });
        })
      ),
      { initialValue: undefined }
    );
  }
}
