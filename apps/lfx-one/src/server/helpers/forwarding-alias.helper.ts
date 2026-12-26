// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_EMPLOYEE_VIEW_CONSUMER_MAIL_DOMAINS } from '@lfx-one/shared/constants';
// Deep import, never the `utils` barrel (see org-affiliation.service.ts).
import { registrableDomain } from '@lfx-one/shared/utils/email-domain.utils';

/**
 * The Linux.com forwarding alias is an address LFX hands to any user (`add_alias`), and consumer ISP mailboxes are personal,
 * so neither proves employment. Covers the production alias domain, whatever this stage configures, and the consumer list.
 */
export function isForwardingAliasDomain(domain: string): boolean {
  const registrable = registrableDomain(domain);
  if (registrable && ORG_LENS_EMPLOYEE_VIEW_CONSUMER_MAIL_DOMAINS.has(registrable)) return true;
  const configured = (process.env['LINUX_FORWARD_DOMAIN'] || '').trim().toLowerCase();
  const normalized = domain.toLowerCase();
  return ['linux.com', configured].filter(Boolean).some((alias) => normalized === alias || normalized.endsWith(`.${alias}`));
}
