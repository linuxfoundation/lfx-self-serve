// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DIALOG_DATA } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { DashboardMetricCard, OrgOverviewCardDrawerData } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { OrgOverviewCardDrawerComponent } from './org-overview-card-drawer.component';

const CARD: DashboardMetricCard = {
  title: 'Event Speakers',
  icon: 'fa-light fa-microphone',
  value: '12',
  subtitle: 'Past 2 years',
  tooltipText: 'Distinct people who spoke at an event.',
  chartType: 'bar',
  chartCaption: 'Last 12 months',
  chartData: { labels: ['Jan', 'Feb'], datasets: [{ data: [3, 9] }] },
};

function render(overrides: Partial<OrgOverviewCardDrawerData> = {}) {
  const data: OrgOverviewCardDrawerData = {
    card: CARD,
    link: { commands: ['/company', 'acme', 'events'], queryParams: { tab: 'past', status: 'speaker-accepted' } },
    footerLabel: 'View past events',
    note: 'The Events page lists events, not people.',
    ...overrides,
  };
  TestBed.configureTestingModule({
    imports: [OrgOverviewCardDrawerComponent],
    providers: [provideNoopAnimations(), provideRouter([]), { provide: DIALOG_DATA, useValue: data }],
  });
  const fixture = TestBed.createComponent(OrgOverviewCardDrawerComponent);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('OrgOverviewCardDrawerComponent', () => {
  it('shows the card number, what it counts and the monthly breakdown', () => {
    const el = render();

    expect(el.querySelector('[data-testid="org-overview-card-drawer-value"]')?.textContent).toContain('12');
    expect(el.querySelector('[data-testid="org-overview-card-drawer-definition"]')?.textContent).toContain('Distinct people who spoke');
    const rows = Array.from(el.querySelectorAll('[data-testid="org-overview-card-drawer-month"]')).map((row) =>
      Array.from(row.querySelectorAll('span')).map((span) => span.textContent?.trim())
    );
    expect(rows).toEqual([
      ['Jan', '3'],
      ['Feb', '9'],
    ]);
  });

  it('links the footer to the full page, with its tab and filter', () => {
    const link = render().querySelector<HTMLAnchorElement>('[data-testid="org-overview-card-drawer-link"]');

    expect(link?.textContent).toContain('View past events');
    expect(link?.getAttribute('href')).toBe('/company/acme/events?tab=past&status=speaker-accepted');
  });

  it('omits the link where the card has none in this view', () => {
    expect(render({ link: null }).querySelector('[data-testid="org-overview-card-drawer-link"]')).toBeNull();
  });

  it('shows the note on why the page differs, and omits it when there is none', () => {
    expect(render().querySelector('[data-testid="org-overview-card-drawer-note"]')?.textContent).toContain('lists events, not people');
    TestBed.resetTestingModule();
    expect(render({ note: null }).querySelector('[data-testid="org-overview-card-drawer-note"]')).toBeNull();
  });

  it('omits the monthly breakdown for a stat-only card', () => {
    const el = render({ card: { ...CARD, hideChart: true } });

    expect(el.querySelector('[data-testid="org-overview-card-drawer-months"]')).toBeNull();
  });
});
