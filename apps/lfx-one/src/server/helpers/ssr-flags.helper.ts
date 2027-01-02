// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DOCS_VARIANT_FLAGS,
  EVENT_REGISTRATION_FLAG,
  GROUPS_REDESIGN_FLAG,
  MEETINGS_REDESIGN_FLAG,
  PROFILE_REDESIGN_FLAG,
  VOTES_REDESIGN_FLAG,
} from '@lfx-one/shared/constants';
import { ServerRequestFlags, User } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';

/** The one context every signed-out visitor is evaluated as: they all get the flag's fallthrough, or none of them do. */
const ANONYMOUS_FLAG_CONTEXT = { key: 'anonymous-meeting-visitor', anonymous: true };

/**
 * Evaluates the flags an SSR render needs before Angular picks a route.
 * @description `/meetings/:id` (and `/meetings/not-found`), the `/project/meetings` and `/foundation/meetings` lists and the
 * public `/projects/:slug/calendar` ask for the meetings redesign; the `/project/groups` and `/foundation/groups` lists and group pages ask for the
 * groups redesign and the `/project/votes` and `/foundation/votes` lists ask for the votes redesign (#6219), for signed-in viewers only; `/profile` and `/account` pages ask for the profile
 * redesign (#6067), for signed-in viewers only, since the flag needs a session. `/events/:slug/register` asks for `event-registration`, which picks the register page's event look (#8130). `/docs/<topic>/**` asks for the flag that gates that
 * topic's article variants (`DOCS_VARIANT_FLAGS`), for signed-in readers only. The public `/u/:username` page needs no
 * flag (#6423). Every other render gets none. A signed-out meetings visitor is evaluated as an anonymous context. `user` must already carry the impersonation override, so the context matches the one
 * `FeatureFlagService` builds in the browser from the same user.
 */
export async function resolveSsrFlags(req: Request, user: User | null): Promise<ServerRequestFlags> {
  // The SSR handler is mounted at `/**`, which leaves `req.path` as `/`; the original URL keeps the route.
  const segments = new URL(req.originalUrl, 'http://ssr').pathname.split('/').filter(Boolean);
  const meetingPage = segments.length === 2 && segments[0] === 'meetings' && segments[1] !== 'create';
  const lensMeetingsList = segments.length === 2 && (segments[0] === 'project' || segments[0] === 'foundation') && segments[1] === 'meetings';
  const lensGroupsList = segments.length === 2 && (segments[0] === 'project' || segments[0] === 'foundation') && segments[1] === 'groups';
  const groupPage = isGroupPage(segments);
  const lensVotesList = segments.length === 2 && (segments[0] === 'project' || segments[0] === 'foundation') && segments[1] === 'votes';
  const publicCalendar = segments.length === 3 && segments[0] === 'projects' && segments[2] === 'calendar';
  if (segments[0] === 'docs') {
    // Signed-out readers, crawlers and Intercom always get an article's main text.
    const topic = docsTopic(segments[1]);
    const gate = DOCS_VARIANT_FLAGS.find((entry) => entry.topic === topic);
    return gate && user ? { [gate.serverFlag]: await evaluateForUser(req, user, gate.flag) } : {};
  }
  if (segments[0] === 'profile' || segments[0] === 'account') {
    return { profileRedesign: user ? await evaluateForUser(req, user, PROFILE_REDESIGN_FLAG) : false };
  }
  if (segments.length === 3 && segments[0] === 'events' && segments[2] === 'register') {
    // The same context the registration BFF enforces the flag with (username only), so the look is never picked for a viewer it would refuse.
    return { eventRegisterLook: user ? await LaunchDarklyServerService.getInstance().isFlagEnabled(req, EVENT_REGISTRATION_FLAG, false) : false };
  }
  if (lensGroupsList || groupPage) {
    return { groupsRedesign: user ? await evaluateForUser(req, user, GROUPS_REDESIGN_FLAG) : false };
  }
  if (lensVotesList) {
    return { votesRedesign: user ? await evaluateForUser(req, user, VOTES_REDESIGN_FLAG) : false };
  }
  if (!meetingPage && !lensMeetingsList && !publicCalendar) {
    return {};
  }
  if (!user) {
    return { meetingsRedesign: await LaunchDarklyServerService.getInstance().isFlagEnabled(req, MEETINGS_REDESIGN_FLAG, false, ANONYMOUS_FLAG_CONTEXT) };
  }
  return { meetingsRedesign: await evaluateForUser(req, user, MEETINGS_REDESIGN_FLAG) };
}

/** A docs URL's topic segment as the router reads it: decoded, without matrix params, lower-cased. */
function docsTopic(segment: string | undefined): string {
  try {
    return decodeURIComponent((segment ?? '').split(';')[0]).toLowerCase();
  } catch {
    return '';
  }
}

/** `/groups/:id`, `/project/groups/:id` or `/foundation/groups/:id`; not the create page. */
function isGroupPage(segments: string[]): boolean {
  const lensPrefix = segments.length === 3 && (segments[0] === 'project' || segments[0] === 'foundation');
  const groups = lensPrefix ? segments.slice(1) : segments;
  return groups.length === 2 && groups[0] === 'groups' && groups[1] !== 'create';
}

/** A flag for a signed-in viewer, keyed as the browser keys them; `false` when the user has no username. */
async function evaluateForUser(req: Request, user: User, flag: string): Promise<boolean> {
  const key = user.preferred_username || user.username || user['https://sso.linuxfoundation.org/claims/username'];
  if (!key) {
    return false;
  }
  return LaunchDarklyServerService.getInstance().isFlagEnabled(req, flag, false, { key, name: user.name || '', email: user.email || '' });
}
