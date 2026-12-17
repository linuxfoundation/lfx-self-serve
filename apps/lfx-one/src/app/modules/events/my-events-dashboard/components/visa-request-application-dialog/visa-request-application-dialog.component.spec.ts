// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EventsService } from '@app/shared/services/events.service';
import { MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY, MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE, SALESFORCE_ID_NOT_FOUND_ERROR } from '@lfx-one/shared/constants';
import type { MyEvent, VisaRequestApplicantInfo, VisaRequestApplication } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Observable, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { VisaRequestApplicationDialogComponent } from './visa-request-application-dialog.component';

/** State-only tests: the real component's submit logic with no template to compile or render (`.claude/rules/unit-test-cost.md`). */
@Component({ selector: 'lfx-visa-request-application-dialog-state', template: '' })
class VisaRequestApplicationDialogStateComponent extends VisaRequestApplicationDialogComponent {}

interface VisaDialogState {
  selectedEvent: { set(event: MyEvent): void };
  applicantData: { set(info: VisaRequestApplicantInfo): void };
  submitting(): boolean;
  submitted(): boolean;
}

async function submitWith(response: () => Observable<unknown>) {
  const submitVisaRequestApplication = vi.fn<(payload: VisaRequestApplication) => Observable<unknown>>(response);
  const add = vi.fn();
  await TestBed.configureTestingModule({
    imports: [VisaRequestApplicationDialogStateComponent],
    providers: [
      { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
      { provide: DynamicDialogConfig, useValue: { data: {} } },
      { provide: EventsService, useValue: { submitVisaRequestApplication } },
      { provide: MessageService, useValue: { add } },
    ],
  }).compileComponents();

  const dialog = TestBed.createComponent(VisaRequestApplicationDialogStateComponent).componentInstance;
  const state = dialog as unknown as VisaDialogState;
  state.selectedEvent.set({ id: 'sf-1', name: 'Example Summit' } as MyEvent);
  state.applicantData.set({} as VisaRequestApplicantInfo);

  dialog.onSubmitApplication();
  return { state, submitVisaRequestApplication, add };
}

describe('VisaRequestApplicationDialogComponent — submit (#6983)', () => {
  it('submits without a client-side Salesforce ID, which only the server resolves', async () => {
    const { state, submitVisaRequestApplication } = await submitWith(() => of({ success: true }));

    expect(submitVisaRequestApplication).toHaveBeenCalledOnce();
    expect(submitVisaRequestApplication.mock.calls[0][0]).not.toHaveProperty('userId');
    expect(state.submitted()).toBe(true);
  });

  it('raises the sticky Contact Support toast when the server finds no Salesforce ID', async () => {
    const { state, add } = await submitWith(() =>
      throwError(() => new HttpErrorResponse({ status: 422, error: { code: SALESFORCE_ID_NOT_FOUND_ERROR, message: 'no id' } }))
    );

    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        key: MY_EVENTS_SALESFORCE_ERROR_TOAST_KEY,
        severity: 'error',
        detail: MY_EVENTS_SALESFORCE_ID_MISSING_MESSAGE,
        data: { showSupport: true },
        sticky: true,
      })
    );
    expect(state.submitting()).toBe(false);
  });

  it('keeps the generic error toast for any other failure', async () => {
    const { state, add } = await submitWith(() => throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'An unexpected error occurred. Please try again.' }));
    expect(add.mock.calls[0][0]).not.toHaveProperty('key');
    expect(state.submitting()).toBe(false);
  });
});
