// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ORG_EVENT_SHARE_ERROR_MESSAGES } from '@lfx-one/shared/constants';
import type { CompanyCodeShareDialogData, OrgCompanyCodeShare } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CompanyCodeShareDialogComponent } from './company-code-share-dialog.component';

const DANA: OrgCompanyCodeShare = { email: 'dana@example.com', sentAt: '2026-12-20T10:00:00Z', sentByName: 'Person', status: 'registered' };
const DATA: CompanyCodeShareDialogData = {
  orgUid: 'org-1',
  codeUid: 'c1',
  eventName: 'Example Summit 2027',
  usesLeft: 2,
  capacity: 5,
  expiresOn: '2027-03-01',
  domains: ['example.com'],
  shares: [DANA],
  canShare: true,
};

async function render(data: Partial<CompanyCodeShareDialogData> = {}, history?: Observable<never>) {
  const events = {
    shareOrgEvent: vi.fn(() => of({ sent: ['a@example.com'], refused: [] })),
    getOrgEventShares: vi.fn(() => history ?? of({ shares: [] })),
    shareOrgCompanyCode: vi.fn(() => of({ sent: ['priya@example.com'], refused: [{ email: 'tom@example.com', reason: 'over_capacity' }] })),
    getOrgCompanyCodeShares: vi.fn(() => history ?? of({ shares: [DANA, { ...DANA, email: 'priya@example.com', status: 'sent' as const }] })),
  };
  TestBed.configureTestingModule({
    imports: [CompanyCodeShareDialogComponent],
    providers: [
      { provide: EventsService, useValue: events },
      { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
      { provide: DynamicDialogConfig, useValue: { data: { ...DATA, ...data } } },
    ],
  });
  const fixture = TestBed.createComponent(CompanyCodeShareDialogComponent);
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const find = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const all = (testId: string) => [...root.querySelectorAll(`[data-testid="${testId}"]`)];
  const text = () => root.textContent!.replace(/\s+/g, ' ');
  const type = async (value: string) => {
    const input = find('company-code-share-input') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
  };
  const sendButton = () => find('company-code-share-send')!.querySelector('button')!;
  return { fixture, root, find, all, text, type, sendButton, events };
}

describe('CompanyCodeShareDialogComponent', () => {
  it('shows the uses left and who has the code already, Sent or Registered only', async () => {
    const { text } = await render();

    expect(text()).toContain('2 of 5 · expires Mar 1, 2027');
    expect(text()).toContain('Registered · Dec 20, 2026');
    expect(text()).not.toMatch(/LFID|LFX account/);
  });

  it('marks an off-domain address red and leaves it out of the send', async () => {
    const { type, all, text, sendButton, events } = await render();

    await type('Priya@example.com, sam@mail.example');

    expect(all('company-code-share-chip')).toHaveLength(1);
    expect(all('company-code-share-chip-refused')).toHaveLength(1);
    expect(text()).toContain("sam@mail.example isn't a company address and won't be sent.");
    expect(text()).toContain('Sending to 1 of 2 uses left');
    expect(sendButton().textContent).toContain('Send to 1 person');

    sendButton().click();
    expect(events.shareOrgCompanyCode).toHaveBeenCalledWith('org-1', 'c1', { emails: ['priya@example.com'] }, expect.any(String));
  });

  it('does not count an address shared before, and stops a send over the uses left', async () => {
    const { type, text, sendButton } = await render();

    await type('dana@example.com a@example.com b@example.com');
    expect(text()).toContain('Sending to 2 of 2 uses left');
    expect(sendButton().disabled).toBe(false);

    await type('c@example.com');
    expect(sendButton().disabled).toBe(true);
  });

  it('reports what was sent and refused, and reads the history again', async () => {
    const { type, sendButton, find, text, fixture, events } = await render();
    await type('priya@example.com tom@example.com');

    sendButton().click();
    await fixture.whenStable();

    expect(find('company-code-share-result')!.textContent).toContain('Sent to 1 person.');
    expect(text()).toContain("tom@example.com is more than the uses left and wasn't sent.");
    expect(events.getOrgCompanyCodeShares).toHaveBeenCalledOnce();
    expect(find('company-code-share-history')!.textContent).toContain('priya@example.com');
  });

  it('keeps the key for a retry of the same request', async () => {
    const { type, sendButton, find, fixture, events } = await render();
    events.shareOrgCompanyCode.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    await type('priya@example.com');

    sendButton().click();
    await fixture.whenStable();
    sendButton().click();

    expect(find('company-code-share-error')!.textContent).toContain('Too many tries.');
    const keys = (events.shareOrgCompanyCode.mock.calls as unknown as string[][]).map((call) => call[3]);
    expect(keys[0]).toBe(keys[1]);
  });

  it('uses a new key to send to the same people again once answered', async () => {
    const { type, sendButton, fixture, events } = await render();

    for (let i = 0; i < 2; i++) {
      await type('priya@example.com');
      sendButton().click();
      await fixture.whenStable();
    }

    const keys = (events.shareOrgCompanyCode.mock.calls as unknown as string[][]).map((call) => call[3]);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('counts the uses held for people who have not registered', async () => {
    const { type, find, sendButton } = await render({ shares: [{ ...DANA, status: 'sent' }] });

    await type('a@example.com b@example.com');

    expect(find('company-code-share-held')!.textContent).toContain('1 use is held');
    expect(sendButton().disabled).toBe(true);
  });

  it('says why more than 20 cannot be sent', async () => {
    const { type, find, sendButton } = await render({ usesLeft: 50, capacity: 50 });

    await type(Array.from({ length: 21 }, (_, i) => `p${i}@example.com`).join(' '));

    expect(find('company-code-share-too-many')!.textContent).toContain('Send to 20 people at a time.');
    expect(sendButton().disabled).toBe(true);
  });

  it('reads the history when the card had none, and says when there is none', async () => {
    const read = await render({ shares: undefined });
    expect(read.events.getOrgCompanyCodeShares).toHaveBeenCalledOnce();
    expect(read.text()).toContain('dana@example.com');

    TestBed.resetTestingModule();
    const never = await render({ shares: [] });
    expect(never.find('company-code-share-never')!.textContent).toContain('Not shared yet.');
  });

  it('enables Send for typed text the field has not turned into a chip yet', async () => {
    const { find, sendButton, fixture, events } = await render();
    const input = find('company-code-share-input') as HTMLInputElement;
    input.value = 'priya@example.com';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(sendButton().disabled).toBe(false);

    input.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    sendButton().click();
    expect(events.shareOrgCompanyCode).toHaveBeenCalledOnce();
  });

  it('locks the recipients while a send is running', async () => {
    const { type, sendButton, find, fixture, events } = await render();
    events.shareOrgCompanyCode.mockReturnValue(NEVER);
    await type('priya@example.com');

    sendButton().click();
    await fixture.whenStable();
    await type('late@example.com');

    expect((find('company-code-share-input') as HTMLInputElement).readOnly).toBe(true);
    expect(find('company-code-share-dialog')!.textContent).not.toContain('late@example.com');
  });

  it('offers no send when the history route is not released', async () => {
    const { find } = await render(
      { shares: undefined },
      throwError(() => new HttpErrorResponse({ status: 404 }))
    );

    expect(find('company-code-share-input')).toBeNull();
    expect(find('company-code-share-send')).toBeNull();
    expect(find('company-code-share-unavailable')).not.toBeNull();
  });

  it('names the primary domain and counts the rest until all are asked for, checking against every one', async () => {
    const { find, text, type, all, fixture } = await render({ domains: ['example.com', 'example.org', 'example.net'] });

    expect(text()).toContain('Only company addresses (@example.com and 2 more).');
    expect(text()).not.toContain('@example.net');

    find('company-code-share-domains-toggle')!.click();
    await fixture.whenStable();
    expect(find('company-code-share-domains')!.textContent).toContain('@example.com, @example.org, @example.net');
    expect(find('company-code-share-domains-toggle')!.getAttribute('aria-expanded')).toBe('true');

    await type('priya@example.net');
    expect(all('company-code-share-chip')).toHaveLength(1);
  });

  it('is the history alone for a Viewer', async () => {
    const { find, text } = await render({ canShare: false });

    expect(find('company-code-share-input')).toBeNull();
    expect(find('company-code-share-send')).toBeNull();
    expect(text()).toContain('dana@example.com');
  });

  describe('an event without a code (#7832)', () => {
    const EVENT = { codeUid: undefined, eventId: 'evt-1', usesLeft: undefined, capacity: undefined, expiresOn: undefined, shares: undefined };

    it('reads its history, counts people and sends under one key until the request changes', async () => {
      const { type, sendButton, find, text, fixture, events } = await render(EVENT);
      expect(events.getOrgEventShares).toHaveBeenCalledWith('org-1', 'evt-1');
      expect(text()).not.toContain('Uses left');

      events.shareOrgEvent.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
      await type('a@example.com b@example.com');
      expect(text()).toContain('Sending to 2 people');
      sendButton().click();
      await fixture.whenStable();
      sendButton().click();
      await fixture.whenStable();

      const [first, second] = events.shareOrgEvent.mock.calls as unknown as [string, string, unknown, string][];
      expect(first.slice(0, 3)).toEqual(['org-1', 'evt-1', { emails: ['a@example.com', 'b@example.com'] }]);
      expect(second[3]).toBe(first[3]);
      expect(find('company-code-share-error')!.textContent?.trim()).toBe(ORG_EVENT_SHARE_ERROR_MESSAGES[429]);
    });

    it.each([404, 501])('offers no send when the history answers %i', async (status) => {
      const { find } = await render(
        EVENT,
        throwError(() => new HttpErrorResponse({ status }))
      );

      expect(find('company-code-share-unavailable')).not.toBeNull();
      expect(find('company-code-share-send')).toBeNull();
    });
  });

  it('counts held uses out of the uses left it shows', async () => {
    const { text } = await render({ shares: [{ ...DANA, status: 'sent' }] });

    expect(text()).toContain('1 of 5 · expires');
  });
});
