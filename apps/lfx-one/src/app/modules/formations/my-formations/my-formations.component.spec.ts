// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { MyFormationRow, MyFormationsResponse, ProjectApplicationAccessState } from '@lfx-one/shared/interfaces';
import { FormationService } from '@services/formation.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectService } from '@services/project.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { BehaviorSubject, NEVER, Observable, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MyFormationsComponent } from './my-formations.component';

const formation = (overrides: Partial<MyFormationRow> = {}): MyFormationRow => ({
  uid: 'formation-1',
  slug: 'acme-project',
  name: 'Acme Project',
  stage: 'exploratory',
  announcement_date: null,
  next_meeting_start: null,
  ...overrides,
});

const complete = (formations: MyFormationRow[]): MyFormationsResponse => ({ formations, state: 'complete' });

function rowIds(fixture: ComponentFixture<MyFormationsComponent>): string[] {
  return Array.from(fixture.nativeElement.querySelectorAll('[data-testid^="my-formations-row-"]')).map(
    (row) => (row as HTMLElement).getAttribute('data-testid') ?? ''
  );
}

function byTestId(fixture: ComponentFixture<MyFormationsComponent>, testId: string): HTMLElement | null {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

async function settle(fixture: ComponentFixture<MyFormationsComponent>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const NO_ACCESS: ProjectApplicationAccessState = { isFormationTeam: false, isLfStaff: false };

async function render(
  response: MyFormationsResponse,
  access$: Observable<ProjectApplicationAccessState> = of(NO_ACCESS)
): Promise<{
  fixture: ComponentFixture<MyFormationsComponent>;
  work$: BehaviorSubject<MyFormationsResponse>;
  invalidateMyFormations: ReturnType<typeof vi.fn>;
}> {
  const work$ = new BehaviorSubject<MyFormationsResponse>(response);
  const invalidateMyFormations = vi.fn();

  await TestBed.configureTestingModule({
    imports: [MyFormationsComponent],
    providers: [
      provideRouter([]),
      { provide: FormationService, useValue: { getMyFormations: () => work$.asObservable(), invalidateMyFormations } },
      { provide: ProjectApplicationService, useValue: { getAccessState: () => access$ } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(MyFormationsComponent);
  await settle(fixture);
  return { fixture, work$, invalidateMyFormations };
}

describe('MyFormationsComponent (#7028)', () => {
  it('renders one row per formation with Stage, Expected launch and Next meeting, and nothing from the retired checklist', async () => {
    const { fixture } = await render(complete([formation({ announcement_date: '2999-10-25', next_meeting_start: '2999-09-01T15:00:00Z' })]));

    expect(rowIds(fixture)).toEqual(['my-formations-row-formation-1']);
    expect(byTestId(fixture, 'my-formations-open-formation-1')?.textContent).toContain('Acme Project');
    expect(byTestId(fixture, 'my-formations-stage-formation-1')?.textContent).toContain('Exploratory');
    expect(byTestId(fixture, 'my-formations-launch-formation-1')?.textContent).toContain('Oct 25');
    expect(byTestId(fixture, 'my-formations-next-meeting-formation-1')?.textContent).toContain('Sep 1');

    const headers = Array.from(fixture.nativeElement.querySelectorAll('th')).map((th) => (th as HTMLElement).textContent?.trim());
    expect(headers).toEqual(['Formation', 'Stage', 'Expected launch', 'Next meeting']);
    expect(fixture.nativeElement.textContent).not.toMatch(/checklist|\d+ of \d+|blocking|your items|progress/i);
    expect(fixture.nativeElement.querySelector('[role="progressbar"]')).toBeNull();
  });

  it('shows "Not set" for a missing launch and "No meeting scheduled" for a missing next meeting', async () => {
    const { fixture } = await render(complete([formation()]));

    expect(byTestId(fixture, 'my-formations-launch-formation-1')?.textContent).toContain('Not set');
    expect(byTestId(fixture, 'my-formations-next-meeting-formation-1')?.textContent?.trim()).toBe('No meeting scheduled');
  });

  it("links each formation name to the project's overview in its own project context, never the retired checklist page", async () => {
    const { fixture } = await render(complete([formation({ slug: 'cascade-data-alliance' })]));

    expect(byTestId(fixture, 'my-formations-open-formation-1')?.getAttribute('href')).toBe('/project/overview?project=cascade-data-alliance');
  });

  it('orders rows by soonest expected launch, an unset launch last, then by name', async () => {
    const { fixture } = await render(
      complete([
        formation({ uid: 'no-date', name: 'Alpha' }),
        formation({ uid: 'later', name: 'Beta', announcement_date: '2999-12-01' }),
        formation({ uid: 'sooner', name: 'Zeta', announcement_date: '2999-06-01' }),
      ])
    );

    expect(rowIds(fixture)).toEqual(['my-formations-row-sooner', 'my-formations-row-later', 'my-formations-row-no-date']);
  });

  it('puts a count on each stage pill, for the live pipeline stages only', async () => {
    const { fixture } = await render(
      complete([formation({ uid: 'a', stage: 'prospect' }), formation({ uid: 'b', stage: 'engaged' }), formation({ uid: 'c', stage: 'engaged' })])
    );

    expect(byTestId(fixture, 'filter-pill-all')?.textContent).toContain('All (3)');
    expect(byTestId(fixture, 'filter-pill-prospect')?.textContent).toContain('Draft (1)');
    expect(byTestId(fixture, 'filter-pill-exploratory')?.textContent).toContain('Exploratory (0)');
    expect(byTestId(fixture, 'filter-pill-engaged')?.textContent).toContain('Engaged (2)');
    expect(byTestId(fixture, 'filter-pill-on_hold')?.textContent).toContain('On hold (0)');
    expect(byTestId(fixture, 'filter-pill-disengaged')).toBeNull();
    expect(byTestId(fixture, 'filter-pill-archived')).toBeNull();
  });

  it('keeps plain pill labels for a partial response, whose totals may be missing formations', async () => {
    const { fixture } = await render({ formations: [formation()], state: 'partial' });

    expect(byTestId(fixture, 'filter-pill-all')?.textContent?.trim()).toBe('All');
  });

  it('filters rows by the stage tab', async () => {
    const { fixture } = await render(complete([formation({ uid: 'x', stage: 'engaged' }), formation({ uid: 'y', stage: 'prospect' })]));

    (byTestId(fixture, 'filter-pill-engaged') as HTMLButtonElement).click();
    await settle(fixture);

    expect(rowIds(fixture)).toEqual(['my-formations-row-x']);
  });

  it('filters rows by the debounced search term against the formation name, and Reset restores every row', async () => {
    const { fixture } = await render(complete([formation({ uid: 'x', name: 'Cascade Data' }), formation({ uid: 'y', name: 'Other Thing' })]));
    const component = fixture.componentInstance;

    component.searchForm.controls.search.setValue('cascade');
    await new Promise((resolve) => setTimeout(resolve, 250));
    await settle(fixture);
    expect(rowIds(fixture)).toEqual(['my-formations-row-x']);

    component.searchForm.controls.search.setValue('nomatch');
    await new Promise((resolve) => setTimeout(resolve, 250));
    await settle(fixture);
    expect(rowIds(fixture)).toHaveLength(0);
    expect(byTestId(fixture, 'my-formations-no-results')).not.toBeNull();

    (byTestId(fixture, 'my-formations-no-results')?.querySelector('button') as HTMLButtonElement).click();
    await settle(fixture);
    expect(rowIds(fixture)).toHaveLength(2);
  });

  it('sends the paginator back to the first page when a filter narrows the list', async () => {
    const many = Array.from({ length: 12 }, (_unused, index) => formation({ uid: `f-${index}`, name: `Project ${index}` }));
    const { fixture } = await render(complete(many));
    const component = fixture.componentInstance;

    component['onPage']({ first: 10, rows: 10 });
    component.searchForm.controls.search.setValue('Project 1');
    await new Promise((resolve) => setTimeout(resolve, 250));
    await settle(fixture);

    expect(component['first']()).toBe(0);
  });

  it('shows the page-level empty state when a non-team caller has no formations', async () => {
    const { fixture } = await render(complete([]));

    expect(byTestId(fixture, 'my-formations-empty-state')).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-empty-state')?.textContent).not.toMatch(/checklist|formation items/i);
    expect(byTestId(fixture, 'my-formations-card')).toBeNull();
    expect(byTestId(fixture, 'my-formations-error')).toBeNull();
  });

  it('treats a partial response that still carries rows as data, not an error', async () => {
    const { fixture } = await render({ formations: [formation()], state: 'partial' });

    expect(rowIds(fixture)).toEqual(['my-formations-row-formation-1']);
    expect(byTestId(fixture, 'my-formations-error')).toBeNull();
  });

  it('shows the error state, not the empty state, for a partial response with no rows', async () => {
    const { fixture } = await render({ formations: [], state: 'partial' });

    expect(byTestId(fixture, 'my-formations-error')).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-empty-state')).toBeNull();
  });

  it('shows the inline error when the read is unavailable, and Retry re-arms loading, invalidates the shared read and renders the new response', async () => {
    const { fixture, work$, invalidateMyFormations } = await render({ formations: [], state: 'unavailable' });

    expect(byTestId(fixture, 'my-formations-error')).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-empty-state')).toBeNull();

    (byTestId(fixture, 'my-formations-retry') as HTMLButtonElement).click();
    await settle(fixture);

    expect(invalidateMyFormations).toHaveBeenCalledTimes(1);
    expect(byTestId(fixture, 'my-formations-error')).toBeNull();
    expect(byTestId(fixture, 'my-formations-table')).not.toBeNull();

    work$.next(complete([formation()]));
    await settle(fixture);

    expect(rowIds(fixture)).toEqual(['my-formations-row-formation-1']);
    expect(byTestId(fixture, 'my-formations-error')).toBeNull();
  });
});

describe('MyFormationsComponent — Propose a project (#3037)', () => {
  const renderWithTab = async (tab: string | null): Promise<ComponentFixture<MyFormationsComponent>> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [MyFormationsComponent],
      providers: [
        provideRouter([]),
        {
          provide: FormationService,
          useValue: { getMyFormations: () => new BehaviorSubject(complete([formation()])).asObservable(), invalidateMyFormations: vi.fn() },
        },
        {
          provide: ProjectApplicationService,
          useValue: {
            getAccessState: () => of(NO_ACCESS),
            getApplications: () => of([]),
            overlay: () => signal([]),
            deletedUids: () => signal(new Set<string>()),
            reconcile: vi.fn(),
          },
        },
        { provide: ProjectService, useValue: { searchProjects: () => of([]) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        ConfirmationService,
        DialogService,
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(tab ? { tab } : {})) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(MyFormationsComponent);
    await settle(fixture);
    return fixture;
  };

  it('offers the Propose a project CTA and both page tabs', async () => {
    const fixture = await renderWithTab(null);
    expect(byTestId(fixture, 'my-formations-propose-project')).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-page-tabs-formations')).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-page-tabs-proposals')).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-proposals')).toBeNull();
    expect(rowIds(fixture)).toEqual(['my-formations-row-formation-1']);
  });

  it('shows the caller’s submitted proposals for ?tab=proposals', async () => {
    const fixture = await renderWithTab('proposals');
    expect(byTestId(fixture, 'my-formations-proposals')).not.toBeNull();
    expect(byTestId(fixture, 'project-applications-submitter')).not.toBeNull();
    expect(rowIds(fixture)).toEqual([]);
  });
});

describe('MyFormationsComponent — Pipeline callout for team and staff (#5922, #7028)', () => {
  const CALLOUT = 'my-formations-pipeline-callout';

  it.each([
    ['the formation team', { isFormationTeam: true, isLfStaff: false }],
    ['LF staff', { isFormationTeam: false, isLfStaff: true }],
    ['a formation-team member who is also LF staff', { isFormationTeam: true, isLfStaff: true }],
  ])('shows the Pipeline callout for %s, linking to the LF root Pipeline', async (_name, access) => {
    const { fixture } = await render(complete([formation()]), of(access));

    expect(byTestId(fixture, CALLOUT)?.textContent).toContain('Track every project in formation on the Pipeline.');
    const link = byTestId(fixture, 'my-formations-pipeline-link') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Open the Pipeline');
    expect(link.getAttribute('href')).toBe('/foundation/formations?project=tlf');
  });

  it('shows only the Pipeline note, not "No formations yet", to team or staff with no formations of their own', async () => {
    const { fixture } = await render(complete([]), of({ isFormationTeam: true, isLfStaff: false }));

    expect(byTestId(fixture, CALLOUT)).not.toBeNull();
    expect(byTestId(fixture, 'my-formations-empty-state')).toBeNull();
    expect(byTestId(fixture, 'my-formations-card')).toBeNull();
    expect(byTestId(fixture, 'my-formations-error')).toBeNull();
  });

  it('hides the callout for someone who is neither formation team nor LF staff', async () => {
    const { fixture } = await render(complete([formation()]), of(NO_ACCESS));
    expect(byTestId(fixture, CALLOUT)).toBeNull();
  });

  it('hides the callout while the access check is loading', async () => {
    const { fixture } = await render(complete([formation()]), NEVER);
    expect(byTestId(fixture, CALLOUT)).toBeNull();
  });

  it('renders no "checklist" wording on the page or in its aria-labels', async () => {
    const { fixture } = await render(complete([formation()]), of({ isFormationTeam: true, isLfStaff: false }));
    const ariaLabels = Array.from(fixture.nativeElement.querySelectorAll('[aria-label]')).map((el) => (el as HTMLElement).getAttribute('aria-label') ?? '');

    expect(fixture.nativeElement.textContent).not.toMatch(/checklist/i);
    expect(ariaLabels.some((label) => /project overview$/.test(label))).toBe(true);
    for (const label of ariaLabels) {
      expect(label).not.toMatch(/checklist|progress/i);
    }
    expect(byTestId(fixture, 'my-formations-description')?.textContent).not.toMatch(/checklist/i);
  });
});
