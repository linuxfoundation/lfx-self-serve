// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import fs from 'node:fs';

import type {
  LinkedInAccount,
  LinkedInCampaignCreateRequest,
  LinkedInCampaignCreateResult,
  LinkedInGeoTarget,
  LinkedInRuntimeConfig,
  LinkedInTargetingProfile,
  LinkedInTargetingProfileConfig,
} from '@lfx-one/shared/interfaces';

import { LINKEDIN_API_VERSION, LINKEDIN_GEO_RESOLVE_MAP } from '@lfx-one/shared/constants';

import type { Request } from 'express';

import { logger } from './logger.service';

// ---------------------------------------------------------------------------
// Runtime config — loaded from a mounted ConfigMap (see lfx-v2-argocd
// values/global/lfx-self-serve.yaml `staticConfigMaps.linkedin-config`).
// Vendor-specific identifiers (ad accounts, org IDs, employer exclusion URNs,
// targeting skill/group URNs) live in the private GitOps repo, not in source.
// Shape is exported from `@lfx-one/shared/interfaces` so a future admin UI
// or test harness can introspect the same types.
// ---------------------------------------------------------------------------

const EMPTY_LINKEDIN_CONFIG: LinkedInRuntimeConfig = {
  defaultAccountId: '',
  defaultOrgId: '',
  accounts: [],
  employerExclusions: [],
  targetingProfiles: [],
};

// LinkedIn ad-account and organization IDs are numeric (digit-only). Mirrors
// the LINKEDIN_AD_ACCOUNT_ID env-var check in `getAccountId()` so ConfigMap
// values get the same shape guarantees as env values.
const NUMERIC_ID_RE = /^\d+$/;
const LINKEDIN_ACCOUNT_STATUS_VALUES: ReadonlySet<NonNullable<LinkedInAccount['status']>> = new Set(['ACTIVE', 'BILLING_HOLD']);

function isLinkedInAccount(value: unknown): value is LinkedInAccount {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const v = value as Record<string, unknown>;
  if (typeof v['accountId'] !== 'string' || !NUMERIC_ID_RE.test(v['accountId'])) {
    return false;
  }
  if (typeof v['orgId'] !== 'string' || !NUMERIC_ID_RE.test(v['orgId'])) {
    return false;
  }
  if (typeof v['label'] !== 'string') {
    return false;
  }
  // status is optional; if present it must match the documented enum.
  const rawStatus = v['status'];
  if (rawStatus !== undefined && !LINKEDIN_ACCOUNT_STATUS_VALUES.has(rawStatus as NonNullable<LinkedInAccount['status']>)) {
    return false;
  }
  return true;
}

function isLinkedInTargetingProfile(value: unknown): value is LinkedInTargetingProfileConfig {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const v = value as Record<string, unknown>;
  return (
    typeof v['id'] === 'string' &&
    typeof v['label'] === 'string' &&
    Array.isArray(v['skills']) &&
    v['skills'].every((s) => typeof s === 'string') &&
    Array.isArray(v['groups']) &&
    v['groups'].every((g) => typeof g === 'string')
  );
}

function validateLinkedInConfig(parsed: unknown): LinkedInRuntimeConfig {
  if (!parsed || typeof parsed !== 'object') {
    throw new TypeError('LinkedIn config root must be a JSON object');
  }
  const p = parsed as Record<string, unknown>;

  const rawDefaultAccountId = p['defaultAccountId'];
  if (rawDefaultAccountId !== undefined && typeof rawDefaultAccountId !== 'string') {
    throw new TypeError(`LinkedIn config "defaultAccountId" must be a string when present, got ${typeof rawDefaultAccountId}`);
  }
  const defaultAccountId = rawDefaultAccountId ?? '';
  // Empty string is a documented opt-out (env var takes precedence); only
  // validate the regex when a value was actually provided.
  if (defaultAccountId !== '' && !NUMERIC_ID_RE.test(defaultAccountId)) {
    throw new TypeError('LinkedIn config "defaultAccountId" must be a digit-only string when non-empty (LinkedIn ad account IDs are numeric)');
  }

  const rawDefaultOrgId = p['defaultOrgId'];
  if (rawDefaultOrgId !== undefined && typeof rawDefaultOrgId !== 'string') {
    throw new TypeError(`LinkedIn config "defaultOrgId" must be a string when present, got ${typeof rawDefaultOrgId}`);
  }
  const defaultOrgId = rawDefaultOrgId ?? '';
  if (defaultOrgId !== '' && !NUMERIC_ID_RE.test(defaultOrgId)) {
    throw new TypeError('LinkedIn config "defaultOrgId" must be a digit-only string when non-empty (LinkedIn organization IDs are numeric)');
  }

  // For each of the three array fields below, mirror the round-4 pattern from
  // defaultAccountId / defaultOrgId above: absent (undefined) defaults to [], but
  // an explicit `null` or other non-array value FAILS the type check rather than
  // being silently coerced to []. Without this, a malformed ConfigMap with
  // `"accounts": null` would silently load as "no accounts configured" and
  // surface much later as confusing "no LinkedIn account configured" errors
  // instead of a clean reason:'malformed' at load time.

  const rawAccounts = p['accounts'];
  if (rawAccounts !== undefined && !Array.isArray(rawAccounts)) {
    throw new TypeError(`LinkedIn config "accounts" must be an array when present, got ${rawAccounts === null ? 'null' : typeof rawAccounts}`);
  }
  const accountsList = (rawAccounts ?? []) as unknown[];
  if (!accountsList.every(isLinkedInAccount)) {
    throw new TypeError(
      'LinkedIn config "accounts[]" entries must each have a digit-only accountId (string), digit-only orgId (string), string label, and (when present) status in {ACTIVE, BILLING_HOLD}'
    );
  }

  const rawExclusions = p['employerExclusions'];
  if (rawExclusions !== undefined && !Array.isArray(rawExclusions)) {
    throw new TypeError(`LinkedIn config "employerExclusions" must be an array when present, got ${rawExclusions === null ? 'null' : typeof rawExclusions}`);
  }
  const exclusionsList = (rawExclusions ?? []) as unknown[];
  if (!exclusionsList.every((s) => typeof s === 'string')) {
    throw new TypeError('LinkedIn config "employerExclusions[]" entries must all be strings');
  }

  const rawProfiles = p['targetingProfiles'];
  if (rawProfiles !== undefined && !Array.isArray(rawProfiles)) {
    throw new TypeError(`LinkedIn config "targetingProfiles" must be an array when present, got ${rawProfiles === null ? 'null' : typeof rawProfiles}`);
  }
  const profilesList = (rawProfiles ?? []) as unknown[];
  if (!profilesList.every(isLinkedInTargetingProfile)) {
    throw new TypeError('LinkedIn config "targetingProfiles[]" entries must each have string id, label, skills[], groups[]');
  }

  return {
    defaultAccountId,
    defaultOrgId,
    accounts: accountsList as readonly LinkedInAccount[],
    employerExclusions: exclusionsList as readonly string[],
    targetingProfiles: profilesList as readonly LinkedInTargetingProfileConfig[],
  };
}

function loadLinkedInConfig(): LinkedInRuntimeConfig {
  const configPath = process.env['LINKEDIN_CONFIG_PATH'] ?? '/etc/lfx-self-serve/linkedin/linkedin.json';
  const startTime = Date.now();
  let raw: string;
  try {
    raw = fs.readFileSync(configPath, 'utf8');
  } catch (error: unknown) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') {
      logger.warning(undefined, 'linkedin_config_load', `LinkedIn config file not found at ${configPath} — LinkedIn campaign features will be disabled`, {
        configPath,
      });
    } else {
      logger.error(undefined, 'linkedin_config_load', startTime, error, {
        configPath,
        reason: 'read_failed',
        message: `Failed to read LinkedIn config from ${configPath} — LinkedIn campaign features will be disabled`,
      });
    }
    return EMPTY_LINKEDIN_CONFIG;
  }

  try {
    const config = validateLinkedInConfig(JSON.parse(raw));
    logger.debug(undefined, 'linkedin_config_load', `Loaded LinkedIn config from ${configPath}`, {
      accounts: config.accounts.length,
      profiles: config.targetingProfiles.length,
    });
    return config;
  } catch (error: unknown) {
    logger.error(undefined, 'linkedin_config_load', startTime, error, {
      configPath,
      reason: 'malformed',
      message: `LinkedIn config at ${configPath} is malformed — LinkedIn campaign features will be disabled`,
    });
    return EMPTY_LINKEDIN_CONFIG;
  }
}

// Lazy singleton: defer the readFileSync until the first lookup. Importing this
// module (e.g. in unit tests) no longer triggers a filesystem read or a stray
// "config not found" warning. Tests that need a different fixture can call
// `__resetLinkedInConfigForTesting()` after pointing LINKEDIN_CONFIG_PATH at
// their own file.
let cachedLinkedInConfig: LinkedInRuntimeConfig | undefined;

export function getLinkedInConfig(): LinkedInRuntimeConfig {
  if (!cachedLinkedInConfig) {
    cachedLinkedInConfig = loadLinkedInConfig();
  }
  return cachedLinkedInConfig;
}

/**
 * Test-only: clear the cached config so the next `getLinkedInConfig()` call
 * re-reads from disk. Pair with a stubbed `LINKEDIN_CONFIG_PATH` to inject
 * fixtures. Not exported from the package's public surface.
 */
export function __resetLinkedInConfigForTesting(): void {
  cachedLinkedInConfig = undefined;
}

// ---------------------------------------------------------------------------
// LinkedIn Marketing API Constants
// ---------------------------------------------------------------------------

const LINKEDIN_BASE_URL = 'https://api.linkedin.com/rest';

const JOB_FUNCTIONS = ['urn:li:function:8', 'urn:li:function:13', 'urn:li:function:16'];

const SENIORITY_EXCLUSIONS = ['urn:li:seniority:1', 'urn:li:seniority:3'];

const SKIP_STATUSES = new Set(['ARCHIVED', 'CANCELED', 'COMPLETED', 'DRAFT', 'REMOVED', 'DELETED']);

const LINKEDIN_REQUEST_TIMEOUT_MS = 30_000;

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

function getLinkedInEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function getAccountId(override?: string): string {
  if (override) {
    const config = getLinkedInConfig();
    if (!config.accounts.some((a) => a.accountId === override)) {
      throw new Error('Unsupported LinkedIn ad account ID — not in the runtime config. Check the linkedin-config ConfigMap.');
    }
    logger.debug(undefined, 'linkedin_config', 'Using LinkedIn account from request', { source: 'request' });
    return override;
  }
  const envValue = process.env['LINKEDIN_AD_ACCOUNT_ID'];
  if (envValue) {
    if (!/^\d+$/.test(envValue)) {
      throw new Error('LINKEDIN_AD_ACCOUNT_ID must be a numeric string (LinkedIn ad account IDs are digit-only)');
    }
    logger.debug(undefined, 'linkedin_config', 'Using LinkedIn account from env', { source: 'env' });
    return envValue;
  }
  const config = getLinkedInConfig();
  if (config.defaultAccountId) {
    logger.debug(undefined, 'linkedin_config', 'Using default LinkedIn account', { source: 'config_default' });
    return config.defaultAccountId;
  }
  throw new Error('No LinkedIn ad account configured: set LINKEDIN_AD_ACCOUNT_ID env or provide defaultAccountId in the LinkedIn config file');
}

function getOrgId(overrideAccountId?: string): string {
  const envOrgId = process.env['LINKEDIN_ORG_ID'];
  if (envOrgId) {
    // Mirror the digit-only guard applied to LINKEDIN_AD_ACCOUNT_ID above and to
    // every orgId field in the runtime config (defaultOrgId, accounts[].orgId).
    // Without this, a typo or full-URN value (e.g. "urn:li:organization:208777"
    // or "abc123") slips through and gets interpolated into
    // `urn:li:organization:${envOrgId}` downstream, producing an invalid URN
    // that LinkedIn rejects mid-flow with an opaque API error instead of a
    // clear config-validation error at startup.
    if (!/^\d+$/.test(envOrgId)) {
      throw new Error('LINKEDIN_ORG_ID must be a numeric string (LinkedIn organization IDs are digit-only)');
    }
    logger.debug(undefined, 'linkedin_config', 'Using LinkedIn org from env', { source: 'env' });
    return envOrgId;
  }

  // Auto-resolve org ID from the accounts list when a non-default account is set.
  // Falling back to defaultOrgId here would silently pair an override account with
  // the default org's URN — a cross-tenant write that LinkedIn rejects mid-flow
  // after partial campaign artifacts have already been created. Fail closed.
  const config = getLinkedInConfig();
  const accountId = overrideAccountId ?? getAccountId();
  if (accountId !== config.defaultAccountId) {
    const match = config.accounts.find((a) => a.accountId === accountId);
    if (match) {
      logger.debug(undefined, 'linkedin_config', 'Auto-resolved LinkedIn org for account', {
        source: 'config_match',
        accountLabel: match.label,
      });
      return match.orgId;
    }
    throw new Error(
      'LinkedIn ad account is not in the configured accounts list and LINKEDIN_ORG_ID is not set — refusing to fall back to default org to avoid cross-tenant pairing. Check the linkedin-config ConfigMap.'
    );
  }

  if (config.defaultOrgId) {
    logger.debug(undefined, 'linkedin_config', 'Using default LinkedIn org', { source: 'config_default' });
    return config.defaultOrgId;
  }
  throw new Error('No LinkedIn org configured: set LINKEDIN_ORG_ID env or provide defaultOrgId in the LinkedIn config file');
}

function getAccessToken(): string {
  return getLinkedInEnv('LINKEDIN_ACCESS_TOKEN');
}

// ---------------------------------------------------------------------------
// HTTP Helpers
// ---------------------------------------------------------------------------

interface LinkedInResponseElement {
  name?: string;
  status?: string;
  id?: string;
  $URN?: string;
  urn?: string;
  [key: string]: unknown;
}

interface LinkedInResponse {
  id?: string;
  name?: string;
  status?: string;
  elements?: LinkedInResponseElement[];
  [key: string]: unknown;
}

async function linkedInRequest(
  method: 'GET' | 'POST',
  path: string,
  body?: Record<string, unknown>,
  params?: Record<string, string>
): Promise<LinkedInResponse> {
  const sanitizedPath = path.replace(/^\//, '');
  if (/[^a-zA-Z0-9/_:?=&.-]/.test(sanitizedPath) || sanitizedPath.includes('..')) {
    throw new Error(`Invalid LinkedIn API path: "${sanitizedPath}"`);
  }
  const url = new URL(`${LINKEDIN_BASE_URL}/${sanitizedPath}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${getAccessToken()}`,
    'LinkedIn-Version': LINKEDIN_API_VERSION,
    'X-RestLi-Protocol-Version': '2.0.0',
    'Content-Type': 'application/json',
  };

  const response = await fetch(url.toString(), {
    method,
    headers,
    signal: AbortSignal.timeout(LINKEDIN_REQUEST_TIMEOUT_MS),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`LinkedIn API ${method} ${path} → ${response.status}: ${text.slice(0, 400)}`);
  }

  const contentType = response.headers.get('content-type') || '';
  let data: LinkedInResponse = {};
  if (contentType.includes('application/json')) {
    data = (await response.json()) as LinkedInResponse;
  }

  const resourceId = response.headers.get('x-restli-id') || response.headers.get('X-RestLi-Id');
  if (resourceId && !data.id) {
    data.id = resourceId;
  }

  return data;
}

async function findByName(nestedPath: string, name: string): Promise<string | null> {
  try {
    let start = 0;
    const pageSize = 50;
    const maxPages = 5;
    for (let page = 0; page < maxPages; page++) {
      const resp = await linkedInRequest('GET', nestedPath, undefined, { q: 'search', count: String(pageSize), start: String(start) });
      const elements = resp.elements || [];
      for (const el of elements) {
        if (el.name === name) {
          const status = el.status || '';
          if (SKIP_STATUSES.has(status)) continue;
          const rawId = el.id || el.$URN || '';
          if (rawId) {
            return rawId.includes(':') ? rawId.split(':').pop()! : rawId;
          }
        }
      }
      if (elements.length < pageSize) break;
      start += pageSize;
    }
  } catch (err) {
    logger.warning(undefined, 'linkedin_find_by_name', `Search failed for "${name}" at ${nestedPath}`, {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
  }
  return null;
}

function toMs(dateStr: string, eod = false): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid date format: ${dateStr} — expected YYYY-MM-DD`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (eod) {
    const endMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999);
    if (endMs <= Date.now()) {
      throw new Error(`End date ${dateStr} is in the past`);
    }
    return endMs;
  }
  const utcStart = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  if (utcStart <= Date.now()) {
    return Date.now() + 5 * 60 * 1000;
  }
  return utcStart;
}

function accountUrn(accountId: string): string {
  return `urn:li:sponsoredAccount:${accountId}`;
}

function resolveOrgId(accountId: string): string {
  const config = getLinkedInConfig();
  const match = config.accounts.find((a) => a.accountId === accountId);
  if (match) return match.orgId;
  return getOrgId(accountId);
}

function orgUrn(accountId: string): string {
  return `urn:li:organization:${resolveOrgId(accountId)}`;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function verifyAccount(accountId: string): Promise<{ name: string; status: string }> {
  const data = await linkedInRequest('GET', `adAccounts/${accountId}`);
  return { name: data.name || accountId, status: data.status || 'UNKNOWN' };
}

export async function resolveGeoTargets(locationNames: string[]): Promise<LinkedInGeoTarget[]> {
  const resolved: LinkedInGeoTarget[] = [];

  for (const name of locationNames) {
    const key = name.toLowerCase().trim();
    const cached = LINKEDIN_GEO_RESOLVE_MAP[key];
    if (cached) {
      resolved.push(cached);
      continue;
    }

    try {
      const resp = await linkedInRequest('GET', 'geoTargeting', undefined, { q: 'search', query: name });
      const elements = resp.elements || [];
      if (elements.length > 0) {
        const first = elements[0];
        const resolvedUrn = first.urn || first.$URN || first.id || '';
        if (resolvedUrn) {
          resolved.push({
            label: first.name || name,
            urn: resolvedUrn,
          });
        }
      }
    } catch {
      logger.warning(undefined, 'linkedin_resolve_geo', `Failed to resolve geo: ${name}`, { name });
    }
  }

  return resolved;
}

export async function findOrCreateCampaignGroup(accountId: string, name: string, startDate: string, endDate: string): Promise<string> {
  const groupsPath = `adAccounts/${accountId}/adCampaignGroups`;

  const existing = await findByName(groupsPath, name);
  if (existing) return existing;

  const startMs = toMs(startDate);
  const endMs = toMs(endDate, true);
  if (endMs <= startMs) {
    throw new Error(`End date (${endDate}) must be after start date (${startDate})`);
  }

  const body = {
    account: accountUrn(accountId),
    name,
    status: 'ACTIVE',
    runSchedule: {
      start: startMs,
      end: endMs,
    },
  };

  const data = await linkedInRequest('POST', groupsPath, body);
  const id = (data.id as string) || '';
  if (!id) throw new Error('LinkedIn API returned no ID for campaign group creation');
  return id.includes(':') ? id.split(':').pop()! : id;
}

export async function createCampaign(
  accountId: string,
  groupId: string,
  name: string,
  budgetUsd: number,
  geoUrns: string[],
  targetingProfile: LinkedInTargetingProfile,
  startDate: string,
  endDate: string,
  lifetimeBudget = false
): Promise<string> {
  const campaignsPath = `adAccounts/${accountId}/adCampaigns`;

  const existing = await findByName(campaignsPath, name);
  if (existing) return existing;

  const startMs = toMs(startDate);
  const endMs = toMs(endDate, true);
  if (endMs <= startMs) {
    throw new Error(`End date (${endDate}) must be after start date (${startDate})`);
  }

  const targeting = buildTargetingCriteria(targetingProfile, geoUrns);

  const budgetField = lifetimeBudget
    ? { totalBudget: { amount: budgetUsd.toFixed(2), currencyCode: 'USD' } }
    : { dailyBudget: { amount: budgetUsd.toFixed(2), currencyCode: 'USD' } };

  const body = {
    account: accountUrn(accountId),
    campaignGroup: `urn:li:sponsoredCampaignGroup:${groupId}`,
    name,
    status: 'PAUSED',
    type: 'SPONSORED_UPDATES',
    objectiveType: 'WEBSITE_CONVERSION',
    costType: 'CPM',
    locale: { country: 'US', language: 'en' },
    offsiteDeliveryEnabled: true,
    politicalIntent: 'NOT_POLITICAL',
    ...budgetField,
    runSchedule: {
      start: startMs,
      end: endMs,
    },
    ...targeting,
  };

  const data = await linkedInRequest('POST', campaignsPath, body);
  const id = (data.id as string) || '';
  if (!id) throw new Error('LinkedIn API returned no ID for campaign creation');
  return id.includes(':') ? id.split(':').pop()! : id;
}

export async function createDarkPost(accountId: string, introText: string, headline: string, destUrl: string, imageUrn?: string): Promise<string> {
  const intro = stripDashes(introText);
  const head = stripDashes(headline);

  const article: Record<string, string> = {
    source: destUrl,
    title: head.slice(0, 200),
    description: '',
    ...(imageUrn ? { thumbnail: imageUrn } : {}),
  };

  const body: Record<string, unknown> = {
    author: orgUrn(accountId),
    commentary: intro,
    visibility: 'PUBLIC',
    distribution: {
      feedDistribution: 'NONE',
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    content: { article },
    lifecycleState: 'PUBLISHED',
    adContext: { dscAdAccount: accountUrn(accountId) },
  };

  const data = await linkedInRequest('POST', 'posts', body);
  if (!data.id) throw new Error('LinkedIn API returned no ID for dark post creation');
  return data.id;
}

export async function createCreative(accountId: string, campaignId: string, shareUrn: string, adName: string): Promise<string> {
  const body = {
    campaign: `urn:li:sponsoredCampaign:${campaignId}`,
    intendedStatus: 'DRAFT',
    content: { reference: shareUrn },
    ...(adName ? { name: adName.slice(0, 255) } : {}),
  };

  const data = await linkedInRequest('POST', `adAccounts/${accountId}/creatives`, body);
  if (!data.id) throw new Error('LinkedIn API returned no ID for creative creation');
  return data.id;
}

export function buildTargetingCriteria(profile: LinkedInTargetingProfile, geoUrns: string[]): Record<string, unknown> {
  let skills: readonly string[] = [];
  let groups: readonly string[] = [];

  const config = getLinkedInConfig();
  if (profile === 'custom') {
    const cloudNative = config.targetingProfiles.find((p) => p.id === 'cloud-native');
    skills = cloudNative?.skills || [];
    groups = cloudNative?.groups || [];
  } else {
    const profileConfig = config.targetingProfiles.find((p) => p.id === profile);
    if (!profileConfig) {
      throw new Error(`LinkedIn targeting profile "${profile}" not found in runtime config — check the linkedin-config ConfigMap`);
    }
    skills = profileConfig.skills;
    groups = profileConfig.groups;
  }

  return {
    targetingCriteria: {
      include: {
        and: [
          { or: { 'urn:li:adTargetingFacet:locations': geoUrns } },
          {
            or: {
              'urn:li:adTargetingFacet:skills': [...skills],
              'urn:li:adTargetingFacet:groups': [...groups],
              'urn:li:adTargetingFacet:jobFunctions': JOB_FUNCTIONS,
            },
          },
        ],
      },
      exclude: {
        or: {
          'urn:li:adTargetingFacet:employers': [...config.employerExclusions],
          'urn:li:adTargetingFacet:seniorities': SENIORITY_EXCLUSIONS,
        },
      },
    },
  };
}

export function buildLinkedInUtmUrl(baseUrl: string, hsToken: string | undefined, campaignName: string, variantIndex: number): string {
  const term = campaignName.replace(/ \| /g, '_').replace(/\s+/g, '-').toLowerCase();

  const utmParams = new URLSearchParams();
  utmParams.set('utm_source', 'linkedin');
  utmParams.set('utm_medium', 'paid-social');
  if (hsToken) {
    utmParams.set('utm_campaign', hsToken);
  }
  utmParams.set('utm_term', term);
  utmParams.set('utm_content', `variant-${variantIndex}`);

  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl.replace(/\/$/, '')}${sep}${utmParams.toString()}`;
}

// ---------------------------------------------------------------------------
// Orchestrator — full campaign creation flow
// ---------------------------------------------------------------------------

/**
 * Preflight check: probe every runtime-config-dependent helper before we
 * touch the LinkedIn API. Without this, a config gap — missing targeting
 * profile, env-override account that isn't in the config's `accounts[]`,
 * empty `defaultOrgId`, etc. — would only surface in step 3 of
 * `executeLinkedInCampaignCreation` (`createCampaign` → `buildTargetingCriteria`),
 * after step 2 has already created a campaign group in LinkedIn. That
 * leaves an orphan campaign group that has to be cleaned up by hand.
 *
 * `verifyAccount()` (step 1) is a GET-only probe that exercises
 * `getAccountId()` and `getAccessToken()`, so we don't repeat those here.
 * We focus on the org-resolution and targeting-profile lookups, which
 * otherwise only run inside `createCampaign`.
 */
function validateLinkedInPrerequisites(profile: LinkedInTargetingProfile, adAccountId?: string): void {
  // Resolves the org URN for the specific account (or default if none specified).
  // Throws cleanly if no path is configured, or if an account override isn't in
  // the runtime config's accounts[] list.
  getOrgId(adAccountId);
  const config = getLinkedInConfig();

  // 'custom' is treated as an alias for 'cloud-native' inside buildTargetingCriteria()
  // (see the `if (profile === 'custom')` branch — it pulls cloud-native skills/groups
  // as the fallback). The brief-generation flow can legitimately emit 'custom' when
  // the AI doesn't recommend a named profile, so the preflight must validate the
  // SAME entry the runtime path will read, not hard-fail. Without this alias, a
  // brief that sets targetingProfile: 'custom' would die at preflight even though
  // the actual campaign-creation code path supports it.
  const profileToValidate = profile === 'custom' ? 'cloud-native' : profile;
  if (!config.targetingProfiles.find((p) => p.id === profileToValidate)) {
    const missing = profile === 'custom' ? `'cloud-native' (the fallback for 'custom')` : `'${profile}'`;
    throw new Error(
      `LinkedIn targeting profile ${missing} not found in runtime config — refusing to start campaign creation to avoid partial LinkedIn artifacts. Check the linkedin-config ConfigMap.`
    );
  }
}

export async function executeLinkedInCampaignCreation(req: Request | undefined, params: LinkedInCampaignCreateRequest): Promise<LinkedInCampaignCreateResult> {
  const steps: string[] = [];
  const startTime = logger.startOperation(req, 'linkedin_campaign_create', { event: params.eventName });
  const accountId = getAccountId(params.adAccountId);

  try {
    // Validate runtime-config dependencies BEFORE any side-effecting LinkedIn
    // call, so a missing/malformed ConfigMap can't leave orphan campaign
    // groups behind in step 2.
    validateLinkedInPrerequisites(params.targetingProfile, accountId);

    const account = await verifyAccount(accountId);
    steps.push(`Verified account: ${account.name} (${account.status})`);

    const groupName = `Events | ${params.eventName} | ${params.project || 'TLF'}`;
    const groupId = await findOrCreateCampaignGroup(accountId, groupName, params.startDate, params.endDate);
    steps.push(`Campaign group: ${groupName} (ID: ${groupId})`);

    const geoUrns = params.geoTargets.map((g) => g.urn);
    const campaignName = `Events | ${params.eventName} | LinkedIn | Conversions | Prospecting | Static | ${params.project || 'TLF'} | MoFU`;
    const campaignId = await createCampaign(
      accountId,
      groupId,
      campaignName,
      params.budgetUsd,
      geoUrns,
      params.targetingProfile,
      params.startDate,
      params.endDate,
      params.lifetimeBudget
    );
    steps.push(`Campaign created (PAUSED): ${campaignName} (ID: ${campaignId})`);

    let creativeCount = 0;
    for (let i = 0; i < params.variants.length; i++) {
      const variant = params.variants[i];
      const destUrl = buildLinkedInUtmUrl(params.registrationUrl, params.hsToken, campaignName, i + 1);
      const shareUrn = await createDarkPost(accountId, variant.introText, variant.headline, destUrl, variant.imageUrn);
      steps.push(`Dark post variant-${i + 1}: ${shareUrn}`);

      const adName = `${params.eventName} | variant-${i + 1}`;
      const creativeId = await createCreative(accountId, campaignId, shareUrn, adName);
      steps.push(`Creative (DRAFT): ${creativeId}`);
      creativeCount++;
    }

    const result: LinkedInCampaignCreateResult = {
      platform: 'linkedin-ads',
      campaignGroupName: groupName,
      campaignGroupId: groupId,
      campaignName,
      campaignId,
      creativeCount,
      linkedInUrl: `https://www.linkedin.com/campaignmanager/accounts/${accountId}/campaigns/${campaignId}`,
      steps,
    };

    logger.success(req, 'linkedin_campaign_create', startTime, { campaignId, creativeCount });
    return result;
  } catch (error) {
    logger.error(req, 'linkedin_campaign_create', startTime, error, { event: params.eventName });
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stripDashes(text: string): string {
  return text
    .replace(/ [—–] /g, ', ')
    .replace(/[—–]/g, ', ')
    .replace(/^, |, $/g, '');
}
