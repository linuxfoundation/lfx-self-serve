// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LINKEDIN_EVENT_OBJECTIVE_CAPABILITY_PENDING_MESSAGE,
  LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE,
  LINKEDIN_LEAD_GEN_OBJECTIVE,
} from '../constants/campaign.constants';
import type {
  CampaignImplementationDraft,
  LinkedInConversionRule,
  LinkedInEventClicksNoteInput,
  LinkedInEventObjectiveHoldInput,
  LinkedInEventObjectiveInput,
  LinkedInEventObjectiveSeed,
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
  // A failed read may succeed on a later one (a reload, a reopened draft), so only a 403 (the caller's role) settles it.
  if (objective === null || (input.conversionsEnabled === true && input.rules?.status === 'unavailable')) return { settled: false, draft };
  if (objective !== 'conversions') return { settled: true, draft };
  const seeded: LinkedInObjectiveDraft = { ...draft, objective };
  const rule = linkedInEventSeedRule(input.rules?.conversions ?? []);
  return { settled: true, draft: rule === null ? seeded : linkedInObjectiveDraftWithConversions(seeded, [rule.id], owner) };
}

/**
 * The objective draft a Lead Generation brief seeds (#7204): Lead generation (LinkedIn form) once lead gen is offered, with
 * no conversion rules (they go only with the conversions objective) and anything else (a target cost) kept. `null` for
 * any other goal, and while lead gen is not offered or not yet read, so the draft stays as it is. It wins over the events
 * seed above: the brief asked for leads, and a website-conversions campaign would send people off LinkedIn instead.
 */
export function linkedInLeadGenGoalSeed(draft: LinkedInObjectiveDraft, campaignGoal: unknown, leadGenEnabled: boolean | null): LinkedInObjectiveDraft | null {
  if (campaignGoal !== 'lead-generation' || leadGenEnabled !== true) return null;
  return { ...draft, objective: LINKEDIN_LEAD_GEN_OBJECTIVE, conversions: [], conversionsOwner: null };
}

/** The rule an events seed picks: the account's only rule, else its only `REGISTRATION` rule, else none (the operator picks). */
function linkedInEventSeedRule(rules: readonly LinkedInConversionRule[]): LinkedInConversionRule | null {
  if (rules.length === 1) return rules[0];
  const registrations = rules.filter((rule) => rule.type === 'REGISTRATION');
  return registrations.length === 1 ? registrations[0] : null;
}

/**
 * The line the LinkedIn section shows when an event campaign is about to go out optimizing for clicks, and why, or
 * `null`. Only while the objective is "Set by bidding" on automatic bidding (manual bidding's default is Website
 * conversions, and a chosen objective is the operator's), never on a document ad (an engagement ad by default), and
 * only while the events default is traffic.
 */
export function linkedInEventClicksNote(input: LinkedInEventClicksNoteInput): string | null {
  if (input.objective !== null || input.manualBid || input.documentChosen || linkedInEventDefaultObjective(input) !== 'traffic') return null;
  const lead = 'This event campaign will optimize for clicks (website visits), not registrations:';
  if (input.conversionsEnabled === false) return `${lead} LinkedIn conversion tracking is not turned on here yet.`;
  if (input.rules?.status === 'loaded') return `${lead} the ad account has no enabled conversion rule. Add one in LinkedIn Campaign Manager.`;
  return `${lead} the ad account's conversion rules could not be read.`;
}

/**
 * Why Create holds while an events brief's objective is still being decided (#6881), or `null`: the seed still waits,
 * the objective is untouched, no document ad is chosen, and either the conversions capability is still being read or,
 * with it on, its rule read has not reported. A chosen objective goes through, and so does every settled fallback:
 * conversions off, a failed capability read, a read with no rule, a failed rule read or a 403, which all leave the
 * default.
 */
export function linkedInEventObjectiveCreateRefusal(input: LinkedInEventObjectiveHoldInput): string | null {
  if (!input.seedPending || input.objective !== null || input.documentChosen || input.programType !== 'events') return null;
  if (input.conversionsEnabled === null) return input.capabilityRead === 'failed' ? null : LINKEDIN_EVENT_OBJECTIVE_CAPABILITY_PENDING_MESSAGE;
  if (!input.conversionsEnabled) return null;
  return input.rules === null || input.rules.status === 'loading' ? LINKEDIN_EVENT_OBJECTIVE_PENDING_MESSAGE : null;
}

/**
 * Whether `next` answers the events seed against `prev`: the objective or its rules changed. A target cost alone does
 * not, so while the seed is pending the draft's objective and rules are the seed's own (or the default).
 */
export function linkedInObjectiveEditIsAnswer(prev: LinkedInObjectiveDraft, next: LinkedInObjectiveDraft): boolean {
  return (
    next.objective !== prev.objective || next.conversions.length !== prev.conversions.length || next.conversions.some((id, i) => id !== prev.conversions[i])
  );
}

/** The draft a pending seed starts from: its objective and rules back to the default, anything else (a target cost) kept. */
export function linkedInEventObjectiveSeedBase(draft: LinkedInObjectiveDraft): LinkedInObjectiveDraft {
  return { ...draft, objective: null, conversions: [], conversionsOwner: null };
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

/**
 * What a restored draft says about the Lead Generation goal seed (#7204): its saved `linkedInLeadGenGoalSeedPending`
 * when it has one, so an objective set back to the default stays the operator's. A draft saved before that flag existed
 * stands the seed down when it holds an objective that the events seed did not write while still pending (`false`); any
 * other draft says nothing (`null`), and the brief's own seed state stands.
 */
export function linkedInLeadGenGoalSeedPendingFromDraft(
  draft: Pick<CampaignImplementationDraft, 'linkedInLeadGenGoalSeedPending' | 'linkedInEventObjectiveSeedPending' | 'linkedInObjectiveDraft'>
): boolean | null {
  if (typeof draft.linkedInLeadGenGoalSeedPending === 'boolean') return draft.linkedInLeadGenGoalSeedPending;
  return draft.linkedInObjectiveDraft?.objective && linkedInEventObjectiveSeedPendingFromDraft(draft) !== true ? false : null;
}
