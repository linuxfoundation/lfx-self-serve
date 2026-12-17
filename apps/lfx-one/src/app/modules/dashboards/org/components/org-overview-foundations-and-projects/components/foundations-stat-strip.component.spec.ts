// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { OrgLensFoundationsStatStrip, OrgLensTilePanelKind } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { FoundationsStatStripComponent } from './foundations-stat-strip.component';

const STRIP: OrgLensFoundationsStatStrip = {
  foundations: { total: 43, breakdown: { Gold: 43 } },
  projects: { total: 10, leading: 4, contributing: 3, participating: 2, silent: 1 },
  governanceRoles: { total: 486, boardMembers: 53, committeeMembers: 433 },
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
    expect(tile('governance').textContent).toContain('486');
  });

  it('leaves a tile that cannot open as a plain figure', () => {
    fixture.componentRef.setInput('openable', { foundations: false, projects: true, governance: false, meetings: true });
    fixture.detectChanges();

    expect(tile('governance').tagName).toBe('DIV');
    expect(tile('foundations').tagName).toBe('DIV');
    expect(tile('projects').tagName).toBe('BUTTON');
  });
});
