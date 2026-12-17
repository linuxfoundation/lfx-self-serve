// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CommitteeMemberRole } from '@lfx-one/shared/enums';
import { CommitteeMember, EditChairsDialogResult } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { DialogService } from 'primeng/dynamicdialog';
import { forkJoin, Observable, of, switchMap, take } from 'rxjs';

import { EditChairsDialogComponent } from '../components/edit-chairs-dialog/edit-chairs-dialog.component';

/** Opens the Edit Chairs dialog over a group's members; emits the picked chairs, or nothing when cancelled. */
export function openEditChairsDialog(dialogService: DialogService, members: CommitteeMember[]): Observable<EditChairsDialogResult | undefined> {
  const ref = dialogService.open(EditChairsDialogComponent, {
    header: 'Edit Chairs',
    width: '480px',
    modal: true,
    closable: true,
    draggable: false,
    data: {
      members: members.map((m) => ({ label: `${m.first_name} ${m.last_name}`, value: m.uid })),
      currentChairUids: uidsWithRole(members, CommitteeMemberRole.CHAIR),
      currentViceChairUids: uidsWithRole(members, CommitteeMemberRole.VICE_CHAIR),
    },
  });
  return ref ? ref.onClose.pipe(take(1)) : of(undefined);
}

/**
 * Applies an Edit Chairs result: clears dropped chairs and vice chairs first, then assigns the new ones, so no member holds both.
 * Returns null when nothing changed.
 */
export function saveCommitteeChairs(
  committeeService: CommitteeService,
  committeeId: string,
  members: CommitteeMember[],
  result: EditChairsDialogResult
): Observable<unknown> | null {
  const currentChairs = uidsWithRole(members, CommitteeMemberRole.CHAIR);
  const currentViceChairs = uidsWithRole(members, CommitteeMemberRole.VICE_CHAIR);
  const setRole = (uid: string, name: CommitteeMemberRole) => committeeService.updateCommitteeMember(committeeId, uid, { role: { name } });

  const removals = [
    ...currentChairs.filter((uid) => !result.chairUids.includes(uid)),
    ...currentViceChairs.filter((uid) => !result.viceChairUids.includes(uid)),
  ].map((uid) => setRole(uid, CommitteeMemberRole.NONE));
  const assignments = [
    ...result.chairUids.filter((uid) => !currentChairs.includes(uid)).map((uid) => setRole(uid, CommitteeMemberRole.CHAIR)),
    ...result.viceChairUids.filter((uid) => !currentViceChairs.includes(uid)).map((uid) => setRole(uid, CommitteeMemberRole.VICE_CHAIR)),
  ];

  if (removals.length === 0 && assignments.length === 0) return null;
  return (removals.length > 0 ? forkJoin(removals) : of([])).pipe(switchMap(() => (assignments.length > 0 ? forkJoin(assignments) : of([]))));
}

function uidsWithRole(members: CommitteeMember[], role: CommitteeMemberRole): string[] {
  return members.filter((m) => m.role?.name === role).map((m) => m.uid);
}
