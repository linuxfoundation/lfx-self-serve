// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventsService } from '@services/events.service';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EventWorkspaceCompanyCodesComponent } from './event-workspace-company-codes.component';

const ROW = { uid: 'c1', companyName: 'Example Corp', method: 'percent', value: 50, currency: '', capacity: 5, used: 2, expiresOn: '2027-03-31' };

describe('EventWorkspaceCompanyCodesComponent', () => {
  const events = { getCompanyCodes: vi.fn() };
  const closed = new Subject<unknown>();
  const dialog = { open: vi.fn(() => ({ onClose: closed })) };
  let fixture: ComponentFixture<EventWorkspaceCompanyCodesComponent>;

  async function render(listen?: (component: EventWorkspaceCompanyCodesComponent) => void): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [EventWorkspaceCompanyCodesComponent],
      providers: [
        { provide: EventsService, useValue: events },
        { provide: DialogService, useValue: dialog },
      ],
    });
    fixture = TestBed.createComponent(EventWorkspaceCompanyCodesComponent);
    fixture.componentRef.setInput('foundationSlug', 'acme');
    fixture.componentRef.setInput('eventId', 'evt-1');
    listen?.(fixture.componentInstance);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.resetTestingModule();
  });

  it.each([403, 404, 500])('shows nothing when the list answers %i', async (status) => {
    events.getCompanyCodes.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
    const element = await render();
    expect(element.textContent?.trim()).toBe('');
    expect(element.querySelector('[data-testid="event-workspace-company-codes"]')).toBeNull();
  });

  it.each([
    ['listed', () => of({ codes: [] })],
    ['unlisted', () => of({ codes: [], unlisted: true })],
    ['none', () => throwError(() => new HttpErrorResponse({ status: 404 }))],
  ])('tells the page the event is %s', async (expected, answer) => {
    events.getCompanyCodes.mockReturnValue(answer());
    const offers: string[] = [];
    await render((component) => component.offer.subscribe((offer) => offers.push(offer)));
    expect(offers).toEqual([expected]);
  });

  it('lists company, discount, use and expiry', async () => {
    events.getCompanyCodes.mockReturnValue(of({ codes: [ROW] }));
    const element = await render();
    const row = element.querySelector('[data-testid="event-workspace-company-codes-row"]')?.textContent?.replace(/\s+/g, ' ');
    expect(row).toContain('Example Corp');
    expect(row).toContain('50% off');
    expect(row).toContain('2 of 5 used');
    expect(row).toContain('Mar 31, 2027');
  });

  it('says who issued each code, or a dash when the service does not', async () => {
    events.getCompanyCodes.mockReturnValue(
      of({
        codes: [
          { ...ROW, issuedBy: 'Jane Doe' },
          { ...ROW, uid: 'c2' },
        ],
      })
    );
    const element = await render();
    const issuers = [...element.querySelectorAll('[data-testid="event-workspace-company-codes-issuer"]')].map((cell) => cell.textContent?.trim());
    expect(element.textContent).toContain('Issued by');
    expect(issuers).toEqual(['Jane Doe', '—']);
  });

  it('shows a percentage as issued, without rounding it', async () => {
    events.getCompanyCodes.mockReturnValue(of({ codes: [{ ...ROW, value: 99.9999 }] }));
    const element = await render();
    expect(element.textContent).toContain('99.9999% off');
  });

  it('reads the list again after the issue dialog closes', async () => {
    events.getCompanyCodes.mockReturnValue(of({ codes: [] }));
    const element = await render();
    element.querySelector<HTMLButtonElement>('[data-testid="event-workspace-company-codes-issue"] button')!.click();
    expect(dialog.open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: { foundationSlug: 'acme', eventId: 'evt-1', codes: [] } }));
    expect(element.querySelector('[data-testid="event-workspace-company-codes-none"]')).not.toBeNull();
    closed.next(undefined);
    expect(events.getCompanyCodes).toHaveBeenCalledTimes(2);
  });

  it('shows the issued code at once, even when the re-read does not have it yet, and only once when it does', async () => {
    events.getCompanyCodes.mockReturnValue(of({ codes: [] }));
    const element = await render();
    const rows = () => element.querySelectorAll('[data-testid="event-workspace-company-codes-row"]');
    const issue = () => element.querySelector<HTMLButtonElement>('[data-testid="event-workspace-company-codes-issue"] button')!.click();

    issue();
    closed.next({ ...ROW, used: 0 });
    await fixture.whenStable();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent?.replace(/\s+/g, ' ')).toContain('Example Corp 50% off 0 of 5 used');
    expect(rows()[0].textContent).toContain('Mar 31, 2027');
    expect(element.querySelector('[data-testid="event-workspace-company-codes-none"]')).toBeNull();

    events.getCompanyCodes.mockReturnValue(of({ codes: [ROW] }));
    issue();
    closed.next(undefined);
    await fixture.whenStable();
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('2 of 5 used');
  });

  it('keeps a later expiry date while the list still has the earlier one (#7866)', async () => {
    events.getCompanyCodes.mockReturnValue(of({ codes: [ROW] }));
    const element = await render();
    element.querySelector<HTMLButtonElement>('[data-testid="event-workspace-company-codes-issue"] button')!.click();
    closed.next({ ...ROW, expiresOn: '2027-04-30' });
    await fixture.whenStable();
    expect(element.querySelectorAll('[data-testid="event-workspace-company-codes-row"]')).toHaveLength(1);
    expect(element.textContent).toContain('Apr 30, 2027');
  });
});
