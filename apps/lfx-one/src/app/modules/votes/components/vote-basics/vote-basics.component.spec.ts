// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollType } from '@lfx-one/shared/enums';
import { CommitteeReference } from '@lfx-one/shared/interfaces';
import {
  majorityRulesValidator,
  meekStvSeatsValidator,
  trimmedMinLength,
  trimmedRequired,
  validCommitteeReference,
  validTimeFormat,
  voteDeadlineValidator,
} from '@lfx-one/shared/validators';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeSelectorComponent } from '@components/committee-selector/committee-selector.component';

import { VoteBasicsComponent } from './vote-basics.component';

// The real selector pulls in the CommitteeService/ProjectContextService DI graph; the behavior
// under test lives in minDate/close_date, so a same-selector stub keeps the template renderable.
@Component({ selector: 'lfx-committee-selector', template: '' })
class StubCommitteeSelectorComponent {
  public readonly form = input.required<FormGroup>();
  public readonly control = input.required<string>();
  public readonly multiple = input<boolean>(false);
  public readonly required = input<boolean>(false);
  public readonly label = input<string>('');
  public readonly description = input<string>('');
  public readonly placeholder = input<string>('');
  public readonly testIdPrefix = input<string>('');
}

// Mirrors the step-1 slice of vote-manage's createFormGroup() — every control the template
// references must exist or Angular throws NG01203, and close_date carries the real required validator.
function buildForm(): FormGroup {
  return new FormGroup(
    {
      title: new FormControl('', [trimmedRequired(), trimmedMinLength(3), Validators.maxLength(200)]),
      description: new FormControl(''),
      committee: new FormControl<CommitteeReference | null>(null, [Validators.required, validCommitteeReference()]),
      eligible_participants: new FormControl('', [Validators.required]),
      poll_type: new FormControl<PollType>(PollType.GENERIC, { nonNullable: true }),
      close_date: new FormControl<Date | null>(null, [Validators.required]),
      close_time: new FormControl<string>('11:59 PM', { nonNullable: true, validators: [Validators.required, validTimeFormat()] }),
      timezone: new FormControl<string>('Pacific/Honolulu', { nonNullable: true, validators: [Validators.required] }),
      allow_abstain: new FormControl<boolean>(false, { nonNullable: true }),
      allow_vote_change: new FormControl<boolean>(true, { nonNullable: true }),
      quorum_percentage: new FormControl<number | 'custom' | null>(null),
      quorum_percentage_custom: new FormControl<number | null>(null),
      winning_threshold_percentage: new FormControl<number | 'custom' | null>(50),
      winning_threshold_percentage_custom: new FormControl<number | null>(null),
      num_winners: new FormControl<number | null>(2),
    },
    { validators: [voteDeadlineValidator(), majorityRulesValidator(), meekStvSeatsValidator()] }
  );
}

describe('VoteBasicsComponent — stale close_date on timezone switch', () => {
  // Pinned so Honolulu (Sep 15) and Sydney (Sep 16) sit on different calendar days — the minDate
  // jump that strands a picked date exists only across a zone day boundary. Only Date is faked,
  // leaving timers real so fixture.whenStable() resolves normally.
  const NOW = new Date('2026-09-16T09:30:00.000Z');

  let fixture: ComponentFixture<VoteBasicsComponent>;
  let form: FormGroup;
  let formValue: WritableSignal<Record<string, unknown>>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    await TestBed.configureTestingModule({
      imports: [VoteBasicsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    })
      .overrideComponent(VoteBasicsComponent, {
        remove: { imports: [CommitteeSelectorComponent] },
        add: { imports: [StubCommitteeSelectorComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(VoteBasicsComponent);
    form = buildForm();
    formValue = signal(form.getRawValue());
    form.valueChanges.subscribe(() => formValue.set(form.getRawValue()));
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('formValue', formValue);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders against the full form shape with minDate floored to the initial zone’s today', async () => {
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="vote-close-date-calendar"]')).not.toBeNull();
    // NOW is Sep 15 in Honolulu — minDate carries the selected zone's current day in host-local fields.
    const minDate = fixture.componentInstance.minDate();
    expect([minDate.getFullYear(), minDate.getMonth(), minDate.getDate()]).toEqual([2026, 8, 15]);
  });

  it('renders the allow vote change select bound to its default Yes (#4723)', async () => {
    await fixture.whenStable();

    const select = fixture.nativeElement.querySelector('[data-testid="vote-allow-vote-change-select"]');
    expect(select).not.toBeNull();
    expect(fixture.nativeElement.querySelector('label[for="allow-vote-change"]')?.textContent?.trim()).toBe('Allow voters to change their vote');
    expect(fixture.componentInstance.allowVoteChangeOptions.map((o) => [o.label, o.value])).toEqual([
      ['Yes', true],
      ['No', false],
    ]);
    expect(form.get('allow_vote_change')?.value).toBe(true);
  });

  it('advances the minDate floor when an unrelated edit lands after midnight in the selected zone', async () => {
    await fixture.whenStable();
    const before = fixture.componentInstance.minDate();
    // NOW is 23:30 on Sep 15 in Honolulu.
    expect([before.getFullYear(), before.getMonth(), before.getDate()]).toEqual([2026, 8, 15]);

    // 31 minutes later Honolulu rolls to Sep 16 — a title keystroke re-reads the full form value,
    // and the floor must follow the zone's calendar rather than staying memoized on the old day.
    vi.setSystemTime(new Date('2026-09-16T10:01:00.000Z'));
    form.get('title')!.setValue('Board election');
    await fixture.whenStable();

    const after = fixture.componentInstance.minDate();
    expect([after.getFullYear(), after.getMonth(), after.getDate()]).toEqual([2026, 8, 16]);
  });

  it('keeps the same minDate instance across same-day edits — same-floor recomputes never re-fire', async () => {
    await fixture.whenStable();
    const before = fixture.componentInstance.minDate();

    form.get('title')!.setValue('Board election');
    await fixture.whenStable();

    // equal() on the epoch retains the previous Date instance, so clearStaleCloseDate stays silent.
    expect(fixture.componentInstance.minDate()).toBe(before);
  });

  it('clears a picked close_date stranded when the timezone switch moves minDate past it', async () => {
    const closeDate = form.get('close_date')!;
    closeDate.setValue(new Date(2026, 8, 15)); // Sep 15 — today in Honolulu at NOW, valid under the old floor
    await fixture.whenStable();
    expect(closeDate.value).toBeInstanceOf(Date);

    let emissions = 0;
    closeDate.valueChanges.subscribe(() => emissions++);
    form.get('timezone')!.setValue('Australia/Sydney');
    // A real UI pick fires the select's onChange — the gate keys on that event, so a bare
    // programmatic setValue (hydration-shaped) never arms it.
    fixture.componentInstance.onTimezoneUserPick('Australia/Sydney');
    await fixture.whenStable();

    expect(closeDate.value).toBeNull();
    expect(emissions).toBe(1); // one setValue(null) emission — minDate's equal-dedupe keeps same-floor recomputes from re-firing
    expect(closeDate.errors).toEqual({ required: true });
    // markAsTouched surfaces the required error immediately — setValue alone leaves touched false.
    expect(closeDate.touched).toBe(true);
    await fixture.whenStable();
    const calendarField = fixture.nativeElement.querySelector('[data-testid="vote-close-date-calendar"]')?.closest('div');
    const error = calendarField?.querySelector('p.text-red-500');
    expect(error?.textContent).toContain('Close date is required.');
    // The group validator skips unset controls — no stale futureDateTime/nonexistentWallTime.
    expect(form.errors?.['futureDateTime'] ?? null).toBeNull();
    expect(form.errors?.['nonexistentWallTime'] ?? null).toBeNull();
  });

  it('never clears a hydrated past deadline — not on load, not on a later timezone switch', async () => {
    const closeDate = form.get('close_date')!;
    form.get('timezone')!.setValue('Australia/Sydney');
    closeDate.setValue(new Date(2020, 0, 1)); // edit-mode hydration shape: a past-deadline vote patched in
    await fixture.whenStable();
    expect(closeDate.value).toBeInstanceOf(Date);

    form.get('timezone')!.setValue('Pacific/Honolulu');
    await fixture.whenStable();

    // Already below the previous minDate, so the guard treats it as the parent form's concern.
    expect(closeDate.value).toBeInstanceOf(Date);
  });

  it('preserves a recently-past deadline hydrated in a single patchValue after the effect has stabilized', async () => {
    // Let the effect stabilize on the empty create form — the Honolulu floor is now recorded.
    await fixture.whenStable();

    // Real edit-hydration shape: vote-manage patches timezone + close_date in one patchValue.
    // The vote lapsed in Sydney (Sep 15 00:30 Sydney wall; Sydney is already on Sep 16 at NOW), so
    // the carrier lands between the old Honolulu floor (Sep 15) and the new Sydney floor (Sep 16) —
    // the exact window a pure floor-comparison would strand. Hydration is not a user zone switch.
    form.patchValue({ close_date: new Date(2026, 8, 15, 0, 30), timezone: 'Australia/Sydney' });
    await fixture.whenStable();

    expect(form.get('close_date')!.value).toBeInstanceOf(Date);

    // The hydrated carrier survives a full Sydney → Honolulu → Sydney round-trip: the gate keys on
    // the select's own change event and programmatic setValue never fires it — hydration-shaped
    // writes never clear, no matter how often the subscriber re-observes the value.
    form.get('timezone')!.setValue('Pacific/Honolulu');
    await fixture.whenStable();
    form.get('timezone')!.setValue('Australia/Sydney');
    await fixture.whenStable();

    expect(form.get('close_date')!.value).toBeInstanceOf(Date);
  });

  it('clears a hydrated but still-valid date stranded by a user-initiated timezone switch', async () => {
    // Edit-hydration shape: patchValue lands a vote whose close date is still valid in its zone
    // (Sep 15 — Honolulu's today at NOW — under the Honolulu floor), leaving the form pristine.
    form.patchValue({ close_date: new Date(2026, 8, 15), timezone: 'Pacific/Honolulu' });
    await fixture.whenStable();
    const closeDate = form.get('close_date')!;
    expect(closeDate.value).toBeInstanceOf(Date);

    // Organizer changes only the timezone: Sydney is already on Sep 16, stranding the Sep 15 date.
    const timezone = form.get('timezone')!;
    timezone.setValue('Australia/Sydney');
    fixture.componentInstance.onTimezoneUserPick('Australia/Sydney'); // a real UI select fires onChange
    await fixture.whenStable();

    expect(closeDate.value).toBeNull();
    expect(closeDate.errors).toEqual({ required: true });
    expect(closeDate.touched).toBe(true);
  });

  it('never clears a vote hydrated after an earlier pick left a stale arm — the reused :id/edit shape', async () => {
    await fixture.whenStable(); // floor: Sep 15 (Honolulu)

    // Vote A: the organizer touched the zone (Honolulu → Sydney → Honolulu round-trip), arming the
    // gate and leaving the pick stale when they navigate away.
    form.get('timezone')!.setValue('Australia/Sydney');
    await fixture.whenStable();
    form.get('timezone')!.setValue('Pacific/Honolulu');
    fixture.componentInstance.onTimezoneUserPick('Pacific/Honolulu');
    form.get('timezone')!.markAsDirty(); // a real pick both fires onChange and marks dirty — the old gate's stale trigger
    await fixture.whenStable();

    // Navigating A/edit → B/edit reuses this component and patchValues vote B in. B is a lapsed
    // Sydney draft whose Sep 15 carrier lands between the Honolulu floor (Sep 15) and the Sydney
    // floor (Sep 16) — the exact window the old sticky-dirty gate wiped on load.
    form.patchValue({ close_date: new Date(2026, 8, 15), timezone: 'Australia/Sydney' });
    await fixture.whenStable();

    // The stale Honolulu arm must not read as a switch to Sydney: hydration is not a user pick.
    expect(form.get('close_date')!.value).toBeInstanceOf(Date);
  });

  it('never clears on a post-midnight floor advance — a day rollover is not a zone switch', async () => {
    const closeDate = form.get('close_date')!;
    // A real pick arms the gate (Sydney, floor Sep 16), then the organizer picks a valid date.
    form.get('timezone')!.setValue('Australia/Sydney');
    fixture.componentInstance.onTimezoneUserPick('Australia/Sydney');
    form.get('timezone')!.markAsDirty(); // a real pick both fires onChange and marks dirty — the old gate's stale trigger
    await fixture.whenStable();
    closeDate.setValue(new Date(2026, 8, 16)); // Sep 16 — Sydney's today at NOW
    await fixture.whenStable();
    expect(closeDate.value).toBeInstanceOf(Date);

    // A day later Sydney is on Sep 17: an unrelated title edit re-reads the full form value and
    // advances the floor. The stale armed pick must not read as a fresh zone switch — the group
    // validator, not this subscriber, owns flagging the now-past deadline.
    vi.setSystemTime(new Date('2026-09-17T09:30:00.000Z'));
    form.get('title')!.setValue('Board election');
    await fixture.whenStable();

    expect(closeDate.value).toBeInstanceOf(Date);
    expect(form.errors?.['futureDateTime']).toBeTruthy(); // surfaced by the validator, not by wiping the date
  });

  it('never clears on a rollover after a same-day switch between equal-offset zones', async () => {
    await fixture.whenStable(); // floor: Sep 15 (Honolulu)

    // First pick: Honolulu → New York moves the floor epoch (UTC-10 → UTC-4 at NOW), so the
    // subscriber observes it and records New York as the previous zone.
    form.get('timezone')!.setValue('America/New_York');
    fixture.componentInstance.onTimezoneUserPick('America/New_York');
    await fixture.whenStable();

    // Same-day switch between zones sharing an offset: New York and Toronto are both UTC-4 in
    // September, so the floor epoch is identical — epoch-only equality would never emit for this
    // pick, leaving previousTimezone stale and the Toronto arm unconsumed.
    form.get('timezone')!.setValue('America/Toronto');
    fixture.componentInstance.onTimezoneUserPick('America/Toronto');
    await fixture.whenStable();

    const closeDate = form.get('close_date')!;
    closeDate.setValue(new Date(2026, 8, 16)); // Sep 16 — New York/Toronto's today at NOW
    await fixture.whenStable();
    expect(closeDate.value).toBeInstanceOf(Date);

    // Past midnight in Toronto, an unrelated edit advances the floor. The suppressed same-day pick
    // must not resurface as a zone switch — the validator, not this subscriber, owns the flag.
    vi.setSystemTime(new Date('2026-09-17T04:01:00.000Z')); // 00:01 EDT on Sep 17
    form.get('title')!.setValue('Board election');
    await fixture.whenStable();

    expect(closeDate.value).toBeInstanceOf(Date);
    expect(form.errors?.['futureDateTime']).toBeTruthy(); // surfaced by the validator, not by wiping the date
  });
});

describe('VoteBasicsComponent — voting method (#2921)', () => {
  let fixture: ComponentFixture<VoteBasicsComponent>;
  let form: FormGroup;
  let scrollIntoView: typeof HTMLElement.prototype.scrollIntoView;

  const element = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  const render = async (pollType: PollType, inputs: Record<string, unknown> = {}): Promise<void> => {
    form.get('poll_type')?.setValue(pollType);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  };

  beforeEach(async () => {
    // jsdom lacks the browser APIs used by PrimeNG's real select overlay.
    scrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: false,
      media,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: () => false,
    }));
    await TestBed.configureTestingModule({
      imports: [VoteBasicsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    })
      .overrideComponent(VoteBasicsComponent, {
        remove: { imports: [CommitteeSelectorComponent] },
        add: { imports: [StubCommitteeSelectorComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(VoteBasicsComponent);
    form = buildForm();
    const formValue = signal(form.getRawValue());
    form.valueChanges.subscribe(() => formValue.set(form.getRawValue()));
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('formValue', formValue);
  });

  afterEach(async () => {
    // Let PrimeNG's overlay alignment finish before restoring browser shims.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    fixture.destroy();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    vi.unstubAllGlobals();
  });

  it('enables Condorcet in the rendered creation select without coming-soon copy', async () => {
    await render(PollType.GENERIC);
    element('vote-method-select')!.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await fixture.whenStable();

    const options = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'));
    const condorcet = options.find((option) => option.textContent?.includes('Condorcet IRV'))!;
    const plurality = options.find((option) => option.textContent?.includes('Plurality'))!;
    expect(condorcet.getAttribute('data-p-disabled')).not.toBe('true');
    expect(condorcet.textContent).not.toContain('Coming soon');
    expect(plurality.getAttribute('data-p-disabled')).not.toBe('true');
    condorcet.click();
    await fixture.whenStable();

    expect(form.get('poll_type')?.value).toBe(PollType.CONDORCET_IRV);
  });

  it('offers Plurality, Majority, Instant Runoff, Condorcet IRV and Meek STV, describing the selected one', async () => {
    await render(PollType.CONDORCET_IRV);

    expect(element('vote-method-select')).not.toBeNull();
    expect(fixture.componentInstance.methodOptions.map((option) => [option.label, option.value])).toEqual([
      ['Plurality', PollType.GENERIC],
      ['Majority', PollType.MAJORITY],
      ['Instant Runoff', PollType.INSTANT_RUNOFF_VOTE],
      ['Condorcet IRV', PollType.CONDORCET_IRV],
      ['Meek STV', PollType.MEEK_STV],
    ]);
    expect(element('vote-method-description')?.textContent).toContain('Voters rank the options.');
    expect(element('vote-method-locked')).toBeNull();
  });

  describe('Meek STV Seats to fill (#6630)', () => {
    it.each([PollType.GENERIC, PollType.MAJORITY, PollType.INSTANT_RUNOFF_VOTE, PollType.CONDORCET_IRV])('hides Seats to fill for %s', async (pollType) => {
      await render(pollType);

      expect(element('vote-basics-seats')).toBeNull();
    });

    it('shows Seats to fill at 2 with its range, and flags an out-of-range value once touched', async () => {
      await render(PollType.MEEK_STV);

      const seatsInput = element('vote-basics-seats')?.querySelector('input');
      expect(seatsInput?.getAttribute('type')).toBe('number');
      expect(form.get('num_winners')?.value).toBe(2);
      expect(element('vote-basics-seats-block')?.textContent).toContain('How many options will be elected. From 2 to 10.');
      expect(element('vote-basics-seats-error')).toBeNull();

      form.get('num_winners')?.setValue(11);
      form.get('num_winners')?.markAsTouched();
      await fixture.whenStable();

      expect(element('vote-basics-seats-error')?.textContent?.trim()).toBe('Enter a whole number from 2 to 10.');
      expect(seatsInput?.getAttribute('aria-invalid')).toBe('true');
      expect(seatsInput?.getAttribute('aria-describedby')).toBe('vote-seats-hint vote-seats-error');

      form.get('num_winners')?.setValue(10);
      await fixture.whenStable();
      expect(element('vote-basics-seats-error')).toBeNull();
    });

    it.each([
      [2, { status: 'loaded', count: 2 }, 'Meek STV needs more eligible voters than seats. This group has 2; choose another group.'],
      [null, { status: 'loaded', count: 2 }, 'Meek STV needs more eligible voters than seats. This group has 2; choose another group.'],
      [3, { status: 'loaded', count: 3 }, 'Meek STV needs more eligible voters than seats. This group has 3; lower Seats to fill or choose another group.'],
      [3, { status: 'loaded', count: 4 }, null],
      [3, { status: 'loading', count: null }, null],
    ])('with %s seats and %j shows warning %j', async (seats, state, warning) => {
      form.get('num_winners')?.setValue(seats);
      await render(PollType.MEEK_STV, { eligibleVoterCountState: state });

      expect(element('vote-basics-min-voters-warning')?.textContent?.trim() ?? null).toBe(warning);
    });
  });

  describe('Majority rules (#6303)', () => {
    it.each([PollType.GENERIC, PollType.INSTANT_RUNOFF_VOTE, PollType.CONDORCET_IRV])('hides the Quorum and Winning Threshold for %s', async (pollType) => {
      await render(pollType);

      expect(element('vote-basics-majority-rules')).toBeNull();
      expect(element('vote-basics-quorum')).toBeNull();
      expect(element('vote-basics-threshold')).toBeNull();
    });

    it('shows both rule selects with their defaults and helper copy for Majority', async () => {
      await render(PollType.MAJORITY);

      expect(element('vote-basics-quorum')?.textContent).toContain('No quorum');
      expect(element('vote-basics-threshold')?.textContent).toContain('50% or more');
      expect(fixture.componentInstance.thresholdOptions.map((option) => option.label)).toEqual([
        'No threshold (most votes wins)',
        '50% or more',
        '75% or more',
        'Custom',
      ]);
      expect(fixture.componentInstance.quorumOptions.map((option) => option.label)).toEqual(['No quorum', '25%', '50%', '75%', 'Custom']);
      expect(element('vote-basics-majority-rules')?.textContent).toContain(
        'Share of eligible voters who must take part (votes and abstentions) for the vote to count.'
      );
      expect(element('vote-basics-majority-rules')?.textContent).toContain('Share of the votes cast for an option that the leading option needs to win.');
      expect(element('vote-basics-quorum-custom')).toBeNull();
      expect(element('vote-basics-threshold-custom')).toBeNull();
    });

    it('reveals a number input for Custom and flags an out-of-range value once touched', async () => {
      await render(PollType.MAJORITY);
      form.get('quorum_percentage')?.setValue('custom');
      form.get('winning_threshold_percentage')?.setValue('custom');
      await fixture.whenStable();

      const quorumInput = element('vote-basics-quorum-custom')?.querySelector('input');
      expect(quorumInput?.getAttribute('type')).toBe('number');
      expect(element('vote-basics-threshold-custom')?.querySelector('input')).not.toBeNull();
      expect(element('vote-basics-quorum-error')).toBeNull();
      // Untouched: the empty Custom value is already invalid, but nothing is announced until the error renders.
      expect(form.errors?.['majorityRules']).toEqual({ quorum: true, threshold: true });
      expect(quorumInput?.getAttribute('aria-invalid')).toBeNull();
      expect(quorumInput?.getAttribute('aria-describedby')).toBeNull();

      form.get('quorum_percentage_custom')?.setValue(0);
      form.get('quorum_percentage_custom')?.markAsTouched();
      await fixture.whenStable();

      expect(element('vote-basics-quorum-error')?.textContent?.trim()).toBe('Enter a whole number from 1 to 100.');
      expect(quorumInput?.getAttribute('aria-invalid')).toBe('true');
      expect(quorumInput?.getAttribute('aria-describedby')).toBe('vote-quorum-error');
      const thresholdInput = element('vote-basics-threshold-custom')?.querySelector('input');
      expect(thresholdInput?.getAttribute('aria-invalid')).toBeNull();
      expect(thresholdInput?.getAttribute('aria-describedby')).toBeNull();

      form.get('quorum_percentage_custom')?.setValue(60);
      await fixture.whenStable();
      expect(element('vote-basics-quorum-error')).toBeNull();
    });
  });

  it('explains the lock in edit mode', async () => {
    await render(PollType.CONDORCET_IRV, { isEditMode: true });

    expect(element('vote-method-locked')?.textContent).toContain("The voting method can't be changed after the vote is created.");
    expect(element('vote-method-select')?.textContent).toContain('Condorcet IRV');
    expect(element('vote-method-select')?.textContent).not.toContain('Coming soon');
    expect(element('vote-method-description')?.textContent).toContain('Voters rank the options.');
  });

  it('keeps an Instant Runoff vote on its offered option, with its own description, in edit mode (#2936)', async () => {
    await render(PollType.INSTANT_RUNOFF_VOTE, { isEditMode: true });

    expect(element('vote-method-locked')?.textContent).toContain("The voting method can't be changed after the vote is created.");
    expect(element('vote-method-select')?.textContent).toContain('Instant Runoff');
    expect(element('vote-method-description')?.textContent).toContain('The option with the fewest first choices is eliminated');
    expect(fixture.componentInstance.methodDisplayOptions()).toBe(fixture.componentInstance.methodOptions);
  });

  it('keeps an existing Meek STV vote on its offered option, locked, in edit mode (#6630)', async () => {
    form.get('poll_type')?.disable();
    await render(PollType.MEEK_STV, { isEditMode: true });

    expect(element('vote-method-select')?.textContent).toContain('Meek STV');
    expect(element('vote-method-description')?.textContent).toContain('Voters rank the options to fill several seats.');
    expect(form.get('poll_type')?.disabled).toBe(true);
    expect(fixture.componentInstance.methodDisplayOptions()).toBe(fixture.componentInstance.methodOptions);
    expect(element('vote-basics-seats')).not.toBeNull();
  });

  it('appends an unrecognized existing method, with its keep-method description, in edit mode', async () => {
    form.get('poll_type')?.disable();
    await render('ranked_pairs' as PollType, { isEditMode: true });

    expect(fixture.componentInstance.methodDisplayOptions()).toEqual([
      ...fixture.componentInstance.methodOptions,
      { label: 'ranked_pairs', value: 'ranked_pairs', description: 'This vote keeps its original voting method.', icon: '' },
    ]);
    expect(element('vote-method-description')?.textContent).toContain('This vote keeps its original voting method.');
  });

  it('keeps an existing Majority vote on its offered option in edit mode (#6303)', async () => {
    form.get('poll_type')?.disable();
    await render(PollType.MAJORITY, { isEditMode: true });

    expect(element('vote-method-select')?.textContent).toContain('Majority');
    expect(element('vote-method-description')?.textContent).toContain('The leading option must reach the winning threshold');
    expect(element('vote-method-description')?.textContent).toContain('you can require a minimum turnout (quorum)');
    expect(fixture.componentInstance.methodDisplayOptions()).toBe(fixture.componentInstance.methodOptions);
    expect(element('vote-basics-quorum')).not.toBeNull();
  });

  it('warns when Condorcet IRV has fewer than three eligible voters', async () => {
    await render(PollType.CONDORCET_IRV, { eligibleVoterCountState: { status: 'loaded', count: 2 } });

    expect(element('vote-basics-min-voters-warning')?.textContent).toContain('Condorcet IRV needs at least 3 eligible voters. This group has 2.');
    expect(element('vote-basics-min-voters-unchecked')).toBeNull();
  });

  it.each([
    ['three eligible voters', PollType.CONDORCET_IRV, { status: 'loaded', count: 3 }],
    ['a count still loading', PollType.CONDORCET_IRV, { status: 'loading', count: null }],
    ['a plurality vote', PollType.GENERIC, { status: 'loaded', count: 1 }],
    ['an instant runoff vote', PollType.INSTANT_RUNOFF_VOTE, { status: 'loaded', count: 1 }],
  ])('shows no warning for %s', async (_label, pollType, state) => {
    await render(pollType, { eligibleVoterCountState: state });

    expect(element('vote-basics-min-voters-warning')).toBeNull();
  });

  it.each([PollType.CONDORCET_IRV, PollType.MEEK_STV])('notes, without blocking, when the %s eligible count could not be checked', async (pollType) => {
    await render(pollType, { eligibleVoterCountState: { status: 'error', count: null } });

    expect(element('vote-basics-min-voters-unchecked')?.textContent).toContain("We couldn't check how many people are eligible to vote.");
    expect(element('vote-basics-min-voters-warning')).toBeNull();
  });

  describe('Majority quorum hint (#6488)', () => {
    const loaded = (count: number) => ({ eligibleVoterCountState: { status: 'loaded', count } });

    it('puts a preset quorum in people once the count loads', async () => {
      form.get('quorum_percentage')?.setValue(50);
      await render(PollType.MAJORITY, loaded(20));

      expect(element('vote-basics-quorum-voters')?.textContent?.trim()).toBe('50% = 10 of 20 eligible voters must take part');
    });

    it('puts a valid Custom quorum in people', async () => {
      form.get('quorum_percentage')?.setValue('custom');
      form.get('quorum_percentage_custom')?.setValue(33);
      await render(PollType.MAJORITY, loaded(20));

      expect(element('vote-basics-quorum-voters')?.textContent?.trim()).toBe('33% = 7 of 20 eligible voters must take part');
    });

    it.each([
      ['an invalid Custom quorum', 'custom', 0, loaded(20)],
      ['a count still loading', 50, null, { eligibleVoterCountState: { status: 'loading', count: null } }],
      ['no group chosen', 50, null, { eligibleVoterCountState: { status: 'idle', count: null } }],
      ['a failed count', 50, null, { eligibleVoterCountState: { status: 'error', count: null } }],
    ])('shows no hint for %s', async (_label, quorum, custom, inputs) => {
      form.get('quorum_percentage')?.setValue(quorum);
      form.get('quorum_percentage_custom')?.setValue(custom);
      await render(PollType.MAJORITY, inputs);

      expect(element('vote-basics-majority-rules')).not.toBeNull();
      expect(element('vote-basics-quorum-voters')).toBeNull();
    });

    it('stays silent, without the unchecked note, when a Majority count fails', async () => {
      await render(PollType.MAJORITY, { eligibleVoterCountState: { status: 'error', count: null } });

      expect(element('vote-basics-min-voters-unchecked')).toBeNull();
      expect(element('vote-basics-min-voters-warning')).toBeNull();
    });
  });
});

describe('VoteBasicsComponent — prefilled hints (#6104)', () => {
  let fixture: ComponentFixture<VoteBasicsComponent>;

  const element = (selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VoteBasicsComponent],
      providers: [provideRouter([]), provideNoopAnimations()],
    })
      .overrideComponent(VoteBasicsComponent, {
        remove: { imports: [CommitteeSelectorComponent] },
        add: { imports: [StubCommitteeSelectorComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(VoteBasicsComponent);
    const form = buildForm();
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('formValue', signal(form.getRawValue()));
  });

  it('renders no hint while neither field holds a seeded default', async () => {
    await fixture.whenStable();

    expect(element('[data-testid="vote-title-prefilled-hint"]')).toBeNull();
    expect(element('[data-testid="vote-description-prefilled-hint"]')).toBeNull();
    expect(element('input#vote-title, #vote-title input')?.getAttribute('aria-describedby')).toBeNull();
    expect(element('textarea')?.getAttribute('aria-describedby')).toBeNull();
  });

  it('renders each hint only for its prefilled field and wires it to the field', async () => {
    fixture.componentRef.setInput('prefilledTitle', true);
    await fixture.whenStable();

    expect(element('[data-testid="vote-title-prefilled-hint"]')?.textContent?.trim()).toBe('Pre-filled for this group — edit freely.');
    expect(element('[data-testid="vote-description-prefilled-hint"]')).toBeNull();
    expect(element('input#vote-title, #vote-title input')?.getAttribute('aria-describedby')).toBe('vote-title-prefilled-hint');

    fixture.componentRef.setInput('prefilledTitle', false);
    fixture.componentRef.setInput('prefilledDescription', true);
    await fixture.whenStable();

    expect(element('[data-testid="vote-title-prefilled-hint"]')).toBeNull();
    expect(element('[data-testid="vote-description-prefilled-hint"]')?.textContent?.trim()).toBe('Pre-filled for this group — edit freely.');
    expect(element('textarea')?.getAttribute('aria-describedby')).toBe('vote-description-prefilled-hint');
  });
});
