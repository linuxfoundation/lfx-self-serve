// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LOGGED_URL_MAX_LENGTH } from '@lfx-one/shared/constants';
import express from 'express';
import { ReplyError } from 'ioredis';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const ACCESS_TOKEN = 'eyJ-access-token-secret';
const REFRESH_TOKEN = 'v1.refresh-token-secret';
const RAW_KEY = 'lfx:session:v1:alice-session-id';

let serverLogger: typeof import('./server-logger').serverLogger;
let reqSerializer: typeof import('./server-logger').reqSerializer;
let createBrowserAssetsMiddleware: typeof import('./middleware/browser-assets.middleware').createBrowserAssetsMiddleware;

// All cases use the same production configuration. Load the real logger and its OpenTelemetry
// graph once; only the cold import needs extra time, not each synchronous logging assertion.
beforeAll(async () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('LOG_LEVEL', 'info');
  try {
    ({ serverLogger, reqSerializer } = await import('./server-logger'));
    ({ createBrowserAssetsMiddleware } = await import('./middleware/browser-assets.middleware'));
  } finally {
    vi.unstubAllEnvs();
  }
}, 20_000);

/**
 * Drives the real serverLogger (production stream → stdout) end to end, so the assertion is on
 * the emitted line rather than on a serializer called in isolation. Each test captures its own
 * stdout writes without replacing the production logger.
 */
describe('serverLogger credential scrubbing', () => {
  let lines: string[];

  beforeEach(() => {
    lines = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      lines.push(chunk.toString());
      return true;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('serializes a browser asset miss through the infrastructure logger with explicit version data and no request context', async () => {
    vi.stubEnv('APP_VERSION', 'synthetic-release-1169');
    const folder = await mkdtemp(join(tmpdir(), 'lfx-asset-telemetry-'));
    const app = express();
    app.use((req, _res, next) => {
      Object.defineProperty(req, 'log', {
        get: () => {
          throw new Error('No request logger before pino-http');
        },
      });
      next();
    });
    app.use(createBrowserAssetsMiddleware(folder));
    const server = app.listen(0, '127.0.0.1');
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
      });
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Expected an ephemeral HTTP port');

      const response = await fetch(`http://127.0.0.1:${address.port}/%63hunk-IJKLMNOP.js?private-query-marker`, {
        headers: { Cookie: 'private-cookie-marker', 'User-Agent': 'private-agent-marker', 'X-Forwarded-For': '192.0.2.77' },
      });
      expect(response.status).toBe(404);
      expect(await response.text()).toBe('Not found');

      const records = lines
        .join('')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));
      const samples = records.filter((record) => record.operation === 'browser_asset_miss');
      expect(samples).toHaveLength(1);
      expect(samples[0]).toMatchObject({ level: 'INFO', operation: 'browser_asset_miss', status: 'info' });
      expect(samples[0]).not.toHaveProperty('warning_message');
      expect(samples[0].data).toEqual({ asset_path: '/chunk-IJKLMNOP.js', version: 'synthetic-release-1169', status_code: 404, method: 'GET' });
      expect(samples[0]).not.toHaveProperty('req');
      expect(samples[0]).not.toHaveProperty('request_id');
      expect(JSON.stringify(samples)).not.toContain('private');
      expect(JSON.stringify(samples)).not.toContain('192.0.2.77');
    } finally {
      try {
        await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
    }
  });

  it('never emits a Valkey ReplyError command args or a nested session token', () => {
    const err = new ReplyError("OOM command not allowed when used memory > 'maxmemory'.");
    err.command = { name: 'set', args: [RAW_KEY, JSON.stringify({ data: { access_token: ACCESS_TOKEN, refresh_token: REFRESH_TOKEN } }), 'EX', 3600] };

    serverLogger.warn(
      { operation: 'valkey_set', err, data: { cache_key: 'lfx:session:v1:***', session: { access_token: ACCESS_TOKEN } } },
      'Cache write failed'
    );
    serverLogger.child({ request_id: 'r1' }).warn({ data: { nested: { deeper: { refresh_token: REFRESH_TOKEN } } } }, 'child');

    const output = lines.join('');
    expect(lines.length).toBe(2);
    expect(output).not.toContain(ACCESS_TOKEN);
    expect(output).not.toContain(REFRESH_TOKEN);
    expect(output).not.toContain(RAW_KEY);

    const first = JSON.parse(lines[0]);
    expect(first.err.type).toBe('ReplyError');
    expect(first.err.command).toEqual({ name: 'set' });
    expect(first.data.cache_key).toBe('lfx:session:v1:***');
  });

  it('scrubs child-logger bindings, including those of a grandchild', () => {
    serverLogger
      .child({ session: { access_token: ACCESS_TOKEN } })
      .child({ meta: { command: { name: 'set', args: [RAW_KEY, REFRESH_TOKEN] } } })
      .info('bound');

    const output = lines.join('');
    expect(lines.length).toBe(1);
    expect(output).not.toContain(ACCESS_TOKEN);
    expect(output).not.toContain(REFRESH_TOKEN);
    expect(output).not.toContain(RAW_KEY);
    expect(JSON.parse(lines[0]).meta.command).toEqual({ name: 'set' });
  });

  it('logs a throwing top-level getter as [Unserializable] instead of throwing', () => {
    const throwing = (extra: Record<string, unknown>) =>
      Object.defineProperty(extra, 'boom', {
        enumerable: true,
        get() {
          throw new Error('getter failed');
        },
      });

    expect(() => serverLogger.info(throwing({ ok: 1 }), 'call')).not.toThrow();
    expect(() => serverLogger.child(throwing({ ok: 2 })).info('child')).not.toThrow();

    expect(lines.length).toBe(2);
    expect(JSON.parse(lines[0])).toMatchObject({ ok: 1, boom: '[Unserializable]', msg: 'call' });
    expect(JSON.parse(lines[1])).toMatchObject({ ok: 2, boom: '[Unserializable]', msg: 'child' });
  });

  it('logs a marker instead of throwing when listing a log object or child bindings throws', () => {
    const unlistable = () =>
      new Proxy(
        { access_token: 'tok-unlistable' },
        {
          ownKeys() {
            throw new Error('ownKeys failed');
          },
        }
      );

    expect(() => serverLogger.info(unlistable(), 'call')).not.toThrow();
    expect(() => serverLogger.child(unlistable()).info('child')).not.toThrow();

    expect(lines.length).toBe(2);
    expect(lines.join('')).not.toContain('tok-unlistable');
    expect(JSON.parse(lines[0])).toMatchObject({ '[Unserializable]': '[Unserializable]', msg: 'call' });
    expect(JSON.parse(lines[1])).toMatchObject({ '[Unserializable]': '[Unserializable]', msg: 'child' });
  });
});

describe('reqSerializer', () => {
  it('redacts a meeting passcode and an invite token from the logged request URL', () => {
    const req = (originalUrl: string) => ({ method: 'GET', originalUrl, headers: {}, socket: {} }) as unknown as Parameters<typeof reqSerializer>[0];

    expect(reqSerializer(req('/meetings/m-1?password=SUPER_SECRET&tab=a')).url).toBe('/meetings/m-1?password=redacted&tab=a');
    expect(reqSerializer(req('/public/api/meetings/m-1?passcode=SUPER_SECRET')).url).toBe('/public/api/meetings/m-1?passcode=redacted');
    expect(reqSerializer(req('/invite?token=SUPER_SECRET')).url).toBe('/invite?token=redacted');
    expect(reqSerializer(req('/meetings/m-1?tab=a')).url).toBe('/meetings/m-1?tab=a');
  });

  it('redacts the username or email in a permission, CLA manager or primary-email path', () => {
    const url = (originalUrl: string) =>
      reqSerializer({ method: 'DELETE', originalUrl, headers: {}, socket: {} } as unknown as Parameters<typeof reqSerializer>[0]).url;

    expect(url('/api/projects/p-1/permissions/synthetic-user')).toBe('/api/projects/p-1/permissions/[person]');
    expect(url('/api/Projects/p-1/Permissions/person%40example.com/?x=1')).toBe('/api/Projects/p-1/Permissions/[person]/?x=1');
    expect(url('/api/orgs/o-1/lens/cla-groups/s-1/managers/synthetic-user')).toBe('/api/orgs/o-1/lens/cla-groups/s-1/managers/[person]');
    expect(url('/api/profile/emails/person%40example.com/primary')).toBe('/api/profile/emails/[person]/primary');
    expect(url('/api/profile/emails/meeting-invite')).toBe('/api/profile/emails/meeting-invite');
    expect(url('/api/projects//p-1/permissions//synthetic-user')).toBe('/api/projects//p-1/permissions//[person]');
    expect(url('/api/orgs//o-1/lens/cla-groups/s-1/managers/synthetic-user')).toBe('/api/orgs//o-1/lens/cla-groups/s-1/managers/[person]');
    expect(url('/api/profile//emails/person%40example.com/primary')).toBe('/api/profile//emails/[person]/primary');
    expect(url('/api/projects/p-1/permissions')).toBe('/api/projects/p-1/permissions');
  });

  it('scans a long run of slashes in linear time (#7869)', () => {
    const run = '/'.repeat(100_000);
    const started = performance.now();

    for (const originalUrl of [run, `/api${run}`, `/api/projects${run}`, `/api/profile/emails/x${run}`]) {
      reqSerializer({ method: 'GET', originalUrl, headers: {}, socket: {} } as unknown as Parameters<typeof reqSerializer>[0]);
    }

    // Quadratic scanning takes many seconds at this length.
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('redacts every people-search name or email term before logging the request URL', () => {
    const originalUrl = '/api/search/users?type=committee_member&tags=email%3Aada%40example.com&ta%67s=email%3Aother%40example.com&name=Ada';
    const req = { method: 'GET', originalUrl, headers: {}, socket: {} } as unknown as Parameters<typeof reqSerializer>[0];

    expect(reqSerializer(req).url).toBe('/api/search/users?type=committee_member&tags=redacted&tags=redacted&name=redacted');
  });

  it('emits the UTM tags of a landing URL as plain fields', () => {
    const req = (originalUrl: string) => ({ method: 'GET', originalUrl, headers: {}, socket: {} }) as unknown as Parameters<typeof reqSerializer>[0];

    const tagged = reqSerializer(
      req('/company/0014100000AcmeAAAA/overview?utm_source=myorg-banner&utm_content=home&utm_medium=referral&utm_campaign=myorg-to-lens-2026q4')
    );
    expect(tagged.utm).toEqual({
      source: 'myorg-banner',
      medium: 'referral',
      campaign: 'myorg-to-lens-2026q4',
      content: 'home',
    });

    expect(reqSerializer(req('/company/0014100000AcmeAAAA/overview')).utm).toBeUndefined();
    expect(reqSerializer(req('/company/0014100000AcmeAAAA/overview?utm_source=myorg-banner')).utm).toEqual({ source: 'myorg-banner' });
  });

  it('redacts a credential carried inside a UTM tag, as it does for the logged URL', () => {
    const req = (originalUrl: string) => ({ method: 'GET', originalUrl, headers: {}, socket: {} }) as unknown as Parameters<typeof reqSerializer>[0];

    const passcode = reqSerializer(req('/company/0014100000AcmeAAAA/overview?utm_source=myorg-banner&utm_content=%2Fmeetings%2Fm-1%3Fpassword%3DSUPER_SECRET'));
    expect(passcode.utm).toEqual({ source: 'myorg-banner', content: '/meetings/m-1?password=redacted' });
    expect(JSON.stringify(passcode)).not.toContain('SUPER_SECRET');

    const invite = reqSerializer(req('/company/0014100000AcmeAAAA/overview?utm_campaign=%2Finvite%3Ftoken%3DSUPER_SECRET'));
    expect(invite.utm).toEqual({ campaign: '/invite?token=redacted' });

    // A credential param the shared redaction does not cover drops the value rather than logging it.
    const uncovered = reqSerializer(req('/company/0014100000AcmeAAAA/overview?utm_content=%2Ffoo%3Fsecret%3DSUPER_SECRET'));
    expect(uncovered.utm).toBeUndefined();

    // So does one hidden behind another round of percent encoding.
    expect(reqSerializer(req('/company/0014100000AcmeAAAA/overview?utm_content=%2Ffoo%253Fsecret%253DSUPER_SECRET')).utm).toBeUndefined();

    // A huge tag is capped, so it cannot flood a log line.
    const long = reqSerializer(req(`/company/0014100000AcmeAAAA/overview?utm_source=${'a'.repeat(400)}`));
    expect(long.utm?.['source']).toHaveLength(256);
  });

  it('caps the logged URL after redaction, still reading UTM tags from the whole URL', () => {
    const req = (originalUrl: string) => ({ method: 'GET', originalUrl, headers: {}, socket: {} }) as unknown as Parameters<typeof reqSerializer>[0];

    const long = reqSerializer(req(`/meetings/m-1?password=SUPER_SECRET&q=${'a'.repeat(5_000)}&utm_source=myorg-banner`));
    expect(long.url).toHaveLength(LOGGED_URL_MAX_LENGTH);
    expect(long.url.startsWith('/meetings/m-1?password=redacted&q=aaa')).toBe(true);
    expect(long.utm).toEqual({ source: 'myorg-banner' });

    const nested = reqSerializer(req(`${'/a?r='.repeat(3_270)}/m?passcode=SUPER_SECRET`));
    expect(nested.url.length).toBeLessThanOrEqual(LOGGED_URL_MAX_LENGTH);
    expect(JSON.stringify(nested)).not.toContain('SUPER_SECRET');
  });

  it('names no person in the url of a permission route, by email or username', () => {
    const req = (originalUrl: string) => ({ method: 'PUT', originalUrl, headers: {}, socket: {} }) as unknown as Parameters<typeof reqSerializer>[0];

    const lines: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      lines.push(chunk.toString());
      return true;
    });

    for (const person of ['person%40example.com', 'person@example.com', 'synthetic-user']) {
      const serialized = reqSerializer(req(`/api/projects/p-1/permissions/${person}?tab=a`));
      expect(serialized.url).toBe('/api/projects/p-1/permissions/[person]?tab=a');
      expect(JSON.stringify(serialized)).not.toContain(person);

      // pino-http binds `req` on the child behind `req.log`, so every line a request writes carries the same serializer.
      serverLogger.child({ req: req(`/api/projects/p-1/permissions/${person}`) }, { serializers: { req: reqSerializer } }).info('bound');
    }

    const output = lines.join('');
    expect(output).toContain('/api/projects/p-1/permissions/[person]');
    expect(output).not.toContain('example.com');
    expect(output).not.toContain('synthetic-user');
    vi.restoreAllMocks();
  });
});
