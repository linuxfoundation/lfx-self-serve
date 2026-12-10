// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_NUMERIC_ID_PATTERN } from '../constants/campaign.constants';
import type {
  CampaignImplementationDraft,
  MetaEventClicksNoteInput,
  MetaEventObjectiveInput,
  MetaEventPixelOfferInput,
  MetaObjective,
} from '../interfaces/campaign.interface';

/**
 * The Meta objective an events brief defaults to on the Implement tab (#6976), and the line that says when an event
 * campaign will go out optimizing for clicks. Left on `traffic` (`DEFAULT_META_OBJECTIVE`), campaign-service creates
 * OUTCOME_TRAFFIC / LINK_CLICKS, so an event campaign optimizes for clicks rather than registrations. A switch to
 * `conversions` starts its conversion event on Complete registration (`metaAdOptionsAfterObjectiveChange`, #6879).
 * LinkedIn's events default is #6881's (`campaign-linkedin-event-objective.utils.ts`), Google's #6523's.
 */

/**
 * The objective an events brief defaults to: `'conversions'` when this deployment sends the conversion event and the
 * Meta Pixel ID is numeric (so Create is never held on the pixel), otherwise `'traffic'`. `null` for any other brief
 * (today's default), and while the capability is unanswered.
 */
export function metaEventDefaultObjective(input: MetaEventObjectiveInput): MetaObjective | null {
  if (input.programType !== 'events' || input.conversionEventEnabled === null || input.conversionEventEnabled === undefined) return null;
  return input.conversionEventEnabled && META_NUMERIC_ID_PATTERN.test(input.pixelId.trim()) ? 'conversions' : 'traffic';
}

/**
 * The objective the events seed holds the campaign on, or `null` where it does not decide. Only while the seed is
 * pending (the operator has not chosen), and only from `traffic` or `conversions`, the two objectives the seed itself
 * writes: so clearing the pixel after a seed to conversions goes back to traffic rather than holding Create.
 */
export function metaEventObjectiveSeed(current: MetaObjective, input: MetaEventObjectiveInput, seedPending: boolean): MetaObjective | null {
  if (!seedPending || (current !== 'traffic' && current !== 'conversions')) return null;
  return metaEventDefaultObjective(input);
}

/**
 * Whether the Meta Pixel ID box is offered under `traffic` too: on an events brief while the seed is pending and this
 * deployment sends the conversion event, so a pixel can be entered there and the seed switch to conversions. Only
 * under the two objectives the seed moves between: under any other a pixel would be neither sent nor acted on.
 */
export function metaEventPixelOffered(input: MetaEventPixelOfferInput): boolean {
  return (
    input.programType === 'events' &&
    input.seedPending &&
    input.conversionEventEnabled === true &&
    (input.objective === 'traffic' || input.objective === 'conversions')
  );
}

/**
 * The line the Meta section shows when an event campaign is about to go out optimizing for clicks, and why, or `null`.
 * Only on an events brief, while the seed is pending (a chosen objective is the operator's) and the objective is
 * `traffic`; nothing while the capability is unanswered.
 */
export function metaEventClicksNote(input: MetaEventClicksNoteInput): string | null {
  if (!input.seedPending || input.objective !== 'traffic' || metaEventDefaultObjective(input) !== 'traffic') return null;
  const lead = 'This event campaign will optimize for clicks (link clicks), not registrations:';
  if (input.conversionEventEnabled === false) return `${lead} Meta conversion events are not turned on here yet.`;
  // Under traffic the box shows no field error, so a pixel that is not numbers only is named here.
  if (input.pixelId.trim() !== '') return `${lead} the Meta Pixel ID must be numbers only.`;
  return `${lead} no Meta Pixel ID is set. Enter one to optimize for registrations.`;
}

/**
 * What a restored draft says about the events objective seed: its saved `metaEventObjectiveSeedPending` when it has one.
 * A draft saved before that flag existed but holding a Meta objective is the operator's answer (`false`); any other
 * draft says nothing (`null`), and the brief's own seed state stands.
 */
export function metaEventObjectiveSeedPendingFromDraft(
  draft: Pick<CampaignImplementationDraft, 'metaEventObjectiveSeedPending' | 'metaObjective'>
): boolean | null {
  if (typeof draft.metaEventObjectiveSeedPending === 'boolean') return draft.metaEventObjectiveSeedPending;
  return draft.metaObjective !== undefined ? false : null;
}
