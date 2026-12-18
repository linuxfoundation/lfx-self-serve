// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { OrgLensFoundationsStatStrip, OrgLensTilePanelKind } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { FoundationsStatStripComponent } from './foundations-stat-strip.component';

const STRIP: OrgLensFoundationsStatStrip = {
  foundations: { total: 43, breakdown: { Gold: 43 } },
  projects: { total: 10, leading: 4, contributing: 3, participating: 2, silent: 1 },
  meetingsThisWeek: { total: 84, board: 4, technical: 40, marketing: 10, workingGroup: 20, other: 10 },
};

describe('FoundationsStatStripComponent', () => {
  let fixture: ComponentFixture<FoundationsStatStripComponent>;
  const tile = (kind: string): HTMLElement =>
    fixture.nativeElement.querySelector(`[data-testid="org-overview-foundations-and-projects-stat-strip-tile-${kind}"]`);

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [FoundationsStatStripComponent] });
    fixture = TestBed.createComponent(FoundationsStatStripComponent);
    fixture.componentRef.setInput('strip', STRIP);
    fixture.componentRef.setInput('governance', { status: 'ready', counts: { boardMembers: 2, committeeMembers: 4, total: 6 } });
  });

  it('renders every tile as a dialog button that emits its kind', () => {
    const opened: OrgLensTilePanelKind[] = [];
    fixture.componentInstance.tileOpen.subscribe((kind) => opened.push(kind));
    fixture.detectChanges();

    for (const kind of ['foundations', 'projects', 'governance', 'meetings']) {
      expect(tile(kind).tagName).toBe('BUTTON');
      expect(tile(kind).getAttribute('aria-haspopup')).toBe('dialog');
    }
    tile('governance').click();
    expect(opened).toEqual(['governance']);
    expect(tile('governance').getAttribute('aria-label')).toContain('Governance Roles: 6. Board members (2) · Committee individuals (4)');
    expect(tile('governance').textContent).toContain('Someone in both groups counts in both.');
  });

  it('leaves a tile that cannot open as a plain figure', () => {
    fixture.componentRef.setInput('openable', { foundations: false, projects: true, governance: false, meetings: true });
    fixture.detectChanges();

    expect(tile('governance').tagName).toBe('DIV');
    expect(tile('foundations').tagName).toBe('DIV');
    expect(tile('projects').tagName).toBe('BUTTON');
  });

  it('shows measured zeroes for both groups and still opens the detail panel', () => {
    fixture.componentRef.setInput('governance', { status: 'ready', counts: { boardMembers: 0, committeeMembers: 0, total: 0 } });
    fixture.detectChanges();
    expect(tile('governance').querySelector('[data-testid$="-total"]')?.textContent?.trim()).toBe('0');
    expect(tile('governance').textContent).toContain('Board members (0) · Committee individuals (0)');
    expect(tile('governance').getAttribute('aria-haspopup')).toBe('dialog');
  });

  it.each(['loading', 'off', 'error'])('removes the old total, breakdown and panel action when %s', (status) => {
    fixture.detectChanges();
    fixture.componentRef.setInput('governance', { status });
    fixture.detectChanges();
    const governance = tile('governance');
    expect(governance.textContent).toContain(status === 'loading' ? 'Loading' : 'Not available');
    expect(governance.textContent).not.toMatch(/\d/);
    expect(governance.hasAttribute('aria-haspopup')).toBe(false);
    expect(governance.textContent?.includes('Retry')).toBe(status === 'error');
  });

  it('keeps focus through retry without sending repeat requests or counts to click telemetry', () => {
    const retries: void[] = [];
    fixture.componentInstance.governanceRetry.subscribe(() => retries.push(undefined));
    fixture.componentRef.setInput('governance', { status: 'error' });
    fixture.detectChanges();
    const button = tile('governance');
    button.focus();
    button.click();
    fixture.componentRef.setInput('governance', { status: 'loading' });
    fixture.detectChanges();
    expect(button.getAttribute('aria-disabled')).toBe('true');
    button.click();
    expect(retries).toHaveLength(1);
    fixture.componentRef.setInput('governance', { status: 'ready', counts: { boardMembers: 2, committeeMembers: 4, total: 6 } });
    fixture.detectChanges();
    expect(document.activeElement).toBe(tile('governance'));
    expect(button.getAttribute('data-dd-action-name')).toBe('Governance Roles');
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
  });
});
