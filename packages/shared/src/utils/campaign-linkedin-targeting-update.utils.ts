// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_STATUS_DELETED,
  CAMPAIGN_UNAVAILABLE_REASONS,
  LINKEDIN_GEO_RESOLVE_MAP,
  LINKEDIN_LOCATION_FACETS,
  LINKEDIN_TARGETING_EDITOR_FACETS,
  LINKEDIN_TARGETING_FIELD,
  LINKEDIN_TARGETING_LIMITS,
  LINKEDIN_TARGETING_STATIC_VALUES,
  LINKEDIN_TARGETING_UPDATE_ADOPTED_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON,
  LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON,
  LINKEDIN_TARGETING_UPDATE_GEO_URN_PATTERN,
  LINKEDIN_TARGETING_UPDATE_LOCALE_FACET,
  LINKEDIN_TARGETING_UPDATE_MAX_GEO_TARGETS,
  LINKEDIN_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK,
  LINKEDIN_TARGETING_UPDATE_UNPROVISIONED_REASON,
  LINKEDIN_TARGETING_VALUE_KINDS,
} from '../constants/campaign.constants';
import type {
  CampaignIndexDoc,
  CampaignServiceLinkedInTargetingRead,
  LinkedInConfigKeyRefusal,
  LinkedInLocationFacet,
  LinkedInTargeting,
  LinkedInTargetingEditorFacet,
  LinkedInTargetingFacetPicks,
  LinkedInTargetingSummarySection,
  LinkedInTargetingUpdateChange,
  LinkedInTargetingUpdateStart,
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

/** Why an available targeting panel cannot submit right now, or `''`. Stale validator first. */
export function linkedInTargetingUpdateBlockedReason(conflicted: boolean, otherWritePending: boolean): string {
  if (conflicted) return LINKEDIN_TARGETING_UPDATE_BLOCKED_STALE_REASON;
  if (otherWritePending) return LINKEDIN_TARGETING_UPDATE_BLOCKED_BUSY_REASON;
  return '';
}

/** Every fixed-list value's LinkedIn name, per facet. */
const STATIC_NAMES: Readonly<Partial<Record<LinkedInTargetingEditorFacet, ReadonlyMap<string, string>>>> = Object.fromEntries(
  Object.entries(LINKEDIN_TARGETING_STATIC_VALUES).map(([facet, values]) => [facet, new Map(values.map((value) => [value.urn, value.name]))])
);

const GEO_NAMES: ReadonlyMap<string, string> = new Map(Object.values(LINKEDIN_GEO_RESOLVE_MAP).map((target) => [target.urn, target.label]));

const EDITOR_FACETS: ReadonlySet<string> = new Set(LINKEDIN_TARGETING_EDITOR_FACETS.map((facet) => facet.key));

const SEGMENT_FACETS: ReadonlySet<string> = new Set(LINKEDIN_TARGETING_EDITOR_FACETS.filter((facet) => facet.kind === 'segment').map((facet) => facet.key));

/** The part of a URN after its last colon, or `''`. */
function urnId(urn: string): string {
  const colon = urn.lastIndexOf(':');
  return colon >= 0 ? urn.slice(colon + 1) : '';
}

/**
 * How one targeting value reads in the panel: its LinkedIn name where the fixed lists know it, else its kind and id
 * (`Skill #17`), else the URN as it came. The live targeting read returns URNs only.
 */
export function linkedInTargetingValueName(facet: LinkedInTargetingEditorFacet, urn: string): string {
  const known = STATIC_NAMES[facet]?.get(urn);
  if (known !== undefined) return known;
  const id = urnId(urn);
  return id === '' ? urn : `${LINKEDIN_TARGETING_VALUE_KINDS[facet]} #${id}`;
}

/** A location's label: the geo map's name, else `Location #<id>`. */
export function linkedInGeoTargetLabel(urn: string): string {
  const known = GEO_NAMES.get(urn);
  if (known !== undefined) return known;
  const id = urnId(urn);
  return id === '' ? urn : `Location #${id}`;
}

function isUrnList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((urn) => typeof urn === 'string');
}

function isFacetRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** `record`'s facets as editor picks, each value named; facets the editor does not offer are left to the caller. */
function picksOf(record: Record<string, unknown>): LinkedInTargetingFacetPicks {
  const picks: LinkedInTargetingFacetPicks = {};
  for (const [facet, urns] of Object.entries(record)) {
    if (!EDITOR_FACETS.has(facet) || !isUrnList(urns) || urns.length === 0) continue;
    const key = facet as LinkedInTargetingEditorFacet;
    picks[key] = urns.map((urn) => ({ urn, name: linkedInTargetingValueName(key, urn) }));
  }
  return picks;
}

/** A sentence from campaign-service's reason: first letter up, a full stop at the end. */
function asSentence(reason: string): string {
  const text = reason.trim();
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}

/**
 * What the Optimize panel opens on (#7505): campaign-service's live targeting read as the editor holds it, the read's
 * ETag for If-Match, the staff exclusions to show, and why Save is held (`''` when it is not). `null` when the read is
 * not one the panel can show, so it shows a failure rather than an editor that could save over the live targeting.
 *
 * Save is held when campaign-service says the read cannot be sent back (every campaign, while its
 * `LINKEDIN_ADS_TARGETING_UPDATE_ENABLED` is off), and when the read names a facet the editor does not offer, which the
 * editor would otherwise drop. Segments read from the campaign are on the campaign's own ad account, so they are kept as
 * picked for `segmentsOwner`, the panel's segment owner.
 */
export function linkedInTargetingUpdateStartFromRead(read: unknown, segmentsOwner: string): LinkedInTargetingUpdateStart | null {
  if (!isFacetRecord(read)) return null;
  const { version, etag, geo_targets: geoTargets, location_facet: locationFacet, targeting } = read as Partial<CampaignServiceLinkedInTargetingRead>;
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return null;
  if (!isUrnList(geoTargets) || !(LINKEDIN_LOCATION_FACETS as readonly unknown[]).includes(locationFacet)) return null;
  if (!isFacetRecord(targeting) || !Array.isArray(targeting.include) || !targeting.include.every(isFacetRecord)) return null;
  const exclude: Record<string, unknown> = targeting.exclude === undefined ? {} : targeting.exclude;
  if (!isFacetRecord(exclude)) return null;

  // A facet whose value is not a list of URNs would be dropped from the editor, and a save would then replace the live
  // audience without it: such a read is refused whole, as a malformed one is.
  if (![...targeting.include, exclude].every((record) => Object.values(record).every(isUrnList))) return null;

  const clauses = targeting.include.map(picksOf);
  const excludePicks = picksOf(exclude);
  const facets = [...targeting.include.flatMap((clause) => Object.keys(clause)), ...Object.keys(exclude)];
  const unknownFacets = [...new Set(facets.filter((facet) => !EDITOR_FACETS.has(facet)))];
  const hasSegments = facets.some((facet) => SEGMENT_FACETS.has(facet));
  const staffUrns = isUrnList(read['employer_exclusions']) ? read['employer_exclusions'] : [];
  const editable = read['editable'] === true;
  const reason = typeof read['not_editable_reason'] === 'string' && read['not_editable_reason'].trim() !== '' ? read['not_editable_reason'] : '';

  let notEditableReason = '';
  if (!editable) {
    notEditableReason = reason === '' ? LINKEDIN_TARGETING_UPDATE_NOT_EDITABLE_FALLBACK : asSentence(reason);
  } else if (unknownFacets.length > 0) {
    notEditableReason = `This campaign also targets ${unknownFacets.join(', ')}, which this panel can't show. Change its targeting in LinkedIn Campaign Manager.`;
  }

  return {
    change: {
      draft: { clauses: clauses.length > 0 ? clauses : [{}], exclude: excludePicks, segmentsAccountId: hasSegments ? segmentsOwner : null },
      geoTargets: linkedInTargetingUpdateGeoUrns(geoTargets).map((urn) => ({ urn, label: linkedInGeoTargetLabel(urn) })),
    },
    etag: typeof etag === 'string' && etag.trim() !== '' ? etag : `"${version}"`,
    version,
    locationFacet: locationFacet as LinkedInLocationFacet,
    staffExclusions: staffUrns.map((urn) => ({ urn, name: linkedInTargetingValueName('employers', urn) })),
    summary: linkedInTargetingReadSummary(targeting.include as Record<string, string[]>[], exclude as Record<string, string[]>),
    notEditableReason,
  };
}

/**
 * Whether a panel opened on the read at `readVersion` is out of date: a write on the row since (one this session made,
 * or one a list refresh showed) moved it past that version, so Save would send an old audience. An unreadable row ETag
 * proves nothing, and the index may lag behind the read.
 */
export function linkedInTargetingUpdateReadStale(readVersion: number, latestEtag: string | null | undefined): boolean {
  const latest = campaignEtagVersion(latestEtag);
  return latest !== null && latest > readVersion;
}

const FACET_LABELS: ReadonlyMap<string, string> = new Map(LINKEDIN_TARGETING_EDITOR_FACETS.map((facet) => [facet.key, facet.label]));

/** One record's facets as text: the editor's label and value names, or LinkedIn's own facet key and the URNs as they came. */
function summaryFacets(record: Record<string, string[]>): { label: string; values: string }[] {
  return Object.entries(record)
    .filter(([, urns]) => urns.length > 0)
    .map(([facet, urns]) => {
      const known = EDITOR_FACETS.has(facet);
      const values = urns.map((urn) => (known ? linkedInTargetingValueName(facet as LinkedInTargetingEditorFacet, urn) : urn));
      return { label: FACET_LABELS.get(facet) ?? facet, values: values.join(', ') };
    });
}

/**
 * The live targeting as text, for the panel to show when it cannot be changed (#7505): each include clause, then the
 * exclusions. Built from the read itself, not the editor's draft, so a facet the editor does not offer is listed too. The
 * editor is not shown then, because its controls would be inert and an inert subtree is hidden from screen readers.
 */
export function linkedInTargetingReadSummary(include: Record<string, string[]>[], exclude: Record<string, string[]>): LinkedInTargetingSummarySection[] {
  const sections: LinkedInTargetingSummarySection[] = include
    .map(summaryFacets)
    .filter((facets) => facets.length > 0)
    .map((facets, index) => ({ heading: `Must match clause ${index + 1}`, facets }));
  const excluded = summaryFacets(exclude);
  if (excluded.length > 0) sections.push({ heading: 'Excluded', facets: excluded });
  return sections;
}
