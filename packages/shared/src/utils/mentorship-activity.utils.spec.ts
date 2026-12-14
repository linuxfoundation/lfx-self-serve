// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  MENTORSHIP_ACTIVITY_ACTION_FILTERS,
  MENTORSHIP_ACTIVITY_SELF_SERVICE_LABELS,
  MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_REF,
} from '../constants/mentorship-activity.constants';
import type { MentorshipHistoryAction, MentorshipHistoryEvent, MentorshipProgramActivity } from '../interfaces/mentorship-activity.interface';
import {
  findMentorshipActivityActionFilter,
  formatMentorshipActivityDate,
  getMentorshipActivityActionFilterLabel,
  formatMentorshipActivityTime,
  getMentorshipActivityDateRange,
  getMentorshipActivityPhrase,
  groupMentorshipActivityByDay,
  toMentorshipActivityRowView,
  getMentorshipActivityActor,
  getMentorshipActivityChanges,
  getMentorshipActivityLabel,
  isHiddenMentorshipActivity,
  isMentorshipActivityActionFilter,
  toMentorshipProgramActivity,
} from './mentorship-activity.utils';

const PROGRAM = 'mentorship_program';
const TERM = 'mentorship_program_term';
const MEMBER = 'mentorship_program_member';

function historyEvent(
  type: string,
  action: MentorshipHistoryAction,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  actorRef = 'user:admin'
): MentorshipHistoryEvent {
  return {
    event_id: 'event-1',
    resource: { type, uid: 'resource-1' },
    action,
    occurred_at: '2026-12-09T14:30:00Z',
    attribution: { actor_ref: actorRef },
    content: { before, after },
  };
}

const mentor = (status: string, username: string | null = 'slee'): Record<string, unknown> => ({ member_type: 'mentor', status, username });

describe('getMentorshipActivityActor', () => {
  it('names Mentorship background jobs System', () => {
    expect(getMentorshipActivityActor({ actor_ref: MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_REF })).toEqual({ kind: 'system', displayName: 'System', avatarUrl: null });
  });

  it('names another service by its client name', () => {
    expect(getMentorshipActivityActor({ actor_ref: 'service:project-sync' })).toEqual({ kind: 'service', displayName: 'project-sync', avatarUrl: null });
  });

  it('names a person by profile name, then LF username, then principal', () => {
    const profile = { availability: 'available' as const, name: 'Jamie Rivera', avatar_url: 'https://example.org/a.png', email: null, username: 'jrivera' };
    expect(getMentorshipActivityActor({ actor_ref: 'user:jrivera', actor_profile: profile })).toEqual({
      kind: 'person',
      displayName: 'Jamie Rivera',
      avatarUrl: 'https://example.org/a.png',
    });
    expect(getMentorshipActivityActor({ actor_ref: 'user:jrivera', actor_profile: { ...profile, name: null, avatar_url: null } }).displayName).toBe('jrivera');
    expect(getMentorshipActivityActor({ actor_ref: 'user:jrivera' }).displayName).toBe('jrivera');
  });
});

describe('getMentorshipActivityLabel', () => {
  it.each([
    ['created', null, { status: 'pending' }, 'Created'],
    ['updated', { status: 'pending' }, { status: 'published' }, 'Approved'],
    ['updated', { status: 'pending' }, { status: 'rejected' }, 'Rejected'],
    ['updated', { status: 'published' }, { status: 'hidden' }, 'Hidden'],
    ['updated', { status: 'hidden' }, { status: 'published' }, 'Unhidden'],
    ['updated', { status: 'published' }, { status: 'archived' }, 'Archived'],
    ['updated', { status: 'published', name: 'A' }, { status: 'published', name: 'B' }, 'Edited'],
    ['updated', { status: 'published' }, { status: 'frozen' }, 'frozen'],
  ] as const)('labels a program %s from %j to %j as %s', (action, before, after, label) => {
    expect(getMentorshipActivityLabel(historyEvent(PROGRAM, action, before, after))).toBe(label);
  });

  it.each([
    ['created', null, { status: 'open' }, 'Created'],
    ['updated', { status: 'open' }, { status: 'closed' }, 'Closed'],
    ['updated', { status: 'closed' }, { status: 'open' }, 'Reopened'],
    ['updated', { status: 'closed' }, { status: 'deleted' }, 'Deleted'],
    ['deleted', { status: 'open' }, null, 'Deleted'],
    ['updated', { status: 'open', name: 'A' }, { status: 'open', name: 'B' }, 'Edited'],
  ] as const)('labels a term %s from %j to %j as %s', (action, before, after, label) => {
    expect(getMentorshipActivityLabel(historyEvent(TERM, action, before, after))).toBe(label);
  });

  it.each([
    ['created', null, mentor('invited'), 'user:admin', 'Invited'],
    ['created', null, mentor('approved'), 'user:admin', 'Added'],
    ['created', null, mentor('requested'), 'user:slee', 'Asked to join'],
    ['updated', mentor('withdrawn'), mentor('pending'), 'user:slee', 'Asked to join'],
    ['updated', mentor('invited'), mentor('approved'), 'user:slee', 'Accepted invitation'],
    ['updated', mentor('invited', null), mentor('approved'), 'user:slee', 'Accepted invitation'],
    ['updated', mentor('requested'), mentor('approved'), 'user:admin', 'Request approved'],
    ['updated', mentor('invited'), mentor('declined'), 'user:slee', 'Declined invitation'],
    ['updated', mentor('pending'), mentor('declined'), 'user:admin', 'Request declined'],
    ['updated', mentor('requested'), mentor('withdrawn'), 'user:slee', 'Withdrew'],
    ['updated', mentor('approved'), mentor('withdrawn'), 'user:admin', 'Removed'],
    ['deleted', mentor('approved'), null, 'user:admin', 'Removed'],
    ['updated', mentor('approved'), { ...mentor('approved'), member_type: 'program_admin' }, 'user:admin', 'Changed'],
  ] as const)('labels a member %s from %j to %j by %s as %s', (action, before, after, actor, label) => {
    expect(getMentorshipActivityLabel(historyEvent(MEMBER, action, before, after, actor))).toBe(label);
  });

  it('returns null for a type the tab does not show', () => {
    expect(getMentorshipActivityLabel(historyEvent('committee', 'created', null, { status: 'open' }))).toBeNull();
  });
});

describe('isHiddenMentorshipActivity', () => {
  it('hides a mentor withdrawing their own request', () => {
    expect(isHiddenMentorshipActivity(historyEvent(MEMBER, 'updated', mentor('requested'), mentor('withdrawn'), 'user:slee'), 'Withdrew')).toBe(true);
  });

  it('shows an admin removing an active mentor, even when the admin removes themself', () => {
    const removed = historyEvent(MEMBER, 'updated', mentor('approved'), mentor('withdrawn'), 'user:slee');
    expect(isHiddenMentorshipActivity(removed, 'Removed')).toBe(false);
  });

  it('shows a declined email invitation, which has no LF username', () => {
    expect(
      isHiddenMentorshipActivity(historyEvent(MEMBER, 'updated', mentor('invited', null), mentor('declined', null), 'user:slee'), 'Declined invitation')
    ).toBe(false);
  });

  it('shows a self-service label on a Program Admin membership', () => {
    const admin = (status: string): Record<string, unknown> => ({ member_type: 'program_admin', status, username: 'slee' });
    expect(isHiddenMentorshipActivity(historyEvent(MEMBER, 'updated', admin('invited'), admin('approved'), 'user:slee'), 'Accepted invitation')).toBe(false);
  });

  it('reads the deleted member from before', () => {
    expect(isHiddenMentorshipActivity(historyEvent(MEMBER, 'deleted', mentor('requested'), null, 'user:slee'), 'Withdrew')).toBe(true);
  });
});

describe('toMentorshipProgramActivity', () => {
  it('maps a term edit to a row named by the new name', () => {
    const row = toMentorshipProgramActivity(historyEvent(TERM, 'updated', { status: 'open', name: '2027 Term 1' }, { status: 'open', name: '2027 Spring' }));
    expect(row).toEqual({
      id: 'event-1',
      occurredAt: '2026-12-09T14:30:00Z',
      subject: 'term',
      objectName: '2027 Spring',
      action: 'updated',
      label: 'Edited',
      actor: { kind: 'person', displayName: 'admin', avatarUrl: null },
      changes: [{ field: 'name', label: 'Name', kind: 'value', before: '2027 Term 1', after: '2027 Spring' }],
    });
  });

  it('lists no changes for a creation', () => {
    expect(toMentorshipProgramActivity(historyEvent(TERM, 'created', null, { status: 'open', name: '2027 Spring' }))?.changes).toEqual([]);
  });

  it('names a member by LF username, an email invitation as such, and a Program Admin by subject', () => {
    expect(toMentorshipProgramActivity(historyEvent(MEMBER, 'created', null, mentor('invited')))).toMatchObject({
      subject: 'mentor',
      objectName: 'slee',
      label: 'Invited',
    });
    expect(toMentorshipProgramActivity(historyEvent(MEMBER, 'created', null, mentor('invited', null)))).toMatchObject({ objectName: 'Email invitation' });
    expect(
      toMentorshipProgramActivity(historyEvent(MEMBER, 'created', null, { member_type: 'program_admin', status: 'approved', username: 'pshah' }))
    ).toMatchObject({
      subject: 'program-admin',
      label: 'Added',
    });
  });

  it('names nothing for the program itself', () => {
    expect(toMentorshipProgramActivity(historyEvent(PROGRAM, 'created', null, { status: 'pending' }))).toMatchObject({ subject: 'program', objectName: null });
  });

  it('skips an entry with no content, an unknown type, and a hidden entry', () => {
    expect(toMentorshipProgramActivity({ ...historyEvent(PROGRAM, 'updated', null, null), content: null })).toBeNull();
    expect(toMentorshipProgramActivity(historyEvent(PROGRAM, 'updated', null, null))).toBeNull();
    expect(toMentorshipProgramActivity(historyEvent('committee', 'created', null, { status: 'open' }))).toBeNull();
    expect(toMentorshipProgramActivity(historyEvent(MEMBER, 'updated', mentor('requested'), mentor('withdrawn'), 'user:slee'))).toBeNull();
  });
});

describe('getMentorshipActivityChanges', () => {
  it('lists a term date change for the tab to format, and leaves status to the label', () => {
    const event = historyEvent(
      TERM,
      'updated',
      { status: 'open', application_end_date: '2027-01-10T00:00:00Z' },
      { status: 'closed', application_end_date: '2027-01-24T00:00:00Z' }
    );
    expect(getMentorshipActivityChanges(event)).toEqual([
      {
        field: 'application_end_date',
        label: 'Applications close',
        kind: 'value',
        format: 'date',
        before: '2027-01-10T00:00:00Z',
        after: '2027-01-24T00:00:00Z',
      },
    ]);
  });

  it('keeps the paragraphs of a description apart', () => {
    const event = historyEvent(PROGRAM, 'updated', { description: '<p>One.</p><p>Two.</p>' }, { description: '<p>One.</p><p>Three.</p>' });
    expect(getMentorshipActivityChanges(event)).toEqual([
      { field: 'description', label: 'Description', kind: 'text', before: 'One.\nTwo.', after: 'One.\nThree.' },
    ]);
  });

  it('labels only the fields that have labels, and reads no value as a property', () => {
    expect(getMentorshipActivityChanges(historyEvent(MEMBER, 'updated', mentor('approved', 'mlee'), mentor('approved', 'mentor')))).toEqual([
      { field: 'username', label: 'LF username', kind: 'value', before: 'mlee', after: 'mentor' },
    ]);
    expect(getMentorshipActivityChanges(historyEvent(TERM, 'updated', { name: 'true' }, { name: 'constructor' }))).toEqual([
      { field: 'name', label: 'Name', kind: 'value', before: 'true', after: 'constructor' },
    ]);
  });

  it('shows a description as plain text, and a markup-only change as changed', () => {
    const edited = historyEvent(PROGRAM, 'updated', { description: '<p>Old <b>text</b></p>' }, { description: '<p>New &amp; better</p>' });
    expect(getMentorshipActivityChanges(edited)).toEqual([
      { field: 'description', label: 'Description', kind: 'text', before: 'Old text', after: 'New & better' },
    ]);

    const restyled = historyEvent(PROGRAM, 'updated', { description: '<p>Same</p>' }, { description: '<div>Same</div>' });
    expect(getMentorshipActivityChanges(restyled)).toEqual([{ field: 'description', label: 'Description', kind: 'changed-only' }]);
  });

  it('lists skills and technologies added and removed, ignoring case, blanks and order', () => {
    const event = historyEvent(
      PROGRAM,
      'updated',
      { skills: ['Go', 'Perl'], industry: 'Cloud, AI' },
      { skills: ['go', 'Rust'], industry: 'AI,  , Kubernetes' }
    );
    expect(getMentorshipActivityChanges(event)).toEqual([
      { field: 'skills', label: 'Skills', kind: 'set', added: ['Rust'], removed: ['Perl'] },
      { field: 'industry', label: 'Technologies', kind: 'set', added: ['Kubernetes'], removed: ['Cloud'] },
    ]);
  });

  it('says only that the logo, code of conduct, task templates and project changed', () => {
    const event = historyEvent(
      PROGRAM,
      'updated',
      { logo_url: 'a.png', code_of_conduct: 'x', task_templates: [{ name: 'A' }], project_uid: 'p1' },
      { logo_url: 'b.png', code_of_conduct: 'y', task_templates: [{ name: 'B' }], project_uid: 'p2' }
    );
    expect(getMentorshipActivityChanges(event).map((change) => [change.label, change.kind])).toEqual([
      ['Code of conduct', 'changed-only'],
      ['Logo', 'changed-only'],
      ['Task templates', 'changed-only'],
      ['Project', 'changed-only'],
    ]);
  });

  it('shows booleans as Yes or No, a cleared value as empty, and a member type by its name', () => {
    expect(
      getMentorshipActivityChanges(
        historyEvent(PROGRAM, 'updated', { is_paid: false, website_url: 'https://example.org' }, { is_paid: true, website_url: null })
      )
    ).toEqual([
      { field: 'website_url', label: 'Website', kind: 'value', before: 'https://example.org', after: null },
      { field: 'is_paid', label: 'Paid program', kind: 'value', before: 'No', after: 'Yes' },
    ]);
    expect(getMentorshipActivityChanges(historyEvent(MEMBER, 'updated', mentor('approved'), { ...mentor('approved'), member_type: 'program_admin' }))).toEqual([
      { field: 'member_type', label: 'Role', kind: 'value', before: 'Mentor', after: 'Program Admin' },
    ]);
  });

  it('treats a missing field, null and an empty string as the same empty value', () => {
    expect(getMentorshipActivityChanges(historyEvent(PROGRAM, 'updated', { website_url: null }, { website_url: '' }))).toEqual([]);
    expect(getMentorshipActivityChanges(historyEvent(PROGRAM, 'updated', {}, { repo_link: '' }))).toEqual([]);
    expect(getMentorshipActivityChanges(historyEvent(PROGRAM, 'updated', { description: null }, { description: '<p></p>' }))).toEqual([]);
  });

  it('lists nothing for an unchanged snapshot or an unknown type', () => {
    expect(getMentorshipActivityChanges(historyEvent(TERM, 'updated', { name: 'A' }, { name: 'A' }))).toEqual([]);
    expect(getMentorshipActivityChanges(historyEvent('committee', 'updated', { name: 'A' }, { name: 'B' }))).toEqual([]);
  });
});

describe('action filters', () => {
  it('resolves an option to its object type, label and upstream actions', () => {
    expect(findMentorshipActivityActionFilter('term-deleted')).toEqual({ group: 'Term', objectType: TERM, label: 'Deleted', actions: ['updated', 'deleted'] });
    expect(findMentorshipActivityActionFilter('program-approved')).toEqual({ group: 'Program', objectType: PROGRAM, label: 'Approved', actions: ['updated'] });
    expect(findMentorshipActivityActionFilter('member-withdrew')).toBeUndefined();
  });

  it('labels the picked option with its group, and no option as All actions', () => {
    expect(getMentorshipActivityActionFilterLabel('term-deleted')).toBe('Term · Deleted');
    expect(getMentorshipActivityActionFilterLabel('member-request-approved')).toBe('Mentor or Program Admin · Request approved');
    expect(getMentorshipActivityActionFilterLabel('')).toBe('All actions');
  });

  it('accepts only known option values', () => {
    expect(isMentorshipActivityActionFilter('member-removed')).toBe(true);
    expect(isMentorshipActivityActionFilter('approved')).toBe(false);
    expect(isMentorshipActivityActionFilter(undefined)).toBe(false);
  });

  it('never offers a hidden self-service label, and every option value is unique', () => {
    const options = MENTORSHIP_ACTIVITY_ACTION_FILTERS.flatMap((group): readonly { value: string; label: string }[] => group.options);
    expect(options.filter((option) => MENTORSHIP_ACTIVITY_SELF_SERVICE_LABELS.includes(option.label))).toEqual([]);
    expect(new Set(options.map((option) => option.value)).size).toBe(options.length);
  });
});

describe('getMentorshipActivityPhrase', () => {
  it.each([
    ['program', 'Approved', 'Approved the program'],
    ['term', 'Edited', 'Edited term'],
    ['mentor', 'Added', 'Added mentor'],
    ['mentor', 'Request approved', 'Request approved for mentor'],
    ['mentor', 'Declined invitation', 'Declined invitation for mentor'],
    ['program-admin', 'Removed', 'Removed Program Admin'],
  ] as const)('words a %s row labelled %s as "%s"', (subject, label, phrase) => {
    expect(getMentorshipActivityPhrase({ subject, label })).toBe(phrase);
  });
});

describe('getMentorshipActivityDateRange', () => {
  const now = new Date(2026, 11, 14, 15, 30);

  it('sends nothing for all time, and reaches back from now for a preset', () => {
    expect(getMentorshipActivityDateRange('all', {}, now)).toEqual({});
    expect(getMentorshipActivityDateRange('7d', {}, now)).toEqual({ from: new Date(2026, 11, 7, 15, 30).toISOString() });
    expect(getMentorshipActivityDateRange('12m', {}, now)).toEqual({ from: new Date(2025, 11, 14, 15, 30).toISOString() });
    expect(getMentorshipActivityDateRange('12m', {}, new Date(2028, 1, 29, 15, 30))).toEqual({ from: new Date(2027, 1, 28, 15, 30).toISOString() });
    expect(getMentorshipActivityDateRange('12m', {}, new Date(2027, 2, 31, 9, 0))).toEqual({ from: new Date(2026, 2, 31, 9, 0).toISOString() });
  });

  it('covers whole local days for a custom range, either end optional, and swaps an inverted one', () => {
    const expected = { from: new Date(2026, 11, 1).toISOString(), to: new Date(2026, 11, 9, 23, 59, 59, 999).toISOString() };
    expect(getMentorshipActivityDateRange('custom', { from: new Date(2026, 11, 1), to: new Date(2026, 11, 9) }, now)).toEqual(expected);
    expect(getMentorshipActivityDateRange('custom', { from: new Date(2026, 11, 9, 13), to: new Date(2026, 11, 1) }, now)).toEqual(expected);
    expect(getMentorshipActivityDateRange('custom', { from: new Date(2026, 11, 1) }, now)).toEqual({ from: new Date(2026, 11, 1).toISOString() });
    expect(getMentorshipActivityDateRange('custom', {}, now)).toEqual({});
  });
});

describe('groupMentorshipActivityByDay', () => {
  it('groups rows under Today, Yesterday and earlier dates, keeping their order', () => {
    const now = new Date(2026, 11, 14, 15, 0);
    const row = (id: string, at: Date) => ({
      ...(toMentorshipProgramActivity(historyEvent(TERM, 'created', null, { status: 'open', name: id })) as MentorshipProgramActivity),
      id,
      occurredAt: at.toISOString(),
    });
    const groups = groupMentorshipActivityByDay(
      [row('a', new Date(2026, 11, 14, 13)), row('b', new Date(2026, 11, 14, 9)), row('c', new Date(2026, 11, 13, 16)), row('d', new Date(2026, 11, 1, 10))],
      now
    );

    expect(groups.map((group) => [group.label, group.rows.map((r) => r.id)])).toEqual([
      ['Today', ['a', 'b']],
      ['Yesterday', ['c']],
      ['Dec 1, 2026', ['d']],
    ]);
  });
});

describe('formatMentorshipActivityTime', () => {
  const now = new Date(2026, 11, 14, 15, 0);

  it('is relative today and a clock time before', () => {
    expect(formatMentorshipActivityTime(new Date(2026, 11, 14, 13, 0).toISOString(), now)).toBe('2 hours ago');
    expect(formatMentorshipActivityTime(new Date(2026, 11, 14, 14, 55).toISOString(), now)).toBe('5 minutes ago');
    expect(formatMentorshipActivityTime(new Date(2026, 11, 13, 16, 32).toISOString(), now)).toBe('4:32 PM');
  });
});

describe('formatMentorshipActivityDate', () => {
  it('formats a stored UTC date without shifting it, and shows an empty value as a dash', () => {
    expect(formatMentorshipActivityDate('2027-01-24T00:00:00Z')).toBe('Jan 24, 2027');
    expect(formatMentorshipActivityDate(null)).toBe('—');
  });
});

describe('toMentorshipActivityRowView', () => {
  const now = new Date(2026, 11, 14, 15, 0);
  const base: MentorshipProgramActivity = {
    id: 'e1',
    occurredAt: new Date(2026, 11, 14, 13, 0).toISOString(),
    subject: 'term',
    objectName: '2027 Spring',
    action: 'updated',
    label: 'Edited',
    actor: { kind: 'person', displayName: 'Jamie Rivera', avatarUrl: null },
    changes: [{ field: 'application_end_date', label: 'Applications close', kind: 'value', format: 'date', before: null, after: '2027-01-24T00:00:00Z' }],
  };

  it('formats a date change, and an empty side as a dash', () => {
    const [change] = toMentorshipActivityRowView(base, now).changes;
    expect([change.beforeText, change.afterText]).toEqual(['—', 'Jan 24, 2027']);
  });

  it('gives a person initials, System a gear and another service a robot, both on gray', () => {
    expect(toMentorshipActivityRowView(base, now)).toMatchObject({ actorInitials: 'JR', actorIcon: '', phrase: 'Edited term', timeLabel: '2 hours ago' });
    expect(toMentorshipActivityRowView({ ...base, actor: { kind: 'system', displayName: 'System', avatarUrl: null } }, now)).toMatchObject({
      actorInitials: '',
      actorIcon: 'fa-light fa-gear',
      actorAvatarClass: '!bg-gray-100 !text-gray-600',
    });
    expect(toMentorshipActivityRowView({ ...base, actor: { kind: 'service', displayName: 'mentorship-sync', avatarUrl: null } }, now)).toMatchObject({
      actorIcon: 'fa-light fa-robot',
      actorAvatarClass: '!bg-gray-100 !text-gray-600',
    });
  });

  it('marks an email invitation, and counts the changes in the toggle', () => {
    const invitation = { ...base, subject: 'mentor' as const, objectName: 'Email invitation', label: 'Invited', changes: [] };
    expect(toMentorshipActivityRowView(invitation, now).isEmailInvitation).toBe(true);
    expect(toMentorshipActivityRowView(base, now).showChangesLabel).toBe('Show 1 change');
    const three = { ...base, changes: [base.changes[0], { ...base.changes[0], field: 'a' }, { ...base.changes[0], field: 'b' }] };
    expect(toMentorshipActivityRowView(three, now).showChangesLabel).toBe('Show 3 changes');
  });
});
