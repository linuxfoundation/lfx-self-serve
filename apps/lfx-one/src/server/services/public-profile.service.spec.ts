// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import type { Request } from 'express';

import { MicroserviceError } from '../errors';
import { getPublicProfilesBucketUrl, projectPublicProfile, PublicProfileService, resolvePublicFlag } from './public-profile.service';

const req = {} as unknown as Request;
const BUCKET_ENV = 'PUBLIC_PROFILES_BUCKET_URL';

/** Builds a minimal fetch Response stand-in with the given status and text body. */
function mockResponse(status: number, body: string): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: `status ${status}`,
    text: async () => body,
  } as unknown as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env[BUCKET_ENV];
  delete process.env['CDN_URL_PREFIX'];
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getPublicProfilesBucketUrl', () => {
  it('returns an empty string when the env var is unset (no baked-in default)', () => {
    expect(getPublicProfilesBucketUrl()).toBe('');
  });

  it('reads PUBLIC_PROFILES_BUCKET_URL and trims surrounding whitespace and trailing slashes', () => {
    process.env[BUCKET_ENV] = '  https://profiles-bucket.example.com///  ';
    expect(getPublicProfilesBucketUrl()).toBe('https://profiles-bucket.example.com');
  });
});

describe('resolvePublicFlag', () => {
  it('treats an absent flag as private (fail closed — requires an explicit opt-in)', () => {
    expect(resolvePublicFlag({})).toBe(false);
  });

  it('treats an explicit boolean true as public (PascalCase)', () => {
    expect(resolvePublicFlag({ IsPublic: true })).toBe(true);
  });

  it('treats an explicit boolean true as public (camelCase)', () => {
    expect(resolvePublicFlag({ isPublic: true })).toBe(true);
  });

  it('treats an explicit false as private (PascalCase)', () => {
    expect(resolvePublicFlag({ IsPublic: false })).toBe(false);
  });

  it('treats an explicit false as private (camelCase)', () => {
    expect(resolvePublicFlag({ isPublic: false })).toBe(false);
  });

  it('lets an explicit PascalCase false win over a stray camelCase true (fail closed)', () => {
    expect(resolvePublicFlag({ IsPublic: false, isPublic: true })).toBe(false);
  });

  it('fails closed on the reciprocal conflict (PascalCase true, camelCase false)', () => {
    expect(resolvePublicFlag({ IsPublic: true, isPublic: false })).toBe(false);
  });

  it('fails closed when a present casing is null even if the other is true', () => {
    expect(resolvePublicFlag({ IsPublic: null, isPublic: true })).toBe(false);
  });

  it('treats both casings explicitly true as public', () => {
    expect(resolvePublicFlag({ IsPublic: true, isPublic: true })).toBe(true);
  });

  it('treats a non-boolean flag as private (string "false")', () => {
    expect(resolvePublicFlag({ IsPublic: 'false' })).toBe(false);
  });

  it('treats a non-boolean flag as private (numeric 0)', () => {
    expect(resolvePublicFlag({ IsPublic: 0 })).toBe(false);
  });

  it('treats a non-boolean flag as private (object)', () => {
    expect(resolvePublicFlag({ IsPublic: {} })).toBe(false);
  });
});

describe('projectPublicProfile', () => {
  it('keeps only render-allowlisted fields and drops unrendered PII (fail closed)', () => {
    const raw = {
      IsPublic: true,
      isPublic: true,
      basic: {
        Name: 'Jane',
        Title: 'Engineer',
        Username: 'jane-secret',
        TwitterID: 'jane-x-handle',
        Identities: [{ Username: '  ' }, { Username: 'jane-gh', Avatar: 'https://avatar.example/jane.png' }, { Username: 'jane-twitter' }],
      },
      About: 'Hello',
      technical_contribution: {
        projects: [
          {
            ID: 'proj-1',
            Name: 'Kubernetes',
            Slug: 'k8s',
            commits: 0,
            docs: 3,
            affiliations: [{ Organization: { Name: 'Acme' }, StartDate: '2020', EndDate: '2022' }],
            contributions: [
              { date: 'current_year', commits: 3, prs: 2, issues: 1, added: 10, deleted: 4, docs: 9, count: 6 },
              { date: 'last_year', commits: 5, prs: 1, issues: 0, added: 0, deleted: 2, count: 2 },
              { date: 'not_a_year', commits: 99 },
            ],
          },
        ],
      },
      certification_activities: [{ ID: 'c1', Name: 'CKA', Status: 'Completed', Type: 'cert', StartDate: '2024', EndDate: '2025' }],
      training_activities: [{ Name: 'Intro', Status: 'Enrolled', Type: 'E-Learning' }],
      badges: [{ Image: 'https://img.example/b.png', Url: 'https://b.example' }],
      skills: [{ ID: 's1', Name: 'Go' }],
      presentations: [{ Name: 'Talk', LocationName: '123 Main St, Springfield' }],
    };

    const projected = projectPublicProfile(raw);

    // Allowlisted fields survive.
    expect(projected.isPublic).toBe(true);
    expect(projected.basic).toMatchObject({ Name: 'Jane', Title: 'Engineer', Identities: [{ Username: 'jane-gh' }] });
    expect(projected.About).toBe('Hello');
    const year = new Date().getUTCFullYear();
    expect(projected.technical_contribution?.projects[0]).toEqual({
      Name: 'Kubernetes',
      Slug: 'k8s',
      commits: 8,
      deleted: 6,
      added: 10,
      prs: 3,
      issues: 1,
      years: [
        { year, commits: 3, deleted: 4, added: 10, prs: 2, issues: 1 },
        { year: year - 1, commits: 5, deleted: 2, added: 0, prs: 1, issues: 0 },
      ],
    });
    expect(projected.badges).toEqual([{ Image: 'https://img.example/b.png', Url: 'https://b.example' }]);

    // Unrendered / PII fields never ship — assert on the serialized wire form.
    const wire = JSON.stringify(projected);
    expect(projected).not.toHaveProperty('IsPublic');
    expect(projected).not.toHaveProperty('skills');
    expect(projected).not.toHaveProperty('presentations');
    // Certifications and Training enrollment aren't on the public page, so they never ship (#6423).
    expect(projected).not.toHaveProperty('certification_activities');
    expect(projected).not.toHaveProperty('training_activities');
    expect(wire).not.toContain('jane-secret'); // basic.Username
    expect(wire).not.toContain('jane-x-handle'); // basic.TwitterID: no X link on the page
    expect(wire).not.toContain('jane-twitter'); // only the first non-empty identity username projected
    expect(wire).not.toContain('avatar.example'); // Identities[].Avatar
    expect(wire).not.toContain('affiliations');
    expect(wire).not.toContain('current_year'); // raw relative date labels
    expect(wire).not.toContain('Acme'); // employment history
    expect(wire).not.toContain('proj-1'); // project.ID
    expect(wire).not.toContain('"docs"'); // project.docs
    expect(wire).not.toContain('Springfield'); // presentation location
    expect(wire).not.toContain('CKA');
    expect(wire).not.toContain('Intro');
  });

  it('falls back to top-level project counts when there are no recognised yearly rows', () => {
    const projectWith = (contributions: unknown[]) =>
      projectPublicProfile({
        isPublic: true,
        technical_contribution: { projects: [{ Name: 'Legacy', Slug: 'legacy', commits: 7, prs: 2, issues: 1, added: 5, deleted: 3, contributions }] },
      }).technical_contribution?.projects[0];

    const expected = { Name: 'Legacy', Slug: 'legacy', commits: 7, deleted: 3, added: 5, prs: 2, issues: 1, years: [] };
    expect(projectWith([])).toEqual(expected);
    expect(projectWith([{ date: 'not_a_year', commits: 99 }])).toEqual(expected);
  });

  it('merges yearly rows that resolve to the same calendar year', () => {
    const year = new Date().getUTCFullYear();
    const projected = projectPublicProfile({
      isPublic: true,
      technical_contribution: {
        projects: [
          {
            Name: 'Dup',
            contributions: [
              { date: 'current_year', commits: 2, prs: 1 },
              { date: String(year), commits: 3, issues: 4 },
            ],
          },
        ],
      },
    });

    expect(projected.technical_contribution?.projects[0]).toMatchObject({
      commits: 5,
      prs: 1,
      issues: 4,
      years: [{ year, commits: 5, deleted: 0, added: 0, prs: 1, issues: 4 }],
    });
  });

  it('fails closed to isPublic false and omits absent optional sections', () => {
    const projected = projectPublicProfile({ basic: { Name: 'Jane' } });
    expect(projected.isPublic).toBe(false);
    // Round-trip through JSON to drop undefined keys, mirroring the wire payload.
    expect(JSON.parse(JSON.stringify(projected))).toEqual({ isPublic: false, basic: { Name: 'Jane' } });
  });

  it('derives basic.avatarUrl from the requested username when CDN_URL_PREFIX is configured', () => {
    process.env['CDN_URL_PREFIX'] = 'https://cdn.example.com/';
    const projected = projectPublicProfile({ basic: { Name: 'Jane' } }, 'Jane.Doe');
    expect(projected.basic?.avatarUrl).toBe('https://cdn.example.com/avatars/jane.doe');
  });

  it('still derives basic.avatarUrl when the artifact carries an empty basic block (Personal information off upstream)', () => {
    // user-service always serializes `basic` (a non-pointer struct), as `{}` when the owner's personalInfo switch is off.
    // The help text promises only that name, title, company, About me and links hide; an LFX-uploaded photo still shows.
    process.env['CDN_URL_PREFIX'] = 'https://cdn.example.com/';
    const projected = projectPublicProfile({ isPublic: true, basic: {} }, 'jane.doe');
    expect(projected.basic?.avatarUrl).toBe('https://cdn.example.com/avatars/jane.doe');
    expect(projected.basic?.Name).toBeUndefined();
    expect(projected.basic?.LinkedInID).toBeUndefined();
  });

  it('omits basic.avatarUrl when no username is passed (e.g. unit-testing projection in isolation)', () => {
    process.env['CDN_URL_PREFIX'] = 'https://cdn.example.com/';
    const projected = projectPublicProfile({ basic: { Name: 'Jane' } });
    expect(projected.basic?.avatarUrl).toBeUndefined();
  });

  it('omits basic.avatarUrl when CDN_URL_PREFIX is unset, even with a username', () => {
    const projected = projectPublicProfile({ basic: { Name: 'Jane' } }, 'jane-doe');
    expect(projected.basic?.avatarUrl).toBeUndefined();
  });

  it('omits basic.avatarUrl instead of throwing when CDN_URL_PREFIX is a bare hostname (misconfigured)', () => {
    process.env['CDN_URL_PREFIX'] = 'avatars-public.dev.downloads.lfx.community';
    expect(() => projectPublicProfile({ basic: { Name: 'Jane' } }, 'jane-doe')).not.toThrow();
    const projected = projectPublicProfile({ basic: { Name: 'Jane' } }, 'jane-doe');
    expect(projected.basic?.avatarUrl).toBeUndefined();
  });
});

describe('PublicProfileService.getPublicProfile', () => {
  const service = new PublicProfileService();
  const TEST_BUCKET = 'https://test-bucket.example.com';

  beforeEach(() => {
    process.env[BUCKET_ENV] = TEST_BUCKET;
  });

  it('rejects a malformed username without fetching', async () => {
    const result = await service.getPublicProfile(req, '../secrets');
    expect(result).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a 503 MicroserviceError when the bucket is not configured, without fetching', async () => {
    delete process.env[BUCKET_ENV];
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a 503 MicroserviceError when the configured bucket URL is malformed, without fetching', async () => {
    process.env[BUCKET_ENV] = 'not a url';
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a 503 MicroserviceError when the bucket URL uses a non-http scheme, without fetching', async () => {
    process.env[BUCKET_ENV] = 'file:///etc';
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a 503 MicroserviceError when the bucket URL has no host, without fetching', async () => {
    // `https://` trims to `https:`; a combined-URL parse would treat the username as the host, so
    // the base itself must be rejected rather than producing an outbound fetch.
    process.env[BUCKET_ENV] = 'https://';
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('URL-encodes the username into the bucket object key', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, JSON.stringify({ IsPublic: true, basic: { Name: 'Jane' } })));
    await service.getPublicProfile(req, 'jane.doe');
    expect(fetchMock).toHaveBeenCalledWith(`${TEST_BUCKET}/jane.doe.json`, expect.objectContaining({ signal: expect.anything() }));
  });

  it('returns null when the artifact does not exist (404)', async () => {
    fetchMock.mockResolvedValue(mockResponse(404, 'Not Found'));
    expect(await service.getPublicProfile(req, 'ghost')).toBeNull();
  });

  it('returns null when S3 forbids access (403)', async () => {
    fetchMock.mockResolvedValue(mockResponse(403, 'Forbidden'));
    expect(await service.getPublicProfile(req, 'ghost')).toBeNull();
  });

  it('returns the projected profile with isPublic true for a public artifact (raw IsPublic dropped)', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, JSON.stringify({ IsPublic: true, basic: { Name: 'Jane Apple' } })));
    const result = await service.getPublicProfile(req, 'jane');
    // The raw `IsPublic` flag is not re-exposed — only the normalized `isPublic` gate ships.
    expect(result).toEqual({ basic: { Name: 'Jane Apple' }, isPublic: true });
    expect(result).not.toHaveProperty('IsPublic');
  });

  it('normalizes isPublic to false for a private artifact and preserves the payload', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, JSON.stringify({ IsPublic: false, basic: { Name: 'Jane' } })));
    const result = await service.getPublicProfile(req, 'jane');
    expect(result?.isPublic).toBe(false);
  });

  it('throws a MicroserviceError on a non-404 upstream failure', async () => {
    fetchMock.mockResolvedValue(mockResponse(500, 'boom'));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('throws a MicroserviceError when the body is empty', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, '   '));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('throws a MicroserviceError when the body is invalid JSON', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, '{not json'));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('throws a MicroserviceError when the body parses to null (not a JSON object)', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, 'null'));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 502 });
  });

  it('throws a MicroserviceError when the body parses to a JSON array (not an object)', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, '[1,2,3]'));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 502 });
  });

  it('throws a MicroserviceError when the body parses to a JSON primitive (not an object)', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, '42'));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 502 });
  });

  it('normalizes an absent flag to isPublic false (fail closed) and preserves the payload', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, JSON.stringify({ basic: { Name: 'Jane' } })));
    const result = await service.getPublicProfile(req, 'jane');
    expect(result?.isPublic).toBe(false);
    expect(result?.basic).toEqual({ Name: 'Jane' });
  });

  it('normalizes a non-boolean flag to isPublic false (fail closed)', async () => {
    fetchMock.mockResolvedValue(mockResponse(200, JSON.stringify({ IsPublic: 'false', basic: { Name: 'Jane' } })));
    const result = await service.getPublicProfile(req, 'jane');
    expect(result?.isPublic).toBe(false);
  });

  it('maps a fetch timeout to a 504 MicroserviceError', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    fetchMock.mockRejectedValue(timeout);
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 504 });
  });

  it('maps a network failure to a 502 MicroserviceError', async () => {
    fetchMock.mockRejectedValue(new Error('connection refused'));
    await expect(service.getPublicProfile(req, 'jane')).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe('PublicProfileService.showsCompanyPublicly (#7800)', () => {
  const { signal } = new AbortController();
  const read = () => new PublicProfileService().showsCompanyPublicly('user-one', signal);

  beforeEach(() => {
    process.env[BUCKET_ENV] = 'https://profiles-bucket.example.com';
  });

  it.each([
    ['a public profile showing a company', 200, { IsPublic: true, basic: { AccountName: 'Vendor Corp' } }, true],
    ['a private profile', 200, { IsPublic: false, basic: { AccountName: 'Vendor Corp' } }, false],
    ['a public profile with Personal information off', 200, { IsPublic: true }, false],
    ['the no-employer placeholder', 200, { IsPublic: true, basic: { AccountName: 'Individual - No Account' } }, false],
    ['no published profile', 404, {}, false],
  ])('answers for %s', async (_label, status, body, expected) => {
    fetchMock.mockResolvedValue(mockResponse(status, JSON.stringify(body)));

    await expect(read()).resolves.toBe(expected);
    expect(fetchMock).toHaveBeenCalledWith('https://profiles-bucket.example.com/user-one.json', { signal });
  });

  it.each([
    ['the read fails upstream', () => mockResponse(500, '')],
    ['the artifact is not JSON', () => mockResponse(200, 'not json')],
    ['the artifact is null', () => mockResponse(200, 'null')],
    ['the artifact is an array', () => mockResponse(200, '[]')],
    ['the artifact is a primitive', () => mockResponse(200, '"text"')],
  ])('rejects when %s, so the answer is never taken as visible', async (_label, response) => {
    fetchMock.mockResolvedValue(response());

    await expect(read()).rejects.toBeDefined();
  });

  it('rejects when the bucket is not configured', async () => {
    delete process.env[BUCKET_ENV];

    await expect(read()).rejects.toBeDefined();
  });
});
