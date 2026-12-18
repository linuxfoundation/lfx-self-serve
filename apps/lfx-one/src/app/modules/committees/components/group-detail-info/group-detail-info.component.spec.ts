// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CommitteeMemberRole } from '@lfx-one/shared/enums';
import type { Committee, CommitteeEngagementResponse, CommitteeMember, GroupsIOMailingList } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { GroupDetailInfoComponent } from './group-detail-info.component';

const group = {
  uid: 'group-1',
  name: 'Technical Steering',
  category: 'Working Group',
  public: true,
  join_mode: 'open',
  enable_voting: true,
  project_name: 'Acme Project',
  project_uid: 'project-1',
  project_slug: 'acme',
  chat_channel: 'https://acme.slack.com/archives/tsc',
  website: null,
  created_at: '2025-03-04T00:00:00Z',
  member_visibility: 'basic_profile',
} as unknown as Committee;

const list = (uid: string, isPublic: boolean): GroupsIOMailingList =>
  ({ uid, group_name: `list-${uid}`, public: isPublic, subscriber_count: 1200, domain: 'lists.acme.example' }) as unknown as GroupsIOMailingList;

const person = (uid: string, role: CommitteeMemberRole | null, last = uid): CommitteeMember =>
  ({ uid, first_name: 'Pat', last_name: last, role: role ? { name: role } : null, organization: { name: 'Vendor Corp' } }) as CommitteeMember;

const engagement = (
  summary: Partial<CommitteeEngagementResponse['summary']> = {},
  extra: Partial<CommitteeEngagementResponse> = {}
): CommitteeEngagementResponse => ({
  members: [{ uid: 'm', attended: 5, invited: 6, rate: 0.83, classification: 'High', role: 'None', voting_status: 'Voting Rep', committee_meetings: 6 }],
  summary: { attendance_rate: 0.78, active_count: 4, eligible_count: 6, total_count: 9, at_risk_count: 2, ...summary },
  computed_at: null,
  data_available: true,
  data_source: 'live',
  ...extra,
});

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

  it('fills the Discord tile with its brand colour and leaves Slack white', () => {
    render();
    expect(el().querySelector('[data-testid="group-detail-info-channel-chat"] .gd-ch-discord')).toBeNull();

    fixture.componentRef.setInput('group', { ...group, chat_channel: 'https://discord.gg/acme' });
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="group-detail-info-channel-chat"] .gd-ch-discord')).not.toBeNull();
  });

  it('opens the charter with its last edit as a tooltip and lets managers edit it or subscribe', () => {
    const charter = { url: 'https://acme.example/charter.pdf', updated_at: '2026-05-02T00:00:00Z', updated_by: { name: 'Pat Lee' } };
    render({ group: { ...group, charter } });
    const info = fixture.componentInstance as unknown as { charterUpdated: () => string };
    expect(testIds('group-detail-info-charter')[0].querySelector('a')?.getAttribute('href')).toBe(charter.url);
    expect(info.charterUpdated()).toBe('Last updated by Pat Lee on May 2, 2026');
    expect(testIds('group-detail-info-edit-charter')).toHaveLength(0);

    let edits = 0;
    let subscribes = 0;
    fixture.componentInstance.editCharterRequested.subscribe(() => edits++);
    fixture.componentInstance.subscribeRequested.subscribe(() => subscribes++);
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('group', { ...group, charter: { ...charter, url: '' } });
    fixture.detectChanges();
    expect(testIds('group-detail-info-charter')).toHaveLength(0);
    const add = testIds('group-detail-info-edit-charter')[0];
    expect(add.textContent).toContain('Add charter');
    add.querySelector('button')?.click();
    testIds('group-detail-info-subscribe')[0].querySelector('button')?.click();
    expect([edits, subscribes]).toEqual([1, 1]);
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
    expect(project.tagName).toBe('BUTTON');
    expect(project.textContent?.trim()).toBe('Acme Project');
    expect(testIds('group-detail-info-voting')[0].textContent?.trim()).toBe('Enabled');
    expect(testIds('group-detail-info-parent-group')[0].textContent?.trim()).toBe('Governing Board');
    expect(testIds('group-detail-info-created')[0].textContent?.trim()).toBe('Mar 4, 2025');
  });

  it('shows the parent project as plain text when it has no slug to open', () => {
    render({ group: { ...group, project_slug: undefined } });
    expect(testIds('group-detail-info-project')[0].tagName).toBe('SPAN');
  });

  it('shows Engagement only when the page allows it, with At Risk amber above 0', () => {
    render({ engagement: engagement() });
    expect(testIds('group-detail-info-engagement')).toHaveLength(0);

    fixture.componentRef.setInput('showEngagement', true);
    fixture.detectChanges();
    const value = (key: string): HTMLElement => testIds(`group-detail-info-engagement-${key}`)[0].querySelector('dd')!;
    expect(value('attendance').textContent?.trim()).toBe('78%');
    expect(value('active').textContent?.trim()).toBe('4/6');
    expect(value('at-risk').textContent?.trim()).toBe('2');
    expect(value('at-risk').classList).toContain('text-ui-warning-700');

    fixture.componentRef.setInput('engagement', engagement({ at_risk_count: 0, eligible_count: 0, active_count: 0 }));
    fixture.detectChanges();
    expect(value('at-risk').classList).not.toContain('text-ui-warning-700');
    expect(value('active').textContent).toContain('Not available');
  });

  it('says when engagement is coming soon or could not be loaded', () => {
    render({ showEngagement: true, engagement: engagement({}, { data_available: false }) });
    expect(testIds('group-detail-info-engagement-empty')[0].textContent).toContain('Attendance data coming soon');

    fixture.componentRef.setInput('engagement', null);
    fixture.detectChanges();
    expect(testIds('group-detail-info-engagement-empty')[0].textContent).toContain('Attendance data unavailable');
  });

  it('emits a supported window when the switch changes', () => {
    render({ showEngagement: true, engagement: engagement() });
    const emitted: string[] = [];
    fixture.componentInstance.engagementWindowChange.subscribe((window) => emitted.push(window));
    const ytd = el().querySelector<HTMLInputElement>('[data-testid="group-detail-info-engagement-window"] input[value="ytd"]')!;
    ytd.click();
    expect(emitted).toEqual(['ytd']);
  });
});
