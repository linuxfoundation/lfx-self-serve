// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Without OTEL_EXPORTER_OTLP_ENDPOINT the module only logs that tracing is disabled, so importing it here is side-effect free.
const {
  CCLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN,
  CLA_EVENTS_SEARCH_UPSTREAM_PATH_PATTERN,
  CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN,
  ICLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN,
  MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN,
  MENTOR_INVITE_UPSTREAM_PATH,
  redactCredentialUrl,
  isUpstreamPeopleSearch,
  isUpstreamMarketingOsUpload,
  isUpstreamMarketingOsAdminPii,
  isUpstreamIclaSignatureSearch,
  isUpstreamCclaSignatureSearch,
  isUpstreamClaEventsSearch,
} = await import('../../otel.mjs');

describe('otel.mjs invite-token redaction', () => {
  it.each([
    ['/mentorship/mentor/invites?token=SUPER.SECRET', '/mentorship/mentor/invites?token=redacted'],
    ['/mentorship/mentor/invites/?token=SUPER.SECRET&x=1', '/mentorship/mentor/invites/?token=redacted&x=1'],
    ['/invite?token=SUPER_SECRET', '/invite?token=redacted'],
  ])('redacts the token on a credential page: %s', (url, expected) => {
    expect(redactCredentialUrl(url)).toBe(expected);
  });

  it('redacts the discount code of the register page, returnTo included, and no other code', () => {
    expect(redactCredentialUrl('/events/test-summit/register?code=SECRET&x=1')).toBe('/events/test-summit/register?code=redacted&x=1');
    expect(redactCredentialUrl('/events/test-summit/register/?CODE=SECRET')).not.toContain('SECRET');
    expect(redactCredentialUrl(`/login?returnTo=${encodeURIComponent('/events/test-summit/register?code=SECRET')}`)).not.toContain('SECRET');
    expect(redactCredentialUrl('/callback?code=keep&state=s')).toBe('/callback?code=keep&state=redacted');
    expect(redactCredentialUrl('/passwordless/callback?state=keep')).toBe('/passwordless/callback?state=keep');
    expect(redactCredentialUrl('/events/test-summit/%72egister?code=SECRET')).not.toContain('SECRET');
    expect(redactCredentialUrl('/events/test-summit/register;source=email?code=SECRET')).not.toContain('SECRET');
    expect(redactCredentialUrl('/events/test%2Fsummit/register?code=SECRET')).not.toContain('SECRET');
  });

  it('redacts the discount code of the public event page, returnTo included', () => {
    expect(redactCredentialUrl('/events/test-summit?code=SECRET&x=1')).toBe('/events/test-summit?code=redacted&x=1');
    expect(redactCredentialUrl(`/login?returnTo=${encodeURIComponent('/events/test-summit?code=SECRET')}`)).not.toContain('SECRET');
    expect(redactCredentialUrl('/events?code=keep')).toBe('/events?code=keep');
  });

  it('redacts an invite URL carried in returnTo', () => {
    const redacted = redactCredentialUrl(`/login?returnTo=${encodeURIComponent('/mentorship/mentor/invites?token=SUPER.SECRET')}`);

    expect(redacted).not.toContain('SECRET');
    expect(new URL(redacted, 'http://localhost').searchParams.get('returnTo')).toBe('/mentorship/mentor/invites?token=redacted');
  });

  it('redacts every value of a repeated credential param, keeping their order', () => {
    expect(redactCredentialUrl('/invite?token=FIRST&x=1&token=SECOND')).toBe('/invite?token=redacted&x=1&token=redacted');
  });

  it('redacts an invite URL carried in a second returnTo', () => {
    const redacted = redactCredentialUrl(`/login?returnTo=%2Fhome&returnTo=${encodeURIComponent('/invite?token=SUPER.SECRET')}`);

    expect(redacted).not.toContain('SECRET');
    expect(new URL(redacted, 'http://localhost').searchParams.getAll('returnTo')).toEqual(['/home', '/invite?token=redacted']);
  });

  it('redacts an invite URL carried in a param other than returnTo', () => {
    const redacted = redactCredentialUrl(`/login?next=${encodeURIComponent('/invite?token=SUPER.SECRET')}`);

    expect(redacted).not.toContain('SECRET');
    expect(new URL(redacted, 'http://localhost').searchParams.get('next')).toBe('/invite?token=redacted');
  });

  it.each(['returnTo', 'next'])('masks the person path at four levels and replaces the entire fifth URL in %s', (key) => {
    const people = '/api/marketing-os/projects/project-a/admin/org/people/';
    const wrap = (url: string) => '/login?' + key + '=' + encodeURIComponent(url);
    const unwrap = (url: string) => new URL(url, 'http://localhost').searchParams.get(key) as string;
    let url = people + 'example.user/remove';
    for (let level = 0; level < 4; level++) url = wrap(url);
    let atCap = redactCredentialUrl(url);
    let pastCap = redactCredentialUrl(wrap(url));
    for (let level = 0; level < 4; level++) {
      atCap = unwrap(atCap);
      pastCap = unwrap(pastCap);
    }
    expect(atCap).toBe(people + 'redacted/remove');
    expect(unwrap(pastCap)).toBe('redacted');
  });

  it('replaces a returnTo nested past the depth cap, keeping the output bounded', () => {
    const url = `${'/a?returnTo='.repeat(1_400)}/invite?token=SECRET`;
    expect(url.length).toBeGreaterThan(16_000);

    const redacted = redactCredentialUrl(url);

    expect(redacted).not.toContain('SECRET');
    expect(redacted.length).toBeLessThan(url.length);
  });

  it('still redacts an invite URL nested four returnTo levels deep', () => {
    let url = '/invite?token=SECRET';
    for (let level = 0; level < 4; level++) {
      url = `/login?returnTo=${encodeURIComponent(url)}`;
    }

    let value = redactCredentialUrl(url);
    for (let level = 0; level < 4; level++) {
      value = new URL(value, 'http://localhost').searchParams.get('returnTo') as string;
    }
    expect(value).toBe('/invite?token=redacted');
  });

  it.each(['/meetings?token=keep', '/mentorship/mentor/programs', `/login?returnTo=${encodeURIComponent('/meetings')}`])('leaves %s unchanged', (url) => {
    expect(redactCredentialUrl(url)).toBe(url);
  });

  it.each([
    ['/api/events/test-summit/my-pass/apple?token=SUPER.SECRET', '/api/events/test-summit/my-pass/apple?token=redacted'],
    ['/api/events/test-summit/my-pass/google?token=SUPER.SECRET&x=1', '/api/events/test-summit/my-pass/google?token=redacted&x=1'],
    ['/api/events/test-summit/my-pass/google/?token=SUPER.SECRET', '/api/events/test-summit/my-pass/google/?token=redacted'],
    ['/API/EVENTS/Test-Summit/MY-PASS/Apple?token=SUPER.SECRET', '/API/EVENTS/Test-Summit/MY-PASS/Apple?token=redacted'],
  ])('redacts the wallet pass token on the Apple and Google download routes: %s', (url, expected) => {
    expect(redactCredentialUrl(url)).toBe(expected);
  });

  it.each(['apple', 'google'])('redacts a %s pass URL carried in returnTo, however deeply nested within the cap', (platform) => {
    let url = `/api/events/test-summit/my-pass/${platform}?token=SUPER.SECRET`;
    for (let level = 0; level < 3; level++) {
      url = `/login?returnTo=${encodeURIComponent(url)}`;
    }
    const redacted = redactCredentialUrl(url);

    expect(redacted).not.toContain('SECRET');
    let value = redacted;
    for (let level = 0; level < 3; level++) {
      value = new URL(value, 'http://localhost').searchParams.get('returnTo') as string;
    }
    expect(value).toBe(`/api/events/test-summit/my-pass/${platform}?token=redacted`);
  });

  it.each(['/api/events/test-summit/my-pass?token=keep', '/api/events/test-summit/my-pass/other?token=keep', '/api/events/a/b/my-pass/apple?token=keep'])(
    'leaves %s unchanged',
    (url) => {
      expect(redactCredentialUrl(url)).toBe(url);
    }
  );

  it('redacts both email and name from inbound people-search span URLs', () => {
    expect(redactCredentialUrl('/api/search/users?type=committee_member&tags=email%3Aada%40example.com&name=Ada')).toBe(
      '/api/search/users?type=committee_member&tags=redacted&name=redacted'
    );
  });

  it.each(['%66iles', 'files;source=chat/', '%66iles;source=chat'])('redacts filenames on normalized Marketing OS upload routes (%s)', (segment) => {
    const path = `/api/marketing-os/projects/project-a/${segment}`;
    expect(redactCredentialUrl(`${path}?name=brief.pdf&keep=1&na%6De=other.pdf`)).toBe(`${path}?name=redacted&keep=1&name=redacted`);
    expect(redactCredentialUrl(`${path}/file-id?name=keep`)).toBe(`${path}/file-id?name=keep`);
  });

  it('redacts incoming Marketing OS filenames and skips only gateway spans carrying upload names', () => {
    expect(redactCredentialUrl('/api/marketing-os/projects/project-a/files?name=brief.pdf&keep=1')).toBe(
      '/api/marketing-os/projects/project-a/files?name=redacted&keep=1'
    );
    const files = 'https://gateway.example/projects/project-a/marketing-os/api/files';
    expect(isUpstreamMarketingOsUpload(new URL(files + '?name=brief.pdf'))).toBe(true);
    expect(isUpstreamMarketingOsUpload(new URL(files))).toBe(false);
    expect(isUpstreamMarketingOsUpload(new URL(files + '/file-id?name=keep'))).toBe(false);
    expect(readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8')).toMatch(/ignoreRequestHook:[\s\S]*?isUpstreamMarketingOsUpload\(url\)/);
  });

  it('redacts Marketing OS admin LFIDs and repeated searches from inbound traces', () => {
    const admin = '/api/marketing-os/projects/project-a/%61dmin';
    expect(redactCredentialUrl(admin + '/org/people/example.user/remove')).toBe(admin + '/org/people/redacted/remove');
    expect(redactCredentialUrl(admin + '/audit-events/export?search=Example&keep=1&se%61rch=test%40example.org')).toBe(
      admin + '/audit-events/export?search=redacted&keep=1&search=redacted'
    );
    expect(redactCredentialUrl('/api/other/admin/people?search=keep')).toBe('/api/other/admin/people?search=keep');
  });

  it('skips gateway person and admin search spans while retaining ordinary list requests', () => {
    const admin = 'https://gateway.example/v2/projects/project-a/marketing-os/api/admin';
    for (const action of ['assignments', 'remove', 'reactivate']) {
      expect(isUpstreamMarketingOsAdminPii(new URL(admin + '/org/people/example.user/' + action))).toBe(true);
    }
    for (const route of ['/org/people', '/people', '/audit-events', '/audit-events/export', '/org/access-log']) {
      expect(isUpstreamMarketingOsAdminPii(new URL(admin + route + '?se%61rch=private'))).toBe(true);
      expect(isUpstreamMarketingOsAdminPii(new URL(admin + route + '?cursor=abc'))).toBe(false);
    }
    expect(isUpstreamMarketingOsAdminPii(new URL('https://gateway.example/admin/org/people/test/remove'))).toBe(false);
    expect(readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8')).toMatch(/ignoreRequestHook:[\s\S]*?isUpstreamMarketingOsAdminPii\(url\)/);
  });

  it('suppresses only query-service people searches carrying a name or a personal tag', () => {
    const base = 'https://api.example.com';
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=committee_member&tags=email%3Aada%40example.com', base))).toBe(true);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=v1_meeting_registrant&name=Ada', base))).toBe(true);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=committee_member&tags=username%3Aada', base))).toBe(true);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=committee_member&tags=committee_uid%3A3f2b8c1e-7a44-4d0e-9b55-0c1d2e3f4a5b', base))).toBe(
      false
    );
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=committee_member&tags=committee_uid%3Aabc&tags=email%3Aada%40example.com', base))).toBe(true);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=committee_member', base))).toBe(false);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=v1_meeting_registrant&filters_or=email%3Aada%40example.com', base))).toBe(true);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=v1_meeting_registrant&filters_or=case_insensitive_email%3Aada%40example.com', base))).toBe(
      true
    );
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=v1_meeting_registrant&filters_or=meeting_id%3Aabc', base))).toBe(false);
    expect(isUpstreamPeopleSearch(new URL('/query/resources?type=committee&name=example', base))).toBe(false);
    expect(isUpstreamPeopleSearch(new URL('/search?type=committee_member&name=Ada', base))).toBe(false);
    expect(readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8')).toMatch(/ignoreRequestHook:[\s\S]*?isUpstreamPeopleSearch\(url\)/);
  });

  describe('Project Lens ICLA search spans (#6713)', () => {
    const GROUP = '00000000-0000-4000-8000-0000000000c1';

    it('redacts the search term from the inbound span URL and keeps the next key', () => {
      expect(redactCredentialUrl(`/api/projects/p1/easycla/cla-groups/${GROUP}/icla/signatures?searchTerm=a%40example.org&nextKey=k1`)).toBe(
        `/api/projects/p1/easycla/cla-groups/${GROUP}/icla/signatures?searchTerm=redacted&nextKey=k1`
      );
      expect(redactCredentialUrl('/api/projects/p1/easycla/cla-groups?searchTerm=keep')).toBe('/api/projects/p1/easycla/cla-groups?searchTerm=keep');
    });

    it('suppresses the outgoing EasyCLA span only when it carries a search term', () => {
      const base = 'https://api-gw.example.org/cla-service';
      expect(isUpstreamIclaSignatureSearch(new URL(`${base}/v4/cla-group/${GROUP}/icla/signatures?signed=true&searchTerm=a%40example.org`))).toBe(true);
      expect(isUpstreamIclaSignatureSearch(new URL(`${base}/v4/cla-group/${GROUP}/icla/signatures?signed=true&pageSize=25`))).toBe(false);
      expect(isUpstreamIclaSignatureSearch(new URL(`${base}/v4/cla-group/${GROUP}/ccla/signatures?searchTerm=a`))).toBe(false);
    });

    it('matches the path ProjectClaService requests, inside ignoreRequestHook', () => {
      const service = readFileSync(new URL('./services/project-cla.service.ts', import.meta.url), 'utf8');
      const otel = readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8');

      expect(service).toContain('`${this.claGroupUrl(claGroupId)}/icla/signatures?${params.toString()}`');
      expect(service).toContain('`${claServiceBaseUrl(SERVICE)}/v4/cla-group/${encodeURIComponent(claGroupId)}`');
      expect(ICLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN.test(`/v4/cla-group/${GROUP}/icla/signatures`)).toBe(true);
      expect(otel).toMatch(/ignoreRequestHook:[\s\S]*?isUpstreamIclaSignatureSearch\(url\)/);
    });
  });

  describe('Project Lens CCLA search spans (#7760)', () => {
    const GROUP = '00000000-0000-4000-8000-0000000000c1';

    it('redacts the search term from the inbound span URL and keeps the next key', () => {
      expect(redactCredentialUrl(`/api/projects/p1/easycla/cla-groups/${GROUP}/ccla/signatures?searchTerm=Example%20Corp&nextKey=k1`)).toBe(
        `/api/projects/p1/easycla/cla-groups/${GROUP}/ccla/signatures?searchTerm=redacted&nextKey=k1`
      );
    });

    it('suppresses the outgoing EasyCLA span only when it carries a search term', () => {
      const base = 'https://api-gw.example.org/cla-service';
      expect(isUpstreamCclaSignatureSearch(new URL(`${base}/v4/signatures/project/${GROUP}?signatureType=ccla&searchTerm=Example`))).toBe(true);
      expect(isUpstreamCclaSignatureSearch(new URL(`${base}/v4/signatures/project/${GROUP}?signatureType=ccla&pageSize=25`))).toBe(false);
      expect(isUpstreamCclaSignatureSearch(new URL(`${base}/v4/signatures/project/${GROUP}/ccla/csv?searchTerm=a`))).toBe(false);
    });

    it('matches the path ProjectClaService requests, inside ignoreRequestHook', () => {
      const service = readFileSync(new URL('./services/project-cla.service.ts', import.meta.url), 'utf8');
      const otel = readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8');

      expect(service).toContain('`${this.signaturesProjectUrl(claGroupId)}?${params.toString()}`');
      expect(service).toContain('`${claServiceBaseUrl(SERVICE)}/v4/signatures/project/${encodeURIComponent(claGroupId)}`');
      expect(CCLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN.test(`/v4/signatures/project/${GROUP}`)).toBe(true);
      expect(otel).toMatch(/ignoreRequestHook:[\s\S]*?isUpstreamCclaSignatureSearch\(url\)/);
    });
  });

  describe('Company Lens audit log search spans (#7608)', () => {
    it('redacts the search text from the inbound span URL and keeps the other params', () => {
      expect(redactCredentialUrl('/api/orgs/a1b2c3/lens/audit-log?from=2026-01-01&search=Ada%20Lovelace&page=1')).toBe(
        '/api/orgs/a1b2c3/lens/audit-log?from=2026-01-01&search=redacted&page=1'
      );
    });
  });

  describe('Project Lens activity search spans (#7769)', () => {
    const GROUP = '00000000-0000-4000-8000-0000000000c1';

    it.each([['/api/projects/p1/easycla/activity'], [`/api/projects/p1/easycla/cla-groups/${GROUP}/activity`]])(
      'redacts the search term from the inbound span URL of %s and keeps the next key',
      (path) => {
        expect(redactCredentialUrl(`${path}?searchTerm=a%40example.org&nextKey=k1`)).toBe(`${path}?searchTerm=redacted&nextKey=k1`);
      }
    );

    it('suppresses the outgoing EasyCLA span only when it carries a search term', () => {
      const base = 'https://api-gw.example.org/cla-service';
      expect(isUpstreamClaEventsSearch(new URL(`${base}/v4/events/foundation/a0900000000FounAAA?pageSize=25&searchTerm=Example`))).toBe(true);
      expect(isUpstreamClaEventsSearch(new URL(`${base}/v4/events/project/a0900000000TestAAA?pageSize=25&searchTerm=Example`))).toBe(true);
      expect(isUpstreamClaEventsSearch(new URL(`${base}/v4/events/project/a0900000000TestAAA?pageSize=25`))).toBe(false);
      expect(isUpstreamClaEventsSearch(new URL(`${base}/v4/events/project/a0900000000TestAAA/csv?searchTerm=a`))).toBe(false);
    });

    it('matches the path ProjectClaService requests, inside ignoreRequestHook', () => {
      const service = readFileSync(new URL('./services/project-cla.service.ts', import.meta.url), 'utf8');
      const otel = readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8');

      expect(service).toContain("`${claServiceBaseUrl(SERVICE)}/v4/events/${scope === 'foundation' ? 'foundation' : 'project'}/${encodeURIComponent(sfid)}`");
      expect(service).toContain('`${url}?${params.toString()}`');
      expect(CLA_EVENTS_SEARCH_UPSTREAM_PATH_PATTERN.test('/v4/events/foundation/a0900000000FounAAA')).toBe(true);
      expect(otel).toMatch(/ignoreRequestHook:[\s\S]*?isUpstreamClaEventsSearch\(url\)/);
    });
  });

  it('suppresses outgoing spans for the upstream mentor-invite path the BFF calls', () => {
    const service = readFileSync(new URL('./services/mentorship-mentor.service.ts', import.meta.url), 'utf8');
    const constants = readFileSync(new URL('./constants/mentorship.constants.ts', import.meta.url), 'utf8');

    expect(service).toContain('MENTORSHIP_MENTOR_INVITES_PATH}/${encodeURIComponent(token)}');
    expect(constants).toContain(`MENTORSHIP_MENTOR_INVITES_PATH = '${MENTOR_INVITE_UPSTREAM_PATH.slice(0, -1)}'`);
  });

  it('suppresses outgoing spans for the upstream mentor candidate search, whose query can be an email', () => {
    const service = readFileSync(new URL('./services/mentorship-admin.service.ts', import.meta.url), 'utf8');
    const constants = readFileSync(new URL('./constants/mentorship.constants.ts', import.meta.url), 'utf8');
    const otel = readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8');
    const programId = '3f2b8c1e-7a44-4d0e-9b55-0c1d2e3f4a5b';

    expect(service).toContain('`${MENTORSHIP_PROGRAMS_PATH}/${encodeURIComponent(programId)}/mentor-candidates`');
    expect(constants).toContain("MENTORSHIP_PROGRAMS_PATH = '/mentorship/v1/programs'");
    expect(MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN.test(`/mentorship/v1/programs/${programId}/mentor-candidates`)).toBe(true);
    expect(
      MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN.test(
        new URL(`https://api.example.org/mentorship/v1/programs/${programId}/mentor-candidates?search=a%40example.org`).pathname
      )
    ).toBe(true);
    expect(MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN.test(`/mentorship/v1/programs/${programId}/members`)).toBe(false);
    expect(MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN.test(`/mentorship/v1/programs/${programId}/member-management`)).toBe(false);
    expect(otel).toMatch(/ignoreRequestHook:[\s\S]*?MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN\.test\(url\.pathname\)/);
  });

  describe('Cvent contact search spans', () => {
    const ORIGIN = 'https://api-platform.cvent.com';

    it.each([
      ['an email lookup', "email eq 'jane.doe@acme.example'"],
      ['a Source ID (LFID username) lookup', "sourceId eq 'jdoe'"],
    ])('suppresses the outgoing span for %s, whose filter is PII in url.full', (_label, filter) => {
      const url = new URL(`/ea/contacts?${new URLSearchParams({ filter })}`, ORIGIN);
      expect(url.toString()).toMatch(/jane\.doe|jdoe/);
      expect(CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN.test(url.pathname)).toBe(true);
    });

    it('is the path CventService requests for both lookups, and still suppressed when CVENT_API_BASE_URL moves the base', () => {
      const service = readFileSync(new URL('./services/cvent.service.ts', import.meta.url), 'utf8');
      const otel = readFileSync(new URL('../../otel.mjs', import.meta.url), 'utf8');

      expect(service).toContain("this.getList(req, '/contacts', { filter })");
      expect(service).toContain('`email eq ${odataQuote(email)}`');
      expect(service).toContain('`sourceId eq ${odataQuote(sourceId)}`');
      expect(CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN.test('/some/other/base/contacts')).toBe(true);
      expect(otel).toMatch(/ignoreRequestHook:[\s\S]*?CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN\.test\(url\.pathname\)/);
    });

    it('does not suppress other Cvent calls (events, attendees by contact id)', () => {
      expect(CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN.test('/ea/events/6b0e14bf-42c2-4621-a35c-9d0b3eeb8042')).toBe(false);
      expect(CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN.test('/ea/contacts/c-1/attendees')).toBe(false);
    });
  });
});
