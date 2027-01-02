// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensMeetingsService } from '@services/org-lens-meetings.service';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { OrgMeetingsSpendBreakdownComponent } from './org-meetings-spend-breakdown.component';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

async function render(options: { cdp?: boolean } = {}): Promise<ComponentFixture<OrgMeetingsSpendBreakdownComponent>> {
  const segments = [{ label: 'CNCF', pct: 100, count: 10 }];
  await TestBed.configureTestingModule({
    imports: [OrgMeetingsSpendBreakdownComponent],
    providers: [
      provideRouter([]),
      MessageService,
      {
        provide: AccountContextService,
        useValue: { selectedAccount: signal({ accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1' }) },
      },
      { provide: OrgLensMeetingsService, useValue: { getSpendBreakdown: () => of({ byFoundation: segments, byProject: [], byMeetingType: [], byRole: [] }) } },
    ],
  }).compileComponents();
  if (options.cdp) {
    const context = TestBed.inject(CdpCompanyContextService);
    context.enter(CDP_ID);
    context.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: true }, sections: [] });
  }
  const fixture = TestBed.createComponent(OrgMeetingsSpendBreakdownComponent);
  fixture.componentRef.setInput('timeRange', 'past365d');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function titleTooltip(fixture: ComponentFixture<OrgMeetingsSpendBreakdownComponent>): string {
  return fixture.debugElement.query(By.css('h2 button')).injector.get(UiTooltipDirective).text();
}

describe('OrgMeetingsSpendBreakdownComponent coverage note', () => {
  it('is on the section title, not in the page, and names the company and the selected period', async () => {
    const fixture = await render();

    expect(fixture.nativeElement.textContent).toContain('Where your people spend time');
    expect(fixture.nativeElement.textContent).not.toContain('Percentages are shares');
    expect(titleTooltip(fixture)).toBe(
      'Percentages are shares of meeting attendance by Acme Motors employees, past 365 days. ' +
        'Only meetings scheduled in LFX are counted; communities that run meetings elsewhere (for example, Kubernetes) are not included.'
    );

    fixture.componentRef.setInput('timeRange', 'past90d');
    fixture.detectChanges();
    expect(titleTooltip(fixture)).toContain('employees, past 90 days.');
  });

  it("does not call a CDP company's people its employees", async () => {
    expect(titleTooltip(await render({ cdp: true }))).toContain('by Solo Co people, past 365 days.');
  });
});
