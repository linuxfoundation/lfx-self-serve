// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ReadSnapshot } from './marketing-os-figure.interface';
import type { UiBadgeTone } from './uikit.interface';

/** What the signed-in person may do in one project's Marketing OS. */
export type MarketingOsRole = 'admin' | 'marketing_admin' | 'website_manager' | 'viewer';

/** Pages of the native Marketing OS; also each page's address below the section's own. */
export type MarketingOsPage =
  | 'chat'
  | 'plans'
  | 'approvals'
  | 'spaces/brand-manager'
  | 'spaces'
  | 'spaces/playbooks'
  | 'files'
  | 'connections'
  | 'admin'
  | 'admin/credentials'
  | 'admin/boundaries'
  | 'admin/approvals'
  | 'admin/email'
  | 'admin/computers'
  | 'admin/models'
  | 'admin/model-settings'
  | 'admin/plugins'
  | 'admin/skills'
  | 'admin/people'
  | 'admin/invites'
  | 'admin/roles'
  | 'admin/model-usage'
  | 'admin/audit'
  | 'admin/access-log';

/** One page in the Marketing OS section of the sidebar. */
export interface MarketingOsNavPage {
  page: MarketingOsPage;
  label: string;
  icon: string;
}

/** Pages the sidebar keeps together under a heading that opens and closes. */
export interface MarketingOsNavGroup {
  /** Names the group in test IDs. */
  group: string;
  label: string;
  icon: string;
  pages: readonly MarketingOsNavPage[];
}

/** Grouped navigation section in the two-column Admin shell & Admin Overview. */
export interface MarketingOsAdminMenuSection {
  id: string;
  title: string;
  description: string;
  items: readonly {
    page: MarketingOsPage;
    title: string;
    description: string;
    icon: string;
    adminOnly?: boolean;
  }[];
}

/** Parts of Marketing OS turned on for a project. The service may send more names than are listed here. */
export interface MarketingOsSessionFeatures {
  plans?: boolean;
  playbooks?: boolean;
  modelSettings?: boolean;
  usage?: boolean;
  approvals?: boolean;
  brand?: boolean;
  brandChat?: boolean;
  files?: boolean;
  documents?: boolean;
  creativeWork?: boolean;
  brandDecks?: boolean;
  [feature: string]: boolean | undefined;
}

/** MOS-139. A key reference names a server configuration entry, never the key itself. */
export interface MarketingOsModelChoice {
  provider: 'ollama' | 'openrouter';
  model: string;
  keyReference: string | null;
}

export interface MarketingOsSavedModel extends MarketingOsModelChoice {
  revision: number;
  createdAt: string;
}

export interface MarketingOsModelSettings {
  saved: MarketingOsSavedModel | null;
  standard: MarketingOsModelChoice;
  revision: number;
  paused?: boolean;
  options: {
    ollama?: { models: string[]; message: string | null };
    openrouter?: {
      models: string[];
      keys: string[];
      paidCalls: 'off' | 'available' | 'reached';
      exact?: boolean;
      hasKey?: boolean;
      requiresKey?: boolean;
      suggestedModel?: string;
    };
  };
}

/** Only accepted on writes. Never carry the submitted key into a view model, response or cache. */
export type MarketingOsModelTestRequest = MarketingOsModelChoice & { apiKey?: string };
export type MarketingOsModelSaveRequest =
  | { choice: MarketingOsModelChoice; revision: number; apiKey?: string }
  | { follow: MarketingOsModelChoice['provider']; revision: number };

export interface MarketingOsModelTestResult {
  ok: boolean;
  code?: string;
  message?: string;
}

export interface MarketingOsModelSaveResult {
  saved: MarketingOsSavedModel | null;
}

// ── Admin: Model usage, Audit log, People & Bot summary ─────────────────────────

export interface MarketingOsUsageTotals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  unreported: number;
  failed: number;
  cachedTokens: number | null;
}

export interface MarketingOsUsageGaps {
  tokens: number;
  cached: number;
  outcome: number;
}

export interface MarketingOsUsageGroup extends MarketingOsUsageTotals {
  key: string;
  name?: string;
}

export interface MarketingOsUsageSpending {
  limit: number;
  used: number;
  held: number;
  left: number;
  next: 'sent' | 'tight' | 'refused';
  close: boolean;
  shared: boolean;
  holds: { least: number; long: number };
}

export interface MarketingOsModelUsageResponse {
  from: string;
  to: string;
  total: MarketingOsUsageTotals;
  gaps: MarketingOsUsageGaps;
  days: MarketingOsUsageGroup[];
  people: MarketingOsUsageGroup[];
  bots: MarketingOsUsageGroup[];
  models: MarketingOsUsageGroup[];
  activity: { event: string; count: number }[];
  paidCalls: 'off' | 'available' | 'reached';
  spending: MarketingOsUsageSpending | null;
}

export type MarketingOsUsageBreakdown = 'models' | 'bots' | 'people' | 'days';

export interface MarketingOsAuditEvent {
  id: string;
  actorUserId: string | null;
  initiatorKind: string;
  initiatorId: string | null;
  eventType: string;
  targetType: string;
  targetId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface MarketingOsAuditQuery {
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
  search?: string;
  eventType?: string;
}

export interface MarketingOsAuditResponse {
  scope: 'personal' | 'foundation';
  auditEvents: MarketingOsAuditEvent[];
  nextCursor: string | null;
}

export interface MarketingOsAuditExportResult extends MarketingOsFileHeaders {
  csv: string;
  truncatedCount: number | null;
}

export interface MarketingOsAdminPerson {
  id: string;
  role: MarketingOsRole;
}

export interface MarketingOsAdminPeopleQuery {
  search?: string;
  cursor?: string;
}

export interface MarketingOsAdminPeopleResponse {
  scope: 'foundation';
  people: MarketingOsAdminPerson[];
  nextCursor: string | null;
}

export interface MarketingOsBotAdminEntry {
  botId: string;
  conversations: number;
  previousConversations: number;
  status: 'active' | 'new' | 'quiet';
}

export interface MarketingOsBotAdminSummary {
  from: string;
  to: string;
  days: 7 | 30 | 90;
  totals: {
    bots: number;
    activeBots: number;
    conversations: number;
    previousConversations: number;
  };
  bots: MarketingOsBotAdminEntry[];
}

// ── Admin controls, Connections & Org People (v2 parity) ────────────────────────

export interface MarketingOsCredential {
  id: string;
  provider: string;
  kind: 'api_key' | 'oauth_client' | 'smtp_password' | 'webhook_secret' | 'token';
  keyId: string;
  createdBy: string;
  createdAt: string;
  revokedAt: string | null;
}

export interface MarketingOsBoundaryRule {
  id: string;
  label: string;
  category: 'websites' | 'email' | 'files' | 'network' | 'custom';
  expression: string;
  createdAt: string;
}

export interface MarketingOsBoundariesPolicy {
  mode: 'enforce' | 'dry-run';
  rules: MarketingOsBoundaryRule[];
  updatedAt: string | null;
}

export interface MarketingOsApprovalRule {
  id: string;
  title: string;
  description: string;
  scope: string;
  enabled: boolean;
  approverRole: 'org_super_admin' | 'marketing_admin' | 'website_manager';
  createdAt: string;
}

export interface MarketingOsEmailSettings {
  enabled: boolean;
  smtpHost: string;
  smtpPort: number;
  fromAddress: string;
  credentialKeyId: string | null;
  notifyApprovals: boolean;
  notifyDigest: boolean;
  updatedAt: string | null;
}

/** Limits a company administrator sets for Agent computers. Null means no limit, and 0 means none. */
export interface MarketingOsComputerLimits {
  /** The version these values came from. A save with an older one is refused. */
  revision: number;
  awake: number;
  monthlyBudget: number | null;
  personHours: number | null;
  idleMinutes: number;
  warnPercent: number;
}

export interface MarketingOsAwakeComputer {
  id: string;
  personId: string;
  botId: string | null;
  isolated: boolean;
  startedAt: string;
  stopping: boolean;
}

/** `GET /api/admin/computer-limits`. Money is in US dollars. */
export interface MarketingOsComputerLimitsOverview {
  limits: MarketingOsComputerLimits & { savedAt: string | null };
  /** Set by the platform owner. */
  maximum: { awake: number; monthlyBudget: number | null };
  hourlyRate: number | null;
  awake: MarketingOsAwakeComputer[];
  waiting: number;
  /** Cost is null when no time had a price. Time without one is counted apart. */
  month: { seconds: number; cost: number | null; unpricedSeconds: number; budget: number | null; resetsAt: string };
}

/** What the person typed, before it is checked. */
export type MarketingOsComputerLimitsForm = Record<Exclude<keyof MarketingOsComputerLimits, 'revision'>, string>;

export interface MarketingOsComputerLimitsParse {
  errors: Partial<MarketingOsComputerLimitsForm>;
  limits: MarketingOsComputerLimits | null;
}

export interface MarketingOsComputeUsageRow {
  day: string;
  personId: string;
  botId: string | null;
  computer: string;
  seconds: number;
  cost: number | null;
}

/** `GET /api/admin/computer-usage`. */
export interface MarketingOsComputeUsageResponse {
  from: string;
  to: string;
  timeZone: string;
  currency: string;
  rows: MarketingOsComputeUsageRow[];
}

export type MarketingOsComputeGrouping = 'person' | 'agent' | 'day';

export interface MarketingOsComputeGroup {
  key: string;
  name: string;
  seconds: number;
  /** Null when no part had an agreed price. */
  cost: number | null;
  unpricedSeconds: number;
}

export interface MarketingOsComputeExportResult extends MarketingOsFileHeaders {
  csv: string;
}

export interface MarketingOsPlugin {
  key: string;
  name: string;
  description: string;
  authKind: 'user-oidc' | 'user-oauth' | 'foundation-key' | 'url-mcp';
  endpointUrl: string | null;
  enabled: boolean;
  tools: string[];
  grantedBots: string[];
  youConnected?: boolean;
  updatedAt?: string;
}

export interface MarketingOsUserConnection {
  key: string;
  name: string;
  description: string;
  authKind: 'user-oidc' | 'user-oauth' | 'foundation-key' | 'url-mcp';
  enabled: boolean;
  connected: boolean;
  accountLabel: string;
  tools: string[];
  grantedBots: string[];
}

export interface MarketingOsSkill {
  id: string;
  slug: string;
  name: string;
  description: string;
  instructions: string;
  enabled: boolean;
  botIds: string[];
  updatedAt: string;
}

export type MarketingOsOrgScope = { type: 'org' } | { type: 'site'; id: string };

export interface MarketingOsOrgAssignment {
  roleId: 'org_super_admin' | 'marketing_admin' | 'viewer' | 'website_manager';
  scope: MarketingOsOrgScope;
}

export interface MarketingOsOrgRole {
  id: 'org_super_admin' | 'marketing_admin' | 'viewer' | 'website_manager';
  name: string;
  scopeType: 'org' | 'site';
  technical: boolean;
  badge: string | null;
  description: string;
  permissions: string[];
  assignable: { allowed: boolean; reason: string | null };
}

export interface MarketingOsOrgSite {
  id: string;
  name: string;
  url: string;
}

export interface MarketingOsOrgPerson {
  id: string;
  displayName: string;
  email: string;
  status: 'active' | 'none' | 'removed';
  assignments: MarketingOsOrgAssignment[];
  lastActiveAt: string;
  isSelf: boolean;
  lockLastOrgSuperAdmin: boolean;
  actions: {
    editRoles: { allowed: boolean; reason: string | null };
    remove: { allowed: boolean; reason: string | null };
  };
}

export interface MarketingOsOrgInvite {
  id: string;
  lfid: string;
  displayName: string;
  email: string;
  assignments: MarketingOsOrgAssignment[];
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  status: 'pending' | 'accepted' | 'revoked';
}

export interface MarketingOsOrgAccessLogEntry {
  id: string;
  actorId: string;
  action: string;
  target: string;
  summary: string;
  createdAt: string;
}

/** `GET /session`. Every other call must send the `MOS-Account` header this response carried. */
export interface MarketingOsSession {
  project: { uid: string };
  foundation: { id: string; name?: string };
  person: { id: string };
  role: MarketingOsRole;
  features?: MarketingOsSessionFeatures;
}

/** The access state of the native page, before any tab is drawn. */
export type MarketingOsSessionStatus = 'idle' | 'loading' | 'ready' | 'denied' | 'unavailable' | 'error';

/** Error body of the LFX One Marketing OS routes. `code` is the service's own code when it sent one. */
export interface MarketingOsErrorBody {
  error?: string;
  code?: string;
}

/** A failed request, in words for the page. */
export interface MarketingOsFailure {
  code: string;
  message: string;
  /** 0 when no answer arrived, so a write may or may not have happened. */
  status: number;
}

// ── Chat ────────────────────────────────────────────────────────────────────────

export interface MarketingOsBot {
  id: string;
  name: string;
  description: string;
}

/** `GET /api/chat/info`: Bots keyed by ID. */
export interface MarketingOsChatInfo {
  mode?: string;
  version?: string;
  agents: Record<string, { name: string; description?: string; capabilities?: unknown }>;
}

/** One piece of a message whose content is a list. */
export interface MarketingOsMessagePart {
  type: string;
  text?: string;
  [key: string]: unknown;
}

/** A message as the service stores and sends it. */
export interface MarketingOsChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool' | 'system' | 'developer' | 'activity';
  name?: string;
  content?: string | MarketingOsMessagePart[] | null;
  /** Only accepted on assistant snapshots, after runtime validation. */
  figure?: unknown;
  toolCalls?: { id: string; type?: string; function: { name: string; arguments: string } }[];
  toolCallId?: string;
}

/** A step a Bot took, as drawn in the transcript. */
export interface MarketingOsToolCall {
  id: string;
  name: string;
  args: string;
  result: string | null;
  status: 'running' | 'done' | 'stopped';
}

/** An inline card made from a `CUSTOM` event. */
export interface MarketingOsCustomCard {
  title: string;
  body: string;
}

/** One line of the transcript on screen. */
export type MarketingOsTranscriptEntry =
  | { kind: 'message'; id: string; role: 'user' | 'assistant'; text: string; streaming: boolean; figure?: ReadSnapshot }
  | { kind: 'tool'; id: string; call: MarketingOsToolCall }
  | { kind: 'card'; id: string; card: MarketingOsCustomCard };

/** Minimal event choice. The model receives the saved briefing from the gateway only. */
export interface MarketingOsChatEvent {
  id: string;
  title: string;
  date: string;
}

/** What the person had been told about where the message goes. The service checks it again. */
export interface MarketingOsChatForwardedProps {
  outsideShown: boolean;
  filesOutside: { message: boolean; chat: boolean };
  page?: { kind: 'initiative-event'; id: string; section: 'briefing' };
}

/** `POST .../run`. The service reads only the last message and keeps the history itself. */
export interface MarketingOsChatRunRequest {
  threadId: string;
  runId: string;
  messages: { id: string; role: 'user'; content: string }[];
  forwardedProps: MarketingOsChatForwardedProps;
}

export interface MarketingOsChatStopResponse {
  stopped: boolean;
}

/** `GET /api/chat/attachments`: whether this chat's text goes to an outside model service. */
export interface MarketingOsChatDisclosure {
  outside: boolean;
}

export interface MarketingOsConversation {
  id: string;
  threadId: string;
  name: string;
  botIds: string[];
  lastMessageAt: string | null;
  /** First words of the conversation, or the title the person gave it. */
  summary?: string | null;
  busy?: boolean;
  /** Several Bots at once. This page opens chats with one Bot only. */
  group?: boolean;
}

export interface MarketingOsConversationsResponse {
  conversations: MarketingOsConversation[];
  nextCursor: string | null;
}

/** An AG-UI event. Fields depend on `type`; names not listed in `MARKETING_OS_AG_UI_EVENTS` are ignored. */
export interface MarketingOsAgUiEvent {
  type: string;
  threadId?: string;
  runId?: string;
  messageId?: string;
  role?: string;
  delta?: string;
  messages?: MarketingOsChatMessage[];
  toolCallId?: string;
  toolCallName?: string;
  content?: string;
  name?: string;
  value?: unknown;
  outcome?: { type: string };
  result?: { notice?: { code?: string; message?: string } } | null;
  code?: string;
  message?: string;
}

/** The chat's connection to the reply. `disconnected` waits for the person to reconnect. */
export type MarketingOsRunStatus = 'idle' | 'sending' | 'running' | 'reconnecting' | 'disconnected';

/** Everything the chat draws, changed only by `reduceMarketingOsEvent`. */
export interface MarketingOsTranscriptState {
  entries: MarketingOsTranscriptEntry[];
  runId: string | null;
  /** True between RUN_STARTED and the event that ends the answer. */
  running: boolean;
  /** True once the stream said how it ended, or returned a conversation with no answer in progress. */
  settled: boolean;
  /** The last run was stopped, independently of any informational notice. */
  cancelled?: boolean;
  /** Stopped and failed replies stay out of the Library when the next run starts. */
  incompleteTurnIds?: readonly string[];
  notice: string | null;
  error: { code: string; message: string } | null;
}

/** Whose face a Bot has. Every Bot without a drawing of its own is `other`. */
export type MarketingOsBotCharacter = 'cmo' | 'brand' | 'other';

/** MOS-105 expressions for the active agent. */
export type MarketingOsAgentExpression = 'idle' | 'welcome' | 'working' | 'waiting' | 'done';

/** How the page presents an agent. */
export interface MarketingOsBotIdentity {
  id: string;
  character: MarketingOsBotCharacter;
  name: string;
  /** A few words after the name; empty when the service names none. */
  role: string;
  /** A sentence or two about what the Bot does. */
  pitch: string;
}

/** What a reply shows in the conversation. Its steps are kept apart. */
export type MarketingOsReplyItem = Extract<MarketingOsTranscriptEntry, { kind: 'message' | 'card' }>;

/** One question and everything that answered it. */
export interface MarketingOsTurn {
  id: string;
  /** `null` when the conversation starts with the Bot. */
  question: string | null;
  items: MarketingOsReplyItem[];
  steps: MarketingOsToolCall[];
}

/** What a reply did, made and read, as its Details show it. */
export interface MarketingOsReplyRecord {
  steps: { id: string; label: string; detail: string }[];
  outputs: { title: string; kind: string }[];
  sources: { title: string; kind: string; href: string | null }[];
}

export interface MarketingOsConversationGroup {
  key: 'today' | 'yesterday' | 'earlier';
  label: string;
  items: MarketingOsConversation[];
}

/** A prompt that is put in the message box for editing. It is never sent by itself. */
export interface MarketingOsPromptStarter {
  title: string;
  text: string;
}

/** One run of words of an edited passage. */
export interface MarketingOsWordingPart {
  kind: 'same' | 'removed' | 'added';
  text: string;
}

// ── Approvals ───────────────────────────────────────────────────────────────────

export type MarketingOsApprovalStatus = 'pending' | 'running' | 'done' | 'failed' | 'declined' | 'changed' | 'expired' | 'interrupted';

export interface MarketingOsApprovalDetail {
  label: string;
  value: string;
}

export interface MarketingOsApproval {
  id: string;
  tool?: string;
  threadId?: string | null;
  title: string;
  /** Exactly what will be done. The digest covers this content. */
  details: MarketingOsApprovalDetail[];
  digest: string;
  status: MarketingOsApprovalStatus;
  note: string | null;
  result: string | null;
  createdAt: string;
  expiresAt: string;
  decidedAt: string | null;
  /** One value is read now and must be shown before approving. */
  live?: true;
}

export interface MarketingOsApprovalLive {
  label: string;
  value: string;
}

export type MarketingOsApprovalDecisionRequest =
  | { decision: 'approve'; digest: string; seen?: string }
  | { decision: 'decline'; digest: string; note?: string };

export interface MarketingOsApprovalDecisionResponse {
  approval: MarketingOsApproval;
}

// ── Brand Book ──────────────────────────────────────────────────────────────────

export type MarketingOsBrandField = 'summary' | 'audience' | 'voice' | 'keyMessages' | 'terminology';

export interface MarketingOsBrandDraftField {
  text: string;
  /** Text quoted word for word from the source; `null` once a person has edited the field. */
  excerpt: string | null;
}

export interface MarketingOsBrandPillar {
  title: string;
  value?: string;
  message: string;
  proof?: string;
  soundBites?: string;
  proofPoints?: string[];
  quotes?: string[];
}

export interface MarketingOsBrandFramework {
  vision?: string;
  mission?: string;
  positioning?: string;
  tagline?: string;
  pillars: MarketingOsBrandPillar[];
}

export interface MarketingOsBrandNamed {
  name: string;
  description: string;
}

export interface MarketingOsBrandKit {
  name?: string;
  shortName?: string;
  website?: string;
  introduction?: string;
  boilerplate?: string;
  products?: string;
  features?: MarketingOsBrandNamed[];
  differentiators?: string[];
  design?: string;
  photographyStyle?: string;
  illustrationStyle?: string;
  colors?: { name: string; value: string }[];
  fonts?: { name: string; family: string }[];
  logos?: { label: string; url: string }[];
  rules?: string[];
  lookupRules?: string[];
  traits?: MarketingOsBrandNamed[];
  writingStyle?: string;
  formatting?: string;
  vocabulary?: { avoid: string; use: string }[];
  examples?: { before?: string; after: string }[];
  audiences?: MarketingOsBrandNamed[];
  copy?: { id: string; audience: string; purpose: string; text: string }[];
  claims?: { id: string; text: string; source: string; verifiedOn: string; expiresOn: string }[];
  assets?: MarketingOsBrandAsset[];
  links?: { label: string; url: string }[];
}

export interface MarketingOsBrandAsset {
  id: string;
  label: string;
  kind: string;
  purpose: string;
  usage: string;
  audience?: string;
  url?: string;
  text?: string;
  attribution?: string;
  partner?: string;
  /** In pixels. */
  clearSpace?: number;
  expiresOn?: string;
  /** ID of the asset in the same book that this one takes over from. */
  replaces?: string;
}

export interface MarketingOsBrandGuidance extends Record<MarketingOsBrandField, string> {
  framework?: MarketingOsBrandFramework;
  kit?: MarketingOsBrandKit;
}

/** The approved Brand Book. */
export interface MarketingOsBrandBook {
  id: string;
  version?: number;
  approvedAt: string;
  guidance: MarketingOsBrandGuidance;
}

export interface MarketingOsBrandBookDraft extends Record<MarketingOsBrandField, MarketingOsBrandDraftField> {
  framework?: MarketingOsBrandFramework;
  kit?: MarketingOsBrandKit;
}

export interface MarketingOsBrandBookSource {
  title: string;
  url?: string;
  text: string;
}

/** A version sent for review, approved, declined or restored. */
export interface MarketingOsBrandBookRevision {
  id: string;
  /** Same editor and live grant. The gateway does not share other authors’ identities. */
  authoredByMe?: boolean;
  createdAt: string;
  approvedAt: string | null;
  declinedAt: string | null;
  declineNote: string | null;
  /** The approved version this one was made from. */
  baseId: string | null;
  restoredFromId?: string | null;
  source: MarketingOsBrandBookSource;
  draft: MarketingOsBrandBookDraft;
}

/** The person's own saved draft. Nobody else sees it until it is submitted. */
export interface MarketingOsBrandBookPrivateDraft {
  id: string;
  revision: number;
  updatedAt: string;
  baseId: string | null;
  origin: 'manual' | 'source' | 'restore';
  source: MarketingOsBrandBookSource;
  draft: MarketingOsBrandBookDraft;
}

/** `GET /api/brand-book`. */
export interface MarketingOsBrandBuildIntent {
  prompt: string;
  model: string;
  provider: string;
  expectedCurrentId: string | null;
}

export interface MarketingOsBrandAccessRequest {
  id: string;
  chapter: MarketingOsBrandField | 'framework' | 'kit';
  reason: string;
  requesterId?: string;
  status: 'pending' | 'acknowledged' | 'declined';
  responseNote: string | null;
}

export interface MarketingOsBrandBookState {
  accessRequests?: MarketingOsBrandAccessRequest[];
  botKit?: { label: string; text: string }[];
  foundationName?: string;
  current: MarketingOsBrandBook | null;
  privateDraft: MarketingOsBrandBookPrivateDraft | null;
  revisions: MarketingOsBrandBookRevision[];
  canManage: boolean;
  /** Sent only when it is `true`. */
  canReadWebsite?: boolean;
  /** A single website request can produce an unsaved, complete Brand Book. */
  canGenerateFromWebsite?: boolean;
  /** The service can read the approved book's logos. */
  canDownloadLogos?: boolean;
  /** The only logo addresses it can read, when it is limited to one website. */
  previewLogos?: string[];
  /** Present when drafts are written by an outside model; the chosen one must be named to the person. */
  draftModel?: { provider: string; models: string[]; modelError?: string } | null;
  modelError?: string | null;
}

export interface MarketingOsBrandBookWebsiteRequest {
  url: string;
  requestId: string;
}

export interface MarketingOsBrandBookWebsiteResult {
  source: MarketingOsBrandBookSource;
  shortened: boolean;
  mainOnly: boolean;
  previewOnly?: boolean;
}

/** Asks for a logo's bytes. The approved book decides which addresses may be read. */
export interface MarketingOsBrandLogoRequest {
  approvedId: string;
  url: string;
}

export interface MarketingOsBrandBookGenerateRequest {
  source: MarketingOsBrandBookSource;
  model?: string;
}

export interface MarketingOsBrandBookGenerateResult {
  draft: MarketingOsBrandBookDraft;
  model: string;
}

export interface MarketingOsBrandBookGenerateWebsiteRequest extends MarketingOsBrandBookWebsiteRequest {
  notes?: string;
  generate: true;
  model: string;
}

export interface MarketingOsBrandBookGenerateWebsiteResult extends MarketingOsBrandBookGenerateResult {
  source: MarketingOsBrandBookSource;
}

export interface MarketingOsBrandBookSaveDraftRequest {
  previous: { draftId: string; revision: number } | null;
  expectedCurrentId: string | null;
  requestId: string;
  origin: 'manual' | 'source';
  source: MarketingOsBrandBookSource;
  draft: MarketingOsBrandBookDraft;
}

export interface MarketingOsBrandBookSubmitDraftRequest {
  draftId: string;
  revision: number;
  expectedCurrentId: string | null;
  confirm: true;
}

export interface MarketingOsBrandBookDiscardDraftRequest {
  draftId: string;
  revision: number;
  confirm: true;
}

export interface MarketingOsBrandBookApproveRequest {
  revisionId: string;
  expectedCurrentId: string | null;
  confirm: true;
  reviewedRevisionId: string;
}

export interface MarketingOsBrandBookDeclineRequest {
  revisionId: string;
  expectedCurrentId: string | null;
  note: string | null;
  confirm: true;
}

export interface MarketingOsBrandBookRestoreRequest {
  revisionId: string;
  expectedCurrentId: string | null;
}

/** POST actions below `/brand-book`, by the last part of their address. */
export type MarketingOsBrandBookAction =
  | 'website'
  | 'generate'
  | 'draft'
  | 'draft/submit'
  | 'draft/discard'
  | 'draft/restore'
  | 'access-requests'
  | `access-requests/${string}/respond`
  | 'approve'
  | 'decline'
  | 'restore';

/** One version offered by the revision selector. */
export interface MarketingOsBrandVersionOption {
  id: string;
  label: string;
  status: 'approved' | 'previous' | 'review' | 'outdated' | 'declined' | 'draft';
}

export interface MarketingOsBrandSwatch {
  name: string;
  value: string;
  /** Best contrast of black or white text on the color, to one decimal place. */
  contrast: string;
  /** Which text color that contrast is for. */
  textOn: 'black' | 'white';
  /** WCAG AA for normal text. */
  passesAa: boolean;
}

/** One labelled value of a Brand Book as the reader shows it. */
export interface MarketingOsBrandBookEntry {
  label: string;
  value: string;
  /** Set when the value is an address that is safe to open. */
  href: string | null;
  /** The text is quoted word for word from the source. */
  quoted?: boolean;
}

/** One part of a Brand Book as the reader shows it. Empty parts are left out. */
export type MarketingOsBrandBookSection = { key: string; label: string } & (
  | { kind: 'text'; entries: MarketingOsBrandBookEntry[] }
  | { kind: 'list'; items: string[] }
  | { kind: 'records'; records: MarketingOsBrandBookEntry[][] }
  | { kind: 'colors'; swatches: MarketingOsBrandSwatch[] }
);

/** How a version differs from the approved one, by section. */
export interface MarketingOsBrandBookChanges {
  /** Keys of sections that are new or changed. */
  changed: string[];
  /** Labels of sections the version leaves out. */
  removed: string[];
}

/** One changed field of a draft, beside the approved book. */
export interface MarketingOsBrandFieldChange {
  /** The part of the book and the field, such as `Messaging framework · Tagline`. */
  label: string;
  /** Keep full rows for rewrites and added, removed or reordered lists. */
  before: string[];
  after: string[];
  list: boolean;
  /** Only edits that can be matched unambiguously are marked inline. */
  passages: { parts: MarketingOsWordingPart[]; counts: string; factNote: string | null }[];
}

/** The part of the Brand Book studio a tab opens. */
export type MarketingOsBrandTab = 'overview' | 'messaging' | 'visual' | 'voice' | 'rules' | 'products';

/** One input of the full draft editor. */
export interface MarketingOsBrandEditorField {
  key: string;
  label: string;
  maxLength: number;
  multiline?: boolean;
  required?: boolean;
  /** Checked before saving, on top of the length. */
  format?: 'color' | 'url' | 'date' | 'clear-space';
  /** Fixed choices, drawn as a select. */
  options?: readonly { value: string; label: string }[];
}

/** A list of the editor: rows of inputs that can be added and removed. */
export interface MarketingOsBrandEditorList {
  key: string;
  label: string;
  addLabel: string;
  maxRows: number;
  fields: readonly MarketingOsBrandEditorField[];
  /** Rows carry an ID that other records may point at, so it is kept when the row is edited. */
  identified?: boolean;
  /** Rows are saved as plain text rather than as records. */
  plain?: boolean;
}

/** One row of a list; `id` is present when the list is `identified`. */
export type MarketingOsBrandEditorRow = Record<string, string>;

/** The editor's working copy, every value a string. */
export interface MarketingOsBrandEditorValue {
  fields: Record<string, string>;
  lists: Record<string, MarketingOsBrandEditorRow[]>;
}

export interface MarketingOsBrandEditorResult {
  draft: MarketingOsBrandBookDraft | null;
  /** Messages by field address, such as `chapter.summary` or `colors.0.value`. */
  errors: Record<string, string>;
}

/** What the draft editor opens with. */
export interface MarketingOsBrandEditorSeed {
  origin: 'manual' | 'source';
  source: MarketingOsBrandBookSource;
  draft: MarketingOsBrandBookDraft;
}

// ── LFX One server ──────────────────────────────────────────────────────────────

/** A request from the LFX One server to a project's Marketing OS. */
export interface MarketingOsUpstreamRequest {
  projectUid: string;
  /** Below `/projects/{uid}/marketing-os`, starting with `/`. */
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH';
  rawBody?: Uint8Array<ArrayBuffer>;
  search?: Record<string, string | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * A request `proxyRawRequest` sends as given: no default query parameters, no retry, no redirect. Header names are sent
 * in lowercase, and `authorization` is always the person's own token. Without a `signal` a default time limit applies.
 */
export interface RawProxyRequestOptions {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  search?: Record<string, string | undefined>;
  headers?: Record<string, string>;
  body?: string | Uint8Array<ArrayBuffer>;
  signal?: AbortSignal;
}

export interface MarketingOsJsonResult<T = unknown> {
  status: number;
  data: T;
  /** `MOS-Account` of the response, when it carried one. */
  account: string | null;
}

/** Headers of a file from the service that the browser must also get. */
export interface MarketingOsFileHeaders {
  contentDisposition: string | null;
  contentSecurityPolicy: string | null;
  crossOriginResourcePolicy: string | null;
}

export interface MarketingOsBriefResult extends MarketingOsFileHeaders {
  markdown: string;
}

export interface MarketingOsLogoResult extends MarketingOsFileHeaders {
  bytes: Uint8Array;
  contentType: string;
}

/** How a relayed stream ended. */
export type MarketingOsStreamOutcome = 'completed' | 'client_closed' | 'timed_out' | 'broken' | 'shutdown';

export type MarketingOsStatusTone = { label: string; tone: UiBadgeTone };
