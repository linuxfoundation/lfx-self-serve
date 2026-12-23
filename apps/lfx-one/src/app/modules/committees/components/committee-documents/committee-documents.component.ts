// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { DocumentsTableComponent } from '@components/documents-table/documents-table.component';
import { FilterPillsComponent } from '@components/filter-pills/filter-pills.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import {
  Committee,
  CommitteeDocument,
  DocumentUpdateDialogData,
  DocumentUpdateMode,
  DocumentUpdatePatch,
  FilterPillOption,
  GroupsIOArtifact,
  MyDocumentItem,
  MyDocumentSource,
} from '@lfx-one/shared/interfaces';
import { applyDocumentUpdates, compareDocumentsByRecency, getArtifactId, mergeDocumentUpdate } from '@lfx-one/shared/utils';
import { CommitteeService } from '@services/committee.service';
import { DocumentService } from '@services/document.service';
import { MailingListService } from '@services/mailing-list.service';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, combineLatest, debounceTime, distinctUntilChanged, filter, finalize, map, merge, of, startWith, Subject, switchMap, take } from 'rxjs';

import { DocumentFormComponent } from '@components/document-form/document-form.component';
import { DocumentUpdateDialogComponent } from '@components/document-update-dialog/document-update-dialog.component';

@Component({
  selector: 'lfx-committee-documents',
  imports: [ButtonComponent, CardComponent, FilterPillsComponent, InputTextComponent, DocumentsTableComponent, ReactiveFormsModule],
  // NOTE: Do NOT provide MessageService here. It's already provided at root and a single
  // instance must back the global <p-toast /> in app.component.html. A local provider
  // creates a fresh instance whose messages never reach the root toast outlet.
  providers: [DialogService],
  templateUrl: './committee-documents.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommitteeDocumentsComponent {
  // === Services ===
  private readonly committeeService = inject(CommitteeService);
  private readonly documentService = inject(DocumentService);
  private readonly mailingListService = inject(MailingListService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogService = inject(DialogService);
  private readonly messageService = inject(MessageService);

  // === Inputs ===
  public readonly committee = input.required<Committee>();
  public readonly canEdit = input<boolean>(false);

  // === Outputs ===
  /** Emits after a document is added so the parent can refresh the tab badge count. */
  public readonly documentsChanged = output<void>();

  // === Forms ===
  protected readonly filterForm = new FormGroup({
    search: new FormControl<string>(''),
  });

  // === Subjects ===
  /** Emits immediately when the search box is programmatically cleared (e.g. on folder open),
   *  bypassing the 300 ms debounce so `searchQuery()` resets in the same tick. */
  protected readonly clearSearch$ = new Subject<string>();

  // === Writable Signals ===
  protected readonly loading = signal<boolean>(true);
  protected readonly relatedLoading = signal<boolean>(true);
  protected readonly refreshTrigger = signal<number>(0);
  /** Uids of group documents deleted in this session, hidden from the list even if a reload still returns them. */
  private readonly deletedDocumentUids = signal<ReadonlySet<string>>(new Set());
  /** Row ids of mailing list documents deleted in this session. The related list is not refetched, so they are hidden here. */
  private readonly deletedRelatedIds = signal<ReadonlySet<string>>(new Set());
  /** Mailing list documents renamed in this session, by row id, laid over the related list for the same reason. */
  private readonly renamedRelatedNames = signal<ReadonlyMap<string, string>>(new Map());
  /** Renames and moves made in this session, laid over a fetched list that may not show them yet (see `applyDocumentUpdates`). */
  private readonly updatedDocuments = signal<ReadonlyMap<string, DocumentUpdatePatch>>(new Map());
  /** Selected source pill: 'all' or a source bucket (link, file, meeting, mailing_list). */
  protected readonly sourceTab = signal<string>('all');
  /** UID of the folder the user has drilled into; null means the root view. */
  protected readonly currentFolderUid = signal<string | null>(null);

  // === Static Options ===
  protected readonly baseSourceTabOptions: FilterPillOption[] = [
    { id: 'all', label: 'All' },
    { id: 'link', label: 'Links' },
    { id: 'file', label: 'Files' },
    { id: 'meeting', label: 'Meetings' },
    { id: 'mailing_list', label: 'Mailing Lists' },
  ];

  // === Computed Signals ===
  protected readonly isLoading: Signal<boolean> = computed(() => this.loading() || this.relatedLoading());
  protected readonly searchQuery: Signal<string> = this.initSearchQuery();
  /** The list as last fetched, including rows deleted in this session that the file index may still return. */
  private readonly fetchedCommitteeDocuments: Signal<CommitteeDocument[]> = this.initFetchedCommitteeDocuments();
  /** The group's own folders, links and files, leaving out rows deleted in this session. */
  protected readonly committeeDocuments: Signal<CommitteeDocument[]> = this.initCommitteeDocuments();
  /** Meeting and mailing list documents associated with the committee (committee links are excluded; they come from committeeDocuments). */
  private readonly fetchedRelatedDocuments: Signal<MyDocumentItem[]> = this.initRelatedDocuments();
  /** The related documents with this session's mailing list deletes and renames applied, and Rename/Delete offered on the lists the viewer can write to. */
  protected readonly relatedDocuments: Signal<MyDocumentItem[]> = this.initDisplayedRelatedDocuments();
  protected readonly documents: Signal<MyDocumentItem[]> = this.initDocuments();
  private readonly flattenedDocuments: Signal<MyDocumentItem[]> = this.initFlattenedDocuments();
  /** Documents per source pill ('all' included) for the current folder and search; null while loading. */
  protected readonly sourceCounts: Signal<ReadonlyMap<string, number> | null> = this.initSourceCounts();
  protected readonly sourceTabOptions: Signal<FilterPillOption[]> = this.initSourceTabOptions();
  protected readonly filteredDocuments: Signal<MyDocumentItem[]> = this.initFilteredDocuments();
  protected readonly folderOptions: Signal<{ label: string; value: string }[]> = this.initFolderOptions();
  /** The folder the user has drilled into, used by the breadcrumb. Null when at root. */
  protected readonly currentFolder: Signal<CommitteeDocument | null> = this.initCurrentFolder();

  // === Public Methods ===
  public onDocumentsChanged(): void {
    this.refreshTrigger.update((v) => v + 1);
    this.documentsChanged.emit();
  }

  public onSourceTabChange(tab: string): void {
    this.sourceTab.set(tab);
  }

  public openAddLinkDialog(): void {
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DocumentFormComponent, {
      header: 'Add Link',
      width: '560px',
      modal: true,
      closable: true,
      data: {
        mode: 'link',
        entityType: 'committee',
        entityId: this.committee().uid,
        folders: this.folderOptions(),
        // Pre-select the folder the user is currently inside so the new link lands here
        defaultParentUid: this.currentFolderUid(),
      },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe({
      next: (result: boolean | undefined) => {
        if (result) {
          this.onDocumentsChanged();
        }
      },
    });
  }

  /** Drill into a folder shown in the table — switches the view to that folder's contents. */
  public onFolderOpen(doc: MyDocumentItem): void {
    const folderUid = doc.id.startsWith('committee_folder:') ? doc.id.slice('committee_folder:'.length) : null;
    if (folderUid) {
      // Update the form control visually without going through the debounce pipeline,
      // then immediately emit '' via clearSearch$ so searchQuery() resets in the same tick.
      this.filterForm.controls.search.setValue('', { emitEvent: false });
      this.clearSearch$.next('');
      this.currentFolderUid.set(folderUid);
    }
  }

  /** Reset the breadcrumb to the root view. */
  public onBreadcrumbHome(): void {
    this.currentFolderUid.set(null);
  }

  public openNewFolderDialog(): void {
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DocumentFormComponent, {
      header: 'New Folder',
      width: '560px',
      modal: true,
      closable: true,
      data: {
        mode: 'folder',
        entityType: 'committee',
        entityId: this.committee().uid,
      },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe({
      next: (result: boolean | undefined) => {
        if (result) {
          this.onDocumentsChanged();
        }
      },
    });
  }

  /** Deletes a group document the user already confirmed in the table, then refreshes the list. */
  public onDocumentDelete(doc: MyDocumentItem): void {
    const type = doc.manageableType;
    if (!type) return;

    if (doc.source === 'mailing_list') {
      this.deleteMailingListDocument(doc);
      return;
    }

    // Row ids are `committee_<type>:<uid>`.
    const documentUid = doc.id.slice(doc.id.indexOf(':') + 1);

    this.committeeService
      .deleteCommitteeDocument(this.committee().uid, documentUid, type)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `"${doc.name}" was deleted.` });
          this.deletedDocumentUids.update((uids) => new Set(uids).add(documentUid));
          this.onDocumentsChanged();
        },
        error: (err: HttpErrorResponse) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Delete failed',
            detail: getHttpErrorDetail(err, `Failed to delete "${doc.name}". Please try again.`),
          });
        },
      });
  }

  /** Opens the rename dialog for a group document the user picked in the table. */
  public onDocumentRename(doc: MyDocumentItem): void {
    if (doc.source === 'mailing_list') {
      this.openMailingListRenameDialog(doc);
      return;
    }
    this.openUpdateDialog(doc, 'rename');
  }

  /** Opens the move dialog for a group file or link the user picked in the table. */
  public onDocumentMove(doc: MyDocumentItem): void {
    this.openUpdateDialog(doc, 'move');
  }

  public openUploadFileDialog(): void {
    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DocumentFormComponent, {
      header: 'Upload Files',
      width: '560px',
      modal: true,
      // File mode can partially succeed mid-batch; the header close icon bypasses the form's
      // own success-aware close result, so route dismissal only through Cancel/Done.
      // closeOnEscape defaults to true independently of closable — must be disabled too.
      closable: false,
      closeOnEscape: false,
      data: {
        mode: 'file',
        entityType: 'committee',
        entityId: this.committee().uid,
        folders: this.folderOptions(),
        defaultParentUid: this.currentFolderUid(),
      },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe({
      next: (result: boolean | undefined) => {
        if (result) {
          this.onDocumentsChanged();
        }
      },
    });
  }

  // === Private Initializers ===
  private initSearchQuery(): Signal<string> {
    return toSignal(
      merge(
        this.filterForm.controls.search.valueChanges.pipe(
          debounceTime(300),
          map((v) => v ?? '')
        ),
        this.clearSearch$
      ).pipe(distinctUntilChanged(), startWith('')),
      { initialValue: '' }
    );
  }

  /**
   * Derives the displayed `MyDocumentItem[]` from `committeeDocuments()` (the canonical
   * committee-scoped fetch backed by upstream `/folders`, `/links`, and indexed
   * `committee_document` resources). Previously this used `documentService.getMyDocuments()`
   * which queries the `committee_link` indexer type and explicitly filters out items without
   * a URL — that silently dropped folders and never included uploaded files.
   *
   * The list is scoped by `currentFolderUid()` for drill-down navigation:
   * - **Root view (currentFolderUid === null):** show folders and any orphan
   *   items (no parent or parent deleted). Folders display a child count and are clickable.
   * - **Inside a folder (currentFolderUid set):** show only items whose `parent_uid` matches.
   */
  private initDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const committee = this.committee();
      const docs = this.committeeDocuments();
      const committeeUid = committee?.uid;
      const groupName = committee?.name ?? '';
      const currentFolderUid = this.currentFolderUid();

      const folders = docs.filter((d) => d.type === 'folder');
      const nonFolders = docs.filter((d) => d.type !== 'folder');
      const folderUids = new Set(folders.map((f) => f.uid));

      // Folder view — show only direct children of the selected folder.
      if (currentFolderUid) {
        return nonFolders.filter((d) => d.parent_uid === currentFolderUid).map((d) => this.toDisplayItem(d, committeeUid, groupName, false));
      }

      // Root view — folders (with child counts) followed by orphan items.
      const childCountByFolder = new Map<string, number>();
      for (const item of nonFolders) {
        if (item.parent_uid && folderUids.has(item.parent_uid)) {
          childCountByFolder.set(item.parent_uid, (childCountByFolder.get(item.parent_uid) ?? 0) + 1);
        }
      }

      const ordered: MyDocumentItem[] = [];
      for (const folder of folders) {
        ordered.push({
          ...this.toDisplayItem(folder, committeeUid, groupName, false),
          isFolder: true,
          childCount: childCountByFolder.get(folder.uid) ?? 0,
        });
      }

      // Orphans are listed after the folders so newly uploaded files don't disappear.
      const orphans = nonFolders.filter((d) => !d.parent_uid || !folderUids.has(d.parent_uid));
      for (const orphan of orphans) {
        ordered.push(this.toDisplayItem(orphan, committeeUid, groupName, false));
      }

      ordered.push(...this.relatedDocuments());

      return ordered;
    });
  }

  /** Every group document and related document as a flat list — folders included, folder contents not nested. */
  private initFlattenedDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const committee = this.committee();
      const committeeUid = committee?.uid;
      const groupName = committee?.name ?? '';
      const allDocs = this.committeeDocuments();
      const folderUids = new Set(allDocs.filter((d) => d.type === 'folder').map((f) => f.uid));
      const childCountByFolder = new Map<string, number>();
      for (const item of allDocs) {
        if (item.type !== 'folder' && item.parent_uid && folderUids.has(item.parent_uid)) {
          childCountByFolder.set(item.parent_uid, (childCountByFolder.get(item.parent_uid) ?? 0) + 1);
        }
      }
      return [
        ...allDocs.map((d) => ({
          ...this.toDisplayItem(d, committeeUid, groupName, false),
          isFolder: d.type === 'folder',
          ...(d.type === 'folder' ? { childCount: childCountByFolder.get(d.uid) ?? 0 } : {}),
        })),
        ...this.relatedDocuments(),
      ];
    });
  }

  private initSourceCounts(): Signal<ReadonlyMap<string, number> | null> {
    return computed(() => {
      // Don't count while either list is still loading.
      if (this.isLoading()) return null;
      const query = this.searchQuery().toLowerCase().trim();
      // At the root the counts cover every document in the group, including those inside folders,
      // since choosing a pill lists them flat; inside a folder they cover that folder's contents.
      // Folders are structural navigation, not content, so they are not counted.
      const base = this.currentFolderUid() ? this.documents() : this.flattenedDocuments();
      const rows = base.filter((doc) => !doc.isFolder && this.matchesSearch(doc, query));
      const counts = new Map<string, number>([['all', rows.length]]);
      for (const doc of rows) {
        const bucket = this.sourceBucket(doc);
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
      }
      return counts;
    });
  }

  private initSourceTabOptions(): Signal<FilterPillOption[]> {
    return computed(() => {
      const counts = this.sourceCounts();
      if (!counts) return this.baseSourceTabOptions;
      // Zero counts keep the plain label.
      return this.baseSourceTabOptions.map((option) => {
        const count = counts.get(option.id) ?? 0;
        return count > 0 ? { ...option, label: `${option.label} (${count})` } : option;
      });
    });
  }

  private initFilteredDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const query = this.searchQuery().toLowerCase().trim();
      const tab = this.sourceTab();
      // At the root, a search or a source pill lists every matching document flat so items
      // inside folders can be found without knowing where they live. Inside a folder the
      // folder-scoped view is used, so the empty-state message and breadcrumb stay accurate.
      const flatten = !this.currentFolderUid() && (!!query || tab !== 'all');
      const base = flatten ? this.flattenedDocuments() : this.documents();
      // Folders first (alphabetical), then documents newest first — the same order as the project documents page.
      return [...base].sort(compareDocumentsByRecency).filter((doc) => {
        if (!this.matchesSearch(doc, query)) return false;
        if (tab === 'all') return true;
        // Folder rows are structural navigation: kept in the folder-scoped view, hidden once a pill lists documents flat.
        return doc.isFolder ? !flatten : this.sourceBucket(doc) === tab;
      });
    });
  }

  private matchesSearch(doc: MyDocumentItem, query: string): boolean {
    return !query || doc.name.toLowerCase().includes(query) || (doc.groupOrMeetingName ?? '').toLowerCase().includes(query);
  }

  /**
   * Buckets a row by where it came from. The group's own documents keep their link/file kind;
   * everything else comes from the related fetch — mailing list artifacts, or meeting
   * attachments, recordings, transcripts and summaries (the "Meetings" bucket).
   */
  private sourceBucket(doc: MyDocumentItem): string {
    if (doc.id.startsWith('committee_')) return doc.source;
    return doc.source === 'mailing_list' ? 'mailing_list' : 'meeting';
  }

  /**
   * The fetched list without the rows deleted in this session, and with the renames and moves made in it. Files are
   * read through an index that updates after the write returns, so the refetch right after can still contain a deleted
   * row or an old name or folder; applying what this session did keeps the list right (and the folder's child count)
   * until the index catches up.
   */
  private initCommitteeDocuments(): Signal<CommitteeDocument[]> {
    return computed(() => {
      const deleted = this.deletedDocumentUids();
      const fetched = deleted.size === 0 ? this.fetchedCommitteeDocuments() : this.fetchedCommitteeDocuments().filter((doc) => !deleted.has(doc.uid));
      return applyDocumentUpdates(fetched, this.updatedDocuments());
    });
  }

  private initFetchedCommitteeDocuments(): Signal<CommitteeDocument[]> {
    return toSignal(
      combineLatest([toObservable(this.committee), toObservable(this.refreshTrigger)]).pipe(
        filter(([committee]) => !!committee?.uid),
        switchMap(([committee]) => {
          this.loading.set(true);
          return this.committeeService.getCommitteeDocuments(committee.uid).pipe(finalize(() => this.loading.set(false)));
        })
      ),
      { initialValue: [] as CommitteeDocument[] }
    );
  }

  private initDisplayedRelatedDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const deleted = this.deletedRelatedIds();
      const renamed = this.renamedRelatedNames();
      return this.fetchedRelatedDocuments()
        .filter((item) => !deleted.has(item.id))
        .map((item) => {
          if (item.source !== 'mailing_list') return item;
          const manageableType = item.mailingListUid && item.mailingListWritable ? item.documentKind : undefined;
          return {
            ...item,
            name: renamed.get(item.id) ?? item.name,
            manageableType: manageableType === 'link' || manageableType === 'file' ? manageableType : undefined,
          };
        });
    });
  }

  /** Removes a mailing list document from LFX the user already confirmed in the table. The Groups.io message is untouched. */
  private deleteMailingListDocument(doc: MyDocumentItem): void {
    // Row ids are `groupsio_artifact:<artifact id>`.
    this.mailingListService
      .deleteArtifact(doc.mailingListUid ?? '', getArtifactId(doc.id))
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `"${doc.name}" was deleted.` });
          this.deletedRelatedIds.update((ids) => new Set(ids).add(doc.id));
          this.documentsChanged.emit();
        },
        error: (err: HttpErrorResponse) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Delete failed',
            detail: getHttpErrorDetail(err, `Failed to delete "${doc.name}". Please try again.`),
          });
        },
      });
  }

  private openMailingListRenameDialog(doc: MyDocumentItem): void {
    const type = doc.manageableType;
    if (!type) return;

    const data: DocumentUpdateDialogData = {
      mode: 'rename',
      entityType: 'mailing_list',
      entityId: doc.mailingListUid ?? '',
      documentUid: getArtifactId(doc.id),
      documentType: type,
      name: doc.name,
      parentUid: null,
      folders: [],
    };

    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DocumentUpdateDialogComponent, {
      header: `Rename ${type}`,
      width: '480px',
      modal: true,
      closable: true,
      data,
    });

    dialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((updated: GroupsIOArtifact | undefined) => {
      if (!updated?.name) return;
      const name = updated.name;
      this.messageService.add({ severity: 'success', summary: 'Renamed', detail: `"${name}" was updated.` });
      this.renamedRelatedNames.update((names) => new Map(names).set(doc.id, name));
    });
  }

  private initRelatedDocuments(): Signal<MyDocumentItem[]> {
    return toSignal(
      // Keyed on the committee uid only: adding a link, folder or file can't change meeting or mailing list items.
      toObservable(this.committee).pipe(
        map((committee) => committee?.uid),
        filter((uid): uid is string => !!uid),
        distinctUntilChanged(),
        switchMap((uid) => {
          this.relatedLoading.set(true);
          return this.documentService.getMyDocuments(null, uid).pipe(
            map((items) => items.filter((item) => !item.id.startsWith('committee_link:'))),
            catchError((err: { status?: number }) => {
              console.warn('Failed to load related committee documents', err?.status);
              return of([] as MyDocumentItem[]);
            }),
            finalize(() => this.relatedLoading.set(false))
          );
        })
      ),
      { initialValue: [] as MyDocumentItem[] }
    );
  }

  /**
   * Maps an upstream-shaped CommitteeDocument to the unified MyDocumentItem the table renders.
   * Folders use source `'link'` as a placeholder (the row is rendered via `isFolder` and
   * skipped by the Source filter — see `initFilteredDocuments`). Files get a `downloadUrl`
   * pointing at the BFF streaming endpoint.
   */
  private toDisplayItem(doc: CommitteeDocument, committeeUid: string | undefined, groupName: string, isChild: boolean): MyDocumentItem {
    const isFile = doc.type === 'file';
    const ownerCommitteeUid = committeeUid ?? doc.committee_uid ?? '';
    return {
      id: `committee_${doc.type}:${doc.uid}`,
      name: doc.name,
      source: (isFile ? 'file' : 'link') as MyDocumentSource,
      foundationName: '',
      // Intentionally undefined for committee documents — committee.project_uid may be a
      // sub-project, not a foundation, so populating this would mislabel any downstream
      // consumer that uses it for foundation-scoped routing. The column is hidden here.
      foundationUid: undefined,
      groupOrMeetingName: groupName,
      groupOrMeetingUid: ownerCommitteeUid,
      date: doc.created_at ?? doc.updated_at ?? '',
      url: doc.url,
      attachmentUid: isFile ? doc.uid : undefined,
      fileType: doc.mime_type,
      parentUid: doc.parent_uid,
      isChild,
      downloadUrl: isFile && ownerCommitteeUid ? `/api/committees/${ownerCommitteeUid}/documents/${doc.uid}/download` : undefined,
      uploadedBy: doc.uploaded_by,
      manageableType: doc.type,
    };
  }

  private initFolderOptions(): Signal<{ label: string; value: string }[]> {
    return computed(() =>
      this.committeeDocuments()
        .filter((doc) => doc.type === 'folder')
        .map((folder) => ({ label: folder.name, value: folder.uid }))
    );
  }

  private initCurrentFolder(): Signal<CommitteeDocument | null> {
    return computed(() => {
      const uid = this.currentFolderUid();
      if (!uid) return null;
      return this.committeeDocuments().find((doc) => doc.type === 'folder' && doc.uid === uid) ?? null;
    });
  }

  private openUpdateDialog(doc: MyDocumentItem, mode: DocumentUpdateMode): void {
    const type = doc.manageableType;
    if (!type) return;

    // Row ids are `committee_<type>:<uid>`.
    const documentUid = doc.id.slice(doc.id.indexOf(':') + 1);
    const current = this.committeeDocuments().find((d) => d.uid === documentUid);
    const data: DocumentUpdateDialogData = {
      mode,
      entityType: 'committee',
      entityId: this.committee().uid,
      documentUid,
      documentType: type,
      name: current?.name ?? doc.name,
      parentUid: current?.parent_uid ?? null,
      folders: this.folderOptions(),
    };

    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DocumentUpdateDialogComponent, {
      header: `${mode === 'rename' ? 'Rename' : 'Move'} ${type}`,
      width: '480px',
      modal: true,
      closable: true,
      data,
    });

    dialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((updated: CommitteeDocument | undefined) => {
      if (!updated) return;
      this.messageService.add({ severity: 'success', summary: mode === 'rename' ? 'Renamed' : 'Moved', detail: `"${updated.name}" was updated.` });
      // Both fields come from the response, the full record: a patch holding only one would carry the other's old value under a newer timestamp.
      this.updatedDocuments.update((patches) =>
        mergeDocumentUpdate(patches, documentUid, { name: updated.name, parent_uid: updated.parent_uid ?? null, updated_at: updated.updated_at })
      );
      this.onDocumentsChanged();
    });
  }
}
