// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CREDENTIAL_REDACTION_MAX_URL_DEPTH, MEETING_PASSWORD_QUERY_PARAMS } from '../constants/credential-redaction.constants';
import {
  redactDiscountCode,
  redactInviteToken,
  redactLoggedUrl,
  redactMeetingPassword,
  redactMeetingPasswordInText,
  redactWalletPassToken,
} from './credential-redaction.utils';

/** `inner` carried as a percent-encoded `returnTo` `levels` times, as nested redirects carry a URL. */
function nested(inner: string, levels: number): string {
  let url = inner;
  for (let level = 0; level < levels; level++) {
    url = `/login?returnTo=${encodeURIComponent(url)}`;
  }
  return url;
}

/** `url`'s `returnTo` unwrapped `levels` times. */
function unwrap(url: string, levels: number): string {
  let value = url;
  for (let level = 0; level < levels; level++) {
    value = new URL(value, 'http://localhost').searchParams.get('returnTo') as string;
  }
  return value;
}

/**
 * The most a redacted URL can grow over its input, per UTF-16 code unit: a three-byte character such
 * as `漢` percent-encodes to nine characters, and each nested level that is written back encodes its
 * three `%` signs once more (`%` to `%25`), adding six.
 */
const MAX_REDACTION_GROWTH = 9 + 6 * CREDENTIAL_REDACTION_MAX_URL_DEPTH;

describe('redactInviteToken', () => {
  const ORIGIN = 'https://lfx.example.com';

  it('redacts the token query param on /invite and /invite/error', () => {
    expect(redactInviteToken(`${ORIGIN}/invite?token=SUPER_SECRET`, ORIGIN)).toBe(`${ORIGIN}/invite?token=redacted`);
    expect(redactInviteToken(`${ORIGIN}/invite/error?reason=failed&token=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
  });

  it('resolves a relative invite URL against the base', () => {
    expect(redactInviteToken('/invite?token=SUPER_SECRET', ORIGIN)).not.toContain('SUPER_SECRET');
  });

  it('leaves non-invite URLs and invite URLs without a token untouched', () => {
    expect(redactInviteToken(`${ORIGIN}/meetings?token=keep-me`, ORIGIN)).toBe(`${ORIGIN}/meetings?token=keep-me`);
    expect(redactInviteToken(`${ORIGIN}/invite`, ORIGIN)).toBe(`${ORIGIN}/invite`);
  });

  it('drops the query string when the URL cannot be parsed but still carries a token param', () => {
    expect(redactInviteToken('http://[not a url?token=SUPER_SECRET')).not.toContain('SUPER_SECRET');
  });

  it('redacts an invite URL carried in returnTo, as the login and auth-error redirects do', () => {
    const login = `/login?returnTo=${encodeURIComponent('/mentorship/mentor/invites?token=SUPER.SECRET')}`;
    const authError = `${ORIGIN}/auth-error?reason=session&returnTo=${encodeURIComponent('/invite?token=SUPER_SECRET')}`;

    expect(redactInviteToken(login, ORIGIN)).not.toContain('SECRET');
    expect(new URL(redactInviteToken(login, ORIGIN), ORIGIN).searchParams.get('returnTo')).toBe('/mentorship/mentor/invites?token=redacted');
    expect(redactInviteToken(authError, ORIGIN)).not.toContain('SECRET');
    expect(redactInviteToken(`/login?returnTo=${encodeURIComponent('/meetings?token=keep')}`, ORIGIN)).toBe(
      `/login?returnTo=${encodeURIComponent('/meetings?token=keep')}`
    );
  });

  it('redacts an invite URL in any returnTo when the param repeats, keeping every value in order', () => {
    const url = `/login?returnTo=%2Fhome&returnTo=${encodeURIComponent('/invite?token=SECRET_TWO')}`;
    const redacted = redactInviteToken(url, ORIGIN);

    expect(redacted).not.toContain('SECRET');
    expect(new URL(redacted, ORIGIN).searchParams.getAll('returnTo')).toEqual(['/home', '/invite?token=redacted']);
  });

  it('redacts an invite URL nested in a param other than returnTo', () => {
    const url = `/a?next=${encodeURIComponent('/invite?token=SECRET')}`;

    expect(new URL(redactInviteToken(url, ORIGIN), ORIGIN).searchParams.get('next')).toBe('/invite?token=redacted');
  });

  it('redacts every value of a repeated token, keeping each one', () => {
    expect(redactInviteToken('/invite?token=AAA&from=mail&token=BBB', ORIGIN)).toBe('/invite?token=redacted&from=mail&token=redacted');
  });

  it('redacts the token on the mentorship mentor-invite page, keeping a relative URL relative', () => {
    expect(redactInviteToken(`${ORIGIN}/mentorship/mentor/invites?token=SUPER.SECRET`, ORIGIN)).toBe(`${ORIGIN}/mentorship/mentor/invites?token=redacted`);
    expect(redactInviteToken('/mentorship/mentor/invites/?token=SUPER.SECRET', ORIGIN)).toBe('/mentorship/mentor/invites/?token=redacted');
    expect(redactInviteToken(`${ORIGIN}/mentorship/mentor/programs?token=keep-me`, ORIGIN)).toBe(`${ORIGIN}/mentorship/mentor/programs?token=keep-me`);
  });
});

/** Guards the private/restricted-meeting passcode, the server's access gate, from the analytics sink. */
describe('redactMeetingPassword', () => {
  const ORIGIN = 'https://lfx.example.com';

  it.each(MEETING_PASSWORD_QUERY_PARAMS)('redacts the %s param on the meeting page, keeping every other param', (param) => {
    expect(redactMeetingPassword(`${ORIGIN}/meetings/m-1?${param}=SUPER_SECRET&tab=details`, ORIGIN)).toBe(
      `${ORIGIN}/meetings/m-1?${param}=redacted&tab=details`
    );
  });

  it('redacts on any path, including the public API a resource event records', () => {
    expect(redactMeetingPassword(`${ORIGIN}/public/api/meetings/m-1?password=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
    expect(redactMeetingPassword(`${ORIGIN}/public/api/meetings/m-1/join-url?password=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
    expect(redactMeetingPassword(`${ORIGIN}/project/acme/meetings?password=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
  });

  it('matches the param name case-insensitively', () => {
    expect(redactMeetingPassword(`${ORIGIN}/meetings/m-1?Password=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
    expect(redactMeetingPassword(`${ORIGIN}/meetings/m-1?PASSCODE=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
  });

  it('redacts a percent-encoded param name, at the top level and inside a nested returnTo', () => {
    expect(redactMeetingPassword(`${ORIGIN}/meetings/m-1?%70assword=SUPER_SECRET`, ORIGIN)).not.toContain('SUPER_SECRET');
    expect(redactMeetingPassword(`/login?returnTo=${encodeURIComponent('/meetings/m-1?%70asscode=SUPER_SECRET')}`, ORIGIN)).not.toContain('SUPER_SECRET');
  });

  it('redacts every occurrence of a repeated param, keeping each one', () => {
    expect(redactMeetingPassword(`${ORIGIN}/meetings/m-1?password=AAA&password=BBB`, ORIGIN)).toBe(
      `${ORIGIN}/meetings/m-1?password=redacted&password=redacted`
    );
  });

  it('rewrites a passcode that already reads as the marker, so a caller can tell a credential was there', () => {
    expect(redactMeetingPassword('/meetings/m-1?password=%72edacted', ORIGIN)).toBe('/meetings/m-1?password=redacted');
  });

  it('keeps every other value of a repeated param, in order', () => {
    const url = `/a?next=${encodeURIComponent('/meetings/m-1?password=SECRET')}&next=%2Fhome&z=1`;

    expect(new URL(redactMeetingPassword(url, ORIGIN), ORIGIN).searchParams.getAll('next')).toEqual(['/meetings/m-1?password=redacted', '/home']);
    expect(redactMeetingPassword(url, ORIGIN)).toMatch(/&z=1$/);
  });

  it('resolves a relative URL against the base and keeps it relative', () => {
    expect(redactMeetingPassword('/meetings/m-1?password=SUPER_SECRET#join', ORIGIN)).toBe('/meetings/m-1?password=redacted#join');
  });

  it('redacts a meeting URL carried in returnTo, as the login redirect does', () => {
    const login = `/login?returnTo=${encodeURIComponent(`${ORIGIN}/meetings/m-1?password=SUPER_SECRET`)}`;

    expect(redactMeetingPassword(login, ORIGIN)).not.toContain('SUPER_SECRET');
    expect(new URL(redactMeetingPassword(login, ORIGIN), ORIGIN).searchParams.get('returnTo')).toBe(`${ORIGIN}/meetings/m-1?password=redacted`);
  });

  it('redacts a login returnTo nested again in the auth-error redirect, where the passcode is double-encoded', () => {
    const login = `/login?returnTo=${encodeURIComponent('/meetings/m-1?password=SUPER_SECRET')}`;
    const authError = `${ORIGIN}/auth-error?reason=session&returnTo=${encodeURIComponent(login)}`;
    const redacted = redactMeetingPassword(authError, ORIGIN);

    expect(redacted).not.toContain('SUPER_SECRET');
    const innerLogin = new URL(redacted).searchParams.get('returnTo') as string;
    expect(new URL(innerLogin, ORIGIN).searchParams.get('returnTo')).toBe('/meetings/m-1?password=redacted');
  });

  it.each([
    ['no query string', `${ORIGIN}/meetings/m-1`],
    ['unrelated params', `${ORIGIN}/meetings?token=keep-me&tab=past`],
    ['a param that merely contains the name', `${ORIGIN}/settings?password_reset=sent`],
    ['a returnTo with no passcode', `/login?returnTo=${encodeURIComponent('/meetings/m-1')}`],
    ['a nested returnTo with an unrelated query', `/login?returnTo=${encodeURIComponent('/meetings?tab=past')}`],
    ['a param value that is not a URL', `${ORIGIN}/search?q=${encodeURIComponent('a?b=1')}`],
  ])('leaves a URL with %s untouched', (_label, url) => {
    expect(redactMeetingPassword(url, ORIGIN)).toBe(url);
  });

  it('drops the query string when the URL cannot be parsed but still carries a passcode param', () => {
    expect(redactMeetingPassword('http://[not a url?password=SUPER_SECRET')).not.toContain('SUPER_SECRET');
  });
});

describe('redactMeetingPasswordInText', () => {
  it('redacts every passcode param quoted in free text, such as an HTTP error message', () => {
    const message = 'Http failure response for https://lfx.example.com/meetings/m-1?tab=a&Password=AAA: 403. Retried /x?passcode=BBB#y';
    const redacted = redactMeetingPasswordInText(message);

    expect(redacted).not.toContain('AAA');
    expect(redacted).not.toContain('BBB');
    expect(redacted).toBe('Http failure response for https://lfx.example.com/meetings/m-1?tab=a&Password=redacted 403. Retried /x?passcode=redacted#y');
  });

  it('redacts a percent-encoded param name, which only URL parsing decodes', () => {
    expect(redactMeetingPasswordInText('GET /meetings/m-1?%70assword=SUPER_SECRET failed')).toBe('GET /meetings/m-1?password=redacted failed');
  });

  it('redacts a passcode nested in a single- or double-encoded returnTo', () => {
    const login = `/login?returnTo=${encodeURIComponent('/meetings/m-1?password=SUPER_SECRET')}`;
    const authError = `https://lfx.example.com/auth-error?reason=session&returnTo=${encodeURIComponent(login)}`;

    expect(redactMeetingPasswordInText(`Navigation to ${login} failed`)).not.toContain('SUPER_SECRET');
    expect(redactMeetingPasswordInText(`Navigation to ${login} failed`)).toMatch(/^Navigation to \/login\?returnTo=\S+ failed$/);
    expect(redactMeetingPasswordInText(`Navigation to "${authError}" failed`)).not.toContain('SUPER_SECRET');
  });

  it('redacts an encoded passcode in text that does not parse as a URL, keeping the params after it', () => {
    expect(redactMeetingPasswordInText('bad value: meetings%3Fpassword%3DSUPER_SECRET%26tab%3Dpast')).toBe(
      'bad value: meetings%3Fpassword%3Dredacted%26tab%3Dpast'
    );
    expect(redactMeetingPasswordInText('bad value: meetings%253Fpasscode%253DSUPER_SECRET%2526tab')).toBe(
      'bad value: meetings%253Fpasscode%253Dredacted%2526tab'
    );
  });

  it('leaves stack frames without a passcode untouched, coordinates included', () => {
    const stack = 'Error: boom\n    at f (https://lfx.example.com/main-ABC.js?v=2:10:5)\n    at g (/chunk-XYZ.js:1:99)';
    expect(redactMeetingPasswordInText(stack)).toBe(stack);
  });

  it('keeps the coordinates and closing parenthesis of a stack frame whose URL carries a passcode', () => {
    expect(redactMeetingPasswordInText('Error: x\n    at f (https://lfx.example.com/meetings/m-1?password=SUPER_SECRET:10:5)\n    at g (/a.js:1:2)')).toBe(
      'Error: x\n    at f (https://lfx.example.com/meetings/m-1?password=redacted:10:5)\n    at g (/a.js:1:2)'
    );
    expect(redactMeetingPasswordInText('f@https://lfx.example.com/x?passcode=SUPER_SECRET:3:7')).toBe('f@https://lfx.example.com/x?passcode=redacted:3:7');
    expect(redactMeetingPasswordInText('at h (meetings%3Fpassword%3DSUPER_SECRET:4:2)')).toBe('at h (meetings%3Fpassword%3Dredacted:4:2)');
  });

  it('leaves text without a passcode param untouched', () => {
    const text = 'Failed to reset password: password_reset=sent?ok';
    expect(redactMeetingPasswordInText(text)).toBe(text);
  });
});

describe('nested URL depth', () => {
  const CAP = CREDENTIAL_REDACTION_MAX_URL_DEPTH;

  it.each(['', '?search=test%40example.org'])('masks a person at the log depth cap and replaces the entire URL beyond it (%s)', (query) => {
    const people = '/api/marketing-os/projects/project-a/admin/org/people/';
    const operation = people + 'example.user/remove' + query;
    const atCap = redactLoggedUrl(nested(operation, CAP), 'http://localhost');
    expect(unwrap(atCap, CAP)).toBe(people + 'redacted/remove' + (query ? '?search=redacted' : ''));
    const pastCap = redactLoggedUrl(nested(operation, CAP + 1), 'http://localhost');
    expect(unwrap(pastCap, CAP + 1)).toBe('redacted');
    expect(pastCap).not.toContain('example.user');
  });

  it('redacts a queryless person path carried by another URL parameter', () => {
    const nestedPath = '/api/marketing-os/projects/project-a/admin/org/people/example.user/remove';
    const result = redactLoggedUrl('/login?next=' + encodeURIComponent(nestedPath), 'http://localhost');
    expect(new URL(result, 'http://localhost').searchParams.get('next')).toBe(nestedPath.replace('example.user', 'redacted'));
  });

  it.each([
    ['a meeting passcode', '/meetings/m-1?password=SECRET', redactMeetingPassword, '/meetings/m-1?password=redacted'],
    ['an invite token', '/invite?token=SECRET', redactInviteToken, '/invite?token=redacted'],
  ])('redacts %s nested as deep as the cap, and drops the query of one nested deeper', (_label, inner, redact, expected) => {
    const atCap = redact(nested(inner, CAP), 'http://localhost');
    expect(unwrap(atCap, CAP)).toBe(expected);

    const pastCap = redact(nested(inner, CAP + 1), 'http://localhost');
    expect(pastCap).not.toContain('SECRET');
    expect(unwrap(pastCap, CAP + 1)).toBe(inner.slice(0, inner.indexOf('?')));
  });

  it.each([
    ['a meeting passcode', '/m?passcode=SECRET'],
    ['an invite token', '/invite?token=SECRET'],
  ])('keeps the output a small multiple of a URL with %s under hundreds of unencoded levels', (_label, inner) => {
    const url = '/a?returnTo='.repeat(160) + inner;

    const redacted = redactLoggedUrl(url, 'http://localhost');

    expect(redacted).not.toContain('SECRET');
    expect(redacted.length).toBeLessThanOrEqual(MAX_REDACTION_GROWTH * url.length);
  });

  it('redacts a request-line-sized URL nested thousands of levels deep, its output bounded', () => {
    const url = '/a?r='.repeat(3_270) + '/m?passcode=SECRET';
    expect(url.length).toBeGreaterThan(16_000);

    const redacted = redactLoggedUrl(url, 'http://localhost');

    expect(redacted).not.toContain('SECRET');
    expect(redacted.length).toBeLessThanOrEqual(MAX_REDACTION_GROWTH * url.length);
  });

  it.each(['é', '漢', '😀'])('bounds the growth of a long non-ASCII value (%s) nested as deep as the cap', (character) => {
    const url = '/a?r='.repeat(CAP) + `/${character.repeat(3_000)}?passcode=SECRET`;

    const redacted = redactLoggedUrl(url, 'http://localhost');

    expect(redacted).not.toContain('SECRET');
    expect(redacted.length).toBeLessThanOrEqual(MAX_REDACTION_GROWTH * url.length);
  });
});

describe('people-search URL redaction', () => {
  const CAP = CREDENTIAL_REDACTION_MAX_URL_DEPTH;
  const search = '/api/search/users?name=ada%40example.com&tags=email%3Aada%40example.com&type=committee_member';

  it('redacts the name and tags terms of a flat people-search URL, keeping other params', () => {
    const redacted = redactLoggedUrl(search, 'http://localhost');

    expect(redacted).not.toContain('ada');
    expect(redacted).toContain('name=redacted');
    expect(redacted).toContain('tags=redacted');
    expect(redacted).toContain('type=committee_member');
  });

  it('redacts a people search nested in another URL value, as deep as the cap', () => {
    const redacted = redactLoggedUrl(nested(search, CAP), 'http://localhost');

    expect(redacted).not.toContain('ada');
    expect(unwrap(redacted, CAP)).toBe('/api/search/users?name=redacted&tags=redacted&type=committee_member');
  });

  it('replaces the whole people search URL nested deeper than the cap', () => {
    const redacted = redactLoggedUrl(nested(search, CAP + 1), 'http://localhost');

    expect(redacted).not.toContain('ada');
    expect(redacted).not.toContain('name=');
    expect(unwrap(redacted, CAP + 1)).toBe('redacted');
  });

  it('leaves name and tags on other paths untouched', () => {
    expect(redactLoggedUrl('/api/other?name=keep&tags=keep', 'http://localhost')).toBe('/api/other?name=keep&tags=keep');
  });
});

describe('campaign search URL redaction', () => {
  it.each([
    [
      '/api/campaigns/meta/targeting-search?project=tlf&type=interest&query=Kubernetes',
      '/api/campaigns/meta/targeting-search?project=tlf&type=interest&query=redacted',
    ],
    [
      '/api/campaigns/reddit/targeting-search?project=tlf&type=location&country=US&query=Seattle',
      '/api/campaigns/reddit/targeting-search?project=tlf&type=location&country=US&query=redacted',
    ],
    ['/api/campaigns/google/geo-targets?project=tlf&countryCode=US&q=Seattle', '/api/campaigns/google/geo-targets?project=tlf&countryCode=US&q=redacted'],
    ['/api/campaigns/linkedin/geo-targets?project=tlf&q=Seattle', '/api/campaigns/linkedin/geo-targets?project=tlf&q=redacted'],
    [
      '/api/campaigns/linkedin/targeting-entities?project=tlf&facet=skills&q=Kubernetes',
      '/api/campaigns/linkedin/targeting-entities?project=tlf&facet=skills&q=redacted',
    ],
    ['/api/campaigns/audience-builder/lists/search?project=tlf&q=KubeCon', '/api/campaigns/audience-builder/lists/search?project=tlf&q=redacted'],
    ['/api/campaigns/google/audiences?project=tlf&type=user_interest&q=cloud', '/api/campaigns/google/audiences?project=tlf&type=user_interest&q=redacted'],
    ['/api/campaigns/meta/custom-audiences?project=tlf&q=KubeCon', '/api/campaigns/meta/custom-audiences?project=tlf&q=redacted'],
    ['/api/campaigns/reddit/custom-audiences?project=tlf&q=KubeCon', '/api/campaigns/reddit/custom-audiences?project=tlf&q=redacted'],
    ['/api/campaigns/hubspot/emails?project=tlf&match=name&q=KubeCon', '/api/campaigns/hubspot/emails?project=tlf&match=name&q=redacted'],
    ['/api/orgs/a1b2c3/lens/audit-log?from=2026-01-01&search=Ada%20Lovelace&page=1', '/api/orgs/a1b2c3/lens/audit-log?from=2026-01-01&search=redacted&page=1'],
    ['/company/audit-log?search=Ada%20Lovelace&page=2', '/company/audit-log?search=redacted&page=2'],
    ['/company/acme-cloud/audit-log?sort=type&search=Ada%20Lovelace', '/company/acme-cloud/audit-log?sort=type&search=redacted'],
    ['/company/acme-cloud/audit-log;tab=all?search=Ada%20Lovelace', '/company/acme-cloud/audit-log;tab=all?search=redacted'],
    ['/company/acme-cloud/%61udit-log?search=Ada%20Lovelace', '/company/acme-cloud/%61udit-log?search=redacted'],
  ])('redacts the search text of %s, keeping other params', (url, expected) => {
    expect(redactLoggedUrl(url, 'http://localhost')).toBe(expected);
  });

  it('redacts a campaign search nested in another URL value', () => {
    const redacted = redactLoggedUrl(nested('/api/campaigns/reddit/targeting-search?project=tlf&query=Seattle', 1), 'http://localhost');

    expect(redacted).not.toContain('Seattle');
    expect(unwrap(redacted, 1)).toBe('/api/campaigns/reddit/targeting-search?project=tlf&query=redacted');
  });

  it('leaves q and query on other campaign paths untouched', () => {
    expect(redactLoggedUrl('/api/campaigns/keywords?project=tlf&q=keep&query=keep', 'http://localhost')).toBe(
      '/api/campaigns/keywords?project=tlf&q=keep&query=keep'
    );
  });

  it('redacts the Project Lens ICLA search term, keeping the next key', () => {
    const url = '/api/projects/a1b2c3/easycla/cla-groups/9f8e7d6c-5b4a-4321-8fed-cba987654321/icla/signatures?searchTerm=contributor%40example.org&nextKey=k1';

    expect(redactLoggedUrl(url, 'http://localhost')).toBe(
      '/api/projects/a1b2c3/easycla/cla-groups/9f8e7d6c-5b4a-4321-8fed-cba987654321/icla/signatures?searchTerm=redacted&nextKey=k1'
    );
  });

  it('redacts the Project Lens CCLA search term, keeping the next key', () => {
    const url = '/api/projects/a1b2c3/easycla/cla-groups/9f8e7d6c-5b4a-4321-8fed-cba987654321/ccla/signatures?searchTerm=Example%20Corp&nextKey=k1';

    expect(redactLoggedUrl(url, 'http://localhost')).toBe(
      '/api/projects/a1b2c3/easycla/cla-groups/9f8e7d6c-5b4a-4321-8fed-cba987654321/ccla/signatures?searchTerm=redacted&nextKey=k1'
    );
  });

  it.each([['/api/projects/a1b2c3/easycla/activity'], ['/api/projects/a1b2c3/easycla/cla-groups/9f8e7d6c-5b4a-4321-8fed-cba987654321/activity']])(
    'redacts the Project Lens activity search term on %s, keeping the next key',
    (path) => {
      expect(redactLoggedUrl(`${path}?searchTerm=contributor%40example.org&nextKey=k1`, 'http://localhost')).toBe(`${path}?searchTerm=redacted&nextKey=k1`);
    }
  );

  it('leaves searchTerm on other Project Lens routes untouched', () => {
    expect(redactLoggedUrl('/api/projects/a1b2c3/easycla/cla-groups?searchTerm=keep', 'http://localhost')).toBe(
      '/api/projects/a1b2c3/easycla/cla-groups?searchTerm=keep'
    );
  });
});

describe('redactWalletPassToken', () => {
  it('redacts the token on the Apple and Google pass routes only', () => {
    expect(redactWalletPassToken('/api/events/test-summit/my-pass/apple?token=SECRET', 'http://localhost')).toBe(
      '/api/events/test-summit/my-pass/apple?token=redacted'
    );
    expect(redactWalletPassToken('/api/events/test-summit/my-pass/google?token=SECRET', 'http://localhost')).toBe(
      '/api/events/test-summit/my-pass/google?token=redacted'
    );
    expect(redactWalletPassToken('/api/events/test-summit/my-pass/google/?x=1&token=SECRET', 'http://localhost')).not.toContain('SECRET');
    expect(redactWalletPassToken('/api/events/test-summit/my-pass/other?token=keep', 'http://localhost')).toBe(
      '/api/events/test-summit/my-pass/other?token=keep'
    );
    expect(redactWalletPassToken('/api/events/test-summit/my-pass?token=keep', 'http://localhost')).toBe('/api/events/test-summit/my-pass?token=keep');
    // The by-event family (a row with no usable slug) carries the same token.
    expect(redactWalletPassToken('/api/events/by-event/lfpl7ZCH2OcerPMbRR/my-pass/apple?token=SECRET', 'http://localhost')).toBe(
      '/api/events/by-event/lfpl7ZCH2OcerPMbRR/my-pass/apple?token=redacted'
    );
    expect(redactWalletPassToken('/api/events/by-event/lfpl7ZCH2OcerPMbRR/my-pass/google/?x=1&token=SECRET', 'http://localhost')).not.toContain('SECRET');
    expect(redactWalletPassToken('/api/events/by-event/lfpl7ZCH2OcerPMbRR/my-pass?token=keep', 'http://localhost')).toBe(
      '/api/events/by-event/lfpl7ZCH2OcerPMbRR/my-pass?token=keep'
    );
    expect(redactWalletPassToken('/api/events/test-summit/my-pass/apple', 'http://localhost')).toBe('/api/events/test-summit/my-pass/apple');
  });

  it('is applied by redactLoggedUrl', () => {
    expect(redactLoggedUrl('/api/events/test-summit/my-pass/apple?token=SECRET', 'http://localhost')).toBe(
      '/api/events/test-summit/my-pass/apple?token=redacted'
    );
    expect(redactLoggedUrl('/api/events/test-summit/my-pass/google?token=SECRET', 'http://localhost')).toBe(
      '/api/events/test-summit/my-pass/google?token=redacted'
    );
  });
});

describe('redactLoggedUrl', () => {
  it('redacts Marketing OS LFIDs even in a nested path with no query and preserves encoded route segments', () => {
    const people = '/api/marketing-os/projects/project-a/%61dmin/org/people;tab=1/';
    const url = nested(people + 'example%2Euser/assignments', 2);
    expect(unwrap(redactLoggedUrl(url, 'http://localhost'), 2)).toBe(people + 'redacted/assignments');
    expect(redactLoggedUrl(people + '?cursor=abc', 'http://localhost')).toBe(people + '?cursor=abc');
  });

  it('redacts all Marketing OS admin searches without changing unrelated queries', () => {
    const root = '/api/marketing-os/projects/project-a/';
    for (const route of ['people', 'org/people', 'audit-events', 'audit-events/export', 'org/access-log']) {
      const path = root + 'admin/' + route;
      expect(redactLoggedUrl(path + '?search=Example&keep=1&se%61rch=test%40example.org', 'http://localhost')).toBe(
        path + '?search=redacted&keep=1&search=redacted'
      );
    }
    const other = root + 'conversations?search=keep';
    expect(redactLoggedUrl(other, 'http://localhost')).toBe(other);
  });

  it('redacts each Marketing OS upload name in nested URLs and leaves other routes alone', () => {
    const path = '/api/marketing-os/projects/project-a/files';
    const url = nested(`${path}/?name=first.pdf&keep=1&na%6De=second.pdf`, 1);

    expect(unwrap(redactLoggedUrl(url, 'http://localhost'), 1)).toBe(`${path}/?name=redacted&keep=1&name=redacted`);
    const other = `${path}/file-id?name=keep`;
    expect(redactLoggedUrl(other, 'http://localhost')).toBe(other);
  });

  it('redacts both the invite token and a meeting passcode, keeping a relative URL relative', () => {
    expect(redactLoggedUrl('/invite?token=SUPER_SECRET', 'http://localhost')).toBe('/invite?token=redacted');
    expect(redactLoggedUrl('/meetings/m-1?password=SUPER_SECRET&tab=a', 'http://localhost')).toBe('/meetings/m-1?password=redacted&tab=a');
    expect(redactLoggedUrl('/meetings/m-1?tab=a', 'http://localhost')).toBe('/meetings/m-1?tab=a');
  });
});

describe('redactDiscountCode', () => {
  it('redacts the sign-in callback state that carries the return page (#7722)', () => {
    expect(redactDiscountCode('/callback?code=abc&state=SECRET', 'http://localhost')).toBe('/callback?code=abc&state=redacted');
    expect(redactDiscountCode('/social/callback?state=keep', 'http://localhost')).toBe('/social/callback?state=keep');
  });

  it('redacts the code on the public event page, returnTo included (#7936)', () => {
    expect(redactDiscountCode('/events/test-summit?code=SECRET&utm_source=x', 'http://localhost')).toBe('/events/test-summit?code=redacted&utm_source=x');
    expect(redactLoggedUrl(nested('/events/test-summit?code=SECRET', 2), 'http://localhost')).not.toContain('SECRET');
    expect(redactDiscountCode('/events/test-summit/share-kit?code=keep', 'http://localhost')).toBe('/events/test-summit/share-kit?code=keep');
  });

  it('redacts the code on the register page, returnTo included', () => {
    expect(redactDiscountCode('/events/test-summit/register?code=SECRET&utm_source=x', 'http://localhost')).toBe(
      '/events/test-summit/register?code=redacted&utm_source=x'
    );
    expect(redactDiscountCode('/events/test-summit/register/?CODE=SECRET', 'http://localhost')).not.toContain('SECRET');
    expect(redactLoggedUrl(nested('/events/test-summit/register?code=SECRET', 2), 'http://localhost')).not.toContain('SECRET');
    expect(redactDiscountCode('/callback?code=keep&state=s', 'http://localhost')).toBe('/callback?code=keep&state=redacted');
    // The router matches these as the register page too.
    expect(redactDiscountCode('/events/test-summit/%72egister?code=SECRET', 'http://localhost')).not.toContain('SECRET');
    expect(redactDiscountCode('/events/test-summit/register;source=email?code=SECRET', 'http://localhost')).not.toContain('SECRET');
    expect(redactDiscountCode('/events/test%2Fsummit/register?code=SECRET', 'http://localhost')).not.toContain('SECRET');
  });
});
