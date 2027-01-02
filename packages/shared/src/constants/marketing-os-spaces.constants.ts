// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MarketingOsSpaceArtifactStatus,
  MarketingOsSpaceMilestoneStatus,
  MarketingOsSpaceRoutineCadence,
  MarketingOsSpaceTab,
  MarketingOsSpaceTaskStatus,
} from '../interfaces/marketing-os-spaces.interface';

export const MARKETING_OS_SPACE_TABS: readonly { id: MarketingOsSpaceTab; label: string; icon: string }[] = [
  { id: 'chat', label: 'Chat', icon: 'fa-light fa-comments' },
  { id: 'overview', label: 'Overview', icon: 'fa-light fa-compass' },
  { id: 'tasks', label: 'Tasks', icon: 'fa-light fa-list-check' },
  { id: 'calendar', label: 'Calendar', icon: 'fa-light fa-calendar' },
  { id: 'library', label: 'Library', icon: 'fa-light fa-books' },
  { id: 'people', label: 'People & Agents', icon: 'fa-light fa-users' },
];

export const MARKETING_OS_SPACE_TASK_STATUS_OPTIONS: readonly { value: MarketingOsSpaceTaskStatus; label: string }[] = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];

export const MARKETING_OS_SPACE_MILESTONE_STATUS_OPTIONS: readonly { value: MarketingOsSpaceMilestoneStatus; label: string }[] = [
  { value: 'planned', label: 'Planned' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'at_risk', label: 'At risk' },
  { value: 'done', label: 'Done' },
];

export const MARKETING_OS_SPACE_ARTIFACT_STATUS_LABELS: Readonly<Record<MarketingOsSpaceArtifactStatus, string>> = {
  empty: 'Not started',
  draft: 'Draft',
  in_review: 'In review',
  approved: 'Approved',
};

export const MARKETING_OS_SPACE_ROUTINE_CADENCE_OPTIONS: readonly { value: MarketingOsSpaceRoutineCadence; label: string }[] = [
  { value: 'mention_only', label: 'On mention only' },
  { value: 'daily', label: 'Daily check-in' },
  { value: 'weekly', label: 'Weekly check-in' },
  { value: 'every_6h', label: 'Every 6 hours' },
];

export const MARKETING_OS_SPACE_CHAT_DOCK_QUERY = '(min-width: 1180px)';
