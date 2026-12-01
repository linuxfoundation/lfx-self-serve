// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, ElementRef, inject, input, signal, viewChildren } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { EMAIL_VERIFICATION_CODE_LENGTH } from '@lfx-one/shared/constants';

/**
 * A one-time code in equal boxes, one digit each, as a form control whose value is the digits typed so far (#6497). A typed digit
 * shows as a dot and moves to the next box; Backspace moves back; the arrow keys move between boxes; pasting, or a code the
 * browser fills in, spreads across the boxes.
 */
@Component({
  selector: 'lfx-verification-code-input',
  templateUrl: './verification-code-input.component.html',
  host: { class: 'block' },
})
export class VerificationCodeInputComponent implements ControlValueAccessor {
  private readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly boxes = viewChildren<ElementRef<HTMLInputElement>>('box');

  /** Names the group of boxes, such as "6-digit verification code". */
  public readonly ariaLabel = input<string>(`${EMAIL_VERIFICATION_CODE_LENGTH}-digit verification code`);
  public readonly testId = input<string>('verification-code');

  protected readonly digits = signal<string[]>(this.empty());
  protected readonly disabled = signal(false);

  private onChange: ((value: string) => void) | null = null;
  private onTouched: (() => void) | null = null;

  public constructor() {
    // The forms directive on this element reads the accessor from here, as the uikit inputs do.
    if (this.ngControl) this.ngControl.valueAccessor = this;
  }

  public writeValue(value: string | null): void {
    const chars = (value ?? '').replace(/\D/g, '').slice(0, EMAIL_VERIFICATION_CODE_LENGTH).split('');
    this.digits.set(this.empty().map((_, index) => chars[index] ?? ''));
  }

  public registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  public setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  /** Puts the cursor in the first empty box, or the last one when the code is complete. */
  public focus(): void {
    const index = this.digits().findIndex((digit) => !digit);
    this.focusBox(index === -1 ? EMAIL_VERIFICATION_CODE_LENGTH - 1 : index);
  }

  protected onInput(index: number, event: Event): void {
    const box = event.target as HTMLInputElement;
    const typed = box.value.replace(/\D/g, '');
    if (typed.length > 1) {
      // A browser-filled code lands in one box: spread it, from the start when it is a whole code.
      this.fill(typed.length >= EMAIL_VERIFICATION_CODE_LENGTH ? 0 : index, typed);
      return;
    }
    this.setDigit(index, typed);
    // A non-digit is dropped, so the box shows what the value holds.
    box.value = typed;
    if (typed) this.focusBox(index + 1);
  }

  protected onKeydown(index: number, event: KeyboardEvent): void {
    if (event.key === 'Backspace' && !this.digits()[index] && index > 0) {
      event.preventDefault();
      this.setDigit(index - 1, '');
      this.focusBox(index - 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusBox(index - 1);
    } else if (event.key === 'ArrowRight' && index < EMAIL_VERIFICATION_CODE_LENGTH - 1) {
      event.preventDefault();
      this.focusBox(index + 1);
    }
  }

  protected onPaste(index: number, event: ClipboardEvent): void {
    const pasted = (event.clipboardData?.getData('text') ?? '').replace(/\D/g, '');
    event.preventDefault();
    if (!pasted) return;
    this.fill(pasted.length >= EMAIL_VERIFICATION_CODE_LENGTH ? 0 : index, pasted);
  }

  protected onFocus(event: FocusEvent): void {
    (event.target as HTMLInputElement).select();
  }

  protected onBlur(): void {
    this.onTouched?.();
  }

  private fill(start: number, typed: string): void {
    const digits = [...this.digits()];
    const chars = typed.slice(0, EMAIL_VERIFICATION_CODE_LENGTH - start).split('');
    chars.forEach((char, offset) => (digits[start + offset] = char));
    this.digits.set(digits);
    this.emit();
    this.focusBox(Math.min(start + chars.length, EMAIL_VERIFICATION_CODE_LENGTH - 1));
  }

  private setDigit(index: number, digit: string): void {
    this.digits.update((digits) => digits.map((current, position) => (position === index ? digit : current)));
    this.emit();
  }

  private emit(): void {
    this.onChange?.(this.digits().join(''));
  }

  private focusBox(index: number): void {
    this.boxes()[index]?.nativeElement.focus();
  }

  private empty(): string[] {
    return Array.from({ length: EMAIL_VERIFICATION_CODE_LENGTH }, () => '');
  }
}
