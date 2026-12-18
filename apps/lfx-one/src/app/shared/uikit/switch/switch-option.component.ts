// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input, Signal } from '@angular/core';

import { UiTooltipDirective } from '../tooltip/tooltip.directive';
import { UiSwitchOptionRef } from './switch-option-ref';
import { UiSwitchComponent } from './switch.component';

/**
 * One option of an `lfx-ui-switch`: a segment holding a label, an icon, or an icon with `iconOnly`. It wraps a visually hidden native radio.
 * It must sit inside the switch, which owns the shared `name`, the chosen value and the arrow-key behaviour.
 */
@Component({
  selector: 'lfx-ui-switch-option',
  imports: [UiTooltipDirective],
  templateUrl: './switch-option.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: UiSwitchOptionRef, useExisting: UiSwitchOptionComponent }],
  host: {
    class: 'inline-flex',
    'data-testid': 'ui-switch-option',
  },
})
export class UiSwitchOptionComponent implements UiSwitchOptionRef {
  protected readonly group = inject(UiSwitchComponent);

  /** What the switch's value becomes when this option is chosen. */
  public readonly value = input.required<string>();
  /** The option's name. Shown as text, or as a tooltip and screen-reader text when `iconOnly` is set. */
  public readonly label = input.required<string>();
  /** Font Awesome class string for an icon before the label, e.g. `fa-light fa-list`. */
  public readonly icon = input<string>('');
  /** Shows only the icon. The label stays as screen-reader text and as a tooltip. Needs `icon`. */
  public readonly iconOnly = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Number after the label, such as `Active 3`; the collapsed select reads `Active (3)`. `null` shows none. */
  public readonly count = input<number | null>(null);
  /** Disables this option: it keeps its place but cannot be chosen or focused. */
  public readonly disabled = input<boolean, unknown>(false, { transform: booleanAttribute });

  public readonly selectLabel: Signal<string> = computed(() => (this.count() === null ? this.label() : `${this.label()} (${this.count()})`));
  protected readonly isChecked: Signal<boolean> = this.initIsChecked();
  protected readonly isDisabled: Signal<boolean> = this.initIsDisabled();
  protected readonly tooltip: Signal<string> = this.initTooltip();
  protected readonly segmentClasses: Signal<string> = this.initSegmentClasses();

  protected onChange(): void {
    this.group.select(this.value());
  }

  private initIsChecked(): Signal<boolean> {
    return computed(() => this.group.value() === this.value());
  }

  private initIsDisabled(): Signal<boolean> {
    return computed(() => this.disabled() || this.group.isDisabled());
  }

  private initTooltip(): Signal<string> {
    return computed(() => (this.iconOnly() && this.icon() ? this.label() : ''));
  }

  private initSegmentClasses(): Signal<string> {
    return computed(() => {
      // Exact px, not rem: 14px root. Segment radius is the track radius minus its padding (9, 7 and 6px: no ui-* utility); padding and gap are library steps.
      // leading-[20px]: the library keeps a 20px line at every size. Options are weight 400; the checked one is 500.
      // forced-colors:transition-none keeps a half-faded label off screen when the colours swap.
      const base =
        'inline-flex items-center whitespace-nowrap transition-[color,background-color] duration-ui-base ease-ui-standard motion-reduce:transition-none forced-colors:transition-none peer-focus-visible:shadow-focus forced-colors:peer-focus-visible:outline forced-colors:peer-focus-visible:outline-2 forced-colors:peer-focus-visible:outline-offset-2 forced-colors:peer-focus-visible:outline-[color:CanvasText]';
      const sizes = {
        tiny: 'gap-[4px] rounded-[6px] px-[8px] label-12 leading-[20px]',
        small: 'gap-[6px] rounded-[7px] px-[8px] label-13 leading-[20px]',
        medium: 'gap-[6px] rounded-[9px] px-[12px] label-14',
      };
      // The checked segment is raised; in the dark theme it is neutral-200 because background-100 is the track's neighbour there.
      const fill = this.isChecked() ? "bg-ui-background-100 font-medium shadow-small [[data-theme='dark']_&]:bg-ui-neutral-200" : '';
      let ink = 'cursor-pointer text-ui-neutral-600 hover:text-ui-neutral-900';
      if (this.isDisabled()) ink = 'cursor-not-allowed text-ui-neutral-400';
      else if (this.isChecked()) ink = 'cursor-pointer text-ui-neutral-900';
      // forced-colors: no fill (it gets a Canvas backplate); a 2px border marks the choice.
      let forcedBorder = 'forced-colors:border-[color:Canvas]';
      if (this.isChecked()) forcedBorder = this.isDisabled() ? 'forced-colors:border-[color:GrayText]' : 'forced-colors:border-[color:Highlight]';
      const forcedInk = this.isDisabled() ? 'forced-colors:text-[color:GrayText]' : 'forced-colors:text-[color:CanvasText]';
      const forced = `forced-colors:border-2 ${forcedBorder} ${forcedInk}`;
      return `${base} ${sizes[this.group.size()]} ${fill} ${ink} ${forced}`;
    });
  }
}
