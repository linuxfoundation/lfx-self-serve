// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MyClaAgreement } from '@lfx-one/shared/interfaces';
import { canManageCclaInCompanyLens, companyLensClaPath } from '@lfx-one/shared/utils';
import { MenuItem } from 'primeng/api';

/**
 * Kebab item for Manage in Company lens (#1575, #5521).
 *
 * Returns `[]` when the caller is not a CLA manager, the row is ICLA/Revoked, or the CLA
 * group id is missing — safe to spread onto every row. Does not edit the Contact CLA Manager factory.
 *
 * Disabled while impersonating: row actions grey out together (#1894); only Download PDF stays.
 */
export function buildManageCclaMenuItems(agreement: MyClaAgreement, impersonating: boolean, navigate: (path: string) => void): MenuItem[] {
  if (!canManageCclaInCompanyLens(agreement)) {
    return [];
  }
  const path = companyLensClaPath(agreement);
  return [
    {
      label: 'Manage in Company lens',
      icon: 'fa-light fa-building',
      disabled: impersonating,
      command: () => navigate(path),
    },
  ];
}
