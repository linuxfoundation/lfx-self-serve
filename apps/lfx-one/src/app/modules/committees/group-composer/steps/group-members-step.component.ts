// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, input, model, Signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { GROUP_COMPOSER_ROLE_OPTIONS, GROUP_COMPOSER_VOTING_OPTIONS } from '@lfx-one/shared/constants';
import { CommitteeMemberRole, CommitteeMemberVotingStatus } from '@lfx-one/shared/enums';
import type {
  Committee,
  CommitteeMember,
  ComposerGuestChip,
  CreateCommitteeMemberRequest,
  GroupMemberRow,
  MemberImportDialogData,
  MemberImportInputMode,
  StagedCommitteeMemberRequest,
} from '@lfx-one/shared/interfaces';
import {
  avatarInitials,
  buildSelfMemberRequest,
  committeeOrganizationFormComplete,
  composeFullName,
  getMissingStagedMemberDetails,
} from '@lfx-one/shared/utils';
import { UserService } from '@services/user.service';
import { UiAvatarComponent } from '@shared/uikit/avatar/avatar.component';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { DialogService } from 'primeng/dynamicdialog';
import { take } from 'rxjs';

import { ComposerGuestsInputComponent } from '../../../meetings/meeting-composer/redesign/sections/composer-guests-input.component';
import { ImportMembersDialogComponent } from '../../components/import-members-dialog/import-members-dialog.component';
import { MemberFormComponent } from '../../components/member-form/member-form.component';

/** Step 4 of the Create Group composer: people staged here are added once the group is created. */
@Component({
  selector: 'lfx-group-members-step',
  imports: [ComposerGuestsInputComponent, UiAvatarComponent, UiBadgeComponent, UiButtonComponent, UiEmptyStateComponent, UiOptionComponent, UiSelectComponent],
  providers: [DialogService],
  templateUrl: './group-members-step.component.html',
})
export class GroupMembersStepComponent {
  private readonly dialogService = inject(DialogService);
  private readonly userService = inject(UserService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly members = model.required<StagedCommitteeMemberRequest[]>();
  public readonly groupName = input('');
  public readonly voting = input(false);
  public readonly businessEmailRequired = input(false);

  protected readonly roleOptions = GROUP_COMPOSER_ROLE_OPTIONS;
  protected readonly votingOptions = GROUP_COMPOSER_VOTING_OPTIONS;

  protected readonly emails: Signal<ReadonlySet<string>> = computed(() => new Set(this.members().map((member) => member.email.toLowerCase())));
  private readonly self = computed(() => buildSelfMemberRequest(this.userService.user()));
  protected readonly canAddSelf: Signal<boolean> = computed(() => {
    const self = this.self();
    return !!self && !this.emails().has(self.email.toLowerCase());
  });
  protected readonly rows: Signal<GroupMemberRow[]> = this.initRows();

  protected onGuestsAdd(chips: ComposerGuestChip[]): void {
    this.append(
      chips.map((chip) => ({
        email: chip.email.trim(),
        first_name: chip.first_name.trim() || null,
        last_name: chip.last_name.trim() || null,
        job_title: chip.job_title,
        username: chip.username,
        organization: chip.org_name ? { name: chip.org_name } : null,
      }))
    );
  }

  protected onAddMyself(): void {
    const self = this.self();
    if (self) {
      this.append([{ ...self, role: { name: CommitteeMemberRole.CHAIR }, createOptions: { skipNotification: true }, isSelfAddition: true }]);
    }
  }

  /** Opens the member form; given a row, it edits that staged member instead of adding someone. */
  protected onAddManually(row?: GroupMemberRow): void {
    const ref = this.dialogService.open(MemberFormComponent, {
      header: row ? 'Edit Member' : 'Add Member',
      width: '700px',
      modal: true,
      closable: true,
      data: {
        isEditing: !!row,
        wizardMode: true,
        committee: this.draftCommittee(),
        // The form reads a member's fields, which a staged request shares.
        member: row ? (row.member as unknown as CommitteeMember) : undefined,
      },
    });

    ref?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((result: CreateCommitteeMemberRequest | undefined) => {
      if (!result) return;
      const email = result.email.trim().toLowerCase();
      // Another row already has this address; keep both as they are.
      if (this.members().some((member) => member !== row?.member && member.email.toLowerCase() === email)) {
        this.toast.show({ variant: 'error', message: 'Already on the list', description: `${result.email.trim()} is already a member of this group.` });
        return;
      }
      if (!row) {
        this.append([result]);
        return;
      }
      const next: StagedCommitteeMemberRequest = { ...row.member, ...result };
      // A new address is a different person: drop the old directory username and the creator's silence.
      if (email !== row.email) {
        delete next.username;
        if (row.member.isSelfAddition) {
          delete next.createOptions;
          delete next.isSelfAddition;
        }
      }
      this.members.update((members) => members.map((member) => (member === row.member ? next : member)));
    });
  }

  protected onImport(inputMode: MemberImportInputMode = 'csv'): void {
    const data: MemberImportDialogData = {
      committee: this.draftCommittee(),
      existingMembers: this.members().map((member) => ({ email: member.email }) as CommitteeMember),
      existingInvites: [],
      collectOnly: true,
      inputMode,
    };
    const ref = this.dialogService.open(ImportMembersDialogComponent, {
      header: inputMode === 'paste' ? 'Add Members from Pasted Emails' : 'Import Members',
      width: '960px',
      breakpoints: { '1024px': '95vw' },
      modal: true,
      closable: false,
      closeOnEscape: false,
      dismissableMask: false,
      data,
    });

    ref?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((imported: StagedCommitteeMemberRequest[] | undefined) => {
      const added = this.append(imported ?? []);
      if (added) {
        this.toast.show({ variant: 'dark', message: `${added} member${added === 1 ? '' : 's'} imported` });
      }
    });
  }

  protected onRemove(row: GroupMemberRow): void {
    this.members.update((members) => members.filter((member) => member !== row.member));
  }

  protected onRoleChange(row: GroupMemberRow, value: string | null): void {
    this.patch(row, { role: value ? { ...row.member.role, name: value as CommitteeMemberRole } : null });
  }

  protected onVotingChange(row: GroupMemberRow, value: string | null): void {
    this.patch(row, { voting: value ? { ...row.member.voting, status: value as CommitteeMemberVotingStatus } : null });
  }

  /** Adds the people not already listed and returns how many that was. */
  private append(additions: StagedCommitteeMemberRequest[]): number {
    const seen = new Set(this.emails());
    const fresh = additions.filter((member) => {
      const email = member.email.trim().toLowerCase();
      if (!email || seen.has(email)) return false;
      seen.add(email);
      return true;
    });
    if (fresh.length) {
      this.members.update((members) => [...members, ...fresh]);
    }
    return fresh.length;
  }

  private patch(row: GroupMemberRow, changes: Partial<StagedCommitteeMemberRequest>): void {
    this.members.update((members) => members.map((member) => (member === row.member ? { ...member, ...changes } : member)));
  }

  /** The group as set so far, for the dialogs' requirement checks; it has no uid yet. */
  private draftCommittee(): Committee {
    return {
      uid: '',
      name: this.groupName().trim() || 'your group',
      enable_voting: this.voting(),
      business_email_required: this.businessEmailRequired(),
    } as Committee;
  }

  private initRows(): Signal<GroupMemberRow[]> {
    return computed(() => {
      const selfEmail = this.self()?.email.toLowerCase();
      const requirements = { enable_voting: this.voting(), business_email_required: this.businessEmailRequired() };
      return this.members().map((member) => {
        const email = member.email.toLowerCase();
        const name = composeFullName(member.first_name, member.last_name) || member.email;
        const missing = getMissingStagedMemberDetails(member, requirements);
        return {
          member,
          email,
          name,
          initials: avatarInitials(member.first_name, member.last_name, member.email),
          subline: `${member.email} · ${member.organization?.name || 'External'}`,
          isSelf: email === selfEmail,
          missing,
          needsDetails:
            !member.first_name?.trim() ||
            !member.last_name?.trim() ||
            ((requirements.enable_voting || requirements.business_email_required) &&
              !committeeOrganizationFormComplete({
                organization: member.organization?.name ?? '',
                organization_url: member.organization?.website ?? '',
              })),
        };
      });
    });
  }
}
