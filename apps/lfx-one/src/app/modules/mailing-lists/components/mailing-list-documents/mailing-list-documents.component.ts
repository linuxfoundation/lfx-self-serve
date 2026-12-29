// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CardComponent } from '@components/card/card.component';
import { DocumentUpdateDialogComponent } from '@components/document-update-dialog/document-update-dialog.component';
import { DocumentsTableComponent } from '@components/documents-table/documents-table.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { DocumentUpdateDialogData, GroupsIOArtifact, GroupsIOMailingList, MyDocumentItem } from '@lfx-one/shared/interfaces';
import { compareDocumentsByRecency, getArtifactId } from '@lfx-one/shared/utils';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { getHttpErrorDetail } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import { DialogService, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, debounceTime, distinctUntilChanged, filter, finalize, map, of, startWith, switchMap, take } from 'rxjs';

/**
 * The documents (files and links) shared on one mailing list, shown on its details page.
 * Writers of the list get Rename and Delete on each row; everyone else can open or download.
 */
@Component({
  selector: 'lfx-mailing-list-documents',
  imports: [CardComponent, DocumentsTableComponent, InputTextComponent, ReactiveFormsModule],
  // NOTE: Do NOT provide MessageService here. It's already provided at root and a single
  // instance must back the global <p-toast /> in app.component.html.
  providers: [DialogService],
  templateUrl: './mailing-list-documents.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MailingListDocumentsComponent {
  // === Injections ===
  private readonly mailingListService = inject(MailingListService);
  private readonly messageService = inject(MessageService);
  private readonly dialogService = inject(DialogService);
  private readonly destroyRef = inject(DestroyRef);

  /** Mailing list document writes are refused while impersonating (#7869). */
  protected readonly impersonating = inject(UserService).impersonating;

  // === Inputs ===
  public readonly mailingList = input<GroupsIOMailingList | null>(null);

  // === Forms ===
  protected readonly filterForm = new FormGroup({
    search: new FormControl<string>(''),
  });

  // === Writable Signals ===
  protected readonly loading = signal<boolean>(true);
  protected readonly loadFailed = signal<boolean>(false);
  /** Row ids deleted in this session, hidden without refetching the list. */
  private readonly deletedIds = signal<ReadonlySet<string>>(new Set());
  /** Display names set in this session, by row id, laid over the fetched list. */
  private readonly renamedNames = signal<ReadonlyMap<string, string>>(new Map());

  // === Computed Signals ===
  private readonly fetchedDocuments: Signal<MyDocumentItem[]> = this.initFetchedDocuments();
  protected readonly documents: Signal<MyDocumentItem[]> = this.initDocuments();
  protected readonly searchQuery: Signal<string> = this.initSearchQuery();
  protected readonly filteredDocuments: Signal<MyDocumentItem[]> = this.initFilteredDocuments();
  /** Shown only to a viewer who would otherwise have a Rename or Delete here. */
  protected readonly showImpersonationNote = computed(() => this.impersonating() && this.documents().some((doc) => !!doc.manageableType));

  // === Protected Methods ===
  /** Removes a document from LFX after the user confirmed it in the table. The Groups.io message is untouched. */
  protected onDocumentDelete(doc: MyDocumentItem): void {
    // Row ids are `groupsio_artifact:<artifact id>`.
    this.mailingListService
      .deleteArtifact(doc.mailingListUid ?? '', getArtifactId(doc.id))
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.messageService.add({ severity: 'success', summary: 'Deleted', detail: `"${doc.name}" was deleted.` });
          this.deletedIds.update((ids) => new Set(ids).add(doc.id));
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

  protected onDocumentRename(doc: MyDocumentItem): void {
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
      this.renamedNames.update((names) => new Map(names).set(doc.id, name));
    });
  }

  // === Private Initializers ===
  private initFetchedDocuments(): Signal<MyDocumentItem[]> {
    return toSignal(
      // The `:id` route reuses the page across lists, so the fetch follows the list's uid and starts clean for each one.
      toObservable(this.mailingList).pipe(
        map((list) => list?.uid),
        filter((uid): uid is string => !!uid),
        distinctUntilChanged(),
        switchMap((uid) => {
          this.loading.set(true);
          this.loadFailed.set(false);
          this.deletedIds.set(new Set());
          this.renamedNames.set(new Map());
          return this.mailingListService.getArtifacts(uid).pipe(
            catchError(() => {
              this.loadFailed.set(true);
              return of([] as MyDocumentItem[]);
            }),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: [] as MyDocumentItem[] }
    );
  }

  /** The fetched rows with this session's deletes and renames applied, and Rename and Delete offered where the viewer may write. */
  private initDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const deleted = this.deletedIds();
      const renamed = this.renamedNames();
      return this.fetchedDocuments()
        .filter((item) => !deleted.has(item.id))
        .map((item): MyDocumentItem => {
          const kind = item.mailingListUid && item.mailingListWritable ? item.documentKind : undefined;
          return { ...item, name: renamed.get(item.id) ?? item.name, manageableType: kind === 'link' || kind === 'file' ? kind : undefined };
        })
        .sort(compareDocumentsByRecency);
    });
  }

  private initSearchQuery(): Signal<string> {
    return toSignal(
      this.filterForm.controls.search.valueChanges.pipe(
        startWith(this.filterForm.controls.search.value ?? ''),
        debounceTime(300),
        map((value) => (value ?? '').trim().toLowerCase()),
        distinctUntilChanged()
      ),
      { initialValue: '' }
    );
  }

  private initFilteredDocuments(): Signal<MyDocumentItem[]> {
    return computed(() => {
      const query = this.searchQuery();
      if (!query) return this.documents();
      return this.documents().filter((doc) => doc.name.toLowerCase().includes(query));
    });
  }
}
