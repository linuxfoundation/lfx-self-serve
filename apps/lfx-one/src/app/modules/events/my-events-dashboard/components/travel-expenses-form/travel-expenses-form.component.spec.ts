// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { describe, expect, it } from 'vitest';

import { TravelExpensesFormComponent } from './travel-expenses-form.component';

async function textFor(isCncfEvent: boolean, testId: string): Promise<string> {
  await TestBed.configureTestingModule({ imports: [TravelExpensesFormComponent], providers: [provideNoopAnimations()] }).compileComponents();
  const fixture = TestBed.createComponent(TravelExpensesFormComponent);
  fixture.componentRef.setInput('isCncfEvent', isCncfEvent);
  fixture.detectChanges();
  const element = (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);
  return element?.textContent?.trim() ?? '';
}

const descriptionFor = (isCncfEvent: boolean) => textFor(isCncfEvent, 'travel-expenses-description');
const reminderFor = (isCncfEvent: boolean) => textFor(isCncfEvent, 'travel-expenses-reminder-exclusions');

describe('TravelExpensesFormComponent', () => {
  it('lists the CNCF eligible expenses for a CNCF event', async () => {
    expect(await descriptionFor(true)).toBe(
      'Applicable expenses include airfare, accommodations, visa fee, ground transportation to and from the airport only.'
    );
  });

  it('leaves visa costs out of the CNCF reminder, since CNCF lists the visa fee as applicable', async () => {
    expect(await reminderFor(true)).toBe('Funds may not be used for food, non-airport transportation, or baggage fees.');
  });

  it('keeps visa costs in the reminder for any other event', async () => {
    expect(await reminderFor(false)).toBe('Funds may not be used for food, visa costs, non-airport transportation, or baggage fees.');
  });

  it('keeps the generic description for any other event', async () => {
    expect(await descriptionFor(false)).toBe('Provide your best estimates for each category. All amounts in USD.');
  });
});
