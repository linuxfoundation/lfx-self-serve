// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { readFile } from 'node:fs/promises';
import { Agent, request as httpRequest, type Server } from 'node:http';
import { gzipSync } from 'node:zlib';
import { VOTE_COMMENT_PROMPT_MAX_COUNT, VOTE_COMMENT_RESPONSE_MAX_LENGTH } from '@lfx-one/shared/constants';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { LARGE_BODY_POST_ROUTES, LARGE_BODY_PUT_ROUTES } from '../constants';
import { defaultBodyParsers, largeBodyParsers } from './body-parser.middleware';

// apiErrorHandler logs every refusal; keep the test output readable.
vi.mock('../services/logger.service', () => ({
  logger: { getLastOperation: vi.fn(() => undefined), info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const ONE_MB = 1024 * 1024;

/** A JSON body of roughly `bytes` bytes. */
function jsonOfSize(bytes: number): string {
  return JSON.stringify({ text: 'x'.repeat(bytes) });
}

/**
 * The parsers mounted the way `server.ts` mounts them: a stand-in for `authMiddleware` that refuses
 * `/api` without a session, a rate limiter, the large-route parsers, then the default parsers.
 * Importing `server.ts` itself boots Angular and OIDC, so its own ordering is checked by the source
 * guard at the end of this file.
 */
describe('API body parsers', { timeout: 30_000 }, () => {
  let server: Server | undefined;
  let baseUrl: string;

  beforeAll(async () => {
    const { apiErrorHandler } = await import('./error-handler.middleware');

    const app = express();
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') && req.get('x-test-session') !== 'present') {
        res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
        return;
      }
      next();
    });
    app.use('/public/api/limited', rateLimit({ windowMs: 60_000, max: 1, standardHeaders: true, legacyHeaders: false, keyGenerator: () => 'single-client' }));
    app.post(LARGE_BODY_POST_ROUTES, largeBodyParsers);
    app.put(LARGE_BODY_PUT_ROUTES, largeBodyParsers);
    app.use(['/public/api/', '/api/'], defaultBodyParsers);
    app.all(['/public/api/*', '/api/*'], (req: Request, res: Response) => {
      res.json({ parsed: req.body !== undefined, body: req.body ?? null });
    });
    app.use('/public/api/*', apiErrorHandler);
    app.use('/api/*', apiErrorHandler);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const address = server?.address();
    if (!address || typeof address === 'string') throw new Error('Expected an ephemeral HTTP port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => server?.close((error) => (error ? reject(error) : resolve())));
    }
  });

  function send(
    path: string,
    init: { method?: string; body: string | Uint8Array<ArrayBuffer>; headers?: Record<string, string>; session?: boolean }
  ): Promise<globalThis.Response> {
    return fetch(`${baseUrl}${path}`, {
      method: init.method ?? 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(init.session === false ? {} : { 'x-test-session': 'present' }),
        ...init.headers,
      },
      body: init.body,
    });
  }

  it('parses a normal-size JSON body on an authenticated request', async () => {
    const response = await send('/api/meetings', { body: JSON.stringify({ title: 'Weekly sync' }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ parsed: true, body: { title: 'Weekly sync' } });
  });

  it('parses a normal-size urlencoded body', async () => {
    const response = await send('/public/api/votes/link-ballot', {
      body: 'vote_token=synthetic-token',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      session: false,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ body: { vote_token: 'synthetic-token' } });
  });

  it.each(['/api/meetings', '/public/api/meetings/register'])('rejects a body over the default limit on %s with a 413', async (path) => {
    const response = await send(path, { body: jsonOfSize(ONE_MB + 1024) });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it.each([
    ['POST', '/api/mktg-agents/brand-kit/generate'],
    ['POST', '/api/projects/synthetic-project/newsletters'],
    ['POST', '/api/projects/synthetic-project/newsletter-publications/synthetic-publication/editions'],
    ['PUT', '/api/projects/synthetic-project/newsletters/synthetic-newsletter'],
    ['PUT', '/api/mailing-lists/synthetic-list'],
  ])('accepts a body over the default limit on the large-body route %s %s', async (method, path) => {
    const response = await send(path, { method, body: jsonOfSize(2 * ONE_MB) });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ parsed: true });
  });

  it.each([
    ['POST', '/public/api/votes/link-responses', false],
    ['PUT', '/public/api/votes/link-responses', false],
    ['POST', '/api/votes/responses', true],
    ['PUT', '/api/votes/synthetic-vote/my-response', true],
  ])('accepts the largest ballot a browser sends on %s %s under the default limit', async (method, path, session) => {
    // Every comment at its code-point cap, each code point a four-byte emoji: the most UTF-8 bytes per
    // character JSON.stringify emits, since it leaves non-ASCII text unescaped.
    const comment = '\u{1F600}'.repeat(VOTE_COMMENT_RESPONSE_MAX_LENGTH);
    const body = JSON.stringify({
      vote_token: 'synthetic-token',
      comment_responses: Array.from({ length: VOTE_COMMENT_PROMPT_MAX_COUNT }, (_, index) => ({
        prompt_id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        comment_text: comment,
      })),
    });

    const response = await send(path, { method, body, session });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ parsed: true });
  });

  it('keeps the default limit for other methods on a large-body path', async () => {
    const response = await send('/api/mailing-lists/synthetic-list', { method: 'PATCH', body: jsonOfSize(2 * ONE_MB) });

    expect(response.status).toBe(413);
  });

  it('still caps a large-body route at its own limit', async () => {
    const response = await send('/api/mktg-agents/brand-kit/generate', { body: jsonOfSize(16 * ONE_MB) });

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });
  });

  it.each(['/public/api/meetings/register', '/api/mktg-agents/brand-kit/generate'])('refuses a compressed body on %s with a 415', async (path) => {
    const compressed = Uint8Array.from(gzipSync(jsonOfSize(4 * ONE_MB)));
    const response = await send(path, { body: compressed, headers: { 'Content-Encoding': 'gzip' } });

    expect(response.status).toBe(415);
    expect(await response.json()).toMatchObject({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('answers an unauthenticated large upload and still serves the next request on the same client', async () => {
    // The body is refused unread, so the client must still get the 401 and a working connection after it.
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    const post = (body: string, session: boolean): Promise<number> =>
      new Promise((resolve, reject) => {
        const req = httpRequest(
          `${baseUrl}/api/mailing-lists/synthetic-list`,
          {
            method: 'PUT',
            agent,
            headers: { 'Content-Type': 'application/json', ...(session ? { 'x-test-session': 'present' } : {}) },
          },
          (res) => {
            res.resume();
            res.on('end', () => resolve(res.statusCode ?? 0));
          }
        );
        req.on('error', reject);
        req.end(body);
      });

    try {
      expect(await post(jsonOfSize(4 * ONE_MB), false)).toBe(401);
      expect(await post(JSON.stringify({ name: 'synthetic' }), true)).toBe(200);
    } finally {
      agent.destroy();
    }
  });

  it('answers an unauthenticated API request with a 401 before reading its body', async () => {
    // Malformed and over the limit: a parser that ran would answer 400 or 413.
    const response = await send('/api/meetings', { body: `{${'x'.repeat(ONE_MB + 1024)}`, session: false });

    expect(response.status).toBe(401);
  });

  it('answers a rate-limited client with a 429 before parsing its body', async () => {
    const first = await send('/public/api/limited', { body: JSON.stringify({ ok: true }), session: false });
    expect(first.status).toBe(200);

    // Malformed: a parser that ran would answer 400.
    const second = await send('/public/api/limited', { body: '{"unterminated":', session: false });
    expect(second.status).toBe(429);
  });

  it('leaves /api/gatewaze bodies unparsed', async () => {
    const response = await send('/api/gatewaze/rest/v1/items', { body: JSON.stringify({ forwarded: true }) });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ parsed: false });
  });

  it('mounts the parsers in server.ts only after authMiddleware and the API rate limiters', async () => {
    const source = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
    const position = (pattern: RegExp): number => {
      const index = source.search(pattern);
      expect(index, `expected ${pattern} in server.ts`).toBeGreaterThan(-1);
      return index;
    };

    const authMount = position(/^\s*app\.use\s*\(\s*authMiddleware\s*\)/m);
    const publicLimiterMount = position(/^\s*app\.use\s*\(\s*'\/public\/api\/'\s*,\s*publicApiRateLimiter\s*\)/m);
    const apiLimiterMount = position(/^\s*app\.use\s*\(\s*'\/api\/'\s*,\s*apiRateLimiter\s*\)/m);
    const parserMounts = [
      position(/^\s*app\.post\s*\(\s*LARGE_BODY_POST_ROUTES\s*,\s*largeBodyParsers\s*\)/m),
      position(/^\s*app\.put\s*\(\s*LARGE_BODY_PUT_ROUTES\s*,\s*largeBodyParsers\s*\)/m),
      position(/^\s*app\.use\s*\(\s*\[\s*'\/public\/api\/'\s*,\s*'\/api\/'\s*\]\s*,\s*defaultBodyParsers\s*\)/m),
    ];
    const firstRouterMount = position(/^\s*app\.use\s*\(\s*'\/public\/api\/meetings'/m);

    for (const parserMount of parserMounts) {
      expect(parserMount).toBeGreaterThan(authMount);
      expect(parserMount).toBeGreaterThan(publicLimiterMount);
      expect(parserMount).toBeGreaterThan(apiLimiterMount);
      expect(parserMount).toBeLessThan(firstRouterMount);
    }
    // No other parser is mounted app-wide.
    expect(source).not.toMatch(/express\.(json|urlencoded)\s*\(/);
  });
});
