// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignCapabilityReadState, MetaAdOptionsEnabled } from '../interfaces/campaign.interface';
import {
  compactMetaAdOptions,
  metaAdOptionLabel,
  metaAdOptionsAfterObjectiveChange,
  metaAdOptionsBlock,
  metaAdOptionsForCreate,
  metaAdOptionsEnabledFor,
  metaAdOptionsForObjective,
  metaAdOptionsRefusal,
  metaAdOptionsToSend,
  metaAdOptionsWithChoice,
  metaAdOptionsWithoutUnsupported,
  metaAdOptionStandsDownObjectiveSeed,
  metaConfigRecord,
  metaConfigKeyVariant,
} from './campaign-meta-ad-options.utils';

describe('metaAdOptionsRefusal', () => {
  it.each([
    [undefined, 'traffic', false],
    [{}, 'conversions', true],
    [{ callToAction: 'sign_up', conversionEvent: null, optimizationGoal: ' ' }, 'awareness', false],
    [{ callToAction: 'BUY_TICKETS', conversionEvent: 'COMPLETE_REGISTRATION' }, 'conversions', false],
    // An absent objective is campaign-service's default, traffic.
    [{ optimizationGoal: 'LANDING_PAGE_VIEWS' }, undefined, false],
    [{ optimizationGoal: 'LINK_CLICKS' }, 'traffic', true],
    // The objective is matched ignoring case, as campaign-service does.
    [{ conversionEvent: 'LEAD' }, ' CONVERSIONS ', false],
    [{ optimizationGoal: 'LINK_CLICKS' }, 'Traffic', false],
    [{ conversionEvent: 'LEAD', attributionSetting: '7d_click_1d_view' }, 'conversions', false],
  ])('accepts %j under %s (manual bidding %s)', (raw, objective, manual) => {
    expect(metaAdOptionsRefusal(raw, objective, manual)).toBeNull();
  });

  it.each([
    ['a non-string', { callToAction: 3 }, 'traffic', false, 'metaConfig.callToAction'],
    ['a call to action outside the list', { callToAction: 'REGISTER_NOW' }, 'traffic', false, 'metaConfig.callToAction'],
    ['a conversion event outside the list', { conversionEvent: 'VIEW_CONTENT' }, 'conversions', false, 'metaConfig.conversionEvent'],
    ['a conversion event off conversions', { conversionEvent: 'LEAD' }, 'traffic', false, 'metaConfig.conversionEvent'],
    ['an optimization goal off traffic', { optimizationGoal: 'LINK_CLICKS' }, 'leads', false, 'metaConfig.optimizationGoal'],
    ['landing page views with manual bidding', { optimizationGoal: 'landing_page_views' }, 'traffic', true, 'metaConfig.optimizationGoal'],
    ['an attribution setting outside the list', { attributionSetting: '28D_CLICK' }, 'conversions', false, 'metaConfig.attributionSetting'],
    ['an attribution setting off conversions', { attributionSetting: '7D_CLICK' }, 'leads', false, 'metaConfig.attributionSetting'],
  ])('refuses %s', (_label, raw, objective, manual, field) => {
    expect(metaAdOptionsRefusal(raw, objective, manual)?.field).toBe(field);
  });
});

describe('metaAdOptionsToSend', () => {
  it.each([
    ['1D_CLICK', { clickThroughDays: 1 }],
    ['7D_CLICK_1D_VIEW', { clickThroughDays: 7, viewThroughDays: 1 }],
    ['1D_CLICK_1D_VIEW_1D_ENGAGED_VIEW', { clickThroughDays: 1, viewThroughDays: 1, engagedViewDays: 1 }],
  ])("sends the attribution setting %s as campaign-service's windows object (#7590)", (value, setting) => {
    expect(metaAdOptionsToSend({ conversionEvent: 'LEAD', attributionSetting: value })).toEqual({ conversionEvent: 'LEAD', attributionSetting: setting });
  });

  it('sends the other choices as they are, and no attribution setting when none is chosen', () => {
    expect(metaAdOptionsToSend({ callToAction: 'SIGN_UP' })).toEqual({ callToAction: 'SIGN_UP' });
  });

  it('names the attribution choices in a refusal with semicolons, since their labels hold commas', () => {
    expect(metaAdOptionsRefusal({ attributionSetting: 'X' }, 'conversions', false)?.message).toContain('1-day click; 7-day click; 1-day click, 1-day view;');
  });
});

describe('compactMetaAdOptions', () => {
  it('keeps every explicit value, the defaults included, trimmed and upper case, and drops "Not set"', () => {
    expect(compactMetaAdOptions({ callToAction: ' learn_more ', conversionEvent: '', optimizationGoal: null })).toEqual({ callToAction: 'LEARN_MORE' });
    expect(compactMetaAdOptions(undefined)).toEqual({});
  });

  it('labels a value for the dropdown', () => {
    expect(metaAdOptionLabel('COMPLETE_REGISTRATION')).toBe('Complete registration');
  });

  it.each([[null], ['SIGN_UP'], [['SIGN_UP']], [42]])('treats a non-object body (%j) as no choices, never a cast', (raw) => {
    expect(metaConfigRecord(raw)).toBeUndefined();
    expect(metaAdOptionsRefusal(raw, 'traffic', false)).toBeNull();
    expect(compactMetaAdOptions(raw)).toEqual({});
  });
});

describe('metaAdOptionsForCreate', () => {
  const enabled: MetaAdOptionsEnabled = { callToAction: true, conversionEvent: false, optimizationGoal: null };

  it('sends each choice only on an explicit yes, compacted', () => {
    expect(metaAdOptionsForCreate({ callToAction: ' sign_up ', conversionEvent: 'LEAD', optimizationGoal: 'LINK_CLICKS' }, enabled)).toEqual({
      callToAction: 'SIGN_UP',
    });
  });

  it('never sends a "Not set" choice', () => {
    expect(metaAdOptionsForCreate({ callToAction: '  ' }, enabled)).toEqual({});
    expect(metaAdOptionsForCreate({}, { callToAction: true })).toEqual({});
  });
});

describe('metaAdOptionsWithChoice', () => {
  it.each([
    [{}, 'callToAction', 'SIGN_UP', { callToAction: 'SIGN_UP' }],
    [{ callToAction: 'SIGN_UP' }, 'callToAction', 'LEARN_MORE', { callToAction: 'LEARN_MORE' }],
    // "Not set" (empty or null) removes the key, so nothing is sent.
    [{ callToAction: 'SIGN_UP', conversionEvent: 'LEAD' }, 'callToAction', '', { conversionEvent: 'LEAD' }],
    [{ callToAction: 'SIGN_UP' }, 'callToAction', null, {}],
  ] as const)('%j with %s = %j gives %j', (options, key, value, expected) => {
    const before = { ...options };
    expect(metaAdOptionsWithChoice(options, key, value)).toEqual(expected);
    expect(options).toEqual(before);
  });
});

describe('metaAdOptionsForObjective', () => {
  const all = { callToAction: 'SIGN_UP', conversionEvent: 'LEAD', optimizationGoal: 'LINK_CLICKS' };

  it.each([
    ['conversions', { callToAction: 'SIGN_UP', conversionEvent: 'LEAD' }],
    ['traffic', { callToAction: 'SIGN_UP', optimizationGoal: 'LINK_CLICKS' }],
    ['awareness', { callToAction: 'SIGN_UP' }],
    // A blank objective is traffic, as upstream.
    ['', { callToAction: 'SIGN_UP', optimizationGoal: 'LINK_CLICKS' }],
  ])('keeps under %j: %j', (objective, expected) => {
    expect(metaAdOptionsForObjective(all, objective)).toEqual(expected);
  });

  it('drops a key that is not a Meta ad choice', () => {
    const raw: Record<string, string> = { bogus: 'X' };
    expect(metaAdOptionsForObjective(raw, 'traffic')).toEqual({});
  });
});

describe('metaAdOptionsAfterObjectiveChange', () => {
  const on: MetaAdOptionsEnabled = { conversionEvent: true };

  it('starts a switch to conversions on Complete registration, keeping the other choices', () => {
    expect(metaAdOptionsAfterObjectiveChange({ callToAction: 'SIGN_UP', optimizationGoal: 'LINK_CLICKS' }, 'traffic', 'conversions', on)).toEqual({
      callToAction: 'SIGN_UP',
      conversionEvent: 'COMPLETE_REGISTRATION',
    });
  });

  it('keeps an event already chosen', () => {
    expect(metaAdOptionsAfterObjectiveChange({ conversionEvent: 'PURCHASE' }, 'traffic', 'conversions', on)).toEqual({ conversionEvent: 'PURCHASE' });
  });

  it.each<[string, MetaAdOptionsEnabled]>([
    ['traffic', on],
    ['conversions', { conversionEvent: false }],
    ['conversions', { conversionEvent: null }],
    ['conversions', {}],
  ])('adds no event under %j with %j', (objective, enabled) => {
    expect(metaAdOptionsAfterObjectiveChange({}, 'traffic', objective, enabled)).toEqual({});
  });

  it('clears an event the new objective does not take', () => {
    expect(metaAdOptionsAfterObjectiveChange({ conversionEvent: 'LEAD' }, 'traffic', 'traffic', on)).toEqual({});
  });
});

describe('metaAdOptionsWithoutUnsupported', () => {
  it('drops only the choices answered no; unanswered ones stay held', () => {
    expect(
      metaAdOptionsWithoutUnsupported(
        { callToAction: 'SIGN_UP', conversionEvent: 'LEAD', optimizationGoal: 'LINK_CLICKS' },
        { callToAction: false, conversionEvent: null }
      )
    ).toEqual({ conversionEvent: 'LEAD', optimizationGoal: 'LINK_CLICKS' });
  });
});

describe('metaAdOptionsBlock', () => {
  const kind = (options: Record<string, string>, enabled: MetaAdOptionsEnabled, read: CampaignCapabilityReadState, briefId: string | null) =>
    metaAdOptionsBlock(options, enabled, read, briefId)?.kind ?? null;

  it.each([
    // Nothing held: nothing chosen, "Not set" only, or every choice an explicit yes.
    [{}, {}, 'ready', 'brief-1', null],
    [{ callToAction: '  ' }, {}, 'ready', 'brief-1', null],
    [{ callToAction: 'SIGN_UP' }, { callToAction: true }, 'pending', 'brief-1', null],
    // Every held choice an explicit no: Clear is offered.
    [{ callToAction: 'SIGN_UP', conversionEvent: 'LEAD' }, { callToAction: false, conversionEvent: false }, 'pending', 'brief-1', 'unsupported'],
    // One unanswered among them: wait, Retry, or save first.
    [{ callToAction: 'SIGN_UP', conversionEvent: 'LEAD' }, { callToAction: false }, 'pending', 'brief-1', 'pending'],
    [{ callToAction: 'SIGN_UP' }, {}, 'ready', null, 'unsaved'],
    [{ callToAction: 'SIGN_UP' }, { callToAction: null }, 'failed', 'brief-1', 'failed'],
  ] as [Record<string, string>, MetaAdOptionsEnabled, CampaignCapabilityReadState, string | null, string | null][])(
    '%j with %j (read %s, brief %j) blocks as %j',
    (options, enabled, read, briefId, expected) => {
      expect(kind(options, enabled, read, briefId)).toBe(expected);
    }
  );

  it('names the held choices in field order', () => {
    expect(
      metaAdOptionsBlock({ optimizationGoal: 'LINK_CLICKS', callToAction: 'SIGN_UP' }, { callToAction: false, optimizationGoal: false }, 'ready', 'brief-1')
        ?.message
    ).toBe('This deployment cannot send the Meta call to action, optimization goal on this brief. Clear it to create the campaign.');
  });
});

describe('metaConfigKeyVariant', () => {
  it.each([
    [{ targeting: {}, objective: 'traffic', placements: { audienceNetwork: true } }, null],
    [{ Targeting: {} }, 'metaConfig.targeting'],
    [{ OBJECTIVE: 'awareness' }, 'metaConfig.objective'],
    [{ lifetimebudget: true }, 'metaConfig.lifetimeBudget'],
    // Go folds U+017F (long s) to s, which lower-casing alone misses.
    [{ ['adſchedule']: {} }, 'metaConfig.adSchedule'],
    [{ placements: { AudienceNetwork: true } }, 'metaConfig.placements.audienceNetwork'],
    // Every targeting key too, so a differently cased list never slips past its flag gate.
    [{ targeting: { Regions: ['3847'] } }, 'metaConfig.targeting.regions'],
    [{ targeting: { CITIES: ['2420379'] } }, 'metaConfig.targeting.cities'],
    [{ targeting: { Interests: ['6003'] } }, 'metaConfig.targeting.interests'],
    [{ targeting: { ageMin: 30, locales: [6], regions: ['3847'] } }, null],
    // The carousel format and its cards (#6331), so a differently cased one never slips past the carousel gate.
    [{ Format: 'carousel' }, 'metaConfig.format'],
    [{ VARIANTS: [] }, 'metaConfig.variants'],
    [{ variants: [], geoTargets: [] }, null],
    [null, null],
  ])('finds the field %j sends under another spelling: %s', (raw, field) => {
    expect(metaConfigKeyVariant(raw)).toBe(field);
  });
});

describe('metaAdOptionStandsDownObjectiveSeed', () => {
  it.each([
    ['conversionEvent', true],
    ['optimizationGoal', true],
    ['attributionSetting', true],
    ['callToAction', false],
  ] as const)('%s → %s', (key, expected) => {
    expect(metaAdOptionStandsDownObjectiveSeed(key)).toBe(expected);
  });
});

describe('the other optimization goals (#8094)', () => {
  const refusal = (optimizationGoal: string, objective: string, manual = false, leadForm = false) =>
    metaAdOptionsRefusal({ optimizationGoal }, objective, manual, leadForm);

  it.each([
    ['reach', 'traffic', false],
    ['THRUPLAY', 'awareness', false],
    ['QUALITY_LEAD', 'leads', true],
  ])('accepts %s on %s', (goal, objective, leadForm) => {
    expect(refusal(goal, objective, false, leadForm)).toBeNull();
  });

  it.each([
    ['THRUPLAY', 'traffic', false, false, 'must be one of Link clicks, Landing page views, Reach, Impressions'],
    ['LINK_CLICKS', 'awareness', false, false, 'must be one of Reach, Impressions, Ad recall lift, ThruPlay'],
    ['QUALITY_LEAD', 'leads', false, false, 'needs a lead form'],
    ['REACH', 'traffic', true, false, 'Choose link clicks or automatic bidding'],
    ['REACH', 'awareness', true, false, 'Choose automatic bidding'],
    ['REACH', 'conversions', false, false, 'applies only to'],
    ['VALUE', 'traffic', false, false, 'must be one of'],
  ])('refuses %s on %s (manual bidding %s, lead form %s)', (goal, objective, manual, leadForm, message) => {
    expect(refusal(goal, objective, manual, leadForm)?.message).toContain(message);
  });

  it('answers for a conversion event on leads from its own flag, and keeps only the lead events there (#8095)', () => {
    const enabled: MetaAdOptionsEnabled = { conversionEvent: true, websiteLeads: false };
    expect(metaAdOptionsEnabledFor(enabled, 'Leads').conversionEvent).toBe(false);
    expect(metaAdOptionsEnabledFor(enabled, 'conversions').conversionEvent).toBe(true);
    // Not offered to a caller who may not create a Leads campaign, whatever the deployment sends.
    expect(metaAdOptionsEnabledFor({ ...enabled, websiteLeads: true }, 'leads').conversionEvent).toBe(true);
    expect(metaAdOptionsEnabledFor({ ...enabled, websiteLeads: true }, 'leads', false).conversionEvent).toBe(false);
    // An access check that gave no answer is not a no: a chosen event waits with Retry rather than Clear.
    const unanswered = metaAdOptionsEnabledFor({ ...enabled, websiteLeads: true }, 'leads', null);
    expect(unanswered.conversionEvent).toBeNull();
    expect(metaAdOptionsEnabledFor(enabled, 'leads', null).conversionEvent).toBe(false);
    expect(metaAdOptionsBlock({ conversionEvent: 'LEAD' }, unanswered, 'ready', 'brief-1')?.kind).toBe('failed');
    expect(metaAdOptionsForObjective({ conversionEvent: 'LEAD' }, 'leads')).toEqual({ conversionEvent: 'LEAD' });
    expect(metaAdOptionsForObjective({ conversionEvent: 'PURCHASE' }, 'leads')).toEqual({});
    // Leaving Leads drops its event too: Conversions starts on its own default, or on none while that event is not sent.
    expect(metaAdOptionsAfterObjectiveChange({ conversionEvent: 'LEAD' }, 'leads', 'conversions', enabled)).toEqual({
      conversionEvent: 'COMPLETE_REGISTRATION',
    });
    expect(metaAdOptionsAfterObjectiveChange({ conversionEvent: 'LEAD' }, 'leads', 'conversions', { conversionEvent: false })).toEqual({});
    // A switch to Leads starts on the lead form, which an event would replace.
    expect(metaAdOptionsAfterObjectiveChange({ callToAction: 'SIGN_UP', conversionEvent: 'LEAD' }, 'traffic', 'leads', enabled)).toEqual({
      callToAction: 'SIGN_UP',
    });
  });

  it('answers each goal from the flag of its group', () => {
    const more: MetaAdOptionsEnabled = { optimizationGoal: false, moreOptimizationGoals: true };
    expect(metaAdOptionsForCreate({ optimizationGoal: 'reach' }, more)).toEqual({ optimizationGoal: 'REACH' });
    expect(metaAdOptionsForCreate({ optimizationGoal: 'LINK_CLICKS' }, more)).toEqual({});
    expect(metaAdOptionsWithoutUnsupported({ optimizationGoal: 'REACH' }, { optimizationGoal: true, moreOptimizationGoals: false })).toEqual({});
    expect(metaAdOptionsBlock({ optimizationGoal: 'REACH' }, { optimizationGoal: true }, 'pending', 'brief-1')?.kind).toBe('pending');
    expect(metaAdOptionsBlock({ optimizationGoal: 'REACH' }, more, 'ready', 'brief-1')).toBeNull();
  });

  it('clears a goal the new objective does not take, and keeps one it does', () => {
    expect(metaAdOptionsForObjective({ optimizationGoal: 'LINK_CLICKS' }, 'awareness')).toEqual({});
    expect(metaAdOptionsForObjective({ optimizationGoal: 'REACH' }, 'awareness')).toEqual({ optimizationGoal: 'REACH' });
  });
});
