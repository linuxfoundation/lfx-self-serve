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
