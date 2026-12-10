// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import type { Formation, FormationChecklistResponse, FormationPipelineSummary, Project } from '@lfx-one/shared/interfaces';
import { FormationService } from '@services/formation.service';
import { ProjectService } from '@services/project.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationCardComponent } from '../../dashboards/components/formation-card/formation-card.component';
import { FormationPeopleCardComponent } from '../../dashboards/components/formation-people-card/formation-people-card.component';
import { FormationMailingListCardComponent } from '../components/formation-mailing-list-card/formation-mailing-list-card.component';
import { FormationMeetingsCardComponent } from '../components/formation-meetings-card/formation-meetings-card.component';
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

function checklistResponse(canEdit = false): FormationChecklistResponse {
  return {
    formation: { parent_project_uid: 'child-uid', parent_project_slug: 'child-project', sub_stage_raw: '' } as Formation,
    template: null,
    items: [],
    can_write: false,
    can_set_status: false,
    can_edit_record: canEdit,
  };
}

@Component({ selector: 'lfx-formation-card', standalone: true, template: '<div data-testid="stub-formation-card"></div>' })
class StubFormationCardComponent {
  public readonly formation = input<Formation | null>(null);
  public readonly canEditRecord = input<boolean>(false);
  public readonly recordSaved = output<void>();
}

@Component({ selector: 'lfx-formation-people-card', standalone: true, template: '<div data-testid="stub-formation-people-card"></div>' })
class StubFormationPeopleCardComponent {
  public readonly checklist = input<FormationChecklistResponse | null>(null);
}

@Component({
  selector: 'lfx-formation-meetings-card',
  standalone: true,
  template: '<div data-testid="stub-meetings-card">{{ projectUid() }}|{{ projectSlug() }}</div>',
})
class StubFormationMeetingsCardComponent {
  public readonly projectUid = input<string>('');
  public readonly projectSlug = input<string>('');
}

@Component({ selector: 'lfx-formation-mailing-list-card', standalone: true, template: '<div data-testid="stub-mailing-list-card">{{ projectUid() }}</div>' })
class StubFormationMailingListCardComponent {
  public readonly projectUid = input<string>('');
}

describe('FormationDetailComponent', () => {
  let fixture: ComponentFixture<FormationDetailComponent>;
  const getProjectStrict = vi.fn();
  const getFormationPipelineSummary = vi.fn();
  const getQueueFormationChecklist = vi.fn();

  const render = async (slug: string | null = 'child-project'): Promise<void> => {
    const paramMap = convertToParamMap(slug ? { projectSlug: slug } : {});
    await TestBed.configureTestingModule({
      imports: [FormationDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(paramMap), snapshot: { paramMap } } },
        { provide: ProjectService, useValue: { getProjectStrict } },
        { provide: FormationService, useValue: { getFormationPipelineSummary, getQueueFormationChecklist } },
      ],
    })
      .overrideComponent(FormationDetailComponent, {
        remove: { imports: [FormationCardComponent, FormationPeopleCardComponent, FormationMeetingsCardComponent, FormationMailingListCardComponent] },
        add: {
          imports: [StubFormationCardComponent, StubFormationPeopleCardComponent, StubFormationMeetingsCardComponent, StubFormationMailingListCardComponent],
        },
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
    getFormationPipelineSummary.mockReset();
    getFormationPipelineSummary.mockReturnValue(of(summary()));
    getQueueFormationChecklist.mockReset();
    getQueueFormationChecklist.mockReturnValue(of(checklistResponse()));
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
      expect(text()).not.toMatch(/checklist|formation items|\d+ of \d+/i);
    });
  });

  it('renders a Draft project without any checklist read and without the rail', async () => {
    getProjectStrict.mockReturnValue(of(buildProject({ stage: 'Prospect' })));

    await render();

    expect(getQueueFormationChecklist).not.toHaveBeenCalled();
    expect(q('formation-detail-sidebar')).toBeNull();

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
    expect(getQueueFormationChecklist).not.toHaveBeenCalled();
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

  describe('sidebar cards (unchanged by the items removal, #5134)', () => {
    it('still renders the formation and people cards from the checklist response', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));

      await render();

      expect(getQueueFormationChecklist).toHaveBeenCalledWith('child-project');
      const sidebar = q('formation-detail-sidebar');
      expect(sidebar?.querySelector('[data-testid="stub-formation-card"]')).not.toBeNull();
      expect(sidebar?.querySelector('[data-testid="stub-formation-people-card"]')).not.toBeNull();
    });

    it('passes can_edit_record to the card and re-reads the checklist when the card reports a save', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getQueueFormationChecklist.mockReturnValue(of(checklistResponse(true)));

      await render();

      const card = fixture.debugElement.query((node) => node.componentInstance instanceof StubFormationCardComponent)
        .componentInstance as StubFormationCardComponent;
      expect(card.canEditRecord()).toBe(true);
      expect(getQueueFormationChecklist).toHaveBeenCalledTimes(1);

      card.recordSaved.emit();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(getQueueFormationChecklist).toHaveBeenCalledTimes(2);
    });

    it('updates the header badge and strip when a stage save reloads the checklist', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      const saved = checklistResponse(true);
      saved.formation = { ...saved.formation, sub_stage_raw: 'Formation - Exploratory' } as Formation;
      const before = checklistResponse(true);
      before.formation = { ...before.formation, sub_stage_raw: 'Formation - Engaged' } as Formation;
      getQueueFormationChecklist.mockReturnValueOnce(of(before)).mockReturnValueOnce(of(saved));

      await render();
      expect(q('formation-detail-stage-badge')?.textContent?.trim()).toBe('Engaged');

      const card = fixture.debugElement.query((node) => node.componentInstance instanceof StubFormationCardComponent)
        .componentInstance as StubFormationCardComponent;
      card.recordSaved.emit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(q('formation-detail-stage-badge')?.textContent?.trim()).toBe('Exploratory');
      expect(q('formation-stage-exploratory')?.getAttribute('aria-current')).toBe('step');
    });

    it('omits the rail when the checklist read fails', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getQueueFormationChecklist.mockReturnValue(throwError(() => ({ status: 404 })));

      await render();

      expect(q('formation-detail-sidebar')).toBeNull();
      expect(fixture.nativeElement.querySelector('h1')?.textContent).toContain('Durable Agents');
    });
  });

  describe('transient read failures and post-save stage', () => {
    it('offers a retry in the rail when the checklist read fails with a 5xx, and recovers', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getQueueFormationChecklist.mockReturnValueOnce(throwError(() => ({ status: 503 }))).mockReturnValueOnce(of(checklistResponse()));

      await render();
      expect(q('formation-detail-sidebar-error')).not.toBeNull();

      (q('formation-detail-sidebar-retry') as HTMLButtonElement).click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(q('formation-detail-sidebar-error')).toBeNull();
      expect(q('formation-detail-sidebar')).not.toBeNull();
    });

    it('does not show a retry for the 404 of a project with no checklist', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      getQueueFormationChecklist.mockReturnValue(throwError(() => ({ status: 404 })));

      await render();

      expect(q('formation-detail-sidebar-error')).toBeNull();
    });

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

    it.each([
      ['Active', 'It has completed formation.'],
      ['Archived', 'It has been archived.'],
    ])('swaps to the not-in-formation body when a save moves the stage to %s', async (stage, subtitle) => {
      getProjectStrict.mockReturnValue(of(buildProject()));
      const saved = checklistResponse(true);
      saved.formation = { ...saved.formation, sub_stage_raw: stage } as Formation;
      getQueueFormationChecklist.mockReturnValueOnce(of(checklistResponse(true))).mockReturnValueOnce(of(saved));

      await render();
      const card = fixture.debugElement.query((node) => node.componentInstance instanceof StubFormationCardComponent)
        .componentInstance as StubFormationCardComponent;
      card.recordSaved.emit();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(q('formation-detail-not-in-formation')?.textContent).toContain(subtitle);
      expect(q('formation-detail-label')).toBeNull();
    });
  });

  describe('meetings and mailing list cards (#6999 A2)', () => {
    it('mounts the meetings card then the mailing list card under the stage strip, fed by the project', async () => {
      getProjectStrict.mockReturnValue(of(buildProject()));

      await render();

      const column = q('formation-detail-slots') as HTMLElement;
      const order = Array.from(column.children).map((el) => el.tagName.toLowerCase());
      expect(order).toEqual(['lfx-formation-meetings-card', 'lfx-formation-mailing-list-card']);
      expect(q('stub-meetings-card')?.textContent).toBe('child-uid|child-project');
      expect(q('stub-mailing-list-card')?.textContent).toBe('child-uid');
      const strip = q('formation-stage-strip') as HTMLElement;
      expect(strip.compareDocumentPosition(column) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it.each(['Active', 'Archived'])('hides both cards for a %s project, where the page swaps its body', async (stage) => {
      getProjectStrict.mockReturnValue(of(buildProject({ stage })));

      await render();

      expect(q('formation-detail-not-in-formation')).not.toBeNull();
      expect(q('stub-meetings-card')).toBeNull();
      expect(q('stub-mailing-list-card')).toBeNull();
    });
  });

  it('keeps the back link pointed at the formations queue', async () => {
    getProjectStrict.mockReturnValue(of(buildProject()));

    await render();

    expect((q('formation-detail-back') as HTMLAnchorElement).getAttribute('href')).toBe('/foundation/formations');
  });
});
