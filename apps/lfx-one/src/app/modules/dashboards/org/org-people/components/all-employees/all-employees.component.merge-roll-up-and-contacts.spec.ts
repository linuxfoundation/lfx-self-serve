// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { computed, PLATFORM_ID, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  ORG_CODE_CONTRIBUTIONS_DEFINITION,
  ORG_COMMITS_DEFINITION,
  ORG_MAIN_BRANCH_COMMITS_DEFINITION,
  ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE,
  ORG_ALL_EMPLOYEES_EMPTY,
  ORG_ALL_EMPLOYEES_ROLL_UP_EMPTY,
  ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE,
  ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE,
  ORG_PEOPLE_ROLL_UP_COUNT_NOTE,
  ORG_SCOPE_ROLL_UP_CAPTION_PHRASE,
} from '@lfx-one/shared/constants';
import type {
  OrgAllEmployeeCompanyEmailFilter,
  OrgAllEmployeeKeyContactFilter,
  OrgAllEmployeeRow,
  OrgAllEmployeesResponse,
  OrgCodeFilterValues,
  OrgCommitFilters,
  OrgLensRollUpCoverage,
  OrgLensOrgScope,
  OrgLensRowOrganization,
  OrgLensTimeRange,
  OrgScopeFilter,
  OrgTeamMembersFilter,
} from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { Tooltip } from 'primeng/tooltip';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { SYNTHETIC_ORG_NAME } from '../../../../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { AllEmployeesService } from '../../services/all-employees.service';
import { AllEmployeesComponent } from './all-employees.component';
import { ORG, OTHER_ORG, FILTERS, row, response } from './all-employees.spec-helper';

const ROLL_UP = 'family-001000000000000AAA';

const ACME: OrgLensRowOrganization = { accountId: '001000000000000AAA', name: 'Acme' };

const ACME_LABS: OrgLensRowOrganization = { accountId: '001000000000000BBB', name: 'Acme Labs' };

describe('AllEmployeesComponent — Snowflake and live merge in parallel', () => {
  let snowflake$: Subject<OrgAllEmployeesResponse>;
  let live$: Subject<OrgAllEmployeesResponse>;
  let fixture: ComponentFixture<AllEmployeesComponent>;
  let getDirectory: Mock<
    (
      orgUid: string,
      range: OrgLensTimeRange,
      filters: OrgCommitFilters,
      teamMembers: OrgTeamMembersFilter,
      orgScope: OrgScopeFilter
    ) => Observable<OrgAllEmployeesResponse>
  >;
  let getAllEmployees: Mock<
    (
      orgUid: string,
      range: OrgLensTimeRange,
      filters: OrgCommitFilters,
      teamMembers: OrgTeamMembersFilter,
      orgScope: OrgScopeFilter
    ) => Subject<OrgAllEmployeesResponse>
  >;
  let former$: Subject<OrgAllEmployeesResponse>;
  let getFormerEmployees: Mock<
    (
      orgUid: string,
      range: OrgLensTimeRange,
      filters: OrgCommitFilters,
      teamMembers: OrgTeamMembersFilter,
      orgScope: OrgScopeFilter
    ) => Observable<OrgAllEmployeesResponse>
  >;
  let selectedAccount: WritableSignal<{ uid: string; accountName: string }>;
  let orgScopeInfo: WritableSignal<OrgLensOrgScope | null>;

  const el = (): HTMLElement => fixture.nativeElement;
  const rowKeys = (): string[] =>
    [...el().querySelectorAll<HTMLElement>('[data-testid^="org-people-all-employees-row-"]')]
      .map((r) => r.dataset['testid'] ?? '')
      .filter(
        (id) => !id.endsWith('-name') && !id.endsWith('-detail-row') && !id.endsWith('-former') && !id.endsWith('-unclassified') && !id.endsWith('-company')
      );
  const formerTags = (): string[] => [...el().querySelectorAll<HTMLElement>('[data-testid$="-former"]')].map((tag) => tag.dataset['testid'] ?? '');
  const activeStat = (): string => el().querySelector('[data-testid="org-people-all-employees-stat-active"]')?.textContent ?? '';

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function mount(platformId: 'browser' | 'server', initialUrl = '/'): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [AllEmployeesComponent],
      providers: [
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: platformId },
        { provide: AccountContextService, useValue: { selectedAccount, isRollUp: computed(() => selectedAccount().uid.startsWith('family-')) } },
        { provide: AllEmployeesService, useValue: { getAllEmployees, getFormerEmployees, getEmployeeDetail: vi.fn() } },
        { provide: OrgPeopleDirectoryStateService, useValue: { getDirectory, invalidate: vi.fn() } },
        { provide: PersonDetailDrawerService, useValue: { open: vi.fn() } },
        { provide: OrgLensOrgScopeService, useValue: { current: orgScopeInfo, retryFailedRead: () => undefined, getOrgScope: vi.fn(() => of(null)) } },
      ],
    }).compileComponents();

    await TestBed.inject(Router).navigateByUrl(initialUrl);
    fixture = TestBed.createComponent(AllEmployeesComponent);
    await settle();
  }

  beforeEach(() => {
    snowflake$ = new Subject();
    live$ = new Subject();
    getDirectory = vi.fn(() => live$);
    getAllEmployees = vi.fn(() => snowflake$);
    former$ = new Subject();
    getFormerEmployees = vi.fn(() => former$);
    selectedAccount = signal({ uid: ORG, accountName: SYNTHETIC_ORG_NAME });
    orgScopeInfo = signal<OrgLensOrgScope | null>(null);
    // Failure paths log before falling back; keep the expected noise out of the test output.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('on the server', () => {
    beforeEach(async () => {
      await mount('server');
    });

    // Not observed holding SSR in prod, but the cause is not established, so the server render starts
    // no read; the browser starts them after hydration.
    it('requests neither the Snowflake roster, the live merge nor the former roster, and keeps the skeleton', () => {
      expect(getAllEmployees).not.toHaveBeenCalled();
      expect(getDirectory).not.toHaveBeenCalled();
      expect(getFormerEmployees).not.toHaveBeenCalled();
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
    });
  });

  describe('in the browser', () => {
    beforeEach(async () => {
      // These cases are about the current roster; the former roster answers empty at once.
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
    });

    it('requests the live merge without waiting for the Snowflake roster', () => {
      expect(getDirectory).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(live$.observed).toBe(true);
    });

    it('renders the Snowflake roster and stats while the live merge is still pending', async () => {
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 1 })], 1));
      snowflake$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(activeStat()).toContain('1');
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).toBeNull();
    });

    it('replaces the Snowflake rows with a live merge that carries the stored roster, without duplicating anyone', async () => {
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 1 })], 1));
      snowflake$.complete();
      await settle();

      live$.next(
        response(
          [row('p-1', 'Ada Lovelace', { commitsCount: 1 }), row('live-x', 'Grace Hopper', { sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 })],
          2
        )
      );
      live$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-live-x', 'org-people-all-employees-row-p-1']);
      expect(activeStat()).toContain('2');
    });

    it('keeps the Snowflake rows, with no error state, when the live merge fails', async () => {
      snowflake$.next(response([row('p-1', 'Ada Lovelace')], 1));
      snowflake$.complete();
      await settle();

      live$.error(new Error('504'));
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
    });

    // The server's live merge answers with live sources only when its own stored-roster read failed;
    // that partial list must not replace a full stored roster already on screen.
    it('keeps the Snowflake rows when the live merge arrives without any stored-roster rows', async () => {
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 1 }), row('p-2', 'Alan Turing', { commitsCount: 1 })], 2));
      snowflake$.complete();
      await settle();

      live$.next(response([row('live-x', 'Grace Hopper', { sources: ['access'] })], 1));
      live$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-2']);
      expect(activeStat()).toContain('2');
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
    });

    it('shows a live-only merge as-is when the Snowflake roster was empty', async () => {
      snowflake$.next(response([], 0));
      snowflake$.complete();
      await settle();

      live$.next(response([row('live-x', 'Grace Hopper', { sources: ['access'] })], 1));
      live$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-live-x']);
    });

    it('holds a live-only merge that lands first, and shows it once the Snowflake roster comes back empty', async () => {
      live$.next(response([row('live-x', 'Grace Hopper', { sources: ['access'] })], 1));
      live$.complete();
      await settle();
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();

      snowflake$.next(response([], 0));
      snowflake$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-live-x']);
    });

    it('holds a live-only merge that lands first, and shows it once the Snowflake roster fails', async () => {
      live$.next(response([row('live-x', 'Grace Hopper', { sources: ['access'] })], 1));
      live$.complete();
      await settle();

      snowflake$.error(new Error('500'));
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-live-x']);
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
    });

    it('ignores a Snowflake roster that arrives after the live merge has landed', async () => {
      live$.next(
        response(
          [row('p-1', 'Ada Lovelace', { commitsCount: 1 }), row('live-x', 'Grace Hopper', { sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 })],
          2
        )
      );
      live$.complete();
      await settle();

      snowflake$.next(response([row('p-1', 'Ada Lovelace')], 1));
      snowflake$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-live-x', 'org-people-all-employees-row-p-1']);
      expect(activeStat()).toContain('2');
    });

    it('still renders the Snowflake roster, with no error state, when the live merge fails first', async () => {
      live$.error(new Error('504'));
      await settle();
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();

      snowflake$.next(response([row('p-1', 'Ada Lovelace')], 1));
      snowflake$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
    });

    it('falls back to the live merge when the Snowflake roster fails', async () => {
      snowflake$.error(new Error('500'));
      await settle();
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();

      live$.next(response([row('live-x', 'Grace Hopper', { sources: ['access'] })], 1));
      live$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-live-x']);
    });

    it.each([
      ['Snowflake first', ['snowflake', 'live'] as const],
      ['live first', ['live', 'snowflake'] as const],
    ])('shows the error state only when both sources fail (%s)', async (_label, order) => {
      const sources = { snowflake: snowflake$, live: live$ };
      sources[order[0]].error(new Error('first'));
      await settle();
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();

      sources[order[1]].error(new Error('second'));
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).not.toBeNull();
    });
  });

  // The directory service replays a cached response synchronously on subscribe, so a live-only
  // merge cached by an earlier visit reaches the component before Snowflake can answer.
  describe('in the browser, with a live-only merge already cached', () => {
    beforeEach(async () => {
      getDirectory.mockImplementation(() => of(response([row('live-x', 'Grace Hopper', { sources: ['access'] })], 1)));
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
    });

    it('keeps the skeleton until Snowflake answers, then keeps the Snowflake rows', async () => {
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();

      snowflake$.next(response([row('p-1', 'Ada Lovelace'), row('p-2', 'Alan Turing')], 2));
      snowflake$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-2']);
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
    });
  });

  // The Company email filter reads the status the server stamps on every row; a row without one shows only under "All".
  describe('in the browser, with the company email filter', () => {
    const answer = async (): Promise<void> => {
      snowflake$.next(
        response(
          [
            row('p-has', 'Ada Lovelace', { commitsCount: 1, companyEmailStatus: 'has' }),
            row('p-none', 'Alan Turing', { commitsCount: 1, companyEmailStatus: 'none' }),
            row('p-unknown', 'Barbara Liskov', { commitsCount: 1 }),
          ],
          3
        )
      );
      snowflake$.complete();
      former$.next(response([row('p-left', 'Grace Hopper', { isFormer: true, commitsCount: 4, companyEmailStatus: 'unconfirmed' })], 1));
      former$.complete();
      await settle();
    };
    const companyEmailControl = (): FormControl<OrgAllEmployeeCompanyEmailFilter> =>
      (fixture.componentInstance as unknown as { filterForm: FormGroup<{ companyEmail: FormControl<OrgAllEmployeeCompanyEmailFilter> }> }).filterForm.controls
        .companyEmail;

    it('lists every row under "All email statuses", and only the matching rows under each status', async () => {
      await mount('browser', '/?employment=all');
      await answer();
      expect(rowKeys().sort()).toEqual([
        'org-people-all-employees-row-p-has',
        'org-people-all-employees-row-p-left',
        'org-people-all-employees-row-p-none',
        'org-people-all-employees-row-p-unknown',
      ]);

      for (const [status, expected] of [
        ['has', 'p-has'],
        ['none', 'p-none'],
        ['unconfirmed', 'p-left'],
      ] as const) {
        companyEmailControl().setValue(status);
        await settle();
        expect(rowKeys()).toEqual([`org-people-all-employees-row-${expected}`]);
      }
    });

    it('writes ?companyEmail= on change, drops the default, reads it on load, and clears it with the other filters', async () => {
      await mount('browser', '/?employment=all&companyEmail=none');
      await answer();
      expect(companyEmailControl().value).toBe('none');
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-none']);
      expect(el().querySelector('[data-testid="org-people-all-employees-more-filters-toggle"]')?.textContent).toContain('1');

      companyEmailControl().setValue('has');
      await settle();
      expect(TestBed.inject(Router).url).toContain('companyEmail=has');

      companyEmailControl().setValue('all');
      await settle();
      expect(TestBed.inject(Router).url).not.toContain('companyEmail');

      companyEmailControl().setValue('unconfirmed');
      await settle();
      (fixture.componentInstance as unknown as { clearFilters(): void }).clearFilters();
      await settle();
      expect(TestBed.inject(Router).url).not.toContain('companyEmail');
      expect(companyEmailControl().value).toBe('all');
    });
  });

  // lfx-self-serve#4164 — the commit filters live in `?projectScope=` / `?metric=` (one code-count dropdown) and reach every roster read.
  describe('in the browser, with the commit filters', () => {
    const component = (): { onFiltersChange(change: Partial<OrgCodeFilterValues>): void; metricOptions: { label: string }[] } =>
      fixture.componentInstance as unknown as { onFiltersChange(change: Partial<OrgCodeFilterValues>): void; metricOptions: { label: string }[] };
    const text = (testId: string): string => el().querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? '';
    const picked: OrgCommitFilters = { projectScope: 'lf', commitScope: 'all', metric: 'code' };

    // lfx-self-serve#4559 — All code contributions is the default code count.
    it('offers one code-count dropdown, All code contributions first and by default, and LF and non-LF projects first and by default', async () => {
      await mount('browser');

      expect(component().metricOptions.map((option) => option.label)).toEqual(['All code contributions', 'All commits', 'Only main branch commits']);
      expect(fixture.componentInstance['projectScopeOptions'].map((option) => option.label)).toEqual([
        'LF and non-LF projects',
        'LF projects',
        'Non-LF projects',
      ]);
      expect(fixture.componentInstance['projectScopeLabel']).toBe('Project type');
      expect(el().querySelector('[data-testid="org-people-all-employees-commit-scope-filter"]')).toBeNull();
      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '730d', { projectScope: 'all', commitScope: 'all', metric: 'code' }, 'exclude', 'insights');
    });

    it('keeps an explicit ?metric=commits in the URL and drops it again for All code contributions', async () => {
      await mount('browser', '/?employment=all&metric=commits');

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', { projectScope: 'all', commitScope: 'all', metric: 'commits' }, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).toBe('/?employment=all&metric=commits');

      component().onFiltersChange({ metric: 'code' });
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).toBe('/?employment=all');
    });

    it('reads the filters on load and requests the stored, live and former rosters with them', async () => {
      await mount('browser', '/?employment=all&projectScope=lf&metric=code');

      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '730d', picked, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenCalledWith(ORG, '730d', picked, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenCalledWith(ORG, '730d', picked, 'exclude', 'insights');
    });

    it('reads an unknown value as its default', async () => {
      await mount('browser', '/?projectScope=LF&commitScope=main&metric=prs');

      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
    });

    it('opens a legacy commitScope=merged link as Only main branch commits and rewrites it to metric=merged', async () => {
      await mount('browser', '/?employment=all&commitScope=merged');

      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '730d', { projectScope: 'all', commitScope: 'merged', metric: 'commits' }, 'exclude', 'insights');
      const url = TestBed.inject(Router).url;
      expect(url).toContain('metric=merged');
      expect(url).not.toContain('commitScope=');
      expect(url).toContain('employment=all');
    });

    it.each([
      ['merged', { commitScope: 'merged', metric: 'commits' }],
      ['commits', { commitScope: 'all', metric: 'commits' }],
    ] as const)('sends metric=%s to every roster read as %o and writes it to the URL', async (metric, params) => {
      await mount('browser', '/?employment=all');

      component().onFiltersChange({ metric });
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, ...params }, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, ...params }, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, ...params }, 'exclude', 'insights');
      const url = TestBed.inject(Router).url;
      expect(url).toContain(`metric=${metric}`);
      expect(url).not.toContain('commitScope=');
    });

    it('refetches on a change and writes the params, dropping defaults', async () => {
      await mount('browser', '/?employment=all');

      component().onFiltersChange({ projectScope: 'non_lf' });
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, projectScope: 'non_lf' }, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, projectScope: 'non_lf' }, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, projectScope: 'non_lf' }, 'exclude', 'insights');
      const url = TestBed.inject(Router).url;
      expect(url).toContain('projectScope=non_lf');
      expect(url).not.toContain('commitScope=');
      expect(url).not.toContain('metric=');
      expect(url).toContain('employment=all');

      component().onFiltersChange({ projectScope: 'lf' });
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, projectScope: 'lf' }, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).toContain('projectScope=lf');

      component().onFiltersChange({ projectScope: 'all' });
      await settle();

      expect(TestBed.inject(Router).url).not.toContain('projectScope=');
    });

    it('follows the params when the URL changes after load', async () => {
      await mount('browser');

      await TestBed.inject(Router).navigateByUrl('/?metric=merged');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', { projectScope: 'all', commitScope: 'merged', metric: 'commits' }, 'exclude', 'insights');

      await TestBed.inject(Router).navigateByUrl('/?metric=commits');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', { ...FILTERS, metric: 'commits' }, 'exclude', 'insights');
    });

    it("opens the person drawer with the page's range, project type and code count, so its Code tab counts this row (lfx-self-serve#4404)", async () => {
      await mount('browser', '/?range=90d&projectScope=all&metric=merged');
      const open = (TestBed.inject(PersonDetailDrawerService) as unknown as { open: Mock }).open;

      (fixture.componentInstance as unknown as { onPersonClick(row: object): void }).onPersonClick({ personKey: 'person-one', name: 'Ada', initials: 'A' });

      expect(open).toHaveBeenCalledWith(
        expect.objectContaining({
          personKey: 'person-one',
          range: '90d',
          codeFilters: { projectScope: 'all', commitScope: 'merged', metric: 'commits' },
          teamMembers: 'exclude',
          orgScope: 'insights',
        })
      );
    });

    it('shows Clear filters only while a filter is non-default, the code-count option included', async () => {
      const clear = (): HTMLButtonElement | null => el().querySelector('[data-testid="org-people-all-employees-clear-filters"]');
      await mount('browser', '/?tab=employees');

      expect(clear()).toBeNull();

      await TestBed.inject(Router).navigateByUrl('/?tab=employees&metric=merged');
      await settle();

      expect(clear()?.textContent?.trim()).toBe('Clear filters');
    });

    it('clears every filter to its default in one roster read and drops their URL params, keeping the tab', async () => {
      const clear = (): HTMLButtonElement | null => el().querySelector('[data-testid="org-people-all-employees-clear-filters"]');
      await mount('browser', '/?tab=employees&employment=current&companyEmail=has&range=90d&projectScope=lf&metric=commits&teamMembers=include&orgScope=all');
      const state = fixture.componentInstance as unknown as {
        filterForm: FormGroup<{ search: FormControl<string>; activity: FormControl<string> }>;
        searchTerm(): string;
        selectedActivity(): string;
        selectedFoundationId(): string;
        selectedEmployment(): string;
        selectedRange(): string;
      };
      state.filterForm.controls.search.setValue('ada');
      state.filterForm.controls.activity.setValue('code');
      await settle();
      expect([state.searchTerm(), state.selectedActivity()]).toEqual(['ada', 'code']);
      const reads = getDirectory.mock.calls.length;

      clear()?.click();
      await settle();

      expect([state.searchTerm(), state.selectedFoundationId(), state.selectedActivity(), state.selectedEmployment(), state.selectedRange()]).toEqual([
        '',
        '',
        'all',
        'all',
        '730d',
      ]);
      expect(state.filterForm.getRawValue()).toEqual({
        search: '',
        foundation: '',
        activity: 'all',
        employment: 'all',
        companyEmail: 'all',
        keyContact: 'all',
        range: '730d',
        projectScope: FILTERS.projectScope,
        metric: FILTERS.metric,
        teamMembers: 'exclude',
        orgScope: 'insights',
        company: '',
      });
      // The range and the commit filters change together, so no read starts for a half-cleared combination.
      expect(getDirectory.mock.calls.slice(reads)).toEqual([[ORG, '730d', FILTERS, 'exclude', 'insights']]);
      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).toBe('/?tab=employees');
      expect(clear()).toBeNull();
    });

    it('labels the count column, its badges and the activity option after the metric, and the code tile Code Contributors throughout', async () => {
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser', '/?metric=commits');
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 3 })], 1));
      snowflake$.complete();
      await settle();

      expect(text('org-people-all-employees-code-header')).toBe('Commits');
      expect(text('org-people-all-employees-stat-code-label')).toBe('Code Contributors');
      expect(el().querySelector('[data-testid="org-people-all-employees-rows"]')?.textContent).toContain('3 commits');
      const tooltip = (): unknown =>
        fixture.debugElement.query(By.css('[data-testid="org-people-all-employees-code-header-info"]')).injector.get(Tooltip).content;
      expect(tooltip()).toBe(ORG_COMMITS_DEFINITION);

      snowflake$ = new Subject();
      live$ = new Subject();
      component().onFiltersChange({ metric: 'merged' });
      await settle();
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 2 })], 1));
      snowflake$.complete();
      await settle();

      expect(text('org-people-all-employees-code-header')).toBe('Commits');
      expect(text('org-people-all-employees-stat-code-label')).toBe('Code Contributors');
      expect(tooltip()).toBe(ORG_MAIN_BRANCH_COMMITS_DEFINITION);

      snowflake$ = new Subject();
      live$ = new Subject();
      component().onFiltersChange({ metric: 'code' });
      await settle();
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 1 })], 1));
      snowflake$.complete();
      await settle();

      expect(text('org-people-all-employees-code-header')).toBe('Code contributions');
      expect(text('org-people-all-employees-stat-code-label')).toBe('Code Contributors');
      expect(el().querySelector('[data-testid="org-people-all-employees-rows"]')?.textContent).toContain('1 contribution');
      expect(tooltip()).toBe(ORG_CODE_CONTRIBUTIONS_DEFINITION);
      const activityOptions = (fixture.componentInstance as unknown as { activityOptions(): { label: string; value: string }[] }).activityOptions();
      expect(activityOptions.find((option) => option.value === 'code')?.label).toBe('Code contributions');
    });

    // lfx-self-serve#4160 — the code tile counts Code Contributors whatever the option; only the table's count follows it.
    it('keeps the active and code tiles across every code-count option, counting a reviewer without commits', async () => {
      const tile = (name: string): string => el().querySelector(`[data-testid="org-people-all-employees-stat-${name}"] div`)?.textContent?.trim() ?? '';
      // Each option's picked count; the code activities stay the same whatever is picked.
      const picked = { commits: [2, 0, 1], merged: [1, 0, 0], code: [6, 3, 2] } as const;
      const answer = async ([ada, grace, alan]: readonly number[]): Promise<void> => {
        const current = [
          row('p-1', 'Ada Lovelace', { commitsCount: ada, codeActivitiesCount: 6 }),
          // Reviews only: no commit, but code activities.
          row('p-2', 'Grace Hopper', { commitsCount: grace, codeActivitiesCount: 3 }),
        ];
        snowflake$.next(response(current, 2));
        snowflake$.complete();
        live$.next(response(current, 2));
        live$.complete();
        former$.next(response([row('p-9', 'Alan Turing', { isFormer: true, commitsCount: alan, codeActivitiesCount: 2 })], 1));
        former$.complete();
        await settle();
      };

      await mount('browser', '/?employment=all');
      await answer(picked.commits);
      expect([tile('active'), tile('code')]).toEqual(['3', '3']);

      for (const metric of ['merged', 'code'] as const) {
        snowflake$ = new Subject();
        live$ = new Subject();
        former$ = new Subject();
        component().onFiltersChange({ metric });
        await settle();
        await answer(picked[metric]);

        expect([tile('active'), tile('code')]).toEqual(['3', '3']);
      }
    });
  });

  // lfx-self-serve#4598 — the tile is the People -> Event Attendees tab's Attendees number for the range, not the listed-employee count.
  describe('in the browser, with the Event Attendees tile', () => {
    const tile = (): string => el().querySelector('[data-testid="org-people-all-employees-stat-events"] div')?.textContent?.trim() ?? '';
    const listed = (): OrgAllEmployeeRow[] => [row('p-1', 'Ada Lovelace', { eventsCount: 2 }), row('p-2', 'Grace Hopper', { eventsCount: 0 })];

    async function answer(current: OrgAllEmployeesResponse, former: OrgAllEmployeesResponse = response([], 0)): Promise<void> {
      snowflake$.next(current);
      snowflake$.complete();
      live$.next(current);
      live$.complete();
      former$.next(former);
      former$.complete();
      await settle();
    }

    it('shows the server summary number, whatever the listed employees', async () => {
      await mount('browser');
      await answer({ ...response(listed(), 1), eventAttendeesTotal: 486 });

      expect(tile()).toBe('486');
    });

    it('keeps the summary number under the Former and All employment views', async () => {
      await mount('browser', '/?employment=all');
      await answer({ ...response(listed(), 1), eventAttendeesTotal: 486 }, response([row('p-9', 'Alan Turing', { isFormer: true, eventsCount: 1 })], 1));

      expect(tile()).toBe('486');
    });

    it('counts the listed employees with an event under the Non-LF project scope, which has no events summary', async () => {
      await mount('browser', '/?projectScope=non_lf');
      await answer(response(listed(), 1));

      expect(tile()).toBe('1');
    });

    it('says the number is unavailable, and does not count the listed employees, when the server could not read the summary', async () => {
      await mount('browser');
      await answer({ ...response(listed(), 1), eventAttendeesTotal: null });

      expect(tile()).toBe('—');
    });

    it('ignores a number that belongs to another account', async () => {
      await mount('browser');
      await answer({ ...response(listed(), 1, OTHER_ORG), eventAttendeesTotal: 486 });

      expect(tile()).not.toBe('486');
    });
  });

  // lfx-self-serve#4685
  describe('in the browser, with the team members filter', () => {
    const teamMembersControl = (): FormControl<string> =>
      (fixture.componentInstance as unknown as { filterForm: FormGroup<{ teamMembers: FormControl<string> }> }).filterForm.controls.teamMembers;

    it('excludes team members by default from the stored, live and former rosters, as LFX Insights', async () => {
      await mount('browser', '/?tab=employees');

      const labelled = el().querySelector('[data-test="org-people-all-employees-team-members-select"] [aria-label="Team members"]');
      expect(labelled?.textContent?.trim()).toBe('Exclude team members');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(el().querySelector('[data-testid="org-people-all-employees-clear-filters"]')).toBeNull();
    });

    it('rereads every roster on Include and writes it to the URL, dropping it again at Exclude', async () => {
      await mount('browser', '/?tab=employees');

      teamMembersControl().setValue('include');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'include', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'include', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'include', 'insights');
      expect(TestBed.inject(Router).url).toBe('/?tab=employees&teamMembers=include');
      expect(el().querySelector('[data-testid="org-people-all-employees-clear-filters"]')?.textContent?.trim()).toBe('Clear filters');

      teamMembersControl().setValue('exclude');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).toBe('/?tab=employees');
    });

    it('notes that team members are counted while the team-member data is unavailable', async () => {
      getFormerEmployees.mockImplementation(() => of({ ...response([], 0), teamMembersUnavailable: true as const }));
      await mount('browser', '/?tab=employees');

      expect(el().querySelector('[data-testid="org-people-all-employees-team-members-unavailable"]')?.textContent).toContain(
        'Team-member data is unavailable; counts include team members.'
      );
    });

    it('reads ?teamMembers=include from a shared link into the picker and every roster read', async () => {
      await mount('browser', '/?tab=employees&teamMembers=include');

      expect(teamMembersControl().value).toBe('include');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'include', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'include', 'insights');
    });
  });

  describe('on the server, with ?employment=former', () => {
    it('keeps the skeleton and requests nothing, so the browser render replaces it', async () => {
      await mount('server', '/?employment=former');

      expect(getFormerEmployees).not.toHaveBeenCalled();
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();
    });
  });
  // The Key Contact column borrows the Key Contacts tab's role pills for a single role, and collapses
  // several onto one count chip so a person holding five roles can't stretch the row.
  describe('in the browser, with key-contact roles on the roster', () => {
    const keyContactCell = (personKey: string): HTMLElement | null =>
      el().querySelector<HTMLElement>(`[data-testid="org-people-all-employees-key-contact-${personKey}"]`);

    beforeEach(async () => {
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
      snowflake$.next(
        response(
          [
            row('p-none', 'Ada Lovelace'),
            row('p-one', 'Alan Turing', { keyContactRoles: ['Technical Contact'] }),
            row('p-many', 'Grace Hopper', { keyContactRoles: ['Authorized Signatory', 'Representative/Voting Contact'] }),
          ],
          3
        )
      );
      snowflake$.complete();
      await settle();
    });

    it('renders an em dash when the employee holds no key-contact role', () => {
      expect(keyContactCell('p-none')?.textContent?.trim()).toBe('\u2014');
    });

    it('renders the role pill, in the Key Contacts tab colour, for a single role', () => {
      const cell = keyContactCell('p-one');
      expect(cell?.textContent?.trim()).toBe('Technical Contact');
      expect(cell?.querySelector('span')?.className).toContain('text-sky-700');
    });

    it('collapses several roles onto a single count chip', () => {
      expect(el().querySelector('[data-testid="org-people-all-employees-key-contact-count-p-many"]')?.textContent?.trim()).toBe('2 roles');
    });

    // The count is the only visible text, so a screen reader has to get the names some other way.
    it('spells the roles out for assistive tech, and lets a keyboard reach the tooltip', () => {
      const names = el().querySelector('[data-testid="org-people-all-employees-key-contact-roles-p-many"]');
      expect(names?.className).toContain('sr-only');
      expect(names?.textContent?.trim()).toBe('2 key contact roles: Authorized Signatory, Representative/Voting Contact');

      const chip = keyContactCell('p-many');
      expect(chip?.getAttribute('tabindex')).toBe('0');
    });

    it('sorts by role count, most roles first, on the first click of the column header', async () => {
      const header = [...el().querySelectorAll<HTMLButtonElement>('thead button')].find((b) => b.textContent?.includes('Key Contact'));
      header?.click();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-many', 'org-people-all-employees-row-p-one', 'org-people-all-employees-row-p-none']);
    });
  });
  // lfx-self-serve#5628 — the Key Contact filter reads the roles already on each row; nothing is fetched.
  describe('in the browser, with the key contact filter', () => {
    const answer = async (): Promise<void> => {
      snowflake$.next(
        response(
          [
            row('p-none', 'Ada Lovelace'),
            row('p-bill', 'Alan Turing', { keyContactRoles: ['Billing Contact'] }),
            row('p-many', 'Grace Hopper', { keyContactRoles: ['Billing Contact', 'Legal Contact'] }),
            row('p-odd', 'Barbara Liskov', { keyContactRoles: ['Procurement Contact'] }),
          ],
          4
        )
      );
      snowflake$.complete();
      await settle();
    };
    const keyContactControl = (): FormControl<OrgAllEmployeeKeyContactFilter> =>
      (fixture.componentInstance as unknown as { filterForm: FormGroup<{ keyContact: FormControl<OrgAllEmployeeKeyContactFilter> }> }).filterForm.controls
        .keyContact;
    const ids = (): string[] =>
      rowKeys()
        .map((key) => key.replace('org-people-all-employees-row-', ''))
        .sort();

    beforeEach(() => getFormerEmployees.mockImplementation(() => of(response([], 0))));

    it('lists everyone by default, and narrows by any, none and each role', async () => {
      await mount('browser');
      await answer();
      expect(ids()).toEqual(['p-bill', 'p-many', 'p-none', 'p-odd']);

      for (const [value, expected] of [
        ['any', ['p-bill', 'p-many', 'p-odd']],
        ['none', ['p-none']],
        ['Billing Contact', ['p-bill', 'p-many']],
        ['Legal Contact', ['p-many']],
        ['Technical Contact', []],
      ] as const) {
        keyContactControl().setValue(value);
        await settle();
        expect(ids()).toEqual([...expected]);
      }
    });

    it('writes ?keyContact= on change, drops the default, reads it on load, and clears it with the other filters', async () => {
      await mount('browser', '/?keyContact=Legal%20Contact');
      await answer();
      expect(keyContactControl().value).toBe('Legal Contact');
      expect(ids()).toEqual(['p-many']);
      expect(el().querySelector('[data-testid="org-people-all-employees-more-filters-toggle"]')?.textContent).toContain('1');

      keyContactControl().setValue('Billing Contact');
      await settle();
      expect(TestBed.inject(Router).url).toContain('keyContact=Billing%20Contact');

      keyContactControl().setValue('all');
      await settle();
      expect(TestBed.inject(Router).url).not.toContain('keyContact');

      keyContactControl().setValue('none');
      await settle();
      (fixture.componentInstance as unknown as { clearFilters(): void }).clearFilters();
      await settle();
      expect(TestBed.inject(Router).url).not.toContain('keyContact');
      expect(keyContactControl().value).toBe('all');
    });

    it('falls back to every row for an unknown ?keyContact= value', async () => {
      await mount('browser', '/?keyContact=Janitor');
      await answer();
      expect(keyContactControl().value).toBe('all');
      expect(ids()).toHaveLength(4);
    });
  });
  // A rolling deploy serves this bundle against pods that predate the field, and requests are not
  // sticky (charts/lfx-self-serve/values.yaml) — so a row can arrive without keyContactRoles at all.
  // Reading `.length` off that would take the whole table down, not just the cell, for every rollout.
  describe('in the browser, against a server that does not send keyContactRoles yet', () => {
    beforeEach(async () => {
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
    });

    it('still renders the roster, with the cell empty', async () => {
      const legacy = row('p-legacy', 'Ada Lovelace');
      delete (legacy as Partial<OrgAllEmployeeRow>).keyContactRoles;

      snowflake$.next(response([legacy], 1));
      snowflake$.complete();
      await settle();

      expect(rowKeys()).toContain('org-people-all-employees-row-p-legacy');
      expect(el().querySelector('[data-testid="org-people-all-employees-key-contact-p-legacy"]')?.textContent?.trim()).toBe('\u2014');
    });
  });

  describe('in a family roll-up (lfx-self-serve#6756)', () => {
    const rollUpRowKeys = (): string[] => rowKeys().map((id) => id.replace('org-people-all-employees-row-', ''));

    beforeEach(() => {
      selectedAccount.set({ uid: ROLL_UP, accountName: 'Acme' });
    });

    it('narrows the first current, live and former reads to the company in the URL, so another company failing cannot block it', async () => {
      const served = { organizations: [ACME, ACME_LABS] };
      getAllEmployees.mockImplementation(() => of({ ...response([], 0, ROLL_UP), ...served }) as unknown as Subject<OrgAllEmployeesResponse>);
      getFormerEmployees.mockImplementation(() => of({ ...response([], 0, ROLL_UP), ...served }));
      await mount('browser', `/?company=${ACME_LABS.accountId}`);
      await settle();

      expect(getAllEmployees).toHaveBeenNthCalledWith(1, ROLL_UP, '730d', FILTERS, 'exclude', 'insights', ACME_LABS.accountId);
      expect(getAllEmployees).not.toHaveBeenCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights', ACME_LABS.accountId);
      expect(getFormerEmployees).toHaveBeenCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights', ACME_LABS.accountId);
    });

    it('reads every company served when no company is picked', async () => {
      await mount('browser');

      expect(getAllEmployees).toHaveBeenCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
    });

    it('lists someone current at one company and former at another as two rows, matched within each company only', async () => {
      getFormerEmployees.mockImplementation(() =>
        of(response([row('lfid-1', 'Ada Lovelace', { organization: ACME_LABS, lfUsername: 'ada', isFormer: true })], 0, ROLL_UP))
      );
      await mount('browser', '/?employment=all');

      snowflake$.next(response([row('lfid-1', 'Ada Lovelace', { organization: ACME, lfUsername: 'ada', commitsCount: 3 })], 1, ROLL_UP));
      snowflake$.complete();
      await settle();

      expect(rollUpRowKeys().sort()).toEqual([`${ACME.accountId}:lfid-1`, `${ACME_LABS.accountId}:lfid-1`]);
      expect(formerTags()).toEqual([`org-people-all-employees-row-${ACME_LABS.accountId}:lfid-1-former`]);
      expect(activeStat()).toContain('1');
    });

    it("expands each company's row on its own and reads it under that row's organization", async () => {
      await mount('browser');
      const service = TestBed.inject(AllEmployeesService) as unknown as { getEmployeeDetail: Mock };
      service.getEmployeeDetail.mockImplementation((orgUid: string) => of({ personKey: 'lfid-1', orgUid }));
      const component = fixture.componentInstance as unknown as {
        toggleRow(row: object): void;
        expansion(): Record<string, boolean>;
        detailMap(): Record<string, unknown>;
      };

      component.toggleRow({ personKey: 'lfid-1', organization: ACME, sources: ['snowflake'] });
      component.toggleRow({ personKey: 'lfid-1', organization: ACME_LABS, sources: ['snowflake'] });

      expect(service.getEmployeeDetail).toHaveBeenCalledWith(ACME.accountId, 'lfid-1', '730d', FILTERS, 'exclude', 'insights');
      expect(service.getEmployeeDetail).toHaveBeenCalledWith(ACME_LABS.accountId, 'lfid-1', '730d', FILTERS, 'exclude', 'insights');
      expect(service.getEmployeeDetail).not.toHaveBeenCalledWith(
        ROLL_UP,
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.anything()
      );
      expect(component.expansion()).toEqual({ [`${ACME.accountId}:lfid-1`]: true, [`${ACME_LABS.accountId}:lfid-1`]: true });
      expect(Object.keys(component.detailMap()).sort()).toEqual([`${ACME.accountId}:lfid-1`, `${ACME_LABS.accountId}:lfid-1`]);

      component.toggleRow({ personKey: 'lfid-1', organization: ACME, sources: ['snowflake'] });
      expect(component.expansion()).toEqual({ [`${ACME_LABS.accountId}:lfid-1`]: true });
    });

    it('cuts long names, titles and companies to a fixed width, with the full text in a tooltip', async () => {
      const title = 'Principal Open Source Program Office Strategy and Community Engineering Lead';
      getFormerEmployees.mockImplementation(() => of(response([], 0, ROLL_UP)));
      await mount('browser');
      snowflake$.next(response([row('lfid-1', 'Ada Augusta King, Countess of Lovelace', { organization: ACME_LABS, title })], 1, ROLL_UP));
      snowflake$.complete();
      await settle();

      const rowKey = `${ACME_LABS.accountId}:lfid-1`;
      const nameButton = fixture.debugElement.query(By.css(`[data-testid="org-people-all-employees-row-${rowKey}-name"]`));
      const [nameText, titleText] = nameButton.queryAll(By.css('span.truncate'));
      const company = fixture.debugElement.query(By.css(`[data-testid="org-people-all-employees-row-${rowKey}-company"] span`));

      expect(nameButton.nativeElement.classList).toContain('max-w-64');
      expect(nameText.injector.get(Tooltip).content).toBe('Ada Augusta King, Countess of Lovelace');
      expect(titleText.injector.get(Tooltip).content).toBe(title);
      expect(company.nativeElement.classList).toContain('truncate');
      expect(company.nativeElement.classList).toContain('max-w-48');
      expect(company.injector.get(Tooltip).content).toBe(ACME_LABS.name);
      expect(company.injector.get(Tooltip).tooltipEvent).toBe('both');
      expect(company.nativeElement.getAttribute('tabindex')).toBe('0');
    });

    it('opens the full name and title on keyboard focus of the name, adding no tab stop, and the no-employment-record note on an unclassified row', async () => {
      const title = 'Principal Open Source Program Office Strategy and Community Engineering Lead';
      getFormerEmployees.mockImplementation(() =>
        of(response([row('lfid-2', 'Grace Hopper', { organization: ACME, isUnclassified: true, commitsCount: 1 })], 0, ROLL_UP))
      );
      await mount('browser', '/?employment=all');
      snowflake$.next(response([row('lfid-1', 'Ada Augusta King, Countess of Lovelace', { organization: ACME_LABS, title })], 1, ROLL_UP));
      snowflake$.complete();
      await settle();

      const nameButton = (key: string) => fixture.debugElement.query(By.css(`[data-testid="org-people-all-employees-row-${key}-name"]`));
      const classified = nameButton(`${ACME_LABS.accountId}:lfid-1`);
      const unclassified = nameButton(`${ACME.accountId}:lfid-2`);

      expect(classified.injector.get(Tooltip).content).toBe(`Ada Augusta King, Countess of Lovelace — ${title}`);
      expect(classified.injector.get(Tooltip).tooltipEvent).toBe('focus');
      expect(classified.injector.get(Tooltip).disabled).toBe(false);
      expect(classified.nativeElement.hasAttribute('tabindex')).toBe(false);
      expect(unclassified.injector.get(Tooltip).content).toBe(`Grace Hopper — ${ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE}`);
    });

    it('adds no tab stop to a company cell with no company', async () => {
      getFormerEmployees.mockImplementation(() => of(response([], 0, ROLL_UP)));
      await mount('browser');
      snowflake$.next(response([row('lfid-1', 'Ada Lovelace', { organization: undefined })], 1, ROLL_UP));
      snowflake$.complete();
      await settle();

      const company = el().querySelector<HTMLElement>('[data-testid^="org-people-all-employees-row-"][data-testid$="-company"] span');
      expect(company).not.toBeNull();
      expect(company?.hasAttribute('tabindex')).toBe(false);
    });

    it("opens the person drawer under the row's own organization", async () => {
      await mount('browser');
      const open = (TestBed.inject(PersonDetailDrawerService) as unknown as { open: Mock }).open;

      (fixture.componentInstance as unknown as { onPersonClick(row: object): void }).onPersonClick({
        personKey: 'lfid-1',
        name: 'Ada',
        initials: 'A',
        organization: ACME_LABS,
      });

      expect(open).toHaveBeenCalledWith(expect.objectContaining({ personKey: 'lfid-1', organization: ACME_LABS }));
    });
  });

  describe('in a family roll-up, with the Company filter (lfx-self-serve#6677)', () => {
    interface CompanyHarness {
      filterForm: FormGroup<{ company: FormControl<string>; foundation: FormControl<string> }>;
      selectedFoundationId(): string;
      onSort(column: string): void;
      clearFilters(): void;
    }
    const harness = (): CompanyHarness => fixture.componentInstance as unknown as CompanyHarness;
    const text = (testId: string): string => el().querySelector(`[data-testid="${testId}"]`)?.textContent?.trim() ?? '';
    const companyCells = (): string[] =>
      [...el().querySelectorAll<HTMLElement>('[data-testid^="org-people-all-employees-row-"][data-testid$="-company"]')].map(
        (cell) => cell.textContent?.trim() ?? ''
      );
    const ada = row('lfid-1', 'Ada Lovelace', { organization: ACME_LABS, engagedFoundationIds: ['f-labs'], commitsCount: 1 });
    const grace = row('lfid-2', 'Grace Hopper', { organization: ACME, engagedFoundationIds: ['f-acme'], commitsCount: 2 });
    const alan = row('lfid-3', 'Alan Turing', { organization: ACME, engagedFoundationIds: ['f-acme'], commitsCount: 3 });
    let rollUp: OrgLensRollUpCoverage;

    function familyResponse(company = ''): OrgAllEmployeesResponse {
      const rows = [ada, grace, alan].filter((r) => !company || r.organization?.accountId === company);
      return {
        ...response(rows, rows.length, ROLL_UP),
        foundations: [
          { foundationId: 'f-acme', foundationName: 'Acme Foundation' },
          { foundationId: 'f-labs', foundationName: 'Labs Foundation' },
        ],
        organizations: [ACME, ACME_LABS],
        rollUp,
      };
    }

    async function settleRouter(): Promise<void> {
      await settle();
      await settle();
    }

    beforeEach(() => {
      selectedAccount.set({ uid: ROLL_UP, accountName: 'Acme' });
      rollUp = { complete: true, excludedCount: 0 };
      getAllEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          of(familyResponse(company)) as unknown as Subject<OrgAllEmployeesResponse>
      );
      getFormerEmployees.mockImplementation(() => of({ ...response([], 0, ROLL_UP), organizations: [ACME, ACME_LABS] }));
    });

    it("offers All Companies and the roll-up's organizations, and shows a Company column after Employee", async () => {
      await mount('browser');
      await settle();

      const options = (fixture.componentInstance as unknown as { companyOptions(): { label: string; value: string }[] }).companyOptions();
      expect(options).toEqual([
        { label: 'All Companies', value: '' },
        { label: 'Acme', value: ACME.accountId },
        { label: 'Acme Labs', value: ACME_LABS.accountId },
      ]);
      const headers = [...el().querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '');
      expect(headers.slice(1, 3)).toEqual([expect.stringContaining('Employee'), expect.stringContaining('Company')]);
      expect(el().querySelector('[data-testid="org-people-all-employees-company-filter"]')).not.toBeNull();
    });

    it('sorts by company ascending on first click, then by person name within a company', async () => {
      await mount('browser');
      await settle();

      harness().onSort('company');
      await settle();
      expect(companyCells()).toEqual(['Acme', 'Acme', 'Acme Labs']);
      expect(rowKeys()).toEqual([
        `org-people-all-employees-row-${ACME.accountId}:lfid-3`,
        `org-people-all-employees-row-${ACME.accountId}:lfid-2`,
        `org-people-all-employees-row-${ACME_LABS.accountId}:lfid-1`,
      ]);
      expect(el().querySelector('[data-testid="org-people-all-employees-company-header"]')?.getAttribute('aria-sort')).toBe('ascending');

      harness().onSort('company');
      await settle();
      expect(companyCells()).toEqual(['Acme Labs', 'Acme', 'Acme']);
    });

    it('narrows every read, the org scope and the table to the picked company, and drops it on Clear filters', async () => {
      await mount('browser');
      await settle();
      const orgScope = TestBed.inject(OrgLensOrgScopeService) as unknown as { getOrgScope: Mock };
      expect(orgScope.getOrgScope).toHaveBeenCalledWith(ROLL_UP, '');

      harness().filterForm.controls.company.setValue(ACME.accountId);
      await settleRouter();

      expect(TestBed.inject(Router).url).toContain(`company=${ACME.accountId}`);
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights', ACME.accountId);
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights', ACME.accountId);
      expect(orgScope.getOrgScope).toHaveBeenLastCalledWith(ROLL_UP, ACME.accountId);
      expect(companyCells()).toEqual(['Acme', 'Acme']);

      harness().clearFilters();
      await settleRouter();
      expect(TestBed.inject(Router).url).not.toContain('company=');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
    });

    it('clears a company the roll-up does not list', async () => {
      await mount('browser', '/?company=001000000000000ZZZ');
      await settleRouter();

      expect(TestBed.inject(Router).url).not.toContain('company=');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(rowKeys()).toHaveLength(3);
    });

    it('clears a company the server refuses before the roll-up lists its companies, and reads the whole family', async () => {
      getAllEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          (company
            ? throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }))
            : of(familyResponse())) as unknown as Subject<OrgAllEmployeesResponse>
      );
      getFormerEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          company
            ? throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }))
            : of({ ...response([], 0, ROLL_UP), organizations: [ACME, ACME_LABS] })
      );
      await mount('browser', '/?company=001000000000000ZZZ');
      await settleRouter();
      await settleRouter();

      expect(TestBed.inject(Router).url).not.toContain('company=');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
      expect(rowKeys()).toHaveLength(3);
    });

    it('clears a listed company the server refuses after the roll-up has loaded, and lets a later pick try it again', async () => {
      let refused = true;
      getAllEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          (refused && company === ACME_LABS.accountId
            ? throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }))
            : of(familyResponse(company))) as unknown as Subject<OrgAllEmployeesResponse>
      );
      await mount('browser');
      await settle();

      harness().filterForm.controls.company.setValue(ACME_LABS.accountId);
      await settleRouter();
      await settleRouter();

      expect(TestBed.inject(Router).url).not.toContain('company=');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
      expect(rowKeys()).toHaveLength(3);

      refused = false;
      harness().filterForm.controls.company.setValue(ACME_LABS.accountId);
      await settleRouter();

      expect(TestBed.inject(Router).url).toContain(`company=${ACME_LABS.accountId}`);
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights', ACME_LABS.accountId);
      expect(rowKeys()).toEqual([`org-people-all-employees-row-${ACME_LABS.accountId}:lfid-1`]);
    });

    it('clears a company the former roster refuses first, without a former load error', async () => {
      getAllEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          (company ? new Subject() : of(familyResponse())) as unknown as Subject<OrgAllEmployeesResponse>
      );
      getFormerEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          company
            ? throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }))
            : of({ ...response([], 0, ROLL_UP), organizations: [ACME, ACME_LABS] })
      );
      await mount('browser', `/?company=${ACME_LABS.accountId}`);
      await settleRouter();
      await settleRouter();

      expect(TestBed.inject(Router).url).not.toContain('company=');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(el().querySelector('[data-testid="org-people-all-employees-former-error"]')).toBeNull();
      expect(rowKeys()).toHaveLength(3);
    });

    it('clears a company the live directory refuses first', async () => {
      getAllEmployees.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          (company ? new Subject() : of(familyResponse())) as unknown as Subject<OrgAllEmployeesResponse>
      );
      getDirectory.mockImplementation(
        (_uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          (company ? throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' })) : live$) as unknown as Subject<OrgAllEmployeesResponse>
      );
      await mount('browser', `/?company=${ACME_LABS.accountId}`);
      await settleRouter();
      await settleRouter();

      expect(TestBed.inject(Router).url).not.toContain('company=');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ROLL_UP, '730d', FILTERS, 'exclude', 'insights');
      expect(rowKeys()).toHaveLength(3);
    });

    it("does not carry a refused company over to another roll-up's address", async () => {
      const otherRollUp = 'family-001000000000000BBB';
      getAllEmployees.mockImplementation(
        (uid: string, _range: OrgLensTimeRange, _filters: OrgCommitFilters, _team: OrgTeamMembersFilter, _scope: OrgScopeFilter, company?: string) =>
          (uid === ROLL_UP && company === ACME_LABS.accountId
            ? throwError(() => new HttpErrorResponse({ status: 400, statusText: 'Bad Request' }))
            : of(familyResponse(company))) as unknown as Subject<OrgAllEmployeesResponse>
      );
      await mount('browser');
      await settle();

      harness().filterForm.controls.company.setValue(ACME_LABS.accountId);
      await settleRouter();
      await settleRouter();
      expect(TestBed.inject(Router).url).not.toContain('company=');

      selectedAccount.set({ uid: otherRollUp, accountName: 'Other' });
      await settle();
      await TestBed.inject(Router).navigateByUrl(`/?company=${ACME_LABS.accountId}`);
      await settleRouter();

      expect(getAllEmployees).toHaveBeenLastCalledWith(otherRollUp, '730d', FILTERS, 'exclude', 'insights', ACME_LABS.accountId);
    });

    it('clears a picked foundation the newly picked company does not have, and keeps one it has', async () => {
      await mount('browser');
      await settle();

      harness().filterForm.controls.foundation.setValue('f-acme');
      harness().filterForm.controls.company.setValue(ACME.accountId);
      await settleRouter();
      expect(harness().selectedFoundationId()).toBe('f-acme');

      harness().filterForm.controls.company.setValue(ACME_LABS.accountId);
      await settleRouter();
      expect(harness().selectedFoundationId()).toBe('');
      expect(rowKeys()).toEqual([`org-people-all-employees-row-${ACME_LABS.accountId}:lfid-1`]);
    });

    it('notes under the cards that a person at more than one company is counted once, and uses the roll-up caption', async () => {
      await mount('browser');
      await settle();

      expect(text('org-people-all-employees-roll-up-count-note')).toBe(ORG_PEOPLE_ROLL_UP_COUNT_NOTE);
      expect((fixture.componentInstance as unknown as { codeStatNote(): string }).codeStatNote()).toContain(ORG_SCOPE_ROLL_UP_CAPTION_PHRASE.insights);
    });

    it('says when some of the family is left out or could not all be loaded', async () => {
      rollUp = { complete: false, excludedCount: 2 };
      await mount('browser');
      await settle();

      const notice = text('org-people-all-employees-roll-up-notice');
      expect(notice).toContain(ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE);
      expect(notice).toContain(ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE);
    });

    it('keeps the notice in the Former view when only the current reads fail', async () => {
      rollUp = { complete: false, excludedCount: 2 };
      getAllEmployees.mockImplementation(() => snowflake$);
      getFormerEmployees.mockImplementation(() => of({ ...response([], 0, ROLL_UP), organizations: [ACME, ACME_LABS], rollUp }));
      await mount('browser', '/?employment=former');
      snowflake$.error(new Error('current read failed'));
      live$.error(new Error('current read failed'));
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
      const notice = text('org-people-all-employees-roll-up-notice');
      expect(notice).toContain(ORG_EVENTS_ROLL_UP_EXCLUDED_NOTICE);
      expect(notice).toContain(ORG_EVENTS_ROLL_UP_INCOMPLETE_NOTICE);
    });

    it('shows no notice when the whole family is served', async () => {
      await mount('browser');
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-roll-up-notice"]')).toBeNull();
    });

    it('shows the error state, not zeros or a notice, when the roll-up cannot be read', async () => {
      rollUp = { complete: false, excludedCount: 2 };
      getAllEmployees.mockImplementation(() => snowflake$);
      await mount('browser');
      snowflake$.error(new Error('roll-up read failed'));
      live$.error(new Error('roll-up read failed'));
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-stats"]')).toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-roll-up-notice"]')).toBeNull();
    });

    it('says the roll-up has no employees when it lists none', async () => {
      getAllEmployees.mockImplementation(
        () => of({ ...response([], 0, ROLL_UP), organizations: [ACME, ACME_LABS] }) as unknown as Subject<OrgAllEmployeesResponse>
      );
      await mount('browser');
      await settle();

      expect(text('org-people-all-employees-empty')).toContain(ORG_ALL_EMPLOYEES_ROLL_UP_EMPTY);
    });
  });

  describe('for a single organization, with no roll-up content', () => {
    it('shows no Company filter, column, count note or notice, and keeps the company empty copy', async () => {
      getAllEmployees.mockImplementation(() => of(response([], 0)) as unknown as Subject<OrgAllEmployeesResponse>);
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-company-filter"]')).toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-company-header"]')).toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-roll-up-count-note"]')).toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-roll-up-notice"]')).toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-empty"]')?.textContent).toContain(ORG_ALL_EMPLOYEES_EMPTY);
    });
  });

  describe('for a single organization, with a company in the URL', () => {
    it('ignores the company and opens the drawer under the selected organization', async () => {
      await mount('browser', `/?company=${ACME.accountId}`);
      const open = (TestBed.inject(PersonDetailDrawerService) as unknown as { open: Mock }).open;

      (fixture.componentInstance as unknown as { onPersonClick(row: object): void }).onPersonClick({ personKey: 'person-one', name: 'Ada', initials: 'A' });

      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(open.mock.calls[0][0]).not.toHaveProperty('organization');
    });
  });

  describe('expanded row (lfx-self-serve#4482, #4404)', () => {
    interface DetailHarness {
      toggleRow(row: { personKey: string }): void;
      onRangeChange(range: string): void;
      onFiltersChange(change: object): void;
      expansion(): Record<string, boolean>;
      detailMap(): Record<string, unknown>;
    }

    it('reads an expanded row for the page range and filters and drops every loaded row when the range changes', async () => {
      await mount('browser');
      const service = TestBed.inject(AllEmployeesService) as unknown as { getEmployeeDetail: Mock };
      service.getEmployeeDetail.mockReturnValue(of({ personKey: 'person-one' }));
      const component = fixture.componentInstance as unknown as DetailHarness;

      component.toggleRow({ personKey: 'person-one' });
      expect(service.getEmployeeDetail).toHaveBeenCalledWith(ORG, 'person-one', '730d', FILTERS, 'exclude', 'insights');
      expect(component.expansion()).toEqual({ 'person-one': true });
      expect(Object.keys(component.detailMap())).toHaveLength(1);

      component.onRangeChange('90d');
      await settle();
      expect(component.expansion()).toEqual({});
      expect(component.detailMap()).toEqual({});

      component.toggleRow({ personKey: 'person-one' });
      expect(service.getEmployeeDetail).toHaveBeenLastCalledWith(ORG, 'person-one', '90d', FILTERS, 'exclude', 'insights');
    });

    it('reads the code rows in the project type and code count the row shows, and reloads them when either changes', async () => {
      await mount('browser', '/?projectScope=non_lf&metric=merged');
      const service = TestBed.inject(AllEmployeesService) as unknown as { getEmployeeDetail: Mock };
      service.getEmployeeDetail.mockReturnValue(of({ personKey: 'person-one' }));
      const component = fixture.componentInstance as unknown as DetailHarness;

      component.toggleRow({ personKey: 'person-one' });
      expect(service.getEmployeeDetail).toHaveBeenCalledWith(
        ORG,
        'person-one',
        '730d',
        { projectScope: 'non_lf', commitScope: 'merged', metric: 'commits' },
        'exclude',
        'insights'
      );

      component.onFiltersChange({ metric: 'code' });
      await settle();
      expect(component.expansion()).toEqual({});
      expect(component.detailMap()).toEqual({});

      component.toggleRow({ personKey: 'person-one' });
      expect(service.getEmployeeDetail).toHaveBeenLastCalledWith(
        ORG,
        'person-one',
        '730d',
        { projectScope: 'non_lf', commitScope: 'all', metric: 'code' },
        'exclude',
        'insights'
      );
    });
  });
});
