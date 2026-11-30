// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, Component, computed, ElementRef, inject, Injector, type Signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { ComposerGroupRow } from '@lfx-one/shared/interfaces';
import { composerGroupIcon, composerGroupMeta } from '@lfx-one/shared/utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiRadioGroupComponent } from '@shared/uikit/radio/radio-group.component';
import { UiRadioComponent } from '@shared/uikit/radio/radio.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';

import { MeetingCommitteeManagerComponent } from '../../../components/meeting-committee-manager/meeting-committee-manager.component';
import { ComposerGroupMenuComponent } from './composer-group-menu.component';

/**
 * Groups picker of the redesigned composer's Invite guests section: the committee manager's state and member sync, in the new layout.
 * @description Below the selected groups sit the meeting-wide voting-status filter, while a voting group is picked, and the
 * registration-on-removal setting, on public meetings with a group.
 */
@Component({
  selector: 'lfx-composer-group-picker',
  imports: [
    ComposerGroupMenuComponent,
    ReactiveFormsModule,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiMultiSelectComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiRadioComponent,
    UiRadioGroupComponent,
    UiTooltipDirective,
  ],
  templateUrl: './composer-group-picker.component.html',
})
export class ComposerGroupPickerComponent extends MeetingCommitteeManagerComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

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
  protected readonly votingTooltip = `Select which voting statuses ${this.committeeLabelSingularLower} members must have to take part in this meeting. Only members with the selected voting statuses are invited.`;
  protected readonly votingHint: Signal<string> = computed(() =>
    this.selectedVotingStatuses().length > 0
      ? `Only members with these voting statuses are invited from voting ${this.committeeLabelPluralLower}.`
      : `Leave empty to invite every member of the selected ${this.committeeLabelPluralLower}.`
  );
  protected readonly cancelOnRemovalControl: Signal<FormControl<string>> = computed(
    () => this.form().get('cancel_on_committee_removal') as FormControl<string>
  );

  /** Adds a group to the selection; its members join the guest list once they load. */
  public addCommittee(uid: string): void {
    if (!this.selectedCommitteeIds().includes(uid)) {
      this.committeesControl.setValue([...this.selectedCommitteeIds(), uid]);
    }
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
      this.committeeOptions().map((committee) => ({
        uid: committee.uid,
        name: committee.name,
        meta: composerGroupMeta(committee),
        voting: committee.enable_voting === true,
        icon: composerGroupIcon(committee),
      }))
    );
  }

  /** The locked group of a group-scoped create, or the picked groups; voting falls back to the selection's filter when options are missing. */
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

      if (context) {
        return [toRow(context.uid, context.name)];
      }
      return this.selectedCommitteeChips().map((chip) => toRow(chip.uid, chip.name ?? chip.uid));
    });
  }
}
