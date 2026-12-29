// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MKTG_OS_EMBED_DENIAL_REASONS,
  MKTG_OS_EMBED_ERROR_CODES,
  MKTG_OS_EMBED_FRAME_SOURCE,
  MKTG_OS_EMBED_HOST_PARAMS,
  MKTG_OS_EMBED_LEGACY_SUB_MAX_LENGTH,
  MKTG_OS_EMBED_MEMBERSHIP_STATUSES,
  MKTG_OS_EMBED_NON_ASCII_PATTERN,
  MKTG_OS_EMBED_PAGE_ICON_FALLBACK,
  MKTG_OS_EMBED_PAGE_ICONS,
  MKTG_OS_EMBED_SLUG_PATTERN,
  MKTG_OS_EMBED_USERNAME_MAX_LENGTH,
  MKTG_OS_EMBED_USERNAME_PATTERN,
  MKTG_OS_ROUTE_SEGMENT,
  MKTG_OS_SUMMARY_ORIGINS,
} from '../constants/mktg-os-embed.constants';
import type {
  MktgOsEmbedAccessResponse,
  MktgOsEmbedDenialReason,
  MktgOsEmbedDenialScreenKey,
  MktgOsEmbedFrameMessage,
  MktgOsEmbedMembershipStatus,
  MktgOsEmbedNavLink,
  MktgOsEmbedNavNode,
  MktgOsEmbedTicketFailure,
  MktgOsMemberSummaryRequest,
  MktgOsMemberSummaryResult,
} from '../interfaces/mktg-os-embed.interface';

/** Only used to parse root-relative addresses; never appears in a result. */
const PARSE_BASE = 'http://embed.invalid';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** A path inside the embedded app: rooted, and not a protocol-relative address to somewhere else. */
export function isMktgOsEmbedPath(path: unknown): path is string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') && !path.includes('\\');
}

function parseNavLink(value: unknown): MktgOsEmbedNavLink | null {
  if (
    !isRecord(value) ||
    typeof value['label'] !== 'string' ||
    !isMktgOsEmbedPath(value['path']) ||
    value['path'].includes('?') ||
    value['path'].includes('#')
  ) {
    return null;
  }

  if (value['kind'] !== 'bot' && value['kind'] !== 'page') {
    return null;
  }

  const link: MktgOsEmbedNavLink = { kind: value['kind'], label: value['label'], path: value['path'] };
  const badge = value['badge'];
  if (typeof badge === 'number' && Number.isFinite(badge) && badge > 0) {
    link.badge = badge;
  }

  // The app's home is above every other address, so it is never marked on the ones below it.
  if (value['matchSubpaths'] === true && link.path !== '/') {
    link.matchSubpaths = true;
  }

  return link;
}

function parseNavNode(value: unknown): MktgOsEmbedNavNode | null {
  if (isRecord(value) && value['kind'] === 'group') {
    if (typeof value['label'] !== 'string' || !Array.isArray(value['items'])) {
      return null;
    }

    const items = value['items'].map(parseNavLink).filter((item): item is MktgOsEmbedNavLink => item !== null);
    return { kind: 'group', label: value['label'], collapsed: value['collapsed'] === true, items };
  }

  return parseNavLink(value);
}

/**
 * Read a stored or posted value as the embedded app's navigation. Entries that are not exactly the
 * contract are dropped, so what LFX One draws and links to is always a checked label and a checked
 * path inside the embedded app.
 */
export function parseMktgOsEmbedNav(value: unknown): MktgOsEmbedNavNode[] {
  return Array.isArray(value) ? value.map(parseNavNode).filter((node): node is MktgOsEmbedNavNode => node !== null) : [];
}

/** Only the local LF pilot. Never include other foundations or child projects. */
export function isMktgOsMemberPilot(project: string, origin: string): boolean {
  return project === 'tlf' && origin === MKTG_OS_SUMMARY_ORIGINS.tlf;
}

function summaryProject(value: unknown): value is MktgOsMemberSummaryRequest['project'] {
  return typeof value === 'string' && Object.hasOwn(MKTG_OS_SUMMARY_ORIGINS, value);
}

/** The host signs only a complete set of validated counts for the requested scope. */
export function parseMemberSummary(value: unknown, request: MktgOsMemberSummaryRequest): MktgOsMemberSummaryResult {
  if (!isRecord(value) || Array.isArray(value) || Object.keys(value).length !== 10) return { ok: false };
  const { ok, project, days, visibility, activeMemberships, started, ending, created, updated, asOf } = value;
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2147483647;
  if (
    ok !== true ||
    project !== request.project ||
    days !== request.days ||
    visibility !== 'caller' ||
    !count(activeMemberships) ||
    !count(started) ||
    !count(ending) ||
    !count(created) ||
    !count(updated) ||
    Math.max(started, ending, created, updated) > activeMemberships ||
    typeof asOf !== 'string' ||
    asOf.length !== 24 ||
    !Number.isFinite(Date.parse(asOf)) ||
    new Date(asOf).toISOString() !== asOf
  ) {
    return { ok: false };
  }
  return { ok, project: request.project, days: request.days, visibility, activeMemberships, started, ending, created, updated, asOf };
}

/**
 * Read a `postMessage` payload as a message from the embedded Marketing OS app.
 *
 * Anything that is not exactly the contract is `null`: the payload crosses an origin boundary, so
 * every field is checked before LFX One navigates on it or draws it in the sidebar.
 */
export function parseMktgOsEmbedFrameMessage(data: unknown): MktgOsEmbedFrameMessage | null {
  if (!isRecord(data) || data['source'] !== MKTG_OS_EMBED_FRAME_SOURCE) {
    return null;
  }

  if (data['type'] === 'location' && isMktgOsEmbedPath(data['path'])) {
    return { type: 'location', path: data['path'] };
  }

  if (data['type'] === 'nav' && Array.isArray(data['items'])) {
    return { type: 'nav', items: parseMktgOsEmbedNav(data['items']) };
  }

  if (data['type'] === 'lfx-member-summary' || data['type'] === 'lfx-member-engagement') {
    const { project, username, days, challenge } = data;
    if (
      Array.isArray(data) ||
      typeof challenge !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(challenge) ||
      !summaryProject(project) ||
      typeof username !== 'string' ||
      username !== normalizeMktgOsEmbedUsername(username)
    ) {
      return null;
    }
    if (data['type'] === 'lfx-member-engagement') {
      return Object.keys(data).length === 5 ? { type: 'lfx-member-engagement', project, username, challenge } : null;
    }
    if (Object.keys(data).length !== 6 || (days !== 7 && days !== 30 && days !== 90)) {
      return null;
    }
    return { type: 'lfx-member-summary', project, username, days, challenge };
  }

  if (data['type'] === 'lfx-member-search') {
    const { project, username, searchName } = data;
    if (
      typeof project !== 'string' ||
      !MKTG_OS_EMBED_SLUG_PATTERN.test(project) ||
      typeof username !== 'string' ||
      username !== normalizeMktgOsEmbedUsername(username) ||
      typeof searchName !== 'string' ||
      searchName.length > 100 ||
      [...searchName].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
    ) {
      return null;
    }
    return { type: 'lfx-member-search', project, username, searchName: searchName.trim() };
  }

  if (data['type'] === 'ticket-request') {
    return { type: 'ticket-request' };
  }

  if (data['type'] === 'ticket-denied') {
    return { type: 'ticket-denied', reason: isMktgOsEmbedDenialReason(data['reason']) ? data['reason'] : null };
  }

  return null;
}

/** Whether a value is one of the refusal codes an instance gives a session (`MKTG_OS_EMBED_DENIAL_REASONS`). */
export function isMktgOsEmbedDenialReason(value: unknown): value is MktgOsEmbedDenialReason {
  return typeof value === 'string' && (MKTG_OS_EMBED_DENIAL_REASONS as readonly string[]).includes(value);
}

/**
 * Whether a frame refusal reason is final (an admin must fix it, or a ticket-version mismatch that
 * the frame will never retry): only these replace an already-signed-in frame with a refusal screen
 * during a session renewal.
 */
export function isMktgOsEmbedFinalDenialReason(reason: MktgOsEmbedDenialReason | null): boolean {
  return reason === 'not-a-member' || reason === 'removed' || reason === 'no-role' || reason === 'identity-conflict' || reason === 'ticket-version';
}

/**
 * Whether a failed `/ticket` call is clearly transient from its HTTP status alone (rate limit,
 * network/offline, or server 5xx), without needing `/access` to decide.
 */
export function isMktgOsEmbedTransientTicketFailure(failure: MktgOsEmbedTicketFailure): boolean {
  return failure.status === 0 || failure.status === 429 || failure.status >= 500;
}

/**
 * The screen for a refusal the frame reported. The four the foundation's Marketing OS admin can fix
 * have their own; `unavailable` is temporary; every other code (a ticket the instance would not
 * take, an unknown or missing reason) is LFX One's or the deployment's to fix, so the person is
 * told sign-in failed and may try again.
 */
export function mktgOsEmbedDenialScreenKey(reason: MktgOsEmbedDenialReason | null): MktgOsEmbedDenialScreenKey {
  switch (reason) {
    case 'not-a-member':
    case 'removed':
    case 'no-role':
    case 'identity-conflict':
    case 'unavailable':
      return reason;
    default:
      return 'sign-in-failed';
  }
}

/**
 * The screen for LFX One refusing the frame a ticket (`/api/mktg-os-embed/ticket` failed), from
 * the failure and the `/access` answer asked for after it. The 403 never says why, so the answer
 * does: not reachable is `unavailable`, not a member is `not-a-member`, and a member who still got
 * no ticket is `sign-in-failed` (LFX One could not sign one). `null` when the answer names another
 * instance or none: the page then moves to the right one by itself, and there is nothing to show.
 * Impersonating and a rate limit are told by the failure alone.
 */
export function mktgOsEmbedTicketFailureScreen(
  failure: MktgOsEmbedTicketFailure,
  answer: MktgOsEmbedAccessResponse | null,
  frameOrigin: string
): MktgOsEmbedDenialScreenKey | null {
  if (failure.code === MKTG_OS_EMBED_ERROR_CODES.IMPERSONATION_BLOCKED) {
    return 'impersonating';
  }

  if (failure.code === MKTG_OS_EMBED_ERROR_CODES.IDENTITY_REQUIRED) {
    return 'sign-in-failed';
  }

  if (failure.status === 429 || !answer || !answer.reachable) {
    return 'unavailable';
  }

  if (answer.origin !== frameOrigin) {
    return null;
  }

  return answer.member ? 'sign-in-failed' : 'not-a-member';
}

/** Whether a URL hostname is loopback (`localhost`, `*.localhost`, `127.0.0.1`, `[::1]`). */
function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '[::1]';
}

/** Only HTTPS origins and local HTTP fixtures are permitted. */
function httpOrigin(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }

  try {
    const url = new URL(value);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    if (url.protocol === 'https:') {
      return url.origin;
    }
    if (url.protocol === 'http:' && isLoopbackHostname(url.hostname)) {
      return url.origin;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Read `MKTG_OS_EMBED_INSTANCES` (a JSON object of project slug to instance address) as project
 * slug to instance origin. Slugs are lower-cased. An entry whose address is not an `http(s)`
 * address is dropped, and text that is not a JSON object reads as no instances at all, so a typo
 * in the setting leaves a project with no instance and never sends it to an address nobody chose.
 */
export function parseMktgOsEmbedInstances(raw: string | undefined): Record<string, string> {
  if (!raw) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }

  if (!isRecord(parsed) || Array.isArray(parsed)) {
    return {};
  }

  // A collision connects two tenants to one origin or makes a slug ambiguous. Disable the
  // whole bridge in that case so neither tenant can be routed to the wrong instance.
  const instances = new Map<string, string>();
  const origins = new Set<string>();
  for (const [key, address] of Object.entries(parsed)) {
    const slug = key.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
    const origin = httpOrigin(address);
    if (!MKTG_OS_EMBED_SLUG_PATTERN.test(slug) || !origin) continue;
    if (instances.has(slug) || origins.has(origin)) return {};
    instances.set(slug, origin);
    origins.add(origin);
  }
  return Object.fromEntries(instances);
}

/**
 * Whether a project has an embedded Marketing OS instance of its own. Asked of the object's own
 * keys only: a slug that happens to name something every object inherits (`constructor`) has none.
 */
export function hasOwnMktgOsEmbedInstance(instances: Record<string, string>, projectSlug: string | undefined): boolean {
  return !!projectSlug && Object.prototype.hasOwnProperty.call(instances, projectSlug.toLowerCase());
}

/**
 * The origin of the embedded Marketing OS instance that serves a project: the project's own, and
 * `''` when it has none. There is no shared instance to fall back to. An instance holds one
 * project's brand, Bots and work, so a project without one has no embedded Marketing OS.
 */
export function resolveMktgOsEmbedOrigin(instances: Record<string, string>, projectSlug: string | undefined): string {
  if (!projectSlug || !hasOwnMktgOsEmbedInstance(instances, projectSlug)) {
    return '';
  }

  return httpOrigin(instances[projectSlug.toLowerCase()]) ?? '';
}

/**
 * The Marketing OS base of an LFX One address, e.g. `/foundation/mktg-os-agents` for
 * `/foundation/mktg-os-agents/files?project=x`. `null` when the address is not under Marketing OS.
 */
export function mktgOsEmbedBasePath(hostUrl: string): string | null {
  const segments = new URL(hostUrl, PARSE_BASE).pathname.split('/');
  const index = segments.indexOf(MKTG_OS_ROUTE_SEGMENT);
  return index === -1 ? null : segments.slice(0, index + 1).join('/');
}

/**
 * An embedded-app address with LFX One's own query parameters (`MKTG_OS_EMBED_HOST_PARAMS`) left
 * out, so two addresses that differ only by them compare equal. The frame is opened with them, and
 * the embedded app reports its first address still carrying them.
 */
export function normalizeMktgOsEmbedFramePath(framePath: string): string {
  const url = new URL(framePath, PARSE_BASE);
  for (const name of MKTG_OS_EMBED_HOST_PARAMS) {
    url.searchParams.delete(name);
  }

  const query = url.searchParams.toString();
  return `${url.pathname}${query ? `?${query}` : ''}${url.hash}`;
}

/** The embedded app's address for an LFX One address: what lies below the Marketing OS base. */
export function toMktgOsEmbedFramePath(hostUrl: string): string {
  const url = new URL(hostUrl, PARSE_BASE);
  const base = mktgOsEmbedBasePath(hostUrl);
  const path = base === null ? '/' : url.pathname.slice(base.length) || '/';
  return normalizeMktgOsEmbedFramePath(`${path}${url.search}${url.hash}`);
}

/**
 * The LFX One address for an embedded-app address: the Marketing OS base, the embedded path below
 * it, LFX One's own query parameters kept from the current address, and the embedded app's added.
 */
export function toMktgOsEmbedHostUrl(basePath: string, framePath: string, currentHostUrl: string): string {
  const frame = new URL(framePath, PARSE_BASE);
  const current = new URL(currentHostUrl, PARSE_BASE);
  const query = new URLSearchParams();
  for (const name of MKTG_OS_EMBED_HOST_PARAMS) {
    const value = current.searchParams.get(name);
    if (value !== null) {
      query.set(name, value);
    }
  }

  frame.searchParams.forEach((value, name) => {
    if (!MKTG_OS_EMBED_HOST_PARAMS.includes(name)) {
      query.append(name, value);
    }
  });

  const path = frame.pathname === '/' ? '' : frame.pathname;
  const search = query.toString();
  return `${basePath}${path}${search ? `?${search}` : ''}${frame.hash}`;
}

/**
 * Where to re-open Marketing OS when the page on screen is the wrong one for the selected project,
 * `null` when it is the right one or the address is not a Marketing OS address.
 *
 * Which page draws (the framed app or the built-in kit) is decided when the address is matched.
 * Switching project in place rewrites the address without matching it again, so the page of the
 * project that was left stays on screen: the framed app's page for a project with no instance, or
 * the built-in kit for a project that has one. The answer is the Marketing OS address itself, with
 * nothing after it, because an address inside one project's page means nothing in the other.
 */
export function mktgOsEmbedRematchPath(url: string, framedPageOnScreen: boolean, projectHasInstance: boolean): string | null {
  const base = /^\/(?:project|foundation)\/mktg-os-agents(?=[/?#]|$)/.exec(url)?.[0] ?? null;
  return base !== null && framedPageOnScreen !== projectHasInstance ? base : null;
}

/**
 * The sidebar icon for a page the embedded app lists. The app sends the address the person is at for
 * an entry they are inside (`/website-studio/<site>/pages/<id>` for Website Studio), so a page takes
 * the icon of the nearest listed page above it.
 */
export function mktgOsEmbedPageIcon(path: string): string {
  let candidate = path;
  while (candidate.length > 1) {
    const icon = MKTG_OS_EMBED_PAGE_ICONS[candidate];
    if (icon) {
      return icon;
    }

    candidate = candidate.slice(0, candidate.lastIndexOf('/'));
  }

  return MKTG_OS_EMBED_PAGE_ICONS[path] ?? MKTG_OS_EMBED_PAGE_ICON_FALLBACK;
}

/**
 * An LFID username as every ticket's `sub` carries it: trimmed and lower-cased, and only when the
 * result is one an instance accepts (`MKTG_OS_EMBED_USERNAME_PATTERN`, at most
 * `MKTG_OS_EMBED_USERNAME_MAX_LENGTH` characters). `null` for anything else, so no ticket names it.
 *
 * The one parser of usernames, on both sides. Text with any character outside ASCII is refused
 * first (`MKTG_OS_EMBED_NON_ASCII_PATTERN`), so only ASCII spaces are trimmed and only `A` to `Z`
 * are lower-cased.
 */
export function normalizeMktgOsEmbedUsername(value: unknown): string | null {
  if (typeof value !== 'string' || MKTG_OS_EMBED_NON_ASCII_PATTERN.test(value)) {
    return null;
  }

  const username = value.trim().replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return username.length <= MKTG_OS_EMBED_USERNAME_MAX_LENGTH && MKTG_OS_EMBED_USERNAME_PATTERN.test(username) ? username : null;
}

/**
 * The old key (`legacy_sub`) exactly as given, when an instance accepts it: text of 1 to
 * `MKTG_OS_EMBED_LEGACY_SUB_MAX_LENGTH` characters that is not only spaces. Never trimmed or
 * re-cased, because it must equal what version 1 tickets carried byte for byte. `null` otherwise.
 */
export function normalizeMktgOsEmbedLegacySub(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= MKTG_OS_EMBED_LEGACY_SUB_MAX_LENGTH ? value : null;
}

/** Whether a value is one of the statuses an instance's `check-access` answers. */
export function isMktgOsEmbedMembershipStatus(value: unknown): value is MktgOsEmbedMembershipStatus {
  return typeof value === 'string' && (MKTG_OS_EMBED_MEMBERSHIP_STATUSES as readonly string[]).includes(value);
}

/**
 * The status in an instance's `check-access` answer (`{ "status": "active" | "none" | "removed" }`),
 * validating `status` strictly while ignoring unknown keys. Returns `null` for non-JSON, non-objects,
 * missing `status`, or any unknown status value. The caller treats `null` as no access.
 */
export function parseMktgOsEmbedMembershipStatus(body: string): MktgOsEmbedMembershipStatus | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || Array.isArray(parsed) || !Object.prototype.hasOwnProperty.call(parsed, 'status')) {
    return null;
  }

  return isMktgOsEmbedMembershipStatus(parsed['status']) ? parsed['status'] : null;
}

/**
 * A display name cut to at most `maxLength` UTF-16 code units, trimmed, without leaving half of a
 * character that needs two (a lone surrogate) at the end. `''` for anything that is not text.
 */
export function truncateMktgOsEmbedName(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  let cut = trimmed.slice(0, maxLength);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    cut = cut.slice(0, -1);
  }
  return cut.trimEnd();
}

/** Optional display metadata. LFID remains the identity even when a claim is absent. */
export function normalizeMktgOsPlatformEmail(value: unknown): string | null {
  if (typeof value !== 'string' || MKTG_OS_EMBED_NON_ASCII_PATTERN.test(value)) return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || email.endsWith('@lfid.invalid')) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}
