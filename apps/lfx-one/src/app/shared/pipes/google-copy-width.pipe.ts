// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { googleCreativeFieldWidth } from '@lfx-one/shared/utils';

/**
 * A Google copy line's width as campaign-service measures it (#7378): a double-width character counts twice, so a
 * counter matches what Google Ads refuses rather than the string's `length`.
 */
@Pipe({
  name: 'googleCopyWidth',
})
export class GoogleCopyWidthPipe implements PipeTransform {
  public transform(value: string | null | undefined, control: 'headlines' | 'longHeadline' | 'descriptions'): number {
    return value ? googleCreativeFieldWidth(control, value) : 0;
  }
}
