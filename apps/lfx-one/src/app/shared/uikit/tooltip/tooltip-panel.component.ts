// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, Signal } from '@angular/core';
import { UiTooltipItem } from '@lfx-one/shared/interfaces';

/** The floating tooltip surface. Rendered by `lfxUiTooltip` inside a CDK overlay; not meant to be used directly. */
@Component({
  selector: 'lfx-ui-tooltip-panel',
  templateUrl: './tooltip-panel.component.html',
  styleUrl: './tooltip-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'tooltip',
    '[class]': 'hostClasses()',
    'data-testid': 'ui-tooltip',
  },
})
export class UiTooltipPanelComponent {
  /** The tooltip text; with a heading it becomes the smaller description line. */
  public readonly text = input<string>('');
  /** Bold first line. Setting it switches to the rich layout. */
  public readonly heading = input<string>('');
  /** Font Awesome classes for an 11px icon before the heading. */
  public readonly icon = input<string>('');
  /** Keys shown as small key caps after the text, such as `['⌘', 'C']`. */
  public readonly shortcut = input<string[]>([]);
  /** Counts shown in one line in place of the text. */
  public readonly items = input<UiTooltipItem[]>([]);
  /** Keeps the text on one line, up to the window width. */
  public readonly noWrap = input<boolean>(false);

  protected readonly hostClasses: Signal<string> = this.initHostClasses();

  private initHostClasses(): Signal<string> {
    return computed(() => {
      // Exact px, not rem; 14px root. 8px radius has no rounded-ui-* step.
      // A line of counts may run to the window edge, then wraps between pairs.
      // A no-wrap line also runs to the window edge.
      let width = 'max-w-[240px]';
      if (this.items().length) width = 'max-w-[calc(100vw-16px)]';
      else if (this.noWrap()) width = 'max-w-[calc(100vw-16px)] whitespace-nowrap';
      const base = `${width} rounded-[8px] bg-ui-neutral-900 text-ui-background-100 shadow-tooltip label-12 font-medium forced-colors:border forced-colors:border-[color:CanvasText]`;
      return this.heading() ? `${base} flex flex-col items-start gap-[2px] px-[10px] py-[6px]` : `${base} inline-flex items-center gap-[6px] px-[8px] py-[4px]`;
    });
  }
}
