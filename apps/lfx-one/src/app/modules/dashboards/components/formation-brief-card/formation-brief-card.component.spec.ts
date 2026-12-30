// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FORMATION_TEAM_REQUIRED_CODE } from '@lfx-one/shared/constants';
import type { FormationStatusBriefResponse, GetWeeklyBriefActionItemsResponse } from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { FormationService } from '@services/formation.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationBriefCardComponent } from './formation-brief-card.component';

describe('FormationBriefCardComponent (#7896)', () => {
  let fixture: ComponentFixture<FormationBriefCardComponent>;
  const read = vi.fn<(uid: string) => Observable<FormationStatusBriefResponse>>();

  const readItems = vi.fn<(uid: string) => Observable<GetWeeklyBriefActionItemsResponse>>();

  const response = (overrides: Partial<FormationStatusBriefResponse> = {}): FormationStatusBriefResponse => ({
    committee_state: 'marked',
    committee: { uid: 'c1', name: 'Formation group' },
    can_edit_group: false,
    brief: {
      state: 'edited',
      brief_text: 'Three companies <b>signed</b>.',
      window_start: '2026-12-20T00:00:00Z',
      window_end: '2026-12-26T23:59:59Z',
      updated_at: '2026-12-27T10:00:00Z',
      private_source_present: false,
    },
    emailed_at: null,
    ...overrides,
  });

  const render = async (opts: { flag?: boolean; canEditRecord?: boolean } = {}): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [FormationBriefCardComponent],
      providers: [
        provideRouter([]),
        { provide: FormationService, useValue: { getFormationStatusBrief: read } },
        { provide: WeeklyBriefService, useValue: { getActionItems: readItems } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(opts.flag ?? true) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(FormationBriefCardComponent);
    fixture.componentRef.setInput('projectUid', 'p1');
    fixture.componentRef.setInput('projectSlug', 'proj');
    fixture.componentRef.setInput('canEditRecord', opts.canEditRecord ?? false);
    await settle();
  };

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const q = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const text = (id: string): string => q(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const card = 'formation-brief-card';

  beforeEach(() => {
    read.mockReset();
    readItems.mockReset().mockReturnValue(of({ items: [] }));
  });

  it('shows the brief as plain text, its week, status and group link', async () => {
    read.mockReturnValue(of(response()));
    await render();

    expect(read).toHaveBeenCalledWith('p1');
    expect(text('formation-brief-text')).toBe('Three companies <b>signed</b>.');
    expect(q('formation-brief-text')?.querySelector('b')).toBeNull();
    expect(text('formation-brief-meta')).toContain('Dec 20 – Dec 26, 2026');
    expect(text('formation-brief-meta')).toContain('Edited');
    expect(text('formation-brief-shared')).toContain('No email share on record');
    expect(text('formation-brief-group-link')).toBe('Open in group');
    expect(q('formation-brief-group-link')?.getAttribute('href')).toBe('/groups/c1?project=proj');
  });

  it('dates an email share, and says when the brief changed after it', async () => {
    read.mockReturnValue(of(response({ emailed_at: '2026-12-27T12:00:00Z' })));
    await render();
    expect(text('formation-brief-shared')).toBe('Emailed to the group on Dec 27, 2026');

    read.mockReturnValue(of(response({ emailed_at: '2026-12-26T12:00:00Z' })));
    await render();
    expect(text('formation-brief-shared')).toContain('changed since');
  });

  it('claims nothing about sharing when it could not be checked', async () => {
    const data = response();
    delete data.emailed_at;
    read.mockReturnValue(of(data));
    await render();

    expect(q('formation-brief-shared')).toBeNull();
  });

  it('offers writers of the group its generate, edit and share entry point', async () => {
    read.mockReturnValue(of(response({ can_edit_group: true })));
    await render();

    expect(text('formation-brief-group-link')).toBe('Generate, edit or share in group');
  });

  it('labels the only group on the project', async () => {
    read.mockReturnValue(of(response({ committee_state: 'only' })));
    await render();

    expect(text('formation-brief-committee')).toBe('Using Formation group (the only group on this project)');
  });

  it('asks the team to pick a committee, with the button for people who can edit the record', async () => {
    read.mockReturnValue(of(response({ committee_state: 'choose', committee: null, brief: null })));
    await render({ canEditRecord: true });
    const requested = vi.fn();
    fixture.componentInstance.editDetailsRequested.subscribe(requested);
    q('formation-brief-choose-button')!.click();
    expect(requested).toHaveBeenCalledTimes(1);

    await render({ canEditRecord: false });
    expect(q('formation-brief-choose-button')).toBeNull();
    expect(text('formation-brief-choose')).toContain('Edit formation details');
  });

  it('says there is no group yet, linking Create group for writers only', async () => {
    read.mockReturnValue(of(response({ committee_state: 'none', committee: null, brief: null })));
    await render({ canEditRecord: true });
    expect(text('formation-brief-none')).toContain('no group yet');
    expect(q('formation-brief-create-group')?.getAttribute('href')).toBe('/groups/create?project=proj');

    await render({ canEditRecord: false });
    expect(q('formation-brief-create-group')).toBeNull();
  });

  it('shows each state that has no brief text', async () => {
    const base = response().brief!;
    const cases = [
      { brief: null, expected: 'No brief yet for this week' },
      { brief: { ...base, state: 'generating' as const, brief_text: '' }, expected: 'being generated' },
      { brief: { ...base, state: 'error' as const, error_reason: 'no_sources', brief_text: '' }, expected: 'Quiet week' },
      { brief: { ...base, state: 'error' as const, error_reason: 'ai_error', brief_text: '' }, expected: 'failed' },
    ];
    for (const { brief, expected } of cases) {
      read.mockReturnValue(of(response({ brief })));
      await render();
      expect(text('formation-brief-empty')).toContain(expected);
      expect(q('formation-brief-text')).toBeNull();
    }
  });

  it('reads again from Refresh while the brief is generating', async () => {
    const base = response().brief!;
    read.mockReturnValue(of(response({ brief: { ...base, state: 'generating', brief_text: '' } })));
    await render();
    read.mockReturnValue(of(response()));
    q('formation-brief-refresh')!.click();
    await settle();

    expect(read).toHaveBeenCalledTimes(2);
    expect(q('formation-brief-text')).not.toBeNull();
    expect(q('formation-brief-refresh')).toBeNull();
  });

  it('keeps the brief out of Session Replay and click names', async () => {
    read.mockReturnValue(of(response()));
    await render();

    const section = q(card)!;
    expect(section.getAttribute('data-dd-privacy')).toBe('mask');
    expect(section.getAttribute('data-dd-action-name')).toBe('Formation status card');
  });

  it('lists action items with the suggested owner role', async () => {
    const item = { source_brief_uid: 'b1', committee_uid: 'c1' };
    readItems.mockReturnValue(
      of({
        items: [
          { ...item, uid: 'i1', text: 'Send the paperwork', suggested_owner_role: 'chair' },
          { ...item, uid: 'i2', text: 'Ask for a quote' },
        ],
      })
    );
    read.mockReturnValue(of(response()));
    await render();

    expect(readItems).toHaveBeenCalledWith('c1');
    const rows = fixture.nativeElement.querySelectorAll('[data-testid="formation-brief-action-item"]');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Suggested owner: chair');
    expect(rows[1].textContent).not.toContain('Suggested owner');
  });

  it('shows the brief without waiting for its action items', async () => {
    readItems.mockReturnValue(NEVER);
    read.mockReturnValue(of(response()));
    await render();

    expect(q('formation-brief-text')).not.toBeNull();
    expect(q('formation-brief-action-item')).toBeNull();
  });

  it('asks for no action items when there is no brief text', async () => {
    read.mockReturnValue(of(response({ brief: null })));
    await render();

    expect(readItems).not.toHaveBeenCalled();
  });

  it('shows a skeleton while loading', async () => {
    read.mockReturnValue(NEVER);
    await render();

    expect(q('formation-brief-loading')).not.toBeNull();
  });

  it('shows the quiet message for a failed read, including a refused committee read', async () => {
    for (const status of [503, 403]) {
      read.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));
      await render();
      expect(text('formation-brief-error')).toBe('Formation status is not available right now');
    }
  });

  it('renders nothing for a caller outside the formation team', async () => {
    read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, error: { code: FORMATION_TEAM_REQUIRED_CODE } })));
    await render();

    expect(q(card)).toBeNull();
  });

  it('renders and requests nothing while the weekly brief flag is off', async () => {
    await render({ flag: false });

    expect(q(card)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it('reads again when the reload key changes', async () => {
    read.mockReturnValue(of(response()));
    await render();
    fixture.componentRef.setInput('reloadKey', 1);
    await settle();

    expect(read).toHaveBeenCalledTimes(2);
  });
});
