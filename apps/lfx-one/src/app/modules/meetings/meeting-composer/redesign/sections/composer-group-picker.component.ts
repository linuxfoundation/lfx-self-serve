// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, output, signal, type Signal } from '@angular/core';
import { FormControl } from '@angular/forms';
import type { ComposerGroupRow } from '@lfx-one/shared/interfaces';
import { CancelOnCommitteeRemoval } from '@lfx-one/shared/enums';
import { votingStatusRank } from '@lfx-one/shared/constants';
import { composerGroupIcon, composerGroupMeta, composerGroupPartialMeta, composerGroupRoster } from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { controlValueSignal } from '@shared/utils/form-control-signals.util';

import { MeetingCommitteeManagerComponent } from '../../../components/meeting-committee-manager/meeting-committee-manager.component';
import { ComposerGroupMenuComponent } from './composer-group-menu.component';
import { ComposerMenuItemDirective } from './composer-menu-item.directive';
import { ComposerMenuComponent } from './composer-menu.component';

/**
 * Groups picker of the redesigned composer's Invite guests section: the committee manager's state and member sync, in the new layout.
 * @description Below the selected groups sit the meeting-wide voting-status filter, while a voting group is picked, and the
 * registration-on-removal setting, on public meetings with a group.
 */
@Component({
  selector: 'lfx-composer-group-picker',
  imports: [
    ComposerGroupMenuComponent,
    ComposerMenuComponent,
    ComposerMenuItemDirective,
    NgTemplateOutlet,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiNoteComponent,
  ],
  templateUrl: './composer-group-picker.component.html',
  host: { class: 'flex flex-auto flex-col' },
})
export class ComposerGroupPickerComponent extends MeetingCommitteeManagerComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Emails of every guest still invited, to tell which group members were removed; `null` while the list is unknown. */
  public readonly invitedEmails = input<ReadonlySet<string> | null>(null);
  /** A group's removed members to invite again; the roster is re-emitted right after. */
  public readonly restoreMembers = output<string[]>();

  protected readonly committeeLabelPluralLower = this.committeeLabel.plural.toLowerCase();
  protected readonly committeesControl = this.committeeForm.get('committees') as FormControl<string[]>;

  public readonly optionRows: Signal<ComposerGroupRow[]> = this.initOptionRows();
  /** Groups can be added once the project's groups load, unless the meeting is tied to one group. */
  public readonly canAddGroups: Signal<boolean> = computed(
    () => !this.committeeContext() && !this.contextLoading() && !this.contextFailed() && !this.committeesLoading() && !this.committeeOptionsFailed()
  );
  protected readonly selectedRows: Signal<ComposerGroupRow[]> = this.initSelectedRows();
  protected readonly votingStatusesControl = this.committeeForm.get('votingStatuses') as FormControl<string[]>;
  protected readonly showVotingFilter: Signal<boolean> = computed(() => this.selectedRows().some((row) => row.voting));
  protected readonly showRemoval: Signal<boolean> = computed(() => this.isPublicVisibility() && this.selectedRows().length > 0);
  protected readonly votingNote = `Select which voting statuses ${this.committeeLabelSingularLower} members must have to take part in this meeting. Only members with the selected voting statuses are invited.`;
  /** No filter; a saved list of every status still drops members without one, so it is not All. */
  protected readonly allVotingStatuses: Signal<boolean> = computed(() => this.selectedVotingStatuses().length === 0);
  /** Strongest voting right first; the sort is stable, so unranked statuses keep their order after Emeritus. */
  protected readonly orderedVotingStatuses = [...this.votingStatusOptions].sort((a, b) => votingStatusRank(a.value) - votingStatusRank(b.value));
  protected readonly votingLabel: Signal<string> = computed(() =>
    this.allVotingStatuses()
      ? 'All'
      : [...this.selectedVotingStatuses()]
          .sort((a, b) => votingStatusRank(a) - votingStatusRank(b))
          .map((value) => this.votingStatusOptions.find((status) => status.value === value)?.label ?? value)
          .join(', ')
  );
  protected readonly removalOptions = this.cancelOnCommitteeRemovalOptions.map((option) =>
    option.value === CancelOnCommitteeRemoval.INHERIT ? { ...option, label: 'Project default' } : option
  );
  private readonly removalValue: Signal<string | null> = controlValueSignal<string>(this.form, 'cancel_on_committee_removal');
  protected readonly removalLabel: Signal<string> = computed(
    () => (this.removalOptions.find((option) => option.value === (this.removalValue() ?? CancelOnCommitteeRemoval.INHERIT)) ?? this.removalOptions[0]).label
  );
  protected readonly votingOpen = signal(false);
  protected readonly removalOpen = signal(false);

  /** Adds a group to the selection; its members join the guest list once they load. */
  public addCommittee(uid: string): void {
    if (!this.selectedCommitteeIds().includes(uid)) {
      this.committeesControl.setValue([...this.selectedCommitteeIds(), uid]);
    }
  }

  /** Adds the first group from the empty state, whose trigger goes away, so focus moves to the new row. */
  protected onAddFirstCommittee(uid: string): void {
    this.addCommittee(uid);
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="meeting-committee-chip-remove-${CSS.escape(uid)}"] button`)?.focus(),
      { injector: this.injector }
    );
  }

  protected onToggleVotingStatus(value: string): void {
    const current = this.votingStatusesControl.value ?? [];
    this.votingStatusesControl.setValue(current.includes(value) ? current.filter((status) => status !== value) : [...current, value]);
  }

  protected onPickRemoval(value: string): void {
    this.form().get('cancel_on_committee_removal')?.setValue(value);
  }

  /** Invites a partial group's removed members again. */
  protected onAddAll(row: ComposerGroupRow): void {
    // The same gate as the roster stream: a partial or stale roster would queue other groups' guests for deletion.
    if (!this.membersResolved || this.membersFetchError()) {
      return;
    }
    this.restoreMembers.emit(row.missing ?? []);
    this.committeeMembersChange.emit(this.filteredCommitteeMembers());
    // The link goes away once the group is whole, so focus moves to its row, or the Groups tab for a locked group.
    afterNextRender(
      () => {
        const element = this.host.nativeElement;
        const target =
          element.querySelector<HTMLElement>(`[data-testid="meeting-committee-chip-remove-${CSS.escape(row.uid)}"] button`) ??
          element.closest('[data-testid="composer-guests"]')?.querySelector<HTMLElement>('#composer-guests-tab-groups');
        target?.focus();
      },
      { injector: this.injector }
    );
  }

  /** Removes a picked group; from the keyboard, focus moves to the next group's remove button, or the empty state's Add group when none remain. */
  protected onRemoveCommittee(uid: string, index: number, event: MouseEvent): void {
    this.removeCommittee(uid);

    // A keyboard activation reports no clicks; without this, focus drops to the body with the removed button.
    if (event.detail !== 0) {
      return;
    }

    afterNextRender(
      () => {
        const element = this.host.nativeElement;
        const removeButtons = element.querySelectorAll<HTMLElement>('[data-testid^="meeting-committee-chip-remove-"] button');
        const target =
          removeButtons[Math.min(index, removeButtons.length - 1)] ?? element.querySelector<HTMLElement>('[data-testid="composer-group-add-empty"] button');
        target?.focus();
      },
      { injector: this.injector }
    );
  }

  private initOptionRows(): Signal<ComposerGroupRow[]> {
    return computed(() =>
      this.selectableCommittees().map((committee) => ({
        uid: committee.uid,
        name: committee.name,
        meta: composerGroupMeta(committee),
        voting: committee.enable_voting === true,
        icon: composerGroupIcon(committee),
      }))
    );
  }

  /** The locked group of a group-scoped create, or the picked groups, with a partial group's invited count; voting falls back to the selection's filter. */
  private initSelectedRows(): Signal<ComposerGroupRow[]> {
    return computed(() => {
      const options = this.committeeOptions();
      const context = this.committeeContext();
      const fallbackVoting = this.hasVotingEnabledCommittee();
      const toRow = (uid: string, name: string): ComposerGroupRow => {
        const option = options.find((committee) => committee.uid === uid);
        const committee = option ?? context ?? undefined;
        return {
          uid,
          name,
          meta: composerGroupMeta(committee),
          voting: option ? option.enable_voting === true : fallbackVoting,
          icon: composerGroupIcon(committee),
        };
      };

      const rows = context ? [toRow(context.uid, context.name)] : this.selectedCommitteeChips().map((chip) => toRow(chip.uid, chip.name ?? chip.uid));
      const members = this.filteredCommitteeMembers();
      const invited = this.invitedEmails();
      if (!invited || this.membersFetchError()) {
        return rows;
      }
      return rows.map((row) => {
        const roster = composerGroupRoster(members, row.name, invited);
        if (roster.missing.length === 0) {
          return row;
        }
        const committee = options.find((option) => option.uid === row.uid) ?? context ?? undefined;
        return { ...row, meta: composerGroupPartialMeta(committee, roster.total - roster.missing.length, roster.total), missing: roster.missing };
      });
    });
  }
}
