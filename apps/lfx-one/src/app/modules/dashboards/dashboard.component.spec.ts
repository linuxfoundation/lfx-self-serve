// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { ProjectStage } from '@lfx-one/shared/enums';
import { FeatureFlagService } from '@services/feature-flag.service';
import { LensService } from '@services/lens.service';
import { NavigationService } from '@services/navigation.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { beforeEach, describe, expect, it } from 'vitest';

import { DashboardComponent } from './dashboard.component';

import type { Lens, LensOption, Project, ProjectContext } from '@lfx-one/shared/interfaces';

/** Which dashboard renders, above all for a viewer who can read a project but has no project lens (#7120). */
describe('DashboardComponent', () => {
  const PROJECT: ProjectContext = { uid: 'uid-cascade', name: 'Cascade Data Alliance', slug: 'cascade-data-alliance' };

  const activeLens = signal<Lens>('me');
  const availableLenses = signal<LensOption[]>([]);
  const activeContext = signal<ProjectContext | null>(PROJECT);
  const stage = signal<string | null>(null);
  const stageResolved = signal(true);
  const project = signal<Project | null>(null);
  let routeLens: Lens;

  const lenses = (...ids: Lens[]): LensOption[] => ids.map((id) => ({ id }) as LensOption);

  const render = async (): Promise<ComponentFixture<DashboardComponent>> => {
    const fixture = TestBed.createComponent(DashboardComponent);
    await fixture.whenStable();
    return fixture;
  };
  const has = (fixture: ComponentFixture<DashboardComponent>, selector: string): boolean => fixture.nativeElement.querySelector(selector) !== null;

  beforeEach(() => {
    activeLens.set('me');
    availableLenses.set(lenses('me'));
    activeContext.set(PROJECT);
    stage.set(ProjectStage.FormationEngaged);
    stageResolved.set(true);
    project.set(null);
    routeLens = 'project';

    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useFactory: () => ({ snapshot: { data: { lens: routeLens } } }) },
        { provide: LensService, useValue: { activeLens, availableLenses } },
        { provide: NavigationService, useValue: { contextReady: () => signal(true) } },
        { provide: PersonaService, useValue: { personaLoaded: signal(true), allPersonas: signal([]) } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(false) } },
        {
          provide: ProjectContextService,
          useValue: { activeContext, activeProjectStage: stage, activeProjectStageResolved: stageResolved, activeProject: project },
        },
      ],
    });
    // Child dashboards are left as unknown elements: only which one is chosen matters here.
    TestBed.overrideComponent(DashboardComponent, { set: { imports: [], schemas: [NO_ERRORS_SCHEMA] } });
  });

  it('shows the project Dashboard to a viewer without the project lens while the project is in formation', async () => {
    const fixture = await render();

    expect(has(fixture, 'lfx-project-dashboard')).toBe(true);
    expect(has(fixture, 'lfx-user-dashboard')).toBe(false);
  });

  it('keeps the lens dashboard once the project has left formation', async () => {
    stage.set(ProjectStage.Active);

    const fixture = await render();

    expect(has(fixture, 'lfx-user-dashboard')).toBe(true);
    expect(has(fixture, 'lfx-project-dashboard')).toBe(false);
  });

  it('keeps the lens dashboard outside a project route', async () => {
    routeLens = 'me';

    const fixture = await render();

    expect(has(fixture, 'lfx-user-dashboard')).toBe(true);
  });

  it('keeps the lens dashboard when there is no project context', async () => {
    activeContext.set(null);

    const fixture = await render();

    expect(has(fixture, 'lfx-user-dashboard')).toBe(true);
  });

  it('leaves a viewer who has the project lens on the lens dashboard', async () => {
    availableLenses.set(lenses('me', 'project'));
    activeLens.set('project');
    stage.set(ProjectStage.Active);

    const fixture = await render();

    expect(has(fixture, 'lfx-project-dashboard')).toBe(true);
  });

  it('waits for the stage before choosing', async () => {
    stageResolved.set(false);

    const fixture = await render();

    expect(has(fixture, '[data-testid="dashboard-loading"]')).toBe(true);
    expect(has(fixture, 'lfx-user-dashboard')).toBe(false);
    expect(has(fixture, 'lfx-project-dashboard')).toBe(false);
  });

  it('keeps the Dashboard mounted while a refresh re-reads the stage', async () => {
    project.set({ uid: PROJECT.uid, stage: ProjectStage.FormationEngaged } as Project);
    const fixture = await render();
    const mounted = fixture.nativeElement.querySelector('lfx-project-dashboard');

    stageResolved.set(false);
    stage.set(null);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('lfx-project-dashboard')).toBe(mounted);
  });

  it('does not remount the Dashboard when the project lens is granted late', async () => {
    const fixture = await render();
    const mounted = fixture.nativeElement.querySelector('lfx-project-dashboard');

    availableLenses.set(lenses('me', 'project'));
    await fixture.whenStable();
    activeLens.set('project');
    await fixture.whenStable();

    expect(mounted).not.toBeNull();
    expect(fixture.nativeElement.querySelector('lfx-project-dashboard')).toBe(mounted);
  });
});
