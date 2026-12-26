// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_COMPANY_CODES_OPERATION, EVENT_SERVICE_REGISTRATION_SERVICE } from '@lfx-one/shared/constants';
import type {
  EventCompanyCodeDocument,
  EventServiceCompanyCode,
  OrgCompanyCodeReveal,
  OrgCompanyCodeRow,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { EventServiceEventsService } from './event-service-events.service';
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
    const names = await this.namesFor(req, documents);
    return documents
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((document) => {
        const name = names.get(document.event_uid);
        return name ? { ...this.toRow(document), eventName: name } : this.toRow(document);
      });
  }

  public async reveal(req: Request, orgUid: string, codeUid: string): Promise<OrgCompanyCodeReveal> {
    // The event is the index's answer, never the caller's, and only a code of this company is looked for.
    const document = (await this.documents(req, orgUid)).find((candidate) => candidate.uid === codeUid);
    if (!document) {
      throw new ResourceNotFoundError('Company code', codeUid, { operation: EVENT_COMPANY_CODES_OPERATION, service: EVENT_COMPANY_CODES_OPERATION });
    }
    const path = `/events/${encodeURIComponent(document.event_uid)}/companies/${encodeURIComponent(orgUid)}/company-codes/${encodeURIComponent(codeUid)}`;
    const answer = await this.proxy.proxyRequest<EventServiceCompanyCode>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, 'GET');
    return { code: answer.code };
  }

  private async documents(req: Request, orgUid: string): Promise<EventCompanyCodeDocument[]> {
    const documents = await fetchAllQueryResources<EventCompanyCodeDocument>(
      req,
      (pageToken) =>
        this.proxy.proxyRequest<QueryServiceResponse<EventCompanyCodeDocument>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          v: '1',
          type: 'company_event_code',
          tags: `b2b_org_uid:${orgUid}`,
          page_size: 200,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    return documents.filter((document) => document.company_uid === orgUid);
  }

  /** A code stored with the event ID as its slug has no name either: the event's details give one, when the service has them. */
  private async namesFor(req: Request, documents: EventCompanyCodeDocument[]): Promise<Map<string, string>> {
    const unnamed = [...new Set(documents.filter((document) => document.event_slug === document.event_uid).map((document) => document.event_uid))];
    const summaries = await Promise.all(unnamed.map(async (uid) => [uid, (await this.events.details(req, uid))?.name] as const));
    return new Map(summaries.filter((entry): entry is readonly [string, string] => !!entry[1]));
  }

  /** Built field by field: only these reach the browser. */
  private toRow(document: EventCompanyCodeDocument): OrgCompanyCodeRow {
    return {
      uid: document.uid,
      eventName: document.event_name,
      eventSlug: document.event_slug,
      method: document.method,
      value: document.value,
      currency: document.currency,
      capacity: document.capacity,
      used: document.used,
      expiresOn: document.expires_on,
      active: document.active,
    };
  }
}
