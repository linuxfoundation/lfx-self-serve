// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The service reaches the shared utils barrel for the approval-list sort, and that barrel pulls in
// Angular-dependent siblings. Without the compiler the suite fails to collect at all.
import '@angular/compiler';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

import type * as ClaIdentifierUtils from '../../../../../packages/shared/src/utils/cla-identifier.utils';
import type { MicroserviceError as MicroserviceErrorType } from '../errors';
import { customErrorSerializer } from '../helpers/error-serializer';
import type {
  EasyClaApprovalItem,
  EasyClaCompanyClaGroup,
  EasyClaCompanyClaGroupList,
  EasyClaCorporateContributor,
  EasyClaCorporateContributorList,
  EasyClaCorporateSignature,
  EasyClaEvent,
  EasyClaEventList,
} from '../types/cla.types';
import { orgClaPairProjectSfid } from '../../../../../packages/shared/src/utils/org-cla-permissions';

const { gatewayFetch, gatewayFetchBinary, isImpersonating, getEffectiveLfUsername, generateM2MToken, loggerWarning, loggerInfo } = vi.hoisted(() => ({
  gatewayFetch: vi.fn(),
  gatewayFetchBinary: vi.fn(),
  isImpersonating: vi.fn(() => false),
  getEffectiveLfUsername: vi.fn<(req: unknown) => string>(() => 'aporter'),
  generateM2MToken: vi.fn<(req: unknown) => Promise<string>>(() => Promise.resolve('m2m-token')),
  loggerWarning: vi.fn(),
  loggerInfo: vi.fn(),
}));

// The shared utils barrel reaches Angular through unrelated siblings (form/meeting/vote), which the
// node test environment cannot compile. Only the real identifier helper is wanted here — pulled
// from its own module via `importActual` rather than restated, so the comparison under test is the
// one that ships. Same approach `rewards-subject.spec.ts` uses for the Salesforce pattern.
vi.mock('@lfx-one/shared/utils', async () => {
  const actual = await vi.importActual<typeof ClaIdentifierUtils>('../../../../../packages/shared/src/utils/cla-identifier.utils');
  const approval = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/org-cla-approval.utils')>(
    '../../../../../packages/shared/src/utils/org-cla-approval.utils'
  );
  const managers = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/org-cla-manager.utils')>(
    '../../../../../packages/shared/src/utils/org-cla-manager.utils'
  );
  const permissions = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/org-cla-permissions')>(
    '../../../../../packages/shared/src/utils/org-cla-permissions'
  );
  const designee = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/org-cla-designee.utils')>(
    '../../../../../packages/shared/src/utils/org-cla-designee.utils'
  );
  const orgLensUrl = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/org-lens-url.utils')>(
    '../../../../../packages/shared/src/utils/org-lens-url.utils'
  );
  const url = await vi.importActual<typeof import('../../../../../packages/shared/src/utils/url.utils')>('../../../../../packages/shared/src/utils/url.utils');
  return {
    isHttpsUrl: url.isHttpsUrl,
    isSameClaGroup: actual.isSameClaGroup,
    canonicalClaGroupId: actual.canonicalClaGroupId,
    hyphenatedClaGroupId: actual.hyphenatedClaGroupId,
    sortOrgClaApprovalEntries: approval.sortOrgClaApprovalEntries,
    validateOrgClaApprovalValue: approval.validateOrgClaApprovalValue,
    classifyOrgClaManagerRefusal: managers.classifyOrgClaManagerRefusal,
    classifyOrgClaDesigneeRefusal: designee.classifyOrgClaDesigneeRefusal,
    isOrgClaDesigneeLfLoginRequired: designee.isOrgClaDesigneeLfLoginRequired,
    orgClaPairProjectSfid: permissions.orgClaPairProjectSfid,
    // The return-address builders ship as written: the spec asserts the minted shapes.
    orgEasyclaReturnPath: orgLensUrl.orgEasyclaReturnPath,
    legacyOrgEasyclaReturnPath: orgLensUrl.legacyOrgEasyclaReturnPath,
  };
});

vi.mock('../helpers/gateway-fetch.helper', () => ({ gatewayFetch }));
vi.mock('../helpers/gateway-fetch-binary.helper', () => ({ gatewayFetchBinary }));
vi.mock('../helpers/cla-service-url.helper', () => ({ claServiceBaseUrl: () => 'https://gw.example.org/cla-service' }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating, getEffectiveLfUsername }));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken }));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: loggerWarning, error: vi.fn(), debug: vi.fn(), info: loggerInfo },
}));

const { OrgClaService } = await import('./org-cla.service');
const { MicroserviceError } = await import('../errors');

const ORG_UID = '0014100000Te2ovAAB';

/** A complete upstream entry. Individual cases override only what they are about. */
function upstreamEntry(overrides: Partial<EasyClaCompanyClaGroup> = {}): EasyClaCompanyClaGroup {
  return {
    companyID: 'company-uuid-1',
    companySFID: ORG_UID,
    companyName: 'Vertex Robotics',
    signingEntityName: 'Vertex Robotics',
    claGroupID: 'cla-group-uuid-1',
    claGroupName: 'Nimbus Foundation CLA',
    foundationSFID: 'a09410000182dD2AAI',
    foundationName: 'Nimbus Foundation',
    projects: [
      { projectSFID: 'a09410000182dD3AAI', projectName: 'Cascade' },
      { projectSFID: 'a09410000182dD4AAI', projectName: 'Driftwood' },
    ],
    signed: true,
    signedOn: '2024-03-11T09:20:00Z',
    signatureID: 'signature-uuid-1',
    sanctioned: false,
    approvedContributorsCount: 412,
    claManagersCount: 2,
    claManagers: [
      { userID: 'user-uuid-1', lfUsername: 'aporter' },
      { userID: 'user-uuid-2', lfUsername: 'kmensah' },
    ],
    needsClaManager: false,
    autoCreateECLA: true,
    ...overrides,
  };
}

function upstreamList(...entries: EasyClaCompanyClaGroup[]): EasyClaCompanyClaGroupList {
  return { companySFID: ORG_UID, resultCount: entries.length, list: entries };
}

function req(overrides: Partial<Request> & { bearerToken?: string } = {}): Request {
  return overrides as unknown as Request;
}

function sessionClaims(user: Record<string, string>): Partial<Request> {
  return { oidc: { user } } as unknown as Partial<Request>;
}

beforeEach(() => {
  vi.clearAllMocks();
  isImpersonating.mockReturnValue(false);
  getEffectiveLfUsername.mockReturnValue('aporter');
});

describe('OrgClaService.listClaGroups — the upstream call', () => {
  it('calls the organization CLA list with the grant-checked orgUid, unchanged', async () => {
    gatewayFetch.mockResolvedValue(upstreamList());

    await new OrgClaService().listClaGroups(req(), ORG_UID);

    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      `https://gw.example.org/cla-service/v4/company/external/${ORG_UID}/cla-groups`,
      expect.objectContaining({ operation: 'org_cla_list_cla_groups', service: 'org_cla_service' })
    );
  });

  // The mapper keeps manager identities off the wire to the browser, but the fetch helper logs
  // raw payloads on a non-OK status or an unparseable body. Without redaction that second path
  // puts the same identities in application logs, defeating the boundary from the other side.
  it('redacts the response body so manager identities cannot reach the logs', async () => {
    gatewayFetch.mockResolvedValue(upstreamList());

    await new OrgClaService().listClaGroups(req(), ORG_UID);

    expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBody: true }));
  });

  it('sends no explicit bearer token when nobody is being impersonated', async () => {
    gatewayFetch.mockResolvedValue(upstreamList());

    await new OrgClaService().listClaGroups(req(), ORG_UID);

    expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ bearerToken: undefined }));
  });

  // The route authorizes the impersonated user, so the upstream call has to run as that user.
  // Sending the impersonator's token audits the request as the wrong identity, and fails
  // outright wherever only the target holds the organization scope.
  it("sends the target user's token while impersonating", async () => {
    isImpersonating.mockReturnValue(true);
    gatewayFetch.mockResolvedValue(upstreamList());

    await new OrgClaService().listClaGroups(req({ bearerToken: 'target-user-token' } as Partial<Request>), ORG_UID);

    expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ bearerToken: 'target-user-token' }));
  });

  it('ignores a company id the caller tried to supply in the query or body', async () => {
    gatewayFetch.mockResolvedValue(upstreamList());

    const result = await new OrgClaService().listClaGroups(
      req({ query: { companySFID: 'someone-elses-org' }, body: { orgUid: 'someone-elses-org' } } as Partial<Request>),
      ORG_UID
    );

    expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), expect.stringContaining(ORG_UID), expect.anything());
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('someone-elses-org'), expect.anything());
    expect(result.orgUid).toBe(ORG_UID);
  });

  it('issues exactly one upstream request however many agreements come back', async () => {
    gatewayFetch.mockResolvedValue(
      upstreamList(
        upstreamEntry({ signatureID: 's1' }),
        upstreamEntry({ signatureID: 's2' }),
        upstreamEntry({ signatureID: 's3' }),
        upstreamEntry({ signatureID: 's4' })
      )
    );

    const result = await new OrgClaService().listClaGroups(req(), ORG_UID);

    expect(result.claGroups).toHaveLength(4);
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });
});

describe('OrgClaService.listClaGroups — empty versus failed', () => {
  it('treats an empty upstream list as "signed nothing", not an error', async () => {
    gatewayFetch.mockResolvedValue(upstreamList());

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).resolves.toEqual({ orgUid: ORG_UID, claGroups: [] });
  });

  // A body the contract does not allow is a failure, and must reach the client as one. Reading
  // it as an empty list would state that the organization has signed nothing — the same false
  // claim the rejected-request case below refuses to make, arrived at by a different route.
  it('rejects a null upstream body rather than reading it as an empty list', async () => {
    gatewayFetch.mockResolvedValue(null);

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toMatchObject({ code: 'UPSTREAM_INVALID_RESPONSE' });
  });

  it('rejects a response whose list is missing', async () => {
    gatewayFetch.mockResolvedValue({ companySFID: ORG_UID, resultCount: 0 });

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toMatchObject({ code: 'UPSTREAM_INVALID_RESPONSE' });
  });

  it('rejects a response whose list is not an array', async () => {
    gatewayFetch.mockResolvedValue({ companySFID: ORG_UID, list: 'not-a-list' });

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toMatchObject({ code: 'UPSTREAM_INVALID_RESPONSE' });
  });

  // The signature id is the row's identity and the list is keyed on it. Defaulting it to an empty
  // string would give every such row the same key, letting the view reuse one agreement's rendered
  // card for another — worse than declining to render the list at all.
  it('rejects a row that arrives without its signature id', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signatureID: undefined })));

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toMatchObject({ code: 'UPSTREAM_INVALID_RESPONSE' });
  });

  it('lets an upstream failure propagate rather than degrading it to an empty list', async () => {
    // The distinction matters more here than on most endpoints: upstream returns the same
    // empty list for an unknown organization as for one that has signed nothing, so if a
    // failure also became an empty list there would be no signal left to tell a broken page
    // from a company that has signed no CLAs.
    gatewayFetch.mockRejectedValue(new Error('upstream exploded'));

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toThrow('upstream exploded');
  });
});

describe('OrgClaService.listClaGroups — an EasyCLA refusal (#3631)', () => {
  function upstreamFailure(statusCode: number, options: { transportFailure?: boolean } = {}): MicroserviceErrorType {
    return new MicroserviceError('Failed to fetch organization CLA groups', statusCode, 'UPSTREAM_ERROR', {
      operation: 'org_cla_list_cla_groups',
      service: 'org_cla_service',
      errorBody: { message: 'user contributor@example.org does not have access' },
      ...options,
    });
  }

  it('relabels an upstream 403 as a missing EasyCLA role, keeping the status', async () => {
    gatewayFetch.mockRejectedValue(upstreamFailure(403));

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toMatchObject({
      statusCode: 403,
      code: 'EASYCLA_ROLE_MISSING',
    });
  });

  it('answers the client with the role-missing sentence and not the upstream body', async () => {
    gatewayFetch.mockRejectedValue(upstreamFailure(403));

    const error = (await new OrgClaService().listClaGroups(req(), ORG_UID).catch((e: unknown) => e)) as MicroserviceErrorType;

    expect(error).toBeInstanceOf(MicroserviceError);
    expect(error.errorBody).toBeUndefined();
    expect(error.toResponse()).toMatchObject({ error: "You don't have an EasyCLA role at this company.", code: 'EASYCLA_ROLE_MISSING' });
    expect(JSON.stringify(error.toResponse())).not.toContain('contributor@example.org');
  });

  it.each([400, 401, 404, 500, 502])('passes an upstream %i through unchanged', async (statusCode) => {
    const failure = upstreamFailure(statusCode);
    gatewayFetch.mockRejectedValue(failure);

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toBe(failure);
  });

  it('passes a 403 marked as a transport failure through unchanged', async () => {
    const failure = upstreamFailure(403, { transportFailure: true });
    gatewayFetch.mockRejectedValue(failure);

    await expect(new OrgClaService().listClaGroups(req(), ORG_UID)).rejects.toBe(failure);
  });
});

describe('OrgClaService.listClaGroups — what must not cross to the client', () => {
  it('carries no CLA manager identity or username anywhere in the response', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const result = await new OrgClaService().listClaGroups(req(), ORG_UID);

    // Asserted over the whole serialized response rather than against named fields: a future
    // field carrying the same identities under another name would slip past a field-specific
    // check, and this is the one guarantee the feature cannot afford to lose quietly.
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('aporter');
    expect(serialized).not.toContain('kmensah');
    expect(serialized).not.toContain('user-uuid-1');
    expect(serialized).not.toContain('user-uuid-2');
    expect(serialized).not.toContain('claManagers"');
  });

  it('keeps the manager count while dropping the managers', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ claManagersCount: 2 })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.claManagersCount).toBe(2);
    expect(row).not.toHaveProperty('claManagers');
  });
});

describe('OrgClaService.listClaGroups — whether the viewer is a CLA manager', () => {
  it('marks a row whose roster names the caller', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(true);
  });

  it('marks a row whose roster names the caller after another manager', async () => {
    getEffectiveLfUsername.mockReturnValue('kmensah');
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(true);
  });

  it('passes over a roster entry whose username is not text rather than failing the list', async () => {
    gatewayFetch.mockResolvedValue(
      upstreamList(upstreamEntry({ claManagers: JSON.parse('[{"userID":"user-uuid-9","lfUsername":42},{"userID":"user-uuid-1","lfUsername":"aporter"}]') }))
    );

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(true);
  });

  it('decides from the effective LF username for this request, not from any other session claim', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));
    const request = req(sessionClaims({ nickname: 'aporter', username: 'aporter', preferred_username: 'aporter' }));

    const [row] = (await new OrgClaService().listClaGroups(request, ORG_UID)).claGroups;

    expect(getEffectiveLfUsername).toHaveBeenCalledWith(request);
    expect(row.viewerIsClaManager).toBe(false);
  });

  it('does not mark a row whose roster spells the caller in a different case', async () => {
    getEffectiveLfUsername.mockReturnValue('APorter');
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(false);
  });

  it('does not mark a row whose roster entry differs from the caller only by surrounding whitespace', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ claManagers: [{ userID: 'user-uuid-1', lfUsername: ' aporter ' }] })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(false);
  });

  it('marks a row whose roster does not name the caller as not theirs', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(false);
  });

  it('treats a row with no roster as not the caller’s', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ claManagers: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(false);
  });

  it('treats every row as not the caller’s when there is no username', async () => {
    getEffectiveLfUsername.mockReturnValue('');
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ claManagers: [{ userID: 'user-uuid-1', lfUsername: '' }] })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.viewerIsClaManager).toBe(false);
  });

  it('carries the auto-ECLA flag on a signed row under the shared field name (#1988)', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, autoCreateECLA: true })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.autoCreateEcla).toBe(true);
    // The unmapped upstream spelling must not leak through — the Overview reads only the shared
    // name, so a row that carried both would silently disagree with the field it is authorized on.
    expect(row).not.toHaveProperty('autoCreateECLA');
  });

  it('reads a missing upstream auto-ECLA flag as false on a signed row (#1988)', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, autoCreateECLA: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.autoCreateEcla).toBe(false);
  });

  it('omits the auto-ECLA flag entirely on an unsigned row so the toggle cannot render (#1988)', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: false, autoCreateECLA: true })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row).not.toHaveProperty('autoCreateEcla');
    expect(row).not.toHaveProperty('autoCreateECLA');
  });
});

describe('OrgClaService.listClaGroups — the approval-criteria count', () => {
  it('carries the count upstream supplies', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ approvalCriteriaCount: 7 })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.approvalCriteriaCount).toBe(7);
  });

  // Upstream declares the field `x-omitempty: false`, so a deployment carrying it sends 0 for an
  // agreement with no rules. That is a real answer and has to survive the mapper.
  it('carries a supplied zero rather than dropping it', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ approvalCriteriaCount: 0 })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.approvalCriteriaCount).toBe(0);
  });

  // The distinction the previous test protects only means something if the other side holds:
  // a deployment predating the producer change sends nothing, and nothing must not become 0.
  // One says "this agreement approves nobody"; the other says "this deployment cannot tell you".
  it('leaves the count absent when upstream omits it, rather than defaulting to zero', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ approvalCriteriaCount: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.approvalCriteriaCount).toBeUndefined();
    expect('approvalCriteriaCount' in row).toBe(false);
  });

  it('does not fill the approval-criteria count from the employee-acknowledgement count', async () => {
    // These are different quantities: approval criteria are the rules deciding who may be
    // covered, acknowledgements are the people covered. Asserting "not zero" alone would
    // still pass if the acknowledgement count were substituted here, which is the specific
    // mistake worth pinning.
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ approvedContributorsCount: 412, approvalCriteriaCount: 3 })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.approvalCriteriaCount).toBe(3);
    expect(JSON.stringify(row)).not.toContain('412');
  });
});

describe('OrgClaService.listClaGroups — status', () => {
  it('maps a signed, unsanctioned agreement to signed', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, sanctioned: false })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('signed');
  });

  // Upstream's query filters to signed signatures, so this payload is not one the live list
  // produces — it pins the mapper's rule, not a reachable list state. Worth pinning anyway: the
  // rule is what makes the same mapper safe for a producer that relaxes the filter, and calling
  // an unsigned agreement signed would state that an organization has signed something it has not.
  it('maps an unsigned agreement to not-started rather than to signed', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: false, sanctioned: false })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('not-started');
  });

  // Absence understates rather than overstates: upstream always sends the flag, so a missing
  // one means a producer this consumer does not recognise, and claiming "signed" on its behalf
  // is the direction that does harm.
  it('treats a missing signed flag as not-started', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: undefined, sanctioned: false })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('not-started');
  });

  // Upstream backfills its date field with the signature's creation time when there is no signing
  // timestamp, so an unsigned row arrives carrying a real date that is not a signing date. Passing
  // it on would give the detail view something to present as a signature date for an agreement
  // that has none — the status fix above, undone one field over.
  it('withholds the signed date on an unsigned agreement', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: false, signedOn: '2024-03-11T09:20:00Z' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signedOn).toBeUndefined();
    expect(row.status).toBe('not-started');
  });

  it('carries the signed date on a signed agreement', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, signedOn: '2024-03-11T09:20:00Z' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signedOn).toBe('2024-03-11T09:20:00Z');
  });

  it('carries the signer name on a signed agreement', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, signedBy: 'Alex Signer' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signedBy).toBe('Alex Signer');
  });

  it('withholds the signer name on an unsigned agreement', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: false, signedBy: 'Alex Signer' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signedBy).toBeUndefined();
  });

  // Upstream omits the field for a blank signatory name, and a deployment predating it omits it
  // too. Both mean the signer is unknown, which the row states by carrying nothing.
  it('omits the signer name when upstream sends none', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, signedBy: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signedBy).toBeUndefined();
    expect(row.signedOn).toBe('2024-03-11T09:20:00Z');
  });

  it('lets sanctioned win over an unsigned agreement too', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: false, sanctioned: true })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('sanctioned');
  });

  it('maps a sanctioned signing entity to sanctioned', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ sanctioned: true })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('sanctioned');
  });

  it('lets sanctioned win when the agreement is both signed and sanctioned', async () => {
    // The case the two independent upstream booleans make reachable and the single status
    // slot cannot represent. Showing this as an ordinary signed agreement is the damaging
    // direction, so the collapse goes the other way.
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ signed: true, sanctioned: true })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('sanctioned');
  });

  it('treats a missing sanctions flag as unsanctioned', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ sanctioned: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.status).toBe('signed');
  });
});

describe('OrgClaService.listClaGroups — needs a CLA manager', () => {
  it('takes the upstream flag verbatim', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ needsClaManager: true, claManagersCount: 0 })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.needsClaManager).toBe(true);
  });

  it('does not re-derive the flag from the manager count when upstream disagrees', async () => {
    // Zero managers with the flag unset should surface as upstream reported it. Recomputing
    // it here would create a second definition of the same condition, which is exactly how
    // the two drift apart later.
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ needsClaManager: false, claManagersCount: 0 })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.needsClaManager).toBe(false);
    expect(row.claManagersCount).toBe(0);
  });

  it('treats a missing flag as not needing a manager', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ needsClaManager: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.needsClaManager).toBe(false);
  });
});

describe('OrgClaService.listClaGroups — identity and naming', () => {
  it('keys the row on the signature, so two signing entities on one CLA group stay distinct', async () => {
    gatewayFetch.mockResolvedValue(
      upstreamList(
        upstreamEntry({ signatureID: 'signature-a', signingEntityName: 'Vertex Robotics GmbH' }),
        upstreamEntry({ signatureID: 'signature-b', signingEntityName: 'Vertex Robotics KK' })
      )
    );

    const { claGroups } = await new OrgClaService().listClaGroups(req(), ORG_UID);

    expect(claGroups.map((row) => row.id)).toEqual(['signature-a', 'signature-b']);
    expect(claGroups[0].claGroupId).toBe(claGroups[1].claGroupId);
  });

  it('falls back to the CLA group id when the name is missing, so the card is still identifiable', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ claGroupName: undefined, claGroupID: 'cla-group-uuid-9' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.claGroupName).toBe('cla-group-uuid-9');
  });

  it('omits the signing entity when it matches the organization name', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ companyName: 'Vertex Robotics', signingEntityName: 'Vertex Robotics' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signingEntityName).toBeUndefined();
  });

  it('keeps the signing entity when it differs from the organization name', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ companyName: 'Vertex Robotics', signingEntityName: 'Vertex Robotics GmbH' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signingEntityName).toBe('Vertex Robotics GmbH');
  });

  it('compares the signing entity after trimming, so stray whitespace does not produce a subline', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ companyName: 'Vertex Robotics', signingEntityName: '  Vertex Robotics  ' })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signingEntityName).toBeUndefined();
  });
});

describe('OrgClaService.listClaGroups — coverage', () => {
  it('carries covered projects in the upstream order', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.projects.map((project) => project.projectName)).toEqual(['Cascade', 'Driftwood']);
    expect(row.projects[0].projectSfid).toBe('a09410000182dD3AAI');
    expect(row.pairProjectSfid).toBe('a09410000182dD3AAI');
  });

  it('drops a project with no name rather than counting it', async () => {
    // An unnamed project cannot be rendered or searched, and counting it would overstate the
    // "Covers N projects" line against what the card actually shows.
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ projects: [{ projectSFID: 'a1', projectName: 'Cascade' }, { projectSFID: 'a2' }] })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.projects).toHaveLength(1);
    expect(row.projects[0].projectName).toBe('Cascade');
  });

  it('pins a nameless covered project SFID for the approval-list ACS pair', async () => {
    const projectSfid = 'a09410000182dD3AAI';
    gatewayFetch.mockResolvedValue(
      upstreamList(
        upstreamEntry({
          foundationSFID: 'a09410000182dFOUND',
          projects: [{ projectSFID: projectSfid }],
        })
      )
    );

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.projects).toEqual([]);
    expect(orgClaPairProjectSfid(row)).toBe(projectSfid);
  });

  it('yields an empty coverage list when upstream sends none', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry({ projects: undefined })));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.projects).toEqual([]);
  });
});

describe('OrgClaService.listClaGroups — order and detail hand-off', () => {
  it('preserves the upstream order rather than re-sorting', async () => {
    gatewayFetch.mockResolvedValue(
      upstreamList(
        upstreamEntry({ signatureID: 's1', claGroupName: 'Zephyr Foundation CLA' }),
        upstreamEntry({ signatureID: 's2', claGroupName: 'Alder Foundation CLA' })
      )
    );

    const { claGroups } = await new OrgClaService().listClaGroups(req(), ORG_UID);

    expect(claGroups.map((row) => row.claGroupName)).toEqual(['Zephyr Foundation CLA', 'Alder Foundation CLA']);
  });

  it('carries the signed date and foundation ids the agreement detail view reads off the row', async () => {
    gatewayFetch.mockResolvedValue(upstreamList(upstreamEntry()));

    const [row] = (await new OrgClaService().listClaGroups(req(), ORG_UID)).claGroups;

    expect(row.signedOn).toBe('2024-03-11T09:20:00Z');
    expect(row.foundationSfid).toBe('a09410000182dD2AAI');
    expect(row.foundationName).toBe('Nimbus Foundation');
  });
});

describe('OrgClaService.getPdfUrl', () => {
  // The document read is preceded by the organization's own list, which is what binds the
  // signature to the caller's organization. Both upstream calls are staged, in that order.
  function stageDocument(document: unknown, entries: EasyClaCompanyClaGroup[] = [upstreamEntry()]): void {
    gatewayFetch.mockResolvedValueOnce(upstreamList(...entries)).mockResolvedValueOnce(document);
  }

  function stageDocumentFailure(error: unknown, entries: EasyClaCompanyClaGroup[] = [upstreamEntry()]): void {
    gatewayFetch.mockResolvedValueOnce(upstreamList(...entries)).mockRejectedValueOnce(error);
  }

  it('maps signed_cla_url onto the shared download shape', async () => {
    stageDocument({ signature_id: 'signature-uuid-1', signed_cla_url: 'https://s3.example.org/ccla.pdf' });

    const pdf = await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1');

    expect(pdf).toEqual({ url: 'https://s3.example.org/ccla.pdf' });
    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      'https://gw.example.org/cla-service/v4/signatures/signature-uuid-1/signed-document',
      expect.objectContaining({ operation: 'org_cla_get_pdf_url', service: 'org_cla_service' })
    );
  });

  it('also accepts the camelCase field names a generated client may emit', async () => {
    stageDocument({ signatureID: 'signature-uuid-1', signedClaUrl: 'https://s3.example.org/ccla.pdf' });

    expect(await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).toEqual({ url: 'https://s3.example.org/ccla.pdf' });
  });

  it('returns null on a 404', async () => {
    const { MicroserviceError } = await import('../errors');
    stageDocumentFailure(new MicroserviceError('not found', 404, 'NOT_FOUND', { service: 'cla_service' }));

    expect(await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).toBeNull();
  });

  it('returns null when upstream omits the url', async () => {
    stageDocument({ signature_id: 'signature-uuid-1' });

    expect(await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).toBeNull();
  });

  it('answers absent for an unsigned agreement without asking upstream for a document', async () => {
    // Only the list is staged: reaching the document endpoint at all is the failure this guards.
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-uuid-1', signed: false, sanctioned: true })));

    expect(await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).toBeNull();

    // Upstream presigns the expected key without checking that a document was ever written
    // there, so asking would hand back a URL to nothing.
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('propagates a 403 rather than turning it into a missing document', async () => {
    const { MicroserviceError } = await import('../errors');
    stageDocumentFailure(new MicroserviceError('forbidden', 403, 'FORBIDDEN', { service: 'cla_service' }));

    await expect(new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({ statusCode: 403 });
  });

  // The 403 above is routine here, not exceptional: the producer authorizes the document by
  // project scope, which an organization-only viewer can lack for an agreement they can see
  // listed. Its body names the authenticated user, and the fetch helper logs the raw payload on a
  // non-OK status — so without redaction the ordinary case writes an identity into the logs.
  it('redacts the response body so a refusal cannot log who was refused', async () => {
    stageDocument({ signed_cla_url: 'https://s3.example.org/ccla.pdf' });

    await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('/v4/signatures/signature-uuid-1/signed-document'),
      expect.objectContaining({ redactResponseBody: true })
    );
  });

  it('authorizes the document read with the target token during impersonation', async () => {
    isImpersonating.mockReturnValue(true);
    stageDocument({ signed_cla_url: 'https://s3.example.org/ccla.pdf' });

    await new OrgClaService().getPdfUrl(req({ bearerToken: 'target-token' }), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('/v4/signatures/signature-uuid-1/signed-document'),
      expect.objectContaining({ bearerToken: 'target-token' })
    );
  });

  it.each([
    [{ signed_cla_url: 'javascript:alert(1)' }],
    [{ signed_cla_url: '  javascript:alert(1)' }],
    [{ signed_cla_url: 'JaVaScRiPt:alert(1)' }],
    [{ signed_cla_url: 'data:text/html,<p>x</p>' }],
    [{ signed_cla_url: 'http://s3.example.org/ccla.pdf' }],
    [{ signed_cla_url: '/ccla.pdf' }],
    [{ signedClaUrl: 'javascript:alert(1)' }],
    [{ signed_cla_url: {} }],
    [{ signed_cla_url: ['https://s3.example.org/ccla.pdf'] }],
    [{ signedClaUrl: 42 }],
  ])('refuses a signed document address of %j with a 502', async (document) => {
    stageDocument(document);

    await expect(new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({
      statusCode: 502,
      code: 'CLA_PDF_URL_INVALID',
    });
  });

  it('keeps a refused document address out of the logs, recording only its scheme', async () => {
    stageDocument({ signed_cla_url: 'javascript:alert(document.cookie)' });

    await expect(new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1')).rejects.toThrow();

    const logged = JSON.stringify(loggerWarning.mock.calls);
    expect(logged).not.toContain('alert(document.cookie)');
    expect(logged).toContain('"pdf_url_scheme":"javascript"');
  });
});

// The org grant proves which organization the caller may view as, not which signatures belong to
// it. Without the list lookup the signature id alone selects the document, so any id a caller can
// name is readable under their own organization's path.
describe('OrgClaService.getPdfUrl — the organization scope gate', () => {
  it('answers a signature that is not on the organization list as absent', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-another-org-signed')).toBeNull();
  });

  it('never reaches the document endpoint for a signature the organization does not hold', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-another-org-signed');

    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/signed-document'), expect.anything());
  });

  it('resolves the list against the caller-scoped orgUid, not anything the request carried', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ signed_cla_url: 'https://s3.example.org/ccla.pdf' });

    await new OrgClaService().getPdfUrl(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      `https://gw.example.org/cla-service/v4/company/external/${ORG_UID}/cla-groups`,
      expect.objectContaining({ operation: 'org_cla_list_cla_groups' })
    );
  });
});

// ---------------------------------------------------------------------------
// Corporate signing hand-off (#1983)
// ---------------------------------------------------------------------------

const CLA_GROUP_ID = '7f3a1c22-9d51-4a8e-b0c6-2e4f81d9a733';
const PROJECT_SFID = 'a09410000182dD3AAI';

/** A request the CLA service would accept. Cases override only what they are about. */
function signRequest(overrides: Record<string, unknown> = {}) {
  return { projectSfid: PROJECT_SFID, claGroupId: CLA_GROUP_ID, authorityAcked: true, embargoAcked: true, ...overrides } as any;
}

function mailedRequest() {
  return signRequest({ sendAsEmail: true, authorityName: 'Alex Contributor', authorityEmail: 'contributor@example.org' });
}

/** A request carrying the Host the return address is derived from. */
function signReq(): Request {
  return { protocol: 'https', get: (header: string) => (header === 'host' ? 'app.lfx.dev' : undefined) } as unknown as Request;
}

describe('OrgClaService.getSignOptions', () => {
  it('carries the project Salesforce id upstream sent, which is what the corporate request is keyed on', async () => {
    gatewayFetch.mockResolvedValueOnce({
      searchTerm: 'nimbus',
      resultCount: 1,
      results: [{ claGroupID: CLA_GROUP_ID, claGroupName: 'Nimbus Foundation CLA', projectName: 'Cascade', projectSFID: PROJECT_SFID, cclaEnabled: true }],
    });

    const envelope = await new OrgClaService().getSignOptions(req(), 'nimbus');

    expect(envelope.results[0]).toMatchObject({ claGroupId: CLA_GROUP_ID, projectSfid: PROJECT_SFID, cclaEnabled: true });
  });

  // Upstream leaves the id unset for a CLA group spanning several projects with no
  // foundation-level row. Defaulting it to an empty string would make the row look signable and
  // produce a request that cannot succeed; the picker needs to see the absence.
  it('omits the project id entirely when upstream resolved none, rather than defaulting it', async () => {
    gatewayFetch.mockResolvedValueOnce({
      searchTerm: 'nimbus',
      resultCount: 1,
      results: [{ claGroupID: CLA_GROUP_ID, claGroupName: 'Nimbus Foundation CLA', cclaEnabled: true }],
    });

    const envelope = await new OrgClaService().getSignOptions(req(), 'nimbus');

    expect(envelope.results[0]).not.toHaveProperty('projectSfid');
  });

  it('treats a blank project id as no project id', async () => {
    gatewayFetch.mockResolvedValueOnce({
      searchTerm: 'nimbus',
      resultCount: 1,
      results: [{ claGroupID: CLA_GROUP_ID, projectSFID: '   ', cclaEnabled: true }],
    });

    expect(await new OrgClaService().getSignOptions(req(), 'nimbus')).toMatchObject({ results: [expect.not.objectContaining({ projectSfid: '   ' })] });
  });

  it('preserves the envelope fields the picker reads', async () => {
    gatewayFetch.mockResolvedValueOnce({ searchTerm: 'nimbus', resultCount: 40, truncated: true, results: [] });

    expect(await new OrgClaService().getSignOptions(req(), 'nimbus')).toMatchObject({ searchTerm: 'nimbus', resultCount: 40, truncated: true });
  });
});

describe('OrgClaService.requestCorporateSignature', () => {
  // The return address is gated (spec 050 phase 2 rollout, #2743): this block runs with the gate ON —
  // the target shape once every replica routes `/company/{org}/easycla`; the leftover shape is pinned
  // separately below.
  beforeEach(() => {
    vi.stubEnv('ORG_EASYCLA_RETURN_IN_PATH', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const upstreamOk = {
    signature_id: 'signature-uuid-1',
    sign_url: 'https://docusign.example.org/session/1',
    cla_group_id: CLA_GROUP_ID,
    project_sfid: PROJECT_SFID,
    company_id: 'company-uuid-1',
    company_sfid: ORG_UID,
  };

  // snake_case on this upstream, unlike the Me-lens prepare-sign next door, which is camelCase in
  // both directions. Getting this wrong fails silently: go-swagger ignores unknown keys, so a
  // camelCase body would arrive as a request with no project and no attestations.
  it('sends the body in snake_case, with the organization from the grant-checked path', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      'https://gw.example.org/cla-service/v4/self-serve/request-corporate-signature',
      expect.objectContaining({
        method: 'POST',
        // The whole body. A subset matcher would not notice a required field going missing, and
        // would not notice a designee field being added either.
        body: {
          project_sfid: PROJECT_SFID,
          company_sfid: ORG_UID,
          cla_group_id: CLA_GROUP_ID,
          return_url: `https://app.lfx.dev/org/${ORG_UID}/easycla/${CLA_GROUP_ID}?signed=1`,
          authority_acked: true,
          embargo_acked: true,
        },
      })
    );
  });

  // The counterpart to the controller's gate, one layer down: even reached directly, this method
  // relays what it was given. A literal here would mean the controller's check was the only thing
  // standing between a withdrawn confirmation and a signed agreement.
  it('relays a withdrawn confirmation as withdrawn rather than substituting true', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest({ embargoAcked: false }));

    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ body: expect.objectContaining({ authority_acked: true, embargo_acked: false }) })
    );
  });

  it('derives the return address server-side, pointing at the Organization Lens rather than the profile CLAs', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({
        body: expect.objectContaining({ return_url: `https://app.lfx.dev/org/${ORG_UID}/easycla/${CLA_GROUP_ID}?signed=1` }),
      })
    );
  });

  // The whole point of #2352: the signature does not exist yet, but the CLA Group does, and since
  // #2364 that is what the detail page is addressed by — so the return can name the agreement
  // rather than the list that would then have to hop to it.
  it('returns the signatory to the CLA Group they are signing, not to the list', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    const body = gatewayFetch.mock.calls[0][2].body as { return_url: string };

    expect(new URL(body.return_url).pathname).toBe(`/org/${ORG_UID}/easycla/${CLA_GROUP_ID}`);
  });

  // The row is not on the organization's list the instant they arrive. Without the flag the page
  // reads a group with no signed agreement and settles straight onto the cannot-preview state.
  it('flags the return so the page waits for the signature rather than settling without it', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    const body = gatewayFetch.mock.calls[0][2].body as { return_url: string };

    expect(new URL(body.return_url).searchParams.get('signed')).toBe('1');
  });

  // Without this the signatory returns through a cross-site navigation carrying only a
  // `SameSite=Lax` cookie, and when it does not come back the page selects the first organization
  // in their list — so signing for one company lands them looking at another. Since spec 050 the
  // organization is the address's own segment (lfx-self-serve#2743), not a `?org=` parameter.
  it('names the organization in the return address path rather than leaving the page to guess it', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    const body = gatewayFetch.mock.calls[0][2].body as { return_url: string };
    const returned = new URL(body.return_url);

    // The organization the grant check cleared and the request was made for, not a client value.
    expect(returned.pathname).toBe(`/org/${ORG_UID}/easycla/${CLA_GROUP_ID}`);
    expect(returned.searchParams.has('org')).toBe(false);
  });

  // Self-sign still omits the mail fields. `send_as_email` in particular changes what the response means.
  // Gate OFF (the default): a `return_url` is fixed when the session opens and may be served by a
  // replica still on the previous release — during the rolling deploy or after a rollback — which
  // only routes the leftover shape. Every release reads this one.
  it('mints the leftover return address, organization in the query, while the rollout gate is off', async () => {
    vi.stubEnv('ORG_EASYCLA_RETURN_IN_PATH', '');
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    const body = gatewayFetch.mock.calls[0][2].body as { return_url: string };
    const returned = new URL(body.return_url);
    expect(returned.pathname).toBe(`/org/easycla/${CLA_GROUP_ID}`);
    expect(returned.searchParams.get('org')).toBe(ORG_UID);
    expect(returned.searchParams.get('signed')).toBe('1');
  });

  // The gate reads through `isServerFeatureEnabled`, so it accepts the same spellings as every
  // other server flag — an operator writing `=1` or `=on` per convention must not silently get
  // the leftover shape.
  it.each(['1', 'on', ' TRUE '])('accepts %j as the rollout gate being on', async (spelling) => {
    vi.stubEnv('ORG_EASYCLA_RETURN_IN_PATH', spelling);
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    const body = gatewayFetch.mock.calls[0][2].body as { return_url: string };
    expect(new URL(body.return_url).pathname).toBe(`/org/${ORG_UID}/easycla/${CLA_GROUP_ID}`);
  });

  it('sends none of the designee or send-by-email fields', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    const body = gatewayFetch.mock.calls[0][2].body;
    expect(body).not.toHaveProperty('send_as_email');
    expect(body).not.toHaveProperty('authority_name');
    expect(body).not.toHaveProperty('authority_email');
    expect(body).not.toHaveProperty('signing_entity_name');
  });

  it('sends the named signatory on send-by-email and omits the two attestations', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: '' });

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest());

    const body = gatewayFetch.mock.calls[0][2].body as Record<string, unknown>;
    expect(body).toEqual({
      project_sfid: PROJECT_SFID,
      company_sfid: ORG_UID,
      cla_group_id: CLA_GROUP_ID,
      send_as_email: true,
      authority_name: 'Alex Contributor',
      authority_email: 'contributor@example.org',
    });
    expect(body).not.toHaveProperty('authority_acked');
    expect(body).not.toHaveProperty('embargo_acked');
    expect(body).not.toHaveProperty('return_url');
    expect(JSON.stringify(loggerInfo.mock.calls)).not.toContain('contributor@example.org');
    expect(JSON.stringify(loggerInfo.mock.calls)).not.toContain('Alex Contributor');
  });

  it('treats an empty signing address as success on send-by-email when the signature and CLA Group are present', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: '' });

    expect(await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest())).toEqual({
      signUrl: '',
      signatureId: 'signature-uuid-1',
    });
  });

  it('refuses send-by-email when the response still carries a signing address', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest())).rejects.toMatchObject({
      statusCode: 502,
      code: 'CLA_SIGN_MAIL_UNEXPECTED_URL',
    });
  });

  it('refuses send-by-email when the response carries no signature id', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: '', signature_id: '' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest())).rejects.toThrow(/no usable corporate signing session/);
  });

  it('refuses send-by-email when upstream returns no body', async () => {
    gatewayFetch.mockResolvedValueOnce(null);

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest())).rejects.toThrow(/no usable corporate signing session/);
  });

  it('refuses send-by-email when the response carries no CLA Group', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: '', cla_group_id: '' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest())).rejects.toThrow(/attributed to no CLA Group/);
  });

  it('refuses send-by-email when the CLA Group does not match', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: '', cla_group_id: 'a-different-cla-group-uuid' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, mailedRequest())).rejects.toThrow(/different CLA Group/);
  });

  it('maps the upstream response onto the shape the client consumes', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    // The address and the signature it belongs to, and nothing else. Upstream also returns the CLA
    // group, project and company identifiers, and none of those has a client consumer. The signature
    // id does: the return address is an input to this request and so cannot name the signature, which
    // leaves the client as the only place the two are held together.
    expect(await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).toEqual({
      signUrl: 'https://docusign.example.org/session/1',
      signatureId: 'signature-uuid-1',
    });
  });

  // An empty signing address is how upstream reports that it emailed a named signatory instead —
  // a shape self-sign never asks for. Returning it as success would navigate the signatory to
  // this application's own root and read as a completed hand-off.
  it.each([[''], ['   '], [undefined]])('fails rather than succeeding when the signing address is %p', async (signUrl) => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: signUrl });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow(/no usable corporate signing session/);
  });

  // The client assigns this value to `document.location.href`, so a scheme that executes rather
  // than navigates would run in this origin at the moment the signatory expects to be sent away.
  // The whitespace and mixed-case entries are the ones a written-out comparison misses: the
  // browser trims and lowercases the scheme before acting on it, so both of those execute.
  it.each([
    ['javascript:alert(document.cookie)'],
    ['  javascript:alert(1)'],
    ['\tjavascript:alert(1)'],
    ['JaVaScRiPt:alert(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['http://docusign.example.org/session/1'],
    ['/session/1'],
    ['not a url at all'],
  ])('refuses a signing address of %p rather than handing it to the browser', async (signUrl) => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: signUrl });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow(/unusable corporate signing address/);
  });

  // The address is a capability — it opens a named person's agreement — and a hostile one should
  // not be written anywhere either. Only its scheme is recorded.
  it('keeps the refused address out of the logs', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: 'javascript:alert(document.cookie)' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow();

    const logged = JSON.stringify(loggerWarning.mock.calls);
    expect(logged).not.toContain('alert(document.cookie)');
    expect(logged).toContain('javascript');
  });

  // A refused address with no scheme at all is the one most likely to be an opaque token, so it is
  // also the one that must not be echoed into the log while reaching for a scheme that isn't there.
  it('records no fragment of a refused address that has no scheme', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, sign_url: 'Zm9yZ2VkLXNpZ25pbmctY2FwYWJpbGl0eS10b2tlbg' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow();

    expect(JSON.stringify(loggerWarning.mock.calls)).not.toContain('Zm9yZ2Vk');
  });

  it('fails when upstream returned no signature identifier', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, signature_id: '' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow(/no usable corporate signing session/);
  });

  // Keep checking the response even though the selected group is now bound in the request.
  it('refuses a session opened for a different CLA Group than the one chosen', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, cla_group_id: 'a-different-cla-group-uuid' });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow(/different CLA Group/);
  });

  // The request boundary accepts hyphenated and unhyphenated spellings in either case; the producer
  // answers in its own. Comparing raw refuses a perfectly valid session after the envelope exists,
  // which is worse than not checking at all — so the accepted spellings are pinned here.
  it.each([
    ['unhyphenated request', CLA_GROUP_ID.replaceAll('-', '')],
    ['upper-case request', CLA_GROUP_ID.toUpperCase()],
  ])('accepts the canonical echo against an %s', async (_label, claGroupId) => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, cla_group_id: CLA_GROUP_ID });

    expect(await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest({ claGroupId }))).toEqual({
      signUrl: 'https://docusign.example.org/session/1',
      signatureId: 'signature-uuid-1',
    });
    const body = gatewayFetch.mock.calls[0][2].body as { cla_group_id: string };
    expect(body.cla_group_id).toBe(claGroupId);
  });

  it('does not hand back the signing address when the CLA Group does not match', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, cla_group_id: 'a-different-cla-group-uuid' });

    const outcome = await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest()).catch((error: unknown) => error);

    expect(JSON.stringify(outcome)).not.toContain('docusign.example.org');
  });

  // A missing echo is still unverifiable, even when the request supplies the selected group.
  it.each([[''], ['   '], [undefined]])('refuses a session attributed to no CLA Group, given %p', async (claGroupId) => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, cla_group_id: claGroupId });

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow(/attributed to no CLA Group/);
  });

  it('does not hand back the signing address when the session is attributed to no CLA Group', async () => {
    gatewayFetch.mockResolvedValueOnce({ ...upstreamOk, cla_group_id: '' });

    const outcome = await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest()).catch((error: unknown) => error);

    expect(JSON.stringify(outcome)).not.toContain('docusign.example.org');
  });

  // The trade-compliance refusal is a 403 whose body is a sentence written for the signatory,
  // naming the reason and the support route. Showing "403 Forbidden" instead discards it.
  it("re-labels a 403 with the CLA service's own words", async () => {
    const refusal = new MicroserviceError('Forbidden', 403, 'UPSTREAM_ERROR', {
      service: 'org_cla_service',
      errorBody: JSON.stringify({
        message: 'We are sorry, but this organization requires additional trade compliance review, so the CLA cannot be completed at this time.',
      }),
    });
    gatewayFetch.mockRejectedValueOnce(refusal);

    const thrown = await new OrgClaService()
      .requestCorporateSignature(signReq(), ORG_UID, signRequest())
      .then(() => null)
      .catch((error: unknown) => error);

    // `clientMessage`, not `message`: the sentence is what the signatory reads and `toResponse`
    // serves it, while `message` — the one the error handler formats into its log line — stays
    // generic. Asserting `rejects.toThrow(/…/)` here would match on `message` and so would pass
    // for the version of this code that logged the refusal.
    expect((thrown as MicroserviceErrorType).clientMessage).toMatch(/trade compliance review/);
    expect((thrown as MicroserviceErrorType).toResponse()['error']).toMatch(/trade compliance review/);
    expect((thrown as MicroserviceErrorType).message).not.toMatch(/trade compliance review/);
  });

  /**
   * A refusal from this endpoint names the caller's LF username when it is about scope, and the
   * organization's trade-compliance standing when it is about sanctions. Neither belongs in an
   * application log.
   *
   * Full redaction is not available here: `gatewayFetch` discards the body under that option, and
   * the body is the only place the refusal sentence exists — the relay above would go with it. So
   * the body is kept out of the log at the fetch, and dropped from the error afterwards, once its
   * message has been taken out. Both halves are needed, and the second is the easier one to miss:
   * without it the error reaches the API error handler still carrying the body, and that handler
   * logs `getLogContext()`, which includes it.
   */
  it('keeps the upstream refusal body out of the logs', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    expect(gatewayFetch).toHaveBeenCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBodyFromLogs: true }));
  });

  it('relays the refusal sentence without carrying the body that held it', async () => {
    const refusal = 'This organization requires additional trade compliance review. Contact support to review the determination.';
    gatewayFetch.mockRejectedValueOnce(
      new MicroserviceError('Forbidden', 403, 'UPSTREAM_ERROR', {
        service: 'org_cla_service',
        // The shape upstream actually sends on a sanctions refusal: the sentence, alongside fields
        // that identify the organization's standing and must not survive into a log line.
        errorBody: JSON.stringify({ message: refusal, company_sfid: ORG_UID, sanction_status: 'pending_review' }),
      })
    );

    const thrown = await new OrgClaService()
      .requestCorporateSignature(signReq(), ORG_UID, signRequest())
      .then(() => null)
      .catch((error: unknown) => error);

    expect((thrown as MicroserviceErrorType).clientMessage).toBe(refusal);
    expect((thrown as MicroserviceErrorType).errorBody).toBeUndefined();
    // The API error handler spreads this into its log line, so it is the thing that must be clean.
    expect(JSON.stringify((thrown as MicroserviceErrorType).getLogContext())).not.toContain('sanction_status');
    // And the sentence itself, which the log line carries separately as `API error: ${message}`.
    expect((thrown as MicroserviceErrorType).message).not.toContain(refusal);
    // The whole error as any key-enumerating serializer would see it — `customErrorSerializer`
    // copies every own string key onto the log payload, so a client message held under one would
    // be written straight back into the line the two assertions above just cleaned.
    expect(JSON.stringify({ ...(thrown as object), message: (thrown as Error).message })).not.toContain(refusal);
  });

  // Nothing about the body-dropping is 403-specific: a 5xx body from this endpoint is no more
  // loggable, and it is not relayed either, so it has no reason to survive the throw.
  it('carries no upstream body on a failure it did not relay', async () => {
    gatewayFetch.mockRejectedValueOnce(
      new MicroserviceError('Failed to request the corporate CLA signature', 500, 'UPSTREAM_ERROR', {
        service: 'org_cla_service',
        errorBody: JSON.stringify({ message: 'panic in signature repository', lf_username: 'someone' }),
      })
    );

    const thrown = await new OrgClaService()
      .requestCorporateSignature(signReq(), ORG_UID, signRequest())
      .then(() => null)
      .catch((error: unknown) => error);

    expect((thrown as MicroserviceErrorType).errorBody).toBeUndefined();
    expect(JSON.stringify((thrown as MicroserviceErrorType).getLogContext())).not.toContain('lf_username');
  });

  // Scoped to 403 for the reason the helper documents: a 500's prose is about upstream internals,
  // not about the caller, and putting it on screen helps nobody.
  it('leaves a 500 with its own message rather than relaying upstream prose', async () => {
    gatewayFetch.mockRejectedValueOnce(
      new MicroserviceError('Failed to request the corporate CLA signature', 500, 'UPSTREAM_ERROR', {
        service: 'org_cla_service',
        errorBody: JSON.stringify({ message: 'panic: nil pointer dereference in signature repository' }),
      })
    );

    await expect(new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest())).rejects.toThrow(/Failed to request the corporate CLA/);
  });

  // No pre-gate on the organization's compliance status: the CLA service screens on every
  // request, and the status on an existing agreement row cannot answer for an organization that
  // holds none — which is the population this flow exists for.
  it('never reads the organization CLA list before requesting the signature', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamOk);

    await new OrgClaService().requestCorporateSignature(signReq(), ORG_UID, signRequest());

    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/cla-groups'), expect.anything());
  });
});

// ---------------------------------------------------------------------------
// Approval list (#1985)
// ---------------------------------------------------------------------------

/**
 * Stages the two upstream calls a read makes, in order: the organization's own agreement list
 * (which is what binds the signature to the caller's organization), then the CCLA the approval
 * list lives on.
 */
function stageApprovalRead(signature: unknown, entries: EasyClaCompanyClaGroup[] = [upstreamEntry()]): void {
  gatewayFetch.mockResolvedValueOnce(upstreamList(...entries)).mockResolvedValueOnce({ signatures: signature === null ? [] : [signature] });
}

/** One read-path approval item: a value plus the date the producer stamped it with. */
function item(value: string, dateAdded?: string): EasyClaApprovalItem {
  return { approval_item: value, ...(dateAdded ? { date_added: dateAdded } : {}) };
}

function corporateSignature(overrides: Partial<EasyClaCorporateSignature> = {}): EasyClaCorporateSignature {
  return { signatureID: 'signature-uuid-1', claType: 'ccla', signatureSigned: true, signatureApproved: true, ...overrides };
}

describe('OrgClaService.getApprovalList — the upstream calls', () => {
  it('addresses the CCLA read by the project and company ids resolved from the list', async () => {
    stageApprovalRead(corporateSignature());

    await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/signatures/project/a09410000182dD3AAI/company/company-uuid-1',
      expect.objectContaining({ operation: 'org_cla_get_approval_list', service: 'org_cla_service' })
    );
  });

  // The response carries `signatureACL` (the managers by name) and the approval list itself, which
  // is a list of contributors' addresses and domains. The fetch helper logs raw payloads on a
  // non-OK status, so without redaction a routine 403 writes both into application logs.
  it('redacts the response body, which is contributor addresses and a manager roster', async () => {
    stageApprovalRead(corporateSignature());

    await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBody: true }));
  });

  it("reads with the target user's token while impersonating", async () => {
    isImpersonating.mockReturnValue(true);
    stageApprovalRead(corporateSignature());

    await new OrgClaService().getApprovalList(req({ bearerToken: 'target-token' }), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.any(String), expect.objectContaining({ bearerToken: 'target-token' }));
  });
});

// Same gate as the document read, for the same reason: the org grant proves which organization the
// caller may view as, not which signatures belong to it. Without the list lookup the signature id
// alone selects an approval list — and here that list is contributors' email addresses.
describe('OrgClaService.getApprovalList — the organization scope gate', () => {
  it('answers absent for a signature that is not on the organization list', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-another-org-signed')).toBeNull();
  });

  it('never reaches the approval endpoint for a signature the organization does not hold', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-another-org-signed');

    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  // The endpoint is keyed on (project, company), and one company can hold several CCLAs there
  // under different signing entities — the same reason the list page is keyed on the signature and
  // not the CLA Group. Taking the first result would show one entity's approval list under
  // another's name.
  it('picks the CCLA by signature id rather than taking the first one returned', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-uuid-2' }))).mockResolvedValueOnce({
      signatures: [
        corporateSignature({ signatureID: 'signature-uuid-1', emailApprovalList: [item('wrong@example.com')] }),
        corporateSignature({ signatureID: 'signature-uuid-2', emailApprovalList: [item('right@example.com')] }),
      ],
    });

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-2');

    expect(list?.entries.map((entry) => entry.value)).toEqual(['right@example.com']);
  });
});

describe('OrgClaService.getApprovalList — flattening the six lists', () => {
  it('flattens all six upstream lists into one, tagged by criteria type', async () => {
    stageApprovalRead(
      corporateSignature({
        emailApprovalList: [item('contributor@example.com')],
        domainApprovalList: [item('example.com')],
        githubUsernameApprovalList: [item('octocat')],
        githubOrgApprovalList: [item('example-org')],
        gitlabUsernameApprovalList: [item('example-user')],
        gitlabOrgApprovalList: [item('https://gitlab.com/example-group')],
      })
    );

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries).toEqual([
      { kind: 'domain', value: 'example.com' },
      { kind: 'email', value: 'contributor@example.com' },
      { kind: 'github-org', value: 'example-org' },
      { kind: 'github-username', value: 'octocat' },
      { kind: 'gitlab-group', value: 'https://gitlab.com/example-group' },
      { kind: 'gitlab-username', value: 'example-user' },
    ]);
  });

  // GitLab calls the thing a group and the producer's field calls it an org. The shared contract
  // follows GitLab's noun because that is the word on the screen, so the two names meet in the
  // service's field table — and a swap there would put GitLab groups under the GitHub org label.
  it('reads a GitLab group from the upstream field spelled "org"', async () => {
    stageApprovalRead(corporateSignature({ gitlabOrgApprovalList: [item('https://gitlab.com/example-group')] }));

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries).toEqual([{ kind: 'gitlab-group', value: 'https://gitlab.com/example-group' }]);
  });

  it('carries the date the producer stamped an entry with', async () => {
    stageApprovalRead(corporateSignature({ emailApprovalList: [item('contributor@example.com', '2026-03-04T10:00:00Z')] }));

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries[0].addedOn).toBe('2026-03-04T10:00:00Z');
  });

  // An absent date must stay absent: the column renders it as unknown, whereas a substituted date
  // would state that the rule was added today.
  it('omits the date when the producer has none for the entry', async () => {
    stageApprovalRead(corporateSignature({ emailApprovalList: [item('contributor@example.com')] }));

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries[0].addedOn).toBeUndefined();
    expect('addedOn' in list!.entries[0]).toBe(false);
  });

  // `x-nullable: true` upstream, so an empty list arrives as `null` rather than `[]`.
  it('reads a null list as empty rather than failing', async () => {
    stageApprovalRead(corporateSignature({ emailApprovalList: null, domainApprovalList: [item('example.com')] }));

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries).toEqual([{ kind: 'domain', value: 'example.com' }]);
  });

  // The list lookup accepts other spellings of the id; the CCLA read matches on it exactly, so it
  // must carry the row's own spelling or an existing agreement reads as an empty list.
  it.each([
    ['unhyphenated', CLA_GROUP_ID.replaceAll('-', '')],
    ['upper-case', CLA_GROUP_ID.toUpperCase()],
  ])('reads the approval list for an %s signature id', async (_label, signatureId) => {
    stageApprovalRead(corporateSignature({ signatureID: CLA_GROUP_ID, emailApprovalList: null, domainApprovalList: [item('example.com')] }), [
      upstreamEntry({ signatureID: CLA_GROUP_ID }),
    ]);

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, signatureId);

    expect(list?.entries).toEqual([{ kind: 'domain', value: 'example.com' }]);
    expect(list?.signatureId).toBe(CLA_GROUP_ID);
  });

  // Not a rule: it cannot be matched against, and it cannot be removed either, since the producer
  // validates a removal by the same rules as an addition and would reject the empty string. A row
  // whose only control is guaranteed to fail is worse than no row.
  it('drops an entry with no value rather than rendering an unremovable row', async () => {
    stageApprovalRead(corporateSignature({ emailApprovalList: [item(''), item('   '), item('contributor@example.com')] }));

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries).toEqual([{ kind: 'email', value: 'contributor@example.com' }]);
  });
});

describe('OrgClaService.getApprovalList — empty versus failed', () => {
  it('treats an empty signatures array as no matching CCLA, not an error', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ signatures: [] });

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries).toEqual([]);
  });

  it('rejects a null corporate-signature body rather than reading it as an empty list', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await expect(new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  it('rejects a response whose signatures field is missing', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ claType: 'ccla' });

    await expect(new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  it('rejects a response whose signatures field is not an array', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ signatures: 'not-a-list' });

    await expect(new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  it('answers an empty list for an agreement whose CCLA the read path did not return', async () => {
    // The producer selects the signed and approved CCLA for the project, and a signature that is
    // signed but not approved legitimately matches nothing there. That is an empty list, not a
    // failure — and not a 404 either, since the agreement itself exists.
    stageApprovalRead(null);

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list).toEqual({ signatureId: 'signature-uuid-1', entries: [], canEdit: true });
  });
});

describe('OrgClaService.getApprovalList — an unsigned agreement', () => {
  it('answers an empty, uneditable list without asking upstream for one', async () => {
    // Only the list is staged: reaching the approval endpoint at all is the failure this guards.
    // There is no CCLA for the producer to attach a rule to, so the list is not editable either.
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list).toEqual({ signatureId: 'signature-uuid-1', entries: [], canEdit: false });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  // The truthful empty rather than a 404, which would read to a direct caller as "no such
  // agreement" when the agreement is real and simply unsigned.
  it('does not answer absent for an unsigned agreement', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    expect(await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1')).not.toBeNull();
  });

  // A sanctioned entity may still have signed. Gating the list on the display status would hide a
  // signed agreement's rules behind "sign this CLA first", which is untrue — sanctions messaging
  // is a separate surface.
  it('serves the list of a signed agreement whose entity is sanctioned', async () => {
    stageApprovalRead(corporateSignature({ emailApprovalList: [item('contributor@example.com')] }), [upstreamEntry({ signed: true, sanctioned: true })]);

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(list?.entries).toHaveLength(1);
  });
});

/**
 * The producer's rule is membership of the CCLA's own ACL, matched on LF username, and it
 * explicitly refuses to let an organization-level admin scope stand in for it. So an org admin who
 * can load this page is not thereby able to write, and the client cannot work that out for itself.
 */
describe('OrgClaService.getApprovalList — who may write', () => {
  it('grants write access to a caller named on the agreement roster', async () => {
    getEffectiveLfUsername.mockReturnValue('aporter');
    stageApprovalRead(corporateSignature());

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(true);
  });

  it('withholds write access from an org viewer who is not a CLA manager on it', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    stageApprovalRead(corporateSignature());

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(false);
  });

  it('checks write access against the effective LF username for this request, not any other session claim', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    stageApprovalRead(corporateSignature());
    const request = req(sessionClaims({ nickname: 'aporter', username: 'aporter', preferred_username: 'aporter' }));

    const list = await new OrgClaService().getApprovalList(request, ORG_UID, 'signature-uuid-1');

    expect(getEffectiveLfUsername).toHaveBeenCalledWith(request);
    expect(list?.canEdit).toBe(false);
  });

  it('withholds write access from a caller whose username differs from the roster only in case', async () => {
    getEffectiveLfUsername.mockReturnValue('APorter');
    stageApprovalRead(corporateSignature());

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(false);
  });

  it('withholds write access from a caller whose username differs from the roster only by surrounding whitespace', async () => {
    getEffectiveLfUsername.mockReturnValue(' aporter ');
    stageApprovalRead(corporateSignature());

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(false);
  });

  it('withholds write access when the caller has no resolvable username', async () => {
    getEffectiveLfUsername.mockReturnValue('');
    stageApprovalRead(corporateSignature());

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(false);
  });

  // Deliberately open, not closed: the producer is the authority and rejects the write regardless,
  // so failing open costs a CLA manager one clear error message where failing closed would hide
  // the only approval-list controls Self Serve has from someone entitled to use them.
  it('fails open when upstream sent no roster at all', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    stageApprovalRead(corporateSignature(), [upstreamEntry({ claManagers: undefined })]);

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(true);
  });

  // An empty roster is upstream stating that nobody may write, which is different from not having
  // told us — so this one closes where the case above opens.
  it('withholds write access when the roster is empty', async () => {
    stageApprovalRead(corporateSignature(), [upstreamEntry({ claManagers: [] })]);

    expect((await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1'))?.canEdit).toBe(false);
  });

  // The roster is what `canEdit` is computed from, and it is also the thing the list mapper drops.
  // Computing the flag must not be what puts the identities back on the wire.
  it('carries no manager identity into the approval-list response', async () => {
    stageApprovalRead(corporateSignature());

    const list = await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain('aporter');
    expect(serialized).not.toContain('user-uuid-1');
  });
});

/**
 * Stages the three upstream calls a write makes: the organization's list (which resolves the ids
 * and binds the signature to the caller's organization), the PUT itself, then the CCLA re-read
 * that recovers the dates the write response drops.
 *
 * Three and not four: the re-read reuses the context the resolution already produced rather than
 * fetching the organization's list a second time.
 */
function stageApprovalWrite(writeResult: unknown, refreshed: unknown = corporateSignature(), entries: EasyClaCompanyClaGroup[] = [upstreamEntry()]): void {
  gatewayFetch
    .mockResolvedValueOnce(upstreamList(...entries))
    .mockResolvedValueOnce(writeResult)
    .mockResolvedValueOnce({ signatures: refreshed === null ? [] : [refreshed] });
}

const ADD_ONE = { add: [{ kind: 'email' as const, value: 'contributor@example.com' }], remove: [] };

describe('OrgClaService.updateApprovalList — the upstream call', () => {
  it('addresses the write by all three resolved ids', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/signatures/project/a09410000182dD3AAI/company/company-uuid-1/clagroup/cla-group-uuid-1/approval-list',
      expect.objectContaining({ method: 'PUT', operation: 'org_cla_update_approval_list' })
    );
  });

  // The success body is the whole CCLA signature, which carries the agreement's ACL — every CLA
  // manager by id and LF username. A non-OK body names the authenticated user instead. A 403 here
  // is an expected outcome rather than an exceptional one, so the routine case is the one that
  // would be writing identities into the logs.
  it('redacts the response body on the write too', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(gatewayFetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBody: true }));
  });

  // The route blocks this path during impersonation, so there is no impersonated identity to
  // forward. Reads forward one; a write must not — an approval-list change is recorded in the
  // agreement's activity log, and forwarding would attribute it to the impersonated manager.
  it('forwards no bearer token on the write', async () => {
    isImpersonating.mockReturnValue(true);
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req({ bearerToken: 'target-token' }), ORG_UID, 'signature-uuid-1', ADD_ONE);

    const [, , options] = gatewayFetch.mock.calls[1];
    expect(options.bearerToken).toBeUndefined();
  });

  it('lets an upstream refusal propagate rather than reporting a write that did not happen', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockRejectedValueOnce(new Error('forbidden'));

    await expect(new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE)).rejects.toThrow('forbidden');
  });
});

/**
 * The producer's body is PascalCase (`json:"AddEmailApprovalList"`), which is not a detail that can
 * be got approximately right: a camelCase key arrives absent, so every array would be empty and
 * the producer would reject the request as empty — or, worse for a removal, silently do nothing.
 */
describe('OrgClaService.updateApprovalList — the request body', () => {
  /** The body of the PUT, which is the second of the four staged calls. */
  function sentBody(): Record<string, string[]> {
    return gatewayFetch.mock.calls[1][2].body;
  }

  it('sends an addition on the Add array of its criteria type', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(sentBody()).toEqual({ AddEmailApprovalList: ['contributor@example.com'] });
  });

  it('maps each of the six criteria types onto its own upstream array', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', {
      add: [
        { kind: 'domain', value: 'example.com' },
        { kind: 'email', value: 'contributor@example.com' },
        { kind: 'github-org', value: 'example-org' },
        { kind: 'github-username', value: 'octocat' },
        { kind: 'gitlab-group', value: 'https://gitlab.com/example-group' },
        { kind: 'gitlab-username', value: 'example-user' },
      ],
      remove: [],
    });

    expect(sentBody()).toEqual({
      AddDomainApprovalList: ['example.com'],
      AddEmailApprovalList: ['contributor@example.com'],
      AddGithubOrgApprovalList: ['example-org'],
      AddGithubUsernameApprovalList: ['octocat'],
      AddGitlabOrgApprovalList: ['https://gitlab.com/example-group'],
      AddGitlabUsernameApprovalList: ['example-user'],
    });
  });

  // A GitLab group goes on `AddGitlabOrgApprovalList`, not `AddGitlabGroupApprovalList`. A field
  // name the producer does not recognise is dropped from the body rather than rejected, so this
  // mistake would look like a successful no-op.
  it('sends a GitLab group on the upstream array spelled "org"', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', {
      add: [{ kind: 'gitlab-group', value: 'https://gitlab.com/example-group' }],
      remove: [],
    });

    expect(sentBody()).toEqual({ AddGitlabOrgApprovalList: ['https://gitlab.com/example-group'] });
  });

  // An edit is a removal and an addition in one request — the removal half is what invalidates the
  // acknowledgements, and sending them separately would leave the list briefly missing a rule.
  it('sends an edit as a removal and an addition in one request', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', {
      add: [{ kind: 'domain', value: 'new.example.com' }],
      remove: [{ kind: 'domain', value: 'old.example.com' }],
    });

    expect(gatewayFetch).toHaveBeenCalledTimes(3);
    expect(sentBody()).toEqual({
      AddDomainApprovalList: ['new.example.com'],
      RemoveDomainApprovalList: ['old.example.com'],
    });
  });

  it('trims values, so a pasted trailing space is not stored as part of the rule', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', {
      add: [{ kind: 'email', value: '  contributor@example.com  ' }],
      remove: [],
    });

    expect(sentBody()).toEqual({ AddEmailApprovalList: ['contributor@example.com'] });
  });

  // The producer appends adds to the stored list without de-duplicating against the request
  // itself, so a value sent twice is a rule stored twice — and then needs removing twice.
  it('deduplicates a value repeated within one request', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', {
      add: [
        { kind: 'email', value: 'contributor@example.com' },
        { kind: 'email', value: ' contributor@example.com ' },
      ],
      remove: [],
    });

    expect(sentBody()).toEqual({ AddEmailApprovalList: ['contributor@example.com'] });
  });

  // Every field is optional upstream and the producer requires at least one non-empty array, so an
  // untouched list must not appear in the body at all.
  it('sends no array for a criteria type the delta does not touch', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(Object.keys(sentBody())).toEqual(['AddEmailApprovalList']);
  });
});

describe('OrgClaService.updateApprovalList — what it answers with', () => {
  // The write response carries values without dates, so the list is re-read to recover them.
  // One extra upstream GET on a button press, not on a render.
  // The re-read reuses the context the write already resolved. Re-resolving it would refetch the
  // organization's whole agreement list to arrive at three ids that were already in hand.
  it('costs three upstream calls, not four', async () => {
    stageApprovalWrite({});

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(gatewayFetch).toHaveBeenCalledTimes(3);
    expect(gatewayFetch.mock.calls.filter(([, url]) => String(url).endsWith('/cla-groups'))).toHaveLength(1);
  });

  it('re-reads the list so the new rows carry their dates', async () => {
    stageApprovalWrite(
      { emailApprovalList: ['contributor@example.com'] },
      corporateSignature({ emailApprovalList: [item('contributor@example.com', '2026-03-04T10:00:00Z')] })
    );

    const result = await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(result).toEqual({
      outcome: 'updated',
      list: { signatureId: 'signature-uuid-1', entries: [{ kind: 'email', value: 'contributor@example.com', addedOn: '2026-03-04T10:00:00Z' }], canEdit: true },
    });
  });

  // The write already succeeded. Reporting the re-read's failure as a failed write would invite a
  // CLA manager to retry a removal that has already invalidated acknowledgements — so the fallback
  // is the write's own post-update lists, dateless.
  it('still reports success when the re-read fails, falling back to the write response', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ emailApprovalList: ['contributor@example.com'] })
      .mockRejectedValueOnce(new Error('re-read exploded'));

    const result = await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(result).toEqual({
      outcome: 'updated',
      list: { signatureId: 'signature-uuid-1', entries: [{ kind: 'email', value: 'contributor@example.com' }], canEdit: true },
    });
  });

  it('does not invent an empty list when the write body is missing and the re-read fails', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('re-read exploded'));

    await expect(new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE)).rejects.toThrow('re-read exploded');
  });

  it('does not invent an empty list when the write body carries no lists and the re-read fails', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('re-read exploded'));

    await expect(new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE)).rejects.toThrow('re-read exploded');
  });

  it('treats a write body whose lists are null as empty, not as missing', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ emailApprovalList: null, domainApprovalList: null })
      .mockRejectedValueOnce(new Error('re-read exploded'));

    const result = await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(result).toEqual({
      outcome: 'updated',
      list: { signatureId: 'signature-uuid-1', entries: [], canEdit: true },
    });
  });

  it('flattens the write response, whose lists are flat strings rather than dated objects', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ emailApprovalList: ['b@example.com', 'a@example.com'], domainApprovalList: ['example.com'] })
      .mockRejectedValueOnce(new Error('re-read exploded'));

    const result = await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(result.outcome === 'updated' && result.list.entries).toEqual([
      { kind: 'domain', value: 'example.com' },
      { kind: 'email', value: 'a@example.com' },
      { kind: 'email', value: 'b@example.com' },
    ]);
  });
});

describe('OrgClaService.updateApprovalList — the outcomes that are not failures', () => {
  it('reports not-found for a signature this organization does not hold', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-another-org-signed', ADD_ONE)).toEqual({ outcome: 'not-found' });
  });

  it('never reaches the write endpoint for a signature the organization does not hold', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-another-org-signed', ADD_ONE);

    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('reports not-signed for an agreement with no CCLA to attach a rule to', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    expect(await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE)).toEqual({ outcome: 'not-signed' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('reports forbidden when the caller is not a CLA manager on the agreement', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry()));

    expect(await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE)).toEqual({ outcome: 'forbidden' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('never reaches the write endpoint when the caller is not a CLA manager on it', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry()));

    await new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE);

    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/approval-list'), expect.anything());
  });
});

// The row is real and the caller may see it; it simply cannot be addressed on the approval-list
// endpoints. A 502 rather than a 404, because that is an upstream data problem and not something
// the caller can fix by asking differently.
describe('OrgClaService — an approval list that cannot be addressed', () => {
  it.each([
    ['the CLA Group id', { claGroupID: undefined }],
    ['the internal company id', { companyID: undefined }],
    ['any project SFID and the foundation id', { projects: [{ projectName: 'Cascade' }], foundationSFID: undefined }],
  ])('rejects a read when upstream omits %s', async (_case, overrides) => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry(overrides)));

    await expect(new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({ code: 'UPSTREAM_INVALID_RESPONSE' });
  });

  it('rejects a write before calling upstream when the ids cannot be resolved', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ companyID: undefined })));

    await expect(new OrgClaService().updateApprovalList(req(), ORG_UID, 'signature-uuid-1', ADD_ONE)).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  // GetCompanyClaGroups drops the foundation marker from projects[], so a foundation-level group
  // arrives with no project SFID and a present foundationSFID. GetClaGroupIDForProject already
  // falls back to a foundation lookup, so that id is a valid path segment.
  it('falls back to the foundation id when no project SFID is present', async () => {
    stageApprovalRead(corporateSignature(), [upstreamEntry({ projects: [{ projectName: 'Cascade' }] })]);

    await new OrgClaService().getApprovalList(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/signatures/project/a09410000182dD2AAI/company/company-uuid-1',
      expect.objectContaining({ operation: 'org_cla_get_approval_list' })
    );
  });
});

// ---------------------------------------------------------------------------
// Auto ECLA toggle (#1988)
// ---------------------------------------------------------------------------

describe('OrgClaService.updateEclaAutoCreate — the upstream call', () => {
  beforeEach(() => {
    gatewayFetch.mockReset();
  });

  it('addresses the write by the two resolved ids (company id, CLA group id)', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true);

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/signatures/company/company-uuid-1/clagroup/cla-group-uuid-1/ecla-auto-create',
      expect.objectContaining({ method: 'PUT', operation: 'org_cla_update_ecla_auto_create' })
    );
  });

  // The request boundary accepts hyphenated and unhyphenated spellings in either case, so the list
  // lookup must too, or a valid spelling of an existing agreement answers 404.
  it.each([
    ['unhyphenated', CLA_GROUP_ID.replaceAll('-', '')],
    ['upper-case', CLA_GROUP_ID.toUpperCase()],
  ])('finds the agreement from an %s signature id', async (_label, signatureId) => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: CLA_GROUP_ID }))).mockResolvedValueOnce(null);

    expect(await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, signatureId, true)).toEqual({ outcome: 'updated', autoCreateEcla: true });
    expect(gatewayFetch).toHaveBeenCalledTimes(2);
  });

  it('sends the target state on the snake_case field the producer reads', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true);
    expect(gatewayFetch.mock.calls[1][2].body).toEqual({ auto_create_ecla: true });

    gatewayFetch.mockReset();
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);
    await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', false);
    expect(gatewayFetch.mock.calls[1][2].body).toEqual({ auto_create_ecla: false });
  });

  // The route blocks this path during impersonation, so there is no impersonated identity to
  // forward. A support engineer flipping this flag would otherwise attribute a legally-recorded
  // change to the person being impersonated. Mirror of the peer approval-list assertion.
  it('forwards no bearer token on the write', async () => {
    isImpersonating.mockReturnValue(true);
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await new OrgClaService().updateEclaAutoCreate(req({ bearerToken: 'target-token' }), ORG_UID, 'signature-uuid-1', true);

    const [, , options] = gatewayFetch.mock.calls[1];
    expect(options.bearerToken).toBeUndefined();
  });

  // The refusal body is the CLA manager's own copy (sanctions reason and support route). Keeping
  // it out of application logs is what makes it safe to leave the message on-screen; same
  // discipline as the corporate sign hand-off.
  it('keeps the upstream refusal body out of application logs', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true);

    expect(gatewayFetch.mock.calls[1][2].redactResponseBodyFromLogs).toBe(true);
    expect(gatewayFetch.mock.calls[1][2].acceptEmptyBody).toBe(true);
  });
});

describe('OrgClaService.updateEclaAutoCreate — the outcomes that are not failures', () => {
  beforeEach(() => {
    gatewayFetch.mockReset();
  });

  it('reports the state the producer now holds when the write succeeds', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await expect(new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true)).resolves.toEqual({
      outcome: 'updated',
      autoCreateEcla: true,
    });
  });

  it('reports not-found for a signature this organization does not hold, without calling upstream', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-another-org-signed', true)).toEqual({ outcome: 'not-found' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('reports not-signed for an agreement with no CCLA to hold the flag, without calling upstream', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    expect(await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true)).toEqual({ outcome: 'not-signed' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('reports forbidden for a caller off the roster, without calling the producer', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry()));

    expect(await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true)).toEqual({ outcome: 'forbidden' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/ecla-auto-create'), expect.anything());
  });

  it('forwards the write to the producer when upstream sent no roster at all', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: undefined }))).mockResolvedValueOnce(null);

    expect(await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true)).toEqual({ outcome: 'updated', autoCreateEcla: true });
    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.stringContaining('/ecla-auto-create'),
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('refuses the write when two signatures share the company and CLA group, without calling the producer', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-a' }), upstreamEntry({ signatureID: 'signature-b' })));

    await expect(new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-b', true)).rejects.toMatchObject({
      statusCode: 409,
      code: 'AMBIGUOUS_AGREEMENT_TARGET',
      message: 'This CLA shares its company and CLA group with another agreement, so its Auto Acknowledge setting cannot be changed here yet.',
    });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/ecla-auto-create'), expect.anything());
  });
});

describe('OrgClaService.updateEclaAutoCreate — the sanctions and ACL refusal', () => {
  beforeEach(() => {
    gatewayFetch.mockReset();
  });

  it('propagates a 403 refusal as a client-facing sentence, without leaking the body into logs', async () => {
    const refusalBody = JSON.stringify({
      code: 'sanctioned',
      message: 'This organization is on the OFAC list. Contact support@example.org for review.',
      company_id: 'company-uuid-1',
      company_sfid: ORG_UID,
    });
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockRejectedValueOnce(
      new MicroserviceError('Forbidden', 403, 'UPSTREAM_ERROR', {
        operation: 'org_cla_update_ecla_auto_create',
        service: 'org_cla_service',
        errorBody: refusalBody,
      })
    );

    const thrown = await new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true).catch((error: unknown) => error);
    expect(thrown).toBeInstanceOf(MicroserviceError);
    // The producer sentence reaches the client via `clientMessage`; the raw body is dropped from
    // the error so the shared error handler cannot log it a second time. `toResponse()` names
    // the client-facing field `error`, so that is what carries the refusal sentence to the UI.
    expect((thrown as MicroserviceErrorType).toResponse()['error']).toContain('OFAC');
    expect(JSON.stringify((thrown as MicroserviceErrorType).getLogContext())).not.toContain('OFAC');
    expect(JSON.stringify(customErrorSerializer(thrown as MicroserviceErrorType))).not.toContain('OFAC');
  });

  it('leaves a non-403 refusal alone rather than relabelling it', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockRejectedValueOnce(
      new MicroserviceError('Upstream 502', 502, 'UPSTREAM_ERROR', {
        operation: 'org_cla_update_ecla_auto_create',
        service: 'org_cla_service',
      })
    );

    await expect(new OrgClaService().updateEclaAutoCreate(req(), ORG_UID, 'signature-uuid-1', true)).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_ERROR',
    });
  });
});

describe('OrgClaService.getCclaPreview — the watermarked review copy', () => {
  const PREVIEW_GROUP = '7f3a1c22-9d51-4a8e-b0c6-2e4f81d9a733';

  it('calls the producer preview with corporate type and watermark pinned', async () => {
    const pdf = Buffer.from('%PDF-1.4 review-copy');
    gatewayFetchBinary.mockResolvedValueOnce(pdf);

    await expect(new OrgClaService().getCclaPreview(req(), PREVIEW_GROUP)).resolves.toEqual(pdf);

    expect(gatewayFetchBinary).toHaveBeenCalledTimes(1);
    expect(gatewayFetchBinary).toHaveBeenCalledWith(
      expect.anything(),
      `https://gw.example.org/cla-service/v4/template/${PREVIEW_GROUP}/preview?claType=ccla&watermark=true`,
      expect.objectContaining({ operation: 'org_cla_ccla_preview', redactResponseBody: true })
    );
    expect(gatewayFetch).not.toHaveBeenCalled();
  });

  it('does not list the organization agreements first', async () => {
    gatewayFetchBinary.mockResolvedValueOnce(Buffer.from('%PDF-1.4'));

    await new OrgClaService().getCclaPreview(req(), PREVIEW_GROUP);

    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/cla-groups'), expect.anything());
  });

  it('relays a missing template as the upstream status', async () => {
    gatewayFetchBinary.mockRejectedValueOnce(
      new MicroserviceError('Failed to fetch CCLA review copy: 400 Bad Request', 400, 'UPSTREAM_ERROR', { service: 'org_cla_service' })
    );

    await expect(new OrgClaService().getCclaPreview(req(), PREVIEW_GROUP)).rejects.toMatchObject({ statusCode: 400, code: 'UPSTREAM_ERROR' });
  });
});

// ---------------------------------------------------------------------------
// CLA Managers (#1984)
// ---------------------------------------------------------------------------

function upstreamManager(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    lf_username: 'aporter',
    name: 'Ada Porter',
    email: 'ada.porter@example.org',
    user_sfid: '0054100000Te2ovAAB',
    added_on: '2024-05-02T11:00:00Z',
    project_id: 'project-uuid-1',
    project_sfid: 'a09410000182dD3AAI',
    organization_id: 'company-uuid-1',
    organization_sfid: ORG_UID,
    cla_group_name: 'Nimbus Foundation CLA',
    ...overrides,
  };
}

/**
 * Contributor Acknowledgments — read (#1986).
 *
 * The service resolves the CCLA through the organization's own list first (matching
 * `getApprovalList` and `getPdfUrl`), then paginates via the producer's `nextKey`. The mapper
 * carries the invariants the shared contract states: never drop a row for a missing LF Login,
 * treat `github_id` and `gitlab_id` as display logins, and normalize `signature_version` to a
 * `v`-prefixed string.
 */
function contributor(overrides: Partial<EasyClaCorporateContributor> = {}): EasyClaCorporateContributor {
  return {
    signatureID: 'ecla-sig-1',
    linux_foundation_id: 'jsmith',
    email: 'contributor@example.org',
    github_id: 'jsmith-gh',
    gitlab_id: 'jsmith-gl',
    signature_version: '1',
    userDocusignDateSigned: '2026-03-11T09:20:00Z',
    signatureApproved: true,
    ...overrides,
  };
}

/** POST add returns a Signature; the BFF re-reads `GET …/cla-managers` before answering. */
function mockAddManagerUpstream(entry: ReturnType<typeof upstreamEntry> = upstreamEntry(), manager: Record<string, unknown> = upstreamManager()): void {
  gatewayFetch
    .mockResolvedValueOnce(upstreamList(entry))
    .mockResolvedValueOnce({ signatureID: 'signature-uuid-1' })
    .mockResolvedValueOnce(upstreamList(entry))
    .mockResolvedValueOnce({ list: [manager] });
}

describe('OrgClaService.getManagers', () => {
  it('maps only the four fields the tab renders, and drops the Salesforce user id', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [upstreamManager()] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result?.managers).toEqual([{ lfUsername: 'aporter', name: 'Ada Porter', email: 'ada.porter@example.org', addedOn: '2024-05-02T11:00:00Z' }]);
  });

  it('marks the viewer’s own row from the effective LF username, the identity the roster check uses', async () => {
    getEffectiveLfUsername.mockReturnValue('ada-effective');
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ list: [upstreamManager(), upstreamManager({ lf_username: 'ada-effective' })] });
    const request = req(sessionClaims({ nickname: 'aporter', username: 'aporter', preferred_username: 'aporter' }));

    const result = await new OrgClaService().getManagers(request, ORG_UID, 'signature-uuid-1');

    expect(getEffectiveLfUsername).toHaveBeenCalledWith(request);
    expect(result?.managers.map((manager) => manager.isViewer)).toEqual([undefined, true]);
  });

  it('marks no row whose username differs from the viewer’s only in case', async () => {
    getEffectiveLfUsername.mockReturnValue('APorter');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [upstreamManager()] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result?.managers[0]).not.toHaveProperty('isViewer');
  });

  it('marks no row when the session carries no username', async () => {
    getEffectiveLfUsername.mockReturnValue('');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [upstreamManager()] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result?.managers[0]).not.toHaveProperty('isViewer');
  });

  it('omits addedOn when only approved_on is present, because that is signature time not manager add time', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ list: [upstreamManager({ added_on: '', approved_on: '2021-09-13T11:59:00.981612+0000' })] });

    const manager = (await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers[0];
    expect(manager).not.toHaveProperty('addedOn');
  });

  it('omits a missing name rather than mapping it to an empty string', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [upstreamManager({ name: '  ' })] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result?.managers[0]).not.toHaveProperty('name');
    expect(result?.managers[0].lfUsername).toBe('aporter');
  });

  it('omits a missing address rather than blank-filling it', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [upstreamManager({ email: '' })] });

    expect((await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers[0]).not.toHaveProperty('email');
  });

  it('drops a record with no LF username, which no removal could address', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ list: [upstreamManager({ lf_username: '' }), upstreamManager()] });

    expect((await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers).toHaveLength(1);
  });

  it('drops a null row rather than throwing while reading its LF username', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [null, upstreamManager()] });

    expect((await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers).toHaveLength(1);
  });

  it('drops a row whose lf_username is not a string', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ list: [upstreamManager({ lf_username: 42 as unknown as string }), upstreamManager()] });

    expect((await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers).toHaveLength(1);
  });

  it('omits optional manager fields that are not strings instead of throwing while trimming', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({
      list: [upstreamManager({ name: 42 as unknown as string, email: 99 as unknown as string, added_on: false as unknown as string })],
    });

    const manager = (await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers[0];
    expect(manager?.lfUsername).toBe('aporter');
    expect(manager).not.toHaveProperty('name');
    expect(manager).not.toHaveProperty('email');
    expect(manager).not.toHaveProperty('addedOn');
  });

  it('reads through the CLA-group list when the org-list row names no project at all', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ projects: [], foundationSFID: '' }))).mockResolvedValueOnce({ list: [upstreamManager()] });

    expect((await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers).toHaveLength(1);
    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/company/company-uuid-1/cla-group/cla-group-uuid-1/cla-managers',
      expect.objectContaining({ operation: 'org_cla_list_managers_cla_group_fallback' })
    );
  });

  it('reads an empty list array as an agreement with no managers', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [] });

    expect((await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1'))?.managers).toEqual([]);
  });

  it('rejects a manager list response with no list array', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({});

    await expect(new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  it('calls upstream with the internal company id, never the Salesforce organization id', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [] });

    await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/company/company-uuid-1/project/a09410000182dD3AAI/cla-managers',
      expect.objectContaining({ operation: 'org_cla_list_managers' })
    );
  });

  it.each([400, 500])('does not fall back to the CLA-group list when the project-scoped read fails with a %i', async (statusCode) => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockRejectedValueOnce(
        new MicroserviceError('Upstream Error', statusCode, 'UPSTREAM_ERROR', { service: 'cla_service', operation: 'org_cla_list_managers' })
      );

    await expect(new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1')).rejects.toMatchObject({ statusCode });
    expect(gatewayFetch).toHaveBeenCalledTimes(2);
    expect(gatewayFetch).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('/cla-group/'),
      expect.objectContaining({ operation: 'org_cla_list_managers_cla_group_fallback' })
    );
  });

  it('falls back to the CLA-group list when the project-scoped read is forbidden', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockRejectedValueOnce(new MicroserviceError('Forbidden', 403, 'UPSTREAM_ERROR', { service: 'cla_service', operation: 'org_cla_list_managers' }))
      .mockResolvedValueOnce({ list: [upstreamManager()] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result?.managers).toHaveLength(1);
    expect(gatewayFetch).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/company/company-uuid-1/cla-group/cla-group-uuid-1/cla-managers',
      expect.objectContaining({ operation: 'org_cla_list_managers_cla_group_fallback' })
    );
  });

  it('falls back to the CLA-group list when the project-scoped read finds no project', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockRejectedValueOnce(new MicroserviceError('Not Found', 404, 'UPSTREAM_ERROR', { service: 'cla_service', operation: 'org_cla_list_managers' }))
      .mockResolvedValueOnce({ list: [upstreamManager()] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result?.managers).toHaveLength(1);
    expect(gatewayFetch).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/company/company-uuid-1/cla-group/cla-group-uuid-1/cla-managers',
      expect.objectContaining({ operation: 'org_cla_list_managers_cla_group_fallback' })
    );
  });

  it('never lets the manager list body reach a log', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce({ list: [] });

    await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(gatewayFetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.anything(), expect.objectContaining({ redactResponseBody: true }));
  });

  it('answers an agreement the organization does not hold as absent, without calling upstream', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().getManagers(req(), ORG_UID, 'signature-another-org-signed')).toBeNull();
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/cla-managers'), expect.anything());
  });

  it('answers an empty roster for an unsigned agreement without asking upstream for one', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const result = await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1');

    expect(result).toEqual({ signatureId: 'signature-uuid-1', managers: [] });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/cla-managers'), expect.anything());
  });

  it('does not answer absent for an unsigned agreement', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    expect(await new OrgClaService().getManagers(req(), ORG_UID, 'signature-uuid-1')).not.toBeNull();
  });

  it('fails closed when two signatures share the same company and CLA group, because manager APIs are not signature-scoped', async () => {
    gatewayFetch.mockResolvedValueOnce(
      upstreamList(
        upstreamEntry({ signatureID: 'signature-a', signingEntityName: 'Vertex Robotics GmbH' }),
        upstreamEntry({ signatureID: 'signature-b', signingEntityName: 'Vertex Robotics KK' })
      )
    );

    await expect(new OrgClaService().getManagers(req(), ORG_UID, 'signature-b')).rejects.toMatchObject({
      statusCode: 409,
      code: 'AMBIGUOUS_MANAGER_TARGET',
    });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('/cla-managers'), expect.anything());
  });

  it('finds the agreement when the path spells the signature UUID without hyphens', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: '0f9b8c7d-1234-4abc-89de-0123456789ab' })))
      .mockResolvedValueOnce({ list: [upstreamManager()] });

    const result = await new OrgClaService().getManagers(req(), ORG_UID, '0F9B8C7D12344ABC89DE0123456789AB');

    expect(result?.managers).toHaveLength(1);
    expect(gatewayFetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.stringContaining('/cla-managers'), expect.anything());
  });
});

describe('OrgClaService.addInitialManager', () => {
  const request = { firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' };

  it('sends the person and the caller as actor to the first-manager route with the Self Serve M2M token', async () => {
    getEffectiveLfUsername.mockReturnValue('company-admin');
    mockAddManagerUpstream();

    await new OrgClaService().addInitialManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(generateM2MToken).toHaveBeenCalledTimes(1);
    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.stringMatching(/\/company\/company-uuid-1\/project\/a09410000182dD3AAI\/cla-manager\/initial$/),
      expect.objectContaining({
        method: 'POST',
        bearerToken: 'm2m-token',
        body: { firstName: 'Ada', lastName: 'Porter', userEmail: 'ada.porter@example.org', actorUsername: 'company-admin' },
      })
    );
  });

  it('keeps the manager-only add on the user token, with no actor and no M2M token', async () => {
    mockAddManagerUpstream();

    await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(generateM2MToken).not.toHaveBeenCalled();
    const options = gatewayFetch.mock.calls[1][2] as Record<string, unknown>;
    expect(gatewayFetch.mock.calls[1][1]).toMatch(/\/cla-manager$/);
    expect(options['bearerToken']).toBeUndefined();
    expect(options['body']).toEqual({ firstName: 'Ada', lastName: 'Porter', userEmail: 'ada.porter@example.org' });
  });

  it('returns the added row re-read from the roster', async () => {
    mockAddManagerUpstream(upstreamEntry(), upstreamManager({ lf_username: 'aporter', user_email: 'ada.porter@example.org' }));

    const manager = await new OrgClaService().addInitialManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(manager).toEqual(expect.objectContaining({ lfUsername: 'aporter', email: 'ada.porter@example.org' }));
  });

  it('relabels a 409 as has-managers, not as the person already being a manager', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockRejectedValueOnce(new MicroserviceError('refused', 409, 'UPSTREAM_ERROR', { errorBody: 'already has CLA managers' }));

    await expect(new OrgClaService().addInitialManager(req(), ORG_UID, 'signature-uuid-1', request)).rejects.toMatchObject({
      statusCode: 409,
      errorBody: { error: 'has-managers' },
    });
  });

  it('classifies other refusals the same way as the manager-only add', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockRejectedValueOnce(new MicroserviceError('refused', 400, 'UPSTREAM_ERROR', { errorBody: 'user has no LF Login account' }));

    await expect(new OrgClaService().addInitialManager(req(), ORG_UID, 'signature-uuid-1', request)).rejects.toMatchObject({
      statusCode: 400,
      errorBody: { error: 'no-lf-login' },
    });
  });

  it('refuses without calling upstream when the session has no LF username', async () => {
    getEffectiveLfUsername.mockReturnValueOnce('');

    await expect(new OrgClaService().addInitialManager(req(), ORG_UID, 'signature-uuid-1', request)).rejects.toMatchObject({
      statusCode: 400,
      code: 'ACTOR_IDENTITY_REQUIRED',
    });
    expect(gatewayFetch).not.toHaveBeenCalled();
    expect(generateM2MToken).not.toHaveBeenCalled();
  });
});

describe('OrgClaService.addManager', () => {
  const request = { firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' };

  it('sends camelCase and renames the address field, unlike its snake_case neighbours', async () => {
    mockAddManagerUpstream();

    await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.stringContaining('/company/company-uuid-1/project/a09410000182dD3AAI/cla-manager'),
      expect.objectContaining({ method: 'POST', body: { firstName: 'Ada', lastName: 'Porter', userEmail: 'ada.porter@example.org' } })
    );
  });

  it('keys the write on a covered project, not on the foundation', async () => {
    mockAddManagerUpstream();

    await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    const url = gatewayFetch.mock.calls[1][1] as string;
    expect(url).toContain('/project/a09410000182dD3AAI/');
    expect(url).not.toContain('a09410000182dD2AAI');
  });

  it('keys the write on the first covered project, matching the ACS pair', async () => {
    const reversed = upstreamEntry({
      projects: [
        { projectSFID: 'a09410000182dD4AAI', projectName: 'Driftwood' },
        { projectSFID: 'a09410000182dD3AAI', projectName: 'Cascade' },
      ],
    });
    mockAddManagerUpstream(reversed);

    await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(gatewayFetch.mock.calls[1][1]).toContain('/project/a09410000182dD4AAI/');
  });

  it('falls back to the foundation only when the agreement covers no project', async () => {
    mockAddManagerUpstream(upstreamEntry({ projects: [] }));

    await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(gatewayFetch.mock.calls[1][1]).toContain('/project/a09410000182dD2AAI/');
  });

  it('fails rather than compose an empty project segment when the row names no project at all', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ projects: [], foundationSFID: '' })));

    await expect(new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request)).rejects.toThrow(/missing its project id/);
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('returns a display payload when the roster re-read is empty, because the write already succeeded', async () => {
    gatewayFetch
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ signatureID: 'signature-uuid-1' })
      .mockResolvedValueOnce(upstreamList(upstreamEntry()))
      .mockResolvedValueOnce({ list: [] });

    const manager = await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(manager).toEqual({ lfUsername: '', name: 'Ada Porter', email: 'ada.porter@example.org' });
  });

  it('re-reads the roster when POST returns a Signature without a top-level lf_username', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    mockAddManagerUpstream();

    const manager = await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request);

    expect(manager).toEqual({ lfUsername: 'aporter', name: 'Ada Porter', email: 'ada.porter@example.org', addedOn: '2024-05-02T11:00:00Z' });
    expect(gatewayFetch).toHaveBeenNthCalledWith(4, expect.anything(), expect.stringContaining('/cla-managers'), expect.anything());
  });

  it('answers an agreement the organization does not hold as absent, without calling upstream', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().addManager(req(), ORG_UID, 'signature-other', request)).toBeNull();
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('refuses an unsigned agreement without calling the write endpoint', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const error = await new OrgClaService().addManager(req(), ORG_UID, 'signature-uuid-1', request).then(
      () => undefined,
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(MicroserviceError);
    expect((error as MicroserviceErrorType).statusCode).toBe(400);
    expect((error as MicroserviceErrorType).code).toBe('AGREEMENT_NOT_SIGNED');
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });
});

describe('OrgClaService.removeManager', () => {
  it('addresses the removal by LF username on a covered project', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await new OrgClaService().removeManager(req(), ORG_UID, 'signature-uuid-1', 'aporter');

    expect(gatewayFetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'https://gw.example.org/cla-service/v4/company/company-uuid-1/project/a09410000182dD3AAI/cla-manager/aporter',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('answers an agreement the organization does not hold as absent, without calling upstream', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'signature-this-org-signed' })));

    expect(await new OrgClaService().removeManager(req(), ORG_UID, 'signature-other', 'aporter')).toBe(false);
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('refuses an unsigned agreement without calling the write endpoint', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const error = await new OrgClaService().removeManager(req(), ORG_UID, 'signature-uuid-1', 'aporter').then(
      () => undefined,
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(MicroserviceError);
    expect((error as MicroserviceErrorType).statusCode).toBe(400);
    expect((error as MicroserviceErrorType).code).toBe('AGREEMENT_NOT_SIGNED');
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('fails rather than compose an empty project segment when the row names no project at all', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ projects: [], foundationSFID: '' })));

    await expect(new OrgClaService().removeManager(req(), ORG_UID, 'signature-uuid-1', 'aporter')).rejects.toThrow(/missing its project id/);
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Refusals — classified name only, refusal sentence never logged
// ---------------------------------------------------------------------------

const REFUSAL_SENTENCE = 'user jdelacroix does not have an LF Login account for company company-uuid-1 on project a09410000182dD3AAI';

function upstreamRefusal(status = 400, body: string = JSON.stringify({ Message: REFUSAL_SENTENCE })): MicroserviceErrorType {
  return new MicroserviceError(`Failed: ${status}`, status, 'UPSTREAM_ERROR', { operation: 'op', service: 'cla', errorBody: body });
}

function everythingLogged(error: unknown): string {
  const contextual = error instanceof MicroserviceError ? error.getLogContext() : {};
  return JSON.stringify({ contextual, serialized: customErrorSerializer(error), message: (error as Error)?.message });
}

describe.each([
  [
    'addManager',
    (service: InstanceType<typeof OrgClaService>) =>
      service.addManager(req(), ORG_UID, 'signature-uuid-1', { firstName: 'Ada', lastName: 'Porter', email: 'ada.porter@example.org' }),
  ],
  ['removeManager', (service: InstanceType<typeof OrgClaService>) => service.removeManager(req(), ORG_UID, 'signature-uuid-1', 'jdelacroix')],
] as const)('%s refusals', (_name, invoke) => {
  async function refusalFrom(status: number, body?: string): Promise<unknown> {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockRejectedValueOnce(upstreamRefusal(status, body));
    return invoke(new OrgClaService()).then(
      () => undefined,
      (error: unknown) => error
    );
  }

  it.each([
    ['no-lf-login', 400, JSON.stringify({ Message: REFUSAL_SENTENCE })],
    ['last-manager', 400, JSON.stringify({ Message: "Can't delete the only remaining CLA Manager for this CLA Group" })],
    ['not-authorized', 400, JSON.stringify({ Message: 'user aporter is not authorized for project a09410000182dD3AAI' })],
    ['already-manager', 409, ''],
    ['unknown', 400, JSON.stringify({ Message: 'the request could not be completed at this time' })],
  ] as const)('classifies the refusal as %s and carries only that name', async (expected, status, body) => {
    const error = (await refusalFrom(status, body)) as MicroserviceErrorType;

    expect(error).toBeInstanceOf(MicroserviceError);
    expect(error.errorBody).toEqual({ error: expected });
  });

  it('publishes no part of the refusal sentence to any log surface', async () => {
    const error = await refusalFrom(400);
    const logged = everythingLogged(error);

    expect(logged).not.toContain(REFUSAL_SENTENCE);
    expect(logged).not.toContain('jdelacroix');
    expect(logged).not.toContain('company-uuid-1');
    expect(logged).not.toContain('a09410000182dD3AAI');
    expect(logged).toContain('no-lf-login');
  });

  it('keeps the sentence out of the message the failure log line is built from', async () => {
    const error = (await refusalFrom(400)) as Error;

    expect(error.message).not.toContain(REFUSAL_SENTENCE);
    expect(error.message).toContain('no-lf-login');
  });

  it('asks the fetch helper to keep the body out of the log while still attaching it', async () => {
    if (_name === 'addManager') {
      mockAddManagerUpstream();
    } else {
      gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);
    }

    await invoke(new OrgClaService()).catch(() => undefined);

    expect(gatewayFetch).toHaveBeenNthCalledWith(2, expect.anything(), expect.anything(), expect.objectContaining({ redactResponseBodyFromLogs: true }));
  });

  it('leaves a transport failure alone rather than dressing it as a refusal', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockRejectedValueOnce(upstreamRefusal(504, ''));

    const error = (await invoke(new OrgClaService()).then(
      () => undefined,
      (caught: unknown) => caught
    )) as MicroserviceErrorType;

    expect(error.statusCode).toBe(504);
    expect(error.errorBody).toBeUndefined();
  });

  it('scrubs an unclassified 5xx body so the submitted name cannot reach the log', async () => {
    const leak = JSON.stringify({ Message: 'create failed for Ada Porter ada.porter@example.org' });
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockRejectedValueOnce(upstreamRefusal(502, leak));

    const error = (await invoke(new OrgClaService()).then(
      () => undefined,
      (caught: unknown) => caught
    )) as MicroserviceErrorType;
    const logged = everythingLogged(error);

    expect(error.statusCode).toBe(502);
    expect(error.errorBody).toBeUndefined();
    expect(logged).not.toContain('Ada Porter');
    expect(logged).not.toContain('ada.porter@example.org');
  });
});

function contributorPage(overrides: Partial<EasyClaCorporateContributorList> = {}): EasyClaCorporateContributorList {
  return {
    companySFID: ORG_UID,
    claGroupID: 'cla-group-uuid-1',
    resultCount: 1,
    totalCount: 1,
    nextKey: '',
    list: [contributor()],
    ...overrides,
  };
}

/**
 * Stages the two upstream calls one acknowledgments read makes: the organization's list (used to
 * resolve `(claGroupId, companyId)` and derive `canEdit`), then the contributors page.
 */
function stageAckRead(page: EasyClaCorporateContributorList = contributorPage(), entries: EasyClaCompanyClaGroup[] = [upstreamEntry()]): void {
  gatewayFetch.mockResolvedValueOnce(upstreamList(...entries)).mockResolvedValueOnce(page);
}

describe('OrgClaService.getContributorAcknowledgments — the upstream call', () => {
  it('addresses the producer by the org Salesforce id and passes the internal company id as a query parameter', async () => {
    stageAckRead();

    await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    const url = gatewayFetch.mock.calls.at(-1)?.[1] as string;
    expect(url).toContain(`/v4/company/external/${ORG_UID}/cla-group/cla-group-uuid-1/corporate-contributors`);
    expect(url).toContain('companyID=company-uuid-1');
    expect(url).not.toContain('/company/external/company-uuid-1/');
  });

  it('lists acknowledgments when the agreement covers neither a project nor a foundation', async () => {
    // The contributors URL does not take a project id. A held row with neither a project nor a
    // foundation Salesforce id is still addressable here; only the approval-list paths 502.
    stageAckRead(contributorPage(), [upstreamEntry({ projects: [], foundationSFID: '' })]);

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list).toHaveLength(1);
    const url = gatewayFetch.mock.calls.at(-1)?.[1] as string;
    expect(url).toContain('/corporate-contributors');
    expect(url).not.toContain('/signatures/project/');
  });

  it('carries the search term and page size to the producer as query parameters', async () => {
    stageAckRead();

    await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: 'ahmed', pageSize: 25, nextKey: 'cursor-xyz' });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.stringMatching(/searchTerm=ahmed/), expect.any(Object));
    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.stringMatching(/pageSize=25/), expect.any(Object));
    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.stringMatching(/nextKey=cursor-xyz/), expect.any(Object));
  });

  it('redacts the response body so contributor identity attributes cannot reach the logs', async () => {
    stageAckRead();

    await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBody: true }));
  });

  it("sends the target user's token upstream while impersonating", async () => {
    isImpersonating.mockReturnValue(true);
    stageAckRead();

    await new OrgClaService().getContributorAcknowledgments(req({ bearerToken: 'target-user-token' }), ORG_UID, 'signature-uuid-1', {
      search: '',
      pageSize: 50,
    });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ bearerToken: 'target-user-token' }));
  });
});

describe('OrgClaService.getContributorAcknowledgments — the answer shape', () => {
  it('returns null for a signature this organization does not hold', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'someone-elses-signature' })));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list).toBeNull();
    // Only the org list was called; the contributor endpoint was not reached for a signature
    // that does not belong to this org.
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('returns an empty uneditable page for an unsigned agreement, without calling the producer for one', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list).toEqual({ signatureId: 'signature-uuid-1', list: [], canEdit: false, resultCount: 0, totalCount: 0, nextKey: null });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('normalizes an empty nextKey to null so the client stops paging on it', async () => {
    stageAckRead(contributorPage({ nextKey: '' }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.nextKey).toBeNull();
  });

  it('keeps a non-empty nextKey verbatim so the client can request the next page', async () => {
    stageAckRead(contributorPage({ nextKey: 'cursor-page-2' }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.nextKey).toBe('cursor-page-2');
  });
});

describe('OrgClaService.getContributorAcknowledgments — the identity fallback', () => {
  // Parent story #1973 AC1 requires every acknowledged contributor to be visible. A row with any
  // one of LF Login / GitHub / GitLab / email / name populated must render, because the
  // corporate console shows every one of them today.
  it('never drops a row when LF Login is absent — a GitHub-only contributor survives', async () => {
    stageAckRead(contributorPage({ list: [contributor({ linux_foundation_id: '', github_id: 'gh-only', email: '' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list).toHaveLength(1);
    expect(list?.list[0]).toMatchObject({ lfLogin: undefined, githubUsername: 'gh-only' });
  });

  it('carries github_id and gitlab_id as usernames (logins), never as identifiers', async () => {
    // Producer swagger example is a stale numeric "123456"; the field carries the login. This
    // pins that the mapper preserves the login verbatim rather than any numeric normalization.
    stageAckRead(contributorPage({ list: [contributor({ github_id: 'gh-login', gitlab_id: 'gl-login' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]).toMatchObject({ githubUsername: 'gh-login', gitlabUsername: 'gl-login' });
  });

  it('falls through a blank signed date to the creation time, not the last modification', async () => {
    // Invalidation refreshes signatureModified. Using it as Acknowledged On would show the
    // invalidation instant for a row the producer recorded with no DocuSign date.
    stageAckRead(
      contributorPage({
        list: [
          contributor({
            name: 'Ada Lovelace',
            userDocusignDateSigned: '  ',
            timestamp: '2026-01-02T00:00:00Z',
            signatureModified: '2026-04-01T00:00:00Z',
          }),
        ],
      })
    );

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]).toMatchObject({ name: 'Ada Lovelace', signedOn: '2026-01-02T00:00:00Z' });
  });

  it('leaves signedOn empty when neither the DocuSign date nor the creation time is present', async () => {
    stageAckRead(
      contributorPage({
        list: [contributor({ userDocusignDateSigned: '  ', timestamp: '', signatureModified: '2026-04-01T00:00:00Z' })],
      })
    );

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.signedOn).toBeUndefined();
  });

  it('never reads the DocuSign name, which is not an identity on an acknowledgment', async () => {
    stageAckRead(contributorPage({ list: [contributor({ name: 'Ada Lovelace', userDocusignName: 'Someone Else' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.name).toBe('Ada Lovelace');
  });

  it('leaves the name empty when only a DocuSign name was recorded', async () => {
    stageAckRead(contributorPage({ list: [contributor({ name: '   ', userDocusignName: 'Ada Lovelace' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.name).toBeUndefined();
  });

  it('trims and drops empty attributes to undefined so the row renders an em-dash rather than an empty string', async () => {
    stageAckRead(
      contributorPage({
        list: [contributor({ linux_foundation_id: '   ', email: '', github_id: '', gitlab_id: '   ' })],
      })
    );

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    const row = list?.list[0];
    expect(row?.lfLogin).toBeUndefined();
    expect(row?.email).toBeUndefined();
    expect(row?.githubUsername).toBeUndefined();
    expect(row?.gitlabUsername).toBeUndefined();
  });

  // Every address the producer's approval-list validator accepts is relayed, so an approval entry
  // added for it can still be matched for removal on invalidation.
  it.each(['contributor@example.org', "o'brien@example.org", 'r&d@example.org', 'tag#1@example.org'])('keeps a valid email %s', async (email) => {
    stageAckRead(contributorPage({ list: [contributor({ email: `  ${email}  ` })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.email).toBe(email);
  });

  // A value carrying mailto query fields, extra recipients or percent escapes after the domain is
  // not a valid address, so it is dropped rather than relayed.
  it.each(['a@example.com?bcc=b@example.org', 'victim@example.com%0D%0ABcc:attacker@example.com', 'a@example.com,attacker@example.org'])(
    'drops an invalid email %s',
    async (email) => {
      stageAckRead(contributorPage({ list: [contributor({ email })] }));

      const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

      expect(list?.list).toHaveLength(1);
      expect(list?.list[0]?.email).toBeUndefined();
    }
  );
});

describe('OrgClaService.getContributorAcknowledgments — the CCLA version', () => {
  it('prefixes a bare version with `v`', async () => {
    stageAckRead(contributorPage({ list: [contributor({ signature_version: '2.1' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.cclaVersion).toBe('v2.1');
  });

  it('leaves an already-prefixed version unchanged so `v1` stays `v1` rather than becoming `vv1`', async () => {
    stageAckRead(contributorPage({ list: [contributor({ signature_version: 'v1' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.cclaVersion).toBe('v1');
  });

  it('passes an empty version through as an empty string', async () => {
    stageAckRead(contributorPage({ list: [contributor({ signature_version: '' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.cclaVersion).toBe('');
  });
});

describe('OrgClaService.getContributorAcknowledgments — Not Authorized', () => {
  async function mapped(overrides: Partial<EasyClaCorporateContributor>) {
    stageAckRead(contributorPage({ list: [contributor(overrides)] }));
    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });
    return list?.list[0];
  }

  it('marks an approval-list removal Not Authorized, with the criteria the producer names', async () => {
    const row = await mapped({ signatureApproved: false, invalidationReason: 'approved list removal (Email Domain Criteria)' });

    expect(row).toMatchObject({ removedFromApprovalList: true, removedCriteria: 'Email Domain Criteria' });
  });

  it('marks an approval-list removal without criteria Not Authorized', async () => {
    const row = await mapped({ signatureApproved: false, invalidationReason: 'approved list removal' });

    expect(row?.removedFromApprovalList).toBe(true);
    expect(row?.removedCriteria).toBeUndefined();
  });

  it('reads the removal from the note on a record that predates the invalidation reason', async () => {
    const row = await mapped({
      signatureApproved: false,
      note: 'Signature invalidated (approved set to false) by cla-manager due to GitHub Org Criteria  removal',
    });

    expect(row).toMatchObject({ removedFromApprovalList: true, removedCriteria: 'GitHub Org Criteria' });
  });

  it('reads only the latest invalidation in an accumulated note', async () => {
    const row = await mapped({
      signatureApproved: false,
      note:
        'Signature invalidated (approved set to false) by cla-manager due to Email Domain Criteria  removal ' +
        'Signature invalidated (approved set to false) by cla-manager for contributor ',
    });

    expect(row?.removedFromApprovalList).toBe(false);
  });

  it.each([
    ['repeated clauses', `Signature invalidated (approved set to false) by cla-manager${' due to x'.repeat(2000)}`],
    ['a long whitespace run', `Signature invalidated (approved set to false) by cla-manager due to x${' '.repeat(10000)}x`],
  ])('rejects a long legacy note with %s promptly', async (_label, note) => {
    const started = performance.now();
    const row = await mapped({ signatureApproved: false, note });

    expect(row?.removedFromApprovalList).toBe(false);
    expect(performance.now() - started).toBeLessThan(250);
  });

  it.each([
    ['a manager invalidation reason', { invalidationReason: 'left the company' }],
    ['a CLA Group deletion note', { note: 'Signature invalidated (approved set to false) by pcc-admin due to CLA Group/Project: p-1 deletion' }],
    ['a manual invalidation note', { note: 'Signature invalidated (approved set to false) by cla-manager for contributor ' }],
    ['no evidence at all', {}],
  ])('does not mark %s Not Authorized', async (_label, overrides) => {
    const row = await mapped({ signatureApproved: false, ...overrides });

    expect(row?.removedFromApprovalList).toBe(false);
  });

  it('keeps a manager invalidation reason Invalidated even when a later removal note is present', async () => {
    const row = await mapped({
      signatureApproved: false,
      invalidationReason: 'left the company',
      note: 'Signature invalidated (approved set to false) by cla-manager due to Email Criteria  removal',
    });

    expect(row?.removedFromApprovalList).toBe(false);
    expect(row?.removedCriteria).toBeUndefined();
  });

  it('reads a Not Authorized row that a manager then invalidated as Invalidated, with the new stamps', async () => {
    const row = await mapped({
      signatureApproved: false,
      invalidatedAt: '2026-10-06T12:00:00Z',
      invalidatedBy: 'cla-manager',
      note: 'Signature invalidated (approved set to false) by cla-manager for contributor ',
    });

    expect(row).toMatchObject({
      approved: false,
      removedFromApprovalList: false,
      invalidatedAt: '2026-10-06T12:00:00Z',
      invalidatedBy: 'cla-manager',
    });
    expect(row?.invalidationReason).toBeUndefined();
    expect(row?.removedCriteria).toBeUndefined();
  });

  it('never marks an approved row Not Authorized', async () => {
    const row = await mapped({ signatureApproved: true, invalidationReason: 'approved list removal (Email Domain Criteria)' });

    expect(row?.removedFromApprovalList).toBe(false);
  });
});

describe('OrgClaService.getContributorAcknowledgments — invalidator display', () => {
  const audience = 'https://gw.example.org';
  const salesforceId = '003000000000001AAA';

  beforeEach(() => {
    process.env['API_GW_AUDIENCE'] = audience;
  });

  afterEach(() => {
    delete process.env['API_GW_AUDIENCE'];
  });

  function userListUrl(username: string): string {
    return `${audience}/user-service/v1/users?${new URLSearchParams({ username, pageSize: '2', offset: '0' })}`;
  }

  async function readWith(overrides: Partial<EasyClaCorporateContributor>, directory: unknown[]) {
    stageAckRead(contributorPage({ list: [contributor({ signatureApproved: false, invalidatedBy: 'cla-manager', ...overrides })] }));
    for (const body of directory) gatewayFetch.mockResolvedValueOnce(body);
    return new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });
  }

  it('shows the directory name and keeps the stamped username', async () => {
    const list = await readWith({}, [{ Data: [{ ID: salesforceId, Username: 'cla-manager', Name: 'Casey Nguyen' }], Metadata: { TotalSize: 1 } }]);

    expect(list?.list[0]).toMatchObject({ invalidatedBy: 'cla-manager', invalidatedByDisplay: 'Casey Nguyen' });
    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      userListUrl('cla-manager'),
      expect.objectContaining({ operation: 'org_cla_resolve_invalidator', redactResponseBody: true })
    );
    expect(gatewayFetch.mock.calls.some((call) => String(call[1]).includes(`/users/${salesforceId}`))).toBe(false);
  });

  it('uses first and last name when the full name is blank', async () => {
    const list = await readWith({}, [
      {
        Data: [{ ID: salesforceId, Username: 'cla-manager', Name: '  ', FirstName: 'Casey', LastName: 'Nguyen' }],
        Metadata: { TotalSize: 1 },
      },
    ]);

    expect(list?.list[0]?.invalidatedByDisplay).toBe('Casey Nguyen');
  });

  it('uses the primary verified email when no name is present, and ignores the others', async () => {
    const list = await readWith({}, [
      {
        Data: [
          {
            ID: salesforceId,
            Username: 'cla-manager',
            Emails: [
              { EmailAddress: 'other@example.org', IsPrimary: false, IsVerified: true, Active: true, IsDeleted: false },
              { EmailAddress: 'unverified@example.org', IsPrimary: true, IsVerified: false, Active: true, IsDeleted: false },
              { EmailAddress: 'manager@example.org', IsPrimary: true, IsVerified: true, Active: true, IsDeleted: false },
            ],
          },
        ],
        Metadata: { TotalSize: 1 },
      },
    ]);

    expect(list?.list[0]?.invalidatedByDisplay).toBe('manager@example.org');
  });

  it('reads the profile when the list row has no name or email', async () => {
    const list = await readWith({}, [
      { Data: [{ ID: salesforceId, Username: 'cla-manager' }], Metadata: { TotalSize: 1 } },
      { ID: salesforceId, Username: 'cla-manager', Name: 'Casey Nguyen' },
    ]);

    expect(list?.list[0]?.invalidatedByDisplay).toBe('Casey Nguyen');
    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      `${audience}/user-service/v1/users/${salesforceId}`,
      expect.objectContaining({ redactResponseBody: true })
    );
  });

  it('looks up a repeated username once', async () => {
    stageAckRead(
      contributorPage({
        list: [
          contributor({ signatureID: 'ecla-sig-1', signatureApproved: false, invalidatedBy: 'cla-manager' }),
          contributor({ signatureID: 'ecla-sig-2', signatureApproved: false, invalidatedBy: 'cla-manager' }),
        ],
      })
    );
    gatewayFetch.mockResolvedValueOnce({
      Data: [{ ID: salesforceId, Username: 'cla-manager', Name: 'Casey Nguyen' }],
      Metadata: { TotalSize: 1 },
    });

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list.map((row) => row.invalidatedByDisplay)).toEqual(['Casey Nguyen', 'Casey Nguyen']);
    expect(gatewayFetch.mock.calls.filter((call) => String(call[1]).includes('/user-service/')).length).toBe(1);
  });

  it('ignores a profile whose username is a different person', async () => {
    const list = await readWith({}, [
      { Data: [{ ID: salesforceId, Username: 'cla-manager' }], Metadata: { TotalSize: 1 } },
      { ID: salesforceId, Username: 'someone-else', Name: 'Casey Nguyen' },
    ]);

    expect(list?.list[0]?.invalidatedByDisplay).toBeUndefined();
  });

  it('leaves the username when the directory match is ambiguous', async () => {
    const list = await readWith({}, [
      {
        Data: [
          { Username: 'cla-manager', Name: 'Casey Nguyen' },
          { Username: 'other-manager', Name: 'Other Person' },
        ],
        Metadata: { TotalSize: 2 },
      },
    ]);

    expect(list?.list[0]?.invalidatedBy).toBe('cla-manager');
    expect(list?.list[0]?.invalidatedByDisplay).toBeUndefined();
  });

  it('still returns the page when the directory lookup fails', async () => {
    stageAckRead(contributorPage({ list: [contributor({ signatureApproved: false, invalidatedBy: 'cla-manager' })] }));
    gatewayFetch.mockRejectedValueOnce(new Error('directory down'));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list).toHaveLength(1);
    expect(list?.list[0]?.invalidatedBy).toBe('cla-manager');
    expect(list?.list[0]?.invalidatedByDisplay).toBeUndefined();
  });

  it("sends the target user's token to both directory reads while impersonating", async () => {
    isImpersonating.mockReturnValue(true);
    stageAckRead(contributorPage({ list: [contributor({ signatureApproved: false, invalidatedBy: 'cla-manager' })] }));
    gatewayFetch
      .mockResolvedValueOnce({ Data: [{ ID: salesforceId, Username: 'cla-manager' }], Metadata: { TotalSize: 1 } })
      .mockResolvedValueOnce({ ID: salesforceId, Username: 'cla-manager', Name: 'Casey Nguyen' });

    const list = await new OrgClaService().getContributorAcknowledgments(req({ bearerToken: 'target-user-token' }), ORG_UID, 'signature-uuid-1', {
      search: '',
      pageSize: 50,
    });

    expect(list?.list[0]?.invalidatedByDisplay).toBe('Casey Nguyen');
    const directoryCalls = gatewayFetch.mock.calls.filter((call) => String(call[1]).includes('/user-service/'));
    expect(directoryCalls).toHaveLength(2);
    for (const call of directoryCalls) {
      expect(call[2]).toMatchObject({ bearerToken: 'target-user-token' });
    }
  });

  it('returns the page with usernames when the directory does not answer within the budget', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      stageAckRead(contributorPage({ list: [contributor({ signatureApproved: false, invalidatedBy: 'cla-manager' })] }));
      gatewayFetch.mockReturnValueOnce(new Promise(() => undefined));

      const pending = new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });
      await vi.advanceTimersByTimeAsync(3_000);
      const list = await pending;

      expect(list?.list[0]?.invalidatedBy).toBe('cla-manager');
      expect(list?.list[0]?.invalidatedByDisplay).toBeUndefined();
      expect(loggerWarning).toHaveBeenCalledWith(
        expect.anything(),
        'org_cla_resolve_invalidator',
        'invalidator display lookup ran out of time',
        expect.objectContaining({ budget_ms: 3_000, resolved: 0, looked_up: 1 })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not show an email whose deleted flag is missing', async () => {
    const list = await readWith({}, [
      {
        Data: [
          { ID: salesforceId, Username: 'cla-manager', Emails: [{ EmailAddress: 'manager@example.org', IsPrimary: true, IsVerified: true, Active: true }] },
        ],
        Metadata: { TotalSize: 1 },
      },
    ]);

    expect(list?.list[0]?.invalidatedByDisplay).toBeUndefined();
  });

  it('does not reach for the directory when no row carries a username', async () => {
    delete process.env['API_GW_AUDIENCE'];
    stageAckRead(contributorPage({ list: [contributor()] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list[0]?.invalidatedByDisplay).toBeUndefined();
    expect(gatewayFetch.mock.calls.some((call) => String(call[1]).includes('/user-service/'))).toBe(false);
    expect(loggerWarning).not.toHaveBeenCalledWith(expect.anything(), 'org_cla_resolve_invalidator', expect.any(String), expect.anything());
  });
});

describe('OrgClaService.getContributorAcknowledgments — malformed producer rows', () => {
  it.each([
    ['null beside a non-zero row count', null],
    ['omitted', undefined],
    ['an empty string', ''],
  ])('rejects a contributor page whose list is %s rather than showing an empty agreement', async (_label, list) => {
    stageAckRead({ ...contributorPage(), list } as EasyClaCorporateContributorList);

    await expect(new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 })).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  // The producer's real empty page: its v2 handler copies the result with `copier.Copy`, which
  // turns an empty slice into nil, so the wire body is `list: null` with zero counts.
  it('reads the producer’s null list with a zero row count as an empty page', async () => {
    stageAckRead(contributorPage({ list: null, resultCount: 0, totalCount: 0 }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list).toMatchObject({ list: [], resultCount: 0, totalCount: 0, nextKey: null });
  });

  it('keeps an empty array as an empty page', async () => {
    stageAckRead(contributorPage({ list: [], resultCount: 0, totalCount: 0 }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list).toEqual([]);
  });

  // The shared interface types `signatureId` as required; a producer row without one cannot be
  // invalidated and, if two absent-id rows were kept, they would collide on Angular's `@for`
  // tracking key and throw NG0955, killing the whole tab.
  it('drops a producer row that arrives without a per-ack signature id, rather than emitting an empty string that collides on `@for` tracking', async () => {
    stageAckRead(contributorPage({ list: [contributor({ signatureID: '' }), contributor({ signatureID: 'ecla-sig-2' })] }));

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.list).toHaveLength(1);
    expect(list?.list[0]?.signatureId).toBe('ecla-sig-2');
  });

  it('walks the roster to decide `canEdit`, mirroring the sibling approval-list posture', async () => {
    getEffectiveLfUsername.mockReturnValue('aporter');
    stageAckRead(contributorPage(), [upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })]);

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.canEdit).toBe(true);
  });

  it('withholds `canEdit` from an org viewer who is not a CLA manager on the agreement', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    stageAckRead(contributorPage(), [upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })]);

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.canEdit).toBe(false);
  });

  it('withholds `canEdit` when the producer sent no roster at all, matching the invalidate write', async () => {
    getEffectiveLfUsername.mockReturnValue('aporter');
    stageAckRead(contributorPage(), [upstreamEntry({ claManagers: undefined })]);

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    expect(list?.canEdit).toBe(false);
  });

  it('carries no manager identity or username into the acknowledgment response', async () => {
    stageAckRead();

    const list = await new OrgClaService().getContributorAcknowledgments(req(), ORG_UID, 'signature-uuid-1', { search: '', pageSize: 50 });

    // The roster is what `canEdit` is computed from; computing the flag must not be what puts the
    // identities back on the wire. Same rule the approval-list read pins.
    const serialized = JSON.stringify(list);
    expect(serialized).not.toContain('aporter');
    expect(serialized).not.toContain('user-uuid-1');
  });
});

/**
 * Contributor Acknowledgments — invalidate (#2807).
 *
 * The write's gates in service-layer order: the agreement must be on this organization's list,
 * it must be signed, the caller must be on its CLA-manager roster, and the acknowledgment id must
 * be on the company's roster for this CLA Group. Only then does the producer call fire.
 *
 * Route-level guards (`blockDuringImpersonation` before `requireOrgLensAccess`) are asserted in
 * `org-clas.route.spec.ts` — they are invisible from here, because this layer is handed a request
 * that has already passed them.
 */
function stageInvalidate(
  pages: EasyClaCorporateContributorList[] = [contributorPage({ list: [contributor({ signatureID: 'ecla-sig-1' })] })],
  entries: EasyClaCompanyClaGroup[] = [upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })],
  producerResult: unknown = { signature_id: 'ecla-sig-1', cla_group_id: 'cla-group-uuid-1', company_id: 'company-uuid-1', user_id: 'user-uuid-9' }
): void {
  gatewayFetch.mockResolvedValueOnce(upstreamList(...entries));
  for (const page of pages) gatewayFetch.mockResolvedValueOnce(page);
  gatewayFetch.mockResolvedValueOnce(producerResult);
}

describe('OrgClaService.invalidateAcknowledgment — the gates', () => {
  beforeEach(() => {
    // `vi.clearAllMocks()` above clears recorded calls but not a queued `mockResolvedValueOnce`,
    // and a refusal case leaves its unused producer response in that queue. Reset the queue so a
    // gate test cannot hand its leftover to the next case's organization-list call.
    gatewayFetch.mockReset();
  });

  it('refuses a signature this organization does not hold, without reaching the producer', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'someone-elses-signature' })));

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'not-found' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('refuses an unsigned agreement, which has no acknowledgments to invalidate', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'not-signed' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  /**
   * The CLA-manager roster gate. An org viewer can load this page — `requireOrgLensAccess` proves
   * only that they may view as the organization — and the producer's own rule is membership of
   * the CCLA's ACL, matched on LF username. So a viewer who is not on that roster must be refused
   * here, before the producer is asked to invalidate a contributor's legal coverage.
   */
  it('refuses a caller who is not a CLA manager on the agreement', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })));

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'forbidden' });
    // The roster refusal is what stopped it: neither the id verify nor the producer was reached.
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('refuses when the producer sent no roster at all, without calling the producer', async () => {
    stageInvalidate(undefined, [upstreamEntry({ claManagers: undefined })]);

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'forbidden' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('does not fail open on an empty roster, which is a real answer rather than a missing one', async () => {
    getEffectiveLfUsername.mockReturnValue('someone-else');
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: [] })));

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'forbidden' });
  });
});

/**
 * The ownership verify, at the grain the producer acts at.
 *
 * The producer's endpoint is keyed on the CLA Group with no CCLA id in the path, so the blast
 * radius of this write is company × CLA Group. The verify checks exactly that grain — narrowing
 * it to the CCLA named on `:signatureId` would refuse writes the producer allows.
 */
describe('OrgClaService.invalidateAcknowledgment — the ownership verify', () => {
  beforeEach(() => {
    // `vi.clearAllMocks()` above clears recorded calls but not a queued `mockResolvedValueOnce`,
    // and a refusal case leaves its unused producer response in that queue. Reset the queue so a
    // gate test cannot hand its leftover to the next case's organization-list call.
    gatewayFetch.mockReset();
  });

  it('refuses an acknowledgment id that is not on this company CLA Group', async () => {
    stageInvalidate([contributorPage({ list: [contributor({ signatureID: 'a-different-ack' })], nextKey: '' })]);

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    // not-found rather than forbidden: the id may be a real acknowledgment on another agreement,
    // and naming it would confirm its existence to a caller who cannot see it.
    expect(result).toEqual({ outcome: 'not-found' });
    // The organization list and one verify page — the producer's invalidate was never called.
    expect(gatewayFetch).toHaveBeenCalledTimes(2);
  });

  it('accepts an id found on a later page, following the producer cursor', async () => {
    stageInvalidate([
      contributorPage({ list: [contributor({ signatureID: 'ecla-sig-other' })], nextKey: 'cursor-page-2' }),
      contributorPage({ list: [contributor({ signatureID: 'ecla-sig-1' })], nextKey: '' }),
    ]);

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toMatchObject({ outcome: 'invalidated' });
  });

  /**
   * Fails CLOSED at the page cap.
   *
   * A producer handing back a non-null cursor forever is the only way to reach this, and the
   * answer must be to refuse the write rather than forward an id nothing has verified. The mock
   * below never runs out of pages, so the loop exits only because the cap stops it.
   */
  it('refuses the write when the verify hits its page cap, rather than forwarding an unverified id', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })));
    gatewayFetch.mockResolvedValue(contributorPage({ list: [contributor({ signatureID: 'never-the-one' })], nextKey: 'always-another-page' }));

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'not-found' });
    // One organization list plus exactly the capped number of verify pages, and no producer call
    // past them. A cap that failed open would show one more call than this.
    expect(gatewayFetch).toHaveBeenCalledTimes(101);
  });

  it('refuses a blank acknowledgment id without asking the producer to page for it', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })));

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', '   ', {});

    expect(result).toEqual({ outcome: 'not-found' });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });
});

describe('OrgClaService.invalidateAcknowledgment — the producer call', () => {
  beforeEach(() => {
    // `vi.clearAllMocks()` above clears recorded calls but not a queued `mockResolvedValueOnce`,
    // and a refusal case leaves its unused producer response in that queue. Reset the queue so a
    // gate test cannot hand its leftover to the next case's organization-list call.
    gatewayFetch.mockReset();
  });

  it('PUTs the producer endpoint keyed on the resolved CLA Group and the acknowledgment id', async () => {
    stageInvalidate();

    await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    // PUT, not POST: the producer declares this operation as `put`. The CCLA signature id on the
    // BFF route appears nowhere in the upstream path — the producer keys on the CLA Group.
    expect(gatewayFetch).toHaveBeenLastCalledWith(
      expect.anything(),
      'https://gw.example.org/cla-service/v4/cla-group/cla-group-uuid-1/ecla/ecla-sig-1/invalidate',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('forwards the reason and trimmed note as the producer names them', async () => {
    stageInvalidate();

    await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {
      reason: 'should-be-corporate',
      note: '  moved to the corporate agreement  ',
    });

    expect(gatewayFetch).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      expect.objectContaining({ body: { reason: 'should-be-corporate', note: 'moved to the corporate agreement' } })
    );
  });

  it('answers conflict when the producer refuses an acknowledgment already invalidated or changed meanwhile', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })));
    gatewayFetch.mockResolvedValueOnce(contributorPage({ list: [contributor({ signatureID: 'ecla-sig-1' })] }));
    gatewayFetch.mockRejectedValueOnce(
      new MicroserviceError('Failed to invalidate the acknowledgment: 409 Conflict', 409, 'UPSTREAM_ERROR', { service: 'cla_service' })
    );

    expect(await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {})).toEqual({ outcome: 'conflict' });
  });

  it('rethrows any other producer failure', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ claManagers: [{ userID: 'u1', lfUsername: 'aporter' }] })));
    gatewayFetch.mockResolvedValueOnce(contributorPage({ list: [contributor({ signatureID: 'ecla-sig-1' })] }));
    gatewayFetch.mockRejectedValueOnce(
      new MicroserviceError('Failed to invalidate the acknowledgment: 500', 500, 'UPSTREAM_ERROR', { service: 'cla_service' })
    );

    await expect(new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {})).rejects.toMatchObject({ statusCode: 500 });
  });

  it('omits a blank note rather than storing an empty reason string on the signature', async () => {
    stageInvalidate();

    await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', { note: '   ' });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ body: {} }));
  });

  /**
   * No `bearerToken` override, unlike every read on this router.
   *
   * The reads forward the impersonated token deliberately so a support engineer sees what the
   * target sees. A write must not: the producer stamps the token's identity on the signature as
   * `invalidatedBy`. The route blocks impersonation outright, and this is the second line.
   */
  it('never forwards an impersonated token on the write', async () => {
    isImpersonating.mockReturnValue(true);
    stageInvalidate();

    await new OrgClaService().invalidateAcknowledgment(req({ bearerToken: 'target-user-token' }), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.not.objectContaining({ bearerToken: expect.anything() }));
  });

  it('redacts the response body, which echoes the invalidated contributor’s user id', async () => {
    stageInvalidate();

    await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBody: true }));
  });

  it('raises a 502 when the producer answers with no body, rather than reporting a write that may not have happened', async () => {
    stageInvalidate(undefined, undefined, null);

    await expect(new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {})).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });
});

describe('OrgClaService.invalidateAcknowledgment — the receipt', () => {
  beforeEach(() => {
    // `vi.clearAllMocks()` above clears recorded calls but not a queued `mockResolvedValueOnce`,
    // and a refusal case leaves its unused producer response in that queue. Reset the queue so a
    // gate test cannot hand its leftover to the next case's organization-list call.
    gatewayFetch.mockReset();
  });

  /**
   * The producer's identity triple stops at the BFF.
   *
   * The list mapper already holds this boundary — the row deliberately does not carry the CLA
   * Group id, the internal company id, or the project SFID — and a receipt that echoed them
   * would ship the same ids to the same browser through a different door.
   */
  it('returns only the acknowledgment id, keeping the producer’s internal ids off the wire', async () => {
    stageInvalidate();

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'invalidated', result: { signatureId: 'ecla-sig-1' } });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('company-uuid-1');
    expect(serialized).not.toContain('cla-group-uuid-1');
    expect(serialized).not.toContain('user-uuid-9');
  });

  it('falls back to the requested id when the producer echoes none', async () => {
    stageInvalidate(undefined, undefined, { signature_id: '   ' });

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {});

    expect(result).toEqual({ outcome: 'invalidated', result: { signatureId: 'ecla-sig-1' } });
  });

  it('accepts an acknowledgment id the producer spells with different case or hyphens', async () => {
    const acknowledgmentId = '11111111-1111-4111-8111-111111111111';
    stageInvalidate([contributorPage({ list: [contributor({ signatureID: acknowledgmentId })] })], undefined, {
      signature_id: acknowledgmentId.toUpperCase(),
      cla_group_id: 'cla-group-uuid-1',
      company_id: 'company-uuid-1',
      user_id: 'user-uuid-9',
    });

    const result = await new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', acknowledgmentId.replaceAll('-', ''), {});

    expect(result).toEqual({ outcome: 'invalidated', result: { signatureId: acknowledgmentId.toUpperCase() } });
  });

  it('raises a 502 when the producer echoes a different acknowledgment id', async () => {
    stageInvalidate(undefined, undefined, { signature_id: 'ecla-sig-other' });

    await expect(new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {})).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  it('raises a 502 when the producer body is not an object', async () => {
    stageInvalidate(undefined, undefined, 'ok');

    await expect(new OrgClaService().invalidateAcknowledgment(req(), ORG_UID, 'signature-uuid-1', 'ecla-sig-1', {})).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });
});

/**
 * Activity Log (#1987).
 *
 * The read's gates in service-layer order: the agreement must be on this organization's list
 * (`resolveClaGroupContext` — same helper the sibling reads use), it must be signed (otherwise
 * the log is empty), and then one producer page is fetched by `(companyID, projectSFID)`.
 *
 * Route-level guards (`requireOrgLensAccess` only — no `blockDuringImpersonation`, no CLA-manager
 * check) are asserted in `org-clas.route.spec.ts`.
 */
function eventRow(overrides: Partial<EasyClaEvent> = {}): EasyClaEvent {
  return {
    EventID: 'event-uuid-1',
    EventType: 'corporate.signature.signed',
    UserName: 'Ada Porter',
    LfUsername: 'aporter',
    EventTime: '2026-01-15T09:20:00Z',
    EventTimeEpoch: 1737024000,
    EventSummary: 'aporter signed a corporate CLA for Nimbus Foundation CLA',
    EventCLAGroupID: 'cla-group-uuid-1',
    EventCompanyID: 'company-uuid-1',
    EventCompanySFID: ORG_UID,
    ...overrides,
  };
}

function eventPage(overrides: Partial<EasyClaEventList> = {}): EasyClaEventList {
  return {
    NextKey: '',
    ResultCount: 1,
    Events: [eventRow()],
    ...overrides,
  };
}

/**
 * Stages the two upstream calls one activity log read makes: the organization's list (used to
 * resolve `(claGroupId, companyId, projectSfid)`) and then the events page.
 */
function stageActivityLog(page: EasyClaEventList = eventPage(), entries: EasyClaCompanyClaGroup[] = [upstreamEntry()]): void {
  gatewayFetch.mockResolvedValueOnce(upstreamList(...entries)).mockResolvedValueOnce(page);
}

describe('OrgClaService.getActivityLog — the upstream call', () => {
  it('addresses the producer by the internal company id and the resolved project SFID', async () => {
    stageActivityLog();

    await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    const url = gatewayFetch.mock.calls.at(-1)?.[1] as string;
    expect(url).toContain('/v4/company/company-uuid-1/project/a09410000182dD3AAI/events');
  });

  it('falls back to the foundation SFID when the agreement covers no project (a foundation-level CLA Group)', async () => {
    // `resolveClaGroupContext`'s `projectSfid` is filled from the pair's project SFID for a
    // project-scoped group, or the foundation SFID for a foundation-level one. The producer's
    // `GetClaGroupIDForProject` accepts either.
    stageActivityLog(undefined, [upstreamEntry({ projects: [] })]);

    await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    const url = gatewayFetch.mock.calls.at(-1)?.[1] as string;
    expect(url).toContain('/v4/company/company-uuid-1/project/a09410000182dD2AAI/events');
  });

  it('refuses a signed agreement with neither a project nor a foundation id, without calling the events endpoint', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ projects: [], foundationSFID: '   ' })));

    await expect(new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 })).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_RESPONSE',
      statusCode: 502,
    });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('carries the page size and next-key cursor to the producer as query parameters', async () => {
    stageActivityLog();

    await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 25, nextKey: 'cursor-xyz' });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.stringMatching(/pageSize=25/), expect.any(Object));
    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.stringMatching(/nextKey=cursor-xyz/), expect.any(Object));
  });

  it('never forwards returnAllEvents — the flag only raises the page limit on the same partition', async () => {
    stageActivityLog();

    await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    const url = gatewayFetch.mock.calls.at(-1)?.[1] as string;
    expect(url).not.toContain('returnAllEvents');
    expect(url).not.toContain('all=');
  });

  it('redacts the response body so actor names and timestamps cannot reach the logs', async () => {
    stageActivityLog();

    await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ redactResponseBody: true }));
  });

  it("sends the target user's token upstream while impersonating", async () => {
    isImpersonating.mockReturnValue(true);
    stageActivityLog();

    await new OrgClaService().getActivityLog(req({ bearerToken: 'target-user-token' }), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(gatewayFetch).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), expect.objectContaining({ bearerToken: 'target-user-token' }));
  });
});

describe('OrgClaService.getActivityLog — the answer shape', () => {
  it('returns null for a signature this organization does not hold', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signatureID: 'someone-elses-signature' })));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page).toBeNull();
    // Only the org list was called; the events endpoint was not reached for a signature that
    // does not belong to this org.
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('returns an empty page for an unsigned agreement, without calling the producer for one', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry({ signed: false })));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page).toEqual({ signatureId: 'signature-uuid-1', list: [], resultCount: 0, nextKey: null });
    expect(gatewayFetch).toHaveBeenCalledTimes(1);
  });

  it('does not surface `canEdit` on the envelope — the read is a broader grant than the write tabs', async () => {
    stageActivityLog();

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    // Explicitly asserted rather than left to `toEqual` above, because the sibling acknowledgment
    // envelope DOES carry `canEdit` and re-copying that pattern from muscle memory is exactly
    // what this test is here to catch.
    expect(page).not.toHaveProperty('canEdit');
  });

  it('normalizes an empty nextKey to null so the client stops paging on it', async () => {
    stageActivityLog(eventPage({ NextKey: '' }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.nextKey).toBeNull();
  });

  it('keeps a non-empty nextKey verbatim so the client can request the next page', async () => {
    stageActivityLog(eventPage({ NextKey: 'cursor-page-2' }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.nextKey).toBe('cursor-page-2');
  });
});

describe('OrgClaService.getActivityLog — the row mapper', () => {
  it('projects the producer event onto the shared entry, preserving summary and actor', async () => {
    stageActivityLog(eventPage({ Events: [eventRow()] }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list).toHaveLength(1);
    expect(page?.list[0]).toEqual({
      id: 'event-uuid-1',
      when: '2026-01-15T09:20:00Z',
      actor: 'Ada Porter',
      summary: 'aporter signed a corporate CLA for Nimbus Foundation CLA',
    });
  });

  it('falls back to LfUsername when the producer sent no UserName', async () => {
    stageActivityLog(eventPage({ Events: [eventRow({ UserName: '   ', LfUsername: 'aporter' })] }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list[0]?.actor).toBe('aporter');
  });

  it('leaves actor null when the producer sent neither UserName nor LfUsername — the render site substitutes an em-dash', async () => {
    stageActivityLog(eventPage({ Events: [eventRow({ UserName: '', LfUsername: '' })] }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list[0]?.actor).toBeNull();
  });

  it('leaves summary empty when EventSummary is missing — EventData is not copied onto the row', async () => {
    stageActivityLog(eventPage({ Events: [eventRow({ EventSummary: '   ', EventData: 'legacy audit sentence with a request id' })] }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list[0]?.summary).toBe('');
  });

  // The historical "with project SFID" bug (easycla#5199) rendered a project name in a slot the
  // sentence labels as a SFID. The tab must render the summary as opaque text — never parse it —
  // so this row simply survives untouched.
  it('passes historical "with project SFID <name>" summaries through unchanged', async () => {
    const legacySummary = 'aporter signed a CCLA with project SFID Cascade';
    stageActivityLog(eventPage({ Events: [eventRow({ EventSummary: legacySummary })] }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list[0]?.summary).toBe(legacySummary);
  });

  it('drops a row without an EventID — an id-less row cannot be addressed and would collide on @for tracking', async () => {
    stageActivityLog(eventPage({ Events: [eventRow({ EventID: '' }), eventRow({ EventID: 'keeper' })] }));

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list).toHaveLength(1);
    expect(page?.list[0]?.id).toBe('keeper');
  });

  it('keeps a row of every event type, including one the producer added after this tab shipped', async () => {
    stageActivityLog(
      eventPage({
        Events: [
          eventRow({ EventID: 'a', EventType: 'corporate.signature.signed' }),
          eventRow({ EventID: 'b', EventType: 'cla_manager.added' }),
          eventRow({ EventID: 'c', EventType: 'cla_manager.approval_list_updated' }),
          eventRow({ EventID: 'd', EventType: 'employee.signature.created' }),
          eventRow({ EventID: 'e', EventType: 'SomeBrandNewEventType' }),
          eventRow({ EventID: 'f', EventType: 'CCLASigned' }),
        ],
      })
    );

    const page = await new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 });

    expect(page?.list.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
});

describe('OrgClaService.getActivityLog — malformed producer bodies', () => {
  it('raises a 502 when the producer returns no body', async () => {
    gatewayFetch.mockResolvedValueOnce(upstreamList(upstreamEntry())).mockResolvedValueOnce(null);

    await expect(new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 })).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });

  it('raises a 502 when the producer omits the Events array — a missing set is malformed, not empty', async () => {
    // Truthiness would render as "no activity yet"; this pins that the mapper refuses the shape
    // instead. Same rule as the sibling acknowledgments and organization-list reads.
    stageActivityLog({ NextKey: '', ResultCount: 0 } as EasyClaEventList);

    await expect(new OrgClaService().getActivityLog(req(), ORG_UID, 'signature-uuid-1', { pageSize: 50 })).rejects.toMatchObject({
      statusCode: 502,
      code: 'UPSTREAM_INVALID_RESPONSE',
    });
  });
});

describe('OrgClaService — CLA manager designee (#2780)', () => {
  const PROJECT_SFID = 'a09410000182dD3AAI';
  const NOMINATION = { projectSfid: PROJECT_SFID, fullName: 'Pat Contributor', email: 'contributor@example.org' };

  function upstreamRefusal(status: number, message: string): MicroserviceErrorType {
    return new MicroserviceError(`Failed: ${status}`, status, 'UPSTREAM_ERROR', {
      operation: 'test',
      errorBody: JSON.stringify({ Code: String(status), Message: `EasyCLA - ${status} - user :contributor@example.org, error: ${message}` }),
    });
  }

  function companyThen(write: () => unknown): void {
    gatewayFetch.mockResolvedValueOnce({ companyID: 'company-uuid-1' });
    gatewayFetch.mockImplementationOnce(async () => write());
  }

  async function refusalOf(promise: Promise<unknown>): Promise<MicroserviceErrorType> {
    try {
      await promise;
    } catch (error) {
      return error as MicroserviceErrorType;
    }
    throw new Error('expected a refusal');
  }

  describe('resolving the company', () => {
    it('looks the company up by the organization, not by anything the caller sent', async () => {
      companyThen(() => ({}));

      await new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org');

      expect(gatewayFetch).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        `https://gw.example.org/cla-service/v4/company/external/${ORG_UID}`,
        expect.objectContaining({ redactResponseBody: true })
      );
    });

    it.each([
      ['names no company', {}],
      ['returns a malformed company id', { companyID: 42 }],
    ])('refuses to write when the lookup %s', async (_label, company) => {
      gatewayFetch.mockResolvedValueOnce(company);

      const error = await refusalOf(new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org'));

      expect(error.statusCode).toBe(502);
      expect(error.toResponse()['upstreamCode']).toBe('unknown');
      expect(gatewayFetch).toHaveBeenCalledTimes(1);
    });

    it('relays a lookup the caller may not make as not authorized', async () => {
      gatewayFetch.mockRejectedValueOnce(upstreamRefusal(403, 'user does not have access'));

      const error = await refusalOf(new OrgClaService().nominateDesignee(req(), ORG_UID, NOMINATION));

      expect(error.statusCode).toBe(403);
      expect(error.toResponse()['upstreamCode']).toBe('not-authorized');
    });
  });

  describe('assignDesignee', () => {
    it('assigns the session address on the signing project', async () => {
      companyThen(() => ({ userEmail: 'contributor@example.org' }));

      const result = await new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org');

      expect(result).toEqual({ assigned: true });
      expect(gatewayFetch).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        `https://gw.example.org/cla-service/v4/company/company-uuid-1/project/${PROJECT_SFID}/cla-manager-designee`,
        expect.objectContaining({ method: 'POST', body: { userEmail: 'contributor@example.org' }, redactResponseBodyFromLogs: true })
      );
    });

    it('treats an address that already holds the role as assigned', async () => {
      companyThen(() => {
        throw upstreamRefusal(409, 'user already assigned cla-manager');
      });

      await expect(new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org')).resolves.toEqual({ assigned: true });
    });

    it.each([
      ['project already signed', 409, 'already-signed'],
      ['lfx user not found', 400, 'no-lf-login'],
      ['something unexpected', 502, 'unknown'],
    ] as const)('relays "%s" at %i as %s', async (message, status, code) => {
      companyThen(() => {
        throw upstreamRefusal(400, message);
      });

      const error = await refusalOf(new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org'));

      expect(error.statusCode).toBe(status);
      expect(error.toResponse()['upstreamCode']).toBe(code);
    });

    it('relays a sanctioned organization as sanctioned', async () => {
      companyThen(() => {
        throw new MicroserviceError('Forbidden', 403, 'UPSTREAM_ERROR', {
          errorBody: { code: 'company_sanctioned', message: 'This organization cannot sign.' },
        });
      });

      const error = await refusalOf(new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org'));

      expect(error.statusCode).toBe(403);
      expect(error.toResponse()['upstreamCode']).toBe('sanctioned');
    });

    it('keeps the upstream sentence, which names the address, off the relayed error', async () => {
      companyThen(() => {
        throw upstreamRefusal(400, 'project already signed');
      });

      const error = await refusalOf(new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org'));

      expect(JSON.stringify(customErrorSerializer(error))).not.toContain('contributor@example.org');
    });

    it('keeps an upstream outage at its own status without the body', async () => {
      companyThen(() => {
        throw new MicroserviceError('Unavailable', 503, 'UPSTREAM_ERROR', { errorBody: 'user :contributor@example.org' });
      });

      const error = await refusalOf(new OrgClaService().assignDesignee(req(), ORG_UID, PROJECT_SFID, 'contributor@example.org'));

      expect(error.statusCode).toBe(503);
      expect(error.errorBody).toBeUndefined();
    });
  });

  describe('nominateDesignee', () => {
    it('requests the named person without contacting the company admin', async () => {
      companyThen(() => ({}));

      const result = await new OrgClaService().nominateDesignee(req(), ORG_UID, NOMINATION);

      expect(result).toEqual({ outcome: 'assigned', email: 'contributor@example.org' });
      expect(gatewayFetch).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        `https://gw.example.org/cla-service/v4/company/company-uuid-1/project/${PROJECT_SFID}/cla-manager/requests`,
        expect.objectContaining({
          method: 'POST',
          body: { contactAdmin: false, fullName: 'Pat Contributor', userEmail: 'contributor@example.org' },
          redactResponseBodyFromLogs: true,
        })
      );
    });

    it('treats a person who already holds the role as assigned', async () => {
      companyThen(() => {
        throw upstreamRefusal(409, 'user is already cla-manager');
      });

      await expect(new OrgClaService().nominateDesignee(req(), ORG_UID, NOMINATION)).resolves.toEqual({
        outcome: 'assigned',
        email: 'contributor@example.org',
      });
    });

    it('reports a missing LF Login without claiming an invitation was sent', async () => {
      companyThen(() => {
        throw upstreamRefusal(400, 'user has no LF Login');
      });

      await expect(new OrgClaService().nominateDesignee(req(), ORG_UID, NOMINATION)).resolves.toEqual({
        outcome: 'lf-login-required',
        email: 'contributor@example.org',
      });
    });

    it('relays an already-signed agreement as a conflict', async () => {
      companyThen(() => {
        throw upstreamRefusal(400, 'project already signed');
      });

      const error = await refusalOf(new OrgClaService().nominateDesignee(req(), ORG_UID, NOMINATION));

      expect(error.statusCode).toBe(409);
      expect(error.toResponse()['upstreamCode']).toBe('already-signed');
    });
  });
});

describe('OrgClaService.getClaGroupCatalogue', () => {
  it('returns the project the catalogue resolved, the same field the sign picker uses', async () => {
    gatewayFetch.mockResolvedValueOnce({
      claGroupID: CLA_GROUP_ID,
      claGroupName: 'Nimbus Foundation CLA',
      projectName: 'Cascade',
      projectSFID: PROJECT_SFID,
      cclaEnabled: true,
    });

    const option = await new OrgClaService().getClaGroupCatalogue(req(), CLA_GROUP_ID);

    expect(option).toMatchObject({
      claGroupId: CLA_GROUP_ID,
      claGroupName: 'Nimbus Foundation CLA',
      projectName: 'Cascade',
      projectSfid: PROJECT_SFID,
      cclaEnabled: true,
    });
    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      `https://gw.example.org/cla-service/v4/cla-group/${CLA_GROUP_ID}/catalogue`,
      expect.objectContaining({ operation: 'org_cla_group_catalogue' })
    );
  });

  // The producer matches the id literally, so every spelling the controller accepts has to reach
  // it as the one it stores.
  it.each([
    ['compact', CLA_GROUP_ID.replaceAll('-', '')],
    ['upper-case', CLA_GROUP_ID.toUpperCase()],
    ['compact upper-case', CLA_GROUP_ID.replaceAll('-', '').toUpperCase()],
  ])('asks upstream for a %s id in the stored spelling', async (_label, spelling) => {
    gatewayFetch.mockResolvedValueOnce({ claGroupID: CLA_GROUP_ID, claGroupName: 'Nimbus Foundation CLA', projectSFID: PROJECT_SFID, cclaEnabled: true });

    const option = await new OrgClaService().getClaGroupCatalogue(req(), spelling);

    expect(option).toMatchObject({ claGroupId: CLA_GROUP_ID, projectSfid: PROJECT_SFID });
    expect(gatewayFetch).toHaveBeenCalledWith(
      expect.anything(),
      `https://gw.example.org/cla-service/v4/cla-group/${CLA_GROUP_ID}/catalogue`,
      expect.anything()
    );
  });

  it('accepts an echo in another spelling of the requested group', async () => {
    gatewayFetch.mockResolvedValueOnce({ claGroupID: CLA_GROUP_ID.replaceAll('-', '').toUpperCase(), claGroupName: 'Nimbus Foundation CLA' });

    await expect(new OrgClaService().getClaGroupCatalogue(req(), CLA_GROUP_ID)).resolves.toMatchObject({ claGroupName: 'Nimbus Foundation CLA' });
  });

  // Rendering the answer would name a group the address did not, so it is a failed read rather
  // than a not-found — the signing hand-off refuses the same echo the same way.
  it.each([
    ['a different group', { claGroupID: '0b7e2d14-5c3a-4f19-9e86-1a2b3c4d5e6f', claGroupName: 'Other CLA' }],
    ['no group', { claGroupName: 'Nimbus Foundation CLA' }],
  ])('refuses a 200 that names %s', async (_label, body) => {
    gatewayFetch.mockResolvedValueOnce(body);

    await expect(new OrgClaService().getClaGroupCatalogue(req(), CLA_GROUP_ID)).rejects.toMatchObject({
      statusCode: 502,
      code: 'CLA_GROUP_CATALOGUE_MISMATCH',
    });
  });

  it('treats an upstream 404 as not found, including a producer route that is not deployed yet', async () => {
    const { MicroserviceError } = await import('../errors');
    gatewayFetch.mockRejectedValueOnce(new MicroserviceError('not found', 404, 'NOT_FOUND', { service: 'cla_service' }));

    await expect(new OrgClaService().getClaGroupCatalogue(req(), CLA_GROUP_ID)).resolves.toBeNull();
  });

  it('rethrows an upstream failure that is not a 404', async () => {
    const { MicroserviceError } = await import('../errors');
    gatewayFetch.mockRejectedValueOnce(new MicroserviceError('down', 502, 'UPSTREAM_ERROR', { service: 'cla_service' }));

    await expect(new OrgClaService().getClaGroupCatalogue(req(), CLA_GROUP_ID)).rejects.toMatchObject({ statusCode: 502 });
  });
});
