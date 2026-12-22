// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Pipe, PipeTransform } from '@angular/core';
import { CommitteeOrganizationReference } from '@lfx-one/shared/interfaces';
import { getCommitteeCompanyName } from '@lfx-one/shared/utils';

/** A group member's company name, or "No company" when the member explicitly has none. */
@Pipe({
  name: 'companyName',
})
export class CompanyNamePipe implements PipeTransform {
  public transform(organization: CommitteeOrganizationReference | null | undefined): string {
    return getCommitteeCompanyName(organization);
  }
}
