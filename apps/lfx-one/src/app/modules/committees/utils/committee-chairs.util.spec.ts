// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CommitteeMemberRole } from '@lfx-one/shared/enums';
import type { CommitteeMember } from '@lfx-one/shared/interfaces';
import type { CommitteeService } from '@services/committee.service';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { saveCommitteeChairs } from './committee-chairs.util';

const member = (uid: string, role: CommitteeMemberRole | null = null): CommitteeMember => ({ uid, role: role ? { name: role } : null }) as CommitteeMember;

describe('saveCommitteeChairs', () => {
  const members = [member('a', CommitteeMemberRole.CHAIR), member('b', CommitteeMemberRole.VICE_CHAIR), member('c')];

  it('does nothing when the chairs are unchanged', () => {
    const service = { updateCommitteeMember: vi.fn(() => of({})) } as unknown as CommitteeService;
    expect(saveCommitteeChairs(service, 'g', members, { chairUids: ['a'], viceChairUids: ['b'] })).toBeNull();
    expect(service.updateCommitteeMember).not.toHaveBeenCalled();
  });

  it('clears dropped roles before assigning new ones', () => {
    const calls: string[] = [];
    const service = {
      updateCommitteeMember: vi.fn((_g: string, uid: string, body: { role: { name: string } }) => {
        calls.push(`${uid}:${body.role.name}`);
        return of({});
      }),
    } as unknown as CommitteeService;

    saveCommitteeChairs(service, 'g', members, { chairUids: ['b'], viceChairUids: ['c'] })?.subscribe();

    expect(calls).toEqual(['a:None', 'b:None', 'b:Chair', 'c:Vice Chair']);
  });
});
