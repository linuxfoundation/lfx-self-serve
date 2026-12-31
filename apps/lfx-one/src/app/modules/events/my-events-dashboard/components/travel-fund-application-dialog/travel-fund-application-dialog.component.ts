// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EventsService } from '@app/shared/services/events.service';
import { UserService } from '@app/shared/services/user.service';
import { ButtonComponent } from '@components/button/button.component';
import { browserSessionStorage } from '@shared/utils/browser-storage.util';
import {
  MyEvent,
  TravelFundAboutMe,
  TravelFundApplication,
  TravelFundCommunityEvent,
  TravelFundExpenses,
  TravelFundGithubConnectOutcome,
  TravelFundRestoredApplication,
  TravelFundStep,
} from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { finalize } from 'rxjs';
import { ApplicationSuccessComponent } from '../application-success/application-success.component';
import { EventSelectionComponent } from '../event-selection/event-selection.component';
import { StepIndicatorComponent } from '../step-indicator/step-indicator.component';
import { TravelFundTermsComponent } from '../travel-fund-terms/travel-fund-terms.component';
import { AboutMeFormComponent } from '../about-me-form/about-me-form.component';
import { CommunityEventFormComponent } from '../community-event-form/community-event-form.component';
import { TravelExpensesFormComponent } from '../travel-expenses-form/travel-expenses-form.component';
import {
  MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
  MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
  SALESFORCE_ID_NOT_FOUND_ERROR,
  TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR,
  TRAVEL_FUND_EMAIL_NOT_VERIFIED_ON_SUBMIT_MESSAGE,
  TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR,
  TRAVEL_FUND_GITHUB_NOT_LINKED_ON_SUBMIT_MESSAGE,
  TRAVEL_FUND_PROJECT_IDS,
  TRAVEL_FUND_STEP_ORDER,
  TRAVEL_FUND_SUBMIT_IMPERSONATING_MESSAGE,
} from '@lfx-one/shared/constants';
import { buildTravelFundGithubConnectUrl, savePendingTravelFundApplication, toPendingAboutMe } from '../../utils/pending-travel-fund-application.util';
import { resolveDeepLinkedEvent$ } from '../../utils/resolve-deep-linked-event.util';

@Component({
  selector: 'lfx-travel-fund-application-dialog',
  imports: [
    ApplicationSuccessComponent,
    ButtonComponent,
    EventSelectionComponent,
    StepIndicatorComponent,
    TravelFundTermsComponent,
    AboutMeFormComponent,
    CommunityEventFormComponent,
    TravelExpensesFormComponent,
    TooltipModule,
  ],
  templateUrl: './travel-fund-application-dialog.component.html',
  styleUrl: './travel-fund-application-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TravelFundApplicationDialogComponent {
  private readonly ref = inject(DynamicDialogRef);
  private readonly config = inject(DynamicDialogConfig);
  private readonly eventsService = inject(EventsService);
  private readonly userService = inject(UserService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly aboutMeForm = viewChild(AboutMeFormComponent);

  /** An application saved before the applicant left to connect GitHub, reopened by My Events on the way back */
  private readonly restored = (this.config.data?.restoredApplication as TravelFundRestoredApplication | null | undefined) ?? null;

  protected step = signal<TravelFundStep>('select-event');
  protected selectedEvent = signal<MyEvent | null>(null);
  protected termsAccepted = signal(false);
  protected aboutMeFormValid = signal(false);
  protected expensesFormValid = signal(true);
  protected aboutMeData = signal<TravelFundAboutMe | null>(null);
  /** The community event needs the applicant's own event details, collected above About Me (as in openprofile). */
  protected readonly isCommunityEvent = computed(() => !!this.selectedEvent()?.isCommunityEvent);
  /** CNCF and PyTorch events ask their own questions in About Me (the server derives the same flags on submit). */
  protected readonly isCncfEvent = computed(() => this.selectedEvent()?.projectId === TRAVEL_FUND_PROJECT_IDS.CNCF);
  protected readonly isPytorchEvent = computed(() => this.selectedEvent()?.projectId === TRAVEL_FUND_PROJECT_IDS.PYTORCH);
  protected communityEventFormValid = signal(false);
  protected communityEventData = signal<TravelFundCommunityEvent | null>(null);
  /** Form steps stay mounted once reached, so going back keeps what the applicant entered. */
  protected readonly aboutMeReached = signal(false);
  protected readonly expensesReached = signal(false);
  protected expensesData = signal<TravelFundExpenses | null>(null);
  protected submitting = signal(false);
  protected submitted = signal(false);
  protected submittedEventName = signal('');
  /** True while resolving a deep-linked `?event=<id>` — gates the select-event step so it doesn't flash before snapping to Terms. */
  protected readonly resolvingDeepLink = signal(false);
  /**
   * Answers the reopened forms start from; null for a fresh application, and cleared when the saved event can't be
   * reopened, so answers given for one event (a CNCF-only funding answer, say) never carry over to another.
   */
  protected readonly initialAboutMe = signal<Partial<TravelFundAboutMe> | null>(this.restored?.application.aboutMe ?? null);
  protected readonly initialCommunityEvent = signal<TravelFundCommunityEvent | null>(this.restored?.application.communityEvent ?? null);
  protected readonly initialExpenses = signal<TravelFundExpenses | null>(this.restored?.application.expenses ?? null);
  /**
   * The restored expenses, only while the event they were saved for is still selected. Unlike About Me, the Expenses
   * form first mounts after a reopen, so without this an applicant who switches events would start from (and save,
   * on a repeat GitHub connect) the previous event's costs.
   */
  protected readonly restoredExpenses = computed(() => (this.selectedEvent()?.id === this.restored?.application.eventId ? this.initialExpenses() : null));
  protected readonly githubConnectOutcome: TravelFundGithubConnectOutcome = this.restored?.connectOutcome ?? 'none';
  /** Submitting files an application, which is refused while impersonating */
  protected readonly impersonating = this.userService.impersonating;
  protected readonly impersonationSubmitMessage = TRAVEL_FUND_SUBMIT_IMPERSONATING_MESSAGE;

  protected readonly isNextDisabled = computed(() => {
    if (this.step() === 'select-event') return !this.selectedEvent();
    if (this.step() === 'about-me') return !this.aboutMeFormValid() || (this.isCommunityEvent() && !this.communityEventFormValid());
    return false;
  });

  protected readonly steps: { id: TravelFundStep; label: string; number: number }[] = [
    { id: 'select-event', label: 'Choose an Event', number: 1 },
    { id: 'terms', label: 'Terms and Conditions', number: 2 },
    { id: 'about-me', label: 'About Me', number: 3 },
    { id: 'expenses', label: 'Expenses', number: 4 },
  ];

  protected readonly stepStates = computed(() =>
    this.steps.map((s) => ({
      ...s,
      isActive: this.step() === s.id,
      isCompleted: TRAVEL_FUND_STEP_ORDER.indexOf(s.id) < TRAVEL_FUND_STEP_ORDER.indexOf(this.step()),
    }))
  );

  public constructor() {
    if (this.restored) {
      this.restoreApplication(this.restored);
    } else {
      this.resolveDeepLinkedEvent();
    }
  }

  public onNextStep(): void {
    if (this.step() === 'terms') {
      this.termsAccepted.set(true);
    }
    const currentIndex = TRAVEL_FUND_STEP_ORDER.indexOf(this.step());
    if (currentIndex < TRAVEL_FUND_STEP_ORDER.length - 1) {
      const next = TRAVEL_FUND_STEP_ORDER[currentIndex + 1];
      this.step.set(next);
      if (next === 'about-me') this.aboutMeReached.set(true);
      if (next === 'expenses') this.expensesReached.set(true);
    }
  }

  /**
   * The applicant picked an event. Costs belong to one event, so a switch to a different event clears the Expenses
   * step: it opens fresh next time, from the restored costs only if they were saved for that event.
   */
  public onEventSelected(event: MyEvent | null): void {
    const previousId = this.selectedEvent()?.id;
    if (previousId && event?.id !== previousId) {
      this.expensesReached.set(false);
      this.expensesData.set(null);
      this.expensesFormValid.set(true);
    }
    this.selectedEvent.set(event);
  }

  public onPreviousStep(): void {
    const currentIndex = TRAVEL_FUND_STEP_ORDER.indexOf(this.step());
    if (currentIndex > 0) {
      this.step.set(TRAVEL_FUND_STEP_ORDER[currentIndex - 1]);
    }
  }

  public onSubmitApplication(): void {
    const event = this.selectedEvent();
    const aboutMe = this.aboutMeData();

    const communityEvent = this.isCommunityEvent() ? this.communityEventData() : null;

    if (!event || !aboutMe || this.impersonating() || (this.isCommunityEvent() && !communityEvent)) return;

    this.submitting.set(true);

    const eventName = communityEvent?.name || event.name;
    const payload: TravelFundApplication = {
      eventId: event.id,
      eventName,
      ...(communityEvent ? { communityEvent } : {}),
      termsAccepted: this.termsAccepted(),
      aboutMe,
      expenses: this.expensesData() ?? {
        airfareCost: 0,
        airfareNotes: '',
        hotelCost: 0,
        hotelNotes: '',
        groundTransportCost: 0,
        groundTransportNotes: '',
        estimatedTotal: 0,
      },
    };

    this.eventsService
      .submitTravelFundApplication(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.submittedEventName.set(eventName);
            this.submitted.set(true);
          } else {
            this.messageService.add({
              severity: 'error',
              summary: 'Submission Failed',
              detail: response.message ?? 'Unable to submit your application. Please try again.',
            });
            this.submitting.set(false);
          }
        },
        error: (error: unknown) => {
          this.submitting.set(false);
          if (error instanceof HttpErrorResponse && error.error?.code === TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR) {
            this.onGithubAccountNotLinked();
            return;
          }
          if (error instanceof HttpErrorResponse && error.error?.code === TRAVEL_FUND_EMAIL_NOT_VERIFIED_ERROR) {
            this.onEmailNotVerified();
            return;
          }
          if (error instanceof HttpErrorResponse && error.error?.code === SALESFORCE_ID_NOT_FOUND_ERROR) {
            this.onSalesforceIdMissing();
            return;
          }
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'An unexpected error occurred. Please try again.',
          });
        },
      });
  }

  public onCancel(): void {
    this.ref.close(null);
  }

  /**
   * Connecting GitHub leaves the page, so the application is saved first and My Events reopens it
   * on the way back. If the browser refuses the save the connect still goes ahead: the GitHub
   * account is the step's first question, so little else has been entered yet.
   */
  public onConnectGithub(): void {
    const event = this.selectedEvent();
    const aboutMe = this.aboutMeData();
    const ownerSub = this.userService.user()?.sub;
    if (!event || !aboutMe || !isPlatformBrowser(this.platformId)) return;

    const communityEvent = this.isCommunityEvent() ? this.communityEventData() : null;
    // Expenses not shown again since a reopen still live in the restored copy, kept only for the event they were saved for.
    const expenses = this.expensesReached() ? this.expensesData() : this.restoredExpenses();
    // Without a session subject nothing could restore it, and blocked storage can't hold it: either way only the connect goes ahead.
    const storage = browserSessionStorage();
    if (ownerSub && storage) {
      savePendingTravelFundApplication(storage, {
        savedAt: Date.now(),
        ownerSub,
        eventId: event.id,
        step: this.step(),
        aboutMe: toPendingAboutMe(aboutMe),
        ...(communityEvent ? { communityEvent } : {}),
        ...(expenses ? { expenses } : {}),
      });
    }
    window.location.href = buildTravelFundGithubConnectUrl();
  }

  /**
   * The server no longer finds the GitHub account the form named (unlinked in another tab, say). Trying again
   * can't fix that, so the applicant goes back to About Me, whose GitHub card is read again to show the real state.
   */
  private onGithubAccountNotLinked(): void {
    this.messageService.add({ severity: 'error', summary: 'GitHub Not Linked', detail: TRAVEL_FUND_GITHUB_NOT_LINKED_ON_SUBMIT_MESSAGE });
    this.step.set('about-me');
    this.aboutMeForm()?.reloadOnlinePresence();
  }

  /**
   * The server didn't accept the chosen email as one of the applicant's verified emails (removed in another tab,
   * say). Trying again can't fix that, so the applicant goes back to About Me, whose email list is read again.
   */
  private onEmailNotVerified(): void {
    this.messageService.add({ severity: 'error', summary: 'Email Not Verified', detail: TRAVEL_FUND_EMAIL_NOT_VERIFIED_ON_SUBMIT_MESSAGE });
    this.step.set('about-me');
    this.aboutMeForm()?.reloadEmails();
  }

  /** The server couldn't resolve the applicant's Salesforce ID from their token: point them at support (#6983). */
  private onSalesforceIdMissing(): void {
    this.messageService.add({
      key: MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
      severity: 'error',
      summary: 'Error',
      detail: MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
      data: { showSupport: true },
      closable: true,
      // Sticky: the Contact Support CTA is the only remediation path — a 3s auto-dismiss
      // (PrimeNG default life) would remove it before most users finish reading.
      sticky: true,
    });
  }

  /** Reopens a saved application on its event and step; the step's forms start from the saved answers. */
  private restoreApplication({ application }: TravelFundRestoredApplication): void {
    this.resolvingDeepLink.set(true);
    resolveDeepLinkedEvent$(this.eventsService.getTravelFundEvents({ eventId: application.eventId }), application.eventId, 'travel fund request')
      .pipe(
        finalize(() => this.resolvingDeepLink.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event) => {
        if (event === 'error' || !event) {
          this.initialAboutMe.set(null);
          this.initialCommunityEvent.set(null);
          this.initialExpenses.set(null);
          this.messageService.add({
            severity: 'error',
            summary: 'Application not restored',
            detail: "We couldn't reopen your application for that event. Please choose the event again.",
          });
          return;
        }

        const stepIndex = TRAVEL_FUND_STEP_ORDER.indexOf(application.step);
        this.selectedEvent.set(event);
        this.termsAccepted.set(true);
        this.aboutMeReached.set(stepIndex >= TRAVEL_FUND_STEP_ORDER.indexOf('about-me'));
        this.expensesReached.set(stepIndex >= TRAVEL_FUND_STEP_ORDER.indexOf('expenses'));
        this.step.set(application.step);
      });
  }

  /** Preselects the event from a deep link (`?tab=travel-funding&event=<id>`), skipping to the Terms step on a match. */
  private resolveDeepLinkedEvent(): void {
    const eventId = (this.config.data?.initialEventId as string | null | undefined) || undefined;
    if (!eventId) return;

    this.resolvingDeepLink.set(true);
    resolveDeepLinkedEvent$(this.eventsService.getTravelFundEvents({ eventId }), eventId, 'travel fund request')
      .pipe(
        finalize(() => this.resolvingDeepLink.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event) => {
        // The user may already have picked an event manually while this was in flight — don't clobber it.
        if (this.step() !== 'select-event' || this.selectedEvent()) return;

        if (event === 'error') {
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Something went wrong while loading your events. Please try again.',
          });
          return;
        }

        if (event) {
          this.selectedEvent.set(event);
          this.step.set('terms');
          return;
        }

        this.messageService.add({
          severity: 'info',
          summary: 'Event not found',
          detail: "We couldn't find that event among the events accepting travel fund applications — please choose it below.",
        });
      });
  }
}
