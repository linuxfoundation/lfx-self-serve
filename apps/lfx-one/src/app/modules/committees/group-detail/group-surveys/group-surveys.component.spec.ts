// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Redesigned group Surveys tab: the v1 surveys table logic behind the list toolbar and a uikit table. Synthetic data only.

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { Survey } from '@lfx-one/shared/interfaces';
import { ConfirmationService, MessageService } from 'primeng/api';
import { describe, expect, it, vi } from 'vitest';

import { GroupSurveysComponent } from './group-surveys.component';

const survey = (overrides: Partial<Survey>): Survey => ({
  uid: 'survey',
  survey_title: 'Survey',
  survey_status: 'open',
  survey_cutoff_date: null,
  is_nps_survey: false,
  is_project_survey: false,
  committees: [],
  committee_category: '',
  total_responses: 0,
  total_recipients: 10,
  created_at: '2026-10-01T00:00:00Z',
  last_modified_at: '2026-10-01T00:00:00Z',
  creator_name: 'Sam Example',
  ...overrides,
});
const SURVEYS: Survey[] = [
  survey({
    uid: 's-open',
    survey_title: 'Roadmap poll',
    survey_cutoff_date: '2999-01-01T00:00:00Z',
    total_responses: 3,
    response_status: 'responded',
    survey_link: 'https://survey.example/open',
  }),
  survey({ uid: 's-new', survey_title: 'Meeting time', survey_cutoff_date: '2999-02-01T00:00:00Z', survey_link: 'https://survey.example/new' }),
  survey({ uid: 's-draft', survey_title: 'Board NPS', survey_status: 'draft', is_nps_survey: true, total_recipients: 0 }),
  survey({ uid: 's-closed', survey_title: 'Retro', survey_status: 'closed', survey_cutoff_date: '2026-11-01T00:00:00Z', total_responses: 8 }),
];

/** Same logic with no template, for tests that only read signals. */
@Component({ selector: 'lfx-group-surveys-state', template: '' })
class GroupSurveysStateComponent extends GroupSurveysComponent {}

/** Reaches the protected view state the template binds to. */
type SurveysState = GroupSurveysComponent & {
  views: () => { value: string; label: string; count?: number }[];
  rows: () => { uid: string; statusLabel: string; statusTone: string; action: string | null; canDelete: boolean; responses: unknown }[];
  filterChips: () => { key: string; label: string }[];
  onView: (view: string) => void;
  setType: (value: string | null) => void;
  onDeleteSurvey: (survey: Survey) => void;
  confirmDelete: () => void;
};

describe('GroupSurveysComponent', () => {
  let fixture: ComponentFixture<GroupSurveysComponent>;
  const STATE_ONLY = GroupSurveysStateComponent;

  async function setup(manager: boolean, type: Type<GroupSurveysComponent> = GroupSurveysComponent, surveys: Survey[] = SURVEYS): Promise<SurveysState> {
    TestBed.configureTestingModule({
      imports: [type],
      providers: [provideNoopAnimations(), provideRouter([]), provideHttpClient(), provideHttpClientTesting(), ConfirmationService, MessageService],
    });
    fixture = TestBed.createComponent(type);
    fixture.componentRef.setInput('surveys', surveys);
    fixture.componentRef.setInput('hasPMOAccess', manager);
    fixture.componentRef.setInput('committeeUid', 'committee-1');
    await fixture.whenStable();
    return fixture.componentInstance as SurveysState;
  }

  const q = (id: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`));

  it('gives managers a Draft view, plain statuses, Edit and Delete on drafts and Results elsewhere', async () => {
    const page = await setup(true, STATE_ONLY);

    expect(page.views()).toEqual([
      { value: 'all', label: 'All', count: 4 },
      { value: 'open', label: 'Open', count: 2 },
      { value: 'draft', label: 'Draft', count: 1 },
      { value: 'closed', label: 'Closed', count: 1 },
    ]);
    expect(page.rows().map((row) => [row.uid, row.statusLabel, row.statusTone, row.action, row.canDelete])).toEqual([
      ['s-open', 'Open', 'accent', 'results', false],
      ['s-new', 'Open', 'accent', 'results', false],
      ['s-draft', 'Draft', 'neutral', 'edit', true],
      ['s-closed', 'Closed', 'neutral', 'results', false],
    ]);
    expect(page.rows()[2].responses).toBeNull();

    page.onView('draft');
    expect(page.rows().map((row) => row.uid)).toEqual(['s-draft']);
    page.onView('all');
    page.setType('nps');
    expect(page.filterChips()).toEqual([{ key: 'type', prefix: 'Type:', label: 'NPS Survey' }]);
    expect(page.rows().map((row) => row.uid)).toEqual(['s-draft']);
  });

  it('asks the page to delete a draft after the confirmation, and holds Delete while it runs', async () => {
    const page = await setup(true);
    const deleted = vi.fn();
    page.delete.subscribe(deleted);

    page.onDeleteSurvey(SURVEYS[2]);
    page.confirmDelete();
    expect(deleted).toHaveBeenCalledWith(SURVEYS[2]);

    fixture.componentRef.setInput('deleting', true);
    await fixture.whenStable();
    expect(q('group-surveys-delete')[0].querySelector('button')?.disabled).toBe(true);
  });

  it('tells an empty group, an empty view and a filtered list apart', async () => {
    const page = await setup(true, GroupSurveysComponent, []);
    expect(q('group-surveys-empty')).toHaveLength(1);

    fixture.componentRef.setInput('surveys', SURVEYS.slice(0, 2));
    page.onView('closed');
    await fixture.whenStable();
    expect(q('group-surveys-view-empty')[0].textContent).toContain('No closed surveys');

    page.onView('all');
    page.setType('nps');
    await fixture.whenStable();
    expect(q('group-surveys-no-results')).toHaveLength(1);
  });

  it('shows members Submitted or Open, Take Survey or Update, and no Draft view or Create button', async () => {
    const page = await setup(false);

    expect(page.views().map((view) => view.value)).toEqual(['all', 'open', 'closed']);
    expect(q('group-surveys-status').map((cell) => cell.textContent?.trim())).toEqual(['Submitted', 'Open', 'Draft', 'Closed']);
    expect(q('group-surveys-update')[0].querySelector('a')?.getAttribute('href')).toBe('https://survey.example/open');
    expect(q('group-surveys-take')[0].querySelector('a')?.getAttribute('href')).toBe('https://survey.example/new');
    expect([...q('group-surveys-take'), ...q('group-surveys-update')].map((el) => el.getAttribute('data-dd-privacy'))).toEqual(['mask', 'mask']);
    expect(q('group-surveys-results')).toHaveLength(1);
    expect(q('group-surveys-create')).toHaveLength(0);
    expect(q('group-surveys-delete')).toHaveLength(0);
  });

  it('gives an invited member Take Survey or Update and a member who was not invited Results', async () => {
    const page = await setup(false, STATE_ONLY, [
      survey({ uid: 's-invited', survey_link: 'https://survey.example/invited' }),
      survey({ uid: 's-responded', survey_link: 'https://survey.example/responded', response_status: 'responded' }),
      survey({ uid: 's-not-invited' }),
    ]);

    expect(Object.fromEntries(page.rows().map((row) => [row.uid, row.action]))).toEqual({
      's-invited': 'take',
      's-responded': 'update',
      's-not-invited': 'results',
    });
  });

  it('renders the manager table with the Create button, responses and draft actions', async () => {
    await setup(true);

    expect(q('group-surveys-create')).toHaveLength(1);
    expect(q('group-surveys-responses').map((cell) => cell.textContent?.trim().split('\n')[0])).toEqual(['3 of 10', '0 of 10', '—', '8 of 10']);
    expect(q('group-surveys-edit')).toHaveLength(1);
    expect(q('group-surveys-delete')).toHaveLength(1);
    expect(q('group-surveys-results')).toHaveLength(3);
  });
});
