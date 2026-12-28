// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import {
  COMPANY_CODES_CONTACT_URL,
  EVENT_COMPANY_CODES_FLAG,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  ORG_COMPANY_CODES_DESCRIPTION,
  ORG_COMPANY_CODES_EMPTY_MESSAGE,
  ORG_COMPANY_CODES_LIST_ERROR_MESSAGE,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import type { OrgCompanyCodesState } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, combineLatest, map, of, startWith, Subject, switchMap } from 'rxjs';

import { OrgCompanyCodeCardComponent } from '../org-company-code-card/org-company-code-card.component';

/**
 * A company's event codes (#7721, #7814), for its admins and Viewers. The BFF decides who may read and share them; the
 * flag here only keeps the section from being asked for. The list holds no code: each card fetches its own.
 */
@Component({
  selector: 'lfx-org-company-codes',
  imports: [ButtonComponent, OrgCompanyCodeCardComponent, SkeletonModule],
  templateUrl: './org-company-codes.component.html',
})
export class OrgCompanyCodesComponent {
  private readonly eventsService = inject(EventsService);
  private readonly flagOn = inject(FeatureFlagService).getBooleanFlag(EVENT_COMPANY_CODES_FLAG, false);

  public readonly orgUid = input.required<string>();

  protected readonly description = ORG_COMPANY_CODES_DESCRIPTION;
  protected readonly emptyMessage = ORG_COMPANY_CODES_EMPTY_MESSAGE;
  protected readonly listErrorMessage = ORG_COMPANY_CODES_LIST_ERROR_MESSAGE;
  protected readonly contactUrl = COMPANY_CODES_CONTACT_URL;

  protected readonly state = signal<OrgCompanyCodesState>({ status: 'hidden' });
  private readonly retry$ = new Subject<void>();

  public constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    combineLatest([toObservable(this.orgUid), toObservable(computed(() => this.flagOn()))])
      .pipe(
        switchMap(([orgUid, isOffered]) => {
          if (!isOffered) return of<OrgCompanyCodesState>({ status: 'hidden' });
          return this.retry$.pipe(
            map(() => true),
            startWith(false),
            switchMap((isRetry) =>
              this.eventsService.getOrgCompanyCodes(orgUid).pipe(
                map(
                  (list): OrgCompanyCodesState => ({
                    status: 'ready',
                    canShare: list.canShare,
                    domains: list.domains,
                    codes: list.codes.map((row) => ({
                      ...row, // A page slug, or the event ID stored when none resolved: the register route takes both (#7822).
                      hasLink: SHARE_KIT_SLUG_PATTERN.test(row.eventSlug) || EVENT_WORKSPACE_EVENT_ID_PATTERN.test(row.eventSlug),
                    })),
                  })
                ),
                // A refusal (not an admin or Viewer, or the flag is off) shows nothing; anything else is an outage to retry.
                catchError((error: HttpErrorResponse) => {
                  const refused = error.status === 403 || error.status === 404;
                  // The status only: an outage is worth a line, a refusal is expected.
                  if (!refused) console.error('Company event codes could not be read', error.status);
                  return of<OrgCompanyCodesState>({ status: refused ? 'hidden' : 'error' });
                }),
                // Hidden until the first answer, so someone who is refused never sees the section flash.
                startWith<OrgCompanyCodesState>({ status: isRetry ? 'loading' : 'hidden' })
              )
            )
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.state.set(state));
  }

  protected reload(): void {
    this.retry$.next();
  }
}
