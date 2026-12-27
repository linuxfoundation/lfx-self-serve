// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Imported from source, not through the mocked '@lfx-one/shared/utils' barrel, so the SQL/JS
// whitespace-agreement assertion below checks the real implementation.
import { isBackfillEventSource } from '../../../../../packages/shared/src/utils/event.utils';

// Mirrors project.service.spec.ts: the `@lfx-one/shared/*` subpaths aren't wired into this app's
// vitest config, so each is mocked. The event/url/date helpers are pulled in via importActual
// rather than stubbed — the backfill match is the behaviour under test here, so a stub would let
// it regress with the tests still green.
const snowflakeMocks = vi.hoisted(() => ({
  execute: vi.fn(),
}));

vi.mock('@lfx-one/shared/interfaces', () => ({}));
vi.mock('@lfx-one/shared/constants', async () => {
  // Use the real travel fund and request tables so the SQL assertions can't drift from the source of truth.
  const actual = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/events.constants')>(
    '../../../../../packages/shared/src/constants/events.constants'
  );
  const { getCountryByCode } = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/countries.constants')>(
    '../../../../../packages/shared/src/constants/countries.constants'
  );
  const { EVENT_REQUEST_SOURCE_TABLES, TRAVEL_FUND_EVENTS_TABLE } = actual;

  return {
    COMING_SOON_SENTINEL: 'coming-soon',
    GATEWAZE_EVENT_ID_LIKE: 'gatewaze!_%',
    FOUNDATION_EVENTS_LISTED_STATUSES: actual.FOUNDATION_EVENTS_LISTED_STATUSES,
    DEFAULT_EVENT_SORT_FIELD: 'EVENT_START_DATE',
    DEFAULT_VISA_REQUEST_SORT_FIELD: 'APPLICATION_DATE',
    RECOMMENDED_EVENTS_LIMIT: 3,
    EVENT_REQUEST_SOURCE_TABLES,
    EVENT_SOURCE_BACKFILL: 'backfill',
    GITHUB_PRIMARY_SUB_PREFIX: 'github|',
    MY_EVENT_STATUS: { ATTENDED: 'Attended', REGISTERED: 'Registered', NOT_REGISTERED: 'Not Registered' },
    ORG_SEARCH_CREATE_ORG_DEFAULTS: actual.ORG_SEARCH_CREATE_ORG_DEFAULTS,
    TRAVEL_FUND_EVENTS_TABLE,
    // Real travel fund question rules, so the payload and validation tests check the shipped values
    TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH: actual.TRAVEL_FUND_CNCF_PROJECTS_LIST_MAX_LENGTH,
    TRAVEL_FUND_COMMUNITY_USER_SERVICE_EVENT_ID: actual.TRAVEL_FUND_COMMUNITY_USER_SERVICE_EVENT_ID,
    TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH: actual.TRAVEL_FUND_DIVERSITY_OTHER_DESCRIPTION_MAX_LENGTH,
    TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR: actual.TRAVEL_FUND_GITHUB_ACCOUNT_NOT_LINKED_ERROR,
    TRAVEL_FUND_ORG_FUNDING_OPTIONS: actual.TRAVEL_FUND_ORG_FUNDING_OPTIONS,
    TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF: actual.TRAVEL_FUND_ORG_FUNDING_OPTIONS_CNCF,
    TRAVEL_FUND_PROJECT_IDS: actual.TRAVEL_FUND_PROJECT_IDS,
    TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH: actual.TRAVEL_FUND_SCHOLARSHIP_REASON_MAX_LENGTH,
    YES_NO_OPTIONS: actual.YES_NO_OPTIONS,
    VALID_EVENT_SORT_FIELDS: new Set(['EVENT_NAME', 'PROJECT_NAME', 'EVENT_START_DATE', 'EVENT_CITY']),
    VALID_VISA_REQUEST_SORT_FIELDS: new Set(['EVENT_NAME', 'EVENT_CITY', 'APPLICATION_DATE']),
    VIRTUAL_REGISTRATION_COLUMN: actual.VIRTUAL_REGISTRATION_COLUMN,
    WHOLE_NUMBER_PATTERN: /^\d+$/,
    getCountryByCode,
  };
});
vi.mock('@lfx-one/shared/utils', async () => {
  const eventUtils = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/event.utils')>(
    '../../../../../packages/shared/src/utils/event.utils'
  );
  const urlUtils = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/url.utils')>(
    '../../../../../packages/shared/src/utils/url.utils'
  );
  const dateUtils = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/date-time.utils')>(
    '../../../../../packages/shared/src/utils/date-time.utils'
  );
  const linkUtils = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/event-registration-link.utils')>(
    '../../../../../packages/shared/src/utils/event-registration-link.utils'
  );
  // Real Online presence rules, so the travel fund payload tests check the shipped regexes and link order
  const profileUtils = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/travel-fund-profile.utils')>(
    '../../../../../packages/shared/src/utils/travel-fund-profile.utils'
  );
  return {
    ...profileUtils,
    isBackfillEventSource: eventUtils.isBackfillEventSource,
    normalizeCompanyWebsite: eventUtils.normalizeCompanyWebsite,
    extractEventSlugFromUrl: linkUtils.extractEventSlugFromUrl,
    canonicalEventPageIdentity: linkUtils.canonicalEventPageIdentity,
    toSafeHttpsUrl: linkUtils.toSafeHttpsUrl,
    normalizeToUrl: urlUtils.normalizeToUrl,
    dateOnlyToUtcMidnightIso: dateUtils.dateOnlyToUtcMidnightIso,
    formatDateToUTC: dateUtils.formatDateToUTC,
    isLocalDateOnlyString: dateUtils.isLocalDateOnlyString,
  };
});
vi.mock('./snowflake.service', () => ({
  SnowflakeService: { getInstance: () => ({ execute: snowflakeMocks.execute }) },
}));
vi.mock('./user.service', () => ({
  UserService: class {},
}));
const auth0Mocks = vi.hoisted(() => ({ getUserIdentities: vi.fn(), getEffectiveSub: vi.fn(), isImpersonating: vi.fn(() => false) }));
vi.mock('./auth0.service', () => ({
  Auth0Service: class {
    public getUserIdentities = auth0Mocks.getUserIdentities;
  },
}));
vi.mock('../utils/auth-helper', () => ({ getEffectiveSub: auth0Mocks.getEffectiveSub, isImpersonating: auth0Mocks.isImpersonating }));
// The real resolver reaches Cvent and LaunchDarkly; this spec covers the events service, so the resolver is a controllable stub.
const { resolveMany } = vi.hoisted(() => ({ resolveMany: vi.fn() }));
vi.mock('./registration-mode-resolver.service', () => ({ getRegistrationModeResolver: () => ({ resolveMany }) }));
// The flag and the lookup live elsewhere; the per-slug check is a controllable stub here and covered in wallet-pass-availability.service.spec.ts.
const { availableFor } = vi.hoisted(() => ({ availableFor: vi.fn() }));
vi.mock('./wallet-pass-availability.service', () => ({
  WalletPassAvailability: class {
    public availableFor = availableFor;
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

const { EventsService } = await import('./events.service');
const { logger } = await import('./logger.service');

const USER_EMAIL = 'delegate@acme-motors.example';
const SALESFORCE_ID = '003000000000001AAA';
/** Salesforce ID lookup failed (or impersonation token missing): email-only match. */
const REGISTRANT = { email: USER_EMAIL, userId: null };
const ID_REGISTRANT = { email: USER_EMAIL, userId: SALESFORCE_ID };

/** Minimal MyEventRow shaped like a PLATINUM_LFX_ONE.EVENT_REGISTRATIONS row. */
function buildRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    EVENT_ID: 'evt-1',
    EVENT_NAME: 'Example Community Summit',
    EVENT_START_DATE: '2026-08-19T07:00:00.000Z',
    EVENT_END_DATE: '2026-08-21T07:00:00.000Z',
    EVENT_LOCATION: null,
    EVENT_CITY: 'Shanghai',
    EVENT_COUNTRY: 'China',
    PROJECT_ID: 'proj-1',
    PROJECT_NAME: 'Example Foundation',
    PROJECT_SLUG: 'example',
    ACCOUNT_NAME: 'Example Account',
    ACCOUNT_LOGO_URL: null,
    USER_ROLE: 'Attendee',
    REGISTRATION_STATUS: 'Accepted',
    TF_REQUEST_STATUS: null,
    VL_REQUEST_STATUS: null,
    GROSS_REVENUE: null,
    TAX_AMOUNT: null,
    NET_REVENUE: null,
    IS_PAST_EVENT: false,
    EVENT_SOURCE: 'backfill',
    EVENT_URL: null,
    EVENT_REGISTRATION_URL: null,
    USER_ATTENDED: 1,
    IS_REGISTERED: true,
    TRAVEL_FUND_END_TS: null,
    TOTAL_RECORDS: 1,
    ...overrides,
  };
}

describe('EventsService.getMyEvents status derivation', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EventsService();
  });

  async function statusFor(overrides: Record<string, unknown>): Promise<string> {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow(overrides)] });
    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);
    return result.data[0].status;
  }

  it('reports Attended for an attended backfill row whose IS_PAST_EVENT snapshot is stale', async () => {
    // The reported bug: dbt hard-codes user_attended = TRUE for backfill rows, but IS_PAST_EVENT is
    // a build-time snapshot that can still read FALSE after the event has happened.
    await expect(statusFor({ EVENT_SOURCE: 'backfill', IS_PAST_EVENT: false, USER_ATTENDED: 1 })).resolves.toBe('Attended');
  });

  it.each([[' Backfill '], ['BACKFILL']])('matches EVENT_SOURCE %j regardless of case and whitespace', async (source) => {
    await expect(statusFor({ EVENT_SOURCE: source, IS_PAST_EVENT: false, USER_ATTENDED: 1 })).resolves.toBe('Attended');
  });

  it('reports Registered for a backfill row the user did not attend', async () => {
    await expect(statusFor({ EVENT_SOURCE: 'backfill', IS_PAST_EVENT: false, USER_ATTENDED: 0 })).resolves.toBe('Registered');
  });

  it('still reports Attended for a non-backfill past event', async () => {
    await expect(statusFor({ EVENT_SOURCE: 'cvent', IS_PAST_EVENT: true, USER_ATTENDED: 1 })).resolves.toBe('Attended');
  });

  it.each([['cvent'], [null]])('still reports Registered for a non-past event with EVENT_SOURCE %j', async (source) => {
    await expect(statusFor({ EVENT_SOURCE: source, IS_PAST_EVENT: false, USER_ATTENDED: 1 })).resolves.toBe('Registered');
  });

  it('still reports Not Registered when the user has no registration', async () => {
    await expect(statusFor({ EVENT_SOURCE: 'backfill', IS_PAST_EVENT: true, USER_ATTENDED: 1, IS_REGISTERED: false })).resolves.toBe('Not Registered');
  });
});

describe('EventsService.getMyEvents registration', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    resolveMany.mockReset();
    service = new EventsService();
  });

  it('adds the resolved registration beside the legacy registrationUrl, deriving the slug from the event url', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [buildRow({ EVENT_URL: 'https://events.example.org/my-event-2027/', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' })],
    });
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) =>
      inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/abc?utm_source=lfx-one' }))
    );

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(result.data[0].registration).toEqual({ mode: 'cvent', url: 'https://cvent.me/abc?utm_source=lfx-one' });
    expect(result.data[0].registrationUrl).toBe('https://cvent.me/abc');
    expect(resolveMany.mock.calls[0][1]).toEqual([
      { slug: 'my-event-2027', eventUrl: 'https://events.example.org/my-event-2027/', registrationUrl: 'https://cvent.me/abc' },
    ]);
  });

  it('marks only registered events the wallet pass can be served for, evaluated on the server', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        buildRow({ EVENT_ID: 'in', EVENT_URL: 'https://events.example.org/in-list/', IS_REGISTERED: true }),
        buildRow({ EVENT_ID: 'out', EVENT_URL: 'https://events.example.org/not-in-list/', IS_REGISTERED: true }),
        buildRow({ EVENT_ID: 'unreg', EVENT_URL: 'https://events.example.org/in-list/', IS_REGISTERED: false }),
      ],
    });
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) => inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/abc' })));
    availableFor.mockImplementation(async (_req: unknown, events: { slug: string | null }[]) => events.map((event) => event.slug === 'in-list'));

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(result.data.map((event) => [event.id, event.walletPassAvailable])).toEqual([
      ['in', true],
      ['out', false],
      ['unreg', false],
    ]);
    // The event_uid candidate is the EVENT_ID of the person's own registration row; unregistered rows are not asked about.
    expect(availableFor).toHaveBeenCalledWith(expect.anything(), [
      { slug: 'in-list', eventId: 'in' },
      { slug: 'not-in-list', eventId: 'out' },
    ]);
  });

  it('offers the pass for a registered row that has an event id but no URL (no slug), asking with the row event id', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ EVENT_ID: 'lfpl7ZCH2OcerPMbRR', EVENT_URL: null, IS_REGISTERED: true })] });
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) => inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/abc' })));
    availableFor.mockImplementation(async (_req: unknown, events: { eventId: string }[]) => events.map((event) => event.eventId === 'lfpl7ZCH2OcerPMbRR'));

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0, isPast: false } as never);

    expect(result.data[0].walletPassAvailable).toBe(true);
    expect(availableFor).toHaveBeenCalledWith(expect.anything(), [{ slug: null, eventId: 'lfpl7ZCH2OcerPMbRR' }]);
  });

  it('never offers the pass in visa mode, where ids are Salesforce ids, and never asks about them', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [buildRow({ EVENT_ID: 'a0P5e00000AbCdEFGH', PLATFORM_EVENT_ID: 'lfpl7ZCH2OcerPMbRR', IS_REGISTERED: true })],
    });
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) => inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/abc' })));
    availableFor.mockResolvedValue([true]);

    const result = await service.getMyEvents({} as never, REGISTRANT, {
      pageSize: 10,
      offset: 0,
      isPast: false,
      registeredOnly: true,
      isVisaRequestAccepted: true,
    } as never);

    expect(result.data[0].walletPassAvailable).toBeUndefined();
    expect(availableFor).not.toHaveBeenCalled();
  });

  it('never asks about a row whose id was swapped for a Salesforce id (platformEventId set), even outside visa mode', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [buildRow({ EVENT_ID: 'a0P5e00000AbCdEFGH', PLATFORM_EVENT_ID: 'lfpl7ZCH2OcerPMbRR', IS_REGISTERED: true })],
    });
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) => inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/abc' })));
    availableFor.mockResolvedValue([true]);

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0, isPast: false } as never);

    expect(result.data[0].walletPassAvailable).toBeUndefined();
    expect(availableFor).not.toHaveBeenCalled();
  });

  it('never offers the pass on past rows, and never asks about them', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ IS_REGISTERED: true })] });
    availableFor.mockResolvedValue([true]);

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0, isPast: true } as never);

    expect(result.data[0].walletPassAvailable).toBeUndefined();
    expect(availableFor).not.toHaveBeenCalled();
  });

  it('hides the wallet pass everywhere when the flags cannot be evaluated', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ IS_REGISTERED: true })] });
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) => inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/abc' })));
    availableFor.mockRejectedValue(new Error('launchdarkly down'));

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(result.data).toHaveLength(1);
    expect(result.data[0].walletPassAvailable).toBeUndefined();
    // The failure is logged (operation and error only, no event or user data), not swallowed silently.
    expect(logger.warning).toHaveBeenCalledWith(expect.anything(), 'get_my_events', 'Wallet pass availability failed; hiding the action', {
      err: expect.objectContaining({ message: 'launchdarkly down' }),
    });
  });

  it('returns the events without registration when resolution fails', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({})] });
    resolveMany.mockRejectedValue(new Error('boom'));

    const result = await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(result.data).toHaveLength(1);
    expect(result.data[0].registration).toBeUndefined();
  });
});

describe('EventsService.getEventLinksBySlug', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EventsService();
  });

  it('returns the matching event links and ignores rows whose url slug differs', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        { EVENT_URL: 'https://events.example.org/other-event/', EVENT_REGISTRATION_URL: 'https://cvent.me/no' },
        { EVENT_URL: 'https://events.example.org/my-event-2027/', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toEqual({
      eventUrl: 'https://events.example.org/my-event-2027/',
      registrationUrl: 'https://cvent.me/abc',
    });
    expect(snowflakeMocks.execute.mock.calls[0][1]).toEqual(['%/my-event-2027']);
  });

  it('returns null when many rows for page A hide an older row for page B', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        ...Array.from({ length: 25 }, () => ({ EVENT_URL: 'https://events.example.org/a/my-event-2027/', EVENT_REGISTRATION_URL: 'https://cvent.me/a' })),
        { EVENT_URL: 'https://other.example.org/b/my-event-2027/', EVENT_REGISTRATION_URL: 'https://cvent.me/b' },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toBeNull();
    expect(snowflakeMocks.execute.mock.calls[0][0]).not.toContain('LIMIT');
  });

  it('matches on the URL path, not the raw string: query and fragment are cut before the suffix match', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        { EVENT_URL: 'https://events.example.org/my-event-2027/?utm_source=email', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' },
        { EVENT_URL: 'https://events.example.org/other-event#my-event-2027', EVENT_REGISTRATION_URL: null },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toEqual({
      eventUrl: 'https://events.example.org/my-event-2027/?utm_source=email',
      registrationUrl: 'https://cvent.me/abc',
    });
    const sql = snowflakeMocks.execute.mock.calls[0][0] as string;
    expect(sql).toContain("REGEXP_REPLACE(LOWER(EVENT_URL), '[?#].*$', '')");
    expect(sql).toContain('RTRIM(');
    await expect(service.getEventLinksBySlug({} as never, 'other-event')).resolves.toMatchObject({
      eventUrl: 'https://events.example.org/other-event#my-event-2027',
    });
  });

  it('treats the same page with and without a query, fragment or trailing slash as one page', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        { EVENT_URL: 'https://events.example.org/my-event-2027/?utm_source=email', EVENT_REGISTRATION_URL: null },
        { EVENT_URL: 'https://Events.Example.org/my-event-2027#agenda', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toMatchObject({ registrationUrl: 'https://cvent.me/abc' });
  });

  it('prefers a row with a usable https registration url over a newer row with an http one', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        { EVENT_URL: 'https://events.example.org/my-event-2027/', EVENT_REGISTRATION_URL: 'http://cvent.me/stale' },
        { EVENT_URL: 'https://events.example.org/my-event-2027', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toMatchObject({ registrationUrl: 'https://cvent.me/abc' });
  });

  it('resolves an http event url with an https registration url', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [{ EVENT_URL: 'http://events.example.org/my-event-2027/', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' }],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toEqual({
      eventUrl: 'http://events.example.org/my-event-2027/',
      registrationUrl: 'https://cvent.me/abc',
    });
  });

  it('still returns null for two genuinely different pages that share the slug', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        { EVENT_URL: 'https://events.example.org/my-event-2027/?utm_source=a', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' },
        { EVENT_URL: 'https://events.example.org/archive/my-event-2027', EVENT_REGISTRATION_URL: 'https://cvent.me/def' },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toBeNull();
  });

  it('returns null when two different event pages share the slug', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        { EVENT_URL: 'https://events.example.org/my-event-2027/', EVENT_REGISTRATION_URL: 'https://cvent.me/abc' },
        { EVENT_URL: 'https://other.example.net/my-event-2027', EVENT_REGISTRATION_URL: 'https://example.net/register' },
      ],
    });
    await expect(service.getEventLinksBySlug({} as never, 'my-event-2027')).resolves.toBeNull();
  });

  it('skips registration resolution for past events', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({})] });
    await service.getMyEvents({} as never, REGISTRANT, { isPast: true, pageSize: 10, offset: 0 } as never);
    expect(resolveMany).not.toHaveBeenCalled();
  });

  it('returns null when nothing matches or the query fails', async () => {
    snowflakeMocks.execute.mockResolvedValueOnce({ rows: [] });
    await expect(service.getEventLinksBySlug({} as never, 'nope')).resolves.toBeNull();
    snowflakeMocks.execute.mockRejectedValueOnce(new Error('down'));
    await expect(service.getEventLinksBySlug({} as never, 'nope')).resolves.toBeNull();
  });
});

describe('EventsService.getMyEvents query failures', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [], metadata: [] });
    service = new EventsService();
  });

  it.each([1, 10])('propagates Upcoming registered-only query errors with pageSize=%s', async (pageSize) => {
    const error = new Error('Snowflake unavailable');
    snowflakeMocks.execute.mockRejectedValueOnce(error);

    await expect(service.getMyEvents({} as never, REGISTRANT, { isPast: false, registeredOnly: true, pageSize, offset: 0, sortOrder: 'ASC' })).rejects.toBe(
      error
    );
  });

  it('returns a genuine zero when the registered-count query succeeds without rows', async () => {
    await expect(
      service.getMyEvents({} as never, REGISTRANT, { isPast: false, registeredOnly: true, pageSize: 1, offset: 0, sortOrder: 'ASC' })
    ).resolves.toEqual({ data: [], total: 0, pageSize: 1, offset: 0 });
  });

  it.each([
    { isPast: false, registeredOnly: undefined },
    { isPast: false, registeredOnly: false },
    { isPast: true, registeredOnly: true },
    { isPast: undefined, registeredOnly: true },
  ])('preserves the empty fallback for isPast=$isPast, registeredOnly=$registeredOnly', async (scope) => {
    snowflakeMocks.execute.mockRejectedValueOnce(new Error('Snowflake unavailable'));

    await expect(service.getMyEvents({} as never, REGISTRANT, { ...scope, pageSize: 25, offset: 10, sortOrder: 'ASC' })).resolves.toEqual({
      data: [],
      total: 0,
      pageSize: 25,
      offset: 10,
    });
  });
});

describe('EventsService.getMyEvents past-event SQL', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  async function sqlFor(options: Record<string, unknown>): Promise<string> {
    await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0, ...options } as never);
    return snowflakeMocks.execute.mock.calls[0][0] as string;
  }

  it('recomputes the past flag from the dates only for backfill rows', async () => {
    const sql = await sqlFor({ isPast: true });

    expect(sql).toContain("LOWER(TRIM(EVENT_SOURCE, ' \\t\\n\\r')) = 'backfill'");
    expect(sql).toContain('COALESCE(EVENT_END_DATE, EVENT_START_DATE) < CURRENT_DATE()');
    // The ELSE branch is the guarantee that every other source keeps its stored value.
    expect(sql).toContain('ELSE IS_PAST_EVENT END');
  });

  it('negates the same expression for the upcoming tab', async () => {
    const sql = await sqlFor({ isPast: false, affiliatedProjectSlugs: ['example'] });

    expect(sql).toContain('WHERE NOT (CASE WHEN');
    expect(sql).not.toContain('IS_PAST_EVENT = FALSE');
  });

  it('selects EVENT_SOURCE in both upcoming CTEs so the UNION ALL column lists stay aligned', async () => {
    const sql = await sqlFor({ isPast: false, affiliatedProjectSlugs: ['example'] });

    expect(sql.match(/^\s*EVENT_SOURCE,$/gm)).toHaveLength(2);
    expect(sql).toContain('e.EVENT_SOURCE,');
  });

  it('scopes the combined-CTE dedup to the whole union, not just the last branch', async () => {
    // QUALIFY binds to a single SELECT block, so the union has to be wrapped: written directly
    // after UNION ALL it only dedups affiliated_upcoming and duplicates cross-branch events.
    const sql = await sqlFor({ isPast: false, affiliatedProjectSlugs: ['example'] });
    const combined = sql.slice(sql.indexOf('combined AS ('));
    const wrapperOpen = combined.indexOf('SELECT * FROM (');
    // Each branch landmark pins its priority literal to its source; the QUALIFY landmark spans the
    // ORDER BY through "= 1", so a DESC flip or a changed row-number predicate stops matching too.
    const firstBranch = combined.indexOf('SELECT *, 1 AS SOURCE_PRIORITY FROM registered_events');
    const lastBranch = combined.indexOf('SELECT *, 2 AS SOURCE_PRIORITY FROM affiliated_upcoming');
    const qualify = combined.indexOf('QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY SOURCE_PRIORITY) = 1');

    // Ordering alone passes on a missing landmark (indexOf returns -1), so require each to exist.
    for (const landmark of [wrapperOpen, firstBranch, lastBranch, qualify]) {
      expect(landmark).toBeGreaterThanOrEqual(0);
    }
    expect(wrapperOpen).toBeLessThan(firstBranch);
    expect(combined.slice(lastBranch, qualify)).toContain(')');
  });

  it('selects EVENT_SOURCE in the past branch', async () => {
    const sql = await sqlFor({ isPast: true });

    expect(sql).toContain('EVENT_SOURCE,');
  });

  it('trims the same whitespace Snowflake-side that isBackfillEventSource trims in JS', async () => {
    // Snowflake's one-argument TRIM strips only spaces. Without the explicit character set a value
    // like '\tbackfill\n' would take the ELSE branch in SQL while the mapper called it Attended,
    // stranding the row in Upcoming with a Past status.
    const sql = await sqlFor({ isPast: true });

    expect(sql).not.toContain('TRIM(EVENT_SOURCE))');
    for (const ws of ['\\t', '\\n', '\\r']) {
      expect(sql).toContain(ws);
    }
    expect(isBackfillEventSource('\tbackfill\n')).toBe(true);
  });
});

describe('EventsService.getMyEvents co-located exclusion', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  async function queryFor(options: Record<string, unknown>): Promise<{ sql: string; binds: string[] }> {
    await service.getMyEvents({} as never, REGISTRANT, { pageSize: 10, offset: 0, ...options } as never);
    const [sql, binds] = snowflakeMocks.execute.mock.calls[0] as [string, string[]];
    return { sql, binds };
  }

  function placeholderCount(sql: string): number {
    return (sql.match(/\?/g) ?? []).length;
  }

  it('hides co-located events inside affiliated_upcoming only, so registered events are never hidden', async () => {
    const { sql } = await queryFor({ isPast: false, affiliatedProjectSlugs: ['example'] });
    const affiliatedStart = sql.indexOf('affiliated_upcoming AS (');
    const registeredStart = sql.indexOf('registered_events AS (');
    const exclusion = sql.indexOf('AND COALESCE(IS_COLOCATED_EVENT, FALSE) = FALSE');

    for (const landmark of [affiliatedStart, registeredStart, exclusion]) {
      expect(landmark).toBeGreaterThanOrEqual(0);
    }
    expect(affiliatedStart).toBeLessThan(exclusion);
    expect(exclusion).toBeLessThan(registeredStart);
    expect(sql.slice(registeredStart)).not.toContain('IS_COLOCATED_EVENT');
  });

  it('reads the flag from EVENT_REGISTRATIONS without a dimension subquery', async () => {
    const { sql } = await queryFor({ isPast: false, affiliatedProjectSlugs: ['example'] });

    expect(sql).not.toContain('SILVER_DIM.EVENTS');
    expect(sql).not.toContain('NOT IN (SELECT');
  });

  it('adds no binds between the affiliated slugs and the user email', async () => {
    const { binds } = await queryFor({ isPast: false, affiliatedProjectSlugs: ['a', 'b'] });

    expect(binds.slice(0, 3)).toEqual(['a', 'b', USER_EMAIL]);
  });

  it.each([
    ['no affiliated slugs', {}],
    ['an eventId and slugs', { eventId: 'evt-1', affiliatedProjectSlugs: ['a', 'b'] }],
    ['a visa-mode eventId and slugs', { eventId: 'evt-1', affiliatedProjectSlugs: ['a', 'b'], registeredOnly: true, isVisaRequestAccepted: true }],
  ])('keeps the bind count equal to the placeholder count with %s', async (_label, options) => {
    const { sql, binds } = await queryFor({ isPast: false, ...options });

    expect(binds).toHaveLength(placeholderCount(sql));
  });

  it('leaves the past branch unfiltered', async () => {
    const { sql } = await queryFor({ isPast: true });

    expect(sql).not.toContain('IS_COLOCATED_EVENT');
  });
});

describe('EventsService.getEventOrganizations registration scope', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  async function queryFor(options: Record<string, unknown>) {
    await service.getEventOrganizations({} as never, REGISTRANT, options);
    const [sql, binds] = snowflakeMocks.execute.mock.calls[0] as [string, string[]];
    expect(binds).toHaveLength((sql.match(/\?/g) ?? []).length);
    return { sql, binds };
  }

  it('omits affiliated discovery and its binds for My Registrations, including registered co-located events', async () => {
    const { sql, binds } = await queryFor({
      isPast: false,
      registeredOnly: true,
      affiliatedProjectSlugs: ['alpha', 'beta'],
      projectName: 'Example Foundation',
    });

    expect(sql).toContain("LOWER(USER_EMAIL) = ? AND REGISTRATION_STATUS = 'Accepted'");
    expect(sql).not.toContain('LOWER(PROJECT_SLUG)');
    expect(sql).not.toContain('IS_COLOCATED_EVENT');
    expect(binds).toEqual([USER_EMAIL, 'Example Foundation']);
  });

  it.each([undefined, false])('defaults registeredOnly=%s to accepted registrations OR non-co-located affiliated discovery', async (registeredOnly) => {
    const { sql, binds } = await queryFor({ isPast: false, registeredOnly, affiliatedProjectSlugs: ['alpha', 'beta'], projectName: 'Example Foundation' });

    expect(sql).toMatch(
      /\(LOWER\(USER_EMAIL\) = \? AND REGISTRATION_STATUS = 'Accepted'\)\s+OR \(LOWER\(PROJECT_SLUG\) IN \(\?, \?\)\s+AND COALESCE\(IS_COLOCATED_EVENT, FALSE\) = FALSE\)/
    );
    expect(binds).toEqual([USER_EMAIL, 'alpha', 'beta', 'Example Foundation']);
  });

  it.each([true, false])('has no discovery restriction or extra binds without affiliations, registeredOnly=%s', async (registeredOnly) => {
    const { sql, binds } = await queryFor({ isPast: false, registeredOnly });

    expect(sql).not.toContain('LOWER(PROJECT_SLUG)');
    expect(sql).not.toContain('IS_COLOCATED_EVENT');
    expect(binds).toEqual([USER_EMAIL]);
  });

  it.each([true, false])('leaves Past unchanged even with affiliated slugs and registeredOnly=%s', async (registeredOnly) => {
    const { sql, binds } = await queryFor({ isPast: true, registeredOnly, affiliatedProjectSlugs: ['alpha'], projectName: 'Example Foundation' });

    expect(sql).toContain('WHERE LOWER(USER_EMAIL) = ?');
    expect(sql).not.toContain('REGISTRATION_STATUS');
    expect(sql).not.toContain('IS_COLOCATED_EVENT');
    expect(sql).not.toContain('PROJECT_SLUG');
    expect(binds).toEqual([USER_EMAIL, 'Example Foundation']);
  });
});

describe('EventsService.getMyEvents upcoming eligibility filters', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  async function sqlFor(options: Record<string, unknown>): Promise<string> {
    await service.getMyEvents({} as never, REGISTRANT, { isPast: false, pageSize: 10, offset: 0, ...options } as never);
    return snowflakeMocks.execute.mock.calls[0][0] as string;
  }

  it('matches the user email case-insensitively in both user CTEs', async () => {
    const sql = await sqlFor({ registeredOnly: true });

    expect(sql.match(/WHERE LOWER\(USER_EMAIL\) = \?/g)).toHaveLength(2);
    expect(sql).not.toMatch(/WHERE USER_EMAIL = \?/);
  });

  it('keeps one registration per event, preferring Accepted then attended', async () => {
    const sql = await sqlFor({ registeredOnly: true });

    expect(sql).toContain(
      "QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY IFF(REGISTRATION_STATUS = 'Accepted', 0, 1), USER_ATTENDED DESC NULLS LAST) = 1"
    );
  });

  it('requires an Accepted registration by default (visa letters)', async () => {
    const sql = await sqlFor({ registeredOnly: true, isVisaRequestAccepted: true });

    expect(sql.match(/AND REGISTRATION_STATUS = 'Accepted'/g)).toHaveLength(2);
    expect(sql).toContain('AND r.IS_VISA_REQUEST_ACCEPTED = TRUE');
  });
});

describe('EventsService.getMyEvents visa letter event ID', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  async function callFor(options: Record<string, unknown>): Promise<[string, string[]]> {
    await service.getMyEvents({} as never, REGISTRANT, { isPast: false, pageSize: 10, offset: 0, ...options } as never);
    return snowflakeMocks.execute.mock.calls[0] as [string, string[]];
  }

  const VISA = { registeredOnly: true, isVisaRequestAccepted: true };

  it('keys visa picker rows on the Salesforce event ID, falling back to EVENT_ID, and keeps the platform ID', async () => {
    const [sql] = await callFor(VISA);

    expect(sql).toContain('COALESCE(e.SALESFORCE_EVENT_ID, e.EVENT_ID) AS EVENT_ID, e.EVENT_ID AS PLATFORM_EVENT_ID,');
    expect(sql.match(/EVENT_REGISTRATION_URL,\s*SALESFORCE_EVENT_ID,\s*IS_VISA_REQUEST_ACCEPTED\s*FROM/g)).toHaveLength(2);
    // The registration join still uses the platform event ID.
    expect(sql).toContain('LEFT JOIN user_reg r ON e.EVENT_ID = r.EVENT_ID');
  });

  it('dedupes visa picker rows on the visa event ID, keeping the registered, then visa-eligible, then Salesforce-matched row', async () => {
    const [sql] = await callFor(VISA);

    // The dedupe runs before the eligibility filter, so it must rank an eligible row above an ineligible one sharing the key.
    expect(sql).toContain(
      'QUALIFY ROW_NUMBER() OVER (PARTITION BY COALESCE(SALESFORCE_EVENT_ID, EVENT_ID) ORDER BY SOURCE_PRIORITY, IFF(COALESCE(IS_VISA_REQUEST_ACCEPTED, FALSE), 0, 1), IFF(SALESFORCE_EVENT_ID IS NULL, 1, 0), EVENT_ID) = 1'
    );
    expect(sql).not.toContain('PARTITION BY EVENT_ID ORDER BY SOURCE_PRIORITY)');
  });

  it('matches a visa deep link on the Salesforce event ID or EVENT_ID in both event CTEs', async () => {
    const [sql, binds] = await callFor({ ...VISA, eventId: 'sf-1' });

    expect(sql.match(/AND \(SALESFORCE_EVENT_ID = \? OR EVENT_ID = \?\)/g)).toHaveLength(2);
    expect(sql).not.toMatch(/AND EVENT_ID = \?/);
    expect(binds).toEqual(['sf-1', 'sf-1', USER_EMAIL, 'sf-1', 'sf-1', USER_EMAIL]);
  });

  it('leaves the non-visa upcoming list keyed on EVENT_ID', async () => {
    const [sql, binds] = await callFor({ registeredOnly: true, eventId: 'evt-1' });

    expect(sql).not.toContain('SALESFORCE_EVENT_ID');
    expect(sql).not.toContain('AS PLATFORM_EVENT_ID');
    expect(sql).toContain('QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY SOURCE_PRIORITY) = 1');
    // Neither event CTE adds the visa-only columns (user_reg still reads its own IS_VISA_REQUEST_ACCEPTED).
    expect(sql.match(/EVENT_REGISTRATION_URL\s*FROM/g)).toHaveLength(2);
    expect(sql.match(/AND EVENT_ID = \?/g)).toHaveLength(2);
    expect(binds).toEqual(['evt-1', USER_EMAIL, 'evt-1', USER_EMAIL]);
  });

  it('returns the Salesforce ID as the event id and the platform ID alongside', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [
        {
          EVENT_ID: 'sf-1',
          PLATFORM_EVENT_ID: 'platform-1',
          EVENT_NAME: 'Event',
          EVENT_START_DATE: '2099-01-01',
          EVENT_END_DATE: '2099-01-02',
          IS_REGISTERED: true,
          REGISTRATION_STATUS: 'Accepted',
          TOTAL_RECORDS: 1,
        },
      ],
    });

    const result = await service.getMyEvents({} as never, REGISTRANT, { isPast: false, pageSize: 10, offset: 0, ...VISA } as never);

    expect(result.data[0]).toMatchObject({ id: 'sf-1', platformEventId: 'platform-1' });
  });
});

describe('EventsService.getTravelFundEvents', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  async function callFor(options: Record<string, unknown> = {}): Promise<[string, unknown[]]> {
    await service.getTravelFundEvents({} as never, { pageSize: 10, offset: 0, ...options } as never);
    return snowflakeMocks.execute.mock.calls[0] as [string, unknown[]];
  }

  it('is independent of the signed-in user and rechecks the deadline the hourly table may have missed', async () => {
    const [sql, binds] = await callFor();

    expect(sql).not.toContain('USER_EMAIL');
    expect(sql).toContain("(IS_COMMUNITY_EVENT OR TRAVEL_FUND_END_TS > CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP())::TIMESTAMP_NTZ)");
    expect(binds).not.toContain(USER_EMAIL);
  });

  it('reads the travel fund table, which already applies the status rule', async () => {
    const [sql] = await callFor();

    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.TRAVEL_FUND_EVENTS');
    expect(sql).not.toContain('EVENT_REGISTRATIONS');
    expect(sql).not.toContain('EVENT_STATUS IN');
    expect(sql).not.toContain('IS_TRAVEL_FUND_ACCEPTED');
  });

  it('uses the Salesforce event ID, which the user-service validates, and carries the platform ID', async () => {
    const [sql] = await callFor();

    expect(sql).toContain('SALESFORCE_EVENT_ID AS EVENT_ID');
    expect(sql).toContain('PLATFORM_EVENT_ID,');
    expect(sql).toContain('NULL AS EVENT_SOURCE');
  });

  it('maps the platform event ID for deep-link matching', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ EVENT_ID: 'sf-1', PLATFORM_EVENT_ID: 'platform-1' })] });

    const result = await service.getTravelFundEvents({} as never, { pageSize: 10, offset: 0 } as never);

    expect(result.data[0]).toMatchObject({ id: 'sf-1', platformEventId: 'platform-1' });
    expect(result.data[0]).not.toHaveProperty('isCommunityEvent');
  });

  it('maps the project ID, which decides the project-specific questions', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [buildRow({ PROJECT_ID: 'a0941000002wBz4AAE' }), buildRow({ EVENT_ID: 'sf-community', PROJECT_ID: null })],
    });

    const result = await service.getTravelFundEvents({} as never, { pageSize: 10, offset: 0 } as never);

    expect(result.data[0].projectId).toBe('a0941000002wBz4AAE');
    expect(result.data[1]).not.toHaveProperty('projectId');
  });

  it('lists the community event after all dated events', async () => {
    const [sql] = await callFor();

    expect(sql).toContain('ORDER BY IS_COMMUNITY_EVENT ASC, EVENT_START_DATE ASC, EVENT_ID ASC');
  });

  it('keeps the community event under the time filter', async () => {
    const [sql, binds] = await callFor({ startDateFrom: '2026-12-01T00:00:00.000Z', startDateTo: '2026-12-31T00:00:00.000Z' });

    expect(sql).toContain('AND (IS_COMMUNITY_EVENT OR EVENT_START_DATE >= ?)');
    expect(sql).toContain('AND (IS_COMMUNITY_EVENT OR EVENT_START_DATE <= ?)');
    expect(binds).toEqual(['2026-12-01T00:00:00.000Z', '2026-12-31T00:00:00.000Z']);
  });

  it('maps the undated community event with no date', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [buildRow({ EVENT_ID: 'sf-community', PLATFORM_EVENT_ID: null, IS_COMMUNITY_EVENT: true, EVENT_START_DATE: null, EVENT_END_DATE: null })],
    });

    const result = await service.getTravelFundEvents({} as never, { pageSize: 10, offset: 0 } as never);

    expect(result.data[0]).toMatchObject({ id: 'sf-community', isCommunityEvent: true, startDate: null, date: '' });
    expect(result.data[0]).not.toHaveProperty('platformEventId');
  });

  it('maps rows to events with the travel fund deadline and no registration', async () => {
    snowflakeMocks.execute.mockResolvedValue({
      rows: [buildRow({ IS_REGISTERED: false, REGISTRATION_STATUS: null, TRAVEL_FUND_END_TS: '2026-10-19T00:00:00.000Z', TOTAL_RECORDS: 5 })],
    });

    const result = await service.getTravelFundEvents({} as never, { pageSize: 10, offset: 0 } as never);

    expect(result.total).toBe(5);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: 'evt-1', travelFundEnd: '2026-10-19T00:00:00.000Z', status: 'Not Registered' });
  });

  it('propagates Snowflake errors so the picker can show its load-error state', async () => {
    snowflakeMocks.execute.mockRejectedValue(new Error('snowflake down'));

    await expect(service.getTravelFundEvents({} as never, { pageSize: 10, offset: 0 } as never)).rejects.toThrow('snowflake down');
  });

  it('filters the deep link by platform or Salesforce event ID', async () => {
    const [sql, binds] = await callFor({ eventId: 'evt-1' });

    expect(sql).toContain('AND (PLATFORM_EVENT_ID = ? OR SALESFORCE_EVENT_ID = ?)');
    expect(binds).toEqual(['evt-1', 'evt-1']);
  });
});

describe('EventsService filter options use the same past-event predicate', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  function lastSql(): string {
    return snowflakeMocks.execute.mock.calls[0][0] as string;
  }

  // These feed the tab-scoped filter dropdowns. If they kept the raw column, a backfill event could
  // sit in the Past tab while its foundation stayed in the Upcoming dropdown.
  it('applies the predicate to the past foundations query', async () => {
    await service.getEventOrganizations({} as never, REGISTRANT, { isPast: true } as never);

    expect(lastSql()).toContain("AND (CASE WHEN LOWER(TRIM(EVENT_SOURCE, ' \\t\\n\\r')) = 'backfill'");
    expect(lastSql()).not.toContain('IS_PAST_EVENT = TRUE');
  });

  it('applies the negated predicate to the upcoming foundations query', async () => {
    await service.getEventOrganizations({} as never, REGISTRANT, { isPast: false, affiliatedProjectSlugs: ['example'] } as never);

    expect(lastSql()).toContain('WHERE NOT (CASE WHEN');
    expect(lastSql()).not.toContain('IS_PAST_EVENT = FALSE');
    expect(lastSql()).toContain("LOWER(USER_EMAIL) = ? AND REGISTRATION_STATUS = 'Accepted'");
  });

  it('applies the negated predicate to the upcoming countries query', async () => {
    await service.getUpcomingCountries({} as never);

    expect(lastSql()).toContain('WHERE NOT (CASE WHEN');
    expect(lastSql()).not.toContain('IS_PAST_EVENT = FALSE');
    expect(lastSql()).toContain("AND NULLIF(TRIM(EVENT_COUNTRY), '') IS NOT NULL");
  });

  it('lists travel fund countries from the same events and rule as the picker', async () => {
    await service.getUpcomingCountries({} as never, 'travel-fund');

    expect(lastSql()).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.TRAVEL_FUND_EVENTS');
    expect(lastSql()).not.toContain('EVENT_REGISTRATIONS');
    expect(lastSql()).toContain("(IS_COMMUNITY_EVENT OR TRAVEL_FUND_END_TS > CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP())::TIMESTAMP_NTZ)");
    expect(lastSql()).toContain("AND NULLIF(TRIM(EVENT_COUNTRY), '') IS NOT NULL");
  });
});

describe('EventsService past and request lists match email case-insensitively', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  function lastSql(): string {
    return snowflakeMocks.execute.mock.calls[0][0] as string;
  }

  it('dedups the past list per event, preferring Accepted then attended', async () => {
    await service.getMyEvents({} as never, REGISTRANT, { isPast: true, pageSize: 10, offset: 0 } as never);

    expect(lastSql()).toContain('WHERE LOWER(USER_EMAIL) = ?');
    expect(lastSql()).toContain(
      "QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY IFF(REGISTRATION_STATUS = 'Accepted', 0, 1), USER_ATTENDED DESC NULLS LAST) = 1"
    );
    expect(lastSql()).not.toMatch(/WHERE USER_EMAIL = \?/);
  });

  it('matches the past foundations query case-insensitively', async () => {
    await service.getEventOrganizations({} as never, REGISTRANT, { isPast: true } as never);

    expect(lastSql()).toContain('WHERE LOWER(USER_EMAIL) = ?');
  });

  it.each([
    ['getVisaRequests', 'ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS', 'VL_APPLICATION_DATE'],
    ['getTravelFundRequests', 'ANALYTICS.PLATINUM_LFX_ONE.TRAVEL_FUND_REQUESTS', 'TF_APPLICATION_DATE'],
  ] as const)('%s reads %s and keeps the latest request per event', async (method, table, dateColumn) => {
    await service[method]({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(lastSql()).toContain(`FROM ${table}`);
    expect(lastSql()).toContain('AND LOWER(USER_EMAIL) = ?');
    expect(lastSql()).toContain(`QUALIFY ROW_NUMBER() OVER (PARTITION BY EVENT_ID ORDER BY ${dateColumn} DESC NULLS LAST) = 1`);
  });
});

describe('EventsService matches registrations on Salesforce ID or email', () => {
  const ID_OR_EMAIL = '(USER_ID = ? OR LOWER(USER_EMAIL) = ?)';
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  function lastCall(): [string, string[]] {
    return snowflakeMocks.execute.mock.calls[0] as [string, string[]];
  }

  function expectBindsMatchPlaceholders(sql: string, binds: string[]): void {
    expect((sql.match(/\?/g) ?? []).length).toBe(binds.length);
  }

  it('binds the ID then the email ahead of the past-list filters', async () => {
    await service.getMyEvents({} as never, ID_REGISTRANT, { isPast: true, eventId: 'evt-1', pageSize: 10, offset: 0 } as never);

    const [sql, binds] = lastCall();
    expect(sql).toContain(`WHERE ${ID_OR_EMAIL}`);
    expect(binds).toEqual([SALESFORCE_ID, USER_EMAIL, 'evt-1']);
    expectBindsMatchPlaceholders(sql, binds);
  });

  it('binds the ID and email in both upcoming user CTEs after the affiliated slugs', async () => {
    await service.getMyEvents({} as never, ID_REGISTRANT, { isPast: false, affiliatedProjectSlugs: ['a'], pageSize: 10, offset: 0 } as never);

    const [sql, binds] = lastCall();
    expect(sql.match(/WHERE \(USER_ID = \? OR LOWER\(USER_EMAIL\) = \?\)/g)).toHaveLength(2);
    expect(binds).toEqual(['a', SALESFORCE_ID, USER_EMAIL, SALESFORCE_ID, USER_EMAIL]);
    expectBindsMatchPlaceholders(sql, binds);
  });

  it.each([true, false])('binds the ID and email in the foundations query (isPast=%s)', async (isPast) => {
    await service.getEventOrganizations({} as never, ID_REGISTRANT, { isPast, projectName: 'Example Foundation' } as never);

    const [sql, binds] = lastCall();
    expect(sql).toContain(ID_OR_EMAIL);
    expect(binds).toEqual([SALESFORCE_ID, USER_EMAIL, 'Example Foundation']);
    expectBindsMatchPlaceholders(sql, binds);
  });

  it.each(['getVisaRequests', 'getTravelFundRequests'] as const)('%s binds the ID and email ahead of the list filters', async (method) => {
    await service[method]({} as never, ID_REGISTRANT, { status: 'Approved', pageSize: 10, offset: 0 } as never);

    const [sql, binds] = lastCall();
    expect(sql).toContain(`AND ${ID_OR_EMAIL}`);
    expect(binds).toEqual([SALESFORCE_ID, USER_EMAIL, 'Approved']);
    expectBindsMatchPlaceholders(sql, binds);
  });

  it('binds the ID and email for visa eligibility', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'platform-1' }] });

    await expect(service.getVisaRequestEventId({} as never, ID_REGISTRANT, 'evt-1')).resolves.toBe('platform-1');

    const [sql, binds] = lastCall();
    expect(sql).toContain(`WHERE ${ID_OR_EMAIL}`);
    expect(binds).toEqual([SALESFORCE_ID, USER_EMAIL, 'evt-1']);
  });
});

describe('EventsService event request eligibility', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EventsService();
  });

  function lastCall(): [string, unknown[]] {
    return snowflakeMocks.execute.mock.calls[0] as [string, unknown[]];
  }

  it('requires an accepted registration and visa requests for visa letters and returns the platform EVENT_ID', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'platform-1' }] });

    // user-service looks events up by platform.event_view.sfid, the platform event ID for a platform event, not its Salesforce ID.
    await expect(service.getVisaRequestEventId({} as never, REGISTRANT, 'sf-1')).resolves.toBe('platform-1');

    const [sql, binds] = lastCall();
    expect(sql).toContain('SELECT EVENT_ID\n');
    expect(sql).toContain('WHERE LOWER(USER_EMAIL) = ?');
    // The same key the visa picker returns: the Salesforce event ID, else EVENT_ID.
    expect(sql).toContain('AND COALESCE(SALESFORCE_EVENT_ID, EVENT_ID) = ?');
    expect(sql).toContain('AND NOT (CASE WHEN');
    expect(sql).toContain("AND REGISTRATION_STATUS = 'Accepted' AND IS_VISA_REQUEST_ACCEPTED = TRUE");
    expect(sql).toContain('ORDER BY EVENT_ID');
    expect(binds).toEqual([USER_EMAIL, 'sf-1']);
  });

  it('checks the event, not the user, for travel funding and requires an open deadline', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [{ USER_SERVICE_EVENT_ID: 'evt-1', IS_COMMUNITY_EVENT: false }] });

    await expect(service.getOpenTravelFundEvent({} as never, 'evt-1')).resolves.not.toBeNull();

    const [sql, binds] = lastCall();
    expect(sql).not.toContain('USER_EMAIL');
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.TRAVEL_FUND_EVENTS');
    expect(sql).not.toContain('EVENT_REGISTRATIONS');
    expect(sql).toContain('WHERE (PLATFORM_EVENT_ID = ? OR SALESFORCE_EVENT_ID = ?)');
    expect(sql).toContain("(IS_COMMUNITY_EVENT OR TRAVEL_FUND_END_TS > CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP())::TIMESTAMP_NTZ)");
    expect(binds).toEqual(['evt-1', 'evt-1']);
  });

  it('returns null when no visa registration matches', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });

    await expect(service.getVisaRequestEventId({} as never, REGISTRANT, 'evt-1')).resolves.toBeNull();
  });

  it('resolves a platform or Salesforce event ID to the ID user-service looks the event up by', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [{ USER_SERVICE_EVENT_ID: 'platform-1', IS_COMMUNITY_EVENT: false, PROJECT_ID: 'a0941000002wBz4AAE' }] });

    await expect(service.getOpenTravelFundEvent({} as never, 'sf-1')).resolves.toEqual({
      userServiceEventId: 'platform-1',
      isCommunityEvent: false,
      projectId: 'a0941000002wBz4AAE',
    });

    const [sql, binds] = lastCall();
    // user-service's platform.event_view.sfid: the platform event ID when the event has one, else the Salesforce ID.
    expect(sql).toContain('SELECT COALESCE(PLATFORM_EVENT_ID, SALESFORCE_EVENT_ID) AS USER_SERVICE_EVENT_ID, IS_COMMUNITY_EVENT, PROJECT_ID');
    expect(sql).toContain('WHERE (PLATFORM_EVENT_ID = ? OR SALESFORCE_EVENT_ID = ?)');
    expect(sql).toContain('ORDER BY USER_SERVICE_EVENT_ID');
    expect(binds).toEqual(['sf-1', 'sf-1']);
  });

  it('returns null when no open travel fund event matches', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });

    await expect(service.getOpenTravelFundEvent({} as never, 'evt-1')).resolves.toBeNull();
  });

  it('returns a null project ID for the community event', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [{ USER_SERVICE_EVENT_ID: 'sf-community', IS_COMMUNITY_EVENT: true, PROJECT_ID: null }] });

    await expect(service.getOpenTravelFundEvent({} as never, 'sf-community')).resolves.toEqual({
      userServiceEventId: 'sf-community',
      isCommunityEvent: true,
      projectId: null,
    });
  });

  it.each([
    ['travel fund', (service: InstanceType<typeof EventsService>) => service.getOpenTravelFundEvent({} as never, 'evt-1')],
    ['visa', (service: InstanceType<typeof EventsService>) => service.getVisaRequestEventId({} as never, REGISTRANT, 'evt-1')],
  ])('propagates Snowflake errors instead of reporting ineligible (%s)', async (_label, check) => {
    snowflakeMocks.execute.mockRejectedValue(new Error('snowflake down'));

    await expect(check(service)).rejects.toThrow('snowflake down');
  });
});

describe('EventsService visa letters exclude virtual registrations (#7318)', () => {
  const IN_PERSON_FILTER = 'AND COALESCE(IS_VIRTUAL_REGISTRATION, FALSE) = FALSE';
  const EXPECT_MISSING_COLUMN = { expectInvalidIdentifier: 'IS_VIRTUAL_REGISTRATION' };
  const VISA = { isPast: false, pageSize: 10, offset: 0, registeredOnly: true, isVisaRequestAccepted: true };
  const missingColumn = (): Error =>
    Object.assign(new Error("SQL compilation error: error line 40 at position 48\ninvalid identifier 'IS_VIRTUAL_REGISTRATION'"), { code: '000904' });
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });
    service = new EventsService();
  });

  const pickVisaEvents = (options: Record<string, unknown> = VISA) => service.getMyEvents({} as never, REGISTRANT, options as never);
  const checkVisaEligibility = () => service.getVisaRequestEventId({} as never, REGISTRANT, 'evt-1');
  const call = (index: number): [string, string[], unknown] => snowflakeMocks.execute.mock.calls[index] as [string, string[], unknown];

  describe('visa picker', () => {
    it("drops the user's virtual rows in registered_events and user_reg, and nowhere else", async () => {
      await pickVisaEvents();

      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(1);
      const [sql, , options] = call(0);
      // registered_events: a virtual row on one platform event must not win the visa dedupe over an in-person row on a
      // sibling platform event that shares its Salesforce ID.
      expect(sql).toMatch(
        /AND REGISTRATION_STATUS = 'Accepted' AND COALESCE\(IS_VIRTUAL_REGISTRATION, FALSE\) = FALSE\s*QUALIFY ROW_NUMBER\(\) OVER \(PARTITION BY EVENT_ID ORDER BY EVENT_START_DATE\) = 1\s*\),\s*user_reg AS/
      );
      // user_reg: on its Accepted line, just above its one-row-per-event QUALIFY.
      expect(sql).toMatch(/AND REGISTRATION_STATUS = 'Accepted' AND COALESCE\(IS_VIRTUAL_REGISTRATION, FALSE\) = FALSE\s*-- Matching on ID/);
      // Not affiliated_upcoming, whose rows stand for the event, not the user.
      expect(sql.match(/IS_VIRTUAL_REGISTRATION/g)).toHaveLength(2);
      // A virtual-only user then has no user_reg row, which the visa filter removes.
      expect(sql).toContain('AND r.IS_VISA_REQUEST_ACCEPTED = TRUE');
      expect(options).toEqual(EXPECT_MISSING_COLUMN);
    });

    it.each([
      ['the upcoming list', { isPast: false, pageSize: 10, offset: 0 }],
      ['registered upcoming events', { isPast: false, pageSize: 10, offset: 0, registeredOnly: true }],
    ])('leaves %s without the column', async (_label, options) => {
      await pickVisaEvents(options);

      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(1);
      const [sql, , queryOptions] = call(0);
      expect(sql).not.toContain('IS_VIRTUAL_REGISTRATION');
      expect(queryOptions).toBeUndefined();
    });

    it('reads without the filter while the warehouse has no column, and logs it', async () => {
      snowflakeMocks.execute
        .mockRejectedValueOnce(missingColumn())
        .mockResolvedValueOnce({ rows: [buildRow({ EVENT_ID: 'sf-1', PLATFORM_EVENT_ID: 'platform-1', IS_REGISTERED: true })] });

      const result = await pickVisaEvents();

      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(2);
      const [withFilter, withFilterBinds] = call(0);
      const [withoutFilter, withoutFilterBinds, fallbackOptions] = call(1);
      expect(withoutFilter).not.toContain('IS_VIRTUAL_REGISTRATION');
      // Only the filter differs: the fallback is the same read as before #7318.
      expect(withoutFilter).toBe(withFilter.replaceAll(` ${IN_PERSON_FILTER}`, ''));
      expect(withoutFilterBinds).toEqual(withFilterBinds);
      expect(fallbackOptions).toBeUndefined();
      expect(result.data[0]).toMatchObject({ id: 'sf-1', platformEventId: 'platform-1' });
      expect(logger.warning).toHaveBeenCalledWith(
        expect.anything(),
        'get_my_events',
        'IS_VIRTUAL_REGISTRATION is not in the warehouse yet; reading visa eligibility without the in-person filter',
        expect.objectContaining({ err: expect.any(Error) })
      );
    });

    it('does not retry on any other error', async () => {
      snowflakeMocks.execute.mockRejectedValueOnce(Object.assign(new Error("SQL compilation error:\ninvalid identifier 'OTHER_COLUMN'"), { code: '000904' }));

      await expect(pickVisaEvents()).rejects.toThrow('OTHER_COLUMN');
      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(1);
    });
  });

  describe('submit check', () => {
    it('refuses a virtual registration', async () => {
      await checkVisaEligibility();

      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(1);
      const [sql, binds, options] = call(0);
      expect(sql).toContain(`AND REGISTRATION_STATUS = 'Accepted' AND IS_VISA_REQUEST_ACCEPTED = TRUE ${IN_PERSON_FILTER}`);
      expect(binds).toEqual([USER_EMAIL, 'evt-1']);
      expect(options).toEqual(EXPECT_MISSING_COLUMN);
    });

    it('checks as before while the warehouse has no column', async () => {
      snowflakeMocks.execute.mockRejectedValueOnce(missingColumn()).mockResolvedValueOnce({ rows: [{ EVENT_ID: 'platform-1' }] });

      await expect(checkVisaEligibility()).resolves.toBe('platform-1');

      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(2);
      const [withoutFilter, binds] = call(1);
      expect(withoutFilter).not.toContain('IS_VIRTUAL_REGISTRATION');
      expect(withoutFilter).toContain("AND REGISTRATION_STATUS = 'Accepted' AND IS_VISA_REQUEST_ACCEPTED = TRUE\n");
      expect(binds).toEqual([USER_EMAIL, 'evt-1']);
    });

    it('throws on any other error instead of deciding eligibility', async () => {
      snowflakeMocks.execute.mockRejectedValueOnce(new Error('snowflake down'));

      await expect(checkVisaEligibility()).rejects.toThrow('snowflake down');
      expect(snowflakeMocks.execute).toHaveBeenCalledTimes(1);
    });

    it('throws when the read without the filter fails too', async () => {
      snowflakeMocks.execute.mockRejectedValueOnce(missingColumn()).mockRejectedValueOnce(new Error('snowflake down'));

      await expect(checkVisaEligibility()).rejects.toThrow('snowflake down');
    });
  });
});

describe('EventsService.getVisaRequests event-ended gate', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EventsService();
  });

  function visaRow(eventEnded: unknown): Record<string, unknown> {
    return {
      EVENT_ID: 'evt-1',
      EVENT_NAME: 'Example Community Summit',
      EVENT_URL: null,
      EVENT_LOCATION: null,
      EVENT_CITY: 'Shanghai',
      EVENT_COUNTRY: 'China',
      APPLICATION_DATE: '2026-06-01T00:00:00.000Z',
      REQUEST_STATUS: 'Approved',
      TRAVEL_FUND_END_TS: null,
      EVENT_ENDED: eventEnded,
      TOTAL_RECORDS: 1,
    };
  }

  it('selects EVENT_ENDED from the end date, falling back to the start date', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });

    await service.getVisaRequests({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(snowflakeMocks.execute.mock.calls[0][0]).toContain('COALESCE(EVENT_END_DATE, EVENT_START_DATE) < CURRENT_DATE() AS EVENT_ENDED');
  });

  it.each([
    [true, true],
    [false, false],
    [null, false],
  ])('maps EVENT_ENDED %j to eventEnded %j', async (eventEnded, expected) => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [visaRow(eventEnded)] });

    const result = await service.getVisaRequests({} as never, REGISTRANT, { pageSize: 10, offset: 0 } as never);

    expect(result.data[0].eventEnded).toBe(expected);
  });
});

// #6052: user-service keeps only the UTC day of the value it gets, so the picked calendar day must go
// out as UTC midnight rather than the applicant's local midnight.
describe('EventsService.submitVisaRequestApplication', () => {
  let service: InstanceType<typeof EventsService>;
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('API_GW_AUDIENCE', 'https://api-gw.example/');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({ ok: true });
    service = new EventsService();
    (service as unknown as { userService: unknown }).userService = {
      getApiGatewayProfile: vi.fn().mockResolvedValue({ ID: SALESFORCE_ID }),
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function submit(overrides: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const applicantInfo = {
      firstName: 'Ada',
      lastName: 'Example',
      email: USER_EMAIL,
      nameAsPerPassport: 'Ada Middle Example',
      passportNumber: 'X0000000',
      birthDate: '1990-05-10',
      birthCountry: 'India',
      phone: '+1 555 0100',
      jobTitle: 'Engineer',
      organizationID: 'org-1',
      company: 'Example Account',
      addressLine1: '1 Example Street',
      addressLine2: 'Unit 2',
      city: 'Example City',
      state: 'Example State',
      zip: '00000',
      addressCountry: 'Canada',
      attendeeAccommodationPaidBy: 'delegate',
      attendeeType: 'attendee',
      ...overrides,
    };
    await service.submitVisaRequestApplication(
      { apiGatewayToken: 'token' } as never,
      {
        eventId: 'evt-1',
        eventName: 'Example Community Summit',
        termsAccepted: true,
        userId: '',
        applicantInfo,
      } as never,
      'platform-1'
    );
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  }

  it('sends the server-resolved event ID, not the client event ID', async () => {
    const body = await submit();

    expect(body['eventID']).toBe('platform-1');
  });

  it('sends the birth date as UTC midnight', async () => {
    const body = await submit();

    expect(body['birthDate']).toBe('1990-05-10T00:00:00.000Z');
    expect(logger.warning).not.toHaveBeenCalled();
  });

  it('rejects an impossible birth date instead of rolling it into the next month', async () => {
    await expect(submit({ birthDate: '1990-02-31' })).rejects.toMatchObject({ code: 'INVALID_REQUEST_FIELDS' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends each letter detail from its own form field', async () => {
    const body = await submit({ jobTitle: '  Engineer ' });

    expect(body).toMatchObject({
      nameAsPerPassport: 'Ada Middle Example',
      jobTitle: 'Engineer',
      contactNumber: '+1 555 0100',
      birthCountry: 'India',
      addressLine01: '1 Example Street',
      addressLine02: 'Unit 2',
      City: 'Example City',
      State: 'Example State',
      PostalCode: '00000',
      Country: 'Canada',
    });
  });

  it('sends a country code as its full name', async () => {
    expect(await submit({ birthCountry: 'IN', addressCountry: 'CA' })).toMatchObject({ birthCountry: 'India', Country: 'Canada' });
  });

  it('leaves out an empty address line 2', async () => {
    expect(await submit({ addressLine2: ' ' })).not.toHaveProperty('addressLine02');
  });

  it.each(['nameAsPerPassport', 'birthCountry', 'phone', 'jobTitle', 'addressLine1', 'city', 'state', 'zip', 'addressCountry'])(
    'rejects a missing, blank or non-text %s',
    async (field) => {
      for (const value of [undefined, '  ', 42]) {
        await expect(submit({ [field]: value })).rejects.toMatchObject({ code: 'INVALID_REQUEST_FIELDS', errorBody: { missingFields: [field] } });
      }
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it('still accepts a full timestamp from an older client and warns without logging the value', async () => {
    const body = await submit({ birthDate: '1990-05-09T23:00:00.000Z' });

    expect(body['birthDate']).toBe('1990-05-09T23:00:00.000Z');
    expect(logger.warning).toHaveBeenCalledWith(expect.anything(), 'submit_visa_request_application', expect.any(String), { field: 'birthDate' });
  });
});

/** The applicant's linked GitHub identity, as the identity provider lists it. */
const GITHUB_IDENTITY = { provider: 'github', user_id: 'github|11', connection: 'github', isSocial: true, profileData: { nickname: 'octocat' } };

describe('EventsService.submitTravelFundApplication', () => {
  let service: InstanceType<typeof EventsService>;
  const fetchMock = vi.fn();
  const communityEvent = {
    name: 'Example Meetup',
    country: 'Example Country',
    address: '1 Example Street',
    city: 'Example City',
    state: 'Example State',
    zip: '00000',
    startDate: '2027-03-01',
    endDate: '2027-03-02',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('API_GW_AUDIENCE', 'https://api-gw.example/');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) });
    service = new EventsService();
    (service as unknown as { userService: unknown }).userService = {
      getApiGatewayProfile: vi.fn().mockResolvedValue({ ID: SALESFORCE_ID }),
    };
    auth0Mocks.getEffectiveSub.mockReturnValue('auth0|applicant');
    auth0Mocks.getUserIdentities.mockResolvedValue([GITHUB_IDENTITY]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const CNCF_PROJECT_ID = 'a0941000002wBz4AAE';
  const PYTORCH_PROJECT_ID = 'a092M00001LkQdtQAF';
  const otherEvent = { userServiceEventId: 'sf-1', isCommunityEvent: false, projectId: 'proj-other' };
  const cncfEvent = { userServiceEventId: 'sf-cncf', isCommunityEvent: false, projectId: CNCF_PROJECT_ID };
  const pytorchEvent = { userServiceEventId: 'sf-pytorch', isCommunityEvent: false, projectId: PYTORCH_PROJECT_ID };

  const baseAboutMe = {
    githubId: '11',
    firstName: 'Ada',
    lastName: 'Example',
    email: USER_EMAIL,
    citizenshipCountry: 'Example Country',
    organizationID: 'org-1',
    canReceiveFunds: 'no_funding',
    travelFromCountry: 'Example Country',
    accommodationNumberOfNights: 2,
    openSourceInvolvement: 'Maintainer of an example project',
    attendingForCompany: 'yes',
    willingToBlog: 'no',
  };

  const cncfAnswers = {
    scholarshipReason: 'I need help to attend this event',
    receivedTravelFundingLast12Months: 'yes',
    isActiveKubernetesMaintainer: 'yes',
    isCncfAmbassador: 'no',
    isActiveCncfProjectMaintainer: 'yes',
    contributedCncfProjectsList: 'Example Project',
  };

  function call(
    travelFundEvent: { userServiceEventId: string; isCommunityEvent: boolean; projectId: string | null },
    aboutMe: Record<string, unknown> = {},
    extra: Record<string, unknown> = {}
  ) {
    return service.submitTravelFundApplication(
      { apiGatewayToken: 'token' } as never,
      {
        eventId: 'platform-1',
        eventName: 'Example Community Summit',
        termsAccepted: true,
        userId: '',
        aboutMe: { ...baseAboutMe, ...aboutMe },
        expenses: { estimatedTotal: 100 },
        ...extra,
      } as never,
      travelFundEvent
    );
  }

  async function submit(
    travelFundEvent: { userServiceEventId: string; isCommunityEvent: boolean; projectId: string | null },
    extra: Record<string, unknown> = {},
    aboutMe: Record<string, unknown> = {}
  ) {
    await call(travelFundEvent, aboutMe, extra).catch(() => undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    return JSON.parse(fetchMock.mock.calls[0][1].body) as Record<string, unknown>;
  }

  async function expectValidationErrors(
    travelFundEvent: { userServiceEventId: string; isCommunityEvent: boolean; projectId: string | null },
    aboutMe: Record<string, unknown>,
    fields: string[]
  ) {
    const error = await call(travelFundEvent, aboutMe).catch((err: unknown) => err);
    expect(error).toMatchObject({ statusCode: 422, code: 'INVALID_REQUEST_FIELDS' });
    expect((error as { errorBody?: { validationErrors: string[] } }).errorBody?.validationErrors).toEqual(expect.arrayContaining(fields));
    expect(fetchMock).not.toHaveBeenCalled();
  }

  const communityTravelFundEvent = { userServiceEventId: 'sf-community', isCommunityEvent: true, projectId: null };
  // 2027-01-31 late in the UTC day, so "tomorrow" crosses a month boundary
  const NOW = new Date('2027-01-31T23:30:00Z');

  /** The body myprofile sent for baseAboutMe on an event other than the community event, plus self-serve's username. */
  const regularEventBody = {
    accommodationNumberOfNights: 2,
    attendingOnBehalfOfOrg: true,
    citizenshipCountry: 'Example Country',
    communityEventEndDate: '2027-02-01T00:00:00Z',
    communityEventJustificationForFunding: 'Maintainer of an example project',
    communityEventLocationAddress: '',
    communityEventLocationCity: '',
    communityEventLocationCountry: '',
    communityEventLocationName: '',
    communityEventLocationState: '',
    communityEventLocationZip: '',
    communityEventName: '',
    communityEventStartDate: '2027-02-01T00:00:00Z',
    contributedCNCFProjectsList: '',
    diversityGroupOtherDescription: '',
    email: USER_EMAIL,
    eventID: 'sf-1',
    firstName: 'Ada',
    fundedFromOrganization: false,
    fundingFromOrgPartialDescription: '',
    fundingRequestOption: 'travel_funding_plus_complimentary_registration',
    fundingTypeFromOrganization: 'no_funding',
    githubHandle: 'https://github.com/octocat',
    isActiveCNCFProjectMaintainer: false,
    isActiveKubernetesMaintainer: false,
    isActivePytorchProjectContributorOrMaintainer: false,
    isCNCFAmbassador: false,
    isCNCFEvent: false,
    isCommunityEvent: false,
    isDiversityLGBTQIAPlus: false,
    isDiversityOther: false,
    isDiversityPersonWithDisability: false,
    isDiversityPreferNotToAnswer: true,
    isDiversityWoman: false,
    isPyTorchEvent: false,
    lastName: 'Example',
    onBehalfRequest: false,
    organizationID: 'org-1',
    projectInvolvementDescription: 'Maintainer of an example project',
    publicProfileLink: 'https://github.com/octocat',
    receivedTravelFundingLast12Months: false,
    requestingUserID: SALESFORCE_ID,
    scholarshipReason: '',
    travelCostEstimationUSD: 100,
    travelingFromCountry: 'Example Country',
    userID: SALESFORCE_ID,
    username: USER_EMAIL,
    willingToWriteBlogOnEvent: false,
  };
  const groupAnswers = { isLgbtqia: false, isWoman: false, isPersonWithDisability: false, isDiversityOther: false, preferNotToAnswer: true };

  describe('request body', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("sends myprofile's body for any other event: every community field, '' text and tomorrow's UTC date", async () => {
      const body = await submit(otherEvent, { communityEvent }, groupAnswers);

      expect(body).toEqual(regularEventBody);
    });

    it("sends myprofile's body for the community event, with eventID 'community'", async () => {
      const body = await submit(communityTravelFundEvent, { communityEvent }, groupAnswers);

      expect(body).toEqual({
        ...regularEventBody,
        eventID: 'community',
        isCommunityEvent: true,
        communityEventName: 'Example Meetup',
        communityEventLocationAddress: '1 Example Street',
        communityEventLocationCity: 'Example City',
        communityEventLocationState: 'Example State',
        communityEventLocationZip: '00000',
        communityEventLocationCountry: 'Example Country',
        communityEventStartDate: '2027-03-01T00:00:00Z',
        communityEventEndDate: '2027-03-02T00:00:00Z',
      });
    });

    it("sends myprofile's body for a CNCF event, with no justification", async () => {
      const body = await submit(cncfEvent, {}, { ...groupAnswers, ...cncfAnswers, canReceiveFunds: 'yes' });

      expect(body).toEqual({
        ...regularEventBody,
        eventID: 'sf-cncf',
        communityEventJustificationForFunding: '',
        fundingTypeFromOrganization: 'yes',
        scholarshipReason: 'I need help to attend this event',
        projectInvolvementDescription: '',
        receivedTravelFundingLast12Months: true,
        isActiveKubernetesMaintainer: true,
        isActiveCNCFProjectMaintainer: true,
        contributedCNCFProjectsList: 'Example Project',
        attendingOnBehalfOfOrg: false,
        isCNCFEvent: true,
      });
    });
  });

  it('sends the chosen email as both email and username', async () => {
    const body = await submit(otherEvent, {}, { email: 'ada.alt@example.org' });

    expect(body['email']).toBe('ada.alt@example.org');
    expect(body['username']).toBe('ada.alt@example.org');
  });

  it('applies the dev event ID override to other events but never to the community event', async () => {
    vi.stubEnv('API_GW_DEV_EVENT_ID_OVERRIDE', 'sf-dev');

    expect((await submit(otherEvent))['eventID']).toBe('sf-dev');
    fetchMock.mockClear();
    expect((await submit(communityTravelFundEvent, { communityEvent }))['eventID']).toBe('community');
  });

  it('refuses a community application without its event details instead of sending empty fields', async () => {
    const error = await call(communityTravelFundEvent).catch((err: unknown) => err);

    expect(error).toMatchObject({ statusCode: 422, code: 'INVALID_REQUEST_FIELDS' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('"Other" group description', () => {
    it('sends the trimmed description when Other is checked', async () => {
      const body = await submit(otherEvent, {}, { isDiversityOther: true, diversityOtherDescription: '  Example group  ' });

      expect(body['isDiversityOther']).toBe(true);
      expect(body['diversityGroupOtherDescription']).toBe('Example group');
    });

    it("sends '' when Other isn't checked, whatever the client sends", async () => {
      const body = await submit(otherEvent, {}, { isDiversityOther: false, diversityOtherDescription: { a: 1 } });

      expect(body['diversityGroupOtherDescription']).toBe('');
    });

    it('accepts a description of exactly 255 characters', async () => {
      const body = await submit(otherEvent, {}, { isDiversityOther: true, diversityOtherDescription: 'a'.repeat(255) });

      expect(body['diversityGroupOtherDescription']).toBe('a'.repeat(255));
    });

    it.each([
      ['missing', undefined],
      ['blank', '   '],
      ['over 255 characters', 'a'.repeat(256)],
      ['not a string', ['Example group']],
    ])('rejects a description that is %s when Other is checked', async (_label, diversityOtherDescription) => {
      await expectValidationErrors(otherEvent, { isDiversityOther: true, diversityOtherDescription }, ['diversityGroupOtherDescription']);
    });
  });

  it('sends the community event fields as openprofile does', async () => {
    const body = await submit(communityTravelFundEvent, { communityEvent });

    expect(body).toMatchObject({
      eventID: 'community',
      isCommunityEvent: true,
      communityEventName: 'Example Meetup',
      communityEventLocationName: '',
      communityEventLocationAddress: '1 Example Street',
      communityEventLocationCity: 'Example City',
      communityEventLocationState: 'Example State',
      communityEventLocationZip: '00000',
      communityEventLocationCountry: 'Example Country',
      communityEventStartDate: '2027-03-01T00:00:00Z',
      communityEventEndDate: '2027-03-02T00:00:00Z',
      communityEventJustificationForFunding: 'Maintainer of an example project',
    });
  });

  it('sends the generic answers and default project fields for any other event', async () => {
    const body = await submit(otherEvent, {}, { canReceiveFunds: 'partial_assistance', companyPayDescription: 'Hotel only' });

    expect(body).toMatchObject({
      fundingRequestOption: 'travel_funding_plus_complimentary_registration',
      fundingTypeFromOrganization: 'partial_assistance',
      fundedFromOrganization: true,
      fundingFromOrgPartialDescription: 'Hotel only',
      scholarshipReason: '',
      projectInvolvementDescription: 'Maintainer of an example project',
      receivedTravelFundingLast12Months: false,
      isActiveKubernetesMaintainer: false,
      isCNCFAmbassador: false,
      isActiveCNCFProjectMaintainer: false,
      isActivePytorchProjectContributorOrMaintainer: false,
      contributedCNCFProjectsList: '',
      attendingOnBehalfOfOrg: true,
      isCNCFEvent: false,
      isPyTorchEvent: false,
    });
  });

  it('sends the CNCF answers and blanks the questions CNCF does not ask', async () => {
    const body = await submit(cncfEvent, {}, { ...cncfAnswers, canReceiveFunds: 'yes', companyPayDescription: 'ignored unless partial' });

    expect(body).toMatchObject({
      eventID: 'sf-cncf',
      fundingTypeFromOrganization: 'yes',
      fundedFromOrganization: false,
      fundingFromOrgPartialDescription: '',
      scholarshipReason: 'I need help to attend this event',
      projectInvolvementDescription: '',
      receivedTravelFundingLast12Months: true,
      isActiveKubernetesMaintainer: true,
      isCNCFAmbassador: false,
      isActiveCNCFProjectMaintainer: true,
      isActivePytorchProjectContributorOrMaintainer: false,
      contributedCNCFProjectsList: 'Example Project',
      attendingOnBehalfOfOrg: false,
      isCNCFEvent: true,
      isPyTorchEvent: false,
    });
  });

  it('sends the PyTorch answer alongside the generic answers', async () => {
    const body = await submit(pytorchEvent, {}, { isActivePytorchContributorOrMaintainer: 'yes' });

    expect(body).toMatchObject({
      fundingTypeFromOrganization: 'no_funding',
      fundedFromOrganization: false,
      projectInvolvementDescription: 'Maintainer of an example project',
      isActivePytorchProjectContributorOrMaintainer: true,
      attendingOnBehalfOfOrg: true,
      isCNCFEvent: false,
      isPyTorchEvent: true,
    });
  });

  it('sends every project field with its type on every application', async () => {
    const body = await submit(otherEvent);

    for (const field of [
      'fundingRequestOption',
      'fundingTypeFromOrganization',
      'fundingFromOrgPartialDescription',
      'scholarshipReason',
      'projectInvolvementDescription',
      'contributedCNCFProjectsList',
    ]) {
      expect(typeof body[field], field).toBe('string');
    }
    for (const field of [
      'fundedFromOrganization',
      'receivedTravelFundingLast12Months',
      'isActiveKubernetesMaintainer',
      'isCNCFAmbassador',
      'isActiveCNCFProjectMaintainer',
      'isActivePytorchProjectContributorOrMaintainer',
      'attendingOnBehalfOfOrg',
      'isCNCFEvent',
      'isPyTorchEvent',
    ]) {
      expect(typeof body[field], field).toBe('boolean');
    }
  });

  it('replaces CNCF and PyTorch answers sent for another event with the defaults', async () => {
    const body = await submit(otherEvent, {}, { ...cncfAnswers, isActivePytorchContributorOrMaintainer: 'yes' });

    expect(body).toMatchObject({
      scholarshipReason: '',
      receivedTravelFundingLast12Months: false,
      isActiveKubernetesMaintainer: false,
      isCNCFAmbassador: false,
      isActiveCNCFProjectMaintainer: false,
      isActivePytorchProjectContributorOrMaintainer: false,
      contributedCNCFProjectsList: '',
    });
  });

  it('no longer fills receivedTravelFundingLast12Months from the funding answer', async () => {
    const body = await submit(cncfEvent, {}, { ...cncfAnswers, canReceiveFunds: 'yes', receivedTravelFundingLast12Months: 'no' });

    expect(body['receivedTravelFundingLast12Months']).toBe(false);
  });

  it("rejects the CNCF-only 'yes' funding answer on another event", async () => {
    await expectValidationErrors(otherEvent, { canReceiveFunds: 'yes' }, ['fundingTypeFromOrganization']);
  });

  it('rejects an unknown funding answer', async () => {
    await expectValidationErrors(cncfEvent, { ...cncfAnswers, canReceiveFunds: 'maybe' }, ['fundingTypeFromOrganization']);
  });

  it('rejects a CNCF application missing a required CNCF answer', async () => {
    await expectValidationErrors(cncfEvent, { ...cncfAnswers, scholarshipReason: '  ', isCncfAmbassador: '' }, ['scholarshipReason', 'isCNCFAmbassador']);
  });

  it('rejects CNCF answers over their length limits', async () => {
    await expectValidationErrors(cncfEvent, { ...cncfAnswers, scholarshipReason: 'a'.repeat(751), contributedCncfProjectsList: 'a'.repeat(1001) }, [
      'scholarshipReason',
      'contributedCNCFProjectsList',
    ]);
  });

  it('rejects non-string free-text answers with 422 instead of failing or forwarding them', async () => {
    await expectValidationErrors(
      cncfEvent,
      {
        ...cncfAnswers,
        canReceiveFunds: 'partial_assistance',
        scholarshipReason: 42,
        contributedCncfProjectsList: ['a'.repeat(2000)],
        companyPayDescription: { a: 1 },
      },
      ['scholarshipReason', 'contributedCNCFProjectsList', 'fundingFromOrgPartialDescription']
    );
    await expectValidationErrors(otherEvent, { openSourceInvolvement: 7 }, ['projectInvolvementDescription']);
  });

  it('ignores a partial funding description the applicant was not asked for', async () => {
    const body = await submit(otherEvent, {}, { canReceiveFunds: 'no_funding', companyPayDescription: { a: 1 } });

    expect(body['fundingFromOrgPartialDescription']).toBe('');
  });

  it('does not require the generic questions CNCF hides', async () => {
    const body = await submit(cncfEvent, {}, { ...cncfAnswers, openSourceInvolvement: '', attendingForCompany: '' });

    expect(body['isCNCFEvent']).toBe(true);
  });

  it('rejects a PyTorch application missing the PyTorch answer', async () => {
    await expectValidationErrors(pytorchEvent, {}, ['isActivePytorchProjectContributorOrMaintainer']);
  });

  it('keeps the involvement and attending questions required for other events', async () => {
    await expectValidationErrors(otherEvent, { openSourceInvolvement: '', attendingForCompany: '' }, [
      'projectInvolvementDescription',
      'attendingOnBehalfOfOrg',
    ]);
  });

  describe('Online presence', () => {
    it('sends the GitHub handle from the linked identity and the GitHub profile as the only link', async () => {
      const body = await submit(otherEvent);

      expect(body['githubHandle']).toBe('https://github.com/octocat');
      expect(body['publicProfileLink']).toBe('https://github.com/octocat');
    });

    it('puts the website first, then the canonical LinkedIn URL', async () => {
      const withWebsite = await submit(otherEvent, {}, { websiteUrl: ' https://yoursite.dev ', linkedinHandle: 'jane-doe' });
      expect(withWebsite['publicProfileLink']).toBe('https://yoursite.dev');

      fetchMock.mockClear();
      const withLinkedin = await submit(otherEvent, {}, { websiteUrl: '', linkedinHandle: 'https://de.linkedin.com/in/jane-doe/' });
      expect(withLinkedin['publicProfileLink']).toBe('https://www.linkedin.com/in/jane-doe/');

      fetchMock.mockClear();
      const withShareLink = await submit(otherEvent, {}, { websiteUrl: '', linkedinHandle: 'https://www.linkedin.com/in/jane-doe?utm_source=share' });
      expect(withShareLink['publicProfileLink']).toBe('https://www.linkedin.com/in/jane-doe/');
    });

    it('ignores GitHub and profile links the client sends', async () => {
      const body = await submit(
        otherEvent,
        {},
        { githubHandle: 'https://github.com/someone-else', publicProfileLink: 'https://evil.example', profileLink: 'x' }
      );

      expect(body['githubHandle']).toBe('https://github.com/octocat');
      expect(body['publicProfileLink']).toBe('https://github.com/octocat');
    });

    it('requires a GitHub account', async () => {
      await expectValidationErrors(otherEvent, { githubId: '' }, ['githubAccount']);
      await expectValidationErrors(otherEvent, { githubId: 11 }, ['githubAccount']);
    });

    it('rejects an invalid LinkedIn or website, and a website over 500 characters', async () => {
      await expectValidationErrors(otherEvent, { linkedinHandle: 'jane doe', websiteUrl: 'yoursite.dev' }, ['linkedinHandle', 'websiteUrl']);
      await expectValidationErrors(otherEvent, { websiteUrl: `https://example.org/${'a'.repeat(481)}` }, ['websiteUrl']);
      await expectValidationErrors(otherEvent, { linkedinHandle: ['jane-doe'], websiteUrl: { href: 'https://example.org' } }, ['linkedinHandle', 'websiteUrl']);
    });

    it('refuses a GitHub account that is not the linked one', async () => {
      const error = await call(otherEvent, { githubId: '99' }).catch((err: unknown) => err);

      expect(error).toMatchObject({ statusCode: 422, code: 'GITHUB_ACCOUNT_NOT_LINKED' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses when no GitHub account is linked any more', async () => {
      auth0Mocks.getUserIdentities.mockResolvedValue([]);

      await expect(call(otherEvent)).rejects.toMatchObject({ statusCode: 422, code: 'GITHUB_ACCOUNT_NOT_LINKED' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses the application when the linked accounts cannot be read, instead of skipping the check', async () => {
      auth0Mocks.getUserIdentities.mockRejectedValue(new Error('auth-service down'));

      await expect(call(otherEvent)).rejects.toThrow('auth-service down');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuses a linked account whose username is not a valid GitHub username', async () => {
      auth0Mocks.getUserIdentities.mockResolvedValue([{ ...GITHUB_IDENTITY, profileData: { nickname: 'octo--cat' } }]);

      await expect(call(otherEvent)).rejects.toMatchObject({ statusCode: 422, code: 'GITHUB_ACCOUNT_NOT_LINKED' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("accepts a primary GitHub login, sending the session's GitHub login as the handle", async () => {
      auth0Mocks.getUserIdentities.mockResolvedValue([{ provider: 'github', user_id: '11', connection: 'github', isSocial: true }]);
      await service
        .submitTravelFundApplication(
          { apiGatewayToken: 'token', oidc: { user: { sub: 'github|11', nickname: 'octocat' } } } as never,
          { eventId: 'platform-1', eventName: 'Example', termsAccepted: true, userId: '', aboutMe: baseAboutMe, expenses: { estimatedTotal: 100 } } as never,
          otherEvent
        )
        .catch(() => undefined);

      const body = JSON.parse(fetchMock.mock.calls[0][1].body) as Record<string, unknown>;
      expect(body['githubHandle']).toBe('https://github.com/octocat');
    });

    it('uses the first linked GitHub account with a username', async () => {
      auth0Mocks.getUserIdentities.mockResolvedValue([
        { ...GITHUB_IDENTITY, user_id: 'github|5', profileData: {} },
        GITHUB_IDENTITY,
        { ...GITHUB_IDENTITY, user_id: 'github|12', profileData: { nickname: 'hubot' } },
      ]);

      const body = await submit(otherEvent);

      expect(body['githubHandle']).toBe('https://github.com/octocat');
    });
  });
});

describe('EventsService.getTravelFundOnlinePresence', () => {
  let service: InstanceType<typeof EventsService>;
  const getApiGatewayProfile = vi.fn();
  const req = { apiGatewayToken: 'token' } as never;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EventsService();
    (service as unknown as { userService: unknown }).userService = { getApiGatewayProfile };
    getApiGatewayProfile.mockResolvedValue({ ID: SALESFORCE_ID });
    auth0Mocks.getEffectiveSub.mockReturnValue('auth0|applicant');
  });

  it('returns the first linked GitHub account with a username', async () => {
    auth0Mocks.getUserIdentities.mockResolvedValue([
      { ...GITHUB_IDENTITY, user_id: 'github|5', profileData: { nickname: '  ' } },
      GITHUB_IDENTITY,
      { ...GITHUB_IDENTITY, user_id: 'github|12', profileData: { nickname: 'hubot' } },
    ]);

    expect(await service.getTravelFundOnlinePresence(req)).toEqual({ githubAccount: { githubId: '11', githubUsername: 'octocat' }, linkedinHandle: '' });
  });

  it('returns no account when none is linked', async () => {
    auth0Mocks.getUserIdentities.mockResolvedValue([]);

    expect((await service.getTravelFundOnlinePresence(req)).githubAccount).toBeNull();
  });

  it("pre-fills LinkedIn from the profile's LinkedIn, normalized to the slug, never from a linked identity", async () => {
    auth0Mocks.getUserIdentities.mockResolvedValue([
      { provider: 'linkedin', user_id: 'li-1', connection: 'linkedin', isSocial: true, profileData: { email: 'a@acme-motors.example', name: 'Jane Doe' } },
    ]);
    getApiGatewayProfile.mockResolvedValue({ ID: SALESFORCE_ID, LinkedInID: 'https://www.linkedin.com/in/jane-doe/' });

    expect((await service.getTravelFundOnlinePresence(req)).linkedinHandle).toBe('jane-doe');
  });

  it("reads the impersonated user's own profile, not the operator's", async () => {
    auth0Mocks.getUserIdentities.mockResolvedValue([]);
    auth0Mocks.isImpersonating.mockReturnValueOnce(true);
    getApiGatewayProfile.mockResolvedValue({ ID: SALESFORCE_ID, LinkedInID: 'jane-doe' });

    await service.getTravelFundOnlinePresence({ apiGatewayToken: 'operator-token', bearerToken: 'target-token' } as never);

    expect(getApiGatewayProfile).toHaveBeenCalledWith(expect.anything(), 'target-token');
  });

  it('degrades to no LinkedIn pre-fill when the profile read fails', async () => {
    auth0Mocks.getUserIdentities.mockResolvedValue([GITHUB_IDENTITY]);
    getApiGatewayProfile.mockRejectedValue(new Error('gateway down'));

    expect(await service.getTravelFundOnlinePresence(req)).toEqual({ githubAccount: { githubId: '11', githubUsername: 'octocat' }, linkedinHandle: '' });
  });

  describe('an applicant whose primary login is GitHub', () => {
    // The identity list gives the primary identity no profile data, so its username comes from the session.
    const PRIMARY = { provider: 'github', user_id: '11', connection: 'github', isSocial: true };
    const session = (sub: string, nickname?: string) => ({ apiGatewayToken: 'token', oidc: { user: { sub, ...(nickname ? { nickname } : {}) } } }) as never;

    it("uses the session's GitHub login for the primary identity", async () => {
      auth0Mocks.getUserIdentities.mockResolvedValue([PRIMARY]);

      const presence = await service.getTravelFundOnlinePresence(session('github|11', ' octocat '));

      expect(presence.githubAccount).toEqual({ githubId: '11', githubUsername: 'octocat' });
    });

    it('never applies the session login to a different account, or while impersonating', async () => {
      auth0Mocks.getUserIdentities.mockResolvedValue([PRIMARY]);

      expect((await service.getTravelFundOnlinePresence(session('github|99', 'octocat'))).githubAccount).toBeNull();
      expect((await service.getTravelFundOnlinePresence(session('auth0|applicant', 'octocat'))).githubAccount).toBeNull();
      expect((await service.getTravelFundOnlinePresence(session('github|11'))).githubAccount).toBeNull();

      auth0Mocks.isImpersonating.mockReturnValue(true);
      try {
        expect((await service.getTravelFundOnlinePresence(session('github|11', 'octocat'))).githubAccount).toBeNull();
      } finally {
        auth0Mocks.isImpersonating.mockReturnValue(false);
      }
    });
  });

  it('surfaces a failed identity lookup instead of reporting no account', async () => {
    auth0Mocks.getUserIdentities.mockRejectedValue(new Error('auth-service down'));

    await expect(service.getTravelFundOnlinePresence(req)).rejects.toThrow('auth-service down');
  });

  it('refuses a session with no identity subject', async () => {
    auth0Mocks.getEffectiveSub.mockReturnValue(null);

    await expect(service.getTravelFundOnlinePresence(req)).rejects.toMatchObject({ statusCode: 401 });
    expect(auth0Mocks.getUserIdentities).not.toHaveBeenCalled();
  });
});

describe('EventsService.getRecommendedEvents (#6536)', () => {
  let service: InstanceType<typeof EventsService>;
  const sqlOf = () => snowflakeMocks.execute.mock.calls[0][0] as string;
  const bindsOf = () => snowflakeMocks.execute.mock.calls[0][1] as string[];

  beforeEach(() => {
    vi.clearAllMocks();
    resolveMany.mockReset();
    resolveMany.mockImplementation(async (_req: unknown, inputs: unknown[]) => inputs.map(() => ({ mode: 'cvent', url: 'https://cvent.me/x' })));
    service = new EventsService();
  });

  it('makes no warehouse call without affiliated projects', async () => {
    const result = await service.getRecommendedEvents({} as never, REGISTRANT, []);

    expect(result).toEqual({ data: [], total: 0, pageSize: 3, offset: 0 });
    expect(snowflakeMocks.execute).not.toHaveBeenCalled();
  });

  it('compares the nullable twin keys with EQUAL_NULL, never plain equality', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ IS_REGISTERED: false })] });

    await service.getRecommendedEvents({} as never, REGISTRANT, ['example']);

    for (const column of ['PROJECT_NAME', 'EVENT_START_DATE', 'EVENT_END_DATE']) {
      expect(sqlOf()).toContain(`EQUAL_NULL(T.${column}, D.${column})`);
    }
    expect(sqlOf()).toContain('EQUAL_NULL(LOWER(T.EVENT_CITY), LOWER(D.EVENT_CITY))');
    expect(sqlOf()).not.toMatch(/T\.(PROJECT_NAME|EVENT_START_DATE|EVENT_END_DATE)\s*=\s*D\./);
    expect(sqlOf()).not.toMatch(/LOWER\(T\.EVENT_CITY\)\s*=/);
  });

  it('joins affiliated projects on project id resolved from the slug, never on the project name, in one capped query', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ IS_REGISTERED: false })] });

    const result = await service.getRecommendedEvents({} as never, REGISTRANT, ['Example']);

    expect(snowflakeMocks.execute).toHaveBeenCalledTimes(1);
    expect(sqlOf()).toContain('D.PROJECT_ID IN (');
    expect(sqlOf()).toContain('LOWER(PROJECT_SLUG) IN (?)');
    // The user's projects are never matched by name; the twin check compares the two event rows' own PROJECT_NAME columns.
    expect(sqlOf()).not.toMatch(/PROJECT_NAME\s*(=\s*\?|IN\b)/);
    expect(sqlOf()).toContain('LIMIT 3');
    expect(sqlOf()).toContain('D.EVENT_IS_PAST = FALSE');
    expect(bindsOf()).toEqual(['example', USER_EMAIL]);
    expect(result.data).toHaveLength(1);
  });

  it('excludes events the user already registered for and co-located events', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });

    await service.getRecommendedEvents({} as never, ID_REGISTRANT, ['example']);

    expect(sqlOf()).toContain('NOT EXISTS');
    expect(sqlOf()).toContain('COALESCE(R.IS_COLOCATED_EVENT, FALSE)');
    expect(sqlOf()).toContain('(USER_ID = ? OR LOWER(USER_EMAIL) = ?)');
    expect(bindsOf()).toEqual(['example', SALESFORCE_ID, USER_EMAIL]);
  });

  // The warehouse is mocked, so these pin the predicates that drop a second `Pending` Cvent event and a Bevy sample event (#7701).
  it('recommends only open Cvent events, without comparing names', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });

    await service.getRecommendedEvents({} as never, REGISTRANT, ['example']);

    expect(sqlOf()).toContain("D.EVENT_STATUS = 'Active'");
    expect(sqlOf()).toContain("D.SOURCE = 'cvent'");
    expect(sqlOf()).not.toContain("'Pending'");
    expect(sqlOf()).not.toMatch(/EVENT_NAME\s*(=|<>|LIKE|ILIKE|NOT)/i);
  });

  it('excludes an event registered through its Gatewaze twin', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [] });

    await service.getRecommendedEvents({} as never, ID_REGISTRANT, ['example']);

    expect(sqlOf()).toContain('JOIN ANALYTICS.SILVER_DIM.EVENTS T ON T.EVENT_ID = R.EVENT_ID');
    expect(sqlOf()).toContain('(T.EVENT_ID = D.EVENT_ID OR (');
    expect(sqlOf()).toContain("T.EVENT_ID LIKE 'gatewaze!_%' ESCAPE '!'");
    expect(bindsOf()).toEqual(['example', SALESFORCE_ID, USER_EMAIL]);
  });

  it('attaches the resolver registration to each row and never registers one itself', async () => {
    snowflakeMocks.execute.mockResolvedValue({ rows: [buildRow({ IS_REGISTERED: false, EVENT_URL: 'https://events.example.org/my-event-2027/' })] });
    resolveMany.mockResolvedValue([{ mode: 'native', url: '/events/my-event-2027/register' }]);

    const result = await service.getRecommendedEvents({} as never, REGISTRANT, ['example']);

    expect(result.data[0].registration).toEqual({ mode: 'native', url: '/events/my-event-2027/register' });
    expect(result.data[0].isRegistered).toBe(false);
  });

  it('rethrows a warehouse failure instead of reporting an empty recommendation', async () => {
    snowflakeMocks.execute.mockRejectedValue(new Error('snowflake down'));

    await expect(service.getRecommendedEvents({} as never, REGISTRANT, ['example'])).rejects.toThrow('snowflake down');
  });
});

describe('EventsService.getEvents Type filter', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [], metadata: [] });
    service = new EventsService();
  });

  it('narrows to one category with a bound parameter, after the other binds', async () => {
    await service.getEvents({} as never, { isPast: false, searchQuery: 'agent', category: 'Conference', pageSize: 10, offset: 0, sortOrder: 'ASC' });

    const [sql, binds] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).toContain('AND EVENT_CATEGORY = ?');
    expect(sql).not.toContain('Conference');
    expect(binds).toEqual(['%agent%', 'Conference', '%agent%', 'Conference']);
  });

  it('adds no category predicate when no type is chosen', async () => {
    await service.getEvents({} as never, { isPast: false, pageSize: 10, offset: 0, sortOrder: 'ASC' });

    const [sql, binds] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).not.toContain('EVENT_CATEGORY = ?');
    expect(binds).toEqual([]);
  });
});

describe('EventsService.getEvents duplicate rows', () => {
  let service: InstanceType<typeof EventsService>;

  beforeEach(() => {
    vi.clearAllMocks();
    snowflakeMocks.execute.mockResolvedValue({ rows: [], metadata: [] });
    service = new EventsService();
  });

  it('drops a gatewaze row that has a warehouse twin (same project, dates and city) in the query, so page size and total stay right', async () => {
    await service.getEvents({} as never, { isPast: false, pageSize: 10, offset: 0, sortOrder: 'ASC' });

    const [sql, binds] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).toContain("E.EVENT_ID LIKE 'gatewaze!_%' ESCAPE '!'");
    expect(sql).toContain("D.EVENT_ID NOT LIKE 'gatewaze!_%' ESCAPE '!'");
    expect(sql).toContain('D.PROJECT_NAME = E.PROJECT_NAME');
    expect(sql).toContain('D.EVENT_START_DATE = E.EVENT_START_DATE');
    expect(sql).toContain('D.EVENT_END_DATE = E.EVENT_END_DATE');
    expect(sql).toContain('LOWER(D.EVENT_CITY) = LOWER(E.EVENT_CITY)');
    // The name is never compared: the two sources title the same event differently.
    expect(sql).not.toContain('D.EVENT_NAME');
    expect(binds).toEqual([]);
  });

  it('drops a gatewaze row only when its twin passes the same search, status, type and past filters', async () => {
    await service.getEvents({} as never, {
      isPast: false,
      searchQuery: 'agent',
      status: 'Active',
      category: 'Conference',
      pageSize: 10,
      offset: 0,
      sortOrder: 'ASC',
    });

    const [sql, binds] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).toContain('AND D.EVENT_IS_PAST = FALSE');
    expect(sql).toContain('AND D.EVENT_NAME ILIKE ?');
    expect(sql).toContain('AND D.EVENT_STATUS = ?');
    expect(sql).toContain('AND D.EVENT_CATEGORY = ?');
    // Main filters first (search, status, type), then the twin's copy in the same order.
    expect(binds).toEqual(['%agent%', 'Active', 'Conference', '%agent%', 'Active', 'Conference']);
  });

  it('applies the coming-soon status to the twin without a bind', async () => {
    await service.getEvents({} as never, { isPast: false, status: 'coming-soon', pageSize: 10, offset: 0, sortOrder: 'ASC' });

    const [sql] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).toContain("AND D.EVENT_STATUS IN ('Pending', 'Planned')");
  });

  it('keeps a gatewaze row with no warehouse twin, because the twin is required inside the same predicate', async () => {
    await service.getEvents({} as never, { isPast: false, pageSize: 10, offset: 0, sortOrder: 'ASC' });

    const [sql] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).toMatch(/NOT \(\s*E\.EVENT_ID LIKE 'gatewaze!_%' ESCAPE '!'\s+AND EXISTS \(/);
  });

  it('does not dedupe a lookup of one event by id', async () => {
    await service.getEvents({} as never, { eventId: 'gatewaze_abc', pageSize: 1, offset: 0, sortOrder: 'ASC' });

    const [sql, binds] = snowflakeMocks.execute.mock.calls[0];
    expect(sql).not.toContain("ESCAPE '!'");
    expect(binds).toEqual(['gatewaze_abc']);
  });
});

describe('EventsService adding a company (#7177)', () => {
  let service: InstanceType<typeof EventsService>;
  const fetchMock = vi.fn();
  const req = { apiGatewayToken: 'token' } as never;

  function respond(status: number, body: unknown): void {
    fetchMock.mockResolvedValueOnce({
      ok: status >= 200 && status < 300,
      status,
      statusText: '',
      text: () => Promise.resolve(JSON.stringify(body)),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('API_GW_AUDIENCE', 'https://api-gw.example/');
    vi.stubGlobal('fetch', fetchMock);
    service = new EventsService();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('looks companies up by the bare domain', async () => {
    respond(200, { Data: [{ ID: 'org-1', Name: 'Acme Motors Example' }, { Name: 'No ID' }] });

    const response = await service.findOrganizationsByDomain(req, 'https://www.acme-motors.example/');

    expect(fetchMock.mock.calls[0][0]).toBe('https://api-gw.example/organization-service/v1/orgs?domain=acme-motors.example&pageSize=10');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token');
    expect(response).toEqual({ data: [{ id: 'org-1', name: 'Acme Motors Example' }] });
  });

  it('creates the company with the bare domain and the fixed fields, and returns it as a search result', async () => {
    respond(201, { ID: 'lf-new-company', Name: 'Acme Motors Example' });

    const created = await service.createOrganization(req, { name: 'Acme Motors Example', website: 'https://www.acme-motors.example/' });

    expect(fetchMock.mock.calls[0][0]).toBe('https://api-gw.example/organization-service/v1/orgs');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      Name: 'Acme Motors Example',
      Website: 'acme-motors.example',
      Type: 'Prospect',
      Source: 'External Data Source',
      Industry: 'Other',
      Description: 'Acme Motors Example',
    });
    expect(created).toEqual({ id: 'lf-new-company', name: 'Acme Motors Example' });
  });

  it("passes organization-service's 409 through, so the dialog can say the company exists", async () => {
    respond(409, { Code: '409', Message: 'website already exists' });

    await expect(service.createOrganization(req, { name: 'Acme Motors Example', website: 'acme-motors.example' })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('refuses a created company with no ID', async () => {
    respond(201, { Name: 'Acme Motors Example' });

    await expect(service.createOrganization(req, { name: 'Acme Motors Example', website: 'acme-motors.example' })).rejects.toMatchObject({ statusCode: 502 });
  });
});
