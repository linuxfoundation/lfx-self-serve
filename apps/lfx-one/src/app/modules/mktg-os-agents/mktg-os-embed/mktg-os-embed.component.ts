// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  PLATFORM_ID,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NavigationEnd, NavigationSkipped, Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import {
  MKTG_OS_EMBED_DENIAL_SCREENS,
  MKTG_OS_EMBED_ERROR_CODES,
  MKTG_OS_EMBED_HOST_SOURCE,
  MKTG_OS_EMBED_LOAD_TIMEOUT_MS,
  MKTG_OS_EMBED_NAV_HOST,
  MKTG_OS_EMBED_NAV_PARAM,
  MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS,
  MKTG_OS_SUMMARY_ORIGINS,
} from '@lfx-one/shared/constants';
import type {
  MktgOsEmbedDenial,
  MktgOsEmbedDenialReason,
  MktgOsEmbedDenialScreen,
  MktgOsEmbedDenialScreenKey,
  MktgOsEmbedHostMessage,
  MktgOsEmbedTicketFailure,
} from '@lfx-one/shared/interfaces';
import {
  isMktgOsEmbedFinalDenialReason,
  isMktgOsEmbedTransientTicketFailure,
  isMktgOsMemberPilot,
  mktgOsEmbedBasePath,
  mktgOsEmbedDenialScreenKey,
  mktgOsEmbedTicketFailureScreen,
  normalizeMktgOsEmbedFramePath,
  parseMktgOsEmbedFrameMessage,
  toMktgOsEmbedFramePath,
  toMktgOsEmbedHostUrl,
} from '@lfx-one/shared/utils';
import { AppService } from '@services/app.service';
import { MktgOsEmbedAccessService } from '@services/mktg-os-embed-access.service';
import { MktgOsEmbedNavService } from '@services/mktg-os-embed-nav.service';
import { NavbarCollapseService } from '@services/navbar-collapse.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { filter, finalize, fromEvent, Subscription, take } from 'rxjs';

/**
 * Marketing OS served by an embedded app, framed inside the LFX One shell.
 *
 * LFX One owns the navigation. The embedded app draws no sidebar of its own (`?nav=host`), reports
 * its navigation for the LFX One sidebar to draw and remember (`MktgOsEmbedNavService`), and the two keep their
 * addresses in step: every route below Marketing OS mirrors the embedded app's own address, so a
 * link, a reload and the back button all land where the person was.
 *
 * One click is one history entry. A move the person made inside the frame pushes an entry there and
 * this page REPLACES its own address to match; a move made here (the sidebar, back, forward) pushes
 * here and the frame replaces its entry.
 *
 * The embedded app keeps its own sessions and cannot see LFX One's, so on every load it asks who is
 * signed in (`ticket-request`). This page fetches a signed ticket from LFX One's server and hands
 * it to the frame, which exchanges it for a session. The ticket only ever goes to the frame of the
 * instance it was signed for: the server says which (`audience`), and a ticket signed for any
 * other origin than the frame's is never posted.
 *
 * The server supplies the origin for the selected project through `MktgOsEmbedAccessService`. A project selected in
 * place, without a navigation, leaves the frame empty until the server has answered for it.
 *
 * When the person is not let in, a screen saying why takes the frame's place
 * (`MKTG_OS_EMBED_DENIAL_SCREENS`): when the instance refused the session (the frame's
 * `ticket-denied`, with its reason), when LFX One refused the ticket (told apart by asking `/access`
 * again), and when `/access` says the instance could not be reached. Each refusal also asks
 * `/access` again, so a person who is not a member loses Marketing OS from the sidebar. A refusal
 * belongs to the project and instance it was for; a project switch drops it.
 *
 * Until the app reports where it is, it cannot be moved by message (a dropped tunnel or a failed load
 * leaves nothing listening), so a navigation here loads the frame again at the new address, as a
 * fresh sign-in. A load that sends nothing at all within `MKTG_OS_EMBED_LOAD_TIMEOUT_MS` also gets a
 * Reload button.
 */
@Component({
  selector: 'lfx-mktg-os-embed',
  imports: [ButtonComponent, EmptyStateComponent],
  templateUrl: './mktg-os-embed.component.html',
})
export class MktgOsEmbedComponent {
  private readonly context = inject(ProjectContextService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly embedNav = inject(MktgOsEmbedNavService);
  private readonly embedAccess = inject(MktgOsEmbedAccessService);
  private readonly navbarCollapse = inject(NavbarCollapseService, { optional: true });
  private readonly userService = inject(UserService, { optional: true });
  /** The instance that serves the selected project, as LFX One's server answered. `''` until it has. */
  private readonly embedOrigin: Signal<string> = computed(() => this.embedAccess.originFor(this.context.activeContext()?.slug));
  private readonly frame = viewChild<ElementRef<HTMLIFrameElement>>('frame');

  /** Where the embedded app last said it is, or was last told to go. Null until this load's first report. */
  private framePath: string | null = null;
  /** The instance `framePath` belongs to. An address in one instance means nothing in another. */
  private framePathOrigin = '';
  /** Whether a `/ticket` call for the current frame is in flight. */
  private ticketRequestInFlight = false;
  /** Active `/ticket` subscription, cancelled if the frame moves to another project or retries. */
  private ticketRequestSub: Subscription | null = null;
  /** Monotonic timestamp (`performance.now()`) of the last started `/ticket` call for the current frame. */
  private lastTicketRequestAt: number | null = null;
  /** One deferred `ticket-request` waiting for the minimum interval to finish. */
  private pendingTicketOrigin: string | null = null;
  /** Timer scheduled to serve `pendingTicketOrigin` when the minimum interval ends. */
  private pendingTicketTimer: ReturnType<typeof setTimeout> | null = null;
  /** Whether this component has been destroyed, so an in-flight finalize never starts a pending request. */
  private destroyed = false;
  /** The wait for this load's first message. Stopped as soon as one arrives, not at the next render. */
  private loadTimer: ReturnType<typeof setTimeout> | null = null;
  /** The project and instance the current ticket-request throttle state belongs to. */
  private ticketThrottleContext: { slug: string | undefined; origin: string } | null = null;

  /** The frame is a browser-only surface; flips after hydration so SSR and initial browser render match. */
  protected readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly rendered = signal(false);
  /** True while a project is selected and `/access` has not answered for it yet. */
  protected readonly accessPending: Signal<boolean> = computed(() => {
    const slug = this.context.activeContext()?.slug;
    if (!slug) {
      return false;
    }

    const decisionFor = (this.embedAccess as { decisionFor?: (projectSlug: string | undefined) => unknown }).decisionFor;
    const answer = typeof decisionFor === 'function' ? decisionFor.call(this.embedAccess, slug) : this.embedAccess.answerFor(slug);
    return answer === null;
  });
  /** Matches the exact remaining viewport height below the mobile header and impersonation banner. */
  protected readonly shellHeightClass: Signal<string> = computed(() => {
    const impersonating = this.userService?.impersonating?.() ?? false;
    const railAtAnyWidth = this.navbarCollapse?.railAtAnyWidth?.() ?? false;
    if (impersonating) {
      return railAtAnyWidth ? 'h-[calc(100dvh-36px)]' : 'h-[calc(100dvh-101px)] lg:h-[calc(100dvh-36px)]';
    }

    return railAtAnyWidth ? 'h-dvh' : 'h-[calc(100dvh-65px)] lg:h-dvh';
  });
  /** The project and instance for which this frame has been posted a ticket, awaiting proof of sign-in. */
  private ticketPosted: { slug: string; origin: string; subject: string | null } | null = null;
  /** The project and instance for which this frame has proven a session (first `nav` after a posted ticket). */
  private readonly signedIn = signal<{ slug: string; origin: string } | null>(null);
  /** The last refusal, for the project and instance it was for. */
  protected readonly denial = signal<MktgOsEmbedDenial | null>(null);
  /** A retry is asking `/access` again. */
  protected readonly retrying = signal(false);
  protected readonly projectName: Signal<string> = computed(() => this.context.activeContext()?.name ?? 'Project');
  /** Counts reloads. The template keys the iframe on it, so a new count is a new frame even at the same address. */
  protected readonly frameAttempt = signal(0);
  protected readonly frameUrl: Signal<SafeResourceUrl | null> = this.initFrameUrl();
  /** The screen drawn in place of the frame, `null` while the frame is the page. */
  protected readonly screen: Signal<MktgOsEmbedDenialScreen | null> = this.initScreen();
  /** The frame as drawn: its address, or `null` while a refusal has its place. A new value is a new load. */
  private readonly drawnFrame: Signal<SafeResourceUrl | null> = computed(() => (this.screen() ? null : this.frameUrl()));
  /** Whether this load of the frame has sent a message. */
  private readonly frameReady = linkedSignal({ source: this.drawnFrame, computation: () => false });
  /** Whether this load of the frame has had its time to send one. */
  private readonly loadTimeElapsed = linkedSignal({ source: this.drawnFrame, computation: () => false });
  protected readonly frameTimedOut: Signal<boolean> = computed(() => this.loadTimeElapsed() && !this.frameReady());

  public constructor() {
    // The embedded app fills the viewport and scrolls inside its own frame, so the layout's footer
    // has no place below it. Released when the page is left.
    this.destroyRef.onDestroy(inject(AppService).claimFooter());

    if (!this.isBrowser) {
      return;
    }

    // Flip after the first browser render so SSR's empty shell hydrates without a markup mismatch.
    afterNextRender(() => this.rendered.set(true));

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.clearPendingTicketRequest();
    });

    effect((onCleanup) => {
      if (!this.drawnFrame() || this.frameReady()) {
        return;
      }

      const timer = setTimeout(() => this.loadTimeElapsed.set(true), MKTG_OS_EMBED_LOAD_TIMEOUT_MS);
      this.loadTimer = timer;
      onCleanup(() => clearTimeout(timer));
    });

    fromEvent<MessageEvent>(window, 'message')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.onFrameMessage(event));

    this.router.events
      .pipe(
        // A click on the entry for the current address is skipped by the router, and still has to reload a dead frame.
        filter((event): event is NavigationEnd | NavigationSkipped => event instanceof NavigationEnd || event instanceof NavigationSkipped),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event) => this.onHostNavigated(event instanceof NavigationEnd ? event.urlAfterRedirects : event.url));

    // Drop the frame's signed-in record and ticket-request throttle once the page moves to another
    // project or instance, so a return or switch starts as a fresh sign-in.
    effect(() => {
      const slug = this.context.activeContext()?.slug;
      const origin = this.embedOrigin();
      if (this.ticketThrottleContext && (this.ticketThrottleContext.slug !== slug || this.ticketThrottleContext.origin !== origin)) {
        this.resetTicketThrottle();
      }
      this.ticketThrottleContext = { slug, origin };
      if (this.ticketPosted && (this.ticketPosted.slug !== slug || this.ticketPosted.origin !== origin)) {
        this.ticketPosted = null;
      }
      const active = untracked(this.signedIn);
      if (active && (active.slug !== slug || active.origin !== origin)) {
        this.signedIn.set(null);
      }
    });
  }

  /** Load the frame again, at the address this page is on, as a fresh sign-in. */
  protected reloadFrame(): void {
    this.framePath = null;
    this.framePathOrigin = '';
    this.resetTicketThrottle();
    this.ticketPosted = null;
    this.signedIn.set(null);
    this.frameAttempt.update((attempt) => attempt + 1);
  }

  /**
   * Try again from a `retry` screen: ask `/access` again, then drop the refusal, so the frame is
   * drawn anew and asks for a ticket of its own (or the screen stays when the instance still cannot
   * be reached).
   */
  protected retry(): void {
    const slug = this.context.activeContext()?.slug;
    if (!slug || this.retrying()) {
      return;
    }

    this.retrying.set(true);
    this.embedAccess
      .refresh(slug)
      .pipe(
        take(1),
        finalize(() => this.retrying.set(false))
      )
      .subscribe(() => {
        this.framePath = null;
        this.framePathOrigin = '';
        this.resetTicketThrottle();
        this.ticketPosted = null;
        this.signedIn.set(null);
        this.frameAttempt.update((attempt) => attempt + 1);
        this.denial.set(null);
      });
  }

  /** A message from the frame: only from the embedded app's own origin and this page's own frame. */
  private onFrameMessage(event: MessageEvent): void {
    const origin = this.embedOrigin();
    if (!origin || event.origin !== origin || event.source !== this.frame()?.nativeElement.contentWindow) {
      return;
    }

    const message = parseMktgOsEmbedFrameMessage(event.data);
    const basePath = mktgOsEmbedBasePath(this.router.url);
    if (!message || basePath === null) {
      return;
    }

    this.frameReady.set(true);
    if (this.loadTimer !== null) {
      clearTimeout(this.loadTimer);
      this.loadTimer = null;
    }

    if (message.type === 'lfx-member-summary' || message.type === 'lfx-member-engagement') {
      const port = event.ports[0];
      if (!port || event.ports.length !== 1) return;
      const active = this.signedIn();
      const ticket = this.ticketPosted;
      const current = () =>
        ticket?.subject === message.username &&
        ticket.slug === message.project &&
        ticket.origin === origin &&
        this.sameTicketPosted(ticket) &&
        active?.slug === message.project &&
        active.origin === origin &&
        this.signedIn() === active &&
        MKTG_OS_SUMMARY_ORIGINS[message.project] === origin &&
        this.context.activeContext()?.slug === message.project &&
        this.embedOrigin() === origin &&
        event.source === this.frame()?.nativeElement.contentWindow;
      if (!current()) {
        port.postMessage({ ok: false });
        port.close();
        return;
      }
      this.embedAccess
        .memberSummary(message, origin)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => port.close())
        )
        .subscribe((result) => port.postMessage(current() ? result : { ok: false }));
      return;
    }

    if (message.type === 'lfx-member-search') {
      // A dedicated reply port cannot deliver a late result to a newly navigated frame.
      const port = event.ports[0];
      if (!port || event.ports.length !== 1) return;
      const active = this.signedIn();
      const ticket = this.ticketPosted;
      const current = () =>
        this.sameTicketPosted(ticket) &&
        isMktgOsMemberPilot(message.project, origin) &&
        !!active &&
        active.slug === message.project &&
        active.origin === origin &&
        this.signedIn() === active &&
        this.context.activeContext()?.slug === message.project &&
        this.embedOrigin() === origin &&
        event.source === this.frame()?.nativeElement.contentWindow;
      if (!current()) {
        port.postMessage({ ok: false });
        port.close();
        return;
      }
      this.embedAccess
        .searchMembers(message, origin)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => port.close())
        )
        .subscribe((result) => port.postMessage(current() ? result : { ok: false }));
      return;
    }

    if (message.type === 'nav') {
      const slug = this.context.activeContext()?.slug;
      if (slug) {
        this.markFrameSignedIn(slug, origin);
        this.embedNav.report(slug, origin, message.items);
      }

      return;
    }

    if (message.type === 'ticket-request') {
      this.sendTicket(origin);
      return;
    }

    if (message.type === 'ticket-denied') {
      this.onSessionRefused(origin, message.reason);
      return;
    }

    // The embedded app moved. Mirror it in this page's address without adding a history entry.
    // `location` is posted on every resolved route (including `/embed-access` on a refused first
    // sign-in), so it never counts as proof of sign-in — only `nav` from the signed-in sidebar does.
    this.framePath = normalizeMktgOsEmbedFramePath(message.path);
    this.framePathOrigin = origin;
    if (this.framePath !== toMktgOsEmbedFramePath(this.router.url)) {
      void this.router.navigateByUrl(toMktgOsEmbedHostUrl(basePath, this.framePath, this.router.url), { replaceUrl: true });
    }
  }

  /**
   * This page was navigated (sidebar, back, forward): take the embedded app there if it is elsewhere,
   * or load it again there if it has not said where it is.
   */
  private onHostNavigated(hostUrl: string): void {
    if (mktgOsEmbedBasePath(hostUrl) === null) {
      return;
    }

    if (this.framePath === null) {
      this.reloadFrame();
      return;
    }

    const wanted = toMktgOsEmbedFramePath(hostUrl);
    if (wanted !== this.framePath) {
      this.framePath = wanted;
      this.post({ type: 'navigate', path: wanted });
    }
  }

  /**
   * Answer the frame's question of who is signed in. `origin` is the frame's: the instance that
   * asked. Nothing is sent when the selected project (and so the instance) changed while the ticket
   * was being fetched; the new frame asks again.
   *
   * The ticket is posted only when the server signed it for exactly that origin (`audience`, its
   * `aud`), and only with that origin as the target. The server finds the instance afresh for each
   * ticket, so when it now names another instance than the one this page framed, the frame is
   * refused (`ticket-denied`) and the page asks the server again which instance serves the project;
   * its answer reloads the frame at the right instance, which then asks for a ticket of its own.
   */
  private sendTicket(origin: string): void {
    const slug = this.context.activeContext()?.slug;
    if (!slug || this.destroyed) {
      return;
    }

    const now = performance.now();
    if (this.ticketRequestInFlight) {
      this.queuePendingTicketRequest(origin, now);
      return;
    }

    if (this.lastTicketRequestAt !== null) {
      const elapsed = now - this.lastTicketRequestAt;
      if (elapsed >= 0 && elapsed < MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS) {
        this.queuePendingTicketRequest(origin, now);
        return;
      }
    }

    this.clearPendingTicketRequest();
    this.ticketRequestInFlight = true;
    this.lastTicketRequestAt = now;

    const sub = this.embedAccess
      .ticket(slug)
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.ticketRequestInFlight = false;
          this.ticketRequestSub = null;
          this.flushPendingTicketRequest();
        })
      )
      .subscribe({
        next: ({ ticket, audience }) => {
          if (this.embedOrigin() !== origin) {
            return;
          }

          if (audience === origin) {
            const subject = this.loginSubject(ticket, slug, origin);
            if (this.ticketPosted?.subject !== subject) this.signedIn.set(null);
            this.ticketPosted = { slug, origin, subject };
            this.post({ type: 'ticket', ticket }, audience);
            return;
          }

          this.ticketPosted = null;
          this.signedIn.set(null);
          this.post({ type: 'ticket-denied' }, origin);
          this.embedAccess.refresh(slug).pipe(take(1)).subscribe();
        },
        error: (error: unknown) => {
          if (this.embedOrigin() !== origin) {
            return;
          }

          const failure = this.ticketFailure(error);
          if (this.isFrameSignedIn(slug, origin)) {
            this.onRenewalTicketRefused(slug, origin, failure);
            return;
          }

          this.post({ type: 'ticket-denied' }, origin);
          this.onTicketRefused(slug, origin, failure);
        },
      });
    if (this.ticketRequestInFlight) {
      this.ticketRequestSub = sub;
    }
  }

  private queuePendingTicketRequest(origin: string, now: number): void {
    this.pendingTicketOrigin = origin;
    if (this.pendingTicketTimer !== null) {
      return;
    }

    const elapsed = this.lastTicketRequestAt === null ? MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS : now - this.lastTicketRequestAt;
    if (elapsed >= 0 && elapsed < MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS) {
      const waitMs = Math.ceil(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS - elapsed);
      this.pendingTicketTimer = setTimeout(() => {
        this.pendingTicketTimer = null;
        this.flushPendingTicketRequest();
      }, waitMs);
    }
  }

  private flushPendingTicketRequest(): void {
    if (this.destroyed || this.ticketRequestInFlight || this.pendingTicketTimer !== null) {
      return;
    }

    const pendingOrigin = this.pendingTicketOrigin;
    this.pendingTicketOrigin = null;
    if (pendingOrigin && this.embedOrigin() === pendingOrigin) {
      this.sendTicket(pendingOrigin);
    }
  }

  private resetTicketThrottle(): void {
    this.clearPendingTicketRequest();
    this.ticketRequestSub?.unsubscribe();
    this.ticketRequestSub = null;
    this.ticketRequestInFlight = false;
    this.lastTicketRequestAt = null;
  }

  private clearPendingTicketRequest(): void {
    if (this.pendingTicketTimer !== null) {
      clearTimeout(this.pendingTicketTimer);
      this.pendingTicketTimer = null;
    }
    this.pendingTicketOrigin = null;
  }

  /**
   * The instance refused the session the ticket asked for, and the frame said why. Before the
   * frame proves its first sign-in (its first `nav` message following a posted ticket — never
   * `location`), every refusal replaces it with the matching screen. Once the frame is already
   * signed in, only a final refusal (`not-a-member`, `removed`, `no-role`, `identity-conflict`,
   * `ticket-version`) replaces it: a transient renewal blip leaves the working frame in place for
   * the app's own back-off retry.
   */
  private onSessionRefused(origin: string, reason: MktgOsEmbedDenialReason | null): void {
    const slug = this.context.activeContext()?.slug;
    if (!slug) {
      return;
    }

    if (this.isFrameSignedIn(slug, origin) && !isMktgOsEmbedFinalDenialReason(reason)) {
      return;
    }

    this.showDenial(slug, origin, mktgOsEmbedDenialScreenKey(reason));
    this.embedAccess.refresh(slug, true).pipe(take(1)).subscribe();
  }

  /**
   * LFX One refused a renewal ticket for a frame that already has a session. A transient failure
   * (rate limit, network error, 5xx, unreachable instance, or a 403 while `/access` still says
   * member) posts `ticket-denied` with reason `unavailable` and leaves the frame in place so the
   * app keeps unsaved work and retries on its own back-off. Only a final answer (not a member, or
   * impersonating) replaces the frame with a screen.
   */
  private onRenewalTicketRefused(slug: string, origin: string, failure: MktgOsEmbedTicketFailure): void {
    if (failure.code === MKTG_OS_EMBED_ERROR_CODES.IMPERSONATION_BLOCKED) {
      this.post({ type: 'ticket-denied' }, origin);
      this.showDenial(slug, origin, 'impersonating');
      this.embedAccess.refresh(slug).pipe(take(1)).subscribe();
      return;
    }

    if (isMktgOsEmbedTransientTicketFailure(failure)) {
      this.post({ type: 'ticket-denied', reason: 'unavailable' }, origin);
      return;
    }

    this.embedAccess
      .refresh(slug)
      .pipe(take(1))
      .subscribe((answer) => {
        if (this.context.activeContext()?.slug !== slug || this.embedOrigin() !== origin) {
          return;
        }

        const screen = mktgOsEmbedTicketFailureScreen(failure, answer, origin);
        if (screen === 'not-a-member' || screen === 'impersonating') {
          this.post({ type: 'ticket-denied' }, origin);
          this.showDenial(slug, origin, screen);
          return;
        }

        if (screen === null) {
          this.post({ type: 'ticket-denied' }, origin);
          return;
        }

        this.post({ type: 'ticket-denied', reason: 'unavailable' }, origin);
      });
  }

  /**
   * A 403 gives no reason. Check membership again and let the new answer determine whether
   * to show a refusal, change instances or return to the built-in kit.
   */
  private onTicketRefused(slug: string, origin: string, failure: MktgOsEmbedTicketFailure): void {
    this.embedAccess
      .refresh(slug)
      .pipe(take(1))
      .subscribe((answer) => {
        const screen = mktgOsEmbedTicketFailureScreen(failure, answer, origin);
        if (screen) {
          this.showDenial(slug, origin, screen);
        }
      });
  }

  /** Draw `screen` for this project and instance, unless the page has moved on since. */
  private showDenial(slug: string, origin: string, screen: MktgOsEmbedDenialScreenKey): void {
    if (this.context.activeContext()?.slug === slug && this.embedOrigin() === origin) {
      this.clearPendingTicketRequest();
      this.ticketPosted = null;
      this.signedIn.set(null);
      this.denial.set({ slug, origin, screen });
    }
  }

  private markFrameSignedIn(slug: string, origin: string): void {
    if (this.ticketPosted?.slug === slug && this.ticketPosted.origin === origin && !this.isFrameSignedIn(slug, origin)) {
      this.signedIn.set({ slug, origin });
    }
  }

  private isFrameSignedIn(slug: string, origin: string): boolean {
    const active = this.signedIn();
    return active?.slug === slug && active.origin === origin;
  }

  // The parent already received this login from LFX One. Its subject is only a
  // constraint on disclosure. The server verifies the caller independently.
  private loginSubject(ticket: string, slug: string, origin: string): string | null {
    try {
      const claims = JSON.parse(atob(ticket.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return claims.ver === 2 &&
        claims.use === 'sign-in' &&
        claims.iss === 'lfx-one' &&
        claims.aud === origin &&
        claims.org === slug &&
        claims.project === slug &&
        typeof claims.sub === 'string'
        ? claims.sub
        : null;
    } catch {
      return null;
    }
  }

  /** What the browser saw of a failed `/ticket`: its status and error code, when it had them. */
  private ticketFailure(error: unknown): MktgOsEmbedTicketFailure {
    if (!(error instanceof HttpErrorResponse)) {
      return { status: 0, code: null };
    }

    const code: unknown = (error.error as Record<string, unknown> | null)?.['code'];
    return { status: error.status, code: typeof code === 'string' ? code : null };
  }

  /** Post to this page's frame, delivered only while the frame's document is at `targetOrigin`. */
  private post(message: MktgOsEmbedHostMessage, targetOrigin: string = this.embedOrigin()): void {
    if (targetOrigin) {
      this.frame()?.nativeElement.contentWindow?.postMessage({ source: MKTG_OS_EMBED_HOST_SOURCE, ...message }, targetOrigin);
    }
  }

  private initScreen(): Signal<MktgOsEmbedDenialScreen | null> {
    return computed(() => {
      const slug = this.context.activeContext()?.slug;
      const origin = this.embedOrigin();
      if (!slug || !origin) {
        return null;
      }

      const denial = this.denial();
      if (denial && denial.slug === slug && denial.origin === origin) {
        return MKTG_OS_EMBED_DENIAL_SCREENS[denial.screen];
      }

      // An already-signed-in frame keeps running across a transient `/access` outage; only a fresh
      // open replaces it with the unavailable screen before it can ask for a ticket.
      if (this.isFrameSignedIn(slug, origin)) {
        return null;
      }

      // The server named the instance but could not ask it: say so rather than frame a page that
      // would only be refused a ticket.
      return this.embedAccess.answerFor(slug)?.reachable === false ? MKTG_OS_EMBED_DENIAL_SCREENS.unavailable : null;
    });
  }

  private initFrameUrl(): Signal<SafeResourceUrl | null> {
    return computed(() => {
      const slug = this.context.activeContext()?.slug;
      const origin = this.embedOrigin();
      this.frameAttempt();
      if (!origin || !slug) {
        return null;
      }

      // The frame is opened at the address this page is on, and moved by message after that:
      // re-reading the router here would reload the frame on every navigation.
      const framePath = untracked(() => this.openFramePath(origin));
      const url = new URL(framePath, origin);
      url.searchParams.set('project', slug);
      url.searchParams.set(MKTG_OS_EMBED_NAV_PARAM, MKTG_OS_EMBED_NAV_HOST);
      // The origin comes from server configuration, never from the page or the user.
      return this.sanitizer.bypassSecurityTrustResourceUrl(url.toString());
    });
  }

  /**
   * The address a new load of the frame opens at: where the embedded app was, when the same instance
   * is loaded again for another project; that instance's start, when it is another one; and this
   * page's address when the app has not said where it is.
   */
  private openFramePath(origin: string): string {
    const lastPath = this.framePath;
    const otherInstance = this.framePathOrigin !== '' && this.framePathOrigin !== origin;
    this.framePath = null;
    this.framePathOrigin = origin;
    if (otherInstance) {
      return '/';
    }

    return lastPath ?? toMktgOsEmbedFramePath(this.router.url);
  }

  /** Whether `ticketPosted` still names the same project, instance origin, and login subject across renewals. */
  private sameTicketPosted(ticket: { slug: string; origin: string; subject: string | null } | null): boolean {
    return (
      !!ticket &&
      !!this.ticketPosted &&
      this.ticketPosted.slug === ticket.slug &&
      this.ticketPosted.origin === ticket.origin &&
      this.ticketPosted.subject === ticket.subject
    );
  }
}
