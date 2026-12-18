// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { PollStatus } from '@lfx-one/shared';
import { VOTE_DEADLINE_TONE, VOTE_LIST_QUORUM_TONE, VOTE_LIST_ROW_ACTION, VOTE_LIST_ROW_MIDDLE_KIND } from '@lfx-one/shared/constants';
import { PollType, VoteRowParticipationState } from '@lfx-one/shared/enums';
import { GroupLinkState, VoteDeadlineTone, VoteListQuorumTone, VoteListRowMiddle, VoteListRowView, VoteTableRow } from '@lfx-one/shared/interfaces';
import { Tooltip } from 'primeng/tooltip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteListRowComponent } from './vote-list-row.component';

const tableRow = (overrides: Partial<VoteTableRow> = {}): VoteTableRow => ({
  uid: 'v1',
  name: 'Synthetic board election',
  project_uid: 'synthetic-project',
  project_name: 'Synthetic Project',
  poll_type: PollType.GENERIC,
  status: PollStatus.ACTIVE,
  end_time: '2026-12-07T22:12:00Z',
  endedEarlyTooltip: null,
  participation: {
    state: VoteRowParticipationState.UNAVAILABLE,
    responses: null,
    invited: null,
    percent: null,
    label: 'Unavailable',
    secondaryLabel: null,
    ariaLabel: null,
  },
  editCommands: ['/votes', 'v1', 'edit'],
  editQueryParams: {},
  groupName: 'Alpha Group',
  groupCommands: ['/project', 'groups', 'g1'],
  groupQueryParams: { project: 'synthetic-project' },
  ...overrides,
});

const middle = (overrides: Partial<VoteListRowMiddle> = {}): VoteListRowMiddle => ({
  kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT,
  primary: '3 of 9 voted',
  secondary: null,
  percent: null,
  ariaLabel: null,
  quorum: null,
  ...overrides,
});

const rowView = (overrides: Partial<VoteListRowView<VoteTableRow>> = {}): VoteListRowView<VoteTableRow> => ({
  row: tableRow(),
  isNew: false,
  middle: middle(),
  deadline: { text: 'Closes in 2 days', tone: VOTE_DEADLINE_TONE.SOON },
  deadlineDate: 'Mon, Dec 7 · 5:12 PM',
  deadlineAt: '2026-12-07T22:12:00Z',
  action: VOTE_LIST_ROW_ACTION.VIEW,
  remindCount: null,
  needsBallot: false,
  outcome: null,
  ...overrides,
});

const LINK_STATE: GroupLinkState = { backLabel: 'Votes', backPath: '/project/votes', fromMeLens: false };

@Component({
  selector: 'lfx-test-vote-list-row-host',
  imports: [VoteListRowComponent],
  templateUrl: './vote-list-row.component.spec.html',
})
class HostComponent {
  public readonly view = signal(rowView());
  public readonly linkState = LINK_STATE;
  public readonly viewed: string[] = [];
}

/** The redesigned votes-list row (#7101): rendering only; the votes table owns data, actions and dialogs. */
describe('VoteListRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    // A catch-all route lets a clicked group link navigate without an unmatched-route error.
    await TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideRouter([{ path: '**', children: [] }])] }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  async function render(view: VoteListRowView<VoteTableRow> = rowView()): Promise<void> {
    fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.view.set(view);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => el(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const tooltip = (testId: string): unknown => fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).injector.get(Tooltip).content;
  // Each meta part is its own flex child, spaced by the gap, so compare the parts rather than the joined text.
  const metaParts = (): string[] => Array.from(el('votes-meta-v1')!.children).map((part) => part.textContent?.trim() ?? '');

  it('renders the row under its uid testid and emits viewVote from the title', async () => {
    await render();

    expect(el('votes-row-v1')).not.toBeNull();
    expect(text('votes-name-v1')).toBe('Synthetic board election');
    el('votes-name-v1')!.click();
    expect(fixture.componentInstance.viewed).toEqual(['v1']);
  });

  it.each([
    [true, true],
    [false, false],
  ])('shows the New tag only for a new vote (isNew %s)', async (isNew, shown) => {
    await render(rowView({ isNew }));

    expect(!!el('votes-new-v1')).toBe(shown);
  });

  it('shows the group link, project and method separated by dots', async () => {
    await render();

    const link = el('votes-group-link-v1') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Alpha Group');
    expect(link.getAttribute('href')).toBe('/project/groups/g1?project=synthetic-project');
    expect(metaParts()).toEqual(['Alpha Group', '·', 'Synthetic Project', '·', 'Plurality vote']);
    // A long method wraps on narrow rows instead of spilling into the actions; it stays on one line from the four-column layout up.
    expect(el('votes-method-v1')!.className).toBe('max-w-full break-words @[861px]:whitespace-nowrap');
  });

  it('shows the group as text when there is no group link', async () => {
    await render(rowView({ row: tableRow({ groupCommands: null }) }));

    expect(el('votes-group-link-v1')).toBeNull();
    expect(text('votes-group-text-v1')).toBe('Alpha Group');
    expect(tooltip('votes-group-text-v1')).toBe('Alpha Group');
  });

  it('wraps the title, group and project on narrow rows and truncates them with a full-text tooltip on wide rows', async () => {
    await render();

    for (const [testId, full] of [
      ['votes-name-v1', 'Synthetic board election'],
      ['votes-group-link-v1', 'Alpha Group'],
      ['votes-project-v1', 'Synthetic Project'],
    ]) {
      const classes = el(testId)!.classList;
      expect(classes).toContain('break-words');
      expect(classes).toContain('@[861px]:truncate');
      expect(classes).not.toContain('truncate');
      expect(tooltip(testId)).toBe(full);
    }
  });

  it.each([
    ['votes-group-text-v1', 'Alpha Group'],
    ['votes-project-v1', 'Synthetic Project'],
  ])('makes the %s full-text tooltip keyboard accessible', async (testId, full) => {
    await render(rowView({ row: tableRow({ groupCommands: null }) }));

    const host = el(testId)!;
    const directive = fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).injector.get(Tooltip);
    expect(host.getAttribute('tabindex')).toBe('0');
    expect(host.getAttribute('role')).toBe('note');
    expect(host.getAttribute('aria-label')).toBe(full);
    expect(directive.tooltipEvent).toBe('both');
    host.focus();
    await fixture.whenStable();
    expect(document.activeElement).toBe(host);
    expect(document.querySelector('[role="tooltip"]')?.textContent?.trim()).toBe(full);
    host.blur();
    await fixture.whenStable();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('skips missing parts without dangling separators', async () => {
    await render(rowView({ row: tableRow({ groupName: null, poll_type: 'unknown-method' as PollType }) }));

    expect(metaParts()).toEqual(['Synthetic Project']);
    expect(el('votes-method-v1')).toBeNull();
  });

  it.each([
    [VOTE_LIST_ROW_MIDDLE_KIND.WAITING, 'Waiting for your vote', 'text-blue-700'],
    [VOTE_LIST_ROW_MIDDLE_KIND.VOTED, 'You voted', 'text-emerald-700'],
    [VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT, '3 of 9 voted', 'text-gray-700'],
    [VOTE_LIST_ROW_MIDDLE_KIND.DRAFT, 'Not sent yet', 'text-gray-500'],
    [VOTE_LIST_ROW_MIDDLE_KIND.UNAVAILABLE, 'Unavailable', 'text-gray-500'],
  ])('renders the %s middle column with its copy and tone', async (kind, primary, tone) => {
    await render(rowView({ middle: middle({ kind, primary, secondary: 'Muted line' }) }));

    expect(text('votes-participation-label-v1')).toBe(primary);
    expect(el('votes-participation-label-v1')!.classList).toContain(tone);
    expect(text('votes-participation-secondary-v1')).toBe('Muted line');
    expect(el('votes-participation-bar-v1')).toBeNull();
  });

  it('renders the turnout bar only when a percent is set', async () => {
    await render(rowView({ middle: middle({ percent: 33, ariaLabel: 'Turnout: 3 of 9 voted, 33%' }) }));

    const bar = el('votes-participation-bar-v1')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('33');
    expect(bar.getAttribute('aria-label')).toBe('Turnout: 3 of 9 voted, 33%');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('33%');
    expect(el('votes-participation-secondary-v1')).toBeNull();
  });

  describe('quorum progress (#6781)', () => {
    const quorumMiddle = (tone: VoteListQuorumTone, label = '1 more for quorum'): VoteListRowMiddle =>
      middle({
        primary: '9 of 14 voted',
        percent: 64,
        ariaLabel: `9 of 14 voted. Quorum 67%: ${label}`,
        quorum: { label, tone, markerPercent: 67, markerTitle: 'Quorum 67%' },
      });

    it('puts the quorum label beside the turnout and a marker at the quorum on the bar', async () => {
      await render(rowView({ middle: quorumMiddle(VOTE_LIST_QUORUM_TONE.DEFAULT) }));

      const label = el('votes-quorum-label-v1')!;
      expect(label.textContent?.trim()).toBe('1 more for quorum');
      expect(label.parentElement).toBe(el('votes-participation-label-v1')!.parentElement);
      expect(label.parentElement!.classList).toContain('justify-between');

      const bar = el('votes-participation-bar-v1')!;
      const marker = el('votes-quorum-marker-v1')!;
      expect(marker.parentElement).toBe(bar);
      expect(marker.style.left).toBe('calc(67% - 1px)');
      expect(marker.getAttribute('aria-hidden')).toBe('true');
      // The 2px marker is decorative: the focusable bar carries the quorum tooltip instead.
      expect(marker.hasAttribute('title')).toBe(false);
      // The marker reaches past the 6px track, so the track must not clip it.
      expect(bar.classList).toContain('relative');
      expect(bar.classList).not.toContain('overflow-hidden');
      expect(bar.getAttribute('aria-label')).toBe('Turnout');
      expect(bar.getAttribute('aria-valuetext')).toBe('9 of 14 voted. Quorum 67%: 1 more for quorum');
    });

    it('shows the quorum tooltip on keyboard focus of the bar, not only on mouse hover', async () => {
      await render(rowView({ middle: quorumMiddle(VOTE_LIST_QUORUM_TONE.DEFAULT) }));

      const bar = el('votes-participation-bar-v1')!;
      const directive = fixture.debugElement.query(By.css('[data-testid="votes-participation-bar-v1"]')).injector.get(Tooltip);
      expect(bar.getAttribute('tabindex')).toBe('0');
      expect(tooltip('votes-participation-bar-v1')).toBe('Quorum 67%');
      expect(directive.disabled).toBe(false);
      expect(directive.tooltipEvent).toBe('both');
      bar.focus();
      await fixture.whenStable();
      expect(document.activeElement).toBe(bar);
      expect(document.querySelector('[role="tooltip"]')?.textContent?.trim()).toBe('Quorum 67%');
      bar.blur();
      await fixture.whenStable();
      expect(document.querySelector('[role="tooltip"]')).toBeNull();
    });

    it.each([
      [VOTE_LIST_QUORUM_TONE.DEFAULT, '1 more for quorum', ['text-gray-500'], 'bg-blue-500'],
      [VOTE_LIST_QUORUM_TONE.LOW, '1 more for quorum', ['font-medium', 'text-amber-700'], 'bg-amber-500'],
      [VOTE_LIST_QUORUM_TONE.MET, 'Quorum met', ['text-gray-500'], 'bg-emerald-500'],
    ])('colours a %s quorum label and bar fill', async (tone: VoteListQuorumTone, label, labelClasses, fillClass) => {
      await render(rowView({ middle: quorumMiddle(tone, label) }));

      expect(text('votes-quorum-label-v1')).toBe(label);
      labelClasses.forEach((cls) => expect(el('votes-quorum-label-v1')!.classList).toContain(cls));
      expect((el('votes-participation-bar-v1')!.firstElementChild as HTMLElement).classList).toContain(fillClass);
    });

    it('shows plain turnout with a blue fill and no quorum label or marker without quorum progress', async () => {
      await render(rowView({ middle: middle({ percent: 33, ariaLabel: 'Turnout: 3 of 9 voted, 33%' }) }));

      expect(el('votes-quorum-label-v1')).toBeNull();
      expect(el('votes-quorum-marker-v1')).toBeNull();
      expect((el('votes-participation-bar-v1')!.firstElementChild as HTMLElement).classList).toContain('bg-blue-500');
      // Without a quorum the bar has nothing to reveal, so it stays out of the tab order.
      expect(el('votes-participation-bar-v1')!.hasAttribute('tabindex')).toBe(false);
      expect(fixture.debugElement.query(By.css('[data-testid="votes-participation-bar-v1"]')).injector.get(Tooltip).disabled).toBe(true);
    });
  });

  it.each([
    [VOTE_DEADLINE_TONE.URGENT, 'text-red-700'],
    [VOTE_DEADLINE_TONE.SOON, 'text-amber-700'],
    [VOTE_DEADLINE_TONE.DEFAULT, 'text-gray-800'],
    [VOTE_DEADLINE_TONE.PAST, 'text-gray-600'],
  ])('colours a %s deadline label', async (tone: VoteDeadlineTone, expected) => {
    await render(rowView({ deadline: { text: 'Closes in 7h', tone } }));

    expect(text('votes-deadline-label-v1')).toBe('Closes in 7h');
    expect(el('votes-deadline-label-v1')!.classList).toContain(expected);
  });

  it("labels the date with the viewer's full time zone", async () => {
    await render();

    const date = el('votes-deadline-date-v1')!;
    expect(date.textContent?.trim()).toBe('Mon, Dec 7 · 5:12 PM');
    expect(date.getAttribute('tabindex')).toBe('0');
    expect(date.getAttribute('aria-label')).toBe('Mon, Dec 7 · 5:12 PM (Eastern Standard Time)');
  });

  it('names the zone in effect at the instant shown, not at the scheduled end', async () => {
    // Closed early on Oct 28 (EDT); the scheduled end_time of Nov 10 is after the DST change (EST).
    const row = tableRow({ status: PollStatus.ENDED, end_time: '2026-11-10T20:00:00Z' });
    await render(rowView({ row, deadlineDate: 'Wed, Oct 28 · 3:00 PM', deadlineAt: '2026-10-28T19:00:00Z' }));

    expect(el('votes-deadline-date-v1')!.getAttribute('aria-label')).toBe('Wed, Oct 28 · 3:00 PM (Eastern Daylight Time)');
    expect(tooltip('votes-deadline-date-v1')).toBe('Eastern Daylight Time');
  });

  it('shows a draft planned close as the date line only, with no relative label', async () => {
    await render(rowView({ row: tableRow({ status: PollStatus.DISABLED }), deadline: null }));

    expect(el('votes-deadline-label-v1')).toBeNull();
    expect(text('votes-deadline-date-v1')).toBe('Mon, Dec 7 · 5:12 PM');
  });

  describe('whole-row open (#7201)', () => {
    it('does not access browser selection or open the row on the server platform', async () => {
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
      await render();
      const getSelection = vi.spyOn(document, 'getSelection');

      el('votes-row-v1')!.click();

      expect(getSelection).not.toHaveBeenCalled();
      expect(fixture.componentInstance.viewed).toEqual([]);
    });

    it('opens the vote once from a click on the row outside its controls', async () => {
      await render();

      el('votes-participation-v1')!.click();
      el('votes-row-v1')!.click();
      expect(fixture.componentInstance.viewed).toEqual(['v1', 'v1']);
    });

    it('opens the vote once from the title, which handles its own click', async () => {
      await render();

      el('votes-name-v1')!.click();
      expect(fixture.componentInstance.viewed).toEqual(['v1']);
    });

    it.each(['votes-group-link-v1', 'projected-action', 'projected-link', 'projected-link-icon', 'projected-deadline-suffix'])(
      'leaves a click on %s to that control',
      async (testId) => {
        await render();

        el(testId)!.click();
        await fixture.whenStable();
        expect(fixture.componentInstance.viewed).toEqual([]);
      }
    );

    it('does not open the vote when the click ends a text selection', async () => {
      await render();
      vi.spyOn(document, 'getSelection').mockReturnValue({ toString: () => 'Synthetic board' } as Selection);

      el('votes-participation-v1')!.click();
      expect(fixture.componentInstance.viewed).toEqual([]);
    });

    it.each([
      [true, true],
      [false, false],
    ])('shows the blue accent bar only on a row needing the ballot (needsBallot %s)', async (needsBallot, shown) => {
      await render(rowView({ needsBallot }));

      const row = el('votes-row-v1')!;
      expect(row.classList.contains('before:bg-blue-500')).toBe(shown);
      expect(row.classList.contains('before:w-[3px]')).toBe(shown);
      // The static layout classes stay alongside the accent binding.
      expect(row.classList).toContain('cursor-pointer');
      expect(row.classList).toContain('grid');
    });
  });

  describe('closed-vote outcome (#6221, #7338)', () => {
    const ended = tableRow({ status: PollStatus.ENDED });

    it('shows the tally line in place of turnout, with no verdict pill', async () => {
      await render(rowView({ row: ended, outcome: { pendingLabel: null, line: '11 Yes · 1 abstain · 92% turnout' } }));

      expect(el('votes-outcome-pending-v1')).toBeNull();
      expect(text('votes-outcome-line-v1')).toBe('11 Yes · 1 abstain · 92% turnout');
      expect(el('votes-participation-label-v1')).toBeNull();
      expect(el('votes-participation-bar-v1')).toBeNull();
    });

    it('keeps a long tally to one truncated line, with the full text on hover and focus', async () => {
      const line = 'Winner: No, keep the current cadence for the next release cycle · 92% turnout';
      await render(rowView({ row: ended, outcome: { pendingLabel: null, line } }));

      const span = el('votes-outcome-line-v1')!;
      expect(span.classList).toContain('truncate');
      expect(span.classList).toContain('max-w-full');
      expect(span.getAttribute('tabindex')).toBe('0');
      expect(span.getAttribute('aria-label')).toBe(line);
      expect(tooltip('votes-outcome-line-v1')).toBe(line);
    });

    it('shows the gray Results pending pill while results are held', async () => {
      await render(rowView({ row: ended, outcome: { pendingLabel: 'Results pending', line: 'you voted' } }));

      const pill = el('votes-outcome-pending-v1')!;
      expect(pill.textContent?.trim()).toBe('Results pending');
      expect(pill.classList).toContain('bg-gray-100');
      expect(pill.classList).toContain('text-gray-600');
      expect(pill.classList).toContain('rounded-full');
      expect(text('votes-outcome-line-v1')).toBe('you voted');
    });

    it('shows no line for held results without a suffix', async () => {
      await render(rowView({ row: ended, outcome: { pendingLabel: 'Results pending', line: null } }));

      expect(text('votes-outcome-pending-v1')).toBe('Results pending');
      expect(el('votes-outcome-line-v1')).toBeNull();
    });

    it('keeps the turnout line while there is no outcome', async () => {
      await render(rowView({ row: ended, outcome: null }));

      expect(el('votes-outcome-line-v1')).toBeNull();
      expect(text('votes-participation-label-v1')).toBe('3 of 9 voted');
    });
  });

  it('projects the title suffix, the deadline suffix and the actions', async () => {
    await render();

    expect(el('votes-row-v1')!.querySelector('[data-testid="projected-title-suffix"]')).not.toBeNull();
    expect(el('votes-close-date-v1')!.querySelector('[data-testid="projected-deadline-suffix"]')).not.toBeNull();
    expect(el('votes-row-v1')!.querySelector('[data-testid="projected-action"]')).not.toBeNull();
  });
});
