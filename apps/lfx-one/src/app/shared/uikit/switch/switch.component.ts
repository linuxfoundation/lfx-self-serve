// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChildren,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  signal,
  Signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { UiSwitchSize } from '@lfx-one/shared/interfaces';

import { UiOptionComponent } from '../select/option.component';
import { UiSelectComponent } from '../select/select.component';
import { UiSwitchOptionRef } from './switch-option-ref';

/**
 * Segmented control for 2 to 4 mutually exclusive views of the same content (Source / Output, 24h / 7d / 30d). Not an on/off
 * switch: that is `lfx-ui-toggle`. It is a WAI-ARIA radio group: a `role="radiogroup"` of `lfx-ui-switch-option` options, each a
 * visually hidden native radio sharing one `name`, so Tab enters the group once and the arrow keys move and select the choice.
 * Use `[(value)]` or a reactive-forms control (`formControlName`, `[formControl]`). With `collapseToSelect`, options too wide for the
 * host turn into a select of the same size that hugs its content. The width is measured in the browser, so the server renders the switch.
 * The host's width must not follow its content, or it never widens again: keep it a block, or `flex-1 min-w-0` in a row.
 */
@Component({
  selector: 'lfx-ui-switch',
  imports: [UiOptionComponent, UiSelectComponent],
  templateUrl: './switch.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: UiSwitchComponent, multi: true }],
  host: {
    class: 'block',
    '[class.relative]': 'collapseToSelect()',
    'data-testid': 'ui-switch',
  },
})
export class UiSwitchComponent implements ControlValueAccessor {
  // Per-app generator: a module-level counter would drift between SSR requests and the client.
  private readonly generatedName = inject(_IdGenerator).getId('lfx-ui-switch-');
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);

  /** Accessible name of the radio group, such as `View`. Always required: the control has no visible legend. */
  public readonly ariaLabel = input.required<string>();
  /** `tiny` is 24px tall, `small` 32px and `medium` 40px, as for the tiny, default and large buttons. There is no large size. */
  public readonly size = input<UiSwitchSize>('medium');
  /** Native `name` shared by every option. Defaults to a unique generated name, so several switches on a page stay independent. */
  public readonly name = input<string>('');
  /** Disables every option. With reactive forms, disable the control instead (Angular warns when `[disabled]` sits next to `formControl`). */
  public readonly disabled = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Swaps the options for a select, named by `ariaLabel`, while they do not fit the host. Off by default. */
  public readonly collapseToSelect = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** The chosen option's `value`, or `null` when nothing is chosen. Supports two-way binding with `[(value)]`. */
  public readonly value = model<string | null>(null);

  protected readonly options = contentChildren(UiSwitchOptionRef, { descendants: true });
  private readonly trackElement = viewChild.required<ElementRef<HTMLElement>>('track');
  private readonly selectElement = viewChild<UiSelectComponent, ElementRef<HTMLElement>>(UiSelectComponent, { read: ElementRef });
  /** True while the options are wider than the host; only ever set in the browser. */
  private readonly overflowing = signal(false);

  protected readonly formDisabled = signal(false);
  /** True while the select stands in for the options. Read by `lfx-ui-switch-option` to keep its tooltip shut. */
  public readonly collapsed: Signal<boolean> = computed(() => this.collapseToSelect() && this.overflowing());
  /** The select's value: `null` when no option matches, so a removed option does not linger in the trigger. */
  protected readonly selectValue: Signal<string | null> = computed(() => {
    const value = this.value();
    return this.options().some((option) => option.value() === value) ? value : null;
  });
  protected readonly trackClasses: Signal<string> = this.initTrackClasses();

  /** Name the options put on their native input. Read by `lfx-ui-switch-option`. */
  public readonly groupName: Signal<string> = this.initGroupName();
  /** True when the switch is disabled by input or by its form control. Read by `lfx-ui-switch-option`. */
  public readonly isDisabled: Signal<boolean> = this.initIsDisabled();

  private onChangeFn?: (value: string | null) => void;
  private onTouchedFn?: () => void;
  /** True while focus moves from the replaced control to its replacement. */
  private swapping = false;
  /** Created only once collapse is on, so a switch without it costs nothing. */
  private observer?: ResizeObserver;

  public constructor() {
    afterRenderEffect(() => {
      this.options();
      if (!this.collapseToSelect()) return;
      this.observe();
      this.measure();
    });
  }

  public writeValue(value: string | null): void {
    this.value.set(value ?? null);
  }

  public registerOnChange(fn: (value: string | null) => void): void {
    this.onChangeFn = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.formDisabled.set(isDisabled);
  }

  /** Called by `lfx-ui-switch-option` when the user chooses it. */
  public select(value: string): void {
    this.value.set(value);
    this.onChangeFn?.(value);
  }

  protected onSelectChange(value: string | null): void {
    if (value !== null) this.select(value);
  }

  /** Marks the control touched only when focus leaves the group or the collapsed select, not when it moves inside it or between them. */
  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    // During a swap focus briefly goes nowhere; a move to another field is still a real blur.
    if (this.swapping && !next) return;
    // Moves between the radios and the select stay inside the switch.
    if (!next || !this.hostElement.nativeElement.contains(next)) this.onTouchedFn?.();
  }

  private initGroupName(): Signal<string> {
    return computed(() => this.name() || this.generatedName);
  }

  private initIsDisabled(): Signal<boolean> {
    return computed(() => this.disabled() || this.formDisabled());
  }

  private initTrackClasses(): Signal<string> {
    return computed(() => {
      // Exact px, not rem: 14px root. 2px gap; 3px padding (2px on tiny); 10px and 8px radii are library steps with no ui-* utility.
      const base = 'inline-flex items-stretch gap-[2px] bg-ui-neutral-100';
      // With collapse on, the track keeps its full width so a longer label resizes it; collapsed, it sits out of sight past the host's start edge.
      let width = 'w-fit max-w-full';
      if (this.collapsed()) width = 'invisible absolute right-0 top-0 w-max max-w-none';
      else if (this.collapseToSelect()) width = 'w-max max-w-none';
      const sizes = {
        tiny: 'h-ui-tiny rounded-[8px] p-[2px]',
        small: 'h-ui-small rounded-[10px] p-[3px]',
        medium: 'h-ui-medium rounded-ui-sm p-[3px]',
      };
      return `${base} ${width} ${sizes[this.size()]}`;
    });
  }

  private observe(): void {
    if (this.observer || typeof ResizeObserver === 'undefined') return;
    // The host's width changes with its container; the track's width changes with labels and fonts.
    this.observer = new ResizeObserver(() => this.measure());
    this.observer.observe(this.hostElement.nativeElement);
    this.observer.observe(this.trackElement().nativeElement);
    this.destroyRef.onDestroy(() => this.observer?.disconnect());
    this.document.fonts?.ready.then(() => this.measure());
  }

  private measure(): void {
    if (!this.collapseToSelect()) return;
    const host = this.hostElement.nativeElement;
    const style = this.document.defaultView?.getComputedStyle(host);
    // The track only has the host's content box.
    const room = host.clientWidth - (parseFloat(style?.paddingLeft ?? '') || 0) - (parseFloat(style?.paddingRight ?? '') || 0);
    const overflowing = this.trackElement().nativeElement.scrollWidth > room;
    if (overflowing === untracked(this.overflowing)) return;
    const active = this.document.activeElement;
    const hadFocus = this.trackElement().nativeElement.contains(active) || !!this.selectElement()?.nativeElement.contains(active);
    this.overflowing.set(overflowing);
    // The control that held focus is gone or inert now, so hand focus to the one that replaced it.
    if (!hadFocus) return;
    this.swapping = true;
    afterNextRender(() => this.focusControl(), { injector: this.injector });
  }

  private focusControl(): void {
    this.swapping = false;
    // Focus already moved elsewhere, so leave it there.
    const active = this.document.activeElement;
    if (active && active !== this.document.body && !this.hostElement.nativeElement.contains(active)) return;
    const target = this.collapsed()
      ? this.selectElement()?.nativeElement.querySelector<HTMLElement>('[role="combobox"]')
      : (this.trackElement().nativeElement.querySelector<HTMLElement>('input:checked:enabled') ??
        this.trackElement().nativeElement.querySelector<HTMLElement>('input:enabled'));
    target?.focus();
  }
}
