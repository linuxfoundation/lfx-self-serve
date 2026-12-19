// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  GOOGLE_SCHEDULE_UPDATE_START_FIELD_LABEL,
  GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE,
  LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE,
  REDDIT_SCHEDULE_UPDATE_FIELD_LABEL,
  REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE,
} from '@lfx-one/shared/constants';
import { LinkedInScheduleUpdateChange } from '@lfx-one/shared/interfaces';
import { campaignScheduleEarliestEndDate, linkedInScheduleUpdateTodayUtc } from '@lfx-one/shared/utils';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { LinkedInEndDateFormComponent } from './linkedin-end-date-form.component';

// Wiring only: the date rules are table rows in `campaign-linkedin-schedule-update.utils.spec.ts` and
// `campaign-schedule-update.utils.spec.ts`.
describe('LinkedInEndDateFormComponent', () => {
  let fixture: ComponentFixture<LinkedInEndDateFormComponent>;
  let submitted: Mock;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [LinkedInEndDateFormComponent], providers: [provideNoopAnimations()] }).compileComponents();
    fixture = TestBed.createComponent(LinkedInEndDateFormComponent);
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    submitted = vi.fn();
    fixture.componentInstance.submitEndDate.subscribe((change: LinkedInScheduleUpdateChange) => submitted(change));
    fixture.detectChanges();
  });

  const q = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  function enterAndSubmit(value: string): void {
    const input = q('optimization-campaign-li-end-date-input-c-1') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    q('optimization-campaign-li-end-date-form-c-1')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  it('emits a valid end date, and refuses a past one with its reason', () => {
    enterAndSubmit('2099-03-31');
    expect(submitted).toHaveBeenCalledWith({ endDate: '2099-03-31' });

    submitted.mockClear();
    enterAndSubmit('2020-01-01');
    expect(submitted).not.toHaveBeenCalled();
    expect(q('optimization-campaign-li-end-date-error-c-1')!.textContent).toContain(LINKEDIN_SCHEDULE_UPDATE_PAST_MESSAGE);

    // Picking another date takes the refusal of the old one with it.
    const input = q('optimization-campaign-li-end-date-input-c-1') as HTMLInputElement;
    input.value = '2099-04-01';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(q('optimization-campaign-li-end-date-error-c-1')).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBeNull();

    // The same past date, as the retry of an unconfirmed change the parent kept, goes through for campaign-service to repair.
    fixture.componentRef.setInput('retryEndDate', '2020-01-01');
    fixture.detectChanges();
    enterAndSubmit('2020-01-01');
    expect(submitted).toHaveBeenCalledWith({ endDate: '2020-01-01' });

    // The picker offers no past day, so the retry is also its own button, which sends the kept date as is.
    submitted.mockClear();
    (q('optimization-campaign-li-end-date-retry-c-1')!.querySelector('button') as HTMLButtonElement).click();
    expect(submitted).toHaveBeenCalledWith({ endDate: '2020-01-01' });

    // Retry carries the advice to check LinkedIn, unless the shown outcome already gives it.
    expect(q('optimization-campaign-li-end-date-retry-advice-c-1')!.textContent).toContain(LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE);
    const retryButton = (): HTMLButtonElement => q('optimization-campaign-li-end-date-retry-c-1')!.querySelector('button') as HTMLButtonElement;
    expect(retryButton().getAttribute('aria-describedby')).toBe('campaign-li-end-date-retry-advice-c-1');
    // Its accessible name starts with the visible label, so voice control can say "Retry 2020-01-01" (#7478).
    expect(retryButton().getAttribute('aria-label')).toBe('Retry 2020-01-01, the unconfirmed end date for KubeCon EU');
    fixture.componentRef.setInput('outcome', { state: 'unconfirmed', message: `Not confirmed. ${LINKEDIN_SCHEDULE_UPDATE_VERIFY_ADVICE}` });
    fixture.detectChanges();
    expect(q('optimization-campaign-li-end-date-retry-advice-c-1')).toBeNull();
    expect(retryButton().getAttribute('aria-describedby')).toBe('campaign-li-end-date-outcome-c-1');
  });

  it("takes Reddit's label, earliest date and refusal from the platform input", () => {
    fixture.componentRef.setInput('platform', 'reddit-ads');
    fixture.detectChanges();
    const input = q('optimization-campaign-rd-end-date-input-c-1') as HTMLInputElement;
    const today = linkedInScheduleUpdateTodayUtc(new Date());
    expect(input.min).toBe(campaignScheduleEarliestEndDate('reddit-ads', today));
    expect((fixture.nativeElement as HTMLElement).querySelector(`label[for="${input.id}"]`)!.textContent).toContain(REDDIT_SCHEDULE_UPDATE_FIELD_LABEL);

    input.value = today;
    input.dispatchEvent(new Event('input'));
    q('optimization-campaign-rd-end-date-form-c-1')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(submitted).not.toHaveBeenCalled();
    expect(q('optimization-campaign-rd-end-date-error-c-1')!.textContent).toContain(REDDIT_SCHEDULE_UPDATE_PAST_MESSAGE);
  });

  it('offers a start date only on Google Ads, sends it beside the end, refuses a past one, and re-sends it on retry', () => {
    expect(q('optimization-campaign-li-start-date-input-c-1')).toBeNull();
    fixture.componentRef.setInput('platform', 'google-ads');
    fixture.detectChanges();
    const start = q('optimization-campaign-gg-start-date-input-c-1') as HTMLInputElement;
    expect((fixture.nativeElement as HTMLElement).querySelector(`label[for="${start.id}"]`)!.textContent).toContain(GOOGLE_SCHEDULE_UPDATE_START_FIELD_LABEL);
    const end = q('optimization-campaign-gg-end-date-input-c-1') as HTMLInputElement;
    const submit = (startValue: string): void => {
      start.value = startValue;
      start.dispatchEvent(new Event('input'));
      end.value = '2099-03-31';
      end.dispatchEvent(new Event('input'));
      q('optimization-campaign-gg-end-date-form-c-1')!.dispatchEvent(new Event('submit'));
      fixture.detectChanges();
    };

    submit('');
    expect(submitted).toHaveBeenLastCalledWith({ endDate: '2099-03-31' });
    submit('2099-03-01');
    expect(submitted).toHaveBeenLastCalledWith({ endDate: '2099-03-31', startDate: '2099-03-01' });

    submitted.mockClear();
    submit('2020-01-01');
    expect(submitted).not.toHaveBeenCalled();
    expect(q('optimization-campaign-gg-start-date-error-c-1')!.textContent).toContain(GOOGLE_SCHEDULE_UPDATE_START_PAST_MESSAGE);

    fixture.componentRef.setInput('retryEndDate', '2099-03-31');
    fixture.componentRef.setInput('retryStartDate', '2099-03-01');
    fixture.detectChanges();
    const retry = q('optimization-campaign-gg-end-date-retry-c-1')!.querySelector('button') as HTMLButtonElement;
    expect(retry.getAttribute('aria-label')).toBe('Retry 2099-03-01 to 2099-03-31, the unconfirmed dates for KubeCon EU');
    retry.click();
    expect(submitted).toHaveBeenCalledWith({ endDate: '2099-03-31', startDate: '2099-03-01' });
  });

  it("shows the parent's failed outcome and blocks a save while blocked", () => {
    fixture.componentRef.setInput('outcome', { state: 'failed', message: 'The campaign is ARCHIVED on LinkedIn.' });
    fixture.componentRef.setInput('blockedReason', 'busy');
    fixture.detectChanges();

    enterAndSubmit('2099-03-31');

    expect(submitted).not.toHaveBeenCalled();
    expect(q('optimization-campaign-li-end-date-outcome-c-1')!.textContent).toContain('ARCHIVED');
  });
});
