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
  it('keeps a tapped week selected until the mouse actually moves', () => {
    render({ ...trend, values: [...trend.values] });
    const [first, second] = host.querySelectorAll('button');
    first.click();
    second.dispatchEvent(new MouseEvent('mouseenter'));
    second.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'touch' }));
    fixture.detectChanges();
    expect(first.getAttribute('aria-pressed')).toBe('true');
    second.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse' }));
    fixture.detectChanges();
    expect(second.getAttribute('aria-pressed')).toBe('true');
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
  it('compares only measured pairs and preserves exact decimals and zeros', () => {
    render({
      ...shared,
      kind: 'bars',
      values: [0, null, 0.3],
      previous: { start: '2026-10-12', end: '2026-11-01', values: [2, 1, 0.2] },
    });
    const active = host.querySelector('[aria-live="polite"]')!;
    const weeks = host.querySelectorAll('button');
    expect(active.textContent).toContain('0.1 higher than the comparison week');
    weeks[0].click();
    fixture.detectChanges();
    expect(active.textContent).toContain('2 lower than the comparison week');
    weeks[1].click();
    fixture.detectChanges();
    expect(active.textContent).toContain('Not reported');
    expect(active.textContent).not.toContain('comparison week');
  });
  it('names checkpoint dates and cumulative counts without implying a weekly flow', () => {
    render({
      ...shared,
      kind: 'checkpoints',
      values: [0, null, 12],
      previous: null,
      goal: 60,
      period: { start: '2026-11-02', end: '2026-11-16' },
      asOf: '2026-11-16',
      unit: { one: 'cumulative registration', many: 'cumulative registrations' },
    });
    expect(host.querySelectorAll('path')[1].getAttribute('d')?.match(/M/g)).toHaveLength(2);
    expect(host.querySelector('[aria-pressed=true]')?.getAttribute('aria-label')).toContain('Checkpoint on Nov 16, 2026 · 12');
    expect(host.textContent).not.toContain('Week starting');
    expect(host.textContent).toContain('Registration goal · 60');
    expect(host.textContent).toContain('48 to go');
    expect(host.textContent).toContain('Nov 9, 2026 · Not reported');
    const buttons = host.querySelectorAll('button');
    buttons[2].focus();
    buttons[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    fixture.detectChanges();
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    expect(host.textContent).not.toContain('to go');
    buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    fixture.detectChanges();
    expect(buttons[2].getAttribute('aria-pressed')).toBe('true');
  });
  it('switches a measured breakdown between proportional bars and exact values, retaining coverage and sort', () => {
    const rows = [64, 32, 0, null].map((current, i) => ({ id: String(i), name: ['Email', 'Search', 'Social', 'Community'][i], current, previous: null }));
    const data = { ...shared, kind: 'table', rowLabel: 'Channel', previous: null, rows } as const;
    render(data);
    const toggle = () => {
      host.querySelector<HTMLButtonElement>('lfx-ui-button button')!.click();
      fixture.detectChanges();
    };
    expect(host.textContent).toContain('Show table');
    expect(Array.from(host.querySelectorAll<HTMLElement>('dd [style]'), (bar) => bar.style.width)).toEqual(['100%', '50%', '0%']);
    expect(host.querySelectorAll('dd')[3].textContent).toContain('Not reported');
    expect(host.textContent).toContain('Partial data');
    toggle();
    expect(host.textContent).toContain('Show chart');
    expect(host.querySelectorAll('thead th')).toHaveLength(2);
    expect(host.querySelectorAll('tbody tr')).toHaveLength(4);
    expect(host.textContent).toContain('Partial data');
    host.querySelectorAll('thead button').item(0).dispatchEvent(new MouseEvent('click'));
    fixture.detectChanges();
    toggle();
    expect(host.querySelector('dt')?.textContent).toBe('Community');
    toggle();
    render({ ...data, rows: [{ ...rows[0], name: 'New channel' }] });
    expect(host.querySelector('dt')?.textContent).toBe('New channel');
    fixture.componentRef.setInput('snapshot', { status: 'revoked' });
    fixture.detectChanges();
    expect(host.querySelector('dl, table, button')).toBeNull();
    expect(host.textContent).not.toContain('New channel');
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
