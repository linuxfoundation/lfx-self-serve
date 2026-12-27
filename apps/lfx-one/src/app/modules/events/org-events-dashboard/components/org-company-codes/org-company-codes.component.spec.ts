// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { OrgCompanyCodeList, OrgCompanyCodeRow } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { OrgCompanyCodesComponent } from './org-company-codes.component';

const ROW: OrgCompanyCodeRow = {
  uid: 'c1',
  eventName: 'Example Summit 2027',
  eventSlug: 'example-summit-2027',
  method: 'percent',
  value: 100,
  currency: '',
  capacity: 5,
  used: 2,
  expiresOn: '2027-03-31',
  active: true,
  codeHint: 'AB12',
};

const list = (codes: OrgCompanyCodeRow[]): Observable<OrgCompanyCodeList> => of({ codes, canShare: true, domains: ['example.com'] });
const refused = (status: number) => throwError(() => new HttpErrorResponse({ status }));

async function render({ answer = list([ROW]), flag = true } = {}) {
  const events = {
    getOrgCompanyCodes: vi.fn(() => answer),
    getOrgCompanyCode: vi.fn(() => of({ code: 'LFX-MOCKCODE' })),
    getOrgCompanyCodeShares: vi.fn(() => of({ shares: [] })),
  };
  TestBed.configureTestingModule({
    imports: [OrgCompanyCodesComponent],
    providers: [
      { provide: EventsService, useValue: events },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(flag) } },
      { provide: DialogService, useValue: { open: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(OrgCompanyCodesComponent);
  fixture.componentRef.setInput('orgUid', '0014100000AcmeAAAA');
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const find = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  return { fixture, root, find, events };
}

describe('OrgCompanyCodesComponent', () => {
  it('asks for nothing and shows nothing with the flag off', async () => {
    const { find, events } = await render({ flag: false });

    expect(find('org-company-codes')).toBeNull();
    expect(events.getOrgCompanyCodes).not.toHaveBeenCalled();
  });

  it.each([403, 404])('shows nothing when the list answers %i', async (status) => {
    const { find } = await render({ answer: refused(status) });

    expect(find('org-company-codes')).toBeNull();
  });

  it('stays hidden until the first answer', async () => {
    const { find } = await render({ answer: NEVER as Observable<OrgCompanyCodeList> });

    expect(find('org-company-codes')).toBeNull();
  });

  it('shows the empty note and the contact line', async () => {
    const empty = await render({ answer: list([]) });
    expect(empty.find('org-company-codes-empty')!.textContent).toContain('Your company has no event codes yet.');
    expect(empty.find('org-company-codes-contact')!.textContent).toContain('Need codes for another event? Contact LF Events');
  });

  it('reads again on retry after an outage', async () => {
    const { find, fixture, events } = await render({ answer: refused(503) });

    find('org-company-codes-retry')!.querySelector('button')!.click();
    await fixture.whenStable();

    expect(events.getOrgCompanyCodes).toHaveBeenCalledTimes(2);
  });

  it('offers Register a colleague for a code stored with the event ID', async () => {
    const { find } = await render({ answer: list([{ ...ROW, eventSlug: 'a0AMockEventId0001' }]) });

    expect(find('org-company-code-colleague')).not.toBeNull();
    expect(find('org-company-code-share')).not.toBeNull();
  });

  it('draws one card per code', async () => {
    const { root } = await render({ answer: list([ROW, { ...ROW, uid: 'c2' }]) });

    expect(root.querySelectorAll('[data-testid="org-company-code-card"]')).toHaveLength(2);
  });
});
