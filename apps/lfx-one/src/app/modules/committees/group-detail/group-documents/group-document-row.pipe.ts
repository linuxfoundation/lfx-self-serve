// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { GroupDocumentRow } from '@lfx-one/shared/interfaces';

/** Types a uikit table cell's row back to the Documents row it was built from. */
@Pipe({ name: 'groupDocumentRow' })
export class GroupDocumentRowPipe implements PipeTransform {
  public transform(row: Record<string, unknown>): GroupDocumentRow {
    return row as GroupDocumentRow;
  }
}
