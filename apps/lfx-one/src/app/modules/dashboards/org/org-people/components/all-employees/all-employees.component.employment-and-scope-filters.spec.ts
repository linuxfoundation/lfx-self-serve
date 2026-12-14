// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, PLATFORM_ID, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FormControl, FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { ORG_ALL_EMPLOYEE_CODE_NOTE, ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE, ORG_SCOPE_CAPTION_PHRASE } from '@lfx-one/shared/constants';
import type {
  OrgAllEmployeeEmploymentFilter,
  OrgAllEmployeeRow,
  OrgAllEmployeesResponse,
  OrgCommitFilters,
  OrgLensOrgScope,
  OrgLensTimeRange,
  OrgScopeFilter,
  OrgTeamMembersFilter,
} from '@lfx-one/shared/interfaces';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensOrgScopeService } from '@services/org-lens-org-scope.service';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { Tooltip } from 'primeng/tooltip';
import { Observable, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { SYNTHETIC_ORG_NAME } from '../../../../../../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { AllEmployeesService } from '../../services/all-employees.service';
import { AllEmployeesComponent } from './all-employees.component';
import { ORG, OTHER_ORG, FILTERS, row, response } from './all-employees.spec-helper';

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
  const unclassifiedTags = (): string[] => [...el().querySelectorAll<HTMLElement>('[data-testid$="-unclassified"]')].map((tag) => tag.dataset['testid'] ?? '');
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

  // lfx-self-serve#4311 — former employees are a separate read, listed only when a view that includes them is picked.
  describe('in the browser, with the employment filter', () => {
    const answerCurrent = async (): Promise<void> => {
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 1 })], 1));
      snowflake$.complete();
      await settle();
    };
    const answerFormer = async (): Promise<void> => {
      former$.next(response([row('p-9', 'Grace Hopper', { isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();
    };

    it('reads former employees under "Current employees" too, for reconciliation, but lists none, and waits for that read', async () => {
      await mount('browser', '/?employment=current');
      await answerCurrent();

      expect(getFormerEmployees).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();

      await answerFormer();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(formerTags()).toEqual([]);
      expect(activeStat()).toContain('1');
    });

    it('notes on the code tile who it counts under "Current employees" and "All employees", and only the organization scope under "Former"', async () => {
      await mount('browser', '/?employment=current');
      await answerCurrent();
      await answerFormer();
      const infoSelector = '[data-testid="org-people-all-employees-stat-code-info"]';
      const info = (): Element | null => el().querySelector(infoSelector);

      expect(info()).not.toBeNull();
      // The note opens on keyboard focus as well as hover, with the current-only explanation.
      const tooltip = fixture.debugElement.query(By.css(infoSelector)).injector.get(Tooltip);
      expect(tooltip.content).toBe(`${ORG_ALL_EMPLOYEE_CODE_NOTE.current} ${ORG_SCOPE_CAPTION_PHRASE.insights}`);
      expect(tooltip.tooltipEvent).toBe('both');

      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      component.filterForm.controls.employment.setValue('all');
      await settle();
      expect(fixture.debugElement.query(By.css(infoSelector)).injector.get(Tooltip).content).toBe(
        `${ORG_ALL_EMPLOYEE_CODE_NOTE.all} ${ORG_SCOPE_CAPTION_PHRASE.insights}`
      );

      component.filterForm.controls.employment.setValue('former');
      await settle();
      expect(fixture.debugElement.query(By.css(infoSelector)).injector.get(Tooltip).content).toBe(ORG_SCOPE_CAPTION_PHRASE.insights);
    });

    // lfx-self-serve#4730 — people with code but no employment row ride on the off-roster read, tagged `isUnclassified`.
    it('lists people with code but no employment record only under "All employees", with a hint, in the code tile', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      former$.next(
        response(
          [row('p-9', 'Grace Hopper', { isFormer: true, commitsCount: 4 }), row('cdp:p-7', 'Ada Lovelace', { isUnclassified: true, commitsCount: 3 })],
          2
        )
      );
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-cdp:p-7', 'org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(unclassifiedTags()).toEqual(['org-people-all-employees-row-cdp:p-7-unclassified']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(el().querySelector('[data-testid="org-people-all-employees-stat-code"]')?.textContent).toContain('3');

      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      component.filterForm.controls.employment.setValue('former');
      await settle();
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-9']);
      expect(unclassifiedTags()).toEqual([]);

      component.filterForm.controls.employment.setValue('current');
      await settle();
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(unclassifiedTags()).toEqual([]);
    });

    it('lists someone with only Org Lens access and no employment record once, with the badge, only under "All employees"', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-alan', 'Alan Turing', { lfUsername: 'Alan', sources: ['access'], accessBadge: 'viewer' }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([row('cdp:p-7', 'Alan Turing', { lfUsername: 'alan', isUnclassified: true, commitsCount: 3 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-cdp:p-7', 'org-people-all-employees-row-p-1']);
      expect(unclassifiedTags()).toEqual(['org-people-all-employees-row-cdp:p-7-unclassified']);
      expect(el().querySelector('[data-testid="org-people-all-employees-access-cdp:p-7"]')?.textContent).toContain('Viewer');

      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      component.filterForm.controls.employment.setValue('current');
      await settle();
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);

      component.filterForm.controls.employment.setValue('former');
      await settle();
      expect(rowKeys()).toEqual([]);
    });

    it('never lists the Org Lens access row of someone with no employment record whose row Exclude team members removed', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-alan', 'Alan Turing', { lfUsername: 'Alan', sources: ['access'], accessBadge: 'viewer' }),
          ],
          1
        )
      );
      live$.complete();
      // A team member with nothing but code: Exclude removed their row, the read still names them.
      former$.next({ ...response([], 0), unclassifiedUsernames: ['alan'] });
      former$.complete();
      await settle();

      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      for (const view of ['all', 'current'] as const) {
        component.filterForm.controls.employment.setValue(view);
        await settle();
        expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      }
    });

    it('folds the access row of someone with no employment record whatever case the read names them in', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-alan', 'Alan Turing', { lfUsername: 'alan', sources: ['access'], accessBadge: 'viewer' }),
          ],
          1
        )
      );
      live$.complete();
      former$.next({ ...response([], 0), unclassifiedUsernames: [' Alan '] });
      former$.complete();
      await settle();

      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      for (const view of ['all', 'current'] as const) {
        component.filterForm.controls.employment.setValue(view);
        await settle();
        expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      }
    });

    it('lists once, as former with the access badge, someone the read kept as former in place of their unclassified row', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-alan', 'Alan Turing', { lfUsername: 'alan', sources: ['access'], accessBadge: 'viewer' }),
          ],
          1
        )
      );
      live$.complete();
      // The two warehouse reads came from different builds: the server kept the former row, with the username only the
      // unclassified row had.
      former$.next({ ...response([row('p-9', 'Alan Turing', { lfUsername: 'alan', isFormer: true, commitsCount: 4 })], 1), unclassifiedUsernames: ['alan'] });
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-9"]')?.textContent).toContain('Viewer');
      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      component.filterForm.controls.employment.setValue('current');
      await settle();
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
    });

    it('lists someone with a live seat and no employment record as one current row keeping their code, under "Current" and "All"', async () => {
      // The merged row's count is checked as commits.
      await mount('browser', '/?employment=current&metric=commits');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-alan', 'Alan Turing', { lfUsername: 'alan', sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 }),
          ],
          2
        )
      );
      live$.complete();
      former$.next(response([row('cdp:p-7', 'Alan Turing', { lfUsername: 'alan', isUnclassified: true, commitsCount: 3 })], 1));
      former$.complete();
      await settle();

      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      for (const view of ['current', 'all'] as const) {
        component.filterForm.controls.employment.setValue(view);
        await settle();
        expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-cdp:p-7', 'org-people-all-employees-row-p-1']);
        expect(unclassifiedTags()).toEqual([]);
        expect(el().querySelector('[data-testid="org-people-all-employees-row-cdp:p-7"]')?.textContent).toContain('3 commits');
        expect(el().querySelector('[data-testid="org-people-all-employees-stat-code"]')?.textContent).toContain('2');
        expect(el().querySelector('[data-testid="org-people-all-employees-stat-governance"]')?.textContent).toContain('1');
      }
    });

    it("opens the no-employment-record note on keyboard focus of that row's name, which it describes", async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      former$.next(response([row('cdp:p-7', 'Alan Turing', { isUnclassified: true, commitsCount: 3 })], 1));
      former$.complete();
      await settle();

      const name = (key: string) => fixture.debugElement.query(By.css(`[data-testid="org-people-all-employees-row-${key}-name"]`));
      const tooltip = name('cdp:p-7').injector.get(Tooltip);
      expect(tooltip.content).toBe(`Alan Turing — ${ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE}`);
      expect(tooltip.tooltipEvent).toBe('focus');
      expect(tooltip.disabled).toBeFalsy();
      const describedBy = (name('cdp:p-7').nativeElement as HTMLElement).getAttribute('aria-describedby');
      const note = el().querySelector<HTMLElement>(`#${describedBy}`);
      expect(note?.textContent?.trim()).toBe(ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE);
      // Only read as the buttons' description, never on its own in the page.
      expect(note?.hidden).toBe(true);

      expect(name('p-1').injector.get(Tooltip).content).toBe('Ada Lovelace');
      expect(name('p-1').injector.get(Tooltip).disabled).toBeFalsy();
      expect((name('p-1').nativeElement as HTMLElement).hasAttribute('aria-describedby')).toBe(false);
    });

    it('shows only former employees, tagged, with their own tiles, under "Former employees"', async () => {
      await mount('browser');
      await answerCurrent();

      // The employment select's form control; PrimeNG's overlay select is not driven from jsdom.
      const component = fixture.componentInstance as unknown as { filterForm: FormGroup<{ employment: FormControl<OrgAllEmployeeEmploymentFilter> }> };
      component.filterForm.controls.employment.setValue('former');
      await settle();
      await answerFormer();

      expect(getFormerEmployees).toHaveBeenCalledTimes(1);
      expect(getFormerEmployees).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(activeStat()).toContain('1');
      expect(TestBed.inject(Router).url).toContain('employment=former');
    });

    it('shows current and former employees together, with summed tiles, under "All"', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      await answerFormer();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(activeStat()).toContain('2');
    });
    it('follows ?employment= when the URL changes after load', async () => {
      await mount('browser', '/?employment=current');
      await answerCurrent();

      await TestBed.inject(Router).navigateByUrl('/?employment=former');
      await settle();
      await answerFormer();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-9']);
    });

    it('shows a former employee who still holds Org Lens access once, as former, with the access badge, under "All"', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response([row('p-1', 'Ada Lovelace'), row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['access'], accessBadge: 'viewer' })], 1)
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-9"]')?.textContent).toContain('Viewer');
    });

    it('matches a live row to the former row whatever the username case, so the person shows once', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response([row('p-1', 'Ada Lovelace'), row('live-grace', 'Grace Hopper', { lfUsername: 'Grace', sources: ['access'], accessBadge: 'viewer' })], 1)
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-9"]')?.textContent).toContain('Viewer');
    });

    // Only a board/committee/access-created row rejoins, so the case is someone holding a seat AND a
    // key-contact role. The live row carries the roles; the surviving former row comes from the
    // warehouse, which never has them, so dropping them on the fold reads as '—' and sorts as zero.
    it('keeps the live key-contact roles when a live row folds into a former employee', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace'),
            row('live-grace', 'Grace Hopper', {
              lfUsername: 'grace',
              sources: ['committee', 'keyContact'],
              seatsCount: 1,
              committeeSeatsCount: 1,
              keyContactRoles: ['Legal Contact'],
            }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-key-contact-p-9"]')?.textContent?.trim()).toBe('Legal Contact');
    });

    it('never lists a former employee the server tagged as holding only Org Lens access under "Current employees"', async () => {
      await mount('browser', '/?employment=current');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['access'], accessBadge: 'viewer', isFormer: true }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([], 0));
      former$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(formerTags()).toEqual([]);
    });

    // lfx-self-serve#7061: a live seat is governance, not employment, so it no longer puts a former employee back
    // under "Current employees" — the case the issue reports (CDP says former, a committee seat says otherwise).
    it('leaves a former employee who still holds a live seat out of "Current employees", tiles included', async () => {
      // The merged row's count is checked as commits.
      await mount('browser', '/?employment=current&metric=commits');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 }),
          ],
          2
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(formerTags()).toEqual([]);
      expect(el().querySelector('[data-testid="org-people-all-employees-stat-code"]')?.textContent).toContain('1');
      expect(el().querySelector('[data-testid="org-people-all-employees-stat-governance"]')?.textContent).toContain('0');
    });

    it('lists a former employee who still holds a live seat under "Former employees", with their seat and stored activity', async () => {
      await mount('browser', '/?employment=former&metric=commits');
      await answerCurrent();
      // The directory response is the merged roster: without a stored row the component treats it as the degraded
      // live-only answer and drops it, so the seat must arrive alongside the stored rows it replaces.
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 }),
          ],
          2
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(el().querySelector('[data-testid="org-people-all-employees-row-p-9"]')?.textContent).toContain('4 commits');
      expect(el().querySelector('[data-testid="org-people-all-employees-stat-governance"]')?.textContent).toContain('1');
    });

    it('keeps the skeleton under "Former employees" until the current roster has answered, then leaves out who is current', async () => {
      await mount('browser', '/?employment=former');
      former$.next(
        response(
          [
            row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 }),
            row('p-8', 'Alan Turing', { lfUsername: 'alan', isFormer: true, commitsCount: 2 }),
          ],
          2
        )
      );
      former$.complete();
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();
      expect(rowKeys()).toEqual([]);

      await answerCurrent();
      snowflake$ = new Subject();
      live$ = new Subject();
      former$ = new Subject();
      await TestBed.inject(Router).navigateByUrl('/?employment=former&range=30d');
      await settle();
      // The new range's former roster lands while its current roster is still pending.
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 1 })], 1));
      former$.complete();
      await settle();

      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();

      snowflake$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', commitsCount: 1 })], 1));
      snowflake$.complete();
      await settle();

      expect(rowKeys()).toEqual([]);
      expect(el().querySelector('[data-testid="org-people-all-employees-empty"]')).not.toBeNull();
    });

    it('keeps the current employees under "All" when the former read fails, with an inline warning instead of the error state', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      former$.error(new Error('500'));
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
      expect(el().querySelector('[data-testid="org-people-all-employees-former-error"]')).not.toBeNull();
      expect(el().querySelector('[data-testid="org-people-all-employees-error"]')).toBeNull();
      expect(activeStat()).toContain('1');
    });

    it('shows the error state under "Former employees" and a soft warning, not the error, under "Current employees" when the former read fails', async () => {
      const warning = (): Element | null => el().querySelector('[data-testid="org-people-all-employees-former-error"]');
      const error = (): Element | null => el().querySelector('[data-testid="org-people-all-employees-error"]');
      await mount('browser', '/?employment=former');
      await answerCurrent();
      former$.error(new Error('500'));
      await settle();

      expect(error()).not.toBeNull();
      expect(warning()).toBeNull();

      await TestBed.inject(Router).navigateByUrl('/?employment=current');
      await settle();

      expect(error()).toBeNull();
      expect(warning()?.textContent).toContain("Some activity for returning employees couldn't be loaded.");
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
    });

    it('shows a server-tagged former access principal once, as the former row with the access badge, under "All"', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['access'], accessBadge: 'viewer', isFormer: true }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-9"]')?.textContent).toContain('Viewer');
    });

    // lfx-self-serve#7061: the seat keeps the row and its badge, but not a current employment status the CDP record
    // does not support.
    it('shows a former employee who still holds a live seat as one former row that keeps their code and takes their access badge, under "All"', async () => {
      await mount('browser', '/?employment=all&metric=commits');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 }),
            row('live-grace-access', 'Grace Hopper', { lfUsername: 'grace', sources: ['access'], accessBadge: 'admin' }),
          ],
          2
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
      expect(el().querySelector('[data-testid="org-people-all-employees-row-p-9"]')?.textContent).toContain('4 commits');
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-9"]')?.textContent).toContain('Admin');
      expect(el().querySelector('[data-testid="org-people-all-employees-stat-governance"]')?.textContent).toContain('1');
      expect(el().querySelector('[data-testid="org-people-all-employees-stat-code"]')?.textContent).toContain('2');
    });

    it('names a rejoined person from the live row when the former row only has the placeholder, never from an address', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', {
              lfUsername: 'grace',
              firstName: 'Grace',
              lastName: 'Hopper',
              title: 'Rear Admiral',
              avatarUrl: 'https://img.example/grace.png',
              email: 'grace@navy.example',
              sources: ['committee'],
              seatsCount: 1,
              committeeSeatsCount: 1,
            }),
            row('live-alan', 'alan@personal.example', {
              lfUsername: 'alan',
              email: 'alan@personal.example',
              sources: ['board'],
              seatsCount: 1,
              boardSeatsCount: 1,
            }),
          ],
          3
        )
      );
      live$.complete();
      former$.next(
        response(
          [
            row('p-9', 'Unknown member', { lfUsername: 'grace', firstName: 'Unknown', lastName: 'member', isFormer: true, commitsCount: 4 }),
            row('p-8', 'Unknown member', { lfUsername: 'alan', firstName: 'Unknown', lastName: 'member', isFormer: true, commitsCount: 2 }),
          ],
          2
        )
      );
      former$.complete();
      await settle();

      const rows = (fixture.componentInstance as unknown as { viewRows(): OrgAllEmployeeRow[] }).viewRows();
      const grace = rows.find((r) => r.personKey === 'p-9');
      expect(grace).toMatchObject({
        name: 'Grace Hopper',
        firstName: 'Grace',
        lastName: 'Hopper',
        title: 'Rear Admiral',
        avatarUrl: 'https://img.example/grace.png',
      });
      expect(grace?.email).toBeNull();
      expect(rows.find((r) => r.personKey === 'p-8')?.name).toBe('Unknown member');
      expect(JSON.stringify(rows.filter((r) => r.personKey.startsWith('p-')))).not.toContain('@');

      (fixture.componentInstance as unknown as { searchTerm: WritableSignal<string> }).searchTerm.set('hopper');
      await settle();
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-9']);
    });

    describe('searching', () => {
      const search = async (term: string): Promise<string[]> => {
        (fixture.componentInstance as unknown as { searchTerm: WritableSignal<string> }).searchTerm.set(term);
        await settle();
        return rowKeys().sort();
      };

      beforeEach(async () => {
        await mount('browser', '/?tab=employees');
        snowflake$.next(
          response(
            [
              // A CJK compatibility ideograph (U+F92E) that renders like 冷 (U+51B7).
              row('p-compat', '王小\uF92E', { commitsCount: 1 }),
              row('p-ideo-space', '王小\u3000冷', { commitsCount: 1 }),
              row('p-accent', 'José Ramírez', { commitsCount: 1 }),
              row('p-username', 'Ada Lovelace', { lfUsername: 'gracehopper', commitsCount: 1 }),
              row('p-other', 'Alan Turing', { commitsCount: 1 }),
            ],
            5
          )
        );
        snowflake$.complete();
        former$.next(response([], 0));
        former$.complete();
        await settle();
      });

      it('finds a name stored with lookalike characters or an ideographic space, with or without a space in the query', async () => {
        const cjkRows = ['org-people-all-employees-row-p-compat', 'org-people-all-employees-row-p-ideo-space'];

        expect(await search('王小冷')).toEqual(cjkRows);
        expect(await search('王小 冷')).toEqual(cjkRows);
      });

      it('ignores accents and case', async () => {
        expect(await search('JOSE')).toEqual(['org-people-all-employees-row-p-accent']);
      });

      it('matches the LF username, which the row does not show', async () => {
        expect(await search('gracehopper')).toEqual(['org-people-all-employees-row-p-username']);
      });

      it('lists everyone and hides Clear filters for effective-empty queries', async () => {
        const clear = (): Element | null => el().querySelector('[data-testid="org-people-all-employees-clear-filters"]');
        expect(await search('JOSE')).toEqual(['org-people-all-employees-row-p-accent']);
        expect(clear()).not.toBeNull();

        for (const term of ['', '   ', '\u3000', '\u200B', ' \u200B ', '\u0085', '\u00AD', '\u0301']) {
          expect(await search(term)).toHaveLength(5);
          expect(clear()).toBeNull();
        }
      });

      it('retains the active-filter state when another filter accompanies an effective-empty query', async () => {
        fixture.componentInstance['filterForm'].controls.activity.setValue('events');

        expect(await search(' \u200B ')).toEqual([]);
        expect(el().querySelector('[data-testid="org-people-all-employees-empty"]')?.textContent).toContain('No employees match the current filters.');
        expect(el().querySelector('[data-testid="org-people-all-employees-clear-filters"]')).not.toBeNull();
      });
    });

    it('keeps the organization-empty wording for effective-empty queries', async () => {
      await mount('browser', '/?tab=employees');
      snowflake$.next(response([], 0));
      snowflake$.complete();
      live$.next(response([], 0));
      live$.complete();
      former$.next(response([], 0));
      former$.complete();
      await settle();

      const search = async (term: string): Promise<void> => {
        fixture.componentInstance['filterForm'].controls.search.setValue(term);
        await settle();
      };
      const empty = (): string | null | undefined => el().querySelector('[data-testid="org-people-all-employees-empty"]')?.textContent;

      await search('no matching person');
      expect(empty()).toContain('No employees match the current filters.');

      for (const term of ['', '\u200B', ' \u200B ', '\u0085', '\u00AD', '\u0301']) {
        await search(term);
        expect(rowKeys()).toEqual([]);
        expect(empty()).toContain('No employees found for this company.');
        expect(el().querySelector('[data-testid="org-people-all-employees-clear-filters"]')).toBeNull();
      }
    });

    describe('searching by name order and LF username (lfx-self-serve#5687)', () => {
      const search = async (term: string): Promise<string[]> => {
        const input = el().querySelector<HTMLInputElement>('[data-test="org-people-all-employees-search-input"]');
        if (!input) throw new Error('All Employees search input is missing');
        input.value = term;
        input.dispatchEvent(new Event('input'));
        await settle();
        return rowKeys().sort();
      };

      beforeEach(async () => {
        await mount('browser', '/?employment=current');
        snowflake$.next(
          response(
            [
              // Given name first, family name last, as the warehouse stores it.
              row('p-cjk', '\u660E\u534E \u674E', { commitsCount: 1 }),
              row('p-three-part', 'Juan Carlos P\u00E9rez', { commitsCount: 1 }),
              row('p-stored-parts', 'Mei', { firstName: 'Mei', lastName: 'Chen', commitsCount: 1 }),
              row('p-greek', 'ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ', { firstName: 'ΝΙΚΟΣ', lastName: 'ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ', commitsCount: 1 }),
              row('p-greek-mixed', 'ΑΝΔΡΕΑΣ\u200BΝΙΚΟΛΑΟΣ ΓΕΩΡΓΙΟΣ', { commitsCount: 1 }),
              // Ignore legacy GitHub metadata from an older server; only the person's existing searchable fields match.
              Object.assign(row('p-github', 'Mary Somerville', { lfUsername: 'msomerville', commitsCount: 0, eventsCount: 1 }), {
                githubUsernames: ['example-gh-user'],
              }),
              row('p-other', 'Alan Turing', { commitsCount: 1 }),
            ],
            7
          )
        );
        snowflake$.complete();
        former$.next(response([], 0));
        former$.complete();
        await settle();
      });

      it('finds a name searched family name first, with or without a space', async () => {
        expect(await search('\u674E\u660E\u534E')).toEqual(['org-people-all-employees-row-p-cjk']);
        expect(await search('\u674E \u660E\u534E')).toEqual(['org-people-all-employees-row-p-cjk']);
      });

      it('finds a three-part name from any starting part, ignoring accents and spaces', async () => {
        expect(await search('p\u00E9rez juan carlos')).toEqual(['org-people-all-employees-row-p-three-part']);
        expect(await search('perezjuancarlos')).toEqual(['org-people-all-employees-row-p-three-part']);
      });

      it('finds both stored-name orders when the display name contains only the given name', async () => {
        for (const query of ['Mei Chen', 'meichen', 'Chen Mei', 'chenmei']) {
          expect(await search(query)).toEqual(['org-people-all-employees-row-p-stored-parts']);
        }
      });

      it('finds spaced and compact Greek names in original and rotated order', async () => {
        for (const query of ['ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ', 'ΝΙΚΟΣΝΙΚΟΛΑΟΣΠΑΠΑΣ', 'ΠΑΠΑΣ ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ', 'ΠΑΠΑΣΝΙΚΟΣΝΙΚΟΛΑΟΣ']) {
          expect(await search(query)).toEqual(['org-people-all-employees-row-p-greek']);
        }
      });

      it('finds an exact Greek display name with mixed separators and no stored name parts', async () => {
        expect(await search('ΑΝΔΡΕΑΣ\u200BΝΙΚΟΛΑΟΣ ΓΕΩΡΓΙΟΣ')).toEqual(['org-people-all-employees-row-p-greek-mixed']);
      });

      it('does not search GitHub usernames even when a legacy response includes them', async () => {
        expect(await search('example-gh-user')).toEqual([]);
        expect(await search('EXAMPLE-GH')).toEqual([]);
        expect(await search('msomerville')).toEqual(['org-people-all-employees-row-p-github']);
      });

      it('still applies the other filters to an LF username match', async () => {
        fixture.componentInstance['filterForm'].controls.activity.setValue('code');

        expect(await search('msomerville')).toEqual([]);
      });
    });

    it('never joins a key contact on username: the key-contact row and the former row both stay, under "All"', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response([row('p-1', 'Ada Lovelace', { commitsCount: 1 }), row('live-grace-kc', 'Grace Hopper', { lfUsername: 'grace', sources: ['keyContact'] })], 1)
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-live-grace-kc', 'org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
    });

    it('joins a key contact the server merged into a verified access principal: one current row with code and badge, under "All"', async () => {
      await mount('browser', '/?employment=all&metric=commits');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['access', 'keyContact'], accessBadge: 'viewer' }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual([]);
      expect(el().querySelector('[data-testid="org-people-all-employees-row-p-9"]')?.textContent).toContain('4 commits');
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-9"]')?.textContent).toContain('Viewer');
    });

    it('never joins a key contact a pending invite folded into: the key-contact row and the former row both stay, under "All"', async () => {
      await mount('browser', '/?employment=all');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace-kc', 'Grace Hopper', { lfUsername: 'grace', sources: ['keyContact', 'access'], accessBadge: 'invited' }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 })], 1));
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-live-grace-kc', 'org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-9-former']);
    });

    it('shows someone on both warehouse rosters (one cache stale after a build) once, as the stored current row, under "All"', async () => {
      await mount('browser', '/?employment=all');
      snowflake$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('p-9', 'Grace Hopper', { lfUsername: 'grace', commitsCount: 4 }),
            row('p-7', 'Alan Turing', { lfUsername: 'alan', commitsCount: 2 }),
          ],
          3
        )
      );
      snowflake$.complete();
      former$.next(
        response(
          [
            row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 }),
            row('p-8', 'Alan Turing', { lfUsername: 'alan', isFormer: true, commitsCount: 2 }),
          ],
          2
        )
      );
      former$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-7', 'org-people-all-employees-row-p-9']);
      expect(formerTags()).toEqual([]);
      expect(activeStat()).toContain('3');
    });

    it('leaves out of the Former view a stored current seat-holder still on a stale former roster', async () => {
      await mount('browser', '/?employment=former');
      snowflake$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('p-9', 'Grace Hopper', { lfUsername: 'grace', sources: ['snowflake', 'committee'], seatsCount: 1, committeeSeatsCount: 1 }),
          ],
          2
        )
      );
      snowflake$.complete();
      former$.next(
        response(
          [
            row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 }),
            row('p-8', 'Alan Turing', { lfUsername: 'alan', isFormer: true, commitsCount: 2 }),
          ],
          2
        )
      );
      former$.complete();
      await settle();

      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-8']);
      expect(formerTags()).toEqual(['org-people-all-employees-row-p-8-former']);
    });

    it("never joins the previous account's live roster to the next account's former employees during a switch", async () => {
      await mount('browser', '/?employment=former');
      await answerCurrent();
      live$.next(
        response(
          [
            row('p-1', 'Ada Lovelace', { commitsCount: 1 }),
            row('live-grace', 'Grace Hopper', { lfUsername: 'grace', sources: ['committee'], seatsCount: 1, committeeSeatsCount: 1 }),
            row('live-alan', 'Alan Turing', { lfUsername: 'alan', sources: ['access'], accessBadge: 'admin' }),
          ],
          1
        )
      );
      live$.complete();
      former$.next(response([], 0));
      former$.complete();
      await settle();

      // The next account's reads: its live roster is still pending while its former roster lands.
      snowflake$ = new Subject();
      live$ = new Subject();
      former$ = new Subject();
      selectedAccount.set({ uid: OTHER_ORG, accountName: 'Other Org' });
      await settle();
      former$.next(
        response(
          [
            row('p-9', 'Grace Hopper', { lfUsername: 'grace', isFormer: true, commitsCount: 4 }),
            row('p-8', 'Alan Turing', { lfUsername: 'alan', isFormer: true, commitsCount: 2 }),
          ],
          2,
          OTHER_ORG
        )
      );
      former$.complete();
      await settle();

      expect(getFormerEmployees).toHaveBeenLastCalledWith(OTHER_ORG, '730d', FILTERS, 'exclude', 'insights');
      // The table waits for the next account's current roster; the reconciled rows never take the previous account's.
      expect(el().querySelector('[data-testid="org-people-all-employees-table-skeleton"]')).not.toBeNull();
      const roster = (fixture.componentInstance as unknown as { rosterRows: () => OrgAllEmployeeRow[] }).rosterRows();
      expect(roster.map((r) => [r.personKey, r.isFormer, r.accessBadge ?? null]).sort()).toEqual([
        ['p-8', true, null],
        ['p-9', true, null],
      ]);

      snowflake$.next(response([], 0, OTHER_ORG));
      snowflake$.complete();
      await settle();

      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-8', 'org-people-all-employees-row-p-9']);
      expect(formerTags().sort()).toEqual(['org-people-all-employees-row-p-8-former', 'org-people-all-employees-row-p-9-former']);
      expect(el().querySelector('[data-testid="org-people-all-employees-access-p-8"]')?.textContent).not.toContain('Admin');
    });

    it('drops the previous account\'s current employees from the roster and foundation dropdown during a switch, under "All"', async () => {
      const foundationValues = (): string[] =>
        (fixture.componentInstance as unknown as { foundationOptions: () => { value: string }[] }).foundationOptions().map((option) => option.value);
      await mount('browser', '/?employment=all');
      const previous = {
        ...response([row('p-1', 'Ada Lovelace', { commitsCount: 1, engagedFoundationIds: ['cncf'] })], 1),
        foundations: [{ foundationId: 'cncf', foundationName: 'CNCF' }],
      };
      snowflake$.next(previous);
      snowflake$.complete();
      live$.next(previous);
      live$.complete();
      former$.next(response([], 0));
      former$.complete();
      await settle();
      expect(foundationValues()).toEqual(['', 'cncf']);

      // The next account's former roster lands while its current reads are still pending.
      snowflake$ = new Subject();
      live$ = new Subject();
      former$ = new Subject();
      selectedAccount.set({ uid: OTHER_ORG, accountName: 'Other Org' });
      await settle();
      former$.next({
        ...response([row('p-9', 'Grace Hopper', { isFormer: true, commitsCount: 4, engagedFoundationIds: ['lf'] })], 1, OTHER_ORG),
        foundations: [{ foundationId: 'lf', foundationName: 'LF' }],
      });
      former$.complete();
      await settle();

      expect(foundationValues()).toEqual(['', 'lf']);
      const rosterKeys = (fixture.componentInstance as unknown as { rosterRows: () => { personKey: string }[] }).rosterRows().map((r) => r.personKey);
      expect(rosterKeys).toEqual(['p-9']);
    });
  });

  // lfx-self-serve#4163 — every roster read follows the selected time range, which lives in `?range=`.
  describe('in the browser, with the time range filter', () => {
    const component = (): {
      onRangeChange(value: OrgLensTimeRange): void;
      selectedFoundationId: WritableSignal<string>;
      filterForm: FormGroup<{ foundation: FormControl<string> }>;
    } =>
      fixture.componentInstance as unknown as {
        onRangeChange(value: OrgLensTimeRange): void;
        selectedFoundationId: WritableSignal<string>;
        filterForm: FormGroup<{ foundation: FormControl<string> }>;
      };
    const answer = async (subject: Subject<OrgAllEmployeesResponse>, value: OrgAllEmployeesResponse): Promise<void> => {
      subject.next(value);
      subject.complete();
      await settle();
    };

    it('reads ?range= on load and requests the stored, live and former rosters for it', async () => {
      await mount('browser', '/?range=30d&employment=all');

      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '30d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenCalledWith(ORG, '30d', FILTERS, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenCalledWith(ORG, '30d', FILTERS, 'exclude', 'insights');
    });

    it('ignores an unknown ?range= and reads the default range', async () => {
      await mount('browser', '/?range=3y');

      expect(getAllEmployees).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
    });

    it('refetches current and former employees on a range change and writes ?range=, dropping the default', async () => {
      await mount('browser', '/?employment=all');
      await answer(snowflake$, response([row('p-1', 'Ada Lovelace', { commitsCount: 1 })], 1));
      await answer(former$, response([], 0));

      snowflake$ = new Subject();
      live$ = new Subject();
      former$ = new Subject();
      component().onRangeChange('all');
      await settle();
      await answer(snowflake$, response([row('p-1', 'Ada Lovelace', { commitsCount: 9 }), row('p-2', 'Alan Turing', { commitsCount: 3 })], 2));
      await answer(former$, response([row('p-9', 'Grace Hopper', { isFormer: true, commitsCount: 4 })], 1));

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, 'all', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, 'all', FILTERS, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, 'all', FILTERS, 'exclude', 'insights');
      expect(rowKeys().sort()).toEqual(['org-people-all-employees-row-p-1', 'org-people-all-employees-row-p-2', 'org-people-all-employees-row-p-9']);
      expect(activeStat()).toContain('3');
      expect(TestBed.inject(Router).url).toContain('range=all');

      component().onRangeChange('730d');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).not.toContain('range=');
      expect(TestBed.inject(Router).url).toContain('employment=all');
    });

    it('follows ?range= when the URL changes after load', async () => {
      await mount('browser');

      await TestBed.inject(Router).navigateByUrl('/?range=90d');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '90d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '90d', FILTERS, 'exclude', 'insights');
    });

    it('drops a picked foundation the new range no longer lists, once that range has loaded, from the select too', async () => {
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
      const foundation = { foundationId: 'f-1', foundationName: 'Foundation One' };
      await answer(snowflake$, { ...response([row('p-1', 'Ada Lovelace', { commitsCount: 1, engagedFoundationIds: ['f-1'] })], 1), foundations: [foundation] });
      component().filterForm.controls.foundation.setValue('f-1');
      await settle();

      snowflake$ = new Subject();
      live$ = new Subject();
      component().onRangeChange('30d');
      await settle();
      expect(component().selectedFoundationId()).toBe('f-1');

      await answer(snowflake$, response([row('p-2', 'Alan Turing', { commitsCount: 1 })], 1));

      expect(component().selectedFoundationId()).toBe('');
      expect(component().filterForm.controls.foundation.value).toBe('');
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-2']);
    });

    it('keeps a picked foundation the new range still lists', async () => {
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
      const foundation = { foundationId: 'f-1', foundationName: 'Foundation One' };
      await answer(snowflake$, { ...response([row('p-1', 'Ada Lovelace', { commitsCount: 1, engagedFoundationIds: ['f-1'] })], 1), foundations: [foundation] });
      component().selectedFoundationId.set('f-1');
      await settle();

      snowflake$ = new Subject();
      live$ = new Subject();
      component().onRangeChange('all');
      await settle();
      await answer(snowflake$, { ...response([row('p-1', 'Ada Lovelace', { commitsCount: 5, engagedFoundationIds: ['f-1'] })], 1), foundations: [foundation] });

      expect(component().selectedFoundationId()).toBe('f-1');
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-1']);
    });

    it('offers only foundations a listed person engaged with in the range, and drops a picked one the new range lacks', async () => {
      const foundations = [
        { foundationId: 'f-1', foundationName: 'Foundation One' },
        { foundationId: 'f-2', foundationName: 'Foundation Two' },
      ];
      const optionValues = (): string[] =>
        (fixture.componentInstance as unknown as { foundationOptions(): { value: string }[] }).foundationOptions().map((option) => option.value);
      getFormerEmployees.mockImplementation(() => of(response([], 0)));
      await mount('browser');
      await answer(snowflake$, { ...response([row('p-1', 'Ada Lovelace', { commitsCount: 1, engagedFoundationIds: ['f-1'] })], 1), foundations });

      expect(optionValues()).toEqual(['', 'f-1']);
      component().selectedFoundationId.set('f-1');
      await settle();

      // The foundation list still names both (it is not windowed), but nobody listed in 30 days engaged with f-1.
      snowflake$ = new Subject();
      live$ = new Subject();
      component().onRangeChange('30d');
      await settle();
      await answer(snowflake$, { ...response([row('p-2', 'Alan Turing', { commitsCount: 1, engagedFoundationIds: ['f-2'] })], 1), foundations });

      expect(optionValues()).toEqual(['', 'f-2']);
      expect(component().selectedFoundationId()).toBe('');
      expect(rowKeys()).toEqual(['org-people-all-employees-row-p-2']);
    });

    it('offers the former and "All" views only the foundations their listed rows engaged with', async () => {
      const foundations = [
        { foundationId: 'f-1', foundationName: 'Foundation One' },
        { foundationId: 'f-2', foundationName: 'Foundation Two' },
        { foundationId: 'f-3', foundationName: 'Foundation Three' },
      ];
      const optionValues = (): string[] =>
        (fixture.componentInstance as unknown as { foundationOptions(): { value: string }[] }).foundationOptions().map((option) => option.value);
      await mount('browser', '/?employment=former');
      await answer(snowflake$, { ...response([row('p-1', 'Ada Lovelace', { commitsCount: 1, engagedFoundationIds: ['f-1'] })], 1), foundations });
      await answer(former$, { ...response([row('p-9', 'Grace Hopper', { isFormer: true, commitsCount: 4, engagedFoundationIds: ['f-2'] })], 1), foundations });

      expect(optionValues()).toEqual(['', 'f-2']);

      await TestBed.inject(Router).navigateByUrl('/?employment=all');
      await settle();

      expect(optionValues()).toEqual(['', 'f-1', 'f-2']);
    });
  });

  describe('in the browser, with the organization scope filter (lfx-self-serve-ops#1219)', () => {
    const orgScopeControl = (): FormControl<string> =>
      (fixture.componentInstance as unknown as { filterForm: FormGroup<{ orgScope: FormControl<string> }> }).filterForm.controls.orgScope;
    const clear = (): HTMLButtonElement | null => el().querySelector('[data-testid="org-people-all-employees-clear-filters"]');
    const codeNote = (): unknown => fixture.debugElement.query(By.css('[data-testid="org-people-all-employees-stat-code-info"]')).injector.get(Tooltip).content;
    const answer = async (): Promise<void> => {
      snowflake$.next(response([row('p-1', 'Ada Lovelace', { commitsCount: 1 })], 1));
      snowflake$.complete();
      former$.next(response([], 0));
      former$.complete();
      await settle();
    };

    it('reads the Insights organization by default for the stored, live and former rosters', async () => {
      await mount('browser', '/?tab=employees');

      const labelled = el().querySelector('[data-test="org-people-all-employees-org-scope-filter"] [aria-label="Company scope"]');
      expect(labelled?.textContent?.trim()).toBe('Insights company');
      expect(orgScopeControl().value).toBe('insights');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(clear()).toBeNull();
    });

    it('reads ?orgScope=all from a shared link into the picker and every roster read', async () => {
      await mount('browser', '/?tab=employees&orgScope=all');

      expect(orgScopeControl().value).toBe('all');
      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'all');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'all');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'all');
      expect(clear()?.textContent?.trim()).toBe('Clear filters');
    });

    it('rereads every roster on All related organizations and writes it to the URL, dropping it again at the Insights organization', async () => {
      await mount('browser', '/?tab=employees');

      orgScopeControl().setValue('all');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'all');
      expect(getDirectory).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'all');
      expect(getFormerEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'all');
      expect(TestBed.inject(Router).url).toBe('/?tab=employees&orgScope=all');

      orgScopeControl().setValue('insights');
      await settle();

      expect(getAllEmployees).toHaveBeenLastCalledWith(ORG, '730d', FILTERS, 'exclude', 'insights');
      expect(TestBed.inject(Router).url).toBe('/?tab=employees');
    });

    it('Clear filters resets the organization scope to the Insights organization in one roster read and drops the param', async () => {
      await mount('browser', '/?tab=employees&orgScope=all');
      const reads = getDirectory.mock.calls.length;

      clear()?.click();
      await settle();

      expect(orgScopeControl().value).toBe('insights');
      expect(getDirectory.mock.calls.slice(reads)).toEqual([[ORG, '730d', FILTERS, 'exclude', 'insights']]);
      expect(TestBed.inject(Router).url).toBe('/?tab=employees');
    });

    it('says on the code tile which organizations it counts', async () => {
      await mount('browser', '/?tab=employees&employment=current');
      await answer();

      expect(codeNote()).toBe(`${ORG_ALL_EMPLOYEE_CODE_NOTE.current} ${ORG_SCOPE_CAPTION_PHRASE.insights}`);

      snowflake$ = new Subject();
      former$ = new Subject();
      orgScopeControl().setValue('all');
      await settle();
      await answer();

      expect(codeNote()).toBe(`${ORG_ALL_EMPLOYEE_CODE_NOTE.current} ${ORG_SCOPE_CAPTION_PHRASE.all}`);
    });

    it('says every related organization on the code tile when the account has no Insights organization, even under insights', async () => {
      orgScopeInfo.set({ accountId: ORG, hasInsightsOrg: false, insightsOrgId: null, insightsOrgName: null, relatedOrgCount: 2 });
      await mount('browser', '/?tab=employees&employment=current');
      await answer();

      expect(orgScopeControl().value).toBe('insights');
      expect(codeNote()).toContain('Every company related to this one');
    });
  });

  // lfx-self-serve#4735: the secondary filters sit behind "More filters".
  describe('in the browser, with the secondary filters behind More filters', () => {
    const toggle = (): HTMLButtonElement => el().querySelector('[data-testid="org-people-all-employees-more-filters-toggle"]')!;
    const panel = (): HTMLElement => el().querySelector('#org-people-all-employees-more-filters')!;
    const inRow = (testid: string, row: HTMLElement): boolean => !!row.querySelector(`[data-testid="${testid}"], [data-test="${testid}"]`);

    it('keeps code count, employment, team members and organization scope collapsed by default, the rest visible', async () => {
      await mount('browser', '/?tab=employees');

      const bar = el().querySelector<HTMLElement>('[data-testid="org-people-all-employees-filter-bar"]')!;
      expect(panel().classList).toContain('hidden');
      expect(toggle().textContent?.trim()).toBe('More filters');
      expect(toggle().getAttribute('aria-expanded')).toBe('false');
      expect(toggle().getAttribute('aria-controls')).toBe('org-people-all-employees-more-filters');
      for (const testid of [
        'org-people-all-employees-search-input',
        'org-people-all-employees-foundation-filter',
        'org-people-all-employees-range-filter',
        'org-people-all-employees-project-scope-filter',
      ]) {
        expect(inRow(testid, bar)).toBe(true);
      }
      for (const testid of [
        'org-people-all-employees-employment-filter',
        'org-people-all-employees-metric-filter',
        'org-people-all-employees-team-members-filter',
        'org-people-all-employees-org-scope-filter',
      ]) {
        expect(inRow(testid, panel())).toBe(true);
        expect(inRow(testid, bar)).toBe(false);
      }
    });

    it('counts the hidden filters a shared link sets, and shows and hides them on the toggle', async () => {
      await mount('browser', '/?tab=employees&employment=current&metric=commits&teamMembers=include&orgScope=all');

      expect(toggle().textContent?.trim()).toBe('More filters (4)');
      expect(panel().classList).toContain('hidden');

      toggle().click();
      await settle();
      expect(panel().classList).not.toContain('hidden');
      expect(toggle().getAttribute('aria-expanded')).toBe('true');
      expect(toggle().textContent?.trim()).toBe('Fewer filters');

      toggle().click();
      await settle();
      expect(panel().classList).toContain('hidden');
      expect(toggle().textContent?.trim()).toBe('More filters (4)');
    });

    it('resets the hidden filters too on Clear filters, so the count disappears', async () => {
      await mount('browser', '/?tab=employees&metric=commits&orgScope=all');
      expect(toggle().textContent?.trim()).toBe('More filters (2)');

      el().querySelector<HTMLButtonElement>('[data-testid="org-people-all-employees-clear-filters"]')!.click();
      await settle();

      expect(toggle().textContent?.trim()).toBe('More filters');
      expect(TestBed.inject(Router).url).toBe('/?tab=employees');
    });
  });
});
