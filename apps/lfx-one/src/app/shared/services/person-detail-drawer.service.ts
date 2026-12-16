// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import type {
  OrgAllEmployeeDetail,
  OrgCompanyEmailsUnavailableReason,
  OrgDrawerDetailResult,
  OrgDrawerKeyContactsResult,
  OrgKeyContactAssignment,
  OrgPersonCompanyEmailsResponse,
  OrgPersonKeyContactsResponse,
  PersonDrawerContext,
  PersonDrawerTab,
} from '@lfx-one/shared/interfaces';
import { keyContactEmailLookupIds } from '@lfx-one/shared/utils';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { catchError, map, Observable, of, switchMap } from 'rxjs';

/** The opener supplied nothing to look up: no address request is made. */
const NO_IDENTITY_COMPANY_EMAILS: OrgPersonCompanyEmailsResponse = {
  companyEmails: [],
  primaryEmail: null,
  companyEmailsStatus: 'unavailable',
  companyEmailsReason: 'no_identity',
};

/** A CDP company has no Salesforce account, so no company addresses: no address request is made. */
const NO_COMPANY_ACCOUNT_EMAILS: OrgPersonCompanyEmailsResponse = {
  companyEmails: [],
  primaryEmail: null,
  companyEmailsStatus: 'unavailable',
  companyEmailsReason: 'no_company_account',
};

/** No identity to look up, or the opener already supplied the roles: either way the request is not made. */
const NO_KEY_CONTACTS: OrgDrawerKeyContactsResult = { assignments: [], status: 'unidentified', error: false };

/** The person's API base: keyed on the warehouse personKey when the opener has one, else on the LF username (resolved server-side). */
function personPath(orgUid: string, context: PersonDrawerContext | null): string | null {
  const people = `/api/orgs/${encodeURIComponent(orgUid)}/lens/people`;
  if (context?.personKey) {
    return `${people}/${encodeURIComponent(context.personKey)}`;
  }
  return context?.username ? `${people}/by-username/${encodeURIComponent(context.username)}` : null;
}

/**
 * The company-address request for the opener's identity: the person key's, else the key-contact records' (the server
 * derives their LF username from the org's assignments, so none travels in the URL), else the username's; `null` when
 * the opener supplied none of them.
 */
function companyEmailsRequest(orgUid: string, context: PersonDrawerContext | null): { url: string; params?: Record<string, string> } | null {
  const keyContactIds = context?.personKey ? [] : keyContactEmailLookupIds(context?.keyContactIds);
  if (keyContactIds.length) {
    return { url: `/api/orgs/${encodeURIComponent(orgUid)}/lens/people/by-key-contact/company-emails`, params: { ids: keyContactIds.join(',') } };
  }
  const path = personPath(orgUid, context);
  if (!path) {
    return null;
  }
  // A live-only person resolves against the directory the opener showed, which the page has already warmed.
  const view = context?.directoryView;
  return { url: `${path}/company-emails`, params: view ? { range: view.range, projectScope: view.projectScope } : undefined };
}

/**
 * Cross-page open state + detail fetch for the shared person-detail drawer (LFXV2-2195). Activity and company
 * addresses are two independent requests: the address read is a live warehouse view that takes seconds, so the
 * drawer renders activity as soon as it arrives and fills in the address line when it lands.
 */
@Injectable({
  providedIn: 'root',
})
export class PersonDetailDrawerService {
  private readonly http = inject(HttpClient);
  private readonly lensCompany = inject(OrgOverviewCompanyService);

  private readonly _activeContext = signal<PersonDrawerContext | null>(null);
  public readonly activeContext = this._activeContext.asReadonly();

  private readonly _activeTab = signal<PersonDrawerTab>('events');
  public readonly activeTab = this._activeTab.asReadonly();

  // The roles read costs a company-address lookup, which is the slow Snowflake view the header's own read was
  // split out of. Most drawer opens never visit this tab, so it is fetched only once the tab is actually asked
  // for — and stays fetched for that person afterwards, so flipping back and forth does not refetch.
  private readonly _keyContactsRequested = signal(false);
  /** The organization the open context was supplied under; roles handed over by an opener belong to it alone. */
  private readonly _openedOrgUid = signal<string | null | undefined>(undefined);
  /** The selection the drawer was opened under; an opener's own organization (a roll-up row's company) holds only while it stays selected. */
  private readonly _openedSelectedUid = signal<string | null | undefined>(undefined);
  // The company on screen: the selected account, or a CDP company on its People page (lfx-self-serve#2092).
  private readonly selectedUid = computed(() => this.lensCompany.company().lensKey);
  /** A CDP company has no key contacts or company addresses: the drawer shows both unavailable and requests neither. */
  public readonly isCdp = this.lensCompany.isCdp;
  private readonly openerOrganization = computed(() => {
    const organization = this._activeContext()?.organization;
    return organization && this._openedSelectedUid() === this.selectedUid() ? organization : null;
  });

  public readonly orgUid = computed(() => this.openerOrganization()?.accountId ?? this.selectedUid());
  // Activity, addresses and roles are separate requests off the same key, so none waits on another.
  private readonly detailRequest = computed(() => ({ orgUid: this.orgUid(), context: this._activeContext(), cdp: this.isCdp() }));
  /**
   * Opener-supplied roles, but only while the organization they were read under is still selected. The
   * drawer stays open across an account switch and every other read drops its stale answer at once; a
   * static array on the context would otherwise keep showing one organization's roles under another's
   * name, and suppress the fetch that would have corrected them.
   */
  private readonly suppliedKeyContacts = computed<OrgKeyContactAssignment[] | null>(() => {
    const supplied = this._activeContext()?.keyContactAssignments;
    return supplied && this._openedOrgUid() === this.orgUid() ? supplied : null;
  });
  /** The opener's Former tag, likewise only while its organization is still selected: employment status is per organization. */
  public readonly isFormer = computed(() => !!this._activeContext()?.isFormer && this._openedOrgUid() === this.orgUid());
  private readonly keyContactsRequest = computed(() => ({
    ...this.detailRequest(),
    keyContactsRequested: this._keyContactsRequested(),
    supplied: this.suppliedKeyContacts(),
  }));
  // Bumped by `retryCompanyEmails`: re-issues the address request alone, never the activity or roles reads.
  private readonly _emailsRetry = signal(0);
  private readonly emailsRequest = computed(() => ({ ...this.detailRequest(), retry: this._emailsRetry() }));
  public readonly isOpen = computed(() => this._activeContext() !== null);

  private readonly detailResult = toSignal(
    toObservable(this.detailRequest).pipe(
      switchMap((request): Observable<OrgDrawerDetailResult & { request: typeof request }> => {
        const path = request.orgUid ? personPath(request.orgUid, request.context) : null;
        if (!path) {
          return of({ request, detail: null, error: false });
        }
        // The Maintainer pills follow the range the opener listed the person in; without one the BFF uses the Org Lens default range.
        // An opener with code filters gets its own row's Code counts in that range; without them, the trailing 12 months' commits.
        const range = request.context?.range;
        const codeFilters = request.context?.codeFilters;
        const teamMembers = request.context?.teamMembers;
        const orgScope = request.context?.orgScope;
        const params = {
          ...(range ? { range } : {}),
          ...(codeFilters ?? {}),
          ...(codeFilters && teamMembers ? { teamMembers } : {}),
          ...(codeFilters && orgScope ? { orgScope } : {}),
        };
        return this.http.get<OrgAllEmployeeDetail | null>(`${path}/detail`, { params }).pipe(
          map((detail) => ({ request, detail, error: false })),
          catchError((err: unknown) => {
            console.error('Failed to load person detail:', err);
            return of({ request, detail: null, error: true });
          })
        );
      })
    ),
    { initialValue: null }
  );

  private readonly emailsResult = toSignal(
    toObservable(this.emailsRequest).pipe(
      switchMap((request): Observable<OrgPersonCompanyEmailsResponse & { request: typeof request }> => {
        if (request.cdp) {
          return of({ request, ...NO_COMPANY_ACCOUNT_EMAILS });
        }
        const lookup = request.orgUid ? companyEmailsRequest(request.orgUid, request.context) : null;
        // Nobody to look up: no address request at all.
        if (!lookup) {
          return of({ request, ...NO_IDENTITY_COMPANY_EMAILS });
        }
        return this.http.get<OrgPersonCompanyEmailsResponse>(lookup.url, { params: lookup.params }).pipe(
          // Only a resolved lookup may expose addresses; a missing status surfaces as an email error.
          map((response) => {
            const resolved = response.companyEmailsStatus === 'resolved';
            return {
              request,
              companyEmails: resolved ? response.companyEmails : [],
              primaryEmail: resolved ? (response.primaryEmail ?? null) : null,
              keyContactRecordEmails: resolved ? (response.keyContactRecordEmails ?? []) : [],
              companyEmailsStatus: response.companyEmailsStatus,
              companyEmailsReason: response.companyEmailsReason,
            };
          }),
          // A failed optional address lookup never turns into a detail error.
          catchError((emailError: unknown) => {
            console.error('Failed to load company emails:', emailError);
            return of({ request, companyEmails: [], primaryEmail: null, companyEmailsStatus: 'failed' as const });
          })
        );
      })
    ),
    { initialValue: null }
  );

  private readonly keyContactsResult = toSignal(
    toObservable(this.keyContactsRequest).pipe(
      switchMap((request): Observable<OrgDrawerKeyContactsResult & { request: typeof request }> => {
        const path = request.orgUid ? personPath(request.orgUid, request.context) : null;
        // Tab never opened, nothing to look up, the opener handed us the roles already, or a CDP company — no request at all.
        if (!path || !request.keyContactsRequested || request.supplied || request.cdp) {
          return of({ request, ...NO_KEY_CONTACTS });
        }
        // The person-key route resolves the roster username itself; nothing identity-bearing goes in the URL.
        return this.http.get<OrgPersonKeyContactsResponse>(`${path}/key-contacts`).pipe(
          // A missing status is a failure, never a verified empty — same rule as the address read.
          map((response) => ({ request, ...response, status: response.status ?? 'failed', error: false })),
          // A failed roles read is its own state; it never turns into a detail error.
          catchError((keyContactsError: unknown) => {
            console.error('Failed to load key contact roles:', keyContactsError);
            return of({ request, assignments: [], status: 'failed' as const, error: true });
          })
        );
      })
    ),
    { initialValue: null }
  );

  // toObservable starts on the next effect flush and toSignal retains the last response until then;
  // match each whole request synchronously so nothing leaks to a newly opened person.
  private readonly currentDetail = computed(() => {
    const result = this.detailResult();
    return this._activeContext() && this.orgUid() && result?.request === this.detailRequest() ? result : null;
  });
  private readonly currentEmails = computed(() => {
    const result = this.emailsResult();
    return this._activeContext() && this.orgUid() && result?.request === this.emailsRequest() ? result : null;
  });

  private readonly currentKeyContacts = computed(() => {
    const result = this.keyContactsResult();
    return this._activeContext() && this.orgUid() && result?.request === this.keyContactsRequest() ? result : null;
  });

  public readonly loading = computed(() => {
    const { orgUid, context } = this.detailRequest();
    return !!(orgUid && context && (context.personKey || context.username) && !this.currentDetail());
  });
  public readonly error = computed(() => this.currentDetail()?.error ?? false);
  public readonly detail = computed<OrgAllEmployeeDetail | null>(() => this.currentDetail()?.detail ?? null);

  public readonly emailsLoading = computed(() => {
    const { orgUid, context, cdp } = this.detailRequest();
    return !!(orgUid && context && !cdp && companyEmailsRequest(orgUid, context) && !this.currentEmails());
  });
  public readonly emailError = computed(() => {
    const result = this.currentEmails();
    return !!result && result.companyEmailsStatus !== 'resolved' && result.companyEmailsStatus !== 'unavailable';
  });
  /** Why no address could be looked up or confirmed; `null` unless the lookup answered `unavailable` (a missing reason reads as `unconfirmed`). */
  public readonly companyEmailsUnavailableReason = computed<OrgCompanyEmailsUnavailableReason | null>(() => {
    const result = this.currentEmails();
    return result?.companyEmailsStatus === 'unavailable' ? (result.companyEmailsReason ?? 'unconfirmed') : null;
  });
  public readonly companyEmailsResolved = computed(() => this.currentEmails()?.companyEmailsStatus === 'resolved');
  public readonly companyEmails = computed<string[]>(() => this.currentEmails()?.companyEmails ?? []);
  public readonly primaryCompanyEmail = computed<string | null>(() => this.currentEmails()?.primaryEmail ?? null);
  /** The listed addresses known only from a key-contact record. */
  public readonly keyContactRecordEmails = computed<string[]>(() => this.currentEmails()?.keyContactRecordEmails ?? []);
  /** The display name of the organization the person is read under, for the address copy; `company` when it has none yet. */
  public readonly companyName = computed(() => (this.openerOrganization()?.name ?? this.lensCompany.company().name)?.trim() || 'company');

  /** Supplied roles win over the fetch, the way `governanceSeats` does for Governance. */
  public readonly keyContacts = computed<OrgKeyContactAssignment[]>(() => this.suppliedKeyContacts() ?? this.currentKeyContacts()?.assignments ?? []);
  public readonly keyContactsLoading = computed(() => {
    const { orgUid, context, keyContactsRequested, cdp } = this.keyContactsRequest();
    return !!(
      keyContactsRequested &&
      !cdp &&
      orgUid &&
      context &&
      !this.suppliedKeyContacts() &&
      (context.personKey || context.username) &&
      !this.currentKeyContacts()
    );
  });
  /** A read that errored or answered `failed` — retryable, unlike the two states below. */
  public readonly keyContactsError = computed(() => {
    const result = this.currentKeyContacts();
    return !!result && (result.error || result.status === 'failed');
  });
  /** False when the lookup never worked out who this is — distinct from a verified empty list. */
  public readonly keyContactsIdentified = computed(() => !!this.suppliedKeyContacts() || this.currentKeyContacts()?.status === 'resolved');

  public open(context: PersonDrawerContext): void {
    const tab = context.defaultTab ?? 'events';
    this._keyContactsRequested.set(tab === 'key-contacts');
    this._openedSelectedUid.set(this.selectedUid());
    this._activeTab.set(tab);
    this._activeContext.set(context);
    this._openedOrgUid.set(this.orgUid());
  }

  public close(): void {
    this._activeContext.set(null);
  }

  /** Re-issue the company-address request for the open person (the failed state's Try again); activity and roles are not refetched. */
  public retryCompanyEmails(): void {
    this._emailsRetry.update((count) => count + 1);
  }

  public setTab(tab: PersonDrawerTab): void {
    if (tab === 'key-contacts') {
      this._keyContactsRequested.set(true);
    }
    this._activeTab.set(tab);
  }
}
