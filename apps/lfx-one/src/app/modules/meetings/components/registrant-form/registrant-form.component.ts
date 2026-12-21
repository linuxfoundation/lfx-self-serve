// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { OrganizationSearchComponent } from '@components/organization-search/organization-search.component';
import { UserSearchComponent } from '@components/user-search/user-search.component';
import { PEOPLE_SEARCH_GROUPS_HELP, PEOPLE_SEARCH_PLACEHOLDER } from '@lfx-one/shared/constants';
import { MeetingRegistrant } from '@lfx-one/shared/interfaces';
import { filter, take } from 'rxjs';

@Component({
  selector: 'lfx-registrant-form',
  imports: [ReactiveFormsModule, InputTextComponent, CheckboxComponent, OrganizationSearchComponent, UserSearchComponent],
  templateUrl: './registrant-form.component.html',
})
export class RegistrantFormComponent {
  // Inputs
  public form = input.required<FormGroup>();
  public registrant = input<MeetingRegistrant | null>(null);
  /** Skips the search step entirely — for callers that already own their own search field. */
  public manualOnly = input<boolean>(false);

  // Output event for when a user is selected from search (for direct add)
  public readonly onUserSelected = output<void>();

  // State to track whether we're showing search or individual fields
  public showIndividualFields = signal(false);

  /** The people search's shared copy (#7346): it searches the `committee_member` index. */
  protected readonly searchPlaceholder = PEOPLE_SEARCH_PLACEHOLDER;
  protected readonly groupsHelp = PEOPLE_SEARCH_GROUPS_HELP;

  public constructor() {
    // If we have an existing registrant, show individual fields immediately
    // Using toObservable to specifically track only registrant changes
    toObservable(this.registrant)
      .pipe(
        filter((registrant) => registrant !== null),
        take(1)
      )
      .subscribe(() => {
        this.showIndividualFields.set(true);
      });

    // An input can't be read in the constructor, so bridge it through an observable.
    toObservable(this.manualOnly)
      .pipe(filter(Boolean), take(1))
      .subscribe(() => {
        this.showIndividualFields.set(true);
      });
  }

  /**
   * Handle user selection from search component
   * The form controls are already populated by the search component
   * Emit event for parent to add the user directly to the guest list
   */
  public handleUserSelection(): void {
    this.form().markAsDirty();

    const firstName = this.form().get('first_name')?.value?.trim();
    const lastName = this.form().get('last_name')?.value?.trim();

    if (!firstName || !lastName) {
      // Auto-switch to individual fields, preserving all populated controls,
      // and mark the missing field(s) as touched+dirty so validation renders.
      this.showIndividualFields.set(true);
      if (!firstName) {
        this.form().get('first_name')?.markAsTouched();
        this.form().get('first_name')?.markAsDirty();
      }
      if (!lastName) {
        this.form().get('last_name')?.markAsTouched();
        this.form().get('last_name')?.markAsDirty();
      }
      return;
    }

    this.form().get('first_name')?.setValue(firstName);
    this.form().get('last_name')?.setValue(lastName);
    this.onUserSelected.emit();
  }

  /**
   * Switch to manual entry mode when user clicks "Enter details manually"
   */
  public switchToManualEntry(): void {
    const hostValue = this.form().get('host')?.value;
    this.form().reset();
    this.form().get('host')?.setValue(hostValue);
    this.showIndividualFields.set(true);
  }

  /**
   * Go back to search mode
   */
  public backToSearch(): void {
    // Reset form but preserve host checkbox
    const hostValue = this.form().get('host')?.value;
    this.form().reset();
    this.form().get('host')?.setValue(hostValue);

    // Switch back to search mode
    this.showIndividualFields.set(false);
  }
}
