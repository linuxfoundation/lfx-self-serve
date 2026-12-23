// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { TravelFundExpenses } from '@lfx-one/shared/interfaces';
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

/** State-only tests: the real component's logic with no template to compile or render (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-travel-expenses-form-state', template: '' })
class TravelExpensesFormStateComponent extends TravelExpensesFormComponent {}

async function createState(initialValue: TravelFundExpenses | null): Promise<TravelExpensesFormStateComponent> {
  await TestBed.configureTestingModule({ imports: [TravelExpensesFormStateComponent] }).compileComponents();
  const fixture = TestBed.createComponent(TravelExpensesFormStateComponent);
  fixture.componentRef.setInput('initialValue', initialValue);
  fixture.detectChanges();
  return fixture.componentInstance;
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

  describe('restoring after connecting GitHub', () => {
    it('puts back the saved costs and notes, and the total they add up to', async () => {
      const form = await createState({
        airfareCost: 120,
        airfareNotes: 'Return flight',
        hotelCost: 300,
        hotelNotes: 'Two nights',
        groundTransportCost: 15.5,
        groundTransportNotes: '',
        estimatedTotal: 435.5,
      });

      expect(form.form.getRawValue()).toEqual({
        airfareCost: '120',
        airfareNotes: 'Return flight',
        hotelCost: '300',
        hotelNotes: 'Two nights',
        groundTransportCost: '15.5',
        groundTransportNotes: '',
      });
      expect(form.estimatedTotal()).toBe(435.5);
    });

    it('treats a missing cost (a NaN saved as null) as zero', async () => {
      const form = await createState({ airfareCost: null, hotelCost: 80 } as unknown as TravelFundExpenses);

      expect(form.form.getRawValue()).toMatchObject({ airfareCost: '0', hotelCost: '80', groundTransportCost: '0', airfareNotes: '' });
      expect(form.estimatedTotal()).toBe(80);
    });

    it('keeps the defaults for a fresh application', async () => {
      const form = await createState(null);

      expect(form.form.getRawValue()).toMatchObject({ airfareCost: '0', hotelCost: '0', groundTransportCost: '0' });
    });
  });
});
