// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_REUSED_BUDGET_PACING_WORDS,
  CAMPAIGN_REUSED_PLATFORM_STATUS_WORDS,
  CAMPAIGN_REUSED_RUN_STATE_WORDS,
  CAMPAIGN_REUSED_USD_BUDGET_PLATFORMS,
} from '../constants/campaign.constants';
import { CampaignBudgetType, CampaignReusedCampaignFacts, CampaignReusedNoteSource } from '../interfaces/campaign.interface';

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
 *
 * `reported` is what the ad platform said about a campaign it found by name and kept (LinkedIn,
 * lfx-v2-campaign-service#722). That campaign is older than campaign-service's record of it, so
 * the list's date, status and budget describe the record, not the campaign: when `reported` is
 * given, even with no field in it, the facts come from it alone, each left out when the platform
 * did not report it, and its status is worded from the platform's own vocabulary (a draft or an
 * ended campaign is said to be one, since its ads will not run). The
 * closing sentence differs too, and stays neutral about the ads: the create that found the campaign
 * added its ads to it, but campaign-service returns the same facts when a later create reuses its
 * record without sending anything, so the note names only the settings, which neither applied.
 */
export function campaignReusedCampaignNote(
  platform: string,
  campaignId: string | undefined,
  campaigns: readonly CampaignReusedNoteSource[] | null,
  reported?: CampaignReusedCampaignFacts
): string {
  const settings = reported
    ? 'It keeps the bid, budget and settings it was created with; the settings on this page were not applied to it.'
    : 'It keeps the budget, copy and settings it was created with; nothing set on this page was applied to it.';
  const campaign = reported
    ? { created_at: reported.createdAt, status: reported.status, budget_amount: reported.budgetAmount, budget_type: reported.budgetType }
    : reusedNoteRecord(platform, campaignId, campaigns);
  const facts = [
    reusedCreatedFact(campaign?.created_at),
    reusedRunStateFact(campaign?.status, reported ? CAMPAIGN_REUSED_PLATFORM_STATUS_WORDS : CAMPAIGN_REUSED_RUN_STATE_WORDS),
    reusedBudgetFact(platform, campaign?.budget_amount, campaign?.budget_type),
  ];
  return [...facts.filter((fact) => fact !== ''), settings].join(' ');
}

/** The brief's campaign-list entry for the returned campaign, matched on its platform and id, since ids from different platforms can coincide. */
function reusedNoteRecord(
  platform: string,
  campaignId: string | undefined,
  campaigns: readonly CampaignReusedNoteSource[] | null
): CampaignReusedNoteSource | undefined {
  if (!campaignId) return undefined;
  return campaigns?.find((entry) => entry.platform === platform && entry.platform_campaign_id === campaignId);
}

function reusedCreatedFact(createdAt: string | undefined): string {
  const created = createdAt ? new Date(createdAt) : null;
  if (created === null || Number.isNaN(created.getTime())) return '';
  return `First created ${created.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}.`;
}

function reusedRunStateFact(status: string | undefined, vocabulary: Readonly<Record<string, string>>): string {
  const words = status !== undefined && Object.hasOwn(vocabulary, status) ? vocabulary[status] : undefined;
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

/**
 * What a platform reported about a campaign it found by name and kept (`reused_campaign` on a campaign-service job
 * result, lfx-v2-campaign-service#722), reduced to the fields the reuse note can state plainly. Any object is kept, even
 * one with no field left, because its presence alone says the platform found the campaign by name, which changes what
 * the note says; `undefined` only for a value that is not an object.
 *
 * The note renders these as text, so only the shape is policed: a status is kept when it is a short lower-case word, a
 * budget only as a positive finite number with a known pacing (the two travel together), and a creation time only when
 * it parses. Anything else is dropped rather than shown.
 */
export function campaignReusedCampaignFacts(value: unknown): CampaignReusedCampaignFacts | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const raw = value as Record<string, unknown>;
  const facts: CampaignReusedCampaignFacts = {};
  if (typeof raw['status'] === 'string' && /^[a-z_]{1,40}$/.test(raw['status'])) {
    facts.status = raw['status'];
  }
  const amount = raw['budget_amount'];
  const pacing = raw['budget_type'];
  if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0 && (pacing === 'daily' || pacing === 'lifetime')) {
    facts.budgetAmount = amount;
    facts.budgetType = pacing;
  }
  if (typeof raw['created_at'] === 'string' && !Number.isNaN(Date.parse(raw['created_at']))) {
    facts.createdAt = raw['created_at'];
  }
  return facts;
}
