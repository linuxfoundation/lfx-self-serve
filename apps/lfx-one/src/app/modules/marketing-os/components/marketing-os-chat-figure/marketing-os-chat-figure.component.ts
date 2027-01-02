// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, ElementRef, input, linkedSignal, viewChildren } from '@angular/core';
import type { MarketingOsFigure, MarketingOsFigureSort, MarketingOsFigureColumn } from '@lfx-one/shared/interfaces';
import { difference, longDay, orUnknown, range, weekStart, nextSort, sortRows } from '@lfx-one/shared/utils/marketing-os-figure.utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

@Component({
  selector: 'lfx-marketing-os-chat-figure',
  imports: [UiButtonComponent],
  templateUrl: './marketing-os-chat-figure.component.html',
  styleUrl: './marketing-os-chat-figure.component.scss',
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
      goal: d.kind === 'checkpoints' ? orUnknown(d.goal) : null,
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
  /** S23 starts with the current breakdown. A two-period answer leads with both columns. */
  protected readonly showTable = linkedSignal<MarketingOsFigure, boolean>({
    source: this.snapshot,
    computation: (result) => result.status === 'ready' && result.data.kind === 'table' && !!result.data.previous,
  });
  protected readonly columns = computed<MarketingOsFigureColumn[]>(() => (this.data()?.previous ? ['name', 'current', 'previous'] : ['name', 'current']));
  protected readonly sort = linkedSignal<MarketingOsFigure, MarketingOsFigureSort | null>({ source: this.snapshot, computation: () => null });
  protected readonly rows = computed(() => {
    const data = this.data();
    if (data?.kind !== 'table') return [];
    const peak = Math.max(...data.rows.map((row) => row.current ?? 0)) || 1;
    return sortRows(data.rows, this.sort()).map((row) => ({
      ...row,
      width: row.current === null ? null : (row.current / peak) * 100,
      current: orUnknown(row.current),
      previous: orUnknown(row.previous),
    }));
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
      const comparison = previous ? ', compared with ' + prior : '';
      const baseline = data.kind === 'checkpoints' ? data.goal : earlier;
      return {
        change: value !== null && baseline !== null ? difference(value, baseline) : null,
        date,
        tick: date.split(',')[0],
        current,
        prior,
        label: data.kind === 'checkpoints' ? 'Checkpoint on ' + current + ' · ' + data.unit.many : 'Week of ' + current + comparison,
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
  private readonly points = viewChildren<ElementRef<HTMLButtonElement>>('pointButton');

  protected focusPoint(index: number, event: Event): void {
    event.preventDefault();
    this.points()[index]?.nativeElement.focus();
  }

  protected order(column: MarketingOsFigureColumn): void {
    this.sort.update((current) => nextSort(current, column));
  }
}
