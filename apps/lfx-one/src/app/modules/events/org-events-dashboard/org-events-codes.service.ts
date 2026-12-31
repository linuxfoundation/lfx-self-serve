// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, Injector, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODES_FLAG,
  EVENT_REGISTER_DISCOUNT_CODE_PARAM,
  EVENT_REGISTER_FOR_OTHER,
  EVENT_REGISTER_FOR_PARAM,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  MAX_EVENTS_PAGE_SIZE,
  ORG_EVENT_NO_SHARE_SUMMARY,
  ORG_EVENT_SHARE_HISTORY_KEY_PREFIX,
  ORG_COMPANY_CODE_COPY_FAILED_MESSAGE,
  ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE,
  ORG_COMPANY_CODES_LIST_ERROR_MESSAGE,
  ORG_EVENTS_MAX_CODE_EVENTS,
  ORG_LENS_TIME_RANGE_DAYS,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import type {
  CompanyCodeShareDialogData,
  OrgCompanyCodeShare,
  OrgCompanyCodesState,
  OrgCompanyCodeViewRow,
  OrgEvent,
  OrgEventCodeAction,
  OrgEventCodeCell,
  OrgEventShareSummary,
  OrgLensTimeRange,
} from '@lfx-one/shared/interfaces';
import { isCompanyCodeExpiringSoon, isPastCompanyCodeEvent, orgEventCodeChip, toLocalDateOnlyString } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { DialogService } from 'primeng/dynamicdialog';
import { catchError, combineLatest, firstValueFrom, forkJoin, map, of, startWith, Subject, switchMap, take, takeUntil } from 'rxjs';

import { CompanyCodeShareDialogComponent } from './components/company-code-share-dialog/company-code-share-dialog.component';

/**
 * A company's event codes and shares for the Org Lens events table (#7832). The BFF decides who may read and share them;
 * the flag only keeps them from being asked for. A code is fetched when its menu opens, kept in memory only, and shown
 * masked from session replay.
 */
@Injectable()
export class OrgEventsCodesService {
  private readonly eventsService = inject(EventsService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly flagOn = inject(FeatureFlagService).getBooleanFlag(EVENT_COMPANY_CODES_FLAG, false);

  public readonly listErrorMessage = ORG_COMPANY_CODES_LIST_ERROR_MESSAGE;

  private readonly state = signal<OrgCompanyCodesState>({ status: 'hidden' });
  private readonly summary = signal<OrgEventShareSummary>(ORG_EVENT_NO_SHARE_SUMMARY);
  private readonly histories = signal<ReadonlyMap<string, OrgCompanyCodeShare[]>>(new Map());
  /** Codes whose history answers 404: sharing is not released, so the code offers none. */
  private readonly unshareable = signal<ReadonlySet<string>>(new Set());
  /** The coded events the list holds, each with whether it is on the Past tab; null until both tabs have been asked. */
  private readonly listed = signal<ReadonlyMap<string, boolean> | null>(null);
  private readonly revealed = signal<ReadonlyMap<string, string>>(new Map());
  private readonly shown = signal<ReadonlySet<string>>(new Set());
  private readonly feedback = signal<ReadonlyMap<string, Pick<OrgEventCodeCell, 'notice' | 'error' | 'manualValue'>>>(new Map());

  /** The share counts could not be read, which is not the same as sharing not being released. */
  private readonly summaryFailed = signal(false);

  private orgUid: string | null = null;
  /** Drops the answers still in flight for the company left. */
  private readonly reset$ = new Subject<void>();
  private readonly reload$ = new Subject<void>();
  /** Drops the answers of the reads an earlier list started. */
  private readonly rest$ = new Subject<void>();
  /** The latest read of each history, so an older answer does not replace a newer one. */
  private readonly historyReads = new Map<string, number>();

  public readonly loadFailed = computed(() => this.state().status === 'error' || this.summaryFailed());
  public readonly canShare = computed(() => {
    const state = this.state();
    return state.status === 'ready' && state.canShare;
  });
  private readonly codes = computed<OrgCompanyCodeViewRow[]>(() => {
    const state = this.state();
    return state.status === 'ready' ? state.codes : [];
  });
  /** One code per event: a company has at most one (#7832 D1); of older duplicates, a working and then the newest. */
  private readonly codesByEvent = computed(() => {
    const byEvent = new Map<string, OrgCompanyCodeViewRow>();
    for (const code of this.codes()) {
      const have = byEvent.get(code.eventUid);
      if (!have || (!have.active && code.active)) byEvent.set(code.eventUid, code);
    }
    return byEvent;
  });
  private readonly eventIdList = computed(() =>
    [...this.codesByEvent().keys()]
      .filter((id) => EVENT_WORKSPACE_EVENT_ID_PATTERN.test(id))
      .sort()
      .slice(0, ORG_EVENTS_MAX_CODE_EVENTS)
      .join(',')
  );
  /** The IDs the events reads keep listed; the same array until they change. */
  public readonly eventIds = computed(() => this.eventIdList().split(',').filter(Boolean));

  /** People each event was shared with without a code: the history's count once read, else the summary's. */
  public readonly eventSharedCounts = computed<ReadonlyMap<string, number>>(() => {
    const counts = new Map(this.summary().events.map((event) => [event.eventUid, event.sharedCount]));
    for (const [key, shares] of this.histories()) {
      if (key.startsWith(ORG_EVENT_SHARE_HISTORY_KEY_PREFIX)) counts.set(key.slice(ORG_EVENT_SHARE_HISTORY_KEY_PREFIX.length), this.people(shares));
    }
    return counts;
  });

  public readonly cells = computed<ReadonlyMap<string, OrgEventCodeCell>>(() => {
    const today = this.today();
    return new Map([...this.codesByEvent()].map(([eventId, code]) => [eventId, this.cell(code, today)]));
  });

  /** Called once, from the page: `orgUid` is null where the page has no codes (a roll-up, a CDP company). */
  public connect(orgUid: Signal<string | null>): void {
    if (!this.isBrowser) return;
    combineLatest([
      toObservable(orgUid, { injector: this.injector }),
      toObservable(
        computed(() => this.flagOn()),
        { injector: this.injector }
      ),
    ])
      .pipe(
        switchMap(([uid, isOffered]) => {
          this.clear(isOffered ? uid : null);
          if (!this.orgUid) return of<OrgCompanyCodesState>({ status: 'hidden' });
          return this.reload$.pipe(
            startWith(undefined),
            switchMap(() => this.read(this.orgUid!))
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((state) => {
        this.state.set(state);
        if (state.status === 'ready') this.readRest(state.codes);
      });
  }

  public reload(): void {
    this.reload$.next();
  }

  /** The codes of one tab: a code counts where its event is listed, upcoming or past. */
  public codesFor(isPast: boolean): OrgCompanyCodeViewRow[] {
    const today = this.today();
    // The list's own tab wins; the code's dates place only an event the list does not hold.
    const listed = this.listed();
    return [...this.codesByEvent().values()].filter((code) => (listed?.get(code.eventUid) ?? isPastCompanyCodeEvent(code, today)) === isPast);
  }

  public expiringSoon(codes: OrgCompanyCodeViewRow[]): number {
    const today = this.today();
    return codes.filter((code) => isCompanyCodeExpiringSoon(code, this.usesLeft(code), today)).length;
  }

  /** Rows for coded events the events list does not hold at all, drawn from the code. */
  public unlistedRows(isPast: boolean, search: string, listed: OrgEvent[], range: OrgLensTimeRange): OrgEvent[] {
    const known = this.listed();
    if (!known) return [];
    const onPage = new Set(listed.map((event) => event.eventId));
    const needle = search.trim().toLowerCase();
    // Only an ID that was asked about can be known to be missing from the list.
    const asked = new Set(this.eventIds());
    const since = range === 'all' ? '' : toLocalDateOnlyString(new Date(Date.now() - ORG_LENS_TIME_RANGE_DAYS[range] * 86_400_000));
    return this.codesFor(isPast)
      .filter((code) => asked.has(code.eventUid) && !known.has(code.eventUid) && !onPage.has(code.eventUid))
      .filter((code) => code.eventName.toLowerCase().includes(needle) && (code.endDate ?? code.startDate ?? code.expiresOn) >= since)
      .map((code) => ({
        codeOnly: true,
        eventId: code.eventUid,
        eventName: code.eventName,
        foundation: null,
        eventStartDate: code.startDate ?? '',
        eventEndDate: code.endDate ?? null,
        eventLocation: code.location ?? null,
        eventCity: null,
        eventCountry: null,
        eventUrl: null,
        eventRegistrationUrl: null,
        orgAttendeeCount: 0,
        orgSpeakerAcceptedCount: 0,
        orgSpeakerSubmittedCount: null,
        isOrgSponsor: null,
      }));
  }

  /** A working code is shared as a code; otherwise the event is, when the service can (#7832 D3, D11). */
  public shareableIds(events: OrgEvent[]): ReadonlySet<string> {
    if (!this.canShare()) return new Set();
    const plain = this.summary().sharingAvailable;
    return new Set(
      events
        .filter((event) => {
          const code = this.codesByEvent().get(event.eventId);
          return (code && this.sharesCode(code)) || (plain && !event.codeOnly);
        })
        .map((event) => event.eventId)
    );
  }

  public share(event: OrgEvent): void {
    const code = this.codesByEvent().get(event.eventId);
    if (code && this.sharesCode(code)) this.openCodeShares(code);
    else this.openEventShares(event);
  }

  public showEventHistory(event: OrgEvent): void {
    this.openEventShares(event);
  }

  /** As the menu opens, so a copy that follows has the code and keeps the click's clipboard permission. */
  public prepare(event: OrgEvent): void {
    const code = this.codesByEvent().get(event.eventId);
    if (code && code.active && this.canShare()) void this.loadCode(code);
  }

  public async act(event: OrgEvent, action: OrgEventCodeAction): Promise<void> {
    const code = this.codesByEvent().get(event.eventId);
    if (!code) return;
    this.say(code.uid, {});
    if (action === 'history') {
      this.openCodeShares(code);
      return;
    }
    if (action === 'show') {
      const shown = new Set(this.shown());
      if (!shown.delete(code.uid)) shown.add(code.uid);
      this.shown.set(shown);
      if (shown.has(code.uid) && this.canShare()) await this.loadCode(code);
      return;
    }
    const value = this.revealed().get(code.uid) ?? (await this.loadCode(code));
    if (!value || !this.isBrowser) return;
    if (action === 'register') {
      // A full page load, so the app takes `?code=` out of the address before anything records it.
      this.navigate(`${window.location.origin}${this.registerPath(code, value, true)}`);
      return;
    }
    await this.copy(code.uid, action === 'copy-code' ? value : `${window.location.origin}${this.registerPath(code, value)}`);
  }

  private read(orgUid: string) {
    return this.eventsService.getOrgCompanyCodes(orgUid).pipe(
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
      })
    );
  }

  /** What follows the list: the share counts, each shared code's history and which coded events the list holds. */
  private readRest(codes: OrgCompanyCodeViewRow[]): void {
    const orgUid = this.orgUid!;
    this.rest$.next();
    this.summaryFailed.set(false);
    this.eventsService
      .getOrgEventShareSummary(orgUid)
      .pipe(
        catchError((error: HttpErrorResponse) => {
          // The BFF answers an unreleased service itself, so any error but a refusal is an outage.
          if (error.status !== 403 && error.status !== 404) {
            console.error('Event share counts could not be read', error.status);
            this.summaryFailed.set(true);
          }
          return of(ORG_EVENT_NO_SHARE_SUMMARY);
        }),
        takeUntil(this.reset$),
        takeUntil(this.rest$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((summary) => this.summary.set(summary));
    // A held use is known only from the history, so it is read for each working code that may have been shared.
    for (const code of codes) {
      if (code.sharedCount === undefined || (code.active && code.sharedCount > 0)) this.readHistory(code.uid);
    }
    const ids = this.eventIds();
    if (ids.length === 0) return;
    // One page holds at most MAX_EVENTS_PAGE_SIZE rows, so the IDs are asked about that many at a time.
    const chunks = Array.from({ length: Math.ceil(ids.length / MAX_EVENTS_PAGE_SIZE) }, (_, index) =>
      ids.slice(index * MAX_EVENTS_PAGE_SIZE, (index + 1) * MAX_EVENTS_PAGE_SIZE)
    );
    const probes = chunks.flatMap((codeEvents) =>
      [false, true].map((isPast) =>
        this.eventsService
          .getOrgEvents(orgUid, { isPast, codeEvents, onlyCodeEvents: true, eventScope: 'all', range: 'all', pageSize: MAX_EVENTS_PAGE_SIZE })
          .pipe(map((page) => page.data.map((event): [string, boolean] => [event.eventId, isPast])))
      )
    );
    forkJoin(probes)
      .pipe(
        catchError((error: HttpErrorResponse) => {
          console.error('Coded events could not be checked against the events list', error.status);
          return of(null);
        }),
        takeUntil(this.reset$),
        takeUntil(this.rest$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((pages) => this.listed.set(pages && new Map(pages.flat())));
  }

  /** `key` is a code UID, or `event:` and an event ID. A failed re-read keeps the history already shown. */
  private readHistory(key: string): void {
    const orgUid = this.orgUid!;
    const history$ = key.startsWith(ORG_EVENT_SHARE_HISTORY_KEY_PREFIX)
      ? this.eventsService.getOrgEventShares(orgUid, key.slice(ORG_EVENT_SHARE_HISTORY_KEY_PREFIX.length))
      : this.eventsService.getOrgCompanyCodeShares(orgUid, key);
    const read = (this.historyReads.get(key) ?? 0) + 1;
    this.historyReads.set(key, read);
    const isLatest = () => this.historyReads.get(key) === read;
    history$.pipe(takeUntil(this.reset$), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (list) => {
        if (isLatest()) this.histories.update((all) => new Map(all).set(key, list.shares));
      },
      error: (error: HttpErrorResponse) => {
        if (!isLatest()) return;
        if ((error.status === 404 || error.status === 501) && !key.startsWith(ORG_EVENT_SHARE_HISTORY_KEY_PREFIX)) {
          this.unshareable.update((all) => new Set(all).add(key));
          return;
        }
        console.error('A share history could not be read', error.status);
      },
    });
  }

  private openCodeShares(code: OrgCompanyCodeViewRow): void {
    const canShare = this.sharesCode(code);
    this.openDialog(code.uid, {
      orgUid: this.orgUid!,
      codeUid: code.uid,
      eventName: code.eventName,
      usesLeft: Math.max(0, code.capacity - code.used),
      capacity: code.capacity,
      expiresOn: code.expiresOn,
      domains: this.domains(),
      shares: this.histories().get(code.uid),
      canShare,
    });
  }

  private openEventShares(event: OrgEvent): void {
    const key = `${ORG_EVENT_SHARE_HISTORY_KEY_PREFIX}${event.eventId}`;
    this.openDialog(key, {
      orgUid: this.orgUid!,
      eventId: event.eventId,
      eventName: event.eventName,
      domains: this.domains(),
      shares: this.histories().get(key),
      canShare: this.canShare() && this.summary().sharingAvailable,
    });
  }

  private openDialog(key: string, data: CompanyCodeShareDialogData): void {
    const by = data.codeUid ? 'Share code by email' : 'Share event by email';
    const ref = this.dialogService.open(CompanyCodeShareDialogComponent, {
      header: data.canShare ? by : 'Shared with',
      width: '35rem',
      breakpoints: { '640px': '100vw' },
      modal: true,
      closable: true,
      data,
    });
    // However it closed: an email may have gone out even when its answer was lost.
    ref?.onClose.pipe(take(1), takeUntil(this.reset$), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.readHistory(key));
  }

  private cell(code: OrgCompanyCodeViewRow, today: string): OrgEventCodeCell {
    const history = this.histories().get(code.uid);
    const sharedCount = history ? this.people(history) : (code.sharedCount ?? 0);
    const usesLeft = this.usesLeft(code);
    const admin = this.canShare();
    const actions: OrgEventCodeAction[] = [];
    if (code.active) {
      actions.push('show');
      if (admin) {
        actions.push('copy-code');
        if (code.hasLink && usesLeft > 0) actions.push('copy-link', 'register');
      }
    }
    if (sharedCount > 0) actions.push('history');
    const hint = code.codeHint ? `•••• ${code.codeHint}` : '••••';
    const value = admin ? (this.revealed().get(code.uid) ?? '…') : hint;
    // Uses held for people sent the code are unknown until its history is read.
    const heldUnknown = !history && code.active && code.sharedCount !== 0 && !this.unshareable().has(code.uid);
    return {
      hasCode: true,
      chip: orgEventCodeChip(code, heldUnknown ? null : usesLeft, sharedCount, today),
      sharedCount,
      actions,
      ...(this.shown().has(code.uid) ? { revealed: value } : {}),
      ...this.feedback().get(code.uid),
    };
  }

  /** Uses neither taken nor held for someone sent the code who has not registered. */
  private usesLeft(code: OrgCompanyCodeViewRow): number {
    const history = this.histories().get(code.uid) ?? [];
    const registered = new Set(history.filter((share) => share.status === 'registered').map((share) => share.email.toLowerCase()));
    const held = this.people(history.filter((share) => !registered.has(share.email.toLowerCase())));
    return Math.max(0, code.capacity - code.used - held);
  }

  private sharesCode(code: OrgCompanyCodeViewRow): boolean {
    return this.canShare() && code.active && code.capacity > code.used && !this.unshareable().has(code.uid);
  }

  private people(shares: OrgCompanyCodeShare[]): number {
    return new Set(shares.map((share) => share.email.toLowerCase())).size;
  }

  private domains(): string[] {
    const state = this.state();
    return state.status === 'ready' ? state.domains : [];
  }

  private async loadCode(code: OrgCompanyCodeViewRow): Promise<string | null> {
    const have = this.revealed().get(code.uid);
    if (have) return have;
    const orgUid = this.orgUid!;
    try {
      const { code: value } = await firstValueFrom(this.eventsService.getOrgCompanyCode(orgUid, code.uid));
      if (orgUid !== this.orgUid) return null;
      this.revealed.update((all) => new Map(all).set(code.uid, value));
      return value;
    } catch (error) {
      const status = (error as HttpErrorResponse).status;
      this.say(code.uid, { error: status === 403 || status === 404 ? ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE : EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE });
      return null;
    }
  }

  /** The async Clipboard API, not CDK's: its fallback copies from an unmasked textarea that session replay would record. */
  private async copy(codeUid: string, value: string): Promise<void> {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      this.say(codeUid, { notice: 'Copied.' });
    } catch {
      this.say(codeUid, { error: ORG_COMPANY_CODE_COPY_FAILED_MESSAGE, manualValue: value });
    }
  }

  private say(codeUid: string, feedback: Pick<OrgEventCodeCell, 'notice' | 'error' | 'manualValue'>): void {
    this.feedback.update((all) => new Map(all).set(codeUid, feedback));
  }

  private registerPath(row: OrgCompanyCodeViewRow, code: string, forColleague = false): string {
    const audience = forColleague ? `${EVENT_REGISTER_FOR_PARAM}=${EVENT_REGISTER_FOR_OTHER}&` : '';
    return `/events/${row.eventSlug}/register?${audience}${EVENT_REGISTER_DISCOUNT_CODE_PARAM}=${encodeURIComponent(code)}`;
  }

  private navigate(url: string): void {
    window.location.assign(url);
  }

  private today(): string {
    return toLocalDateOnlyString(new Date());
  }

  private clear(orgUid: string | null): void {
    this.reset$.next();
    this.orgUid = orgUid;
    this.state.set({ status: 'hidden' });
    this.summary.set(ORG_EVENT_NO_SHARE_SUMMARY);
    this.summaryFailed.set(false);
    this.histories.set(new Map());
    this.unshareable.set(new Set());
    this.listed.set(null);
    this.revealed.set(new Map());
    this.shown.set(new Set());
    this.feedback.set(new Map());
  }
}
