// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { EventsService } from '@app/shared/services/events.service';
import { AutocompleteComponent } from '@components/autocomplete/autocomplete.component';
import { ORG_SEARCH_ADD_COMPANY_OPTION, ORG_SEARCH_COMPANY_INFO_TOOLTIP } from '@lfx-one/shared/constants';
import { OrgSearchResult } from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { AutoCompleteCompleteEvent, AutoCompleteSelectEvent } from 'primeng/autocomplete';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, debounceTime, map, of, startWith, switchMap, take } from 'rxjs';

import { AddCompanyDialogComponent } from '../add-company-dialog/add-company-dialog.component';

@Component({
  selector: 'lfx-org-search-field',
  imports: [ReactiveFormsModule, AutocompleteComponent, TooltipModule],
  templateUrl: './org-search-field.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgSearchFieldComponent {
  private readonly eventsService = inject(EventsService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  /** The parent FormGroup — must contain 'company' and 'organizationID' controls */
  public readonly form = input.required<FormGroup>();
  /** Field label; some events ask for more than a company (e.g. a student or independent) */
  public readonly label = input('Company');
  /** The autocomplete input's ID, which the label points at so screen readers announce it on focus */
  public readonly inputId = input('org-search-company-input');

  /** Separate form used only for the autocomplete binding — keeps the parent form controls clean */
  public readonly orgForm = new FormGroup({ company: new FormControl<OrgSearchResult | null>(null) });

  /** Bound to both the info icon's aria-label and its tooltip, so what is read and what is shown stay the same */
  protected readonly companyInfoTooltip = ORG_SEARCH_COMPANY_INFO_TOOLTIP;
  /** The list's last option, which opens the Add Company dialog; a real option, so arrow keys and Enter reach it. */
  protected readonly addCompanyOption = ORG_SEARCH_ADD_COMPANY_OPTION;

  protected readonly orgSearchQuery = signal('');
  protected readonly orgSearchHasError = signal(false);
  protected readonly orgSuggestions: Signal<OrgSearchResult[]> = this.initOrgSuggestions();

  protected readonly isCompanyInvalid = computed(() => {
    const parentForm = this.form();
    return (
      parentForm.get('company')?.invalid && (parentForm.get('company')?.touched || this.orgForm.get('company')?.touched || this.orgForm.get('company')?.dirty)
    );
  });

  public constructor() {
    // The parent can hold a company this field never picked (a travel fund application reopened after
    // connecting GitHub). Show it, or the field reads empty and leaving it would clear the parent's answer.
    toObservable(this.form)
      .pipe(
        switchMap((form) => form.valueChanges.pipe(startWith(null))),
        takeUntilDestroyed()
      )
      .subscribe(() => this.showParentCompany());
  }

  public onOrgSearch(event: AutoCompleteCompleteEvent): void {
    this.orgSearchQuery.set(event.query.trim());
  }

  public onOrgSelect(event: AutoCompleteSelectEvent): void {
    const org = event.value as OrgSearchResult;
    if (org.id === ORG_SEARCH_ADD_COMPANY_OPTION.id) {
      // "+ Add" isn't a company: put back what the field held before and open the dialog instead.
      const previous = this.companyHeldByParent();
      this.orgForm.controls.company.setValue(previous, { emitEvent: false });
      // Forget the search, so typing the same name again after the dialog runs it again.
      this.orgSearchQuery.set('');
      this.onAddCompany(previous);
      return;
    }
    this.form().patchValue({ company: org.name, organizationID: org.id });
  }

  public onOrgClear(): void {
    this.form().patchValue({ company: '', organizationID: '' });
    this.orgSearchQuery.set('');
  }

  /**
   * Opens the Add Company dialog from the dropdown's "+ Add" option and selects the company it creates. Closed with
   * nothing, it restores `previous`: the dialog takes focus, and on that blur the forced selection clears a company
   * that isn't in the current results, so the field would otherwise lose the company it held.
   */
  public onAddCompany(previous: OrgSearchResult | null = null): void {
    const dialogRef = this.dialogService.open(AddCompanyDialogComponent, {
      header: 'Add Company',
      width: 'min(640px, 94vw)',
      modal: true,
      closable: true,
      focusOnShow: true,
    });

    dialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((company: OrgSearchResult | undefined) => {
      const chosen = company ?? previous;
      if (chosen) {
        this.selectCompany(chosen);
      }
    });
  }

  public onOrgBlur(): void {
    const orgValue = this.orgForm.get('company')?.value;
    if (!orgValue) {
      this.form().patchValue({ company: '', organizationID: '' });
      this.form().get('company')?.markAsTouched();
    }
  }

  /**
   * Mirrors the parent's company into the picker until the applicant first edits the picker: after that the
   * picker is theirs, so neither a search they're typing nor a company they've just cleared is overwritten.
   */
  private showParentCompany(): void {
    const parent = this.form();
    const id = parent.get('organizationID')?.value as string | undefined;
    const name = parent.get('company')?.value as string | undefined;
    const picker = this.orgForm.controls.company;
    if (id && name && !picker.value && picker.pristine) {
      picker.setValue({ id, name }, { emitEvent: false });
    }
  }

  /** The parent's current company, or null when it has none. */
  private companyHeldByParent(): OrgSearchResult | null {
    const parent = this.form();
    const id = parent.get('organizationID')?.value as string | undefined;
    const name = parent.get('company')?.value as string | undefined;
    return id && name ? { id, name } : null;
  }

  /** Puts a company the picker didn't list (one just added) in both the picker and the parent form. */
  private selectCompany(company: OrgSearchResult): void {
    const picker = this.orgForm.controls.company;
    picker.setValue(company);
    picker.markAsDirty();
    this.form().patchValue({ company: company.name, organizationID: company.id });
  }

  private initOrgSuggestions(): Signal<OrgSearchResult[]> {
    return toSignal(
      toObservable(this.orgSearchQuery).pipe(
        debounceTime(400),
        switchMap((query) => {
          if (!query) {
            this.orgSearchHasError.set(false);
            return of([]);
          }
          // "+ Add" ends every list, including an empty or failed search, so a missing company can always be added.
          return this.eventsService.searchOrganizations(query).pipe(
            map((response) => {
              this.orgSearchHasError.set(false);
              return [...response.data, ORG_SEARCH_ADD_COMPANY_OPTION];
            }),
            catchError(() => {
              if (!this.orgSearchHasError()) {
                this.orgSearchHasError.set(true);
                this.messageService.add({
                  severity: 'error',
                  summary: 'Error',
                  detail: 'Failed to search companies. Please try again.',
                });
              }
              return of([ORG_SEARCH_ADD_COMPANY_OPTION]);
            })
          );
        })
      ),
      { initialValue: [] }
    );
  }
}
