// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { MarketingOsDayEvent, MarketingOsPlaybook } from '../interfaces/marketing-os-spaces.interface';
import {
  marketingOsCampaignIntake,
  marketingOsCampaignSetup,
  marketingOsMyDay,
  marketingOsPrefillCampaign,
  marketingOsSpaceRows,
} from './marketing-os-spaces.utils';

describe('Spaces', () => {
  it('keeps server order when toggling the first three campaign runs', () => {
    const runs = ['Z', 'A', 'B', 'C', 'D'].map((title) => ({ id: title, title }));
    expect(marketingOsSpaceRows(runs, false)).toEqual({ visible: runs.slice(0, 3), toggle: 'More (2)' });
    expect(marketingOsSpaceRows(runs, true)).toEqual({ visible: runs, toggle: 'Show fewer' });
    expect(marketingOsSpaceRows(runs.slice(0, 3), true).toggle).toBe('');
    expect(marketingOsSpaceRows([], false)).toEqual({ visible: [], toggle: '' });
  });

  it('orders My Day by private watch, conflict, shortfall, missing count, unfinished work and completion, then send date', () => {
    const base: MarketingOsDayEvent = {
      id: 'a',
      title: 'Forum',
      send: '2027-03-09',
      threshold: null,
      pace: { gap: 0, alert: true },
      conflicts: [],
      method: { tagLink: true, checkAudience: true },
      done: ['compare'],
      readings: [{ actual: 10, target: 10 }],
    };
    const events = [
      { ...base, id: 'complete' },
      { ...base, id: 'missing', readings: [], threshold: 0 },
      { ...base, id: 'review', readings: [{ actual: 1, target: 10 }] },
      { ...base, id: 'shortfall', pace: { gap: 4, alert: true } },
      { ...base, id: 'later', conflicts: ['overlap'] },
      { ...base, id: 'earlier', conflicts: ['overlap'], send: '2027-03-01' },
      { ...base, id: 'watch', threshold: 0 },
    ];
    expect(marketingOsMyDay(events).map((event) => event.id)).toEqual(['watch', 'earlier', 'later', 'shortfall', 'missing', 'review', 'complete']);
    expect(events[0].id).toBe('complete');
    expect(marketingOsMyDay([])).toEqual([]);
  });
});

describe('Playbook campaign setup', () => {
  const event: MarketingOsPlaybook = {
    title: 'Event Launch Campaign',
    category: 'Events',
    anchorDateField: 'event_date',
    deliverables: [],
    routines: [],
    actions: [],
    summary: '',
    slug: 'event-launch-campaign',
    inputs: [
      { id: 'event_name', label: 'Event name', type: 'text', required: true },
      { id: 'event_date', label: 'Event date', type: 'date', required: true },
      { id: 'description', label: 'Goals', type: 'textarea', required: true },
      { id: 'registration_url', label: 'Registration', type: 'url' },
      { id: 'budget_usd', label: 'Budget', type: 'number' },
      { id: 'source_url_mode', label: 'Status', type: 'select', defaultValue: 'none', options: [{ label: 'None', value: 'none' }] },
    ],
  };
  const inbound: MarketingOsPlaybook = { ...event, slug: 'inbound-campaign', inputs: [{ id: 'offer_title', label: 'Offer', type: 'text' }] };
  const values = { event_name: '  Summit ', event_date: '2028-02-29', description: 'Welcome attendees' };
  const setup = { template: event, values, sourceExtract: null };

  it.each(['description', 'pasted_source_text'])('rejects overlong %s before submission', (field) => {
    const check = (n: number) => marketingOsCampaignIntake({ ...setup, values: { ...values, [field]: 'a'.repeat(n) } });
    expect(check(4000).valid).toBe(true);
    expect(check(4001)).toMatchObject({ valid: false, field });
  });

  it('distinguishes header and card entry, including an empty catalog and a missing template', () => {
    const templates = [inbound, event];
    expect(marketingOsCampaignSetup(templates)).toEqual({ template: event, values: { source_url_mode: 'none' }, sourceExtract: null });
    expect(marketingOsCampaignSetup(templates, inbound.slug)).toEqual({ template: inbound, values: {}, sourceExtract: null });
    expect(marketingOsCampaignSetup(templates, 'unavailable')?.template).toBe(inbound);
    expect(marketingOsCampaignSetup([])).toBeNull();
  });

  it('prefills missing fields without replacing edits or passing another template’s fields', () => {
    const source = {
      title: 'Page title',
      description: 'From the page',
      registrationLinks: ['https://example.org/r'],
      url: '',
      finalUrl: '',
      excerpt: '',
      headings: [],
      detectedDates: [],
      fetchedAt: '',
    };
    const updated = marketingOsPrefillCampaign(setup, source);
    expect(updated.values).toEqual({ ...values, registration_url: source.registrationLinks[0] });
    expect(updated.sourceExtract).toBe(source);
    expect(marketingOsPrefillCampaign({ template: inbound, values: {}, sourceExtract: null }, source).values).toEqual({ offer_title: source.title });
    expect(setup.sourceExtract).toBeNull();
  });

  it.each([
    ['event_name', ' '],
    ['event_date', '2027-02-29'],
    ['event_date', '2028-2-3'],
    ['budget_usd', '-1'],
    ['budget_usd', 'Infinity'],
    ['registration_url', 'file:///tmp/page'],
    ['source_url_mode', 'unknown'],
  ])('rejects %s with %s', (field, value) => {
    expect(marketingOsCampaignIntake({ ...setup, values: { ...values, [field]: value } })).toMatchObject({ valid: false, field });
  });

  it('prepares a run with only the selected fields and pasted copy, preserving a zero budget', () => {
    expect(marketingOsCampaignIntake({ ...setup, values: { ...values, pasted_source_text: '  Notes ', campaign_name: 'Old', budget_usd: '0' } })).toEqual({
      valid: true,
      request: {
        templateIdOrSlug: event.slug,
        sourceExtract: null,
        inputs: { ...values, event_name: 'Summit', source_url_mode: 'none', budget_usd: '0', pasted_source_text: 'Notes' },
      },
    });
  });
});
