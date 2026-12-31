// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { OrgLensContractorProbe, OrgLensContractorVerdict, OrgLensEmptyStateName, OrgLensLookupBlocker } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment, orgRollUpRootUid } from '@lfx-one/shared/utils';
import { concat, distinctUntilChanged, map, of, switchMap, take } from 'rxjs';

import { AccountContextService } from './account-context.service';
import { OrgClaOnlyAccessService } from './org-cla-only-access.service';
import { OrgLensEmployerAffiliationService } from './org-lens-employer-affiliation.service';
import { OrgLensViewModeService } from './org-lens-view-mode.service';
import { OrgNavigationService } from './org-navigation.service';
import { OrgRoleGrantsService } from './org-role-grants.service';
import { PersonaService } from './persona.service';

/**
 * Spec 053 — the single page-level classifier for Org Lens empty states (FR-016 precedence).
 *
 * Mirrors the server gate (`org-lens-read-access.helper.ts`): a resolved entry is authoritative, and an
 * incomplete roll-up must not veto an organization that is present. So the order is
 *
 *   1. caller holds the selected organization (or is in a company-wide team, or reaches it only as its
 *      CLA Manager — M3, or through the all employee view — #5845) → render the page (`null`)
 *   2. lookup failed outright (roster never loaded)             → `could-not-load`
 *   3. lookup partial (or the M3 CLA-manager lookup failed)
 *      AND caller holds nothing loaded                          → `could-not-load`
 *   4. staff check failed                                       → `staff-check-failed`
 *   5. LF contractor refused what is in front of them           → `contractor-no-grant` (#2961)
 *   6. caller holds nothing, but works for an LF member org     → `affiliated-no-grant` (#4225)
 *   7. caller holds nothing, and their own employer holds no
 *      active LF membership                                     → `affiliated-non-member` (#4314)
 *   8. caller holds nothing, and the employer lookup failed      → `could-not-load` (#4314)
 *   9. caller holds nothing                                     → `no-organization`
 *  10. otherwise (a selection is pending)                       → `null`
 *
 * Rule 5 keys on the server's answer, never the roster: with an organization selected (persona seed,
 * cookie) it asks the read gate (`OrgRoleGrantsService.readCheck`), which also admits FGA-only readers
 * such as key-contact auditors that no list shows, and an organization it admits renders the page even
 * when the roster lists nothing; with nothing selected it is "holds nothing".
 *
 * Rule 6 before 7 is #4314: "add an affiliation" is only an answer for someone who has none. A caller
 * who already has one, at a company with no active membership in any LF-hosted foundation, is told that
 * instead — there is no Org Lens behind the CTA and no administrator to ask. It keys on a *resolved*
 * answer from `OrgLensEmployerAffiliationService`: no employer, a member employer, or a lookup that
 * failed are each handled below, so an unknown never renders as "not a member". CLA state does not
 * enter into it — a CLA-only caller is already admitted by rule 1.
 *
 * Rule 8 is the other half of that: with the employer lookup failed, "add an affiliation" is a guess
 * too, since the caller may well have one. The honest render is the outage state with Retry, which
 * re-runs the employer probe alongside the grants lookup.
 *
 * Rule 9 is what a *successful* lookup falls to — both "no current employer", where the affiliation
 * CTA is the right answer, and "a member employer with no grant", where it is not but #4225 owns the
 * copy, and an `unresolved` answer, which is not a claim either way. Only a failed lookup is diverted,
 * at rule 8.
 *
 * Rule 1 before 2/3 is the #2216 blocking fix ("direct grants must not fail when only group expansion
 * fails") — a held-but-degraded caller keeps their page and the switcher shows the FR-010 notice
 * instead (DR-002). Rule 4 before 5–7 is the epic's never-fall-through rule (FR-011): a failed team check
 * must not read as the contractor or employee copy. Rule 6 keeps it too: the employer verdict is
 * rendered only when the server says it completed, never inferred from its absence.
 *
 * The addressed-but-unheld states (FR-007 / FR-008) are not decided here: `orgPathParamGuard` already
 * lands every unheld or unknown address on `/org/not-found`, which picks between them (research R6) —
 * after asking `classifyLookup` for rules 2–4, so the two surfaces cannot drift on the outage rules.
 */
@Injectable({
  providedIn: 'root',
})
export class OrgLensEmptyStateService {
  private readonly accountContext = inject(AccountContextService);
  private readonly roleGrants = inject(OrgRoleGrantsService);
  private readonly persona = inject(PersonaService);
  private readonly orgNavigation = inject(OrgNavigationService);
  private readonly claOnlyAccess = inject(OrgClaOnlyAccessService);
  private readonly employerAffiliation = inject(OrgLensEmployerAffiliationService);
  private readonly viewMode = inject(OrgLensViewModeService);

  /**
   * Generation of the list fetch the last `retry()` started, or `null` before any. `orgNavigation.loading`
   * is one flag for every list fetch — bootstrap, switcher search, next page — so on its own it would
   * mark Retry busy while the viewer merely types in the switcher. Matching the active generation
   * narrows it to Retry's own first page: a later search or reset bumps the generation and releases it,
   * a scroll after that page landed does not re-arm it, and there is no latch to clear.
   */
  private readonly retryGeneration = signal<number | null>(null);

  /**
   * #2961 — the organization a contractor has in front of them but does not hold: the only case where
   * the page must ask the server whether it is readable. `null` for everyone else.
   */
  private readonly contractorProbeUid: Signal<string | null> = computed(() => {
    if (
      !this.roleGrants.loaded() ||
      !this.roleGrants.isContractor() ||
      this.selectedHeld() ||
      this.selectedClaOnly() ||
      this.viewMode.isEmployeeView() ||
      this.viewMode.isFullAccessReader() ||
      this.selectionAwaitsClaOnlyRows()
    ) {
      return null;
    }
    const uid = this.accountContext.selectedAccount().uid;
    // Never the roll-up. The read gate is per organization and the server refuses the reserved
    // sentinel, so the probe could only fail — and `settled` waits on its verdict, parking a
    // contractor on the page skeleton until the doomed request finishes. This cannot lean on
    // `selectedHeld`, which returns false for the roll-up in the outage branches by design
    // (#4415, Cursor).
    return uid && !isOrgRollUpSegment(uid) ? uid : null;
  });

  /** The read gate's answer for `contractorProbeUid`; `admitted` is `undefined` until it lands. */
  private readonly contractorProbe: Signal<OrgLensContractorProbe | null> = toSignal(
    toObservable(this.contractorProbeUid).pipe(
      distinctUntilChanged(),
      switchMap((uid) =>
        uid
          ? concat(of<OrgLensContractorProbe>({ uid, admitted: undefined }), this.roleGrants.readCheck(uid).pipe(map((admitted) => ({ uid, admitted }))))
          : of(null)
      )
    ),
    { initialValue: null }
  );

  /** The probe is owed an answer for the current organization and has not given it. */
  private readonly contractorProbePending: Signal<boolean> = computed(() => {
    const uid = this.contractorProbeUid();
    const probe = this.contractorProbe();
    return uid !== null && !(probe?.uid === uid && probe.admitted !== undefined);
  });

  private readonly selectionAwaitsClaOnlyRows: Signal<boolean> = computed(() => {
    if (!this.orgNavigation.selectionUndecided()) {
      return false;
    }
    const uid = this.accountContext.selectedAccount().uid || this.orgNavigation.firstPagePinnedUid();
    return !!uid && !isOrgRollUpSegment(uid) && !this.selectedHeld() && !this.selectedClaOnly();
  });

  /**
   * #4314 — the employer probe is owed an answer *that the page decision will read*. Only the callers
   * who reach rules 6–8 do; every earlier rule settles the page whatever the employer answer turns out
   * to be, and waiting for it there is latency spent on a result that is then discarded — a skeleton
   * held over an outage state and its Retry while CDP and Snowflake run.
   *
   * So this walks the same rules in the same order `pageState` does, and the two must stay in step:
   * a rule that starts answering before rule 6 belongs here too.
   */
  /**
   * Rule 1 — the page itself renders for this caller, so no empty state is owed whatever the employer
   * answer turns out to be: they hold the selected company, reach it as its CLA Manager (M3), or open
   * it read-only through the all employee view or as a full-access reader (#5845, redacted server-side).
   *
   * One signal rather than the same four-way test written out at each site. Cursor (PR #4319) found
   * the employee-view and full-access arms present in `pageState` and missing from
   * `employerAnswerOwed`, which held such a reader on the skeleton waiting for a probe the page
   * decision never reads. Sharing it is what keeps them from drifting apart again.
   */
  private readonly pageRendersForCaller: Signal<boolean> = computed(
    () => this.selectedHeld() || this.selectedClaOnly() || this.viewMode.isEmployeeView() || this.viewMode.isFullAccessReader()
  );

  private readonly employerAnswerOwed: Signal<boolean> = computed(() => {
    // #4225's verdict is being re-asked after a work-history edit, so the one in hand answers for the
    // employer the caller has just replaced. Rules 6 and 7 both read it, so the page waits for the
    // identity route rather than rendering from a stale verdict or guessing ahead of it from the name
    // probe (Copilot, PR #4319 — see `OrgLensEmployerAffiliationService.memberVerdictRefreshing`).
    const memberVerdictStale = this.employerAffiliation.memberVerdictRefreshing();
    if (!this.employerAffiliation.pending() && !memberVerdictStale) {
      return false;
    }
    // Rule 1 — the page renders.
    if (this.pageRendersForCaller()) {
      return false;
    }
    const holdsAnything = this.accountContext.hasOrgSelectorAccess();
    // Rules 2–4 — an outage answers first.
    if (this.classifyLookup(holdsAnything)) {
      return false;
    }
    // Rule 5 — a contractor verdict either way answers before rule 6; `null` is "not a contractor",
    // or an answer still owed, which `settled` has already caught through `contractorProbePending`.
    if (this.contractorVerdict(holdsAnything) !== null) {
      return false;
    }
    // Checked after rules 1-5, which settle the page whatever the employer turns out to be, so an
    // outage state and its Retry are never hidden behind the re-ask.
    if (memberVerdictStale) {
      return true;
    }
    // Rule 6 (#4225) outranks #4314's states and is already in hand, so a caller whose employer is a
    // known member owes nothing further: waiting on a probe whose answer rule 7 will never reach
    // would hold them on the skeleton for a CDP and warehouse round trip that changes no wording.
    return !this.roleGrants.affiliatedToMember();
  });

  /**
   * The shared bootstrap: both one-shot loads have answered, an owed contractor read check has
   * answered, and the selection is not waiting on a grant holder's CLA-only rows.
   */
  private readonly bootstrapSettled: Signal<boolean> = computed(
    () => this.roleGrants.loaded() && this.persona.personaLoaded() && !this.contractorProbePending() && !this.selectionAwaitsClaOnlyRows()
  );

  /** The bootstrap above, plus the employer answer when the page decision will actually read it; before this, pages render a skeleton, never a state. */
  public readonly settled: Signal<boolean> = computed(() => this.bootstrapSettled() && !this.employerAnswerOwed());

  /**
   * The page can leave its skeleton: `settled`, and the caller's org list has loaded when they have one.
   * A caller with no switcher access never starts that list (an admitted contractor with no roster row
   * or persona seed, #2961), so waiting on it would hold them on the skeleton forever. Used by the pages
   * that wait for the default selection from that list (overview, projects, ROI and its project detail,
   * meetings, groups, EasyCLA) and by `/org/not-found`; the other Org pages never waited for the list and gate on `settled`.
   */
  public readonly pageReady: Signal<boolean> = computed(() => this.settled() && (!this.accountContext.hasOrgSelectorAccess() || this.orgNavigation.loaded()));

  /**
   * Readiness for `/org/not-found` (#4314). The dead end picks among the staff, outage, contractor and
   * addressed-but-unheld states; none of them reads the employer answer, so it waits for the shared
   * bootstrap and the caller's list, and not for a CDP/Snowflake lookup whose result it discards —
   * which would otherwise hide an already-decided `no-access` and its support action behind it.
   *
   * Deliberately its own signal rather than a change to `settled`: the Org pages that gate on `settled`
   * alone *do* reach rules 6–8, and releasing them early would render page content for a caller who
   * holds nothing instead of a skeleton.
   */
  public readonly deadEndReady: Signal<boolean> = computed(
    () => this.bootstrapSettled() && (!this.accountContext.hasOrgSelectorAccess() || this.orgNavigation.loaded())
  );

  /** The selected organization is in the caller's resolved set (direct, inherited, or company-wide team entitlement). */
  public readonly selectedHeld: Signal<boolean> = computed(() => {
    if (this.roleGrants.isStaff()) {
      return true;
    }
    const uid = this.accountContext.selectedAccount().uid;
    if (!uid) {
      return false;
    }
    // The roll-up is a view mode, not an organization: it names no `b2b_org` row, so by construction
    // it is in no grant set and a uid lookup would call it unheld. That is not a missing entitlement
    // — it would withdraw the switcher's FR-010 partial-lookup notice and its Retry exactly when the
    // roster is short, and send a contractor to the probe with the reserved sentinel.
    //
    // Held whenever it is still *admitted*, which is the condition `selectRollUp` applies: the
    // caller may select it, or the grants are only a lower bound and admission is deliberately
    // riding that out. `canSelectRollUpFor` alone was not enough — a conglomerate's siblings arrive as
    // inherited grants, so the count sits below two through the whole partial window while the
    // selection stands (#4415, Copilot then Cursor).
    //
    // The outage rules come FIRST, because optimism must never paper one over. Writing the failure
    // check as one disjunct among others did exactly that: two persona seeds keep `canSelectRollUpFor`
    // true after the roster fails outright, and that short-circuited rules 2 and 3 away, taking the
    // page-level state and its shared Retry with them (#4415, Copilot).
    const rollUpRootUid = orgRollUpRootUid(uid);
    if (rollUpRootUid) {
      const outcome = this.roleGrants.lookupOutcome();
      // Rule 2 — the roster never answered, so the selection is not evidence of anything.
      if (outcome === 'failed') {
        return false;
      }
      // Rule 3 — a lower bound with nothing held at all is the same outage. `holdsAnything` is the
      // caller's own evidence of holding something, weighed exactly as `classifyLookup` weighs it.
      // The families answer is part of the same bound: admission rides out its pending, partial or
      // failed window (`grantsUnsettled`), so held-ness must too.
      const lowerBound =
        !this.roleGrants.loaded() || outcome === 'partial' || this.claOnlyAccess.lookupFailed() || this.accountContext.rollUpFamiliesUnsettled();
      if (lowerBound && !this.accountContext.hasOrgSelectorAccess()) {
        return false;
      }
      return this.accountContext.canSelectRollUpFor(rollUpRootUid) || lowerBound;
    }
    return (
      this.roleGrants.writerSet().has(uid) ||
      this.roleGrants.auditorSet().has(uid) ||
      this.roleGrants.inheritedWriterSet().has(uid) ||
      this.roleGrants.inheritedAuditorSet().has(uid)
    );
  });

  /**
   * M3 — the selected organization is reached as its CLA Manager. The lens-wide read gate (and so the
   * contractor probe) refuses it by design; the CLA routes admit it, and `orgClaOnlyPageGuard` keeps
   * every other page of it on EasyCLA, so the page renders.
   */
  private readonly selectedClaOnly: Signal<boolean> = computed(() => this.claOnlyAccess.isClaOnly(this.accountContext.selectedAccount().uid));

  /** FR-010 — the list is a lower bound but the page still renders: show the switcher notice, not a page state. */
  public readonly listIncomplete: Signal<boolean> = computed(
    () =>
      this.settled() &&
      this.pageRendersForCaller() &&
      (this.roleGrants.lookupOutcome() === 'partial' ||
        this.claOnlyAccess.lookupFailed() ||
        (!this.roleGrants.isStaff() && this.orgNavigation.upstreamFailed()))
  );

  /** The page-level state to render, or `null` when the page itself should render. */
  public readonly pageState: Signal<OrgLensEmptyStateName | null> = computed(() => {
    if (!this.settled()) {
      return null;
    }
    // Epic #5845 — the all employee view opens the selected company read-only, so the page renders (redacted by the server).
    if (this.pageRendersForCaller()) {
      return null;
    }
    const holdsAnything = this.accountContext.hasOrgSelectorAccess();
    const blocker = this.classifyLookup(holdsAnything);
    if (blocker) {
      return blocker;
    }
    const contractor = this.contractorVerdict(holdsAnything);
    if (contractor === 'refused') {
      return 'contractor-no-grant';
    }
    // The read gate admitted the organization in front of them (an FGA-only reader such as a key-contact
    // auditor may have no roster row or persona seed): its answer wins over the roster-based rule 6.
    if (contractor === 'admitted') {
      return null;
    }
    if (!holdsAnything) {
      // #4225 and #4314 split rule 6 on the caller's own employer from opposite ends. Neither may
      // send someone to "add an affiliation" they already have: the member employee was never
      // granted access, and the non-member employee cannot be granted any. The member answer is
      // asked first — it rides the role-grants response the page already waits for, and a caller
      // whose employer is a member is by definition not one of #4314's. Both are false whenever the
      // server could not establish them, so an outage or an older server keeps today's wording.
      // Only #4225's identity-resolved verdict may answer this: it reaches the caller's employer by
      // crowd.dev organization id, where #4314's probe reaches a Salesforce account by reduced name.
      // A name that matches exactly one account still need not be the caller's company, and a wrong
      // positive here sends a non-member's employee to administrators who cannot grant them anything
      // (Copilot, PR #4319). The readiness gap after a work-history edit — #4225's verdict re-asked
      // separately and landing second — is closed by `employerAnswerOwed` holding the page until it
      // lands, not by letting the name probe answer in its place.
      if (this.roleGrants.affiliatedToMember()) {
        return 'affiliated-no-grant';
      }
      if (this.employerAffiliation.affiliatedToNonMember()) {
        return 'affiliated-non-member';
      }
      if (this.employerAffiliation.lookupFailed()) {
        return 'could-not-load';
      }
      return 'no-organization';
    }
    return null;
  });

  /**
   * #4314 — the employer name `affiliated-non-member` interpolates, for pages to pass straight into the
   * empty state's `values`. `null` for every other state, so a page can bind it unconditionally.
   */
  public readonly employerName: Signal<string | null> = computed(() =>
    this.pageState() === 'affiliated-non-member' ? this.employerAffiliation.employerName() : null
  );

  /** Convenience for templates that only need "is a page-level state replacing the page". */
  public readonly hasPageState: Signal<boolean> = computed(() => this.pageState() !== null);

  /**
   * The roster half of a Retry is in flight: the role-grants refresh and the org-list refresh it
   * chains — but only the list refresh Retry itself started, since `orgNavigation.loading()` also
   * covers switcher search and pagination.
   */
  private readonly rosterRetrying: Signal<boolean> = computed(() => {
    if (this.roleGrants.loading()) {
      return true;
    }
    const retryGeneration = this.retryGeneration();
    // Busy only while Retry's own first page is the active fetch and has not landed: a later search
    // or reset moves the generation on, and scrolling after it landed reuses the generation but not
    // the first page.
    return retryGeneration !== null && retryGeneration === this.orgNavigation.generation() && this.orgNavigation.firstPageLandedGeneration() < retryGeneration;
  });

  /**
   * The shared Retry is in flight — bind to the state's `retrying` so the control cannot be re-fired.
   * Covers both halves of `retry()`: the roster, and the employer probe, which outlives it. The
   * control must stay busy until the answer that decides rules 6-8 has landed, not just until the
   * roster has.
   */
  public readonly retrying: Signal<boolean> = computed(() => this.rosterRetrying() || this.employerAffiliation.refreshing());

  /**
   * The dead end's Retry is in flight. Deliberately not `retrying`: `/org/not-found` picks among the
   * staff, outage, contractor and addressed-but-unheld states and reads no employer answer at all
   * (the same reason it gates on `deadEndReady`, not `settled`). Waiting on the probe would hold its
   * spinner up for as long as the 5 s cap after the roster it does read has already landed.
   */
  public readonly deadEndRetrying: Signal<boolean> = computed(() => this.rosterRetrying());

  /**
   * FR-016 rules 2–4 — the outage head every page-level decision shares. `holdsAnything` is the
   * caller's evidence of holding *something* (the page: switcher access; the dead end: its grant sets
   * or list rows, unfiltered), which is what turns a partial roster from "the switcher's notice" into
   * an outage.
   * Reads signals, so it is reactive inside a `computed`.
   *
   * Rule 2 is deliberately unguarded by `holdsAnything`: with the roster never loaded, `selectedHeld`
   * cannot be true and the server read gate answers 503 `ROLE_GRANTS_UNAVAILABLE` to every section
   * anyway — one page-level outage with Retry is the honest render, not six section-level copies of
   * it. `holdsAnything` (persona-seeded accounts) is not evidence of a grant, so it cannot admit the page.
   */
  public classifyLookup(holdsAnything: boolean): OrgLensLookupBlocker | null {
    const outcome = this.roleGrants.lookupOutcome();
    // M3 — a failed `cla-manager` scopes read leaves a caller with no grant unclassified, like a partial roster.
    const lowerBound = outcome === 'partial' || this.claOnlyAccess.lookupFailed();
    if (outcome === 'failed' || (lowerBound && !holdsAnything)) {
      return 'could-not-load';
    }
    if (this.roleGrants.staffCheck() === 'failed') {
      return 'staff-check-failed';
    }
    return null;
  }

  /**
   * Retry action of `could-not-load` / `staff-check-failed` (page, dead end, switcher notice): re-ask
   * the caller's employer affiliation (#4314), re-run the role-grants lookup past the BFF cache and, once it answers, re-fetch the org list from its
   * first page when one was fetched or is being fetched — the list is filtered server-side by the same
   * lookup, so refreshing only one of the two would leave the other stale, and a Retry pressed while
   * the first list fetch is still in flight must not skip it. The list refresh carries no bootstrap
   * semantics (`refreshList`, not `resetAndReload`): it can never clear or re-point the selection. A
   * list never requested is left to the switcher's own enabled-transition bootstrap.
   */
  public retry(): void {
    // #4314 — the employer probe is the other half of what rule 6/7 read, and it has its own failure.
    this.employerAffiliation.refresh();
    this.retryRoster();
  }

  /**
   * Retry action of the `/org/not-found` dead end: the roster half alone. That page reads no employer
   * answer, so re-asking would spend a CDP round trip and a Snowflake query on a result it discards,
   * and would keep its own control busy until that query landed.
   */
  public retryDeadEnd(): void {
    this.retryRoster();
  }

  /** The roster half of both Retry actions: the grants lookup past the BFF cache, then the list it filters. */
  private retryRoster(): void {
    this.roleGrants
      .refresh(true)
      .pipe(take(1))
      .subscribe(() => {
        if (this.orgNavigation.loaded() || this.orgNavigation.loading()) {
          this.retryGeneration.set(this.orgNavigation.refreshList(this.accountContext.orgListPinUid()));
        }
      });
  }

  /**
   * #2961 — the server's verdict for an LF contractor: `refused` when the selected organization failed
   * the read gate, or nothing is selected and they hold nothing; `admitted` when the gate let the selected
   * organization through; `null` when there is no verdict (not a contractor, or an answer still owed —
   * `settled` covers that). The probe answer counts only for the organization it was asked about.
   */
  private contractorVerdict(holdsAnything: boolean): OrgLensContractorVerdict | null {
    if (!this.roleGrants.isContractor()) {
      return null;
    }
    const uid = this.contractorProbeUid();
    if (!uid) {
      return holdsAnything ? null : 'refused';
    }
    const probe = this.contractorProbe();
    if (probe?.uid !== uid || probe.admitted === undefined) {
      return null;
    }
    return probe.admitted ? 'admitted' : 'refused';
  }
}
