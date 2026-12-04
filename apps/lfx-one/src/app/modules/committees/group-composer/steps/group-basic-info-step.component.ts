// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import type { ParentCommitteeOption } from '@lfx-one/shared/interfaces';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { switchMap } from 'rxjs';

/** Step 2 of the Create Group composer: name, parent group, description and website. */
@Component({
  selector: 'lfx-group-basic-info-step',
  imports: [ReactiveFormsModule, UiInputComponent, UiSelectComponent, UiOptionComponent, UiTextareaComponent],
  templateUrl: './group-basic-info-step.component.html',
})
export class GroupBasicInfoStepComponent {
  public readonly form = input.required<FormGroup>();
  /** Groups the new one can sit under; the empty value means top-level. */
  public readonly parentOptions = input.required<ParentCommitteeOption[]>();

  // Form state isn't a signal; its event stream makes the errors below reactive.
  private readonly formEvent = toSignal(toObservable(this.form).pipe(switchMap((form) => form.events)));

  protected readonly nameError: Signal<string> = computed(() => (this.touchedInvalid('name') ? 'Group name is required' : ''));
  protected readonly websiteError: Signal<string> = computed(() => (this.touchedInvalid('website') ? 'Please enter a valid URL' : ''));
  protected readonly descriptionCount: Signal<number> = computed(() => {
    this.formEvent();
    return (this.form().controls['description'].value ?? '').length;
  });

  private touchedInvalid(name: string): boolean {
    this.formEvent();
    const control = this.form().controls[name];
    return control.touched && control.invalid;
  }
}
