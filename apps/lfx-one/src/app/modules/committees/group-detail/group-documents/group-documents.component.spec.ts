// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE } from '@lfx-one/shared/constants';
import { Committee, CommitteeDocument, GroupDocumentRow, MyDocumentItem } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { DocumentService } from '@services/document.service';
import { MailingListService } from '@services/mailing-list.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of } from 'rxjs';
import type { Mock } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupDocumentsComponent } from './group-documents.component';

const committeeDocument = (overrides: Partial<CommitteeDocument>): CommitteeDocument => ({
  uid: 'doc-1',
  type: 'link',
  name: 'Doc',
  created_at: '2026-10-01',
  committee_uid: 'group-1',
  ...overrides,
});

describe('GroupDocumentsComponent', () => {
  let fixture: ComponentFixture<GroupDocumentsComponent>;
  let deleteCommitteeDocument: Mock;
  let messageService: { add: Mock };

  const recording: MyDocumentItem = {
    id: 'past_meeting_recording:r-1',
    name: 'Weekly sync',
    source: 'recording',
    foundationName: '',
    groupOrMeetingName: 'Weekly sync',
    groupOrMeetingUid: 'occ-1',
    pastMeetingId: 'occ-1',
    date: '2026-09-01',
    url: 'https://example.com/recording',
  };

  async function render(canEdit = true): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [GroupDocumentsComponent],
      providers: [
        provideRouter([]),
        {
          provide: CommitteeService,
          useValue: {
            getCommitteeDocuments: vi.fn(() =>
              of([
                committeeDocument({ uid: 'link-1', type: 'link', name: 'Roadmap', url: 'https://example.com' }),
                committeeDocument({ uid: 'folder-1', type: 'folder', name: 'Archive' }),
                committeeDocument({ uid: 'folder-2', type: 'folder', name: 'Empty' }),
                committeeDocument({ uid: 'file-1', type: 'file', name: 'Minutes.pdf', parent_uid: 'folder-1' }),
              ])
            ),
            deleteCommitteeDocument,
          },
        },
        { provide: DocumentService, useValue: { getMyDocuments: vi.fn(() => of([recording])) } },
        { provide: MailingListService, useValue: { deleteArtifact: vi.fn() } },
        { provide: MessageService, useValue: messageService },
      ],
    })
      .overrideComponent(GroupDocumentsComponent, { set: { providers: [{ provide: DialogService, useValue: { open: vi.fn() } }] } })
      .compileComponents();

    fixture = TestBed.createComponent(GroupDocumentsComponent);
    fixture.componentRef.setInput('committee', { uid: 'group-1', name: 'Technical Steering Committee' } as Committee);
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const q = (id: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`));
  const rows = (): GroupDocumentRow[] => fixture.componentInstance['rows']();
  const row = (id: string): GroupDocumentRow => rows().find((r) => r.id === id)!;

  beforeEach(() => {
    deleteCommitteeDocument = vi.fn(() => of(undefined));
    messageService = { add: vi.fn() };
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((el) => (el.innerHTML = '')));

  it('shows folders without a source tag and meeting artifacts as "Meeting" with their kind', async () => {
    await render();

    expect(row('committee_folder:folder-1')).toMatchObject({ sourceLabel: null, detail: '1 item', primary: { label: 'Open folder' } });
    expect(row('committee_link:link-1')).toMatchObject({ sourceLabel: 'Link', kindLabel: null, detail: 'https://example.com', manageable: true });
    expect(row(recording.id)).toMatchObject({ sourceLabel: 'Meeting', kindLabel: 'Recording', manageable: false, primary: { label: 'Play recording' } });
    expect(q('group-documents-kind').map((el) => el.textContent?.trim())).toEqual(['Recording']);
  });

  it('gives writers the upload, folder and link actions and viewers none', async () => {
    await render(true);
    expect(q('group-documents-upload')).toHaveLength(1);
    expect(q('group-documents-new-folder')).toHaveLength(1);
    expect(q('group-documents-add-link')).toHaveLength(1);

    TestBed.resetTestingModule();
    await render(false);
    expect(q('group-documents-upload')).toHaveLength(0);
    expect(row('committee_link:link-1').manageable).toBe(false);
  });

  it('opens a folder from its row and shows the breadcrumb back to the root', async () => {
    await render();

    fixture.componentInstance['run'](row('committee_folder:folder-1'));
    fixture.detectChanges();

    expect(rows().map((r) => r.id)).toEqual(['committee_file:file-1']);
    expect(q('group-documents-breadcrumb-current')[0].textContent?.trim()).toBe('Archive');
  });

  it('keeps a folder with documents in it, as v1 did', async () => {
    await render();

    fixture.componentInstance['askDelete'](row('committee_folder:folder-1').doc);

    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE }));
    expect(document.querySelector('[data-testid="group-documents-delete"]')).toBeNull();
  });

  it('deletes an empty folder after confirmation', async () => {
    await render();

    fixture.componentInstance['askDelete'](row('committee_folder:folder-2').doc);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="group-documents-delete-message"]')?.textContent).toContain('Delete "Empty"?');

    (document.querySelector('[data-testid="group-documents-delete-confirm"] button') as HTMLButtonElement).click();

    expect(deleteCommitteeDocument).toHaveBeenCalledWith('group-1', 'folder-2', 'folder');
  });
});
