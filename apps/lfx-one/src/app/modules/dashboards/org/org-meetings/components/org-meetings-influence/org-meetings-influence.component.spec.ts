// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrgInfluenceRow } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { OrgLensMeetingsService } from '@services/org-lens-meetings.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { OrgMeetingsInfluenceComponent } from './org-meetings-influence.component';

const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function row(overrides: Partial<OrgInfluenceRow> = {}): OrgInfluenceRow {
  return {
    project: 'Kubernetes',
    projectSlug: 'kubernetes',
    ecosystemInfluence: 42,
    displayedInfluence: 40,
    band: 'contributing',
    rankLabel: '#2 of 15',
    rankTotalAll: 100,
    fromAttendancePct: 20,
    deltaLabel: '+5.2%',
    deltaDirection: 'up',
    breakdown: [
      { label: 'Meeting Attendance', pct: 20 },
      { label: 'Collaboration Activity', pct: 80 },
    ],
    ...overrides,
  };
}

async function render(rows: OrgInfluenceRow[], options: { cdp?: boolean } = {}): Promise<ComponentFixture<OrgMeetingsInfluenceComponent>> {
  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [OrgMeetingsInfluenceComponent],
    providers: [
      provideRouter([]),
      {
        provide: AccountContextService,
        useValue: { selectedAccount: signal({ accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1' }) },
      },
      { provide: OrgLensMeetingsService, useValue: { getInfluenceRows: () => of(rows) } },
      { provide: OrgLensNavigationService, useValue: { orgLensLink: (page: string, slug: string) => ['/company', 'acme', page, slug] } },
    ],
  }).compileComponents();

  if (options.cdp) {
    const context = TestBed.inject(CdpCompanyContextService);
    context.enter(CDP_ID);
    context.settle(CDP_ID, { state: 'ok', company: { cdpId: CDP_ID, name: 'Solo Co', lastActiveMonth: '2026-11', creditEligible: true }, sections: [] });
  }

  const fixture = TestBed.createComponent(OrgMeetingsInfluenceComponent);
  fixture.componentRef.setInput('timeRange', 'past365d');
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function el(fixture: ComponentFixture<OrgMeetingsInfluenceComponent>, testId: string): HTMLElement | null {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

describe('OrgMeetingsInfluenceComponent', () => {
  it('reads "Not available" in the rank cell of a company whose rank is not measured, never a blank cell', async () => {
    const fixture = await render([row({ rankLabel: null, rankTotalAll: null })], { cdp: true });

    expect(el(fixture, 'org-meetings-influence-row-kubernetes-rank')?.textContent?.trim()).toBe('Not available');
  });

  it('shows an account company its rank as the server labelled it, and a blank label as blank', async () => {
    const ranked = await render([row()]);
    expect(el(ranked, 'org-meetings-influence-row-kubernetes-rank')?.textContent?.trim()).toBe('#2 of 15');

    const blank = await render([row({ rankLabel: '' })]);
    expect(el(blank, 'org-meetings-influence-row-kubernetes-rank')?.textContent?.trim()).toBe('');
  });

  it('shows a measure with no share as "Not available", ordered after the measured ones, never as 0%', async () => {
    const fixture = await render(
      [
        row({
          breakdown: [
            { label: 'Event Sponsorships', pct: null },
            { label: 'Collaboration Activity', pct: 80 },
            { label: 'Meeting Attendance', pct: 20 },
          ],
        }),
      ],
      { cdp: true }
    );

    el(fixture, 'org-meetings-influence-row-kubernetes-caret')!.click();
    fixture.detectChanges();

    const detail = el(fixture, 'org-meetings-influence-row-kubernetes-detail')!;
    expect(el(fixture, 'org-meetings-influence-row-kubernetes-measure-not-available')?.textContent?.trim()).toBe('Not available');
    expect(detail.textContent).not.toMatch(/(^|[^\d.])0%/);
    expect(detail.textContent).toMatch(/Collaboration Activity[\s\S]*Meeting Attendance[\s\S]*Event Sponsorships/);
    expect(el(fixture, 'org-meetings-influence-row-kubernetes-unmeasured-note')).not.toBeNull();
  });

  it('opens no project page from a CDP company row, which has none, and keeps the link for an account company', async () => {
    const cdp = await render([row({ rankLabel: null })], { cdp: true });
    expect(el(cdp, 'org-meetings-influence-row-kubernetes')?.querySelector('a')).toBeNull();

    const account = await render([row()]);
    expect(el(account, 'org-meetings-influence-row-kubernetes')?.querySelector('a')?.getAttribute('href')).toBe('/company/acme/projects/kubernetes');
  });
});
