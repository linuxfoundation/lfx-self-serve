// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ORG_AUDIT_LOG_ACTOR_LABELS,
  ORG_AUDIT_LOG_ACTOR_TONES,
  ORG_AUDIT_LOG_CHANGED_FIELD_LABELS,
  ORG_AUDIT_LOG_CHANGED_FIELDS,
  ORG_AUDIT_LOG_FALLBACK_SUBJECT,
  ORG_AUDIT_LOG_GROUP_TYPE_DISPLAY,
} from '../constants/org-audit-log.constants';
import type {
  OrgAuditLogChangedField,
  OrgAuditLogDisplayRow,
  OrgAuditLogDisplayTime,
  OrgAuditLogEntry,
  OrgAuditLogRowActor,
  OrgAuditLogRowTarget,
  OrgAuditLogRowType,
  OrgAuditLogTimeFormatters,
  OrgAuditLogValueChange,
} from '../interfaces/org-audit-log.interface';

export function buildOrgAuditLogRow(entry: OrgAuditLogEntry): OrgAuditLogDisplayRow {
  return {
    id: entry.id,
    occurredAt: entry.occurredAt,
    change: orgAuditLogChangeWording(entry),
    target: rowTarget(entry),
    type: rowType(entry),
    valueChanges: orgAuditLogValueChanges(entry),
    actor: rowActor(entry),
  };
}

export function orgAuditLogChangeWording(entry: OrgAuditLogEntry): string {
  switch (entry.changeKind) {
    case 'member_added':
      return `Added ${text(entry.afterRoleName) ?? ORG_AUDIT_LOG_FALLBACK_SUBJECT}`;
    case 'member_removed':
      return `Removed ${text(entry.beforeRoleName) ?? ORG_AUDIT_LOG_FALLBACK_SUBJECT}`;
    case 'member_updated':
      return updateWording(entry);
    default:
      return `Changed ${ORG_AUDIT_LOG_FALLBACK_SUBJECT}`;
  }
}

export function orgAuditLogValueChanges(entry: OrgAuditLogEntry): OrgAuditLogValueChange[] {
  switch (entry.changeKind) {
    case 'member_added': {
      const after = text(entry.afterMemberName);
      return after ? [{ kind: 'add', before: null, after }] : [];
    }
    case 'member_removed': {
      const before = text(entry.beforeMemberName);
      return before ? [{ kind: 'remove', before, after: null }] : [];
    }
    case 'member_updated':
      return orderedFields(entry.changedFields)
        .map((field): OrgAuditLogValueChange => ({ kind: 'replace', ...fieldValues(entry, field) }))
        .filter((change) => change.before !== null || change.after !== null);
    default:
      return [];
  }
}

export function formatOrgAuditLogTime(iso: string, timeZone: string): OrgAuditLogDisplayTime {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { date: '', time: '' };
  const formatters = formattersFor(timeZone);
  return { date: formatters.date.format(date), time: formatters.time.format(date) };
}

const FORMATTERS = new Map<string, OrgAuditLogTimeFormatters>();

function formattersFor(timeZone: string): OrgAuditLogTimeFormatters {
  const cached = FORMATTERS.get(timeZone);
  if (cached) return cached;
  let formatters: OrgAuditLogTimeFormatters;
  try {
    formatters = buildFormatters(timeZone);
  } catch {
    formatters = buildFormatters('UTC');
  }
  FORMATTERS.set(timeZone, formatters);
  return formatters;
}

function buildFormatters(timeZone: string): OrgAuditLogTimeFormatters {
  return {
    date: new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: '2-digit', year: 'numeric' }),
    time: new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' }),
  };
}

function updateWording(entry: OrgAuditLogEntry): string {
  const fields = orderedFields(entry.changedFields);
  if (fields.includes('member_name')) {
    return `Replaced ${text(entry.afterRoleName) ?? text(entry.beforeRoleName) ?? ORG_AUDIT_LOG_FALLBACK_SUBJECT}`;
  }
  if (fields.length === 0) return `Updated ${ORG_AUDIT_LOG_FALLBACK_SUBJECT}`;
  return `Changed ${joinLabels(fields.map((field) => ORG_AUDIT_LOG_CHANGED_FIELD_LABELS[field]))}`;
}

function joinLabels(labels: string[]): string {
  if (labels.length <= 2) return labels.join(' and ');
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
}

function orderedFields(fields: readonly OrgAuditLogChangedField[]): OrgAuditLogChangedField[] {
  return ORG_AUDIT_LOG_CHANGED_FIELDS.filter((field) => fields.includes(field));
}

function fieldValues(entry: OrgAuditLogEntry, field: OrgAuditLogChangedField): Pick<OrgAuditLogValueChange, 'before' | 'after'> {
  switch (field) {
    case 'member_name':
      return { before: text(entry.beforeMemberName), after: text(entry.afterMemberName) };
    case 'role':
      return { before: text(entry.beforeRoleName), after: text(entry.afterRoleName) };
    case 'voting_status':
      return { before: text(entry.beforeVotingStatus), after: text(entry.afterVotingStatus) };
    case 'company':
      return { before: text(entry.beforeOrganizationName), after: text(entry.afterOrganizationName) };
  }
}

function rowTarget(entry: OrgAuditLogEntry): OrgAuditLogRowTarget | null {
  const label = text(entry.committeeName);
  return label ? { label, committeeUid: text(entry.committeeUid) } : null;
}

function rowType(entry: OrgAuditLogEntry): OrgAuditLogRowType | null {
  return entry.groupType ? { groupType: entry.groupType, ...ORG_AUDIT_LOG_GROUP_TYPE_DISPLAY[entry.groupType] } : null;
}

function rowActor(entry: OrgAuditLogEntry): OrgAuditLogRowActor | null {
  const name = text(entry.actorName);
  if (entry.actorType) {
    return { name, label: ORG_AUDIT_LOG_ACTOR_LABELS[entry.actorType], tone: ORG_AUDIT_LOG_ACTOR_TONES[entry.actorType] };
  }
  return name ? { name, label: null, tone: 'neutral' } : null;
}

function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
