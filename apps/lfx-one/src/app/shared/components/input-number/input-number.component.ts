// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)
import { Component, input } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputTextModule } from 'primeng/inputtext';

@Component({
  selector: 'lfx-input-number',
  imports: [InputTextModule, ReactiveFormsModule, IconFieldModule, InputIconModule],
  templateUrl: './input-number.component.html',
})
export class InputNumberComponent {
  public form = input.required<FormGroup>();
  public control = input.required<string>();
  public id = input<string>();
  /** Id applied to the focusable input — pair with an external `<label for>`. Prefer this over `id` so the host does not get a duplicate id. */
  public inputId = input<string>();
  public size = input<'large' | 'small'>();
  public placeholder = input<string>();
  public autocomplete = input<string>();
  public dataTest = input<string>();
  public icon = input<string>();
  public styleClass = input<string>();
  /** Id of the element describing this input (e.g. its error message) — wired to `aria-describedby`. */
  public describedBy = input<string | null>();
  /** Marks the control invalid for assistive tech; the visible error text is the caller's. */
  public invalid = input<boolean>(false);
  /** Sets `aria-required`; the visible mark belongs to the caller's label. */
  public required = input<boolean>(false);
  /** Native `min` — bounds the spinner arrows and arrow keys. Validation stays the caller's (`Validators.min`). */
  public min = input<number>();
  /** Native `max` — the spinner arrows and arrow keys stop here. Validation stays the caller's (`Validators.max`). */
  public max = input<number>();
}
