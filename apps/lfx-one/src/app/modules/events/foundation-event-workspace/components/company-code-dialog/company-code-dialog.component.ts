// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { ButtonComponent } from '@components/button/button.component';
import { CalendarComponent } from '@components/calendar/calendar.component';
import { InputNumberComponent } from '@components/input-number/input-number.component';
import { SelectButtonComponent } from '@components/select-button/select-button.component';
import {
  EVENT_COMPANY_CODE_CAPACITY_ERROR_MESSAGES,
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODE_ERROR_MESSAGES,
  EVENT_COMPANY_CODE_MAX_CAPACITY,
  EVENT_COMPANY_CODE_METHOD_OPTIONS,
  ORG_CATALOGUE_SEARCH_MIN_CHARS,
} from '@lfx-one/shared/constants';
import { isCompanyCodeCapacity, isCompanyCodeValue, toLocalDateOnlyString } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { Subject, switchMap } from 'rxjs';

import type {
  CompanyCodeDialogData,
  EventCompanyCodeIssued,
  EventCompanyCodeMethod,
  EventCompanyCodeRequest,
  EventCompanyCodeStaffRow,
  OrgItem,
} from '@lfx-one/shared/interfaces';

/** The company must be a picked row, not typed text. */
function pickedCompany(control: AbstractControl): ValidationErrors | null {
  return typeof control.value === 'object' && control.value?.uid ? null : { company: true };
}

/** The value's rule depends on the method beside it. */
function validDiscount(group: AbstractControl): ValidationErrors | null {
  const { method, value } = group.value as { method: EventCompanyCodeMethod; value: unknown };
  return isCompanyCodeValue(method, value) ? null : { discount: true };
}

function validUses(control: AbstractControl): ValidationErrors | null {
  return isCompanyCodeCapacity(control.value) ? null : { uses: true };
}

/**
 * Issues one company code (#7720), then shows it once with Copy. The code lives only in this component: it is never
 * put in a URL, storage, a toast or a log, and it is hidden from session replay.
 */
@Component({
  selector: 'lfx-company-code-dialog',
  imports: [AutocompleteComponent, ButtonComponent, CalendarComponent, InputNumberComponent, ReactiveFormsModule, SelectButtonComponent],
  templateUrl: './company-code-dialog.component.html',
})
export class CompanyCodeDialogComponent {
  private readonly eventsService = inject(EventsService);
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly data = inject<DynamicDialogConfig<CompanyCodeDialogData>>(DynamicDialogConfig).data as CompanyCodeDialogData;
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly methodOptions = EVENT_COMPANY_CODE_METHOD_OPTIONS;
  protected readonly maxCapacity = EVENT_COMPANY_CODE_MAX_CAPACITY;
  protected readonly minSearchLength = ORG_CATALOGUE_SEARCH_MIN_CHARS;

  protected readonly form = new FormGroup(
    {
      company: new FormControl<OrgItem | null>(null, pickedCompany),
      method: new FormControl<EventCompanyCodeMethod>('percent', Validators.required),
      value: new FormControl<number | null>(null),
      capacity: new FormControl<number | null>(1, validUses),
      expiresOn: new FormControl<Date | null>(null, Validators.required),
    },
    { validators: validDiscount }
  );

  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal('');
  protected readonly issued = signal<EventCompanyCodeIssued | null>(null);
  protected readonly copied = signal(false);
  protected readonly copyFailed = signal(false);

  private readonly search$ = new Subject<string>();
  private readonly searchResult = toSignal(this.search$.pipe(switchMap((name) => this.eventsService.searchCompanies(name))), {
    initialValue: [] as OrgItem[],
  });
  private readonly company = toSignal(this.form.controls.company.valueChanges, { initialValue: null });
  /** The picked company's code for this event, preferring one that can still take uses. */
  protected readonly existing = computed<EventCompanyCodeStaffRow | null>(() => {
    const uid = this.company()?.uid;
    const codes = uid ? (this.data.codes ?? []).filter((code) => code.companyUid === uid) : [];
    return codes.find((code) => this.takesUses(code)) ?? codes[0] ?? null;
  });
  protected readonly canAddUses = computed(() => {
    const code = this.existing();
    return !!code && this.takesUses(code);
  });
  /** The code with its new total, once uses are added. */
  protected readonly raised = signal<EventCompanyCodeStaffRow | null>(null);

  protected readonly companies = computed(() => this.searchResult() ?? []);
  protected readonly searchFailed = computed(() => this.searchResult() === null);

  /** One key per distinct request, kept for retries so a lost answer returns the same code instead of a second one. */
  private attempt: { signature: string; key: string } | null = null;

  public constructor() {
    // The event's last day, while it is still ahead, is the usual expiry; it stays editable.
    const end = this.data.eventEndDate;
    if (end && end > toLocalDateOnlyString(new Date())) {
      const [year, month, day] = end.split('-').map(Number);
      this.form.controls.expiresOn.setValue(new Date(year, month - 1, day));
    }
  }

  protected search(event: AutoCompleteCompleteEvent): void {
    this.search$.next(event.query.trim());
  }

  protected submit(): void {
    if (this.submitting() || this.issued() || this.raised()) return;
    const existing = this.existing();
    if (existing) {
      if (this.canAddUses()) this.addUses(existing);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const body = this.request();
    const signature = JSON.stringify(body);
    if (this.attempt?.signature !== signature) {
      this.attempt = { signature, key: crypto.randomUUID() };
    }
    this.submitting.set(true);
    this.errorMessage.set('');
    this.eventsService
      .createCompanyCode(this.data.foundationSlug, this.data.eventId, body, this.attempt.key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (issued) => {
          this.issued.set(issued);
          this.submitting.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage.set(EVENT_COMPANY_CODE_ERROR_MESSAGES[error.status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE);
          this.submitting.set(false);
        },
      });
  }

  /** The async Clipboard API, not CDK's: its fallback copies from an unmasked textarea that session replay would record. */
  protected async copy(): Promise<void> {
    const code = this.issued()?.code;
    this.copied.set(false);
    this.copyFailed.set(false);
    try {
      if (!code || !isPlatformBrowser(this.platformId) || !navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(code);
      this.copied.set(true);
    } catch {
      this.copyFailed.set(true);
    }
  }

  protected close(): void {
    // The new row goes back to the panel; the code itself stays here.
    this.dialogRef.close(this.raised() ?? this.issued()?.row);
  }

  private addUses(code: EventCompanyCodeStaffRow): void {
    const added = this.form.controls.capacity;
    const capacity = code.capacity + (added.value ?? 0);
    if (added.invalid) {
      added.markAsTouched();
      this.errorMessage.set('');
      return;
    }
    if (!isCompanyCodeCapacity(capacity)) {
      this.errorMessage.set(`A code can have up to ${this.maxCapacity} uses.`);
      return;
    }
    const signature = JSON.stringify({ code: code.uid, capacity });
    if (this.attempt?.signature !== signature) {
      this.attempt = { signature, key: crypto.randomUUID() };
    }
    this.submitting.set(true);
    this.errorMessage.set('');
    this.eventsService
      .addCompanyCodeUses(this.data.foundationSlug, this.data.eventId, code.uid, capacity, this.attempt.key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (row) => {
          this.raised.set(row);
          this.submitting.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage.set(
            EVENT_COMPANY_CODE_CAPACITY_ERROR_MESSAGES[error.error?.code] ??
              EVENT_COMPANY_CODE_ERROR_MESSAGES[error.status] ??
              EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE
          );
          this.submitting.set(false);
        },
      });
  }

  private takesUses(code: EventCompanyCodeStaffRow): boolean {
    // The service judges expiry in the event's time zone, which can be a day behind this browser's, so it has the last word.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return !!code.addsUses && code.expiresOn >= toLocalDateOnlyString(yesterday);
  }

  private request(): EventCompanyCodeRequest {
    const { company, method, value, capacity, expiresOn } = this.form.getRawValue();
    return {
      companyUid: company!.uid,
      companyName: company!.name,
      method: method!,
      value: value!,
      capacity: capacity!,
      expiresOn: toLocalDateOnlyString(expiresOn!),
    };
  }
}
