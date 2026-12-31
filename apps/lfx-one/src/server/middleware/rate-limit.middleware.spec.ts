// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import {
  aiRateLimiter,
  apiRateLimiter,
  committeeMemberAccountLookupRateLimiter,
  committeeMemberNameLookupRateLimiter,
  emailSendCodeTargetRateLimiter,
  emailSendCodeUserRateLimiter,
  impersonationSearchRateLimiter,
  meetingExportRateLimiter,
  meetingInviteResendRateLimiter,
  meetingMessageRateLimiter,
  meetingMessageTestRateLimiter,
  newsletterTestSendRateLimiter,
  orgSearchCdpPartialRateLimiter,
  publicApiRateLimiter,
  selfResendInviteRateLimiter,
  voteLinkRateLimiter,
  voteOutcomesRateLimiter,
  shareKitMemberRateLimiter,
} from './rate-limit.middleware';
import {
  ORG_SEARCH_CDP_PARTIAL_PARAM,
  ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_MAX,
  ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY,
} from '../../../../../packages/shared/src/constants/cdp-company.constants';
import { COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/committees.constants';
import { IMPERSONATION_SEARCH_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/impersonation.constants';
import { MEETING_EXPORT_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/meeting-export-document.constants';
import { MEMBER_NAME_LOOKUP_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/member-import.constants';
import {
  MEETING_INVITE_RESEND_RATE_LIMIT_MAX,
  MEETING_MESSAGE_RATE_LIMIT_MAX,
  MEETING_MESSAGE_TEST_RATE_LIMIT_MAX,
} from '../../../../../packages/shared/src/constants/meeting-message.constants';
import { SELF_RESEND_INVITE_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/meeting-registrant.constants';
import { NEWSLETTER_TEST_SEND_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/newsletter.constants';
import { EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX, EMAIL_SEND_CODE_USER_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/profile.constants';
import { VOTE_LINK_RATE_LIMIT_MAX } from '../../../../../packages/shared/src/constants/vote.constants';

// `aiRateLimiter` counts in the default in-process MemoryStore, so the counter is shared across
// every test in this file. express-rate-limit exposes no reset, so each test has to use its own key
// instead — and the keys are keyed off the test's own name rather than written by hand, so a test
// added later cannot silently land in a bucket an earlier test already drained.
const AI_LIMIT = 10;

/** The /56 prefix handed to each test name on first use — see `testIpv6Prefix`. */
const ipv6PrefixesByTest = new Map<string, string>();

/** A `sub` unique to the running test, so no two tests share a rate-limit bucket. */
function testSub(): string {
  return `auth0|${(expect.getState().currentTestName ?? 'unknown').replace(/[^a-z0-9]+/gi, '-')}`;
}

/**
 * An IPv6 /56 prefix unique to the running test.
 *
 * The limiter masks anonymous callers to /56 — the first three groups plus the high byte of the
 * fourth — so tests that need two addresses inside one bucket vary only the fourth group's low byte,
 * and a different prefix is a different bucket.
 *
 * Handed out sequentially on first use rather than hashed from the test name: a hash has to fold the
 * name into the 16 bits the third group holds, so two names could collide onto one prefix and share a
 * bucket — which is the exact failure this function exists to rule out.
 */
function testIpv6Prefix(): string {
  const name = expect.getState().currentTestName ?? 'unknown';
  const existing = ipv6PrefixesByTest.get(name);

  if (existing) {
    return existing;
  }

  const prefix = `2001:db8:${(ipv6PrefixesByTest.size + 1).toString(16).padStart(4, '0')}`;
  ipv6PrefixesByTest.set(name, prefix);

  return prefix;
}

// Minimal Express stand-ins include headers for the default IP-key validations.
function buildReq(opts: {
  sub?: string;
  ip?: string;
  email?: unknown;
  path?: string;
  method?: string;
  body?: Record<string, unknown>;
  params?: Record<string, string>;
  query?: Record<string, unknown>;
}): Request {
  return {
    ip: opts.ip ?? '203.0.113.10',
    path: opts.path ?? '/',
    method: opts.method ?? 'POST',
    headers: {},
    app: { get: () => undefined },
    body: opts.body ?? { email: opts.email },
    params: opts.params ?? {},
    query: opts.query ?? {},
    ...(opts.sub ? { oidc: { user: { sub: opts.sub } } } : {}),
  } as unknown as Request;
}

function buildRes(): Response & { statusCode?: number; headers: Record<string, string> } {
  const headers: Record<string, string> = {};

  const res = {
    headersSent: false,
    headers,
    // Declared up front so `status()` writing to `this.statusCode` type-checks.
    statusCode: undefined as number | undefined,
    setHeader: (name: string, value: string) => {
      headers[name] = String(value);
    },
    getHeader: (name: string) => headers[name],
    status(code: number) {
      this.statusCode = code;

      return this;
    },
    send: vi.fn(),
    json: vi.fn(),
    end: vi.fn(),
    on: vi.fn(),
    // express-rate-limit registers its close/finish/error handlers with `once` when skipFailedRequests is set.
    once: vi.fn(),
    locals: {} as Record<string, unknown>,
  };

  return res as unknown as Response & { statusCode?: number; headers: Record<string, string> };
}

/** Drives the limiter once and reports whether the request was allowed through. */
async function request(
  opts: {
    sub?: string;
    ip?: string;
    email?: unknown;
    path?: string;
    method?: string;
    body?: Record<string, unknown>;
    params?: Record<string, string>;
    query?: Record<string, unknown>;
    downstreamStatus?: number;
  } = {},
  limiter: typeof aiRateLimiter = aiRateLimiter
): Promise<{
  allowed: boolean;
  statusCode?: number;
  headers: Record<string, string>;
  body: unknown;
  locals: Record<string, unknown>;
}> {
  const req = buildReq(opts);
  const res = buildRes();
  const next = vi.fn() as unknown as NextFunction;

  await limiter(req, res, next);

  // Let an outcome-dependent limiter's finish handler run; without this, skipFailedRequests
  // could regress to true while these in-memory request tests still passed.
  if (opts.downstreamStatus !== undefined && (next as unknown as ReturnType<typeof vi.fn>).mock.calls.length > 0) {
    res.statusCode = opts.downstreamStatus;
    const listeners = [res.on, res.once].flatMap((register) => (register as unknown as ReturnType<typeof vi.fn>).mock.calls);
    for (const [event, listener] of listeners) {
      if (event === 'finish') {
        await listener();
      }
    }
    // The limiter refunds a failed request in a follow-up task of its own; let it land before the next request counts.
    await new Promise((resolve) => setImmediate(resolve));
  }

  const sent = res.send as unknown as ReturnType<typeof vi.fn>;

  return {
    allowed: (next as unknown as ReturnType<typeof vi.fn>).mock.calls.length > 0,
    statusCode: res.statusCode,
    headers: res.headers,
    // `undefined` when the limiter let the request through — it only writes a body on reject.
    body: sent.mock.calls[0]?.[0],
    locals: res.locals,
  };
}

describe('aiRateLimiter', () => {
  it('allows the first ten requests in the window and rejects the eleventh with 429', async () => {
    const sub = testSub();

    for (let attempt = 1; attempt <= AI_LIMIT; attempt++) {
      const result = await request({ sub });

      expect(result.allowed, `request ${attempt} should be allowed`).toBe(true);
    }

    const rejected = await request({ sub });

    // A 429 rather than a pass-through: the LiteLLM fan-out behind this route is the thing being
    // bounded, so exhausting the budget has to stop the request, not just annotate it.
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.headers['Retry-After']).toBe('60');
    // Asserted so the shape is on record: the limiter is configured with no `handler` and no
    // `message`, so a throttled caller gets express-rate-limit's default plain-text body — not this
    // app's JSON error envelope, and not something `HttpErrorService` can pull a `message` out of.
    // The client shows its own copy for a 429, so the body is unread today; a change to it is a
    // change to the endpoint's contract and should have to update this line.
    expect(rejected.body).toBe('Too many requests, please try again later.');
  });

  it('advertises the limit in the standard RateLimit headers, not the legacy X-RateLimit ones', async () => {
    const result = await request({ sub: testSub() });

    expect(result.headers['RateLimit-Limit']).toBe(String(AI_LIMIT));
    expect(result.headers['RateLimit-Policy']).toBe(`${AI_LIMIT};w=60`);
    expect(result.headers['X-RateLimit-Limit']).toBeUndefined();
  });

  it('keys on the authenticated sub so one user cannot exhaust a shared egress IP', async () => {
    const sharedIp = '198.51.100.7';
    const noisyNeighbour = `${testSub()}|noisy`;
    const innocentBystander = `${testSub()}|innocent`;

    // Burn the whole budget for one user behind the shared IP.
    for (let attempt = 1; attempt <= AI_LIMIT; attempt++) {
      await request({ sub: noisyNeighbour, ip: sharedIp });
    }

    expect((await request({ sub: noisyNeighbour, ip: sharedIp })).allowed).toBe(false);

    // A different user on the same IP still has their own budget — the whole point of keying on
    // `sub` rather than letting the IP fallback bucket a corporate NAT together.
    expect((await request({ sub: innocentBystander, ip: sharedIp })).allowed).toBe(true);
  });

  it('falls back to a /56-masked IP key for anonymous callers', async () => {
    const prefix = testIpv6Prefix();

    // Two addresses inside the same IPv6 /56 must share a bucket: masking is what stops a caller
    // with a routed prefix from minting a fresh budget per address.
    for (let attempt = 1; attempt <= AI_LIMIT; attempt++) {
      await request({ ip: `${prefix}:0001:0:0:0:1` });
    }

    expect((await request({ ip: `${prefix}:0001:0:0:0:1` })).allowed).toBe(false);
    expect((await request({ ip: `${prefix}:00ff:0:0:0:9` })).allowed).toBe(false);

    // A different /56 is a different caller and keeps its own budget. The fourth group's *high* byte
    // is what has to differ — `0100` and above leave the exhausted /56.
    expect((await request({ ip: `${prefix}:0100:0:0:0:1` })).allowed).toBe(true);
  });
});

describe('apiRateLimiter', () => {
  const API_LIMIT = 500;

  // A throttled request never reached a handler, so it must read as a definite refusal. The campaign
  // write levers treat a 4xx WITHOUT the app's `{ error, code }` envelope as a proxy's answer, i.e.
  // "may have applied", so the 429 has to carry the envelope.
  it("rejects the request over the limit with 429 in the app's JSON error envelope", async () => {
    const ip = `${testIpv6Prefix()}:0001::1`;

    for (let attempt = 1; attempt <= API_LIMIT; attempt++) {
      const result = await request({ ip }, apiRateLimiter);
      if (!result.allowed) {
        throw new Error(`request ${attempt} should be allowed`);
      }
    }

    const rejected = await request({ ip }, apiRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.body).toEqual({ error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' });
  });
});

describe('emailSendCodeUserRateLimiter', () => {
  it.each([200, 400, 503])('counts every request even when downstream answers %s', async (downstreamStatus) => {
    const sub = testSub();
    for (let attempt = 0; attempt < EMAIL_SEND_CODE_USER_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub, downstreamStatus }, emailSendCodeUserRateLimiter)).allowed).toBe(true);
    }
    const rejected = await request({ sub }, emailSendCodeUserRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.body).toEqual({ error: 'Too many verification code requests. Please try again later.', code: 'RATE_LIMITED' });
    expect((await request({ sub: `${sub}-another-user` }, emailSendCodeUserRateLimiter)).allowed).toBe(true);
  });
});

describe('emailSendCodeTargetRateLimiter', () => {
  it('shares a normalized target budget across users and all downstream outcomes', async () => {
    const email = `${testSub()}@example.test`;
    const spellings = [email.toUpperCase(), email.toLowerCase(), ` ${email} `];
    const outcomes = [200, 400, 503];
    for (let attempt = 0; attempt < EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX; attempt++) {
      const result = await request(
        { sub: `${testSub()}-${attempt}`, email: spellings[attempt % spellings.length], downstreamStatus: outcomes[attempt % outcomes.length] },
        emailSendCodeTargetRateLimiter
      );
      expect(result.allowed).toBe(true);
    }
    const rejected = await request({ sub: `${testSub()}-over-limit`, email }, emailSendCodeTargetRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.body).toEqual({ error: 'Too many verification code requests. Please try again later.', code: 'RATE_LIMITED' });
    expect((await request({ sub: `${testSub()}-over-limit`, email: `other-${email}` }, emailSendCodeTargetRateLimiter)).allowed).toBe(true);
  });

  it.each([undefined, 42])('falls back to the user budget when email is %s', async (email) => {
    const sub = testSub();
    for (let attempt = 0; attempt < EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub, email }, emailSendCodeTargetRateLimiter)).allowed).toBe(true);
    }
    const rejected = await request({ sub, email }, emailSendCodeTargetRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect((await request({ sub: `${sub}-another-user`, email }, emailSendCodeTargetRateLimiter)).allowed).toBe(true);
  });
});

describe('meetingExportRateLimiter', () => {
  it('allows the per-window budget of exports per user, then rejects with the 429 envelope', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < MEETING_EXPORT_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub }, meetingExportRateLimiter)).allowed, `export ${attempt}`).toBe(true);
    }
    const rejected = await request({ sub }, meetingExportRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.headers['RateLimit-Policy']).toBe(`${MEETING_EXPORT_RATE_LIMIT_MAX};w=60`);
    expect(rejected.body).toEqual({ error: 'Too many downloads. Please wait a moment and try again.', code: 'RATE_LIMITED' });
  });

  it('keys on the authenticated sub, so users behind one IP keep their own budgets', async () => {
    const sharedIp = '198.51.100.42';
    const sub = testSub();
    for (let attempt = 0; attempt < MEETING_EXPORT_RATE_LIMIT_MAX; attempt++) {
      await request({ sub, ip: sharedIp }, meetingExportRateLimiter);
    }

    expect((await request({ sub, ip: sharedIp }, meetingExportRateLimiter)).allowed).toBe(false);
    expect((await request({ sub: `${sub}-another-user`, ip: sharedIp }, meetingExportRateLimiter)).allowed).toBe(true);
  });

  it('falls back to a /56-masked IP key for anonymous callers', async () => {
    const prefix = testIpv6Prefix();
    for (let attempt = 0; attempt < MEETING_EXPORT_RATE_LIMIT_MAX; attempt++) {
      await request({ ip: `${prefix}:0001:0:0:0:1` }, meetingExportRateLimiter);
    }

    expect((await request({ ip: `${prefix}:00ff:0:0:0:9` }, meetingExportRateLimiter)).allowed).toBe(false);
    expect((await request({ ip: `${prefix}:0100:0:0:0:1` }, meetingExportRateLimiter)).allowed).toBe(true);
  });
});

describe('selfResendInviteRateLimiter', () => {
  it('allows the per-window budget of resends per user, then rejects with the 429 envelope', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < SELF_RESEND_INVITE_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub, downstreamStatus: 200 }, selfResendInviteRateLimiter)).allowed).toBe(true);
    }
    const rejected = await request({ sub }, selfResendInviteRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.body).toEqual({ error: 'You have resent your invitation too many times. Please try again later.', code: 'RATE_LIMITED' });
  });

  it("does not let one user's resends spend another user's budget", async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < SELF_RESEND_INVITE_RATE_LIMIT_MAX; attempt++) {
      await request({ sub, downstreamStatus: 200 }, selfResendInviteRateLimiter);
    }

    expect((await request({ sub }, selfResendInviteRateLimiter)).allowed).toBe(false);
    expect((await request({ sub: `${sub}-another-user` }, selfResendInviteRateLimiter)).allowed).toBe(true);
  });

  it.each([400, 403, 404, 500, 503])('does not spend budget on a request that fails with %s', async (downstreamStatus) => {
    const sub = testSub();
    for (let attempt = 0; attempt < SELF_RESEND_INVITE_RATE_LIMIT_MAX + 3; attempt++) {
      expect((await request({ sub, downstreamStatus }, selfResendInviteRateLimiter)).allowed, `failed request ${attempt}`).toBe(true);
    }
  });
});

describe('newsletterTestSendRateLimiter', () => {
  it.each([200, 400, 503])('counts every test send, even when downstream answers %s, per user', async (downstreamStatus) => {
    const sub = testSub();
    for (let attempt = 0; attempt < NEWSLETTER_TEST_SEND_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub, downstreamStatus }, newsletterTestSendRateLimiter)).allowed, `attempt ${attempt}`).toBe(true);
    }
    const rejected = await request({ sub }, newsletterTestSendRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect((await request({ sub: `${sub}-another-user` }, newsletterTestSendRateLimiter)).allowed).toBe(true);
  });
});

describe('impersonationSearchRateLimiter', () => {
  it('allows the per-window budget of searches per admin, then rejects with the 429 envelope', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < IMPERSONATION_SEARCH_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub }, impersonationSearchRateLimiter)).allowed, `search ${attempt}`).toBe(true);
    }

    const rejected = await request({ sub }, impersonationSearchRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.body).toEqual({ error: 'Too many searches. Please wait a moment and try again.', code: 'RATE_LIMITED' });
  });

  it("keys on the admin's sub, so another admin behind the same IP keeps their own budget", async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < IMPERSONATION_SEARCH_RATE_LIMIT_MAX; attempt++) {
      await request({ sub }, impersonationSearchRateLimiter);
    }

    expect((await request({ sub }, impersonationSearchRateLimiter)).allowed).toBe(false);
    expect((await request({ sub: `${sub}-another-admin` }, impersonationSearchRateLimiter)).allowed).toBe(true);
  });
});

describe('orgSearchCdpPartialRateLimiter', () => {
  it('marks, never rejects, opted-in searches over the budget, by signed-in subject rather than IP', async () => {
    const sub = testSub();
    const query = { [ORG_SEARCH_CDP_PARTIAL_PARAM]: 'true' };
    for (let attempt = 0; attempt < ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_MAX; attempt++) {
      const within = await request({ sub, query }, orgSearchCdpPartialRateLimiter);
      expect(within.allowed).toBe(true);
      expect(within.locals[ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY]).toBeUndefined();
    }

    const over = await request({ sub, query, ip: '203.0.113.11' }, orgSearchCdpPartialRateLimiter);
    expect(over.allowed).toBe(true);
    expect(over.statusCode).toBeUndefined();
    expect(over.body).toBeUndefined();
    expect(over.locals[ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY]).toBe(true);
    expect((await request({ sub }, orgSearchCdpPartialRateLimiter)).locals[ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY]).toBeUndefined();
    expect((await request({ sub, query: { [ORG_SEARCH_CDP_PARTIAL_PARAM]: ['true', 'true'] } }, orgSearchCdpPartialRateLimiter)).allowed).toBe(true);
    expect((await request({ sub: `${sub}-other`, query }, orgSearchCdpPartialRateLimiter)).allowed).toBe(true);
  });
});

describe('committeeMemberAccountLookupRateLimiter (#7229)', () => {
  it('allows the per-window budget of lookups per user, then rejects with the 429 envelope', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub }, committeeMemberAccountLookupRateLimiter)).allowed, `lookup ${attempt}`).toBe(true);
    }

    const rejected = await request({ sub }, committeeMemberAccountLookupRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.body).toEqual({ error: 'Too many lookups. Please wait a moment and try again.', code: 'RATE_LIMITED' });
  });

  it("keys on the user's sub, so another manager behind the same IP keeps their own budget", async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_MAX; attempt++) {
      await request({ sub }, committeeMemberAccountLookupRateLimiter);
    }

    expect((await request({ sub }, committeeMemberAccountLookupRateLimiter)).allowed).toBe(false);
    expect((await request({ sub: `${sub}-another-manager` }, committeeMemberAccountLookupRateLimiter)).allowed).toBe(true);
  });
});

describe('voteOutcomesRateLimiter (#6221)', () => {
  it('allows 30 batches per user per window, then rejects with the default 429', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < 30; attempt++) {
      expect((await request({ sub }, voteOutcomesRateLimiter)).allowed, `outcomes call ${attempt}`).toBe(true);
    }

    const rejected = await request({ sub }, voteOutcomesRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect((await request({ sub: `${sub}-other` }, voteOutcomesRateLimiter)).allowed).toBe(true);
  });
});

describe('voteLinkRateLimiter (#5964)', () => {
  it('allows the per-window budget per IP, then rejects with the 429 envelope', async () => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    for (let attempt = 0; attempt < VOTE_LINK_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ ip, path: '/link-ballot' }, voteLinkRateLimiter)).allowed, `vote-link call ${attempt}`).toBe(true);
    }

    const rejected = await request({ ip, path: '/link-ballot' }, voteLinkRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect(rejected.headers['RateLimit-Limit']).toBe(String(VOTE_LINK_RATE_LIMIT_MAX));
    expect(rejected.body).toEqual({ error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' });
  });
});

describe('publicApiRateLimiter skip (#5964)', () => {
  const PUBLIC_API_LIMIT = 100;

  it.each([
    ['POST', '/votes/link-ballot'],
    ['POST', '/votes/link-responses'],
    ['PUT', '/votes/link-responses'],
  ])('does not count %s %s, which voteLinkRateLimiter meters', async (method, path) => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    for (let attempt = 0; attempt <= PUBLIC_API_LIMIT; attempt++) {
      expect((await request({ ip, path, method }, publicApiRateLimiter)).allowed, `vote-link call ${attempt}`).toBe(true);
    }
  });

  it.each([
    ...['GET', 'HEAD', 'DELETE', 'PATCH', 'OPTIONS'].flatMap((method) => ['/votes/link-ballot', '/votes/link-responses'].map((path) => [method, path])),
    ['PUT', '/votes/link-ballot'],
  ])('still counts unsupported %s %s requests', async (method, path) => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    for (let attempt = 0; attempt < PUBLIC_API_LIMIT; attempt++) {
      expect((await request({ ip, path, method }, publicApiRateLimiter)).allowed, `public call ${attempt}`).toBe(true);
    }

    const rejected = await request({ ip, path, method }, publicApiRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
  });

  it('does not count share kit reads, which SSR sends over loopback for every visitor', async () => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    const path = '/events/example-summit-2027/share-kit';
    for (let attempt = 0; attempt <= PUBLIC_API_LIMIT; attempt++) {
      expect((await request({ ip, path, method: 'GET' }, publicApiRateLimiter)).allowed, `share kit read ${attempt}`).toBe(true);
    }
  });

  it('does not count the server render reading a public event over loopback', async () => {
    for (let attempt = 0; attempt <= PUBLIC_API_LIMIT; attempt++) {
      expect(
        (await request({ ip: '127.0.0.1', path: '/events/example-summit-2027', method: 'GET' }, publicApiRateLimiter)).allowed,
        `event read ${attempt}`
      ).toBe(true);
    }
  });

  it('still counts public event reads from outside', async () => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    const path = '/events/example-summit-2027';
    for (let attempt = 0; attempt < PUBLIC_API_LIMIT; attempt++) {
      expect((await request({ ip, path, method: 'GET' }, publicApiRateLimiter)).allowed, `event read ${attempt}`).toBe(true);
    }
    expect((await request({ ip, path, method: 'GET' }, publicApiRateLimiter)).allowed).toBe(false);
  });

  it.each([
    ['POST', '/events/example-summit-2027/share-kit'],
    ['GET', '/events/example-summit-2027/share-kit/extra'],
  ])('still counts %s %s', async (method, path) => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    for (let attempt = 0; attempt < PUBLIC_API_LIMIT; attempt++) {
      expect((await request({ ip, path, method }, publicApiRateLimiter)).allowed, `public call ${attempt}`).toBe(true);
    }
    expect((await request({ ip, path, method }, publicApiRateLimiter)).allowed).toBe(false);
  });

  it('still counts other public routes, such as the project-summary branding lookup', async () => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    const path = '/projects/x/summary';
    for (let attempt = 0; attempt < PUBLIC_API_LIMIT; attempt++) {
      expect((await request({ ip, path }, publicApiRateLimiter)).allowed, `public call ${attempt}`).toBe(true);
    }

    const rejected = await request({ ip, path }, publicApiRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
  });
});

describe('shareKitMemberRateLimiter (#6061)', () => {
  const LIMIT = 30;
  const path = '/events/example-summit-2027/share-kit';

  it('meters signed-in reads per user, since each runs a membership lookup', async () => {
    const sub = 'auth0|share-kit-member-1';
    for (let attempt = 0; attempt < LIMIT; attempt++) {
      expect((await request({ sub, path }, shareKitMemberRateLimiter)).allowed, `signed-in read ${attempt}`).toBe(true);
    }
    const rejected = await request({ sub, path }, shareKitMemberRateLimiter);
    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
    expect((await request({ sub: 'auth0|share-kit-member-2', path }, shareKitMemberRateLimiter)).allowed).toBe(true);
  });

  it('skips anonymous reads, which run no lookup', async () => {
    const ip = `${testIpv6Prefix()}:0001:0:0:0:1`;
    for (let attempt = 0; attempt <= LIMIT; attempt++) {
      expect((await request({ ip, path }, shareKitMemberRateLimiter)).allowed, `anonymous read ${attempt}`).toBe(true);
    }
  });
});

describe('meeting message and bulk resend limiters (#6840)', () => {
  const send = (sub: string, uid: string, test: boolean, downstreamStatus = 200) =>
    Promise.all([
      request({ sub, params: { uid }, body: { test }, downstreamStatus }, meetingMessageRateLimiter),
      request({ sub, params: { uid }, body: { test }, downstreamStatus }, meetingMessageTestRateLimiter),
    ]).then(([real, testSend]) => ({ allowed: real.allowed && testSend.allowed, real, testSend }));

  it('caps real sends per user and meeting, counting failed attempts too, then answers with the 429 envelope', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < MEETING_MESSAGE_RATE_LIMIT_MAX; attempt++) {
      expect((await send(sub, 'm-1', false, attempt % 2 ? 200 : 502)).allowed, `send ${attempt}`).toBe(true);
    }
    const rejected = await send(sub, 'm-1', false);
    expect(rejected.allowed).toBe(false);
    expect(rejected.real.statusCode).toBe(429);
    expect(rejected.real.body).toEqual({
      error: "You've sent the maximum number of messages for this meeting for now. Try again later.",
      code: 'RATE_LIMITED',
    });
  });

  it('gives each meeting and each user its own real-send budget', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < MEETING_MESSAGE_RATE_LIMIT_MAX; attempt++) await send(sub, 'm-1', false);

    expect((await send(sub, 'm-1', false)).allowed).toBe(false);
    expect((await send(sub, 'm-2', false)).allowed).toBe(true);
    expect((await send(`${sub}-another-user`, 'm-1', false)).allowed).toBe(true);
  });

  it('meters test sends on their own budget, so they never spend or bypass the real-send cap', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < MEETING_MESSAGE_TEST_RATE_LIMIT_MAX; attempt++) {
      expect((await send(sub, 'm-1', true)).allowed, `test ${attempt}`).toBe(true);
    }
    const rejected = await send(sub, 'm-2', true);
    expect(rejected.allowed).toBe(false);
    expect(rejected.testSend.statusCode).toBe(429);
    // Test sends to one meeting never touched its real-send budget, and the test cap holds across meetings.
    for (let attempt = 0; attempt < MEETING_MESSAGE_RATE_LIMIT_MAX; attempt++) {
      expect((await send(sub, 'm-1', false)).allowed, `real send ${attempt}`).toBe(true);
    }
  });

  it('caps bulk resends per user and meeting, counting failed attempts too', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < MEETING_INVITE_RESEND_RATE_LIMIT_MAX; attempt++) {
      const allowed = (await request({ sub, params: { uid: 'm-1' }, body: {}, downstreamStatus: 502 }, meetingInviteResendRateLimiter)).allowed;
      expect(allowed, `resend ${attempt}`).toBe(true);
    }
    const rejected = await request({ sub, params: { uid: 'm-1' }, body: {} }, meetingInviteResendRateLimiter);
    expect([rejected.allowed, rejected.statusCode]).toEqual([false, 429]);
    expect((await request({ sub, params: { uid: 'm-2' }, body: {} }, meetingInviteResendRateLimiter)).allowed).toBe(true);
  });
});

describe('committeeMemberNameLookupRateLimiter (#7154)', () => {
  it('allows the per-window budget per user, then rejects with 429', async () => {
    const sub = testSub();
    for (let attempt = 0; attempt < MEMBER_NAME_LOOKUP_RATE_LIMIT_MAX; attempt++) {
      expect((await request({ sub }, committeeMemberNameLookupRateLimiter)).allowed, `lookup ${attempt}`).toBe(true);
    }

    const rejected = await request({ sub }, committeeMemberNameLookupRateLimiter);

    expect(rejected.allowed).toBe(false);
    expect(rejected.statusCode).toBe(429);
  });
});
