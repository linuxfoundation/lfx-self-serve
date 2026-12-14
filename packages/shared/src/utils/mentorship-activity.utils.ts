// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MENTORSHIP_ACTIVITY_ACTION_FILTERS,
  MENTORSHIP_ACTIVITY_BOOLEAN_LABELS,
  MENTORSHIP_ACTIVITY_EMAIL_INVITATION_NAME,
  MENTORSHIP_ACTIVITY_FIELDS,
  MENTORSHIP_ACTIVITY_LABELS,
  MENTORSHIP_ACTIVITY_MEMBER_TYPE_LABELS,
  MENTORSHIP_ACTIVITY_OBJECT_TYPES,
  MENTORSHIP_ACTIVITY_SELF_SERVICE_LABELS,
  MENTORSHIP_ACTIVITY_SNAPSHOT_VALUES,
  MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_NAME,
  MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_REF,
} from '../constants/mentorship-activity.constants';
import type {
  MentorshipActivityActionFilter,
  MentorshipActivityActor,
  MentorshipActivityFieldChange,
  MentorshipActivityObjectType,
  MentorshipActivitySubject,
  MentorshipHistoryAction,
  MentorshipHistoryAttribution,
  MentorshipHistoryEvent,
  MentorshipProgramActivity,
} from '../interfaces/mentorship-activity.interface';
import { htmlToPlainText } from './html-utils';
import { splitMentorshipTechnologies } from './mentorship.utils';

const USER_REF_PREFIX = 'user:';
const SERVICE_REF_PREFIX = 'service:';

const LABELS = MENTORSHIP_ACTIVITY_LABELS;
const VALUES = MENTORSHIP_ACTIVITY_SNAPSHOT_VALUES;
const REQUEST_STATUSES: readonly string[] = [VALUES.REQUESTED, VALUES.PENDING];

/** The label of a program moving to each status; published from hidden is "Unhidden" instead. */
const PROGRAM_STATUS_LABELS: Readonly<Record<string, string>> = {
  [VALUES.PUBLISHED]: LABELS.APPROVED,
  [VALUES.REJECTED]: LABELS.REJECTED,
  [VALUES.HIDDEN]: LABELS.HIDDEN,
  [VALUES.ARCHIVED]: LABELS.ARCHIVED,
};

type Snapshot = Record<string, unknown> | null | undefined;

function snapshotString(snapshot: Snapshot, field: string): string | null {
  const value = snapshot?.[field];
  return typeof value === 'string' && value !== '' ? value : null;
}

/**
 * Who made a change (contracts/activity-tab.md, mapping rule 1): Mentorship's own background jobs are "System", another
 * service is its client name, and a person is their LFX profile name, else their LF username, else the principal.
 */
export function getMentorshipActivityActor(attribution: MentorshipHistoryAttribution): MentorshipActivityActor {
  const ref = attribution.actor_ref;
  if (ref === MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_REF) {
    return { kind: 'system', displayName: MENTORSHIP_ACTIVITY_SYSTEM_ACTOR_NAME, avatarUrl: null };
  }
  if (ref.startsWith(SERVICE_REF_PREFIX)) {
    return { kind: 'service', displayName: ref.slice(SERVICE_REF_PREFIX.length) || ref, avatarUrl: null };
  }
  const profile = attribution.actor_profile;
  const principal = ref.startsWith(USER_REF_PREFIX) ? ref.slice(USER_REF_PREFIX.length) : ref;
  return { kind: 'person', displayName: profile?.name || profile?.username || principal, avatarUrl: profile?.avatar_url ?? null };
}

function getProgramLabel(action: MentorshipHistoryAction, from: string | null, to: string | null): string {
  if (action === 'created') return LABELS.CREATED;
  if (action === 'deleted') return LABELS.DELETED;
  if (to && to !== from) {
    if (to === VALUES.PUBLISHED && from === VALUES.HIDDEN) return LABELS.UNHIDDEN;
    // A status with no label of its own shows its raw value, never a guessed label.
    return PROGRAM_STATUS_LABELS[to] ?? to;
  }
  return LABELS.EDITED;
}

function getTermLabel(action: MentorshipHistoryAction, from: string | null, to: string | null): string {
  if (action === 'created') return LABELS.CREATED;
  if (action === 'deleted' || to === VALUES.DELETED) return LABELS.DELETED;
  if (from === VALUES.OPEN && to === VALUES.CLOSED) return LABELS.CLOSED;
  if (from === VALUES.CLOSED && to === VALUES.OPEN) return LABELS.REOPENED;
  return LABELS.EDITED;
}

/** The status transition table in data-model.md "How the tab reads membership events"; the first match wins. */
function getMemberLabel(event: MentorshipHistoryEvent, from: string | null, to: string | null): string {
  if (event.action === 'deleted') return LABELS.REMOVED;
  if (event.action === 'created') {
    if (to === VALUES.INVITED) return LABELS.INVITED;
    if (to === VALUES.APPROVED) return LABELS.ADDED;
    if (to && REQUEST_STATUSES.includes(to)) return LABELS.ASKED_TO_JOIN;
    return to ?? LABELS.CREATED;
  }
  const username = snapshotString(event.content?.after, 'username');
  const byMember = username !== null && event.attribution.actor_ref === USER_REF_PREFIX + username;
  const fromRequest = from !== null && REQUEST_STATUSES.includes(from);
  if (from === VALUES.WITHDRAWN && to && REQUEST_STATUSES.includes(to)) return LABELS.ASKED_TO_JOIN;
  if (to === VALUES.APPROVED && byMember) return LABELS.ACCEPTED_INVITATION;
  if (fromRequest && to === VALUES.APPROVED) return LABELS.REQUEST_APPROVED;
  if (from === VALUES.INVITED && to === VALUES.DECLINED) return LABELS.DECLINED_INVITATION;
  if (fromRequest && to === VALUES.DECLINED) return LABELS.REQUEST_DECLINED;
  if (fromRequest && to === VALUES.WITHDRAWN) return LABELS.WITHDREW;
  if (from === VALUES.APPROVED && to === VALUES.WITHDRAWN) return LABELS.REMOVED;
  return LABELS.CHANGED;
}

/** The label of a history entry with content (contracts/activity-tab.md, mapping rule 2), or null for an unknown type. */
export function getMentorshipActivityLabel(event: MentorshipHistoryEvent): string | null {
  const from = snapshotString(event.content?.before, 'status');
  const to = snapshotString(event.content?.after, 'status');
  switch (event.resource.type as MentorshipActivityObjectType) {
    case MENTORSHIP_ACTIVITY_OBJECT_TYPES.PROGRAM:
      return getProgramLabel(event.action, from, to);
    case MENTORSHIP_ACTIVITY_OBJECT_TYPES.TERM:
      return getTermLabel(event.action, from, to);
    case MENTORSHIP_ACTIVITY_OBJECT_TYPES.MEMBER:
      return getMemberLabel(event, from, to);
    default:
      return null;
  }
}

/** The member snapshot a membership entry is about: `before` for a deletion, else `after`. */
function memberSnapshot(event: MentorshipHistoryEvent): Snapshot {
  return event.action === 'deleted' ? event.content?.before : event.content?.after;
}

/**
 * Whether the tab hides a membership entry (spec FR-011, mapping rule 4): a mentor's own request, withdrawal, or answer
 * to an invitation, made by that mentor. A member with no LF username is never hidden, so no admin action is hidden by
 * mistake.
 */
export function isHiddenMentorshipActivity(event: MentorshipHistoryEvent, label: string): boolean {
  if (event.resource.type !== MENTORSHIP_ACTIVITY_OBJECT_TYPES.MEMBER || !MENTORSHIP_ACTIVITY_SELF_SERVICE_LABELS.includes(label)) return false;
  const snapshot = memberSnapshot(event);
  const username = snapshotString(snapshot, 'username');
  return snapshotString(snapshot, 'member_type') === VALUES.MENTOR && username !== null && event.attribution.actor_ref === USER_REF_PREFIX + username;
}

function getSubjectAndName(event: MentorshipHistoryEvent): { subject: MentorshipActivitySubject; objectName: string | null } {
  switch (event.resource.type) {
    case MENTORSHIP_ACTIVITY_OBJECT_TYPES.TERM:
      return { subject: 'term', objectName: snapshotString(event.content?.after, 'name') ?? snapshotString(event.content?.before, 'name') };
    case MENTORSHIP_ACTIVITY_OBJECT_TYPES.MEMBER: {
      const snapshot = memberSnapshot(event);
      return {
        subject: snapshotString(snapshot, 'member_type') === VALUES.PROGRAM_ADMIN ? 'program-admin' : 'mentor',
        objectName: snapshotString(snapshot, 'username') ?? MENTORSHIP_ACTIVITY_EMAIL_INVITATION_NAME,
      };
    }
    default:
      return { subject: 'program', objectName: null };
  }
}

/**
 * One history entry as a row of the Activity tab, or null when the tab does not show it: an entry with no content (a
 * starting state or a projection refresh adds no history; mapping rule 0), an unknown type, or a hidden membership entry.
 * A member is named by their LF username here; the server replaces it with their display name (mapping rule 5).
 */
export function toMentorshipProgramActivity(event: MentorshipHistoryEvent): MentorshipProgramActivity | null {
  if (!event.content || (!event.content.before && !event.content.after)) return null;
  const label = getMentorshipActivityLabel(event);
  if (label === null || isHiddenMentorshipActivity(event, label)) return null;
  return {
    id: event.event_id,
    occurredAt: event.occurred_at,
    ...getSubjectAndName(event),
    action: event.action,
    label,
    actor: getMentorshipActivityActor(event.attribution),
    changes: event.action === 'updated' ? getMentorshipActivityChanges(event) : [],
  };
}

function emptyToNull(value: unknown): unknown {
  return value === undefined || value === '' ? null : value;
}

/** A stored scalar as text, or null when empty. */
function displayValue(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : String(value);
}

function booleanValue(value: unknown): string | null {
  if (typeof value !== 'boolean') return displayValue(value);
  return value ? MENTORSHIP_ACTIVITY_BOOLEAN_LABELS.YES : MENTORSHIP_ACTIVITY_BOOLEAN_LABELS.NO;
}

function memberTypeValue(value: unknown): string | null {
  const text = displayValue(value);
  return text === null ? null : (MENTORSHIP_ACTIVITY_MEMBER_TYPE_LABELS.get(text) ?? text);
}

/** The distinct, non-blank items of a stored list, or of Technologies kept as one comma-separated string. */
function setItems(value: unknown, commaSeparated: boolean): string[] {
  if (commaSeparated) return splitMentorshipTechnologies(typeof value === 'string' ? value : null);
  const raw = Array.isArray(value) ? value : [];
  const seen = new Set<string>();
  const items: string[] = [];
  for (const entry of raw) {
    const item = typeof entry === 'string' ? entry.trim() : '';
    if (item && !seen.has(item.toLowerCase())) {
      seen.add(item.toLowerCase());
      items.push(item);
    }
  }
  return items;
}

function setChange(field: string, label: string, before: unknown, after: unknown, commaSeparated: boolean): MentorshipActivityFieldChange | null {
  const beforeItems = setItems(before, commaSeparated);
  const afterItems = setItems(after, commaSeparated);
  const lowered = (items: string[]): Set<string> => new Set(items.map((item) => item.toLowerCase()));
  const beforeKeys = lowered(beforeItems);
  const afterKeys = lowered(afterItems);
  const added = afterItems.filter((item) => !beforeKeys.has(item.toLowerCase()));
  const removed = beforeItems.filter((item) => !afterKeys.has(item.toLowerCase()));
  return added.length || removed.length ? { field, label, kind: 'set', added, removed } : null;
}

/**
 * The fields an update changed, in display order (contracts/activity-tab.md, mapping rule 3), compared from the before and
 * after snapshots. `status` is not listed: the row's label says what it became.
 */
export function getMentorshipActivityChanges(event: MentorshipHistoryEvent): MentorshipActivityFieldChange[] {
  const fields = MENTORSHIP_ACTIVITY_FIELDS[event.resource.type as MentorshipActivityObjectType] ?? [];
  const before = event.content?.before ?? {};
  const after = event.content?.after ?? {};
  const changes: MentorshipActivityFieldChange[] = [];
  for (const { field, label, diff } of fields) {
    const from = before[field];
    const to = after[field];
    // A missing field, null and '' are all "empty": a change between them is not shown.
    if (JSON.stringify(emptyToNull(from)) === JSON.stringify(emptyToNull(to))) continue;
    let change: MentorshipActivityFieldChange | null;
    switch (diff) {
      case 'set':
      case 'technologies':
        change = setChange(field, label, from, to, diff === 'technologies');
        break;
      case 'changed-only':
        change = { field, label, kind: 'changed-only' };
        break;
      case 'text': {
        // History strings are never rendered as HTML; a change to the markup alone reads as changed.
        const beforeText = htmlToPlainText(typeof from === 'string' ? from : null);
        const afterText = htmlToPlainText(typeof to === 'string' ? to : null);
        change =
          beforeText === afterText
            ? beforeText
              ? { field, label, kind: 'changed-only' }
              : null
            : { field, label, kind: 'text', before: beforeText || null, after: afterText || null };
        break;
      }
      case 'date':
        change = { field, label, kind: 'value', format: 'date', before: displayValue(from), after: displayValue(to) };
        break;
      case 'boolean':
        change = { field, label, kind: 'value', before: booleanValue(from), after: booleanValue(to) };
        break;
      case 'member-type':
        change = { field, label, kind: 'value', before: memberTypeValue(from), after: memberTypeValue(to) };
        break;
      default:
        change = { field, label, kind: 'value', before: displayValue(from), after: displayValue(to) };
    }
    if (change) changes.push(change);
  }
  return changes;
}

/** The filter option for a value, with the object type and upstream actions that narrow the query-service read. */
export function findMentorshipActivityActionFilter(
  value: string
): { objectType: MentorshipActivityObjectType; label: string; actions: readonly MentorshipHistoryAction[] } | undefined {
  for (const group of MENTORSHIP_ACTIVITY_ACTION_FILTERS) {
    const option = group.options.find((candidate) => candidate.value === value);
    if (option) return { objectType: group.objectType, label: option.label, actions: option.actions };
  }
  return undefined;
}

export function isMentorshipActivityActionFilter(value: unknown): value is MentorshipActivityActionFilter {
  return typeof value === 'string' && findMentorshipActivityActionFilter(value) !== undefined;
}
