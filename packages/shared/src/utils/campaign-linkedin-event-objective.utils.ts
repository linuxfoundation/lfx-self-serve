// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CampaignImplementationDraft,
  LinkedInConversionRule,
  LinkedInConversionsState,
  LinkedInObjective,
  LinkedInObjectiveDraft,
} from '../interfaces/campaign.interface';
import { linkedInObjectiveDraftWithConversions } from './campaign-linkedin-objective-form.utils';

/**
 * The LinkedIn objective an events brief defaults to on the Implement tab (#6881), and the line that says when an event
 * campaign will go out optimizing for clicks. Left as "Set by bidding", campaign-service creates an automatic-bidding
 * campaign as WEBSITE_VISIT / MAX_CLICK (`linkedinObjective` in `internal/dispatch/linkedin.go`), so an event campaign
 * optimizes for clicks rather than registrations. Google's events default is #6523's (`googleBriefBiddingSeed`).
 */

/** What decides an events brief's LinkedIn objective. */
export interface LinkedInEventObjectiveInput {
  /** The brief's `programType`: only an explicit `'events'` counts, so courses and unknown briefs keep today's default. */
  programType: unknown;
  /** `linkedInConversionsEnabled`: `null` while the capability is unread. */
  conversionsEnabled: boolean | null;
  /** The ad account's conversion rule read (the objective picker's), or `null` before it reports. */
  rules: LinkedInConversionsState | null;
}

/**
 * The objective an events brief defaults to: `'conversions'` when LinkedIn conversions is offered and the ad account
 * has at least one enabled conversion rule, otherwise `'traffic'`. `null` for any other brief (today's default), and
 * while the capability or the rules are still being read.
 */
export function linkedInEventDefaultObjective(input: LinkedInEventObjectiveInput): LinkedInObjective | null {
  if (input.programType !== 'events' || input.conversionsEnabled === null) return null;
  if (!input.conversionsEnabled) return 'traffic';
  const { rules } = input;
  if (rules === null || rules.status === 'loading') return null;
  return rules.status === 'loaded' && rules.conversions.length > 0 ? 'conversions' : 'traffic';
}

/** What seeding the objective draft from the events default gives: `settled` false while it still waits on a read. */
export interface LinkedInEventObjectiveSeed {
  settled: boolean;
  draft: LinkedInObjectiveDraft;
}

/**
 * The objective draft an events brief seeds once its default is known. Only an untouched draft (no objective) is
 * seeded, and only with Website conversions; the account's only rule, or else its only registration rule, is picked
 * for `owner`, and otherwise the operator picks (Create holds until then). A traffic default leaves the draft as it is: "Set by
 * bidding" already goes out as website visits on automatic bidding, and writing `'traffic'` would refuse a manual bid
 * (or hold Create while conversions is off) where today's default does not.
 */
export function linkedInEventObjectiveSeed(draft: LinkedInObjectiveDraft, input: LinkedInEventObjectiveInput, owner: string): LinkedInEventObjectiveSeed {
  if (input.programType !== 'events' || draft.objective !== null) return { settled: true, draft };
  const objective = linkedInEventDefaultObjective(input);
  if (objective === null) return { settled: false, draft };
  if (objective !== 'conversions') return { settled: true, draft };
  const seeded: LinkedInObjectiveDraft = { ...draft, objective };
  const rule = linkedInEventSeedRule(input.rules?.conversions ?? []);
  return { settled: true, draft: rule === null ? seeded : linkedInObjectiveDraftWithConversions(seeded, [rule.id], owner) };
}

/** The rule an events seed picks: the account's only rule, else its only `REGISTRATION` rule, else none (the operator picks). */
function linkedInEventSeedRule(rules: readonly LinkedInConversionRule[]): LinkedInConversionRule | null {
  if (rules.length === 1) return rules[0];
  const registrations = rules.filter((rule) => rule.type === 'REGISTRATION');
  return registrations.length === 1 ? registrations[0] : null;
}

/** What the clicks note reads beside the events default: the objective as chosen and whether LinkedIn bids manually. */
export interface LinkedInEventClicksNoteInput extends LinkedInEventObjectiveInput {
  objective: LinkedInObjectiveDraft['objective'];
  manualBid: boolean;
}

/**
 * The line the LinkedIn section shows when an event campaign is about to go out optimizing for clicks, and why, or
 * `null`. Only while the objective is "Set by bidding" on automatic bidding (manual bidding's default is Website
 * conversions, and a chosen objective is the operator's) and the events default is traffic.
 */
export function linkedInEventClicksNote(input: LinkedInEventClicksNoteInput): string | null {
  if (input.objective !== null || input.manualBid || linkedInEventDefaultObjective(input) !== 'traffic') return null;
  const lead = 'This event campaign will optimize for clicks (website visits), not registrations:';
  if (input.conversionsEnabled === false) return `${lead} LinkedIn conversion tracking is not turned on here yet.`;
  if (input.rules?.status === 'loaded') return `${lead} the ad account has no enabled conversion rule. Add one in LinkedIn Campaign Manager.`;
  return `${lead} the ad account's conversion rules could not be read.`;
}

/**
 * What a restored draft says about the events objective seed: its saved `linkedInEventObjectiveSeedPending` when it has
 * one. A draft saved before that flag existed but holding an objective draft is the operator's answer (`false`); any
 * other draft says nothing (`null`), and the brief's own seed state stands.
 */
export function linkedInEventObjectiveSeedPendingFromDraft(
  draft: Pick<CampaignImplementationDraft, 'linkedInEventObjectiveSeedPending' | 'linkedInObjectiveDraft'>
): boolean | null {
  if (typeof draft.linkedInEventObjectiveSeedPending === 'boolean') return draft.linkedInEventObjectiveSeedPending;
  return draft.linkedInObjectiveDraft !== undefined ? false : null;
}
