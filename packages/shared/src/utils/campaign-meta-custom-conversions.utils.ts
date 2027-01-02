// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_CUSTOM_CONVERSIONS_REASONS, META_LEAD_FORM_ID_PATTERN, META_NUMERIC_ID_PATTERN } from '../constants/campaign.constants';
import type {
  MetaAdOptions,
  MetaConfigRefusal,
  MetaCreateControlsDraft,
  MetaCustomConversionOption,
  MetaCustomConversionPickerState,
  MetaCustomConversionPickerView,
  MetaCustomConversionsResult,
} from '../interfaces/campaign.interface';
import { metaAdOptionLabel, metaConfigRecord, metaValueHeld } from './campaign-meta-ad-options.utils';

/**
 * campaign-service's custom conversion read (`GET /projects/{project_id}/meta-ads/custom-conversions`), camel-cased, or
 * `null` when unreadable (no `custom_conversions` array). One Meta reports as archived or unavailable is left out, since
 * a new campaign should not optimize for it; a state Meta did not report is unknown, so that one stays. A row with a
 * non-numeric id is dropped, a repeated id offered once, and upstream order (by name) kept.
 */
export function metaCustomConversionsFromPayload(payload: unknown): MetaCustomConversionsResult | null {
  const body = metaConfigRecord(payload);
  if (!body || !Array.isArray(body['custom_conversions'])) return null;
  const seen = new Set<string>();
  const customConversions: MetaCustomConversionOption[] = [];
  for (const item of body['custom_conversions'] as unknown[]) {
    const row = metaConfigRecord(item);
    const id = row?.['id'];
    if (!row || typeof id !== 'string' || !META_NUMERIC_ID_PATTERN.test(id) || seen.has(id)) continue;
    if (row['is_archived'] === true || row['is_unavailable'] === true) continue;
    seen.add(id);
    const eventType = row['custom_event_type'];
    customConversions.push({
      id,
      name: typeof row['name'] === 'string' ? row['name'] : '',
      ...(typeof eventType === 'string' && eventType !== '' ? { eventType } : {}),
    });
  }
  return { accountId: typeof body['account_id'] === 'string' ? body['account_id'] : '', customConversions };
}

/** Whether `objective` can optimize for a custom conversion: only Conversions and Leads. */
function takesCustomConversion(objective: unknown): boolean {
  const value = typeof objective === 'string' ? objective.trim().toLowerCase() : '';
  return value === 'conversions' || value === 'leads';
}

/**
 * Why `value` cannot be sent as `metaConfig.customConversionId` beside the rest of `meta`, or `null`, as campaign-service's
 * `NormalizeCustomConversion` has it: the id's shape, the objective, and nothing else that names what the ad set optimizes for.
 * Blank is "Not set".
 */
export function metaCustomConversionRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.customConversionId', message });
  if (typeof value !== 'string') return refuse('The custom conversion must be text.');
  const id = value.trim();
  if (id === '') return null;
  // The same shape as a lead form id: digits, at most 20.
  if (!META_LEAD_FORM_ID_PATTERN.test(id)) return refuse('The custom conversion must be a Meta id of up to 20 digits.');
  if (!takesCustomConversion(meta['objective'])) {
    return refuse('A custom conversion needs the Conversions or Leads objective. Change the objective, or clear the custom conversion.');
  }
  const held = (key: string): boolean => metaValueHeld(meta[key]);
  const rules: readonly [boolean, string][] = [
    [held('pixelId'), 'a pixel'],
    [held('conversionEvent'), 'a conversion event'],
    [held('leadFormId'), 'a lead form'],
    [metaConfigRecord(meta['bidding'])?.['strategy'] === 'manual', 'manual bidding'],
  ];
  const conflict = rules.find(([isHeld]) => isHeld);
  return conflict ? refuse(`A custom conversion can't be used with ${conflict[1]}. Remove one of the two.`) : null;
}

/**
 * Whether the draft's custom conversion takes the place of the pixel and its conversion event (Conversions) or of the lead form
 * (Leads), which the tab then neither asks for nor sends. Under any other objective it holds Create instead.
 */
export function metaCustomConversionChosen(draft: Pick<MetaCreateControlsDraft, 'customConversionId'>, objective: string): boolean {
  return draft.customConversionId.trim() !== '' && takesCustomConversion(objective);
}

/**
 * The Meta ad choices in force: without the conversion event while a custom conversion, or a phone number on leads, takes its place, and without the optimization
 * goal on leads while no lead form is sent (#8094). Each comes back once that changes.
 */
export function metaAdOptionsInForce(options: MetaAdOptions, eventReplaced: boolean, leadsWithoutForm = false): MetaAdOptions {
  if (!eventReplaced && !leadsWithoutForm) return options;
  const inForce = { ...options };
  if (eventReplaced) delete inForce.conversionEvent;
  if (leadsWithoutForm) delete inForce.optimizationGoal;
  return inForce;
}

/** Why the custom conversions cannot be offered for a failed read with this HTTP status: the 403 without `global_marketing_ops`, or any other failure. */
export function metaCustomConversionPickerReason(status: number): string {
  return status === 403 ? META_CUSTOM_CONVERSIONS_REASONS.restricted : META_CUSTOM_CONVERSIONS_REASONS.failed;
}

/**
 * What the custom conversion picker shows: a select over the listed ones, each with its id and the event it counts as; otherwise
 * why not. A held id the list lacks stays as its own option, even after a failed or empty read, so it can be seen and cleared.
 */
export function metaCustomConversionPickerView(state: MetaCustomConversionPickerState, heldId: string): MetaCustomConversionPickerView {
  if (state.status === 'loading' || state.status === 'idle') return { mode: 'loading', choices: [], note: null };
  const listed = state.status === 'loaded' ? state.customConversions : [];
  const choices = listed.map(({ id, name, eventType }) => {
    const label = name.trim() === '' ? id : `${name.trim()} (${id})`;
    return { value: id, label: eventType === undefined ? label : `${label}, counted as ${metaAdOptionLabel(eventType)}` };
  });
  const held = heldId.trim();
  if (held !== '' && !listed.some(({ id }) => id === held)) choices.unshift({ value: held, label: `Custom conversion ${held} (not listed)` });
  let note = state.reason;
  if (state.status === 'loaded') note = listed.length === 0 ? META_CUSTOM_CONVERSIONS_REASONS.empty : null;
  return { mode: choices.length > 0 ? 'select' : 'note', choices, note };
}
