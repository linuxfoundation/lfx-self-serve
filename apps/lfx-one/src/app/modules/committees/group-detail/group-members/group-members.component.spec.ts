// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Clipboard } from '@angular/cdk/clipboard';
// Redesigned group Members tab: the v1 roster logic behind the list toolbar and a uikit table. Synthetic data only.

import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  Committee,
  CommitteeEngagementResponse,
  CommitteeEngagementWindow,
  CommitteeInvite,
  CommitteeJoinApplication,
  CommitteeMember,
  MemberImportRunSummary,
} from '@lfx-one/shared/interfaces';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupMembersComponent } from './group-members.component';

const VOTING_GROUP = { uid: 'committee-1', name: 'Docs Board', writer: true, enable_voting: true, member_visibility: 'basic_profile' } as Committee;
const MEMBERS = [
  {
    uid: 'member-1',
    email: 'ada@example.com',
    first_name: 'Ada',
    last_name: 'Example',
    organization: { name: 'Acme', website: 'https://acme.example' },
    role: { name: 'Chair' },
    voting: { status: 'Voting Rep' },
  },
  { uid: 'member-2', email: 'bo@example.com', first_name: 'Bo', last_name: 'Sample', organization: { name: 'Initech' }, voting: { status: 'Observer' } },
] as CommitteeMember[];
const ENGAGEMENT = {
  data_available: true,
  data_source: 'live',
  computed_at: null,
  members: [{ uid: 'member-1', attended: 1, invited: 4, rate: 0.25, classification: 'Low', role: 'Chair', voting_status: 'Voting Rep', committee_meetings: 4 }],
} as unknown as CommitteeEngagementResponse;

const INVITES = [
  {
    uid: 'invite-live',
    invitee_email: 'live@example.com',
    status: 'pending',
    created_at: '2026-12-01T00:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
    inviter: { name: 'Dana Sample' },
  },
  { uid: 'invite-old', invitee_email: 'old@example.com', status: 'pending', created_at: '2026-10-01T00:00:00Z', expires_at: '2026-10-08T00:00:00Z' },
] as CommitteeInvite[];
const APPLICATIONS = [
  {
    uid: 'app-1',
    committee_uid: 'committee-1',
    applicant_email: 'cy@example.com',
    applicant_name: 'Cy Sample',
    status: 'pending',
    message: 'I lead docs.',
    created_at: '2026-12-02T00:00:00Z',
  },
] as CommitteeJoinApplication[];

/** Same logic with no template, for tests that only read signals. */
@Component({ selector: 'lfx-group-members-state', template: '' })
class GroupMembersStateComponent extends GroupMembersComponent {}

/** Reaches the protected view state the template binds to. */
type MembersState = GroupMembersComponent & {
  views: () => { value: string; label: string; count?: number }[];
  columns: () => { key: string; sortable?: boolean }[];
  rosterRows: () => { uid: string }[];
  filterChips: () => { key: string; label: string }[];
  page: { (): number; set: (page: number) => void };
  onView: (view: string) => void;
  onSearch: (text: string) => void;
  onSort: (sort: { key: string; direction: 'asc' | 'desc' } | null) => void;
  setFilter: (key: 'role' | 'votingStatus' | 'organization', value: string | null) => void;
  removeFilter: (key: string) => void;
  clearAll: () => void;
};

describe('GroupMembersComponent', () => {
  let fixture: ComponentFixture<GroupMembersComponent>;
  const STATE_ONLY = GroupMembersStateComponent;

  beforeEach(() => {
    importSummary = undefined;
    dialogOpen = vi.fn(() => ({ onClose: new Subject() }));
    committeeService = {
      getCommitteeMembers: vi.fn(() => of(MEMBERS)),
      getCommitteeApplications: vi.fn(() => of([])),
      approveApplication: vi.fn(() => of({})),
      rejectApplication: vi.fn(() => of({})),
    };
  });
  let windows: CommitteeEngagementWindow[];
  let importSummary: MemberImportRunSummary | undefined;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let committeeService: Record<string, ReturnType<typeof vi.fn>>;

  async function setup(
    committee: Committee,
    inputs: Record<string, unknown> = {},
    type: Type<GroupMembersComponent> = GroupMembersComponent
  ): Promise<MembersState> {
    TestBed.configureTestingModule({
      imports: [type],
      providers: [
        provideNoopAnimations(),
        MessageService,
        { provide: CommitteeService, useValue: committeeService },
        { provide: CommitteeMemberImportDialogService, useValue: { openNew: vi.fn(), openRun: vi.fn() } },
        {
          provide: CommitteeMemberImportService,
          useValue: {
            viewerSubject: signal('synthetic-manager'),
            getSummary: (): MemberImportRunSummary | undefined => importSummary,
            settlements$: new Subject(),
            dismiss: vi.fn(),
          },
        },
      ],
    }).overrideComponent(type, {
      set: { providers: [ConfirmationService, { provide: DialogService, useValue: { open: dialogOpen } }] },
    });
    fixture = TestBed.createComponent(type);
    const values: Record<string, unknown> = {
      committee,
      members: MEMBERS,
      membersLoading: false,
      membersReady: true,
      engagementEnabled: true,
      engagementAccessible: true,
      engagement: ENGAGEMENT,
      ...inputs,
    };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    windows = [];
    fixture.componentInstance.engagementWindowChange.subscribe((window) => windows.push(window));
    await fixture.whenStable();
    return fixture.componentInstance as MembersState;
  }

  const q = (id: string): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`));

  it('shows the manager roster: counted views, icon actions, company links, attendance, engagement and row menus', async () => {
    const page = await setup(VOTING_GROUP);

    expect(page.views()).toEqual([
      { value: 'all', label: 'All', count: 2 },
      { value: 'voting', label: 'Voting Reps', count: 1 },
      { value: 'observers', label: 'Observers', count: 1 },
      { value: 'chairs', label: 'Chairs', count: 1 },
      { value: 'atRisk', label: 'At Risk', count: 1 },
    ]);
    expect(page.columns().map((column) => `${column.key}${column.sortable ? '*' : ''}`)).toEqual([
      'name*',
      'organization*',
      'role*',
      'votingStatus*',
      'meetings',
      'engagement',
      'permission*',
      'actions',
    ]);
    expect(q('group-members-import')).toHaveLength(1);
    expect(q('group-members-add')).toHaveLength(1);
    expect(q('group-members-company-link')[0].getAttribute('href')).toBe('https://acme.example');
    expect(q('group-members-meetings').map((cell) => cell.textContent?.trim())).toEqual(['1/4', '—']);
    expect(q('group-members-engagement')[0].textContent?.trim()).toBe('Low');
    expect(q('group-members-row-menu')).toHaveLength(2);
    expect(q('group-members-message')).toHaveLength(0);
  });

  it('gives members a per-row Send Message link and hides emails and actions from visitors', async () => {
    await setup({ ...VOTING_GROUP, writer: false, join_mode: 'application' } as Committee, {
      engagementAccessible: false,
      invites: INVITES,
      applications: APPLICATIONS,
    });
    expect(q('group-members-tabs')).toHaveLength(0);
    expect(q('group-members-applications')).toHaveLength(0);
    expect(q('group-members-message')[0].querySelector('a')?.getAttribute('href')).toBe('mailto:ada@example.com');
    expect(q('group-members-import')).toHaveLength(0);
    expect(q('group-members-row-menu')).toHaveLength(0);
    expect(q('group-members-meetings')).toHaveLength(0);

    fixture.componentRef.setInput('isVisitor', true);
    await fixture.whenStable();
    expect(q('group-members-email')).toHaveLength(0);
    expect(q('group-members-message')).toHaveLength(0);
  });

  describe('copy email (#7743)', () => {
    const spies = () => ({
      copy: vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true),
      toast: vi.spyOn(TestBed.inject(MessageService), 'add'),
    });

    it('offers Copy email in the manager row menu', async () => {
      await setup(VOTING_GROUP);
      const { copy, toast } = spies();

      (q('group-members-row-menu')[0].querySelector('button') as HTMLButtonElement).click();
      await fixture.whenStable();
      document.querySelector<HTMLElement>('[data-testid="group-members-menu-copy-email"]')!.click();

      expect(copy).toHaveBeenCalledWith('ada@example.com');
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Email copied to clipboard.' }));
    });

    it('offers Copy email beside Send Message to members', async () => {
      await setup({ ...VOTING_GROUP, writer: false } as Committee);
      const { copy } = spies();

      q('group-members-copy-email')[0].querySelector('button')!.click();

      expect(copy).toHaveBeenCalledWith('ada@example.com');
    });
  });

  it('turns filters into chips, resets the period to 30 days and starts over on page one', async () => {
    const page = await setup(VOTING_GROUP, { engagementWindow: '90d' }, STATE_ONLY);
    page.page.set(1);
    page.setFilter('organization', 'Acme');
    await fixture.whenStable();

    expect(page.filterChips()).toEqual([
      { key: 'organization', prefix: 'Company:', label: 'Acme' },
      { key: 'period', prefix: 'Period:', label: 'Last 90 days' },
    ]);
    expect(page.rosterRows().map((row) => row.uid)).toEqual(['member-1']);
    expect(page.page()).toBe(0);

    page.removeFilter('period');
    expect(windows).toEqual(['30d']);
  });

  it('sorts only by the sortable columns and switches views through the inherited chips', async () => {
    const page = await setup(VOTING_GROUP, {}, STATE_ONLY);

    page.onSort({ key: 'meetings', direction: 'asc' });
    expect(page.memberSort()).toBeNull();
    page.onSort({ key: 'organization', direction: 'desc' });
    expect(page.memberSort()).toEqual({ field: 'organization', direction: 'desc' });

    page.onView('observers');
    expect(page.rosterRows().map((row) => row.uid)).toEqual(['member-2']);
  });

  it('pages pending invitations ten at a time', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...INVITES[0], uid: `invite-${i}`, invitee_email: `p${i}@example.com` }));
    const page = (await setup(VOTING_GROUP, { invites: many }, STATE_ONLY)) as MembersState & {
      invitePageRows: () => unknown[];
      invitePage: { set: (n: number) => void };
    };
    expect(page.invitePageRows()).toHaveLength(10);
    page.invitePage.set(1);
    expect(page.invitePageRows()).toHaveLength(2);

    fixture.componentRef.setInput('committee', { ...VOTING_GROUP });
    expect(page.invitePageRows()).toHaveLength(2);

    fixture.componentRef.setInput('committee', { ...VOTING_GROUP, uid: 'committee-2' });
    expect(page.invitePageRows()).toHaveLength(10);
  });

  it('drops the view counts while the roster loads', async () => {
    const page = await setup(VOTING_GROUP, { membersLoading: true }, STATE_ONLY);
    expect(page.views().every((view) => view.count === undefined)).toBe(true);
  });

  it('offers Reset Filters when nothing matches, and it brings the full roster back', async () => {
    const page = await setup(VOTING_GROUP);
    page.onView('chairs');
    page.setFilter('organization', 'Initech');
    await fixture.whenStable();
    expect(q('group-members-no-results')).toHaveLength(1);

    page.clearAll();
    await fixture.whenStable();
    expect(page.rosterRows()).toHaveLength(2);
    expect(q('group-members-table')).toHaveLength(1);
  });

  it('lists pending invitations under their own tab, offering Resend only for an expired one', async () => {
    await setup(VOTING_GROUP, { invites: INVITES });
    const tabs = q('group-members-tabs')[0];
    expect(tabs.textContent).toContain('Pending');

    (tabs.querySelectorAll('[role="tab"]')[1] as HTMLElement).click();
    await fixture.whenStable();
    expect(q('group-members-table')).toHaveLength(0);
    expect(q('group-members-invite-status').map((tag) => tag.textContent?.trim())).toEqual(['Pending invitation', 'Invitation expired']);
    expect(q('group-members-invite-email')[0].parentElement?.textContent).toContain('Invited by Dana Sample');

    const toggleMenu = async (row: number): Promise<void> => {
      (q('group-members-invite-menu')[row].querySelector('button') as HTMLButtonElement).click();
      await fixture.whenStable();
    };
    const resend = (): Element | null => document.querySelector('[data-testid="group-members-invite-resend"]');
    await toggleMenu(0);
    expect(document.querySelector('[data-testid="group-members-invite-revoke"]')).not.toBeNull();
    expect(resend()).toBeNull();
    await toggleMenu(0);
    await toggleMenu(1);
    expect(resend()).not.toBeNull();
  });

  it('shows pending applications, confirms an approval and rejects with reviewer notes in uikit modals', async () => {
    await setup({ ...VOTING_GROUP, join_mode: 'application' } as Committee, { applications: APPLICATIONS });
    expect(q('group-members-application')[0].textContent).toContain('Cy Sample');
    expect(q('group-members-application-message')[0].textContent).toContain('I lead docs.');
    const inDialog = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);

    (q('group-members-application-approve')[0].querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(inDialog('group-members-confirm-message')?.textContent).toContain("Approve cy@example.com's request");
    (inDialog('group-members-confirm-accept')?.querySelector('button') as HTMLButtonElement).click();
    expect(committeeService['approveApplication']).toHaveBeenCalledWith('committee-1', 'app-1');

    fixture.componentInstance.processingApplicationUid.set(null);
    (q('group-members-application-reject')[0].querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    const notes = inDialog('group-members-reject-notes')?.querySelector('textarea') as HTMLTextAreaElement;
    notes.value = '  Please reapply next quarter. ';
    notes.dispatchEvent(new Event('input'));
    (inDialog('group-members-reject-submit')?.querySelector('button') as HTMLButtonElement).click();
    expect(committeeService['rejectApplication']).toHaveBeenCalledWith('committee-1', 'app-1', 'Please reapply next quarter.');
    expect(dialogOpen).not.toHaveBeenCalled();
  });

  it('asks before removing a member and closes an open confirmation when the group changes', async () => {
    const page = await setup(VOTING_GROUP);
    page.selectedMember.set(MEMBERS[0]);
    (page as unknown as { deleteMember: () => void }).deleteMember();
    await fixture.whenStable();
    expect(document.querySelector('[data-testid="group-members-confirm-message"]')?.textContent).toContain('Remove Ada Example from this group?');

    fixture.componentRef.setInput('committee', { ...VOTING_GROUP, uid: 'committee-2' });
    await fixture.whenStable();
    expect(document.querySelector('[data-testid="group-members-confirm"]')).toBeNull();
  });

  it('reports a finished CSV import with View report and Dismiss report', async () => {
    importSummary = {
      committeeUid: VOTING_GROUP.uid,
      committeeName: VOTING_GROUP.name,
      runId: 'run-1',
      attempt: 1,
      phase: 'settled',
      batchTotal: 3,
      batchSettled: 3,
      added: 2,
      failed: 1,
      unknown: 0,
      notSubmitted: 0,
      retryable: 0,
      stopReason: null,
      manualStopRequested: false,
      baselineMemberCount: 2,
      reconciliationTarget: 4,
    };
    await setup(VOTING_GROUP);
    expect(q('group-members-import-banner')[0].textContent).toContain('CSV import finished: 2 added, 1 failed.');
    expect(q('group-members-import-view')[0].textContent?.trim()).toBe('View report');
    expect(q('group-members-import-dismiss')).toHaveLength(1);
  });

  it('makes only an inherited permission badge a focusable tooltip host (#7277)', async () => {
    const members = [
      { uid: 'member-inherited', username: 'synthetic-reviewer', email: 'reviewer@example.com', first_name: 'Rae', last_name: 'Example' },
      { uid: 'member-direct', username: 'synthetic-manager', email: 'manager@example.com', first_name: 'Max', last_name: 'Example' },
    ] as CommitteeMember[];
    const committee = {
      ...VOTING_GROUP,
      inherited_auditors: [{ username: 'synthetic-reviewer', email: 'reviewer@example.com', name: 'Rae Example' }],
      writers: [{ username: 'synthetic-manager', email: 'manager@example.com', name: 'Max Example' }],
    } as Committee;
    await setup(committee, { members });

    const hosts = new Map(q('group-members-permission').map((badge) => [badge.textContent?.trim() ?? '', badge.parentElement!]));
    expect(hosts.get('Reviewer (inherited)')?.getAttribute('tabindex')).toBe('0');
    expect(hosts.get('Manager')?.hasAttribute('tabindex')).toBe(false);
  });
});
