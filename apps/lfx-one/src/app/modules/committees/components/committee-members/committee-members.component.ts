// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe, NgTemplateOutlet, TitleCasePipe } from '@angular/common';
import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, linkedSignal, OnInit, output, signal, Signal } from '@angular/core';
import { FullNamePipe } from '@pipes/full-name.pipe';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { CardTabsBarComponent } from '@components/card-tabs-bar/card-tabs-bar.component';
import { FilterPillsComponent } from '@components/filter-pills/filter-pills.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { MenuComponent } from '@components/menu/menu.component';
import { SelectComponent } from '@components/select/select.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  COMMITTEE_ENGAGEMENT_CLASSIFICATION_TAG_SEVERITY,
  COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW,
  COMMITTEE_ENGAGEMENT_MIN_INVITES,
  COMMITTEE_ENGAGEMENT_WINDOW_OPTIONS,
  COMMITTEE_INVITE_EXPIRY_TICK_MS,
  COMMITTEE_LABEL,
  COMMITTEE_MEMBER_DATA_ISSUE_LABELS,
  COMMITTEE_MEMBER_DATA_ISSUES,
  MEMBER_IMPORT_RECONCILE_INTERVAL_MS,
  MEMBER_IMPORT_RECONCILE_MAX_ATTEMPTS,
  NEEDS_ATTENTION_FILTER_VALUE,
  NO_VOTING_STATUS_LABEL,
} from '@lfx-one/shared/constants';
import { CommitteeMemberRole, CommitteeMemberVotingStatus } from '@lfx-one/shared/enums';
import {
  Committee,
  CommitteeEngagementResponse,
  CommitteeEngagementWindow,
  CommitteeInvite,
  CommitteeJoinApplication,
  CommitteeMember,
  CommitteeMemberAriaSort,
  CommitteeMemberDataIssueView,
  CommitteeMemberEngagement,
  CommitteeMemberEngagementRowView,
  CommitteeMemberFilterChip,
  CommitteeMemberFilterChipConfig,
  CommitteeMemberPermissionInfo,
  CommitteeMemberSort,
  CommitteeMemberSortDirection,
  CommitteeMemberSortField,
  CommitteeMemberTab,
  CommitteePermissionLevel,
  CommitteeTableRow,
  CommitteeUser,
  FilterPillOption,
  JoinMode,
  MemberImportDialogData,
  MemberImportRunSummary,
  TagSeverity,
} from '@lfx-one/shared/interfaces';
import {
  canManageCommitteeMembers,
  canViewCommitteeRoster,
  countVotingReps,
  formatCommitteeEngagementFreshness,
  formatCommitteeEngagementMeetings,
  formatInviteExpiry,
  getCommitteeMemberPermissionLabel,
  getCommitteeMemberDataIssues,
  isCommitteeEngagementRowAtRisk,
  isInviteExpired,
  isLfStaffNonVotingSeat,
  isVotingRep,
  resolveCommitteeMemberPermission,
  sortCommitteeTableRows,
  toCommitteeEngagementWindow,
} from '@lfx-one/shared/utils';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogModule } from 'primeng/dynamicdialog';
import { Skeleton } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  exhaustMap,
  filter,
  finalize,
  first,
  forkJoin,
  map,
  merge,
  EMPTY,
  Observable,
  of,
  startWith,
  switchMap,
  take,
  takeUntil,
  takeWhile,
  tap,
  timer,
} from 'rxjs';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';

import { AddMemberDialogComponent } from '../add-member-dialog/add-member-dialog.component';
import { MemberFormComponent } from '../member-form/member-form.component';
import { RejectApplicationDialogComponent } from '../reject-application-dialog/reject-application-dialog.component';

@Component({
  selector: 'lfx-committee-members',
  imports: [
    DatePipe,
    NgTemplateOutlet,
    TitleCasePipe,
    ReactiveFormsModule,
    CardComponent,
    CardTabsBarComponent,
    FilterPillsComponent,
    FullNamePipe,
    MenuComponent,
    ButtonComponent,
    InputTextComponent,
    SelectComponent,
    TableComponent,
    TagComponent,
    ConfirmDialogModule,
    DynamicDialogModule,
    Skeleton,
    TooltipModule,
    UiSpinnerComponent,
  ],
  providers: [ConfirmationService, DialogService],
  templateUrl: './committee-members.component.html',
  styleUrl: './committee-members.component.scss',
})
export class CommitteeMembersComponent implements OnInit {
  // Injected services
  private readonly committeeService = inject(CommitteeService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);
  private readonly importService = inject(CommitteeMemberImportService);
  private readonly importDialogService = inject(CommitteeMemberImportDialogService);
  private readonly destroyRef = inject(DestroyRef);
  /** Bound committee UID stream — created in the constructor injection context for reuse in async callbacks. */
  private readonly committeeUid$: Observable<string | null>;

  // Input signals
  public committee = input.required<Committee | null>();
  public members = input.required<CommitteeMember[]>();
  public membersLoading = input<boolean>(true);
  public readonly membersError = input(false);
  public readonly membersReady = input(false);
  public invites = input<CommitteeInvite[]>([]);
  public invitesLoading = input<boolean>(false);
  public applications = input<CommitteeJoinApplication[]>([]);
  public applicationsLoading = input<boolean>(false);
  /** Non-writer members in invite_only groups may send invites. */
  public canSendMemberInvites = input<boolean>(false);
  /**
   * True when the viewer is a visitor (not a member of this committee). Visitors admitted via
   * BASIC_PROFILE visibility must not see member emails or management actions — the public-groups
   * projection intentionally limits visible profile fields to name, organisation, and role.
   */
  public readonly isVisitor = input<boolean>(false);
  // Engagement rollup (LFXV2-1705, behind wg-engagement-metrics). Fetched once at the page level
  // (committee-view) and shared with the Overview summary; flag off = no engagement UI at all.
  public engagementEnabled = input<boolean>(false);
  // canAccessEngagement() passed down from committee-view — same input Overview already has.
  // Without this, the flag alone gated the Meetings/Engagement columns and window pills, so a
  // roster member (or public-roster visitor) with no committee#auditor grant still saw that UI
  // even though no fetch runs for them (Cursor Bugbot).
  public engagementAccessible = input<boolean>(false);
  public engagement = input<CommitteeEngagementResponse | null>(null);
  public engagementLoading = input<boolean>(false);
  public engagementWindow = input<CommitteeEngagementWindow>(COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW);
  /** Set by the committee-page data-issue banner: apply the "Needs attention" filter, then emit `needsAttentionFilterApplied`. */
  public readonly applyNeedsAttentionFilter = input<boolean>(false);
  /** `committee-member-data-issues` flag (ops#2098): off hides data-issue tags and the data-issue filter. */
  public readonly dataIssuesEnabled = input<boolean>(false);

  public readonly refresh = output<void>();
  public readonly needsAttentionFilterApplied = output<void>();
  public readonly retryMembers = output<void>();
  public readonly engagementWindowChange = output<CommitteeEngagementWindow>();

  // Simple writable signals
  public selectedMember = signal<CommitteeMember | null>(null);
  public selectedInvite = signal<CommitteeInvite | null>(null);
  public isDeleting = signal<boolean>(false);
  public revokingInviteUid = signal<string | null>(null);
  public resendingInviteUid = signal<string | null>(null);
  public processingApplicationUid = signal<string | null>(null);
  public readonly importSnapshotsLoading = signal(false);
  /** Column sort the user picked from a header; `null` keeps the roster's default order. */
  public readonly memberSort = signal<CommitteeMemberSort | null>(null);
  /** First row index of the current table page, so a new sort can return to the first page. */
  public readonly tableFirst = signal(0);
  // linkedSignal: resets to 'all' when the Pending tab becomes invisible (all invites revoked /
  // none loaded) so the user is never left looking at an empty Pending table.
  public activeTab = linkedSignal<boolean, CommitteeMemberTab>({
    source: () => this.showPendingInvites(),
    computation: (pendingVisible, previous) => {
      if (previous && previous.value === 'pending' && !pendingVisible) {
        return 'all';
      }
      return previous?.value ?? 'all';
    },
  });
  // linkedSignal, not signal: the At Risk chip is only offered while a real engagement response is
  // present, so if it's selected when the data degrades (window switch, fetch failure) the
  // selection resets to 'all' — otherwise no chip would render as pressed and the at-risk filter
  // would silently re-apply when data returned.
  public memberFilterChip = linkedSignal<boolean, CommitteeMemberFilterChip>({
    source: () => this.engagementEnabled() && this.engagement()?.data_available === true,
    computation: (atRiskOffered, previous) => {
      if (previous && (previous.value !== 'atRisk' || atRiskOffered)) {
        return previous.value;
      }
      return 'all';
    },
  });
  public memberActionMenuItems: MenuItem[] = [];
  public inviteActionMenuItems: MenuItem[] = [];
  public committeeLabel = COMMITTEE_LABEL;
  // Upstream "no role" sentinel for committee invites — kept in one place rather than inline in the template.
  public readonly noRoleSentinel = CommitteeMemberRole.NONE;
  // Neutral label for legacy members with no recorded voting status (GH-1831).
  public readonly noVotingStatusLabel = NO_VOTING_STATUS_LABEL;
  public readonly engagementWindowOptions = COMMITTEE_ENGAGEMENT_WINDOW_OPTIONS;
  public readonly dataIssueOptions: { label: string; value: string | null }[] = [
    { label: 'All Members', value: null },
    { label: 'Needs attention', value: NEEDS_ATTENTION_FILTER_VALUE },
    ...COMMITTEE_MEMBER_DATA_ISSUES.map((issue) => ({ label: COMMITTEE_MEMBER_DATA_ISSUE_LABELS[issue], value: issue })),
  ];

  // Computed signals — inline per component-organization.md
  // Driven by the API's effective `writer` flag, which already reflects access inherited
  // from the parent/foundation project (authz model: committee#writer derives from
  // `writer from project`). No separate inherited check is needed here — a foundation-level
  // manager's `writer` flag is already true (LFXV2-2059).
  public readonly canManageMembers = computed(() => canManageCommitteeMembers(this.committee()));
  /** This subject's retained CSV import for the shown group, for managers only (#5731). */
  public readonly importSummary: Signal<MemberImportRunSummary | undefined> = computed(() => {
    const committeeUid = this.committee()?.uid;
    return committeeUid && this.canManageMembers() ? this.importService.getSummary(committeeUid) : undefined;
  });
  public readonly importButtonLabel: Signal<string> = computed(() => {
    const summary = this.importSummary();
    if (!summary) return 'Import Members';
    return summary.phase === 'settled' ? 'View import report' : 'View import progress';
  });
  public readonly importBannerMessage: Signal<string> = this.initImportBannerMessage();

  /** Wall clock re-read every minute, so an invitation that expires while the tab is open is re-evaluated. */
  private readonly now = toSignal(timer(COMMITTEE_INVITE_EXPIRY_TICK_MS, COMMITTEE_INVITE_EXPIRY_TICK_MS).pipe(map(() => new Date())), {
    initialValue: new Date(),
  });
  /** Expiry state per invite uid, computed once per change instead of by template method calls. */
  public readonly inviteExpiryByUid = computed(() => {
    const now = this.now();
    return new Map(
      this.invites().map((invite) => {
        const expired = isInviteExpired(invite.expires_at, now);
        const label = formatInviteExpiry(invite.expires_at);
        return [invite.uid, { expired, label, text: label ? `${expired ? 'Expired' : 'Expires'} ${label}` : 'No expiration' }] as const;
      })
    );
  });
  public readonly joinMode = computed(() => this.committee()?.join_mode as JoinMode | undefined);
  public readonly showPendingInvites = computed(() => this.canManageMembers() && (this.invitesLoading() || this.invites().length > 0));
  public readonly tabOptions = computed<FilterPillOption[]>(() => {
    const opts: FilterPillOption[] = [{ id: 'all', label: 'All' }];
    if (this.showPendingInvites()) {
      const count = this.invitesLoading() ? '' : ` (${this.invites().length})`;
      opts.push({ id: 'pending', label: `Pending${count}` });
    }
    return opts;
  });
  public readonly showPendingApplications = computed(
    () => this.canManageMembers() && this.joinMode() === 'application' && (this.applicationsLoading() || this.pendingApplications().length > 0)
  );
  public readonly pendingApplications = computed(() => this.applications().filter((app) => (app.status ?? '').toLowerCase() === 'pending'));
  // Fail-closed: show the roster only under the shared rule the BFF enforces — visibility
  // explicitly set to basic_profile, or a writer/auditor caller. Undefined/null/unknown values
  // default to hidden so committees without a persisted setting don't expose the member list.
  public readonly showMemberRoster = computed(() => canViewCommitteeRoster(this.committee()));
  /** Roster and/or invite-only member actions (LFXV2-2690: invite path when roster is hidden). */
  public readonly showMembersSection = computed(() => this.showMemberRoster() || this.canSendMemberInvites());
  public readonly votingRepCount: Signal<number> = computed(() => countVotingReps(this.members()));
  public readonly observerCount: Signal<number> = computed(
    () => this.members().filter((m) => m.voting?.status === CommitteeMemberVotingStatus.OBSERVER).length
  );
  public readonly chairCount: Signal<number> = computed(
    () => this.members().filter((m) => m.role?.name === CommitteeMemberRole.CHAIR || m.role?.name === CommitteeMemberRole.VICE_CHAIR).length
  );
  // True only when a real (non-degraded) engagement response is present — the "no data" states key
  // off this, never off all-zero counts (a degraded response is roster-complete with zeroed rows).
  public readonly engagementDataAvailable: Signal<boolean> = computed(() => this.engagement()?.data_available === true);
  // Deterministically fabricated numbers (ENGAGEMENT_BACKEND=mock, blocked in production) — the
  // interface contract requires surfacing this to the user whenever mock numbers could render.
  public readonly isMockEngagement: Signal<boolean> = computed(() => this.engagement()?.data_source === 'mock');
  public readonly engagementFreshnessLabel: Signal<string> = computed(() => formatCommitteeEngagementFreshness(this.engagement()?.computed_at ?? null));
  public readonly engagementByUid: Signal<Map<string, CommitteeMemberEngagement>> = computed(() => {
    const map = new Map<string, CommitteeMemberEngagement>();
    for (const row of this.engagement()?.members ?? []) {
      map.set(row.uid, row);
    }
    return map;
  });
  public readonly atRiskCount: Signal<number> = computed(() => {
    const byUid = this.engagementByUid();
    return this.members().filter((m) => {
      const row = byUid.get(m.uid);
      return row ? isCommitteeEngagementRowAtRisk(row) : false;
    }).length;
  });
  // UID-keyed engagement row view for the Members table cells — precomputed here (not called as
  // template methods) per docs/reviews/frontend-checklist.md rule 4, "no template functions".
  public readonly memberEngagementRows: Signal<Map<string, CommitteeMemberEngagementRowView>> = this.initMemberEngagementRows();
  // Data issues committee-service reports (ops#2098), keyed by member uid. Managers only — they are
  // the ones who can fix them. Empty until committee-service ships `data_issues`.
  public readonly memberDataIssues: Signal<Map<string, CommitteeMemberDataIssueView[]>> = computed(() => {
    const byUid = new Map<string, CommitteeMemberDataIssueView[]>();
    if (!this.dataIssuesEnabled() || !this.canManageMembers()) return byUid;
    for (const member of this.members()) {
      const issues = getCommitteeMemberDataIssues(member);
      if (issues.length > 0) {
        byUid.set(
          member.uid,
          issues.map((issue) => ({ issue, label: COMMITTEE_MEMBER_DATA_ISSUE_LABELS[issue] }))
        );
      }
    }
    return byUid;
  });
  public readonly hasDataIssues: Signal<boolean> = computed(() => this.memberDataIssues().size > 0);

  // Complex computed signals — use private init functions
  public readonly chipConfig: Signal<CommitteeMemberFilterChipConfig[]> = this.initChipConfig();
  private readonly chipFilteredMembers: Signal<CommitteeMember[]> = this.initChipFilteredMembers();
  /** The picked sort, dropped while its column isn't shown (Email for visitors, Role/Voting Status with voting off). */
  public readonly effectiveSort: Signal<CommitteeMemberSort | null> = this.initEffectiveSort();
  public readonly sortIconMap: Signal<Record<CommitteeMemberSortField, string>> = this.initSortIconMap();
  public readonly ariaSortMap: Signal<Record<CommitteeMemberSortField, CommitteeMemberAriaSort>> = this.initAriaSortMap();
  public readonly tableRows: Signal<CommitteeTableRow[]> = this.initTableRows();
  // Both empty-state rows must span every rendered column: 5 base, +2 when the voting columns
  // render, +2 when the flag-gated engagement columns render.
  public readonly emptyStateColspan: Signal<number> = computed(() => {
    // Base columns: Name, Email (hidden for visitors), Organization, Permission, Actions
    let count = this.isVisitor() ? 4 : 5;
    if (this.committee()?.enable_voting) {
      count += 2;
    }
    if (this.engagementEnabled() && this.engagementAccessible()) {
      count += 2;
    }
    return count;
  });

  // Filter-related variables
  public filterForm: FormGroup;
  public searchTerm: Signal<string>;
  public roleFilter: Signal<string | null>;
  public votingStatusFilter: Signal<string | null>;
  public organizationFilter: Signal<string | null>;
  public dataIssueFilter: Signal<string | null>;
  public filteredMembers: Signal<CommitteeMember[]>;
  public roleOptions: Signal<{ label: string; value: string | null }[]>;
  public votingStatusOptions: Signal<{ label: string; value: string | null }[]>;
  public organizationOptions: Signal<{ label: string; value: string | null }[]>;

  public constructor() {
    // Initialize filter form
    this.filterForm = this.initializeFilterForm();
    this.searchTerm = this.initializeSearchTerm();
    this.roleFilter = this.initializeRoleFilter();
    this.votingStatusFilter = this.initializeVotingStatusFilter();
    this.organizationFilter = this.initializeOrganizationFilter();
    this.dataIssueFilter = this.initializeDataIssueFilter();
    this.roleOptions = this.initializeRoleOptions();
    this.votingStatusOptions = this.initializeVotingStatusOptions();
    this.organizationOptions = this.initializeOrganizationOptions();
    this.filteredMembers = this.initializeFilteredMembers();

    this.committeeUid$ = toObservable(computed(() => this.committee()?.uid ?? null));

    // Route-reused `/groups/:id` can bind a new committee while an approve/reject poll is in flight.
    let previousCommitteeUid: string | null | undefined;
    this.committeeUid$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((uid) => {
      if (previousCommitteeUid !== undefined && uid !== previousCommitteeUid) {
        this.processingApplicationUid.set(null);
      }
      previousCommitteeUid = uid;
    });

    this.initImportSettlementRefresh();
    this.initNeedsAttentionFilterRequest();
  }

  public ngOnInit(): void {
    this.memberActionMenuItems = this.initializeMemberActionMenuItems();
    this.inviteActionMenuItems = this.initializeInviteActionMenuItems();
  }

  public onTabChange(tab: string): void {
    if (tab === 'all' || tab === 'pending') {
      this.activeTab.set(tab);
    }
  }

  public toggleMemberActionMenu(event: Event, member: CommitteeMember, menuComponent: MenuComponent): void {
    event.stopPropagation();
    this.selectedMember.set(member);
    // Rebuild menu items so MenuItem.url reflects the selected member's email
    this.memberActionMenuItems = this.initializeMemberActionMenuItems(member);
    menuComponent.toggle(event);
  }

  public toggleInviteActionMenu(event: Event, invite: CommitteeInvite, menuComponent: MenuComponent): void {
    event.stopPropagation();
    this.selectedInvite.set(invite);
    this.inviteActionMenuItems = this.initializeInviteActionMenuItems(invite);
    menuComponent.toggle(event);
  }

  /**
   * Resolve a member's roster permission (committee-scoped role, else inherited project/foundation
   * grant) plus whether it was inherited. Delegates to the shared pure resolver so the logic is
   * unit-testable in isolation (LFXV2-2059).
   */
  public getMemberPermissionInfo(member: CommitteeMember): CommitteeMemberPermissionInfo {
    return resolveCommitteeMemberPermission(this.committee(), member);
  }

  public getMemberPermissionSeverity(permission: CommitteePermissionLevel): TagSeverity {
    if (permission === 'manage') return 'success';
    if (permission === 'review') return 'info';
    return 'secondary';
  }

  public getMemberPermissionLabel(permission: CommitteePermissionLevel, inherited = false): string {
    return getCommitteeMemberPermissionLabel(permission, inherited);
  }

  public toggleSort(field: CommitteeMemberSortField): void {
    const current = this.effectiveSort();
    const direction: CommitteeMemberSortDirection = current?.field === field && current.direction === 'asc' ? 'desc' : 'asc';
    this.memberSort.set({ field, direction });
    this.tableFirst.set(0);
  }

  public onTablePage(event: { first?: number }): void {
    this.tableFirst.set(event.first ?? 0);
  }

  public selectChip(chip: CommitteeMemberFilterChip): void {
    this.memberFilterChip.set(chip);
    this.filterForm.patchValue({ role: null, votingStatus: null, organization: null, dataIssue: null });
  }

  public onEngagementWindowChange(windowId: string): void {
    // filter-pills emits a plain string id — only forward values the endpoint actually accepts.
    const window = toCommitteeEngagementWindow(windowId);
    if (window) {
      this.engagementWindowChange.emit(window);
    }
  }

  public openAddMemberDialog(): void {
    if (!this.membersReady() || this.membersLoading() || this.membersError() || !this.canManageMembers()) {
      return;
    }
    // Snapshot member count before opening — used by the poll to detect when the
    // query-service index has caught up with the write (indexing lag).
    const countBeforeAdd = this.members().length;

    const dialogRef = this.dialogService.open(AddMemberDialogComponent, {
      header: 'Add Member',
      width: '540px',
      modal: true,
      closable: true,
      data: {
        committee: this.committee(),
        existingMembers: this.members(),
        existingInvites: this.invites(),
        mode: 'direct-add',
      },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe((result: number | undefined) => {
      if (typeof result === 'number' && result > 0) {
        this.refreshMembers();
        this.pollUntilMemberAdded(countBeforeAdd, result);
      }
    });
  }

  /**
   * Opens the CSV member import (GH-3849). Writers only — the authenticated member route still
   * enforces access on every row. While this group has a retained run, reopens its progress or report
   * instead of starting another (#5731). Otherwise loads complete snapshots and opens a new preview,
   * which pins this committee; the roster refreshes when an attempt settles, not when the dialog closes.
   */
  public openImportMembersDialog(): void {
    const committee = this.committee();
    if (committee?.uid && this.importSummary()) {
      this.importDialogService.openRun(committee.uid);
      return;
    }
    if (
      !committee?.uid ||
      !this.canManageMembers() ||
      !this.membersReady() ||
      this.membersError() ||
      this.membersLoading() ||
      this.invitesLoading() ||
      this.importSnapshotsLoading()
    ) {
      return;
    }
    const committeeUid = committee.uid;
    this.importSnapshotsLoading.set(true);
    // Require complete pagination as well as successful requests; partial snapshots cannot drive imports.
    const params = new HttpParams().set('require_complete', 'true');
    forkJoin({
      members: this.committeeService.getCommitteeMembers(committeeUid, params),
      invites: this.committeeService.getCommitteeInvites(committeeUid, params),
    })
      .pipe(
        take(1),
        finalize(() => this.importSnapshotsLoading.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: ({ members, invites }) => {
          if (this.committee()?.uid === committeeUid && this.canManageMembers()) {
            const data: MemberImportDialogData = { committee, existingMembers: members, existingInvites: invites };
            this.importDialogService.openNew(data);
          }
        },
        error: (error: HttpErrorResponse) => {
          if (this.committee()?.uid !== committeeUid) {
            return;
          }
          console.error('Failed to load CSV import snapshots', { status: error.status });
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Open Import Dialog',
            detail: 'Could not load members and pending invitations. Please try again.',
            life: 6000,
          });
        },
      });
  }

  /**
   * Clears the settled report so a new import can start. It never undoes additions; a report with rows
   * that could still be retried or have an unknown outcome asks first.
   */
  public dismissImportReport(): void {
    const summary = this.importSummary();
    if (!summary || summary.phase !== 'settled') return;
    const committeeUid = summary.committeeUid;
    if (summary.retryable === 0 && summary.unknown === 0) {
      this.importService.dismiss(committeeUid);
      return;
    }
    this.confirmationService.confirm({
      message:
        'Some rows have not been confirmed as added. Dismissing the report removes the option to retry them here. Members already added stay in the group.',
      header: 'Dismiss Import Report',
      acceptLabel: 'Dismiss report',
      rejectLabel: 'Keep report',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.importService.dismiss(committeeUid),
    });
  }

  public openInviteMemberDialog(): void {
    // Snapshot invite count — used by the poll to detect when the new invite is indexed.
    const countBeforeInvite = this.invites().length;

    const dialogRef = this.dialogService.open(AddMemberDialogComponent, {
      header: 'Invite Someone',
      width: '540px',
      modal: true,
      closable: true,
      data: {
        committee: this.committee(),
        existingMembers: this.members(),
        existingInvites: this.invites(),
        mode: 'invite',
      },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe((result: number | undefined) => {
      if (typeof result === 'number' && result > 0) {
        this.refreshMembers();
        this.pollUntilInviteAdded(countBeforeInvite, result);
      }
    });
  }

  public approveApplication(application: CommitteeJoinApplication): void {
    const committee = this.committee();
    if (!committee?.uid || this.processingApplicationUid()) return;

    const committeeUid = committee.uid;

    this.confirmationService.confirm({
      message: `Approve ${application.applicant_email}'s request to join this group?`,
      header: 'Approve Application',
      acceptLabel: 'Approve',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-success p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => {
        if (this.committee()?.uid !== committeeUid) {
          return;
        }
        if (this.processingApplicationUid()) return;

        this.processingApplicationUid.set(application.uid);
        this.committeeService.approveApplication(committeeUid, application.uid).subscribe({
          next: () => {
            if (this.committee()?.uid !== committeeUid) {
              return;
            }
            this.messageService.add({
              severity: 'success',
              summary: 'Application Approved',
              detail: `${application.applicant_email} has been added to the group.`,
            });
            this.refreshAfterApplicationReview(committeeUid, application.uid);
          },
          error: (err: HttpErrorResponse) => {
            if (this.committee()?.uid !== committeeUid) {
              return;
            }
            if (this.processingApplicationUid() === application.uid) {
              this.processingApplicationUid.set(null);
            }
            this.messageService.add({
              severity: 'error',
              summary: 'Unable to Approve',
              detail: getHttpErrorDetail(err, 'Failed to approve the application. Please try again.'),
            });
          },
        });
      },
    });
  }

  public rejectApplication(application: CommitteeJoinApplication): void {
    const committee = this.committee();
    if (!committee?.uid || this.processingApplicationUid()) return;

    const committeeUid = committee.uid;

    const dialogRef = this.dialogService.open(RejectApplicationDialogComponent, {
      header: 'Reject Application',
      width: '480px',
      modal: true,
      closable: true,
      data: { applicantEmail: application.applicant_email },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe((reviewerNotes: string | null | undefined) => {
      if (reviewerNotes === undefined) return;
      if (this.committee()?.uid !== committeeUid) {
        return;
      }
      if (this.processingApplicationUid()) return;

      this.processingApplicationUid.set(application.uid);
      this.committeeService.rejectApplication(committeeUid, application.uid, reviewerNotes || undefined).subscribe({
        next: () => {
          if (this.committee()?.uid !== committeeUid) {
            return;
          }
          this.messageService.add({
            severity: 'success',
            summary: 'Application Rejected',
            detail: `The request from ${application.applicant_email} has been rejected.`,
          });
          this.refreshAfterApplicationReview(committeeUid, application.uid);
        },
        error: (err: HttpErrorResponse) => {
          if (this.committee()?.uid !== committeeUid) {
            return;
          }
          if (this.processingApplicationUid() === application.uid) {
            this.processingApplicationUid.set(null);
          }
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Reject',
            detail: getHttpErrorDetail(err, 'Failed to reject the application. Please try again.'),
          });
        },
      });
    });
  }

  /**
   * Re-issues an expired invitation. A create with only the email reinstates the stored invite
   * (fresh expiry and email) and keeps its role and organization, so nothing else is sent.
   */
  public resendInvite(invite: CommitteeInvite): void {
    const committee = this.committee();
    if (!committee?.uid || this.resendingInviteUid() || this.revokingInviteUid()) return;

    this.resendingInviteUid.set(invite.uid);
    this.committeeService
      .createCommitteeInvite(committee.uid, { invitee_email: invite.invitee_email })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.resendingInviteUid.set(null);
          this.messageService.add({
            severity: 'success',
            summary: 'Invitation Sent',
            detail: `A new invitation has been sent to ${invite.invitee_email}.`,
          });
          this.pollUntilInviteRenewed(committee.uid, invite.uid);
        },
        error: (err: HttpErrorResponse) => {
          this.resendingInviteUid.set(null);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Resend',
            detail: getHttpErrorDetail(err, 'Failed to resend the invitation. Please try again.'),
          });
        },
      });
  }

  public revokeInvite(invite: CommitteeInvite): void {
    const committee = this.committee();
    if (!committee?.uid || this.revokingInviteUid() || this.resendingInviteUid()) return;

    this.confirmationService.confirm({
      message: `Revoke the pending invitation for ${invite.invitee_email}?`,
      header: 'Revoke Invitation',
      acceptLabel: 'Revoke',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => {
        this.revokingInviteUid.set(invite.uid);
        this.committeeService.revokeCommitteeInvite(committee.uid, invite.uid).subscribe({
          next: () => {
            this.revokingInviteUid.set(null);
            this.messageService.add({
              severity: 'success',
              summary: 'Invitation Revoked',
              detail: `The invitation for ${invite.invitee_email} has been revoked.`,
            });
            this.refreshMembers();
          },
          error: (err: HttpErrorResponse) => {
            this.revokingInviteUid.set(null);
            this.messageService.add({
              severity: 'error',
              summary: 'Unable to Revoke',
              detail: getHttpErrorDetail(err, 'Failed to revoke the invitation. Please try again.'),
            });
          },
        });
      },
    });
  }

  private editMember(): void {
    const member = this.selectedMember();
    if (member) {
      const dialogRef = this.dialogService.open(MemberFormComponent, {
        header: 'Edit Member',
        width: '700px',
        modal: true,
        closable: true,
        data: {
          isEditing: true,
          memberId: member.uid,
          member: member,
          committee: this.committee(),
          dataIssuesEnabled: this.dataIssuesEnabled(),
          onCancel: () => {
            // Dialog will close itself
          },
        },
      });

      dialogRef?.onClose.pipe(take(1)).subscribe((result: boolean | undefined) => {
        if (result) {
          this.refreshMembers();
        }
      });
    }
  }

  private deleteMember(): void {
    const member = this.selectedMember();
    if (!member) return;

    this.confirmationService.confirm({
      message: `Are you sure you want to remove ${this.getMemberDisplayName(member)} from this committee? This action cannot be undone.`,
      header: 'Remove Member',
      acceptLabel: 'Remove',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-outlined p-button-sm',
      accept: () => this.performDelete(member),
    });
  }

  private performDelete(member: CommitteeMember): void {
    const committee = this.committee();
    if (!committee || !committee.uid) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Committee information is not available',
      });
      return;
    }

    this.isDeleting.set(true);

    this.committeeService.deleteCommitteeMember(committee.uid, member.uid).subscribe({
      next: () => {
        this.isDeleting.set(false);

        const memberName = this.getMemberDisplayName(member);

        this.messageService.add({
          severity: 'success',
          summary: 'Member Removed',
          detail: `${memberName} has been removed from the committee`,
        });

        // Clean up stale ACL entries — remove deleted member from writers/auditors.
        // Best-effort: if this fails, warn but don't block the UI (member was already deleted).
        const memberEmail = member.email?.toLowerCase();
        const memberUsername = member.username;
        const existingWriters: CommitteeUser[] = committee.writers ?? [];
        const existingAuditors: CommitteeUser[] = committee.auditors ?? [];
        const hadElevatedPermission =
          existingWriters.some((w) => (memberUsername && w.username === memberUsername) || w.email?.toLowerCase() === memberEmail) ||
          existingAuditors.some((a) => (memberUsername && a.username === memberUsername) || a.email?.toLowerCase() === memberEmail);

        if (hadElevatedPermission) {
          const writers = existingWriters.filter((w) => !(memberUsername && w.username === memberUsername) && w.email?.toLowerCase() !== memberEmail);
          const auditors = existingAuditors.filter((a) => !(memberUsername && a.username === memberUsername) && a.email?.toLowerCase() !== memberEmail);

          // Refresh only after the permission cleanup settles — avoids a race where the
          // committee re-fetch returns stale writers/auditors before the settings PUT completes.
          this.committeeService
            .updateCommitteePermissions(committee.uid, writers, auditors)
            .pipe(
              catchError(() => {
                this.messageService.add({
                  severity: 'warn',
                  summary: 'Permission Cleanup Failed',
                  detail: `${memberName} was removed, but their elevated permission could not be revoked. Please update manually in settings.`,
                  life: 6000,
                });
                return of(null);
              })
            )
            .subscribe({ next: () => this.refreshMembers() });
        } else {
          this.refreshMembers();
        }
      },
      error: (err: HttpErrorResponse) => {
        this.isDeleting.set(false);

        this.messageService.add({
          severity: 'error',
          summary: 'Unable to Remove',
          detail: getHttpErrorDetail(err, 'Failed to remove member. Please try again.'),
        });
      },
    });
  }

  private refreshMembers(): void {
    this.refresh.emit();
  }

  /** Live or retained settlements reconcile once per run/attempt after this scope's roster is ready. */
  private initImportSettlementRefresh(): void {
    const scope = computed(() => JSON.stringify([this.importService.viewerSubject(), this.committee()?.uid, this.canManageMembers()]));
    const retained = computed(() => (this.membersReady() && !this.membersLoading() && !this.membersError() ? this.importSummary() : undefined));
    const retained$ = toObservable(retained);
    toObservable(scope)
      .pipe(
        switchMap((scopeKey) => {
          const seen = new Set<string>();
          return merge(this.importService.settlements$.pipe(map(({ summary }) => summary)), retained$).pipe(
            filter(
              (summary): summary is MemberImportRunSummary =>
                !!summary &&
                summary.phase === 'settled' &&
                scope() === scopeKey &&
                this.canManageMembers() &&
                this.membersReady() &&
                !this.membersLoading() &&
                !this.membersError() &&
                summary.committeeUid === this.committee()?.uid &&
                !seen.has(`${summary.runId}:${summary.attempt}`)
            ),
            tap((summary) => {
              seen.add(`${summary.runId}:${summary.attempt}`);
              this.refreshMembers();
            }),
            switchMap((summary) => {
              if (summary.added === 0 || this.members().length >= summary.reconciliationTarget) return EMPTY;
              return timer(MEMBER_IMPORT_RECONCILE_INTERVAL_MS, MEMBER_IMPORT_RECONCILE_INTERVAL_MS).pipe(
                exhaustMap(() =>
                  this.committeeService.getCommitteeMembers(summary.committeeUid).pipe(
                    catchError((error: unknown) => {
                      console.error('Failed to refetch members after CSV import', { status: error instanceof HttpErrorResponse ? error.status : 0 });
                      return of(null);
                    })
                  )
                ),
                take(MEMBER_IMPORT_RECONCILE_MAX_ATTEMPTS),
                first((members) => members !== null && members.length >= summary.reconciliationTarget, null),
                tap(() => this.refreshMembers())
              );
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();
  }

  /**
   * Polls getCommitteeMembers until the count reaches at least `countBefore + expected`,
   * absorbing the query-service indexing lag after a direct-add write (same pattern as
   * refreshCommitteeAfterMembershipChange in committee-view.component.ts).
   * Direct adds use their confirmed addition count as `expected`; CSV settlement passes the retained
   * reconciliation target as `countBefore` with `expected = 0`, so reopening or retrying never adds
   * earlier confirmed rows to the target twice.
   * Fires a final refreshMembers() when all new rows are detected, or gives up after 6 attempts.
   */
  private pollUntilMemberAdded(countBefore: number, expected = 1): void {
    const committeeUid = this.committee()?.uid;
    if (!committeeUid) return;

    let pollSucceeded = false;

    timer(400, 400)
      .pipe(
        exhaustMap(() => this.committeeService.getCommitteeMembers(committeeUid).pipe(catchError(() => of(null as CommitteeMember[] | null)))),
        take(6),
        filter((members): members is CommitteeMember[] => Array.isArray(members) && members.length >= countBefore + expected),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          pollSucceeded = true;
          this.refreshMembers();
        },
        complete: () => {
          if (!pollSucceeded) {
            this.refreshMembers();
          }
        },
      });
  }

  /**
   * Same as pollUntilMemberAdded but watches the invite list, absorbing query-service
   * indexing lag after a new invite is created.
   * `expected` is the number of successfully sent invites — poll until all are indexed.
   */
  private pollUntilInviteAdded(countBefore: number, expected = 1): void {
    const committeeUid = this.committee()?.uid;
    if (!committeeUid) return;

    let pollSucceeded = false;

    timer(400, 400)
      .pipe(
        exhaustMap(() => this.committeeService.getCommitteeInvites(committeeUid).pipe(catchError(() => of(null as CommitteeInvite[] | null)))),
        take(6),
        // Filter to pending-only to match this.invites() which only holds pending invites.
        // Without this filter, accepted/revoked invites in the API response inflate the count
        // and the condition would fire immediately on the first poll regardless of the new invite.
        map((invites) => (Array.isArray(invites) ? invites.filter((i) => i.status === 'pending') : null)),
        filter((invites): invites is CommitteeInvite[] => Array.isArray(invites) && invites.length >= countBefore + expected),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          pollSucceeded = true;
          this.refreshMembers();
        },
        complete: () => {
          if (!pollSucceeded) {
            this.refreshMembers();
          }
        },
      });
  }

  /**
   * Watches the invite list until the resent invite is no longer expired, absorbing query-service
   * indexing lag, then refreshes the roster. Falls back to a refresh when the poll gives up.
   */
  private pollUntilInviteRenewed(committeeUid: string, inviteUid: string): void {
    // The page is reused across groups, so stop and skip the refresh once another group is showing.
    const isActiveGroup = (): boolean => this.committee()?.uid === committeeUid;
    if (!isActiveGroup()) return;

    let pollSucceeded = false;

    timer(400, 400)
      .pipe(
        takeWhile(isActiveGroup),
        exhaustMap(() => this.committeeService.getCommitteeInvites(committeeUid).pipe(catchError(() => of(null as CommitteeInvite[] | null)))),
        take(6),
        filter((invites): invites is CommitteeInvite[] => {
          const renewed = Array.isArray(invites) ? invites.find((i) => i.uid === inviteUid) : undefined;
          return !!renewed && renewed.status === 'pending' && !isInviteExpired(renewed.expires_at);
        }),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          pollSucceeded = true;
          if (isActiveGroup()) this.refreshMembers();
        },
        complete: () => {
          if (!pollSucceeded && isActiveGroup()) {
            this.refreshMembers();
          }
        },
      });
  }

  /**
   * Refreshes members/applications after approve/reject. The query index can lag the upstream
   * write, so poll until the application is no longer pending before giving up.
   */
  private refreshAfterApplicationReview(committeeUid: string, applicationUid: string): void {
    const isActiveReview = (): boolean => this.committee()?.uid === committeeUid;

    const refreshIfActive = (): void => {
      if (isActiveReview()) {
        this.refreshMembers();
      }
    };

    const releaseReviewLock = (): void => {
      if (isActiveReview() && this.processingApplicationUid() === applicationUid) {
        this.processingApplicationUid.set(null);
      }
    };

    refreshIfActive();

    const committeeChanged$ = this.committeeUid$.pipe(
      filter((uid) => uid !== committeeUid),
      take(1)
    );

    let pollSucceeded = false;

    timer(400, 400)
      .pipe(
        takeUntil(committeeChanged$),
        exhaustMap(() => this.committeeService.getCommitteeApplications(committeeUid).pipe(catchError(() => of(null as CommitteeJoinApplication[] | null)))),
        take(6),
        filter((applications): applications is CommitteeJoinApplication[] => {
          if (applications === null) {
            return false;
          }
          const application = applications.find((app) => app.uid === applicationUid);
          return !application || (application.status ?? '').toLowerCase() !== 'pending';
        }),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          if (!isActiveReview()) {
            return;
          }
          pollSucceeded = true;
          refreshIfActive();
          releaseReviewLock();
        },
        complete: () => {
          if (!isActiveReview() || this.destroyRef.destroyed) {
            return;
          }
          if (!pollSucceeded) {
            refreshIfActive();
          }
          releaseReviewLock();
        },
      });
  }

  private getMemberDisplayName(member: CommitteeMember): string {
    const parts = [member.first_name, member.last_name].filter(Boolean);
    return parts.length > 0 ? parts.join(' ') : member.email || 'Member';
  }

  // Private initialization methods
  /** Confirmed counts only; queued rows are never shown as added. */
  private initImportBannerMessage(): Signal<string> {
    return computed(() => {
      const summary = this.importSummary();
      if (!summary) return '';
      const processed = `${summary.batchSettled} of ${summary.batchTotal} processed`;
      switch (summary.phase) {
        case 'importing':
          return `Importing members from CSV: ${processed}.`;
        case 'paused':
          return `Importing members from CSV: ${processed}. Waiting for the service. We'll retry automatically.`;
        case 'stopping':
          return `Stopping the CSV import after the current batch: ${processed}.`;
        default: {
          const parts = [`${summary.added} added`];
          if (summary.failed > 0) parts.push(`${summary.failed} failed`);
          if (summary.unknown > 0) parts.push(`${summary.unknown} outcome unknown`);
          if (summary.notSubmitted > 0) parts.push(`${summary.notSubmitted} not yet submitted`);
          return `${summary.stopReason ? 'CSV import stopped' : 'CSV import finished'}: ${parts.join(', ')}.`;
        }
      }
    });
  }

  private initializeFilterForm(): FormGroup {
    return new FormGroup({
      search: new FormControl(''),
      role: new FormControl(null),
      votingStatus: new FormControl(null),
      organization: new FormControl(null),
      dataIssue: new FormControl(null),
    });
  }

  private initializeSearchTerm(): Signal<string> {
    return toSignal(this.filterForm.get('search')!.valueChanges.pipe(startWith(''), debounceTime(300), distinctUntilChanged()), { initialValue: '' });
  }

  private initializeRoleFilter(): Signal<string | null> {
    return toSignal(this.filterForm.get('role')!.valueChanges.pipe(startWith(null), distinctUntilChanged()), { initialValue: null });
  }

  private initializeVotingStatusFilter(): Signal<string | null> {
    return toSignal(this.filterForm.get('votingStatus')!.valueChanges.pipe(startWith(null), distinctUntilChanged()), { initialValue: null });
  }

  private initializeOrganizationFilter(): Signal<string | null> {
    return toSignal(this.filterForm.get('organization')!.valueChanges.pipe(startWith(null), distinctUntilChanged()), { initialValue: null });
  }

  /** The selected data-issue filter, or null while the flag is off or the viewer can't manage members, so the roster never empties. */
  private initializeDataIssueFilter(): Signal<string | null> {
    const selected = toSignal(this.filterForm.get('dataIssue')!.valueChanges.pipe(startWith(null), distinctUntilChanged()), { initialValue: null });
    return computed(() => (this.dataIssuesEnabled() && this.canManageMembers() ? selected() : null));
  }

  /** The committee-page banner asks for the "Needs attention" filter; apply it on the All tab from the first page and acknowledge. */
  private initNeedsAttentionFilterRequest(): void {
    toObservable(this.applyNeedsAttentionFilter)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (!this.dataIssuesEnabled()) {
          this.needsAttentionFilterApplied.emit();
          return;
        }
        this.memberFilterChip.set('all');
        this.activeTab.set('all');
        this.filterForm.patchValue({ search: '', role: null, votingStatus: null, organization: null, dataIssue: NEEDS_ATTENTION_FILTER_VALUE });
        this.tableFirst.set(0);
        this.needsAttentionFilterApplied.emit();
      });
  }

  private initializeMemberActionMenuItems(member?: CommitteeMember): MenuItem[] {
    return [
      {
        label: 'Send Message',
        icon: 'fa-light fa-envelope',
        url: member?.email ? `mailto:${member.email}` : undefined,
      },
      {
        separator: true,
      },
      {
        label: 'Edit',
        icon: 'fa-light fa-edit',
        command: () => this.editMember(),
      },
      {
        separator: true,
      },
      {
        label: 'Remove',
        icon: 'fa-light fa-trash',
        styleClass: 'text-red-500',
        disabled: this.isDeleting(),
        command: () => this.deleteMember(),
      },
    ];
  }

  private initializeRoleOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const members = this.members();
      const roleSet = new Set<string>();

      members.forEach((member) => {
        if (member.role?.name) {
          roleSet.add(member.role.name);
        }
      });

      const options: { label: string; value: string | null }[] = [{ label: 'All Roles', value: null }];
      Array.from(roleSet)
        .sort()
        .forEach((role) => {
          options.push({ label: role, value: role });
        });

      return options;
    });
  }

  private initializeVotingStatusOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const members = this.members();
      const statusSet = new Set<string>();

      members.forEach((member) => {
        if (member.voting?.status) {
          statusSet.add(member.voting.status);
        }
      });

      const options: { label: string; value: string | null }[] = [{ label: 'All Voting Status', value: null }];
      Array.from(statusSet)
        .sort()
        .forEach((status) => {
          options.push({ label: status, value: status });
        });

      return options;
    });
  }

  private initializeOrganizationOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const members = this.members();
      const orgSet = new Set<string>();

      members.forEach((member) => {
        if (member.organization?.name) {
          orgSet.add(member.organization.name);
        }
      });

      const options: { label: string; value: string | null }[] = [{ label: 'All Companies', value: null }];
      Array.from(orgSet)
        .sort()
        .forEach((org) => {
          options.push({ label: org, value: org });
        });

      return options;
    });
  }

  private initializeFilteredMembers(): Signal<CommitteeMember[]> {
    return computed(() => {
      let filtered = this.chipFilteredMembers();

      // Apply search filter
      const searchTerm = this.searchTerm().toLowerCase();
      if (searchTerm) {
        filtered = filtered.filter(
          (member) =>
            member.first_name?.toLowerCase().includes(searchTerm) ||
            member.last_name?.toLowerCase().includes(searchTerm) ||
            member.email?.toLowerCase().includes(searchTerm) ||
            member.organization?.name?.toLowerCase().includes(searchTerm) ||
            member.job_title?.toLowerCase().includes(searchTerm)
        );
      }

      // Apply role filter
      const roleFilter = this.roleFilter();
      if (roleFilter) {
        filtered = filtered.filter((member) => member.role?.name === roleFilter);
      }

      // Apply voting status filter
      const votingStatusFilter = this.votingStatusFilter();
      if (votingStatusFilter) {
        filtered = filtered.filter((member) => member.voting?.status === votingStatusFilter);
      }

      // Apply organization filter
      const organizationFilter = this.organizationFilter();
      if (organizationFilter) {
        filtered = filtered.filter((member) => member.organization?.name === organizationFilter);
      }

      // Apply data-issue filter ("Needs attention" matches any issue)
      const dataIssueFilter = this.dataIssueFilter();
      if (dataIssueFilter) {
        const issuesByUid = this.memberDataIssues();
        filtered = filtered.filter((member) => {
          const issues = issuesByUid.get(member.uid) ?? [];
          return dataIssueFilter === NEEDS_ATTENTION_FILTER_VALUE ? issues.length > 0 : issues.some(({ issue }) => issue === dataIssueFilter);
        });
      }

      return filtered;
    });
  }

  private initChipConfig(): Signal<CommitteeMemberFilterChipConfig[]> {
    return computed(() => {
      const chips: CommitteeMemberFilterChipConfig[] = [
        { key: 'all', label: 'All', count: this.members().length },
        { key: 'voting', label: 'Voting Reps', count: this.votingRepCount() },
        { key: 'observers', label: 'Observers', count: this.observerCount() },
        { key: 'chairs', label: 'Chairs', count: this.chairCount() },
      ];
      // At Risk only makes sense against a real (non-degraded) engagement response — a degraded
      // response zeroes every row, so the chip would be a permanent "(0)".
      if (this.engagementEnabled() && this.engagementDataAvailable()) {
        chips.push({ key: 'atRisk', label: 'At Risk', count: this.atRiskCount() });
      }
      return chips;
    });
  }

  private initChipFilteredMembers(): Signal<CommitteeMember[]> {
    return computed(() => {
      const chip = this.memberFilterChip();
      const members = this.members();
      switch (chip) {
        case 'voting':
          return members.filter(isVotingRep);
        case 'observers':
          return members.filter((m) => m.voting?.status === CommitteeMemberVotingStatus.OBSERVER);
        case 'chairs':
          return members.filter((m) => m.role?.name === CommitteeMemberRole.CHAIR || m.role?.name === CommitteeMemberRole.VICE_CHAIR);
        case 'atRisk': {
          // If the chip was selected and the data then degraded (window switch, fetch failure),
          // the chip itself disappears from chipConfig — fall back to the full roster rather than
          // silently filtering everything out against zeroed rows.
          if (!this.engagementDataAvailable()) {
            return members;
          }
          const byUid = this.engagementByUid();
          return members.filter((m) => {
            const row = byUid.get(m.uid);
            return row ? isCommitteeEngagementRowAtRisk(row) : false;
          });
        }
        default:
          return members;
      }
    });
  }

  private initMemberEngagementRows(): Signal<Map<string, CommitteeMemberEngagementRowView>> {
    return computed(() => {
      const byUid = this.engagementByUid();
      const dataAvailable = this.engagementDataAvailable();
      const rows = new Map<string, CommitteeMemberEngagementRowView>();
      for (const member of this.members()) {
        const row = byUid.get(member.uid) ?? null;
        rows.set(member.uid, {
          row,
          meetingsLabel: formatCommitteeEngagementMeetings(row, dataAvailable),
          context: row ? this.resolveEngagementContext(row) : '',
          severity: row ? this.resolveEngagementSeverity(row) : 'secondary',
        });
      }
      return rows;
    });
  }

  private resolveEngagementSeverity(row: CommitteeMemberEngagement): TagSeverity {
    // `classification` is a server passthrough — a tier added server-side before this UI updates
    // isn't representable in the type, so degrade to neutral rather than an undefined severity.
    const severity = COMMITTEE_ENGAGEMENT_CLASSIFICATION_TAG_SEVERITY[row.classification] as TagSeverity | undefined;
    return severity ?? 'secondary';
  }

  /**
   * Tooltip context for the engagement chip. Emeritus and LF Staff+non-voting (Observer, or no
   * voting status at all — LFXV2-3101, narrowed to this two-part condition in a follow-up review
   * and broadened to cover `None` in GH-1848 — an LF Staff member who is a real Voting Rep or
   * Alternate Voting Rep is a genuine participant, not excluded) both get a neutral explainer —
   * neither renders with at-risk styling, and neither's classification is driven by their real
   * attendance numbers, so this tooltip states the exclusion rather than the numbers themselves
   * (the Meetings column still shows the real attended/invited count for every row, chip-neutral
   * seats included — this tooltip only concerns the classification chip). Chair / Vice Chair / a
   * real (non-excluded) LF Staff seat are called out so their (real) attendance reads with role
   * context. Empty string disables the PrimeNG tooltip.
   */
  private resolveEngagementContext(row: CommitteeMemberEngagement): string {
    if (row.voting_status === CommitteeMemberVotingStatus.EMERITUS) {
      return 'Emeritus seat — honorific status; attendance expectations do not apply';
    }
    if (isLfStaffNonVotingSeat({ role: row.role, votingStatus: row.voting_status })) {
      return 'LF Staff seat — excluded from engagement metrics; attendance expectations do not apply';
    }
    if (row.classification === 'New') {
      return `New member — scored once invited to ${COMMITTEE_ENGAGEMENT_MIN_INVITES} meetings`;
    }
    if (row.role === CommitteeMemberRole.CHAIR || row.role === CommitteeMemberRole.VICE_CHAIR || row.role === CommitteeMemberRole.LF_STAFF) {
      return `${row.role} — attended ${row.attended} of ${row.invited} invited meetings`;
    }
    return '';
  }

  private initTableRows(): Signal<CommitteeTableRow[]> {
    return computed(() => sortCommitteeTableRows(this.buildTableRows(), this.effectiveSort(), this.committee()));
  }

  private initEffectiveSort(): Signal<CommitteeMemberSort | null> {
    return computed(() => {
      const sort = this.memberSort();
      if (!sort) return null;
      if (sort.field === 'email' && this.isVisitor()) return null;
      if ((sort.field === 'role' || sort.field === 'votingStatus') && !this.committee()?.enable_voting) return null;
      return sort;
    });
  }

  private initSortIconMap(): Signal<Record<CommitteeMemberSortField, string>> {
    return computed(() => {
      const sort = this.effectiveSort();
      const active = sort?.direction === 'desc' ? 'fa-solid fa-sort-down text-blue-500' : 'fa-solid fa-sort-up text-blue-500';
      const icon = (field: CommitteeMemberSortField): string => (sort?.field === field ? active : 'fa-light fa-sort text-gray-300');
      return {
        name: icon('name'),
        email: icon('email'),
        organization: icon('organization'),
        role: icon('role'),
        votingStatus: icon('votingStatus'),
        permission: icon('permission'),
      };
    });
  }

  private initAriaSortMap(): Signal<Record<CommitteeMemberSortField, CommitteeMemberAriaSort>> {
    return computed(() => {
      const sort = this.effectiveSort();
      const active: CommitteeMemberAriaSort = sort?.direction === 'desc' ? 'descending' : 'ascending';
      const aria = (field: CommitteeMemberSortField): CommitteeMemberAriaSort => (sort?.field === field ? active : 'none');
      return {
        name: aria('name'),
        email: aria('email'),
        organization: aria('organization'),
        role: aria('role'),
        votingStatus: aria('votingStatus'),
        permission: aria('permission'),
      };
    });
  }

  private buildTableRows(): CommitteeTableRow[] {
    const toInviteRow = (invite: CommitteeInvite): CommitteeTableRow => ({ rowType: 'invite' as const, data: invite });
    const memberRows: CommitteeTableRow[] = this.filteredMembers().map((m) => ({ rowType: 'member' as const, data: m }));
    if (!this.canManageMembers()) {
      return memberRows;
    }
    if (this.activeTab() === 'pending' && this.showPendingInvites()) {
      return this.invites().map(toInviteRow);
    }
    const chip = this.memberFilterChip();
    const roleFilter = this.roleFilter();
    const searchTerm = this.searchTerm().toLowerCase();
    const filteredInviteRows: CommitteeTableRow[] = this.invites()
      .filter((invite) => {
        if (chip === 'chairs') {
          if (invite.role !== CommitteeMemberRole.CHAIR && invite.role !== CommitteeMemberRole.VICE_CHAIR) {
            return false;
          }
        } else if (chip !== 'all') {
          // voting, observers, atRisk — invites carry no voting status or engagement data
          return false;
        }
        if (roleFilter && invite.role !== roleFilter) {
          return false;
        }
        // voting-status, org and data-issue filters have no invite equivalent — hide invites when any is active
        if (this.votingStatusFilter() || this.organizationFilter() || this.dataIssueFilter()) {
          return false;
        }
        if (searchTerm && !invite.invitee_email?.toLowerCase().includes(searchTerm)) {
          return false;
        }
        return true;
      })
      .map(toInviteRow);
    return [...memberRows, ...filteredInviteRows];
  }

  private initializeInviteActionMenuItems(invite?: CommitteeInvite): MenuItem[] {
    const resendItem: MenuItem[] =
      invite && isInviteExpired(invite.expires_at)
        ? [
            {
              label: 'Resend invitation',
              icon: 'fa-light fa-paper-plane',
              disabled: !!this.resendingInviteUid() || !!this.revokingInviteUid(),
              command: () => this.resendInvite(invite),
            },
          ]
        : [];

    return [
      ...resendItem,
      {
        label: 'Revoke invitation',
        icon: 'fa-light fa-ban',
        styleClass: 'text-red-500',
        disabled: !!this.revokingInviteUid() || !!this.resendingInviteUid(),
        command: () => {
          const target = invite ?? this.selectedInvite();
          if (target) {
            this.revokeInvite(target);
          }
        },
      },
    ];
  }
}
