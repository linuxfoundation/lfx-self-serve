// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignGoogleLeadForm } from '../interfaces/campaign.interface';
import {
  googleAdsGoSerializedUrlBytes,
  googleLeadFormIssue,
  googleLeadFormRefusal,
  newGoogleLeadForm,
  normalizeGoogleLeadForm,
} from './campaign-google-lead-form.utils';

/**
 * One row per branch of campaign-service's `validateLeadFormExtensions` (`assets_leadform.go`), in its
 * order, plus the accept-cases that keep the mirror from over-refusing. This is the one judge the
 * Implement tab and the BFF both refuse by.
 */
const valid: CampaignGoogleLeadForm = {
  businessName: 'Linux Foundation',
  headline: 'Join KubeCon',
  description: 'Get the schedule and updates.',
  callToActionType: 'SIGN_UP',
  callToActionDescription: 'Get event updates',
  privacyPolicyUrl: 'https://www.linuxfoundation.org/legal/privacy-policy',
  fields: ['FULL_NAME', 'EMAIL'],
};

const judge = (patch: Partial<CampaignGoogleLeadForm>): string | null => googleLeadFormRefusal(normalizeGoogleLeadForm({ ...valid, ...patch }));

describe('googleLeadFormRefusal', () => {
  it.each<[string, Partial<CampaignGoogleLeadForm>, string | null]>([
    ['a complete form', {}, null],
    [
      'the limits exactly',
      { businessName: 'b'.repeat(25), headline: 'h'.repeat(30), description: 'd'.repeat(200), callToActionDescription: 'c'.repeat(30) },
      null,
    ],
    ['an emoji as one rune', { businessName: `${'b'.repeat(24)}🚀` }, null],
    ['a blank business name', { businessName: '  ' }, 'Enter the business name.'],
    ['a long business name', { businessName: 'b'.repeat(26) }, 'The business name is 26 characters — the limit is 25.'],
    ['a blank headline', { headline: '' }, 'Enter the headline.'],
    ['a long headline', { headline: 'h'.repeat(31) }, 'The headline is 31 characters — the limit is 30.'],
    ['a blank description', { description: '' }, 'Enter the description.'],
    ['a long description', { description: 'd'.repeat(201) }, 'The description is 201 characters — the limit is 200.'],
    ['blank button text', { callToActionDescription: '' }, 'Enter the button text.'],
    ['long button text', { callToActionDescription: 'c'.repeat(31) }, 'The button text is 31 characters — the limit is 30.'],
    ['no button', { callToActionType: '' }, 'Pick the button, such as Sign up — Google needs it.'],
    ['a lower-case button', { callToActionType: 'sign_up' }, expect.stringContaining('is not a button name') as unknown as string],
    ['no privacy policy', { privacyPolicyUrl: ' ' }, expect.stringContaining('Enter the privacy policy URL') as unknown as string],
    ['a relative privacy policy', { privacyPolicyUrl: '/privacy' }, expect.stringContaining('must be a full http') as unknown as string],
    [
      'a privacy policy with credentials',
      { privacyPolicyUrl: 'https://u:p@example.org/privacy' },
      expect.stringContaining('must be a full http') as unknown as string,
    ],
    [
      'a privacy policy over the byte limit',
      { privacyPolicyUrl: `https://example.org/${'p'.repeat(2070)}` },
      "The privacy policy URL is 2090 bytes as sent, with any non-ASCII path character escaped — Google's limit is 2084.",
    ],
    ['no questions', { fields: [] }, expect.stringContaining('Pick at least one question') as unknown as string],
    ['too many questions', { fields: Array.from({ length: 65 }, (_, i) => `F${i}`) }, 'The form asks 65 questions — at most 64 can be sent.'],
    ['a blank question', { fields: ['EMAIL', ' '] }, 'Question 2 is empty.'],
    ['a misspelt question', { fields: ['email'] }, expect.stringContaining('is not a question name') as unknown as string],
    ['a repeated question', { fields: ['EMAIL', 'EMAIL'] }, 'The form asks for EMAIL twice — Google shows one box per question.'],
    [
      'first name beside full name',
      { fields: ['FULL_NAME', 'FIRST_NAME', 'EMAIL'] },
      'Ask for Full name, or for First name and Last name — Google does not allow both.',
    ],
    ['last name beside full name', { fields: ['LAST_NAME', 'FULL_NAME'] }, expect.stringContaining('does not allow both') as unknown as string],
    ['first and last name without full name', { fields: ['FIRST_NAME', 'LAST_NAME', 'EMAIL'] }, null],
    [
      'a privacy policy whose non-ASCII path outgrows the limit once Go escapes it',
      { privacyPolicyUrl: `https://example.org/${'é'.repeat(350)}` },
      "The privacy policy URL is 2120 bytes as sent, with any non-ASCII path character escaped — Google's limit is 2084.",
    ],
    ['a thank-you headline alone', { postSubmitHeadline: 'Thanks' }, expect.stringContaining('both the thank-you headline') as unknown as string],
    ['a thank-you description alone', { postSubmitDescription: 'See you there' }, expect.stringContaining('both the thank-you headline') as unknown as string],
    ['a complete thank-you screen', { postSubmitHeadline: 'Thanks', postSubmitDescription: 'See you there' }, null],
    [
      'a long thank-you headline',
      { postSubmitHeadline: 't'.repeat(26), postSubmitDescription: 'ok' },
      'The thank-you headline is 26 characters — the limit is 25.',
    ],
    [
      'a long thank-you description',
      { postSubmitHeadline: 'ok', postSubmitDescription: 'd'.repeat(201) },
      'The thank-you description is 201 characters — the limit is 200.',
    ],
    ['a thank-you button alone', { postSubmitCallToActionType: 'VISIT_SITE' }, null],
    ['a misspelt thank-you button', { postSubmitCallToActionType: 'visit' }, expect.stringContaining('thank-you button') as unknown as string],
    ['an intent', { desiredIntent: 'HIGH_INTENT' }, null],
    ['a misspelt intent', { desiredIntent: 'high' }, expect.stringContaining('is not an intent name') as unknown as string],
    ['a long disclosure', { customDisclosure: 'x'.repeat(201) }, 'The custom disclosure is 201 characters — the limit is 200.'],
  ])('%s', (_name, patch, expected) => {
    expect(judge(patch)).toEqual(expected);
  });

  it('starts a new form with the button and two questions picked, refused only for the boxes left to type', () => {
    expect(googleLeadFormRefusal(normalizeGoogleLeadForm(newGoogleLeadForm()))).toBe('Enter the business name.');
  });
});

describe('googleLeadFormIssue', () => {
  it.each<[string, Partial<CampaignGoogleLeadForm>, keyof CampaignGoogleLeadForm]>([
    ['a blank headline', { headline: '' }, 'headline'],
    ['no privacy policy', { privacyPolicyUrl: '' }, 'privacyPolicyUrl'],
    ['a repeated question', { fields: ['EMAIL', 'EMAIL'] }, 'fields'],
    ['a thank-you description alone', { postSubmitDescription: 'See you' }, 'postSubmitHeadline'],
    ['a thank-you headline alone', { postSubmitHeadline: 'Thanks' }, 'postSubmitDescription'],
  ])('names the field of %s, so the editor can mark it invalid', (_name, patch, field) => {
    expect(googleLeadFormIssue(normalizeGoogleLeadForm({ ...valid, ...patch }))?.field).toBe(field);
  });
});

describe('googleAdsGoSerializedUrlBytes', () => {
  it.each<[string, string, number]>([
    ['plain ASCII, as typed', 'https://example.org/privacy?x=1#top', 35],
    ['an already escaped path, kept as typed', 'https://example.org/%C3%A9', 26],
    ['a non-ASCII path, each UTF-8 byte escaped', 'https://example.org/é', 26],
    ['a non-ASCII query, kept as typed', 'https://example.org/?q=é', 25],
    ['a space in the fragment, escaped', 'https://example.org/#a b', 26],
    ['a non-UTF-8 escape beside a non-ASCII path, one byte each', 'https://example.org/%FFé', 29],
  ])('%s', (_name, url, bytes) => {
    expect(googleAdsGoSerializedUrlBytes(url)).toBe(bytes);
  });
});

describe('normalizeGoogleLeadForm', () => {
  it('decodes a lone surrogate to U+FFFD, as the BFF and Go do', () => {
    expect(normalizeGoogleLeadForm({ ...valid, businessName: 'LF\ud800' }).businessName).toBe('LF\ufffd');
  });

  it('trims with Go spacing, omits blank optional fields and keeps blank questions to refuse by name', () => {
    expect(
      normalizeGoogleLeadForm({ ...valid, headline: '\u0085Join ', fields: [' EMAIL ', ''], postSubmitHeadline: ' ', desiredIntent: ' LOW_INTENT ' })
    ).toEqual({
      ...valid,
      headline: 'Join',
      fields: ['EMAIL', ''],
      desiredIntent: 'LOW_INTENT',
    });
  });
});
