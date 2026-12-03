// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, Location } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, inject, Injector, PLATFORM_ID, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import type {
  ClaGroupOption,
  OrgClaAttestationClose,
  OrgClaCoverageChip,
  OrgClaDesigneeRefusal,
  OrgClaDetailTab,
  OrgClaDetailTabView,
  OrgClaGroup,
  OrgClaGroupList,
  OrgClaGroupPickerResult,
  OrgClaIdentifyManagerResult,
  OrgClaSignAttestations,
  OrgClaSignHandoffDialogData,
  OrgClaSignSelection,
  OrgClaStatusDisplay,
} from '@lfx-one/shared/interfaces';
import {
  CCLA_SIGN_COPY,
  ORG_CLA_AUTO_ECLA_LOCKED_HINT,
  ORG_CLA_DESIGNEE_REFUSAL_COPY,
  ORG_CLA_DESIGNEE_RESTING_COPY,
  ORG_CLA_DETAIL_TABS,
  ORG_CLA_DOWNLOAD_COPY,
  ORG_CLA_EASYCLA_ROLE_MISSING_COPY,
  ORG_CLA_EASYCLA_ROLE_MISSING_ERROR_CODE,
  ORG_CLA_IDENTIFY_MANAGER_COPY,
  ORG_CLA_HEADING_STATUS,
  ORG_CLA_LOCKED_TAB_COPY,
  ORG_CLA_NOT_STARTED_COPY,
  ORG_CLA_REVIEW_COPY_FAILURE,
  ORG_CLA_SIGN_SELECTION_STATE,
  ORG_CLA_STATUS_DISPLAY,
  ORG_CLA_VIEW_ONLY_COPY,
  ORG_EASYCLA_RETURN_PARAMS_RESET,
  ORG_EASYCLA_RETURN_SIGNED_PARAM,
  ORG_EASYCLA_RETURN_SIGNED_VALUE,
  ORG_EASYCLA_SIGNATURE_PARAM,
  ORG_LENS_EMPTY_STATE_COPY,
} from '@lfx-one/shared/constants';
import {
  downloadFromUrl,
  formatClaSignedOnInstant,
  isSameClaGroup,
  orgClaCoverageChips,
  orgClaCoverageSummary,
  orgClaGroupForAddress,
  orgClaIsViewOnly,
  orgClaPairFoundationSfid,
  orgClaPairProjectSfid,
  orgClaCatalogueGroup,
  orgClaPreviewGroup,
  orgClaReviewCopyFilename,
  isOrgClaSendByEmailChoice,
  easyclaReturnOrgParam,
} from '@lfx-one/shared/utils';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { MenuItem, MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import {
  catchError,
  combineLatest,
  concatMap,
  distinctUntilChanged,
  filter,
  finalize,
  first,
  map,
  merge,
  Observable,
  of,
  skip,
  skipWhile,
  Subject,
  switchMap,
  take,
  takeUntil,
  tap,
  timeout,
  TimeoutError,
  timer,
} from 'rxjs';

import { BreadcrumbComponent } from '@components/breadcrumb/breadcrumb.component';
import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { MessageComponent } from '@components/message/message.component';
import { OrgLensEmptyStateComponent } from '@components/org-lens-empty-state/org-lens-empty-state.component';
import { TagComponent } from '@components/tag/tag.component';
import { AccountContextService } from '@services/account-context.service';
import { OrgLensNavigationService } from '@services/org-lens-navigation.service';
import { OrgLensClaService } from '@services/org-lens-cla.service';
import { OrgLensEmptyStateService } from '@services/org-lens-empty-state.service';
import { OrgRoleGrantsService } from '@services/org-role-grants.service';
import { OpenIntercomDirective } from '@shared/directives/open-intercom.directive';
import { OrgClaAutoEclaWritesService } from '@shared/services/org-cla-auto-ecla-writes.service';
import { OrgClaSelfClaimsService } from '@shared/services/org-cla-self-claims.service';
import { OrgClaSelfRemovalsService } from '@shared/services/org-cla-self-removals.service';
import { OrgClaReturnService } from '@shared/services/org-cla-return.service';
import { serverAuthoredMessage } from '@shared/utils/http-error.utils';
import { nameDynamicDialog } from '@shared/utils/name-dynamic-dialog';

import { orgClaCoverageDialogConfig, OrgEasyclaCoverageDialogComponent } from '../org-easycla-coverage-dialog/org-easycla-coverage-dialog.component';
import {
  orgClaIdentifyManagerDialogConfig,
  OrgEasyclaIdentifyManagerDialogComponent,
} from '../org-easycla-identify-manager-dialog/org-easycla-identify-manager-dialog.component';
import {
  orgClaManagerQuestionDialogConfig,
  OrgEasyclaManagerQuestionDialogComponent,
} from '../org-easycla-manager-question-dialog/org-easycla-manager-question-dialog.component';
import { OrgEasyclaAttestationComponent } from '../org-easycla-sign/org-easycla-attestation.component';
import { OrgEasyclaSendByEmailComponent } from '../org-easycla-sign/org-easycla-send-by-email.component';
import { OrgEasyclaSignHandoffComponent } from '../org-easycla-sign/org-easycla-sign-handoff.component';
import { OrgEasyclaActivityLogComponent } from './org-easycla-activity-log.component';
import { OrgEasyclaApprovalListComponent } from './org-easycla-approval-list.component';
import { OrgEasyclaContributorAcknowledgmentsComponent } from './org-easycla-contributor-acknowledgments.component';
import { OrgEasyclaManagersComponent } from './org-easycla-managers/org-easycla-managers.component';
import { OrgEasyclaRecentActivityComponent } from './org-easycla-recent-activity.component';

/** The refusal sentence for a designee write, read from the BFF's upstream code; anything else is unknown. */
function designeeRefusalCopy(error: unknown): string {
  const code = error instanceof HttpErrorResponse ? (error.error as { upstreamCode?: unknown } | null)?.upstreamCode : undefined;
  return typeof code === 'string' && Object.hasOwn(ORG_CLA_DESIGNEE_REFUSAL_COPY, code)
    ? ORG_CLA_DESIGNEE_REFUSAL_COPY[code as OrgClaDesigneeRefusal]
    : ORG_CLA_DESIGNEE_REFUSAL_COPY.unknown;
}

@Component({
  selector: 'lfx-org-easycla-detail',
  imports: [
    BreadcrumbComponent,
    ButtonComponent,
    EmptyStateComponent,
    MessageComponent,
    OpenIntercomDirective,
    OrgEasyclaActivityLogComponent,
    OrgEasyclaApprovalListComponent,
    OrgEasyclaContributorAcknowledgmentsComponent,
    OrgEasyclaManagersComponent,
    OrgEasyclaRecentActivityComponent,
    OrgLensEmptyStateComponent,
    SkeletonModule,
    TagComponent,
    ToggleComponent,
  ],
  providers: [DialogService],
  templateUrl: './org-easycla-detail.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrgEasyclaDetailComponent {
  /**
   * The budget for waiting on a just-signed agreement to appear in the organization's list.
   *
   * EasyCLA writes the signature when DocuSign calls it back, and that callback races the
   * signatory's return trip — so a list that arrives without the row is "not yet", not "no". The
   * budget bounds how long the page is willing to say that: twelve further attempts, two seconds
   * apart (about 24 seconds when each list returns quickly).
   *
   * `perAttemptTimeoutMs` bounds the poll in wall-clock time, not only in count. Without it a
   * stalled BFF can leave each attempt waiting the gateway timeout (`API_GW_TIMEOUT_MS`, 30s), and
   * `concatMap` runs the attempts in series — twelve of those would take about six minutes. The
   * cap keeps each attempt to 3s. A timed-out attempt is treated the same as a failed one: another
   * try if the budget still has one, otherwise the same exhausted-wait settlement. Sized well below
   * the gateway timeout so one network stall cannot swallow the whole budget.
   *
   * `waitDeadlineMs` bounds the whole wait. The interval keeps ticking while `concatMap` is busy,
   * so slow attempts queue behind each other and twelve near-timeout attempts would run to about
   * 38s. The deadline ends the wait at 30s with whatever the last answer was.
   */
  private static readonly signedRowRetryDelayMs = 2000;
  private static readonly signedRowRetries = 12;
  private static readonly signedRowPerAttemptTimeoutMs = 3000;
  private static readonly signedRowWaitDeadlineMs = 30_000;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly accountContext = inject(AccountContextService);
  private readonly orgLens = inject(OrgLensNavigationService);
  private readonly orgRoleGrantsService = inject(OrgRoleGrantsService);
  private readonly claService = inject(OrgLensClaService);
  private readonly claReturn = inject(OrgClaReturnService);
  private readonly autoEclaWrites = inject(OrgClaAutoEclaWritesService);
  private readonly selfRemovals = inject(OrgClaSelfRemovalsService);
  private readonly selfClaims = inject(OrgClaSelfClaimsService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  protected readonly emptyState = inject(OrgLensEmptyStateService);

  // The signed-row wait is started from an adoption callback, which is outside the construction-time
  // injection context `toObservable` would otherwise take implicitly.
  private readonly injector = inject(Injector);

  private detached = false;

  protected readonly activeTab = signal<OrgClaDetailTab>('overview');
  protected readonly downloading = signal(false);
  protected readonly reviewCopyDownloading = signal(false);
  protected readonly fetchError = signal(false);

  /**
   * Catalogue read for a pasted group address (#2293). Idle when a signed row or a matching
   * picker selection already names the page, so those visits make no extra upstream call.
   * Keyed on organization and group id so a reused component (A → B → A) cannot keep the
   * previous group's name. In flight is not a state here: `cataloguePending` reads it as a key
   * with no answer yet.
   */
  private readonly catalogue = signal<
    { kind: 'idle' } | { kind: 'group'; key: string; option: ClaGroupOption } | { kind: 'not-found'; key: string } | { kind: 'error'; key: string }
  >({ kind: 'idle' });
  protected readonly easyclaRoleMissing = signal(false);
  protected readonly easyclaRoleMissingCopy = ORG_CLA_EASYCLA_ROLE_MISSING_COPY;
  private readonly claLoadingState = signal(false);
  private readonly loadedManagerCount = signal<{ signatureId: string; count: number } | null>(null);
  /**
   * Lists fetched by the flagged wait, fed back into the page's own `claData`.
   *
   * The wait asks the service directly rather than re-driving `orgUid$`, because that stream is
   * keyed on the organization and re-raising it would put the skeleton back over a list the viewer
   * may already be reading. Its answers still have to reach the page — the row it is waiting for is
   * the one the page must then render — so they arrive here instead.
   */
  private readonly retriedList$ = new Subject<OrgClaGroupList | null>();
  private readonly rosterChanged$ = new Subject<string>();
  /** Fires on each organization load, so a roster re-read requested before it can never land after it. */
  private readonly listReloaded$ = new Subject<void>();

  /**
   * A signing trip is in flight: this address carries the flag EasyCLA was told to return with.
   *
   * Read once, at construction, from the committed address rather than as a stream. The flag is
   * spent by this visit and removed from the address when the wait settles, and a stream would read
   * that removal as the flag having been withdrawn mid-wait.
   */
  private readonly awaitingSignedRow = signal(this.readReturnFlag());

  /**
   * The organization an open flagged return is about, read straight off the address.
   *
   * Everything about a return has to be keyed on this rather than on whichever organization
   * happens to be selected. Adoption is asynchronous, so for the whole window before it lands the
   * selection is still the one the cookie restored — a different company, whose list is not
   * evidence about the agreement just signed. Read from the name and not from the adoption result
   * precisely because that window opens before there is a result to read.
   *
   * Naming still grants nothing. This value only ever *withholds*: it decides which list the page
   * is allowed to treat as an answer, never which list is fetched or which organization is
   * selected. A crafted name therefore buys a skeleton until the wait settles, which is what the
   * adoption miss already produces.
   *
   * Null for a flagged address that names nobody, which has only the selection to go on.
   */
  private readonly returnOrgUid = this.readReturnOrgUid();

  /** Set once the return is over, so neither settle path can strip the address twice. */
  private returnSettled = false;

  /**
   * The first settled list has come back without the row, so the wait is now visible.
   *
   * Separate from `awaitingSignedRow` because the ordinary fetch is already indistinguishable from
   * a wait on screen — both are the skeleton. The copy is worth showing only once the page knows it
   * is waiting on EasyCLA rather than on its own request, which is exactly the first miss.
   */
  protected readonly confirmingSignature = signal(false);

  /** The copy shown under the skeleton while the just-signed agreement is still being confirmed. */
  protected readonly confirmingSignatureCopy = CCLA_SIGN_COPY.returnWait;

  /**
   * The flagged wait ended with a list in hand and no row for this group.
   *
   * Survives `settleReturn` stripping `signed=1`, so this visit does not fall through to the
   * hasn't-signed empty state. A later load of the stripped address does not set it, and moving to
   * another organization or agreement clears it — the component is reused across both.
   */
  protected readonly signatureStillUnlisted = signal(false);

  protected readonly returnPendingTitle = CCLA_SIGN_COPY.returnPendingTitle;
  protected readonly returnPendingSubtitle = CCLA_SIGN_COPY.returnPendingSubtitle;
  protected readonly returnPendingRefresh = CCLA_SIGN_COPY.returnPendingRefresh;

  /** One hand-off at a time. Also what disables Start while a flow is open. */
  protected readonly signingOpen = signal(false);

  /**
   * Every agreement a send-by-email POST has succeeded for on this component instance.
   *
   * Keyed to the displayed agreement. The address decides which group is displayed, including
   * when this component is reused across `:claGroupId`, so a move away from the emailed group
   * stops showing it. Coming back still finds the lock, because the list remembers every group
   * emailed on this instance.
   *
   * A list rather than one key, because emailing a different group is deliberately allowed: with a
   * single slot the sequence A → B → A forgets A. The unsigned overview does not reload on a route
   * change (the list is keyed on organization, and it still will not hold either agreement), so
   * forgetting is what lets a second copy of A's CCLA go out.
   */
  private readonly mailedAgreements = signal<{ orgUid: string; claGroupId: string }[]>([]);

  /**
   * The attestation dialog, or send-by-email while the signatory is still being named. Held so
   * an organization switch can close it. Never holds the self-sign hand-off, and never holds
   * send-by-email after Send — by then a signing session exists for the organization that was
   * selected when the viewer confirmed.
   */
  private uncommittedSigningDialog: DynamicDialogRef | null = null;

  /**
   * The designee write holding the Start lock. A context change releases the lock and clears this,
   * so a late response from the old group must not touch a lock a newer flow may now hold.
   */
  private pendingDesigneeWrite: object | null = null;

  /**
   * Set by the approval tab after it writes; `null` until then, so the row's own count is used.
   *
   * Keyed on the signature rather than held as a bare number: Angular reuses this component when
   * only `:signatureId` changes, so an unkeyed override would carry one agreement's count onto the
   * next agreement's badge.
   */
  private readonly approvalCountOverride = signal<{ signatureId: string; count: number } | null>(null);

  /** Set by the acknowledgments tab each time it loads, so the badge follows what the tab shows. */
  private readonly panelAcknowledgmentCount = signal<{ signatureId: string; count: number } | null>(null);

  /**
   * Whether ACS grants the current viewer the Auto ECLA write for this agreement's pair (#1988).
   * `null` while the hop is in flight — the toggle stays disabled during that window rather than
   * enabled from an unchecked grant; enablement waits for this answer, while the explanation
   * follows the roster on its own, so an off-roster viewer sees it even while this is `null`.
   * `false` disables it (#3406); it never hides
   * it, because the stored value is readable by anyone who can open the agreement. Whether a
   * sentence explains the disabled switch follows the roster alone — see `initAutoEclaLocked`.
   *
   * The running write and the value last asked for or confirmed live in
   * `OrgClaAutoEclaWritesService`, keyed on organization and signature, so both survive leaving
   * the page. Another agreement's flip cannot show through. A settled value is dropped when the
   * list row carries it, and whenever this page loads the organization's CLA list (on arrival or
   * an organization switch — not the retry that waits for a just-signed agreement), so another
   * manager's change shows once that list is loaded again. A running write's value is never dropped, and a
   * project change does not refetch the list, so the value survives that.
   */
  private readonly autoEclaAllowed = signal<boolean | null>(null);

  protected readonly companyName = computed(() => this.accountContext.selectedAccount()?.accountName ?? '');
  protected readonly hasCompany = computed(() => !!this.accountContext.selectedAccount()?.uid);
  protected readonly selectedOrgUid = computed(() => this.accountContext.selectedAccount()?.uid ?? '');

  // Spec 053 — the page-level state replacing the page, or null when the page renders (FR-016).
  protected readonly pageState = this.emptyState.pageState;
  protected readonly hasPageState = this.emptyState.hasPageState;
  protected readonly correlationId = this.orgRoleGrantsService.correlationId;

  protected readonly orgContextLoaded: Signal<boolean> = computed(() => this.hasPageState() || this.emptyState.pageReady());

  /** The CLA Group this page is about. The authoritative half of the address (#2364). */
  private readonly claGroupId: Signal<string> = toSignal(
    this.route.paramMap.pipe(
      map((params) => (params.get('claGroupId') ?? '').trim()),
      distinctUntilChanged()
    ),
    { initialValue: (this.route.snapshot.paramMap.get('claGroupId') ?? '').trim() }
  );

  /**
   * Which agreement within that group, when the group id alone does not say.
   *
   * Narrows; never overrides. A signature naming a row in another group, or one no longer in the
   * list, leaves the group id to decide — see `orgClaGroupForAddress`.
   */
  private readonly signatureId: Signal<string> = toSignal(
    this.route.queryParamMap.pipe(
      map((params) => (params.get(ORG_EASYCLA_SIGNATURE_PARAM) ?? '').trim()),
      distinctUntilChanged()
    ),
    { initialValue: (this.route.snapshot.queryParamMap.get(ORG_EASYCLA_SIGNATURE_PARAM) ?? '').trim() }
  );

  /**
   * The CLA Group the picker chose, when this page was opened as the preview a signatory reads
   * before starting a corporate CLA (#1983). Null on the server, and on an address the choice does
   * not belong to.
   *
   * Carried by the navigation so a card click names the page without a further read. An address
   * with no selection — pasted, bookmarked, or restored without its state — is named by the
   * catalogue read instead (#2293). Angular copies the non-router keys of a restored
   * `history.state` onto the navigation it synthesises, so in-app back and forward arrive here with
   * the choice still attached.
   *
   * Captured once. Whether it is what renders is `showingPreview`, which also weighs the list and
   * the live route param.
   */
  private readonly previewSelection: OrgClaSignSelection | null = this.readPreviewSelection();

  // Every selection the viewer makes, including clearing it.
  private readonly selectedOrgUid$ = toObservable(computed(() => this.accountContext.selectedAccount()?.uid)).pipe(distinctUntilChanged());

  private readonly orgUid$ = this.selectedOrgUid$.pipe(filter((uid): uid is string => !!uid));

  // Emits when what the page is showing changes — the selected organization, or the agreement in
  // the address — skipping the value present at subscribe time. Neither change destroys this
  // component: switching organizations re-drives the list fetch, and Angular reuses the component
  // when the route parameters change. So `takeUntilDestroyed` alone leaves an in-flight download
  // running against a context the viewer has left, and its response would hand them one
  // organization's or agreement's document while the page shows another. Cancelling drops the
  // response and the request with it.
  //
  // Both halves of the address are watched, because either can change which agreement is on
  // screen: the group id moves to a different CLA Group, and the signature moves between two rows
  // within one group. Watching only the group id would leave the download that the *other* signing
  // entity's row started running, and hand over that entity's document.
  //
  // The organization arm is the unfiltered stream, not `orgUid$`: clearing the selection empties
  // the page just as switching does, so it must cancel too, and the non-empty filter would
  // swallow it.
  private readonly contextChanged$ = combineLatest([this.selectedOrgUid$, toObservable(this.claGroupId), toObservable(this.signatureId)]).pipe(skip(1));

  private readonly claData: Signal<OrgClaGroupList | null | undefined> = this.initClaData();

  /**
   * `toSignal` holds the previous organization's response until the new one arrives, so the
   * selection changes before the data does. Rendering that window would show one organization's
   * agreement, signer and covered projects under another organization's name. Mirrors the list
   * page, which folds the same mismatch into its loading state.
   */
  private readonly claDataIsForSelectedOrg = computed(() => {
    const data = this.claData();
    return !data || data.orgUid === this.accountContext.selectedAccount()?.uid;
  });

  // The list is awaited even when a picker selection is in hand (#2364). It has to be: a signed row
  // for this group outranks the selection, and until the list lands the page cannot tell a preview
  // from the agreement that already exists. Rendering the preview first and correcting it would
  // show a signatory "not yet signed" for an agreement their organization holds.
  // The flagged wait is part of loading, not a state beside it. The signatory has come back from
  // signing and their agreement is not listed yet, so settling now would render `cannotPreview` —
  // telling them this page can say nothing about a group they have just signed for. Holding the
  // skeleton is the honest answer until the wait has either found the row or spent its budget.
  //
  // An open wait also outranks a failed request, for the same reason the wait treats a failure as a
  // not-yet and asks again: a retry can still produce the row, and one that does clears the error.
  // Without this the page would contradict its own retries — the signatory reading "we couldn't
  // load your CLAs" for the whole budget over a failure that was never terminal. Once the wait is
  // spent the override goes with it and an error that outlived it renders normally.
  protected readonly claLoading = computed(
    () =>
      this.hasCompany() &&
      (this.claData() === undefined || this.claLoadingState() || !this.claDataIsForSelectedOrg() || this.waitingOnSignedRow()) &&
      (!this.fetchError() || this.waitingOnSignedRow())
  );

  /**
   * The wait is still open and has nothing to show for it yet.
   *
   * Gated on the row being absent as well as the flag being live, so a list that already carries
   * the agreement renders immediately — the wait settles asynchronously and the page should not
   * hold a skeleton over a row it is holding.
   */
  private readonly waitingOnSignedRow = computed(() => this.awaitingSignedRow() && !this.listedGroupForAddress());

  /**
   * Whether the list in hand is the one this visit is entitled to answer from.
   *
   * Ordinarily every list the page holds is the selected organization's, so this is vacuously
   * true. While a flagged return that named an organization is open it is not: the page is still
   * showing the list of whichever organization the cookie restored, and adoption has not yet
   * replaced it.
   */
  private readonly claDataIsForReturnOrg = computed(() => {
    if (!this.awaitingSignedRow() || !this.returnOrgUid) return true;
    const data = this.claData();
    return !data || data.orgUid === this.returnOrgUid;
  });

  /**
   * The agreement this address resolves to, out of the organization's own list.
   *
   * The rule — named signature first, then newest signed, then the list's own order — lives in the
   * shared selector so it is stated once and unit-testable away from this component. Notably it is
   * *not* a `find` on the group id: an organization with two signing entities holds two agreements
   * at one group id, and first match can hand back the other entity's once it signs.
   *
   * Which is also why a list belonging to the wrong organization resolves to nothing rather than
   * being matched and corrected later. One group id carries a row per signing entity, so during a
   * return the restored organization can hold a signed agreement at the very same group — and
   * matching it would put that company's signer, date and document in front of someone who has
   * just signed for a different one. Withholding until adoption lands is the only honest answer,
   * and the wait this keeps open is the state the page is already in.
   */
  private readonly listedGroupForAddress = computed(() =>
    this.claDataIsForReturnOrg() ? orgClaGroupForAddress(this.claData()?.claGroups ?? [], this.claGroupId(), this.signatureId() || undefined) : undefined
  );

  /** The agreement resolved out of the address, or the preview's stand-in for one. */
  protected readonly claGroup: Signal<OrgClaGroup | undefined> = computed(() => this.initClaGroup());

  /**
   * Picker state names this address. Re-checked against the live route param: the selection is
   * captured once, and Angular reuses this component when only `:claGroupId` changes.
   */
  private readonly previewMatchesAddress = computed(() => !!this.previewSelection && isSameClaGroup(this.previewSelection.claGroupId, this.claGroupId()));

  /**
   * Whether the preview is what this address resolves to: a selection that names this group, and
   * no signed row for it (#2364).
   *
   * The selection alone is not enough. It survives history restoration, so a signatory who signs
   * and comes back to this address still has it — and the agreement they now hold has to win.
   */
  private readonly showingPreview = computed(() => this.previewMatchesAddress() && !this.listedGroupForAddress());

  /**
   * When set, the page still needs the catalogue. Null while the list is in flight, or once a
   * signed row or a matching picker selection has already answered — those must not call upstream.
   */
  private readonly catalogueLookupKey = computed(() => {
    if (!isPlatformBrowser(this.platformId)) return null;
    if (!this.hasCompany() || this.claLoading() || this.fetchError() || !this.claData()) return null;
    const id = this.claGroupId();
    const orgUid = this.selectedOrgUid();
    if (!id || !orgUid) return null;
    // A just-signed return is waiting on the list, not on the catalogue. Fetching the unsigned
    // overview here would tell someone who just signed that the agreement has not been started.
    if (this.awaitingSignedRow() || this.signatureStillUnlisted()) return null;
    if (this.listedGroupForAddress() || this.previewMatchesAddress()) return null;
    return `${orgUid}::${id}`;
  });

  protected readonly cataloguePending = computed(() => {
    const key = this.catalogueLookupKey();
    if (!key) return false;
    const cat = this.catalogue();
    if (cat.kind === 'error' && cat.key === key) return false;
    if ((cat.kind === 'group' || cat.kind === 'not-found') && cat.key === key) return false;
    return true;
  });

  protected readonly catalogueFailed = computed(() => {
    const key = this.catalogueLookupKey();
    const cat = this.catalogue();
    return !!key && cat.kind === 'error' && cat.key === key;
  });

  protected readonly groupNotFound = computed(() => {
    const key = this.catalogueLookupKey();
    const cat = this.catalogue();
    return !!key && cat.kind === 'not-found' && cat.key === key;
  });

  /** The catalogue row naming this page, when neither a signed row nor the picker does. */
  private readonly catalogueOption = computed(() => {
    if (this.listedGroupForAddress() || this.showingPreview()) return undefined;
    const key = `${this.selectedOrgUid()}::${this.claGroupId()}`;
    const cat = this.catalogue();
    return cat.kind === 'group' && cat.key === key ? cat.option : undefined;
  });

  /** Why Start is hidden on a catalogue-backed unsigned overview, or '' when Start is offered. */
  protected readonly catalogueSignBlockReason = computed(() => {
    const option = this.catalogueOption();
    if (!option) return '';
    if (!option.projectSfid) return CCLA_SIGN_COPY.picker.multiProjectDisabledReason;
    if (option.cclaEnabled !== true) return CCLA_SIGN_COPY.picker.cclaDisabledReason;
    return '';
  });

  /**
   * The non-executable review copy is the group's corporate template, and the CLA service refuses
   * that template for a group with no corporate CLA. Hidden there rather than offered to fail. A
   * group covering several projects still has one, so it keeps the review copy and loses only Start.
   */
  protected readonly offersReviewCopy = computed(() => {
    const option = this.catalogueOption();
    return !option || option.cclaEnabled === true;
  });

  /**
   * A group address this page can say nothing about (#2364): no signed row, no matching picker
   * choice, and no catalogue answer to build an overview from.
   *
   * Rendered in place rather than redirected to the list, because the group address is the one the
   * signing overview claims. The catalogue read (#2293) names such an address, and an id it does
   * not know is `groupNotFound`. What is left is a just-signed return, which the catalogue is
   * deliberately not asked about and whose own pending state normally renders first.
   */
  protected readonly cannotPreview = computed(
    () =>
      this.hasCompany() &&
      !this.claLoading() &&
      !this.fetchError() &&
      !this.catalogueFailed() &&
      !this.cataloguePending() &&
      !this.groupNotFound() &&
      !!this.claData() &&
      !!this.claGroupId() &&
      !this.claGroup()
  );

  // Withheld while `cannotPreview` owns the empty state, so one visit cannot render both. An
  // address with no group id at all is the only remaining way to reach this — which the router
  // cannot produce for this child, so it stays a defensive branch rather than a reachable one.
  protected readonly notFound = computed(
    () => this.hasCompany() && !this.claLoading() && !this.fetchError() && !!this.claData() && !this.claGroup() && !this.cannotPreview()
  );

  protected readonly status = computed(() => this.initStatus());

  protected readonly viewOnly = computed(() => this.initViewOnly());

  protected readonly viewOnlyCopy = ORG_CLA_VIEW_ONLY_COPY;

  protected readonly coverageChips = computed(() => this.initCoverageChips());

  protected readonly cclaHeading = computed(() => this.initCclaHeading());

  protected readonly coverageHint = computed(() => this.initCoverageHint());

  protected readonly showDownload = computed(() => this.claGroup()?.signed === true);

  protected readonly canDownload = computed(() => this.initCanDownload());

  protected readonly downloadBlockedReason = computed(() => (this.canDownload() ? undefined : ORG_CLA_DOWNLOAD_COPY.offRosterTooltip));

  protected readonly downloadAriaLabel = computed(() => this.initDownloadAriaLabel());

  /**
   * Whether the Auto ECLA toggle is shown at all.
   */
  protected readonly showAutoEclaToggle = computed(() => this.initShowAutoEclaToggle());

  /** Whether this viewer may move the switch, as opposed to only read it (#3406). */
  protected readonly autoEclaWritable = computed(() => this.initAutoEclaWritable());

  /** Whether the switch carries the sentence naming who can change it (#3406). */
  protected readonly autoEclaLocked = computed(() => this.initAutoEclaLocked());

  protected readonly autoEclaLockedHint = ORG_CLA_AUTO_ECLA_LOCKED_HINT;

  /** Disabled for a viewer who cannot write, and for the length of a running write. */
  protected readonly autoEclaDisabled = computed(() => !this.autoEclaWritable() || this.autoEclaPending());

  /** Carries the locked sentence whenever it shows, so the reason is not sighted-only. */
  protected readonly autoEclaAriaLabel = computed(() => (this.autoEclaLocked() ? `Auto Acknowledge — ${this.autoEclaLockedHint}` : 'Auto Acknowledge'));

  /**
   * The current toggle value the template binds to.
   *
   * Prefers the remembered value for this organization and agreement over the row's own flag, so
   * a confirmed write survives a trip to another project. Falls back to `false` when the row
   * carries no value, matching the producer's own default when the column is unset.
   */
  protected readonly autoEclaValue = computed(() => this.initAutoEclaValue());

  /**
   * A write is still running for the agreement on screen. The toggle stays visible but is refused
   * for its duration, so a rapid double-click, or leaving and coming back, cannot open a second
   * write for the same agreement. Another agreement's write does not disable this one.
   */
  protected readonly autoEclaPending = computed(() => this.initAutoEclaPending());

  private readonly autoEclaProjectSfid = computed(() => this.initAutoEclaProjectSfid());

  private readonly autoEclaFoundationSfid = computed(() => this.initAutoEclaFoundationSfid());

  private readonly autoEclaPermissionPair = computed(() => this.initAutoEclaPermissionPair());

  protected readonly notStartedCopy = ORG_CLA_NOT_STARTED_COPY;

  /**
   * Read from the status rather than from `signed` being false, unlike `showDownload` above.
   * Sanctions occupy the same status slot, and a sanctioned agreement carries its own explanatory
   * body in the design — walking that viewer through how to start signing would talk past the
   * reason they cannot.
   */
  protected readonly notStarted = computed(() => this.claGroup()?.status === 'not-started');

  protected readonly notStartedLead = computed(() => this.initNotStartedLead());

  /**
   * The SFID and CLA Group this page already named, so Start can skip the picker.
   *
   * Foundation before covered project, and the order is the whole point. A CLA Group covering
   * several projects is the ordinary case, not an edge one, and the corporate signature is keyed
   * on the SFID sent with it — so taking the first covered project would open the agreement
   * against one project of the several the CLA Group covers. That is not caught downstream
   * either: the sub-project resolves back to this same CLA Group, so the mismatch guard on the
   * response sees the id it asked for and passes.
   *
   * Absent a foundation, only a CLA Group covering a single project is unambiguous. Several
   * covered projects with no foundation SFID is exactly the case search declines to name a
   * project for, and the picker greys those rows out for the same reason.
   */
  protected readonly signingChoice = computed(() => this.signingChoiceFrom(this.claGroup()));

  protected readonly designeeRestingCopy = ORG_CLA_DESIGNEE_RESTING_COPY;

  /** The Sign pair check's answer, tagged with the pair it was asked for so a stale one cannot apply. */
  private readonly signCheck = signal<{ pair: string; allowed: boolean } | null>(null);

  /** Pairs the viewer said Yes for in this session, so the question is not asked twice. */
  private readonly assignedPairs = signal<readonly string[]>([]);

  protected readonly designeeNotice = signal<string | null>(null);

  /** `orgUid::projectSfid`, the pair ACS scopes the Sign grant and the designee role to; null off an unsigned agreement. */
  private readonly designeePair = computed(() => this.initDesigneePair());

  /** The viewer may already sign this pair, as designee or signatory, so Start skips the question; anything short of allowed asks it. */
  protected readonly alreadyDesignee = computed(() => this.initAlreadyDesignee());

  /**
   * The preview mode restores from history / cookie change, so the selected organization can arrive
   * out of step with the choice the preview was made for. The constructor subscribes to this same
   * signal and redirects on it, but that is asynchronous — the first render can present an enabled Start button
   * against a currently-selected organization that is not the one the choice belongs to. Reading it
   * here (and re-reading it at the action boundary) refuses the click rather than opening the
   * hand-off for the wrong company.
   */
  protected readonly previewOrgMismatch = computed(() => {
    if (!this.showingPreview() || !this.previewSelection) return false;
    const uid = this.accountContext.selectedAccount()?.uid;
    return !!uid && this.previewSelection.orgUid !== uid;
  });

  protected readonly alreadyMailedCurrentAgreement: Signal<boolean> = this.initAlreadyMailedCurrentAgreement();

  protected readonly startDisabled = computed(
    () =>
      !this.hasCompany() ||
      this.signingOpen() ||
      this.alreadyMailedCurrentAgreement() ||
      this.hasPageState() ||
      !this.orgContextLoaded() ||
      !this.signingChoice() ||
      this.previewOrgMismatch() ||
      !!this.catalogueSignBlockReason()
  );

  protected readonly startDisabledReason: Signal<string> = this.initStartDisabledReason();

  protected readonly startLabel = computed(() => (this.alreadyDesignee() ? this.designeeRestingCopy.proceedLabel : this.notStartedCopy.startLabel));

  protected readonly startAriaLabel = computed(() => {
    const reason = this.startDisabledReason();
    return reason ? `${this.startLabel()} — ${reason}` : this.startLabel();
  });

  protected readonly signedOnLabel = computed(() => this.initSignedOnLabel());

  protected readonly signedByName = computed(() => this.initSignedByName());

  /** The EasyCLA list under the current organization — hoisted from the CTAs, which may only read signals (frontend-checklist §4). */
  protected readonly easyclaListLink: Signal<string[]> = computed(() => this.orgLens.orgLensLink('easycla'));
  protected readonly breadcrumbItems = computed<MenuItem[]>(() => this.initBreadcrumbItems());

  protected readonly managersBadge = computed(() => this.initManagersBadge());

  protected readonly approvalBadge = computed(() => this.initApprovalBadge());

  /**
   * Every acknowledgment on the displayed agreement, whatever its state, for the tab badge.
   *
   * Not the list row's `approvedContributorsCount`: that leaves out invalidated acknowledgments,
   * so the badge would disagree with the rows the tab lists. The acknowledgments read counts every
   * row, and a one-row page is enough for its `totalCount`. Browser-only, and only for a signed
   * agreement — an unsigned one holds no acknowledgments.
   */
  private readonly fetchedAcknowledgmentCount = this.initFetchedAcknowledgmentCount();

  protected readonly acknowledgmentsBadge = computed(() => this.initAcknowledgmentsBadge());

  protected readonly tabs = computed(() => this.initTabs());

  protected readonly lockedTab = computed(() => this.initLockedTab());

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.detached = true;
    });

    // Either arm of the context, because neither destroys this component: an organization switch
    // re-drives the list fetch, and Angular reuses the component when `:signatureId` changes. So
    // without this the attestation stays open over a page that has moved on, and confirming it
    // would open a session for the agreement the viewer left rather than the one on screen.
    this.contextChanged$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.uncommittedSigningDialog?.close();
      this.designeeNotice.set(null);
      this.signatureStillUnlisted.set(false);
      if (this.pendingDesigneeWrite) {
        this.pendingDesigneeWrite = null;
        this.signingOpen.set(false);
      }
    });

    // Pasted group address (#2293). Starts only once the signed list and any matching picker
    // state have failed to name the page, and follows the live route param.
    toObservable(this.catalogueLookupKey)
      .pipe(
        distinctUntilChanged(),
        switchMap((key) => {
          if (!key) return of(null);
          const separator = key.indexOf('::');
          const orgUid = key.slice(0, separator);
          const claGroupId = key.slice(separator + 2);
          return this.claService.getClaGroupCatalogue(orgUid, claGroupId).pipe(
            map((option) => ({ key, outcome: 'group' as const, option })),
            catchError((error: HttpErrorResponse) =>
              of({ key, outcome: error.status === 404 || error.status === 400 ? ('not-found' as const) : ('error' as const) })
            )
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (!result) {
          this.catalogue.set({ kind: 'idle' });
          return;
        }
        if (result.outcome === 'group') {
          this.catalogue.set({ kind: 'group', key: result.key, option: result.option });
          return;
        }
        this.catalogue.set({ kind: result.outcome, key: result.key });
      });

    // Only the latest re-read may land: an older one can still name a viewer who has since
    // removed themselves, and it would clear that hide.
    this.rosterChanged$
      .pipe(
        switchMap((uid) =>
          this.claService.getClaGroups(uid).pipe(
            map((list) => ({ uid, list })),
            takeUntil(this.listReloaded$),
            catchError((error: unknown) => {
              console.warn('Failed to refresh organization CLA groups after a manager change:', error);
              return of(null);
            })
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((refreshed) => {
        if (!refreshed || this.selectedOrgUid() !== refreshed.uid) return;
        const stillListed = new Set((refreshed.list?.claGroups ?? []).filter((group) => group.viewerIsClaManager === true).map((group) => group.id));
        this.selfRemovals.keepOnly(refreshed.uid, stillListed);
        this.retriedList$.next(refreshed.list);
      });

    // A claim that landed after the Managers panel closed could not tell the page, so the page
    // picks it up here and re-reads the list once for that organization.
    toObservable(computed(() => (this.selfClaims.pending(this.selectedOrgUid()) ? this.selectedOrgUid() : '')))
      .pipe(
        filter((uid) => !!uid),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((uid) => {
        this.selfClaims.forget(uid);
        this.rosterChanged$.next(uid);
      });

    // Drop a remembered value once the list row carries it. Until then it survives a project
    // change, because that change does not refetch the list.
    toObservable(computed(() => this.initAutoEclaSettledRow()))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((settled) => {
        if (settled) this.autoEclaWrites.forget(settled.orgUid, settled.signatureId, settled.value);
      });

    // The choice was made under the organization the viewer has since left, and Start would open a
    // session against the one they arrived at; nothing here can be re-derived for it either, since
    // the CLA Group named may not be one the new organization can sign. So the page leaves rather
    // than re-render itself under a company the choice was never about.
    //
    // Driven by the mismatch itself rather than by the organization changing, because the two are
    // not the same moment. While a signed row for this group is in hand there is no preview to
    // leave, so a switch away from an organization that held one finds nothing to do — and the
    // mismatch only becomes real later, when the new organization's list arrives without the group
    // and the selection is all that is left to render. The organization has already emitted by
    // then and does not emit again, so a guard reading that stream spends its one chance too early
    // and the stale choice renders under a company it was never made for, over copy that names
    // that company as not having signed.
    //
    // Reading the mismatch also covers the case with no switch to witness at all: the choice
    // survives history restoration and the selected organization is a cookie another tab can
    // change, so back or reload can land here with the wrong company already in force — as the
    // initial value, which a `skip(1)` guard is precisely blind to.
    toObservable(this.previewOrgMismatch)
      .pipe(
        filter((mismatched) => mismatched),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.leavePreviewIfContextLost());

    this.followReturnAddress();

    // Auto ECLA ACS check (#1988). Keyed on (organization, project SFID) exactly like the peer
    // managers panel — the pair the grant is written on, not the signature id, because ACS scopes
    // the grant to `project|organization`. The project is the pinned pair project, else the first
    // covered project, else the foundation. Not asked while the group is unsigned (nothing to toggle). An unresolvable
    // pair (a data problem upstream that a write would open a 403 into) answers `false` without asking, so the
    // toggle settles disabled rather than left pending.
    // `null` resets the allowed signal so a stale answer cannot outlive the row it was fetched for.
    toObservable(this.autoEclaPermissionPair)
      .pipe(
        distinctUntilChanged(),
        tap(() => {
          this.autoEclaAllowed.set(null);
        }),
        switchMap((pair) => {
          if (!pair) return of(false);
          const [orgUid, projectSfid, foundationSfid] = pair.split('::');
          return this.claService.checkPermission(orgUid, 'auto-ecla-update', projectSfid, foundationSfid || undefined);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((allowed) => this.autoEclaAllowed.set(allowed));

    toObservable(this.designeePair)
      .pipe(
        distinctUntilChanged(),
        tap(() => this.signCheck.set(null)),
        switchMap((pair) => {
          if (!pair) return of(null);
          const [orgUid, projectSfid] = pair.split('::');
          return this.claService.checkPermission(orgUid, 'sign', projectSfid).pipe(map((allowed) => ({ pair, allowed })));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((check) => this.signCheck.set(check));

    // No redirect for an address that resolves to nothing (#2364). A pasted or bookmarked group
    // address — or one whose picker selection did not survive the trip — stays put and renders
    // `cannotPreview`, because the group address is the one a named signing overview will claim and
    // sending it to the list would contradict that. The organization-mismatch redirect above is a
    // different case and stays: there the page *has* a selection, made for a company the viewer has
    // since left, and re-rendering it under the new one would be wrong rather than merely empty.
  }

  /** Reloads the address `settleReturn` already stripped, so a copied link cannot reopen the wait. */
  protected reloadPage(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    globalThis.location.reload();
  }

  protected selectTab(tab: OrgClaDetailTab): void {
    this.activeTab.set(tab);
  }

  /**
   * Switch to a tab and move focus to its trigger — the click-driven counterpart to the
   * arrow-key path in onTabKeydown. The Not Authorized "Add the user to the Approval list"
   * control lives on a panel this call destroys, so without moving focus a keyboard or
   * screen-reader user is stranded on a removed node. The trigger buttons are always in the
   * tablist, so focusing one synchronously after selectTab is safe.
   */
  protected focusTab(tab: OrgClaDetailTab): void {
    this.selectTab(tab);
    if (isPlatformBrowser(this.platformId)) {
      document.getElementById(`org-easycla-detail-tab-trigger-${tab}`)?.focus();
    }
  }

  protected onManagerCountChanged(count: number): void {
    const signatureId = this.claGroup()?.id;
    if (!signatureId) return;
    this.loadedManagerCount.set({ signatureId, count });
  }

  /**
   * Re-reads the organization's CLA list after a manager was added or the viewer removed themselves,
   * so the roster flag is recomputed by the server. Fed through `retriedList$` rather than `orgUid$`, which would put
   * the skeleton over the Managers panel that just reported the change.
   */
  protected onRosterChanged(): void {
    const uid = this.selectedOrgUid();
    if (uid) this.rosterChanged$.next(uid);
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = ORG_CLA_DETAIL_TABS.map((tab) => tab.id);
    const current = ids.indexOf(this.activeTab());

    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next === null) return;

    event.preventDefault();
    this.focusTab(ids[next]);
  }

  protected openCoverage(): void {
    const group = this.claGroup();
    if (!group) return;

    this.dialogService.open(OrgEasyclaCoverageDialogComponent, orgClaCoverageDialogConfig(group));
  }

  /**
   * Starts the corporate signing flow from this agreement, skipping the picker.
   *
   * The page already named the CLA Group. Asking again would be a second source of truth for
   * which agreement the viewer is looking at, and a chance to hand off a different one.
   */
  protected startClaProcess(): void {
    const context = this.requireSignableContext();
    if (!context) return;

    this.signingOpen.set(true);
    this.continueAsManager(context.orgUid, context.chosen);
  }

  protected onDownload(): void {
    const group = this.claGroup();
    const orgUid = this.accountContext.selectedAccount()?.uid;
    if (!group || !orgUid || !this.canDownload() || this.downloading()) return;

    this.downloading.set(true);
    this.claService
      .getPdfUrl(orgUid, group.id)
      // `finalize` rather than clearing the flag in each handler: cancellation runs neither, and
      // would otherwise leave the button spinning for the rest of the page's life.
      .pipe(
        finalize(() => this.downloading.set(false)),
        takeUntil(this.contextChanged$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ url }) => {
          downloadFromUrl(url, `${group.claGroupName}-signed.pdf`);
        },
        error: () => {
          this.messageService.add({
            severity: 'error',
            summary: 'Download failed',
            detail: 'Could not download the signed document. Please try again.',
          });
        },
      });
  }

  /**
   * Downloads the watermarked corporate template for this CLA Group (#2317).
   *
   * Keyed on the group id, never `group.id`: the preview builds an agreement with an empty
   * signature id, and the signed-document path is a different artifact.
   */
  protected onReviewCopyDownload(): void {
    const claGroupId = this.claGroup()?.claGroupId || this.claGroupId();
    const orgUid = this.accountContext.selectedAccount()?.uid;
    if (!claGroupId || !orgUid || this.reviewCopyDownloading() || !this.offersReviewCopy()) return;

    this.reviewCopyDownloading.set(true);
    this.claService
      .getCclaPreview(orgUid, claGroupId)
      .pipe(
        finalize(() => this.reviewCopyDownloading.set(false)),
        takeUntil(this.contextChanged$),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (blob) => {
          const url = URL.createObjectURL(blob);
          downloadFromUrl(url, orgClaReviewCopyFilename(this.claGroup()?.claGroupName));
          setTimeout(() => URL.revokeObjectURL(url), 0);
        },
        error: () => {
          this.messageService.add({ severity: 'error', ...ORG_CLA_REVIEW_COPY_FAILURE });
        },
      });
  }

  protected onApprovalCountChanged(count: number): void {
    this.approvalCountOverride.set({ signatureId: this.claGroup()?.id ?? '', count });
  }

  protected onPanelApprovalCountChanged(event: { signatureId: string; count: number }): void {
    this.approvalCountOverride.set(event);
  }

  protected onAcknowledgmentCountChanged(event: { signatureId: string; count: number }): void {
    this.panelAcknowledgmentCount.set(event);
  }

  /**
   * Turns Auto ECLA on or off for the agreement on screen (#1988).
   *
   * Optimistic: the remembered value is set to `next` before the PUT lands, so the toggle answers
   * the click without a round trip. On success the remembered value stays (the state was written),
   * the saving flag is cleared, and a success toast names the value written. On failure the remembered value
   * is restored to the value shown before the click, which the producer did not change, and the
   * producer's own sentence is shown as an error toast. A 403 body carries the sanctions or ACL refusal upstream wrote. The BFF puts
   * that sentence on `error`, not `message`, so the toast reads both through
   * `serverAuthoredMessage`. The toast summary names the value that failed to save.
   * The request is not cancelled when the manager
   * leaves the page: unsubscribing would abort a write the producer may already be recording.
   * The running write is tracked per organization and agreement above this page, so it survives
   * leaving and coming back. A late answer updates that agreement's remembered value. The toast is
   * shown only while this page is still that agreement. A remembered value is dropped once the list
   * row carries it or the page loads the organization's CLA list again, never while its write is running.
   *
   * Refused while a write is already running for this agreement, which leaves the toggle unchanged.
   */
  protected onAutoEclaToggle(next: boolean): void {
    if (this.autoEclaPending()) return;

    // The switch is rendered for a viewer who cannot move it (#3406), so this path can now be
    // reached by something other than a click on an enabled control. Refusing here keeps the
    // optimistic value from being written for a viewer whose request the server will refuse; it
    // is not what stops the write, which the application server and EasyCLA each do themselves.
    if (!this.autoEclaWritable()) return;

    const group = this.claGroup();
    const orgUid = this.selectedOrgUid();
    if (!group?.signed || !orgUid) return;

    const signatureId = group.id;
    const target = { orgUid, signatureId };
    const previous = this.autoEclaValue();
    if (previous === next) return;

    this.rememberAutoEcla(target, next);

    this.autoEclaWrites.track(orgUid, signatureId, this.claService.setAutoCreateEcla(orgUid, signatureId, next)).subscribe({
      next: (response) => {
        // Reconcile with what the producer actually wrote — the BFF echoes it, so the two agree
        // on the ordinary path and disagreement here means the server refused the ask silently
        // (which it does not, but if it did, the toggle should tell the truth). A 200 without the
        // echo still means the ask was written, so it must not read as "off".
        const written = typeof response?.autoCreateEcla === 'boolean' ? response.autoCreateEcla : next;
        this.rememberAutoEcla(target, written);
        if (!this.autoEclaStillHere(target)) return;
        this.messageService.add({
          severity: 'success',
          summary: written ? 'Auto Acknowledge turned on.' : 'Auto Acknowledge turned off.',
        });
      },
      error: (error: HttpErrorResponse) => {
        this.rememberAutoEcla(target, previous);
        if (!this.autoEclaStillHere(target)) return;
        this.messageService.add({
          severity: 'error',
          summary: next ? "Couldn't turn Auto Acknowledge on" : "Couldn't turn Auto Acknowledge off",
          detail: serverAuthoredMessage(error, 'Please try again in a moment.'),
        });
      },
    });
  }

  private rememberAutoEcla(target: { orgUid: string; signatureId: string }, value: boolean): void {
    this.autoEclaWrites.remember(target.orgUid, target.signatureId, value);
  }

  /** True while the page is still the organization and agreement this write was started for. */
  private autoEclaStillHere(target: { orgUid: string; signatureId: string }): boolean {
    return !this.detached && this.selectedOrgUid() === target.orgUid && this.claGroup()?.id === target.signatureId;
  }

  /**
   * The organization and agreement to sign, or null when this click must be refused.
   *
   * Refuses on exactly `startDisabled`, read again at the click, so an enabled Start is never one
   * that drops the click. That includes the wrong-org refusal: the mismatch redirect is
   * asynchronous, so a click can arrive while the selected organization is not the one the preview
   * was made for, and `previewOrgMismatch` already says so. A picker choice the page is no longer
   * showing is not consulted, because it no longer names the agreement on screen.
   */
  private requireSignableContext(): { orgUid: string; chosen: OrgClaGroupPickerResult } | null {
    const orgUid = this.accountContext.selectedAccount()?.uid;
    const chosen = this.signingChoice();
    if (!orgUid || !chosen || this.startDisabled()) return null;

    return { orgUid, chosen };
  }

  /** The Start lock stays held until whichever step ends the flow. */
  private continueAsManager(orgUid: string, chosen: OrgClaGroupPickerResult): void {
    if (this.alreadyDesignee()) {
      this.confirmThenHandOff(orgUid, chosen);
      return;
    }

    const questionRef = this.dialogService.open(
      OrgEasyclaManagerQuestionDialogComponent,
      orgClaManagerQuestionDialogConfig({ onYes: () => this.assignDesignee(orgUid, chosen, questionRef) })
    ) as DynamicDialogRef;
    nameDynamicDialog(this.dialogService, questionRef, OrgEasyclaManagerQuestionDialogComponent.headingId);
    this.uncommittedSigningDialog = questionRef;

    this.whenSigningDialogEnds(questionRef, () => {
      // Torn down first for the reason `confirmThenHandOff` gives, and re-checked after, because
      // the result names no organization or agreement.
      this.afterDialogTornDown(questionRef, () => {
        if (!this.signingContextHeld(orgUid, chosen)) return;
        this.openIdentifyManager(orgUid, chosen);
      });
    });
  }

  /** Whether the page is still on this organization and signing pair; releases Start when it is not. */
  private signingContextHeld(orgUid: string, chosen: OrgClaGroupPickerResult): boolean {
    const currentChoice = this.signingChoice();
    if (
      this.accountContext.selectedAccount()?.uid === orgUid &&
      currentChoice?.claGroupId === chosen.claGroupId &&
      currentChoice.projectSfid === chosen.projectSfid
    ) {
      return true;
    }
    this.signingOpen.set(false);
    this.leavePreviewIfContextLost();
    return false;
  }

  private assignDesignee(orgUid: string, chosen: OrgClaGroupPickerResult, questionRef: DynamicDialogRef): void {
    // A dismissed question stays clickable through its leave animation, still `asking`.
    if (this.uncommittedSigningDialog !== questionRef) return;
    if (!this.signingContextHeld(orgUid, chosen)) {
      questionRef.close();
      return;
    }

    const write = this.holdDesigneeWrite();
    this.claService.assignDesignee(orgUid, chosen.projectSfid).subscribe({
      next: () => {
        this.assignedPairs.update((pairs) => [...pairs, `${orgUid}::${chosen.projectSfid}`]);
        this.releaseDesigneeWrite(write);
        questionRef.close();
      },
      error: (error: unknown) => {
        questionRef.close();
        if (!this.releaseDesigneeWrite(write) || this.detached || !this.signingContextHeld(orgUid, chosen)) return;
        this.messageService.add({ severity: 'error', summary: 'Could not make you CLA Manager', detail: designeeRefusalCopy(error) });
      },
    });
  }

  private openIdentifyManager(orgUid: string, chosen: OrgClaGroupPickerResult): void {
    const identifyRef = this.dialogService.open(OrgEasyclaIdentifyManagerDialogComponent, orgClaIdentifyManagerDialogConfig()) as DynamicDialogRef;
    this.uncommittedSigningDialog = identifyRef;

    this.whenSigningDialogEnds(identifyRef, (result: OrgClaIdentifyManagerResult) => {
      if (!this.signingContextHeld(orgUid, chosen)) return;
      this.nominateDesignee(orgUid, chosen, result);
    });
  }

  /** No: name someone else. Either success is a notice on the overview; the viewer is granted nothing, so the flow ends here. */
  private nominateDesignee(orgUid: string, chosen: OrgClaGroupPickerResult, person: OrgClaIdentifyManagerResult): void {
    const write = this.holdDesigneeWrite();
    this.claService.nominateDesignee(orgUid, { projectSfid: chosen.projectSfid, fullName: person.fullName, email: person.email }).subscribe({
      next: (response) => {
        if (!this.releaseDesigneeWrite(write) || this.detached || !this.signingContextHeld(orgUid, chosen)) return;
        this.signingOpen.set(false);
        this.designeeNotice.set(
          response.outcome === 'lf-login-required'
            ? ORG_CLA_IDENTIFY_MANAGER_COPY.lfLoginRequired(response.email)
            : ORG_CLA_IDENTIFY_MANAGER_COPY.assigned(response.email)
        );
      },
      error: (error: unknown) => {
        if (!this.releaseDesigneeWrite(write) || this.detached || !this.signingContextHeld(orgUid, chosen)) return;
        this.signingOpen.set(false);
        this.messageService.add({ severity: 'error', summary: 'Request not sent', detail: designeeRefusalCopy(error) });
      },
    });
  }

  private holdDesigneeWrite(): object {
    const write = {};
    this.pendingDesigneeWrite = write;
    return write;
  }

  /** Whether this write still owns the Start lock, i.e. no context change released it meanwhile. */
  private releaseDesigneeWrite(write: object): boolean {
    if (this.pendingDesigneeWrite !== write) return false;
    this.pendingDesigneeWrite = null;
    return true;
  }

  private confirmThenHandOff(orgUid: string, chosen: OrgClaGroupPickerResult): void {
    const attestationRef = this.dialogService.open(OrgEasyclaAttestationComponent, {
      header: CCLA_SIGN_COPY.attestation.header,
      width: '42rem',
      style: { maxWidth: '90vw' },
      modal: true,
      closable: true,
      dismissableMask: true,
      data: { orgUid, projectSfid: chosen.projectSfid },
    }) as DynamicDialogRef;

    this.uncommittedSigningDialog = attestationRef;

    this.whenSigningDialogEnds(attestationRef, (result: OrgClaAttestationClose) => {
      // Wait for `onDestroy`, not `onClose`, because opening a second dialog while the first is
      // still tearing down leaves PrimeNG's overlay stack half-mounted — the new dialog opens
      // behind the modal mask of the old one, focus never lands on it, and Escape closes the
      // wrong one. `onDestroy` fires after the leave animation and after the ref is disposed.
      //
      // The wait is what lets the organization or the CLA Group change underneath the callback.
      // The attestation names neither — its payload is just the ticked boxes, or the send-by-email
      // choice — so opening the next step with the captured values would act for a *different*
      // company's CCLA, or a different agreement for the same company, than the one the viewer
      // confirmed. Re-check both against the live signals immediately before opening, and release
      // the Start lock on a mismatch so a subsequent click can start over cleanly.
      this.afterDialogTornDown(attestationRef, () => {
        if (isOrgClaSendByEmailChoice(result)) {
          this.openSendByEmailIfContextHeld(orgUid, chosen);
          return;
        }
        this.openHandOffIfContextHeld(orgUid, chosen, result);
      });
    });
  }

  private openHandOffIfContextHeld(orgUid: string, chosen: OrgClaGroupPickerResult, attestations: OrgClaSignAttestations): void {
    const currentUid = this.accountContext.selectedAccount()?.uid;
    const currentChoice = this.signingChoice();
    if (currentUid !== orgUid || currentChoice?.claGroupId !== chosen.claGroupId) {
      this.signingOpen.set(false);
      this.leavePreviewIfContextLost();
      return;
    }
    this.openHandOff(orgUid, chosen, attestations);
  }

  private afterDialogTornDown(dialogRef: DynamicDialogRef, next: () => void): void {
    dialogRef.onDestroy.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => next());
  }

  private openHandOff(orgUid: string, chosen: OrgClaGroupPickerResult, attestations: OrgClaSignAttestations): void {
    const handoffRef = this.dialogService.open(OrgEasyclaSignHandoffComponent, {
      // No PrimeNG header — the dialog body renders its own heading.
      showHeader: false,
      width: '40rem',
      style: { maxWidth: '90vw' },
      // Uniform padding all around — PrimeNG's default content padding zeroes the top
      // (normally supplied by the header we removed), so set it explicitly here.
      contentStyle: { padding: '1.5rem' },
      modal: true,
      closable: false,
      closeOnEscape: false,
      dismissableMask: false,
      data: {
        orgUid,
        projectSfid: chosen.projectSfid,
        claGroupId: chosen.claGroupId,
        attestations,
        claGroupName: this.claGroup()?.claGroupName,
      } satisfies OrgClaSignHandoffDialogData,
    }) as DynamicDialogRef;

    nameDynamicDialog(this.dialogService, handoffRef, OrgEasyclaSignHandoffComponent.headingId);
    this.whenSigningDialogEnds(handoffRef);
  }

  private openSendByEmailIfContextHeld(orgUid: string, chosen: OrgClaGroupPickerResult): void {
    const currentUid = this.accountContext.selectedAccount()?.uid;
    const currentChoice = this.signingChoice();
    if (currentUid !== orgUid || currentChoice?.claGroupId !== chosen.claGroupId) {
      this.signingOpen.set(false);
      this.leavePreviewIfContextLost();
      return;
    }
    this.openSendByEmail(orgUid, chosen);
  }

  private openSendByEmail(orgUid: string, chosen: OrgClaGroupPickerResult): void {
    const sendRef = this.dialogService.open(OrgEasyclaSendByEmailComponent, {
      showHeader: false,
      width: '40rem',
      style: { maxWidth: '90vw' },
      contentStyle: { padding: '1.5rem' },
      modal: true,
      closable: false,
      closeOnEscape: false,
      dismissableMask: false,
      data: {
        orgUid,
        projectSfid: chosen.projectSfid,
        claGroupId: chosen.claGroupId,
        companyName: this.companyName(),
        onRequestStarted: () => {
          this.uncommittedSigningDialog = null;
        },
        onMailed: () => {
          this.mailedAgreements.update((mailed) => [...mailed, { orgUid, claGroupId: chosen.claGroupId }]);
        },
      },
    }) as DynamicDialogRef;

    nameDynamicDialog(this.dialogService, sendRef, OrgEasyclaSendByEmailComponent.headingId);
    this.uncommittedSigningDialog = sendRef;
    this.whenSigningDialogEnds(sendRef);
  }

  /**
   * Releases Start when a dialog ends, unless `onAdvance` is taking the lock to the next step.
   *
   * PrimeNG's header close and Escape go through `p-dialog` `onHide` → `DynamicDialogRef.destroy()`.
   * That never emits `onClose`. A listener that only watches `onClose` therefore leaves
   * `signingOpen` true after those dismissals, and the control stays disabled until reload.
   */
  private whenSigningDialogEnds<T>(dialogRef: DynamicDialogRef, onAdvance?: (value: T) => void): void {
    let handedOff = false;
    let settled = false;

    dialogRef.onClose.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value: T | null | undefined) => {
      if (this.uncommittedSigningDialog === dialogRef) this.uncommittedSigningDialog = null;
      // PrimeNG `close()` can emit more than once before it completes (1s). A Cancel `null`
      // followed by a leftover ACS `close({ attestations })` must not start the hand-off.
      if (settled) return;
      settled = true;
      if (value && onAdvance) {
        handedOff = true;
        onAdvance(value);
        return;
      }
      this.signingOpen.set(false);
      this.leavePreviewIfContextLost();
    });

    dialogRef.onDestroy.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!handedOff) {
        this.signingOpen.set(false);
        this.leavePreviewIfContextLost();
      }
    });
  }

  /**
   * Leaves a picker preview that no longer matches the selected organization.
   *
   * Skipped while a signing dialog is open: this component provides `DialogService`, so navigating
   * away tears the overlay down and `takeUntilDestroyed` unsubscribes the POST. After Send (or
   * once the self-sign hand-off is up) a signature is already being created; hiding Email Sent
   * and enabling a second send is worse than showing the overlay over a page that will leave
   * when the dialog closes. This subscription is `take(1)`, so a skip here is the one chance —
   * the dialog-end path is what actually leaves. When Continue / I am not authorized then
   * refuses to open the next step because the organization has moved, that refusal must call
   * this too: `whenSigningDialogEnds` treats an `onAdvance` as handed-off and will not retry.
   */
  private leavePreviewIfContextLost(): void {
    if (this.signingOpen() || !this.previewOrgMismatch()) return;
    this.leaveForList();
  }

  private signingChoiceFrom(group: OrgClaGroup | undefined): OrgClaGroupPickerResult | null {
    const claGroupId = group?.claGroupId;
    if (!group || !claGroupId) return null;

    if (group.foundationSfid) {
      return { claGroupId, projectSfid: group.foundationSfid, projectName: group.foundationName ?? group.claGroupName };
    }

    const [only] = group.projects;
    if (group.projects.length !== 1 || !only?.projectSfid) return null;

    return { claGroupId, projectSfid: only.projectSfid, projectName: only.projectName };
  }

  /**
   * Whether a signature request has already been emailed for the agreement on screen.
   *
   * Keyed to the *displayed* agreement, not the route parameter. This component is reused across
   * `:claGroupId`, and a preview outlives the address that opened it — so the route can move on
   * while the preview still shows the group that was emailed, which must stay locked.
   */
  private initAlreadyMailedCurrentAgreement(): Signal<boolean> {
    return computed(() => {
      const uid = this.accountContext.selectedAccount()?.uid;
      const displayedId = this.signingChoice()?.claGroupId ?? this.claGroup()?.claGroupId;
      if (!uid || !displayedId) return false;
      return this.mailedAgreements().some((mailed) => mailed.orgUid === uid && isSameClaGroup(mailed.claGroupId, displayedId));
    });
  }

  /**
   * Why Start is refused, or '' when it is not.
   *
   * Ordered most-general first, so the reason names the outermost cause: an account without Org
   * Lens at all is told that, not that it has yet to select an organization.
   */
  private initStartDisabledReason(): Signal<string> {
    return computed(() => {
      const state = this.pageState();
      if (state) return ORG_LENS_EMPTY_STATE_COPY[state].headline;
      if (!this.orgContextLoaded()) return 'checking your company access';
      if (!this.hasCompany()) return 'select a company first';
      if (this.signingOpen()) return 'a signing request is already open';
      if (this.alreadyMailedCurrentAgreement()) return 'a signature request has already been emailed';
      if (this.previewOrgMismatch()) return 'this preview was made for a different company';
      if (!this.signingChoice()) return CCLA_SIGN_COPY.picker.multiProjectDisabledReason;
      return '';
    });
  }

  private initClaGroup(): OrgClaGroup | undefined {
    // A real row outranks a picker selection for the same group. The selection survives history
    // restoration, so a signatory returning to this address after signing still carries it — and
    // telling them the agreement they now hold has not been signed would be false. It also holds
    // for an unsigned row, which carries the organization's own coverage and counts where the
    // selection carries only two names.
    const listed = this.listedGroupForAddress();
    if (listed) {
      return this.selfRemovals.removed(this.selectedOrgUid(), listed.id) ? { ...listed, viewerIsClaManager: false } : listed;
    }

    // The preview's agreement does not exist yet, so there is no row to find — its shape is built
    // from the picker's choice. Gated on `showingPreview` rather than the selection alone.
    if (this.showingPreview() && this.previewSelection) return orgClaPreviewGroup(this.previewSelection);

    const option = this.catalogueOption();
    return option ? orgClaCatalogueGroup(option) : undefined;
  }

  private initViewOnly(): boolean {
    const group = this.claGroup();
    return !!group && orgClaIsViewOnly(group);
  }

  private initStatus(): OrgClaStatusDisplay | null {
    const group = this.claGroup();
    return group ? ORG_CLA_STATUS_DISPLAY[group.status] : null;
  }

  private initCoverageChips(): OrgClaCoverageChip[] {
    const group = this.claGroup();
    return group ? orgClaCoverageChips(group) : [];
  }

  private initCclaHeading(): string {
    const group = this.claGroup();
    return group ? `${group.claGroupName} — ${ORG_CLA_HEADING_STATUS[group.status]}` : '';
  }

  private initCoverageHint(): string {
    const group = this.claGroup();
    // The other statuses carry their own explanatory body in the design, and those bodies are not
    // part of this feature — so this line is withheld rather than shown under copy that is absent.
    if (!group || group.status !== 'signed') return '';

    const summary = orgClaCoverageSummary(group);
    const company = this.companyName();
    return summary && company ? `Covers ${summary} for ${company}'s employees.` : '';
  }

  /**
   * Withheld until both names are known rather than filled with a placeholder. The sentence names
   * the organization being bound and the agreement it would be bound to, so a gap in either is the
   * part that carries the meaning, and "— has not yet signed a CLA for —" states nothing.
   */
  private initNotStartedLead(): string {
    const group = this.claGroup();
    const company = this.companyName();
    return group && company ? this.notStartedCopy.lead(company, group.claGroupName) : '';
  }

  private initSignedOnLabel(): string {
    const signedOn = this.claGroup()?.signedOn;
    if (!signedOn) return '';
    const label = formatClaSignedOnInstant(signedOn);
    return label === '—' ? '' : label;
  }

  private initSignedByName(): string {
    return this.claGroup()?.signedBy?.trim() ?? '';
  }

  private initBreadcrumbItems(): MenuItem[] {
    const name = this.claGroup()?.claGroupName;
    const root: MenuItem = { label: 'EasyCLA', routerLink: this.easyclaListLink() };
    return name ? [root, { label: name }] : [root];
  }

  private initApprovalBadge(): string {
    const override = this.approvalCountOverride();
    if (override && override.signatureId === this.claGroup()?.id) return String(override.count);

    const count = this.claGroup()?.approvalCriteriaCount;
    return count === undefined ? '—' : String(count);
  }

  private initManagersBadge(): string {
    const loaded = this.loadedManagerCount();
    const current = loaded != null && loaded.signatureId === this.claGroup()?.id ? loaded.count : undefined;
    return String(current ?? this.claGroup()?.claManagersCount ?? 0);
  }

  private initTabs(): OrgClaDetailTabView[] {
    return ORG_CLA_DETAIL_TABS.map((tab) => ({ ...tab, badge: this.tabBadge(tab.id) }));
  }

  /**
   * Whether the control does anything, as opposed to {@link showDownload}, which is whether it is
   * on the page at all. Off the roster it renders disabled and explains itself, because a reader
   * who cannot download is better served learning the document exists and who to ask than by a
   * section that silently loses a button.
   *
   * Read from `signed` rather than the status, because this component serves two sources and only
   * the flag answers both: the preview builds an agreement nobody has signed, and `status` there
   * is `not-started` while on a sanctioned list row it says nothing about whether a document
   * exists.
   *
   * The roster conjunct is the authorization half. EasyCLA authorizes the signed document on an
   * ACS `project` or `project|organization` grant, and the company-level grant that let the
   * viewer open this page is not one of them, so an organization admin is routinely refused. The
   * roster stands in for that grant rather than duplicating it, because holding the CLA manager
   * role is what issues it, so there is no second ACS conjunct here as there is on the Auto ECLA
   * toggle. The two disagree only while ACS propagates, which is what `onDownload`'s fail-closed
   * toast covers. Restricting the control is the decided shape rather than widening the
   * producer's ACL.
   */
  private initCanDownload(): boolean {
    const group = this.claGroup();
    return group?.signed === true && group.viewerIsClaManager === true;
  }

  /**
   * The reason a disabled control is disabled belongs in the accessible name, not only in the
   * tooltip: a disabled button is not focusable, so a keyboard or screen-reader user never reaches
   * the hover the sighted reader gets. Same reasoning as the refused sign control above.
   */
  private initDownloadAriaLabel(): string {
    if (this.downloading()) return 'Preparing the signed CCLA PDF for download';
    if (!this.canDownload()) return `Download signed CCLA PDF. ${ORG_CLA_DOWNLOAD_COPY.offRosterTooltip}`;
    return 'Download signed CCLA PDF';
  }

  /**
   * Two conjuncts, both about whether there is a value to read: the row is signed (the producer
   * stores the flag on the corporate signature, so an unsigned row has nothing to show or
   * update), and this page is not showing the pre-sign preview (the row it would flip does not
   * exist yet).
   *
   * Neither authorization check is here (#3406). Whether Auto ECLA is on is a fact about the
   * agreement, and a viewer who may read the agreement may read it — so the two write checks
   * decide whether the switch can be moved, not whether it is rendered. That narrows the
   * hide-on-deny rule to the controls whose state says nothing on its own (the approval-list
   * mutations and Invalidate), which keep it.
   */
  private initShowAutoEclaToggle(): boolean {
    const group = this.claGroup();
    return group?.signed === true && !this.showingPreview();
  }

  /**
   * Whether this viewer may move the switch.
   *
   * Both of the write path's own checks, and both must pass: the viewer is on the agreement's
   * CLA Manager list (EasyCLA refuses the write otherwise, whatever ACS says) and ACS granted
   * `ecla_auto_create:update` for the pair. Neither is a guard — the application server refuses
   * the write independently, and EasyCLA refuses it again. This only decides what the control
   * offers to do.
   *
   * Fails closed, including while the ACS answer is still `null`.
   */
  private initAutoEclaWritable(): boolean {
    return this.claGroup()?.viewerIsClaManager === true && this.autoEclaAllowed() === true;
  }

  /**
   * Whether to explain why the switch cannot be moved: only when the roster is the reason.
   *
   * Deliberately not `!autoEclaWritable()`. The sentence names CLA Manager as the role that can
   * change the setting, which is false for a viewer on the roster. A roster CLA manager whose ACS
   * answer is `false` (a missing grant, or a failed check, which `checkPermission` cannot tell
   * apart) gets a disabled switch with no sentence rather than one that contradicts them. The
   * ACS answer plays no part, so a viewer off the roster is told at once, not a round trip later.
   */
  private initAutoEclaLocked(): boolean {
    return this.showAutoEclaToggle() && this.claGroup()?.viewerIsClaManager !== true;
  }

  private initAutoEclaValue(): boolean {
    const orgUid = this.selectedOrgUid();
    const signatureId = this.claGroup()?.id;
    if (orgUid && signatureId) {
      const remembered = this.autoEclaWrites.remembered(orgUid, signatureId);
      if (remembered !== undefined) return remembered;
    }
    return this.claGroup()?.autoCreateEcla === true;
  }

  /**
   * The agreement on screen when its list row already carries the remembered value, else null.
   * Null while its write is running: a stale row can match the value being written by chance, and
   * dropping it then would let a page opened mid-write show a list fetched before the write.
   */
  private initAutoEclaSettledRow(): { orgUid: string; signatureId: string; value: boolean } | null {
    const group = this.claGroup();
    const orgUid = this.selectedOrgUid();
    if (!group?.id || !orgUid || this.autoEclaWrites.running(orgUid, group.id)) return null;
    const remembered = this.autoEclaWrites.remembered(orgUid, group.id);
    if (remembered === undefined || (group.autoCreateEcla === true) !== remembered) return null;
    return { orgUid, signatureId: group.id, value: remembered };
  }

  private initAutoEclaPending(): boolean {
    const orgUid = this.selectedOrgUid();
    const signatureId = this.claGroup()?.id;
    return !!orgUid && !!signatureId && this.autoEclaWrites.running(orgUid, signatureId);
  }

  private initAutoEclaProjectSfid(): string {
    const group = this.claGroup();
    return group ? (orgClaPairProjectSfid(group) ?? '') : '';
  }

  private initAutoEclaFoundationSfid(): string {
    const group = this.claGroup();
    return group ? (orgClaPairFoundationSfid(group) ?? '') : '';
  }

  private initAutoEclaPermissionPair(): string {
    const group = this.claGroup();
    if (!group?.signed || this.showingPreview()) return '';
    const orgUid = this.selectedOrgUid();
    const projectSfid = this.autoEclaProjectSfid();
    const foundationSfid = this.autoEclaFoundationSfid();
    return orgUid && projectSfid ? `${orgUid}::${projectSfid}::${foundationSfid}` : '';
  }

  private initDesigneePair(): string | null {
    const orgUid = this.selectedOrgUid();
    const projectSfid = this.signingChoice()?.projectSfid;
    return this.notStarted() && orgUid && projectSfid ? `${orgUid}::${projectSfid}` : null;
  }

  private initAlreadyDesignee(): boolean {
    const pair = this.designeePair();
    if (!pair) return false;
    const check = this.signCheck();
    return this.assignedPairs().includes(pair) || (check?.pair === pair && check.allowed);
  }

  /**
   * Why the open tab holds nothing, when signing is what would fill it. Null on every other tab
   * and on a signed agreement, where the panel is simply unbuilt.
   *
   * Read from `signed` rather than the status, as `canDownload` is and for the same reason:
   * sanctions occupy the single status slot, so a `sanctioned` agreement may be signed — and its
   * CLA Managers are real people who would be told they do not exist yet.
   */
  private initLockedTab(): { title: string; subtitle: string } | null {
    const group = this.claGroup();
    if (!group || group.signed) return null;
    return ORG_CLA_LOCKED_TAB_COPY[this.activeTab()] ?? null;
  }

  private initFetchedAcknowledgmentCount(): Signal<{ signatureId: string; count: number } | null> {
    const target = computed(() => this.initAcknowledgmentCountTarget());
    return toSignal(
      toObservable(target).pipe(
        distinctUntilChanged((a, b) => a?.orgUid === b?.orgUid && a?.signatureId === b?.signatureId),
        // Drop a panel override left over from the previous agreement so it cannot shadow this read.
        tap(() => this.panelAcknowledgmentCount.set(null)),
        switchMap((next) => {
          if (!next || !isPlatformBrowser(this.platformId)) return of(null);
          return this.claService.getContributorAcknowledgments(next.orgUid, next.signatureId, { pageSize: 1 }).pipe(
            map((list) => ({ signatureId: next.signatureId, count: list.totalCount })),
            // A failed count leaves the badge empty; the tab itself reports the failure when opened.
            catchError((error: unknown) => {
              console.warn('Failed to load the contributor acknowledgment count:', (error as HttpErrorResponse)?.status, (error as HttpErrorResponse)?.message);
              return of(null);
            })
          );
        })
      ),
      { initialValue: null }
    );
  }

  private initAcknowledgmentCountTarget(): { orgUid: string; signatureId: string } | null {
    const group = this.claGroup();
    const orgUid = this.accountContext.selectedAccount()?.uid ?? '';
    return group?.signed && orgUid ? { orgUid, signatureId: group.id } : null;
  }

  private initAcknowledgmentsBadge(): string {
    const group = this.claGroup();
    if (!group?.signed) return '';
    const panel = this.panelAcknowledgmentCount();
    if (panel?.signatureId === group.id) return String(panel.count);
    const fetched = this.fetchedAcknowledgmentCount();
    return fetched?.signatureId === group.id ? String(fetched.count) : '';
  }

  private tabBadge(tab: OrgClaDetailTab): string {
    if (tab === 'managers') return this.managersBadge();
    if (tab === 'approval') return this.approvalBadge();
    if (tab === 'acknowledgments') return this.acknowledgmentsBadge();
    return '';
  }

  /**
   * The picker's choice, validated, or null when this is not the preview route.
   *
   * Validated rather than trusted: the value comes back out of a history entry, so it can be a
   * shape written by an earlier deployment or one truncated on the way. Left unchecked, a partial
   * selection would head the page with an undefined name — and it would still offer Start, because
   * a missing project SFID only disables signing once something reads it.
   *
   * Read from the history entry as well as from the navigation that is carrying it. Only the
   * in-flight navigation exposes `extras.state`, and there is no in-flight navigation on a reload
   * or a restore — the entry itself survives both, so reading only the former would abandon a
   * choice the browser still holds and send the signatory back to the list for pressing refresh.
   *
   * Gated on the selection naming *this* address's CLA Group, so a leftover history entry cannot
   * drive the page (#2364).
   *
   * That gate used to be the route shape: the preview lived at its own segment and carried no
   * `signatureId`, so the presence of that parameter was a reliable this-is-an-agreement signal.
   * Both modes now share `/org/{organization}/easycla/:claGroupId`, so the signal is gone — and it was load-bearing,
   * because the previous route's `history.state` is still what `location.getState()` returns until
   * Angular has written the new entry, so the fallback below would otherwise latch a stale
   * selection under an unrelated group.
   *
   * Comparing the group is at least as strong: a selection for a different group is refused
   * outright, and a selection for *this* group is by definition about the agreement the address
   * names. A signed row for it still wins — see `showingPreview`.
   */
  private readPreviewSelection(): OrgClaSignSelection | null {
    if (!isPlatformBrowser(this.platformId)) return null;

    const state = this.router.getCurrentNavigation()?.extras?.state ?? (this.location.getState() as Record<string, unknown> | null);
    const selection = state?.[ORG_CLA_SIGN_SELECTION_STATE] as OrgClaSignSelection | undefined;
    if (!selection?.claGroupId || !selection.claGroupName || !selection.projectSfid || !selection.projectName || !selection.orgUid) return null;

    // The address decides which group the page is about; the state only names it. A mismatch is a
    // stale entry, whether or not `extras.state` was carried by the in-flight navigation.
    //
    // Canonical, so this gate and the signed-row lookup agree on what "this address is about this
    // group" means. They are two answers to one question, and a raw comparison here would refuse a
    // selection for an address the lookup next door happily resolves.
    const addressed = (this.route.snapshot.paramMap.get('claGroupId') ?? '').trim();
    if (!addressed || !isSameClaGroup(selection.claGroupId, addressed)) return null;

    return selection;
  }

  /**
   * Leaves the preview for the list, replacing the address rather than pushing over it.
   *
   * Replacing is what actually closes the page: the choice lives in the history entry, so an entry
   * left behind is one Back re-renders — under whichever organization is selected by then, which on
   * the organization-switch path is precisely the wrong one.
   */
  private leaveForList(): void {
    void this.router.navigate(this.easyclaListLink(), { replaceUrl: true });
  }

  private initClaData(): Signal<OrgClaGroupList | null | undefined> {
    // Requested on every browser visit since #2364, including one carrying a picker selection.
    // The list is what decides between the preview and an agreement that already exists, so
    // skipping it in preview mode would leave that question unanswerable — and would let a stale
    // selection render "not yet signed" over a signed agreement.
    if (!isPlatformBrowser(this.platformId)) {
      return signal<OrgClaGroupList | null | undefined>(undefined);
    }

    // Keyed on the organization alone. The response is the org's whole CLA list and `claGroup`
    // picks this page's row out of it, so neither half of the address may join this stream:
    // Angular reuses the component when only the route parameters change, and driving the fetch
    // from them would raise the skeleton over the full page and re-request a list already in
    // memory to arrive at the same rows.
    const fetched$ = this.orgUid$.pipe(
      tap(() => {
        this.claLoadingState.set(true);
        this.fetchError.set(false);
        this.easyclaRoleMissing.set(false);
        this.autoEclaWrites.forgetSettled();
        this.selfRemovals.forgetAll();
        this.selfClaims.forgetAll();
        this.listReloaded$.next();
      }),
      switchMap((uid) =>
        this.claService.getClaGroups(uid).pipe(
          tap(() => this.claLoadingState.set(false)),
          catchError((error: HttpErrorResponse) => {
            console.error('Failed to load organization CLA groups:', error.status, error.message);
            this.fetchError.set(true);
            this.easyclaRoleMissing.set(error.status === 403 && error.error?.code === ORG_CLA_EASYCLA_ROLE_MISSING_ERROR_CODE);
            this.claLoadingState.set(false);
            return of(null);
          })
        )
      )
    );

    // The flagged wait's own answers land here too, so the row it finds is the row this page
    // renders — one source of truth for the list rather than a second lookup after the wait ends.
    return toSignal(merge(fetched$, this.retriedList$).pipe(takeUntilDestroyed()));
  }

  /**
   * Whether this address carries the flag EasyCLA was told to return with after a corporate
   * signing.
   *
   * Browser-only: the flag exists to drive a wait and a history rewrite, neither of which the
   * server render does. Pinned to the exact value rather than treated as present-or-absent, so a
   * hand-edited `?signed=maybe` does not open a wait.
   */
  private readReturnFlag(): boolean {
    if (!isPlatformBrowser(this.platformId)) return false;
    return this.route.snapshot.queryParamMap.get(ORG_EASYCLA_RETURN_SIGNED_PARAM) === ORG_EASYCLA_RETURN_SIGNED_VALUE;
  }

  /**
   * The organization this return was opened for, but only while a return is actually open.
   *
   * Gated on the flag so an ordinary pasted `?org=` — which adopts and is then stripped — cannot
   * make the page withhold a render it should be showing.
   *
   * Where it comes from depends on the mount. On the leftover `/org/easycla/…` mount the address
   * carries it only as `?org=`. Under `/org/:orgSegment/easycla/…` the path names it, and
   * `orgPathParamGuard` has already adopted it into the selection before this page was activated
   * — so the selection *is* the addressed organization, and a `?org=` there is ignored (stale or
   * crafted; it never outranks the path). Either way the wait is keyed to one organization for
   * its whole life, and `claDataIsForReturnOrg` keeps ignoring other organizations' lists on
   * both mounts alike.
   */
  private readReturnOrgUid(): string | null {
    if (!this.readReturnFlag()) return null;
    if (this.orgLens.isOrgAddressed(this.route.snapshot)) return this.accountContext.selectedAccount()?.uid ?? null;
    return easyclaReturnOrgParam((name) => this.route.snapshot.queryParamMap.get(name));
  }

  /**
   * Adopts the organization named on the return address, then waits for the agreement to be listed.
   *
   * The wait starts from inside the adoption callback rather than beside it, because it is a wait
   * about the *named* organization's list — and that list is not fetched until the organization is
   * selected. Adoption is what selects it. The ordering is load-bearing twice over: started
   * alongside, the wait would be asked about an organization that is not selected yet, and the
   * guard that abandons it when the viewer leaves that organization would fire on the spot,
   * spending the trip before a single list had been asked for.
   *
   * Only the wait is ordered. An address that names an organization without carrying the flag has
   * nothing to sequence, so its clean-up stays where it is — a resolution that never emits would
   * otherwise leave the parameter on the address for the rest of the visit.
   */
  private followReturnAddress(): void {
    // Both halves are browser-only: the selection lives in a cookie the server render cannot set,
    // and the address rewrite at the end is a browser navigation.
    if (!isPlatformBrowser(this.platformId)) return;

    // `?org=` is a leftover-mount reader (`/org/easycla/…`, until one release after the
    // `ORG_EASYCLA_RETURN_IN_PATH` gate flips). Under `/org/:orgSegment/easycla/…` the path names
    // the organization and `orgPathParamGuard` is its authority; a `?org=` there is stale or
    // crafted and is not adopted — but it is taken off the address, either by the wait's settle or,
    // with no wait open, right here, so a reload or a copied link does not keep presenting a
    // parameter the page ignores. The wait, if flagged, runs against the addressed selection.
    const carried = easyclaReturnOrgParam((name) => this.route.snapshot.queryParamMap.get(name));
    const addressed = this.orgLens.isOrgAddressed(this.route.snapshot);
    const named = addressed ? null : carried;
    if (!named && !this.awaitingSignedRow()) {
      // Deferred past the first render: a follow-up navigation, not one issued from inside the
      // activation it would otherwise supersede.
      if (addressed && carried) afterNextRender(() => this.settleReturn(), { injector: this.injector });
      return;
    }

    // A flagged address with no organization on it: there is nothing to adopt and nothing to order
    // the wait behind, so it runs against the selection already in force.
    if (!named) {
      this.waitForSignedRow();
      return;
    }

    this.claReturn
      .adopt(named)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((match) => {
        // An organization the viewer does not hold is a settled miss, and no list is ever fetched
        // for it — so a wait on one would never end. Closing the wait here is what turns that
        // into an outcome instead of a hang.
        if (!match) {
          this.settleReturn();
          return;
        }

        if (this.awaitingSignedRow()) this.waitForSignedRow();
      });

    if (!this.awaitingSignedRow()) this.settleReturn();
  }

  /**
   * Waits for the just-signed agreement to appear in the organization's own list.
   *
   * The signature id is not carried across the trip and does not need to be: the address names the
   * CLA Group, and a corporate signing is for one group, so the row that appears at this group id
   * for this organization is the one that was just signed. That is what removed the session stash
   * this page's predecessor depended on.
   *
   * The first settled list is not evidence of absence — EasyCLA writes the signature when DocuSign
   * calls it back, and that callback races the return trip. So a first answer without the row opens
   * the visible wait and spends the retry budget; only an exhausted budget is taken as "no".
   *
   * A failed request is an outcome too. The page fetches once per organization, so nothing is
   * coming to replace a failure, and a wait on the list it did not return would never end. It is
   * therefore treated as a not-yet and asked again, same as a list without the row.
   */
  private waitForSignedRow(): void {
    // The organization the whole wait is keyed on. Taken from the address rather than from the
    // selection, so that every part of the wait agrees on one company even if the viewer changes
    // theirs midway. A flagged address that names nobody has only the selection to go on.
    const uid = this.returnOrgUid ?? this.accountContext.selectedAccount()?.uid;
    if (!uid) {
      this.settleReturn();
      return;
    }

    // Leaving that organization ends the trip, wherever it had got to. Built here rather than only
    // inside the retries because the retries' copy is constructed from the uid they have already
    // captured, which leaves the window before the first list settles with no guard at all — and a
    // switch inside that window is precisely what used to let the return migrate to whichever
    // company answered first.
    //
    // `skipWhile` is what makes it safe to key on the address instead of the selection. The stream
    // replays the value it last published, and adoption has only just called `setAccount`, so the
    // first thing a subscriber sees here is still the organization being left. Waiting until the
    // stream has caught up to the adopted one is the difference between a guard and an instant
    // false positive that would end every named return before it asked for a list.
    const movedOff$ = this.selectedOrgUid$.pipe(
      skipWhile((current) => current !== uid),
      filter((current) => current !== uid)
    );

    // The address picks out which agreement this return is about: `:claGroupId` names the group,
    // `sig` the row within it. The component is reused when either changes, so a wait left running
    // can complete after the page has moved to another agreement and set the still-confirming
    // state on *that* visit — one nobody just signed. Watched here, independent of the retries,
    // so the trip is torn down and settled regardless of which half of the wait is in flight.
    const startClaGroupId = this.claGroupId();
    const startSignatureId = this.signatureId();
    const agreementChanged$ = combineLatest([
      toObservable(this.claGroupId, { injector: this.injector }),
      toObservable(this.signatureId, { injector: this.injector }),
    ]).pipe(
      skip(1),
      filter(([group, sig]) => group !== startClaGroupId || sig !== startSignatureId)
    );
    const tripEnded$ = merge(movedOff$, agreementChanged$);
    tripEnded$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.settleReturn());

    const settled$ = toObservable(
      computed(() => ({
        data: this.claData(),
        fetching: this.claLoadingState(),
        failed: this.fetchError(),
      })),
      { injector: this.injector }
      // The list has to be that organization's, not merely the selected one's. Those are the same
      // thing right up until they are not, and the moment they diverge is the moment this matters.
    ).pipe(filter(({ data, fetching, failed }) => failed || (data?.orgUid === uid && !fetching)));

    settled$.pipe(takeUntil(tripEnded$), take(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Nothing may be decided on a list that arrives after the trip is already over — acting on it
      // would flash the confirming line and spend a retry budget on a company nobody asked about.
      // The uid binding above and `movedOff$` are what close that window; this is the cheap check
      // that it stays closed if another settle path is ever added.
      if (!this.awaitingSignedRow()) return;

      if (this.listedGroupForAddress()) {
        this.settleReturn();
        return;
      }

      this.confirmingSignature.set(true);
      this.retryForSignedRow(uid, startClaGroupId, startSignatureId, tripEnded$);
    });
  }

  /**
   * Asks again for the list, a bounded number of times, while the signed row is not in it.
   *
   * Asked of the service directly rather than by re-driving the page's own fetch, which is keyed on
   * the organization and would re-raise the skeleton over a list the viewer is already reading.
   * Answers are fed back through `retriedList$` so the page renders what the wait found.
   *
   * Given up on the moment the viewer selects a different organization. This component survives
   * that switch, so an answer arriving afterwards would render an agreement belonging to the
   * company they deliberately left. Giving up still spends the trip, so the address is cleaned up
   * rather than left to reopen the wait on reload.
   *
   * `uid`, the captured agreement ids, and `tripEnded$` are all handed down rather than rebuilt
   * here: reading the selection or the address again would ask the same question at a later
   * moment and can get a different answer, which is the whole family of bug this keying exists to
   * end.
   */
  private retryForSignedRow(uid: string, startClaGroupId: string, startSignatureId: string, tripEnded$: Observable<unknown>): void {
    timer(OrgEasyclaDetailComponent.signedRowRetryDelayMs, OrgEasyclaDetailComponent.signedRowRetryDelayMs)
      .pipe(
        take(OrgEasyclaDetailComponent.signedRowRetries),
        concatMap(() =>
          this.claService.getClaGroups(uid).pipe(
            // Bounds each attempt in wall-clock time, so a stalled BFF cannot spend the gateway
            // timeout per attempt. A timeout is another failed attempt: a not-yet, not a hard error.
            timeout({ each: OrgEasyclaDetailComponent.signedRowPerAttemptTimeoutMs }),
            catchError((error: unknown) => {
              // One line per failed attempt, so triage of a wait that gave up can tell a run of
              // failures from a list that genuinely never carried the row.
              if (error instanceof TimeoutError) console.warn('Waiting for the signed agreement timed out:', error);
              else console.warn('Waiting for the signed agreement failed:', error);
              return of(null);
            })
          )
        ),
        // A successful attempt is an answer about the list whether or not it carries the row, and
        // it is the one the page will show once the wait is spent. Without this, an initial failure
        // followed by a recovery would leave the error state up over a list now in hand.
        tap((list) => {
          if (!list) return;
          this.retriedList$.next(list);
          this.fetchError.set(false);
          this.easyclaRoleMissing.set(false);
        }),
        map(() => this.listedGroupForAddress()),
        takeUntil(tripEnded$),
        takeUntil(timer(OrgEasyclaDetailComponent.signedRowWaitDeadlineMs)),
        first((found) => !!found, undefined),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((found) => {
        // A list that came back without the row is "still landing", not "hasn't signed". A hard
        // failure leaves the load error in place, and leaving the organization — or opening
        // another agreement in this component — must not stamp *that* visit with a confirmation
        // state for one nobody just signed. The agreement check is the fence; `tripEnded$`
        // already cancels in those cases, but a late emission that races the cancellation would
        // still carry the stale ids without this guard.
        const stillHere =
          this.accountContext.selectedAccount()?.uid === uid && this.claGroupId() === startClaGroupId && this.signatureId() === startSignatureId;
        if (!found && stillHere && !this.fetchError()) this.signatureStillUnlisted.set(true);
        this.settleReturn();
      });
  }

  /**
   * Ends the wait and takes the return parameters back off the address.
   *
   * Whichever way it ended. A found row needs no flag, and an exhausted wait must not keep one:
   * left in place it would reopen the wait on every reload of a bookmarked or copied link, and
   * `?org=` would pin a stale organization that contradicts the viewer the moment they switch.
   *
   * `replaceUrl` because the address being left behind is the return address, and a history entry
   * for it is one Back re-enters — spending the wait again and stripping the parameters all over.
   *
   * Once the flag is gone the page settles on this group's own address. A wait that ended with a
   * list and no row shows the still-confirming empty state for the rest of this visit. Every other
   * ending uses the ordinary discriminator, including `cannotPreview` for an unflagged address. It
   * stays here rather than redirecting to the list, because this address is the one the agreement
   * will have once EasyCLA catches up, and a reload is then all it takes. A reload of the stripped
   * address does not remember the trip: if the row is still absent, that load is `cannotPreview`.
   */
  private settleReturn(): void {
    // Once only. A switch away from the named organization and the wait's own answer can both land
    // — the switch tears the retries down, and they complete rather than being cancelled — so the
    // trip now has two ends and the second must not rewrite an address the first already cleaned.
    if (this.returnSettled) return;
    this.returnSettled = true;

    this.awaitingSignedRow.set(false);
    this.confirmingSignature.set(false);

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...ORG_EASYCLA_RETURN_PARAMS_RESET },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
