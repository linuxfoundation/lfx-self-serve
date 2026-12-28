// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, model, output, Signal, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { UserSearchComponent } from '@components/user-search/user-search.component';
import {
  FORMATION_LEAD_EMAIL_MAX_LENGTH,
  FORMATION_LEAD_NAME_MAX_LENGTH,
  PEOPLE_SEARCH_PLACEHOLDER,
  PEOPLE_SEARCH_UNLINKED_MARKER,
} from '@lfx-one/shared/constants';
import type { FormationLeadContact, UserSearchResult } from '@lfx-one/shared/interfaces';
import { composeFullName, formatUserLabel } from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';

/**
 * The Formation Lead field of the formation edit drawer (#7827): pick a person from the people search, or type the name and email of a
 * contact without an LFX account. It only holds the value; the drawer validates and saves it. `null` means no lead.
 */
@Component({
  selector: 'lfx-formation-lead-field',
  imports: [UserSearchComponent, UiInputComponent, UiButtonComponent],
  templateUrl: './formation-lead-field.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormationLeadFieldComponent {
  public readonly lead = model<FormationLeadContact | null>(null);
  public readonly disabled = input<boolean>(false);
  public readonly error = input<string | null>(null);
  /** The user moved between the search and manual entry, so a message about the other one no longer applies. */
  public readonly modeChanged = output<void>();

  protected readonly manual = signal(false);
  protected readonly manualName = signal('');
  protected readonly manualEmail = signal('');
  protected readonly searchForm = new FormGroup({ email: new FormControl<string | null>(null) });
  protected readonly placeholder = PEOPLE_SEARCH_PLACEHOLDER;
  /** Matches the CDK overlay container's z-index (styles.scss), so the suggestions open above the drawer. */
  protected readonly suggestionsZIndex = 10000;
  protected readonly unlinkedNote = PEOPLE_SEARCH_UNLINKED_MARKER;
  protected readonly nameMaxLength = FORMATION_LEAD_NAME_MAX_LENGTH;
  protected readonly emailMaxLength = FORMATION_LEAD_EMAIL_MAX_LENGTH;
  /** The committed text of the search box, so it shows the current lead and restores it after a blur without a pick. */
  protected readonly label: Signal<string> = computed(() => {
    const lead = this.lead();
    return lead ? formatUserLabel(lead.name, lead.email) : '';
  });

  /** In manual entry the message sits on the field to fix: the name when it is blank, otherwise the email. */
  protected readonly nameError: Signal<string> = computed(() => (this.lead()?.name.trim() ? '' : (this.error() ?? '')));
  protected readonly emailError: Signal<string> = computed(() => (this.nameError() ? '' : (this.error() ?? '')));

  private readonly picker = viewChild(UserSearchComponent);
  private leadBeforeManual: FormationLeadContact | null = null;

  /** Text typed into the search box and dropped on blur without a pick, so Save does not silently ignore it. */
  public consumeDiscardedText(): string | null {
    return this.picker()?.consumeDiscardedText() ?? null;
  }

  protected onPicked(user: UserSearchResult): void {
    this.lead.set({ name: composeFullName(user.first_name, user.last_name) || user.email, email: user.email });
  }

  protected onCleared(): void {
    this.lead.set(null);
  }

  protected onEnterManually(): void {
    const lead = this.lead();
    this.leadBeforeManual = lead;
    this.manualName.set(lead?.name ?? '');
    this.manualEmail.set(lead?.email ?? '');
    this.manual.set(true);
    this.modeChanged.emit();
  }

  /** Back to the search; a half-typed contact is dropped in favour of the lead shown before. */
  protected onBackToSearch(): void {
    const lead = this.lead();
    if (lead && (!lead.name.trim() || !lead.email.trim())) {
      this.lead.set(this.leadBeforeManual);
    }
    this.manual.set(false);
    this.modeChanged.emit();
  }

  protected onNameTyped(name: string): void {
    this.manualName.set(name);
    this.commitTyped();
  }

  protected onEmailTyped(email: string): void {
    this.manualEmail.set(email);
    this.commitTyped();
  }

  /** Both fields emptied is a deliberate clear: they open filled with the current lead. */
  private commitTyped(): void {
    const name = this.manualName();
    const email = this.manualEmail();
    this.lead.set(name.trim() || email.trim() ? { name, email } : null);
  }
}
