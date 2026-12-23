// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EventsService } from '@app/shared/services/events.service';
import { UserService } from '@app/shared/services/user.service';
import {
  MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
  MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
  SALESFORCE_ID_NOT_FOUND_ERROR,
  TRAVEL_FUND_EMAIL_NOT_VERIFIED_ON_SUBMIT_MESSAGE,
  TRAVEL_FUND_GITHUB_NOT_LINKED_ON_SUBMIT_MESSAGE,
  TRAVEL_FUND_PENDING_APPLICATION_KEY,
} from '@lfx-one/shared/constants';
import type { MyEvent, TravelFundAboutMe, TravelFundPendingApplication, TravelFundRestoredApplication } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CommunityEventFormComponent } from '../community-event-form/community-event-form.component';
import { TravelExpensesFormComponent } from '../travel-expenses-form/travel-expenses-form.component';
import { TravelFundApplicationDialogComponent } from './travel-fund-application-dialog.component';

const COMMUNITY_EVENT = { id: 'sf-community', name: 'Community Event', isCommunityEvent: true } as MyEvent;

/** State-only tests: the real component's logic with no template to compile or render (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-travel-fund-application-dialog-state', template: '' })
class TravelFundApplicationDialogStateComponent extends TravelFundApplicationDialogComponent {}

function providers(data: Record<string, unknown> = {}, events: MyEvent[] = [], impersonating = false) {
  const travelFundEvents = of({ data: events, total: events.length, offset: 0, pageSize: 12 });
  return [
    provideNoopAnimations(),
    { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
    { provide: DynamicDialogConfig, useValue: { data } },
    {
      provide: EventsService,
      useValue: {
        getTravelFundEvents: vi.fn(() => travelFundEvents),
        getUpcomingCountries: vi.fn(() => of({ data: [] })),
        getTravelFundOnlinePresence: vi.fn(() => of({ githubAccount: null, linkedinHandle: '' })),
        getTravelFundEmails: vi.fn(() => of({ emails: ['applicant@acme-motors.example'] })),
      },
    },
    {
      provide: UserService,
      useValue: {
        user: signal({ sub: 'auth0|applicant' }),
        impersonating: signal(impersonating),
      },
    },
    { provide: MessageService, useValue: { add: vi.fn() } },
    // The About Me step's Company field opens its Add Company dialog through DialogService, which the app provides at the root.
    { provide: DialogService, useValue: { open: vi.fn() } },
  ];
}

async function render(data: Record<string, unknown> = {}, events: MyEvent[] = []) {
  await TestBed.configureTestingModule({ imports: [TravelFundApplicationDialogComponent], providers: providers(data, events) }).compileComponents();

  const fixture = TestBed.createComponent(TravelFundApplicationDialogComponent);
  fixture.detectChanges();
  return fixture;
}

async function createState(
  impersonating = false,
  data: Record<string, unknown> = {},
  events: MyEvent[] = []
): Promise<TravelFundApplicationDialogStateComponent> {
  await TestBed.configureTestingModule({
    imports: [TravelFundApplicationDialogStateComponent],
    providers: providers(data, events, impersonating),
  }).compileComponents();

  return TestBed.createComponent(TravelFundApplicationDialogStateComponent).componentInstance;
}

function communityHost(fixture: Awaited<ReturnType<typeof render>>) {
  return fixture.debugElement.query((el) => el.name === 'lfx-community-event-form');
}

function communityForm(fixture: Awaited<ReturnType<typeof render>>): CommunityEventFormComponent | undefined {
  return communityHost(fixture)?.componentInstance;
}

const RESTORED_EXPENSES = {
  airfareCost: 120,
  airfareNotes: 'Return flight',
  hotelCost: 300,
  hotelNotes: '',
  groundTransportCost: 0,
  groundTransportNotes: '',
  estimatedTotal: 420,
};

interface ConnectState {
  onEventSelected(event: MyEvent | null): void;
  selectedEvent: { set(event: MyEvent): void };
  aboutMeData: { set(aboutMe: TravelFundAboutMe): void };
  expensesReached: { set(reached: boolean): void };
  expensesData: { set(expenses: typeof RESTORED_EXPENSES): void };
}

/** Reopens an application saved on About Me with expenses, applies `arrange`, then connects GitHub (the redirect is stubbed). */
async function connectAfterRestore(arrange: (state: ConnectState) => void = () => undefined): Promise<TravelFundApplicationDialogStateComponent> {
  const event = { ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false };
  const restoredApplication: TravelFundRestoredApplication = {
    application: {
      savedAt: Date.now(),
      ownerSub: 'auth0|applicant',
      eventId: event.id,
      step: 'about-me',
      aboutMe: { firstName: 'Ada' },
      expenses: RESTORED_EXPENSES,
    },
    connectOutcome: 'none',
  };
  const dialog = await createState(false, { restoredApplication }, [event]);
  const state = dialog as unknown as ConnectState;
  state.aboutMeData.set({ firstName: 'Ada' } as TravelFundAboutMe);
  arrange(state);
  vi.stubGlobal(
    'window',
    new Proxy(window, {
      get: (target, property) => {
        if (property === 'location') return { href: '' };
        const value = Reflect.get(target, property);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    })
  );

  dialog.onConnectGithub();
  return dialog;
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

  it("routes the event picker's choice through onEventSelected, which clears Expenses on a switch", async () => {
    const fixture = await render();
    const dialog = fixture.componentInstance;
    const state = dialog as unknown as { expensesReached: { set(reached: boolean): void; (): boolean } };
    dialog.onEventSelected({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.expensesReached.set(true);
    fixture.detectChanges();

    fixture.debugElement.query((el) => el.name === 'lfx-event-selection').triggerEventHandler('selectedEventChange', { ...COMMUNITY_EVENT, id: 'sf-2' });

    expect(state.expensesReached()).toBe(false);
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

  it('sends the applicant back to About Me to reconnect when the server no longer finds the GitHub account', async () => {
    const dialog = await createState();
    const state = dialog as unknown as {
      selectedEvent: { set(event: MyEvent): void };
      aboutMeData: { set(aboutMe: TravelFundAboutMe): void };
      step: { set(step: string): void; (): string };
      submitting(): boolean;
    };
    const eventsService = TestBed.inject(EventsService) as unknown as { submitTravelFundApplication: ReturnType<typeof vi.fn> };
    eventsService.submitTravelFundApplication = vi.fn(() =>
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: 'GITHUB_ACCOUNT_NOT_LINKED', message: 'not linked' } }))
    );
    const messageService = TestBed.inject(MessageService) as unknown as { add: ReturnType<typeof vi.fn> };
    // No template here, so stand in for the mounted About Me form to see that its GitHub card is read again.
    const reloadOnlinePresence = vi.fn();
    (dialog as unknown as { aboutMeForm: () => { reloadOnlinePresence: () => void } }).aboutMeForm = () => ({ reloadOnlinePresence });
    state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.aboutMeData.set({} as TravelFundAboutMe);
    state.step.set('expenses');

    dialog.onSubmitApplication();

    expect(reloadOnlinePresence).toHaveBeenCalledOnce();
    expect(messageService.add).toHaveBeenCalledOnce();
    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: TRAVEL_FUND_GITHUB_NOT_LINKED_ON_SUBMIT_MESSAGE }));
    expect(state.step()).toBe('about-me');
    expect(state.submitting()).toBe(false);
  });

  it('sends the applicant back to About Me to choose again when the server refuses the email', async () => {
    const dialog = await createState();
    const state = dialog as unknown as {
      selectedEvent: { set(event: MyEvent): void };
      aboutMeData: { set(aboutMe: TravelFundAboutMe): void };
      step: { set(step: string): void; (): string };
      submitting(): boolean;
    };
    const eventsService = TestBed.inject(EventsService) as unknown as { submitTravelFundApplication: ReturnType<typeof vi.fn> };
    eventsService.submitTravelFundApplication = vi.fn(() =>
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: 'TRAVEL_FUND_EMAIL_NOT_VERIFIED', message: 'not verified' } }))
    );
    const messageService = TestBed.inject(MessageService) as unknown as { add: ReturnType<typeof vi.fn> };
    // No template here, so stand in for the mounted About Me form to see that its email list is read again.
    const reloadEmails = vi.fn();
    (dialog as unknown as { aboutMeForm: () => { reloadEmails: () => void } }).aboutMeForm = () => ({ reloadEmails });
    state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.aboutMeData.set({} as TravelFundAboutMe);
    state.step.set('expenses');

    dialog.onSubmitApplication();

    expect(reloadEmails).toHaveBeenCalledOnce();
    expect(messageService.add).toHaveBeenCalledOnce();
    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: TRAVEL_FUND_EMAIL_NOT_VERIFIED_ON_SUBMIT_MESSAGE }));
    expect(state.step()).toBe('about-me');
    expect(state.submitting()).toBe(false);
  });

  it('submits without a client-side Salesforce ID, which only the server resolves (#6983)', async () => {
    const dialog = await createState();
    const state = dialog as unknown as { selectedEvent: { set(event: MyEvent): void }; aboutMeData: { set(aboutMe: TravelFundAboutMe): void } };
    const eventsService = TestBed.inject(EventsService) as unknown as { submitTravelFundApplication: ReturnType<typeof vi.fn> };
    eventsService.submitTravelFundApplication = vi.fn(() => of({ success: true }));
    state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.aboutMeData.set({} as TravelFundAboutMe);

    dialog.onSubmitApplication();

    expect(eventsService.submitTravelFundApplication).toHaveBeenCalledOnce();
    expect(eventsService.submitTravelFundApplication.mock.calls[0][0]).not.toHaveProperty('userId');
  });

  it('raises the sticky Contact Support toast when the server finds no Salesforce ID (#6983)', async () => {
    const dialog = await createState();
    const state = dialog as unknown as {
      selectedEvent: { set(event: MyEvent): void };
      aboutMeData: { set(aboutMe: TravelFundAboutMe): void };
      step: { set(step: string): void; (): string };
      submitting(): boolean;
    };
    const eventsService = TestBed.inject(EventsService) as unknown as { submitTravelFundApplication: ReturnType<typeof vi.fn> };
    eventsService.submitTravelFundApplication = vi.fn(() =>
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: SALESFORCE_ID_NOT_FOUND_ERROR, message: 'no id' } }))
    );
    const messageService = TestBed.inject(MessageService) as unknown as { add: ReturnType<typeof vi.fn> };
    state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.aboutMeData.set({} as TravelFundAboutMe);
    state.step.set('expenses');

    dialog.onSubmitApplication();

    expect(messageService.add).toHaveBeenCalledOnce();
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        key: MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
        severity: 'error',
        detail: MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
        data: { showSupport: true },
        sticky: true,
      })
    );
    expect(state.step()).toBe('expenses');
    expect(state.submitting()).toBe(false);
  });

  it('does not submit while impersonating', async () => {
    const dialog = await createState(true);
    const state = dialog as unknown as { selectedEvent: { set(event: MyEvent): void }; aboutMeData: { set(aboutMe: TravelFundAboutMe): void } };
    const eventsService = TestBed.inject(EventsService) as unknown as { submitTravelFundApplication: ReturnType<typeof vi.fn> };
    eventsService.submitTravelFundApplication = vi.fn();
    state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
    state.aboutMeData.set({} as TravelFundAboutMe);

    dialog.onSubmitApplication();

    expect(eventsService.submitTravelFundApplication).not.toHaveBeenCalled();
  });

  describe('connecting GitHub', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      sessionStorage.clear();
    });

    it('saves the application, then leaves for the GitHub sign-in', async () => {
      const fixture = await render();
      const dialog = fixture.componentInstance;
      (dialog as unknown as { selectedEvent: { set(event: MyEvent): void } }).selectedEvent.set(COMMUNITY_EVENT);
      dialog.onNextStep();
      dialog.onNextStep();
      fixture.detectChanges();
      communityForm(fixture)?.form.patchValue({ name: 'Example Meetup' });
      const location = { href: '' };
      vi.stubGlobal(
        'window',
        new Proxy(window, {
          get: (target, property) => {
            if (property === 'location') return location;
            const value = Reflect.get(target, property);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        })
      );

      dialog.onConnectGithub();

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved).toMatchObject({ ownerSub: 'auth0|applicant', eventId: COMMUNITY_EVENT.id, step: 'about-me', communityEvent: { name: 'Example Meetup' } });
      expect(saved.expenses).toBeUndefined();
      // The chosen email is kept; the underrepresented-group answers, the "Other" description included, are not.
      expect(saved.aboutMe.email).toBe('applicant@acme-motors.example');
      expect(saved.aboutMe).not.toHaveProperty('isLgbtqia');
      expect(saved.aboutMe).not.toHaveProperty('diversityOtherDescription');
      expect(location.href).toBe('/api/profile/identities/social/connect?provider=github&returnTo=%2Fevents');
    });

    it('keeps the expenses restored on About Me when the applicant connects GitHub again', async () => {
      await connectAfterRestore();

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved).toMatchObject({ eventId: 'sf-1', step: 'about-me', expenses: RESTORED_EXPENSES });
    });

    it("doesn't carry the restored expenses over to a different event", async () => {
      const dialog = await connectAfterRestore((state) => state.selectedEvent.set({ ...COMMUNITY_EVENT, id: 'sf-2', isCommunityEvent: false }));

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved).toMatchObject({ eventId: 'sf-2' });
      expect(saved.expenses).toBeUndefined();
      expect((dialog as unknown as { restoredExpenses(): unknown }).restoredExpenses()).toBeNull();
    });

    it("clears the Expenses step when the applicant switches to another event, so its costs don't follow", async () => {
      const dialog = await connectAfterRestore((state) => {
        state.expensesReached.set(true);
        state.expensesData.set({ ...RESTORED_EXPENSES, airfareCost: 250, estimatedTotal: 550 });
        state.onEventSelected({ ...COMMUNITY_EVENT, id: 'sf-2', isCommunityEvent: false });
      });
      const state = dialog as unknown as { expensesReached(): boolean; expensesData(): unknown };

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved).toMatchObject({ eventId: 'sf-2' });
      expect(saved.expenses).toBeUndefined();
      expect(state.expensesReached()).toBe(false);
      expect(state.expensesData()).toBeNull();
    });

    it('brings the restored costs back when the applicant switches back to the event they were saved for', async () => {
      await connectAfterRestore((state) => {
        state.onEventSelected({ ...COMMUNITY_EVENT, id: 'sf-2', isCommunityEvent: false });
        // Expenses opened for the other event starts at zero.
        state.expensesReached.set(true);
        state.expensesData.set({ ...RESTORED_EXPENSES, airfareCost: 0, hotelCost: 0, estimatedTotal: 0 });
        state.onEventSelected({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
      });

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved).toMatchObject({ eventId: 'sf-1', expenses: RESTORED_EXPENSES });
    });

    it('keeps the entered expenses when the same event is picked again', async () => {
      const edited = { ...RESTORED_EXPENSES, airfareCost: 250, estimatedTotal: 550 };
      await connectAfterRestore((state) => {
        state.expensesReached.set(true);
        state.expensesData.set(edited);
        state.onEventSelected({ ...COMMUNITY_EVENT, id: 'sf-1', isCommunityEvent: false });
      });

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved.expenses).toEqual(edited);
    });

    it('saves the edited expenses, not the restored copy, once the applicant has reached Expenses again', async () => {
      const edited = { ...RESTORED_EXPENSES, airfareCost: 250, estimatedTotal: 550 };
      await connectAfterRestore((state) => {
        state.expensesReached.set(true);
        state.expensesData.set(edited);
      });

      const saved = JSON.parse(sessionStorage.getItem(TRAVEL_FUND_PENDING_APPLICATION_KEY) ?? 'null') as TravelFundPendingApplication;
      expect(saved.expenses).toEqual(edited);
    });
  });

  describe('reopening after connecting GitHub', () => {
    const restored: TravelFundRestoredApplication = {
      application: {
        savedAt: Date.now(),
        ownerSub: 'auth0|applicant',
        eventId: COMMUNITY_EVENT.id,
        step: 'about-me',
        aboutMe: { firstName: 'Ada', citizenshipCountry: 'Example Country', accommodationNumberOfNights: 2 } as TravelFundAboutMe,
        communityEvent: {
          name: 'Example Meetup',
          country: 'Example Country',
          address: '1 Example Street',
          city: 'Example City',
          state: 'Example State',
          zip: '00000',
          startDate: '2099-03-01',
          endDate: '2099-03-02',
        },
      },
      connectOutcome: 'failed',
    };

    it('reopens on the saved event and step with the saved answers', async () => {
      const fixture = await render({ restoredApplication: restored }, [COMMUNITY_EVENT]);
      fixture.detectChanges();
      const dialog = fixture.componentInstance as unknown as { step(): string; selectedEvent(): MyEvent | null };

      expect(dialog.step()).toBe('about-me');
      expect(dialog.selectedEvent()).toEqual(COMMUNITY_EVENT);
      expect(communityForm(fixture)?.form.getRawValue().name).toBe('Example Meetup');
      const aboutMe = fixture.debugElement.query((el) => el.name === 'lfx-about-me-form').componentInstance as {
        form: { getRawValue(): TravelFundAboutMe };
        githubConnectOutcome(): string;
      };
      expect(aboutMe.form.getRawValue()).toMatchObject({ firstName: 'Ada', citizenshipCountry: 'Example Country' });
      expect(aboutMe.githubConnectOutcome()).toBe('failed');
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="about-me-github-error"]')?.textContent).toContain(
        "Couldn't connect GitHub. Please try again."
      );
    });

    it('reopens on the Expenses step with the saved costs and notes', async () => {
      const expenses = {
        airfareCost: 120,
        airfareNotes: 'Return flight',
        hotelCost: 300,
        hotelNotes: '',
        groundTransportCost: 0,
        groundTransportNotes: '',
        estimatedTotal: 420,
      };
      const fixture = await render({ restoredApplication: { ...restored, application: { ...restored.application, step: 'expenses', expenses } } }, [
        COMMUNITY_EVENT,
      ]);
      fixture.detectChanges();
      const dialog = fixture.componentInstance as unknown as { step(): string };
      const expensesForm = fixture.debugElement.query((el) => el.name === 'lfx-travel-expenses-form')?.componentInstance as
        | TravelExpensesFormComponent
        | undefined;

      expect(dialog.step()).toBe('expenses');
      expect(expensesForm?.form.getRawValue()).toMatchObject({ airfareCost: '120', airfareNotes: 'Return flight', hotelCost: '300' });
    });

    it('says so and starts over when the saved event is no longer open', async () => {
      const dialog = await createState(false, { restoredApplication: restored }, []);
      const state = dialog as unknown as { step(): string };
      const messageService = TestBed.inject(MessageService) as unknown as { add: ReturnType<typeof vi.fn> };

      expect(state.step()).toBe('select-event');
      expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Application not restored' }));
      // Answers saved for that event must not carry over to whichever event the applicant picks instead.
      const initial = dialog as unknown as { initialAboutMe(): unknown; initialCommunityEvent(): unknown; initialExpenses(): unknown };
      expect(initial.initialAboutMe()).toBeNull();
      expect(initial.initialCommunityEvent()).toBeNull();
      expect(initial.initialExpenses()).toBeNull();
    });
  });
});
