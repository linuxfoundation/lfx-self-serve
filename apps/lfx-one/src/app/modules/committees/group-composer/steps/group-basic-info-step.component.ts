// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, Signal } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { GROUP_NAME_MAX_LENGTH } from '@lfx-one/shared/constants';
import type { ParentCommitteeOption } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { controlValueSignal, touchedInvalidSignal } from '@shared/utils/form-control-signals.util';

/** Step 2 of the Create Group composer: name, parent group, description and website. */
@Component({
  selector: 'lfx-group-basic-info-step',
  imports: [ReactiveFormsModule, UiButtonComponent, UiInputComponent, UiSelectComponent, UiOptionComponent, UiTextareaComponent],
  templateUrl: './group-basic-info-step.component.html',
})
export class GroupBasicInfoStepComponent {
  public readonly form = input.required<FormGroup>();
  /** Groups the new one can sit under; the empty value means top-level. */
  public readonly parentOptions = input.required<ParentCommitteeOption[]>();

  /** True when the project's groups could not be loaded. */
  public readonly parentLoadFailed = input(false);

  public readonly retryParents = output<void>();

  protected readonly nameMaxLength = GROUP_NAME_MAX_LENGTH;

  private readonly nameInvalid = touchedInvalidSignal(this.form, 'name');
  private readonly websiteInvalid = touchedInvalidSignal(this.form, 'website');
  private readonly description = controlValueSignal<string>(this.form, 'description');

  protected readonly nameError: Signal<string> = computed(() => (this.nameInvalid() ? 'Group name is required' : ''));
  protected readonly websiteError: Signal<string> = computed(() => (this.websiteInvalid() ? 'Please enter a valid URL' : ''));
  protected readonly descriptionCount: Signal<number> = computed(() => (this.description() ?? '').length);

  /** Stores the website without the spaces a paste can bring along. */
  protected trimWebsite(): void {
    const control = this.form().controls['website'];
    const value = control.value ?? '';
    if (value !== value.trim()) {
      control.setValue(value.trim());
    }
  }
}
