// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { GroupSurveyRow } from '@lfx-one/shared/interfaces';

/** Types a uikit table cell's row back to the Surveys row it was built from. */
@Pipe({ name: 'groupSurveyRow' })
export class GroupSurveyRowPipe implements PipeTransform {
  public transform(row: Record<string, unknown>): GroupSurveyRow {
    return row as GroupSurveyRow;
  }
}
