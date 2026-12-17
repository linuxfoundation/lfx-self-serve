// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Committee, WeeklyBrief, WeeklyBriefCurrentResponse } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WeeklyBriefCardComponent } from '../weekly-brief-card/weekly-brief-card.component';
import { GroupWeeklyBriefComponent } from './group-weekly-brief.component';

/** State-only subclass: the status view model needs no DOM. */
@Component({ selector: 'lfx-group-weekly-brief-state', template: '' })
class StateOnlyBriefComponent extends GroupWeeklyBriefComponent {
  public readonly statusForTest = this.status;
  public readonly hintsForTest = this.menuHints;
}

const COMMITTEE = { uid: 'c-1', name: 'TAC', project_uid: 'p-1' } as Committee;
const THROTTLE = { generates_used: 1, generates_limit: 2, regenerations_used: 0, regenerations_limit: 3, window_resets_at: '2026-08-09T00:00:00Z' };

function brief(overrides: Partial<WeeklyBrief> = {}): WeeklyBrief {
  return {
    uid: 'b-1',
    committee_uid: 'c-1',
    window_start: '2026-08-02T00:00:00Z',
    window_end: '2026-08-08T23:59:59Z',
    state: 'generated',
    brief_text: 'The group met twice.',
    source_refs: [],
    prompt_version: 'v1',
    model: 'm',
    regeneration_count: 0,
    private_source_present: false,
    created_at: '2026-08-08T00:00:00Z',
    updated_at: '2026-08-08T00:00:00Z',
    revision: 1,
    ...overrides,
  };
}

async function setup<T extends GroupWeeklyBriefComponent>(
  type: Type<T>,
  response: Observable<WeeklyBriefCurrentResponse>,
  canEdit = true
): Promise<ComponentFixture<T>> {
  const getWeeklyBrief = vi.fn(() => response);
  await TestBed.configureTestingModule({
    imports: [type],
    providers: [
      provideRouter([]),
      { provide: WeeklyBriefService, useValue: { getWeeklyBrief, listWeeklyBriefs: vi.fn(() => of({ data: [] })) } },
      { provide: FeatureFlagService, useValue: { getBooleanFlag: vi.fn(() => signal(true)) } },
      { provide: MessageService, useValue: { add: vi.fn() } },
      ConfirmationService,
      { provide: UserService, useValue: { impersonating: signal(false) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(type);
  fixture.componentRef.setInput('committee', COMMITTEE);
  fixture.componentRef.setInput('canEdit', canEdit);
  await fixture.whenStable();
  return fixture;
}

describe('GroupWeeklyBriefComponent status', () => {
  const cases: [string, Observable<WeeklyBriefCurrentResponse>, string | null][] = [
    ['a generated brief shows the card', of({ brief: brief(), throttle: THROTTLE }), null],
    ['a quiet week', of({ brief: brief({ state: 'error', error_reason: 'no_sources' }), throttle: THROTTLE }), 'quiet'],
    ['a failed generation', of({ brief: brief({ state: 'error' }), throttle: THROTTLE }), 'error'],
    ['no brief yet', of({ brief: null, throttle: THROTTLE }), 'empty'],
    ['a failed load', throwError(() => new Error('503')), 'unavailable'],
  ];

  it.each(cases)('%s', async (_name, response, key) => {
    const fixture = await setup(StateOnlyBriefComponent, response);
    expect(fixture.componentInstance.statusForTest()?.key ?? null).toBe(key);
  });

  it('shows the generating state, and offers Refresh once the poll gives up', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief({ state: 'generating' }), throttle: THROTTLE }));
    const component = fixture.componentInstance;
    expect(component.statusForTest()).toEqual(expect.objectContaining({ key: 'generating', actionLabel: '' }));
    component.pollTimedOut.set(true);
    expect(component.statusForTest()).toEqual(
      expect.objectContaining({ key: 'generating', actionLabel: 'Refresh', action: 'retry', text: 'This is taking longer than expected.' })
    );
    fixture.destroy();
  });

  it('keeps the generates-used line on the empty state for managers only', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: null, throttle: THROTTLE }));
    expect(fixture.componentInstance.statusForTest()).toEqual(
      expect.objectContaining({ actionLabel: 'Generate Brief', action: 'generate', footnote: '1/2 generates used this week' })
    );
    fixture.componentRef.setInput('canEdit', false);
    expect(fixture.componentInstance.statusForTest()).toEqual(expect.objectContaining({ actionLabel: '', footnote: '' }));
  });

  it('disables Try again and explains why once regenerations run out', async () => {
    const used = { ...THROTTLE, regenerations_used: 3 };
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief({ state: 'error' }), throttle: used }));
    expect(fixture.componentInstance.statusForTest()).toEqual(expect.objectContaining({ actionDisabled: true, footnote: 'Weekly regeneration limit reached' }));
    expect(fixture.componentInstance.hintsForTest()).toEqual(['Weekly regeneration limit reached']);
  });

  it('skips the current-activity fan-out even for a board, since the redesign has no tally', async () => {
    const fixture = await setup(StateOnlyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    const service = TestBed.inject(WeeklyBriefService) as unknown as { getWeeklyBrief: ReturnType<typeof vi.fn> };
    fixture.componentRef.setInput('committee', { ...COMMITTEE, uid: 'c-2', category: 'Board' });
    await fixture.whenStable();
    expect(fixture.componentInstance.isGoverningBoardCommittee()).toBe(true);
    expect(service.getWeeklyBrief).toHaveBeenLastCalledWith('c-2', { includeCurrentActivity: false });
  });
});

describe('GroupWeeklyBriefComponent render', () => {
  it('renders the brief with its week, private-source note and manager controls', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief({ private_source_present: true }), throttle: THROTTLE }));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#group-weekly-brief-title')?.textContent).toContain('Weekly brief');
    expect(el.querySelector('[data-testid="group-weekly-brief-body"]')?.textContent).toContain('The group met twice.');
    expect(el.querySelector('[data-testid="group-weekly-brief-week"]')?.textContent?.trim()).toBe(fixture.componentInstance.weekLabel());
    expect(el.querySelector('[data-testid="group-weekly-brief-private"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-menu-trigger"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-rating"]')).not.toBeNull();
  });

  it('hides the menu and rating from members who cannot edit', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }), false);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="group-weekly-brief-menu-trigger"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-weekly-brief-rating"]')).toBeNull();
  });

  it('answers a WeeklyBriefCardComponent query, so the overview can read its brief', async () => {
    const fixture = await setup(GroupWeeklyBriefComponent, of({ brief: brief(), throttle: THROTTLE }));
    expect(fixture.debugElement.injector.get(WeeklyBriefCardComponent)).toBe(fixture.componentInstance);
  });
});
