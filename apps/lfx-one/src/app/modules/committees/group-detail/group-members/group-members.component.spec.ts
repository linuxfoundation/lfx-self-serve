// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Redesigned group Members tab: the v1 roster logic behind the list toolbar and a uikit table. Synthetic data only.

import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CommitteeEngagementResponse, CommitteeEngagementWindow, CommitteeMember, Committee, MemberImportRunSummary } from '@lfx-one/shared/interfaces';
import { CommitteeMemberImportDialogService } from '@services/committee-member-import-dialog.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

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
  let windows: CommitteeEngagementWindow[];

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
        { provide: CommitteeService, useValue: { getCommitteeMembers: vi.fn(() => of(MEMBERS)) } },
        { provide: CommitteeMemberImportDialogService, useValue: { openNew: vi.fn(), openRun: vi.fn() } },
        {
          provide: CommitteeMemberImportService,
          useValue: {
            viewerSubject: signal('synthetic-manager'),
            getSummary: (): MemberImportRunSummary | undefined => undefined,
            settlements$: new Subject(),
            dismiss: vi.fn(),
          },
        },
      ],
    }).overrideComponent(type, {
      set: { providers: [ConfirmationService, { provide: DialogService, useValue: { open: vi.fn(() => ({ onClose: new Subject() })) } }] },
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
    await setup({ ...VOTING_GROUP, writer: false }, { engagementAccessible: false });
    expect(q('group-members-message')[0].querySelector('a')?.getAttribute('href')).toBe('mailto:ada@example.com');
    expect(q('group-members-import')).toHaveLength(0);
    expect(q('group-members-row-menu')).toHaveLength(0);
    expect(q('group-members-meetings')).toHaveLength(0);

    fixture.componentRef.setInput('isVisitor', true);
    await fixture.whenStable();
    expect(q('group-members-email')).toHaveLength(0);
    expect(q('group-members-message')).toHaveLength(0);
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
});
