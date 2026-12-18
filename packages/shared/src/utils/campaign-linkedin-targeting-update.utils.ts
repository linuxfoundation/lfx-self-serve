// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_STATUS_DELETED,
  CAMPAIGN_UNAVAILABLE_REASONS,
  LINKEDIN_TARGETING_FIELD,
  LINKEDIN_TARGETING_LIMITS,
  LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_GEO_URN_PATTERN,
  LINKEDIN_TARGETING_UPDATE_LOCALE_FACET,
  LINKEDIN_TARGETING_UPDATE_MAX_GEO_TARGETS,
  LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON,
} from '../constants/campaign.constants';
import type {
  CampaignIndexDoc,
  LinkedInConfigKeyRefusal,
  LinkedInTargeting,
  LinkedInTargetingUpdateChange,
  LinkedInTargetingUpdateConfirmed,
} from '../interfaces/campaign.interface';
import { campaignEtagVersion } from './campaign.utils';
import { linkedInTargetingRefusal } from './campaign-linkedin-targeting.utils';
import { emptyLinkedInTargetingDraft, linkedInTargetingDraftRefusal, linkedInTargetingForCreate } from './campaign-linkedin-targeting-form.utils';

/**
 * Changing a live LinkedIn campaign's targeting from the Optimize tab (#7404), through campaign-service's
 * `update-campaign-targeting` (cs#666). The targeting rules are the create's (`linkedInTargetingRefusal`, the editor's
 * `linkedInTargetingDraftRefusal`); these add what only the update has: the locations travel beside the targeting
 * (`geo_targets`, 1 to 100), and campaign-service adds an `interfaceLocales` clause when none names one, so ten clauses
 * without it are refused.
 */

const TARGETING_FIELD = 'targeting';
const GEO_FIELD = 'geoTargets';
const NO_GEO_MESSAGE = 'Add at least one location.';
const TOO_MANY_GEO_MESSAGE = `Choose at most ${LINKEDIN_TARGETING_UPDATE_MAX_GEO_TARGETS} locations.`;
const LOCALE_CLAUSE_MESSAGE = `With ${LINKEDIN_TARGETING_LIMITS.clauses} clauses, one must name an interface language: LinkedIn keeps the campaign's language as a clause of its own.`;

/** A panel with one empty clause, no exclusions and no locations. */
export function emptyLinkedInTargetingUpdateChange(): LinkedInTargetingUpdateChange {
  return { draft: emptyLinkedInTargetingDraft(), geoTargets: [] };
}

/** `urns` each once, in the order given. campaign-service drops duplicates the same way. */
export function linkedInTargetingUpdateGeoUrns(urns: readonly string[]): string[] {
  return [...new Set(urns)];
}

/** Why `raw` cannot go as `geo_targets`, or `null`: not a list of text, empty, over 100 distinct, or a value that is not `urn:li:geo:<id>`. */
export function linkedInTargetingUpdateGeoRefusal(raw: unknown): string | null {
  if (!Array.isArray(raw) || raw.some((urn) => typeof urn !== 'string')) return 'Locations must be a list of LinkedIn location URNs.';
  const urns = linkedInTargetingUpdateGeoUrns(raw as string[]);
  if (urns.length === 0) return NO_GEO_MESSAGE;
  if (urns.length > LINKEDIN_TARGETING_UPDATE_MAX_GEO_TARGETS) return TOO_MANY_GEO_MESSAGE;
  if (urns.some((urn) => !LINKEDIN_TARGETING_UPDATE_GEO_URN_PATTERN.test(urn))) return 'A location is not a LinkedIn location URN.';
  return null;
}

/**
 * Why `targeting` leaves campaign-service no room for its locale clause, or `null`: it holds the most clauses LinkedIn
 * takes and none names `interfaceLocales`, so the clause campaign-service would add makes one too many.
 */
export function linkedInTargetingUpdateLocaleRefusal(targeting: LinkedInTargeting): string | null {
  const full = targeting.include.length >= LINKEDIN_TARGETING_LIMITS.clauses;
  const named = targeting.include.some((clause) => Object.hasOwn(clause, LINKEDIN_TARGETING_UPDATE_LOCALE_FACET));
  return full && !named ? LOCALE_CLAUSE_MESSAGE : null;
}

/**
 * Why a `PATCH /api/campaigns/:campaignId/targeting` body's `targeting` and `geoTargets` cannot be sent, or `null`: the
 * create's targeting rules (against no employer exclusions: campaign-service merges the ones the create recorded), the
 * locale clause and the locations. Fields are named as the body names them. Messages never echo a caller value.
 */
export function linkedInTargetingUpdateRefusal(body: { targeting?: unknown; geoTargets?: unknown }): LinkedInConfigKeyRefusal | null {
  if (body.targeting === undefined || body.targeting === null) return { field: TARGETING_FIELD, message: 'Targeting is required.' };
  const refusal = linkedInTargetingRefusal({ targeting: body.targeting }, true, []);
  if (refusal !== null) return { field: refusal.field.replace(LINKEDIN_TARGETING_FIELD, TARGETING_FIELD), message: refusal.message };
  const locale = linkedInTargetingUpdateLocaleRefusal(body.targeting as LinkedInTargeting);
  if (locale !== null) return { field: `${TARGETING_FIELD}.include`, message: locale };
  const geo = linkedInTargetingUpdateGeoRefusal(body.geoTargets);
  return geo === null ? null : { field: GEO_FIELD, message: geo };
}

/** Why the panel's `change` cannot be saved, or `null`: the editor's own refusal, then the locale clause, then the locations. */
export function linkedInTargetingUpdateChangeRefusal(change: LinkedInTargetingUpdateChange): string | null {
  const draftRefusal = linkedInTargetingDraftRefusal(change.draft);
  if (draftRefusal !== null) return draftRefusal;
  const targeting = linkedInTargetingForCreate(change.draft);
  const locale = targeting === null ? null : linkedInTargetingUpdateLocaleRefusal(targeting);
  if (locale !== null) return locale;
  return linkedInTargetingUpdateGeoRefusal(change.geoTargets.map((geo) => geo.urn));
}

/** What a change sends: the targeting as a create sends it and the locations' URNs, each once; `null` while it is refused. */
export function linkedInTargetingUpdatePayload(change: LinkedInTargetingUpdateChange): { targeting: LinkedInTargeting; geoTargets: string[] } | null {
  const targeting = linkedInTargetingForCreate(change.draft);
  if (targeting === null || linkedInTargetingUpdateChangeRefusal(change) !== null) return null;
  return { targeting, geoTargets: linkedInTargetingUpdateGeoUrns(change.geoTargets.map((geo) => geo.urn)) };
}

/**
 * Why a LinkedIn row's targeting cannot be changed, or `''`: not created on LinkedIn yet, adopted (campaign-service
 * refuses an adopted campaign's targeting with 409), or deleted. Every other refusal is campaign-service's to make.
 */
export function linkedInTargetingUpdateUnavailableReason(campaign: Pick<CampaignIndexDoc, 'platform_campaign_id' | 'adopted'>, status: string): string {
  if (typeof campaign.platform_campaign_id !== 'string' || campaign.platform_campaign_id.trim() === '') return LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON;
  if (campaign.adopted === true) return LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON;
  if (status === CAMPAIGN_STATUS_DELETED) return CAMPAIGN_UNAVAILABLE_REASONS[CAMPAIGN_STATUS_DELETED];
  return '';
}

/**
 * Why an available targeting panel cannot submit right now, or `''`. Stale validator first, then a stale prefill: a panel
 * that opened on this session's saved targeting after a newer write on the row was seen (`linkedInTargetingUpdatePrefill`
 * no longer returns it), whose Save would send the old audience under the fresh ETag.
 */
export function linkedInTargetingUpdateBlockedReason(conflicted: boolean, otherWritePending: boolean, prefillStale = false): string {
  if (conflicted) return LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON;
  if (prefillStale) return LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON;
  if (otherWritePending) return LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON;
  return '';
}

/**
 * What the panel starts from: the targeting this session confirmed, only while no newer write on the row is known. The
 * index carries no targeting, so a row version past the confirmed one means someone may have replaced it since, and a
 * prefill of the old audience would then overwrite theirs under a fresh ETag. An unreadable version proves nothing, so it
 * starts empty too.
 */
export function linkedInTargetingUpdatePrefill(
  confirmed: LinkedInTargetingUpdateConfirmed | undefined,
  latestEtag: string | null | undefined
): LinkedInTargetingUpdateChange | null {
  if (confirmed === undefined || confirmed.version === null) return null;
  const latest = campaignEtagVersion(latestEtag);
  return latest !== null && latest <= confirmed.version ? confirmed.change : null;
}
