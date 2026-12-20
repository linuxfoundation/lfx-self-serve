// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED as NOT_MEASURED } from '../constants/campaign-creative-performance.constants';
import type {
  CampaignServiceConversionPerformance,
  CampaignServiceConversionRuleRow,
  ConversionPerformanceTable,
  ConversionPerformanceTableRow,
} from '../interfaces/campaign.interface';
import { linkedInPerformanceWindowLabel } from './campaign-linkedin-creative-performance.utils';
import { linkedInCurrencyCode } from './campaign-linkedin-monitor.utils';

// Deliberately NOT exported from the utils barrel, like the creative table's: import it by path.

/**
 * One LinkedIn campaign's conversions per conversion rule (lfx-v2-campaign-service#938) as the Optimize
 * tab's conversions-by-rule table shows it. Rows keep campaign-service's order (conversions, then value,
 * descending). A figure LinkedIn did not report reads "Not measured", never 0; the value has no currency
 * symbol, and its column names the ad account's currency, or says it was not reported.
 */
export function buildConversionPerformanceTable(read: CampaignServiceConversionPerformance): ConversionPerformanceTable {
  // An answer of the wrong shape is a failed read, never "no conversions", which only a real empty list may say.
  if (!read || !Array.isArray(read.conversion_rules)) {
    throw new Error('The conversion performance read carried no conversion rules list');
  }
  const code = linkedInCurrencyCode(read.currency);
  return {
    rows: read.conversion_rules.map(ruleRow),
    valueLabel: code === null ? 'Value (currency not reported)' : `Value (${code})`,
    windowLabel: linkedInPerformanceWindowLabel(read.window_start, read.window_end),
  };
}

function ruleRow(row: CampaignServiceConversionRuleRow): ConversionPerformanceTableRow {
  const name = typeof row.rule_name === 'string' ? row.rule_name.trim() : '';
  return {
    ruleId: row.rule_id,
    rule: name !== '' ? name : `Rule ${row.rule_id}`,
    conversions: countText(row.conversions),
    postClick: countText(row.post_click_conversions),
    postView: countText(row.post_view_conversions),
    value:
      finite(row.conversion_value) && row.conversion_value >= 0
        ? row.conversion_value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : NOT_MEASURED,
  };
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function countText(value: unknown): string {
  return finite(value) && value >= 0 ? value.toLocaleString('en-US') : NOT_MEASURED;
}
