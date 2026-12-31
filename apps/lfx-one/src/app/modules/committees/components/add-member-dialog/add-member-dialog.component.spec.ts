// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Which existing invitations block a new one in the Add Member dialog. Synthetic data only.

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS, NO_COMPANY_ORGANIZATION } from '@lfx-one/shared/constants';
import {
  AddMemberDialogMode,
  Committee,
  CommitteeInvite,
  CommitteeInviteAccountReconcileResponse,
  CommitteeMember,
  CommitteeMemberNameLookupResponse,
  DecoratedCommitteeSearchResult,
  MeetingRegistrant,
  MemberImportDialogData,
  UserSearchResult,
} from '@lfx-one/shared/interfaces';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { MeetingService } from '@services/meeting.service';
import { OrganizationService } from '@services/organization.service';
import { SearchService } from '@services/search.service';
import { UserService } from '@services/user.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AddMemberDialogComponent } from './add-member-dialog.component';

const EXPIRED = {
  uid: 'invite-expired',
  invitee_email: 'expired.invitee@example.com',
  status: 'pending',
  expires_at: '2020-01-01T00:00:00Z',
} as CommitteeInvite;
const LIVE = { uid: 'invite-live', invitee_email: 'live.invitee@example.com', status: 'pending', expires_at: '2999-01-01T00:00:00Z' } as CommitteeInvite;
const LEGACY = { uid: 'invite-legacy', invitee_email: 'legacy.invitee@example.com', status: 'pending' } as CommitteeInvite;

describe('AddMemberDialogComponent existing invitations', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function categorize(emails: string[]) {
    await TestBed.configureTestingModule({
      imports: [AddMemberDialogComponent],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CommitteeService, useValue: {} },
        { provide: MeetingService, useValue: {} },
        { provide: SearchService, useValue: {} },
        { provide: CommitteeMemberImportDialogService, useValue: {} },
        { provide: CommitteeMemberImportService, useValue: { getRun: () => undefined } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: {
              mode: 'invite',
              committee: { uid: 'committee-1', name: 'Docs Working Group' } as Committee,
              existingMembers: [],
              existingInvites: [EXPIRED, LIVE, LEGACY],
            },
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(AddMemberDialogComponent);
    fixture.detectChanges();
    fixture.componentInstance.form.get('emails')!.setValue(emails.join('\n'));
    fixture.detectChanges();
    return fixture.componentInstance.categorized();
  }

  it('lets an expired invitation be invited again', async () => {
    const result = await categorize(['expired.invitee@example.com']);

    expect(result.toInvite).toEqual(['expired.invitee@example.com']);
    expect(result.alreadyInvited).toEqual([]);
  });

  it('still flags a live invitation and a legacy one without an expiry as already invited', async () => {
    const result = await categorize(['live.invitee@example.com', 'legacy.invitee@example.com']);

    expect(result.alreadyInvited).toEqual(['live.invitee@example.com', 'legacy.invitee@example.com']);
    expect(result.toInvite).toEqual([]);
  });
});

describe('AddMemberDialogComponent member names', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function setup(mode: AddMemberDialogMode = 'direct-add', collectOnly = false, group: Partial<Committee> = {}, runStatus?: 'importing' | 'settled') {
    const snapshots = {} as MemberImportDialogData;
    const importDialog = {
      preparePastedList: vi.fn((): Observable<MemberImportDialogData | null> => of(snapshots)),
      openWhenClosed: vi.fn<(data: MemberImportDialogData, closed$: Observable<unknown>, onRefused: () => void) => void>(),
    };
    const destroyed = new Subject<void>();
    const committeeService = {
      createCommitteeMember: vi.fn(() => of({} as CommitteeMember)),
      createCommitteeInvite: vi.fn(() => of({} as CommitteeInvite)),
      revokeCommitteeInvite: vi.fn(() => of(undefined)),
      reconcileAccountInvites: vi.fn(() => of({ revoked: 0, unresolved: 0, failed: 0 })),
    };
    const meetingService = { getMeetingRegistrants: vi.fn(() => of([] as MeetingRegistrant[])) };
    const close = vi.fn();
    const message = vi.fn();
    await TestBed.configureTestingModule({
      imports: [AddMemberDialogComponent],
      providers: [
        provideNoopAnimations(),
        // The company search a company-required group renders reads over HTTP.
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MessageService, useValue: { add: message } },
        { provide: CommitteeService, useValue: committeeService },
        { provide: MeetingService, useValue: meetingService },
        { provide: SearchService, useValue: { searchUsers: vi.fn(() => of([])) } },
        { provide: CommitteeMemberImportDialogService, useValue: importDialog },
        { provide: CommitteeMemberImportService, useValue: { getRun: () => (runStatus ? { status: runStatus } : undefined) } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: DynamicDialogRef, useValue: { close, onDestroy: destroyed } },
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: {
              mode,
              collectOnly,
              committee: { uid: 'committee-1', name: 'Example Group', ...group },
              existingMembers: [{ email: 'existing@example.com' }],
              existingInvites: [{ uid: 'invite-1', invitee_email: 'first.last@example.com', status: 'pending', expires_at: '2999-01-01T00:00:00Z' }],
            },
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AddMemberDialogComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, committeeService, meetingService, importDialog, close, message, destroyed, snapshots };
  }

  it('counts named, quoted and bracketed addresses as the import preview does', async () => {
    const { component, fixture } = await setup();
    component.form.controls.emails.setValue(
      'Ada Test <ada.test@example.com>, b1.test@example.com, "b2.test@example.com", (b3.test@example.com), <existing@example.com>'
    );
    fixture.detectChanges();

    expect(component.parsed().invalid).toEqual([]);
    expect(component.categorized().toInvite).toEqual(['ada.test@example.com', 'b1.test@example.com', 'b2.test@example.com', 'b3.test@example.com']);
    expect(component.categorized().alreadyMembers).toEqual(['existing@example.com']);
    expect(component.memberNamesForm.getRawValue().map((row) => row.email)).toEqual(component.categorized().toInvite);
    expect(fixture.nativeElement.textContent).not.toContain('not valid');
  });

  it('sends notification emails by default', async () => {
    const { component } = await setup();

    expect(component.form.get('send_notification')!.value).toBe(true);
  });

  const people = (count: number): string => Array.from({ length: count }, (_, i) => `person${i}@example.com`).join('\n');

  it('adds 5 addresses one request each, with notification emails on', async () => {
    const { component, fixture, committeeService, importDialog } = await setup();
    component.form.controls.emails.setValue(people(5));
    component.memberNamesForm.controls.forEach((row) => row.patchValue({ first_name: 'First', last_name: 'Last' }));
    fixture.detectChanges();

    expect(component.handsOffToImport()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-import-handoff"]')).toBeNull();
    component.onSubmit();

    expect(committeeService.createCommitteeMember).toHaveBeenCalledTimes(5);
    expect(committeeService.createCommitteeMember).toHaveBeenCalledWith('committee-1', expect.anything(), { skipNotification: false });
    expect(importDialog.preparePastedList).not.toHaveBeenCalled();
  });

  it('hands 6 addresses to the import preview without asking for names or writing anything', async () => {
    const { component, fixture, committeeService, importDialog, close, destroyed, snapshots } = await setup();
    component.form.controls.emails.setValue(people(6));
    component.memberNamesForm.at(0).patchValue({ first_name: ' Ada ', last_name: 'Example' });
    component.form.controls.role.setValue('Chair');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="add-member-import-handoff"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-names"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-send-notification"]')).toBeNull();
    expect(component.submitLabel()).toBe('Review 6 addresses');
    expect(component.canSubmit()).toBe(true);
    component.onSubmit();

    expect(importDialog.preparePastedList).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ uid: 'committee-1' }), {
      text: people(6),
      names: { 'person0@example.com': { first_name: 'Ada', last_name: 'Example' } },
      role: 'Chair',
    });
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
    // The preview waits for this dialog to be destroyed.
    expect(importDialog.openWhenClosed).toHaveBeenCalledExactlyOnceWith(snapshots, destroyed, expect.any(Function));
  });

  it('says nothing, and stays usable, when the page was left during the read', async () => {
    const { component, importDialog, close, message } = await setup();
    importDialog.preparePastedList.mockReturnValue(EMPTY);
    component.form.controls.emails.setValue(people(6));
    component.onSubmit();

    expect(component.submitting()).toBe(false);
    expect(close).not.toHaveBeenCalled();
    expect(message).not.toHaveBeenCalled();
  });

  it('says the list was not carried over when the preview does not open', async () => {
    const { component, importDialog, message } = await setup();
    importDialog.openWhenClosed.mockImplementation((_data, _closed$, onRefused) => onRefused());
    component.form.controls.emails.setValue(people(6));
    component.onSubmit();

    expect(message).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Unable to Open Import' }));
  });

  it.each([
    ['the snapshots fail to load', (): Observable<MemberImportDialogData | null> => throwError(() => new HttpErrorResponse({ status: 503 }))],
    ['an import view is already open', (): Observable<MemberImportDialogData | null> => of(null)],
  ])('stays open with the list when %s', async (_label, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { component, importDialog, close, message } = await setup();
    importDialog.preparePastedList.mockImplementation(answer);
    component.form.controls.emails.setValue(people(6));
    component.onSubmit();

    expect(close).not.toHaveBeenCalled();
    expect(component.submitting()).toBe(false);
    expect(component.form.controls.emails.value).toBe(people(6));
    expect(message).toHaveBeenCalledWith(expect.objectContaining({ summary: 'Unable to Open Import' }));
    vi.restoreAllMocks();
  });

  it.each([
    ['settled' as const, 'This group has an import report. Dismiss it on the Members tab first.'],
    ['importing' as const, 'An import is running for this group; wait for it to finish.'],
  ])('blocks the hand-off while the group has a %s import run', async (status, note) => {
    const { component, fixture, importDialog } = await setup('direct-add', false, {}, status);
    component.form.controls.emails.setValue(people(6));
    fixture.detectChanges();

    expect(component.canSubmit()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-import-report-blocks"]').textContent.trim()).toBe(note);
    component.onSubmit();
    expect(importDialog.preparePastedList).not.toHaveBeenCalled();
  });

  it.each([
    ['an invitation', 'invite' as const, false, {}],
    ['a group that requires a company', 'direct-add' as const, false, { business_email_required: true }],
  ])('never hands off %s', async (_label, mode, collectOnly, group) => {
    const { component } = await setup(mode, collectOnly, group);
    component.form.controls.emails.setValue(people(6));

    expect(component.handsOffToImport()).toBe(false);
  });

  it.each([
    ['', ''],
    ['', 'Last'],
    ['First', ''],
    [' \t\u00a0', 'Last'],
    ['First', '\n\u2003'],
  ])('blocks missing or blank names (%j, %j) before any request', async (first, last) => {
    const { component, fixture, committeeService } = await setup();
    component.form.controls.emails.setValue('first.last@example.com');
    component.memberNamesForm.at(0).patchValue({ first_name: first, last_name: last });
    fixture.detectChanges();
    expect(component.canSubmit()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-submit"] button').disabled).toBe(true);
    component.onSubmit();
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
    expect(component.memberNamesForm.at(0).controls.first_name.touched).toBe(true);
  });

  it('sends distinct trimmed names for each person and preserves pending-invitation cleanup', async () => {
    const { component, fixture, committeeService, close } = await setup();
    component.form.controls.emails.setValue(' First.Last@Example.com\nsecond.member@example.com\nexisting@example.com\nFIRST.LAST@example.com');
    expect(component.memberNamesForm.length).toBe(2);
    component.memberNamesForm.at(0).patchValue({ first_name: ' First ', last_name: ' Last ' });
    component.memberNamesForm.at(1).patchValue({ first_name: 'Second', last_name: 'Member' });
    fixture.detectChanges();
    expect(component.canSubmit()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-submit"] button').disabled).toBe(false);
    component.onSubmit();
    expect(committeeService.createCommitteeMember.mock.calls).toEqual([
      ['committee-1', { email: 'first.last@example.com', first_name: 'First', last_name: 'Last' }, { skipNotification: false }],
      ['committee-1', { email: 'second.member@example.com', first_name: 'Second', last_name: 'Member' }, { skipNotification: false }],
    ]);
    expect(committeeService.revokeCommitteeInvite).toHaveBeenCalledWith('committee-1', 'invite-1');
    // The only pending invite matched a submitted member, so there is no other invite to check (#7277).
    expect(committeeService.reconcileAccountInvites).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(2);
  });

  it('keeps names with the matching email when addresses are reordered or removed', async () => {
    const { component } = await setup();
    component.form.controls.emails.setValue('first.last@example.com\nsecond.member@example.com');
    component.memberNamesForm.at(0).patchValue({ first_name: 'First', last_name: 'Last' });
    component.form.controls.emails.setValue('second.member@example.com\nfirst.last@example.com');
    expect(component.memberNamesForm.at(1).controls.first_name.value).toBe('First');
    expect(component.memberNamesForm.at(0).controls.first_name.value).toBe('');
    component.form.controls.emails.setValue('first.last@example.com');
    expect(component.canSubmit()).toBe(true);
    component.form.controls.emails.setValue('third.member@example.com');
    expect(component.memberNamesForm.at(0).controls.first_name.value).toBe('');
    expect(component.canSubmit()).toBe(false);
  });

  it('prefills search names and requires completing a partial search profile', async () => {
    const { component, fixture } = await setup();
    component.addEmail({ email: 'first.last@example.com', first_name: ' First ', last_name: '' } as DecoratedCommitteeSearchResult);
    fixture.detectChanges();
    expect(component.memberNamesForm.at(0).controls.first_name.value).toBe('First');
    expect(component.canSubmit()).toBe(false);
    component.memberNamesForm.at(0).controls.last_name.setValue('Last');
    expect(component.canSubmit()).toBe(true);
    const input = fixture.nativeElement.querySelector('[data-test="add-member-first-name"]');
    expect(input.id).toBe('add-member-first-name-0');
    expect(input.getAttribute('aria-required')).toBe('true');
    expect(fixture.nativeElement.querySelector(`label[for="${input.id}"]`)).not.toBeNull();
  });

  it('preserves meeting names without overwriting reviewed names on re-import', async () => {
    const { component, meetingService } = await setup();
    meetingService.getMeetingRegistrants.mockReturnValue(
      of([
        { email: 'first.last@example.com', first_name: 'First', last_name: 'Last' },
        { email: 'second.member@example.com', first_name: 'Second', last_name: '' },
      ] as MeetingRegistrant[])
    );
    component.importForm.controls.meeting.setValue('meeting-1');
    component.onImportFromMeeting();
    expect(component.memberNamesForm.at(0).getRawValue()).toEqual({ email: 'first.last@example.com', first_name: 'First', last_name: 'Last' });
    expect(component.canSubmit()).toBe(false);
    component.memberNamesForm.at(1).patchValue({ first_name: 'Reviewed', last_name: 'Member' });
    component.importForm.controls.meeting.setValue('meeting-1');
    component.onImportFromMeeting();
    expect(component.memberNamesForm.at(1).controls.first_name.value).toBe('Reviewed');
    expect(component.canSubmit()).toBe(true);
  });

  it('limits names by Unicode code points rather than UTF-16 units', async () => {
    const { component } = await setup();
    component.form.controls.emails.setValue('first.last@example.com');
    component.memberNamesForm.at(0).patchValue({ first_name: '😀'.repeat(100), last_name: 'Last' });
    expect(component.canSubmit()).toBe(true);
    component.memberNamesForm.at(0).controls.first_name.setValue('😀'.repeat(101));
    expect(component.canSubmit()).toBe(false);
  });

  it('keeps names editable and shows upstream validation errors when creation fails', async () => {
    const { component, committeeService, close, message } = await setup();
    component.form.controls.emails.setValue('first.last@example.com');
    component.memberNamesForm.at(0).patchValue({ first_name: 'First', last_name: 'Last' });
    committeeService.createCommitteeMember.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'last_name is required' } }))
    );
    component.onSubmit();
    expect(close).not.toHaveBeenCalled();
    expect(component.canSubmit()).toBe(true);
    expect(message).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining('last_name is required') }));
    expect(committeeService.revokeCommitteeInvite).not.toHaveBeenCalled();
  });

  it.each([false, true])('leaves email-only invitations unchanged (collectOnly=%j)', async (collectOnly) => {
    const { component, fixture, committeeService, close } = await setup('invite', collectOnly);
    component.form.controls.emails.setValue('new.invitee@example.com');
    fixture.detectChanges();
    expect(component.canSubmit()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="add-member-names"]')).toBeNull();
    component.onSubmit();
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
    if (collectOnly) {
      expect(committeeService.createCommitteeInvite).not.toHaveBeenCalled();
      expect(close).toHaveBeenCalledWith([{ invitee_email: 'new.invitee@example.com', role: null, organization: null }]);
    } else {
      expect(committeeService.createCommitteeInvite).toHaveBeenCalledWith('committee-1', {
        invitee_email: 'new.invitee@example.com',
        role: null,
        organization: undefined,
      });
    }
  });
});

// State-only mount for the typeahead's signals (unit-test-cost rule): the real fields, forms and
// services, with no DOM.
@Component({ selector: 'lfx-add-member-dialog-state-only', template: '' })
class StateOnlyAddMemberDialog extends AddMemberDialogComponent {}

describe('AddMemberDialogComponent search and LF account lookup (#7229)', () => {
  const COMMITTEE_UID = 'c0000000-0000-0000-0000-000000000001';
  const OUTSIDER_EMAIL = 'ada@acme-motors.example';

  function row(overrides: Partial<UserSearchResult>): UserSearchResult {
    return {
      uid: 'row',
      email: 'someone@acme-motors.example',
      first_name: 'Some',
      last_name: 'One',
      job_title: null,
      organization: null,
      committee: null,
      type: 'committee_member',
      username: null,
      ...overrides,
    };
  }

  const ACCOUNT_ROW = row({ uid: 'ada-lovelace', email: OUTSIDER_EMAIL, first_name: 'Ada', last_name: 'Lovelace', username: 'ada-lovelace' });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  async function setup(
    options: {
      committee?: Partial<Committee> | null;
      mode?: AddMemberDialogMode;
      groupRows?: UserSearchResult[];
      accountRow?: UserSearchResult | null;
      existingMembers?: Partial<CommitteeMember>[];
      render?: boolean;
    } = {}
  ) {
    const searchService = { searchUsers: vi.fn(() => of(options.groupRows ?? [])), getUserCurrentEmployer: vi.fn(() => of(null)) };
    const committeeService = { lookupMemberAccount: vi.fn(() => of(options.accountRow === undefined ? ACCOUNT_ROW : options.accountRow)) };
    await TestBed.configureTestingModule({
      imports: [AddMemberDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: committeeService },
        { provide: MeetingService, useValue: {} },
        { provide: SearchService, useValue: searchService },
        { provide: CommitteeMemberImportDialogService, useValue: {} },
        { provide: CommitteeMemberImportService, useValue: { getRun: () => undefined } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: {
              mode: options.mode ?? 'direct-add',
              committee: options.committee === undefined ? { uid: COMMITTEE_UID, name: 'Example Group', writer: true } : options.committee,
              existingMembers: options.existingMembers ?? [],
              existingInvites: [],
            },
          },
        },
      ],
    }).compileComponents();

    vi.useFakeTimers();
    const fixture = TestBed.createComponent(options.render ? AddMemberDialogComponent : StateOnlyAddMemberDialog);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    function search(query: string): DecoratedCommitteeSearchResult[] {
      component.searchForm.get('query')!.setValue(query);
      vi.advanceTimersByTime(300);
      fixture.detectChanges();
      return component.searchResults();
    }

    return { fixture, component, searchService, committeeService, search };
  }

  it('looks a writer’s full email up and labels the account row LF Account', async () => {
    const { committeeService, search } = await setup();

    const results = search(` ${OUTSIDER_EMAIL} `);

    expect(committeeService.lookupMemberAccount).toHaveBeenCalledWith(COMMITTEE_UID, OUTSIDER_EMAIL);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ email: OUTSIDER_EMAIL, first_name: 'Ada', last_name: 'Lovelace', lfAccount: true, alreadyMember: false });
  });

  it.each([
    ['a name', 'Ada Lovelace'],
    ['a partial address', 'ada@acme-motors'],
    ['a local part only', 'ada@'],
  ])('never looks %s up, even for a writer', async (_label, query) => {
    const { committeeService, searchService, search } = await setup();

    search(query);

    expect(searchService.searchUsers).toHaveBeenCalledWith(query, 'committee_member');
    expect(committeeService.lookupMemberAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['a non-writer', { uid: COMMITTEE_UID, name: 'Example Group', writer: false }, 'invite' as AddMemberDialogMode],
    ['a group with no uid yet', { name: 'Unsaved Group', writer: true }, 'invite' as AddMemberDialogMode],
    ['no group at all', null, 'direct-add' as AddMemberDialogMode],
  ])('never looks a full email up for %s', async (_label, committee, mode) => {
    const { component, committeeService, search } = await setup({ committee, mode });

    const results = search(OUTSIDER_EMAIL);

    expect(component.canLookupAccounts()).toBe(false);
    expect(committeeService.lookupMemberAccount).not.toHaveBeenCalled();
    expect(results).toEqual([]);
  });

  it('uses the verified account instead of copying details from a same-email group row without an LFID', async () => {
    const groupRow = row({ uid: 'member-1', email: 'Ada@Acme-Motors.example', first_name: 'Previous', job_title: 'Engineer' });
    const { search } = await setup({ groupRows: [groupRow] });

    const results = search(OUTSIDER_EMAIL);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ ...ACCOUNT_ROW, lfAccount: true });
  });

  it('keeps richer group details when the directory and group LFIDs match', async () => {
    const groupRow = row({ uid: 'member-1', email: OUTSIDER_EMAIL, username: ACCOUNT_ROW.username, job_title: 'Engineer' });
    const { search } = await setup({ groupRows: [groupRow] });

    expect(search(OUTSIDER_EMAIL)).toEqual([expect.objectContaining({ uid: 'member-1', job_title: 'Engineer', lfAccount: true })]);
  });

  it('does not prefill a conflicting group account or mark the verified account as already a member', async () => {
    const stale = row({ uid: 'member-1', email: OUTSIDER_EMAIL, username: 'other-lfid', first_name: 'Other', job_title: 'Engineer' });
    const { search } = await setup({
      groupRows: [stale],
      existingMembers: [{ email: 'previous@acme-motors.example', username: stale.username ?? '' }],
    });

    expect(search(OUTSIDER_EMAIL)).toEqual([expect.objectContaining({ ...ACCOUNT_ROW, alreadyMember: false, lfAccount: true })]);
  });

  it('marks the verified row Already member when the same-email group row has no LFID and the member joined with another email', async () => {
    const groupRow = row({ uid: 'member-1', email: OUTSIDER_EMAIL, username: null });
    const { search } = await setup({ groupRows: [groupRow], existingMembers: [{ email: 'ada.primary@acme-motors.example', username: 'ada-lovelace' }] });

    expect(search(OUTSIDER_EMAIL)).toEqual([expect.objectContaining({ ...ACCOUNT_ROW, alreadyMember: true, lfAccount: true })]);
  });

  it('puts the account row first, ahead of other group rows', async () => {
    const other = row({ uid: 'member-2', email: 'ada@acme-motors.example.net' });
    const { search } = await setup({ groupRows: [other] });

    expect(search(OUTSIDER_EMAIL).map((r) => r.uid)).toEqual(['ada-lovelace', 'member-2']);
  });

  it('marks the account row Already member when its username belongs to a member who joined with another email', async () => {
    const { search } = await setup({ existingMembers: [{ email: 'ada.primary@acme-motors.example', username: 'ada-lovelace' }] });

    expect(search(OUTSIDER_EMAIL)[0]).toMatchObject({ email: OUTSIDER_EMAIL, alreadyMember: true });
  });

  it('marks another search result for a picked LF account as Added until the original email is removed', async () => {
    const { component, committeeService, search } = await setup();
    const alternateEmail = 'ada.secondary@acme-motors.example';
    const [primary] = search(OUTSIDER_EMAIL);
    component.addEmail(primary);

    committeeService.lookupMemberAccount.mockReturnValueOnce(of({ ...ACCOUNT_ROW, email: alternateEmail }));
    const [alternate] = search(alternateEmail);
    expect(alternate).toMatchObject({ email: alternateEmail, added: true });
    component.addEmail(alternate);
    expect(component.form.controls.emails.value).toBe(OUTSIDER_EMAIL);

    component.form.controls.emails.setValue('');
    expect(component.searchResults()[0]).toMatchObject({ email: alternateEmail, added: false });

    // Manually re-entering an email does not reattach the discarded search identity.
    component.form.controls.emails.setValue(OUTSIDER_EMAIL);
    expect(component.searchResults()[0]).toMatchObject({ email: alternateEmail, added: false });
  });

  it('does not disable a case-distinct LFID that has a different email from picked and existing members', async () => {
    const { component, committeeService, search } = await setup({
      existingMembers: [{ email: 'member@acme-motors.example', username: 'ada-lovelace' }],
      accountRow: { ...ACCOUNT_ROW, username: 'Ada-Lovelace' },
    });
    const [picked] = search(OUTSIDER_EMAIL);
    expect(picked.alreadyMember).toBe(false);
    component.addEmail(picked);

    const distinctEmail = 'distinct@acme-motors.example';
    committeeService.lookupMemberAccount.mockReturnValueOnce(of({ ...ACCOUNT_ROW, email: distinctEmail, username: 'ADA-LOVELACE' }));
    expect(search(distinctEmail)[0]).toMatchObject({ alreadyMember: false, added: false });
  });

  it('still shows the group rows when the lookup fails or finds nobody', async () => {
    const groupRow = row({ uid: 'member-3', email: OUTSIDER_EMAIL, username: null });
    const { search } = await setup({ groupRows: [groupRow], accountRow: null });

    const results = search(OUTSIDER_EMAIL);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ uid: 'member-3', lfAccount: false });
  });

  it('offers the full-email hint only to writers', async () => {
    const writer = await setup();
    expect(writer.component.searchPlaceholder()).toBe('Search groups you can see by name or LF username, or enter a full email…');
    TestBed.resetTestingModule();

    const member = await setup({ committee: { uid: COMMITTEE_UID, name: 'Example Group', writer: false }, mode: 'invite' });
    expect(member.component.searchPlaceholder()).toBe('Search groups you can see by name, LF username or email…');
  });

  it('renders the writer’s helper line and placeholder, wired to the search box', async () => {
    const { fixture } = await setup({ render: true });
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[data-testid="add-member-search-help"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Searches people in groups you can see, by name, LF username or email. Enter a full email to also find their LF account.'
    );
    const input = element.querySelector<HTMLInputElement>('input[aria-describedby="add-member-search-help"]');
    expect(input?.placeholder).toBe('Search groups you can see by name or LF username, or enter a full email…');
  });

  it('renders the group-only helper line and placeholder for a non-writer', async () => {
    const { fixture } = await setup({ committee: { uid: COMMITTEE_UID, name: 'Example Group', writer: false }, mode: 'invite', render: true });
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[data-testid="add-member-search-help"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Searches people in groups you can see, by name, LF username or email.'
    );
    expect(element.querySelector<HTMLInputElement>('input[aria-describedby="add-member-search-help"]')?.placeholder).toBe(
      'Search groups you can see by name, LF username or email…'
    );
  });

  it('masks directory matches from Session Replay and keeps member emails out of test ids and action names', async () => {
    const { fixture, search } = await setup({ render: true });

    search(OUTSIDER_EMAIL);

    const element: HTMLElement = fixture.nativeElement;
    const list = element.querySelector('[data-testid="add-member-results"]');
    const rows = Array.from(element.querySelectorAll('[role="option"]'));
    expect(list?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(rows).toHaveLength(1);
    expect(rows[0].getAttribute('data-testid')).toBe('add-member-result-0');
    expect(rows[0].getAttribute('data-dd-action-name')).toBe('Select member search result');
    expect(element.innerHTML.match(/data-testid="[^"]*@[^"]*"/)).toBeNull();
  });

  it('masks the prefilled name fields from Session Replay', async () => {
    const { fixture, component, search } = await setup({ render: true });

    search(OUTSIDER_EMAIL);
    component.addEmail(component.searchResults()[0]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="add-member-name-row"]')?.getAttribute('data-dd-privacy')).toBe('mask');
  });

  it('masks the typed search text, the entered addresses and their preview from Session Replay', async () => {
    const { fixture, search } = await setup({ accountRow: null, render: true });

    search('nobody@example.test');

    const element: HTMLElement = fixture.nativeElement;
    const masked = (selector: string) => element.querySelector(selector)?.closest('[data-dd-privacy]')?.getAttribute('data-dd-privacy');
    expect(masked('[data-test="add-member-search-input"]')).toBe('mask');
    expect(masked('[data-testid="add-member-search-empty"]')).toBe('mask');
    expect(masked('[data-test="add-member-emails"]')).toBe('mask');
    expect(masked('[data-testid="add-member-preview"]')).toBe('mask');
  });

  it('says No matches covers only visible groups, not LF accounts', async () => {
    const { fixture, search } = await setup({ accountRow: null, render: true });

    search('Nobody Here');

    expect(fixture.nativeElement.querySelector('[data-testid="add-member-search-empty"]')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      "No one you can see matches “Nobody Here”. That doesn't mean they have no LF account. You can still add them by their email."
    );
  });

  it('offers inviting by email in the no-results state of invite mode', async () => {
    const { fixture, search } = await setup({ committee: { uid: COMMITTEE_UID, name: 'Example Group', writer: false }, mode: 'invite', render: true });

    search('Nobody Here');

    expect(fixture.nativeElement.querySelector('[data-testid="add-member-search-empty"]')?.textContent).toContain('You can still invite them by their email.');
  });

  it('says a result is not linked to an LF account, and leaves an LF Account row without the note', async () => {
    const unlinked = row({ uid: 'member-4', email: 'grace@acme-motors.example', first_name: 'Grace', username: null });
    const { fixture, search } = await setup({ groupRows: [unlinked], render: true });

    search(OUTSIDER_EMAIL);

    const element: HTMLElement = fixture.nativeElement;
    const rows = Array.from(element.querySelectorAll('[role="option"]'));
    const unlinkedIndex = rows.findIndex((option) => option.textContent?.includes('grace@acme-motors.example'));
    const linkedIndex = rows.findIndex((option) => option.textContent?.includes('LF Account'));
    expect(unlinkedIndex).toBeGreaterThanOrEqual(0);
    expect(linkedIndex).toBeGreaterThanOrEqual(0);
    expect(element.querySelector(`[data-testid="add-member-result-unlinked-${unlinkedIndex}"]`)?.textContent?.trim()).toBe(
      'Not linked to an LF account. Add them by their account email to link it.'
    );
    expect(element.querySelector(`[data-testid="add-member-result-unlinked-${linkedIndex}"]`)).toBeNull();
    // The linked row carries the shared LF Account badge (#7612); the unlinked row has none.
    expect(element.querySelector(`[data-testid="add-member-result-lf-account-${linkedIndex}"]`)?.textContent?.trim()).toBe('LF Account');
    expect(element.querySelector(`[data-testid="add-member-result-lf-account-${linkedIndex}"] [data-testid="ui-badge"]`)).not.toBeNull();
    expect(element.querySelector(`[data-testid="add-member-result-lf-account-${unlinkedIndex}"]`)).toBeNull();
  });

  it('tells an invite-only member to invite an unlinked result by email, not add them', async () => {
    const unlinked = row({ uid: 'member-4', email: 'grace@acme-motors.example', first_name: 'Grace', username: null });
    const { fixture, search } = await setup({
      committee: { uid: COMMITTEE_UID, name: 'Example Group', writer: false },
      mode: 'invite',
      groupRows: [unlinked],
      render: true,
    });

    search('Grace');

    const element: HTMLElement = fixture.nativeElement;
    const rows = Array.from(element.querySelectorAll('[role="option"]'));
    const unlinkedIndex = rows.findIndex((option) => option.textContent?.includes('grace@acme-motors.example'));
    expect(unlinkedIndex).toBeGreaterThanOrEqual(0);
    expect(element.querySelector(`[data-testid="add-member-result-unlinked-${unlinkedIndex}"]`)?.textContent?.trim()).toBe(
      'Not linked to an LF account. Invite them by their account email to link it.'
    );
  });
});

describe('AddMemberDialogComponent account invite reconcile (#7277)', () => {
  const SAME_EMAIL_INVITE = {
    uid: 'invite-1',
    invitee_email: 'first.last@example.com',
    status: 'pending',
    expires_at: '2999-01-01T00:00:00Z',
  } as CommitteeInvite;
  const ALT_EMAIL_INVITE = {
    uid: 'invite-alt',
    invitee_email: 'first.alt@example.com',
    status: 'pending',
    expires_at: '2999-01-01T00:00:00Z',
  } as CommitteeInvite;
  const ACCEPTED_INVITE = { uid: 'invite-accepted', invitee_email: 'accepted@example.com', status: 'accepted' } as CommitteeInvite;

  afterEach(() => TestBed.resetTestingModule());

  async function setup(
    existingInvites: CommitteeInvite[],
    reconcile: Observable<CommitteeInviteAccountReconcileResponse | null> = of({ revoked: 1, unresolved: 0, failed: 0 })
  ) {
    const committeeService = {
      createCommitteeMember: vi.fn((_uid: string, member: { email: string }) =>
        member.email === 'fails@example.com' ? throwError(() => new HttpErrorResponse({ status: 500 })) : of({} as CommitteeMember)
      ),
      revokeCommitteeInvite: vi.fn(() => of(undefined)),
      reconcileAccountInvites: vi.fn(() => reconcile),
    };
    const close = vi.fn();
    const message = vi.fn();
    await TestBed.configureTestingModule({
      imports: [AddMemberDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: message } },
        { provide: CommitteeService, useValue: committeeService },
        { provide: MeetingService, useValue: { getMeetingRegistrants: vi.fn(() => of([])) } },
        { provide: SearchService, useValue: { searchUsers: vi.fn(() => of([])) } },
        { provide: CommitteeMemberImportDialogService, useValue: {} },
        { provide: CommitteeMemberImportService, useValue: { getRun: () => undefined } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: DynamicDialogRef, useValue: { close } },
        {
          provide: DynamicDialogConfig,
          useValue: { data: { mode: 'direct-add', committee: { uid: 'committee-1', name: 'Example Group' }, existingMembers: [], existingInvites } },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AddMemberDialogComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;

    function submit(emails: string[]): void {
      component.form.controls.emails.setValue(emails.join('\n'));
      emails.forEach((_, index) => component.memberNamesForm.at(index).patchValue({ first_name: 'Synthetic', last_name: `Person ${index}` }));
      component.onSubmit();
    }

    const warnings = (): { summary?: string; detail?: string }[] =>
      message.mock.calls.map(([toast]) => toast).filter((toast) => toast.summary === 'Invitation Check Incomplete');

    return { committeeService, close, message, submit, warnings };
  }

  it('sends the other pending invite with only the added emails, then closes with the success count', async () => {
    const { committeeService, close, submit, warnings } = await setup([SAME_EMAIL_INVITE, ALT_EMAIL_INVITE, ACCEPTED_INVITE]);

    submit(['first.last@example.com', 'second.member@example.com']);

    expect(committeeService.revokeCommitteeInvite).toHaveBeenCalledWith('committee-1', 'invite-1');
    expect(committeeService.reconcileAccountInvites).toHaveBeenCalledExactlyOnceWith('committee-1', {
      member_emails: ['first.last@example.com', 'second.member@example.com'],
      invite_uids: ['invite-alt'],
    });
    expect(warnings()).toEqual([]);
    expect(close).toHaveBeenCalledWith(2);
  });

  it('never sends a failed add', async () => {
    const { committeeService, close, submit } = await setup([ALT_EMAIL_INVITE]);

    submit(['first.last@example.com', 'fails@example.com']);

    expect(committeeService.reconcileAccountInvites).toHaveBeenCalledExactlyOnceWith('committee-1', {
      member_emails: ['first.last@example.com'],
      invite_uids: ['invite-alt'],
    });
    expect(close).toHaveBeenCalledWith(1);
  });

  it('still sends the pending invite of an email whose add failed (mixed results)', async () => {
    const failedEmailInvite = { ...ALT_EMAIL_INVITE, uid: 'invite-failed', invitee_email: 'fails@example.com' };
    const { committeeService, close, submit } = await setup([failedEmailInvite]);

    submit(['first.last@example.com', 'fails@example.com']);

    // The failed add never ran its same-email cleanup, so only the account check can revoke this invite.
    expect(committeeService.revokeCommitteeInvite).not.toHaveBeenCalled();
    expect(committeeService.reconcileAccountInvites).toHaveBeenCalledExactlyOnceWith('committee-1', {
      member_emails: ['first.last@example.com'],
      invite_uids: ['invite-failed'],
    });
    expect(close).toHaveBeenCalledWith(1);
  });

  it('makes no call when every add failed', async () => {
    const { committeeService, close, submit } = await setup([ALT_EMAIL_INVITE]);

    submit(['fails@example.com']);

    expect(committeeService.reconcileAccountInvites).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('makes no call when no other pending invite exists', async () => {
    const { committeeService, close, submit, warnings } = await setup([SAME_EMAIL_INVITE, ACCEPTED_INVITE]);

    submit(['first.last@example.com']);

    expect(committeeService.revokeCommitteeInvite).toHaveBeenCalledWith('committee-1', 'invite-1');
    expect(committeeService.reconcileAccountInvites).not.toHaveBeenCalled();
    expect(warnings()).toEqual([]);
    expect(close).toHaveBeenCalledWith(1);
  });

  it.each([
    ['a failed or timed-out check', null],
    ['an unresolved lookup', { revoked: 0, unresolved: 1, failed: 0 }],
    ['a failed revoke', { revoked: 0, unresolved: 0, failed: 1 }],
  ])('warns without naming any address after %s and still closes', async (_label, response) => {
    const { close, submit, warnings } = await setup([ALT_EMAIL_INVITE], of(response));

    submit(['first.last@example.com']);

    expect(warnings()).toHaveLength(1);
    expect(warnings()[0].detail).not.toContain('@');
    expect(close).toHaveBeenCalledWith(1);
  });
});

describe('AddMemberDialogComponent name lookup for typed emails (#7799)', () => {
  const ADA = 'ada.test@example.com';
  const found = (email: string, source: 'existing_record' | 'account' = 'existing_record') => ({ email, first_name: 'Ada', last_name: 'Lovelace', source });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  async function setup(
    options: {
      impersonating?: boolean;
      writer?: boolean;
      /** Only for tests that read labels or type into the fields. */
      render?: boolean;
      group?: Partial<Committee>;
      existingMembers?: string[];
      lookup?: (emails: string[]) => Observable<CommitteeMemberNameLookupResponse>;
    } = {}
  ) {
    const lookup = options.lookup ?? ((emails: string[]) => of({ results: emails.map((email) => found(email.toLowerCase())) }));
    const committeeService = { lookupMemberNames: vi.fn((_uid: string, emails: string[]) => lookup(emails)) };
    const importDialog = { preparePastedList: vi.fn(() => of(null)) };
    await TestBed.configureTestingModule({
      imports: [AddMemberDialogComponent],
      providers: [
        provideNoopAnimations(),
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CommitteeService, useValue: committeeService },
        { provide: MeetingService, useValue: {} },
        { provide: SearchService, useValue: { searchUsers: vi.fn(() => of([])) } },
        { provide: CommitteeMemberImportDialogService, useValue: importDialog },
        { provide: CommitteeMemberImportService, useValue: { getRun: () => undefined } },
        { provide: UserService, useValue: { impersonating: signal(options.impersonating ?? false) } },
        { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: {
              mode: 'direct-add',
              committee: { uid: 'committee-1', name: 'Example Group', writer: options.writer ?? true, ...options.group },
              existingMembers: (options.existingMembers ?? []).map((email) => ({ email })),
              existingInvites: [],
            },
          },
        },
      ],
    }).compileComponents();
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(options.render ? AddMemberDialogComponent : StateOnlyAddMemberDialog);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;

    function enter(emails: string, wait = ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS): void {
      component.form.controls.emails.setValue(emails);
      vi.advanceTimersByTime(wait);
      fixture.detectChanges();
    }

    /** Types into a rendered name field, as the manager would. */
    function type(field: 'first' | 'last', value: string): void {
      const input = element.querySelector<HTMLInputElement>(`#add-member-${field}-name-0`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    const names = () => component.memberNamesForm.getRawValue().map((row) => `${row.first_name}|${row.last_name}`);
    const labels = () =>
      [...element.querySelectorAll('[data-testid="add-member-name-row"]')].map((row) =>
        (row.querySelector('[data-testid="add-member-name-source"]')?.textContent ?? '').trim()
      );

    return { fixture, component, committeeService, importDialog, enter, type, names, labels };
  }

  it('fills the names of a typed email from LFX records and says where they came from', async () => {
    const { component, committeeService, enter, names, labels } = await setup({ render: true });
    enter(ADA);

    expect(committeeService.lookupMemberNames).toHaveBeenCalledExactlyOnceWith('committee-1', [ADA]);
    expect(names()).toEqual(['Ada|Lovelace']);
    expect(labels()).toEqual(['Existing record']);
    expect(component.canSubmit()).toBe(true);
  });

  it('labels a name from the LF account as the preview does, and asks with the address as typed', async () => {
    const { committeeService, enter, labels } = await setup({ render: true, lookup: () => of({ results: [found(ADA, 'account')] }) });
    enter('Ada.Test@example.com');

    expect(committeeService.lookupMemberNames).toHaveBeenCalledWith('committee-1', ['Ada.Test@example.com']);
    expect(labels()).toEqual(['LF account']);
  });

  it('leaves the fields empty and required on a miss', async () => {
    const { component, enter, names, labels } = await setup({ render: true, lookup: () => of({ results: [] }) });
    enter(ADA);

    expect(names()).toEqual(['|']);
    expect(labels()).toEqual(['']);
    expect(component.canSubmit()).toBe(false);
  });

  it('treats a failed lookup as a miss', async () => {
    const { component, enter, names } = await setup({ lookup: () => throwError(() => new HttpErrorResponse({ status: 429 })) });
    enter(ADA);

    expect(names()).toEqual(['|']);
    expect(component.canSubmit()).toBe(false);
  });

  it('keeps a typed name when the lookup returns later', async () => {
    const response = new Subject<CommitteeMemberNameLookupResponse>();
    const { fixture, enter, type, names, labels } = await setup({ render: true, lookup: () => response });
    enter(ADA);
    type('first', 'Augusta');
    response.next({ results: [found(ADA)] });
    fixture.detectChanges();

    expect(names()).toEqual(['Augusta|Lovelace']);
    expect(labels()).toEqual(['Typed']);
  });

  it('does not refill a field the manager cleared', async () => {
    const { enter, type, names } = await setup({ render: true });
    enter(ADA);
    type('first', '');
    enter(`${ADA}\nsecond@example.com`);

    expect(names()[0]).toBe('|Lovelace');
  });

  it('fills the name written as `Name <email>` and keeps it over the lookup', async () => {
    const { committeeService, enter, names, labels } = await setup({ render: true });
    enter(`Grace Hopper <${ADA}>`);

    expect(names()).toEqual(['Grace|Hopper']);
    expect(labels()).toEqual(['Typed']);
    expect(committeeService.lookupMemberNames).not.toHaveBeenCalled();
  });

  it('replaces a looked-up name with one written beside the address later, completing a single word from the lookup', async () => {
    const { enter, names, labels } = await setup({ render: true });
    enter(ADA);
    enter(`Grace <${ADA}>`);

    expect(names()).toEqual(['Grace|Lovelace']);
    expect(labels()).toEqual(['Typed']);
  });

  it('drops a name removed from beside the address and looks the address up', async () => {
    const { enter, names, labels } = await setup({ render: true });
    enter(`Grace Hopper <${ADA}>`);
    enter(ADA);

    expect(names()).toEqual(['Ada|Lovelace']);
    expect(labels()).toEqual(['Existing record']);
  });

  it('drops the half of a name removed from beside the address', async () => {
    const { enter, names } = await setup({ lookup: () => of({ results: [] }) });
    enter(`Grace Hopper <${ADA}>`);
    enter(`Grace <${ADA}>`);

    expect(names()).toEqual(['Grace|']);
  });

  it('asks again for an address whose lookup failed, once the list changes', async () => {
    let calls = 0;
    const { committeeService, enter, names } = await setup({
      lookup: (emails) => (calls++ === 0 ? throwError(() => new HttpErrorResponse({ status: 429 })) : of({ results: emails.map((email) => found(email)) })),
    });
    enter(ADA);
    enter(`${ADA}\nsecond@example.com`);

    expect(committeeService.lookupMemberNames).toHaveBeenLastCalledWith('committee-1', [ADA, 'second@example.com']);
    expect(names()).toEqual(['Ada|Lovelace', 'Ada|Lovelace']);
  });

  it('asks again when the list changed while the failing lookup was in flight', async () => {
    const first = new Subject<CommitteeMemberNameLookupResponse>();
    let calls = 0;
    const { committeeService, enter, names } = await setup({
      lookup: (emails) => (calls++ === 0 ? first : of({ results: emails.map((email) => found(email)) })),
    });
    enter(ADA);
    enter(`${ADA}\nsecond@example.com`);
    first.error(new HttpErrorResponse({ status: 429 }));
    vi.advanceTimersByTime(ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS);

    expect(committeeService.lookupMemberNames).toHaveBeenLastCalledWith('committee-1', [ADA]);
    expect(names()).toEqual(['Ada|Lovelace', 'Ada|Lovelace']);
  });

  it('does not ask again after a failure while the list is unchanged', async () => {
    const { committeeService, enter } = await setup({ lookup: () => throwError(() => new HttpErrorResponse({ status: 429 })) });
    enter(ADA);
    vi.advanceTimersByTime(ADD_MEMBER_NAME_LOOKUP_DEBOUNCE_MS * 4);

    expect(committeeService.lookupMemberNames).toHaveBeenCalledTimes(1);
  });

  it('lets a search pick replace a name kept from an earlier lookup', async () => {
    const { component, enter, names } = await setup();
    enter(ADA);
    enter('');
    component.addEmail({ email: ADA, first_name: 'Augusta', last_name: 'King' } as DecoratedCommitteeSearchResult);

    expect(names()).toEqual(['Augusta|King']);
  });

  it('looks up the one new address of a long list in a group that requires a company', async () => {
    const members = Array.from({ length: 5 }, (_, i) => `member${i}@example.com`);
    const { committeeService, enter } = await setup({ group: { business_email_required: true }, existingMembers: members });
    enter([...members, ADA].join('\n'));

    expect(committeeService.lookupMemberNames).toHaveBeenCalledExactlyOnceWith('committee-1', [ADA]);
  });

  it('says it is looking up names until the answer arrives', async () => {
    const response = new Subject<CommitteeMemberNameLookupResponse>();
    const { fixture, enter } = await setup({ render: true, lookup: () => response });
    const status = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="add-member-name-looking-up"]');
    enter(ADA);
    expect(status()?.textContent).toContain('Looking up names');

    response.next({ results: [] });
    response.complete();
    fixture.detectChanges();
    expect(status()).toBeNull();
  });

  it('runs no lookup while impersonating', async () => {
    const { committeeService, enter, names } = await setup({ impersonating: true });
    enter(ADA);

    expect(committeeService.lookupMemberNames).not.toHaveBeenCalled();
    expect(names()).toEqual(['|']);
  });

  it('runs no lookup for someone who is not a writer of the group', async () => {
    const { committeeService, enter } = await setup({ writer: false });
    enter(ADA);

    expect(committeeService.lookupMemberNames).not.toHaveBeenCalled();
  });

  it('sends one request once typing pauses', async () => {
    const { committeeService, enter } = await setup();
    enter('ada.tes@example.com', 100);
    enter(ADA, 100);
    enter(`${ADA}\nsecond@example.com`);

    expect(committeeService.lookupMemberNames).toHaveBeenCalledExactlyOnceWith('committee-1', [ADA, 'second@example.com']);
  });

  it('asks once per address, and refills a row that comes back from what it already learned', async () => {
    const { committeeService, enter, names } = await setup();
    enter(ADA);
    enter('');
    enter(ADA);

    expect(committeeService.lookupMemberNames).toHaveBeenCalledTimes(1);
    expect(names()).toEqual(['Ada|Lovelace']);
  });

  it('leaves 6 or more addresses to the import preview, handing over no looked-up names', async () => {
    const { component, committeeService, importDialog, enter, type } = await setup({ render: true });
    const emails = Array.from({ length: 6 }, (_, i) => `person${i}@example.com`);
    enter(emails[0]);
    type('first', 'Augusta');
    enter(emails.join('\n'));
    component.onSubmit();

    expect(committeeService.lookupMemberNames).toHaveBeenCalledTimes(1);
    expect(importDialog.preparePastedList).toHaveBeenCalledWith(expect.anything(), {
      text: emails.join('\n'),
      names: { [emails[0]]: { first_name: 'Augusta', last_name: '' } },
    });
  });
});

describe('AddMemberDialogComponent no company (#7730)', () => {
  afterEach(() => TestBed.resetTestingModule());

  function companyInput(fixture: ComponentFixture<AddMemberDialogComponent>): HTMLInputElement {
    return fixture.nativeElement.querySelector('[data-testid="add-member-organization-search"] input');
  }

  async function setup(mode: AddMemberDialogMode, businessEmailRequired: boolean) {
    const committeeService = {
      createCommitteeMember: vi.fn(() => of({} as CommitteeMember)),
      reconcileAccountInvites: vi.fn(() => of({ revoked: 0, unresolved: 0, failed: 0 })),
    };
    await TestBed.configureTestingModule({
      imports: [AddMemberDialogComponent],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: CommitteeService, useValue: committeeService },
        { provide: MeetingService, useValue: {} },
        { provide: SearchService, useValue: { searchUsers: vi.fn(() => of([])) } },
        { provide: CommitteeMemberImportDialogService, useValue: {} },
        { provide: CommitteeMemberImportService, useValue: { getRun: () => undefined } },
        { provide: OrganizationService, useValue: { searchOrganizations: vi.fn(() => of([])), registerSessionOrg: vi.fn(), resolveOrganization: vi.fn() } },
        { provide: DynamicDialogRef, useValue: { close: vi.fn() } },
        {
          provide: DynamicDialogConfig,
          useValue: {
            data: {
              mode,
              committee: { uid: 'committee-1', name: 'Example Group', business_email_required: businessEmailRequired },
              existingMembers: [],
              existingInvites: [],
            },
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AddMemberDialogComponent);
    fixture.detectChanges();
    const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    return { fixture, component: fixture.componentInstance, committeeService, query };
  }

  it('adds a person with no company to a group that requires one', async () => {
    const { component, fixture, committeeService, query } = await setup('direct-add', true);
    expect(query('add-member-company-required')).not.toBeNull();
    component.form.controls.emails.setValue('first.last@example.com');
    component.memberNamesForm.at(0).patchValue({ first_name: 'First', last_name: 'Last' });
    component.onSubmit();
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();

    component.form.controls.no_company.setValue(true);
    fixture.detectChanges();
    expect(companyInput(fixture).disabled).toBe(true);
    expect(query('add-member-company-required')).toBeNull();
    component.onSubmit();
    expect(committeeService.createCommitteeMember).toHaveBeenCalledWith(
      'committee-1',
      expect.objectContaining({ email: 'first.last@example.com', organization: NO_COMPANY_ORGANIZATION }),
      expect.anything()
    );
  });

  it('keeps the company entered before Individual was checked, and restores it when unchecked', async () => {
    const { component, fixture } = await setup('direct-add', true);
    component.form.patchValue({ organization: 'Example Company' });
    component.form.patchValue({ organization_url: 'https://company.example' });

    component.form.controls.no_company.setValue(true);
    fixture.detectChanges();
    expect(companyInput(fixture).disabled).toBe(true);

    component.form.controls.no_company.setValue(false);
    fixture.detectChanges();
    expect(companyInput(fixture).disabled).toBe(false);
    expect(component.form.getRawValue()).toMatchObject({ organization: 'Example Company', organization_url: 'https://company.example' });
    expect(component.orgInvalid()).toBe(false);
  });

  it.each([
    ['direct-add', true, true],
    ['direct-add', false, false],
    ['invite', true, false],
  ] as const)('mode %s with company required %s shows the box: %s', async (mode, required, shown) => {
    const { query } = await setup(mode, required);
    expect(!!query('add-member-no-company')).toBe(shown);
  });
});
