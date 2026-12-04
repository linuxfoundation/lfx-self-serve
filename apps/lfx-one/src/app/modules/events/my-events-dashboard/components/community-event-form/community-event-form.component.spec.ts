// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { TravelFundCommunityEvent } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { CommunityEventFormComponent } from './community-event-form.component';

async function render() {
  await TestBed.configureTestingModule({
    imports: [CommunityEventFormComponent],
    providers: [provideNoopAnimations()],
  }).compileComponents();

  const fixture = TestBed.createComponent(CommunityEventFormComponent);
  const validity: boolean[] = [];
  const values: TravelFundCommunityEvent[] = [];
  fixture.componentInstance.formValidityChange.subscribe((valid) => validity.push(valid));
  fixture.componentInstance.formChange.subscribe((value) => values.push(value));
  fixture.detectChanges();
  return { component: fixture.componentInstance, validity, values };
}

const DETAILS = {
  name: 'Example Meetup',
  country: 'Example Country',
  address: '1 Example Street',
  city: 'Example City',
  state: 'Example State',
  zip: '00000',
};

describe('CommunityEventFormComponent', () => {
  it('stays invalid until every field is filled', async () => {
    const { component, validity } = await render();

    component.form.patchValue({ ...DETAILS, startDate: new Date(2099, 2, 1) });

    expect(component.form.valid).toBe(false);
    expect(validity.at(-1)).toBe(false);
  });

  it('emits local calendar dates as YYYY-MM-DD once complete', async () => {
    const { component, validity, values } = await render();

    component.form.patchValue({ ...DETAILS, startDate: new Date(2099, 2, 1), endDate: new Date(2099, 2, 3) });

    expect(validity.at(-1)).toBe(true);
    expect(values.at(-1)).toEqual({ ...DETAILS, startDate: '2099-03-01', endDate: '2099-03-03' });
  });

  it('treats whitespace-only text as missing', async () => {
    const { component } = await render();

    component.form.patchValue({ ...DETAILS, city: '   ', startDate: new Date(2099, 2, 1), endDate: new Date(2099, 2, 3) });

    expect(component.form.get('city')?.hasError('required')).toBe(true);
    expect(component.form.valid).toBe(false);
  });

  it('rejects an end date before the start date', async () => {
    const { component } = await render();

    component.form.patchValue({ ...DETAILS, startDate: new Date(2099, 2, 3), endDate: new Date(2099, 2, 1) });

    expect(component.form.hasError('endBeforeStart')).toBe(true);
    expect(component.form.valid).toBe(false);
  });

  it('only offers start dates after today', async () => {
    const { component } = await render();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    expect(component.minDate.getTime()).toBeGreaterThan(today.getTime());
  });

  it('rejects a typed start date of today', async () => {
    const { component } = await render();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    component.form.patchValue({ ...DETAILS, startDate: today, endDate: new Date(2099, 2, 3) });

    expect(component.form.get('startDate')?.hasError('notAfterToday')).toBe(true);
    expect(component.form.valid).toBe(false);
  });
});
