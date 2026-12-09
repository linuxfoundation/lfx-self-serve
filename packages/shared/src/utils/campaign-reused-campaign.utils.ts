// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_REUSED_BUDGET_PACING_WORDS, CAMPAIGN_REUSED_RUN_STATE_WORDS, CAMPAIGN_REUSED_USD_BUDGET_PLATFORMS } from '../constants/campaign.constants';
import { CampaignBudgetType, CampaignReusedNoteSource } from '../interfaces/campaign.interface';

/**
 * What the Implement tab says under a campaign that campaign-service returned instead of creating
 * (`reused`, #6654).
 *
 * "Existing campaign returned" alone read as success, but the campaign keeps the budget, copy and
 * settings it was created with, and nothing set on this page reaches it. In the KubeCon EU sweep
 * that was a paused Search campaign from weeks earlier at a different daily budget. So the line
 * says when it was first created, whether it is paused or running, and what it spends (#6833), all
 * read from the brief's campaign list, matched on the platform and its campaign id, since ids from
 * different ad platforms can coincide. Then it says that this page's settings were not applied.
 *
 * Each detail is left out when the list does not hold the campaign or does not hold that detail:
 * the date when it is missing or unreadable; the run state unless the toggle recorded one
 * (`created` and the other provisioning states say nothing about delivery); and the budget unless
 * campaign-service indexed a positive amount with a known pacing (from v1.0.49). The amount carries
 * no currency symbol and no decimals when whole. It is named as USD on LinkedIn and Reddit, which
 * budget in USD, and as the ad account's currency on every other platform.
 */
export function campaignReusedCampaignNote(platform: string, campaignId: string | undefined, campaigns: readonly CampaignReusedNoteSource[] | null): string {
  const campaign = campaignId ? campaigns?.find((entry) => entry.platform === platform && entry.platform_campaign_id === campaignId) : undefined;
  const settings = 'It keeps the budget, copy and settings it was created with; nothing set on this page was applied to it.';
  const facts = [
    reusedCreatedFact(campaign?.created_at),
    reusedRunStateFact(campaign?.status),
    reusedBudgetFact(platform, campaign?.budget_amount, campaign?.budget_type),
  ];
  return [...facts.filter((fact) => fact !== ''), settings].join(' ');
}

function reusedCreatedFact(createdAt: string | undefined): string {
  const created = createdAt ? new Date(createdAt) : null;
  if (created === null || Number.isNaN(created.getTime())) return '';
  return `First created ${created.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}.`;
}

function reusedRunStateFact(status: string | undefined): string {
  const words = status !== undefined && Object.hasOwn(CAMPAIGN_REUSED_RUN_STATE_WORDS, status) ? CAMPAIGN_REUSED_RUN_STATE_WORDS[status] : undefined;
  return words ? `It is ${words}.` : '';
}

function reusedBudgetFact(platform: string, amount: number | undefined, type: string | undefined): string {
  const pacing =
    type !== undefined && Object.hasOwn(CAMPAIGN_REUSED_BUDGET_PACING_WORDS, type)
      ? CAMPAIGN_REUSED_BUDGET_PACING_WORDS[type as CampaignBudgetType]
      : undefined;
  if (pacing === undefined || typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return '';
  // Whole amounts without decimals, so a zero-decimal currency such as JPY does not read "5,000.00".
  const decimals = Number.isInteger(amount) ? 0 : 2;
  const shown = amount.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const currency = CAMPAIGN_REUSED_USD_BUDGET_PLATFORMS.has(platform) ? 'in USD' : "in the ad account's currency";
  return `Its budget is ${shown} ${pacing}, ${currency}.`;
}
