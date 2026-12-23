// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BreakpointObserver } from '@angular/cdk/layout';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MEETINGS_HOME_DEFAULT_FILTERS } from '@lfx-one/shared/constants';
import { Meeting, MeetingDashboardView, MeetingHomeRow, MeetingRollupFilterOptions, MeetingsHomeFilters } from '@lfx-one/shared/interfaces';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingsHomeFeed } from '../../services/meetings-home-feed';
import { MeetingsFiltersComponent } from './meetings-filters.component';

const row = (id: string, meeting: Partial<Meeting>): MeetingHomeRow =>
  ({
    key: id,
    title: id,
    startTime: '2026-11-03T15:00:00Z',
    durationMinutes: 60,
    occurrence: null,
    occurrenceId: null,
    meeting: { id, ...meeting },
  }) as MeetingHomeRow;

const ROWS = [
  row('a', { project_uid: 'p-2', project_name: 'OpenSSF', meeting_type: 'Technical' }),
  row('b', { project_uid: 'p-1', project_name: 'CNCF', meeting_type: 'Board' }),
  row('c', { project_uid: 'p-1', project_name: 'CNCF', meeting_type: 'Technical' }),
];

const CNCF = row('cncf', { project_uid: 'f-1', project_name: 'CNCF', is_foundation: true });
const OPENSSF = row('openssf', { project_uid: 'f-2', project_name: 'OpenSSF', is_foundation: true });
const FOUNDATION_ROWS = [
  CNCF,
  OPENSSF,
  row('k8s', { project_uid: 'p-3', project_name: 'Kubernetes', parent_project_uid: 'f-1' }),
  row('envoy', { project_uid: 'p-5', project_name: 'Envoy', parent_project_uid: 'f-1' }),
  row('sigstore', { project_uid: 'p-4', project_name: 'Sigstore', parent_project_uid: 'f-2' }),
];

describe('MeetingsFiltersComponent', () => {
  const feedScope: { scope: 'me' | 'project' } = { scope: 'me' };
  let fixture: ComponentFixture<MeetingsFiltersComponent>;
  let emitted: MeetingsHomeFilters[];
  let outside: HTMLButtonElement;
  const persona = { hasBoardRole: signal(true), hasProjectRole: signal(true) };
  const foundationContext = signal(false);
  let phone: boolean;

  const byTestId = (testId: string): HTMLElement | null => document.querySelector(`[data-testid="${testId}"]`);
  const button = (testId: string): HTMLButtonElement => byTestId(testId)?.querySelector('button') as HTMLButtonElement;
  const panel = (): HTMLElement | null => byTestId('meetings-home-filters-panel');
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();
  };
  const render = async (
    filters: MeetingsHomeFilters = MEETINGS_HOME_DEFAULT_FILTERS,
    tab: MeetingDashboardView = 'upcoming',
    rows: MeetingHomeRow[] = ROWS,
    scopeOptions: MeetingRollupFilterOptions = { projects: [], groups: [], complete: true }
  ): Promise<void> => {
    fixture = TestBed.createComponent(MeetingsFiltersComponent);
    fixture.componentRef.setInput('tab', tab);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('scopeOptions', scopeOptions);
    fixture.componentRef.setInput('filters', filters);
    emitted = [];
    fixture.componentInstance.filters.subscribe((value) => emitted.push(value));
    document.body.appendChild(fixture.nativeElement);
    outside = document.body.appendChild(document.createElement('button'));
    await fixture.whenStable();
  };
  const open = async (): Promise<void> => {
    button('meetings-home-filters-button').click();
    await settle();
  };
  const toggle = async (testId: string): Promise<void> => {
    (byTestId(testId)?.querySelector('input') as HTMLInputElement).click();
    await settle();
  };
  const pick = async (testId: string, label: string): Promise<void> => {
    (byTestId(testId)?.querySelector('[data-testid="ui-select-trigger"]') as HTMLElement).click();
    await settle();
    (
      Array.from(document.querySelectorAll<HTMLElement>('[data-testid="ui-option"]')).find((option) => option.textContent?.trim() === label) as HTMLElement
    ).click();
    await settle();
  };
  const optionLabels = async (testId: string): Promise<string[]> => {
    (byTestId(testId)?.querySelector('[data-testid="ui-select-trigger"]') as HTMLElement).click();
    await settle();
    const labels = Array.from(document.querySelectorAll('[data-testid="ui-option"]')).map((option) => option.textContent?.trim() ?? '');
    (byTestId(testId)?.querySelector('[data-testid="ui-select-trigger"]') as HTMLElement).click();
    await settle();
    return labels;
  };

  beforeEach(() => {
    persona.hasBoardRole.set(true);
    persona.hasProjectRole.set(true);
    foundationContext.set(false);
    phone = false;
    TestBed.configureTestingModule({
      providers: [
        { provide: PersonaService, useValue: persona },
        { provide: ProjectContextService, useValue: { isFoundationContext: foundationContext } },
        { provide: MeetingsHomeFeed, useValue: feedScope },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: phone, breakpoints: {} }) } },
      ],
    });
  });

  afterEach(() => {
    fixture.destroy();
    outside.remove();
    vi.restoreAllMocks();
  });

  describe('panel width', () => {
    const popoverWidth = (): number | null => fixture.debugElement.query(By.directive(UiButtonComponent)).componentInstance.popoverWidth();

    it('is 344px above the phone breakpoint', async () => {
      await render();
      await open();

      expect(popoverWidth()).toBe(344);
    });

    it('spans the toolbar row on phones', async () => {
      phone = true;
      await render();
      await settle();
      vi.spyOn(fixture.nativeElement as HTMLElement, 'offsetWidth', 'get').mockReturnValue(90);
      vi.spyOn((fixture.nativeElement as HTMLElement).parentElement as HTMLElement, 'offsetWidth', 'get').mockReturnValue(343);
      await open();

      expect(popoverWidth()).toBe(343);
    });
  });

  it('shows the applied-filter count on the button', async () => {
    await render({ ...MEETINGS_HOME_DEFAULT_FILTERS, project: 'p-1', organizedByMe: true });

    expect(byTestId('meetings-home-filters-count')?.textContent?.trim()).toBe('2');
    expect(button('meetings-home-filters-button').getAttribute('aria-label')).toBe('Filters, 2 applied');
  });

  it('shows no count while nothing is applied', async () => {
    await render();

    expect(byTestId('meetings-home-filters-count')).toBeNull();
    expect(button('meetings-home-filters-button').getAttribute('aria-label')).toBeNull();
  });

  it('offers Project from the rows, every meeting type, RSVP and both switches on Upcoming', async () => {
    await render();
    await open();

    expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'CNCF', 'OpenSSF']);
    expect(await optionLabels('meetings-home-filters-type')).toEqual(['All types', 'Board', 'Maintainers', 'Marketing', 'Technical', 'Legal', 'Other']);
    expect(await optionLabels('meetings-home-filters-rsvp')).toEqual(['Any RSVP', 'Needs response', 'Going', 'Not going', 'Maybe']);
    expect(byTestId('meetings-home-filters-organized')?.textContent).toContain('Organized by me');
    expect(byTestId('meetings-home-filters-hide-declined')?.textContent).toContain('Hide declined meeting series');
  });

  it('leaves out the Me lens filters on a project or foundation list', async () => {
    feedScope.scope = 'project';
    await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', [ROWS[1], ROWS[2]]);
    feedScope.scope = 'me';
    await open();

    expect(byTestId('meetings-home-filters-type')).toBeTruthy();
    for (const testId of [
      'meetings-home-filters-foundation',
      'meetings-home-filters-project',
      'meetings-home-filters-rsvp',
      'meetings-home-filters-organized',
    ]) {
      expect(byTestId(testId)).toBeNull();
    }
  });

  it('offers only Project and Meeting type on Past', async () => {
    await render(MEETINGS_HOME_DEFAULT_FILTERS, 'past');
    await open();

    expect(byTestId('meetings-home-filters-project')).toBeTruthy();
    expect(byTestId('meetings-home-filters-type')).toBeTruthy();
    expect(byTestId('meetings-home-filters-rsvp')).toBeNull();
    expect(byTestId('meetings-home-filters-organized')).toBeNull();
    expect(byTestId('meetings-home-filters-hide-declined')).toBeNull();
  });

  describe('project lens', () => {
    const PROJECT_ROWS = [
      row('tsc', { project_uid: 'p-1', project_name: 'Kubernetes', meeting_type: 'Technical', committees: [{ uid: 'c-1', name: 'TOC' }] }),
      row('wg', {
        project_uid: 'p-2',
        project_name: 'Envoy',
        meeting_type: ' technical ',
        committees: [
          { uid: 'c-2', name: 'Docs WG' },
          { uid: 'c-1', name: 'TOC' },
        ],
      }),
      row('board', {
        project_uid: 'f-1',
        project_name: 'CNCF',
        is_foundation: true,
        meeting_type: 'Board',
        committees: [{ uid: 'c-3', name: 'Governing Board' }],
      }),
      row('open', { project_uid: 'p-1', project_name: 'Kubernetes', meeting_type: 'None', committees: [] }),
    ];
    const sections = (): string[] =>
      Array.from(panel()?.querySelectorAll('[data-testid^="meetings-home-filters-"]') ?? [])
        .map((element) => element.getAttribute('data-testid') ?? '')
        .filter((testId) =>
          ['project', 'group', 'group-type', 'type', 'rsvp', 'organized', 'hide-declined'].some((name) => testId === `meetings-home-filters-${name}`)
        );

    beforeEach(() => {
      feedScope.scope = 'project';
    });

    afterEach(() => {
      feedScope.scope = 'me';
    });

    it.each<[MeetingDashboardView]>([['upcoming'], ['past']])(
      'offers Project, Group, Group type and Meeting type when rows span projects on %s',
      async (tab) => {
        await render(MEETINGS_HOME_DEFAULT_FILTERS, tab, PROJECT_ROWS);
        await open();

        expect(sections()).toEqual([
          'meetings-home-filters-project',
          'meetings-home-filters-group',
          'meetings-home-filters-group-type',
          'meetings-home-filters-type',
        ]);
        expect(await optionLabels('meetings-home-filters-group')).toEqual(['All groups', 'Docs WG', 'Governing Board', 'TOC']);
        expect(await optionLabels('meetings-home-filters-group-type')).toEqual(['All group types', 'Board', 'Technical Advisory Committee', 'Working Group']);
        expect(await optionLabels('meetings-home-filters-type')).toEqual(['All types', 'Board', 'Maintainers', 'Marketing', 'Technical', 'Legal', 'Other']);
      }
    );

    it('adds Project first for a foundation, listing the projects with meetings', async () => {
      foundationContext.set(true);
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', PROJECT_ROWS);
      await open();

      expect(sections()).toEqual([
        'meetings-home-filters-project',
        'meetings-home-filters-group',
        'meetings-home-filters-group-type',
        'meetings-home-filters-type',
      ]);
      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'CNCF', 'Envoy', 'Kubernetes']);
    });

    it('adds Project for a project with sub-projects, and leaves it out for one alone', async () => {
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', ROWS, {
        projects: [
          { uid: 'p-1', name: 'Kubernetes', slug: 'k8s' },
          { uid: 'p-9', name: 'Kubernetes SIG Docs', slug: 'k8s-docs' },
        ],
        groups: [],
        complete: true,
      });
      await open();
      expect(sections()[0]).toBe('meetings-home-filters-project');
      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'Kubernetes', 'Kubernetes SIG Docs', 'OpenSSF']);
      fixture.destroy();
      outside.remove();

      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', [ROWS[1], ROWS[2]], {
        projects: [{ uid: 'p-1', name: 'Kubernetes', slug: 'k8s' }],
        groups: [],
        complete: true,
      });
      await open();
      expect(sections()).not.toContain('meetings-home-filters-project');
    });

    it('names group types by category when the group has one', async () => {
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', PROJECT_ROWS, {
        projects: [],
        groups: [{ uid: 'c-1', name: 'TOC', category: 'Technical Oversight Committee', project_uid: 'p-1' }],
        complete: true,
      });
      await open();

      expect(await optionLabels('meetings-home-filters-group-type')).toEqual(['All group types', 'Board', 'Technical Oversight Committee', 'Working Group']);
    });

    it('adds the projects, groups and group types in scope that no loaded meeting has', async () => {
      foundationContext.set(true);
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'past', PROJECT_ROWS, {
        projects: [
          { uid: 'p-1', name: 'Kubernetes', slug: 'k8s' },
          { uid: 'p-9', name: 'Archived Project', slug: 'archived' },
        ],
        groups: [
          { uid: 'c-1', name: 'TOC', category: null, project_uid: 'p-1' },
          { uid: 'c-9', name: 'Outreach Council', category: null, project_uid: 'p-9' },
          { uid: 'c-8', name: 'Legal', category: 'Legal Committee', project_uid: 'p-9' },
        ],
        complete: true,
      });
      await open();

      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'Archived Project', 'CNCF', 'Envoy', 'Kubernetes']);
      expect(await optionLabels('meetings-home-filters-group')).toEqual(['All groups', 'Docs WG', 'Governing Board', 'Legal', 'Outreach Council', 'TOC']);
      expect(await optionLabels('meetings-home-filters-group-type')).toEqual([
        'All group types',
        'Board',
        'Committee',
        'Legal Committee',
        'Technical Advisory Committee',
        'Working Group',
      ]);
    });

    it('applies the picked project, group, group type and meeting type', async () => {
      foundationContext.set(true);
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'past', PROJECT_ROWS);
      await open();
      await pick('meetings-home-filters-project', 'Envoy');
      await pick('meetings-home-filters-group', 'Docs WG');
      await pick('meetings-home-filters-group-type', 'Working Group');
      await pick('meetings-home-filters-type', 'Technical');

      expect(emitted.at(-1)).toEqual({ ...MEETINGS_HOME_DEFAULT_FILTERS, project: 'p-2', group: 'c-2', groupType: 'Working Group', meetingType: 'Technical' });
    });

    it('counts the group filters on the button and maps "All" back to no filter', async () => {
      await render({ ...MEETINGS_HOME_DEFAULT_FILTERS, group: 'c-1', groupType: 'Board' }, 'upcoming', PROJECT_ROWS);
      expect(byTestId('meetings-home-filters-count')?.textContent?.trim()).toBe('2');

      await open();
      await pick('meetings-home-filters-group', 'All groups');
      await pick('meetings-home-filters-group-type', 'All group types');

      expect(emitted.at(-1)).toEqual(MEETINGS_HOME_DEFAULT_FILTERS);
    });
  });

  describe('foundation', () => {
    it.each<[MeetingDashboardView, string, MeetingHomeRow[], string[] | null]>([
      ['upcoming', 'no foundation', ROWS, null],
      ['upcoming', 'one foundation', [CNCF, ...ROWS], ['All foundations', 'CNCF']],
      ['upcoming', 'several foundations', FOUNDATION_ROWS, ['All foundations', 'CNCF', 'OpenSSF']],
      ['past', 'no foundation', ROWS, null],
      ['past', 'several foundations', FOUNDATION_ROWS, ['All foundations', 'CNCF', 'OpenSSF']],
    ])('on %s with %s, shows Foundation above Project only when it has an option', async (tab, _, rows, expected) => {
      await render(MEETINGS_HOME_DEFAULT_FILTERS, tab, rows);
      await open();

      const fields = Array.from(document.querySelectorAll('[data-testid^="meetings-home-filters-"][label]')).map((field) => field.getAttribute('label'));
      expect(fields.slice(0, 2)).toEqual(expected ? ['Foundation', 'Foundation/Project'] : ['Foundation/Project', 'Meeting type']);
      if (expected) expect(await optionLabels('meetings-home-filters-foundation')).toEqual(expected);
    });

    it('lists only non-foundation projects in Project', async () => {
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', FOUNDATION_ROWS);
      await open();

      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'Envoy', 'Kubernetes', 'Sigstore']);
    });

    it('lists foundations in Foundation/Project when Foundation is hidden', async () => {
      persona.hasBoardRole.set(false);
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', FOUNDATION_ROWS);
      await open();

      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'CNCF', 'Envoy', 'Kubernetes', 'OpenSSF', 'Sigstore']);

      await pick('meetings-home-filters-project', 'CNCF');

      expect(emitted).toEqual([{ ...MEETINGS_HOME_DEFAULT_FILTERS, project: 'f-1' }]);
    });

    it('narrows Project to the searched names and clears the search on close', async () => {
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', FOUNDATION_ROWS);
      await open();
      (byTestId('meetings-home-filters-project')?.querySelector('[data-testid="ui-select-trigger"]') as HTMLElement).click();
      await settle();
      const search = byTestId('meetings-home-filters-project-search')?.querySelector('input') as HTMLInputElement;
      search.value = 'ku';
      search.dispatchEvent(new Event('input'));
      await settle();

      expect(Array.from(document.querySelectorAll('[data-testid="ui-option"]')).map((option) => option.textContent?.trim())).toEqual(['Kubernetes']);

      search.value = 'zzz';
      search.dispatchEvent(new Event('input'));
      await settle();

      expect(document.querySelectorAll('[data-testid="ui-option"]')).toHaveLength(0);
      expect(byTestId('ui-select-empty')?.textContent).toContain('No projects match');

      (byTestId('meetings-home-filters-project')?.querySelector('[data-testid="ui-select-trigger"]') as HTMLElement).click();
      await settle();

      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'Envoy', 'Kubernetes', 'Sigstore']);
    });

    it('hides Foundation without a board role and Project without a project role', async () => {
      persona.hasBoardRole.set(false);
      persona.hasProjectRole.set(false);
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', FOUNDATION_ROWS);
      await open();

      expect(byTestId('meetings-home-filters-foundation')).toBeNull();
      expect(byTestId('meetings-home-filters-project')).toBeNull();
      expect(byTestId('meetings-home-filters-type')).toBeTruthy();
    });

    it('narrows Project to the picked foundation and applies both', async () => {
      await render(MEETINGS_HOME_DEFAULT_FILTERS, 'upcoming', FOUNDATION_ROWS);
      await open();
      await pick('meetings-home-filters-foundation', 'CNCF');

      expect(emitted).toEqual([{ ...MEETINGS_HOME_DEFAULT_FILTERS, foundation: 'f-1' }]);
      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'Envoy', 'Kubernetes']);

      await pick('meetings-home-filters-project', 'Kubernetes');

      expect(emitted.at(-1)).toEqual({ ...MEETINGS_HOME_DEFAULT_FILTERS, foundation: 'f-1', project: 'p-3' });
    });

    it("keeps a project of the picked foundation and clears another foundation's project", async () => {
      await render({ ...MEETINGS_HOME_DEFAULT_FILTERS, project: 'p-4' }, 'upcoming', FOUNDATION_ROWS);
      await open();
      await pick('meetings-home-filters-foundation', 'OpenSSF');

      expect(emitted).toEqual([{ ...MEETINGS_HOME_DEFAULT_FILTERS, foundation: 'f-2', project: 'p-4' }]);

      await pick('meetings-home-filters-foundation', 'CNCF');

      expect(emitted.at(-1)).toEqual({ ...MEETINGS_HOME_DEFAULT_FILTERS, foundation: 'f-1' });

      await pick('meetings-home-filters-foundation', 'All foundations');

      expect(await optionLabels('meetings-home-filters-project')).toEqual(['All projects', 'Envoy', 'Kubernetes', 'Sigstore']);
    });

    it('counts an applied foundation on the button', async () => {
      await render({ ...MEETINGS_HOME_DEFAULT_FILTERS, foundation: 'f-1' }, 'upcoming', FOUNDATION_ROWS);

      expect(byTestId('meetings-home-filters-count')?.textContent?.trim()).toBe('1');
    });
  });

  it('applies each change at once and keeps the popover open', async () => {
    await render();
    await open();
    await toggle('meetings-home-filters-organized');

    expect(emitted).toEqual([{ ...MEETINGS_HOME_DEFAULT_FILTERS, organizedByMe: true }]);
    expect(panel()).toBeTruthy();

    outside.click();
    await settle();
    await open();

    expect((byTestId('meetings-home-filters-organized')?.querySelector('input') as HTMLInputElement).checked).toBe(true);
  });

  it('applies picks from the selects, mapping the "All" choices back to no filter', async () => {
    await render();
    await open();
    await pick('meetings-home-filters-project', 'CNCF');
    await pick('meetings-home-filters-rsvp', 'Needs response');

    expect(panel()).toBeTruthy();
    expect(emitted.at(-1)).toEqual({ ...MEETINGS_HOME_DEFAULT_FILTERS, project: 'p-1', rsvp: 'pending' });

    await pick('meetings-home-filters-project', 'All projects');
    expect(emitted.at(-1)).toEqual({ ...MEETINGS_HOME_DEFAULT_FILTERS, rsvp: 'pending' });
  });

  it('shows the footer, with only Reset Filters, while a filter is applied', async () => {
    await render();
    await open();

    expect(byTestId('meetings-home-filters-footer')).toBeNull();

    await toggle('meetings-home-filters-organized');
    expect(byTestId('meetings-home-filters-footer')?.querySelectorAll('button').length).toBe(1);
    expect(byTestId('meetings-home-filters-reset')).toBeTruthy();

    await toggle('meetings-home-filters-organized');
    expect(byTestId('meetings-home-filters-footer')).toBeNull();
  });

  it('shows Reset Filters for filters applied before it opened, and it clears everything and closes', async () => {
    await render({ ...MEETINGS_HOME_DEFAULT_FILTERS, project: 'p-1' });
    await open();

    button('meetings-home-filters-reset').click();
    await settle();

    expect(emitted).toEqual([MEETINGS_HOME_DEFAULT_FILTERS]);
    expect(panel()).toBeNull();
  });

  it('closes the popover when the tab changes', async () => {
    await render();
    await open();
    expect(panel()).toBeTruthy();

    fixture.componentRef.setInput('tab', 'past');
    await settle();

    expect(panel()).toBeNull();
  });
});
