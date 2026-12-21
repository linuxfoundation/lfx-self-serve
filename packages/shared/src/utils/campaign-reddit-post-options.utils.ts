// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_REDDIT_OBJECTIVE,
  DEFAULT_REDDIT_POST_OPTIONS,
  REDDIT_ATTRIBUTION_WINDOWS,
  REDDIT_DISPLAY_URL_MAX_LENGTH,
  REDDIT_OBJECTIVE_LABELS,
  REDDIT_TRAFFIC_GOALS,
} from '../constants/campaign.constants';
import type {
  RedditAttributionWindow,
  RedditConfigRefusal,
  RedditCreateConfigCapabilities,
  RedditPostOptionsCapabilities,
  RedditPostOptionsContext,
  RedditPostOptionsDraft,
  RedditPostOptionsField,
  RedditPostOptionsOffered,
  RedditTrafficGoal,
} from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';

/**
 * The Reddit post options on create (#7477): comments on the authored post (`redditConfig.allowComments`), the display URL
 * shown in place of the destination (`displayUrl`) and the conversions attribution window (`attributionWindow`); and the
 * traffic objective's optimization goal (`trafficGoal`, #7560). Held to campaign-service's `checkRedditAllowComments`,
 * `checkRedditDisplayURL`, `checkRedditAttributionWindow` and `checkRedditTrafficGoal`
 * (`internal/dispatch/reddit_allow_comments.go`, `reddit_display_url.go`, `reddit_attribution_window.go`,
 * `reddit_traffic_goal.go`, #853, #859, #855, #942), so a create campaign-service would refuse is refused here first.
 * Messages never echo a caller value.
 */

const WINDOW_LIST = REDDIT_ATTRIBUTION_WINDOWS.join(', ');
const GOAL_LIST = REDDIT_TRAFFIC_GOALS.join(', ');

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A different spelling of `key` in `config`: campaign-service decodes keys ignoring case, Unicode folds included. */
function hasCaseVariant(config: Record<string, unknown>, key: string): boolean {
  return Object.keys(config).some((other) => other !== key && foldKey(other) === foldKey(key));
}

/** A `postUrl` campaign-service reads as set, under any spelling it decodes: text that is not blank. */
function hasPostUrl(config: Record<string, unknown>): boolean {
  return Object.entries(config).some(([key, value]) => foldKey(key) === foldKey('postUrl') && typeof value === 'string' && goTrimSpace(value) !== '');
}

function isAttributionWindow(value: string): value is RedditAttributionWindow {
  return (REDDIT_ATTRIBUTION_WINDOWS as readonly string[]).includes(value);
}

function isTrafficGoal(value: string): value is RedditTrafficGoal {
  return (REDDIT_TRAFFIC_GOALS as readonly string[]).includes(value);
}

/** The objective a create resolves to, as campaign-service reads it: blank is the default; `null` when it is not one it knows. */
function resolvedObjective(config: Record<string, unknown>): string | null {
  const objective = config['objective'] ?? '';
  const resolved = objective === '' ? DEFAULT_REDDIT_OBJECTIVE : objective;
  return typeof resolved === 'string' && Object.hasOwn(REDDIT_OBJECTIVE_LABELS, resolved) ? resolved : null;
}

/** The host a display URL is matched on, as campaign-service's `bareHost` reads it: lower case, without `www.`. */
function bareHost(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

function parsedUrl(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

/**
 * Whether Go's `url.Parse` reads `display` as an http(s) URL with a host and no user info, where `new URL` is more
 * lenient: it also takes `http:host`, `https:\\host`, `https:///host`, `https://@host` and a bad `%` escape in the
 * path or fragment, all of which campaign-service refuses. A query's `%` is left alone, as Go leaves it.
 */
function goReadsHttpUrl(display: string): boolean {
  if (/[\u0000-\u001f\u007f]/.test(display)) return false;
  const match = /^https?:\/\/([^/?#]*)([^?#]*)(?:\?[^#]*)?(?:#(.*))?$/i.exec(display);
  if (match === null) return false;
  const [, authority, path, fragment = ''] = match;
  if (!/^[\w\-.~!$&'()*+,;=:[\]<>"\u0080-\uffff]+$/.test(authority)) return false;
  const badEscape = /%(?![0-9a-f]{2})/i;
  return !badEscape.test(path) && !badEscape.test(fragment);
}

/**
 * Why a display URL's own shape is refused, or `null`, as campaign-service's `ValidateDisplayURL` checks it with no
 * destination: at most `REDDIT_DISPLAY_URL_MAX_LENGTH` characters, absolute, `http` or `https`, with no user name or
 * password. The value is trimmed first, as campaign-service trims it.
 */
export function redditDisplayUrlShapeRefusal(value: string): string | null {
  const display = goTrimSpace(value);
  if ([...display].length > REDDIT_DISPLAY_URL_MAX_LENGTH) return `The display URL is longer than ${REDDIT_DISPLAY_URL_MAX_LENGTH} characters.`;
  const url = parsedUrl(display);
  if (url === null || url.hostname === '') return 'The display URL must be a full web address, such as https://events.example.org.';
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'The display URL must start with http:// or https://.';
  if (/^https?:\/\/[^/?#]*@/i.test(display)) return 'The display URL must not contain a user name or password.';
  if (!goReadsHttpUrl(display)) return 'The display URL must be a full web address, such as https://events.example.org.';
  return null;
}

/**
 * Whether `display` is on `destination`'s domain, as campaign-service's `checkRedditDisplayURLDomain` requires before it
 * creates anything (www. aside, any case). A destination with no readable host is not matched against: its own check
 * refuses it.
 */
export function redditDisplayUrlOnDestinationDomain(display: string, destination: string): boolean {
  const destinationHost = goHostname(goTrimSpace(destination));
  if (destinationHost === '') return true;
  return bareHost(goHostname(goTrimSpace(display))) === bareHost(destinationHost);
}

/**
 * The host as Go's `url.Parse(raw).Hostname()` spells it: the authority's text without user info, port or IPv6
 * brackets, and never converted to punycode as `new URL` converts it; `''` when there is no authority.
 */
function goHostname(raw: string): string {
  const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(raw)?.[1] ?? '';
  const host = authority.slice(authority.lastIndexOf('@') + 1);
  if (host.startsWith('[')) return host.slice(1, host.indexOf(']') === -1 ? undefined : host.indexOf(']'));
  const colon = host.lastIndexOf(':');
  return colon === -1 ? host : host.slice(0, colon);
}

function allowCommentsRefusalOf(config: Record<string, unknown>, enabled: boolean): RedditConfigRefusal | null {
  const field = 'redditConfig.allowComments';
  if (hasCaseVariant(config, 'allowComments')) return { field, message: 'Send comments as "allowComments", spelled exactly.' };
  const value = config['allowComments'];
  // null reads as absent, as campaign-service decodes it.
  if (value === undefined || value === null) return null;
  if (typeof value !== 'boolean') return { field, message: 'Comments must be true or false.' };
  if (!enabled) return { field, message: 'Reddit post comments are not enabled on this deployment. Reload the page and create again.' };
  if (hasPostUrl(config)) return { field, message: 'Comments apply only to a post LFX authors. Leave them out with an existing post.' };
  return null;
}

function displayUrlRefusalOf(config: Record<string, unknown>, enabled: boolean): RedditConfigRefusal | null {
  const field = 'redditConfig.displayUrl';
  if (hasCaseVariant(config, 'displayUrl')) return { field, message: 'Send the display URL as "displayUrl", spelled exactly.' };
  if (!('displayUrl' in config)) return null;
  const value = config['displayUrl'];
  if (typeof value !== 'string') return { field, message: 'The display URL must be text. Omit it to show the destination URL.' };
  if (goTrimSpace(value) === '') return { field, message: 'An empty display URL is refused. Omit it to show the destination URL.' };
  if (!enabled) return { field, message: 'Reddit display URLs are not enabled on this deployment. Reload the page and create again.' };
  if (hasPostUrl(config)) return { field, message: 'A display URL applies only to a post LFX authors. Leave it out with an existing post.' };
  const shape = redditDisplayUrlShapeRefusal(value);
  return shape === null ? null : { field, message: shape };
}

function attributionWindowRefusalOf(config: Record<string, unknown>, enabled: boolean): RedditConfigRefusal | null {
  const field = 'redditConfig.attributionWindow';
  if (hasCaseVariant(config, 'attributionWindow')) return { field, message: 'Send the attribution window as "attributionWindow", spelled exactly.' };
  if (!('attributionWindow' in config)) return null;
  const value = config['attributionWindow'];
  if (typeof value !== 'string') return { field, message: `The attribution window must be text, one of ${WINDOW_LIST}.` };
  if (goTrimSpace(value) === '') return { field, message: 'An empty attribution window is refused. Omit it for the default.' };
  if (!enabled) return { field, message: 'Reddit attribution windows are not enabled on this deployment. Reload the page and create again.' };
  if (!isAttributionWindow(goTrimSpace(value).toUpperCase())) return { field, message: `The attribution window must be one of ${WINDOW_LIST}.` };
  // A case variant of "objective" is the objective campaign-service checks the window against.
  if (hasCaseVariant(config, 'objective')) return { field, message: 'Send the objective as "objective", spelled exactly, with an attribution window.' };
  if (resolvedObjective(config) !== 'conversions') {
    return { field, message: 'The attribution window applies to the conversions objective only. Omit it, or choose the conversions objective.' };
  }
  return null;
}

function trafficGoalRefusalOf(config: Record<string, unknown>, enabled: boolean): RedditConfigRefusal | null {
  const field = 'redditConfig.trafficGoal';
  if (hasCaseVariant(config, 'trafficGoal')) return { field, message: 'Send the traffic goal as "trafficGoal", spelled exactly.' };
  if (!('trafficGoal' in config)) return null;
  const value = config['trafficGoal'];
  if (typeof value !== 'string') return { field, message: `The traffic goal must be text, one of ${GOAL_LIST}.` };
  if (goTrimSpace(value) === '') return { field, message: 'An empty traffic goal is refused. Omit it for the default, CLICKS.' };
  if (!enabled) return { field, message: 'Reddit traffic goals are not enabled on this deployment. Reload the page and create again.' };
  if (!isTrafficGoal(goTrimSpace(value).toUpperCase())) return { field, message: `The traffic goal must be one of ${GOAL_LIST}.` };
  // A case variant of "objective" is the objective campaign-service checks the goal against.
  if (hasCaseVariant(config, 'objective')) return { field, message: 'Send the objective as "objective", spelled exactly, with a traffic goal.' };
  if (resolvedObjective(config) !== 'traffic') {
    return { field, message: 'The traffic goal applies to the traffic objective only. Omit it, or choose the traffic objective.' };
  }
  return null;
}

/**
 * Why the create route refuses `raw`'s comments, display URL, attribution window or traffic goal, or `null`. Typed runtime
 * checks, since the route forwards `redditConfig` as it comes. Each field: a case variant of its key; a wrong type or a
 * blank value (`allowComments: null` reads as absent, as campaign-service decodes it); the field while this deployment
 * cannot send it, refused, never dropped; then its rules (comments and the display URL never beside a `postUrl`, the URL's
 * shape, the window's value and the conversions objective, the goal's value and the traffic objective). Absent, nothing
 * is checked.
 */
export function redditPostOptionsRefusal(
  raw: unknown,
  can: Pick<RedditCreateConfigCapabilities, 'allowComments' | 'displayUrl' | 'attributionWindow' | 'trafficGoal'>
): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return null;
  return (
    allowCommentsRefusalOf(config, can.allowComments) ??
    displayUrlRefusalOf(config, can.displayUrl) ??
    attributionWindowRefusalOf(config, can.attributionWindow) ??
    trafficGoalRefusalOf(config, can.trafficGoal)
  );
}

/** {@link redditPostOptionsRefusal}'s comments check alone, for the create route, which runs it where campaign-service does. */
export function redditAllowCommentsRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  return config ? allowCommentsRefusalOf(config, enabled) : null;
}

/** {@link redditPostOptionsRefusal}'s display URL check alone, for the create route, which runs it where campaign-service does. */
export function redditDisplayUrlRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  return config ? displayUrlRefusalOf(config, enabled) : null;
}

/** {@link redditPostOptionsRefusal}'s attribution window check alone, for the create route, which runs it where campaign-service does. */
export function redditAttributionWindowRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  return config ? attributionWindowRefusalOf(config, enabled) : null;
}

/** {@link redditPostOptionsRefusal}'s traffic goal check alone (#7560), for the create route, which runs it where campaign-service does. */
export function redditTrafficGoalRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  return config ? trafficGoalRefusalOf(config, enabled) : null;
}

/**
 * Which post options the Implement tab offers: each on its explicit yes; comments and the display URL only for an authored
 * post, the window only for conversions, the traffic goal only for traffic.
 */
export function redditPostOptionsOffered(can: RedditPostOptionsCapabilities, context: RedditPostOptionsContext): RedditPostOptionsOffered {
  const authored = goTrimSpace(context.postUrl) === '';
  return {
    allowComments: can.allowComments === true && authored,
    displayUrl: can.displayUrl === true && authored,
    attributionWindow: can.attributionWindow === true && context.objective === 'conversions',
    trafficGoal: can.trafficGoal === true && context.objective === 'traffic',
  };
}

/** The `redditConfig` keys a create sends: each offered and other than its default (an absent key is the default). */
export function redditPostOptionsField(
  draft: RedditPostOptionsDraft,
  can: RedditPostOptionsCapabilities,
  context: RedditPostOptionsContext
): RedditPostOptionsField {
  const offered = redditPostOptionsOffered(can, context);
  const displayUrl = goTrimSpace(draft.displayUrl);
  return {
    ...(offered.allowComments && draft.allowComments ? { allowComments: true } : {}),
    ...(offered.displayUrl && displayUrl !== '' ? { displayUrl } : {}),
    ...(offered.attributionWindow && draft.attributionWindow !== DEFAULT_REDDIT_POST_OPTIONS.attributionWindow
      ? { attributionWindow: draft.attributionWindow }
      : {}),
    // Only a picked goal other than the default (CLICKS, which an absent key keeps), and only where it is offered (#7560).
    ...(offered.trafficGoal && draft.trafficGoal !== DEFAULT_REDDIT_POST_OPTIONS.trafficGoal ? { trafficGoal: draft.trafficGoal } : {}),
  };
}

/**
 * Why Create is held for the post options, or `null`: a display URL that would be sent but whose shape campaign-service
 * refuses, or that is off the registration URL's domain, which fails the job before anything is created.
 */
export function redditPostOptionsDraftRefusal(
  draft: RedditPostOptionsDraft,
  can: RedditPostOptionsCapabilities,
  context: RedditPostOptionsContext & { registrationUrl: string }
): string | null {
  const { displayUrl } = redditPostOptionsField(draft, can, context);
  if (displayUrl === undefined) return null;
  const shape = redditDisplayUrlShapeRefusal(displayUrl);
  if (shape !== null) return shape;
  if (!redditDisplayUrlOnDestinationDomain(displayUrl, context.registrationUrl)) return "The display URL must be on the registration URL's domain.";
  return null;
}

/** Whether the draft carries the post options: only once one differs from its default, so a draft that never used them is unchanged. */
export function redditPostOptionsHeld(draft: RedditPostOptionsDraft): boolean {
  return (
    draft.allowComments !== DEFAULT_REDDIT_POST_OPTIONS.allowComments ||
    draft.displayUrl !== DEFAULT_REDDIT_POST_OPTIONS.displayUrl ||
    draft.attributionWindow !== DEFAULT_REDDIT_POST_OPTIONS.attributionWindow ||
    draft.trafficGoal !== DEFAULT_REDDIT_POST_OPTIONS.trafficGoal
  );
}

/** A stored draft value as the controls hold it, each unreadable field at its default; `undefined` when it is not an object. */
export function redditPostOptionsFromDraft(value: unknown): RedditPostOptionsDraft | undefined {
  const stored = plainRecord(value);
  if (!stored) return undefined;
  const window = stored['attributionWindow'];
  const goal = stored['trafficGoal'];
  return {
    allowComments: stored['allowComments'] === true,
    displayUrl: typeof stored['displayUrl'] === 'string' ? stored['displayUrl'] : DEFAULT_REDDIT_POST_OPTIONS.displayUrl,
    attributionWindow: typeof window === 'string' && isAttributionWindow(window) ? window : DEFAULT_REDDIT_POST_OPTIONS.attributionWindow,
    trafficGoal: typeof goal === 'string' && isTrafficGoal(goal) ? goal : DEFAULT_REDDIT_POST_OPTIONS.trafficGoal,
  };
}
