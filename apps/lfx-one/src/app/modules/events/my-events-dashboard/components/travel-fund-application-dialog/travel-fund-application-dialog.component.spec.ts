// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { UserService } from '@app/shared/services/user.service';
import type { MyEvent, TravelFundAboutMe } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { CommunityEventFormComponent } from '../community-event-form/community-event-form.component';
import { TravelFundApplicationDialogComponent } from './travel-fund-application-dialog.component';

const COMMUNITY_EVENT = { id: 'sf-community', name: 'Community Event', isCommunityEvent: true } as MyEvent;

/** State-only tests: the real component's logic with no template to compile or render (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-travel-fund-application-dialog-state', template: '' })
class TravelFundApplicationDialogStateComponent extends TravelFundApplicationDialogComponent {}

function providers() {
  const empty = of({ data: [], total: 0, offset: 0, pageSize: 12 });
  return [
    provideNoopAnimations(),
    { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
    { provide: DynamicDialogConfig, useValue: { data: {} } },
    { provide: EventsService, useValue: { getTravelFundEvents: vi.fn(() => empty), getUpcomingCountries: vi.fn(() => of({ data: [] })) } },
    { provide: UserService, useValue: { user: signal(null), apiGatewayUserId: signal('sfid-1') } },
    { provide: MessageService, useValue: { add: vi.fn() } },
  ];
}

async function render() {
  await TestBed.configureTestingModule({ imports: [TravelFundApplicationDialogComponent], providers: providers() }).compileComponents();

  const fixture = TestBed.createComponent(TravelFundApplicationDialogComponent);
  fixture.detectChanges();
  return fixture;
}

async function createState(): Promise<TravelFundApplicationDialogStateComponent> {
  await TestBed.configureTestingModule({ imports: [TravelFundApplicationDialogStateComponent], providers: providers() }).compileComponents();

  return TestBed.createComponent(TravelFundApplicationDialogStateComponent).componentInstance;
}

function communityHost(fixture: Awaited<ReturnType<typeof render>>) {
  return fixture.debugElement.query((el) => el.name === 'lfx-community-event-form');
}

function communityForm(fixture: Awaited<ReturnType<typeof render>>): CommunityEventFormComponent | undefined {
  return communityHost(fixture)?.componentInstance;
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

  it('hides the community event section for a regular event', async () => {
    const fixture = await render();
    const dialog = fixture.componentInstance;
    (dialog as unknown as { selectedEvent: { set(event: MyEvent): void } }).selectedEvent.set({ ...COMMUNITY_EVENT, isCommunityEvent: false });

    dialog.onNextStep();
    dialog.onNextStep();
    fixture.detectChanges();

    expect(communityHost(fixture)?.classes['hidden']).toBe(true);
  });

  it('keeps the community details in sync after switching events and back', async () => {
    const fixture = await render();
    const dialog = fixture.componentInstance;
    const selected = (dialog as unknown as { selectedEvent: { set(event: MyEvent): void } }).selectedEvent;
    selected.set(COMMUNITY_EVENT);
    dialog.onNextStep();
    dialog.onNextStep();
    fixture.detectChanges();
    const form = communityForm(fixture);
    form?.form.patchValue({ name: 'Example Meetup' });

    dialog.onPreviousStep();
    dialog.onPreviousStep();
    selected.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    selected.set(COMMUNITY_EVENT);
    dialog.onNextStep();
    dialog.onNextStep();
    fixture.detectChanges();

    expect(communityForm(fixture)).toBe(form);
    expect(communityForm(fixture)?.form.getRawValue().name).toBe('Example Meetup');
    expect(communityHost(fixture)?.classes['hidden']).toBeFalsy();
  });

  it('shows an error and re-enables submit when the submit request fails', async () => {
    const dialog = await createState();
    const state = dialog as unknown as {
      selectedEvent: { set(event: MyEvent): void };
      aboutMeData: { set(aboutMe: TravelFundAboutMe): void };
      submitting(): boolean;
      submitted(): boolean;
    };
    const eventsService = TestBed.inject(EventsService) as unknown as { submitTravelFundApplication: ReturnType<typeof vi.fn> };
    eventsService.submitTravelFundApplication = vi.fn(() => throwError(() => new Error('404')));
    const messageService = TestBed.inject(MessageService) as unknown as { add: ReturnType<typeof vi.fn> };
    state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.aboutMeData.set({} as TravelFundAboutMe);

    dialog.onSubmitApplication();

    expect(eventsService.submitTravelFundApplication).toHaveBeenCalledOnce();
    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
    expect(state.submitting()).toBe(false);
    expect(state.submitted()).toBe(false);
  });
});
