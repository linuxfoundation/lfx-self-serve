// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { describe, expect, it } from 'vitest';

import { ServiceValidationError } from '../errors';
import { applyFormationSources, validateFormationSourcesBody } from './formation-sources.helper';

const COMMITTEE = '11111111-1111-4111-8111-111111111111';
const LIST = '22222222-2222-4222-8222-222222222222';

describe('validateFormationSourcesBody', () => {
  it.each([
    ['one marker', { formation_committee_uid: COMMITTEE }, { formation_committee_uid: COMMITTEE }],
    [
      'both markers',
      { formation_committee_uid: COMMITTEE, formation_mailing_list_uid: LIST },
      { formation_committee_uid: COMMITTEE, formation_mailing_list_uid: LIST },
    ],
    ['a numeric mailing list id (v1 lists)', { formation_mailing_list_uid: '157996' }, { formation_mailing_list_uid: '157996' }],
    ['an empty string clears', { formation_mailing_list_uid: '' }, { formation_mailing_list_uid: '' }],
    ['null counts as clear', { formation_committee_uid: null }, { formation_committee_uid: '' }],
    ['surrounding whitespace is trimmed', { formation_committee_uid: ` ${COMMITTEE} ` }, { formation_committee_uid: COMMITTEE }],
  ])('accepts %s', (_name, body, expected) => {
    expect(validateFormationSourcesBody(body)).toEqual(expected);
  });

  it.each([
    ['a missing body', undefined],
    ['an array', []],
    ['an empty object', {}],
    ['an unknown key', { formation_committee_uid: COMMITTEE, stage: 'Active' }],
    ['a non-string value', { formation_committee_uid: 7 }],
    ['a committee id that is not a uuid', { formation_committee_uid: '157996' }],
    ['a mailing list id with a space', { formation_mailing_list_uid: '157 996' }],
    ['a mailing list id with a slash', { formation_mailing_list_uid: 'a/b' }],
    ['a mailing list id longer than 128 characters', { formation_mailing_list_uid: 'a'.repeat(129) }],
  ])('rejects %s with a 400', (_name, body) => {
    expect(() => validateFormationSourcesBody(body)).toThrow(ServiceValidationError);
  });
});

describe('formation_lead (#7827)', () => {
  const lead = { name: 'Pat Lead', email: 'pat.lead@example.test' };

  it('accepts a name and email, trimmed', () => {
    expect(validateFormationSourcesBody({ formation_lead: { name: '  Pat Lead ', email: ` ${lead.email} ` } })).toEqual({ formation_lead: lead });
  });

  it('accepts {} as a clear', () => {
    expect(validateFormationSourcesBody({ formation_lead: {} })).toEqual({ formation_lead: {} });
  });

  it.each([
    ['null', null],
    ['a string', 'Pat Lead'],
    ['an array', []],
    ['a missing email', { name: 'Pat Lead' }],
    ['a blank name', { name: ' ', email: lead.email }],
    ['a malformed email', { name: 'Pat Lead', email: 'pat.lead' }],
    ['an unknown subkey', { ...lead, username: 'patlead' }],
    ['an over-long name', { name: 'a'.repeat(201), email: lead.email }],
  ])('rejects %s with a 400', (_name, value) => {
    expect(() => validateFormationSourcesBody({ formation_lead: value })).toThrow(ServiceValidationError);
  });

  it('replaces the stored lead, sends {} to clear it, and leaves it alone when not sent', () => {
    const stored = { uid: 'p1', formation_lead: { name: 'Sam Old', email: 'sam.old@example.test', avatar: 'https://example.test/a.png' } };

    expect(applyFormationSources(stored, { formation_lead: lead })['formation_lead']).toEqual(lead);
    expect(applyFormationSources(stored, { formation_lead: {} })['formation_lead']).toEqual({});
    expect(applyFormationSources(stored, { formation_committee_uid: COMMITTEE })['formation_lead']).toEqual(stored.formation_lead);
  });
});

describe('applyFormationSources', () => {
  const stored = { uid: 'p1', writers: [{ email: 'a@example.test', username: '' }], announcement_date: '', formation_committee_uid: COMMITTEE };

  it('keeps everything stored and changes only the marker in the edits', () => {
    const merged = applyFormationSources(stored, { formation_mailing_list_uid: LIST });

    expect(merged).toMatchObject({ uid: 'p1', formation_committee_uid: COMMITTEE, formation_mailing_list_uid: LIST });
    expect(merged['writers']).toHaveLength(1);
  });

  it('sends a cleared marker as an empty string, never null (upstream reads null as "omitted" and would keep the stored value)', () => {
    const merged = applyFormationSources(stored, { formation_committee_uid: '' });

    expect(merged['formation_committee_uid']).toBe('');
  });

  it('leaves a marker that was never set absent, so an absent key keeps it unset upstream', () => {
    const merged = applyFormationSources({ uid: 'p1' }, { formation_committee_uid: COMMITTEE });

    expect(merged).not.toHaveProperty('formation_mailing_list_uid');
  });

  it('drops a null marker read back from upstream instead of sending it', () => {
    const merged = applyFormationSources({ uid: 'p1', formation_mailing_list_uid: null }, { formation_committee_uid: COMMITTEE });

    expect(merged).not.toHaveProperty('formation_mailing_list_uid');
  });

  it('turns the other empty strings in the stored document into null, as the staff settings write does', () => {
    const merged = applyFormationSources(stored, { formation_mailing_list_uid: LIST });

    expect(merged['announcement_date']).toBeNull();
  });
});
