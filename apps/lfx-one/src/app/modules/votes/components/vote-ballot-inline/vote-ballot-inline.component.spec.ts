// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { UserService } from '@services/user.service';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { VOTE_COMMENT_RESPONSE_MAX_LENGTH, VOTE_LAST_VOTER_CONFIRMATION, VOTE_RATE_LIMITED_MESSAGE } from '@lfx-one/shared/constants';
import { PollStatus, PollType } from '@lfx-one/shared/enums';
import { Vote } from '@lfx-one/shared/interfaces';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteBallotInlineComponent } from './vote-ballot-inline.component';

/**
 * Covers the comment-prompt surface added by LFXV2-2562: prompt rendering, the code-point length
 * cap (the emoji/UTF-16 regression — a non-BMP character must count once in both the validator and
 * the counter), and that comments still submit while abstaining. VoteService and MessageService
 * are mocked; the form wiring under test is the component's real FormGroups.
 */
describe('VoteBallotInlineComponent — comment prompts (LFXV2-2562)', () => {
  let fixture: ComponentFixture<VoteBallotInlineComponent>;
  let component: VoteBallotInlineComponent;
  let submitMyResponse: ReturnType<typeof vi.fn>;
  const impersonating = signal(false);

  const VOTE: Vote = {
    uid: 'vote-1',
    name: 'Test vote',
    status: PollStatus.ACTIVE,
    project_uid: 'project-1',
    end_time: '2099-01-01T00:00:00Z',
    allow_abstain: true,
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Approve the budget?',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Yes' },
          { choice_id: 'c2', choice_text: 'No' },
        ],
      },
    ],
    poll_comment_prompts: [{ prompt_id: 'p1', prompt: 'Any comments?' }],
  } as Vote;

  beforeEach(async () => {
    submitMyResponse = vi.fn(() => of(undefined));
    impersonating.set(false);

    await TestBed.configureTestingModule({
      imports: [VoteBallotInlineComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { submitMyResponse, getMyWouldEndVote: vi.fn(() => of(false)) } },
        { provide: UserService, useValue: { impersonating } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(VoteBallotInlineComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('vote', VOTE);
    await fixture.whenStable();
  });

  function commentControl(): FormControl<string> {
    const control = component.commentForm.get('p1') as FormControl<string> | null;
    if (!control) throw new Error('comment control for prompt p1 was not created');
    return control;
  }

  /** Clicks the rendered submit button (onSubmit is protected; the DOM is the honest entry point). */
  function clickSubmit(): void {
    const submit = fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-submit"] button') as HTMLButtonElement | null;
    if (!submit) throw new Error('submit button not rendered');
    submit.click();
  }

  it('creates a comment control per prompt and renders the prompt label', () => {
    expect(commentControl().value).toBe('');
    expect(fixture.nativeElement.querySelector('[data-test="dashboard-pending-actions-vote-comment-textarea-p1"]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Any comments?');
  });

  it('enforces the response cap by code points, not UTF-16 units', () => {
    const control = commentControl();

    // 4,999 ASCII + 2 emoji = 5,001 code points (5,003 UTF-16 units) — over the 5,000 cap
    control.setValue('a'.repeat(VOTE_COMMENT_RESPONSE_MAX_LENGTH - 1) + '😀😀');
    expect(control.invalid).toBe(true);

    // Exactly 5,000 code points including non-BMP chars — valid (a UTF-16-unit count would reject it)
    control.setValue('a'.repeat(VOTE_COMMENT_RESPONSE_MAX_LENGTH - 2) + '😀😀');
    expect(control.valid).toBe(true);
  });

  it('counts emoji once in the character counter', () => {
    commentControl().setValue('😀😀');
    fixture.detectChanges();

    const counter = fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-comment-counter-p1"]');
    expect(counter.textContent.trim()).toBe(`2/${VOTE_COMMENT_RESPONSE_MAX_LENGTH}`);
  });

  it('blocks submit while a comment is over the cap', () => {
    commentControl().setValue('a'.repeat(VOTE_COMMENT_RESPONSE_MAX_LENGTH + 1));
    fixture.detectChanges();

    const submit = fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-submit"] button') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });

  it('submits trimmed comments even when abstaining', async () => {
    component.abstainControl.setValue(true);
    commentControl().setValue('  looks good to me  ');
    await fixture.whenStable();

    clickSubmit();

    expect(submitMyResponse).toHaveBeenCalledWith('vote-1', {
      abstain: true,
      userVoteContent: undefined,
      commentResponses: [{ prompt_id: 'p1', comment_text: 'looks good to me' }],
    });
  });

  it('explains read-only Admin Mode and refuses direct submission without side effects', async () => {
    impersonating.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-readonly"]')?.textContent).toContain('Ballots are read-only');
    expect(fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-submit"]')).toBeNull();
    component.abstainControl.setValue(true);
    component['onSubmit']();
    expect(submitMyResponse).not.toHaveBeenCalled();
  });

  it('omits empty comments from the submission', async () => {
    component.abstainControl.setValue(true);
    commentControl().setValue('   ');
    await fixture.whenStable();

    clickSubmit();

    expect(submitMyResponse).toHaveBeenCalledWith('vote-1', {
      abstain: true,
      userVoteContent: undefined,
      commentResponses: undefined,
    });
  });
});

/**
 * #4148: the inline ballot follows the cast drawer's phone rules — stacked choices, 44px rows,
 * full-width footer actions with Submit ahead of Cancel. The BreakpointObserver is mocked since
 * jsdom has no matchMedia.
 */
describe('VoteBallotInlineComponent — mobile layout (#4148)', () => {
  let fixture: ComponentFixture<VoteBallotInlineComponent>;

  const VOTE: Vote = {
    uid: 'vote-1',
    name: 'Test vote',
    status: PollStatus.ACTIVE,
    project_uid: 'project-1',
    end_time: '2099-01-01T00:00:00Z',
    allow_abstain: true,
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Approve the budget?',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Yes' },
          { choice_id: 'c2', choice_text: 'No' },
        ],
      },
    ],
  } as Vote;

  async function render(matches: boolean, vote: Vote = VOTE): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [VoteBallotInlineComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches, breakpoints: {} }), isMatched: () => matches } },
        { provide: VoteService, useValue: { submitMyResponse: vi.fn(() => of(undefined)) } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VoteBallotInlineComponent);
    fixture.componentRef.setInput('vote', vote);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it('gives choice rows and footer buttons 44px targets on phones only', async () => {
    await render(true);
    expect(q('dashboard-pending-actions-vote-choice-c1')?.querySelector('[class*="min-h-[44px]"]')).toBeTruthy();
    expect(q('dashboard-pending-actions-vote-abstain-label')?.className).toContain('min-h-[44px]');
    expect(q('dashboard-pending-actions-vote-submit')?.querySelector('button')?.className).toContain('min-h-[44px]');
    expect(q('dashboard-pending-actions-vote-cancel')?.querySelector('button')?.className).toContain('min-h-[44px]');
    expect(q('dashboard-pending-actions-vote-submit')?.querySelector('button')?.className).toContain('p-button-fluid');
    expect(q('dashboard-pending-actions-vote-cancel')?.querySelector('button')?.className).toContain('p-button-fluid');

    await render(false);
    expect(q('dashboard-pending-actions-vote-choice-c1')?.querySelector('[class*="min-h-[44px]"]')).toBeNull();
    expect(q('dashboard-pending-actions-vote-submit')?.querySelector('button')?.className).not.toContain('min-h-[44px]');
    expect(q('dashboard-pending-actions-vote-submit')?.querySelector('button')?.className).not.toContain('p-button-fluid');
  });

  it('stacks choices vertically and puts Submit ahead of Cancel below sm', async () => {
    await render(true);
    const footer = q('dashboard-pending-actions-vote-footer') as HTMLElement;
    expect(footer.className).toContain('flex-col');
    expect(footer.className).toContain('sm:flex-row');
    // Submit precedes Cancel in the DOM (focus order matches the phone layout); no CSS order is used.
    const submit = q('dashboard-pending-actions-vote-submit')!;
    const cancel = q('dashboard-pending-actions-vote-cancel')!;
    expect(submit.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(submit.className).not.toContain('order-');
    expect(cancel.className).not.toContain('order-');
    expect(submit.parentElement?.className).toContain('sm:flex-row-reverse');
    const choices = q('dashboard-pending-actions-vote-choice-c1')?.parentElement as HTMLElement;
    expect(choices.className).toContain('flex-col');
    expect(choices.className).toContain('sm:flex-row');
  });

  it('renders multiple-choice checkbox rows as 44px labels on phones', async () => {
    await render(true, { ...VOTE, poll_questions: [{ ...VOTE.poll_questions![0], type: 'multiple_choice' }] } as Vote);
    expect(q('dashboard-pending-actions-vote-choice-c1')?.className).toContain('min-h-[44px]');
  });

  it('selects a choice when its label is clicked, not only the radio circle (phone rows)', async () => {
    await render(true);
    const labels = (): HTMLLabelElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid^="dashboard-pending-actions-vote-choice-"] label'));

    expect(labels()).toHaveLength(2);
    // The label is stretched over the 44px row (::after inset-0 on a relative row), so it is the tap target.
    expect(labels()[1].className).toContain('after:inset-0');
    expect(labels()[1].parentElement?.className).toContain('relative');

    labels()[1].click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.form.get('q1')?.value).toBe('c2');
    const radios = Array.from(fixture.nativeElement.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
    expect(radios.map((radio) => radio.checked)).toEqual([false, true]);

    labels()[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.form.get('q1')?.value).toBe('c1');
  });

  it('toggles a multiple-choice option when its label is clicked on phones', async () => {
    await render(true, { ...VOTE, poll_questions: [{ ...VOTE.poll_questions![0], type: 'multiple_choice' }] } as Vote);
    const label = fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-choice-c2"]') as HTMLLabelElement;

    label.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.form.get('q1')?.value).toEqual(['c2']);
  });
});

describe('VoteBallotInlineComponent — final notice (#4723)', () => {
  let fixture: ComponentFixture<VoteBallotInlineComponent>;

  const VOTE: Vote = {
    uid: 'vote-1',
    name: 'Test vote',
    status: PollStatus.ACTIVE,
    project_uid: 'project-1',
    end_time: '2099-01-01T00:00:00Z',
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Approve the budget?',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Yes' },
          { choice_id: 'c2', choice_text: 'No' },
        ],
      },
    ],
  } as Vote;

  async function notice(vote: Vote): Promise<HTMLElement | null> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [VoteBallotInlineComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }), isMatched: () => false } },
        { provide: VoteService, useValue: { submitMyResponse: vi.fn(() => of(undefined)) } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VoteBallotInlineComponent);
    fixture.componentRef.setInput('vote', vote);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-final-notice"]');
  }

  it('warns before the first submission that a locked vote cannot be changed', async () => {
    const el = await notice({ ...VOTE, allow_vote_change: false } as Vote);

    expect(el?.textContent?.trim()).toBe("Once you submit, your vote can't be changed.");
    expect(el?.getAttribute('role')).toBe('note');
  });

  it.each([
    ['an allowed vote', true],
    ['a legacy vote without the setting', undefined],
  ])('shows no notice on %s', async (_label, allowVoteChange) => {
    expect(await notice({ ...VOTE, allow_vote_change: allowVoteChange } as Vote)).toBeNull();
  });
});

describe('VoteBallotInlineComponent — Majority rules note (#6484)', () => {
  let fixture: ComponentFixture<VoteBallotInlineComponent>;

  const VOTE: Vote = {
    uid: 'vote-1',
    name: 'Test vote',
    status: PollStatus.ACTIVE,
    project_uid: 'project-1',
    end_time: '2099-01-01T00:00:00Z',
    poll_type: PollType.MAJORITY,
    quorum_percentage: 50,
    winning_threshold_percentage: 60,
    allow_abstain: true,
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Approve the budget?',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Yes' },
          { choice_id: 'c2', choice_text: 'No' },
        ],
      },
    ],
  } as Vote;

  async function note(vote: Vote, impersonating = false): Promise<HTMLElement | null> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [VoteBallotInlineComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }), isMatched: () => false } },
        { provide: VoteService, useValue: { submitMyResponse: vi.fn(() => of(undefined)) } },
        { provide: UserService, useValue: { impersonating: signal(impersonating) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VoteBallotInlineComponent);
    fixture.componentRef.setInput('vote', vote);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-majority-rules"]');
  }

  it('shows the compact rules note on a Majority ballot', async () => {
    const el = await note(VOTE);
    const lines = Array.from(el?.querySelectorAll('[data-testid="dashboard-pending-actions-vote-majority-rules-line"]') ?? []).map((line) =>
      line.textContent?.trim()
    );

    expect(el?.textContent).toContain('How this vote is decided');
    expect(lines).toEqual([
      'This vote counts only if 50% or more of eligible voters take part.',
      'The option with more votes than every other option wins if it receives 60% or more of the votes cast for an option. Tied leaders do not produce a winner.',
      'Abstaining counts toward turnout but not toward any option.',
    ]);
    expect(el?.classList).toContain('text-xs');
  });

  it.each([
    ['without a poll_type', undefined],
    ['on a generic vote', PollType.GENERIC],
  ])('shows no note %s', async (_label, pollType) => {
    expect(await note({ ...VOTE, poll_type: pollType } as Vote)).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-choice-c1"]')).toBeTruthy();
  });

  it('shows no note on the read-only impersonation view', async () => {
    expect(await note(VOTE, true)).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="dashboard-pending-actions-vote-readonly"]')).toBeTruthy();
  });
});

describe('VoteBallotInlineComponent — last-voter confirmation (#4726)', () => {
  let fixture: ComponentFixture<VoteBallotInlineComponent>;
  let submitMyResponse: ReturnType<typeof vi.fn>;
  let getMyWouldEndVote: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.spyOn>;

  const VOTE: Vote = {
    uid: 'vote-1',
    name: 'Test vote',
    status: PollStatus.ACTIVE,
    project_uid: 'project-1',
    end_time: '2099-01-01T00:00:00Z',
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Approve the budget?',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Yes' },
          { choice_id: 'c2', choice_text: 'No' },
        ],
      },
    ],
  } as Vote;

  // The dialog renders into document.body, not the fixture host: wipe it so one test's dialog never satisfies another's.
  afterEach(() => {
    fixture?.destroy();
    document.body.innerHTML = '';
  });

  async function render(wouldEndVote: boolean, vote: Vote = VOTE): Promise<void> {
    submitMyResponse = vi.fn(() => of(undefined));
    getMyWouldEndVote = vi.fn(() => of(wouldEndVote));
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [VoteBallotInlineComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }), isMatched: () => false } },
        { provide: VoteService, useValue: { submitMyResponse, getMyWouldEndVote } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VoteBallotInlineComponent);
    fixture.componentRef.setInput('vote', vote);
    await fixture.whenStable();
    fixture.detectChanges();
    // The component's own scoped instance, not Pending Actions'.
    confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    (fixture.componentInstance.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function submit(): void {
    fixture.componentInstance['onSubmit']();
  }

  function lastConfirmation(): Confirmation {
    return confirm.mock.calls.at(-1)?.[0] as Confirmation;
  }

  it('asks before submitting when this ballot would end the vote', async () => {
    await render(true);

    submit();
    await fixture.whenStable();

    expect(getMyWouldEndVote).toHaveBeenCalledWith(VOTE.uid);
    expect(confirm).toHaveBeenCalledOnce();
    expect(lastConfirmation()).toMatchObject(VOTE_LAST_VOTER_CONFIRMATION);
    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance['submitting']()).toBe(true);
  });

  it('renders the dialog copy from the shared constant', async () => {
    await render(true);

    submit();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.header);
    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.acceptLabel);
    expect(document.body.textContent).toContain(VOTE_LAST_VOTER_CONFIRMATION.rejectLabel);
  });

  it('submits once the voter accepts', async () => {
    await render(true);

    submit();
    await fixture.whenStable();
    lastConfirmation().accept?.();
    await fixture.whenStable();

    expect(submitMyResponse).toHaveBeenCalledOnce();
    expect(submitMyResponse).toHaveBeenCalledWith(VOTE.uid, expect.objectContaining({ abstain: false }));
    expect(fixture.componentInstance['submitting']()).toBe(false);
  });

  it('goes back without submitting when the voter rejects', async () => {
    await render(true);

    submit();
    await fixture.whenStable();
    lastConfirmation().reject?.();
    await fixture.whenStable();

    expect(submitMyResponse).not.toHaveBeenCalled();
    expect(fixture.componentInstance['submitting']()).toBe(false);
    expect(fixture.componentInstance.form.get('q1')?.value).toBe('c1');
  });

  it('submits straight away without the dialog when this ballot would not end the vote', async () => {
    await render(false);

    submit();
    await fixture.whenStable();

    expect(confirm).not.toHaveBeenCalled();
    expect(submitMyResponse).toHaveBeenCalledOnce();
  });

  it('still asks on a vote that makes submitted ballots final (AC-4)', async () => {
    await render(true, { ...VOTE, allow_vote_change: false } as Vote);

    submit();
    await fixture.whenStable();

    expect(confirm).toHaveBeenCalledOnce();
    expect(submitMyResponse).not.toHaveBeenCalled();
  });
});

describe('VoteBallotInlineComponent — submit errors (#5964)', () => {
  let fixture: ComponentFixture<VoteBallotInlineComponent>;
  let add: ReturnType<typeof vi.fn>;
  let emitted: string[];

  const VOTE: Vote = {
    uid: 'vote-1',
    name: 'Test vote',
    status: PollStatus.ACTIVE,
    project_uid: 'project-1',
    end_time: '2099-01-01T00:00:00Z',
    poll_questions: [
      {
        question_id: 'q1',
        prompt: 'Approve the budget?',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Yes' },
          { choice_id: 'c2', choice_text: 'No' },
        ],
      },
    ],
  } as Vote;

  async function submitWithError(status: number): Promise<void> {
    add = vi.fn();
    emitted = [];
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [VoteBallotInlineComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches: false, breakpoints: {} }), isMatched: () => false } },
        {
          provide: VoteService,
          useValue: { submitMyResponse: vi.fn(() => throwError(() => new HttpErrorResponse({ status }))), getMyWouldEndVote: vi.fn(() => of(false)) },
        },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: MessageService, useValue: { add } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VoteBallotInlineComponent);
    fixture.componentRef.setInput('vote', VOTE);
    fixture.componentInstance.voteSubmitted.subscribe((uid) => emitted.push(uid));
    await fixture.whenStable();
    (fixture.componentInstance.form.get('q1') as unknown as FormControl<string | null>).setValue('c1');
    await fixture.whenStable();

    fixture.componentInstance['onSubmit']();
    await fixture.whenStable();
  }

  it('shows the rate-limit toast, like the cast drawer, when a first ballot is throttled', async () => {
    await submitWithError(429);

    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Too many requests', detail: VOTE_RATE_LIMITED_MESSAGE }));
    expect(emitted).toEqual([]);
    expect(fixture.componentInstance['submitting']()).toBe(false);
  });

  it('keeps the generic error toast for other failures', async () => {
    await submitWithError(500);

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to submit vote' }));
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ detail: VOTE_RATE_LIMITED_MESSAGE }));
  });
});
