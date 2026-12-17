// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { DocumentsTableComponent } from '@components/documents-table/documents-table.component';
import { Committee, CommitteeDocument, MyDocumentItem } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { DocumentService } from '@services/document.service';
import { MailingListService } from '@services/mailing-list.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitteeDocumentsComponent } from './committee-documents.component';

const committeeDocument = (overrides: Partial<CommitteeDocument>): CommitteeDocument => ({
  uid: 'doc-1',
  type: 'link',
  name: 'Doc',
  created_at: '2026-10-01',
  committee_uid: 'group-1',
  ...overrides,
});

describe('CommitteeDocumentsComponent', () => {
  let fixture: ComponentFixture<CommitteeDocumentsComponent>;
  let committeeDocuments: CommitteeDocument[];
  let relatedDocuments: MyDocumentItem[];
  let getCommitteeDocuments: Mock;
  let deleteCommitteeDocument: Mock;
  let deleteArtifact: Mock;
  let messageService: { add: Mock };
  let dialogOpen: Mock;
  let dialogResult: CommitteeDocument | undefined;

  async function render(canEdit = true): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [CommitteeDocumentsComponent],
      providers: [
        provideRouter([]),
        { provide: CommitteeService, useValue: { getCommitteeDocuments, deleteCommitteeDocument } },
        { provide: DocumentService, useValue: { getMyDocuments: vi.fn(() => of(relatedDocuments)) } },
        { provide: MailingListService, useValue: { deleteArtifact, updateArtifact: vi.fn() } },
        { provide: MessageService, useValue: messageService },
      ],
    })
      // The component provides its own DialogService, so it is replaced on the component, not on the module.
      .overrideComponent(CommitteeDocumentsComponent, { set: { providers: [{ provide: DialogService, useValue: { open: dialogOpen } }] } })
      .compileComponents();

    fixture = TestBed.createComponent(CommitteeDocumentsComponent);
    fixture.componentRef.setInput('committee', { uid: 'group-1', name: 'Technical Steering Committee' } as Committee);
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const table = (): DocumentsTableComponent => fixture.debugElement.query(By.directive(DocumentsTableComponent)).componentInstance;
  const rowFor = (id: string): MyDocumentItem => fixture.componentInstance['filteredDocuments']().find((doc) => doc.id === id)!;

  beforeEach(() => {
    committeeDocuments = [
      committeeDocument({ uid: 'link-1', type: 'link', name: 'Roadmap', url: 'https://example.com' }),
      committeeDocument({ uid: 'file-1', type: 'file', name: 'Minutes.pdf', mime_type: 'application/pdf' }),
      committeeDocument({ uid: 'folder-1', type: 'folder', name: 'Archive' }),
    ];
    relatedDocuments = [
      {
        id: 'meeting_file:attachment-1',
        name: 'Agenda.pdf',
        source: 'file',
        foundationName: '',
        groupOrMeetingName: 'Weekly sync',
        groupOrMeetingUid: 'm-1',
        date: '2026-09-01',
      },
    ];
    getCommitteeDocuments = vi.fn(() => of(committeeDocuments));
    deleteCommitteeDocument = vi.fn(() => of(undefined));
    deleteArtifact = vi.fn(() => of(undefined));
    messageService = { add: vi.fn() };
    dialogResult = undefined;
    dialogOpen = vi.fn(() => ({ onClose: of(dialogResult) }));
  });

  it('offers row actions on the group’s own folders, links and files, but not on meeting and mailing list documents', async () => {
    await render();

    expect(rowFor('committee_link:link-1').manageableType).toBe('link');
    expect(rowFor('committee_file:file-1').manageableType).toBe('file');
    expect(rowFor('committee_folder:folder-1').manageableType).toBe('folder');
    expect(rowFor('meeting_file:attachment-1').manageableType).toBeUndefined();
  });

  it('lets a group writer manage and a viewer not', async () => {
    await render(true);
    expect(table().canManage()).toBe(true);

    TestBed.resetTestingModule();
    await render(false);
    expect(table().canManage()).toBe(false);
  });

  it.each([
    ['committee_link:link-1', 'link-1', 'link'],
    ['committee_file:file-1', 'file-1', 'file'],
    ['committee_folder:folder-1', 'folder-1', 'folder'],
  ])('deletes %s through the group API, says so, and reloads the list', async (rowId, documentUid, type) => {
    await render();
    let changed = 0;
    fixture.componentInstance.documentsChanged.subscribe(() => changed++);
    expect(getCommitteeDocuments).toHaveBeenCalledTimes(1);

    table().documentDelete.emit(rowFor(rowId));
    await fixture.whenStable();

    expect(deleteCommitteeDocument).toHaveBeenCalledWith('group-1', documentUid, type);
    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Deleted' }));
    expect(getCommitteeDocuments).toHaveBeenCalledTimes(2);
    expect(changed).toBe(1);
  });

  it('shows the server’s reason and leaves the list alone when the delete fails', async () => {
    deleteCommitteeDocument.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'The document changed. Reload and try again.', code: 'CONFLICT' } }))
    );
    await render();
    let changed = 0;
    fixture.componentInstance.documentsChanged.subscribe(() => changed++);

    table().documentDelete.emit(rowFor('committee_link:link-1'));
    await fixture.whenStable();

    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'The document changed. Reload and try again.' }));
    expect(getCommitteeDocuments).toHaveBeenCalledTimes(1);
    expect(changed).toBe(0);
  });

  it('keeps a deleted file hidden when the reload straight after still returns it', async () => {
    // getCommitteeDocuments keeps answering with the deleted file, as the file index can for a moment after the delete.
    await render();
    expect(rowFor('committee_file:file-1')).toBeTruthy();

    table().documentDelete.emit(rowFor('committee_file:file-1'));
    await fixture.whenStable();

    expect(getCommitteeDocuments).toHaveBeenCalledTimes(2);
    expect(rowFor('committee_file:file-1')).toBeUndefined();
    expect(rowFor('committee_link:link-1')).toBeTruthy();
  });

  it('ignores a row the group cannot manage', async () => {
    await render();

    table().documentDelete.emit(rowFor('meeting_file:attachment-1'));
    await fixture.whenStable();

    expect(deleteCommitteeDocument).not.toHaveBeenCalled();
  });

  describe('rename and move', () => {
    it('opens the rename dialog with the document as it is now and the folders to choose from', async () => {
      await render();

      table().documentRename.emit(rowFor('committee_link:link-1'));

      expect(dialogOpen).toHaveBeenCalledTimes(1);
      expect(dialogOpen.mock.calls[0][1].data).toEqual({
        mode: 'rename',
        entityType: 'committee',
        entityId: 'group-1',
        documentUid: 'link-1',
        documentType: 'link',
        name: 'Roadmap',
        parentUid: null,
        folders: [{ label: 'Archive', value: 'folder-1' }],
      });
    });

    it('passes the folders to the table so it can offer Move to', async () => {
      await render();

      expect(table().folders()).toEqual([{ label: 'Archive', value: 'folder-1' }]);
    });

    it('changes nothing when the dialog is dismissed', async () => {
      await render();

      table().documentRename.emit(rowFor('committee_link:link-1'));
      await fixture.whenStable();

      expect(getCommitteeDocuments).toHaveBeenCalledTimes(1);
      expect(messageService.add).not.toHaveBeenCalled();
    });

    it('shows the new name, says so, and reloads, even when the reload still returns the old name', async () => {
      dialogResult = committeeDocument({ uid: 'link-1', type: 'link', name: 'Roadmap 2027', updated_at: '2026-11-24T10:00:00Z' });
      await render();
      let changed = 0;
      fixture.componentInstance.documentsChanged.subscribe(() => changed++);

      table().documentRename.emit(rowFor('committee_link:link-1'));
      await fixture.whenStable();

      expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Renamed' }));
      expect(getCommitteeDocuments).toHaveBeenCalledTimes(2);
      expect(changed).toBe(1);
      expect(rowFor('committee_link:link-1').name).toBe('Roadmap 2027');
    });

    it('shows a moved document in its new folder even when the reload is stale', async () => {
      dialogResult = committeeDocument({ uid: 'file-1', type: 'file', name: 'Minutes.pdf', parent_uid: 'folder-1', updated_at: '2026-11-24T10:00:00Z' });
      await render();

      table().documentMove.emit(rowFor('committee_file:file-1'));
      await fixture.whenStable();

      expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Moved' }));
      expect(rowFor('committee_folder:folder-1').childCount).toBe(1);
      expect(rowFor('committee_file:file-1')).toBeUndefined();
    });

    it('does not bring back an earlier folder when a rename follows someone else moving the document', async () => {
      dialogResult = committeeDocument({ uid: 'file-1', type: 'file', name: 'Minutes.pdf', parent_uid: 'folder-1', updated_at: '2026-11-24T10:00:00Z' });
      await render();
      const fileRow = rowFor('committee_file:file-1');
      table().documentMove.emit(fileRow);
      await fixture.whenStable();

      // Someone else moved it back to the root; our rename's response is the record as it now stands.
      dialogResult = committeeDocument({ uid: 'file-1', type: 'file', name: 'Minutes 2027.pdf', updated_at: '2026-11-24T12:00:00Z' });
      table().documentRename.emit(fileRow);
      await fixture.whenStable();

      expect(rowFor('committee_folder:folder-1').childCount).toBe(0);
      expect(rowFor('committee_file:file-1').name).toBe('Minutes 2027.pdf');
    });

    it('lets a newer change from elsewhere show through', async () => {
      dialogResult = committeeDocument({ uid: 'link-1', type: 'link', name: 'Roadmap 2027', updated_at: '2026-11-24T10:00:00Z' });
      await render();

      table().documentRename.emit(rowFor('committee_link:link-1'));
      await fixture.whenStable();

      committeeDocuments = [
        committeeDocument({ uid: 'link-1', type: 'link', name: 'Renamed by someone else', updated_at: '2026-11-24T11:00:00Z', url: 'https://example.com' }),
      ];
      fixture.componentInstance.onDocumentsChanged();
      await fixture.whenStable();

      expect(rowFor('committee_link:link-1').name).toBe('Renamed by someone else');
    });

    it('ignores a row the group cannot manage', async () => {
      await render();

      table().documentRename.emit(rowFor('meeting_file:attachment-1'));

      expect(dialogOpen).not.toHaveBeenCalled();
    });
  });

  describe('mailing list documents', () => {
    const mailingListDocument = (overrides: Partial<MyDocumentItem> = {}): MyDocumentItem => ({
      id: 'groupsio_artifact:art-1',
      name: 'Minutes.txt',
      source: 'mailing_list',
      foundationName: '',
      groupOrMeetingName: 'Dev list',
      groupOrMeetingUid: 'group-1',
      date: '2026-09-01',
      mailingListUid: 'ml-1',
      mailingListWritable: true,
      documentKind: 'file',
      ...overrides,
    });

    it('offers row actions on a list the user can write to, and not on one they cannot', async () => {
      relatedDocuments.push(mailingListDocument(), mailingListDocument({ id: 'groupsio_artifact:art-2', mailingListWritable: false }));
      await render();

      expect(rowFor('groupsio_artifact:art-1').manageableType).toBe('file');
      expect(rowFor('groupsio_artifact:art-2').manageableType).toBeUndefined();
    });

    it('deletes the document by its artifact id on its list, says so, and reloads', async () => {
      relatedDocuments.push(mailingListDocument());
      await render();
      let changed = 0;
      fixture.componentInstance.documentsChanged.subscribe(() => changed++);

      table().documentDelete.emit(rowFor('groupsio_artifact:art-1'));
      await fixture.whenStable();

      expect(deleteArtifact).toHaveBeenCalledWith('ml-1', 'art-1');
      expect(deleteCommitteeDocument).not.toHaveBeenCalled();
      expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Deleted' }));
      expect(rowFor('groupsio_artifact:art-1')).toBeUndefined();
      expect(changed).toBe(1);
    });

    it('shows the server’s reason and keeps the row when the delete fails', async () => {
      deleteArtifact.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403, error: { error: 'You do not have permission to manage documents on this mailing list' } }))
      );
      relatedDocuments.push(mailingListDocument());
      await render();

      table().documentDelete.emit(rowFor('groupsio_artifact:art-1'));
      await fixture.whenStable();

      expect(messageService.add).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', detail: 'You do not have permission to manage documents on this mailing list' })
      );
      expect(rowFor('groupsio_artifact:art-1')).toBeTruthy();
    });

    it('opens the rename dialog on the list, with the artifact id and no folders', async () => {
      relatedDocuments.push(mailingListDocument());
      await render();

      table().documentRename.emit(rowFor('groupsio_artifact:art-1'));

      expect(dialogOpen.mock.calls[0][1].data).toEqual({
        mode: 'rename',
        entityType: 'mailing_list',
        entityId: 'ml-1',
        documentUid: 'art-1',
        documentType: 'file',
        name: 'Minutes.txt',
        parentUid: null,
        folders: [],
      });
    });
  });
});
