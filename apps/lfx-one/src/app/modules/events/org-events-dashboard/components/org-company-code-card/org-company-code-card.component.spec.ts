// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { OrgCompanyCodeShare, OrgCompanyCodeViewRow } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OrgCompanyCodeCardComponent } from './org-company-code-card.component';

const CODE = 'LFX-MOCKCODE';
const ROW: OrgCompanyCodeViewRow = {
  uid: 'c1',
  eventName: 'Example Summit 2027',
  eventSlug: 'example-summit-2027',
  method: 'percent',
  value: 100,
  currency: '',
  capacity: 10,
  used: 3,
  expiresOn: '2027-03-01',
  active: true,
  codeHint: 'AB12',
  startDate: '2027-04-01',
  location: 'Amsterdam',
  hasLink: true,
};
const share = (email: string): OrgCompanyCodeShare => ({ email, sentAt: '2026-12-19T10:00:00Z', sentByName: 'Person', status: 'sent' });

async function render({
  row = ROW,
  canShare = true,
  code = of({ code: CODE }) as Observable<{ code: string }>,
  shares = of({ shares: [] as OrgCompanyCodeShare[] }) as Observable<{ shares: OrgCompanyCodeShare[] }>,
} = {}) {
  const closed = new Subject<void>();
  const events = { getOrgCompanyCode: vi.fn(() => code), getOrgCompanyCodeShares: vi.fn(() => shares) };
  const dialog = { open: vi.fn(() => ({ onClose: closed })) };
  TestBed.configureTestingModule({
    imports: [OrgCompanyCodeCardComponent],
    providers: [
      { provide: EventsService, useValue: events },
      { provide: DialogService, useValue: dialog },
    ],
  });
  const fixture = TestBed.createComponent(OrgCompanyCodeCardComponent);
  fixture.componentRef.setInput('row', row);
  fixture.componentRef.setInput('orgUid', '0014100000AcmeAAAA');
  fixture.componentRef.setInput('canShare', canShare);
  fixture.componentRef.setInput('domains', ['example.com']);
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const find = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const text = () => root.textContent!.replace(/\s+/g, ' ');
  const click = async (testId: string) => {
    find(testId)!.querySelector('button')!.click();
    await fixture.whenStable();
  };
  return { fixture, root, find, text, click, events, dialog, closed };
}

describe('OrgCompanyCodeCardComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the event, discount, uses left, expiry and the masked-from-replay code', async () => {
    const { find, text } = await render();

    expect(text()).toContain('Example Summit 2027');
    expect(text()).toContain('Apr 1, 2027 · Amsterdam');
    expect(text()).toContain('Free ticket');
    expect(find('org-company-code-uses')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('7 of 10');
    expect(text()).toContain('expires Mar 1, 2027');
    expect(find('org-company-code-value')!.textContent!.trim()).toBe(CODE);
    expect(find('org-company-code-value')!.getAttribute('data-dd-privacy')).toBe('hidden');
    expect(find('org-company-code-shared')!.textContent!.trim()).toBe('Not shared yet');
  });

  it('counts people, not sends, and reloads the count after the dialog closes', async () => {
    const { find, click, events, closed, dialog } = await render({ shares: of({ shares: [share('a@example.com'), share('A@example.com')] }) });

    expect(find('org-company-code-history')!.textContent!.trim()).toBe('1 person');
    await click('org-company-code-share');
    expect(dialog.open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: expect.objectContaining({ canShare: true, usesLeft: 7 }) }));

    closed.next();
    expect(events.getOrgCompanyCodeShares).toHaveBeenCalledTimes(2);
  });

  it('gives a Viewer the hint and the history, and no code or Share', async () => {
    const { find, dialog, events } = await render({ canShare: false, shares: of({ shares: [share('a@example.com')] }) });

    expect(find('org-company-code-value')!.textContent).toContain('•••• AB12');
    expect(events.getOrgCompanyCode).not.toHaveBeenCalled();
    for (const testId of ['org-company-code-share', 'org-company-code-copy', 'org-company-code-colleague']) {
      expect(find(testId)).toBeNull();
    }
    find('org-company-code-history')!.click();
    expect(dialog.open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: expect.objectContaining({ canShare: false }) }));
  });

  it('says "Used up" and hides Share, Copy register link and Register', async () => {
    const { find } = await render({ row: { ...ROW, used: 10 } });

    expect(find('org-company-code-uses')!.textContent!.trim()).toBe('Used up');
    expect(find('org-company-code-share')).toBeNull();
    expect(find('org-company-code-colleague')).toBeNull();
    expect(find('org-company-code-copy')).toBeNull();
  });

  it('offers Share, Copy register link and Register a colleague on an active card', async () => {
    const { find } = await render();

    for (const testId of ['org-company-code-share', 'org-company-code-copy', 'org-company-code-colleague']) {
      expect(find(testId)).not.toBeNull();
    }
  });

  it('says an event without a register page has none, and offers no Share, Copy or Register', async () => {
    const { find, dialog } = await render({ row: { ...ROW, hasLink: false }, shares: of({ shares: [share('a@example.com')] }) });

    expect(find('org-company-code-no-page')!.textContent).toContain('No register page for this event yet.');
    for (const testId of ['org-company-code-share', 'org-company-code-copy', 'org-company-code-colleague']) {
      expect(find(testId)).toBeNull();
    }
    find('org-company-code-history')!.click();
    expect(dialog.open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: expect.objectContaining({ canShare: false }) }));
  });

  it('offers no sharing while the history route is not released', async () => {
    const { find, text } = await render({ shares: throwError(() => new HttpErrorResponse({ status: 404 })) });

    expect(find('org-company-code-share')).toBeNull();
    expect(text()).not.toContain('Shared with');
    expect(find('org-company-code-copy')).not.toBeNull();
  });

  it('shows no code or actions for a code that is no longer active', async () => {
    const { find, events } = await render({ row: { ...ROW, active: false } });

    expect(find('org-company-code-inactive')!.textContent).toContain('No longer active');
    expect(find('org-company-code-value')).toBeNull();
    expect(events.getOrgCompanyCode).not.toHaveBeenCalled();
  });

  it('copies the register link, with no code in any link on the page', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { click, root } = await render();

    await click('org-company-code-copy');

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/events/example-summit-2027/register?code=${CODE}`);
    expect([...root.querySelectorAll('a')].some((anchor) => anchor.href.includes(CODE))).toBe(false);
  });

  it("shows the index's count without reading the history", async () => {
    const { find, events, closed, click } = await render({ row: { ...ROW, sharedCount: 3 } });

    expect(find('org-company-code-history')!.textContent!.trim()).toBe('3 people');
    expect(events.getOrgCompanyCodeShares).not.toHaveBeenCalled();
    await click('org-company-code-share');
    closed.next();
    expect(events.getOrgCompanyCodeShares).toHaveBeenCalledOnce();
  });

  it('keeps the history it showed when reading it again fails', async () => {
    const { find, click, events, closed } = await render({ shares: of({ shares: [share('a@example.com')] }) });
    events.getOrgCompanyCodeShares.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    await click('org-company-code-share');
    closed.next();

    expect(find('org-company-code-history')!.textContent!.trim()).toBe('1 person');
  });

  it('says when the code cannot be read, and reads it again on retry', async () => {
    const { find, click, events } = await render({ code: throwError(() => new HttpErrorResponse({ status: 503 })) });

    expect(find('org-company-code-error')).not.toBeNull();
    await click('org-company-code-retry');
    expect(events.getOrgCompanyCode).toHaveBeenCalledTimes(2);
  });

  it('gives a link to copy by hand, hidden from replay, when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    const { click, find, fixture } = await render();

    await click('org-company-code-copy');
    await fixture.whenStable();

    const input = find('org-company-code-manual') as HTMLInputElement;
    expect(input.value).toContain(`register?code=${CODE}`);
    expect(input.getAttribute('data-dd-privacy')).toBe('hidden');
  });

  it('registers a colleague on the form for someone else, with the code', async () => {
    const { click, fixture } = await render();
    const navigate = vi.fn();
    (fixture.componentInstance as unknown as { navigate: (url: string) => void }).navigate = navigate;

    await click('org-company-code-colleague');

    expect(navigate).toHaveBeenCalledWith(`${window.location.origin}/events/example-summit-2027/register?for=other&code=${CODE}`);
  });
});
