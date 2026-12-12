// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { parseEventRegistrationConfigEntry, validateRegistrationTemplate } from './registration-template-schema.utils';

type Raw = { questions: Record<string, Record<string, unknown>>; unmapped: Record<string, unknown>; registrationTypes: Record<string, string[]> } & Record<
  string,
  unknown
>;

const rule = (overrides: Record<string, unknown> = {}) => ({
  visibility: 'show',
  source: 'ask',
  required: false,
  order: 0,
  group: 'event',
  label: 'Label',
  match: { codes: [], textExact: [], textContains: [] },
  ...overrides,
});

const valid = (): Raw => ({
  questions: {
    dietary: rule({
      order: 10,
      source: 'remembered',
      group: 'private',
      sensitive: true,
      match: { codes: ['Dietary Needs Information'], textExact: [], textContains: ['dietary restrictions'] },
    }),
    'refund-policy': rule({
      order: 20,
      group: 'agreements',
      required: true,
      legalTextRef: 'legal/refund-policy',
      match: { codes: [], textExact: [], textContains: ['basic refund policy'] },
    }),
    'cancellation-reason': rule({ order: 30, visibility: 'hide', match: { codes: ['Reason for cancellation'], textExact: [], textContains: [] } }),
  },
  unmapped: { visibility: 'show', required: false, source: 'ask' },
  registrationTypes: { public: ['Attendee', 'Academic'], internal: ['Speaker'], handoff: ['Academic'] },
});

const problems = (raw: unknown) => validateRegistrationTemplate(raw).problems.join('\n');

describe('validateRegistrationTemplate', () => {
  it('accepts the documented template shape and keeps the sensitive flag', () => {
    const result = validateRegistrationTemplate(valid());
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
    expect(result.template?.questions['dietary'].sensitive).toBe(true);
  });

  it('defaults the match lists so a rule can name only a code', () => {
    const raw = valid();
    raw.questions['dietary'].match = { codes: ['X'] };
    const result = validateRegistrationTemplate(raw);
    expect(result.template?.questions['dietary'].match).toEqual({ codes: ['X'], textExact: [], textContains: [] });
  });

  describe('strict validation (D7)', () => {
    it.each([
      ['visibility', 'maybe'],
      ['source', 'guess'],
      ['group', 'misc'],
    ])('rejects an unknown %s value', (field, value) => {
      const raw = valid();
      raw.questions['dietary'][field] = value;
      expect(problems(raw)).toContain(`questions.dietary.${field}`);
    });

    it('rejects an unknown source on the unmapped default', () => {
      const raw = valid();
      raw.unmapped['source'] = 'guess';
      expect(problems(raw)).toContain('unmapped.source');
    });

    it('rejects a hidden unmapped default that is required', () => {
      const raw = valid();
      raw.unmapped['visibility'] = 'hide';
      raw.unmapped['required'] = true;
      expect(problems(raw)).toContain('a hidden question cannot be required');
    });

    it('accepts a hidden unmapped default that is optional', () => {
      const raw = valid();
      raw.unmapped['visibility'] = 'hide';
      expect(problems(raw)).toBe('');
    });

    it('rejects question keys that differ only by case', () => {
      const raw = valid();
      raw.questions['Dietary'] = rule({ order: 99 });
      expect(problems(raw)).toContain('duplicates "dietary"');
    });

    it('rejects a key with surrounding whitespace instead of trimming it into a duplicate', () => {
      const raw = valid();
      raw.questions[' dietary '] = rule({ order: 99 });
      expect(problems(raw)).toContain('leading or trailing whitespace');
    });

    it.each([[' dietary'], ['dietary '], ['\tcoc']])('rejects the key %j with surrounding whitespace', (key) => {
      const raw = valid();
      raw.questions[key] = rule({ order: 99 });
      expect(validateRegistrationTemplate(raw).ok).toBe(false);
    });

    it('rejects unknown keys at the root, in a rule, in match, in unmapped and in registrationTypes', () => {
      expect(validateRegistrationTemplate({ ...valid(), extra: true }).ok).toBe(false);
      const inRule = valid();
      inRule.questions['dietary']['extra'] = 1;
      expect(validateRegistrationTemplate(inRule).ok).toBe(false);
      const inMatch = valid();
      (inMatch.questions['dietary']['match'] as Record<string, unknown>)['regex'] = ['.*'];
      expect(validateRegistrationTemplate(inMatch).ok).toBe(false);
      const inUnmapped = valid();
      inUnmapped.unmapped['reuse'] = 'never';
      expect(validateRegistrationTemplate(inUnmapped).ok).toBe(false);
      const inTypes = valid();
      (inTypes.registrationTypes as Record<string, unknown>)['vip'] = [];
      expect(validateRegistrationTemplate(inTypes).ok).toBe(false);
    });

    it('rejects the retired #6563 rule shape', () => {
      const raw = valid();
      raw.questions['dietary'] = { profileField: 'dietary', required: false, reuse: 'profile' };
      expect(validateRegistrationTemplate(raw).ok).toBe(false);
    });

    it.each(['unmapped', 'registrationTypes'])('requires %s', (field) => {
      const raw: Record<string, unknown> = valid();
      delete raw[field];
      expect(validateRegistrationTemplate(raw).ok).toBe(false);
    });

    it('rejects a non-object', () => {
      expect(validateRegistrationTemplate(null).ok).toBe(false);
    });
  });

  describe('consistency rules', () => {
    it('rejects a hidden question that is required or hands off', () => {
      const required = valid();
      required.questions['cancellation-reason']['required'] = true;
      expect(problems(required)).toContain('a hidden question cannot be required');
      const handoff = valid();
      handoff.questions['cancellation-reason']['handoff'] = true;
      expect(problems(handoff)).toContain('a hidden question cannot hand off');
    });

    it('allows a legal text reference only in the agreements group', () => {
      const raw = valid();
      raw.questions['dietary']['legalTextRef'] = 'legal/x';
      expect(problems(raw)).toContain('questions.dietary.legalTextRef');
    });

    it('rejects a code or exact text claimed by two keys, and a duplicate order', () => {
      const code = valid();
      code.questions['other'] = rule({ order: 99, match: { codes: ['dietary needs information'], textExact: [], textContains: [] } });
      expect(problems(code)).toContain('code:dietary needs information is matched by both "dietary" and "other"');
      const text = valid();
      text.questions['a'] = rule({ order: 98, match: { codes: [], textExact: ['test'], textContains: [] } });
      text.questions['b'] = rule({ order: 99, match: { codes: [], textExact: ['test'], textContains: [] } });
      expect(problems(text)).toContain('text:test is matched by both "a" and "b"');
      const order = valid();
      order.questions['other'] = rule({ order: 10 });
      expect(problems(order)).toContain('order 10 is used by both "dietary" and "other"');
    });

    it('rejects a text pattern that is not normalized, because it could never match', () => {
      const raw = valid();
      raw.questions['dietary'].match = { codes: [], textExact: [], textContains: ['Dietary Restrictions?'] };
      expect(problems(raw)).toContain('must be normalized');
    });

    it('rejects an empty label, a negative order and a padded code', () => {
      const raw = valid();
      raw.questions['dietary']['label'] = '  ';
      raw.questions['dietary']['order'] = -1;
      raw.questions['dietary']['match'] = { codes: [' padded'] };
      const text = problems(raw);
      expect(text).toContain('questions.dietary.label');
      expect(text).toContain('questions.dietary.order');
      expect(text).toContain('questions.dietary.match.codes.0');
    });

    it('rejects showForTypes that is empty, padded-blank, or on a hidden question', () => {
      const empty = valid();
      empty.questions['dietary']['showForTypes'] = [];
      expect(problems(empty)).not.toBe('');
      const blank = valid();
      blank.questions['dietary']['showForTypes'] = ['  '];
      expect(problems(blank)).not.toBe('');
      const hidden = valid();
      hidden.questions['cancellation-reason']['showForTypes'] = ['Individual'];
      expect(problems(hidden)).toContain('a hidden question cannot name registration types');
    });

    it('accepts showForTypes on a shown question', () => {
      const ok = valid();
      ok.questions['dietary']['showForTypes'] = ['Individual'];
      expect(problems(ok)).toBe('');
    });

    it('rejects a registration type that is both public and internal, or a handoff type that is not public', () => {
      const both = valid();
      both.registrationTypes['internal'] = ['attendee'];
      expect(problems(both)).toContain('listed as both public and internal');
      const handoff = valid();
      handoff.registrationTypes['handoff'] = ['Speaker'];
      expect(problems(handoff)).toContain('must also be listed as public');
    });
  });
});

describe('the committed registration template', () => {
  const raw = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../apps/lfx-one/content/registration/registration-template.json'), 'utf8'));

  it('validates', () => {
    const result = validateRegistrationTemplate(raw);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('never shows the questions D3 hides, and keeps consent text out of the file', () => {
    const { template } = validateRegistrationTemplate(raw);
    for (const key of ['cancellation-reason', 'cancellation-vat', 'speaker-phone-country-code', 'speaker-phone-number', 'placeholder-test']) {
      expect(template?.questions[key].visibility).toBe('hide');
    }
    expect(template?.questions['refund-policy']).toMatchObject({ required: true, legalTextRef: expect.stringMatching(/^legal\//) });
    expect(template?.questions['terms-code-of-conduct']).toMatchObject({ required: true });
    expect(template?.questions['academic-id-upload'].handoff).toBe(true);
  });

  it('marks dietary, accessibility and emergency contact sensitive and requires nothing else but the two agreements', () => {
    const { template } = validateRegistrationTemplate(raw);
    const questions = Object.entries(template?.questions ?? {});
    expect(
      questions
        .filter(([, r]) => r.sensitive)
        .map(([key]) => key)
        .sort()
    ).toEqual(['accessibility', 'accessibility-details', 'dietary', 'emergency-contact-name', 'emergency-contact-phone']);
    expect(
      questions
        .filter(([, r]) => r.required)
        .map(([key]) => key)
        .sort()
    ).toEqual(['refund-policy', 'terms-code-of-conduct']);
  });
});

describe('parseEventRegistrationConfigEntry', () => {
  it('keeps the display fields of a pinned test event and rejects an empty or oversized one', () => {
    const entry = parseEventRegistrationConfigEntry({
      enabled: true,
      lfxEventId: 'lfmTest01',
      name: ' Test Event ',
      startDate: '2027-03-01T00:00:00Z',
      location: 'Test City',
    });

    expect(entry).toMatchObject({ lfxEventId: 'lfmTest01', name: 'Test Event', startDate: '2027-03-01T00:00:00Z', location: 'Test City' });
    // A bad display field is dropped; it must not disable the event's registration.
    expect(parseEventRegistrationConfigEntry({ enabled: true, name: '' })?.name).toBeUndefined();
    expect(parseEventRegistrationConfigEntry({ enabled: true, name: 'x'.repeat(201), startDate: 5 })).toMatchObject({ enabled: true });
    expect(parseEventRegistrationConfigEntry({ enabled: true, name: 'x'.repeat(201) })?.name).toBeUndefined();
  });

  const id = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';

  it('keeps an optional slug and rejects one that is not a slug', () => {
    expect(parseEventRegistrationConfigEntry({ slug: 'test-one-page-form-2027', enabled: true, cventEventId: id })?.slug).toBe('test-one-page-form-2027');
    expect(parseEventRegistrationConfigEntry({ enabled: true, cventEventId: id })?.slug).toBeUndefined();
    expect(parseEventRegistrationConfigEntry({ slug: 'Not A Slug', enabled: true, cventEventId: id })).toBeNull();
  });

  it('accepts the documented entry', () => {
    const entry = parseEventRegistrationConfigEntry({
      enabled: true,
      testersOnly: true,
      cventEventId: id,
      registrationTypes: ['Attendee'],
      questions: { 'd6a53bac-1f07-4fe2-b902-834952bd2670': 'dietary' },
    });
    expect(entry).toEqual({
      enabled: true,
      testersOnly: true,
      cventEventId: id,
      registrationTypes: ['Attendee'],
      questions: { 'd6a53bac-1f07-4fe2-b902-834952bd2670': 'dietary' },
    });
  });

  it('defaults registrationTypes and questions to empty', () => {
    const entry = parseEventRegistrationConfigEntry({ enabled: true, cventEventId: id });
    expect(entry?.registrationTypes).toEqual([]);
    expect(entry?.questions).toEqual({});
  });

  it('rejects a question map whose key has surrounding whitespace', () => {
    expect(
      parseEventRegistrationConfigEntry({ enabled: true, cventEventId: id, questions: { ' d6a53bac-1f07-4fe2-b902-834952bd2670 ': 'dietary' } })
    ).toBeNull();
  });

  it('ignores memberCodes (parked) without failing', () => {
    const entry = parseEventRegistrationConfigEntry({ enabled: true, cventEventId: id, memberCodes: [{ code: 'X', foundation: 'f' }] });
    expect(entry).not.toBeNull();
    expect(entry).not.toHaveProperty('memberCodes');
  });

  it('allows a missing cventEventId so the caller can report it', () => {
    expect(parseEventRegistrationConfigEntry({ enabled: true })?.cventEventId).toBeUndefined();
  });

  it.each([
    ['a non-boolean enabled', { enabled: 'yes' }],
    ['an event id that is not a plain id', { enabled: true, cventEventId: '../x' }],
    ['a question map with a non-string value', { enabled: true, questions: { a: 1 } }],
    ['registrationTypes that is not a list', { enabled: true, registrationTypes: 'Attendee' }],
    ['null', null],
  ])('rejects %s', (_label, raw) => {
    expect(parseEventRegistrationConfigEntry(raw)).toBeNull();
  });
});
