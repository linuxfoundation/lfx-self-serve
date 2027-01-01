// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { MarketingOsFigureData } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { MarketingOsChatFigureComponent } from './marketing-os-chat-figure.component';

describe('MarketingOsChatFigureComponent', () => {
  let fixture: ComponentFixture<MarketingOsChatFigureComponent>;
  let host: HTMLElement;
  const shared = {
    source: 'Sample',
    title: 'Summit',
    period: { start: '2026-11-02', end: '2026-11-22' },
    asOf: '2026-11-23',
    coverage: 'partial',
    unit: { one: 'ticket', many: 'tickets' },
  } as const;
  const trend = { ...shared, kind: 'trend', values: [0, null, 12], previous: null } as const;
  const render = (data: MarketingOsFigureData) => {
    fixture.componentRef.setInput('snapshot', { status: 'ready', data, answer: 'Sample answer' });
    fixture.detectChanges();
  };
  beforeEach(() => {
    fixture = TestBed.createComponent(MarketingOsChatFigureComponent);
    host = fixture.nativeElement;
  });
  it('breaks the line at a missing week and resets the selected point for a new result', () => {
    render({ ...trend, values: [...trend.values] });
    const path = host.querySelectorAll('path')[1].getAttribute('d');
    expect(path?.match(/M/g)).toHaveLength(2);
    const weeks = host.querySelectorAll('button');
    expect(weeks[0].getAttribute('aria-label')).toContain('· 0');
    weeks[1].click();
    fixture.detectChanges();
    expect(host.textContent).toContain('Not reported');
    render({ ...trend, values: [0, 7, 15] });
    expect(host.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')).toContain('· 15');
    expect(host.textContent).not.toContain('Not reported');
  });
  it('hides the answer and plot from replay while keeping accessible week labels out of action names', () => {
    render({ ...trend, values: [...trend.values] });
    const answer = host.querySelector('p');
    const week = host.querySelector('button[aria-label]');
    expect(answer?.textContent).toContain('Sample answer');
    expect(answer?.closest('[data-dd-privacy="hidden"]')).toBe(host);
    expect(host.querySelector('svg')?.closest('[data-dd-privacy="hidden"]')).toBe(host);
    expect(week?.getAttribute('aria-label')).toContain('· 0');
    expect(week?.closest('[data-dd-action-name]')?.getAttribute('data-dd-action-name')).toBe('Marketing OS chat figure');
  });
  it('marks measured zeros in either bar series and reserves dashes for missing values', () => {
    render({
      ...shared,
      kind: 'bars',
      values: [0, null, 12],
      previous: { start: '2026-10-12', end: '2026-11-01', values: [null, 0, 6] },
    });
    const weeks = host.querySelectorAll('button');
    expect(weeks[0].firstElementChild?.hasAttribute('data-zero')).toBe(true);
    expect(weeks[0].lastElementChild?.textContent).toBe('–');
    expect(weeks[1].firstElementChild?.textContent).toBe('–');
    expect(weeks[1].lastElementChild?.hasAttribute('data-zero')).toBe(true);
    expect(weeks[2].querySelector('[data-zero]')).toBeNull();
  });
  it('clears sorting on replacement, handles empty rows, and removes the answer on access loss', () => {
    const data = { ...shared, kind: 'table', rowLabel: 'Channel', previous: { start: '2026-10-12', end: '2026-11-01' } } as const;
    render({ ...data, rows: [{ id: 'a', name: 'Email', current: 8, previous: 2 }] });
    host.querySelector('button')?.click();
    fixture.detectChanges();
    expect(host.querySelector('[aria-sort]')).not.toBeNull();
    render({ ...data, rows: [] });
    expect(host.textContent).toContain('No records for this period');
    expect(host.querySelector('table')).toBeNull();
    render({ ...data, rows: [{ id: 'b', name: 'Partners', current: 1, previous: null }] });
    expect(host.querySelector('[aria-sort]')).toBeNull();
    fixture.componentRef.setInput('snapshot', { status: 'revoked' });
    fixture.detectChanges();
    expect(host.textContent).toContain('no longer have access');
    expect(host.textContent).not.toContain('Partners');
    expect(host.textContent).not.toContain('Sample');
  });
});
