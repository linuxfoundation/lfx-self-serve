// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { GroupInviteRow, GroupRosterRow } from '@lfx-one/shared/interfaces';

/** Types a uikit table cell's row back to the Members row it was built from. */
@Pipe({ name: 'groupRosterRow' })
export class GroupRosterRowPipe implements PipeTransform {
  public transform(row: Record<string, unknown>): GroupRosterRow {
    return row as GroupRosterRow;
  }
}

/** Types a uikit table cell's row back to the Pending invitations row it was built from. */
@Pipe({ name: 'groupInviteRow' })
export class GroupInviteRowPipe implements PipeTransform {
  public transform(row: Record<string, unknown>): GroupInviteRow {
    return row as GroupInviteRow;
  }
}
