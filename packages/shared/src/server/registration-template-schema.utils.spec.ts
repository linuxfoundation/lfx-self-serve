// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { parseEventRegistrationConfigEntry, validateRegistrationTemplate } from './registration-template-schema.utils';

const valid = () => ({
  questions: {
    dietary: { profileField: 'dietary', required: false, reuse: 'profile' },
    accessibility: { profileField: 'accessibility', required: false, reuse: 'profile', sensitive: true },
    coc: { profileField: null, required: true, reuse: 'never' },
  },
  unmapped: { required: false, reuse: 'event-only' },
});

describe('validateRegistrationTemplate', () => {
  it('accepts the documented template shape', () => {
    const result = validateRegistrationTemplate(valid());
    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
    expect(result.template?.questions['accessibility'].sensitive).toBe(true);
  });

  it('rejects an unknown reuse mode', () => {
    const raw = valid();
    (raw.questions.dietary as { reuse: string }).reuse = 'forever';
    const result = validateRegistrationTemplate(raw);
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('questions.dietary.reuse');
  });

  it('rejects question keys that differ only by case', () => {
    const raw = valid();
    (raw.questions as Record<string, unknown>)['Dietary'] = { profileField: null, required: false, reuse: 'never' };
    const result = validateRegistrationTemplate(raw);
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('duplicates "dietary"');
  });

  it('rejects a key with surrounding whitespace instead of trimming it into a duplicate', () => {
    const raw = valid();
    (raw.questions as Record<string, unknown>)[' dietary '] = { profileField: null, required: true, reuse: 'never' };
    const result = validateRegistrationTemplate(raw);
    expect(result.ok).toBe(false);
    expect(result.problems.join('\n')).toContain('leading or trailing whitespace');
  });

  it.each([[' dietary'], ['dietary '], ['\tcoc']])('rejects the key %j with surrounding whitespace', (key) => {
    const raw = valid();
    (raw.questions as Record<string, unknown>)[key] = { profileField: null, required: false, reuse: 'never' };
    expect(validateRegistrationTemplate(raw).ok).toBe(false);
  });

  it('requires the unmapped default', () => {
    const raw: Record<string, unknown> = valid();
    delete raw['unmapped'];
    expect(validateRegistrationTemplate(raw).ok).toBe(false);
  });

  it('rejects unknown keys instead of ignoring them', () => {
    expect(validateRegistrationTemplate({ ...valid(), extra: true }).ok).toBe(false);
    const raw = valid();
    (raw.questions.coc as Record<string, unknown>)['extra'] = 1;
    expect(validateRegistrationTemplate(raw).ok).toBe(false);
  });

  it('rejects a non-object', () => {
    expect(validateRegistrationTemplate(null).ok).toBe(false);
  });
});

describe('parseEventRegistrationConfigEntry', () => {
  const id = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';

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
