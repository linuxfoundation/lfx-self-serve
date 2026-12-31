// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { MarketingOsAgentExpression, MarketingOsBotCharacter } from '@lfx-one/shared/interfaces';

/** A Bot's face, always beside its name. A Bot without a drawing of its own gets a plain robot. */
@Component({
  selector: 'lfx-marketing-os-bot-mark',
  templateUrl: './marketing-os-bot-mark.component.html',
  styleUrl: './marketing-os-bot-mark.component.scss',
  host: { class: 'inline-flex shrink-0', 'aria-hidden': 'true', '[attr.data-character]': 'character()' },
})
export class MarketingOsBotMarkComponent {
  public readonly expression = input<MarketingOsAgentExpression>('idle');
  public readonly character = input.required<MarketingOsBotCharacter>();
  /** In pixels. A mark of 40 or less is drawn simpler, so it stays readable. */
  public readonly size = input<number>(24);

  protected readonly compact: Signal<boolean> = computed(() => this.size() <= 40);
  protected readonly eyes: Signal<{ x: number; y: number; width: number; height: number }[]> = computed(() => {
    const [width, height, gap] = this.compact() ? [13, 21, 14] : [10, 17, 13];
    const middle = this.eyeLine() - height / 2;
    return [60 - gap, 60 + gap].map((at) => ({ x: at - width / 2, y: middle, width, height }));
  });
  protected readonly happy = computed(() => `M40 ${this.eyeLine() + 1}q7-10 14 0M66 ${this.eyeLine() + 1}q7-10 14 0`);
  protected readonly smile: Signal<string> = computed(() => `M54 ${this.eyeLine() + 15}q6 6 12 0`);

  private readonly eyeLine: Signal<number> = computed(() => {
    if (this.character() === 'brand') return this.compact() ? 56 : 53;
    return this.compact() ? 68 : 64;
  });
}
