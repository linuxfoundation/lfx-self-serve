// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { environment } from '@environments/environment';
import { BEHAVIORAL_CLASS_CONFIG, GROUPS_HOME_LINK_STATE } from '@lfx-one/shared/constants';
import { GroupLinkState, GroupsPageGroup, MeetingHomeRowProject } from '@lfx-one/shared/interfaces';
import { committeeRequiresOrganization, getGroupCommands, getGroupEditLink, getMeetingHomeRowProject } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { ProjectContextService } from '@services/project-context.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { committeeJoinErrorMessage, committeeLeaveErrorMessage } from '@shared/utils/http-error.utils';
import { DialogService } from 'primeng/dynamicdialog';
import { EMPTY, forkJoin, switchMap, take } from 'rxjs';

import { AddMemberDialogComponent } from '../../../components/add-member-dialog/add-member-dialog.component';

import { MeetingProjectLogoComponent } from '../../../../meetings/meetings-redesign/components/meeting-project-logo/meeting-project-logo.component';
import { GroupsHomeStore } from '../../services/groups-home.store';

/**
 * The "…" menu of a group on the Groups page: Copy group link for a public group, Join group for an open one, Group settings,
 * Add member and Delete group for a manager, and Leave group for a member. Leave and Delete ask for confirmation first.
 */
@Component({
  selector: 'lfx-group-actions',
  imports: [UiButtonComponent, UiInputComponent, UiMenuComponent, UiMenuItemComponent, UiMenuSeparatorComponent, UiModalComponent, MeetingProjectLogoComponent],
  templateUrl: './group-actions.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class GroupActionsComponent {
  private readonly committeeService = inject(CommitteeService);
  private readonly store = inject(GroupsHomeStore);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly clipboard = inject(Clipboard);
  private readonly router = inject(Router);
  private readonly dialogService = inject(DialogService);
  private readonly projectContext = inject(ProjectContextService);
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private readonly deleteDialog = viewChild.required<TemplateRef<unknown>>('deleteDialog');
  private readonly destroyRef = inject(DestroyRef);
  private dialogRef: DialogRef | null = null;

  public readonly group = input.required<GroupsPageGroup>();
  /** `small` (28px) on cards, `default` (32px) in the table. */
  public readonly size = input<'small' | 'default'>('default');
  /** Navigation state for Join and Edit, so the group page's Back returns to this list. */
  public readonly linkState = input<GroupLinkState | typeof GROUPS_HOME_LINK_STATE>(GROUPS_HOME_LINK_STATE);

  protected readonly leaving = signal(false);
  protected readonly joining = signal(false);
  /** Set once a join succeeds, so Join stays hidden until the refreshed list carries the role. */
  protected readonly joined = signal(false);
  /** Loading the members and invites the add-member dialog checks new emails against. */
  protected readonly preparingAdd = signal(false);
  protected readonly deleting = signal(false);
  /** The name typed in the delete confirmation. */
  protected readonly deleteName = signal('');
  /** Committee writers manage the group: Edit, Add member and Delete. */
  protected readonly canManage: Signal<boolean> = computed(() => !!this.group().writer);
  /** The edit route also needs project write access, so Edit shows only where it would open. */
  protected readonly canEdit: Signal<boolean> = computed(() => this.canManage() && this.store.scope === 'project' && this.projectContext.canWrite());
  protected readonly canJoin: Signal<boolean> = computed(() => !this.group().my_role && this.group().join_mode === 'open' && !this.joined());
  protected readonly deleteMatches: Signal<boolean> = computed(() => this.deleteName().trim() === this.group().name);
  protected readonly project: Signal<MeetingHomeRowProject | null> = computed(() => getMeetingHomeRowProject(this.group()));
  /** Type, member count and visibility under the group's name in the dialog. */
  protected readonly meta: Signal<string> = this.initMeta();

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.leaving.set(false);
      this.deleting.set(false);
      this.dialogRef?.close();
    });
  }

  protected copyLink(): void {
    const group = this.group();
    const url = `${environment.urls.home}/groups/${encodeURIComponent(group.sso_group_name || group.uid)}`;
    if (!this.clipboard.copy(url)) {
      this.toast.show({ variant: 'error', message: 'Copy Failed', description: 'Failed to copy link. Please try again.' });
      return;
    }
    this.toast.show({ variant: 'dark', message: 'Link copied' });
  }

  protected confirmLeave(): void {
    // Nothing closes the dialog while the leave runs, since closing would not stop it.
    this.dialogRef = this.modal.open(
      this.leaveDialog(),
      { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' },
      { closePredicate: () => !this.leaving() }
    );
  }

  protected leave(): void {
    if (this.leaving()) return;
    const group = this.group();
    const ref = this.dialogRef;
    this.leaving.set(true);
    this.committeeService.leaveCommittee(group.uid).subscribe({
      next: () => {
        this.leaving.set(false);
        ref?.close();
        this.store.removeGroup(group.uid);
        this.toast.show({ variant: 'dark', message: `You have left "${group.name}"` });
      },
      // The dialog stays open so the viewer can try again or cancel.
      error: (error: HttpErrorResponse) => {
        this.leaving.set(false);
        this.toast.show({ variant: 'error', message: 'Unable to Leave', description: committeeLeaveErrorMessage(error, group.name) });
      },
    });
  }

  /** Joins an open group at once; one that asks for a company opens the group page, where its join flow asks for it. */
  protected join(): void {
    if (this.joining()) return;
    const group = this.group();
    this.joining.set(true);
    // List rows lack the settings-only business email flag, so the full group decides.
    this.committeeService
      .getCommitteeDetail(group.uid)
      .pipe(
        switchMap((committee) => {
          if (!committeeRequiresOrganization(committee)) return this.committeeService.joinCommittee(group.uid);
          this.joining.set(false);
          void this.router.navigate(getGroupCommands(group) ?? ['/groups', group.uid], {
            queryParams: group.project_slug ? { project: group.project_slug } : {},
            state: this.linkState(),
          });
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.joining.set(false);
          this.joined.set(true);
          this.toast.show({ variant: 'dark', message: `You've joined ${group.name}` });
          this.store.refreshAfterJoin(group.uid);
        },
        error: (error: HttpErrorResponse) => {
          this.joining.set(false);
          this.toast.show({ variant: 'error', message: 'Unable to Join', description: committeeJoinErrorMessage(error, group.name) });
        },
      });
  }

  protected edit(): void {
    const { commands, queryParams } = getGroupEditLink(this.group());
    void this.router.navigate(commands, { queryParams, state: this.linkState() });
  }

  protected addMember(): void {
    if (this.preparingAdd()) return;
    const group = this.group();
    const params = new HttpParams().set('require_complete', 'true');
    this.preparingAdd.set(true);
    forkJoin({
      committee: this.committeeService.getCommitteeDetail(group.uid),
      members: this.committeeService.getCommitteeMembers(group.uid, params),
      invites: this.committeeService.getCommitteeInvites(group.uid, params),
    })
      .pipe(
        switchMap(({ committee, members, invites }) => {
          this.preparingAdd.set(false);
          const ref = this.dialogService.open(AddMemberDialogComponent, {
            header: 'Add Member',
            width: '540px',
            modal: true,
            closable: true,
            data: { committee, existingMembers: members, existingInvites: invites, mode: 'direct-add' },
          });
          return ref ? ref.onClose.pipe(take(1)) : [];
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: (added: number | undefined) => {
          if (typeof added === 'number' && added > 0) this.store.refreshAfterAdd(group.uid, added);
        },
        error: () => {
          this.preparingAdd.set(false);
          this.toast.show({ variant: 'error', message: 'Unable to Add Member', description: "Couldn't load the group's members. Please try again." });
        },
      });
  }

  protected confirmDelete(): void {
    this.deleteName.set('');
    this.dialogRef = this.modal.open(
      this.deleteDialog(),
      { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] input' },
      { closePredicate: () => !this.deleting() }
    );
  }

  protected delete(): void {
    if (this.deleting() || !this.deleteMatches()) return;
    const group = this.group();
    const ref = this.dialogRef;
    this.deleting.set(true);
    this.committeeService.deleteCommittee(group.uid).subscribe({
      next: () => {
        this.deleting.set(false);
        ref?.close();
        this.store.deleteGroup(group.uid);
        this.toast.show({ variant: 'dark', message: 'Group deleted', description: `"${group.name}" and its data were permanently deleted.` });
      },
      error: () => {
        this.deleting.set(false);
        this.toast.show({ variant: 'error', message: 'Unable to Delete', description: 'Failed to delete group. Please try again.' });
      },
    });
  }

  private initMeta(): Signal<string> {
    return computed(() => {
      const group = this.group();
      const type = group.category?.trim() || BEHAVIORAL_CLASS_CONFIG[group.behavioralClass ?? 'other'].label;
      const members = group.total_members ?? 0;
      return [type, `${members.toLocaleString('en-US')} ${members === 1 ? 'member' : 'members'}`, group.public ? 'Public' : 'Private'].join(' · ');
    });
  }
}
