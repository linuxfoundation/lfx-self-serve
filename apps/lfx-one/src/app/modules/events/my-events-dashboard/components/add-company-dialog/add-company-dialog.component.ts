// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import {
  ORG_SEARCH_ADD_COMPANY_EXISTS_MESSAGE,
  ORG_SEARCH_ADD_COMPANY_FAILED_MESSAGE,
  ORG_SEARCH_COMPANY_NAME_MAX_LENGTH,
  ORG_SEARCH_COMPANY_NAME_MIN_LENGTH,
  ORG_SEARCH_COMPANY_WEBSITE_MAX_LENGTH,
} from '@lfx-one/shared/constants';
import { AddCompanyDialogError, OrgSearchResult } from '@lfx-one/shared/interfaces';
import { normalizeCompanyWebsite } from '@lfx-one/shared/utils';
import { companyWebsiteValidator, trimmedMinLengthValidator, trimmedRequired } from '@lfx-one/shared/validators';
import { EventsService } from '@app/shared/services/events.service';
import { lockDynamicDialogWhile } from '@shared/utils/lock-dynamic-dialog.util';
import { DynamicDialogRef } from 'primeng/dynamicdialog';
import { map, of, startWith, switchMap } from 'rxjs';

/**
 * Adds a company to organization-service from the visa letter and travel fund Company field (#7177).
 * Opened through `DialogService` by `lfx-org-search-field`; closes with the new company as an `OrgSearchResult`.
 */
@Component({
  selector: 'lfx-add-company-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, InputTextComponent],
  templateUrl: './add-company-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddCompanyDialogComponent {
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly eventsService = inject(EventsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly nameMaxLength = ORG_SEARCH_COMPANY_NAME_MAX_LENGTH;
  protected readonly websiteMaxLength = ORG_SEARCH_COMPANY_WEBSITE_MAX_LENGTH;
  protected readonly existsMessage = ORG_SEARCH_ADD_COMPANY_EXISTS_MESSAGE;
  protected readonly failedMessage = ORG_SEARCH_ADD_COMPANY_FAILED_MESSAGE;

  protected readonly form = new FormGroup({
    website: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(ORG_SEARCH_COMPANY_WEBSITE_MAX_LENGTH), companyWebsiteValidator()],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        trimmedRequired(),
        trimmedMinLengthValidator(ORG_SEARCH_COMPANY_NAME_MIN_LENGTH),
        Validators.maxLength(ORG_SEARCH_COMPANY_NAME_MAX_LENGTH),
      ],
    }),
  });

  protected readonly saving = signal(false);
  protected readonly error = signal<AddCompanyDialogError | null>(null);

  protected readonly canAdd: Signal<boolean> = this.initCanAdd();

  public constructor() {
    // Closing mid-save would drop a company organization-service may already have created, so neither the
    // header X nor Escape closes the dialog while Add is saving.
    lockDynamicDialogWhile(this.saving);
  }

  protected onCancel(): void {
    this.dialogRef.close();
  }

  protected onAdd(): void {
    if (this.saving() || !this.canAdd()) {
      return;
    }

    const { name, website } = this.form.getRawValue();
    const domain = normalizeCompanyWebsite(website);
    const companyName = name.trim();

    this.saving.set(true);
    this.error.set(null);
    // The values above are what gets sent, so the fields can't change until the answer comes back.
    this.form.disable({ emitEvent: false });

    this.eventsService
      .findOrganizationsByDomain(domain)
      .pipe(
        switchMap((response) => {
          const [existing] = response.data;
          if (existing) {
            return of<{ existing: OrgSearchResult } | { created: OrgSearchResult }>({ existing });
          }
          return this.eventsService.createOrganization({ name: companyName, website: domain }).pipe(map((created) => ({ created })));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (result) => {
          if ('created' in result) {
            this.dialogRef.close(result.created);
            return;
          }
          this.refuse({ kind: 'domain', domain, company: result.existing.name });
        },
        error: (err: unknown) => {
          this.refuse(err instanceof HttpErrorResponse && err.status === 409 ? { kind: 'exists' } : { kind: 'failed' });
        },
      });
  }

  /**
   * Add is enabled only for a valid form the user has edited since the last refusal, so a domain or
   * "already exists" answer has to be acted on before the same values are sent again.
   */
  private initCanAdd(): Signal<boolean> {
    return toSignal(
      this.form.events.pipe(
        startWith(null),
        map(() => this.form.valid && this.form.dirty)
      ),
      { initialValue: false }
    );
  }

  /** Shows why nothing was added; after a domain or "already exists" answer, waits for an edit before Add can be chosen again. */
  private refuse(error: AddCompanyDialogError): void {
    this.saving.set(false);
    this.error.set(error);
    this.form.enable();
    // A failure may be passing, so Add stays available to retry the same values.
    if (error.kind !== 'failed') {
      this.form.markAsPristine();
    }
  }
}
