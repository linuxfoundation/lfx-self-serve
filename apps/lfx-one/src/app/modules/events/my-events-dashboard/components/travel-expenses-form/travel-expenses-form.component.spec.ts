// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { describe, expect, it } from 'vitest';

import { TravelExpensesFormComponent } from './travel-expenses-form.component';

async function descriptionFor(isCncfEvent: boolean): Promise<string> {
  await TestBed.configureTestingModule({ imports: [TravelExpensesFormComponent], providers: [provideNoopAnimations()] }).compileComponents();
  const fixture = TestBed.createComponent(TravelExpensesFormComponent);
  fixture.componentRef.setInput('isCncfEvent', isCncfEvent);
  fixture.detectChanges();
  const description = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="travel-expenses-description"]');
  return description?.textContent?.trim() ?? '';
}

describe('TravelExpensesFormComponent', () => {
  it('lists the CNCF eligible expenses for a CNCF event', async () => {
    expect(await descriptionFor(true)).toBe(
      'Applicable expenses include airfare, accommodations, visa fee, ground transportation to and from the airport only.'
    );
  });

  it('keeps the generic description for any other event', async () => {
    expect(await descriptionFor(false)).toBe('Provide your best estimates for each category. All amounts in USD.');
  });
});
