// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import type { OrgAuditLogTableRow } from '@lfx-one/shared/interfaces';

@Pipe({ name: 'orgAuditLogTableRow' })
export class OrgAuditLogTableRowPipe implements PipeTransform {
  public transform(row: Record<string, unknown>): OrgAuditLogTableRow {
    return row as OrgAuditLogTableRow;
  }
}
