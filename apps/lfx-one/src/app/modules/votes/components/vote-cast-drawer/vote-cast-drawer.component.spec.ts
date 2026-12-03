// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { getDebugNode, signal } from '@angular/core';
import { UserService } from '@services/user.service';
import { CdkDrag, CdkDragDrop } from '@angular/cdk/drag-drop';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import {
  VOTE_BALLOT_ENDED_STATE,
  VOTE_BALLOT_NOT_FOUND,
  VOTE_BALLOT_REMOVED_STATE,
  VOTE_LAST_VOTER_CONFIRMATION,
  VOTE_RANKED_CHOICE_DRAG_START_DELAY,
  VOTE_RATE_LIMITED_MESSAGE,
  VOTE_VOTER_REMOVED_ERROR_CODE,
} from '@lfx-one/shared/constants';
import { PollStatus, PollType } from '@lfx-one/shared/enums';
import { MyVoteBallot, Vote } from '@lfx-one/shared/interfaces';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VoteCastDrawerComponent } from './vote-cast-drawer.component';

/**
 * Shared drawer-mounting harness. p-drawer renders into document.body, not the fixture host —
 * queries run against `document` and the body is wiped between tests (mirrors
 * group-seat-holders-drawer.component.spec.ts).
 */
let fixture: ComponentFixture<VoteCastDrawerComponent>;
let getVote: ReturnType<typeof vi.fn>;
const impersonating = signal(false);

const VOTE: Vote = {
  uid: 'vote-1',
  name: 'Steering Committee Ratification',
  status: PollStatus.ACTIVE,
  project_uid: 'project-1',
  end_time: '2099-06-01T18:00:00Z',
  allow_abstain: false,
  poll_questions: [
    {
      question_id: 'q1',
      prompt: 'Approve the amended charter?',
      type: 'single_choice',
      choices: [
        { choice_id: 'c1', choice_text: 'Approve' },
        { choice_id: 'c2', choice_text: 'Reject' },
      ],
    },
  ],
} as Vote;

afterEach(() => {
  fixture?.destroy();
  document.body.innerHTML = '';
});

async function setup(getVoteImpl: ReturnType<typeof vi.fn>, voteServiceOverrides: Record<string, unknown> = {}): Promise<void> {
  getVote = getVoteImpl;
  impersonating.set(false);

  TestBed.resetTestingModule();
  await TestBed.configureTestingModule({
    imports: [VoteCastDrawerComponent],
    providers: [
      provideNoopAnimations(),
      provideRouter([]),
      // The last-voter check (#4726) defaults to "not the last voter" so first submissions go straight through.
      { provide: VoteService, useValue: { getVote, getMyWouldEndVote: vi.fn().mockReturnValue(of(false)), ...voteServiceOverrides } },
      { provide: MessageService, useValue: { add: vi.fn() } },
      { provide: UserService, useValue: { impersonating } },
    ],
  }).compileComponents();

  fixture = TestBed.createComponent(VoteCastDrawerComponent);
}

/** Opens the drawer the way dashboard-cast-drawer-host does: a voteId and no listVote. */
async function openWithoutListVote(): Promise<void> {
  fixture.componentRef.setInput('voteId', VOTE.uid);
  fixture.componentRef.setInput('listVote', null);
  fixture.componentRef.setInput('visible', true);
  await fixture.whenStable();
  fixture.detectChanges();
}

function el(testid: string): HTMLElement | null {
  return document.querySelector(`[data-testid="${testid}"]`);
}

/**
 * Covers the GH-2350 null-`listVote` states that e2e/vote-cast-drawer.spec.ts cannot reach: the
 * vote page always passes the full vote as listVote (so `startWith(listVote)` renders the header
 * even on the pre-fix template), and the dashboard-cast-drawer-host gates on a pending-actions
 * prefetch that shares the 10s voteDetailCache — a failed prefetch shows a toast and never opens
 * the drawer. Mounting the component directly with listVote=null is the only harness that
 * exercises the states the header hoisting actually fixed; every test below fails against the
 * pre-fix template, where the header lived inside `@if (vote())`.
 */
describe('VoteCastDrawerComponent — always-visible header (GH-2350)', () => {
  it('renders the header and close button while the detail load is pending, then swaps in the ballot', async () => {
    const pending = new Subject<Vote>();
    await setup(vi.fn().mockReturnValue(pending.asObservable()));

    await openWithoutListVote();

    // The reported bug: with listVote null, the pre-fix template rendered no header at all while
    // the request was in flight — the drawer had no title and could not be closed.
    expect(getVote).toHaveBeenCalledWith(VOTE.uid, { skipCache: false });
    expect(el('vote-cast-drawer-header')).toBeTruthy();
    expect(el('vote-cast-drawer-close')).toBeTruthy();
    // A skeleton occupies the title slot until the detail lands; neither content nor error shows.
    expect(el('vote-cast-drawer-title')).toBeNull();
    expect(el('vote-cast-drawer-content')).toBeNull();
    expect(el('vote-cast-drawer-error')).toBeNull();

    pending.next(VOTE);
    pending.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el('vote-cast-drawer-title')?.textContent?.trim()).toBe(VOTE.name);
    expect(el('vote-cast-question-q1')).toBeTruthy();
    expect(el('vote-cast-drawer-header')).toBeTruthy();
  });

  it('closes from the header close button while the detail load is still pending', async () => {
    const pending = new Subject<Vote>();
    await setup(vi.fn().mockReturnValue(pending.asObservable()));

    await openWithoutListVote();

    const close = el('vote-cast-drawer-close') as HTMLButtonElement | null;
    expect(close).toBeTruthy();
    close!.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.visible()).toBe(false);

    // The in-flight request settling against the closed drawer must not reopen or crash it.
    pending.next(VOTE);
    pending.complete();
    await fixture.whenStable();

    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('shows the fallback title and keeps the close button when the detail load fails', async () => {
    await setup(vi.fn().mockReturnValue(throwError(() => new Error('500'))));

    await openWithoutListVote();

    // catchError falls back to listVote (null here): the header must survive the failure with the
    // fallback title — the pre-fix template rendered only a bare vote-cast-drawer-close-error
    // button in this state, with no header, title, or vote-cast-drawer-close.
    expect(el('vote-cast-drawer-header')).toBeTruthy();
    expect(el('vote-cast-drawer-title')?.textContent?.trim()).toBe('Vote Details');
    expect(el('vote-cast-drawer-close')).toBeTruthy();
    expect(el('vote-cast-drawer-error')).toBeTruthy();
  });
});

/**
 * GH-3823 review (PRRT_kwDOPMiRQ86uw_wC @greptile-apps "Ballot keeps the old deadline",
 * PRRT_kwDOPMiRQ86uxHEw @copilot-pull-request-reviewer): initVote()'s fallback preferred the last
 * fetched full detail over listVote wholesale (to avoid wiping an in-progress ballot — see the
 * initVote() doc comment), but that meant a just-extended deadline on listVote was discarded in
 * favor of the cached detail's pre-extension end_time whenever the refetch that should have
 * picked up the extension then failed. Pins the fix: the fallback keeps the cached detail's
 * questions/answers but overlays listVote's end_time/end_time_timezone onto it.
 */
describe('VoteCastDrawerComponent — deadline fallback (GH-3823 review)', () => {
  it('shows the newer listVote deadline, not the stale cached detail, when a deadline-change refetch fails', async () => {
    const detail = { ...VOTE, end_time: '2026-01-01T00:00:00Z' };
    const extendedList = { ...VOTE, end_time: '2026-02-01T00:00:00Z' };

    const getVoteFn = vi
      .fn()
      .mockReturnValueOnce(of(detail))
      .mockReturnValueOnce(throwError(() => new Error('500')));
    await setup(getVoteFn);

    fixture.componentRef.setInput('voteId', VOTE.uid);
    fixture.componentRef.setInput('listVote', detail);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['vote']()?.end_time).toBe(detail.end_time);

    // Deadline extended while the drawer stays open; the deadline-change refetch (skipCache) fails.
    fixture.componentRef.setInput('listVote', extendedList);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getVoteFn).toHaveBeenCalledTimes(2);
    expect(getVoteFn).toHaveBeenLastCalledWith(VOTE.uid, { skipCache: true });
    // Regression: shows the NEW deadline from listVote, not the stale cached detail's end_time,
    // while still keeping the full ballot detail (poll_questions) from the cached fetch.
    expect(fixture.componentInstance['vote']()?.end_time).toBe(extendedList.end_time);
    expect(fixture.componentInstance['vote']()?.poll_questions).toEqual(detail.poll_questions);
  });
});

/**
 * GH-2326 description rendering: descriptions are poll-creator-authored rich HTML (PCC editor)
 * rendered through Angular's [innerHTML] sanitizer, while legacy plain-text descriptions rely on
 * whitespace-pre-wrap to keep their line breaks, blank lines and indentation (#4727). Both tests fail against the pre-fix template —
 * interpolation showed the markup as literal text, and the element carried no whitespace-pre-wrap.
 */
describe('VoteCastDrawerComponent — description rendering (GH-2326)', () => {
  it('renders a rich-HTML description as elements, not literal tags', async () => {
    const detail = new Subject<Vote>();
    await setup(vi.fn().mockReturnValue(detail.asObservable()));

    await openWithoutListVote();

    detail.next({ ...VOTE, description: '<p>First</p><p>Second</p>' });
    detail.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    const description = el('vote-cast-drawer-description');
    expect(description).toBeTruthy();
    expect(description!.querySelectorAll('p')).toHaveLength(2);
    expect(description!.textContent).toContain('First');
    expect(description!.textContent).toContain('Second');
    // The GH-2326 bug shape: interpolation renders the markup as visible text.
    expect(description!.textContent).not.toContain('<p>');
  });

  it('preserves plain-text whitespace via whitespace-pre-wrap', async () => {
    const detail = new Subject<Vote>();
    await setup(vi.fn().mockReturnValue(detail.asObservable()));

    await openWithoutListVote();

    detail.next({ ...VOTE, description: '  Line one\n\n\n    - indented  bullet\n1.  Line two' });
    detail.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    const description = el('vote-cast-drawer-description');
    expect(description).toBeTruthy();
    // whitespace-pre-wrap preserves line breaks, blank lines, repeated spaces and indentation while still wrapping.
    expect(description!.querySelector('span.whitespace-pre-wrap')).toBeTruthy();
    expect(description!.classList.contains('whitespace-normal')).toBe(true);
    expect(description!.classList.contains('whitespace-pre-line')).toBe(false);
    expect(description!.classList.contains('prose')).toBe(true);
    expect(description!.textContent).toBe('  Line one\n\n\n    - indented  bullet\n1.  Line two');
    // The plain-text wrapper must not interpret user text as HTML.
    expect(description!.querySelector('span.whitespace-pre-wrap')!.children).toHaveLength(0);
  });

  it('neutralizes attack payloads via the Angular sanitizer', async () => {
    const detail = new Subject<Vote>();
    await setup(vi.fn().mockReturnValue(detail.asObservable()));

    await openWithoutListVote();

    detail.next({
      ...VOTE,
      description: '<p>ok</p><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">link</a>',
    });
    detail.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    // Pins the PR's security claim: script elements, inline event handlers, and javascript:
    // URLs must be stripped by Angular's default sanitizer — a regression (e.g. a future
    // bypassSecurityTrustHtml or custom pipe) must fail here.
    const description = el('vote-cast-drawer-description');
    expect(description).toBeTruthy();
    expect(description!.querySelector('script')).toBeNull();
    expect(description!.querySelector('[onerror]')).toBeNull();
    expect(description!.querySelector('a')?.getAttribute('href')).not.toMatch(/^javascript:/);
    // Benign content survives sanitization.
    expect(description!.querySelector('p')?.textContent).toBe('ok');
    expect(description!.textContent).toContain('link');
  });

  it.each(['<p>Read the <a href="https://example.com/charter"><strong>charter</strong></a>.</p>', 'Read https://example.com/charter.\n\nThen vote.'])(
    'opens a description link without leaving the drawer or resetting the ballot: %s (#4655)',
    async (html) => {
      const submitMyResponse = vi.fn();
      await setup(vi.fn().mockReturnValue(of({ ...VOTE, description: html })), { submitMyResponse });
      await openWithoutListVote();
      const description = el('vote-cast-drawer-description')!;
      const choice = document.getElementById('vote-cast-choice-c1') as HTMLInputElement;
      choice.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(choice.checked).toBe(true);
      expect(fixture.componentInstance.form.get('q1')?.value).toBe('c1');
      const locationBefore = window.location.href;
      const opened = vi.spyOn(window, 'open').mockReturnValue(null);

      try {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        const link = description.querySelector('a')!;
        (link.querySelector('strong') ?? link).dispatchEvent(event);
        fixture.detectChanges();

        expect(opened).toHaveBeenCalledExactlyOnceWith('https://example.com/charter', '_blank', 'noopener,noreferrer');
        expect(event.defaultPrevented).toBe(true);
        expect(description.classList.contains('[&_a]:text-blue-600')).toBe(true);
        expect(description.classList.contains('[&_a]:underline')).toBe(true);
        expect(window.location.href).toBe(locationBefore);
        expect(fixture.componentInstance.visible()).toBe(true);
        expect(el('vote-cast-drawer-description')).toBe(description);
        expect(document.getElementById('vote-cast-choice-c1')).toBe(choice);
        expect(choice.checked).toBe(true);
        expect(fixture.componentInstance.form.get('q1')?.value).toBe('c1');
        expect(getVote).toHaveBeenCalledTimes(1);
        expect(submitMyResponse).not.toHaveBeenCalled();
      } finally {
        opened.mockRestore();
      }
    }
  );
});

/**
 * #4075: upstream ITX emits poll_type='majority' for single-choice board votes. PollType had no
 * MAJORITY member, so `!== PollType.GENERIC` treated it as ranked-choice and rendered the
 * drag-to-reorder ballot instead of single-choice radios. isRankedPollType is an allowlist of the
 * actual ranked methods, so majority (and a missing poll_type) fall through to the single/multiple
 * choice branches here.
 */
describe('VoteCastDrawerComponent — majority poll_type renders single-choice (#4075)', () => {
  it('renders radio buttons, not the drag-to-reorder ranked list, for a majority single_choice question', async () => {
    await setup(vi.fn().mockReturnValue(of({ ...VOTE, poll_type: PollType.MAJORITY })));

    await openWithoutListVote();

    expect(el('vote-cast-choice-c1')).toBeTruthy();
    expect(el('vote-cast-rank-c1')).toBeNull();
  });

  it('renders radio buttons when poll_type is omitted (legacy/omitted field)', async () => {
    // VOTE carries no poll_type field at all — the omitted-field case, distinct from the MAJORITY case above.
    await setup(vi.fn().mockReturnValue(of(VOTE)));

    await openWithoutListVote();

    expect(el('vote-cast-choice-c1')).toBeTruthy();
    expect(el('vote-cast-rank-c1')).toBeNull();
  });

  it('submits choice_ids, not ranked_choices, for a majority vote', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const majorityVote = { ...VOTE, poll_type: PollType.MAJORITY };
    await setup(vi.fn().mockReturnValue(of(majorityVote)), { submitMyResponse });

    await openWithoutListVote();

    (fixture.componentInstance.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();

    expect(submitMyResponse).toHaveBeenCalledWith(
      majorityVote.uid,
      expect.objectContaining({
        userVoteContent: [expect.objectContaining({ question_id: 'q1', choice_ids: ['c1'] })],
      })
    );
    const [, payload] = submitMyResponse.mock.calls[0] as [string, { userVoteContent: Record<string, unknown>[] }];
    expect(payload.userVoteContent[0]['ranked_choices']).toBeUndefined();
  });
});

describe('VoteCastDrawerComponent — Majority rules note (#6484)', () => {
  const MAJORITY_VOTE: Vote = { ...VOTE, poll_type: PollType.MAJORITY, quorum_percentage: 50, winning_threshold_percentage: 60, allow_abstain: true };
  const noteLines = (): string[] =>
    Array.from(document.querySelectorAll('[data-testid="vote-cast-majority-rules-line"]')).map((line) => line.textContent?.trim() ?? '');

  it('shows the quorum, threshold and abstention lines above the questions', async () => {
    await setup(vi.fn().mockReturnValue(of(MAJORITY_VOTE)));

    await openWithoutListVote();

    const note = el('vote-cast-majority-rules');
    expect(note?.textContent).toContain('How this vote is decided');
    expect(noteLines()).toEqual([
      'This vote counts only if 50% or more of eligible voters take part.',
      'The option with more votes than every other option wins if it receives 60% or more of the votes cast for an option. Tied leaders do not produce a winner.',
      'Abstaining counts toward turnout but not toward any option.',
    ]);
    expect(note!.compareDocumentPosition(el('vote-cast-question-q1')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('describes a Majority vote with no rules, and no abstention line when abstaining is off', async () => {
    await setup(vi.fn().mockReturnValue(of({ ...VOTE, poll_type: PollType.MAJORITY, allow_abstain: false })));

    await openWithoutListVote();

    expect(noteLines()).toEqual([
      'No minimum turnout: the vote counts however many eligible voters take part.',
      'The option with more votes than every other option wins. Tied leaders do not produce a winner.',
    ]);
  });

  it.each([PollType.GENERIC, PollType.CONDORCET_IRV])('shows no note on a %s ballot', async (pollType) => {
    await setup(vi.fn().mockReturnValue(of({ ...MAJORITY_VOTE, poll_type: pollType })));

    await openWithoutListVote();

    expect(el('vote-cast-question-q1')).toBeTruthy();
    expect(el('vote-cast-majority-rules')).toBeNull();
  });

  it('keeps the note when reviewing a recorded Majority ballot', async () => {
    const ballot: MyVoteBallot = {
      vote_response_uid: 'vr-1',
      vote_uid: VOTE.uid,
      abstained: false,
      poll_answers: [
        { question_id: 'q1', prompt: '', type: 'single_choice', user_choice: [{ choice_id: 'c1', choice_text: 'Approve' }], ranked_user_choice: [] },
      ],
      comment_responses: [],
      can_change_vote: false,
    };
    await setup(vi.fn().mockReturnValue(of(MAJORITY_VOTE)), { getMyVoteBallot: vi.fn().mockReturnValue(of(ballot)) });
    fixture.componentRef.setInput('changeMode', true);

    await openWithoutListVote();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el('vote-cast-ballot-final')).toBeTruthy();
    expect(el('vote-cast-question-q1')).toBeTruthy();
    expect(noteLines()).toHaveLength(3);
  });

  it('hides unconfirmed rules after a failed fetch and reopening, then shows recovered details', async () => {
    const first = new Subject<Vote>();
    const reopened = new Subject<Vote>();
    const recovered = new Subject<Vote>();
    await setup(vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(reopened).mockReturnValueOnce(recovered));
    const listVote: Vote = { ...VOTE, poll_type: PollType.MAJORITY };
    fixture.componentRef.setInput('voteId', listVote.uid);
    fixture.componentRef.setInput('listVote', listVote);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(el('vote-cast-majority-rules')).toBeNull();

    first.error(new Error('500'));
    await fixture.whenStable();
    expect(fixture.componentInstance['vote']()?.poll_type).toBe(PollType.MAJORITY);
    expect(el('vote-cast-question-q1')).toBeTruthy();
    expect(el('vote-cast-majority-rules')).toBeNull();

    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(el('vote-cast-majority-rules')).toBeNull();
    reopened.error(new Error('500'));
    await fixture.whenStable();
    expect(fixture.componentInstance['vote']()?.poll_type).toBe(PollType.MAJORITY);
    expect(el('vote-cast-majority-rules')).toBeNull();

    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(el('vote-cast-majority-rules')).toBeNull();
    recovered.next(MAJORITY_VOTE);
    recovered.complete();
    await fixture.whenStable();
    expect(noteLines()[0]).toContain('50% or more');
    expect(noteLines()).toHaveLength(3);
  });

  it('keeps confirmed rules during a failed refresh but does not confirm a different vote', async () => {
    const refresh = new Subject<Vote>();
    const otherDetail = new Subject<Vote>();
    await setup(vi.fn().mockReturnValueOnce(of(MAJORITY_VOTE)).mockReturnValueOnce(refresh).mockReturnValueOnce(otherDetail));
    fixture.componentRef.setInput('voteId', MAJORITY_VOTE.uid);
    fixture.componentRef.setInput('listVote', MAJORITY_VOTE);
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(noteLines()).toHaveLength(3);

    fixture.componentInstance.visible.set(false);
    await fixture.whenStable();
    fixture.componentInstance.visible.set(true);
    await fixture.whenStable();
    expect(noteLines()).toHaveLength(3);
    refresh.error(new Error('500'));
    await fixture.whenStable();
    expect(noteLines()[0]).toContain('50% or more');

    const otherVote: Vote = { ...VOTE, uid: 'other-majority', poll_type: PollType.MAJORITY };
    fixture.componentRef.setInput('voteId', otherVote.uid);
    fixture.componentRef.setInput('listVote', otherVote);
    await fixture.whenStable();
    expect(el('vote-cast-majority-rules')).toBeNull();
    otherDetail.error(new Error('500'));
    await fixture.whenStable();
    expect(fixture.componentInstance['vote']()?.poll_type).toBe(PollType.MAJORITY);
    expect(el('vote-cast-majority-rules')).toBeNull();
  });
});

/**
 * PR #4076 review (dealako, copilot-pull-request-reviewer): the first-open fallback strips poll_type
 * from an unconfirmed listVote so an unconfirmed majority claim can't flip the ballot to ranked (see
 * the block above) — but stripping it unconditionally also meant a failed first detail fetch for a
 * genuinely ranked vote fell back to that same stripped value, silently downgrading it to a
 * submittable single-choice ballot. Pins the fix: the terminal-failure fallback (no cached detail to
 * fall back to) restores the list row's own poll_type instead of the stripped transient one.
 */
describe('VoteCastDrawerComponent — ranked listVote survives a failed first-open detail fetch (#4076 review)', () => {
  it('keeps a ranked listVote classified as ranked when the first detail fetch fails outright', async () => {
    const rankedListVote: Vote = { ...VOTE, poll_type: PollType.INSTANT_RUNOFF_VOTE };
    await setup(vi.fn().mockReturnValue(throwError(() => new Error('500'))));

    fixture.componentRef.setInput('voteId', rankedListVote.uid);
    fixture.componentRef.setInput('listVote', rankedListVote);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance['isRankedPoll']()).toBe(true);
    expect(el('vote-cast-rank-c1')).toBeTruthy();
    expect(el('vote-cast-choice-c1')).toBeNull();
  });
});

describe('VoteCastDrawerComponent — locked review of a final ballot (#4331)', () => {
  const REVIEW_VOTE: Vote = {
    ...VOTE,
    allow_abstain: true,
    poll_questions: [
      VOTE.poll_questions![0],
      {
        question_id: 'q2',
        prompt: 'Which committees should review it?',
        type: 'multiple_choice',
        choices: [
          { choice_id: 'm1', choice_text: 'Legal' },
          { choice_id: 'm2', choice_text: 'Finance' },
          { choice_id: 'm3', choice_text: 'Security' },
        ],
      },
    ],
    poll_comment_prompts: [{ prompt_id: 'p1', prompt: 'Anything else?' }],
  } as Vote;
  const BALLOT: MyVoteBallot = {
    vote_response_uid: 'vr-1',
    vote_uid: VOTE.uid,
    abstained: false,
    poll_answers: [
      { question_id: 'q1', prompt: '', type: 'single_choice', user_choice: [{ choice_id: 'c2', choice_text: 'Reject' }], ranked_user_choice: [] },
      {
        question_id: 'q2',
        prompt: '',
        type: 'multiple_choice',
        user_choice: [
          { choice_id: 'm1', choice_text: 'Legal' },
          { choice_id: 'm3', choice_text: 'Security' },
        ],
        ranked_user_choice: [],
      },
    ],
    comment_responses: [{ prompt_id: 'p1', comment_text: 'Needs a second reading' }],
    vote_creation_time: '2026-10-20T10:00:00Z',
    // The app reaches a locked review only through change mode on a ballot that can no longer change.
    can_change_vote: false,
  };

  const RANKED_VOTE: Vote = {
    ...VOTE,
    allow_abstain: true,
    poll_type: PollType.INSTANT_RUNOFF_VOTE,
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Rank the candidates',
        type: 'multiple_choice',
        choices: [
          { choice_id: 'r1', choice_text: 'Avery' },
          { choice_id: 'r2', choice_text: 'Blake' },
          { choice_id: 'r3', choice_text: 'Casey' },
        ],
      },
    ],
    poll_comment_prompts: [{ prompt_id: 'p1', prompt: 'Anything else?' }],
  };
  const RANKED_BALLOT: MyVoteBallot = {
    ...BALLOT,
    poll_answers: [
      {
        question_id: 'q1',
        prompt: 'Rank the candidates',
        type: 'multiple_choice',
        user_choice: [],
        ranked_user_choice: [
          { choice_id: 'r3', choice_text: 'Casey', choice_rank: 1 },
          { choice_id: 'r1', choice_text: 'Avery', choice_rank: 2 },
        ],
      },
    ],
  };

  async function openReview(vote: Vote, getMyVoteBallot: ReturnType<typeof vi.fn>, overrides: Record<string, unknown> = {}): Promise<void> {
    await setup(vi.fn().mockReturnValue(of(vote)), { getMyVoteBallot, ...overrides });
    fixture.componentRef.setInput('changeMode', true);
    await openWithoutListVote();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function submitButton(): HTMLButtonElement | null {
    return el('vote-cast-submit-button')?.querySelector('button') ?? null;
  }

  it.each([true, undefined, null])('hides private Review content during impersonation (privacy %s)', async (privacy) => {
    const getMyVoteBallot = vi.fn().mockReturnValue(of(BALLOT));
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await setup(vi.fn().mockReturnValue(of({ ...REVIEW_VOTE, pseudo_anonymity: privacy })), { getMyVoteBallot, updateMyResponse });
    impersonating.set(true);
    fixture.componentRef.setInput('changeMode', true);
    await openWithoutListVote();
    expect(el('vote-cast-impersonation-notice')?.textContent).toContain('This ballot is private');
    expect(getMyVoteBallot).not.toHaveBeenCalled();
    expect(el('vote-cast-question-q1')).toBeNull();
    expect(fixture.componentInstance['drawerPt']()).toEqual({ footer: { class: 'hidden' } });
    expect(submitButton()).toBeNull();
    fixture.componentInstance['onSubmit']();
    expect(updateMyResponse).not.toHaveBeenCalled();
  });

  it('allows locked named Review during impersonation', async () => {
    const getMyVoteBallot = vi.fn().mockReturnValue(of(BALLOT));
    await setup(vi.fn().mockReturnValue(of({ ...REVIEW_VOTE, pseudo_anonymity: false })), { getMyVoteBallot });
    impersonating.set(true);
    fixture.componentRef.setInput('changeMode', true);
    await openWithoutListVote();
    expect(getMyVoteBallot).toHaveBeenCalledWith(VOTE.uid);
    expect(fixture.componentInstance.form.get('q1')?.value).toBe('c2');
    expect(fixture.componentInstance.form.disabled).toBe(true);
    expect(el('vote-cast-impersonation-notice')?.textContent).toContain('Ballots are read-only');
    expect(el('vote-cast-review-notice')?.textContent?.trim()).toBe('Your vote has been recorded.');
    expect(el('vote-cast-ballot-final')).toBeNull();
    expect(submitButton()).toBeNull();
  });

  it.each([false, true, undefined, null])('explains why a first ballot cannot be cast during impersonation (privacy %s)', async (privacy) => {
    const submitMyResponse = vi.fn();
    await setup(vi.fn().mockReturnValue(of({ ...REVIEW_VOTE, pseudo_anonymity: privacy })), { submitMyResponse });
    impersonating.set(true);
    await openWithoutListVote();
    expect(el('vote-cast-impersonation-notice')?.textContent).toContain('You cannot cast or change their vote.');
    expect(el('vote-cast-impersonation-notice')?.textContent).not.toContain('This ballot is private');
    expect(el('vote-cast-question-q1')).toBeNull();
    expect(fixture.componentInstance['drawerPt']()).toEqual({ footer: { class: 'hidden' } });
    expect(submitButton()).toBeNull();
    fixture.componentInstance['onSubmit']();
    expect(submitMyResponse).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'omitted', prompts: undefined },
    { label: 'empty', prompts: [] },
  ])('preserves late saved comments in locked Review when prompts are $label', async ({ prompts }) => {
    const pending = new Subject<MyVoteBallot | null>();
    await openReview({ ...REVIEW_VOTE, poll_comment_prompts: prompts }, vi.fn().mockReturnValue(pending));
    expect(el('vote-cast-comments')).toBeNull();

    pending.next(BALLOT);
    pending.complete();
    await fixture.whenStable();
    fixture.detectChanges();

    const comment = el('vote-cast-comment-p1');
    expect(comment?.textContent).toContain('Comment');
    const textarea = comment?.querySelector('textarea');
    expect(textarea?.value).toBe('Needs a second reading');
    expect(textarea?.disabled).toBe(true);
    expect(fixture.componentInstance.commentForm.disabled).toBe(true);
    expect(submitButton()).toBeNull();
  });

  it('preserves known comment labels and saved-only prompts in Review without changing the vote', async () => {
    await openReview(
      REVIEW_VOTE,
      vi.fn().mockReturnValue(
        of({
          ...BALLOT,
          comment_responses: [
            ...BALLOT.comment_responses,
            { prompt_id: 'saved-only', comment_text: 'Recorded on an older prompt' },
            { prompt_id: 'blank-only', comment_text: '  ' },
          ],
        })
      )
    );

    expect(el('vote-cast-comment-p1')?.textContent).toContain('Anything else?');
    expect(el('vote-cast-comment-saved-only')?.querySelector('textarea')?.value).toBe('Recorded on an older prompt');
    expect(el('vote-cast-comment-saved-only')?.querySelector('textarea')?.disabled).toBe(true);
    expect(el('vote-cast-comment-blank-only')).toBeNull();
    expect(REVIEW_VOTE.poll_comment_prompts).toEqual([{ prompt_id: 'p1', prompt: 'Anything else?' }]);
  });

  it('shows recorded single/multiple choices and comments in disabled voting controls', async () => {
    const getMyVoteBallot = vi.fn().mockReturnValue(of(BALLOT));
    await openReview(REVIEW_VOTE, getMyVoteBallot);
    const component = fixture.componentInstance;

    expect(getMyVoteBallot).toHaveBeenCalledWith(VOTE.uid);
    expect(component.form.get('q1')?.value).toBe('c2');
    expect(component.form.get('q2')?.value).toEqual(['m1', 'm3']);
    expect(component.commentForm.get('p1')?.value).toBe('Needs a second reading');
    expect(component.form.disabled).toBe(true);
    expect(component.commentForm.disabled).toBe(true);
    expect(component.abstainControl.disabled).toBe(true);
    expect(el('vote-cast-ballot-final')?.textContent?.trim()).toBe("Your vote is final and can't be changed.");
    expect(submitButton()).toBeNull();
    expect(el('vote-cast-cancel-button')?.textContent?.trim()).toBe('Close');
    expect(el('vote-cast-footer')?.contains(el('vote-cast-cancel-button'))).toBe(true);

    const recordedRadio = document.getElementById('vote-cast-choice-c2') as HTMLInputElement;
    expect(recordedRadio.checked).toBe(true);
    expect(recordedRadio.disabled).toBe(true);
    const checkbox = document.getElementById('vote-cast-choice-m1') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(checkbox.disabled).toBe(true);
    const textarea = document.querySelector('textarea') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Needs a second reading');
    expect(textarea.disabled).toBe(true);

    (document.getElementById('vote-cast-choice-c1') as HTMLInputElement).click();
    checkbox.click();
    (document.getElementById('vote-cast-abstain') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(component.form.get('q1')?.value).toBe('c2');
    expect(component.form.get('q2')?.value).toEqual(['m1', 'm3']);
    expect(component.abstainControl.value).toBe(false);
  });

  it('renders recorded-only single and multiple choices as selected, disabled controls', async () => {
    const vote: Vote = {
      ...REVIEW_VOTE,
      poll_questions: REVIEW_VOTE.poll_questions!.map((question) => ({
        ...question,
        choices: question.choices.filter((choice) => !['c2', 'm1', 'm3'].includes(choice.choice_id)),
      })),
    };
    await openReview(vote, vi.fn().mockReturnValue(of(BALLOT)));
    const component = fixture.componentInstance;

    expect(component.form.get('q1')?.value).toBe('c2');
    expect(component.form.get('q2')?.value).toEqual(['m1', 'm3']);
    for (const [id, text] of [
      ['c2', 'Reject'],
      ['m1', 'Legal'],
      ['m3', 'Security'],
    ]) {
      const control = document.getElementById(`vote-cast-choice-${id}`) as HTMLInputElement;
      expect(control.checked).toBe(true);
      expect(control.disabled).toBe(true);
      expect(el(`vote-cast-question-${id === 'c2' ? 'q1' : 'q2'}`)?.textContent).toContain(text);
    }
    expect(submitButton()).toBeNull();
  });

  it('renders recorded-only ranked choices with their saved text and order', async () => {
    const vote: Vote = {
      ...RANKED_VOTE,
      poll_questions: RANKED_VOTE.poll_questions!.map((question) => ({
        ...question,
        choices: question.choices.filter((choice) => choice.choice_id !== 'r3'),
      })),
    };
    await openReview(vote, vi.fn().mockReturnValue(of(RANKED_BALLOT)));

    expect(fixture.componentInstance.form.get('q1')?.value).toEqual(['r3', 'r1']);
    expect(el('vote-cast-rank-r3')?.textContent).toContain('Casey');
    const ranked = Array.from(document.querySelectorAll('.cdk-drag') as NodeListOf<HTMLElement>);
    expect(ranked.map((row) => row.getAttribute('data-testid'))).toEqual(['vote-cast-rank-r3', 'vote-cast-rank-r1']);
    expect((el('vote-cast-rank-up-r3') as HTMLButtonElement).disabled).toBe(true);
    expect(el('vote-cast-unranked-r2')?.textContent).toContain('Blake');
    expect(submitButton()).toBeNull();
  });

  it('shows only recorded ranks, keeps other choices unranked, and blocks reordering', async () => {
    await openReview(RANKED_VOTE, vi.fn().mockReturnValue(of(RANKED_BALLOT)));
    const component = fixture.componentInstance;

    expect(component.form.get('q1')?.value).toEqual(['r3', 'r1']);
    expect(el('vote-cast-rank-r2')).toBeNull();
    expect(el('vote-cast-unranked-r2')?.textContent).toContain('Blake');
    expect(el('vote-cast-add-rank-r2')).toBeNull();
    expect(el('vote-cast-unrank-r1')).toBeNull();
    expect(el('vote-cast-rank-r3')?.classList.contains('cdk-drag-disabled')).toBe(true);
    expect(el('vote-cast-rank-r3')?.classList.contains('cursor-not-allowed')).toBe(true);
    expect(el('vote-cast-rank-r3')?.classList.contains('cursor-grab')).toBe(false);
    expect(el('vote-cast-rank-r3')?.classList.contains('select-none')).toBe(false);
    expect((el('vote-cast-rank-up-r1') as HTMLButtonElement).disabled).toBe(true);
    expect((el('vote-cast-rank-down-r3') as HTMLButtonElement).disabled).toBe(true);

    component['moveRank']('q1', 1, 0);
    component['onRankedDrop']('q1', { previousIndex: 0, currentIndex: 1 } as CdkDragDrop<string[]>);
    expect(component.form.get('q1')?.value).toEqual(['r3', 'r1']);
  });

  it('cannot submit a review even when the submit handler is invoked directly', async () => {
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await openReview(REVIEW_VOTE, vi.fn().mockReturnValue(of(BALLOT)), { updateMyResponse });
    const component = fixture.componentInstance;
    const emitted = vi.spyOn(component.voteSubmitted, 'emit');

    component['onSubmit']();
    expect(updateMyResponse).not.toHaveBeenCalled();
    expect(emitted).not.toHaveBeenCalled();
    expect(TestBed.inject(MessageService).add).not.toHaveBeenCalled();
    expect(component['submitDisabled']()).toBe(true);
  });

  it.each([REVIEW_VOTE, RANKED_VOTE])('shows a locked abstention without inventing answer choices', async (vote) => {
    await openReview(vote, vi.fn().mockReturnValue(of({ ...BALLOT, abstained: true, poll_answers: [] })));
    const component = fixture.componentInstance;

    expect(component.abstainControl.value).toBe(true);
    expect(component.abstainControl.disabled).toBe(true);
    expect((document.getElementById('vote-cast-abstain') as HTMLInputElement).checked).toBe(true);
    expect(component.form.get('q1')?.value).toEqual(vote.poll_type === PollType.INSTANT_RUNOFF_VOTE ? [] : null);
    expect(submitButton()).toBeNull();
  });

  it('shows the recorded abstention, not "no questions", when the vote metadata has no questions', async () => {
    await openReview({ ...REVIEW_VOTE, poll_questions: undefined }, vi.fn().mockReturnValue(of({ ...BALLOT, abstained: true, poll_answers: [] })));

    expect(el('vote-cast-drawer-no-questions')).toBeNull();
    expect((document.getElementById('vote-cast-abstain') as HTMLInputElement).checked).toBe(true);
    expect(fixture.componentInstance.abstainControl.disabled).toBe(true);
  });

  it('shows the ballot loading state, not "no questions", while a review without question metadata loads', async () => {
    const pending = new Subject<MyVoteBallot | null>();
    await openReview({ ...REVIEW_VOTE, poll_questions: undefined }, vi.fn().mockReturnValue(pending.asObservable()));

    expect(el('vote-cast-drawer-no-questions')).toBeNull();
    expect(el('vote-cast-ballot-loading')).not.toBeNull();
  });

  it('still shows a recorded abstention if abstaining is no longer offered', async () => {
    await openReview({ ...REVIEW_VOTE, allow_abstain: false }, vi.fn().mockReturnValue(of({ ...BALLOT, abstained: true, poll_answers: [] })));
    expect((document.getElementById('vote-cast-abstain') as HTMLInputElement).checked).toBe(true);
    expect(fixture.componentInstance.abstainControl.disabled).toBe(true);
  });

  it('reloads a ballot on reopen without retaining the previous recorded choices', async () => {
    const getMyVoteBallot = vi
      .fn()
      .mockReturnValueOnce(of(BALLOT))
      .mockReturnValue(of({ ...BALLOT, abstained: true, poll_answers: [] }));
    await openReview(REVIEW_VOTE, getMyVoteBallot);
    const component = fixture.componentInstance;
    component.visible.set(false);
    await fixture.whenStable();
    component.visible.set(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getMyVoteBallot).toHaveBeenCalledTimes(2);
    expect(component.abstainControl.value).toBe(true);
    expect(component.form.get('q1')?.value).toBeNull();
    expect(component.form.get('q2')?.value).toEqual([]);
    expect(component.form.disabled).toBe(true);
  });

  it('shows loading without a blank ballot and retains a usable Close action', async () => {
    const pending = new Subject<MyVoteBallot | null>();
    await openReview(REVIEW_VOTE, vi.fn().mockReturnValue(pending.asObservable()));

    expect(el('vote-cast-ballot-loading')).not.toBeNull();
    expect(el('vote-cast-question-q1')).toBeNull();
    expect(submitButton()).toBeNull();
    expect(fixture.componentInstance.abstainControl.disabled).toBe(true);
    expect(fixture.componentInstance['drawerPt']()).toEqual({ footer: { class: 'border-t border-slate-200' } });
    el('vote-cast-cancel-button')?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it.each([
    ['fails', () => throwError(() => new Error('500'))],
    ['finds no ballot', () => of(null)],
    ['returns a different vote', () => of({ ...BALLOT, vote_uid: 'other-vote' })],
  ])('shows a read-only error when the ballot load %s', async (_label, load) => {
    await openReview(REVIEW_VOTE, vi.fn().mockImplementation(load));

    expect(el('vote-cast-ballot-error')?.textContent).toContain("Couldn't load your submitted ballot.");
    expect(el('vote-cast-review-notice')).toBeNull();
    expect(el('vote-cast-question-q1')).toBeNull();
    expect(submitButton()).toBeNull();
  });

  it('does not show a previous ballot while loading a different vote', async () => {
    const pending = new Subject<MyVoteBallot | null>();
    const getMyVoteBallot = vi.fn().mockReturnValueOnce(of(BALLOT)).mockReturnValue(pending.asObservable());
    await openReview(REVIEW_VOTE, getMyVoteBallot);
    getVote.mockReturnValue(of({ ...REVIEW_VOTE, uid: 'other-vote' }));
    fixture.componentRef.setInput('voteId', 'other-vote');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el('vote-cast-ballot-loading')).not.toBeNull();
    expect(el('vote-cast-question-q1')).toBeNull();
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('restores empty editable controls when a reused drawer switches to a first ballot', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    await openReview(REVIEW_VOTE, vi.fn().mockReturnValue(of(BALLOT)), { submitMyResponse });
    const component = fixture.componentInstance;
    component.visible.set(false);
    await fixture.whenStable();
    fixture.componentRef.setInput('changeMode', false);
    fixture.componentRef.setInput('voteId', 'new-vote');
    getVote.mockReturnValue(of({ ...REVIEW_VOTE, uid: 'new-vote' }));
    component.visible.set(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.form.enabled).toBe(true);
    expect(component.commentForm.enabled).toBe(true);
    expect(component.abstainControl.enabled).toBe(true);
    expect(component.form.get('q1')?.value).toBeNull();
    expect(component.form.get('q2')?.value).toEqual([]);
    expect(component.commentForm.get('p1')?.value).toBe('');
    expect(submitButton()?.textContent?.trim()).toBe('Submit Vote');
    component.form.patchValue({ q1: 'c1', q2: ['m2'] });
    component['onSubmit']();
    expect(submitMyResponse).toHaveBeenCalledWith('new-vote', expect.objectContaining({ abstain: false }));
  });

  it('keeps the first-ballot ranked form editable and seeded in full declared order', async () => {
    const getMyVoteBallot = vi.fn();
    await setup(vi.fn().mockReturnValue(of(RANKED_VOTE)), { getMyVoteBallot });
    await openWithoutListVote();
    const component = fixture.componentInstance;

    expect(getMyVoteBallot).not.toHaveBeenCalled();
    expect(component.form.get('q1')?.value).toEqual(['r1', 'r2', 'r3']);
    expect(component.form.enabled).toBe(true);
    expect(el('vote-cast-review-notice')).toBeNull();
    expect(submitButton()?.textContent?.trim()).toBe('Submit Vote');
    component['moveRank']('q1', 0, 1);
    expect(component.form.get('q1')?.value).toEqual(['r2', 'r1', 'r3']);
  });
});

describe('VoteCastDrawerComponent — change mode and final notice (#4723)', () => {
  const CHANGE_VOTE: Vote = {
    ...VOTE,
    allow_abstain: true,
    poll_comment_prompts: [{ prompt_id: 'p1', prompt: 'Anything else?' }],
  } as Vote;
  const BALLOT: MyVoteBallot = {
    vote_response_uid: 'vr-1',
    vote_uid: VOTE.uid,
    abstained: false,
    poll_answers: [{ question_id: 'q1', prompt: '', type: 'single_choice', user_choice: [{ choice_id: 'c2', choice_text: 'Reject' }], ranked_user_choice: [] }],
    comment_responses: [{ prompt_id: 'p1', comment_text: 'Needs a second reading' }],
    vote_creation_time: '2026-10-20T10:00:00Z',
    can_change_vote: true,
  };

  async function open(vote: Vote, overrides: Record<string, unknown>, inputs: { changeMode?: boolean } = {}): Promise<void> {
    await setup(vi.fn().mockReturnValue(of(vote)), overrides);
    if (inputs.changeMode) fixture.componentRef.setInput('changeMode', true);
    await openWithoutListVote();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function submitButton(): HTMLButtonElement | null {
    return el('vote-cast-submit-button')?.querySelector('button') ?? null;
  }

  it.each([PollType.MAJORITY, PollType.INSTANT_RUNOFF_VOTE])(
    'waits for initial %s detail when the ballot arrives first, then preserves edits across refreshes',
    async (pollType) => {
      const detail = new Subject<Vote>();
      const refresh = new Subject<Vote>();
      const ballot = new Subject<MyVoteBallot | null>();
      const vote: Vote = { ...CHANGE_VOTE, poll_type: pollType };
      const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
      await setup(vi.fn().mockReturnValueOnce(detail.asObservable()).mockReturnValueOnce(refresh.asObservable()), {
        getMyVoteBallot: vi.fn().mockReturnValue(ballot.asObservable()),
        updateMyResponse,
      });
      fixture.componentRef.setInput('changeMode', true);
      fixture.componentRef.setInput('voteId', vote.uid);
      fixture.componentRef.setInput('listVote', vote);
      fixture.componentRef.setInput('visible', true);
      await fixture.whenStable();
      ballot.next(BALLOT);
      ballot.complete();
      await fixture.whenStable();
      fixture.detectChanges();
      const component = fixture.componentInstance;

      expect(component['loadingVote']()).toBe(true);
      expect(el('vote-cast-question-q1')).toBeNull();
      expect(el('vote-cast-comment-textarea-p1')).toBeNull();
      expect(component['drawerPt']()).toEqual({ footer: { class: 'hidden' } });
      expect(updateMyResponse).not.toHaveBeenCalled();

      detail.next(vote);
      detail.complete();
      await fixture.whenStable();
      fixture.detectChanges();
      const ranked = pollType === PollType.INSTANT_RUNOFF_VOTE;
      expect(component['loadingVote']()).toBe(false);
      expect(el('vote-cast-question-q1')).not.toBeNull();
      expect(component.form.get('q1')?.value).toEqual(ranked ? ['c2'] : 'c2');

      const draft = ranked ? ['c1'] : 'c1';
      (component.form.get('q1') as unknown as FormControl<string | string[]>).setValue(draft);
      (component.commentForm.get('p1') as unknown as FormControl<string>).setValue('Draft revision');
      const extended = { ...vote, end_time: '2099-07-01T18:00:00Z' };
      fixture.componentRef.setInput('listVote', extended);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component['loadingVote']()).toBe(false);
      expect(el('vote-cast-question-q1')).not.toBeNull();
      expect(component.form.get('q1')?.value).toEqual(draft);
      refresh.next(extended);
      refresh.complete();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(component.form.get('q1')?.value).toEqual(draft);
      expect(component.commentForm.get('p1')?.value).toBe('Draft revision');
      expect(submitButton()?.disabled).toBe(false);
      submitButton()!.click();
      const answer = ranked ? { question_id: 'q1', ranked_choices: [{ choice_id: 'c1', choice_rank: 1 }] } : { question_id: 'q1', choice_ids: ['c1'] };
      expect(updateMyResponse).toHaveBeenCalledWith(vote.uid, {
        abstain: false,
        user_vote_content: [answer],
        comment_responses: [{ prompt_id: 'p1', comment_text: 'Draft revision' }],
      });
    }
  );

  it.each(['success', 'failure'] as const)('preserves a settled fallback and draft through a later refresh %s', async (outcome) => {
    const detail = new Subject<Vote>();
    const refresh = new Subject<Vote>();
    const vote: Vote = { ...CHANGE_VOTE, poll_type: PollType.INSTANT_RUNOFF_VOTE };
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await setup(vi.fn().mockReturnValueOnce(detail.asObservable()).mockReturnValueOnce(refresh.asObservable()), {
      getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)),
      updateMyResponse,
    });
    fixture.componentRef.setInput('changeMode', true);
    fixture.componentRef.setInput('voteId', vote.uid);
    fixture.componentRef.setInput('listVote', vote);
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component['loadingVote']()).toBe(true);
    expect(el('vote-cast-question-q1')).toBeNull();

    detail.error(new Error('500'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['loadingVote']()).toBe(false);
    expect(component['isRankedPoll']()).toBe(true);
    expect(component.form.get('q1')?.value).toEqual(['c2']);
    expect(el('vote-cast-question-q1')).not.toBeNull();
    (component.form.get('q1') as unknown as FormControl<string[]>).setValue(['c1']);
    (component.commentForm.get('p1') as unknown as FormControl<string>).setValue('Draft after fallback');
    const endTime = '2099-07-01T18:00:00Z';
    fixture.componentRef.setInput('listVote', { ...vote, end_time: endTime, poll_questions: undefined, poll_comment_prompts: undefined });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['loadingVote']()).toBe(false);
    expect(component['isRankedPoll']()).toBe(true);
    expect(el('vote-cast-question-q1')).not.toBeNull();
    expect(component['drawerPt']()).toEqual({ footer: { class: 'border-t border-slate-200' } });
    expect(component.form.get('q1')?.value).toEqual(['c1']);
    expect(component.commentForm.get('p1')?.value).toBe('Draft after fallback');
    if (outcome === 'success') {
      refresh.next({ ...vote, end_time: endTime });
      refresh.complete();
    } else {
      refresh.error(new Error('500'));
    }
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component['loadingVote']()).toBe(false);
    expect(component['vote']()?.end_time).toBe(endTime);
    expect(component.form.get('q1')?.value).toEqual(['c1']);
    expect(component.commentForm.get('p1')?.value).toBe('Draft after fallback');
    expect(submitButton()?.disabled).toBe(false);
    submitButton()!.click();
    expect(updateMyResponse).toHaveBeenCalledWith(vote.uid, {
      abstain: false,
      user_vote_content: [{ question_id: 'q1', ranked_choices: [{ choice_id: 'c1', choice_rank: 1 }] }],
      comment_responses: [{ prompt_id: 'p1', comment_text: 'Draft after fallback' }],
    });
  });

  it('prefills the submitted ballot, keeps it editable, and saves the change with PUT', async () => {
    const getMyVoteBallot = vi.fn().mockReturnValue(of(BALLOT));
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    const submitMyResponse = vi.fn();
    await open(CHANGE_VOTE, { getMyVoteBallot, updateMyResponse, submitMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;
    const emitted: string[] = [];
    component.voteSubmitted.subscribe((uid) => emitted.push(uid));

    expect(getMyVoteBallot).toHaveBeenCalledWith(VOTE.uid);
    expect(component.form.get('q1')?.value).toBe('c2');
    expect(component.commentForm.get('p1')?.value).toBe('Needs a second reading');
    expect(component.form.enabled).toBe(true);
    expect(component.abstainControl.enabled).toBe(true);
    expect(el('vote-cast-review-notice')).toBeNull();
    expect(submitButton()?.textContent?.trim()).toBe('Update Vote');

    (component.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    (component.commentForm.get('p1') as unknown as FormControl<string>).setValue('');
    component['onSubmit']();

    expect(submitMyResponse).not.toHaveBeenCalled();
    // A cleared comment is sent as an empty list so it replaces the stored one.
    expect(updateMyResponse).toHaveBeenCalledExactlyOnceWith(VOTE.uid, {
      abstain: false,
      user_vote_content: [{ question_id: 'q1', choice_ids: ['c1'] }],
      comment_responses: [],
    });
    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Vote updated' }));
    expect(emitted).toEqual([VOTE.uid]);
    expect(component.visible()).toBe(false);
  });

  it.each([false, undefined])('can clear a recorded abstention when allow_abstain is %s', async (allowAbstain) => {
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await open(
      { ...CHANGE_VOTE, allow_abstain: allowAbstain },
      { getMyVoteBallot: vi.fn().mockReturnValue(of({ ...BALLOT, abstained: true, poll_answers: [] })), updateMyResponse },
      { changeMode: true }
    );
    const component = fixture.componentInstance;
    const checkbox = document.getElementById('vote-cast-abstain') as HTMLInputElement;

    expect(checkbox).not.toBeNull();
    expect(checkbox.checked).toBe(true);
    expect(checkbox.disabled).toBe(false);
    expect(component.form.disabled).toBe(true);
    checkbox.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.abstainControl.value).toBe(false);
    expect(component.form.enabled).toBe(true);
    expect(el('vote-cast-abstain-toggle')).toBeNull();
    (component.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(submitButton()?.disabled).toBe(false);
    submitButton()!.click();

    expect(updateMyResponse).toHaveBeenCalledWith(
      VOTE.uid,
      expect.objectContaining({
        abstain: false,
        user_vote_content: [{ question_id: 'q1', choice_ids: ['c1'] }],
      })
    );
  });

  it.each([undefined, []])('submits saved questions when poll_questions is %s', async (pollQuestions) => {
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await open(
      { ...CHANGE_VOTE, poll_questions: pollQuestions },
      { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse },
      { changeMode: true }
    );
    const component = fixture.componentInstance;
    expect(component.form.get('q1')?.value).toBe('c2');
    expect(document.getElementById('vote-cast-choice-c2')).not.toBeNull();
    expect(submitButton()?.disabled).toBe(false);
    submitButton()!.click();

    expect(updateMyResponse).toHaveBeenCalledExactlyOnceWith(VOTE.uid, {
      abstain: false,
      user_vote_content: [{ question_id: 'q1', choice_ids: ['c2'] }],
      comment_responses: BALLOT.comment_responses,
    });
  });

  it.each([
    ['changes are disabled', { allow_vote_change: false }, undefined],
    ['ITX locks the ballot', { allow_vote_change: true }, false],
    ['the vote has ended', { status: PollStatus.ENDED }, undefined],
  ] as const)('reviews the saved ballot without edit or submit controls when %s', async (_label, vote, canChangeVote) => {
    const updateMyResponse = vi.fn();
    const submitMyResponse = vi.fn();
    await open(
      { ...CHANGE_VOTE, ...vote },
      { getMyVoteBallot: vi.fn().mockReturnValue(of({ ...BALLOT, can_change_vote: canChangeVote })), updateMyResponse, submitMyResponse },
      { changeMode: true }
    );

    expect(fixture.componentInstance.form.get('q1')?.value).toBe('c2');
    expect(fixture.componentInstance.form.disabled).toBe(true);
    expect(fixture.componentInstance.commentForm.disabled).toBe(true);
    expect(fixture.componentInstance.abstainControl.disabled).toBe(true);
    expect(el('vote-cast-submit-button')).toBeNull();
    expect(el('vote-cast-ballot-final')?.textContent).toContain("Your vote is final and can't be changed.");
    fixture.componentInstance['onSubmit']();
    expect(updateMyResponse).not.toHaveBeenCalled();
    expect(submitMyResponse).not.toHaveBeenCalled();
  });

  it.each([
    ['a legacy vote', undefined, undefined],
    ['an allowed vote', true, undefined],
    ['ITX explicitly allows changes', false, true],
  ] as const)('allows updating the recorded ballot when %s', async (_label, allowVoteChange, canChangeVote) => {
    await open(
      { ...CHANGE_VOTE, allow_vote_change: allowVoteChange },
      { getMyVoteBallot: vi.fn().mockReturnValue(of({ ...BALLOT, can_change_vote: canChangeVote })) },
      { changeMode: true }
    );

    expect(fixture.componentInstance.form.enabled).toBe(true);
    expect(submitButton()?.disabled).toBe(false);
    expect(el('vote-cast-submit-button')?.textContent).toContain('Update Vote');
    expect(el('vote-cast-ballot-final')).toBeNull();
  });

  it('keeps Me-lens change review read-only in Admin Mode', async () => {
    const updateMyResponse = vi.fn();
    await open({ ...CHANGE_VOTE, pseudo_anonymity: false }, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
    impersonating.set(true);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.form.disabled).toBe(true);
    expect(el('vote-cast-submit-button')).toBeNull();
    expect(el('vote-cast-ballot-final')).toBeNull();
    expect(el('vote-cast-review-notice')?.textContent?.trim()).toBe('Your vote has been recorded.');
    expect(el('vote-cast-impersonation-notice')).not.toBeNull();
    fixture.componentInstance['onSubmit']();
    expect(updateMyResponse).not.toHaveBeenCalled();
  });

  it('changes a ballot to an abstention without answers', async () => {
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;

    component.abstainControl.setValue(true);
    component['onSubmit']();

    expect(updateMyResponse).toHaveBeenCalledWith(VOTE.uid, {
      abstain: true,
      user_vote_content: undefined,
      comment_responses: [{ prompt_id: 'p1', comment_text: 'Needs a second reading' }],
    });
  });

  it.each([
    'comment only',
    'reorder',
    'add',
    'remove',
    'abstain round trip',
    'recorded abstention',
    'recorded single-choice abstention',
    'full ranking',
  ] as const)('preserves recorded rankings until an explicit edit: %s', async (scenario) => {
    const ranked: Vote = {
      ...CHANGE_VOTE,
      poll_type: PollType.INSTANT_RUNOFF_VOTE,
      poll_questions: [
        {
          question_id: 'q1',
          prompt: 'Rank the candidates',
          type: 'multiple_choice',
          choices: [
            { choice_id: 'r1', choice_text: 'Avery' },
            { choice_id: 'r2', choice_text: 'Blake' },
            { choice_id: 'r3', choice_text: 'Casey' },
          ],
        },
      ],
    } as Vote;
    const rankedBallot: MyVoteBallot = {
      ...BALLOT,
      poll_answers: [
        {
          question_id: 'q1',
          prompt: 'Rank the candidates',
          type: 'multiple_choice',
          user_choice: [],
          ranked_user_choice: [
            { choice_id: 'r3', choice_text: 'Casey', choice_rank: 1 },
            { choice_id: 'r1', choice_text: 'Avery', choice_rank: 2 },
          ],
        },
      ],
    };

    if (scenario === 'recorded single-choice abstention') ranked.poll_questions![0].type = 'single_choice';
    if (scenario === 'full ranking') rankedBallot.poll_answers[0].ranked_user_choice.push({ choice_id: 'r2', choice_text: 'Blake', choice_rank: 3 });
    if (scenario === 'recorded abstention' || scenario === 'recorded single-choice abstention') {
      rankedBallot.abstained = true;
      rankedBallot.poll_answers = [];
    }
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await open(ranked, { getMyVoteBallot: vi.fn().mockReturnValue(of(rankedBallot)), updateMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;
    let expected = ['r3', 'r1'];
    if (scenario === 'full ranking') expected = ['r3', 'r1', 'r2'];
    if (scenario === 'recorded abstention' || scenario === 'recorded single-choice abstention') expected = [];

    expect(component.form.get('q1')?.value).toEqual(expected);
    if (scenario !== 'full ranking') expect(el('vote-cast-rank-r2')).toBeNull();
    if (scenario === 'reorder') {
      el('vote-cast-rank-up-r1')!.click();
      expected = ['r1', 'r3'];
    } else if (scenario === 'add') {
      el('vote-cast-rank-add-r2')!.querySelector('button')!.click();
      expected = ['r3', 'r1', 'r2'];
    } else if (scenario === 'remove') {
      el('vote-cast-rank-remove-r3')!.click();
      expected = ['r1'];
    } else if (scenario === 'abstain round trip') {
      component.abstainControl.setValue(true);
      component['toggleRankedChoice']('q1', 'r2');
      expect(component.form.get('q1')?.value).toEqual(expected);
      component.abstainControl.setValue(false);
    } else if (scenario === 'recorded abstention') {
      component.abstainControl.setValue(false);
      await fixture.whenStable();
      expect(component['submitDisabled']()).toBe(true);
      el('vote-cast-rank-add-r2')!.querySelector('button')!.click();
      expected = ['r2'];
    } else if (scenario === 'recorded single-choice abstention') {
      expect(el('vote-cast-rank-all-q1')!.querySelector('button')!.disabled).toBe(true);
      component.abstainControl.setValue(false);
      await fixture.whenStable();
      expect(component['submitDisabled']()).toBe(true);
      el('vote-cast-rank-all-q1')!.querySelector('button')!.click();
      expected = ['r1', 'r2', 'r3'];
    }
    (component.commentForm.get('p1') as unknown as FormControl<string>).setValue('Comment correction');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.form.get('q1')?.value).toEqual(expected);
    expect(submitButton()?.disabled).toBe(false);
    submitButton()!.click();

    expect(updateMyResponse).toHaveBeenCalledExactlyOnceWith(VOTE.uid, {
      abstain: false,
      user_vote_content: [{ question_id: 'q1', ranked_choices: expected.map((choiceId, index) => ({ choice_id: choiceId, choice_rank: index + 1 })) }],
      comment_responses: [{ prompt_id: 'p1', comment_text: 'Comment correction' }],
    });
  });

  it.each(['single_choice', 'multiple_choice'] as const)('does not populate a recorded ranked %s abstention on a comment-only save', async (type) => {
    const ranked = {
      ...CHANGE_VOTE,
      poll_type: PollType.INSTANT_RUNOFF_VOTE,
      poll_questions: [
        {
          question_id: 'q1',
          prompt: 'Rank options',
          type,
          choices: [{ choice_id: 'r1', choice_text: 'Option A' }],
        },
      ],
    } as Vote;
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    await open(
      ranked,
      { getMyVoteBallot: vi.fn().mockReturnValue(of({ ...BALLOT, abstained: true, poll_answers: [] })), updateMyResponse },
      { changeMode: true }
    );
    const component = fixture.componentInstance;
    (component.commentForm.get('p1') as unknown as FormControl<string>).setValue('Comment correction');
    component['onSubmit']();
    expect(component.form.get('q1')?.value).toEqual([]);
    expect(updateMyResponse).toHaveBeenCalledExactlyOnceWith(VOTE.uid, {
      abstain: true,
      user_vote_content: undefined,
      comment_responses: [{ prompt_id: 'p1', comment_text: 'Comment correction' }],
    });
  });
  it('disables an emptied recorded ranking until the voter explicitly adds a choice', async () => {
    const ranked = {
      ...CHANGE_VOTE,
      poll_type: PollType.INSTANT_RUNOFF_VOTE,
      poll_questions: [
        {
          question_id: 'q1',
          prompt: 'Rank options',
          type: 'multiple_choice',
          choices: [{ choice_id: 'r1', choice_text: 'Option A' }],
        },
      ],
    } as Vote;
    const rankedBallot = {
      ...BALLOT,
      poll_answers: [
        {
          question_id: 'q1',
          prompt: 'Rank options',
          type: 'multiple_choice',
          user_choice: [],
          ranked_user_choice: [{ choice_id: 'r1', choice_text: 'Option A', choice_rank: 1 }],
        },
      ],
    } as MyVoteBallot;
    await open(ranked, { getMyVoteBallot: vi.fn().mockReturnValue(of(rankedBallot)) }, { changeMode: true });
    el('vote-cast-rank-remove-r1')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(submitButton()?.disabled).toBe(true);
    expect(el('vote-cast-rank-r1')).toBeNull();
    el('vote-cast-rank-add-r1')!.querySelector('button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(submitButton()?.disabled).toBe(false);
    expect(fixture.componentInstance.form.get('q1')?.value).toEqual(['r1']);
  });

  it('never drags a recorded ranked card from its remove button', async () => {
    const ranked = {
      ...CHANGE_VOTE,
      poll_type: PollType.INSTANT_RUNOFF_VOTE,
      poll_questions: [
        {
          question_id: 'q1',
          prompt: 'Rank options',
          type: 'multiple_choice',
          choices: [{ choice_id: 'r1', choice_text: 'Option A' }],
        },
      ],
    } as Vote;
    const rankedBallot = {
      ...BALLOT,
      poll_answers: [
        {
          question_id: 'q1',
          prompt: 'Rank options',
          type: 'multiple_choice',
          user_choice: [],
          ranked_user_choice: [{ choice_id: 'r1', choice_text: 'Option A', choice_rank: 1 }],
        },
      ],
    } as MyVoteBallot;
    await open(ranked, { getMyVoteBallot: vi.fn().mockReturnValue(of(rankedBallot)) }, { changeMode: true });

    const cardPress = vi.fn();
    const card = el('vote-cast-rank-r1') as HTMLElement;
    card.addEventListener('mousedown', cardPress);
    card.addEventListener('touchstart', cardPress);
    const removeButton = el('vote-cast-rank-remove-r1') as HTMLElement;
    removeButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    removeButton.dispatchEvent(new Event('touchstart', { bubbles: true }));
    expect(cardPress).not.toHaveBeenCalled();
  });

  it('blocks updates until the submitted ballot loads, and shows the load error', async () => {
    await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(throwError(() => new Error('synthetic failure'))) }, { changeMode: true });

    expect(el('vote-cast-ballot-error')).not.toBeNull();
    expect(el('vote-cast-question-q1')).toBeNull();
    expect(fixture.componentInstance['submitDisabled']()).toBe(true);
  });

  it('keeps review locked after a finality conflict, even if a reopened ballot still claims changes are allowed', async () => {
    const updateMyResponse = vi
      .fn()
      .mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'this poll does not allow changing a submitted vote' } })));
    await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;
    const success = vi.fn();
    component.voteSubmitted.subscribe(success);

    component['onSubmit']();

    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: "This vote doesn't allow changes" }));
    expect(component.visible()).toBe(false);
    expect(success).not.toHaveBeenCalled();

    await fixture.whenStable();
    component.visible.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el('vote-cast-ballot-final')).not.toBeNull();
    expect(el('vote-cast-submit-button')).toBeNull();
    component['onSubmit']();
    expect(updateMyResponse).toHaveBeenCalledOnce();
  });

  it.each([{ status: 500 }, { status: 400, error: { error: 'invalid ballot answer' } }, { status: 400, error: { error: 'a removed choice is invalid' } }])(
    'keeps the drawer open with an error toast for another update failure: %j',
    async (init) => {
      const updateMyResponse = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse(init)));
      await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
      const success = vi.fn();
      fixture.componentInstance.voteSubmitted.subscribe(success);

      fixture.componentInstance['onSubmit']();

      expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to update vote' }));
      expect(fixture.componentInstance.visible()).toBe(true);
      expect(success).not.toHaveBeenCalled();
      expect(fixture.componentInstance['submitDisabled']()).toBe(false);
      fixture.componentInstance['onSubmit']();
      expect(updateMyResponse).toHaveBeenCalledTimes(2);
    }
  );

  it.each([
    ['the vote has ended', { status: 400, error: { error: 'poll has ended' } }, 'warn', 'This vote has ended', VOTE_BALLOT_ENDED_STATE],
    [
      'the voter was removed',
      { status: 404, error: { error: 'not found', code: VOTE_VOTER_REMOVED_ERROR_CODE } },
      'warn',
      "You're no longer a voter",
      VOTE_BALLOT_REMOVED_STATE,
    ],
    ...[
      'vote cannot be updated for a removed voter',
      'vote cannot be changed for a removed or missing voter',
      'user is no longer in the committee for this poll',
    ].map((message) => [message, { status: 400, error: { error: message } }, 'warn', "You're no longer a voter", VOTE_BALLOT_REMOVED_STATE] as const),
  ] as const)('closes, refreshes the host and locks review when an update is rejected because %s (#5964)', async (_label, init, severity, summary, detail) => {
    const updateMyResponse = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse(init)));
    await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;
    const success = vi.fn();
    const unavailable = vi.fn();
    component.voteSubmitted.subscribe(success);
    component.ballotUnavailable.subscribe(unavailable);

    component['onSubmit']();

    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(expect.objectContaining({ severity, summary, detail }));
    expect(component.visible()).toBe(false);
    expect(unavailable).toHaveBeenCalledExactlyOnceWith(VOTE.uid);
    expect(success).not.toHaveBeenCalled();

    await fixture.whenStable();
    component.visible.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el('vote-cast-submit-button')).toBeNull();
    component['onSubmit']();
    expect(updateMyResponse).toHaveBeenCalledOnce();
  });

  it('closes and refreshes the host without locking review when the submitted ballot is not found (#5964)', async () => {
    const updateMyResponse = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404, error: { error: 'not found', code: 'NOT_FOUND' } })))
      .mockReturnValue(of(undefined));
    await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;
    const unavailable = vi.fn();
    component.ballotUnavailable.subscribe(unavailable);

    component['onSubmit']();

    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', summary: 'Unable to update vote', detail: VOTE_BALLOT_NOT_FOUND })
    );
    expect(component.visible()).toBe(false);
    expect(unavailable).toHaveBeenCalledExactlyOnceWith(VOTE.uid);

    await fixture.whenStable();
    component.visible.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el('vote-cast-submit-button')).not.toBeNull();
    component['onSubmit']();
    expect(updateMyResponse).toHaveBeenCalledTimes(2);
  });

  it('keeps the drawer open and editable with a rate-limit toast when an update is throttled (#5964)', async () => {
    const updateMyResponse = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    await open(CHANGE_VOTE, { getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)), updateMyResponse }, { changeMode: true });
    const component = fixture.componentInstance;
    const success = vi.fn();
    const unavailable = vi.fn();
    component.voteSubmitted.subscribe(success);
    component.ballotUnavailable.subscribe(unavailable);

    component['onSubmit']();

    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'warn', summary: 'Too many requests', detail: VOTE_RATE_LIMITED_MESSAGE })
    );
    expect(component.visible()).toBe(true);
    expect(unavailable).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    expect(component['submitDisabled']()).toBe(false);
  });

  it('shows a rate-limit toast and keeps the drawer open when a first ballot is throttled (#5964)', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 429 })));
    await open(CHANGE_VOTE, { submitMyResponse });
    (fixture.componentInstance.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    await fixture.whenStable();
    fixture.detectChanges();

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();

    expect(submitMyResponse).toHaveBeenCalledOnce();
    expect(TestBed.inject(MessageService).add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'warn', summary: 'Too many requests', detail: VOTE_RATE_LIMITED_MESSAGE })
    );
    expect(fixture.componentInstance.visible()).toBe(true);
  });

  it('shows the pre-submit final notice on a first ballot of a locked vote', async () => {
    await open({ ...CHANGE_VOTE, allow_vote_change: false } as Vote, {});

    expect(el('vote-cast-final-notice')?.textContent).toContain("Once you submit, your vote can't be changed.");
  });

  it.each([
    ['an allowed vote', true],
    ['a legacy vote without the setting', undefined],
  ])('shows no final notice on %s', async (_label, allowVoteChange) => {
    await open({ ...CHANGE_VOTE, allow_vote_change: allowVoteChange } as Vote, {});

    expect(el('vote-cast-final-notice')).toBeNull();
  });

  it('shows no final notice while reviewing a submitted ballot', async () => {
    await open(
      { ...CHANGE_VOTE, allow_vote_change: false } as Vote,
      { getMyVoteBallot: vi.fn().mockReturnValue(of({ ...BALLOT, can_change_vote: false })) },
      { changeMode: true }
    );

    expect(el('vote-cast-final-notice')).toBeNull();
    expect(el('vote-cast-ballot-final')?.textContent).toContain("Your vote is final and can't be changed.");
    expect(fixture.componentInstance.form.disabled).toBe(true);
  });
});

/**
 * #4148: mobile voting. jsdom has no layout engine, so these pin the class contract the responsive
 * layout relies on (full-height sheet below sm, pinned footer, 44px targets) plus the behaviour that
 * must be identical between the touch (arrow buttons) and pointer (drag) reorder paths.
 */
describe('VoteCastDrawerComponent — mobile layout (#4148)', () => {
  const RANKED: Vote = {
    ...VOTE,
    poll_type: PollType.INSTANT_RUNOFF_VOTE,
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Rank the candidates',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Alpha' },
          { choice_id: 'c2', choice_text: 'Bravo' },
          { choice_id: 'c3', choice_text: 'Charlie' },
        ],
      },
    ],
  } as Vote;

  it('renders Submit in the pinned footer, outside the scrolling ballot content', async () => {
    await setup(vi.fn().mockReturnValue(of(VOTE)));

    await openWithoutListVote();

    const footer = el('vote-cast-footer');
    expect(footer).toBeTruthy();
    expect(footer?.contains(el('vote-cast-submit-button'))).toBe(true);
    expect(el('vote-cast-drawer-content')?.contains(el('vote-cast-submit-button'))).toBe(false);
    expect(footer?.className).toContain('pb-[env(safe-area-inset-bottom)]');
    // Focus order follows the DOM, so Submit must come first there; sm+ reverses the row to keep Cancel on the left.
    expect(footer?.className).toContain('flex-col');
    expect(footer?.className).not.toContain('flex-col-reverse');
    expect(footer?.className).toContain('sm:flex-row-reverse');
    expect(el('vote-cast-submit-button')!.compareDocumentPosition(el('vote-cast-cancel-button')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // [fluid] makes PrimeNG add p-button-fluid so the button, not just the host, fills the phone footer.
    for (const id of ['vote-cast-submit-button', 'vote-cast-cancel-button']) {
      expect(el(id)?.querySelector('button')?.className).toContain('p-button-fluid');
    }
  });

  it('uses a full-height sheet class below sm while keeping the existing width chain', async () => {
    await setup(vi.fn().mockReturnValue(of(VOTE)));

    await openWithoutListVote();

    const root = document.querySelector('.vote-cast-drawer') as HTMLElement;
    expect(root.className).toContain('max-sm:h-dvh');
    expect(root.className).toContain('w-full');
    expect(root.className).toContain('xl:w-[45%]');
    expect(root.className).toContain('sm:w-[90%]');
  });

  it('hides the footer while the ballot is loading', async () => {
    await setup(vi.fn().mockReturnValue(new Subject<Vote>().asObservable()));

    await openWithoutListVote();

    expect(fixture.componentInstance['drawerPt']()).toEqual({ footer: { class: 'hidden' } });
  });

  it('gives choice rows and the close button 44px touch targets', async () => {
    await setup(vi.fn().mockReturnValue(of({ ...VOTE, allow_abstain: true })));

    await openWithoutListVote();

    expect(el('vote-cast-drawer-close')?.className).toContain('min-h-[44px]');
    expect(el('vote-cast-drawer-close')?.className).toContain('min-w-[44px]');
    expect(el('vote-cast-choice-c1')?.querySelector('[class*="min-h-[44px]"]')).toBeTruthy();
    expect(el('vote-cast-abstain-toggle')?.className).toContain('min-h-[44px]');
  });

  it('gives ranked up/down buttons 44px touch targets and keeps choice text wrapping', async () => {
    await setup(vi.fn().mockReturnValue(of(RANKED)));

    await openWithoutListVote();

    for (const id of ['vote-cast-rank-up-c2', 'vote-cast-rank-down-c2']) {
      expect(el(id)?.className).toContain('min-h-[44px]');
      expect(el(id)?.className).toContain('min-w-[44px]');
    }
    expect(el('vote-cast-rank-c1')?.querySelector('span.break-words')).toBeTruthy();
  });

  it('routes disabled edge-arrow presses through an enabled drag guard', async () => {
    await setup(vi.fn().mockReturnValue(of(RANKED)));
    await openWithoutListVote();

    for (const [choiceId, direction] of [
      ['c1', 'up'],
      ['c3', 'down'],
    ]) {
      const card = el(`vote-cast-rank-${choiceId}`) as HTMLElement;
      const button = el(`vote-cast-rank-${direction}-${choiceId}`) as HTMLButtonElement;
      const controls = el(`vote-cast-rank-controls-${choiceId}`) as HTMLElement;
      expect(button.disabled).toBe(true);
      expect(button.classList.contains('disabled:pointer-events-none')).toBe(true);
      expect(button.parentElement).toBe(controls);

      const cardPress = vi.fn();
      card.addEventListener('mousedown', cardPress);
      card.addEventListener('touchstart', cardPress);
      // jsdom cannot hit-test: pin the disabled-control CSS and simulate the guarded targets.
      for (const target of [controls, button, button.querySelector('i')!]) {
        target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        target.dispatchEvent(new Event('touchstart', { bubbles: true }));
      }
      button.click();
      expect(cardPress).not.toHaveBeenCalled();

      card.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(cardPress).toHaveBeenCalledOnce();
    }
  });

  it('enables whole-card ranked drag, guards arrow presses and locks on abstain', async () => {
    await setup(vi.fn().mockReturnValue(of({ ...RANKED, allow_abstain: true })));

    await openWithoutListVote();

    const card = el('vote-cast-rank-c2') as HTMLElement;
    expect(card.querySelector('.cdk-drag-handle')).toBeNull();
    expect(card.classList.contains('cursor-grab')).toBe(true);
    expect(card.classList.contains('active:cursor-grabbing')).toBe(true);
    expect(card.classList.contains('select-none')).toBe(true);
    expect(card.classList.contains('cursor-move')).toBe(false);
    expect(getDebugNode(card)!.injector.get(CdkDrag).dragStartDelay).toEqual(VOTE_RANKED_CHOICE_DRAG_START_DELAY);

    const cardPress = vi.fn();
    card.addEventListener('mousedown', cardPress);
    card.addEventListener('touchstart', cardPress);
    for (const dir of ['up', 'down']) {
      const button = el(`vote-cast-rank-${dir}-c2`) as HTMLElement;
      for (const target of [button, button.querySelector('i')!]) {
        target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        target.dispatchEvent(new Event('touchstart', { bubbles: true }));
      }
    }
    expect(cardPress).not.toHaveBeenCalled();

    (document.getElementById('vote-cast-abstain') as HTMLInputElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(card.classList.contains('cdk-drag-disabled')).toBe(true);
    expect(card.classList.contains('cursor-grab')).toBe(false);
    expect(card.classList.contains('active:cursor-grabbing')).toBe(false);
    expect(card.classList.contains('select-none')).toBe(false);
    expect((el('vote-cast-rank-up-c2') as HTMLButtonElement).disabled).toBe(true);
    expect((el('vote-cast-rank-down-c2') as HTMLButtonElement).disabled).toBe(true);
  });

  it('submits the same ranked_choices payload whether reordered by arrow buttons or by drag', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    await setup(vi.fn().mockReturnValue(of(RANKED)), { submitMyResponse });
    await openWithoutListVote();
    const cmp = fixture.componentInstance;

    // Touch path: move Charlie up twice via the per-row arrow button.
    (el('vote-cast-rank-up-c3') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el('vote-cast-rank-up-c3') as HTMLButtonElement).click();
    fixture.detectChanges();
    cmp['onSubmit']();
    await fixture.whenStable();
    const [, arrowPayload] = submitMyResponse.mock.calls[0] as [string, { userVoteContent: unknown[] }];

    // Pointer path: the equivalent drop (index 2 -> 0) on a fresh drawer.
    submitMyResponse.mockClear();
    await setup(vi.fn().mockReturnValue(of(RANKED)), { submitMyResponse });
    await openWithoutListVote();
    fixture.componentInstance['onRankedDrop']('q1', { previousIndex: 2, currentIndex: 0 } as never);
    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    const [, dragPayload] = submitMyResponse.mock.calls[0] as [string, { userVoteContent: unknown[] }];

    expect(arrowPayload.userVoteContent).toEqual([
      {
        question_id: 'q1',
        ranked_choices: [
          { choice_id: 'c3', choice_rank: 1 },
          { choice_id: 'c1', choice_rank: 2 },
          { choice_id: 'c2', choice_rank: 3 },
        ],
      },
    ]);
    expect(dragPayload.userVoteContent).toEqual(arrowPayload.userVoteContent);
  });

  it('caps a long description on phones so the ballot starts in view, in a focusable scroll region', async () => {
    await setup(vi.fn().mockReturnValue(of({ ...VOTE, description: '<p>Long background text.</p>' })));

    await openWithoutListVote();

    const description = el('vote-cast-drawer-description') as HTMLElement;
    expect(description.className).toContain('max-sm:max-h-[40dvh]');
    expect(description.className).toContain('max-sm:overflow-y-auto');
    expect(description.getAttribute('tabindex')).toBe('0');
    expect(description.getAttribute('role')).toBe('region');
  });
});

describe('VoteCastDrawerComponent — last-voter confirmation (#4726)', () => {
  async function openAndAnswer(overrides: Record<string, unknown>, inputs: { changeMode?: boolean; vote?: Vote } = {}): Promise<ConfirmationService> {
    await setup(vi.fn().mockReturnValue(of(inputs.vote ?? VOTE)), overrides);
    if (inputs.changeMode) fixture.componentRef.setInput('changeMode', true);
    await openWithoutListVote();
    await fixture.whenStable();
    fixture.detectChanges();
    (fixture.componentInstance.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    await fixture.whenStable();
    fixture.detectChanges();
    // The drawer's own scoped instance, not a host's.
    return fixture.debugElement.injector.get(ConfirmationService);
  }

  function lastConfirmation(confirm: ReturnType<typeof vi.spyOn>): Confirmation {
    return confirm.mock.calls.at(-1)?.[0] as Confirmation;
  }

  it('asks before submitting when this ballot would end the vote, and submits nothing until accepted', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const getMyWouldEndVote = vi.fn().mockReturnValue(of(true));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote });
    const confirm = vi.spyOn(confirmationService, 'confirm');

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();

    expect(getMyWouldEndVote).toHaveBeenCalledWith(VOTE.uid);
    expect(confirm).toHaveBeenCalledOnce();
    expect(lastConfirmation(confirm)).toMatchObject(VOTE_LAST_VOTER_CONFIRMATION);
    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance['submitting']()).toBe(true);
  });

  it('renders the dialog copy from the shared constant', async () => {
    await openAndAnswer({ getMyWouldEndVote: vi.fn().mockReturnValue(of(true)), submitMyResponse: vi.fn() });

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.header);
    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.acceptLabel);
    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.rejectLabel);
  });

  it('submits the ballot once the voter accepts', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    lastConfirmation(confirm).accept?.();
    await fixture.whenStable();

    expect(submitMyResponse).toHaveBeenCalledOnce();
    expect(submitMyResponse).toHaveBeenCalledWith(VOTE.uid, expect.objectContaining({ abstain: false }));
    expect(fixture.componentInstance['submitting']()).toBe(false);
  });

  it('goes back without submitting and releases the submit button when the voter rejects', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    lastConfirmation(confirm).reject?.();
    await fixture.whenStable();

    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance['submitting']()).toBe(false);
    expect(fixture.componentInstance.form.get('q1')?.value).toBe('c1');
  });

  it('Escape on the dialog goes back to the ballot without closing the drawer or clearing it', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    fixture.componentInstance.abstainControl.setValue(true);
    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.header);

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance.visible()).toBe(true);
    expect(fixture.componentInstance['submitting']()).toBe(false);
    expect(fixture.componentInstance.abstainControl.value).toBe(true);
    expect(document.body.textContent).not.toContain(VOTE_LAST_VOTER_CONFIRMATION.header);
  });

  it('lets Escape close the drawer again once the voter has gone back', async () => {
    const confirmationService = await openAndAnswer({ submitMyResponse: vi.fn(), getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');
    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    lastConfirmation(confirm).reject?.();
    await fixture.whenStable();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
    await fixture.whenStable();

    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('closes the confirmation on host dismissal and rejects stale acceptance before and after reopening', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');
    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    const staleConfirmation = lastConfirmation(confirm);
    fixture.componentRef.setInput('visible', false);
    // Reject even before the visibility subscription runs.
    staleConfirmation.accept?.();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.body.textContent).not.toContain(VOTE_LAST_VOTER_CONFIRMATION.header);
    expect(submitMyResponse).not.toHaveBeenCalled();

    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    fixture.detectChanges();
    staleConfirmation.accept?.();
    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain(VOTE_LAST_VOTER_CONFIRMATION.header);

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
    await fixture.whenStable();
    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('invalidates the confirmation when the selected vote changes, even before the selection subscription runs', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');
    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    const staleConfirmation = lastConfirmation(confirm);

    fixture.componentRef.setInput('voteId', 'vote-2');
    staleConfirmation.accept?.();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance['submitting']()).toBe(false);
    expect(document.body.textContent).not.toContain(VOTE_LAST_VOTER_CONFIRMATION.header);
  });

  it('cancels the advisory read when the selected vote changes', async () => {
    const pending = new Subject<boolean>();
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(pending) });
    const confirm = vi.spyOn(confirmationService, 'confirm');
    fixture.componentInstance['onSubmit']();
    fixture.componentRef.setInput('voteId', 'vote-2');
    await fixture.whenStable();
    pending.next(true);
    pending.complete();

    expect(confirm).not.toHaveBeenCalled();
    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance['submitting']()).toBe(false);
  });

  it('does not let a rejected confirmation accept or reset a later confirmation', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');
    fixture.componentInstance['onSubmit']();
    const staleConfirmation = lastConfirmation(confirm);
    staleConfirmation.reject?.();
    fixture.componentInstance['onSubmit']();

    staleConfirmation.reject?.();
    staleConfirmation.accept?.();
    expect(fixture.componentInstance['submitting']()).toBe(true);
    expect(submitMyResponse).not.toHaveBeenCalled();
    lastConfirmation(confirm).accept?.();
    expect(submitMyResponse).toHaveBeenCalledOnce();
  });

  it('closes and invalidates the confirmation when destroyed', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');
    const close = vi.spyOn(confirmationService, 'close');
    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
    const staleConfirmation = lastConfirmation(confirm);

    fixture.destroy();
    staleConfirmation.accept?.();

    expect(close).toHaveBeenCalled();
    expect(submitMyResponse).not.toHaveBeenCalled();
  });

  it('submits straight away without the dialog when this ballot would not end the vote', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer({ submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(false)) });
    const confirm = vi.spyOn(confirmationService, 'confirm');

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();

    expect(confirm).not.toHaveBeenCalled();
    expect(submitMyResponse).toHaveBeenCalledOnce();
  });

  it('never checks when changing a submitted ballot', async () => {
    const getMyWouldEndVote = vi.fn().mockReturnValue(of(true));
    const updateMyResponse = vi.fn().mockReturnValue(of(undefined));
    const BALLOT: MyVoteBallot = {
      vote_response_uid: 'vr-1',
      vote_uid: VOTE.uid,
      abstained: false,
      poll_answers: [
        { question_id: 'q1', prompt: '', type: 'single_choice', user_choice: [{ choice_id: 'c2', choice_text: 'Reject' }], ranked_user_choice: [] },
      ],
      comment_responses: [],
      can_change_vote: true,
    };
    const confirmationService = await openAndAnswer(
      { getMyWouldEndVote, updateMyResponse, getMyVoteBallot: vi.fn().mockReturnValue(of(BALLOT)) },
      { changeMode: true }
    );
    const confirm = vi.spyOn(confirmationService, 'confirm');

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();

    expect(getMyWouldEndVote).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(updateMyResponse).toHaveBeenCalledOnce();
  });

  it('still asks on a vote that makes submitted ballots final (AC-4)', async () => {
    const submitMyResponse = vi.fn().mockReturnValue(of(undefined));
    const confirmationService = await openAndAnswer(
      { submitMyResponse, getMyWouldEndVote: vi.fn().mockReturnValue(of(true)) },
      { vote: { ...VOTE, allow_vote_change: false } as Vote }
    );
    const confirm = vi.spyOn(confirmationService, 'confirm');

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();

    expect(confirm).toHaveBeenCalledOnce();
    expect(submitMyResponse).not.toHaveBeenCalled();
  });
});
