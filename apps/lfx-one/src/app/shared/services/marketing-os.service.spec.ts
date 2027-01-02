// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MarketingOsApproval } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsService } from './marketing-os.service';

describe('MarketingOsService', () => {
  const base = '/api/marketing-os/projects/project-a';
  const session = { project: { uid: 'project-a' }, foundation: { id: 'tlf' }, person: { id: 'person' }, role: 'admin' };
  const approval = (id: string, status: MarketingOsApproval['status']) => ({ id, status }) as MarketingOsApproval;
  let service: MarketingOsService;
  let http: HttpTestingController;

  const open = (account = 'grant-1') => {
    service.open('project-a');
    const request = http.expectOne(`${base}/session`);
    expect(request.request.headers.get('X-MOS-Request')).toBe('1');
    request.flush(session, { headers: { 'MOS-Account': account } });
  };
  const refuse = (path: string, code: string, status = 403) => http.expectOne(`${base}${path}`).flush({ code }, { status, statusText: 'x' });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MarketingOsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('checks admin access for the menu without using or replacing another account', () => {
    open();
    const answer = vi.fn();
    service.menuAccess('project-b').subscribe(answer);
    const probe = http.expectOne('/api/marketing-os/projects/project-b/session');
    expect(probe.request.headers.get('MOS-Account')).toBeNull();
    expect(probe.request.headers.get('X-MOS-Request')).toBe('1');
    probe.flush({ ...session, project: { uid: 'project-b' }, features: { modelSettings: true } }, { headers: { 'MOS-Account': 'grant-b' } });
    expect(answer).toHaveBeenCalledWith({ admin: true, plans: false, playbooks: false });
    expect(service.streamTarget('').headers).toMatchObject({ 'MOS-Account': 'grant-1' });
  });

  it.each(['modelSettings', 'journeys', 'askPane', 'files', 'brandDecks', 'creativeWork', 'documents'])(
    'tears down %s if permission disappears on a same-grant recheck',
    (feature) => {
      service.open('project-a');
      const headers = { 'MOS-Account': 'grant-1' };
      http.expectOne(`${base}/session`).flush({ ...session, features: { [feature]: true } }, { headers });
      const end = vi.fn();
      service.ended$.subscribe(end);
      service.checkAccess();
      http.expectOne(`${base}/session`).flush(session, { headers });
      expect(end).toHaveBeenCalledOnce();
      expect(service.session()).toBeNull();
      http.expectOne(`${base}/session`).flush(session, { headers });
    }
  );

  describe.each(['plans', 'files', 'journeys', 'askPane', 'documents', 'brandDecks', 'creativeWork'])('disabled %s', (feature) => {
    it.each([
      [undefined, false],
      [false, undefined],
    ])('keeps the same grant when the flag changes from %s to %s', (before, after) => {
      service.open('project-a');
      const headers = { 'MOS-Account': 'grant-1' };
      http.expectOne(`${base}/session`).flush({ ...session, features: { [feature]: before } }, { headers });
      const generation = service.generation();
      service.checkAccess();
      http.expectOne(`${base}/session`).flush({ ...session, features: { [feature]: after } }, { headers });
      http.expectNone(`${base}/session`);
      expect(service.generation()).toBe(generation);
      expect(service.status()).toBe('ready');
    });
  });

  it.each([true, false])('reopens when the same grant changes Plans access to %s', (plans) => {
    service.open('project-a');
    const headers = { 'MOS-Account': 'grant-1' };
    http.expectOne(`${base}/session`).flush({ ...session, features: { plans: !plans } }, { headers });
    service.checkAccess();
    http.expectOne(`${base}/session`).flush({ ...session, features: { plans } }, { headers });
    expect(service.session()).toBeNull();
    http.expectOne(`${base}/session`).flush({ ...session, features: { plans } }, { headers });
    expect(service.session()?.features?.plans).toBe(plans);
  });

  it('opens a session and sends its account on every later call', () => {
    open();
    expect(service.status()).toBe('ready');

    service.getBrandBook().subscribe();
    const { headers } = http.expectOne(`${base}/brand-book`).request;
    expect(headers.get('MOS-Account')).toBe('grant-1');
    expect(headers.get('X-MOS-Request')).toBe('1');
    expect(service.streamTarget('/chat')).toEqual({ url: `${base}/chat`, headers: { 'X-MOS-Request': '1', 'MOS-Account': 'grant-1' } });
  });

  it('refuses a session that names no account, since every later call would fail', () => {
    service.open('project-a');
    http.expectOne(`${base}/session`).flush(session);
    expect(service.status()).toBe('error');
  });

  it.each([
    [401, 'denied'],
    [403, 'denied'],
    [404, 'unavailable'],
    [500, 'error'],
  ])('turns HTTP %i into "%s"', (status, expected) => {
    service.open('project-a');
    http.expectOne(`${base}/session`).flush({}, { status, statusText: 'x' });
    expect(service.status()).toBe(expected);
  });

  it('forgets one project when another opens, and drops the answer still on its way', () => {
    open();
    service.open('project-a');
    const old = http.expectOne(`${base}/session`);
    service.open('project-b');
    expect(old.cancelled).toBe(true);
    expect(service.session()).toBeNull();
    expect(service.streamTarget('').headers).toEqual({ 'X-MOS-Request': '1' });
    http.expectOne('/api/marketing-os/projects/project-b/session');
  });

  it('cancels every request of a session that ended, and tells other services at once', () => {
    open();
    const next = vi.fn();
    const ended = vi.fn(() => expect(service.session()).toBeNull());
    service.ended$.subscribe(ended);
    service.loadApprovals();
    service.getBrandBook().subscribe(next);
    const notSentYet = service.downloadBrandBook('book-1', 'html');
    const waiting = [http.expectOne(`${base}/approvals`), http.expectOne(`${base}/brand-book`)];
    const generation = service.generation();

    service.open('project-b');
    expect(waiting.map((request) => request.cancelled)).toEqual([true, true]);
    expect(service.generation()).toBeGreaterThan(generation);
    expect(ended).toHaveBeenCalledTimes(1);
    notSentYet.subscribe(next);
    expect(next).not.toHaveBeenCalled();
    http.expectOne('/api/marketing-os/projects/project-b/session');
  });

  it.each(['MEMBERSHIP_REQUIRED', 'ACCESS_ENDED'])('closes and forgets everything on %s', (code) => {
    open();
    service.loadApprovals();
    http.expectOne(`${base}/approvals`).flush({ approvals: [approval('1', 'pending'), approval('2', 'pending')] });
    service.decide('1', { decision: 'approve', digest: 'abc' }).subscribe();
    http.expectOne(`${base}/approvals/1/decision`).flush({ approval: approval('1', 'done') });

    service.getBrandBook().subscribe({ error: vi.fn() });
    refuse('/brand-book', code);
    expect(service.status()).toBe('denied');
    expect(service.session()).toBeNull();
    expect(service.approvals()).toBeNull();
    expect(service.receipts()).toEqual([]);
    expect(service.streamTarget('').headers).toEqual({ 'X-MOS-Request': '1' });
  });

  it('keeps the page open when a role does not allow one action', () => {
    open();
    const error = vi.fn();
    service.approveRevision({ revisionId: 'r', reviewedRevisionId: 'r', expectedCurrentId: null, confirm: true }).subscribe({ error });
    refuse('/brand-book/approve', 'BRAND_MANAGEMENT_REQUIRED');
    // The access behind it is checked, and still stands.
    http.expectOne(`${base}/session`).flush(session, { headers: { 'MOS-Account': 'grant-1' } });
    expect(error).toHaveBeenCalledTimes(1);
    expect(service.status()).toBe('ready');
    expect(service.session()).not.toBeNull();
  });

  it('closes when a refusal turns out to be lost access', () => {
    open();
    service.getBrandBook().subscribe({ error: vi.fn() });
    refuse('/brand-book', 'FORBIDDEN');
    refuse('/session', 'FORBIDDEN');
    expect(service.status()).toBe('denied');
  });

  it.each([
    [401, 'UNAUTHORIZED', 'denied'],
    [403, 'MEMBERSHIP_REQUIRED', 'denied'],
    [404, 'NOT_FOUND', 'unavailable'],
    [429, 'RATE_LIMITED', 'ready'],
    [503, 'IDENTITY_UNAVAILABLE', 'ready'],
  ])('after an access check that answers %i %s, is %s', (status, code, expected) => {
    open();
    service.checkAccess();
    service.checkAccess();
    refuse('/session', code, status);
    expect(service.status()).toBe(expected);
  });

  it('opens again when an access check names another grant', () => {
    open();
    service.checkAccess();
    http.expectOne(`${base}/session`).flush(session, { headers: { 'MOS-Account': 'grant-2' } });
    expect(service.status()).toBe('loading');
    http.expectOne(`${base}/session`).flush(session, { headers: { 'MOS-Account': 'grant-2' } });
    expect(service.streamTarget('').headers).toMatchObject({ 'MOS-Account': 'grant-2' });
  });

  it('checks no access while no session is open', () => {
    service.checkAccess();
    http.expectNone(`${base}/session`);
    expect(service.status()).toBe('idle');
  });

  it.each([
    ['attachment; filename="usage.csv"', 'usage.csv'],
    ['', 'computer-usage-2026-12-01-to-2026-12-30.csv'],
  ])('names the compute usage file from "%s"', (disposition, filename) => {
    open();
    const answer = vi.fn();
    service.exportComputeCsv('2026-12-01', '2026-12-30').subscribe(answer);
    const request = http.expectOne(`${base}/admin/computer-usage/export?from=2026-12-01&to=2026-12-30`);
    request.flush('day_utc\n', { headers: disposition ? { 'content-disposition': disposition } : {} });
    expect(answer).toHaveBeenCalledWith({ csv: 'day_utc\n', filename });
  });

  it('reads a logo with a POST, and sees a changed access in a refusal whose body is a file', () => {
    open();
    service.getLogo({ approvedId: 'now', url: 'https://brand.example/a.png' }).subscribe({ error: vi.fn() });
    const request = http.expectOne(`${base}/brand-book/logo`);
    expect(request.request.method).toBe('POST');
    request.flush(new Blob(['{"code":"ACCOUNT_CHANGED"}']), { status: 403, statusText: 'x', headers: { 'MOS-Account-Changed': '1' } });
    expect(service.status()).toBe('loading');
    http.expectOne(`${base}/session`);
  });

  describe('a refused logo, whose error body arrives as a file', () => {
    const askLogo = () => {
      const error = vi.fn();
      service.getLogo({ approvedId: 'now', url: 'https://brand.example/a.png' }).subscribe({ error });
      return { error, request: http.expectOne(`${base}/brand-book/logo`) };
    };
    const refused = { status: 403, statusText: 'x' };
    const file = (text: string) => new Blob([text], { type: 'application/json' });

    it('closes and forgets everything on lost membership, even while the session cannot be checked', async () => {
      open();
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [approval('1', 'pending')] });
      const { request } = askLogo();
      service.checkAccess();
      const check = http.expectOne(`${base}/session`);
      request.flush(file('{"code":"MEMBERSHIP_REQUIRED"}'), refused);
      check.flush({ code: 'IDENTITY_UNAVAILABLE' }, { status: 503, statusText: 'x' });

      await vi.waitFor(() => expect(service.status()).toBe('denied'));
      expect(service.session()).toBeNull();
      expect(service.approvals()).toBeNull();
      expect(service.streamTarget('').headers).toEqual({ 'X-MOS-Request': '1' });
      // The refusal was enough: nothing more is asked.
      http.expectNone(`${base}/session`);
    });

    it.each([
      ['about this action', '{"code":"BRAND_MANAGEMENT_REQUIRED"}', 'BRAND_MANAGEMENT_REQUIRED'],
      ['that is not JSON', '<html>', 'UNKNOWN'],
      ['too large to read', `{"code":"MEMBERSHIP_REQUIRED","pad":"${'x'.repeat(64 * 1024)}"}`, 'UNKNOWN'],
    ])('keeps the page open for one %s', async (_name, text, code) => {
      open();
      const { error, request } = askLogo();
      request.flush(file(text), refused);
      await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1));
      expect(service.failure(error.mock.calls[0][0], 'No logo').code).toBe(code);
      // The access behind it is checked, and a check that fails proves nothing.
      refuse('/session', 'IDENTITY_UNAVAILABLE', 503);
      expect(service.status()).toBe('ready');
      expect(service.session()).not.toBeNull();
    });

    it('changes nothing when its session ended before the body was read', async () => {
      open();
      const { error, request } = askLogo();
      request.flush(file('{"code":"MEMBERSHIP_REQUIRED"}'), refused);
      service.open('project-b');
      http.expectOne('/api/marketing-os/projects/project-b/session').flush(session, { headers: { 'MOS-Account': 'grant-b' } });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(error).not.toHaveBeenCalled();
      expect(service.status()).toBe('ready');
    });
  });

  it('counts pending approvals, and keeps the list when a refresh fails', () => {
    open();
    service.loadApprovals();
    http.expectOne(`${base}/approvals`).flush({ approvals: [approval('1', 'pending'), approval('2', 'pending')] });
    expect(service.pendingCount()).toBe(2);

    service.loadApprovals();
    http.expectOne(`${base}/approvals`).flush({}, { status: 500, statusText: 'x' });
    expect(service.approvals()).toHaveLength(2);
    expect(service.approvalsFailure()?.message).toBe('Approvals couldn’t be loaded.');
  });

  describe('shared Inbox reviews', () => {
    const headers = { 'MOS-Account': 'grant-1' };
    const revision = { id: 'new', baseId: 'live', source: { title: 'New book', text: 'Private draft' } };
    const book = {
      canManage: true,
      current: { id: 'live' },
      revisions: [revision, { ...revision, id: 'stale', baseId: 'old' }, { ...revision, id: 'approved', approvedAt: '2026-01-01' }],
    };

    beforeEach(() => {
      service.open('project-a');
      http.expectOne(`${base}/session`).flush({ ...session, features: { approvals: true, brand: true } }, { headers });
    });

    it('counts only reviewable manager revisions alongside pending tools and clears reviews for readers', () => {
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      http.expectOne(`${base}/brand-book`).flush(book);
      expect(service.pendingCount()).toBe(1);
      expect(service.brandWaiting().map((row) => row.id)).toEqual(['new']);
      expect(service.brandWaiting()[0].source).toEqual({ title: 'New book' });
      expect(service.brandReviewed().map((row) => row.id)).toEqual(['approved']);

      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [approval('1', 'pending')] });
      expect(service.pendingCount()).toBe(2);
      http.expectOne(`${base}/brand-book`).flush({ ...book, canManage: false });
      expect(service.pendingCount()).toBe(1);
      expect(service.brandReviewed()).toEqual([]);
    });

    it('cancels superseded reviews, recovers from failures and forgets reviews on project changes', () => {
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      const superseded = http.expectOne(`${base}/brand-book`);
      service.loadApprovals();
      expect(superseded.cancelled).toBe(true);
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      http.expectOne(`${base}/brand-book`).flush({}, { status: 500, statusText: 'x' });
      expect(service.brandReviewsFailed()).toBe(true);
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      http.expectOne(`${base}/brand-book`).flush(book);
      expect(service.brandReviewsFailed()).toBe(false);
      expect(service.pendingCount()).toBe(1);
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      const previous = http.expectOne(`${base}/brand-book`);
      service.open('project-b');
      http.expectOne('/api/marketing-os/projects/project-b/session');
      expect(previous.cancelled).toBe(true);
      expect(service.pendingCount()).toBe(0);
      expect(service.brandReviewed()).toEqual([]);
    });

    it('clears pending reviews when Brand Book access is lost on the same account', () => {
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      http.expectOne(`${base}/brand-book`).flush(book);
      service.checkAccess();
      http.expectOne(`${base}/session`).flush({ ...session, features: { approvals: true, brand: false } }, { headers });
      expect(service.pendingCount()).toBe(0);
      http.expectOne(`${base}/session`).flush({ ...session, features: { approvals: true, brand: false } }, { headers });
      service.loadApprovals();
      http.expectOne(`${base}/approvals`).flush({ approvals: [] });
      http.expectNone(`${base}/brand-book`);
    });
  });

  it('moves an answered request to the receipts, and reads one again that was still running', () => {
    open();
    service.loadApprovals();
    http.expectOne(`${base}/approvals`).flush({ approvals: [approval('1', 'pending')] });
    service.decide('1', { decision: 'approve', digest: 'abc' }).subscribe();
    const request = http.expectOne(`${base}/approvals/1/decision`);
    expect(request.request.body).toEqual({ decision: 'approve', digest: 'abc' });
    request.flush({ approval: approval('1', 'running') });
    expect(service.approvals()).toEqual([]);
    expect(service.receipts()).toEqual([approval('1', 'running')]);

    service.loadApprovals();
    // A list made just before the answer was saved.
    http.expectOne(`${base}/approvals`).flush({ approvals: [approval('1', 'pending')] });
    http.expectOne(`${base}/approvals/1`).flush({ approval: approval('1', 'done') });
    expect(service.approvals()).toEqual([]);
    expect(service.receipts()).toEqual([approval('1', 'done')]);

    service.loadApprovals();
    http.expectOne(`${base}/approvals`).flush({ approvals: [] });
    service.open('project-a');
    http.expectOne(`${base}/session`);
    expect(service.receipts()).toEqual([]);
  });

  it('starts again once when the access changed, then stops trying', () => {
    const changed = { code: 'ACCOUNT_CHANGED' };
    open();
    service.getBrandBook().subscribe({ error: vi.fn() });
    http.expectOne(`${base}/brand-book`).flush(changed, { status: 403, statusText: 'x' });
    expect(service.status()).toBe('loading');
    http.expectOne(`${base}/session`).flush(session, { headers: { 'MOS-Account': 'grant-2' } });

    service.getBrandBook().subscribe({ error: vi.fn() });
    http.expectOne(`${base}/brand-book`).flush(changed, { status: 403, statusText: 'x' });
    expect(service.status()).toBe('error');
  });

  it('opens again once when several calls made with the old grant are refused together', () => {
    open();
    const generation = service.generation();
    service.getBrandBook().subscribe({ error: vi.fn() });
    service.loadApprovals();
    const late = http.expectOne(`${base}/approvals`);
    refuse('/brand-book', 'ACCOUNT_CHANGED');
    expect(late.cancelled).toBe(true);
    // A stream is not cancelled by HttpClient, so its refusal can still arrive, before and after the new session.
    service.accessRefused(generation, 403, 'ACCOUNT_CHANGED');
    http.expectOne(`${base}/session`).flush(session, { headers: { 'MOS-Account': 'grant-2' } });
    service.accessRefused(generation, 403, 'ACCOUNT_CHANGED');
    service.accessRefused(generation, 403, 'ACCESS_ENDED');
    expect(service.status()).toBe('ready');
    expect(service.streamTarget('').headers).toMatchObject({ 'MOS-Account': 'grant-2' });

    // The new grant itself is refused: no third try.
    service.accessRefused(service.generation(), 403, 'ACCOUNT_CHANGED');
    expect(service.status()).toBe('error');
    http.expectNone(`${base}/session`);
  });

  it('shows the service’s words for a refusal, never for a fault', () => {
    expect(service.failureFrom(409, { code: 'BRAND_BOOK_CHANGED' }, 'Fallback').message).toContain('The Brand Book changed');
    expect(service.failureFrom(400, { code: 'OTHER', error: 'Use one line.' }, 'Fallback').message).toBe('Use one line.');
    expect(service.failureFrom(500, { code: 'OTHER', error: 'relation does not exist' }, 'Fallback').message).toBe('Fallback');
    expect(service.failure(new Error('x'), 'Fallback')).toEqual({ code: 'UNKNOWN', message: 'Fallback', status: 0 });
  });
});
