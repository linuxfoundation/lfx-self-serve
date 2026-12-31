// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, linkedSignal } from '@angular/core';
import type { MarketingOsFigure, MarketingOsFigureSort, MarketingOsFigureColumn } from '@lfx-one/shared/interfaces';
import { marketingOsFigures } from '@lfx-one/shared/utils';

@Component({
  selector: 'lfx-marketing-os-chat-figure',
  templateUrl: './marketing-os-chat-figure.component.html',
  host: { class: 'block min-w-0' },
})
export class MarketingOsChatFigureComponent {
  public readonly snapshot = input.required<MarketingOsFigure>();
  protected readonly format = marketingOsFigures;
  protected readonly data = computed(() => {
    const snapshot = this.snapshot();
    return snapshot.status === 'ready' ? snapshot.data : null;
  });
  protected readonly columns = ['name', 'current', 'previous'] as const;
  protected readonly sort = linkedSignal<MarketingOsFigure, MarketingOsFigureSort | null>({ source: this.snapshot, computation: () => null });
  protected readonly rows = computed(() => {
    const data = this.data();
    return data?.kind === 'table' ? marketingOsFigures.sortRows(data.rows, this.sort()) : [];
  });
  protected readonly weeks = computed(() => {
    const data = this.data();
    if (!data || data.kind === 'headline' || data.kind === 'table') return [];
    const previous = data.previous;
    const ceiling = Math.max(...data.values.map((n) => n ?? 0), ...(previous?.values ?? []).map((n) => n ?? 0)) || 1;
    return data.values.map((value, i) => {
      const earlier = previous?.values[i] ?? null;
      const date = marketingOsFigures.longDay(marketingOsFigures.weekStart(data.period.start, i));
      const priorDate = previous ? marketingOsFigures.longDay(marketingOsFigures.weekStart(previous.start, i)) : '';
      const current = date + ' · ' + marketingOsFigures.orUnknown(value);
      const prior = priorDate + ' · ' + marketingOsFigures.orUnknown(earlier);
      return {
        date,
        priorDate,
        value,
        earlier,
        current,
        prior,
        label: 'Week of ' + current + (previous ? ', compared with ' + prior : ''),
        left: (100 * (i + 0.5)) / data.values.length,
        height: value === null ? null : (value / ceiling) * 100,
        priorHeight: earlier === null ? null : (earlier / ceiling) * 100,
      };
    });
  });
  protected readonly selected = linkedSignal(() => this.weeks().length - 1);
  protected readonly point = computed(() => this.weeks()[this.selected()]);
  protected readonly lines = computed(() => {
    const weeks = this.weeks();
    return (['height', 'priorHeight'] as const).map((key) => {
      let path = '';
      let gap = true;
      for (const week of weeks) {
        const h = week[key];
        if (h !== null) path += (gap ? 'M' : 'L') + week.left + ' ' + (100 - h) + ' ';
        gap = h === null;
      }
      return path;
    });
  });
  protected order(column: MarketingOsFigureColumn): void {
    this.sort.update((current) => marketingOsFigures.nextSort(current, column));
  }
}
