// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Fields used to order My Day. The gateway scopes these to the current project and grant. */
export interface MarketingOsDayEvent {
  id: string;
  title: string;
  send: string;
  threshold: number | null;
  readings: readonly { actual: number; target: number }[];
  pace: { gap: number; alert: boolean };
  conflicts: readonly string[];
  method: { tagLink: boolean; checkAudience: boolean };
  done: readonly string[];
}

export interface MarketingOsPlaybookField {
  id: string;
  type: 'text' | 'textarea' | 'date' | 'url' | 'number' | 'select';
  label: string;
  placeholder?: string;
  helpText?: string;
  required?: boolean;
  defaultValue?: string;
  options?: readonly { value: string; label: string }[];
}

export interface MarketingOsSpacePlaybookPhase {
  id: string;
  label: string;
  summary: string;
  widgets: readonly string[];
}

export interface MarketingOsPlaybookDeliverable {
  id: string;
  phase?: string;
  title: string;
  stage: number;
  summary: string;
  blockType: string;
}

export interface MarketingOsPlaybookMilestoneTemplate {
  phase: string;
  title: string;
  offsetDays: number;
  anchorField?: string;
  owner: string;
  deliverableId?: string;
  notes?: string;
}

export interface MarketingOsPlaybookTaskTemplate {
  phase: string;
  title: string;
  description: string;
  offsetDays: number;
  anchorField?: string;
  assigneeType: 'person' | 'agent' | 'unassigned';
  assigneeName: string;
}

export interface MarketingOsPlaybookRoutineTemplate {
  id: string;
  title: string;
  cadence?: MarketingOsSpaceRoutineCadence;
  cron: string;
  instructions?: string;
}

export interface MarketingOsPlaybook {
  slug: string;
  title: string;
  category: string;
  summary: string;
  inputs: readonly MarketingOsPlaybookField[];
  anchorDateField: string;
  phases?: readonly MarketingOsSpacePlaybookPhase[];
  deliverables: readonly MarketingOsPlaybookDeliverable[];
  milestones?: readonly MarketingOsPlaybookMilestoneTemplate[];
  tasks?: readonly MarketingOsPlaybookTaskTemplate[];
  routines: readonly MarketingOsPlaybookRoutineTemplate[];
  actions: readonly { id: string; title: string; connector: string }[];
}

export interface MarketingOsCampaignSummary {
  id: string;
  title: string;
  templateSlug: string;
  createdAt: string;
  templateTitle?: string;
  deliverableCounts?: { ready: number; total: number };
  nextMilestone?: { title: string; date: string } | null;
  milestones?: readonly { title: string; date: string }[];
}

export interface MarketingOsPlaybookOverview {
  templates: readonly MarketingOsPlaybook[];
  runs: readonly MarketingOsCampaignSummary[];
  events: readonly MarketingOsDayEvent[];
}

export interface MarketingOsCampaignRun extends MarketingOsCampaignSummary {
  template: MarketingOsPlaybook;
  inputs: Readonly<Record<string, string>>;
  deliverables: readonly (Omit<MarketingOsPlaybookDeliverable, 'blockType'> & { status: string; content: string })[];
}

export interface MarketingOsPlaybookSource {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  headings: readonly string[];
  detectedDates: readonly string[];
  registrationLinks: readonly string[];
  excerpt: string;
  fetchedAt: string;
}

export interface MarketingOsCampaignSetup {
  template: MarketingOsPlaybook;
  values: Readonly<Partial<Record<string, string>>>;
  sourceExtract: MarketingOsPlaybookSource | null;
}

export type MarketingOsCampaignIntake =
  | { valid: false; field: string; message: string }
  | { valid: true; request: { templateIdOrSlug: string; inputs: Record<string, string>; sourceExtract: MarketingOsPlaybookSource | null } };

// ── First-Class Spaces (Release 1) ───────────────────────────────────────────

export type MarketingOsSpaceTab = 'chat' | 'overview' | 'tasks' | 'calendar' | 'library' | 'people';
export type MarketingOsSpaceMemberRole = 'owner' | 'editor' | 'viewer';
export type MarketingOsSpaceTaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type MarketingOsSpaceMilestoneStatus = 'planned' | 'in_progress' | 'done' | 'at_risk';
export type MarketingOsSpaceArtifactKind = 'deliverable' | 'brief' | 'highlight' | 'asset' | 'note';
export type MarketingOsSpaceArtifactStatus = 'empty' | 'draft' | 'in_review' | 'approved';
export type MarketingOsSpaceRoutineCadence = 'mention_only' | 'daily' | 'weekly' | 'every_6h' | 'custom';

export interface MarketingOsSpaceMessageRef {
  kind: 'task' | 'decision';
  id: string;
  title: string;
  status: string;
}

export interface MarketingOsSpaceActionButton {
  label: string;
  tab: MarketingOsSpaceTab;
  targetId?: string;
}

export interface MarketingOsSpaceMember {
  personId: string;
  displayName: string;
  role: MarketingOsSpaceMemberRole;
  addedBy: string;
  addedAt: string;
}

export interface MarketingOsSpaceMessage {
  id: string;
  seq: number;
  parentMessageId: string | null;
  authorType: 'person' | 'agent' | 'system';
  authorId: string;
  authorName: string;
  body: string;
  mentions: readonly string[];
  linkedRefs: readonly MarketingOsSpaceMessageRef[];
  actions: readonly MarketingOsSpaceActionButton[];
  status: 'completed' | 'queued' | 'failed' | 'stopped';
  createdAt: string;
}

export interface MarketingOsSpaceTask {
  id: string;
  phase: string | null;
  title: string;
  description: string;
  status: MarketingOsSpaceTaskStatus;
  assigneeType: 'person' | 'agent' | 'unassigned';
  assigneeId: string | null;
  assigneeName: string;
  dueDate: string | null;
  milestoneId: string | null;
  sourceMessageId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingOsSpaceMilestone {
  id: string;
  phase: string | null;
  title: string;
  targetDate: string;
  owner: string;
  status: MarketingOsSpaceMilestoneStatus;
  deliverableKey: string | null;
  notes: string;
}

export interface MarketingOsSpaceArtifact {
  id: string;
  phase: string | null;
  artifactKey: string | null;
  kind: MarketingOsSpaceArtifactKind;
  title: string;
  summary: string;
  status: MarketingOsSpaceArtifactStatus;
  bodyMd: string;
  bodyTruncated?: boolean;
  version: number;
  approvedBy: string | null;
  approvedAt: string | null;
  sourceMessageId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingOsSpaceArtifactVersion {
  id: string;
  version: number;
  bodyMd: string;
  summary: string;
  editedBy: string;
  createdAt: string;
}

export interface MarketingOsSpaceDecision {
  id: string;
  title: string;
  summary: string;
  rationale: string;
  status: 'recorded' | 'superseded';
  decidedBy: string;
  sourceMessageId: string | null;
  decidedAt: string;
}

export interface MarketingOsSpaceRoutine {
  id: string;
  routineKey: string | null;
  title: string;
  cadence: MarketingOsSpaceRoutineCadence;
  cron: string;
  instructions: string;
  status: 'active' | 'paused';
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastSummary: string;
  ownerPersonId: string;
}

export interface MarketingOsSpaceRoutineRun {
  id: string;
  routineId: string;
  trigger: 'manual' | 'scheduled';
  status: 'running' | 'completed' | 'failed';
  summary: string;
  messageId: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface MarketingOsSpaceSlackLink {
  channelId: string;
  channelName: string;
  notifyProactive: boolean;
  notifyApprovals: boolean;
  linkedBy: string;
  linkedAt: string;
}

export interface MarketingOsSpaceSummary {
  id: string;
  name: string;
  purpose: string;
  playbookSlug: string | null;
  playbookTitle: string | null;
  activePhase: string | null;
  agentPaused: boolean;
  openTasks: number;
  blockedTasks: number;
  deliverableCounts: { ready: number; total: number };
  memberCount: number;
  slackChannel: string | null;
  nextMilestone: { title: string; date: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface MarketingOsSpace {
  id: string;
  name: string;
  purpose: string;
  playbookSlug: string | null;
  playbookTitle: string | null;
  activePhase: string | null;
  inputs: Readonly<Record<string, string>>;
  sourceExtract: MarketingOsPlaybookSource | null;
  agentName: string;
  agentInstructions: string;
  agentPaused: boolean;
  createdBy: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  playbook: MarketingOsPlaybook | null;
  members: readonly MarketingOsSpaceMember[];
  messages: readonly MarketingOsSpaceMessage[];
  tasks: readonly MarketingOsSpaceTask[];
  milestones: readonly MarketingOsSpaceMilestone[];
  artifacts: readonly MarketingOsSpaceArtifact[];
  decisions: readonly MarketingOsSpaceDecision[];
  routines: readonly MarketingOsSpaceRoutine[];
  routineRuns: readonly MarketingOsSpaceRoutineRun[];
  slack: MarketingOsSpaceSlackLink | null;
}

export interface MarketingOsSpacesListResponse {
  spaces: readonly MarketingOsSpaceSummary[];
  playbooks: readonly MarketingOsPlaybook[];
}

export interface MarketingOsSpaceMyDayTask {
  id: string;
  spaceId: string;
  spaceName: string;
  title: string;
  status: MarketingOsSpaceTaskStatus;
  assigneeName: string;
  dueDate: string | null;
}

export interface MarketingOsSpaceMyDayMilestone {
  id: string;
  spaceId: string;
  spaceName: string;
  title: string;
  targetDate: string;
  owner: string;
  status: MarketingOsSpaceMilestoneStatus;
}

export interface MarketingOsSpaceMyDayAlert {
  id: string;
  spaceId: string;
  spaceName: string;
  authorName: string;
  body: string;
  actions: readonly MarketingOsSpaceActionButton[];
  createdAt: string;
}

export interface MarketingOsSpaceMyDayResponse {
  spaces: readonly MarketingOsSpaceSummary[];
  playbooks: readonly MarketingOsPlaybook[];
  tasks: readonly MarketingOsSpaceMyDayTask[];
  milestones: readonly MarketingOsSpaceMyDayMilestone[];
  alerts: readonly MarketingOsSpaceMyDayAlert[];
}

export interface MarketingOsCreateSpaceRequest {
  mode: 'blank' | 'playbook';
  name?: string;
  purpose?: string;
  playbookSlug?: string;
  inputs?: Record<string, string>;
  sourceExtract?: MarketingOsPlaybookSource | null;
  members?: readonly { personId: string; displayName?: string; role?: MarketingOsSpaceMemberRole }[];
  slack?: { channelId: string; channelName: string; notifyProactive?: boolean; notifyApprovals?: boolean } | null;
}
