// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { DatePipe, TitleCasePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, linkedSignal, Signal, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { DocumentDisplayNamePipe } from '@app/shared/pipes/document-display-name.pipe';
import { DocumentKindTagPipe } from '@app/shared/pipes/document-kind-tag.pipe';
import { downloadDocument, openDocumentUrl, previewDocumentSummary } from '@app/shared/utils/document-actions.util';
import {
  DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE,
  DOCUMENT_KIND_BY_SOURCE,
  DOCUMENT_KIND_TAGS,
  GROUP_DOCUMENT_ICON_CLASS,
  GROUP_DOCUMENTS_PAGE_SIZE,
  MEETING_DATED_NAME_SOURCES,
  MY_DOCUMENT_SOURCE_TAGS,
} from '@lfx-one/shared/constants';
import { GroupDocumentRow, GroupListToolbarView, MyDocumentItem, UiTableColumn } from '@lfx-one/shared/interfaces';
import { getDocumentPrimaryAction, getDocumentSourceLink } from '@lfx-one/shared/utils';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuSeparatorComponent } from '@shared/uikit/menu/menu-separator.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiPaginationComponent } from '@shared/uikit/pagination/pagination.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';
import { UiTableCellDirective } from '@shared/uikit/table/table-cell.directive';
import { UiTableComponent } from '@shared/uikit/table/table.component';
import { UiTooltipDirective } from '@shared/uikit/tooltip/tooltip.directive';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { distinctUntilChanged, map, skip } from 'rxjs';

import { CommitteeDocumentsComponent } from '../../components/committee-documents/committee-documents.component';
import { GroupListToolbarComponent } from '../group-list-toolbar/group-list-toolbar.component';
import { GroupDocumentRowPipe } from './group-document-row.pipe';

/**
 * Documents tab of the redesigned group page: the v1 documents logic with the list toolbar, a uikit table and row menus.
 * @description Inherits loading, folders, search, source filters and the add, rename and move dialogs from `CommitteeDocumentsComponent`.
 */
@Component({
  selector: 'lfx-group-documents',
  imports: [
    DatePipe,
    TitleCasePipe,
    RouterLink,
    DocumentDisplayNamePipe,
    GroupDocumentRowPipe,
    GroupListToolbarComponent,
    UiBadgeComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiMenuComponent,
    UiMenuItemComponent,
    UiMenuSeparatorComponent,
    UiModalComponent,
    UiPaginationComponent,
    UiSkeletonComponent,
    UiTableCellDirective,
    UiTableComponent,
    UiTooltipDirective,
  ],
  providers: [DialogService],
  templateUrl: './group-documents.component.html',
  host: { class: 'flex flex-col gap-[16px]', 'data-testid': 'group-documents' },
})
export class GroupDocumentsComponent extends CommitteeDocumentsComponent {
  private readonly modal = inject(UiModalService);
  private readonly dialogs = inject(DialogService);
  private readonly toast = inject(MessageService);
  private readonly kindTag = new DocumentKindTagPipe();
  private readonly deleteDialog = viewChild.required<TemplateRef<unknown>>('deleteDialog');
  private dialogRef?: DialogRef<unknown, unknown>;

  protected readonly pageSize = GROUP_DOCUMENTS_PAGE_SIZE;
  protected readonly columns: UiTableColumn[] = [
    { key: 'name', header: 'Name', minWidth: '200px' },
    { key: 'origin', header: 'Group / Meeting' },
    { key: 'source', header: 'Source' },
    { key: 'sharedBy', header: 'Shared By' },
    { key: 'date', header: 'Date' },
    { key: 'actions', header: '', width: '48px', align: 'end' },
  ];
  /** What the search field shows; the inherited form holds the debounced copy. */
  protected readonly searchText = signal('');
  protected readonly deleting = signal<MyDocumentItem | null>(null);

  protected readonly views: Signal<GroupListToolbarView[]> = computed(() => {
    const counts = this.sourceCounts();
    // No counts while loading, so the switch never reads 0.
    return this.baseSourceTabOptions.map((option) => ({ value: option.id, label: option.label, count: counts ? (counts.get(option.id) ?? 0) : undefined }));
  });
  protected readonly rows: Signal<GroupDocumentRow[]> = this.initRows();
  private readonly groupUid: Signal<string | undefined> = computed(() => this.committee()?.uid);
  /** Back to the first page when the group, folder, view or search changes. */
  protected readonly page = linkedSignal({
    source: () => [this.groupUid(), this.currentFolderUid(), this.sourceTab(), this.searchQuery()],
    computation: () => 0,
  });
  protected readonly pageRows: Signal<GroupDocumentRow[]> = computed(() => {
    const rows = this.rows();
    const last = Math.max(0, Math.ceil(rows.length / this.pageSize) - 1);
    const start = Math.min(this.page(), last) * this.pageSize;
    return rows.slice(start, start + this.pageSize);
  });
  protected readonly isFiltered: Signal<boolean> = computed(() => this.sourceTab() !== 'all' || !!this.searchQuery().trim());

  public constructor() {
    super();
    // Folder, view, search and the delete confirm belong to the group they were opened for.
    toObservable(this.committee)
      .pipe(
        map((committee) => committee?.uid),
        distinctUntilChanged(),
        skip(1),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        this.closeDialog();
        this.currentFolderUid.set(null);
        this.clearSearchNow();
        this.sourceTab.set('all');
      });
    inject(DestroyRef).onDestroy(() => this.closeDialog());
  }

  protected onView(view: string | null): void {
    if (view && this.baseSourceTabOptions.some((option) => option.id === view)) this.onSourceTabChange(view);
  }

  protected onSearch(text: string): void {
    this.searchText.set(text);
    this.filterForm.controls.search.setValue(text);
  }

  /** Clears the search without the debounce, so the next group never filters by the last one's query. */
  protected clearSearchNow(): void {
    this.searchText.set('');
    // Emitting replaces any query still in the debounce, so it can't land after the reset.
    this.filterForm.controls.search.setValue('');
    this.clearSearch$.next('');
  }

  protected openFolder(doc: MyDocumentItem): void {
    this.searchText.set('');
    this.onFolderOpen(doc);
  }

  protected clearAll(): void {
    this.onSearch('');
    this.onSourceTabChange('all');
  }

  protected onRowActivate(row: Record<string, unknown>): void {
    this.run(row as GroupDocumentRow);
  }

  /** Runs the row's main action: open a folder or link, play, preview or download. */
  protected run(row: GroupDocumentRow): void {
    const action = row.primary;
    if (!action || action.disabled) return;
    if (action.kind === 'folder') this.openFolder(row.doc);
    else if (action.kind === 'preview') previewDocumentSummary(this.dialogs, row.doc);
    else if (action.kind === 'download') downloadDocument(row.doc);
    else openDocumentUrl(row.doc);
  }

  /** A folder with documents in it is never deleted: say what to do instead, as v1 did. */
  protected askDelete(doc: MyDocumentItem): void {
    if (doc.isFolder && (doc.childCount ?? 0) > 0) {
      this.toast.add({ severity: 'warn', summary: 'Folder not empty', detail: DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE });
      return;
    }
    this.closeDialog();
    this.deleting.set(doc);
    this.dialogRef = this.modal.open(this.deleteDialog(), { role: 'alertdialog', describedBy: true, autoFocus: '[data-autofocus] button' });
  }

  protected confirmDelete(): void {
    const doc = this.deleting();
    this.closeDialog();
    if (doc) this.onDocumentDelete(doc);
  }

  protected closeDialog(): void {
    this.dialogRef?.close();
    this.dialogRef = undefined;
  }

  private initRows(): Signal<GroupDocumentRow[]> {
    return computed(() => {
      const groupUid = this.committee()?.uid ?? '';
      const canEdit = this.canEdit();
      const hasFolders = this.folderOptions().length > 0;
      return this.filteredDocuments().map((doc) => {
        const kind = doc.isFolder ? undefined : (doc.documentKind ?? DOCUMENT_KIND_BY_SOURCE[doc.source]);
        const source = MY_DOCUMENT_SOURCE_TAGS[doc.source];
        // Mailing list items follow the viewer's access to the list, not the group's.
        const manageable = !!doc.manageableType && (canEdit || doc.source === 'mailing_list');
        return {
          id: doc.id,
          doc,
          icon: doc.isFolder ? 'fa-solid fa-folder' : (this.kindTag.transform(doc)?.icon ?? source?.icon ?? 'fa-light fa-file'),
          iconClass: doc.isFolder ? 'text-amber-500' : ((kind && GROUP_DOCUMENT_ICON_CLASS[kind]) ?? 'text-gray-500'),
          detail: this.detail(doc, kind === 'link'),
          sourceLink: getDocumentSourceLink(doc, groupUid),
          sourceLabel: doc.isFolder ? null : (source?.value ?? null),
          // A meeting's recording, transcript or summary keeps "Meeting" as its source and names its kind beside it.
          kindLabel: kind && MEETING_DATED_NAME_SOURCES.includes(doc.source) ? DOCUMENT_KIND_TAGS[kind].value : null,
          sharedBy: doc.uploadedBy || '—',
          primary: getDocumentPrimaryAction(doc),
          manageable,
          movable: manageable && !doc.isFolder && doc.source !== 'mailing_list' && hasFolders,
        };
      });
    });
  }

  /** A folder's item count, or the URL of a link; other rows have none. */
  private detail(doc: MyDocumentItem, isLink: boolean): string {
    if (doc.isFolder) return `${doc.childCount ?? 0} ${doc.childCount === 1 ? 'item' : 'items'}`;
    return isLink ? (doc.url ?? '') : '';
  }
}
