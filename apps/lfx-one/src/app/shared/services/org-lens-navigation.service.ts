// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, Router, UrlTree } from '@angular/router';
import {
  CDP_COMPANY_ID_RESERVED_PATTERN,
  ORG_EASYCLA_LEGACY_RETURN_ORG_PARAM,
  ORG_EASYCLA_RETURN_ORG_PARAM,
  ORG_EASYCLA_RETURN_PARAMS_RESET,
  ORG_LENS_PAGE_SEGMENTS,
  ORG_LENS_ROLL_UP_HOME_PAGE,
  ORG_LENS_SWITCH_PARAMS_RESET,
  ORG_LENS_URL_ROOT,
  ORG_NOT_FOUND_SEGMENTS,
  ORG_SEGMENT_PARAM,
} from '@lfx-one/shared/constants';
import { OrgLensAddressIntent } from '@lfx-one/shared/interfaces';
import { orgRollUpSegment } from '@lfx-one/shared/utils';

import { AccountContextService } from './account-context.service';

/** Router-command root of every Company Lens address (`/company`); the segment itself is `ORG_LENS_URL_ROOT`. */
const ORG_LENS_ROOT_LINK = `/${ORG_LENS_URL_ROOT}`;

/**
 * Builds Org Lens addresses that carry the selected organization and keeps the address in step
 * with the selection (spec 050 US2 — FR-013…FR-016, FR-029).
 *
 * - `orgLensLink(page, …rest)` is the one way in-app links (sidebar, breadcrumbs, table rows,
 *   "view all", CTAs) address an Org Lens page: `['/org', segment, page, …rest]`, or the legacy
 *   `['/org', page, …rest]` while nothing is selected yet (the default-organization redirect of
 *   US3 resolves that form). Reading `selectedUrlSegment()` makes every template link re-render on
 *   a switch, so the address bar and the links on screen never disagree.
 * - `navigateToSelectedOrg(intent)` runs after a selection change: the viewer stays on the same Org
 *   Lens page, now addressed to the selected organization — same child segments, query and
 *   fragment. What it may touch, and whether history stacks, depends on who made the selection
 *   (`OrgLensAddressIntent`).
 *
 * The segment is the *index's* slug for the selection (org-items row, resolver answer), never
 * member-service's: addresses are resolved against the index (`/api/orgs/resolve/:segment` reads
 * query-service), and during index lag the canonical record's slug is the one the resolver cannot
 * answer yet. The full slug-ownership rules — who writes the slug, the SFID fallback, how a rename
 * lands (links first, the address on the next resolved navigation) and the guard's trust window —
 * live in one place: docs/architecture/frontend/lens-system.md, "Org Lens addresses".
 *
 * Two builders coexist on purpose. This one derives the organization from the *selection*, which is
 * right for links and for code that runs after a route has been recognized. Code that runs *during*
 * recognition under `/org/:orgSegment` (a `CanMatch` flag guard) must derive it from the URL being
 * recognized (`orgLensPagePath` in `@lfx-one/shared/utils`) — at that moment the path guard has not
 * adopted the addressed organization yet, and the selection may still be the cookie's.
 */
@Injectable({
  providedIn: 'root',
})
export class OrgLensNavigationService {
  private readonly router = inject(Router);
  private readonly accountContext = inject(AccountContextService);

  /** Router commands for an Org Lens page under the current selection. */
  public orgLensLink(page: string, ...rest: (string | number)[]): string[] {
    const segment = this.accountContext.selectedUrlSegment();
    const tail = rest.map(String);
    return segment ? [ORG_LENS_ROOT_LINK, segment, page, ...tail] : [ORG_LENS_ROOT_LINK, page, ...tail];
  }

  public companyLink(segment: string, page: string, ...rest: (string | number)[]): string[] {
    return [ORG_LENS_ROOT_LINK, segment, page, ...rest.map(String)];
  }

  /** Org Lens's home page for the current selection: a family roll-up's is Memberships (#4133), an organization's its overview. */
  public orgLensHomePage(): string {
    return this.accountContext.isRollUp() ? ORG_LENS_ROLL_UP_HOME_PAGE : 'overview';
  }

  /**
   * Router commands for Org Lens's landing page, `orgLensHomePage`: addressed like `orgLensLink` — the menu's links —
   * once the selection is known to be readable, i.e. pinned by an address or by the org list, or carrying the index slug.
   * A uid-only stub restored from the cookie and not yet confirmed lands on the legacy form instead: the org list then
   * writes it into the address, or re-defaults when the organization is no longer readable, where a resolver miss on the
   * addressed form would end on `/org/not-found`.
   */
  public orgLensLandingLink(): string[] {
    const confirmed = this.accountContext.isAddressedSelection() || !!this.accountContext.selectedAccount().slug;
    const home = this.orgLensHomePage();
    return confirmed ? this.orgLensLink(home) : [ORG_LENS_ROOT_LINK, home];
  }

  /** `orgLensLink` as a single path string, for string-typed `routerLink`s (sidebar items). */
  public orgLensPath(page: string, ...rest: (string | number)[]): string {
    return this.orgLensLink(page, ...rest).join('/');
  }

  /**
   * Land on a family roll-up's home page, `/org/family-{rootUid}/memberships` (#4133).
   *
   * Not `navigateToSelectedOrg('switch')`, which keeps the current page: the roll-up does not
   * render every Org Lens page — Org Profile is single-org by definition (#4125) — so a switch from
   * `/org/acme/profile` would otherwise address `/org/family-…/profile`, and most other pages show only
   * the roll-up-unavailable state until they learn the roll-up. Pushed, not replaced, so Back
   * returns to the organization and page the pick was made from, matching a switch between
   * organizations (US2 scenario 3).
   *
   * With one exception, the same one `navigateToSelectedOrg` makes: an address that names no
   * organization — bare `/org`, or a legacy `/org/{page}` the org list has not canonicalized yet —
   * has no pre-switch organization for Back to return to. Pushing would leave a copy of the screen
   * the viewer just left in history, which on the way back renders under the *new* roll-up
   * selection. That is the uncopyable form of the same page, so it is replaced (#4415, Copilot).
   * The dead end still pushes: a pick is the one way to leave it, and Back may return there.
   */
  public navigateToRollUpHome(rootUid: string): void {
    const segments = this.currentPrimarySegments();
    const namesNoOrganization =
      segments[0] === ORG_LENS_URL_ROOT && (segments.length === 1 || ORG_LENS_PAGE_SEGMENTS[segments[1]] === true) && !this.isNotFoundAddress(segments);
    void this.router.navigate([ORG_LENS_ROOT_LINK, orgRollUpSegment(rootUid), ORG_LENS_ROLL_UP_HOME_PAGE], namesNoOrganization ? { replaceUrl: true } : {});
  }

  /** `isNotFoundAddress` for the router's current address — the one page a same-organization pick may still leave. */
  public isOnNotFound(): boolean {
    return this.isNotFoundAddress(this.currentPrimarySegments());
  }

  /**
   * True on a CDP company page (`/company/{CDP id}/…`). Like the dead end, its address names no selected
   * company, so re-picking the selection there is still a way out, to that company's home.
   */
  public isOnCdpCompanyPage(): boolean {
    const segments = this.currentPrimarySegments();
    return segments[0] === ORG_LENS_URL_ROOT && !!segments[1] && CDP_COMPANY_ID_RESERVED_PATTERN.test(segments[1]);
  }

  /**
   * True when the router's current address names an organization — `/org/{segment}/…` where the
   * segment is not a page name, not the not-found dead end and not a CDP company (which names
   * no B2B company, so the org list may still default the selection there). On such a page the selection may
   * only change by a switch that re-addresses it; a default written from the org list would leave
   * the address naming one organization and the page rendering another (spec 050 FR-013/FR-022).
   */
  public isOnAddressedPage(): boolean {
    const segments = this.currentPrimarySegments();
    return (
      segments[0] === ORG_LENS_URL_ROOT &&
      !!segments[1] &&
      ORG_LENS_PAGE_SEGMENTS[segments[1]] !== true &&
      !this.isNotFoundAddress(segments) &&
      !CDP_COMPANY_ID_RESERVED_PATTERN.test(segments[1])
    );
  }

  /**
   * Re-address the current page to the selected organization. No-op outside Org Lens (a switch
   * from the Me or Project lens changes the selection only), when no segment is known yet, or when
   * the address already names the selected organization (FR-014). EasyCLA pages follow the same
   * rule since lfx-self-serve#2743 ended their DR-004 exemption.
   *
   * The query is preserved across the rewrite — a filter, a `?sig=` picker choice, a `utm_*` all
   * still describe the page — with two exceptions. A switch drops `?employees=`: the selection came
   * from the previous organization's roster (`ORG_LENS_SWITCH_PARAMS_RESET`), and Back does not
   * restore it (the pages that filter by it clear it on an org change). Leaving an EasyCLA
   * address, on either mount, drops the corporate-signing return parameters `?org=` and
   * `?signed=`. Those describe a trip opened for one organization and never belong to another
   * (`ORG_EASYCLA_RETURN_PARAMS_RESET`).
   *
   * A `default` intent is narrower still: it only fills an organization into an address that names
   * none. It never leaves `/org/not-found` — a default landing there would be the silent
   * substitution the dead end exists to prevent (FR-022–FR-024) — and never overrides an address
   * that already names an organization, because the path guard that resolves it is the authority
   * and may not have adopted it yet when the org list answers.
   */
  public navigateToSelectedOrg(intent: OrgLensAddressIntent = 'switch'): void {
    const tree = this.router.parseUrl(this.router.url);
    const segments = this.primarySegments(tree);
    if (!this.isRewritableOrgAddress(segments)) {
      return;
    }
    // Legacy `/org/easycla/…` for one release after the `ORG_EASYCLA_RETURN_IN_PATH` gate flips
    // (lfx-self-serve#2743): a corporate-signing return minted on the leftover shape arrives as
    // `?org={uid}&signed=1`, and the org list can answer before `OrgClaReturnService.adopt` has run
    // — a default insert then would write the *default* organization into the address while the
    // page adopts the named one from `?org=` (the DR-004 Option-B trace). Only such a return is left
    // alone, and only for the automatic default: a plain leftover `/org/easycla` visit is inserted
    // like any other legacy page, and the viewer's own switch may re-address either. New returns
    // carry the organization in the path and are address-adopted, so they never reach a default.
    if (
      intent === 'default' &&
      segments[1] === 'easycla' &&
      (tree.queryParamMap.has(ORG_EASYCLA_RETURN_ORG_PARAM) || tree.queryParamMap.has(ORG_EASYCLA_LEGACY_RETURN_ORG_PARAM))
    ) {
      return;
    }
    // A switch off *any* EasyCLA address must not carry a signing return with it. On the legacy
    // mount a preserved `?org={A}` would be re-adopted by the re-mounted page under B's address
    // (undoing the switch); on either mount a preserved `?signed=1` would resume, under B, a wait
    // for A's row — the page is reused across the switch and only the guards re-run. Stripped here,
    // in the switch navigation itself, rather than left to the page's own settle-time clean-up, so
    // the two navigations cannot supersede each other with the stale state winning.
    const leavingEasycla = segments[1] === 'easycla' || segments[2] === 'easycla';
    const segment = this.accountContext.selectedUrlSegment();
    if (!segment) {
      return;
    }

    let child: string[];
    // A bare or legacy address names no organization, so it has no pre-switch organization to go
    // back to: Back would re-render it under the *new* selection. Inserting the organization is a
    // canonicalization of the address the viewer already meant, whoever triggered it, so it replaces.
    let canonicalizes = false;
    if (segments.length === 1) {
      // Nothing after `/org`: land on the organization's overview.
      child = ['overview'];
      canonicalizes = true;
    } else if (this.isNotFoundAddress(segments)) {
      // The dead end: only the viewer's own pick may leave it, for that organization's overview.
      if (intent !== 'switch') {
        return;
      }
      child = ['overview'];
    } else if (ORG_LENS_PAGE_SEGMENTS[segments[1]] === true) {
      // Legacy `/org/{page}/…`: insert the organization.
      child = segments.slice(1);
      canonicalizes = true;
    } else if (CDP_COMPANY_ID_RESERVED_PATTERN.test(segments[1])) {
      // A CDP company page: its sections are not company pages, so only the viewer's own pick leaves it,
      // for the picked company's home, and Back returns to the CDP page. A default never touches it.
      if (intent !== 'switch') {
        return;
      }
      child = [this.orgLensHomePage()];
    } else {
      // `/org/{organization}/…`: a switch swaps the organization and keeps the page; a default
      // leaves an addressed organization alone.
      const selected = this.accountContext.selectedAccount();
      // `segment` is already the family's `family-{rootUid}` key when a roll-up is selected
      // (`orgUrlSegment` emits it), so `/org/family-{rootUid}/people` is caught by the first comparison and
      // switching in or out of the roll-up swaps the segment like any other organization (#4133).
      if (intent !== 'switch' || segments[1] === segment || segments[1] === selected.uid) {
        return;
      }
      child = segments.slice(2);
    }

    // A switch between addressed organizations is pushed so Back returns to the pre-switch
    // organization and page (US2 scenario 3); a default, or any insert into an address that named
    // no organization, is a canonicalizing rewrite of the address the viewer already meant, so it
    // replaces (FR-011) — otherwise Back would land on the bare, uncopyable form of the same screen,
    // now showing the new selection.
    const queryParams = {
      ...(intent === 'switch' ? ORG_LENS_SWITCH_PARAMS_RESET : {}),
      ...(leavingEasycla ? ORG_EASYCLA_RETURN_PARAMS_RESET : {}),
    };
    void this.router.navigate([ORG_LENS_ROOT_LINK, segment, ...child], {
      replaceUrl: intent === 'default' || canonicalizes,
      preserveFragment: true,
      ...(Object.keys(queryParams).length ? { queryParamsHandling: 'merge', queryParams } : { queryParamsHandling: 'preserve' }),
    });
  }

  /**
   * Whether `route` is mounted under `/org/:orgSegment` — the organization-addressed form — as
   * opposed to the leftover `/org/easycla/…` mount. The one predicate both EasyCLA pages use to
   * decide whether a client-supplied `?org=` may name the organization: under `/org/:orgSegment`
   * the path is the authority (`orgPathParamGuard` adopted it before activation) and `?org=` is
   * stale or crafted; on the leftover mount it is the only organization the address carries.
   * Shared so the two pages cannot drift and re-open the parameter on one of them.
   */
  public isOrgAddressed(route: ActivatedRouteSnapshot): boolean {
    return route.pathFromRoot.some((r) => r.paramMap.has(ORG_SEGMENT_PARAM));
  }

  /** True on the not-found dead end (`ORG_NOT_FOUND_SEGMENTS`) or anything beneath it — a deeper path there is still the dead end, never a legacy page. */
  private isNotFoundAddress(segments: readonly string[]): boolean {
    return segments.length >= ORG_NOT_FOUND_SEGMENTS.length && ORG_NOT_FOUND_SEGMENTS.every((segment, i) => segment === segments[i]);
  }

  /** An Org Lens address this service may rewrite: anything under `/org` (EasyCLA included since lfx-self-serve#2743). */
  private isRewritableOrgAddress(segments: readonly string[]): boolean {
    return segments[0] === ORG_LENS_URL_ROOT;
  }

  /** Path segments of the current primary outlet (`/org/acme-inc/projects` → `['org', 'acme-inc', 'projects']`). */
  private currentPrimarySegments(): string[] {
    return this.primarySegments(this.router.parseUrl(this.router.url));
  }

  private primarySegments(tree: UrlTree): string[] {
    return tree.root.children['primary']?.segments.map((s) => s.path) ?? [];
  }
}
