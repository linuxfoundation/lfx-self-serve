// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import {
  PROJECT_CCLA_LOADING_PAGE,
  PROJECT_CCLA_SEARCH_TERM_MAX_LENGTH,
  PROJECT_CCLA_SIGNATURES_COPY,
  PROJECT_ICLA_SEARCH_DEBOUNCE_MS,
} from '@lfx-one/shared/constants';
import type {
  ProjectCclaContributorList,
  ProjectCclaContributorsState,
  ProjectCclaExpandedRow,
  ProjectCclaFirstPage,
  ProjectCclaPanel,
  ProjectCclaReadyContributors,
  ProjectCclaSignature,
  ProjectCclaSignaturePage,
  ProjectCclaSignatureRow,
  ProjectClaDownloadLink,
  ProjectIclaSignaturesStatus,
} from '@lfx-one/shared/interfaces';
import { cclaManagerMailto, formatClaSignedOn, iclaSignatureHandle, isHttpsUrl, orgClaApprovalCriteriaLabel } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { MessageService } from 'primeng/api';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, Observable, of, startWith, Subscription, switchMap } from 'rxjs';

@Component({
  selector: 'lfx-project-ccla-signatures',
  imports: [ButtonComponent, InputTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-ccla-signatures.component.html',
})
export class ProjectCclaSignaturesComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly projectUid = input.required<string>();
  public readonly claGroupId = input.required<string>();
  public readonly cclaEnabled = input.required<boolean>();
  public readonly isLfStaff = input.required<boolean>();

  protected readonly copy = PROJECT_CCLA_SIGNATURES_COPY;
  protected readonly searchMaxLength = PROJECT_CCLA_SEARCH_TERM_MAX_LENGTH;
  protected readonly searchForm = new FormGroup({ search: new FormControl('', { nonNullable: true }) });

  protected readonly status = signal<ProjectIclaSignaturesStatus>('loading');
  protected readonly signatures = signal<ProjectCclaSignature[]>([]);
  protected readonly nextKey = signal<string | null>(null);
  protected readonly searchTerm = signal('');
  protected readonly searching = signal(false);
  protected readonly loadingMore = signal(false);
  protected readonly loadMoreFailed = signal(false);
  protected readonly downloading = signal<string | null>(null);
  protected readonly expanded = signal<ProjectCclaExpandedRow | null>(null);
  protected readonly contributors = signal<ReadonlyMap<string, ProjectCclaContributorsState>>(new Map());
  private readonly reload = signal(0);

  protected readonly rows: Signal<ProjectCclaSignatureRow[]> = this.initRows();
  protected readonly openContributors: Signal<ProjectCclaContributorsState | undefined> = this.initOpenContributors();
  protected readonly readyContributors: Signal<ProjectCclaReadyContributors | null> = this.initReadyContributors();
  protected readonly truncatedNotice = computed((): string =>
    this.isLfStaff() ? `${this.copy.contributorsTruncated} ${this.copy.contributorsTruncatedExport}` : this.copy.contributorsTruncated
  );
  protected readonly csvUrl = computed((): string => this.projectEasycla.cclaCsvUrl(this.projectUid(), this.claGroupId()));

  private loadMore$: Subscription | null = null;
  private readonly contributorReads = new Map<string, Subscription>();

  public constructor() {
    this.initFirstPage();
    this.destroyRef.onDestroy(() => this.dropContributors());
  }

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  protected toggle(signature: ProjectCclaSignature, panel: ProjectCclaPanel): void {
    const open = this.expanded();
    if (open?.signatureId === signature.signatureId && open.panel === panel) {
      this.expanded.set(null);
      return;
    }
    this.expanded.set({ signatureId: signature.signatureId, companyId: signature.companyId, panel });
    if (panel === 'contributors') this.loadContributors(signature.companyId);
  }

  protected retryContributors(companyId: string): void {
    this.loadContributors(companyId, true);
  }

  protected loadMore(): void {
    const nextKey = this.nextKey();
    if (!nextKey || this.loadingMore() || this.status() !== 'ready') return;
    this.loadingMore.set(true);
    this.loadMoreFailed.set(false);
    this.loadMore$ = this.projectEasycla
      .listCclaSignatures(this.projectUid(), this.claGroupId(), { searchTerm: this.searchTerm() || undefined, nextKey })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) => {
          this.loadingMore.set(false);
          this.signatures.update((rows) => [...rows, ...page.signatures.filter((row) => !rows.some((existing) => existing.signatureId === row.signatureId))]);
          this.nextKey.set(page.nextKey);
        },
        error: (error: unknown) => {
          console.error('Failed to load more CCLA signatures:', error instanceof HttpErrorResponse ? error.status : 'unknown');
          this.loadingMore.set(false);
          this.loadMoreFailed.set(true);
        },
      });
  }

  protected downloadSignedPdfs(): void {
    this.openDownload('pdfs', () => this.projectEasycla.getCclaSignedPdfs(this.projectUid(), this.claGroupId()));
  }

  protected downloadSignaturePdf(signature: ProjectCclaSignature): void {
    this.openDownload(signature.signatureId, () => this.projectEasycla.getCclaSignedDocument(this.projectUid(), this.claGroupId(), signature.signatureId));
  }

  private loadContributors(companyId: string, force = false): void {
    if (!companyId || (!force && this.contributors().has(companyId) && this.contributors().get(companyId)?.status !== 'unavailable')) return;
    this.contributorReads.get(companyId)?.unsubscribe();
    this.setContributors(companyId, { status: 'loading' });
    const read = this.projectEasycla.listCclaContributors(this.projectUid(), this.claGroupId(), companyId).subscribe({
      next: (list: ProjectCclaContributorList) => {
        this.setContributors(companyId, {
          status: 'ready',
          truncated: list.truncated,
          contributors: list.contributors.map((contributor) => ({
            contributor,
            handle: iclaSignatureHandle(contributor),
            signedOnLabel: formatClaSignedOn(contributor.signedOn),
          })),
        });
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        console.error('Failed to load CCLA contributors:', status || 'unknown');
        this.setContributors(companyId, { status: status === 403 ? 'no-access' : 'unavailable' });
      },
    });
    this.contributorReads.set(companyId, read);
  }

  private setContributors(companyId: string, state: ProjectCclaContributorsState): void {
    this.contributors.update((byCompany) => new Map(byCompany).set(companyId, state));
  }

  private dropContributors(): void {
    this.contributorReads.forEach((read) => read.unsubscribe());
    this.contributorReads.clear();
    this.contributors.set(new Map());
  }

  private openDownload(key: string, request: () => Observable<ProjectClaDownloadLink>): void {
    if (!this.isBrowser || !this.isLfStaff() || this.downloading() !== null) return;
    const tab = window.open('', '_blank');
    if (!tab) {
      this.downloadFailed(null);
      return;
    }
    tab.opener = null;
    this.downloading.set(key);
    request().subscribe({
      next: ({ url }) => {
        this.downloading.set(null);
        if (!isHttpsUrl(url)) {
          this.downloadFailed(tab);
          return;
        }
        if (!tab.closed) tab.location.href = url;
        else window.open(url, '_blank', 'noopener');
      },
      error: (error: unknown) => {
        console.error('Failed to prepare CCLA download:', error instanceof HttpErrorResponse ? error.status : 'unknown');
        this.downloading.set(null);
        this.downloadFailed(tab);
      },
    });
  }

  private downloadFailed(tab: Window | null): void {
    tab?.close();
    this.messageService.add({ severity: 'error', summary: this.copy.downloadTitle, detail: this.copy.downloadFailed });
  }

  private initFirstPage(): void {
    const searchTerm$ = this.searchForm.controls.search.valueChanges.pipe(
      debounceTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS),
      map((value) => value.trim()),
      startWith(''),
      distinctUntilChanged()
    );
    combineLatest([toObservable(this.projectUid), toObservable(this.claGroupId), toObservable(this.cclaEnabled), searchTerm$, toObservable(this.reload)])
      .pipe(
        switchMap(([projectUid, claGroupId, cclaEnabled, searchTerm]) => {
          this.loadMore$?.unsubscribe();
          this.loadingMore.set(false);
          this.loadMoreFailed.set(false);
          this.nextKey.set(null);
          this.expanded.set(null);
          this.dropContributors();
          this.searchTerm.set(searchTerm);
          if (!this.isBrowser || !cclaEnabled) return of(PROJECT_CCLA_LOADING_PAGE);
          this.searching.set(this.status() === 'ready');
          return this.loadFirstPage(projectUid, claGroupId, searchTerm);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((page) => {
        this.searching.set(false);
        this.status.set(page.status);
        this.signatures.set(page.signatures);
        this.nextKey.set(page.nextKey);
      });
  }

  private loadFirstPage(projectUid: string, claGroupId: string, searchTerm: string): Observable<ProjectCclaFirstPage> {
    const keepRows = this.status() === 'ready';
    const page$ = this.projectEasycla.getAccess(projectUid).pipe(
      switchMap(
        (access): Observable<ProjectCclaFirstPage> =>
          access.permissions.projectSignaturesView !== true
            ? of<ProjectCclaFirstPage>({ ...PROJECT_CCLA_LOADING_PAGE, status: 'no-access' })
            : this.projectEasycla
                .listCclaSignatures(projectUid, claGroupId, { searchTerm: searchTerm || undefined })
                .pipe(map((page: ProjectCclaSignaturePage): ProjectCclaFirstPage => ({ status: 'ready', signatures: page.signatures, nextKey: page.nextKey })))
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        if (httpError?.status === 403) return of<ProjectCclaFirstPage>({ ...PROJECT_CCLA_LOADING_PAGE, status: 'no-access' });
        console.error('Failed to load CCLA signatures:', httpError?.status ?? 'unknown');
        return of<ProjectCclaFirstPage>({ ...PROJECT_CCLA_LOADING_PAGE, status: 'unavailable' });
      })
    );
    return keepRows ? page$ : page$.pipe(startWith(PROJECT_CCLA_LOADING_PAGE));
  }

  private initRows(): Signal<ProjectCclaSignatureRow[]> {
    return computed((): ProjectCclaSignatureRow[] =>
      this.signatures().map(
        (signature): ProjectCclaSignatureRow => ({
          signature,
          signedOnLabel: formatClaSignedOn(signature.signedOn),
          managers: signature.managers.map((manager) => ({ manager, mailto: cclaManagerMailto(manager.email) })),
          criteria: signature.approvalCriteria.map((criterion) => ({ label: orgClaApprovalCriteriaLabel(criterion.kind), value: criterion.value })),
          contributorsCsvUrl: this.projectEasycla.cclaContributorsCsvUrl(this.projectUid(), this.claGroupId(), signature.companyId),
        })
      )
    );
  }

  private initOpenContributors(): Signal<ProjectCclaContributorsState | undefined> {
    return computed((): ProjectCclaContributorsState | undefined => {
      const open = this.expanded();
      return open?.panel === 'contributors' ? this.contributors().get(open.companyId) : undefined;
    });
  }

  private initReadyContributors(): Signal<ProjectCclaReadyContributors | null> {
    return computed((): ProjectCclaReadyContributors | null => {
      const state = this.openContributors();
      return state?.status === 'ready' ? state : null;
    });
  }
}
