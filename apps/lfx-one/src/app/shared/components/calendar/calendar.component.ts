// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterRenderEffect, Component, ElementRef, inject, input, output, Renderer2 } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { DatePickerModule } from 'primeng/datepicker';

@Component({
  selector: 'lfx-calendar',
  imports: [DatePickerModule, ReactiveFormsModule],
  templateUrl: './calendar.component.html',
  styleUrls: ['./calendar.component.scss'],
})
export class CalendarComponent {
  private readonly renderer = inject(Renderer2);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  public form = input.required<FormGroup>();
  public control = input.required<string>();

  // Essential properties for our use case
  public readonly label = input<string>('');
  /** Id applied to the focusable input — pair with an external `<label for>` when no `label` is passed. */
  public readonly inputId = input<string>();
  public readonly placeholder = input<string>('');
  public readonly disabled = input<boolean>(false);
  public readonly required = input<boolean>(false);
  public readonly showButtonBar = input<boolean>(false);
  public readonly dateFormat = input<string>('mm/dd/yy');
  public readonly size = input<'small' | 'large'>('small');
  public readonly minDate = input<Date | null>(null);
  public readonly maxDate = input<Date | null>(null);
  public readonly appendTo = input<string | undefined>(undefined);
  public readonly styleClass = input<string>('w-full');

  /** Id of the message describing the field's error, and whether it is in error. */
  public readonly describedBy = input<string | undefined>();
  public readonly invalid = input<boolean>(false);

  // Events
  public readonly onSelect = output<any>();

  public constructor() {
    // p-datepicker takes none of these aria attributes for its native input, so they are set on it after render, as in lfx-autocomplete.
    afterRenderEffect(() => {
      const inputElement = this.host.nativeElement.querySelector('input');
      if (!inputElement) {
        return;
      }
      const describedBy = this.describedBy();
      if (describedBy) {
        this.renderer.setAttribute(inputElement, 'aria-describedby', describedBy);
      } else {
        this.renderer.removeAttribute(inputElement, 'aria-describedby');
      }
      if (this.invalid()) {
        this.renderer.setAttribute(inputElement, 'aria-invalid', 'true');
      } else {
        this.renderer.removeAttribute(inputElement, 'aria-invalid');
      }
      if (this.required()) {
        this.renderer.setAttribute(inputElement, 'aria-required', 'true');
      } else {
        this.renderer.removeAttribute(inputElement, 'aria-required');
      }
    });
  }

  protected handleSelect(event: any): void {
    this.onSelect.emit(event);
  }
}
