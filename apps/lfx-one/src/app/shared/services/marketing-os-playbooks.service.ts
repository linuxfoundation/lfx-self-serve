// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MarketingOsCampaignIntake, MarketingOsCampaignRun, MarketingOsPlaybookOverview, MarketingOsPlaybookSource } from '@lfx-one/shared/interfaces';
import { isUuid, marketingOsSpaceRows } from '@lfx-one/shared/utils';
import { defer, finalize, map, Observable, shareReplay, tap, throwError } from 'rxjs';

import { MarketingOsService } from './marketing-os.service';

@Injectable({ providedIn: 'root' })
export class MarketingOsPlaybooksService {
  private readonly workspace = inject(MarketingOsService);
  private readonly runs = signal<readonly { id: string; title: string }[]>([]);
  private readonly expanded = signal(false);
  private pending?: Observable<MarketingOsPlaybookOverview>;

  public constructor() {
    this.workspace.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.pending = undefined;
      this.runs.set([]);
      this.expanded.set(false);
    });
  }

  public sidebar() {
    return marketingOsSpaceRows(this.runs(), this.expanded());
  }

  public toggle(): void {
    this.expanded.update((value) => !value);
  }

  /** Share concurrent requests only. Keep just the sidebar labels for the current grant. */
  public overview(): Observable<MarketingOsPlaybookOverview> {
    return defer(() => {
      if (this.pending) return this.pending;
      const request = this.workspace.get<MarketingOsPlaybookOverview>('/playbooks/overview').pipe(
        map((data) => ({ ...data, runs: data.runs.filter(({ id }) => isUuid(id)) })),
        tap(({ runs }) => {
          if (this.pending === request) this.runs.set(runs.map(({ id, title }) => ({ id, title })));
        }),
        finalize(() => {
          if (this.pending === request) this.pending = undefined;
        }),
        shareReplay({ bufferSize: 1, refCount: true })
      );
      this.pending = request;
      return request;
    });
  }

  public ingest(url: string): Observable<MarketingOsPlaybookSource> {
    return this.workspace.post('/playbooks/ingest-url', { url });
  }

  public create(request: Extract<MarketingOsCampaignIntake, { valid: true }>['request']): Observable<{ id: string }> {
    return this.workspace.post<{ id: string }>('/playbooks/runs', request).pipe(
      tap(() => {
        this.pending = undefined;
      })
    );
  }

  public run(id: string): Observable<MarketingOsCampaignRun> {
    if (!isUuid(id)) return throwError(() => new Error('Invalid campaign address'));
    return this.workspace.get('/playbooks/runs/' + id);
  }
}
