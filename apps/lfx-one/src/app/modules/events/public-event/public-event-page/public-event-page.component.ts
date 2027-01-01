// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, isPlatformBrowser, isPlatformServer, Location } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  makeStateKey,
  PLATFORM_ID,
  REQUEST_CONTEXT,
  signal,
  Signal,
  TransferState,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { environment } from '@environments/environment';
import {
  EVENT_REGISTER_DISCOUNT_CODE_PARAM,
  PUBLIC_EVENT_BANNER_MIN_RATIO,
  PUBLIC_EVENT_DEFAULT_PREVIEW_IMAGE_PATH,
  PUBLIC_EVENT_PREVIEW_TAG_SELECTORS,
} from '@lfx-one/shared/constants';
import {
  PublicEvent,
  PublicEventDateRow,
  PublicEventPageState,
  PublicEventViewer,
  ServerRequestContext,
  WalletPassDrawerData,
} from '@lfx-one/shared/interfaces';
import {
  buildPublicEventJsonLd,
  buildPublicEventMapsUrl,
  buildPublicEventSummary,
  formatLfxDocumentTitle,
  formatPublicEventBannerDate,
  formatPublicEventDate,
  formatPublicEventPrice,
  isAppleSafari,
} from '@lfx-one/shared/utils';
import { ClipboardShareService } from '@services/clipboard-share.service';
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
  private readonly clipboardShare = inject(ClipboardShareService);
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

  private readonly cover = viewChild<ElementRef<HTMLImageElement>>('cover');
  private readonly logo = viewChild<ElementRef<HTMLImageElement>>('logo');
  // Kept by address, so one event's answer is not carried to the next.
  private readonly narrowCover = signal<string | null>(null);
  private readonly failedCover = signal<string | null>(null);
  private readonly failedLogo = signal<string | null>(null);
  /** False on the server, so its link and the browser's first render match. */
  private readonly appleMaps = signal(false);
  /** A cover that does not load leaves the page as it is for an event without one. */
  protected readonly coverUrl = computed(() => {
    const url = this.event()?.cover_url;
    return url === this.failedCover() ? undefined : url;
  });
  /** A cover takes the banner's text until it loads and proves too narrow for it. */
  protected readonly banner = computed(() => !!this.coverUrl() && this.coverUrl() !== this.narrowCover());
  // 220px is the phone banner's height. From `md` the cover keeps its own ratio; until it loads, the website banners' 16:5 holds its place.
  protected readonly coverClass = computed(() =>
    this.banner() ? 'h-[220px] w-full self-center object-cover object-center md:h-auto md:[aspect-ratio:auto_16/5]' : 'h-auto w-full'
  );
  protected readonly logoUrl = computed(() => {
    const url = this.event()?.logo_url;
    return url === this.failedLogo() ? undefined : url;
  });
  protected readonly bannerDate = computed(() => formatPublicEventBannerDate(this.event() ?? {}));
  protected readonly mapsUrl = computed(() => buildPublicEventMapsUrl(this.event() ?? {}, this.appleMaps()));
  protected readonly price = computed(() => {
    const event = this.event();
    return event ? formatPublicEventPrice(event) : '';
  });
  /** An event without LFX registration goes to its Cvent page, which takes no code, so the share link's is left off. */
  protected readonly registerUrl = computed(() => this.event()?.registration_url ?? `${this.eventPagePath()}/register${this.codeQuery()}`);
  protected readonly signInUrl = computed(() => `/login?returnTo=${encodeURIComponent(`${this.eventPagePath()}${this.codeQuery()}`)}`);

  /** The visitor's own ticket or company code; empty while signed out, impersonating, or on the server render. */
  protected readonly viewer: Signal<PublicEventViewer> = this.initViewer();
  /** The company's code, unless the visitor came with a share link's own: that one wins, so the company price is not shown. */
  protected readonly offer = computed(() => (this.linkCode() ? null : this.viewer().offer));
  protected readonly eventPagePath = computed(() => `/events/${encodeURIComponent(this.state().slug ?? '')}`);

  /** Register waits for the company code, so an early click does not open registration without it. */
  protected readonly registerPending = computed(() => !!this.viewer().pending && !this.linkCode());

  public constructor() {
    // The server's images can load or fail before the page is listening, so each is read once it is in the browser's page.
    afterRenderEffect(() => {
      if (!this.isBrowser) return;
      this.appleMaps.set(isAppleSafari(this.document.defaultView?.navigator.userAgent ?? ''));
      const cover = this.cover()?.nativeElement;
      if (cover?.complete) {
        this.measureCover(cover);
        this.dropIfBroken(cover, () => this.dropCover(cover));
      }
      const logo = this.logo()?.nativeElement;
      if (logo?.complete) this.dropIfBroken(logo, () => this.dropLogo(logo));
    });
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
        if (this.isBrowser) this.overlayState.stickyBarVisible.set(!!state.event && !this.impersonating());
      });
    this.destroyRef.onDestroy(() => {
      this.overlayState.stickyBarVisible.set(false);
      // The next page must not carry this event's preview. The server's render keeps it: that document is the response.
      if (this.isBrowser) this.removePreviewTags();
    });
  }

  /** The phone's share sheet where there is one, a copied link elsewhere. Either way the public URL, never a code. */
  protected share(): void {
    const event = this.event();
    if (!event) return;
    const url = this.canonicalUrl();
    const view = this.document.defaultView;
    if (view?.navigator.share && view.matchMedia('(pointer: coarse)').matches) {
      view.navigator.share({ title: event.name, url }).catch((error: unknown) => {
        // The visitor closing the sheet is not a failure.
        if ((error as DOMException | null)?.name !== 'AbortError') this.clipboardShare.copyLink(url);
      });
      return;
    }
    this.clipboardShare.copyLink(url);
  }

  protected measureCover(image: HTMLImageElement): void {
    const url = image.getAttribute('src');
    if (image.naturalHeight && image.naturalWidth / image.naturalHeight < PUBLIC_EVENT_BANNER_MIN_RATIO) this.narrowCover.set(url);
  }

  protected dropCover(image: HTMLImageElement): void {
    this.failedCover.set(image.getAttribute('src'));
  }

  protected dropLogo(image: HTMLImageElement): void {
    this.failedLogo.set(image.getAttribute('src'));
  }

  protected openPass(): void {
    const event = this.event();
    if (!event) return;
    this.drawerService.open<void, WalletPassDrawerData>(WalletPassDrawerComponent, {
      width: 480,
      describedBy: true,
      data: this.viewer().ticket?.passByEventId
        ? { slug: null, eventId: event.slug, eventName: event.name }
        : { slug: event.slug, eventId: '', eventName: event.name },
    });
  }

  protected showTicket(): void {
    this.document.getElementById('public-event-ticket')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Keyboard and screen-reader focus follow the jump.
    this.document.getElementById('public-event-ticket-heading')?.focus({ preventScroll: true });
  }

  /** A full page load, not a link: the company code is in no `href`, and the app takes it out of the address first. */
  protected registerWithCompanyCode(): void {
    const path = this.offer()?.registerPath;
    if (path && this.isBrowser) this.navigate(path);
  }

  /** The address of this event without any query, on the environment's own site: its website slug when it has one. */
  private canonicalUrl(): string {
    const preferred = this.event()?.preferred_slug;
    return `${environment.urls.home}${preferred ? `/events/${encodeURIComponent(preferred)}` : this.eventPagePath()}`;
  }

  /** `decode` rather than a size: an SVG can load with none. A new address also rejects it, which says nothing about the new image. */
  private dropIfBroken(image: HTMLImageElement, drop: () => void): void {
    const url = image.getAttribute('src');
    image.decode?.().catch(() => {
      if (image.isConnected && image.getAttribute('src') === url) drop();
    });
  }

  private navigate(path: string): void {
    this.document.location.assign(path);
  }

  private initViewer(): Signal<PublicEventViewer> {
    const empty: PublicEventViewer = { ticket: null, offer: null };
    const readable = computed(() => (this.isBrowser && this.authenticated() && !this.impersonating() ? this.event() : null));
    return toSignal(
      toObservable(readable).pipe(switchMap((event) => (event ? this.viewerService.load(event).pipe(startWith({ ...empty, pending: true })) : of(empty)))),
      {
        initialValue: empty,
      }
    );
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
      this.setPreviewTags(event);
    } else {
      this.removePreviewTags();
      this.meta.updateTag({ name: 'robots', content: 'noindex' });
    }
  }

  /** Link previews and search data (#7940): the event's public facts only, never a code or anything about a viewer. */
  private setPreviewTags(event: PublicEvent): void {
    this.removePreviewTags();
    const url = this.canonicalUrl();
    const description = buildPublicEventSummary(event);
    const image = event.share_image_url ?? event.cover_url ?? `${environment.urls.home}${PUBLIC_EVENT_DEFAULT_PREVIEW_IMAGE_PATH}`;

    this.meta.addTags([
      { property: 'og:title', content: event.name },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'LFX' },
      { property: 'og:url', content: url },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: event.name },
      { property: 'og:image', content: image },
      { name: 'twitter:image', content: image },
    ]);
    if (description) {
      this.meta.addTags([
        { name: 'description', content: description },
        { property: 'og:description', content: description },
        { name: 'twitter:description', content: description },
      ]);
    }

    const canonical = this.document.createElement('link');
    canonical.setAttribute('rel', 'canonical');
    canonical.setAttribute('href', url);
    const jsonLd = this.document.createElement('script');
    jsonLd.setAttribute('type', 'application/ld+json');
    jsonLd.textContent = buildPublicEventJsonLd(event, url);
    // `appendChild`, not `append`: the server's DOM does not have the latter.
    this.document.head.appendChild(canonical);
    this.document.head.appendChild(jsonLd);
  }

  private removePreviewTags(): void {
    for (const selector of PUBLIC_EVENT_PREVIEW_TAG_SELECTORS) {
      Array.from(this.document.head.querySelectorAll(selector)).forEach((element) => element.remove());
    }
  }
}
