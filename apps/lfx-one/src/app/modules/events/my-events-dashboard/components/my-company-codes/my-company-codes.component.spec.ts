// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { MyCompanyCodeList } from '@lfx-one/shared/interfaces';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MyCompanyCodesComponent } from './my-company-codes.component';

const PATH = '/events/example-summit-2027/register?code=LFX-MOCKCODE';
const LIST: MyCompanyCodeList = {
  codes: [
    {
      eventUid: 'Uid1',
      eventName: 'Example Summit 2027',
      startDate: '2027-04-01',
      companyName: 'Acme Corp',
      discount: { method: 'percent', value: 100 },
      expiresOn: '2027-03-01',
      registerPath: PATH,
    },
  ],
};

async function render(answer: Observable<MyCompanyCodeList> = of(LIST), flag = true) {
  const events = { getMyCompanyCodes: vi.fn(() => answer) };
  TestBed.configureTestingModule({
    imports: [MyCompanyCodesComponent],
    providers: [
      { provide: EventsService, useValue: events },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(flag) } },
    ],
  });
  const fixture = TestBed.createComponent(MyCompanyCodesComponent);
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement;
  const find = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  return { fixture, root, find, events };
}

describe('MyCompanyCodesComponent', () => {
  it('shows a card per shared code and opens register with the code, which is in no link', async () => {
    const { fixture, root, find } = await render();
    const navigate = vi.fn();
    (fixture.componentInstance as unknown as { navigate: (path: string) => void }).navigate = navigate;
    const text = root.textContent!.replace(/\s+/g, ' ');

    expect(text).toContain('Codes for you');
    expect(text).toContain('Free ticket');
    expect(text).toContain('From Acme Corp · expires Mar 1, 2027');
    expect(root.innerHTML).not.toContain('LFX-MOCKCODE');

    find('my-company-code-register')!.querySelector('button')!.click();
    expect(navigate).toHaveBeenCalledWith(PATH);
  });

  it.each([
    ['there is no code', () => of({ codes: [] })],
    ['the route answers 404', () => throwError(() => new HttpErrorResponse({ status: 404 }))],
  ])('shows nothing when %s', async (_case, answer) => {
    const { find } = await render(answer());

    expect(find('my-company-codes')).toBeNull();
  });

  it('asks for nothing with the flag off', async () => {
    const { find, events } = await render(of(LIST), false);

    expect(find('my-company-codes')).toBeNull();
    expect(events.getMyCompanyCodes).not.toHaveBeenCalled();
  });
});
