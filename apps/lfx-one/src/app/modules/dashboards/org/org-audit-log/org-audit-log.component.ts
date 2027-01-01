// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal, Signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Params, Router } from '@angular/router';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import {
  ORG_AUDIT_LOG_DEFAULT_PAGE_SIZE,
  ORG_AUDIT_LOG_DEFAULT_SORT,
  ORG_AUDIT_LOG_DEFAULT_SORT_DIRECTION,
  ORG_AUDIT_LOG_QUERY_PARAMS,
} from '@lfx-one/shared/constants';
import type {
  OrgAuditLogFilterPatch,
  OrgAuditLogLoad,
  OrgAuditLogPageSize,
  OrgAuditLogQuery,
  OrgAuditLogQueryParseResult,
  OrgAuditLogRequest,
  OrgAuditLogResponse,
  OrgAuditLogSortChange,
  OrgAuditLogViewState,
} from '@lfx-one/shared/interfaces';
import { orgAuditLogClearedFilterParams, orgAuditLogDefaultQuery, orgAuditLogLastPage, parseOrgAuditLogQuery, redactLoggedUrl } from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { OrgAuditLogService } from '@services/org-audit-log.service';
import { runWhenRouterIdle } from '@shared/utils/router-idle.util';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, combineLatest, distinctUntilChanged, map, Observable, of, scan, startWith, switchMap, tap } from 'rxjs';

import { OrgAuditLogTableComponent } from './components/org-audit-log-table/org-audit-log-table.component';
import { OrgAuditLogToolbarComponent } from './components/org-audit-log-toolbar/org-audit-log-toolbar.component';

@Component({
  selector: 'lfx-org-audit-log',
  imports: [PageHeaderComponent, EmptyStateComponent, SkeletonModule, OrgAuditLogTableComponent, OrgAuditLogToolbarComponent],
  templateUrl: './org-audit-log.component.html',
})
export class OrgAuditLogComponent {
  private readonly accountContext = inject(AccountContextService);
  private readonly auditLogService = inject(OrgAuditLogService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toolbar = viewChild(OrgAuditLogToolbarComponent);
  protected readonly today = new Date();
  private readonly defaultQuery = orgAuditLogDefaultQuery(this.today);
  private loadedOrgUid: string | null = null;

  protected readonly reloads = signal(0);
  private readonly staleUrlPage = signal<string | null>(null);

  protected readonly title: Signal<string> = this.initTitle();
  private readonly queryParamMap: Signal<ParamMap> = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly parsedQuery: Signal<OrgAuditLogQueryParseResult> = this.initParsedQuery();
  protected readonly query: Signal<OrgAuditLogQuery> = this.initQuery();
  protected readonly filtersActive: Signal<boolean> = this.initFiltersActive();
  protected readonly load: Signal<OrgAuditLogLoad> = this.initLoad();
  protected readonly response: Signal<OrgAuditLogResponse | null> = computed(() => this.load().response);
  protected readonly viewState: Signal<OrgAuditLogViewState> = this.initViewState();
  protected readonly refreshing: Signal<boolean> = computed(() => this.load().status === 'loading' && this.load().response !== null);

  protected retry(): void {
    this.reloads.update((count) => count + 1);
  }

  protected onSortChange(change: OrgAuditLogSortChange): void {
    const isDefault = change.sort === ORG_AUDIT_LOG_DEFAULT_SORT && change.direction === ORG_AUDIT_LOG_DEFAULT_SORT_DIRECTION;
    this.writeQueryParams({
      [ORG_AUDIT_LOG_QUERY_PARAMS.sort]: isDefault ? null : change.sort,
      [ORG_AUDIT_LOG_QUERY_PARAMS.direction]: isDefault ? null : change.direction,
      [ORG_AUDIT_LOG_QUERY_PARAMS.page]: null,
    });
  }

  protected onPageChange(page: number): void {
    this.writeQueryParams({ [ORG_AUDIT_LOG_QUERY_PARAMS.page]: page <= 1 ? null : page });
  }

  protected onPageSizeChange(pageSize: OrgAuditLogPageSize): void {
    this.writeQueryParams({
      [ORG_AUDIT_LOG_QUERY_PARAMS.pageSize]: pageSize === ORG_AUDIT_LOG_DEFAULT_PAGE_SIZE ? null : pageSize,
      [ORG_AUDIT_LOG_QUERY_PARAMS.page]: null,
    });
  }

  protected onFilterChange(patch: OrgAuditLogFilterPatch): void {
    this.writeQueryParams({ [ORG_AUDIT_LOG_QUERY_PARAMS.page]: null, ...patch });
  }

  protected clearFilters(): void {
    this.toolbar()?.resetLocalState();
    this.onFilterChange(orgAuditLogClearedFilterParams());
  }

  private initTitle(): Signal<string> {
    return computed(() => {
      const name = this.accountContext.selectedAccount().accountName?.trim();
      return name ? `Audit Log — ${name}` : 'Audit Log';
    });
  }

  private initParsedQuery(): Signal<OrgAuditLogQueryParseResult> {
    return computed(() => {
      const params = this.queryParamMap();
      const raw: Record<string, string> = {};
      for (const key of params.keys) {
        const value = params.get(key);
        if (value !== null) raw[key] = value;
      }
      return parseOrgAuditLogQuery(raw, this.today);
    });
  }

  private initQuery(): Signal<OrgAuditLogQuery> {
    return computed(() => {
      const query = this.parsedQuery().query ?? this.defaultQuery;
      const stale = this.staleUrlPage();
      return stale !== null && this.queryParamMap().get(ORG_AUDIT_LOG_QUERY_PARAMS.page) === stale ? { ...query, page: 1 } : query;
    });
  }

  private initFiltersActive(): Signal<boolean> {
    return computed(() => {
      const query = this.query();
      const defaults = this.defaultQuery;
      return (
        query.from !== defaults.from ||
        query.to !== defaults.to ||
        query.performedBy !== null ||
        query.types.length > 0 ||
        query.highImpactOnly ||
        query.search.trim() !== ''
      );
    });
  }

  private initLoad(): Signal<OrgAuditLogLoad> {
    const orgUid$ = toObservable(this.accountContext.selectedAccount).pipe(
      map((account) => account.uid ?? ''),
      distinctUntilChanged()
    );
    const query$ = toObservable(computed(() => ({ parsed: this.parsedQuery(), query: this.query() }))).pipe(
      tap(() => this.tidyUrl()),
      map((state) => state.query),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b))
    );
    const initial: OrgAuditLogLoad = { orgUid: '', status: 'loading', response: null };
    return toSignal(
      combineLatest([orgUid$, query$, toObservable(this.reloads)]).pipe(
        map(([orgUid, query, reload]) => this.request(orgUid, query, reload)),
        distinctUntilChanged((a, b) => a.key === b.key),
        switchMap((request) => (request.orgUid ? this.fetch(request.orgUid, request.query) : of(initial))),
        scan((previous, next) => (next.status === 'loading' && next.orgUid === previous.orgUid ? { ...next, response: previous.response } : next))
      ),
      { initialValue: initial }
    );
  }

  private initViewState(): Signal<OrgAuditLogViewState> {
    return computed(() => {
      const load = this.load();
      if (load.status === 'error') return 'error';
      if (!load.response || (load.status === 'loading' && load.response.total === 0)) return 'loading';
      return load.response.total > 0 ? 'ready' : 'empty';
    });
  }

  private request(orgUid: string, query: OrgAuditLogQuery, reload: number): OrgAuditLogRequest {
    if (!orgUid) return { orgUid, query, key: '' };
    let requested = query;
    const urlPage = this.queryParamMap().get(ORG_AUDIT_LOG_QUERY_PARAMS.page);
    if (this.loadedOrgUid !== null && this.loadedOrgUid !== orgUid && urlPage !== null) {
      this.staleUrlPage.set(urlPage);
      this.writeQueryParams({ [ORG_AUDIT_LOG_QUERY_PARAMS.page]: null });
      requested = { ...query, page: 1 };
    }
    this.loadedOrgUid = orgUid;
    return { orgUid, query: requested, key: `${orgUid}|${reload}|${JSON.stringify(requested)}` };
  }

  private tidyUrl(): void {
    const error = this.parsedQuery().error;
    if (error) this.writeQueryParams({ [error.field]: null });
    const stale = this.staleUrlPage();
    if (stale !== null && this.queryParamMap().get(ORG_AUDIT_LOG_QUERY_PARAMS.page) !== stale) this.staleUrlPage.set(null);
  }

  private fetch(orgUid: string, query: OrgAuditLogQuery): Observable<OrgAuditLogLoad> {
    return this.auditLogService.getAuditLog(orgUid, query).pipe(
      tap((response) => this.correctPage(query, response)),
      map((response): OrgAuditLogLoad => ({ orgUid, status: 'ready', response })),
      catchError((error: unknown) => {
        console.error('Failed to load the company audit log', this.loggableError(error));
        return of<OrgAuditLogLoad>({ orgUid, status: 'error', response: null });
      }),
      startWith<OrgAuditLogLoad>({ orgUid, status: 'loading', response: null })
    );
  }

  private loggableError(error: unknown): unknown {
    if (!(error instanceof HttpErrorResponse)) return error;
    return { status: error.status, statusText: error.statusText, url: error.url ? redactLoggedUrl(error.url, 'http://localhost') : null };
  }

  private correctPage(query: OrgAuditLogQuery, response: OrgAuditLogResponse): void {
    if (response.data.length > 0 || response.total === 0 || query.page <= 1) return;
    this.onPageChange(orgAuditLogLastPage(query.pageSize, response.total));
  }

  private writeQueryParams(queryParams: Params): void {
    runWhenRouterIdle(this.router, this.destroyRef, () => {
      void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
    });
  }
}
