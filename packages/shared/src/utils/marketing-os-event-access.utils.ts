// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_CMO_BOT_ID } from '../constants/marketing-os.constants';
import type { MarketingOsSession } from '../interfaces/marketing-os.interface';

export function marketingOsCanAskAboutEvent(session: MarketingOsSession | null, botId: string | null): boolean {
  return (
    botId === MARKETING_OS_CMO_BOT_ID &&
    session?.features?.['journeys'] === true &&
    session.features['askPane'] === true &&
    (session.role === 'admin' || session.role === 'marketing_admin')
  );
}
