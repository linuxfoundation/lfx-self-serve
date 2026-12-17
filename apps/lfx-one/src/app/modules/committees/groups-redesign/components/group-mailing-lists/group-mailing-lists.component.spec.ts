// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal, Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Committee, CommitteeAssociatedMailingListRow } from '@lfx-one/shared/interfaces';
import { DialogService } from 'primeng/dynamicdialog';
import { describe, expect, it, vi } from 'vitest';

import { CommitteeMailingListsService } from '../../../services/committee-mailing-lists.service';
import { GroupMailingListsComponent } from './group-mailing-lists.component';

@Component({
  selector: 'lfx-test-mailing-lists-host',
  imports: [GroupMailingListsComponent],
  template: '<lfx-group-mailing-lists [group]="group" [locked]="locked()" />',
})
class HostComponent {
  public readonly group = { uid: 'g1', name: 'Docs WG', writer: true } as Committee;
  public readonly locked = signal(false);
}

const list = {
  uid: 'ml1',
  group_name: 'docs-wg',
  public: false,
  type: 'discussion_open',
  subscriber_count: 12,
  removable: true,
  syncTooltip: '',
  removeTooltip: '',
} as CommitteeAssociatedMailingListRow;

describe('GroupMailingListsComponent', () => {
  // One service for every test: the component's provider override is compiled once.
  const rows = signal<CommitteeAssociatedMailingListRow[]>([]);
  let canEdit: Signal<boolean> | null = null;
  const service = {
    connect: vi.fn((_group: Signal<Committee>, edit: Signal<boolean>) => (canEdit = edit)),
    associatedMailingListRows: rows,
    associatedMailingLists: rows,
    mlLoading: signal(false),
    mlRefreshFailed: signal(false),
    showAutoSyncButton: signal(false),
    autoSyncButtonDisabled: signal(false),
    mailingListLinkBlocked: signal(false),
    syncPreviewEnabled: signal(true),
    removingMlUid: signal<string | null>(null),
    dialogOpen: signal(false),
    checkingPickerAccess: signal(false),
    savingMl: signal(false),
    openMailingListPicker: vi.fn(),
    openSyncPreviewDialog: vi.fn(),
    removeMailingList: vi.fn(),
  };

  function render(lists: CommitteeAssociatedMailingListRow[]) {
    rows.set(lists);
    TestBed.overrideComponent(GroupMailingListsComponent, {
      set: { providers: [DialogService, { provide: CommitteeMailingListsService, useValue: service }] },
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const query = (testId: string) => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
    return { fixture, service, query, canEdit: () => canEdit?.() };
  }

  it('lists each linked list with its actions', () => {
    const { service, query, canEdit } = render([list]);

    expect(canEdit()).toBe(true);
    const row = query('group-mailing-lists-row-ml1');
    expect(row?.textContent).toContain('docs-wg');
    expect(row?.textContent).toContain('Private');
    expect(row?.textContent?.replace(/\s+/g, ' ')).toContain('Discussion Open · 12 subscribers');
    query('group-mailing-lists-add')?.querySelector('button')?.click();
    query('group-mailing-lists-sync-ml1')?.querySelector('button')?.click();
    query('group-mailing-lists-remove-ml1')?.querySelector('button')?.click();

    expect(service.openMailingListPicker).toHaveBeenCalled();
    expect(service.openSyncPreviewDialog).toHaveBeenCalledWith(list);
    expect(service.removeMailingList).toHaveBeenCalledWith(list);
  });

  it('locks every list action while the drawer saves', () => {
    const { fixture, query } = render([list]);
    fixture.componentInstance.locked.set(true);
    fixture.detectChanges();

    for (const testId of ['group-mailing-lists-add', 'group-mailing-lists-sync-ml1', 'group-mailing-lists-remove-ml1']) {
      expect(query(testId)?.querySelector('button')?.disabled).toBe(true);
    }
  });

  it('shows the empty state when no list is linked', () => {
    const { query } = render([]);

    expect(query('group-mailing-lists-empty')?.textContent).toContain('No mailing lists yet');
    expect(query('group-mailing-lists-link-blocked')).toBeNull();
  });
});
