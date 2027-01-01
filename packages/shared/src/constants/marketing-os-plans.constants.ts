// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MarketingOsPlanSection } from '../interfaces/marketing-os-plans.interface';

export const MARKETING_OS_PLAN_SECTIONS: readonly MarketingOsPlanSection[] = [
  { key: 'summary', label: 'Executive summary' },
  { key: 'objective', label: 'Objective' },
  { key: 'audience', label: 'Audience' },
  { key: 'measures', label: 'Measures' },
  { key: 'campaigns', label: 'Campaigns' },
  { key: 'channels', label: 'Channels' },
  { key: 'budget', label: 'Budget' },
  { key: 'team', label: 'Team' },
  { key: 'calendar', label: 'Calendar' },
];
