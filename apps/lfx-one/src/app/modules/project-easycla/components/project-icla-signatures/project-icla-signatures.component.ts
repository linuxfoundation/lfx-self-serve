// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import {
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_ICLA_LOADING_PAGE,
  PROJECT_ICLA_SEARCH_DEBOUNCE_MS,
  PROJECT_ICLA_SEARCH_TERM_MAX_LENGTH,
  PROJECT_ICLA_SIGNATURE_ERRORS,
  PROJECT_ICLA_SIGNATURES_COPY,
} from '@lfx-one/shared/constants';
import type {
  ProjectClaDownloadLink,
  ProjectIclaFirstPage,
  ProjectIclaInvalidateDialogResult,
  ProjectIclaSignature,
  ProjectIclaSignaturePage,
  ProjectIclaSignatureRow,
  ProjectIclaSignaturesStatus,
} from '@lfx-one/shared/interfaces';
import { formatClaSignedOn, iclaSignatureHandle, isHttpsUrl } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { TagComponent } from '@components/tag/tag.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';
import { nameDynamicDialog } from '@shared/utils/name-dynamic-dialog';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, map, Observable, of, startWith, Subscription, switchMap, take } from 'rxjs';

import { ProjectIclaInvalidateDialogComponent } from '../project-icla-invalidate-dialog/project-icla-invalidate-dialog.component';

@Component({
  selector: 'lfx-project-icla-signatures',
  imports: [ButtonComponent, DatePipe, InputTextComponent, TagComponent],
  providers: [DialogService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-icla-signatures.component.html',
})
export class ProjectIclaSignaturesComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly projectUid = input.required<string>();
  public readonly claGroupId = input.required<string>();
  public readonly iclaEnabled = input.required<boolean>();
  public readonly isLfStaff = input.required<boolean>();

  protected readonly copy = PROJECT_ICLA_SIGNATURES_COPY;
  protected readonly searchMaxLength = PROJECT_ICLA_SEARCH_TERM_MAX_LENGTH;
  protected readonly searchForm = new FormGroup({ search: new FormControl('', { nonNullable: true }) });

  protected readonly status = signal<ProjectIclaSignaturesStatus>('loading');
  protected readonly signatures = signal<ProjectIclaSignature[]>([]);
  protected readonly nextKey = signal<string | null>(null);
  protected readonly searchTerm = signal('');
  protected readonly loadingMore = signal(false);
  protected readonly loadMoreFailed = signal(false);
  protected readonly downloading = signal<string | null>(null);
  private readonly reload = signal(0);

  protected readonly canInvalidate = computed((): boolean => this.status() === 'ready' && !this.userService.impersonating());
  protected readonly invalidationsInFlight = computed((): ReadonlySet<string> => this.projectEasycla.iclaInvalidationsInFlight(this.claGroupId()));
  protected readonly rows = computed((): ProjectIclaSignatureRow[] =>
    this.projectEasycla
      .withIclaInvalidations(this.claGroupId(), this.signatures())
      .map(
        (signature): ProjectIclaSignatureRow => ({ signature, handle: iclaSignatureHandle(signature), signedOnLabel: formatClaSignedOn(signature.signedOn) })
      )
  );
  protected readonly csvUrl = computed((): string => this.projectEasycla.iclaCsvUrl(this.projectUid(), this.claGroupId()));

  private loadMore$: Subscription | null = null;
  private invalidateDialog: DynamicDialogRef | null = null;

  public constructor() {
    this.initFirstPage();
    this.destroyRef.onDestroy(() => this.invalidateDialog?.close());
  }

  protected retry(): void {
    this.reload.update((count) => count + 1);
  }

  protected loadMore(): void {
    const nextKey = this.nextKey();
    if (!nextKey || this.loadingMore() || this.status() !== 'ready') return;
    this.loadingMore.set(true);
    this.loadMoreFailed.set(false);
    this.loadMore$ = this.projectEasycla
      .listIclaSignatures(this.projectUid(), this.claGroupId(), { searchTerm: this.searchTerm() || undefined, nextKey })
      .pipe(take(1))
      .subscribe({
        next: (page) => {
          this.loadingMore.set(false);
          this.signatures.update((rows) => [...rows, ...page.signatures.filter((row) => !rows.some((existing) => existing.signatureId === row.signatureId))]);
          this.nextKey.set(page.nextKey);
        },
        error: () => {
          this.loadingMore.set(false);
          this.loadMoreFailed.set(true);
        },
      });
  }

  protected onInvalidate(signature: ProjectIclaSignature): void {
    if (!this.canInvalidate() || signature.status !== 'active' || this.invalidationsInFlight().size > 0) return;

    this.invalidateDialog?.close();
    const projectUid = this.projectUid();
    const claGroupId = this.claGroupId();
    const dialogRef = this.dialogService.open(ProjectIclaInvalidateDialogComponent, {
      // No PrimeNG header — the dialog body renders its own heading and Cancel.
      showHeader: false,
      modal: true,
      dismissableMask: true,
      closable: true,
      width: 'min(36rem, 100%)',
      data: { signature },
    });
    if (!dialogRef) return;
    nameDynamicDialog(this.dialogService, dialogRef, ProjectIclaInvalidateDialogComponent.headingId);
    this.invalidateDialog = dialogRef;

    // take(1): a closing dialog can emit more than once, and a second emission would send the write again.
    dialogRef.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result: ProjectIclaInvalidateDialogResult | null | undefined) => {
      if (this.invalidateDialog === dialogRef) this.invalidateDialog = null;
      if (!result || projectUid !== this.projectUid() || claGroupId !== this.claGroupId()) return;
      this.runInvalidate(projectUid, claGroupId, signature, result.reason);
    });
  }

  protected downloadSignedPdfs(): void {
    this.openDownload('pdfs', () => this.projectEasycla.getIclaSignedPdfs(this.projectUid(), this.claGroupId()));
  }

  protected downloadSignaturePdf(signature: ProjectIclaSignature): void {
    this.openDownload(signature.signatureId, () => this.projectEasycla.getIclaSignedDocument(this.projectUid(), this.claGroupId(), signature.signatureId));
  }

  private runInvalidate(projectUid: string, claGroupId: string, signature: ProjectIclaSignature, reason: string): void {
    this.projectEasycla
      .invalidateIcla(projectUid, claGroupId, signature, reason)
      // No takeUntilDestroyed: a confirmed invalidation reports its result even if the user leaves the tab.
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: this.copy.invalidate, detail: this.copy.invalidatedToast });
        },
        error: (error: unknown) => {
          this.messageService.add({ severity: 'error', summary: this.copy.invalidate, detail: invalidateFailureCopy(error) });
        },
      });
  }

  /**
   * The download links point at another origin, where the `download` attribute is ignored, so the file opens in
   * a new tab. The tab is opened during the click, before the link is fetched, so a popup blocker allows it.
   * The request outlives the component, so leaving the tab still fills or closes that blank tab.
   */
  private openDownload(key: string, request: () => Observable<ProjectClaDownloadLink>): void {
    if (!this.isBrowser || !this.isLfStaff() || this.downloading() !== null) return;
    const tab = window.open('', '_blank');
    if (!tab) {
      this.downloadFailed(null);
      return;
    }
    tab.opener = null;
    this.downloading.set(key);
    request()
      .pipe(take(1))
      .subscribe({
        next: ({ url }) => {
          this.downloading.set(null);
          if (!isHttpsUrl(url)) {
            this.downloadFailed(tab);
            return;
          }
          if (!tab.closed) tab.location.href = url;
          else window.open(url, '_blank', 'noopener');
        },
        error: () => {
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
    combineLatest([toObservable(this.projectUid), toObservable(this.claGroupId), toObservable(this.iclaEnabled), searchTerm$, toObservable(this.reload)])
      .pipe(
        switchMap(([projectUid, claGroupId, iclaEnabled, searchTerm]) => {
          // A new search or group starts over from its first page, so a page still loading for the old one is dropped.
          this.loadMore$?.unsubscribe();
          this.loadingMore.set(false);
          this.loadMoreFailed.set(false);
          this.nextKey.set(null);
          this.searchTerm.set(searchTerm);
          if (!this.isBrowser || !iclaEnabled) return of(PROJECT_ICLA_LOADING_PAGE);
          return this.loadFirstPage(projectUid, claGroupId, searchTerm);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((page) => {
        this.status.set(page.status);
        this.signatures.set(page.signatures);
        this.nextKey.set(page.nextKey);
      });
  }

  private loadFirstPage(projectUid: string, claGroupId: string, searchTerm: string): Observable<ProjectIclaFirstPage> {
    // Rows already on screen stay while a search runs; the first load and a retry show the spinner.
    const keepRows = this.status() === 'ready';
    const page$ = this.projectEasycla.getAccess(projectUid).pipe(
      switchMap(
        (access): Observable<ProjectIclaFirstPage> =>
          access.permissions.projectSignaturesView !== true
            ? of<ProjectIclaFirstPage>({ ...PROJECT_ICLA_LOADING_PAGE, status: 'no-access' })
            : this.projectEasycla
                .listIclaSignatures(projectUid, claGroupId, { searchTerm: searchTerm || undefined })
                .pipe(map((page: ProjectIclaSignaturePage): ProjectIclaFirstPage => ({ status: 'ready', signatures: page.signatures, nextKey: page.nextKey })))
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        if (httpError?.status === 403) return of<ProjectIclaFirstPage>({ ...PROJECT_ICLA_LOADING_PAGE, status: 'no-access' });
        // Status only: the error message carries the request URL, and with it the search term.
        console.error('Failed to load ICLA signatures:', httpError?.status ?? 'unknown');
        return of<ProjectIclaFirstPage>({ ...PROJECT_ICLA_LOADING_PAGE, status: 'unavailable' });
      })
    );
    return keepRows ? page$ : page$.pipe(startWith(PROJECT_ICLA_LOADING_PAGE));
  }
}

export function invalidateFailureCopy(error: unknown): string {
  const status = error instanceof HttpErrorResponse ? error.status : 0;
  if (status === 400) return PROJECT_ICLA_SIGNATURE_ERRORS.invalidateRejected;
  if (status === 403) return PROJECT_CLA_ERROR_MESSAGES.forbidden;
  return PROJECT_CLA_ERROR_MESSAGES.unavailable;
}
