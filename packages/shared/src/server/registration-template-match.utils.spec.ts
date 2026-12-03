// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { RegistrationTemplate } from '../interfaces/event-registration.interface';
import {
  classifyRegistrationType,
  findTemplateQuestion,
  isHandoffRegistrationType,
  matchRegistrationQuestion,
  questionAppliesToRegistrationType,
  normalizeRegistrationText,
} from './registration-template-match.utils';
import { validateRegistrationTemplate } from './registration-template-schema.utils';

const rule = (order: number, match: Partial<{ codes: string[]; textExact: string[]; textContains: string[] }>) => ({
  visibility: 'show' as const,
  source: 'ask' as const,
  required: false,
  order,
  group: 'event' as const,
  label: `rule ${order}`,
  match: { codes: [], textExact: [], textContains: [], ...match },
});

const template: RegistrationTemplate = {
  questions: {
    'by-text': rule(10, { textContains: ['dietary'] }),
    'by-code': rule(20, { codes: ['Dietary Needs Information'] }),
    exact: rule(30, { textExact: ['test'] }),
    'refund-policy': rule(40, { textContains: ['basic refund policy'] }),
  },
  unmapped: { visibility: 'show', required: false, source: 'ask' },
  registrationTypes: {
    public: ['Attendee', 'Corporate', 'Day Pass', 'Request an Invitation'],
    internal: ['Speaker', 'Sponsor', 'LF Staff', 'VENDEVSTFF', 'Child Care'],
    handoff: ['Academic'],
  },
};

const question = (overrides: Partial<{ id: string; code: string | null; text: string }>) => ({ id: 'q1', code: null, text: 'Anything', ...overrides });

describe('normalizeRegistrationText', () => {
  it('lower-cases and reduces punctuation and merge tags to single spaces', () => {
    expect(normalizeRegistrationText('Please note: {[E-CUSTOM TAG:4.3 BASIC REFUND POLICY]}')).toBe('please note e custom tag 4 3 basic refund policy');
    expect(normalizeRegistrationText('  Dietary   Restrictions? ')).toBe('dietary restrictions');
    expect(normalizeRegistrationText('???')).toBe('');
  });
});

describe('matchRegistrationQuestion', () => {
  it('matches by code, case-insensitively and ignoring padding', () => {
    expect(matchRegistrationQuestion(question({ code: ' dietary needs information ', text: 'Something else' }), template)).toBe('by-code');
  });

  it('prefers a code match over a text match on an earlier key', () => {
    expect(matchRegistrationQuestion(question({ code: 'Dietary Needs Information', text: 'Dietary Restrictions' }), template)).toBe('by-code');
  });

  it('falls back to text when the code is absent or unknown', () => {
    expect(matchRegistrationQuestion(question({ text: 'Dietary Restrictions' }), template)).toBe('by-text');
    expect(matchRegistrationQuestion(question({ code: 'UNKNOWN', text: 'Dietary Restrictions' }), template)).toBe('by-text');
  });

  it('matches exact text only on the whole normalized text', () => {
    expect(matchRegistrationQuestion(question({ text: ' Test ' }), template)).toBe('exact');
    expect(matchRegistrationQuestion(question({ text: 'The latest news' }), template)).toBeNull();
  });

  it('matches text through a Cvent merge tag', () => {
    expect(matchRegistrationQuestion(question({ text: 'Please note: {[E-CUSTOM TAG:4.3 BASIC REFUND POLICY]}' }), template)).toBe('refund-policy');
  });

  it('returns null when nothing matches or the text has no letters or digits', () => {
    expect(matchRegistrationQuestion(question({ text: 'Zip code' }), template)).toBeNull();
    expect(matchRegistrationQuestion(question({ text: '???' }), template)).toBeNull();
  });

  it('lets the event override win over code and text, resolving the id and key case-insensitively', () => {
    const matched = matchRegistrationQuestion(question({ id: 'ABC', code: 'Dietary Needs Information' }), template, { abc: 'EXACT' });
    expect(matched).toBe('exact');
  });

  it('ignores an override naming an unknown key', () => {
    expect(matchRegistrationQuestion(question({ id: 'abc', text: 'Dietary' }), template, { abc: 'nope' })).toBe('by-text');
  });
});

describe('findTemplateQuestion', () => {
  it('resolves a key case-insensitively', () => {
    expect(findTemplateQuestion(template, 'EXACT')?.order).toBe(30);
    expect(findTemplateQuestion(template, 'missing')).toBeUndefined();
  });
});

describe('classifyRegistrationType', () => {
  const type = (name: string, code = name) => ({ name, code });

  it.each([
    ['Attendee', 'public'],
    ['attendee', 'public'],
    ['Attendee (Credit Transfer)', 'public'],
    ['Corporate (Tax Exempt)', 'public'],
    ['Day Pass Thursday', 'public'],
    ['Request an Invitation', 'public'],
    ['Speaker', 'internal'],
    ['Keynote Speaker', 'internal'],
    ['Attendee Speaker', 'internal'],
    ['Attendee (Speaker)', 'internal'],
    ['Corporate (LF Staff)', 'internal'],
    ['Corporate Sponsor Comp', 'internal'],
    ['Individual - LF Staff', 'internal'],
    ['Attendee (Credit Transfer) Speaker', 'internal'],
    ['Academic Speaker', 'internal'],
    ['LF Staff', 'internal'],
    ['Child Care Friday', 'internal'],
    ['Scholarship Recipient Attendee', 'unlisted'],
    ['VIP', 'unlisted'],
  ])('classifies %s as %s', (name, expected) => {
    expect(classifyRegistrationType(type(name), template)).toBe(expected);
  });

  it('matches on the code as well as the name', () => {
    expect(classifyRegistrationType({ name: 'Vendor / Event Staff', code: 'VENDEVSTFF' }, template)).toBe('internal');
  });

  it('checks internal entries against the full name and code, parentheticals included', () => {
    expect(classifyRegistrationType({ name: 'Attendee (Speaker)', code: 'ATSP' }, template)).toBe('internal');
    expect(classifyRegistrationType({ name: 'Corporate (LF Staff)', code: 'CORPSTAFF' }, template)).toBe('internal');
    expect(classifyRegistrationType({ name: 'Corporate', code: 'Corporate (LF Staff)' }, template)).toBe('internal');
  });

  it('still reads a harmless parenthetical as the public type', () => {
    expect(classifyRegistrationType({ name: 'Attendee (Credit Transfer)', code: 'ATCT' }, template)).toBe('public');
  });

  it('lets internal win when a type matches both lists', () => {
    const both: RegistrationTemplate = { ...template, registrationTypes: { ...template.registrationTypes, public: ['Speaker'] } };
    expect(classifyRegistrationType(type('Speaker'), both)).toBe('internal');
  });

  it('flags handoff types', () => {
    expect(isHandoffRegistrationType(type('Academic (Tax Exempt)'), template)).toBe(true);
    expect(isHandoffRegistrationType(type('Attendee'), template)).toBe(false);
  });
});

describe('questionAppliesToRegistrationType', () => {
  it('applies to every type without a rule', () => {
    expect(questionAppliesToRegistrationType(undefined, { name: 'Attendee', code: 'Attendee' })).toBe(true);
    expect(questionAppliesToRegistrationType([], { name: 'Attendee', code: 'Attendee' })).toBe(true);
  });

  it('applies only to the named types, by name or code', () => {
    expect(questionAppliesToRegistrationType(['Individual'], { name: 'Individual', code: 'IND' })).toBe(true);
    expect(questionAppliesToRegistrationType(['Individual'], { name: 'Individual (Tax Exempt)', code: 'INDTE' })).toBe(true);
    expect(questionAppliesToRegistrationType(['IND'], { name: 'Solo', code: 'IND' })).toBe(true);
    expect(questionAppliesToRegistrationType(['Individual'], { name: 'Corporate', code: 'CORP' })).toBe(false);
  });
});

describe('the committed template over the Cvent matrix questions', () => {
  const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../apps/lfx-one/content/registration/registration-template.json'), 'utf8'));
  const committed = validateRegistrationTemplate(raw).template as RegistrationTemplate;
  const match = (text: string, code: string | null = null) => matchRegistrationQuestion({ id: 'q', code, text }, committed);

  it.each([
    ['Dietary Restrictions', 'Dietary Needs Information', 'dietary'],
    ['Shirt Size', 'Shirt Information', 'shirt-size'],
    ['Registration VAT Number', 'VATNUMBER', 'registration-vat'],
    ['Cancellation VAT Number', 'VATNUMBER2', 'cancellation-vat'],
    ['Reason for cancellation', 'Reason for cancellation', 'cancellation-reason'],
    ['Speaker Phone Number', 'Speaker Phone Number', 'speaker-phone-number'],
    ['ADA Question - Additional Details', 'ADA Question - Additional Deta', 'accessibility-details'],
    ['Media Communications', 'Media Communications', 'media-communications'],
    ['Github Handle', 'GitHub', 'github'],
  ])('matches %j by code to %s', (text, code, key) => {
    expect(match(text, code)).toBe(key);
  });

  it.each([
    ['Emergency Contact Name', 'emergency-contact-name'],
    ['Emergency Contact Phone', 'emergency-contact-phone'],
    ['LF or Training Consent', 'lf-training-consent'],
    ['Academic ID Upload', 'academic-id-upload'],
    ['Please upload a valid copy of your institution-issued ID with expiration date', 'academic-id-upload'],
    ['Please note: {[E-CUSTOM TAG:2.0 ACADEMIC UPLOAD CONSENT]}', 'academic-consent'],
    ['Please note: {[E-CUSTOM TAG:4.3 BASIC REFUND POLICY]}', 'refund-policy'],
    ['Do you have a disability that we should be mindful of as we try to accommodate everyone', 'accessibility'],
    ['Test', 'placeholder-test'],
    [
      'The Individual Registration type is for registrants who are currently not working for a company, work for a non-profit or research institution, or are attending at their own expense',
      'individual-attestation',
    ],
    ['How many KubeCon + CloudNativeCons have you attended in the past?', 'past-attendance'],
  ])('matches %j by text to %s (no code on these in the matrix)', (text, key) => {
    expect(match(text)).toBe(key);
  });

  it('limits the Individual attestation to the Individual registration type', () => {
    expect(committed.questions['individual-attestation'].showForTypes).toEqual(['Individual']);
  });

  it('leaves unknown questions unmatched', () => {
    expect(match('Would you recommend CNCF to other open source projects, and why?')).toBeNull();
  });
});
