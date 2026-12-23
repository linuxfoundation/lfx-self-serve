// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgClass } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  PLATFORM_ID,
  signal,
  Signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NavigationEnd, Router } from '@angular/router';
import {
  CDP_COMPANY_ROUTE_PREFIX,
  CDP_COMPANY_SEARCH_DEBOUNCE_MS,
  CDP_COMPANY_SEARCH_NO_ACCOUNT_MATCH_MESSAGE,
  CDP_COMPANY_SEARCH_TAG,
  CDP_COMPANY_SEARCH_UNAVAILABLE_MESSAGE,
  NAVBAR_ORG_CLA_ONLY_ROLE,
  NAVBAR_ORG_EMPLOYEE_VIEW_ROLE,
  NAVBAR_ORG_ROLE_DIRECT_SUFFIX,
  NAVBAR_ORG_ROLE_TOOLTIPS,
  NAVBAR_ORG_ROLE_UNKNOWN_SOURCE,
  ORG_CATALOGUE_SEARCH_MIN_CHARS,
  ORG_LENS_LIST_INCOMPLETE_NOTICE,
  ORG_LENS_LIST_INCOMPLETE_RETRY_LABEL,
  ORG_LENS_LIST_INCOMPLETE_RETRYING_LABEL,
  ORG_ROLLUP_SELECTED_EVENT,
} from '@lfx-one/shared/constants';
import {
  Account,
  ContextSelectorVariant,
  DisplayOrgItem,
  OrgItem,
  OrgRelatedCompanyRow,
  OrgRollUpFamily,
  OrgRollUpPickSource,
  OrgRollUpSelectorRow,
  OrgRollUpSetOrg,
  OrgSelectorCdpGroup,
  OrgSelectorCdpTrigger,
  OrgSelectorRow,
} from '@lfx-one/shared/interfaces';
import { orgRollUpAccount, resolveOrgRolePersona } from '@lfx-one/shared/utils';
import { AccountContextService } from '@services/account-context.service';
import { CdpCompanyContextService } from '@services/cdp-company-context.service';
import { CdpCompanyService } from '@services/cdp-company.service';
import { ElementIdService } from '@services/element-id.service';
import { LensService } from '@services/lens.service';
import { OrgClaOnlyAccessService } from '@services/org-cla-only-access.service';
import { OrgLensViewModeService } from '@services/org-lens-view-mode.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgNavigationService } from '@services/org-navigation.service';
import { OrgRoleGrantsService, OrgRolePersona } from '@services/org-role-grants.service';
import { PlausibleService } from '@services/plausible.service';
import { SegmentService } from '@services/segment.service';
import { NavTooltipDirective } from '@shared/directives/nav-tooltip.directive';
import { OnRenderDirective } from '@shared/directives/on-render.directive';
import { AutoFocus } from 'primeng/autofocus';
import { InputTextModule } from 'primeng/inputtext';
import { Popover, PopoverModule } from 'primeng/popover';
import { TooltipModule } from 'primeng/tooltip';
import { debounceTime, distinctUntilChanged, filter, map, merge, Observable, of, startWith, switchMap, take } from 'rxjs';

@Component({
  selector: 'lfx-org-selector',
  imports: [NavTooltipDirective, NgClass, ReactiveFormsModule, PopoverModule, InputTextModule, AutoFocus, TooltipModule, OnRenderDirective],
  templateUrl: './org-selector.component.html',
  styleUrl: './org-selector.component.scss',
})
export class OrgSelectorComponent {
  private readonly accountContextService = inject(AccountContextService);
  private readonly orgNavigationService = inject(OrgNavigationService);
  private readonly orgLensNavigation = inject(OrgLensNavigationService);
  private readonly lensService = inject(LensService);
  private readonly router = inject(Router);
  private readonly cdpCompanyService = inject(CdpCompanyService);
  private readonly cdpCompanyContext = inject(CdpCompanyContextService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  private readonly claOnlyAccess = inject(OrgClaOnlyAccessService);
  private readonly viewModeService = inject(OrgLensViewModeService);
  protected readonly emptyState = inject(OrgLensEmptyStateService);
  /** Captured at construction so the afterNextRender callback below has an explicit DestroyRef + Injector — both `takeUntilDestroyed()` and `toObservable()` call inject() internally and would otherwise throw NG0203 outside the injection context. */
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly elementIds = inject(ElementIdService);
  private readonly plausible = inject(PlausibleService);
  private readonly segment = inject(SegmentService);

  private readonly popoverRef = viewChild<Popover>('popover');
  private readonly triggerRef = viewChild<ElementRef<HTMLElement>>('selectorTrigger');

  /**
   * Cached reference to the document-level keydown listener installed while the popover is open, so
   * `detachKeyboardHandler` can remove exactly the function it attached (removing an anonymous
   * function bound in `attachKeyboardHandler` would be a no-op).
   */
  private keyDownListener: ((event: KeyboardEvent) => void) | null = null;

  /**
   * True from `onPopoverShow` (non-LF-team branch) until `focusInitialOption` successfully places
   * focus on a row. When the panel opens before the first item batch arrives (`/api/nav/org-items`
   * is async), the initial microtask in `focusInitialOption` sees an empty listbox and no-ops;
   * a `toObservable(items)` subscription set up in the constructor re-runs the focus placement
   * as soon as rows first render, so ArrowDown lands on the caller's active org rather than the
   * first row.
   */
  private pendingInitialFocus = false;

  public readonly isPanelOpen = model<boolean>(false);
  /** When false the trigger is hidden by the sidebar gate — skip list bootstrap so zero-grants users don't hit /api/nav/org-items. */
  public readonly enabled = input<boolean>(true);
  /** `navbar` renders the navbar's dark context card as the trigger and pins the panel beside the 288px navbar. */
  public readonly variant = input<ContextSelectorVariant>('default');
  /** The viewer picked an organization — the one already selected included, which re-addresses nothing by itself. */
  public readonly itemSelected = output<OrgItem>();
  /**
   * The viewer picked the All Organizations roll-up. Separate from `itemSelected`, which carries an
   * `OrgItem`: the roll-up is a view mode and has no org-items row to emit. Hosts that only need
   * "the selection changed, commit the preview and close the drawer" listen to both.
   */
  public readonly rollUpSelected = output<void>();

  protected readonly searchControl = new FormControl<string>('', { nonNullable: true });

  protected readonly panelStyleClass: Signal<string> = computed(() =>
    this.variant() === 'navbar' ? 'org-selector-panel org-selector-panel-navbar' : 'org-selector-panel'
  );

  protected readonly selectedAccount: Signal<Account> = this.accountContextService.selectedAccount;
  protected readonly selectedAccountUid: Signal<string | null> = computed(() => this.selectedAccount().uid ?? null);

  /**
   * On a CDP company page the trigger card shows that company (name, logo and the "CDP" tag, no role) rather than the
   * selected B2B company, which stays selected and comes back when the viewer leaves. Read from the CDP context the
   * page shell fills from the address before its first render, so the server and the browser show the same card. An
   * address that opened no CDP page (an outsider, an unknown id) keeps the B2B card, as the sidebar does.
   */
  protected readonly cdpTrigger: Signal<OrgSelectorCdpTrigger | null> = computed(() => {
    const context = this.cdpCompanyContext.context();
    if (!context) return null;
    if (!context.settled) return { name: '', logoUrl: '', pending: true };
    const company = context.page?.company;
    return company ? { name: company.name, logoUrl: company.logoUrl ?? '', pending: false } : null;
  });
  /** A selected roll-up as the trigger shows it: never on a CDP page, which shows the CDP company instead. */
  protected readonly triggerShowsRollUp: Signal<boolean> = computed(() => !this.cdpTrigger() && this.accountContextService.isRollUp());

  protected readonly displayName: Signal<string> = computed(() => {
    const cdp = this.cdpTrigger();
    return cdp ? cdp.name : this.selectedAccount().accountName || 'Select Company';
  });
  protected readonly displayLogo: Signal<string> = computed(() => this.cdpTrigger()?.logoUrl ?? this.selectedAccount().logoUrl ?? '');

  private readonly searchRollUpRows: Signal<OrgRollUpSelectorRow[]> = computed(() => this.initSearchRollUpRows());

  /**
   * The family roll-up entries (#4132) — one per Salesforce family the caller holds two or more
   * organizations in, so a caller whose grants reach two families gets two. Pinned above the
   * organization rows and never filtered out by a search — a query matching no organization still
   * leaves every roll-up pickable.
   *
   * Not grants: they carry no persona badge and no `(Original)` / `(Inherited)` suffix, and they
   * leave the labelling on the real rows untouched.
   */
  protected readonly rollUpRows: Signal<OrgRollUpSelectorRow[]> = computed(() => this.initRollUpRows());
  protected readonly showRollUpRow: Signal<boolean> = computed(() => this.rollUpRows().length > 0);
  protected readonly isRollUpSelected: Signal<boolean> = this.accountContextService.isRollUp;
  /**
   * The trigger renders this whenever a roll-up is selected, which includes the window where a
   * cookie-restored roll-up is admitted before the grant sets have landed — the count can read 0 or
   * 1 there, so the noun has to agree.
   */
  protected readonly rollUpTriggerSubtitle: Signal<string> = computed(() => organizationCountLabel(this.accountContextService.rollUpOrganizationCount()));

  protected readonly items: Signal<OrgItem[]> = this.orgNavigationService.items;
  protected readonly loading: Signal<boolean> = this.orgNavigationService.loading;
  protected readonly hasMore: Signal<boolean> = this.orgNavigationService.hasMore;

  /**
   * Spec 053 FR-010 — the caller's list is a lower bound (roll-up expansion was incomplete) but the
   * selected organization did load, so the page renders and the switcher carries the notice instead.
   * Also raised when the roll-up families answer is a lower bound or unknown (#4126): the one Retry
   * re-runs the grants, which re-fetches the families.
   */
  protected readonly listIncomplete: Signal<boolean> = computed(
    () => this.emptyState.listIncomplete() || this.accountContextService.rollUpFamiliesIncomplete()
  );
  protected readonly listIncompleteNotice = ORG_LENS_LIST_INCOMPLETE_NOTICE;
  /** Busy through the families refetch Retry triggers too: a second click would reload the grants and cancel it. */
  protected readonly listRetrying: Signal<boolean> = computed(() => this.emptyState.retrying() || this.accountContextService.rollUpFamiliesLoading());
  protected readonly listRetryLabel: Signal<string> = computed(() =>
    this.listRetrying() ? ORG_LENS_LIST_INCOMPLETE_RETRYING_LABEL : ORG_LENS_LIST_INCOMPLETE_RETRY_LABEL
  );

  /**
   * LFXV2-3029 — a single per-caller decision evaluated across the caller's whole resolved set,
   * not per organization: true when ANY organization the caller can see carries a parent or child
   * association (an inherited grant can only exist because of one). A single list must never mix
   * suffixed and unsuffixed "(Original)"/"(Inherited)" labels — a caller with no hierarchy
   * anywhere in their grants sees plain "Org Admin Editor"/"Org Admin Viewer" labels.
   */
  protected readonly hasHierarchyAssociation: Signal<boolean> = computed(
    () => this.orgRoleGrantsService.inheritedWriterSet().size > 0 || this.orgRoleGrantsService.inheritedAuditorSet().size > 0
  );

  protected readonly selectedRolePersona: Signal<OrgRolePersona | null> = computed(() => {
    const uid = this.selectedAccountUid();
    if (!uid) return null;
    return this.resolvePersona(
      uid,
      this.orgRoleGrantsService.writerSet(),
      this.orgRoleGrantsService.auditorSet(),
      this.orgRoleGrantsService.inheritedWriterSet(),
      this.orgRoleGrantsService.inheritedAuditorSet()
    );
  });
  // Read from the access service, not `items()`: a search drops the selected row from the list.
  private readonly selectedClaOnly: Signal<boolean> = computed(() => {
    const uid = this.selectedAccountUid();
    return !!uid && !this.selectedRolePersona() && this.claOnlyAccess.isClaOnly(uid);
  });
  // Epic #5845 — the selected company is open to the caller only as an employee (read-only, no names or emails).
  private readonly selectedEmployeeView: Signal<boolean> = computed(() => this.viewModeService.isEmployeeView() && !this.selectedRolePersona());
  protected readonly selectedRoleLabel: Signal<string> = computed(() => {
    if (this.selectedEmployeeView()) return NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.label;
    return this.selectedClaOnly() ? NAVBAR_ORG_CLA_ONLY_ROLE.label : this.personaToLabel(this.selectedRolePersona(), this.hasHierarchyAssociation());
  });
  protected readonly selectedRoleIcon: Signal<string> = computed(() => {
    if (this.selectedEmployeeView()) return NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.icon;
    return this.selectedClaOnly() ? NAVBAR_ORG_CLA_ONLY_ROLE.icon : this.personaToIcon(this.selectedRolePersona());
  });
  protected readonly selectedRoleTooltip: Signal<string> = computed(() => {
    if (this.selectedEmployeeView()) return NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.tooltip;
    if (this.selectedClaOnly()) return NAVBAR_ORG_CLA_ONLY_ROLE.tooltip;
    const uid = this.selectedAccountUid();
    const persona = this.selectedRolePersona();
    if (!uid || !persona) return '';
    const parentName = this.orgRoleGrantsService.parentNameByUid().get(uid) ?? '';
    return this.personaToTooltip(persona, parentName);
  });
  /**
   * The line under the name when the viewer holds no role on the selected company: its membership, in the
   * same words the switcher rows use, else the lens name. Shown only once the role answer is authoritative:
   * before the grants load, or when a role or CLA/employee lookup failed or was partial, an empty role label
   * does not mean "no role" and a membership label would misstate the viewer's access.
   */
  protected readonly selectedMembershipLabel: Signal<string> = computed(() => {
    const grants = this.orgRoleGrantsService;
    if (!grants.loaded() || grants.lookupOutcome() !== 'ok' || grants.claManagerLookupFailed() || grants.employeeViewLookupFailed()) {
      return '';
    }
    const isMember = this.selectedAccount().isMember;
    if (isMember === true) return 'Member';
    return isMember === false ? 'Non-member' : '';
  });

  /**
   * Whether the router sits on an address that names no selected company — the org-lens not-found dead end or a CDP
   * company page — re-read on every navigation. Re-picking the selected row is the way out of both.
   */
  private readonly onUnselectedAddress: Signal<boolean> = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.isOnUnselectedAddress())
    ),
    { initialValue: this.isOnUnselectedAddress() }
  );

  /**
   * Nothing to switch to: a non-staff caller (no catalogue search) whose fully loaded, complete list
   * holds a single organization — the one already selected. The trigger then renders as a static card and never opens the panel.
   */
  protected readonly isSingleOrg: Signal<boolean> = computed(() => {
    const items = this.items();
    // The roll-up row is something to switch to. Without this a caller whose siblings arrive as
    // inherited grants — one org-items row, two or more organizations — would get the static card
    // and no way to open the panel the roll-up lives in (#4132).
    if (this.showRollUpRow()) return false;
    // CLA-only rows still on their way count as loading: they can add a row to switch to.
    if (this.isStaff() || this.loading() || this.orgNavigationService.claOnlyPending() || this.hasMore() || this.listIncomplete() || items.length !== 1) {
      return false;
    }
    // The one row must be the selection: a deep-linked selection outside the list still needs the
    // panel to switch back, and the not-found dead end and a CDP company page recover through picking the selected row.
    return items[0].uid === this.selectedAccountUid() && !this.onUnselectedAddress();
  });

  /**
   * Unique per instance — main-layout mounts the navbar twice (desktop column + mobile drawer) — so each
   * card's `aria-describedby` resolves to its own description. Per render, not per process, so server and
   * browser number it alike.
   */
  protected readonly roleDescriptionId = this.elementIds.next('org-selector-role-description');

  /** Navbar card tooltip: what the role lets the user do, in plain language (rather than repeating the label). */
  protected readonly navbarRoleTooltip: Signal<string> = computed(() => {
    if (this.selectedEmployeeView()) return NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.tooltip;
    if (this.selectedClaOnly()) return NAVBAR_ORG_CLA_ONLY_ROLE.tooltip;
    const uid = this.selectedAccountUid();
    const persona = this.selectedRolePersona();
    if (!uid || !persona) return '';
    const source = this.orgRoleGrantsService.parentNameByUid().get(uid) || NAVBAR_ORG_ROLE_UNKNOWN_SOURCE;
    const description = NAVBAR_ORG_ROLE_TOOLTIPS[persona].replace('{source}', source);
    const isDirect = persona === 'direct-writer' || persona === 'direct-auditor';
    return isDirect && this.hasHierarchyAssociation() ? `${description} ${NAVBAR_ORG_ROLE_DIRECT_SUFFIX}` : description;
  });

  protected readonly displayedItems: Signal<DisplayOrgItem[]> = computed(() => {
    const selectedUid = this.selectedAccountUid();
    const writerSet = this.orgRoleGrantsService.writerSet();
    const auditorSet = this.orgRoleGrantsService.auditorSet();
    const inheritedWriterSet = this.orgRoleGrantsService.inheritedWriterSet();
    const inheritedAuditorSet = this.orgRoleGrantsService.inheritedAuditorSet();
    const parentNameByUid = this.orgRoleGrantsService.parentNameByUid();
    const showSuffix = this.hasHierarchyAssociation();
    return this.items().map((item) => {
      const persona = this.resolvePersona(item.uid, writerSet, auditorSet, inheritedWriterSet, inheritedAuditorSet);
      // Prefer the BFF-attached `parentName` on the item (D-006 in-memory join) — fall back to the
      // signal map only if the server response somehow omitted it on a row known to be inherited.
      const parentName = item.parentName ?? parentNameByUid.get(item.uid) ?? '';
      // Proven employee (or authorizer full) access supersedes CLA-only, as `OrgClaOnlyAccessService.isClaOnly` does for the selected company.
      if (!persona && item.claOnly === true && item.employeeView !== true && item.fullAccess !== true) {
        return {
          item,
          isSelected: !!selectedUid && selectedUid === item.uid,
          roleLabel: NAVBAR_ORG_CLA_ONLY_ROLE.label,
          roleIcon: NAVBAR_ORG_CLA_ONLY_ROLE.icon,
          roleTooltip: NAVBAR_ORG_CLA_ONLY_ROLE.tooltip,
        };
      }
      if (!persona && item.employeeView === true) {
        return {
          item,
          isSelected: !!selectedUid && selectedUid === item.uid,
          roleLabel: NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.label,
          roleIcon: NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.icon,
          roleTooltip: NAVBAR_ORG_EMPLOYEE_VIEW_ROLE.tooltip,
        };
      }
      return {
        item,
        isSelected: !!selectedUid && selectedUid === item.uid,
        roleLabel: this.personaToLabel(persona, showSuffix),
        roleIcon: this.personaToIcon(persona),
        roleTooltip: this.personaToTooltip(persona, parentName),
      };
    });
  });

  /** Gates the catalogue-search affordance; only company-wide-team (LF-team) callers can reach beyond their own rows. */
  protected readonly isStaff: Signal<boolean> = this.orgRoleGrantsService.isStaff;

  /**
   * An LF-team caller's list is legitimately empty until the catalogue is queried, and the catalogue is
   * only queried at `ORG_CATALOGUE_SEARCH_MIN_CHARS`. "No organizations found" there reads as a
   * permissions failure rather than an invitation, so prompt instead; the not-found copy is reserved
   * for a search that genuinely matched nothing.
   */
  protected readonly showSearchPrompt: Signal<boolean> = computed(
    () => this.isStaff() && this.orgNavigationService.searchTerm()().trim().length < ORG_CATALOGUE_SEARCH_MIN_CHARS
  );

  /**
   * An outage and a genuine no-match look identical to a caller with nothing assigned, and blaming the
   * search term for an upstream failure sends them off to retype a term that was fine.
   *
   * Claimed only while a catalogue search is actually running: `upstreamFailed` covers any upstream
   * failure, including a role-grants outage and a request that never carried a username, so keying the
   * copy off the flag alone would blame search for failures search had no part in — telling a non-LF-team
   * caller that search is unavailable when they have no search input at all, and telling an LF-team caller
   * the same instead of prompting them to search, which still works.
   */
  protected readonly searchFailed: Signal<boolean> = computed(() => this.orgNavigationService.upstreamFailed() && this.isStaff() && !this.showSearchPrompt());

  /**
   * True once the caller has actually run a catalogue search (FR-007/US2.5: sectioning is specified as
   * a consequence of searching). `isAssigned === false` alone is not sufficient: an LF-team caller's
   * cookie-restored selection is resolved from the catalogue and pinned to the list on load, with no
   * search having run, and would otherwise carry the same flag and falsely trigger sectioning on an
   * unsearched list.
   */
  private readonly searchActive: Signal<boolean> = computed(
    () => this.isStaff() && this.orgNavigationService.searchTerm()().trim().length >= ORG_CATALOGUE_SEARCH_MIN_CHARS
  );

  protected readonly relatedRows: Signal<OrgRelatedCompanyRow[]> = computed(() => this.initRelatedRows());

  /**
   * Rows in BFF order (assigned first, then discovered), with a section heading attached to the first
   * row of each group. Sectioning turns on only during an active search, so a non-LF-team caller, an
   * LF-team caller who hasn't searched, and an LF-team caller whose restored pin alone is discovered all
   * keep today's single flat list. Attaching the heading to a row rather than rendering it from a
   * group count is what guarantees a heading can never appear above an empty group.
   */
  protected readonly displayedRows: Signal<OrgSelectorRow[]> = computed(() => this.initDisplayedRows());

  protected readonly autoLoadTriggerIndex: Signal<number> = computed(() => Math.max(0, this.displayedItems().length - 8));

  protected readonly cdpSearchTag = CDP_COMPANY_SEARCH_TAG;
  protected readonly cdpSearchUnavailableMessage = CDP_COMPANY_SEARCH_UNAVAILABLE_MESSAGE;
  protected readonly cdpSearchNoAccountMatchMessage = CDP_COMPANY_SEARCH_NO_ACCOUNT_MATCH_MESSAGE;

  /** The search box's term as the catalogue search reads it. */
  private readonly trimmedSearchTerm: Signal<string> = computed(() => this.orgNavigationService.searchTerm()().trim());

  /**
   * True while THIS selector's own popover is shown. Unlike `isPanelOpen` (two-way bound to a layout flag the desktop
   * and mobile-drawer navbars share), it is never true for both instances at once, so only the selector the viewer is
   * typing in runs the CDP search.
   */
  private readonly popoverShown = signal(false);

  /**
   * CDP companies matching the term, asked once per term — the B2B list's first page —
   * alongside the B2B request and never holding it up. Debounced on its own, and a newer term cancels the
   * request in flight (`switchMap`). Only an `available` audience asks; everyone else never sees a CDP group.
   * Driven only while this selector's popover is shown: the search term lives in a root service both navbar
   * selectors read, and a mounted mobile drawer would otherwise send every search twice.
   */
  private readonly cdpSearch: Signal<OrgSelectorCdpGroup | null> = this.initCdpSearchGroup();

  /** The CDP group under the B2B rows; hidden while the term moved on, without a term, or when the B2B search failed. */
  protected readonly cdpGroup: Signal<OrgSelectorCdpGroup | null> = this.initCdpGroup();

  public constructor() {
    // Server-side search via OrgNavigationService — drop the legacy in-memory filter.
    this.searchControl.valueChanges.pipe(takeUntilDestroyed()).subscribe((term) => {
      this.orgNavigationService.setSearchTerm(term ?? '');
    });

    // Browser-only: bootstrap when the sidebar visibility gate turns on. An `effect()` registered
    // inside afterNextRender did not reliably re-run when `enabled` flipped false→true, so the list
    // never fetched mock/live data even though the trigger was visible.
    afterNextRender(() => {
      toObservable(this.enabled, { injector: this.injector })
        .pipe(
          distinctUntilChanged(),
          filter((enabled) => enabled),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => this.bootstrapOrgList());

      // Deferred initial-focus: `onPopoverShow` calls `focusInitialOption` synchronously, but a
      // panel opened during the async bootstrap sees an empty listbox and the microtask no-ops.
      // Re-run when organization rows or family roll-up rows render while the panel is still open:
      // the two arrive from separate requests, and either can hold the selected row.
      merge(toObservable(this.items, { injector: this.injector }), toObservable(this.rollUpRows, { injector: this.injector }))
        .pipe(
          filter((rows) => rows.length > 0 && this.pendingInitialFocus && this.isPanelOpen()),
          takeUntilDestroyed(this.destroyRef)
        )
        .subscribe(() => this.focusInitialOption());
    });

    // Second cleanup path for the document-scoped keyDown listener. PrimeNG's popover teardown
    // doesn't emit `onHide` when the host layout destroys while the panel is open, so relying on
    // `onPopoverHide` alone can leak the closure onto `document` and let it intercept keys on the
    // next screen.
    this.destroyRef.onDestroy(() => this.detachKeyboardHandler());
  }

  /** Closes the selector panel without moving focus — for a host that is going away (e.g. a closing drawer), since the panel is appended to `body`. */
  public closePanel(): void {
    this.popoverRef()?.hide();
  }

  /**
   * Activate the focused `[role=option]`, resolved by IDENTITY rather than by its position.
   *
   * `listboxOptions()` is every option in the DOM; `displayedRows()` is only the organization rows.
   * The pinned roll-up is an option that sits outside that loop, so indexing the rows by a DOM
   * position selected the row *after* the focused one and dropped the last (PR #4415 review). Each
   * option carries what it is (`data-option-kind`) and which one — `data-org-uid` for an
   * organization, `data-family-root` for a family roll-up — so the lists cannot drift again.
   *
   * Returns whether something was activated, so the caller only restores focus when it was.
   */
  protected activateOption(active: HTMLElement): boolean {
    if (active.dataset['optionKind'] === 'cdp') {
      const cdpId = active.dataset['cdpId'];
      if (!cdpId) return false;
      this.selectCdpCompany(cdpId);
      return true;
    }
    if (active.dataset['optionKind'] === 'rollup') {
      const rootUid = active.dataset['familyRoot'];
      if (!rootUid) return false;
      this.selectRollUp(rootUid);
      return true;
    }
    if (active.dataset['optionKind'] === 'related') {
      const related = this.relatedRows().find((candidate) => candidate.org.uid === active.dataset['orgUid']);
      if (!related) return false;
      this.selectRelated(related.org);
      return true;
    }
    const uid = active.dataset['orgUid'];
    const row = this.displayedRows().find((candidate) => candidate.display.item.uid === uid);
    if (!row) return false;
    this.selectItem(row.display.item);
    return true;
  }

  /**
   * Pick a family's roll-up. Mirrors `selectItem`'s contract: re-picking the current selection
   * changes nothing, except on the not-found dead end, where the pick is the viewer's way out. A new
   * pick lands on `/org/family-{rootUid}/overview` (#4133) rather than carrying the current page
   * across. No canonical fetch — the roll-up names a set, not a `b2b_org` row.
   */
  protected selectRollUp(rootUid: string): void {
    // Re-picking the current selection changes nothing — FR-014, as `selectItem` applies it — with
    // the same not-found exception: on the dead end the pick is the viewer's way out, and the
    // selection there never made it into the address.
    if (this.accountContextService.selectedRollUpRootUid() === rootUid) {
      // A CDP company page shows no company account either, so re-picking the selection leaves it too.
      if (this.isOnUnselectedAddress()) {
        this.orgLensNavigation.navigateToRollUpHome(rootUid);
      }
      this.rollUpSelected.emit();
      this.popoverRef()?.hide();
      return;
    }
    const searchMatch =
      this.searchRollUpRows().some((row) => row.rootUid === rootUid) && !this.accountContextService.canSelectRollUpFor(rootUid)
        ? this.items().find((item) => item.familyRootUid === rootUid)
        : undefined;
    const admitted = searchMatch
      ? this.accountContextService.selectRollUp(rootUid, { admitWhilePending: true, name: searchMatch.familyRootName ?? null })
      : this.accountContextService.selectRollUp(rootUid);
    if (!admitted) {
      return;
    }
    this.trackRollUpPick(rootUid, searchMatch ? 'staff-search' : 'family-row');
    // #4133: a new roll-up pick lands on the family's Memberships page, not the page it was made from. Unlike
    // an organization switch, the roll-up does not support every page — Org Profile is single-org
    // by definition (#4125) — so carrying the current page across can land on one that has no
    // roll-up rendering at all.
    this.orgLensNavigation.navigateToRollUpHome(rootUid);
    // The host (navbar) commits a mobile Org Lens preview and closes its drawer off this; without
    // it a roll-up picked from the Me or Project lens stays an invisible selection change.
    this.rollUpSelected.emit();
    this.popoverRef()?.hide();
  }

  /**
   * A CDP row opens that company's page. It is not a company account, so it never becomes the
   * selection — no account context, cookie, role-grants or CLA-only bookkeeping.
   */
  protected selectCdpCompany(cdpId: string): void {
    void this.router.navigate(['/', CDP_COMPANY_ROUTE_PREFIX, cdpId]);
    this.popoverRef()?.hide();
  }

  protected selectRelated(org: OrgRollUpSetOrg): void {
    const listed = this.items().find((item) => item.uid === org.uid);
    this.selectItem(listed ?? { uid: org.uid, accountId: org.accountId, name: org.name, logoUrl: org.logoUrl, isAssigned: false });
  }

  protected selectItem(item: OrgItem): void {
    // M3: the path guard skips the resolver for the organization already selected, so this pick is the
    // only place the row's CLA-only answer can reach the CLA-only shell. Recorded for a re-pick of the
    // selection too, which returns below without navigating.
    this.claOnlyAccess.noteAddressed(item.uid, item.claOnly === true, item.employeeViewChecked === true);
    // An unchecked CLA-only row says nothing about the employee view, so it must not erase a held employee or full-access mode.
    if (item.claOnly !== true || item.employeeViewChecked === true || item.employeeView === true) {
      this.viewModeService.noteAddressed(item.uid, item.employeeView === true);
      this.viewModeService.noteFullAccessAddressed(item.uid, item.fullAccess === true);
    }
    // Spec 050 FR-014 / US2 scenario 4: picking the organization already selected changes nothing —
    // no account emission (which page consumers refetch on), no canonical fetch, no navigation. The
    // one exception is the not-found dead end, where the selection is the cookie's or a default that
    // never made it into the address: the pick is still the viewer's way out, to that organization's
    // overview. The `isOnNotFound()` guard is load-bearing, not belt-and-braces — on a legacy
    // `/org/{page}` address a `'switch'` for the same organization would insert the segment, which
    // FR-014 forbids for a same-organization pick.
    if (item.uid === this.selectedAccountUid()) {
      // A CDP company page shows no company account either, so re-picking the selection leaves it too.
      if (this.isOnUnselectedAddress()) {
        this.orgLensNavigation.navigateToSelectedOrg('switch');
      }
      this.itemSelected.emit(item);
      this.popoverRef()?.hide();
      return;
    }
    const account: Account = {
      // Spec 002: selection is keyed by `uid`, which now carries the org account id (SFID) — persisted to
      // the cookie + sent to all /api/orgs/:orgUid/lens/* routes. `accountId` carries the same value for
      // display/analytics; the canonical fetch + Snowflake enrichment populate display fields.
      accountId: item.accountId ?? '',
      accountName: item.name,
      // Tier is org-specific — never carry over the previously selected org's value. Snowflake
      // enrichment (refreshFromSnowflake) populates it when authoritative data arrives; the empty
      // default matches PLACEHOLDER_ACCOUNT semantics. `slug` below is the indexed row's, never Snowflake's.
      membershipTier: '',
      isMember: item.isMember,
      logoUrl: item.logoUrl ?? null,
      uid: item.uid,
      // Spec 050: URL identity for `/org/{segment}/…` — from the indexed doc, never derived here.
      slug: item.slug,
    };
    this.accountContextService.setAccount(account);
    // Spec 020 US4 — fire-and-forget canonical record reconciliation. setAccount has already
    // applied the optimistic update; the canonical fetch patches the snapshot in-place when it
    // arrives. It settles either way: failures are logged (no UI toast, FR-020) and leave the
    // indexed snapshot.
    void this.accountContextService.refreshCanonicalRecord(account);
    // Spec 050 US2: the address names the organization on screen — stay on this Org Lens page,
    // re-addressed to the new selection (no-op outside Org Lens).
    this.orgLensNavigation.navigateToSelectedOrg('switch');
    this.itemSelected.emit(item);
    // Resolved from the viewChild rather than a template argument so the keyboard handler can
    // drive selection directly (it has no access to template reference variables).
    this.popoverRef()?.hide();
  }

  protected togglePanel(event: Event, popover: Popover): void {
    if (this.isSingleOrg()) return;
    popover.toggle(event);
  }

  protected onPopoverShow(): void {
    this.isPanelOpen.set(true);
    this.popoverShown.set(true);
    this.alignPanelTop();
    // Safety net when bootstrap raced ahead of the visibility gate (enabled was false on first tick).
    if (this.enabled() && this.items().length === 0 && !this.loading()) {
      this.bootstrapOrgList();
    }
    this.attachKeyboardHandler();
    // Non-LF-team callers land on the currently-selected option so Arrow keys can immediately navigate;
    // LF-team callers keep the pAutoFocus search input as their entry point per current UX.
    if (!this.isStaff()) {
      this.pendingInitialFocus = true;
      this.focusInitialOption();
    }
  }

  protected onPopoverHide(): void {
    this.isPanelOpen.set(false);
    this.popoverShown.set(false);
    this.pendingInitialFocus = false;
    this.searchControl.setValue('', { emitEvent: true });
    this.detachKeyboardHandler();
  }

  protected loadMore(): void {
    this.orgNavigationService.loadNextPage();
  }

  /** FR-010 Retry — the one shared Retry: role-grants lookup, then the list from its first page. */
  protected retryList(): void {
    // The control stays focusable while busy (aria-disabled, not disabled) so keyboard and screen-reader
    // users keep their place; this guard is what stops a second click from starting another retry.
    if (this.listRetrying()) {
      return;
    }
    this.emptyState.retry();
  }

  /**
   * Keyboard-navigation contract (WAI-ARIA APG combobox / listbox pattern):
   *   - ArrowDown / ArrowUp: move roving focus among role="option" rows
   *   - Home / End: focus first / last row
   *   - Enter / Space: activate the focused row
   *   - Escape: close the popover and return focus to the combobox trigger
   * Runs only while the panel is open; document-scoped so it also catches events fired on the
   * `appendTo="body"` popover panel (which lives outside the component subtree and would not
   * bubble to a host listener).
   */
  private attachKeyboardHandler(): void {
    if (!isPlatformBrowser(this.platformId) || this.keyDownListener) return;
    this.keyDownListener = (event: KeyboardEvent) => this.handleKeyDown(event);
    document.addEventListener('keydown', this.keyDownListener);
  }

  private detachKeyboardHandler(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    if (this.keyDownListener) {
      document.removeEventListener('keydown', this.keyDownListener);
      this.keyDownListener = null;
    }
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.isPanelOpen()) return;
    // Ignore events dispatched outside the popover panel and its trigger. The listener is
    // document-scoped so it can catch events fired on the `appendTo="body"` popover DOM (which
    // lives outside this component's subtree), but that scope also picks up keys pressed on
    // unrelated controls while the panel happens to be open — stealing Arrow/Home/End, and
    // breaking caret/text nav in inputs like the LF-team search field.
    if (!this.isEventInsidePanel(event)) return;

    // The caller is driving now, so the deferred initial-focus retry must not fire later and yank
    // focus back off whatever they navigated to while the list was still loading.
    this.pendingInitialFocus = false;

    // Escape always closes the panel — including from the LF-team search input.
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeAndRestoreFocus();
      return;
    }

    const options = this.listboxOptions();
    if (options.length === 0) return;

    const targetIsOption = event.target instanceof HTMLElement && event.target.getAttribute('role') === 'option';

    // ArrowDown from the search input (or the trigger, if Shift+Tab reopened focus there while
    // the panel is open) drops focus into the first option — the standard combobox+listbox
    // affordance that lets a caller "step into the list" without touching the mouse.
    if (event.key === 'ArrowDown' && !targetIsOption) {
      event.preventDefault();
      this.moveFocusTo(options, 0);
      return;
    }

    // All other option-nav keys only apply when an option is actually focused. Firing them on
    // the LF-team search input would break its caret navigation (Home/End) and its native Enter
    // handling, and would yank focus off the input mid-typing.
    if (!targetIsOption) return;

    const activeIndex = options.findIndex((el) => el === document.activeElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.moveFocusTo(options, activeIndex >= 0 ? Math.min(activeIndex + 1, options.length - 1) : 0);
        return;
      case 'ArrowUp':
        event.preventDefault();
        this.moveFocusTo(options, activeIndex > 0 ? activeIndex - 1 : 0);
        return;
      case 'Home':
        event.preventDefault();
        this.moveFocusTo(options, 0);
        return;
      case 'End':
        event.preventDefault();
        this.moveFocusTo(options, options.length - 1);
        return;
      case 'Enter':
      case ' ':
      case 'Spacebar': {
        // Do NOT rely on the browser's native <button> activation here. Keyboard activation is
        // the keydown *default action*, which the browser runs only after this listener returns
        // — and the microtask checkpoint fires as soon as the JS stack empties, i.e. BEFORE that
        // default action. A focus restore queued from this branch therefore moves focus off the
        // row before the browser activates it, the activation is dropped, and the caller gets
        // nothing: no selection and the panel stays open.
        //
        // Suppressing the default action and running the selection explicitly makes the order
        // deterministic and identical for Enter and Space (whose native activation timings
        // differ), and keeps preventDefault from letting Space scroll the panel.
        event.preventDefault();
        // Dispatch through the focused ELEMENT, never `displayedRows()[activeIndex]`. `options` is
        // every `[role=option]` in the DOM, and the pinned roll-up row is one of them while sitting
        // outside the row loop — indexing the rows by a DOM position therefore selected the row
        // after the focused one and dropped the last. Resolving by identity keeps the two lists
        // independent, so another out-of-loop option cannot reintroduce the same off-by-one.
        const active = options[activeIndex];
        if (!active || !this.activateOption(active)) return;
        // The row is leaving the DOM; restore focus to the combobox trigger to match Escape's
        // contract (WAI-ARIA APG) rather than dumping the keyboard caller on `body`.
        queueMicrotask(() => this.triggerRef()?.nativeElement.focus());
        return;
      }
      default:
        return;
    }
  }

  /** The not-found dead end or a CDP company page: an address that names no selected company. */
  private isOnUnselectedAddress(): boolean {
    return this.orgLensNavigation.isOnNotFound() || this.orgLensNavigation.isOnCdpCompanyPage();
  }

  /**
   * True when the event target is inside the popover panel or is the combobox trigger. Keeps
   * modifier variants (e.g. Shift+Home) on unrelated inputs from being hijacked while the panel
   * happens to be open; the trigger is included so a caller who Shift+Tabs back to it can still
   * use ArrowDown to open + move focus into the list.
   */
  private isEventInsidePanel(event: KeyboardEvent): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    const target = event.target;
    if (!(target instanceof Node)) return false;
    const container = this.popoverRef()?.container as HTMLElement | null | undefined;
    if (container?.contains(target)) return true;
    const trigger = this.triggerRef()?.nativeElement;
    return !!trigger && trigger.contains(target);
  }

  private listboxOptions(): HTMLElement[] {
    if (!isPlatformBrowser(this.platformId)) return [];
    const container = this.popoverRef()?.container as HTMLElement | null | undefined;
    if (!container) return [];
    return Array.from(container.querySelectorAll<HTMLElement>('[role="option"]'));
  }

  private moveFocusTo(options: HTMLElement[], index: number): void {
    const target = options[index];
    if (!target) return;
    options.forEach((el, i) => el.setAttribute('tabindex', i === index ? '0' : '-1'));
    target.focus();
  }

  private focusInitialOption(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    // Defer to the next microtask so the panel DOM is laid out and rows have been rendered.
    queueMicrotask(() => {
      const options = this.listboxOptions();
      if (options.length === 0) return;
      const selectedIdx = options.findIndex((el) => el.getAttribute('aria-selected') === 'true');
      this.moveFocusTo(options, selectedIdx >= 0 ? selectedIdx : 0);
      // The pinned roll-up row renders before `/api/nav/org-items` answers, so "the listbox is
      // empty" no longer means "the caller's organizations have not arrived". Clearing the retry
      // here would land initial focus on the roll-up for good and leave the selected organization
      // unfocused when its row finally renders — the exact deferral this flag exists for. Focus it
      // provisionally and keep the retry armed until the selected row is here, or the list has
      // settled and there is nothing further to wait for (#4415, Copilot). A selected roll-up's row
      // comes from the families answer, not the organization list, so while that answer is still on
      // its way the list being loaded does not settle anything. An answer that landed incomplete
      // renders no roll-up row at all, so nothing is owed then; waiting would let a later page of
      // organizations pull focus back off wherever the caller has moved to.
      const familiesAnswerOwed =
        this.accountContextService.rollUpFamiliesLoading() ||
        (this.accountContextService.rollUpFamiliesUnsettled() && !this.accountContextService.rollUpFamiliesIncomplete());
      // A selected CLA-only organization's row arrives with the deferred CLA-only rows, after the held list.
      const selectedRowOwed = (this.accountContextService.isRollUp() && familiesAnswerOwed) || this.orgNavigationService.claOnlyPending();
      if (selectedIdx >= 0 || (this.orgNavigationService.loaded() && !selectedRowOwed)) {
        this.pendingInitialFocus = false;
      }
    });
  }

  private closeAndRestoreFocus(): void {
    this.popoverRef()?.hide();
    this.triggerRef()?.nativeElement.focus();
  }

  /** One term's CDP group: nothing below the catalogue minimum or for a caller CDP results are not available to. */
  private initCdpSearchGroup(): Signal<OrgSelectorCdpGroup | null> {
    return toSignal(
      toObservable(computed(() => (this.popoverShown() ? this.trimmedSearchTerm() : ''))).pipe(
        debounceTime(CDP_COMPANY_SEARCH_DEBOUNCE_MS),
        distinctUntilChanged(),
        switchMap((term) => this.initCdpSearch(term))
      ),
      { initialValue: null }
    );
  }

  private initCdpGroup(): Signal<OrgSelectorCdpGroup | null> {
    return computed(() => {
      const group = this.cdpSearch();
      if (!group || !this.isStaff() || group.term !== this.trimmedSearchTerm() || this.searchFailed()) return null;
      // The CDP group (loading, rows or "unavailable") belongs below the B2B results of the SAME search. Until
      // that search's first page lands, the rows on screen are an older search's, so nothing shows for CDP yet. Paging
      // keeps the term, so the group stays while later pages load.
      if (group.term !== this.orgNavigationService.displayedTerm()) return null;
      if (group.status === 'settled' && !group.unavailable && group.items.length === 0) return null;
      return group;
    });
  }

  private initCdpSearch(term: string): Observable<OrgSelectorCdpGroup | null> {
    if (term.length < ORG_CATALOGUE_SEARCH_MIN_CHARS) return of(null);
    return this.cdpCompanyService.availability().pipe(
      take(1),
      switchMap((audience) => {
        if (audience !== 'available') return of(null);
        return this.cdpCompanyService.search(term).pipe(
          map(
            (response): OrgSelectorCdpGroup => ({
              term,
              status: 'settled',
              items: response.items.map((item) => ({ ...item, initial: item.name.trim().charAt(0).toUpperCase() })),
              unavailable: response.unavailable === true,
            })
          ),
          startWith<OrgSelectorCdpGroup>({ term, status: 'loading', items: [], unavailable: false })
        );
      })
    );
  }

  private trackRollUpPick(rootUid: string, source: OrgRollUpPickSource): void {
    const organizationCount = source === 'staff-search' ? 0 : (this.rollUpRows().find((row) => row.rootUid === rootUid)?.organizationCount ?? 0);
    const properties = { familyRootId: rootUid, organizationCount, source };
    this.plausible.trackEvent(ORG_ROLLUP_SELECTED_EVENT, properties);
    this.segment.trackEvent(ORG_ROLLUP_SELECTED_EVENT, properties);
  }

  private initRollUpRows(): OrgRollUpSelectorRow[] {
    const selectedRootUid = this.accountContextService.selectedRollUpRootUid();
    const rows = this.accountContextService.eligibleRollUpFamilies().map((family: OrgRollUpFamily) => ({
      rootUid: family.rootUid,
      name: orgRollUpAccount(family.rootUid, family.name).accountName,
      subtitle: `Combined view of related companies · ${organizationCountLabel(family.orgUids.length)}`,
      organizationCount: family.orgUids.length,
      isSelected: family.rootUid === selectedRootUid,
    }));
    // The selected roll-up keeps its row even while its family is not offered: the trigger already
    // shows a cookie-restored roll-up before the grants and families settle (and again while they
    // reload after Retry), and in the conglomerate case the count sits at 1 through that window.
    // Without the row the panel offered only organizations, so picking one silently left roll-up
    // mode (#4415, Cursor).
    if (selectedRootUid && !rows.some((row) => row.rootUid === selectedRootUid)) {
      const family = this.accountContextService.selectedRollUpFamily();
      const count = family?.orgUids.length ?? 0;
      rows.unshift({
        rootUid: selectedRootUid,
        name: orgRollUpAccount(selectedRootUid, family?.name ?? null).accountName,
        subtitle: count > 0 ? `Combined view of related companies · ${organizationCountLabel(count)}` : 'Combined view of related companies',
        organizationCount: count,
        isSelected: true,
      });
    }
    for (const row of this.searchRollUpRows()) {
      if (!rows.some((offered) => offered.rootUid === row.rootUid)) rows.push(row);
    }
    return rows;
  }

  private initSearchRollUpRows(): OrgRollUpSelectorRow[] {
    if (!this.searchActive()) {
      return [];
    }
    const selectedRootUid = this.accountContextService.selectedRollUpRootUid();
    const rows: OrgRollUpSelectorRow[] = [];
    for (const item of this.items()) {
      if (!item.familyRootUid || rows.some((row) => row.rootUid === item.familyRootUid)) continue;
      rows.push({
        rootUid: item.familyRootUid,
        name: orgRollUpAccount(item.familyRootUid, item.familyRootName).accountName,
        subtitle: 'Combined view of related companies',
        organizationCount: 0,
        isSelected: item.familyRootUid === selectedRootUid,
      });
    }
    return rows;
  }

  private initRelatedRows(): OrgRelatedCompanyRow[] {
    if (this.searchActive()) return [];
    const selectedUid = this.selectedAccountUid();
    const displayByUid = new Map(this.displayedItems().map((display) => [display.item.uid, display]));
    return this.accountContextService.relatedCompanies().map((org) => {
      const display = displayByUid.get(org.uid);
      return {
        org,
        isSelected: org.uid === selectedUid,
        roleLabel: display?.roleLabel ?? '',
        roleIcon: display?.roleIcon ?? '',
        roleTooltip: display?.roleTooltip ?? '',
      };
    });
  }

  private initDisplayedRows(): OrgSelectorRow[] {
    const relatedUids = new Set(this.relatedRows().map((row) => row.org.uid));
    const rows = relatedUids.size === 0 ? this.displayedItems() : this.displayedItems().filter((display) => !relatedUids.has(display.item.uid));
    const searchActive = this.searchActive();
    const sectioned = searchActive && rows.some((row) => row.item.isAssigned === false);
    if (!sectioned) {
      return rows.map((display) => this.toRow(display, null, searchActive));
    }

    let assignedSeen = false;
    let discoveredSeen = false;
    return rows.map((display) => {
      if (display.item.isAssigned === false) {
        const heading = discoveredSeen ? null : 'All companies';
        discoveredSeen = true;
        return this.toRow(display, heading, searchActive);
      }
      const heading = assignedSeen ? null : 'Your companies';
      assignedSeen = true;
      return this.toRow(display, heading, searchActive);
    });
  }

  /**
   * Chip text is resolved here rather than in the template: only discovered rows carry one, because
   * the caller has no other context for what such an organization is to the LF, whereas an assigned
   * row's membership is already implied by the caller administering it.
   */
  private toRow(display: DisplayOrgItem, heading: string | null, searchActive: boolean): OrgSelectorRow {
    // The chip is search-result context (this org's relationship to LF), not a property of the row
    // that should surface before there is a search to explain it — a restored pin is discovered by
    // the same flag with no search behind it.
    if (display.item.isAssigned !== false || !searchActive) {
      return { display, heading, membershipLabel: null, membershipStatus: null };
    }

    return {
      display,
      heading,
      membershipLabel: display.item.isMember ? 'Member' : 'Non-member',
      membershipStatus: display.item.status ?? null,
    };
  }

  /**
   * Align the panel's top edge with the selector trigger. Only applies at lg+, where the SCSS sets
   * `position: fixed` (viewport-relative). Below that PrimeNG uses absolute (document-relative)
   * positioning, so a viewport-relative top would mis-place the panel on scroll.
   */
  private alignPanelTop(): void {
    if (!isPlatformBrowser(this.platformId) || !window.matchMedia('(min-width: 1024px)').matches) {
      return;
    }
    const trigger = this.triggerRef()?.nativeElement;
    const container = this.popoverRef()?.container as HTMLElement | null | undefined;
    if (trigger && container) {
      container.style.top = `${Math.round(trigger.getBoundingClientRect().top)}px`;
    }
  }

  private bootstrapOrgList(): void {
    // Never the roll-up sentinel: it names no organization for the list to pin (see `orgListPinUid`).
    const restoredUid = this.accountContextService.orgListPinUid();
    // Shown only because the mobile drawer previews Org Lens (#4208): load the list without bootstrap semantics, so it
    // can't default-select an organization, clear one or navigate away — the page underneath is another lens's.
    if (this.lensService.previewingMenuLens()) {
      this.orgNavigationService.refreshList(restoredUid);
      return;
    }
    this.orgNavigationService.resetAndReload(restoredUid);
  }

  /** LFXV2-3029 — authority-first precedence, shared with the default-organization ranking (`resolveOrgRolePersona`). */
  private resolvePersona(
    uid: string,
    writerSet: Set<string>,
    auditorSet: Set<string>,
    inheritedWriterSet: Set<string>,
    inheritedAuditorSet: Set<string>
  ): OrgRolePersona | null {
    return resolveOrgRolePersona(uid, { writerSet, inheritedWriterSet, auditorSet, inheritedAuditorSet });
  }

  /**
   * LFXV2-3029 — product naming, agreed with the team (Sep 2026): "Org Admin Editor"/"Org Admin
   * Viewer" for a direct grant, "Org Admin Editor (Inherited)"/"Org Admin Viewer (Inherited)" for a
   * roll-up-derived grant. `inherited-writer` is no longer a dead branch: the FGA model change
   * makes `writer` cascade, so a roll-up grant now confers real edit authority, not view-only.
   *
   * `showOriginalSuffix` conditions the "(Original)" suffix on a direct row: a single per-caller
   * decision across the caller's whole resolved set, never per organization — see
   * `hasHierarchyAssociation`. `(Inherited)` always renders on an inherited row regardless, since an
   * inherited row cannot exist without a hierarchy association.
   */
  private personaToLabel(persona: OrgRolePersona | null, showOriginalSuffix: boolean): string {
    switch (persona) {
      case 'direct-writer':
        return showOriginalSuffix ? 'Company Admin Editor (Original)' : 'Company Admin Editor';
      case 'direct-auditor':
        return showOriginalSuffix ? 'Company Admin Viewer (Original)' : 'Company Admin Viewer';
      case 'inherited-writer':
        return 'Company Admin Editor (Inherited)';
      case 'inherited-auditor':
        return 'Company Admin Viewer (Inherited)';
      default:
        return '';
    }
  }

  /** Editor (direct or inherited) → pen; viewer (direct or inherited) → eye. `inherited-writer` now gets the edit icon since a roll-up editor can actually edit. */
  private personaToIcon(persona: OrgRolePersona | null): string {
    if (persona === 'direct-writer' || persona === 'inherited-writer') return 'fa-light fa-pen-to-square';
    if (persona === 'direct-auditor' || persona === 'inherited-auditor') return 'fa-light fa-eye';
    return '';
  }

  /**
   * Inherited-only tooltip text; empty string for a direct row so PrimeNG hides the tooltip.
   * Names the source organization without asserting a role or assuming it is a parent (the
   * source can be a sibling or child too) — a role-specific "View-only access inherited from…"
   * wording would misdescribe an inherited-writer row, which is now a real editor grant, not
   * view-only.
   */
  private personaToTooltip(persona: OrgRolePersona | null, sourceOrgName: string): string {
    if (!sourceOrgName) return '';
    if (persona === 'inherited-writer' || persona === 'inherited-auditor') {
      return `Inherited from your access to ${sourceOrgName}`;
    }
    return '';
  }
}

function organizationCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'company' : 'companies'}`;
}
