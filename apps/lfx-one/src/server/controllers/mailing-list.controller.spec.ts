// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  updateArtifactName: vi.fn(),
  deleteArtifact: vi.fn(),
}));

// The utils barrel statically imports @angular/forms, which cannot load in a plain Node runtime.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await vi.importActual<object>('../../../../../packages/shared/src/utils/string.utils')),
  ...(await vi.importActual<object>('../../../../../packages/shared/src/utils/mailing-list.utils')),
}));
vi.mock('../services/mailing-list.service', () => ({
  MailingListService: class {
    public updateArtifactName = mocks.updateArtifactName;
    public deleteArtifact = mocks.deleteArtifact;
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { MailingListController } from './mailing-list.controller';

const LIST_ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ARTIFACT_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function buildReq(params: Record<string, string>, body: unknown = {}): Request {
  return { params, body, path: '/mailing-lists/x/artifacts/y' } as unknown as Request;
}

function buildRes(): Response {
  const res = { status: vi.fn(), json: vi.fn(), send: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as Response;
}

describe('MailingListController artifact routes', () => {
  const controller = new MailingListController();
  let next: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    next = vi.fn();
  });

  const lastError = (): { statusCode?: number; validationErrors?: { field: string }[] } => next.mock.calls[0][0];

  describe('updateArtifact', () => {
    it.each([
      ['non-UUID mailing list id', { id: 'not-a-uuid', artifactId: ARTIFACT_ID }, 'id'],
      ['non-UUID artifact id', { id: LIST_ID, artifactId: '../../etc' }, 'artifactId'],
    ])('rejects a %s with a 400', async (_label, params, field) => {
      await controller.updateArtifact(buildReq(params, { name: 'ok' }), buildRes(), next as NextFunction);

      expect(lastError().statusCode).toBe(400);
      expect(lastError().validationErrors?.[0].field).toBe(field);
      expect(mocks.updateArtifactName).not.toHaveBeenCalled();
    });

    it('accepts the numeric group id a list synced from v1 uses as its uid', async () => {
      mocks.updateArtifactName.mockResolvedValue({ artifact_id: ARTIFACT_ID, name: 'ok' });
      const req = buildReq({ id: '145863', artifactId: ARTIFACT_ID }, { name: 'ok' });

      await controller.updateArtifact(req, buildRes(), next as NextFunction);

      expect(next).not.toHaveBeenCalled();
      expect(mocks.updateArtifactName).toHaveBeenCalledWith(req, '145863', ARTIFACT_ID, { name: 'ok' });
    });

    it.each([
      ['missing name', {}],
      ['blank name', { name: '   ' }],
      ['non-string name', { name: 5 }],
      ['name over the limit', { name: 'a'.repeat(MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH + 1) }],
    ])('rejects %s with a 400 on the name field', async (_label, body) => {
      await controller.updateArtifact(buildReq({ id: LIST_ID, artifactId: ARTIFACT_ID }, body), buildRes(), next as NextFunction);

      expect(lastError().statusCode).toBe(400);
      expect(lastError().validationErrors?.[0].field).toBe('name');
      expect(mocks.updateArtifactName).not.toHaveBeenCalled();
    });

    it('refuses any field other than name', async () => {
      await controller.updateArtifact(buildReq({ id: LIST_ID, artifactId: ARTIFACT_ID }, { name: 'ok', filename: 'x.pdf' }), buildRes(), next as NextFunction);

      expect(lastError().statusCode).toBe(400);
      expect(lastError().validationErrors?.[0].field).toBe('filename');
      expect(mocks.updateArtifactName).not.toHaveBeenCalled();
    });

    it('forwards the trimmed name and returns the updated artifact', async () => {
      const updated = { id: ARTIFACT_ID, name: 'Renamed' };
      mocks.updateArtifactName.mockResolvedValue(updated);
      const req = buildReq({ id: LIST_ID, artifactId: ARTIFACT_ID }, { name: '  Renamed  ' });
      const res = buildRes();

      await controller.updateArtifact(req, res, next as NextFunction);

      expect(mocks.updateArtifactName).toHaveBeenCalledWith(req, LIST_ID, ARTIFACT_ID, { name: 'Renamed' });
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(updated);
      expect(next).not.toHaveBeenCalled();
    });

    it('passes service errors to next', async () => {
      const failure = new Error('upstream');
      mocks.updateArtifactName.mockRejectedValue(failure);

      await controller.updateArtifact(buildReq({ id: LIST_ID, artifactId: ARTIFACT_ID }, { name: 'ok' }), buildRes(), next as NextFunction);

      expect(next).toHaveBeenCalledWith(failure);
    });
  });

  describe('deleteArtifact', () => {
    it.each([
      ['non-UUID mailing list id', { id: 'nope', artifactId: ARTIFACT_ID }],
      ['non-UUID artifact id', { id: LIST_ID, artifactId: 'nope' }],
    ])('rejects a %s with a 400', async (_label, params) => {
      await controller.deleteArtifact(buildReq(params), buildRes(), next as NextFunction);

      expect(lastError().statusCode).toBe(400);
      expect(mocks.deleteArtifact).not.toHaveBeenCalled();
    });

    it.each([
      ['a path-like id', '../145863'],
      ['a signed number', '-145863'],
      ['a decimal', '145.863'],
    ])('rejects %s as the mailing list id', async (_label, id) => {
      await controller.deleteArtifact(buildReq({ id, artifactId: ARTIFACT_ID }), buildRes(), next as NextFunction);

      expect(lastError().statusCode).toBe(400);
      expect(mocks.deleteArtifact).not.toHaveBeenCalled();
    });

    it('accepts the numeric group id a list synced from v1 uses as its uid', async () => {
      mocks.deleteArtifact.mockResolvedValue(undefined);
      const req = buildReq({ id: '145863', artifactId: ARTIFACT_ID });

      await controller.deleteArtifact(req, buildRes(), next as NextFunction);

      expect(next).not.toHaveBeenCalled();
      expect(mocks.deleteArtifact).toHaveBeenCalledWith(req, '145863', ARTIFACT_ID);
    });

    it('deletes and responds 204', async () => {
      mocks.deleteArtifact.mockResolvedValue(undefined);
      const req = buildReq({ id: LIST_ID, artifactId: ARTIFACT_ID });
      const res = buildRes();

      await controller.deleteArtifact(req, res, next as NextFunction);

      expect(mocks.deleteArtifact).toHaveBeenCalledWith(req, LIST_ID, ARTIFACT_ID);
      expect(res.status).toHaveBeenCalledWith(204);
      expect(res.send).toHaveBeenCalled();
    });
  });
});
