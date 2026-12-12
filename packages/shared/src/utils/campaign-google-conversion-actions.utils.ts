// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_CUSTOM_CONVERSION_GOAL_NOTE } from '../constants/campaign.constants';
import type { GoogleAdsConversionActionOption, GoogleConversionGoalNote } from '../interfaces/campaign.interface';

/**
 * The Implement tab's conversion-action picker (#4991) over the free-text `googleConversionActions`
 * value, which stays the one thing the request is built from: one id or resource name per line. The
 * picker reads that text to show what is picked and writes it back, so a create sends exactly the
 * lines the box would hold had the operator typed them.
 */

/**
 * The listed actions the text names — by `id` or `resourceName`, one trimmed line each — in list
 * order.
 */
export function googlePickedConversionActionIds(text: string, actions: readonly GoogleAdsConversionActionOption[]): string[] {
  const lines = new Set(conversionActionLines(text));
  return actions.filter((action) => lines.has(action.id) || lines.has(action.resourceName)).map((action) => action.id);
}

/**
 * The text after the picker changes to `pickedIds`: the picked actions first, in list order, each
 * keeping the line it already had (so a typed resource name is not respelled as an id) or written as
 * its `id`; then every other line, trimmed, including ids the list does not hold. Blank lines are
 * dropped. The request trims each line and drops blanks the same way, so nothing it would send changes.
 */
export function googleConversionActionsTextWithPicked(text: string, pickedIds: readonly string[], actions: readonly GoogleAdsConversionActionOption[]): string {
  const lines = conversionActionLines(text);
  const picked = new Set(pickedIds);
  const listed = actions
    .filter((action) => picked.has(action.id))
    .map((action) => lines.find((line) => line === action.id || line === action.resourceName) ?? action.id);
  const isListed = (line: string): boolean => actions.some((action) => line === action.id || line === action.resourceName);
  return [...listed, ...lines.filter((line) => !isListed(line))].join('\n');
}

/** What the picker shows for one action: its name, its category in words, and whether it is primary. */
export function googleConversionActionLabel(action: GoogleAdsConversionActionOption): string {
  const category = action.category.toLowerCase().replace(/_/g, ' ');
  const words = category === '' ? '' : ` · ${category.charAt(0).toUpperCase()}${category.slice(1)}`;
  return `${action.name}${words}${action.primaryForGoal ? ' · Primary' : ''}`;
}

/**
 * The account goal `action` belongs to, as the ids of its actions in list order (#7140), or null.
 * Mirrors campaign-service's match (lfx-v2-campaign-service#764): an account goal is a category and
 * origin pair, and a pick bids toward it only when it is exactly that pair's enabled primary
 * actions. The list holds enabled actions only. Null when `action` is not primary or has no
 * category or origin, or when any primary action lacks either, since it could be one of the goal's
 * actions; campaign-service then takes the custom-goal path whatever the pick is.
 */
function accountGoalActionIds(action: GoogleAdsConversionActionOption, actions: readonly GoogleAdsConversionActionOption[]): string[] | null {
  if (!action.primaryForGoal || !action.category || !action.origin) return null;
  if (actions.some((a) => a.primaryForGoal && (!a.category || !a.origin))) return null;
  return actions.filter((a) => a.primaryForGoal && a.category === action.category && a.origin === action.origin).map((a) => a.id);
}

/**
 * The ids an events brief seeds (#7140): every primary action of the account goal the seeded
 * action belongs to, so the campaign bids toward that goal and no custom goal is created. Just the
 * seeded action when it belongs to no account goal, or the list carries no origin.
 */
export function googleAccountGoalSeedIds(seedId: string, actions: readonly GoogleAdsConversionActionOption[]): string[] {
  const seed = actions.find((a) => a.id === seedId);
  return (seed && accountGoalActionIds(seed, actions)) ?? [seedId];
}

/**
 * What the pick in `text` bids toward (#7140), or null when nothing is picked or the list carries
 * no origin, so the answer would be a guess. An id the list does not hold makes it a custom goal.
 */
export function googleConversionGoalNote(text: string, actions: readonly GoogleAdsConversionActionOption[]): GoogleConversionGoalNote | null {
  const lines = conversionActionLines(text);
  if (lines.length === 0 || !actions.some((a) => a.origin)) return null;
  const custom: GoogleConversionGoalNote = { kind: 'custom-goal', message: GOOGLE_CUSTOM_CONVERSION_GOAL_NOTE };
  const picked = actions.filter((a) => lines.includes(a.id) || lines.includes(a.resourceName));
  if (!lines.every((line) => picked.some((a) => line === a.id || line === a.resourceName))) return custom;
  const goal = accountGoalActionIds(picked[0], actions);
  if (goal === null || goal.length !== picked.length || !picked.every((a) => goal.includes(a.id))) return custom;
  return {
    kind: 'account-goal',
    message: `This pick is the account's ${enumWords(picked[0].category)} (${enumWords(picked[0].origin ?? '')}) goal: the campaign bids toward it and no new conversion goal is created.`,
  };
}

function enumWords(value: string): string {
  const words = value.toLowerCase().replace(/_/g, ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

function conversionActionLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}
