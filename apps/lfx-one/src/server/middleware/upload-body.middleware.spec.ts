// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAX_FILE_SIZE_BYTES } from '@lfx-one/shared/constants';
import express, { NextFunction, Request, Response } from 'express';
import { readdir, readFile } from 'node:fs/promises';
import { request as httpRequest, type ClientRequest, type Server } from 'node:http';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createUploadBodyParser, uploadBodyParser } from './upload-body.middleware';

// apiErrorHandler logs every refusal; keep the test output readable.
vi.mock('../services/logger.service', () => ({
  logger: { getLastOperation: vi.fn(() => undefined), info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

describe('upload body parser', { timeout: 30_000 }, () => {
  let server: Server | undefined;
  let port: number;
  // Resolves when a request reaches a budget route, before its reservation is checked.
  let onBudgetArrival: (() => void) | undefined;
  // The slow route signals once it holds the body, then answers only when `slowAnswer` resolves.
  let onSlowRoute: (() => void) | undefined;
  let slowAnswer: Promise<void> = Promise.resolve();

  beforeAll(async () => {
    const { apiErrorHandler } = await import('./error-handler.middleware');

    const app = express();
    const echo = (req: Request, res: Response) => {
      const body: unknown = req.body;
      const isBuffer = !Array.isArray(body) && Buffer.isBuffer(body);
      res.json({ isBuffer, length: isBuffer ? body.byteLength : null });
    };
    const arrival = (_req: Request, _res: Response, next: NextFunction) => {
      onBudgetArrival?.();
      next();
    };
    // Stands in for the session: the caller named in `x-test-user` becomes the effective user.
    const asCaller = (req: Request, _res: Response, next: NextFunction) => {
      const sub = req.get('x-test-user');
      if (sub) Object.assign(req, { oidc: { user: { sub } } });
      next();
    };
    app.post('/api/upload', uploadBodyParser, echo);
    app.post('/api/upload-share', asCaller, arrival, uploadBodyParser, echo);
    const budgetParser = createUploadBodyParser(10, 10, 60_000);
    app.post('/api/budget', arrival, budgetParser, echo);
    app.post('/api/caller', asCaller, arrival, createUploadBodyParser(10, 6, 60_000), echo);
    app.post('/api/idle', arrival, createUploadBodyParser(10, 10, 200), echo);
    app.post('/api/budget-slow', budgetParser, async (req: Request, res: Response) => {
      onSlowRoute?.();
      await slowAnswer;
      echo(req, res);
    });
    app.use('/api/*', apiErrorHandler);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const address = server?.address();
    if (!address || typeof address === 'string') throw new Error('Expected an ephemeral HTTP port');
    port = address.port;
  });

  afterAll(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server?.close((error) => (error ? reject(error) : resolve())));
    }
  });

  /** Starts a request with the given headers and returns it unsent, with a promise for its response. */
  function open(path: string, headers: Record<string, string | number>): { req: ClientRequest; result: Promise<{ status: number; body: string }> } {
    let req!: ClientRequest;
    const result = new Promise<{ status: number; body: string }>((resolve, reject) => {
      req = httpRequest({ host: '127.0.0.1', port, path, method: 'POST', headers: { 'Content-Type': 'application/octet-stream', ...headers } }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      });
      req.on('error', reject);
    });
    return { req, result };
  }

  function upload(path: string, body: Buffer, headers: Record<string, string> = {}): Promise<{ status: number; body: string }> {
    const { req, result } = open(path, { 'Content-Length': body.length, ...headers });
    req.end(body);
    return result;
  }

  it('reads an uncompressed upload whole', async () => {
    const response = await upload('/api/upload', Buffer.alloc(4096, 1));
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ isBuffer: true, length: 4096 });
  });

  it('refuses a compressed upload with a 415 instead of expanding it', async () => {
    const response = await upload('/api/upload', gzipSync(Buffer.alloc(1024 * 1024)), { 'Content-Encoding': 'gzip' });
    expect(response.status).toBe(415);
    expect(JSON.parse(response.body).code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('refuses a declared length over the file size limit before reading the body', async () => {
    const { req, result } = open('/api/upload', { 'Content-Length': MAX_FILE_SIZE_BYTES + 1 });
    req.write(Buffer.alloc(16));
    const response = await result;
    req.destroy();
    expect(response.status).toBe(413);
    expect(JSON.parse(response.body).code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('refuses an upload that does not declare its length', async () => {
    const { req, result } = open('/api/upload', { 'Transfer-Encoding': 'chunked' });
    req.end(Buffer.alloc(16));
    const response = await result;
    expect(response.status).toBe(411);
    expect(JSON.parse(response.body).code).toBe('LENGTH_REQUIRED');
  });

  it('refuses an upload past the in-flight budget and frees the budget when the held upload finishes', async () => {
    const arrived = new Promise<void>((resolve) => (onBudgetArrival = resolve));
    const held = open('/api/budget', { 'Content-Length': 8 });
    held.req.write(Buffer.alloc(1));
    await arrived;
    onBudgetArrival = undefined;

    const refused = await upload('/api/budget', Buffer.alloc(5));
    expect(refused.status).toBe(503);
    expect(JSON.parse(refused.body).code).toBe('SERVICE_UNAVAILABLE');

    held.req.end(Buffer.alloc(7));
    expect((await held.result).status).toBe(200);

    const accepted = await upload('/api/budget', Buffer.alloc(5));
    expect(accepted.status).toBe(200);
  });

  it('frees the budget when a client stops partway through its body', async () => {
    const arrived = new Promise<void>((resolve) => (onBudgetArrival = resolve));
    const held = open('/api/budget', { 'Content-Length': 8 });
    held.result.catch(() => undefined);
    held.req.write(Buffer.alloc(1));
    await arrived;
    onBudgetArrival = undefined;
    held.req.destroy();

    await expect.poll(async () => (await upload('/api/budget', Buffer.alloc(5))).status, { timeout: 5_000 }).toBe(200);
  });

  it('keeps the budget held while the route still has the body of a client that left', async () => {
    let answer!: () => void;
    slowAnswer = new Promise<void>((resolve) => (answer = resolve));
    const reached = new Promise<void>((resolve) => (onSlowRoute = resolve));
    const held = open('/api/budget-slow', { 'Content-Length': 8 });
    held.result.catch(() => undefined);
    held.req.end(Buffer.alloc(8));
    await reached;
    onSlowRoute = undefined;
    held.req.destroy();

    expect((await upload('/api/budget', Buffer.alloc(5))).status).toBe(503);
    answer();
    await expect.poll(async () => (await upload('/api/budget', Buffer.alloc(5))).status, { timeout: 5_000 }).toBe(200);
  });

  it('holds each caller to its share of the budget', async () => {
    const arrived = new Promise<void>((resolve) => (onBudgetArrival = resolve));
    const held = open('/api/caller', { 'Content-Length': 6, 'x-test-user': 'caller-a' });
    held.req.write(Buffer.alloc(1));
    await arrived;
    onBudgetArrival = undefined;

    expect((await upload('/api/caller', Buffer.alloc(1), { 'x-test-user': 'caller-a' })).status).toBe(503);
    expect((await upload('/api/caller', Buffer.alloc(4), { 'x-test-user': 'caller-b' })).status).toBe(200);

    held.req.end(Buffer.alloc(5));
    expect((await held.result).status).toBe(200);
    expect((await upload('/api/caller', Buffer.alloc(6), { 'x-test-user': 'caller-a' })).status).toBe(200);
  });

  it('lets each caller send one file at the size limit, and two such callers at a time', async () => {
    const holdFullFile = async (caller: string) => {
      const arrived = new Promise<void>((resolve) => (onBudgetArrival = resolve));
      const held = open('/api/upload-share', { 'Content-Length': MAX_FILE_SIZE_BYTES, 'x-test-user': caller });
      held.req.write(Buffer.alloc(1));
      await arrived;
      onBudgetArrival = undefined;
      return held;
    };
    const small = (caller: string) => upload('/api/upload-share', Buffer.alloc(5), { 'x-test-user': caller });

    const held = [await holdFullFile('share-a')];
    expect((await small('share-a')).status).toBe(503);
    expect((await small('share-b')).status).toBe(200);

    held.push(await holdFullFile('share-b'));
    expect((await small('share-c')).status).toBe(503);

    held.forEach(({ req }) => req.destroy());
    await Promise.allSettled(held.map(({ result }) => result));
    await expect.poll(async () => (await small('share-c')).status, { timeout: 5_000 }).toBe(200);
  });

  it('drops a body that stops arriving and frees its share of the budget', async () => {
    const arrived = new Promise<void>((resolve) => (onBudgetArrival = resolve));
    const held = open('/api/idle', { 'Content-Length': 8 });
    held.req.write(Buffer.alloc(1));
    await arrived;
    onBudgetArrival = undefined;

    await expect(held.result).rejects.toThrow();
    await expect.poll(async () => (await upload('/api/idle', Buffer.alloc(5))).status, { timeout: 5_000 }).toBe(200);
  });

  it('is the only parser on the attachment and document upload routes', async () => {
    const routesDir = join(__dirname, '..', 'routes');
    const files = (await readdir(routesDir)).filter((file) => file.endsWith('.route.ts'));
    const sources = await Promise.all(files.map(async (file) => [file, await readFile(join(routesDir, file), 'utf8')] as const));
    expect(sources.filter(([, source]) => /express\.raw\(\s*\{\s*type:\s*'\*\/\*'/.test(source)).map(([file]) => file)).toEqual([]);
    for (const file of ['meetings.route.ts', 'past-meetings.route.ts', 'projects.route.ts', 'committees.route.ts']) {
      // The project upload's impersonation audit runs before the body is read, so a failed upload is still recorded.
      const wiring = file === 'projects.route.ts' ? /\/upload',\s*auditImpersonatedWrite,\s*uploadBodyParser,/ : /\/upload',\s*uploadBodyParser,/;
      expect(sources.find(([name]) => name === file)?.[1]).toMatch(wiring);
    }
  });
});
