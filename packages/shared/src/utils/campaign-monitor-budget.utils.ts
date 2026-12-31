// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * A Monitor row's budget cell: the total budget, else the daily one, else a dash. campaign-service
 * sends 0 for a budget it cannot state as one figure (such as a Meta campaign whose ad set budgets
 * cannot be added up, or one edited during the period), so 0 is never shown as money.
 */
export function campaignMonitorBudgetText(totalBudget: number, dailyBudget: number, currency: (amount: number) => string): string {
  const known = [totalBudget, dailyBudget].find((amount) => Number.isFinite(amount) && amount > 0);
  return known === undefined ? '—' : currency(known);
}
