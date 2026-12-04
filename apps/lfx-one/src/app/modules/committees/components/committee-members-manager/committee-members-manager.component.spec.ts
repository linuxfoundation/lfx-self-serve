// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CommitteeMemberAppointedBy, CommitteeMemberRole, CommitteeMemberVotingStatus } from '@lfx-one/shared/enums';
import {
  Committee,
  CommitteeInvite,
  CommitteeMember,
  CreateCommitteeMemberRequest,
  MemberPendingChanges,
  StagedCommitteeMemberRequest,
  User,
} from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Observable, of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ImportMembersDialogComponent } from '../import-members-dialog/import-members-dialog.component';
import { MemberFormComponent } from '../member-form/member-form.component';
import { CommitteeMembersManagerComponent } from './committee-members-manager.component';

const GROUP = {
  uid: 'committee-1',
  sso_group_name: 'example-group',
  name: 'Example Group',
  writer: true,
  enable_voting: false,
  business_email_required: false,
} as Committee;
const EXISTING = { uid: 'member-1', email: 'existing@example.com', first_name: 'Existing', last_name: 'Member' } as CommitteeMember;
const REQUEST: CreateCommitteeMemberRequest = {
  email: 'new@example.com',
  first_name: 'New',
  last_name: 'Member',
  job_title: 'Engineer',
  linkedin_profile: 'https://www.linkedin.com/in/example-person',
  organization: { id: null, name: 'Example Org', website: 'https://org.example' },
  role: { name: CommitteeMemberRole.LF_STAFF, start_date: '2026-01-01', end_date: '2027-01-01' },
  voting: { status: CommitteeMemberVotingStatus.OBSERVER, start_date: '2026-01-01', end_date: '2027-01-01' },
  appointed_by: CommitteeMemberAppointedBy.COMMUNITY,
};
const SELF_USER = { email: 'self@example.com', given_name: 'Self', family_name: 'User' } as User;
const SELF_REQUEST = { email: SELF_USER.email, first_name: 'Self', last_name: 'User' };

// Empty-template subclass for state-only tests (.claude/rules/unit-test-cost.md). @Component
// metadata is not inherited, so the component-scoped providers are redeclared.
@Component({ selector: 'lfx-committee-members-manager-state-only', template: '', providers: [ConfirmationService, DialogService] })
class StateOnlyCommitteeMembersManager extends CommitteeMembersManagerComponent {}

describe('CommitteeMembersManagerComponent', () => {
  let fixture: ComponentFixture<CommitteeMembersManagerComponent>;
  let component: CommitteeMembersManagerComponent;
  let dialogClose: Subject<StagedCommitteeMemberRequest[] | undefined>;
  let dialogService: { open: ReturnType<typeof vi.fn> };
  let committeeService: {
    getCommittee: ReturnType<typeof vi.fn>;
    getCommitteeMembers: ReturnType<typeof vi.fn>;
    createCommitteeMember: ReturnType<typeof vi.fn>;
    getCommitteeInvites: ReturnType<typeof vi.fn>;
  };
  let updates: MemberPendingChanges[];
  let dataIssuesFlag = false;

  async function setup(
    inputs: Record<string, unknown> = {},
    membersResponse: Observable<CommitteeMember[]> = of([EXISTING]),
    user: User | null = SELF_USER,
    componentType: Type<CommitteeMembersManagerComponent> = CommitteeMembersManagerComponent
  ): Promise<void> {
    dialogClose = new Subject();
    dialogService = { open: vi.fn(() => ({ onClose: dialogClose })) };
    committeeService = {
      getCommittee: vi.fn(() => of(GROUP)),
      getCommitteeMembers: vi.fn(() => membersResponse),
      createCommitteeMember: vi.fn(),
      getCommitteeInvites: vi.fn().mockReturnValue(of([])),
    };
    await TestBed.configureTestingModule({
      imports: [componentType],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CommitteeService, useValue: committeeService },
        { provide: UserService, useValue: { user: signal(user) } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(dataIssuesFlag) } },
      ],
    })
      .overrideComponent(componentType, {
        set: { providers: [ConfirmationService, { provide: DialogService, useValue: dialogService }] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(componentType);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('committeeId', GROUP.uid);
    fixture.componentRef.setInput('isEditMode', true);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    updates = [];
    component.memberUpdatesChange.subscribe((value) => updates.push(value));
    await fixture.whenStable();
  }

  /** Mounts the empty-template subclass: assert on state only, never on the DOM. */
  function setupStateOnly(inputs: Record<string, unknown> = {}, user: User | null = SELF_USER): Promise<void> {
    return setup(inputs, of([EXISTING]), user, StateOnlyCommitteeMembersManager);
  }

  function acceptConfirmations(): void {
    const confirmationService = fixture.componentRef.injector.get(ConfirmationService);
    vi.spyOn(confirmationService, 'confirm').mockImplementation((confirmation) => {
      confirmation.accept?.();
      return confirmationService;
    });
  }

  function query(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    dataIssuesFlag = false;
  });

  it.each([3, 10, 11, 110])('keeps all %i members searchable in a keyboard-accessible scroll region', async (count) => {
    const members = Array.from({ length: count }, (_, index) => ({
      ...EXISTING,
      uid: `member-${index}`,
      email: `member${index}@example.com`,
    }));
    await setup({}, of(members));

    const list = query('members-list')!;
    expect(list.getAttribute('role')).toBe('region');
    expect(list.getAttribute('aria-label')).toBe('Group members');
    expect(list.tabIndex).toBe(0);
    expect(list.classList.contains('overflow-y-auto')).toBe(true);
    expect(list.classList.contains('max-h-[64.5rem]')).toBe(true);
    const cards = list.querySelectorAll<HTMLElement>('[data-testid="member-card"]');
    expect(cards).toHaveLength(count);
    cards.forEach((card) => {
      expect(card.classList.contains('min-h-24')).toBe(true);
      expect(card.classList.contains('shrink-0')).toBe(true);
    });

    component.searchForm.controls['search'].setValue(members.at(-1)!.email);
    await fixture.whenStable();
    expect(query('members-list')?.querySelectorAll('[data-testid="member-card"]')).toHaveLength(1);
    expect(query('members-list')?.textContent).toContain(members.at(-1)!.email);
    expect(component.memberCount()).toBe(count);
  });

  it.each([true, false])('offers Import Members as a collect-only staging dialog when isEditMode is %s', async (isEditMode) => {
    await setup({ isEditMode });
    expect(query('import-members-csv-btn')?.textContent).toContain('Import Members');
    query('import-members-csv-btn')?.querySelector('button')?.click();
    expect(dialogService.open).toHaveBeenCalledWith(
      ImportMembersDialogComponent,
      expect.objectContaining({ data: expect.objectContaining({ collectOnly: true }) })
    );
    dialogClose.next([{ ...REQUEST, email: 'new@example.com', createOptions: { skipNotification: true } }]);
    await fixture.whenStable();
    expect(updates.at(-1)?.toAdd).toEqual([expect.objectContaining({ email: 'new@example.com', createOptions: { skipNotification: true } })]);
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  });

  it('keeps Import Members unavailable until the newly created group is known', async () => {
    await setup({ committeeId: null, isEditMode: false });
    component.openImportMembersDialog();
    expect(committeeService.getCommitteeInvites).not.toHaveBeenCalled();
    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it('uses live group settings and deduplicates against existing and staged members', async () => {
    await setup({
      organizationRequirements: { enable_voting: true, business_email_required: true },
      memberUpdates: { toAdd: [REQUEST], toUpdate: [], toDelete: [], toInvite: [] },
    });
    query('import-members-csv-btn')?.querySelector('button')?.click();
    expect(dialogService.open).toHaveBeenCalledWith(
      ImportMembersDialogComponent,
      expect.objectContaining({
        closable: false,
        closeOnEscape: false,
        dismissableMask: false,
        data: {
          committee: { ...GROUP, enable_voting: true, business_email_required: true },
          existingMembers: expect.arrayContaining([expect.objectContaining({ email: EXISTING.email }), expect.objectContaining({ email: REQUEST.email })]),
          existingInvites: [],
          collectOnly: true,
        },
      })
    );
  });

  it('stages 100 imported members for Update Group while preserving every supplied field', async () => {
    await setup();
    component.openImportMembersDialog();
    dialogClose.next(Array.from({ length: 100 }, (_, i) => ({ ...REQUEST, email: `person${i}@example.com` })));
    await fixture.whenStable();

    expect(component.memberCount()).toBe(101);
    expect(updates.at(-1)?.toAdd).toHaveLength(100);
    expect(updates.at(-1)?.toAdd[0]).toEqual({
      ...REQUEST,
      email: 'person0@example.com',
      organization: { name: 'Example Org', website: 'https://org.example' },
    });
    expect(query('members-list')?.textContent).toContain('New Member');
    expect(query('members-list')?.textContent).toContain('New');
    expect(query('members-list')?.querySelectorAll('[data-testid="member-card"]')).toHaveLength(101);
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  });

  it('keeps imported members when the step is remounted and leaves them editable', async () => {
    await setup({ memberUpdates: { toAdd: [REQUEST], toUpdate: [], toDelete: [], toInvite: [] } });
    expect(component.memberCount()).toBe(2);
    const staged = component.membersWithState().find((member) => member.email === REQUEST.email)!;
    expect(staged).toMatchObject({ linkedin_profile: REQUEST.linkedin_profile, state: 'new' });
    component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, first_name: 'Changed' } });
    expect(updates.at(-1)?.toAdd[0]).toMatchObject({
      ...REQUEST,
      first_name: 'Changed',
      organization: { name: 'Example Org', website: 'https://org.example' },
    });
  });

  it('skips duplicate collected members and removes matching locally staged invitations', async () => {
    await setup({ memberUpdates: { toAdd: [], toUpdate: [], toDelete: [], toInvite: [{ invitee_email: REQUEST.email }] } });
    component.openImportMembersDialog();
    dialogClose.next([REQUEST, { ...REQUEST, email: 'NEW@EXAMPLE.COM' }, { email: EXISTING.email }]);
    expect(updates.at(-1)?.toAdd).toHaveLength(1);
    expect(updates.at(-1)?.toInvite).toEqual([]);
    expect(component.pendingInvites()).toEqual([]);
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  });

  it('preserves other pending member changes when CSV members are staged', async () => {
    await setup({
      memberUpdates: { toAdd: [], toUpdate: [{ uid: EXISTING.uid, changes: { email: EXISTING.email, job_title: 'Updated' } }], toDelete: [], toInvite: [] },
    });
    component.openImportMembersDialog();
    dialogClose.next([REQUEST]);
    expect(updates.at(-1)?.toUpdate).toEqual([expect.objectContaining({ uid: EXISTING.uid, changes: expect.objectContaining({ job_title: 'Updated' }) })]);
    expect(updates.at(-1)?.toAdd).toHaveLength(1);
  });

  it('does not stage anything when the CSV dialog is cancelled', async () => {
    await setup();
    component.openImportMembersDialog();
    dialogClose.next(undefined);
    expect(updates).toEqual([]);
    expect(component.memberCount()).toBe(1);
  });

  it('requires complete member pagination and preserves staged changes when the snapshot fails', async () => {
    const membersResponse = new Subject<CommitteeMember[]>();
    const pending: MemberPendingChanges = { toAdd: [REQUEST], toUpdate: [], toDelete: [], toInvite: [] };
    await setup({ memberUpdates: pending }, membersResponse);
    expect(committeeService.getCommitteeMembers).toHaveBeenCalledExactlyOnceWith(GROUP.uid, expect.any(HttpParams));
    expect(committeeService.getCommitteeMembers.mock.calls[0][1].get('require_complete')).toBe('true');
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      // The strict BFF rejects the whole response when a later page exhausts retries.
      membersResponse.error(new HttpErrorResponse({ status: 503 }));
      await fixture.whenStable();
      expect(component.membersLoadFailed()).toBe(true);
      expect(component.mutationsDisabled()).toBe(true);
      expect(component.memberUpdates()).toEqual(pending);
      expect(component.membersWithState()).toEqual([expect.objectContaining({ email: REQUEST.email, state: 'new' })]);
      component.openImportMembersDialog();
      expect(dialogService.open).not.toHaveBeenCalled();
      expect(committeeService.getCommitteeInvites).not.toHaveBeenCalled();
      expect(updates).toEqual([]);
    } finally {
      errorLog.mockRestore();
    }
  });

  it('stages 500 CSV rows in one emission with indexed invitation matches and retained options', async () => {
    await setup({ memberUpdates: { toAdd: [REQUEST], toUpdate: [], toDelete: [], toInvite: [] } });
    const members = Array.from({ length: 500 }, (_, index) => ({
      ...REQUEST,
      email: ` PERSON${index}@EXAMPLE.COM `,
      createOptions: { skipNotification: index % 2 === 0 },
      importSource: 'csv' as const,
    }));
    committeeService.getCommitteeInvites.mockReturnValue(
      of(
        members.flatMap((member, index) => [
          { uid: `invite-${index}-a`, invitee_email: member.email, status: 'pending' },
          { uid: `invite-${index}-b`, invitee_email: member.email.trim().toLowerCase(), status: 'pending' },
        ])
      )
    );
    component.openImportMembersDialog();
    dialogClose.next(members);

    expect(updates).toHaveLength(1);
    expect(updates[0].toAdd).toHaveLength(501);
    expect(
      new Set(
        component
          .membersWithState()
          .filter((member) => member.state === 'new')
          .map((member) => member.tempId)
      ).size
    ).toBe(501);
    for (let index = 0; index < 500; index++) {
      expect(updates[0].toAdd[index + 1]).toMatchObject({
        email: `person${index}@example.com`,
        first_name: REQUEST.first_name,
        organization: { name: 'Example Org', website: 'https://org.example' },
        createOptions: { skipNotification: index % 2 === 0 },
        pendingInviteUids: [`invite-${index}-a`, `invite-${index}-b`],
        importSource: 'csv',
      });
    }
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  });

  it.each(['loading', 'committeeLoading', 'membersLoadFailed', 'committeeLoadFailed'] as const)('blocks import while %s', async (state) => {
    await setup();
    component[state].set(true);
    await fixture.whenStable();
    expect((query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    component.openImportMembersDialog();
    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it('blocks import while the parent is saving changes', async () => {
    await setup({ submitting: true });
    expect((query('import-members-csv-btn')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    component.openImportMembersDialog();
    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it('ignores collected results if saving starts or the target group changes', async () => {
    await setup();
    component.openImportMembersDialog();
    fixture.componentRef.setInput('submitting', true);
    dialogClose.next([REQUEST]);
    expect(updates).toEqual([]);

    fixture.componentRef.setInput('submitting', false);
    component.openImportMembersDialog();
    fixture.componentRef.setInput('committeeId', 'committee-2');
    dialogClose.next([REQUEST]);
    expect(updates).toEqual([]);
  });

  it('unsubscribes from dialog results when the wizard step is destroyed', async () => {
    await setup();
    component.openImportMembersDialog();
    expect(dialogClose.observed).toBe(true);
    fixture.destroy();
    expect(dialogClose.observed).toBe(false);
    dialogClose.next([REQUEST]);
    expect(updates).toEqual([]);
  });

  it('loads server invitations before opening the collect-only preview', async () => {
    await setup();
    const invites = [{ uid: 'invite-1', invitee_email: REQUEST.email, status: 'pending' }] as CommitteeInvite[];
    committeeService.getCommitteeInvites.mockReturnValue(of(invites));
    component.openImportMembersDialog();
    expect(committeeService.getCommitteeInvites).toHaveBeenCalledExactlyOnceWith(GROUP.uid, expect.any(HttpParams));
    expect(committeeService.getCommitteeInvites.mock.calls[0][1].get('require_complete')).toBe('true');
    expect(dialogService.open.mock.calls[0][1].data.existingInvites).toEqual(invites);
  });

  it.each(['submitting', 'committeeId', 'destroyed'])('ignores an invitation fetch that finishes after %s changes', async (state) => {
    await setup();
    const response = new Subject<CommitteeInvite[]>();
    committeeService.getCommitteeInvites.mockReturnValue(response);
    component.openImportMembersDialog();
    component.openImportMembersDialog();
    expect(committeeService.getCommitteeInvites).toHaveBeenCalledTimes(1);
    expect(component.mutationsDisabled()).toBe(true);
    if (state === 'destroyed') {
      fixture.destroy();
      expect(response.observed).toBe(false);
    } else {
      fixture.componentRef.setInput(state, state === 'submitting' ? true : 'committee-2');
    }
    response.next([]);
    response.complete();
    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it('fails closed on invitation-fetch errors and permits another attempt', async () => {
    await setup();
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const response = new Subject<CommitteeInvite[]>();
      committeeService.getCommitteeInvites.mockReturnValue(response);
      component.openImportMembersDialog();
      response.error({ status: 503, error: { message: 'private@example.com' } });
      expect(dialogService.open).not.toHaveBeenCalled();
      expect(component.mutationsDisabled()).toBe(false);
      expect(errorLog).toHaveBeenCalledExactlyOnceWith('Failed to load invitations for CSV import', { status: 503 });
      committeeService.getCommitteeInvites.mockReturnValue(of([]));
      component.openImportMembersDialog();
      expect(dialogService.open).toHaveBeenCalledTimes(1);
    } finally {
      errorLog.mockRestore();
    }
  });

  it.each([false, true])('retains notification suppression %s and invitation IDs through staging, remount and editing', async (skipNotification) => {
    await setup();
    committeeService.getCommitteeInvites.mockReturnValue(of([{ uid: 'invite-1', invitee_email: REQUEST.email, status: 'pending' }]));
    component.openImportMembersDialog();
    dialogClose.next([{ ...REQUEST, createOptions: { skipNotification }, pendingInviteUids: ['invite-1'], importSource: 'csv' }]);
    const pending = updates.at(-1)!;
    fixture.destroy();
    TestBed.resetTestingModule();
    await setup({ memberUpdates: pending });
    const staged = component.membersWithState().find((member) => member.email === REQUEST.email)!;
    component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, first_name: 'Changed' } });
    expect(updates.at(-1)?.toAdd[0]).toMatchObject({
      first_name: 'Changed',
      createOptions: { skipNotification },
      pendingInviteUids: ['invite-1'],
      importSource: 'csv',
    });
    component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, email: 'different@example.com' } });
    expect(updates.at(-1)?.toAdd[0].createOptions).toEqual({ skipNotification });
    expect(updates.at(-1)?.toAdd[0].pendingInviteUids).toEqual([]);
    expect(updates.at(-1)?.toAdd[0].importSource).toBe('csv');
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  });

  it.each(['example-group', 'EXAMPLE-GROUP'])('opens imports from slug %s and fetches invitations with the resolved UUID', async (slug) => {
    await setup({ committeeId: slug });
    component.openImportMembersDialog();
    expect(committeeService.getCommitteeInvites).toHaveBeenCalledExactlyOnceWith(GROUP.uid, expect.any(HttpParams));
    expect(committeeService.getCommitteeInvites.mock.calls[0][1].get('require_complete')).toBe('true');
    expect(dialogService.open.mock.calls[0][1].data.committee.uid).toBe(GROUP.uid);
    dialogClose.next([{ ...REQUEST, createOptions: { skipNotification: true } }]);
    expect(updates.at(-1)?.toAdd).toHaveLength(1);
  });

  it('does not use the previous group snapshot when the route has changed to another group', async () => {
    await setup();
    fixture.componentRef.setInput('committeeId', 'unrelated-group');
    component.openImportMembersDialog();
    expect(committeeService.getCommitteeInvites).not.toHaveBeenCalled();
    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it.each(['fetch', 'dialog'])('rejects a changed resolved UUID during the %s phase on an unchanged slug route', async (phase) => {
    await setup({ committeeId: 'example-group' });
    const response = new Subject<CommitteeInvite[]>();
    committeeService.getCommitteeInvites.mockReturnValue(response);
    component.openImportMembersDialog();
    if (phase === 'dialog') {
      response.next([]);
      response.complete();
      expect(dialogService.open).toHaveBeenCalledTimes(1);
    }
    component.committee.set({ ...GROUP, uid: 'committee-2' });
    if (phase === 'fetch') {
      response.next([]);
      response.complete();
      expect(dialogService.open).not.toHaveBeenCalled();
    } else {
      dialogClose.next([{ ...REQUEST, createOptions: { skipNotification: true } }]);
    }
    expect(updates).toEqual([]);
  });

  it('rematches corrected CSV emails against a parent-owned invitation snapshot across remounts', async () => {
    await setup();
    committeeService.getCommitteeInvites.mockReturnValue(
      of([
        { uid: 'old-address', invitee_email: REQUEST.email, status: 'pending' },
        { uid: 'corrected-1', invitee_email: ' CORRECTED@EXAMPLE.COM ', status: 'pending' },
        { uid: 'corrected-2', invitee_email: 'corrected@example.com', status: 'pending' },
        { uid: 'revoked', invitee_email: 'corrected@example.com', status: 'revoked' },
      ])
    );
    component.openImportMembersDialog();
    dialogClose.next([{ ...REQUEST, createOptions: { skipNotification: true }, pendingInviteUids: ['old-address'], importSource: 'csv' }]);
    const pending = updates.at(-1)!;
    expect(pending.importInvites?.map((invite) => invite.uid)).toEqual(['old-address', 'corrected-1', 'corrected-2']);
    fixture.destroy();
    TestBed.resetTestingModule();
    await setup({ memberUpdates: pending });
    const staged = component.membersWithState().find((member) => member.email === REQUEST.email)!;
    component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, email: 'corrected@example.com' } });
    expect(updates.at(-1)?.toAdd[0]).toMatchObject({
      email: 'corrected@example.com',
      createOptions: { skipNotification: true },
      pendingInviteUids: ['corrected-1', 'corrected-2'],
    });
    expect(updates.at(-1)?.importInvites).toEqual(pending.importInvites);
    component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, email: 'uninvited@example.com' } });
    expect(updates.at(-1)?.toAdd[0].pendingInviteUids).toEqual([]);
    expect(committeeService.createCommitteeMember).not.toHaveBeenCalled();
  });

  it('re-matches only CSV-imported rows against the invitation snapshot', async () => {
    await setup();
    committeeService.getCommitteeInvites.mockReturnValue(of([{ uid: 'corrected-1', invitee_email: 'corrected@example.com', status: 'pending' }]));
    component.openImportMembersDialog();
    dialogClose.next([
      { ...REQUEST, createOptions: { skipNotification: true }, pendingInviteUids: ['original'] },
      { ...REQUEST, email: 'csv@example.com', createOptions: { skipNotification: true }, importSource: 'csv' },
    ]);
    const [notImported, imported] = component.membersWithState().filter((member) => member.state === 'new');
    component.handleMemberUpdate({ id: notImported.tempId!, data: { ...notImported, email: 'corrected@example.com' } });
    component.handleMemberUpdate({ id: imported.tempId!, data: { ...imported, email: 'corrected@example.com' } });

    const [first, second] = updates.at(-1)!.toAdd;
    expect(first.importSource).toBeUndefined();
    expect(first.pendingInviteUids).toBeUndefined();
    expect(second).toMatchObject({ importSource: 'csv', pendingInviteUids: ['corrected-1'] });
  });

  describe('Add myself', () => {
    it('stages the signed-in user silently in one click and offers it again once removed', async () => {
      await setupStateOnly();
      const add = vi.spyOn(TestBed.inject(MessageService), 'add');
      component.addMyself();
      expect(committeeService.getCommitteeInvites).toHaveBeenCalledWith(GROUP.uid, new HttpParams().set('require_complete', 'true'));
      expect(component.membersWithState().at(-1)).toEqual(expect.objectContaining({ ...SELF_REQUEST, state: 'new' }));
      expect(updates.at(-1)?.toAdd).toEqual([expect.objectContaining({ ...SELF_REQUEST, createOptions: { skipNotification: true } })]);
      expect(updates.at(-1)?.toAdd[0].pendingInviteUids).toBeUndefined();
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', summary: 'Added to members' }));
      expect(component.canAddSelf()).toBe(false);

      acceptConfirmations();
      component.handleMemberDelete(component.membersWithState().at(-1)!.tempId!);
      expect(component.canAddSelf()).toBe(true);
    });

    it.each([
      ['same normalized email', ' SELF@example.com ', true],
      ['another member', REQUEST.email, false],
    ])('retains self-add behavior only for %s after remount and edit', async (_description, email, remainsSelf) => {
      await setupStateOnly();
      committeeService.getCommitteeInvites.mockReturnValue(of([{ uid: 'self-pending', invitee_email: SELF_USER.email, status: 'pending' }]));
      component.addMyself();
      const pending = updates.at(-1)!;
      fixture.destroy();
      TestBed.resetTestingModule();
      await setupStateOnly({ memberUpdates: pending });
      const staged = component.membersWithState().find((member) => member.email === SELF_USER.email)!;
      component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, email } });
      expect(updates.at(-1)?.toAdd[0]).toMatchObject({ email });
      expect(updates.at(-1)?.toAdd[0].createOptions).toEqual(remainsSelf ? { skipNotification: true } : undefined);
      expect(updates.at(-1)?.toAdd[0].pendingInviteUids).toEqual(remainsSelf ? ['self-pending'] : undefined);
      expect(updates.at(-1)?.toAdd[0].isSelfAddition).toBe(remainsSelf ? true : undefined);
    });

    it('keeps the fresh self-add invitation lookup separate from an earlier CSV snapshot', async () => {
      await setupStateOnly({
        memberUpdates: {
          toAdd: [],
          toUpdate: [],
          toDelete: [],
          toInvite: [],
          importInvites: [{ uid: 'old-self-invite', invitee_email: SELF_USER.email, status: 'pending' }],
        },
      });
      committeeService.getCommitteeInvites.mockReturnValue(of([{ uid: 'new-self-invite', invitee_email: SELF_USER.email, status: 'pending' }]));
      component.addMyself();
      expect(updates.at(-1)?.toAdd[0].pendingInviteUids).toEqual(['new-self-invite']);
    });

    it('preserves an explicit CSV notification choice even when the imported email belongs to self', async () => {
      await setupStateOnly({
        memberUpdates: { toAdd: [{ ...SELF_REQUEST, createOptions: { skipNotification: true } }], toUpdate: [], toDelete: [], toInvite: [] },
      });
      const staged = component.membersWithState().find((member) => member.email === SELF_USER.email)!;
      component.handleMemberUpdate({ id: staged.tempId!, data: { ...staged, email: REQUEST.email } });
      expect(updates.at(-1)?.toAdd[0].createOptions).toEqual({ skipNotification: true });
    });

    it('is offered again once the user is removed as an existing member', async () => {
      await setupStateOnly({}, { ...SELF_USER, email: EXISTING.email });
      expect(component.canAddSelf()).toBe(false);
      acceptConfirmations();
      component.handleMemberDelete(EXISTING.uid);
      expect(component.membersWithState()).toEqual([expect.objectContaining({ uid: EXISTING.uid, state: 'deleted' })]);
      expect(component.canAddSelf()).toBe(true);
    });

    it("revokes the user's pending invitations once they are created", async () => {
      await setupStateOnly();
      committeeService.getCommitteeInvites.mockReturnValue(
        of([
          { uid: 'self-pending', invitee_email: ' SELF@example.com ', status: 'pending' },
          { uid: 'self-revoked', invitee_email: SELF_USER.email, status: 'revoked' },
          { uid: 'other-pending', invitee_email: REQUEST.email, status: 'pending' },
        ] as CommitteeInvite[])
      );
      component.addMyself();
      expect(updates.at(-1)?.toAdd).toEqual([expect.objectContaining({ ...SELF_REQUEST, pendingInviteUids: ['self-pending'] })]);
    });

    it('stages without checking invitations while the group is not saved yet', async () => {
      await setupStateOnly({ committeeId: null, isEditMode: false });
      component.addMyself();
      expect(committeeService.getCommitteeInvites).not.toHaveBeenCalled();
      expect(updates.at(-1)?.toAdd).toEqual([expect.objectContaining({ ...SELF_REQUEST, createOptions: { skipNotification: true } })]);
    });

    it('stages nothing when the invitation check fails, and allows another attempt', async () => {
      await setupStateOnly();
      const add = vi.spyOn(TestBed.inject(MessageService), 'add');
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const failure = new Subject<CommitteeInvite[]>();
      committeeService.getCommitteeInvites.mockReturnValueOnce(failure);
      component.addMyself();
      expect(component.mutationsDisabled()).toBe(true);
      failure.error(new HttpErrorResponse({ status: 500 }));
      expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', summary: 'Unable to Add You' }));
      expect(component.membersWithState()).toEqual([expect.objectContaining({ email: EXISTING.email })]);
      expect(component.mutationsDisabled()).toBe(false);
      expect(component.canAddSelf()).toBe(true);
    });

    it('ignores an invitation check that finishes after saving starts', async () => {
      await setupStateOnly();
      const invites = new Subject<CommitteeInvite[]>();
      committeeService.getCommitteeInvites.mockReturnValue(invites);
      component.addMyself();
      component.addMyself();
      expect(committeeService.getCommitteeInvites).toHaveBeenCalledTimes(1);
      fixture.componentRef.setInput('submitting', true);
      invites.next([]);
      expect(component.membersWithState()).toHaveLength(1);
      expect(updates).toEqual([]);
    });

    it.each([
      ['voting is enabled in the live settings', { enable_voting: true, business_email_required: false }],
      ['a business email is required in the live settings', { enable_voting: false, business_email_required: true }],
    ])('opens Add with details prefilled, with the live settings, when %s', async (_description, organizationRequirements) => {
      await setupStateOnly({ organizationRequirements });
      component.addMyself();
      expect(dialogService.open).toHaveBeenCalledWith(
        MemberFormComponent,
        expect.objectContaining({
          data: expect.objectContaining({ prefill: SELF_REQUEST, committee: expect.objectContaining({ uid: GROUP.uid, ...organizationRequirements }) }),
        })
      );
      dialogClose.next(undefined);
      expect(component.membersWithState()).toEqual([expect.objectContaining({ email: EXISTING.email })]);
      expect(component.canAddSelf()).toBe(true);
    });

    it.each([
      [
        'silently, revoking their invitation, while it is still their email',
        ' Self@Example.com ',
        { createOptions: { skipNotification: true }, pendingInviteUids: ['self-pending'] },
      ],
      ['as an ordinary member once the email is changed', REQUEST.email, {}],
    ])('stages the prefilled form result %s', async (_description, email, expected) => {
      await setupStateOnly({ organizationRequirements: { enable_voting: true, business_email_required: false } });
      committeeService.getCommitteeInvites.mockReturnValue(
        of([{ uid: 'self-pending', invitee_email: SELF_USER.email, status: 'pending' }] as CommitteeInvite[])
      );
      component.addMyself();
      // The member form closes with a single request, unlike the CSV dialog this subject also serves.
      dialogClose.next({ ...REQUEST, email } as unknown as StagedCommitteeMemberRequest[]);
      const staged = updates.at(-1)!.toAdd[0];
      expect(staged.email).toBe(email);
      expect({ createOptions: staged.createOptions, pendingInviteUids: staged.pendingInviteUids }).toEqual({
        createOptions: undefined,
        pendingInviteUids: undefined,
        ...expected,
      });
    });

    it('opens Add with details with the live settings overlaid on the saved group', async () => {
      await setupStateOnly({ organizationRequirements: { enable_voting: true, business_email_required: true } });
      component.openAddMemberDialog();
      expect(dialogService.open).toHaveBeenCalledWith(
        MemberFormComponent,
        expect.objectContaining({ data: expect.objectContaining({ committee: { ...GROUP, enable_voting: true, business_email_required: true } }) })
      );
    });

    it.each([true, false])('uses live requirements (%s) when editing a staged member', async (enabled) => {
      const requirements = { enable_voting: enabled, business_email_required: enabled };
      await setupStateOnly({
        organizationRequirements: requirements,
        memberUpdates: { toAdd: [SELF_REQUEST], toUpdate: [], toDelete: [], toInvite: [] },
      });
      const persistedCommittee = { ...GROUP, enable_voting: !enabled, business_email_required: !enabled };
      component.committee.set(persistedCommittee);
      const member = component.membersWithState().find((row) => row.email === SELF_REQUEST.email)!;

      component.openEditMemberDialog(member);

      expect(dialogService.open).toHaveBeenCalledWith(
        MemberFormComponent,
        expect.objectContaining({
          data: expect.objectContaining({ isEditing: true, wizardMode: true, member, committee: { ...GROUP, ...requirements } }),
        })
      );
      expect(component.committee()).toBe(persistedCommittee);
    });

    it.each([false, true])('passes the data-issues flag (%s) to the Edit Member dialog', async (enabled) => {
      dataIssuesFlag = enabled;
      await setupStateOnly();

      component.openEditMemberDialog(component.membersWithState()[0]);

      expect(dialogService.open).toHaveBeenCalledWith(
        MemberFormComponent,
        expect.objectContaining({ data: expect.objectContaining({ dataIssuesEnabled: enabled }) })
      );
    });

    it('keeps only the data issues whose fields a staged edit left unchanged, before and after remount', async () => {
      const saved = {
        ...EXISTING,
        organization: { name: 'Example Company' },
        voting: { status: CommitteeMemberVotingStatus.OBSERVER },
        data_issues: ['organization_not_member', 'voting_status_missing'],
      } as CommitteeMember;
      const edit = {
        email: saved.email,
        first_name: saved.first_name,
        last_name: saved.last_name,
        organization: { name: 'Example Company' },
        voting: { status: CommitteeMemberVotingStatus.VOTING_REP },
      } as CreateCommitteeMemberRequest;
      await setup({}, of([saved]));

      component.openEditMemberDialog(component.membersWithState()[0]);
      dialogClose.next(edit as unknown as StagedCommitteeMemberRequest[]);
      await fixture.whenStable();
      expect(component.membersWithState()[0].data_issues).toEqual(['organization_not_member']);

      TestBed.resetTestingModule();
      await setup({ memberUpdates: { toAdd: [], toUpdate: [{ uid: saved.uid, changes: edit }], toDelete: [], toInvite: [] } }, of([saved]));
      expect(component.membersWithState()[0].data_issues).toEqual(['organization_not_member']);
    });

    it('keeps saved requirements when editing without live overrides', async () => {
      await setupStateOnly();
      const persistedCommittee = { ...GROUP, enable_voting: true, business_email_required: true };
      component.committee.set(persistedCommittee);

      component.openEditMemberDialog(component.membersWithState()[0]);

      expect(dialogService.open).toHaveBeenCalledWith(
        MemberFormComponent,
        expect.objectContaining({ data: expect.objectContaining({ committee: persistedCommittee }) })
      );
    });

    it.each([
      ['an existing member, ignoring case', { ...SELF_USER, email: 'EXISTING@example.com' }, {}],
      ['a staged invitation', SELF_USER, { memberUpdates: { toAdd: [], toUpdate: [], toDelete: [], toInvite: [{ invitee_email: ' Self@Example.com ' }] } }],
    ])('is unavailable when the user is already %s', async (_description, user, inputs) => {
      await setup(inputs, of([EXISTING]), user);
      expect(component.canAddSelf()).toBe(false);
      expect(query('add-myself-button')).toBeNull();
    });

    it('shows the button next to the add actions and disables it while saving', async () => {
      await setup();
      expect(query('add-myself-button')?.textContent).toContain('Add myself');
      expect((query('add-myself-button')?.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
      fixture.componentRef.setInput('submitting', true);
      await fixture.whenStable();
      expect((query('add-myself-button')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
      component.addMyself();
      expect(component.membersWithState()).toHaveLength(1);
    });

    it('spins while checking invitations, then hides once the user is added', async () => {
      await setup();
      const invites = new Subject<CommitteeInvite[]>();
      committeeService.getCommitteeInvites.mockReturnValue(invites);
      expect(query('add-myself-button')?.getAttribute('data-loading')).toBe('false');
      query('add-myself-button')?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(query('add-myself-button')?.getAttribute('data-loading')).toBe('true');
      expect(query('import-members-csv-btn')?.querySelector('button')?.disabled).toBe(true);
      invites.next([]);
      await fixture.whenStable();
      expect(query('add-myself-button')).toBeNull();
    });
  });
});
