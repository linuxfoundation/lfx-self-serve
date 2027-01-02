// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaAdOptionViews } from './campaign-meta-ad-option-views.utils';

describe('metaAdOptionViews', () => {
  const all = { callToAction: true, conversionEvent: true, optimizationGoal: true } as const;
  const keys = (enabled: Record<string, boolean | null>, objective: string) => metaAdOptionViews(enabled, objective, false, false).map((v) => v.key);
  const disabled = (objective: string, manualBidding: boolean, leadForm: boolean, key: string) =>
    metaAdOptionViews(all, objective, manualBidding, leadForm)
      .find((v) => v.key === key)
      ?.options.filter((o) => o.disabled)
      .map((o) => o.value);

  it.each([
    // Each dropdown only on an explicit yes and where the objective takes it.
    [all, 'conversions', ['callToAction', 'conversionEvent']],
    [all, 'traffic', ['callToAction', 'optimizationGoal']],
    [all, 'awareness', ['callToAction']],
    [{ callToAction: null, conversionEvent: true }, 'conversions', ['conversionEvent']],
    [{ callToAction: false }, 'traffic', []],
  ])('with %j under %s offers %j', (enabled, objective, expected) => {
    expect(keys(enabled, objective)).toEqual(expected);
  });

  it("labels the options and names campaign-service's default for Not set", () => {
    const goal = metaAdOptionViews(all, 'traffic', false, false).find((v) => v.key === 'optimizationGoal');
    expect(goal?.notSetLabel).toBe('Not set (Link clicks)');
    expect(goal?.options.map((o) => o.label)).toEqual(['Link clicks', 'Landing page views']);
  });

  it("offers the attribution setting beside the conversion event, with its own labels and Meta's default for Not set (#7590)", () => {
    const views = metaAdOptionViews({ conversionEvent: true, attributionSetting: true }, 'conversions', false, false);
    expect(views.map((v) => v.key)).toEqual(['conversionEvent', 'attributionSetting']);
    expect(views[1].notSetLabel).toBe("Not set (Meta's default)");
    expect(views[1].options.map((o) => o.label)).toEqual([
      '1-day click',
      '7-day click',
      '1-day click, 1-day view',
      '7-day click, 1-day view',
      '1-day click, 1-day view, 1-day engaged-view',
      '7-day click, 1-day view, 1-day engaged-view',
    ]);
    expect(metaAdOptionViews({ attributionSetting: true }, 'traffic', false, false)).toEqual([]);
  });

  it('hides the conversion event a custom conversion replaces, and nothing else (#7979)', () => {
    const views = metaAdOptionViews({ ...all, attributionSetting: true }, 'conversions', false, false, true);
    expect(views.map((view) => view.key)).toEqual(['callToAction', 'attributionSetting']);
  });

  it.each([
    [{ optimizationGoal: true, moreOptimizationGoals: true }, 'traffic', false, ['Link clicks', 'Landing page views', 'Reach', 'Impressions'], 'Link clicks'],
    [{ optimizationGoal: false, moreOptimizationGoals: true }, 'traffic', false, ['Reach', 'Impressions'], 'Link clicks'],
    [{ moreOptimizationGoals: true }, 'awareness', false, ['Reach', 'Impressions', 'Ad recall lift', 'ThruPlay'], 'Reach'],
    [{ moreOptimizationGoals: true }, 'leads', true, ['Lead generation', 'Quality lead'], 'Lead generation'],
  ])('with %j under %s offers the goals whose own flag is on (#8094)', (enabled, objective, leadForm, labels, notSet) => {
    const [goal] = metaAdOptionViews(enabled, objective, false, leadForm);
    expect(goal.options.map((o) => o.label)).toEqual(labels);
    expect(goal.notSetLabel).toBe(`Not set (${notSet})`);
  });

  it('offers the lead events on leads, unless something else replaces the lead form (#8095)', () => {
    const [event] = metaAdOptionViews({ conversionEvent: true }, 'leads', false, true);
    expect(event.options.map((option) => option.value)).toEqual(['LEAD', 'COMPLETE_REGISTRATION', 'SUBMIT_APPLICATION', 'SUBSCRIBE']);
    expect(event.notSetLabel).toBe('Not set (use a lead form)');
    expect(metaAdOptionViews({ conversionEvent: true }, 'leads', false, false, false, false)[0].notSetLabel).toBe('Not set');
    expect(metaAdOptionViews({ conversionEvent: true }, 'leads', false, false, true)).toEqual([]);
  });

  it('offers no goal on leads without a lead form, and only link clicks under manual bidding (#8094)', () => {
    expect(metaAdOptionViews({ optimizationGoal: true, moreOptimizationGoals: true }, 'leads', false, false)).toEqual([]);
    const [goal] = metaAdOptionViews({ optimizationGoal: true, moreOptimizationGoals: true }, 'traffic', true, false);
    expect(goal.options.filter((o) => !o.disabled).map((o) => o.value)).toEqual(['LINK_CLICKS']);
  });

  it('disables landing page views only under manual bidding', () => {
    expect(disabled('traffic', true, false, 'optimizationGoal')).toEqual(['LANDING_PAGE_VIEWS']);
    expect(disabled('traffic', false, false, 'optimizationGoal')).toEqual([]);
  });

  it('disables the calls to action a lead form cannot carry only while one is sent', () => {
    expect(disabled('leads', false, true, 'callToAction')).toEqual([
      'BUY_TICKETS',
      'BOOK_NOW',
      'WATCH_MORE',
      'CONTACT_US',
      'GET_OFFER',
      'GET_DETAILS',
      'FIND_OUT_MORE',
    ]);
    expect(disabled('leads', false, false, 'callToAction')).toEqual([]);
  });
});
