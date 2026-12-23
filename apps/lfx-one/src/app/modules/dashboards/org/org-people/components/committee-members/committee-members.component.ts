// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal, type Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, firstValueFrom, map, of, skip, Subject, switchMap, takeUntil, tap } from 'rxjs';

import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { PersonAvatarComponent } from '@components/person-avatar/person-avatar.component';
import { agreedUsername } from '@lfx-one/shared/utils';
import { SelectComponent } from '@components/select/select.component';
import { OrgOverviewCompanyService } from '@services/org-overview-company.service';
import { OrgEditAccessService } from '@services/org-edit-access.service';
import { OrgPeopleDirectoryStateService } from '@services/org-people-directory-state.service';
import { PersonDetailDrawerService } from '@services/person-detail-drawer.service';
import { EMPTY_ORG_PEOPLE_COMMITTEE_MEMBERS_RESPONSE, ORG_ALL_FOUNDATIONS_LABEL, votingStatusPillClass } from '@lfx-one/shared/constants';
import type {
  CommitteeMemberAssignmentVm,
  CommitteeMemberPersonGroup,
  CommitteeMemberPersonGroupVm,
  CommitteeMembersSortColumn,
  CommitteeMembersSortDirection,
  EditCommitteeRoleDialogData,
  EditCommitteeRoleSubmitEvent,
  OrgDropdownOption,
  OrgPeopleCommitteeMembersResponse,
  ReassignCommitteeRolesDialogData,
  ReassignCommitteeRolesRoleOption,
  ReassignCommitteeRolesSubmitEvent,
} from '@lfx-one/shared/interfaces';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';

import { toDrawerGovernanceSeats } from '../../helpers/governance-seats.helper';
import { CommitteeMembersService } from '../../services/committee-members.service';
import { EditCommitteeRoleModalComponent } from './components/edit-committee-role-modal.component';
import { ReassignCommitteeRolesModalComponent } from './components/reassign-committee-roles-modal.component';
import { buildPersonGroups, decoratePersonGroup } from './helpers/committee-members.helper';

/** Org Lens — People → Committee tab (spec 027). Org-wide, non-Board committee-member roster grouped by person, with filter/sort/expand (US1+US2). Reassign/Edit modals wired in US3/US4. */
@Component({
  selector: 'lfx-org-people-committee-members',
  standalone: true,
  imports: [
    DecimalPipe,
    ReactiveFormsModule,
    InputTextComponent,
    SelectComponent,
    SkeletonModule,
    EmptyStateComponent,
    PersonAvatarComponent,
    ToastModule,
    TooltipModule,
  ],
  providers: [MessageService, DialogService],
  templateUrl: './committee-members.component.html',
})
export class CommitteeMembersComponent {
  // The company on screen: the selected account, or a CDP company (`/company/{CDP id}/people`, lfx-self-serve#2092).
  private readonly lensCompany = inject(OrgOverviewCompanyService);
  private readonly dataService = inject(CommitteeMembersService);
  private readonly orgEditAccess = inject(OrgEditAccessService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly drawer = inject(PersonDetailDrawerService);
  private readonly directory = inject(OrgPeopleDirectoryStateService);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly tableSkeletonRows: readonly number[] = [0, 1, 2, 3, 4, 5];
  protected readonly statSkeletonLabels: readonly string[] = ['Individuals', 'Committees', 'Foundations with committee members'];
  protected readonly editDisabledTooltip = 'Only admins can edit. To view a list of admins, visit the Access page.';

  protected readonly filterForm = new FormGroup({
    search: new FormControl<string>('', { nonNullable: true }),
    foundation: new FormControl<string>('', { nonNullable: true }),
    committee: new FormControl<string>('', { nonNullable: true }),
  });

  // WritableSignals first (grouped per component-organization convention).
  protected readonly sortColumn = signal<CommitteeMembersSortColumn>('name');
  protected readonly sortDirection = signal<CommitteeMembersSortDirection>(1);
  protected readonly expansion = signal<Record<string, boolean>>({});
  protected readonly retryTrigger = signal<number>(0);
  private readonly loadingState = signal<boolean>(true);
  private readonly fetchErrorState = signal<boolean>(false);

  protected readonly isLoading = this.loadingState.asReadonly();
  protected readonly fetchError = this.fetchErrorState.asReadonly();

  // Mirror the reactive form into a signal so computeds re-run on input (FormGroup.value is not a signal).
  private readonly filterValues = toSignal(this.filterForm.valueChanges.pipe(debounceTime(150)), {
    initialValue: this.filterForm.getRawValue(),
  });

  // Scoped on the org account id (SFID); gated on `!!uid` so the skeleton holds until the org-selector populates it.
  private readonly orgUid$ = toObservable(this.lensCompany.company).pipe(
    map((company) => company.lensKey),
    distinctUntilChanged()
  );

  protected readonly response: Signal<OrgPeopleCommitteeMembersResponse> = this.initResponse();

  protected readonly stats = computed(() => this.response().stats);

  protected readonly groupedPeople: Signal<CommitteeMemberPersonGroup[]> = computed(() => buildPersonGroups(this.response().assignments));
  protected readonly foundationOptions: Signal<OrgDropdownOption[]> = computed(() => this.initFoundationOptions());
  protected readonly committeeOptions: Signal<OrgDropdownOption[]> = computed(() => this.initCommitteeOptions());
  protected readonly filteredGroups: Signal<CommitteeMemberPersonGroup[]> = computed(() => this.initFilteredGroups());
  protected readonly sortedGroups: Signal<CommitteeMemberPersonGroup[]> = computed(() => this.initSortedGroups());
  protected readonly decoratedGroups: Signal<CommitteeMemberPersonGroupVm[]> = computed(() => this.initDecoratedGroups());

  protected readonly isFiltering = computed(() => this.initIsFiltering());

  // Edit gate (UX, #3136): roster editor or authorizer `writer`. The seat reassignment write is
  // gateway-enforced against `b2b_org#writer` (see `org-lens-board-committee.service.ts`), so this mirrors it.
  // A CDP company's seats are read from the warehouse and never editable here: no edit control or explanation shows.
  protected readonly isCdp = this.lensCompany.isCdp;
  protected readonly canEdit = computed(() => !this.isCdp() && this.orgEditAccess.canEditSelected());

  protected readonly ariaSortMap = computed(() => this.initAriaSortMap());
  protected readonly sortIconMap = computed(() => this.initSortIconMap());

  // Cancels in-flight reads + (US3/US4) closes any open dialog when the user switches account mid-flight.
  private readonly accountCancel$ = new Subject<void>();

  public constructor() {
    this.orgUid$.pipe(skip(1), takeUntilDestroyed()).subscribe(() => {
      this.accountCancel$.next();
      this.resetAllState();
    });

    // Cascade reset (FR-006): clear the committee selection when the foundation filter changes so a
    // stale value can't render a blank <p-select> + a misleading "no matches" state.
    this.filterForm.controls.foundation.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe(() => {
      if (this.filterForm.controls.committee.value) {
        this.filterForm.controls.committee.setValue('');
      }
    });
  }

  protected onSort(column: CommitteeMembersSortColumn): void {
    if (this.sortColumn() === column) {
      this.sortDirection.update((d) => (d === 1 ? -1 : 1));
      return;
    }
    this.sortColumn.set(column);
    // Numeric columns default to descending (most-active first); the name column to ascending.
    this.sortDirection.set(column === 'name' ? 1 : -1);
  }

  protected toggleExpansion(email: string): void {
    this.expansion.update((state) => {
      const next = { ...state };
      if (next[email]) delete next[email];
      else next[email] = true;
      return next;
    });
  }

  protected onRowKeydown(event: KeyboardEvent, email: string): void {
    if (event.target !== event.currentTarget) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    this.toggleExpansion(email);
  }

  protected onPersonClick(group: CommitteeMemberPersonGroupVm, event: Event): void {
    event.stopPropagation();
    // Email-keyed groups may span people: the username is a lookup key only when every seat carries the same one.
    const username = agreedUsername(group.assignments.map((a) => a.person.username));
    this.drawer.open({
      name: group.displayName,
      title: group.jobTitle,
      initials: group.initials,
      avatarColorClass: 'bg-purple-500',
      defaultTab: 'governance',
      governanceSeats: toDrawerGovernanceSeats(group.assignments),
      username,
      // A CDP company's seats carry the person key (and no email), so the drawer reads that person's activity by it.
      ...(group.assignments[0]?.person.personKey ? { personKey: group.assignments[0].person.personKey } : {}),
    });
  }

  protected retry(): void {
    this.retryTrigger.update((v) => v + 1);
  }

  // Main-row Reassign pencil (US3) — opens the bulk modal scoped to one person's Membership-Entitlement seats.
  protected onMainPencilClick(group: CommitteeMemberPersonGroupVm, event: Event): void {
    event.stopPropagation();
    if (!this.canEdit() || group.editableCount === 0) return;
    const orgUid = this.lensCompany.company().lensKey;
    if (!orgUid) return;

    const roles: ReassignCommitteeRolesRoleOption[] = group.assignments
      .filter((a) => a.isOrgEditable)
      .map((a) => ({
        key: a.memberUid,
        memberUid: a.memberUid,
        committeeUid: a.committeeUid,
        committeeName: a.committeeName,
        foundationName: a.foundationName,
        votingStatus: a.votingStatus,
        votingStatusPillClass: votingStatusPillClass(a.votingStatus),
      }));
    if (roles.length === 0) return;

    // `group.email` is the grouping key and falls back to a seat `memberUid` when the upstream email is
    // blank — never pass it as the contact email. Source the person's real email from the assignments so
    // the modal's duplicate/self-selection guard + typeahead exclusion compare against an actual address.
    const currentEmail = group.assignments.find((a) => a.person.email)?.person.email ?? '';

    const ref = this.dialogService.open(ReassignCommitteeRolesModalComponent, {
      width: '600px',
      modal: true,
      closable: true,
      dismissableMask: true,
      showHeader: false,
      data: {
        person: {
          fullName: group.displayName,
          email: currentEmail,
          initials: group.initials,
          username: agreedUsername(group.assignments.map((a) => a.person.username)),
        },
        roles,
        orgUid,
        submit: (intent) => this.performBulkReassign(intent, orgUid),
      } satisfies ReassignCommitteeRolesDialogData,
    }) as DynamicDialogRef;

    this.wireDialogToAccountChange(ref);
  }

  // Sub-row Edit pencil (US4) — opens the single-seat modal scoped to one Membership-Entitlement seat.
  protected onSubRowPencilClick(assignment: CommitteeMemberAssignmentVm, event: Event): void {
    event.stopPropagation();
    if (!this.canEdit() || !assignment.isOrgEditable) return;
    const orgUid = this.lensCompany.company().lensKey;
    if (!orgUid) return;

    const ref = this.dialogService.open(EditCommitteeRoleModalComponent, {
      width: '560px',
      modal: true,
      closable: true,
      dismissableMask: true,
      showHeader: false,
      data: {
        assignment,
        orgUid,
        submit: (intent) => this.performSingleReassign(intent, orgUid),
      } satisfies EditCommitteeRoleDialogData,
    }) as DynamicDialogRef;

    this.wireDialogToAccountChange(ref);
  }

  // Fan out one PUT per seat, then refresh: full failure throws (modal stays open with the inline error);
  // partial success resolves with a warning toast (re-PATCHing succeeded seats would 404 on a gone seat).
  private async performBulkReassign(intent: ReassignCommitteeRolesSubmitEvent, orgUid: string): Promise<void> {
    const ops = intent.selected.map((role) =>
      firstValueFrom(
        this.dataService.reassignSeat(orgUid, role.memberUid, {
          committeeUid: role.committeeUid,
          firstName: intent.newPerson.firstName,
          lastName: intent.newPerson.lastName,
          email: intent.newPerson.email,
        })
      )
    );

    const results = await Promise.allSettled(ops);
    if (results.some((r) => r.status === 'fulfilled')) {
      this.directory.invalidate(orgUid);
    }
    this.retry();

    const total = intent.selected.length;
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failures.length === 0) {
      this.messageService.add({
        key: 'org-people-committee-toast-success',
        severity: 'success',
        summary: 'Committee roles reassigned',
        detail: `${total} ${total === 1 ? 'role was' : 'roles were'} reassigned.`,
        life: 3000,
      });
      return;
    }

    const succeeded = total - failures.length;
    if (succeeded === 0) {
      throw new Error(this.cleanErrorMessage(failures[0].reason));
    }
    this.messageService.add({
      key: 'org-people-committee-toast-success',
      severity: 'warn',
      summary: 'Some reassignments did not succeed',
      detail: `${succeeded} of ${total} succeeded. Reopen this dialog to retry the remaining ${total - succeeded}.`,
      life: 6000,
    });
  }

  // Single PUT; refresh after; re-throw the cleaned message so the modal can surface an inline retry.
  private async performSingleReassign(intent: EditCommitteeRoleSubmitEvent, orgUid: string): Promise<void> {
    try {
      await firstValueFrom(
        this.dataService.reassignSeat(orgUid, intent.memberUid, {
          committeeUid: intent.committeeUid,
          firstName: intent.newPerson.firstName,
          lastName: intent.newPerson.lastName,
          email: intent.newPerson.email,
        })
      );
    } catch (err) {
      throw new Error(this.cleanErrorMessage(err));
    }
    this.messageService.add({
      key: 'org-people-committee-toast-success',
      severity: 'success',
      summary: 'Committee role updated',
      life: 3000,
    });
    this.directory.invalidate(orgUid);
    this.retry();
  }

  // Closes the dialog if the user switches account before confirming — prevents cross-org writes.
  private wireDialogToAccountChange(ref: DynamicDialogRef): void {
    this.accountCancel$.pipe(takeUntil(ref.onClose), takeUntilDestroyed(this.destroyRef)).subscribe(() => ref.close(null));
  }

  private cleanErrorMessage(err: unknown): string {
    // The BFF returns either `{ error: { message } }` (validation) or `{ error: string }`
    // (MicroserviceError/BaseApiError) — tolerate both so the server detail survives to the toast.
    const inner = (err as { error?: { error?: unknown } })?.error?.error;
    if (typeof inner === 'string' && inner.trim()) {
      return inner;
    }
    if (inner && typeof inner === 'object' && typeof (inner as { message?: unknown }).message === 'string' && (inner as { message: string }).message.trim()) {
      return (inner as { message: string }).message;
    }
    return 'Could not save changes. Please try again.';
  }

  private initResponse(): Signal<OrgPeopleCommitteeMembersResponse> {
    return toSignal(
      combineLatest([this.orgUid$, toObservable(this.retryTrigger)]).pipe(
        tap(() => {
          this.loadingState.set(true);
          this.fetchErrorState.set(false);
        }),
        switchMap(([orgUid]) => {
          if (!orgUid || !isPlatformBrowser(this.platformId)) {
            // Hold the skeleton until the org selector populates a uid — flipping loadingState to false here
            // would briefly render the empty state on mount before account-context emits the real uid.
            // Server render fetches nothing either; the browser loads after hydration. The org drain has
            // not been observed holding SSR in prod, but the cause is not established, so this is guarded
            // like org-groups (#2063).
            return of(EMPTY_ORG_PEOPLE_COMMITTEE_MEMBERS_RESPONSE);
          }
          return this.dataService.getCommitteeMembers(orgUid).pipe(
            tap(() => this.loadingState.set(false)),
            catchError(() => {
              this.fetchErrorState.set(true);
              this.loadingState.set(false);
              return of(EMPTY_ORG_PEOPLE_COMMITTEE_MEMBERS_RESPONSE);
            })
          );
        })
      ),
      { initialValue: EMPTY_ORG_PEOPLE_COMMITTEE_MEMBERS_RESPONSE }
    );
  }

  private initFoundationOptions(): OrgDropdownOption[] {
    const labels = [
      ...new Set(
        this.response()
          .assignments.map((a) => a.foundationName)
          .filter(Boolean)
      ),
    ].sort((a, b) => a.localeCompare(b));
    return [{ label: ORG_ALL_FOUNDATIONS_LABEL, value: '' }, ...labels.map((l) => ({ label: l, value: l }))];
  }

  private initCommitteeOptions(): OrgDropdownOption[] {
    const foundation = this.filterValues().foundation ?? '';
    const scoped = foundation ? this.response().assignments.filter((a) => a.foundationName === foundation) : this.response().assignments;
    const labels = [...new Set(scoped.map((a) => a.committeeName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return [{ label: 'All Committees', value: '' }, ...labels.map((l) => ({ label: l, value: l }))];
  }

  private initIsFiltering(): boolean {
    const v = this.filterValues();
    return (v.search ?? '').trim().length > 0 || !!(v.foundation ?? '') || !!(v.committee ?? '');
  }

  private initFilteredGroups(): CommitteeMemberPersonGroup[] {
    const v = this.filterValues();
    const q = (v.search ?? '').trim().toLowerCase();
    const foundation = v.foundation ?? '';
    const committee = v.committee ?? '';

    return this.groupedPeople().filter((group) => {
      if (foundation && !group.assignments.some((a) => a.foundationName === foundation)) return false;
      if (committee && !group.assignments.some((a) => a.committeeName === committee)) return false;
      if (q && !this.groupSearchText(group).includes(q)) return false;
      return true;
    });
  }

  /** FR-005: case-insensitive search over name, job title, email, foundation, committee, role, voting, appointed-by. */
  private groupSearchText(group: CommitteeMemberPersonGroup): string {
    const parts: (string | null | undefined)[] = [group.displayName, group.jobTitle, group.email];
    for (const a of group.assignments) {
      parts.push(a.foundationName, a.committeeName, a.role, a.votingStatus, a.appointedBy);
    }
    return parts
      .filter((p): p is string => Boolean(p))
      .join(' ')
      .toLowerCase();
  }

  private initSortedGroups(): CommitteeMemberPersonGroup[] {
    const col = this.sortColumn();
    const dir = this.sortDirection();
    const copy = [...this.filteredGroups()];
    copy.sort((a, b) => {
      if (col === 'foundations') {
        const cmp = (a.foundationLabels.length - b.foundationLabels.length) * dir;
        return cmp !== 0 ? cmp : a.displayName.localeCompare(b.displayName);
      }
      if (col === 'committees') {
        const cmp = (a.committeeCount - b.committeeCount) * dir;
        return cmp !== 0 ? cmp : a.displayName.localeCompare(b.displayName);
      }
      return a.displayName.localeCompare(b.displayName) * dir;
    });
    return copy;
  }

  private initDecoratedGroups(): CommitteeMemberPersonGroupVm[] {
    const opts = { canEdit: this.canEdit(), editDisabledTooltip: this.editDisabledTooltip };
    return this.sortedGroups().map((g) => decoratePersonGroup(g, opts));
  }

  private initAriaSortMap(): Record<CommitteeMembersSortColumn, 'ascending' | 'descending' | 'none'> {
    const active = this.sortColumn();
    const direction: 'ascending' | 'descending' = this.sortDirection() === 1 ? 'ascending' : 'descending';
    return {
      name: active === 'name' ? direction : 'none',
      foundations: active === 'foundations' ? direction : 'none',
      committees: active === 'committees' ? direction : 'none',
    };
  }

  private initSortIconMap(): Record<CommitteeMembersSortColumn, string> {
    const active = this.sortColumn();
    const activeIcon = this.sortDirection() === 1 ? 'fa-light fa-sort-up' : 'fa-light fa-sort-down';
    const iconFor = (col: CommitteeMembersSortColumn): string => (active === col ? activeIcon : 'fa-light fa-sort');
    return {
      name: iconFor('name'),
      foundations: iconFor('foundations'),
      committees: iconFor('committees'),
    };
  }

  private resetAllState(): void {
    this.filterForm.reset({ search: '', foundation: '', committee: '' });
    this.sortColumn.set('name');
    this.sortDirection.set(1);
    this.expansion.set({});
  }
}
