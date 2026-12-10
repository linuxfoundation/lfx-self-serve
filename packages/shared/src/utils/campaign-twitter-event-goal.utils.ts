// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TWITTER_GOAL_WEBSITE_CONVERSIONS, TWITTER_WEB_EVENT_TAG_PATTERN } from '../constants/campaign.constants';
import type {
  CampaignImplementationDraft,
  TwitterEventClicksNoteInput,
  TwitterEventGoalInput,
  TwitterGoal,
  TwitterWebsiteConversionsDeployment,
  TwitterWebsiteConversionsState,
} from '../interfaces/campaign.interface';

/**
 * X's events default (#7021): an events brief's X campaign optimizes for website conversions, against the LF X
 * account's web event tag, instead of the website clicks campaign-service applies when no `goal` is sent. LinkedIn's
 * events default is #6881's, Meta's #6976's.
 *
 * The tag is ONE server config value (`CAMPAIGN_TWITTER_WEB_EVENT_TAG`), filled in by the BFF: the browser only asks
 * for the goal, and never names the tag.
 */

/**
 * The web event tag id as campaign-service takes it (`twitter.NormalizeConversionGoal`): trimmed, lower-cased, 1-32
 * ASCII letters or digits. `null` for anything else, an unset value included, so a malformed config value reads as no
 * tag rather than a create campaign-service would refuse.
 */
export function normalizeTwitterWebEventTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const tag = raw.trim().toLowerCase();
  return TWITTER_WEB_EVENT_TAG_PATTERN.test(tag) ? tag : null;
}

/**
 * Whether this deployment can send X website conversions: `off` while X create is closed or the capability flag is off
 * (campaign-service refuses a `goal` with its `TWITTER_WEBSITE_CONVERSIONS_ENABLED` off), `no-tag` while no valid web
 * event tag is configured, and `on` otherwise.
 */
export function twitterWebsiteConversionsDeployment(flagOn: boolean, tag: string | null): TwitterWebsiteConversionsDeployment {
  if (!flagOn) return 'off';
  return tag === null ? 'no-tag' : 'on';
}

/**
 * The per-caller answer the Implement tab reads: the deployment's, narrowed on `on` by the caller's
 * `global_marketing_ops` on the project, the relation campaign-service checks before it accepts a
 * `primaryWebEventTag` (the tag belongs to the shared LF X account).
 */
export function twitterWebsiteConversionsForCaller(
  deployment: TwitterWebsiteConversionsDeployment,
  access: 'granted' | 'denied' | 'unverified'
): TwitterWebsiteConversionsState {
  if (deployment !== 'on') return deployment;
  if (access === 'granted') return 'on';
  return access === 'denied' ? 'restricted' : 'unverified';
}

/**
 * The goal an events brief's seed holds the X campaign on, or `null` where it does not decide: only while the seed is
 * pending (the operator has not chosen), only on an events brief, and only once the capability has answered.
 * Conversions where this caller can send them, clicks otherwise, so a capability that goes away takes the seed back to
 * clicks rather than leaving a goal nothing sends.
 */
export function twitterEventGoalSeed(input: TwitterEventGoalInput): TwitterGoal | null {
  if (!input.seedPending || input.programType !== 'events' || input.conversions === null) return null;
  return input.conversions === 'on' ? 'conversions' : 'clicks';
}

/**
 * The `twitterConfig.goal` a create sends: website conversions only when the goal is conversions AND this caller can
 * send them; `null` (no goal: website clicks) otherwise.
 */
export function twitterConfigGoal(goal: TwitterGoal, conversions: TwitterWebsiteConversionsState | null): typeof TWITTER_GOAL_WEBSITE_CONVERSIONS | null {
  return goal === 'conversions' && conversions === 'on' ? TWITTER_GOAL_WEBSITE_CONVERSIONS : null;
}

/**
 * The line the X section shows when a campaign is about to go out optimizing for clicks, and why, or `null`, once the
 * capability answered and it is not `on`. On an events brief while the seed is pending (a chosen goal is the
 * operator's), and on any brief whose goal is conversions, so a choice the capability can no longer send is never
 * dropped silently.
 */
export function twitterEventClicksNote(input: TwitterEventClicksNoteInput): string | null {
  if (input.conversions === null || input.conversions === 'on') return null;
  const seedDecides = input.seedPending && input.programType === 'events';
  if (!seedDecides && input.goal !== 'conversions') return null;
  const lead = 'This X campaign will optimize for clicks (website clicks), not registrations:';
  switch (input.conversions) {
    case 'off':
      return `${lead} X website conversions are not turned on here yet.`;
    case 'no-tag':
      return `${lead} no X web event tag is configured for the LF X account yet.`;
    case 'restricted':
      return `${lead} website conversions on the shared LF X account are set by the LF marketing team.`;
    default:
      return `${lead} the LF marketing team role could not be checked. Reload to try again.`;
  }
}

/**
 * Why the create route refuses `twitterConfig.goal` / `primaryWebEventTag`, or `null`. The tag is never the browser's
 * to send: it is the deployment's (`CAMPAIGN_TWITTER_WEB_EVENT_TAG`), filled in by the BFF. A goal must be
 * `WEBSITE_CONVERSIONS` (any case, as campaign-service upper-cases it) and needs the deployment `on`. A blank or absent
 * goal is no goal.
 */
export function twitterGoalRefusal(
  config: { goal?: unknown; primaryWebEventTag?: unknown },
  deployment: TwitterWebsiteConversionsDeployment
): { field: string; message: string } | null {
  const { goal, primaryWebEventTag } = config;
  if (primaryWebEventTag !== undefined && primaryWebEventTag !== null) {
    return {
      field: 'twitterConfig.primaryWebEventTag',
      message: 'the X web event tag is set by this deployment, not the request; remove primaryWebEventTag and send goal WEBSITE_CONVERSIONS',
    };
  }
  if (goal === undefined || goal === null || (typeof goal === 'string' && goal.trim() === '')) return null;
  if (typeof goal !== 'string' || goal.trim().toUpperCase() !== TWITTER_GOAL_WEBSITE_CONVERSIONS) {
    return { field: 'twitterConfig.goal', message: `goal must be ${TWITTER_GOAL_WEBSITE_CONVERSIONS}; omit it for website clicks` };
  }
  if (deployment === 'off') {
    return {
      field: 'twitterConfig.goal',
      message: 'X website conversions are not enabled on this deployment; remove goal, and the campaign optimizes for website clicks',
    };
  }
  if (deployment === 'no-tag') {
    return {
      field: 'twitterConfig.goal',
      message: 'no X web event tag is configured on this deployment; remove goal, and the campaign optimizes for website clicks',
    };
  }
  return null;
}

/**
 * What a restored draft says about the X events goal seed: its saved `twitterEventGoalSeedPending` when it has one. A
 * draft saved before that flag existed but holding an X goal is the operator's answer (`false`); any other draft says
 * nothing (`null`), and the brief's own seed state stands.
 */
export function twitterEventGoalSeedPendingFromDraft(draft: Pick<CampaignImplementationDraft, 'twitterEventGoalSeedPending' | 'twitterGoal'>): boolean | null {
  if (typeof draft.twitterEventGoalSeedPending === 'boolean') return draft.twitterEventGoalSeedPending;
  return draft.twitterGoal !== undefined ? false : null;
}
