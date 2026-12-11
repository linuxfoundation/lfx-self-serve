// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Real values, not hand-copied literals — so a future TTL retune (see LFXV2 #2241) can't leave
// this spec's assertions asserting a value the product no longer uses.
import { VALKEY_CACHE } from '../../../../../packages/shared/src/constants/valkey-cache.constants';
import {
  EMAIL_ALREADY_CONNECTED_MESSAGE,
  EMAIL_ALREADY_CONNECTED_STATUS,
  EMAIL_ALREADY_LINKED_MESSAGE,
  EMAIL_CALLBACK_ALREADY_LINKED_STATUS,
  EMAIL_CALLBACK_RETRY_REQUIRED_STATUS,
  EMAIL_CALLBACK_STATUS_PARAM,
  EMAIL_LINKED_SUPPORT_CONTEXT_PARAM,
  EMAIL_SEND_CODE_RATE_LIMIT_WINDOW_MS,
  EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX,
  EMAIL_SEND_CODE_USER_RATE_LIMIT_MAX,
  EMAIL_VERIFICATION_FAILED_ERROR,
  EMAIL_VERIFICATION_FAILED_MESSAGE,
  EMAIL_VERIFICATION_MIN_RESPONSE_MS,
  EMAIL_VERIFICATION_SENT_MESSAGE,
  IDENTITY_ALREADY_CONNECTED_STATUS,
} from '../../../../../packages/shared/src/constants/profile.constants';
// The real classifier — `@lfx-one/shared/utils` is mocked below, so link-failure specs opt into it.
import { isIdentityAlreadyLinkedError } from '../../../../../packages/shared/src/utils/identity.utils';

// Hoisted mocks — defined before any module is imported so vi.mock factories can reference them.
const {
  getUsernameFromAuthMock,
  getEffectiveUsernameMock,
  generateM2MTokenMock,
  getEffectiveEmailMock,
  getEffectiveSubMock,
  isImpersonatingMock,
  isIdentityAlreadyLinkedErrorMock,
  getLinuxForwardDomainMock,
  withMeetingInviteLockMock,
  populateApiGatewayTokenMock,
  objectStoreSvc,
  cdpSvc,
  userSvc,
  profileAuthSvc,
  emailVerificationSvc,
  forwardsSvc,
  enrollmentSvc,
  meetingPrefSvc,
  socialVerificationSvc,
  authStateSvc,
  linkedEmailSupportSvc,
  auth0Svc,
  auth0ToCdpProviderMap,
  cdpPlatformToTypeMap,
} = vi.hoisted(() => ({
  // Empty by default; suites that need provider mappings populate them and clear them afterwards.
  auth0ToCdpProviderMap: {} as Record<string, string>,
  cdpPlatformToTypeMap: {} as Record<string, string>,
  getUsernameFromAuthMock: vi.fn(),
  getEffectiveUsernameMock: vi.fn(),
  generateM2MTokenMock: vi.fn(),
  getEffectiveEmailMock: vi.fn(),
  getEffectiveSubMock: vi.fn(),
  isImpersonatingMock: vi.fn(() => false),
  isIdentityAlreadyLinkedErrorMock: vi.fn(() => false),
  getLinuxForwardDomainMock: vi.fn(() => 'linux.com'),
  withMeetingInviteLockMock: vi.fn((_req: unknown, _username: string, _ttlMs: number, fn: () => Promise<unknown>) => fn()),
  populateApiGatewayTokenMock: vi.fn(),
  meetingPrefSvc: {
    getMeetingInviteEmail: vi.fn(),
    setMeetingInviteEmail: vi.fn(),
  },
  objectStoreSvc: {
    uploadProfilePicture: vi.fn(),
    deleteProfilePicture: vi.fn(),
    ensureBucket: vi.fn(),
    readiness: vi.fn(),
  },
  cdpSvc: {
    getIdentitiesForUser: vi.fn(),
    getMemberIdentitiesForUser: vi.fn(),
    verifyIdentityForUser: vi.fn(),
    verifyIdentity: vi.fn(),
    rejectIdentityForUser: vi.fn(),
    createIdentity: vi.fn(),
    runMemberIdentityWrites: vi.fn(),
  },
  auth0Svc: {
    getUserIdentities: vi.fn(),
  },
  userSvc: {
    updateUserMetadata: vi.fn(),
    getUserInfo: vi.fn(),
    syncVerifiedEmailToUserService: vi.fn(),
  },
  profileAuthSvc: {
    isProfileAuthConfigured: vi.fn(() => false),
    getManagementToken: vi.fn(),
    getAuthorizationUrl: vi.fn(),
    exchangeCodeForToken: vi.fn(),
    decodeAndValidateSub: vi.fn(),
    storeManagementToken: vi.fn(),
  },
  emailVerificationSvc: {
    getUserEmails: vi.fn(),
    setPrimaryEmail: vi.fn(),
    sendPasswordResetLink: vi.fn(),
    sendVerificationCode: vi.fn(),
    resolveEmailToUsername: vi.fn(),
    resolveEmailToSub: vi.fn(),
    verifyOtp: vi.fn(),
    linkIdentity: vi.fn(),
    listIdentities: vi.fn(),
    unlinkIdentity: vi.fn(),
    addAlias: vi.fn(),
  },
  forwardsSvc: {
    getForward: vi.fn(),
    checkAlias: vi.fn(),
    setTarget: vi.fn(),
  },
  enrollmentSvc: {
    hasLinuxComAddon: vi.fn(),
  },
  socialVerificationSvc: {
    validateState: vi.fn(() => true),
    clearState: vi.fn(),
    exchangeCodeForToken: vi.fn(),
    isValidProvider: vi.fn(() => true),
    getAuthorizeUrl: vi.fn(() => 'https://auth.example.com/authorize'),
    storePendingSocialConnect: vi.fn(),
    storeConnectReturnTo: vi.fn(),
    getConnectReturnTo: vi.fn(),
    clearConnectReturnTo: vi.fn(),
    getPendingSocialConnect: vi.fn(),
    clearPendingSocialConnect: vi.fn(),
  },
  linkedEmailSupportSvc: { issue: vi.fn(), consume: vi.fn() },
  authStateSvc: {
    issue: vi.fn(),
    consume: vi.fn(),
  },
}));

// The `@lfx-one/shared/*` path alias isn't wired into the server-side vitest config.
vi.mock('@lfx-one/shared/constants', () => ({
  ACCOUNT_BASE_PATH: '/account',
  ACCOUNT_IDENTITIES_PATH: '/account/identities',
  ACCOUNT_LINUX_EMAIL_PATH: '/account/linux-email',
  ACCOUNT_PERSONAL_INFORMATION_PATH: '/account/personal-information',
  ALLOWED_AVATAR_MIME_TYPES: ['image/png', 'image/jpeg', 'image/webp'],
  AUTH0_LINKED_ONLY_IDENTITY_COMBOS: new Set(['gitlab+username']),
  AUTH0_TO_CDP_PROVIDER_MAP: auth0ToCdpProviderMap,
  CDP_DISPLAYABLE_IDENTITY_COMBOS: new Set(['github+username', 'linkedin+email', 'email+email', 'google+email']),
  CDP_PLATFORM_ICONS: { email: 'fa-light fa-envelope', gitlab: 'fa-brands fa-gitlab', google: 'fa-brands fa-google' },
  CDP_PLATFORM_TO_TYPE_MAP: cdpPlatformToTypeMap,
  // The real reverse map holds gitlab → gitlab (the connection name); unlink must still send `oauth2`.
  CDP_TO_AUTH0_PROVIDER_MAP: { gitlab: 'gitlab' },
  EMAIL_ALREADY_CONNECTED_MESSAGE,
  EMAIL_ALREADY_CONNECTED_STATUS,
  EMAIL_ALREADY_LINKED_MESSAGE,
  EMAIL_CALLBACK_ALREADY_LINKED_STATUS,
  EMAIL_CALLBACK_RETRY_REQUIRED_STATUS,
  EMAIL_CALLBACK_STATUS_PARAM,
  EMAIL_LINKED_SUPPORT_CONTEXT_PARAM,
  EMAIL_REGEX: /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/,
  EMAIL_VERIFICATION_SENT_MESSAGE,
  EMAIL_VERIFICATION_FAILED_ERROR,
  EMAIL_VERIFICATION_FAILED_MESSAGE,
  EMAIL_VERIFICATION_MIN_RESPONSE_MS,
  EMAIL_SEND_CODE_RATE_LIMIT_WINDOW_MS,
  EMAIL_SEND_CODE_USER_RATE_LIMIT_MAX,
  EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX,
  // Only the member the write path sets. This factory replaces the module wholesale, so a name the
  // controller reads and this list omits fails as an undefined export rather than a wrong value.
  ERROR_CODES: { SERVICE_ADVISORY: 'SERVICE_ADVISORY' },
  GITLAB_AUTH0_CONNECTION: 'gitlab',
  GITLAB_AUTH0_PROVIDER: 'oauth2',
  IDENTITY_ALREADY_CONNECTED_STATUS,
  IDENTITY_LINKED_STATUS: 'identity_linked',
  PURCHASE_LINUX_URL: 'https://example.com',
  SOCIAL_AUTH_CANCELLED_ERROR: 'social_auth_cancelled',
  VALKEY_CACHE,
  PROFILE_EMAIL_PATH: '/profile/email',
  PROFILE_EMAILS_PATH: '/profile/emails',
  PROFILE_PASSWORD_PATH: '/profile/password',
  PROFILE_SETTINGS_PATH: '/profile/settings',
}));
vi.mock('@lfx-one/shared/interfaces', () => ({}));
// validation.helper pulls in a heavy shared/constants + shared/enums graph; stub it
// wholesale so only the controller's getStringQueryParam usage loads.
vi.mock('../helpers/validation.helper', () => ({
  getStringQueryParam: vi.fn((req: any, key: string) => (typeof req.query?.[key] === 'string' ? req.query[key] : undefined)),
}));
vi.mock('@lfx-one/shared/utils', () => ({
  isIdentityAlreadyLinkedError: isIdentityAlreadyLinkedErrorMock,
  maskIdentifierForLogs: (value: string | null | undefined) => (value ? `${value.slice(0, 2)}***` : ''),
  isMeetingInvitePrimarySentinel: (value: string | null | undefined) => (value ?? '').trim().toLowerCase() === 'primary',
  emailsEqual: (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase(),
}));

vi.mock('../utils/auth-helper', () => ({
  getUsernameFromAuth: getUsernameFromAuthMock,
  getEffectiveEmail: getEffectiveEmailMock,
  getEffectiveSub: getEffectiveSubMock,
  getEffectiveUsername: getEffectiveUsernameMock,
  isImpersonating: isImpersonatingMock,
}));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: generateM2MTokenMock }));
// The callback path populates the gateway audience token through the shared helper (the helper owns
// the API_GW_AUDIENCE/env wiring and the session cache) — mocked so no real Auth0 call leaves the unit test.
vi.mock('../utils/refresh-token-exchange.util', () => ({ populateApiGatewayToken: populateApiGatewayTokenMock }));
// Unit-tested separately in meeting-invite-lock.spec.ts — here it's a passthrough so controller specs exercise
// the wrapped logic without needing a real/mocked Valkey backend.
vi.mock('../utils/meeting-invite-lock', () => ({
  withMeetingInviteLock: withMeetingInviteLockMock,
}));
vi.mock('../helpers/linux-forward.helper', () => ({ getLinuxForwardDomain: getLinuxForwardDomainMock }));
vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../services/auth0.service', () => ({
  Auth0Service: vi.fn(function () {
    return auth0Svc;
  }),
}));
vi.mock('../services/cdp.service', () => ({
  CdpService: vi.fn(function () {
    return cdpSvc;
  }),
}));
vi.mock('../services/email-verification.service', () => ({
  EmailVerificationService: vi.fn(function () {
    return emailVerificationSvc;
  }),
}));
vi.mock('../services/enrollment.service', () => ({
  EnrollmentService: vi.fn(function () {
    return enrollmentSvc;
  }),
}));
vi.mock('../services/forwards.service', () => ({
  ForwardsService: vi.fn(function () {
    return forwardsSvc;
  }),
}));
vi.mock('../services/meeting-preference.service', () => ({
  MeetingPreferenceService: vi.fn(function () {
    return meetingPrefSvc;
  }),
}));
vi.mock('../services/social-verification.service', () => ({
  SocialVerificationService: vi.fn(function () {
    return socialVerificationSvc;
  }),
}));
vi.mock('../services/object-store.service', () => ({
  ObjectStoreService: vi.fn(function () {
    return objectStoreSvc;
  }),
}));
vi.mock('../services/profile-auth.service', () => ({
  ProfileAuthService: vi.fn(function () {
    return profileAuthSvc;
  }),
}));
vi.mock('../services/linked-email-support.service', () => ({ linkedEmailSupportService: linkedEmailSupportSvc }));
vi.mock('../services/auth-state.service', () => ({
  authStateService: authStateSvc,
}));
vi.mock('../services/user.service', () => ({
  UserService: vi.fn(function () {
    return userSvc;
  }),
}));

import { ProfileController } from './profile.controller';
import { logger } from '../services/logger.service';

function buildReq(overrides: Record<string, unknown> = {}): any {
  return {
    headers: { 'content-type': 'image/png', 'content-length': '3' },
    body: Buffer.from('img'),
    path: '/api/profile/picture-upload',
    log: {},
    ...overrides,
  };
}

function buildRes(): any {
  return { set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), json: vi.fn(), send: vi.fn(), redirect: vi.fn() };
}

describe('ProfileController.uploadProfilePicture', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['M2M_AUTH_ISSUER_BASE_URL'] = 'https://auth.example.com/';
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getUsernameFromAuthMock.mockResolvedValue('testuser');
    controller = new ProfileController();
  });

  it('rejects unauthenticated requests without touching the object store', async () => {
    getUsernameFromAuthMock.mockResolvedValue(undefined);
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    expect(objectStoreSvc.uploadProfilePicture).not.toHaveBeenCalled();
  });

  it('rejects a disallowed content type before reading the body', async () => {
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq({ headers: { 'content-type': 'application/pdf' } }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    expect(objectStoreSvc.uploadProfilePicture).not.toHaveBeenCalled();
  });

  it('rejects a disallowed content type when the header arrives as an array (proxied/duplicate header)', async () => {
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq({ headers: { 'content-type': ['application/pdf', 'image/png'] } }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    expect(objectStoreSvc.uploadProfilePicture).not.toHaveBeenCalled();
  });

  it('rejects an empty body', async () => {
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq({ body: Buffer.alloc(0) }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    expect(objectStoreSvc.uploadProfilePicture).not.toHaveBeenCalled();
  });

  it('uploads to the object store then persists the URL via updateUserMetadata, responding 201', async () => {
    objectStoreSvc.uploadProfilePicture.mockResolvedValue({ url: 'https://cdn.example.com/avatars/testuser?v=1' });
    userSvc.updateUserMetadata.mockResolvedValue({ success: true });
    const res = buildRes();
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq(), res, next);

    expect(objectStoreSvc.uploadProfilePicture).toHaveBeenCalledWith(expect.anything(), 'testuser', expect.any(Buffer), 'image/png');
    expect(userSvc.updateUserMetadata).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ username: 'testuser', user_metadata: { picture: 'https://cdn.example.com/avatars/testuser?v=1' } })
    );
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ success: true, public_url: 'https://cdn.example.com/avatars/testuser?v=1' });
    expect(next).not.toHaveBeenCalled();
  });

  it('surfaces a CDN_NOT_CONFIGURED error when the object store returns a null url (degraded mode)', async () => {
    objectStoreSvc.uploadProfilePicture.mockResolvedValue({ url: null });
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'CDN_NOT_CONFIGURED' }));
    expect(userSvc.updateUserMetadata).not.toHaveBeenCalled();
  });

  it('routes an updateUserMetadata failure through mapUserMetadataUpdateError', async () => {
    objectStoreSvc.uploadProfilePicture.mockResolvedValue({ url: 'https://cdn.example.com/avatars/testuser?v=1' });
    userSvc.updateUserMetadata.mockResolvedValue({ success: false, error: 'something broke' });
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'INTERNAL_ERROR', statusCode: 500 }));
  });

  it('responds 403 management_token_required when Flow C is configured but no management token is in session', async () => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq(), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'management_token_required',
      message: 'Profile authorization required',
      authorize_url: '/api/profile/auth/start?returnTo=%2Fprofile',
    });
    expect(objectStoreSvc.uploadProfilePicture).not.toHaveBeenCalled();
    expect(userSvc.updateUserMetadata).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['the Personal information page', 'https://app.example/account/personal-information', '/account/personal-information'],
    ['a hub tab', 'https://app.example/profile/identities', '/profile'],
    ['another allowlisted page', 'https://app.example/account/identities', '/profile'],
    ['another host', 'https://evil.example/account/personal-information?next=//evil.example', '/account/personal-information'],
    ['a malformed referer', 'http://[::1', '/profile'],
  ])('returns Flow C from %s to the page that hosts the profile form', async (_page, referer, returnTo) => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();

    await controller.uploadProfilePicture(buildReq({ headers: { 'content-type': 'image/png', 'content-length': '3', referer } }), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ authorize_url: `/api/profile/auth/start?returnTo=${encodeURIComponent(returnTo)}` }));
  });

  it('propagates an object-store upload failure via next(error)', async () => {
    const uploadError = new Error('put failed');
    objectStoreSvc.uploadProfilePicture.mockRejectedValue(uploadError);
    const res = buildRes();
    const next = vi.fn();

    await controller.uploadProfilePicture(buildReq(), res, next);

    expect(next).toHaveBeenCalledWith(uploadError);
    expect(res.status).not.toHaveBeenCalled();
    expect(userSvc.updateUserMetadata).not.toHaveBeenCalled();
  });
});

describe('ProfileController.deleteProfilePicture', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env['M2M_AUTH_ISSUER_BASE_URL'] = 'https://auth.example.com/';
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getUsernameFromAuthMock.mockResolvedValue('testuser');
    userSvc.updateUserMetadata.mockResolvedValue({ success: true });
    objectStoreSvc.deleteProfilePicture.mockResolvedValue(undefined);
    controller = new ProfileController();
  });

  it('deletes the uploaded object, then saves an empty picture, responding 204', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.deleteProfilePicture(buildReq(), res, next);

    expect(objectStoreSvc.deleteProfilePicture).toHaveBeenCalledWith(expect.anything(), 'testuser');
    expect(userSvc.updateUserMetadata).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ username: 'testuser', user_metadata: { picture: '' } })
    );
    expect(objectStoreSvc.deleteProfilePicture.mock.invocationCallOrder[0]).toBeLessThan(userSvc.updateUserMetadata.mock.invocationCallOrder[0]);
    expect(res.status).toHaveBeenCalledWith(204);
    expect(next).not.toHaveBeenCalled();
  });

  it('fails without touching the picture when the object delete fails, so a removal is never reported while the photo is public', async () => {
    const deleteError = new Error('delete denied');
    objectStoreSvc.deleteProfilePicture.mockRejectedValue(deleteError);
    const res = buildRes();
    const next = vi.fn();

    await controller.deleteProfilePicture(buildReq(), res, next);

    expect(next).toHaveBeenCalledWith(deleteError);
    expect(userSvc.updateUserMetadata).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('routes a failed picture update through mapUserMetadataUpdateError, leaving a retry to finish it', async () => {
    userSvc.updateUserMetadata.mockResolvedValue({ success: false, error: 'something broke' });
    const next = vi.fn();

    await controller.deleteProfilePicture(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'INTERNAL_ERROR', statusCode: 500 }));
  });

  it('fails with a config error when no M2M issuer is set and Flow C is off', async () => {
    process.env['M2M_AUTH_ISSUER_BASE_URL'] = '';
    const next = vi.fn();

    await controller.deleteProfilePicture(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'M2M_ISSUER_NOT_CONFIGURED' }));
    expect(objectStoreSvc.deleteProfilePicture).not.toHaveBeenCalled();
  });

  it('responds 403 management_token_required when Flow C is configured but no management token is in session', async () => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();

    await controller.deleteProfilePicture(buildReq({ headers: { referer: 'https://app.example/account/personal-information' } }), res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'management_token_required', authorize_url: '/api/profile/auth/start?returnTo=%2Faccount%2Fpersonal-information' })
    );
    expect(userSvc.updateUserMetadata).not.toHaveBeenCalled();
    expect(objectStoreSvc.deleteProfilePicture).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated requests without touching the profile', async () => {
    getUsernameFromAuthMock.mockResolvedValue(undefined);
    const next = vi.fn();

    await controller.deleteProfilePicture(buildReq(), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    expect(userSvc.updateUserMetadata).not.toHaveBeenCalled();
  });
});

describe('ProfileController.getMeetingInviteEmail', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProfileController();
  });

  // Plain SERVICE_UNAVAILABLE, unlike the write path below. `extractErrorMessage` reads a 5xx body
  // only under SERVICE_ADVISORY, and setting it here would buy nothing: the caller swallows this
  // response into an `inviteLoadFailed` flag and renders its own copy, so the message reaches nobody.
  it('responds 503 without calling the meeting service when the v1 api-gateway token is missing', async () => {
    const next = vi.fn();

    await controller.getMeetingInviteEmail(buildReq({ apiGatewayToken: undefined }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE', statusCode: 503 }));
    expect(meetingPrefSvc.getMeetingInviteEmail).not.toHaveBeenCalled();
  });

  it('returns the override when the meeting service resolves one', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'invite@example.com' });
    const res = buildRes();
    const next = vi.fn();

    await controller.getMeetingInviteEmail(buildReq({ apiGatewayToken: 'v1-token' }), res, next);

    expect(meetingPrefSvc.getMeetingInviteEmail).toHaveBeenCalledWith(expect.anything(), 'v1-token');
    expect(res.json).toHaveBeenCalledWith({ email_id: 'id-1', email: 'invite@example.com' });
    expect(next).not.toHaveBeenCalled();
  });

  it('propagates a 503 rather than normalizing a failed fetch to the no-override shape', async () => {
    // The service returns null only on failure — a confirmed no-override comes back as a non-null
    // `{ email_id: null, email: null }`. Normalizing null to that same shape would make a real
    // outage indistinguishable from "no override" to the client, silently disabling its
    // delete/remove fail-closed guard.
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.getMeetingInviteEmail(buildReq({ apiGatewayToken: 'v1-token' }), res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE', statusCode: 503 }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('propagates an unexpected service rejection via next(error)', async () => {
    const boom = new Error('meeting service exploded');
    meetingPrefSvc.getMeetingInviteEmail.mockRejectedValue(boom);
    const res = buildRes();
    const next = vi.fn();

    await controller.getMeetingInviteEmail(buildReq({ apiGatewayToken: 'v1-token' }), res, next);

    expect(next).toHaveBeenCalledWith(boom);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('ProfileController.setMeetingInviteEmail', () => {
  let controller: ProfileController;

  function buildSetReq(body: unknown, overrides: Record<string, unknown> = {}): any {
    return buildReq({ body, path: '/api/profile/emails/meeting-invite', apiGatewayToken: 'v1-token', ...overrides });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getUsernameFromAuthMock.mockResolvedValue('testuser');
    controller = new ProfileController();
  });

  it('rejects with a 400 instead of silently skipping the lock when the username cannot be resolved', async () => {
    getUsernameFromAuthMock.mockResolvedValue(undefined);
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invitee@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR', statusCode: 400 }));
    expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
    expect(withMeetingInviteLockMock).not.toHaveBeenCalled();
  });

  it('rejects a missing email with a 400 instead of reaching the service', async () => {
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR', statusCode: 400 }));
    expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
  });

  it('coerces a non-string email to a 400 rather than throwing a 500', async () => {
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: { address: 'nope' } }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR', statusCode: 400 }));
    expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
  });

  it('rejects a malformed email address with a 400', async () => {
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'not-an-email' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR', statusCode: 400 }));
    expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
  });

  it('lets the reset sentinel through the email-format gate', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: true, data: { email_id: null, email: null } });
    const res = buildRes();
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'primary' }), res, next);

    expect(meetingPrefSvc.setMeetingInviteEmail).toHaveBeenCalledWith(expect.anything(), 'v1-token', 'primary');
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ email_id: null, email: null });
    expect(next).not.toHaveBeenCalled();
  });

  // SERVICE_ADVISORY, not SERVICE_UNAVAILABLE — the code is what carries this message past the
  // frontend's blanket 5xx skip and into the toast. All three write-path 503s below assert it for
  // the same reason; a status alone could not, since a forwarded upstream 503 shares it.
  it('responds 503 without calling the meeting service when the v1 api-gateway token is missing', async () => {
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }, { apiGatewayToken: undefined }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_ADVISORY', statusCode: 503 }));
    expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
  });

  it('responds 200 with the updated preference on success', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: true, data: { email_id: 'id-2', email: 'invite@example.com' } });
    const res = buildRes();
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), res, next);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ email_id: 'id-2', email: 'invite@example.com' });
    expect(next).not.toHaveBeenCalled();
    expect(withMeetingInviteLockMock).toHaveBeenCalledWith(expect.anything(), 'testuser', VALKEY_CACHE.MEETING_INVITE_SET_LOCK_TTL_MS, expect.any(Function));
  });

  it('maps a validation failure to a 400 carrying the actionable message, not the raw upstream error', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false, reason: 'validation', error: 'email_id not found' });
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'VALIDATION_ERROR',
        statusCode: 400,
        message: 'This email is not an active, verified address on your account yet. Choose a different email, or verify it and try again.',
      })
    );
  });

  it('maps a sync_pending failure to a 503 with retry copy', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false, reason: 'sync_pending' });
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SERVICE_ADVISORY',
        statusCode: 503,
        message: 'This email was added recently and is not ready to use yet. Please try again in a few minutes.',
      })
    );
  });

  it('maps an unavailable failure to a 503 naming the meeting service', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false, reason: 'unavailable' });
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SERVICE_ADVISORY',
        statusCode: 503,
        message: 'The meeting service is temporarily unavailable. Please try again in a few minutes.',
      })
    );
  });

  it('maps an upstream failure to a 502', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false, reason: 'upstream' });
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'BAD_GATEWAY', statusCode: 502 }));
  });

  it('falls back to a 502 when the service reports failure without a reason', async () => {
    meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false });
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'BAD_GATEWAY', statusCode: 502 }));
  });

  it('surfaces a lock-contention rejection as a 409 without calling the meeting service', async () => {
    withMeetingInviteLockMock.mockRejectedValueOnce(Object.assign(new Error('conflicting request'), { statusCode: 409, code: 'LOCK_CONTENTION' }));
    const next = vi.fn();

    await controller.setMeetingInviteEmail(buildSetReq({ email: 'invite@example.com' }), buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409, code: 'LOCK_CONTENTION' }));
    expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
  });
});

describe('ProfileController.rejectIdentity — meeting-invite guard (Copilot review, PR #1073)', () => {
  let controller: ProfileController;

  // Synthetic (auth0:-prefixed) identityId — skips the CDP rejection call so these tests can focus
  // on the meeting-invite guard added ahead of it.
  function buildRejectReq(body: unknown, overrides: Record<string, unknown> = {}): any {
    return buildReq({
      params: { identityId: 'auth0:user-1' },
      body,
      path: '/api/profile/identities/auth0:user-1',
      apiGatewayToken: 'v1-token',
      ...overrides,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getUsernameFromAuthMock.mockResolvedValue('testuser');
    getEffectiveUsernameMock.mockReturnValue('testuser');
    controller = new ProfileController();
  });

  it('fails closed with a 401, touching no CDP record, when no IdP-asserted LFID resolves', async () => {
    // A claimless session resolves to null through both helpers (getUsernameFromAuth delegates).
    getUsernameFromAuthMock.mockResolvedValue(null);
    getEffectiveUsernameMock.mockReturnValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({}), res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(cdpSvc.rejectIdentityForUser).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('skips the guard entirely for a non-email identity removal (no email in the body)', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({}), res, next);

    expect(meetingPrefSvc.getMeetingInviteEmail).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
    expect(withMeetingInviteLockMock).not.toHaveBeenCalled();
  });

  it('blocks removal with a 409 when the address matches the active meeting-invite email (case-insensitive)', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'invite@example.com' });
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({ email: 'Invite@Example.com' }), res, next);

    expect(meetingPrefSvc.getMeetingInviteEmail).toHaveBeenCalledWith(expect.anything(), 'v1-token');
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: 'meeting_invite_email_active',
      message: 'This email is set to receive meeting invitations. Choose a different meeting-invitation email before removing it.',
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('fails closed with a 409 when there is no v1 api-gateway token to check the preference with', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({ email: 'someone@example.com' }, { apiGatewayToken: undefined }), res, next);

    expect(meetingPrefSvc.getMeetingInviteEmail).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      error: 'meeting_invite_email_active',
      message: 'Could not confirm your meeting-invitation email. Please try again.',
    });
  });

  it('fails closed with a 409 when the preference lookup itself fails (service returns null)', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({ email: 'someone@example.com' }), res, next);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'Could not confirm your meeting-invitation email. Please try again.' }));
  });

  it('allows removal when the address does not match the active meeting-invite email', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'other@example.com' });
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({ email: 'someone@example.com' }), res, next);

    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
    expect(withMeetingInviteLockMock).toHaveBeenCalledWith(expect.anything(), 'testuser', VALKEY_CACHE.MEETING_INVITE_LOCK_TTL_MS, expect.any(Function));
  });

  it.each(['email', 'google'])('preserves the primary CDP row when removing a %s identity on that address', async (provider) => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'other@example.com' });
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'dev@example.com', alternate_emails: [] });
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(
      buildRejectReq({ provider, email: 'Dev@Example.com' }, { params: { identityId: 'cdp-primary' }, path: '/api/profile/identities/cdp-primary' }),
      res,
      next
    );

    expect(cdpSvc.rejectIdentityForUser).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a LinkedIn CDP row even when its email matches the account primary', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'other@example.com' });
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'dev@example.com', alternate_emails: [] });
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(
      buildRejectReq(
        { provider: 'linkedin', email: 'Dev@Example.com' },
        { params: { identityId: 'cdp-linkedin' }, path: '/api/profile/identities/cdp-linkedin' }
      ),
      res,
      next
    );

    expect(cdpSvc.rejectIdentityForUser).toHaveBeenCalledWith(expect.anything(), 'testuser', 'cdp-linkedin');
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
  });

  it('still rejects the CDP row when the removed address is not the account primary', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'other@example.com' });
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'dev@example.com', alternate_emails: [] });
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(
      buildRejectReq({ email: 'alt@example.com' }, { params: { identityId: 'cdp-alt' }, path: '/api/profile/identities/cdp-alt' }),
      res,
      next
    );

    expect(cdpSvc.rejectIdentityForUser).toHaveBeenCalledWith(expect.anything(), 'testuser', 'cdp-alt');
    expect(res.json).toHaveBeenCalledWith({ success: true });
  });

  // #4523: the CDP reject can wait behind the member's queued reconcile writes, so it must not run
  // while the meeting-invite lock (and its TTL) is held.
  it('runs the CDP reject only after the meeting-invite lock is released', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'other@example.com' });
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'dev@example.com', alternate_emails: [] });
    let lockHeld = false;
    withMeetingInviteLockMock.mockImplementationOnce(async (_req: unknown, _username: string, _ttlMs: number, fn: () => Promise<unknown>) => {
      lockHeld = true;
      try {
        return await fn();
      } finally {
        lockHeld = false;
      }
    });
    const lockHeldDuringReject: boolean[] = [];
    cdpSvc.rejectIdentityForUser.mockImplementationOnce(async () => {
      lockHeldDuringReject.push(lockHeld);
    });
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(
      buildRejectReq({ email: 'alt@example.com' }, { params: { identityId: 'cdp-alt' }, path: '/api/profile/identities/cdp-alt' }),
      res,
      next
    );

    expect(lockHeldDuringReject).toEqual([false]);
    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(next).not.toHaveBeenCalled();
  });

  it('surfaces a lock-contention rejection as a 409 without rejecting the identity', async () => {
    meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-1', email: 'other@example.com' });
    withMeetingInviteLockMock.mockRejectedValueOnce(Object.assign(new Error('conflicting request'), { statusCode: 409, code: 'LOCK_CONTENTION' }));
    const res = buildRes();
    const next = vi.fn();

    await controller.rejectIdentity(buildRejectReq({ email: 'someone@example.com' }), res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 409, code: 'LOCK_CONTENTION' }));
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('ProfileController.getLinuxAlias', () => {
  let controller: ProfileController;

  const claimedEmails = { primary_email: 'user@example.com', alternate_emails: [{ email: 'alias@linux.com' }] };

  beforeEach(() => {
    vi.clearAllMocks();
    getLinuxForwardDomainMock.mockReturnValue('linux.com');
    getEffectiveSubMock.mockReturnValue('auth0|user123');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    isImpersonatingMock.mockReturnValue(false);
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    emailVerificationSvc.getUserEmails.mockResolvedValue(claimedEmails);
    controller = new ProfileController();
  });

  it('reports forwardAuthRequired without authorizeUrl when Flow C is not configured', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.getLinuxAlias(buildReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ state: 'claimed', forwardAuthRequired: true }));
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('authorizeUrl');
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('forwardUnavailableDuringImpersonation');
    expect(forwardsSvc.getForward).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('reports forwardAuthRequired with authorizeUrl when Flow C is configured but no management token is in session', async () => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    const res = buildRes();
    const next = vi.fn();

    await controller.getLinuxAlias(buildReq({ headers: { referer: '/profile/linux-email' } }), res, next);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        state: 'claimed',
        forwardAuthRequired: true,
        authorizeUrl: '/api/profile/auth/start?returnTo=%2Fprofile%2Flinux-email',
      })
    );
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('forwardUnavailableDuringImpersonation');
  });

  it('omits forwardAuthRequired and reads the forward target when a management token is present', async () => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    forwardsSvc.getForward.mockResolvedValue({ target_email: 'forward@example.com' });
    const res = buildRes();
    const next = vi.fn();

    await controller.getLinuxAlias(buildReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ state: 'claimed', forwardTo: 'forward@example.com' }));
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('forwardAuthRequired');
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('forwardUnavailableDuringImpersonation');
  });

  it('degrades to service_unavailable when a management token is present but the forward is unreadable', async () => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    forwardsSvc.getForward.mockResolvedValue(null);
    const res = buildRes();
    const next = vi.fn();

    await controller.getLinuxAlias(buildReq(), res, next);

    expect(res.json).toHaveBeenCalledWith({
      state: 'service_unavailable',
      domain: 'linux.com',
      alias: null,
      email: null,
      forwardTo: null,
      primaryEmail: null,
    });
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('forwardAuthRequired');
    expect(next).not.toHaveBeenCalled();
  });

  // lfx-self-serve-ops#2006: an admin inspecting this response during impersonation (as happened
  // in the reported ticket) must be able to tell "suppressed for impersonation" apart from
  // "genuinely unset" or "unreadable" from the response alone, without separately knowing the
  // request was impersonated.
  it('suppresses forwardAuthRequired during impersonation even without a management token, and flags forwardUnavailableDuringImpersonation', async () => {
    isImpersonatingMock.mockReturnValue(true);
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    const res = buildRes();
    const next = vi.fn();

    await controller.getLinuxAlias(buildReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ state: 'claimed', forwardTo: null, forwardUnavailableDuringImpersonation: true }));
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('forwardAuthRequired');
    expect(forwardsSvc.getForward).not.toHaveBeenCalled();
  });
});

describe('ProfileController Linux.com forward target ownership', () => {
  let controller: ProfileController;

  const forwardDomain = 'alias.example';
  const ownedEmails = {
    primary_email: 'User@Example.com',
    alternate_emails: [
      { email: 'verified-alt@example.com', verified: true },
      { email: 'unverified-alt@example.com', verified: false },
    ],
  };

  const claimReq = (forwardTo: string): any => buildReq({ body: { alias: 'myalias', forwardTo }, path: '/api/profile/linux-email/claim' });
  const updateReq = (forwardTo: string): any => buildReq({ body: { forwardTo }, path: '/api/profile/linux-email/forward' });

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(auth0ToCdpProviderMap, { 'google-oauth2': 'google', github: 'github', email: 'email' });
    Object.assign(cdpPlatformToTypeMap, { google: 'email', email: 'email', github: 'username' });
    getLinuxForwardDomainMock.mockReturnValue(forwardDomain);
    getEffectiveSubMock.mockReturnValue('auth0|user123');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    enrollmentSvc.hasLinuxComAddon.mockResolvedValue(true);
    forwardsSvc.checkAlias.mockResolvedValue({ exists: false });
    forwardsSvc.setTarget.mockImplementation(async (_req: unknown, _token: string, target: string) => ({ target_email: target }));
    emailVerificationSvc.addAlias.mockResolvedValue({ success: true, email: `myalias@${forwardDomain}` });
    emailVerificationSvc.getUserEmails.mockResolvedValue(ownedEmails);
    emailVerificationSvc.listIdentities.mockResolvedValue([]);
    controller = new ProfileController();
  });

  afterEach(() => {
    for (const map of [auth0ToCdpProviderMap, cdpPlatformToTypeMap]) {
      for (const key of Object.keys(map)) {
        delete map[key];
      }
    }
  });

  describe('claimLinuxAlias', () => {
    it('rejects a target the caller does not own before claiming the alias', async () => {
      const res = buildRes();
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('someone-else@example.org'), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
      expect(emailVerificationSvc.addAlias).not.toHaveBeenCalled();
      expect(forwardsSvc.setTarget).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('accepts the primary email case-insensitively and forwards to the stored address', async () => {
      const res = buildRes();
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('  USER@example.COM '), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(emailVerificationSvc.getUserEmails).toHaveBeenCalledWith(expect.anything(), 'auth0|user123');
      expect(forwardsSvc.setTarget).toHaveBeenCalledWith(expect.anything(), 'mgmt-token', 'User@Example.com', forwardDomain);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ state: 'claimed', forwardTo: 'User@Example.com' }));
    });

    it('accepts a verified alternate email', async () => {
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('verified-alt@example.com'), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(forwardsSvc.setTarget).toHaveBeenCalledWith(expect.anything(), 'mgmt-token', 'verified-alt@example.com', forwardDomain);
    });

    it('rejects an unverified alternate email', async () => {
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('unverified-alt@example.com'), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
      expect(emailVerificationSvc.addAlias).not.toHaveBeenCalled();
    });

    it('rejects a target on the forward domain itself', async () => {
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq(`other@${forwardDomain}`), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
      expect(emailVerificationSvc.getUserEmails).not.toHaveBeenCalled();
      expect(emailVerificationSvc.addAlias).not.toHaveBeenCalled();
    });

    it('accepts an email from a linked email-type identity', async () => {
      emailVerificationSvc.listIdentities.mockResolvedValue([
        { provider: 'google-oauth2', user_id: 'g-1', profileData: { email: 'linked@example.net' } },
        { provider: 'github', user_id: 'gh-1', profileData: { email: 'gh-only@example.net', nickname: 'octo' } },
      ]);
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('linked@example.net'), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(forwardsSvc.setTarget).toHaveBeenCalledWith(expect.anything(), 'mgmt-token', 'linked@example.net', forwardDomain);
    });

    it('rejects an email that only appears on a non-email identity', async () => {
      emailVerificationSvc.listIdentities.mockResolvedValue([
        { provider: 'github', user_id: 'gh-1', profileData: { email: 'gh-only@example.net', nickname: 'octo' } },
      ]);
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('gh-only@example.net'), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
      expect(emailVerificationSvc.addAlias).not.toHaveBeenCalled();
    });

    it('fails closed with 503 when the caller email list is unavailable', async () => {
      emailVerificationSvc.getUserEmails.mockResolvedValue(null);
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('user@example.com'), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }));
      expect(emailVerificationSvc.addAlias).not.toHaveBeenCalled();
    });

    it('propagates an identity-list outage instead of claiming', async () => {
      const outage = new Error('identity list unavailable');
      emailVerificationSvc.listIdentities.mockRejectedValue(outage);
      const next = vi.fn();

      await controller.claimLinuxAlias(claimReq('user@example.com'), buildRes(), next);

      expect(next).toHaveBeenCalledWith(outage);
      expect(emailVerificationSvc.addAlias).not.toHaveBeenCalled();
    });
  });

  describe('updateLinuxForward', () => {
    it('rejects a target the caller does not own without calling set_target', async () => {
      const res = buildRes();
      const next = vi.fn();

      await controller.updateLinuxForward(updateReq('someone-else@example.org'), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
      expect(forwardsSvc.setTarget).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('rejects an unverified alternate email', async () => {
      const next = vi.fn();

      await controller.updateLinuxForward(updateReq('unverified-alt@example.com'), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
      expect(forwardsSvc.setTarget).not.toHaveBeenCalled();
    });

    it('updates the forward to a verified alternate email', async () => {
      const res = buildRes();
      const next = vi.fn();

      await controller.updateLinuxForward(updateReq('Verified-Alt@example.com'), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(forwardsSvc.setTarget).toHaveBeenCalledWith(expect.anything(), 'mgmt-token', 'verified-alt@example.com', forwardDomain);
      expect(res.json).toHaveBeenCalledWith({ forwardTo: 'verified-alt@example.com' });
    });
  });
});

describe('ProfileController.setPrimaryEmail', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    controller = new ProfileController();
  });

  it('responds 403 management_token_required with the /profile/emails authorize_url when no management token is in session', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();
    const next = vi.fn();

    await controller.setPrimaryEmail(buildReq({ params: { emailId: 'user@example.com' } }), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'management_token_required',
      message: 'Profile authorization required to change the primary email',
      authorize_url: '/api/profile/auth/start?returnTo=%2Fprofile%2Femails',
    });
    expect(emailVerificationSvc.setPrimaryEmail).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('returns Flow C to Personal information when the change started there', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();
    const req = buildReq({ params: { emailId: 'user@example.com' }, headers: { referer: 'https://app.example/account/personal-information' } });

    await controller.setPrimaryEmail(req, res, vi.fn());

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ authorize_url: '/api/profile/auth/start?returnTo=%2Faccount%2Fpersonal-information' }));
  });

  // Meeting invites stick to an address, not the primary role (#3983).
  describe('meeting-invite pin', () => {
    const OLD_PRIMARY = 'old-primary@example.com';
    const NEW_PRIMARY = 'new-primary@example.com';

    function buildPrimaryReq(overrides: Record<string, unknown> = {}): any {
      return buildReq({ params: { emailId: NEW_PRIMARY }, path: `/api/profile/emails/${NEW_PRIMARY}/primary`, apiGatewayToken: 'v1-token', ...overrides });
    }

    beforeEach(() => {
      profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
      getUsernameFromAuthMock.mockResolvedValue('testuser');
      getEffectiveSubMock.mockReturnValue('auth0|testuser');
      meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: null, email: null });
      emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: OLD_PRIMARY, alternate_emails: [] });
      meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: true, data: { email_id: 'id-old', email: OLD_PRIMARY } });
      emailVerificationSvc.setPrimaryEmail.mockResolvedValue({ success: true });
    });

    it('pins the current primary as the invite email before switching the primary, under the invite lock', async () => {
      const res = buildRes();
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq(), res, next);

      expect(withMeetingInviteLockMock).toHaveBeenCalledWith(expect.anything(), 'testuser', VALKEY_CACHE.MEETING_INVITE_LOCK_TTL_MS, expect.any(Function));
      expect(emailVerificationSvc.getUserEmails).toHaveBeenCalledWith(expect.anything(), 'auth0|testuser');
      expect(meetingPrefSvc.setMeetingInviteEmail).toHaveBeenCalledWith(expect.anything(), 'v1-token', OLD_PRIMARY);
      expect(meetingPrefSvc.setMeetingInviteEmail.mock.invocationCallOrder[0]).toBeLessThan(emailVerificationSvc.setPrimaryEmail.mock.invocationCallOrder[0]);
      expect(emailVerificationSvc.setPrimaryEmail).toHaveBeenCalledWith(expect.anything(), 'mgmt-token', NEW_PRIMARY);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(next).not.toHaveBeenCalled();
    });

    it('leaves an existing override alone', async () => {
      meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue({ email_id: 'id-alt', email: 'alt@example.com' });
      const res = buildRes();

      await controller.setPrimaryEmail(buildPrimaryReq(), res, vi.fn());

      expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
      expect(emailVerificationSvc.setPrimaryEmail).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it('skips the pin when the target is already the primary', async () => {
      emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: ` ${NEW_PRIMARY.toUpperCase()} `, alternate_emails: [] });
      const res = buildRes();

      await controller.setPrimaryEmail(buildPrimaryReq(), res, vi.fn());

      expect(meetingPrefSvc.setMeetingInviteEmail).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it.each([
      ['the invite preference lookup fails', () => meetingPrefSvc.getMeetingInviteEmail.mockResolvedValue(null)],
      ['the current primary cannot be resolved', () => emailVerificationSvc.getUserEmails.mockResolvedValue(null)],
      ['the pin write fails', () => meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false, reason: 'unavailable', error: 'down' })],
    ])('blocks the primary change with a 503 advisory when %s', async (_label, arrange) => {
      arrange();
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq(), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_ADVISORY', statusCode: 503 }));
      expect(emailVerificationSvc.setPrimaryEmail).not.toHaveBeenCalled();
    });

    it('blocks with a 400 pointing at the invite setting, not a retry, when the pin is rejected as invalid', async () => {
      meetingPrefSvc.setMeetingInviteEmail.mockResolvedValue({ success: false, reason: 'validation', error: 'not an active, verified address' });
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq(), buildRes(), next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 400, message: expect.stringContaining('Choose a different address for meeting invitations') })
      );
      expect(emailVerificationSvc.setPrimaryEmail).not.toHaveBeenCalled();
    });

    it('keeps the pin and responds 502 when the primary switch itself fails after pinning', async () => {
      emailVerificationSvc.setPrimaryEmail.mockResolvedValue({ success: false, message: 'auth-service down' });
      const res = buildRes();
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq(), res, next);

      expect(meetingPrefSvc.setMeetingInviteEmail).toHaveBeenCalledWith(expect.anything(), 'v1-token', OLD_PRIMARY);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 502 }));
      expect(res.status).not.toHaveBeenCalled();
    });

    it('never logs the email address', async () => {
      await controller.setPrimaryEmail(buildPrimaryReq(), buildRes(), vi.fn());

      expect(logger.startOperation).toHaveBeenCalledWith(expect.anything(), 'set_primary_email');
      expect(logger.success).toHaveBeenCalledWith(expect.anything(), 'set_primary_email', expect.anything(), { pinned_invite: true });
    });

    it('blocks the primary change with a 503 advisory when the v1 api-gateway token is missing', async () => {
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq({ apiGatewayToken: undefined }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'SERVICE_ADVISORY', statusCode: 503 }));
      expect(meetingPrefSvc.getMeetingInviteEmail).not.toHaveBeenCalled();
      expect(emailVerificationSvc.setPrimaryEmail).not.toHaveBeenCalled();
    });

    it('rejects with a 400 instead of skipping the lock when the username cannot be resolved', async () => {
      getUsernameFromAuthMock.mockResolvedValue(undefined);
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq(), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR', statusCode: 400 }));
      expect(withMeetingInviteLockMock).not.toHaveBeenCalled();
      expect(emailVerificationSvc.setPrimaryEmail).not.toHaveBeenCalled();
    });

    it('forwards lock contention without changing the primary', async () => {
      const conflict = Object.assign(new Error('conflicting request'), { statusCode: 409, code: 'LOCK_CONTENTION' });
      withMeetingInviteLockMock.mockRejectedValueOnce(conflict);
      const next = vi.fn();

      await controller.setPrimaryEmail(buildPrimaryReq(), buildRes(), next);

      expect(next).toHaveBeenCalledWith(conflict);
      expect(emailVerificationSvc.setPrimaryEmail).not.toHaveBeenCalled();
    });
  });
});

describe('ProfileController.sendPasswordResetEmail', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    controller = new ProfileController();
  });

  it('responds 403 management_token_required with the /profile/password authorize_url when no management token is in session', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();
    const next = vi.fn();

    await controller.sendPasswordResetEmail(buildReq(), res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: 'management_token_required',
      message: 'Profile authorization required to send a password reset link',
      authorize_url: '/api/profile/auth/start?returnTo=%2Fprofile%2Fpassword',
    });
    expect(emailVerificationSvc.sendPasswordResetLink).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('names the primary the auth service confirms once the link is sent', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    emailVerificationSvc.sendPasswordResetLink.mockResolvedValue({ success: true });
    getEffectiveSubMock.mockReturnValue('auth0|user123');
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'ada@lovelace.example', alternate_emails: [] });
    const res = buildRes();

    await controller.sendPasswordResetEmail(buildReq(), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({ message: 'A password reset link has been sent to the primary email on file.', email: 'ada@lovelace.example' });
  });

  it('names no address when the auth service can’t confirm the primary', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    emailVerificationSvc.sendPasswordResetLink.mockResolvedValue({ success: true });
    getEffectiveSubMock.mockReturnValue('auth0|user123');
    emailVerificationSvc.getUserEmails.mockResolvedValue(null);
    const res = buildRes();

    await controller.sendPasswordResetEmail(buildReq(), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({ message: 'A password reset link has been sent to the primary email on file.' });
  });
});

describe('ProfileController.startProfileAuth — returnTo allowlist', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);
    controller = new ProfileController();
  });

  it('falls back to /profile for the dead /settings entry — the profile shell never mounts there', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.startProfileAuth(buildReq({ query: { returnTo: '/settings' } }), res, next);

    expect(res.redirect).toHaveBeenCalledWith('/profile?error=profile_auth_not_configured');
    expect(next).not.toHaveBeenCalled();
  });

  it('keeps /profile/settings as an allowed returnTo', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.startProfileAuth(buildReq({ query: { returnTo: '/profile/settings' } }), res, next);

    expect(res.redirect).toHaveBeenCalledWith('/profile/settings?error=profile_auth_not_configured');
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['/account/identities', '/account/linux-email', '/account/personal-information'])(
    'keeps the Account & Settings page %s as an allowed returnTo',
    async (returnTo) => {
      const res = buildRes();
      const next = vi.fn();

      await controller.startProfileAuth(buildReq({ query: { returnTo } }), res, next);

      expect(res.redirect).toHaveBeenCalledWith(`${returnTo}?error=profile_auth_not_configured`);
    }
  );

  it('forwards a rejected getAuthorizationUrl to next instead of leaving it unhandled', async () => {
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    const error = new Error('valkey unavailable');
    profileAuthSvc.getAuthorizationUrl.mockRejectedValue(error);
    const res = buildRes();
    const next = vi.fn();

    await controller.startProfileAuth(buildReq({ query: {} }), res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.redirect).not.toHaveBeenCalled();
  });
});

// The Add-identity dialog opens from the mentorship registration form as well as the Identities
// tab, and connecting an account leaves the page for Auth0, so the flow carries the page to come
// back to. Same allowlist as Flow C, defaulting to the Identities tab.
describe('ProfileController social connect — returnTo', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonatingMock.mockReturnValue(false);
    socialVerificationSvc.isValidProvider.mockReturnValue(true);
    socialVerificationSvc.getAuthorizeUrl.mockReturnValue('https://auth.example.com/authorize');
    controller = new ProfileController();
  });

  it('stashes the page that started the connect, since the callback only carries Auth0 params', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    const res = buildRes();

    await controller.startSocialConnect(buildReq({ query: { provider: 'github', returnTo: '/mentorship/mentor' } }), res);

    expect(socialVerificationSvc.storeConnectReturnTo).toHaveBeenCalledWith(expect.anything(), '/mentorship/mentor');
    expect(res.redirect).toHaveBeenCalledWith('https://auth.example.com/authorize');
  });

  it('refuses a returnTo that is not an allowlisted page, so the flow cannot be aimed elsewhere', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    const res = buildRes();

    await controller.startSocialConnect(buildReq({ query: { provider: 'github', returnTo: 'https://evil.example.com/steal' } }), res);

    expect(socialVerificationSvc.storeConnectReturnTo).toHaveBeenCalledWith(expect.anything(), '/profile/identities');
  });

  it('carries the returnTo through the Flow C chain when there is no management token yet', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue(undefined);
    const res = buildRes();

    await controller.startSocialConnect(buildReq({ query: { provider: 'github', returnTo: '/mentorship/mentor' } }), res);

    expect(socialVerificationSvc.storePendingSocialConnect).toHaveBeenCalledWith(expect.anything(), 'github', '/mentorship/mentor');
    expect(res.redirect).toHaveBeenCalledWith('/api/profile/auth/start?returnTo=%2Fmentorship%2Fmentor');
  });

  it('sends a failed handshake back to the page that started it', async () => {
    socialVerificationSvc.getConnectReturnTo.mockReturnValue('/mentorship/mentor');
    const res = buildRes();

    await controller.handleSocialCallback(buildReq({ path: '/social/callback', query: { error: 'server_error' } }), res);

    expect(res.redirect).toHaveBeenCalledWith('/mentorship/mentor?error=social_auth_failed');
    // Cleared on the way through, so the next callback can't inherit this page.
    expect(socialVerificationSvc.clearConnectReturnTo).toHaveBeenCalled();
  });

  it('falls back to the Identities tab when the session has no stashed page', async () => {
    socialVerificationSvc.getConnectReturnTo.mockReturnValue(undefined);
    const res = buildRes();

    await controller.handleSocialCallback(buildReq({ path: '/social/callback', query: { error: 'server_error' } }), res);

    expect(res.redirect).toHaveBeenCalledWith('/profile/identities?error=social_auth_failed');
  });

  it('reports a sign-in cancelled at the provider with its own code, so the page can stay quiet', async () => {
    socialVerificationSvc.getConnectReturnTo.mockReturnValue('/events');
    const res = buildRes();

    await controller.handleSocialCallback(buildReq({ path: '/social/callback', query: { error: 'access_denied' } }), res);

    expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/events?error=social_auth_cancelled');
    expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  it('lets the travel fund application on My Events start a connect and come back to it', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    const res = buildRes();

    await controller.startSocialConnect(buildReq({ query: { provider: 'github', returnTo: '/events' } }), res);

    expect(socialVerificationSvc.storeConnectReturnTo).toHaveBeenCalledWith(expect.anything(), '/events');
  });

  // #4124: the Identities conflict banner keys off error=already_linked. Driven through the real
  // classifier with auth-service's own wording, so a rephrased marker can't silently drop the banner.
  describe('link failures', () => {
    const socialIdToken = `synthetic-header.${Buffer.from(JSON.stringify({ sub: 'linkedin|synthetic-member' })).toString('base64url')}.synthetic-sig`;

    async function callbackWithLinkResult(linkResult: Record<string, unknown>): Promise<any> {
      socialVerificationSvc.getConnectReturnTo.mockReturnValue(undefined);
      socialVerificationSvc.validateState.mockReturnValue(true);
      profileAuthSvc.getManagementToken.mockReturnValue('synthetic-mgmt-token');
      socialVerificationSvc.exchangeCodeForToken.mockResolvedValue({ id_token: socialIdToken });
      emailVerificationSvc.linkIdentity.mockResolvedValue(linkResult);
      isIdentityAlreadyLinkedErrorMock.mockImplementationOnce(isIdentityAlreadyLinkedError);
      const res = buildRes();

      await controller.handleSocialCallback(
        buildReq({ path: '/social/callback', query: { code: 'c', state: 's' }, oidc: { user: { sub: 'auth0|synthetic-user' } } }),
        res
      );

      return res;
    }

    it('redirects a social link conflict to error=already_linked without the owning account', async () => {
      const res = await callbackWithLinkResult({
        success: false,
        error: 'validation',
        message: 'the provided identity token belongs to an existing LFID account and cannot be linked',
      });

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=already_linked');
      expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
    });

    it('redirects any other social link failure to error=link_failed', async () => {
      const res = await callbackWithLinkResult({ success: false, error: 'internal', message: 'upstream unavailable' });

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=link_failed');
      expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
    });
  });
});

// #4327: reconnecting a social identity whose token subject is the signed-in session's own subject
// is a successful no-op — it must never surface the "another account" conflict, and must return
// before the link call and the CDP verification continuation.
describe('ProfileController social callback — already-connected identity (#4327)', () => {
  const sessionSub = 'auth0|synthetic-user';
  let controller: ProfileController;

  function idTokenWith(payload: unknown): string {
    return `synthetic-header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.synthetic-sig`;
  }

  function callbackReq(user: Record<string, unknown> | undefined = { sub: sessionSub }): any {
    return buildReq({ path: '/social/callback', query: { code: 'c', state: 's' }, oidc: user ? { user } : undefined });
  }

  async function callbackWithToken(idToken: string, req: any = callbackReq()): Promise<any> {
    socialVerificationSvc.exchangeCodeForToken.mockResolvedValue({ id_token: idToken });
    const res = buildRes();
    await controller.handleSocialCallback(req, res);
    return res;
  }

  function expectNoCallbackWrites(): void {
    expect(emailVerificationSvc.linkIdentity).not.toHaveBeenCalled();
    expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
    expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
    expect(cdpSvc.rejectIdentityForUser).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonatingMock.mockReturnValue(false);
    socialVerificationSvc.getConnectReturnTo.mockReturnValue(undefined);
    socialVerificationSvc.validateState.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue('synthetic-mgmt-token');
    getEffectiveUsernameMock.mockReturnValue('synthetic-user');
    cdpSvc.getIdentitiesForUser.mockResolvedValue([]);
    emailVerificationSvc.linkIdentity.mockResolvedValue({ success: true });
    controller = new ProfileController();
  });

  it('redirects a same-subject reconnect to the already-connected marker without linking or touching CDP', async () => {
    const res = await callbackWithToken(idTokenWith({ sub: sessionSub }));

    expect(res.redirect).toHaveBeenCalledExactlyOnceWith(`/profile/identities?success=${IDENTITY_ALREADY_CONNECTED_STATUS}`);
    expectNoCallbackWrites();
    // State is still consumed — the no-op sits after every existing guard.
    expect(socialVerificationSvc.clearState).toHaveBeenCalled();
    expect(socialVerificationSvc.clearConnectReturnTo).toHaveBeenCalled();
  });

  it.each([
    { scenario: 'same-account reconnect', sub: sessionSub, linkResult: { success: true } },
    { scenario: 'new link', sub: 'linkedin|synthetic-member', linkResult: { success: true } },
    {
      scenario: 'failed link',
      sub: 'linkedin|synthetic-member',
      linkResult: { success: false, error: 'internal', message: 'upstream unavailable' },
    },
  ])('does not log decoded identity values for $scenario', async ({ sub, linkResult }) => {
    emailVerificationSvc.linkIdentity.mockResolvedValue(linkResult);
    const email = 'synthetic.user@example.com';
    const idToken = idTokenWith({ sub, email });

    const res = await callbackWithToken(idToken);

    if (!linkResult.success) {
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=link_failed');
      expect(logger.error).toHaveBeenCalledOnce();
    }

    const loggedDetails = JSON.stringify(
      [logger.startOperation, logger.success, logger.info, logger.warning, logger.error, logger.debug].flatMap((method) =>
        vi.mocked(method).mock.calls.map((args) => args.slice(1))
      )
    );
    expect(loggedDetails).not.toContain(sub);
    expect(loggedDetails).not.toContain(email);
    expect(loggedDetails).not.toContain(idToken);
  });

  it.each([
    '/profile',
    '/profile/email',
    '/profile/emails',
    '/profile/identities',
    '/profile/password',
    '/profile/linux-email',
    '/profile/settings',
    '/mentorship/mentor',
    '/events',
  ])('returns the already-connected marker to the initiating page %s', async (page) => {
    socialVerificationSvc.getConnectReturnTo.mockReturnValue(page);

    const res = await callbackWithToken(idTokenWith({ sub: sessionSub }));

    expect(res.redirect).toHaveBeenCalledExactlyOnceWith(`${page}?success=${IDENTITY_ALREADY_CONNECTED_STATUS}`);
  });

  it('falls back to the Identities tab when the stashed page is not allowlisted', async () => {
    socialVerificationSvc.getConnectReturnTo.mockReturnValue('https://evil.example.com/steal');

    const res = await callbackWithToken(idTokenWith({ sub: sessionSub }));

    expect(res.redirect).toHaveBeenCalledExactlyOnceWith(`/profile/identities?success=${IDENTITY_ALREADY_CONNECTED_STATUS}`);
  });

  it('never puts the subject, email, or token in the redirect', async () => {
    const idToken = idTokenWith({ sub: sessionSub, email: 'synthetic.user@example.com' });

    const res = await callbackWithToken(idToken);

    const target = res.redirect.mock.calls[0][0] as string;
    expect(target).not.toContain('synthetic-user');
    expect(target).not.toContain('example.com');
    expect(target).not.toContain(idToken);
  });

  it('links a different social subject and keeps the existing identity_linked outcome', async () => {
    const res = await callbackWithToken(idTokenWith({ sub: 'linkedin|synthetic-member' }));

    expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledOnce();
    expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?success=identity_linked');
  });

  it('keeps a different-account conflict on error=already_linked through the real classifier', async () => {
    emailVerificationSvc.linkIdentity.mockResolvedValue({
      success: false,
      error: 'validation',
      message: 'the provided identity token belongs to an existing LFID account and cannot be linked',
    });
    isIdentityAlreadyLinkedErrorMock.mockImplementationOnce(isIdentityAlreadyLinkedError);

    const res = await callbackWithToken(idTokenWith({ sub: 'linkedin|synthetic-member' }));

    expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=already_linked');
  });

  it('keeps any other link failure on error=link_failed', async () => {
    emailVerificationSvc.linkIdentity.mockResolvedValue({ success: false, error: 'internal', message: 'upstream unavailable' });

    const res = await callbackWithToken(idTokenWith({ sub: 'linkedin|synthetic-member' }));

    expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=link_failed');
  });

  // Only an exact, full-string match on two nonempty string subjects counts as ownership evidence.
  describe('unusable or nonmatching subjects fall through to the existing link path', () => {
    const encodedPayload = (raw: string): string => Buffer.from(raw).toString('base64url');

    it.each([
      ['no sub claim', idTokenWith({ email: 'synthetic.user@example.com' })],
      ['an empty sub', idTokenWith({ sub: '' })],
      ['a non-string sub', idTokenWith({ sub: 12345 })],
      ['an array sub', idTokenWith({ sub: [sessionSub] })],
      ['a null payload', idTokenWith(null)],
      ['a non-JSON payload', `synthetic-header.${encodedPayload('not-json')}.synthetic-sig`],
      ['a two-segment token', `synthetic-header.${encodedPayload(JSON.stringify({ sub: sessionSub }))}`],
      ['a four-segment token', `synthetic-header.${encodedPayload(JSON.stringify({ sub: sessionSub }))}.synthetic-sig.extra`],
      ['an empty payload segment', 'synthetic-header..synthetic-sig'],
      ['a suffix of the session subject', idTokenWith({ sub: 'synthetic-user' })],
      ['a longer subject sharing the session prefix', idTokenWith({ sub: `${sessionSub}-other` })],
      ['a differently cased subject', idTokenWith({ sub: sessionSub.toUpperCase() })],
    ])('links when the token carries %s', async (_label, idToken) => {
      const res = await callbackWithToken(idToken);

      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledOnce();
      expect(res.redirect).not.toHaveBeenCalledWith(expect.stringContaining(IDENTITY_ALREADY_CONNECTED_STATUS));
    });

    it.each([
      ['no oidc user', undefined],
      ['no session sub', {}],
      ['an empty session sub', { sub: '' }],
      ['a non-string session sub', { sub: 12345 }],
    ])('links when the session has %s, even if the token sub is also missing', async (_label, user) => {
      await callbackWithToken(idTokenWith({}), callbackReq(user as Record<string, unknown> | undefined));

      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledOnce();
    });

    it('links when the session has no sub but the token has one', async () => {
      const res = await callbackWithToken(idTokenWith({ sub: sessionSub }), callbackReq({}));

      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledOnce();
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?success=identity_linked');
    });
  });

  // Every existing prerequisite still wins over a same-subject token.
  describe('guard precedence', () => {
    const sameSubToken = idTokenWith({ sub: sessionSub });

    beforeEach(() => {
      socialVerificationSvc.exchangeCodeForToken.mockResolvedValue({ id_token: sameSubToken });
    });

    async function run(req: any = callbackReq()): Promise<any> {
      const res = buildRes();
      await controller.handleSocialCallback(req, res);
      return res;
    }

    it('impersonation is blocked before the code exchange', async () => {
      isImpersonatingMock.mockReturnValue(true);

      const res = await run();

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=impersonation_read_only');
      expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
      expectNoCallbackWrites();
    });

    it('an Auth0 error wins', async () => {
      const res = await run(buildReq({ path: '/social/callback', query: { error: 'server_error' }, oidc: { user: { sub: sessionSub } } }));

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=social_auth_failed');
      expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
    });

    it('an invalid state wins', async () => {
      socialVerificationSvc.validateState.mockReturnValue(false);

      const res = await run();

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=invalid_state');
      expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
    });

    it('a missing code wins', async () => {
      const res = await run(buildReq({ path: '/social/callback', query: { state: 's' }, oidc: { user: { sub: sessionSub } } }));

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=no_code');
      expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
    });

    it('a missing management token wins', async () => {
      profileAuthSvc.getManagementToken.mockReturnValue(undefined);

      const res = await run();

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=no_management_token');
      expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
    });

    it('a failed code exchange wins', async () => {
      socialVerificationSvc.exchangeCodeForToken.mockRejectedValue(new Error('exchange failed'));

      const res = await run();

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=social_verification_failed');
      expectNoCallbackWrites();
    });

    it('a missing id_token wins', async () => {
      socialVerificationSvc.exchangeCodeForToken.mockResolvedValue({});

      const res = await run();

      expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?error=no_identity_token');
      expectNoCallbackWrites();
    });
  });
});

// The root callbacks (/passwordless/callback, /social/callback in server.ts) are redirect-only and
// sit outside the /api error-handler mount, so they enforce impersonation read-only in-handler via
// blockCallbackDuringImpersonation rather than the blockDuringImpersonation route middleware.
describe('ProfileController impersonation-blocked auth callbacks', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProfileController();
  });

  it('handleProfileAuthCallback redirects to the default returnTo without consuming the nonce or exchanging the code', async () => {
    isImpersonatingMock.mockReturnValue(true);
    const res = buildRes();
    const req = buildReq({ path: '/passwordless/callback', query: { code: 'c', state: 's' } });

    await controller.handleProfileAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith('/profile?error=impersonation_read_only');
    // Not consumed: a still-valid nonce must survive a blocked callback so it can be retried
    // after impersonation ends, instead of being burned by the destructive GETDEL.
    expect(authStateSvc.consume).not.toHaveBeenCalled();
    expect(profileAuthSvc.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  it('handleProfileAuthCallback falls through to the normal invalid_state branch when not impersonating', async () => {
    isImpersonatingMock.mockReturnValue(false);
    authStateSvc.consume.mockResolvedValue(null); // consume() already rejected the mismatched/unknown nonce
    const res = buildRes();
    const req = buildReq({ path: '/passwordless/callback', query: { code: 'c', state: 'mismatched' } });

    await controller.handleProfileAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith('/profile?error=invalid_state');
  });

  it('handleSocialCallback redirects to /profile/identities without linking the identity', async () => {
    isImpersonatingMock.mockReturnValue(true);
    // Without a management token, the unguarded path would also stop before exchangeCodeForToken/
    // linkIdentity (at the no_management_token branch) — stub it so those assertions can actually
    // fail if the impersonation guard regresses.
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    const res = buildRes();

    await controller.handleSocialCallback(buildReq({ path: '/social/callback', query: { code: 'c', state: 's' } }), res);

    expect(res.redirect).toHaveBeenCalledWith('/profile/identities?error=impersonation_read_only');
    expect(socialVerificationSvc.exchangeCodeForToken).not.toHaveBeenCalled();
    expect(emailVerificationSvc.linkIdentity).not.toHaveBeenCalled();
  });
});

// express-openid-connect reads the whole session once per request and blind-overwrites it on every
// response (#1938) — a concurrent request's stale snapshot can wipe req.appSession.profileAuthState
// between /auth/start and the callback. Flow C's CSRF nonce now lives in AuthStateService, entirely
// outside req.appSession, so validation must depend only on the consumed record, never on session
// contents. These tests exercise that boundary directly against the (mocked) AuthStateService.
describe('ProfileController Flow C state survives a concurrent session write (#1938)', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonatingMock.mockReturnValue(false);
    profileAuthSvc.exchangeCodeForToken.mockResolvedValue({ access_token: 'tok', token_type: 'Bearer', scope: 'openid', expires_in: 3600 });
    profileAuthSvc.decodeAndValidateSub.mockReturnValue(true);
    socialVerificationSvc.getPendingSocialConnect.mockReturnValue(undefined);
    controller = new ProfileController();
  });

  function buildCallbackReq(overrides: Record<string, unknown> = {}): any {
    return buildReq({
      path: '/passwordless/callback',
      query: { code: 'c', state: 'nonce-1' },
      oidc: { user: { sub: 'user-1' } },
      ...overrides,
    });
  }

  it('a stale session snapshot (concurrent write wiped profileAuthState) does not block a nonce AuthStateService already validated', async () => {
    authStateSvc.consume.mockResolvedValue({ sub: 'user-1', createdAt: Date.now() });
    const res = buildRes();
    // Simulates the library's blind full-object write: a concurrent request's snapshot, taken
    // before /auth/start ran, has no trace of the nonce at all.
    const req = buildCallbackReq({ appSession: {} });

    await controller.handleProfileAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith('/profile?success=profile_token_obtained');
    expect(profileAuthSvc.exchangeCodeForToken).toHaveBeenCalledWith(req, 'c');
  });

  it('mirror case: a nonce AuthStateService could not validate is rejected even with an unrelated appSession present', async () => {
    authStateSvc.consume.mockResolvedValue(null); // unknown/expired/already-consumed nonce
    const res = buildRes();
    const req = buildCallbackReq({ appSession: { profileAuthState: 'nonce-1' } }); // stale session value is irrelevant now

    await controller.handleProfileAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith('/profile?error=invalid_state');
    expect(profileAuthSvc.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  it('rejects a nonce that was issued to a different sub', async () => {
    authStateSvc.consume.mockResolvedValue({ sub: 'someone-else', createdAt: Date.now() });
    const res = buildRes();
    const req = buildCallbackReq();

    await controller.handleProfileAuthCallback(req, res);

    expect(res.redirect).toHaveBeenCalledWith('/profile?error=invalid_state');
    expect(profileAuthSvc.exchangeCodeForToken).not.toHaveBeenCalled();
  });

  // Single-use replay rejection is enforced by AuthStateService.consume's atomic GETDEL (covered in
  // auth-state.service.spec.ts), not by this controller. This test only checks that the controller
  // correctly propagates whatever `consume()` returns on each call — a null second result (as a
  // replayed nonce would produce) still redirects to invalid_state.
  it('propagates a null consume result on the second callback as invalid_state', async () => {
    authStateSvc.consume.mockResolvedValueOnce({ sub: 'user-1', createdAt: Date.now() }).mockResolvedValueOnce(null);
    const firstRes = buildRes();
    const secondRes = buildRes();

    await controller.handleProfileAuthCallback(buildCallbackReq(), firstRes);
    expect(firstRes.redirect).toHaveBeenCalledWith('/profile?success=profile_token_obtained');

    await controller.handleProfileAuthCallback(buildCallbackReq(), secondRes);
    expect(secondRes.redirect).toHaveBeenCalledWith('/profile?error=invalid_state');
  });
});

describe('ProfileController.getDeveloperTokenInfo — v1 token omission (Copilot review, PR #2379)', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonatingMock.mockReturnValue(false);
    getUsernameFromAuthMock.mockResolvedValue('user-1');
    controller = new ProfileController();
  });

  it('returns only the bearer token and type, with no v1Token in the response even when a v1 gateway token is present', async () => {
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    // apiGatewayToken is set here to prove the omission is real: pre-fix code derived v1Token
    // from this field, so a regression that reintroduces that logic would fail this assertion.
    await controller.getDeveloperTokenInfo(buildReq({ bearerToken: 'session-bearer-token', apiGatewayToken: 'v1-gateway-token' }), res, next);

    expect(res.json).toHaveBeenCalledWith({ token: 'session-bearer-token', type: 'Bearer' });
    expect(res.json).not.toHaveBeenCalledWith(expect.objectContaining({ v1Token: expect.anything() }));
    expect(next).not.toHaveBeenCalled();
  });

  it('propagates a validation error and skips the response when no bearer token is present', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.getDeveloperTokenInfo(buildReq({ bearerToken: undefined }), res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
    expect(res.json).not.toHaveBeenCalled();
  });
});

/**
 * getCurrentUserProfile — real member-since date sourced from the NATS envelope's top-level
 * `created_at` (#2836/#2837), never a fabricated timestamp. Covers both the impersonating and
 * non-impersonating branches, plus the NATS-failure/absent-field fallback to ''.
 */
describe('ProfileController.getCurrentUserProfile — created_at (#2837)', () => {
  let controller: ProfileController;

  function buildProfileReq(overrides: Record<string, unknown> = {}): any {
    return buildReq({
      path: '/api/profile',
      oidc: { user: { sub: 'auth0|user-1', email: 'user@example.com' } },
      ...overrides,
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonatingMock.mockReturnValue(false);
    getUsernameFromAuthMock.mockResolvedValue('testuser');
    emailVerificationSvc.getUserEmails.mockResolvedValue(null);
    controller = new ProfileController();
  });

  it('uses the real NATS created_at when not impersonating', async () => {
    userSvc.getUserInfo.mockResolvedValue({ success: true, data: { name: 'Test User' }, created_at: '2023-03-15T10:00:00Z' });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '2023-03-15T10:00:00Z' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('uses the real NATS created_at while impersonating', async () => {
    isImpersonatingMock.mockReturnValue(true);
    getEffectiveSubMock.mockReturnValue('auth0|target-user');
    getEffectiveEmailMock.mockReturnValue('target@example.com');
    userSvc.getUserInfo.mockResolvedValue({ success: true, data: { name: 'Target User' }, created_at: '2022-01-01T00:00:00Z' });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '2022-01-01T00:00:00Z' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to empty string (never a fabricated timestamp) when the NATS read fails', async () => {
    userSvc.getUserInfo.mockResolvedValue({ success: false, error: 'upstream unavailable' });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to empty string while impersonating when the NATS read fails', async () => {
    isImpersonatingMock.mockReturnValue(true);
    getEffectiveSubMock.mockReturnValue('auth0|target-user');
    getEffectiveEmailMock.mockReturnValue('target@example.com');
    userSvc.getUserInfo.mockResolvedValue({ success: false, error: 'upstream unavailable' });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('keeps the real created_at when the read succeeds with no stored metadata (data absent)', async () => {
    userSvc.getUserInfo.mockResolvedValue({ success: true, created_at: '2023-03-15T10:00:00Z' });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '2023-03-15T10:00:00Z' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  // Pre-#90-deploy compatibility: a successful legacy reply that carries no created_at at all
  // must never fall back to a fabricated timestamp — only an empty string.
  it('falls back to empty string when a successful reply omits created_at entirely', async () => {
    userSvc.getUserInfo.mockResolvedValue({ success: true, data: { name: 'Test User' } });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to empty string while impersonating when a successful reply omits created_at entirely', async () => {
    isImpersonatingMock.mockReturnValue(true);
    getEffectiveSubMock.mockReturnValue('auth0|target-user');
    getEffectiveEmailMock.mockReturnValue('target@example.com');
    userSvc.getUserInfo.mockResolvedValue({ success: true, data: { name: 'Target User' } });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to empty string when a successful reply has an empty created_at', async () => {
    userSvc.getUserInfo.mockResolvedValue({ success: true, data: { name: 'Test User' }, created_at: '' });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to empty string (never a fabricated timestamp) when getUserInfo throws', async () => {
    userSvc.getUserInfo.mockRejectedValue(new Error('upstream timeout'));
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();

    await controller.getCurrentUserProfile(buildProfileReq(), res, next);

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ created_at: '' }) }));
    expect(next).not.toHaveBeenCalled();
  });
});

// lfx-self-serve-ops#183: after a successful OTP verify + identity link the BFF upserts the address
// into v1 as Active+IsVerified — awaited, but fail-open so verification never breaks on a v1 error.
describe('ProfileController.verifyAndLinkEmail — v1 verified-email sync (lfx-self-serve-ops#183)', () => {
  const verifiedEmail = 'secondary@example.com';
  let controller: ProfileController;

  function buildVerifyReq(): any {
    return buildReq({
      path: '/api/profile/identities/email/verify',
      body: { email: verifiedEmail, otp: '123456' },
      oidc: { user: { sub: 'auth0|user-1', username: 'user-1' } },
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('M2M_AUTH_ISSUER_BASE_URL', '');
    controller = new ProfileController();

    getUsernameFromAuthMock.mockResolvedValue('auth0|user-1');
    getEffectiveUsernameMock.mockReturnValue('user-1');
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'id-token' } });
    emailVerificationSvc.linkIdentity.mockResolvedValue({ success: true });
    cdpSvc.getIdentitiesForUser.mockResolvedValue([]);
    userSvc.syncVerifiedEmailToUserService.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('syncs the verified address to v1 after a successful identity link', async () => {
    const req = buildVerifyReq();
    const res = buildRes();

    await controller.verifyAndLinkEmail(req, res, vi.fn());

    expect(userSvc.syncVerifiedEmailToUserService).toHaveBeenCalledWith(req, verifiedEmail);
    expect(res.json).toHaveBeenCalledWith({ success: true, message: 'Email identity verified and linked successfully' });
  });

  it('still returns 200 success when the v1 sync reports failure (fail-open)', async () => {
    userSvc.syncVerifiedEmailToUserService.mockResolvedValue(false);
    const res = buildRes();

    await controller.verifyAndLinkEmail(buildVerifyReq(), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith({ success: true, message: 'Email identity verified and linked successfully' });
    expect(res.status).not.toHaveBeenCalled();
  });

  it('holds the success response until the v1 sync settles (awaited, not fire-and-forget)', async () => {
    let resolveSync!: (synced: boolean) => void;
    userSvc.syncVerifiedEmailToUserService.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSync = resolve;
        })
    );
    const res = buildRes();

    const pending = controller.verifyAndLinkEmail(buildVerifyReq(), res, vi.fn());
    // One macrotask drains the already-resolved upstream mocks, so execution has reached the sync call.
    await new Promise((resolve) => setImmediate(resolve));

    expect(userSvc.syncVerifiedEmailToUserService).toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();

    resolveSync(true);
    await pending;

    expect(res.json).toHaveBeenCalledWith({ success: true, message: 'Email identity verified and linked successfully' });
  });

  it('callback path: populates the gateway token via the shared helper, then syncs the pending verification email', async () => {
    populateApiGatewayTokenMock.mockImplementation(async (req: any) => {
      req.apiGatewayToken = 'fresh-gw-token';
    });
    authStateSvc.consume.mockResolvedValue({ sub: 'auth0|user-1', returnTo: '/profile/emails' });
    profileAuthSvc.exchangeCodeForToken.mockResolvedValue({ access_token: 'mgmt-token', token_type: 'Bearer', scope: '', expires_in: 3600 });
    profileAuthSvc.decodeAndValidateSub.mockReturnValue(true);
    const req = buildReq({
      path: '/api/profile/auth/callback',
      query: { state: 'state-1', code: 'code-1' },
      oidc: { user: { sub: 'auth0|user-1', username: 'user-1' } },
      appSession: { pendingEmailVerification: { email: 'pending@example.com', otp: '654321' } },
    });
    const res = buildRes();

    await controller.handleProfileAuthCallback(req, res);

    expect(populateApiGatewayTokenMock).toHaveBeenCalledWith(req);
    // The v1 sync needs the populated token — the helper must run before it.
    expect(populateApiGatewayTokenMock.mock.invocationCallOrder[0]).toBeLessThan(userSvc.syncVerifiedEmailToUserService.mock.invocationCallOrder[0]);
    expect(req.apiGatewayToken).toBe('fresh-gw-token');
    expect(userSvc.syncVerifiedEmailToUserService).toHaveBeenCalledWith(req, 'pending@example.com');
    expect(res.redirect).toHaveBeenCalledWith(expect.stringContaining('success=profile_token_obtained'));
  });

  it('callback path: holds the redirect until the v1 sync settles (awaited, not fire-and-forget)', async () => {
    authStateSvc.consume.mockResolvedValue({ sub: 'auth0|user-1', returnTo: '/profile/emails' });
    profileAuthSvc.exchangeCodeForToken.mockResolvedValue({ access_token: 'mgmt-token', token_type: 'Bearer', scope: '', expires_in: 3600 });
    profileAuthSvc.decodeAndValidateSub.mockReturnValue(true);
    let resolveSync!: (synced: boolean) => void;
    userSvc.syncVerifiedEmailToUserService.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSync = resolve;
        })
    );
    const req = buildReq({
      path: '/api/profile/auth/callback',
      query: { state: 'state-1', code: 'code-1' },
      oidc: { user: { sub: 'auth0|user-1', username: 'user-1' } },
      appSession: { pendingEmailVerification: { email: 'pending@example.com', otp: '654321' } },
    });
    const res = buildRes();

    const pending = controller.handleProfileAuthCallback(req, res);
    // One macrotask drains the already-resolved upstream mocks, so execution has reached the sync call.
    await new Promise((resolve) => setImmediate(resolve));

    expect(userSvc.syncVerifiedEmailToUserService).toHaveBeenCalledWith(req, 'pending@example.com');
    expect(res.redirect).not.toHaveBeenCalled();

    resolveSync(true);
    await pending;

    expect(res.redirect).toHaveBeenCalledWith(expect.stringContaining('success=profile_token_obtained'));
  });
});

describe('ProfileController.sendEmailVerification — enumeration-safe (lfx-self-serve-ops#443)', () => {
  let controller: ProfileController;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(0);
    getUsernameFromAuthMock.mockResolvedValue('lf-fixture-sender');
    isIdentityAlreadyLinkedErrorMock.mockReturnValue(false);
    // A regression that awaited owner resolution would never produce a response.
    emailVerificationSvc.resolveEmailToUsername.mockImplementation(() => new Promise(() => undefined));
    emailVerificationSvc.resolveEmailToSub.mockImplementation(() => new Promise(() => undefined));
    controller = new ProfileController();
  });

  afterEach(() => {
    vi.useRealTimers();
    isIdentityAlreadyLinkedErrorMock.mockReturnValue(false);
    emailVerificationSvc.resolveEmailToUsername.mockReset();
    emailVerificationSvc.resolveEmailToSub.mockReset();
  });

  it.each([false, true])('returns the same generic 200 after the floor (linked=%s)', async (linked) => {
    isIdentityAlreadyLinkedErrorMock.mockReturnValue(linked);
    emailVerificationSvc.sendVerificationCode.mockResolvedValue(
      linked ? { success: false, error: 'email already linked', message: 'upstream conflict wording' } : { success: true, message: 'upstream sent wording' }
    );
    const req = buildReq({ body: { email: 'typed@example.test' }, path: '/api/profile/identities/email/send-code' });
    const res = buildRes();
    const next = vi.fn();
    const pending = controller.sendEmailVerification(req, res, next);

    await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS - 1);
    expect(res.json).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: true, message: EMAIL_VERIFICATION_SENT_MESSAGE });
    expect(next).not.toHaveBeenCalled();
    // A legacy upstream conflict is masked, but must not be logged as a successful send.
    expect(vi.mocked(logger.success)).toHaveBeenCalledTimes(linked ? 0 : 1);
    expect(vi.mocked(logger.warning)).toHaveBeenCalledTimes(linked ? 1 : 0);
    const warnings = vi.mocked(logger.warning).mock.calls.map(([, , message, metadata]) => ({ message, metadata }));
    const successes = vi.mocked(logger.success).mock.calls.map(([, , , metadata]) => metadata);
    expect(JSON.stringify({ warnings, successes })).not.toContain('typed@example.test');
    expect(JSON.stringify({ warnings, successes })).not.toContain('linked_to');
  });

  it('does not add another floor after a slow upstream send', async () => {
    emailVerificationSvc.sendVerificationCode.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ success: true }), EMAIL_VERIFICATION_MIN_RESPONSE_MS + 200))
    );
    const res = buildRes();
    const pending = controller.sendEmailVerification(buildReq({ body: { email: 'fresh@example.test' } }), res, vi.fn());
    await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS + 199);
    expect(res.json).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: true, message: EMAIL_VERIFICATION_SENT_MESSAGE });
  });

  it.each([400, 503])('preserves a non-conflict %s response after the floor', async (status) => {
    const response = { success: false, error: status === 503 ? 'Service temporarily unavailable' : 'invalid email', message: 'Try again later' };
    emailVerificationSvc.sendVerificationCode.mockResolvedValue(response);
    const res = buildRes();
    const pending = controller.sendEmailVerification(buildReq({ body: { email: 'fresh@example.test' } }), res, vi.fn());
    await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS - 1);
    expect(res.json).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(res.status).toHaveBeenCalledExactlyOnceWith(status);
    expect(res.json).toHaveBeenCalledExactlyOnceWith(response);
  });
});

describe('ProfileController.verifyAndLinkEmail — step-2 failures are indistinguishable', () => {
  let controller: ProfileController;

  function verificationReq(): any {
    return buildReq({ body: { email: 'typed@example.test', otp: '000000' }, path: '/api/profile/identities/email/verify' });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(0);
    vi.stubEnv('M2M_AUTH_ISSUER_BASE_URL', '');
    getEffectiveUsernameMock.mockReturnValue('lf-fixture-verifier');
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue('synthetic-management-token');
    isIdentityAlreadyLinkedErrorMock.mockReturnValue(false);
    controller = new ProfileController();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    isIdentityAlreadyLinkedErrorMock.mockReturnValue(false);
  });

  it.each(['failed to exchange OTP for token: invalid code', 'expired otp', undefined])(
    'masks the upstream failure %s with the same floor-held 400',
    async (error) => {
      isIdentityAlreadyLinkedErrorMock.mockImplementation(isIdentityAlreadyLinkedError);
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error, message: 'upstream-specific message' });
      const res = buildRes();
      const pending = controller.verifyAndLinkEmail(verificationReq(), res, vi.fn());
      await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS - 1);
      expect(res.json).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(res.status).toHaveBeenCalledExactlyOnceWith(400);
      expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: false, error: EMAIL_VERIFICATION_FAILED_ERROR, message: EMAIL_VERIFICATION_FAILED_MESSAGE });
      expect(emailVerificationSvc.linkIdentity).not.toHaveBeenCalled();
      expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
    }
  );

  // auth-service validates the code before its ownership lookup (lfx-v2-auth-service#113), so a
  // conflict at this step proves inbox control — it gets fixed guidance, never the upstream text.
  it.each([
    ['error', { error: 'email already linked', message: 'linked to lf-fixture-owner' }],
    ['message', { error: 'validation failed', message: 'This identity belongs to an existing LFID account: lf-fixture-owner' }],
  ])('answers a proven conflict reported in the %s with the fixed floor-held 409', async (_label, reply) => {
    isIdentityAlreadyLinkedErrorMock.mockImplementation(isIdentityAlreadyLinkedError);
    emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, ...reply });
    const req = verificationReq();
    const res = buildRes();
    const pending = controller.verifyAndLinkEmail(req, res, vi.fn());
    await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS - 1);
    expect(res.json).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(res.status).toHaveBeenCalledExactlyOnceWith(409);
    expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: false, error: 'email already linked', message: EMAIL_ALREADY_LINKED_MESSAGE });
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('lf-fixture-owner');
    expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'verify_and_link_email', 'Email already linked to another account');
    expect(logger.debug).not.toHaveBeenCalled();
    expect(emailVerificationSvc.resolveEmailToUsername).not.toHaveBeenCalled();
    expect(emailVerificationSvc.resolveEmailToSub).not.toHaveBeenCalled();
    expect(emailVerificationSvc.linkIdentity).not.toHaveBeenCalled();
    expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
  });

  it('adds no extra delay to a proven conflict when the upstream reply already exceeded the floor', async () => {
    isIdentityAlreadyLinkedErrorMock.mockImplementation(isIdentityAlreadyLinkedError);
    emailVerificationSvc.verifyOtp.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ success: false, error: 'email already linked' }), EMAIL_VERIFICATION_MIN_RESPONSE_MS + 200))
    );
    const res = buildRes();
    const pending = controller.verifyAndLinkEmail(verificationReq(), res, vi.fn());
    await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS + 200);
    await pending;
    expect(vi.getTimerCount()).toBe(0);
    expect(res.status).toHaveBeenCalledExactlyOnceWith(409);
  });

  it('preserves service-unavailable failures as 503 without a verification delay', async () => {
    const response = { success: false, error: 'Service temporarily unavailable', message: 'Try again later' };
    emailVerificationSvc.verifyOtp.mockResolvedValue(response);
    const res = buildRes();
    await controller.verifyAndLinkEmail(verificationReq(), res, vi.fn());
    expect(res.status).toHaveBeenCalledExactlyOnceWith(503);
    expect(res.json).toHaveBeenCalledExactlyOnceWith(response);
  });

  it('keeps token_missing distinct after a successful OTP with no identity token', async () => {
    emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true });
    const res = buildRes();
    await controller.verifyAndLinkEmail(verificationReq(), res, vi.fn());
    expect(res.status).toHaveBeenCalledExactlyOnceWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: 'token_missing' }));
    expect(emailVerificationSvc.linkIdentity).not.toHaveBeenCalled();
  });

  it('still exposes a conflict only after the OTP succeeds, without resolving or logging the holder', async () => {
    emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
    emailVerificationSvc.linkIdentity.mockResolvedValue({ success: false, error: 'email already linked', message: 'linked to lf-fixture-owner' });
    emailVerificationSvc.resolveEmailToUsername.mockResolvedValue('lf-fixture-owner');
    emailVerificationSvc.resolveEmailToSub.mockResolvedValue('auth0|lf-fixture-owner');
    isIdentityAlreadyLinkedErrorMock.mockImplementation(isIdentityAlreadyLinkedError);
    const req = verificationReq();
    const res = buildRes();
    await controller.verifyAndLinkEmail(req, res, vi.fn());
    expect(res.status).toHaveBeenCalledExactlyOnceWith(409);
    expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: false, error: 'email already linked', message: EMAIL_ALREADY_LINKED_MESSAGE });
    expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'verify_and_link_email', 'Email already linked to another account');
    expect(logger.debug).not.toHaveBeenCalled();
    expect(emailVerificationSvc.resolveEmailToUsername).not.toHaveBeenCalled();
    expect(emailVerificationSvc.resolveEmailToSub).not.toHaveBeenCalled();
    expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
  });

  it('requires management authorization before consuming the OTP', async () => {
    profileAuthSvc.getManagementToken.mockReturnValue(null);
    const res = buildRes();
    await controller.verifyAndLinkEmail(verificationReq(), res, vi.fn());
    expect(res.status).toHaveBeenCalledExactlyOnceWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: 'management_token_required' }));
    expect(emailVerificationSvc.verifyOtp).not.toHaveBeenCalled();
  });

  it.each([
    ['Account & Settings › Identities', 'https://app.example/account/identities', '/account/identities'],
    ['the hub', 'https://app.example/profile/identities', '/profile/emails'],
    ['no page', undefined, '/profile/emails'],
  ])('returns Flow C from %s to the page that hosts the link', async (_page, referer, returnTo) => {
    profileAuthSvc.getManagementToken.mockReturnValue(null);
    const res = buildRes();
    const req = verificationReq();
    if (referer) req.headers = { ...req.headers, referer };
    await controller.verifyAndLinkEmail(req, res, vi.fn());
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ authorize_url: `/api/profile/auth/start?returnTo=${encodeURIComponent(returnTo)}` }));
  });
});

describe('ProfileController.getIdentities — primary email and multi-LFID reconciliation (#4123)', () => {
  const lfid = 'dev-user';
  const primary = 'dev@example.com';
  const memberId = 'member-1';
  let controller: ProfileController;

  function cdpRow(overrides: Record<string, unknown> & { id: string; platform: string; type: string; value: string }): Record<string, unknown> {
    return { verified: false, verifiedBy: null, source: 'cdp', icon: '', createdAt: '', updatedAt: '', ...overrides };
  }

  function mockCdpIdentities(identities: Record<string, unknown>[]): void {
    cdpSvc.getMemberIdentitiesForUser.mockResolvedValue({ memberId, identities });
  }

  const ownLfidRow = cdpRow({ id: 'cdp-lfid-own', platform: 'lfid', type: 'username', value: lfid, verified: true, verifiedBy: lfid });
  // A second LFID row marks a merged multi-LFID CDP profile.
  const otherLfidRow = cdpRow({ id: 'cdp-lfid-other', platform: 'lfid', type: 'username', value: 'other-lfid', verified: true, verifiedBy: 'other-lfid' });
  // The root account carries the primary email; it never maps to a CDP platform.
  const rootIdentity = {
    provider: 'auth0',
    user_id: 'root-1',
    connection: 'Username-Password-Authentication',
    isSocial: false,
    profileData: { email: primary },
  };

  async function fetchIdentities(oidcUser: Record<string, unknown> = { sub: 'auth0|dev-user', email: primary }): Promise<any[]> {
    const res = buildRes();
    const next = vi.fn();
    await controller.getIdentities(buildReq({ path: '/api/profile/identities', oidc: { user: oidcUser } }), res, next);
    expect(next).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0];
  }

  async function fetchProfileEmail(oidcUser: Record<string, unknown> = { sub: 'auth0|dev-user', email: primary }): Promise<string> {
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();
    await controller.getCurrentUserProfile(buildReq({ path: '/api/profile', oidc: { user: oidcUser } }), res, next);
    expect(next).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0].user.email;
  }

  const visible = (rows: any[]): any[] => rows.filter((row) => row.displayState !== 'hidden');
  const byId = (rows: any[], id: string): any => rows.find((row) => row.id === id);

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(auth0ToCdpProviderMap, { 'google-oauth2': 'google', github: 'github', email: 'email', linkedin: 'linkedin' });
    Object.assign(cdpPlatformToTypeMap, { google: 'email', email: 'email', linkedin: 'email', github: 'username', lfid: 'username' });
    getEffectiveUsernameMock.mockReturnValue(lfid);
    getUsernameFromAuthMock.mockResolvedValue(lfid);
    userSvc.getUserInfo.mockResolvedValue({ success: true, data: {} });
    getEffectiveEmailMock.mockReturnValue(primary);
    getEffectiveSubMock.mockReturnValue('auth0|dev-user');
    isImpersonatingMock.mockReturnValue(false);
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: primary, alternate_emails: [] });
    auth0Svc.getUserIdentities.mockResolvedValue([rootIdentity]);
    cdpSvc.verifyIdentity.mockResolvedValue(undefined);
    cdpSvc.createIdentity.mockResolvedValue(undefined);
    // Start every queued write synchronously so assertions can run right after the response.
    cdpSvc.runMemberIdentityWrites.mockImplementation((_req: unknown, _memberId: string, writes: (() => Promise<void>)[]) => {
      writes.forEach((write) => void write());
      return true;
    });
    controller = new ProfileController();
  });

  afterEach(() => {
    for (const map of [auth0ToCdpProviderMap, cdpPlatformToTypeMap]) {
      for (const key of Object.keys(map)) {
        delete map[key];
      }
    }
  });

  it('starts primary-email and metadata reads before either lookup completes', async () => {
    let releaseMetadata!: () => void;
    let releasePrimaryEmail!: () => void;
    const metadataRead = new Promise<void>((resolve) => {
      releaseMetadata = resolve;
    });
    const primaryEmailRead = new Promise<void>((resolve) => {
      releasePrimaryEmail = resolve;
    });
    userSvc.getUserInfo.mockImplementationOnce(async () => {
      await metadataRead;
      return { success: true, data: {} };
    });
    emailVerificationSvc.getUserEmails.mockImplementationOnce(async () => {
      await primaryEmailRead;
      return { primary_email: 'current-primary@example.org', alternate_emails: [] };
    });
    const res = { ...buildRes(), set: vi.fn() };
    const next = vi.fn();
    const profileRequest = controller.getCurrentUserProfile(
      buildReq({ path: '/api/profile', oidc: { user: { sub: 'auth0|dev-user', email: primary } } }),
      res,
      next
    );

    try {
      // Let the initial username lookup settle without releasing either service read.
      await Promise.resolve();
      expect(userSvc.getUserInfo).toHaveBeenCalledWith(expect.anything(), lfid);
      expect(emailVerificationSvc.getUserEmails).toHaveBeenCalledWith(expect.anything(), lfid);
      expect(res.json).not.toHaveBeenCalled();

      releaseMetadata();
      await Promise.resolve();
      expect(res.json).not.toHaveBeenCalled();
    } finally {
      releaseMetadata();
      releasePrimaryEmail();
      await profileRequest;
    }

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ user: expect.objectContaining({ email: 'current-primary@example.org' }) }));
    expect(next).not.toHaveBeenCalled();
  });

  it('uses the same current primary for the profile and identities after a mid-session change', async () => {
    const currentPrimary = 'new-primary@example.org';
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: ` ${currentPrimary} `, alternate_emails: [primary] });
    mockCdpIdentities([ownLfidRow]);

    expect(await fetchProfileEmail()).toBe(currentPrimary);
    const rows = await fetchIdentities();
    expect(rows.find((row) => row.isPrimary)?.value).toBe(currentPrimary);
    expect(emailVerificationSvc.getUserEmails).toHaveBeenCalledWith(expect.anything(), lfid);
  });

  it.each(['missing', 'blank', 'failure'])('keeps the profile and identities fallback aligned when auth-service primary is %s', async (scenario) => {
    if (scenario === 'failure') {
      emailVerificationSvc.getUserEmails.mockRejectedValue(new Error('unavailable'));
    } else {
      emailVerificationSvc.getUserEmails.mockResolvedValue(scenario === 'blank' ? { primary_email: '  ', alternate_emails: [] } : null);
    }
    getEffectiveEmailMock.mockReturnValue(null);
    mockCdpIdentities([ownLfidRow]);

    expect(await fetchProfileEmail()).toBe(primary);
    const rows = await fetchIdentities();
    expect(rows.find((row) => row.isPrimary)).toEqual(expect.objectContaining({ value: primary, verified: false }));
  });

  it('uses the impersonation target primary for both displays, never the operator session email', async () => {
    const targetPrimary = 'target-primary@example.org';
    isImpersonatingMock.mockReturnValue(true);
    // The profile helper's legacy bearer-token shortcut must not select the operator's account.
    getUsernameFromAuthMock.mockResolvedValue('operator-shortcut');
    getEffectiveEmailMock.mockReturnValue('target-old@example.org');
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: targetPrimary, alternate_emails: [] });
    mockCdpIdentities([ownLfidRow]);
    const operator = { sub: 'auth0|operator', email: 'operator@example.org' };

    expect(await fetchProfileEmail(operator)).toBe(targetPrimary);
    expect((await fetchIdentities(operator)).find((row) => row.isPrimary)?.value).toBe(targetPrimary);
    expect(emailVerificationSvc.getUserEmails.mock.calls.map(([, identifier]) => identifier)).toEqual([lfid, lfid]);
  });

  it('does not query auth-service using a profile fallback when no effective LFID is available', async () => {
    getEffectiveUsernameMock.mockReturnValue(null);
    getUsernameFromAuthMock.mockResolvedValue('profile-fallback');

    expect(await fetchProfileEmail()).toBe(primary);
    expect(emailVerificationSvc.getUserEmails).not.toHaveBeenCalled();
  });

  it.each(['target-old@example.org', null])('falls back only to the target email (%s) while impersonating', async (targetEmail) => {
    isImpersonatingMock.mockReturnValue(true);
    getEffectiveEmailMock.mockReturnValue(targetEmail);
    emailVerificationSvc.getUserEmails.mockRejectedValue(new Error('unavailable'));

    expect(await fetchProfileEmail({ sub: 'auth0|operator', email: 'operator@example.org' })).toBe(targetEmail || '');
  });

  it('shows a primary email that CDP attributes to another LFID on a merged profile, without writing to CDP', async () => {
    mockCdpIdentities([
      ownLfidRow,
      otherLfidRow,
      cdpRow({ id: 'cdp-primary', platform: 'email', type: 'email', value: primary, verified: true, verifiedBy: 'other-lfid' }),
    ]);

    const rows = await fetchIdentities();

    expect(byId(rows, 'cdp-primary')).toEqual(expect.objectContaining({ displayState: 'verified', isPrimary: true }));
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('shows the primary as unverified when the session has not passed email_verified', async () => {
    getEffectiveEmailMock.mockReturnValue(null);
    mockCdpIdentities([
      ownLfidRow,
      otherLfidRow,
      cdpRow({ id: 'cdp-primary', platform: 'email', type: 'email', value: primary, verified: true, verifiedBy: 'other-lfid' }),
    ]);

    const rows = await fetchIdentities();

    expect(byId(rows, 'cdp-primary')).toEqual(expect.objectContaining({ displayState: 'unverified', isPrimary: true }));
  });

  it('adds one display-only synthetic primary row when neither CDP nor auth-service has the address', async () => {
    mockCdpIdentities([ownLfidRow]);

    const rows = await fetchIdentities();

    const primaryRows = rows.filter((row) => row.isPrimary);
    expect(primaryRows).toEqual([
      expect.objectContaining({
        id: 'primary-email',
        platform: 'email',
        type: 'email',
        value: primary,
        verified: true,
        verifiedBy: null,
        source: 'auth-service',
        displayState: 'verified',
        inAuth0: false,
      }),
    ]);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('on a merged profile hides only rows verified by a different owner', async () => {
    mockCdpIdentities([
      ownLfidRow,
      otherLfidRow,
      cdpRow({ id: 'cdp-other-owner', platform: 'email', type: 'email', value: 'old@example.org', verified: true, verifiedBy: 'other-lfid' }),
      cdpRow({ id: 'cdp-own', platform: 'email', type: 'email', value: 'mine@example.org', verified: true, verifiedBy: lfid }),
    ]);

    const rows = await fetchIdentities();

    expect(byId(rows, 'cdp-other-owner').displayState).toBe('hidden');
    expect(byId(rows, 'cdp-own').displayState).toBe('unverified');
  });

  it('never treats a LinkedIn row as the primary email', async () => {
    mockCdpIdentities([ownLfidRow, cdpRow({ id: 'cdp-linkedin', platform: 'linkedin', type: 'email', value: primary })]);

    const rows = await fetchIdentities();

    const linkedin = byId(rows, 'cdp-linkedin');
    expect(linkedin.isPrimary).toBeUndefined();
    expect(linkedin.displayState).toBe('unverified');
    expect(byId(rows, 'primary-email')).toEqual(expect.objectContaining({ isPrimary: true, displayState: 'verified' }));
  });

  // #4124: a linked LinkedIn login proves the LinkedIn identity only — it must never verify an email
  // row that happens to carry the same address, either on display or by an auto-verify write to CDP.
  it('keeps a non-primary email row unverified next to a verified LinkedIn identity with the same address', async () => {
    const shared = 'shared@person.example';
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'linkedin', user_id: 'linkedin|1', connection: 'linkedin', isSocial: true, profileData: { email: shared } },
    ]);
    mockCdpIdentities([
      ownLfidRow,
      cdpRow({ id: 'cdp-shared-email', platform: 'email', type: 'email', value: shared }),
      cdpRow({ id: 'cdp-shared-linkedin', platform: 'linkedin', type: 'email', value: shared }),
    ]);

    const rows = await fetchIdentities();

    expect(byId(rows, 'cdp-shared-email')).toEqual(expect.objectContaining({ displayState: 'unverified', inAuth0: false }));
    expect(byId(rows, 'cdp-shared-email').isPrimary).toBeUndefined();
    expect(byId(rows, 'cdp-shared-linkedin')).toEqual(expect.objectContaining({ displayState: 'verified', inAuth0: true }));
    expect(cdpSvc.verifyIdentity.mock.calls.map(([, , identityId]) => identityId)).not.toContain('cdp-shared-email');
  });

  it('matches an auth-service email identity against CDP case-insensitively', async () => {
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'email', user_id: 'email|1', connection: 'email', isSocial: false, profileData: { email: 'Dev@Example.com' } },
    ]);
    mockCdpIdentities([ownLfidRow, cdpRow({ id: 'cdp-email', platform: 'email', type: 'email', value: 'dev@example.com', verified: true, verifiedBy: lfid })]);

    const rows = await fetchIdentities();

    const emailRows = visible(rows).filter((row) => row.type === 'email');
    expect(emailRows).toEqual([expect.objectContaining({ id: 'cdp-email', displayState: 'verified', inAuth0: true, isPrimary: true })]);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('keeps linked Google and email logins on the primary address visible and removable', async () => {
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'google-oauth2', user_id: 'google-oauth2|1', connection: 'google-oauth2', isSocial: true, profileData: { email: primary } },
      { provider: 'email', user_id: 'email|1', connection: 'email', isSocial: false, profileData: { email: primary } },
    ]);
    mockCdpIdentities([ownLfidRow]);

    const rows = await fetchIdentities();

    const emailRows = visible(rows).filter((row) => row.type === 'email');
    expect(emailRows).toHaveLength(2);
    expect(emailRows.every((row) => row.auth0UserId)).toBe(true);
    expect(emailRows.filter((row) => row.isPrimary)).toHaveLength(1);
    expect(byId(rows, 'primary-email')).toBeUndefined();
  });

  it('shows the primary address once when CDP holds duplicate rows for it', async () => {
    mockCdpIdentities([
      ownLfidRow,
      cdpRow({ id: 'cdp-dup-1', platform: 'email', type: 'email', value: primary }),
      cdpRow({ id: 'cdp-dup-2', platform: 'email', type: 'email', value: 'DEV@example.com' }),
    ]);

    const rows = await fetchIdentities();

    expect(visible(rows).filter((row) => row.type === 'email')).toEqual([expect.objectContaining({ id: 'cdp-dup-1', isPrimary: true })]);
    expect(byId(rows, 'cdp-dup-2').displayState).toBe('hidden');
  });

  it('falls back to the session email when the auth-service email read fails', async () => {
    emailVerificationSvc.getUserEmails.mockResolvedValue(null);
    mockCdpIdentities([ownLfidRow]);

    const rows = await fetchIdentities();

    expect(emailVerificationSvc.getUserEmails).toHaveBeenCalledWith(expect.anything(), lfid);
    expect(byId(rows, 'primary-email')).toEqual(expect.objectContaining({ value: primary, displayState: 'verified', isPrimary: true }));
  });

  it('trusts a primary changed mid-session while the session still holds the old verified email', async () => {
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'new-primary@example.com', alternate_emails: [] });
    mockCdpIdentities([ownLfidRow]);

    const rows = await fetchIdentities();

    expect(byId(rows, 'primary-email')).toEqual(
      expect.objectContaining({ value: 'new-primary@example.com', verified: true, displayState: 'verified', isPrimary: true })
    );
  });

  it('keeps an unverified session email as an unverified primary when the auth-service read fails', async () => {
    getEffectiveEmailMock.mockReturnValue(null);
    emailVerificationSvc.getUserEmails.mockResolvedValue(null);
    mockCdpIdentities([ownLfidRow]);

    const rows = await fetchIdentities({ sub: 'auth0|dev-user', email: 'Unverified@example.com', email_verified: false });

    expect(byId(rows, 'primary-email')).toEqual(
      expect.objectContaining({ value: 'Unverified@example.com', verified: false, displayState: 'unverified', isPrimary: true })
    );
  });

  it("falls back to the impersonation target's email, never the impersonator's, when the auth-service read fails", async () => {
    isImpersonatingMock.mockReturnValue(true);
    getEffectiveEmailMock.mockReturnValue('target@example.com');
    emailVerificationSvc.getUserEmails.mockResolvedValue(null);
    mockCdpIdentities([ownLfidRow]);

    const rows = await fetchIdentities({ sub: 'auth0|admin', email: 'admin@example.com', email_verified: true });

    expect(rows.filter((row) => row.isPrimary)).toEqual([expect.objectContaining({ id: 'primary-email', value: 'target@example.com' })]);
  });

  it('shows one row for a linked login that case-variant CDP rows both match', async () => {
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'email', user_id: 'email|1', connection: 'email', isSocial: false, profileData: { email: primary } },
    ]);
    mockCdpIdentities([
      ownLfidRow,
      cdpRow({ id: 'cdp-lower', platform: 'email', type: 'email', value: primary, verified: true, verifiedBy: lfid }),
      cdpRow({ id: 'cdp-upper', platform: 'email', type: 'email', value: 'DEV@example.com', verified: true, verifiedBy: lfid }),
    ]);

    const rows = await fetchIdentities();

    expect(visible(rows).filter((row) => row.type === 'email')).toEqual([
      expect.objectContaining({ id: 'cdp-lower', auth0UserId: 'email|1', isPrimary: true }),
    ]);
    expect(byId(rows, 'cdp-upper').displayState).toBe('hidden');
  });

  it('keeps a linked LinkedIn email visible when a username row with the same value comes first', async () => {
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'linkedin', user_id: 'linkedin|1', connection: 'linkedin', isSocial: true, profileData: { email: primary } },
    ]);
    mockCdpIdentities([
      ownLfidRow,
      cdpRow({ id: 'cdp-linkedin-username', platform: 'linkedin', type: 'username', value: primary }),
      cdpRow({ id: 'cdp-linkedin-email', platform: 'linkedin', type: 'email', value: primary }),
    ]);

    const rows = await fetchIdentities();

    expect(visible(rows).filter((row) => row.platform === 'linkedin')).toEqual([
      expect.objectContaining({ id: 'cdp-linkedin-email', type: 'email', displayState: 'verified', auth0UserId: 'linkedin|1' }),
    ]);
    expect(byId(rows, 'cdp-linkedin-username')).toBeUndefined();
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalledWith(expect.anything(), memberId, 'cdp-linkedin-username', lfid);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('keeps a linked Google email visible when an unsupported email username row comes first', async () => {
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'google-oauth2', user_id: 'google-1', connection: 'google-oauth2', isSocial: true, profileData: { email: primary } },
    ]);
    mockCdpIdentities([
      ownLfidRow,
      cdpRow({ id: 'cdp-email-username', platform: 'email', type: 'username', value: primary }),
      cdpRow({ id: 'cdp-google-email', platform: 'email', type: 'email', value: primary }),
    ]);

    const rows = await fetchIdentities();

    expect(visible(rows).filter((row) => row.platform === 'google')).toEqual([
      expect.objectContaining({ id: 'cdp-google-email', type: 'email', displayState: 'verified', auth0UserId: 'google-1' }),
    ]);
    expect(byId(rows, 'cdp-email-username')).toBeUndefined();
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalledWith(expect.anything(), memberId, 'cdp-email-username', lfid);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('keeps linked accounts from different providers visible when their provider-specific user IDs collide', async () => {
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'github', user_id: '12345', connection: 'github', isSocial: true, profileData: { nickname: 'dev-gh' } },
      { provider: 'linkedin', user_id: '12345', connection: 'linkedin', isSocial: true, profileData: { email: 'dev-linkedin@example.org' } },
    ]);
    mockCdpIdentities([
      ownLfidRow,
      cdpRow({ id: 'cdp-github', platform: 'github', type: 'username', value: 'dev-gh', verified: true, verifiedBy: lfid }),
      cdpRow({ id: 'cdp-linkedin', platform: 'linkedin', type: 'email', value: 'dev-linkedin@example.org', verified: true, verifiedBy: lfid }),
    ]);

    const rows = await fetchIdentities();

    expect(visible(rows).filter((row) => row.auth0UserId)).toEqual([
      expect.objectContaining({ id: 'cdp-github', platform: 'github', displayState: 'verified', auth0UserId: '12345' }),
      expect.objectContaining({ id: 'cdp-linkedin', platform: 'linkedin', displayState: 'verified', auth0UserId: '12345' }),
    ]);
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('marks the primary without any CDP writes while impersonating', async () => {
    isImpersonatingMock.mockReturnValue(true);
    auth0Svc.getUserIdentities.mockResolvedValue([
      rootIdentity,
      { provider: 'github', user_id: 'github|1', connection: 'github', isSocial: true, profileData: { nickname: 'dev-gh' } },
    ]);
    mockCdpIdentities([
      cdpRow({ id: 'cdp-lfid-own', platform: 'lfid', type: 'username', value: lfid }),
      otherLfidRow,
      cdpRow({ id: 'cdp-primary', platform: 'email', type: 'email', value: primary, verified: true, verifiedBy: 'other-lfid' }),
    ]);

    const rows = await fetchIdentities();

    expect(byId(rows, 'cdp-primary')).toEqual(expect.objectContaining({ isPrimary: true, displayState: 'verified' }));
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
    expect(cdpSvc.runMemberIdentityWrites).not.toHaveBeenCalled();
  });

  // #4523: parallel writes on one member deadlock CDP, so they go through one sequential chain.
  describe('CDP write queue (#4523)', () => {
    beforeEach(() => {
      auth0Svc.getUserIdentities.mockResolvedValue([
        rootIdentity,
        { provider: 'github', user_id: 'github|1', connection: 'github', isSocial: true, profileData: { nickname: 'dev-gh' } },
        { provider: 'linkedin', user_id: 'linkedin|1', connection: 'linkedin', isSocial: true, profileData: { email: 'dev-li@example.org' } },
      ]);
      // An unverified own LFID row plus two auth-service identities missing from CDP: three writes.
      mockCdpIdentities([cdpRow({ id: 'cdp-lfid-own', platform: 'lfid', type: 'username', value: lfid })]);
    });

    it('hands every write for one GET to a single member-scoped chain, without re-resolving the member', async () => {
      await fetchIdentities();

      expect(cdpSvc.runMemberIdentityWrites).toHaveBeenCalledExactlyOnceWith(expect.anything(), memberId, expect.any(Array));
      expect(cdpSvc.runMemberIdentityWrites.mock.calls[0][2]).toHaveLength(3);
      expect(cdpSvc.verifyIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), memberId, 'cdp-lfid-own', lfid);
      expect(cdpSvc.createIdentity.mock.calls.map(([, id, body]) => [id, body.platform, body.value])).toEqual([
        [memberId, 'github', 'dev-gh'],
        [memberId, 'linkedin', 'dev-li@example.org'],
      ]);
      expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
    });

    it('does not start any write before the chain runs them', async () => {
      cdpSvc.runMemberIdentityWrites.mockReturnValue(false);

      await fetchIdentities();

      expect(cdpSvc.runMemberIdentityWrites).toHaveBeenCalledOnce();
      expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
      expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
    });

    it('skips writes when CDP has no member to write to, still returning the synthetic rows', async () => {
      cdpSvc.getMemberIdentitiesForUser.mockResolvedValue({ memberId: null, identities: [] });

      const rows = await fetchIdentities();

      expect(byId(rows, 'auth0:github|1')).toEqual(expect.objectContaining({ displayState: 'verified', value: 'dev-gh' }));
      expect(cdpSvc.runMemberIdentityWrites).not.toHaveBeenCalled();
    });
  });
});

// auth-service (lfx-v2-auth-service#114) recognizes an address already connected to the caller when
// the OTP request carries the caller's own Flow C token, and replies with a token-free success.
describe('ProfileController — already-connected email (#4253)', () => {
  const ownedEmail = 'owned@example.test';
  const alreadyConnectedReply = { success: true, message: 'email already connected to this account', data: { status: 'already_connected' } };
  let controller: ProfileController;

  function verifyReq(): any {
    return buildReq({
      path: '/api/profile/identities/email/verify',
      body: { email: ownedEmail, otp: '123456' },
      oidc: { user: { sub: 'auth0|user-1', username: 'user-1' } },
    });
  }

  function expectNoWrites(): void {
    expect(emailVerificationSvc.linkIdentity).not.toHaveBeenCalled();
    expect(populateApiGatewayTokenMock).not.toHaveBeenCalled();
    expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
    expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
    expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
    expect(cdpSvc.rejectIdentityForUser).not.toHaveBeenCalled();
  }

  // CDP rows for the fire-and-forget verification follow-up after a link (#4329).
  function cdpRow(id: string, platform: string, value: string): Record<string, unknown> {
    return { id, platform, type: 'email', value, verified: false, verifiedBy: null, source: 'cdp', icon: '', createdAt: '', updatedAt: '' };
  }

  // Decoys precede the target, so a looser predicate would select one of them first.
  const cdpDecoys = [cdpRow('cdp-social-same-value', 'google', ownedEmail), cdpRow('cdp-email-other', 'email', 'other@example.test')];
  const cdpTargetCases: [string, string][] = [
    ['exact-case', ownedEmail],
    ['mixed-case', 'Owned@EXAMPLE.TEST'],
    ['whitespace-padded', '  owned@example.test  '],
  ];
  const cdpNoTargetCases: [string, Record<string, unknown>[]][] = [
    ['no identities', []],
    ['only a same-value social row and a different email row', cdpDecoys],
  ];

  // The CDP follow-up is not awaited by the handler; one macrotask drains its already-settled mocks.
  async function drainCdpFollowUp(): Promise<void> {
    await new Promise((resolve) => setImmediate(resolve));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('M2M_AUTH_ISSUER_BASE_URL', '');
    isImpersonatingMock.mockReturnValue(false);
    isIdentityAlreadyLinkedErrorMock.mockReturnValue(false);
    getEffectiveUsernameMock.mockReturnValue('user-1');
    profileAuthSvc.isProfileAuthConfigured.mockReturnValue(true);
    profileAuthSvc.getManagementToken.mockReturnValue('synthetic-user-mgmt-token');
    emailVerificationSvc.linkIdentity.mockResolvedValue({ success: true });
    cdpSvc.getIdentitiesForUser.mockResolvedValue([]);
    cdpSvc.verifyIdentityForUser.mockResolvedValue(undefined);
    userSvc.syncVerifiedEmailToUserService.mockResolvedValue(true);
    socialVerificationSvc.getPendingSocialConnect.mockReturnValue(undefined);
    controller = new ProfileController();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  describe('verifyAndLinkEmail', () => {
    it('returns the already-connected success without linking, syncing, or touching CDP', async () => {
      emailVerificationSvc.verifyOtp.mockResolvedValue(alreadyConnectedReply);
      const req = verifyReq();
      const res = buildRes();

      await controller.verifyAndLinkEmail(req, res, vi.fn());

      expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledExactlyOnceWith(req, ownedEmail, '123456', 'synthetic-user-mgmt-token');
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: true, status: EMAIL_ALREADY_CONNECTED_STATUS, message: EMAIL_ALREADY_CONNECTED_MESSAGE });
      expect(logger.success).toHaveBeenCalledExactlyOnceWith(req, 'verify_and_link_email', expect.any(Number), { status: EMAIL_ALREADY_CONNECTED_STATUS });
      expect(generateM2MTokenMock).not.toHaveBeenCalled();
      expectNoWrites();
    });

    it('sends the user token and links a new address exactly as before, without a status', async () => {
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      const req = verifyReq();
      const res = buildRes();

      await controller.verifyAndLinkEmail(req, res, vi.fn());

      expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledWith(req, ownedEmail, '123456', 'synthetic-user-mgmt-token');
      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledExactlyOnceWith(req, 'synthetic-user-mgmt-token', 'synthetic-identity-token');
      expect(userSvc.syncVerifiedEmailToUserService).toHaveBeenCalledWith(req, ownedEmail);
      expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: true, message: 'Email identity verified and linked successfully' });
    });

    describe('CDP identity verification follow-up (#4329)', () => {
      const linkedJson = { success: true, message: 'Email identity verified and linked successfully' };

      beforeEach(() => {
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      });

      it.each(cdpTargetCases)('verifies the %s CDP email row for the linked address', async (_label, cdpValue) => {
        cdpSvc.getIdentitiesForUser.mockResolvedValueOnce([...cdpDecoys, cdpRow('cdp-email-target', 'email', cdpValue)]);
        const req = verifyReq();
        const res = buildRes();

        await controller.verifyAndLinkEmail(req, res, vi.fn());
        await drainCdpFollowUp();

        expect(cdpSvc.getIdentitiesForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1');
        expect(cdpSvc.verifyIdentityForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1', 'cdp-email-target');
        expect(res.json).toHaveBeenCalledExactlyOnceWith(linkedJson);
      });

      it.each(cdpNoTargetCases)('verifies nothing when the lookup returns %s', async (_label, identities) => {
        cdpSvc.getIdentitiesForUser.mockResolvedValueOnce(identities);
        const req = verifyReq();
        const res = buildRes();

        await controller.verifyAndLinkEmail(req, res, vi.fn());
        await drainCdpFollowUp();

        expect(cdpSvc.getIdentitiesForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1');
        expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledExactlyOnceWith(linkedJson);
      });

      it('keeps the linked success when the CDP lookup fails', async () => {
        const err = new Error('synthetic CDP lookup failure');
        cdpSvc.getIdentitiesForUser.mockRejectedValueOnce(err);
        const req = verifyReq();
        const res = buildRes();
        const next = vi.fn();

        await controller.verifyAndLinkEmail(req, res, next);
        await drainCdpFollowUp();

        expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
        expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'verify_and_link_email', 'CDP identity lookup failed (non-blocking)', { err });
        expect(res.status).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledExactlyOnceWith(linkedJson);
        expect(next).not.toHaveBeenCalled();
      });

      it('keeps the linked success when the CDP verification write fails', async () => {
        const err = new Error('synthetic CDP verify failure');
        cdpSvc.getIdentitiesForUser.mockResolvedValueOnce([cdpRow('cdp-email-target', 'email', 'Owned@EXAMPLE.TEST')]);
        cdpSvc.verifyIdentityForUser.mockRejectedValueOnce(err);
        const req = verifyReq();
        const res = buildRes();
        const next = vi.fn();

        await controller.verifyAndLinkEmail(req, res, next);
        await drainCdpFollowUp();

        expect(cdpSvc.verifyIdentityForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1', 'cdp-email-target');
        expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'verify_and_link_email', 'CDP verify failed (non-blocking)', { err });
        expect(res.status).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledExactlyOnceWith(linkedJson);
        expect(next).not.toHaveBeenCalled();
      });
    });

    it('keeps the legacy fallback tokenless: never forwards the M2M link credential to OTP verification', async () => {
      profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);
      generateM2MTokenMock.mockResolvedValue('synthetic-m2m-token');
      vi.stubEnv('M2M_AUTH_ISSUER_BASE_URL', 'https://issuer.example.test/');
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      const req = verifyReq();
      const res = buildRes();

      await controller.verifyAndLinkEmail(req, res, vi.fn());

      expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledExactlyOnceWith(req, ownedEmail, '123456', undefined);
      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledWith(req, 'synthetic-m2m-token', 'synthetic-identity-token');
    });

    it('treats a status-only success on the tokenless fallback as malformed (token_missing)', async () => {
      profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);
      generateM2MTokenMock.mockResolvedValue('synthetic-m2m-token');
      vi.stubEnv('M2M_AUTH_ISSUER_BASE_URL', 'https://issuer.example.test/');
      emailVerificationSvc.verifyOtp.mockResolvedValue(alreadyConnectedReply);
      const res = buildRes();

      await controller.verifyAndLinkEmail(verifyReq(), res, vi.fn());

      expect(res.status).toHaveBeenCalledExactlyOnceWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: 'token_missing' }));
      expectNoWrites();
    });

    it.each([{ status: 'connected' }, { status: 'ALREADY_CONNECTED' }, {}])('rejects a tokenless success with data %j as token_missing', async (data) => {
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data });
      const res = buildRes();

      await controller.verifyAndLinkEmail(verifyReq(), res, vi.fn());

      expect(res.status).toHaveBeenCalledExactlyOnceWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, error: 'token_missing' }));
      expectNoWrites();
    });

    it('never treats an unsuccessful reply carrying the status as success (floor-held generic 400)', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(0);
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'invalid code', data: { status: 'already_connected' } });
      const res = buildRes();

      const pending = controller.verifyAndLinkEmail(verifyReq(), res, vi.fn());
      await vi.advanceTimersByTimeAsync(EMAIL_VERIFICATION_MIN_RESPONSE_MS);
      await pending;

      expect(res.status).toHaveBeenCalledExactlyOnceWith(400);
      expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: false, error: EMAIL_VERIFICATION_FAILED_ERROR, message: EMAIL_VERIFICATION_FAILED_MESSAGE });
      expectNoWrites();
    });

    it('requires management authorization before consuming the OTP', async () => {
      profileAuthSvc.getManagementToken.mockReturnValue(null);
      const req = verifyReq();
      req.appSession = {};
      const res = buildRes();

      await controller.verifyAndLinkEmail(req, res, vi.fn());

      expect(res.status).toHaveBeenCalledExactlyOnceWith(403);
      expect(emailVerificationSvc.verifyOtp).not.toHaveBeenCalled();
      expect(req.appSession.pendingEmailVerification).toEqual({ email: ownedEmail, otp: '123456' });
    });

    it('keeps service unavailability a retryable 503', async () => {
      const response = { success: false, error: 'Service temporarily unavailable', message: 'Try again later' };
      emailVerificationSvc.verifyOtp.mockResolvedValue(response);
      const res = buildRes();

      await controller.verifyAndLinkEmail(verifyReq(), res, vi.fn());

      expect(res.status).toHaveBeenCalledExactlyOnceWith(503);
      expect(res.json).toHaveBeenCalledExactlyOnceWith(response);
    });

    it('answers a post-proof link conflict with neutral copy that never asserts another account or names the owner', async () => {
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      emailVerificationSvc.linkIdentity.mockResolvedValue({ success: false, error: 'email already linked', message: 'linked to lf-fixture-owner' });
      emailVerificationSvc.resolveEmailToUsername.mockResolvedValue('lf-fixture-owner');
      isIdentityAlreadyLinkedErrorMock.mockReturnValue(true);
      const res = buildRes();

      await controller.verifyAndLinkEmail(verifyReq(), res, vi.fn());

      expect(res.status).toHaveBeenCalledExactlyOnceWith(409);
      expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: false, error: 'email already linked', message: EMAIL_ALREADY_LINKED_MESSAGE });
      expect(EMAIL_ALREADY_LINKED_MESSAGE).not.toMatch(/another account/i);
      expect(JSON.stringify(res.json.mock.calls)).not.toContain('lf-fixture-owner');
    });
  });

  describe('handleProfileAuthCallback with a pending email verification', () => {
    function callbackReq(appSession: Record<string, unknown> = { pendingEmailVerification: { email: ownedEmail, otp: '654321' } }): any {
      return buildReq({
        path: '/api/profile/auth/callback',
        query: { state: 'state-1', code: 'code-1' },
        oidc: { user: { sub: 'auth0|user-1', username: 'user-1' } },
        appSession,
      });
    }

    const successRedirect = '/profile/emails?success=profile_token_obtained';
    const retryRedirect = `${successRedirect}&${EMAIL_CALLBACK_STATUS_PARAM}=${EMAIL_CALLBACK_RETRY_REQUIRED_STATUS}`;

    beforeEach(() => {
      authStateSvc.consume.mockResolvedValue({ sub: 'auth0|user-1', returnTo: '/profile/emails' });
      profileAuthSvc.exchangeCodeForToken.mockResolvedValue({ access_token: 'synthetic-user-mgmt-token', token_type: 'Bearer', scope: '', expires_in: 3600 });
      profileAuthSvc.decodeAndValidateSub.mockReturnValue(true);
    });

    it('recognizes an already-connected address with the stored user token and writes nothing', async () => {
      emailVerificationSvc.verifyOtp.mockResolvedValue(alreadyConnectedReply);
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(profileAuthSvc.storeManagementToken.mock.invocationCallOrder[0]).toBeLessThan(profileAuthSvc.getManagementToken.mock.invocationCallOrder[0]);
      expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledExactlyOnceWith(req, ownedEmail, '654321', 'synthetic-user-mgmt-token');
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(`${successRedirect}&${EMAIL_CALLBACK_STATUS_PARAM}=${EMAIL_ALREADY_CONNECTED_STATUS}`);
      expect(req.appSession.pendingEmailVerification).toBeUndefined();
      expect(logger.info).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Pending email already connected to this account');
      expectNoWrites();
    });

    it('links a new address with no email outcome marker (unchanged behavior)', async () => {
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledExactlyOnceWith(req, 'synthetic-user-mgmt-token', 'synthetic-identity-token');
      expect(userSvc.syncVerifiedEmailToUserService).toHaveBeenCalledWith(req, ownedEmail);
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
      expect(logger.info).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Pending email verification completed');
    });

    describe('CDP identity verification follow-up (#4329)', () => {
      beforeEach(() => {
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      });

      it.each(cdpTargetCases)('verifies the %s CDP email row for the replayed address', async (_label, cdpValue) => {
        cdpSvc.getIdentitiesForUser.mockResolvedValueOnce([...cdpDecoys, cdpRow('cdp-email-target', 'email', cdpValue)]);
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);
        await drainCdpFollowUp();

        expect(cdpSvc.getIdentitiesForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1');
        expect(cdpSvc.verifyIdentityForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1', 'cdp-email-target');
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
        expect(req.appSession.pendingEmailVerification).toBeUndefined();
      });

      it.each(cdpNoTargetCases)('verifies nothing when the lookup returns %s', async (_label, identities) => {
        cdpSvc.getIdentitiesForUser.mockResolvedValueOnce(identities);
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);
        await drainCdpFollowUp();

        expect(cdpSvc.getIdentitiesForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1');
        expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
        expect(req.appSession.pendingEmailVerification).toBeUndefined();
      });

      it('keeps the success redirect when the CDP lookup fails', async () => {
        const err = new Error('synthetic CDP lookup failure');
        cdpSvc.getIdentitiesForUser.mockRejectedValueOnce(err);
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);
        await drainCdpFollowUp();

        expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
        expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'CDP identity lookup failed (non-blocking)', { err });
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
        expect(req.appSession.pendingEmailVerification).toBeUndefined();
      });

      it('keeps the success redirect when the CDP verification write fails', async () => {
        const err = new Error('synthetic CDP verify failure');
        cdpSvc.getIdentitiesForUser.mockResolvedValueOnce([cdpRow('cdp-email-target', 'email', 'Owned@EXAMPLE.TEST')]);
        cdpSvc.verifyIdentityForUser.mockRejectedValueOnce(err);
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);
        await drainCdpFollowUp();

        expect(cdpSvc.verifyIdentityForUser).toHaveBeenCalledExactlyOnceWith(req, 'user-1', 'cdp-email-target');
        expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'CDP verify failed (non-blocking)', { err });
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
        expect(req.appSession.pendingEmailVerification).toBeUndefined();
      });
    });

    it.each([
      ['gateway token population', (err: Error) => populateApiGatewayTokenMock.mockRejectedValueOnce(err)],
      ['v1 email sync', (err: Error) => userSvc.syncVerifiedEmailToUserService.mockRejectedValueOnce(err)],
    ])('keeps a completed link successful when %s fails, without logging the email', async (_label, arrange) => {
      const err = new Error('synthetic follow-up failure');
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      arrange(err);
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Pending verification follow-up sync failed (non-blocking)', {
        err,
      });
      expect(logger.info).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Pending email verification completed');
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
      expect(req.appSession.pendingEmailVerification).toBeUndefined();
      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledTimes(1);
      expect(cdpSvc.getIdentitiesForUser).toHaveBeenCalledWith(req, 'user-1');
    });

    it('adds no email outcome to an ordinary authorization without a pending verification', async () => {
      const res = buildRes();

      await controller.handleProfileAuthCallback(callbackReq({}), res);

      expect(emailVerificationSvc.verifyOtp).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
    });

    it('does not consume the code when the user token is unavailable, and drops the attempt with the retry marker', async () => {
      profileAuthSvc.getManagementToken.mockReturnValue(null);
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(emailVerificationSvc.verifyOtp).not.toHaveBeenCalled();
      expect(req.appSession.pendingEmailVerification).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(retryRedirect);
      expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Pending verification skipped: management token unavailable');
      expectNoWrites();
    });

    it.each([
      [
        'an OTP/provider failure',
        () => emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'failed to exchange OTP for token: invalid code' }),
      ],
      ['a service outage', () => emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'Service temporarily unavailable' })],
      ['a malformed tokenless success', () => emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { status: 'unexpected' } })],
      ['a thrown verification error', () => emailVerificationSvc.verifyOtp.mockRejectedValue(new Error('boom'))],
    ])('reports %s with the same generic retry marker and no link', async (_label, arrange) => {
      arrange();
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledTimes(1);
      expect(req.appSession.pendingEmailVerification).toBeUndefined();
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(retryRedirect);
      expect(logger.warning).toHaveBeenCalledTimes(1);
      expect(vi.mocked(logger.warning).mock.calls[0][3]).not.toHaveProperty('email');
      expectNoWrites();
    });

    it('reports a non-conflict link failure with the retry marker and skips the follow-up writes', async () => {
      isIdentityAlreadyLinkedErrorMock.mockImplementation(isIdentityAlreadyLinkedError);
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
      emailVerificationSvc.linkIdentity.mockResolvedValue({ success: false, error: 'failed to link identity' });
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledTimes(1);
      expect(populateApiGatewayTokenMock).not.toHaveBeenCalled();
      expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledExactlyOnceWith(retryRedirect);
      expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Pending verification link failed', {
        error: 'failed to link identity',
      });
    });

    describe('a proven linked-address conflict', () => {
      const alreadyLinkedRedirect = `${successRedirect}&${EMAIL_CALLBACK_STATUS_PARAM}=${EMAIL_CALLBACK_ALREADY_LINKED_STATUS}`;

      beforeEach(() => {
        isIdentityAlreadyLinkedErrorMock.mockImplementation(isIdentityAlreadyLinkedError);
        linkedEmailSupportSvc.issue.mockResolvedValue('a'.repeat(64));
      });

      function expectAlreadyLinkedOutcome(req: any, res: any): void {
        expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledTimes(1);
        expect(req.appSession.pendingEmailVerification).toBeUndefined();
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(`${alreadyLinkedRedirect}&${EMAIL_LINKED_SUPPORT_CONTEXT_PARAM}=${'a'.repeat(64)}`);
        expect(linkedEmailSupportSvc.issue).toHaveBeenCalledExactlyOnceWith('auth0|user-1', ownedEmail);
        expect(JSON.stringify(res.redirect.mock.calls)).not.toContain(ownedEmail);
        expect(JSON.stringify(res.redirect.mock.calls)).not.toContain('654321');
        expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'profile_auth_callback', 'Email already linked to another account');
        expect(emailVerificationSvc.resolveEmailToUsername).not.toHaveBeenCalled();
        expect(emailVerificationSvc.resolveEmailToSub).not.toHaveBeenCalled();
        expect(logger.success).toHaveBeenCalledWith(
          req,
          'profile_auth_callback',
          expect.any(Number),
          expect.objectContaining({ pending_verification_completed: false, pending_email_status: EMAIL_CALLBACK_ALREADY_LINKED_STATUS })
        );
        expect(JSON.stringify(res.redirect.mock.calls)).not.toContain('lf-fixture-owner');
      }

      it('returns the already-linked marker for a conflict at OTP verification, without linking or writing', async () => {
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'email already linked', message: 'linked to lf-fixture-owner' });
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);

        expectAlreadyLinkedOutcome(req, res);
        expectNoWrites();
      });

      it.each([
        '/profile',
        '/profile/email',
        '/profile/identities',
        '/profile/password',
        '/profile/linux-email',
        '/profile/settings',
        '/account/identities',
        '/account/linux-email',
      ])('issues support context for the profile-layout or Account & Settings return %s', async (returnTo) => {
        authStateSvc.consume.mockResolvedValue({ sub: 'auth0|user-1', returnTo });
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'email already linked' });
        const res = buildRes();

        await controller.handleProfileAuthCallback(callbackReq(), res);

        expect(linkedEmailSupportSvc.issue).toHaveBeenCalledExactlyOnceWith('auth0|user-1', ownedEmail);
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(
          `${returnTo}?success=profile_token_obtained&${EMAIL_CALLBACK_STATUS_PARAM}=${EMAIL_CALLBACK_ALREADY_LINKED_STATUS}&${EMAIL_LINKED_SUPPORT_CONTEXT_PARAM}=${'a'.repeat(64)}`
        );
      });

      it.each(['OTP verification', 'identity linking'])('does not issue support context on a mentor return after a conflict at %s', async (conflictStage) => {
        authStateSvc.consume.mockResolvedValue({ sub: 'auth0|user-1', returnTo: '/mentorship/mentor' });
        if (conflictStage === 'OTP verification') {
          emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'email already linked' });
        } else {
          emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
          emailVerificationSvc.linkIdentity.mockResolvedValue({ success: false, error: 'email already linked' });
        }
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);

        expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledExactlyOnceWith(req, ownedEmail, '654321', 'synthetic-user-mgmt-token');
        expect(req.appSession.pendingEmailVerification).toBeUndefined();
        expect(linkedEmailSupportSvc.issue).not.toHaveBeenCalled();
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(
          `/mentorship/mentor?success=profile_token_obtained&${EMAIL_CALLBACK_STATUS_PARAM}=${EMAIL_CALLBACK_ALREADY_LINKED_STATUS}`
        );
        expect(populateApiGatewayTokenMock).not.toHaveBeenCalled();
        expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
        expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
        expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
      });

      it('returns the already-linked marker for a conflict at link time and skips the follow-up writes', async () => {
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: true, data: { id_token: 'synthetic-identity-token' } });
        emailVerificationSvc.linkIdentity.mockResolvedValue({
          success: false,
          error: 'the provided identity token belongs to an existing LFID account and cannot be linked',
        });
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);

        expectAlreadyLinkedOutcome(req, res);
        expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledTimes(1);
        expect(populateApiGatewayTokenMock).not.toHaveBeenCalled();
        expect(userSvc.syncVerifiedEmailToUserService).not.toHaveBeenCalled();
        expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
        expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
      });

      it('keeps the fixed notice when support-context storage is unavailable', async () => {
        linkedEmailSupportSvc.issue.mockResolvedValueOnce(undefined);
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'email already linked' });
        const res = buildRes();
        await controller.handleProfileAuthCallback(callbackReq(), res);
        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(alreadyLinkedRedirect);
      });

      it('keeps an invalid or expired code on the generic retry marker', async () => {
        emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'expired otp', message: 'upstream-specific message' });
        const req = callbackReq();
        const res = buildRes();

        await controller.handleProfileAuthCallback(req, res);

        expect(res.redirect).toHaveBeenCalledExactlyOnceWith(retryRedirect);
        expect(linkedEmailSupportSvc.issue).not.toHaveBeenCalled();
        expectNoWrites();
      });
    });

    it('never replays the attempt: a second callback finds nothing pending', async () => {
      emailVerificationSvc.verifyOtp.mockResolvedValue({ success: false, error: 'expired otp' });
      const req = callbackReq();

      await controller.handleProfileAuthCallback(req, buildRes());
      const secondRes = buildRes();
      await controller.handleProfileAuthCallback(callbackReq(req.appSession), secondRes);

      expect(emailVerificationSvc.verifyOtp).toHaveBeenCalledTimes(1);
      expect(secondRes.redirect).toHaveBeenCalledExactlyOnceWith(successRedirect);
    });

    it('leaves the pending attempt untouched while impersonating', async () => {
      isImpersonatingMock.mockReturnValue(true);
      const req = callbackReq();
      const res = buildRes();

      await controller.handleProfileAuthCallback(req, res);

      expect(res.redirect).toHaveBeenCalledWith('/profile?error=impersonation_read_only');
      expect(emailVerificationSvc.verifyOtp).not.toHaveBeenCalled();
      expect(req.appSession.pendingEmailVerification).toEqual({ email: ownedEmail, otp: '654321' });
    });
  });
});

describe('ProfileController.consumeLinkedEmailSupportContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonatingMock.mockReturnValue(false);
  });
  it('returns only this authenticated user/attempt address with no-store caching and non-identifying logs', async () => {
    linkedEmailSupportSvc.consume.mockResolvedValueOnce('linked@example.test');
    const req = buildReq({ oidc: { user: { sub: 'synthetic-user' } }, body: { handle: 'a'.repeat(64) } });
    const res = buildRes();
    await new ProfileController().consumeLinkedEmailSupportContext(req, res);
    expect(linkedEmailSupportSvc.consume).toHaveBeenCalledExactlyOnceWith('synthetic-user', 'a'.repeat(64));
    expect(res.set).toHaveBeenCalledExactlyOnceWith('Cache-Control', 'no-store');
    expect(res.json).toHaveBeenCalledExactlyOnceWith({ email: 'linked@example.test' });
    expect(logger.startOperation).toHaveBeenCalledExactlyOnceWith(req, 'consume_linked_email_support_context');
    expect(logger.success).toHaveBeenCalledExactlyOnceWith(req, 'consume_linked_email_support_context', 0, { has_context: true });
    expect(logger.warning).not.toHaveBeenCalled();
  });
  it('returns no address and logs only context absence for missing, expired or consumed context', async () => {
    linkedEmailSupportSvc.consume.mockResolvedValueOnce(undefined);
    const req = buildReq({ oidc: { user: { sub: 'synthetic-user' } }, body: {} });
    const res = buildRes();
    await new ProfileController().consumeLinkedEmailSupportContext(req, res);
    expect(res.json).toHaveBeenCalledExactlyOnceWith({});
    expect(logger.success).toHaveBeenCalledExactlyOnceWith(req, 'consume_linked_email_support_context', 0, { has_context: false });
  });
  it.each([false, true])('rejects missing identity or impersonation before reading context (impersonating=%s)', async (impersonating) => {
    isImpersonatingMock.mockReturnValue(impersonating);
    const req = buildReq({ oidc: impersonating ? { user: { sub: 'synthetic-user' } } : undefined });
    const res = buildRes();
    await new ProfileController().consumeLinkedEmailSupportContext(req, res);
    expect(res.status).toHaveBeenCalledExactlyOnceWith(403);
    expect(res.json).toHaveBeenCalledExactlyOnceWith({});
    expect(res.set).toHaveBeenCalledExactlyOnceWith('Cache-Control', 'no-store');
    expect(logger.warning).toHaveBeenCalledExactlyOnceWith(req, 'consume_linked_email_support_context', 'Rejected linked-email support context request');
    expect(logger.startOperation).not.toHaveBeenCalled();
    expect(logger.success).not.toHaveBeenCalled();
    expect(linkedEmailSupportSvc.consume).not.toHaveBeenCalled();
  });
});

describe('ProfileController GitLab identities (#4190)', () => {
  const lfid = 'dev-user';
  const memberId = 'member-1';
  let controller: ProfileController;

  // GitLab links through Auth0's generic OAuth2 connection: provider `oauth2`, connection `gitlab`.
  const linkedGitlab = {
    provider: 'oauth2',
    connection: 'gitlab',
    user_id: 'gitlab|1000001',
    isSocial: true,
    profileData: { nickname: 'gitlab-dev-example', name: 'GitLab Dev Example' },
  };

  function cdpRow(overrides: Record<string, unknown> & { id: string; platform: string; type: string; value: string }): Record<string, unknown> {
    return { verified: false, verifiedBy: null, source: 'cdp', icon: '', createdAt: '', updatedAt: '', ...overrides };
  }

  async function fetchIdentities(authIdentities: Record<string, unknown>[], cdpIdentities: Record<string, unknown>[] = []): Promise<any[]> {
    auth0Svc.getUserIdentities.mockResolvedValue(authIdentities);
    cdpSvc.getMemberIdentitiesForUser.mockResolvedValue({ memberId, identities: cdpIdentities });
    const res = buildRes();
    const next = vi.fn();
    await controller.getIdentities(
      buildReq({ path: '/api/profile/identities', oidc: { user: { sub: 'auth0|dev-user', email: 'dev@example.com' } } }),
      res,
      next
    );
    expect(next).not.toHaveBeenCalled();
    return res.json.mock.calls[0][0];
  }

  const gitlabRows = (rows: any[]): any[] => rows.filter((row) => row.platform === 'gitlab');

  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(auth0ToCdpProviderMap, { github: 'github', gitlab: 'gitlab', 'google-oauth2': 'google', email: 'email', linkedin: 'linkedin' });
    Object.assign(cdpPlatformToTypeMap, { github: 'username', gitlab: 'username', google: 'email', email: 'email', linkedin: 'email', lfid: 'username' });
    getEffectiveUsernameMock.mockReturnValue(lfid);
    getUsernameFromAuthMock.mockResolvedValue(lfid);
    getEffectiveEmailMock.mockReturnValue('dev@example.com');
    isImpersonatingMock.mockReturnValue(false);
    emailVerificationSvc.getUserEmails.mockResolvedValue({ primary_email: 'dev@example.com', alternate_emails: [] });
    cdpSvc.verifyIdentity.mockResolvedValue(undefined);
    cdpSvc.createIdentity.mockResolvedValue(undefined);
    // Start every queued write synchronously so assertions can run right after the response.
    cdpSvc.runMemberIdentityWrites.mockImplementation((_req: unknown, _memberId: string, writes: (() => Promise<void>)[]) => {
      writes.forEach((write) => void write());
      return true;
    });
    controller = new ProfileController();
  });

  afterEach(() => {
    for (const map of [auth0ToCdpProviderMap, cdpPlatformToTypeMap]) {
      for (const key of Object.keys(map)) {
        delete map[key];
      }
    }
  });

  it('shows a linked GitLab account as verified with its username and syncs it to CDP', async () => {
    const rows = await fetchIdentities([linkedGitlab]);
    expect(logger.debug).toHaveBeenCalledWith(expect.anything(), 'get_identities', 'Identity counts before reconciliation', {
      cdp_count: 0,
      auth_service_count: 1,
    });

    expect(gitlabRows(rows)).toEqual([
      expect.objectContaining({
        type: 'username',
        value: 'gitlab-dev-example',
        displayState: 'verified',
        inAuth0: true,
        auth0UserId: 'gitlab|1000001',
        icon: 'fa-brands fa-gitlab',
      }),
    ]);
    expect(cdpSvc.createIdentity).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      memberId,
      expect.objectContaining({ value: 'gitlab-dev-example', platform: 'gitlab', type: 'username', verified: true, verifiedBy: lfid })
    );
  });

  it('verifies a matching unverified CDP GitLab row instead of adding a second one', async () => {
    const rows = await fetchIdentities([linkedGitlab], [cdpRow({ id: 'cdp-gitlab', platform: 'gitlab', type: 'username', value: 'gitlab-dev-example' })]);

    expect(gitlabRows(rows)).toEqual([expect.objectContaining({ id: 'cdp-gitlab', displayState: 'verified', inAuth0: true, auth0UserId: 'gitlab|1000001' })]);
    expect(cdpSvc.verifyIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), memberId, 'cdp-gitlab', lfid);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('leaves mixed CDP identities untouched in the social callback and verifies only the owned GitLab row on GET', async () => {
    const mixedIdentities = [
      cdpRow({ id: 'cdp-gitlab', platform: 'gitlab', type: 'username', value: 'gitlab-dev-example' }),
      cdpRow({ id: 'unrelated-gitlab', platform: 'gitlab', type: 'username', value: 'other-gitlab-user' }),
      cdpRow({ id: 'unrelated-email', platform: 'email', type: 'email', value: 'other@example.com' }),
      cdpRow({ id: 'unrelated-github', platform: 'github', type: 'username', value: 'other-github-user' }),
    ];
    profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
    socialVerificationSvc.getConnectReturnTo.mockReturnValue('/profile/identities');
    socialVerificationSvc.validateState.mockReturnValue(true);
    socialVerificationSvc.exchangeCodeForToken.mockResolvedValue({ id_token: 'synthetic-id-token' });
    emailVerificationSvc.linkIdentity.mockResolvedValue({ success: true });
    cdpSvc.getIdentitiesForUser.mockResolvedValue(mixedIdentities);
    cdpSvc.verifyIdentityForUser.mockResolvedValue(undefined);
    const res = buildRes();

    await controller.handleSocialCallback(
      buildReq({ path: '/social/callback', query: { code: 'synthetic-code', state: 'synthetic-state' }, oidc: { user: { sub: 'auth0|dev-user' } } }),
      res
    );
    // Flush any callback continuation before asserting that it did not mutate CDP.
    await Promise.resolve();
    expect(emailVerificationSvc.linkIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'mgmt-token', 'synthetic-id-token');
    expect(res.redirect).toHaveBeenCalledExactlyOnceWith('/profile/identities?success=identity_linked');
    expect(cdpSvc.getIdentitiesForUser).not.toHaveBeenCalled();
    expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();

    const rows = await fetchIdentities([linkedGitlab], mixedIdentities);

    expect(gitlabRows(rows)).toEqual([expect.objectContaining({ id: 'cdp-gitlab', displayState: 'verified', inAuth0: true })]);
    expect(rows.filter((row) => row.id === 'unrelated-email' || row.id === 'unrelated-github')).toEqual([
      expect.objectContaining({ id: 'unrelated-email', displayState: 'unverified', inAuth0: false }),
      expect.objectContaining({ id: 'unrelated-github', displayState: 'unverified', inAuth0: false }),
    ]);
    expect(cdpSvc.verifyIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), memberId, 'cdp-gitlab', lfid);
    expect(cdpSvc.verifyIdentityForUser).not.toHaveBeenCalled();
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('hides an unverified CDP-only GitLab row when no GitLab account is linked', async () => {
    const rows = await fetchIdentities([], [cdpRow({ id: 'cdp-gitlab', platform: 'gitlab', type: 'username', value: 'gitlab-dev-example' })]);

    expect(gitlabRows(rows)).toEqual([]);
    expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
  });

  it('ignores an oauth2 identity from any other connection', async () => {
    const rows = await fetchIdentities([{ ...linkedGitlab, connection: 'other-oauth', user_id: 'other-oauth|1000002' }]);

    expect(gitlabRows(rows)).toEqual([]);
    expect(rows.some((row) => row.auth0UserId === 'other-oauth|1000002')).toBe(false);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  it('skips a linked GitLab account with no username rather than storing its display name', async () => {
    const rows = await fetchIdentities([{ ...linkedGitlab, profileData: { name: 'GitLab Dev Example' } }]);

    expect(gitlabRows(rows)).toEqual([]);
    expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
  });

  describe('rejectIdentity', () => {
    async function removeIdentity(body: Record<string, unknown>, identityId = 'auth0:linked-1'): Promise<any> {
      const res = buildRes();
      const next = vi.fn();
      await controller.rejectIdentity(
        buildReq({ params: { identityId }, body, path: `/api/profile/identities/${identityId}`, apiGatewayToken: 'v1-token' }),
        res,
        next
      );
      expect(next).not.toHaveBeenCalled();
      return res;
    }

    beforeEach(() => {
      profileAuthSvc.getManagementToken.mockReturnValue('mgmt-token');
      emailVerificationSvc.unlinkIdentity.mockResolvedValue({ success: true });
    });

    it('unlinks GitLab with the oauth2 Auth0 provider, not the connection name', async () => {
      await removeIdentity({ provider: 'gitlab', auth0UserId: 'gitlab|1000001' });

      expect(emailVerificationSvc.unlinkIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'mgmt-token', 'oauth2', 'gitlab|1000001');
      expect(logger.debug).toHaveBeenCalledWith(expect.anything(), 'reject_identity', 'Auth0 identity unlinked successfully', {
        provider: 'gitlab',
        has_auth0_user_id: true,
      });
    });

    it('does not log the linked account ID when management authorization is unavailable', async () => {
      profileAuthSvc.getManagementToken.mockReturnValue(undefined);
      profileAuthSvc.isProfileAuthConfigured.mockReturnValue(false);

      const res = await removeIdentity({ provider: 'gitlab', auth0UserId: linkedGitlab.user_id });

      expect(res.status).toHaveBeenCalledExactlyOnceWith(501);
      expect(emailVerificationSvc.unlinkIdentity).not.toHaveBeenCalled();
      expect(logger.warning).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'reject_identity', 'No management token — cannot unlink from Auth0', {
        provider: 'gitlab',
        has_auth0_user_id: true,
      });
    });

    describe.each(['auth0:linked-1', 'cdp-gitlab'])('unlink outcome for %s', (identityId) => {
      it.each([
        { success: false, error: 'Internal server error', message: 'synthetic upstream failure' },
        { success: false, error: 'Service temporarily unavailable', message: 'Unable to reach the identity unlinking service. Please try again later.' },
      ])('reports $error without rejecting CDP or claiming success', async (unlinkResult) => {
        emailVerificationSvc.unlinkIdentity.mockResolvedValue(unlinkResult);

        const res = await removeIdentity({ provider: 'gitlab', auth0UserId: linkedGitlab.user_id }, identityId);

        expect(res.status).toHaveBeenCalledExactlyOnceWith(502);
        expect(res.json).toHaveBeenCalledExactlyOnceWith({ error: 'identity_unlink_failed', message: 'Failed to remove identity. Please try again.' });
        expect(cdpSvc.rejectIdentityForUser).not.toHaveBeenCalled();
        expect(logger.warning).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'reject_identity', 'Auth0 unlink failed — identity was not removed', {
          provider: 'gitlab',
          has_auth0_user_id: true,
          error: unlinkResult.error,
          message: unlinkResult.message,
        });
      });

      it('removes a successfully unlinked GitLab identity on the next GET even if CDP retains the row', async () => {
        const retainedCdp = cdpRow({ id: 'cdp-gitlab', platform: 'gitlab', type: 'username', value: 'gitlab-dev-example', verified: true, verifiedBy: lfid });
        expect(gitlabRows(await fetchIdentities([linkedGitlab], [retainedCdp]))).toHaveLength(1);
        cdpSvc.rejectIdentityForUser.mockResolvedValue(undefined);

        const res = await removeIdentity({ provider: 'gitlab', auth0UserId: linkedGitlab.user_id }, identityId);

        expect(res.status).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledExactlyOnceWith({ success: true });
        expect(emailVerificationSvc.unlinkIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'mgmt-token', 'oauth2', linkedGitlab.user_id);
        if (identityId.startsWith('auth0:')) {
          expect(cdpSvc.rejectIdentityForUser).not.toHaveBeenCalled();
        } else {
          expect(cdpSvc.rejectIdentityForUser).toHaveBeenCalledExactlyOnceWith(expect.anything(), lfid, identityId);
        }
        expect(gitlabRows(await fetchIdentities([], [retainedCdp]))).toEqual([]);
        expect(cdpSvc.verifyIdentity).not.toHaveBeenCalled();
        expect(cdpSvc.createIdentity).not.toHaveBeenCalled();
      });
    });

    it('still unlinks GitHub with the github provider', async () => {
      await removeIdentity({ provider: 'github', auth0UserId: '1000003' });

      expect(emailVerificationSvc.unlinkIdentity).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'mgmt-token', 'github', '1000003');
    });
  });
});
