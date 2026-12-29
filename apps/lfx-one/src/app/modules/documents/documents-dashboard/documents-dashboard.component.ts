// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { CardTabsBarComponent } from '@components/card-tabs-bar/card-tabs-bar.component';
import { DocumentsTableComponent } from '@components/documents-table/documents-table.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { SelectComponent } from '@components/select/select.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import { COMMITTEE_LABEL, DOCUMENT_LABEL, MEETING_GROUP_SOURCES } from '@lfx-one/shared/constants';
import {
  DocumentFormMode,
  DocumentUpdateDialogData,
  DocumentUpdateMode,
  DocumentUpdatePatch,
  FilterPillOption,
  GroupLinkState,
  MyDocumentItem,
  MyDocumentSource,
  MyDocumentTableRow,
  ProjectContext,
  ProjectDocument,
  ProjectDocumentSource,
  ProjectDocumentType,
} from '@lfx-one/shared/interfaces';
import {
  applyDocumentUpdates,
  compareDocumentsByRecency,
  getArtifactId,
  getDocumentSourceLink,
  mergeDocumentUpdate,
  resolveProjectDocumentKind,
} from '@lfx-one/shared/utils';
import { DocumentService } from '@services/document.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { combineLatest, catchError, debounceTime, distinctUntilChanged, finalize, map, merge, Observable, of, startWith, Subject, switchMap, take } from 'rxjs';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { MyDocumentSourceTagPipe } from '@app/shared/pipes/my-document-source-tag.pipe';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { SkeletonModule } from 'primeng/skeleton';
import { TooltipModule } from 'primeng/tooltip';

import { DocumentFormComponent } from '@components/document-form/document-form.component';
import { DocumentUpdateDialogComponent } from '@components/document-update-dialog/document-update-dialog.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

@Component({
  selector: 'lfx-documents-dashboard',
  imports: [
    CardComponent,
    CardTabsBarComponent,
    ButtonComponent,
    DocumentsTableComponent,
    InputTextComponent,
    SelectComponent,
    TableComponent,
    TagComponent,
    ReactiveFormsModule,
    DatePipe,
    MyDocumentSourceTagPipe,
    EmptyStateComponent,
    SkeletonModule,
    TooltipModule,
    PageHeaderComponent,
    RouterLink,
  ],
  // NOTE: Do NOT provide MessageService here. It's already provided at root and a single
  // instance must back the global <p-toast /> in app.component.html. A local provider
  // creates a fresh instance whose messages never reach the root toast outlet.
  providers: [DialogService],
  templateUrl: './documents-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentsDashboardComponent {
  // === Services ===
  private readonly documentService = inject(DocumentService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly lensService = inject(LensService);
  private readonly personaService = inject(PersonaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogService = inject(DialogService);
  private readonly projectService = inject(ProjectService);
  private readonly mailingListService = inject(MailingListService);
  private readonly messageService = inject(MessageService);

  /** Project and mailing list document writes are refused while impersonating (#7869). */
  protected readonly impersonating = inject(UserService).impersonating;

  // === Constants ===
  protected readonly documentLabel = DOCUMENT_LABEL;
  protected readonly pageTitle = DOCUMENT_LABEL.plural;
  protected readonly sourceTabOptions: FilterPillOption[] = [
    { id: 'all', label: 'All Sources' },
    { id: 'link', label: 'Links' },
    { id: 'meeting', label: 'Meetings' },
    { id: 'mailing_list', label: 'Mailing Lists' },
  ];

  // === Forms ===
  protected readonly filterForm = new FormGroup({
    search: new FormControl<string>(''),
    foundation: new FormControl<string | null>(null),
    group: new FormControl<string | null>(null),
    meeting: new FormControl<string | null>(null),
    mailingList: new FormControl<string | null>(null),
  });

  /** Source pills for the Project / Foundation lens — filter by subsystem origin. */
  private readonly baseProjectSourceTabOptions: FilterPillOption[] = [
    { id: 'all', label: 'All' },
    { id: 'project', label: 'Project' },
    { id: 'committee', label: COMMITTEE_LABEL.plural },
    { id: 'meeting', label: 'Meetings' },
    { id: 'mailing_list', label: 'Mailing Lists' },
  ];

  // === Subjects ===
  /** Emits immediately when the search box is programmatically cleared (e.g. on folder open),
   *  bypassing the 300 ms debounce so `searchQuery()` resets in the same tick. */
  private readonly clearSearch$ = new Subject<string>();

  // === Writable Signals ===
  protected readonly loading = signal<boolean>(true);
  protected readonly sourceTab = signal<string>('all');
  /** Project-mode source pill: 'all' or a subsystem bucket (project, committee, meeting, mailing_list). */
  protected readonly projectSourceTab = signal<string>('all');
  /** Bumped after a successful upload/folder/link create so the document list re-fetches. */
  protected readonly refreshTrigger = signal<number>(0);
  /** Uids of project documents deleted in this session, hidden from the list even if a reload still returns them. */
  private readonly deletedDocumentUids = signal<ReadonlySet<string>>(new Set());
  /** Renames and moves made in this session, laid over a fetched list that may not show them yet (see `applyDocumentUpdates`). */
  private readonly updatedDocuments = signal<ReadonlyMap<string, DocumentUpdatePatch>>(new Map());
  /** UID of the folder the user has drilled into; null means the root view (project mode only). */
  protected readonly currentFolderUid = signal<string | null>(null);

  // === Computed Signals ===
  protected readonly project = this.projectContextService.activeContext;
  protected readonly activeLens = this.lensService.activeLens;
  protected readonly personaLoaded = this.personaService.personaLoaded;
  // Toolbar gated on project-scope (so it can't render under the legacy aggregator, no-op clicks)
  // and on write access — the upload/folder/link-create endpoints all require project.writer (GH-305).
  // Also matches activeProject() against the current project uid, like the project staff card and
  // newsletter audience step gates — canWrite() can still reflect the previous project while the
  // new one's details are loading (ProjectContextService.initActiveProjectDetails()), so without the
  // uid check the toolbar could stay visible after switching into a read-only project.
  protected readonly canUpload = computed(
    () => this.useProjectSource() && this.projectContextService.canWrite() && this.projectContextService.activeProject()?.uid === this.project()?.uid
  );
  /**
   * True when the dashboard is project-scoped (Project / Foundation lens with active context).
   *
   * Prefers `activeRouteLensKind` (set by `projectQueryParamGuard` before the route activates)
   * over `activeLens()` so that deep-linking or navigating to `/foundation/documents` or
   * `/project/documents` while the global lens is 'me' or 'org' still enables the project-source
   * path. `activeLens()` reflects the user's globally-selected lens and is unaffected by route
   * navigation alone, while `activeRouteLensKind` is scoped to the current route declaration.
   */
  protected readonly useProjectSource = computed(() => {
    if (!this.project()?.uid) return false;
    const routeLensKind = this.projectContextService.activeRouteLensKind();
    if (routeLensKind) {
      return routeLensKind === 'project' || routeLensKind === 'foundation';
    }
    const lens = this.activeLens();
    return lens === 'project' || lens === 'foundation';
  });
  protected readonly searchQuery: Signal<string> = this.initSearchQuery();
  protected readonly foundationFilter: Signal<string | null> = this.initFoundationFilter();
  protected readonly groupFilter: Signal<string | null> = this.initGroupFilter();
  protected readonly meetingFilter: Signal<string | null> = this.initMeetingFilter();
  protected readonly mailingListFilter: Signal<string | null> = this.initMailingListFilter();
  /** The list as last fetched, including rows deleted in this session that the index may still return. */
  private readonly fetchedProjectDocuments: Signal<ProjectDocument[]> = this.initFetchedProjectDocuments();
  /** Raw project documents (pre-derivation) — used for folder/orphan structure + folder picker options. Leaves out rows deleted in this session. */
  protected readonly rawProjectDocuments: Signal<ProjectDocument[]> = this.initRawProjectDocuments();
  /** Aggregator-fed documents, used only when no project context is selected. */
  protected readonly legacyDocuments: Signal<MyDocumentItem[]> = this.initLegacyDocuments();
  protected readonly documents: Signal<MyDocumentItem[]> = this.initDocuments();
  /** Rows for the current view (root, folder, or root-wide search) before search/source/legacy filters. */
  private readonly viewDocuments: Signal<MyDocumentItem[]> = this.initViewDocuments();
  protected readonly projectSourceTabOptions: Signal<FilterPillOption[]> = this.initProjectSourceTabOptions();
  protected readonly filteredDocuments: Signal<MyDocumentItem[]> = this.initFilteredDocuments();
  protected readonly documentRows: Signal<MyDocumentTableRow[]> = this.initDocumentRows();
  // Group links return to this page. Documents has no Me-lens page, and the global lens can still be Me on a project route, so the Me lens is never restored.
  protected readonly groupLinkState: GroupLinkState = { backLabel: DOCUMENT_LABEL.plural, backPath: '/documents', fromMeLens: false };
  protected readonly rppOptions = computed<number[] | undefined>(() => (this.filteredDocuments().length > 10 ? [10, 25, 50] : undefined));
  protected readonly foundationOptions: Signal<{ label: string; value: string | null }[]> = this.initFoundationOptions();
  protected readonly groupOptions: Signal<{ label: string; value: string | null }[]> = this.initGroupOptions();
  protected readonly meetingOptions: Signal<{ label: string; value: string | null }[]> = this.initMeetingOptions();
  protected readonly mailingListOptions: Signal<{ label: string; value: string | null }[]> = this.initMailingListOptions();
  /** Folder options for the upload/link dialog (project mode only). */
  protected readonly folderOptions: Signal<{ label: string; value: string }[]> = this.initFolderOptions();
  /** The folder the user has drilled into (project mode), used by the breadcrumb. Null at root. */
  protected readonly currentFolder: Signal<ProjectDocument | null> = this.initCurrentFolder();
  // Branch on documents() (post-drilldown) so an empty folder doesn't read "No results found" with no filter active.
  protected readonly projectEmptyMessage = computed(() => {
    if (this.documents().length === 0) {
      return this.currentFolder() ? 'This folder is empty' : 'No documents yet';
    }
    return 'No results found';
  });

  /** Shown when this viewer would otherwise have an edit action: the upload toolbar, or a mailing list row they can manage. */
  protected readonly showImpersonationNote = computed(
    () => this.impersonating() && (this.canUpload() || this.documents().some((doc) => doc.source === 'mailing_list' && !!doc.manageableType))
  );

  // === Protected Methods ===
  protected onSourceTabChange(tab: string): void {
    this.sourceTab.set(tab);
  }

  protected onProjectSourceTabChange(tab: string): void {
    this.projectSourceTab.set(tab);
  }

  protected resetFilters(): void {
    this.filterForm.reset({ search: '', foundation: null, group: null, meeting: null, mailingList: null });
    this.sourceTab.set('all');
    this.projectSourceTab.set('all');
  }

  protected openDocument(doc: MyDocumentItem): void {
    if (!doc.url) return;
    try {
      const url = new URL(doc.url);
      if (['http:', 'https:'].includes(url.protocol)) {
        window.open(doc.url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      // Invalid URL — silently ignore
    }
  }

  /** Drill into a folder shown in the table — switches the view to that folder's contents. */
  protected onFolderOpen(doc: MyDocumentItem): void {
    const folderUid = doc.id.startsWith('project_folder:') ? doc.id.slice('project_folder:'.length) : null;
    if (folderUid) {
      // Update the form control visually without going through the debounce pipeline,
      // then immediately emit '' via clearSearch$ so searchQuery() resets in the same tick.
      this.filterForm.controls.search.setValue('', { emitEvent: false });
      this.clearSearch$.next('');
      this.currentFolderUid.set(folderUid);
    }
  }

  /** Reset the breadcrumb to the root view. */
  protected onBreadcrumbHome(): void {
    this.currentFolderUid.set(null);
  }

  /** Opens the rename dialog for a project document the user picked in the table. */
  protected onDocumentRename(doc: MyDocumentItem): void {
    this.openUpdateDialog(doc, 'rename');
  }

  /** Opens the move dialog for a project file or link the user picked in the table. */
  protected onDocumentMove(doc: MyDocumentItem): void {
    this.openUpdateDialog(doc, 'move');
  }

  /** Deletes a project document the user already confirmed in the table, then refreshes the list. */
  protected onDocumentDelete(doc: MyDocumentItem): void {
    const projectUid = this.project()?.uid;
    const type = doc.manageableType;
    if (!projectUid || !type) return;

    // Row ids are `project_<type>:<uid>`.
    const documentUid = doc.id.slice(doc.id.indexOf(':') + 1);

    this.deleteDocument(doc, projectUid, documentUid, type)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `"${doc.name}" was deleted.` });
          this.deletedDocumentUids.update((uids) => new Set(uids).add(documentUid));
          this.refreshTrigger.update((v) => v + 1);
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

  protected openUploadFileDialog(): void {
    this.openDocumentDialog('file', 'Upload Files');
  }

  protected openNewFolderDialog(): void {
    this.openDocumentDialog('folder', 'New Folder');
  }

  protected openAddLinkDialog(): void {
    this.openDocumentDialog('link', 'Add Link');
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

  private initFoundationFilter(): Signal<string | null> {
    return toSignal(this.filterForm.controls.foundation.valueChanges.pipe(startWith<string | null>(null)), { initialValue: null });
  }

  private initGroupFilter(): Signal<string | null> {
    return toSignal(this.filterForm.controls.group.valueChanges.pipe(startWith<string | null>(null)), { initialValue: null });
  }

  private initMeetingFilter(): Signal<string | null> {
    return toSignal(this.filterForm.controls.meeting.valueChanges.pipe(startWith<string | null>(null)), { initialValue: null });
  }

  private initMailingListFilter(): Signal<string | null> {
    return toSignal(this.filterForm.controls.mailingList.valueChanges.pipe(startWith<string | null>(null)), { initialValue: null });
  }

  /**
   * The fetched list without the rows deleted in this session, and with the renames and moves made in it. The list is
   * read through an index that updates after the write returns, so the refetch right after can still contain a deleted
   * row or an old name or folder; applying what this session did keeps the list right (and the folder's child count)
   * until the index catches up.
   */
  private initRawProjectDocuments(): Signal<ProjectDocument[]> {
    return computed(() => {
      const deleted = this.deletedDocumentUids();
      const fetched = deleted.size === 0 ? this.fetchedProjectDocuments() : this.fetchedProjectDocuments().filter((doc) => !deleted.has(doc.uid));
      return applyDocumentUpdates(fetched, this.updatedDocuments());
    });
  }

  /**
   * Fetches raw project documents (folders + links + files) from the project-service backend.
   * Only fires when in project mode — keeps the aggregator path free of unnecessary requests.
   * Reacts to refreshTrigger so create/upload/delete flows re-render without manual navigation.
   */
  private initFetchedProjectDocuments(): Signal<ProjectDocument[]> {
    return toSignal(
      combineLatest([toObservable(this.project), toObservable(this.useProjectSource), toObservable(this.refreshTrigger)]).pipe(
        switchMap(([project, useProjectSource]) => {
          if (!useProjectSource || !project?.uid) {
            return of([] as ProjectDocument[]);
          }
          this.loading.set(true);
          return this.projectService.getProjectDocuments(project.uid).pipe(
            catchError(() => of([] as ProjectDocument[])),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: [] as ProjectDocument[] }
    );
  }

  /**
   * Aggregator-fed documents, used only when no project context is selected. Existing behavior —
   * queries legacy committee_link, mailing-list, meeting-attachment indexed sources.
   * Skipped entirely when in project mode (returns []).
   */
  private initLegacyDocuments(): Signal<MyDocumentItem[]> {
    return toSignal(
      combineLatest([toObservable(this.project), toObservable(this.useProjectSource), toObservable(this.refreshTrigger)]).pipe(
        switchMap(([project, useProjectSource]) => {
          if (useProjectSource) return of([] as MyDocumentItem[]);
          this.loading.set(true);
          return this.documentService.getMyDocuments(project?.uid).pipe(
            catchError(() => of([] as MyDocumentItem[])),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: [] as MyDocumentItem[] }
    );
  }

  /**
   * Returns the table-facing document list. In project mode, derives a folder-aware
   * view from rawProjectDocuments + currentFolderUid (mirrors CommitteeDocumentsComponent):
   *   - Root view: folders first (with childCount), then orphan items.
   *   - Folder view: only direct children of the selected folder.
   * In legacy mode, returns the aggregator output unchanged.
   */
  private initDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      if (!this.useProjectSource()) {
        return this.legacyDocuments();
      }
      return this.deriveProjectDocuments(this.rawProjectDocuments(), this.currentFolderUid(), this.project());
    });
  }

  private deriveProjectDocuments(raw: ProjectDocument[], currentFolderUid: string | null, project: ProjectContext | null): MyDocumentItem[] {
    const folders = raw.filter((d) => d.type === 'folder');
    const nonFolders = raw.filter((d) => d.type !== 'folder');
    const folderUids = new Set(folders.map((f) => f.uid));

    // Folder view — show only direct children of the selected folder.
    // Guard against a stale UID: if the user drilled into a folder and then switched
    // project/foundation context (or the folder was deleted), fall through to the root
    // view instead of rendering an empty table that requires a manual breadcrumb click.
    if (currentFolderUid && folderUids.has(currentFolderUid)) {
      return nonFolders.filter((d) => d.parent_uid === currentFolderUid).map((d) => this.toMyDocumentItem(d, project, false));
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
        ...this.toMyDocumentItem(folder, project, false),
        isFolder: true,
        childCount: childCountByFolder.get(folder.uid) ?? 0,
      });
    }

    // Orphans appear after folders so newly uploaded files don't disappear into a missing parent.
    const orphans = nonFolders.filter((d) => !d.parent_uid || !folderUids.has(d.parent_uid));
    for (const orphan of orphans) {
      ordered.push(this.toMyDocumentItem(orphan, project, false));
    }

    return ordered;
  }

  /**
   * Maps a ProjectDocument to the MyDocumentItem shape the shared lfx-documents-table
   * renders. Source is derived from document_source (project, committee, meeting, etc.)
   * and mapped to the MyDocumentSource tag the table uses. Download URLs are only built
   * for native project files (document_source === 'project'); committee and meeting
   * documents open via their own URLs.
   */
  private toMyDocumentItem(doc: ProjectDocument, project: ProjectContext | null, isChild: boolean): MyDocumentItem {
    const isFile = doc.type === 'file';
    const docSource = doc.document_source ?? 'project';
    const ownerProjectUid = project?.uid ?? doc.project_uid ?? '';

    let mySource: MyDocumentSource;
    if (docSource === 'committee') {
      mySource = 'committee';
    } else if (docSource === 'mailing_list') {
      mySource = 'mailing_list';
    } else if (docSource === 'meeting') {
      mySource = 'meeting';
    } else if (docSource === 'recording') {
      mySource = 'recording';
    } else if (docSource === 'transcript') {
      mySource = 'transcript';
    } else if (docSource === 'summary') {
      mySource = 'summary';
    } else {
      mySource = 'project';
    }

    // Show entity name (committee name, meeting title) when available, otherwise project name.
    const groupName = doc.document_source_name || project?.name || '';

    // Download endpoint is valid for native project files and committee files.
    const isProjectFile = isFile && docSource === 'project';
    const isCommitteeFile = isFile && docSource === 'committee' && !!doc.committee_uid;

    // Build download URL: project files use the project BFF endpoint; committee files use the
    // committee BFF endpoint. Committee doc UIDs carry a "committee_document:" prefix for row
    // deduplication — strip it before forwarding to the upstream download endpoint.
    let downloadUrl: string | undefined;
    if (isProjectFile && ownerProjectUid) {
      downloadUrl = `/api/projects/${encodeURIComponent(ownerProjectUid)}/documents/${encodeURIComponent(doc.uid)}/download`;
    } else if (isCommitteeFile && doc.committee_uid) {
      const rawDocUid = doc.uid.replace(/^committee_document:/, '');
      downloadUrl = `/api/committees/${encodeURIComponent(doc.committee_uid)}/documents/${encodeURIComponent(rawDocUid)}/download`;
    }

    return {
      id: `project_${doc.type}:${doc.uid}`,
      name: doc.name,
      source: mySource,
      foundationName: '',
      foundationUid: undefined,
      groupOrMeetingName: groupName,
      // The id of the entity the name refers to, which is what the name's link opens: a committee's uid, or a past meeting's id.
      // Native project rows and meeting attachments (whose name falls back to the project's) have none, so their name stays plain text.
      groupOrMeetingUid: (docSource === 'committee' ? doc.committee_uid : doc.past_meeting_id) ?? '',
      date: doc.created_at ?? doc.updated_at ?? '',
      url: doc.url,
      attachmentUid: isProjectFile ? doc.uid : undefined,
      fileType: doc.mime_type,
      parentUid: doc.parent_uid,
      isChild,
      downloadUrl,
      uploadedBy: doc.uploaded_by,
      mailingListUid: doc.mailing_list_uid,
      pastMeetingId: doc.past_meeting_id,
      summaryUid: doc.summary_uid,
      summaryContent: doc.summary_content,
      projectDocumentSource: docSource,
      documentKind: resolveProjectDocumentKind(doc, docSource),
      // Only the project's own folders, links and files are managed through the project API; committee, meeting and mailing list rows are not.
      manageableType: this.resolveManageableType(doc, docSource),
      mailingListWritable: doc.mailing_list_writable,
    };
  }

  /**
   * The type to send when a row's Rename or Delete is used. Native project rows are managed through the project API. A mailing
   * list row is managed through its list, so it needs the list resolved and the viewer to be a writer on it. Committee and
   * meeting rows are not managed here.
   */
  private resolveManageableType(doc: ProjectDocument, docSource: ProjectDocumentSource | undefined): ProjectDocumentType | undefined {
    if (docSource === 'project') return doc.type;
    if (docSource === 'mailing_list' && doc.mailing_list_uid && doc.mailing_list_writable) return doc.document_kind === 'link' ? 'link' : 'file';
    return undefined;
  }

  /** Deletes through the API that owns the row: a mailing list document through its list, anything else through the project. */
  private deleteDocument(doc: MyDocumentItem, projectUid: string, documentUid: string, type: ProjectDocumentType): Observable<void> {
    if (doc.source === 'mailing_list') {
      return this.mailingListService.deleteArtifact(doc.mailingListUid ?? '', getArtifactId(documentUid));
    }
    return this.projectService.deleteProjectDocument(projectUid, documentUid, type);
  }

  private initFolderOptions(): Signal<{ label: string; value: string }[]> {
    return computed(() =>
      this.rawProjectDocuments()
        .filter((doc) => doc.type === 'folder')
        .map((folder) => ({ label: folder.name, value: folder.uid }))
    );
  }

  private initCurrentFolder(): Signal<ProjectDocument | null> {
    return computed(() => {
      const uid = this.currentFolderUid();
      if (!uid) return null;
      return this.rawProjectDocuments().find((d) => d.uid === uid && d.type === 'folder') ?? null;
    });
  }

  private initViewDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const query = this.searchQuery().toLowerCase().trim();
      const projectMode = this.useProjectSource();

      // When in project mode with an active search query at root (no folder drilled into),
      // search across ALL nested documents so users can find a document without knowing
      // which folder it lives in. Inside a folder, the folder-scoped view is used instead.
      if (projectMode && query && !this.currentFolderUid()) {
        const raw = this.rawProjectDocuments();
        const project = this.project();
        const folderUids = new Set(raw.filter((d) => d.type === 'folder').map((f) => f.uid));
        const childCountByFolder = new Map<string, number>();
        for (const item of raw) {
          if (item.type !== 'folder' && item.parent_uid && folderUids.has(item.parent_uid)) {
            childCountByFolder.set(item.parent_uid, (childCountByFolder.get(item.parent_uid) ?? 0) + 1);
          }
        }
        return raw.map((d) => ({
          ...this.toMyDocumentItem(d, project, false),
          isFolder: d.type === 'folder',
          ...(d.type === 'folder' ? { childCount: childCountByFolder.get(d.uid) ?? 0 } : {}),
        }));
      }
      return this.documents();
    });
  }

  /** Counts reflect the search and current folder, not the selected pill, so each pill shows what it would list. */
  private initProjectSourceTabOptions(): Signal<FilterPillOption[]> {
    return computed(() => {
      const query = this.searchQuery().toLowerCase().trim();
      const rows = this.viewDocuments().filter((doc) => this.matchesSearch(doc, query));
      const counts = new Map<string, number>();
      for (const doc of rows) {
        const bucket = this.projectSourceBucket(doc);
        counts.set(bucket, (counts.get(bucket) ?? 0) + 1);
      }
      // Don't show counts while the list is still loading; zero counts keep the plain label.
      if (this.loading()) return this.baseProjectSourceTabOptions;
      return this.baseProjectSourceTabOptions.map((option) => {
        const count = option.id === 'all' ? rows.length : (counts.get(option.id) ?? 0);
        return count > 0 ? { ...option, label: `${option.label} (${count})` } : option;
      });
    });
  }

  /** "Meetings" bucket covers attachments, recordings, transcripts, and summaries. */
  private projectSourceBucket(doc: MyDocumentItem): string {
    const docSource = doc.projectDocumentSource ?? 'project';
    return ['meeting', 'recording', 'transcript', 'summary'].includes(docSource) ? 'meeting' : docSource;
  }

  private matchesSearch(doc: MyDocumentItem, query: string): boolean {
    return (
      !query ||
      doc.name.toLowerCase().includes(query) ||
      doc.foundationName.toLowerCase().includes(query) ||
      doc.groupOrMeetingName.toLowerCase().includes(query)
    );
  }

  private initDocumentRows(): Signal<MyDocumentTableRow[]> {
    return computed(() => this.filteredDocuments().map((doc) => ({ ...doc, sourceLink: getDocumentSourceLink(doc) })));
  }

  private initFilteredDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const query = this.searchQuery().toLowerCase().trim();
      const projectMode = this.useProjectSource();
      const projectSourceTab = this.projectSourceTab();
      const docs = this.viewDocuments();
      const foundation = this.foundationFilter();
      const group = this.groupFilter();
      const meeting = this.meetingFilter();
      const mailingList = this.mailingListFilter();
      const sourceTab = this.sourceTab();

      const filtered = docs.filter((doc) => {
        if (!this.matchesSearch(doc, query)) return false;

        if (projectMode) {
          return projectSourceTab === 'all' || this.projectSourceBucket(doc) === projectSourceTab;
        }

        // Legacy aggregator filters (no project context)
        if (foundation && doc.foundationUid !== foundation) return false;
        if (group && doc.groupOrMeetingUid !== group) return false;
        if (meeting && doc.meetingId !== meeting && doc.pastMeetingId !== meeting) return false;
        if (mailingList && doc.mailingListId !== mailingList) return false;
        if (sourceTab !== 'all') {
          if (doc.source !== sourceTab && !(sourceTab === 'meeting' && MEETING_GROUP_SOURCES.includes(doc.source))) return false;
        }
        return true;
      });
      // Apply the same order to root, folder, search, and legacy results before pagination.
      return filtered.sort(compareDocumentsByRecency);
    });
  }

  private initFoundationOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const docs = this.documents();
      const seen = new Map<string, string>();

      for (const doc of docs) {
        if (doc.foundationUid && doc.foundationName && !seen.has(doc.foundationUid)) {
          seen.set(doc.foundationUid, doc.foundationName);
        }
      }

      const options: { label: string; value: string | null }[] = [{ label: 'All Foundations', value: null }];
      for (const [uid, name] of seen) {
        options.push({ label: name, value: uid });
      }
      return options;
    });
  }

  private initGroupOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const docs = this.documents();
      const foundation = this.foundationFilter();
      const seen = new Map<string, string>();

      for (const doc of docs) {
        if (doc.source !== 'link' && doc.source !== 'mailing_list') continue;
        if (foundation && doc.foundationUid !== foundation) continue;
        if (doc.groupOrMeetingUid && doc.groupOrMeetingName && !seen.has(doc.groupOrMeetingUid)) {
          seen.set(doc.groupOrMeetingUid, doc.groupOrMeetingName);
        }
      }

      const options: { label: string; value: string | null }[] = [{ label: 'All Groups', value: null }];
      for (const [uid, name] of seen) {
        options.push({ label: name, value: uid });
      }
      return options;
    });
  }

  private initMeetingOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const docs = this.documents();
      const meetingLinkedSources = new Set<MyDocumentSource>(['meeting', 'file', 'recording', 'transcript', 'summary']);
      const seen = new Map<string, string>();

      for (const doc of docs) {
        if (!meetingLinkedSources.has(doc.source)) continue;
        const id = doc.meetingId || doc.pastMeetingId;
        if (id && !seen.has(id)) {
          seen.set(id, doc.groupOrMeetingName || id);
        }
      }

      const options: { label: string; value: string | null }[] = [{ label: 'All Meetings', value: null }];
      for (const [id, name] of seen) {
        options.push({ label: name, value: id });
      }
      return options;
    });
  }

  private initMailingListOptions(): Signal<{ label: string; value: string | null }[]> {
    return computed(() => {
      const docs = this.documents();
      const seen = new Map<string, string>();

      for (const doc of docs) {
        if (doc.source !== 'mailing_list') continue;
        if (doc.mailingListId && !seen.has(doc.mailingListId)) {
          seen.set(doc.mailingListId, doc.groupOrMeetingName || doc.mailingListId);
        }
      }

      const options: { label: string; value: string | null }[] = [{ label: 'All Mailing Lists', value: null }];
      for (const [id, name] of seen) {
        options.push({ label: name, value: id });
      }
      return options;
    });
  }

  /**
   * Opens the project document form in the requested mode. On a successful create/upload
   * (dialog closes with truthy result) bumps `refreshTrigger` so `initDocuments()` refetches.
   * No-op when there's no active project context.
   */
  private openDocumentDialog(mode: DocumentFormMode, header: string): void {
    const projectUid = this.project()?.uid;
    if (!projectUid) return;

    const dialogRef: DynamicDialogRef | null = this.dialogService.open(DocumentFormComponent, {
      header,
      width: '560px',
      modal: true,
      // File mode can partially succeed mid-batch; the header close icon bypasses the form's
      // own success-aware close result, so route dismissal only through Cancel/Done there.
      // closeOnEscape defaults to true independently of closable — must be disabled too.
      closable: mode !== 'file',
      closeOnEscape: mode !== 'file',
      data: {
        mode,
        entityType: 'project',
        entityId: projectUid,
        folders: this.folderOptions(),
        // Pre-select the folder the user is currently inside so new file/link lands here
        defaultParentUid: this.currentFolderUid(),
      },
    });

    dialogRef?.onClose.pipe(take(1)).subscribe({
      next: (result: boolean | undefined) => {
        if (result) {
          this.refreshTrigger.update((v) => v + 1);
        }
      },
    });
  }

  private openUpdateDialog(doc: MyDocumentItem, mode: DocumentUpdateMode): void {
    const projectUid = this.project()?.uid;
    const type = doc.manageableType;
    if (!projectUid || !type) return;

    // Row ids are `project_<type>:<uid>`.
    const documentUid = doc.id.slice(doc.id.indexOf(':') + 1);
    const current = this.rawProjectDocuments().find((d) => d.uid === documentUid);
    const isMailingList = doc.source === 'mailing_list';
    const data: DocumentUpdateDialogData = {
      mode,
      // A mailing list document is renamed on its list, by the artifact id inside its row uid (`groupsio_artifact:<id>`).
      entityType: isMailingList ? 'mailing_list' : 'project',
      entityId: isMailingList ? (doc.mailingListUid ?? '') : projectUid,
      documentUid: isMailingList ? getArtifactId(documentUid) : documentUid,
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

    dialogRef?.onClose.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe((updated: ProjectDocument | undefined) => {
      if (!updated) return;
      this.messageService.add({ severity: 'success', summary: mode === 'rename' ? 'Renamed' : 'Moved', detail: `"${updated.name}" was updated.` });
      // Both fields come from the response, the full record: a patch holding only one would carry the other's old value under a newer timestamp.
      this.updatedDocuments.update((patches) =>
        mergeDocumentUpdate(patches, documentUid, { name: updated.name, parent_uid: updated.parent_uid ?? null, updated_at: updated.updated_at })
      );
      this.refreshTrigger.update((v) => v + 1);
    });
  }
}
