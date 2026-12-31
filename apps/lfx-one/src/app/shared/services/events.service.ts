// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import { ORG_EVENTS_CODE_EVENTS_QUERY_PARAM, ORG_EVENTS_ONLY_CODE_EVENTS_QUERY_PARAM } from '@lfx-one/shared/constants';
import { HttpClient, HttpErrorResponse, HttpParams, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  EventsResponse,
  EventCompanyCodeIssued,
  MyCompanyCodeList,
  OrgCompanyCodeShareList,
  OrgCompanyCodeShareRequest,
  OrgCompanyCodeShareResult,
  OrgEventShareSummary,
  EventCompanyCodeList,
  EventCompanyCodeRequest,
  EventCompanyCodeStaffRow,
  EventWorkspace,
  OrgItem,
  OrgItemsResponse,
  GetCertificateParams,
  GetEventOrganizationsParams,
  GetEventRequestsParams,
  GetEventsParams,
  GetMyEventsParams,
  GetOrgEventsParams,
  GetTravelFundEventsParams,
  GetUpcomingCountriesResponse,
  MyEventOrganizationsResponse,
  MyEventsResponse,
  MyPassResponse,
  OrgEventAttendeesDrawerResponse,
  OrgCompanyCodeList,
  OrgCompanyCodeReveal,
  OrgEventFoundationsResponse,
  OrgEventSpeakersResponse,
  OrgEventsResponse,
  OrgEventsSummary,
  OrgCreateRequest,
  OrgSearchResponse,
  OrgSearchResult,
  RequestType,
  TravelFundApplication,
  TravelFundApplicationResponse,
  TravelFundEmails,
  TravelFundOnlinePresence,
  TravelFundRequestsResponse,
  VisaRequestApplication,
  VisaRequestApplicationResponse,
  VisaRequestsResponse,
} from '@lfx-one/shared/interfaces';
import { catchError, map, Observable, of } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class EventsService {
  private readonly http = inject(HttpClient);

  /** Foundation lens event workspace (#6720): one event's pacing, sponsorship and after-event numbers, read-only. */
  public getEventWorkspace(foundationSlug: string, eventId: string): Observable<EventWorkspace> {
    return this.http.get<EventWorkspace>(`/api/foundations/${encodeURIComponent(foundationSlug)}/events/${encodeURIComponent(eventId)}/workspace`);
  }

  /** Company codes issued for one workspace event (#7720). Any error means the caller is not offered the panel. */
  public getCompanyCodes(foundationSlug: string, eventId: string): Observable<EventCompanyCodeList> {
    return this.http.get<EventCompanyCodeList>(this.companyCodesUrl(foundationSlug, eventId));
  }

  /** Issues a code. The answer holds the code: keep it in memory only. Reuse the key to recover a lost answer. */
  public createCompanyCode(foundationSlug: string, eventId: string, body: EventCompanyCodeRequest, idempotencyKey: string): Observable<EventCompanyCodeIssued> {
    return this.http.post<EventCompanyCodeIssued>(this.companyCodesUrl(foundationSlug, eventId), body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  /** Moves a company code's last day later (#7866). */
  public extendCompanyCodeExpiry(
    foundationSlug: string,
    eventId: string,
    codeUid: string,
    expiresOn: string,
    idempotencyKey: string
  ): Observable<EventCompanyCodeStaffRow> {
    return this.http.post<EventCompanyCodeStaffRow>(
      `${this.companyCodesUrl(foundationSlug, eventId)}/${encodeURIComponent(codeUid)}/expiry`,
      { expiresOn },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
  }

  /** Raises a company code's total uses (#7832). */
  public addCompanyCodeUses(
    foundationSlug: string,
    eventId: string,
    codeUid: string,
    capacity: number,
    idempotencyKey: string
  ): Observable<EventCompanyCodeStaffRow> {
    return this.http.post<EventCompanyCodeStaffRow>(
      `${this.companyCodesUrl(foundationSlug, eventId)}/${encodeURIComponent(codeUid)}/capacity`,
      { capacity },
      { headers: { 'Idempotency-Key': idempotencyKey } }
    );
  }

  /** Companies (`b2b_org`) matching a name, for the company code picker. Null when the search could not be made. */
  public searchCompanies(name: string): Observable<OrgItem[] | null> {
    return this.http.get<OrgItemsResponse>('/api/nav/org-items', { params: { name } }).pipe(
      // The endpoint reports an outage as a 200 with `upstream_failed`.
      map((response) => (response.upstream_failed && response.items.length === 0 ? null : response.items)),
      catchError((error: HttpErrorResponse) => {
        console.error('Company search failed', error.status);
        return of(null);
      })
    );
  }

  /** The signed-in user's wallet pass for one event; 404 when the pass is not offered or they are not registered (#6561). */
  public getMyPass(slug: string | null, eventId?: string): Observable<MyPassResponse> {
    // `eventId` is the EVENT_ID of the registration row; the server decides whether it is usable and otherwise falls back to the event's config entry.
    // A row with no slug is keyed by its event id alone.
    if (!slug) {
      return this.http.get<MyPassResponse>(`/api/events/by-event/${encodeURIComponent(eventId ?? '')}/my-pass`);
    }
    const params = eventId ? new HttpParams().set('eventId', eventId) : undefined;
    return this.http.get<MyPassResponse>(`/api/events/${encodeURIComponent(slug)}/my-pass`, { params });
  }

  /**
   * Resolves a Google Wallet pass URL from `getMyPass` to the Save to Google Wallet link. The server creates the pass at Google on this call, so a Google
   * outage is an HTTP error here, which the caller handles, rather than a navigation to an error page.
   */
  public getGoogleSaveUrl(passUrl: string): Observable<{ url: string }> {
    return this.http.get<{ url: string }>(passUrl);
  }

  /** The Me lens "Recommended for you" card: at most three upcoming events, each with its resolved registration action. */
  public getRecommendedEvents(): Observable<MyEventsResponse> {
    return this.http.get<MyEventsResponse>('/api/events/recommended');
  }

  public getMyEvents(params: GetMyEventsParams = {}): Observable<MyEventsResponse> {
    let httpParams = new HttpParams();

    if (params.isPast !== undefined) httpParams = httpParams.set('isPast', String(params.isPast));
    if (params.eventId) httpParams = httpParams.set('eventId', params.eventId);
    if (params.projectName) httpParams = httpParams.set('projectName', params.projectName);
    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    if (params.role) httpParams = httpParams.set('role', params.role);
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.sortField) httpParams = httpParams.set('sortField', params.sortField);
    if (params.pageSize) httpParams = httpParams.set('pageSize', String(params.pageSize));
    if (params.offset !== undefined) httpParams = httpParams.set('offset', String(params.offset));
    if (params.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);
    if (params.registeredOnly) httpParams = httpParams.set('registeredOnly', 'true');
    if (params.startDateFrom) httpParams = httpParams.set('startDateFrom', params.startDateFrom);
    if (params.startDateTo) httpParams = httpParams.set('startDateTo', params.startDateTo);
    if (params.country) httpParams = httpParams.set('country', params.country);
    if (params.isVisaRequestAccepted) httpParams = httpParams.set('isVisaRequestAccepted', 'true');

    return this.http.get<MyEventsResponse>('/api/events', { params: httpParams });
  }

  public getTravelFundEvents(params: GetTravelFundEventsParams = {}): Observable<MyEventsResponse> {
    let httpParams = new HttpParams();

    if (params.eventId) httpParams = httpParams.set('eventId', params.eventId);
    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    if (params.startDateFrom) httpParams = httpParams.set('startDateFrom', params.startDateFrom);
    if (params.startDateTo) httpParams = httpParams.set('startDateTo', params.startDateTo);
    if (params.country) httpParams = httpParams.set('country', params.country);
    if (params.pageSize) httpParams = httpParams.set('pageSize', String(params.pageSize));
    if (params.offset !== undefined) httpParams = httpParams.set('offset', String(params.offset));

    return this.http.get<MyEventsResponse>('/api/events/travel-fund-events', { params: httpParams });
  }

  public getEvents(params: GetEventsParams = {}): Observable<EventsResponse> {
    let httpParams = new HttpParams();

    if (params.isPast !== undefined) httpParams = httpParams.set('isPast', String(params.isPast));
    if (params.eventId) httpParams = httpParams.set('eventId', params.eventId);
    if (params.projectNames && params.projectNames.length > 0) {
      params.projectNames.forEach((name) => {
        httpParams = httpParams.append('projectName', name);
      });
    }
    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.category) httpParams = httpParams.set('category', params.category);
    if (params.foundationSlug) httpParams = httpParams.set('foundationSlug', params.foundationSlug);
    if (params.sortField) httpParams = httpParams.set('sortField', params.sortField);
    if (params.pageSize) httpParams = httpParams.set('pageSize', String(params.pageSize));
    if (params.offset !== undefined) httpParams = httpParams.set('offset', String(params.offset));
    if (params.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);

    return this.http.get<EventsResponse>('/api/events/all', { params: httpParams });
  }

  public getEventOrganizations(params: GetEventOrganizationsParams = {}): Observable<MyEventOrganizationsResponse> {
    let httpParams = new HttpParams();

    if (params.projectName) httpParams = httpParams.set('projectName', params.projectName);
    if (params.isPast !== undefined) httpParams = httpParams.set('isPast', String(params.isPast));

    if (params.registeredOnly) httpParams = httpParams.set('registeredOnly', 'true');

    return this.http.get<MyEventOrganizationsResponse>('/api/events/organizations', { params: httpParams });
  }

  public getVisaRequests(params: GetEventRequestsParams = {}): Observable<VisaRequestsResponse> {
    let httpParams = new HttpParams();

    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.sortField) httpParams = httpParams.set('sortField', params.sortField);
    if (params.pageSize) httpParams = httpParams.set('pageSize', String(params.pageSize));
    if (params.offset !== undefined) httpParams = httpParams.set('offset', String(params.offset));
    if (params.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);

    return this.http.get<VisaRequestsResponse>('/api/events/visa-requests', { params: httpParams });
  }

  public getTravelFundRequests(params: GetEventRequestsParams = {}): Observable<TravelFundRequestsResponse> {
    let httpParams = new HttpParams();

    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.sortField) httpParams = httpParams.set('sortField', params.sortField);
    if (params.pageSize) httpParams = httpParams.set('pageSize', String(params.pageSize));
    if (params.offset !== undefined) httpParams = httpParams.set('offset', String(params.offset));
    if (params.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);

    return this.http.get<TravelFundRequestsResponse>('/api/events/travel-fund-requests', { params: httpParams });
  }

  public getUpcomingCountries(requestType?: RequestType): Observable<GetUpcomingCountriesResponse> {
    const params = requestType === 'travel-fund' ? new HttpParams().set('requestType', requestType) : undefined;
    return this.http.get<GetUpcomingCountriesResponse>('/api/events/countries', { params });
  }

  public submitVisaRequestApplication(payload: VisaRequestApplication): Observable<VisaRequestApplicationResponse> {
    return this.http.post<VisaRequestApplicationResponse>('/api/events/visa-applications', payload);
  }

  /** The signed-in user's linked GitHub account and LinkedIn pre-fill for the travel fund About Me step. */
  public getTravelFundOnlinePresence(): Observable<TravelFundOnlinePresence> {
    return this.http.get<TravelFundOnlinePresence>('/api/events/travel-fund-online-presence');
  }

  /** The emails the travel fund applicant can choose from: exactly the ones the server accepts on submit. */
  public getTravelFundEmails(): Observable<TravelFundEmails> {
    return this.http.get<TravelFundEmails>('/api/events/travel-fund-emails');
  }

  public submitTravelFundApplication(payload: TravelFundApplication): Observable<TravelFundApplicationResponse> {
    return this.http.post<TravelFundApplicationResponse>('/api/events/travel-fund-applications', payload);
  }

  public searchOrganizations(name: string): Observable<OrgSearchResponse> {
    const params = new HttpParams().set('name', name);

    return this.http.get<OrgSearchResponse>('/api/events/search-organizations', { params });
  }

  /** Companies whose website matches `website`, checked before a company is added from the Company field. */
  public findOrganizationsByDomain(website: string): Observable<OrgSearchResponse> {
    const params = new HttpParams().set('website', website);

    return this.http.get<OrgSearchResponse>('/api/events/organizations-by-domain', { params });
  }

  /** Adds a company to organization-service from the Company field and returns it for selection. */
  public createOrganization(payload: OrgCreateRequest): Observable<OrgSearchResult> {
    return this.http.post<OrgSearchResult>('/api/events/create-organization', payload);
  }

  /** A company's event codes, for its admins (#7721). The list never holds a code. */
  public getOrgCompanyCodes(orgUid: string): Observable<OrgCompanyCodeList> {
    return this.http.get<OrgCompanyCodeList>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/events/company-codes`);
  }

  /** Reveals one code. Keep it out of logs, storage, analytics and the address bar. */
  public getOrgCompanyCode(orgUid: string, codeUid: string): Observable<OrgCompanyCodeReveal> {
    return this.http.get<OrgCompanyCodeReveal>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/events/company-codes/${encodeURIComponent(codeUid)}/code`);
  }

  public getOrgCompanyCodeShares(orgUid: string, codeUid: string): Observable<OrgCompanyCodeShareList> {
    return this.http.get<OrgCompanyCodeShareList>(this.orgCompanyCodeSharesUrl(orgUid, codeUid));
  }

  /** Emails a code to company addresses. Reuse the key to recover a lost answer. */
  public shareOrgCompanyCode(orgUid: string, codeUid: string, body: OrgCompanyCodeShareRequest, idempotencyKey: string): Observable<OrgCompanyCodeShareResult> {
    return this.http.post<OrgCompanyCodeShareResult>(this.orgCompanyCodeSharesUrl(orgUid, codeUid), body, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  /** People each event was shared with without a code (#7832). */
  public getOrgEventShareSummary(orgUid: string): Observable<OrgEventShareSummary> {
    return this.http.get<OrgEventShareSummary>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/events/shares`);
  }

  public getOrgEventShares(orgUid: string, eventId: string): Observable<OrgCompanyCodeShareList> {
    return this.http.get<OrgCompanyCodeShareList>(this.orgEventSharesUrl(orgUid, eventId));
  }

  /** Emails an event's register link to company addresses. Reuse the key to recover a lost answer. */
  public shareOrgEvent(orgUid: string, eventId: string, body: OrgCompanyCodeShareRequest, idempotencyKey: string): Observable<OrgCompanyCodeShareResult> {
    return this.http.post<OrgCompanyCodeShareResult>(this.orgEventSharesUrl(orgUid, eventId), body, { headers: { 'Idempotency-Key': idempotencyKey } });
  }

  /** Company codes shared with the signed-in person. Each carries its code: keep it out of logs and links. */
  public getMyCompanyCodes(): Observable<MyCompanyCodeList> {
    return this.http.get<MyCompanyCodeList>('/api/events/company-codes/mine');
  }

  public getOrgEventsSummary(
    accountId: string,
    params: Pick<GetOrgEventsParams, 'eventScope' | 'foundation' | 'range' | 'company' | 'codeEvents'> = {}
  ): Observable<OrgEventsSummary> {
    return this.http.get<OrgEventsSummary>(`/api/orgs/${encodeURIComponent(accountId)}/lens/events/summary`, { params: this.orgEventsFilterParams(params) });
  }

  public getOrgEventFoundations(
    accountId: string,
    params: Pick<GetOrgEventsParams, 'eventScope' | 'codeEvents'> = {}
  ): Observable<OrgEventFoundationsResponse> {
    return this.http.get<OrgEventFoundationsResponse>(`/api/orgs/${encodeURIComponent(accountId)}/lens/events/foundations`, {
      params: this.orgEventsFilterParams(params),
    });
  }

  public getEventAttendees(
    accountId: string,
    eventId: string,
    params: Pick<GetOrgEventsParams, 'participation' | 'range' | 'searchQuery' | 'company'> = {}
  ): Observable<OrgEventAttendeesDrawerResponse> {
    let httpParams = this.orgEventsFilterParams(params);
    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    return this.http.get<OrgEventAttendeesDrawerResponse>(`/api/orgs/${encodeURIComponent(accountId)}/lens/events/${encodeURIComponent(eventId)}/attendees`, {
      params: httpParams,
    });
  }

  public getEventSpeakers(
    accountId: string,
    eventId: string,
    params: Pick<GetOrgEventsParams, 'searchQuery' | 'company'> = {}
  ): Observable<OrgEventSpeakersResponse> {
    let httpParams = this.orgEventsFilterParams(params);
    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    return this.http.get<OrgEventSpeakersResponse>(`/api/orgs/${encodeURIComponent(accountId)}/lens/events/${encodeURIComponent(eventId)}/speakers`, {
      params: httpParams,
    });
  }

  // Called by the upcoming/past events table — wired in LFXV2-1899.
  public getOrgEvents(accountId: string, params: GetOrgEventsParams = {}): Observable<OrgEventsResponse> {
    let httpParams = new HttpParams();

    if (params.isPast !== undefined) httpParams = httpParams.set('isPast', String(params.isPast));
    if (params.searchQuery) httpParams = httpParams.set('searchQuery', params.searchQuery);
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.pageSize) httpParams = httpParams.set('pageSize', String(params.pageSize));
    if (params.offset !== undefined) httpParams = httpParams.set('offset', String(params.offset));
    if (params.sortField) httpParams = httpParams.set('sortField', params.sortField);
    if (params.sortOrder) httpParams = httpParams.set('sortOrder', params.sortOrder);
    httpParams = this.orgEventsFilterParams(params, httpParams);

    return this.http.get<OrgEventsResponse>(`/api/orgs/${encodeURIComponent(accountId)}/lens/events`, { params: httpParams });
  }

  public getCertificate(params: GetCertificateParams): Observable<HttpResponse<Blob>> {
    let httpParams = new HttpParams();

    if (params.eventId) httpParams = httpParams.set('eventId', params.eventId);

    return this.http.get('/api/events/certificate', { params: httpParams, responseType: 'blob', observe: 'response' });
  }

  public getVisaLetter(eventId: string): Observable<HttpResponse<Blob>> {
    const params = new HttpParams().set('eventId', eventId);

    return this.http.get('/api/events/visa-letter', { params, responseType: 'blob', observe: 'response' });
  }

  /** The Events filters (lfx-self-serve#4598) a request carries; a missing or empty one is left to the server's default. */
  private orgEventsFilterParams(
    params: Pick<GetOrgEventsParams, 'participation' | 'eventScope' | 'foundation' | 'range' | 'company' | 'codeEvents' | 'onlyCodeEvents'>,
    base: HttpParams = new HttpParams()
  ): HttpParams {
    let httpParams = base;
    if (params.codeEvents?.length) httpParams = httpParams.set(ORG_EVENTS_CODE_EVENTS_QUERY_PARAM, params.codeEvents.join(','));
    if (params.onlyCodeEvents) httpParams = httpParams.set(ORG_EVENTS_ONLY_CODE_EVENTS_QUERY_PARAM, 'true');
    if (params.participation) httpParams = httpParams.set('participation', params.participation);
    if (params.eventScope) httpParams = httpParams.set('eventScope', params.eventScope);
    if (params.foundation) httpParams = httpParams.set('foundation', params.foundation);
    if (params.range) httpParams = httpParams.set('range', params.range);
    if (params.company) httpParams = httpParams.set('company', params.company);
    return httpParams;
  }

  private orgCompanyCodeSharesUrl(orgUid: string, codeUid: string): string {
    return `/api/orgs/${encodeURIComponent(orgUid)}/lens/events/company-codes/${encodeURIComponent(codeUid)}/shares`;
  }

  private orgEventSharesUrl(orgUid: string, eventId: string): string {
    return `/api/orgs/${encodeURIComponent(orgUid)}/lens/events/${encodeURIComponent(eventId)}/shares`;
  }

  private companyCodesUrl(foundationSlug: string, eventId: string): string {
    return `/api/foundations/${encodeURIComponent(foundationSlug)}/events/${encodeURIComponent(eventId)}/company-codes`;
  }
}
