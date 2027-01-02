// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MarketingOsSession } from '../interfaces/marketing-os.interface';
import type {
  MarketingOsCampaignIntake,
  MarketingOsCampaignSetup,
  MarketingOsDayEvent,
  MarketingOsPlaybook,
  MarketingOsPlaybookField,
  MarketingOsPlaybookSource,
} from '../interfaces/marketing-os-spaces.interface';

export function marketingOsHasPlaybooks(session: Partial<MarketingOsSession> | null): boolean {
  return session?.features?.playbooks === true && (session.role === 'admin' || session.role === 'marketing_admin');
}

export function marketingOsHasSpaces(session: Partial<MarketingOsSession> | null): boolean {
  return session?.features?.spaces === true && (session.role === 'admin' || session.role === 'marketing_admin');
}

/** V2 Spaces shows the first three runs in server order. Expansion never changes the underlying selection. */
export function marketingOsSpaceRows<T extends { id: string; title: string }>(runs: readonly T[], expanded: boolean) {
  const limit = 3;
  const remaining = Math.max(0, runs.length - limit);
  let toggle = '';
  if (remaining) toggle = expanded ? 'Show fewer' : `More (${remaining})`;
  return { visible: expanded ? runs : runs.slice(0, limit), toggle };
}

function dayPriority(event: MarketingOsDayEvent): number {
  const first = event.readings[0];
  if (first && event.threshold !== null && event.pace.alert) return 0;
  if (event.conflicts.length) return 1;
  if (first && event.pace.gap) return 2;
  if (!first) return 3;
  if (!event.done.includes('compare')) return 4;
  if (first.actual < first.target) {
    if (event.method.tagLink && !event.done.includes('tag')) return 4;
    if (event.method.checkAudience && !event.done.includes('audience')) return 4;
    if (!event.done.includes('review')) return 4;
  }
  return 5;
}

/** Only the user's private watch triggers the top priority. Break ties by invitation date, then original order. */
export function marketingOsMyDay<T extends MarketingOsDayEvent>(events: readonly T[]): T[] {
  return [...events].sort((a, b) => dayPriority(a) - dayPriority(b) || a.send.localeCompare(b.send));
}

/** A new selection starts fresh. Never carry the previous campaign's inputs or page extract across templates. */
export function marketingOsCampaignSetup(templates: readonly MarketingOsPlaybook[], slug = 'event-launch-campaign'): MarketingOsCampaignSetup | null {
  const template = templates.find((entry) => entry.slug === slug) ?? templates[0];
  if (!template) return null;
  const defaults = template.inputs.filter((field) => field.defaultValue).map((field) => [field.id, field.defaultValue]);
  return { template, values: Object.fromEntries(defaults), sourceExtract: null };
}

/** Fill only empty, declared fields. No fetching, generation or saving occurs here. */
export function marketingOsPrefillCampaign(setup: MarketingOsCampaignSetup, sourceExtract: MarketingOsPlaybookSource): MarketingOsCampaignSetup {
  const values = { ...setup.values };
  for (const { id } of setup.template.inputs) {
    if (values[id]) continue;
    if (['event_name', 'campaign_name', 'offer_title'].includes(id) && sourceExtract.title) values[id] = sourceExtract.title;
    if (id === 'description' && sourceExtract.description) values[id] = sourceExtract.description;
    if (id === 'registration_url' && sourceExtract.registrationLinks[0]) values[id] = sourceExtract.registrationLinks[0];
  }
  return { ...setup, values, sourceExtract };
}

function fieldError(field: MarketingOsPlaybookField, value: string): string | null {
  if (value.length > 4000) return 'must be 4,000 characters or fewer.';
  if (!value) return field.required ? 'is required.' : null;
  if (field.type === 'date') {
    const date = new Date(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
      return 'must be a valid calendar date (YYYY-MM-DD).';
    }
  }
  if (field.type === 'number' && (!Number.isFinite(Number(value)) || Number(value) < 0)) return 'must be a non-negative number.';
  if (field.type === 'url') {
    const url = URL.canParse(value) ? new URL(value) : null;
    if (!url || !['http:', 'https:'].includes(url.protocol)) return 'must be a valid http:// or https:// URL.';
  }
  if (field.type === 'select' && field.options?.length && !field.options.some((option) => option.value === value))
    return 'must be one of the available options.';
  return null;
}

/** Prepare the playbook run request, never a standalone Campaign Manager plan. Server validation remains authoritative. */
export function marketingOsCampaignIntake({ template, values, sourceExtract }: MarketingOsCampaignSetup): MarketingOsCampaignIntake {
  const fields: [string, string][] = [];
  for (const field of template.inputs) {
    const supplied = Object.hasOwn(values, field.id) ? values[field.id] : undefined;
    const value = (supplied ?? field.defaultValue ?? '').trim();
    const error = fieldError(field, value);
    if (error) return { valid: false, field: field.id, message: `"${field.label}" ${error}` };
    if (value) fields.push([field.id, value]);
  }
  const pasted = values['pasted_source_text']?.trim();
  if (pasted && pasted.length > 4000) return { valid: false, field: 'pasted_source_text', message: 'Paste up to 4,000 characters.' };
  if (pasted) fields.push(['pasted_source_text', pasted]);
  return { valid: true, request: { templateIdOrSlug: template.slug, inputs: Object.fromEntries(fields), sourceExtract } };
}
