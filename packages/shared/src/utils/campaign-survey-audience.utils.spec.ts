// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CAMPAIGN_SURVEY_AUDIENCE_NAME_MAX_LENGTH, CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH } from '../constants/campaign-survey-audience.constants';
import { buildCampaignSurveyAudiencePlan, campaignSurveyAudiencePartner, campaignSurveyCampaignName } from './campaign-survey-audience.utils';

describe('campaignSurveyCampaignName', () => {
  it('takes the first non-blank line', () => {
    expect(campaignSurveyCampaignName('\n\n  Open Data Survey 2026  \nDeadline is 14 December.')).toBe('Open Data Survey 2026');
  });

  it('is empty for text that is only blank lines, and for a non-string', () => {
    expect(campaignSurveyCampaignName('\n   \n')).toBe('');
    // @ts-expect-error -- models a non-string reaching the function at runtime
    expect(campaignSurveyCampaignName(undefined)).toBe('');
  });

  it('cuts an unbroken paragraph at a word boundary inside the cap', () => {
    const name = campaignSurveyCampaignName(`${'word '.repeat(80)}end`);
    expect(name.length).toBeLessThanOrEqual(CAMPAIGN_SURVEY_AUDIENCE_NAME_MAX_LENGTH);
    expect(name.endsWith('word')).toBe(true);
  });
});

describe('campaignSurveyAudiencePartner', () => {
  it.each([
    ['CNCF Annual Survey 2026', 'CNCF'],
    ['cncf annual survey', 'CNCF'],
    ['AI Security Study with OpenSSF', 'OpenSSF'],
    ['OpenSearch 2026 Study', 'OpenSearch'],
    ['FINOS State of OSS in Financial Services', 'FINOS'],
    ['Tech Talent: LF Europe edition', 'LF Europe'],
  ])('finds the partner in %j', (name, expected) => {
    expect(campaignSurveyAudiencePartner(name)).toBe(expected);
  });

  it('is empty when no partner is named', () => {
    expect(campaignSurveyAudiencePartner('Open Data Survey 2026')).toBe('');
  });

  it('does not match a partner name embedded in a longer word', () => {
    expect(campaignSurveyAudiencePartner('Precncfx study')).toBe('');
  });
});

describe('buildCampaignSurveyAudiencePlan', () => {
  it('sends a report promotion to the LF Research subscribers alone', () => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: 'World of Open Source 2026\nThe report covers...', stage: 'Report Promo' });
    expect(plan.request).toContain('Linux Foundation Research email subscription');
    expect(plan.request).toContain('"World of Open Source 2026" report promotion');
    expect(plan.request).not.toContain('newsletter');
    expect(plan.listSearchTerms).not.toContain('LF - Newsletter');
  });

  it('adds the newsletter base to a survey promotion', () => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: 'Open Data Survey 2026\nTake the survey.', stage: 'Survey Promo' });
    expect(plan.request).toContain('Linux Foundation newsletter OR');
    expect(plan.request).toContain('"Open Data Survey 2026" survey');
    expect(plan.listSearchTerms).toContain('LF - Newsletter');
    expect(plan.listSearchTerms).toContain('LF Research - Subscribers');
  });

  // The survey/report distinction has to reach the FIRST term: that is the one the typeahead opens with, and both
  // branches used to start with the research list, so the field looked the same whichever asset was promoted.
  it('leads a survey search with the newsletter list and a report search with the research list', () => {
    const survey = buildCampaignSurveyAudiencePlan({ sourceText: 'Open Data Survey 2026', stage: 'Survey Promo' });
    const report = buildCampaignSurveyAudiencePlan({ sourceText: 'Open Data Report 2026', stage: 'Report Promo' });
    expect(survey.listSearchTerms[0]).toBe('LF - Newsletter');
    expect(report.listSearchTerms[0]).toBe('LF Research - Subscribers');
  });

  // The audience tab only receives the picker's stage, and later series sends share the first send's audience, so a
  // follow-up-only suppression could never reach a send. The plan writes none for any stage.
  it.each(['Survey Promo', 'Survey Reminder', 'Survey Closing', 'Report Promo'] as const)('writes no follow-up suppression for a %s', (stage) => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: 'Open Data Survey 2026', stage });
    expect(plan.request).not.toContain('already clicked');
  });

  it('carves out a partner that runs its own send', () => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: 'CNCF Annual Survey 2026\nBody.', stage: 'Survey Promo' });
    expect(plan.partnerLabel).toBe('CNCF');
    expect(plan.request).toContain('suppress CNCF subscribers');
  });

  it('names no partner, and carves out nothing, when none is in the name', () => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: 'Open Data Survey 2026', stage: 'Survey Promo' });
    expect(plan.partnerLabel).toBe('');
    expect(plan.request).not.toContain('suppress');
  });

  it('still reads as English when the source text is empty', () => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: '', stage: 'Survey Promo' });
    expect(plan.campaignName).toBe('');
    expect(plan.request).toContain('for this survey.');
  });

  it.each(['Survey Promo', 'Survey Reminder', 'Survey Closing', 'Report Promo'] as const)('stays inside the upstream cap for a %s', (stage) => {
    const plan = buildCampaignSurveyAudiencePlan({ sourceText: `CNCF ${'x'.repeat(5000)}`, stage });
    expect(plan.request.length).toBeLessThanOrEqual(CAMPAIGN_SURVEY_AUDIENCE_REQUEST_MAX_LENGTH);
  });
});
