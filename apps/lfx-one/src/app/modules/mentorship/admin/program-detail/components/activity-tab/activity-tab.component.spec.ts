// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MentorshipActivityQuery, MentorshipActivityResponse, MentorshipProgramActivity } from '@lfx-one/shared/interfaces';
import { MentorshipAdminService } from '@services/mentorship-admin.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ActivityTabComponent } from './activity-tab.component';

/** The tab's state with no template, for the request it sends (.claude/rules/unit-test-cost.md). */
@Component({ selector: 'lfx-mentorship-activity-tab-state', template: '' })
class ActivityTabState extends ActivityTabComponent {}

describe('ActivityTabComponent', () => {
  const row = (id: string, overrides: Partial<MentorshipProgramActivity> = {}): MentorshipProgramActivity => ({
    id,
    occurredAt: new Date().toISOString(),
    subject: 'term',
    objectName: '2027 Spring',
    action: 'updated',
    label: 'Edited',
    actor: { kind: 'person', displayName: 'Jamie Rivera', avatarUrl: null },
    changes: [{ field: 'name', label: 'Name', kind: 'value', before: '2027 Term 1', after: '2027 Spring' }],
    ...overrides,
  });

  let fixture: ComponentFixture<ActivityTabComponent>;
  let getProgramActivity: ReturnType<typeof vi.fn<(programId: string, query: MentorshipActivityQuery) => Observable<MentorshipActivityResponse>>>;

  /** Runs the effects that start a read, then renders what it wrote. */
  const settle = (): void => {
    fixture.detectChanges();
    fixture.detectChanges();
  };
  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = (id: string): HTMLElement | null => element().querySelector(`[data-testid="${id}"]`);
  const allByTestId = (id: string): HTMLElement[] => Array.from(element().querySelectorAll(`[data-testid="${id}"]`));
  const text = (node: Element | null): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const lastQuery = (): MentorshipActivityQuery => getProgramActivity.mock.calls[getProgramActivity.mock.calls.length - 1][1];
  const create = (response: Observable<MentorshipActivityResponse>): void => {
    getProgramActivity = vi.fn().mockReturnValue(response);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ActivityTabComponent],
      providers: [provideNoopAnimations(), { provide: MentorshipAdminService, useValue: { getProgramActivity } }],
    });
    fixture = TestBed.createComponent(ActivityTabComponent);
    fixture.componentRef.setInput('programId', 'prog_1');
    settle();
  };

  describe('with rows', () => {
    beforeEach(() => create(of({ data: [row('e1'), row('e2', { subject: 'program', objectName: null, label: 'Approved', changes: [] })] })));

    it('reads the program activity with no filters, and lists each change under its day', () => {
      expect(getProgramActivity).toHaveBeenCalledWith('prog_1', {});
      expect(text(byTestId('mentorship-activity-tab-day')?.querySelector('h3') ?? null)).toBe('Today');
      const rows = allByTestId('mentorship-activity-tab-row');
      expect(rows.length).toBe(2);
      expect(text(rows[0])).toContain('Jamie Rivera Edited term 2027 Spring');
      expect(text(rows[1])).toContain('Jamie Rivera Approved the program');
    });

    it('keeps changes collapsed until asked, and offers no toggle without changes', () => {
      expect(byTestId('mentorship-activity-tab-changes')).toBeNull();
      expect(allByTestId('mentorship-activity-tab-toggle-changes').length).toBe(1);
      expect(text(byTestId('mentorship-activity-tab-toggle-changes'))).toBe('Show 1 change');

      byTestId('mentorship-activity-tab-toggle-changes')?.click();
      fixture.detectChanges();

      const changes = text(byTestId('mentorship-activity-tab-changes'));
      expect(changes).toContain('Name:');
      expect(changes).toContain('2027 Term 1');
      expect(changes).toContain('2027 Spring');
      expect(byTestId('mentorship-activity-tab-toggle-changes')?.getAttribute('aria-expanded')).toBe('true');
    });
  });

  it('shows a description change side by side, as text', () => {
    const description = row('e1', {
      subject: 'program',
      objectName: null,
      changes: [{ field: 'description', label: 'Description', kind: 'text', before: 'Old <b>text</b>', after: 'New text' }],
    });
    create(of({ data: [description] }));

    byTestId('mentorship-activity-tab-toggle-changes')?.click();
    fixture.detectChanges();

    const changes = byTestId('mentorship-activity-tab-changes');
    expect(text(changes)).toContain('Old <b>text</b>');
    expect(changes?.querySelector('b')).toBeNull();
    expect(text(changes)).toContain('New text');
  });

  it('shows skeleton rows while reading', () => {
    create(new Subject<MentorshipActivityResponse>());
    expect(byTestId('mentorship-activity-tab-loading')).not.toBeNull();
  });

  it('shows the empty state for a program with no activity', () => {
    create(of({ data: [] }));
    expect(byTestId('mentorship-activity-tab-empty')).not.toBeNull();
    expect(byTestId('mentorship-activity-tab-no-match')).toBeNull();
  });

  it('says no activity matches the filters, and clears them', () => {
    create(of({ data: [] }));
    fixture.componentInstance['onActionChange']('program-archived');
    settle();

    expect(byTestId('mentorship-activity-tab-no-match')).not.toBeNull();
    expect(byTestId('mentorship-activity-tab-clear-filters-bar')).not.toBeNull();
    byTestId('mentorship-activity-tab-clear-filters')?.querySelector('button')?.click();
    settle();

    expect(lastQuery()).toEqual({});
    expect(byTestId('mentorship-activity-tab-empty')).not.toBeNull();
  });

  it('offers a retry when the read fails, and reads again', () => {
    create(throwError(() => new Error('unavailable')));
    expect(byTestId('mentorship-activity-tab-unavailable')).not.toBeNull();

    getProgramActivity.mockReturnValue(of({ data: [row('e1')] }));
    byTestId('mentorship-activity-tab-retry')?.click();
    settle();

    expect(getProgramActivity).toHaveBeenCalledTimes(2);
    expect(allByTestId('mentorship-activity-tab-row').length).toBe(1);
  });

  it('shows the empty state, not a filter message, for Custom range with no day picked', () => {
    create(of({ data: [] }));
    fixture.componentInstance['onDatePresetChange']('custom');
    settle();

    expect(byTestId('mentorship-activity-tab-empty')).not.toBeNull();
    expect(byTestId('mentorship-activity-tab-no-match')).toBeNull();
    expect(byTestId('mentorship-activity-tab-clear-filters-bar')).toBeNull();
  });

  it('shows only the notice, never "no activity", when a cut-off history has no match', () => {
    create(of({ data: [], truncated: true }));
    expect(byTestId('mentorship-activity-tab-truncated')).not.toBeNull();
    expect(byTestId('mentorship-activity-tab-empty')).toBeNull();
    expect(byTestId('mentorship-activity-tab-no-match')).toBeNull();
  });

  it('says when only part of the history could be loaded', () => {
    create(of({ data: [row('e1')], truncated: true }));
    expect(text(byTestId('mentorship-activity-tab-truncated'))).toContain('Narrow the date range');
  });

  it('shows 100 rows at a time, and more on Load more', () => {
    create(of({ data: Array.from({ length: 150 }, (_, index) => row(`e${index}`)) }));
    expect(allByTestId('mentorship-activity-tab-row').length).toBe(100);

    byTestId('mentorship-activity-tab-load-more')?.querySelector('button')?.click();
    fixture.detectChanges();

    expect(allByTestId('mentorship-activity-tab-row').length).toBe(150);
    expect(byTestId('mentorship-activity-tab-load-more')).toBeNull();
  });

  describe('the request', () => {
    let state: ComponentFixture<ActivityTabState>;
    const latest = (): MentorshipActivityQuery => getProgramActivity.mock.calls[getProgramActivity.mock.calls.length - 1][1];

    beforeEach(() => {
      getProgramActivity = vi.fn().mockReturnValue(of({ data: [] }));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: MentorshipAdminService, useValue: { getProgramActivity } }] });
      state = TestBed.createComponent(ActivityTabState);
      state.componentRef.setInput('programId', 'prog_1');
      state.detectChanges();
    });

    it('sends no filters at first', () => {
      expect(getProgramActivity).toHaveBeenCalledWith('prog_1', {});
    });

    it('sends the action, then the custom range as whole local days', () => {
      state.componentInstance['onActionChange']('term-closed');
      state.detectChanges();
      expect(latest()).toEqual({ action: 'term-closed' });

      state.componentInstance['onDatePresetChange']('custom');
      state.componentInstance['customRange'].setValue({ from: new Date(2026, 11, 9), to: new Date(2026, 11, 1) });
      state.detectChanges();
      expect(latest()).toEqual({
        action: 'term-closed',
        from: new Date(2026, 11, 1).toISOString(),
        to: new Date(2026, 11, 9, 23, 59, 59, 999).toISOString(),
      });
    });

    it('keeps its time labels current as the clock moves', () => {
      getProgramActivity.mockReturnValue(of({ data: [row('e1', { occurredAt: new Date(2026, 11, 14, 12, 0).toISOString() })] }));
      state.componentInstance['onRetry']();
      state.componentInstance['now'].set(new Date(2026, 11, 14, 12, 1));
      state.detectChanges();
      const label = (): string => state.componentInstance['days']()[0].rows[0].timeLabel;
      expect(label()).toBe('1 minute ago');

      state.componentInstance['now'].set(new Date(2026, 11, 14, 13, 1));
      expect(label()).toBe('1 hour ago');
    });

    it('sends nothing again once the filters are cleared', () => {
      state.componentInstance['onActionChange']('program-archived');
      state.componentInstance['onDatePresetChange']('30d');
      state.detectChanges();
      state.componentInstance['onClearFilters']();
      state.detectChanges();
      expect(latest()).toEqual({});
    });
  });
});
