// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// Without OTEL_EXPORTER_OTLP_ENDPOINT the module only logs that tracing is disabled, so importing it here is side-effect free.
const { MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN, MENTOR_INVITE_UPSTREAM_PATH, redactCredentialUrl } = await import('../../otel.mjs');

describe('otel.mjs invite-token redaction', () => {
  it.each([
    ['/mentorship/mentor/invites?token=SUPER.SECRET', '/mentorship/mentor/invites?token=redacted'],
    ['/mentorship/mentor/invites/?token=SUPER.SECRET&x=1', '/mentorship/mentor/invites/?token=redacted&x=1'],
    ['/invite?token=SUPER_SECRET', '/invite?token=redacted'],
  ])('redacts the token on a credential page: %s', (url, expected) => {
    expect(redactCredentialUrl(url)).toBe(expected);
  });

  it.each([
    ['/api/gatewaze/supabase/storage/v1/object/sign/media/a.png?token=SIGNED.JWT', '/api/gatewaze/supabase/storage/v1/object/sign/media/a.png?token=redacted'],
    ['/api/gatewaze/supabase/rest/v1/x?select=id&access_token=SECRET', '/api/gatewaze/supabase/rest/v1/x?select=id&access_token=redacted'],
    ['/API/GATEWAZE/api/x?code=SECRET', '/API/GATEWAZE/api/x?code=redacted'],
  ])('redacts the credential params on a Gatewaze proxy path: %s', (url, expected) => {
    expect(redactCredentialUrl(url)).toBe(expected);
  });

  it('redacts a Gatewaze proxy URL carried in returnTo', () => {
    const redacted = redactCredentialUrl(`/login?returnTo=${encodeURIComponent('/api/gatewaze/supabase/storage/v1/object/sign/a?token=SIGNED')}`);

    expect(redacted).not.toContain('SIGNED');
  });

  it('redacts an invite URL carried in returnTo', () => {
    const redacted = redactCredentialUrl(`/login?returnTo=${encodeURIComponent('/mentorship/mentor/invites?token=SUPER.SECRET')}`);

    expect(redacted).not.toContain('SECRET');
    expect(new URL(redacted, 'http://localhost').searchParams.get('returnTo')).toBe('/mentorship/mentor/invites?token=redacted');
  });

  it('redacts every value of a repeated credential param, keeping their order', () => {
    expect(redactCredentialUrl('/invite?token=FIRST&x=1&token=SECOND')).toBe('/invite?token=redacted&x=1&token=redacted');
    expect(redactCredentialUrl('/api/gatewaze/x?code=FIRST&code=SECOND')).toBe('/api/gatewaze/x?code=redacted&code=redacted');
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

  it('drops the query of a returnTo nested past the depth cap, its output bounded', () => {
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

  it.each([
    '/meetings?token=keep',
    '/api/gatewaze/supabase/rest/v1/x?select=id',
    '/mentorship/mentor/programs',
    `/login?returnTo=${encodeURIComponent('/meetings')}`,
  ])('leaves %s unchanged', (url) => {
    expect(redactCredentialUrl(url)).toBe(url);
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
});
