// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { _IdGenerator } from '@angular/cdk/a11y';
import { DatePipe, DOCUMENT, TitleCasePipe } from '@angular/common';
import { Component, computed, inject, linkedSignal, Signal, signal } from '@angular/core';
import {
  COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW,
  COMMITTEE_ENGAGEMENT_WINDOW_OPTIONS,
  GROUP_MEMBER_FILTER_PREFIX,
  GROUP_MEMBER_SORT_FIELDS,
  GROUP_MEMBER_VIEWS,
  GROUP_MEMBERS_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import {
  CommitteeMember,
  GroupListFilterChip,
  GroupInviteRow,
  GroupListToolbarView,
  GroupMemberFilterKey,
  GroupRosterRow,
  UiTabItem,
  UiTableColumn,
  UiTableSort,
} from '@lfx-one/shared/interfaces';
import { toGroupRosterRow } from '@lfx-one/shared/utils';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTabsComponent } from '@shared/uikit/tabs/tabs.component';
import { UiTableCellDirective } from '@shared/uikit/table/table-cell.directive';
import { UiTableComponent } from '@shared/uikit/table/table.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { ConfirmationService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService } from 'primeng/dynamicdialog';

import { CommitteeMembersComponent } from '../../components/committee-members/committee-members.component';
import { GroupListToolbarComponent } from '../group-list-toolbar/group-list-toolbar.component';
import { GroupInviteRowPipe, GroupRosterRowPipe } from './group-roster-row.pipe';

/**
 * Members tab of the redesigned group page: the v1 roster logic with the list toolbar, a uikit table and row menus.
 * @description Inherits data, filters, sorting, dialogs and polling from `CommitteeMembersComponent`; only the view is new.
 */
@Component({
  selector: 'lfx-group-members',
  imports: [
    DatePipe,
    TitleCasePipe,
    ConfirmDialogModule,
    GroupListToolbarComponent,
    GroupInviteRowPipe,
    GroupRosterRowPipe,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiPaginationComponent,
    UiSelectComponent,
    UiSkeletonComponent,
    UiTableCellDirective,
    UiTableComponent,
    UiTabsComponent,
    UiTooltipDirective,
  ],
  providers: [ConfirmationService, DialogService],
  templateUrl: './group-members.component.html',
  host: { class: 'flex flex-col gap-[16px]', 'data-testid': 'group-members' },
})
export class GroupMembersComponent extends CommitteeMembersComponent {
  private readonly document = inject(DOCUMENT);
  protected readonly tabsId = inject(_IdGenerator).getId('lfx-group-members-');

  protected readonly pageSize = GROUP_MEMBERS_PAGE_SIZE;
  protected readonly inviteColumns: UiTableColumn[] = [
    { key: 'email', header: 'Email' },
    { key: 'status', header: 'Status', minWidth: '180px' },
    { key: 'invited', header: 'Invited' },
    { key: 'actions', header: '', width: '48px', align: 'end' },
  ];
  protected readonly windowOptions = COMMITTEE_ENGAGEMENT_WINDOW_OPTIONS;
  /** What the search field shows; the inherited form holds the debounced copy. */
  protected readonly searchText = signal('');

  protected readonly showEngagement: Signal<boolean> = computed(() => this.engagementEnabled() && this.engagementAccessible());
  protected readonly views: Signal<GroupListToolbarView[]> = computed(() =>
    // No counts while the roster loads, so the switch never reads 0.
    this.chipConfig().map((chip) => ({ value: chip.key, label: chip.label, count: this.membersLoading() ? undefined : chip.count }))
  );
  protected readonly memberTabs: Signal<UiTabItem[]> = computed(() => [
    { value: 'all', label: 'Members', count: this.membersLoading() ? undefined : this.members().length },
    { value: 'pending', label: 'Pending', count: this.invitesLoading() ? undefined : this.invites().length },
  ]);
  protected readonly inviteRows: Signal<GroupInviteRow[]> = this.initInviteRows();
  /** The shown group's uid; a refresh of the same group doesn't change it, so pages stay put. */
  private readonly groupUid: Signal<string | undefined> = computed(() => this.committee()?.uid);
  /** Back to the first page when another group loads. */
  protected readonly invitePage = linkedSignal({ source: () => this.groupUid(), computation: () => 0 });
  protected readonly invitePageRows: Signal<GroupInviteRow[]> = computed(() => {
    const rows = this.inviteRows();
    const last = Math.max(0, Math.ceil(rows.length / this.pageSize) - 1);
    const start = Math.min(this.invitePage(), last) * this.pageSize;
    return rows.slice(start, start + this.pageSize);
  });
  protected readonly columns: Signal<UiTableColumn[]> = this.initColumns();
  protected readonly tableSort: Signal<UiTableSort | null> = computed(() => {
    const sort = this.effectiveSort();
    return sort ? { key: sort.field, direction: sort.direction } : null;
  });
  protected readonly rosterRows: Signal<GroupRosterRow[]> = this.initRosterRows();
  /** Back to the first page whenever the group, view, search, filters, period or sort change. */
  protected readonly page = linkedSignal({
    source: () => [
      this.groupUid(),
      this.memberFilterChip(),
      this.searchTerm(),
      this.roleFilter(),
      this.votingStatusFilter(),
      this.organizationFilter(),
      this.engagementWindow(),
      this.effectiveSort(),
    ],
    computation: () => 0,
  });
  protected readonly pageRows: Signal<GroupRosterRow[]> = computed(() => {
    const rows = this.rosterRows();
    const last = Math.max(0, Math.ceil(rows.length / this.pageSize) - 1);
    const start = Math.min(this.page(), last) * this.pageSize;
    return rows.slice(start, start + this.pageSize);
  });
  protected readonly filterChips: Signal<GroupListFilterChip[]> = this.initFilterChips();
  protected readonly isFiltered: Signal<boolean> = computed(
    () => this.memberFilterChip() !== 'all' || !!this.searchTerm() || !!this.roleFilter() || !!this.votingStatusFilter() || !!this.organizationFilter()
  );
  protected readonly importTooltip: Signal<string> = computed(() => (this.importSummary() ? this.importButtonLabel() : 'Import CSV'));
  protected readonly addDisabled: Signal<boolean> = computed(() => !this.membersReady() || this.membersLoading() || this.membersError());
  protected readonly importDisabled: Signal<boolean> = computed(
    () => !this.importSummary() && (this.addDisabled() || this.invitesLoading() || this.importSnapshotsLoading())
  );

  protected onView(view: string | null): void {
    const chip = GROUP_MEMBER_VIEWS.find((key) => key === view);
    if (chip) this.selectChip(chip);
  }

  protected onSearch(text: string): void {
    this.searchText.set(text);
    this.filterForm.patchValue({ search: text });
  }

  protected onSort(sort: UiTableSort | null): void {
    const field = GROUP_MEMBER_SORT_FIELDS.find((key) => key === sort?.key);
    if (!sort || !field) return;
    this.memberSort.set({ field, direction: sort.direction });
  }

  protected setFilter(key: 'role' | 'votingStatus' | 'organization', value: string | null): void {
    this.filterForm.patchValue({ [key]: value || null });
  }

  protected removeFilter(key: string): void {
    if (key === 'period') this.onEngagementWindowChange(COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW);
    else if (key === 'role' || key === 'votingStatus' || key === 'organization') this.setFilter(key, null);
  }

  protected resetFilters(): void {
    this.filterForm.patchValue({ role: null, votingStatus: null, organization: null });
    if (this.engagementWindow() !== COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW) this.onEngagementWindowChange(COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW);
  }

  protected clearAll(): void {
    this.resetFilters();
    this.onSearch('');
    this.selectChip('all');
  }

  protected sendMessage(member: CommitteeMember): void {
    if (member.email) this.document.location.href = `mailto:${member.email}`;
  }

  protected edit(member: CommitteeMember): void {
    this.selectedMember.set(member);
    this.editMember();
  }

  protected remove(member: CommitteeMember): void {
    this.selectedMember.set(member);
    this.deleteMember();
  }

  private initInviteRows(): Signal<GroupInviteRow[]> {
    return computed(() => {
      const expiry = this.inviteExpiryByUid();
      return this.invites().map((invite) => {
        const state = expiry.get(invite.uid);
        const inviter = invite.inviter?.name?.trim() || invite.inviter?.username?.trim() || '';
        return {
          uid: invite.uid,
          invite,
          email: invite.invitee_email,
          invitedBy: inviter ? `Invited by ${inviter}` : '',
          expired: !!state?.expired,
          expiryText: state?.text ?? '',
          createdAt: invite.created_at,
        };
      });
    });
  }

  private initColumns(): Signal<UiTableColumn[]> {
    return computed(() => {
      const voting = !!this.committee()?.enable_voting;
      const actions = this.canManageMembers() || !this.isVisitor();
      return [
        { key: 'name', header: 'Name', sortable: true },
        { key: 'organization', header: 'Company', sortable: true },
        ...(voting
          ? [
              { key: 'role', header: 'Role', sortable: true },
              { key: 'votingStatus', header: 'Voting Status', sortable: true, minWidth: '150px' },
            ]
          : []),
        ...(this.showEngagement()
          ? [
              { key: 'meetings', header: 'Meetings' },
              { key: 'engagement', header: 'Engagement' },
            ]
          : []),
        { key: 'permission', header: 'Permission', sortable: true },
        ...(actions ? [{ key: 'actions', header: '', width: '48px', align: 'end' as const }] : []),
      ];
    });
  }

  private initRosterRows(): Signal<GroupRosterRow[]> {
    return computed(() => {
      const committee = this.committee();
      const engagement = this.memberEngagementRows();
      const dataAvailable = this.engagementDataAvailable();
      // Invite rows stay out of the roster; pending invitations are listed apart from members.
      return this.tableRows().flatMap((row) =>
        row.rowType === 'member' ? [toGroupRosterRow(committee, row.data, engagement.get(row.data.uid), dataAvailable)] : []
      );
    });
  }

  private initFilterChips(): Signal<GroupListFilterChip[]> {
    return computed(() => {
      const chips: GroupListFilterChip[] = [];
      const add = (key: GroupMemberFilterKey, label: string | null): void => {
        if (label) chips.push({ key, prefix: GROUP_MEMBER_FILTER_PREFIX[key], label });
      };
      add('role', this.roleFilter());
      add('votingStatus', this.votingStatusFilter());
      add('organization', this.organizationFilter());
      if (this.showEngagement() && this.engagementWindow() !== COMMITTEE_ENGAGEMENT_DEFAULT_WINDOW) {
        add('period', this.windowOptions.find((option) => option.id === this.engagementWindow())?.fullLabel ?? null);
      }
      return chips;
    });
  }
}
