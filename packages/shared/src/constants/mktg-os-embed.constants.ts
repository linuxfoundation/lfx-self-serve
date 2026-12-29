// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** `source` on every message the embedded Marketing OS app sends to LFX One. */
export const MKTG_OS_EMBED_FRAME_SOURCE = 'openbot-embed';

/** Exact pilot origins. A child project does not inherit access to the foundation's metrics. */
export const MKTG_OS_SUMMARY_ORIGINS = {
  tlf: 'http://localhost:9301',
  'agentic-ai-foundation': 'http://localhost:9302',
  pytorch: 'http://localhost:9303',
} as const;

/** Methods that change nothing, and so need no same-origin JSON proof. */
export const MKTG_OS_EMBED_SAFE_HTTP_METHODS = ['GET', 'HEAD', 'OPTIONS'] as const;

/** `Sec-Fetch-Site` values a browser sends; anything else is logged as `other`, never as given. */
export const MKTG_OS_EMBED_SEC_FETCH_SITE_VALUES = ['same-origin', 'same-site', 'cross-site', 'none'] as const;

/** Uncached Auth0 refresh-token exchange timeout for dev Marketing OS dashboard requests. */
export const MKTG_OS_DASHBOARD_EXCHANGE_TIMEOUT_MS = 21_000;

/** Lifetime in seconds of a signed Marketing OS dashboard proof JWT. */
export const MKTG_OS_DASHBOARD_PROOF_TTL_SECONDS = 30;

/** Dev-only Auth0 issuer required to enable the LFX MCP Marketing OS bridge. */
export const MKTG_OS_MCP_DEV_ISSUER = 'https://linuxfoundation-dev.auth0.com/';

/** Dev-only LFX MCP audience used for per-user refresh-token exchange. */
export const MKTG_OS_MCP_DEV_AUDIENCE = 'https://lfx-mcp.dev.v2.cluster.linuxfound.info/mcp';

/** MCP Streamable HTTP protocol version negotiated with LFX MCP. */
export const MKTG_OS_MCP_PROTOCOL_VERSION = '2025-06-18';

/** Dev-only LFX API base URL required to enable the LFX MCP Marketing OS bridge. */
export const MKTG_OS_MCP_DEV_API = 'https://lfx-api.dev.v2.cluster.linuxfound.info/';

/** Fixed root project UIDs for the dev Marketing OS member summary pilot foundations. */
export const MKTG_OS_SUMMARY_ANCHORS = {
  tlf: 'a27394a3-7a6c-4d0f-9e0f-692d8753924f',
  'agentic-ai-foundation': 'dd3528a3-9be1-4a77-bf91-2c0b704ac211',
  pytorch: '00d582b6-496d-4a92-9091-842324348e20',
} as const;

/** `source` on every message LFX One sends to the embedded Marketing OS app. */
export const MKTG_OS_EMBED_HOST_SOURCE = 'openbot-host';

/**
 * How long the frame is given to send its first message before LFX One offers to reload it. Just
 * above the 10 seconds the embedded app waits for its sign-in ticket.
 */
export const MKTG_OS_EMBED_LOAD_TIMEOUT_MS = 12_000;

/** The route segment the Marketing OS routes hang from, under `/foundation` and `/project`. */
export const MKTG_OS_ROUTE_SEGMENT = 'mktg-os-agents';

/**
 * Query parameters that belong to LFX One's side of the address and are never mirrored into, or
 * read back from, the embedded app's address: the selected project, and the `nav=host` flag that
 * tells the embedded app LFX One draws its navigation.
 */
export const MKTG_OS_EMBED_HOST_PARAMS: readonly string[] = ['project', 'nav'];

/** Tells the embedded app that LFX One draws its navigation, so it draws no sidebar of its own. */
export const MKTG_OS_EMBED_NAV_PARAM = 'nav';
export const MKTG_OS_EMBED_NAV_HOST = 'host';

/** Bot names can change. Match the stable direct-message path and keep a fallback for custom Bots. */
export const MKTG_OS_EMBED_BOT_ICONS: Readonly<Record<string, string>> = {
  '/dm/general-assistant': 'fa-light fa-sparkles',
  '/dm/brand': 'fa-light fa-palette',
  '/dm/event-pacing': 'fa-light fa-calendar-star',
  '/dm/site-growth': 'fa-light fa-globe',
  '/dm/ad-intelligence': 'fa-light fa-bullhorn',
};

export const MKTG_OS_EMBED_BOT_ICON = 'fa-light fa-robot';

/**
 * Sidebar icon for a page the embedded app lists, by its path. A page below a listed one takes that
 * one's icon, and anything else gets the fallback.
 */
export const MKTG_OS_EMBED_PAGE_ICONS: Readonly<Record<string, string>> = {
  '/': 'fa-light fa-house',
  '/conversations': 'fa-light fa-comments',
  '/spaces/browse': 'fa-light fa-compass',
  '/spaces': 'fa-light fa-hashtag',
  '/group': 'fa-light fa-hashtag',
  '/channel/new': 'fa-light fa-plus',
  '/files': 'fa-light fa-folder-open',
  '/bots': 'fa-light fa-bolt',
  '/approvals': 'fa-light fa-inbox',
  '/inbox': 'fa-light fa-inbox',
  '/workflows': 'fa-light fa-sitemap',
  '/capabilities': 'fa-light fa-cube',
  '/connections': 'fa-light fa-plug',
  '/sites': 'fa-light fa-globe',
  '/website-studio': 'fa-light fa-pen-ruler',
  '/site-growth': 'fa-light fa-chart-line-up',
  '/teach': 'fa-light fa-graduation-cap',
  '/settings': 'fa-light fa-gear',
  '/admin': 'fa-light fa-shield-halved',
  '/admin/sites': 'fa-light fa-sliders',
};

export const MKTG_OS_EMBED_PAGE_ICON_FALLBACK = 'fa-light fa-file';

/** Sidebar icon for a group the embedded app lists, by its label; anything unlisted gets the fallback. */
export const MKTG_OS_EMBED_GROUP_ICONS: Readonly<Record<string, string>> = {
  Bots: 'fa-light fa-robot',
  Spaces: 'fa-light fa-comments',
  Websites: 'fa-light fa-globe',
  More: 'fa-light fa-ellipsis',
};

export const MKTG_OS_EMBED_GROUP_ICON_FALLBACK = 'fa-light fa-layer-group';

/** Browser storage key prefix for the embedded app's last reported navigation; the signed-in username follows. */
export const MKTG_OS_EMBED_NAV_STORAGE_PREFIX = 'lfx-mktg-os-embed-nav:';

/** `iss` on every ticket LFX One signs for the embedded app. */
export const MKTG_OS_EMBED_TICKET_ISSUER = 'lfx-one';

/** `ver` on every ticket LFX One signs: version 2, which names the person by their LFID username. */
export const MKTG_OS_EMBED_TICKET_VERSION = 2;

/**
 * Only membership, sign-in and sign-out are signed by this bridge.
 */
export const MKTG_OS_EMBED_TICKET_USES = ['sign-in', 'sign-out', 'check-access'] as const;

/**
 * How long a ticket is good for. A sign-in ticket is fetched and handed to the frame in one step,
 * and every other kind is sent server to server at once, so this only has to cover that hop. An
 * instance refuses a ticket that lives longer.
 */
export const MKTG_OS_EMBED_TICKET_TTL_SECONDS = 60;

/**
 * Project and foundation slug shape accepted by Marketing OS embed routes (1–100 ASCII
 * chars: starts with a letter or digit, followed by letters, digits, `.`, `_`, or `-`).
 */
export const MKTG_OS_EMBED_SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/**
 * An LFID username as an instance accepts it, after trimming and lower-casing: the `sub` of every
 * ticket. LFX One signs no ticket for anything else.
 */
export const MKTG_OS_EMBED_USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

/**
 * Any character outside ASCII. A username holding one is refused before it is trimmed or re-cased,
 * because `trim()` drops Unicode spaces (a no-break space, a byte-order mark, an ideographic space)
 * and `toLowerCase()` folds some letters into ASCII ones (the Kelvin sign into `k`): either would let
 * a different string name the same LFID.
 */
export const MKTG_OS_EMBED_NON_ASCII_PATTERN = /\P{ASCII}/u;

/** The longest LFID username an instance accepts. */
export const MKTG_OS_EMBED_USERNAME_MAX_LENGTH = 255;

/**
 * The longest display name (`name`) an instance accepts on a sign-in ticket, in UTF-16 code units.
 * A longer one is cut to this before signing (`truncateMktgOsEmbedName`), never sent whole.
 */
export const MKTG_OS_EMBED_NAME_MAX_LENGTH = 255;

/** The longest old key (`legacy_sub`, the subject version 1 tickets named a person by) an instance accepts. */
export const MKTG_OS_EMBED_LEGACY_SUB_MAX_LENGTH = 255;

/** Where an instance answers whether a person is one of its members, server to server, below its own origin. */
export const MKTG_OS_EMBED_CHECK_ACCESS_PATH = '/api/auth/embed/check-access';

/**
 * The longest one instance is given to answer `check-access`, body included. Past it the person has
 * no access, as on any other failure.
 */
export const MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS = 2_000;

/**
 * The most bytes read from a `check-access` answer. Its longest valid body is `{"status":"removed"}`;
 * anything over this is not one, and is cancelled rather than read (`postMktgOsInstanceTicket`).
 */
export const MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES = 1_024;

/**
 * What an instance's `check-access` answers about a person: `active` is a member, holding a role
 * there; `none` is nobody there by that username, or a person there with no role; `removed` was
 * removed from the org or had their address revoked. Only `active` is let in.
 */
export const MKTG_OS_EMBED_MEMBERSHIP_STATUSES = ['active', 'none', 'removed'] as const;

/** Where an instance takes a sign-out ticket from LFX One, server to server, below its own origin. */
export const MKTG_OS_EMBED_SIGN_OUT_PATH = '/api/auth/embed/sign-out';

/** The longest one instance is given to answer a sign-out. */
export const MKTG_OS_EMBED_SIGN_OUT_REQUEST_MS = 2_000;

/** The most bytes read from a sign-out answer: none on success (204), a short refusal otherwise. */
export const MKTG_OS_EMBED_SIGN_OUT_MAX_BODY_BYTES = 1_024;

/**
 * The longest LFX's own `/logout` waits for the instances before it carries on. The requests keep
 * running after that, each under its own bound.
 */
export const MKTG_OS_EMBED_SIGN_OUT_LOGOUT_WAIT_MS = 2_500;

/** Route `data` key that marks the route drawing the embedded app's frame. */
export const MKTG_OS_EMBED_ROUTE_DATA_KEY = 'mktgOsEmbed';

/** Time allowed for the browser to check project access and instance membership. */
export const MKTG_OS_EMBED_ACCESS_REQUEST_TIMEOUT_MS = 6_000;

/**
 * The shortest wait between two `ticket-request` messages the browser honours from the same frame
 * (3,000 ms = at most 20/min, matching `MKTG_OS_EMBED_RATE_LIMIT_MAX`). Only one `/ticket`
 * call runs at a time; a request arriving inside this interval is held in one pending slot and
 * served when the interval ends. Multiple tabs share the server ticket budget.
 */
export const MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS = 3_000;

/** The window the per-person limits on `/api/mktg-os-embed` count in. */
export const MKTG_OS_EMBED_RATE_LIMIT_WINDOW_MS = 60_000;

/** Each endpoint has its own per-user, per-pod budget. */
export const MKTG_OS_EMBED_RATE_LIMIT_MAX = 20;

/** The answer for a project no instance serves, given without asking when there is nothing to ask. */
export const MKTG_OS_EMBED_NO_INSTANCE_ACCESS = {
  member: false,
  reachable: true,
  org: null,
  origin: null,
} as const;

/**
 * Why an instance refused the session LFX One's ticket asked for, as the frame reports it in its
 * `ticket-denied` message: the refusal `code` of the instance's `POST /api/auth/embed/session`
 * (`lfx-mkt-osv2` M3, `EMBED_REFUSAL_STATUS`).
 */
export const MKTG_OS_EMBED_DENIAL_REASONS = [
  'origin-refused',
  'ticket-refused',
  'ticket-version',
  'no-username',
  'not-a-member',
  'removed',
  'no-role',
  'identity-conflict',
  'unavailable',
] as const;

/**
 * The screen the Marketing OS page shows in place of the frame when the person is not let in, one
 * per way of not being let in. `contact-admin` screens can only be fixed by the foundation's
 * Marketing OS admin; `retry` screens may clear on their own, so they offer to try again.
 * `sign-in-failed` is every refusal that is LFX One's or the deployment's to fix (a ticket the
 * instance would not take), and `impersonating` is LFX One refusing a ticket while impersonating.
 */
export const MKTG_OS_EMBED_DENIAL_SCREENS = {
  'not-a-member': {
    icon: 'fa-light fa-lock',
    title: "You don't have access to this foundation's Marketing OS",
    message: "You are not a member of this foundation's Marketing OS yet. Ask the foundation's Marketing OS admin to add you.",
    action: 'contact-admin',
  },
  removed: {
    icon: 'fa-light fa-user-slash',
    title: 'Your Marketing OS access was removed',
    message: "You were removed from this foundation's Marketing OS. Ask the foundation's Marketing OS admin if you need access again.",
    action: 'contact-admin',
  },
  'no-role': {
    icon: 'fa-light fa-user-lock',
    title: "You don't have a role in Marketing OS yet",
    message:
      "You are a member of this foundation's Marketing OS, but you don't have a role there yet. Ask the foundation's Marketing OS admin to give you one.",
    action: 'contact-admin',
  },
  'identity-conflict': {
    icon: 'fa-light fa-id-card',
    title: 'Your Marketing OS account belongs to another LFID',
    message:
      "Your earlier account in this foundation's Marketing OS is linked to a different LFID username or holds a different email address. Ask the foundation's Marketing OS admin to sort it out.",
    action: 'contact-admin',
  },
  unavailable: {
    icon: 'fa-light fa-cloud-exclamation',
    title: 'Marketing OS is temporarily unavailable',
    message: "This foundation's Marketing OS did not answer. Try again in a moment.",
    action: 'retry',
  },
  'sign-in-failed': {
    icon: 'fa-light fa-circle-exclamation',
    title: "Marketing OS couldn't sign you in",
    message: 'Something went wrong signing you in to Marketing OS. Try again. If it keeps happening, contact LFX Support.',
    action: 'retry',
  },
  impersonating: {
    icon: 'fa-light fa-user-secret',
    title: 'Marketing OS is unavailable while impersonating',
    message: 'Marketing OS cannot be opened while you are impersonating another user. Stop impersonating to open it.',
    action: 'none',
  },
} as const;

/** The `code` of the errors `/api/mktg-os-embed` answers with, which the Marketing OS pages tell apart. */
export const MKTG_OS_EMBED_ERROR_CODES = {
  /** 403 from `/ticket`: the person is impersonating somebody, and the embedded app would hold a real session for them. */
  IMPERSONATION_BLOCKED: 'MKTG_OS_EMBED_IMPERSONATION_BLOCKED',
  /** 403 from `/ticket`: the session carries no accepted LFID identity, so LFX One cannot sign a ticket for it. */
  IDENTITY_REQUIRED: 'MKTG_OS_EMBED_IDENTITY_REQUIRED',
  /** 403 from `/ticket`: the instance did not say `active`, or no ticket could be signed. The browser never learns which. */
  ACCESS_REQUIRED: 'MKTG_OS_EMBED_ACCESS_REQUIRED',
  /**
   * 403 from any state-changing route: the request was not a JSON call from one of LFX One's own pages
   * (`requireSameOriginJsonWrite`). Nothing was done.
   */
  SAME_ORIGIN_REQUIRED: 'MKTG_OS_EMBED_SAME_ORIGIN_REQUIRED',
} as const;
