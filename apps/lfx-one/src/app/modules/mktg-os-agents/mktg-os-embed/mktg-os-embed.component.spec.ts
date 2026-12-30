// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import {
  MKTG_OS_EMBED_DENIAL_SCREENS,
  MKTG_OS_EMBED_FRAME_SOURCE,
  MKTG_OS_EMBED_HOST_SOURCE,
  MKTG_OS_EMBED_LOAD_TIMEOUT_MS,
  MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS,
} from '@lfx-one/shared/constants';
import type { MktgOsEmbedAccessResponse, MktgOsEmbedTicketResponse } from '@lfx-one/shared/interfaces';
import { AppService } from '@services/app.service';
import { MktgOsEmbedAccessService } from '@services/mktg-os-embed-access.service';
import { MktgOsEmbedNavService } from '@services/mktg-os-embed-nav.service';
import { NavbarCollapseService } from '@services/navbar-collapse.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MktgOsEmbedComponent } from './mktg-os-embed.component';

const FRAME_ORIGIN = 'https://aaif.marketing.example.org';
const OTHER_ORIGIN = 'https://cncf.marketing.example.org';

const MEMBER: MktgOsEmbedAccessResponse = { member: true, reachable: true, org: 'aaif', origin: FRAME_ORIGIN };
const NOT_A_MEMBER: MktgOsEmbedAccessResponse = { member: false, reachable: true, org: 'aaif', origin: FRAME_ORIGIN };
const UNREACHABLE: MktgOsEmbedAccessResponse = { member: false, reachable: false, org: 'aaif', origin: FRAME_ORIGIN };

describe('MktgOsEmbedComponent', () => {
  const origin = signal(FRAME_ORIGIN);
  const answer = signal<MktgOsEmbedAccessResponse | null>(MEMBER);
  const activeContext = signal<{ slug: string; name: string } | null>({ slug: 'aaif-labs', name: 'AAIF Labs' });
  let ticket: ReturnType<typeof vi.fn<(slug: string) => Observable<MktgOsEmbedTicketResponse>>>;
  let refresh: ReturnType<typeof vi.fn<(slug: string, live?: boolean) => Observable<MktgOsEmbedAccessResponse | null>>>;
  const searchMembers = vi.fn();
  const memberSummary = vi.fn();
  let fixture: ComponentFixture<MktgOsEmbedComponent>;

  /** The element with `testId`, or null. */
  function find(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  }

  /** The frame reports that the instance refused the session, for `reason`, from `from`. */
  function frameRefused(source: Window, reason: unknown, from = FRAME_ORIGIN): void {
    window.dispatchEvent(new MessageEvent('message', { origin: from, source, data: { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'ticket-denied', reason } }));
    fixture.detectChanges();
  }

  /** LFX One answers `/ticket` with `status` and `code`. */
  function ticketRefused(status: number, code: string): void {
    ticket.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error: { error: 'refused', code } })));
  }

  /** The frame this page drew, with its `postMessage` watched. */
  function frame(): { frameWindow: Window; posted: ReturnType<typeof vi.spyOn> } {
    const element = fixture.nativeElement.querySelector('[data-testid="mktg-os-embed-frame"]') as HTMLIFrameElement;
    const frameWindow = element.contentWindow as Window;
    return { frameWindow, posted: vi.spyOn(frameWindow, 'postMessage').mockImplementation(() => undefined) };
  }

  /** The frame asks who is signed in, from `from`. */
  function askForTicket(source: Window, from = FRAME_ORIGIN): void {
    window.dispatchEvent(new MessageEvent('message', { origin: from, source, data: { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'ticket-request' } }));
  }

  /** The frame sends its first post-sign-in `nav` message (from the signed-in sidebar), proving the instance accepted the ticket. */
  function frameProvesSession(source: Window, from = FRAME_ORIGIN): void {
    window.dispatchEvent(new MessageEvent('message', { origin: from, source, data: { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'nav', items: [] } }));
    fixture.detectChanges();
  }

  /** The frame posts a `location` navigation message (sent on every route, signed in or not). */
  function frameNavigated(source: Window, path = '/embed-access', from = FRAME_ORIGIN): void {
    window.dispatchEvent(new MessageEvent('message', { origin: from, source, data: { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'location', path } }));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    searchMembers.mockReset();
    memberSummary.mockReset();
    origin.set(FRAME_ORIGIN);
    answer.set(MEMBER);
    activeContext.set({ slug: 'aaif-labs', name: 'AAIF Labs' });
    ticket = vi.fn(() => of({ ticket: 'header.payload.signature', expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN }));
    refresh = vi.fn(() => of(answer()));

    TestBed.configureTestingModule({
      imports: [MktgOsEmbedComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ProjectContextService, useValue: { activeContext } },
        {
          provide: MktgOsEmbedAccessService,
          useValue: {
            searchMembers,
            memberSummary,
            originFor: () => origin(),
            answerFor: () => answer(),
            decisionFor: () => answer(),
            ticket: (slug: string) => ticket(slug),
            refresh: (slug: string, live?: boolean) => (live === undefined ? refresh(slug) : refresh(slug, live)),
          },
        },
        { provide: MktgOsEmbedNavService, useValue: { report: vi.fn() } },
        { provide: AppService, useValue: { claimFooter: () => () => undefined } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: NavbarCollapseService, useValue: { railAtAnyWidth: signal(false) } },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/project/mktg-os-agents?project=aaif-labs');
    vi.useFakeTimers();
    fixture = TestBed.createComponent(MktgOsEmbedComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['tlf', 9301],
    ['agentic-ai-foundation', 9302],
    ['pytorch', 9303],
  ] as const)('binds summary delivery to the signed-in %s frame, subject, reply port and current project', (project, port) => {
    const workspace = 'http://localhost:' + port;
    origin.set(workspace);
    activeContext.set({ slug: project, name: project });
    answer.set({ member: true, reachable: true, origin: workspace, org: project });
    const claims = { ver: 2, use: 'sign-in', iss: 'lfx-one', aud: workspace, project, org: project, sub: 'test-user' };
    ticket.mockReturnValue(of({ ticket: 'header.' + btoa(JSON.stringify(claims)) + '.sig', expiresAt: '2030-01-01T00:00:00.000Z', audience: workspace }));
    fixture.detectChanges();
    const { frameWindow, posted } = frame();
    const reply = { postMessage: vi.fn(), close: vi.fn() };
    const message = { type: 'lfx-member-summary', project, username: 'test-user', days: 30, challenge: '3dd61ace-9381-49ee-a77c-a85956391c77' };
    const ask = (params: object = {}, from = workspace, ports = [reply as unknown as MessagePort]) =>
      window.dispatchEvent(
        new MessageEvent('message', { origin: from, source: frameWindow, ports, data: { source: MKTG_OS_EMBED_FRAME_SOURCE, ...message, ...params } })
      );
    ask();
    askForTicket(frameWindow, workspace);
    frameProvesSession(frameWindow, workspace);
    ask({ username: 'different' });
    ask({ project: 'other' });
    ask({ searchName: 'x' });
    ask({}, workspace, []);
    ask({}, FRAME_ORIGIN);
    expect(memberSummary).not.toHaveBeenCalled();
    const result = { ok: true, ticket: 'signed.summary.proof' };
    memberSummary.mockReturnValueOnce(of(result));
    ask();
    expect(memberSummary).toHaveBeenCalledWith(message, workspace);
    expect(reply.postMessage).toHaveBeenLastCalledWith(result);
    expect(posted).toHaveBeenCalledTimes(1);
    const pending = new Subject();
    memberSummary.mockReturnValueOnce(pending);
    ask();
    activeContext.set({ slug: 'other', name: 'Other' });
    pending.next(result);
    pending.complete();
    expect(reply.postMessage).toHaveBeenLastCalledWith({ ok: false });
    expect(searchMembers).not.toHaveBeenCalled();
  });

  it('answers a member search only on the requesting port, after sign-in and while the same project remains selected', () => {
    const lf = 'http://localhost:9301';
    origin.set(lf);
    activeContext.set({ slug: 'tlf', name: 'LF' });
    answer.set({ member: true, reachable: true, origin: lf, org: 'tlf' });
    ticket.mockReturnValue(of({ ticket: 'header.payload.signature', expiresAt: '2030-01-01T00:00:00.000Z', audience: lf }));
    fixture.detectChanges();
    const { frameWindow, posted } = frame();
    const reply = { postMessage: vi.fn(), close: vi.fn() };
    const data = { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'lfx-member-search', project: 'tlf', username: 'test-user', searchName: 'Acme' };
    const ask = (from = lf) =>
      window.dispatchEvent(new MessageEvent('message', { origin: from, source: frameWindow, data, ports: [reply as unknown as MessagePort] }));
    ask();
    expect(searchMembers).not.toHaveBeenCalled();
    askForTicket(frameWindow, lf);
    frameProvesSession(frameWindow, lf);
    ask('https://invalid.example.org');
    expect(searchMembers).not.toHaveBeenCalled();
    const result = { ok: true, companies: [{ name: 'Acme' }], hasMore: false };
    searchMembers.mockReturnValueOnce(of(result));
    ask();
    expect(searchMembers).toHaveBeenCalledWith(expect.objectContaining({ project: data.project, searchName: data.searchName }), lf);
    expect(reply.postMessage).toHaveBeenLastCalledWith(result);
    expect(posted).toHaveBeenCalledTimes(1);
    const pending = new Subject();
    searchMembers.mockReturnValueOnce(pending);
    ask();
    activeContext.set({ slug: 'other', name: 'Other' });
    pending.next(result);
    pending.complete();
    expect(reply.postMessage).toHaveBeenLastCalledWith({ ok: false });
    expect(reply.close).toHaveBeenCalledTimes(3);
  });

  it('delivers in-flight summary and search replies across a same-subject ticket renewal, but drops them if the subject changes', () => {
    const lf = 'http://localhost:9301';
    origin.set(lf);
    activeContext.set({ slug: 'tlf', name: 'LF' });
    answer.set({ member: true, reachable: true, origin: lf, org: 'tlf' });
    const makeTicket = (sub: string) =>
      of({
        ticket: 'header.' + btoa(JSON.stringify({ ver: 2, use: 'sign-in', iss: 'lfx-one', aud: lf, project: 'tlf', org: 'tlf', sub })) + '.sig',
        expiresAt: '2030-01-01T00:00:00.000Z',
        audience: lf,
      });
    ticket.mockImplementation(() => makeTicket('test-user'));
    fixture.detectChanges();
    const { frameWindow } = frame();
    askForTicket(frameWindow, lf);
    frameProvesSession(frameWindow, lf);

    const summaryReply = { postMessage: vi.fn(), close: vi.fn() };
    const summaryResult = { ok: true, ticket: 'signed.summary.proof' };
    const pendingSummary = new Subject();
    memberSummary.mockReturnValueOnce(pendingSummary);
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: lf,
        source: frameWindow,
        ports: [summaryReply as unknown as MessagePort],
        data: {
          source: MKTG_OS_EMBED_FRAME_SOURCE,
          type: 'lfx-member-summary',
          project: 'tlf',
          username: 'test-user',
          days: 30,
          challenge: '3dd61ace-9381-49ee-a77c-a85956391c77',
        },
      })
    );

    const searchReply = { postMessage: vi.fn(), close: vi.fn() };
    const searchResult = { ok: true, companies: [{ name: 'Acme' }], hasMore: false };
    const pendingSearch = new Subject();
    searchMembers.mockReturnValueOnce(pendingSearch);
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: lf,
        source: frameWindow,
        ports: [searchReply as unknown as MessagePort],
        data: {
          source: MKTG_OS_EMBED_FRAME_SOURCE,
          type: 'lfx-member-search',
          project: 'tlf',
          username: 'test-user',
          searchName: 'Acme',
        },
      })
    );

    // Same-subject ticket renewal lands while both requests are in flight.
    vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);
    askForTicket(frameWindow, lf);

    pendingSummary.next(summaryResult);
    pendingSummary.complete();
    pendingSearch.next(searchResult);
    pendingSearch.complete();

    expect(summaryReply.postMessage).toHaveBeenCalledWith(summaryResult);
    expect(searchReply.postMessage).toHaveBeenCalledWith(searchResult);

    // Different-subject renewal lands while a new summary request is in flight: must fail closed.
    const changedReply = { postMessage: vi.fn(), close: vi.fn() };
    const pendingChanged = new Subject();
    memberSummary.mockReturnValueOnce(pendingChanged);
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: lf,
        source: frameWindow,
        ports: [changedReply as unknown as MessagePort],
        data: {
          source: MKTG_OS_EMBED_FRAME_SOURCE,
          type: 'lfx-member-summary',
          project: 'tlf',
          username: 'test-user',
          days: 30,
          challenge: '3dd61ace-9381-49ee-a77c-a85956391c77',
        },
      })
    );

    ticket.mockImplementation(() => makeTicket('other-user'));
    vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);
    askForTicket(frameWindow, lf);

    pendingChanged.next(summaryResult);
    pendingChanged.complete();
    expect(changedReply.postMessage).toHaveBeenCalledWith({ ok: false });
  });

  it('grants the embedded iframe only the browser permissions the instance app uses, blocks top navigation via sandbox, and sends strict-origin referrer (M3)', () => {
    const element = find('mktg-os-embed-frame') as HTMLIFrameElement | null;
    expect(element?.getAttribute('allow')).toBe('clipboard-write; microphone');
    expect(element?.getAttribute('referrerpolicy')).toBe('strict-origin');
    const sandbox = element?.getAttribute('sandbox') ?? '';
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).toContain('allow-same-origin');
    expect(sandbox).not.toContain('allow-top-navigation');
  });

  it("posts the ticket to the frame's origin, and only there, when the server signed it for that origin", () => {
    const { frameWindow: source, posted } = frame();
    askForTicket(source);

    expect(ticket).toHaveBeenCalledWith('aaif-labs');
    expect(posted).toHaveBeenCalledTimes(1);
    expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket', ticket: 'header.payload.signature' }, FRAME_ORIGIN);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('never posts a ticket signed for another origin: the frame is refused and the page asks again which instance serves the project', () => {
    ticket.mockReturnValue(of({ ticket: 'header.payload.signature', expiresAt: '2030-01-01T00:00:00.000Z', audience: OTHER_ORIGIN }));
    const { frameWindow: source, posted } = frame();
    askForTicket(source);

    expect(posted).toHaveBeenCalledTimes(1);
    expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied' }, FRAME_ORIGIN);
    expect(posted).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'ticket' }), expect.anything());
    expect(refresh).toHaveBeenCalledWith('aaif-labs');
  });

  it('refuses the frame when the server signs no ticket, and asks /access why', () => {
    ticket.mockReturnValue(throwError(() => new Error('403')));
    const { frameWindow: source, posted } = frame();
    askForTicket(source);

    expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied' }, FRAME_ORIGIN);
    expect(refresh).toHaveBeenCalledWith('aaif-labs');
  });

  describe('when the person is not let in', () => {
    it.each([
      ['not-a-member', 'not-a-member'],
      ['removed', 'removed'],
      ['no-role', 'no-role'],
      ['identity-conflict', 'identity-conflict'],
      ['unavailable', 'unavailable'],
      ['ticket-refused', 'sign-in-failed'],
      ['ticket-version', 'sign-in-failed'],
      ['origin-refused', 'sign-in-failed'],
      ['no-username', 'sign-in-failed'],
      ['an unknown reason', 'sign-in-failed'],
    ] as const)(
      'draws the %s screen in place of the frame after a posted ticket with no frame session message, and asks /access again live',
      (reason, screen) => {
        const { frameWindow: source, posted } = frame();
        askForTicket(source);
        expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket', ticket: 'header.payload.signature' }, FRAME_ORIGIN);
        frameRefused(source, reason);

        expect(find('mktg-os-embed-frame')).toBeNull();
        const drawn = find('mktg-os-embed-denied') as HTMLElement;
        expect(drawn.getAttribute('role')).toBe('status');
        expect(drawn.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS[screen].title);
        expect(drawn.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS[screen].message);
        expect(refresh).toHaveBeenCalledWith('aaif-labs', true);
        expect(find('mktg-os-embed-denied-retry') !== null).toBe(MKTG_OS_EMBED_DENIAL_SCREENS[screen].action === 'retry');
      }
    );

    it('does not treat a nav or location message sent before any ticket is posted as signed in', () => {
      const { frameWindow: source } = frame();
      frameProvesSession(source);
      frameNavigated(source, '/');
      askForTicket(source);
      frameRefused(source, 'ticket-refused');

      expect(find('mktg-os-embed-frame')).toBeNull();
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS['sign-in-failed'].title);
      expect(refresh).toHaveBeenCalledWith('aaif-labs', true);
    });

    it('never treats a location message after a posted ticket as signed in: location then ticket-refused still shows the refusal screen (M-2)', () => {
      const { frameWindow: source, posted } = frame();
      askForTicket(source);
      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket', ticket: 'header.payload.signature' }, FRAME_ORIGIN);

      frameNavigated(source, '/embed-access');
      frameRefused(source, 'ticket-refused');

      expect(find('mktg-os-embed-frame')).toBeNull();
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS['sign-in-failed'].title);
      expect(refresh).toHaveBeenCalledWith('aaif-labs', true);
    });

    it('resets ticketPosted in showDenial so a late nav message before frame teardown cannot mark the frame signed in (A2)', () => {
      const { frameWindow: source, posted } = frame();
      askForTicket(source);
      posted.mockClear();
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);

      // Dispatch ticket-denied without running detectChanges yet (before the iframe DOM element is
      // torn down), then a late `nav` arrives from the same frame window.
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: FRAME_ORIGIN,
          source,
          data: { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'ticket-denied', reason: 'ticket-refused' },
        })
      );
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: FRAME_ORIGIN,
          source,
          data: { source: MKTG_OS_EMBED_FRAME_SOURCE, type: 'nav', items: [] },
        })
      );

      // If showDenial failed to reset ticketPosted, the late `nav` would have marked the frame
      // signed in, turning a subsequent 429 ticket failure into a renewal keep-alive (`reason: 'unavailable'`).
      refresh.mockClear();
      ticketRefused(429, 'RATE_LIMITED');
      askForTicket(source);

      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied' }, FRAME_ORIGIN);
      expect(posted).not.toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied', reason: 'unavailable' }, FRAME_ORIGIN);
      expect(refresh).toHaveBeenCalledWith('aaif-labs');
    });

    it("ignores a refusal from any origin but the frame's instance", () => {
      const { frameWindow: source } = frame();
      frameRefused(source, 'not-a-member', OTHER_ORIGIN);

      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(find('mktg-os-embed-frame')).not.toBeNull();
      expect(refresh).not.toHaveBeenCalled();
    });

    it.each([
      ['not a member', () => ticketRefused(403, 'MKTG_OS_EMBED_ACCESS_REQUIRED'), NOT_A_MEMBER, 'not-a-member'],
      ['impersonating', () => ticketRefused(403, 'MKTG_OS_EMBED_IMPERSONATION_BLOCKED'), NOT_A_MEMBER, 'impersonating'],
      ['the instance unreachable', () => ticketRefused(403, 'MKTG_OS_EMBED_ACCESS_REQUIRED'), UNREACHABLE, 'unavailable'],
      ['rate limited', () => ticketRefused(429, 'RATE_LIMITED'), MEMBER, 'unavailable'],
      ['a member LFX One could not sign for', () => ticketRefused(403, 'MKTG_OS_EMBED_ACCESS_REQUIRED'), MEMBER, 'sign-in-failed'],
    ] as const)('draws the right screen when LFX One refuses the ticket: %s', (_what, arrange, after, screen) => {
      arrange();
      const { frameWindow: source } = frame();
      answer.set(after);
      askForTicket(source);
      fixture.detectChanges();

      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS[screen].title);
    });

    it('draws nothing when the answer after a refused ticket names another instance: the page moves there by itself', () => {
      ticketRefused(403, 'MKTG_OS_EMBED_ACCESS_REQUIRED');
      const { frameWindow: source } = frame();
      refresh.mockReturnValue(of({ ...MEMBER, origin: OTHER_ORIGIN }));
      askForTicket(source);
      fixture.detectChanges();

      expect(find('mktg-os-embed-denied')).toBeNull();
    });

    it('says Marketing OS is temporarily unavailable, without a frame, when /access could not reach the instance', () => {
      answer.set(UNREACHABLE);
      fixture.detectChanges();

      expect(find('mktg-os-embed-frame')).toBeNull();
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS.unavailable.title);
      expect(find('mktg-os-embed-denied-retry')).not.toBeNull();
    });

    it('tries again from a retry screen: asks /access, then draws the frame anew', () => {
      const { frameWindow: source } = frame();
      askForTicket(source);
      frameRefused(source, 'unavailable');
      refresh.mockClear();

      (find('mktg-os-embed-denied-retry')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(refresh).toHaveBeenCalledWith('aaif-labs');
      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(find('mktg-os-embed-frame')).not.toBeNull();
    });

    it('drops the refusal when another project is selected', () => {
      const { frameWindow: source } = frame();
      askForTicket(source);
      frameRefused(source, 'not-a-member');
      expect(find('mktg-os-embed-denied')).not.toBeNull();

      activeContext.set({ slug: 'aaif-agents', name: 'AAIF Agents' });
      fixture.detectChanges();
      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(find('mktg-os-embed-frame')).not.toBeNull();
    });
    it('ignores a refusal from another window on the same origin', () => {
      frame();
      frameRefused(window, 'not-a-member', FRAME_ORIGIN);

      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(find('mktg-os-embed-frame')).not.toBeNull();
      expect(refresh).not.toHaveBeenCalled();
    });

    it('ignores a ticket request from another window on the same origin', () => {
      const { posted } = frame();
      askForTicket(window, FRAME_ORIGIN);

      expect(ticket).not.toHaveBeenCalled();
      expect(posted).not.toHaveBeenCalled();
    });
  });

  describe('during session renewal after the frame has signed in', () => {
    /** Complete one initial sign-in (posted ticket followed by a `nav` message) so the host knows this frame holds a live session. */
    function signInFrame(): { frameWindow: Window; posted: ReturnType<typeof vi.spyOn> } {
      const handle = frame();
      askForTicket(handle.frameWindow);
      fixture.detectChanges();
      expect(handle.posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket', ticket: 'header.payload.signature' }, FRAME_ORIGIN);
      frameProvesSession(handle.frameWindow);
      handle.posted.mockClear();
      refresh.mockClear();
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);
      return handle;
    }

    it.each([
      ['rate limited (429)', () => ticketRefused(429, 'RATE_LIMITED')],
      ['network error (status 0)', () => ticket.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })))],
      ['server error (503)', () => ticketRefused(503, 'INTERNAL_ERROR')],
    ])('leaves the iframe in place and posts ticket-denied unavailable on a transient %s renewal failure', (_what, arrange) => {
      const { frameWindow: source, posted } = signInFrame();
      arrange();

      askForTicket(source);
      fixture.detectChanges();

      expect(find('mktg-os-embed-frame')).not.toBeNull();
      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied', reason: 'unavailable' }, FRAME_ORIGIN);
    });

    it.each([
      ['instance unreachable', UNREACHABLE],
      ['still a member (signing blip)', MEMBER],
      ['no /access answer', null],
    ] as const)('leaves the iframe in place and posts ticket-denied unavailable on a 403 renewal when /access says %s', (_what, accessAfter) => {
      const { frameWindow: source, posted } = signInFrame();
      ticketRefused(403, 'MKTG_OS_EMBED_ACCESS_REQUIRED');
      refresh.mockImplementation(() => {
        answer.set(accessAfter);
        return of(accessAfter);
      });

      askForTicket(source);
      fixture.detectChanges();

      expect(find('mktg-os-embed-frame')).not.toBeNull();
      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied', reason: 'unavailable' }, FRAME_ORIGIN);
    });

    it('replaces the signed-in frame with a screen when /access confirms the person is no longer a member', () => {
      const { frameWindow: source, posted } = signInFrame();
      ticketRefused(403, 'MKTG_OS_EMBED_ACCESS_REQUIRED');
      refresh.mockReturnValue(of(NOT_A_MEMBER));

      askForTicket(source);
      fixture.detectChanges();

      expect(find('mktg-os-embed-frame')).toBeNull();
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS['not-a-member'].title);
      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied' }, FRAME_ORIGIN);
    });

    it('replaces the signed-in frame with a screen when impersonation blocks renewal', () => {
      const { frameWindow: source, posted } = signInFrame();
      ticketRefused(403, 'MKTG_OS_EMBED_IMPERSONATION_BLOCKED');

      askForTicket(source);
      fixture.detectChanges();

      expect(find('mktg-os-embed-frame')).toBeNull();
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS.impersonating.title);
      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'ticket-denied' }, FRAME_ORIGIN);
    });

    it.each([
      ['not-a-member', 'not-a-member'],
      ['removed', 'removed'],
      ['no-role', 'no-role'],
      ['identity-conflict', 'identity-conflict'],
      ['ticket-version', 'sign-in-failed'],
    ] as const)('replaces the signed-in frame when the frame reports a final %s refusal', (reason, screen) => {
      const { frameWindow: source } = signInFrame();
      frameRefused(source, reason);

      expect(find('mktg-os-embed-frame')).toBeNull();
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS[screen].title);
      expect(refresh).toHaveBeenCalledWith('aaif-labs', true);
    });

    it.each(['unavailable', 'ticket-refused', 'origin-refused', 'no-username', null] as const)(
      'leaves the signed-in frame in place when the frame reports a non-final %s refusal',
      (reason) => {
        const { frameWindow: source } = signInFrame();
        frameRefused(source, reason);

        expect(find('mktg-os-embed-frame')).not.toBeNull();
        expect(find('mktg-os-embed-denied')).toBeNull();
        expect(refresh).not.toHaveBeenCalled();
      }
    );

    it('keeps the frame on a transient failure only after a nav message following a posted ticket (M-2)', () => {
      const { frameWindow: source } = signInFrame();
      frameRefused(source, 'unavailable');

      expect(find('mktg-os-embed-frame')).not.toBeNull();
      expect(find('mktg-os-embed-denied')).toBeNull();
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  it('ignores a ticket request from any origin but the frame instance', () => {
    const { frameWindow: source, posted } = frame();
    askForTicket(source, OTHER_ORIGIN);

    expect(ticket).not.toHaveBeenCalled();
    expect(posted).not.toHaveBeenCalled();
  });

  describe('browser-side ticket-request throttling (M-A, L-a, L-b, L-c)', () => {
    it('keeps only one /ticket call in flight at a time, even past the interval', () => {
      const pending = new Subject<MktgOsEmbedTicketResponse>();
      ticket.mockReturnValue(pending.asObservable());
      const { frameWindow: source, posted } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      askForTicket(source);
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS * 3);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      pending.next({ ticket: 'header.payload.signature', expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN });
      pending.complete();
      expect(posted).toHaveBeenCalledTimes(1);

      // Once finished and past the minimum interval since the previous start, the next request is allowed.
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(2);
    });

    it('holds a request arriving inside the 3-second interval in one pending slot and serves it when the interval ends (M-A)', () => {
      const { frameWindow: source, posted } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(posted).toHaveBeenCalledTimes(1);

      // Second request at 250 ms (the instance app's first transient retry) is queued, not dropped.
      vi.advanceTimersByTime(250);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // A third request inside the same interval coalesces into the single pending slot (one timer).
      vi.advanceTimersByTime(500);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(1);

      // Just before 3,000 ms, still waiting.
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS - 751);
      expect(ticket).toHaveBeenCalledTimes(1);

      // At 3,000 ms, exactly one pending call runs and posts a fresh ticket (no second pending call).
      vi.advanceTimersByTime(1);
      expect(ticket).toHaveBeenCalledTimes(2);
      expect(posted).toHaveBeenCalledTimes(2);

      // Advancing further fires nothing else.
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS * 2);
      expect(ticket).toHaveBeenCalledTimes(2);
    });

    it('serves the frame its second ticket within ~3 s when the instance answers 503 once, then 200 (M-A)', async () => {
      let issued = 0;
      ticket.mockImplementation(() => {
        issued += 1;
        return of({ ticket: `ticket-${issued}`, expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN });
      });
      const { frameWindow: source, posted } = frame();

      // Mirrors the instance app's embed-session.ts (`TRANSIENT_RETRY_DELAYS_MS = [250, 750]`) and
      // embed-messages.ts (`TICKET_WAIT_MS = 10_000`).
      const TICKET_WAIT_MS = 10_000;
      const TRANSIENT_RETRY_DELAYS_MS = [250, 750];
      const receivedAt: { ticket: string; atMs: number }[] = [];
      let deliveredCount = 0;
      const requestTicketFromHost = (): Promise<{ ticket: string } | 'unanswered'> =>
        new Promise((resolve) => {
          let settled = false;
          const finish = (result: { ticket: string } | 'unanswered'): void => {
            if (settled) {
              return;
            }
            settled = true;
            clearTimeout(timer);
            resolve(result);
          };
          const timer = setTimeout(() => finish('unanswered'), TICKET_WAIT_MS);
          posted.mockImplementation((message: unknown) => {
            deliveredCount += 1;
            const payload = message as { type?: string; ticket?: string };
            if (payload.type === 'ticket' && payload.ticket) {
              receivedAt.push({ ticket: payload.ticket, atMs: performance.now() });
              finish({ ticket: payload.ticket });
            }
          });
          askForTicket(source);
        });

      const startAt = performance.now();
      let exchangeCalls = 0;
      const runExchange = async (): Promise<'signed-in' | 'failed'> => {
        for (let attempt = 0; attempt <= TRANSIENT_RETRY_DELAYS_MS.length; attempt += 1) {
          const answerTicket = await requestTicketFromHost();
          if (answerTicket === 'unanswered') {
            return 'failed';
          }
          exchangeCalls += 1;
          // Instance answers 503 on first attempt, 200 on second.
          if (exchangeCalls === 1) {
            await new Promise<void>((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAYS_MS[attempt]));
            continue;
          }
          return 'signed-in';
        }
        return 'failed';
      };

      const exchangePromise = runExchange();
      await vi.advanceTimersByTimeAsync(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);
      const outcome = await exchangePromise;

      expect(outcome).toBe('signed-in');
      expect(deliveredCount).toBe(2);
      expect(receivedAt).toHaveLength(2);
      expect(receivedAt[0].ticket).toBe('ticket-1');
      expect(receivedAt[1].ticket).toBe('ticket-2');
      const deltaMs = receivedAt[1].atMs - receivedAt[0].atMs;
      expect(deltaMs).toBe(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);
      expect(receivedAt[1].atMs - startAt).toBeLessThan(TICKET_WAIT_MS);
    });

    it('cannot be blocked when the wall clock or monotonic clock jumps backwards (L-b)', () => {
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // Setting the wall clock (Date.now) back by an hour does not block the throttle.
      vi.setSystemTime(Date.now() - 3_600_000);
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(2);

      // Even if performance.now() itself steps backwards (negative difference), treat it as elapsed.
      const currentPerf = performance.now();
      const perfSpy = vi.spyOn(performance, 'now').mockReturnValue(currentPerf - 1_000);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(3);
      perfSpy.mockRestore();
    });

    it('resets the throttle and clears any pending slot when the selected project changes', () => {
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // Queue a pending retry inside the interval for the first project.
      vi.advanceTimersByTime(250);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      activeContext.set({ slug: 'aaif-agents', name: 'AAIF Agents' });
      fixture.detectChanges();

      const nextFrame = frame();
      askForTicket(nextFrame.frameWindow);
      expect(ticket).toHaveBeenCalledTimes(2);
      expect(ticket).toHaveBeenLastCalledWith('aaif-agents');

      // Advancing past the old project's interval does not fire a stale call.
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS * 2);
      expect(ticket).toHaveBeenCalledTimes(2);
    });

    it('resets the throttle and clears any pending slot when Try again is clicked (L-c / H1)', () => {
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // Queue a pending request, then show the retry denial screen and click Try again.
      vi.advanceTimersByTime(250);
      askForTicket(source);
      frameRefused(source, 'unavailable');
      (find('mktg-os-embed-denied-retry')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      // The fresh frame gets a ticket immediately without waiting for the old 3-second interval.
      const nextFrame = frame();
      askForTicket(nextFrame.frameWindow);
      expect(ticket).toHaveBeenCalledTimes(2);
    });

    it('resets the throttle when only the instance origin changes for the same project (L-c / H2)', () => {
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // Queue a pending request on the first origin, then switch only the instance origin.
      vi.advanceTimersByTime(250);
      askForTicket(source);
      origin.set(OTHER_ORIGIN);
      answer.set({ ...MEMBER, origin: OTHER_ORIGIN });
      ticket.mockReturnValue(of({ ticket: 'header.payload.signature', expiresAt: '2030-01-01T00:00:00.000Z', audience: OTHER_ORIGIN }));
      fixture.detectChanges();

      // The frame at the new origin gets a ticket immediately without waiting out the old interval.
      const nextFrame = frame();
      askForTicket(nextFrame.frameWindow, OTHER_ORIGIN);
      expect(ticket).toHaveBeenCalledTimes(2);

      // No stale timer from the old origin fires later.
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS * 2);
      expect(ticket).toHaveBeenCalledTimes(2);
    });

    it('cancels the in-flight /ticket call when the throttle resets (L-c / H6)', () => {
      const pending = new Subject<MktgOsEmbedTicketResponse>();
      ticket.mockReturnValue(pending.asObservable());
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(pending.observed).toBe(true);

      activeContext.set({ slug: 'aaif-agents', name: 'AAIF Agents' });
      fixture.detectChanges();

      expect(pending.observed).toBe(false);
    });

    it('cancels the in-flight /ticket call and leaves no pending timer after destroy (M-A, L-c / H7)', () => {
      const pending = new Subject<MktgOsEmbedTicketResponse>();
      ticket.mockReturnValueOnce(pending.asObservable());
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(pending.observed).toBe(true);

      fixture.destroy();
      expect(pending.observed).toBe(false);
    });

    it('holds a ticket-request arriving while a call is in flight in the single pending slot and serves it after both flight and 3-second interval finish (M9)', () => {
      const first = new Subject<MktgOsEmbedTicketResponse>();
      const second = new Subject<MktgOsEmbedTicketResponse>();
      ticket.mockReturnValueOnce(first.asObservable()).mockReturnValueOnce(second.asObservable());
      const { frameWindow: source, posted } = frame();

      // Call 1 starts at t = 0 and stays in flight.
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // Requests arriving while Call 1 is in flight coalesce into the single pending slot (one timer, still one call at a time).
      vi.advanceTimersByTime(250);
      askForTicket(source);
      vi.advanceTimersByTime(500);
      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(1);

      // Call 1 finishes at t = 1,000 ms (before the 3 s interval ends): Call 2 waits for the interval.
      vi.advanceTimersByTime(250);
      first.next({ ticket: 'ticket-1', expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN });
      first.complete();
      expect(posted).toHaveBeenCalledTimes(1);
      expect(ticket).toHaveBeenCalledTimes(1);

      // At t = 3,000 ms, the queued request starts Call 2.
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS - 1_000);
      expect(ticket).toHaveBeenCalledTimes(2);
      second.next({ ticket: 'ticket-2', expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN });
      second.complete();
      expect(posted).toHaveBeenCalledTimes(2);
    });

    it('waits until a slow in-flight call finishes before serving a queued request even after the 3-second interval has passed (M9)', () => {
      const first = new Subject<MktgOsEmbedTicketResponse>();
      ticket
        .mockReturnValueOnce(first.asObservable())
        .mockReturnValueOnce(of({ ticket: 'ticket-2', expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN }));
      const { frameWindow: source, posted } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      // Request arrives while Call 1 is still in flight; then the 3 s interval passes while Call 1 is still in flight.
      vi.advanceTimersByTime(250);
      askForTicket(source);
      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS + 500);
      // Still only one call in flight at a time.
      expect(ticket).toHaveBeenCalledTimes(1);

      // As soon as Call 1 finishes, the pending request runs immediately.
      first.next({ ticket: 'ticket-1', expiresAt: '2030-01-01T00:00:00.000Z', audience: FRAME_ORIGIN });
      first.complete();
      expect(ticket).toHaveBeenCalledTimes(2);
      expect(posted).toHaveBeenCalledTimes(2);
    });

    it('clears a queued pending ticket-request timer on destroy so nothing fires after leaving the page (M-A)', () => {
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(250);
      askForTicket(source);
      vi.advanceTimersByTime(250);
      askForTicket(source);
      expect(vi.getTimerCount()).toBe(1);

      fixture.destroy();
      expect(vi.getTimerCount()).toBe(0);

      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS * 2);
      expect(ticket).toHaveBeenCalledTimes(1);
    });

    it('clears a queued pending ticket-request when a denial screen is shown so no second /ticket call fires later', () => {
      const { frameWindow: source } = frame();

      askForTicket(source);
      expect(ticket).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(250);
      askForTicket(source);
      expect(vi.getTimerCount()).toBe(1);

      frameRefused(source, 'not-a-member');
      expect(find('mktg-os-embed-denied')?.textContent).toContain(MKTG_OS_EMBED_DENIAL_SCREENS['not-a-member'].title);
      expect(vi.getTimerCount()).toBe(0);

      vi.advanceTimersByTime(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS * 2);
      expect(ticket).toHaveBeenCalledTimes(1);
    });
  });

  describe('when the frame does not answer', () => {
    const BASE = '/project/mktg-os-agents';
    const element = (): HTMLIFrameElement => find('mktg-os-embed-frame') as HTMLIFrameElement;

    /** LFX One is navigated to `path` under the Marketing OS route (a sidebar click). */
    async function navigate(path: string): Promise<void> {
      await TestBed.inject(Router).navigateByUrl(`${BASE}${path}?project=aaif-labs`);
      fixture.detectChanges();
    }

    function elapse(ms: number): void {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    }

    it('loads a new frame at the clicked address while the app has not reported one', async () => {
      const first = element();

      await navigate('/files');

      expect(element()).not.toBe(first);
      expect(new URL(element().src).pathname).toBe('/files');
    });

    it('loads a new frame when the current address is clicked again', async () => {
      const first = element();

      await navigate('');

      expect(element()).not.toBe(first);
      expect(new URL(element().src).pathname).toBe('/');
    });

    it('serves a reloaded frame its ticket at once: a reload is a fresh sign-in, not a throttled repeat', async () => {
      askForTicket(frame().frameWindow);
      expect(ticket).toHaveBeenCalledTimes(1);

      await navigate('/files');
      askForTicket(frame().frameWindow);

      expect(ticket).toHaveBeenCalledTimes(2);
    });

    it('moves a connected app by message and keeps its frame', async () => {
      const first = element();
      const { frameWindow: source, posted } = frame();
      frameNavigated(source, '/');

      await navigate('/files');

      expect(posted).toHaveBeenCalledWith({ source: MKTG_OS_EMBED_HOST_SOURCE, type: 'navigate', path: '/files' }, FRAME_ORIGIN);
      expect(element()).toBe(first);
    });

    it('offers a reload only once the load time passes with no message', () => {
      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS - 1);
      expect(find('mktg-os-embed-timeout')).toBeNull();

      elapse(1);
      expect(find('mktg-os-embed-timeout')).not.toBeNull();
      expect(element()).not.toBeNull();
    });

    it('clears the reload offer when a late message arrives, and never offers one to an app that answered in time', () => {
      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS);
      frameNavigated(frame().frameWindow, '/');
      expect(find('mktg-os-embed-timeout')).toBeNull();

      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS);
      expect(find('mktg-os-embed-timeout')).toBeNull();
    });

    it('loads a new frame on Reload and times that load afresh', () => {
      const first = element();
      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS);

      (find('mktg-os-embed-reload')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(element()).not.toBe(first);
      expect(find('mktg-os-embed-timeout')).toBeNull();

      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS);
      expect(find('mktg-os-embed-timeout')).not.toBeNull();
    });

    it('times the frame afresh when it is drawn again after a refusal', () => {
      const { frameWindow: source } = frame();
      askForTicket(source);
      frameRefused(source, 'unavailable');
      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS);
      expect(find('mktg-os-embed-timeout')).toBeNull();

      (find('mktg-os-embed-denied-retry')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(element()).not.toBeNull();
      expect(find('mktg-os-embed-timeout')).toBeNull();

      elapse(MKTG_OS_EMBED_LOAD_TIMEOUT_MS);
      expect(find('mktg-os-embed-timeout')).not.toBeNull();
    });

    it('reloads at the current host URL on retry after navigating during a denial', async () => {
      const { frameWindow: source } = frame();
      frameNavigated(source, '/files');
      askForTicket(source);
      frameRefused(source, 'unavailable');
      expect(find('mktg-os-embed-denied')).not.toBeNull();

      await TestBed.inject(Router).navigateByUrl('/project/mktg-os-agents/approvals?project=aaif-labs');
      fixture.detectChanges();

      (find('mktg-os-embed-denied-retry')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(element()?.getAttribute('src')).toBe(`${FRAME_ORIGIN}/approvals?project=aaif-labs&nav=host`);
    });

    it('shows a loading state instead of the empty project prompt while access is pending', () => {
      origin.set('');
      answer.set(null);
      fixture.detectChanges();

      expect(find('mktg-os-embed-loading')).not.toBeNull();
      expect(find('mktg-os-embed-empty')).toBeNull();

      activeContext.set(null);
      fixture.detectChanges();
      expect(find('mktg-os-embed-loading')).toBeNull();
      expect(find('mktg-os-embed-empty')).not.toBeNull();
    });

    it('ignores a stale retry completion after switching to another project', () => {
      const { frameWindow: source } = frame();
      askForTicket(source);
      frameRefused(source, 'unavailable');
      expect(find('mktg-os-embed-denied')).not.toBeNull();

      const pendingRefresh = new Subject<MktgOsEmbedAccessResponse | null>();
      refresh.mockReturnValueOnce(pendingRefresh);
      (find('mktg-os-embed-denied-retry')?.querySelector('button') as HTMLButtonElement).click();
      fixture.detectChanges();

      activeContext.set({ slug: 'cncf', name: 'CNCF' });
      origin.set(OTHER_ORIGIN);
      answer.set({ member: true, reachable: true, org: 'cncf', origin: OTHER_ORIGIN });
      fixture.detectChanges();
      const cncfFrame = element();
      expect(cncfFrame).not.toBeNull();

      pendingRefresh.next(MEMBER);
      pendingRefresh.complete();
      fixture.detectChanges();

      expect(element()).toBe(cncfFrame);
    });
  });
});
