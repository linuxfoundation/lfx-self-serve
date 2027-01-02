// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MarketingOsAdminMenuSection,
  MarketingOsApprovalStatus,
  MarketingOsBrandEditorField,
  MarketingOsBrandEditorList,
  MarketingOsBotCharacter,
  MarketingOsBrandField,
  MarketingOsBrandTab,
  MarketingOsBrandVersionOption,
  MarketingOsNavGroup,
  MarketingOsNavPage,
  MarketingOsPromptStarter,
  MarketingOsStatusTone,
  MarketingOsTranscriptState,
} from '../interfaces/marketing-os.interface';
import type { UiTabItem } from '../interfaces/uikit.interface';

/** Path of a project's Marketing OS on the gateway, after `/projects/{uid}`. */
export const MARKETING_OS_GATEWAY_PREFIX = '/marketing-os';

/** Carries which grant the page was opened with. Sent back on every call after the session. */
export const MARKETING_OS_ACCOUNT_HEADER = 'MOS-Account';
/** Set to `1` beside an `ACCOUNT_CHANGED` refusal. */
export const MARKETING_OS_ACCOUNT_CHANGED_HEADER = 'MOS-Account-Changed';
/** Value sent when a grant is echoed: opaque, printable and short. */
export const MARKETING_OS_ACCOUNT_PATTERN = /^[\x21-\x7e]{1,200}$/;

/** Sent with every call from the page to the LFX One server and never passed on. Another site cannot send it without a preflight. */
export const MARKETING_OS_REQUEST_HEADER = 'X-MOS-Request';
export const MARKETING_OS_REQUEST_VALUE = '1';

/** Codes that say the person has no access left, in an HTTP refusal or in a stream's `RUN_ERROR`. */
export const MARKETING_OS_ACCESS_ENDED_CODES: readonly string[] = ['MEMBERSHIP_REQUIRED', 'ACCESS_ENDED'];

/** Lowercase UUID with a valid version and variant, as required by the gateway. */
export const MARKETING_OS_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const MARKETING_OS_PROJECT_UID_PATTERN = MARKETING_OS_UUID_PATTERN;

/** Tells the service this client draws every chapter of the Brand Book. */
export const MARKETING_OS_BRAND_SCHEMA_HEADER = 'MOS-Brand-Schema';
export const MARKETING_OS_BRAND_SCHEMA_VERSION = '7';

/** Bot, thread, run and message IDs. */
export const MARKETING_OS_ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

/** Longest one relayed chat stream stays open. The service ends its own after 240 seconds. */
export const MARKETING_OS_STREAM_TIMEOUT_MS = 260_000;
/** Longest a write may take: a decision runs its action, and a Brand Book draft waits for a model. */
export const MARKETING_OS_WRITE_TIMEOUT_MS = 150_000;
export const MARKETING_OS_READ_TIMEOUT_MS = 30_000;
/** Most of an upstream error body that is read. */
export const MARKETING_OS_MAX_ERROR_BYTES = 16_384;
/** Most of a refusal the browser reads when it asked for a file and got the error body as one. */
export const MARKETING_OS_MAX_ERROR_BLOB_BYTES = 64 * 1024;

export const MARKETING_OS_MAX_CHAT_BYTES = 8 * 1024 * 1024;
export const MARKETING_OS_DOCUMENT_BYTES = 8 * 1024 * 1024;
export const MARKETING_OS_NOTES_LENGTH = 6000;
export const MARKETING_OS_MAX_BRAND_BYTES = 128 * 1024;
export const MARKETING_OS_MAX_CAMPAIGN_BYTES = 256 * 1024;
export const MARKETING_OS_MAX_INGEST_BYTES = 16 * 1024;
export const MARKETING_OS_MAX_PLAN_BYTES = 256 * 1024;
export const MARKETING_OS_MAX_DECISION_BYTES = 16 * 1024;
export const MARKETING_OS_MAX_MODEL_SETTINGS_BYTES = 4096;

/** Image types a logo may arrive as. The service reads no others. */
// Official LF artwork bundled with LFX One. Never derive a local path from a remote URL.
export const MARKETING_OS_LF_LOGOS: ReadonlyMap<string, string> = new Map(
  ['lf-stacked-color', 'lf-horizontal-color', 'lf-stacked-white', 'lf-horizontal-white'].map((name) => [
    `https://www.linuxfoundation.org/hubfs/${name}.svg`,
    `/images/brands/${name}.svg`,
  ])
);
export const MARKETING_OS_LOGO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/** The service refuses a logo over 1 MB. */
export const MARKETING_OS_MAX_LOGO_BYTES = 1024 * 1024;
export const MARKETING_OS_MAX_URL_LENGTH = 2048;
/** Policy of a relayed file when the service sent none: nothing in it may run or load. */
export const MARKETING_OS_FILE_POLICY = "default-src 'none'; sandbox";

export const MARKETING_OS_RATE_LIMIT_WINDOW_MS = 60_000;
export const MARKETING_OS_READ_RATE_LIMIT_MAX = 240;
export const MARKETING_OS_WRITE_RATE_LIMIT_MAX = 60;

/** AG-UI event types the chat understands. */
export const MARKETING_OS_AG_UI_EVENTS = {
  messagesSnapshot: 'MESSAGES_SNAPSHOT',
  runStarted: 'RUN_STARTED',
  textStart: 'TEXT_MESSAGE_START',
  textContent: 'TEXT_MESSAGE_CONTENT',
  textEnd: 'TEXT_MESSAGE_END',
  toolStart: 'TOOL_CALL_START',
  toolArgs: 'TOOL_CALL_ARGS',
  toolEnd: 'TOOL_CALL_END',
  toolResult: 'TOOL_CALL_RESULT',
  custom: 'CUSTOM',
  runFinished: 'RUN_FINISHED',
  runError: 'RUN_ERROR',
} as const;

export const MARKETING_OS_EMPTY_TRANSCRIPT: MarketingOsTranscriptState = {
  entries: [],
  runId: null,
  running: false,
  settled: false,
  notice: null,
  error: null,
};

/** Waits before each automatic `connect` after a broken stream. */
export const MARKETING_OS_RECONNECT_DELAYS_MS: readonly number[] = [1_000, 3_000, 8_000];
/** How often the pending count is read while the page is open. */
export const MARKETING_OS_APPROVALS_REFRESH_MS = 30_000;
/** Answered requests kept on screen until the session ends. */
export const MARKETING_OS_MAX_RECEIPTS = 20;
export const MARKETING_OS_MAX_MESSAGE_LENGTH = 20_000;
export const MARKETING_OS_MAX_NOTE_LENGTH = 2_000;

export const MARKETING_OS_ROUTE_SEGMENT = 'marketing-os';

export const MARKETING_OS_LABEL = {
  title: 'Marketing OS',
} as const;

/** The Marketing OS section of the sidebar. The chat comes first, because the section's own address opens it. */
export const MARKETING_OS_NAV: readonly (MarketingOsNavPage | MarketingOsNavGroup)[] = [
  { page: 'chat', label: 'CMO Agent', icon: 'lfx-icon-cmo-agent' },
  { page: 'approvals', label: 'Inbox', icon: 'fa-light fa-inbox' },
  { page: 'plans', label: 'Plans', icon: 'fa-light fa-clipboard-list' },
  {
    group: 'spaces',
    label: 'Spaces',
    icon: 'fa-light fa-layer-group',
    pages: [
      { page: 'spaces', label: 'My Day', icon: 'fa-light fa-calendar-day' },
      { page: 'spaces/playbooks', label: 'Playbooks', icon: 'fa-light fa-book-open' },
      { page: 'spaces/brand-manager', label: 'Brand Book', icon: 'fa-light fa-file' },
    ],
  },
  { page: 'files', label: 'Files', icon: 'fa-light fa-folder-open' },
  { page: 'connections', label: 'Connections', icon: 'fa-light fa-plug' },
  { page: 'admin', label: 'Admin', icon: 'fa-light fa-shield' },
];

/** Secondary Admin sidebar & Overview cards matching the v2 Admin hierarchy (excluding Brand, Events, Playground, UI components, Websites, IdP, Enterprise). */
export const MARKETING_OS_ADMIN_SECTIONS: readonly MarketingOsAdminMenuSection[] = [
  {
    id: 'reach',
    title: 'What Bots can reach',
    description: 'What a Bot can touch outside LFX Marketing OS, and the limits on it.',
    items: [
      { page: 'admin/credentials', title: 'Credentials', description: 'Keys and tokens for this deployment.', icon: 'fa-light fa-key', adminOnly: true },
      { page: 'admin/boundaries', title: 'Boundaries', description: 'Things no Bot may ever do.', icon: 'fa-light fa-shield-check', adminOnly: true },
      { page: 'admin/approvals', title: 'Approvals', description: 'What members’ Bots must ask before they act.', icon: 'fa-light fa-check-double' },
      { page: 'admin/email', title: 'Email', description: 'Outgoing email for approval notices.', icon: 'fa-light fa-envelope', adminOnly: true },
      {
        page: 'admin/computers',
        title: 'Computers',
        description: 'Who is using a computer now, and your company’s limits.',
        icon: 'fa-light fa-desktop',
        adminOnly: true,
      },
    ],
  },
  {
    id: 'capabilities',
    title: 'What Bots can do',
    description: 'Models, connected services, and reusable skills every Bot can use.',
    items: [
      {
        page: 'admin/models',
        title: 'Models',
        description: 'Choose the models Bots use for conversations and image generation.',
        icon: 'fa-light fa-sparkles',
        adminOnly: true,
      },
      {
        page: 'admin/plugins',
        title: 'Plugins',
        description: 'The services LFX Marketing OS can reach, and which Bots can use them.',
        icon: 'fa-light fa-puzzle-piece',
        adminOnly: true,
      },
      { page: 'admin/skills', title: 'Skills', description: 'Named instructions anybody can run with /.', icon: 'fa-light fa-file-lines' },
    ],
  },
  {
    id: 'people',
    title: 'Who can get in',
    description: 'Members of this foundation, their roles and website scopes, and pending invites.',
    items: [
      { page: 'admin/people', title: 'People', description: 'Active members, foundation roles, and site scopes.', icon: 'fa-light fa-users' },
      { page: 'admin/invites', title: 'Pending invites', description: 'Open invitations waiting to be accepted.', icon: 'fa-light fa-user-plus' },
      { page: 'admin/roles', title: 'Roles', description: 'Role definitions, scopes, and technical boundaries.', icon: 'fa-light fa-id-badge' },
    ],
  },
  {
    id: 'history',
    title: 'What happened',
    description: 'Usage metrics, audit history, and role/access changes.',
    items: [
      {
        page: 'admin/model-usage',
        title: 'Usage',
        description: 'Check model calls, computer time and cost by person, Agent and day.',
        icon: 'fa-light fa-chart-column',
        adminOnly: true,
      },
      { page: 'admin/audit', title: 'Audit', description: 'Recorded foundation audit events and CSV export.', icon: 'fa-light fa-list-check' },
      {
        page: 'admin/access-log',
        title: 'Roles & access log',
        description: 'History of role edits, invites, removals, and boundary updates.',
        icon: 'fa-light fa-clock-rotate-left',
      },
    ],
  },
];

export const MARKETING_OS_USAGE_TABS: readonly UiTabItem[] = [
  { value: 'models', label: 'Model' },
  { value: 'bots', label: 'Agent' },
  { value: 'people', label: 'Person' },
  { value: 'days', label: 'Day' },
];

/** The two kinds of usage on the Usage page. */
export const MARKETING_OS_USAGE_KINDS: readonly UiTabItem[] = [
  { value: 'model', label: 'Model usage' },
  { value: 'compute', label: 'Compute' },
];

/** How often the Computers page asks who is awake. */
export const MARKETING_OS_COMPUTERS_REFRESH_MS = 30_000;

export const MARKETING_OS_ADMIN_DAYS_OPTIONS: readonly (7 | 30 | 90)[] = [7, 30, 90];
export const MARKETING_OS_AUDIT_LIMIT_DEFAULT = 50;
export const MARKETING_OS_MAX_AUDIT_EXPORT_BYTES = 16 * 1024 * 1024;

/** Every page of the section, including secondary Admin pages. */
export const MARKETING_OS_PAGES: readonly MarketingOsNavPage[] = [
  ...MARKETING_OS_NAV.flatMap((entry) => ('pages' in entry ? entry.pages : [entry])),
  { page: 'admin/model-settings', label: 'Model settings', icon: 'fa-light fa-sliders' },
  ...MARKETING_OS_ADMIN_SECTIONS.flatMap((section) => section.items.map((item) => ({ page: item.page, label: item.title, icon: item.icon }))),
];

/** The CMO Agent keeps the ID its conversations were started with. */
export const MARKETING_OS_CMO_BOT_ID = 'general-assistant';
export const MARKETING_OS_CMO_BOT_NAME = 'CMO Agent';
export const MARKETING_OS_CMO_BOT_ROLE = 'CMO and orchestrator';
export const MARKETING_OS_CMO_BOT_PITCH =
  'The foundation’s marketing lead. Plans marketing work across the foundation and hands each part to the agent that owns it.';

/** Bots with a drawing of their own, by their stable ID. */
export const MARKETING_OS_BOT_CHARACTERS: Readonly<Record<string, MarketingOsBotCharacter>> = {
  [MARKETING_OS_CMO_BOT_ID]: 'cmo',
  brand: 'brand',
  'brand-manager': 'brand',
};

/** Put in the message box to ask for approved wording; the person names the subject. */
export const MARKETING_OS_WORDING_PROMPT = 'What is our approved wording for ';

export const MARKETING_OS_PROMPT_STARTERS: readonly MarketingOsPromptStarter[] = [
  { title: 'Campaign ideas', text: 'Suggest three ways to reach first-time contributors.' },
  { title: 'Launch messaging', text: 'Write three key messages for our next launch, using our Brand Book.' },
  { title: 'Draft announcement', text: 'Draft a short announcement for our next community event.' },
];

export const MARKETING_OS_BRAND_STARTERS: readonly MarketingOsPromptStarter[] = [
  { title: 'Review wording', text: 'Check this draft against our approved Brand Book and explain any changes: ' },
  { title: 'Adapt the tone', text: 'Rewrite this for our audience using the approved voice and writing guidelines: ' },
  { title: 'Check a claim', text: 'Does our approved messaging support this claim? Cite the relevant section: ' },
];

/** What the service writes in place of a password or key in a request. */
export const MARKETING_OS_HIDDEN_VALUE = '[private value]';
/** A longer value of a request gets a box of its own below the short ones. */
export const MARKETING_OS_SHORT_VALUE_LENGTH = 160;

/** Space beside the conversation that the docked Details need; a narrower window opens them as a drawer. */
export const MARKETING_OS_DETAILS_DOCK_QUERY = '(min-width: 1180px)';

export const MARKETING_OS_APPROVAL_STATUS: Readonly<Record<MarketingOsApprovalStatus, MarketingOsStatusTone>> = {
  pending: { label: 'Needs review', tone: 'warning' },
  running: { label: 'Running', tone: 'accent' },
  done: { label: 'Done', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  declined: { label: 'Declined', tone: 'neutral' },
  changed: { label: 'Content changed', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
  interrupted: { label: 'Interrupted', tone: 'danger' },
};

export const MARKETING_OS_BRAND_STATUS: Readonly<Record<MarketingOsBrandVersionOption['status'], MarketingOsStatusTone>> = {
  approved: { label: 'Approved', tone: 'success' },
  previous: { label: 'Previous', tone: 'neutral' },
  review: { label: 'Needs review', tone: 'warning' },
  outdated: { label: 'Out of date', tone: 'neutral' },
  declined: { label: 'Declined', tone: 'neutral' },
  draft: { label: 'Private draft', tone: 'neutral' },
};

/** Plain messages for the service's codes. A code that is not here gets the caller's own fallback. */
export const MARKETING_OS_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  COMPUTER_LIMITS_CHANGED: 'Somebody else changed these limits. Check the current values, then save again.',
  COMPUTER_AWAKE_ABOVE_MAXIMUM: 'This is above the maximum for your company. Enter a lower number of computers.',
  COMPUTER_BUDGET_ABOVE_CREDIT: 'This is above the monthly credit for your company. Enter a lower budget.',
  COMPUTER_RATE_NOT_SET: 'A budget needs a price per hour, and none is set yet.',
  USAGE_RANGE_TOO_LARGE: 'There are too many rows for these dates. Choose a shorter range.',
  MODEL_SETTINGS_CHANGED: 'These settings changed. Reload the latest settings before saving.',
  MODEL_KEY_MISSING: 'Enter an OpenRouter API key or ask the server administrator to configure one.',
  MODEL_KEY_REFUSED: 'OpenRouter rejected this API key. Check the key and try again.',
  MODEL_CREDIT_EXHAUSTED: 'The OpenRouter account is out of credit. Check the account balance.',
  MODEL_ALLOWANCE_EXHAUSTED: 'This OpenRouter key has reached its allowance. Check the key limit.',
  MODEL_SPENDING_OFF: 'Paid models are off. Ask the server administrator to set spending limits.',
  MODEL_BUDGET_REACHED: 'There isn’t enough budget for another OpenRouter request. Check the spending limits.',
  MODEL_NOT_LISTED: 'OpenRouter doesn’t list this model. Check the model ID.',
  MODEL_OVER_PRICE: 'This model exceeds the price limit. Choose another model or review the limit.',
  MODEL_WITHOUT_TOOLS: 'Choose a model that supports tools within the price limit.',
  MODEL_NOT_CHECKED: 'OpenRouter’s model list couldn’t be checked. Try again.',
  MODEL_NOT_OFFERED: 'This model isn’t available on the server. Choose another model.',
  MODEL_RELAY_UNAVAILABLE: 'The server couldn’t verify the OpenRouter connection. Try again or ask the server administrator to check the connection.',
  ACCOUNT_CHANGED: 'Your access changed. Reload Marketing OS and try again.',
  MEMBERSHIP_REQUIRED: 'You don’t have access to Marketing OS for this project.',
  FORBIDDEN: 'You don’t have permission to do this.',
  RATE_LIMITED: 'Too many requests. Wait a minute and try again.',
  THREAD_ALREADY_RUNNING: 'This conversation is already getting a reply.',
  CHAT_GOES_OUTSIDE: 'Your message wasn’t sent. Your message would go to OpenRouter. Send it again if that’s OK.',
  FILES_GO_OUTSIDE: 'Your message wasn’t sent. Files in this chat would go to OpenRouter, an outside service. Send it again if that’s OK.',
  APPROVAL_LIVE_CHANGED: 'The current value changed. Check it, then decide again.',
  APPROVAL_CHANGED: 'This request changed. Check it again.',
  APPROVAL_CLOSED: 'This request was already answered or expired.',
  APPROVAL_LIVE_UNAVAILABLE: 'The current value couldn’t be read. Try again.',
  BRAND_CLIENT_UPDATE: 'Reload the page to edit this Brand Book.',
  BRAND_DRAFT_EXISTS: 'You already have a draft. Reload to open it.',
  BRAND_DRAFT_TOO_LARGE: 'The draft is too long. Shorten it and try again.',
  BRAND_MANAGEMENT_REQUIRED: 'Only Marketing OS administrators can do this.',
  BRAND_BOOK_CHANGED: 'The Brand Book changed. Check the latest version and try again.',
  BRAND_DRAFT_CHANGED: 'Your draft changed in another tab. Reload it before saving.',
  BRAND_REVIEW_PENDING: 'Another version is waiting for review. Approve or decline it first.',
  BRAND_MODEL_CHANGED: 'The model for drafts changed. Check the name shown and try again.',
  BRAND_WEBSITE_DRAFT_INVALID: 'The model returned an incomplete Brand Book. Try again or paste the text to draft it yourself.',
  BRAND_BUDGET_REACHED: 'There isn’t enough budget to write this draft. Check the spending limits or write it yourself.',
  BRAND_GENERATION_FAILED: 'The model couldn’t write this draft. Try again or write it yourself.',
  UPSTREAM_TIMEOUT: 'Marketing OS took too long to answer.',
};

export const MARKETING_OS_BRAND_FIELDS: readonly { key: MarketingOsBrandField; label: string }[] = [
  { key: 'summary', label: 'Summary' },
  { key: 'audience', label: 'Audience' },
  { key: 'voice', label: 'Voice' },
  { key: 'keyMessages', label: 'Key messages' },
  { key: 'terminology', label: 'Terminology' },
];
export const MARKETING_OS_BRAND_FIELD_MAX_LENGTH = 800;
export const MARKETING_OS_BRAND_SOURCE_MAX_LENGTH = 8_000;
export const MARKETING_OS_BRAND_SOURCE_TITLE_MAX_LENGTH = 160;
export const MARKETING_OS_BRAND_KIT_MAX_BYTES = 20_000;

export const MARKETING_OS_BRAND_FRAMEWORK_FIELDS: readonly MarketingOsBrandEditorField[] = [
  { key: 'vision', label: 'Vision', maxLength: 350, multiline: true },
  { key: 'mission', label: 'Mission', maxLength: 350, multiline: true },
  { key: 'positioning', label: 'Positioning', maxLength: 500, multiline: true },
  { key: 'tagline', label: 'Tagline', maxLength: 180 },
];

export const MARKETING_OS_BRAND_MAX_PROOF_POINTS = 6;
export const MARKETING_OS_BRAND_MAX_QUOTES = 4;

/** Numbered parts are the entries of a pillar's `proofPoints` and `quotes`. */
export const MARKETING_OS_BRAND_PILLAR_LIST: MarketingOsBrandEditorList = {
  key: 'pillars',
  label: 'Messaging pillars',
  addLabel: 'Add pillar',
  maxRows: 6,
  fields: [
    { key: 'title', label: 'Title', maxLength: 100, required: true },
    { key: 'value', label: 'Value', maxLength: 350, multiline: true },
    { key: 'message', label: 'Message', maxLength: 350, multiline: true, required: true },
    { key: 'proof', label: 'Proof', maxLength: 350, multiline: true },
    { key: 'soundBites', label: 'Sound bites', maxLength: 600, multiline: true },
    { key: 'proofPoints.0', label: 'Proof point 1', maxLength: 350, multiline: true },
    { key: 'proofPoints.1', label: 'Proof point 2', maxLength: 350, multiline: true },
    { key: 'proofPoints.2', label: 'Proof point 3', maxLength: 350, multiline: true },
    { key: 'proofPoints.3', label: 'Proof point 4', maxLength: 350, multiline: true },
    { key: 'proofPoints.4', label: 'Proof point 5', maxLength: 350, multiline: true },
    { key: 'proofPoints.5', label: 'Proof point 6', maxLength: 350, multiline: true },
    { key: 'quotes.0', label: 'Sound bite 1', maxLength: 600, multiline: true },
    { key: 'quotes.1', label: 'Sound bite 2', maxLength: 600, multiline: true },
    { key: 'quotes.2', label: 'Sound bite 3', maxLength: 600, multiline: true },
    { key: 'quotes.3', label: 'Sound bite 4', maxLength: 600, multiline: true },
  ],
};

/** Kit text fields, in the order the book shows them. Limits are the service's. */
export const MARKETING_OS_BRAND_KIT_FIELDS: readonly MarketingOsBrandEditorField[] = [
  { key: 'name', label: 'Name', maxLength: 120 },
  { key: 'shortName', label: 'Short name', maxLength: 60 },
  { key: 'website', label: 'Website', maxLength: 2048, format: 'url' },
  { key: 'introduction', label: 'Short introduction', maxLength: 350, multiline: true },
  { key: 'boilerplate', label: 'Boilerplate', maxLength: 1200, multiline: true },
  { key: 'products', label: 'Products', maxLength: 800, multiline: true },
  { key: 'design', label: 'Design language', maxLength: 800, multiline: true },
  { key: 'photographyStyle', label: 'Photography style', maxLength: 4000, multiline: true },
  { key: 'illustrationStyle', label: 'Illustration style', maxLength: 4000, multiline: true },
  { key: 'writingStyle', label: 'Writing style', maxLength: 4000, multiline: true },
  { key: 'formatting', label: 'Formatting', maxLength: 4000, multiline: true },
];

/** `rules` and `lookupRules` share this limit. */
export const MARKETING_OS_BRAND_MAX_RULES = 24;

export const MARKETING_OS_BRAND_ASSET_USAGE: readonly { value: string; label: string }[] = [
  { value: 'unrestricted', label: 'Anyone can use it' },
  { value: 'media-kit', label: 'Media kit' },
  { value: 'sponsor-card', label: 'Sponsor card' },
  { value: 'ask-first', label: 'Ask first' },
];

export const MARKETING_OS_BRAND_ASSET_KINDS: readonly { value: string; label: string }[] = [
  { value: 'logo', label: 'Logo' },
  { value: 'template', label: 'Template' },
  { value: 'example', label: 'Example' },
  { value: 'lockup', label: 'Lockup' },
];

export const MARKETING_OS_BRAND_KIT_LISTS: readonly MarketingOsBrandEditorList[] = [
  {
    key: 'features',
    label: 'Features',
    addLabel: 'Add feature',
    maxRows: 12,
    fields: [
      { key: 'name', label: 'Feature', maxLength: 100, required: true },
      { key: 'description', label: 'Description', maxLength: 350, multiline: true, required: true },
    ],
  },
  {
    key: 'differentiators',
    label: 'Differentiators',
    addLabel: 'Add differentiator',
    maxRows: 30,
    plain: true,
    fields: [{ key: 'text', label: 'Differentiator', maxLength: 300, required: true }],
  },
  {
    key: 'colors',
    label: 'Colors',
    addLabel: 'Add color',
    maxRows: 16,
    fields: [
      { key: 'name', label: 'Name', maxLength: 60, required: true },
      { key: 'value', label: 'Hex value', maxLength: 7, required: true, format: 'color' },
    ],
  },
  {
    key: 'fonts',
    label: 'Fonts',
    addLabel: 'Add font',
    maxRows: 8,
    fields: [
      { key: 'name', label: 'Use', maxLength: 60, required: true },
      { key: 'family', label: 'Font family', maxLength: 100, required: true },
    ],
  },
  {
    key: 'logos',
    label: 'Logos',
    addLabel: 'Add logo',
    maxRows: 8,
    fields: [
      { key: 'label', label: 'Label', maxLength: 100, required: true },
      { key: 'url', label: 'Address', maxLength: 2048, required: true, format: 'url' },
    ],
  },
  {
    key: 'rules',
    label: 'Rules',
    addLabel: 'Add rule',
    maxRows: MARKETING_OS_BRAND_MAX_RULES,
    plain: true,
    fields: [{ key: 'text', label: 'Rule', maxLength: 300, multiline: true, required: true }],
  },
  {
    key: 'lookupRules',
    label: 'Rules to look up',
    addLabel: 'Add rule to look up',
    maxRows: MARKETING_OS_BRAND_MAX_RULES,
    plain: true,
    fields: [{ key: 'text', label: 'Rule', maxLength: 300, multiline: true, required: true }],
  },
  {
    key: 'traits',
    label: 'Voice traits',
    addLabel: 'Add voice trait',
    maxRows: 8,
    fields: [
      { key: 'name', label: 'Trait', maxLength: 100, required: true },
      { key: 'description', label: 'Description', maxLength: 350, multiline: true, required: true },
    ],
  },
  {
    key: 'vocabulary',
    label: 'Preferred wording',
    addLabel: 'Add term',
    maxRows: 24,
    fields: [
      { key: 'avoid', label: 'Avoid', maxLength: 100, required: true },
      { key: 'use', label: 'Use', maxLength: 100, required: true },
    ],
  },
  {
    key: 'examples',
    label: 'Writing examples',
    addLabel: 'Add example',
    maxRows: 8,
    fields: [
      { key: 'before', label: 'Before', maxLength: 300, multiline: true },
      { key: 'after', label: 'After', maxLength: 300, multiline: true, required: true },
    ],
  },
  {
    key: 'audiences',
    label: 'Audiences',
    addLabel: 'Add audience',
    maxRows: 8,
    fields: [
      { key: 'name', label: 'Audience', maxLength: 100, required: true },
      { key: 'description', label: 'Description', maxLength: 350, multiline: true, required: true },
    ],
  },
  {
    key: 'copy',
    label: 'Approved copy',
    addLabel: 'Add copy',
    maxRows: 12,
    identified: true,
    fields: [
      { key: 'audience', label: 'Audience', maxLength: 100, required: true },
      { key: 'purpose', label: 'Purpose', maxLength: 160, required: true },
      { key: 'text', label: 'Text', maxLength: 600, multiline: true, required: true },
    ],
  },
  {
    key: 'claims',
    label: 'Proof',
    addLabel: 'Add proof',
    maxRows: 12,
    identified: true,
    fields: [
      { key: 'text', label: 'Claim', maxLength: 350, multiline: true, required: true },
      { key: 'source', label: 'Source', maxLength: 160, required: true },
      { key: 'verifiedOn', label: 'Checked on (YYYY-MM-DD)', maxLength: 10, required: true, format: 'date' },
      { key: 'expiresOn', label: 'Use through (YYYY-MM-DD)', maxLength: 10, required: true, format: 'date' },
    ],
  },
  {
    key: 'assets',
    label: 'Assets',
    addLabel: 'Add asset',
    maxRows: 16,
    identified: true,
    fields: [
      { key: 'label', label: 'Label', maxLength: 100, required: true },
      { key: 'kind', label: 'Kind', maxLength: 20, required: true, options: MARKETING_OS_BRAND_ASSET_KINDS },
      { key: 'purpose', label: 'Purpose', maxLength: 160, required: true },
      { key: 'usage', label: 'Who can use it', maxLength: 20, required: true, options: MARKETING_OS_BRAND_ASSET_USAGE },
      { key: 'url', label: 'Address', maxLength: 2048, format: 'url' },
      { key: 'text', label: 'Approved copy', maxLength: 600, multiline: true },
      { key: 'audience', label: 'Audience', maxLength: 100 },
      { key: 'attribution', label: 'Attribution', maxLength: 200 },
      { key: 'partner', label: 'Partner', maxLength: 100 },
      { key: 'clearSpace', label: 'Clear space in pixels', maxLength: 3, format: 'clear-space' },
      { key: 'expiresOn', label: 'Use through (YYYY-MM-DD)', maxLength: 10, format: 'date' },
    ],
  },
  {
    key: 'links',
    label: 'Links',
    addLabel: 'Add link',
    maxRows: 24,
    fields: [
      { key: 'label', label: 'Label', maxLength: 100, required: true },
      { key: 'url', label: 'Address', maxLength: 2048, required: true, format: 'url' },
    ],
  },
];

/** Longest the print waits for the Brand Book's styles, fonts and logos. */
export const MARKETING_OS_PRINT_WAIT_MS = 3_000;
/** How long the print frame stays when the browser never says the dialog closed (iOS). */
export const MARKETING_OS_PRINT_LINGER_MS = 60_000;
/** Rules of the print frame. The frame holds the document alone, so nothing of the app has to be hidden. */
export const MARKETING_OS_PRINT_STYLES = `
@page { size: portrait; margin: 16mm; }
html, body { height: auto !important; overflow: visible !important; background: white !important; }
* { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
h1, h2, h3, dt { break-after: avoid; }
[data-print-keep] { break-inside: avoid; }
`;

/** The Brand Book studio's tabs. Together they show every part of a book. */
export const MARKETING_OS_SECTION_DESCRIPTIONS: Readonly<Record<string, string>> = {
  identity: 'Who this is, in the words agents should use.',
  messaging: 'What it stands for, who it serves and why it matters.',
  voice: 'How writing should sound, with examples to copy.',
  rules: 'What must always hold, and the words to use or avoid.',
  visual: 'Colours, fonts, logos and the style of pictures.',
  products: 'What it offers and why somebody should choose it.',
  audiences: 'Who it speaks to, and the pages worth pointing at.',
};

export const MARKETING_OS_BRAND_TABS: readonly { value: MarketingOsBrandTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'messaging', label: 'Messaging Framework' },
  { value: 'visual', label: 'Visual Identity' },
  { value: 'voice', label: 'Voice & Writing' },
  { value: 'rules', label: 'Rules & Guardrails' },
  { value: 'products', label: 'Products & Audiences' },
];
