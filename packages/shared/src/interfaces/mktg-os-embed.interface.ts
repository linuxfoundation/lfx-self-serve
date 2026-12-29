// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MKTG_OS_EMBED_DENIAL_REASONS,
  MKTG_OS_EMBED_DENIAL_SCREENS,
  MKTG_OS_EMBED_MEMBERSHIP_STATUSES,
  MKTG_OS_EMBED_TICKET_USES,
  MKTG_OS_SUMMARY_ORIGINS,
} from '../constants/mktg-os-embed.constants';

/**
 * What LFX One and the embedded Marketing OS app say to each other over `postMessage`.
 *
 * The embedded app reports where it is and what its navigation holds; LFX One draws that navigation
 * in its own sidebar and tells the app where to go. The string values are the embedded app's
 * contract (`MKTG_OS_EMBED_FRAME_SOURCE` / `MKTG_OS_EMBED_HOST_SOURCE`).
 */

/**
 * One address in the embedded app's navigation. Every entry is an address, so LFX One can link to
 * it from any of its own pages. `badge` is a count worth a glance, such as unread conversations.
 */
export interface MktgOsEmbedNavLink {
  kind: 'bot' | 'page';
  label: string;
  path: string;
  badge?: number;
  /** The link stays marked as current on every address below its own, not only on `path` itself. */
  matchSubpaths?: boolean;
}

/** A named run of links LFX One may fold away. `collapsed` is how it starts. */
export interface MktgOsEmbedNavGroup {
  kind: 'group';
  label: string;
  collapsed: boolean;
  items: MktgOsEmbedNavLink[];
}

export type MktgOsEmbedNavNode = MktgOsEmbedNavLink | MktgOsEmbedNavGroup;

/** Frame to host: the embedded app moved to `path` (path, query and fragment). */
export interface MktgOsEmbedLocationMessage {
  type: 'location';
  path: string;
}

/** Frame to host: what the embedded app's navigation holds. */
export interface MktgOsEmbedNavMessage {
  type: 'nav';
  items: MktgOsEmbedNavNode[];
}

/**
 * Frame to host: the embedded app needs to know who is signed in to LFX One. Sent on every load of
 * the frame; LFX One answers with a `ticket` or a `ticket-denied`.
 */
export interface MktgOsEmbedTicketRequestMessage {
  type: 'ticket-request';
}

/** Why the instance refused the session a ticket asked for; see `MKTG_OS_EMBED_DENIAL_REASONS`. */
export type MktgOsEmbedDenialReason = (typeof MKTG_OS_EMBED_DENIAL_REASONS)[number];

/**
 * Frame to host: the instance refused the session LFX One's ticket asked for, and why. `reason` is
 * `null` when the frame sent none, or one LFX One does not know. LFX One draws the matching screen
 * in place of the frame and asks `/access` again, so a person who is no longer a member loses
 * Marketing OS from the sidebar. Only ever a hint for what to draw: whether the person gets in is
 * decided by the instance, and the sidebar by LFX One's server.
 */
export interface MktgOsEmbedFrameTicketDeniedMessage {
  type: 'ticket-denied';
  reason: MktgOsEmbedDenialReason | null;
}

export interface MktgOsMemberSummaryRequest {
  type: 'lfx-member-summary';
  challenge: string;
  project: keyof typeof MKTG_OS_SUMMARY_ORIGINS;
  username: string;
  days: 7 | 30 | 90;
}

export interface MktgOsMemberSummary {
  ok: true;
  project: MktgOsMemberSummaryRequest['project'];
  days: MktgOsMemberSummaryRequest['days'];
  visibility: 'caller';
  activeMemberships: number;
  started: number;
  ending: number;
  created: number;
  updated: number;
  asOf: string;
}

export interface MktgOsEngagementRequest extends Omit<MktgOsMemberSummaryRequest, 'days' | 'type'> {
  type: 'lfx-member-engagement';
}

export interface MktgOsMemberEngagement {
  ok: true;
  project: MktgOsMemberSummaryRequest['project'];
  visibility: 'staff';
  month: string;
  activeCompanies: number;
  engagedCompanies: number;
  inactiveCompanies: number;
  asOf: string;
}

export type MktgOsDashboardRequest = MktgOsMemberSummaryRequest | MktgOsEngagementRequest;
export type MktgOsDashboardProof = { ok: true; ticket: string } | { ok: false };
export type MktgOsMemberSummaryResult = MktgOsMemberSummary | { ok: false };

export interface MktgOsMemberSearch {
  type: 'lfx-member-search';
  project: string;
  username: string;
  searchName: string;
}

export type MktgOsMemberResult = { ok: false } | { ok: true; companies: { name: string; tier?: string }[]; hasMore: boolean };

export type MktgOsEmbedFrameMessage =
  | MktgOsDashboardRequest
  | MktgOsMemberSearch
  | MktgOsEmbedLocationMessage
  | MktgOsEmbedNavMessage
  | MktgOsEmbedTicketRequestMessage
  | MktgOsEmbedFrameTicketDeniedMessage;

/** Which screen the Marketing OS page draws in place of the frame; see `MKTG_OS_EMBED_DENIAL_SCREENS`. */
export type MktgOsEmbedDenialScreenKey = keyof typeof MKTG_OS_EMBED_DENIAL_SCREENS;

/** One of the screens in `MKTG_OS_EMBED_DENIAL_SCREENS`. */
export interface MktgOsEmbedDenialScreen {
  /** The Font Awesome classes of the screen's icon. */
  icon: string;
  title: string;
  message: string;
  /** `contact-admin`: only the foundation's Marketing OS admin can fix it. `retry`: offer to try again. `none`: nothing to offer. */
  action: 'contact-admin' | 'retry' | 'none';
}

/**
 * A refusal the Marketing OS page is showing, for one project and one instance: it is not shown for
 * another, so a project switch never carries it over.
 */
export interface MktgOsEmbedDenial {
  slug: string;
  origin: string;
  screen: MktgOsEmbedDenialScreenKey;
}

/** Why `GET /api/mktg-os-embed/ticket` gave no ticket, as the browser saw it: the HTTP status (`0` when no answer came) and the error `code`. */
export interface MktgOsEmbedTicketFailure {
  status: number;
  code: string | null;
}

/** Host to frame: go to `path`. */
export interface MktgOsEmbedNavigateMessage {
  type: 'navigate';
  path: string;
}

/** Host to frame: the sign-in ticket the embedded app exchanges for its own session. */
export interface MktgOsEmbedTicketMessage {
  type: 'ticket';
  ticket: string;
}

/**
 * Host to frame: LFX One will not vouch for this person here (no access, or the check failed).
 * `reason: 'unavailable'` is sent on a transient renewal failure for a frame that already signed in,
 * so the embedded app keeps its session and retries on its own back-off instead of tearing down.
 */
export interface MktgOsEmbedTicketDeniedMessage {
  type: 'ticket-denied';
  reason?: MktgOsEmbedDenialReason;
}

export type MktgOsEmbedHostMessage = MktgOsEmbedNavigateMessage | MktgOsEmbedTicketMessage | MktgOsEmbedTicketDeniedMessage;

/**
 * The foundation whose embedded instance serves a project: the project itself when
 * `MKTG_OS_EMBED_INSTANCES` lists it, otherwise its nearest listed ancestor.
 */
export interface MktgOsEmbedOrg {
  /** The listed project slug, lower-cased as `MKTG_OS_EMBED_INSTANCES` keys are. */
  slug: string;
  /** The origin of the instance configured for that project slug. */
  origin: string;
}

/**
 * `GET /api/mktg-os-embed/access`: which instance serves a project, and whether the caller is one of
 * its members. `org` and `origin` are `null` when no instance is explicitly listed for the project
 * in `MKTG_OS_EMBED_INSTANCES`, or when the caller cannot access the LFX project (no parent or
 * foundation lookup is performed).
 *
 * `member` is `true` only when the instance itself says the caller is an active member. Every other
 * case is `false`: not a member there, removed, the instance down or slow, impersonating, no LFID
 * username. What a member may do inside the frame is the instance's to decide.
 */
export interface MktgOsEmbedAccessResponse {
  member: boolean;
  /**
   * `false` when the instance could not be asked or gave no answer (down, slow, refusing, answering
   * nonsense), always with `member: false`. The browser does not keep such an answer: it asks again
   * at the next navigation, and the page says Marketing OS is temporarily unavailable rather than
   * that the person has no access. `true` otherwise, including when no instance serves the project.
   */
  reachable: boolean;
  /** The listed project slug whose instance serves the project. */
  org: string | null;
  /** That instance's origin. */
  origin: string | null;
}

/** `GET /api/mktg-os-embed/ticket`: a short-lived signed statement of who the caller is. */
export interface MktgOsEmbedTicketResponse {
  ticket: string;
  /** ISO 8601 instant after which the embedded app refuses the ticket. */
  expiresAt: string;
  /**
   * The origin of the one instance the ticket is signed for (its `aud`), as the server found it when
   * signing. The page posts the ticket only to a frame of exactly this origin.
   */
  audience: string;
}

/** A kind of ticket an instance takes from LFX One (`use`); see `MKTG_OS_EMBED_TICKET_USES`. */
export type MktgOsEmbedTicketUse = (typeof MKTG_OS_EMBED_TICKET_USES)[number];

/** A value LFX One signs into a ticket claim. `undefined` leaves the claim out. */
export type MktgOsEmbedTicketClaimValue = string | number | boolean | null | undefined;

/**
 * The claims a caller asks LFX One to sign into a version 2 ticket. The signer adds `ver`, `use`,
 * `iss`, `aud`, `jti`, `iat` and `exp` itself, and a claim of the same name here is never signed.
 */
export interface MktgOsEmbedTicketClaims {
  /** The LFID username of the signed-in person, normalized and validated before signing. */
  sub: string;
  /** The original OIDC subject for the same session. */
  legacy_sub: string;
  /** The signer allowlists only display, identity and project claims. */
  [claim: string]: MktgOsEmbedTicketClaimValue;
}

/** A ticket LFX One signed, for one instance. */
export interface MktgOsEmbedSignedTicket {
  /** The compact JWS. */
  ticket: string;
  /** The instance origin it is signed for (`aud`). */
  audience: string;
  jti: string;
  /** Seconds since the epoch. */
  iat: number;
  exp: number;
}

/**
 * Why LFX One signed nothing: no signing key; an audience that is not a configured instance; no
 * valid LFID username; no valid old key; or a non-ASCII / invalid email claim.
 */
export type MktgOsEmbedTicketRefusal = 'no-key' | 'audience' | 'username' | 'legacy-sub' | 'email';

/** What signing a ticket gives: the ticket, or why there is none. */
export type MktgOsEmbedTicketResult = ({ ok: true } & MktgOsEmbedSignedTicket) | { ok: false; reason: MktgOsEmbedTicketRefusal };

/**
 * The person signed in to LFX One, as every ticket names them. Built only for a session that is not
 * impersonating, so it is always the real person.
 */
export interface MktgOsEmbedPerson {
  /** Their LFID username, trimmed and lower-cased: `sub`. */
  username: string;
  /** Their LFX session's OIDC `sub`, exactly as version 1 tickets carried it: `legacy_sub`. */
  legacySub: string;
  /** Their email, only when the sign-in provider verified an ASCII address; otherwise `null` (dropped on non-ASCII) and left out of sign-in tickets. */
  email: string | null;
  /** Their display name, or their username when the session has none. */
  name: string;
}

/** One instance's answer about a person (`check-access`); see `MKTG_OS_EMBED_MEMBERSHIP_STATUSES`. */
export type MktgOsEmbedMembershipStatus = (typeof MKTG_OS_EMBED_MEMBERSHIP_STATUSES)[number];

/** A membership answer, or `unavailable` when there is none (any failure). Only `active` is let in. */
export type MktgOsEmbedMembershipAnswer = MktgOsEmbedMembershipStatus | 'unavailable';

/** What an `OrgMembershipProvider` is asked: is this person a member of this foundation's instance? */
export interface MktgOsEmbedMembershipQuery {
  org: MktgOsEmbedOrg;
  person: MktgOsEmbedPerson;
  /** The project the person selected, which may sit below the foundation. */
  project: string;
}

/** What `checkSameOriginJsonWrite` is given about one state-changing request: its headers, and LFX One's own origin. */
export interface SameOriginJsonWriteInput {
  contentType: string | null | undefined;
  origin: string | null | undefined;
  secFetchSite: string | null | undefined;
  /** LFX One's own origin (`PCC_BASE_URL`); `null` refuses everything. */
  siteOrigin: string | null;
}

/** Whether a state-changing request may run (`allowed`), and which of the two tests it passed, for the refusal's log line. */
export interface SameOriginJsonWriteCheck {
  allowed: boolean;
  /** `Content-Type` is `application/json`. */
  json: boolean;
  /** `Sec-Fetch-Site: same-origin` (or, without that header, `Origin` is LFX One's own). */
  sameOrigin: boolean;
  /** `Origin` was sent and is LFX One's own. */
  originMatches: boolean;
}

export interface MktgOsInstanceCallOptions {
  /** The longest the whole exchange, answer and body, may take. */
  timeoutMs: number;
  /** The most bytes of body read; a longer body is cancelled, not read. */
  maxBytes: number;
}

/**
 * How one server-to-server call to an instance ended (`postMktgOsInstanceTicket`). `answered`: the
 * instance answered, with `status` and `body`. `oversized`: it answered with a body over the call's
 * byte cap, which was not read. Otherwise why it did not: nothing was sent (`cannot-sign`), or no
 * answer came in time (`timeout`) or at all (`network`).
 */
export interface MktgOsInstanceCallResult {
  outcome: 'answered' | 'oversized' | 'timeout' | 'network' | 'cannot-sign';
  /** The HTTP status, `0` when no answer came. */
  status: number;
  /** The body, never more than the call's byte cap; `''` unless `answered`. */
  body: string;
  /** What went wrong, for the log, on `timeout` and `network`. */
  error?: unknown;
}
