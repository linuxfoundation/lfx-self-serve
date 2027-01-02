// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MarketingOsComputeGroup,
  MarketingOsComputeGrouping,
  MarketingOsComputeUsageRow,
  MarketingOsComputerLimits,
  MarketingOsComputerLimitsForm,
  MarketingOsComputerLimitsOverview,
  MarketingOsComputerLimitsParse,
} from '../interfaces/marketing-os.interface';

/** The Agent's name where this app knows it, otherwise its ID. */
export function marketingOsAgentName(botId: string): string {
  if (botId === 'general-assistant') return 'CMO Agent';
  if (botId === 'brand-manager' || botId === 'brand') return 'Brand Manager';
  if (botId === 'event-pacing') return 'Event Manager';
  return botId;
}

export function marketingOsComputerLimitsForm(limits: MarketingOsComputerLimits): MarketingOsComputerLimitsForm {
  return {
    awake: String(limits.awake),
    monthlyBudget: limits.monthlyBudget === null ? '' : limits.monthlyBudget.toFixed(Number.isInteger(limits.monthlyBudget) ? 0 : 2),
    personHours: limits.personHours === null ? '' : String(limits.personHours),
    idleMinutes: String(limits.idleMinutes),
    warnPercent: String(limits.warnPercent),
  };
}

function wholeNumber(text: string, min: number, max: number): number | null {
  const value = /^\d{1,6}$/.test(text.trim()) ? Number(text.trim()) : NaN;
  return value >= min && value <= max ? value : null;
}

/** Dollars with a point for cents. Commas are refused, because "1,50" means 1.50 to some people and 150 to others. */
function amount(text: string): number {
  return /^\d{1,7}(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

/** Reads the form. An empty budget or hours field means no limit, and 0 means none. */
export function marketingOsParseComputerLimits(
  form: MarketingOsComputerLimitsForm,
  revision: number,
  maximum: MarketingOsComputerLimitsOverview['maximum']
): MarketingOsComputerLimitsParse {
  const errors: MarketingOsComputerLimitsParse['errors'] = {};
  const awake = wholeNumber(form.awake, 0, maximum.awake);
  if (awake === null) errors.awake = `Enter a whole number from 0 to ${maximum.awake}.`;

  const budgetText = form.monthlyBudget.trim();
  const budget = budgetText === '' ? null : amount(budgetText);
  const most = maximum.monthlyBudget ?? 1_000_000;
  if (Number.isNaN(budget)) errors.monthlyBudget = 'Use only digits, with a point for cents, such as 1500 or 1.50. Leave it empty for no limit.';
  else if (budget !== null && budget > most)
    errors.monthlyBudget = `Enter an amount from 0 to ${most.toLocaleString('en-US')}, or leave it empty for no limit.`;

  const hours = form.personHours.trim() === '' ? null : wholeNumber(form.personHours, 0, 744);
  if (hours === null && form.personHours.trim() !== '') errors.personHours = 'Enter whole hours from 0 to 744, or leave it empty for no limit.';
  const idleMinutes = wholeNumber(form.idleMinutes, 10, 60);
  if (idleMinutes === null) errors.idleMinutes = 'Enter whole minutes from 10 to 60.';
  const warnPercent = wholeNumber(form.warnPercent, 1, 100);
  if (warnPercent === null) errors.warnPercent = 'Enter a whole number from 1 to 100.';

  if (Object.keys(errors).length || awake === null || idleMinutes === null || warnPercent === null) return { errors, limits: null };
  return { errors, limits: { revision, awake, monthlyBudget: budget, personHours: hours, idleMinutes, warnPercent } };
}

export function marketingOsUsd(value: number): string {
  if (value > 0 && value < 0.01) return 'Less than $0.01';
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/** Awake time in words, such as "3 h 5 min". */
export function marketingOsAwakeTime(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes < 1) return seconds > 0 ? 'Less than 1 min' : '0 min';
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60).toLocaleString('en-US')} h${rest ? ` ${rest} min` : ''}`;
}

function computeGroupOf(row: MarketingOsComputeUsageRow, by: MarketingOsComputeGrouping): { key: string; name: string } {
  if (by === 'day') return { key: row.day, name: row.day };
  if (by === 'person') return { key: row.personId, name: row.personId };
  return row.botId ? { key: row.botId, name: marketingOsAgentName(row.botId) } : { key: '', name: 'Started by a person' };
}

/** Adds up usage by person, Agent or day. Time without an agreed price is kept apart, so it never looks free. */
export function marketingOsGroupComputeUsage(rows: readonly MarketingOsComputeUsageRow[], by: MarketingOsComputeGrouping): MarketingOsComputeGroup[] {
  const groups = new Map<string, MarketingOsComputeGroup>();
  for (const row of rows) {
    const { key, name } = computeGroupOf(row, by);
    const group = groups.get(key) ?? { key, name, seconds: 0, cost: null, unpricedSeconds: 0 };
    group.seconds += row.seconds;
    if (row.cost === null) group.unpricedSeconds += row.seconds;
    else group.cost = (group.cost ?? 0) + row.cost;
    groups.set(key, group);
  }
  const list = [...groups.values()];
  return by === 'day' ? list.sort((a, b) => b.key.localeCompare(a.key)) : list.sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
}

export function marketingOsComputeCost({ cost, unpricedSeconds }: Pick<MarketingOsComputeGroup, 'cost' | 'unpricedSeconds'>): string {
  if (cost === null) return unpricedSeconds > 0 ? 'Rate not set' : marketingOsUsd(0);
  return unpricedSeconds > 0 ? `${marketingOsUsd(cost)} + unpriced time` : marketingOsUsd(cost);
}
