// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, signal, Signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { GROUP_TYPE_OPTIONS } from '@lfx-one/shared/constants';
import type { GroupTypeOption } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiChoiceboxGroupComponent } from '@shared/uikit/choicebox/choicebox-group.component';
import { UiChoiceboxComponent } from '@shared/uikit/choicebox/choicebox.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiSearchInputComponent } from '@shared/uikit/search-input/search-input.component';

/** Step 1 of the Create Group composer: one searchable list of the group types. */
@Component({
  selector: 'lfx-group-type-step',
  imports: [ReactiveFormsModule, UiButtonComponent, UiChoiceboxGroupComponent, UiChoiceboxComponent, UiEmptyStateComponent, UiSearchInputComponent],
  templateUrl: './group-type-step.component.html',
})
export class GroupTypeStepComponent {
  public readonly control = input.required<FormControl<string | null>>();

  protected readonly search = signal('');
  protected readonly options: Signal<GroupTypeOption[]> = this.initOptions();

  private initOptions(): Signal<GroupTypeOption[]> {
    return computed(() => {
      const term = this.search().trim().toLowerCase();
      if (!term) return GROUP_TYPE_OPTIONS;
      return GROUP_TYPE_OPTIONS.filter((option) => `${option.label} ${option.description} ${option.examples}`.toLowerCase().includes(term));
    });
  }
}
