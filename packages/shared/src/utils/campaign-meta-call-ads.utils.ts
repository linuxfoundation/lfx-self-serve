// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_CALL_PHONE_NUMBER_PATTERN, META_MORE_PLACEMENTS } from '../constants/campaign.constants';
import type { MetaConfigRefusal, MetaCreateControlsDraft } from '../interfaces/campaign.interface';
import { metaConfigRecord, metaConfigText, metaValueHeld as held } from './campaign-meta-ad-options.utils';
import { metaMorePlacementsToSend } from './campaign-meta-more-placements.utils';

/**
 * Meta ads whose button calls a phone number (#7984), as campaign-service's `NormalizeCallAd` has it
 * (lfx-v2-campaign-service#1226). Whether the number is from the target country campaign-service checks itself, before it
 * creates anything.
 */

function isLeads(objective: unknown): boolean {
  return typeof objective === 'string' && objective.trim().toLowerCase() === 'leads';
}

/** Whether the draft's phone number takes the place of the lead form, which the tab then neither asks for nor sends. Under any other objective it holds Create instead. */
export function metaCallAdChosen(draft: Pick<MetaCreateControlsDraft, 'callPhoneNumber'>, objective: string): boolean {
  return draft.callPhoneNumber.trim() !== '' && isLeads(objective);
}

/** Whether `meta` targets anything but phones: Meta offers such ads on no other device. */
function targetsOtherDevices(meta: Record<string, unknown>): boolean {
  const devices = metaConfigRecord(meta['targeting'])?.['devicePlatforms'];
  return Array.isArray(devices) && devices.some((device) => metaConfigText(device).toLowerCase() !== 'mobile');
}

/** The first of the placements beyond the main ones that Meta doesn't show such ads in, by its label, or `null`. */
function placementWithoutCalls(meta: Record<string, unknown>): string | null {
  const other = metaMorePlacementsToSend(meta['morePlacements']).find((placement) => placement !== 'facebookMarketplace' && placement !== 'facebookVideoFeeds');
  return META_MORE_PLACEMENTS.find((known) => known.value === other)?.label ?? null;
}

/**
 * How many countries `meta` names. The Implement tab adds those of its region and city picks. On the create route such a pick is only
 * an id, so campaign-service, which asks Meta for its country, refuses a second one.
 */
function countryCount(meta: Record<string, unknown>): number {
  const countries = Array.isArray(meta['geoTargets']) ? (meta['geoTargets'] as unknown[]) : [];
  return new Set(countries.map((country) => metaConfigText(country).toUpperCase()).filter((country) => country !== '')).size;
}

/**
 * Why `value` cannot be sent as `metaConfig.callPhoneNumber` beside the rest of `meta`, or `null`: the number's shape, whatever
 * gives the ads another button, content or goal, the objective, then where the ads would show. Blank is none. Whatever itself
 * needs another objective is named before this one's, so the form never asks for one objective and then for the other.
 */
export function metaCallPhoneNumberRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.callPhoneNumber', message });
  if (typeof value !== 'string') return refuse('The phone number must be text.');
  const number = value.trim();
  if (number === '') return null;
  if (!META_CALL_PHONE_NUMBER_PATTERN.test(number)) {
    return refuse('The phone number must have a plus sign and its country code, with no spaces or dashes, such as +14155550100.');
  }
  const format = typeof meta['format'] === 'string' ? meta['format'].trim().toLowerCase() : '';
  const placements = metaConfigRecord(meta['placements']);
  const otherPlacement = placementWithoutCalls(meta);
  const rules: readonly [boolean, string][] = [
    [format !== '' && format !== 'single', 'a carousel'],
    [held(meta['callToAction']), 'a call to action'],
    [held(meta['leadFormId']), 'a lead form'],
    [held(meta['conversionEvent']), 'a conversion event'],
    [held(meta['customConversionId']), 'a custom conversion'],
    [held(meta['optimizationGoal']), 'an optimization goal'],
    [meta['valueBidding'] !== undefined && meta['valueBidding'] !== null, 'the purchase value switch'],
    [meta['advantagePlus'] === true, 'the Advantage+ sales or leads switch'],
    [meta['dynamicCreative'] === true, 'dynamic creative'],
    [metaConfigRecord(meta['bidding'])?.['strategy'] === 'manual', 'manual bidding'],
    [meta['advantagePlacements'] === true, 'Advantage+ placements'],
    [placements?.['audienceNetwork'] === true, 'the Audience Network placement'],
    [otherPlacement !== null, `the ${otherPlacement} placement`],
    [targetsOtherDevices(meta), 'desktop devices'],
  ];
  const conflict = rules.find(([isHeld]) => isHeld);
  if (conflict) return refuse(`Ads that call a phone number can't use ${conflict[1]}. Remove one of the two.`);
  if (!isLeads(meta['objective'])) return refuse('Ads that call a phone number need the Leads objective. Change the objective, or clear the number.');
  if (countryCount(meta) > 1) {
    return refuse('Ads that call a phone number need exactly one target country, the one the number is from. Remove the others, or clear the number.');
  }
  return null;
}
