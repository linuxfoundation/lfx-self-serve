// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { getPersonCompanyName } from '@lfx-one/shared/utils';

/** A meeting guest's or subscriber's company name, or null when there is none to show. */
@Pipe({
  name: 'personCompany',
})
export class PersonCompanyPipe implements PipeTransform {
  public transform(companyName: string | null | undefined): string | null {
    return getPersonCompanyName(companyName);
  }
}
