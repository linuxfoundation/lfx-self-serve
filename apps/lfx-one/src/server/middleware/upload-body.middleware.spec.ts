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

interface UploadResult {
  status: number;
  body: string;
}

describe('upload body parser', { timeout: 30_000 }, () => {
  let server: Server | undefined;
  let port: number;
  // Resolves when a request reaches the budget route, before its reservation is checked.
  let onBudgetArrival: (() => void) | undefined;
  // The slow route signals once it holds the body, then answers only when `slowAnswer` resolves.
  let onSlowRoute: (() => void) | undefined;
  let slowAnswer: Promise<void> = Promise.resolve();

  beforeAll(async () => {
    const { apiErrorHandler } = await import('./error-handler.middleware');

    const app = express();
    const echo = (req: Request, res: Response) => {
      res.json({ isBuffer: Buffer.isBuffer(req.body), length: Buffer.isBuffer(req.body) ? req.body.length : null });
    };
    app.post('/api/upload', uploadBodyParser, echo);
    const budgetParser = createUploadBodyParser(10);
    app.post(
      '/api/budget',
      (_req: Request, _res: Response, next: NextFunction) => {
        onBudgetArrival?.();
        next();
      },
      budgetParser,
      echo
    );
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
  function open(path: string, headers: Record<string, string | number>): { req: ClientRequest; result: Promise<UploadResult> } {
    let req!: ClientRequest;
    const result = new Promise<UploadResult>((resolve, reject) => {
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

  function upload(path: string, body: Buffer, headers: Record<string, string> = {}): Promise<UploadResult> {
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

  it('is the only parser on the attachment and document upload routes', async () => {
    const routesDir = join(__dirname, '..', 'routes');
    const files = (await readdir(routesDir)).filter((file) => file.endsWith('.route.ts'));
    const sources = await Promise.all(files.map(async (file) => [file, await readFile(join(routesDir, file), 'utf8')] as const));
    expect(sources.filter(([, source]) => /express\.raw\(\s*\{\s*type:\s*'\*\/\*'/.test(source)).map(([file]) => file)).toEqual([]);
    for (const file of ['meetings.route.ts', 'past-meetings.route.ts', 'projects.route.ts', 'committees.route.ts']) {
      expect(sources.find(([name]) => name === file)?.[1]).toMatch(/\/upload',\s*uploadBodyParser,/);
    }
  });
});
