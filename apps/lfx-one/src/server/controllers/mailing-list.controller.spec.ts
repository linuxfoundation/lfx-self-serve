// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MAILING_LIST_ARTIFACT_NAME_MAX_LENGTH, MY_MAILING_LISTS_GROUP_LOOKUP_FAILED_HEADER } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getMyMailingLists: vi.fn(),
  updateArtifactName: vi.fn(),
  deleteArtifact: vi.fn(),
  getMailingListById: vi.fn(),
  getMailingListDocuments: vi.fn(),
  getMemberById: vi.fn(),
  updateMailingList: vi.fn(),
  updateMember: vi.fn(),
}));

// The utils barrel statically imports @angular/forms, which cannot load in a plain Node runtime.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await vi.importActual<object>('../../../../../packages/shared/src/utils/string.utils')),
  ...(await vi.importActual<object>('../../../../../packages/shared/src/utils/mailing-list.utils')),
}));
vi.mock('../services/mailing-list.service', () => ({
  MailingListService: class {
    public getMyMailingLists = mocks.getMyMailingLists;
    public updateArtifactName = mocks.updateArtifactName;
    public deleteArtifact = mocks.deleteArtifact;
    public getMailingListById = mocks.getMailingListById;
    public getMemberById = mocks.getMemberById;
    public updateMailingList = mocks.updateMailingList;
    public updateMember = mocks.updateMember;
  },
}));
vi.mock('../services/document.service', () => ({
  DocumentService: class {
    public getMailingListDocuments = mocks.getMailingListDocuments;
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    sanitize: vi.fn((value: unknown) => value),
  },
}));

import { MailingListController } from './mailing-list.controller';

const LIST_ID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b';
const ARTIFACT_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function buildReq(params: Record<string, string>, body: unknown = {}): Request {
  return { params, body, path: '/mailing-lists/x/artifacts/y' } as unknown as Request;
}

function buildRes(): Response {
  const res = { status: vi.fn(), json: vi.fn(), send: vi.fn(), setHeader: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as Response;
}

describe('MailingListController My Mailing Lists', () => {
  it.each([false, true])('preserves the array response and marks failed group lookups (%s)', async (committeeLookupFailed) => {
    const mailingLists = [{ uid: LIST_ID }];
    const res = buildRes();
    const next = vi.fn();
    mocks.getMyMailingLists.mockResolvedValue({ mailingLists, committeeLookupFailed });

    await new MailingListController().getMyMailingLists(buildReq({}), res, next);

    expect(res.json).toHaveBeenCalledWith(mailingLists);
    expect(next).not.toHaveBeenCalled();
    if (committeeLookupFailed) {
      expect(res.setHeader).toHaveBeenCalledWith(MY_MAILING_LISTS_GROUP_LOOKUP_FAILED_HEADER, 'true');
    } else {
      expect(res.setHeader).not.toHaveBeenCalled();
    }
  });
});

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

  describe('getArtifacts', () => {
    it.each([
      ['a path-like id', '../145863'],
      ['a signed number', '-145863'],
      ['a non-id string', 'not-a-uuid'],
    ])('rejects %s as the mailing list id with a 400', async (_label, id) => {
      await controller.getArtifacts(buildReq({ id }), buildRes(), next as NextFunction);

      expect(lastError().statusCode).toBe(400);
      expect(mocks.getMailingListById).not.toHaveBeenCalled();
      expect(mocks.getMailingListDocuments).not.toHaveBeenCalled();
    });

    it('lists the documents of the list it read, for the numeric id a v1-synced list uses', async () => {
      const mailingList = { uid: '145863', group_id: 145863, writer: true };
      const documents = [{ id: 'groupsio_artifact:a1', name: 'Minutes' }];
      mocks.getMailingListById.mockResolvedValue(mailingList);
      mocks.getMailingListDocuments.mockResolvedValue(documents);
      const req = buildReq({ id: '145863' });
      const res = buildRes();

      await controller.getArtifacts(req, res, next as NextFunction);

      expect(next).not.toHaveBeenCalled();
      expect(mocks.getMailingListById).toHaveBeenCalledWith(req, '145863');
      expect(mocks.getMailingListDocuments).toHaveBeenCalledWith(req, mailingList);
      expect(res.json).toHaveBeenCalledWith(documents);
    });

    it('forwards the error and fetches no documents when the list cannot be read', async () => {
      const error = new Error('not found');
      mocks.getMailingListById.mockRejectedValue(error);

      await controller.getArtifacts(buildReq({ id: LIST_ID }), buildRes(), next as NextFunction);

      expect(next).toHaveBeenCalledWith(error);
      expect(mocks.getMailingListDocuments).not.toHaveBeenCalled();
    });
  });
});

describe('MailingListController ETag and If-Match', () => {
  const controller = new MailingListController();
  let next: ReturnType<typeof vi.fn>;

  const etagReq = (params: Record<string, string>, opts: { query?: Record<string, string>; ifMatch?: string; body?: unknown } = {}): Request =>
    ({
      params,
      body: opts.body ?? {},
      query: opts.query ?? {},
      path: '/mailing-lists/x',
      get: vi.fn((name: string) => (name.toLowerCase() === 'if-match' ? opts.ifMatch : undefined)),
    }) as unknown as Request;

  const etagRes = (): Response & { set: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> } => {
    const res = { set: vi.fn(), json: vi.fn(), status: vi.fn() };
    res.status.mockReturnValue(res);
    return res as unknown as Response & { set: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    next = vi.fn();
  });

  describe('getMailingListById', () => {
    it('reads no ETag and sets no ETag header unless include_etag=true', async () => {
      mocks.getMailingListById.mockResolvedValue({ uid: LIST_ID });
      const res = etagRes();

      await controller.getMailingListById(etagReq({ id: LIST_ID }), res, next as NextFunction);

      expect(mocks.getMailingListById).toHaveBeenCalledWith(expect.anything(), LIST_ID, undefined);
      expect(res.set).not.toHaveBeenCalled();
    });

    it('returns the ETag with no-store when include_etag=true', async () => {
      mocks.getMailingListById.mockImplementation(async (_req: unknown, _id: string, options?: { onEtag?: (etag: string) => void }) => {
        options?.onEtag?.('0');
        return { uid: LIST_ID };
      });
      const res = etagRes();

      await controller.getMailingListById(etagReq({ id: LIST_ID }, { query: { include_etag: 'true' } }), res, next as NextFunction);

      expect(res.set).toHaveBeenCalledWith('ETag', '0');
      expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(res.json).toHaveBeenCalledWith({ uid: LIST_ID });
    });

    it('rejects an invalid id with a 400 before any read when include_etag=true', async () => {
      await controller.getMailingListById(etagReq({ id: '../x' }, { query: { include_etag: 'true' } }), etagRes(), next as NextFunction);

      expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400 });
      expect(mocks.getMailingListById).not.toHaveBeenCalled();
    });

    it('sets no header when upstream sent no ETag', async () => {
      mocks.getMailingListById.mockResolvedValue({ uid: LIST_ID });
      const res = etagRes();

      await controller.getMailingListById(etagReq({ id: LIST_ID }, { query: { include_etag: 'true' } }), res, next as NextFunction);

      expect(res.set).not.toHaveBeenCalled();
    });
  });

  describe('getMemberById', () => {
    it('returns the member ETag with no-store', async () => {
      mocks.getMemberById.mockImplementation(async (_req: unknown, _id: string, _memberId: string, options?: { onEtag?: (etag: string) => void }) => {
        options?.onEtag?.('3');
        return { uid: 'member-1' };
      });
      const res = etagRes();

      await controller.getMemberById(etagReq({ id: LIST_ID, memberId: 'member-1' }), res, next as NextFunction);

      expect(res.set).toHaveBeenCalledWith('ETag', '3');
      expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });
  });

  describe('updates forward the caller If-Match', () => {
    it('forwards it on the mailing list update, 0 included', async () => {
      mocks.updateMailingList.mockResolvedValue({ uid: LIST_ID });
      const req = etagReq({ id: LIST_ID }, { ifMatch: '0', body: { description: 'D' } });

      await controller.updateMailingList(req, etagRes(), next as NextFunction);

      expect(mocks.updateMailingList).toHaveBeenCalledWith(req, LIST_ID, { description: 'D' }, '0');
    });

    it('forwards nothing on the mailing list update when the caller sent no If-Match', async () => {
      mocks.updateMailingList.mockResolvedValue({ uid: LIST_ID });
      const req = etagReq({ id: LIST_ID }, { body: { description: 'D' } });

      await controller.updateMailingList(req, etagRes(), next as NextFunction);

      expect(mocks.updateMailingList).toHaveBeenCalledWith(req, LIST_ID, { description: 'D' }, undefined);
    });

    it('forwards it on the member update', async () => {
      mocks.updateMember.mockResolvedValue({ uid: 'member-1' });
      const req = etagReq({ id: LIST_ID, memberId: 'member-1' }, { ifMatch: '5', body: { name: 'N' } });

      await controller.updateMember(req, etagRes(), next as NextFunction);

      expect(mocks.updateMember).toHaveBeenCalledWith(req, LIST_ID, 'member-1', { name: 'N' }, '5');
    });
  });
});
