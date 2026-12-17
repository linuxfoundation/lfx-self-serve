// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { formatUtcDateRangeLabel } from '@lfx-one/shared/utils';

/** "Sep 20 – Sep 26, 2026" for a UTC window, such as a weekly brief's. */
@Pipe({
  name: 'utcDateRange',
})
export class UtcDateRangePipe implements PipeTransform {
  public transform(start: string, end: string): string {
    return formatUtcDateRangeLabel(start, end);
  }
}
