// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, isPlatformBrowser } from '@angular/common';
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
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODE_ERROR_MESSAGES,
  EVENT_COMPANY_CODE_EXISTS_ERROR,
  EVENT_COMPANY_CODE_MAX_CAPACITY,
  EVENT_COMPANY_CODE_METHOD_OPTIONS,
  EVENT_COMPANY_CODE_REASON_MESSAGES,
  ORG_CATALOGUE_SEARCH_MIN_CHARS,
} from '@lfx-one/shared/constants';
import { eventServiceToday, isCompanyCodeCapacity, isCompanyCodeValue, toLocalDateOnlyString, tryParseLocalDateString } from '@lfx-one/shared/utils';
import { EventsService } from '@services/events.service';
import { AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, of, Subject, switchMap } from 'rxjs';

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

/** Uses to add when a new expiry date may be picked instead: none is fine. */
function optionalUses(control: AbstractControl): ValidationErrors | null {
  return control.value === null ? null : validUses(control);
}

/**
 * Issues one company code (#7720), then shows it once with Copy. The code lives only in this component: it is never
 * put in a URL, storage, a toast or a log, and it is hidden from session replay.
 */
@Component({
  selector: 'lfx-company-code-dialog',
  imports: [AutocompleteComponent, ButtonComponent, CalendarComponent, DatePipe, InputNumberComponent, ReactiveFormsModule, SelectButtonComponent],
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
      // For a code the company already has (#7866).
      newExpiry: new FormControl<Date | null>(null),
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
  /** The event's codes, read again when the service says the company already has one. */
  private readonly codes = signal<EventCompanyCodeStaffRow[]>(this.data.codes ?? []);
  /** The code a refused create named (#7866). */
  private readonly namedUid = signal<string | null>(null);
  /** The picked company's code for this event: the one the service named, else one that can still take uses. */
  protected readonly existing = computed<EventCompanyCodeStaffRow | null>(() => {
    const uid = this.company()?.uid;
    const codes = uid ? this.codes().filter((code) => code.companyUid === uid) : [];
    return (
      codes.find((code) => code.uid === this.namedUid()) ??
      codes.find((code) => this.takesUses(code)) ??
      codes.find((code) => this.takesExpiry(code)) ??
      codes[0] ??
      null
    );
  });
  protected readonly canExtend = computed(() => {
    const code = this.existing();
    return !!code && this.takesExpiry(code);
  });
  protected readonly expired = computed(() => {
    const code = this.existing();
    return !!code && this.isExpired(code);
  });
  /** An expired code takes uses only together with a new expiry date. */
  protected readonly canAddUses = computed(() => {
    const code = this.existing();
    return !!code?.addsUses && (!this.isExpired(code) || this.takesExpiry(code));
  });
  protected readonly submitLabel = computed(() => {
    if (!this.existing()) return 'Issue code';
    if (!this.canExtend()) return 'Add uses to existing code';
    return this.canAddUses() ? 'Update existing code' : 'Extend expiry';
  });
  /** The earliest and latest new expiry dates the picker offers; the service has the last word. */
  protected readonly minExpiry = computed<Date | null>(() => {
    const code = this.existing();
    const next = tryParseLocalDateString(code?.expiresOn);
    if (!next) return null;
    next.setDate(next.getDate() + 1);
    const today = tryParseLocalDateString(eventServiceToday(this.data.eventTimezone));
    return today && today > next ? today : next;
  });
  protected readonly maxExpiry = tryParseLocalDateString(this.data.eventEndDate);

  /** The code as it is after a change. */
  protected readonly changed = signal<EventCompanyCodeStaffRow | null>(null);
  /** What to say once every change asked for is made. */
  protected readonly done = signal('');

  protected readonly companies = computed(() => this.searchResult() ?? []);
  protected readonly searchFailed = computed(() => this.searchResult() === null);

  /** One key per distinct request, kept for retries so a lost answer returns the same result instead of a second one. */
  private readonly attempts = new Map<'issue' | 'uses' | 'expiry', { signature: string; key: string }>();

  /** Uses sent without an answer: they may have been added, so a retry asks for the same total. */
  private unanswered: { uid: string; added: number; capacity: number } | null = null;

  /** The existing code the change fields were last set for. */
  private shownUid: string | null = null;

  public constructor() {
    // The event's last day, while it is still ahead, is the usual expiry; it stays editable.
    const end = this.data.eventEndDate;
    if (end && end > toLocalDateOnlyString(new Date())) {
      this.form.controls.expiresOn.setValue(tryParseLocalDateString(end));
    }
    this.form.controls.company.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.namedUid.set(null);
      this.errorMessage.set('');
      // Only when another code is shown: uses already typed for a new code stay.
      if ((this.existing()?.uid ?? null) !== this.shownUid) this.resetChange();
    });
  }

  protected search(event: AutoCompleteCompleteEvent): void {
    this.search$.next(event.query.trim());
  }

  protected submit(): void {
    if (this.submitting() || this.issued() || this.done()) return;
    const existing = this.existing();
    if (existing) {
      this.change(existing);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const body = this.request();
    const key = this.keyFor('issue', body);
    this.submitting.set(true);
    this.errorMessage.set('');
    this.eventsService
      .createCompanyCode(this.data.foundationSlug, this.data.eventId, body, key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (issued) => {
          this.issued.set(issued);
          this.submitting.set(false);
        },
        error: (error: HttpErrorResponse) => {
          if (error.error?.code === EVENT_COMPANY_CODE_EXISTS_ERROR) {
            this.showExisting(error.error.codeUid);
            return;
          }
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
    // The new or changed row goes back to the panel; the code itself stays here. A new row wins: the list lacks it.
    this.dialogRef.close(this.issued()?.row ?? this.changed() ?? undefined);
  }

  private keyFor(kind: 'issue' | 'uses' | 'expiry', request: unknown): string {
    const signature = JSON.stringify(request);
    let attempt = this.attempts.get(kind);
    if (attempt?.signature !== signature) {
      attempt = { signature, key: crypto.randomUUID() };
      this.attempts.set(kind, attempt);
    }
    return attempt.key;
  }

  /** A create refused because the company has a code: read the list again and change that code instead. */
  private showExisting(codeUid: unknown): void {
    this.eventsService
      .getCompanyCodes(this.data.foundationSlug, this.data.eventId)
      .pipe(
        catchError((error: HttpErrorResponse) => {
          console.error('Company codes could not be read', error.status);
          return of(null);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((list) => {
        this.submitting.set(false);
        const named = list?.codes.find((code) => code.uid === codeUid);
        if (!list || !named || named.companyUid !== this.company()?.uid) {
          // A code still being created is not listed yet.
          this.errorMessage.set(`${EVENT_COMPANY_CODE_REASON_MESSAGES[EVENT_COMPANY_CODE_EXISTS_ERROR]} Try again shortly.`);
          return;
        }
        this.codes.set(list.codes);
        this.namedUid.set(named.uid);
        this.resetChange();
      });
  }

  /** The change fields, as they start for the code now shown. */
  private resetChange(): void {
    this.shownUid = this.existing()?.uid ?? null;
    const { capacity, newExpiry } = this.form.controls;
    const optional = this.canExtend();
    capacity.setValidators(optional ? optionalUses : validUses);
    capacity.reset(optional ? null : 1);
    newExpiry.reset(null);
    this.errorMessage.set('');
  }

  /** Extends first: the service adds no uses to an expired code. */
  private change(code: EventCompanyCodeStaffRow): void {
    const { capacity, newExpiry } = this.form.controls;
    const added = this.canAddUses() ? capacity.value : null;
    const expiresOn = this.canExtend() && newExpiry.value ? toLocalDateOnlyString(newExpiry.value) : null;
    if (!this.canAddUses() && !this.canExtend()) return;
    this.errorMessage.set('');
    if (this.canAddUses() && capacity.invalid) {
      capacity.markAsTouched();
      return;
    }
    if (added === null && !expiresOn) {
      this.errorMessage.set(this.canAddUses() ? 'Enter uses to add, pick a new expiry date, or both.' : 'Pick a new expiry date.');
      return;
    }
    if (added !== null && !expiresOn && this.isExpired(code)) {
      this.errorMessage.set('This code has expired. Pick a new expiry date to add uses.');
      return;
    }
    if (added !== null && !isCompanyCodeCapacity(this.usesTarget(code, added))) {
      this.errorMessage.set(`A code can have up to ${this.maxCapacity} uses.`);
      return;
    }
    this.submitting.set(true);
    if (expiresOn) {
      this.extend(code, expiresOn, added);
    } else {
      this.addUses(code, added!, '');
    }
  }

  private extend(code: EventCompanyCodeStaffRow, expiresOn: string, added: number | null): void {
    const key = this.keyFor('expiry', { code: code.uid, expiresOn });
    this.eventsService
      .extendCompanyCodeExpiry(this.data.foundationSlug, this.data.eventId, code.uid, expiresOn, key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (row) => {
          this.keep(row);
          const moved = `The code now expires on ${this.dateLabel(row.expiresOn)}.`;
          if (added === null) {
            this.finish(moved);
            return;
          }
          // Cleared, so a retry after a failure adds the uses without moving the date again.
          this.form.controls.newExpiry.reset(null);
          this.addUses(row, added, moved);
        },
        error: (error: HttpErrorResponse) => this.changeFailed(error, ''),
      });
  }

  private addUses(code: EventCompanyCodeStaffRow, added: number, moved: string): void {
    const capacity = this.usesTarget(code, added);
    const key = this.keyFor('uses', { code: code.uid, capacity });
    this.eventsService
      .addCompanyCodeUses(this.data.foundationSlug, this.data.eventId, code.uid, capacity, key)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (row) => {
          this.unanswered = null;
          this.keep(row);
          this.finish(`${moved} ${row.companyName}'s code now has ${row.capacity} uses.`.trim());
        },
        error: (error: HttpErrorResponse) => {
          // A refusal added nothing, and says nothing of an earlier send that got no answer.
          if (error.status < 400 || error.status >= 500) this.unanswered = { uid: code.uid, added, capacity };
          this.changeFailed(error, moved ? `${moved} Uses weren't added. ` : '');
        },
      });
  }

  /** The total to ask for: the one already sent for these uses when it got no answer. */
  private usesTarget(code: EventCompanyCodeStaffRow, added: number): number {
    const pending = this.unanswered;
    return pending?.uid === code.uid && pending.added === added ? pending.capacity : code.capacity + added;
  }

  /** The changed code replaces the one listed, so what is shown and sent next starts from it. */
  private keep(row: EventCompanyCodeStaffRow): void {
    this.changed.set(row);
    this.codes.update((codes) => codes.map((code) => (code.uid === row.uid ? row : code)));
    this.data.onChanged?.(row);
  }

  private finish(message: string): void {
    this.done.set(message);
    this.submitting.set(false);
  }

  private changeFailed(error: HttpErrorResponse, prefix: string): void {
    const reason =
      EVENT_COMPANY_CODE_REASON_MESSAGES[error.error?.code] ?? EVENT_COMPANY_CODE_ERROR_MESSAGES[error.status] ?? EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE;
    this.errorMessage.set(`${prefix}${reason}`);
    this.submitting.set(false);
  }

  private dateLabel(value: string): string {
    return (tryParseLocalDateString(value) ?? new Date(value)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  private takesUses(code: EventCompanyCodeStaffRow): boolean {
    return !!code.addsUses && !this.isExpired(code);
  }

  /** A later date can be picked only while the event's last day is ahead of the code's. */
  private takesExpiry(code: EventCompanyCodeStaffRow): boolean {
    const end = this.data.eventEndDate;
    return !!code.extendsExpiry && (!end || (end > code.expiresOn && end >= eventServiceToday(this.data.eventTimezone)));
  }

  private isExpired(code: EventCompanyCodeStaffRow): boolean {
    // The service judges expiry in the event's time zone.
    if (this.data.eventTimezone) return code.expiresOn < eventServiceToday(this.data.eventTimezone);
    // Unknown, it can be a day behind this browser's, so the service has the last word.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return code.expiresOn < toLocalDateOnlyString(yesterday);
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
