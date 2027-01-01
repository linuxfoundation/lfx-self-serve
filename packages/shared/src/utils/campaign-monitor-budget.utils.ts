// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * A Meta row's budget cell on Monitor: the total budget, else the daily one, else a dash. campaign-service
 * sends 0 for a Meta budget it cannot state as one figure (ad set budgets that cannot be added up, or a
 * campaign edited during the period), so 0 is never shown as money.
 */
export function campaignMonitorBudgetText(totalBudget: number, dailyBudget: number, currency: (amount: number) => string): string {
  const known = [totalBudget, dailyBudget].find((amount) => Number.isFinite(amount) && amount > 0);
  return known === undefined ? '—' : currency(known);
}
