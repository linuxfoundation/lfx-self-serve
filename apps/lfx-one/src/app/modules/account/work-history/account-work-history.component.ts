// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, Signal } from '@angular/core';
import { AccountCardComponent } from '@components/account-card/account-card.component';
import { ACCOUNT_WORK_HISTORY_COPY } from '@lfx-one/shared/constants';
import { UiTableColumn, WorkExperienceEntry, WorkExperienceFormDialogData, WorkExperienceFormResult } from '@lfx-one/shared/interfaces';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTableCellDirective } from '@shared/uikit/table/table-cell.directive';
import { UiTableComponent } from '@shared/uikit/table/table.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { DialogRef } from '@angular/cdk/dialog';
import { DialogService, DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { map, Observable, take } from 'rxjs';

import { ProfileWorkExperienceComponent } from '../../profile/work-experience/profile-work-experience.component';
import { AccountDeleteWorkExperienceDialogComponent } from './delete-work-experience-dialog/account-delete-work-experience-dialog.component';
import { AccountWorkExperienceDialogComponent } from './work-experience-dialog/account-work-experience-dialog.component';

/**
 * The Work history card on Account & Settings › Work history & Affiliations (#6073): the info note, a Company / Job Title / Dates
 * table newest first with Edit and Delete in each row's menu, and an empty state. It keeps the hub's loading, saving and
 * deleting by extending it, and opens its own add, edit and delete dialogs.
 */
@Component({
  selector: 'lfx-account-work-history',
  imports: [
    AccountCardComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiNoteComponent,
    UiSkeletonComponent,
    UiTableComponent,
    UiTableCellDirective,
    UiTooltipDirective,
  ],
  // The hub opens its dialogs through PrimeNG's service, which this card replaces with its own.
  providers: [DialogService],
  templateUrl: './account-work-history.component.html',
})
export class AccountWorkHistoryComponent extends ProfileWorkExperienceComponent {
  private readonly modal = inject(UiModalService);
  private readonly pageDestroyRef = inject(DestroyRef);

  protected readonly copy = ACCOUNT_WORK_HISTORY_COPY;
  protected readonly columns: UiTableColumn[] = [
    { key: 'company', header: 'Company' },
    { key: 'jobTitle', header: 'Job Title', muted: true },
    { key: 'dates', header: 'Dates', muted: true },
    { key: 'actions', header: '', align: 'end' },
  ];
  /** The table's rows, newest first: the entry id it keys on, and the entry the cells show. */
  protected readonly tableRows: Signal<Record<string, unknown>[]> = computed(() => this.sortedExperience().map((entry) => ({ id: entry.id, entry })));

  protected override openWorkExperienceForm(_header: string, data: WorkExperienceFormDialogData): Observable<WorkExperienceFormResult | null> {
    const dialogRef = this.modal.open<WorkExperienceFormResult | null>(
      AccountWorkExperienceDialogComponent,
      { autoFocus: '[data-autofocus] input', closeOnBackdropClick: false },
      {
        // The dialog extends the hub's PrimeNG form, which closes through DynamicDialogRef and reads DynamicDialogConfig.
        providers: (ref) => [
          { provide: DynamicDialogRef, useValue: { close: (result?: WorkExperienceFormResult | null) => ref.close(result) } },
          { provide: DynamicDialogConfig, useValue: { data } },
        ],
      }
    );
    this.closeWithPage(dialogRef);
    return dialogRef.closed.pipe(
      take(1),
      map((result) => result ?? null)
    );
  }

  protected override confirmWorkExperienceDelete(item: WorkExperienceEntry): Observable<boolean> {
    const dialogRef = this.modal.open<boolean, WorkExperienceEntry>(AccountDeleteWorkExperienceDialogComponent, {
      data: item,
      role: 'alertdialog',
      describedBy: true,
      autoFocus: '[data-autofocus] button',
    });
    this.closeWithPage(dialogRef);
    return dialogRef.closed.pipe(
      take(1),
      map((confirmed) => confirmed === true)
    );
  }

  // The modals are root-owned: they close with the page, which then saves nothing.
  private closeWithPage<R, C>(dialogRef: DialogRef<R, C>): void {
    const stop = this.pageDestroyRef.onDestroy(() => dialogRef.close());
    dialogRef.closed.pipe(take(1)).subscribe(() => stop());
  }
}
