// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  EARLY_JOIN_CHIP_OPTIONS,
  MAX_MEETING_DURATION,
  MAX_EARLY_JOIN_TIME,
  MIN_CUSTOM_DURATION,
  MIN_EARLY_JOIN_TIME,
  WEEKDAY_CODES,
} from '@lfx-one/shared/constants';
import { RecurrenceType } from '@lfx-one/shared/enums';
import type { Meeting } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MeetingComposerFormService } from '../meeting-composer-form.service';
import { ComposerDateScheduleComponent } from './composer-date-schedule.component';

/**
 * Covers the simple-cadence → `recurrence` mapping this section owns. The payload it writes is what
 * reaches Zoom, and two of its conversions are silent off-by-ones waiting to happen: `weekly_days` is
 * 1-7 upstream while `Date.getDay()` is 0-6, and the last occurrence of a weekday in a month is `-1`
 * rather than its week number. Neither is caught by a validator.
 */
describe('ComposerDateScheduleComponent', () => {
  let fixture: ComponentFixture<ComposerDateScheduleComponent>;
  let component: ComposerDateScheduleComponent;
  let formService: MeetingComposerFormService;

  // Thursday 8 January 2026 — the 2nd Thursday of a month with five of them, so `weekOfMonth` is a
  // plain 2 and `isLastWeek` is false. Its Thursday makes `getDay()` 4, so `weekly_days` must be '5'.
  const SECOND_THURSDAY = new Date(2026, 0, 8);
  // Thursday 29 January 2026 — the last Thursday of the same month.
  const LAST_THURSDAY = new Date(2026, 0, 29);

  const control = (name: string) => formService.form().get(name);
  const recurrence = () => formService.form().get('recurrence');

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: MeetingService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
      ],
    });
    TestBed.overrideComponent(ComposerDateScheduleComponent, { set: { template: '', imports: [] } });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(ComposerDateScheduleComponent);
    fixture.componentRef.setInput('form', formService.form());
    component = fixture.componentInstance;
    // Explicit rather than relying on auto-detection: every subscription under test is wired in
    // `ngOnInit`, so nothing below works until first change detection has run.
    fixture.detectChanges();
    await fixture.whenStable();
  });

  describe('cadence options', () => {
    it('offers nothing while there is no start date to name a day from', () => {
      control('startDate')?.setValue(null);

      expect(component['cadenceOptions']()).toEqual([]);
    });

    it('names the weekly cadence after the start date day', () => {
      control('startDate')?.setValue(SECOND_THURSDAY);

      expect(component['cadenceOptions']().find((option) => option.value === 'weekly')?.label).toBe('Weekly on Thursday');
    });

    it('offers the nth-weekday cadence for a date mid-month', () => {
      control('startDate')?.setValue(SECOND_THURSDAY);

      const monthly = component['cadenceOptions']().find((option) => option.value.startsWith('monthly'));

      expect(monthly).toEqual({ label: 'Monthly on the 2nd Thursday', value: 'monthly_nth' });
    });

    it('swaps to the last-weekday cadence for the final occurrence in the month', () => {
      control('startDate')?.setValue(LAST_THURSDAY);

      const monthly = component['cadenceOptions']().find((option) => option.value.startsWith('monthly'));

      expect(monthly).toEqual({ label: 'Monthly on the last Thursday', value: 'monthly_last' });
    });
  });

  describe('recurring toggle', () => {
    it('starts a recurring meeting on the weekly cadence', () => {
      control('isRecurring')?.setValue(true);

      expect(control('recurrenceType')?.value).toBe('weekly');
    });

    it('keeps a cadence that is already set when recurrence is switched on', () => {
      // Edit mode hydrates the cadence before the toggle settles, so defaulting unconditionally to
      // weekly would overwrite a saved daily or monthly meeting on open.
      control('recurrenceType')?.setValue('daily');

      control('isRecurring')?.setValue(true);

      expect(control('recurrenceType')?.value).toBe('daily');
    });

    it('clears the cadence when recurrence is turned off', () => {
      control('isRecurring')?.setValue(true);

      control('isRecurring')?.setValue(false);

      expect(control('recurrenceType')?.value).toBe('none');
    });

    it('reveals the custom pattern editor only for the custom cadence', () => {
      control('recurrenceType')?.setValue('custom');
      expect(component['showCustomRecurrence']()).toBe(true);

      control('recurrenceType')?.setValue('weekly');
      expect(component['showCustomRecurrence']()).toBe(false);
    });
  });

  describe('recurrence payload', () => {
    beforeEach(() => {
      control('startDate')?.setValue(SECOND_THURSDAY);
    });

    it('maps daily to a one-day interval with no day selection', () => {
      control('recurrenceType')?.setValue('daily');

      expect(recurrence()?.value).toMatchObject({ type: RecurrenceType.DAILY, repeat_interval: 1, weekly_days: null });
    });

    it('maps weekly to the start date day in upstream 1-7 numbering', () => {
      control('recurrenceType')?.setValue('weekly');

      // Thursday is `getDay()` 4 but weekday 5 upstream.
      expect(recurrence()?.value).toMatchObject({ type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: '5' });
    });

    it('maps every-weekday to the Monday-to-Friday code list', () => {
      control('recurrenceType')?.setValue('weekdays');

      expect(recurrence()?.value).toMatchObject({ type: RecurrenceType.WEEKLY, repeat_interval: 1, weekly_days: WEEKDAY_CODES });
    });

    it('maps a mid-month monthly cadence to its week number', () => {
      control('recurrenceType')?.setValue('monthly_nth');

      expect(recurrence()?.value).toMatchObject({ type: RecurrenceType.MONTHLY, repeat_interval: 1, monthly_week: 2, monthly_week_day: 5 });
    });

    it('maps a last-occurrence monthly cadence to -1 rather than its week number', () => {
      control('startDate')?.setValue(LAST_THURSDAY);

      control('recurrenceType')?.setValue('monthly_last');

      expect(recurrence()?.value).toMatchObject({ type: RecurrenceType.MONTHLY, monthly_week: -1, monthly_week_day: 5 });
    });

    it('clears the previous cadence fields when the cadence changes', () => {
      control('recurrenceType')?.setValue('monthly_nth');

      control('recurrenceType')?.setValue('daily');

      // Leftover monthly fields would ride along in the payload and contradict the daily type.
      expect(recurrence()?.value).toMatchObject({ monthly_week: null, monthly_week_day: null });
    });

    it('leaves the cleared group alone for a non-recurring meeting', () => {
      control('recurrenceType')?.setValue('weekly');

      control('recurrenceType')?.setValue('none');

      expect(recurrence()?.value).toMatchObject({ type: null, weekly_days: null });
    });
  });

  /**
   * Covers the retained chip for a stored early-join value the four presets do not cover.
   * @description The control accepts every minute in [MIN_EARLY_JOIN_TIME, MAX_EARLY_JOIN_TIME]
   * and the API has always stored whatever it was given, so meetings saved with 20 or 45 predate
   * the chips. Without a chip the group renders unselected over a populated control and the only
   * way to touch the field is to overwrite the stored value.
   */
  describe('early-join options', () => {
    const options = (): { label: string; value: number }[] => component['earlyJoinOptions']();
    const stored = (minutes: number | undefined): void => formService.meeting.set({ early_join_time_minutes: minutes } as Meeting);

    it('offers just the presets when no meeting is loaded', () => {
      expect(options()).toEqual(EARLY_JOIN_CHIP_OPTIONS);
    });

    it('offers just the presets when the stored value is already one of them', () => {
      stored(EARLY_JOIN_CHIP_OPTIONS[1].value);

      expect(options()).toEqual(EARLY_JOIN_CHIP_OPTIONS);
    });

    it('retains a stored value the presets do not cover', () => {
      stored(45);

      expect(options().map((option) => option.value)).toContain(45);
      expect(options().find((option) => option.value === 45)?.label).toBe('45 min');
    });

    it('sorts the retained chip in among the presets rather than after them', () => {
      stored(45);

      expect(options().map((option) => option.value)).toEqual([10, 15, 30, 45, 60]);
    });

    it('keeps the retained chip on offer after the organizer picks a preset', () => {
      // The options are read from the loaded meeting, not from the control, so switching away
      // and back does not strand the original value.
      stored(20);
      control('early_join_time_minutes')?.setValue(EARLY_JOIN_CHIP_OPTIONS[0].value);

      expect(options().map((option) => option.value)).toContain(20);
    });

    it('offers no chip for a stored value outside the accepted range', () => {
      // A chip for it would offer a choice that cannot be submitted; the min/max messages under
      // the group already own that failure.
      stored(MAX_EARLY_JOIN_TIME + 5);
      expect(options()).toEqual(EARLY_JOIN_CHIP_OPTIONS);

      stored(MIN_EARLY_JOIN_TIME - 5);
      expect(options()).toEqual(EARLY_JOIN_CHIP_OPTIONS);
    });

    it('offers just the presets when the stored meeting has no early-join value', () => {
      stored(undefined);

      expect(options()).toEqual(EARLY_JOIN_CHIP_OPTIONS);
    });
  });

  describe('start date changes after a cadence is chosen', () => {
    it('re-derives the weekly day when the meeting moves to another weekday', () => {
      control('startDate')?.setValue(SECOND_THURSDAY);
      control('recurrenceType')?.setValue('weekly');

      // Friday 9 January 2026 — `getDay()` 5, so weekday 6 upstream.
      control('startDate')?.setValue(new Date(2026, 0, 9));

      expect(recurrence()?.get('weekly_days')?.value).toBe('6');
    });

    it('flips a monthly cadence to last-occurrence when the new date is the last one', () => {
      control('startDate')?.setValue(SECOND_THURSDAY);
      control('recurrenceType')?.setValue('monthly_nth');

      control('startDate')?.setValue(LAST_THURSDAY);

      expect(control('recurrenceType')?.value).toBe('monthly_last');
      expect(recurrence()?.get('monthly_week')?.value).toBe(-1);
    });

    it('keeps the occurrence count when a monthly cadence is relabelled for a later date', () => {
      control('startDate')?.setValue(SECOND_THURSDAY);
      control('recurrenceType')?.setValue('monthly_nth');
      recurrence()?.get('end_times')?.setValue(12);

      control('startDate')?.setValue(LAST_THURSDAY);

      // Relabelling monthly_nth -> monthly_last is the same cadence under a new name. Letting the
      // recurrenceType subscription see it would rebuild the group and silently drop the organizer's
      // end condition, turning a 12-occurrence series into one that never ends.
      expect(control('recurrenceType')?.value).toBe('monthly_last');
      expect(recurrence()?.get('end_times')?.value).toBe(12);
    });

    it('keeps the end date when a last-occurrence cadence is relabelled for an earlier date', () => {
      const endsOn = new Date(2026, 11, 31);
      control('startDate')?.setValue(LAST_THURSDAY);
      control('recurrenceType')?.setValue('monthly_last');
      recurrence()?.get('end_date_time')?.setValue(endsOn);

      control('startDate')?.setValue(SECOND_THURSDAY);

      expect(control('recurrenceType')?.value).toBe('monthly_nth');
      expect(recurrence()?.get('end_date_time')?.value).toBe(endsOn);
      expect(recurrence()?.get('monthly_week')?.value).toBe(2);
    });

    it('leaves the cadence alone when the date is cleared', () => {
      control('startDate')?.setValue(SECOND_THURSDAY);
      control('recurrenceType')?.setValue('weekly');

      control('startDate')?.setValue(null);

      // Clearing the calendar input emits null; the day-derived payload has nothing to re-derive from
      // and must not be blanked out under the organizer.
      expect(recurrence()?.get('weekly_days')?.value).toBe('5');
    });
  });
});

/**
 * Covers the custom-duration input's `aria-describedby` and `aria-invalid`, read off the rendered DOM.
 * @description The chip group is labelled and the adjacent "minutes" is a unit, so this input's whole
 * accessible story — its name, its validity, and which of three messages applies — is carried by
 * attributes. All three error paragraphs are gated on `touched`, which `markAsTouched()` publishes on
 * neither `valueChanges` nor `statusChanges`; the template is rendered here rather than stubbed so a
 * gate that went stale on blur would show up as an attribute naming a paragraph that is not there.
 */
describe('ComposerDateScheduleComponent — custom duration description ids', () => {
  let fixture: ComponentFixture<ComposerDateScheduleComponent>;
  let formService: MeetingComposerFormService;

  const durationInput = (): HTMLInputElement => fixture.nativeElement.querySelector('#composer-custom-duration') as HTMLInputElement;

  /** The attribute a screen reader would find, with every id it names resolved against the page. */
  const describedBy = (): string | null => {
    fixture.detectChanges();
    const value = durationInput().getAttribute('aria-describedby');

    for (const id of value?.split(' ') ?? []) {
      expect(fixture.nativeElement.querySelector(`#${id}`), `aria-describedby names "${id}", which is not on the page`).not.toBeNull();
    }

    return value;
  };

  const ariaInvalid = (): string | null => {
    fixture.detectChanges();
    return durationInput().getAttribute('aria-invalid');
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: MeetingService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
      ],
    });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(ComposerDateScheduleComponent);
    fixture.componentRef.setInput('form', formService.form());
    fixture.detectChanges();
    await fixture.whenStable();

    // The whole block is behind the custom chip; picking it is also what attaches the validators.
    formService.form().get('duration')?.setValue('custom');
    fixture.detectChanges();
  });

  it('carries the id a `<label for>` can target, on the real input rather than the wrapper host', () => {
    // `inputId`, not `id`: a static `id` on the component would also stay on the `lfx-input-number`
    // host, and `for` resolves to that first — a label pointing at an element nothing can focus.
    expect(durationInput().tagName).toBe('INPUT');
    expect(fixture.nativeElement.querySelector('label[for="composer-custom-duration"]')).not.toBeNull();
  });

  it('says nothing while the field is untouched', () => {
    expect(describedBy()).toBeNull();
    expect(ariaInvalid()).toBeNull();
  });

  it('names the required error once the empty field is blurred', () => {
    expect(describedBy()).toBeNull();

    formService.form().get('customDuration')?.markAsTouched();

    expect(describedBy()).toBe('composer-custom-duration-required-error');
    expect(ariaInvalid()).toBe('true');
  });

  it('names the min error for a duration under the floor', () => {
    const control = formService.form().get('customDuration');
    control?.setValue(MIN_CUSTOM_DURATION - 1);
    control?.markAsTouched();

    expect(describedBy()).toBe('composer-custom-duration-min-error');
    expect(ariaInvalid()).toBe('true');
  });

  it('names the max error for a duration over the ceiling', () => {
    const control = formService.form().get('customDuration');
    control?.setValue(MAX_MEETING_DURATION + 1);
    control?.markAsTouched();

    expect(describedBy()).toBe('composer-custom-duration-max-error');
    expect(ariaInvalid()).toBe('true');
  });

  it('accepts a 10-hour meeting, the meeting service and PCC maximum', () => {
    const control = formService.form().get('customDuration');
    control?.setValue(MAX_MEETING_DURATION);
    control?.markAsTouched();

    expect(MAX_MEETING_DURATION).toBe(600);
    expect(control?.valid).toBe(true);
    expect(ariaInvalid()).toBeNull();
  });

  it('drops both once the duration is in range', () => {
    const control = formService.form().get('customDuration');
    control?.markAsTouched();
    expect(describedBy()).toBe('composer-custom-duration-required-error');

    control?.setValue(MIN_CUSTOM_DURATION + 5);

    expect(describedBy()).toBeNull();
    expect(ariaInvalid()).toBeNull();
  });
});

/**
 * Covers the start time's format error, driven through the rendered DOM.
 * @description The validator behind this is the only thing that stops an empty `start_time` reaching the
 * API. The time picker's blur handler returns input it cannot convert unchanged, so a free-typed value
 * like "13:99 PM" stays on the control; `Validators.required` passes it, `combineDateTime` returns ''
 * and `futureDateTimeValidator` reads that as nothing to check. The message has to render, because a
 * validator that deadens Create with nothing on screen to explain it is the failure mode the `aiPrompt`
 * control is commented against in the form service.
 */
describe('ComposerDateScheduleComponent \u2014 start time format error', () => {
  let fixture: ComponentFixture<ComposerDateScheduleComponent>;
  let formService: MeetingComposerFormService;

  const formatError = (): HTMLElement | null => {
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('[data-testid="composer-start-time-format-error"]');
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: MeetingService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
      ],
    });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(ComposerDateScheduleComponent);
    fixture.componentRef.setInput('form', formService.form());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('says nothing while the field is untouched', () => {
    formService.form().get('startTime')?.setValue('13:99 PM');

    expect(formatError()).toBeNull();
  });

  it('explains a free-typed time once the field is blurred', () => {
    const startTime = formService.form().get('startTime');
    startTime?.setValue('13:99 PM');
    startTime?.markAsTouched();

    expect(formatError()?.textContent?.trim()).toBe('Enter a time like 9:30 AM');
  });

  it('drops the message for a time the picker actually produces', () => {
    const startTime = formService.form().get('startTime');
    startTime?.setValue('13:99 PM');
    startTime?.markAsTouched();
    expect(formatError()).not.toBeNull();

    startTime?.setValue('9:30 AM');

    expect(formatError()).toBeNull();
  });

  it('shows the required message rather than the format one for an empty field', () => {
    formService.form().get('startTime')?.markAsTouched();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="composer-start-time-required-error"]')).not.toBeNull();
    expect(formatError()).toBeNull();
  });
});

/**
 * Covers the chips a second click must not be able to empty, driven through the rendered DOM.
 * @description PrimeNG reads `unselectable` backwards from its name: the setter assigns
 * `allowEmpty = !value`, and `onOptionSelect` returns early on `selected && unselectable`, so the
 * wrapper default of `true` is the thing that stops a second click on the chosen chip from clearing a
 * required control. Passing `false` there compiles, reads like the safe option, and leaves the chip
 * group clearable with no chip to get back to — nothing validates until submit.
 *
 * Early join belongs here for a different reason: upstream constrains the field to 10-60 minutes and
 * has no "none", so `prepareMeetingData` coerces an empty control back to `DEFAULT_EARLY_JOIN_TIME`.
 * A clear never reached the API; it only discarded what the organizer had picked.
 */
describe('ComposerDateScheduleComponent — chips that cannot be cleared', () => {
  let fixture: ComponentFixture<ComposerDateScheduleComponent>;
  let formService: MeetingComposerFormService;

  /** Any Thursday will do; the cadence chips only need a start date to name a weekday from. */
  const A_THURSDAY = new Date(2026, 0, 8);

  const control = (name: string) => formService.form().get(name);

  /**
   * Clicks one chip by the label an organizer would aim at.
   *
   * By label rather than by `aria-pressed`: the pressed attribute comes from the inner toggle button's
   * `ngModel`, which settles a microtask later, so a query for it reads the previous selection in a
   * synchronous test. `SelectButton`'s own `value` comes straight from the control accessor and is
   * current, and that is the state the guard under test reads.
   */
  const clickChip = (group: string, label: string): void => {
    fixture.detectChanges();
    const chips = Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${group}"] p-togglebutton`) as NodeListOf<HTMLElement>);
    const chip = chips.find((candidate) => candidate.textContent?.trim() === label);

    expect(chip, `no "${label}" chip in "${group}" (found ${chips.map((candidate) => candidate.textContent?.trim()).join(', ')})`).toBeDefined();

    chip?.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: MeetingService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
      ],
    });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'create', projectUid: 'project-1' });

    fixture = TestBed.createComponent(ComposerDateScheduleComponent);
    fixture.componentRef.setInput('form', formService.form());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('keeps the duration when its chosen chip is clicked a second time', () => {
    control('duration')?.setValue(45);

    clickChip('composer-duration-chips', '45 min');

    expect(control('duration')?.value).toBe(45);
  });

  it('keeps the cadence when its chosen chip is clicked a second time', () => {
    // The cadence chips only exist once there is a start date to name a day from, and switching
    // recurrence on is what seeds `weekly`.
    control('startDate')?.setValue(A_THURSDAY);
    control('isRecurring')?.setValue(true);

    clickChip('composer-cadence-chips', 'Weekly on Thursday');

    expect(control('recurrenceType')?.value).toBe('weekly');
  });

  it('keeps early join when its chosen chip is clicked a second time', () => {
    control('early_join_time_minutes')?.setValue(EARLY_JOIN_CHIP_OPTIONS[0].value);

    clickChip('composer-early-join-chips', EARLY_JOIN_CHIP_OPTIONS[0].label);

    expect(control('early_join_time_minutes')?.value).toBe(EARLY_JOIN_CHIP_OPTIONS[0].value);
  });

  it('keeps a retained non-preset early join rather than coercing it back to the default', () => {
    // The 45-minute chip only exists because the loaded meeting holds 45 (see `initEarlyJoinOptions`).
    // Clearing it used to save as `DEFAULT_EARLY_JOIN_TIME`, so the organizer's stored window was lost
    // to a click that looked like a no-op.
    const retained = 45;
    formService.meeting.set({ early_join_time_minutes: retained } as Meeting);
    control('early_join_time_minutes')?.setValue(retained);

    clickChip('composer-early-join-chips', `${retained} min`);

    expect(control('early_join_time_minutes')?.value).toBe(retained);
  });
});

/**
 * Covers Start date hydration and minDate() for an edited recurring series (GH-4944). The real
 * bug: editing the entire series showed a blank Start date with every day in the picker greyed
 * out, because the form hydrated from the series' original (and often long-past) start_time
 * instead of the next upcoming occurrence -- unlike PCC, which shows the next occurrence. The
 * fix prefers meeting.next_occurrence_start_time (see getUpcomingMeetingStartTime()), falling
 * back to start_time once no future occurrence remains; minDate()'s past-date allowance (mirroring
 * editModeDateTimeValidator()'s existing allowance) covers exactly that fallback case.
 */
describe('ComposerDateScheduleComponent — Start date hydration and minDate (GH-4944)', () => {
  let fixture: ComponentFixture<ComposerDateScheduleComponent>;
  let formService: MeetingComposerFormService;
  let getMeeting: ReturnType<typeof vi.fn>;

  const mountEditing = async (meeting: Partial<Meeting>): Promise<void> => {
    getMeeting = vi.fn().mockReturnValue(
      of({
        id: 'meeting-1',
        title: 'Weekly sync',
        organizer: true,
        timezone: 'UTC',
        duration: 30,
        ...meeting,
      } as Meeting)
    );

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting,
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });
    TestBed.overrideComponent(ComposerDateScheduleComponent, { set: { template: '', imports: [] } });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    fixture = TestBed.createComponent(ComposerDateScheduleComponent);
    fixture.componentRef.setInput('form', formService.form());
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('uses the next upcoming occurrence, not the series origin, when editing the entire series', async () => {
    await mountEditing({
      start_time: '2025-05-27T16:45:00Z', // the series' original, long-past start
      next_occurrence_start_time: '2026-11-11T20:00:00Z', // the next upcoming Wednesday
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '4' },
    });

    const startDate = formService.form().get('startDate')?.value as Date;
    expect(startDate.getFullYear()).toBe(2026);
    expect(startDate.getMonth()).toBe(10); // November
    expect(startDate.getDate()).toBe(11);
  });

  it('falls back to the series origin once no future occurrence remains', async () => {
    await mountEditing({ start_time: '2025-05-27T16:45:00Z', next_occurrence_start_time: undefined });

    const startDate = formService.form().get('startDate')?.value as Date;
    expect(startDate.getFullYear()).toBe(2025);
    expect(startDate.getMonth()).toBe(4); // May
    expect(startDate.getDate()).toBe(27);
  });

  it('lowers minDate to the edited series’ own start date when it already started in the past', async () => {
    // matches the reporter's case: edited in November, with no next occurrence to prefer instead.
    await mountEditing({ start_time: '2026-07-15T15:00:00Z', next_occurrence_start_time: undefined });

    const minDate = (fixture.componentInstance as any).minDate();
    expect(minDate.getFullYear()).toBe(2026);
    expect(minDate.getMonth()).toBe(6);
    expect(minDate.getDate()).toBe(15);
  });

  it('keeps minDate at yesterday when the edited meeting starts in the future', async () => {
    const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await mountEditing({ start_time: future.toISOString(), next_occurrence_start_time: undefined });

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);

    expect((fixture.componentInstance as any).minDate().getTime()).toBe(yesterday.getTime());
  });
});

/**
 * Covers the GH-6472 follow-up: a hydration patch that lands while this section is already mounted
 * (`MeetingComposerContext.section` routing straight to `'date-schedule'`) must still flip `isRecurring`
 * — and the derived cadence/timezone/custom-recurrence signals behind it — because `isRecurring` is a
 * plain signal set from `formService.meeting()`, not a `controlValueSignal` the patch's `{ emitEvent:
 * false }` would leave stale.
 */
describe('ComposerDateScheduleComponent — recurring UI re-sync on hydration while mounted (GH-6472)', () => {
  let fixture: ComponentFixture<ComposerDateScheduleComponent>;
  let component: ComposerDateScheduleComponent;
  let formService: MeetingComposerFormService;

  const mountThenHydrate = async (meeting: Partial<Meeting>): Promise<void> => {
    const meeting$ = new Subject<Meeting>();
    const getMeeting = vi.fn().mockReturnValue(meeting$);

    TestBed.configureTestingModule({
      providers: [
        MeetingComposerFormService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: {} },
        { provide: ProjectContextService, useValue: { activeContextUid: () => null } },
        {
          provide: MeetingService,
          useValue: {
            getMeeting,
            getMeetingAttachments: vi.fn().mockReturnValue(of([])),
            getMeetingRegistrants: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });
    TestBed.overrideComponent(ComposerDateScheduleComponent, { set: { template: '', imports: [] } });

    formService = TestBed.inject(MeetingComposerFormService);
    formService.initialize({ mode: 'edit', meetingUid: 'meeting-1' });

    // Mount while the meeting is still unresolved, the "already mounted" case the bug report hit.
    fixture = TestBed.createComponent(ComposerDateScheduleComponent);
    fixture.componentRef.setInput('form', formService.form());
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component['isRecurring']()).toBe(false);

    meeting$.next({
      id: 'meeting-1',
      organizer: true,
      timezone: 'America/New_York',
      duration: 30,
      ...meeting,
    } as Meeting);
    meeting$.complete();
    await fixture.whenStable();
  };

  it('flips isRecurring to true once a recurring meeting hydrates into an already-mounted section', async () => {
    await mountThenHydrate({
      start_time: '2026-12-07T20:00:00Z',
      recurrence: { type: 2, repeat_interval: 1, weekly_days: '2' },
    });

    expect(component['isRecurring']()).toBe(true);
    expect(component['cadenceOptions']().length).toBeGreaterThan(0);
  });

  it('keeps isRecurring false for a non-recurring meeting hydrating into an already-mounted section', async () => {
    await mountThenHydrate({ start_time: '2026-12-07T20:00:00Z', recurrence: undefined });

    expect(component['isRecurring']()).toBe(false);
  });
});
