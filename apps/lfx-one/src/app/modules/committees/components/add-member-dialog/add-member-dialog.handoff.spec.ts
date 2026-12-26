// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { NavigationStart, Router } from '@angular/router';
import { CommitteeMemberImportDialogService } from '@app/shared/services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@app/shared/services/committee-member-import.service';
import { CommitteeService } from '@app/shared/services/committee.service';
import { MeetingService } from '@app/shared/services/meeting.service';
import { SearchService } from '@app/shared/services/search.service';
import { UserService } from '@app/shared/services/user.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ImportMembersDialogComponent } from '../import-members-dialog/import-members-dialog.component';
import { AddMemberDialogComponent } from './add-member-dialog.component';

@Component({ selector: 'lfx-import-preview-stub', template: 'preview' })
class ImportPreviewStubComponent {}

// Real PrimeNG dialogs: the body scroll lock is shared by every modal, so only the true open and close order shows it.
describe('Add Member hand-off to Import members: body scroll lock (#7154)', () => {
  afterEach(() => {
    TestBed.inject(DialogService).dialogComponentRefMap.forEach((_, ref) => ref.destroy());
    TestBed.resetTestingModule();
    document.body.classList.remove('p-overflow-hidden');
  });

  /** Opens Add Member in a real dialog and submits six addresses. */
  async function handOff() {
    const routerEvents = new Subject<unknown>();
    TestBed.configureTestingModule({
      providers: [
        provideNoopAnimations(),
        provideHttpClient(),
        provideHttpClientTesting(),
        DialogService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: Router, useValue: { events: routerEvents } },
        {
          provide: CommitteeService,
          useValue: { getCommitteeMembers: vi.fn(() => of([])), getCommitteeInvites: vi.fn(() => of([])) },
        },
        { provide: CommitteeMemberImportService, useValue: { viewerSubject: signal('synthetic-manager'), getRun: () => undefined } },
        { provide: MeetingService, useValue: {} },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: SearchService, useValue: { searchUsers: vi.fn(() => of([])) } },
      ],
    });
    const dialogService = TestBed.inject(DialogService);
    const open = dialogService.open.bind(dialogService);
    const opened = vi
      .spyOn(dialogService, 'open')
      .mockImplementation((component, config) => open(component === ImportMembersDialogComponent ? ImportPreviewStubComponent : component, config));
    TestBed.inject(CommitteeMemberImportDialogService);

    const addMemberRef = dialogService.open(AddMemberDialogComponent, {
      modal: true,
      data: { mode: 'direct-add', committee: { uid: 'committee-1', name: 'Example Group' }, existingMembers: [], existingInvites: [] },
    })!;
    await vi.waitFor(() => expect(document.body.classList).toContain('p-overflow-hidden'));
    const addMember = dialogService.getInstance(addMemberRef)!.componentRef!.instance as AddMemberDialogComponent;

    addMember.form.controls.emails.setValue(Array.from({ length: 6 }, (_, i) => `person${i}@example.com`).join('\n'));
    addMember.onSubmit();

    return { opened, routerEvents };
  }

  it('keeps the page locked while the preview is open', async () => {
    const { opened } = await handOff();

    await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(2));
    // Add Member's element goes only once its leave animation has ended, which is when it releases the lock.
    await vi.waitFor(() => {
      expect(document.querySelector('lfx-add-member-dialog')).toBeNull();
      expect(document.querySelector('.p-dialog lfx-import-preview-stub')).not.toBeNull();
    });

    expect(document.body.classList).toContain('p-overflow-hidden');
  });

  it('opens no preview when the page is left while Add Member is closing', async () => {
    const { opened, routerEvents } = await handOff();

    routerEvents.next(new NavigationStart(1, '/elsewhere'));
    await vi.waitFor(() => expect(document.querySelector('.p-dialog')).toBeNull());

    expect(opened).toHaveBeenCalledTimes(1);
  });
});
