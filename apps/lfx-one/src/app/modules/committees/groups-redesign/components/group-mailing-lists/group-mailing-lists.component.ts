// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, Signal, TemplateRef, viewChild } from '@angular/core';
import { Committee } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { DialogService } from 'primeng/dynamicdialog';

import { MailingListSyncSettingsComponent } from '../../../../mailing-lists/components/mailing-list-sync-settings/mailing-list-sync-settings.component';
import { MailingListTypePipe } from '../../../components/committee-settings-tab/pipes/mailing-list-type.pipe';
import { MailingListEmailPipe } from '../../../pipes/mailing-list-email.pipe';
import { CommitteeMailingListsService } from '../../../services/committee-mailing-lists.service';

/** The group settings drawer's mailing-list table: Auto Sync, Add List, Sync Now and unlink, over the v1 settings tab's state. */
@Component({
  selector: 'lfx-group-mailing-lists',
  imports: [
    MailingListEmailPipe,
    MailingListSyncSettingsComponent,
    MailingListTypePipe,
    UiBadgeComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiEmptyStateComponent,
    UiNoteComponent,
    UiSkeletonComponent,
  ],
  providers: [DialogService, CommitteeMailingListsService],
  templateUrl: './group-mailing-lists.component.html',
  host: { class: 'contents' },
})
export class GroupMailingListsComponent {
  private readonly autoSyncDrawer = viewChild.required<TemplateRef<unknown>>('autoSyncDrawer');

  /** The group as loaded by the settings drawer. */
  public readonly group = input.required<Committee>();
  /** The drawer is saving, so no list change may start under it. */
  public readonly locked = input(false);

  protected readonly mailingLists = inject(CommitteeMailingListsService);
  /** A mailing-list dialog is open or a link change is saving, so the settings drawer must stay. */
  public readonly busy: Signal<boolean> = computed(
    () =>
      this.mailingLists.dialogOpen() || this.mailingLists.checkingPickerAccess() || this.mailingLists.savingMl() || this.mailingLists.removingMlUid() !== null
  );
  protected readonly canEdit: Signal<boolean> = computed(() => this.group().writer === true);

  public constructor() {
    // The drawer refreshes its opener on close, so a sync needs no callback here.
    this.mailingLists.connect(this.group, this.canEdit, () => undefined);
  }

  protected openAutoSyncDrawer(): void {
    this.mailingLists.openAutoSyncDrawer(this.autoSyncDrawer());
  }
}
