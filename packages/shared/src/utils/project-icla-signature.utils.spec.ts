// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { ProjectIclaSignature } from '../interfaces/cla.interface';
import { iclaInvalidationReasonFrom, iclaInvalidationReasonText, iclaSignatureHandle, withIclaInvalidated } from './project-icla-signature.utils';

describe('iclaInvalidationReasonFrom', () => {
  it.each([
    ['a five-character reason', 'Typo.', 'Typo.'],
    ['surrounding whitespace, trimmed', '  Signed with a former employer address  ', 'Signed with a former employer address'],
    ['exactly 500 characters', 'a'.repeat(500), 'a'.repeat(500)],
    ['500 code points made of surrogate pairs', '😀'.repeat(500), '😀'.repeat(500)],
  ])('accepts %s', (_label, raw, expected) => {
    expect(iclaInvalidationReasonFrom(raw)).toBe(expected);
  });

  it.each([
    ['four characters', 'Typo'],
    ['five characters only after padding', '  abc  '],
    ['501 characters', 'a'.repeat(501)],
    ['an empty string', ''],
    ['a number', 12345],
    ['undefined', undefined],
    ['an object', { reason: 'Signed in error' }],
  ])('refuses %s', (_label, raw) => {
    expect(iclaInvalidationReasonFrom(raw)).toBeNull();
  });
});

describe('iclaInvalidationReasonText', () => {
  it('prefers the free-text note', () => {
    expect(iclaInvalidationReasonText('Should be covered by the company CCLA', 'should-be-corporate')).toBe('Should be covered by the company CCLA');
  });

  it('falls back to a label for the reason code when there is no note', () => {
    expect(iclaInvalidationReasonText('', 'signed-in-error')).toBe('Signed in error');
    expect(iclaInvalidationReasonText(null, 'should-be-corporate')).toBe('Should be covered by a corporate CLA');
  });

  it('shows an unknown reason code as EasyCLA sent it', () => {
    expect(iclaInvalidationReasonText(undefined, 'legal-hold')).toBe('legal-hold');
  });

  it('is null when EasyCLA has neither', () => {
    expect(iclaInvalidationReasonText(undefined, undefined)).toBeNull();
    expect(iclaInvalidationReasonText('  ', ' ')).toBeNull();
  });
});

describe('iclaSignatureHandle', () => {
  it('prefers the GitHub username, then the GitLab one', () => {
    expect(iclaSignatureHandle({ githubUsername: 'gh-user', gitlabUsername: 'gl-user' })).toBe('gh-user');
    expect(iclaSignatureHandle({ githubUsername: '', gitlabUsername: 'gl-user' })).toBe('gl-user');
    expect(iclaSignatureHandle({ githubUsername: '', gitlabUsername: '' })).toBe('');
  });
});

describe('withIclaInvalidated', () => {
  const row = (userId: string, status: 'active' | 'invalidated' = 'active'): ProjectIclaSignature => ({
    signatureId: `sig-${userId}`,
    userId,
    lfUsername: '',
    githubUsername: '',
    gitlabUsername: '',
    name: '',
    docusignName: '',
    email: 'contributor@example.org',
    signedOn: '2026-03-01',
    status,
    invalidatedAt: status === 'invalidated' ? '2026-01-01' : null,
    invalidatedBy: null,
    invalidationReason: status === 'invalidated' ? 'Earlier reason' : null,
  });

  it('marks only that active ICLA and keeps every other row and its order', () => {
    const rows = [row('a'), row('b'), row('c')];

    const next = withIclaInvalidated(rows, 'sig-b', 'Covered by the company CCLA', '2026-05-01T00:00:00Z');

    expect(next.map((signature) => signature.userId)).toEqual(['a', 'b', 'c']);
    expect(next[1]).toMatchObject({ status: 'invalidated', invalidatedAt: '2026-05-01T00:00:00Z', invalidationReason: 'Covered by the company CCLA' });
    expect(next[0]).toBe(rows[0]);
    expect(next[2]).toBe(rows[2]);
  });

  it('leaves an ICLA that is already invalidated as it was', () => {
    const rows = [row('a', 'invalidated')];

    expect(withIclaInvalidated(rows, 'sig-a', 'New reason', '2026-05-01')[0]).toBe(rows[0]);
  });

  it('leaves an ICLA the same contributor signed afterwards active', () => {
    const rows = [{ ...row('a'), signatureId: 'sig-a-new' }];

    expect(withIclaInvalidated(rows, 'sig-a', 'Covered by the company CCLA', '2026-05-01')[0]).toBe(rows[0]);
  });
});
