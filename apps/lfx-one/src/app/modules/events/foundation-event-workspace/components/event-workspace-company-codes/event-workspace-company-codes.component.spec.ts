// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@services/events.service';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    expect(dialog.open).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ data: { foundationSlug: 'acme', eventId: 'evt-1', codes: [], onChanged: expect.any(Function) } })
    );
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

/** The real dialog over the real panel, so what the table shows follows from the answers to the dialog's own calls (#7922). */
describe('EventWorkspaceCompanyCodesComponent with the code dialog', () => {
  const COMPANY = { uid: 'org-1', name: 'Example Corp' };
  const HELD = { ...ROW, companyUid: 'org-1', addsUses: true, extendsExpiry: true };
  const events = { getCompanyCodes: vi.fn(), extendCompanyCodeExpiry: vi.fn(), addCompanyCodeUses: vi.fn(), searchCompanies: vi.fn() };
  let fixture: ComponentFixture<EventWorkspaceCompanyCodesComponent>;

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const row = () =>
    (fixture.nativeElement as HTMLElement).querySelector('[data-testid="event-workspace-company-codes-row"]')?.textContent?.replace(/\s+/g, ' ');

  /** Opens the dialog on the company's code, fills the change and sends it. The dialog stays open. */
  async function change(uses: number | null, newExpiry: Date | null): Promise<void> {
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="event-workspace-company-codes-issue"] button')!.click();
    await settle();
    // The dialog is attached outside the fixture, so it is reached through the service.
    const [ref] = [...TestBed.inject(DialogService).dialogComponentRefMap.values()];
    const dialog = ref.instance.componentRef!.instance as any;
    dialog.form.controls.company.setValue(COMPANY);
    dialog.form.controls.capacity.setValue(uses);
    dialog.form.controls.newExpiry.setValue(newExpiry);
    await settle();
    document.body.querySelector('[data-testid="company-code-form"]')!.dispatchEvent(new Event('submit'));
    await settle();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    // The dialog judges the fixture's dates against today.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-02T12:00:00Z'));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EventWorkspaceCompanyCodesComponent],
      providers: [{ provide: EventsService, useValue: events }, DialogService, provideNoopAnimations()],
    });
    // The list stays behind the change, as an index that has not caught up does.
    events.getCompanyCodes.mockReturnValue(of({ codes: [HELD], event: { name: 'Example Event', endDate: '2027-04-30' } }));
    fixture = TestBed.createComponent(EventWorkspaceCompanyCodesComponent);
    fixture.componentRef.setInput('foundationSlug', 'acme');
    fixture.componentRef.setInput('eventId', 'evt-1');
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(DialogService).dialogComponentRefMap.forEach((_, ref) => ref.destroy());
    document.body.querySelectorAll('p-dynamicdialog').forEach((dialog) => dialog.remove());
  });

  it('shows a new expiry date and reads the list again as soon as it is saved', async () => {
    events.extendCompanyCodeExpiry.mockReturnValue(of({ ...HELD, expiresOn: '2027-04-30' }));
    await change(null, new Date(2027, 3, 30));
    expect(events.extendCompanyCodeExpiry).toHaveBeenCalledTimes(1);
    expect(events.getCompanyCodes).toHaveBeenCalledTimes(2);
    expect(row()).toContain('Apr 30, 2027');
  });

  it('shows added uses as soon as they are saved', async () => {
    events.addCompanyCodeUses.mockReturnValue(of({ ...HELD, capacity: 8 }));
    await change(3, null);
    expect(events.getCompanyCodes).toHaveBeenCalledTimes(2);
    expect(row()).toContain('2 of 8 used');
    expect(row()).toContain('Mar 31, 2027');
  });

  it('shows both when the date moves and uses are added', async () => {
    events.extendCompanyCodeExpiry.mockReturnValue(of({ ...HELD, expiresOn: '2027-04-30' }));
    events.addCompanyCodeUses.mockReturnValue(of({ ...HELD, expiresOn: '2027-04-30', capacity: 8 }));
    await change(3, new Date(2027, 3, 30));
    expect(row()).toContain('2 of 8 used');
    expect(row()).toContain('Apr 30, 2027');
  });

  it('leaves the row as it was and says why when the change fails', async () => {
    events.extendCompanyCodeExpiry.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    await change(null, new Date(2027, 3, 30));
    expect(document.body.querySelector('[data-testid="company-code-error"]')).not.toBeNull();
    expect(events.getCompanyCodes).toHaveBeenCalledTimes(1);
    expect(row()).toContain('2 of 5 used');
    expect(row()).toContain('Mar 31, 2027');
  });
});
