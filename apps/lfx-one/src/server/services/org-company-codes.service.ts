// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_COMPANY_CODES_OPERATION,
  EVENT_SERVICE_COMPANY_SHARES_PATH,
  EVENT_SERVICE_REGISTRATION_SERVICE,
  ORG_COMPANY_CODE_SHARE_TIMEOUT_MS,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import type {
  EventCompanyCodeDocument,
  EventServiceCompanyEventShares,
  EventServiceCompanyCode,
  EventServiceCompanyCodeShareList,
  EventServiceEventSummary,
  MemberServiceB2bOrgResponse,
  OrgCompanyCodeReveal,
  OrgCompanyCodeRow,
  OrgCompanyCodeShareList,
  OrgCompanyCodeShareRequest,
  OrgCompanyCodeShareResult,
  OrgEventShareSummary,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { EventServiceEventsService } from './event-service-events.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * A company's event codes (#7721). The list is the query service's `company_event_code` documents, which never hold a
 * code and which it filters to what the signed-in person may read; a parent or child company's admin is admitted by the
 * platform's cascade, and no roll-up rule is added here. A code is revealed by the event service, one at a time, and
 * nothing here logs a body.
 */
export class OrgCompanyCodesService {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly events: Pick<EventServiceEventsService, 'details'> = new EventServiceEventsService()
  ) {}

  public async list(req: Request, orgUid: string): Promise<OrgCompanyCodeRow[]> {
    const documents = await this.documents(req, orgUid);
    const summaries = await this.summariesFor(req, documents);
    return documents.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((document) => this.toRow(document, summaries.get(document.event_uid)));
  }

  /** The company's email domains, for flagging an address before it is sent. A record that can't be read flags nothing. */
  public async domains(req: Request, orgUid: string): Promise<string[]> {
    try {
      const org = await this.proxy.proxyRequest<MemberServiceB2bOrgResponse>(req, 'LFX_V2_SERVICE', `/b2b_orgs/${encodeURIComponent(orgUid)}`, 'GET');
      const domains = [org?.primary_domain, ...(org?.domain_aliases ?? [])];
      return [
        ...new Set(
          domains
            .map((domain) =>
              domain
                ?.trim()
                .toLowerCase()
                .replace(/^www\./, '')
            )
            .filter((domain): domain is string => !!domain)
        ),
      ];
    } catch (error) {
      logger.warning(req, EVENT_COMPANY_CODES_OPERATION, 'The company domains could not be read', { org_uid: orgUid, err: error });
      return [];
    }
  }

  public async reveal(req: Request, orgUid: string, codeUid: string): Promise<OrgCompanyCodeReveal> {
    const path = await this.codePath(req, orgUid, codeUid);
    const answer = await this.proxy.proxyRequest<EventServiceCompanyCode>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, 'GET');
    return { code: answer.code };
  }

  public async shares(req: Request, orgUid: string, codeUid: string): Promise<OrgCompanyCodeShareList> {
    return this.sharesAt(req, `${await this.codePath(req, orgUid, codeUid)}/shares`);
  }

  public async share(
    req: Request,
    orgUid: string,
    codeUid: string,
    idempotencyKey: string,
    body: OrgCompanyCodeShareRequest
  ): Promise<OrgCompanyCodeShareResult> {
    return this.shareAt(req, `${await this.codePath(req, orgUid, codeUid)}/shares`, idempotencyKey, body);
  }

  /** People each event was shared with without a code. A `404` or `501` is a service without the route (#7832 D11). */
  public async eventShareSummary(req: Request, orgUid: string): Promise<OrgEventShareSummary> {
    try {
      const path = `${EVENT_SERVICE_COMPANY_SHARES_PATH}/${encodeURIComponent(orgUid)}`;
      const answer = await this.proxy.proxyRequest<EventServiceCompanyEventShares>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, 'GET');
      return { sharingAvailable: true, events: (answer?.events ?? []).map((event) => ({ eventUid: event.event_uid, sharedCount: event.shared_count })) };
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      if (status === 404 || status === 501) return { sharingAvailable: false, events: [] };
      throw error;
    }
  }

  public eventShares(req: Request, orgUid: string, eventUid: string): Promise<OrgCompanyCodeShareList> {
    return this.sharesAt(req, this.eventSharePath(orgUid, eventUid));
  }

  /** `eventSlug` is the server's own reading of the event, never the caller's. */
  public shareEvent(
    req: Request,
    orgUid: string,
    eventUid: string,
    idempotencyKey: string,
    body: OrgCompanyCodeShareRequest,
    eventSlug?: string
  ): Promise<OrgCompanyCodeShareResult> {
    const slug = eventSlug && SHARE_KIT_SLUG_PATTERN.test(eventSlug) ? { event_slug: eventSlug } : {};
    return this.shareAt(req, this.eventSharePath(orgUid, eventUid), idempotencyKey, { ...body, ...slug });
  }

  private eventSharePath(orgUid: string, eventUid: string): string {
    return `/events/${encodeURIComponent(eventUid)}/companies/${encodeURIComponent(orgUid)}/shares`;
  }

  private async sharesAt(req: Request, path: string): Promise<OrgCompanyCodeShareList> {
    const answer = await this.proxy.proxyRequest<EventServiceCompanyCodeShareList>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, 'GET');
    return {
      shares: (answer?.shares ?? []).map((share) => ({
        email: share.email,
        sentAt: share.sent_at,
        sentByName: share.sent_by_name ?? '',
        status: share.status === 'registered' ? 'registered' : 'sent',
      })),
    };
  }

  private async shareAt(req: Request, path: string, idempotencyKey: string, body: object): Promise<OrgCompanyCodeShareResult> {
    const answer = await this.proxy.proxyRequest<OrgCompanyCodeShareResult>(
      req,
      EVENT_SERVICE_REGISTRATION_SERVICE,
      path,
      'POST',
      undefined,
      body,
      { 'Idempotency-Key': idempotencyKey },
      { timeoutMs: ORG_COMPANY_CODE_SHARE_TIMEOUT_MS }
    );
    return {
      sent: answer?.sent ?? [],
      refused: (answer?.refused ?? []).map((refusal) => ({ email: refusal.email, reason: refusal.reason })),
    };
  }

  /** The event is the index's answer, never the caller's, and only a code of this company is looked for. */
  private async codePath(req: Request, orgUid: string, codeUid: string): Promise<string> {
    const document = (await this.documents(req, orgUid, codeUid)).find((candidate) => candidate.uid === codeUid);
    if (!document) {
      throw new ResourceNotFoundError('Company code', codeUid, { operation: EVENT_COMPANY_CODES_OPERATION, service: EVENT_COMPANY_CODES_OPERATION });
    }
    return `/events/${encodeURIComponent(document.event_uid)}/companies/${encodeURIComponent(orgUid)}/company-codes/${encodeURIComponent(codeUid)}`;
  }

  /** The company's code documents, or with `codeUid` that one alone. */
  private async documents(req: Request, orgUid: string, codeUid?: string): Promise<EventCompanyCodeDocument[]> {
    const documents = await fetchAllQueryResources<EventCompanyCodeDocument>(
      req,
      (pageToken) =>
        this.proxy.proxyRequest<QueryServiceResponse<EventCompanyCodeDocument>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          v: '1',
          type: 'company_event_code',
          tags: `b2b_org_uid:${orgUid}`,
          ...(codeUid && { filters: [`uid:${codeUid}`] }),
          page_size: 200,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    return documents.filter((document) => document.company_uid === orgUid);
  }

  /** The event service's details of each event: its dates and city, and the name of one stored with the event ID as its slug. */
  private async summariesFor(req: Request, documents: EventCompanyCodeDocument[]): Promise<Map<string, EventServiceEventSummary>> {
    const uids = [...new Set(documents.map((document) => document.event_uid))];
    const summaries = await Promise.all(uids.map(async (uid) => [uid, await this.events.details(req, uid)] as const));
    return new Map(summaries.filter((entry): entry is readonly [string, EventServiceEventSummary] => !!entry[1]));
  }

  /** Built field by field: only these reach the browser. */
  private toRow(document: EventCompanyCodeDocument, summary?: EventServiceEventSummary): OrgCompanyCodeRow {
    const unnamed = document.event_slug === document.event_uid;
    return {
      uid: document.uid,
      eventUid: document.event_uid,
      eventName: (unnamed && summary?.name) || document.event_name,
      eventSlug: document.event_slug,
      method: document.method,
      value: document.value,
      currency: document.currency,
      capacity: document.capacity,
      used: document.used,
      expiresOn: document.expires_on,
      active: document.active,
      codeHint: document.code_hint ?? '',
      ...(typeof document.shared_count === 'number' ? { sharedCount: document.shared_count } : {}),
      ...(summary?.startDate ? { startDate: summary.startDate } : {}),
      ...(summary?.endDate ? { endDate: summary.endDate } : {}),
      ...(summary?.location ? { location: summary.location } : {}),
    };
  }
}
