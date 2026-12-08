// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  buildTravelFundGithubHandle,
  buildTravelFundPublicProfileLink,
  isValidGithubHandle,
  isValidLinkedinHandle,
  isValidWebsiteUrl,
  isWebsiteUrlWithinMaxLength,
  normalizeGithubHandle,
  normalizeLinkedinHandle,
} from './travel-fund-profile.utils';

describe('normalizeLinkedinHandle', () => {
  it('strips full, www and country-subdomain profile URLs to the bare slug', () => {
    expect(normalizeLinkedinHandle('https://www.linkedin.com/in/jane-doe/')).toBe('jane-doe');
    expect(normalizeLinkedinHandle('http://linkedin.com/in/jane-doe')).toBe('jane-doe');
    expect(normalizeLinkedinHandle('https://de.linkedin.com/pub/jane-doe//')).toBe('jane-doe');
    expect(normalizeLinkedinHandle('HTTPS://WWW.LINKEDIN.COM/IN/Jane-Doe')).toBe('Jane-Doe');
  });

  it('trims a bare slug and treats nullish as empty', () => {
    expect(normalizeLinkedinHandle('  jane-doe  ')).toBe('jane-doe');
    expect(normalizeLinkedinHandle(undefined)).toBe('');
    expect(normalizeLinkedinHandle(null)).toBe('');
  });

  it("keeps only the slug of a pasted profile URL's path, dropping a share query, a fragment or a sub-page", () => {
    expect(normalizeLinkedinHandle('https://www.linkedin.com/in/jane-doe?utm_source=share&utm_medium=member_desktop')).toBe('jane-doe');
    expect(normalizeLinkedinHandle('https://www.linkedin.com/in/jane-doe/?locale=en_US')).toBe('jane-doe');
    expect(normalizeLinkedinHandle('https://www.linkedin.com/in/jane-doe#experience')).toBe('jane-doe');
    expect(normalizeLinkedinHandle('https://www.linkedin.com/in/jane-doe/details/experience/')).toBe('jane-doe');
  });

  it('leaves a value that is not a LinkedIn URL for the slug check to reject', () => {
    expect(normalizeLinkedinHandle('jane-doe?x=1')).toBe('jane-doe?x=1');
    expect(normalizeLinkedinHandle('jane/doe/')).toBe('jane/doe');
  });

  it("gives the same slug as myprofile's normalizer for every value that normalizer accepted", () => {
    // myprofile's normalizer, kept here only as the reference: whatever it turned into a valid slug must not change.
    const myprofileNormalize = (value: string): string =>
      value
        .trim()
        .replace(/^https?:\/\/(?:www\.|[a-z]{2}\.)?linkedin\.com\/(?:in|pub)\//i, '')
        .replace(/\/+$/, '');
    const prefixes = ['', 'https://www.linkedin.com/in/', 'http://linkedin.com/pub/', 'HTTPS://DE.LINKEDIN.COM/IN/', 'https://linkedin.com/company/'];
    const bodies = [
      'jane-doe',
      'ab',
      'jane-doe/',
      'jane-doe//',
      'jane doe',
      '-jane',
      'jane-doe?x=1',
      'jane-doe#a',
      'jane-doe/details',
      '张伟abc',
      'a'.repeat(100),
      'a'.repeat(101),
    ];
    let accepted = 0;
    for (const prefix of prefixes) {
      for (const body of bodies) {
        for (const padding of ['', '  ']) {
          const value = `${padding}${prefix}${body}${padding}`;
          const reference = myprofileNormalize(value);
          if (!isValidLinkedinHandle(reference)) continue;
          accepted++;
          expect(normalizeLinkedinHandle(value), value).toBe(reference);
        }
      }
    }

    expect(accepted).toBeGreaterThan(20);
  });
});

describe('normalizeGithubHandle', () => {
  it('strips a github.com URL, a leading @ and trailing slashes', () => {
    expect(normalizeGithubHandle('https://github.com/octocat/')).toBe('octocat');
    expect(normalizeGithubHandle('https://www.github.com/octocat')).toBe('octocat');
    expect(normalizeGithubHandle(' @octocat ')).toBe('octocat');
    expect(normalizeGithubHandle(undefined)).toBe('');
  });
});

describe('isValidGithubHandle', () => {
  it('accepts GitHub usernames and empty', () => {
    expect(isValidGithubHandle('octo-cat')).toBe(true);
    expect(isValidGithubHandle('a')).toBe(true);
    expect(isValidGithubHandle('a'.repeat(39))).toBe(true);
    expect(isValidGithubHandle('')).toBe(true);
  });

  it('rejects leading, trailing or doubled hyphens, other characters and over-long names', () => {
    expect(isValidGithubHandle('-octocat')).toBe(false);
    expect(isValidGithubHandle('octocat-')).toBe(false);
    expect(isValidGithubHandle('octo--cat')).toBe(false);
    expect(isValidGithubHandle('octo.cat')).toBe(false);
    expect(isValidGithubHandle('a'.repeat(40))).toBe(false);
  });
});

describe('isValidLinkedinHandle', () => {
  it('accepts slugs in any script, trailing hyphens and empty', () => {
    expect(isValidLinkedinHandle('jane-doe')).toBe(true);
    expect(isValidLinkedinHandle('samehmohamed-')).toBe(true);
    expect(isValidLinkedinHandle('张伟abc')).toBe(true);
    expect(isValidLinkedinHandle('')).toBe(true);
  });

  it('rejects short slugs, a leading hyphen and URL characters', () => {
    expect(isValidLinkedinHandle('ab')).toBe(false);
    expect(isValidLinkedinHandle('-jane')).toBe(false);
    expect(isValidLinkedinHandle('jane doe')).toBe(false);
    expect(isValidLinkedinHandle('jane/doe')).toBe(false);
    expect(isValidLinkedinHandle('a'.repeat(101))).toBe(false);
  });
});

describe('isValidWebsiteUrl', () => {
  it('accepts http(s) URLs with a dotted host, and empty', () => {
    expect(isValidWebsiteUrl('https://yoursite.dev')).toBe(true);
    expect(isValidWebsiteUrl('http://blog.example.org/posts?id=1#top')).toBe(true);
    expect(isValidWebsiteUrl(' https://example.org ')).toBe(true);
    expect(isValidWebsiteUrl('')).toBe(true);
  });

  it('rejects a bare host, a missing scheme, a port and empty host parts', () => {
    expect(isValidWebsiteUrl('https://localhost')).toBe(false);
    expect(isValidWebsiteUrl('example.org')).toBe(false);
    expect(isValidWebsiteUrl('https://example.org:8080')).toBe(false);
    expect(isValidWebsiteUrl('https://.')).toBe(false);
    expect(isValidWebsiteUrl('ftp://example.org')).toBe(false);
  });
});

describe('isValidWebsiteUrl matches myprofile', () => {
  // myprofile's pattern, kept here only as the reference the one-pass check must agree with.
  const MYPROFILE_WEBSITE_URL_REGEX = /^https?:\/\/[^\s./:]+(?:\.[^\s./:]+)+(?:[/?#]\S*)?$/i;
  const reference = (value: string): boolean => !value || MYPROFILE_WEBSITE_URL_REGEX.test(value.trim());

  it.each([
    'https://a.b',
    'HTTP://Example.ORG',
    'https://a?b.c',
    'https://a#b.c/d',
    'https://a.b?c',
    'https://a.b#c d',
    'https://a.b:80',
    'https://a..b',
    'https://.a.b',
    'https://a.b.',
    'https://a/b.c',
    'https://a.b/c:d',
    'https://a.b?x/y:z',
    'https://a?.b',
    'https://?a.b',
    'https://a.?b',
    'https:/a.b',
    'https://',
    '  https://a.b  ',
    'https://ä.ü/ö',
  ])('agrees on %j', (value) => {
    expect(isValidWebsiteUrl(value)).toBe(reference(value));
  });

  it('agrees on every short string over the characters that matter', () => {
    const alphabet = ['a', '.', '/', ':', '?', '#', ' '];
    let checked = 0;
    const visit = (suffix: string): void => {
      const value = `https://${suffix}`;
      expect(isValidWebsiteUrl(value), value).toBe(reference(value));
      checked++;
      if (suffix.length < 5) alphabet.forEach((char) => visit(suffix + char));
    };
    visit('');

    expect(checked).toBeGreaterThan(19_000);
  });

  it('stays fast on the input that made the pattern backtrack', () => {
    const started = Date.now();
    isValidWebsiteUrl(`http://!.!#${'!#'.repeat(50_000)} `);
    normalizeLinkedinHandle(`${'/'.repeat(100_000)}x`);
    normalizeGithubHandle(`${'/'.repeat(100_000)}x`);

    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('isWebsiteUrlWithinMaxLength', () => {
  it('allows up to 500 characters', () => {
    expect(isWebsiteUrlWithinMaxLength(`https://example.org/${'a'.repeat(480)}`)).toBe(true);
    expect(isWebsiteUrlWithinMaxLength(`https://example.org/${'a'.repeat(481)}`)).toBe(false);
    expect(isWebsiteUrlWithinMaxLength(undefined)).toBe(true);
  });
});

describe('buildTravelFundGithubHandle', () => {
  it('builds the profile URL from a normalized username, or empty without one', () => {
    expect(buildTravelFundGithubHandle('octocat')).toBe('https://github.com/octocat');
    expect(buildTravelFundGithubHandle('@octocat')).toBe('https://github.com/octocat');
    expect(buildTravelFundGithubHandle('')).toBe('');
  });
});

describe('buildTravelFundPublicProfileLink', () => {
  it('prefers the trimmed website', () => {
    expect(buildTravelFundPublicProfileLink(' https://yoursite.dev ', 'jane-doe', 'octocat')).toBe('https://yoursite.dev');
  });

  it('falls back to the canonical LinkedIn URL, then GitHub', () => {
    expect(buildTravelFundPublicProfileLink('', 'jane-doe', 'octocat')).toBe('https://www.linkedin.com/in/jane-doe/');
    expect(buildTravelFundPublicProfileLink(undefined, '  ', 'octocat')).toBe('https://github.com/octocat');
    expect(buildTravelFundPublicProfileLink('', '', '')).toBe('');
  });
});
