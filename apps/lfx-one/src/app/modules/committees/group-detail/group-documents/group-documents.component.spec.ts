// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, Type } from '@angular/core';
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

/** Same logic with no template, for tests that only read signals. */
@Component({ selector: 'lfx-group-documents-state', template: '' })
class GroupDocumentsStateComponent extends GroupDocumentsComponent {}

/** Reaches the protected view state the template binds to. */
type DocumentsState = GroupDocumentsComponent & {
  rows: () => GroupDocumentRow[];
  page: { (): number; set: (page: number) => void };
  run: (row: GroupDocumentRow) => void;
  askDelete: (doc: MyDocumentItem) => void;
  onView: (view: string) => void;
  onSearch: (text: string) => void;
  searchQuery: () => string;
};

const committeeDocument = (overrides: Partial<CommitteeDocument>): CommitteeDocument => ({
  uid: 'doc-1',
  type: 'link',
  name: 'Doc',
  created_at: '2026-10-01',
  committee_uid: 'group-1',
  ...overrides,
});

const related = (overrides: Partial<MyDocumentItem>): MyDocumentItem => ({
  id: 'past_meeting_recording:r-1',
  name: 'Weekly sync',
  source: 'recording',
  foundationName: '',
  groupOrMeetingName: 'Weekly sync',
  groupOrMeetingUid: 'occ-1',
  pastMeetingId: 'occ-1',
  date: '2026-09-01',
  url: 'https://example.com/recording',
  ...overrides,
});

describe('GroupDocumentsComponent', () => {
  const STATE_ONLY = GroupDocumentsStateComponent;
  let fixture: ComponentFixture<GroupDocumentsComponent>;
  let groupDocuments: CommitteeDocument[];
  let relatedDocuments: MyDocumentItem[];
  let deleteCommitteeDocument: Mock;
  let messageService: { add: Mock };

  async function render(canEdit = true, component: Type<GroupDocumentsComponent> = GroupDocumentsComponent): Promise<DocumentsState> {
    await TestBed.configureTestingModule({
      imports: [component],
      providers: [
        provideRouter([]),
        { provide: CommitteeService, useValue: { getCommitteeDocuments: vi.fn(() => of(groupDocuments)), deleteCommitteeDocument } },
        { provide: DocumentService, useValue: { getMyDocuments: vi.fn(() => of(relatedDocuments)) } },
        { provide: MailingListService, useValue: { deleteArtifact: vi.fn() } },
        { provide: MessageService, useValue: messageService },
      ],
    })
      .overrideComponent(component, { set: { providers: [{ provide: DialogService, useValue: { open: vi.fn() } }] } })
      .compileComponents();

    fixture = TestBed.createComponent(component);
    fixture.componentRef.setInput('committee', { uid: 'group-1', name: 'Technical Steering Committee' } as Committee);
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.componentInstance as DocumentsState;
  }

  const q = (id: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`));
  const row = (state: DocumentsState, id: string): GroupDocumentRow | undefined => state.rows().find((r) => r.id === id);

  beforeEach(() => {
    groupDocuments = [
      committeeDocument({ uid: 'link-1', type: 'link', name: 'Roadmap', url: 'https://example.com' }),
      committeeDocument({ uid: 'folder-1', type: 'folder', name: 'Archive' }),
      committeeDocument({ uid: 'folder-2', type: 'folder', name: 'Empty' }),
      committeeDocument({ uid: 'file-1', type: 'file', name: 'Minutes.pdf', parent_uid: 'folder-1' }),
    ];
    relatedDocuments = [related({})];
    deleteCommitteeDocument = vi.fn(() => of(undefined));
    messageService = { add: vi.fn() };
  });

  afterEach(() => document.querySelectorAll('.cdk-overlay-container').forEach((el) => (el.innerHTML = '')));

  describe('state', () => {
    it('shows folders without a source tag and meeting artifacts as "Meeting" with their kind', async () => {
      const state = await render(true, STATE_ONLY);

      expect(row(state, 'committee_folder:folder-1')).toMatchObject({
        sourceLabel: null,
        detail: '1 item',
        primary: { label: 'Open folder' },
        iconClass: 'text-ui-warning-500',
      });
      expect(row(state, 'committee_link:link-1')).toMatchObject({
        sourceLabel: 'Link',
        kindLabel: null,
        detail: 'https://example.com',
        iconClass: 'text-ui-accent-600',
      });
      expect(row(state, 'past_meeting_recording:r-1')).toMatchObject({
        sourceLabel: 'Meeting',
        kindLabel: 'Recording',
        detail: '',
        primary: { label: 'Play recording' },
        iconClass: 'text-ui-accent-600',
      });
    });

    it.each([
      [true, true, 'committee_link:link-1', true, true],
      [true, true, 'committee_folder:folder-1', true, false],
      [true, false, 'committee_link:link-1', true, false],
      [false, true, 'committee_link:link-1', false, false],
      [false, true, 'groupsio_artifact:a-1', true, false],
      [false, true, 'groupsio_artifact:a-2', false, false],
      [true, true, 'past_meeting_recording:r-1', false, false],
    ])('canEdit %s, folders %s: %s is manageable %s and movable %s', async (canEdit, hasFolders, id, manageable, movable) => {
      if (!hasFolders) groupDocuments = groupDocuments.filter((doc) => doc.type !== 'folder');
      relatedDocuments = [
        related({}),
        related({ id: 'groupsio_artifact:a-1', source: 'mailing_list', documentKind: 'link', mailingListUid: 'list-1', mailingListWritable: true }),
        related({ id: 'groupsio_artifact:a-2', source: 'mailing_list', documentKind: 'link', mailingListUid: 'list-1', mailingListWritable: false }),
      ];
      const state = await render(canEdit, STATE_ONLY);

      expect(row(state, id)).toMatchObject({ manageable, movable });
    });

    it('opens a folder from its row', async () => {
      const state = await render(true, STATE_ONLY);

      state.run(row(state, 'committee_folder:folder-1')!);

      expect(state.rows().map((r) => r.id)).toEqual(['committee_file:file-1']);
    });

    it('goes back to the first page when the view changes', async () => {
      const state = await render(true, STATE_ONLY);
      state.page.set(2);

      state.onView('link');

      expect(state.page()).toBe(0);
    });

    it('clears the search at once when another group loads, even a query still in the debounce', async () => {
      const state = await render(true, STATE_ONLY);
      state.onSearch('roadmap');

      fixture.componentRef.setInput('committee', { uid: 'group-2', name: 'Outreach' } as Committee);
      fixture.detectChanges();
      expect(state.searchQuery()).toBe('');

      await new Promise((resolve) => setTimeout(resolve, 350));
      expect(state.searchQuery()).toBe('');
    });

    it('drops a query still in the debounce when a folder opens', async () => {
      const state = await render(true, STATE_ONLY);
      state.onSearch('zzz');

      state.run(row(state, 'committee_folder:folder-1')!);
      await new Promise((resolve) => setTimeout(resolve, 350));

      expect(state.searchQuery()).toBe('');
      expect(state.rows().map((r) => r.id)).toEqual(['committee_file:file-1']);
    });

    it('keeps a folder with documents in it, as v1 did', async () => {
      const state = await render(true, STATE_ONLY);

      state.askDelete(row(state, 'committee_folder:folder-1')!.doc);

      expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: DOCUMENT_FOLDER_NOT_EMPTY_MESSAGE }));
      expect(deleteCommitteeDocument).not.toHaveBeenCalled();
    });
  });

  it('gives writers the upload, folder and link actions and viewers none', async () => {
    await render(true);
    expect(q('group-documents-upload')).toHaveLength(1);
    expect(q('group-documents-new-folder')).toHaveLength(1);
    expect(q('group-documents-add-link')).toHaveLength(1);
    expect(q('group-documents-kind').map((el) => el.textContent?.trim())).toEqual(['Recording']);

    TestBed.resetTestingModule();
    await render(false);
    expect(q('group-documents-upload')).toHaveLength(0);
  });

  it('shows the breadcrumb inside a folder and the empty state for an empty one', async () => {
    const state = await render();

    state.run(row(state, 'committee_folder:folder-2')!);
    fixture.detectChanges();

    expect(q('group-documents-breadcrumb-current')[0].textContent?.trim()).toBe('Empty');
    expect(q('group-documents-empty')[0].textContent).toContain('This folder is empty');
  });

  it('offers to reset when a view has no documents', async () => {
    const state = await render();

    state.onView('mailing_list');
    fixture.detectChanges();

    expect(q('group-documents-no-results')).toHaveLength(1);
  });

  it('deletes an empty folder after confirmation', async () => {
    const state = await render();

    state.askDelete(row(state, 'committee_folder:folder-2')!.doc);
    fixture.detectChanges();
    expect(document.querySelector('[data-testid="group-documents-delete-message"]')?.textContent).toContain('Delete "Empty"?');

    (document.querySelector('[data-testid="group-documents-delete-confirm"] button') as HTMLButtonElement).click();

    expect(deleteCommitteeDocument).toHaveBeenCalledWith('group-1', 'folder-2', 'folder');
  });
});
