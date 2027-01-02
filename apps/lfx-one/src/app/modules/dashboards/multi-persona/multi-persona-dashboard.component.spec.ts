// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { EnrichedPersonaProject, PersonaProjectRow } from '@lfx-one/shared/interfaces';
import { AnalyticsService } from '@services/analytics.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { FormationService } from '@services/formation.service';
import { LensService } from '@services/lens.service';
import { PendingActionsService } from '@services/pending-actions.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { SurveyService } from '@services/survey.service';
import { UserService } from '@services/user.service';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MultiPersonaDashboardComponent } from './multi-persona-dashboard.component';

interface DashboardView {
  projectRows: Signal<PersonaProjectRow[]>;
  projectCount: Signal<number>;
  foundationCount: Signal<number>;
}

const READABLE: EnrichedPersonaProject = {
  projectUid: 'uid-a',
  projectSlug: 'slug-a',
  projectName: 'Readable Project',
  parentProjectUid: null,
  isFoundation: false,
  logoUrl: null,
  description: null,
  detections: [],
  personas: ['contributor'],
};

describe('MultiPersonaDashboardComponent project list', () => {
  // The server leaves unreadable projects out of the list, so the table and tiles hold only what can be opened.
  it('lists and counts only the projects the persona response carries', async () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PersonaService,
          useValue: {
            detectedProjects: signal([READABLE]),
            allPersonas: signal(['board-member', 'contributor']),
            refreshEnrichedPersonas: vi.fn(() => of(null)),
          },
        },
        { provide: AnalyticsService, useValue: { getMultiFoundationSummary: vi.fn(() => of(null)) } },
        { provide: SurveyService, useValue: { getMySurveys: vi.fn(() => of([])) } },
        { provide: UserService, useValue: { getUserMeetings: vi.fn(() => of([])), getUserPastMeetings: vi.fn(() => of([])) } },
        { provide: PendingActionsService, useValue: { getPendingActions: vi.fn(() => of([])), invalidate: vi.fn() } },
        { provide: FormationService, useValue: { getMyFormations: vi.fn(() => of(null)) } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: vi.fn(() => signal(false)) } },
        { provide: ProjectContextService, useValue: {} },
        { provide: LensService, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
    TestBed.overrideComponent(MultiPersonaDashboardComponent, { set: { template: '', imports: [], providers: [] } });
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(MultiPersonaDashboardComponent);
    await fixture.whenStable();
    const view = fixture.componentInstance as unknown as DashboardView;

    expect(view.projectRows().map((row) => row.projectName)).toEqual(['Readable Project']);
    expect([view.projectCount(), view.foundationCount()]).toEqual([1, 0]);
  });
});
