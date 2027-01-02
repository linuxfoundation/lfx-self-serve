// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MarketingOsSession } from '../interfaces/marketing-os.interface';

/** Project capabilities govern navigation. A site assignment is checked by the gateway for each operation. */
export function marketingOsHasWebsites(session: Partial<MarketingOsSession> | null): boolean {
  return session?.features?.siteAudit === true || session?.features?.siteEditor === true;
}
