// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CurrencyPipe, DatePipe, DecimalPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import {
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODES_FLAG,
  EVENT_REGISTER_DISCOUNT_CODE_PARAM,
  ORG_COMPANY_CODE_COPY_FAILED_MESSAGE,
  ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE,
  ORG_COMPANY_CODES_EMPTY_MESSAGE,
  ORG_COMPANY_CODES_LIST_ERROR_MESSAGE,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import type { OrgCompanyCodeCopyKind, OrgCompanyCodeRow, OrgCompanyCodesState } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { SkeletonModule } from 'primeng/skeleton';
import { catchError, combineLatest, firstValueFrom, map, of, startWith, Subject, switchMap } from 'rxjs';

/**
 * A company's event codes, for its admins (#7721). The BFF decides who may read them; the flag and edit-access checks
 * here only keep the section from being asked for. The list holds no code: Copy fetches one, puts it on the clipboard
 * and keeps it nowhere, unless the clipboard refuses, when it is shown (masked from session replay) to copy by hand.
 */
@Component({
  selector: 'lfx-org-company-codes',
  imports: [ButtonComponent, CardComponent, CurrencyPipe, DatePipe, DecimalPipe, SkeletonModule],
  templateUrl: './org-company-codes.component.html',
})
export class OrgCompanyCodesComponent {
  private readonly eventsService = inject(EventsService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly flagOn = inject(FeatureFlagService).getBooleanFlag(EVENT_COMPANY_CODES_FLAG, false);
  private readonly canEdit = inject(OrgEditAccessService).canEditSelected;

  public readonly orgUid = input.required<string>();

  protected readonly emptyMessage = ORG_COMPANY_CODES_EMPTY_MESSAGE;
  protected readonly listErrorMessage = ORG_COMPANY_CODES_LIST_ERROR_MESSAGE;

  protected readonly state = signal<OrgCompanyCodesState>({ status: 'hidden' });
  /** The row and button whose code is being fetched. One at a time. */
  protected readonly busy = signal<{ uid: string; kind: OrgCompanyCodeCopyKind | 'register' } | null>(null);
  protected readonly copied = signal<{ uid: string; kind: OrgCompanyCodeCopyKind } | null>(null);
  protected readonly failure = signal<{ uid: string; message: string; manual?: string } | null>(null);
  private readonly retry$ = new Subject<void>();
  /** Moves on whenever the rows on screen stop being the ones a copy was started from. */
  private generation = 0;

  public constructor() {
    if (!isPlatformBrowser(this.platformId)) return;

    inject(DestroyRef).onDestroy(() => this.generation++);

    const offered = computed(() => this.flagOn() && this.canEdit());
    combineLatest([toObservable(this.orgUid), toObservable(offered)])
      .pipe(
        switchMap(([orgUid, isOffered]) => {
          this.clear();
          if (!isOffered) return of<OrgCompanyCodesState>({ status: 'hidden' });
          return this.retry$.pipe(
            startWith(undefined),
            switchMap(() =>
              this.eventsService.getOrgCompanyCodes(orgUid).pipe(
                map(
                  (list): OrgCompanyCodesState => ({
                    status: 'ready',
                    codes: list.codes.map((row) => ({ ...row, hasLink: SHARE_KIT_SLUG_PATTERN.test(row.eventSlug) })),
                  })
                ),
                // A refusal (not an admin, or the flag is off) shows nothing; anything else is an outage the admin can retry.
                catchError((error: HttpErrorResponse) => {
                  const refused = error.status === 403 || error.status === 404;
                  // The status only: an outage is worth a line, a refusal is expected.
                  if (!refused) console.error('Company event codes could not be read', error.status);
                  return of<OrgCompanyCodesState>({ status: refused ? 'hidden' : 'error' });
                }),
                startWith<OrgCompanyCodesState>({ status: 'loading' })
              )
            )
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((state) => this.state.set(state));
  }

  /** A full page load, so the app takes `?code=` out of the address before anything records it. The code is in no link on this page. */
  protected async register(row: OrgCompanyCodeRow): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || this.busy()) return;
    const orgUid = this.orgUid();
    this.clear();
    const generation = this.generation;
    this.busy.set({ uid: row.uid, kind: 'register' });
    try {
      const { code } = await firstValueFrom(this.eventsService.getOrgCompanyCode(orgUid, row.uid));
      if (generation !== this.generation) return;
      this.busy.set(null);
      this.navigate(this.textFor(row, 'link', code));
    } catch (error) {
      if (generation !== this.generation) return;
      this.busy.set(null);
      this.failure.set({ uid: row.uid, message: this.revealMessage(error) });
    }
  }

  protected selectAll(event: FocusEvent): void {
    (event.target as HTMLInputElement).select();
  }

  protected reload(): void {
    this.retry$.next();
  }

  /**
   * The clipboard write starts inside the click, with the code still on its way: Safari and iOS refuse a write that
   * waits for a request first.
   */
  protected async copy(row: OrgCompanyCodeRow, kind: OrgCompanyCodeCopyKind): Promise<void> {
    if (!isPlatformBrowser(this.platformId) || this.busy()) return;
    const orgUid = this.orgUid();
    this.clear();
    const generation = this.generation;
    this.busy.set({ uid: row.uid, kind });

    // A superseded copy rejects, so a late answer never reaches the clipboard over a newer one.
    const text = firstValueFrom(this.eventsService.getOrgCompanyCode(orgUid, row.uid)).then(({ code }) => {
      if (generation !== this.generation) throw new Error('Superseded copy');
      return this.textFor(row, kind, code);
    });
    // Awaited below; this only stops a failed fetch being reported as unhandled while the clipboard is still busy.
    text.catch(() => undefined);
    const written = this.writeDeferred(text);

    let value: string;
    try {
      value = await text;
    } catch (error) {
      await written;
      if (generation !== this.generation) return;
      this.busy.set(null);
      this.failure.set({ uid: row.uid, message: this.revealMessage(error) });
      return;
    }

    let done = await written;
    if (!done && generation === this.generation) done = await this.writeText(value);
    // The company changed while this was on its way: nothing of the old one is shown.
    if (generation !== this.generation) return;
    this.busy.set(null);
    if (done) {
      this.copied.set({ uid: row.uid, kind });
    } else {
      this.failure.set({ uid: row.uid, message: ORG_COMPANY_CODE_COPY_FAILED_MESSAGE, manual: value });
    }
  }

  private navigate(url: string): void {
    window.location.assign(url);
  }

  private textFor(row: OrgCompanyCodeRow, kind: OrgCompanyCodeCopyKind, code: string): string {
    if (kind === 'code') return code;
    return `${window.location.origin}/events/${row.eventSlug}/register?${EVENT_REGISTER_DISCOUNT_CODE_PARAM}=${encodeURIComponent(code)}`;
  }

  private async writeDeferred(text: Promise<string>): Promise<boolean> {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return false;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((value) => new Blob([value], { type: 'text/plain' })) })]);
      return true;
    } catch {
      return false;
    }
  }

  /** The async Clipboard API, not CDK's: its fallback copies from an unmasked textarea that session replay would record. */
  private async writeText(value: string): Promise<boolean> {
    try {
      if (!navigator.clipboard?.writeText) return false;
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      return false;
    }
  }

  private revealMessage(error: unknown): string {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    return status === 403 || status === 404 ? ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE : EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE;
  }

  private clear(): void {
    this.generation++;
    this.busy.set(null);
    this.copied.set(null);
    this.failure.set(null);
  }
}
