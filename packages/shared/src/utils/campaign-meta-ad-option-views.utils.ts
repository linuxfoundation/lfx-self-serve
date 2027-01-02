// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_AD_OPTION_FIELDS } from '../constants/campaign.constants';
import type { MetaAdOptionField, MetaAdOptionsEnabled, MetaAdOptionView } from '../interfaces/campaign.interface';
import { metaAdOptionAnswer, metaAdOptionApplies, metaAdOptionValueLabel, metaOptimizationGoals } from './campaign-meta-ad-options.utils';
import { metaCallToActionAllowedWithLeadForm } from './campaign-meta-lead-form.utils';

// Its own file because it reads both the ad-option and the lead-form rules, and the lead-form utils already
// import the ad-option utils: kept here, neither of those two imports the other back.

/**
 * The Meta ad choice dropdowns the Implement tab offers: each only on an explicit yes and where the
 * objective takes it. An optimization goal shows on its own yes (#8094), and under manual bidding every goal but link clicks is disabled, and a call to action a lead
 * form cannot carry is disabled while the create carries one. A custom conversion (#7979) hides the conversion event it replaces.
 */
export function metaAdOptionViews(
  enabled: MetaAdOptionsEnabled,
  objective: string,
  manualBidding: boolean,
  leadFormRequested: boolean,
  customConversion = false
): MetaAdOptionView[] {
  const values = (field: MetaAdOptionField): readonly string[] =>
    field.key === 'optimizationGoal' ? metaOptimizationGoals(objective, leadFormRequested) : field.values;
  return META_AD_OPTION_FIELDS.filter((field) => metaAdOptionApplies(field, objective) && !(customConversion && field.key === 'conversionEvent'))
    .map((field) => ({ field, offered: values(field).filter((value) => metaAdOptionAnswer(enabled, field.key, value) === true) }))
    .filter(({ offered }) => offered.length > 0)
    .map(({ field, offered }) => ({
      key: field.key,
      label: field.label,
      notSetLabel: field.notSetLabel ?? `Not set (${metaAdOptionValueLabel(field, values(field)[0])})`,
      options: offered.map((value) => ({
        value,
        label: metaAdOptionValueLabel(field, value),
        disabled:
          (field.key === 'optimizationGoal' && value !== 'LINK_CLICKS' && manualBidding) ||
          (field.key === 'callToAction' && !metaCallToActionAllowedWithLeadForm(value, leadFormRequested)),
      })),
    }));
}
