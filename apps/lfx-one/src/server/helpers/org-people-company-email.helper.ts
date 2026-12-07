// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAllEmployeesResponse, OrgCompanyEmailKeys } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import type { OrgLensPeopleService } from '../services/org-lens-people.service';
import { liveKeyContactAddresses, uncoveredLiveUsernames, withCompanyEmailStatus } from '../services/org-people-wire.mapper';

/**
 * One company's All Employees roster stamped with each row's company-email status. Live-only rows off the warehouse roster
 * are read by LF account, or without one by the key-contact records at their address, as the drawer reads them, so the
 * filter agrees with it. Also returns how many usernames and addresses needed that extra read.
 */
export async function withResolvedCompanyEmailStatus(
  req: Request,
  peopleService: Pick<OrgLensPeopleService, 'getLfUsernameCompanyEmailStatuses' | 'getLiveKeyContactAddressesWithCompanyEmail'>,
  accountId: string,
  roster: OrgAllEmployeesResponse,
  companyEmailKeys: OrgCompanyEmailKeys | null
): Promise<{ response: OrgAllEmployeesResponse; uncoveredUsernames: number; uncoveredKeyContacts: number }> {
  const uncovered = companyEmailKeys ? uncoveredLiveUsernames(roster, companyEmailKeys) : [];
  const keyContactAddresses = companyEmailKeys ? liveKeyContactAddresses(roster) : [];
  const [lfUsernames, keyContactHolders] = await Promise.all([
    uncovered.length ? peopleService.getLfUsernameCompanyEmailStatuses(req, accountId, uncovered) : null,
    keyContactAddresses.length ? peopleService.getLiveKeyContactAddressesWithCompanyEmail(req, accountId, keyContactAddresses) : null,
  ]);
  return {
    response: withCompanyEmailStatus(roster, companyEmailKeys, lfUsernames, keyContactHolders),
    uncoveredUsernames: uncovered.length,
    uncoveredKeyContacts: keyContactAddresses.length,
  };
}
