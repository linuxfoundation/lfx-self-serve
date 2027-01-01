// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, linkedSignal } from '@angular/core';
import type { MarketingOsFigure, MarketingOsFigureSort, MarketingOsFigureColumn } from '@lfx-one/shared/interfaces';
import { difference, longDay, orUnknown, range, weekStart, nextSort, sortRows } from '@lfx-one/shared/utils/marketing-os-figure.utils';

@Component({
  selector: 'lfx-marketing-os-chat-figure',
  templateUrl: './marketing-os-chat-figure.component.html',
  // The plot itself reveals counts even if the answer and labels are masked.
  host: {
    class: 'block min-w-0',
    'data-dd-privacy': 'hidden',
    'data-dd-action-name': 'Marketing OS chat figure',
  },
})
export class MarketingOsChatFigureComponent {
  public readonly snapshot = input.required<MarketingOsFigure>();
  protected readonly data = computed(() => {
    const snapshot = this.snapshot();
    return snapshot.status === 'ready' ? snapshot.data : null;
  });
  protected readonly labels = computed(() => {
    const d = this.data();
    if (!d) return null;
    return {
      period: range(d.period),
      previous: d.previous && range(d.previous),
      updated: longDay(d.asOf),
    };
  });
  protected readonly headline = computed(() => {
    const d = this.data();
    if (d?.kind !== 'headline') return null;
    const previous = d.previous?.value ?? null;
    return {
      value: orUnknown(d.value),
      goal: orUnknown(d.goal),
      previous: orUnknown(previous),
      gap: d.value !== null && d.goal !== null ? difference(d.value, d.goal) : null,
      change: d.value !== null && previous !== null ? difference(d.value, previous) : null,
    };
  });
  protected readonly columns = ['name', 'current', 'previous'] as const;
  protected readonly sort = linkedSignal<MarketingOsFigure, MarketingOsFigureSort | null>({ source: this.snapshot, computation: () => null });
  protected readonly rows = computed(() => {
    const data = this.data();
    if (data?.kind !== 'table') return [];
    return sortRows(data.rows, this.sort()).map((row) => ({ ...row, current: orUnknown(row.current), previous: orUnknown(row.previous) }));
  });
  protected readonly weeks = computed(() => {
    const data = this.data();
    if (!data || data.kind === 'headline' || data.kind === 'table') return [];
    const previous = data.previous;
    const ceiling = Math.max(...data.values.map((n) => n ?? 0), ...(previous?.values ?? []).map((n) => n ?? 0)) || 1;
    return data.values.map((value, i) => {
      const earlier = previous?.values[i] ?? null;
      const date = longDay(weekStart(data.period.start, i));
      const priorDate = previous ? longDay(weekStart(previous.start, i)) : '';
      const current = date + ' · ' + orUnknown(value);
      const prior = priorDate + ' · ' + orUnknown(earlier);
      return {
        date,
        tick: date.split(',')[0],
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
    this.sort.update((current) => nextSort(current, column));
  }
}
