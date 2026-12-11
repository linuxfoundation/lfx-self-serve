// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { afterNextRender, computed, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { ORG_ROLE_GRANTS_LOOKUP_TIMEOUT_MS, ORG_ROLE_GRANTS_REFRESH_PARAM } from '@lfx-one/shared/constants';
import { CascadingRoleGrant, OrgLensEditCheckResponse, OrgLensLookupOutcome, OrgLensStaffCheck, RoleGrantsResponse } from '@lfx-one/shared/interfaces';
import { catchError, map, Observable, of, tap, timeout } from 'rxjs';

import { classifySectionError } from '../utils/org-lens-empty-state.utils';

// Re-export the shared persona type so existing consumers can keep importing from this service module.
export type { OrgRolePersona } from '@lfx-one/shared/interfaces';

/** Session-scoped role-grants dictionary; eager-loaded on browser hydration. No mid-session invalidation per FR-018a (token refresh happens server-side). */
@Injectable({
  providedIn: 'root',
})
export class OrgRoleGrantsService {
  private readonly http = inject(HttpClient);

  // `writerSet` / `auditorSet` stay DIRECT-ONLY by design: they answer "is this grant the caller's
  // own?", which is what the selector's persona badge and its "(Original)"/"(Inherited)" copy need.
  // They are NOT the edit gate — Org Lens edit affordances read `OrgEditAccessService.canEditSelected` (#3136),
  // whose roster half is `editorSet` below. Widening these would erase
  // the direct-vs-inherited distinction the badge depends on.
  private readonly writerSetInternal: WritableSignal<Set<string>> = signal<Set<string>>(new Set());
  private readonly auditorSetInternal: WritableSignal<Set<string>> = signal<Set<string>>(new Set());
  // Spec 022 — additive, dropdown-only surface for the inherited badge + tooltip. Disjoint from writerSet / auditorSet.
  private readonly inheritedWriterSetInternal: WritableSignal<Set<string>> = signal<Set<string>>(new Set());
  private readonly inheritedAuditorSetInternal: WritableSignal<Set<string>> = signal<Set<string>>(new Set());
  private readonly parentNameByUidInternal: WritableSignal<Map<string, string>> = signal<Map<string, string>>(new Map());
  private readonly loadedInternal: WritableSignal<boolean> = signal<boolean>(false);
  private readonly loadingInternal: WritableSignal<boolean> = signal<boolean>(false);
  private readonly errorInternal: WritableSignal<string | null> = signal<string | null>(null);
  private readonly loadedAtMsInternal: WritableSignal<number | null> = signal<number | null>(null);
  // Caller-level, not per-org: membership of a company-wide team (server `ORG_WIDE_READ_TEAM_IDS`) carries read
  // access to every org, so it is deliberately not folded into the sets above. Defaults false and resets to false on error.
  private readonly isStaffInternal: WritableSignal<boolean> = signal<boolean>(false);
  // #2961 — an LF contractor (not in a company-wide team). Explains an empty Org Lens only; it grants nothing and never widens the switcher.
  private readonly isContractorInternal: WritableSignal<boolean> = signal<boolean>(false);
  // LFXV2-3029 — the server resolved fewer orgs than the caller may actually hold (roll-up
  // expansion or authoritative classification was incomplete). Without it an empty/short list is
  // indistinguishable from "you have no organizations", so an outage reads as a revocation.
  private readonly degradedInternal: WritableSignal<boolean> = signal<boolean>(false);
  // Spec 053 (FR-020) — why the sets are a lower bound: `failed` (roster never loaded — the answer is
  // unknown) vs `partial` (direct grants loaded, roll-up incomplete — every listed uid is authoritative).
  private readonly lookupOutcomeInternal: WritableSignal<OrgLensLookupOutcome> = signal<OrgLensLookupOutcome>('ok');
  // Spec 053 (FR-011) — the team-membership check threw; `isStaff` is a fail-closed false, not a verdict.
  private readonly staffCheckInternal: WritableSignal<OrgLensStaffCheck> = signal<OrgLensStaffCheck>('ok');
  private readonly correlationIdInternal: WritableSignal<string | null> = signal<string | null>(null);
  // M3 — orgs reached only as a CLA Manager. The server fills it only when every grant set above is empty and the caller is not staff.
  private readonly claManagerOrgSetInternal: WritableSignal<Set<string>> = signal<Set<string>>(new Set());
  private readonly claManagerLookupFailedInternal: WritableSignal<boolean> = signal<boolean>(false);
  // Epic #5845 — the all employee view lookup could not answer, so a missing `employeeView` is unknown, not "not an employee".
  private readonly employeeViewLookupFailedInternal: WritableSignal<boolean> = signal<boolean>(false);
  // #4225 — the caller's own employer is an LF member, so an empty Org Lens means "never granted
  // access", not "no organization". False whenever the server could not establish it, which keeps the
  // copy the user sees today rather than asserting a reason that may be wrong.
  private readonly affiliatedToMemberInternal: WritableSignal<boolean> = signal<boolean>(false);
  /**
   * Orders concurrent {@link refresh} calls. Several callers can have one in flight at once — the
   * shared Retry (`OrgLensEmptyStateService.retry`) and the #4314 work-history invalidation each ask
   * on their own — and without this an older response landing last would reinstate the state the newer
   * one just replaced: an employer edit answered, then overwritten by a Retry begun before it.
   */
  private refreshSequence = 0;
  // Epic #5845 — the company the caller may open in the all employee view. Null whenever the server did not prove it,
  // which keeps today's empty state. Read it through `OrgLensViewModeService`.
  private readonly employeeViewOrgUidInternal: WritableSignal<string | null> = signal<string | null>(null);
  // Companies an address or selector row marked as employee-view; kept here (not in the view-mode service) so the CLA-only
  // access service can read it without a dependency cycle.
  // Epic #5845 — a company the caller reads at full width through the authorizer alone, which the grant sets never list.
  private readonly fullAccessOrgUidInternal: WritableSignal<string | null> = signal<string | null>(null);
  private readonly addressedFullAccessUidsInternal: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());
  private readonly addressedEmployeeViewUidsInternal: WritableSignal<ReadonlySet<string>> = signal<ReadonlySet<string>>(new Set());

  public readonly writerSet: Signal<Set<string>> = this.writerSetInternal.asReadonly();
  public readonly auditorSet: Signal<Set<string>> = this.auditorSetInternal.asReadonly();
  public readonly inheritedWriterSet: Signal<Set<string>> = this.inheritedWriterSetInternal.asReadonly();
  public readonly inheritedAuditorSet: Signal<Set<string>> = this.inheritedAuditorSetInternal.asReadonly();
  /**
   * LFXV2-3029 — the caller's roster editors: `writerSet` (direct) union `inheritedWriterSet`
   * (roll-up-derived). This is only the roster half of the edit decision: Org Lens edit gates read
   * `OrgEditAccessService.canEditSelected` (#3136), which answers from this set first and otherwise asks
   * the server, so company-wide writers the roster never lists (`global_org_admin`) are included. Do not
   * gate an edit affordance on this set directly. `writerSet` stays direct-only for the persona badge.
   */
  public readonly editorSet: Signal<Set<string>> = computed(() => new Set([...this.writerSetInternal(), ...this.inheritedWriterSetInternal()]));
  /** Child uid → parent display name; used to render the dropdown tooltip without a second lookup. */
  public readonly parentNameByUid: Signal<Map<string, string>> = this.parentNameByUidInternal.asReadonly();
  public readonly loaded: Signal<boolean> = this.loadedInternal.asReadonly();
  public readonly loading: Signal<boolean> = this.loadingInternal.asReadonly();
  public readonly error: Signal<string | null> = this.errorInternal.asReadonly();
  public readonly loadedAtMs: Signal<number | null> = this.loadedAtMsInternal.asReadonly();
  /** Caller is in a company-wide team — one that reads every org, e.g. `lf-staff` (server `ORG_WIDE_READ_TEAM_IDS`); "LF team" in Org Lens comments. Drives switcher visibility and the catalogue-search affordance. */
  public readonly isStaff: Signal<boolean> = this.isStaffInternal.asReadonly();
  public readonly isContractor: Signal<boolean> = this.isContractorInternal.asReadonly();
  /** The resolved grant sets are a lower bound, not the caller's full set. True on a degraded server lookup and on a transport failure, so an empty-state caller can say the lookup broke instead of asserting the caller has no organizations. */
  public readonly degraded: Signal<boolean> = this.degradedInternal.asReadonly();
  /** Spec 053 — `failed`: nothing in the sets is trustworthy; `partial`: the sets are a lower bound; `ok`: complete. Derived from `degraded` when the server predates the field. */
  public readonly lookupOutcome: Signal<OrgLensLookupOutcome> = this.lookupOutcomeInternal.asReadonly();
  /** Spec 053 — `failed` means the caller's staff status could not be determined; the page must never render the employee no-access copy on it. */
  public readonly staffCheck: Signal<OrgLensStaffCheck> = this.staffCheckInternal.asReadonly();
  /** Spec 053 — support reference for the staff-check-failed state; null otherwise. */
  public readonly correlationId: Signal<string | null> = this.correlationIdInternal.asReadonly();
  /** M3 — read it through `OrgClaOnlyAccessService`. */
  public readonly claManagerOrgSet: Signal<Set<string>> = this.claManagerOrgSetInternal.asReadonly();
  /** M3 — the server could not read the caller's `cla-manager` scopes, so an empty `claManagerOrgSet` is unknown. */
  public readonly claManagerLookupFailed: Signal<boolean> = this.claManagerLookupFailedInternal.asReadonly();
  /** Epic #5845 — the server could not establish whether the caller is in the all employee view (a failed or slow lookup). */
  public readonly employeeViewLookupFailed: Signal<boolean> = this.employeeViewLookupFailedInternal.asReadonly();
  /**
   * #4225 — the caller works for an organization that IS an LF member, and holds no grant on it.
   * True only on a completed server-side determination; an older server, a failed lookup, or a
   * non-member employer all read false, so the classifier falls back to the state it shows today.
   */
  public readonly affiliatedToMember: Signal<boolean> = this.affiliatedToMemberInternal.asReadonly();
  /** Epic #5845 — uid of the company the caller reaches only through the all employee view, or null. Read it through `OrgLensViewModeService`. */
  public readonly employeeViewOrgUid: Signal<string | null> = this.employeeViewOrgUidInternal.asReadonly();
  /** Epic #5845 — companies the caller reads at full width through the authorizer alone (role-grants company plus any an address or selector row marked). Supersedes CLA-only and employee view. */
  public readonly fullAccessOrgUids: Signal<ReadonlySet<string>> = computed(() => {
    const granted = this.fullAccessOrgUidInternal();
    const addressed = this.addressedFullAccessUidsInternal();
    return granted ? new Set([granted, ...addressed]) : addressed;
  });
  /** Epic #5845 — every company the caller reaches through the all employee view: the role-grants company plus any an address or selector row marked. */
  public readonly employeeViewOrgUids: Signal<ReadonlySet<string>> = computed(() => {
    const granted = this.employeeViewOrgUidInternal();
    const addressed = this.addressedEmployeeViewUidsInternal();
    return granted ? new Set([granted, ...addressed]) : addressed;
  });

  public constructor() {
    afterNextRender(() => {
      this.refresh().subscribe();
    });
  }

  /** Records an address's or selector row's full-access answer for `uid`; a later non-full-access answer clears it. */
  public noteFullAccessAddressed(uid: string, fullAccess: boolean): void {
    const current = this.addressedFullAccessUidsInternal();
    if (current.has(uid) === fullAccess) return;
    const next = new Set(current);
    if (fullAccess) {
      next.add(uid);
    } else {
      next.delete(uid);
    }
    this.addressedFullAccessUidsInternal.set(next);
  }

  /**
   * A server answer that `uid` is CLA-only supersedes every earlier reduced-mode note for it, the role-grants-backed ones included
   * (which the addressed setters never touch): otherwise a user who lost the employee or full-access view would stay classified by the
   * stale mode, `isClaOnly` would stay false, and the EasyCLA-only redirect would never run.
   */
  public clearReducedModes(uid: string): void {
    if (this.employeeViewOrgUidInternal() === uid) this.employeeViewOrgUidInternal.set(null);
    if (this.fullAccessOrgUidInternal() === uid) this.fullAccessOrgUidInternal.set(null);
    this.noteEmployeeViewAddressed(uid, false);
    this.noteFullAccessAddressed(uid, false);
  }

  /** Records an address's or selector row's employee-view answer for `uid`; a later non-employee answer clears it. */
  public noteEmployeeViewAddressed(uid: string, employeeView: boolean): void {
    // A positive employee-only answer supersedes every earlier full-access note for that company (the role-grants one and the addressed one).
    if (employeeView) {
      if (this.fullAccessOrgUidInternal() === uid) this.fullAccessOrgUidInternal.set(null);
      this.noteFullAccessAddressed(uid, false);
    }
    const current = this.addressedEmployeeViewUidsInternal();
    if (employeeView) {
      // The role-grants company is superseded the same way; the next role-grants answer restores it if the server still names it.
      const granted = this.employeeViewOrgUidInternal();
      if (granted !== null && granted !== uid) this.employeeViewOrgUidInternal.set(null);
      // A caller has one employer, so a positive answer for a company replaces any earlier addressed employee company: otherwise both stay
      // addressable and the earlier one renders pages whose APIs now refuse it.
      if (current.size === 1 && current.has(uid)) return;
      this.addressedEmployeeViewUidsInternal.set(new Set([uid]));
      return;
    }
    if (!current.has(uid)) return;
    const next = new Set(current);
    next.delete(uid);
    this.addressedEmployeeViewUidsInternal.set(next);
  }

  /**
   * Re-fetch role grants; idempotent. Returns Observable<void> so callers can compose (e.g. forkJoin
   * with persona refresh). `bypassCache` (the viewer's explicit Retry, spec 053) asks the BFF to skip
   * its cache read and recompute — still coalesced and written server-side.
   */
  public refresh(bypassCache = false): Observable<void> {
    this.loadingInternal.set(true);
    this.errorInternal.set(null);
    const sequence = ++this.refreshSequence;
    const params = bypassCache ? { [ORG_ROLE_GRANTS_REFRESH_PARAM]: '1' } : undefined;
    return this.http.get<RoleGrantsResponse>('/api/orgs/me/role-grants', { params }).pipe(
      // Before `catchError`, so expiry is reported as the outage it is (Copilot, PR #4319). This
      // response gates the Org Lens bootstrap, and the cache-bypassed re-ask after a work-history
      // edit also holds the page through `OrgLensEmployerAffiliationService.memberVerdictRefreshing`;
      // a request that stalls rather than fails would strand the caller on a skeleton with no Retry
      // in reach, because every control that could recover it is inside a state the skeleton covers.
      timeout(ORG_ROLE_GRANTS_LOOKUP_TIMEOUT_MS),
      tap((response) => {
        // Latest wins. A superseded answer is dropped whole — including `loading`, which the newer
        // request still owns — rather than applied in part.
        if (sequence !== this.refreshSequence) {
          return;
        }
        this.writerSetInternal.set(new Set(response.writers));
        this.auditorSetInternal.set(new Set(response.auditors));
        this.inheritedWriterSetInternal.set(new Set((response.cascadingWriters ?? []).map((entry: CascadingRoleGrant) => entry.uid)));
        this.inheritedAuditorSetInternal.set(new Set((response.cascadingAuditors ?? []).map((entry: CascadingRoleGrant) => entry.uid)));
        this.parentNameByUidInternal.set(this.buildParentNameMap(response));
        this.isStaffInternal.set(response.isStaff === true);
        // Absent on an older server ⇒ false, so a rolling deploy never shows the contractor state by mistake.
        this.isContractorInternal.set(response.isContractor === true);
        this.degradedInternal.set(response.degraded === true);
        // Absent on a pre-053 server: derive from the coarse flag so old+new deploy mixes stay safe.
        this.lookupOutcomeInternal.set(response.lookupOutcome ?? (response.degraded === true ? 'partial' : 'ok'));
        this.staffCheckInternal.set(response.staffCheck ?? 'ok');
        this.correlationIdInternal.set(response.staffCheck === 'failed' && response.correlationId ? response.correlationId : null);
        this.claManagerOrgSetInternal.set(new Set(response.claManagerOrgs ?? []));
        this.claManagerLookupFailedInternal.set(response.claManagerLookup === 'failed');
        this.employeeViewLookupFailedInternal.set(response.employeeViewLookup === 'failed');
        // Absent on an older server, or `lookup: 'failed'` ⇒ false: a rolling deploy and a broken
        // lookup both fall back to the no-organization copy rather than to a confident new reason.
        this.affiliatedToMemberInternal.set(response.affiliation?.lookup === 'ok' && response.affiliation.hasEmployer && response.affiliation.employerIsMember);
        // Absent on an older server, a flag-off server or an unproven lookup ⇒ null: never inferred from absence.
        this.employeeViewOrgUidInternal.set(response.employeeView?.orgUid ?? null);
        this.fullAccessOrgUidInternal.set(response.fullAccessOrgUid ?? null);
        // A positive employee-only verdict supersedes an earlier addressed full-access note for that company; absence of the optional field never clears it.
        const employeeOnlyUid = response.employeeView?.orgUid;
        // The role-grants answer names the one current employee company, so an addressed note for any other company is stale; an absent answer
        // (an older server, a flag-off server, an unproven lookup) keeps the addressed fallback notes.
        if (employeeOnlyUid) {
          const addressed = this.addressedEmployeeViewUidsInternal();
          if ([...addressed].some((held) => held !== employeeOnlyUid)) {
            this.addressedEmployeeViewUidsInternal.set(new Set([...addressed].filter((held) => held === employeeOnlyUid)));
          }
        }
        if (employeeOnlyUid && employeeOnlyUid !== response.fullAccessOrgUid) {
          this.noteFullAccessAddressed(employeeOnlyUid, false);
        }
        this.loadedInternal.set(true);
        this.loadingInternal.set(false);
        this.loadedAtMsInternal.set(Date.now());
      }),
      catchError((error: unknown) => {
        if (sequence !== this.refreshSequence) {
          return of(undefined);
        }
        const message = error instanceof Error ? error.message : 'Unknown error';
        this.errorInternal.set(message);
        // Expiry lands here with the rest: `lookupOutcome: 'failed'` below, so the page renders
        // `could-not-load` with its Retry rather than releasing a stale verdict as if it were fresh.
        // BFF downgrades upstream failures to empty 200 per contract, so reaching this branch typically means a transport-level failure.
        // Treat as empty grants → sidebar visibility gate falls back to persona seeds.
        this.writerSetInternal.set(new Set());
        this.auditorSetInternal.set(new Set());
        this.inheritedWriterSetInternal.set(new Set());
        this.inheritedAuditorSetInternal.set(new Set());
        this.parentNameByUidInternal.set(new Map());
        this.isStaffInternal.set(false);
        this.isContractorInternal.set(false);
        // The grants are unknown, not empty — same distinction the server's `degraded` draws.
        this.degradedInternal.set(true);
        this.lookupOutcomeInternal.set('failed');
        this.staffCheckInternal.set('ok');
        this.correlationIdInternal.set(null);
        this.claManagerOrgSetInternal.set(new Set());
        // `lookupOutcome: 'failed'` already reports this outage.
        this.claManagerLookupFailedInternal.set(false);
        this.employeeViewLookupFailedInternal.set(false);
        this.affiliatedToMemberInternal.set(false);
        this.employeeViewOrgUidInternal.set(null);
        this.fullAccessOrgUidInternal.set(null);
        this.loadedInternal.set(true);
        this.loadingInternal.set(false);
        return of(undefined);
      }),
      map(() => undefined)
    );
  }

  /**
   * #2961 — asks the server's Org Lens read gate whether the caller may read `orgUid`: `true` when admitted
   * (204), `false` only for the gate's refusal (403 `FORBIDDEN`). Any other failure — the gate could not
   * verify (503), a network error — answers `true`: an outage is not a refusal, so it must not render
   * `contractor-no-grant`; the page's own sections report it.
   */
  public readCheck(orgUid: string): Observable<boolean> {
    return this.http.get(`/api/orgs/${encodeURIComponent(orgUid)}/lens/read-check`, { observe: 'response' }).pipe(
      map(() => true),
      catchError((error: unknown) => {
        if (classifySectionError(error) === 'denied') {
          return of(false);
        }
        // Not a refusal: keep the page (its sections report the outage), but leave a trace.
        console.warn('[org-lens] read-check did not answer; treating the organization as readable', error);
        return of(true);
      })
    );
  }

  /**
   * #3136 — asks the server whether the caller may edit `orgUid` (roster editor, else authorizer `writer`),
   * so a company-wide writer the roster never lists still gets the edit affordances. Fail-closed: any error
   * answers `false` — the answer only shows or hides controls, and every write is authorized again server-side.
   */
  public editCheck(orgUid: string): Observable<boolean> {
    return this.http.get<OrgLensEditCheckResponse>(`/api/orgs/${encodeURIComponent(orgUid)}/lens/edit-check`).pipe(
      map((response) => response?.canEdit === true),
      catchError((error: unknown) => {
        // The read gate's own 403 is an answer (no access at all), not a failed check — only an outage is worth a trace.
        if (classifySectionError(error) !== 'denied') {
          console.warn('[org-lens] edit-check did not answer; hiding edit affordances', error);
        }
        return of(false);
      })
    );
  }

  private buildParentNameMap(response: RoleGrantsResponse): Map<string, string> {
    const map = new Map<string, string>();
    for (const entry of response.cascadingWriters ?? []) {
      if (entry.uid && entry.parentName) map.set(entry.uid, entry.parentName);
    }
    for (const entry of response.cascadingAuditors ?? []) {
      if (entry.uid && entry.parentName && !map.has(entry.uid)) map.set(entry.uid, entry.parentName);
    }
    return map;
  }
}
