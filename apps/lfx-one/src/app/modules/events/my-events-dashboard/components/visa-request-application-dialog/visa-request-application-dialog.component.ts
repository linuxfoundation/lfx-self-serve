// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EventsService } from '@app/shared/services/events.service';
import { ButtonComponent } from '@components/button/button.component';
import { MyEvent, VisaRequestApplicantInfo, VisaRequestApplication, VisaRequestStep } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { finalize } from 'rxjs';
import { ApplicationSuccessComponent } from '../application-success/application-success.component';
import { EventSelectionComponent } from '../event-selection/event-selection.component';
import { StepIndicatorComponent } from '../step-indicator/step-indicator.component';
import { VisaRequestApplyFormComponent } from '../visa-request-apply-form/visa-request-apply-form.component';
import { VisaRequestTermsComponent } from '../visa-request-terms/visa-request-terms.component';
import {
  MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
  MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
  SALESFORCE_ID_NOT_FOUND_ERROR,
  VIS_REQUEST_STEP_ORDER,
} from '@lfx-one/shared/constants/events.constants';
import { resolveDeepLinkedEvent$ } from '../../utils/resolve-deep-linked-event.util';

@Component({
  selector: 'lfx-visa-request-application-dialog',
  imports: [
    ApplicationSuccessComponent,
    ButtonComponent,
    EventSelectionComponent,
    StepIndicatorComponent,
    VisaRequestTermsComponent,
    VisaRequestApplyFormComponent,
  ],
  templateUrl: './visa-request-application-dialog.component.html',
  styleUrl: './visa-request-application-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VisaRequestApplicationDialogComponent {
  private readonly ref = inject(DynamicDialogRef);
  private readonly config = inject(DynamicDialogConfig);
  private readonly eventsService = inject(EventsService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  protected step = signal<VisaRequestStep>('select-event');
  protected selectedEvent = signal<MyEvent | null>(null);
  protected termsAccepted = signal(false);
  protected applyFormValid = signal(false);
  protected applicantData = signal<VisaRequestApplicantInfo | null>(null);
  protected submitting = signal(false);
  protected submitted = signal(false);
  protected submittedEventName = signal('');
  /** True while resolving a deep-linked `?event=<id>` — gates the select-event step so it doesn't flash before snapping to Terms. */
  protected readonly resolvingDeepLink = signal(false);

  protected readonly isNextDisabled = computed(() => {
    if (this.step() === 'select-event') return !this.selectedEvent();
    if (this.step() === 'apply') return !this.applyFormValid();
    return false;
  });

  protected readonly steps: { id: VisaRequestStep; label: string; number: number }[] = [
    { id: 'select-event', label: 'Choose an Event', number: 1 },
    { id: 'terms', label: 'Terms and Conditions', number: 2 },
    { id: 'apply', label: 'Apply', number: 3 },
  ];

  protected readonly stepStates = computed(() =>
    this.steps.map((s) => ({
      ...s,
      isActive: this.step() === s.id,
      isCompleted: VIS_REQUEST_STEP_ORDER.indexOf(s.id) < VIS_REQUEST_STEP_ORDER.indexOf(this.step()),
    }))
  );

  public constructor() {
    this.resolveDeepLinkedEvent();
  }

  public onNextStep(): void {
    if (this.step() === 'terms') {
      this.termsAccepted.set(true);
    }
    const currentIndex = VIS_REQUEST_STEP_ORDER.indexOf(this.step());
    if (currentIndex < VIS_REQUEST_STEP_ORDER.length - 1) {
      this.step.set(VIS_REQUEST_STEP_ORDER[currentIndex + 1]);
    }
  }

  public onPreviousStep(): void {
    const currentIndex = VIS_REQUEST_STEP_ORDER.indexOf(this.step());
    if (currentIndex > 0) {
      this.step.set(VIS_REQUEST_STEP_ORDER[currentIndex - 1]);
    }
  }

  public onSubmitApplication(): void {
    const event = this.selectedEvent();
    const applicantInfo = this.applicantData();

    if (!event || !applicantInfo) return;

    this.submitting.set(true);

    const payload: VisaRequestApplication = {
      eventId: event.id,
      eventName: event.name,
      termsAccepted: this.termsAccepted(),
      applicantInfo,
    };

    this.eventsService
      .submitVisaRequestApplication(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.submittedEventName.set(event.name);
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
   * Preselects the event from a deep link (`?tab=visa-letters&event=<salesforce_event_id>`), skipping to the Terms step
   * on a match. A platform event id still resolves, but a Salesforce id match wins.
   */
  private resolveDeepLinkedEvent(): void {
    const eventId = (this.config.data?.initialEventId as string | null | undefined) || undefined;
    if (!eventId) return;

    this.resolvingDeepLink.set(true);
    resolveDeepLinkedEvent$(
      this.eventsService.getMyEvents({ eventId, isPast: false, registeredOnly: true, isVisaRequestAccepted: true }),
      eventId,
      'visa request'
    )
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
          detail: "We couldn't find that event among your eligible registered events — please choose it below.",
        });
      });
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
}
