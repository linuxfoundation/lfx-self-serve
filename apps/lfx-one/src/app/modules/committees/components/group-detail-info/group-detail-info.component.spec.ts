// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommitteeMemberRole } from '@lfx-one/shared/enums';
import type { Committee, CommitteeMember, GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { DialogService } from 'primeng/dynamicdialog';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupDetailInfoComponent } from './group-detail-info.component';

const group = {
  uid: 'group-1',
  name: 'Technical Steering',
  category: 'Working Group',
  public: true,
  join_mode: 'open',
  enable_voting: true,
  project_name: 'Acme Project',
  chat_channel: 'https://acme.slack.com/archives/tsc',
  website: null,
  created_at: '2025-03-04T00:00:00Z',
  member_visibility: 'basic_profile',
} as unknown as Committee;

const list = (uid: string, isPublic: boolean): GroupsIOMailingList =>
  ({ uid, group_name: `list-${uid}`, public: isPublic, subscriber_count: 1200, domain: 'lists.acme.example' }) as unknown as GroupsIOMailingList;

const person = (uid: string, role: CommitteeMemberRole | null, last = uid): CommitteeMember =>
  ({ uid, first_name: 'Pat', last_name: last, role: role ? { name: role } : null, organization: { name: 'Vendor Corp' } }) as CommitteeMember;

describe('GroupDetailInfoComponent', () => {
  let fixture: ComponentFixture<GroupDetailInfoComponent>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const testIds = (id: string): HTMLElement[] => Array.from(el().querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));

  const render = (inputs: Record<string, unknown> = {}): void => {
    fixture = TestBed.createComponent(GroupDetailInfoComponent);
    fixture.componentRef.setInput('group', group);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: CommitteeService, useValue: { updateCommitteeMember: vi.fn() } },
        { provide: UiToastService, useValue: { show: vi.fn() } },
      ],
    });
  });

  it('names the chat platform, hides private lists from visitors and links only safe addresses', () => {
    render({ mailingLists: [list('pub', true), list('priv', false)], isVisitor: true });

    expect(testIds('group-detail-info-channel-list-priv')).toHaveLength(0);
    const chat = testIds('group-detail-info-channel-chat')[0];
    expect(chat.tagName).toBe('A');
    expect(chat.textContent).toContain('Slack');
    expect(chat.getAttribute('href')).toBe('https://acme.slack.com/archives/tsc');

    fixture.componentRef.setInput('group', { ...group, chat_channel: '#tsc' });
    fixture.detectChanges();
    expect(testIds('group-detail-info-channel-chat')[0].tagName).toBe('DIV');
  });

  it('offers a tooltip only on a channel label that is cut off', () => {
    render({ mailingLists: [list('pub', true)] });
    const title = el().querySelector<HTMLElement>('[data-truncate-key="list-pub-title"]')!;
    const page = fixture.componentInstance as unknown as { truncated: () => ReadonlySet<string>; measureTruncation: () => void };
    expect(page.truncated().has('list-pub-title')).toBe(false);

    Object.defineProperty(title, 'scrollWidth', { value: 300 });
    Object.defineProperty(title, 'clientWidth', { value: 120 });
    page.measureTruncation();
    expect(page.truncated()).toEqual(new Set(['list-pub-title']));
  });

  it('offers managers a way to add the first channel', () => {
    render({ canEdit: true, group: { ...group, chat_channel: null } });
    expect(testIds('group-detail-info-add-channel')).toHaveLength(1);
  });

  it('lists leaders in role order and lets managers edit chairs', () => {
    render({
      canEdit: true,
      members: [
        person('s', CommitteeMemberRole.SECRETARY),
        person('m', null),
        person('c', CommitteeMemberRole.CHAIR),
        person('v', CommitteeMemberRole.VICE_CHAIR),
      ],
    });

    expect(testIds('group-detail-info-leader').map((row) => row.textContent?.match(/Chair|Vice Chair|Secretary/)?.[0])).toEqual([
      'Chair',
      'Vice Chair',
      'Secretary',
    ]);
    expect(testIds('group-detail-info-edit-chairs')).toHaveLength(1);
  });

  it('says when leadership failed to load instead of reporting no chairs', () => {
    render({ canEdit: true, membersError: true });
    expect(testIds('group-detail-info-leadership-error')).toHaveLength(1);
    expect(testIds('group-detail-info-leadership-empty')).toHaveLength(0);
    expect(testIds('group-detail-info-edit-chairs')).toHaveLength(0);

    fixture.componentRef.setInput('membersError', false);
    fixture.detectChanges();
    expect(testIds('group-detail-info-leadership-empty')).toHaveLength(1);
  });

  it('hides Leadership when the roster is hidden from the viewer', () => {
    render({ group: { ...group, member_visibility: 'hidden' }, members: [person('c', CommitteeMemberRole.CHAIR)] });
    expect(testIds('group-detail-info-leadership')).toHaveLength(0);
  });

  it('shows the group details with the parent project as a link', () => {
    render({ parentGroup: { uid: 'p', name: 'Governing Board' } as Committee });
    const project = testIds('group-detail-info-project')[0];
    expect(project.textContent?.trim()).toBe('Acme Project');
    expect(testIds('group-detail-info-voting')[0].textContent?.trim()).toBe('Enabled');
    expect(testIds('group-detail-info-parent-group')[0].textContent?.trim()).toBe('Governing Board');
    expect(testIds('group-detail-info-created')[0].textContent?.trim()).toBe('Mar 4, 2025');
  });
});
