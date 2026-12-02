// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { UserService } from '@app/shared/services/user.service';
import type { MyEvent } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CommunityEventFormComponent } from '../community-event-form/community-event-form.component';
import { TravelFundApplicationDialogComponent } from './travel-fund-application-dialog.component';

const COMMUNITY_EVENT = { id: 'sf-community', name: 'Community Event', isCommunityEvent: true } as MyEvent;

async function render() {
  const empty = of({ data: [], total: 0, offset: 0, pageSize: 12 });
  await TestBed.configureTestingModule({
    imports: [TravelFundApplicationDialogComponent],
    providers: [
      provideNoopAnimations(),
      { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
      { provide: DynamicDialogConfig, useValue: { data: {} } },
      { provide: EventsService, useValue: { getTravelFundEvents: vi.fn(() => empty), getUpcomingCountries: vi.fn(() => of({ data: [] })) } },
      { provide: UserService, useValue: { user: signal(null), apiGatewayUserId: signal('sfid-1') } },
      { provide: MessageService, useValue: { add: vi.fn() } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(TravelFundApplicationDialogComponent);
  fixture.detectChanges();
  return fixture;
}

function communityForm(fixture: Awaited<ReturnType<typeof render>>): CommunityEventFormComponent | undefined {
  return fixture.debugElement.query((el) => el.componentInstance instanceof CommunityEventFormComponent)?.componentInstance;
}

describe('TravelFundApplicationDialogComponent', () => {
  it('keeps the community event details after going back from Expenses', async () => {
    const fixture = await render();
    const dialog = fixture.componentInstance;
    (dialog as unknown as { selectedEvent: { set(event: MyEvent): void } }).selectedEvent.set(COMMUNITY_EVENT);

    dialog.onNextStep(); // terms
    dialog.onNextStep(); // about-me
    fixture.detectChanges();
    const form = communityForm(fixture);
    form?.form.patchValue({ name: 'Example Meetup', city: 'Example City' });

    dialog.onNextStep(); // expenses
    fixture.detectChanges();
    dialog.onPreviousStep(); // about-me
    fixture.detectChanges();

    expect(communityForm(fixture)).toBe(form);
    expect(communityForm(fixture)?.form.getRawValue()).toMatchObject({ name: 'Example Meetup', city: 'Example City' });
  });

  it('shows the community event section only for the community event', async () => {
    const fixture = await render();
    const dialog = fixture.componentInstance;
    (dialog as unknown as { selectedEvent: { set(event: MyEvent): void } }).selectedEvent.set({ ...COMMUNITY_EVENT, isCommunityEvent: false });

    dialog.onNextStep();
    dialog.onNextStep();
    fixture.detectChanges();

    expect(communityForm(fixture)).toBeUndefined();
  });
});
