// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FORMATION_TEAM_REQUIRED_CODE } from '@lfx-one/shared/constants';
import type {
  FormationStatusBriefResponse,
  GenerateWeeklyBriefRequest,
  GenerateWeeklyBriefResponse,
  GetWeeklyBriefActionItemsResponse,
  WeeklyBriefCurrentResponse,
  GetWeeklyBriefStatusLineResponse,
  ShareWeeklyBriefResult,
} from '@lfx-one/shared/interfaces';
import { FeatureFlagService } from '@services/feature-flag.service';
import { FormationService } from '@services/formation.service';
import { UserService } from '@services/user.service';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FormationBriefCardComponent } from './formation-brief-card.component';

describe('FormationBriefCardComponent (#7896, #7927)', () => {
  let fixture: ComponentFixture<FormationBriefCardComponent>;
  const read = vi.fn<(uid: string) => Observable<FormationStatusBriefResponse>>();

  const readItems = vi.fn<(uid: string) => Observable<GetWeeklyBriefActionItemsResponse>>();

  const readStatusLine = vi.fn<(uid: string) => Observable<GetWeeklyBriefStatusLineResponse>>();
  const generate = vi.fn<(uid: string, body: GenerateWeeklyBriefRequest) => Observable<GenerateWeeklyBriefResponse>>();
  const poll = vi.fn<(uid: string) => Observable<WeeklyBriefCurrentResponse>>();
  const share = vi.fn<(uid: string, revision: number) => Observable<ShareWeeklyBriefResult>>();
  const openDialog = vi.fn(() => ({ close: vi.fn() }));
  const impersonating = signal(false);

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
      revision: 3,
      source_kinds: ['meeting', 'members'],
    },
    emailed_at: null,
    throttle: null,
    can_share: false,
    has_mailing_list: null,
    ...overrides,
  });

  const render = async (opts: { flag?: boolean; canEditRecord?: boolean } = {}): Promise<void> => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [FormationBriefCardComponent],
      providers: [
        provideRouter([]),
        { provide: FormationService, useValue: { getFormationStatusBrief: read } },
        {
          provide: WeeklyBriefService,
          useValue: {
            getActionItems: readItems,
            getStatusLine: readStatusLine,
            generateWeeklyBrief: generate,
            getWeeklyBrief: poll,
            shareWeeklyBrief: share,
          },
        },
        { provide: UserService, useValue: { impersonating } },
        { provide: UiModalService, useValue: { open: openDialog } },
        { provide: PLATFORM_ID, useValue: 'browser' },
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
    readStatusLine.mockReset().mockReturnValue(of({ status_line: null }));
    generate.mockReset();
    poll.mockReset();
    share.mockReset();
    openDialog.mockClear();
    impersonating.set(false);
  });

  it('shows the brief as plain text, its week, status and group link', async () => {
    read.mockReturnValue(of(response()));
    await render();

    expect(read).toHaveBeenCalledWith('p1');
    expect(text('brief-summary-text')).toBe('Three companies <b>signed</b>.');
    expect(q('brief-summary-text')?.querySelector('b')).toBeNull();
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

  it('links writers of the group to edit there', async () => {
    read.mockReturnValue(of(response({ can_edit_group: true })));
    await render();

    expect(text('formation-brief-group-link')).toBe('Edit in group');
  });

  it('shows readers neither Generate nor Email', async () => {
    read.mockReturnValue(of(response()));
    await render();

    expect(q('formation-brief-generate')).toBeNull();
    expect(q('formation-brief-email')).toBeNull();
    expect(q('formation-brief-generate-empty')).toBeNull();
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
      expect(q('brief-summary-text')).toBeNull();
    }
  });

  const button = (id: string): HTMLButtonElement => q(id)!.querySelector('button')!;
  const writer = (overrides: Partial<FormationStatusBriefResponse> = {}): FormationStatusBriefResponse =>
    response({
      can_edit_group: true,
      can_share: true,
      has_mailing_list: true,
      throttle: { generates_used: 1, generates_limit: 5, regenerations_used: 0, regenerations_limit: 3, window_resets_at: '2027-01-03T00:00:00Z' },
      ...overrides,
    });
  const polled = (state: 'generating' | 'generated', revision: number): WeeklyBriefCurrentResponse =>
    ({ brief: { ...response().brief!, state, revision }, throttle: writer().throttle! }) as unknown as WeeklyBriefCurrentResponse;
  /** Renders on real timers, then fakes them so the poll can be stepped through. */
  const generateWithFakeTimers = async (): Promise<void> => {
    await render();
    vi.useFakeTimers();
    button('formation-brief-generate').click();
    fixture.detectChanges();
  };
  const tick = async (ms: number): Promise<void> => {
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };

  it('generates, polls until the new revision lands, then reads the card and its AI parts again', async () => {
    read.mockReturnValue(of(writer()));
    generate.mockReturnValue(of({}));
    poll.mockReturnValueOnce(of(polled('generating', 3))).mockReturnValue(of(polled('generated', 4)));
    try {
      await generateWithFakeTimers();
      expect(generate).toHaveBeenCalledWith('c1', { force: true });
      expect(q('formation-brief-generating')).not.toBeNull();
      expect(button('formation-brief-generate').disabled).toBe(true);

      read.mockReturnValue(of(writer({ brief: { ...response().brief!, revision: 4, brief_text: 'New text.' } })));
      await tick(4000);
      expect(read).toHaveBeenCalledTimes(1);
      await tick(4000);

      expect(read).toHaveBeenCalledTimes(2);
      expect(text('brief-summary-text')).toBe('New text.');
      expect(q('formation-brief-generating')).toBeNull();
      expect(readItems).toHaveBeenCalledTimes(2);
      expect(readStatusLine).toHaveBeenCalledTimes(2);
      await tick(60_000);
      expect(poll).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps polling past the earlier failed brief, and stays busy until the new one is read', async () => {
    const failed = { ...response().brief!, state: 'error' as const, error_reason: 'ai_error', brief_text: '' };
    read.mockReturnValue(of(writer({ brief: failed })));
    generate.mockReturnValue(of({}));
    poll
      .mockReturnValueOnce(of({ ...polled('generated', 3), brief: failed } as unknown as WeeklyBriefCurrentResponse))
      .mockReturnValue(of(polled('generated', 4)));
    try {
      await generateWithFakeTimers();
      await tick(4000);
      expect(q('formation-brief-generating')).not.toBeNull();

      read.mockReturnValue(NEVER);
      await tick(4000);

      expect(read).toHaveBeenCalledTimes(2);
      expect(button('formation-brief-generate').disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers a retry when access could not be checked', async () => {
    read.mockReturnValue(of(writer({ can_share: null })));
    await render();
    expect(text('formation-brief-email-reason')).toContain('Unable to verify your access');

    read.mockReturnValue(of(writer()));
    q('formation-brief-email-retry')!.click();
    await settle();

    expect(button('formation-brief-email').disabled).toBe(false);
  });

  it('stops polling after the group page’s bound and offers Refresh', async () => {
    read.mockReturnValue(of(writer()));
    generate.mockReturnValue(of({}));
    poll.mockReturnValue(of(polled('generating', 3)));
    try {
      await generateWithFakeTimers();
      await tick(4000 * 25);

      expect(poll).toHaveBeenCalledTimes(20);
      expect(button('formation-brief-generate').disabled).toBe(true);
      expect(button('formation-brief-email').disabled).toBe(true);
      expect(q('formation-brief-timed-out')).not.toBeNull();
      expect(q('formation-brief-refresh')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers Refresh again when the read after a generation fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    read.mockReturnValue(of(writer()));
    generate.mockReturnValue(of({}));
    poll.mockReturnValue(of(polled('generated', 4)));
    try {
      await generateWithFakeTimers();
      read.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      await tick(4000);

      expect(text('formation-brief-timed-out')).toContain('Could not read the latest brief');
      expect(q('formation-brief-refresh')).not.toBeNull();
      expect(q('formation-brief-generating')).toBeNull();
      expect(q('brief-summary-text')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says so in a column with no action item', async () => {
    readItems.mockReturnValue(of({ items: [{ uid: 'i1', text: 'Ask for a quote', source_brief_uid: 'b1', committee_uid: 'c1' }] }));
    read.mockReturnValue(of(response()));
    await render();

    expect(text('brief-actions-linux-foundation')).toContain('None identified');
  });

  it('keeps the brief and says why when generating is refused', async () => {
    read.mockReturnValue(of(writer()));
    generate.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();
    button('formation-brief-generate').click();
    await settle();

    expect(text('formation-brief-notice-error')).not.toBe('');
    expect(q('brief-summary-text')).not.toBeNull();
    expect(poll).not.toHaveBeenCalled();
  });

  it('offers Check again instead of Generate on a quiet week, as the group page does', async () => {
    const brief = { ...response().brief!, state: 'error' as const, error_reason: 'no_sources', brief_text: '' };
    read.mockReturnValue(of(writer({ brief })));
    await render();

    expect(q('formation-brief-generate')).toBeNull();
    expect(q('formation-brief-generate-empty')).toBeNull();
    q('formation-brief-check-again')!.click();
    await settle();

    expect(read).toHaveBeenCalledTimes(2);
    expect(generate).not.toHaveBeenCalled();
  });

  it('disables Generate at the weekly limit, saying why', async () => {
    const throttle = { ...writer().throttle!, regenerations_used: 3 };
    read.mockReturnValue(of(writer({ throttle })));
    await render();

    expect(button('formation-brief-generate').disabled).toBe(true);
    expect(text('formation-brief-generate-reason')).toContain('regeneration limit');
  });

  it('offers a labelled Generate when there is no brief, without force', async () => {
    read.mockReturnValue(of(writer({ brief: null })));
    generate.mockReturnValue(NEVER);
    await render();
    button('formation-brief-generate-empty').click();

    expect(generate).toHaveBeenCalledWith('c1', {});
  });

  it('emails only after the confirmation, then dates the send', async () => {
    read.mockReturnValue(of(writer()));
    share.mockReturnValue(of({ total_recipients: 4 } as ShareWeeklyBriefResult));
    await render();
    button('formation-brief-email').click();
    expect(openDialog).toHaveBeenCalledTimes(1);
    expect(share).not.toHaveBeenCalled();

    (fixture.componentInstance as unknown as { sendShare(): void }).sendShare();
    await settle();

    expect(share).toHaveBeenCalledWith('c1', 3);
    expect(text('formation-brief-notice-success')).toContain('4 recipients');
    expect(text('formation-brief-shared')).toMatch(/^Emailed to the group on /);
  });

  it('keeps the brief and says why when emailing fails', async () => {
    read.mockReturnValue(of(writer()));
    share.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    await render();
    button('formation-brief-email').click();
    (fixture.componentInstance as unknown as { sendShare(): void }).sendShare();
    await settle();

    expect(text('formation-brief-notice-error')).not.toBe('');
    expect(q('brief-summary-text')).not.toBeNull();
    expect(button('formation-brief-email').disabled).toBe(false);
  });

  it('does not carry a send or the AI reads over to another week’s brief with the same revision', async () => {
    read.mockReturnValue(of(writer()));
    share.mockReturnValue(of({ total_recipients: 4 } as ShareWeeklyBriefResult));
    await render();
    button('formation-brief-email').click();
    (fixture.componentInstance as unknown as { sendShare(): void }).sendShare();
    await settle();

    read.mockReturnValue(of(writer({ brief: { ...response().brief!, window_start: '2026-12-27T00:00:00Z' } })));
    fixture.componentRef.setInput('reloadKey', 1);
    await settle();

    expect(text('formation-brief-shared')).not.toMatch(/^Emailed to the group on /);
    expect(readItems).toHaveBeenCalledTimes(2);
  });

  it('does not carry a send over to another committee’s brief', async () => {
    read.mockReturnValue(of(writer()));
    share.mockReturnValue(of({ total_recipients: 4 } as ShareWeeklyBriefResult));
    await render();
    button('formation-brief-email').click();
    (fixture.componentInstance as unknown as { sendShare(): void }).sendShare();
    await settle();

    read.mockReturnValue(of(writer({ committee: { uid: 'c2', name: 'Other group' } })));
    (fixture.componentInstance as unknown as { refresh(): void }).refresh();
    await settle();

    expect(text('formation-brief-committee')).toContain('Other group');
    expect(text('formation-brief-shared')).not.toMatch(/^Emailed to the group on /);
  });

  it('closes an open confirmation when the card is removed', async () => {
    const close = vi.fn();
    openDialog.mockReturnValueOnce({ close });
    read.mockReturnValue(of(writer()));
    await render();
    button('formation-brief-email').click();
    fixture.destroy();

    expect(close).toHaveBeenCalled();
  });

  it('disables Email without a project writer or a mailing list, saying why', async () => {
    for (const [overrides, reason] of [
      [{ can_share: false }, 'Only project writers'],
      [{ has_mailing_list: false }, 'No mailing list'],
    ] as const) {
      read.mockReturnValue(of(writer(overrides)));
      await render();
      expect(button('formation-brief-email').disabled).toBe(true);
      expect(text('formation-brief-email-reason')).toContain(reason);
    }
  });

  it('disables Generate and Email while impersonating, with the note', async () => {
    impersonating.set(true);
    read.mockReturnValue(of(writer()));
    await render();

    expect(button('formation-brief-generate').disabled).toBe(true);
    expect(button('formation-brief-email').disabled).toBe(true);
    expect(text('formation-brief-impersonating')).toContain('viewing as someone else');
  });

  it('shows the status line when there is one', async () => {
    readStatusLine.mockReturnValue(of({ status_line: { status: 'at_risk', risk_count: 2, headline: 'Charter review is late' } }));
    read.mockReturnValue(of(response()));
    await render();

    expect(readStatusLine).toHaveBeenCalledWith('c1');
    expect(text('brief-summary-status')).toContain('At risk');
    expect(text('brief-summary-status')).toContain('2 risks');
    expect(text('brief-summary-status')).toContain('Charter review is late');
  });

  it('footers only what the brief carries', async () => {
    read.mockReturnValue(of(response()));
    await render();
    expect(text('brief-summary-footer')).toBe('Sources: Meetings, Member changes · Updated Dec 27, 2026');
  });

  it('keeps the brief out of Session Replay and click names', async () => {
    read.mockReturnValue(of(response()));
    await render();

    const section = q(card)!;
    expect(section.getAttribute('data-dd-privacy')).toBe('mask');
    expect(section.getAttribute('data-dd-action-name')).toBe('Formation status card');
  });

  it('splits action items by owner group, with the suggested owner role', async () => {
    const item = { source_brief_uid: 'b1', committee_uid: 'c1' };
    readItems.mockReturnValue(
      of({
        items: [
          { ...item, uid: 'i1', text: 'Send the paperwork', suggested_owner_role: 'chair', owner_group: 'linux_foundation' },
          { ...item, uid: 'i2', text: 'Ask for a quote' },
        ],
      })
    );
    read.mockReturnValue(of(response()));
    await render();

    expect(readItems).toHaveBeenCalledWith('c1');
    expect(text('brief-actions-linux-foundation')).toContain('Send the paperwork');
    expect(text('brief-actions-linux-foundation')).toContain('chair');
    expect(text('brief-actions-community')).toContain('Ask for a quote');
  });

  it('shows the brief without waiting for its action items', async () => {
    readItems.mockReturnValue(NEVER);
    read.mockReturnValue(of(response()));
    await render();

    expect(q('brief-summary-text')).not.toBeNull();
    expect(q('brief-action-item')).toBeNull();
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
