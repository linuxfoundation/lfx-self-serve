// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { EmailBriefCopy } from '../interfaces/campaign.interface';
import { isStageableEmailCopy } from './campaign-email-copy-stageable.utils';

function copy(overrides: Partial<EmailBriefCopy> = {}): EmailBriefCopy {
  return {
    subject: 'Share your open data insights',
    preheader: 'Two minutes',
    body: '<p>Please take the survey.</p>',
    cta: 'Take the survey',
    ctaUrl: '',
    ...overrides,
  };
}

describe('isStageableEmailCopy', () => {
  it('accepts copy that carries both a subject and a body', () => {
    expect(isStageableEmailCopy(copy())).toBe(true);
  });

  it('refuses null and undefined', () => {
    expect(isStageableEmailCopy(null)).toBe(false);
    expect(isStageableEmailCopy(undefined)).toBe(false);
  });

  it('refuses a blank subject, which would leave the template subject line in place', () => {
    expect(isStageableEmailCopy(copy({ subject: '' }))).toBe(false);
    expect(isStageableEmailCopy(copy({ subject: '   ' }))).toBe(false);
  });

  it('refuses a body with no visible text, however much markup it carries', () => {
    expect(isStageableEmailCopy(copy({ body: '' }))).toBe(false);
    expect(isStageableEmailCopy(copy({ body: '   ' }))).toBe(false);
    expect(isStageableEmailCopy(copy({ body: '<p><span></span></p>' }))).toBe(false);
  });

  it('refuses the shape the survey series actually staged: an object with neither', () => {
    expect(isStageableEmailCopy(copy({ subject: '', preheader: '', body: '', cta: '', ctaUrl: '' }))).toBe(false);
  });

  it('does not require a preheader, which a generator may legitimately omit', () => {
    expect(isStageableEmailCopy(copy({ preheader: '' }))).toBe(true);
  });

  it('does not require a CTA', () => {
    expect(isStageableEmailCopy(copy({ cta: '', ctaUrl: '' }))).toBe(true);
  });

  it('tolerates missing fields on data that did not come from the generator', () => {
    expect(isStageableEmailCopy({ preheader: '', cta: '', ctaUrl: '' } as unknown as EmailBriefCopy)).toBe(false);
  });
});
