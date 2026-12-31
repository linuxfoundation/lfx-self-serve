// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventsService } from '@services/events.service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CompanyCodeDialogComponent } from './company-code-dialog.component';

const COMPANY = { uid: '0014100000Te2QKAAZ', accountId: '0014100000Te2QKAAZ', name: 'Example Corp', logoUrl: null };
const CODE = 'LFX-EXAMPLECODE123';

describe('CompanyCodeDialogComponent', () => {
  const events = {
    createCompanyCode: vi.fn(),
    addCompanyCodeUses: vi.fn(),
    extendCompanyCodeExpiry: vi.fn(),
    getCompanyCodes: vi.fn(),
    searchCompanies: vi.fn(() => of([COMPANY])),
  };
  const ref = { close: vi.fn() };
  const writeText = vi.fn();
  let fixture: ComponentFixture<CompanyCodeDialogComponent>;
  let element: HTMLElement;
  // The form and the handlers are protected: the spec drives them as the template does.
  let component: any;

  const fill = (overrides: Record<string, unknown> = {}) =>
    component.form.patchValue({ company: COMPANY, method: 'percent', value: 100, capacity: 5, expiresOn: new Date(2027, 2, 31), ...overrides });
  const submit = async () => {
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  const sentKey = (call: number): string => events.createCompanyCode.mock.calls[call][3];

  beforeEach(async () => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    TestBed.configureTestingModule({
      imports: [CompanyCodeDialogComponent],
      providers: [
        { provide: EventsService, useValue: events },
        { provide: DynamicDialogRef, useValue: ref },
        { provide: DynamicDialogConfig, useValue: { data: { foundationSlug: 'acme', eventId: 'evt-1' } } },
      ],
    });
    fixture = TestBed.createComponent(CompanyCodeDialogComponent);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  it.each([
    ['typed text instead of a picked company', { company: 'Example' }],
    ['a percentage above 100', { value: 101 }],
    ['zero uses', { capacity: 0 }],
    ['no expiry date', { expiresOn: null }],
  ])('does not send %s', async (_name, overrides) => {
    fill(overrides);
    await submit();
    expect(events.createCompanyCode).not.toHaveBeenCalled();
  });

  it('keeps the uses typed when the company is picked afterwards', () => {
    component.form.controls.capacity.setValue(50);
    component.form.controls.company.setValue(COMPANY);
    expect(component.form.controls.capacity.value).toBe(50);
  });

  it('marks each missing field invalid and ties it to its announced error', async () => {
    fill({ company: null, expiresOn: null });
    await submit();
    await fixture.whenStable();
    for (const field of ['company', 'expires']) {
      const input = element.querySelector(`#company-code-${field}`)!;
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe(`company-code-${field}-error`);
      expect(element.querySelector(`#company-code-${field}-error`)?.getAttribute('role')).toBe('alert');
    }
  });

  it('marks the expiry date required before anything is submitted', () => {
    const input = element.querySelector('#company-code-expires')!;
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(element.querySelector('label[for="company-code-expires"]')?.textContent).toContain('*');
    expect(element.querySelector('#company-code-expires-error')).toBeNull();
  });

  it('hands the new row back when closed after issuing, and nothing when cancelled', async () => {
    component.close();
    expect(ref.close).toHaveBeenLastCalledWith(undefined);

    const row = { uid: 'c1', companyName: 'Example Corp' };
    events.createCompanyCode.mockReturnValue(of({ companyName: 'Example Corp', code: CODE, row }));
    fill();
    await submit();
    component.close();
    expect(ref.close).toHaveBeenLastCalledWith(row);
  });

  it('says the search failed instead of showing no match', async () => {
    events.searchCompanies.mockReturnValueOnce(of(null) as never);
    component.search({ query: 'Exa' });
    await fixture.whenStable();
    expect(element.querySelector('[data-testid="company-code-search-failed"]')).not.toBeNull();
  });

  it('sends once while a request is in flight, with the date as picked', async () => {
    events.createCompanyCode.mockReturnValue(new Subject());
    fill();
    await submit();
    await submit();
    expect(events.createCompanyCode).toHaveBeenCalledTimes(1);
    expect(events.createCompanyCode).toHaveBeenCalledWith(
      'acme',
      'evt-1',
      { companyUid: COMPANY.uid, companyName: 'Example Corp', method: 'percent', value: 100, capacity: 5, expiresOn: '2027-03-31' },
      expect.stringMatching(/^[A-Za-z0-9-]{16,64}$/)
    );
  });

  it('keeps the key for a retry and takes a new one when the request changes', async () => {
    events.createCompanyCode.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    fill();
    await submit();
    await submit();
    fill({ capacity: 6 });
    await submit();
    expect(sentKey(1)).toBe(sentKey(0));
    expect(sentKey(2)).not.toBe(sentKey(0));
    expect(element.querySelector('[data-testid="company-code-error"]')?.textContent).toContain("We couldn't reach the registration system.");
  });

  it('says the person may not issue codes on a 403', async () => {
    events.createCompanyCode.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    fill();
    await submit();
    expect(element.querySelector('[data-testid="company-code-error"]')?.textContent).toContain("You don't have permission to issue codes for this event.");
  });

  it('shows the code once, masked from replay, and copies it', async () => {
    events.createCompanyCode.mockReturnValue(of({ companyName: 'Example Corp', code: CODE }));
    fill();
    await submit();
    const value = element.querySelector('[data-testid="company-code-value"]')!;
    expect(value.textContent?.trim()).toBe(CODE);
    expect(value.getAttribute('data-dd-privacy')).toBe('hidden');
    expect(element.querySelector('[data-testid="company-code-once-note"]')?.textContent).toContain("only the company's admins");
    expect(element.querySelector('form')).toBeNull();

    element.querySelector<HTMLButtonElement>('[data-testid="company-code-copy"] button')!.click();
    await fixture.whenStable();
    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(element.querySelector('[data-testid="company-code-copy"]')?.textContent).toContain('Copied');
  });

  it('marks every mandatory field required before anything is submitted', () => {
    for (const id of ['company-code-company', 'company-code-value-input', 'company-code-capacity', 'company-code-expires']) {
      expect(element.querySelector(`#${id}`)!.getAttribute('aria-required')).toBe('true');
    }
    const headings = Array.from(element.querySelectorAll('label, span.text-sm')).map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
    expect(headings).toEqual(expect.arrayContaining(['Company *', 'Discount *', 'Uses *', 'Expiry date *']));
    expect(component.form.controls.capacity.value).toBe(1);
  });

  it.each([
    ['2999-02-03', new Date(2999, 1, 3)],
    ['2000-02-03', null],
    [undefined, null],
  ])("starts the expiry from the event's last day %s only while it is ahead", (eventEndDate, expected) => {
    const config = TestBed.inject(DynamicDialogConfig);
    config.data = { foundationSlug: 'acme', eventId: 'evt-1', eventEndDate };
    const opened = TestBed.createComponent(CompanyCodeDialogComponent).componentInstance as any;

    expect(opened.form.controls.expiresOn.value).toEqual(expected);
  });

  describe('when the company already has a code (#7832)', () => {
    const EXISTING = {
      uid: 'c1',
      companyUid: COMPANY.uid,
      companyName: 'Example Corp',
      method: 'percent',
      value: 100,
      currency: '',
      capacity: 10,
      used: 4,
      expiresOn: '2999-03-31',
      addsUses: true,
    };
    const open = async (codes: unknown[], eventEndDate?: string, eventTimezone?: string) => {
      TestBed.inject(DynamicDialogConfig).data = { foundationSlug: 'acme', eventId: 'evt-1', codes, eventEndDate, eventTimezone };
      fixture = TestBed.createComponent(CompanyCodeDialogComponent);
      component = fixture.componentInstance;
      element = fixture.nativeElement;
      component.form.controls.company.setValue(COMPANY);
      await fixture.whenStable();
    };
    const byId = (id: string) => element.querySelector(`[data-testid="${id}"]`);

    it('offers to add uses instead of a second code, and sends the new total', async () => {
      const raised = { ...EXISTING, capacity: 15 };
      events.addCompanyCodeUses.mockReturnValue(of(raised));
      await open([EXISTING]);

      expect(byId('company-code-existing')?.textContent).toContain('4 of 10 used');
      expect(byId('company-code-method')).toBeNull();
      expect(byId('company-code-expires')).toBeNull();
      expect(byId('company-code-submit')?.textContent).toContain('Add uses to existing code');

      component.form.controls.capacity.setValue(5);
      await submit();
      expect(events.createCompanyCode).not.toHaveBeenCalled();
      expect(events.addCompanyCodeUses).toHaveBeenCalledWith('acme', 'evt-1', 'c1', 15, expect.stringMatching(/^[A-Za-z0-9-]{16,64}$/));
      expect(byId('company-code-added')?.textContent).toContain('15 uses');

      component.close();
      expect(ref.close).toHaveBeenLastCalledWith(raised);
    });

    it('keeps the key for a retry and says why uses could not be added', async () => {
      events.addCompanyCodeUses.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'code_expired' } })));
      await open([EXISTING]);
      await submit();
      await submit();

      expect(events.addCompanyCodeUses.mock.calls[1][4]).toBe(events.addCompanyCodeUses.mock.calls[0][4]);
      expect(byId('company-code-error')?.textContent).toContain('This code has expired');
    });

    it('does not take a total above the maximum', async () => {
      await open([{ ...EXISTING, capacity: 32767 }]);
      component.form.controls.capacity.setValue(1);
      await submit();
      expect(events.addCompanyCodeUses).not.toHaveBeenCalled();
    });

    it.each([
      ['the service cannot add uses yet', { addsUses: undefined }],
      ['the code has expired', { expiresOn: '2000-01-01' }],
    ])('refuses a second code when %s', async (_name, overrides) => {
      await open([{ ...EXISTING, ...overrides }]);

      expect(byId('company-code-blocked')).not.toBeNull();
      expect(byId('company-code-submit')).toBeNull();
      await submit();
      expect(events.createCompanyCode).not.toHaveBeenCalled();
      expect(events.addCompanyCodeUses).not.toHaveBeenCalled();
    });

    it('issues as before for a company without a code', async () => {
      await open([{ ...EXISTING, companyUid: 'another' }]);

      expect(byId('company-code-existing')).toBeNull();
      expect(byId('company-code-method')).not.toBeNull();
    });

    describe('and the service can extend it (#7866)', () => {
      const EXPIRED = { ...EXISTING, expiresOn: '2000-01-01', extendsExpiry: true };
      const pick = () => component.form.controls.newExpiry.setValue(new Date(3000, 0, 15));
      const extended = { ...EXPIRED, expiresOn: '3000-01-15' };
      const error = () => byId('company-code-error')?.textContent;

      it('extends an expired code before adding uses, each with its own key', async () => {
        events.extendCompanyCodeExpiry.mockReturnValue(of(extended));
        events.addCompanyCodeUses.mockReturnValue(of({ ...extended, capacity: 15 }));
        await open([EXPIRED]);

        expect(byId('company-code-existing')?.textContent).toContain('expired Jan 1, 2000');
        expect(byId('company-code-submit')?.textContent).toContain('Update existing code');
        pick();
        component.form.controls.capacity.setValue(5);
        await submit();

        expect(events.extendCompanyCodeExpiry).toHaveBeenCalledWith('acme', 'evt-1', 'c1', '3000-01-15', expect.any(String));
        expect(events.addCompanyCodeUses).toHaveBeenCalledWith('acme', 'evt-1', 'c1', 15, expect.any(String));
        expect(events.addCompanyCodeUses.mock.calls[0][4]).not.toBe(events.extendCompanyCodeExpiry.mock.calls[0][4]);
        expect(byId('company-code-added')?.textContent).toContain('expires on Jan 15, 3000');
        expect(byId('company-code-added')?.textContent).toContain('15 uses');
      });

      it('extends alone when the service cannot add uses', async () => {
        events.extendCompanyCodeExpiry.mockReturnValue(of(extended));
        await open([{ ...EXPIRED, addsUses: undefined }]);

        expect(byId('company-code-capacity')).toBeNull();
        expect(byId('company-code-submit')?.textContent).toContain('Extend expiry');
        pick();
        await submit();

        expect(events.addCompanyCodeUses).not.toHaveBeenCalled();
        component.close();
        expect(ref.close).toHaveBeenLastCalledWith(extended);
      });

      it.each([
        ['nothing to change', null, 'Enter uses to add, pick a new expiry date, or both.'],
        ['uses for an expired code without a date', 5, 'This code has expired. Pick a new expiry date to add uses.'],
      ])('sends nothing for %s', async (_name, uses, message) => {
        await open([EXPIRED]);
        component.form.controls.capacity.setValue(uses);
        await submit();

        expect(error()).toContain(message);
        expect(events.extendCompanyCodeExpiry).not.toHaveBeenCalled();
        expect(events.addCompanyCodeUses).not.toHaveBeenCalled();
      });

      it('says the date moved when uses then fail, and retries only the uses with the same key', async () => {
        events.extendCompanyCodeExpiry.mockReturnValue(of(extended));
        events.addCompanyCodeUses.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
        await open([EXPIRED]);
        pick();
        component.form.controls.capacity.setValue(5);
        await submit();

        expect(error()).toContain("The code now expires on Jan 15, 3000. Uses weren't added.");
        await submit();
        expect(events.extendCompanyCodeExpiry).toHaveBeenCalledTimes(1);
        expect(events.addCompanyCodeUses).toHaveBeenCalledTimes(2);
        expect(events.addCompanyCodeUses.mock.calls[1][4]).toBe(events.addCompanyCodeUses.mock.calls[0][4]);
        component.close();
        expect(ref.close).toHaveBeenLastCalledWith(extended);
      });

      it('does not add the uses twice when their answer was lost and the retry moves the date too', async () => {
        events.addCompanyCodeUses.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
        // The extension answers with the record as it is now: the uses did land.
        events.extendCompanyCodeExpiry.mockReturnValue(of({ ...extended, capacity: 15 }));
        await open([{ ...EXISTING, extendsExpiry: true }]);
        component.form.controls.capacity.setValue(5);
        await submit();
        pick();
        await submit();

        expect(events.addCompanyCodeUses.mock.calls[1][3]).toBe(15);
        expect(events.addCompanyCodeUses.mock.calls[1][4]).toBe(events.addCompanyCodeUses.mock.calls[0][4]);
      });

      it('keeps the total through a later refusal, and checks the maximum against it', async () => {
        const answer = (status: number) => throwError(() => new HttpErrorResponse({ status }));
        events.addCompanyCodeUses.mockReturnValueOnce(answer(503)).mockReturnValue(answer(429));
        events.extendCompanyCodeExpiry.mockReturnValue(of({ ...extended, capacity: 32767 }));
        await open([{ ...EXISTING, capacity: 32762, extendsExpiry: true }]);
        component.form.controls.capacity.setValue(5);
        await submit();
        pick();
        await submit();
        await submit();

        expect(events.addCompanyCodeUses.mock.calls.map((call) => call[3])).toEqual([32767, 32767, 32767]);
      });

      it('says why the date could not move, and adds no uses', async () => {
        events.extendCompanyCodeExpiry.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'expiry_after_event_end' } })));
        await open([EXPIRED]);
        pick();
        component.form.controls.capacity.setValue(5);
        await submit();

        expect(error()).toContain("The code can't expire after the event ends.");
        expect(events.addCompanyCodeUses).not.toHaveBeenCalled();
      });

      it("offers a new date on the event's last day where it is held, whatever the day here", async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2027-03-02T02:00:00Z'));
        try {
          await open([{ ...EXPIRED, expiresOn: '2027-02-20' }], '2027-03-01', 'America/Los_Angeles');
          expect(byId('company-code-new-expiry')).not.toBeNull();
          expect(component.minExpiry()).toEqual(new Date(2027, 2, 1));
        } finally {
          vi.useRealTimers();
        }
      });

      it('asks for a new date before adding uses to a code that expired yesterday where the event is held', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2027-03-02T12:00:00Z'));
        try {
          await open([{ ...EXPIRED, expiresOn: '2027-03-01' }], '2027-03-10', 'UTC');
          component.form.controls.capacity.setValue(5);
          await submit();

          expect(error()).toContain('This code has expired. Pick a new expiry date to add uses.');
          expect(events.addCompanyCodeUses).not.toHaveBeenCalled();
        } finally {
          vi.useRealTimers();
        }
      });

      it('offers no new date once the code already lasts to the end of the event', async () => {
        await open([{ ...EXISTING, extendsExpiry: true }], '2999-03-31');

        expect(byId('company-code-new-expiry')).toBeNull();
        expect(byId('company-code-submit')?.textContent).toContain('Add uses to existing code');
      });
    });

    describe('and the create is refused for it (#7866)', () => {
      const refuse = () =>
        events.createCompanyCode.mockReturnValue(
          throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'company_code_exists', codeUid: 'c1' } }))
        );

      it('switches to the code the service named', async () => {
        refuse();
        events.getCompanyCodes.mockReturnValue(of({ codes: [EXISTING] }));
        await open([]);
        component.form.patchValue({ value: 100, capacity: 5, expiresOn: new Date(2999, 2, 31) });
        await submit();

        expect(byId('company-code-existing')?.textContent).toContain('4 of 10 used');
        expect(byId('company-code-submit')?.textContent).toContain('Add uses to existing code');
        expect(component.form.controls.capacity.value).toBe(1);
      });

      it.each([
        ['it is not listed yet', () => of({ codes: [] })],
        ['the list cannot be read', () => throwError(() => new HttpErrorResponse({ status: 503 }))],
      ])('asks to try again when %s', async (_name, list) => {
        refuse();
        events.getCompanyCodes.mockReturnValue(list());
        await open([]);
        component.form.patchValue({ value: 100, capacity: 5, expiresOn: new Date(2999, 2, 31) });
        await submit();

        expect(byId('company-code-error')?.textContent).toContain('This company already has a code for this event. Try again shortly.');
        expect(byId('company-code-method')).not.toBeNull();
      });
    });
  });
});
