// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Account, OrgLensFoundationRow, OrgLensFoundationsAndProjectsResponse, OrgLensMeetingTypeCounts } from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensFoundationsService } from '@services/org-lens-foundations.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { MessageService } from 'primeng/api';
import { NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingsPanelComponent } from '../../../components/org-overview-foundations-and-projects/components/tile-panels/meetings-panel.component';
import { OrgMeetingsThisWeekComponent } from './org-meetings-this-week.component';

const ACCOUNT: Account = { accountId: 'acc-1', accountName: 'Acme Motors', membershipTier: '', uid: 'org-uid-1' };

function counts(technical: number, other: number): OrgLensMeetingTypeCounts {
  return { total: technical + other, board: 0, technical, marketing: 0, workingGroup: 0, other };
}

/** `perFoundation[i]` meetings on foundation `f<i>`, one of them technical. */
function response(perFoundation: number[]): OrgLensFoundationsAndProjectsResponse {
  const total = perFoundation.reduce((sum, n) => sum + n, 0);
  return {
    accountId: 'acc-1',
    accountName: 'Acme Motors',
    membership: { available: true },
    statStrip: {
      foundations: { total: 0, breakdown: {} },
      projects: { total: 0, leading: 0, contributing: 0, participating: 0, silent: 0 },
      meetingsThisWeek: counts(perFoundation.length, total - perFoundation.length),
    },
    rows: perFoundation.map(
      (n, i) =>
        ({
          foundationId: `f${i}`,
          foundationSlug: `f${i}`,
          foundationName: `Foundation ${i}`,
          foundationLogoUrl: null,
          meetingsThisWeek: counts(1, n - 1),
          projects: [],
        }) as unknown as OrgLensFoundationRow
    ),
  } as OrgLensFoundationsAndProjectsResponse;
}

describe('OrgMeetingsThisWeekComponent', () => {
  let account: WritableSignal<Account>;
  let closed: Subject<void>;
  let close: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let read: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    account = signal(ACCOUNT);
    closed = new Subject<void>();
    close = vi.fn();
    open = vi.fn(() => ({ closed, close }));
  });

  async function render(answer: () => Observable<OrgLensFoundationsAndProjectsResponse>): Promise<ComponentFixture<OrgMeetingsThisWeekComponent>> {
    read = vi.fn(answer);
    await TestBed.configureTestingModule({
      imports: [OrgMeetingsThisWeekComponent],
      providers: [
        provideRouter([]),
        MessageService,
        { provide: AccountContextService, useValue: { selectedAccount: account } },
        { provide: OrgLensFoundationsService, useValue: { getFoundationsAndProjects: read } },
        { provide: UiDrawerService, useValue: { open } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(OrgMeetingsThisWeekComponent);
    await settle(fixture);
    return fixture;
  }

  async function settle(fixture: ComponentFixture<OrgMeetingsThisWeekComponent>): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function el(fixture: ComponentFixture<OrgMeetingsThisWeekComponent>, testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  it("shows the week's total, its types and each foundation, busiest first, read by the org uid", async () => {
    const fixture = await render(() => of(response([2, 5])));

    expect(read).toHaveBeenCalledExactlyOnceWith('org-uid-1');
    expect(el(fixture, 'org-meetings-this-week-total')?.textContent).toBe('7');
    expect(el(fixture, 'org-meetings-this-week-types')?.textContent).toBe('Technical (2), Other (5)');
    const rows = [...el(fixture, 'org-meetings-this-week-list')!.querySelectorAll('li')].map((li) => li.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(/Foundation 1[\s\S]*1 Technical · 4 Other[\s\S]*5/);
    expect(el(fixture, 'org-meetings-this-week-view-all')).toBeNull();
  });

  it('lists five foundations and opens the panel with all of them, and no footer link to this same page', async () => {
    const data = response([1, 2, 3, 4, 5, 6]);
    const fixture = await render(() => of(data));

    expect(el(fixture, 'org-meetings-this-week-list')!.querySelectorAll('li')).toHaveLength(5);
    const viewAll = el(fixture, 'org-meetings-this-week-view-all')!;
    expect(viewAll.textContent?.trim()).toBe('View all 6 foundations');
    viewAll.click();
    el(fixture, 'org-meetings-this-week-card')!.click();

    expect(open).toHaveBeenCalledTimes(2);
    for (const [panel, config] of open.mock.calls) {
      expect(panel).toBe(MeetingsPanelComponent);
      expect(config.data).toMatchObject({ companyName: 'Acme Motors', rows: data.rows, strip: data.statStrip, footerLink: null });
    }
  });

  it('closes the panel when the company changes and when the section is destroyed', async () => {
    const fixture = await render(() => of(response([1])));

    el(fixture, 'org-meetings-this-week-card')!.click();
    expect(close).not.toHaveBeenCalled();
    account.set({ ...ACCOUNT, uid: 'org-uid-2' });
    await settle(fixture);
    expect(close).toHaveBeenCalledTimes(1);

    el(fixture, 'org-meetings-this-week-card')!.click();
    fixture.destroy();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('says so when nothing is scheduled, with nothing to open', async () => {
    const fixture = await render(() => of(response([])));

    expect(el(fixture, 'org-meetings-this-week-none')?.textContent).toMatch(/0\s*No meetings scheduled this week/);
    expect(el(fixture, 'org-meetings-this-week-card')).toBeNull();
    expect(el(fixture, 'org-meetings-this-week-list')).toBeNull();
  });

  it('shows a failed load as failed, not as zero, and Retry reads again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    const fixture = await render(() => (fail ? throwError(() => new Error('down')) : of(response([3]))));

    expect(el(fixture, 'org-meetings-this-week-total')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('could not be loaded');

    fail = false;
    const retry = [...fixture.nativeElement.querySelectorAll('button')].find((b: HTMLButtonElement) => b.textContent?.includes('Retry')) as HTMLButtonElement;
    retry.click();
    await settle(fixture);
    expect(el(fixture, 'org-meetings-this-week-total')?.textContent).toBe('3');
  });

  it('shows a skeleton while loading', async () => {
    const fixture = await render(() => NEVER);

    expect(el(fixture, 'org-meetings-this-week-loading')).not.toBeNull();
    expect(el(fixture, 'org-meetings-this-week-total')).toBeNull();
  });

  it('renders and reads nothing until the org uid is known', async () => {
    account.set({ ...ACCOUNT, uid: undefined } as Account);
    const fixture = await render(() => of(response([1])));

    expect(read).not.toHaveBeenCalled();
    expect(el(fixture, 'org-meetings-this-week')).toBeNull();
  });
});
