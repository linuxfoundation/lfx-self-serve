// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  Announcement,
  AnnouncementList,
  AttributionEntity,
  AttributionOptions,
  CreateAnnouncementInput,
  CrowdfundingInitiativesStats,
  CrowdfundingTransactionList,
  DonationAnonymityResult,
  DonationStats,
  InitiativeDetail,
  InitiativesResponse,
  InitiativesScope,
  MyDonationsResponse,
  OrgDonationsResponse,
  PaymentMethod,
  PresignedURLResult,
  RecurringDonation,
  RecurringDonationsResponse,
  UpdateAnnouncementInput,
  UpdateInitiativeAttributionInput,
  UpdateInitiativeInput,
} from '@lfx-one/shared/interfaces';
import {
  CROWDFUNDING_ATTRIBUTION_LOGO_URL_MAX_CHARS,
  CROWDFUNDING_ATTRIBUTION_NAME_MAX_CHARS,
  DEFAULT_CROWDFUNDING_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import { isUuid } from '@lfx-one/shared/utils';
import { Request } from 'express';

import {
  BackendAnnouncement,
  BackendAnonymityResponse,
  BackendAttribution,
  BackendBeneficiaryInput,
  BackendCrowdfundingResponse,
  BackendDonationStats,
  BackendGoalInput,
  BackendInitiative,
  BackendMyTransactionListResponse,
  BackendOrgDonationListResponse,
  BackendSlugToUid,
  BackendSponsorshipTierInput,
  BackendSubscription,
  BackendTransactionList,
  BackendUpdateInitiativeInput,
  PaymentMethodWire,
  PresignedURLWire,
} from '../types/crowdfunding.types';
import { MicroserviceError } from '../errors';
import { getHttpErrorCode } from '../helpers/http-status.helper';
import {
  isKnownCfSubscriptionStatus,
  mapAnnouncementWire,
  mapToInitiativeBase,
  mapToInitiativeDetail,
  mapMyTransactionToMyDonation,
  mapOrgDonation,
  mapSubscriptionToRecurringDonation,
  mapToTransaction,
  mapPaymentMethodWire,
} from '../utils/crowdfunding-mapper';
import { logger } from './logger.service';
import { OrgRoleGrantsService } from './org-role-grants.service';
import { ProjectService } from './project.service';

const cfBaseUrl = (): string => (process.env['CROWDFUNDING_API_BASE_URL'] || '').replace(/\/+$/, '');

const CF_TIMEOUT_MS = 30_000;

function throwCfNetworkError(operation: string, error: unknown): never {
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
    throw new MicroserviceError(`CF API ${operation} timed out after ${CF_TIMEOUT_MS}ms`, 504, 'UPSTREAM_TIMEOUT', { operation, service: 'crowdfunding' });
  }
  const message = error instanceof Error ? error.message : String(error);
  throw new MicroserviceError(`CF API ${operation} network error: ${message}`, 502, 'UPSTREAM_UNREACHABLE', { operation, service: 'crowdfunding' });
}

async function cfFetch<T>(req: Request, operation: string, path: string, options: { method?: string; body?: unknown; noBody?: boolean } = {}): Promise<T> {
  const token = req.bearerToken;
  if (!token) {
    throw new MicroserviceError(`No bearer token available for ${operation}`, 401, 'UNAUTHENTICATED', { operation, service: 'crowdfunding' });
  }

  const baseUrl = cfBaseUrl();
  if (!baseUrl) {
    throw new MicroserviceError(`CROWDFUNDING_API_BASE_URL is not configured — cannot call ${operation}`, 503, 'CF_MISCONFIGURED', {
      operation,
      service: 'crowdfunding',
    });
  }

  const url = `${baseUrl}${path}`;
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(CF_TIMEOUT_MS),
  };
  if (options.body !== undefined) {
    (init as { body?: string }).body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error: unknown) {
    throwCfNetworkError(operation, error);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new MicroserviceError(`CF API ${operation} returned ${response.status}`, response.status, getHttpErrorCode(response.status), {
      operation,
      service: 'crowdfunding',
      path,
      errorBody: text.length > 500 ? `${text.slice(0, 500)}…(truncated)` : text,
    });
  }
  if (options.noBody) return undefined as T;
  return response.json() as Promise<T>;
}

async function cfFetchAllPages<T>(req: Request, operation: string, basePath: string, pageSize = 500): Promise<T[]> {
  const all: T[] = [];
  let offset = 0;
  while (true) {
    const page = await cfFetch<{ data: T[]; meta: { total: number; limit: number; offset: number } }>(
      req,
      operation,
      `${basePath}?limit=${pageSize}&offset=${offset}`
    );
    all.push(...page.data);
    if (all.length >= page.meta.total || page.data.length === 0) break;
    offset += page.data.length;
  }
  return all;
}

// cfFetchNullable calls the authenticated CF API but returns null on 404 instead of throwing.
// All other errors (401, 403, 5xx, network) are rethrown so the error handler
// can return an appropriate status rather than silently reporting "not found".
async function cfFetchNullable<T>(req: Request, operation: string, path: string): Promise<T | null> {
  const token = req.bearerToken;
  if (!token) {
    throw new MicroserviceError(`No bearer token available for ${operation}`, 401, 'UNAUTHENTICATED', { operation, service: 'crowdfunding' });
  }

  const baseUrl = cfBaseUrl();
  if (!baseUrl) {
    throw new MicroserviceError(`CROWDFUNDING_API_BASE_URL is not configured — cannot call ${operation}`, 503, 'CF_MISCONFIGURED', {
      operation,
      service: 'crowdfunding',
    });
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(CF_TIMEOUT_MS),
    });
  } catch (error: unknown) {
    throwCfNetworkError(operation, error);
  }

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new MicroserviceError(`CF API ${operation} returned ${response.status}`, response.status, getHttpErrorCode(response.status), {
      operation,
      service: 'crowdfunding',
      path,
      errorBody: text.length > 500 ? `${text.slice(0, 500)}…(truncated)` : text,
    });
  }
  return response.json() as Promise<T>;
}

/**
 * Logs CF subscription statuses Self Serve doesn't recognise. They show as Inactive with no Cancel (lfx-crowdfunding#512),
 * so a new CF status is visible in the logs instead of silently changing what donors see.
 */
function warnOnUnknownSubscriptionStatuses(req: Request, operation: string, subscriptions: BackendSubscription[]): void {
  const unknown = subscriptions.filter((s) => !isKnownCfSubscriptionStatus(s.status));
  if (unknown.length === 0) return;
  logger.warning(req, operation, 'Unrecognised subscription status shown as Inactive', {
    count: unknown.length,
    statuses: [...new Set(unknown.map((s) => String(s.status)))],
    subscriptionIds: unknown.map((s) => s.id),
  });
}

export class CrowdfundingService {
  /**
   * The caller's own initiatives, or — with a `scope` — every initiative attributed to that project or organization
   * (any status; CF's gateway rule requires writer on the entity and returns 403 otherwise).
   */
  public async getMyInitiatives(req: Request, pageSize?: number, offset?: number, scope?: InitiativesScope): Promise<InitiativesResponse> {
    const startTime = logger.startOperation(req, 'cf_get_my_initiatives', { pageSize, offset, scope_kind: scope?.kind, scope_uid: scope?.uid });

    const limit = pageSize ?? DEFAULT_CROWDFUNDING_PAGE_SIZE;
    const off = offset ?? 0;
    const base = scope ? `/crowdfunding/${scope.kind}/${encodeURIComponent(scope.uid)}/initiatives` : '/crowdfunding/me/initiatives';
    const raw = await cfFetch<BackendCrowdfundingResponse>(req, 'getMyInitiatives', `${base}?limit=${limit}&offset=${off}`);
    const data = raw.data.map(mapToInitiativeBase);

    logger.success(req, 'cf_get_my_initiatives', startTime, { count: data.length });
    return { data, total: raw.meta.total, pageSize: raw.meta.limit, offset: raw.meta.offset };
  }

  public async getInitiativesStats(req: Request, scope?: InitiativesScope): Promise<CrowdfundingInitiativesStats> {
    // Page through all initiatives so stats reflect the user's complete set, not just the first page.
    const PAGE_SIZE = 100;
    const allInitiatives: Awaited<ReturnType<typeof this.getMyInitiatives>>['data'] = [];
    let offset = 0;
    while (true) {
      const page = await this.getMyInitiatives(req, PAGE_SIZE, offset, scope);
      allInitiatives.push(...page.data);
      if (allInitiatives.length >= page.total || page.data.length === 0) break;
      offset += PAGE_SIZE;
    }
    return {
      activeCount: allInitiatives.filter((i) => i.status === 'published').length,
      totalRaised: allInitiatives.reduce((sum, i) => sum + (i.fundingStatus?.amountRaisedCents ?? 0), 0) / 100,
      monthlyGain: 0,
      totalSponsors: allInitiatives.reduce((sum, i) => sum + (i.initiativeStats?.supporters ?? 0), 0),
    };
  }

  public async getInitiativeBySlug(req: Request, slug: string): Promise<InitiativeDetail | null> {
    const startTime = logger.startOperation(req, 'cf_get_initiative_by_slug', { slug });

    // The gateway takes only a UUID on /manage (linuxfoundation/lfx-crowdfunding#363), so resolve the route slug first.
    // slug-to-uid's 404 is the not-found signal.
    const id = isUuid(slug)
      ? slug
      : (await cfFetchNullable<BackendSlugToUid>(req, 'resolveInitiativeSlug', `/crowdfunding/initiatives/slug-to-uid/${encodeURIComponent(slug)}`))?.uid;
    if (!id) {
      // Any signed-in user can reach this with a made-up slug, so DEBUG, not WARN.
      logger.debug(req, 'cf_get_initiative_by_slug', 'No initiative has this slug', { slug });
      return null;
    }

    // /manage returns the full payload in any status to the creator or a writer on the attributed entity; requires the user's bearer token.
    // Everyone else gets 403 from the gateway (rethrown), including for a UUID that doesn't exist: the gateway intentionally
    // doesn't distinguish "doesn't exist" from "not a writer". 404 → null only if the gateway is bypassed.
    const raw = await cfFetchNullable<BackendInitiative>(req, 'getInitiativeBySlug', `/crowdfunding/initiatives/${encodeURIComponent(id)}/manage`);
    if (!raw) {
      logger.warning(req, 'cf_get_initiative_by_slug', 'Initiative not found', { slug });
      return null;
    }

    logger.success(req, 'cf_get_initiative_by_slug', startTime);
    return mapToInitiativeDetail(raw);
  }

  public async getMyPaymentMethod(req: Request): Promise<PaymentMethod | null> {
    const startTime = logger.startOperation(req, 'cf_get_my_payment_method');

    const raw = await cfFetchNullable<PaymentMethodWire>(req, 'getMyPaymentMethod', '/crowdfunding/me/payment-account');
    if (!raw) return null;

    logger.success(req, 'cf_get_my_payment_method', startTime);
    return mapPaymentMethodWire(raw);
  }

  public async deleteMyPaymentMethod(req: Request): Promise<void> {
    const startTime = logger.startOperation(req, 'cf_delete_my_payment_method');
    await cfFetch<void>(req, 'deleteMyPaymentMethod', '/crowdfunding/me/payment-method', { method: 'DELETE', noBody: true });
    logger.success(req, 'cf_delete_my_payment_method', startTime);
  }

  public async saveMyPaymentMethod(req: Request, paymentMethodId: string): Promise<PaymentMethod> {
    const startTime = logger.startOperation(req, 'cf_save_my_payment_method');

    const raw = await cfFetch<PaymentMethodWire>(req, 'saveMyPaymentMethod', '/crowdfunding/me/payment-method', {
      method: 'POST',
      body: { payment_method_id: paymentMethodId },
    });

    logger.success(req, 'cf_save_my_payment_method', startTime);
    return mapPaymentMethodWire(raw);
  }

  public async getMyDonationStats(req: Request): Promise<DonationStats> {
    const startTime = logger.startOperation(req, 'cf_get_my_donation_stats');

    // Donation totals are aggregated by CF from the Ledger; recurring donations are subscriptions in CF.
    const [donationStats, allSubscriptions] = await Promise.all([
      cfFetch<BackendDonationStats>(req, 'getMyDonationStats_donations', '/crowdfunding/me/donations/stats'),
      cfFetchAllPages<{ status: string; amount_cents: number }>(req, 'getMyDonationStats_subscriptions', '/crowdfunding/me/subscriptions'),
    ]);

    const totalDonated = donationStats.total_donated_cents / 100;
    const initiativesSupported = donationStats.initiatives_supported;
    // Recurring counts and amounts come from active subscriptions, not one-time donations.
    const activeSubscriptions = allSubscriptions.filter((s) => s.status === 'active');
    const activeRecurringCount = activeSubscriptions.length;
    const activeRecurringAmount = activeSubscriptions.reduce((sum, s) => sum + s.amount_cents, 0) / 100;

    logger.success(req, 'cf_get_my_donation_stats', startTime);
    return { totalDonated, activeRecurringCount, activeRecurringAmount, initiativesSupported };
  }

  public async getMyRecurringDonations(req: Request): Promise<RecurringDonationsResponse> {
    const startTime = logger.startOperation(req, 'cf_get_my_recurring_donations');

    const all = await cfFetchAllPages<BackendSubscription>(req, 'getMyRecurringDonations', '/crowdfunding/me/subscriptions');

    const canceled = all.filter((s) => s.status === 'canceled').length;
    warnOnUnknownSubscriptionStatuses(req, 'cf_get_my_recurring_donations', all);
    logger.success(req, 'cf_get_my_recurring_donations', startTime, { total: all.length, canceled });
    return { data: all.map(mapSubscriptionToRecurringDonation), total: all.length, pageSize: all.length, offset: 0 };
  }

  public async getMyDonations(req: Request, pageSize?: number, offset?: number): Promise<MyDonationsResponse> {
    const startTime = logger.startOperation(req, 'cf_get_my_donations', { pageSize, offset });

    const limit = pageSize ?? DEFAULT_CROWDFUNDING_PAGE_SIZE;
    const off = offset ?? 0;
    const raw = await cfFetch<BackendMyTransactionListResponse>(
      req,
      'getMyDonations',
      `/crowdfunding/me/transactions?type=donations&limit=${limit}&offset=${off}`
    );

    logger.success(req, 'cf_get_my_donations', startTime, { total: raw.total_count });
    return { data: raw.data.map(mapMyTransactionToMyDonation), total: raw.total_count, pageSize: raw.limit, offset: raw.offset };
  }

  /** Donations matched to an organization (#415). CF's gateway rule requires auditor on the b2b_org and returns 403 otherwise. */
  public async getOrgDonations(req: Request, orgUid: string, pageSize?: number, offset?: number): Promise<OrgDonationsResponse> {
    const startTime = logger.startOperation(req, 'cf_get_org_donations', { orgUid, pageSize, offset });

    const limit = pageSize ?? DEFAULT_CROWDFUNDING_PAGE_SIZE;
    const off = offset ?? 0;
    const raw = await cfFetch<BackendOrgDonationListResponse>(
      req,
      'getOrgDonations',
      `/crowdfunding/organizations/${encodeURIComponent(orgUid)}/donations?limit=${limit}&offset=${off}`
    );

    logger.success(req, 'cf_get_org_donations', startTime, { total: raw.meta.total });
    return { data: raw.data.map(mapOrgDonation), total: raw.meta.total, pageSize: raw.meta.limit, offset: raw.meta.offset };
  }

  public async getRecurringDonationById(req: Request, subscriptionId: string): Promise<RecurringDonation | null> {
    const startTime = logger.startOperation(req, 'cf_get_recurring_donation_by_id', { subscriptionId });

    const raw = await cfFetchNullable<BackendSubscription>(
      req,
      'getRecurringDonationById',
      `/crowdfunding/me/subscriptions/${encodeURIComponent(subscriptionId)}`
    );
    if (!raw) {
      logger.warning(req, 'cf_get_recurring_donation_by_id', 'Subscription not found', { subscriptionId });
      return null;
    }

    warnOnUnknownSubscriptionStatuses(req, 'cf_get_recurring_donation_by_id', [raw]);
    logger.success(req, 'cf_get_recurring_donation_by_id', startTime, { subscriptionId });
    return mapSubscriptionToRecurringDonation(raw);
  }

  public async cancelSubscription(req: Request, subscriptionId: string): Promise<void> {
    const startTime = logger.startOperation(req, 'cf_cancel_subscription', { subscriptionId });
    await cfFetch<void>(req, 'cancelSubscription', `/crowdfunding/me/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: 'DELETE', noBody: true });
    logger.success(req, 'cf_cancel_subscription', startTime, { subscriptionId });
  }

  /**
   * Hides or shows the caller's name on one of their one-time donations (lfx-crowdfunding#466). `donationId` is the
   * CF donation id from a `/me/transactions` row; CF returns 404 when the donation isn't the caller's.
   */
  public async updateMyDonationAnonymity(req: Request, donationId: string, anonymous: boolean): Promise<DonationAnonymityResult> {
    const startTime = logger.startOperation(req, 'cf_update_my_donation_anonymity', { donationId, anonymous });
    const raw = await cfFetch<BackendAnonymityResponse>(req, 'updateMyDonationAnonymity', `/crowdfunding/me/donations/${encodeURIComponent(donationId)}`, {
      method: 'PATCH',
      body: { anonymous },
    });
    logger.success(req, 'cf_update_my_donation_anonymity', startTime, { donationId, anonymous: raw.anonymous });
    return { id: raw.id, anonymous: raw.anonymous === true };
  }

  /**
   * Hides or shows the caller's name on every charge of one of their recurring donations (lfx-crowdfunding#466).
   * CF returns 404 when the subscription isn't the caller's.
   */
  public async updateMySubscriptionAnonymity(req: Request, subscriptionId: string, anonymous: boolean): Promise<DonationAnonymityResult> {
    const startTime = logger.startOperation(req, 'cf_update_my_subscription_anonymity', { subscriptionId, anonymous });
    const raw = await cfFetch<BackendAnonymityResponse>(
      req,
      'updateMySubscriptionAnonymity',
      `/crowdfunding/me/subscriptions/${encodeURIComponent(subscriptionId)}`,
      { method: 'PATCH', body: { anonymous } }
    );
    logger.success(req, 'cf_update_my_subscription_anonymity', startTime, { subscriptionId, anonymous: raw.anonymous });
    return { id: raw.id, anonymous: raw.anonymous === true };
  }

  public async updateInitiative(req: Request, id: string, input: UpdateInitiativeInput): Promise<InitiativeDetail> {
    const startTime = logger.startOperation(req, 'cf_update_initiative', { id });

    const body: BackendUpdateInitiativeInput = {};
    if (input.name !== undefined) body.name = input.name;
    if (input.description !== undefined) body.description = input.description;
    if (input.industry !== undefined) body.industry = input.industry;
    if (input.logoUrl !== undefined) body.logo_url = input.logoUrl;
    if (input.websiteUrl !== undefined) body.website_url = input.websiteUrl;
    if (input.status !== undefined) body.status = input.status;
    if (input.goals !== undefined) {
      body.goals = input.goals.map((g): BackendGoalInput => ({ name: g.name, amount_cents: g.amountCents }));
    }
    if (input.beneficiaries !== undefined) {
      body.beneficiaries = input.beneficiaries.map((b): BackendBeneficiaryInput => ({ name: b.name, email: b.email }));
    }
    if (input.sponsorshipTiers !== undefined) {
      body.sponsorship_tiers = input.sponsorshipTiers.map(
        (t): BackendSponsorshipTierInput => ({ name: t.name, enabled: t.enabled, goal_amount_cents: t.goalCents, benefits: t.benefits })
      );
    }
    if (input.donationMode !== undefined) body.donation_mode = input.donationMode;

    const raw = await cfFetch<BackendInitiative>(req, 'updateInitiative', `/crowdfunding/initiatives/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
    });

    logger.success(req, 'cf_update_initiative', startTime, { id });
    return mapToInitiativeDetail(raw);
  }

  /**
   * Organizations and projects the caller may attribute an initiative to. Mirrors the crowdfunding create flow:
   * organizations where the caller holds an accepted direct writer/auditor grant (b2b_org_settings), and projects
   * with a direct grant. The CF gateway re-checks affiliation on the chosen target, so this list only shapes the UI.
   */
  public async getAttributionOptions(req: Request, username: string): Promise<AttributionOptions> {
    const startTime = logger.startOperation(req, 'cf_get_attribution_options');

    const [orgs, projectRows] = await Promise.all([
      new OrgRoleGrantsService().getAccessAwareOrgs(req, username),
      new ProjectService().getDirectGrantProjectRows(req),
    ]);
    // An empty list would read as "no affiliations", so a failed roster lookup is an error, not a default.
    if (orgs.upstreamFailed) {
      throw new MicroserviceError('Company role grants lookup failed', 502, 'UPSTREAM_ERROR', {
        operation: 'cf_get_attribution_options',
        service: 'org-role-grants',
      });
    }

    const organizations: AttributionEntity[] = [];
    for (const [uid, role] of orgs.resolved) {
      // Direct grants only; inherited (roll-up) rows carry the granting parent's uid.
      if (role.parentUid) continue;
      const doc = orgs.orgDocByUid.get(uid);
      organizations.push({ id: uid, name: doc?.name || uid, logoUrl: doc?.logo_url || undefined });
    }
    const projects: AttributionEntity[] = projectRows.map((p) => ({ id: p.uid, name: p.name || p.uid, logoUrl: p.logo_url || undefined }));

    logger.success(req, 'cf_get_attribution_options', startTime, { organizations: organizations.length, projects: projects.length });
    return { organizations, projects };
  }

  /**
   * Re-attributes an initiative (lfx-crowdfunding#342). CF allows this only for the creator, only while the
   * initiative is submitted, and only to an entity the caller is affiliated with. The display name and logo are
   * taken from the caller's attribution options, never from the request.
   */
  public async updateInitiativeAttribution(req: Request, username: string, id: string, input: UpdateInitiativeAttributionInput): Promise<InitiativeDetail> {
    const startTime = logger.startOperation(req, 'cf_update_initiative_attribution', { id, attribution_type: input.type });

    const body: BackendAttribution = { type: input.type };
    if (input.type !== 'personal' && input.entityUid) {
      // Fail closed: CF stores whatever display values it is sent, so a target outside the caller's options
      // (an inherited grant, or a crafted request) would be saved without a name. A failed lookup throws.
      const options = await this.getAttributionOptions(req, username);
      const entity = (input.type === 'organization' ? options.organizations : options.projects).find((e) => e.id === input.entityUid);
      if (!entity) {
        throw new MicroserviceError(`That ${input.type} isn't one you can attribute this initiative to`, 403, 'FORBIDDEN', {
          operation: 'cf_update_initiative_attribution',
          service: 'crowdfunding',
        });
      }
      body.entity_uid = input.entityUid;
      body.name = Array.from(entity.name).slice(0, CROWDFUNDING_ATTRIBUTION_NAME_MAX_CHARS).join('');
      if (entity.logoUrl?.startsWith('https://') && entity.logoUrl.length <= CROWDFUNDING_ATTRIBUTION_LOGO_URL_MAX_CHARS) {
        body.logo_url = entity.logoUrl;
      }
    }

    const raw = await cfFetch<BackendInitiative>(req, 'updateInitiativeAttribution', `/crowdfunding/initiatives/${encodeURIComponent(id)}/attribution`, {
      method: 'PUT',
      body,
    });

    logger.success(req, 'cf_update_initiative_attribution', startTime, { id });
    return mapToInitiativeDetail(raw);
  }

  public async getAnnouncements(req: Request, initiativeId: string): Promise<AnnouncementList> {
    const startTime = logger.startOperation(req, 'cf_get_announcements', { initiativeId });
    const data = await cfFetchAllPages<BackendAnnouncement>(
      req,
      'getAnnouncements',
      `/crowdfunding/initiatives/${encodeURIComponent(initiativeId)}/announcements`
    );
    logger.success(req, 'cf_get_announcements', startTime, { count: data.length });
    return { data: data.map(mapAnnouncementWire), totalCount: data.length };
  }

  public async createAnnouncement(req: Request, initiativeId: string, input: CreateAnnouncementInput): Promise<Announcement> {
    const startTime = logger.startOperation(req, 'cf_create_announcement', { initiativeId });
    const raw = await cfFetch<BackendAnnouncement>(req, 'createAnnouncement', `/crowdfunding/initiatives/${encodeURIComponent(initiativeId)}/announcements`, {
      method: 'POST',
      body: { title: input.title, description: input.description },
    });
    logger.success(req, 'cf_create_announcement', startTime, { announcementId: raw.id });
    return mapAnnouncementWire(raw);
  }

  public async updateAnnouncement(req: Request, initiativeId: string, announcementId: string, input: UpdateAnnouncementInput): Promise<Announcement> {
    const startTime = logger.startOperation(req, 'cf_update_announcement', { initiativeId, announcementId });
    const raw = await cfFetch<BackendAnnouncement>(
      req,
      'updateAnnouncement',
      `/crowdfunding/initiatives/${encodeURIComponent(initiativeId)}/announcements/${encodeURIComponent(announcementId)}`,
      { method: 'PUT', body: { title: input.title, description: input.description } }
    );
    logger.success(req, 'cf_update_announcement', startTime, { announcementId });
    return mapAnnouncementWire(raw);
  }

  public async deleteAnnouncement(req: Request, initiativeId: string, announcementId: string): Promise<void> {
    const startTime = logger.startOperation(req, 'cf_delete_announcement', { initiativeId, announcementId });
    await cfFetch<void>(
      req,
      'deleteAnnouncement',
      `/crowdfunding/initiatives/${encodeURIComponent(initiativeId)}/announcements/${encodeURIComponent(announcementId)}`,
      {
        method: 'DELETE',
        noBody: true,
      }
    );
    logger.success(req, 'cf_delete_announcement', startTime, { announcementId });
  }

  public async getPresignedUrl(req: Request, contentType: string): Promise<PresignedURLResult> {
    const startTime = logger.startOperation(req, 'cf_get_presigned_url');

    const raw = await cfFetch<PresignedURLWire>(req, 'getPresignedUrl', '/crowdfunding/me/presigned-url', {
      method: 'POST',
      body: { content_type: contentType },
    });

    logger.success(req, 'cf_get_presigned_url', startTime);
    return {
      uploadUrl: raw.upload_url,
      destinationUrl: raw.destination_url,
      requiredHeaders: raw.required_headers,
    };
  }

  public async getInitiativeTransactions(
    req: Request,
    slug: string,
    type?: 'donations' | 'expenses',
    size?: number,
    from?: number,
    kind?: 'one-time' | 'recurring'
  ): Promise<CrowdfundingTransactionList | null> {
    const startTime = logger.startOperation(req, 'cf_get_initiative_transactions', { slug, type, size, from, kind });

    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (size != null) params.set('limit', String(size));
    if (from != null) params.set('offset', String(from));
    if (kind) params.set('kind', kind);
    const qs = params.toString();

    // /manage/transactions — creator or a writer on the attributed entity, any status; requires the user's bearer token
    const raw = await cfFetchNullable<BackendTransactionList>(
      req,
      'getInitiativeTransactions',
      `/crowdfunding/initiatives/${encodeURIComponent(slug)}/manage/transactions${qs ? `?${qs}` : ''}`
    );
    if (!raw) {
      logger.warning(req, 'cf_get_initiative_transactions', 'Initiative not found', { slug });
      return null;
    }

    logger.success(req, 'cf_get_initiative_transactions', startTime, { total: raw.total_count });

    return {
      data: raw.data.map(mapToTransaction),
      totalCount: raw.total_count,
      from: raw.from,
      size: raw.size,
    };
  }

  public async getMyInitiativeTransactions(
    req: Request,
    slug: string,
    type?: 'donations' | 'expenses',
    size?: number,
    from?: number,
    subscriptionOnly?: boolean
  ): Promise<CrowdfundingTransactionList | null> {
    const startTime = logger.startOperation(req, 'cf_get_my_initiative_transactions', { slug, type, size, from, subscriptionOnly });

    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (size != null) params.set('limit', String(size));
    if (from != null) params.set('offset', String(from));
    if (subscriptionOnly) params.set('subscriptionOnly', 'true');
    const qs = params.toString();

    // /crowdfunding/me/initiatives/{slug}/my-transactions — donor-scoped endpoint; returns the
    // authenticated caller's own contributions to the (published) initiative, regardless
    // of who owns it. Unlike the writer-scoped /manage/transactions endpoint, this works for any donor.
    const raw = await cfFetchNullable<BackendTransactionList>(
      req,
      'getMyInitiativeTransactions',
      `/crowdfunding/me/initiatives/${encodeURIComponent(slug)}/my-transactions${qs ? `?${qs}` : ''}`
    );
    if (!raw) {
      logger.warning(req, 'cf_get_my_initiative_transactions', 'Initiative not found', { slug });
      return null;
    }

    logger.success(req, 'cf_get_my_initiative_transactions', startTime, { total: raw.total_count });

    return {
      data: raw.data.map(mapToTransaction),
      totalCount: raw.total_count,
      from: raw.from,
      size: raw.size,
    };
  }
}
