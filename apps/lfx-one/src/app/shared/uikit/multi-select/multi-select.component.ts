// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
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
  output,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { UiInputSize, UiOption } from '@lfx-one/shared/interfaces';

import { UiBadgeComponent } from '../badge/badge.component';
import { UiCheckboxComponent } from '../checkbox/checkbox.component';
import { UiOptionHost } from '../select/option-host';
import { UiOptionComponent } from '../select/option.component';
import { UiTooltipDirective } from '../tooltip/tooltip.directive';

/**
 * Picks several values from a known list. The trigger shows the field's name and, once something is picked, a count. The choices are the same
 * projected `lfx-ui-option` rows the select uses, optionally grouped with `lfx-ui-option-group` and divided with `lfx-ui-option-separator`:
 *
 * ```html
 * <lfx-ui-multi-select label="Environments" [(values)]="environments">
 *   <lfx-ui-option value="prod" label="Production" />
 *   <lfx-ui-option value="preview" label="Preview" />
 * </lfx-ui-multi-select>
 * ```
 *
 * Each row is a checkbox and, on the row under the pointer or the keyboard focus, an "Only" button that picks that value and drops the rest.
 * Picking a row keeps the list open. `values` is the list of picked `value`s, in the order they were picked, and the form value is the same
 * `string[]`. Works with `[(values)]` and with Angular forms (`formControlName`, `formControl`). The count is the number of `values`, whether or
 * not a row exists for each, so a page that removes options should drop their values too.
 *
 * When the trigger is too narrow for the name, hovering or focusing it shows the full name in a tooltip; the tooltip stays off otherwise and while the list is open.
 * The trigger is a disclosure button (`aria-expanded`, `aria-controls`) and the list is a labelled group of real checkboxes and buttons: focus
 * moves into it when it opens. Each checkbox is named by its option's `label`; the Only button is named "Only" plus that label.
 *
 * Keyboard: Enter, Space, Arrow Down or Arrow Up on the trigger opens the list and focuses the first picked row, or the first row that can be
 * picked. Arrow Up and Arrow Down move between rows, Home and End to the first and last, Arrow Right moves from a row's checkbox to its Only
 * button and Arrow Left back. Space toggles a checkbox, Enter toggles it or presses Only. Escape closes the list and returns focus to the
 * trigger; Tab closes it and moves on from the trigger, and Shift+Tab closes it and stops on the trigger. Nothing is picked or dropped by
 * closing. A `selectAllLabel` adds a first row that picks enabled options up to `maxValues`, or drops the enabled picks when all are picked or the cap is reached. Use it for filters and settings with a few known values; for one value use the select, and for a long searchable list the combobox.
 *
 * `searchable` adds a search field above the rows: it takes focus when the list opens, hides rows whose label does not contain the typed text
 * (bolding the match) and says so when none does. Arrow Down moves from it to the first shown row, Arrow Up from the first row back to it, and
 * Home, End, Arrow Left and Arrow Right keep editing the text. The text clears when the list closes. `maxValues` caps how many values can be
 * picked: once reached, the other rows' checkboxes are disabled until one is dropped, and a status line says so. If no shown checkbox can
 * take focus, Arrow Down from search enters the first shown Only action instead.
 *
 * A disabled option is skipped by the arrow keys and has no Only action. Give it a `disabledReason` (for a choice that is not available yet,
 * "Coming soon") and its checkbox stays in the arrow-key order instead, `aria-disabled` and unable to toggle, with the reason in a tooltip on
 * hover and keyboard focus. Opening the list never lands on such a row while another can be picked.
 */
@Component({
  selector: 'lfx-ui-multi-select',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, UiBadgeComponent, UiCheckboxComponent, UiTooltipDirective],
  providers: [{ provide: UiOptionHost, useExisting: UiMultiSelectComponent }],
  templateUrl: './multi-select.component.html',
  styleUrl: './multi-select.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
})
export class UiMultiSelectComponent extends UiOptionHost implements ControlValueAccessor {
  private readonly baseId = inject(_IdGenerator).getId('lfx-ui-multi-select-');
  private readonly ngControl = inject(NgControl, { self: true, optional: true });
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly origin = viewChild.required(CdkOverlayOrigin);
  private readonly nameEl = viewChild.required<ElementRef<HTMLElement>>('nameEl');
  private readonly optionComponents = contentChildren(UiOptionComponent, { descendants: true });
  public override readonly multiple = true;

  /** The field's name, shown in the trigger and used as its accessible name. Without one, set `ariaLabel`. */
  public readonly label = input<string>('');
  /** Accessible name when there is no visible `label`. */
  public readonly ariaLabel = input<string>('');
  /** `tiny` 24px, `small` 32px, `medium` 40px. Pair it with the `tiny`, `default` or `large` button. */
  public readonly size = input<UiInputSize>('medium');
  /** Disables the field. Forms can also disable it. */
  public readonly disabled = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** The `value`s of the picked options, in the order they were picked. Supports two-way binding with `[(values)]`. */
  public readonly values = model<string[]>([]);
  /** Label of a "Select all" row above the options. No row without it. */
  public readonly selectAllLabel = input<string>('');
  /** Adds a search field that filters the rows by label. */
  public readonly searchable = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Placeholder and accessible name of the search field. */
  public readonly searchPlaceholder = input<string>('Search');
  /** Most values that can be picked; no cap when null. */
  public readonly maxValues = input<number | null>(null);
  /** Emits `true` when the list opens and `false` when it closes. */
  public readonly openChange = output<boolean>();

  protected readonly triggerId = this.baseId;
  protected readonly panelId = `${this.baseId}-panel`;
  protected readonly open = signal(false);
  protected readonly panelWidth = signal(0);
  protected readonly formDisabled = signal(false);
  /** The search field's text, trimmed and lower-cased when matched; cleared when the list closes. */
  protected readonly query = signal('');
  protected readonly isDisabled: Signal<boolean> = computed(() => this.disabled() || this.formDisabled());
  // The panel closes when the field is disabled under it.
  protected readonly expanded: Signal<boolean> = computed(() => this.open() && !this.isDisabled());
  protected readonly name: Signal<string> = computed(() => this.label() || this.ariaLabel());
  protected readonly count: Signal<number> = computed(() => this.values().length);
  protected readonly accessibleName: Signal<string> = computed(() => (this.count() > 0 ? `${this.name()}, ${this.count()} selected` : this.name()));
  // True while the field's name is cut off by the trigger's width; the name tooltip only shows then.
  protected readonly truncated = signal(false);
  protected readonly tooltipOff: Signal<boolean> = computed(() => this.expanded() || !this.truncated());
  /** Values of the options that can be picked, in document order. */
  private readonly pickableValues: Signal<string[]> = computed(() =>
    this.optionComponents()
      .map((option) => option.item)
      .filter((option) => !option.disabled)
      .map((option) => option.value)
  );
  protected readonly allPicked: Signal<boolean> = computed(() => {
    const pickable = this.pickableValues();
    return pickable.length > 0 && pickable.every((value) => this.values().includes(value));
  });
  /** Select all is unavailable when there are no enabled choices, or the cap leaves none able to change. */
  protected readonly nothingPickable: Signal<boolean> = computed(
    () => this.pickableValues().length === 0 || (this.atLimit() && !this.pickableValues().some((value) => this.values().includes(value)))
  );
  protected readonly somePicked: Signal<boolean> = computed(() => !this.allPicked() && this.pickableValues().some((value) => this.values().includes(value)));
  /** True once `maxValues` values are picked: the other rows cannot be picked until one is dropped. */
  protected readonly atLimit: Signal<boolean> = computed(() => {
    const max = this.maxValues();
    return max !== null && this.values().length >= max;
  });
  private readonly needle: Signal<string> = computed(() => (this.searchable() ? this.query().trim().toLowerCase() : ''));
  /** True while the search hides every row. */
  protected readonly noMatches: Signal<boolean> = computed(
    () => !!this.needle() && this.optionComponents().every((option) => !option.item.label.toLowerCase().includes(this.needle()))
  );
  protected readonly triggerClasses: Signal<string> = this.initTriggerClasses();
  protected readonly chevronClasses: Signal<string> = this.initChevronClasses();

  private onChange: ((values: string[]) => void) | null = null;
  private onTouched: (() => void) | null = null;

  public constructor() {
    super();
    if (this.ngControl) this.ngControl.valueAccessor = this;
    afterNextRender(() => {
      const name = this.nameEl().nativeElement;
      const measure = (): void => this.truncated.set(name.scrollWidth > name.clientWidth);
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      // The name's box changes with the trigger's width, the count badge and the name itself.
      const observer = new ResizeObserver(measure);
      observer.observe(name);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  public writeValue(values: string[] | null): void {
    this.values.set(values ?? []);
  }

  public registerOnChange(fn: (values: string[]) => void): void {
    this.onChange = fn;
  }

  public registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  public setDisabledState(isDisabled: boolean): void {
    this.formDisabled.set(isDisabled);
    if (isDisabled) this.closePanel();
  }

  public isSelected(option: UiOption): boolean {
    return this.values().includes(option.value);
  }

  // Rows take real focus here, so there is no list highlight for the host to track.
  public isActive(): boolean {
    return false;
  }

  public override isVisible(option: UiOption): boolean {
    const needle = this.needle();
    return !needle || option.label.toLowerCase().includes(needle);
  }

  public override matchRange(option: UiOption): [number, number] | null {
    const needle = this.needle();
    const start = needle ? option.label.toLowerCase().indexOf(needle) : -1;
    return start < 0 ? null : [start, start + needle.length];
  }

  /** An unpicked row cannot be picked once `maxValues` is reached. */
  public override isLocked(option: UiOption): boolean {
    return this.atLimit() && !this.isSelected(option);
  }

  public pick(option: UiOption): void {
    if (option.disabled || this.isDisabled() || this.isLocked(option)) return;
    this.commit(this.isSelected(option) ? this.values().filter((value) => value !== option.value) : [...this.values(), option.value]);
  }

  public override only(option: UiOption): void {
    if (option.disabled || this.isDisabled()) return;
    // Only on the sole pick is not a change: the control stays pristine.
    if (this.values().length === 1 && this.values()[0] === option.value) return;
    this.commit([option.value]);
  }

  public highlight(): void {
    // Rows take real focus here; hover is styled by CSS.
  }

  /** Picks enabled options up to the cap, or drops them when all are picked or the cap is reached; disabled picks stay. */
  protected toggleAll(): void {
    const pickable = this.pickableValues();
    if (this.isDisabled() || this.nothingPickable()) return;
    const kept = this.values().filter((value) => !pickable.includes(value));
    if (this.allPicked() || this.atLimit()) {
      if (kept.length !== this.values().length) this.commit(kept);
      return;
    }
    const added = pickable.filter((value) => !this.values().includes(value));
    const max = this.maxValues();
    this.commit([...this.values(), ...(max === null ? added : added.slice(0, Math.max(0, max - this.values().length)))]);
  }

  // A click on the row's padding toggles too; the checkbox handles its own clicks.
  protected onSelectAllRowClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.toggleAll();
  }

  protected toggle(): void {
    if (this.open()) this.closePanel();
    else this.openPanel();
  }

  protected onTriggerKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (this.open()) this.focusFirst();
      else this.openPanel();
    } else if (event.key === 'Escape' && this.open()) {
      event.preventDefault();
      // A multi-select inside a modal must not close the modal as well.
      event.stopPropagation();
      this.closePanel();
    }
  }

  protected onTriggerBlur(event: FocusEvent): void {
    if (!this.open()) {
      this.onTouched?.();
      return;
    }
    // Focus moving into the list keeps it open; moving anywhere else leaves the field.
    const next = event.relatedTarget as Node | null;
    if (next && !this.panel()?.contains(next)) this.leave();
  }

  protected onQueryInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected onPanelKeydown(event: KeyboardEvent): void {
    // Input-method candidate navigation belongs to the composing field, not the list.
    if (event.isComposing || event.keyCode === 229) return;
    const target = event.target as HTMLElement;
    if (target.matches(this.searchSelector()) && this.onSearchKeydown(event)) return;
    const column = target.matches(this.actionSelector()) ? this.actionSelector() : this.boxSelector();
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        this.closePanel(true);
        break;
      case 'Tab': {
        // Backward, the trigger is where focus stops, as in Select; forward, the browser moves on from it.
        if (event.shiftKey) event.preventDefault();
        // The panel is still mounted when the browser moves focus, so keep it out of the tab order; focus then goes back to the trigger first.
        const group = this.panel();
        if (group) group.inert = true;
        this.closePanel(true);
        break;
      }
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const rows = this.controls(column);
        const next = rows.indexOf(target) + (event.key === 'ArrowDown' ? 1 : -1);
        // Not wrapping, as the pattern asks. From the panel itself, Arrow Down enters the first row; Arrow Up from the first row returns to the search.
        if (!rows.includes(target)) this.focusFirst();
        else if (next < 0 && this.searchable()) this.searchInput()?.focus();
        else rows[next]?.focus();
        break;
      }
      case 'Home':
      case 'End': {
        event.preventDefault();
        const rows = this.controls(column);
        (event.key === 'Home' ? rows[0] : rows[rows.length - 1])?.focus();
        break;
      }
      case 'ArrowRight':
      case 'ArrowLeft': {
        const row = target.closest('lfx-ui-option');
        const sibling = row?.querySelector<HTMLElement>(event.key === 'ArrowRight' ? this.actionSelector() : this.boxSelector());
        if (!sibling) break;
        event.preventDefault();
        sibling.focus();
        break;
      }
      case 'Enter':
        // A checkbox ignores Enter natively; the library has it toggle like Space.
        if (target.matches(this.boxSelector())) {
          event.preventDefault();
          if (!event.repeat) target.click();
        }
        break;
    }
  }

  protected onPanelFocusout(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (!next) {
      // The focused row can be removed while the list is open: once the page has settled, focus returns to the first row instead of the body.
      afterNextRender(
        () => {
          if (this.open() && this.document.activeElement === this.document.body) this.focusFirst();
        },
        { injector: this.injector }
      );
    } else if (!this.panel()?.contains(next) && !this.trigger().contains(next)) this.leave();
  }

  protected onOutsideClick(event: MouseEvent): void {
    if (!this.trigger().contains(event.target as Node)) this.leave();
  }

  // Wait for the rows to render, then move focus into the panel: to the search field when there is one.
  protected onAttach(): void {
    afterNextRender(() => (this.searchable() ? this.searchInput()?.focus() : this.focusFirst()), { injector: this.injector });
  }

  protected closePanel(returnFocus = false): void {
    const wasOpen = this.open();
    // Focus moves while the trigger and the panel are still in the page.
    if (wasOpen && returnFocus) this.trigger().focus();
    this.open.set(false);
    this.query.set('');
    if (wasOpen) this.openChange.emit(false);
  }

  private initTriggerClasses(): Signal<string> {
    return computed(() => {
      // Library recipe (same as Input): 1px ring at rest, stronger ring plus a 4px halo when focused or open (accent).
      const interactive =
        'cursor-pointer hover:edge-control-hover focus-visible:shadow-[0_0_0_1px_theme(colors.ui.accent.500),0_0_0_4px_theme(colors.ui.accent.100)] aria-expanded:shadow-[0_0_0_1px_theme(colors.ui.accent.500),0_0_0_4px_theme(colors.ui.accent.100)]';
      // A disabled field keeps the resting ring only, so it does not look interactive on hover.
      const ring = this.isDisabled() ? 'edge-control cursor-not-allowed' : `edge-control ${interactive}`;
      const fill = this.isDisabled() ? 'bg-ui-neutral-50 text-ui-neutral-500' : 'bg-ui-background-100 text-ui-neutral-900';
      // forced-colors: shadows vanish, so a real border keeps the field visible and an outline marks focus.
      const border = this.isDisabled() ? 'forced-colors:border-[color:GrayText]' : 'forced-colors:border-[color:CanvasText]';
      const forced = `forced-colors:border ${border} forced-colors:focus-visible:outline forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-offset-2 forced-colors:focus-visible:outline-[color:Highlight]`;
      const size: UiInputSize = this.size();
      const heights = { tiny: 'h-ui-tiny', small: 'h-ui-small', medium: 'h-ui-medium' };
      // Exact px (14px root): 8 and 10px radii have no token; side padding and gap per size.
      const radii = { tiny: 'rounded-[8px]', small: 'rounded-[10px]', medium: 'rounded-ui-sm' };
      const pads = { tiny: 'px-[8px] gap-[4px]', small: 'px-[10px] gap-[6px]', medium: 'px-[12px] gap-[8px]' };
      const text = size === 'tiny' ? 'label-12' : 'label-14';
      return `flex w-full select-none items-center outline-none transition-shadow duration-ui-base ease-ui-standard motion-reduce:transition-none ${heights[size]} ${radii[size]} ${pads[size]} ${text} ${fill} ${ring} ${forced}`;
    });
  }

  private initChevronClasses(): Signal<string> {
    // Exact px (14px root): the library's chevron is 10px in the tiny field and 12px in the others.
    return computed(() => `inline-flex shrink-0 items-center text-ui-neutral-600 ${this.size() === 'tiny' ? 'text-[10px]' : 'text-[12px]'}`);
  }

  private commit(values: string[]): void {
    this.values.set(values);
    this.onChange?.(values);
  }

  // Focus left the field for somewhere else: close without stealing it back.
  private leave(): void {
    this.closePanel();
    this.onTouched?.();
  }

  private openPanel(): void {
    if (this.isDisabled() || this.open()) return;
    this.panelWidth.set(this.trigger().offsetWidth);
    this.open.set(true);
    this.openChange.emit(true);
  }

  // The first picked row, or the first row that can be picked; the panel itself when no row can.
  private focusFirst(): void {
    const boxes = this.controls(this.boxSelector());
    const pickable = boxes.filter((box) => box.getAttribute('aria-disabled') !== 'true');
    (pickable.find((box) => (box as HTMLInputElement).checked) ?? pickable[0] ?? boxes[0] ?? this.panel())?.focus();
  }

  /**
   * Keys in the search field edit its text, except Arrow Down (into the rows) and Enter (nothing to submit). Returns false for Escape and
   * Tab, which then close the list exactly as from a row.
   */
  private onSearchKeydown(event: KeyboardEvent): boolean {
    if (event.key === 'Escape' || event.key === 'Tab') return false;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      // Prefer a checkbox; at the cap every matching checkbox may be locked while Only can still replace the selection.
      (this.controls(this.boxSelector())[0] ?? this.controls(this.actionSelector())[0])?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault();
    }
    return true;
  }

  // Rows the search hides carry `hidden` and are skipped, like disabled ones.
  private boxSelector(): string {
    return '[data-ui-select-all] input[type="checkbox"]:not(:disabled), lfx-ui-option:not(.hidden) input[type="checkbox"]:not(:disabled)';
  }

  private actionSelector(): string {
    return 'lfx-ui-option:not(.hidden) [data-ui-option-action] button';
  }

  private searchSelector(): string {
    return '[data-ui-multi-select-search]';
  }

  private searchInput(): HTMLInputElement | null {
    return this.panel()?.querySelector<HTMLInputElement>(this.searchSelector()) ?? null;
  }

  private controls(selector: string): HTMLElement[] {
    return Array.from(this.panel()?.querySelectorAll<HTMLElement>(selector) ?? []);
  }

  private trigger(): HTMLElement {
    return this.origin().elementRef.nativeElement;
  }

  private panel(): HTMLElement | null {
    return this.document.getElementById(this.panelId);
  }
}
