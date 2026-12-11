// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { FormationCardRecord, FormationPipelineSummary, Project } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { FormationService } from '@services/formation.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectService } from '@services/project.service';
import { defer, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationCardComponent } from '../../dashboards/components/formation-card/formation-card.component';
import { FormationCompaniesSectionComponent } from '../components/formation-companies-section/formation-companies-section.component';
import { FormationPeopleCardComponent } from '../../dashboards/components/formation-people-card/formation-people-card.component';
import { FormationDetailComponent } from './formation-detail.component';

function buildProject(overrides: Partial<Project> = {}): Project {
  return { uid: 'child-uid', slug: 'child-project', name: 'Durable Agents', stage: 'Formation - Engaged', ...overrides } as Project;
}

function summary(overrides: Partial<FormationPipelineSummary> = {}): FormationPipelineSummary {
  return {
    uid: 'child-uid',
    slug: 'child-project',
    stage: 'engaged',
    announcement_date: '2099-10-25',
    formation_lead_name: 'Pat Lead',
    ...overrides,
  };
}

@Component({ selector: 'lfx-formation-card', standalone: true, template: '<div data-testid="stub-formation-card"></div>' })
class StubFormationCardComponent {
  public readonly formation = input<FormationCardRecord | null>(null);
  public readonly canEditRecord = input<boolean>(false);
  public readonly recordSaved = output<void>();
}

@Component({ selector: 'lfx-formation-companies-section', standalone: true, template: '<div data-testid="stub-formation-companies-section"></div>' })
class StubFormationCompaniesSectionComponent {
  public readonly projectUid = input.required<string>();
}

@Component({ selector: 'lfx-formation-people-card', standalone: true, template: '<div data-testid="stub-formation-people-card"></div>' })
class StubFormationPeopleCardComponent {
  public readonly projectSlug = input<string>('');
  public readonly projectUid = input<string>('');
  public readonly canWrite = input<boolean>(false);
}

describe('FormationDetailComponent', () => {
  let fixture: ComponentFixture<FormationDetailComponent>;
  const getProjectStrict = vi.fn();
  const messageService = { add: vi.fn() };
  const getFormationPipelineSummary = vi.fn();
  const getAccessState = vi.fn();
  /** Any FormationService method the page has no business calling (the checklist reads included) fails the test by name. */
  const unexpectedFormationCalls: string[] = [];
  const formationService = new Proxy({ getFormationPipelineSummary } as Record<string, unknown>, {
    get: (target, key) =>
      key in target
        ? target[key as string]
        : () => {
            unexpectedFormationCalls.push(String(key));
            return of(null);
          },
  });

  const render = async (slug: string | null = 'child-project'): Promise<void> => {
    const paramMap = convertToParamMap(slug ? { projectSlug: slug } : {});
    await TestBed.configureTestingModule({
      imports: [FormationDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(paramMap), snapshot: { paramMap } } },
        { provide: ProjectService, useValue: { getProjectStrict } },
        { provide: FormationService, useValue: formationService },
        { provide: ProjectApplicationService, useValue: { getAccessState } },
        { provide: MessageService, useValue: messageService },
      ],
    })
      .overrideComponent(FormationDetailComponent, {
        remove: { imports: [FormationCardComponent, FormationPeopleCardComponent, FormationCompaniesSectionComponent] },
        add: { imports: [StubFormationCardComponent, StubFormationPeopleCardComponent, StubFormationCompaniesSectionComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(FormationDetailComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (): string => fixture.nativeElement.textContent as string;

  beforeEach(() => {
    TestBed.resetTestingModule();
    getProjectStrict.mockReset();
    messageService.add.mockReset();
    getFormationPipelineSummary.mockReset();
    getFormationPipelineSummary.mockReturnValue(of(summary()));
    getAccessState.mockReset();
    getAccessState.mockReturnValue(of({ isFormationTeam: true, isLfStaff: false }));
    unexpectedFormationCalls.length = 0;
  });

  describe('header', () => {
    it('shows the "Project in formation" label, name, stage badge, expected launch and Formation Lead', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));

      await render();

      expect(getProjectStrict).toHaveBeenCalledWith('child-project');
      expect(q('formation-detail-label')?.textContent).toContain('Project in formation');
      expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Durable Agents');
      expect(q('formation-detail-stage-badge')?.textContent).toContain('Engaged');
      expect(q('formation-detail-launch')?.textContent).toContain('2099');
      expect(q('formation-detail-lead')?.textContent).toContain('Pat Lead');
    });

    it('labels a Prospect project "Draft"', async () => {
      getProjectStrict.mockReturnValue(of(buildProject({ stage: 'Prospect' })));

      await render();

      expect(q('formation-detail-stage-badge')?.textContent).toContain('Draft');
    });

    it('still renders name and stage, and hides launch and lead rather than claiming "Not set", when the summary read is refused', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getFormationPipelineSummary.mockReturnValue(throwError(() => ({ status: 403 })));

      await render();

      expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Durable Agents');
      expect(q('formation-detail-stage-badge')).not.toBeNull();
      expect(q('formation-detail-summary')).toBeNull();
      expect(text()).not.toContain('Not set');
    });

    it('shows "Not set" only for a loaded summary whose fields are empty', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getFormationPipelineSummary.mockReturnValue(of(summary({ announcement_date: null, formation_lead_name: null })));

      await render();

      expect(q('formation-detail-launch')?.textContent).toContain('Not set');
      expect(q('formation-detail-lead')?.textContent).toContain('Not set');
    });

    it('looks the summary up by project uid, never by name', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));

      await render();

      expect(getFormationPipelineSummary).toHaveBeenCalledWith('child-uid');
    });

    it('says "Engaged", not "Formation - Engaged", in the badge', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));

      await render();

      expect(q('formation-detail-stage-badge')?.textContent?.trim()).toBe('Engaged');
      expect(text()).not.toContain('Formation - ');
    });
  });

  describe('stage strip', () => {
    it.each([
      ['Prospect', 'prospect'],
      ['Formation - Exploratory', 'exploratory'],
      ['Formation - Engaged', 'engaged'],
    ])('marks the %s stage current', async (stage, current) => {
      getProjectStrict.mockReturnValue(of(buildProject({ stage })));

      await render();

      for (const key of ['prospect', 'exploratory', 'engaged', 'active']) {
        const expected = key === current ? 'current' : null;
        const state = q(`formation-stage-${key}`)?.getAttribute('data-state');
        if (expected) expect(state).toBe('current');
        else expect(state).not.toBe('current');
      }
      expect(q(`formation-stage-${current}`)?.getAttribute('aria-current')).toBe('step');
    });

    it('lists Draft, Exploratory, Engaged and Active in order, without dates when none exist', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));

      await render();

      const labels = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="formation-stage-strip"] li')).map((li) =>
        (li as HTMLElement).querySelector('span')?.textContent?.trim()
      );
      expect(labels).toEqual(['Draft', 'Exploratory', 'Engaged', 'Active']);
      expect(fixture.nativeElement.querySelector('[data-testid^="formation-stage-date-"]')).toBeNull();
    });

    it('shows On hold as a badge with no step current', async () => {
      getProjectStrict.mockReturnValue(of(buildProject({ stage: 'Formation - On Hold' })));

      await render();

      expect(q('formation-detail-stage-badge')?.textContent).toContain('On hold');
      expect(fixture.nativeElement.querySelector('[data-state="current"]')).toBeNull();
    });
  });

  describe('formation items section is gone', () => {
    const lookups: [string, () => unknown][] = [
      ['loading', () => new Subject<Project>()],
      ['not-found', () => throwError(() => ({ status: 404 }))],
      ['error', () => throwError(() => ({ status: 500 }))],
      ['post-formation', () => of(buildProject({ stage: 'Active' }))],
      ['draft', () => of(buildProject({ stage: 'Prospect' }))],
      ['in formation', () => of(buildProject())],
    ];

    it.each(lookups)('renders no items section, checklist wording or counts in the %s state', async (_state, lookup) => {
      getProjectStrict.mockReturnValue(lookup());

      await render();

      expect(fixture.nativeElement.querySelector('lfx-formation-checklist-section')).toBeNull();
      expect(text()).not.toMatch(/checklist|formation items|\d+ of \d+|blocking/i);
      expect(unexpectedFormationCalls).toEqual([]);
    });
  });

  it('renders a Draft project with its sidebar and no checklist read', async () => {
    getProjectStrict.mockReturnValue(of(buildProject({ stage: 'Prospect' })));

    await render();

    expect(unexpectedFormationCalls).toEqual([]);

    expect(q('formation-detail-error')).toBeNull();
    expect(q('formation-detail-not-found')).toBeNull();
    expect(q('formation-stage-prospect')?.getAttribute('data-state')).toBe('current');
  });

  it.each([
    ['Active', 'It has completed formation.'],
    ['Archived', 'It has been archived.'],
  ])('replaces the body for a %s project and skips the pipeline lookup', async (stage, subtitle) => {
    getProjectStrict.mockReturnValue(of(buildProject({ stage })));

    await render();

    expect(q('formation-detail-not-in-formation')?.textContent).toContain(subtitle);
    expect(fixture.nativeElement.querySelector('h1')).toBeNull();
    expect(q('formation-stage-strip')).toBeNull();
    expect(getFormationPipelineSummary).not.toHaveBeenCalled();
  });

  it('shows the loading skeleton while the project lookup is in flight', async () => {
    getProjectStrict.mockReturnValue(new Subject<Project>());

    await render();

    expect(q('formation-detail-loading')).not.toBeNull();
    expect(q('formation-detail-header')).toBeNull();
  });

  it.each([400, 404])('shows the not-found state when the lookup fails with %s', async (status) => {
    getProjectStrict.mockReturnValue(throwError(() => ({ status })));

    await render('unknown-project');

    expect(q('formation-detail-not-found')).not.toBeNull();
    expect(q('formation-detail-error')).toBeNull();
  });

  it('shows a retryable error state on a transient failure, and Retry recovers', async () => {
    getProjectStrict.mockReturnValueOnce(throwError(() => ({ status: 500 }))).mockReturnValueOnce(of(buildProject()));

    await render();

    expect(q('formation-detail-error')).not.toBeNull();
    expect(q('formation-detail-not-found')).toBeNull();

    (q('formation-detail-retry') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(q('formation-detail-error')).toBeNull();
    expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Durable Agents');
  });

  it.each(['Formation - Disengaged', 'Some Unrecognized Stage'])('still opens a %s project instead of dead-ending', async (stage) => {
    getProjectStrict.mockReturnValue(of(buildProject({ stage })));

    await render();

    expect(q('formation-detail-header')).not.toBeNull();
    expect(q('formation-detail-not-in-formation')).toBeNull();
  });

  describe('sidebar cards (#5134)', () => {
    const cardOf = (): StubFormationCardComponent =>
      fixture.debugElement.query((node) => node.componentInstance instanceof StubFormationCardComponent).componentInstance as StubFormationCardComponent;
    const peopleOf = (): StubFormationPeopleCardComponent =>
      fixture.debugElement.query((node) => node.componentInstance instanceof StubFormationPeopleCardComponent)
        .componentInstance as StubFormationPeopleCardComponent;

    it('renders the formation and people cards from the project record, with no checklist read', async () => {
      getProjectStrict.mockReturnValue(of(buildProject({ writer: true })));

      await render();

      const sidebar = q('formation-detail-sidebar');
      expect(sidebar?.querySelector('[data-testid="stub-formation-card"]')).not.toBeNull();
      expect(sidebar?.querySelector('[data-testid="stub-formation-people-card"]')).not.toBeNull();
      expect(unexpectedFormationCalls).toEqual([]);
      expect(cardOf().formation()).toEqual({
        parent_project_uid: 'child-uid',
        parent_project_slug: 'child-project',
        sub_stage_raw: 'Formation - Engaged',
        announcement_date: '2099-10-25',
      });
      expect(peopleOf().projectSlug()).toBe('child-project');
      expect(peopleOf().projectUid()).toBe('child-uid');
      expect(peopleOf().canWrite()).toBe(true);
    });

    it('also renders the cards for a Draft project', async () => {
      getProjectStrict.mockReturnValue(of(buildProject({ stage: 'Prospect' })));

      await render();

      expect(q('formation-detail-sidebar')).not.toBeNull();
      expect(unexpectedFormationCalls).toEqual([]);
    });

    it.each([
      ['a writer on the formation team', true, true, true],
      ['a writer who is not on the formation team', true, false, false],
      ['a formation-team member who is not a writer', false, true, false],
    ])('lets %s edit the stage and legal entity: %s', async (_who, writer, isFormationTeam, expected) => {
      getProjectStrict.mockReturnValue(of(buildProject({ writer })));
      getAccessState.mockReturnValue(of({ isFormationTeam, isLfStaff: false }));

      await render();

      expect(cardOf().canEditRecord()).toBe(expected);
    });

    it('omits the card launch date, rather than showing "Not set", when the summary read is refused', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getFormationPipelineSummary.mockReturnValue(throwError(() => ({ status: 403 })));

      await render();

      expect(cardOf().formation()).toEqual({ parent_project_uid: 'child-uid', parent_project_slug: 'child-project', sub_stage_raw: 'Formation - Engaged' });
    });

    it('re-reads the project and the summary when the card reports a save, and the header and strip follow the new stage', async () => {
      getProjectStrict.mockReturnValueOnce(of(buildProject())).mockReturnValueOnce(of(buildProject({ stage: 'Formation - Exploratory' })));

      await render();
      expect(q('formation-detail-stage-badge')?.textContent?.trim()).toBe('Engaged');
      expect(getFormationPipelineSummary).toHaveBeenCalledTimes(1);

      cardOf().recordSaved.emit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(getProjectStrict).toHaveBeenCalledTimes(2);
      expect(getFormationPipelineSummary).toHaveBeenCalledTimes(2);
      expect(q('formation-detail-stage-badge')?.textContent?.trim()).toBe('Exploratory');
      expect(q('formation-stage-exploratory')?.getAttribute('aria-current')).toBe('step');
      expect(q('formation-detail-loading')).toBeNull();
    });

    it('retries the re-read once, then warns that the page could not refresh instead of silently keeping the old stage', async () => {
      let subscriptions = 0;
      getProjectStrict.mockReturnValueOnce(of(buildProject())).mockReturnValueOnce(defer(() => (subscriptions++, throwError(() => ({ status: 502 })))));

      await render();
      cardOf().recordSaved.emit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(subscriptions).toBe(2);
      expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn' }));
      expect(q('formation-detail-stage-badge')?.textContent?.trim()).toBe('Engaged');
    });

    it.each([
      ['Active', 'It has completed formation.'],
      ['Archived', 'It has been archived.'],
    ])('swaps to the not-in-formation body when a save moves the stage to %s', async (stage, subtitle) => {
      getProjectStrict.mockReturnValueOnce(of(buildProject())).mockReturnValueOnce(of(buildProject({ stage })));

      await render();
      cardOf().recordSaved.emit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(q('formation-detail-not-in-formation')?.textContent).toContain(subtitle);
      expect(q('formation-detail-label')).toBeNull();
    });
  });

  describe('transient read failures', () => {
    it('offers a retry in the header when the summary read fails with a 5xx, but not when it is refused', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getFormationPipelineSummary.mockReturnValueOnce(throwError(() => ({ status: 502 }))).mockReturnValueOnce(of(summary()));

      await render();
      expect(q('formation-detail-summary-error')).not.toBeNull();

      (q('formation-detail-summary-retry') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(q('formation-detail-summary-error')).toBeNull();
      expect(q('formation-detail-lead')?.textContent).toContain('Pat Lead');
    });

    it('shows no summary retry when the read is refused (403)', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getFormationPipelineSummary.mockReturnValue(throwError(() => ({ status: 403 })));

      await render();

      expect(q('formation-detail-summary-error')).toBeNull();
    });
  });

  it('keeps the back link pointed at the formations queue', async () => {
    getProjectStrict.mockReturnValue(of(buildProject()));

    await render();

    expect((q('formation-detail-back') as HTMLAnchorElement).getAttribute('href')).toBe('/foundation/formations');
  });
});
