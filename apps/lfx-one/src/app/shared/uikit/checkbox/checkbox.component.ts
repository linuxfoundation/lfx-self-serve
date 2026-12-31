// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { booleanAttribute, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, model, signal, Signal } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

import { UiTooltipDirective } from '../tooltip/tooltip.directive';

/**
 * 16px checkbox for independent options applied on save. A native checkbox sits under the visual, so Space,
 * focus and form behaviour are the browser's. Use `[(checked)]` or a reactive-forms control (`formControlName`, `[formControl]`).
 * Clicking an indeterminate checkbox clears `indeterminate` and toggles `checked`. Only the user and `[(indeterminate)]` change `indeterminate`;
 * a form control writing a value leaves it alone, so a select-all parent keeps its mixed state.
 *
 * A disabled checkbox takes no focus. With a `disabledReason` it stays focusable instead: the native input carries `aria-disabled="true"`,
 * refuses to toggle, and shows the reason in a tooltip on hover of the checkbox and its label (or `reasonArea`) and on keyboard focus,
 * also read as its description.
 */
@Component({
  selector: 'lfx-ui-checkbox',
  imports: [UiTooltipDirective],
  templateUrl: './checkbox.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: UiCheckboxComponent, multi: true }],
  host: {
    class: 'inline-flex',
    'data-testid': 'ui-checkbox',
  },
})
export class UiCheckboxComponent implements ControlValueAccessor {
  private readonly hostElement: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Visible label, shown after the box. Leave empty for a box with no text and set `ariaLabel`. */
  public readonly label = input<string>('');
  /** Accessible name. Required when `label` is empty, or the checkbox is announced without a name. Ignored when `label` is set. */
  public readonly ariaLabel = input<string>('');
  /** Native `name` attribute. Native form reset is not supported; use `[(checked)]` or reactive forms. */
  public readonly name = input<string>('');
  /** Disables the checkbox. With reactive forms, disable the control instead (Angular warns when `[disabled]` sits next to `formControl`). */
  public readonly disabled = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Why the checkbox is disabled. Applies only while it is disabled: it keeps the box focusable, and shows the text in a tooltip and as its description. */
  public readonly disabledReason = input<string>('');
  /** Element whose hover also shows the reason, such as the multi-select row around the box. Defaults to the checkbox and its label. */
  public readonly reasonArea = input<HTMLElement | null>(null);
  /** Whether the box is checked. Supports two-way binding with `[(checked)]`. */
  public readonly checked = model<boolean>(false);
  /** Shows the mixed dash, for a parent whose children are partly selected. Wins over `checked` visually. Supports `[(indeterminate)]`. */
  public readonly indeterminate = model<boolean>(false);

  protected readonly formDisabled = signal(false);
  protected readonly isDisabled: Signal<boolean> = this.initIsDisabled();
  protected readonly isExplained: Signal<boolean> = computed(() => this.isDisabled() && this.disabledReason().trim() !== '');
  protected readonly reasonHoverArea: Signal<HTMLElement> = computed(() => this.reasonArea() ?? this.hostElement);
  protected readonly isOn: Signal<boolean> = this.initIsOn();
  protected readonly boxClasses: Signal<string> = this.initBoxClasses();
  protected readonly labelClasses: Signal<string> = this.initLabelClasses();

  private onChangeFn?: (value: boolean) => void;
  private onTouchedFn?: () => void;

  public writeValue(value: boolean | null): void {
    this.checked.set(!!value);
  }

  public registerOnChange(fn: (value: boolean) => void): void {
    this.onChangeFn = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.formDisabled.set(isDisabled);
  }

  protected onClick(event: Event): void {
    if (this.isExplained()) event.preventDefault();
  }

  protected onChange(event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    this.checked.set(value);
    this.indeterminate.set(false);
    this.onChangeFn?.(value);
  }

  protected onBlur(): void {
    this.onTouchedFn?.();
  }

  private initIsDisabled(): Signal<boolean> {
    return computed(() => this.disabled() || this.formDisabled());
  }

  private initIsOn(): Signal<boolean> {
    return computed(() => this.checked() || this.indeterminate());
  }

  private initBoxClasses(): Signal<string> {
    return computed(() => {
      // Exact px, not rem: 14px root. 16px box with a 5px radius (library radius-xs minus the 1px ring).
      // ring-0 on focus matches the library: its focus style replaces the ring with the focus shadow.
      // forced-colors: ring and fill vanish, so a real CanvasText border and a Highlight fill keep the box and its state visible.
      const base =
        'm-0 h-[16px] w-[16px] shrink-0 appearance-none rounded-[5px] ring-1 transition-colors duration-ui-base ease-ui-standard motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-0 focus-visible:shadow-focus forced-colors:border';
      if (this.isDisabled()) {
        const state = this.isOn()
          ? 'bg-ui-neutral-400 ring-ui-neutral-400 forced-colors:border-[color:GrayText] forced-colors:bg-[color:GrayText]'
          : 'bg-ui-neutral-50 ring-ui-neutral-alpha-300 forced-colors:border-[color:GrayText]';
        return `${base} ${state} cursor-not-allowed`;
      }
      const state = this.isOn()
        ? 'bg-ui-accent-500 ring-ui-accent-500 forced-colors:border-[color:CanvasText] forced-colors:bg-[color:Highlight]'
        : 'bg-ui-background-100 ring-ui-neutral-alpha-500 hover:bg-ui-neutral-alpha-50 forced-colors:border-[color:CanvasText] forced-colors:bg-[color:Canvas]';
      return `${base} ${state} cursor-pointer`;
    });
  }

  private initLabelClasses(): Signal<string> {
    return computed(() => {
      // 8px gap (library spacing-2).
      const base = 'relative inline-flex items-center gap-[8px] label-14';
      return this.isDisabled() ? `${base} cursor-not-allowed text-ui-neutral-500` : `${base} cursor-pointer text-ui-neutral-900`;
    });
  }
}
