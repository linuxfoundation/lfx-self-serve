// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// UserService's import graph transitively pulls in @angular/common (partially compiled); load the
// JIT compiler so those injectables resolve under vitest (mirrors auth.middleware.spec.ts).
import '@angular/compiler';

import {
  PERSONAL_INFORMATION_FIELD_LIMITS,
  PROFILE_VISIBILITY_DEFAULTS,
  VISIBILITY_PREFERENCE_APP_NAME,
  VISIBILITY_PREFERENCE_NAME,
} from '@lfx-one/shared/constants';
import {
  ApiGatewayUserProfile,
  Meeting,
  MeetingRegistrant,
  MeetingRsvp,
  PastMeeting,
  ProfileVisibilitySections,
  ProfileVisibilityUpdateRequest,
  QueryServiceResponse,
  UserMetadata,
  UserServicePreference,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { proxyRequest, getMyPendingInvitations, getManagedPendingApplications, getUsernameFromAuth, getMyFormationWork, isImpersonating, getEffectiveEmail } =
  vi.hoisted(() => ({
    proxyRequest: vi.fn(),
    getMyPendingInvitations: vi.fn(),
    getManagedPendingApplications: vi.fn(),
    getUsernameFromAuth: vi.fn(),
    getMyFormationWork: vi.fn(),
    isImpersonating: vi.fn(() => false),
    getEffectiveEmail: vi.fn(),
  }));

// Stub the constructor collaborators (NATS, Snowflake, etc.) so `new UserService()` is cheap and
// side-effect-free — validateUserMetadata is pure and synchronous and touches none of them.
vi.mock('./nats.service', () => ({ NatsService: vi.fn() }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: vi.fn(() => ({})) } }));
vi.mock('./meeting.service', () => ({ MeetingService: vi.fn() }));
vi.mock('./project.service', () => ({ ProjectService: vi.fn() }));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./access-check.service', () => ({ AccessCheckService: vi.fn() }));
vi.mock('./committee.service', () => ({
  CommitteeService: class {
    public getMyPendingInvitations = getMyPendingInvitations;
    public getManagedPendingApplications = getManagedPendingApplications;
  },
}));
vi.mock('./formation.service', () => ({
  formationService: { getMyFormationWork },
}));
vi.mock('../utils/auth-helper', () => ({
  getUsernameFromAuth,
  getEffectiveEmail,
  getRawEffectiveEmail: vi.fn(),
  getEffectiveUsername: vi.fn(() => null),
  stripAuthPrefix: (value: string) => value,
  isImpersonating,
  // Composed from the mocks above (stripAuthPrefix is the identity here) so per-test identity
  // control is unchanged for the real survey/vote response helpers running under this suite.
  resolveUserIdentity: async (req: Request) => ({ email: getEffectiveEmail(req), username: await getUsernameFromAuth(req) }),
}));
vi.mock('./logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));
vi.mock('../helpers/gateway-fetch.helper', () => ({ gatewayFetch: vi.fn() }));
vi.mock('../helpers/api-gateway.helper', () => ({ getUserServiceBaseUrl: vi.fn(() => 'https://gw.test/user-service/v1') }));

import { MicroserviceError } from '../errors';
import { getUserServiceBaseUrl } from '../helpers/api-gateway.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { logger } from './logger.service';
import { UserService } from './user.service';

describe('UserService.validateUserMetadata', () => {
  let service: UserService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UserService();
  });

  it.each([
    ['phone_number', '+1 (555) 123-4567'],
    ['postal_code', 'SW1A 1AA'],
    ['postal_code', '12345-6789'],
  ])('accepts supported %s format %s', (field, value) => {
    expect(service.validateUserMetadata({ [field]: value } as UserMetadata)).toBe(true);
  });

  it.each([
    ['phone_number', '555-1234 ext 9', 'Invalid phone number format'],
    ['postal_code', '123@45', 'Invalid postal code format'],
  ])('rejects invalid %s format before saving', (field, value, message) => {
    expect(() => service.validateUserMetadata({ [field]: value } as UserMetadata)).toThrow(message);
  });

  // The caps mirror both profile editors' validators (PERSONAL_INFORMATION_FIELD_LIMITS), so a client that
  // skips them, e.g. a stale Flow C stash replay, can't save more than the editors allow.
  describe('text field length caps', () => {
    // Digits pass the phone and postal-code format checks, so only the length is under test.
    it.each(Object.entries(PERSONAL_INFORMATION_FIELD_LIMITS))('accepts %s at its %i-character limit', (field, limit) => {
      expect(service.validateUserMetadata({ [field]: '1'.repeat(limit) } as UserMetadata)).toBe(true);
    });

    describe.each(Object.entries(PERSONAL_INFORMATION_FIELD_LIMITS))('%s runtime type', (field, limit) => {
      it.each([[], ['1'.repeat(limit + 1)], 123, {}, false])('rejects non-string input %j', (value) => {
        expect(() => service.validateUserMetadata({ [field]: value } as unknown as UserMetadata)).toThrow('Profile text fields must be strings');
      });

      it.each([undefined, null, ''])('accepts optional empty input %j', (value) => {
        expect(service.validateUserMetadata({ [field]: value } as unknown as UserMetadata)).toBe(true);
      });
    });

    it.each([
      ['given_name', /First name is too long/],
      ['family_name', /Last name is too long/],
      ['country', /Country name is too long/],
      ['state_province', /State\/Province name is too long/],
      ['city', /City name is too long/],
      ['address', /Address is too long/],
      ['postal_code', /Postal code is too long/],
      ['phone_number', /Phone number is too long/],
      ['organization', /Company name is too long/],
      ['job_title', /Job title is too long/],
    ] as const)('rejects %s one character over its limit', (field, message) => {
      const value = '1'.repeat(PERSONAL_INFORMATION_FIELD_LIMITS[field] + 1);
      expect(() => service.validateUserMetadata({ [field]: value } as UserMetadata)).toThrow(message);
    });
  });

  describe('bio length cap (code points, not UTF-16 units)', () => {
    it('accepts a bio at the 2000-code-point limit', () => {
      expect(service.validateUserMetadata({ bio: 'a'.repeat(2000) } as UserMetadata)).toBe(true);
    });

    it('rejects a bio one code point over the limit', () => {
      expect(() => service.validateUserMetadata({ bio: 'a'.repeat(2001) } as UserMetadata)).toThrow(/Bio is too long/);
    });

    it('accepts 2000 emoji (String.length 4000) — the code-point cap matches the auth-service rune cap', () => {
      const bio = '😀'.repeat(2000);
      expect(bio.length).toBe(4000);
      expect(service.validateUserMetadata({ bio } as UserMetadata)).toBe(true);
    });

    it('rejects 2001 emoji, counting code points rather than UTF-16 units', () => {
      expect(() => service.validateUserMetadata({ bio: '😀'.repeat(2001) } as UserMetadata)).toThrow(/Bio is too long/);
    });

    it('accepts an empty bio (optional field)', () => {
      expect(service.validateUserMetadata({ bio: '' } as UserMetadata)).toBe(true);
    });

    it('accepts metadata without a bio', () => {
      expect(service.validateUserMetadata({} as UserMetadata)).toBe(true);
    });

    it('rejects a non-string bio (e.g. an array from an untyped req.body) with a clear message', () => {
      expect(() => service.validateUserMetadata({ bio: ['a', 'b'] } as unknown as UserMetadata)).toThrow('Bio must be a string');
    });

    it('rejects a numeric bio rather than throwing a raw "not iterable" TypeError', () => {
      expect(() => service.validateUserMetadata({ bio: 42 } as unknown as UserMetadata)).toThrow('Bio must be a string');
    });
  });
});

// Exercises the private visibility helpers through their public callers (per the public-interface
// convention): getApiGatewayProfile is spied; preference reads/writes go through mocked gatewayFetch.
describe('UserService profile visibility', () => {
  const req = { apiGatewayToken: 'gw-token' } as unknown as Request;
  // Untyped mock handle — gatewayFetch is generic, so a precise Mock type fights the return inference.
  const gw = gatewayFetch as unknown as ReturnType<typeof vi.fn>;

  let service: UserService;

  // Minimal API-gateway profile double; only ID / IsPublic / Account.ID are read downstream.
  function mockProfile(overrides: { ID?: string | null; IsPublic?: boolean } = {}): void {
    const profile = { ID: 'sfid-1', IsPublic: false, Account: { ID: 'acct-1' }, ...overrides };
    vi.spyOn(service, 'getApiGatewayProfile').mockResolvedValue(profile as unknown as ApiGatewayUserProfile);
  }

  // A stored `visibility` preference row. Name/AppName MUST match the constants or
  // fetchVisibilityPreference's defensive find() won't select it (treated as "no preference").
  function pref(value: string | undefined, id = 'pref-1'): UserServicePreference {
    return {
      ID: id,
      AppName: VISIBILITY_PREFERENCE_APP_NAME,
      Name: VISIBILITY_PREFERENCE_NAME,
      Type: 'json',
      System: false,
      Value: value,
    } as UserServicePreference;
  }

  // Route the gateway mock: preference reads return `existing` (or an empty list), POSTs create,
  // everything else (PATCH /me, PATCH preferences) resolves. Tests override for race/error paths.
  function routeGateway(existing: UserServicePreference | null): void {
    gw.mockImplementation(async (_req, url, options) => {
      const method = options.method ?? 'GET';
      if (method === 'GET' && url.includes('/preferences')) {
        return { Data: existing ? [existing] : [] };
      }
      if (method === 'POST' && url.includes('/preferences')) {
        return { ID: 'created-id' };
      }
      return null;
    });
  }

  // The section map the service serialized into the preference write (POST or PATCH).
  function persistedSections(): ProfileVisibilitySections {
    const call = gw.mock.calls.find((c) => (c[2].method === 'POST' || c[2].method === 'PATCH') && c[1].includes('/preferences'));
    if (!call) {
      throw new Error('no preference write call was captured');
    }
    return JSON.parse((call[2].body as { Value: string }).Value);
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    gw.mockReset();
    isImpersonating.mockReset().mockReturnValue(false);
    service = new UserService();
  });

  describe('getProfileVisibility → parseVisibilitySections', () => {
    it('fails closed to all-false defaults when no preference is stored', async () => {
      mockProfile({ IsPublic: false });
      routeGateway(null);

      const result = await service.getProfileVisibility(req);

      expect(result.sections).toEqual({ ...PROFILE_VISIBILITY_DEFAULTS });
      expect(result.preferenceId).toBeNull();
      expect(result.isPublic).toBe(false);
    });

    it('fails closed to defaults when the stored value is malformed JSON', async () => {
      mockProfile();
      routeGateway(pref('{ not valid json'));

      const result = await service.getProfileVisibility(req);

      expect(result.sections).toEqual({ ...PROFILE_VISIBILITY_DEFAULTS });
    });

    it('merges stored booleans over defaults, ignoring unknown keys and non-boolean values', async () => {
      mockProfile({ IsPublic: true });
      // personalInfo is a non-boolean (must stay its default false) and unknownKey is not a known
      // section (must be dropped); only the strict-boolean known keys are applied.
      routeGateway(pref(JSON.stringify({ basic: true, personalInfo: 'yes', skills: true, unknownKey: true })));

      const result = await service.getProfileVisibility(req);

      expect(result.sections).toEqual({ ...PROFILE_VISIBILITY_DEFAULTS, basic: true, skills: true });
      expect(result.isPublic).toBe(true);
      expect(result.preferenceId).toBe('pref-1');
    });
  });

  describe('Salesforce ID guard', () => {
    // Both public methods fail fast with a 502 when the gateway profile lacks an ID, rather than
    // issuing preference calls against an undefined sfid.
    it('rejects getProfileVisibility with 502 when the gateway profile has no ID', async () => {
      mockProfile({ ID: null });

      await expect(service.getProfileVisibility(req)).rejects.toMatchObject({ statusCode: 502 });
    });

    it('rejects updateProfileVisibility with 502 when the gateway profile has no ID', async () => {
      mockProfile({ ID: null });

      await expect(
        service.updateProfileVisibility(req, { isPublic: true, sections: { basic: true } } as unknown as ProfileVisibilityUpdateRequest)
      ).rejects.toMatchObject({ statusCode: 502 });
    });
  });

  // #2400 review: the impersonator's req.apiGatewayToken must never resolve the target's profile
  // or preference — getProfileVisibility (the only read left open during impersonation) has to swap
  // in the target's bearer token, the same override enrollment.service.ts uses.
  describe('getProfileVisibility token resolution during impersonation', () => {
    it('resolves the profile and preference with the target bearer token while impersonating', async () => {
      const impersonatedReq = { apiGatewayToken: 'impersonator-gw-token', bearerToken: 'target-bearer-token' } as unknown as Request;
      isImpersonating.mockReturnValue(true);
      mockProfile({ IsPublic: true });
      routeGateway(pref(JSON.stringify({ basic: true })));

      await service.getProfileVisibility(impersonatedReq);

      expect(service.getApiGatewayProfile).toHaveBeenCalledWith(impersonatedReq, 'target-bearer-token');
      const prefFetchCall = gw.mock.calls.find((c) => (c[2].method ?? 'GET') === 'GET' && (c[1] as string).includes('/preferences'));
      expect(prefFetchCall?.[2].bearerToken).toBe('target-bearer-token');
    });

    it('leaves the default apiGatewayToken in place when not impersonating', async () => {
      mockProfile();
      routeGateway(null);

      await service.getProfileVisibility(req);

      expect(service.getApiGatewayProfile).toHaveBeenCalledWith(req, undefined);
    });
  });

  describe('updateProfileVisibility → sanitizeVisibilitySections', () => {
    it('coerces non-boolean values to false and drops unknown keys before persisting', async () => {
      mockProfile({ IsPublic: true }); // flag unchanged → only the preference is written
      routeGateway(pref(undefined));

      const result = await service.updateProfileVisibility(req, {
        isPublic: true,
        sections: { basic: true, personalInfo: 'yes', skills: true, unknownKey: true },
      } as unknown as ProfileVisibilityUpdateRequest);

      const expected = { ...PROFILE_VISIBILITY_DEFAULTS, basic: true, skills: true };
      expect(persistedSections()).toEqual(expected);
      expect(result.sections).toEqual(expected);
    });

    it('persists all-false defaults when the request omits sections', async () => {
      mockProfile({ IsPublic: true });
      routeGateway(pref(undefined));

      await service.updateProfileVisibility(req, { isPublic: false } as ProfileVisibilityUpdateRequest);

      expect(persistedSections()).toEqual({ ...PROFILE_VISIBILITY_DEFAULTS });
    });
  });

  describe('updateProfileVisibility → upsertVisibilityPreference', () => {
    const body = { isPublic: true, sections: { basic: true } } as unknown as ProfileVisibilityUpdateRequest;

    it('PATCHes the existing preference (no POST) and returns its id', async () => {
      mockProfile({ IsPublic: true });
      routeGateway(pref(undefined, 'existing-id'));

      const result = await service.updateProfileVisibility(req, body);

      expect(result.preferenceId).toBe('existing-id');
      expect(gw.mock.calls.some((c) => c[2].method === 'POST')).toBe(false);
      expect(gw.mock.calls.some((c) => c[2].method === 'PATCH' && c[1].includes('/preferences/existing-id'))).toBe(true);
    });

    it('POSTs a new preference when none exists and returns the created id', async () => {
      mockProfile({ IsPublic: true });
      routeGateway(null);

      const result = await service.updateProfileVisibility(req, body);

      expect(result.preferenceId).toBe('created-id');
      expect(gw.mock.calls.some((c) => c[2].method === 'POST' && c[1].endsWith('/preferences'))).toBe(true);
    });

    it('falls back to fetch + PATCH when the POST races into a 409', async () => {
      mockProfile({ IsPublic: true });
      const existing = pref(undefined, 'raced-id');
      let prefGets = 0;
      gw.mockImplementation(async (_req, url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET' && url.includes('/preferences')) {
          prefGets += 1;
          // First read (applySections) sees nothing; the post-409 refetch finds the racing row.
          return { Data: prefGets === 1 ? [] : [existing] };
        }
        if (method === 'POST' && url.includes('/preferences')) {
          throw new MicroserviceError('already exists', 409, 'CONFLICT', { operation: 'update_profile_visibility', service: 'user_service' });
        }
        return null;
      });

      const result = await service.updateProfileVisibility(req, body);

      expect(result.preferenceId).toBe('raced-id');
      expect(prefGets).toBe(2);
      expect(gw.mock.calls.some((c) => c[2].method === 'PATCH' && c[1].includes('/preferences/raced-id'))).toBe(true);
    });

    it('rethrows a non-409 POST failure instead of retrying', async () => {
      mockProfile({ IsPublic: true });
      gw.mockImplementation(async (_req, url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET' && url.includes('/preferences')) {
          return { Data: [] };
        }
        if (method === 'POST' && url.includes('/preferences')) {
          throw new MicroserviceError('boom', 500, 'CREATE_FAILED', { operation: 'update_profile_visibility', service: 'user_service' });
        }
        return null;
      });

      await expect(service.updateProfileVisibility(req, body)).rejects.toMatchObject({ statusCode: 500 });
    });

    it('omits Name and AppName from the PATCH body to avoid upstream duplicate-name 409 (lfx-self-serve-ops#2459)', async () => {
      mockProfile({ IsPublic: true });
      routeGateway(pref(undefined, 'existing-id'));

      await service.updateProfileVisibility(req, body);

      const patchCall = gw.mock.calls.find((c) => c[2].method === 'PATCH' && c[1].includes('/preferences/existing-id'));
      expect(patchCall).toBeDefined();
      const patchBody = patchCall![2].body;
      expect(patchBody).not.toHaveProperty('Name');
      expect(patchBody).not.toHaveProperty('AppName');
      expect(patchBody).toHaveProperty('Value');
      expect(patchBody).toHaveProperty('Type', 'json');
    });
  });

  describe('duplicate visibility preference self-healing (lfx-self-serve-ops#2459)', () => {
    const body = { isPublic: true, sections: { basic: true } } as unknown as ProfileVisibilityUpdateRequest;

    it('deletes duplicate rows and keeps the lowest-ID survivor on the write path', async () => {
      mockProfile({ IsPublic: true });
      const dup1 = pref(JSON.stringify({ basic: true }), 'aaa-keep');
      const dup2 = pref(JSON.stringify({ basic: false }), 'zzz-dup');
      gw.mockImplementation(async (_req, url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET' && url.includes('/preferences')) {
          return { Data: [dup1, dup2] };
        }
        if (method === 'DELETE' && url.includes('/preferences/zzz-dup')) {
          return null;
        }
        return method === 'POST' ? { ID: 'created-id' } : null;
      });

      const result = await service.updateProfileVisibility(req, body);

      expect(result.preferenceId).toBe('aaa-keep');
      expect(gw.mock.calls.some((c) => c[2].method === 'DELETE' && c[1].includes('/preferences/zzz-dup'))).toBe(true);
      expect(gw.mock.calls.some((c) => c[2].method === 'DELETE' && c[1].includes('/preferences/aaa-keep'))).toBe(false);
    });

    it('picks the same survivor regardless of response order (stable by ID)', async () => {
      mockProfile({ IsPublic: true });
      const dup1 = pref(JSON.stringify({ basic: false }), 'zzz-later');
      const dup2 = pref(JSON.stringify({ basic: true }), 'aaa-first');
      gw.mockImplementation(async (_req, url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET' && url.includes('/preferences')) {
          return { Data: [dup1, dup2] };
        }
        if (method === 'DELETE') {
          return null;
        }
        return method === 'POST' ? { ID: 'created-id' } : null;
      });

      const result = await service.updateProfileVisibility(req, body);

      expect(result.preferenceId).toBe('aaa-first');
      expect(gw.mock.calls.some((c) => c[2].method === 'DELETE' && c[1].includes('/preferences/zzz-later'))).toBe(true);
      expect(gw.mock.calls.some((c) => c[2].method === 'DELETE' && c[1].includes('/preferences/aaa-first'))).toBe(false);
    });

    it('still returns the preference and logs warnings when duplicate deletion fails', async () => {
      mockProfile({ IsPublic: true });
      const dup1 = pref(JSON.stringify({ basic: true }), 'aaa-keep');
      const dup2 = pref(JSON.stringify({ basic: false }), 'zzz-dup');
      gw.mockImplementation(async (_req, url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET' && url.includes('/preferences')) {
          return { Data: [dup1, dup2] };
        }
        if (method === 'DELETE') {
          throw new MicroserviceError('forbidden', 403, 'DELETE_FAILED', { operation: 'delete_duplicate_visibility_preference', service: 'user_service' });
        }
        return null;
      });

      const result = await service.updateProfileVisibility(req, body);

      expect(result.preferenceId).toBe('aaa-keep');
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'delete_duplicate_visibility_preference',
        expect.stringContaining('Failed to delete'),
        expect.objectContaining({ duplicate_id: 'zzz-dup' })
      );
    });

    it('does NOT issue DELETEs on the read path during impersonation', async () => {
      const impersonatedReq = { apiGatewayToken: 'impersonator-gw-token', bearerToken: 'target-bearer-token' } as unknown as Request;
      isImpersonating.mockReturnValue(true);
      mockProfile({ IsPublic: true });
      const dup1 = pref(JSON.stringify({ basic: true }), 'aaa-keep');
      const dup2 = pref(JSON.stringify({ basic: false }), 'zzz-dup');
      gw.mockImplementation(async (_req, _url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET') {
          return { Data: [dup1, dup2] };
        }
        return null;
      });

      await service.getProfileVisibility(impersonatedReq);

      expect(gw.mock.calls.some((c) => c[2].method === 'DELETE')).toBe(false);
    });
  });

  describe('updateProfileVisibility write ordering', () => {
    // Records the order of upstream writes so we can assert the partial-failure ordering guards.
    // Preference reads return empty and are not recorded — only the two writes matter.
    function recordOrder(): string[] {
      const order: string[] = [];
      gw.mockImplementation(async (_req, url, options) => {
        const method = options.method ?? 'GET';
        if (method === 'GET' && url.includes('/preferences')) {
          return { Data: [] };
        }
        if (url.endsWith('/me')) {
          order.push('isPublic');
          return null;
        }
        order.push('sections');
        return method === 'POST' ? { ID: 'created-id' } : null;
      });
      return order;
    }

    it('persists sections before opening the IsPublic gate when becoming public', async () => {
      mockProfile({ IsPublic: false });
      const order = recordOrder();

      await service.updateProfileVisibility(req, { isPublic: true, sections: { basic: true } } as unknown as ProfileVisibilityUpdateRequest);

      expect(order).toEqual(['sections', 'isPublic']);
    });

    it('hides the profile (IsPublic) before persisting sections when becoming private', async () => {
      mockProfile({ IsPublic: true });
      const order = recordOrder();

      await service.updateProfileVisibility(req, { isPublic: false, sections: {} } as unknown as ProfileVisibilityUpdateRequest);

      expect(order).toEqual(['isPublic', 'sections']);
    });
  });

  describe('updateProfileVisibility IsPublic payload', () => {
    it('sends the next IsPublic and the profile AccountID in the /me PATCH when the flag changes', async () => {
      mockProfile({ IsPublic: false }); // Account.ID defaults to 'acct-1'
      routeGateway(null);

      await service.updateProfileVisibility(req, { isPublic: true, sections: { basic: true } } as unknown as ProfileVisibilityUpdateRequest);

      const meCall = gw.mock.calls.find((c) => c[2].method === 'PATCH' && c[1].endsWith('/me'));
      expect(meCall?.[2].body).toEqual({ IsPublic: true, AccountID: 'acct-1' });
    });
  });
});

// lfx-self-serve-ops#183: the v1 upsert must never break email verification — every failure mode
// (missing gateway token, upstream 4xx/5xx, transport throw) resolves false + WARN, never throws.
describe('UserService.syncVerifiedEmailToUserService', () => {
  const req = { apiGatewayToken: 'gw-token' } as unknown as Request;
  const gw = gatewayFetch as unknown as ReturnType<typeof vi.fn>;
  const baseUrl = getUserServiceBaseUrl as unknown as ReturnType<typeof vi.fn>;
  const warn = logger.warning as unknown as ReturnType<typeof vi.fn>;

  let service: UserService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UserService();
  });

  it('PATCHes the address as Active+IsVerified with a redacted response and returns true on success', async () => {
    gw.mockResolvedValue(null);

    const result = await service.syncVerifiedEmailToUserService(req, 'secondary@example.com');

    expect(result).toBe(true);
    expect(gw).toHaveBeenCalledWith(req, 'https://gw.test/user-service/v1/me/emails', {
      operation: 'sync_verified_email',
      service: 'user_service',
      errorMessage: 'Verified email sync failed',
      errorCode: 'EMAIL_SYNC_UPSERT_FAILED',
      method: 'PATCH',
      body: { Emails: [{ EmailAddress: 'secondary@example.com', IsVerified: true, Active: true }] },
      redactResponseBody: true,
    });
  });

  it('skips with a warning and returns false when the request carries no API Gateway token', async () => {
    const result = await service.syncVerifiedEmailToUserService({} as unknown as Request, 'secondary@example.com');

    expect(result).toBe(false);
    expect(gw).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });

  it.each([409, 500])('returns false with a warning when the upstream upsert fails (%i)', async (statusCode) => {
    gw.mockRejectedValue(new MicroserviceError('boom', statusCode, 'EMAIL_SYNC_UPSERT_FAILED', { operation: 'sync_verified_email', service: 'user_service' }));

    const result = await service.syncVerifiedEmailToUserService(req, 'secondary@example.com');

    expect(result).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  it('returns false with a warning when the fetch layer throws', async () => {
    gw.mockRejectedValue(new Error('socket hangup'));

    const result = await service.syncVerifiedEmailToUserService(req, 'secondary@example.com');

    expect(result).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  // Pins the never-throws contract against API_GW_AUDIENCE misconfiguration — getUserServiceBaseUrl
  // throws when the env var is unset, and every sibling method calls it outside any try.
  it('returns false with a warning when the gateway base URL cannot resolve (API_GW_AUDIENCE unset)', async () => {
    baseUrl.mockImplementationOnce(() => {
      throw new MicroserviceError('API_GW_AUDIENCE environment variable is not configured', 503, 'API_GATEWAY_MISCONFIGURED', {
        operation: 'sync_verified_email',
        service: 'user_service',
      });
    });

    const result = await service.syncVerifiedEmailToUserService(req, 'secondary@example.com');

    expect(result).toBe(false);
    expect(gw).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });
});

function queryPage<T>(items: T[]): QueryServiceResponse<T> {
  return { resources: items.map((data, index) => ({ id: `item:${index}`, data })) } as QueryServiceResponse<T>;
}

describe('UserService.getPendingActions RSVP gating (GH-1951)', () => {
  const req = {} as unknown as Request;
  const email = 'invitee@example.com';
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  let service: UserService;

  beforeEach(() => {
    proxyRequest.mockReset();
    getMyPendingInvitations.mockReset();
    getManagedPendingApplications.mockReset().mockResolvedValue([]);
    getUsernameFromAuth.mockReset();
    getMyFormationWork.mockReset();

    getMyPendingInvitations.mockResolvedValue([]);
    getUsernameFromAuth.mockResolvedValue('testuser');
    getMyFormationWork.mockResolvedValue({ formations: [], items: [], state: 'complete' });

    service = new UserService();
  });

  it('emits a Set RSVP action only for meetings whose indexed invite-response flag is true', async () => {
    // Indexed query-service docs carry `use_new_invite_email_address`, not the ITX field.
    // Leaving `is_invite_responses_enabled` unset proves getUserMeetings normalization is wired
    // into this path — without it both meetings would skip RSVP actions.
    const legacyMeeting: Partial<Meeting> = {
      id: 'legacy-meeting',
      title: 'Legacy Board',
      start_time: tomorrow,
      duration: 60,
      use_new_invite_email_address: false,
    };
    const trackedMeeting: Partial<Meeting> = {
      id: 'tracked-meeting',
      title: 'Tracked Board',
      start_time: tomorrow,
      duration: 60,
      use_new_invite_email_address: true,
    };
    const registrants: Partial<MeetingRegistrant>[] = [
      { uid: 'reg-legacy', meeting_id: 'legacy-meeting' },
      { uid: 'reg-tracked', meeting_id: 'tracked-meeting' },
    ];

    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      switch (params?.type) {
        case 'v1_meeting':
          return queryPage([legacyMeeting, trackedMeeting]);
        case 'v1_meeting_registrant':
          return queryPage(registrants);
        default:
          return queryPage([]);
      }
    });

    const actions = await service.getPendingActions(req, undefined, email, undefined);
    const rsvpActions = actions.filter((action) => action.type === 'RSVP');

    expect(rsvpActions).toHaveLength(1);
    expect(rsvpActions[0].meetingUid).toBe('tracked-meeting');
    expect(rsvpActions[0].buttonText).toBe('Set RSVP');
    expect(rsvpActions[0].text).toBe(trackedMeeting.title);
    expect(rsvpActions[0].date).toBeTruthy();
    expect(rsvpActions[0].startTime).toBe(new Date(tomorrow).toISOString());
    expect(actions.some((action) => action.type === 'Agenda')).toBe(false);
    expect(queriedTypes()).toEqual(expect.arrayContaining(['v1_meeting', 'v1_meeting_registrant', 'v1_meeting_rsvp']));
  });

  it('skips RSVP and registrant scans when every in-window meeting predates invite-response tracking', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting') {
        return queryPage([
          {
            id: 'legacy-meeting',
            title: 'Legacy Board',
            start_time: tomorrow,
            duration: 60,
            use_new_invite_email_address: false,
          } satisfies Partial<Meeting>,
        ]);
      }
      return queryPage([]);
    });

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.filter((action) => action.type === 'RSVP')).toHaveLength(0);
    expect(actions.some((action) => action.type === 'Agenda')).toBe(false);
    expect(queriedTypes()).not.toContain('v1_meeting_registrant');
    expect(queriedTypes()).not.toContain('v1_meeting_rsvp');
  });

  it('finds an RSVP the email/username lookup misses by its registrant_id, so no Set RSVP nag', async () => {
    // RSVP rows can carry a different email than the auth email and often a null username, so the
    // identity query returns nothing for them; the registrant_id is the reliable link.
    const trackedMeeting: Partial<Meeting> = {
      id: 'tracked-meeting',
      title: 'Tracked Board',
      start_time: tomorrow,
      duration: 60,
      use_new_invite_email_address: true,
    };
    const rsvp: Partial<MeetingRsvp> = {
      id: 'rsvp-1',
      meeting_id: 'tracked-meeting',
      registrant_id: 'reg-tracked',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-01-01T00:00:00Z',
    };

    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string; filters_or?: string[] }) => {
      switch (params?.type) {
        case 'v1_meeting':
          return queryPage([trackedMeeting]);
        case 'v1_meeting_registrant':
          return queryPage([{ uid: 'reg-tracked', meeting_id: 'tracked-meeting' }]);
        case 'v1_meeting_rsvp':
          return queryPage(params.filters_or?.includes('registrant_id:reg-tracked') ? [rsvp] : []);
        default:
          return queryPage([]);
      }
    });

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.filter((action) => action.type === 'RSVP')).toHaveLength(0);
  });
});

describe('UserService.attachViewerRsvps', () => {
  const req = {} as unknown as Request;
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const projectRows = (): Meeting[] =>
    [
      { id: 'meeting-1', start_time: tomorrow, duration: 60 },
      { id: 'meeting-2', start_time: tomorrow, duration: 60 },
    ] as unknown as Meeting[];

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset().mockResolvedValue('testuser');
    getEffectiveEmail.mockReset().mockReturnValue('viewer@example.com');
  });

  it('sets the viewer answer on registered rows and confirms empty values on the rest', async () => {
    const rsvp: Partial<MeetingRsvp> = { id: 'rsvp-1', meeting_id: 'meeting-1', registrant_id: 'reg-1', response_type: 'accepted', scope: 'all' };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting_registrant') return queryPage([{ uid: 'reg-1', meeting_id: 'meeting-1' }]);
      if (params?.type === 'v1_meeting_rsvp') return queryPage([rsvp]);
      return queryPage([]);
    });
    const rows = projectRows();

    await new UserService().attachViewerRsvps(req, rows, 'get_meetings');

    expect(rows.map((m) => [m.my_rsvp?.id ?? m.my_rsvp, m.my_registrant_ids, m.my_rsvps?.length])).toEqual([
      ['rsvp-1', ['reg-1'], 1],
      [null, [], 0],
    ]);
  });

  it('leaves the fields undefined and makes no request without a viewer identity', async () => {
    getUsernameFromAuth.mockResolvedValue(null);
    getEffectiveEmail.mockReturnValue(null);
    const rows = projectRows();

    await new UserService().attachViewerRsvps(req, rows, 'get_meetings');

    expect(proxyRequest).not.toHaveBeenCalled();
    expect(rows[0]).not.toHaveProperty('my_rsvp');
  });

  it('leaves the fields undefined when the lookup fails', async () => {
    proxyRequest.mockRejectedValue(new Error('upstream down'));
    const rows = projectRows();

    const committeeIds = await new UserService().attachViewerRsvps(req, rows, 'get_meetings');

    expect(committeeIds.size).toBe(0);
    expect(rows[0].my_rsvp).toBeUndefined();
    expect(rows[0].my_registrant_ids).toBeUndefined();
  });

  it('applies a lookup the caller started early without walking again', async () => {
    const service = new UserService();
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      queryPage(params?.type === 'v1_meeting_registrant' ? [{ uid: 'reg-1', meeting_id: 'meeting-1', type: 'committee' }] : [])
    );
    const lookup = service.loadViewerRsvps(req, 'get_meetings');
    await lookup;
    const calls = proxyRequest.mock.calls.length;
    const rows = projectRows();

    const committeeIds = await service.attachViewerRsvps(req, rows, 'get_meetings', lookup);

    expect(proxyRequest.mock.calls.length).toBe(calls);
    expect([...committeeIds]).toEqual(['meeting-1']);
    expect(rows[0].my_registrant_ids).toEqual(['reg-1']);
  });

  it('resolves an early lookup to null instead of rejecting when it fails', async () => {
    proxyRequest.mockRejectedValue(new Error('upstream down'));

    await expect(new UserService().loadViewerRsvps(req, 'get_meetings')).resolves.toBeNull();
  });
});

describe('UserService.getUserMeetings my_rsvp enrichment', () => {
  const req = {} as unknown as Request;
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset();
    getEffectiveEmail.mockReset();
    getUsernameFromAuth.mockResolvedValue('testuser');
    getEffectiveEmail.mockReturnValue('auth-address@example.com');
  });

  it('sets my_rsvp from an RSVP that only the registrant_id lookup can reach', async () => {
    // The RSVP row carries another email and no username, so the identity query finds nothing; the
    // meeting card still shows it because it resolves through the registrant.
    const meeting: Partial<Meeting> = { id: 'meeting-1', title: 'Sync', start_time: tomorrow, duration: 60, use_new_invite_email_address: true };
    const rsvp: Partial<MeetingRsvp> = {
      id: 'rsvp-1',
      meeting_id: 'meeting-1',
      registrant_id: 'reg-1',
      response_type: 'accepted',
      scope: 'all',
      created_at: '2026-01-01T00:00:00Z',
    };

    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string; filters_or?: string[] }) => {
      switch (params?.type) {
        case 'v1_meeting':
          return queryPage([meeting]);
        case 'v1_meeting_registrant':
          return queryPage([{ uid: 'reg-1', meeting_id: 'meeting-1' }]);
        case 'v1_meeting_rsvp':
          return queryPage(params.filters_or?.includes('registrant_id:reg-1') ? [rsvp] : []);
        default:
          return queryPage([]);
      }
    });

    const service = new UserService();
    // The project-name and access-check steps run after the RSVP enrichment under test; both
    // services are module-mocked, so pass the meetings straight through.
    Object.assign(service, {
      meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: Meeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
      },
    });

    const meetings = await service.getUserMeetings(req);

    expect(meetings).toHaveLength(1);
    expect(meetings[0].my_rsvp?.response_type).toBe('accepted');
    expect(meetings[0].my_registrant_ids).toEqual(['reg-1']);
    expect(meetings[0].my_rsvps).toEqual([rsvp]);
  });

  it('lists every RSVP from an active registration in my_rsvps and drops stale ones', async () => {
    const occurrenceId = String(Math.floor(Date.parse(tomorrow) / 1000));
    const meeting: Partial<Meeting> = {
      id: 'synthetic-weekly',
      start_time: tomorrow,
      duration: 60,
      recurrence: { type: 2, repeat_interval: 1 },
      occurrences: [{ occurrence_id: occurrenceId, start_time: tomorrow, duration: 60 }],
    };
    const series: Partial<MeetingRsvp> = { id: 'series', meeting_id: meeting.id, registrant_id: 'reg-active', response_type: 'accepted', scope: 'all' };
    const single: Partial<MeetingRsvp> = { ...series, id: 'single', response_type: 'declined', scope: 'single', occurrence_id: occurrenceId };
    const stale: Partial<MeetingRsvp> = { ...series, id: 'stale', registrant_id: 'reg-removed' };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting') return queryPage([meeting]);
      if (params?.type === 'v1_meeting_registrant') return queryPage([{ uid: 'reg-active', meeting_id: meeting.id }]);
      if (params?.type === 'v1_meeting_rsvp') return queryPage([series, single, stale]);
      return queryPage([]);
    });
    const service = new UserService();
    Object.assign(service, {
      meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: Meeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
      },
    });

    const [result] = await service.getUserMeetings(req);

    expect(result.my_rsvps?.map((rsvp) => rsvp.id)).toEqual(['series', 'single']);
  });

  it('treats a stale series answer as unanswered for this date, even with a fresh answer for another date', async () => {
    const occurrenceId = String(Math.floor(Date.parse(tomorrow) / 1000));
    const otherDate = new Date(Date.parse(tomorrow) + 7 * 24 * 60 * 60 * 1000).toISOString();
    const otherOccurrenceId = String(Math.floor(Date.parse(otherDate) / 1000));
    const meeting: Partial<Meeting> = {
      id: 'synthetic-weekly',
      start_time: tomorrow,
      duration: 60,
      recurrence: { type: 2, repeat_interval: 1 },
      occurrences: [
        { occurrence_id: occurrenceId, start_time: tomorrow, duration: 60 },
        { occurrence_id: otherOccurrenceId, start_time: otherDate, duration: 60 },
      ],
      response_resets: [{ from_occurrence_id: occurrenceId, single_occurrence: true, ics_sequence: 3, reset_at: '2026-01-02T00:00:00Z' }],
    };
    const series: Partial<MeetingRsvp> = {
      id: 'series',
      meeting_id: meeting.id,
      registrant_id: 'reg-1',
      response_type: 'declined',
      scope: 'all',
      ics_sequence: 1,
    };
    const elsewhere: Partial<MeetingRsvp> = {
      ...series,
      id: 'elsewhere',
      response_type: 'accepted',
      scope: 'single',
      occurrence_id: otherOccurrenceId,
      ics_sequence: 3,
    };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting') return queryPage([meeting]);
      if (params?.type === 'v1_meeting_registrant') return queryPage([{ uid: 'reg-1', meeting_id: meeting.id }]);
      if (params?.type === 'v1_meeting_rsvp') return queryPage([series, elsewhere]);
      return queryPage([]);
    });
    const service = new UserService();
    Object.assign(service, {
      meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: Meeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
      },
    });

    const [result] = await service.getUserMeetings(req);

    expect(result.my_rsvp).toBeNull();
    expect(result.my_previous_rsvp?.id).toBe('series');
  });

  it.each(['identity-rsvp', 'registrant', 'registrant-rsvp', 'empty'])(
    'distinguishes unavailable prerequisite enrichment from a successful empty lookup (%s)',
    async (lookup) => {
      const meeting = { id: 'synthetic-enrichment', start_time: tomorrow, duration: 60 } satisfies Partial<Meeting>;
      proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string; filters_or?: string[] }) => {
        if (params?.type === 'v1_meeting') return queryPage([meeting]);
        if (params?.type === 'v1_meeting_registrant') {
          if (lookup === 'registrant') return Promise.reject(new Error('Synthetic registration lookup unavailable'));
          return queryPage(lookup === 'registrant-rsvp' ? [{ uid: 'synthetic-reg', meeting_id: meeting.id }] : []);
        }
        if (params?.type === 'v1_meeting_rsvp') {
          if (lookup === 'identity-rsvp' || (lookup === 'registrant-rsvp' && params.filters_or?.includes('registrant_id:synthetic-reg'))) {
            return Promise.reject(new Error('Synthetic RSVP lookup unavailable'));
          }
        }
        return queryPage([]);
      });
      const service = new UserService();
      Object.assign(service, {
        meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
        accessCheckService: {
          addAccessToResources: async (_req: Request, items: Meeting[]) => items,
          addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
        },
      });

      const result = await service.getUserMeetings(req);

      expect(result).toHaveLength(1);
      if (lookup === 'empty') {
        expect(result[0].my_rsvp).toBeNull();
        expect(result[0].my_registrant_ids).toEqual([]);
        expect(result[0].my_rsvps).toEqual([]);
      } else {
        expect(result[0].my_rsvp).toBeUndefined();
        expect(result[0].my_registrant_ids).toBeUndefined();
        expect(result[0].my_rsvps).toBeUndefined();
      }
    }
  );

  it.each(['single', 'this_and_following'] as const)(
    'keeps an older all-date answer before a newer %s response when the recurring date is unresolved',
    async (scope) => {
      const occurrenceId = String(Math.floor(Date.parse(tomorrow) / 1000));
      const meetings: Partial<Meeting>[] = [
        { id: 'synthetic-series', start_time: tomorrow, duration: 60, recurrence: { type: 1, repeat_interval: 1 }, occurrences: [] },
        { id: 'synthetic-scoped-only', start_time: tomorrow, duration: 60, recurrence: { type: 1, repeat_interval: 1 }, occurrences: [] },
        { id: 'synthetic-one-time', start_time: tomorrow, duration: 60 },
        {
          id: 'synthetic-resolved',
          start_time: tomorrow,
          duration: 60,
          recurrence: { type: 1, repeat_interval: 1 },
          occurrences: [{ occurrence_id: occurrenceId, start_time: tomorrow, duration: 60 }],
        },
      ];
      const registrants = meetings.map((meeting) => ({ uid: `reg-${meeting.id}`, meeting_id: meeting.id }));
      const responses: Partial<MeetingRsvp>[] = meetings.flatMap((meeting) => {
        const all: Partial<MeetingRsvp> = {
          id: `all-${meeting.id}`,
          meeting_id: meeting.id,
          registrant_id: `reg-${meeting.id}`,
          response_type: 'accepted',
          scope: 'all',
          created_at: '2026-01-01T00:00:00Z',
        };
        const scoped: Partial<MeetingRsvp> = {
          ...all,
          id: `scoped-${meeting.id}`,
          response_type: 'declined',
          scope,
          occurrence_id: occurrenceId,
          created_at: '2026-02-01T00:00:00Z',
        };
        return meeting.id === 'synthetic-scoped-only' ? [scoped] : [all, scoped];
      });
      proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
        if (params?.type === 'v1_meeting') return queryPage(meetings);
        if (params?.type === 'v1_meeting_registrant') return queryPage(registrants);
        if (params?.type === 'v1_meeting_rsvp') return queryPage(responses);
        return queryPage([]);
      });
      const service = new UserService();
      Object.assign(service, {
        meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
        accessCheckService: {
          addAccessToResources: async (_req: Request, items: Meeting[]) => items,
          addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
        },
      });

      const result = await service.getUserMeetings(req);
      expect(result.find((meeting) => meeting.id === 'synthetic-series')?.my_rsvp?.id).toBe('all-synthetic-series');
      expect(result.find((meeting) => meeting.id === 'synthetic-scoped-only')?.my_rsvp?.id).toBe('scoped-synthetic-scoped-only');
      expect(result.find((meeting) => meeting.id === 'synthetic-one-time')?.my_rsvp?.id).toBe('scoped-synthetic-one-time');
      expect(result.find((meeting) => meeting.id === 'synthetic-resolved')?.my_rsvp?.id).toBe('scoped-synthetic-resolved');
    }
  );

  it('flags a meeting as invited through a committee only when a committee registration backs it', async () => {
    const meetings: Partial<Meeting>[] = [
      { id: 'via-committee', title: 'Board', start_time: tomorrow, duration: 60, use_new_invite_email_address: true },
      { id: 'direct', title: 'Sync', start_time: tomorrow, duration: 60, use_new_invite_email_address: true },
    ];

    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      switch (params?.type) {
        case 'v1_meeting':
          return queryPage(meetings);
        case 'v1_meeting_registrant':
          return queryPage([
            { uid: 'reg-c', meeting_id: 'via-committee', type: 'committee' },
            { uid: 'reg-d', meeting_id: 'direct', type: 'direct' },
          ]);
        default:
          return queryPage([]);
      }
    });

    const service = new UserService();
    Object.assign(service, {
      meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: Meeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
      },
    });

    const result = await service.getUserMeetings(req);

    expect(Object.fromEntries(result.map((m) => [m.id, m.invited_via_committee]))).toEqual({ 'via-committee': true, direct: false });
    expect(Object.fromEntries(result.map((m) => [m.id, m.my_registrant_ids]))).toEqual({ 'via-committee': ['reg-c'], direct: ['reg-d'] });
  });
});

describe('UserService meeting fetch failure propagation (GH-4780)', () => {
  // A failing `filter_grants=direct` query-service call (the `fga-sync` read_tuples RPC) must
  // reject rather than degrade to [] — an empty result is indistinguishable from "no meetings".
  const req = {} as unknown as Request;

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset();
    getEffectiveEmail.mockReset();
    getUsernameFromAuth.mockResolvedValue(null);
    getEffectiveEmail.mockReturnValue('');
  });

  it('getUserMeetings rejects when the v1_meeting query fails', async () => {
    proxyRequest.mockRejectedValue(new Error('query service unavailable'));
    const service = new UserService();

    await expect(service.getUserMeetings(req)).rejects.toThrow('query service unavailable');
  });

  it('getUserPastMeetings rejects when the v1_past_meeting query fails', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting') return Promise.reject(new Error('query service unavailable'));
      return queryPage([]);
    });
    const service = new UserService();

    await expect(service.getUserPastMeetings(req, 'user@example.com')).rejects.toThrow('query service unavailable');
  });

  it('getUserLatestPastMeetings rejects when the v1_past_meeting query fails', async () => {
    proxyRequest.mockRejectedValue(new Error('query service unavailable'));
    const service = new UserService();

    await expect(service.getUserLatestPastMeetings(req)).rejects.toThrow('query service unavailable');
  });
});

describe('UserService.getUserMeetings Upcoming filter — no cached occurrences (#7185)', () => {
  // Legacy/v1 meetings (e.g. a Zoom-hosted v1_meeting) can carry a stale series `start_time` with
  // no `occurrences` array at all. Me lens must fall back to the upstream-resolved
  // `next_occurrence_start_time` the same way Project lens already does (meetings-dashboard
  // component, PR #7158), instead of sinking the series on its stale `start_time`.
  const req = {} as unknown as Request;
  const pastStartTime = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();
  const futureNextOccurrence = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset();
    getEffectiveEmail.mockReset();
    getUsernameFromAuth.mockResolvedValue(null);
    getEffectiveEmail.mockReturnValue('');
  });

  function stubCollaborators(service: UserService): void {
    Object.assign(service, {
      meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap: async () => new Map<string, string>() },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: Meeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
      },
    });
  }

  it('keeps a recurring meeting with a stale start_time and no occurrences array when next_occurrence_start_time is still upcoming', async () => {
    const meeting: Partial<Meeting> = {
      id: 'v1_meeting:91031158397',
      title: 'Legacy weekly sync',
      start_time: pastStartTime,
      next_occurrence_start_time: futureNextOccurrence,
      duration: 60,
      recurrence: { type: 2, repeat_interval: 1 },
    };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting') return queryPage([meeting]);
      return queryPage([]);
    });
    const service = new UserService();
    stubCollaborators(service);

    const result = await service.getUserMeetings(req);

    expect(result.map((m) => m.id)).toEqual(['v1_meeting:91031158397']);
  });

  it('drops a recurring meeting with a stale start_time, no occurrences array, and no next_occurrence_start_time', async () => {
    const meeting: Partial<Meeting> = {
      id: 'v1_meeting:ended-series',
      title: 'Cancelled weekly sync',
      start_time: pastStartTime,
      duration: 60,
      recurrence: { type: 2, repeat_interval: 1 },
    };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_meeting') return queryPage([meeting]);
      return queryPage([]);
    });
    const service = new UserService();
    stubCollaborators(service);

    const result = await service.getUserMeetings(req);

    expect(result).toEqual([]);
  });
});

describe('UserService.getPendingActions meeting rows (GH-3311)', () => {
  const req = {} as unknown as Request;
  const email = 'invitee@example.com';
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  let service: UserService;

  beforeEach(() => {
    proxyRequest.mockReset();
    getMyPendingInvitations.mockReset();
    getManagedPendingApplications.mockReset().mockResolvedValue([]);
    getUsernameFromAuth.mockReset();
    getMyFormationWork.mockReset();

    getMyPendingInvitations.mockResolvedValue([]);
    getUsernameFromAuth.mockResolvedValue('testuser');
    getMyFormationWork.mockResolvedValue({ formations: [], items: [], state: 'complete' });

    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'v1_meeting'
        ? queryPage([{ id: 'm-1', title: 'Board', start_time: tomorrow, duration: 60, use_new_invite_email_address: false } satisfies Partial<Meeting>])
        : queryPage([])
    );

    service = new UserService();
  });

  it.each([
    ['the Me lens', undefined, undefined],
    ['a project/foundation lens', 'proj-uid-1', 'acme-project'],
  ])('emits no Agenda rows on %s while still fetching meetings for RSVP', async (_label, projectUid, projectSlug) => {
    const actions = await service.getPendingActions(req, projectUid, email, projectSlug);

    expect(actions.some((action) => action.type === 'Agenda')).toBe(false);
    expect(queriedTypes()).toContain('v1_meeting');
  });
});

describe('UserService.getPendingActions formation items (retired in #7028)', () => {
  const req = {} as unknown as Request;
  const email = 'assignee@example.com';
  let service: UserService;

  beforeEach(() => {
    proxyRequest.mockReset();
    getMyPendingInvitations.mockReset().mockResolvedValue([]);
    getManagedPendingApplications.mockReset().mockResolvedValue([]);
    getUsernameFromAuth.mockReset().mockResolvedValue('testuser');
    getMyFormationWork.mockReset().mockResolvedValue({
      formations: [],
      items: [
        {
          item_uid: 'item-1',
          title: 'Complete legal review',
          project_uid: 'p-1',
          project_slug: 'acme',
          project_name: 'Acme',
          status: 'not_started',
          can_write: true,
        },
      ],
      state: 'complete',
    });
    proxyRequest.mockImplementation(() => queryPage([]));
    service = new UserService();
  });

  it('never reads formation checklist work and produces no FormationItem action, on the Me lens or a project lens', async () => {
    const meLens = await service.getPendingActions(req, undefined, email, undefined);
    const projectLens = await service.getPendingActions(req, 'project-1', email, 'acme-project');

    expect(getMyFormationWork).not.toHaveBeenCalled();
    expect(meLens.some((action) => (action.type as string) === 'FormationItem')).toBe(false);
    expect(projectLens.some((action) => (action.type as string) === 'FormationItem')).toBe(false);
  });
});

describe('UserService.getPendingActions pending surveys (GH-2987)', () => {
  const req = {} as unknown as Request;
  const email = 'invitee@example.com';

  // Open = survey_status 'sent' with a future cutoff (getSurveyDisplayStatus); unanswered = empty
  // response_datetime (helper filter). The link host is on SURVEY_LINK_ALLOWLIST.
  const openSurveyRow = {
    uid: 'resp-open',
    survey_uid: 'survey-1',
    survey_title: 'Board Satisfaction Survey',
    survey_status: 'sent',
    survey_cutoff_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    survey_link: 'https://www.research.net/r/ABC123',
    response_datetime: '',
    project: { name: 'Acme Project' },
  };

  let service: UserService;

  beforeEach(() => {
    proxyRequest.mockReset();
    getMyPendingInvitations.mockReset();
    getManagedPendingApplications.mockReset().mockResolvedValue([]);
    getUsernameFromAuth.mockReset();
    getEffectiveEmail.mockReset();
    getMyFormationWork.mockReset();

    proxyRequest.mockImplementation(() => queryPage([]));
    getMyPendingInvitations.mockResolvedValue([]);
    getUsernameFromAuth.mockResolvedValue('testuser');
    getEffectiveEmail.mockReturnValue(email);
    getMyFormationWork.mockResolvedValue({ formations: [], items: [], state: 'complete' });

    service = new UserService();
  });

  it('emits a Submit Survey action for an unanswered open survey, identity-matched by email+username', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response' ? queryPage([openSurveyRow]) : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);
    const surveyActions = actions.filter((action) => action.type === 'Survey');

    expect(surveyActions).toHaveLength(1);
    expect(surveyActions[0]).toEqual(
      expect.objectContaining({
        buttonText: 'Submit Survey',
        buttonLink: 'https://www.research.net/r/ABC123',
        badge: 'Acme Project',
        text: expect.stringContaining('Board Satisfaction Survey is due'),
        date: expect.stringMatching(/^Due /),
      })
    );

    const surveyCall = proxyRequest.mock.calls.find((call) => (call[4] as { type?: string } | undefined)?.type === 'survey_response');
    expect(surveyCall?.[4]).toEqual(expect.objectContaining({ filters_or: ['email:invitee@example.com', 'username:testuser'] }));
    expect(surveyCall?.[4]).not.toHaveProperty('filters');
  });

  it('matches surveys by username when the auth context carries no email, skipping the email-keyed invitation source', async () => {
    getEffectiveEmail.mockReturnValue(null);
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response' ? queryPage([openSurveyRow]) : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, null, undefined);

    const surveyActions = actions.filter((action) => action.type === 'Survey');
    expect(surveyActions).toHaveLength(1);
    const surveyCall = proxyRequest.mock.calls.find((call) => (call[4] as { type?: string } | undefined)?.type === 'survey_response');
    expect(surveyCall?.[4]).toEqual(expect.objectContaining({ filters_or: ['username:testuser'] }));
    // Pending invitations are strictly email-keyed — skipped when the auth context has no email (GH-2987).
    expect(getMyPendingInvitations).not.toHaveBeenCalled();
  });

  it('excludes answered surveys (response_datetime populated)', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response' ? queryPage([{ ...openSurveyRow, response_datetime: '2026-09-01T12:00:00Z' }]) : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.filter((action) => action.type === 'Survey')).toHaveLength(0);
  });

  it('excludes expired surveys (sent past cutoff) and rows without renderable survey fields', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response'
        ? queryPage([
            { ...openSurveyRow, uid: 'expired', survey_cutoff_date: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString() },
            { ...openSurveyRow, uid: 'legacy', survey_title: null },
            // Literal 'open' status classifies OPEN without consulting the cutoff — the parseable-cutoff
            // guard in fetchPendingSurveyResponses must still exclude this row.
            { ...openSurveyRow, uid: 'open-no-cutoff', survey_status: 'open', survey_cutoff_date: undefined },
          ])
        : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.filter((action) => action.type === 'Survey')).toHaveLength(0);
  });

  it('skips rows whose survey link is missing or off the SURVEY_LINK_ALLOWLIST, keeping valid rows', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response'
        ? queryPage([
            openSurveyRow,
            { ...openSurveyRow, uid: 'off-allowlist', survey_link: 'https://surveys.example.com/r/1' },
            { ...openSurveyRow, uid: 'no-link', survey_link: undefined },
          ])
        : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);
    const surveyActions = actions.filter((action) => action.type === 'Survey');

    expect(surveyActions).toHaveLength(1);
    expect(surveyActions[0].buttonLink).toBe('https://www.research.net/r/ABC123');
  });

  it('emits one action per survey (earliest cutoff) across duplicate per-committee invitation rows', async () => {
    const laterCutoff = {
      ...openSurveyRow,
      uid: 'resp-open-toc',
      survey_cutoff_date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      project: { name: 'Other Project' },
    };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response' ? queryPage([laterCutoff, openSurveyRow]) : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);
    const surveyActions = actions.filter((action) => action.type === 'Survey');

    expect(surveyActions).toHaveLength(1);
    expect(surveyActions[0].badge).toBe('Acme Project');
  });

  // Links are per-invitation: the earliest-cutoff row can be the one missing a link (or off the
  // allowlist), and index order is not stable — dedup must not discard a survey another row can
  // action. Both orders pin the link-preference guard: covering only the first would still pass
  // with the `rowHasLink === keptHasLink` tie-break dropped, reviving the vanishing-survey bug.
  it.each([
    ['unlinked earlier-cutoff row seen first', false],
    ['linked later-cutoff row seen first', true],
  ])('prefers an invitation row with a usable link when the earliest-cutoff row lacks one (%s)', async (_label, reversed) => {
    const earlierNoLink = {
      ...openSurveyRow,
      uid: 'resp-earlier-no-link',
      survey_link: undefined,
      survey_cutoff_date: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const laterWithLink = {
      ...openSurveyRow,
      uid: 'resp-later-with-link',
      survey_cutoff_date: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const rows = reversed ? [laterWithLink, earlierNoLink] : [earlierNoLink, laterWithLink];
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response' ? queryPage(rows) : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);
    const surveyActions = actions.filter((action) => action.type === 'Survey');

    expect(surveyActions).toHaveLength(1);
    expect(surveyActions[0].buttonLink).toBe('https://www.research.net/r/ABC123');
  });

  it('orders survey actions by soonest cutoff first, regardless of index order', async () => {
    const laterSurvey = {
      ...openSurveyRow,
      uid: 'resp-later',
      survey_uid: 'survey-later',
      survey_title: 'Later Survey',
      survey_cutoff_date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    };
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      params?.type === 'survey_response' ? queryPage([laterSurvey, openSurveyRow]) : queryPage([])
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.filter((action) => action.type === 'Survey').map((action) => action.text)).toEqual([
      expect.stringContaining('Board Satisfaction Survey'),
      expect.stringContaining('Later Survey'),
    ]);
  });

  it('degrades to no survey rows when the survey_response read fails, without failing the aggregation', async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'survey_response') {
        return Promise.reject(new Error('query service down'));
      }
      if (params?.type === 'v1_meeting') {
        return queryPage([{ id: 'm-1', title: 'Board', start_time: tomorrow, duration: 60, use_new_invite_email_address: true }]);
      }
      if (params?.type === 'v1_meeting_registrant') {
        return queryPage([{ uid: 'reg-1', meeting_id: 'm-1' }]);
      }
      return queryPage([]);
    });

    const actions = await service.getPendingActions(req, 'proj-uid-1', email, 'acme-project');

    expect(actions.filter((action) => action.type === 'Survey')).toHaveLength(0);
    expect(actions.filter((action) => action.type === 'RSVP')).toHaveLength(1);
  });

  it('fails closed on a mid-pagination survey_response failure, hiding partial rows but not other sources', async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    let surveyCalls = 0;
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'survey_response') {
        surveyCalls += 1;
        // Page 1 succeeds with a continuation token; page 2 fails. failOnPartial must turn this
        // into a degrade (zero Survey actions) rather than silently keeping the truncated page.
        return surveyCalls === 1 ? Promise.resolve({ ...queryPage([openSurveyRow]), page_token: 'token-2' }) : Promise.reject(new Error('page 2 boom'));
      }
      if (params?.type === 'v1_meeting') {
        return queryPage([{ id: 'm-1', title: 'Board', start_time: tomorrow, duration: 60, use_new_invite_email_address: true }]);
      }
      if (params?.type === 'v1_meeting_registrant') {
        return queryPage([{ uid: 'reg-1', meeting_id: 'm-1' }]);
      }
      return queryPage([]);
    });

    const actions = await service.getPendingActions(req, 'proj-uid-1', email, 'acme-project');

    expect(surveyCalls).toBe(2);
    expect(actions.filter((action) => action.type === 'Survey')).toHaveLength(0);
    expect(actions.filter((action) => action.type === 'RSVP')).toHaveLength(1);
  });

  it('pushes project scoping server-side via the project_uid tag when a project lens is active', async () => {
    await service.getPendingActions(req, 'proj-uid-1', email, 'acme-project');

    const surveyCall = proxyRequest.mock.calls.find((call) => (call[4] as { type?: string } | undefined)?.type === 'survey_response');
    expect(surveyCall?.[4]).toEqual(expect.objectContaining({ tags: ['project_uid:proj-uid-1'] }));
    expect(surveyCall?.[4]).not.toHaveProperty('filters');
  });
});

function queriedTypes(): string[] {
  return proxyRequest.mock.calls.map((call) => (call[4] as { type?: string } | undefined)?.type).filter((type): type is string => !!type);
}

// GH #2985: pending votes must come from the same identity `filters_or` query as My Votes —
// `filter_grants=direct` silently dropped email-only invitees (their FGA tuple is only emitted
// for a non-empty Username). The real vote-response helper + paginator run against the mocked
// proxy, so these specs pin both the outgoing query shape and the pending-only filtering.
describe('UserService.getPendingActions pending votes (GH #2985)', () => {
  const req = {} as unknown as Request;
  const email = 'voter@example.org';
  const futureEnd = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
  const pastEnd = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

  const activeVoteDoc = { vote_uid: 'vote-active', name: 'Active Ballot', status: 'active', end_time: futureEnd, project_uid: 'project-1' };
  // Rows carry the request's resolved identity (`username: 'testuser'`) so they survive the
  // helper's server-side identity re-check; getEffectiveEmail is mocked unset in this file.
  const awaitingRow = { vote_uid: 'vote-active', vote_status: 'awaiting_response', voter_removed: false, username: 'testuser' };

  let service: UserService;

  function routeByType(voteResponses: object[], voteDocs: object[]): void {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      switch (params?.type) {
        case 'vote_response':
          return queryPage(voteResponses);
        case 'vote':
          return queryPage(voteDocs);
        default:
          return queryPage([]);
      }
    });
  }

  function voteResponseParams(): Record<string, unknown> | undefined {
    const call = proxyRequest.mock.calls.find((c) => (c[4] as { type?: string } | undefined)?.type === 'vote_response');
    return call?.[4] as Record<string, unknown> | undefined;
  }

  beforeEach(() => {
    proxyRequest.mockReset();
    getMyPendingInvitations.mockReset();
    getManagedPendingApplications.mockReset().mockResolvedValue([]);
    getUsernameFromAuth.mockReset();
    // mockReset leaves getEffectiveEmail unset — this block's specs assume username-only identity.
    getEffectiveEmail.mockReset();
    getMyFormationWork.mockReset();

    getMyPendingInvitations.mockResolvedValue([]);
    getUsernameFromAuth.mockResolvedValue('testuser');
    getMyFormationWork.mockResolvedValue({ formations: [], items: [], state: 'complete' });

    service = new UserService();
  });

  it('emits a Cast Vote action for an unanswered active vote matched by identity', async () => {
    routeByType([awaitingRow], [activeVoteDoc]);

    const actions = await service.getPendingActions(req, undefined, email, undefined);
    const voteActions = actions.filter((action) => action.type === 'Vote');

    expect(voteActions).toHaveLength(1);
    expect(voteActions[0]).toMatchObject({ buttonText: 'Cast Vote', voteUid: 'vote-active', text: 'Cast your vote on Active Ballot' });
    // The secondary link opens this vote's detail page, not the My Votes list.
    expect(voteActions[0].buttonLink).toBe('/votes/vote-active');
  });

  it('queries vote_response by identity filters_or with no filter_grants (the #2985 fix)', async () => {
    routeByType([awaitingRow], [activeVoteDoc]);

    await service.getPendingActions(req, undefined, email, undefined);

    const params = voteResponseParams();
    expect(params).toBeDefined();
    expect(params).not.toHaveProperty('filter_grants');
    // getEffectiveEmail is mocked unset in this file, so only the username clause is present.
    expect(params?.['filters_or']).toEqual(['username:testuser']);
  });

  it('pushes project scoping server-side on the project-lens path', async () => {
    routeByType([awaitingRow], [activeVoteDoc]);

    await service.getPendingActions(req, 'project-1', email, 'acme-project');

    expect(voteResponseParams()?.['filters']).toEqual(['project_uid:project-1']);
  });

  it('excludes rows the user already responded to', async () => {
    routeByType([{ ...awaitingRow, vote_status: 'responded' }], [activeVoteDoc]);

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });

  it('excludes a vote with both an awaiting row and a responded row for the same vote_uid', async () => {
    // Duplicate-row case the widened identity query admits (e.g. an email-keyed invite row plus
    // a username-keyed row from a later re-invite): My Votes' "any responded row wins" rule must
    // win here too, or Pending Actions and My Votes disagree on the same vote.
    routeByType([awaitingRow, { ...awaitingRow, vote_status: 'responded' }], [activeVoteDoc]);

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });

  it('excludes rows keyed only by vote_id — the response row own v1 id, never a parent key (GH #2985)', async () => {
    // vote_id-only legacy row: no vote_uid/poll_id means no parent key, so the row must not
    // produce a pending action (the dropped `?? vote_id` fallback would have mis-keyed it).
    routeByType([{ vote_id: 'v1-row-1', vote_status: 'awaiting_response', voter_removed: false, username: 'testuser' }], [activeVoteDoc]);

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });

  it('excludes removed voters even when the row is still awaiting_response', async () => {
    routeByType([{ ...awaitingRow, voter_removed: true }], [activeVoteDoc]);

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });

  it('excludes votes whose parent is not active or has already ended', async () => {
    routeByType(
      [
        { vote_uid: 'vote-ended', vote_status: 'awaiting_response', voter_removed: false, username: 'testuser' },
        { vote_uid: 'vote-expired', vote_status: 'awaiting_response', voter_removed: false, username: 'testuser' },
      ],
      [
        { ...activeVoteDoc, vote_uid: 'vote-ended', status: 'ended' },
        { ...activeVoteDoc, vote_uid: 'vote-expired', end_time: pastEnd },
      ]
    );

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });

  it('degrades to no vote actions when the vote_response source errors, without failing the whole aggregation', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'vote_response') {
        // Non-5xx: fetchWithRetry only retries 5xx, so this surfaces on the first attempt.
        return Promise.reject(new Error('boom'));
      }
      return queryPage([]);
    });

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });

  it('fails closed when a LATER vote_response page errors (failOnPartial), instead of acting on partial rows', async () => {
    // The first-page degradation test above can't pin failOnPartial — page-1 failures propagate
    // either way. Here page 1 succeeds with a live page_token and page 2 rejects (non-5xx: no
    // retry): with failOnPartial dropped the paginator would return the partial page-1 row and a
    // bogus Cast Vote action would be emitted, so this test discriminates.
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string; page_token?: string }) => {
      if (params?.type === 'vote_response') {
        if (!params.page_token) {
          return Promise.resolve({ resources: [{ id: 'item:0', data: awaitingRow }], page_token: 'cursor-2' } as QueryServiceResponse<object>);
        }
        return Promise.reject(new Error('boom'));
      }
      if (params?.type === 'vote') {
        return queryPage([activeVoteDoc]);
      }
      return queryPage([]);
    });

    const actions = await service.getPendingActions(req, undefined, email, undefined);

    expect(actions.some((action) => action.type === 'Vote')).toBe(false);
  });
});

describe('UserService.getPendingActions managed applications (GH-3131)', () => {
  const req = {} as Request;
  const email = 'manager@example.com';
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const applications = [0, 1, 2].map((index) => ({
    uid: `application-${index}`,
    committee_uid: `committee-${index}`,
    committee_name: `Group ${index}`,
    applicant_email: 'applicant@example.com',
    applicant_name: index === 0 ? 'Applicant' : undefined,
    status: 'pending',
    created_at: tomorrow,
    message: 'I maintain the upstream driver and want to help review patches.',
    project_name: 'Project Alpha',
    committee_category: 'Technical Steering Committee',
    project_slug: 'project-alpha',
    is_foundation: false,
    reviewer_notes: 'private notes',
    reason: 'private reason',
  }));
  const expectedTypes = ['Invitation', ...applications.map(() => 'JoinApplication'), 'RSVP', 'Vote', 'Survey'];
  let service: UserService;

  function routeSources(failedType?: string): void {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === failedType) return Promise.reject(new Error('source unavailable'));
      switch (params?.type) {
        case 'v1_meeting':
          return queryPage([{ id: 'meeting', title: 'Board', start_time: tomorrow, duration: 60, use_new_invite_email_address: true }]);
        case 'v1_meeting_registrant':
          return queryPage([{ uid: 'registrant', meeting_id: 'meeting' }]);
        case 'vote_response':
          return queryPage([{ vote_uid: 'vote', vote_status: 'awaiting_response', username: 'testuser' }]);
        case 'vote':
          return queryPage([{ vote_uid: 'vote', name: 'Ballot', status: 'active', end_time: tomorrow }]);
        case 'survey_response':
          return queryPage([
            {
              uid: 'response',
              survey_uid: 'survey',
              survey_title: 'Survey',
              survey_status: 'sent',
              survey_cutoff_date: tomorrow,
              survey_link: 'https://www.research.net/r/ABC123',
              response_datetime: '',
            },
          ]);
        default:
          return queryPage([]);
      }
    });
  }

  beforeEach(() => {
    proxyRequest.mockReset();
    getManagedPendingApplications.mockReset().mockResolvedValue(applications);
    getMyPendingInvitations.mockReset().mockResolvedValue([{ uid: 'invite', committee_uid: 'committee', committee_name: 'Board' }]);
    getUsernameFromAuth.mockReset().mockResolvedValue('testuser');
    getEffectiveEmail.mockReset().mockReturnValue(email);
    routeSources();
    service = new UserService();
  });

  it('includes every review address without an email, exposes the reviewer context but not reviewer-only notes, and has no navigation CTA', async () => {
    getEffectiveEmail.mockReturnValue(null);
    const actions = (await service.getPendingActions(req, undefined, null, undefined)).filter((action) => action.type === 'JoinApplication');
    expect(actions.map((action) => [action.committeeUid, action.applicationUid])).toEqual(applications.map((row) => [row.committee_uid, row.uid]));
    expect(actions[0]).toMatchObject({ applicationApplicantEmail: 'applicant@example.com', applicationApplicantName: 'Applicant', badge: 'Group 0' });
    expect(actions[0]).toMatchObject({
      applicationProjectName: 'Project Alpha',
      applicationGroupCategory: 'Technical Steering Committee',
      applicationProjectSlug: 'project-alpha',
      applicationIsFoundation: false,
      applicationMessage: 'I maintain the upstream driver and want to help review patches.',
      applicationSubmittedAt: tomorrow,
    });
    expect(actions[1].text).toContain('applicant@example.com');
    for (const action of actions) {
      expect(action.buttonText).toBe('');
      expect(Object.keys(action)).toEqual(expect.arrayContaining(['committeeUid', 'applicationUid', 'applicationApplicantEmail']));
      for (const field of ['message', 'reviewer_notes', 'reason', 'applicationReviewerNotes', 'buttonLink']) expect(action).not.toHaveProperty(field);
    }
  });

  it.each([
    ['project', undefined],
    [undefined, 'project-slug'],
  ])('excludes reviews with project UID %s or slug %s', async (uid, slug) => {
    const actions = await service.getPendingActions(req, uid, email, slug);
    expect(actions.some((action) => action.type === 'JoinApplication')).toBe(false);
    expect(getManagedPendingApplications).not.toHaveBeenCalled();
  });

  it('keeps source priority and all rows unless the existing optional aggregation limit is supplied', async () => {
    const actions = await service.getPendingActions(req, undefined, email, undefined);
    expect(actions.map((action) => action.type)).toEqual(expectedTypes);
    expect(await service.getPendingActions(req, undefined, email, undefined, 4)).toEqual(actions.slice(0, 4));
  });

  it('retains every healthy source when application discovery fails', async () => {
    getManagedPendingApplications.mockRejectedValue(new Error('applications unavailable'));
    const actions = await service.getPendingActions(req, undefined, email, undefined);
    expect(actions.map((action) => action.type)).toEqual(expectedTypes.filter((type) => type !== 'JoinApplication'));
  });

  it.each(['Invitation', 'RSVP', 'Vote', 'Survey'])('retains applications and healthy sources when %s fails', async (failed) => {
    if (failed === 'Invitation') getMyPendingInvitations.mockRejectedValue(new Error('invitations unavailable'));
    else if (failed === 'RSVP') routeSources('v1_meeting_rsvp');
    else if (failed === 'Vote') routeSources('vote_response');
    else routeSources('survey_response');
    const actions = await service.getPendingActions(req, undefined, email, undefined);
    expect(actions.map((action) => action.type)).toEqual(expectedTypes.filter((type) => type !== failed));
  });
});

describe('UserService.getUserMeetingRegistrations', () => {
  const req = {} as unknown as Request;
  let service: UserService;

  const registrantPage = (rows: Partial<MeetingRegistrant>[]) => ({
    resources: rows.map((data) => ({ id: String(data.uid), type: 'v1_meeting_registrant', data })),
  });

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset().mockResolvedValue('testuser');
    service = new UserService();
  });

  it('marks a meeting as committee-sourced when any of the caller registrations for it came from a committee', async () => {
    proxyRequest.mockResolvedValueOnce(
      registrantPage([
        { uid: 'r1', meeting_id: 'via-committee', type: 'committee' },
        { uid: 'r2', meeting_id: 'direct-only', type: 'direct' },
        { uid: 'r3', meeting_id: 'mixed', type: 'direct' },
        { uid: 'r4', meeting_id: 'mixed', type: 'committee' },
      ])
    );

    const registrations = await service.getUserMeetingRegistrations(req, 'user@example.com');

    expect(Object.fromEntries(registrations)).toEqual({ 'via-committee': true, 'direct-only': false, mixed: true });
  });

  it('keeps getUserRegisteredMeetingIds returning just the meeting ids', async () => {
    proxyRequest.mockResolvedValueOnce(
      registrantPage([
        { uid: 'r1', meeting_id: 'm1', type: 'committee' },
        { uid: 'r2', meeting_id: 'm2', type: 'direct' },
      ])
    );

    const ids = await service.getUserRegisteredMeetingIds(req, 'user@example.com');

    expect([...ids].sort()).toEqual(['m1', 'm2']);
  });

  it('returns an empty result when the caller has no email or username to match on', async () => {
    getUsernameFromAuth.mockResolvedValue(null);

    expect((await service.getUserMeetingRegistrations(req, undefined)).size).toBe(0);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('UserService.enrichPastMeetingsWithUserAttendance', () => {
  const req = {} as unknown as Request;
  let service: UserService;

  const participantPage = (rows: { meeting_and_occurrence_id: string; is_attended: boolean }[]) => ({
    resources: rows.map((data, i) => ({ id: String(i), type: 'v1_past_meeting_participant', data })),
  });
  const buildMeeting = (id: string): PastMeeting => ({ id, meeting_and_occurrence_id: id }) as PastMeeting;

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset().mockResolvedValue(null);
    service = new UserService();
  });

  it('marks meetings the user attended and the rest as not attended', async () => {
    proxyRequest.mockResolvedValueOnce(
      participantPage([
        { meeting_and_occurrence_id: 'm1-o1', is_attended: true },
        { meeting_and_occurrence_id: 'm2-o1', is_attended: false },
      ])
    );
    const meetings = [buildMeeting('m1-o1'), buildMeeting('m2-o1'), buildMeeting('m3-o1')];

    await service.enrichPastMeetingsWithUserAttendance(req, 'User@Example.com', meetings);

    expect(meetings.map((m) => m.user_attended)).toEqual([true, false, false]);
  });

  it('treats an occurrence as attended when any participant record says so', async () => {
    proxyRequest.mockResolvedValueOnce(
      participantPage([
        { meeting_and_occurrence_id: 'm1-o1', is_attended: false },
        { meeting_and_occurrence_id: 'm1-o1', is_attended: true },
      ])
    );
    const meetings = [buildMeeting('m1-o1')];

    await service.enrichPastMeetingsWithUserAttendance(req, 'user@example.com', meetings);

    expect(meetings[0].user_attended).toBe(true);
  });

  it('leaves user_attended undefined when the participant scan fails', async () => {
    proxyRequest.mockRejectedValueOnce(new Error('upstream down'));
    const meetings = [buildMeeting('m1-o1')];

    await service.enrichPastMeetingsWithUserAttendance(req, 'user@example.com', meetings);

    expect(meetings[0].user_attended).toBeUndefined();
  });

  it('leaves user_attended undefined and skips the scan when there is no identity', async () => {
    const meetings = [buildMeeting('m1-o1')];

    await service.enrichPastMeetingsWithUserAttendance(req, '', meetings);

    expect(proxyRequest).not.toHaveBeenCalled();
    expect(meetings[0].user_attended).toBeUndefined();
  });

  it('skips the scan for an empty meeting list', async () => {
    await service.enrichPastMeetingsWithUserAttendance(req, 'user@example.com', []);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('UserService.attachPastMeetingArtifacts', () => {
  const req = {} as unknown as Request;
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  beforeEach(() => {
    proxyRequest.mockReset();
  });

  it('flags project feed rows by meeting_and_occurrence_id, not by their past meeting uid', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting_recording') {
        return queryPage([
          { meeting_and_occurrence_id: 'm1:1', sessions: [{ uuid: 's', start_time: yesterday, total_size: 1, share_url: 'https://zoom.example/rec/1' }] },
        ]);
      }
      if (params?.type === 'v1_past_meeting_summary')
        return queryPage([{ id: 'summary-1', meeting_and_occurrence_id: 'm1:1', content: 'Notes', approved: true }]);
      return queryPage([]);
    });
    const rows = [
      { id: 'past-uid-1', meeting_and_occurrence_id: 'm1:1', start_time: yesterday },
      { id: 'past-uid-2', meeting_and_occurrence_id: 'm2:1', start_time: yesterday },
    ] as unknown as PastMeeting[];

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(rows.map((m) => [m.has_recording, m.recording_share_url, m.has_ai_summary])).toEqual([
      [true, 'https://zoom.example/rec/1', true],
      [false, undefined, false],
    ]);
  });

  it("flags an organizer's deleted recording and summary instead of offering them", async () => {
    const deletedAt = '2026-12-07T12:00:00Z';
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting_recording') {
        return queryPage([
          {
            meeting_and_occurrence_id: 'm1:1',
            deleted_at: deletedAt,
            sessions: [{ uuid: 's', start_time: yesterday, total_size: 1, share_url: 'https://zoom.example/rec/1' }],
          },
        ]);
      }
      if (params?.type === 'v1_past_meeting_summary')
        return queryPage([
          { id: 'summary-1', meeting_and_occurrence_id: 'm1:1', content: 'Notes', approved: false, requires_approval: true, deleted_at: deletedAt },
        ]);
      return queryPage([]);
    });
    const rows = [{ id: 'past-uid-1', meeting_and_occurrence_id: 'm1:1', start_time: yesterday, organizer: true }] as unknown as PastMeeting[];

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(rows[0]).toMatchObject({ recording_deleted: true, has_recording: false, ai_summary_deleted: true, has_ai_summary: false });
    expect(rows[0].recording_share_url).toBeUndefined();
    expect(rows[0].ai_summary_uid).toBeUndefined();
    expect(rows[0].ai_summary_awaiting_approval).toBeUndefined();
  });

  it('leaves the deleted flags off a meeting whose artifacts are intact', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting_recording') {
        return queryPage([
          { meeting_and_occurrence_id: 'm1:1', sessions: [{ uuid: 's', start_time: yesterday, total_size: 1, share_url: 'https://zoom.example/rec/1' }] },
        ]);
      }
      return queryPage([]);
    });
    const rows = [{ id: 'past-uid-1', meeting_and_occurrence_id: 'm1:1', start_time: yesterday }] as unknown as PastMeeting[];

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(rows[0].recording_deleted).toBeUndefined();
    expect(rows[0].ai_summary_deleted).toBeUndefined();
  });

  it('makes no request for rows without an occurrence id', async () => {
    await new UserService().attachPastMeetingArtifacts(req, [{ id: 'past-uid-1' } as unknown as PastMeeting], 'get_past_meetings');

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('UserService.getUserPastMeetings artifact flags', () => {
  const req = {} as unknown as Request;
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const pastMeeting = (id: string): Partial<PastMeeting> => ({
    id: `row-${id}`,
    meeting_and_occurrence_id: id,
    start_time: yesterday,
    scheduled_end_time: yesterday,
  });
  const recording = (id: string, shareUrl?: string) => ({
    meeting_and_occurrence_id: id,
    sessions: [{ uuid: 's', start_time: yesterday, total_size: 1, share_url: shareUrl }],
  });
  const summary = (id: string, overrides: Record<string, unknown> = {}) => ({
    id: `summary-${id}`,
    meeting_and_occurrence_id: id,
    content: 'Notes',
    approved: true,
    requires_approval: true,
    ...overrides,
  });

  let service: UserService;

  beforeEach(() => {
    proxyRequest.mockReset();
    getUsernameFromAuth.mockReset().mockResolvedValue(null);
    service = new UserService();
    Object.assign(service, {
      meetingService: {
        getMeetingProjectName: async (_req: Request, items: PastMeeting[]) => items,
        getCommitteeNameMap: async () => new Map<string, string>(),
      },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: PastMeeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: PastMeeting[]) => items,
      },
    });
  });

  function mockIndexes(meetings: Partial<PastMeeting>[], recordings: unknown[] | Error, summaries: unknown[] | Error): void {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting') return queryPage(meetings);
      if (params?.type === 'v1_past_meeting_recording') return recordings instanceof Error ? Promise.reject(recordings) : queryPage(recordings);
      if (params?.type === 'v1_past_meeting_summary') return summaries instanceof Error ? Promise.reject(summaries) : queryPage(summaries);
      return queryPage([]);
    });
  }

  it('flags recordings with a share URL, returns that URL, and flags visible summaries with content', async () => {
    mockIndexes(
      [pastMeeting('m1:1'), pastMeeting('m2:1'), pastMeeting('m3:1')],
      [recording('m1:1', 'https://zoom.example/rec/1'), recording('m2:1')],
      [summary('m1:1'), summary('m2:1', { approved: false }), summary('m3:1', { content: '', requires_approval: false })]
    );

    const result = await service.getUserPastMeetings(req, 'user@example.com', undefined, undefined, { includeArtifacts: true });

    expect(result.map((m) => [m.id, m.has_recording, m.recording_share_url, m.has_ai_summary])).toEqual([
      ['m1:1', true, 'https://zoom.example/rec/1', true],
      ['m2:1', false, undefined, false],
      ['m3:1', false, undefined, false],
    ]);
    expect(result.map((m) => m.ai_summary_awaiting_approval)).toEqual([false, undefined, undefined]);
    for (const type of ['v1_past_meeting_recording', 'v1_past_meeting_summary']) {
      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        expect.objectContaining({ type, tags: ['meeting_and_occurrence_id:m1:1', 'meeting_and_occurrence_id:m2:1', 'meeting_and_occurrence_id:m3:1'] })
      );
    }
  });

  it('reports a summary awaiting approval only to organizers', async () => {
    mockIndexes(
      [pastMeeting('invited:1'), pastMeeting('organized:1')],
      [],
      [summary('invited:1', { approved: false, uid: 'sum-invited' }), summary('organized:1', { approved: false, uid: 'sum-organized' })]
    );
    Object.assign(service, {
      accessCheckService: {
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: PastMeeting[]) =>
          items.map((m) => ({ ...m, organizer: m.id === 'organized:1', can_review_summary: m.id === 'organized:1' })),
      },
    });

    const result = await service.getUserPastMeetings(req, 'user@example.com', undefined, undefined, { includeArtifacts: true });

    expect(Object.fromEntries(result.map((m) => [m.id, m.has_ai_summary]))).toEqual({ 'invited:1': false, 'organized:1': true });
    expect(Object.fromEntries(result.map((m) => [m.id, m.ai_summary_awaiting_approval]))).toEqual({ 'invited:1': undefined, 'organized:1': true });
    expect(Object.fromEntries(result.map((m) => [m.id, m.ai_summary_uid]))).toEqual({ 'invited:1': undefined, 'organized:1': 'sum-organized' });
  });

  it('does not flag a whitespace-only summary', async () => {
    mockIndexes([pastMeeting('blank:1'), pastMeeting('real:1')], [], [summary('blank:1', { content: ' \n\t ' }), summary('real:1')]);

    const result = await service.getUserPastMeetings(req, 'user@example.com', undefined, undefined, { includeArtifacts: true });

    expect(Object.fromEntries(result.map((m) => [m.id, m.has_ai_summary]))).toEqual({ 'blank:1': false, 'real:1': true });
  });

  it('leaves only the failed flag undefined when one index lookup fails', async () => {
    mockIndexes([pastMeeting('m1:1')], new Error('recording index down'), [summary('m1:1')]);

    const [result] = await service.getUserPastMeetings(req, 'user@example.com', undefined, undefined, { includeArtifacts: true });

    expect(result.has_recording).toBeUndefined();
    expect(result.recording_share_url).toBeUndefined();
    expect(result.has_ai_summary).toBe(true);
  });

  it('adds artifacts and the viewer attendance to the latest past meetings when asked, and skips both otherwise', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting') return queryPage([pastMeeting('m1:1'), pastMeeting('m2:1')]);
      if (params?.type === 'v1_past_meeting_recording') return queryPage([recording('m1:1', 'https://zoom.example/rec/1')]);
      if (params?.type === 'v1_past_meeting_summary') return queryPage([summary('m2:1')]);
      if (params?.type === 'v1_past_meeting_participant') return queryPage([{ meeting_and_occurrence_id: 'm2:1', is_attended: true }]);
      return queryPage([]);
    });

    const result = await service.getUserLatestPastMeetings(req, undefined, undefined, {
      includeArtifacts: true,
      includeAttendance: true,
      email: 'user@example.com',
    });

    expect(result.map((m) => [m.id, m.has_recording, m.has_ai_summary, m.user_attended])).toEqual([
      ['m1:1', true, false, false],
      ['m2:1', false, true, true],
    ]);
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      expect.objectContaining({ type: 'v1_past_meeting_participant', tags: ['meeting_and_occurrence_id:m1:1', 'meeting_and_occurrence_id:m2:1'] })
    );

    proxyRequest.mockClear();
    const [plain] = await service.getUserLatestPastMeetings(req);
    const types = proxyRequest.mock.calls.map(([, , , , params]) => (params as { type?: string })?.type);
    expect(types).not.toContain('v1_past_meeting_recording');
    expect(types).not.toContain('v1_past_meeting_participant');
    expect(plain).not.toHaveProperty('has_recording');
    expect(plain).not.toHaveProperty('user_attended');
  });

  it('skips the artifact lookups and leaves the flags absent unless asked', async () => {
    mockIndexes([pastMeeting('m1:1')], [recording('m1:1', 'https://zoom.example/rec/1')], [summary('m1:1')]);

    const [result] = await service.getUserPastMeetings(req, 'user@example.com');

    const types = proxyRequest.mock.calls.map(([, , , , params]) => params?.type);
    expect(types).not.toContain('v1_past_meeting_recording');
    expect(types).not.toContain('v1_past_meeting_summary');
    expect(result).not.toHaveProperty('has_recording');
    expect(result).not.toHaveProperty('recording_share_url');
    expect(result).not.toHaveProperty('has_ai_summary');
  });

  it('queries at most 100 past meetings per request', async () => {
    const meetings = Array.from({ length: 150 }, (_, i) => pastMeeting(`m${i}:1`));
    mockIndexes(meetings, [], []);

    const result = await service.getUserPastMeetings(req, 'user@example.com', undefined, undefined, { includeArtifacts: true });

    const recordingCalls = proxyRequest.mock.calls.filter(([, , , , params]) => params?.type === 'v1_past_meeting_recording');
    expect(recordingCalls.map(([, , , , params]) => params.tags.length)).toEqual([100, 50]);
    expect(result.every((m) => m.has_recording === false)).toBe(true);
  });
});

describe('UserService meeting feeds committee names', () => {
  const req = {} as unknown as Request;
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const getCommitteeNameMap = vi.fn();
  let service: UserService;

  beforeEach(() => {
    proxyRequest.mockReset();
    getCommitteeNameMap.mockReset().mockResolvedValue(new Map([['c1', 'Board']]));
    getUsernameFromAuth.mockReset().mockResolvedValue(null);
    getEffectiveEmail.mockReset().mockReturnValue('');
    service = new UserService();
    Object.assign(service, {
      meetingService: { getMeetingProjectName: async (_req: Request, items: Meeting[]) => items, getCommitteeNameMap },
      accessCheckService: {
        addAccessToResources: async (_req: Request, items: Meeting[]) => items,
        addPastMeetingSummaryAccessToResources: async (_req: Request, items: Meeting[]) => items,
      },
    });
  });

  function mockFeed(type: string, rows: Partial<PastMeeting>[]): void {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) =>
      queryPage(params?.type === type ? rows : [])
    );
  }

  it('names upcoming meeting committees and keeps the uid of a committee the lookup missed', async () => {
    mockFeed('v1_meeting', [
      { id: 'm1', start_time: tomorrow, duration: 60, committees: [{ uid: 'c1' }, { uid: 'gone' }] },
      { id: 'm2', start_time: tomorrow, duration: 60 },
    ]);

    const meetings = await service.getUserMeetings(req);

    expect(getCommitteeNameMap).toHaveBeenCalledTimes(1);
    expect(meetings.find((m) => m.id === 'm1')?.committees).toEqual([{ uid: 'c1', name: 'Board' }, { uid: 'gone' }]);
    expect(meetings.find((m) => m.id === 'm2')?.committees).toBeUndefined();
  });

  it('names past meeting committees', async () => {
    mockFeed('v1_past_meeting', [{ meeting_and_occurrence_id: 'p1:1', start_time: yesterday, scheduled_end_time: yesterday, committees: [{ uid: 'c1' }] }]);

    const [meeting] = await service.getUserPastMeetings(req, '');

    expect(meeting.committees).toEqual([{ uid: 'c1', name: 'Board' }]);
  });

  it('names latest past meeting committees', async () => {
    mockFeed('v1_past_meeting', [{ meeting_and_occurrence_id: 'p1:1', start_time: yesterday, scheduled_end_time: yesterday, committees: [{ uid: 'c1' }] }]);

    const [meeting] = await service.getUserLatestPastMeetings(req);

    expect(meeting.committees).toEqual([{ uid: 'c1', name: 'Board' }]);
  });

  it('returns the feed with uid-only committees when the lookup finds nothing', async () => {
    getCommitteeNameMap.mockResolvedValue(new Map());
    mockFeed('v1_meeting', [{ id: 'm1', start_time: tomorrow, duration: 60, committees: [{ uid: 'c1' }] }]);

    const [meeting] = await service.getUserMeetings(req);

    expect(meeting.committees).toEqual([{ uid: 'c1' }]);
  });
});

describe('UserService past meeting transcript flag (#7046)', () => {
  const req = {} as unknown as Request;
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const row = (id: string, projectUid: string) =>
    ({ id: `row-${id}`, meeting_and_occurrence_id: id, project_uid: projectUid, start_time: yesterday }) as unknown as PastMeeting;
  const transcript = (id: string, overrides: Record<string, unknown> = {}) => ({
    meeting_and_occurrence_id: id,
    recording_files: [{ file_type: 'TRANSCRIPT', download_url: 'https://zoom.example/t/1' }],
    ...overrides,
  });
  const transcriptCalls = () => proxyRequest.mock.calls.filter(([, , , , params]) => params?.type === 'v1_past_meeting_transcript');

  function mockTranscripts(transcripts: unknown[] | Error): void {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting_transcript') return transcripts instanceof Error ? Promise.reject(transcripts) : queryPage(transcripts);
      return queryPage([]);
    });
  }

  beforeEach(() => {
    proxyRequest.mockReset();
  });

  it('flags only rows with a transcript that can be viewed', async () => {
    mockTranscripts([
      transcript('m1:1'),
      transcript('m2:1', { deleted_at: '2026-12-07T12:00:00Z' }),
      transcript('m3:1', { recording_files: [{ file_type: 'TIMELINE', download_url: 'https://zoom.example/tl/1' }] }),
      transcript('other:1'),
    ]);
    const rows = [row('m1:1', 'p1'), row('m2:1', 'p1'), row('m3:1', 'p1'), row('m4:1', 'p1')];

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(rows.map((m) => m.has_transcript)).toEqual([true, false, false, false]);
  });

  it('reads transcripts once, tagged by the projects of the rows', async () => {
    mockTranscripts([]);
    const rows = Array.from({ length: 150 }, (_, i) => row(`m${i}:1`, i % 2 ? 'p1' : 'p2'));

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(transcriptCalls()).toHaveLength(1);
    expect(transcriptCalls()[0][4]).toMatchObject({ tags: ['project_uid:p2', 'project_uid:p1'] });
    // The caller's own token filters the rows: no override may be passed, or links would show to people who can't read.
    expect(transcriptCalls()[0][0]).toBe(req);
    expect(transcriptCalls()[0]).toHaveLength(5);
  });

  it('leaves every row false, and the other flags set, when the transcript read fails', async () => {
    mockTranscripts(new Error('transcript index down'));
    const rows = [row('m1:1', 'p1')];

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(rows[0]).toMatchObject({ has_transcript: false, has_recording: false, has_ai_summary: false });
  });

  it('makes no transcript read for rows without a project', async () => {
    mockTranscripts([transcript('m1:1')]);
    const rows = [{ id: 'row', meeting_and_occurrence_id: 'm1:1', start_time: yesterday } as unknown as PastMeeting];

    await new UserService().attachPastMeetingArtifacts(req, rows, 'get_past_meetings');

    expect(transcriptCalls()).toHaveLength(0);
    expect(rows[0].has_transcript).toBe(false);
  });

  it('adds the flag to the user feed only when artifacts are asked for', async () => {
    proxyRequest.mockImplementation((_req: Request, _svc: string, _path: string, _method: string, params?: { type?: string }) => {
      if (params?.type === 'v1_past_meeting') return queryPage([{ ...row('m1:1', 'p1'), scheduled_end_time: yesterday }]);
      if (params?.type === 'v1_past_meeting_transcript') return queryPage([transcript('m1:1')]);
      return queryPage([]);
    });
    const service = new UserService();
    Object.assign(service, {
      meetingService: {
        getMeetingProjectName: async (_req: Request, items: PastMeeting[]) => items,
        getCommitteeNameMap: async () => new Map<string, string>(),
      },
      accessCheckService: { addPastMeetingSummaryAccessToResources: async (_req: Request, items: PastMeeting[]) => items },
    });

    const [plain] = await service.getUserPastMeetings(req, 'user@example.com');
    expect(plain).not.toHaveProperty('has_transcript');
    expect(transcriptCalls()).toHaveLength(0);

    const [flagged] = await service.getUserPastMeetings(req, 'user@example.com', undefined, undefined, { includeArtifacts: true });
    expect(flagged.has_transcript).toBe(true);
    expect(transcriptCalls()).toHaveLength(1);
  });
});
