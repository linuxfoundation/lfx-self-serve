// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { AuditOverview, AuditReview, AuditSite, SitePreviewShot } from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { catchError, from, map, mergeMap, of, Subscription } from 'rxjs';

import { AuditService } from './audit.service';
import { WebsiteOverviewComponent } from './website-overview.component';

@Component({
  selector: 'lfx-marketing-os-websites-audit',
  providers: [AuditService],
  imports: [DatePipe, RouterLink, UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiSpinnerComponent, WebsiteOverviewComponent],
  templateUrl: './marketing-os-websites-audit.component.html',
  styleUrl: './audit.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsWebsitesAuditComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(AuditService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly overviewRef = viewChild(WebsiteOverviewComponent);
  private listSub?: Subscription;
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly all = signal<AuditSite[] | null>(null);
  protected readonly sites = computed(() => this.all()?.filter((site) => site.approved) ?? null);
  protected readonly siteId = computed(() => this.params().get('siteId'));
  protected readonly current = computed(() => this.sites()?.find((site) => site.id === this.siteId()));
  protected readonly development = computed(() => this.editorFor(this.current()));
  protected readonly routeKey = computed(() => [this.siteId(), this.params().get('pageId'), this.query().get('check'), this.query().get('item')].join('/'));
  protected readonly list = signal(false);
  protected readonly error = signal('');
  protected readonly reviews = signal<AuditReview[]>([]);
  protected readonly reviewFailed = signal(false);
  protected readonly summaries = signal<Record<string, AuditOverview | null>>({});
  protected readonly previews = signal<Record<string, SitePreviewShot | null>>({});
  protected readonly root = '../'.repeat(this.route.snapshot.url.length) + 'sites';

  public constructor() {
    this.destroyRef.onDestroy(() => this.listSub?.unsubscribe());
    this.load();
  }

  public canLeave(): boolean | Promise<boolean> {
    return this.overviewRef()?.canLeave() ?? true;
  }

  protected load(): void {
    this.listSub?.unsubscribe();
    this.listSub = new Subscription();
    const runSub = this.listSub;
    this.error.set('');
    runSub.add(
      this.api
        .sites()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (sites) => {
            this.all.set(sites);
            if (this.siteId()) return;
            const visible = sites.filter((site) => site.approved);
            if (visible.some((site) => this.editorFor(site))) this.loadReviews();
            // Bound initial overview reads to one emission per site so active audits on the first four
            // sites never starve card 5+; run ongoing polling separately with clean teardown.
            runSub.add(
              from(visible)
                .pipe(
                  mergeMap(
                    (site) =>
                      this.api.overviewOnce(site).pipe(
                        catchError(() => of(null)),
                        map((data) => ({ site, data }))
                      ),
                    4
                  ),
                  takeUntilDestroyed(this.destroyRef)
                )
                .subscribe(({ site, data }) => {
                  this.summaries.update((old) => ({ ...old, [site.id]: data }));
                  if (data?.running) {
                    runSub.add(
                      this.api
                        .pollRunningOverview(site)
                        .pipe(
                          catchError(() => of(null)),
                          takeUntilDestroyed(this.destroyRef)
                        )
                        .subscribe((updated) => {
                          if (updated) this.summaries.update((old) => ({ ...old, [site.id]: updated }));
                        })
                    );
                  }
                })
            );
            runSub.add(
              from(visible)
                .pipe(
                  mergeMap(
                    (site) =>
                      this.api.preview(site).pipe(
                        catchError(() => of(null)),
                        map((shot) => ({ site, shot }))
                      ),
                    2
                  ),
                  takeUntilDestroyed(this.destroyRef)
                )
                .subscribe(({ site, shot }) => this.previews.update((old) => ({ ...old, [site.id]: shot })))
            );
          },
          error: (error) => this.error.set(this.api.mos.failure(error, 'Couldn’t load websites. Try again.').message),
        })
    );
  }

  protected loadReviews(): void {
    this.reviewFailed.set(false);
    this.api
      .reviews()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => this.reviews.set(items.filter((item) => this.sites()?.some((site) => this.editorFor(site)?.id === item.siteId))),
        error: () => this.reviewFailed.set(true),
      });
  }

  protected editorFor(site: AuditSite | undefined): AuditSite | undefined {
    if (!site?.draftSiteId || !this.api.mos.session()?.features?.['siteEditor']) return undefined;
    return this.all()?.find((row) => row.id === site.draftSiteId && row.canEdit === true && row.approved === false);
  }
}
