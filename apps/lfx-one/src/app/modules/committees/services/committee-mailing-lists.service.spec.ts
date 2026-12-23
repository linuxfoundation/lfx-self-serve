// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MailingListSyncMode } from '@lfx-one/shared/enums';
import { Committee, GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { MailingListService } from '@services/mailing-list.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeMailingListsService } from './committee-mailing-lists.service';

describe('CommitteeMailingListsService', () => {
  const COMMITTEE_A = { uid: 'committee-a', name: 'A', project_uid: 'project-1' } as Committee;
  const COMMITTEE_B = { uid: 'committee-b', name: 'B', project_uid: 'project-1' } as Committee;
  const list = (uid: string, writer: boolean): GroupsIOMailingList => ({ uid, group_name: uid, writer }) as GroupsIOMailingList;

  const committee = signal<Committee>(COMMITTEE_A);
  const canEdit = signal(true);
  let onCommitteeUpdated: ReturnType<typeof vi.fn<() => void>>;
  let service: CommitteeMailingListsService;

  beforeEach(() => {
    committee.set(COMMITTEE_A);
    canEdit.set(true);
    onCommitteeUpdated = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        CommitteeMailingListsService,
        DialogService,
        { provide: CommitteeService, useValue: { getCommittee: vi.fn(() => of(COMMITTEE_A)) } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: vi.fn(() => signal(true)) } },
        {
          provide: MailingListService,
          useValue: {
            getMailingListsByCommittee: vi.fn(() => of([list('ml-1', true)])),
            getMailingListsByProject: vi.fn(() => of([list('ml-1', true), list('ml-2', false)])),
          },
        },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });
    service = TestBed.inject(CommitteeMailingListsService);
    service.connect(committee, canEdit, onCommitteeUpdated);
    TestBed.tick();
  });

  it('loads the connected committee lists and gates Auto Sync on edit access', () => {
    expect(service.associatedMailingLists().map((ml) => ml.uid)).toEqual(['ml-1']);
    expect(service.mailingListLinkBlocked()).toBe(false);
    expect(service.showAutoSyncButton()).toBe(true);

    canEdit.set(false);
    expect(service.showAutoSyncButton()).toBe(false);
  });

  it('runs the host callback only when a sync changed the committee', () => {
    service.onSyncApplied({ committeeChanged: false } as never);
    expect(onCommitteeUpdated).not.toHaveBeenCalled();

    service.onSyncApplied({ committeeChanged: true } as never);
    expect(onCommitteeUpdated).toHaveBeenCalledTimes(1);
  });

  it('drops pending sync overrides when the connected committee changes', () => {
    service.onSyncSettingsUpdated({ ...list('ml-1', true), sync_mode: MailingListSyncMode.AUTO_COMMITTEE_TO_MAILING_LIST });
    expect((service as unknown as { associatedMlOverrides: () => Map<string, unknown> }).associatedMlOverrides().size).toBe(1);

    committee.set(COMMITTEE_B);
    TestBed.tick();

    expect((service as unknown as { associatedMlOverrides: () => Map<string, unknown> }).associatedMlOverrides().size).toBe(0);
  });

  it('marks a Sync Now dialog open until it is destroyed', () => {
    const onDestroy = new Subject<void>();
    vi.spyOn(TestBed.inject(DialogService), 'open').mockReturnValue({ onClose: new Subject(), onDestroy } as never);

    service.openSyncPreviewDialog(list('ml-1', true));
    expect(service.dialogOpen()).toBe(true);

    onDestroy.next();
    expect(service.dialogOpen()).toBe(false);
  });
});
