// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as campaigns.route.spec.ts: the import graph transitively reaches Angular's
// partially-compiled @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for the survey and report email hero upload: the route's raw parser (its own type allowlist, which
 * has a GIF the ad-asset parser lacks, and its own 2 MiB limit with the 413 conversion) lives on the route registration, so
 * it is exercised here through the real router, the real controller and the app's own error handler. Only campaign-service
 * is stubbed, so an upstream refusal is answered as production would answer it.
 */

const { uploadEmailHeroImage, uploadCreativeAsset } = vi.hoisted(() => ({
  uploadEmailHeroImage: vi.fn(),
  uploadCreativeAsset: vi.fn(),
}));

vi.mock('../services/campaign-service.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/campaign-service.service')>()),
  CampaignServiceClient: class {
    public uploadEmailHeroImage = uploadEmailHeroImage;
    public uploadCreativeAsset = uploadCreativeAsset;
  },
}));
// The controller's other collaborators are not under test; stubbing them keeps their graphs out.
vi.mock('../services/campaign-proxy.service', () => ({ CampaignProxyService: class {} }));
vi.mock('../services/campaign-metrics.service', () => ({
  CampaignMetricsService: class {},
  RedditMetricsService: class {},
  MetaMetricsService: class {},
}));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn(), isShuttingDown: () => false }));
vi.mock('../controllers/audience-builder.controller', () => ({ AudienceBuilderController: class {} }));
vi.mock('../controllers/campaign-optimize.controller', () => ({ CampaignOptimizeController: class {} }));
vi.mock('../middleware/require-marketing-access.middleware', () => ({
  requireCampaignManager: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleMonitorAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleConversionActionsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleUserListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleSharedNegativeKeywordListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireGoogleAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaCustomAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaLeadFormsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaPixelsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaInstagramAccountsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaPublisherBlockListsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaSpendingLimitAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireMetaCustomConversionsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireLinkedInAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireLinkedInConversionsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireLinkedInLeadFormsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireRedditCustomAudiencesAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
  requireRedditPixelsAccess: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    getLastOperation: vi.fn(() => undefined),
  },
}));

const campaignsRouter = (await import('./campaigns.route')).default;
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');
const { MicroserviceError } = await import('../errors/microservice.error');
const {
  CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES,
  CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE,
} = await import('@lfx-one/shared/constants');

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const GIF = Buffer.from('GIF89a\u0001\u0000', 'latin1');
const HERO = {
  url: 'https://cdn.example.test/hubfs/email-staging/banner-abc123.png',
  contentType: 'image/png',
  byteSize: PNG.byteLength,
  width: 600,
  height: 314,
};

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  // The app's global JSON parser runs before every router; mounted here too so a JSON body reaches
  // the route already consumed, exactly as in production.
  app.use(express.json({ limit: '15mb' }));
  app.use('/api/campaigns', campaignsRouter);
  app.use(apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
});

const upload = (body: Buffer | string, contentType: string, query = 'project=tlf'): Promise<Response> =>
  fetch(`${baseUrl}/api/campaigns/email/hero-image?${query}`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    // A Uint8Array view, because the DOM `BodyInit` type this spec compiles against does not name Buffer.
    body: typeof body === 'string' ? body : new Uint8Array(body),
  });

describe('POST /api/campaigns/email/hero-image', () => {
  it('forwards the raw PNG bytes to campaign-service and answers 201 with the hosted image', async () => {
    uploadEmailHeroImage.mockResolvedValue(HERO);

    const response = await upload(PNG, 'image/png');

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(HERO);
    expect(uploadEmailHeroImage).toHaveBeenCalledTimes(1);
    const [, project, contentType, bytes] = uploadEmailHeroImage.mock.calls[0];
    expect([project, contentType]).toEqual(['tlf', 'image/png']);
    expect(Buffer.compare(bytes as Buffer, PNG)).toBe(0);
    // Its own route: the ad-asset upload is never involved.
    expect(uploadCreativeAsset).not.toHaveBeenCalled();
  });

  it.each([
    ['a JPEG', JPEG, 'image/jpeg'],
    // The one type this route admits that the ad-asset route refuses.
    ['a GIF', GIF, 'image/gif'],
  ])('forwards %s typed as its own type', async (_label, body, contentType) => {
    uploadEmailHeroImage.mockResolvedValue({ ...HERO, contentType });

    const response = await upload(body, contentType);

    expect(response.status).toBe(201);
    expect(uploadEmailHeroImage.mock.calls[0][2]).toBe(contentType);
  });

  it('accepts a content type carrying a charset-style parameter, reading only the type', async () => {
    uploadEmailHeroImage.mockResolvedValue(HERO);

    const response = await upload(PNG, 'image/png; foo=bar');

    expect(response.status).toBe(201);
    expect(uploadEmailHeroImage.mock.calls[0][2]).toBe('image/png');
  });

  it('refuses an image over the 2 MiB limit with a 413 and the shared message, before any upstream call', async () => {
    const tooLarge = Buffer.concat([PNG, Buffer.alloc(CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES)]);

    const response = await upload(tooLarge, 'image/png');

    expect(response.status).toBe(413);
    expect((await response.json()).error).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE);
    expect(uploadEmailHeroImage).not.toHaveBeenCalled();
  });

  it('takes an image exactly at the limit', async () => {
    uploadEmailHeroImage.mockResolvedValue(HERO);
    const atLimit = Buffer.concat([PNG, Buffer.alloc(CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES - PNG.byteLength)]);

    const response = await upload(atLimit, 'image/png');

    expect(response.status).toBe(201);
    expect((uploadEmailHeroImage.mock.calls[0][3] as Buffer).byteLength).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES);
  });

  it('refuses a zero-byte upload with a 400 naming the file, before any upstream call', async () => {
    const response = await upload(Buffer.alloc(0), 'image/png');

    expect(response.status).toBe(400);
    expect(JSON.stringify((await response.json()).errors)).toContain(CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE);
    expect(uploadEmailHeroImage).not.toHaveBeenCalled();
  });

  it('does not take the ad-asset limit: 5 MiB is refused here though the creative-asset route takes it', async () => {
    const response = await upload(Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png');

    expect(response.status).toBe(413);
    expect(uploadEmailHeroImage).not.toHaveBeenCalled();
  });

  it.each([
    ['a type outside the allowlist', Buffer.from('RIFF....WEBP', 'latin1'), 'image/webp'],
    ['an SVG', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml'],
    ['a JSON body', JSON.stringify({ bytes: 'aGVsbG8=' }), 'application/json'],
    ['an MP4 type', Buffer.from([0, 0, 0, 0x10, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]), 'video/mp4'],
    ['a PNG declared as a GIF', PNG, 'image/gif'],
    ['a GIF declared as a PNG', GIF, 'image/png'],
    ['HTML declared as a JPEG', Buffer.from('<html><script>alert(1)</script></html>'), 'image/jpeg'],
  ])('refuses %s with a 415 and the shared message, before any upstream call', async (_label, body, contentType) => {
    const response = await upload(body, contentType);

    expect(response.status).toBe(415);
    expect((await response.json()).error).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE);
    expect(uploadEmailHeroImage).not.toHaveBeenCalled();
  });

  it('keeps a body-parser refusal other than size as a 4xx, not a 500', async () => {
    const response = await fetch(`${baseUrl}/api/campaigns/email/hero-image?project=tlf`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', 'Content-Encoding': 'br-unknown' },
      body: new Uint8Array(PNG),
    });

    expect(response.status).toBe(415);
    expect(uploadEmailHeroImage).not.toHaveBeenCalled();
  });

  it.each([
    ['no project', ''],
    ['a blank project', 'project=%20%20'],
  ])('refuses %s with a 400 before any upstream call, never defaulting the foundation', async (_label, query) => {
    const response = await upload(PNG, 'image/png', query);

    expect(response.status).toBe(400);
    expect(uploadEmailHeroImage).not.toHaveBeenCalled();
  });

  it("lets campaign-service's refusal through with its own status and words", async () => {
    uploadEmailHeroImage.mockRejectedValue(new MicroserviceError('the image is not a decodable PNG, JPEG or GIF', 400, 'BAD_REQUEST'));

    const response = await upload(PNG, 'image/png');

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain('the image is not a decodable PNG, JPEG or GIF');
  });

  it('answers a project with no HubSpot connection as the 404 campaign-service sent', async () => {
    uploadEmailHeroImage.mockRejectedValue(new MicroserviceError('no hubspot connection is configured for this project', 404, 'NOT_FOUND'));

    const response = await upload(PNG, 'image/png');

    expect(response.status).toBe(404);
  });

  it('answers 502 when campaign-service replies 2xx with an image the BFF cannot use', async () => {
    uploadEmailHeroImage.mockRejectedValue(new MicroserviceError('Email hero image upload answer was unusable', 502, 'BAD_GATEWAY'));

    const response = await upload(PNG, 'image/png');

    expect(response.status).toBe(502);
  });
});
