// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CampaignServiceConversionActionRow,
  CampaignServiceConversionsByAction,
  GoogleConversionsByActionTable,
  GoogleConversionsByActionTableRow,
} from '../interfaces/campaign.interface';
import { utcWindowLabel } from './campaign-linkedin-creative-performance.utils';

const NOT_REPORTED = 'Not reported';

/**
 * One Google Ads campaign's conversions per conversion action (lfx-v2-campaign-service#952) as the Optimize
 * tab's conversions-by-action table shows them. Rows keep campaign-service's order (conversions, then all
 * conversions, descending). Conversions keep up to two fractional digits, as Google credits fractions under
 * data-driven attribution. The value has no currency symbol: its column names the customer's currency, or
 * says it was not reported. View-through conversions are the campaign's, because Google does not split them
 * by action.
 */
export function buildGoogleConversionsByActionTable(read: CampaignServiceConversionsByAction): GoogleConversionsByActionTable {
  // An answer of the wrong shape is a failed read, never "no conversions", which only a real empty list may say.
  if (!read || !Array.isArray(read.actions)) {
    throw new Error('The conversions by action read carried no actions list');
  }
  const code = typeof read.currency === 'string' && /^[A-Z]{3}$/.test(read.currency) ? read.currency : null;
  return {
    rows: read.actions.map(actionRow),
    valueLabel: code === null ? 'Value (currency not reported)' : `Value (${code})`,
    windowLabel: utcWindowLabel(read.window_start, read.window_end),
    viewThrough: usable(read.view_through_conversions) ? read.view_through_conversions.toLocaleString('en-US') : NOT_REPORTED,
    truncated: read.truncated === true,
  };
}

function actionRow(row: CampaignServiceConversionActionRow): GoogleConversionsByActionTableRow {
  const name = typeof row.conversion_action_name === 'string' ? row.conversion_action_name.trim() : '';
  return {
    actionId: row.conversion_action_id,
    action: name !== '' ? name : `Conversion action ${row.conversion_action_id}`,
    conversions: figureText(row.conversions),
    allConversions: figureText(row.all_conversions),
    value: usable(row.conversions_value) ? row.conversions_value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : NOT_REPORTED,
  };
}

function usable(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function figureText(value: unknown): string {
  return usable(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : NOT_REPORTED;
}
