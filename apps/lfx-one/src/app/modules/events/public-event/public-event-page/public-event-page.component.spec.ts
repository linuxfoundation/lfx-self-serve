// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT, Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, makeStateKey, PLATFORM_ID, REQUEST_CONTEXT, signal, TransferState } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ɵDominoAdapter as DominoAdapter } from '@angular/platform-server';
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter } from '@angular/router';
import { environment } from '@environments/environment';
import { PublicEvent, PublicEventPageState, PublicEventViewer } from '@lfx-one/shared/interfaces';
import { OverlayStateService } from '@services/overlay-state.service';
import { ClipboardShareService } from '@services/clipboard-share.service';
import { UserService } from '@services/user.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { captureRegisterLinkCode } from '@shared/utils/register-link-code.util';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotFoundComponent } from '../../../not-found/not-found.component';
import { PublicEventViewerService } from '../services/public-event-viewer.service';
import { PublicEventService } from '../services/public-event.service';
import { PublicEventPageComponent } from './public-event-page.component';

// The real page pulls in PrimeNG card and buttons; only its presence matters here.
@Component({ selector: 'lfx-not-found', template: '<p data-testid="not-found-stub">Page not found</p>' })
class NotFoundStubComponent {}

const full: PublicEvent = {
  slug: 'test-summit',
  name: 'Test Summit',
  start: '2027-02-02T23:00:00.000Z',
  end: '2027-02-03T03:00:00.000Z',
  timezone: 'America/New_York',
  city: 'Oslo',
  country: 'Norway',
  venue_name: 'Test Hall',
  venue_address: '1 Main St, Oslo',
  cover_url: 'https://example.com/cover.png',
  description: 'About the summit.',
  host: { name: 'Test Project', logo_url: 'https://example.com/logo.png', parent: 'Test Foundation' },
  price_from: 10,
  currency: 'USD',
  website_url: 'https://example.com/summit',
};

describe('PublicEventPageComponent', () => {
  let fixture: ComponentFixture<PublicEventPageComponent>;
  let getPublicEvent: ReturnType<typeof vi.fn>;
  let load: ReturnType<typeof vi.fn>;
  let openDrawer: ReturnType<typeof vi.fn>;
  let copyLink: ReturnType<typeof vi.fn>;
  let replaceState: ReturnType<typeof vi.spyOn>;
  let paramMap: BehaviorSubject<ParamMap>;
  let queryParamMap: BehaviorSubject<ParamMap>;

  async function setup(
    options: {
      response?: Observable<PublicEvent>;
      code?: string;
      signedIn?: boolean;
      impersonating?: boolean;
      viewer?: PublicEventViewer;
      transferred?: PublicEventPageState;
      server?: object;
      serverDocument?: Document;
    } = {}
  ) {
    getPublicEvent = vi.fn(() => options.response ?? of(full));
    copyLink = vi.fn(() => true);
    load = vi.fn(() => of(options.viewer ?? { ticket: null, offer: null }));
    openDrawer = vi.fn();
    paramMap = new BehaviorSubject(convertToParamMap({ slug: 'test-summit' }));
    queryParamMap = new BehaviorSubject(convertToParamMap(options.code ? { code: options.code } : {}));
    await TestBed.configureTestingModule({
      imports: [PublicEventPageComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap, queryParamMap },
        },
        { provide: PublicEventService, useValue: { getPublicEvent } },
        { provide: ClipboardShareService, useValue: { copyLink } },
        ...(options.server
          ? [
              { provide: PLATFORM_ID, useValue: 'server' },
              { provide: REQUEST_CONTEXT, useValue: options.server },
            ]
          : []),
        { provide: PublicEventViewerService, useValue: { load } },
        { provide: UiDrawerService, useValue: { open: openDrawer } },
        {
          provide: UserService,
          useValue: {
            authenticated: signal(options.signedIn ?? false),
            impersonating: signal(options.impersonating ?? false),
            user: signal(options.signedIn ? { given_name: 'Alex', email: 'alex@example.com' } : null),
          },
        },
      ],
    })
      .overrideComponent(PublicEventPageComponent, {
        remove: { imports: [NotFoundComponent] },
        // The component's own DOM calls go to this document; Angular keeps rendering into the test's.
        add: { imports: [NotFoundStubComponent], providers: options.serverDocument ? [{ provide: DOCUMENT, useValue: options.serverDocument }] : [] },
      })
      .compileComponents();
    if (options.transferred) {
      TestBed.inject(TransferState).set(makeStateKey<PublicEventPageState>('publicEventState'), options.transferred);
    }
    replaceState = vi.spyOn(TestBed.inject(Location), 'replaceState');
    fixture = TestBed.createComponent(PublicEventPageComponent);
    await fixture.whenStable();
  }

  const find = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  const registerHrefs = () =>
    [...fixture.nativeElement.querySelectorAll('a[href*="/register"]')].map((link) => (link as HTMLAnchorElement).getAttribute('href'));

  it('shows every field the event has', async () => {
    await setup();

    expect(find('public-event-title')?.textContent).toContain('Test Summit');
    expect(find('public-event-date')?.textContent).toContain('Tuesday, February 2, 2027');
    expect(find('public-event-place')?.textContent).toContain('Oslo, Norway');
    expect(find('public-event-host')?.textContent).toContain('Part of Test Foundation');
    expect(find('public-event-price')?.textContent).toContain('From $10');
    expect(find('public-event-about')?.textContent).toContain('About the summit.');
    expect(find('public-event-location')?.textContent).toContain('1 Main St, Oslo');
    expect(find('public-event-schedule')?.getAttribute('href')).toBe('https://example.com/summit');
    expect(find('public-event-cover')).not.toBeNull();
    expect(find('public-event-cover-fallback')).toBeNull();
  });

  it('renders nothing for absent fields, and the type fallback without a cover', async () => {
    await setup({ response: of({ slug: 'test-summit', name: 'Test Summit' }) });

    for (const testId of ['date', 'place', 'host', 'price', 'about', 'location', 'schedule', 'cover']) {
      expect(find(`public-event-${testId}`), testId).toBeNull();
    }
    expect(find('public-event-cover-fallback')?.textContent).toContain('Test Summit');
  });

  it('links Register to the register page, in the card and the phone bar, in the same tab', async () => {
    await setup();

    expect(registerHrefs()).toEqual(['/events/test-summit/register', '/events/test-summit/register']);
    expect(find('public-event-register')?.querySelector('a')?.getAttribute('target')).toBe('_self');
  });

  it('links Register to the Cvent page of an event without LFX registration, leaving the code off', async () => {
    const cvent = 'https://register.linuxfoundation.org/d/abc123';
    await setup({ response: of({ ...full, registration_url: cvent }), code: 'SAVE1' });

    for (const testId of ['public-event-register', 'public-event-register-bar']) {
      const link = find(testId)?.querySelector('a');
      expect(link?.getAttribute('href'), testId).toBe(cvent);
      expect(link?.getAttribute('target'), testId).toBe('_self');
    }
    expect(registerHrefs().filter((href) => href?.startsWith('/events/'))).toEqual([]);
  });

  it('carries the share link code to Register and sign-in without showing it', async () => {
    await setup({ code: 'SAVE 1' });

    expect(registerHrefs()).toEqual(['/events/test-summit/register?code=SAVE%201', '/events/test-summit/register?code=SAVE%201']);
    expect(find('public-event-sign-in')?.getAttribute('href')).toBe(`/login?returnTo=${encodeURIComponent('/events/test-summit?code=SAVE%201')}`);
    expect(fixture.nativeElement.textContent).not.toContain('SAVE');
  });

  it('offers Sign in only to a signed-out visitor', async () => {
    await setup({ signedIn: true });

    expect(find('public-event-sign-in')).toBeNull();
  });

  it('shows the not-found page for a 404', async () => {
    await setup({ response: throwError(() => new HttpErrorResponse({ status: 404 })) });

    expect(find('not-found-stub')).not.toBeNull();
    expect(find('public-event-register-bar')).toBeNull();
  });

  it('says the event is unavailable for another failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await setup({ response: throwError(() => new HttpErrorResponse({ status: 503 })) });

    expect(find('public-event-error')).not.toBeNull();
  });

  it('masks every link that carries the code from session replay', async () => {
    await setup({ code: 'SAVE1' });

    const links = [...fixture.nativeElement.querySelectorAll('a[href*="SAVE1"]')] as HTMLElement[];
    expect(links).toHaveLength(3);
    expect(links.every((link) => link.closest('[data-dd-privacy="mask"]'))).toBe(true);
  });

  it('takes the code out of the address bar on a client-side visit', async () => {
    await setup({ code: 'SAVE1' });

    expect(replaceState).toHaveBeenCalledOnce();
    expect(String(replaceState.mock.calls[0])).not.toContain('SAVE1');
  });

  it('picks up the code main.ts took from the address bar', async () => {
    const win = { location: { href: 'https://lfx.example.com/events/test-summit?code=HELD1' }, history: { state: null, replaceState: vi.fn() } };
    captureRegisterLinkCode(win as unknown as Window);
    await setup();

    expect(registerHrefs()).toEqual(['/events/test-summit/register?code=HELD1', '/events/test-summit/register?code=HELD1']);
  });

  it('keeps the server-rendered event instead of refetching it', async () => {
    await setup({
      response: throwError(() => new HttpErrorResponse({ status: 503 })),
      transferred: { slug: 'test-summit', loading: false, notFound: false, error: false, event: full },
    });

    expect(getPublicEvent).not.toHaveBeenCalled();
    expect(find('public-event-title')?.textContent).toContain('Test Summit');
  });

  it('marks an unreadable event unavailable on the server render', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reqContext: { unavailable?: boolean } = {};
    await setup({ response: throwError(() => new HttpErrorResponse({ status: 503 })), server: reqContext });

    expect(reqContext.unavailable).toBe(true);
  });

  it('asks the support launcher to step aside while the Register bar is shown', async () => {
    await setup();
    const overlay = TestBed.inject(OverlayStateService);
    expect(overlay.stickyBarVisible()).toBe(true);

    fixture.destroy();
    expect(overlay.stickyBarVisible()).toBe(false);
  });

  it("drops one event's code when the router reuses the page for another", async () => {
    await setup({ code: 'SAVE1' });

    queryParamMap.next(convertToParamMap({}));
    paramMap.next(convertToParamMap({ slug: 'other-summit' }));
    await fixture.whenStable();

    expect(registerHrefs()).toEqual(['/events/other-summit/register', '/events/other-summit/register']);
  });

  describe('banner (#8044)', () => {
    const logo = 'https://events.linuxfoundation.org/logo-white.svg';
    const banner = () => find('public-event-banner');
    const headings = () => fixture.nativeElement.querySelectorAll('h1') as NodeListOf<HTMLElement>;
    const loadCover = async (width: number, height: number) => {
      const cover = find('public-event-cover') as HTMLImageElement;
      Object.defineProperties(cover, { naturalWidth: { configurable: true, value: width }, naturalHeight: { configurable: true, value: height } });
      cover.dispatchEvent(new Event('load'));
      await fixture.whenStable();
    };

    it('puts the only heading on the cover, with the logo named after the event, the dates and the city', async () => {
      await setup({ response: of({ ...full, logo_url: logo }) });

      expect(headings()).toHaveLength(1);
      expect(banner()?.contains(headings()[0])).toBe(true);
      const image = headings()[0].querySelector('img');
      expect(image?.getAttribute('src')).toBe(logo);
      expect(image?.getAttribute('alt')).toBe('Test Summit');
      expect(banner()?.textContent).toContain('2 February');
      expect(banner()?.textContent).toContain('Oslo, Norway');
      expect(find('public-event-date')).not.toBeNull();
      expect(find('public-event-place')).not.toBeNull();
    });

    it('writes the name on the cover without a logo', async () => {
      await setup();

      expect(headings()).toHaveLength(1);
      expect(banner()?.contains(headings()[0])).toBe(true);
      expect(headings()[0].textContent?.trim()).toBe('Test Summit');
      expect(headings()[0].querySelector('img')).toBeNull();
    });

    it('writes the name when the logo does not load', async () => {
      await setup({ response: of({ ...full, logo_url: logo }) });
      headings()[0].querySelector('img')!.dispatchEvent(new Event('error'));
      await fixture.whenStable();

      expect(headings()[0].querySelector('img')).toBeNull();
      expect(headings()[0].textContent?.trim()).toBe('Test Summit');
    });

    it('goes back to the page without a cover when it does not load', async () => {
      await setup({ response: of({ ...full, logo_url: logo }) });
      find('public-event-cover')!.dispatchEvent(new Event('error'));
      await fixture.whenStable();

      expect(find('public-event-cover')).toBeNull();
      expect(banner()).toBeNull();
      expect(find('public-event-cover-fallback')).not.toBeNull();
      expect(headings()).toHaveLength(1);
      expect(headings()[0].textContent?.trim()).toBe('Test Summit');
    });

    it('keeps the banner on a wide cover', async () => {
      await setup();
      await loadCover(2400, 750);

      expect(banner()).not.toBeNull();
    });

    it('shows a narrower cover whole, with the title below it', async () => {
      await setup({ response: of({ ...full, logo_url: logo }) });
      await loadCover(1200, 630);

      expect(banner()).toBeNull();
      expect(find('public-event-cover')?.className).not.toContain('object-cover');
      expect(headings()).toHaveLength(1);
      expect(headings()[0].textContent?.trim()).toBe('Test Summit');
    });

    it('has no banner and the same heading without a cover', async () => {
      await setup({ response: of({ ...full, cover_url: undefined, logo_url: logo }) });

      expect(banner()).toBeNull();
      expect(headings()).toHaveLength(1);
      expect(headings()[0].querySelector('img')).toBeNull();
      expect(find('public-event-cover-fallback')).not.toBeNull();
    });
  });

  describe('images finished before the page was listening (#8044)', () => {
    let reject: (() => void)[];

    const alreadyFinished = () => {
      reject = [];
      vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
      HTMLImageElement.prototype.decode = () => new Promise<void>((_resolve, fail) => reject.push(() => fail(new Error('decode'))));
    };
    const settle = async () => {
      await new Promise((done) => setTimeout(done));
      await fixture.whenStable();
    };

    afterEach(() => {
      vi.restoreAllMocks();
      delete (HTMLImageElement.prototype as Partial<HTMLImageElement>).decode;
    });

    it('drops a cover that had already failed', async () => {
      alreadyFinished();
      await setup();
      reject.forEach((fail) => fail());
      await settle();

      expect(find('public-event-cover')).toBeNull();
      expect(find('public-event-cover-fallback')).not.toBeNull();
    });

    it("keeps the next event's cover when the read of the one before is cut short", async () => {
      alreadyFinished();
      await setup();
      const first = [...reject];
      getPublicEvent.mockReturnValue(of({ ...full, slug: 'other-summit', cover_url: 'https://example.com/other.png' }));
      paramMap.next(convertToParamMap({ slug: 'other-summit' }));
      await fixture.whenStable();
      first.forEach((fail) => fail());
      await settle();

      expect(find('public-event-cover')?.getAttribute('src')).toBe('https://example.com/other.png');
    });
  });

  describe('Open in Maps (#8044)', () => {
    const query = encodeURIComponent('Test Hall, 1 Main St, Oslo, Oslo, Norway');
    const mapLink = () => find('public-event-maps') as HTMLAnchorElement | null;
    const browser = (userAgent: string) => vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);

    afterEach(() => vi.restoreAllMocks());

    it('links to a Google Maps search for the venue, in a new tab', async () => {
      browser('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36');
      await setup();

      expect(mapLink()?.getAttribute('href')).toBe(`https://www.google.com/maps/search/?api=1&query=${query}`);
      expect(mapLink()?.getAttribute('target')).toBe('_blank');
      expect(mapLink()?.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('links to Apple Maps in Safari on an Apple device', async () => {
      browser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1');
      await setup();

      expect(mapLink()?.getAttribute('href')).toBe(`https://maps.apple.com/?q=${query}`);
    });

    it('renders the Google link on the server, whatever the browser', async () => {
      browser('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15');
      await setup({ server: {} });

      expect(mapLink()?.getAttribute('href')).toBe(`https://www.google.com/maps/search/?api=1&query=${query}`);
    });

    it('has no link without an address', async () => {
      await setup({ response: of({ ...full, venue_address: undefined }) });

      expect(mapLink()).toBeNull();
    });
  });

  describe('signed in (#7939)', () => {
    const ticket = { ticketName: 'In person', canCancel: true, registerOthers: true, appleWallet: true, googleWallet: true };
    const offer = {
      companyName: 'Example Co',
      discountLabel: '100% off',
      originalPrice: 'From $10',
      price: 'Free',
      registerPath: '/events/test-summit/register?code=HELD',
    };
    const hrefs = () => [...fixture.nativeElement.querySelectorAll('a[href]')].map((link) => (link as HTMLAnchorElement).getAttribute('href'));

    it('reads nothing and adds nothing for a signed-out visitor', async () => {
      await setup({ viewer: { ticket, offer } });

      expect(load).not.toHaveBeenCalled();
      expect(find('public-event-ticket')).toBeNull();
      expect(find('public-event-offer')).toBeNull();
      expect(find('public-event-badge')).toBeNull();
      expect(registerHrefs()).toEqual(['/events/test-summit/register', '/events/test-summit/register']);
    });

    it('shows a registered visitor the ticket card in place of registration', async () => {
      await setup({ signedIn: true, viewer: { ticket, offer: null } });
      const card = find('public-event-ticket')!;

      expect(find('public-event-badge')?.textContent).toContain("You're registered");
      const header = card.querySelector('[data-testid="registration-confirmation"]')!;
      expect(header.textContent).toContain("You're registered");
      expect(header.textContent).toContain(full.name);
      expect(header.querySelector('[data-testid="registration-confirmation-dates"]')).not.toBeNull();
      expect(header.textContent).toContain('Confirmation sent to alex@example.com');
      expect(card.textContent).toContain('In person');
      expect(card.textContent).toContain('Your calendar invite updates if times change.');
      expect(card.closest('[data-dd-privacy="mask"]')).not.toBeNull();
      expect(card.getAttribute('data-dd-action-name')).toBe('Event ticket');
      expect(hrefs()).toEqual(expect.arrayContaining(['/events/test-summit/register?for=other', '/events/test-summit/register', '/events?mine=true']));
      expect(find('public-event-registration')).toBeNull();
      expect(find('public-event-ticket-cancel')).not.toBeNull();
      expect(find('public-event-register-bar')?.textContent).toContain('My ticket');
      expect(find('public-event-register-bar')?.textContent).toContain('Register a colleague');
    });

    it('leaves out the colleague, cancel and wallet actions the registration does not allow', async () => {
      await setup({
        signedIn: true,
        viewer: { ticket: { canCancel: false, registerOthers: false, appleWallet: false, googleWallet: false }, offer: null },
      });

      expect(find('public-event-ticket-wallet')).toBeNull();
      expect(find('public-event-ticket-cancel')).toBeNull();
      expect(find('public-event-ticket-colleague')).toBeNull();
      expect(find('public-event-register-bar')?.textContent).not.toContain('Register a colleague');
    });

    it('moves focus to the ticket from the phone bar', async () => {
      await setup({ signedIn: true, viewer: { ticket, offer: null } });
      document.body.appendChild(fixture.nativeElement);
      const card = find('public-event-ticket')!;
      card.scrollIntoView = vi.fn();
      [...find('public-event-register-bar')!.querySelectorAll('button')].at(-1)!.click();

      expect(document.activeElement).toBe(card.querySelector('h2'));
    });

    it('shows the code row beside the normal price when the code does not apply to that ticket', async () => {
      const { originalPrice, price, ...unpriced } = offer;
      await setup({ signedIn: true, viewer: { ticket: null, offer: unpriced } });

      expect(originalPrice && price).toBeTruthy();
      expect(find('public-event-offer')?.textContent).toContain('Example Co code');
      expect(find('public-event-price')?.textContent?.trim()).toBe('From $10');
      expect(find('public-event-price')?.querySelector('s')).toBeNull();
    });

    it('opens the wallet pass drawer for the event', async () => {
      await setup({ signedIn: true, viewer: { ticket, offer: null } });
      find('public-event-ticket-wallet')!.querySelector('button')!.click();

      expect(openDrawer.mock.calls[0][1].data).toEqual({ slug: 'test-summit', eventId: '', eventName: 'Test Summit' });
    });

    it('shows the company code applied, with the code itself nowhere in the page', async () => {
      await setup({ signedIn: true, viewer: { ticket: null, offer } });

      expect(find('public-event-badge')?.textContent).toContain('Company code available');
      expect(find('public-event-offer')?.textContent).toContain('Example Co code · 100% off');
      expect(find('public-event-price')?.querySelector('s')?.textContent).toBe('From $10');
      expect(find('public-event-price')?.textContent).toContain('Free');
      expect(fixture.nativeElement.innerHTML).not.toContain('HELD');
    });

    it('takes the company code to the register page with a full page load', async () => {
      const assign = vi.fn();
      await setup({ signedIn: true, viewer: { ticket: null, offer } });
      vi.spyOn(fixture.componentInstance as unknown as { navigate(path: string): void }, 'navigate').mockImplementation(assign);
      find('public-event-register')!.querySelector('button')!.click();

      expect(assign).toHaveBeenCalledWith(offer.registerPath);
    });

    it("lets a share link's code win over the company code", async () => {
      await setup({ signedIn: true, code: 'SAVE1', viewer: { ticket: null, offer } });

      expect(registerHrefs()).toEqual(['/events/test-summit/register?code=SAVE1', '/events/test-summit/register?code=SAVE1']);
      expect(find('public-event-offer')).toBeNull();
      expect(find('public-event-badge')).toBeNull();
      expect(find('public-event-price')?.textContent?.trim()).toBe('From $10');
      expect(find('public-event-register-bar')?.textContent).not.toContain('Free');
    });

    it('holds Register while the signed-in reads are out', async () => {
      await setup({ signedIn: true, viewer: { ticket: null, offer: null, pending: true } });

      for (const testId of ['public-event-register', 'public-event-register-bar']) {
        expect(find(testId)?.querySelector('a')?.getAttribute('href'), testId).toBeNull();
      }
    });

    it('leaves the support launcher alone when there is no Register bar', async () => {
      await setup({ signedIn: true, impersonating: true });

      expect(TestBed.inject(OverlayStateService).stickyBarVisible()).toBe(false);
    });

    it('opens the pass drawer by event ID when that is what found the pass', async () => {
      await setup({ signedIn: true, viewer: { ticket: { ...ticket, passByEventId: true }, offer: null } });
      find('public-event-ticket-wallet')!.querySelector('button')!.click();

      expect(openDrawer.mock.calls[0][1].data).toEqual({ slug: null, eventId: 'test-summit', eventName: 'Test Summit' });
    });

    it('makes none of the reads on the server render', async () => {
      await setup({ signedIn: true, server: {}, viewer: { ticket, offer } });

      expect(load).not.toHaveBeenCalled();
    });

    it('is read-only while impersonating: no reads, no register, cancel or code', async () => {
      await setup({ signedIn: true, impersonating: true, viewer: { ticket, offer } });

      expect(load).not.toHaveBeenCalled();
      expect(find('public-event-ticket')).toBeNull();
      expect(find('public-event-offer')).toBeNull();
      expect(find('public-event-register')).toBeNull();
      expect(find('public-event-register-bar')).toBeNull();
      expect(registerHrefs()).toEqual([]);
    });
  });

  describe('link previews', () => {
    const canonicalUrl = `${environment.urls.home}/events/test-summit`;
    const meta = (selector: string) => document.head.querySelector(`meta[${selector}]`)?.getAttribute('content') ?? null;
    const canonical = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;
    const jsonLd = () => document.head.querySelector('script[type="application/ld+json"]')?.textContent ?? null;

    it('sets the title, description, canonical URL, Open Graph, Twitter tags and Event data', async () => {
      await setup({ code: 'SAVE1' });
      const summary = 'Tuesday, February 2, 2027 · Oslo, Norway';

      expect(meta('name="description"')).toBe(summary);
      expect(canonical()).toBe(canonicalUrl);
      expect(meta('property="og:title"')).toBe('Test Summit');
      expect(meta('property="og:description"')).toBe(summary);
      expect(meta('property="og:url"')).toBe(canonicalUrl);
      expect(meta('property="og:type"')).toBe('website');
      expect(meta('property="og:image"')).toBe('https://example.com/cover.png');
      expect(meta('name="twitter:card"')).toBe('summary_large_image');
      expect(meta('name="twitter:title"')).toBe('Test Summit');
      expect(meta('name="twitter:description"')).toBe(summary);
      expect(meta('name="twitter:image"')).toBe('https://example.com/cover.png');
      expect(JSON.parse(jsonLd()!).url).toBe(canonicalUrl);
      expect(document.head.innerHTML).not.toContain('SAVE1');
    });

    it('uses the LFX card for an event without a cover', async () => {
      await setup({ response: of({ slug: 'test-summit', name: 'Test Summit' }) });
      const card = `${environment.urls.home}/images/event-card-default.png`;

      expect(meta('property="og:image"')).toBe(card);
      expect(meta('name="twitter:image"')).toBe(card);
      expect(meta('name="twitter:card"')).toBe('summary_large_image');
    });

    it("previews with the website's social image before its banner", async () => {
      await setup({ response: of({ ...full, share_image_url: 'https://events.linuxfoundation.org/social.png' }) });

      expect(meta('property="og:image"')).toBe('https://events.linuxfoundation.org/social.png');
      expect(meta('name="twitter:image"')).toBe('https://events.linuxfoundation.org/social.png');
      expect(fixture.nativeElement.querySelector('[data-testid="public-event-cover"]')?.getAttribute('src')).toBe(full.cover_url);
    });

    it("names the event's website slug as canonical, and keeps the visited address for Register", async () => {
      await setup({ response: of({ ...full, preferred_slug: 'test-summit-europe' }) });
      const preferred = `${environment.urls.home}/events/test-summit-europe`;

      expect(canonical()).toBe(preferred);
      expect(meta('property="og:url"')).toBe(preferred);
      expect(JSON.parse(jsonLd()!).url).toBe(preferred);
      expect(registerHrefs()).toEqual(['/events/test-summit/register', '/events/test-summit/register']);
    });

    it('emits none of it for an event that is not served', async () => {
      await setup({ response: throwError(() => new HttpErrorResponse({ status: 404 })) });

      for (const selector of [
        'property="og:title"',
        'property="og:description"',
        'property="og:url"',
        'property="og:image"',
        'name="twitter:title"',
        'name="twitter:image"',
        'name="description"',
      ]) {
        expect(meta(selector), selector).toBeNull();
      }
      expect(canonical()).toBeNull();
      expect(jsonLd()).toBeNull();
    });

    it("takes the event's tags away when the visitor leaves the page", async () => {
      await setup();
      fixture.destroy();

      expect(meta('property="og:title"')).toBeNull();
      expect(canonical()).toBeNull();
      expect(jsonLd()).toBeNull();
    });
  });

  // Crawlers read the server's HTML, and the server's DOM lacks members the browser's has, so the page's own DOM calls run against it.
  describe('link previews in the server DOM', () => {
    const serverDocument = () => new DominoAdapter().createHtmlDocument();
    const written = 'link[rel="canonical"], script[type="application/ld+json"]';
    // A server render leaves its meta tags behind, and these land in the test's own document.
    afterEach(() => document.head.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"], meta[name="description"]').forEach((tag) => tag.remove()));

    it("writes an unmatched event's canonical link and event data, and keeps them when the render is torn down", async () => {
      const server = serverDocument();
      await setup({ server: {}, serverDocument: server });
      fixture.destroy();

      expect(server.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${environment.urls.home}/events/test-summit`);
      expect(JSON.parse(server.head.querySelector('script[type="application/ld+json"]')!.textContent!).name).toBe('Test Summit');
      expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe('Test Summit');
    });

    it("writes a matched event's website slug and social image into the server's head", async () => {
      const server = serverDocument();
      const social = 'https://events.linuxfoundation.org/social.png';
      await setup({ server: {}, serverDocument: server, response: of({ ...full, preferred_slug: 'test-summit-europe', share_image_url: social }) });

      expect(server.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${environment.urls.home}/events/test-summit-europe`);
      expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(social);
    });

    it('writes none for an event that is not served', async () => {
      const server = serverDocument();
      await setup({ server: {}, serverDocument: server, response: throwError(() => new HttpErrorResponse({ status: 404 })) });

      expect(server.head.querySelector(written)).toBeFalsy();
      expect(document.head.querySelector('meta[property="og:title"]')).toBeNull();
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    });
  });

  describe('share', () => {
    const canonicalUrl = `${environment.urls.home}/events/test-summit`;
    const share = () => find('public-event-share')!.querySelector('button')!.click();

    function phone(coarse: boolean, nativeShare?: ReturnType<typeof vi.fn>): void {
      vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
      Object.defineProperty(window.navigator, 'share', { configurable: true, value: nativeShare });
    }

    afterEach(() => {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(window.navigator, 'share');
    });

    it('copies the public URL, without the code, where there is no phone share sheet', async () => {
      const nativeShare = vi.fn();
      phone(false, nativeShare);
      await setup({ code: 'SAVE1' });
      share();

      expect(copyLink).toHaveBeenCalledWith(canonicalUrl);
      expect(nativeShare).not.toHaveBeenCalled();
    });

    it('opens the share sheet on a phone', async () => {
      const nativeShare = vi.fn(() => Promise.resolve());
      phone(true, nativeShare);
      await setup({ code: 'SAVE1' });
      share();

      expect(nativeShare).toHaveBeenCalledWith({ title: 'Test Summit', url: canonicalUrl });
      expect(copyLink).not.toHaveBeenCalled();
    });

    it('does nothing more when the visitor closes the share sheet', async () => {
      phone(
        true,
        vi.fn(() => Promise.reject(new DOMException('closed', 'AbortError')))
      );
      await setup();
      share();
      await fixture.whenStable();

      expect(copyLink).not.toHaveBeenCalled();
    });

    it('copies the link when the share sheet fails', async () => {
      phone(
        true,
        vi.fn(() => Promise.reject(new DOMException('no', 'NotAllowedError')))
      );
      await setup();
      share();
      await new Promise((resolve) => setTimeout(resolve));

      expect(copyLink).toHaveBeenCalledWith(canonicalUrl);
    });
  });
});
