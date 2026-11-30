// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgClass } from '@angular/common';
import { HttpParams } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, OnInit, output, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { AvatarComponent } from '@components/avatar/avatar.component';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { FullNamePipe } from '@pipes/full-name.pipe';
import { COMMITTEE_LABEL, COMMITTEE_MEMBER_DATA_ISSUES_FLAG, NO_VOTING_STATUS_LABEL } from '@lfx-one/shared/constants';
import { CommitteeMemberVotingStatus } from '@lfx-one/shared/enums';
import {
  Committee,
  CommitteeInvite,
  CommitteeMember,
  CommitteeMemberState,
  CommitteeMemberWithState,
  CreateCommitteeInviteRequest,
  CreateCommitteeMemberRequest,
  MemberPendingChanges,
  MemberImportDialogData,
  SucceededMemberOperations,
  StagedCommitteeMemberRequest,
} from '@lfx-one/shared/interfaces';
import { buildSelfMemberRequest, generateTempId, getStagedMemberDataIssues, selfMemberNeedsDetails } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService, DynamicDialogModule, DynamicDialogRef } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';
import { catchError, finalize, of, take, tap } from 'rxjs';

import { AddMemberDialogComponent } from '../add-member-dialog/add-member-dialog.component';
import { ImportMembersDialogComponent } from '../import-members-dialog/import-members-dialog.component';
import { MemberFormComponent } from '../member-form/member-form.component';

@Component({
  selector: 'lfx-committee-members-manager',
  imports: [
    NgClass,
    ReactiveFormsModule,
    AvatarComponent,
    ButtonComponent,
    CardComponent,
    FullNamePipe,
    InputTextComponent,
    SelectComponent,
    ConfirmDialogModule,
    DynamicDialogModule,
    TooltipModule,
  ],
  providers: [ConfirmationService, DialogService],
  templateUrl: './committee-members-manager.component.html',
})
export class CommitteeMembersManagerComponent implements OnInit {
  // Injected services
  private readonly committeeService = inject(CommitteeService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly userService = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly featureFlagService = inject(FeatureFlagService);
  // Feature flag: member data-issue list in the Edit Member dialog (ops#2098), same gate as the Members tab.
  private readonly dataIssuesEnabled = this.featureFlagService.getBooleanFlag(COMMITTEE_MEMBER_DATA_ISSUES_FLAG, false);

  // Input signals
  public committeeId = input.required<string | null>();
  public memberUpdates = input<MemberPendingChanges>({ toAdd: [], toUpdate: [], toDelete: [], toInvite: [] });
  /**
   * uids of members whose delete failed on the most recent flush, owned by the parent
   * (`committee-manage`) so the failure survives this component remounting when the PrimeNG step
   * panel destroys/recreates it on navigation away from and back to step 4 — otherwise the
   * "Failed to remove" row silently vanishes on return (GH-1608 review).
   */
  public failedDeleteUids = input<string[]>([]);
  /**
   * Live Step 3 draft values for the org-required flags. In edit mode these can differ from the
   * persisted `committee()` snapshot until the wizard is submitted — overridden onto it before
   * opening the invite dialog so org validation reflects what Done/Update is about to save, not
   * what's currently on the server (LFXV2-2606 review).
   */
  public organizationRequirements = input<Pick<Committee, 'enable_voting' | 'business_email_required'> | null>(null);
  /**
   * True while the parent is flushing staged changes (Done/Update). flushMemberUpdates() snapshots
   * memberUpdates() once and fires requests from it — any mutation made here after that snapshot
   * (removing a pending invite, staging a new one, editing/deleting a member) wouldn't affect the
   * in-flight batch and would be silently lost once the parent navigates away on success. Disables
   * every mutating action below for the duration (LFXV2-2606 review).
   */
  public submitting = input<boolean>(false);
  /** Whether this is rendered from the edit-mode "Update" flow rather than the create wizard — only affects copy. */
  public isEditMode = input<boolean>(false);

  // Output events for two-way binding
  public readonly memberUpdatesChange = output<MemberPendingChanges>();
  public readonly done = output<void>();

  // UI labels
  public readonly committeeLabel = COMMITTEE_LABEL.singular;
  // Neutral label for legacy members with no recorded voting status (GH-1831).
  public readonly noVotingStatusLabel = NO_VOTING_STATUS_LABEL;
  // Voting badges render only for voting-enabled groups — the live Step 3 draft overrides the
  // persisted snapshot, mirroring the effective-committee overlay in openCollectInviteDialog().
  public readonly votingEnabled = computed(() => this.organizationRequirements()?.enable_voting ?? this.committee()?.enable_voting ?? false);

  // Writable signals for state management
  public membersWithState: WritableSignal<CommitteeMemberWithState[]> = signal([]);
  public loading: WritableSignal<boolean> = signal(true);
  public committeeLoading: WritableSignal<boolean> = signal(true);
  public searchTerm = signal<string>('');
  public statusFilter = signal<string | null>(null);

  // "Finished loading" isn't "loaded successfully" — both fetches below swallow their errors into
  // an empty fallback, so a failure alone wouldn't otherwise keep the invite action disabled.
  public readonly membersLoadFailed = signal(false);
  public readonly committeeLoadFailed = signal(false);

  // Committee data
  public committee = signal<Committee | null>(null);

  // Bulk email invites staged in the wizard, deduped by normalized email. These are collected
  // client-side and flushed by the wizard on completion (POST /invites) — never sent immediately,
  // so cancelling the wizard sends nothing (LFXV2-2606). Surfaced as a "Pending invitations" list.
  // Hydrated from the input in ngOnInit (not here) — signal inputs apply after field
  // initializers run, so reading memberUpdates() at this point would only ever see its default.
  public readonly pendingInvites = signal<CreateCommitteeInviteRequest[]>([]);

  // In-flight guard so rapid clicks on "Invite by email" don't stack overlapping dialogs.
  private readonly loadingInvites = signal(false);
  private readonly loadingImportInvites = signal(false);
  // Add myself checks the user's pending invitations first; its button spins meanwhile.
  public readonly loadingSelfInvites = signal(false);
  private readonly importInvites = signal<MemberPendingChanges['importInvites']>(undefined);

  // Simple computed signals
  // Members in state 'deleted' stay in membersWithState (so emitMemberUpdates() keeps re-queuing
  // the delete on the next flush) but must remain visible when their delete failed — otherwise a
  // failed delete silently vanishes from the roster (GH-1608). Sourced from the failedDeleteUids
  // input rather than local state so the failure survives this component remounting.
  public readonly visibleMembers = computed(() => {
    const failedDeletes = new Set(this.failedDeleteUids());
    return this.membersWithState().filter((m) => m.state !== 'deleted' || failedDeletes.has(m.uid));
  });
  public readonly memberCount = computed(() => this.visibleMembers().length);
  public readonly votingCount = computed(() => this.visibleMembers().filter((m) => this.isVotingMember(m)).length);
  /** Gates every action that stages/mutates member or invite state — load-in-progress, load-failed, or an active flush. */
  public readonly mutationsDisabled = computed(
    () =>
      this.loading() ||
      this.committeeLoading() ||
      this.membersLoadFailed() ||
      this.committeeLoadFailed() ||
      this.submitting() ||
      this.loadingImportInvites() ||
      this.loadingSelfInvites()
  );

  // The signed-in user as a member request for "Add myself" — null without a session email.
  public readonly selfMemberRequest = computed(() => buildSelfMemberRequest(this.userService.user()));

  // Complex computed signals (using private initializers)
  public readonly filteredMembers = this.initFilteredMembers();
  public readonly canAddSelf = this.initCanAddSelf();
  private readonly importedInviteUidsByEmail = this.initImportedInviteUidsByEmail();

  // Form instances
  public searchForm: FormGroup;

  // Static configuration
  public statusOptions = [
    { label: 'All Members', value: null },
    { label: 'Voting Only', value: 'voting' },
    { label: 'Non-Voting', value: 'non-voting' },
  ];

  public constructor() {
    this.searchForm = new FormGroup({
      search: new FormControl(''),
      status: new FormControl(null),
    });

    // Subscribe to form changes and update signals
    this.searchForm
      .get('search')
      ?.valueChanges.pipe(takeUntilDestroyed())
      .subscribe((value) => {
        this.searchTerm.set(value || '');
      });

    this.searchForm
      .get('status')
      ?.valueChanges.pipe(takeUntilDestroyed())
      .subscribe((value) => {
        this.statusFilter.set(value);
      });
  }

  public ngOnInit(): void {
    // Rehydrate from the parent-bound input now that it's applied (see the field comment above).
    this.pendingInvites.set(this.memberUpdates().toInvite);
    this.importInvites.set(this.memberUpdates().importInvites);

    this.initializeMembers();
    this.loadCommittee();
  }

  public openInviteByEmailDialog(): void {
    if (this.loadingInvites()) {
      return;
    }

    const committeeId = this.committeeId();
    if (!committeeId) {
      // Fresh group (create mode) has no server-side invites yet — nothing to dedupe against.
      this.openCollectInviteDialog([]);
      return;
    }

    this.loadingInvites.set(true);

    this.committeeService
      .getCommitteeInvites(committeeId)
      .pipe(
        take(1),
        finalize(() => this.loadingInvites.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (invites) => {
          // Only pending invites should block re-inviting — accepted invitees are already members,
          // and declined/revoked ones must be re-invitable. Matches committee-view.component.ts.
          const pending = invites.filter((invite) => (invite.status ?? '').toLowerCase() === 'pending');
          this.openCollectInviteDialog(pending);
        },
        // Falling back to "no existing invites" on failure would silently defeat the dedupe
        // guarantee (a staged invite could duplicate an already-pending one) — abort instead.
        error: (error) => {
          console.error('Failed to load existing invites for dedupe:', error);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Open Invite Dialog',
            detail: 'Could not load existing invites. Please try again.',
            life: 6000,
          });
        },
      });
  }

  /** Remove a staged (not-yet-sent) invite from the pending list. */
  public removePendingInvite(email: string): void {
    this.pendingInvites.update((current) => current.filter((invite) => invite.invitee_email !== email));
    this.emitMemberUpdates();
  }

  /**
   * Collect CSV members into the same pending state as Add with details; only Done (create wizard)
   * or Update Group (edit wizard) writes them. The create wizard reaches this step only after the
   * group exists, so both flows have a resolved group to validate and dedupe against.
   */
  public openImportMembersDialog(): void {
    const committee = this.committee();
    const committeeId = this.committeeId();
    // The route identifier can be a vanity slug; pin its resolved UUID separately for API calls.
    const committeeUid = committee?.uid;
    if (!committeeId || !committeeUid || this.mutationsDisabled()) {
      return;
    }
    if (committeeId !== committeeUid && committee?.sso_group_name?.toLowerCase() !== committeeId.toLowerCase()) {
      return;
    }
    this.loadingImportInvites.set(true);
    this.committeeService
      .getCommitteeInvites(committeeUid, new HttpParams().set('require_complete', 'true'))
      .pipe(
        take(1),
        finalize(() => this.loadingImportInvites.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (invites) => {
          this.loadingImportInvites.set(false);
          this.openCollectImportDialog(committeeId, committeeUid, invites);
        },
        error: (error: { status?: number }) => {
          console.error('Failed to load invitations for CSV import', { status: error.status });
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Open Import Dialog',
            detail: 'Could not load existing invitations. Please try again.',
            life: 6000,
          });
        },
      });
  }

  /**
   * `prefill` is the signed-in user from addMyself(). When the submitted email is still theirs, the
   * result is staged like the one-click add: silent, and revoking `selfInviteUids` once created.
   */
  public openAddMemberDialog(prefill?: Pick<CreateCommitteeMemberRequest, 'email' | 'first_name' | 'last_name'>, selfInviteUids: string[] = []): void {
    // Overlay the live Step 3 draft so the form requires what Done/Update is about to save,
    // matching openCollectInviteDialog() (see the organizationRequirements input).
    const committee = this.committee();
    const orgOverrides = this.organizationRequirements();
    const effectiveCommittee = committee && orgOverrides ? { ...committee, ...orgOverrides } : committee;

    const dialogRef = this.dialogService.open(MemberFormComponent, {
      header: 'Add Member',
      width: '700px',
      modal: true,
      closable: true,
      data: {
        isEditing: false,
        wizardMode: true, // Don't call API, return data instead
        committee: effectiveCommittee,
        prefill,
      },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1)).subscribe((result: CreateCommitteeMemberRequest | undefined) => {
      if (!result) {
        return;
      }
      const isSelf = !!prefill && result.email.trim().toLowerCase() === prefill.email.trim().toLowerCase();
      this.handleAddMemberResult(isSelf ? this.toSelfStagedRequest(result, selfInviteUids) : result);
    });
  }

  /**
   * Stages the signed-in user as a new member in one click. When the group or the user's profile
   * needs more than a name and email (voting, a business email, or a missing name), opens Add with
   * details prefilled instead, since the member form requires those fields. The member is created
   * with skipNotification, so the user gets no email about adding themselves, and any invitation
   * still pending for them on a saved group is revoked once they're created, as CSV import does (#6117).
   */
  public addMyself(): void {
    const request = this.selfMemberRequest();
    if (this.mutationsDisabled() || !this.canAddSelf() || !request) {
      return;
    }

    const committeeId = this.committeeId();
    const committeeUid = this.committee()?.uid;
    if (!committeeId || !committeeUid) {
      // No saved group yet, so no invitation to the user can exist.
      this.stageSelf(request, []);
      return;
    }

    this.loadingSelfInvites.set(true);
    this.committeeService
      .getCommitteeInvites(committeeUid, new HttpParams().set('require_complete', 'true'))
      .pipe(
        take(1),
        finalize(() => this.loadingSelfInvites.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (invites) => {
          this.loadingSelfInvites.set(false);
          if (this.mutationsDisabled() || !this.canAddSelf() || this.committeeId() !== committeeId || this.committee()?.uid !== committeeUid) {
            return;
          }
          const email = request.email.toLowerCase();
          const inviteUids = invites
            .filter((invite) => (invite.status ?? '').toLowerCase() === 'pending' && (invite.invitee_email ?? '').trim().toLowerCase() === email)
            .map((invite) => invite.uid);
          this.stageSelf(request, inviteUids);
        },
        // Staging without the check could leave a pending invitation next to the new membership.
        error: (error: { status?: number }) => {
          console.error('Failed to load invitations for Add myself', { status: error.status });
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Add You',
            detail: 'Could not check your existing invitations. Please try again.',
            life: 6000,
          });
        },
      });
  }

  public openEditMemberDialog(member: CommitteeMemberWithState): void {
    // Validate edits against the same live settings as additions, not the persisted snapshot.
    const committee = this.committee();
    const orgOverrides = this.organizationRequirements();
    const effectiveCommittee = committee && orgOverrides ? { ...committee, ...orgOverrides } : committee;

    const dialogRef = this.dialogService.open(MemberFormComponent, {
      header: 'Edit Member',
      width: '700px',
      modal: true,
      closable: true,
      data: {
        isEditing: true,
        wizardMode: true, // Don't call API, return data instead
        member: member,
        committee: effectiveCommittee,
        dataIssuesEnabled: this.dataIssuesEnabled(),
      },
    }) as DynamicDialogRef;

    dialogRef.onClose.pipe(take(1)).subscribe((result: CreateCommitteeMemberRequest | undefined) => {
      if (result) {
        this.handleEditMemberResult(member, result);
      }
    });
  }

  public handleMemberUpdate(updateData: { id: string; data: CommitteeMember }): void {
    this.membersWithState.update((members) =>
      members.map((m) => {
        if (m.uid === updateData.id || m.tempId === updateData.id) {
          const sameEmail = m.email.trim().toLowerCase() === updateData.data.email.trim().toLowerCase();
          return {
            ...updateData.data,
            state: m.state === 'existing' ? ('modified' as CommitteeMemberState) : m.state,
            originalData: m.originalData,
            tempId: m.tempId,
            createOptions: m.isSelfAddition && !sameEmail ? undefined : m.createOptions,
            isSelfAddition: m.isSelfAddition && sameEmail ? true : undefined,
            pendingInviteUids: sameEmail ? m.pendingInviteUids : undefined,
            importSource: m.importSource,
          } as CommitteeMemberWithState;
        }
        return m;
      })
    );

    this.emitMemberUpdates();
  }

  public handleMemberDelete(id: string): void {
    this.confirmationService.confirm({
      message: 'Are you sure you want to remove this member from the group?',
      header: 'Remove Member',
      icon: 'fa-light fa-triangle-exclamation',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm',
      accept: () => {
        this.membersWithState.update(
          (members) =>
            members
              .map((m) => {
                if (m.uid === id || m.tempId === id) {
                  if (m.state === 'new') {
                    // For new members, remove completely
                    return null;
                  }
                  // For existing members, mark as deleted
                  return { ...m, state: 'deleted' as CommitteeMemberState };
                }
                return m;
              })
              .filter(Boolean) as CommitteeMemberWithState[]
        );

        this.emitMemberUpdates();
      },
    });
  }

  public onSendMessage(member: CommitteeMemberWithState): void {
    if (member?.email) {
      window.open(`mailto:${member.email}`, '_blank');
    }
  }

  /**
   * Drops successfully-flushed items from local state after a partial flush failure, so a retry
   * only resubmits what actually failed instead of re-creating/re-inviting/re-deleting items that
   * already landed server-side. Failed items are left untouched — still staged, visible, and
   * editable (GH-1608).
   */
  public pruneSucceeded(succeeded: SucceededMemberOperations): void {
    this.membersWithState.update((members) =>
      members
        .filter((m) => m.state !== 'deleted' || !succeeded.deletedUids.has(m.uid))
        .map((m) => {
          if (m.state === 'new') {
            const createdMember = succeeded.addedMembers.get((m.email ?? '').trim().toLowerCase());
            return createdMember ? this.createMemberWithState(createdMember, 'existing') : m;
          }
          if (m.state === 'modified' && succeeded.updatedUids.has(m.uid)) {
            return this.createMemberWithState(m, 'existing');
          }
          return m;
        })
    );

    this.pendingInvites.update((current) => current.filter((invite) => !succeeded.invitedEmails.has((invite.invitee_email ?? '').trim().toLowerCase())));

    this.emitMemberUpdates();
  }

  private openCollectImportDialog(committeeId: string, committeeUid: string, invites: CommitteeInvite[]): void {
    const committee = this.committee();
    if (committee?.uid !== committeeUid || this.committeeId() !== committeeId || this.mutationsDisabled()) {
      return;
    }
    const data: MemberImportDialogData = {
      committee: { ...committee, ...this.organizationRequirements() },
      existingMembers: this.membersWithState(),
      existingInvites: invites,
      collectOnly: true,
    };
    const dialogRef = this.dialogService.open(ImportMembersDialogComponent, {
      header: 'Import Members',
      width: '960px',
      breakpoints: { '1024px': '95vw' },
      modal: true,
      closable: false,
      closeOnEscape: false,
      dismissableMask: false,
      data,
    });
    dialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((members: StagedCommitteeMemberRequest[] | undefined) => {
      if (!members?.length || this.mutationsDisabled() || this.committeeId() !== committeeId || this.committee()?.uid !== committeeUid) {
        return;
      }
      this.importInvites.set(
        invites
          .filter((invite) => (invite.status ?? '').toLowerCase() === 'pending')
          .map(({ uid, invitee_email: inviteeEmail }) => ({ uid, invitee_email: inviteeEmail }))
      );
      const seen = new Set(this.membersWithState().map((member) => (member.email ?? '').trim().toLowerCase()));
      const additions: CommitteeMemberWithState[] = [];
      for (const member of members) {
        const email = member.email.trim().toLowerCase();
        if (!seen.has(email)) {
          seen.add(email);
          additions.push(this.createPendingMember({ ...member, email }));
        }
      }
      if (additions.length > 0) {
        this.membersWithState.update((current) => [...current, ...additions]);
        this.emitMemberUpdates();
      }
    });
  }

  private openCollectInviteDialog(serverInvites: CommitteeInvite[]): void {
    // Dedupe the dialog against both already-sent invites (edit mode) and locally-staged ones.
    // The dialog only reads invitee_email off these, so a partial shape is sufficient.
    const stagedAsInvites: Pick<CommitteeInvite, 'invitee_email'>[] = this.pendingInvites().map((invite) => ({ invitee_email: invite.invitee_email }));

    // Overlay the live Step 3 draft onto the persisted snapshot so org validation matches what
    // Done/Update is about to save, not stale server-side settings (see the input's doc comment).
    const committee = this.committee();
    const orgOverrides = this.organizationRequirements();
    const effectiveCommittee = committee && orgOverrides ? { ...committee, ...orgOverrides } : committee;

    const dialogRef = this.dialogService.open(AddMemberDialogComponent, {
      header: 'Invite by Email',
      width: '540px',
      modal: true,
      closable: true,
      data: {
        committee: effectiveCommittee,
        mode: 'invite',
        collectOnly: true,
        existingMembers: this.visibleMembers(),
        existingInvites: [...serverInvites, ...stagedAsInvites],
      },
    }) as DynamicDialogRef;

    // Collect mode returns the built invite payloads; stage them for flush on wizard completion.
    dialogRef.onClose.pipe(take(1)).subscribe((staged: CreateCommitteeInviteRequest[] | undefined) => {
      if (staged?.length) {
        this.stageInvites(staged);
      }
    });
  }

  /** Union newly-staged invites into the pending list, deduped by normalized email, then emit. */
  private stageInvites(invites: CreateCommitteeInviteRequest[]): void {
    const seen = new Set(this.pendingInvites().map((invite) => (invite.invitee_email ?? '').trim().toLowerCase()));
    const additions = invites.filter((invite) => {
      const email = (invite.invitee_email ?? '').trim().toLowerCase();
      if (!email || seen.has(email)) {
        return false;
      }
      seen.add(email);
      return true;
    });

    if (additions.length === 0) {
      return;
    }

    this.pendingInvites.update((current) => [...current, ...additions]);
    this.emitMemberUpdates();
  }

  private handleEditMemberResult(originalMember: CommitteeMemberWithState, memberData: CreateCommitteeMemberRequest): void {
    // Build updated CommitteeMember object from the form data
    const fields = this.memberFieldsFromRequest(memberData);
    // Same rule as reconcilePendingMemberState(), judged against the saved member (ops#2098).
    const saved = originalMember.originalData;
    const updatedMemberData: CommitteeMember = {
      ...fields,
      data_issues: saved ? getStagedMemberDataIssues(saved, fields) : undefined,
      uid: originalMember.uid,
      committee_uid: originalMember.committee_uid,
      committee_name: originalMember.committee_name,
      created_at: originalMember.created_at,
      updated_at: new Date().toISOString(),
    };

    // Use existing handleMemberUpdate to update the member
    this.handleMemberUpdate({
      id: originalMember.uid || originalMember.tempId || '',
      data: updatedMemberData,
    });
  }

  private handleAddMemberResult(memberData: StagedCommitteeMemberRequest): void {
    this.membersWithState.update((members) => [...members, this.createPendingMember(memberData)]);
    this.emitMemberUpdates();
  }

  /** Stages the signed-in user in one click, or opens Add with details prefilled when the form needs more. */
  private stageSelf(request: Pick<CreateCommitteeMemberRequest, 'email' | 'first_name' | 'last_name'>, selfInviteUids: string[]): void {
    // Live Step 3 draft overrides the persisted snapshot, mirroring votingEnabled.
    const businessEmailRequired = this.organizationRequirements()?.business_email_required ?? this.committee()?.business_email_required ?? false;
    if (selfMemberNeedsDetails(request, { business_email_required: businessEmailRequired, enable_voting: this.votingEnabled() })) {
      this.openAddMemberDialog(request, selfInviteUids);
      return;
    }

    this.handleAddMemberResult(this.toSelfStagedRequest(request, selfInviteUids));
    this.messageService.add({
      severity: 'success',
      summary: 'Added to members',
      detail: "You're on the member list. Select Done or Update Group to save.",
    });
  }

  private toSelfStagedRequest(request: CreateCommitteeMemberRequest, selfInviteUids: string[]): StagedCommitteeMemberRequest {
    return {
      ...request,
      createOptions: { skipNotification: true },
      isSelfAddition: true,
      ...(selfInviteUids.length > 0 ? { pendingInviteUids: selfInviteUids } : {}),
    };
  }

  private createPendingMember(memberData: StagedCommitteeMemberRequest): CommitteeMemberWithState {
    // Build complete CommitteeMember object from the form data
    const newMemberData: CommitteeMember = {
      ...this.memberFieldsFromRequest(memberData),
      uid: '',
      committee_uid: this.committee()?.uid || this.committeeId() || '',
      committee_name: this.committee()?.name || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Create new member with temporary ID for immediate UI updates
    return {
      ...newMemberData,
      state: 'new' as CommitteeMemberState,
      tempId: generateTempId(),
      originalData: undefined,
      createOptions: memberData.createOptions,
      isSelfAddition: memberData.isSelfAddition,
      pendingInviteUids: memberData.pendingInviteUids,
      importSource: memberData.importSource,
    };
  }

  // Hidden once the user is an active (non-deleted) member or a staged invitee — same activeness
  // rule as emitMemberUpdates(), compared by normalized email.
  private initCanAddSelf() {
    return computed(() => {
      const email = this.selfMemberRequest()?.email.toLowerCase();
      if (!email) {
        return false;
      }
      const isMember = this.membersWithState().some((m) => m.state !== 'deleted' && (m.email ?? '').trim().toLowerCase() === email);
      const isInvited = this.pendingInvites().some((invite) => (invite.invitee_email ?? '').trim().toLowerCase() === email);
      return !isMember && !isInvited;
    });
  }

  private initImportedInviteUidsByEmail() {
    return computed(() => {
      const byEmail = new Map<string, string[]>();
      for (const invite of this.importInvites() ?? []) {
        if (!invite.uid) {
          continue;
        }
        const email = (invite.invitee_email ?? '').trim().toLowerCase();
        const uids = byEmail.get(email) ?? [];
        uids.push(invite.uid);
        byEmail.set(email, uids);
      }
      return byEmail;
    });
  }

  private initFilteredMembers() {
    return computed(() => {
      let filtered = this.visibleMembers();
      const search = this.searchTerm().toLowerCase();
      const status = this.statusFilter();

      // Apply search filter
      if (search) {
        filtered = filtered.filter(
          (member) =>
            member.first_name?.toLowerCase().includes(search) ||
            member.last_name?.toLowerCase().includes(search) ||
            member.email?.toLowerCase().includes(search) ||
            member.organization?.name?.toLowerCase().includes(search) ||
            member.job_title?.toLowerCase().includes(search)
        );
      }

      // Apply status filter
      if (status) {
        switch (status) {
          case 'voting':
            filtered = filtered.filter((m) => this.isVotingMember(m));
            break;
          case 'non-voting':
            filtered = filtered.filter((m) => !this.isVotingMember(m));
            break;
        }
      }

      return filtered;
    });
  }

  /**
   * Checks if a member has voting rights (Voting Rep or Alternate Voting Rep)
   */
  private isVotingMember(member: CommitteeMemberWithState): boolean {
    return member.voting?.status === CommitteeMemberVotingStatus.VOTING_REP || member.voting?.status === CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP;
  }

  private createMemberWithState(member: CommitteeMember, state: CommitteeMemberState = 'existing'): CommitteeMemberWithState {
    return {
      ...member,
      state: state,
      originalData: state === 'existing' ? { ...member } : undefined,
      tempId: state === 'new' ? generateTempId() : undefined,
    };
  }

  /**
   * Reapplies pending member add/update/delete from the input onto a freshly-loaded server roster.
   * membersWithState only ever comes from this fetch — without this, remounting Step 4 (which
   * re-fetches) silently drops any staged member add/update/delete the next time
   * emitMemberUpdates() runs, since that always re-derives toAdd/toUpdate/toDelete from
   * membersWithState rather than from the input (LFXV2-2606 review).
   */
  private reconcilePendingMemberState(serverMembers: CommitteeMemberWithState[]): CommitteeMemberWithState[] {
    const pending = this.memberUpdates();
    const deletedUids = new Set(pending.toDelete);
    const updatesByUid = new Map(pending.toUpdate.map((update) => [update.uid, update.changes]));

    const reconciled = serverMembers.map((member) => {
      if (deletedUids.has(member.uid)) {
        return { ...member, state: 'deleted' as CommitteeMemberState };
      }
      const changes = updatesByUid.get(member.uid);
      if (!changes) {
        return member;
      }
      const fields = this.memberFieldsFromRequest(changes);
      return {
        ...member,
        ...fields,
        // Keep only the server-reported issues whose fields the staged edit left unchanged (ops#2098).
        data_issues: getStagedMemberDataIssues(member, fields),
        updated_at: new Date().toISOString(),
        state: 'modified' as CommitteeMemberState,
      };
    });

    const added = pending.toAdd.map((request) => this.createPendingMember(request));

    return [...reconciled, ...added];
  }

  /** Maps a CreateCommitteeMemberRequest's display fields onto the CommitteeMember shape. */
  private memberFieldsFromRequest(
    request: CreateCommitteeMemberRequest
  ): Pick<CommitteeMember, 'email' | 'first_name' | 'last_name' | 'job_title' | 'linkedin_profile' | 'appointed_by' | 'organization' | 'role' | 'voting'> {
    return {
      email: request.email,
      first_name: request.first_name || '',
      last_name: request.last_name || '',
      job_title: request.job_title || undefined,
      linkedin_profile: request.linkedin_profile || undefined,
      appointed_by: request.appointed_by || undefined,
      organization: request.organization
        ? {
            name: request.organization.name || '',
            website: request.organization.website || undefined,
          }
        : undefined,
      role: request.role
        ? {
            name: request.role.name,
            start_date: request.role.start_date || undefined,
            end_date: request.role.end_date || undefined,
          }
        : undefined,
      voting: request.voting
        ? {
            status: request.voting.status,
            start_date: request.voting.start_date || undefined,
            end_date: request.voting.end_date || undefined,
          }
        : undefined,
    };
  }

  private loadCommittee(): void {
    const committeeId = this.committeeId();
    if (!committeeId) {
      this.committeeLoading.set(false);
      return;
    }

    this.committeeLoadFailed.set(false);
    this.committeeService
      .getCommittee(committeeId)
      .pipe(
        take(1),
        catchError((error) => {
          console.error('Failed to load committee:', error);
          this.committeeLoadFailed.set(true);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Load Committee',
            detail: 'Could not load committee details. Refresh the page to try again.',
            life: 6000,
          });
          return of(null);
        }),
        finalize(() => this.committeeLoading.set(false))
      )
      .subscribe((committee) => {
        this.committee.set(committee);
      });
  }

  private initializeMembers(): void {
    const committeeId = this.committeeId();
    if (!committeeId) {
      this.loading.set(false);
      return;
    }

    this.membersLoadFailed.set(false);
    this.committeeService
      .getCommitteeMembers(committeeId, new HttpParams().set('require_complete', 'true'))
      .pipe(
        take(1),
        catchError((error) => {
          console.error('Error loading members:', error);
          this.membersLoadFailed.set(true);
          this.messageService.add({
            severity: 'error',
            summary: 'Unable to Load Members',
            detail: 'Could not load committee members. Refresh the page to try again.',
            life: 6000,
          });
          return of([]);
        }),
        finalize(() => {
          this.loading.set(false);
        }),
        tap((members) => {
          const serverMembers = (members ?? []).map((m) => this.createMemberWithState(m, 'existing'));
          this.membersWithState.set(this.reconcilePendingMemberState(serverMembers));
        })
      )
      .subscribe();
  }

  private emitMemberUpdates(): void {
    const members = this.membersWithState();

    // A staged invite whose email now also matches an added/edited member would otherwise queue
    // both a member-create op and an invite op for the same person on Done. Drop it from the
    // pending list rather than just the emit, so the "Pending invitations" UI doesn't lie either.
    const activeMemberEmails = new Set(members.filter((m) => m.state !== 'deleted').map((m) => (m.email ?? '').trim().toLowerCase()));
    const toInvite = this.pendingInvites().filter((invite) => !activeMemberEmails.has((invite.invitee_email ?? '').trim().toLowerCase()));
    if (toInvite.length !== this.pendingInvites().length) {
      this.pendingInvites.set(toInvite);
    }

    this.memberUpdatesChange.emit({
      toAdd: members
        .filter((m) => m.state === 'new')
        .map((m) => {
          const pendingInviteUids = this.getImportedInviteUids(m);
          return {
            ...this.stripMetadata(m),
            ...(m.createOptions ? { createOptions: m.createOptions } : {}),
            ...(m.isSelfAddition ? { isSelfAddition: true } : {}),
            ...(pendingInviteUids ? { pendingInviteUids } : {}),
            ...(m.importSource ? { importSource: m.importSource } : {}),
          };
        }),
      toUpdate: members
        .filter((m) => m.state === 'modified')
        .map((m) => ({
          uid: m.uid,
          changes: this.stripMetadata(m), // Pass entire member object, not just changed fields
        })),
      toDelete: members.filter((m) => m.state === 'deleted').map((m) => m.uid),
      toInvite,
      ...(this.importInvites() ? { importInvites: this.importInvites() } : {}),
    });
  }

  /** Re-match the current email, not the address originally uploaded, without duplicating the snapshot on every member. */
  private getImportedInviteUids(member: CommitteeMemberWithState): string[] | undefined {
    const invites = this.importInvites();
    // Self-add uses its fresh lookup; only CSV rows are re-matched against the import snapshot.
    if (member.importSource !== 'csv' || !invites) {
      return member.pendingInviteUids;
    }
    const email = member.email.trim().toLowerCase();
    return [...(this.importedInviteUidsByEmail().get(email) ?? [])];
  }

  private stripMetadata(member: CommitteeMemberWithState): CreateCommitteeMemberRequest {
    return {
      email: member.email,
      first_name: member.first_name || null,
      last_name: member.last_name || null,
      job_title: member.job_title || null,
      linkedin_profile: member.linkedin_profile || null,
      organization: member.organization
        ? {
            name: member.organization.name || null,
            website: member.organization.website || null,
          }
        : null,
      role: member.role
        ? {
            name: member.role.name,
            start_date: member.role.start_date || null,
            end_date: member.role.end_date || null,
          }
        : null,
      voting: member.voting
        ? {
            status: member.voting.status,
            start_date: member.voting.start_date || null,
            end_date: member.voting.end_date || null,
          }
        : null,
      appointed_by: member.appointed_by || null,
    };
  }
}
