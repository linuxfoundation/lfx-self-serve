// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE } from '@lfx-one/shared/constants';
import type {
  OrgLensFoundationsAndProjectsResponse,
  OrgLensMeetingPanelRow,
  OrgLensMeetingTypeCounts,
  OrgLensSectionOutcome,
  OrgLensTilePanelData,
} from '@lfx-one/shared/interfaces';
import { OrgLensFoundationsService } from '@services/org-lens-foundations.service';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { classifySectionError, sectionEmptyState } from '@shared/utils/org-lens-empty-state.utils';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, endWith, filter, of, switchMap, take, takeUntil, tap } from 'rxjs';

import { MeetingsPanelComponent } from '../../../components/org-overview-foundations-and-projects/components/tile-panels/meetings-panel.component';
import { toMeetingPanelRows, toMeetingTypeChips } from '../../../components/org-overview-foundations-and-projects/helpers/tile-panels.helper';

/** Foundations listed on the page; the rest are in the panel. */
const VISIBLE_FOUNDATIONS = 5;

/**
 * This week's meetings, from the read behind the Overview's Meetings This Week tile so the two pages show the same figures.
 * Always the current week: the page's time range does not apply.
 */
@Component({
  selector: 'lfx-org-meetings-this-week',
  imports: [DecimalPipe, NgTemplateOutlet, OrgLensEmptyStateComponent, SkeletonModule],
  templateUrl: './org-meetings-this-week.component.html',
})
export class OrgMeetingsThisWeekComponent {
  // Private injections
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly foundationsService = inject(OrgLensFoundationsService);
  private readonly drawer = inject(UiDrawerService);

  // Simple WritableSignals
  protected readonly loading = signal(true);
  private readonly loadOutcome = signal<Exclude<OrgLensSectionOutcome, 'empty'>>('records');
  /** Bumped by Retry; part of the request key so the same company re-issues the read. */
  private readonly attempt = signal(0);

  // Complex computed
  /** The `/api/orgs/:orgUid/lens/*` key, which is not the analytics key the page's other sections read by. Empty until the company is known. */
  protected readonly lensKey: Signal<string> = computed(() => this.lensCompany.company().lensKey);
  private readonly lensKey$ = toObservable(this.lensKey);
  private readonly response: Signal<OrgLensFoundationsAndProjectsResponse> = this.initResponse();

  protected readonly companyName: Signal<string> = computed(() => this.lensCompany.company().name);
  protected readonly counts: Signal<OrgLensMeetingTypeCounts> = computed(() => this.response().statStrip.meetingsThisWeek);
  protected readonly typeSummary: Signal<string> = computed(() =>
    toMeetingTypeChips(this.counts())
      .map((chip) => `${chip.label} (${chip.count})`)
      .join(', ')
  );
  protected readonly foundations: Signal<OrgLensMeetingPanelRow[]> = computed(() => toMeetingPanelRows(this.response().rows));
  protected readonly visibleFoundations: Signal<OrgLensMeetingPanelRow[]> = computed(() => this.foundations().slice(0, VISIBLE_FOUNDATIONS));
  protected readonly hasMore: Signal<boolean> = computed(() => this.foundations().length > VISIBLE_FOUNDATIONS);
  protected readonly emptyState = computed(() => sectionEmptyState(this.loadOutcome()));

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  protected openPanel(): void {
    const key = this.lensKey();
    const data: OrgLensTilePanelData = {
      companyName: this.companyName(),
      lensKey: key,
      isCdp: this.lensCompany.isCdp(),
      strip: this.response().statStrip,
      rows: this.response().rows,
      // The panel's footer links to this page.
      footerLink: null,
      projectLinkBase: null,
    };
    const ref = this.drawer.open(MeetingsPanelComponent, { width: 560, data });
    // The drawer lives outside the section. Close it on a company change or when this section is destroyed.
    this.lensKey$
      .pipe(
        endWith(''),
        filter((current) => current !== key),
        take(1),
        takeUntil(ref.closed)
      )
      .subscribe(() => ref.close());
  }

  // Private initializers
  private initResponse(): Signal<OrgLensFoundationsAndProjectsResponse> {
    // A string key, so an in-place rewrite of the selected account with the same id does not refetch.
    const requestKey$ = toObservable(computed(() => (this.lensKey() ? `${this.lensKey()}|${this.attempt()}` : '')));

    return toSignal(
      requestKey$.pipe(
        tap(() => {
          this.loading.set(true);
          this.loadOutcome.set('records');
        }),
        switchMap((key) => {
          if (!key) return of(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE);
          return this.foundationsService.getFoundationsAndProjects(key.split('|')[0]).pipe(
            tap(() => this.loading.set(false)),
            catchError((error: unknown) => {
              console.error("Failed to load this week's meetings", error);
              this.loading.set(false);
              this.loadOutcome.set(classifySectionError(error));
              return of(ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE);
            })
          );
        })
      ),
      { initialValue: ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE }
    );
  }
}
