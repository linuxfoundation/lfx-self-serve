// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { PollType } from '@lfx-one/shared/enums';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteReviewComponent } from './vote-review.component';

describe('VoteReviewComponent — description formatting (#4727)', () => {
  let fixture: ComponentFixture<VoteReviewComponent>;
  let form: FormGroup;

  const description = () => fixture.nativeElement.querySelector('[data-testid="vote-review-description"]') as HTMLElement | null;

  async function render(value: string | null | undefined): Promise<void> {
    form = new FormGroup({
      title: new FormControl('Charter ratification'),
      description: new FormControl(value),
      committee: new FormControl(null),
      eligible_participants: new FormControl(''),
      close_date: new FormControl(null),
      close_time: new FormControl(''),
      timezone: new FormControl('UTC'),
      allow_abstain: new FormControl(false),
      allow_vote_change: new FormControl(true),
      questions: new FormArray([]),
      commentPrompts: new FormArray([]),
    });
    fixture = TestBed.createComponent(VoteReviewComponent);
    fixture.componentRef.setInput('form', form);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [VoteReviewComponent], providers: [provideNoopAnimations()] });
  });

  afterEach(() => fixture?.destroy());

  it('preserves plain-text whitespace in a left-aligned block', async () => {
    const raw = '  First\n\n\n    - indented  bullet\n1.  numbered';
    await render(raw);

    expect(description()?.textContent).toBe(raw);
    expect(description()?.querySelector('span.whitespace-pre-wrap')?.children).toHaveLength(0);
    expect(description()?.classList.contains('whitespace-normal')).toBe(true);
    expect(description()?.classList.contains('text-left')).toBe(true);
  });

  it('preserves placeholders and entities as literal plain text', async () => {
    const raw = 'Use <username> to sign in &copy; at https://example.com';
    await render(raw);
    expect(description()?.textContent).toBe(raw);
    expect(description()?.querySelector('username')).toBeNull();
    expect(description()?.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  });

  it('uses normal whitespace for rich HTML source indentation', async () => {
    await render('<ul> <li>One</li> <li>Two</li> </ul>');
    expect(description()?.classList.contains('whitespace-normal')).toBe(true);
    expect(description()?.querySelector('.whitespace-pre-wrap')).toBeNull();
    expect(description()?.querySelectorAll('ul > li')).toHaveLength(2);
  });

  it('renders supported HTML as elements, not literal tags', async () => {
    await render('<p>One <strong>b</strong></p><ul><li>A</li></ul>');

    expect(description()?.querySelector('p')).toBeTruthy();
    expect(description()?.querySelector('ul > li')?.textContent).toBe('A');
    expect(description()?.textContent).not.toContain('<p>');
  });

  it.each(['<p>Read <a href="https://example.com/charter"><strong>the charter</strong></a>.</p>', 'Read https://example.com/charter.'])(
    'opens a description link in a safe new tab without leaving the wizard: %s',
    async (value) => {
      await render(value);
      const link = description()?.querySelector('a');
      expect(link?.getAttribute('href')).toBe('https://example.com/charter');
      const opened = vi.spyOn(window, 'open').mockReturnValue(null);

      try {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        (link?.querySelector('strong') ?? link)?.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(opened).toHaveBeenCalledExactlyOnceWith('https://example.com/charter', '_blank', 'noopener,noreferrer');
        expect(form.get('description')?.value).toBe(value);
      } finally {
        opened.mockRestore();
      }
    }
  );

  it('blocks private-host description links', async () => {
    await render('<a href="https://localhost/private">Private</a>');
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);

    try {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      description()?.querySelector('a')?.dispatchEvent(event);
      expect(description()?.querySelector('a')?.hasAttribute('href')).toBe(false);
      expect(opened).not.toHaveBeenCalled();
    } finally {
      opened.mockRestore();
    }
  });

  it('updates when the form value changes', async () => {
    await render('Before');
    form.get('description')?.setValue('After\n\nMore');
    fixture.detectChanges();

    expect(description()?.textContent).toBe('After\n\nMore');
  });

  it('strips unsafe content', async () => {
    await render('<p>ok</p><script>alert(1)</script><img src="x" onerror="alert(2)"><a href="javascript:alert(3)">l</a>');

    expect(description()?.querySelector('script')).toBeNull();
    expect(description()?.innerHTML).not.toContain('onerror');
    expect(description()?.querySelector('a')?.getAttribute('href')).toMatch(/^unsafe:/);
  });

  it.each(['', ' ', '\t', '\n\n', ' \n\t \r\n', '\u00a0', null, undefined])('adds no description row for blank input %j', async (value) => {
    await render(value);

    expect(fixture.componentInstance.description()).toBe('');
    expect(description()).toBeNull();
    expect(form.get('description')?.value).toBe(value ?? null);
  });

  it('hides blank-only edits and restores nonblank text without trimming the form', async () => {
    await render('Before');
    const blank = ' \n\t ';
    form.get('description')?.setValue(blank);
    fixture.detectChanges();

    expect(fixture.componentInstance.description()).toBe('');
    expect(description()).toBeNull();
    expect(form.get('description')?.value).toBe(blank);

    const raw = '  After\n\n    More  ';
    form.get('description')?.setValue(raw);
    fixture.detectChanges();

    expect(fixture.componentInstance.description()).toBe(raw);
    expect(description()?.textContent).toBe(raw);
    expect(form.get('description')?.value).toBe(raw);
  });
});

describe('VoteReviewComponent — allow vote change row (#4723)', () => {
  let fixture: ComponentFixture<VoteReviewComponent>;

  async function render(allowVoteChange: boolean): Promise<HTMLElement | null> {
    const form = new FormGroup({
      title: new FormControl('Charter ratification'),
      description: new FormControl(''),
      timezone: new FormControl('UTC'),
      allow_abstain: new FormControl(false),
      allow_vote_change: new FormControl(allowVoteChange),
      questions: new FormArray([]),
      commentPrompts: new FormArray([]),
    });
    fixture = TestBed.createComponent(VoteReviewComponent);
    fixture.componentRef.setInput('form', form);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement.querySelector('[data-testid="vote-review-allow-vote-change"]');
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [VoteReviewComponent], providers: [provideNoopAnimations()] });
  });

  afterEach(() => fixture?.destroy());

  it.each([
    [true, 'Yes'],
    [false, 'No'],
  ])('shows allow_vote_change %s as %s', async (allowVoteChange, label) => {
    const row = await render(allowVoteChange);

    expect(row?.textContent?.trim()).toBe(label);
  });
});

describe('VoteReviewComponent — voting method (#2921)', () => {
  let fixture: ComponentFixture<VoteReviewComponent>;

  const element = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  async function render(
    pollType: PollType,
    disabled = false,
    rules: Record<string, unknown> = {},
    responseType: 'single' | 'multiple' = 'single'
  ): Promise<void> {
    const pollTypeControl = new FormControl(pollType);
    if (disabled) {
      pollTypeControl.disable();
    }
    const form = new FormGroup({
      title: new FormControl('Chair election'),
      description: new FormControl(''),
      timezone: new FormControl('UTC'),
      poll_type: pollTypeControl,
      allow_abstain: new FormControl(false),
      allow_vote_change: new FormControl(true),
      quorum_percentage: new FormControl('quorum_percentage' in rules ? rules['quorum_percentage'] : null),
      quorum_percentage_custom: new FormControl(rules['quorum_percentage_custom'] ?? null),
      winning_threshold_percentage: new FormControl('winning_threshold_percentage' in rules ? rules['winning_threshold_percentage'] : 50),
      winning_threshold_percentage_custom: new FormControl(rules['winning_threshold_percentage_custom'] ?? null),
      num_winners: new FormControl('num_winners' in rules ? rules['num_winners'] : 2),
      questions: new FormArray([
        new FormGroup({
          question: new FormControl('Who should chair the board?'),
          response_type: new FormControl(responseType),
          options: new FormArray([new FormControl('Alice'), new FormControl('Bob')]),
        }),
      ]),
      commentPrompts: new FormArray([]),
    });
    fixture = TestBed.createComponent(VoteReviewComponent);
    fixture.componentRef.setInput('form', form);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [VoteReviewComponent], providers: [provideNoopAnimations()] });
  });

  afterEach(() => fixture?.destroy());

  it.each([
    [PollType.GENERIC, 'Plurality', 'Single selection (radio buttons)'],
    [PollType.CONDORCET_IRV, 'Condorcet IRV', 'Ranked'],
    [PollType.MAJORITY, 'Majority', 'Single selection (radio buttons)'],
    [PollType.INSTANT_RUNOFF_VOTE, 'Instant Runoff', 'Ranked'],
    [PollType.MEEK_STV, 'Meek STV', 'Ranked'],
  ])('shows %s as "%s" with response type "%s"', async (pollType, methodLabel, responseLabel) => {
    await render(pollType);

    expect(element('vote-review-method')?.textContent?.trim()).toBe(methodLabel);
    expect(element('vote-review-question-1')?.textContent).toContain(responseLabel);
  });

  it('shows the locked method of a vote being edited', async () => {
    await render(PollType.CONDORCET_IRV, true);

    expect(element('vote-review-method')?.textContent?.trim()).toBe('Condorcet IRV');
  });

  describe('Majority rules (#6303)', () => {
    it('shows preset rules under the method', async () => {
      await render(PollType.MAJORITY, false, { quorum_percentage: 50, winning_threshold_percentage: 75 });

      expect(element('vote-review-quorum')?.textContent?.trim()).toBe('50%');
      expect(element('vote-review-threshold')?.textContent?.trim()).toBe('75% or more');
    });

    it('shows None as "No quorum" and "No threshold (most votes wins)", and resolves Custom', async () => {
      await render(PollType.MAJORITY, true, { quorum_percentage: 'custom', quorum_percentage_custom: 60, winning_threshold_percentage: null });

      expect(element('vote-review-quorum')?.textContent?.trim()).toBe('60%');
      expect(element('vote-review-threshold')?.textContent?.trim()).toBe('No threshold (most votes wins)');

      await render(PollType.MAJORITY, false, { quorum_percentage: null, winning_threshold_percentage: 'custom', winning_threshold_percentage_custom: 66 });
      expect(element('vote-review-quorum')?.textContent?.trim()).toBe('No quorum');
      expect(element('vote-review-threshold')?.textContent?.trim()).toBe('66% or more');
    });

    it('distinguishes invalid Custom rules from None when editing', async () => {
      await render(PollType.MAJORITY, true, {
        quorum_percentage: 'custom',
        quorum_percentage_custom: null,
        winning_threshold_percentage: 'custom',
        winning_threshold_percentage_custom: 150,
      });

      expect(element('vote-review-quorum')?.textContent?.trim()).toBe('Invalid custom value');
      expect(element('vote-review-threshold')?.textContent?.trim()).toBe('Invalid custom value');
    });

    it('labels a multiple-selection question as single selection, as it is sent', async () => {
      await render(PollType.MAJORITY, false, {}, 'multiple');

      expect(element('vote-review-question-1')?.textContent).toContain('Single selection (radio buttons)');
    });

    it('hides the rules for other methods', async () => {
      await render(PollType.GENERIC, false, { quorum_percentage: 50 });

      expect(element('vote-review-quorum')).toBeNull();
      expect(element('vote-review-threshold')).toBeNull();
    });
  });

  describe('Meek STV Seats to fill (#6630)', () => {
    it.each([
      [3, '3'],
      [50, '50'],
      [51, 'Invalid seat count'],
    ])('shows a seat count of %j as "%s"', async (numWinners, label) => {
      await render(PollType.MEEK_STV, false, { num_winners: numWinners });

      expect(element('vote-review-seats')?.textContent?.trim()).toBe(label);
    });

    it.each([PollType.GENERIC, PollType.MAJORITY, PollType.CONDORCET_IRV])('hides Seats to fill for %s', async (pollType) => {
      await render(pollType, false, { num_winners: 3 });

      expect(element('vote-review-seats')).toBeNull();
    });
  });
});
