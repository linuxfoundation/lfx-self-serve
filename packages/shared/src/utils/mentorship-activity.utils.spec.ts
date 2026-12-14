// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  MENTORSHIP_ACTIVITY_ACTION_FILTERS,
  MENTORSHIP_ACTIVITY_SELF_SERVICE_LABELS,
  MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_REF,
} from '../constants/mentorship-activity.constants';
import type { MentorshipHistoryAction, MentorshipHistoryEvent } from '../interfaces/mentorship-activity.interface';
import {
  findMentorshipActivityActionFilter,
  getMentorshipActivityActor,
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
      changes: [],
    });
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

describe('action filters', () => {
  it('resolves an option to its object type, label and upstream actions', () => {
    expect(findMentorshipActivityActionFilter('term-deleted')).toEqual({ objectType: TERM, label: 'Deleted', actions: ['updated', 'deleted'] });
    expect(findMentorshipActivityActionFilter('program-approved')).toEqual({ objectType: PROGRAM, label: 'Approved', actions: ['updated'] });
    expect(findMentorshipActivityActionFilter('member-withdrew')).toBeUndefined();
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
