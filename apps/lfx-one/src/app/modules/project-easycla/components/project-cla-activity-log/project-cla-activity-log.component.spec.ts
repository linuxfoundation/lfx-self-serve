// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PROJECT_CLA_ACTIVITY_COPY, PROJECT_CLA_PERMISSION_CHECKS, PROJECT_ICLA_SEARCH_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import type {
  ProjectClaAccess,
  ProjectClaActivityEntry,
  ProjectClaActivityPage,
  ProjectClaActivityScope,
  ProjectClaPermissions,
} from '@lfx-one/shared/interfaces';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProjectClaActivityLogComponent } from './project-cla-activity-log.component';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const GROUP_ID = '00000000-0000-4000-8000-0000000000c1';

@Component({ selector: 'lfx-project-cla-activity-log-state-only', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class StateOnlyActivityLogComponent extends ProjectClaActivityLogComponent {
  public get view() {
    return {
      status: this.status(),
      rows: this.rows().map((row) => row.entry.id),
      nextKey: this.nextKey(),
      loadMoreFailed: this.loadMoreFailed(),
      searching: this.searching(),
      showClaGroup: this.showClaGroup(),
    };
  }
  public search(value: string): void {
    this.searchForm.controls.search.setValue(value);
  }
  public more(): void {
    this.loadMore();
  }
}

function entry(id: string, overrides: Partial<ProjectClaActivityEntry> = {}): ProjectClaActivityEntry {
  return {
    id: `e-${id}`,
    when: '2026-12-01T10:00:00Z',
    actor: `Admin ${id}`,
    summary: `Admin ${id} added a GitHub organization.`,
    companyName: 'Example Corp',
    projectName: 'Sample Project',
    claGroupName: 'Synthetic CLA Group',
    ...overrides,
  };
}

function page(entries: ProjectClaActivityEntry[], nextKey: string | null = null, scope: ProjectClaActivityScope = 'cla-group'): ProjectClaActivityPage {
  return { projectUid: PROJECT_UID, claGroupId: GROUP_ID, scope, entries, nextKey };
}

function access(foundationEventsView: boolean): ProjectClaAccess {
  const permissions = Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions;
  return { projectUid: PROJECT_UID, permissions: { ...permissions, claGroupView: true, foundationEventsView }, isLfStaff: false };
}

describe('ProjectClaActivityLogComponent (#6715)', () => {
  let getAccess: ReturnType<typeof vi.fn>;
  let listActivity: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getAccess = vi.fn(() => of(access(true)));
    listActivity = vi.fn(() => of(page([entry('a'), entry('b')], 'key-b')));

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ProjectEasyclaService,
          useValue: {
            getAccess,
            listActivity,
            activityCsvUrl: (_projectUid: string, claGroupId: string | null) => (claGroupId ? `/group-activity-csv/${claGroupId}` : '/project-activity-csv'),
          },
        },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setInputs<T>(fixture: ComponentFixture<T>, overrides: { claGroupId?: string | null; isLfStaff?: boolean } = {}): void {
    fixture.componentRef.setInput('projectUid', PROJECT_UID);
    fixture.componentRef.setInput('claGroupId', overrides.claGroupId === undefined ? GROUP_ID : overrides.claGroupId);
    fixture.componentRef.setInput('isLfStaff', overrides.isLfStaff ?? false);
    fixture.detectChanges();
  }

  describe('state', () => {
    const createFixture = (overrides: { claGroupId?: string | null; isLfStaff?: boolean } = {}): ComponentFixture<StateOnlyActivityLogComponent> => {
      const fixture = TestBed.createComponent(StateOnlyActivityLogComponent);
      setInputs(fixture, overrides);
      return fixture;
    };
    const create = (overrides: { claGroupId?: string | null; isLfStaff?: boolean } = {}): StateOnlyActivityLogComponent =>
      createFixture(overrides).componentInstance;

    it("loads a CLA Group's first page with no search term", () => {
      const log = create();

      expect(listActivity).toHaveBeenCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined });
      expect(log.view).toMatchObject({ status: 'ready', rows: ['e-a', 'e-b'], nextKey: 'key-b', showClaGroup: false });
    });

    it("loads the project page's log when there is no CLA Group, with a CLA Group column on a parent project", () => {
      listActivity.mockReturnValue(of(page([entry('a')], null, 'foundation')));

      const log = create({ claGroupId: null });

      expect(listActivity).toHaveBeenCalledWith(PROJECT_UID, null, { searchTerm: undefined });
      expect(log.view.showClaGroup).toBe(true);
    });

    it('reads as no access, without listing, when ACS does not allow viewing EasyCLA events', () => {
      getAccess.mockReturnValue(of(access(false)));

      expect(create().view.status).toBe('no-access');
      expect(listActivity).not.toHaveBeenCalled();
    });

    it('reads a 403 from the list as no access', () => {
      listActivity.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

      expect(create().view.status).toBe('no-access');
    });

    it('reads a failed list as unavailable, never as an empty list, and logs the status only', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listActivity.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502, url: '/api/activity?searchTerm=Example' })));

      expect(create().view).toMatchObject({ status: 'unavailable', rows: [] });
      expect(consoleError).toHaveBeenCalledWith('Failed to load EasyCLA activity:', 502);
    });

    it('appends the next page with the same search term and next key, skipping a row already loaded', () => {
      const log = create();
      listActivity.mockReturnValue(of(page([entry('b'), entry('c')], null)));

      log.more();

      expect(listActivity).toHaveBeenLastCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: undefined, nextKey: 'key-b' });
      expect(log.view).toMatchObject({ rows: ['e-a', 'e-b', 'e-c'], nextKey: null });
    });

    it('keeps the loaded rows and offers Load more again when the next page fails', () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const log = create();
      listActivity.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      log.more();

      expect(log.view).toMatchObject({ status: 'ready', rows: ['e-a', 'e-b'], nextKey: 'key-b', loadMoreFailed: true });
      expect(consoleError).toHaveBeenCalledWith('Failed to load more EasyCLA activity:', 502);
    });

    it('drops a pending Load more when the component is destroyed', () => {
      const fixture = createFixture();
      const nextPage = new Subject<ProjectClaActivityPage>();
      listActivity.mockReturnValue(nextPage);

      fixture.componentInstance.more();
      fixture.destroy();

      expect(nextPage.observed).toBe(false);
    });

    it('asks EasyCLA for a trimmed search term after the typing pause, from its first page', () => {
      vi.useFakeTimers();
      const log = create();
      listActivity.mockReturnValue(of(page([entry('z')], null)));

      log.search('  Example Corp ');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);

      expect(listActivity).toHaveBeenLastCalledWith(PROJECT_UID, GROUP_ID, { searchTerm: 'Example Corp' });
      expect(log.view).toMatchObject({ rows: ['e-z'], nextKey: null });
    });

    it('drops a Load more still running when the search changes', () => {
      vi.useFakeTimers();
      const log = create();
      const nextPage = new Subject<ProjectClaActivityPage>();
      listActivity.mockReturnValueOnce(nextPage);
      log.more();

      log.search('Example');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);

      expect(nextPage.observed).toBe(false);
    });

    it('marks a search as running until its first page arrives, keeping the earlier rows meanwhile', () => {
      vi.useFakeTimers();
      const log = create();
      const results = new Subject<ProjectClaActivityPage>();
      listActivity.mockReturnValue(results);

      log.search('Example');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);
      expect(log.view).toMatchObject({ status: 'ready', rows: ['e-a', 'e-b'], searching: true });

      results.next(page([entry('z')]));
      expect(log.view).toMatchObject({ status: 'ready', rows: ['e-z'], searching: false });
    });
  });

  describe('render', () => {
    const render = async (overrides: { claGroupId?: string | null; isLfStaff?: boolean } = {}): Promise<HTMLElement> => {
      const fixture = TestBed.createComponent(ProjectClaActivityLogComponent);
      setInputs(fixture, overrides);
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    };
    const byTestId = (element: HTMLElement, id: string): HTMLElement | null => element.querySelector(`[data-testid="${id}"]`);
    const cells = (element: HTMLElement): string[][] =>
      Array.from(element.querySelectorAll('[data-testid="project-cla-activity-log-row"]')).map((row) =>
        Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent?.trim() ?? '')
      );

    it('shows the summary, who, company and project per row, with an em dash for a missing field', async () => {
      listActivity.mockReturnValue(of(page([entry('a', { actor: null, companyName: '' })])));

      const element = await render();

      const [row] = cells(element);
      expect(row.slice(1)).toEqual(['Admin a added a GitHub organization.', '—', '—', 'Sample Project']);
      expect(byTestId(element, 'project-cla-activity-log-cla-group-column')).toBeNull();
    });

    it('adds the CLA Group column on a parent project', async () => {
      listActivity.mockReturnValue(of(page([entry('a')], null, 'foundation')));

      const element = await render({ claGroupId: null });

      expect(byTestId(element, 'project-cla-activity-log-cla-group-column')?.textContent?.trim()).toBe(PROJECT_CLA_ACTIVITY_COPY.claGroupColumn);
      expect(cells(element)[0].at(-1)).toBe('Synthetic CLA Group');
    });

    it('renders a summary as plain text, never as markup', async () => {
      listActivity.mockReturnValue(of(page([entry('a', { summary: '<img src=x onerror=alert(1)> added a repository' })])));

      const element = await render();

      expect(element.querySelector('img')).toBeNull();
      expect(cells(element)[0][1]).toBe('<img src=x onerror=alert(1)> added a repository');
    });

    it('offers the CSV export to LF staff only, at the address for this log', async () => {
      expect(byTestId(await render(), 'project-cla-activity-log-export-csv')).toBeNull();

      const staff = await render({ isLfStaff: true });
      expect(byTestId(staff, 'project-cla-activity-log-export-csv')?.getAttribute('href')).toBe(`/group-activity-csv/${GROUP_ID}`);

      const projectStaff = await render({ claGroupId: null, isLfStaff: true });
      expect(byTestId(projectStaff, 'project-cla-activity-log-export-csv')?.getAttribute('href')).toBe('/project-activity-csv');
    });

    it('says the log is empty, without Load more, when EasyCLA has nothing', async () => {
      listActivity.mockReturnValue(of(page([])));

      const element = await render();

      expect(byTestId(element, 'project-cla-activity-log-empty')?.textContent).toContain(PROJECT_CLA_ACTIVITY_COPY.empty);
      expect(byTestId(element, 'project-cla-activity-log-load-more')).toBeNull();
    });

    it.each([
      ['over the rows already loaded', [entry('a'), entry('b')], 2],
      ['in place of the empty message', [], 0],
    ])('shows search progress %s until the results arrive', async (_label, firstRows, rowsWhileSearching) => {
      vi.useFakeTimers();
      listActivity.mockReturnValue(of(page(firstRows)));
      const fixture = TestBed.createComponent(ProjectClaActivityLogComponent);
      setInputs(fixture);
      const element = fixture.nativeElement as HTMLElement;
      const results = new Subject<ProjectClaActivityPage>();
      listActivity.mockReturnValue(results);

      fixture.componentInstance['searchForm'].controls.search.setValue('Example');
      vi.advanceTimersByTime(PROJECT_ICLA_SEARCH_DEBOUNCE_MS);
      fixture.detectChanges();

      expect(byTestId(element, 'project-cla-activity-log-searching')?.getAttribute('role')).toBe('status');
      expect(cells(element)).toHaveLength(rowsWhileSearching);
      expect(byTestId(element, 'project-cla-activity-log-empty')).toBeNull();
      expect(byTestId(element, 'project-cla-activity-log-no-matches')).toBeNull();

      results.next(page([entry('z')]));
      fixture.detectChanges();

      expect(byTestId(element, 'project-cla-activity-log-searching')).toBeNull();
      expect(cells(element)).toHaveLength(1);
    });

    it('offers Load more while EasyCLA has another page', async () => {
      expect(byTestId(await render(), 'project-cla-activity-log-load-more')).not.toBeNull();
    });

    it('offers a retry when the log cannot be loaded', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      listActivity.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

      const fixture = TestBed.createComponent(ProjectClaActivityLogComponent);
      setInputs(fixture);
      await fixture.whenStable();
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;

      expect(byTestId(element, 'project-cla-activity-log-unavailable')?.textContent).toContain(PROJECT_CLA_ACTIVITY_COPY.loadFailed);
      listActivity.mockReturnValue(of(page([entry('a')])));
      const retry = byTestId(element, 'project-cla-activity-log-retry');
      (retry?.querySelector('button') ?? retry)?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(listActivity).toHaveBeenCalledTimes(2);
      expect(cells(element)).toHaveLength(1);
    });
  });
});
