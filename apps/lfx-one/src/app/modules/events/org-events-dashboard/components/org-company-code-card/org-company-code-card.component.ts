// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_REGISTER_DISCOUNT_CODE_PARAM,
  EVENT_REGISTER_FOR_OTHER,
  EVENT_REGISTER_FOR_PARAM,
  ORG_COMPANY_CODE_COPY_FAILED_MESSAGE,
  ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE,
} from '@lfx-one/shared/constants';
import type { CompanyCodeShareDialogData, OrgCompanyCodeShare, OrgCompanyCodeViewRow } from '@lfx-one/shared/interfaces';
import { companyCodeDiscountLabel, companyCodeEventWhen, formatAnnouncementDateLabel } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { DialogService } from 'primeng/dynamicdialog';
import { catchError, distinctUntilChanged, map, of, startWith, Subject, switchMap, take, tap } from 'rxjs';

import { CompanyCodeShareDialogComponent } from '../company-code-share-dialog/company-code-share-dialog.component';

/**
 * One event code as a card (#7814). An admin's card fetches its code, keeps it in memory only and masks it from
 * session replay; a Viewer's (and an impersonated session's) shows the hint. The share count is the index's; without it
 * the history is read, and its 404 means sharing is not released: the card then offers none.
 */
@Component({
  selector: 'lfx-org-company-code-card',
  imports: [ButtonComponent, DecimalPipe, TagComponent],
  templateUrl: './org-company-code-card.component.html',
})
export class OrgCompanyCodeCardComponent {
  private readonly eventsService = inject(EventsService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly row = input.required<OrgCompanyCodeViewRow>();
  public readonly orgUid = input.required<string>();
  public readonly canShare = input.required<boolean>();
  public readonly domains = input<string[]>([]);

  protected readonly code = signal<string | null>(null);
  protected readonly codeError = signal('');
  /** Null until the history answers. */
  protected readonly shares = signal<OrgCompanyCodeShare[] | null>(null);
  protected readonly sharing = signal<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  protected readonly copied = signal(false);
  /** The link to copy by hand when the clipboard refuses. */
  protected readonly manualLink = signal('');
  protected readonly copyFailedMessage = ORG_COMPANY_CODE_COPY_FAILED_MESSAGE;

  protected readonly usesLeft = computed(() => Math.max(0, this.row().capacity - this.row().used));
  protected readonly usesLeftPercent = computed(() => (this.row().capacity > 0 ? (this.usesLeft() / this.row().capacity) * 100 : 0));
  protected readonly when = computed(() => companyCodeEventWhen(this.row().startDate, this.row().endDate, this.row().location));
  protected readonly discount = computed(() => companyCodeDiscountLabel(this.row().method, this.row().value, this.row().currency));
  protected readonly expires = computed(() => formatAnnouncementDateLabel(this.row().expiresOn));
  /** Distinct people from the history once read, else the index's count; null when neither is known. */
  protected readonly peopleCount: Signal<number | null> = this.initPeopleCount();
  protected readonly sharedWith: Signal<string> = this.initSharedWith();
  // Without a register page the emailed link would lead nowhere, so such a code is not offered for sharing.
  protected readonly offersShare = computed(
    () => this.canShare() && this.row().active && this.row().hasLink && this.usesLeft() > 0 && this.sharing() !== 'unavailable'
  );

  private readonly reloadCode$ = new Subject<void>();
  private readonly reloadShares$ = new Subject<void>();

  public constructor() {
    if (!this.isBrowser) return;
    this.watchCode();
    this.watchShares();
  }

  protected retryCode(): void {
    this.reloadCode$.next();
  }

  /** Share by email for an admin; the history alone for a Viewer, a used-up code or an event with no register page. */
  protected openShares(): void {
    const row = this.row();
    const canShare = this.offersShare();
    const data: CompanyCodeShareDialogData = {
      orgUid: this.orgUid(),
      codeUid: row.uid,
      eventName: row.eventName,
      usesLeft: this.usesLeft(),
      capacity: row.capacity,
      expiresOn: row.expiresOn,
      domains: this.domains(),
      shares: this.shares() ?? undefined,
      canShare,
    };
    const ref = this.dialogService.open(CompanyCodeShareDialogComponent, {
      header: canShare ? 'Share code by email' : 'Shared with',
      width: '35rem',
      breakpoints: { '640px': '100vw' },
      modal: true,
      closable: true,
      data,
    });
    // However it closed: an email may have gone out even when its answer was lost.
    ref?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.reloadShares$.next());
  }

  /** The async Clipboard API, not CDK's: its fallback copies from an unmasked textarea that session replay would record. */
  protected async copyLink(): Promise<void> {
    const code = this.code();
    if (!this.isBrowser || !code) return;
    const link = `${window.location.origin}${this.registerPath(code)}`;
    this.copied.set(false);
    this.manualLink.set('');
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(link);
      this.copied.set(true);
    } catch {
      this.manualLink.set(link);
    }
  }

  /** A full page load, so the app takes `?code=` out of the address before anything records it. The code is in no link on this page. */
  protected registerColleague(): void {
    const code = this.code();
    if (!this.isBrowser || !code) return;
    this.navigate(`${window.location.origin}${this.registerPath(code, true)}`);
  }

  protected selectAll(event: FocusEvent): void {
    (event.target as HTMLInputElement).select();
  }

  private navigate(url: string): void {
    window.location.assign(url);
  }

  private registerPath(code: string, forColleague = false): string {
    const audience = forColleague ? `${EVENT_REGISTER_FOR_PARAM}=${EVENT_REGISTER_FOR_OTHER}&` : '';
    return `/events/${this.row().eventSlug}/register?${audience}${EVENT_REGISTER_DISCOUNT_CODE_PARAM}=${encodeURIComponent(code)}`;
  }

  private initPeopleCount(): Signal<number | null> {
    return computed(() => {
      const shares = this.shares();
      if (shares) return new Set(shares.map((share) => share.email.toLowerCase())).size;
      return this.row().sharedCount ?? null;
    });
  }

  private initSharedWith(): Signal<string> {
    return computed(() => {
      if (this.sharing() === 'loading') return '…';
      const people = this.peopleCount();
      if (people === null) return 'Unavailable';
      if (people === 0) return 'Not shared yet';
      return people === 1 ? '1 person' : `${people} people`;
    });
  }

  private watchCode(): void {
    const wanted = computed(() => (this.canShare() && this.row().active ? `${this.orgUid()}/${this.row().uid}` : ''));
    toObservable(wanted)
      .pipe(
        distinctUntilChanged(),
        switchMap((key) => {
          this.code.set(null);
          this.codeError.set('');
          if (!key) return of(null);
          return this.reloadCode$.pipe(
            startWith(undefined),
            switchMap(() => {
              this.codeError.set('');
              return this.eventsService.getOrgCompanyCode(this.orgUid(), this.row().uid).pipe(
                map(({ code }) => code),
                catchError((error: HttpErrorResponse) => {
                  const refused = error.status === 403 || error.status === 404;
                  this.codeError.set(refused ? ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE : EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
                  return of(null);
                })
              );
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe((code) => this.code.set(code));
  }

  private watchShares(): void {
    toObservable(computed(() => `${this.orgUid()}/${this.row().uid}`))
      .pipe(
        switchMap(() => {
          // The index's count saves a history read per card; without it the history is read now.
          const counted = this.row().sharedCount !== undefined;
          this.shares.set(null);
          this.sharing.set(counted ? 'ready' : 'loading');
          return this.reloadShares$.pipe(
            counted ? tap() : startWith(undefined),
            switchMap(() =>
              this.eventsService.getOrgCompanyCodeShares(this.orgUid(), this.row().uid).pipe(
                map((list) => ({ status: 'ready' as const, shares: list.shares })),
                catchError((error: HttpErrorResponse) => of({ status: error.status === 404 ? ('unavailable' as const) : ('error' as const), shares: null }))
              )
            )
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ status, shares }) => {
        this.sharing.set(status);
        // A failed re-read keeps the history already shown.
        if (shares || status === 'unavailable') this.shares.set(shares);
      });
  }
}
