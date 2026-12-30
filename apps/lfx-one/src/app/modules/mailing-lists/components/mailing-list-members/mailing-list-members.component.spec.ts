// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { GROUPSIO_SYSTEM_SUBSCRIBER_EMAILS, MAILING_LIST_STALE_WRITE_MESSAGE } from '@lfx-one/shared/constants';
import { MailingListMemberDeliveryMode, MailingListMemberModStatus, MailingListMemberType } from '@lfx-one/shared/enums';
import type { GroupsIOMailingList, MailingListMember } from '@lfx-one/shared/interfaces';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MailingListMembersComponent } from './mailing-list-members.component';

describe('MailingListMembersComponent load recovery', () => {
  const getMembers = vi.fn();

  beforeEach(() => {
    getMembers.mockReset();
    TestBed.configureTestingModule({
      providers: [
        { provide: MailingListService, useValue: { getMembers } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        ConfirmationService,
        provideNoopAnimations(),
      ],
    });
  });

  const mount = async () => {
    const fixture = TestBed.createComponent(MailingListMembersComponent);
    fixture.componentRef.setInput('mailingList', { uid: 'list-1' } as GroupsIOMailingList);
    await fixture.whenStable();
    return fixture;
  };

  it('keeps failures visible instead of rendering an empty roster, and retries through the real button', async () => {
    const retry = new Subject<MailingListMember[]>();
    getMembers.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 502 }))).mockReturnValueOnce(retry);
    const fixture = await mount();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('[data-testid="mailing-list-members-error"]')?.getAttribute('role')).toBe('alert');
    expect(element.querySelector('[data-testid="mailing-list-members-table"]')).toBeNull();
    expect(element.textContent).not.toContain('No subscribers found');
    element.querySelector<HTMLButtonElement>('[data-testid="mailing-list-members-retry"] button')!.click();
    await fixture.whenStable();

    expect(getMembers).toHaveBeenCalledTimes(2);
    expect(getMembers).toHaveBeenLastCalledWith('list-1');
    expect(fixture.componentInstance.loading()).toBe(true);
    expect(element.querySelector('[data-testid="mailing-list-members-error"]')).toBeNull();
    retry.next([]);
    retry.complete();
    await fixture.whenStable();

    expect(fixture.componentInstance.error()).toBe(false);
    expect(element.querySelector('[data-testid="mailing-list-members-table"]')).not.toBeNull();
    expect(element.textContent).toContain('No subscribers found');
  });

  it('restores the persistent error when a retry fails too', async () => {
    getMembers.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
    const fixture = await mount();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('[data-testid="mailing-list-members-retry"] button')!.click();
    await fixture.whenStable();

    expect(getMembers).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-testid="mailing-list-members-error"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-members-table"]')).toBeNull();
  });

  it('preserves the ordinary empty state for a successful empty roster', async () => {
    getMembers.mockReturnValue(of([]));
    const fixture = await mount();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="mailing-list-members-error"]')).toBeNull();
    expect(element.textContent).toContain('No subscribers found');
  });

  it('filters the groups.io automation bot out of the roster, case-insensitively (#6038 review)', async () => {
    const bot: MailingListMember = {
      uid: 'bot-1',
      mailing_list_uid: 'list-1',
      email: GROUPSIO_SYSTEM_SUBSCRIBER_EMAILS[0].toUpperCase(),
      first_name: 'Automation',
      last_name: 'Bot',
      member_type: MailingListMemberType.DIRECT,
      delivery_mode: MailingListMemberDeliveryMode.NORMAL,
      mod_status: MailingListMemberModStatus.NONE,
      status: 'active',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    const person: MailingListMember = { ...bot, uid: 'member-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe' };
    getMembers.mockReturnValue(of([bot, person]));
    const fixture = await mount();

    expect(fixture.componentInstance.filteredMembers().map((m) => m.uid)).toEqual(['member-1']);
  });

  it('shows no company for a subscriber stored with the no-company marker', async () => {
    const member = { uid: 'member-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe' } as MailingListMember;
    getMembers.mockReturnValue(
      of([
        { ...member, organization: 'Individual - No Account' },
        { ...member, uid: 'member-2', organization: 'Example Company' },
      ])
    );
    const fixture = await mount();
    const company = (uid: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="member-row-${uid}"] td:nth-child(3)`)?.textContent?.trim();

    expect(company('member-1')).toBe('-');
    expect(company('member-2')).toBe('Example Company');
  });
});

describe('MailingListMembersComponent deleteMember (#5644)', () => {
  const MEMBER: MailingListMember = {
    uid: 'member-1',
    mailing_list_uid: 'list-1',
    email: 'jane@example.com',
    first_name: 'Jane',
    last_name: 'Doe',
    member_type: MailingListMemberType.DIRECT,
    delivery_mode: MailingListMemberDeliveryMode.NORMAL,
    mod_status: MailingListMemberModStatus.NONE,
    status: 'active',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };

  const MEMBER_2: MailingListMember = {
    ...MEMBER,
    uid: 'member-2',
    email: 'john@example.com',
    first_name: 'John',
    last_name: 'Smith',
  };

  const getMembers = vi.fn();
  const deleteMember = vi.fn();
  let messageService: { add: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    getMembers.mockReset().mockReturnValue(of([MEMBER]));
    deleteMember.mockReset();
    messageService = { add: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        { provide: MailingListService, useValue: { getMembers, deleteMember } },
        { provide: MessageService, useValue: messageService },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        // Real class, not a useValue fake — ConfirmDialog touches ConfirmationService's internal
        // Subjects in its constructor (same pattern as committee-settings-tab.component.spec.ts).
        ConfirmationService,
        provideNoopAnimations(),
      ],
    });
  });

  const mount = async () => {
    const fixture = TestBed.createComponent(MailingListMembersComponent);
    fixture.componentRef.setInput('mailingList', { uid: 'list-1', title: 'Test List' } as GroupsIOMailingList);
    await fixture.whenStable();
    return fixture;
  };

  const confirmAndClickDelete = (fixture: Awaited<ReturnType<typeof mount>>, uid = 'member-1') => {
    vi.spyOn(TestBed.inject(ConfirmationService), 'confirm').mockImplementation((confirmation: Confirmation) => {
      confirmation.accept?.();
      return TestBed.inject(ConfirmationService);
    });
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>(`[data-testid="member-delete-${uid}"] button`)!.click();
  };

  it('shows the trash button in a loading state while the removal request is in flight', async () => {
    const pending = new Subject<void>();
    deleteMember.mockReturnValue(pending);
    const fixture = await mount();

    confirmAndClickDelete(fixture);
    await fixture.whenStable();

    expect(fixture.componentInstance.deletingUid()).toBe('member-1');
    const trashButton = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="member-delete-member-1"]');
    expect(trashButton?.getAttribute('data-loading')).toBe('true');

    pending.next();
    pending.complete();
    await fixture.whenStable();

    expect(fixture.componentInstance.deletingUid()).toBeNull();
  });

  it('removes the row and toasts once a confirmed removal succeeds', async () => {
    deleteMember.mockReturnValue(of(undefined));
    const fixture = await mount();

    confirmAndClickDelete(fixture);
    await fixture.whenStable();

    expect(deleteMember).toHaveBeenCalledWith('list-1', 'member-1');
    expect(fixture.componentInstance.members()).toHaveLength(0);
    expect(fixture.componentInstance.deletingUid()).toBeNull();
    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
  });

  it('keeps the row, clears the loading state and toasts an error when removal fails', async () => {
    deleteMember.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    const fixture = await mount();

    confirmAndClickDelete(fixture);
    await fixture.whenStable();

    expect(fixture.componentInstance.members()).toHaveLength(1);
    expect(fixture.componentInstance.deletingUid()).toBeNull();
    expect(messageService.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error' }));
  });

  // Pins the overlapping-removal review feedback caught (PR #5645): a single deletingUid meant
  // confirming row B's removal while row A was still pending overwrote it, and whichever request
  // settled first then cleared the OTHER row's spinner and re-enabled its button mid-flight.
  it('disables every delete button while one removal is pending, so a second cannot overlap the first', async () => {
    getMembers.mockReturnValue(of([MEMBER, MEMBER_2]));
    const pendingA = new Subject<void>();
    deleteMember.mockReturnValueOnce(pendingA);
    const fixture = await mount();
    const element = fixture.nativeElement as HTMLElement;

    confirmAndClickDelete(fixture, 'member-1');
    await fixture.whenStable();

    expect(fixture.componentInstance.deletingUid()).toBe('member-1');
    const rowBButton = element.querySelector('[data-testid="member-delete-member-2"]');
    expect(rowBButton?.querySelector('button')?.disabled).toBe(true);

    // Clicking row B's disabled button must not start a second overlapping removal.
    rowBButton?.querySelector<HTMLButtonElement>('button')!.click();
    await fixture.whenStable();
    expect(deleteMember).toHaveBeenCalledTimes(1);

    // The component-level guard must also hold even if something bypasses the disabled DOM button.
    fixture.componentInstance.deleteMember(MEMBER_2);
    await fixture.whenStable();
    expect(deleteMember).toHaveBeenCalledTimes(1);

    pendingA.next();
    pendingA.complete();
    await fixture.whenStable();

    expect(fixture.componentInstance.deletingUid()).toBeNull();
    expect(rowBButton?.querySelector('button')?.disabled).toBe(false);
  });
});

describe('MailingListMembersComponent member edits (If-Match)', () => {
  const ROW = {
    uid: 'member-1',
    first_name: 'Ada',
    last_name: 'Lovelace',
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    organization: 'Row Org',
    job_title: 'Row Title',
    delivery_mode: MailingListMemberDeliveryMode.NORMAL,
    mod_status: MailingListMemberModStatus.NONE,
    member_type: MailingListMemberType.DIRECT,
  } as MailingListMember;
  // Someone else changed the delivery mode and organization after the row loaded.
  const FRESH = { ...ROW, organization: 'Fresh Org', delivery_mode: MailingListMemberDeliveryMode.DIGEST } as MailingListMember;

  const getMemberForEdit = vi.fn();
  const updateMember = vi.fn();
  const messageAdd = vi.fn();

  const mount = async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MailingListService, useValue: { getMembers: vi.fn(() => of([ROW])), getMemberForEdit, updateMember } },
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        ConfirmationService,
        provideNoopAnimations(),
      ],
    });
    const fixture = TestBed.createComponent(MailingListMembersComponent);
    fixture.componentRef.setInput('mailingList', { uid: 'list-1' } as GroupsIOMailingList);
    await fixture.whenStable();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    TestBed.resetTestingModule();
    getMemberForEdit.mockReset().mockReturnValue(of({ member: FRESH, etag: '0' }));
    updateMember.mockReset().mockReturnValue(of({}));
    messageAdd.mockReset();
  });

  it('reads the member fresh and sends its ETag, applying only the changed field to the fresh read', async () => {
    const component = await mount();

    component.onRoleChange(ROW, MailingListMemberModStatus.MODERATOR);

    expect(getMemberForEdit).toHaveBeenCalledWith('list-1', 'member-1');
    expect(updateMember).toHaveBeenCalledWith(
      'list-1',
      'member-1',
      expect.objectContaining({
        mod_status: MailingListMemberModStatus.MODERATOR,
        delivery_mode: MailingListMemberDeliveryMode.DIGEST,
        organization: 'Fresh Org',
      }),
      '0'
    );
  });

  it('shows the saved row from the fresh read plus the change, not the old row snapshot', async () => {
    const component = await mount();

    component.onRoleChange(ROW, MailingListMemberModStatus.MODERATOR);

    expect(component.members()[0]).toMatchObject({
      mod_status: MailingListMemberModStatus.MODERATOR,
      delivery_mode: MailingListMemberDeliveryMode.DIGEST,
      organization: 'Fresh Org',
    });
  });

  it('ignores a second change to a member while its first save is in flight', async () => {
    const component = await mount();
    const pending = new Subject<unknown>();
    updateMember.mockReturnValue(pending);

    component.onRoleChange(ROW, MailingListMemberModStatus.MODERATOR);
    component.onDeliveryModeChange(ROW, MailingListMemberDeliveryMode.NONE);

    expect(component.savingMemberUids().has('member-1')).toBe(true);
    expect(getMemberForEdit).toHaveBeenCalledTimes(1);

    pending.next({});
    pending.complete();
    expect(component.savingMemberUids().has('member-1')).toBe(false);

    component.onDeliveryModeChange(ROW, MailingListMemberDeliveryMode.NONE);
    expect(getMemberForEdit).toHaveBeenCalledTimes(2);
  });

  it('makes no read or write when the value is unchanged', async () => {
    const component = await mount();

    component.onRoleChange(ROW, MailingListMemberModStatus.NONE);

    expect(getMemberForEdit).not.toHaveBeenCalled();
    expect(updateMember).not.toHaveBeenCalled();
  });

  it('shows the stale-record message on a 412 and an error toast otherwise', async () => {
    const component = await mount();
    updateMember
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 412 })))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

    component.onRoleChange(ROW, MailingListMemberModStatus.MODERATOR);
    component.onDeliveryModeChange(ROW, MailingListMemberDeliveryMode.NONE);

    expect(messageAdd).toHaveBeenNthCalledWith(1, expect.objectContaining({ severity: 'warn', detail: MAILING_LIST_STALE_WRITE_MESSAGE }));
    expect(messageAdd).toHaveBeenNthCalledWith(2, expect.objectContaining({ severity: 'error', detail: 'Failed to update delivery mode' }));
  });
});

describe('MailingListMembersComponent impersonation (#7900)', () => {
  const MEMBER = {
    uid: 'member-1',
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@example.com',
    delivery_mode: MailingListMemberDeliveryMode.NORMAL,
    mod_status: MailingListMemberModStatus.NONE,
    member_type: MailingListMemberType.DIRECT,
  } as MailingListMember;

  const getMemberForEdit = vi.fn();
  const deleteMember = vi.fn();
  const open = vi.fn();

  const mount = async (impersonating: boolean) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MailingListService, useValue: { getMembers: vi.fn(() => of([MEMBER])), getMemberForEdit, deleteMember } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: DialogService, useValue: { open } },
        { provide: UserService, useValue: { impersonating: signal(impersonating) } },
        ConfirmationService,
        provideNoopAnimations(),
      ],
    });
    const fixture = TestBed.createComponent(MailingListMembersComponent);
    fixture.componentRef.setInput('mailingList', { uid: 'list-1' } as GroupsIOMailingList);
    await fixture.whenStable();
    return fixture;
  };

  const BUTTONS = ['mailing-list-add-member-button', 'member-edit-member-1', 'member-delete-member-1'];
  const CHIPS = ['member-delivery-mode-member-1-trigger', 'member-role-member-1-trigger'];

  const disabledStates = (element: HTMLElement): boolean[] => [
    ...BUTTONS.map((id) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"] button`)!.disabled),
    ...CHIPS.map((id) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!.disabled),
  ];

  beforeEach(() => {
    TestBed.resetTestingModule();
    vi.clearAllMocks();
  });

  it('disables every write control while viewing as someone else', async () => {
    const fixture = await mount(true);

    expect(disabledStates(fixture.nativeElement)).toEqual([true, true, true, true, true]);
  });

  it('opens no dialog and sends no write when a handler is reached anyway', async () => {
    const fixture = await mount(true);
    const component = fixture.componentInstance;
    const confirm = vi.spyOn(TestBed.inject(ConfirmationService), 'confirm');

    component.openAddMemberModal();
    component.openEditMemberModal(MEMBER);
    component.deleteMember(MEMBER);
    component.onRoleChange(MEMBER, MailingListMemberModStatus.MODERATOR);
    component.onDeliveryModeChange(MEMBER, MailingListMemberDeliveryMode.NONE);

    expect(open).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(getMemberForEdit).not.toHaveBeenCalled();
    expect(deleteMember).not.toHaveBeenCalled();
  });

  it('leaves the controls enabled otherwise', async () => {
    const fixture = await mount(false);

    expect(disabledStates(fixture.nativeElement)).toEqual([false, false, false, false, false]);
  });
});
