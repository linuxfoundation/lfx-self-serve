// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser, isPlatformServer, Location } from '@angular/common';
import { Component, computed, DestroyRef, inject, makeStateKey, PLATFORM_ID, REQUEST_CONTEXT, signal, Signal, TransferState } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { EVENT_REGISTER_DISCOUNT_CODE_PARAM } from '@lfx-one/shared/constants';
import { PublicEventDateRow, PublicEventPageState, PublicEventViewer, WalletPassDrawerData, ServerRequestContext } from '@lfx-one/shared/interfaces';
import { formatLfxDocumentTitle, formatPublicEventDate, formatPublicEventPrice } from '@lfx-one/shared/utils';
import { OverlayStateService } from '@services/overlay-state.service';
import { UserService } from '@services/user.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { takeRegisterLinkCode } from '@shared/utils/register-link-code.util';
import { catchError, combineLatest, distinctUntilChanged, filter, map, of, startWith, switchMap, tap } from 'rxjs';

import { NotFoundComponent } from '../../../not-found/not-found.component';
import { WalletPassDrawerComponent } from '../../my-events-dashboard/components/wallet-pass-drawer/wallet-pass-drawer.component';
import { PublicEventTicketComponent } from '../public-event-ticket/public-event-ticket.component';
import { PublicEventViewerService } from '../services/public-event-viewer.service';
import { PublicEventService } from '../services/public-event.service';

/** Public event page (#7936): one open event, for any visitor, signed in or not. Server rendered. */
@Component({
  selector: 'lfx-public-event-page',
  imports: [NotFoundComponent, PublicEventTicketComponent, UiButtonComponent, UiSkeletonComponent],
  templateUrl: './public-event-page.component.html',
})
export class PublicEventPageComponent {
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly eventService = inject(PublicEventService);
  private readonly viewerService = inject(PublicEventViewerService);
  private readonly drawerService = inject(UiDrawerService);
  private readonly userService = inject(UserService);
  private readonly overlayState = inject(OverlayStateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly transferState = inject(TransferState);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID));
  private readonly reqContext = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;

  // SSR-resolved state handed to the client so its first paint matches the server DOM on every branch.
  private readonly stateKey = makeStateKey<PublicEventPageState>('publicEventState');
  /** A share link's `?code=`, kept only to hand on to the register and sign-in links; it is never shown. */
  private readonly linkCode = signal<string | null>(null);
  private linkCodeSlug: string | null = null;

  protected readonly authenticated = this.userService.authenticated;
  /** An impersonated session sees the event and takes no action on it. */
  protected readonly impersonating = this.userService.impersonating;
  protected readonly user = this.userService.user;
  protected readonly state: Signal<PublicEventPageState> = this.initState();
  protected readonly event = computed(() => this.state().event);
  protected readonly date: Signal<PublicEventDateRow | null> = computed(() => {
    const event = this.event();
    return event ? formatPublicEventDate(event) : null;
  });
  protected readonly cityLine = computed(() => [this.event()?.city, this.event()?.country].filter(Boolean).join(', '));
  protected readonly price = computed(() => {
    const event = this.event();
    return event ? formatPublicEventPrice(event) : '';
  });
  /** An event without LFX registration goes to its Cvent page, which takes no code, so the share link's is left off. */
  protected readonly registerUrl = computed(() => this.event()?.registration_url ?? `${this.pagePath()}/register${this.codeQuery()}`);
  protected readonly signInUrl = computed(() => `/login?returnTo=${encodeURIComponent(`${this.pagePath()}${this.codeQuery()}`)}`);

  /** The visitor's own ticket or company code; empty while signed out, impersonating, or on the server render. */
  protected readonly viewer: Signal<PublicEventViewer> = this.initViewer();
  /** A share link's own code wins over the company's, so Register keeps the link's. */
  protected readonly appliesCompanyCode = computed(() => !!this.viewer().offer && !this.linkCode());
  protected readonly eventPagePath = computed(() => `/events/${encodeURIComponent(this.state().slug ?? '')}`);

  public constructor() {
    combineLatest([this.activatedRoute.paramMap, this.activatedRoute.queryParamMap])
      .pipe(takeUntilDestroyed())
      .subscribe(([params, query]) => this.takeLinkCode(params.get('slug') ?? '', query.get(EVENT_REGISTER_DISCOUNT_CODE_PARAM)));
    toObservable(this.state)
      .pipe(
        filter((state) => !state.loading),
        takeUntilDestroyed()
      )
      .subscribe((state) => {
        this.applyMetadata(state);
        // The support launcher steps aside for the phone's Register bar.
        if (this.isBrowser) this.overlayState.stickyBarVisible.set(!!state.event);
      });
    this.destroyRef.onDestroy(() => this.overlayState.stickyBarVisible.set(false));
  }

  protected openPass(): void {
    const event = this.event();
    if (!event) return;
    this.drawerService.open<void, WalletPassDrawerData>(WalletPassDrawerComponent, {
      width: 480,
      describedBy: true,
      data: { slug: event.slug, eventId: '', eventName: event.name },
    });
  }

  protected showTicket(): void {
    this.document.getElementById('public-event-ticket')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** A full page load, not a link: the company code is in no `href`, and the app takes it out of the address first. */
  protected registerWithCompanyCode(): void {
    const path = this.viewer().offer?.registerPath;
    if (path && this.isBrowser) this.navigate(path);
  }

  private navigate(path: string): void {
    this.document.location.assign(path);
  }

  private initViewer(): Signal<PublicEventViewer> {
    const empty: PublicEventViewer = { ticket: null, offer: null };
    const readable = computed(() => (this.isBrowser && this.authenticated() && !this.impersonating() ? this.event() : null));
    return toSignal(toObservable(readable).pipe(switchMap((event) => (event ? this.viewerService.load(event).pipe(startWith(empty)) : of(empty)))), {
      initialValue: empty,
    });
  }

  private pagePath(): string {
    return `/events/${encodeURIComponent(this.state().slug ?? '')}`;
  }

  private codeQuery(): string {
    const code = this.linkCode();
    return code ? `?${EVENT_REGISTER_DISCOUNT_CODE_PARAM}=${encodeURIComponent(code)}` : '';
  }

  /**
   * The router reuses this page from one event to the next, so a code is kept for its own event only. The server reads `?code=` from
   * the request. In the browser `main.ts` has already taken it out of the address bar and holds it; a client-side visit still
   * carries it in the URL, so it is taken out here.
   */
  private takeLinkCode(slug: string, code: string | null): void {
    if (slug !== this.linkCodeSlug) {
      this.linkCodeSlug = slug;
      this.linkCode.set(this.isBrowser ? takeRegisterLinkCode(slug) : null);
    }
    if (code === null) return;
    this.linkCode.set(code);
    if (this.isBrowser) {
      const [path, search = ''] = this.location.path().split('?');
      const params = new URLSearchParams(search);
      params.delete(EVENT_REGISTER_DISCOUNT_CODE_PARAM);
      this.location.replaceState(path, params.toString(), this.location.getState());
    }
  }

  private initState(): Signal<PublicEventPageState> {
    const initial: PublicEventPageState = { slug: null, loading: true, notFound: false, error: false, event: null };
    const transferred = this.transferState.get(this.stateKey, null);
    if (this.isBrowser && transferred) {
      this.transferState.remove(this.stateKey);
    }
    return toSignal(
      this.activatedRoute.paramMap.pipe(
        map((params) => params.get('slug')),
        filter((slug): slug is string => !!slug),
        distinctUntilChanged(),
        switchMap((slug, index) => {
          // The server already rendered this event; refetching could only swap a good page for an error.
          if (index === 0 && transferred) {
            return of(transferred);
          }
          return this.eventService.getPublicEvent(slug).pipe(
            map((event): PublicEventPageState => ({ slug, loading: false, notFound: false, error: false, event })),
            catchError((error) => {
              const notFound = error?.status === 404;
              if (!notFound) console.error('Failed to load public event', error?.status);
              return of<PublicEventPageState>({ slug, loading: false, notFound, error: !notFound, event: null });
            }),
            tap((state) => {
              if (this.isServer) {
                this.transferState.set(this.stateKey, state);
                // The not-found view sets its own 404; an unavailable page is a 5xx so crawlers do not index it as the event.
                if (state.error && this.reqContext) {
                  this.reqContext.unavailable = true;
                }
              }
            }),
            startWith<PublicEventPageState>({ ...initial, slug })
          );
        })
      ),
      { initialValue: transferred ?? initial }
    );
  }

  private applyMetadata(state: PublicEventPageState): void {
    const event = state.event;
    const name = event?.name ?? (state.notFound ? 'Page not found' : 'Event');
    this.title.setTitle(formatLfxDocumentTitle(name));
    if (event) {
      this.meta.removeTag('name="robots"');
      this.meta.updateTag({ property: 'og:title', content: event.name });
    } else {
      this.document.querySelector('meta[property="og:title"]')?.remove();
      this.meta.updateTag({ name: 'robots', content: 'noindex' });
    }
  }
}
