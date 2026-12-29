// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { GroupsIOMailingList, MyDocumentItem } from '@lfx-one/shared/interfaces';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MailingListDocumentsComponent } from './mailing-list-documents.component';

const row = (id: string, overrides: Partial<MyDocumentItem> = {}): MyDocumentItem => ({
  id: `groupsio_artifact:${id}`,
  name: `Doc ${id}`,
  source: 'mailing_list',
  foundationName: '',
  groupOrMeetingName: 'Maintainers',
  groupOrMeetingUid: '',
  date: '2026-10-01T00:00:00Z',
  mailingListUid: 'list-1',
  mailingListWritable: true,
  documentKind: 'link',
  ...overrides,
});

describe('MailingListDocumentsComponent', () => {
  const getArtifacts = vi.fn();
  const deleteArtifact = vi.fn();
  const add = vi.fn();
  const open = vi.fn();
  const impersonating = signal(false);

  beforeEach(() => {
    vi.clearAllMocks();
    impersonating.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: MailingListService, useValue: { getArtifacts, deleteArtifact } },
        { provide: MessageService, useValue: { add } },
        { provide: UserService, useValue: { impersonating } },
        provideRouter([]),
        provideNoopAnimations(),
      ],
    });
    // The component provides its own DialogService, so the override has to be on the component.
    TestBed.overrideComponent(MailingListDocumentsComponent, { set: { providers: [{ provide: DialogService, useValue: { open } }] } });
  });

  const mount = async (list: Partial<GroupsIOMailingList> = { uid: 'list-1' }) => {
    const fixture = TestBed.createComponent(MailingListDocumentsComponent);
    fixture.componentRef.setInput('mailingList', list as GroupsIOMailingList);
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as {
      documents: () => MyDocumentItem[];
      filteredDocuments: () => MyDocumentItem[];
      loading: () => boolean;
      onDocumentDelete: (doc: MyDocumentItem) => void;
      onDocumentRename: (doc: MyDocumentItem) => void;
      filterForm: { controls: { search: { setValue: (value: string) => void } } };
    };
    return { fixture, component, element: fixture.nativeElement as HTMLElement };
  };

  it("loads the list's documents by its uid, newest first", async () => {
    getArtifacts.mockReturnValue(of([row('old', { date: '2026-01-01T00:00:00Z' }), row('new', { date: '2026-11-01T00:00:00Z' })]));

    const { component } = await mount({ uid: '145863' });

    expect(getArtifacts).toHaveBeenCalledWith('145863');
    expect(component.documents().map((doc) => doc.id)).toEqual(['groupsio_artifact:new', 'groupsio_artifact:old']);
  });

  it('offers Rename and Delete only on rows the viewer may write', async () => {
    getArtifacts.mockReturnValue(of([row('w', { documentKind: 'file' }), row('r', { mailingListWritable: false }), row('n', { mailingListUid: undefined })]));

    const { component } = await mount();

    const byId = Object.fromEntries(component.documents().map((doc) => [doc.id, doc.manageableType]));
    expect(byId).toEqual({ 'groupsio_artifact:w': 'file', 'groupsio_artifact:r': undefined, 'groupsio_artifact:n': undefined });
  });

  it.each([true, false])('disables Delete and says why only while viewing as someone else: %s (#7869)', async (viewingAs) => {
    impersonating.set(viewingAs);
    getArtifacts.mockReturnValue(of([row('a1')]));
    const { fixture, element } = await mount();

    element.querySelector<HTMLElement>('[data-testid="mailing-list-documents-actions-groupsio_artifact:a1"] button')?.click();
    await fixture.whenStable();

    const deleteItem = Array.from(document.body.querySelectorAll('li[role="menuitem"]')).find((item) => item.textContent?.trim() === 'Delete');
    expect(deleteItem).toBeTruthy();
    expect(deleteItem?.getAttribute('aria-disabled') === 'true').toBe(viewingAs);
    const note = element.querySelector('[data-testid="mailing-list-documents-impersonating"]');
    expect(note?.textContent?.trim()).toBe(viewingAs ? 'Editing is not available while viewing as someone else' : undefined);
  });

  it('shows no impersonation note to a viewer who has nothing to edit (#7869)', async () => {
    impersonating.set(true);
    getArtifacts.mockReturnValue(of([row('a1', { mailingListWritable: false })]));
    const { element } = await mount();

    expect(element.querySelector('[data-testid="mailing-list-documents-impersonating"]')).toBeNull();
  });

  it('shows an alert rather than the empty message when the documents cannot be loaded', async () => {
    getArtifacts.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));

    const { element, component } = await mount();

    expect(element.querySelector('[data-testid="mailing-list-documents-error"]')?.getAttribute('role')).toBe('alert');
    expect(element.textContent).not.toContain('No documents have been shared');
    expect(component.loading()).toBe(false);
  });

  it('says so when the list has no documents', async () => {
    getArtifacts.mockReturnValue(of([]));

    const { element } = await mount();

    expect(element.textContent).toContain('No documents have been shared on this list yet');
  });

  it('deletes through the list uid and the artifact id, then hides the row', async () => {
    getArtifacts.mockReturnValue(of([row('a1'), row('a2')]));
    deleteArtifact.mockReturnValue(of(undefined));
    const { component } = await mount();

    component.onDocumentDelete(component.documents()[0]);

    expect(deleteArtifact).toHaveBeenCalledWith('list-1', 'a1');
    expect(component.documents().map((doc) => doc.id)).toEqual(['groupsio_artifact:a2']);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Deleted' }));
  });

  it('keeps the row and reports the failure when a delete is refused', async () => {
    getArtifacts.mockReturnValue(of([row('a1')]));
    deleteArtifact.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    const { component } = await mount();

    component.onDocumentDelete(component.documents()[0]);

    expect(component.documents()).toHaveLength(1);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Delete failed' }));
  });

  it('opens the rename dialog for the document and shows the name it returns', async () => {
    getArtifacts.mockReturnValue(of([row('a1', { documentKind: 'file' })]));
    const closed = new Subject<{ name: string } | undefined>();
    open.mockReturnValue({ onClose: closed });
    const { component } = await mount();

    component.onDocumentRename(component.documents()[0]);
    closed.next({ name: 'Q3 roadmap' });

    const config = open.mock.calls[0][1];
    expect(config.data).toMatchObject({ mode: 'rename', entityType: 'mailing_list', entityId: 'list-1', documentUid: 'a1', documentType: 'file' });
    expect(component.documents()[0].name).toBe('Q3 roadmap');
  });

  it('leaves the name alone when the rename dialog is dismissed', async () => {
    getArtifacts.mockReturnValue(of([row('a1')]));
    const closed = new Subject<undefined>();
    open.mockReturnValue({ onClose: closed });
    const { component } = await mount();

    component.onDocumentRename(component.documents()[0]);
    closed.next(undefined);

    expect(component.documents()[0].name).toBe('Doc a1');
    expect(add).not.toHaveBeenCalled();
  });

  it("refetches when the page moves to another list and forgets the previous list's deletes", async () => {
    getArtifacts.mockImplementation((uid: string) => of([row('a1', { mailingListUid: uid })]));
    deleteArtifact.mockReturnValue(of(undefined));
    const { fixture, component } = await mount({ uid: 'list-1' });
    component.onDocumentDelete(component.documents()[0]);
    expect(component.documents()).toEqual([]);

    fixture.componentRef.setInput('mailingList', { uid: 'list-2' } as GroupsIOMailingList);
    await fixture.whenStable();

    expect(getArtifacts).toHaveBeenLastCalledWith('list-2');
    expect(component.documents().map((doc) => doc.mailingListUid)).toEqual(['list-2']);
  });

  it('filters by name after the search settles', async () => {
    getArtifacts.mockReturnValue(of([row('a1', { name: 'Charter' }), row('a2', { name: 'Meeting minutes' })]));
    const { component } = await mount();

    component.filterForm.controls.search.setValue('  MINUTES ');
    await new Promise((resolve) => setTimeout(resolve, 350));

    expect(component.filteredDocuments().map((doc) => doc.name)).toEqual(['Meeting minutes']);
  });
});
