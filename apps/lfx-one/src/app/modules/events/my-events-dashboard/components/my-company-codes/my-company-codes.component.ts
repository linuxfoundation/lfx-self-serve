// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import { EVENT_COMPANY_CODES_FLAG } from '@lfx-one/shared/constants';
import type { MyCompanyCode } from '@lfx-one/shared/interfaces';
import { companyCodeDiscountLabel, companyCodeEventWhen, formatAnnouncementDateLabel } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { catchError, map, of, switchMap } from 'rxjs';

/** "Codes for you" (#7814): the company codes shared with the person's verified emails. Nothing shows without one. */
@Component({
  selector: 'lfx-my-company-codes',
  imports: [ButtonComponent, TagComponent],
  templateUrl: './my-company-codes.component.html',
})
export class MyCompanyCodesComponent {
  private readonly eventsService = inject(EventsService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly cards = signal<(MyCompanyCode & { when: string; discountLabel: string; expires: string })[]>([]);

  public constructor() {
    const flagOn = inject(FeatureFlagService).getBooleanFlag(EVENT_COMPANY_CODES_FLAG, false);
    if (!this.isBrowser) return;

    toObservable(flagOn)
      .pipe(
        switchMap((on) => {
          if (!on) return of([]);
          return this.eventsService.getMyCompanyCodes().pipe(
            map((list) => list.codes),
            // Hidden on any failure: the section is an extra, and the emailed link still works.
            catchError((error: HttpErrorResponse) => {
              if (error.status !== 403 && error.status !== 404) console.error('Company codes for you could not be read', error.status);
              return of([]);
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((codes) =>
        this.cards.set(
          codes.map((code) => ({
            ...code,
            when: companyCodeEventWhen(code.startDate, code.endDate),
            discountLabel: companyCodeDiscountLabel(code.discount.method, code.discount.value, code.discount.currency),
            expires: formatAnnouncementDateLabel(code.expiresOn),
          }))
        )
      );
  }

  /** A button and a full page load, not a link: the code is in no `href`, and the app takes it out of the address first. */
  protected register(path: string): void {
    if (this.isBrowser) this.navigate(path);
  }

  private navigate(path: string): void {
    window.location.assign(path);
  }
}
