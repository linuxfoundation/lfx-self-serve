// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_AUDIENCE_ESTIMATE_AD_SETS_MESSAGE,
  META_AUDIENCE_ESTIMATE_KEYS,
  META_AUDIENCE_ESTIMATE_NO_PLACE_MESSAGE,
  META_AUDIENCE_ESTIMATE_NOT_SENT_MESSAGE,
  META_AUDIENCE_ESTIMATE_NOT_READY_MESSAGE,
  META_AUDIENCE_ESTIMATE_OTHER_GOAL_KEYS,
  META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE,
  META_AUDIENCE_ESTIMATE_REQUEST_KEYS,
  META_AUDIENCE_ESTIMATE_UNAVAILABLE_MESSAGE,
} from '../constants/campaign.constants';
import type { MetaAudienceEstimate, MetaAudienceEstimateConfig, MetaConfigRefusal } from '../interfaces/campaign.interface';

/**
 * The Meta audience estimate (#8105; lfx-v2-campaign-service#1128): the size of the audience a create would target, asked
 * before anything is created.
 */

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function pick(config: object, keys: readonly string[]): Record<string, unknown> {
  const source = config as Record<string, unknown>;
  return Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

/** The part of a create's `metaConfig` an estimate is asked with: the fields that decide the audience, and those their checks read. */
export function metaAudienceEstimateConfig(config: object): MetaAudienceEstimateConfig {
  return pick(config, META_AUDIENCE_ESTIMATE_REQUEST_KEYS);
}

/** The part of a checked `metaConfig`, as a create sends it, that campaign-service reads for an estimate. */
export function metaAudienceEstimateToSend(config: object): Record<string, unknown> {
  return pick(config, META_AUDIENCE_ESTIMATE_KEYS);
}

/** What the estimate was asked for, to tell when the form has moved on. The ads themselves don't change the audience. */
export function metaAudienceEstimateKey(projectSlug: string, config: MetaAudienceEstimateConfig): string {
  return JSON.stringify([projectSlug, { ...config, variants: undefined }]);
}

/** The first field of `config` that gives the ad set a goal no estimate covers, or `null`. */
function otherGoalKey(config: object): string | null {
  const source = config as Record<string, unknown>;
  return META_AUDIENCE_ESTIMATE_OTHER_GOAL_KEYS.find((key) => source[key] !== undefined && source[key] !== null) ?? null;
}

/** Whether the draft asks for something that shapes the audience and that the create leaves out, as this deployment has not confirmed it. */
function leavesOut(requested: object, sent: object): boolean {
  const before = pick(requested, META_AUDIENCE_ESTIMATE_REQUEST_KEYS);
  const after = pick(sent, META_AUDIENCE_ESTIMATE_REQUEST_KEYS);
  return Object.keys(before).some((key) => !(key in after));
}

/**
 * Why the page cannot ask yet, or `null`. `requested` is what the draft asks for, `sent` what the create carries of it, and
 * `targetingHeld` whether the create is held on targeting it leaves out, which the two cannot show: both carry one `targeting`.
 */
export function metaAudienceEstimateHold(input: {
  requested: object;
  sent: object;
  severalAdSets: boolean;
  placesNamed: boolean;
  targetingHeld: boolean;
}): string | null {
  if (input.severalAdSets) return META_AUDIENCE_ESTIMATE_AD_SETS_MESSAGE;
  if (otherGoalKey(input.requested) !== null) return META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE;
  if (input.targetingHeld || leavesOut(input.requested, input.sent)) return META_AUDIENCE_ESTIMATE_NOT_SENT_MESSAGE;
  return input.placesNamed ? null : META_AUDIENCE_ESTIMATE_NO_PLACE_MESSAGE;
}

/** Why the estimate route refuses `raw` before the create's own checks, or `null`: it is no object, asks for several ad sets, or for ads that call a number or open a chat. */
export function metaAudienceEstimateRefusal(raw: unknown): MetaConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return { field: 'metaConfig', message: 'Send the campaign settings to estimate as metaConfig.' };
  if (config['adSets'] !== undefined && config['adSets'] !== null) return { field: 'metaConfig.adSets', message: META_AUDIENCE_ESTIMATE_AD_SETS_MESSAGE };
  const other = otherGoalKey(config);
  return other === null ? null : { field: `metaConfig.${other}`, message: META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE };
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

/** campaign-service's estimate, camel-cased, or `null` when unreadable, which a missing size on an `available` one is: never a 0. */
export function metaAudienceEstimateFromPayload(payload: unknown): MetaAudienceEstimate | null {
  const body = plainRecord(payload);
  if (!body || !Array.isArray(body['countries'])) return null;
  const countries = body['countries'].filter((code): code is string => typeof code === 'string');
  const status = body['status'];
  if (status === 'not_ready' || status === 'unavailable') return { status, countries };
  const lower = body['audience_size_lower_bound'];
  const upper = body['audience_size_upper_bound'];
  if (status !== 'available' || !isCount(lower) || !isCount(upper) || lower > upper) return null;
  return { status, lower, upper, countries };
}

/** The estimate as a sentence. */
export function metaAudienceEstimateText(estimate: MetaAudienceEstimate): string {
  if (estimate.status !== 'available') {
    const message = estimate.status === 'not_ready' ? META_AUDIENCE_ESTIMATE_NOT_READY_MESSAGE : META_AUDIENCE_ESTIMATE_UNAVAILABLE_MESSAGE;
    return estimate.countries.length > 0 ? `${message} Countries asked about: ${estimate.countries.join(', ')}.` : message;
  }
  const count = (value: number): string => value.toLocaleString('en-US');
  const size = estimate.lower === estimate.upper ? `About ${count(estimate.lower)}` : `${count(estimate.lower)} to ${count(estimate.upper)}`;
  const where = estimate.countries.length > 0 ? ` in ${estimate.countries.join(', ')}` : '';
  return `${size} people who match were active in the past month${where}.`;
}
