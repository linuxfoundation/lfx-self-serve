// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LEGAL_FORM_SUFFIXES, ORG_AFFILIATION_LOOKUP_TIMEOUT_MS } from '@lfx-one/shared/constants';
import type { WorkExperienceEntry } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, getWorkExperiencesForKnownUser, withEmployerAffiliationCache } = vi.hoisted(() => ({
  execute: vi.fn(),
  getWorkExperiencesForKnownUser: vi.fn(),
  // Pass-through: the helper's own key building and TTL are the cache's tests, not this service's.
  // What belongs here is that the warehouse read goes through it, and with which keys.
  withEmployerAffiliationCache: vi.fn((_matchKeys: readonly string[], fetcher: () => Promise<unknown>) => fetcher()),
}));

// The shared barrels pull Angular-compiled modules into a Node test run; narrow them to the entries
// this service actually uses, as the other server-service specs do.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/invitation.utils')),
}));
vi.mock('@lfx-one/shared/constants', async () => ({
  ...(await import('../../../../../packages/shared/src/constants/org-lens-projects.constants')),
  ...(await import('../../../../../packages/shared/src/constants/social-listening.constants')),
  // Real, not stubbed: the key and its SQL twin are both built from this list, so a hand-written copy
  // here would let a drift between them pass.
  ...(await import('../../../../../packages/shared/src/constants/org-lens-employer-affiliation.constants')),
  ...(await import('../../../../../packages/shared/src/constants/org-selector.constants')),
}));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: { getInstance: () => ({ execute }) },
}));
vi.mock('./cdp.service', () => ({
  CdpService: class {
    public getWorkExperiencesForKnownUser = getWorkExperiencesForKnownUser;
    // Present but never used: the probe must take the read-only path, which creates no CDP member
    // and logs no identity. A call here fails the test below.
    public getWorkExperiencesForUser = vi.fn();
  },
}));
// The real module reaches ioredis and the full constants barrel; this spec stays narrow, as above.
vi.mock('./valkey.service', () => ({ withEmployerAffiliationCache }));
vi.mock('./logger.service', () => ({
  logger: { debug: vi.fn(), startOperation: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

import { OrgLensEmployerAffiliationService } from './org-lens-employer-affiliation.service';

const REQ = {} as never;

function experience(organization: string, endDate?: string): WorkExperienceEntry {
  return { id: `we-${organization}`, organization, jobTitle: 'Engineer', startDate: 'Jan 2020', endDate, source: 'manual' };
}

function rows(...values: { ACCOUNT_ID: string; ACCOUNT_NAME: string; IS_MEMBER: boolean | null }[]): { rows: typeof values } {
  // MATCH_KEY as the SQL computes it: non-ASCII letters are dropped, not guarded.
  return {
    rows: values.map((row) => ({
      ...row,
      MATCH_KEY: row.ACCOUNT_NAME.toUpperCase()
        .replace(/[.,'/]+/g, '')
        .replace(/[^A-Z0-9 ]+/g, ' ')
        .trim()
        .replace(new RegExp(` +(${LEGAL_FORM_SUFFIXES.join('|')})$`), '')
        .replace(/ +/g, ''),
    })),
  };
}

describe('OrgLensEmployerAffiliationService', () => {
  let service: OrgLensEmployerAffiliationService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new OrgLensEmployerAffiliationService();
  });

  it('answers "no employer" without touching Snowflake when the profile has no work history', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([]);

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: null,
      membership: 'unresolved',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('reports a current employer with no active memberships as a non-member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-1', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'Delta Harbour',
      membership: 'non-member',
    });
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining('ORG_LENS_ACCOUNT_CONTEXT'),
      ['DELTAHARBOUR'],
      expect.objectContaining({ timeout: expect.any(Number) })
    );
  });

  it('reports an employer with active memberships as a member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Vendor Corp')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-2', ACCOUNT_NAME: 'Vendor Corp', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'member' });
  });

  // An unmatched name is not a checked negative: the match is by name, so a member company spelled
  // differently in Salesforce lands here too. Only `non-member` may render copy stating one.
  it('reports an employer that matches no account as unresolved, never as a non-member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Corner Shop Ltd')]);
    execute.mockResolvedValue(rows());

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'Corner Shop Ltd',
      membership: 'unresolved',
    });
  });

  it('reads no membership for a caller that only needs the employer name', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Vendor Corp')]);

    await expect(service.getEmployerAffiliation(REQ, 'lfid', { membership: false })).resolves.toEqual({
      employerName: 'Vendor Corp',
      membership: 'unresolved',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  // The shared `currentEmployerFromWorkExperiences` falls back to the most recent ended job; naming a
  // company someone has left is exactly the misleading copy this state exists to remove.
  it('reports no employer for a profile whose jobs have all ended', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Former Employer', 'Dec 2023'), experience('Older Employer', 'Jan 2020')]);

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: null,
      membership: 'unresolved',
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it('asks about the current employer, not a past one', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Former Employer', 'Dec 2023'), experience('Current Employer')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-3', ACCOUNT_NAME: 'Current Employer', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ employerName: 'Current Employer' });
    expect(execute).toHaveBeenCalledWith(expect.anything(), ['CURRENTEMPLOYER'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  // The probe fires automatically on every no-grant visit, for people who may never open their
  // profile. It must not create a CDP member, and `getWorkExperiencesForUser` is the path that does
  // (and that logs the caller's LFID on the way).
  it('reads work history through the non-writing CDP path', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([]);

    await service.getEmployerAffiliation(REQ, 'lfid');

    expect(getWorkExperiencesForKnownUser).toHaveBeenCalledWith(REQ, 'lfid');
  });

  // Self-declared employment is not permission to learn a company's internal id, and nothing renders
  // one, so the response must not carry it back.
  it('never returns a Salesforce account id', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-1', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false }));

    const affiliation = await service.getEmployerAffiliation(REQ, 'lfid');

    expect(Object.keys(affiliation).sort()).toEqual(['employerName', 'membership']);
    expect(JSON.stringify(affiliation)).not.toContain('acc-1');
  });

  // A day job alongside a foundation or board role is two open-ended entries for one person.
  it('reports a member when any current employer holds a membership, whichever entry comes first', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour'), experience('Beta Coastal')]);
    execute.mockResolvedValue(
      rows({ ACCOUNT_ID: 'acc-bc', ACCOUNT_NAME: 'Beta Coastal', IS_MEMBER: true }, { ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false })
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'Beta Coastal',
      membership: 'member',
    });
    expect(execute).toHaveBeenCalledWith(expect.anything(), ['DELTAHARBOUR', 'BETACOASTAL'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  it('asks about every current employer in one query', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Alpha'), experience('Beta'), experience('Gone', 'Dec 2023')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-a', ACCOUNT_NAME: 'Alpha', IS_MEMBER: false }));

    // Alpha resolved and holds nothing, Beta matched no account — one unchecked employer is enough
    // for the whole answer to be unresolved.
    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'Alpha',
      membership: 'unresolved',
    });
    expect(execute).toHaveBeenCalledWith(expect.stringContaining('IN (?, ?)'), ['ALPHA', 'BETA'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  it('names the first current employer when every one of them is a checked non-member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour'), experience('Corner Shop Ltd')]);
    execute.mockResolvedValue(
      rows(
        { ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false },
        { ACCOUNT_ID: 'acc-cs', ACCOUNT_NAME: 'Corner Shop Ltd', IS_MEMBER: false }
      )
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({
      employerName: 'Delta Harbour',
      membership: 'non-member',
    });
  });

  // Two different companies can reduce onto one key. A negative stated over that conflation is a
  // negative about whichever of them the reducer happened to collapse, not about the caller's
  // employer, so the ambiguity is answered rather than resolved by guesswork.
  it('reports an employer whose key matches several accounts as unresolved, never as a non-member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme')]);
    execute.mockResolvedValue(
      rows({ ACCOUNT_ID: 'acc-ltd', ACCOUNT_NAME: 'Acme Ltd', IS_MEMBER: false }, { ACCOUNT_ID: 'acc-gmbh', ACCOUNT_NAME: 'Acme GmbH', IS_MEMBER: false })
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'Acme',
      membership: 'unresolved',
    });
  });

  // Ambiguity withholds the positive too. One of two different companies holding a membership is not
  // evidence that the caller's employer does, and reading it as `member` would route them to
  // "ask an admin, likely your OSPO" about a company that may not be theirs.
  it('withholds the member verdict when the key that carries it matched several accounts', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme')]);
    execute.mockResolvedValue(
      rows({ ACCOUNT_ID: 'acc-ltd', ACCOUNT_NAME: 'Acme Ltd', IS_MEMBER: true }, { ACCOUNT_ID: 'acc-gmbh', ACCOUNT_NAME: 'Acme GmbH', IS_MEMBER: false })
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'unresolved' });
  });

  // The discipline is per key, not per answer: one employer's conflation does not discard another
  // employer's clean match.
  it('still reports a member when a second employer matched one account cleanly', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme'), experience('Vendor Corp')]);
    execute.mockResolvedValue(
      rows(
        { ACCOUNT_ID: 'acc-ltd', ACCOUNT_NAME: 'Acme Ltd', IS_MEMBER: false },
        { ACCOUNT_ID: 'acc-gmbh', ACCOUNT_NAME: 'Acme GmbH', IS_MEMBER: false },
        { ACCOUNT_ID: 'acc-vc', ACCOUNT_NAME: 'Vendor Corp', IS_MEMBER: true }
      )
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'member' });
  });

  // `IS_MEMBER: null` is dbt declining to answer. Folding it into `false` would state that a company
  // holds no membership on the strength of a question the model never settled.
  it('reports an employer whose account has no modeled verdict as unresolved, never as a non-member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: null }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'Delta Harbour',
      membership: 'unresolved',
    });
  });

  // One unverdicted employer withholds the negative for the whole set, exactly as an unmatched one does.
  it('withholds the negative when one of several employers has no modeled verdict', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour'), experience('Corner Shop Ltd')]);
    execute.mockResolvedValue(
      rows(
        { ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false },
        { ACCOUNT_ID: 'acc-cs', ACCOUNT_NAME: 'Corner Shop Ltd', IS_MEMBER: null }
      )
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'unresolved' });
  });

  // A missing verdict only withholds the negative; a member elsewhere in the set still settles it.
  it('still reports a member when another employer is one and a verdict is missing', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour'), experience('Vendor Corp')]);
    execute.mockResolvedValue(
      rows({ ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: null }, { ACCOUNT_ID: 'acc-vc', ACCOUNT_NAME: 'Vendor Corp', IS_MEMBER: true })
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'member' });
  });

  // One account returning several membership rows is the view's own grain, not two companies.
  it('treats repeated rows for one account as an unambiguous match', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour')]);
    execute.mockResolvedValue(
      rows({ ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false }, { ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false })
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'non-member' });
  });

  // The query cannot prune (the match key is computed over the column), so it scans. Charging that
  // scan to each of a company's employees is what the shared entry exists to stop.
  it('reads the warehouse through the cross-caller cache, keyed on the match keys', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour'), experience('Corner Shop Ltd')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false }));

    await service.getEmployerAffiliation(REQ, 'lfid');

    expect(withEmployerAffiliationCache).toHaveBeenCalledWith(['DELTAHARBOUR', 'CORNERSHOP'], expect.any(Function), expect.any(Function));
  });

  it('asks once per distinct current employer', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme'), experience(' acme ')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-4', ACCOUNT_NAME: 'Acme', IS_MEMBER: false }));

    await service.getEmployerAffiliation(REQ, 'lfid');

    expect(execute).toHaveBeenCalledWith(expect.anything(), ['ACME'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  // `employerName` is read back to the caller in their own sentence, so it must not switch to the
  // Salesforce spelling on one answer and the profile spelling on another.
  it('reports the profile spelling, not the matched account name', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('delta harbour'), experience('beta coastal')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-bc', ACCOUNT_NAME: 'Beta Coastal, Inc.', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: 'beta coastal',
      membership: 'member',
    });
  });

  it('keeps the profile spelling for the non-member answer too', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('delta harbour')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour S.A.', IS_MEMBER: false }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({
      employerName: 'delta harbour',
    });
  });

  // An exact-name miss would state "not a member" about a company that is one. A trailing legal form
  // is the one part of a company name routinely written on one side and omitted on the other.
  it('matches a member account whose name carries a legal-form suffix the profile omits', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-acme', ACCOUNT_NAME: 'Acme, LLC', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({
      membership: 'member',
    });
  });

  it('matches when the profile carries the legal form and the account does not', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme Inc.')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-acme', ACCOUNT_NAME: 'Acme', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'member' });
    expect(execute).toHaveBeenCalledWith(expect.anything(), ['ACME'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  // The SQL and the JS normalization are twins; a drift between them fails silently, as a member
  // company reading as a non-member. This pins the shape both sides produce.
  it('compares both sides on the same normalized key', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('  Delta   Harbour S.A. ')]);
    execute.mockResolvedValue(rows());

    await service.getEmployerAffiliation(REQ, 'lfid');

    const [query, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['DELTAHARBOUR']);
    // The whole account-side expression, not a fragment: a change to the suffix alternatives or the
    // whitespace pass on the SQL side must fail here, since every other assertion in this file would
    // survive it on a preselected mocked row.
    expect(query).toContain(
      `REGEXP_REPLACE(REGEXP_REPLACE(TRIM(REGEXP_REPLACE(REGEXP_REPLACE(UPPER(c.ACCOUNT_NAME), '[.,''/]+', ''), '[^A-Z0-9 ]+', ' ')), ' +(${LEGAL_FORM_SUFFIXES.join(
        '|'
      )})$', ''), ' +', '')`
    );
    // And the alternatives are the shared list, spelled out, so neither side can drift alone.
    expect(LEGAL_FORM_SUFFIXES).toContain('LLC');
    expect(LEGAL_FORM_SUFFIXES).toContain('SA');
  });

  // Only one suffix, and never the whole name: "Limited" alone is a company, not a legal form.
  it('does not strip a legal form that is the entire name', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Limited')]);
    execute.mockResolvedValue(rows());

    await service.getEmployerAffiliation(REQ, 'lfid');

    expect(execute).toHaveBeenCalledWith(expect.anything(), ['LIMITED'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  // A/S (Danish, Norwegian) and S/A (Brazilian) are legal forms written with a slash; splitting on it
  // would hide the suffix and miss the member account.
  it('matches a slash-written legal form the profile omits', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Nordic Freight')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-nf', ACCOUNT_NAME: 'Nordic Freight A/S', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'member' });
    expect(execute).toHaveBeenCalledWith(expect.anything(), ['NORDICFREIGHT'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  it('strips a slash-written legal form from the profile side too', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Coastal Energy S/A')]);
    execute.mockResolvedValue(rows());

    await service.getEmployerAffiliation(REQ, 'lfid');

    expect(execute).toHaveBeenCalledWith(expect.anything(), ['COASTALENERGY'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  // The key is Latin-only, so a name in another script reduces to nothing. Keeping the affiliation
  // matters more than resolving it: dropping it would answer `employerName: null` and send someone who
  // does have an employer back to the "add an affiliation" copy — the loop #4314 exists to end.
  it('keeps a non-Latin employer name and answers unresolved, never that it is not a member', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('架空会社')]);

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({
      employerName: '架空会社',
      membership: 'unresolved',
    });
    // An empty key would match any account whose own name is all punctuation, so it is never asked.
    expect(execute).not.toHaveBeenCalled();
  });

  // Dropping the non-ASCII letters would leave a fragment (DENA, CLOUD) that can match another company.
  it.each(['Ödena', 'Ödena'.normalize('NFD'), '架空 Cloud'])('never queries a fragment of the mixed-script name %s', async (name) => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience(name)]);

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toEqual({ employerName: name, membership: 'unresolved' });
    expect(execute).not.toHaveBeenCalled();
  });

  it('counts a non-ASCII account that collides with the key, answering unresolved', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Dena')]);
    execute.mockResolvedValue(
      rows({ ACCOUNT_ID: 'acc-1', ACCOUNT_NAME: 'Dena Ltd', IS_MEMBER: false }, { ACCOUNT_ID: 'acc-2', ACCOUNT_NAME: 'Ödena Ltd', IS_MEMBER: false })
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'unresolved' });
  });

  it('still asks about the resolvable employers alongside a non-Latin one', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('架空会社'), experience('Beta Coastal')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-bc', ACCOUNT_NAME: 'Beta Coastal', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({
      employerName: 'Beta Coastal',
      membership: 'member',
    });
    expect(execute).toHaveBeenCalledWith(expect.anything(), ['BETACOASTAL'], expect.objectContaining({ timeout: expect.any(Number) }));
  });

  // The cap bounds the `IN` list, not the answer. Truncating the names would hide an employer the
  // lookup never saw, and "non-member" would then be stated over a company nobody checked.
  it('answers unresolved when a current employer is past the query cap', async () => {
    const employers = Array.from({ length: 12 }, (_, index) => experience(`Employer ${index}`));
    getWorkExperiencesForKnownUser.mockResolvedValue(employers);
    execute.mockResolvedValue(
      rows(...Array.from({ length: 10 }, (_, index) => ({ ACCOUNT_ID: `acc-${index}`, ACCOUNT_NAME: `Employer ${index}`, IS_MEMBER: false })))
    );

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'unresolved' });
    // Only the cap's worth is asked about; the rest are what leaves the answer unresolved.
    expect(execute.mock.calls[0][1]).toHaveLength(10);
  });

  it('still answers member when an employer past the cap is the only one queried as a member', async () => {
    const employers = Array.from({ length: 12 }, (_, index) => experience(`Employer ${index}`));
    getWorkExperiencesForKnownUser.mockResolvedValue(employers);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-3', ACCOUNT_NAME: 'Employer 3', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({
      employerName: 'Employer 3',
      membership: 'member',
    });
  });

  // Duplicate account names must not let an empty row downgrade a member company.
  it('orders a duplicated company name so the account holding memberships answers', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Acme')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-4', ACCOUNT_NAME: 'Acme', IS_MEMBER: true }));

    await expect(service.getEmployerAffiliation(REQ, 'lfid')).resolves.toMatchObject({ membership: 'member' });
    expect(execute.mock.calls[0][0]).toContain('ORDER BY IS_MEMBER DESC NULLS LAST');
  });

  // The TS key and its SQL twin agree only because every suffix is a single bare word. The TS side
  // compares list entries against whole words, so a multi-word entry ("PTE LTD") could never match
  // there while the SQL side's ' +(...)$' alternation would strip it — the profile keeps the suffix,
  // the account loses it, the keys miss, and a member company reads as unresolved or non-member. A
  // regex metacharacter diverges the other way: '.' is a literal to the TS comparison and a wildcard
  // to Snowflake. Neither shows up as a test failure anywhere else, so pin the precondition itself.
  it('keeps every legal-form suffix a single bare word, which is what makes the two match keys agree', () => {
    expect(LEGAL_FORM_SUFFIXES.length).toBeGreaterThan(0);
    for (const suffix of LEGAL_FORM_SUFFIXES) {
      expect(suffix, `${suffix} must be one uppercase alphanumeric word`).toMatch(/^[A-Z0-9]+$/);
    }
  });

  // luismoriguerra (PR #4319): the route had no server-side budget, unlike #4225's. The client's own
  // cap already spares the reader a hang; this keeps a stalled CDP or warehouse from holding an
  // Express handler and a Snowflake connection for someone who has stopped waiting.
  it('gives up on a stalled lookup rather than holding the request open', async () => {
    vi.useFakeTimers();
    try {
      getWorkExperiencesForKnownUser.mockReturnValue(new Promise(() => {}));
      const pending = service.getEmployerAffiliation(REQ, 'lfid');
      const settled = expect(pending).rejects.toThrow(/exceeded \d+ms budget/);

      await vi.advanceTimersByTimeAsync(ORG_AFFILIATION_LOOKUP_TIMEOUT_MS + 1);

      await settled;
    } finally {
      vi.useRealTimers();
    }
  });

  // Expiry must reach the caller as a failure, not as a successful "we don't know": the empty state
  // renders a failed lookup as `could-not-load` with Retry, and an unknown as `no-organization`.
  it('rejects on expiry instead of answering unresolved', async () => {
    vi.useFakeTimers();
    try {
      getWorkExperiencesForKnownUser.mockReturnValue(new Promise(() => {}));
      const pending = service.getEmployerAffiliation(REQ, 'lfid');
      const settled = pending.then(
        () => 'resolved',
        () => 'rejected'
      );

      await vi.advanceTimersByTimeAsync(ORG_AFFILIATION_LOOKUP_TIMEOUT_MS + 1);

      await expect(settled).resolves.toBe('rejected');
    } finally {
      vi.useRealTimers();
    }
  });

  // Copilot (PR #4319): the deadline only stops the waiting. Snowflake cancels a statement that
  // outruns its own `timeout`, so handing it what is left of the budget is what actually stops the
  // work, rather than leaving a query in the shared pool for a request that has already failed.
  it('spends only what is left of the budget on the warehouse query', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour')]);
    execute.mockResolvedValue(rows({ ACCOUNT_ID: 'acc-dh', ACCOUNT_NAME: 'Delta Harbour', IS_MEMBER: false }));

    await service.getEmployerAffiliation(REQ, 'lfid');

    const options = execute.mock.calls[0][2] as { timeout: number; expectTimeout: boolean } | undefined;
    expect(options?.timeout).toBeGreaterThan(0);
    expect(options?.timeout).toBeLessThanOrEqual(ORG_AFFILIATION_LOOKUP_TIMEOUT_MS);
    // cursor[bot] and Copilot (PR #4319): the deadline is the caller's, and the breaker is pod-wide.
    // A budget the CDP read has already mostly spent would otherwise book Snowflake failures for a
    // healthy warehouse and fail unrelated analytics traffic.
    expect(options?.expectTimeout).toBe(true);
  });

  // Expiry during the CDP half must not be followed by a warehouse read for a request that is gone.
  it('does not start the warehouse query when the budget is already spent', async () => {
    getWorkExperiencesForKnownUser.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + ORG_AFFILIATION_LOOKUP_TIMEOUT_MS + 1);
      return [experience('Delta Harbour')];
    });

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
      await expect(service.getEmployerAffiliation(REQ, 'lfid')).rejects.toThrow(/before the warehouse read/);
      expect(execute).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  // Copilot (PR #4319): `withCache` awaits its Valkey read before the loader runs, so a budget frozen
  // on the other side of that read can already be gone. The loader has to measure it again.
  it('does not start the query when the cache read itself consumed the budget', async () => {
    getWorkExperiencesForKnownUser.mockResolvedValue([experience('Delta Harbour')]);
    // Stand in for a slow Valkey read: the wrapper burns the whole budget, then calls the fetcher.
    withEmployerAffiliationCache.mockImplementationOnce(async (_matchKeys: readonly string[], fetcher: () => Promise<unknown>) => {
      vi.setSystemTime(Date.now() + ORG_AFFILIATION_LOOKUP_TIMEOUT_MS + 1);
      return fetcher();
    });

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
      await expect(service.getEmployerAffiliation(REQ, 'lfid')).rejects.toThrow(/before the warehouse read/);
      expect(execute).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
