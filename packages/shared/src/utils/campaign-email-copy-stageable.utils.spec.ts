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

/** The copy judged with its own body as the staged one -- what a caller passes when sanitising changes nothing. */
function stageable(value: EmailBriefCopy | null | undefined): boolean {
  return isStageableEmailCopy(value, value?.body ?? '');
}

describe('isStageableEmailCopy', () => {
  it('accepts copy that carries both a subject and a body', () => {
    expect(stageable(copy())).toBe(true);
  });

  it('refuses null and undefined', () => {
    expect(stageable(null)).toBe(false);
    expect(stageable(undefined)).toBe(false);
  });

  it('refuses a subject the controller sanitizes to nothing: invisible characters or bare markup', () => {
    expect(stageable(copy({ subject: '\u200B' }))).toBe(false);
    expect(stageable(copy({ subject: '<>' }))).toBe(false);
  });

  it('refuses a blank subject, which would leave the template subject line in place', () => {
    expect(stageable(copy({ subject: '' }))).toBe(false);
    expect(stageable(copy({ subject: '   ' }))).toBe(false);
  });

  it('refuses a body with no visible text, however much markup it carries', () => {
    expect(stageable(copy({ body: '' }))).toBe(false);
    expect(stageable(copy({ body: '   ' }))).toBe(false);
    expect(stageable(copy({ body: '<p><span></span></p>' }))).toBe(false);
  });

  it('refuses the shape the survey series actually staged: an object with neither', () => {
    expect(stageable(copy({ subject: '', preheader: '', body: '', cta: '', ctaUrl: '' }))).toBe(false);
  });

  it('does not require a preheader, which a generator may legitimately omit', () => {
    expect(stageable(copy({ preheader: '' }))).toBe(true);
  });

  it('does not require a CTA', () => {
    expect(stageable(copy({ cta: '', ctaUrl: '' }))).toBe(true);
  });

  it('tolerates missing fields on data that did not come from the generator', () => {
    const partial = copy();
    // @ts-expect-error -- models runtime data missing a required field
    delete partial.subject;
    // @ts-expect-error -- models runtime data missing a required field
    delete partial.body;
    expect(stageable(partial)).toBe(false);
  });

  // The body that SHIPS is the sanitised one. A body that is non-empty raw but strips to nothing would stage an empty
  // body, withhold the hero, button and sponsors, and leave the cloned template's body in the draft.
  it('judges the body as it will be staged, not as it was generated', () => {
    const pixelOnly = copy({ body: '<img src="https://tracker.example/p.gif" width="1" height="1">' });
    expect(isStageableEmailCopy(pixelOnly, '')).toBe(false);
    expect(isStageableEmailCopy(copy({ body: '' }), '<p>Please take the survey.</p>')).toBe(true);
  });
});
