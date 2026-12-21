// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PastMeetingArtifactKind } from '@lfx-one/shared/interfaces';
import { MenuItem } from 'primeng/api';
import { beforeEach, describe, expect, it } from 'vitest';

import { MeetingArtifactActionsComponent } from './meeting-artifact-actions.component';

describe('MeetingArtifactActionsComponent', () => {
  let fixture: ComponentFixture<MeetingArtifactActionsComponent>;

  async function mount(inputs: {
    kind?: PastMeetingArtifactKind;
    canDelete?: boolean;
    deleted?: boolean;
    canRestore?: boolean;
    pending?: boolean;
  }): Promise<HTMLElement> {
    fixture = TestBed.createComponent(MeetingArtifactActionsComponent);
    fixture.componentRef.setInput('kind', inputs.kind ?? 'recording');
    fixture.componentRef.setInput('label', 'See Recording');
    fixture.componentRef.setInput('icon', 'fa-light fa-play');
    fixture.componentRef.setInput('testId', 'see-recording-button');
    fixture.componentRef.setInput('canDelete', inputs.canDelete ?? false);
    fixture.componentRef.setInput('deleted', inputs.deleted ?? false);
    fixture.componentRef.setInput('canRestore', inputs.canRestore ?? false);
    fixture.componentRef.setInput('pending', inputs.pending ?? false);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [MeetingArtifactActionsComponent] }).compileComponents();
  });

  it('renders the plain button without an ellipsis for a viewer who cannot delete', async () => {
    const host = await mount({ canDelete: false });

    expect(host.querySelector('[data-testid="see-recording-button"] button')).not.toBeNull();
    expect(host.querySelector('[data-testid="meeting-artifact-actions-more-recording"]')).toBeNull();
  });

  it('emits the main action from the plain button', async () => {
    const host = await mount({ canDelete: false });
    let clicks = 0;
    fixture.componentInstance.primaryClick.subscribe(() => clicks++);

    host.querySelector<HTMLButtonElement>('[data-testid="see-recording-button"] button')!.click();

    expect(clicks).toBe(1);
  });

  it('joins the main action to a labelled ellipsis for the organizer', async () => {
    const host = await mount({ canDelete: true });

    expect(host.querySelector('[data-testid="meeting-artifact-actions-split-recording"] [data-testid="see-recording-button"]')).not.toBeNull();
    const more = host.querySelector('[data-testid="meeting-artifact-actions-more-recording"] button');
    expect(more?.getAttribute('aria-label')).toBe('More recording actions');
    expect(more?.getAttribute('aria-haspopup')).toBe('menu');
  });

  it.each([
    ['recording', 'Delete recording'],
    ['transcript', 'Delete transcript'],
    ['summary', 'Delete AI summary'],
  ] as const)('offers one danger "%s" delete item that requests the delete', async (kind, label) => {
    await mount({ kind, canDelete: true });
    const requested: PastMeetingArtifactKind[] = [];
    fixture.componentInstance.deleteRequested.subscribe((value) => requested.push(value));

    const items = (fixture.componentInstance as unknown as { menuItems: () => MenuItem[] }).menuItems();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ label, styleClass: 'text-red-500' });
    items[0].command?.({ item: items[0] });

    expect(requested).toEqual([kind]);
  });

  it('keeps a deleted artifact as a disabled button with a keyboard-reachable tooltip and no ellipsis when it cannot be restored', async () => {
    const host = await mount({ canDelete: true, deleted: true });

    const wrapper = host.querySelector<HTMLElement>('[data-testid="meeting-artifact-actions-deleted-recording"]');
    expect(wrapper?.getAttribute('tabindex')).toBe('0');
    expect(wrapper?.getAttribute('aria-label')).toBe('Recording deleted by meeting organizer');
    expect(host.querySelector<HTMLButtonElement>('[data-testid="see-recording-button"] button')?.disabled).toBe(true);
    expect(host.querySelector('[data-testid="meeting-artifact-actions-more-recording"]')).toBeNull();
  });

  it.each([['recording'], ['transcript']] as const)('lets the organizer restore a deleted %s from the ellipsis menu', async (kind) => {
    const host = await mount({ kind, canDelete: true, deleted: true, canRestore: true });
    const requested: PastMeetingArtifactKind[] = [];
    fixture.componentInstance.restoreRequested.subscribe((value) => requested.push(value));

    const split = host.querySelector(`[data-testid="meeting-artifact-actions-split-${kind}"]`);
    expect(split?.querySelector(`[data-testid="meeting-artifact-actions-deleted-${kind}"]`)).not.toBeNull();
    expect(split?.querySelector<HTMLButtonElement>('[data-testid="see-recording-button"] button')?.disabled).toBe(true);
    expect(split?.querySelector<HTMLButtonElement>(`[data-testid="meeting-artifact-actions-more-${kind}"] button`)?.disabled).toBe(false);

    const items = (fixture.componentInstance as unknown as { menuItems: () => MenuItem[] }).menuItems();
    expect(items.map((item) => item.label)).toEqual([`Restore ${kind}`]);
    items[0].command?.({ item: items[0] });

    expect(requested).toEqual([kind]);
  });

  it('keeps a restored artifact as a disabled button, with no ellipsis, until its link is back', async () => {
    const host = await mount({ canDelete: true, canRestore: true, pending: true });

    expect(host.querySelector('[data-testid="meeting-artifact-actions-pending-recording"]')?.getAttribute('aria-label')).toBe(
      'Restored. The link can take a minute to appear. If it does not, refresh the page.'
    );
    expect(host.querySelector<HTMLButtonElement>('[data-testid="see-recording-button"] button')?.disabled).toBe(true);
    expect(host.querySelector('[data-testid="meeting-artifact-actions-more-recording"]')).toBeNull();
  });

  it('offers no restore for an AI summary, nor to a viewer who cannot restore', async () => {
    const summary = await mount({ kind: 'summary', canDelete: true, deleted: true, canRestore: true });
    expect(summary.querySelector('[data-testid="meeting-artifact-actions-more-summary"]')).toBeNull();

    const viewer = await mount({ kind: 'recording', deleted: true, canRestore: false });
    expect(viewer.querySelector('[data-testid="meeting-artifact-actions-more-recording"]')).toBeNull();
  });
});
