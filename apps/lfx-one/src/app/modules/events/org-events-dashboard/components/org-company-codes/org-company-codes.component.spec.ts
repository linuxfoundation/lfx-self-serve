// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { OrgCompanyCodeList, OrgCompanyCodeRow } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OrgCompanyCodesComponent } from './org-company-codes.component';

const ORG = '0014100000AcmeAAAA';
const SECRET = 'LFX-SECRETSECRET1';

const ROW: OrgCompanyCodeRow = {
  uid: '0b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b',
  eventName: 'Example Summit 2027',
  eventSlug: 'example-summit-2027',
  method: 'percent',
  value: 100,
  currency: '',
  capacity: 5,
  used: 2,
  expiresOn: '2027-03-31',
  active: true,
};

const refused = (status: number) => throwError(() => new HttpErrorResponse({ status }));

async function render({
  list = of({ codes: [ROW] }) as Observable<OrgCompanyCodeList>,
  reveal = of({ code: SECRET }) as Observable<{ code: string }>,
  flag = true,
  admin = true,
} = {}) {
  const events = { getOrgCompanyCodes: vi.fn(() => list), getOrgCompanyCode: vi.fn(() => reveal) };
  TestBed.configureTestingModule({
    imports: [OrgCompanyCodesComponent],
    providers: [
      { provide: EventsService, useValue: events },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(flag) } },
      { provide: OrgEditAccessService, useValue: { canEditSelected: signal(admin) } },
    ],
  });
  const fixture = TestBed.createComponent(OrgCompanyCodesComponent);
  fixture.componentRef.setInput('orgUid', ORG);
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const find = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  const click = async (testId: string) => {
    find(testId)!.querySelector('button')!.click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { fixture, root, find, click, events };
}

describe('OrgCompanyCodesComponent', () => {
  const writeText = vi.fn();

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal('ClipboardItem', undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['the flag is off', { flag: false }],
    ['the caller is not an admin', { admin: false }],
  ])('asks for nothing and shows nothing when %s', async (_case, options) => {
    const { find, events } = await render(options);

    expect(find('org-company-codes')).toBeNull();
    expect(events.getOrgCompanyCodes).not.toHaveBeenCalled();
  });

  it.each([403, 404])('shows nothing when the list answers %i', async (status) => {
    const { find } = await render({ list: refused(status) });

    expect(find('org-company-codes')).toBeNull();
  });

  it('shows loading while the list is on its way', async () => {
    const { find } = await render({ list: NEVER });

    expect(find('org-company-codes-loading')).not.toBeNull();
  });

  it('says so when the company has no codes', async () => {
    const { find } = await render({ list: of({ codes: [] }) });

    expect(find('org-company-codes-empty')!.textContent).toContain('Your company has no event codes yet.');
  });

  it('reports a failed list as an alert and reads again on retry', async () => {
    const { find, click, events } = await render({ list: refused(503) });

    expect(find('org-company-codes-error')!.getAttribute('role')).toBe('alert');
    expect(find('org-company-codes-error')!.textContent).toContain("We couldn't load your codes. Try again.");

    await click('org-company-codes-retry');

    expect(events.getOrgCompanyCodes).toHaveBeenCalledTimes(2);
  });

  it('lists the event, discount, uses and expiry, and no code', async () => {
    const { find, root, events } = await render();
    const row = find('org-company-codes-row')!.textContent!;

    expect(row).toContain('Example Summit 2027');
    expect(row).toContain('100% off');
    expect(row).toContain('2 of 5 used');
    expect(row).toContain('Mar 31, 2027');
    expect(root.innerHTML).not.toContain(SECRET);
    expect(events.getOrgCompanyCode).not.toHaveBeenCalled();
  });

  it('offers no copy of a code that is no longer active', async () => {
    const { find } = await render({ list: of({ codes: [{ ...ROW, active: false }] }) });

    expect(find('org-company-codes-inactive')!.textContent).toContain('No longer active');
    expect(find('org-company-codes-copy-code')).toBeNull();
    expect(find('org-company-codes-copy-link')).toBeNull();
  });

  it('copies the code without putting it on the page', async () => {
    const { click, root, events } = await render();

    await click('org-company-codes-copy-code');

    expect(events.getOrgCompanyCode).toHaveBeenCalledWith(ORG, ROW.uid);
    expect(writeText).toHaveBeenCalledWith(SECRET);
    expect(root.textContent).toContain('Code copied.');
    expect(root.innerHTML).not.toContain(SECRET);
  });

  it('copies a register link that carries the code', async () => {
    const { click } = await render();

    await click('org-company-codes-copy-link');

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/events/example-summit-2027/register?code=${SECRET}`);
  });

  it('starts the clipboard write inside the click where ClipboardItem exists', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      'ClipboardItem',
      class {
        public constructor(public readonly items: Record<string, Promise<Blob>>) {}
      }
    );
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write, writeText } });
    const { find } = await render({ reveal: NEVER });

    find('org-company-codes-copy-code')!.querySelector('button')!.click();

    expect(write).toHaveBeenCalledTimes(1);
  });

  it.each([403, 404])('answers a reveal %i with the unavailable message, linked to the button', async (status) => {
    const { click, find } = await render({ reveal: refused(status) });

    await click('org-company-codes-copy-code');

    const error = find('org-company-codes-row-error')!;
    expect(error.textContent).toContain("This code isn't available to you.");
    expect(error.getAttribute('role')).toBe('alert');
    expect(find('org-company-codes-copy-code')!.querySelector('button')!.getAttribute('aria-describedby')).toBe(error.id);
    expect(writeText).not.toHaveBeenCalled();
  });

  it('shows the code, hidden from session replay, only when the clipboard refuses', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const { click, find } = await render();

    await click('org-company-codes-copy-code');

    const manual = find('org-company-codes-manual')!;
    expect((manual as HTMLInputElement).value).toBe(SECRET);
    expect((manual as HTMLInputElement).readOnly).toBe(true);
    expect(manual.getAttribute('aria-label')).toContain('Example Summit 2027');
    expect(manual.getAttribute('data-dd-privacy')).toBe('hidden');
    expect(manual.getAttribute('data-dd-action-name')).toBe('Company code value');
  });

  it('never writes a late answer for the company left behind', async () => {
    const late = new Subject<{ code: string }>();
    const { find, fixture, events } = await render();
    events.getOrgCompanyCode.mockReturnValueOnce(late);
    find('org-company-codes-copy-code')!.querySelector('button')!.click();

    fixture.componentRef.setInput('orgUid', '0014100000BetaAAAA');
    await fixture.whenStable();
    late.next({ code: SECRET });
    late.complete();
    await new Promise((resolve) => setTimeout(resolve));

    expect(writeText).not.toHaveBeenCalled();
    expect(find('org-company-codes-manual')).toBeNull();
  });

  it('drops a shown code when the company changes', async () => {
    writeText.mockRejectedValue(new Error('denied'));
    const { click, find, fixture } = await render();
    await click('org-company-codes-copy-code');

    fixture.componentRef.setInput('orgUid', '0014100000BetaAAAA');
    await fixture.whenStable();

    expect(find('org-company-codes-manual')).toBeNull();
  });

  describe('registering with a code (#7626)', () => {
    it('opens the register page with the code, which is in no link on this page', async () => {
      const { fixture, root, click } = await render();
      const navigate = vi.spyOn(fixture.componentInstance as any, 'navigate').mockImplementation(() => undefined);
      expect(root.innerHTML).not.toContain(SECRET);

      await click('org-company-codes-register');

      expect(navigate).toHaveBeenCalledWith(`${window.location.origin}/events/example-summit-2027/register?code=${SECRET}`);
      expect(root.innerHTML).not.toContain(SECRET);
    });

    it('goes nowhere and says so when the code cannot be read', async () => {
      const { fixture, find, click } = await render({ reveal: refused(403) });
      const navigate = vi.spyOn(fixture.componentInstance as any, 'navigate').mockImplementation(() => undefined);

      await click('org-company-codes-register');

      expect(navigate).not.toHaveBeenCalled();
      expect(find('org-company-codes-row-error')).not.toBeNull();
    });

    it('offers no register link for a code stored with an event ID the register page cannot open', async () => {
      const { find } = await render({ list: of({ codes: [{ ...ROW, eventSlug: 'lfmZSsBde09Nb7LMue' }] }) });

      expect(find('org-company-codes-copy-code')).not.toBeNull();
      expect(find('org-company-codes-register')).toBeNull();
      expect(find('org-company-codes-copy-link')).toBeNull();
    });
  });
});
