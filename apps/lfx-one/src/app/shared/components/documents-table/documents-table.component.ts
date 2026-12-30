// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { MenuComponent } from '@components/menu/menu.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE } from '@lfx-one/shared/constants';
import { GroupLinkState, MyDocumentItem, MyDocumentTableRow } from '@lfx-one/shared/interfaces';
import { getDocumentSourceLink } from '@lfx-one/shared/utils';
import { DocumentDisplayNamePipe } from '@app/shared/pipes/document-display-name.pipe';
import { DocumentKindTagPipe } from '@app/shared/pipes/document-kind-tag.pipe';
import { MyDocumentSourceTagPipe } from '@app/shared/pipes/my-document-source-tag.pipe';
import { downloadDocument as downloadDocumentFile, openDocumentUrl, previewDocumentSummary } from '@app/shared/utils/document-actions.util';
import { ConfirmationService, MenuItem, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogService } from 'primeng/dynamicdialog';
import { TooltipModule } from 'primeng/tooltip';

@Component({
  selector: 'lfx-documents-table',
  imports: [
    TableComponent,
    TagComponent,
    ButtonComponent,
    DatePipe,
    MyDocumentSourceTagPipe,
    DocumentKindTagPipe,
    DocumentDisplayNamePipe,
    TooltipModule,
    RouterLink,
    MenuComponent,
    ConfirmDialogModule,
  ],
  // NOTE: MessageService is deliberately not provided here: a single root instance must back the global <p-toast />.
  providers: [DialogService, ConfirmationService],
  templateUrl: './documents-table.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentsTableComponent {
  private readonly dialogService = inject(DialogService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  public readonly documents = input<MyDocumentItem[]>([]);
  public readonly loading = input<boolean>(false);
  public readonly showFoundation = input<boolean>(true);
  // The Group / Meeting / List and Source columns say where a document came from. A page whose rows all come from one place
  // (a single mailing list's page, for instance) hides them, since they would repeat the same value on every row.
  public readonly showOrigin = input<boolean>(true);
  public readonly testIdPrefix = input<string>('documents');
  public readonly emptyMessage = input<string>('No documents found');
  // The group whose own Documents tab this is; its name is plain text instead of a link to the page the user is already on.
  public readonly currentGroupUid = input<string>('');
  // Navigation state for group links, so the group page returns to the documents page. Meeting and mailing list pages take none.
  public readonly groupLinkState = input<GroupLinkState | null>(null);

  // Whether the viewer may change the documents shown. Rows still need `manageableType` set by the page to get actions.
  public readonly canManage = input<boolean>(false);

  /** Disables Delete on every manageable row, for a viewer the server refuses these writes, such as while impersonating (#7869). */
  public readonly blockDelete = input<boolean>(false);

  /** Disables Rename in the same way, on a page whose rename the server refuses (#7900). */
  public readonly blockRename = input<boolean>(false);

  /** The folders a document could be moved into. "Move to…" is offered only on non-folder rows, and only when there is a folder to move to. */
  public readonly folders = input<{ label: string; value: string }[]>([]);

  /** Emitted when the user picks Rename on a manageable row. The page opens the dialog and keeps the result. */
  public readonly documentRename = output<MyDocumentItem>();
  /** Emitted when the user picks "Move to…" on a manageable file or link row. */
  public readonly documentMove = output<MyDocumentItem>();
  /** Emitted when a row with `isFolder: true` is clicked. Consumers use this to drill into the folder. */
  public readonly folderOpen = output<MyDocumentItem>();
  /** Emitted after the user confirms deleting a manageable row. The page makes the API call and refreshes. */
  public readonly documentDelete = output<MyDocumentItem>();

  /** The row whose actions menu is open, so its button can report `aria-expanded`. */
  protected readonly openMenuRowId = signal<string | null>(null);

  /** A mailing list row's actions follow the viewer's access to that list, not the page's, so they can appear when the page itself can't manage. */
  protected readonly showManageColumn = computed(
    () => this.canManage() || this.documents().some((doc) => doc.source === 'mailing_list' && !!doc.manageableType)
  );
  protected readonly colSpan = computed(() => (this.showFoundation() ? 7 : 6) - (this.showOrigin() ? 0 : 2));
  protected readonly hasDocuments = computed(() => this.documents().length > 0);
  protected readonly rows: Signal<MyDocumentTableRow[]> = this.initRows();
  /** Each manageable row's own menu items, keyed by row id, so a menu can only ever act on the row it belongs to. */
  protected readonly manageMenus: Signal<Map<string, MenuItem[]>> = this.initManageMenus();
  // Widen the Actions column (and narrow Name by the same amount) only when a row can show the extra menu button.
  // Hiding the origin columns hands their width (Group / Meeting / List plus Source) to Name as well.
  protected readonly nameColumnClass = computed(() => {
    const manage = this.showManageColumn();
    if (this.showFoundation()) {
      if (this.showOrigin()) return manage ? 'w-[24%]' : 'w-[28%]';
      return manage ? 'w-[51%]' : 'w-[55%]';
    }
    if (this.showOrigin()) return manage ? 'w-[36%]' : 'w-[40%]';
    return manage ? 'w-[66%]' : 'w-[70%]';
  });
  protected readonly actionsColumnClass = computed(() => (this.showManageColumn() ? 'w-[9%]' : 'w-[5%]'));

  // The click is left to bubble: PrimeNG closes an open popup from its document click listener, so stopping it here
  // would leave another row's menu open when this one opens.
  protected toggleManageMenu(event: Event, menu: MenuComponent): void {
    menu.toggle(event);
  }

  protected onManageMenuShow(rowId: string): void {
    this.openMenuRowId.set(rowId);
  }

  // Clear only if the flag is still this row's: when another row's menu opens, its show can arrive before this hide.
  protected onManageMenuHide(rowId: string): void {
    this.openMenuRowId.update((openId) => (openId === rowId ? null : openId));
  }

  protected onFolderClick(doc: MyDocumentItem): void {
    this.folderOpen.emit(doc);
  }

  protected openDocument(doc: MyDocumentItem): void {
    openDocumentUrl(doc);
  }

  protected previewSummary(doc: MyDocumentItem): void {
    previewDocumentSummary(this.dialogService, doc);
  }

  protected downloadDocument(doc: MyDocumentItem): void {
    downloadDocumentFile(doc);
  }

  private initRows(): Signal<MyDocumentTableRow[]> {
    return computed(() => this.documents().map((doc) => ({ ...doc, sourceLink: getDocumentSourceLink(doc, this.currentGroupUid()) })));
  }

  private initManageMenus(): Signal<Map<string, MenuItem[]>> {
    return computed(() => {
      const menus = new Map<string, MenuItem[]>();
      for (const doc of this.documents()) {
        if (!doc.manageableType) continue;
        const items: MenuItem[] = [{ label: 'Rename', icon: 'fa-light fa-pen', disabled: this.blockRename(), command: () => this.documentRename.emit(doc) }];
        // A mailing list document lives on the list, not in a folder, so it can't be moved.
        if (!doc.isFolder && doc.source !== 'mailing_list' && this.folders().length > 0) {
          items.push({ label: 'Move to…', icon: 'fa-light fa-folder-arrow-down', command: () => this.documentMove.emit(doc) });
        }
        items.push({
          label: 'Delete',
          icon: 'fa-light fa-trash',
          styleClass: 'text-red-600',
          disabled: this.blockDelete(),
          command: () => this.onDeleteClick(doc),
        });
        menus.set(doc.id, items);
      }
      return menus;
    });
  }

  private onDeleteClick(doc: MyDocumentItem): void {
    if (!doc.manageableType || this.blockDelete()) return;

    // A folder with documents in it is never deleted: say what to do instead. The BFF enforces this too.
    if (doc.isFolder && (doc.childCount ?? 0) > 0) {
      this.messageService.add({ severity: 'warn', summary: 'Folder not empty', detail: DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE });
      return;
    }

    this.confirmationService.confirm({
      header: `Delete ${doc.manageableType}`,
      message:
        doc.source === 'mailing_list'
          ? `Remove "${doc.name}" from LFX? It stays on the Groups.io message, and this can't be undone.`
          : `Delete "${doc.name}"? This can't be undone.`,
      icon: 'fa-light fa-triangle-exclamation',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm',
      accept: () => this.documentDelete.emit(doc),
    });
  }
}
