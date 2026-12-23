// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The real validation helper's import graph pulls in partially compiled Angular; load the JIT compiler for it.
import '@angular/compiler';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Hoisted mocks. stripHostKey is kept as a spy so we can assert every list item is sanitized;
// its real behaviour (deleting host_key) is covered in meeting.helper.spec.ts.
const { stripHostKeyMock, getStringQueryParamMock, getEffectiveEmailMock, getUsernameFromAuthMock, userSvc } = vi.hoisted(() => ({
  stripHostKeyMock: vi.fn(),
  getStringQueryParamMock: vi.fn(() => undefined),
  getEffectiveEmailMock: vi.fn((): string | null => 'user@example.com'),
  getUsernameFromAuthMock: vi.fn((): Promise<string | null> => Promise.resolve('testuser')),
  userSvc: {
    getUserMeetings: vi.fn(),
    getUserPastMeetings: vi.fn(),
    getUserLatestPastMeetings: vi.fn(),
    getPendingActions: vi.fn(),
  },
}));

vi.mock('../helpers/meeting.helper', () => ({ stripHostKey: stripHostKeyMock }));
vi.mock('../helpers/validation.helper', async () => {
  const { ServiceValidationError } = await import('../errors');
  return {
    getStringQueryParam: getStringQueryParamMock,
    // Real regex-based check (mirrors formation.controller.spec.ts) so validation-bypass
    // behavior is actually exercised for foundation_uid handling.
    validateFoundationUidParameter: vi.fn((value: unknown, req: any, next: (err: unknown) => void, options: { operation: string }) => {
      if (value === undefined) {
        return true;
      }
      if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
        next(
          new ServiceValidationError(
            [{ field: 'foundation_uid', message: 'foundation_uid must be a valid project uid', code: 'VALIDATION_ERROR' }],
            'Validation failed',
            { operation: options.operation, path: req.path }
          )
        );
        return false;
      }
      return true;
    }),
  };
});
vi.mock('../services/user.service', () => ({
  UserService: vi.fn(function () {
    return userSvc;
  }),
}));
vi.mock('../utils/auth-helper', () => ({
  getEffectiveEmail: getEffectiveEmailMock,
  getUsernameFromAuth: getUsernameFromAuthMock,
  stripAuthPrefix: (value: string) => value.replace(/^auth0\|/, ''),
  // Composed from the mocks above (0-arity vi.fns) so per-test identity control is unchanged.
  resolveUserIdentity: async () => {
    const raw = await getUsernameFromAuthMock();
    return { email: getEffectiveEmailMock(), username: raw ? raw.replace(/^auth0\|/, '') : raw };
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { UserController } from './user.controller';

function buildRes() {
  return { json: vi.fn(), set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis() } as any;
}

const req = { query: {}, path: '/api/user/meetings', log: {} } as any;

describe('UserController — host_key stripping on list endpoints', () => {
  let controller: UserController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new UserController();
    getEffectiveEmailMock.mockReturnValue('user@example.com');
  });

  it('strips host_key from every meeting in getUserMeetings', async () => {
    const meetings = [
      { id: 'm1', host_key: 'a' },
      { id: 'm2', host_key: 'b' },
    ];
    userSvc.getUserMeetings.mockResolvedValue(meetings);
    const res = buildRes();
    const next = vi.fn();

    await controller.getUserMeetings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(stripHostKeyMock).toHaveBeenCalledTimes(2);
    expect(stripHostKeyMock).toHaveBeenCalledWith(meetings[0]);
    expect(stripHostKeyMock).toHaveBeenCalledWith(meetings[1]);
    expect(res.json).toHaveBeenCalledWith(meetings);
  });

  it('strips host_key from every meeting in getUserPastMeetings', async () => {
    const meetings = [{ id: 'pm1', host_key: 'a' }];
    userSvc.getUserPastMeetings.mockResolvedValue(meetings);
    const res = buildRes();
    const next = vi.fn();

    await controller.getUserPastMeetings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(stripHostKeyMock).toHaveBeenCalledTimes(1);
    expect(stripHostKeyMock).toHaveBeenCalledWith(meetings[0]);
    expect(res.json).toHaveBeenCalledWith(meetings);
  });

  it('strips host_key from every meeting in getUserLatestPastMeetings', async () => {
    const meetings = [{ id: 'lpm1', host_key: 'a' }];
    userSvc.getUserLatestPastMeetings.mockResolvedValue(meetings);
    const res = buildRes();
    const next = vi.fn();

    await controller.getUserLatestPastMeetings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(stripHostKeyMock).toHaveBeenCalledTimes(1);
    expect(stripHostKeyMock).toHaveBeenCalledWith(meetings[0]);
    expect(res.json).toHaveBeenCalledWith(meetings);
  });
});

describe('UserController.getUserLatestPastMeetings include', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    userSvc.getUserLatestPastMeetings.mockResolvedValue([]);
  });
  afterEach(() => getStringQueryParamMock.mockImplementation(() => undefined));

  it.each([
    ['artifacts,attendance', { includeArtifacts: true, includeAttendance: true, email: 'user@example.com' }],
    [undefined, { includeArtifacts: false, includeAttendance: false, email: 'user@example.com' }],
  ])('passes include=%s through to the service', async (include, options) => {
    const latestReq = { query: {}, path: '/api/user/latest-past-meetings', log: {} } as any;
    getStringQueryParamMock.mockImplementation(((_req: unknown, name: string) => (name === 'include' ? include : undefined)) as never);

    await new UserController().getUserLatestPastMeetings(latestReq, buildRes(), vi.fn());

    expect(userSvc.getUserLatestPastMeetings).toHaveBeenCalledWith(latestReq, undefined, undefined, options);
  });
});

describe('UserController.getPendingActions identity gate (GH-2987)', () => {
  let controller: UserController;

  const pendingReq = () => ({ query: {}, path: '/api/user/pending-actions', log: {} }) as any;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new UserController();
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    getUsernameFromAuthMock.mockResolvedValue('testuser');
    userSvc.getPendingActions.mockResolvedValue([]);
  });

  it('proceeds with a username-only identity (no email in the auth context)', async () => {
    getEffectiveEmailMock.mockReturnValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.getPendingActions(pendingReq(), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(userSvc.getPendingActions).toHaveBeenCalledWith(expect.anything(), undefined, null, undefined, undefined);
    expect(res.json).toHaveBeenCalledWith([]);
  });

  it('rejects via next() when neither email nor username can be resolved', async () => {
    getEffectiveEmailMock.mockReturnValue(null);
    getUsernameFromAuthMock.mockResolvedValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.getPendingActions(pendingReq(), res, next);

    expect(userSvc.getPendingActions).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
  });
});

describe('UserController — foundation_uid validation on meeting list endpoints (PR #2436)', () => {
  let controller: UserController;

  function buildQueryReq(query: Record<string, unknown> = {}): any {
    return { query, path: '/api/user/meetings', log: {} };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new UserController();
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    userSvc.getUserMeetings.mockResolvedValue([]);
    userSvc.getUserPastMeetings.mockResolvedValue([]);
    userSvc.getUserLatestPastMeetings.mockResolvedValue([]);
  });

  const cases: {
    name: string;
    invoke: (controller: UserController, req: any, res: any, next: any) => Promise<void>;
    serviceMock: () => ReturnType<typeof vi.fn>;
  }[] = [
    { name: 'getUserMeetings', invoke: (c, req, res, next) => c.getUserMeetings(req, res, next), serviceMock: () => userSvc.getUserMeetings },
    {
      name: 'getUserPastMeetings',
      invoke: (c, req, res, next) => c.getUserPastMeetings(req, res, next),
      serviceMock: () => userSvc.getUserPastMeetings,
    },
    {
      name: 'getUserLatestPastMeetings',
      invoke: (c, req, res, next) => c.getUserLatestPastMeetings(req, res, next),
      serviceMock: () => userSvc.getUserLatestPastMeetings,
    },
  ];

  for (const { name, invoke, serviceMock } of cases) {
    it(`${name} forwards a valid foundation_uid to the service`, async () => {
      const next = vi.fn();

      await invoke(controller, buildQueryReq({ foundation_uid: 'aaif-uid-1' }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(serviceMock()).toHaveBeenCalled();
    });

    it(`${name} rejects a malformed foundation_uid via next() instead of forwarding to the service`, async () => {
      const next = vi.fn();

      await invoke(controller, buildQueryReq({ foundation_uid: 'has a space' }), buildRes(), next);

      expect(serviceMock()).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
    });

    it(`${name} rejects a non-string foundation_uid (e.g. a repeated query param) via next()`, async () => {
      const next = vi.fn();

      await invoke(controller, buildQueryReq({ foundation_uid: ['a', 'b'] }), buildRes(), next);

      expect(serviceMock()).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
    });
  }
});

describe('UserController.getUserPastMeetings include param', () => {
  let controller: UserController;

  beforeEach(async () => {
    vi.clearAllMocks();
    controller = new UserController();
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    userSvc.getUserPastMeetings.mockResolvedValue([]);
    const actual = await vi.importActual<typeof import('../helpers/validation.helper')>('../helpers/validation.helper');
    getStringQueryParamMock.mockImplementation(actual.getStringQueryParam as never);
  });

  it.each([
    [{ include: 'artifacts' }, true, false],
    [{ include: 'artifacts,attendance' }, true, true],
    [{ include: 'attendance' }, false, true],
    [{ include: 'everything' }, false, false],
    [{ include: ['artifacts', 'artifacts'] }, false, false],
    [{}, false, false],
  ])('passes the include flags for query %j as artifacts=%s attendance=%s', async (query, includeArtifacts, includeAttendance) => {
    const next = vi.fn();

    await controller.getUserPastMeetings({ query, path: '/api/user/past-meetings', log: {} } as any, buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(userSvc.getUserPastMeetings).toHaveBeenCalledWith(expect.anything(), 'user@example.com', undefined, undefined, {
      includeArtifacts,
      includeAttendance,
    });
  });
});

describe('UserController.getUserMeetings include param', () => {
  let controller: UserController;

  beforeEach(async () => {
    vi.clearAllMocks();
    controller = new UserController();
    userSvc.getUserMeetings.mockResolvedValue([]);
    const actual = await vi.importActual<typeof import('../helpers/validation.helper')>('../helpers/validation.helper');
    getStringQueryParamMock.mockImplementation(actual.getStringQueryParam as never);
  });

  it.each([
    [{ include: 'attendance' }, true],
    [{ include: 'artifacts,attendance' }, true],
    [{ include: 'everything' }, false],
    [{}, false],
  ])('passes includeAttendance for query %j as %s', async (query, includeAttendance) => {
    const next = vi.fn();

    await controller.getUserMeetings({ query, path: '/api/user/meetings', log: {} } as any, buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(userSvc.getUserMeetings).toHaveBeenCalledWith(expect.anything(), undefined, undefined, { includeAttendance });
  });
});
