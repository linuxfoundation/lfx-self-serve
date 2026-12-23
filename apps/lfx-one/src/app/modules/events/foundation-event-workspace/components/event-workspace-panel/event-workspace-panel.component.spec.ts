// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EVENT_WORKSPACE_REASON_COPY } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { EventWorkspacePanelComponent } from './event-workspace-panel.component';

import type { EventWorkspaceBlockReason } from '@lfx-one/shared/interfaces';

@Component({
  selector: 'lfx-event-workspace-panel-host',
  imports: [EventWorkspacePanelComponent],
  template: `<lfx-event-workspace-panel title="Speakers" [reason]="reason" testId="panel"
    ><span data-testid="content">filled</span></lfx-event-workspace-panel
  >`,
})
class HostComponent {
  public reason: EventWorkspaceBlockReason | null = null;
}

function render(reason: EventWorkspaceBlockReason | null): HTMLElement {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.componentInstance.reason = reason;
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('EventWorkspacePanelComponent', () => {
  it('shows its title and projected content when it has data', () => {
    const el = render(null);

    expect(el.querySelector('[data-testid="panel-title"]')?.textContent).toContain('Speakers');
    expect(el.querySelector('[data-testid="content"]')?.textContent).toBe('filled');
    expect(el.querySelector('[data-testid="panel-empty"]')).toBeNull();
  });

  it('shows the reason instead of the content when it has none', () => {
    const el = render('editions-not-linked');

    expect(el.querySelector('[data-testid="panel-empty"]')?.textContent).toContain(EVENT_WORKSPACE_REASON_COPY['editions-not-linked']);
    expect(el.querySelector('[data-testid="panel-empty"]')?.getAttribute('data-reason')).toBe('editions-not-linked');
    expect(el.querySelector('[data-testid="content"]')).toBeNull();
  });
});
