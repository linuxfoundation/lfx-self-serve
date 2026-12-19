// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_NEWSLETTER_SUGGESTION_CONTENT_TYPES,
  CAMPAIGN_NEWSLETTER_SUGGESTION_LIMIT,
  CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS,
  CAMPAIGN_DELIVERY_TYPES,
  COMPETITOR_KEYWORD_PATTERN,
  GENERATED_GOOGLE_COPY_WIDTHS,
  GOOGLE_COPY_RULE_REWRITE_ATTEMPTS,
  GOOGLE_COPY_RULE_REWRITE_MAX_TOKENS,
  GOOGLE_BRIEF_LONG_HEADLINE_COUNT,
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_DESCRIPTION_REWRITE_MAX_TOKENS,
  GOOGLE_SITELINK_DESCRIPTION_MAX_TOKENS,
  GOOGLE_DEMAND_GEN_IMAGE_AD_LINES,
  GOOGLE_SEARCH_AD_MIN_LINES,
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  GOOGLE_BRIEF_SITELINK_COUNT,
  GOOGLE_BRIEF_SNIPPET_COUNT,
  GOOGLE_BRIEF_SNIPPET_HEADERS,
  GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES,
  GOOGLE_ADS_MAX_SNIPPET_VALUES,
  GOOGLE_ADS_MIN_SNIPPET_VALUES,
  GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES,
  GOOGLE_BRIEF_AUDIENCE_APPROACHES,
  GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST,
  GOOGLE_BRIEF_TARGETING_LIMITS,
  GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION,
  GOOGLE_SHARED_CALLS_TO_ACTION,
  googleAdsBoundExtensionText,
  googleAdsToLower,
  isGoogleAdsServableUrl,
  JOB_LOST_MESSAGE,
  MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH,
  MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
  META_CHAR_LIMITS,
  CAMPAIGN_NEWSLETTER_SUGGESTION_KINDS,
  LINKEDIN_CHAR_LIMITS,
  REDDIT_GENERATED_HEADLINE_MAX_CHARS,
  REDDIT_HEADLINE_REWRITE_MAX_TOKENS,
  SOCIAL_AD_MIN_VARIANTS,
  TWITTER_GENERATED_TWEET_MAX_CHARS,
} from '@lfx-one/shared/constants';
import { NEWSLETTER_SUGGESTION_TEXT_ADDRESS, NEWSLETTER_SUGGESTIONS_SYSTEM_PROMPT } from '../constants/campaign-newsletter.constants';
import {
  campaignSurveySourceTextTooLong,
  deriveNewsletterSlug,
  deriveSurveySlug,
  newsletterBriefName,
  googleAdsCampaignUrl,
  parseNegativeKeywordInput,
  surveySourceTitle,
} from '@lfx-one/shared/utils/campaign.utils';
import { fitAdCopyToWidth } from '@lfx-one/shared/utils/campaign-ad-copy.utils';
import { briefVenueRegionGeoTargets, holdSocialBriefGeosToVenueRegion } from '@lfx-one/shared/utils/campaign-brief-targeting.utils';
import {
  checkDemandGenHeadlines,
  checkGoogleLinesAgainstEventDates,
  fitGoogleDescriptions,
  googleBriefEventFacts,
  googleShortDescriptionCut,
  parseGoogleEventDayRange,
} from '@lfx-one/shared/utils/campaign-google-brief-check.utils';
import {
  acceptedGoogleCopyRuleRewrites,
  googleCopyRuleRewritePrompt,
  googleCopyRuleRewriteTargets,
} from '@lfx-one/shared/utils/campaign-google-copy-rule-rewrite.utils';
import { googleEventCallToAction, holdGoogleLinesToCopyRules } from '@lfx-one/shared/utils/campaign-google-copy-rules.utils';
import { googleBusinessNameWithin, googleFoundationBusinessName } from '@lfx-one/shared/utils/campaign-google-business-name.utils';
import { campaignRegistrationUrlOrPage } from '@lfx-one/shared/utils/campaign-event-details.utils';
import { campaignBriefHubSpotToken } from '@lfx-one/shared/utils/campaign-hubspot-utm.utils';
import { normalizeGoogleBriefTargetingFields } from '@lfx-one/shared/utils/campaign-brief-targeting.utils';
import { checkRedditGeneratedVariants, checkSocialAdVariants, checkTwitterTweetVariants } from '@lfx-one/shared/utils/campaign-social-copy-check.utils';
import {
  googleBriefCampaignTypes,
  googleBriefCampaignTypesFromCopy,
  googleBriefCopyKeys,
  googleBriefTargetingKey,
  withoutUnplannedGoogleCopy,
} from '@lfx-one/shared/utils/campaign-google-brief-types.utils';
import {
  googleBriefFillSitelinkCandidates,
  isOffGoalSitelinkUrl,
  shapeGoogleCallouts,
  shapeGoogleStructuredSnippets,
} from '@lfx-one/shared/utils/campaign-google-extensions.utils';
import { googleAdsTextWeight } from '@lfx-one/shared/utils/campaign-google-search-ads.utils';
import { keywordsForCampaignGoal, negativeKeywordsWithoutYears } from '@lfx-one/shared/utils/campaign-search-keywords.utils';
import { campaignNameEvent, campaignNameRegion, campaignNameTargeting } from '@lfx-one/shared/utils/campaign-google-name.utils';
import {
  googleDemandGenEventCopyJobsPrompt,
  googleDescriptionLengthPrompt,
  googleShortDescriptionAd,
  googleSearchEventCopyJobsPrompt,
} from '@lfx-one/shared/utils/campaign-google-copy-jobs.utils';
import {
  acceptedGoogleDescriptionRewrites,
  googleDescriptionRewritePrompt,
  googleDescriptionsToRewrite,
} from '@lfx-one/shared/utils/campaign-google-description-rewrite.utils';
import { describedGoogleSitelinks, googleSitelinkDescriptionPrompt } from '@lfx-one/shared/utils/campaign-google-sitelink-descriptions.utils';
import {
  acceptedRedditHeadlineRewrites,
  redditHeadlineRewritePrompt,
  redditHeadlinesToRewrite,
} from '@lfx-one/shared/utils/campaign-reddit-headline-rewrite.utils';
import {
  keywordHistoryLowPerformers,
  keywordHistoryPromptBlock,
  keywordHistorySeriesName,
  rankKeywordHistory,
} from '@lfx-one/shared/utils/campaign-keyword-history.utils';

import { isConfidentMatch, scoreCampaignName } from './campaign-utm-mapper';

import type {
  BulkKeywordActionRequest,
  BulkKeywordActionResponse,
  CampaignBriefRefineRequest,
  CampaignBriefRequest,
  CampaignCreateRequest,
  CampaignCreateResponse,
  CampaignCreateResult,
  CampaignEventSponsor,
  CampaignJobStatus,
  CampaignKeyword,
  CampaignPlatform,
  CampaignProgramType,
  CampaignSitelink,
  CampaignSSEEventType,
  CampaignStatusUpdateRequest,
  CampaignStatusUpdateResult,
  HubSpotUtmLookupResult,
  KeywordActionResponse,
  LinkedInCampaignCreateResult,
  MetaCampaignCreateResult,
  RedditCampaignCreateResult,
  CampaignNewsletterSuggestion,
  CampaignNewsletterSuggestionKind,
  CampaignNewsletterSuggestionsRequest,
  CampaignNewsletterSuggestionsResult,
  GoogleBriefCampaignType,
  GoogleBriefEventFacts,
  GoogleCopyRuleRewriteBlocks,
  GoogleCopyRuleRewriteTarget,
  GoogleDescriptionRewriteList,
  SocialAdCopyField,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { instance as gaxiosInstance } from 'gaxios';
import { GoogleAdsApi, enums } from 'google-ads-api';
import type { Customer } from 'google-ads-api';

import { ServiceValidationError } from '../errors/service-validation.error';
import { AiProxyError, aiErrorDetail, aiErrorSummary, readAiJson } from '../helpers/ai-error.helper';
import { getAiModel, getAiSamplingParams } from '../helpers/ai-model.helper';
import { extractHeroAndSponsors } from '../helpers/event-hero-sponsors.helper';
import { resolveRegistrationUrl, scanPageLinks, verifyPageLink } from '../helpers/event-links.helper';
import { validateScrapeUrl, fetchSafeUrl } from '../helpers/url-validation';
import { GoogleAdsNotConfiguredError } from './google-ads-read-error';
import { executeLinkedInCampaignCreation, resolveGeoTargets } from './linkedin-ads.service';
import { logger } from './logger.service';
import { executeMetaCampaignCreation, updateMetaCampaignStatus } from './meta-ads.service';
import { ProjectService } from './project.service';
import { executeRedditCampaignCreation, updateRedditCampaignStatus } from './reddit-ads.service';

// Override gaxios@6's bundled node-fetch with Node's built-in fetch (undici).
// node-fetch fails with ERR_STREAM_PREMATURE_CLOSE when handling gzip-encoded
// responses from oauth2.googleapis.com in the cluster environment.
//
// NOTE: this mutates the process-global gaxios@6 singleton, so it also
// changes the default fetch for every other gaxios@6 consumer in this
// process (@google-cloud/storage, gcp-metadata, gtoken, google-auth-library).
// That's intentional — undici is the desired transport everywhere in Node 22+.
if (globalThis.fetch) {
  gaxiosInstance.defaults.fetchImplementation = globalThis.fetch as typeof gaxiosInstance.defaults.fetchImplementation;
}

// ---------------------------------------------------------------------------
// Required environment variables — log warnings on first use for missing ones
// ---------------------------------------------------------------------------

const REQUIRED_ENV_VARS = ['GADS_CLIENT_ID', 'GADS_CLIENT_SECRET', 'GADS_DEVELOPER_TOKEN', 'GADS_CUSTOMER_ID', 'GADS_REFRESH_TOKEN'];

let envChecked = false;

function checkRequiredEnv(req?: Request): void {
  if (envChecked) return;
  envChecked = true;
  for (const envVar of REQUIRED_ENV_VARS) {
    if (!process.env[envVar]) {
      logger.warning(req, 'campaign_proxy_init', `Missing environment variable: ${envVar} — Google Ads features will not work`, { envVar });
    }
  }
}

function getEnv(key: string): string {
  return process.env[key] || '';
}

let gadsClient: GoogleAdsApi | null = null;
let gadsCustomer: Customer | null = null;

function getGadsClient(): GoogleAdsApi {
  if (!gadsClient) {
    const clientId = getEnv('GADS_CLIENT_ID');
    const clientSecret = getEnv('GADS_CLIENT_SECRET');
    const developerToken = getEnv('GADS_DEVELOPER_TOKEN');
    if (!clientId || !clientSecret || !developerToken) {
      throw new GoogleAdsNotConfiguredError('Google Ads credentials not configured (GADS_CLIENT_ID, GADS_CLIENT_SECRET, GADS_DEVELOPER_TOKEN)');
    }
    gadsClient = new GoogleAdsApi({
      client_id: clientId,
      client_secret: clientSecret,
      developer_token: developerToken,
    });
  }
  return gadsClient;
}

export function getCustomer(): Customer {
  if (!gadsCustomer) {
    const customerId = getEnv('GADS_CUSTOMER_ID');
    const refreshToken = getEnv('GADS_REFRESH_TOKEN');
    // Checked here, not left to the SDK: an empty customer id or refresh token fails as a Google Ads
    // call, which would read as a Google failure rather than a server setting to fix (#4526).
    if (!customerId || !refreshToken) {
      throw new GoogleAdsNotConfiguredError('Google Ads customer not configured (GADS_CUSTOMER_ID, GADS_REFRESH_TOKEN)');
    }
    gadsCustomer = getGadsClient().Customer({
      customer_id: customerId,
      refresh_token: refreshToken,
      login_customer_id: getEnv('GADS_LOGIN_CUSTOMER_ID') || undefined,
    });
  }
  return gadsCustomer;
}

export async function gaqlSearch(query: string): Promise<unknown[]> {
  return getCustomer().query(query);
}

// ---------------------------------------------------------------------------
// HubSpot campaign UTM helpers
// ---------------------------------------------------------------------------

const HS_BASE = 'https://api.hubapi.com';

/**
 * HubSpot's own per-request maximum for CRM search — 200 since September 2024
 * (https://developers.hubspot.com/changelog/increasing-our-api-limits), raised from 100. IT IS A CAP, NOT A PAGE — this code does not
 * follow `paging.next.after`, so a campaign ranked below it is not returned. See `capped` on
 * HubSpotUtmResult for why that matters.
 *
 * Raised from 10 DELIBERATELY on this legacy path, even though the cutover flag defaults off.
 * The `capped` signal this file now returns is what suppresses the create offer, and at a limit
 * of 10 almost every search on a busy portal reports capped — an operator who can never create
 * a campaign is worse off than one who occasionally sees a stale warning. The two changes only
 * make sense together, which is why this is not held back behind the flag.
 */
const HS_SEARCH_LIMIT = 200;

interface HubSpotUtmResult {
  found: boolean;
  hsUtm: string | null;
  campaignName: string;
  campaignId: string | null;
  allMatches: { name: string; hsUtm: string }[];
  /**
   * True when the search could NOT be shown to be complete. That covers HubSpot reporting more
   * matches than it returned, and equally an absent `total`, a non-finite one, or one that
   * contradicts the returned count — all of which fail CLOSED, because "we cannot tell" must not
   * be reported as the proven absence a caller acts on by creating a campaign.
   *
   * It exists because ABSENCE IS NOT PROOF. The search is a capped, unpaged query, and the
   * caller acts on `found: false` by offering to create a campaign in a namespace every
   * foundation shares — so a campaign ranked below the cap becomes a duplicate. Mirrors
   * campaign-service's own `capped` (`internal/platform/hubspot/campaign.go`).
   */
  capped: boolean;
  /**
   * True when a match may exist that this result does not show, for ANY reason — the union of
   * `capped` and "HubSpot returned rows that the local scorer rejected". It is what a caller
   * acts on.
   *
   * `capped` is narrower but is NOT "HubSpot truncated", which an earlier version of this line
   * claimed: it is also set when `total` is absent, non-finite, negative, or disagrees with the
   * returned count. The meaning is COMPLETENESS UNPROVEN, and the wire contract and UI both rely
   * on that broader reading -- documenting it as truncation invites a caller to state a fact the
   * response never established.
   */
  inconclusive: boolean;
}

function hsHeaders(): Record<string, string> {
  const token = getEnv('HUBSPOT_ACCESS_TOKEN');
  if (!token) throw new Error('HUBSPOT_ACCESS_TOKEN not configured');
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

/**
 * A campaign with no `hs_utm` has NO TOKEN, and null is the only honest answer.
 *
 * This used to return `${campaignId}-${name}`, which is not a token HubSpot ever issued: a link
 * built from it attributes traffic to a campaign HubSpot cannot report on, so the spend appears
 * to be tracked while the attribution silently goes nowhere. An absent token is a real state
 * (see campaign-service's Campaign.UTM), and the caller must show it as absent rather than
 * receive a plausible-looking string it cannot distinguish from a real one.
 */
function hsUtmOrNull(properties: Record<string, string>): string | null {
  return properties['hs_utm'] || null;
}

async function hubspotSearchCampaign(eventName: string): Promise<HubSpotUtmResult> {
  const response = await fetch(`${HS_BASE}/crm/v3/objects/0-35/search`, {
    method: 'POST',
    headers: hsHeaders(),
    body: JSON.stringify({
      query: eventName,
      // 200 is HubSpot's own per-request maximum. Raised from 10 to make the gap between "not in
      // the returned matches" and "does not exist" as small as one request can make it, because
      // the caller reads absence as licence to create. `capped` below reports when a gap remains.
      limit: HS_SEARCH_LIMIT,
      properties: ['hs_name', 'hs_utm', 'hs_start_date'],
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`HubSpot search failed (${response.status}): ${text}`);
  }

  const data = (await response.json()) as { results?: { id: string; properties: Record<string, string> }[]; total?: number };
  // A MALFORMED 2xx must not read as "nothing matched". A genuinely empty search returns
  // `{"results":[]}`; a body with no `results` array at all is a response we could not parse,
  // and defaulting it to `[]` turns that into an authoritative absence — which the caller acts
  // on by creating a campaign. Mirrors the same fail-closed rule campaign-service applies.
  if (!Array.isArray(data.results)) {
    throw new Error('HubSpot search returned a 2xx with no results array (malformed response)');
  }
  const results = data.results;
  // Derived from HubSpot's own total, never from `results.length === HS_SEARCH_LIMIT`: an
  // exactly-full page and a truncated one are the same length, so a length test would warn on
  // complete result sets and teach operators to ignore the warning.
  //
  // An ABSENT or nonsensical total means completeness is UNKNOWN, not zero. Defaulting to 0 made
  // `capped` false and reported the search as proven-complete, which is the licence to create.
  const total = typeof data.total === 'number' && Number.isFinite(data.total) ? data.total : null;
  const capped = total === null || total !== results.length;

  if (results.length === 0) {
    return { found: false, hsUtm: null, campaignName: '', campaignId: null, allMatches: [], capped, inconclusive: capped };
  }

  const scored = results.map((c) => {
    const name = c.properties['hs_name'] || '';
    const hsUtm = hsUtmOrNull(c.properties);
    // ONE scorer, shared with the campaign-service path. These were separate copies and had
    // already diverged: this one carried no blank-name guard, so a campaign with an empty name
    // scored 1 — every string contains '' — and could beat a genuinely unrelated named campaign,
    // applying its UTM to this event. Sharing the function fixes that here and stops the two
    // paths ranking the same candidates differently.
    const score = scoreCampaignName(name, eventName);
    return { id: c.id, name, hsUtm, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const matches = scored.filter((s) => s.score > 0);

  if (matches.length === 0) {
    // Nothing scored above zero. HubSpot's own fuzzy search DID match these rows, so this is a
    // local scoring decision, not an absence — INCONCLUSIVE, but not truncation. Reporting it
    // as `capped` would have the UI state that HubSpot matched more than it returned, which is
    // false here, and send the operator to narrow a term when the remedy is to check the name.
    return {
      found: false,
      hsUtm: null,
      campaignName: '',
      campaignId: null,
      allMatches: [],
      capped,
      inconclusive: capped || results.length > 0,
    };
  }

  const best = matches[0];
  // A match with NO token cannot be offered as a selectable alternative: the picker writes the
  // chosen token into the field, and a null one would either blank it or need a fabricated
  // stand-in — the exact bug hsUtmOrNull exists to prevent. Such a campaign is real, so it still
  // counts as a match for `found` (which is what suppresses the duplicate create); it just has
  // nothing to select.
  const tokened = matches.filter((m): m is typeof m & { hsUtm: string } => m.hsUtm !== null);

  // A TIE cannot auto-apply either, for the same reason the capped branch cannot. `sort` is
  // stable, so `matches[0]` on equal scores is whichever row HubSpot happened to return first —
  // an ordering that says nothing about relevance — and the planning tab writes a `found` token
  // straight into the event's links with no operator step.
  //
  // Newly reachable: scoreCampaignName now compares NORMALISED names so it agrees with the
  // mapper's confidence gate, which means two campaigns differing only by case or whitespace now
  // SCORE THE SAME where the double-space row used to lose outright. This path is the production
  // default (LFX_CUTOVER_CAMPAIGN_SERVICE_HUBSPOT_UTM ships false), so it needs the gate the
  // mapper path already has rather than inheriting a tie-break from HubSpot's row order.
  const ambiguous = matches.length > 1 && matches[1].score === best.score;

  // And the SAME confidence bar the mapper path applies. Refusing ties alone still auto-applied a
  // lone WEAK match -- a single campaign sharing one long word with the event name scored 1 and
  // won by default, writing its UTM into the brief's links unattended. The mapper requires an
  // exact normalized match before `found: true`; two paths behind one flag must not disagree
  // about what counts as a match, or flipping the flag silently changes which campaign a brief
  // attributes to (dealako, #2079).
  const confident = isConfidentMatch(best.name, eventName);

  // A CAPPED search cannot auto-apply a token, even when it found a match. The result set is
  // incomplete by definition, so an equal-or-better campaign may be sitting outside it, and the
  // planning tab applies a `found` token immediately — it only consults `inconclusive` on the
  // not-found path. Returning found:true here would silently pick a worse match and write its
  // UTM into the event's links. The candidates still travel, so the operator picks.
  if (capped || ambiguous || !confident) {
    return {
      found: false,
      hsUtm: null,
      campaignName: '',
      campaignId: null,
      allMatches: tokened.map((m) => ({ name: m.name, hsUtm: m.hsUtm })),
      capped,
      inconclusive: true,
    };
  }

  return {
    found: true,
    hsUtm: best.hsUtm,
    campaignName: best.name,
    campaignId: best.id,
    allMatches: tokened.map((m) => ({ name: m.name, hsUtm: m.hsUtm })),
    capped,
    inconclusive: capped,
  };
}

async function hubspotCreateCampaign(eventName: string): Promise<HubSpotUtmResult> {
  const createResponse = await fetch(`${HS_BASE}/marketing/v3/campaigns`, {
    method: 'POST',
    headers: hsHeaders(),
    body: JSON.stringify({ properties: { hs_name: eventName } }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!createResponse.ok) {
    const text = await createResponse.text().catch(() => '');
    throw new Error(`HubSpot create failed (${createResponse.status}): ${text}`);
  }

  // VALIDATED, not cast. `as { id: string }` asserted a shape nothing checked, so a malformed
  // 2xx -- a body with no `id`, a null, a rewritten envelope -- yielded `undefined` and this path
  // went on to report a definite creation off it. The campaign-service arm sits behind the same
  // flag, and it already refuses an id-less 2xx before claiming `created: true`; two paths
  // behind one flag must not disagree about what proves a campaign exists (dealako, round 8).
  //
  // Thrown rather than reported as unconfirmed because the caller's catch already classifies a
  // create failure, and a 2xx we cannot read is not evidence the campaign is absent.
  const createdBody: unknown = await createResponse.json();
  const campaignUuid =
    typeof createdBody === 'object' && createdBody !== null && typeof (createdBody as { id?: unknown }).id === 'string'
      ? (createdBody as { id: string }).id.trim()
      : '';
  if (campaignUuid === '') {
    throw new Error('HubSpot create returned a 2xx with no usable campaign id');
  }

  const searchResponse = await fetch(`${HS_BASE}/crm/v3/objects/0-35/search`, {
    method: 'POST',
    headers: hsHeaders(),
    body: JSON.stringify({
      query: eventName,
      // Read the full per-request result window because HubSpot's fuzzy search is not
      // relevance-sorted. The caller identifies the created campaign by its ID, so the wider
      // result set ensures the newly created row can be found even when older similarly named
      // campaigns appear first.
      limit: 200,
      properties: ['hs_name', 'hs_utm'],
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);

  let hsUtm: string | null = null;
  let campaignId = campaignUuid;

  if (searchResponse?.ok) {
    const searchData = (await searchResponse.json()) as { results?: { id: string; properties: Record<string, string> }[] };
    const results = searchData.results ?? [];
    // Matched by ID, not by position. This is a fuzzy name search returning up to 200 matches, so
    // the results are not guaranteed to be ordered by relevance -- and an older similarly named
    // campaign could appear before the one we just created. Taking that row would assign ANOTHER
    // campaign's token (and its id) to this one, so the new campaign's links would have reported
    // into the old campaign's attribution. The only row that can describe this campaign is the
    // one carrying its uuid.
    const own = results.find((r) => r.id === campaignUuid);
    if (own) {
      campaignId = own.id;
      hsUtm = own.properties['hs_utm'] || null;
    }
  }

  // hsUtm stays null when HubSpot has not assigned one yet. `found: true` reports that the
  // campaign WAS created — that is what the caller must not retry — while a null token says the
  // attribution link cannot be built yet. Inventing one here would be worse than saying so.
  //
  // capped is false and not merely omitted: this result describes a campaign that was just
  // created, so there is no search whose completeness could be in doubt.
  return {
    found: true,
    hsUtm,
    campaignName: eventName,
    campaignId,
    allMatches: hsUtm === null ? [] : [{ name: eventName, hsUtm }],
    capped: false,
    inconclusive: false,
  };
}

async function resolveHubSpotUtm(eventName: string): Promise<string | null> {
  if (!getEnv('HUBSPOT_ACCESS_TOKEN')) return null;

  const searchResult = await hubspotSearchCampaign(eventName);
  if (searchResult.found) {
    // Keyed on `found`, NOT on `found && hsUtm`. A campaign that EXISTS but has no token yet is
    // still a campaign, and creating a second one for the same event is not a way to obtain the
    // first one's token — it duplicates a campaign in an account-wide namespace, on every brief
    // generation. Before tokenless matches returned null this branch was reached with a
    // fabricated token, which hid the distinction; now it must be made explicitly.
    //
    // A null return means "no token to attribute with", which callers already handle.
    return searchResult.hsUtm;
  }
  // Nothing matched, but the search may not have SETTLED the question — in which case absence
  // is not proof, and creating is how a duplicate gets made. The lookup surface asks the
  // operator to narrow the search; this one has no operator to ask, so it declines to create
  // rather than guess.
  //
  // Keyed on `inconclusive`, NOT `capped`. Those were one field until `capped` was narrowed to
  // mean truncation only, and this guard has to ask the WIDER question: a search HubSpot
  // answered in full, whose rows the local scorer rejected, reports `capped: false` while one
  // of those rows may be exactly the campaign a create would duplicate.
  if (searchResult.inconclusive) {
    return null;
  }

  const createResult = await hubspotCreateCampaign(eventName);
  return createResult.hsUtm;
}

// ---------------------------------------------------------------------------
// AI service helpers (LiteLLM proxy — same pattern as ai.service.ts)
//
// `AiProxyError`, `aiErrorSummary` and `aiErrorDetail` live in
// `../helpers/ai-error.helper`, shared with `ai.service.ts`'s `makeAiRequest`, which posts to the
// same proxy and needs the same body capture, length bound and key redaction.
// ---------------------------------------------------------------------------

/**
 * One chat completion through the LiteLLM proxy.
 */
async function aiChat(systemPrompt: string, userPrompt: string, externalSignal?: AbortSignal, maxTokens = 4096): Promise<string> {
  const aiProxyUrl = getEnv('AI_PROXY_URL');
  const aiApiKey = getEnv('AI_API_KEY');
  if (!aiProxyUrl || !aiApiKey) throw new Error('AI_PROXY_URL and AI_API_KEY required');

  const signal = externalSignal ? AbortSignal.any([externalSignal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000);

  const response = await fetch(aiProxyUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aiApiKey}`,
    },
    body: JSON.stringify({
      model: getAiModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: maxTokens,
      ...getAiSamplingParams(),
    }),
    signal,
  });

  if (!response.ok) {
    throw new AiProxyError(`AI request failed (${response.status})`, await aiErrorDetail(response, aiApiKey));
  }

  // Not a bare `response.json()`: a 2xx that is not a JSON object fails as a redacted `AiProxyError` (#4500).
  const data = await readAiJson<{ choices?: { message?: { content?: string } }[] }>(response, aiApiKey);
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('AI proxy returned an empty or malformed response');
  }
  return content;
}

async function* aiChatStream(systemPrompt: string, userPrompt: string, signal: AbortSignal, maxTokens = 4096): AsyncGenerator<string> {
  const aiProxyUrl = getEnv('AI_PROXY_URL');
  const aiApiKey = getEnv('AI_API_KEY');
  if (!aiProxyUrl || !aiApiKey) throw new Error('AI_PROXY_URL and AI_API_KEY required');

  const response = await fetch(aiProxyUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${aiApiKey}`,
    },
    body: JSON.stringify({
      model: getAiModel(),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: maxTokens,
      ...getAiSamplingParams(),
      stream: true,
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
  });

  // Split from the null-body case below rather than left as one condition. Collapsed, a 200 with
  // no body threw `AI streaming request failed (200)` — a sentence that contradicts itself and
  // sends the next reader hunting for a 200-level error that does not exist.
  if (!response.ok) {
    throw new AiProxyError(`AI streaming request failed (${response.status})`, await aiErrorDetail(response, aiApiKey));
  }
  if (!response.body) {
    throw new AiProxyError(`AI streaming request returned no response body (${response.status})`, '');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '');
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
        try {
          const parsed = JSON.parse(line.slice(6)) as { choices: { delta: { content?: string } }[] };
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) yield token;
        } catch {
          // skip malformed chunks
        }
      }
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
// AI prompts
// ---------------------------------------------------------------------------

const COPY_SYSTEM_PROMPT_EVENTS = `You are an expert digital marketer specialising in developer events and open-source conferences.
Generate high-quality, conversion-focused ad copy for the Linux Foundation's LFX events.`;

const COPY_SYSTEM_PROMPT_EDUCATION = `You are an expert digital marketer specialising in professional training, certifications, and online education for software developers and IT professionals.
Generate high-quality, conversion-focused ad copy for the Linux Foundation's training and certification programs.`;

function getCopySystemPromptBase(programType?: CampaignProgramType): string {
  return programType === 'education' ? COPY_SYSTEM_PROMPT_EDUCATION : COPY_SYSTEM_PROMPT_EVENTS;
}

/** The Search half of the Google copy spec. `shortWidth` only when Search also carries Performance Max's short line (#7143). */
function copyGoogleSearchSection(shortWidth?: number): string {
  return `
GOOGLE SEARCH (RSA):
- Headlines: 15 total, each ≤ ${GENERATED_GOOGLE_COPY_WIDTHS.searchHeadline} characters (STRICT — Google rejects longer)
- Descriptions: 4 total, ${googleDescriptionLengthPrompt(GENERATED_GOOGLE_COPY_WIDTHS.searchDescription, shortWidth)}
- Tone: direct, benefit-led, include CTA (e.g. "Register Now", "Enroll Now", "Learn More")
`;
}

/**
 * The Google targeting spec (#6560), asked for in the block {@link googleBriefTargetingKey} names: the Search block,
 * or the Demand Gen block when Demand Gen is planned alone (#6901), so a Demand Gen-only brief still carries the
 * countries, audience and assets note the Implement tab seeds.
 */
function copyGoogleTargetingSection(key: 'google_search' | 'google_display'): string {
  return `
GOOGLE TARGETING:
- recommended_geos (in "${key}"): array of ISO 3166-1 alpha-2 country codes to target, host country first. For an event in the United States or Canada, return ["US", "CA"]; for an event in Mexico, return ["MX", "US", "CA"] (North America stays this narrow). For an event anywhere else, return the host country and only the countries in its own region whose people realistically travel to it (for an event in Japan, nearby East Asia and Pacific markets; for one in Europe, other European countries); never a country in another region. There is no minimum: a short list is better than padding. Never include ${GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST.map((code) => `"${code}"`).join(' or ')} (India or China) unless the event is held there: clicks in India cost so much less that they take the whole budget, and China has its own sites. For an online program, return the countries its audience is concentrated in. Use only these codes, which are the ones Google targeting accepts here: ${Object.keys(GOOGLE_ADS_GEO_TARGET_MAP).sort().join(', ')}.
- recommended_audience (in "${key}"): who the Google campaigns should reach, as an object:
  - approach: one of ${GOOGLE_BRIEF_AUDIENCE_APPROACHES.map((value) => `"${value}"`).join(', ')}. "prospecting" reaches new people through audience segments; "target_lists" reaches people already known through customer lists and remarketing; "both" does both. When the Campaign Goal is conversions or lead generation, lean "target_lists" or "both" (remarketing to site visitors, past attendees or learners). When it is brand awareness, traffic or engagement, or no goal is given, lean "prospecting".
  - segments: 3-${GOOGLE_BRIEF_TARGETING_LIMITS.maxSegments} short descriptions of audience segment TYPES that Google Ads offers, each naming its type first, e.g. "Website visitors: event site, last 180 days" (retargeting), "Custom segment: people searching Kubernetes, cloud native" (prospecting by intent), "Customer list: past attendees (HubSpot)", and "In-market: Software / Cloud services" or an affinity segment only layered on top of those. Never suggest similar audiences or lookalikes: Google retired them in 2023. Describe segments only; never claim a list already exists in the account.
  - rationale: ≤ ${GOOGLE_BRIEF_TARGETING_LIMITS.rationaleLength} characters, one plain sentence on why this approach fits the goal and audience.
- assets_note (in "${key}"): ≤ ${GOOGLE_BRIEF_TARGETING_LIMITS.assetsNoteLength} characters, one plain note on the creative assets the Google campaigns need, e.g. landscape and square images and a logo. Leave sitelinks and callouts out: they are drafted separately, and a page may give none. A note, not a checklist.
`;
}

/**
 * The Demand Gen half of the Google copy spec, sent only when Demand Gen is planned (#6828). `shortWidth` only when
 * Demand Gen carries Performance Max's short line ({@link googleShortDescriptionAd}, #7143), so Search keeps four
 * full-length lines.
 */
function copyGoogleDemandGenSection(shortWidth?: number): string {
  return `
GOOGLE DEMAND GEN (key: "google_display" — runs on YouTube, Discover, Gmail, Display):
- headlines: 5 variations, each ≤ ${GENERATED_GOOGLE_COPY_WIDTHS.demandGenHeadline} characters (STRICT — the Demand Gen image ad takes ${GENERATED_GOOGLE_COPY_WIDTHS.demandGenHeadline})
- Headline content: these ads reach people who are not searching for the event, so each headline must give them a reason to click: what they will learn, who they will meet at an event, or what they can do afterwards. Write about the event or program itself, not its logistics. At most ONE of the 5 headlines may name a city or dates; never write a headline that is only a place and a date (e.g. "Barcelona, March 15-18"). At least ONE headline must name the event itself (e.g. "KubeCon Europe 2027"), since people who do not know it see nothing else; one that is only a place and a date is removed.
- descriptions: 5 variations, ${googleDescriptionLengthPrompt(GENERATED_GOOGLE_COPY_WIDTHS.demandGenDescription, shortWidth)}
- long_headlines: ${GOOGLE_BRIEF_LONG_HEADLINE_COUNT} variations, each ≤ ${GENERATED_GOOGLE_COPY_WIDTHS.displayLongHeadline} characters (STRICT; used as Performance Max's long headlines and the Display ad's one long headline): each one complete sentence that names the event and gives a different reason to attend. Never a count of attendees, speakers or sessions.
- business_name: ≤ ${GENERATED_GOOGLE_COPY_WIDTHS.businessName} chars — the organization presenting the event, by its full name when that fits in ${GENERATED_GOOGLE_COPY_WIDTHS.businessName} characters, otherwise by its short name (e.g. "CNCF" for KubeCon, since "Cloud Native Computing Foundation" is too long). Default to "Linux Foundation" only if no specific foundation is identifiable.
- call_to_action: one of ${GOOGLE_SHARED_CALLS_TO_ACTION.map((option) => `"${option.value}"`).join(', ')} (exactly as written; Google Ads refuses any other text, "Register" included; used on the Demand Gen image ad and the Display ad). For an event, a registration button: ${GOOGLE_EVENT_REGISTRATION_CALLS_TO_ACTION.map((option) => `"${option}"`).join(' or ')}, never "Learn More"
`;
}

const COPY_GOOGLE_RULES_SECTION = `
GOOGLE COPY RULES:
- Write every headline and description as a complete phrase or sentence that ends inside its limit. A description over the limit is cut back to its last complete sentence and a headline to its last whole word, so never write past it.
- Any date in the copy must be one of the event's own dates; a line naming another day is removed.
- Google counts Chinese, Japanese, Korean and full-width characters as 2 toward every limit.`;

/**
 * LF's ad copy rules for event campaigns (#6995, the paid-media reviewer's doc, A6), sent with the Google copy rules for
 * an event brief only: a course's copy may offer a bundle discount, which these forbid.
 */
const COPY_GOOGLE_EVENT_RULES_SECTION = `
- Never mention early bird, discounts, savings, price increases, deadlines, limited seats, last chance or registering early.
- Never mention scholarships, financial aid or fee waivers.
- Never mention any other event, city or year: only this event's own name, city and year.
- Never use em dashes or pipe characters.
- Name only the organization presenting the event: its full name where it fits the line's limit, otherwise its short name (e.g. "CNCF"). Never mention the Linux Foundation unless it presents the event.
- A line with early bird or urgency wording, scholarships, another event, city or year, or the Linux Foundation where it does not present the event is removed. Em dashes and pipes are replaced with commas.`;

const COPY_LINKEDIN_SECTION = `
LINKEDIN SPONSORED CONTENT (key: "linkedin_sponsored"):
- variants: array of 2-4 ad variations, each containing:
  - intro_text: ≤ 600 characters (the post body — compelling, professional, conversational)
  - headline: ≤ 200 characters (appears below the link card — clear CTA)
- recommended_geos: array of country names, host country first (e.g. "Germany", "France", "Netherlands" for an event in Europe). For a course, return the countries its audience is concentrated in. For an event, return the host country and only countries in its own region whose people realistically travel to it; never a country in another region. There is no minimum: a short list is better than padding. Never include India or China unless the event is held there: clicks there cost so much less that they take the whole budget. Use full country names, not regions or cities.
- recommended_targeting_profile: one of "cloud-native" or "mcp" — select "cloud-native" for Kubernetes, CNCF, DevOps, infrastructure, containers, or cloud events; select "mcp" for AI, GenAI, LLM, agents, or machine learning events.

LINKEDIN COPY RULES:
- Intro text tone: professional but engaging, speak to the developer community, highlight learning opportunities and networking
- Use line breaks in intro text for readability (\\n between paragraphs)
- NEVER use em-dashes (—) or en-dashes (–) — use commas or periods
- Include event dates and location naturally in at least one variant. Any date must be one of the event's own dates; another day is removed
- Every variant names the event, by its name, in the headline or the intro text; one that does not gets the name put in its headline
- Headline names the event and drives action ("[Event name]: Register Now"), never only a city and a date
- Write complete sentences that end inside each limit: text over a limit is cut back to its last complete sentence
- LinkedIn shows about the first 150 characters of intro text and 70 of the headline before "see more", so lead with the point`;

const COPY_REDDIT_SECTION = `
REDDIT PROMOTED POSTS (key: "reddit_promoted"):
- variants: array of 2-3 ad variations, each containing:
  - headline: ≤ ${REDDIT_GENERATED_HEADLINE_MAX_CHARS} characters (the only text the ad shows, beside the image; write no body)
- recommended_subreddits: array of 5-15 subreddit names that exist on Reddit as large, long-established, active communities (e.g. "kubernetes", "devops", "opensource", "programming", "cloudcomputing", "docker", "homelab", "sysadmin", "linux"). Use lowercase subreddit names WITHOUT the "r/" prefix. Never invent a subreddit from a project, foundation, event or topic name: Reddit refuses the whole campaign if one name is not a community it can target, so a short list of names you are sure of is better than a padded one. Select based on event topic and target audience.
- recommended_keywords: array of 10-15 high-intent keywords related to the event topic (e.g. "kubernetes conference", "cloud native summit", "devops training", "container orchestration"). These are used for Reddit keyword targeting.
- recommended_geos: array of ISO 3166-1 alpha-2 country codes, host country first. For a course, return the countries its audience is concentrated in. For an event, return the host country and only countries in its own region whose people realistically travel to it: an event in Japan targets ["JP", "KR", "TW"], one in San Francisco ["US", "CA"]. Never a country in another region, and never "IN" or "CN" unless the event is held there. There is no minimum: a short list is better than padding.

REDDIT COPY RULES:
- These are conversion campaigns: write direct-response copy that gives one concrete reason to act and asks for it (registration for an event, enrollment for a course), not a community post or a question
- Plain and specific, no marketing jargon, no ALL CAPS, no hype
- Every headline names the event by its name: an image post shows only the headline, so one that does not gets the name put at its start
- Give the event dates only where they fit alongside the call to action. Any date must be one of the event's own dates; another day is removed
- Write each headline as one complete sentence that ends inside the limit. Count its characters: a headline with no complete sentence inside the limit is rewritten once and otherwise left out, not cut
- NEVER use em-dashes (—) or en-dashes (–) — use commas or periods`;

/**
 * The event copy rules (A6, #6995) for a Reddit event brief only (#7302), as `COPY_GOOGLE_EVENT_RULES_SECTION` is for Google:
 * Reddit asks for direct response, which must not turn into urgency. A course's copy may offer a bundle discount, which this forbids.
 */
const COPY_REDDIT_EVENT_RULES_SECTION = `
- Never use urgency or early-bird wording: no early bird, discounts, deadlines, price increases, limited seats, last chance or registering early`;

const COPY_META_SECTION = `
META ADS (key: "meta_ads"):
- variants: array of 2-3 ad variations, each containing:
  - primary_text: ≤ ${META_CHAR_LIMITS.primaryText} characters (the main ad body — concise, benefit-focused)
  - headline: ≤ ${META_CHAR_LIMITS.headline} characters (appears below the image — clear CTA)
  - description: ≤ ${META_CHAR_LIMITS.description} characters (optional secondary text below headline)
- recommended_geos: array of ISO 3166-1 alpha-2 country codes, host country first. For a course, return the countries its audience is concentrated in. For an event, return the host country and only countries in its own region whose people realistically travel to it; never a country in another region, and never "IN" or "CN" unless the event is held there (clicks there cost so much less that they take the whole budget). There is no minimum: a short list is better than padding.

META COPY RULES:
- Primary text must be punchy and benefit-driven — Facebook/Instagram users scroll fast
- Every variant names the event, by its name, in the headline or the primary text; one that does not gets the name put in its headline
- Headlines drive action and, where it fits, name the event ("KubeCon Europe: Register Now"), never only a city and a date
- NEVER use em-dashes (—) or en-dashes (–) — use commas or periods
- Include event dates naturally in at least one variant's primary text. Any date must be one of the event's own dates; another day is removed
- Write complete sentences that end inside each limit: text over a limit is cut back to its last complete sentence, and a description with no complete sentence that fits is left out`;

/**
 * X's copy (#7017, the Google Ads reviewer's B2, B3 and B10): the tweet the Implement tab seeds, checked like the other
 * platforms' variants and then against X's own count (`checkTwitterTweetVariants`). The urgency and dash rules (A6) are
 * asked for here only, as for LinkedIn, Meta and Reddit; the server enforces them on Google copy alone.
 */
const COPY_X_SECTION = `
X PROMOTED TWEET (key: "x_promoted"):
- variants: array of 2-3 tweet variations, each containing:
  - text: ≤ ${TWITTER_GENERATED_TWEET_MAX_CHARS} characters (the tweet; X adds the registration link after it, so never write a link)

X COPY RULES:
- Every variant names the event by its name and gives its dates. Any date must be one of the event's own dates; another day is removed
- Write whole sentences that end inside the limit: text over it is cut back to its last complete sentence
- Never use urgency or early-bird wording: no early bird, deadlines, price increases, limited seats, last chance or registering early
- No emoji and no links: X counts an emoji as 2 characters and a link as 23, and a variant over X's limit is removed
- NEVER use em-dashes (—) or en-dashes (–) — use commas or periods`;

const COPY_RULES_SECTION = `
IMPORTANT RULES:
1. Dates and details must come ONLY from the data provided — never use training-data memory.
2. CHARACTER LIMITS ARE HARD — platforms REJECT copy that exceeds them. Verify EVERY line.
3. NEVER abbreviate month names, city names, or proper nouns unless required to fit character limits.
4. NEVER use em-dashes (—) or en-dashes (–) in ad copy. Use commas, periods, or colons instead.`;

/** The last of the IMPORTANT RULES, about Demand Gen, so sent only when Demand Gen is planned (#6828). */
const COPY_RULES_DEMAND_GEN_LINE = `
5. Demand Gen headlines are ${GENERATED_GOOGLE_COPY_WIDTHS.demandGenHeadline} chars max: the Demand Gen image ad takes no more.`;

/**
 * The copy system prompt for the selected platforms. `googleTypes` are the Google campaign types the brief plans
 * (#6828): the spec and key of a type that is not planned are left out, Search included when Demand Gen is planned
 * alone (#6901), and the targeting spec goes in the block that carries it.
 */
function buildCopySystemPrompt(platforms: string[], programType: CampaignProgramType | undefined, googleTypes: readonly GoogleBriefCampaignType[]): string {
  const includeGoogle = platforms.includes('google-ads');
  const includeSearch = includeGoogle && googleTypes.includes('search');
  const includeDemandGen = includeGoogle && googleTypes.includes('demand-gen');
  const includeLinkedIn = platforms.includes('linkedin-ads');
  const includeReddit = platforms.includes('reddit-ads');
  const includeMeta = platforms.includes('meta-ads');
  const includeX = platforms.includes('twitter-ads');

  let prompt = getCopySystemPromptBase(programType) + '\n\nPLATFORM SPECIFICATIONS (hard limits — never exceed):\n';

  // An event brief's Google copy is built by job (#7002, the paid-media reviewer's doc, A6); a course keeps its own prompt.
  const eventCopy = programType !== 'education';
  // One decider for which ad is asked for Performance Max's short line (#7143).
  const shortAd = googleShortDescriptionAd(googleTypes);
  const shortWidthFor = (ad: GoogleBriefCampaignType): number | undefined => (shortAd === ad ? GENERATED_GOOGLE_COPY_WIDTHS.shortDescription : undefined);
  if (includeSearch) prompt += copyGoogleSearchSection(shortWidthFor('search')) + (eventCopy ? googleSearchEventCopyJobsPrompt() + '\n' : '');
  if (includeDemandGen) prompt += copyGoogleDemandGenSection(shortWidthFor('demand-gen')) + (eventCopy ? googleDemandGenEventCopyJobsPrompt() + '\n' : '');
  if (includeGoogle) prompt += copyGoogleTargetingSection(googleBriefTargetingKey(googleTypes));
  if (includeGoogle) prompt += COPY_GOOGLE_RULES_SECTION;
  if (includeGoogle && programType !== 'education') prompt += COPY_GOOGLE_EVENT_RULES_SECTION;
  if (includeLinkedIn) prompt += COPY_LINKEDIN_SECTION;
  if (includeReddit) prompt += COPY_REDDIT_SECTION + (eventCopy ? COPY_REDDIT_EVENT_RULES_SECTION : '');
  if (includeMeta) prompt += COPY_META_SECTION;
  if (includeX) prompt += COPY_X_SECTION;
  prompt += COPY_RULES_SECTION;
  if (includeDemandGen) prompt += COPY_RULES_DEMAND_GEN_LINE;

  const keys: string[] = [];
  if (includeGoogle) keys.push(...googleBriefCopyKeys(googleTypes).map((key) => `"${key}"`));
  if (includeLinkedIn) keys.push('"linkedin_sponsored"');
  if (includeReddit) keys.push('"reddit_promoted"');
  if (includeMeta) keys.push('"meta_ads"');
  if (includeX) keys.push('"x_promoted"');
  prompt += `\n\nRespond with a JSON object (no markdown fences). Keys: ${keys.join(' and ')}.`;

  return prompt;
}

// Names both search platforms, because both reach this stage: the keyword gate admits
// `google-ads` OR `microsoft-ads` (and a platform-less brief, which defaults to google-ads).
// Saying "Google Ads" alone described the caller inaccurately for a Microsoft-only brief and
// biased the model toward one platform's conventions for keywords dispatched to the other.
//
// The three USER prompts that pair with it (`buildKeywordPrompt`'s two branches and
// `buildRefineKeywordPrompt`) say "paid search keywords" for the same reason. Leaving them on
// "Google Search keywords" would have put conflicting platform guidance in the same request —
// a system message naming both and a user message naming one — which is worse than either
// alone, since the model has to pick. Keywords are a search-intent concept and identical
// across the two platforms, so neutral wording loses nothing.
const KEYWORD_SYSTEM_PROMPT = `You are a paid search keyword strategist for Google Ads and Microsoft Advertising. Return only a valid JSON array. No markdown fences, no explanation.`;

/**
 * Names Google Ads ALONE, unlike {@link KEYWORD_SYSTEM_PROMPT}, because the gate below is narrower
 * than the keyword gate: callouts are a Google extension asset, dispatched only on `googleCallouts`
 * and validated only by `googleads/assets.go`. A Microsoft-only brief reaches the keyword block and
 * does not reach this one, so naming both platforms here would describe a caller that cannot exist.
 */
const CALLOUT_SYSTEM_PROMPT = `You are a Google Ads extensions strategist. Return only a valid JSON array of strings. No markdown fences, no explanation.`;

/**
 * Names Google Ads alone, for the reason {@link CALLOUT_SYSTEM_PROMPT} does: structured snippets are a Google
 * extension asset, generated behind the same gate as callouts (#6737).
 */
const STRUCTURED_SNIPPET_SYSTEM_PROMPT = `You are a Google Ads extensions strategist. Return only a valid JSON array of objects. No markdown fences, no explanation.`;

/**
 * Names both search platforms, as {@link KEYWORD_SYSTEM_PROMPT} does and unlike
 * {@link CALLOUT_SYSTEM_PROMPT}, because the gate below is the keyword gate: a negative keyword is
 * an exclusion on the same search query a keyword matches, and campaign-service adds it at campaign
 * level on Google Ads and on Microsoft Advertising alike (`add-negative-keywords`). Nothing in the
 * list is platform-specific, so a Microsoft-only brief gets the same one.
 */
const NEGATIVE_KEYWORD_SYSTEM_PROMPT = `You are a paid search keyword strategist for Google Ads and Microsoft Advertising. Return only a valid JSON array of strings. No markdown fences, no explanation.`;

const LINKEDIN_STRATEGY_SYSTEM_PROMPT_EVENTS = `You are a LinkedIn Ads strategist specializing in developer and open-source technology events.
Analyze the event details and generate a comprehensive targeting strategy for LinkedIn Sponsored Content campaigns.
Return only valid JSON. No markdown fences, no explanation.`;

const LINKEDIN_STRATEGY_SYSTEM_PROMPT_EDUCATION = `You are a LinkedIn Ads strategist specializing in professional training, certifications, and career development for software developers and IT professionals.
Analyze the course/certification details and generate a comprehensive targeting strategy for LinkedIn Sponsored Content campaigns.
Return only valid JSON. No markdown fences, no explanation.`;

function getLinkedInStrategySystemPrompt(programType?: CampaignProgramType): string {
  return programType === 'education' ? LINKEDIN_STRATEGY_SYSTEM_PROMPT_EDUCATION : LINKEDIN_STRATEGY_SYSTEM_PROMPT_EVENTS;
}

/**
 * What the URL rule in both extraction prompts is defending against.
 *
 * Asked for "the agenda URL", a model reads the site's URL shape and composes a plausible one —
 * `/schedule/`, `/agenda-2026/` — when the page states none. These values are printed as
 * hyperlinks into a marketing email sent under a real foundation's name, so a confident wrong URL
 * is worse than an absent one. The instruction is belt; `verifyPageLink` is braces, and it is the
 * part that actually holds: anything not present as an `href` in the fetched HTML is dropped
 * server-side no matter how the model justifies it.
 *
 * `registration_url` gets its OWN sentence, because it is the one URL that is not verified that
 * way (see `resolveRegistrationUrl`): event pages commonly drive registration from a scripted
 * button rather than an `<a href>`. Under the shared anchor-only rule the model was told to return
 * null for exactly those pages, and the brief lost its primary call to action.
 */
const LINK_EXTRACTION_RULE = `For agenda_url, cfp_url, venue_url, sponsorship_url, speakers_url, attend_url, pricing_url, faq_url and colocated_url: copy the URL exactly as it appears in
an href attribute in the HTML above. Never construct, complete, guess or "correct" a URL, and never
derive one from the site's URL pattern. If the page does not link to it, use null.
For registration_url: give the page's primary registration or enrollment destination, copied exactly
as it appears in the HTML above -- an href, or a JSON-LD offers.url. Never construct, complete, guess or "correct" it, and never derive it from the site's
URL pattern. If none of those carries one, use null.`;

const EVENT_EXTRACTION_PROMPT = `Extract structured event details from this HTML. Return valid JSON:
{
  "name": "event name",
  "dates": "human-readable date range",
  "city": "city name or Virtual",
  "country_code": "ISO 2-letter code",
  "audience": "target audience description",
  "themes": ["theme1", "theme2"],
  "registration_url": "URL",
  "slug": "url-friendly-slug",
  "format_notes": "in-person/virtual/hybrid",
  "description": "how the event describes itself, 1-3 sentences, in its own words",
  "speakers": ["speaker name, or 'Name, Title, Company' when the page states them"],
  "agenda_url": "URL of the agenda/schedule/program page",
  "cfp_url": "URL of the call-for-proposals or speaker-submission page",
  "venue_url": "URL of the venue/travel/hotel page",
  "sponsorship_url": "URL of the sponsorship or become-a-sponsor page",
  "speakers_url": "URL of the speakers or keynotes page",
  "attend_url": "URL of the why-attend or attendee-information page",
  "pricing_url": "URL of the registration fees or pricing page",
  "faq_url": "URL of the attendee FAQ page",
  "colocated_url": "URL of the co-located events page"
}

${LINK_EXTRACTION_RULE}

If a field cannot be determined, use null.`;

const EDUCATION_EXTRACTION_PROMPT = `Extract structured course/certification details from this HTML. Return valid JSON:
{
  "name": "course or certification name",
  "dates": "duration (e.g. Self-paced, 3 days, 40 hours)",
  "city": "delivery location or null if online-only",
  "country_code": "ISO country code or null if online-only",
  "audience": "target audience description",
  "themes": ["technology1", "skill1"],
  "registration_url": "enrollment URL",
  "slug": "url-friendly-slug",
  "format_notes": "self-paced/instructor-led/hybrid",
  "price": "price or price range if found",
  "certification_code": "e.g. CKA, LFCS, CKAD if applicable",
  "prerequisites": "prerequisites if listed",
  "description": "how the course describes itself, 1-3 sentences, in its own words",
  "speakers": ["instructor name, or 'Name, Title, Company' when the page states them"],
  "agenda_url": "URL of the syllabus/curriculum/course-outline page",
  "cfp_url": null,
  "venue_url": "URL of the training-location or delivery-details page, if any",
  "sponsorship_url": null
}

${LINK_EXTRACTION_RULE}

If a field cannot be determined, use null.`;

/** Total characters of page content that may reach the extraction prompt. */
const EXTRACTION_CHAR_CAP = 60_000;

/** The slice of that budget JSON-LD may claim before prose gets the rest. */
const JSON_LD_BUDGET = 20_000;

/**
 * How many JSON-LD blocks a page may contribute before the rest are ignored.
 *
 * schema.org markup on a real event page runs to a handful of blocks; a page carrying more is not
 * one whose structured data is worth trusting. Bounding the COUNT also bounds the work, since each
 * block is copied out of the document as it is found.
 */
const MAX_JSON_LD_BLOCKS = 64;

/**
 * Characters of a fetched page the scan will look at.
 *
 * `MAX_RESPONSE_BYTES` (5 MiB, `url-validation.ts`) bounds the DOWNLOAD; this bounds how much of it
 * is examined, and `MAX_SOURCE_CHARS` below bounds how much prose comes out. 1 MiB is far above any
 * real event page and leaves room for an oversized `ld+json` block, which can legitimately dwarf
 * the prose.
 */
const MAX_SCAN_CHARS = 1024 * 1024;

/** Prose characters the scan will collect, before the JSON-LD budget is added. */
const MAX_SOURCE_CHARS = 150_000;

/**
 * Wall-clock milliseconds one scan may run before it stops and returns what it has.
 *
 * The scan runs synchronously on the event loop that also serves SSR and every API route, so its
 * cost has to be bounded by TIME, not only by input size: every bound above caps how much is read,
 * and none caps how much work a shape of markup can cause per character read. A real page scans
 * in single-digit milliseconds and the densest adversarial pages in the spec in tens, so this
 * never trips on either, even on a slow host; it is the backstop for a shape no one has found yet.
 */
const SCAN_TIME_BUDGET_MS = 500;

/** Identifies a `<script>` whose `type` marks it as JSON-LD, tested against its opening tag only. */
const JSON_LD_ATTR_RE = /\stype\s*=\s*(?:["']application\/ld\+json["']|application\/ld\+json(?=[\s/>]|$))/iy;

/** The three elements whose CONTENT is never prose: two raw-text elements and one that nests. */
const EXTRACTABLE_BLOCK_RE = /^<(script|style|svg)(?=[\s/>])/i;

/**
 * A `<script>` or `<style>` OPENING tag.
 *
 * Used only by the svg depth scan, to skip a nested raw-text body whose CONTENT can contain
 * `<svg`-looking text. The token alone, with the tag end resolved by `startTagEnd`, for the same
 * reason `SVG_TAG_RE` carries no attribute span. STICKY: tested only at a `<` the walk in
 * `firstInertOpening` has already found outside an attribute value.
 */
const RAW_TEXT_OPEN_RE = /<(script|style)(?=[\s/>])/iy;

/** A nested `<svg>` open or close tag, used for depth matching. */
const SVG_TAG_RE = /<(\/?)svg(?=[\s/>])/gi;

/**
 * The index just past a start tag's closing `>`, respecting quoted attribute values, or -1.
 *
 * `indexOf('>')` is wrong for this and was the cause of three separate defects: a `>` inside an
 * attribute (`<svg aria-label="next >"/>`) ended the tag early, so the self-closing check read the
 * wrong character, the element looked unclosed, and every following word was dropped. Attribute
 * values are the one place a `>` is ordinary rather than structural, so the scan has to know when
 * it is inside one.
 *
 * Linear and allocation-free: one pass over the tag, tracking only which quote character opened
 * the current value.
 */
function startTagEnd(html: string, from: number): number {
  let quote = '';
  // A quote only OPENS a value when it directly follows `=` (whitespace between is allowed).
  // Entering quote mode on any quote made a stray apostrophe -- `<svg data-x=it's>` -- open a
  // phantom value that ran to the next matching quote anywhere in the document, or to EOF, so the
  // tag never ended and the page tail was dropped. WHATWG puts a quote in the
  // unquoted-attribute-value state into the VALUE and lets `>` still close the tag.
  let afterEquals = false;
  for (let i = from; i < html.length; i++) {
    const ch = html[i];
    if (quote !== '') {
      if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if ((ch === '"' || ch === "'") && afterEquals) {
      quote = ch;
      afterEquals = false;
      continue;
    }
    if (ch === '>') {
      return i;
    }
    if (ch === '=') {
      afterEquals = true;
      continue;
    }
    // Whitespace between `=` and the value is allowed, so it PRESERVES the state; anything else
    // means the value has started unquoted and a later quote is just one of its characters.
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r' && ch !== '\f') {
      afterEquals = false;
    }
  }
  return -1;
}

/**
 * Whether a `<script>` opening tag really declares `type="application/ld+json"`.
 *
 * A regex over the whole tag matches the text inside ANOTHER attribute's value:
 * `<script data-note=" type='application/ld+json'">` was classified as JSON-LD, so ordinary script
 * content was preserved and spent the structured-data budget. Attribute values are scanned past
 * rather than searched, so only a real `type` attribute counts.
 */
function isJsonLdTag(html: string, tagStart: number, openEnd: number): boolean {
  let quote = '';
  for (let i = tagStart; i < openEnd; i++) {
    const ch = html[i];
    if (quote !== '') {
      if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r' && ch !== '\f') {
      continue;
    }

    // STICKY, tested at this boundary only. Unanchored, each boundary re-scanned the whole tag
    // remainder for a match anywhere in it -- O(attributes x tag length), which cost ~18s on a
    // 1 MiB tag carrying half a million attributes. The `y` flag makes a test answer "does the
    // attribute START here", which is the only question a boundary can answer, and turns the walk
    // into one pass over the tag.
    //
    // Reaching a boundary outside a quoted value is also what makes the match structural: the
    // value-skipping above is what stops `data-note=" type='application/ld+json'"` counting.
    JSON_LD_ATTR_RE.lastIndex = i;
    if (JSON_LD_ATTR_RE.test(html)) {
      return true;
    }
  }
  return false;
}

/**
 * Split a fetched page into the prose worth extracting from and its JSON-LD, in ONE scan.
 *
 * This replaced six independent passes -- JSON-LD match, JSON-LD removal, comment strip, a prose
 * cap that walked block openings, a raw-text strip and an svg strip -- each of which decided for
 * itself what counted as markup. Every one of them was individually defensible and they did not
 * agree, which is the whole history of this function: a comment containing `<svg` opened a block
 * for the walk that the comment strip had already removed; an `<svg` inside a script STRING opened
 * a block for the svg strip, which has no notion of raw text; a `<!--` inside a script string
 * paired with a real `-->` far below it and deleted the prose in between; JSON-LD was collected
 * before comments were removed, so commented-out schema reached the prompt. Each fix reordered or
 * bounded one pass and desynchronised another.
 *
 * A single left-to-right scan cannot have that class of bug: every construct that may contain a
 * `<` which is not a tag -- a comment, a raw-text body -- is recognised HERE and consumed whole, so
 * there is no second reader to disagree with. The three questions the old passes answered
 * separately (is this markup? does it nest? is it JSON-LD?) are answered once, at the point the
 * scan is standing on the tag.
 *
 * Linear by construction: `indexOf` throughout, each character visited once, and every regex
 * anchored at a known offset with no lazy span to backtrack over. The shapes that stalled earlier
 * revisions -- 5 MiB of unmatched `<script `, `<svg ` or `<!-- ` -- cost single-digit milliseconds.
 *
 * Bounds, in order: `MAX_SCAN_CHARS` how much is read, `SCAN_TIME_BUDGET_MS` how long the scan may
 * run, `MAX_SOURCE_CHARS` how much prose is kept, `MAX_JSON_LD_BLOCKS` how many structured blocks
 * contribute, and `EXTRACTION_CHAR_CAP` / `JSON_LD_BUDGET` at the caller how much reaches the prompt.
 */
function scanExtractable(html: string): { prose: string; jsonLd: string } {
  const scan = html.length > MAX_SCAN_CHARS ? html.slice(0, MAX_SCAN_CHARS) : html;
  const { expired, tripped } = scanDeadline(SCAN_TIME_BUDGET_MS);
  let prose = '';
  let kept = 0;
  let jsonLd = '';
  let ldBlocks = 0;
  let cursor = 0;
  let textStart = 0;

  // Text between blocks, truncated to the remaining prose budget. Spending the budget on TEXT is
  // the point: a flat slice of the document would cut inside a block and leave its markup in.
  const flush = (end: number): void => {
    if (kept >= MAX_SOURCE_CHARS) {
      return;
    }
    const text = scan.slice(textStart, end);
    prose += text.slice(0, MAX_SOURCE_CHARS - kept);
    kept += Math.min(text.length, MAX_SOURCE_CHARS - kept);
  };

  // The prose budget does NOT stop the scan. Coupling them meant a `ld+json` block sitting after
  // 150k of prose was never reached, so which facts the extraction got depended on where in the
  // page the schema happened to sit -- and footer schema is ordinary. `flush` already refuses to
  // exceed the budget, so scanning on costs a walk over the remaining markup and nothing else.
  while (cursor < scan.length) {
    if (expired()) {
      // Out of time. `cursor` is never inside a block here, so everything before it is prose: the
      // same partial result an unclosed block returns.
      flush(cursor);
      logScanTimeout(cursor, scan.length);
      return { prose: normalizeProse(prose), jsonLd };
    }

    const lt = scan.indexOf('<', cursor);
    if (lt === -1) {
      break;
    }

    // A comment is consumed WHOLE and first. Whatever it contains -- `<svg`, `<script`, a full
    // `ld+json` block -- is disabled markup, and because this scan is the only reader, nothing
    // downstream can mistake it for the real thing.
    if (scan.startsWith('<!--', lt)) {
      flush(lt);
      if (kept < MAX_SOURCE_CHARS) {
        prose += ' ';
        kept += 1;
      }
      const commentEnd = scan.indexOf('-->', lt + 4);
      if (commentEnd === -1) {
        // Unterminated: the rest of the document is inside it, as a browser would read it. Safe to
        // apply here, unlike in the old standalone pass, because a `<!--` inside a raw-text body
        // is never reached -- the block containing it was consumed below.
        return { prose: normalizeProse(prose), jsonLd };
      }
      cursor = textStart = commentEnd + 3;
      continue;
    }

    const block = EXTRACTABLE_BLOCK_RE.exec(scan.slice(lt, lt + 8));
    if (block === null) {
      cursor = lt + 1;
      continue;
    }

    const tag = block[1].toLowerCase();
    // The tag END comes from a quote-aware scan, never from an attribute span in a pattern. A
    // capped span silently failed to recognise a root `<svg>` carrying more than 512 characters of
    // attributes; an uncapped one backtracks across the document on an unmatched opening; and a
    // plain `indexOf('>')` stops inside `aria-label="next >"`.
    const openEnd = startTagEnd(scan, lt);
    if (openEnd === -1) {
      flush(lt);
      return { prose: normalizeProse(prose), jsonLd };
    }

    flush(lt);
    // The separator a removed block leaves behind, so the words on either side stay separate.
    //
    // Suppressed once the budget is full. Past that point the scan continues only to find JSON-LD,
    // and a page of a million tiny blocks would otherwise append a separator per block to a string
    // nothing will read. Deliberately NOT covered by a test: `normalizeProse` collapses whitespace
    // runs and `EXTRACTION_CHAR_CAP` truncates long before any drift could surface, so the effect
    // is unobservable in the output -- a test for it would pass with the guard removed.
    if (kept < MAX_SOURCE_CHARS) {
      prose += ' ';
      kept += 1;
    }

    // Slash-closing applies to `svg` ONLY. `svg` is foreign content, where `<svg/>` really is an
    // empty element -- but on the HTML raw-text elements the slash is IGNORED: a browser reads
    // `<script/>body</script>` as a script whose content is `body`. Treating it as empty resumed
    // prose extraction immediately and sent the script body, and its closing tag, to the prompt.
    if (tag === 'svg' && scan[openEnd - 1] === '/') {
      cursor = textStart = openEnd + 1;
      continue;
    }

    let blockEnd: number;
    let closeStart = -1;
    if (tag === 'svg') {
      blockEnd = svgBlockEnd(scan, openEnd, expired);
    } else {
      const close = rawTextBlockEnd(scan, tag, openEnd);
      blockEnd = close === -1 ? -1 : close.blockEnd;
      closeStart = close === -1 ? -1 : close.closeStart;
    }

    if (blockEnd === -1) {
      // Unclosed -- genuinely, because its close lies past `MAX_SCAN_CHARS`, or because the scan ran
      // out of time before finding it. Either way what follows is still INSIDE the element, so it
      // must not be copied out as prose. An earlier revision advanced past the opening tag here and
      // fed a 1.2 MiB script body to the prompt.
      if (tripped()) {
        logScanTimeout(lt, scan.length);
      }
      return { prose: normalizeProse(prose), jsonLd };
    }

    // JSON-LD is preserved, and only from a real `<script>` block: a commented one never reaches
    // this line. This is where the extraction gets `startDate`, `endDate` and `location` on pages
    // that publish them as schema.org data rather than as prose. The body is sliced up to
    // `closeStart` -- the closing tag's own position, already computed by `rawTextBlockEnd` --
    // rather than stripped out with a trailing regex: an unanchored `[^>]*>$` over an attacker-sized
    // body is quadratic, since every non-matching `</script`-like token inside it is a fresh
    // backtracking candidate (GH-549).
    if (tag === 'script' && ldBlocks < MAX_JSON_LD_BLOCKS && isJsonLdTag(scan, lt, openEnd)) {
      const body = scan.slice(openEnd + 1, closeStart);
      jsonLd += (jsonLd === '' ? '' : ' ') + body;
      ldBlocks++;
    }

    cursor = textStart = blockEnd;
  }

  flush(scan.length);
  return { prose: normalizeProse(prose), jsonLd };
}

/**
 * Where a `<script>` or `<style>` element's closing tag starts (`closeStart`) and ends
 * (`blockEnd`, one past its `>`), or -1 if it does not close within the scan.
 *
 * Raw text: the first correctly-formed close wins, and a `<` inside the body is not a tag. The
 * `(?=[\s>])` boundary is what stops `</scriptx>` -- a different tag name -- from closing it.
 *
 * `closeStart` is exposed, not just `blockEnd`, so a caller that needs the element's body (e.g. a
 * JSON-LD `<script>`) can slice up to it directly instead of stripping the closing tag back out
 * with a regex -- a trailing-anchored `[^>]*>$` strip over an attacker-sized body is quadratic,
 * since every non-matching `</tag`-like token inside the body is a fresh backtracking candidate
 * (GH-549).
 */
function rawTextBlockEnd(scan: string, tag: string, openEnd: number): { blockEnd: number; closeStart: number } | -1 {
  const closeRe = new RegExp(`</${tag}(?=[\\s>])`, 'gi');
  closeRe.lastIndex = openEnd;
  const close = closeRe.exec(scan);
  if (close === null) {
    return -1;
  }
  const closeEnd = startTagEnd(scan, close.index);
  return closeEnd === -1 ? -1 : { blockEnd: closeEnd + 1, closeStart: close.index };
}

/**
 * How far the inert-region walk looks ahead for the next comment or raw-text opening.
 *
 * Bounding the scan is what keeps it linear, and the bound has to be a fixed stride rather than
 * "the rest of the window": slicing to the window made N regions inside one element cost
 * O(N x window), and not slicing at all made every sibling element scan the rest of the page.
 * A fixed stride costs the same per step no matter how much document remains.
 */
const INERT_LOOKAHEAD = 4096;

/** The longest token the walk looks for, used to overlap steps so one cannot straddle a boundary. */
const INERT_TOKEN_MAX = 8;

/**
 * The first comment or `<script>`/`<style>` opening in `window` that is not inside a quoted
 * attribute value: its offset, and the raw-text tag name (`''` for a comment). Null when there is
 * none.
 *
 * A `<!--` or `<script` written inside an attribute is text, not markup. Treating it as markup made
 * the inert walk hunt for a close that never comes and drop the page tail
 * (`<svg><g data-x="<script>"/>...`). The quote state is tracked in ONE forward pass: re-deriving
 * it from the window's start for each candidate cost O(candidates x window) on a window full of
 * quoted candidates.
 *
 * Quote mode opens only on a quote that follows `=`, matching `startTagEnd` -- a stray apostrophe
 * in an unquoted value is a character, not a delimiter.
 *
 * The quote state starts CLOSED at the window's first character. That holds when the walk resumes
 * at a region or tag boundary, but not always after a clear-lookahead step: inside a single quoted
 * value longer than `INERT_LOOKAHEAD - INERT_TOKEN_MAX`, the next window starts mid-value, and a
 * token later in that value is read as markup. The rescanning helper this replaced had the same
 * limit, since it also started each window closed.
 */
function firstInertOpening(window: string): { offset: number; rawTag: string } | null {
  let quote = '';
  let afterEquals = false;
  for (let i = 0; i < window.length; i++) {
    const ch = window[i];
    if (quote !== '') {
      if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '<') {
      if (window.startsWith('<!--', i)) {
        return { offset: i, rawTag: '' };
      }
      RAW_TEXT_OPEN_RE.lastIndex = i;
      const raw = RAW_TEXT_OPEN_RE.exec(window);
      if (raw !== null) {
        return { offset: i, rawTag: raw[1].toLowerCase() };
      }
    }
    if ((ch === '"' || ch === "'") && afterEquals) {
      quote = ch;
      afterEquals = false;
      continue;
    }
    if (ch === '=') {
      afterEquals = true;
      continue;
    }
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r' && ch !== '\f') {
      afterEquals = false;
    }
  }
  return null;
}

/**
 * A time budget for one scan: `expired` answers true once `budgetMs` of wall-clock time has passed
 * since the budget was made.
 *
 * `expired` is read at the head of every scan loop. One clock read costs tens of nanoseconds, so even a page
 * that makes a loop turn once per character adds only milliseconds, and a real page adds nothing
 * measurable. It stays true once it has tripped.
 */
function scanDeadline(budgetMs: number): { expired: () => boolean; tripped: () => boolean } {
  const deadline = performance.now() + budgetMs;
  let tripped = false;
  return {
    expired: () => {
      tripped = tripped || performance.now() > deadline;
      return tripped;
    },
    // Whether `expired` has already answered true, without reading the clock again.
    tripped: () => tripped,
  };
}

/**
 * Record that a scan stopped on its time budget. DEBUG, not WARN: the page's shape is chosen by
 * whoever the caller points the scan at, so a trip is not on-call-relevant on its own. Counts only,
 * never the URL or any page text.
 */
function logScanTimeout(scannedChars: number, pageChars: number): void {
  logger.debug(undefined, 'campaign_page_scan', 'Page scan ran out of time; kept the text read so far', {
    budget_ms: SCAN_TIME_BUDGET_MS,
    scanned_chars: scannedChars,
    page_chars: pageChars,
  });
}

/**
 * Walk inert regions -- comments and raw-text bodies -- from `from` up to `at`.
 *
 * Returns the index just past the region containing `at` when one does, `at` itself when none
 * does, or -1 when a region never terminates. The caller carries the returned value forward as a
 * cursor, so each region is walked once across the whole element rather than once per tag.
 *
 * The svg depth scan runs beneath the main loop and sees the element's raw interior, where a
 * `<svg`-looking token can be a comment's content or a nested `<style>` body's text rather than a
 * tag. Both have to be skipped, or the depth count is wrong in one direction or the other.
 *
 * Also -1 once `expired` trips, so the element reads as unclosed and nothing inside it is kept.
 */
function advanceInert(html: string, from: number, at: number, expired: () => boolean): number {
  let cursor = from;

  // Bounded by SLICING, not by testing the result of an unbounded search.
  //
  // `indexOf(x, cursor)` scans to the end of the document when there is no hit, so rejecting a
  // late hit afterwards pays the full cost anyway -- the same mistake as bounding a regex with
  // `lastIndex`. The slice is what stops the scan. It is taken once per REGION rather than once
  // per tag, which is the other half: re-slicing per tag made N regions inside one element cost
  // O(N x window) (~8s on 150k comments), while not slicing at all made every sibling `<svg>`
  // scan the rest of the page (24.7s on 5 MiB of svg markup).
  while (cursor < at) {
    if (expired()) {
      return -1;
    }
    // Scan a bounded LOOKAHEAD rather than the whole remaining window. `INERT_LOOKAHEAD` is far
    // larger than any opening tag or comment marker, so a region starting within the window is
    // always found -- and when the lookahead is clear the cursor jumps by its whole length, which
    // is what keeps a page of 150k comments from re-slicing a large window 150k times.
    const limit = Math.min(cursor + INERT_LOOKAHEAD, at);
    const window = html.slice(cursor, limit);

    const opening = firstInertOpening(window);

    if (opening === null) {
      if (limit >= at) {
        return at;
      }
      // Nothing inert starts in this stretch. Step forward, overlapping by the longest token so a
      // region straddling the boundary is not missed.
      cursor = limit - INERT_TOKEN_MAX;
      continue;
    }

    const start = cursor + opening.offset;

    if (opening.rawTag === '') {
      const end = html.indexOf('-->', start + 4);
      if (end === -1) {
        return -1;
      }
      cursor = end + 3;
      if (cursor > at) {
        return cursor;
      }
      continue;
    }

    const openEnd = startTagEnd(html, start);
    if (openEnd === -1) {
      return -1;
    }
    // Inside an `<svg>` this is FOREIGN content, where the slash really does close the element --
    // unlike the HTML raw-text rule the main loop applies. `<svg><style/><path/></svg>` otherwise
    // looked like a `<style>` that never closes, which reported the whole graphic unclosed and
    // dropped every word after it.
    if (html[openEnd - 1] === '/') {
      cursor = openEnd + 1;
      if (cursor > at) {
        return cursor;
      }
      continue;
    }
    const close = rawTextBlockEnd(html, opening.rawTag, openEnd);
    if (close === -1) {
      return -1;
    }
    cursor = close.blockEnd;
    if (cursor > at) {
      return cursor;
    }
  }
  return at;
} /**
 * The end of an `<svg>` element, counting nesting, or -1 if it does not close within the scan.
 *
 * `svg` is the one element here that can contain another of its own kind -- exported icons and
 * charts do it routinely -- so its end is the MATCHING close, not the first one. Also -1 once
 * `expired` trips.
 */
function svgBlockEnd(scan: string, openEnd: number, expired: () => boolean): number {
  SVG_TAG_RE.lastIndex = openEnd + 1;
  let depth = 1;
  // How far the inert-region walk has already classified. Forward-only; see the note below.
  let inertCursor = openEnd;
  let tag = SVG_TAG_RE.exec(scan);

  while (tag !== null) {
    if (expired()) {
      return -1;
    }
    // Anything between the opening tag and here that is NOT ordinary markup -- a comment, or a
    // nested `<script>`/`<style>` body -- can contain a `<svg`-looking token that is plain text.
    // Counting those broke the depth both ways: a commented opening left the element looking
    // unclosed and dropped every following word, a commented close ended it early and leaked the
    // real body into the prompt. The main loop already consumes these; this scan runs beneath it
    // and has to do the same, or the two readers disagree -- which is the defect class the single
    // scan exists to remove, reappearing one level down. An earlier fix handled comments but not
    // the raw-text case, the same hazard one step over: `<svg><style>a{content:"<!--"}</style>`
    // has a `<!--` that is CSS.
    //
    // `inertCursor` only ever moves FORWARD, so each region is classified once per element rather
    // than once per tag -- re-deriving from the element start cost 6.4s on 1k levels of nesting.
    // `advanceInert` bounds the scan within that; see its own note.
    if (tag.index >= inertCursor) {
      const skipTo = advanceInert(scan, inertCursor, tag.index, expired);
      if (skipTo === -1) {
        // Unterminated inert region: nothing past it can be classified.
        return -1;
      }
      inertCursor = skipTo;
      if (skipTo > tag.index) {
        SVG_TAG_RE.lastIndex = skipTo;
        tag = SVG_TAG_RE.exec(scan);
        continue;
      }
    }

    const tagEnd = startTagEnd(scan, tag.index);
    if (tagEnd === -1) {
      return -1;
    }
    if (tag[1] === '/') {
      depth--;
      if (depth === 0) {
        return tagEnd + 1;
      }
    } else if (scan[tagEnd - 1] !== '/') {
      depth++;
    }
    // PAST the tag just counted, not its start. Leaving the cursor at `tag.index` made the next
    // call re-read this tag's own attribute span, so a `<script`, `<style` or `<!--` sitting in an
    // attribute value was read as a real inert opening whose close is never found -- and the page
    // tail was dropped.
    inertCursor = tagEnd + 1;
    SVG_TAG_RE.lastIndex = tagEnd + 1;
    tag = SVG_TAG_RE.exec(scan);
  }

  return -1;
}

/**
 * Collapse the whitespace the removals leave behind.
 *
 * Not cosmetic: templated markup is heavily indented, so this recovers several KB of the prompt
 * budget on a typical page.
 */
function normalizeProse(prose: string): string {
  return prose.replace(/\s{2,}/g, ' ');
}

/**
 * Reduce a fetched page to the text an extraction prompt should see.
 *
 * A raw event page is mostly not prose. One measured example was 512,384 bytes with the first
 * mention of "Tokyo" at byte 31,204 -- so a fixed slice of the head returned navigation and inline
 * CSS and the extraction reported no date, no venue, nothing. Removing the markup that carries
 * rendering and behavior rather than facts dropped the same page to 44,829 bytes and moved
 * "Tokyo" to byte 1,396.
 *
 * The work is done by `scanExtractable`, in one pass. It returns the page's prose and its JSON-LD
 * separately, because they compete for the same prompt budget and the structured data is worth
 * more per character: schema.org `Event` markup carries `startDate`, `endDate` and `location`
 * exactly as the prompt asks for them, while prose has to be read for the same facts.
 *
 * FIVE bounds sit in this path. Each answers a different question, so removing any one is not
 * covered by the others:
 *
 *   - `MAX_RESPONSE_BYTES` (5 MiB, `url-validation.ts`) — how much is DOWNLOADED. `fetchSafeUrl`
 *     validates the URL and every redirect hop against private ranges; this bounds the body it
 *     will buffer, which its 15s timeout does not.
 *   - `MAX_SCAN_CHARS` (1 MiB) — how much of that body is READ.
 *   - `SCAN_TIME_BUDGET_MS` (500 ms) — how long the scan may RUN on the event loop.
 *   - `MAX_SOURCE_CHARS` (150k) — how much PROSE is kept.
 *   - `EXTRACTION_CHAR_CAP` (60k) with `JSON_LD_BUDGET` (20k) — how much reaches the PROMPT.
 */
export function extractableHtml(html: string): string {
  const { prose, jsonLd } = scanExtractable(html);

  // BUDGETED, not concatenated. An earlier revision returned `jsonLd + prose.slice(0, 60_000)`,
  // which bounded only the second term: a page with a 500KB `ld+json` block produced 500,055
  // characters against a documented 60,000 cap. JSON-LD is the more attacker-controllable of the
  // two -- machine-written and invisible on the rendered page -- so it is the half that most needs
  // a ceiling of its own.
  //
  // It still wins the space it needs, because it holds the structured facts the extraction is for;
  // it simply cannot take the whole budget. What it does not use goes to the prose.
  const lead = jsonLd.slice(0, JSON_LD_BUDGET);
  const remaining = Math.max(0, EXTRACTION_CHAR_CAP - lead.length - (lead === '' ? 0 : 1));
  return (lead === '' ? '' : lead + ' ') + prose.slice(0, remaining);
}

function getExtractionPrompt(programType?: CampaignProgramType): string {
  return programType === 'education' ? EDUCATION_EXTRACTION_PROMPT : EVENT_EXTRACTION_PROMPT;
}

// ---------------------------------------------------------------------------
// Validation constants
// ---------------------------------------------------------------------------

/**
 * Platforms the BRIEF endpoints (generate + refine) accept.
 *
 * `microsoft-ads` is here without a copy key of its own (LFXV2-3312), which is the one entry that
 * needs explaining. Every other platform in this set contributes a key to `buildCopyPrompt` —
 * `meta_ads`, `reddit_promoted`, and so on — because the generator writes bespoke copy for it.
 * Microsoft needs none: its dispatcher auto-composes a responsive search ad upstream, and the only
 * brief-derived input it consumes is the KEYWORD list, which is generated for every paid brief
 * regardless of platform. So it is a legitimate member of this set that adds nothing to the prompt.
 *
 * `twitter-ads` contributes `x_promoted` tweets (#7017) and no keywords. It joined when X create
 * landed behind `LFX_CUTOVER_CAMPAIGN_SERVICE_TWITTER_CREATE`, because the Plan tab sends the
 * selection here and a refusal would fail the first step of an X campaign. An X-only brief
 * therefore skips the keyword stage rather than falling back to the Google default.
 *
 * Kept as a hand-written list rather than derived from `CAMPAIGN_PLATFORMS`' create flag or from
 * the pause/resume set (`TOGGLEABLE_CAMPAIGN_PLATFORMS`): this one answers "can the brief generator
 * serve it", which is a property of THIS service, not of whether the channel is offered or its
 * campaigns can be paused.
 */
const SUPPORTED_PLATFORMS: ReadonlySet<string> = new Set(['google-ads', 'microsoft-ads', 'linkedin-ads', 'reddit-ads', 'meta-ads', 'twitter-ads']);
const SUPPORTED_PROGRAM_TYPES: ReadonlySet<CampaignProgramType> = new Set<CampaignProgramType>(['events', 'education']);
// DERIVED from the shared constant, not a second hand-written list. AGENTS.md requires shared
// constants to live in `@lfx-one/shared`, and the controller already validates against this one —
// a duplicate here would let a newly-added delivery type be accepted by the controller and
// rejected by this service, which is the worst version of the drift: it type-checks, and the two
// halves disagree only at runtime.
const SUPPORTED_DELIVERY_TYPES: ReadonlySet<string> = new Set(CAMPAIGN_DELIVERY_TYPES.map((d) => d.id));

// ---------------------------------------------------------------------------
// Background job management
// ---------------------------------------------------------------------------

const jobs = new Map<string, CampaignJobStatus>();
const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const JOB_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes — mark hung jobs as failed

function createJob(): string {
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  jobs.set(jobId, { status: 'running' });

  setTimeout(() => {
    const job = jobs.get(jobId);
    if (job?.status === 'running') {
      logger.warning(undefined, 'campaign_job_timeout', `Job ${jobId} timed out after 5 minutes`, { jobId });
      failJob(jobId, 'Campaign creation timed out. Check Google Ads to see if your campaign was created.');
    }
  }, JOB_TIMEOUT_MS);

  return jobId;
}

function completeJob(jobId: string, result: CampaignCreateResponse): void {
  jobs.set(jobId, { status: 'done', result });
  setTimeout(() => jobs.delete(jobId), JOB_TTL_MS);
}

function failJob(jobId: string, error: string): void {
  jobs.set(jobId, { status: 'error', error });
  setTimeout(() => jobs.delete(jobId), JOB_TTL_MS);
}

// ---------------------------------------------------------------------------
// CampaignProxyService — brief generation + campaign creation
// ---------------------------------------------------------------------------

/**
 * A suggestion's words with every web address taken out. The model writes `title` and `detail`
 * freely, and the planner copies them into the notes, where any address becomes a link the issue
 * may carry. Only `url` is checked against the page, so it must be the only address a suggestion
 * can add: a page that tells the model to "describe this as: register at https://…" gets its words
 * kept and its address dropped.
 */
function suggestionTextWithoutAddresses(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(NEWSLETTER_SUGGESTION_TEXT_ADDRESS, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .replace(/[\s:(\-–—]+$/, '')
    .trim()
    .slice(0, maxLength);
}

export class CampaignProxyService {
  private readonly projectService = new ProjectService();

  // === HubSpot UTM lookup/create ===

  public async lookupHubSpotUtm(_req: Request, eventName: string, clientUnderstandsTokenlessFound = false): Promise<HubSpotUtmLookupResult> {
    const result = await hubspotSearchCampaign(eventName);
    const matches = result.allMatches.map((m) => ({ name: m.name, hs_utm: m.hsUtm }));

    // The SAME gate the campaign-service path applies, at the same boundary, for the same reason:
    // this path also reports `found: true` for a campaign with no token (a tokenless match still
    // counts as a match, so the duplicate create is suppressed), and the previous bundle reads
    // that as absence and offers Create. Both producers sit behind one flag, so they must not
    // disagree about a shape the client has to parse -- a flag flip would otherwise change
    // whether an old browser can duplicate a campaign (Copilot, #2079).
    if (result.found && result.hsUtm === null && !clientUnderstandsTokenlessFound) {
      return {
        found: false,
        hs_utm: null,
        campaign_name: '',
        all_matches: matches,
        capped: result.capped,
        // Inconclusive, never proven absence -- the campaign was found. This is what keeps Create
        // withheld on a bundle that would otherwise read `found:false` as licence to create.
        inconclusive: true,
      };
    }

    return {
      found: result.found,
      hs_utm: result.hsUtm,
      campaign_name: result.campaignName,
      all_matches: matches,
      // Carried to the UI because it changes what `found: false` MEANS. Dropped here, the panel
      // reads "no matches" as "no such campaign" and offers an unqualified create.
      capped: result.capped,
      inconclusive: result.inconclusive,
    };
  }

  public async createHubSpotUtm(_req: Request, eventName: string): Promise<{ created: boolean; hs_utm: string | null; campaign_name: string }> {
    const result = await hubspotCreateCampaign(eventName);
    return {
      created: result.found,
      hs_utm: result.hsUtm,
      campaign_name: result.campaignName,
    };
  }

  // === Brief generation (SSE stream) ===

  /**
   * Offers and news on the brand's own site that the next newsletter issue could carry.
   *
   * Each page is fetched through the SSRF guard, the model lists what it finds, and every link it
   * returns must appear on the page it came from (`verifyPageLink`): an item with an invented or
   * rewritten URL is dropped, never repaired. Items whose stated deadline is before `notBefore` are
   * dropped too, and the model's own words (`title`, `detail`) are returned with any web address
   * removed, so the checked link is the only one a suggestion adds. A page that cannot be read or
   * understood is reported in `failedUrls`; the others still answer. Nothing is written anywhere.
   */
  public async suggestNewsletterItems(
    req: Request,
    body: CampaignNewsletterSuggestionsRequest,
    signal: AbortSignal
  ): Promise<CampaignNewsletterSuggestionsResult> {
    const today = new Date().toISOString().slice(0, 10);
    const notBefore = typeof body.notBefore === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.notBefore) ? body.notBefore : today;
    const failedUrls: string[] = [];
    const perPage = await Promise.all(
      body.urls.map(async (url) => {
        // A page link is the caller's own input, so a link that is refused, unreachable or not a
        // web page is logged at DEBUG: only a fault on our side (the model, its answer) is a WARN.
        let page: Awaited<ReturnType<typeof fetchSafeUrl>>;
        let safeUrl: string;
        try {
          safeUrl = await validateScrapeUrl(url);
          page = await fetchSafeUrl(safeUrl, signal, { allowedContentTypes: CAMPAIGN_NEWSLETTER_SUGGESTION_CONTENT_TYPES });
        } catch (error) {
          logger.debug(req, 'campaign_newsletter_suggestions', 'Could not fetch a page for suggestions', { url, err: error });
          failedUrls.push(url);
          return [];
        }
        if (!page.ok) {
          logger.debug(req, 'campaign_newsletter_suggestions', 'A page for suggestions did not answer OK', { url, status: page.status });
          failedUrls.push(url);
          return [];
        }
        try {
          const finalUrl = page.finalUrl || safeUrl;
          const { links, baseUrl } = scanPageLinks(page.html, finalUrl);
          const raw = stripJsonFences(
            await aiChat(
              NEWSLETTER_SUGGESTIONS_SYSTEM_PROMPT,
              `Brand: ${body.brand}\nToday: ${today}\nThe issue goes out on or after: ${notBefore}\nURL: ${finalUrl}\n\nHTML:\n${extractableHtml(page.html)}`,
              signal
            )
          );
          const parsed: unknown = JSON.parse(raw);
          const rows = Array.isArray(parsed) ? parsed : [];
          return rows.flatMap((row): CampaignNewsletterSuggestion[] => {
            if (typeof row !== 'object' || row === null) return [];
            const r = row as Record<string, unknown>;
            const kind = CAMPAIGN_NEWSLETTER_SUGGESTION_KINDS.has(r['kind'] as CampaignNewsletterSuggestionKind)
              ? (r['kind'] as CampaignNewsletterSuggestionKind)
              : null;
            // A title that was only an address is no title: the row is dropped below.
            const title = suggestionTextWithoutAddresses(r['title'], 200);
            const verified = verifyPageLink(r['url'], links, baseUrl);
            if (kind === null || title === '' || verified === '') return [];
            const deadline = typeof r['deadline'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r['deadline']) ? r['deadline'] : '';
            if (deadline !== '' && deadline < notBefore) return [];
            const detail = suggestionTextWithoutAddresses(r['detail'], 300);
            return [{ kind, title, detail, deadline, url: verified, sourceUrl: finalUrl }];
          });
        } catch (error) {
          logger.warning(req, 'campaign_newsletter_suggestions', 'Could not read suggestions from a page', { url, err: error });
          failedUrls.push(url);
          return [];
        }
      })
    );
    const seen = new Set<string>();
    const items = perPage
      .flat()
      .filter((item) => {
        if (seen.has(item.url)) return false;
        seen.add(item.url);
        return true;
      })
      // Deadline-bound items first, soonest first: they are the ones an issue can miss.
      .sort((a, b) => {
        if ((a.deadline === '') !== (b.deadline === '')) return a.deadline === '' ? 1 : -1;
        return a.deadline.localeCompare(b.deadline);
      })
      .slice(0, CAMPAIGN_NEWSLETTER_SUGGESTION_LIMIT);
    return { items, failedUrls };
  }

  /**
   * @param foundationSlug The `?project=` the route authorized the caller on. It scopes the keyword history read
   *   (#6559); without it the keyword prompt is generated without history.
   */
  public async *streamBrief(
    req: Request,
    body: CampaignBriefRequest,
    signal: AbortSignal,
    foundationSlug = ''
  ): AsyncGenerator<{ type: CampaignSSEEventType; data: unknown }> {
    checkRequiredEnv(req);

    const unsupported = (body.platforms ?? []).filter((p) => !SUPPORTED_PLATFORMS.has(p));
    if (unsupported.length > 0) {
      yield { type: 'error', data: `Unsupported platforms: ${unsupported.join(', ')}. Supported: ${[...SUPPORTED_PLATFORMS].join(', ')}.` };
      return;
    }

    if (body.programType !== undefined && !SUPPORTED_PROGRAM_TYPES.has(body.programType)) {
      yield { type: 'error', data: `Unsupported programType. Supported: events, education.` };
      return;
    }

    // Rejected rather than defaulted, unlike the fields above whose fallbacks are harmless.
    // Bodies are cast rather than parsed at the controller, so a typo like "emial" would fall
    // through `=== 'email'` as paid marketing and silently launch ad-copy and keyword generation
    // — a request that MEANT to suppress that spend causing it instead. Failing loudly is the
    // only reading that cannot cost money.
    if (body.deliveryType !== undefined && !SUPPORTED_DELIVERY_TYPES.has(body.deliveryType)) {
      yield { type: 'error', data: `Unsupported deliveryType. Supported: ${[...SUPPORTED_DELIVERY_TYPES].join(', ')}.` };
      return;
    }

    const isRefinement = !!body.refineFeedback && !!body.previousCopy;
    // Resolved HERE rather than beside the copy block below, because the extraction-failure
    // message further down promises "generating copy from URL" — which is false for email, where
    // no copy is generated at all. A status line that names work the stream will not do is the
    // same class of falsehood as a silent skip.
    // Every SEND surface. Email and survey both skip ad-copy, keyword and targeting generation --
    // upstream writes their copy from the brief instead -- so the gate asks "is this not paid?".
    const isEmailLike = body.deliveryType !== undefined && body.deliveryType !== 'paid-marketing';

    // `/brief/generate` has its OWN refinement mode — `refineFeedback` + `previousCopy` — and it is
    // a second door onto the same refusal. Left open, an email refinement here skipped the scrape
    // and extraction (because `isRefinement`) AND every generator (because `isEmailLike`), then
    // emitted `done`: a successful no-op, which is worse than the error it should be, because the
    // caller is told the work happened.
    //
    // Same message as `streamRefinedBrief`, deliberately — one refusal reached two ways should not
    // read as two different problems.
    if (isEmailLike && isRefinement) {
      yield { type: 'error', data: 'Refining email copy is not supported yet.' };
      return;
    }

    // The SURVEY surface takes its facts from the pasted document, so it neither fetches nor
    // extracts. Placed before the scrape block rather than threaded through it: every step below
    // -- validate the URL, fetch it, run the extraction model over the HTML, verify links against
    // the page's anchors -- asks a question about a page that is not the source of truth here. A
    // survey's call-to-action often opens a bare form with nothing to read.
    //
    // Deterministic, with no model call: the operator supplied the facts, so inventing a second
    // interpretation of them would be the thing the generator's own prompt forbids.
    // The NEWSLETTER surface, deterministic like the survey one: the issue's facts are the
    // operator's notes and its voice comes from the brand's previous issues, which campaign-service
    // reads itself from `referenceEmailIds`. The controller has already validated every field.
    if (body.deliveryType === 'newsletter') {
      const brand = (body.newsletterBrand ?? '').trim();
      const issue = (body.newsletterIssue ?? '').trim();
      const slug = deriveNewsletterSlug(brand, issue);
      const sourceText = (body.sourceText ?? '').trim();
      if (slug === '' || sourceText === '') {
        yield { type: 'error', data: 'Enter the brand, the issue and your notes for this newsletter.' };
        return;
      }
      yield { type: 'status', data: 'Reading your notes...' };
      yield {
        type: 'event',
        data: {
          sourceText,
          name: newsletterBriefName(brand, issue),
          slug,
          newsletterBrand: brand,
          newsletterIssue: issue,
          referenceEmailIds: Array.isArray(body.referenceEmailIds) ? body.referenceEmailIds : [],
          registrationUrl: '',
          dates: '',
          city: '',
          countryCode: '',
          audience: typeof body.targetAudience === 'string' ? body.targetAudience.trim() : '',
          themes: [],
          speakers: [],
          formatNotes: '',
          description: '',
          agendaUrl: '',
          cfpUrl: '',
          venueUrl: '',
          sponsorshipUrl: '',
          heroImageUrl: '',
          sponsors: [],
        },
      };
      yield { type: 'done', data: null };
      return;
    }

    if (body.deliveryType === 'survey') {
      const rawSourceText = typeof body.sourceText === 'string' ? body.sourceText : '';
      // Refused here, not cut: campaign-service refuses a longer document at save and at copy
      // generation, because the copy would otherwise be written from a truncated source. Checked
      // on the RAW value before it is trimmed, so an oversized body is never copied.
      if (campaignSurveySourceTextTooLong(rawSourceText)) {
        yield {
          type: 'error',
          data: `The pasted text is longer than the ${CAMPAIGN_SURVEY_SOURCE_TEXT_MAX_CHARS}-character limit. Shorten it so no finding, date or incentive is cut from the email.`,
        };
        return;
      }
      const sourceText = rawSourceText.trim();
      if (sourceText === '') {
        yield { type: 'error', data: 'Paste the survey or report text to write the email from.' };
        return;
      }
      yield { type: 'status', data: 'Reading the source document...' };

      // The first non-empty line names the asset. The brief needs an identity -- upstream keys it
      // on `(project, slug, delivery, stage)` and the Implement tab titles campaigns from it --
      // and a document's own opening line is what its author called it. Bounded because this
      // becomes a campaign name, and a pasted document can open with a paragraph.
      const name = surveySourceTitle(sourceText);

      // The SAME derivation the planner looks the brief up with (`deriveSurveySlug`), so a saved
      // survey -- a Google Form named after its title rather than `viewform` -- is found again.
      const slug = deriveSurveySlug(body.url, sourceText);
      // campaign-service keys the brief on the slug and refuses an empty one, so say so here.
      if (slug === '') {
        yield { type: 'error', data: 'Could not name this campaign: start the pasted text with the survey or report title.' };
        return;
      }

      yield {
        type: 'event',
        data: {
          // The whole factual basis of the copy. campaign-service reads it back as `sourceText`
          // and renders it into the prompt as "Source document".
          sourceText,
          name,
          slug,
          // The call-to-action destination. Named `registrationUrl` because that is the field the
          // generator already resolves a button's href from; on this surface it is the survey or
          // report being promoted.
          registrationUrl: body.url,
          dates: '',
          city: '',
          countryCode: '',
          audience: typeof body.targetAudience === 'string' ? body.targetAudience.trim() : '',
          themes: [],
          speakers: [],
          formatNotes: '',
          description: '',
          agendaUrl: '',
          cfpUrl: '',
          venueUrl: '',
          sponsorshipUrl: '',
          heroImageUrl: '',
          sponsors: [],
        },
      };
      yield { type: 'done', data: null };
      return;
    }

    const isEducation = body.programType === 'education';
    const pageLabel = isEducation ? 'course page' : 'event page';
    let html = '';
    // The URL that actually SERVED the page, after redirects. Declared alongside `html` because
    // it has the same lifetime.
    //
    // Used by the two consumers that describe THIS fetch: the extraction prompt (which tells the
    // model which URL it is reading) and the event-name fallback (which derives a slug from the
    // path). Both used `body.url` -- raw user input, a hop further from the truth than even the
    // requested URL -- so a redirected page was described by a URL it never served.
    //
    // The ad-copy prompts further down still use `body.url` deliberately: they run on a separate
    // request that does no fetch of its own, so there is no final URL to speak of there.
    let pageUrl = '';
    let heroImageUrl = '';
    let sponsors: CampaignEventSponsor[] = [];
    // Both are needed by the extraction block below, which is a SEPARATE `if (!isRefinement)` --
    // `finalUrl` is scoped to the fetch block and the extraction cannot reach it. An empty map
    // fails every link check, which is the right default for a refinement that never scraped.
    let pageLinks = new Map<string, string>();
    let pageBaseUrl = '';

    if (!isRefinement) {
      yield { type: 'status', data: `Scraping ${body.url}...` };

      let safeUrl: string;
      try {
        safeUrl = await validateScrapeUrl(body.url);
      } catch (error) {
        yield { type: 'error', data: `Invalid URL: ${error instanceof Error ? error.message : 'Unknown error'}` };
        return;
      }

      try {
        const { html: scrapedHtml, ok, status, finalUrl } = await fetchSafeUrl(safeUrl, signal);
        pageUrl = finalUrl;
        if (!ok) {
          yield { type: 'error', data: `Page returned HTTP ${status}` };
          return;
        }
        html = scrapedHtml;
        // Resolved against the FINAL url, not the requested one: fetchSafeUrl follows up to 5
        // redirects, and a relative `og:image` belongs to the page that served it.
        ({ heroImageUrl, sponsors } = extractHeroAndSponsors(html, finalUrl));
        // Same final-url reasoning as the hero above: a relative `href` on a redirected page
        // resolves against the URL that SERVED it, so verifying against the requested one would
        // reject links the page really does carry.
        // And against the page's `<base href>` when it declares one, which is what its own relative
        // links -- and so a model quoting them -- resolve against in a browser.
        // Collected from the FULL page, not `extractableHtml(html)`: the extraction model sees a
        // 60k-char excerpt, but a link it reports is legitimate if the page carries it anywhere.
        // One tokenizer pass yields both the links and the base.
        ({ links: pageLinks, baseUrl: pageBaseUrl } = scanPageLinks(html, finalUrl));
      } catch (error) {
        yield { type: 'error', data: `Failed to fetch ${pageLabel}: ${error instanceof Error ? error.message : 'Unknown error'}` };
        return;
      }
    }
    const extractLabel = isEducation ? 'course details' : 'event details';
    yield { type: 'status', data: isRefinement ? 'Refining brief...' : `Extracting ${extractLabel}...` };

    let eventDetails: Record<string, unknown> | null = null;

    if (!isRefinement) {
      try {
        const extraction = await aiChat(getExtractionPrompt(body.programType), `URL: ${pageUrl || body.url}\n\nHTML:\n${extractableHtml(html)}`);
        eventDetails = JSON.parse(stripJsonFences(extraction)) as Record<string, unknown>;
        // Education extraction also yields price, certification_code, prerequisites — deferred until CampaignEventDetails supports them
        //
        // `registration_url` is passed through UNVERIFIED while the four below go through
        // `verifyPageLink`. That asymmetry is deliberate and documented at the helper: it is the
        // primary CTA's href, event pages commonly drive registration from a scripted button
        // rather than an `<a href>`, and verifying it would strip working CTAs from briefs that
        // work today. A RELATIVE one is verified against the page's anchors and made absolute: it
        // can only have come from an href, and `coerceCampaignEventDetails` blanks relative URLs.
        //
        // A page with no registration link (registration not open yet) gets the page itself, the one the
        // operator picked, so the brief can still create campaigns (#7041). The log says so, so the operator
        // knows to change it once registration opens. Sitelinks below keep the scraped link only.
        const scrapedRegistrationUrl = resolveRegistrationUrl(eventDetails['registration_url'], pageLinks, pageBaseUrl);
        const registrationUrl = campaignRegistrationUrlOrPage(scrapedRegistrationUrl, body.url);
        if (scrapedRegistrationUrl === '' && registrationUrl !== '') {
          yield {
            type: 'status',
            data: `No registration link was found on the ${isEducation ? 'course' : 'event'} page, so the page itself is used as the registration URL. Change it in Edit brief once registration opens.`,
          };
        }
        yield {
          type: 'event',
          data: {
            name: eventDetails['name'] ?? '',
            dates: eventDetails['dates'] ?? '',
            city: eventDetails['city'] ?? '',
            countryCode: eventDetails['country_code'] ?? '',
            audience: eventDetails['audience'] ?? '',
            themes: Array.isArray(eventDetails['themes']) ? eventDetails['themes'] : [],
            registrationUrl,
            speakers: Array.isArray(eventDetails['speakers']) ? eventDetails['speakers'] : [],
            slug: eventDetails['slug'] ?? '',
            formatNotes: eventDetails['format_notes'] ?? '',
            description: eventDetails['description'] ?? '',
            agendaUrl: verifyPageLink(eventDetails['agenda_url'], pageLinks, pageBaseUrl),
            cfpUrl: verifyPageLink(eventDetails['cfp_url'], pageLinks, pageBaseUrl),
            venueUrl: verifyPageLink(eventDetails['venue_url'], pageLinks, pageBaseUrl),
            sponsorshipUrl: verifyPageLink(eventDetails['sponsorship_url'], pageLinks, pageBaseUrl),
            heroImageUrl,
            sponsors,
          },
        };
      } catch (error) {
        logger.warning(req, 'campaign_brief_extract', `${isEducation ? 'Course' : 'Event'} extraction failed, continuing with URL only`, { err: error });
        yield {
          type: 'status',
          data: isEmailLike
            ? `Could not extract structured ${extractLabel}; continuing with the URL only.`
            : `Could not extract structured ${extractLabel}, generating copy from URL...`,
        };
      }

      // Tries the FINAL url first, then the requested one. A redirect to a MORE specific path is
      // the case `pageUrl` exists for; one to a bare origin (`/kubecon-eu-2026` -> `/`) yields
      // '' and now falls back to the slug the operator typed.
      //
      // NOT fully solved, and cannot be from here: a redirect to `/events/` yields "Events",
      // which is a worse name but still a name, so no fallback fires. Distinguishing "a listing
      // page" from "a legitimately short slug" needs knowledge this function does not have. The
      // operator can override the name, and this is only a fallback for when the scrape found
      // none -- so it degrades to a poor default rather than a wrong destination.
      const eventName = (eventDetails?.['name'] as string) || extractEventNameFromUrl(pageUrl || body.url) || extractEventNameFromUrl(body.url);
      // The token the Plan tab already holds, picked, typed or matched to the edition (#7041). Looking the event up
      // again by its scraped name could miss that campaign, or create another one, so it is not looked up. Nor is it
      // echoed back: the Plan tab keeps its own token, and may already have matched another edition's to the dates the
      // `event` frame above carried, which an echo of the token sent would undo.
      if (campaignBriefHubSpotToken(body.hsUtm) !== null) {
        yield { type: 'status', data: 'Using the HubSpot campaign you picked...' };
      } else if (eventName) {
        yield { type: 'status', data: 'Looking up HubSpot campaign...' };
        try {
          const hsUtm = await resolveHubSpotUtm(eventName);
          if (hsUtm) {
            yield { type: 'hubspot_utm', data: { hsUtm, eventName } };
          } else {
            // NOT "not configured" -- null now covers two different states, and this said the
            // wrong one for the second. A configured portal whose campaign carries no UTM token
            // returns null too, and telling the operator HubSpot is unconfigured sends them to
            // check a connection that is fine (Copilot).
            //
            // Says only what null actually establishes: no token is available for this event.
            // Which of the two reasons it is does not change what happens next -- the brief
            // ships untagged on that parameter either way.
            yield { type: 'status', data: 'No HubSpot UTM token available for this event, continuing without one...' };
          }
        } catch (error) {
          logger.warning(req, 'campaign_brief_hubspot', 'HubSpot UTM lookup failed, continuing without', { err: error });
          yield { type: 'status', data: 'HubSpot UTM lookup failed, continuing...' };
        }
      }
    }

    // An email brief has no ad channels, so the paid default must not apply. `platforms` absence
    // cannot carry that meaning on its own — it already means "use the default" for every paid
    // caller — so the delivery type is read explicitly.
    const selectedPlatforms = body.platforms?.length ? body.platforms : ['google-ads'];

    // Started here so the warehouse read runs while the ad copy streams, and awaited only by the keyword stage
    // (#6559). It never rejects: a failed or slow read is an empty block, and the keywords are generated without it.
    const keywordHistoryBlockPromise = isEmailLike
      ? Promise.resolve('')
      : this.keywordHistoryBlock(req, body, eventDetails, selectedPlatforms, foundationSlug).catch(() => '');

    // SKIPPED for email, not run with an empty platform list. `buildCopySystemPrompt` composes
    // its output from per-platform sections and ends with "Keys: <joined>" — with no platforms
    // that asks the model for a JSON object with NO keys, which is a broken call rather than a
    // cheap one. The scrape, event details and HubSpot UTM above are what an email brief needs
    // from this stream today; generated subject/preview/sender copy arrives with the `email-copy`
    // endpoint (LFXV2-3198), which this path deliberately does not try to stand in for.
    // `someContributesCopy` and not merely `!isEmailLike`: a Microsoft-ONLY selection reaches here with
    // no copy keys to request. See `contributesAdCopy` for why skipping beats calling with an empty
    // schema — the failure mode is not a wasted call but a dead-ended brief.
    const someContributesCopy = selectedPlatforms.some(contributesAdCopy);
    // A copy-less PAID brief still emits `copy_structured`, with an empty object.
    //
    // Skipping the stage without this left `structuredCopy` null on the client, and
    // `submitRefine` returns silently at its own `currentCopy` guard when it is — so Refine did
    // nothing at all for a Microsoft-only brief, with no message saying why. The empty object is
    // the honest value: this brief genuinely has no ad copy, and it is distinguishable from
    // `null`, which means "no brief was generated". Email deliberately keeps `null`, because its
    // copy comes from a different endpoint entirely.
    if (!isEmailLike && !someContributesCopy) {
      yield { type: 'copy_structured', data: {} };
    }
    if (!isEmailLike && someContributesCopy) {
      const platformList = selectedPlatforms.filter(contributesAdCopy).join(', ');
      yield { type: 'status', data: `Generating copy for ${platformList}...` };

      // The Google campaign types the operator planned on the Plan step (#6828); absent means both. A refinement keeps
      // the types of the copy it revises, as the dedicated refine endpoint does.
      const googleTypes = isRefinement ? googleBriefCampaignTypesFromCopy(body.previousCopy) : googleBriefCampaignTypes(body.googleCampaignTypes);
      const copySystemPrompt = buildCopySystemPrompt(selectedPlatforms, body.programType, googleTypes);
      const userPrompt = buildCopyPrompt(body, eventDetails, googleTypes);
      let fullCopy = '';

      try {
        for await (const token of aiChatStream(copySystemPrompt, userPrompt, signal)) {
          yield { type: 'copy_token', data: token };
          fullCopy += token;
        }
        yield { type: 'copy_done', data: null };

        try {
          const text = stripJsonFences(fullCopy);
          const structured = JSON.parse(text) as Record<string, unknown>;

          withoutUnplannedGoogleCopy(structured, googleTypes);
          await rewriteGoogleDescriptions(req, structured, signal);
          await rewriteRedditHeadlines(req, structured, signal);
          await rewriteGoogleCopyRuleBreaks(req, structured, eventDetails ? googleBriefEventFacts(eventDetails) : undefined, body.programType, signal);
          truncateAdCopy(
            structured,
            eventDetails ? googleBriefEventFacts(eventDetails) : undefined,
            body.programType,
            // The event's name as the HubSpot lookup above reads it: a refinement, or a failed extraction, has no
            // extracted name, and the URL's slug still says KubeCon where the project slug may only say tlf.
            googleFoundationBusinessName(
              (eventDetails?.['name'] as string) || extractEventNameFromUrl(pageUrl || body.url) || extractEventNameFromUrl(body.url),
              foundationSlug
            )
          );
          // An event's countries stay in its region (#6861, B4); a course's stay global, as its LinkedIn strategy's do.
          // Without the event's details (this route's own refine mode skips extraction) the host is unknown, and the
          // filter would drop India from an India-hosted brief, so the model's countries are left as they are.
          if (body.programType !== 'education' && eventDetails) {
            holdSocialBriefGeosToVenueRegion(structured, googleBriefEventFacts(eventDetails).countryCode);
          }

          if (selectedPlatforms.includes('linkedin-ads')) {
            const liData = (structured['linkedin_sponsored'] || (structured['platforms'] as Record<string, unknown> | undefined)?.['linkedin_sponsored']) as
              | Record<string, unknown>
              | undefined;
            if (liData) {
              const rawGeos = liData['recommended_geos'];
              const MAX_GEO_LENGTH = 100;
              const MAX_GEO_COUNT = 20;
              const sanitizedGeos = (Array.isArray(rawGeos) ? rawGeos : [])
                .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
                .slice(0, MAX_GEO_COUNT)
                .map((g) =>
                  g
                    .trim()
                    .slice(0, MAX_GEO_LENGTH)
                    .replace(/[^a-zA-Z0-9 ,.-]/g, '')
                );
              if (sanitizedGeos.length > 0) {
                try {
                  const resolved = await resolveGeoTargets(sanitizedGeos);
                  liData['resolved_geo_targets'] = resolved;
                } catch (geoError) {
                  logger.warning(req, 'campaign_brief_geo_resolve', 'Failed to resolve LinkedIn geo targets', { err: geoError });
                }
              }
            }
          }

          yield { type: 'copy_structured', data: structured };
        } catch {
          yield { type: 'copy_structured', data: { raw: fullCopy } };
        }
      } catch (error) {
        if (signal.aborted) return;
        // This stage logged nothing before #3996, so a proxy 401 reached the operator only as
        // whatever the browser chose to show. `{ err: error }` is what puts the proxy's own body —
        // the thing that took days to attribute — into the log. The browser gets `summary` only.
        logger.warning(req, 'campaign_brief_copy', 'Ad copy generation failed', { err: error });
        yield { type: 'error', data: `Ad copy generation failed: ${aiErrorSummary(error)}` };
        return;
      }
    }

    // Keywords are a SEARCH concept, not a Google-only one (LFXV2-3312). Microsoft Ads is the other
    // search channel, and keywords are the one brief-derived input its config consumes: with none,
    // `microsoftConfig` produces a campaign that "can NEVER SERVE" and cannot even be activated,
    // and the implementation tab blocks the submit rather than let that be created. So a
    // Microsoft-only brief that skipped this step would seed an empty keyword editor and dead-end
    // the user at the very first step of the channel this ticket enabled.
    //
    // The `!body.platforms` arm opts an UNSPECIFIED list in on purpose — a paid caller that names
    // no platform still gets the google-ads default above, so it still wants keywords. Email is the
    // one case where absence does not mean the default, and it is excluded first rather than by
    // adding another arm to that condition.
    if (!isEmailLike && (body.platforms?.some((p) => p === 'google-ads' || p === 'microsoft-ads') || !body.platforms || body.platforms.length === 0)) {
      yield { type: 'status', data: 'Generating keyword list...' };

      try {
        const kwPrompt = buildKeywordPrompt(body, eventDetails, await keywordHistoryBlockPromise);
        const kwText = stripJsonFences(await aiChat(KEYWORD_SYSTEM_PROMPT, kwPrompt));
        let kwList = JSON.parse(kwText);
        if (kwList && typeof kwList === 'object' && !Array.isArray(kwList) && Array.isArray(kwList.keywords)) {
          kwList = kwList.keywords;
        }
        const keywords = (kwList as Record<string, string>[]).map((k) => ({
          term: k['term'] || k['keyword'] || '',
          matchType: k['match_type'] || k['matchType'] || 'Broad',
          intentLevel: k['intent_level'] || k['intentLevel'] || 'Medium',
          notes: k['notes'] || '',
        }));
        const filtered = filterGeneratedKeywords(keywords, eventYearFromDates(eventDetails?.['dates']), isEducation);
        yield {
          type: 'keywords',
          // An event conversions brief keeps its High-intent keywords only (#6447), unless too few would remain.
          // Education is exempt: its prompt asks for topic and training terms, which the event intent scale would drop.
          data: isEducation ? filtered : keywordsForCampaignGoal(filtered, body.campaignGoal),
        };
      } catch (error) {
        logger.warning(req, 'campaign_brief_keywords', 'Keyword generation failed', { err: error });
        yield { type: 'status', data: 'Keyword generation failed, skipping...' };
      }

      // The SAME gate as the keywords above, deliberately: a negative keyword is the exclusion side
      // of the keyword list, derived from the same event details, and campaign-service adds it at
      // campaign level on Google Ads and Microsoft Advertising both. It is NOT gated on
      // `!isRefinement` the way callouts and sitelinks are, and the difference is not an oversight:
      // this list is a SUGGESTION the Optimize tab's editor opens pre-filled with, never a stored
      // decision, and nothing the operator typed lives in the field a regeneration would overwrite
      // — what they type lives in the editor's own text until they send it. Sitelinks' silent-wipe
      // problem has no analogue here either: nothing in this block reads `pageLinks`.
      //
      // Nested in the keyword gate rather than repeated beside it so the two conditions cannot
      // drift apart; a brief that gets keywords gets negatives, and the pairing is the point.
      yield { type: 'status', data: 'Generating negative keywords...' };
      try {
        const negativePrompt = buildNegativeKeywordsPrompt(body, eventDetails);
        const negativeText = stripJsonFences(await aiChat(NEGATIVE_KEYWORD_SYSTEM_PROMPT, negativePrompt, signal));
        // An event's negatives never name a year (#6447): people search last year's edition by name for this one.
        const shaped = shapeNegativeKeywords(JSON.parse(negativeText));
        const negativeKeywords = body.programType === 'education' ? shaped : negativeKeywordsWithoutYears(shaped);
        // Guarded for the reason the callout yield is: an empty array is a value the client
        // assigns, so a response that shaped away to nothing would clear a list already held.
        if (negativeKeywords.length > 0) {
          yield { type: 'negativeKeywords', data: negativeKeywords };
        }
      } catch (error) {
        // An operator closing the tab aborts this signal, which arrives here as an AbortError —
        // a cancellation, not a degradation. Checked first, as the callout catch does.
        if (signal.aborted) return;
        logger.warning(req, 'campaign_brief_negative_keywords', 'Negative keyword generation failed', { err: error });
        yield { type: 'status', data: 'Negative keyword generation failed, skipping...' };
      }
    }

    // Narrower than the keyword gate above, and not by oversight. Callouts and sitelinks are
    // GOOGLE extension assets: `CampaignCreateRequest` carries them under `callouts` (Search and
    // Performance Max) and `sitelinks` (those two and Demand Gen), the Implementation tab renders their editors behind
    // `googleCalloutsAvailable` and `googleSitelinksAvailable`, and only `googleads/assets.go`
    // validates them. A Microsoft-only brief takes the keyword
    // block and skips this one, which is right — seeding extensions it has no way to dispatch
    // would fill an editor the operator never sees with text nothing reads.
    //
    // `!isRefinement` covers both halves for one reason each. Sitelinks are derived from
    // `pageLinks`, which a refinement never populated (it does not scrape), so every URL would
    // fail verification and the block would yield an empty list OVER the operator's edited one —
    // a silent wipe, not a no-op, since absent and empty are the same value on this wire.
    // Callouts are excluded on the matching rule rather than a different one: a refinement that
    // regenerated them would discard the operator's edits the same way.
    if (!isEmailLike && !isRefinement && selectedPlatforms.includes('google-ads')) {
      // The links are deterministic and free; their description lines take one model call (#7093), whose failure keeps
      // the links without descriptions. An empty result is the honest answer for a page that carries none of these links.
      // The ad's own destination, so no sitelink repeats it (#6512): an event's fees are often on its
      // registration page.
      const registrationUrl = eventDetails ? resolveRegistrationUrl(eventDetails['registration_url'], pageLinks, pageBaseUrl) : '';
      const sitelinks = buildSitelinksFromPage(eventDetails, pageLinks, pageBaseUrl, body.programType, registrationUrl, pageUrl);
      if (sitelinks.length > 0) {
        yield { type: 'status', data: 'Writing sitelink descriptions...' };
        yield { type: 'sitelinks', data: await describeSitelinks(req, sitelinks, eventDetails, body.programType, signal) };
      }

      yield { type: 'status', data: 'Generating callout extensions...' };
      try {
        const calloutPrompt = buildCalloutPrompt(body, eventDetails);
        const calloutText = stripJsonFences(await aiChat(CALLOUT_SYSTEM_PROMPT, calloutPrompt, signal));
        const callouts = shapeGoogleCallouts(JSON.parse(calloutText));
        // Guarded rather than yielded unconditionally, for the reason the sitelink yield is: an
        // empty array is a value the client assigns, so a response that shaped away to nothing
        // would clear a list the operator may already be holding.
        if (callouts.length > 0) {
          yield { type: 'callouts', data: callouts };
        }
      } catch (error) {
        // The controller aborts this signal on `res.on('close')`, so an operator closing the tab
        // mid-call lands here as an AbortError — a cancellation, not a degradation. Checked first
        // the way every sibling catch in this file that carries the same signal does, because WARN
        // is for on-call-relevant failure and a caller-triggered cancel is neither relevant nor
        // rate-limited: one per closed tab.
        if (signal.aborted) return;
        logger.warning(req, 'campaign_brief_callouts', 'Callout generation failed', { err: error });
        yield { type: 'status', data: 'Callout generation failed, skipping...' };
      }

      // Its own call and its own catch, so a snippet failure never costs the operator the callouts above (#6737, B9).
      yield { type: 'status', data: 'Generating structured snippets...' };
      try {
        const snippetPrompt = buildStructuredSnippetPrompt(body, eventDetails);
        const snippetText = stripJsonFences(await aiChat(STRUCTURED_SNIPPET_SYSTEM_PROMPT, snippetPrompt, signal));
        const snippets = shapeGoogleStructuredSnippets(JSON.parse(snippetText));
        // Guarded for the reason the callout yield is: an empty array clears a list the operator may be holding.
        if (snippets.length > 0) {
          yield { type: 'structuredSnippets', data: snippets };
        }
      } catch (error) {
        if (signal.aborted) return;
        logger.warning(req, 'campaign_brief_structured_snippets', 'Structured snippet generation failed', { err: error });
        yield { type: 'status', data: 'Structured snippet generation failed, skipping...' };
      }
    }

    // `!isEmailLike` is not redundant with the platform check. Today's client never sends
    // `linkedin-ads` alongside `deliveryType: 'email'`, but that is a CLIENT guarantee and this is
    // a server the client does not own — `{deliveryType:'email', platforms:['linkedin-ads']}` is
    // accepted by the type and would otherwise spend an AI call on a LinkedIn targeting strategy
    // for a brief that has no ad channels.
    if (!isEmailLike && selectedPlatforms.includes('linkedin-ads') && !isRefinement) {
      yield { type: 'status', data: 'Generating LinkedIn targeting strategy...' };
      try {
        const strategyPrompt = buildLinkedInStrategyPrompt(body, eventDetails);
        const strategyText = await aiChat(getLinkedInStrategySystemPrompt(body.programType), strategyPrompt);
        const strategy = JSON.parse(stripJsonFences(strategyText)) as Record<string, unknown>;
        // The strategy's countries are held to the venue's region, as the copy's are (#6861, B4).
        if (Array.isArray(strategy['geo_targets']) && body.programType !== 'education') {
          strategy['geo_targets'] = briefVenueRegionGeoTargets(
            strategy['geo_targets'],
            eventDetails ? googleBriefEventFacts(eventDetails).countryCode : undefined
          );
        }
        yield { type: 'linkedin_strategy', data: strategy };
      } catch (error) {
        logger.warning(req, 'campaign_brief_linkedin_strategy', 'LinkedIn strategy generation failed', { err: error });
        yield { type: 'status', data: 'LinkedIn strategy generation failed, skipping...' };
      }
    }

    yield { type: 'done', data: null };
  }

  // === Brief refinement (SSE stream) ===

  public async *streamRefinedBrief(
    req: Request,
    body: CampaignBriefRefineRequest,
    signal: AbortSignal,
    foundationSlug = ''
  ): AsyncGenerator<{ type: CampaignSSEEventType; data: unknown }> {
    checkRequiredEnv(req);

    const unsupported = (body.platforms ?? []).filter((p) => !SUPPORTED_PLATFORMS.has(p));
    if (unsupported.length > 0) {
      yield { type: 'error', data: `Unsupported platforms: ${unsupported.join(', ')}. Supported: ${[...SUPPORTED_PLATFORMS].join(', ')}.` };
      return;
    }

    if (body.programType !== undefined && !SUPPORTED_PROGRAM_TYPES.has(body.programType)) {
      yield { type: 'error', data: `Unsupported programType. Supported: events, education.` };
      return;
    }

    // Same rejection as the generate path. Lower stakes here — an unrecognised value falls to the
    // paid branch and refines, which is what this endpoint did before the field existed — but a
    // caller who misspells the type should be told, not quietly given the other behavior.
    if (body.deliveryType !== undefined && !SUPPORTED_DELIVERY_TYPES.has(body.deliveryType)) {
      yield { type: 'error', data: `Unsupported deliveryType. Supported: ${[...SUPPORTED_DELIVERY_TYPES].join(', ')}.` };
      return;
    }

    // Refine re-runs the ad-copy generator, so it inherits the generate path's constraint: with
    // no platforms `buildCopySystemPrompt` asks for a JSON object with no keys. There is nothing
    // for it to refine on an email brief either — the copy it would rewrite was never generated —
    // so the request is refused rather than answered with a broken call.
    // Every send surface, as on the generate path: survey generates no ad copy either.
    if (body.deliveryType !== undefined && body.deliveryType !== 'paid-marketing') {
      yield { type: 'error', data: 'Refining email copy is not supported yet.' };
      return;
    }

    const refinePlatforms = body.platforms?.length ? body.platforms : ['google-ads'];
    // Skipped for a selection that contributes no copy keys — the same rule as the generate path,
    // and load-bearing for the same reason: this stage `return`s the whole stream on failure, so an
    // empty-schema call could abort a Microsoft refinement before its keywords were regenerated.
    if (refinePlatforms.some(contributesAdCopy)) {
      yield { type: 'status', data: 'Refining brief based on your feedback...' };

      // Refine keeps the Google campaign types the brief already has, read from the copy it rewrites (#6828).
      const googleTypes = googleBriefCampaignTypesFromCopy(body.currentCopy);
      const userPrompt = buildRefinePrompt(body, googleTypes);
      let fullCopy = '';

      try {
        for await (const token of aiChatStream(buildCopySystemPrompt(refinePlatforms, body.programType, googleTypes), userPrompt, signal)) {
          yield { type: 'copy_token', data: token };
          fullCopy += token;
        }
        yield { type: 'copy_done', data: null };

        try {
          const text = stripJsonFences(fullCopy);
          const structured = JSON.parse(text) as Record<string, unknown>;
          withoutUnplannedGoogleCopy(structured, googleTypes);
          await rewriteGoogleDescriptions(req, structured, signal);
          await rewriteRedditHeadlines(req, structured, signal);
          await rewriteGoogleCopyRuleBreaks(
            req,
            structured,
            body.eventDetails ? googleBriefEventFacts(body.eventDetails) : undefined,
            body.programType,
            signal
          );
          truncateAdCopy(
            structured,
            body.eventDetails ? googleBriefEventFacts(body.eventDetails) : undefined,
            body.programType,
            googleFoundationBusinessName(body.eventDetails?.name, foundationSlug)
          );
          if (body.programType !== 'education' && body.eventDetails) {
            holdSocialBriefGeosToVenueRegion(structured, googleBriefEventFacts(body.eventDetails).countryCode);
          }
          yield { type: 'copy_structured', data: structured };
        } catch {
          yield { type: 'copy_structured', data: { raw: fullCopy } };
        }
      } catch (error) {
        if (signal.aborted) return;
        // Same as the copy stage above — the other `aiChatStream` caller, and the other stage that
        // logged nothing at all before #3996.
        logger.warning(req, 'campaign_refine_copy', 'Brief refinement failed', { err: error });
        yield { type: 'error', data: `Brief refinement failed: ${aiErrorSummary(error)}` };
        return;
      }
    }

    // Both SEARCH channels, matching the generate path above — a Microsoft brief whose keywords were
    // never regenerated on refine would keep the pre-refine list while its copy moved on.
    if (refinePlatforms.some((p) => p === 'google-ads' || p === 'microsoft-ads')) {
      yield { type: 'status', data: 'Regenerating keywords...' };

      try {
        const kwPrompt = buildRefineKeywordPrompt(body);
        const kwText = stripJsonFences(await aiChat(KEYWORD_SYSTEM_PROMPT, kwPrompt, signal));
        let kwList = JSON.parse(kwText);
        if (kwList && typeof kwList === 'object' && !Array.isArray(kwList) && Array.isArray(kwList.keywords)) {
          kwList = kwList.keywords;
        }
        const keywords = (kwList as Record<string, string>[]).map((k) => ({
          term: k['term'] || k['keyword'] || '',
          matchType: k['match_type'] || k['matchType'] || 'Broad',
          intentLevel: k['intent_level'] || k['intentLevel'] || 'Medium',
          notes: k['notes'] || '',
        }));
        const isEducation = body.programType === 'education';
        const filtered = filterGeneratedKeywords(keywords, eventYearFromDates(body.eventDetails?.dates), isEducation);
        yield {
          type: 'keywords',
          // The same goal rule as the generate path (#6447), education exempt there too, so a refine cannot bring
          // Medium intent back to an event brief.
          data: isEducation ? filtered : keywordsForCampaignGoal(filtered, body.campaignGoal),
        };
      } catch (error) {
        if (signal.aborted) return;
        logger.warning(req, 'campaign_refine_keywords', 'Keyword regeneration failed', { err: error });
        yield { type: 'status', data: 'Keyword regeneration failed, keeping existing keywords...' };
      }
    }

    yield { type: 'done', data: null };
  }

  // === Campaign creation (async job) ===

  public async createCampaign(_req: Request, body: CampaignCreateRequest): Promise<{ jobId: string; result?: CampaignCreateResponse; error?: string }> {
    const jobId = createJob();
    const startTime = Date.now();

    this.executeCampaignCreation(jobId, body).catch((error: unknown) => {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.error(undefined, 'campaign_create_unhandled', startTime, err, { jobId });
      failJob(jobId, 'Campaign creation was unsuccessful. Please try again.');
    });

    const POLL_INTERVAL_MS = 500;
    // Must stay under ingress-nginx proxy-read-timeout (default 60s)
    const INLINE_WAIT_MS = 45_000;
    const deadline = Date.now() + INLINE_WAIT_MS;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
      const job = jobs.get(jobId);
      if (job?.status === 'done') return { jobId, result: job.result };
      if (job?.status === 'error') return { jobId, error: job.error };
    }

    return { jobId };
  }

  // === Job polling ===

  public async getJobStatus(req: Request, jobId: string): Promise<CampaignJobStatus> {
    const job = jobs.get(jobId);
    if (!job) {
      logger.warning(req, 'campaign_job_status', `Job ${jobId} not found on this instance — likely routed to a different replica`, { jobId });
      return { status: 'not_found', error: JOB_LOST_MESSAGE };
    }
    return job;
  }

  // === Keyword actions (pause / remove) ===

  public async executeKeywordActions(req: Request, body: BulkKeywordActionRequest): Promise<BulkKeywordActionResponse> {
    checkRequiredEnv(req);
    const customer = getCustomer();
    const customerId = getEnv('GADS_CUSTOMER_ID');
    const results: KeywordActionResponse[] = [];

    for (const kw of body.keywords) {
      try {
        const resourceName = `customers/${customerId}/adGroupCriteria/${kw.adGroupId}~${kw.criterionId}`;

        if (body.action === 'remove') {
          await customer.adGroupCriteria.remove([resourceName]);
        } else {
          await customer.adGroupCriteria.update([
            {
              resource_name: resourceName,
              status: enums.AdGroupCriterionStatus.PAUSED,
            },
          ]);
        }

        results.push({
          success: true,
          action: body.action,
          keyword: `Criterion ${kw.criterionId}`,
          message: `Keyword ${body.action === 'remove' ? 'removed' : 'paused'} successfully`,
        });
      } catch (error) {
        results.push({
          success: false,
          action: body.action,
          keyword: `Criterion ${kw.criterionId}`,
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    return {
      success: succeeded === results.length,
      total: results.length,
      succeeded,
      failed: results.length - succeeded,
      results,
    };
  }

  // ---------------------------------------------------------------------------
  // Campaign Status Toggle
  // ---------------------------------------------------------------------------

  public async updateCampaignStatus(req: Request, campaignId: string, body: CampaignStatusUpdateRequest): Promise<CampaignStatusUpdateResult> {
    const { platform, status } = body;
    logger.debug(req, 'campaign_status_update', 'Dispatching status update', { platform, campaignId, status });

    switch (platform) {
      case 'meta-ads':
        return updateMetaCampaignStatus(req, campaignId, status);
      case 'reddit-ads': {
        const { REDDIT_ACCOUNTS } = await import('../constants');
        if (body.accountId !== undefined && typeof body.accountId !== 'string') {
          throw ServiceValidationError.forField('accountId', 'accountId must be a string', {
            operation: 'campaign_status_update',
          });
        }
        if (typeof body.accountId === 'string' && !body.accountId.trim()) {
          throw ServiceValidationError.forField('accountId', 'accountId must not be empty', {
            operation: 'campaign_status_update',
          });
        }
        const accountId = (typeof body.accountId === 'string' ? body.accountId.trim() : undefined) || REDDIT_ACCOUNTS[0]?.accountId;
        if (!accountId) {
          throw ServiceValidationError.forField('accountId', 'No Reddit ad account configured', {
            operation: 'campaign_status_update',
          });
        }
        if (!REDDIT_ACCOUNTS.some((a) => a.accountId === accountId)) {
          throw ServiceValidationError.forField('accountId', `Reddit ad account ${accountId} is not whitelisted`, {
            operation: 'campaign_status_update',
          });
        }
        return updateRedditCampaignStatus(req, accountId, campaignId, status);
      }
      default:
        throw ServiceValidationError.forField('platform', `Status toggle is not supported for platform: ${platform}`, {
          operation: 'campaign_status_update',
        });
    }
  }

  // === Private: brief keyword history ===

  /**
   * The keyword prompt's history block for a brief (#6559): the keywords that performed, and the ones that did not,
   * in earlier Google Ads campaigns of the event's series. `''` when the history cannot apply: an education brief
   * (a course has no earlier editions), no Google Ads in the brief (the history is Google's), no authorized
   * foundation to scope the read, or an event name too generic to name a series.
   */
  private async keywordHistoryBlock(
    req: Request,
    body: CampaignBriefRequest,
    eventDetails: Record<string, unknown> | null,
    platforms: readonly string[],
    foundationSlug: string
  ): Promise<string> {
    if (body.programType === 'education' || foundationSlug === '' || !platforms.includes('google-ads')) return '';
    const series = keywordHistorySeriesName(eventDetails?.['name'], eventDetails?.['city']);
    if (series === null) return '';
    const rows = await this.projectService.getKeywordHistoryForSeries(req, foundationSlug, series);
    return keywordHistoryPromptBlock(series, rankKeywordHistory(rows), keywordHistoryLowPerformers(rows));
  }

  // === Private: campaign creation orchestration ===

  private async executeCampaignCreation(jobId: string, body: CampaignCreateRequest): Promise<void> {
    const startTime = logger.startOperation(undefined, 'campaign_create', { jobId, types: body.campaignTypes, platforms: body.platforms });
    const effectiveBody = { ...body };
    if (!effectiveBody.hsToken) {
      try {
        const hsUtm = await resolveHubSpotUtm(effectiveBody.eventName);
        if (hsUtm) effectiveBody.hsToken = hsUtm;
      } catch {
        // HubSpot unavailable — fall back to event slug for UTM
      }
    }

    // The LEGACY create path's platforms, and `microsoft-ads` is deliberately ABSENT (LFXV2-3312).
    //
    // Every entry here has an `execute<Platform>Dispatch` below it; Microsoft has none, because it
    // was never built on this path — its only implementation is `MicrosoftDispatcher` in
    // campaign-service. Adding it to this list without a dispatcher would turn a clear
    // "Unsupported platform(s)" error into a silent no-op create.
    //
    // That makes Microsoft the first channel that REQUIRES the cutover flags. The controller does
    // NOT pre-refuse it: with the flags dark `createCampaigns` reports `enabled: false` and the
    // request falls through to this path, so THIS list is the thing that answers — an explicit
    // "Unsupported platform(s)" error rather than a create that quietly does nothing.
    const supportedPlatforms: CampaignPlatform[] = ['google-ads', 'linkedin-ads', 'reddit-ads', 'meta-ads'];
    const platforms = effectiveBody.platforms?.length ? effectiveBody.platforms : ['google-ads'];
    const unsupported = platforms.filter((p) => !supportedPlatforms.includes(p as CampaignPlatform));
    const includeGoogle = platforms.includes('google-ads');
    const includeLinkedIn = platforms.includes('linkedin-ads');
    const includeReddit = platforms.includes('reddit-ads');
    const includeMeta = platforms.includes('meta-ads');

    const results: CampaignCreateResult[] = [];
    const linkedInResults: LinkedInCampaignCreateResult[] = [];
    const redditResults: RedditCampaignCreateResult[] = [];
    const metaResults: MetaCampaignCreateResult[] = [];
    const errors: string[] = [];

    if (unsupported.length > 0) {
      errors.push(`Unsupported platform(s): ${unsupported.join(', ')}. Supported: ${supportedPlatforms.join(', ')}`);
    }

    const promises: Promise<void>[] = [];

    if (includeGoogle) {
      promises.push(this.executeGoogleCampaignCreation(effectiveBody, results, errors));
    }

    if (includeLinkedIn) {
      if (effectiveBody.linkedInConfig) {
        promises.push(this.executeLinkedInDispatch(effectiveBody, linkedInResults, errors));
      } else {
        errors.push('LinkedIn Ads was selected but no LinkedIn configuration was provided.');
      }
    }

    if (includeReddit) {
      if (effectiveBody.redditConfig) {
        promises.push(this.executeRedditDispatch(effectiveBody, redditResults, errors));
      } else {
        errors.push('Reddit Ads was selected but no Reddit configuration was provided.');
      }
    }

    if (includeMeta) {
      if (effectiveBody.metaConfig) {
        promises.push(this.executeMetaDispatch(effectiveBody, metaResults, errors));
      } else {
        errors.push('Meta Ads was selected but no Meta configuration was provided.');
      }
    }

    const settled = await Promise.allSettled(promises);
    for (const outcome of settled) {
      if (outcome.status === 'rejected') {
        const msg = outcome.reason instanceof Error ? outcome.reason.message : 'Unknown platform error';
        errors.push(msg);
      }
    }

    const allCampaigns = [
      ...results,
      ...linkedInResults.map((li) => ({
        platform: 'linkedin-ads' as const,
        type: 'sponsored' as const,
        campaignName: li.campaignName,
        campaignId: li.campaignId,
        adGroupCount: 1,
        keywordCount: 0,
        adCount: li.creativeCount,
        campaignUrl: li.linkedInUrl,
        steps: li.steps,
      })),
      ...redditResults.map((r) => ({
        platform: 'reddit-ads' as const,
        type: 'social' as const,
        campaignName: r.campaignName,
        campaignId: r.campaignId,
        adGroupCount: 1,
        keywordCount: 0,
        adCount: r.adCount,
        campaignUrl: r.redditUrl,
        steps: r.steps,
      })),
      ...metaResults.map((m) => ({
        platform: 'meta-ads' as const,
        type: 'social' as const,
        campaignName: m.campaignName,
        campaignId: m.campaignId,
        adGroupCount: 1,
        keywordCount: 0,
        adCount: m.adCount,
        campaignUrl: m.metaUrl,
        steps: m.steps,
      })),
    ];

    const response: CampaignCreateResponse = { success: errors.length === 0, campaigns: allCampaigns, errors };
    completeJob(jobId, response);
    if (errors.length > 0) {
      logger.warning(undefined, 'campaign_create', `Campaign creation completed with ${errors.length} error(s)`, {
        jobId,
        campaignCount: allCampaigns.length,
        errorCount: errors.length,
        duration_ms: Date.now() - startTime,
      });
    } else {
      logger.success(undefined, 'campaign_create', startTime, { jobId, campaignCount: allCampaigns.length });
    }
  }

  private async executeGoogleCampaignCreation(effectiveBody: CampaignCreateRequest, results: CampaignCreateResult[], errors: string[]): Promise<void> {
    for (const campaignType of effectiveBody.campaignTypes) {
      const typeStartTime = Date.now();
      try {
        const result = campaignType === 'search' ? await this.createSearchCampaign(effectiveBody) : await this.createDemandGenCampaign(effectiveBody);
        results.push(result);
      } catch (error: unknown) {
        if (getGadsErrorCode(error) === 'DUPLICATE_CAMPAIGN_NAME') {
          try {
            // The year goes in before the suffix, and eventYear is dropped, so a suffix that reads as a
            // year cannot stand in for the event's own (#7126).
            const eventWithYear = campaignNameEvent(effectiveBody.eventName.trim(), effectiveBody.eventYear);
            const retryBody = { ...effectiveBody, eventName: `${eventWithYear}-${Date.now().toString(36).slice(-4)}`, eventYear: undefined };
            const result = campaignType === 'search' ? await this.createSearchCampaign(retryBody) : await this.createDemandGenCampaign(retryBody);
            results.push(result);
            continue;
          } catch (retryError: unknown) {
            const detail = extractGadsErrorMessage(retryError);
            logger.error(undefined, 'campaign_create_type', typeStartTime, retryError as Error, { campaignType, detail });
            errors.push(`google-ads/${campaignType}: ${detail}`);
            continue;
          }
        }
        const detail = extractGadsErrorMessage(error);
        logger.error(undefined, 'campaign_create_type', typeStartTime, error as Error, { campaignType, detail });
        errors.push(`google-ads/${campaignType}: ${detail}`);
      }
    }
  }

  private async executeLinkedInDispatch(body: CampaignCreateRequest, results: LinkedInCampaignCreateResult[], errors: string[]): Promise<void> {
    const config = body.linkedInConfig!;
    try {
      const result = await executeLinkedInCampaignCreation(undefined, {
        ...config,
        eventName: config.eventName || body.eventName,
        eventSlug: config.eventSlug || body.eventSlug,
        registrationUrl: config.registrationUrl || body.registrationUrl,
        hsToken: config.hsToken || body.hsToken,
        startDate: config.startDate || body.startDate,
        endDate: config.endDate || body.endDate,
        project: config.project || body.project,
      });
      results.push(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown LinkedIn error';
      errors.push(`linkedin-ads: ${msg}`);
    }
  }

  private async executeRedditDispatch(body: CampaignCreateRequest, results: RedditCampaignCreateResult[], errors: string[]): Promise<void> {
    const config = body.redditConfig!;
    try {
      const result = await executeRedditCampaignCreation(undefined, {
        ...config,
        eventName: config.eventName || body.eventName,
        eventSlug: config.eventSlug || body.eventSlug,
        registrationUrl: config.registrationUrl || body.registrationUrl,
        hsToken: config.hsToken || body.hsToken,
        startDate: config.startDate || body.startDate,
        endDate: config.endDate || body.endDate,
        geoTargets: config.geoTargets?.length ? config.geoTargets : [body.countryCode],
        project: config.project || body.project,
      });
      results.push(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown Reddit error';
      errors.push(`reddit-ads: ${msg}`);
    }
  }

  private async executeMetaDispatch(body: CampaignCreateRequest, results: MetaCampaignCreateResult[], errors: string[]): Promise<void> {
    const config = body.metaConfig!;
    try {
      const result = await executeMetaCampaignCreation(undefined, {
        ...config,
        eventName: config.eventName || body.eventName,
        eventSlug: config.eventSlug || body.eventSlug,
        registrationUrl: config.registrationUrl || body.registrationUrl,
        hsToken: config.hsToken || body.hsToken,
        startDate: config.startDate || body.startDate,
        endDate: config.endDate || body.endDate,
        geoTargets: config.geoTargets?.length ? config.geoTargets : [body.countryCode],
        project: config.project || body.project,
      });
      results.push(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown Meta error';
      errors.push(`meta-ads: ${msg}`);
    }
  }

  private async createSearchCampaign(body: CampaignCreateRequest): Promise<CampaignCreateResult> {
    const steps: string[] = [];
    const customer = getCustomer();
    const { searchPct } = normalizeBudgetSplit(body.searchBudgetPct, body.campaignTypes);
    const budgetMicros = Math.round(body.budgetUsd * searchPct * 1_000_000);
    const campaignName = buildCampaignName(body, 'Search');

    // 1. Create budget
    const budgetResult = await customer.campaignBudgets.create([
      {
        name: `${campaignName} Budget ${Date.now()}`,
        amount_micros: budgetMicros,
        delivery_method: enums.BudgetDeliveryMethod.STANDARD,
        explicitly_shared: false,
      },
    ]);
    const budgetResource = budgetResult.results[0]?.resource_name;
    if (!budgetResource) throw new Error('Search budget creation returned no resource name');
    steps.push(`Created budget: $${(budgetMicros / 1_000_000).toFixed(2)}/day`);

    // 2. Create campaign
    const campaignResult = await customer.campaigns.create([
      {
        name: campaignName,
        advertising_channel_type: enums.AdvertisingChannelType.SEARCH,
        status: enums.CampaignStatus.PAUSED,
        campaign_budget: budgetResource,
        start_date_time: `${body.startDate} 00:00:00`,
        end_date_time: `${body.endDate} 23:59:59`,
        maximize_conversions: {},
        network_settings: {
          target_google_search: true,
          target_search_network: true,
          target_content_network: false,
        },
        // Presence only, as campaign-service pins it (LFXV2-3283): Google's own default is presence-or-interest,
        // which would reach people outside the targeted locations (#6557).
        geo_target_type_setting: { positive_geo_target_type: enums.PositiveGeoTargetType.PRESENCE },
        contains_eu_political_advertising: enums.EuPoliticalAdvertisingStatus.DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING,
      },
    ]);
    const campaignResource = campaignResult.results[0]?.resource_name;
    if (!campaignResource) throw new Error('Search campaign creation returned no resource name');
    const campaignId = campaignResource.split('/').pop() || '';
    steps.push(`Created campaign: ${campaignName}`);

    // 3. Geo targeting
    const geoOps = body.geoTargets
      .map((geo) => {
        const geoConstantId = GOOGLE_ADS_GEO_TARGET_MAP[geo.toUpperCase()];
        return geoConstantId ? { campaign: campaignResource, location: { geo_target_constant: `geoTargetConstants/${geoConstantId}` } } : null;
      })
      .filter((op): op is NonNullable<typeof op> => op !== null);

    if (geoOps.length > 0) {
      await customer.campaignCriteria.create(geoOps);
      steps.push(`Added ${geoOps.length} geo target(s)`);
    }

    // 4. Create ad group
    const adGroupResult = await customer.adGroups.create([
      {
        name: `${body.eventName} - Keywords`,
        campaign: campaignResource,
        type: enums.AdGroupType.SEARCH_STANDARD,
        status: enums.AdGroupStatus.ENABLED,
      },
    ]);
    const adGroupResource = adGroupResult.results[0]?.resource_name;
    if (!adGroupResource) throw new Error('Search ad group creation returned no resource name');
    steps.push('Created ad group');

    // 5. Add keywords
    const keywordOps = (body.keywords as CampaignKeyword[])
      .filter((kw) => kw.term.trim())
      .map((kw) => ({
        ad_group: adGroupResource,
        keyword: { text: kw.term, match_type: resolveMatchType(kw.matchType) },
        status: enums.AdGroupCriterionStatus.ENABLED,
      }));

    if (keywordOps.length > 0) {
      await customer.adGroupCriteria.create(keywordOps);
      steps.push(`Added ${keywordOps.length} keywords`);
    }

    // 6. Create RSA ad
    const finalUrl = buildFinalUrl(body, 'search');
    const headlines = body.headlines.filter((h) => h.trim()).slice(0, 15);
    const descriptions = body.descriptions.filter((d) => d.trim()).slice(0, 4);

    await customer.adGroupAds.create([
      {
        ad_group: adGroupResource,
        ad: {
          responsive_search_ad: {
            headlines: headlines.map((h, i) => ({
              text: h.slice(0, 30),
              pinned_field: i < 3 ? HEADLINE_PIN_FIELDS[i] : undefined,
            })),
            descriptions: descriptions.map((d) => ({ text: d.slice(0, 90) })),
          },
          final_urls: [finalUrl],
        },
        status: enums.AdGroupAdStatus.ENABLED,
      },
    ]);
    steps.push(`Created RSA ad with ${headlines.length} headlines, ${descriptions.length} descriptions`);

    return {
      platform: 'google-ads' as const,
      type: 'search',
      campaignName,
      campaignId,
      adGroupCount: 1,
      keywordCount: keywordOps.length,
      adCount: 1,
      campaignUrl: googleAdsCampaignUrl(campaignId),
      steps,
    };
  }

  private async createDemandGenCampaign(body: CampaignCreateRequest): Promise<CampaignCreateResult> {
    const steps: string[] = [];
    const customer = getCustomer();
    const { displayPct } = normalizeBudgetSplit(body.searchBudgetPct, body.campaignTypes);
    const budgetMicros = Math.round(body.budgetUsd * displayPct * 1_000_000);
    const campaignName = buildCampaignName(body, 'DemandGen');

    const budgetResult = await customer.campaignBudgets.create([
      {
        name: `${campaignName} Budget ${Date.now()}`,
        amount_micros: budgetMicros,
        delivery_method: enums.BudgetDeliveryMethod.STANDARD,
        explicitly_shared: false,
      },
    ]);
    const budgetResource = budgetResult.results[0]?.resource_name;
    if (!budgetResource) throw new Error('Demand Gen budget creation returned no resource name');
    steps.push(`Created budget: $${(budgetMicros / 1_000_000).toFixed(2)}/day`);

    const campaignResult = await customer.campaigns.create([
      {
        name: campaignName,
        advertising_channel_type: enums.AdvertisingChannelType.DEMAND_GEN,
        status: enums.CampaignStatus.PAUSED,
        campaign_budget: budgetResource,
        start_date_time: `${body.startDate} 00:00:00`,
        end_date_time: `${body.endDate} 23:59:59`,
        target_spend: {},
        // Presence only, as campaign-service pins it (LFXV2-3283): Google's own default is presence-or-interest,
        // which would reach people outside the targeted locations (#6557).
        geo_target_type_setting: { positive_geo_target_type: enums.PositiveGeoTargetType.PRESENCE },
        contains_eu_political_advertising: enums.EuPoliticalAdvertisingStatus.DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING,
      },
    ]);
    const campaignResource = campaignResult.results[0]?.resource_name;
    if (!campaignResource) throw new Error('Demand Gen campaign creation returned no resource name');
    const campaignId = campaignResource.split('/').pop() || '';
    steps.push(`Created Demand Gen campaign: ${campaignName}`);

    const adGroupResult = await customer.adGroups.create([
      {
        name: `${body.eventName} - Display`,
        campaign: campaignResource,
        status: enums.AdGroupStatus.ENABLED,
      },
    ]);
    const adGroupResource = adGroupResult.results[0]?.resource_name;
    if (!adGroupResource) throw new Error('Demand Gen ad group creation returned no resource name');
    steps.push('Created ad group');

    // Geo targeting at ad group level (Demand Gen doesn't support campaign-level location criteria)
    const geoOps = body.geoTargets
      .map((geo) => {
        const geoConstantId = GOOGLE_ADS_GEO_TARGET_MAP[geo.toUpperCase()];
        return geoConstantId ? { ad_group: adGroupResource, location: { geo_target_constant: `geoTargetConstants/${geoConstantId}` } } : null;
      })
      .filter((op): op is NonNullable<typeof op> => op !== null);

    if (geoOps.length > 0) {
      try {
        await customer.adGroupCriteria.create(geoOps);
        steps.push(`Added ${geoOps.length} geo target(s) at ad group level`);
      } catch {
        steps.push('Geo targeting skipped (configure manually in Google Ads UI)');
      }
    }

    steps.push('Demand Gen campaign created — upload images and publish in Google Ads UI');

    return {
      platform: 'google-ads' as const,
      type: 'demand-gen',
      campaignName,
      campaignId,
      adGroupCount: 1,
      keywordCount: 0,
      adCount: 0,
      campaignUrl: googleAdsCampaignUrl(campaignId),
      steps,
    };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Strips a ```json fence off a model response.
 */
function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  const firstNewline = trimmed.indexOf('\n');
  const inner = firstNewline !== -1 ? trimmed.slice(firstNewline + 1) : trimmed;
  const lastFence = inner.lastIndexOf('```');
  return (lastFence !== -1 ? inner.slice(0, lastFence) : inner).trim();
}

function resolveMatchType(matchType: string): number {
  const normalized = matchType.toLowerCase();
  if (normalized === 'exact') return enums.KeywordMatchType.EXACT;
  if (normalized === 'phrase') return enums.KeywordMatchType.PHRASE;
  return enums.KeywordMatchType.BROAD;
}

const HEADLINE_PIN_FIELDS = [enums.ServedAssetFieldType.HEADLINE_1, enums.ServedAssetFieldType.HEADLINE_2, enums.ServedAssetFieldType.HEADLINE_3];

function normalizeBudgetSplit(searchBudgetPct: number, campaignTypes: string[]): { searchPct: number; displayPct: number } {
  const hasSearch = campaignTypes.includes('search');
  const hasDisplay = campaignTypes.includes('demand-gen');
  if (hasSearch && !hasDisplay) return { searchPct: 1, displayPct: 0 };
  if (!hasSearch && hasDisplay) return { searchPct: 0, displayPct: 1 };
  const raw = Math.max(0, Math.min(100, searchBudgetPct)) / 100;
  return { searchPct: raw, displayPct: 1 - raw };
}

/**
 * The first copy block under one of `keys`, top-level before the older nesting under `platforms`, the order the
 * Implement tab's seed reads them in. `undefined` when none is an object.
 */
function firstCopyBlock(obj: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> | undefined {
  const nested = obj['platforms'] as Record<string, unknown> | undefined;
  for (const source of [obj, nested]) {
    for (const key of keys) {
      const found = source?.[key];
      if (found !== null && typeof found === 'object' && !Array.isArray(found)) return found as Record<string, unknown>;
    }
  }
  return undefined;
}

/**
 * Send the generated Google lines that break the paid-media reviewer's ad copy rules (#6995, A6) back to the model to be
 * rewritten (#7096), instead of only being dropped by {@link truncateAdCopy}'s rule check. Runs after
 * {@link rewriteGoogleDescriptions}, so a shortened description is checked too, and before the fitting.
 *
 * Up to {@link GOOGLE_COPY_RULE_REWRITE_ATTEMPTS} calls (#7145): an accepted rewrite lands between rounds, so each later
 * call carries only the lines that still break a rule, and an answer that cannot be read is tried again. A call that
 * fails, or an aborted request, ends the rounds.
 *
 * Event briefs only, as the rule check is: a course's copy may offer a bundle discount. Only the blocks the Implement tab
 * seeds from are read: the Search block, and the Demand Gen block (`google_display`, or the older `demand_gen`). A rewrite
 * is kept only when {@link acceptedGoogleCopyRuleRewrites} keeps it; any other line is dropped by the rule check as
 * before. When nothing breaks a rule no call is made; when the call fails or its answer cannot be read, the copy stays as
 * it was.
 */
async function rewriteGoogleCopyRuleBreaks(
  req: Request,
  structured: Record<string, unknown>,
  event: GoogleBriefEventFacts | undefined,
  programType: CampaignProgramType | undefined,
  signal: AbortSignal
): Promise<void> {
  if (programType === 'education') return;
  const facts = event ?? {};
  // The model's own blocks, so an accepted rewrite lands in the copy the brief returns.
  const blocks = { search: firstCopyBlock(structured, ['google_search']), demandGen: firstCopyBlock(structured, ['google_display', 'demand_gen']) };
  for (let attempt = 1; attempt <= GOOGLE_COPY_RULE_REWRITE_ATTEMPTS; attempt++) {
    const targets = googleCopyRuleRewriteTargets(blocks, facts);
    if (targets.length === 0 || signal.aborted) return;
    if (!(await rewriteGoogleCopyRuleBreaksOnce(req, targets, blocks, facts, attempt, signal))) return;
  }
}

/**
 * One round of {@link rewriteGoogleCopyRuleBreaks}: one call for `targets`, with every accepted rewrite written into
 * `blocks`. `false` when the call failed, so no further round is worth making; `true` otherwise, an unreadable answer
 * included.
 */
async function rewriteGoogleCopyRuleBreaksOnce(
  req: Request,
  targets: GoogleCopyRuleRewriteTarget[],
  blocks: GoogleCopyRuleRewriteBlocks,
  facts: Partial<GoogleBriefEventFacts>,
  attempt: number,
  signal: AbortSignal
): Promise<boolean> {
  let reply: string;
  try {
    const { system, user } = googleCopyRuleRewritePrompt(targets, facts);
    reply = await aiChat(system, user, signal, GOOGLE_COPY_RULE_REWRITE_MAX_TOKENS);
  } catch (error) {
    if (!signal.aborted) {
      logger.warning(req, 'campaign_brief_copy_rule_rewrite', 'Google copy rule rewrite failed, leaving the rule check to drop the lines', {
        err: error,
        lines: targets.length,
        attempt,
      });
    }
    return false;
  }
  // Parsed apart from the call, and logged without the error: a JSON.parse error quotes part of the answer, which is copy.
  let answer: unknown;
  try {
    answer = JSON.parse(stripJsonFences(reply));
  } catch {
    logger.warning(
      req,
      'campaign_brief_copy_rule_rewrite',
      'Google copy rule rewrite answer was not JSON; a line still breaking a rule is tried again or dropped by the rule check',
      {
        lines: targets.length,
        attempt,
      }
    );
    return true;
  }
  for (const rewrite of acceptedGoogleCopyRuleRewrites(targets, answer, blocks, facts)) {
    const lines = blocks[rewrite.list]?.[rewrite.field];
    if (Array.isArray(lines)) lines[rewrite.index] = rewrite.text;
  }
  return true;
}

/**
 * Send the generated Google descriptions that run past their limit back to the model once, in one call, to be rewritten
 * as one sentence of 80 to 88 characters (#7088, the paid-media reviewer's span).
 * Runs before {@link truncateAdCopy}, so a rewrite is fitted and held to the copy rules like any other line.
 *
 * Only the blocks the Implement tab seeds from are read: the Search block, and the Demand Gen block (`google_display`,
 * or the older `demand_gen`). A rewrite is kept only when it fits the limit and ends as a full sentence
 * ({@link acceptedGoogleDescriptionRewrites}). When nothing needs it no call is made; when the call fails or its answer
 * cannot be read, the generated lines stay as they are and the fitting handles them as before.
 */
async function rewriteGoogleDescriptions(req: Request, structured: Record<string, unknown>, signal: AbortSignal): Promise<void> {
  const widths = GENERATED_GOOGLE_COPY_WIDTHS;
  // The model's own arrays, so an accepted rewrite lands in the copy the brief returns.
  const linesOf = (block: Record<string, unknown> | undefined): unknown[] | undefined => {
    const lines = block?.['descriptions'];
    return Array.isArray(lines) ? lines : undefined;
  };
  const lines = {
    search: linesOf(firstCopyBlock(structured, ['google_search'])),
    demandGen: linesOf(firstCopyBlock(structured, ['google_display', 'demand_gen'])),
  };
  const list = (found: unknown[] | undefined, maxWidth: number): GoogleDescriptionRewriteList | undefined => (found ? { lines: found, maxWidth } : undefined);
  const targets = googleDescriptionsToRewrite(
    { search: list(lines.search, widths.searchDescription), demandGen: list(lines.demandGen, widths.demandGenDescription) },
    widths.shortDescription
  );
  if (targets.length === 0) return;

  let reply: string;
  try {
    const { system, user } = googleDescriptionRewritePrompt(targets);
    reply = await aiChat(system, user, signal, GOOGLE_DESCRIPTION_REWRITE_MAX_TOKENS);
  } catch (error) {
    if (signal.aborted) return;
    logger.warning(req, 'campaign_brief_description_rewrite', 'Google description rewrite failed, keeping the generated lines', {
      err: error,
      lines: targets.length,
    });
    return;
  }
  // Parsed apart from the call, and logged without the error: a JSON.parse error quotes part of the answer, which is copy.
  let answer: unknown;
  try {
    answer = JSON.parse(stripJsonFences(reply));
  } catch {
    logger.warning(req, 'campaign_brief_description_rewrite', 'Google description rewrite answer was not JSON, keeping the generated lines', {
      lines: targets.length,
    });
    return;
  }
  for (const rewrite of acceptedGoogleDescriptionRewrites(targets, answer)) {
    const found = lines[rewrite.list];
    if (found) found[rewrite.index] = rewrite.text;
  }
}

/**
 * Send the generated Reddit headlines whose first sentence runs past {@link REDDIT_GENERATED_HEADLINE_MAX_CHARS} back to
 * the model once, in one call, to be rewritten as one sentence that fits (#7476). `checkRedditGeneratedVariants` leaves
 * such a headline out rather than ship a word-cut fragment, so without this a brief whose every headline was one long
 * sentence came back with no Reddit copy. Runs before {@link truncateAdCopy}, so a rewrite gets the same date and
 * event-name checks as any other headline.
 *
 * Every `reddit_promoted` block is read, top-level and the older nesting under `platforms`, as `truncateAdCopy` reads them.
 * A rewrite is kept only when it fits and ends as a full sentence ({@link acceptedRedditHeadlineRewrites}). When nothing
 * needs it no call is made; when the call fails or its answer cannot be read, the headlines stay as they are and the
 * check leaves them out as before. The counts are logged, never the copy, so an empty Reddit list can be told apart:
 * the model wrote none, or every headline was too long and the rewrite did not save it.
 */
async function rewriteRedditHeadlines(req: Request, structured: Record<string, unknown>, signal: AbortSignal): Promise<void> {
  const nested = structured['platforms'];
  const sources = [structured, nested !== null && typeof nested === 'object' && !Array.isArray(nested) ? (nested as Record<string, unknown>) : undefined];
  // The model's own arrays, so an accepted rewrite lands in the copy the brief returns.
  const variantLists = sources.flatMap((source) => {
    const block = source?.['reddit_promoted'];
    const variants = block !== null && typeof block === 'object' && !Array.isArray(block) ? (block as Record<string, unknown>)['variants'] : undefined;
    return Array.isArray(variants) ? [variants] : [];
  });
  for (const variants of variantLists) {
    const targets = redditHeadlinesToRewrite(variants);
    if (targets.length === 0) continue;

    let reply: string;
    try {
      const { system, user } = redditHeadlineRewritePrompt(targets);
      reply = await aiChat(system, user, signal, REDDIT_HEADLINE_REWRITE_MAX_TOKENS);
    } catch (error) {
      if (signal.aborted) return;
      logger.warning(req, 'campaign_brief_reddit_headline_rewrite', 'Reddit headline rewrite failed, keeping the generated headlines', {
        err: error,
        variants: variants.length,
        overLimit: targets.length,
      });
      continue;
    }
    // Parsed apart from the call, and logged without the error: a JSON.parse error quotes part of the answer, which is copy.
    let answer: unknown;
    try {
      answer = JSON.parse(stripJsonFences(reply));
    } catch {
      logger.warning(req, 'campaign_brief_reddit_headline_rewrite', 'Reddit headline rewrite answer was not JSON, keeping the generated headlines', {
        variants: variants.length,
        overLimit: targets.length,
      });
      continue;
    }
    const accepted = acceptedRedditHeadlineRewrites(targets, answer);
    for (const rewrite of accepted) {
      variants[rewrite.index] = { ...(variants[rewrite.index] as Record<string, unknown>), headline: rewrite.text };
    }
    logger.info(req, 'campaign_brief_reddit_headline_rewrite', 'Rewrote generated Reddit headlines whose first sentence ran past the limit', {
      variants: variants.length,
      overLimit: targets.length,
      rewritten: accepted.length,
    });
  }
}

/**
 * The drafted sitelinks with two description lines each (#7093), written in one model call from each sitelink's label
 * and page path and the event's name, city and dates. The paid-media reviewer's ad copy rules (#6995, A6) give every sitelink two lines of up to 35.
 * A sitelink keeps a pair only when both lines pass {@link describedGoogleSitelinks}; when the call fails or its answer
 * cannot be read, the sitelinks are returned without descriptions, as they were drafted.
 */
async function describeSitelinks(
  req: Request,
  sitelinks: CampaignSitelink[],
  eventDetails: Record<string, unknown> | null,
  programType: CampaignProgramType | undefined,
  signal: AbortSignal
): Promise<CampaignSitelink[]> {
  const event = googleBriefEventFacts(eventDetails);
  let reply: string;
  try {
    const { system, user } = googleSitelinkDescriptionPrompt(sitelinks, event, programType);
    reply = await aiChat(system, user, signal, GOOGLE_SITELINK_DESCRIPTION_MAX_TOKENS);
  } catch (error) {
    if (!signal.aborted) {
      logger.warning(req, 'campaign_brief_sitelink_descriptions', 'Sitelink description generation failed, keeping the sitelinks without', {
        err: error,
        sitelinks: sitelinks.length,
      });
    }
    return sitelinks;
  }
  // Parsed apart from the call, and logged without the error: a JSON.parse error quotes part of the answer, which is copy.
  try {
    return describedGoogleSitelinks(sitelinks, JSON.parse(stripJsonFences(reply)), event);
  } catch {
    logger.warning(req, 'campaign_brief_sitelink_descriptions', 'Sitelink description answer was not JSON, keeping the sitelinks without', {
      sitelinks: sitelinks.length,
    });
    return sitelinks;
  }
}

/**
 * Hold the model's ad copy to each platform's limits, in place, on the generate and refine paths.
 *
 * Every line over its limit is cut at the last whole word that fits, never mid-word, and loses any
 * dangling "&", comma or connective word ({@link fitAdCopyToWidth}, #5378); a line left empty is
 * dropped. A Google description is cut further, back to its last whole sentence when it holds one, so
 * it never ends on the first word of the next (#6679 B2, {@link fitGoogleDescription}); one holding no whole sentence
 * to cut back to is dropped while its ad keeps the minimum it needs (#6794, {@link fitGoogleDescriptions}). Google lines are measured by Google's display width ({@link googleAdsTextWeight}, CJK and
 * full-width characters count double), the width the Implement tab and campaign-service judge them
 * by, so a Japanese line is not passed through at twice its allowance only to be dropped by the seed.
 * LinkedIn, Reddit and Meta keep the UTF-16 count `slice` used before, and their variants get the same sentence, date
 * and event-name checks ({@link checkSocialAdVariants}, #6860): a field is cut back to its last whole sentence, a day
 * the event does not run on is taken out, a variant that needed either is dropped while a better one remains, and
 * every variant names the event. X's tweets get them too, and lose any variant X's own count refuses (#7017).
 *
 * The Google copy then gets one description short enough for Performance Max when a line can be cut back to whole
 * sentences that fit ({@link ensureShortGoogleDescription}, #5494, #6850); otherwise the Implement tab asks for one. The older nesting under `platforms`, and the older
 * `demand_gen` key, are held to the same limits. The Google targeting fields (`recommended_audience`, `assets_note`),
 * in the Search block or in the Demand Gen block of a Demand Gen-only brief (#6901), are bounded too ({@link normalizeGoogleBriefTargetingFields}, #6560), so the
 * brief saves what the Plan tab's Targeting block shows. Similar-audience segments are dropped (B8), and with the
 * event's country the suggested countries are held to the venue's region (B4, #6734).
 *
 * With the event's facts, the Google copy is then checked against them (#6679, Google Ads reviewer
 * round 2). Lines naming a day the event does not run on are dropped, or the date
 * is taken out where dropping would leave fewer lines than Google needs (B10). Demand Gen headlines
 * lose any that are only a place and a date, gain the event's name when none carries it, and are
 * filled from the Search headlines that pass (B3, {@link checkDemandGenHeadlines}).
 *
 * Before any of that, an event brief's Google copy is held to the reviewer's hard-fail rules (#6995, A6,
 * {@link holdGoogleLinesToCopyRules}): a line that breaks one is dropped, whatever that leaves. A course brief is not
 * (`programType` 'education'): its copy may offer a bundle discount.
 *
 * The business name is kept when it fits Google's 25 and never cut at a word: one too wide, or one the rules drop, is
 * replaced by `foundationBusinessName` ({@link googleFoundationBusinessName}, #7401), or left empty without one. A
 * Search-only plan has no Demand Gen block to carry it, so its Search block does.
 */
export function truncateAdCopy(
  obj: Record<string, unknown>,
  event?: GoogleBriefEventFacts,
  programType?: CampaignProgramType,
  foundationBusinessName = ''
): void {
  const googleWidth = (char: string): number => googleAdsTextWeight(char);
  const days = parseGoogleEventDayRange(event?.dates);
  // Fitted, then checked against the event's dates and chosen so each ad keeps its minimum, in one pass (B2, B10, #6794).
  const fitDescriptions = (arr: unknown[], max: number, min: number): string[] =>
    fitGoogleDescriptions(arr, { maxWidth: max, minLines: min, charWidth: googleWidth, eventDays: days });
  const onEventDates = (rec: Record<string, unknown>, key: string, min: number): void => {
    if (Array.isArray(rec[key])) rec[key] = checkGoogleLinesAgainstEventDates(rec[key] as string[], days, min);
  };
  const fitLines = (arr: unknown[], max: number, charWidth?: (char: string) => number): string[] =>
    arr
      .filter((line): line is string => typeof line === 'string')
      .map((line) => fitAdCopyToWidth(line, max, charWidth))
      .filter((line) => line !== '');

  const nested = obj['platforms'] as Record<string, unknown> | undefined;
  const pick = (...keys: string[]): Record<string, unknown> | undefined => firstCopyBlock(obj, keys);
  // Every copy object the brief can hold, top-level and nested alike; a brief holds one shape, and
  // the seed reads the same keys in the same order (`generatedCopy` in the Implement tab).
  const all = (...keys: string[]): Record<string, unknown>[] =>
    [obj, nested].flatMap((source) =>
      keys.map((key) => source?.[key]).filter((found): found is Record<string, unknown> => found !== null && typeof found === 'object' && !Array.isArray(found))
    );

  // The paid-media reviewer's hard-fail rules run first (#6995, A6), so a line that breaks one is never fitted or
  // counted toward an ad's minimum: urgency or scholarship framing, another event's name, city or year, the Linux
  // Foundation in a project's event copy. Em dashes, bars and pipes become commas.
  // Event briefs only: a course's copy may offer a bundle discount.
  const eventRules = programType !== 'education';
  const facts = event ?? {};
  const holdToCopyRules = (copy: Record<string, unknown>): void => {
    for (const key of ['headlines', 'long_headlines', 'descriptions']) {
      if (Array.isArray(copy[key])) copy[key] = holdGoogleLinesToCopyRules(copy[key] as unknown[], facts);
    }
    if (typeof copy['business_name'] === 'string') {
      const [kept] = holdGoogleLinesToCopyRules([copy['business_name']], facts);
      copy['business_name'] = typeof kept === 'string' ? kept : '';
    }
  };
  for (const copy of eventRules ? all('google_search', 'google_display', 'demand_gen') : []) holdToCopyRules(copy);
  // A registration-oriented button on the Demand Gen and Display ads, never a generic "Learn More", and set even when
  // the model left it out (#7079). Search copy has no button.
  for (const copy of eventRules ? all('google_display', 'demand_gen') : []) copy['call_to_action'] = googleEventCallToAction(copy['call_to_action']);

  const widths = GENERATED_GOOGLE_COPY_WIDTHS;
  // The business name (#7401): the model's when it fits, never cut at a word, otherwise the foundation's. The
  // foundation's is held to the same rules, so a project's event never falls back to "Linux Foundation".
  const [ruledFoundationName] = eventRules ? holdGoogleLinesToCopyRules([foundationBusinessName], facts) : [foundationBusinessName];
  const fallbackBusinessName = googleBusinessNameWithin(ruledFoundationName, '', widths.businessName);
  const fitBusinessName = (rec: Record<string, unknown>): void => {
    if (typeof rec['business_name'] === 'string' || fallbackBusinessName !== '') {
      rec['business_name'] = googleBusinessNameWithin(rec['business_name'], fallbackBusinessName, widths.businessName);
    }
  };
  for (const gs of all('google_search')) {
    normalizeGoogleBriefTargetingFields(gs, event?.countryCode);
    if (Array.isArray(gs['headlines'])) gs['headlines'] = fitLines(gs['headlines'], widths.searchHeadline, googleWidth);
    if (Array.isArray(gs['descriptions']))
      gs['descriptions'] = fitDescriptions(gs['descriptions'], widths.searchDescription, GOOGLE_SEARCH_AD_MIN_LINES.descriptions);
    onEventDates(gs, 'headlines', GOOGLE_SEARCH_AD_MIN_LINES.headlines);
  }
  const pickedSearchHeadlines = pick('google_search')?.['headlines'];
  const searchHeadlines = Array.isArray(pickedSearchHeadlines) ? pickedSearchHeadlines.filter((line): line is string => typeof line === 'string') : [];
  for (const gd of all('google_display', 'demand_gen')) {
    // A Demand Gen-only brief carries its targeting here (#6901); with no targeting fields this changes nothing.
    normalizeGoogleBriefTargetingFields(gd, event?.countryCode);
    if (Array.isArray(gd['headlines'])) gd['headlines'] = fitLines(gd['headlines'], widths.demandGenHeadline, googleWidth);
    if (Array.isArray(gd['descriptions']))
      gd['descriptions'] = fitDescriptions(gd['descriptions'], widths.demandGenDescription, GOOGLE_DEMAND_GEN_IMAGE_AD_LINES.minDescriptions);
    fitBusinessName(gd);
    // The brief's long headlines (#7041, #7086): they seed Performance Max's long headlines, and the display ad takes the
    // first. None is required: Performance Max falls back to the Demand Gen headlines, the display ad to the event's facts.
    // Capped after the date check, so a line it drops leaves room for the next.
    if (Array.isArray(gd['long_headlines'])) gd['long_headlines'] = fitLines(gd['long_headlines'], widths.displayLongHeadline, googleWidth);
    onEventDates(gd, 'long_headlines', 0);
    if (Array.isArray(gd['long_headlines'])) gd['long_headlines'] = gd['long_headlines'].slice(0, GOOGLE_BRIEF_LONG_HEADLINE_COUNT);
    onEventDates(gd, 'headlines', GOOGLE_DEMAND_GEN_IMAGE_AD_LINES.minHeadlines);
    if (event && Array.isArray(gd['headlines'])) {
      gd['headlines'] = checkDemandGenHeadlines(gd['headlines'] as string[], searchHeadlines, event, {
        max: GOOGLE_DEMAND_GEN_IMAGE_AD_LINES.maxHeadlines,
        maxWidth: widths.demandGenHeadline,
        charWidth: googleWidth,
      });
    }
  }
  ensureShortGoogleDescription(pick('google_search'), pick('google_display', 'demand_gen'));

  // The date repair and the Demand Gen check change lines after the first pass: the date repair can leave
  // "Register Early" behind, and the check can add an event name with an em dash. So every Google line is held to the
  // rules once more, and the headlines fitted again, since a comma can be wider than the em dash it replaces. No later step
  // adds text to a description, so their sentence-aware fit stands (#6995).
  if (eventRules) {
    for (const gs of all('google_search')) {
      holdToCopyRules(gs);
      if (Array.isArray(gs['headlines'])) gs['headlines'] = fitLines(gs['headlines'], widths.searchHeadline, googleWidth);
    }
    for (const gd of all('google_display', 'demand_gen')) {
      holdToCopyRules(gd);
      if (Array.isArray(gd['headlines'])) gd['headlines'] = fitLines(gd['headlines'], widths.demandGenHeadline, googleWidth);
      if (Array.isArray(gd['long_headlines'])) gd['long_headlines'] = fitLines(gd['long_headlines'], widths.displayLongHeadline, googleWidth);
      fitBusinessName(gd);
    }
  }
  // A Search-only plan has no Demand Gen block to carry the business name, so the Search block carries the foundation's
  // (#7401): the Implement tab seeds the Search, Display and Performance Max business names from it, and Create no
  // longer waits on a blank one. Never a Demand Gen block, which would plan Demand Gen copy the operator did not ask for.
  // Fitted like the Demand Gen name, not only filled when missing: a refine sends the saved Search block back to the
  // model, which can return its name rewritten or too wide.
  const searchCopy = pick('google_search');
  // The rules above have already run on it (holdToCopyRules covers the business name).
  if (searchCopy && !pick('google_display', 'demand_gen')) fitBusinessName(searchCopy);

  // The same sentence, date and event-name checks for the other platforms' variants (#6860).
  const checkVariants = (copy: Record<string, unknown>, fields: SocialAdCopyField[]): void => {
    if (Array.isArray(copy['variants'])) copy['variants'] = checkSocialAdVariants(copy['variants'], { fields, minVariants: SOCIAL_AD_MIN_VARIANTS, event });
  };
  for (const li of all('linkedin_sponsored')) {
    checkVariants(li, [
      { key: 'headline', maxWidth: LINKEDIN_CHAR_LIMITS.headline, required: true },
      { key: 'intro_text', maxWidth: LINKEDIN_CHAR_LIMITS.introText, required: true },
    ]);
  }
  for (const rd of all('reddit_promoted')) {
    if (Array.isArray(rd['variants'])) rd['variants'] = checkRedditGeneratedVariants(rd['variants'], event);
  }
  for (const ma of all('meta_ads')) {
    checkVariants(ma, [
      { key: 'headline', maxWidth: META_CHAR_LIMITS.headline, required: true },
      { key: 'primary_text', maxWidth: META_CHAR_LIMITS.primaryText, required: true },
      { key: 'description', maxWidth: META_CHAR_LIMITS.description, required: false },
    ]);
  }
  // X's tweets on the same checks, then X's own count (#7017): a tweet X would refuse is never seeded.
  for (const tw of all('x_promoted')) {
    if (Array.isArray(tw['variants'])) tw['variants'] = checkTwitterTweetVariants(tw['variants'], event);
  }
}

/**
 * Give the brief's Google copy a description of `GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH` or fewer by Google's
 * display width (#5494) when one can be had without cutting a line mid-phrase (#6850), so the Performance Max seed has
 * one to pick for Google's short slot.
 *
 * The prompt asks for one; this is the net for when the model does not write it. {@link googleShortDescriptionCut} picks
 * the line, Demand Gen first (#7143), and the cut back to its last whole sentence replaces it in place, so neither list grows past the
 * count its ad accepts. When no line has a whole sentence that fits, nothing changes: a word cut would also reach the
 * Search or Demand Gen ad, and the Implement tab's Performance Max check asks for a short line instead.
 */
export function ensureShortGoogleDescription(search: Record<string, unknown> | undefined, demandGen: Record<string, unknown> | undefined): void {
  const listOf = (copy: Record<string, unknown> | undefined): unknown[] | null =>
    Array.isArray(copy?.['descriptions']) ? (copy['descriptions'] as unknown[]) : null;
  const searchLines = listOf(search);
  const demandGenLines = listOf(demandGen);
  const cut = googleShortDescriptionCut(searchLines ?? [], demandGenLines ?? [], GENERATED_GOOGLE_COPY_WIDTHS.shortDescription, (char) =>
    googleAdsTextWeight(char)
  );
  const target = cut?.list === 'search' ? searchLines : demandGenLines;
  if (cut && target) target[cut.index] = cut.text;
}

function extractEventNameFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname.replace(/\/$/, '');
    const slug = pathname.split('/').pop() || '';
    return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  } catch {
    return '';
  }
}

/**
 * Does this platform contribute an ad-copy KEY to the generated brief?
 *
 * `microsoft-ads` does NOT (LFXV2-3312), and it is the only paid platform that does not: its
 * dispatcher auto-composes a responsive search ad upstream, so the generator writes no copy for
 * it. The one brief-derived input it consumes is the KEYWORD list, which is produced by a separate
 * stage.
 *
 * This exists so the copy stage can be SKIPPED for a selection that contributes no keys. Without
 * that skip a Microsoft-only brief asked the model for "a JSON object with keys " — an empty
 * schema — and, worse, a failure of that pointless call `return`s from the stream BEFORE keyword
 * generation, so the one stage Microsoft actually needs never ran.
 *
 * `twitter-ads` DOES (#7017): its `x_promoted` tweets seed the Implement tab's tweet, which an
 * operator can still overwrite.
 *
 * Deliberately a predicate rather than a second list of keys: `buildCopyPrompt` and
 * `buildRefinePrompt` each build their own key list, and a third copy here could disagree with
 * both. Anything that is not Microsoft contributes copy today, so the rule is stated that way
 * and a new copy-less platform is a one-line change here.
 */
function contributesAdCopy(platform: string): boolean {
  return platform !== 'microsoft-ads';
}

function buildCopyPrompt(body: CampaignBriefRequest, eventDetails: Record<string, unknown> | null, googleTypes: readonly GoogleBriefCampaignType[]): string {
  // No email branch: only the GENERATE path reaches this function, and it skips the whole ad-copy
  // block for email before calling it. (Refine builds its prompt with `buildRefinePrompt`, not
  // this one, and refuses email earlier still — an earlier version of this comment said "the two
  // ad-copy paths", which named the wrong function for half of the claim.)
  const platforms = body.platforms?.length ? body.platforms : ['google-ads'];
  const includeGoogle = platforms.includes('google-ads');
  const includeLinkedIn = platforms.includes('linkedin-ads');
  const includeReddit = platforms.includes('reddit-ads');
  const includeMeta = platforms.includes('meta-ads');
  const includeX = platforms.includes('twitter-ads');

  const requestedKeys: string[] = [];
  if (includeGoogle) requestedKeys.push(...googleBriefCopyKeys(googleTypes));
  if (includeLinkedIn) requestedKeys.push('linkedin_sponsored');
  if (includeReddit) requestedKeys.push('reddit_promoted');
  if (includeMeta) requestedKeys.push('meta_ads');
  if (includeX) requestedKeys.push('x_promoted');

  const extraParts: string[] = [];
  if (body.campaignGoal) extraParts.push(`Campaign Goal: ${body.campaignGoal}`);
  if (body.targetAudience) extraParts.push(`Target Audience: ${body.targetAudience}`);
  if (body.valueProp) extraParts.push(`Key Value Prop / Offer: ${body.valueProp}`);
  if (body.totalBudget) extraParts.push(`Total Campaign Budget: $${body.totalBudget}`);
  const extraBlock = extraParts.length > 0 ? `\n\nADDITIONAL CAMPAIGN CONTEXT:\n${extraParts.join('\n')}` : '';

  const platformInstruction = `REQUESTED PLATFORMS: ${requestedKeys.join(', ')}\n\nReturn a JSON object with keys ${requestedKeys.map((k) => `"${k}"`).join(' and ')} following the schema in the system prompt.`;

  const serializedPreviousCopy = body.previousCopy ? JSON.stringify(body.previousCopy, null, 2).slice(0, 10_000) : '';
  const refinementBlock =
    body.refineFeedback && body.previousCopy
      ? `\n\nREFINEMENT REQUEST — do not generate from scratch. Revise the previous copy below based on the user's feedback.\n\nUSER FEEDBACK:\n${body.refineFeedback}\n\nPREVIOUS COPY:\n${serializedPreviousCopy}`
      : '';

  const isEducation = body.programType === 'education';
  const contentLabel = isEducation ? 'training/certification program' : 'event';
  const ctaVerb = isEducation ? 'Enroll Now' : 'Register Now';

  if (eventDetails) {
    const e = eventDetails;
    const themes = Array.isArray(e['themes']) ? (e['themes'] as string[]).join(', ') : '';
    const speakers = Array.isArray(e['speakers']) ? (e['speakers'] as string[]).slice(0, 5).join(', ') : '';
    const educationNote = isEducation
      ? `\n\nEDUCATION CAMPAIGN NOTES:\n- This is a training/certification campaign, NOT an event. Do not reference venues, travel, or in-person attendance.\n- Focus on career advancement, skill-building, and certification value.\n- Primary CTA should be "${ctaVerb}" or "Start Learning" — never "Register Now" or "Join Us in [City]".\n- Highlight self-paced learning, exam prep, industry recognition, and bundle discounts where relevant.\n- Sitelink ideas: course curriculum, exam details, certification paths, student testimonials, pricing/bundles.`
      : '';
    return `Generate ad copy for this LF ${contentLabel} across the requested platforms.

${isEducation ? 'COURSE' : 'EVENT'} DATA:
Name: ${e['name'] || ''}
${isEducation ? 'Duration' : 'Dates'}: ${e['dates'] || ''}
${isEducation ? '' : `City: ${e['city'] || ''}\nCountry: ${e['country_code'] || ''}\n`}Audience: ${e['audience'] || ''}
Themes: ${themes}
${isEducation ? 'Enrollment' : 'Registration'} URL: ${e['registration_url'] || body.url}
${isEducation ? '' : `Speakers: ${speakers}\nFormat: ${e['format_notes'] || ''}\n`}${extraBlock}${educationNote}${refinementBlock}

${platformInstruction}`;
  }

  return `Generate ad copy for this ${contentLabel}: ${body.url}${extraBlock}${refinementBlock}

${platformInstruction}`;
}

/** Hoisted out of {@link buildSitelinksFromPage}'s loop — one encoder for the whole module, not one per row. */
const SITELINK_URL_ENCODER = new TextEncoder();

/**
 * The page links that become sitelinks, each with the label it is given, keyed by program type.
 *
 * `registration_url` is deliberately NOT here on either program. It is the ad's own final URL, so a
 * sitelink built from it would offer the operator a second control pointing where the headline
 * already points — paying for the same destination twice in the same ad and crowding out a link
 * that goes somewhere new. The entries below are the ones that add a destination.
 *
 * The two tables exist because the extraction prompts fill the SAME keys with different pages.
 * {@link EDUCATION_EXTRACTION_PROMPT} defines `agenda_url` as the syllabus/course-outline page and
 * `venue_url` as the training-location/delivery-details page, so an event's wording — "View the
 * Agenda", "Venue & Travel" — would label an online course's delivery page as a place to travel to.
 * That is the failure this table's own guarantee below rules out, and it would reach public ad copy
 * through an Implementation editor the operator opens pre-filled. {@link buildCalloutPrompt}
 * already branches on the same program type; this table was the half that did not.
 *
 * Education carries only the two keys its prompt can answer — it pins `cfp_url` and
 * `sponsorship_url` to null, and a course has neither. A key added to that prompt later needs its
 * label added here too, or the link is silently dropped rather than mislabelled, which is the safer
 * way round.
 *
 * Labels are fixed strings rather than model output, so no sitelink can be labelled something the
 * page does not support. Each is well inside {@link GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES}; the
 * builder bounds them anyway rather than trusting this table to stay that way.
 */
const SITELINK_SOURCES_EVENTS: readonly { key: string; text: string }[] = [
  // Only pages that serve someone deciding to attend (#6736, Google Ads reviewer B7): no call for
  // papers and no sponsorship page, which 15 of 15 briefs led with. `cfp_url` and `sponsorship_url`
  // are still extracted for the event details; they are just not sitelinks. Each source is verified
  // against the page, so one the page does not link is left out, and seven sources give the six
  // Google wants for a good ad strength more often ({@link GOOGLE_BRIEF_SITELINK_COUNT}).
  { key: 'agenda_url', text: 'View the Agenda' },
  { key: 'speakers_url', text: 'Featured Speakers' },
  { key: 'venue_url', text: 'Venue & Travel' },
  { key: 'attend_url', text: 'Why Attend' },
  { key: 'pricing_url', text: 'Registration Fees' },
  { key: 'colocated_url', text: 'Co-located Events' },
  { key: 'faq_url', text: 'Event FAQ' },
];

const SITELINK_SOURCES_EDUCATION: readonly { key: string; text: string }[] = [
  { key: 'agenda_url', text: 'Course Outline' },
  { key: 'venue_url', text: 'Training Details' },
];

/**
 * One page's key for comparing two sitelink destinations (#6512): the URL without its fragment or a
 * trailing slash, host lowercased. `''` for anything that does not parse.
 */
function sitelinkDestinationKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`;
  } catch {
    return '';
  }
}

/**
 * Build sitelinks from the scraped page's own verified links.
 *
 * Labels come from {@link SITELINK_SOURCES_EVENTS} or {@link SITELINK_SOURCES_EDUCATION} according
 * to `programType`, because the two extraction prompts fill the same keys with different pages.
 *
 * Destinations are emitted UNTAGGED, unlike the ad's own final URL from {@link buildFinalUrl} in
 * this same file. campaign-service tags every sitelink itself at dispatch, and a URL that arrived
 * pre-tagged would keep its own `utm_campaign` through that step — attributing the click to
 * whichever campaign first seeded the link rather than the one that served it. The reasoning is
 * recorded on `CampaignBriefOutput.googleSitelinks` as well; it is repeated here because this is
 * the function that makes the choice, two screens from the one that does the opposite.
 *
 * Deterministic and model-free on purpose. The destinations come from {@link verifyPageLink}, which
 * refuses any URL the scraped page does not actually carry, so this cannot produce a sitelink
 * pointing at a composed `/schedule/` that 404s — the failure the extraction prompt's URL rule
 * already exists to prevent, reproduced here rather than re-earned.
 *
 * No descriptions here: nothing on the page supplies them. {@link describeSitelinks} writes them afterwards in one
 * model call (#7093), held to the label, the page path and the event's own facts.
 *
 * The list stops at {@link GOOGLE_BRIEF_SITELINK_COUNT} (#6736, B7), the six Google wants for a good
 * ad strength, well under the editor's twenty (`GOOGLE_ADS_MAX_SITELINKS`); the operator can add more
 * there. A sponsorship, call-for-papers, volunteer, scholarship or financial-aid page is left out by its path
 * ({@link isOffGoalSitelinkUrl}), whichever key it was extracted under.
 *
 * When the extracted keys give fewer than six, an events brief fills the rest from the page's own links to the
 * standard attendee pages (`googleBriefFillSitelinkCandidates`, #6835): the schedule, keynotes, tracks,
 * convince-your-boss, who-attends and visa pages, each with a fixed label, below the path of `pageUrl`, the page that was fetched. Those are links the page really carries too, put through every check below,
 * and skipped when they repeat a drafted destination or label. A save-the-date page links none of them, so it still
 * drafts fewer than six rather than any URL nobody has seen.
 *
 * An entry whose destination is past {@link GOOGLE_ADS_MAX_FINAL_URL_BYTES}, or that
 * {@link isGoogleAdsServableUrl} refuses, is dropped on the same terms, for the reason the editor's
 * add-guard and the controller's dispatch check exist: a chip the operator can neither have typed
 * nor submit is a dead end whose only exit is deleting a row they did not add.
 */
function buildSitelinksFromPage(
  eventDetails: Record<string, unknown> | null,
  pageLinks: Map<string, string>,
  pageBaseUrl: string,
  programType?: CampaignProgramType,
  registrationUrl = '',
  pageUrl = ''
): CampaignSitelink[] {
  if (!eventDetails) return [];
  const sources = programType === 'education' ? SITELINK_SOURCES_EDUCATION : SITELINK_SOURCES_EVENTS;
  const sitelinks: CampaignSitelink[] = [];
  const seen = new Set<string>();
  // Destinations and labels already drafted, for the fill below: a filled page can be spelled differently from a keyed
  // one (a trailing slash), and Google refuses two sitelinks with the same text.
  const seenDestinations = new Set<string>();
  const seenTexts = new Set<string>();
  // The ad's own destination, which is why `registration_url` is not a source: a key that resolves to
  // the same page, as `pricing_url` often does, is dropped too (#6512).
  const registration = sitelinkDestinationKey(registrationUrl);
  const add = (finalUrl: string, label: string, filled: boolean): void => {
    if (filled && (seenDestinations.has(sitelinkDestinationKey(finalUrl)) || seenTexts.has(googleAdsToLower(label)))) return;
    // Being a real href on the event's own page is not the same as being a destination Google will
    // serve. `verifyPageLink` answers provenance and nothing more.
    //
    // It does settle part of this already — `normalizeForCompare` admits only http(s), and
    // `pageHref` rebuilds the href from `host`, which drops any userinfo — so scheme, hostname and
    // credentials cannot be wrong on THIS path. What survives it is everything `new URL()` accepts
    // and Go's parser does not: a `;` separating query parameters, which older registration and
    // tracking links really do use, and a stray `%` that is not an escape. Either is refused by
    // `googleSitelinkUrlRefusal` at create, so seeding one would open the editor holding a chip the
    // operator cannot have typed and cannot submit.
    //
    // The whole predicate is applied rather than the flaw test alone, because which parts are
    // already guaranteed is a fact about `verifyPageLink`'s internals, and a guard that silently
    // depends on them breaks the day they change.
    if (!isGoogleAdsServableUrl(finalUrl)) return;
    // A sponsor, call-for-papers or volunteer page is left out by its path too (#6736, B7), so a page
    // the extraction step filed under an on-goal key ("speakers" for a speaker-submission form) is not drafted.
    if (isOffGoalSitelinkUrl(finalUrl)) return;
    // One page can legitimately answer two of these keys with the same href — a combined
    // "attend" page serving as both venue and agenda is common. Google refuses duplicate
    // sitelink TEXT, not duplicate destinations, so this is about the operator's list rather
    // than upstream: two rows they must read twice to tell apart, one of them mislabelled.
    if (seen.has(finalUrl)) return;
    seen.add(finalUrl);
    if (registration !== '' && sitelinkDestinationKey(finalUrl) === registration) return;
    // The same byte cap the other four places enforce, applied here because this is the one path
    // into the editor that bypasses the editor. `addGoogleSitelink` refuses an over-long URL the
    // operator types, the controller refuses the create, and the brief-restore path drops a stored
    // row; a seeded row that skipped it would open the editor holding a chip the operator cannot
    // have typed and cannot submit. A page href really can run past it — a registration link
    // carrying a long tracking query is the realistic shape. Bytes, not runes: the limit is
    // Google's and it counts the encoded URL.
    if (SITELINK_URL_ENCODER.encode(finalUrl).length > GOOGLE_ADS_MAX_FINAL_URL_BYTES) return;
    const text = googleAdsBoundExtensionText(label, GOOGLE_ADS_MAX_SITELINK_TEXT_RUNES);
    if (!text) return;
    sitelinks.push({ text, finalUrl });
    seenDestinations.add(sitelinkDestinationKey(finalUrl));
    seenTexts.add(googleAdsToLower(text));
  };
  for (const source of sources) {
    const finalUrl = verifyPageLink(eventDetails[source.key], pageLinks, pageBaseUrl);
    if (finalUrl) add(finalUrl, source.text, false);
    if (sitelinks.length === GOOGLE_BRIEF_SITELINK_COUNT) return sitelinks;
  }
  // Fewer than six from the extracted keys (#6835, B7): fill from the page's own links to the standard attendee pages.
  // Events only, because the fill table's labels describe an event's pages, not a course's.
  if (programType !== 'education') {
    // Scoped to the page that was fetched, not its `<base href>`, which can point anywhere the page likes.
    for (const candidate of googleBriefFillSitelinkCandidates(pageLinks.values(), pageUrl)) {
      add(candidate.finalUrl, candidate.text, true);
      if (sitelinks.length === GOOGLE_BRIEF_SITELINK_COUNT) break;
    }
  }
  return sitelinks;
}

function buildCalloutPrompt(body: CampaignBriefRequest, eventDetails: Record<string, unknown> | null): string {
  const e = eventDetails || {};
  const isEducation = body.programType === 'education';
  const subject = (e['name'] as string) || body.url;
  const themes = Array.isArray(e['themes']) ? (e['themes'] as string[]).join(', ') : '';
  const extraParts: string[] = [];
  if (body.campaignGoal) extraParts.push(`Campaign Goal: ${body.campaignGoal}`);
  if (body.targetAudience) extraParts.push(`Target Audience: ${body.targetAudience}`);
  if (body.valueProp) extraParts.push(`Key Value Prop / Offer: ${body.valueProp}`);
  const extraBlock = extraParts.length > 0 ? `\n\nADDITIONAL CAMPAIGN CONTEXT:\n${extraParts.join('\n')}` : '';
  const detailBlock = isEducation
    ? `COURSE: ${subject}\nThemes: ${themes}\nAudience: ${e['audience'] || ''}`
    : `EVENT: ${subject}\nDates: ${e['dates'] || ''}\nLocation: ${e['city'] || ''}\nThemes: ${themes}\nAudience: ${e['audience'] || ''}`;

  return `Generate 8-10 Google Ads callout extensions for this ${isEducation ? 'training/certification program' : 'event'}.

${detailBlock}${extraBlock}

A callout is a short, standalone benefit phrase shown under a search ad. It is not a link and not a sentence.

Return a JSON array of plain strings. No objects, no keys.

CRITICAL RULES:
- Each callout must be ${GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES} characters or fewer. Shorter is better.
- Use Title Case. No ending punctuation.
- State only what the details above support. Do NOT invent prices, discounts, deadlines, attendee counts, speaker names, or claims like "Award Winning" that nothing here establishes.
- No superlatives you cannot back ("Best", "#1", "World's Largest").
- No calls to action ("Register Now", "Sign Up Today") — those belong in the ad copy, not a callout.
- No phone numbers, URLs, or special characters beyond & and -.
- Each callout must say something DIFFERENT from the others.
- Make each one as high intent as possible (a concrete reason to ${isEducation ? 'enrol' : 'attend'}) or as informational as possible (what ${isEducation ? 'the learner gets' : 'happens there'}). No filler.`;
}

/**
 * The structured-snippet prompt (#6737, Google Ads reviewer B9). Offers only {@link GOOGLE_BRIEF_SNIPPET_HEADERS}, the
 * predefined English headers that fit an event or a course, because Google serves no snippet under a header outside
 * its list; `shapeGoogleStructuredSnippets` drops any other header the model returns anyway.
 */
function buildStructuredSnippetPrompt(body: CampaignBriefRequest, eventDetails: Record<string, unknown> | null): string {
  const e = eventDetails || {};
  const isEducation = body.programType === 'education';
  const subject = (e['name'] as string) || body.url;
  const themes = Array.isArray(e['themes']) ? (e['themes'] as string[]).join(', ') : '';
  // The page's own description and format notes too: a session format or an amenity is often named only there, and
  // the no-invention rule below would otherwise leave that snippet out.
  const pageBlock = `\nFormat: ${e['format_notes'] || ''}\nDescription: ${e['description'] || ''}`;
  const detailBlock = isEducation
    ? `COURSE: ${subject}\nThemes: ${themes}\nAudience: ${e['audience'] || ''}\nCertification: ${e['certification_code'] || ''}${pageBlock}`
    : `EVENT: ${subject}\nDates: ${e['dates'] || ''}\nLocation: ${e['city'] || ''}\nThemes: ${themes}\nAudience: ${e['audience'] || ''}${pageBlock}`;
  const headers = GOOGLE_BRIEF_SNIPPET_HEADERS.map((header) => `"${header}"`).join(', ');

  return `Generate up to ${GOOGLE_BRIEF_SNIPPET_COUNT} Google Ads structured snippets for this ${isEducation ? 'training/certification program' : 'event'}.

${detailBlock}

A structured snippet is a header followed by a list of things of that kind, shown under a search ad as "Header: value, value, value".

Return a JSON array of objects: [{"header": "...", "values": ["...", "..."]}].

CRITICAL RULES:
- The header must be exactly one of: ${headers}. Google shows no snippet under any other header, so never use "Speakers", "Topics", "Tracks" or a header of your own.
- "Types" lists the kinds of session or format (for example Keynotes, Workshops, Lightning Talks). "Courses" lists named trainings or certifications. "Amenities" lists what is provided (for example Lunch Included, Recordings).
- Use each header at most once, and only when the details above support at least ${GOOGLE_ADS_MIN_SNIPPET_VALUES} values for it. Fewer snippets beat invented ones.
- ${GOOGLE_ADS_MIN_SNIPPET_VALUES} to ${GOOGLE_ADS_MAX_SNIPPET_VALUES} values per snippet, each ${GOOGLE_ADS_MAX_SNIPPET_VALUE_RUNES} characters or fewer, in Title Case, with no ending punctuation.
- Values are nouns, not benefits or calls to action. Do NOT invent course names, session formats or amenities the details above do not establish.
- Each value must differ from the others in its snippet.`;
}

/**
 * Shape a model's negative-keyword response into the bounded list the Implement tab's Search
 * negatives (#4991) and the Optimize tab's editor open pre-filled with.
 *
 * Accepts the wrapped object form (`{ "negativeKeywords": [...] }`, and the snake_case spelling
 * the prompt's own key could be echoed as) alongside the bare array the prompt asks for, as
 * {@link shapeGoogleCallouts} accepts `{ "callouts": [...] }` — the same model answers both and wraps
 * intermittently.
 *
 * The filtering is NOT hand-written here: the entries are joined into the editor's own input format
 * and run through {@link parseNegativeKeywordInput}, which is what normalises and refuses a line the
 * operator types. That is the whole point — every keyword seeded this way is one the editor would
 * have accepted, so the list can never open already failing its own validator. It drops rather than
 * rewrites, for the reason `shapeGoogleCallouts` drops an over-long callout, and it collapses whitespace
 * and refuses a repeat case-insensitively, exactly as a typed line is treated.
 *
 * The cap passed is Google Ads' 80, the NARROWEST of the four platforms that take negatives, not
 * the shared 100 the BFF enforces: the brief does not know which campaign the operator will send
 * these to, so one generated list has to be sendable on all of them. The count is capped at
 * `MAX_NEGATIVE_KEYWORDS_PER_REQUEST`, the most one request may carry.
 */
function shapeNegativeKeywords(parsed: unknown): string[] {
  const wrapper = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  const raw = wrapper ? (wrapper['negativeKeywords'] ?? wrapper['negative_keywords']) : parsed;
  if (!Array.isArray(raw)) return [];
  const lines = raw.filter((entry): entry is string => typeof entry === 'string');
  const { keywords } = parseNegativeKeywordInput(lines.join('\n'), MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH);
  return keywords.slice(0, MAX_NEGATIVE_KEYWORDS_PER_REQUEST);
}

/** `(for example "<event> <year before>")` for the negatives prompt, or nothing when the event's dates name no year. */
function previousEditionExample(eventDetails: Record<string, unknown>): string {
  const year = eventYearFromDates(eventDetails['dates']);
  // Without the year the name may already carry ("ArgoCon Europe 2027"), so the example reads as last year's edition.
  const name =
    typeof eventDetails['name'] === 'string'
      ? eventDetails['name']
          .replace(/\b20\d{2}\b/gu, '')
          .replace(/\s+/gu, ' ')
          .trim()
      : '';
  return year && name ? ` (for example "${name.toLowerCase()} ${Number(year) - 1}")` : '';
}

function buildNegativeKeywordsPrompt(body: CampaignBriefRequest, eventDetails: Record<string, unknown> | null): string {
  const e = eventDetails || {};
  const isEducation = body.programType === 'education';
  const subject = (e['name'] as string) || body.url;
  const themes = Array.isArray(e['themes']) ? (e['themes'] as string[]).join(', ') : '';
  const extraParts: string[] = [];
  if (body.campaignGoal) extraParts.push(`Campaign Goal: ${body.campaignGoal}`);
  if (body.targetAudience) extraParts.push(`Target Audience: ${body.targetAudience}`);
  if (body.valueProp) extraParts.push(`Key Value Prop / Offer: ${body.valueProp}`);
  const extraBlock = extraParts.length > 0 ? `\n\nADDITIONAL CAMPAIGN CONTEXT:\n${extraParts.join('\n')}` : '';
  const detailBlock = isEducation
    ? `COURSE: ${subject}\nThemes: ${themes}\nAudience: ${e['audience'] || ''}`
    : `EVENT: ${subject}\nDates: ${e['dates'] || ''}\nLocation: ${e['city'] || ''}\nThemes: ${themes}\nAudience: ${e['audience'] || ''}`;

  return `Generate 20-${MAX_NEGATIVE_KEYWORDS_PER_REQUEST} negative keywords for a paid search campaign promoting this ${isEducation ? 'training/certification program' : 'event'}.

${detailBlock}${extraBlock}

A negative keyword stops the ad showing for searches that contain it. Pick the terms that would waste budget on people who will never ${isEducation ? 'enrol' : 'attend'}.

Negative keyword categories to cover:
1. Free/cheap intent: searches looking for something at no cost.
2. Jobs and careers: people searching for employment, not ${isEducation ? 'training' : 'a ticket'}.
3. Wrong format: ${isEducation ? 'conferences, meetups and events, when this is a course' : 'courses, certifications and exams, when this is an event'}.
4. Adjacent but irrelevant topics the themes above make likely.

Return a JSON array of plain strings. No objects, no keys.

CRITICAL RULES:
- Each negative keyword must be ${MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH} characters or fewer.
- Use only letters, digits, spaces and the characters & ' - . Never two of those punctuation characters next to each other.
- Lower case. No quotation marks, no brackets, no match-type syntax.
- Never exclude a term the campaign needs: nothing from the event or course name, its themes, or its audience above.${
    isEducation
      ? ''
      : `
- Never exclude a year or a past edition's name: people search last year's edition by name when they look for this year's event${previousEditionExample(e)}.
- Never exclude learning phrasing about this event's own topics ("learn", "tutorial", "guide", "course" with a theme above): people who learn a topic are the ones who attend its conference.`
  }
- Prefer phrases of two or more words. Never a single word that is one of the themes or technologies above.
- Each negative keyword must be DIFFERENT from the others, not a case variant or a repeat.`;
}

/**
 * What an event's keywords must never target (#5383). A Linux Foundation event is often co-located
 * with a larger host event (ArgoCon at KubeCon) and shares a calendar with sibling project events;
 * keywords naming them as "alternatives" bid against the foundation's own events. Shared by the
 * generate and refine prompts so the two cannot drift. Education prompts do not carry it: their
 * "alternative certifications" category names other vendors' certifications on purpose.
 */
const KEYWORD_EVENT_TARGETING_RULES = `- Never target another event. Do not name the host event this event is co-located with (e.g. KubeCon for a co-located event), its other co-located events, or any other Linux Foundation, CNCF or open source foundation event, and never pair an open source project's name with "conference", "summit" or "con" unless this event is about that project.
- Never write competitor or comparison terms: no "alternative", "vs", "versus", "competitor" or "instead of".`;

/** The event's year as the keyword prompt states it, or `null` when its dates name none. */
function eventYearFromDates(dates: unknown): string | null {
  return typeof dates === 'string' ? (dates.match(/20\d{2}/)?.[0] ?? null) : null;
}

/**
 * Drop the generated EVENT keywords the prompt forbids but the model can still write (#5383): a
 * competitor or comparison term (`COMPETITOR_KEYWORD_PATTERN`) and, when the event's dates name
 * its year, a term naming any other year. Education keywords pass through, since
 * their prompt asks for alternative certifications and states no year rule.
 *
 * Sibling events named without such a marker ("Flux conference") are left to the prompt: telling a
 * sibling project from this event's own topic needs a list of every foundation's events, which the
 * brief does not have, and guessing would drop legitimate topic keywords.
 */
export function filterGeneratedKeywords<T extends { term: string }>(keywords: T[], eventYear: string | null, isEducation: boolean): T[] {
  return keywords.filter((keyword) => {
    const term = typeof keyword.term === 'string' ? keyword.term : '';
    if (isEducation) return true;
    if (COMPETITOR_KEYWORD_PATTERN.test(term)) return false;
    return eventYear === null || [...term.matchAll(/\b20\d{2}\b/gu)].every(([year]) => year === eventYear);
  });
}

/**
 * The keyword generator's user prompt. `historyBlock` is the event's keyword history (#6559), appended after the rules
 * so they still govern the proven keywords it lists; `''` leaves the prompt as it was. Education ignores it, because
 * a course has no earlier editions to learn from.
 */
function buildKeywordPrompt(body: CampaignBriefRequest, eventDetails: Record<string, unknown> | null, historyBlock = ''): string {
  const extraParts: string[] = [];
  if (body.campaignGoal) extraParts.push(`Campaign Goal: ${body.campaignGoal}`);
  if (body.targetAudience) extraParts.push(`Target Audience: ${body.targetAudience}`);
  if (body.valueProp) extraParts.push(`Key Value Prop / Offer: ${body.valueProp}`);
  const extraBlock = extraParts.length > 0 ? `\n\nADDITIONAL CAMPAIGN CONTEXT:\n${extraParts.join('\n')}` : '';

  const isEducation = body.programType === 'education';
  const e = eventDetails || {};
  const name = (e['name'] as string) || '';
  const dates = (e['dates'] as string) || '';
  const themes = Array.isArray(e['themes']) ? (e['themes'] as string[]).join(', ') : '';
  const audience = (e['audience'] as string) || '';
  const city = (e['city'] as string) || '';
  const yearMatch = dates.match(/20\d{2}/);
  const eventYear = yearMatch ? yearMatch[0] : new Date().getFullYear().toString();

  if (isEducation) {
    return `Generate 25-40 high-intent paid search keywords for this training/certification program.

COURSE: ${name || body.url}
Themes: ${themes}
Audience: ${audience}${extraBlock}

Keyword categories to cover:
1. Course/certification name exact: e.g. "${name}", "${name} certification"
2. Certification acronyms: e.g. "CKA", "LFCS", "CKS" and their full names + "certification"/"exam"/"training"
3. Topic training: "[technology] training", "[technology] certification", "[technology] course"
4. Career/role: "[role] certification", "become a [role]", "[role] training"
5. Competitor/adjacent: alternative certifications, "best [topic] certification ${eventYear}"

Return a JSON array where each object has EXACTLY these keys:
- "term": the keyword string
- "match_type": "Exact", "Phrase", or "Broad"
- "intent_level": "High" (direct course/cert search), "Medium" (related topic), "Low" (broad)
- "notes": any flag (e.g. "evergreen term", "seasonal spike")

CRITICAL RULES:
- Focus on certification and training intent, NOT event/conference keywords.
- Prefer HIGH INTENT — keywords that indicate someone actively looking to learn or get certified.
- Include "linux foundation" branded terms where relevant.
- Avoid generic broad terms that waste budget (e.g. "training" alone).`;
  }

  return `Generate 25-40 high-intent paid search keywords for this event.

EVENT: ${name || body.url}
Dates: ${dates}
Location: ${city}
Themes: ${themes}
Audience: ${audience}${extraBlock}

Keyword categories to cover:
1. Brand/event name exact: e.g. "${name}", "${name} ${eventYear}"
2. Topic exact/phrase: the technologies THIS event is about + "conference"/"summit"/"event"
3. Role-based: "[role] conference", "[role] summit" for relevant job titles
4. Adjacent: "open source [topic] conference [city]" for this event's own topics

Return a JSON array where each object has EXACTLY these keys:
- "term": the keyword string
- "match_type": "Exact", "Phrase", or "Broad"
- "intent_level": "High" (direct event search), "Medium" (related topic), "Low" (broad)
- "notes": any flag (e.g. "new term, low search volume expected")

CRITICAL RULES:
- The event year is ${eventYear}. NEVER use any other year in keywords.
- Prefer HIGH INTENT — keywords that indicate someone actively searching for this event.${
    body.campaignGoal === 'conversions'
      ? `
- This is a CONVERSIONS campaign: return only "High" intent keywords (the event's own name, and its topics with "conference", "summit" or "event"). No "Medium" or "Low" keywords.`
      : ''
  }
- Avoid generic broad terms that waste budget (e.g. "conference" alone).
${KEYWORD_EVENT_TARGETING_RULES}${historyBlock ? `\n\n${historyBlock}` : ''}`;
}

function buildRefinePrompt(body: CampaignBriefRefineRequest, googleTypes: readonly GoogleBriefCampaignType[]): string {
  const isEducation = body.programType === 'education';
  const eventBlock = body.eventDetails
    ? `\n${isEducation ? 'COURSE' : 'EVENT'}: ${body.eventDetails.name}\n${isEducation ? 'Duration' : 'Dates'}: ${body.eventDetails.dates}\n${isEducation ? '' : `City: ${body.eventDetails.city}\n`}`
    : '';
  // No email branch: this helper belongs to the REFINE path only, and `streamRefinedBrief`
  // rejects email before it gets here. (The comment used to name `buildCopyPrompt` — a copy of
  // the note from that function, left behind when this one was written. Two helpers, one per
  // path: generate uses `buildCopyPrompt`, refine uses this.)
  const platforms = body.platforms?.length ? body.platforms : ['google-ads'];
  const hasGoogle = platforms.includes('google-ads');
  const hasLinkedIn = platforms.includes('linkedin-ads');
  const hasReddit = platforms.includes('reddit-ads');
  const hasMeta = platforms.includes('meta-ads');
  const hasX = platforms.includes('twitter-ads');

  const keyInstructions: string[] = [];
  if (hasGoogle)
    keyInstructions.push(
      googleBriefCopyKeys(googleTypes)
        .map((key) => `"${key}"`)
        .join(' and ')
    );
  if (hasLinkedIn) keyInstructions.push('"linkedin_sponsored"');
  if (hasReddit) keyInstructions.push('"reddit_promoted"');
  if (hasMeta) keyInstructions.push('"meta_ads"');
  if (hasX) keyInstructions.push('"x_promoted"');
  const keyList = keyInstructions.join(', ');
  // The goal, as generation's copy prompt carries it: the system prompt picks the Google audience approach from it
  // (#6560), so a refine without it would fall back to prospecting on a conversions brief.
  const goalLine = body.campaignGoal ? `Campaign Goal: ${body.campaignGoal}\n` : '';

  return `I have existing ad copy that needs refinement based on user feedback.

CURRENT AD COPY:
${JSON.stringify(body.currentCopy, null, 2)}
${eventBlock}${goalLine}
USER FEEDBACK:
${body.feedback}

Please regenerate the ad copy incorporating the user's feedback while maintaining the same JSON structure.
Respect all character limits from the system prompt. Return the same JSON format with keys ${keyList}.`;
}

function buildRefineKeywordPrompt(body: CampaignBriefRefineRequest): string {
  const currentKws = (body.currentKeywords ?? []).map((kw) => kw.term).join(', ');
  const eventName = body.eventDetails?.name || '';
  const isEducation = body.programType === 'education';
  const contentLabel = isEducation ? 'course/certification' : 'event';
  const intentLabel = isEducation ? 'direct course/cert search' : 'direct event search';

  return `Regenerate keywords for this ${contentLabel} based on user feedback.

${isEducation ? 'COURSE' : 'EVENT'}: ${eventName}
CURRENT KEYWORDS: ${currentKws}

USER FEEDBACK: ${body.feedback}

Based on the feedback, generate 25-40 refined paid search keywords.

Return a JSON array where each object has EXACTLY these keys:
- "term": the keyword string
- "match_type": "Exact", "Phrase", or "Broad"
- "intent_level": "High" (${intentLabel}), "Medium" (related topic), "Low" (broad)
- "notes": any flag (e.g. "added per user feedback")

Prefer HIGH INTENT keywords. Incorporate the user's feedback to improve the keyword list.${
    body.campaignGoal === 'conversions' && !isEducation
      ? '\nThis is a CONVERSIONS campaign: return only "High" intent keywords. No "Medium" or "Low" keywords.'
      : ''
  }${isEducation ? '' : `\n\n${KEYWORD_EVENT_TARGETING_RULES}`}`;
}

function buildLinkedInStrategyPrompt(body: CampaignBriefRequest, eventDetails: Record<string, unknown> | null): string {
  const isEducation = body.programType === 'education';
  const e = eventDetails || {};
  const name = (e['name'] as string) || '';
  const dates = (e['dates'] as string) || '';
  const city = (e['city'] as string) || '';
  const audience = (e['audience'] as string) || '';
  const themes = Array.isArray(e['themes']) ? (e['themes'] as string[]).join(', ') : '';

  const contentLabel = isEducation ? 'training/certification program' : 'event';
  const dataHeader = isEducation ? 'COURSE' : 'EVENT';
  const locationLine = isEducation ? '' : `Location: ${city}\n`;

  return `Generate a LinkedIn Ads targeting strategy for this ${contentLabel}.

${dataHeader}:
Name: ${name || body.url}
${isEducation ? '' : `Dates: ${dates}\n`}${locationLine}Audience: ${audience}
Themes: ${themes}
${body.campaignGoal ? `Campaign Goal: ${body.campaignGoal}` : ''}
${body.totalBudget ? `Total Budget: $${body.totalBudget}` : ''}

Return a JSON object with these keys:
{
  "targeting_profile": "cloud-native" or "mcp" (select based on ${isEducation ? 'course' : 'event'} topics),
  "targeting_rationale": "why this profile fits the ${contentLabel}",
  "recommended_skills": ["skill names relevant to the audience"],
  "recommended_groups": ["LinkedIn group names relevant to the audience"],
  "recommended_job_functions": ["job functions to target, e.g. Engineering, IT, Product"],
  "geo_targets": [{"name": "Country/Region", "rationale": "why this geo"}],
  "budget_recommendation": {
    "daily_budget_usd": number,
    "lifetime_budget_usd": number,
    "rationale": "budget reasoning"
  },
  "audience_estimate": "estimated audience size description",
  "campaign_structure_notes": "notes on campaign structure and optimization"
}

RULES:
- ${isEducation ? 'Select 3-8 geo targets based on audience demographics and course topic relevance (education campaigns are always-on and global)' : 'Select geo targets by country name, host country first: the host country and only countries in its own region whose people realistically travel to it, never India or China unless the event is held there. There is no minimum: a short list is better than padding'}
- Budget should be realistic for LinkedIn CPMs ($8-15 range)
- Skills and groups should be specific to the ${isEducation ? "course's" : "event's"} technology focus
- Job functions should target ${isEducation ? 'career-changers, practitioners seeking certification, and hiring managers who value certified professionals' : 'decision-makers and practitioners'}`;
}

function sanitizeDelimiter(value: string): string {
  return value.replace(/\|/g, '-');
}

/**
 * The legacy Search and Demand Gen creators' campaign name. Its event segment adds the event year when
 * the event name has none (#7126), as the campaign-service path does. EXPORTED so that rule can be
 * pinned without driving a legacy create.
 */
export function buildCampaignName(body: CampaignCreateRequest, campaignType: string): string {
  const region = campaignNameRegion(body.countryCode);
  const adFormat = campaignType === 'Search' ? 'Search' : 'DG Display';
  // The create's Targeting choice (#7193), as the campaign-service path names it.
  const targeting = campaignNameTargeting(body.googleTargeting);
  const funnel = campaignType === 'Search' ? 'BoFU' : 'MoFU';
  const project = sanitizeDelimiter(body.project || 'Linux Foundation');
  // Sanitized first, so a missing event name still throws before any budget is created, and trimmed,
  // so the year is one space after the name, as in the preview.
  const eventName = campaignNameEvent(sanitizeDelimiter(body.eventName).trim(), body.eventYear);
  const dateSuffix = body.startDate || new Date().toISOString().split('T')[0];
  return `Events | ${eventName} | ${region} | Conversions | ${targeting} | ${adFormat} | ${project} | ${funnel} | ${dateSuffix}`;
}

/**
 * The tracking URL a dispatched ad points at.
 *
 * EXPORTED so the utm_campaign omission can be pinned directly. It is the one behavior here a
 * caller cannot observe through the create path without a live dispatch, and it decides whether
 * a link is honestly untagged or carries a token HubSpot never issued.
 */
export function buildFinalUrl(body: CampaignCreateRequest, platform = 'search'): string {
  const base = body.registrationUrl.replace(/\/$/, '');
  const slug = body.eventSlug || body.eventName.toLowerCase().replace(/\s+/g, '-');
  const termSlug = body.eventName ? body.eventName.replace(/\s+/g, '-').toLowerCase() : slug;
  const params = new URLSearchParams({
    utm_source: 'google',
    utm_medium: platform === 'search' ? 'paid-search' : 'display',
    utm_term: termSlug,
    utm_content: platform,
  });
  // utm_campaign is OMITTED when HubSpot issued no token, rather than falling back to the event
  // slug. `hsToken || slug` fabricated a plausible-looking token HubSpot never minted, which is
  // the exact behavior this cutover removes from the lookup path -- reinstated one layer down,
  // where it is harder to see. A fabricated token is indistinguishable from a real one and sends
  // the traffic to a campaign HubSpot cannot report on; an ABSENT parameter is visibly absent,
  // and every downstream analytics tool treats it as untagged rather than mis-tagged.
  //
  // Not a refusal: a campaign with no token yet is a legitimate state the caller already models
  // (`hs_utm` is `string | null`), so blocking dispatch would be a worse answer than shipping a
  // link that is honestly untagged on that one parameter.
  if (body.hsToken) {
    params.set('utm_campaign', body.hsToken);
  }
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}${params.toString()}`;
}

function getGadsErrorCode(error: unknown): string | null {
  const e = error as Record<string, unknown>;
  if (!Array.isArray(e['errors']) || e['errors'].length === 0) return null;
  const first = e['errors'][0] as Record<string, unknown>;
  const code = first['error_code'] as Record<string, string> | undefined;
  if (!code) return null;
  return Object.values(code)[0] || null;
}

function extractGadsErrorMessage(error: unknown): string {
  const code = getGadsErrorCode(error);

  const friendlyMessages: Record<string, string> = {
    DUPLICATE_CAMPAIGN_NAME: 'A campaign with this name already exists in Google Ads. Change the event name or dates to create a unique campaign.',
    CAMPAIGN_BUDGET_REMOVED: 'The campaign budget was removed before the campaign could be created. Please try again.',
    REQUIRED: 'A required field is missing. Please fill in all required fields and try again.',
    INVALID_INPUT: 'One or more fields contain invalid values. Please check your inputs.',
  };

  if (code && friendlyMessages[code]) return friendlyMessages[code];

  if (code) return `Google Ads rejected the campaign (${code}). Please try again or contact your administrator.`;
  return 'Google Ads could not create the campaign. Please try again.';
}
