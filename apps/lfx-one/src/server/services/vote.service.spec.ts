// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Unit tests for vote.service.ts — upstream path encoding (GH-1568), X-Sync removal, poll budgets,
// the enableVote FGA-gap retry (GH-1637), the enable grace hint (GH-2826), and the GH-1558
// drain-sort-paginate canonical vote list ordering. All fixtures use synthetic placeholder
// identities — never real user data.

// `@angular/compiler` before everything: the GH-1558 ordering specs wire the REAL
// compareVotesByRecency through the mocked utils barrel via importActual of vote.utils, which
// statically imports @angular/forms — the JIT compiler shim lets that graph load in plain Node.
import '@angular/compiler';

import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  VOTE_DELETE_ENDED,
  VOTE_DELETE_ENDED_MESSAGE,
  VOTE_LIST_OUTCOME_READ_BUDGET_MS,
  VOTE_LIST_OUTCOMES_BUDGET_MS,
  VOTE_LIST_OUTCOMES_CONCURRENCY,
  VOTE_REMINDER_INACTIVE,
  VOTE_REMINDER_PRECHECK_FAILED,
  VOTE_REMINDER_SELECTION_STALE,
  VOTE_SEND_BALLOTS_BATCH_SIZE,
  VOTE_SUMMARY_NOT_ENDED,
  VOTE_SUMMARY_PRECHECK_FAILED,
  VOTE_SUMMARY_SEND_FAILED,
  VOTE_VOTER_REMOVED_ERROR_CODE,
  VOTE_VOTERS_DRAFT,
} from '@lfx-one/shared/constants';
import { IndexedVoteResponseStatus, PollStatus, PollType, VoteResponseStatus, VoteVoterStatus } from '@lfx-one/shared/enums';
import type {
  ApiRequestOptions,
  CreateVoteResponseRequest,
  IndexedVote,
  IndexedVoteResponse,
  MyVoteResponse,
  QueryServiceResponse,
  VoteResultsResponse,
  Vote,
  VoteSummaryRecipient,
  VoteSummaryRecipientOutcome,
  VoteSummaryRecipientResult,
  VoteVoter,
} from '@lfx-one/shared/interfaces';

import { customErrorSerializer } from '../helpers/error-serializer';

// Only `@lfx-one/shared/utils` is stubbed: its barrel pulls `@angular/common/http` (HttpParams via
// meeting.utils), which can't JIT-compile in this plain-Node env. Enums/constants resolve for real via the alias.
const {
  proxyRequest,
  proxyRequestWithResponse,
  pollEndpoint,
  fetchEntityProject,
  toEntityProjectFields,
  getProjectsByIds,
  fetchAllQueryResources,
  getEffectiveEmail,
  getRawEffectiveEmail,
  getUsernameFromAuth,
  stripAuthPrefix,
  computeIsFoundation,
  addAccessToResources,
  checkSingleAccessStrict,
  assertVoteWrite,
  getVoteWriteAccess,
  sendEmail,
} = vi.hoisted(() => ({
  proxyRequest: vi.fn(),
  proxyRequestWithResponse: vi.fn(),
  // Most suites bypass the callback; submission regressions install the real poll implementation.
  pollEndpoint: vi.fn<(options: PollEndpointOptions) => Promise<boolean>>(() => Promise.resolve(true)),
  fetchEntityProject: vi.fn<(...args: unknown[]) => Promise<Record<string, unknown> | null>>(() => Promise.resolve(null)),
  toEntityProjectFields: vi.fn(),
  getProjectsByIds: vi.fn(),
  fetchAllQueryResources: vi.fn(),
  getEffectiveEmail: vi.fn(),
  getRawEffectiveEmail: vi.fn(),
  getUsernameFromAuth: vi.fn(),
  stripAuthPrefix: vi.fn((username: string) => username),
  computeIsFoundation: vi.fn(() => false),
  addAccessToResources: vi.fn(async (_req: unknown, resources: unknown[]) => resources),
  checkSingleAccessStrict: vi.fn(async () => false),
  assertVoteWrite: vi.fn(),
  getVoteWriteAccess: vi.fn<(...args: unknown[]) => Promise<Map<string, boolean>>>(async () => new Map()),
  sendEmail: vi.fn(),
}));

vi.mock('@lfx-one/shared/utils', async () => {
  // The real GH-1558 comparator — the ordering specs must exercise the service's actual sort, not
  // a stub. Deep importActual avoids the barrel's @angular/common/http graph (compiler shim above).
  const {
    compareVotesByRecency,
    sortVotesBySort,
    isVoteClosingSoon,
    isVoteOpenForBallotChange,
    isVoteSort,
    computeResultPercentage,
    partitionVoteSummaryRecipients,
  } = await vi.importActual<typeof import('@lfx-one/shared/utils/vote.utils')>('@lfx-one/shared/utils/vote.utils');
  const { buildVoteGroupFilterClauses, countVotesByStatus, matchesVotePollTypeFilter, normalizePollStatus, normalizeVotePollType, sortCommentResponsesByText } =
    await vi.importActual<typeof import('@lfx-one/shared/utils/poll.utils')>('@lfx-one/shared/utils/poll.utils');
  // The real #6781 quorum rules, so the summary's below-quorum list is tested against the rule the list rows use.
  const { getVoteQuorumProgress, isVoteBelowQuorumClosingSoon } = await vi.importActual<typeof import('@lfx-one/shared/utils/vote-quorum.utils')>(
    '@lfx-one/shared/utils/vote-quorum.utils'
  );
  // The real #6223 next-step collector, so the summary's closing-soon list follows the banner's rule.
  const { collectVoteSummaryAttention, toVoteAwaitingVotesSummary } = await vi.importActual<typeof import('@lfx-one/shared/utils/vote-next-step.utils')>(
    '@lfx-one/shared/utils/vote-next-step.utils'
  );
  // The real #7445 follow-ups collector, so the summary's drafts and recent closes follow the banner's rules.
  const { collectVoteSummaryFollowUps } =
    await vi.importActual<typeof import('@lfx-one/shared/utils/vote-list.utils')>('@lfx-one/shared/utils/vote-list.utils');
  const { maskIdentifierForLogs } = await vi.importActual<typeof import('@lfx-one/shared/utils/email.utils')>('@lfx-one/shared/utils/email.utils');
  const { escapeHtml } = await vi.importActual<typeof import('@lfx-one/shared/utils/html-utils')>('@lfx-one/shared/utils/html-utils');
  // The real #6221 list-outcome builder, so the outcomes route is tested against the rule the list shows.
  const { buildVoteListOutcome, countVoteListOutcomeStates } = await vi.importActual<typeof import('@lfx-one/shared/utils/vote-list-outcome.utils')>(
    '@lfx-one/shared/utils/vote-list-outcome.utils'
  );
  return {
    buildVoteGroupFilterClauses,
    buildVoteListOutcome,
    collectVoteSummaryAttention,
    collectVoteSummaryFollowUps,
    computeIsFoundation,
    compareVotesByRecency,
    sortVotesBySort,
    computeResultPercentage,
    countVotesByStatus,
    countVoteListOutcomeStates,
    getVoteQuorumProgress,
    isVoteBelowQuorumClosingSoon,
    isVoteClosingSoon,
    isVoteOpenForBallotChange,
    isVoteSort,
    matchesVotePollTypeFilter,
    normalizePollStatus,
    normalizeVotePollType,
    maskIdentifierForLogs,
    escapeHtml,
    partitionVoteSummaryRecipients,
    sortCommentResponsesByRecency: vi.fn((responses: unknown[]) => responses),
    sortCommentResponsesByText,
    toVoteAwaitingVotesSummary,
  };
});
vi.mock('./logger.service', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    startOperation: vi.fn(),
    success: vi.fn(),
    sanitize: vi.fn((value: unknown) => value),
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getProjectsByIds = getProjectsByIds;
  },
}));
vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public addAccessToResources = addAccessToResources;
    public checkSingleAccessStrict = checkSingleAccessStrict;
  },
}));
vi.mock('./email.service', () => ({
  EmailService: class {
    public sendEmail = sendEmail;
  },
}));
vi.mock('../helpers/vote-write-access.helper', () => ({ assertVoteWrite, getVoteWriteAccess }));
vi.mock('../helpers/entity-project-enrichment.helper', () => ({
  fetchEntityProject,
  toEntityProjectFields,
}));
vi.mock('../helpers/poll-endpoint.helper', () => ({ pollEndpoint }));
vi.mock('../helpers/query-service.helper', () => ({ fetchAllQueryResources }));
vi.mock('../utils/auth-helper', () => ({
  isImpersonating: (req: Request) => req.impersonationActive === true,
  getEffectiveEmail,
  getRawEffectiveEmail,
  getUsernameFromAuth,
  stripAuthPrefix,
  // Composed from the mocks above, as in vote-response.helper.spec.ts, so per-test identity control is unchanged.
  resolveUserIdentity: async (req: Request) => {
    const raw: string | null = await getUsernameFromAuth(req);
    return { email: getEffectiveEmail(req), username: raw ? stripAuthPrefix(raw) : raw };
  },
}));

import { ConflictError, MicroserviceError, ServiceValidationError } from '../errors';
import type { PollEndpointOptions } from '../helpers/poll-endpoint.helper';
import { logger } from './logger.service';
import { VoteService } from './vote.service';

describe('VoteService', () => {
  const req = {} as Request;
  // Synthetic uids: a canonical UUID, one carrying a raw path separator, and one pre-encoded —
  // Express hands the controller percent-decoded params, so both hostile shapes arrive decoded.
  const CANONICAL_UID = 'v0000000-0000-0000-0000-00000000d001';
  const HOSTILE_UID = 'abc/def';
  const PREENCODED_UID = '..%2F';
  const voteFixture = { uid: CANONICAL_UID, project_uid: 'p0000000-0000-0000-0000-00000000d001' };

  let service: VoteService;

  beforeEach(() => {
    vi.clearAllMocks();
    req.impersonationActive = false;
    proxyRequest.mockResolvedValue(voteFixture);
    proxyRequestWithResponse.mockResolvedValue({ data: voteFixture, headers: {} });
    assertVoteWrite.mockResolvedValue(undefined);
    addAccessToResources.mockImplementation(async (_req: unknown, resources: unknown[]) => resources);
    sendEmail.mockResolvedValue({ email_id: 'email-sent' });
    service = new VoteService();
  });

  describe('getVoteById', () => {
    it('passes a canonical UUID through unchanged (wire-neutral for real uids)', async () => {
      await service.getVoteById(req, CANONICAL_UID);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${CANONICAL_UID}`, 'GET');
    });

    it('encodes a uid containing a path separator so it cannot reshape the upstream path', async () => {
      await service.getVoteById(req, HOSTILE_UID);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef', 'GET');
    });

    it('double-encodes a pre-encoded uid so a smuggled %2F cannot decode into a separator upstream', async () => {
      await service.getVoteById(req, PREENCODED_UID);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/..%252F', 'GET');
    });

    it.each(['.', '..'])(
      'rejects the dot-segment uid "%s" without proxying — fetch URL parsing would normalize it to a different upstream path',
      async (uid) => {
        await expect(service.getVoteById(req, uid)).rejects.toThrow(ServiceValidationError);

        expect(proxyRequest).not.toHaveBeenCalled();
      }
    );

    it('passes a dotted-but-safe uid through unchanged — only exact dot segments URL-normalize', async () => {
      await service.getVoteById(req, 'v1.2');

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/v1.2', 'GET');
    });

    it('skips project enrichment entirely when includeProject is not set', async () => {
      await service.getVoteById(req, CANONICAL_UID);

      expect(fetchEntityProject).not.toHaveBeenCalled();
      expect(toEntityProjectFields).not.toHaveBeenCalled();
    });

    it('merges the mapped project fields onto the vote when includeProject is set', async () => {
      // Fresh object per test — getVoteById enriches via Object.assign on the proxied payload.
      proxyRequest.mockResolvedValue({ ...voteFixture });
      const project = { uid: voteFixture.project_uid, slug: 'acme-project', name: 'Acme Project' };
      const mappedFields = { project_slug: 'acme-project', project_name: 'Acme Project', is_foundation: false };
      fetchEntityProject.mockResolvedValue(project);
      toEntityProjectFields.mockReturnValue(mappedFields);

      const vote = await service.getVoteById(req, CANONICAL_UID, { includeProject: true });

      expect(fetchEntityProject).toHaveBeenCalledWith(
        req,
        expect.anything(),
        voteFixture.project_uid,
        expect.objectContaining({ operation: 'get_vote_by_id', vote_uid: CANONICAL_UID })
      );
      expect(toEntityProjectFields).toHaveBeenCalledWith(project);
      expect(vote).toMatchObject(mappedFields);
    });

    it('hands the vote ETag to onEtag, keeping 0 as a real revision', async () => {
      proxyRequestWithResponse.mockResolvedValue({ data: { ...voteFixture }, headers: { etag: '0' } });
      const onEtag = vi.fn();

      await service.getVoteById(req, CANONICAL_UID, { onEtag });

      expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${CANONICAL_UID}`, 'GET');
      expect(onEtag).toHaveBeenCalledExactlyOnceWith('0');
    });

    it('does not call onEtag when upstream sent no ETag, and reads headers only when asked', async () => {
      proxyRequestWithResponse.mockResolvedValue({ data: { ...voteFixture }, headers: {} });
      const onEtag = vi.fn();

      await service.getVoteById(req, CANONICAL_UID, { onEtag });
      expect(onEtag).not.toHaveBeenCalled();

      proxyRequestWithResponse.mockClear();
      proxyRequest.mockResolvedValue({ ...voteFixture });
      await service.getVoteById(req, CANONICAL_UID);
      expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    });

    it('decorates vote#writer only when includeWriter is set', async () => {
      proxyRequest.mockResolvedValue({ ...voteFixture });
      checkSingleAccessStrict.mockResolvedValueOnce(true);

      const withWriter = await service.getVoteById(req, CANONICAL_UID, { includeWriter: true });
      expect(checkSingleAccessStrict).toHaveBeenCalledWith(req, { resource: 'vote', id: voteFixture.uid, access: 'writer' });
      expect(withWriter.writer).toBe(true);

      checkSingleAccessStrict.mockClear();
      await service.getVoteById(req, CANONICAL_UID);
      expect(checkSingleAccessStrict).not.toHaveBeenCalled();
    });

    it('propagates an access-check outage instead of reporting writer: false', async () => {
      proxyRequest.mockResolvedValue({ ...voteFixture });
      checkSingleAccessStrict.mockRejectedValueOnce(new Error('access-check unavailable'));

      await expect(service.getVoteById(req, CANONICAL_UID, { includeWriter: true })).rejects.toThrow('access-check unavailable');
    });

    it('leaves the vote unenriched when the project lookup finds nothing', async () => {
      proxyRequest.mockResolvedValue({ ...voteFixture });
      fetchEntityProject.mockResolvedValue(null);

      const vote = await service.getVoteById(req, CANONICAL_UID, { includeProject: true });

      expect(vote).toEqual(voteFixture);
      expect(toEntityProjectFields).not.toHaveBeenCalled();
    });
  });

  describe('updateVote', () => {
    it('encodes the uid in the PUT path', async () => {
      const voteData = { name: 'Updated ballot' };

      await service.updateVote(req, HOSTILE_UID, voteData as never);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef', 'PUT', undefined, voteData, undefined);
    });

    it.each([
      ['3', { 'If-Match': '3' }],
      ['0', { 'If-Match': '0' }],
      [' 5 ', { 'If-Match': '5' }],
    ])('sends the caller ETag %j as If-Match, 0 included', async (ifMatch, headers) => {
      const voteData = { name: 'Updated ballot' };

      await service.updateVote(req, HOSTILE_UID, voteData as never, ifMatch);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef', 'PUT', undefined, voteData, headers);
    });

    it.each([undefined, '', '  ', 'W/"abc"'])('leaves the update unconditional for %j', async (ifMatch) => {
      const voteData = { name: 'Updated ballot' };

      await service.updateVote(req, HOSTILE_UID, voteData as never, ifMatch);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef', 'PUT', undefined, voteData, undefined);
    });

    it('rejects a dot-segment uid without proxying', async () => {
      await expect(service.updateVote(req, '..', { name: 'x' } as never)).rejects.toThrow(ServiceValidationError);

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('extendVote', () => {
    it('encodes the uid in the POST /extend path', async () => {
      const data = { end_time: '2026-09-01T23:59:00.000Z', end_time_timezone: 'America/New_York' };

      await service.extendVote(req, HOSTILE_UID, data);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef/extend', 'POST', undefined, data);
    });

    it('rejects a dot-segment uid without proxying', async () => {
      await expect(service.extendVote(req, '..', { end_time: 'x', end_time_timezone: 'UTC' })).rejects.toThrow(ServiceValidationError);

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('deleteVote', () => {
    it('encodes the uid in the DELETE path', async () => {
      proxyRequest.mockResolvedValue(undefined);

      await service.deleteVote(req, HOSTILE_UID);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef', 'DELETE');
    });

    it('rejects a dot-segment uid without proxying', async () => {
      await expect(service.deleteVote(req, '..')).rejects.toThrow(ServiceValidationError);

      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('surfaces the upstream ended-vote 400 as a 409 VOTE_DELETE_ENDED conflict without polling the index (#5968)', async () => {
      proxyRequest.mockRejectedValueOnce(new MicroserviceError('ended polls cannot be deleted', 400, 'BAD_REQUEST'));

      const error = await service.deleteVote(req, CANONICAL_UID).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictError);
      expect(error).toMatchObject({ statusCode: 409, code: VOTE_DELETE_ENDED, message: VOTE_DELETE_ENDED_MESSAGE });
      expect(pollEndpoint).not.toHaveBeenCalled();
    });

    it.each([
      ['403', new MicroserviceError('Forbidden', 403, 'FORBIDDEN')],
      ['404', new MicroserviceError('Not Found', 404, 'NOT_FOUND')],
    ])('passes an upstream %s through unchanged (#5968)', async (_status, upstream) => {
      proxyRequest.mockRejectedValueOnce(upstream);

      await expect(service.deleteVote(req, CANONICAL_UID)).rejects.toBe(upstream);
      expect(pollEndpoint).not.toHaveBeenCalled();
    });
  });

  describe('enableVote', () => {
    it('encodes the uid in the /enable path', async () => {
      await service.enableVote(req, HOSTILE_UID);

      // Trailing args carry no payload/headers; the last is the deadline-derived request timeout
      // (exact values are pinned by the FGA-gap retry suite under fake timers).
      expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef/enable', 'PUT', undefined, undefined, undefined, {
        timeoutMs: expect.any(Number),
      });
    });

    it('rejects a dot-segment uid without proxying', async () => {
      await expect(service.enableVote(req, '..')).rejects.toThrow(ServiceValidationError);

      expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    });
  });

  describe('createVoteResponse', () => {
    const RESPONSE_UID = 'vr000000-0000-0000-0000-00000000d201';
    const EMAIL = 'spec-voter@example.org';
    const USERNAME = 'spec-voter';
    const payload: CreateVoteResponseRequest = {
      vote_uid: CANONICAL_UID,
      vote_response_uid: RESPONSE_UID,
      abstain: false,
      user_vote_content: [{ question_id: 'question-1', choice_ids: ['choice-1'] }],
    };
    const responseRow = (overrides: Partial<IndexedVoteResponse> = {}): IndexedVoteResponse => ({
      uid: RESPONSE_UID,
      vote_uid: CANONICAL_UID,
      user_email: EMAIL,
      username: '',
      vote_status: IndexedVoteResponseStatus.RESPONDED,
      ...overrides,
    });
    let indexedRows: IndexedVoteResponse[];
    let secondPageRows: IndexedVoteResponse[] | undefined;
    let queryReads: number;
    let writes: number;
    let accepted: boolean;
    let submitGate: Promise<void> | undefined;
    let submitError: Error | undefined;
    let queryError: Error | undefined;
    let ignoreIndexFilters: boolean;

    beforeEach(async () => {
      vi.useFakeTimers();
      const realPoll = await vi.importActual<typeof import('../helpers/poll-endpoint.helper')>('../helpers/poll-endpoint.helper');
      const realPaginator = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
      pollEndpoint.mockImplementation(realPoll.pollEndpoint);
      fetchAllQueryResources.mockImplementation(realPaginator.fetchAllQueryResources);
      getEffectiveEmail.mockReturnValue(EMAIL);
      getRawEffectiveEmail.mockReturnValue(null);
      getUsernameFromAuth.mockResolvedValue(USERNAME);
      indexedRows = [responseRow()];
      secondPageRows = undefined;
      queryReads = 0;
      writes = 0;
      accepted = false;
      submitGate = undefined;
      submitError = undefined;
      queryError = undefined;
      ignoreIndexFilters = false;
      proxyRequest.mockImplementation(async (_req: Request, _service: string, path: string, method: string, params: Record<string, unknown> = {}) => {
        if (path === '/vote_responses' && method === 'POST') {
          writes++;
          if (submitError) throw submitError;
          await submitGate;
          accepted = true;
          return;
        }
        if (path !== '/query/resources' || method !== 'GET') throw new Error(`Unexpected transport call: ${method} ${path}`);
        if (!accepted) throw new Error('Confirmation read before ballot acceptance');
        queryReads++;
        if (queryError) throw queryError;
        const pageRows = params['page_token'] ? (secondPageRows ?? []) : indexedRows;
        const matches = (row: IndexedVoteResponse, clause: string): boolean => {
          const [field, value] = clause.split(':', 2);
          return row[field as keyof IndexedVoteResponse] === value;
        };
        const rows = ignoreIndexFilters
          ? pageRows
          : pageRows.filter((row) => {
              if (params['filter_grants'] === 'direct' && row.username !== USERNAME) return false;
              const filters = (params['filters'] as string[] | undefined) ?? [];
              const identities = (params['filters_or'] as string[] | undefined) ?? [];
              return filters.every((clause) => matches(row, clause)) && (!identities.length || identities.some((clause) => matches(row, clause)));
            });
        return {
          resources: rows.map((data) => ({ data })),
          ...(secondPageRows && !params['page_token'] && { page_token: 'cursor-2' }),
        };
      });
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
      pollEndpoint.mockImplementation(() => Promise.resolve(true));
      fetchAllQueryResources.mockReset();
      getEffectiveEmail.mockReset();
      getRawEffectiveEmail.mockReset();
      getUsernameFromAuth.mockReset();
      proxyRequest.mockReset();
    });

    const expectConfirmed = (): void => {
      expect(writes).toBe(1);
      expect(logger.warning).not.toHaveBeenCalledWith(req, 'create_vote_response', expect.any(String), expect.anything());
    };
    const expectUnconfirmed = (): void => {
      expect(writes).toBe(1);
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'create_vote_response',
        expect.any(String),
        expect.objectContaining({ vote_response_uid: RESPONSE_UID })
      );
    };
    const settleSubmission = async (): Promise<void> => {
      const submission = service.createVoteResponse(req, payload);
      await vi.runAllTimersAsync();
      await submission;
    };

    it('confirms an email-only invitation even when the caller also has an LFID', async () => {
      // Exercise the real proxy and JSON serialization; assert the HTTP contract, not proxy arity.
      const { MicroserviceProxyService } = await vi.importActual<typeof import('./microservice-proxy.service')>('./microservice-proxy.service');
      const upstream = new MicroserviceProxyService();
      proxyRequest.mockImplementationOnce(upstream.proxyRequest.bind(upstream));
      let ballot!: globalThis.Request;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, options: RequestInit) => {
          ballot = new globalThis.Request(url, options);
          writes++;
          accepted = true;
          return new Response(null, { status: 204 });
        })
      );

      await settleSubmission();

      expect(new URL(ballot.url).pathname).toBe('/vote_responses');
      expect(ballot.method).toBe('POST');
      expect(ballot.headers.has('X-Sync')).toBe(false);
      expect(await ballot.json()).toEqual(payload);
      expect(queryReads).toBe(1);
      expectConfirmed();
    });

    it('keeps username-only confirmation on the first responded read', async () => {
      getEffectiveEmail.mockReturnValue(null);
      indexedRows = [responseRow({ user_email: undefined, username: USERNAME })];

      await settleSubmission();

      expect(queryReads).toBe(1);
      expectConfirmed();
    });

    it('confirms a mixed-case email invitation through the shared raw-email clause', async () => {
      getRawEffectiveEmail.mockReturnValue('Spec-Voter@Example.org');
      indexedRows = [responseRow({ user_email: 'Spec-Voter@Example.org' })];

      await settleSubmission();

      expect(queryReads).toBe(1);
      expectConfirmed();
    });

    it('waits for upstream acceptance before attempting confirmation', async () => {
      let acceptPost!: () => void;
      submitGate = new Promise<void>((resolve) => {
        acceptPost = resolve;
      });
      const submission = service.createVoteResponse(req, payload);
      await vi.advanceTimersByTimeAsync(0);
      expect(queryReads).toBe(0);
      expect(accepted).toBe(false);

      acceptPost();
      await vi.runAllTimersAsync();
      await submission;

      expect(queryReads).toBe(1);
      expectConfirmed();
    });

    it('does not settle an awaiting response until the next 1000 ms read sees responded', async () => {
      indexedRows = [responseRow({ vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE })];
      let settled = false;
      const submission = service.createVoteResponse(req, payload).then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(queryReads).toBe(1);
      expect(settled).toBe(false);
      indexedRows = [responseRow()];

      await vi.advanceTimersByTimeAsync(999);
      expect(queryReads).toBe(1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(settled).toBe(true);
      await submission;

      expect(queryReads).toBe(2);
      expectConfirmed();
    });

    it.each([
      { label: 'another response UID on the same vote', overrides: { uid: 'another-response' } },
      { label: 'a foreign identity on the exact response UID', overrides: { user_email: 'foreign@example.org', username: 'foreign-voter' } },
      { label: 'the exact owned row still awaiting', overrides: { vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE } },
    ])('does not confirm $label even if the index returns it', async ({ overrides }) => {
      // Deliberately loosen the index: the callback and ownership guard must still reject bad rows.
      ignoreIndexFilters = true;
      indexedRows = [responseRow(overrides)];

      await settleSubmission();

      expect(queryReads).toBe(5);
      expectUnconfirmed();
    });

    it('confirms by response UID when only legacy parent fields are indexed', async () => {
      indexedRows = [responseRow({ vote_uid: undefined, poll_id: CANONICAL_UID, vote_id: RESPONSE_UID })];

      await settleSubmission();

      expect(queryReads).toBe(1);
      expectConfirmed();
    });

    it('finds the owned responded target on a later cursor page in the first outer attempt', async () => {
      indexedRows = [];
      secondPageRows = [responseRow()];
      const start = Date.now();

      await settleSubmission();

      expect(queryReads).toBe(2);
      expect(Date.now()).toBe(start);
      expectConfirmed();
    });

    it('warns without recasting an accepted ballot when neither identity is usable', async () => {
      getEffectiveEmail.mockReturnValue(null);
      getUsernameFromAuth.mockResolvedValue(null);

      await settleSubmission();

      expect(queryReads).toBe(0);
      expectUnconfirmed();
    });

    it('keeps an accepted ballot successful after five unconfirmed reads', async () => {
      indexedRows = [];
      const start = Date.now();

      await settleSubmission();

      expect(queryReads).toBe(5);
      expect(Date.now() - start).toBe(4000);
      expectUnconfirmed();
    });

    it('keeps an accepted ballot successful when confirmation queries fail', async () => {
      queryError = new Error('Synthetic query failure');

      await settleSubmission();

      expect(queryReads).toBe(1);
      expectUnconfirmed();
    });

    it('propagates a rejected POST without attempting confirmation or warning of success', async () => {
      submitError = new Error('Synthetic ballot rejection');

      await expect(service.createVoteResponse(req, payload)).rejects.toBe(submitError);

      expect(writes).toBe(1);
      expect(accepted).toBe(false);
      expect(queryReads).toBe(0);
      expect(logger.warning).not.toHaveBeenCalled();
    });
  });

  // GH-1637: the delete poll must keep its explicit fine-grid budget and wall-clock cap
  // (maxDurationMs — attempt counts alone can't bound wall-clock time) with the
  // remaining-budget request timeout, and keeps the vote_uid filter predicate — `tags` can
  // never match a vote by uid (vote documents are indexed without a vote-uid tag). A regression
  // there makes delete resolve instantly without confirming removal (delete's predicate is
  // `resources.length === 0`). Create no longer polls at all — the GH-2729 FGA-readiness GET
  // probe was removed after live verification showed a pre-tuple check poisons OpenFGA's 10 s
  // check-query cache with a `false` every retry inside the TTL reads back (the probe
  // manufactured the denial that defeated it); the enable 403-retry grid is the readiness
  // mechanism instead. enableVote no longer polls the index either (GH-2730) — its immediate
  // return is pinned below.
  describe('poll budgets', () => {
    // pollEndpoint is stubbed with an untyped vi.fn, so type the captured options explicitly.
    const capturedPollOptions = (): PollEndpointOptions => {
      const [options] = pollEndpoint.mock.calls[0] as unknown as [PollEndpointOptions];
      return options;
    };

    it('createVote issues the POST with the explicit 16 s timeout and returns the POST response without any readiness poll', async () => {
      const voteData = { name: 'New ballot' };

      const vote = await service.createVote(req, voteData as never);

      // Eight args: the seventh stays undefined (that slot was the removed X-Sync header) and the
      // eighth pins the explicit create timeout — 16 s is the v2 voting-api's hardcoded
      // WriteTimeout ceiling plus a 1 s transport margin (the BFF timer starts before gateway
      // transit; an exact 15 s could abort a response completing just under the upstream limit).
      // Create and enable are separate client requests (GH-2826 split): each holds ≤ ~18 s worst
      // case on its own, comfortably under the 60 s ingress ceiling.
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes', 'POST', undefined, voteData, undefined, { timeoutMs: 16000 });
      // The caller consumes only `uid` from the response, so the POST echo is returned as-is and
      // nothing polls: the GH-2729 probe was removed because a pre-tuple check caches `false` for
      // OpenFGA's 10 s check-query TTL and every retry inside the TTL reads that cached denial —
      // the probe manufactured the denial that defeated it. List freshness is the list's own
      // refetch (the pre-GH-1637 index poll never delivered it anyway — a broken `tags:`
      // predicate exhausted 100% of the time and always fell back to this same POST response).
      expect(vote).toEqual(voteFixture);
      expect(pollEndpoint).not.toHaveBeenCalled();
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('deleteVote polls with the explicit 27 × 300 ms budget, an 8 s wall-clock cap, and the vote_uid filter predicate', async () => {
      proxyRequest.mockResolvedValue(undefined);

      await service.deleteVote(req, CANONICAL_UID);

      const options = capturedPollOptions();
      expect(options).toMatchObject({ operation: 'delete_vote', maxRetries: 27, retryDelayMs: 300, maxDurationMs: 8000 });

      // The fixed predicate must keep returning false while the record still exists and true
      // once it is gone — drive both cases directly.
      proxyRequest.mockResolvedValue({ resources: [voteFixture] });
      await expect(options.pollFn({ remainingMs: 5000 })).resolves.toBe(false);

      proxyRequest.mockResolvedValue({ resources: [] });
      await expect(options.pollFn({ remainingMs: 5000 })).resolves.toBe(true);
      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        { type: 'vote', filters: [`vote_uid:${CANONICAL_UID}`] },
        undefined,
        undefined,
        { timeoutMs: 5000 }
      );
    });

    it('deleteVote awaits the de-index poll before returning', async () => {
      // A dropped `await` here returns before the vote leaves the index — the client's refetch
      // still shows the deleted vote (the GH-1637 symptom). create/enable's awaits are pinned by
      // their typed return paths; delete's void return needs this settlement-ordering check.
      proxyRequest.mockResolvedValue(undefined);
      let resolvePoll!: (value: boolean) => void;
      pollEndpoint.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          resolvePoll = resolve;
        })
      );

      let settled = false;
      const pending = service.deleteVote(req, CANONICAL_UID).then(() => {
        settled = true;
      });
      await new Promise((resolve) => setImmediate(resolve));
      expect(settled).toBe(false);

      resolvePoll(true);
      await pending;
      expect(settled).toBe(true);
    });

    it('enableVote returns the minimal active shape right after the PUT, without polling the index (GH-2730)', async () => {
      const vote = await service.enableVote(req, CANONICAL_UID);

      // The enable PUT is synchronous upstream (ITX writes the status before responding), so the
      // method responds immediately — the votes list merges the known-open status over stale index
      // rows client-side while the index catches up.
      expect(vote).toEqual({ uid: CANONICAL_UID, status: 'active' });
      const enablePolls = (pollEndpoint.mock.calls as unknown as [PollEndpointOptions][]).filter(([options]) => options.operation === 'enable_vote');
      expect(enablePolls).toHaveLength(0);
      expect(proxyRequest.mock.calls.filter((call) => call[2] === '/query/resources')).toHaveLength(0);
    });
  });

  // GH-2826: the tuple-propagation grace is paid on the enable route — the client echoes the create-completion
  // stamp and enableVote sleeps the remainder (clamped) before attempt 1; no hint (edit flow) → no sleep.
  describe('enableVote grace hint (GH-2826)', () => {
    it('sleeps the remaining grace when the hint is fresh, then fires attempt 1 with the fixed 16 s budget', async () => {
      vi.useFakeTimers();
      try {
        // The create resolved 1.2 s ago (a slow reader's dialog time) — 800 ms of the 2 s grace remain.
        const promise = service.enableVote(req, CANONICAL_UID, { createCompletedAt: Date.now() - 1200 });
        // No PUT while the grace remainder runs — a pre-tuple check would cache `false` for the
        // cluster's 10 s OpenFGA check-query TTL and poison the very grid that follows.
        await vi.advanceTimersByTimeAsync(799);
        expect(proxyRequestWithResponse).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        const vote = await promise;

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
        expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${CANONICAL_UID}/enable`, 'PUT', undefined, undefined, undefined, {
          timeoutMs: 16000,
        });
        expect(vote).toEqual({ uid: CANONICAL_UID, status: 'active' });
        // The slept remainder is observable for dev-cluster verification.
        expect(logger.debug).toHaveBeenCalledWith(req, 'enable_vote', 'Sleeping the remaining FGA-propagation grace before the first enable PUT', {
          vote_uid: CANONICAL_UID,
          grace_remaining_ms: 800,
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('skips the sleep when the hinted elapsed time already exceeds the grace (slow reader)', async () => {
      vi.useFakeTimers();
      try {
        // Create resolved 5 s ago — the grace has fully elapsed naturally, so attempt 1 fires
        // immediately (this is the slow-reader fast path: post-Yes wait is the enable only).
        const promise = service.enableVote(req, CANONICAL_UID, { createCompletedAt: Date.now() - 5000 });
        const vote = await promise;

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
        expect(vote).toEqual({ uid: CANONICAL_UID, status: 'active' });
      } finally {
        vi.useRealTimers();
      }
    });

    it('clamps a future-dated hint to the full grace rather than sleeping past it', async () => {
      vi.useFakeTimers();
      try {
        // A timestamp 60 s in the "future" (tampered or clock-skewed) yields a negative elapsed —
        // the clamp treats it as just-created: exactly the 2 s grace, never more.
        const promise = service.enableVote(req, CANONICAL_UID, { createCompletedAt: Date.now() + 60_000 });
        await vi.advanceTimersByTimeAsync(1999);
        expect(proxyRequestWithResponse).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        const vote = await promise;

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
        expect(vote.status).toBe('active');
      } finally {
        vi.useRealTimers();
      }
    });

    it('skips the sleep for a non-finite hint', async () => {
      const vote = await service.enableVote(req, CANONICAL_UID, { createCompletedAt: Number.NaN });

      expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
      expect(vote.status).toBe('active');
    });

    it('skips the sleep entirely without the hint — the standalone (edit-flow) path', async () => {
      vi.useFakeTimers();
      try {
        // No fake-timer advance: the promise resolves on microtasks alone, which pins the
        // absence of the grace setTimeout.
        const promise = service.enableVote(req, CANONICAL_UID);
        const vote = await promise;

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
        expect(vote).toEqual({ uid: CANONICAL_UID, status: 'active' });
        expect(logger.debug).not.toHaveBeenCalledWith(
          req,
          'enable_vote',
          'Sleeping the remaining FGA-propagation grace before the first enable PUT',
          expect.anything()
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('createVote creates only — no enable PUT and no readiness poll (GH-2826 split the fused path)', async () => {
      await service.createVote(req, { name: 'New ballot' } as never);

      expect(proxyRequest).toHaveBeenCalledTimes(1);
      expect(proxyRequestWithResponse).not.toHaveBeenCalled();
      expect(pollEndpoint).not.toHaveBeenCalled();
    });
  });

  // GH-1637: the enable PUT is authorized on `vote:{uid}` (Heimdall openfga_check), and a freshly
  // created vote's FGA tuple lags the create POST — the voting service is observed to publish
  // the indexer message before the fga-sync one (verified in lfx-v2-voting-service). On the
  // create+open path this grid is the readiness mechanism itself (GH-2729 pivot — the
  // FGA-readiness GET probe was removed after it proved self-defeating against OpenFGA's 10 s
  // check-query cache); it is also the bounded safety net for callers enabling a vote they did
  // not just create. enableVote retries only the 403 signature on a 600 ms grid with no attempt
  // cap — the wall-clock deadline is the only bound. Attempt 1 is exempt from the deadline: it
  // gets the fixed 16 s slow-success budget (the voting-api's hardcoded WriteTimeout plus a 1 s
  // transport margin — a slower enable can never succeed end-to-end anyway). Retries run under
  // the 13 s end-to-end deadline (each retry PUT gets the remaining budget as its request
  // timeout, sleeps truncate to the deadline) so slow 403s can't stretch retries past the
  // documented cap, and the deadline spans the 10 s check-cache TTL so a first attempt that
  // landed before fga-sync's tuple write (its denial cached) still recovers on a post-expiry
  // retry. Post-GH-2730 there is no index poll after the loop — the method returns
  // `{ uid, status: 'active' }` immediately.
  describe('enableVote FGA-gap retry', () => {
    it('retries the enable PUT on a 403 and succeeds on a later attempt', async () => {
      vi.useFakeTimers();
      try {
        proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));

        const promise = service.enableVote(req, CANONICAL_UID);
        await vi.advanceTimersByTimeAsync(600);
        const vote = await promise;

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
        // The first PUT gets the fixed slow-success budget (16 s — the voting-api's hardcoded
        // WriteTimeout ceiling plus a 1 s transport margin, so a slower enable can never succeed
        // end-to-end anyway); retries get the 13 s deadline's remainder — 12.4 s left after the
        // 600 ms backoff.
        expect(proxyRequestWithResponse).toHaveBeenNthCalledWith(
          1,
          req,
          'LFX_V2_SERVICE',
          `/votes/${CANONICAL_UID}/enable`,
          'PUT',
          undefined,
          undefined,
          undefined,
          { timeoutMs: 16000 }
        );
        expect(proxyRequestWithResponse).toHaveBeenNthCalledWith(
          2,
          req,
          'LFX_V2_SERVICE',
          `/votes/${CANONICAL_UID}/enable`,
          'PUT',
          undefined,
          undefined,
          undefined,
          { timeoutMs: 12400 }
        );
        expect(vote.status).toBe('active');
      } finally {
        vi.useRealTimers();
      }
    });

    it('retries on the 600 ms grid until the 13 s deadline, then rethrows the 403 with the exhaustion warning', async () => {
      vi.useFakeTimers();
      try {
        proxyRequestWithResponse.mockRejectedValue(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));

        const promise = service.enableVote(req, CANONICAL_UID);
        const rejection = expect(promise).rejects.toMatchObject({ statusCode: 403 });
        await vi.advanceTimersByTimeAsync(12500);
        await rejection;

        // No attempt cap — the deadline is the bound: 21 instant-403 attempts at 0.6 s intervals,
        // stopped by the minimum-viable-budget floor at t = 12 s.
        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(21);
        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'enable_vote',
          'Enable PUT still 403 after bounded retries, surfacing — genuine denial and FGA replication lag are indistinguishable',
          { vote_uid: CANONICAL_UID, attempts: 21 }
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('treats a 400 "poll is already enabled" answer as success — enable is idempotent', async () => {
      // ITX returns 400 "poll is already enabled" for any non-disabled poll — a double-open or a
      // 408-after-PutPoll (response lost after the write landed) must not report failure.
      proxyRequestWithResponse.mockRejectedValue(new MicroserviceError('poll is already enabled', 400, 'BAD_REQUEST'));

      await expect(service.enableVote(req, CANONICAL_UID)).resolves.toEqual({ uid: CANONICAL_UID, status: 'active' });
      expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    });

    it('still surfaces a 400 that is not the already-enabled signature', async () => {
      proxyRequestWithResponse.mockRejectedValue(new MicroserviceError('end_time must be in the future', 400, 'BAD_REQUEST'));

      await expect(service.enableVote(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 400 });
      expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    });

    it('does not retry non-403 microservice failures', async () => {
      proxyRequestWithResponse.mockRejectedValue(new MicroserviceError('Internal', 500, 'INTERNAL_ERROR'));

      await expect(service.enableVote(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 500 });
      expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    });

    it('does not retry non-microservice errors, even one carrying a 403 statusCode', async () => {
      // A 403-bearing non-MicroserviceError discriminates the instanceof half of the retry gate —
      // a plain Error carries no statusCode, so dropping `instanceof MicroserviceError` would pass.
      proxyRequestWithResponse.mockRejectedValue(Object.assign(new Error('socket hangup'), { statusCode: 403 }));

      await expect(service.enableVote(req, CANONICAL_UID)).rejects.toThrow('socket hangup');
      expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    });

    it('returns right after a retried PUT succeeds — no index poll even with budget left over (GH-2730)', async () => {
      vi.useFakeTimers();
      try {
        // A 403 that takes 2 s to return, then success at t=2.6 s: pre-GH-2730 the index poll
        // inherited the 9.1 s leftover; now the method responds immediately after the PUT.
        proxyRequestWithResponse.mockImplementationOnce(() => {
          vi.advanceTimersByTime(2000);
          return Promise.reject(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));
        });

        const promise = service.enableVote(req, CANONICAL_UID);
        await vi.advanceTimersByTimeAsync(600);
        const vote = await promise;

        expect(vote).toEqual({ uid: CANONICAL_UID, status: 'active' });
        const enablePolls = (pollEndpoint.mock.calls as unknown as [PollEndpointOptions][]).filter(([options]) => options.operation === 'enable_vote');
        expect(enablePolls).toHaveLength(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('rethrows the observed 403 with the exhaustion warning when the backoff would spend the budget', async () => {
      vi.useFakeTimers();
      try {
        // Each 403 takes 11.5 s to return — after the first, 1.5 s of the 13 s budget remains
        // and the 600 ms backoff would leave 900 ms: under the minimum viable request budget, so
        // no further PUT is issued. The old
        // path issued a second PUT with a 1 ms timeout whose 408 masked the observed 403 (and,
        // not being `retryableForbidden`, skipped the exhaustion warning) — a denial surfacing as
        // a client-visible timeout.
        proxyRequestWithResponse.mockImplementation(() => {
          vi.advanceTimersByTime(11500);
          return Promise.reject(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));
        });

        await expect(service.enableVote(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 403 });

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'enable_vote',
          'Enable PUT still 403 after bounded retries, surfacing — genuine denial and FGA replication lag are indistinguishable',
          { vote_uid: CANONICAL_UID, attempts: 1 }
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('rethrows the observed 403 with the exhaustion warning when the backoff sleep resumes past the budget floor', async () => {
      vi.useFakeTimers();
      try {
        // The first 403 returns instantly with the budget intact, so the pre-sleep floor check
        // passes (13000 - 600 >= 1000) and the 600 ms backoff is taken. A timer scheduled at the
        // same instant but first then jumps the clock 11.9 s mid-sleep — an event-loop stall
        // resuming the backoff timer late — leaving 500 ms, under the minimum viable request
        // budget: the post-sleep re-check must rethrow the observed 403 with the exhaustion
        // warning rather than issue a PUT whose sub-round-trip 408 would mask it.
        setTimeout(() => vi.advanceTimersByTime(11900), 600);
        proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));

        const promise = service.enableVote(req, CANONICAL_UID);
        const rejection = expect(promise).rejects.toMatchObject({ statusCode: 403 });
        await vi.advanceTimersByTimeAsync(600);
        await rejection;

        expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'enable_vote',
          'Enable PUT still 403 after bounded retries, surfacing — genuine denial and FGA replication lag are indistinguishable',
          { vote_uid: CANONICAL_UID, attempts: 1 }
        );
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('getVoteResults', () => {
    const RESULTS_UID = 'v0000000-0000-0000-0000-00000000c001';
    // Vote-writer reads keep today's behaviour; the non-writer gate (#4330) has its own block below.
    const writer = { canWrite: true };
    const nonWriter = { canWrite: false };
    const namedEndedVote = { ...voteFixture, uid: RESULTS_UID, status: 'ended', pseudo_anonymity: false, poll_questions: [{ question_id: 'q-1' }] };
    const pseudoVote = (overrides: Record<string, unknown> = {}) => ({ ...namedEndedVote, status: 'active', pseudo_anonymity: true, ...overrides });
    const upstreamResults = (overrides: Record<string, unknown> = {}) => ({
      poll_results: [{ question_id: 'q-1', total_voting_request_invitations: 5 }],
      comment_results: [
        {
          prompt: { prompt_id: 'p-1', prompt: 'Any concerns?' },
          responses: [
            {
              vote_id: 'b-1',
              user_id: 'u-1',
              user_name: 'Avery Example',
              profile_picture: 'https://avatars.example/avery.png',
              comment_text: 'Zebra crossing',
              vote_creation_time: '2026-10-02T09:30:00Z',
              abstained: false,
            },
            { vote_id: 'b-2', comment_text: 'apple pie', vote_creation_time: '2026-10-03T09:30:00Z', abstained: true },
          ],
        },
      ],
      num_recipients: 5,
      num_votes_cast: 2,
      num_abstained: 1,
      poll_end_time: '2026-10-10T18:00:00Z',
      poll_end_time_timezone: 'UTC',
      ...overrides,
    });
    const heldPayload = {
      poll_results: [],
      comment_results: [],
      num_recipients: 5,
      num_votes_cast: 2,
      poll_end_time: '2026-10-10T18:00:00Z',
      poll_end_time_timezone: 'UTC',
      results_held: true,
    };
    /** Routes the concurrent vote lookup and results fetch by path. */
    const mockVoteAndResults = (vote: unknown, results: unknown) =>
      proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string) => (path.endsWith('/results') ? results : vote));

    it('encodes the uid in the /results path', async () => {
      mockVoteAndResults({ ...namedEndedVote, uid: HOSTILE_UID }, { poll_results: [], comment_results: [], num_votes_cast: 0 });

      await service.getVoteResults(req, HOSTILE_UID, writer);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef/results', 'GET');
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef', 'GET');
    });

    it('rejects a dot-segment uid without proxying', async () => {
      await expect(service.getVoteResults(req, '..', writer)).rejects.toThrow(ServiceValidationError);

      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it.each([
      ['an open pseudo-anonymous vote', pseudoVote()],
      ['a disabled pseudo-anonymous vote', pseudoVote({ status: 'disabled' })],
      ['an open vote with no pseudo_anonymity flag', pseudoVote({ pseudo_anonymity: undefined })],
      ['an open pseudo-anonymous vote with a legacy mixed-case status', pseudoVote({ status: 'Active' })],
    ])('holds totals, the abstention count and comments on %s (#3916)', async (_label, vote) => {
      mockVoteAndResults(vote, upstreamResults());

      const results = await service.getVoteResults(req, RESULTS_UID, writer);

      expect(results).toEqual(heldPayload);
      expect(results).not.toHaveProperty('num_abstained');
    });

    it.each([
      ['upstream marks the results held', upstreamResults({ results_held: true })],
      ['upstream returns no poll_results for a vote with questions', upstreamResults({ poll_results: [] })],
      ['upstream omits poll_results for a vote with questions', upstreamResults({ poll_results: undefined })],
    ])('holds an ended pseudo-anonymous vote when %s (#3916)', async (_label, upstream) => {
      mockVoteAndResults(pseudoVote({ status: 'ended' }), upstream);

      expect(await service.getVoteResults(req, RESULTS_UID, writer)).toEqual(heldPayload);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_vote_results', expect.stringContaining('still holding'), expect.any(Object));
    });

    it('passes an ended named vote with empty upstream results through unheld', async () => {
      const upstream = upstreamResults({ poll_results: [], comment_results: [] });
      mockVoteAndResults(namedEndedVote, upstream);

      const results = await service.getVoteResults(req, RESULTS_UID, writer);

      expect(results).toEqual(upstream);
      expect(results.results_held).toBeUndefined();
    });

    it('returns text-only comments in text order on an ended pseudo-anonymous vote (#3916)', async () => {
      mockVoteAndResults(pseudoVote({ status: 'ended' }), upstreamResults());

      const results = await service.getVoteResults(req, RESULTS_UID, writer);

      expect(results.results_held).toBeUndefined();
      expect(results.num_abstained).toBe(1);
      expect(results.poll_results).toHaveLength(1);
      expect(results.comment_results[0].total_responses).toBe(2);
      expect(results.comment_results[0].responses).toEqual([{ comment_text: 'apple pie' }, { comment_text: 'Zebra crossing' }]);
    });

    it('leaves a named vote unchanged, with attributed comments', async () => {
      const upstream = upstreamResults();
      mockVoteAndResults(namedEndedVote, upstreamResults());

      const results = await service.getVoteResults(req, RESULTS_UID, writer);

      expect(results).toEqual({
        ...upstream,
        comment_results: [{ ...upstream.comment_results[0], total_responses: 2 }],
      });
    });

    it('rejects when the vote lookup fails, never falling back to unheld results (#3916)', async () => {
      const upstream = new MicroserviceError('vote lookup failed', 502, 'BAD_GATEWAY', {});
      proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string) => {
        if (path.endsWith('/results')) return upstreamResults();
        throw upstream;
      });

      await expect(service.getVoteResults(req, RESULTS_UID, writer)).rejects.toBe(upstream);
    });

    it('keeps live results for a writer on an active named vote', async () => {
      const getMyVoteResponse = vi.spyOn(service, 'getMyVoteResponse');
      mockVoteAndResults({ ...namedEndedVote, status: 'active' }, upstreamResults());

      const results = await service.getVoteResults(req, RESULTS_UID, writer);

      expect(results.comment_results[0].responses[0]).toHaveProperty('user_name', 'Avery Example');
      expect(getMyVoteResponse).not.toHaveBeenCalled();
    });

    describe('non-writer gate (#4330)', () => {
      const invitedRow = { uid: 'vr-1', vote_uid: RESULTS_UID, voter_removed: false };
      const resultsCalls = () => proxyRequest.mock.calls.filter(([, , path]) => String(path).endsWith('/results'));

      it.each([
        ['an active vote', 'active'],
        ['a disabled vote', 'disabled'],
        ['an active vote with a legacy mixed-case status', 'Active'],
      ])('rejects %s with a 403 before fetching results', async (_label, status) => {
        const getMyVoteResponse = vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(invitedRow as never);
        mockVoteAndResults({ ...namedEndedVote, status }, upstreamResults());

        await expect(service.getVoteResults(req, RESULTS_UID, nonWriter)).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
        expect(resultsCalls()).toHaveLength(0);
        expect(getMyVoteResponse).not.toHaveBeenCalled();
      });

      it.each([
        ['has no vote_response row', null],
        ['was removed from the vote', { ...invitedRow, voter_removed: true }],
      ])('rejects an ended vote with a 403 when the caller %s', async (_label, row) => {
        vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(row as never);
        mockVoteAndResults(namedEndedVote, upstreamResults());

        await expect(service.getVoteResults(req, RESULTS_UID, nonWriter)).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
        expect(resultsCalls()).toHaveLength(0);
      });

      describe('re-invitation results access through the real personal-response lookup', () => {
        const removedRow = { ...invitedRow, uid: 'vr-removed', username: 'spec-user', voter_removed: true };
        const currentRow = { ...invitedRow, uid: 'vr-current', username: 'spec-user' };

        beforeEach(() => {
          getUsernameFromAuth.mockResolvedValue('spec-user');
          getEffectiveEmail.mockReturnValue('spec-user@example.org');
          fetchAllQueryResources.mockImplementation(async (_req: unknown, fetchPage: () => Promise<QueryServiceResponse<IndexedVoteResponse>>) => {
            const page = await fetchPage();
            return page.resources.map((resource) => resource.data);
          });
        });

        it.each([
          ['the removed row comes first', [removedRow, currentRow]],
          ['the current row comes first', [currentRow, removedRow]],
        ])('allows an ended vote when %s', async (_label, rows) => {
          proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string) => {
            if (path === '/query/resources') return { resources: rows.map((data) => ({ data })) };
            return path.endsWith('/results') ? upstreamResults() : namedEndedVote;
          });

          const results = await service.getVoteResults(req, RESULTS_UID, nonWriter);

          expect(results.num_votes_cast).toBe(2);
          expect(results.comment_results[0].responses).toEqual([{ comment_text: 'apple pie' }, { comment_text: 'Zebra crossing' }]);
          expect(resultsCalls()).toHaveLength(1);
        });

        it('allows a current legacy invitation when the vote_uid query finds only a removed invitation', async () => {
          proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string, _method: unknown, params?: { filters?: string[] }) => {
            if (path === '/query/resources') {
              const rows = params?.filters?.includes(`poll_id:${RESULTS_UID}`) ? [{ ...currentRow, vote_uid: undefined, poll_id: RESULTS_UID }] : [removedRow];
              return { resources: rows.map((data) => ({ data })) };
            }
            return path.endsWith('/results') ? upstreamResults() : namedEndedVote;
          });

          const results = await service.getVoteResults(req, RESULTS_UID, nonWriter);

          expect(results.num_votes_cast).toBe(2);
          expect(resultsCalls()).toHaveLength(1);
        });

        it('rejects a removed-only invitation before fetching results', async () => {
          proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string) => {
            if (path === '/query/resources') return { resources: [{ data: removedRow }] };
            return path.endsWith('/results') ? upstreamResults() : namedEndedVote;
          });

          await expect(service.getVoteResults(req, RESULTS_UID, nonWriter)).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

          expect(resultsCalls()).toHaveLength(0);
        });
      });

      it('returns text-only comments in text order on an ended named vote for an invitee', async () => {
        vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(invitedRow as never);
        mockVoteAndResults(namedEndedVote, upstreamResults());

        const results = await service.getVoteResults(req, RESULTS_UID, nonWriter);

        expect(results.num_votes_cast).toBe(2);
        expect(results.poll_results).toHaveLength(1);
        expect(results.comment_results[0].total_responses).toBe(2);
        expect(results.comment_results[0].responses).toEqual([{ comment_text: 'apple pie' }, { comment_text: 'Zebra crossing' }]);
      });

      it('keeps the pseudo-anonymous hold for an invitee when upstream is still holding', async () => {
        vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(invitedRow as never);
        mockVoteAndResults(pseudoVote({ status: 'ended' }), upstreamResults({ results_held: true }));

        expect(await service.getVoteResults(req, RESULTS_UID, nonWriter)).toEqual(heldPayload);
      });
    });
  });

  describe('getVoteOutcomes (#6221)', () => {
    const [WRITER_UID, VOTER_UID, OTHER_UID] = ['v-outcome-writer', 'v-outcome-voter', 'v-outcome-other'];
    const invitedRow = { uid: 'vr-outcome', vote_uid: VOTER_UID, voter_removed: false };
    const endedVote = (uid: string, overrides: Record<string, unknown> = {}) => ({
      ...voteFixture,
      uid,
      status: 'ended',
      poll_type: PollType.GENERIC,
      pseudo_anonymity: false,
      poll_questions: [{ question_id: 'q-1' }],
      ...overrides,
    });
    const countResults = (overrides: Record<string, unknown> = {}) => ({
      poll_results: [
        {
          question: {
            question_id: 'q-1',
            prompt: 'Pick one',
            type: 'single_choice',
            choices: [
              { choice_id: 'c-a', choice_text: 'Option A' },
              { choice_id: 'c-b', choice_text: 'Option B' },
            ],
          },
          generic_choice_votes: [
            { choice_id: 'c-a', vote_count: 3, percentage: 75 },
            { choice_id: 'c-b', vote_count: 1, percentage: 25 },
          ],
        },
      ],
      comment_results: [{ prompt: { prompt_id: 'p-1', prompt: 'Why?' }, responses: [{ comment_text: 'Synthetic comment' }] }],
      num_recipients: 5,
      num_votes_cast: 4,
      num_abstained: 0,
      poll_end_time: '2026-10-10T18:00:00Z',
      ...overrides,
    });
    const finalEntry = (uid: string) => ({ uid, state: 'final', tag: 'decided', tally: 'Winner: Option A' });
    const unavailable = (uid: string) => ({ uid, state: 'unavailable', tag: null, tally: null });
    /** Routes each vote's lookup and results read by uid; an Error value is thrown. */
    const mockVotes = (byUid: Record<string, { vote: unknown; results: unknown }>) =>
      proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string) => {
        const uid = path.split('/')[2];
        const value = path.endsWith('/results') ? byUid[uid].results : byUid[uid].vote;
        if (value instanceof Error) throw value;
        return value;
      });
    const writers = (...uids: string[]) => new Map([WRITER_UID, VOTER_UID, OTHER_UID].map((uid) => [uid, uids.includes(uid)]));

    beforeEach(() => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(invitedRow as never);
    });

    it('checks writer access once for every uid and returns compact outcomes in request order', async () => {
      getVoteWriteAccess.mockResolvedValue(writers(WRITER_UID));
      mockVotes({
        [WRITER_UID]: { vote: endedVote(WRITER_UID), results: countResults() },
        [VOTER_UID]: { vote: endedVote(VOTER_UID), results: countResults() },
      });

      const response = await service.getVoteOutcomes(req, [VOTER_UID, WRITER_UID]);

      expect(getVoteWriteAccess).toHaveBeenCalledTimes(1);
      expect(getVoteWriteAccess).toHaveBeenCalledWith(req, [VOTER_UID, WRITER_UID], 'get_vote_outcomes', { deadlineAt: expect.any(Number) });
      expect(response).toEqual({ outcomes: [finalEntry(VOTER_UID), finalEntry(WRITER_UID)] });
      expect(JSON.stringify(response)).not.toContain('Synthetic comment');
      // Only the non-writer goes through the invitation gate.
      expect(service.getMyVoteResponse).toHaveBeenCalledTimes(1);
      expect(service.getMyVoteResponse).toHaveBeenCalledWith(req, VOTER_UID, { deadlineAt: expect.any(Number) });
    });

    it('reads held pseudo-anonymous results as held', async () => {
      getVoteWriteAccess.mockResolvedValue(writers(WRITER_UID));
      mockVotes({ [WRITER_UID]: { vote: endedVote(WRITER_UID, { pseudo_anonymity: true }), results: countResults({ results_held: true }) } });

      expect(await service.getVoteOutcomes(req, [WRITER_UID])).toEqual({ outcomes: [{ uid: WRITER_UID, state: 'held', tag: null, tally: null }] });
    });

    it('marks a vote the results gate refuses as unavailable, logged at DEBUG', async () => {
      vi.mocked(service.getMyVoteResponse).mockResolvedValue(null);
      mockVotes({ [VOTER_UID]: { vote: endedVote(VOTER_UID), results: countResults() } });

      expect(await service.getVoteOutcomes(req, [VOTER_UID])).toEqual({ outcomes: [unavailable(VOTER_UID)] });
      expect(proxyRequest.mock.calls.some(([, , path]) => String(path).endsWith('/results'))).toBe(false);
      expect(logger.debug).toHaveBeenCalledWith(req, 'get_vote_outcomes', expect.any(String), { vote_uid: VOTER_UID, status_code: 403 });
      expect(logger.warning).not.toHaveBeenCalled();
    });

    it('reads an ended named vote with no per-question results like one with no votes cast', async () => {
      getVoteWriteAccess.mockResolvedValue(writers(WRITER_UID));
      mockVotes({
        [WRITER_UID]: { vote: endedVote(WRITER_UID, { poll_type: PollType.MAJORITY }), results: countResults({ poll_results: [], num_votes_cast: 0 }) },
      });

      expect(await service.getVoteOutcomes(req, [WRITER_UID])).toEqual({
        outcomes: [{ uid: WRITER_UID, state: 'final', tag: 'did_not_pass', tally: 'No votes cast' }],
      });
    });

    it("marks a writer's vote that has not ended as unavailable", async () => {
      getVoteWriteAccess.mockResolvedValue(writers(WRITER_UID));
      mockVotes({ [WRITER_UID]: { vote: endedVote(WRITER_UID, { status: 'active' }), results: countResults() } });

      expect(await service.getVoteOutcomes(req, [WRITER_UID])).toEqual({ outcomes: [unavailable(WRITER_UID)] });
    });

    it('keeps the rest of the batch when one vote fails, logging that vote at WARN', async () => {
      const upstream = new MicroserviceError('Upstream failed', 500, 'UPSTREAM_ERROR', { operation: 'get_vote_results' });
      getVoteWriteAccess.mockResolvedValue(writers(WRITER_UID, OTHER_UID));
      mockVotes({
        [WRITER_UID]: { vote: endedVote(WRITER_UID), results: countResults() },
        [OTHER_UID]: { vote: endedVote(OTHER_UID), results: upstream },
      });

      expect(await service.getVoteOutcomes(req, [OTHER_UID, WRITER_UID])).toEqual({ outcomes: [unavailable(OTHER_UID), finalEntry(WRITER_UID)] });
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_vote_outcomes', expect.any(String), { vote_uid: OTHER_UID, err: upstream });
    });

    it('fails the whole request with a 503 when writer access cannot be verified', async () => {
      getVoteWriteAccess.mockRejectedValue(new MicroserviceError('Access unavailable', 503, 'ACCESS_CHECK_UNAVAILABLE'));

      await expect(service.getVoteOutcomes(req, [WRITER_UID])).rejects.toMatchObject({ statusCode: 503, code: 'ACCESS_CHECK_UNAVAILABLE' });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    describe('time budget (#7344)', () => {
      const START = new Date('2026-12-22T12:00:00Z').getTime();
      /** An upstream read that never answers: like the API client, it is aborted at the deadline it was given, and hangs for good without one. */
      const hang = (options?: ApiRequestOptions) =>
        new Promise<never>((_resolve, reject) => {
          const { deadlineAt } = options ?? {};
          if (deadlineAt === undefined) return;
          setTimeout(() => reject(new MicroserviceError('Request timed out', 408, 'TIMEOUT')), Math.max(0, deadlineAt - Date.now()));
        });
      /** The request options (eighth `proxyRequest` argument) of every upstream call so far. */
      const sentOptions = () => proxyRequest.mock.calls.map((call) => call[7] as ApiRequestOptions | undefined);

      beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(START);
      });
      afterEach(() => vi.useRealTimers());

      it('answers at the deadline with every vote unavailable, in order, when every read hangs', async () => {
        const uids = Array.from({ length: 50 }, (_, i) => `v-hung-${i}`);
        getVoteWriteAccess.mockResolvedValue(new Map(uids.map((uid) => [uid, true])));
        proxyRequest.mockImplementation((...args: unknown[]) => hang(args[7] as ApiRequestOptions));
        let settledAt = 0;
        const pending = service.getVoteOutcomes(req, uids).finally(() => {
          settledAt = Date.now();
        });

        await vi.advanceTimersByTimeAsync(VOTE_LIST_OUTCOMES_BUDGET_MS);

        expect(settledAt).toBe(START + VOTE_LIST_OUTCOMES_BUDGET_MS);
        expect(await pending).toEqual({ outcomes: uids.map(unavailable) });
        const attempted = VOTE_LIST_OUTCOMES_CONCURRENCY * (VOTE_LIST_OUTCOMES_BUDGET_MS / VOTE_LIST_OUTCOME_READ_BUDGET_MS);
        const skippedLogs = vi.mocked(logger.warning).mock.calls.filter(([, , , metadata]) => metadata && 'skipped_count' in metadata);
        expect(skippedLogs.map(([, , , metadata]) => metadata)).toEqual([
          { budget_ms: VOTE_LIST_OUTCOMES_BUDGET_MS, vote_count: 50, skipped_count: 50 - attempted },
        ]);
        // One line per attempted vote plus the skipped-count line, never one per skipped vote.
        expect(logger.warning).toHaveBeenCalledTimes(attempted + 1);
      });

      it('gives up on one hung vote without holding up the others', async () => {
        const uids = Array.from({ length: 12 }, (_, i) => `v-page-${i}`);
        const [hungUid, ...healthyUids] = uids;
        getVoteWriteAccess.mockResolvedValue(new Map(uids.map((uid) => [uid, true])));
        proxyRequest.mockImplementation(async (...args: unknown[]) => {
          const path = String(args[2]);
          const uid = path.split('/')[2];
          if (uid === hungUid) return hang(args[7] as ApiRequestOptions);
          return path.endsWith('/results') ? countResults() : endedVote(uid);
        });
        const pending = service.getVoteOutcomes(req, uids);

        await vi.advanceTimersByTimeAsync(0);
        // Every other vote is read while the first one is still hanging.
        const readPaths = proxyRequest.mock.calls.map(([, , path]) => path);
        expect(readPaths).toEqual(expect.arrayContaining(healthyUids.map((uid) => `/votes/${uid}/results`)));

        await vi.advanceTimersByTimeAsync(VOTE_LIST_OUTCOME_READ_BUDGET_MS);
        expect(await pending).toEqual({ outcomes: [unavailable(hungUid), ...healthyUids.map(finalEntry)] });
      });

      it("bounds every upstream call of a writer's and a voter's vote by the per-vote and request deadlines", async () => {
        vi.mocked(service.getMyVoteResponse).mockRestore();
        getUsernameFromAuth.mockResolvedValue('spec-user');
        getEffectiveEmail.mockReturnValue('spec-user@example.org');
        fetchAllQueryResources.mockImplementation(async (_req: unknown, fetchPage: () => Promise<QueryServiceResponse<unknown>>) =>
          (await fetchPage()).resources.map((resource) => resource.data)
        );
        getVoteWriteAccess.mockResolvedValue(writers(WRITER_UID));
        proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, path: string, _method: unknown, query?: { filters: string[] }) => {
          // Only the legacy `poll_id` lookup finds the invitation, so both index reads run.
          if (path === '/query/resources') {
            return { resources: query?.filters.includes(`poll_id:${VOTER_UID}`) ? [{ data: { uid: 'vr-1', poll_id: VOTER_UID, username: 'spec-user' } }] : [] };
          }
          return path.endsWith('/results') ? countResults() : endedVote(path.split('/')[2]);
        });

        expect(await service.getVoteOutcomes(req, [WRITER_UID, VOTER_UID])).toEqual({ outcomes: [finalEntry(WRITER_UID), finalEntry(VOTER_UID)] });

        expect(getVoteWriteAccess).toHaveBeenCalledWith(req, [WRITER_UID, VOTER_UID], 'get_vote_outcomes', {
          deadlineAt: START + VOTE_LIST_OUTCOMES_BUDGET_MS,
        });
        // Writer: vote and results. Voter: vote, two index reads, results.
        expect(sentOptions()).toEqual(Array.from({ length: 6 }, () => ({ deadlineAt: START + VOTE_LIST_OUTCOME_READ_BUDGET_MS })));
      });

      it('counts a slow access check against the same request deadline', async () => {
        getVoteWriteAccess.mockImplementation(async () => {
          vi.setSystemTime(START + VOTE_LIST_OUTCOMES_BUDGET_MS - 1000);
          return writers(WRITER_UID);
        });
        mockVotes({ [WRITER_UID]: { vote: endedVote(WRITER_UID), results: countResults() } });

        expect(await service.getVoteOutcomes(req, [WRITER_UID])).toEqual({ outcomes: [finalEntry(WRITER_UID)] });
        expect(sentOptions()).toEqual(Array.from({ length: 2 }, () => ({ deadlineAt: START + VOTE_LIST_OUTCOMES_BUDGET_MS })));
      });
    });
  });

  // The votes table's canonical edit links depend on this enrichment — pin the getProjectsByIds
  // wiring so a mapping regression cannot pass while rows silently fall back to flat URLs.
  describe('getVotes', () => {
    const INDEX_VOTE_UID = 'v0000000-0000-0000-0000-00000000d101';
    const PROJECT_UID = voteFixture.project_uid;
    // Query-service index row (VoteData) carries only project_uid — no slug, name, or tier.
    const indexRow = {
      vote_uid: INDEX_VOTE_UID,
      name: 'Steering Election',
      status: 'active',
      project_uid: PROJECT_UID,
      end_time: '2099-06-01T18:00:00Z',
    };
    const project = { uid: PROJECT_UID, slug: 'acme-project', name: 'Acme Project', parent_uid: 'p0000000-0000-0000-0000-00000000d000' };

    /** Drives the captured fetchPage callback the way the real fetchAllQueryResources loop would. */
    const drainPages = () =>
      fetchAllQueryResources.mockImplementation(
        async (_req: unknown, fetchPage: (pageToken?: string) => Promise<QueryServiceResponse<IndexedVote>>): Promise<IndexedVote[]> => {
          const collected: IndexedVote[] = [];
          let page = await fetchPage();
          collected.push(...page.resources.map((r) => r.data));
          while (page.page_token) {
            page = await fetchPage(page.page_token);
            collected.push(...page.resources.map((r) => r.data));
          }
          return collected;
        }
      );

    it('batch-decorates only the returned page with effective vote writer access', async () => {
      fetchAllQueryResources.mockResolvedValue([indexRow, { ...indexRow, vote_uid: 'second' }]);
      addAccessToResources.mockImplementationOnce(async (_req, resources) => resources.map((row) => ({ ...(row as object), writer: true })));
      const result = await service.getVotes(req, { page_size: '1' }, { includeProject: false });
      expect(addAccessToResources).toHaveBeenCalledWith(req, [expect.objectContaining({ uid: expect.any(String) })], 'vote');
      expect(result.data).toHaveLength(1);
      expect(result.data[0].writer).toBe(true);
      expect(result.page_token).toBe('offset:1');
    });

    it('preserves a denied or failed-check writer result rather than trusting indexed flags', async () => {
      fetchAllQueryResources.mockResolvedValue([{ ...indexRow, writer: true }]);
      addAccessToResources.mockImplementationOnce(async (_req, resources) => resources.map((row) => ({ ...(row as object), writer: false })));
      const result = await service.getVotes(req, {}, { includeProject: false });
      expect(result.data[0].writer).toBe(false);
    });

    it('summarizes every scoped page without enrichment or participation reads', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-09T12:00:00Z'));
      drainPages();
      proxyRequest
        .mockResolvedValueOnce({
          resources: [
            { data: { ...indexRow, status: 'AcTiVe', end_time: '2026-10-10T12:00:00Z' } },
            { data: { ...indexRow, vote_uid: 'overdue', end_time: '2026-10-01T12:00:00Z' } },
            { data: { ...indexRow, vote_uid: 'draft', status: 'disabled', end_time: '2026-10-10T12:00:00Z' } },
          ],
          page_token: 'next',
        })
        .mockResolvedValueOnce({
          resources: [
            { data: { ...indexRow, vote_uid: 'boundary', end_time: '2026-10-16T12:00:00Z' } },
            { data: { ...indexRow, vote_uid: 'invalid', end_time: 'invalid' } },
            { data: { ...indexRow, vote_uid: 'ended', status: 'ended', end_time: '2026-10-10T12:00:00Z' } },
          ],
        });
      try {
        expect(await service.getVotesSummary(req, `project:${PROJECT_UID}`, ['Synthetic Board'])).toEqual({
          active_votes: 4,
          closing_soon: 2,
          as_of: '2026-10-09T12:00:00.000Z',
          below_quorum_closing_soon: [],
          closing_soon_awaiting_votes: [],
          // The index rows carry no counts, so the open vote closing tomorrow is closing soon with unknown counts (#6223).
          closing_soon_unknown_counts: 1,
          closing_soon_unmanaged: 0,
          open_turnout: { responses: 0, invited: 0 },
          next_close_time: '2026-10-10T12:00:00Z',
          // The draft fails the writer check, and the ended vote's future deadline is no trusted closure (#7445).
          draft_votes: [],
          recently_closed_votes: [],
        });
        expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: `project:${PROJECT_UID}`,
          filters: ['committee_name:Synthetic Board'],
          type: 'vote',
          page_size: 1000,
          page_token: 'next',
        });
        expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
        expect(getProjectsByIds).not.toHaveBeenCalled();
      } finally {
        vi.restoreAllMocks();
      }
    });

    it('returns successful zero totals, but rejects a failed later summary page', async () => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({ resources: [] });
      expect(await service.getVotesSummary(req, 'project:synthetic')).toMatchObject({ active_votes: 0, closing_soon: 0 });
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: indexRow }], page_token: 'next' }).mockRejectedValueOnce(new Error('later page failed'));
      await expect(service.getVotesSummary(req, 'project:synthetic')).rejects.toThrow('later page failed');
    });

    describe('below-quorum votes closing soon (#6781)', () => {
      const NOW_MS = Date.parse('2026-10-09T12:00:00Z');
      const at = (offsetMs: number): string => new Date(NOW_MS + offsetMs).toISOString();
      const HOUR_MS = 60 * 60 * 1000;
      const majority = (uid: string, offsetMs: number, responses: number, invited: number, extra: Partial<IndexedVote> = {}): IndexedVote =>
        ({
          ...indexRow,
          vote_uid: uid,
          poll_type: PollType.MAJORITY,
          quorum_percentage: 50,
          end_time: at(offsetMs),
          num_response_received: responses,
          total_voting_request_invitations: invited,
          ...extra,
        }) as IndexedVote;
      const scan = (rows: IndexedVote[]) => {
        drainPages();
        proxyRequest.mockResolvedValueOnce({ resources: rows.map((data) => ({ data })) });
      };

      it('lists only the managed votes below quorum that close within three days, soonest first, with their counts', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(NOW_MS);
        scan([
          majority('later-risk', 48 * HOUR_MS, 6, 19),
          majority('met', 24 * HOUR_MS, 6, 10),
          majority('sooner-risk', HOUR_MS, 1, 10),
          majority('viewer-risk', 24 * HOUR_MS, 2, 10),
          majority('no-quorum', 24 * HOUR_MS, 1, 10, { quorum_percentage: undefined }),
          majority('far', 72 * HOUR_MS, 1, 10),
          majority('plurality', 24 * HOUR_MS, 1, 10, { poll_type: PollType.GENERIC }),
          majority('ended', -HOUR_MS, 1, 10, { status: PollStatus.ENDED }),
        ]);
        addAccessToResources.mockImplementationOnce(async (_req, resources) =>
          resources.map((row) => ({ ...(row as object), writer: (row as { uid: string }).uid !== 'viewer-risk' }))
        );
        try {
          const summary = await service.getVotesSummary(req, `project:${PROJECT_UID}`);

          // One writer check, on the union of the below-quorum, closing-soon (#6223) and recently closed (#7445) candidates, in drained order.
          expect(addAccessToResources).toHaveBeenCalledTimes(1);
          expect(addAccessToResources.mock.calls[0][1].map((row) => (row as { uid: string }).uid)).toEqual([
            'later-risk',
            'met',
            'sooner-risk',
            'viewer-risk',
            'no-quorum',
            'plurality',
            'ended',
          ]);
          expect((addAccessToResources.mock.calls[0] as unknown[])[2]).toBe('vote');
          expect(summary.below_quorum_closing_soon).toEqual([
            { uid: 'sooner-risk', name: 'Steering Election', end_time: at(HOUR_MS), quorum_percentage: 50, votes_needed: 4, not_responded: 9 },
            { uid: 'later-risk', name: 'Steering Election', end_time: at(48 * HOUR_MS), quorum_percentage: 50, votes_needed: 4, not_responded: 13 },
          ]);
          expect(summary).toMatchObject({ active_votes: 7, as_of: '2026-10-09T12:00:00.000Z' });
        } finally {
          vi.restoreAllMocks();
        }
      });

      it('drops every candidate when the writer check fails closed, and skips the check with no candidates', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(NOW_MS);
        try {
          scan([majority('risk', HOUR_MS, 1, 10)]);
          addAccessToResources.mockImplementationOnce(async (_req, resources) => resources.map((row) => ({ ...(row as object), writer: false })));
          // The dropped candidate is still tallied anonymously, so the banner never calls the scope all quiet (#6223).
          expect(await service.getVotesSummary(req, 'project:synthetic')).toMatchObject({
            below_quorum_closing_soon: [],
            closing_soon_awaiting_votes: [],
            closing_soon_unmanaged: 1,
          });
          expect(addAccessToResources).toHaveBeenCalledTimes(1);

          addAccessToResources.mockClear();
          scan([majority('all-voted', HOUR_MS, 10, 10), majority('far', 96 * HOUR_MS, 1, 10)]);
          expect(await service.getVotesSummary(req, 'project:synthetic')).toMatchObject({
            below_quorum_closing_soon: [],
            closing_soon_awaiting_votes: [],
            closing_soon_unmanaged: 0,
          });
          expect(addAccessToResources).not.toHaveBeenCalled();
        } finally {
          vi.restoreAllMocks();
        }
      });

      it('names every voting type closing soon with missing voters, for writers only, with quorum wording only below quorum (#6223)', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(NOW_MS);
        scan([
          majority('ranked', 30 * HOUR_MS, 3, 8, { poll_type: PollType.INSTANT_RUNOFF_VOTE, quorum_percentage: undefined, end_time_timezone: 'Europe/Berlin' }),
          majority('below', HOUR_MS, 1, 10),
          majority('met', 2 * HOUR_MS, 6, 10),
          majority('plurality', 3 * HOUR_MS, 4, 5, { poll_type: PollType.GENERIC, quorum_percentage: undefined }),
          majority('viewer', 4 * HOUR_MS, 1, 10, { poll_type: PollType.GENERIC }),
          majority('all-voted', 5 * HOUR_MS, 10, 10),
          majority('unknown', 6 * HOUR_MS, 1, 10, { total_voting_request_invitations: undefined }),
          majority('passed', -HOUR_MS, 1, 10),
          majority('draft', HOUR_MS, 1, 10, { status: PollStatus.DISABLED }),
        ]);
        addAccessToResources.mockImplementationOnce(async (_req, resources) =>
          resources.map((row) => ({ ...(row as object), writer: (row as { uid: string }).uid !== 'viewer' }))
        );
        try {
          const summary = await service.getVotesSummary(req, `project:${PROJECT_UID}`);

          expect(addAccessToResources).toHaveBeenCalledTimes(1);
          // 'passed' is still a below-quorum candidate (#6781 counts an overdue open vote), but never a closing-soon one.
          expect(addAccessToResources.mock.calls[0][1].map((row) => (row as { uid: string }).uid)).toEqual([
            'ranked',
            'below',
            'met',
            'plurality',
            'viewer',
            'passed',
            'draft',
          ]);
          const entry = (uid: string, offsetMs: number, responses: number, invited: number, needed: number | null) => ({
            uid,
            name: 'Steering Election',
            end_time: at(offsetMs),
            responses,
            invited,
            not_responded: invited - responses,
            votes_needed_for_quorum: needed,
          });
          expect(summary.closing_soon_awaiting_votes).toEqual([
            entry('below', HOUR_MS, 1, 10, 4),
            entry('met', 2 * HOUR_MS, 6, 10, null),
            entry('plurality', 3 * HOUR_MS, 4, 5, null),
            { ...entry('ranked', 30 * HOUR_MS, 3, 8, null), end_time_timezone: 'Europe/Berlin' },
          ]);
          // Turnout counts every open vote with known counts (viewer-only, fully voted and overdue ones included); next close is the earliest future one.
          expect(summary.open_turnout).toEqual({ responses: 26, invited: 63 });
          expect(summary.next_close_time).toBe(at(HOUR_MS));
          // 'unknown' closes in the window with no invited count, so the banner must not call the scope all quiet.
          expect(summary.closing_soon_unknown_counts).toBe(1);
          // 'viewer' closes soon with missing voters but fails the writer check: unnamed, yet tallied so the banner never says all quiet.
          expect(summary.closing_soon_unmanaged).toBe(1);
        } finally {
          vi.restoreAllMocks();
        }
      });

      it('lists managed drafts and votes closed in the last 7 days from the one writer check, counting early closes from their close (#7445)', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(NOW_MS);
        const DAY_MS = 24 * HOUR_MS;
        const draft = (uid: string, extra: Partial<IndexedVote>) => majority(uid, 30 * DAY_MS, 0, 0, { status: PollStatus.DISABLED, ...extra });
        const ended = (uid: string, offsetMs: number, extra: Partial<IndexedVote> = {}) =>
          majority(uid, offsetMs, 5, 10, { status: PollStatus.ENDED, ...extra });
        const rows = [
          draft('draft-new', { last_modified_time: at(-DAY_MS), creation_time: at(-20 * DAY_MS) }),
          draft('draft-old', { creation_time: at(-6 * DAY_MS) }),
          draft('viewer-draft', { creation_time: at(-9 * DAY_MS) }),
          ended('scheduled', -3 * DAY_MS),
          ended('early', 10 * DAY_MS, { early_end_time: at(-DAY_MS) }),
          ended('early-expired', -DAY_MS, { early_end_time: at(-8 * DAY_MS) }),
          ended('expired', -7 * DAY_MS),
          ended('viewer-closed', -HOUR_MS),
        ];
        try {
          scan(rows);
          addAccessToResources.mockImplementationOnce(async (_req, resources) =>
            resources.map((row) => ({ ...(row as object), writer: !(row as { uid: string }).uid.startsWith('viewer') }))
          );
          const summary = await service.getVotesSummary(req, `project:${PROJECT_UID}`);

          expect(addAccessToResources).toHaveBeenCalledTimes(1);
          expect(addAccessToResources.mock.calls[0][1].map((row) => (row as { uid: string }).uid)).toEqual([
            'draft-new',
            'draft-old',
            'viewer-draft',
            'scheduled',
            'early',
            'viewer-closed',
          ]);
          expect(summary.draft_votes).toEqual([
            { uid: 'draft-old', name: 'Steering Election', saved_at: at(-6 * DAY_MS) },
            { uid: 'draft-new', name: 'Steering Election', saved_at: at(-DAY_MS) },
          ]);
          expect(summary.recently_closed_votes).toEqual([
            { uid: 'early', name: 'Steering Election', closed_at: at(-DAY_MS) },
            { uid: 'scheduled', name: 'Steering Election', closed_at: at(-3 * DAY_MS) },
          ]);

          // A failed check marks every row unwritable, so nothing is named.
          scan(rows);
          addAccessToResources.mockImplementationOnce(async (_req, resources) => resources.map((row) => ({ ...(row as object), writer: false })));
          expect(await service.getVotesSummary(req, 'project:synthetic')).toMatchObject({ draft_votes: [], recently_closed_votes: [] });
        } finally {
          vi.restoreAllMocks();
        }
      });

      it('scopes several groups with filters_or, one group with filters', async () => {
        scan([]);
        await service.getVotesSummary(req, 'project:synthetic', ['Board A', ' Board B ', 'Board A']);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: 'project:synthetic',
          filters_or: ['committee_name:Board A', 'committee_name:Board B'],
          type: 'vote',
          page_size: 1000,
        });

        scan([]);
        await service.getVotesSummary(req, 'project:synthetic', ['Board A']);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: 'project:synthetic',
          filters: ['committee_name:Board A'],
          type: 'vote',
          page_size: 1000,
        });
      });
    });

    it('buckets every scoped page into status-tab counts, forwarding name and group upstream', async () => {
      drainPages();
      proxyRequest
        .mockResolvedValueOnce({
          resources: [
            { data: { ...indexRow, status: 'AcTiVe' } },
            { data: { ...indexRow, vote_uid: 'draft', status: 'disabled' } },
            { data: { ...indexRow, vote_uid: 'unknown', status: 'unrecognized' } },
          ],
          page_token: 'next',
        })
        .mockResolvedValueOnce({
          resources: [{ data: { ...indexRow, vote_uid: 'legacy-ended', status: 'ENDED' } }, { data: { ...indexRow, vote_uid: 'ended', status: 'ended' } }],
        });
      expect(await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, 'Steering', ['Synthetic Board'])).toEqual({
        all: 5,
        active: 1,
        disabled: 1,
        ended: 2,
      });
      const upstream = { parent: `project:${PROJECT_UID}`, name: 'Steering', filters: ['committee_name:Synthetic Board'], type: 'vote', page_size: 1000 };
      expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', upstream);
      expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { ...upstream, page_token: 'next' });
      expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
      expect(getProjectsByIds).not.toHaveBeenCalled();
    });

    it.each(['active', 'ENDED', 'unrecognized'])('returns indexed status evidence without altering totals (%s)', async (status) => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: { ...indexRow, vote_uid: 'closed-a', status } }] });
      const counts = await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, undefined, [], undefined, ['closed-a', 'outside-scope']);

      expect(counts.all).toBe(1);
      expect(counts.active).toBe(status === 'active' ? 1 : 0);
      expect(counts.ended).toBe(status === 'ENDED' ? 1 : 0);
      expect(counts.indexed_statuses).toEqual({
        'closed-a': status === 'unrecognized' ? null : status.toLowerCase(),
        'outside-scope': null,
      });
      expect(proxyRequest).toHaveBeenCalledTimes(1);
      expect(proxyRequest.mock.calls[0][4]).not.toHaveProperty('closed_vote_uid');
    });

    it.each(['active', 'ENDED', 'unrecognized'])(
      'reconciles search-excluded closes in the authorized membership without changing totals (%s)',
      async (status) => {
        drainPages();
        proxyRequest
          .mockResolvedValueOnce({ resources: [{ data: { ...indexRow, vote_uid: 'matching', status: 'active' } }] })
          .mockResolvedValueOnce({ resources: [{ data: { ...indexRow, vote_uid: 'closed-a', status } }], page_token: 'next' })
          .mockResolvedValueOnce({ resources: [] });
        const counts = await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, 'unrelated', ['Synthetic Board', 'Synthetic TSC'], undefined, [
          'closed-a',
          'outside-scope',
        ]);
        expect(counts).toEqual({
          all: 1,
          active: 1,
          disabled: 0,
          ended: 0,
          indexed_statuses: { 'closed-a': status === 'unrecognized' ? null : status.toLowerCase(), 'outside-scope': null },
        });
        const membership = {
          parent: `project:${PROJECT_UID}`,
          filters_or: ['committee_name:Synthetic Board', 'committee_name:Synthetic TSC'],
          type: 'vote',
          page_size: 1000,
        };
        expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { ...membership, name: 'unrelated' });
        expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', membership);
        expect(proxyRequest).toHaveBeenNthCalledWith(3, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { ...membership, page_token: 'next' });
      }
    );

    it('preserves searched status evidence when supplementing a second tracked close', async () => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: { ...indexRow, vote_uid: 'closed-a', status: 'active' } }] }).mockResolvedValueOnce({
        resources: [{ data: { ...indexRow, vote_uid: 'closed-a', status: 'ended' } }, { data: { ...indexRow, vote_uid: 'closed-b', status: 'ended' } }],
      });

      expect(await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, 'budget', [], undefined, ['closed-a', 'closed-b'])).toEqual({
        all: 1,
        active: 1,
        disabled: 0,
        ended: 0,
        indexed_statuses: { 'closed-a': 'active', 'closed-b': 'ended' },
      });
      expect(proxyRequest).toHaveBeenCalledTimes(2);
    });

    it('retains Voting Type in search-independent reconciliation', async () => {
      drainPages();
      proxyRequest
        .mockResolvedValueOnce({ resources: [] })
        .mockResolvedValueOnce({ resources: [{ data: { ...indexRow, vote_uid: 'closed-a', status: 'ended', poll_type: PollType.INSTANT_RUNOFF_VOTE } }] });
      expect(await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, 'unrelated', [], PollType.GENERIC, ['closed-a'])).toEqual({
        all: 0,
        active: 0,
        disabled: 0,
        ended: 0,
        indexed_statuses: { 'closed-a': null },
      });
    });

    it('reuses search evidence when every tracked close is present', async () => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: { ...indexRow, vote_uid: 'closed-a', status: 'ENDED' } }] });
      expect(await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, 'budget', [], undefined, ['closed-a'])).toMatchObject({
        all: 1,
        indexed_statuses: { 'closed-a': 'ended' },
      });
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('rejects a failed later reconciliation page instead of claiming fresh counts', async () => {
      drainPages();
      proxyRequest
        .mockResolvedValueOnce({ resources: [] })
        .mockResolvedValueOnce({ resources: [{ data: indexRow }], page_token: 'next' })
        .mockRejectedValueOnce(new Error('reconciliation page failed'));
      await expect(service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, 'unrelated', [], undefined, ['closed-a'])).rejects.toThrow(
        'reconciliation page failed'
      );
    });

    it('omits unset status-count narrowing and rejects a failed later status-counts page', async () => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({ resources: [] });
      expect(await service.getVoteStatusCounts(req, 'project:synthetic')).toEqual({ all: 0, active: 0, disabled: 0, ended: 0 });
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        parent: 'project:synthetic',
        type: 'vote',
        page_size: 1000,
      });
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: indexRow }], page_token: 'next' }).mockRejectedValueOnce(new Error('later page failed'));
      await expect(service.getVoteStatusCounts(req, 'project:synthetic')).rejects.toThrow('later page failed');
    });

    it('sends several groups as filters_or and one group as the unchanged filters clause (#6971)', async () => {
      drainPages();
      proxyRequest.mockResolvedValue({ resources: [{ data: { ...indexRow, committee_name: 'Synthetic Board' } }] });
      try {
        expect(await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, undefined, ['Synthetic Board', ' Synthetic: TSC', 'Synthetic Board'])).toEqual({
          all: 1,
          active: 1,
          disabled: 0,
          ended: 0,
        });
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: `project:${PROJECT_UID}`,
          filters_or: ['committee_name:Synthetic Board', 'committee_name:Synthetic: TSC'],
          type: 'vote',
          page_size: 1000,
        });
        await service.getVoteStatusCounts(req, `project:${PROJECT_UID}`, undefined, ['Synthetic Board', 'Synthetic Board ']);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: `project:${PROJECT_UID}`,
          filters: ['committee_name:Synthetic Board'],
          type: 'vote',
          page_size: 1000,
        });
      } finally {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    it('forwards multi-group filters_or on the list and both count paths, stripping only local status clauses (#6971)', async () => {
      drainPages();
      const filtersOr = ['committee_name:Synthetic Board', 'committee_name:Synthetic TSC'];
      proxyRequest.mockResolvedValue({ resources: [{ data: { ...indexRow, committee_name: 'Synthetic TSC' } }], count: 9 });
      try {
        const parent = `project:${PROJECT_UID}`;
        const list = await service.getVotes(req, { parent, filters_or: filtersOr, filters: 'status:active', page_size: '10' }, { includeProject: false });
        expect(list.data).toHaveLength(1);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent,
          filters_or: filtersOr,
          type: 'vote',
          page_size: 1000,
        });
        expect(await service.getVotesCount(req, { parent, filters_or: filtersOr, filters: ['status:active'] })).toBe(1);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent,
          filters_or: filtersOr,
          type: 'vote',
          page_size: 1000,
        });
        expect(await service.getVotesCount(req, { parent, filters_or: filtersOr })).toBe(9);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', { parent, filters_or: filtersOr, type: 'vote' });
      } finally {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    it('keeps each multi-group tab count equal to its list total with search and Voting Type combined (#6971)', async () => {
      drainPages();
      const row = (uid: string, committee: string, status: string, extra: Record<string, unknown> = {}) => ({
        ...indexRow,
        vote_uid: uid,
        name: 'Steering Election',
        committee_name: committee,
        status,
        ...extra,
      });
      const indexed = [
        row('board-active', 'Synthetic Board', 'active'),
        row('tsc-active-legacy', 'Synthetic TSC', 'AcTiVe'),
        row('tsc-ended', 'Synthetic TSC', 'ended'),
        row('board-draft', 'Synthetic Board', 'disabled'),
        row('board-irv', 'Synthetic Board', 'active', { poll_type: PollType.INSTANT_RUNOFF_VOTE }),
        row('wg-active', 'Synthetic WG', 'active'),
        row('board-budget', 'Synthetic Board', 'active', { name: 'Budget' }),
      ];
      // Upstream semantics: `filters` AND, `filters_or` OR-group ANDed with the rest (query-service template.go).
      const matchesClause = (data: Record<string, unknown>, clause: string) => {
        const separator = clause.indexOf(':');
        return data[clause.slice(0, separator)] === clause.slice(separator + 1);
      };
      proxyRequest.mockImplementation(async (_req: Request, _service: string, path: string, _method: string, params: Record<string, unknown>) => {
        const all = [params['filters']].flat().filter((clause): clause is string => typeof clause === 'string');
        const any = [params['filters_or']].flat().filter((clause): clause is string => typeof clause === 'string');
        const matches = indexed.filter(
          (data) =>
            params['parent'] === `project:${data.project_uid}` &&
            (typeof params['name'] !== 'string' || data.name.includes(params['name'])) &&
            all.every((clause) => matchesClause(data, clause)) &&
            (any.length === 0 || any.some((clause) => matchesClause(data, clause)))
        );
        return path === '/query/resources/count' ? { count: matches.length } : { resources: matches.map((data) => ({ data })) };
      });
      try {
        const parent = `project:${PROJECT_UID}`;
        const groups = ['Synthetic Board', 'Synthetic TSC'];
        const scope = { parent, name: 'Steering', filters_or: groups.map((group) => `committee_name:${group}`) };
        const counts = await service.getVoteStatusCounts(req, parent, 'Steering', groups, PollType.GENERIC);
        expect(counts).toEqual({ all: 4, active: 2, disabled: 1, ended: 1 });
        for (const status of ['active', 'disabled', 'ended'] as const) {
          const query = { ...scope, filters: [`status:${status}`, `poll_type:${PollType.GENERIC}`] };
          expect(await service.getVotesCount(req, query)).toBe(counts[status]);
          const page = await service.getVotes(req, { ...query, page_size: '10' }, { includeProject: false });
          expect(page.data).toHaveLength(counts[status]);
        }
      } finally {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    it.each([
      Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(i), `committee_name:Synthetic Group ${i}`])),
      Array.from({ length: 21 }, (_, i) => `committee_name:Synthetic Group ${i}`),
      [],
      ['committee_name:Synthetic Board', ' '],
      ['committee_name:'],
      ['committee_name: '],
      [':Synthetic Board'],
      ['Synthetic Board'],
      ['committee_name:Synthetic Board', 5],
      5,
    ])('rejects a malformed filters_or before any upstream call (#6971, #7736): %j', async (filtersOr) => {
      const query = { parent: `project:${PROJECT_UID}`, filters_or: filtersOr };
      await expect(service.getVotes(req, query, { includeProject: false })).rejects.toThrow(ServiceValidationError);
      await expect(service.getVotesCount(req, query)).rejects.toThrow(ServiceValidationError);
      expect(proxyRequest).not.toHaveBeenCalled();
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
    });

    it('names the field and the limit when the list or count gets 21 distinct filters_or clauses (#7736)', async () => {
      const query = {
        parent: `project:${PROJECT_UID}`,
        filters_or: Array.from({ length: 21 }, (_, i) => `committee_name:Synthetic Group ${i}`),
      };
      const limitError = {
        statusCode: 400,
        validationErrors: [expect.objectContaining({ field: 'filters_or', message: expect.stringContaining('1 to 20') })],
      };
      await expect(service.getVotes(req, query, { includeProject: false })).rejects.toMatchObject(limitError);
      await expect(service.getVotesCount(req, query)).rejects.toMatchObject(limitError);
    });

    it.each([
      ['20 distinct clauses', []],
      ['an exact duplicate of one of 20 clauses', ['committee_name:Synthetic Group 0']],
      ['a duplicate that differs only by spaces after the colon', ['committee_name:  Synthetic Group 0']],
    ])('accepts %s on the list and count and forwards filters_or unchanged (#7736)', async (_case, duplicates) => {
      const filtersOr = [...Array.from({ length: 20 }, (_, i) => `committee_name:Synthetic Group ${i}`), ...duplicates];
      const expectedFiltersOr = [...filtersOr];
      const parent = `project:${PROJECT_UID}`;
      drainPages();
      proxyRequest.mockResolvedValue({ resources: [], count: 0 });
      try {
        await expect(service.getVotes(req, { parent, filters_or: filtersOr }, { includeProject: false })).resolves.toMatchObject({ data: [] });
        expect(proxyRequest).toHaveBeenLastCalledWith(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          expect.objectContaining({ filters_or: expectedFiltersOr })
        );
        await expect(service.getVotesCount(req, { parent, filters_or: filtersOr })).resolves.toBe(0);
        expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', {
          parent,
          filters_or: expectedFiltersOr,
          type: 'vote',
        });
      } finally {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    it('filters before sorting/slicing and returns a full closing count from the same snapshot', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-09T12:00:00Z'));
      drainPages();
      proxyRequest.mockResolvedValue({
        resources: [
          { data: { ...indexRow, vote_uid: 'far', end_time: '2027-01-01T00:00:00Z' } },
          { data: { ...indexRow, vote_uid: 'older', creation_time: '2026-10-01T00:00:00Z', end_time: '2026-10-10T00:00:00Z' } },
          { data: { ...indexRow, vote_uid: 'newer', creation_time: '2026-10-02T00:00:00Z', end_time: '2026-10-11T00:00:00Z' } },
        ],
      });
      try {
        const query = { parent: 'project:synthetic', name: 'Board', filters: ['status:active'], closing_soon: 'true', page_size: '1' };
        const first = await service.getVotes(req, query, { includeProject: false });
        expect(first).toMatchObject({ total_records: 2, page_token: 'offset:1' });
        expect(first.data.map((vote) => vote.uid)).toEqual(['newer']);
        const second = await service.getVotes(req, { ...query, page_token: first.page_token }, { includeProject: false });
        expect(second.data.map((vote) => vote.uid)).toEqual(['older']);
        expect(second.total_records).toBe(2);
        expect(second.page_token).toBeUndefined();
        expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: query.parent,
          name: query.name,
          type: 'vote',
          page_size: 1000,
        });
        const ordinary = await service.getVotes(req, { closing_soon: 'false' }, { includeProject: false });
        expect(ordinary.data).toHaveLength(3);
        expect(ordinary).not.toHaveProperty('total_records');
      } finally {
        vi.restoreAllMocks();
      }
    });

    it.each(['status:active', ['status:active']])('keeps summary, status counts and paginated shortcuts aligned for filter %j', async (filters) => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-09T12:00:00Z'));
      drainPages();
      const indexed = [
        { ...indexRow, vote_uid: 'canonical', committee_name: 'Synthetic Board', creation_time: '2026-10-02T00:00:00Z', end_time: '2026-10-10T12:00:00Z' },
        {
          ...indexRow,
          vote_uid: 'mixed',
          committee_name: 'Synthetic Board',
          status: 'AcTiVe',
          creation_time: '2026-10-03T00:00:00Z',
          end_time: '2026-10-11T12:00:00Z',
        },
        { ...indexRow, vote_uid: 'overdue', committee_name: 'Synthetic Board', creation_time: '2026-10-01T00:00:00Z', end_time: '2026-10-01T12:00:00Z' },
        { ...indexRow, vote_uid: 'draft', committee_name: 'Synthetic Board', status: 'disabled' },
        { ...indexRow, vote_uid: 'ended', committee_name: 'Synthetic Board', status: 'ended' },
        { ...indexRow, vote_uid: 'legacy-ended', committee_name: 'Synthetic Board', status: 'ENDED' },
        { ...indexRow, vote_uid: 'other-group', committee_name: 'Other Board' },
        { ...indexRow, vote_uid: 'other-project', project_uid: 'synthetic-other-project', committee_name: 'Synthetic Board' },
        { ...indexRow, vote_uid: 'other-name', name: 'Budget', committee_name: 'Synthetic Board', status: 'disabled' },
      ];
      // Enforce the upstream's exact term semantics; returning preselected rows would miss F1.
      proxyRequest.mockImplementation(async (_req: Request, _service: string, path: string, _method: string, params: Record<string, unknown>) => {
        const clauses = [params['filters'], params['filters_all']].flat().filter((clause): clause is string => typeof clause === 'string');
        const matches = indexed.filter((row) => {
          if (params['parent'] !== `project:${row.project_uid}`) return false;
          if (typeof params['name'] === 'string' && !row.name.includes(params['name'])) return false;
          return clauses.every((clause) => {
            const separator = clause.indexOf(':');
            const field = clause.slice(0, separator);
            return row[field as keyof typeof row] === clause.slice(separator + 1);
          });
        });
        if (path === '/query/resources/count') return { count: matches.length };
        const offset = Number(params['page_token'] ?? 0);
        const nextOffset = offset + 2;
        return {
          resources: matches.slice(offset, nextOffset).map((data) => ({ data })),
          page_token: nextOffset < matches.length ? String(nextOffset) : undefined,
        };
      });
      try {
        const query = { parent: `project:${PROJECT_UID}`, name: 'Steering', filters, filters_all: ['committee_name:Synthetic Board'] };
        const originalQuery = structuredClone(query);
        expect(await service.getVotesSummary(req, query.parent, ['Synthetic Board'])).toMatchObject({ active_votes: 3, closing_soon: 2 });
        expect(await service.getVotesCount(req, { ...query, page_token: '2', page_size: '1' })).toBe(3);
        const active = await service.getVotes(req, { ...query, page_size: '2' }, { includeProject: false });
        expect(active.data.map((vote) => vote.uid)).toEqual(['mixed', 'canonical']);
        expect(active.data.map((vote) => vote.status)).toEqual(['active', 'active']);
        expect(active).not.toHaveProperty('total_records');
        const activeTail = await service.getVotes(req, { ...query, page_size: '2', page_token: active.page_token }, { includeProject: false });
        expect(activeTail.data.map((vote) => vote.uid)).toEqual(['overdue']);
        const closing = await service.getVotes(req, { ...query, closing_soon: 'true', page_size: '1' }, { includeProject: false });
        expect(closing.data.map((vote) => vote.uid)).toEqual(['mixed']);
        expect(closing.data[0].status).toBe('active');
        expect(closing.total_records).toBe(2);
        const closingTail = await service.getVotes(
          req,
          { ...query, closing_soon: 'true', page_size: '1', page_token: closing.page_token },
          { includeProject: false }
        );
        expect(closingTail.data.map((vote) => vote.uid)).toEqual(['canonical']);
        expect(closingTail.total_records).toBe(2);
        expect(closingTail.page_token).toBeUndefined();
        // Every status tab's count matches that tab's normalized list total (#3687), including the
        // mixed-case `ENDED` row an exact upstream `status:ended` match would drop.
        const statusCounts = await service.getVoteStatusCounts(req, query.parent, query.name, ['Synthetic Board']);
        expect(statusCounts).toEqual({ all: 6, active: 3, disabled: 1, ended: 2 });
        for (const [status, expectedUids] of [
          ['ended', ['ended', 'legacy-ended']],
          ['disabled', ['draft']],
        ] as const) {
          const scoped = { ...query, filters: [`status:${status}`] };
          expect(await service.getVotesCount(req, scoped)).toBe(statusCounts[status]);
          const page = await service.getVotes(req, { ...scoped, page_size: '10' }, { includeProject: false });
          expect(page.data.map((vote) => vote.uid).sort()).toEqual([...expectedUids]);
          expect(page.data.every((vote) => vote.status === status)).toBe(true);
        }
        expect(query).toEqual(originalQuery);
        expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: query.parent,
          name: query.name,
          filters_all: query.filters_all,
          type: 'vote',
          page_size: 1000,
        });
        expect(proxyRequest.mock.calls.every((call) => call[2] === '/query/resources')).toBe(true);
        expect(getProjectsByIds).not.toHaveBeenCalled();
      } finally {
        vi.restoreAllMocks();
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    it.each([
      ['AcTiVe', 'active'],
      ['ENDED', 'ended'],
      ['DiSaBlEd', 'disabled'],
      ['unrecognized', 'unrecognized'],
    ])('normalizes recognized indexed status %s to %s without inventing unknown statuses', async (status, expected) => {
      fetchAllQueryResources.mockResolvedValueOnce([{ ...indexRow, status }]);
      const result = await service.getVotes(req, { parent: `project:${PROJECT_UID}` }, { includeProject: false });
      expect(result.data[0]).toMatchObject({ uid: INDEX_VOTE_UID, status: expected });
    });

    it.each([undefined, ['committee_name:Synthetic Board'], 'status:archived'])('retains the ordinary upstream count path for filters %j', async (filters) => {
      proxyRequest.mockResolvedValueOnce({ count: 7 });
      const query = { parent: `project:${PROJECT_UID}`, ...(filters && { filters }) };
      expect(await service.getVotesCount(req, query)).toBe(7);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', { ...query, type: 'vote' });
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
    });

    it.each([
      ['status:ended', 'ended'],
      [['status:disabled', 'committee_name:Synthetic Board'], 'disabled'],
      ['status:ENDED', 'ended'],
    ] as const)('drains and normalizes locally for recognized status filter %j', async (filters, status) => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({
        resources: [
          { data: { ...indexRow, vote_uid: 'legacy', status: status.toUpperCase() } },
          { data: { ...indexRow, vote_uid: 'canonical', status } },
          { data: { ...indexRow, vote_uid: 'other', status: 'active' } },
        ],
      });
      try {
        const query = { parent: `project:${PROJECT_UID}`, filters, page_size: '1', page_token: 'offset:1' };
        expect(await service.getVotesCount(req, query)).toBe(2);
        // The status clause is stripped upstream (exact match would drop `legacy`); other clauses stay.
        expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent: query.parent,
          ...(Array.isArray(filters) && { filters: ['committee_name:Synthetic Board'] }),
          type: 'vote',
          page_size: 1000,
        });
        expect(proxyRequest.mock.calls.some((call) => call[2] === '/query/resources/count')).toBe(false);
      } finally {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    describe('Voting Type filter (#6361)', () => {
      const typedRows = [
        { ...indexRow, vote_uid: 'legacy-missing', status: 'active' },
        { ...indexRow, vote_uid: 'legacy-blank', status: 'ENDED', poll_type: ' ' },
        { ...indexRow, vote_uid: 'generic', status: 'ended', poll_type: 'generic' },
        { ...indexRow, vote_uid: 'irv', status: 'active', poll_type: 'instant_runoff_vote' },
        { ...indexRow, vote_uid: 'condorcet', status: 'ended', poll_type: 'CONDORCET_IRV' },
        { ...indexRow, vote_uid: 'unknown', status: 'active', poll_type: 'approval' },
      ];
      const serve = () => {
        drainPages();
        proxyRequest.mockImplementation(async (_req: unknown, _service: string, path: string, _method: string, params: { page_token?: string }) => {
          if (path !== '/query/resources') throw new Error(`unexpected ${path}`);
          return params.page_token
            ? { resources: typedRows.slice(3).map((data) => ({ data })) }
            : { resources: typedRows.slice(0, 3).map((data) => ({ data })), page_token: 'next' };
        });
      };
      const parent = `project:${PROJECT_UID}`;

      afterEach(() => {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      });

      it.each([
        ['generic', ['generic', 'legacy-blank', 'legacy-missing']],
        ['instant_runoff_vote', ['irv']],
        ['condorcet_irv', ['condorcet']],
        ['majority', []],
        ['meek_stv', []],
      ] as const)('drains every page and keeps only %s rows, with matching list and count totals', async (pollType, expectedUids) => {
        serve();
        const query = { parent, filters: [`poll_type:${pollType}`, 'committee_name:Synthetic Board'] };
        const page = await service.getVotes(req, { ...query, page_size: '10' }, { includeProject: false });
        expect(page.data.map((vote) => vote.uid).sort()).toEqual([...expectedUids].sort());
        expect(await service.getVotesCount(req, { ...query, page_size: '1', page_token: 'offset:1' })).toBe(expectedUids.length);
        // The type clause is stripped upstream (an exact match would drop legacy rows); other clauses stay.
        expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          parent,
          filters: ['committee_name:Synthetic Board'],
          type: 'vote',
          page_size: 1000,
        });
        expect(proxyRequest.mock.calls.some((call) => call[2] === '/query/resources/count')).toBe(false);
        expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
      });

      it('intersects Voting Type with a normalized status and pages the filtered set', async () => {
        serve();
        const query = { parent, filters: ['status:ended', 'poll_type:GENERIC'] };
        const first = await service.getVotes(req, { ...query, page_size: '1' }, { includeProject: false });
        const rest = await service.getVotes(req, { ...query, page_size: '1', page_token: first.page_token }, { includeProject: false });
        expect([...first.data, ...rest.data].map((vote) => vote.uid).sort()).toEqual(['generic', 'legacy-blank']);
        expect(rest.page_token).toBeUndefined();
        expect(await service.getVotesCount(req, query)).toBe(2);
        expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { parent, type: 'vote', page_size: 1000 });
      });

      it('narrows status-tab counts by Voting Type and keeps unknown methods under All only', async () => {
        serve();
        expect(await service.getVoteStatusCounts(req, parent, undefined, undefined, PollType.GENERIC)).toEqual({ all: 3, active: 1, disabled: 0, ended: 2 });
        expect(await service.getVoteStatusCounts(req, parent, undefined, undefined, PollType.CONDORCET_IRV)).toEqual({
          all: 1,
          active: 0,
          disabled: 0,
          ended: 1,
        });
        expect(await service.getVoteStatusCounts(req, parent)).toEqual({ all: 6, active: 3, disabled: 0, ended: 3 });
        const all = await service.getVotes(req, { parent, page_size: '10' }, { includeProject: false });
        expect(all.data.map((vote) => vote.uid)).toContain('unknown');
      });

      it.each(['poll_type:approval', 'poll_type:', ['poll_type: ', 'committee_name:Synthetic Board']])(
        'forwards the unrecognized type clause %j on the ordinary upstream count path',
        async (filters) => {
          proxyRequest.mockResolvedValueOnce({ count: 4 });
          const query = { parent, filters };
          expect(await service.getVotesCount(req, query)).toBe(4);
          expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', { ...query, type: 'vote' });
          expect(fetchAllQueryResources).not.toHaveBeenCalled();
        }
      );

      it('rejects an incomplete type-only count instead of returning a partial total', async () => {
        drainPages();
        proxyRequest.mockResolvedValueOnce({ resources: [{ data: indexRow }], page_token: 'next' }).mockRejectedValueOnce(new Error('later page failed'));
        await expect(service.getVotesCount(req, { parent, filters: ['poll_type:generic'] })).rejects.toThrow('later page failed');
        expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
      });
    });

    it('rejects an incomplete Active count instead of returning a partial normalized total', async () => {
      drainPages();
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: indexRow }], page_token: 'next' }).mockRejectedValueOnce(new Error('later page failed'));
      try {
        await expect(service.getVotesCount(req, { parent: `project:${PROJECT_UID}`, filters: ['status:active'] })).rejects.toThrow('later page failed');
        expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
      } finally {
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      }
    });

    it.each(['yes', '', ['true'], ['true', 'false'], true, {}])('rejects malformed closing flags before any upstream work: %j', async (closingSoon) => {
      await expect(service.getVotes(req, { closing_soon: closingSoon })).rejects.toThrow(ServiceValidationError);
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it.each(['bogus', '', 'CLOSING_SOONEST', ['closing_soonest'], ['closing_soonest', 'created_newest'], {}])(
      'rejects an unrecognized sort before any upstream work: %j',
      async (sort) => {
        const error = await service.getVotes(req, { sort }).catch((err: unknown) => err);
        expect(error).toBeInstanceOf(ServiceValidationError);
        expect((error as ServiceValidationError).statusCode).toBe(400);
        expect((error as ServiceValidationError).validationErrors).toEqual([expect.objectContaining({ field: 'sort' })]);
        expect(fetchAllQueryResources).not.toHaveBeenCalled();
        expect(proxyRequest).not.toHaveBeenCalled();
      }
    );

    describe('sort (#6568)', () => {
      const sortCutoff = Date.parse('2026-06-15T12:00:00Z');
      beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(sortCutoff);
      });

      // Drained in name order across two upstream pages; each sort must reorder the whole set before slicing.
      const sortRows: IndexedVote[] = [
        { ...indexRow, vote_uid: 'a-active-late', status: 'active', end_time: '2099-03-01T00:00:00Z', creation_time: '2025-01-01T00:00:00Z' },
        { ...indexRow, vote_uid: 'b-draft', status: 'disabled', end_time: '2099-01-01T00:00:00Z', creation_time: '2025-06-01T00:00:00Z' },
        { ...indexRow, vote_uid: 'c-ended', status: 'ended', end_time: '2025-05-01T00:00:00Z', creation_time: '2025-02-01T00:00:00Z' },
        { ...indexRow, vote_uid: 'd-active-soon', status: 'active', end_time: '2099-02-01T00:00:00Z', creation_time: '2025-03-01T00:00:00Z' },
        // Closed early (#6939): its deadline is later than c-ended's, but it actually closed before c-ended.
        {
          ...indexRow,
          vote_uid: 'e-ended-early',
          status: 'ended',
          end_time: '2025-06-01T00:00:00Z',
          early_end_time: '2025-04-01T00:00:00Z',
          creation_time: '2025-04-01T00:00:00Z',
        },
      ] as IndexedVote[];

      afterEach(() => {
        vi.useRealTimers();
        proxyRequest.mockReset();
        fetchAllQueryResources.mockReset();
      });

      const readAllPages = async (sort: string): Promise<string[]> => {
        drainPages();
        proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, _path: unknown, _method: unknown, params: { page_token?: string }) =>
          params.page_token
            ? { resources: sortRows.slice(2).map((data) => ({ data })), page_token: undefined }
            : { resources: sortRows.slice(0, 2).map((data) => ({ data })), page_token: 'upstream-cursor-2' }
        );
        const first = await service.getVotes(req, { parent: `project:${PROJECT_UID}`, sort, page_size: '2' }, { includeProject: false });
        expect(first.page_token).toBe('offset:2');
        expect(first.sort_as_of).toBe(sortCutoff);
        const second = await service.getVotes(
          req,
          { parent: `project:${PROJECT_UID}`, sort, page_size: '2', page_token: first.page_token },
          { includeProject: false }
        );
        expect(second.page_token).toBe('offset:4');
        const third = await service.getVotes(
          req,
          { parent: `project:${PROJECT_UID}`, sort, page_size: '2', page_token: second.page_token },
          { includeProject: false }
        );
        expect(third.page_token).toBeUndefined();
        return [...first.data, ...second.data, ...third.data].map((vote) => vote.uid);
      };

      it.each([
        ['closing_soonest', ['d-active-soon', 'a-active-late', 'e-ended-early', 'c-ended', 'b-draft']],
        ['closing_latest', ['a-active-late', 'd-active-soon', 'e-ended-early', 'c-ended', 'b-draft']],
        ['recently_closed', ['c-ended', 'e-ended-early', 'd-active-soon', 'a-active-late', 'b-draft']],
        ['created_newest', ['b-draft', 'e-ended-early', 'd-active-soon', 'c-ended', 'a-active-late']],
        ['created_oldest', ['a-active-late', 'c-ended', 'd-active-soon', 'e-ended-early', 'b-draft']],
        // #6781: no row has counts, so every vote falls back to Closing soonest order.
        ['lowest_turnout', ['d-active-soon', 'a-active-late', 'e-ended-early', 'c-ended', 'b-draft']],
      ])('%s orders the full drained set before slicing pages', async (sort, expected) => {
        expect(await readAllPages(sort)).toEqual(expected);
      });

      it('lowest_turnout ranks open votes with known counts by response rate, lowest first (#6781)', async () => {
        drainPages();
        const counted = sortRows.map((row) => {
          if (row.vote_uid === 'd-active-soon') return { ...row, num_response_received: 9, total_voting_request_invitations: 10 };
          if (row.vote_uid === 'a-active-late') return { ...row, num_response_received: 1, total_voting_request_invitations: 10 };
          return row;
        });
        proxyRequest.mockResolvedValue({ resources: counted.map((data) => ({ data })), page_token: undefined });

        const result = await service.getVotes(req, { parent: `project:${PROJECT_UID}`, sort: 'lowest_turnout' }, { includeProject: false });

        expect(result.data.map((vote) => vote.uid)).toEqual(['a-active-late', 'd-active-soon', 'e-ended-early', 'c-ended', 'b-draft']);
      });

      it('keeps the canonical recency order when sort is absent', async () => {
        drainPages();
        proxyRequest.mockResolvedValue({ resources: sortRows.map((data) => ({ data })), page_token: undefined });

        const result = await service.getVotes(req, { parent: `project:${PROJECT_UID}` }, { includeProject: false });

        // Active first by creation_time desc, then the rest by creation_time desc.
        expect(result.data.map((vote) => vote.uid)).toEqual(['d-active-soon', 'a-active-late', 'b-draft', 'e-ended-early', 'c-ended']);
      });

      it('never forwards sort upstream', async () => {
        drainPages();
        proxyRequest.mockResolvedValue({ resources: [], page_token: undefined });

        await service.getVotes(req, { parent: 'project:abc', sort: 'created_newest' }, { includeProject: false });

        expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { parent: 'project:abc', type: 'vote', page_size: 1000 });
      });
    });

    it('enriches an index row carrying only project_uid with the canonical project fields', async () => {
      fetchAllQueryResources.mockResolvedValue([indexRow]);
      getProjectsByIds.mockResolvedValue(new Map([[PROJECT_UID, project]]));
      computeIsFoundation.mockReturnValue(true);

      const result = await service.getVotes(req);

      expect(getProjectsByIds).toHaveBeenCalledWith(req, [PROJECT_UID]);
      expect(computeIsFoundation).toHaveBeenCalledWith(project);
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({
        uid: INDEX_VOTE_UID,
        project_uid: PROJECT_UID,
        project_slug: 'acme-project',
        project_name: 'Acme Project',
        is_foundation: true,
        parent_project_uid: project.parent_uid,
      });
      // normalizeIndexedVote maps the indexer's vote_uid onto uid and strips the alias.
      expect(result.data[0]).not.toHaveProperty('vote_uid');
    });

    it('leaves the row unenriched when the project lookup misses, preserving the flat-URL fallback', async () => {
      fetchAllQueryResources.mockResolvedValue([indexRow]);
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getVotes(req);

      expect(result.data[0]).not.toHaveProperty('project_slug');
      expect(result.data[0]).not.toHaveProperty('is_foundation');
    });

    it('skips project enrichment entirely when includeProject is false', async () => {
      fetchAllQueryResources.mockResolvedValue([indexRow]);

      const result = await service.getVotes(req, {}, { includeProject: false });

      expect(getProjectsByIds).not.toHaveBeenCalled();
      expect(computeIsFoundation).not.toHaveBeenCalled();
      expect(result.data[0]).not.toHaveProperty('project_slug');
      expect(result.data[0]).not.toHaveProperty('is_foundation');
      expect(result.data[0]).not.toHaveProperty('parent_project_uid');
    });

    it('assembles the canonical active-first, creation_time-desc order across multiple upstream pages', async () => {
      // Upstream returns its default name_asc order (Alpha, Middling, Zebra) split across two pages.
      drainPages();
      proxyRequest
        .mockResolvedValueOnce({
          resources: [
            {
              data: {
                vote_uid: 'alpha-active',
                name: 'Alpha Active',
                status: 'active',
                creation_time: '2025-06-01T00:00:00Z',
                project_uid: PROJECT_UID,
                end_time: '2099-01-01T00:00:00Z',
              },
            },
            {
              data: {
                vote_uid: 'middling-ended',
                name: 'Middling Ended',
                status: 'ended',
                creation_time: '2025-06-10T00:00:00Z',
                project_uid: PROJECT_UID,
                end_time: '2025-07-01T00:00:00Z',
              },
            },
          ],
          page_token: 'upstream-cursor-2',
        })
        .mockResolvedValueOnce({
          resources: [
            {
              data: {
                vote_uid: 'zebra-active',
                name: 'Zebra Active',
                status: 'active',
                creation_time: '2025-05-01T00:00:00Z',
                project_uid: PROJECT_UID,
                end_time: '2099-01-01T00:00:00Z',
              },
            },
          ],
          page_token: undefined,
        });
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getVotes(req, { parent: `project:${PROJECT_UID}` });

      // Active tier first (newest creation_time first within it), then ended — the drained
      // name_asc order (alpha, middling, zebra) must not leak through.
      expect(result.data.map((v) => v.uid)).toEqual(['alpha-active', 'zebra-active', 'middling-ended']);
      // The drain loop threads the upstream cursor and pins the GH-1558 fixed upstream page size.
      expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        parent: `project:${PROJECT_UID}`,
        type: 'vote',
        page_size: 1000,
      });
      expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        parent: `project:${PROJECT_UID}`,
        type: 'vote',
        page_size: 1000,
        page_token: 'upstream-cursor-2',
      });
    });

    it('forwards filters/name/parent/tags upstream while stripping client page_size, page_token, and order', async () => {
      drainPages();
      proxyRequest.mockResolvedValue({ resources: [], page_token: undefined });

      await service.getVotes(req, {
        parent: 'project:abc',
        tags: 'committee_uid:c1',
        name: 'steering',
        filters: ['status:active', 'committee_name:Synthetic Board'],
        filters_or: ['user_email:a@example.org'],
        page_size: '10',
        page_token: 'offset:20',
        order: 'updated_at.desc',
      });

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        parent: 'project:abc',
        tags: 'committee_uid:c1',
        name: 'steering',
        filters: ['committee_name:Synthetic Board'],
        filters_or: ['user_email:a@example.org'],
        type: 'vote',
        page_size: 1000,
      });
    });

    it('slices the sorted set by the client page_size and round-trips the opaque offset token', async () => {
      const rows = ['2025-06-04', '2025-06-03', '2025-06-02', '2025-06-01'].map((day, i) => ({
        vote_uid: `v-${i}`,
        name: `Vote ${i}`,
        status: 'ended',
        creation_time: `${day}T00:00:00Z`,
        project_uid: PROJECT_UID,
        end_time: '2025-07-01T00:00:00Z',
      }));
      fetchAllQueryResources.mockResolvedValue(rows);
      getProjectsByIds.mockResolvedValue(new Map());

      const first = await service.getVotes(req, { page_size: '2' });
      expect(first.data.map((v) => v.uid)).toEqual(['v-0', 'v-1']);
      expect(first.page_token).toBe('offset:2');

      const second = await service.getVotes(req, { page_size: '2', page_token: first.page_token });
      expect(second.data.map((v) => v.uid)).toEqual(['v-2', 'v-3']);
      expect(second.page_token).toBeUndefined();
    });

    it('defaults to a 50-row page when the client omits page_size', async () => {
      const rows = Array.from({ length: 51 }, (_, i) => ({
        vote_uid: `v-${String(i).padStart(2, '0')}`,
        name: `Vote ${i}`,
        status: 'ended',
        creation_time: `2025-06-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
        project_uid: PROJECT_UID,
        end_time: '2025-07-01T00:00:00Z',
      }));
      fetchAllQueryResources.mockResolvedValue(rows);
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getVotes(req);

      expect(result.data).toHaveLength(50);
      expect(result.page_token).toBe('offset:50');
    });

    it('rejects an explicit-but-malformed page_token with a 400 instead of silently restarting at page 1', async () => {
      const rows = [
        { vote_uid: 'v-0', name: 'A', status: 'ended', creation_time: '2025-06-02T00:00:00Z', project_uid: PROJECT_UID, end_time: '2025-07-01T00:00:00Z' },
        { vote_uid: 'v-1', name: 'B', status: 'ended', creation_time: '2025-06-01T00:00:00Z', project_uid: PROJECT_UID, end_time: '2025-07-01T00:00:00Z' },
      ];
      fetchAllQueryResources.mockResolvedValue(rows);
      getProjectsByIds.mockResolvedValue(new Map());

      await expect(service.getVotes(req, { page_size: '1', page_token: 'not-an-offset' })).rejects.toThrow(ServiceValidationError);
    });

    it('rejects an offset page_token whose digits overflow a safe integer instead of answering an empty terminal page', async () => {
      const rows = [
        { vote_uid: 'v-0', name: 'A', status: 'ended', creation_time: '2025-06-02T00:00:00Z', project_uid: PROJECT_UID, end_time: '2025-07-01T00:00:00Z' },
      ];
      fetchAllQueryResources.mockResolvedValue(rows);
      getProjectsByIds.mockResolvedValue(new Map());

      // 400 nines: parseInt overflows float64 to Infinity — slice() would return [] with no continuation.
      await expect(service.getVotes(req, { page_token: `offset:${'9'.repeat(400)}` })).rejects.toThrow(ServiceValidationError);
    });

    it('caps a client page_size at the upstream max so one response cannot pull an unbounded slice', async () => {
      const rows = Array.from({ length: 1001 }, (_, i) => ({
        vote_uid: `v-${String(i).padStart(4, '0')}`,
        name: `Vote ${i}`,
        status: 'ended',
        creation_time: `2025-06-${String((i % 28) + 1).padStart(2, '0')}T00:00:00Z`,
        project_uid: PROJECT_UID,
        end_time: '2025-07-01T00:00:00Z',
      }));
      fetchAllQueryResources.mockResolvedValue(rows);
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getVotes(req, { page_size: '5000' });

      expect(result.data).toHaveLength(1000);
      expect(result.page_token).toBe('offset:1000');
    });

    it('drains with failOnPartial so a failed later page surfaces as an error instead of a silently truncated list', async () => {
      drainPages();
      proxyRequest.mockRejectedValueOnce(new Error('upstream 500'));

      await expect(service.getVotes(req)).rejects.toThrow('upstream 500');
      // The behavioral contract is the helper's own (tested there); here we pin the wiring.
      expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
    });

    it('enriches only the returned slice, not the full drained set', async () => {
      const rows = [
        { vote_uid: 'v-0', name: 'A', status: 'ended', creation_time: '2025-06-03T00:00:00Z', project_uid: 'p-0', end_time: '2025-07-01T00:00:00Z' },
        { vote_uid: 'v-1', name: 'B', status: 'ended', creation_time: '2025-06-02T00:00:00Z', project_uid: 'p-1', end_time: '2025-07-01T00:00:00Z' },
        { vote_uid: 'v-2', name: 'C', status: 'ended', creation_time: '2025-06-01T00:00:00Z', project_uid: 'p-2', end_time: '2025-07-01T00:00:00Z' },
      ];
      fetchAllQueryResources.mockResolvedValue(rows);
      getProjectsByIds.mockResolvedValue(new Map());

      await service.getVotes(req, { page_size: '2' });

      expect(getProjectsByIds).toHaveBeenCalledWith(req, ['p-0', 'p-1']);
    });
  });

  describe('getVotesUpstreamPage', () => {
    it('forwards caller params verbatim and returns the raw upstream cursor (committee-activity contract)', async () => {
      const row = { vote_uid: 'v-0', name: 'A', status: 'ended', project_uid: 'p-0', end_time: '2025-07-01T00:00:00Z' };
      proxyRequest.mockResolvedValue({ resources: [{ data: row }], page_token: 'upstream-cursor' });

      const result = await service.getVotesUpstreamPage(
        req,
        { tags: 'committee_uid:c1', page_size: 40, sort: 'updated_desc', date_field: 'last_modified_time', date_to: '2025-06-01T00:00:00Z' },
        { includeProject: false }
      );

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        tags: 'committee_uid:c1',
        page_size: 40,
        sort: 'updated_desc',
        date_field: 'last_modified_time',
        date_to: '2025-06-01T00:00:00Z',
        type: 'vote',
      });
      expect(result.page_token).toBe('upstream-cursor');
      expect(result.data[0].uid).toBe('v-0');
    });
  });

  describe('getMyVotes', () => {
    const MY_VOTE_UID = 'v0000000-0000-0000-0000-00000000d102';
    const PROJECT_UID = voteFixture.project_uid;
    const detailVote = {
      uid: MY_VOTE_UID,
      name: 'Board Ratification',
      status: 'active',
      project_uid: PROJECT_UID,
      end_time: '2099-06-01T18:00:00Z',
    };
    const project = { uid: PROJECT_UID, slug: 'acme-project', name: 'Acme Project', parent_uid: 'p0000000-0000-0000-0000-00000000d000' };

    beforeEach(() => {
      getUsernameFromAuth.mockResolvedValue('spec-user');
      getEffectiveEmail.mockReturnValue('spec-user@example.org');
    });

    it('enriches the per-uid vote details with the same canonical project fields', async () => {
      fetchAllQueryResources.mockResolvedValue([
        { vote_uid: MY_VOTE_UID, vote_status: IndexedVoteResponseStatus.RESPONDED, user_email: 'spec-user@example.org' },
      ]);
      proxyRequest.mockResolvedValue(detailVote);
      getProjectsByIds.mockResolvedValue(new Map([[PROJECT_UID, project]]));
      computeIsFoundation.mockReturnValue(true);

      const { votes, complete } = await service.getMyVotes(req);
      expect(complete).toBe(true);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${MY_VOTE_UID}`, 'GET');
      expect(getProjectsByIds).toHaveBeenCalledWith(req, [PROJECT_UID]);
      expect(votes).toHaveLength(1);
      expect(votes[0]).toMatchObject({
        uid: MY_VOTE_UID,
        project_slug: 'acme-project',
        project_name: 'Acme Project',
        is_foundation: true,
        parent_project_uid: project.parent_uid,
      });
    });

    it.each([IndexedVoteResponseStatus.AWAITING_RESPONSE, IndexedVoteResponseStatus.RESPONDED])(
      'excludes removed invitations regardless of ballot status: %s',
      async (voteStatus) => {
        fetchAllQueryResources.mockResolvedValue([{ vote_uid: MY_VOTE_UID, username: 'spec-user', vote_status: voteStatus, voter_removed: true }]);

        await expect(service.getMyVotes(req)).resolves.toEqual({ votes: [], complete: true });
        expect(proxyRequest).not.toHaveBeenCalled();
        expect(getProjectsByIds).not.toHaveBeenCalled();
      }
    );

    it('uses only current invitations for the feed and response status after a re-invitation', async () => {
      fetchAllQueryResources.mockResolvedValue([
        { vote_uid: 'removed-vote', username: 'spec-user', voter_removed: true },
        { vote_uid: MY_VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.RESPONDED, voter_removed: true },
        { vote_uid: MY_VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE, voter_removed: false },
      ]);
      proxyRequest.mockResolvedValue(detailVote);
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getMyVotes(req);

      expect(result.complete).toBe(true);
      expect(result.votes).toEqual([expect.objectContaining({ uid: MY_VOTE_UID, response_status: VoteResponseStatus.AWAITING_RESPONSE })]);
      expect(proxyRequest).toHaveBeenCalledTimes(1);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${MY_VOTE_UID}`, 'GET');
    });

    describe('response_status tri-state (#6940)', () => {
      const SUBMITTED_AT = '2026-10-02T09:30:00Z';
      const email = { user_email: 'spec-user@example.org' };
      const username = { username: 'spec-user' };

      it.each([
        [
          'ended with a submission time',
          [{ ...username, vote_status: IndexedVoteResponseStatus.ENDED, vote_creation_time: SUBMITTED_AT }],
          VoteResponseStatus.RESPONDED,
        ],
        [
          'ended without a submission time (ITX: submitted before the vote closed)',
          [{ ...username, vote_status: IndexedVoteResponseStatus.ENDED }],
          VoteResponseStatus.RESPONDED,
        ],
        ['responded without a submission time', [{ ...username, vote_status: IndexedVoteResponseStatus.RESPONDED }], VoteResponseStatus.RESPONDED],
        [
          'awaiting with a submission time',
          [{ ...username, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE, vote_creation_time: SUBMITTED_AT }],
          VoteResponseStatus.RESPONDED,
        ],
        [
          'awaiting without a submission time',
          [{ ...username, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }],
          VoteResponseStatus.AWAITING_RESPONSE,
        ],
        [
          'awaiting after the poll ended',
          [{ ...username, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE_BUT_POLL_ENDED }],
          VoteResponseStatus.AWAITING_RESPONSE,
        ],
        [
          'an email row responded and a username row awaiting',
          [
            { ...email, vote_status: IndexedVoteResponseStatus.RESPONDED },
            { ...username, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE },
          ],
          VoteResponseStatus.RESPONDED,
        ],
        [
          'an email row awaiting and a username row responded',
          [
            { ...email, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE },
            { ...username, vote_status: IndexedVoteResponseStatus.RESPONDED },
          ],
          VoteResponseStatus.RESPONDED,
        ],
        [
          'an unknown row beside an awaiting row',
          [
            { ...email, vote_status: 'withdrawn' },
            { ...username, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE },
          ],
          VoteResponseStatus.AWAITING_RESPONSE,
        ],
      ])('decorates %s as %s', async (_label, rows, expected) => {
        fetchAllQueryResources.mockResolvedValue(rows.map((row) => ({ vote_uid: MY_VOTE_UID, ...row })));
        proxyRequest.mockResolvedValue(detailVote);
        getProjectsByIds.mockResolvedValue(new Map());

        const { votes } = await service.getMyVotes(req);

        expect(votes).toEqual([expect.objectContaining({ uid: MY_VOTE_UID, response_status: expected })]);
      });

      it.each([
        ['an unknown status', [{ ...username, vote_status: 'withdrawn' }]],
        ['no status', [{ ...username }]],
        [
          'a removed responded row beside a current row with no status',
          [
            { ...username, vote_status: IndexedVoteResponseStatus.RESPONDED, voter_removed: true },
            { ...email, voter_removed: false },
          ],
        ],
      ])('leaves response_status absent for %s, so neither response tab claims it', async (_label, rows) => {
        fetchAllQueryResources.mockResolvedValue(rows.map((row) => ({ vote_uid: MY_VOTE_UID, ...row })));
        proxyRequest.mockResolvedValue(detailVote);
        getProjectsByIds.mockResolvedValue(new Map());

        const { votes, complete } = await service.getMyVotes(req);

        expect(complete).toBe(true);
        expect(votes).toHaveLength(1);
        expect(votes[0].uid).toBe(MY_VOTE_UID);
        expect(votes[0]).not.toHaveProperty('response_status');
      });
    });

    describe('response_submitted_at (#6220)', () => {
      const EARLY = '2026-10-01T08:00:00Z';
      const LATE = '2026-10-03T17:45:00Z';
      const LATER = '2026-10-05T12:00:00Z';
      const own = { username: 'spec-user' };
      const ownEmail = { user_email: 'spec-user@example.org' };

      const loadMyVote = async (rows: Record<string, unknown>[]): Promise<Vote> => {
        fetchAllQueryResources.mockResolvedValue(rows.map((row) => ({ vote_uid: MY_VOTE_UID, ...row })));
        proxyRequest.mockResolvedValue(detailVote);
        getProjectsByIds.mockResolvedValue(new Map());
        const { votes } = await service.getMyVotes(req);
        expect(votes).toHaveLength(1);
        return votes[0];
      };

      it('returns the latest ballot time across the viewer canonical and legacy rows', async () => {
        fetchAllQueryResources.mockResolvedValue([
          { vote_uid: MY_VOTE_UID, ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: EARLY },
          { poll_id: MY_VOTE_UID, ...ownEmail, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: LATE },
        ]);
        proxyRequest.mockResolvedValue(detailVote);
        getProjectsByIds.mockResolvedValue(new Map());

        const { votes, complete } = await service.getMyVotes(req);

        expect(complete).toBe(true);
        expect(votes).toEqual([
          expect.objectContaining({ uid: MY_VOTE_UID, response_status: VoteResponseStatus.RESPONDED, response_submitted_at: '2026-10-03T17:45:00.000Z' }),
        ]);
      });

      it("ignores another voter's later ballot that the identity re-check drops", async () => {
        const vote = await loadMyVote([
          { ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: EARLY },
          { username: 'other-voter', user_email: 'other-voter@example.org', vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: LATER },
        ]);

        expect(vote.response_submitted_at).toBe('2026-10-01T08:00:00.000Z');
      });

      it('ignores a later ballot on a removed invitation', async () => {
        const vote = await loadMyVote([
          { ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: EARLY },
          { ...ownEmail, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: LATER, voter_removed: true },
        ]);

        expect(vote.response_submitted_at).toBe('2026-10-01T08:00:00.000Z');
      });

      it.each([
        ['an awaiting ballot', [{ ...own, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }]],
        ['an unknown response', [{ ...own, vote_status: 'withdrawn' }]],
        ['a responded row with no ballot time', [{ ...own, vote_status: IndexedVoteResponseStatus.RESPONDED }]],
        ['an ended row with no ballot time', [{ ...own, vote_status: IndexedVoteResponseStatus.ENDED }]],
        ['a responded row with an unparseable ballot time', [{ ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: 'not-a-date' }]],
      ])('leaves it absent for %s', async (_label, rows) => {
        const vote = await loadMyVote(rows);

        expect(vote).not.toHaveProperty('response_submitted_at');
      });

      it('leaves it absent after a partial response scan, which may hide a later change', async () => {
        fetchAllQueryResources.mockImplementationOnce((_req: unknown, _fetchPage: unknown, options?: { onPartial?: () => void }) => {
          options?.onPartial?.();
          return Promise.resolve([{ vote_uid: MY_VOTE_UID, ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: LATE }]);
        });
        proxyRequest.mockResolvedValue(detailVote);
        getProjectsByIds.mockResolvedValue(new Map());

        const { votes, complete } = await service.getMyVotes(req);

        expect(complete).toBe(false);
        expect(votes[0].response_status).toBe(VoteResponseStatus.RESPONDED);
        expect(votes[0]).not.toHaveProperty('response_submitted_at');
      });

      it('leaves it absent in Admin Mode while keeping response_status', async () => {
        req.impersonationActive = true;

        const vote = await loadMyVote([{ ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: LATE }]);

        expect(vote.response_status).toBe(VoteResponseStatus.RESPONDED);
        expect(vote).not.toHaveProperty('response_submitted_at');
      });

      it("still returns the viewer's own ballot time on a pseudo-anonymous vote", async () => {
        fetchAllQueryResources.mockResolvedValue([
          { vote_uid: MY_VOTE_UID, ...own, vote_status: IndexedVoteResponseStatus.RESPONDED, vote_creation_time: LATE },
        ]);
        proxyRequest.mockResolvedValue({ ...detailVote, pseudo_anonymity: true });
        getProjectsByIds.mockResolvedValue(new Map());

        const { votes } = await service.getMyVotes(req);

        expect(votes[0]).toMatchObject({ pseudo_anonymity: true, response_submitted_at: '2026-10-03T17:45:00.000Z' });
      });
    });

    describe('response_can_change (#7280)', () => {
      const responded = { uid: 'ballot-1', username: 'spec-user', vote_status: IndexedVoteResponseStatus.RESPONDED };
      const changeableVote = { ...detailVote, allow_vote_change: true };

      const loadMyVote = async (rows: Record<string, unknown>[], voteDetail: Record<string, unknown> = changeableVote): Promise<Vote> => {
        fetchAllQueryResources.mockResolvedValue(rows.map((row) => (row['poll_id'] ? row : { vote_uid: MY_VOTE_UID, ...row })));
        proxyRequest.mockResolvedValue(voteDetail);
        getProjectsByIds.mockResolvedValue(new Map());
        const { votes } = await service.getMyVotes(req);
        expect(votes).toHaveLength(1);
        return votes[0];
      };

      it.each<[string, Record<string, unknown>[], Record<string, unknown>]>([
        ['a current responded row', [responded], changeableVote],
        ['a pseudo-anonymous vote', [responded], { ...changeableVote, pseudo_anonymity: true }],
        ['a legacy poll_id row', [{ ...responded, uid: undefined, vote_id: 'ballot-1', poll_id: MY_VOTE_UID }], changeableVote],
        ['a responded row beside a removed one', [{ ...responded, uid: 'ballot-0', voter_removed: true }, responded], changeableVote],
        [
          'a responded row beside an unsubmitted one',
          [{ ...responded, uid: 'ballot-0', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }, responded],
          changeableVote,
        ],
      ])('confirms it for %s on an open vote that allows changes', async (_label, rows, voteDetail) => {
        const vote = await loadMyVote(rows, voteDetail);

        expect(vote).toMatchObject({ response_status: VoteResponseStatus.RESPONDED, response_can_change: true });
      });

      it.each<[string, Record<string, unknown>]>([
        ['a locked vote', { ...changeableVote, allow_vote_change: false }],
        ['a missing setting', detailVote],
        ['a past deadline', { ...changeableVote, end_time: '2020-01-01T00:00:00Z' }],
        ['an ended vote', { ...changeableVote, status: 'ended' }],
        ['an upstream value on a locked vote', { ...changeableVote, allow_vote_change: false, response_can_change: true }],
      ])('leaves it absent for %s', async (_label, voteDetail) => {
        const vote = await loadMyVote([responded], voteDetail);

        expect(vote.response_status).toBe(VoteResponseStatus.RESPONDED);
        expect(vote).not.toHaveProperty('response_can_change');
      });

      it.each<[string, Record<string, unknown>[]]>([
        ['an awaiting row', [{ ...responded, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }]],
        ['an ended row', [{ ...responded, vote_status: IndexedVoteResponseStatus.ENDED }]],
        [
          'an awaiting row that only a timestamp marks as submitted',
          [{ ...responded, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE, vote_creation_time: '2026-10-01T08:00:00Z' }],
        ],
        ['a responded row without its own id', [{ ...responded, uid: undefined }]],
        [
          'a removed responded row beside a current awaiting one',
          [
            { ...responded, voter_removed: true },
            { ...responded, uid: 'ballot-2', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE },
          ],
        ],
        ['an ended row before a responded one', [{ ...responded, uid: 'ballot-0', vote_status: IndexedVoteResponseStatus.ENDED }, responded]],
        ['an ended row after a responded one', [responded, { ...responded, uid: 'ballot-2', vote_status: IndexedVoteResponseStatus.ENDED }]],
        [
          'a timestamp-only submitted row beside a responded legacy poll_id row',
          [
            { ...responded, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE, vote_creation_time: '2026-10-01T08:00:00Z' },
            { ...responded, uid: 'ballot-2', poll_id: MY_VOTE_UID },
          ],
        ],
        ['an unknown response, ignoring an upstream value', [{ ...responded, vote_status: 'withdrawn' }]],
      ])('leaves it absent for %s', async (_label, rows) => {
        const vote = await loadMyVote(rows, { ...changeableVote, response_can_change: true });

        expect(vote).not.toHaveProperty('response_can_change');
      });

      it('leaves it absent after a partial response scan', async () => {
        fetchAllQueryResources.mockImplementationOnce((_req: unknown, _fetchPage: unknown, options?: { onPartial?: () => void }) => {
          options?.onPartial?.();
          return Promise.resolve([{ vote_uid: MY_VOTE_UID, ...responded }]);
        });
        proxyRequest.mockResolvedValue(changeableVote);
        getProjectsByIds.mockResolvedValue(new Map());

        const { votes, complete } = await service.getMyVotes(req);

        expect(complete).toBe(false);
        expect(votes[0].response_status).toBe(VoteResponseStatus.RESPONDED);
        expect(votes[0]).not.toHaveProperty('response_can_change');
      });

      it('leaves it absent in Admin Mode', async () => {
        req.impersonationActive = true;

        const vote = await loadMyVote([responded]);

        expect(vote.response_status).toBe(VoteResponseStatus.RESPONDED);
        expect(vote).not.toHaveProperty('response_can_change');
      });

      it('confirms eligibility without reading any ballot', async () => {
        const vote = await loadMyVote([responded]);

        expect(vote.response_can_change).toBe(true);
        expect(proxyRequest.mock.calls.map((call) => call[2])).toEqual([`/votes/${MY_VOTE_UID}`]);
      });
    });

    it('orders by the canonical recency comparator — active tier first, creation_time desc within it (GH-1558)', async () => {
      // end_time desc (the pre-GH-1558 inline sort) would put UID_B before UID_A; creation_time desc must win.
      const UID_A = 'v0000000-0000-0000-0000-00000000d201';
      const UID_B = 'v0000000-0000-0000-0000-00000000d202';
      const UID_C = 'v0000000-0000-0000-0000-00000000d203';
      const details: Record<string, object> = {
        [UID_A]: {
          uid: UID_A,
          name: 'Active Newer',
          status: 'active',
          creation_time: '2025-06-01T00:00:00Z',
          end_time: '2099-01-01T00:00:00Z',
          project_uid: PROJECT_UID,
        },
        [UID_B]: {
          uid: UID_B,
          name: 'Active Older',
          status: 'active',
          creation_time: '2025-01-01T00:00:00Z',
          end_time: '2099-12-01T00:00:00Z',
          project_uid: PROJECT_UID,
        },
        [UID_C]: {
          uid: UID_C,
          name: 'Ended Newest',
          status: 'ended',
          creation_time: '2025-12-01T00:00:00Z',
          end_time: '2025-12-31T00:00:00Z',
          project_uid: PROJECT_UID,
        },
      };
      fetchAllQueryResources.mockResolvedValue([
        { vote_uid: UID_A, username: 'spec-user' },
        { vote_uid: UID_B, username: 'spec-user' },
        { vote_uid: UID_C, username: 'spec-user' },
      ]);
      proxyRequest.mockImplementation((_req: unknown, _service: string, path: string) => Promise.resolve(details[path.replace('/votes/', '')]));
      getProjectsByIds.mockResolvedValue(new Map());

      const { votes, complete } = await service.getMyVotes(req);
      expect(complete).toBe(true);

      expect(votes.map((v) => v.uid)).toEqual([UID_A, UID_B, UID_C]);
    });

    it('keys legacy poll_id-only rows by the v1 parent alias, matching Pending Actions (GH #2985)', async () => {
      // vote_uid absent on a legacy row: poll_id (parent v1 alias) must key both the detail list
      // and the responded set, or My Votes and Pending Actions diverge on the same row.
      fetchAllQueryResources.mockResolvedValue([
        { poll_id: 'poll-v1-9', vote_status: IndexedVoteResponseStatus.RESPONDED, user_email: 'spec-user@example.org' },
      ]);
      proxyRequest.mockResolvedValue(detailVote);
      getProjectsByIds.mockResolvedValue(new Map());

      const { votes, complete } = await service.getMyVotes(req);
      expect(complete).toBe(true);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/poll-v1-9', 'GET');
      expect(votes[0]).toMatchObject({ response_status: VoteResponseStatus.RESPONDED });
    });

    it('returns [] without any upstream call when the request carries neither username nor email', async () => {
      getUsernameFromAuth.mockResolvedValue(null);
      getEffectiveEmail.mockReturnValue(null);

      const { votes, complete } = await service.getMyVotes(req);
      expect(complete).toBe(true);

      expect(votes).toEqual([]);
      // The helper short-circuits before the paginator, so neither the vote_response query nor
      // any per-vote detail fetch may fire.
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it.each([false, true])('preserves available rows and marks an exhausted later-page scan incomplete (empty first page: %s)', async (empty) => {
      const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
      fetchAllQueryResources.mockImplementationOnce(actual.fetchAllQueryResources);
      const failure = Object.assign(new Error('Temporary query failure'), { statusCode: 503 });
      proxyRequest.mockImplementation((_req: Request, _service: string, path: string, _method: string, params?: Record<string, unknown>) => {
        if (path !== '/query/resources') return Promise.resolve(detailVote);
        if (params?.['page_token']) return Promise.reject(failure);
        return Promise.resolve({
          resources: empty ? [] : [{ data: { vote_uid: MY_VOTE_UID, username: 'spec-user' } }],
          page_token: 'cursor-2',
        });
      });
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getMyVotes(req);

      expect(result.complete).toBe(false);
      expect(result.votes.map((vote) => vote.uid)).toEqual(empty ? [] : [MY_VOTE_UID]);
      expect(proxyRequest.mock.calls.filter((call) => call[2] === '/query/resources')).toHaveLength(4);

      fetchAllQueryResources.mockImplementationOnce(actual.fetchAllQueryResources);
      proxyRequest.mockResolvedValue({ resources: [] });
      await expect(service.getMyVotes(req)).resolves.toEqual({ votes: [], complete: true });
    });

    it.each([true, false])('classifies awaiting responses only after a complete response scan (complete: %s)', async (scanComplete) => {
      const actual = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
      fetchAllQueryResources.mockImplementationOnce(actual.fetchAllQueryResources);
      const submittedUid = 'submitted-vote';
      proxyRequest.mockImplementation((_req: Request, _service: string, path: string, _method: string, params?: Record<string, unknown>) => {
        if (path !== '/query/resources') {
          const uid = path.endsWith(submittedUid) ? submittedUid : MY_VOTE_UID;
          return Promise.resolve({ ...detailVote, uid });
        }
        if (params?.['page_token']) {
          if (!scanComplete) return Promise.reject(Object.assign(new Error('Temporary query failure'), { statusCode: 503 }));
          return Promise.resolve({ resources: [] });
        }
        return Promise.resolve({
          resources: [
            { data: { vote_uid: MY_VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE } },
            { data: { poll_id: MY_VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE_BUT_POLL_ENDED } },
            { data: { vote_uid: submittedUid, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE } },
            { data: { poll_id: submittedUid, username: 'spec-user', vote_status: IndexedVoteResponseStatus.RESPONDED } },
          ],
          page_token: 'cursor-2',
        });
      });
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getMyVotes(req);

      expect(result.complete).toBe(scanComplete);
      expect(result.votes).toHaveLength(2);
      expect(result.votes.find((vote) => vote.uid === submittedUid)?.response_status).toBe(VoteResponseStatus.RESPONDED);
      const awaitingVote = result.votes.find((vote) => vote.uid === MY_VOTE_UID)!;
      if (scanComplete) {
        expect(awaitingVote.response_status).toBe(VoteResponseStatus.AWAITING_RESPONSE);
      } else {
        expect(awaitingVote).not.toHaveProperty('response_status');
      }
    });

    it.each([401, 429, 500, 503, null])('keeps successful details but marks skipped detail reads incomplete: %s', async (statusCode) => {
      fetchAllQueryResources.mockResolvedValue([
        { vote_uid: MY_VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE },
        { vote_uid: 'unavailable-vote', username: 'spec-user' },
      ]);
      proxyRequest.mockImplementation((_req: Request, _service: string, path: string) => {
        if (path === `/votes/${MY_VOTE_UID}`) return Promise.resolve(detailVote);
        if (statusCode === null) return Promise.resolve(null);
        return Promise.reject(new MicroserviceError('Detail unavailable', statusCode, 'UPSTREAM_ERROR'));
      });
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getMyVotes(req);

      expect(result.complete).toBe(false);
      expect(result.votes).toEqual([expect.objectContaining({ uid: MY_VOTE_UID, response_status: VoteResponseStatus.AWAITING_RESPONSE })]);
    });

    it.each([
      { statusCode: 403, includeReadable: true },
      { statusCode: 404, includeReadable: true },
      { statusCode: 403, includeReadable: false },
      { statusCode: 404, includeReadable: false },
    ])('counts only visible votes after a $statusCode detail response (readable vote: $includeReadable)', async ({ statusCode, includeReadable }) => {
      const responses = [{ vote_uid: 'invisible-vote', username: 'spec-user' }];
      if (includeReadable) responses.push({ vote_uid: MY_VOTE_UID, username: 'spec-user' });
      fetchAllQueryResources.mockResolvedValue(responses);
      proxyRequest.mockImplementation((_req: Request, _service: string, path: string) => {
        if (path === `/votes/${MY_VOTE_UID}`) return Promise.resolve(detailVote);
        return Promise.reject(new MicroserviceError('Vote not visible', statusCode, 'UPSTREAM_ERROR'));
      });
      getProjectsByIds.mockResolvedValue(new Map());

      for (let refresh = 0; refresh < 2; refresh++) {
        const result = await service.getMyVotes(req);

        expect(result.complete).toBe(true);
        expect(result.votes.map((vote) => vote.uid)).toEqual(includeReadable ? [MY_VOTE_UID] : []);
      }
    });

    it.each([
      new Error('Network unavailable'),
      Object.assign(new Error('Unexpected forbidden error'), { statusCode: 403 }),
      Object.assign(new Error('Unexpected not-found error'), { statusCode: 404 }),
    ])('keeps counts unavailable for unexpected detail errors even alongside an invisible vote: %s', async (error) => {
      fetchAllQueryResources.mockResolvedValue([
        { vote_uid: MY_VOTE_UID, username: 'spec-user' },
        { vote_uid: 'unavailable-vote', username: 'spec-user' },
        { vote_uid: 'invisible-vote', username: 'spec-user' },
      ]);
      proxyRequest.mockImplementation((_req: Request, _service: string, path: string) => {
        if (path === `/votes/${MY_VOTE_UID}`) return Promise.resolve(detailVote);
        if (path === '/votes/invisible-vote') return Promise.reject(new MicroserviceError('Vote not found', 404, 'NOT_FOUND'));
        return Promise.reject(error);
      });
      getProjectsByIds.mockResolvedValue(new Map());

      const result = await service.getMyVotes(req);

      expect(result.complete).toBe(false);
      expect(result.votes).toEqual([expect.objectContaining({ uid: MY_VOTE_UID })]);
    });

    it('does not report complete empty success when every detail read fails', async () => {
      fetchAllQueryResources.mockResolvedValue([{ vote_uid: MY_VOTE_UID, username: 'spec-user' }]);
      proxyRequest.mockRejectedValue(Object.assign(new Error('Detail unavailable'), { statusCode: 503 }));
      getProjectsByIds.mockResolvedValue(new Map());

      await expect(service.getMyVotes(req)).resolves.toEqual({ votes: [], complete: false });
    });
  });

  describe('getMyVoteResponse', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000d301';

    beforeEach(() => {
      getUsernameFromAuth.mockResolvedValue('spec-user');
      getEffectiveEmail.mockReturnValue('spec-user@example.org');
      // Drive the helper's fetchPage callback through the mocked paginator (mirrors getVotes'
      // drainPages) so the outgoing query params stay observable on proxyRequest.
      fetchAllQueryResources.mockImplementation(
        async (_req: unknown, fetchPage: (pageToken?: string) => Promise<QueryServiceResponse<unknown>>): Promise<unknown[]> => {
          const page = await fetchPage();
          return page.resources.map((r) => r.data);
        }
      );
    });

    it('narrows on vote_uid via filters, ANDed with the identity filters_or disjunction', async () => {
      proxyRequest.mockResolvedValue({
        resources: [
          { data: { uid: 'vr-1', vote_uid: VOTE_UID, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE, user_email: 'spec-user@example.org' } },
        ],
      });

      const result = await service.getMyVoteResponse(req, VOTE_UID);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'vote_response',
        filters: [`vote_uid:${VOTE_UID}`],
        filters_or: ['user_email:spec-user@example.org', 'username:spec-user'],
      });
      expect(result).toMatchObject({ uid: 'vr-1', vote_uid: VOTE_UID });
    });

    describe.each(['vote_uid', 'poll_id'] as const)('current invitation selection via %s', (parentKey) => {
      const removedRow = { uid: 'vr-removed', [parentKey]: VOTE_UID, username: 'spec-user', voter_removed: true };
      const currentRow = { uid: 'vr-current', [parentKey]: VOTE_UID, username: 'spec-user', voter_removed: false };

      it.each([
        ['removed first', [removedRow, currentRow]],
        ['current first', [currentRow, removedRow]],
      ])('prefers the current invitation with %s', async (_label, rows) => {
        proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, _path: string, _method: unknown, params: { filters: string[] }) => ({
          resources: params.filters.includes(`${parentKey}:${VOTE_UID}`) ? rows.map((data) => ({ data })) : [],
        }));

        await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toMatchObject({ uid: 'vr-current', vote_uid: VOTE_UID, voter_removed: false });
      });
    });

    describe.each(['vote_uid', 'poll_id'] as const)('incomplete invitation lookup via %s (#5964)', (parentKey) => {
      it.each(['read', 'update'] as const)('propagates a later-page failure during %s instead of classifying removal', async (operation) => {
        const paginator = await vi.importActual<typeof import('../helpers/query-service.helper')>('../helpers/query-service.helper');
        fetchAllQueryResources.mockImplementation(paginator.fetchAllQueryResources);
        const failure = new MicroserviceError('Synthetic query service failure', 503, 'UNAVAILABLE');
        proxyRequest.mockImplementation(
          async (_req: unknown, _service: unknown, _path: string, _method: unknown, params: { filters: string[]; page_token?: string }) => {
            if (!params.filters.includes(`${parentKey}:${VOTE_UID}`)) return { resources: [] };
            if (params.page_token) throw failure;
            return {
              resources: [{ data: { uid: 'vr-removed', [parentKey]: VOTE_UID, username: 'spec-user', voter_removed: true } }],
              page_token: 'next-page',
            };
          }
        );

        const result =
          operation === 'read'
            ? service.getMyVoteResponse(req, VOTE_UID)
            : service.updateMyVoteResponse(req, VOTE_UID, { abstain: true, comment_responses: [] });
        await expect(result).rejects.toBe(failure);
        expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), expect.objectContaining({ failOnPartial: true }));
        expect(proxyRequest.mock.calls.every((call) => call[2] === '/query/resources' && call[3] === 'GET')).toBe(true);
      });
    });

    it('prefers a current poll_id-only invitation over a removed vote_uid invitation', async () => {
      proxyRequest
        .mockResolvedValueOnce({ resources: [{ data: { uid: 'vr-removed', vote_uid: VOTE_UID, username: 'spec-user', voter_removed: true } }] })
        .mockResolvedValueOnce({ resources: [{ data: { uid: 'vr-current', poll_id: VOTE_UID, username: 'spec-user', voter_removed: false } }] });

      await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toMatchObject({ uid: 'vr-current', vote_uid: VOTE_UID, voter_removed: false });
      expect(proxyRequest).toHaveBeenCalledTimes(2);
    });

    it('retains the removed vote_uid invitation when the legacy query has no usable current match', async () => {
      proxyRequest
        .mockResolvedValueOnce({
          resources: [{ data: { uid: 'vr-removed', vote_uid: VOTE_UID, username: 'spec-user', voter_removed: true } }],
        })
        .mockResolvedValueOnce({
          resources: [
            { data: { uid: 'vr-foreign', poll_id: VOTE_UID, username: 'someone-else', voter_removed: false } },
            { data: { uid: 'vr-other-vote', poll_id: 'other-vote', username: 'spec-user', voter_removed: false } },
            { data: { poll_id: VOTE_UID, username: 'spec-user', voter_removed: false } },
          ],
        });

      await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toMatchObject({ uid: 'vr-removed', vote_uid: VOTE_UID, voter_removed: true });
      expect(proxyRequest).toHaveBeenCalledTimes(2);
    });

    it('returns null when the only indexed row belongs to a different vote', async () => {
      // Row carries the mocked identity so the helper's ownership re-check keeps it — the null
      // must come from the vote_uid mismatch, not from the row being filtered out.
      proxyRequest.mockResolvedValue({ resources: [{ data: { uid: 'vr-1', vote_uid: 'v0000000-0000-0000-0000-00000000d999', username: 'spec-user' } }] });

      await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toBeNull();
    });

    it('falls back to a poll_id-scoped query for legacy rows carrying no vote_uid (GH #2985)', async () => {
      // The vote_uid-scoped query finds nothing; the poll_id-scoped retry returns the legacy
      // row — the same parent-key fallback getMyVotes applies, one list/drawer level down.
      proxyRequest.mockResolvedValueOnce({ resources: [] }).mockResolvedValueOnce({
        resources: [
          { data: { uid: 'vr-legacy-1', poll_id: VOTE_UID, vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE, user_email: 'spec-user@example.org' } },
        ],
      });

      const result = await service.getMyVoteResponse(req, VOTE_UID);

      expect(proxyRequest).toHaveBeenNthCalledWith(
        1,
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        expect.objectContaining({ filters: [`vote_uid:${VOTE_UID}`] })
      );
      expect(proxyRequest).toHaveBeenNthCalledWith(
        2,
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        expect.objectContaining({ filters: [`poll_id:${VOTE_UID}`] })
      );
      expect(result).toMatchObject({ uid: 'vr-legacy-1', poll_id: VOTE_UID, vote_uid: VOTE_UID });
    });

    it('returns null after exactly two scoped queries when neither vote_uid nor poll_id matches', async () => {
      // The double-empty outcome (genuinely nonexistent/foreign vote) is the most common real
      // path — pin the bounded two-call contract so the fallback can never silently loop or
      // widen (companion to the poll_id fallback spec above).
      proxyRequest.mockResolvedValue({ resources: [] });

      await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toBeNull();

      expect(proxyRequest).toHaveBeenCalledTimes(2);
      expect(proxyRequest).toHaveBeenNthCalledWith(
        1,
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        expect.objectContaining({ filters: [`vote_uid:${VOTE_UID}`] })
      );
      expect(proxyRequest).toHaveBeenNthCalledWith(
        2,
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        expect.objectContaining({ filters: [`poll_id:${VOTE_UID}`] })
      );
    });

    it('falls back to poll_id when the vote_uid query returns only non-matching rows', async () => {
      // Owned but foreign-vote rows (loosely-analyzed vote_uid filter) must not suppress the
      // legacy fallback — the trigger is "no match", not "no rows".
      proxyRequest
        .mockResolvedValueOnce({ resources: [{ data: { uid: 'vr-other', vote_uid: 'v0000000-0000-0000-0000-00000000d999', username: 'spec-user' } }] })
        .mockResolvedValueOnce({ resources: [{ data: { uid: 'vr-legacy-1', poll_id: VOTE_UID, user_email: 'spec-user@example.org' } }] });

      const result = await service.getMyVoteResponse(req, VOTE_UID);

      expect(proxyRequest).toHaveBeenCalledTimes(2);
      expect(result).toMatchObject({ uid: 'vr-legacy-1', poll_id: VOTE_UID, vote_uid: VOTE_UID });
    });

    it('falls back to vote_id when the indexer left uid empty, logging the drift', async () => {
      proxyRequest.mockResolvedValue({ resources: [{ data: { vote_id: 'v1-row-9', vote_uid: VOTE_UID, username: 'spec-user' } }] });

      const result = await service.getMyVoteResponse(req, VOTE_UID);

      expect(result).toMatchObject({ uid: 'v1-row-9', vote_uid: VOTE_UID });
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'get_my_vote_response',
        'vote_response row missing uid; falling back to vote_id',
        expect.objectContaining({ vote_uid: VOTE_UID, vote_id: 'v1-row-9' })
      );
    });

    it('returns null without any upstream call when the request carries neither username nor email', async () => {
      getUsernameFromAuth.mockResolvedValue(null);
      getEffectiveEmail.mockReturnValue(null);

      await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toBeNull();
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('Admin Mode response metadata (#4331)', () => {
    it('never forwards indexed ballot fields while impersonating, regardless of privacy', async () => {
      req.impersonationActive = true;
      getEffectiveEmail.mockReturnValue('spec-voter@example.org');
      fetchAllQueryResources.mockResolvedValue([
        {
          uid: 'owned-row',
          vote_uid: 'vote-1',
          vote_status: 'responded',
          user_email: 'spec-voter@example.org',
          abstained: true,
          poll_answers: [{ question_id: 'q-1' }],
          comment_responses: [{ comment_text: 'private' }],
          vote_creation_time: '2026-10-20T10:00:00Z',
        },
      ]);

      await expect(service.getMyVoteResponse(req, 'vote-1')).resolves.toEqual({
        uid: 'owned-row',
        vote_uid: 'vote-1',
        vote_status: 'responded',
        voter_removed: undefined,
      });
    });
  });

  describe('getMyVoteBallot (#4331)', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000d401';
    const OWN_ROW_UID = 'vr000000-0000-0000-0000-00000000d401';
    const ownRow = (overrides: Partial<MyVoteResponse> = {}): MyVoteResponse => ({
      uid: OWN_ROW_UID,
      vote_uid: VOTE_UID,
      vote_status: IndexedVoteResponseStatus.RESPONDED,
      voter_removed: false,
      ...overrides,
    });
    const detail = {
      vote_response_uid: OWN_ROW_UID,
      vote_uid: VOTE_UID,
      project_uid: 'p0000000-0000-0000-0000-00000000d401',
      vote_status: IndexedVoteResponseStatus.RESPONDED,
      abstained: false,
      user_email: 'spec-voter@example.org',
      user_name: 'Spec Voter',
      ses_message_id: 'ses-1',
      vote_creation_time: '2026-10-20T10:00:00Z',
      poll_answers: [
        { question_id: 'q-1', prompt: 'Approve?', type: 'single_choice', user_choice: [{ choice_id: 'c-yes', choice_text: 'Yes' }], total_voters: 4 },
      ],
      comment_responses: [{ prompt_id: 'p-1', comment_text: 'Looks good', created_at: '2026-10-20T10:00:00Z' }],
    };

    it.each([
      ['no row', null],
      ['a removed row', ownRow({ voter_removed: true })],
      ['an awaiting row', ownRow({ vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE })],
      ['an unknown row', ownRow({ vote_status: undefined })],
      ['an unsubmitted ended row', ownRow({ vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE_BUT_POLL_ENDED })],
      ['a removed submitted row', { ...ownRow({ voter_removed: true }), vote_creation_time: detail.vote_creation_time }],
    ])('returns null without reading upstream for %s', async (_label, row) => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(row);

      await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toBeNull();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it("hands the ballot's ETag to onEtag only for the caller's own ballot of this vote", async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequestWithResponse.mockResolvedValue({ data: { ...detail }, headers: { etag: '2' } });
      const onEtag = vi.fn();

      await service.getMyVoteBallot(req, VOTE_UID, { onEtag });

      expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'GET');
      expect(onEtag).toHaveBeenCalledExactlyOnceWith('2');

      onEtag.mockClear();
      proxyRequestWithResponse.mockResolvedValue({ data: { ...detail, vote_uid: 'another-vote' }, headers: { etag: '9' } });
      await expect(service.getMyVoteBallot(req, VOTE_UID, { onEtag })).resolves.toBeNull();
      expect(onEtag).not.toHaveBeenCalled();
    });

    it('reads only the identity-matched row with the user token and allowlists the ballot', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue(detail);

      const ballot = await service.getMyVoteBallot(req, VOTE_UID);

      expect(service.getMyVoteResponse).toHaveBeenCalledWith(req, VOTE_UID);
      expect(proxyRequest).toHaveBeenCalledTimes(1);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'GET');
      expect(ballot).toEqual({
        vote_response_uid: OWN_ROW_UID,
        vote_uid: VOTE_UID,
        abstained: false,
        poll_answers: [
          { question_id: 'q-1', prompt: 'Approve?', type: 'single_choice', user_choice: [{ choice_id: 'c-yes', choice_text: 'Yes' }], ranked_user_choice: [] },
        ],
        comment_responses: [{ prompt_id: 'p-1', comment_text: 'Looks good' }],
        vote_creation_time: '2026-10-20T10:00:00Z',
      });
    });

    it.each([
      ['timestamp-bearing awaiting', IndexedVoteResponseStatus.AWAITING_RESPONSE, detail.vote_creation_time],
      ['ended without a timestamp', IndexedVoteResponseStatus.ENDED, undefined],
    ])('reads the same owned ballot classified as submitted by My Votes: %s', async (_label, status, submittedAt) => {
      getUsernameFromAuth.mockResolvedValue('spec-user');
      getEffectiveEmail.mockReturnValue('spec-user@example.org');
      fetchAllQueryResources.mockResolvedValue([{ ...ownRow({ vote_status: status }), username: 'spec-user', vote_creation_time: submittedAt }]);
      getProjectsByIds.mockResolvedValue(new Map());
      proxyRequest.mockImplementation(async (_req, _service, path) => {
        if (path === `/votes/${VOTE_UID}`) return { uid: VOTE_UID, status: 'active' };
        if (path === `/vote_responses/${OWN_ROW_UID}`) return detail;
        throw new Error('Unexpected upstream path');
      });

      const { votes } = await service.getMyVotes(req);
      expect(votes).toEqual([expect.objectContaining({ uid: VOTE_UID, response_status: VoteResponseStatus.RESPONDED })]);
      await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toMatchObject({
        vote_response_uid: OWN_ROW_UID,
        vote_uid: VOTE_UID,
        poll_answers: [{ user_choice: [{ choice_id: 'c-yes', choice_text: 'Yes' }] }],
      });
    });

    describe.each(['vote_uid', 'poll_id'] as const)('duplicate owned rows via %s (#6940)', (parentKey) => {
      describe.each([false, true])('submitted row first: %s', (submittedFirst) => {
        it.each([
          ['responded', IndexedVoteResponseStatus.RESPONDED, undefined],
          ['timestamp-bearing awaiting', IndexedVoteResponseStatus.AWAITING_RESPONSE, detail.vote_creation_time],
          ['ended without a timestamp', IndexedVoteResponseStatus.ENDED, undefined],
        ])('reviews and updates the submitted ballot for %s', async (_label, status, submittedAt) => {
          getUsernameFromAuth.mockResolvedValue('spec-user');
          getEffectiveEmail.mockReturnValue('spec-user@example.org');
          const submitted = {
            uid: OWN_ROW_UID,
            [parentKey]: VOTE_UID,
            user_email: 'spec-user@example.org',
            vote_status: status,
            vote_creation_time: submittedAt,
          };
          const awaiting = { uid: 'owned-awaiting', [parentKey]: VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE };
          const rows = submittedFirst ? [submitted, awaiting] : [awaiting, submitted];
          fetchAllQueryResources.mockResolvedValue([
            { ...submitted, uid: 'foreign-submitted', user_email: 'another-user@example.org' },
            { ...submitted, uid: 'other-vote', [parentKey]: 'other-vote', vote_uid: 'other-vote' },
            { ...submitted, uid: undefined },
            { ...submitted, uid: 'removed-submitted', voter_removed: true },
            ...rows,
          ]);
          getProjectsByIds.mockResolvedValue(new Map());
          proxyRequest.mockImplementation(async (_req, _service, path, method) => {
            if (path === `/votes/${VOTE_UID}`) return { uid: VOTE_UID, status: 'active' };
            if (path === `/vote_responses/${OWN_ROW_UID}` && method === 'GET') return detail;
            if (path === `/vote_responses/${OWN_ROW_UID}` && method === 'PUT') return undefined;
            throw new Error('Unexpected upstream path');
          });

          const { votes } = await service.getMyVotes(req);
          expect(votes).toContainEqual(expect.objectContaining({ uid: VOTE_UID, response_status: VoteResponseStatus.RESPONDED }));
          await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toMatchObject({ vote_response_uid: OWN_ROW_UID });
          const payload = { abstain: true, comment_responses: [] };
          await expect(service.updateMyVoteResponse(req, VOTE_UID, payload)).resolves.toBeUndefined();
          expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'PUT', undefined, payload, undefined);
        });
      });
    });

    describe('submitted response precedence across parent scopes (#6958)', () => {
      beforeEach(() => {
        getUsernameFromAuth.mockResolvedValue('spec-user');
        getEffectiveEmail.mockReturnValue('spec-user@example.org');
        fetchAllQueryResources.mockImplementation(async (_req: unknown, fetchPage: () => Promise<QueryServiceResponse<IndexedVoteResponse>>) =>
          (await fetchPage()).resources.map((r) => r.data)
        );
      });

      describe.each(['vote_uid', 'poll_id'] as const)('submitted row uses %s', (submittedKey) => {
        it.each([
          ['responded', IndexedVoteResponseStatus.RESPONDED, undefined],
          ['timestamp-bearing awaiting', IndexedVoteResponseStatus.AWAITING_RESPONSE, detail.vote_creation_time],
          ['ended without a timestamp', IndexedVoteResponseStatus.ENDED, undefined],
        ])('keeps My Votes, Review and updates aligned for %s', async (_label, status, submittedAt) => {
          const submitted = { uid: OWN_ROW_UID, [submittedKey]: VOTE_UID, username: 'spec-user', vote_status: status, vote_creation_time: submittedAt };
          const awaitingKey = submittedKey === 'vote_uid' ? 'poll_id' : 'vote_uid';
          const awaiting = { uid: 'owned-awaiting', [awaitingKey]: VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE };
          getProjectsByIds.mockResolvedValue(new Map());
          proxyRequest.mockImplementation(async (_req, _service, path, method, params) => {
            if (path === '/query/resources') {
              const rows = [awaiting, submitted].filter(
                (row) => !params?.filters || params.filters.includes(`${row === submitted ? submittedKey : awaitingKey}:${VOTE_UID}`)
              );
              return { resources: rows.map((data) => ({ data })) };
            }
            if (path === `/votes/${VOTE_UID}`) return { uid: VOTE_UID, status: 'active' };
            if (path === `/vote_responses/${OWN_ROW_UID}` && method === 'GET') return detail;
            if (path === `/vote_responses/${OWN_ROW_UID}` && method === 'PUT') return undefined;
            throw new Error('Unexpected upstream path');
          });

          const { votes } = await service.getMyVotes(req);
          expect(votes).toContainEqual(expect.objectContaining({ uid: VOTE_UID, response_status: VoteResponseStatus.RESPONDED }));
          await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toMatchObject({ vote_response_uid: OWN_ROW_UID });
          const payload = { abstain: true, comment_responses: [] };
          await expect(service.updateMyVoteResponse(req, VOTE_UID, payload)).resolves.toBeUndefined();
          expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'PUT', undefined, payload, undefined);
        });
      });

      it.each(['foreign', 'wrong-parent', 'missing-id', 'removed', 'awaiting', 'empty'] as const)(
        'retains the canonical invitation when the legacy result is %s',
        async (kind) => {
          const canonical = { uid: 'owned-awaiting', vote_uid: VOTE_UID, username: 'spec-user', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE };
          const legacy = {
            uid: kind === 'missing-id' ? undefined : 'legacy-submitted',
            poll_id: VOTE_UID,
            vote_uid: kind === 'wrong-parent' ? 'another-vote' : undefined,
            username: kind === 'foreign' ? 'someone-else' : 'spec-user',
            vote_status: kind === 'awaiting' ? IndexedVoteResponseStatus.AWAITING_RESPONSE : IndexedVoteResponseStatus.RESPONDED,
            voter_removed: kind === 'removed',
          };
          const legacyRows = kind === 'empty' ? [] : [{ data: legacy }];
          proxyRequest.mockImplementation(async (_req, _service, _path, _method, params) => ({
            resources: params.filters.includes(`vote_uid:${VOTE_UID}`) ? [{ data: canonical }] : legacyRows,
          }));

          await expect(service.getMyVoteResponse(req, VOTE_UID)).resolves.toMatchObject({ uid: canonical.uid, vote_status: canonical.vote_status });
          expect(proxyRequest).toHaveBeenCalledTimes(2);
        }
      );

      it('fails closed when the legacy query fails after an awaiting canonical match', async () => {
        const failure = new MicroserviceError('Synthetic legacy query failure', 503, 'UNAVAILABLE');
        proxyRequest
          .mockResolvedValueOnce({ resources: [{ data: { uid: 'owned-awaiting', vote_uid: VOTE_UID, username: 'spec-user' } }] })
          .mockRejectedValueOnce(failure);

        await expect(service.getMyVoteBallot(req, VOTE_UID)).rejects.toBe(failure);
        expect(proxyRequest).toHaveBeenCalledTimes(2);
      });
    });

    it.each([false, true])('preserves impersonation privacy for timestamp-bearing submitted rows: named=%s', async (named) => {
      req.impersonationActive = true;
      getUsernameFromAuth.mockResolvedValue('spec-user');
      getEffectiveEmail.mockReturnValue('spec-user@example.org');
      fetchAllQueryResources.mockResolvedValue([
        { ...ownRow({ vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }), username: 'spec-user', vote_creation_time: detail.vote_creation_time },
      ]);
      vi.spyOn(service, 'getVoteById').mockResolvedValue({ pseudo_anonymity: !named } as Vote);
      proxyRequest.mockResolvedValue(detail);

      const response = await service.getMyVoteResponse(req, VOTE_UID);
      expect(response?.vote_status).toBe(IndexedVoteResponseStatus.RESPONDED);
      expect(response).not.toHaveProperty('vote_creation_time');
      if (named) {
        await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toMatchObject({ vote_response_uid: OWN_ROW_UID });
      } else {
        await expect(service.getMyVoteBallot(req, VOTE_UID)).rejects.toMatchObject({ code: 'IMPERSONATION_BALLOT_PRIVATE' });
        expect(proxyRequest).not.toHaveBeenCalled();
      }
    });

    it.each([null, undefined])('rejects an empty upstream ballot body (%s) instead of fabricating a blank ballot', async (body) => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue(body);

      await expect(service.getMyVoteBallot(req, VOTE_UID)).rejects.toMatchObject({
        statusCode: 502,
        code: 'VOTE_BALLOT_EMPTY',
      });
    });

    it('returns null and warns when upstream returns a response for a different vote', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue({ ...detail, vote_uid: 'v0000000-0000-0000-0000-00000000d499' });

      await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toBeNull();
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_my_vote_ballot', expect.any(String), expect.objectContaining({ vote_uid: VOTE_UID }));
    });

    it.each([true, undefined, null])('blocks impersonated ballot content for privacy %s before the detail read', async (privacy) => {
      req.impersonationActive = true;
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      vi.spyOn(service, 'getVoteById').mockResolvedValue({ pseudo_anonymity: privacy } as Vote);
      await expect(service.getMyVoteBallot(req, VOTE_UID)).rejects.toMatchObject({ statusCode: 403, code: 'IMPERSONATION_BALLOT_PRIVATE' });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('allows named read-only inspection while impersonating', async () => {
      req.impersonationActive = true;
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      vi.spyOn(service, 'getVoteById').mockResolvedValue({ pseudo_anonymity: false } as Vote);
      proxyRequest.mockResolvedValue(detail);
      await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toMatchObject({ vote_response_uid: OWN_ROW_UID, abstained: false });
      expect(proxyRequest).toHaveBeenCalledOnce();
    });

    it('fails closed when impersonated privacy cannot be loaded', async () => {
      req.impersonationActive = true;
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      vi.spyOn(service, 'getVoteById').mockRejectedValue(new Error('synthetic lookup failure'));
      await expect(service.getMyVoteBallot(req, VOTE_UID)).rejects.toThrow('synthetic lookup failure');
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('normalizes missing choice arrays, comments and abstention', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue({
        vote_response_uid: OWN_ROW_UID,
        vote_uid: VOTE_UID,
        poll_answers: [{ question_id: 'q-1', prompt: 'Rank', type: 'single_choice' }],
      });

      await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toEqual({
        vote_response_uid: OWN_ROW_UID,
        vote_uid: VOTE_UID,
        abstained: false,
        poll_answers: [{ question_id: 'q-1', prompt: 'Rank', type: 'single_choice', user_choice: [], ranked_user_choice: [] }],
        comment_responses: [],
        vote_creation_time: undefined,
      });
    });

    it.each([true, false])('passes through can_change_vote: %s from the upstream ballot (#4723)', async (canChangeVote) => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue({ ...detail, can_change_vote: canChangeVote });

      await expect(service.getMyVoteBallot(req, VOTE_UID)).resolves.toMatchObject({ can_change_vote: canChangeVote });
    });

    it('omits can_change_vote when upstream omits it or sends a non-boolean (#4723)', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValueOnce(detail).mockResolvedValueOnce({ ...detail, can_change_vote: 'yes' });

      expect(await service.getMyVoteBallot(req, VOTE_UID)).not.toHaveProperty('can_change_vote');
      expect(await service.getMyVoteBallot(req, VOTE_UID)).not.toHaveProperty('can_change_vote');
    });
  });

  describe('getMyWouldEndVote (#4726)', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000f401';
    const OWN_ROW_UID = 'vr000000-0000-0000-0000-00000000f401';
    const pendingRow = (overrides: Partial<MyVoteResponse> = {}): MyVoteResponse => ({
      uid: OWN_ROW_UID,
      vote_uid: VOTE_UID,
      vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE,
      voter_removed: false,
      ...overrides,
    });
    const detail = (overrides: Record<string, unknown> = {}) => ({ vote_response_uid: OWN_ROW_UID, vote_uid: VOTE_UID, ...overrides });

    it.each([
      ['no row', null],
      ['a removed row', pendingRow({ voter_removed: true })],
      ['a responded row', pendingRow({ vote_status: IndexedVoteResponseStatus.RESPONDED })],
    ])('answers false without reading upstream for %s', async (_label, row) => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(row);

      await expect(service.getMyWouldEndVote(req, VOTE_UID)).resolves.toBe(false);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it("reads only the identity-matched pending row and returns upstream's true", async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(pendingRow());
      proxyRequest.mockResolvedValue(detail({ would_end_vote: true }));

      await expect(service.getMyWouldEndVote(req, VOTE_UID)).resolves.toBe(true);
      expect(service.getMyVoteResponse).toHaveBeenCalledWith(req, VOTE_UID);
      expect(proxyRequest).toHaveBeenCalledTimes(1);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'GET');
    });

    it.each([
      ['false', detail({ would_end_vote: false })],
      ['missing (older voting service)', detail()],
      ['a non-boolean', detail({ would_end_vote: 'true' })],
      ['an empty body', null],
    ])('answers false when upstream would_end_vote is %s', async (_label, body) => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(pendingRow());
      proxyRequest.mockResolvedValue(body);

      await expect(service.getMyWouldEndVote(req, VOTE_UID)).resolves.toBe(false);
    });

    it('answers false and warns when upstream returns a response for a different vote', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(pendingRow());
      proxyRequest.mockResolvedValue(detail({ vote_uid: 'v0000000-0000-0000-0000-00000000f499', would_end_vote: true }));

      await expect(service.getMyWouldEndVote(req, VOTE_UID)).resolves.toBe(false);
      expect(logger.warning).toHaveBeenCalledWith(req, 'get_my_would_end_vote', expect.any(String), expect.objectContaining({ vote_uid: VOTE_UID }));
    });

    it('rejects when the upstream read fails', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(pendingRow());
      proxyRequest.mockRejectedValue(new Error('synthetic upstream failure'));

      await expect(service.getMyWouldEndVote(req, VOTE_UID)).rejects.toThrow('synthetic upstream failure');
    });
  });

  describe('updateMyVoteResponse (#4723)', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000e401';
    const OWN_ROW_UID = 'vr000000-0000-0000-0000-00000000e401';
    const payload = { abstain: false, user_vote_content: [{ question_id: 'q-1', choice_ids: ['c-yes'] }], comment_responses: [] };
    const ownRow = (overrides: Partial<MyVoteResponse> = {}): MyVoteResponse => ({
      uid: OWN_ROW_UID,
      vote_uid: VOTE_UID,
      vote_status: IndexedVoteResponseStatus.RESPONDED,
      voter_removed: false,
      ...overrides,
    });

    it.each([false, true])('uses the submitted timestamp without bypassing upstream update enforcement: rejected=%s', async (rejected) => {
      getUsernameFromAuth.mockResolvedValue('spec-user');
      getEffectiveEmail.mockReturnValue('spec-user@example.org');
      fetchAllQueryResources.mockResolvedValue([
        { ...ownRow({ vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }), username: 'spec-user', vote_creation_time: '2026-10-20T10:00:00Z' },
      ]);
      const failure = Object.assign(new Error('Ballot is final'), { statusCode: 409 });
      if (rejected) proxyRequest.mockRejectedValue(failure);
      else proxyRequest.mockResolvedValue(undefined);

      await expect(service.getMyWouldEndVote(req, VOTE_UID)).resolves.toBe(false);
      expect(proxyRequest).not.toHaveBeenCalled();
      if (rejected) await expect(service.updateMyVoteResponse(req, VOTE_UID, payload)).rejects.toBe(failure);
      else await expect(service.updateMyVoteResponse(req, VOTE_UID, payload)).resolves.toBeUndefined();
      expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'PUT', undefined, payload, undefined);
    });

    it.each([
      ['no row', 'NOT_FOUND', null],
      ['a removed row', VOTE_VOTER_REMOVED_ERROR_CODE, ownRow({ voter_removed: true })],
      ['an awaiting row', 'NOT_FOUND', ownRow({ vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE })],
    ])('returns 404 without calling upstream for %s (#5964 code %s)', async (_label, code, row) => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(row);

      await expect(service.updateMyVoteResponse(req, VOTE_UID, payload)).rejects.toMatchObject({ statusCode: 404, code });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it("PUTs to the caller's own row uid with the user token", async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue(undefined);

      await service.updateMyVoteResponse(req, VOTE_UID, payload);

      expect(service.getMyVoteResponse).toHaveBeenCalledWith(req, VOTE_UID);
      expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'PUT', undefined, payload, undefined);
    });

    it("sends the caller's ballot ETag as If-Match", async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      proxyRequest.mockResolvedValue(undefined);

      await service.updateMyVoteResponse(req, VOTE_UID, payload, '4');

      expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_SERVICE', `/vote_responses/${OWN_ROW_UID}`, 'PUT', undefined, payload, {
        'If-Match': '4',
      });
    });

    it('propagates an upstream 409 when the vote makes ballots final', async () => {
      vi.spyOn(service, 'getMyVoteResponse').mockResolvedValue(ownRow());
      const conflict = new MicroserviceError('this poll does not allow changing a submitted vote', 409, 'CONFLICT', {});
      proxyRequest.mockRejectedValue(conflict);

      await expect(service.updateMyVoteResponse(req, VOTE_UID, payload)).rejects.toBe(conflict);
    });
  });

  describe('getVoteReminderRecipients (#3769)', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000r001';
    const row = (overrides: Partial<IndexedVoteResponse> = {}) => ({
      uid: 'r-1',
      vote_uid: VOTE_UID,
      user_name: 'Avery Example',
      user_email: 'avery@acme-motors.example',
      user_org_name: 'Acme Motors',
      user_role: 'Member',
      user_voting_status: 'Voting Rep',
      vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE,
      voter_removed: false,
      vote_creation_time: '',
      ...overrides,
    });
    const activeVote = { ...voteFixture, uid: VOTE_UID, status: 'active', end_time: '2099-06-01T18:00:00Z' };
    beforeEach(() => {
      proxyRequest.mockResolvedValue(activeVote);
      fetchAllQueryResources.mockResolvedValue([]);
    });

    it.each([
      { status: 'ended', end_time: '2099-06-01T18:00:00Z' },
      { status: 'disabled', end_time: '2099-06-01T18:00:00Z' },
      { status: 'active', end_time: '2000-01-01T00:00:00Z' },
      { status: 'active', end_time: new Date(Date.now()).toISOString() },
      { status: 'active', end_time: 'invalid' },
    ])('rejects inactive or expired polls before reading recipients: %j', async (state) => {
      proxyRequest.mockResolvedValue({ ...activeVote, ...state });
      await expect(service.getVoteReminderRecipients(req, VOTE_UID)).rejects.toMatchObject({ statusCode: 409, code: VOTE_REMINDER_INACTIVE });
      expect(fetchAllQueryResources).not.toHaveBeenCalled();
    });

    it('includes legacy invitations once, rejecting rows whose canonical parent is different', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({ uid: 'legacy', vote_uid: undefined, poll_id: VOTE_UID }),
        row({ uid: 'legacy', vote_uid: undefined, poll_id: VOTE_UID }),
        row({ uid: 'current', poll_id: VOTE_UID }),
        row({ uid: 'foreign', vote_uid: 'another-vote', poll_id: VOTE_UID }),
        row({ uid: 'unparented', vote_uid: undefined }),
      ]);
      const recipients = await service.getVoteReminderRecipients(req, VOTE_UID);
      expect(recipients.map((recipient) => recipient.uid).sort()).toEqual(['current', 'legacy']);
    });

    it('drains the vote-scoped vote_response rows with failOnPartial, through the user-token proxy', async () => {
      fetchAllQueryResources.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<unknown>) => {
        await fetchPage();
        await fetchPage('next-token');
        return [];
      });
      proxyRequest.mockResolvedValueOnce(activeVote).mockResolvedValue({ resources: [] });

      await service.getVoteReminderRecipients(req, VOTE_UID);

      expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
      expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', `/votes/${VOTE_UID}`, 'GET');
      expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'vote_response',
        filters_or: [`vote_uid:${VOTE_UID}`, `poll_id:${VOTE_UID}`],
      });
      expect(proxyRequest).toHaveBeenNthCalledWith(3, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'vote_response',
        filters_or: [`vote_uid:${VOTE_UID}`, `poll_id:${VOTE_UID}`],
        page_token: 'next-token',
      });
    });

    it('keeps only awaiting, uncast, non-removed rows with a uid, sorted by name', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({ uid: 'r-zed', user_name: 'Zed Example' }),
        row({ uid: 'r-responded', vote_status: IndexedVoteResponseStatus.RESPONDED }),
        row({ uid: 'r-cast', vote_creation_time: '2026-10-01T00:00:00Z' }),
        row({ uid: 'r-removed', voter_removed: true }),
        row({ uid: undefined }),
        row({ uid: 'r-ended', vote_status: 'awaiting_response_but_poll_ended' }),
        row({ uid: 'r-avery' }),
      ]);

      const recipients = await service.getVoteReminderRecipients(req, VOTE_UID);

      expect(recipients.map((r) => r.uid)).toEqual(['r-avery', 'r-zed']);
    });

    it('returns an identity-only projection — ballot content is never forwarded', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({
          poll_answers: [{ question_id: 'q-1', prompt: 'Approve?', type: 'generic', user_choice: [], ranked_user_choice: [] }],
          comment_responses: [{ prompt_id: 'c-1', comment_text: 'secret' }],
        }),
      ]);

      const [recipient] = await service.getVoteReminderRecipients(req, VOTE_UID);

      expect(recipient).toEqual({
        uid: 'r-1',
        user_name: 'Avery Example',
        user_email: 'avery@acme-motors.example',
        user_org_name: 'Acme Motors',
        user_role: 'Member',
        user_voting_status: 'Voting Rep',
      });
    });
  });

  describe('getVoteVoters (#3911)', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000b001';
    const genericAnswer = {
      question_id: 'q-1',
      prompt: 'Approve the charter?',
      type: 'generic',
      user_choice: [{ choice_id: 'c-yes', choice_text: 'Yes' }],
    };
    const rankedAnswer = {
      question_id: 'q-2',
      prompt: 'Rank the candidates',
      type: 'ranked_choice',
      ranked_user_choice: [
        { choice_id: 'c-b', choice_text: 'Candidate B', choice_rank: 1 },
        { choice_id: 'c-a', choice_text: 'Candidate A', choice_rank: 2 },
      ],
    };
    const comment = { prompt_id: 'p-1', comment_text: 'Synthetic comment' };
    const row = (overrides: Partial<IndexedVoteResponse> = {}): IndexedVoteResponse => ({
      uid: 'b-1',
      vote_uid: VOTE_UID,
      user_name: 'Avery Example',
      user_email: 'avery@acme-motors.example',
      username: 'avery-example',
      user_org_name: 'Acme Motors',
      user_role: 'Member',
      user_voting_status: 'Voting Rep',
      profile_picture: 'https://avatars.example/avery.png',
      vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE,
      voter_removed: false,
      vote_creation_time: '',
      ...overrides,
    });
    const namedVote = { ...voteFixture, uid: VOTE_UID, status: 'active', pseudo_anonymity: false, end_time: '2099-06-01T18:00:00Z' };
    const queryResourceCalls = () => proxyRequest.mock.calls.filter(([, , path]) => path === '/query/resources');
    /** Named votes return full `VoteVoter` rows; narrows the union return for field assertions. */
    const getNamedVoters = async () => (await service.getVoteVoters(req, VOTE_UID)) as VoteVoter[];

    beforeEach(() => {
      proxyRequest.mockResolvedValue(namedVote);
      fetchAllQueryResources.mockResolvedValue([]);
    });

    it.each(['disabled', 'DISABLED', 'archived', '', undefined])(
      'refuses a draft or unrecognized status (%j) with 409 before reading any ballot (AC-2)',
      async (status) => {
        proxyRequest.mockResolvedValue({ ...namedVote, status });

        await expect(service.getVoteVoters(req, VOTE_UID)).rejects.toMatchObject({ statusCode: 409, code: VOTE_VOTERS_DRAFT });

        expect(fetchAllQueryResources).not.toHaveBeenCalled();
        expect(queryResourceCalls()).toHaveLength(0);
      }
    );

    it('checks the draft state before the privacy flag, so a pseudo-anonymous draft still reports 409', async () => {
      proxyRequest.mockResolvedValue({ ...namedVote, status: 'disabled', pseudo_anonymity: true });

      await expect(service.getVoteVoters(req, VOTE_UID)).rejects.toMatchObject({ statusCode: 409, code: VOTE_VOTERS_DRAFT });
    });

    it.each([
      { status: 'active', pseudo_anonymity: true },
      { status: 'ended', pseudo_anonymity: true },
      { status: 'active', pseudo_anonymity: undefined },
      { status: 'ended', pseudo_anonymity: undefined },
      { status: 'active', pseudo_anonymity: null },
    ])('returns name-sorted participation-only rows on a vote that is not explicitly named (%j) (#3916)', async (state) => {
      proxyRequest.mockResolvedValue({ ...namedVote, ...state });
      fetchAllQueryResources.mockResolvedValue([
        row({
          uid: 'b-voted',
          user_name: 'Casey Example',
          vote_status: IndexedVoteResponseStatus.RESPONDED,
          vote_creation_time: '2026-10-02T09:30:00Z',
          abstained: false,
          poll_answers: [genericAnswer],
          comment_responses: [comment],
        }),
        row({
          uid: 'b-abstained',
          user_name: 'Blake Example',
          vote_status: IndexedVoteResponseStatus.RESPONDED,
          vote_creation_time: '2026-10-03T11:00:00Z',
          abstained: true,
          poll_answers: [],
          comment_responses: [comment],
        }),
        row({ uid: 'b-pending', user_name: 'Avery Example' }),
      ]);

      const voters = await service.getVoteVoters(req, VOTE_UID);

      const identity = { user_org_name: 'Acme Motors', user_role: 'Member', user_voting_status: 'Voting Rep' };
      expect(voters).toEqual([
        { user_name: 'Avery Example', ...identity, status: 'pending' },
        { user_name: 'Blake Example', ...identity, status: 'responded' },
        { user_name: 'Casey Example', ...identity, status: 'responded' },
      ]);
      for (const voter of voters) {
        for (const field of [
          'uid',
          'poll_answers',
          'comment_responses',
          'abstained',
          'submitted_at',
          'vote_creation_time',
          'user_email',
          'username',
          'profile_picture',
        ]) {
          expect(voter).not.toHaveProperty(field);
        }
      }
    });

    it.each([false, true])(
      'counts ended responses without timestamps as submitted without exposing pseudo-anonymous ballots (abstained=%s)',
      async (abstained) => {
        proxyRequest.mockResolvedValue({ ...namedVote, status: 'ended', pseudo_anonymity: true });
        fetchAllQueryResources.mockResolvedValue([
          row({ vote_status: IndexedVoteResponseStatus.ENDED, abstained, poll_answers: [genericAnswer], comment_responses: [comment] }),
        ]);

        expect(await service.getVoteVoters(req, VOTE_UID)).toEqual([
          { user_name: 'Avery Example', user_org_name: 'Acme Motors', user_role: 'Member', user_voting_status: 'Voting Rep', status: 'responded' },
        ]);
      }
    );

    it('propagates a vote lookup failure without reading any ballot', async () => {
      const upstream = new MicroserviceError('vote lookup failed', 502, 'BAD_GATEWAY', {});
      proxyRequest.mockRejectedValue(upstream);

      await expect(service.getVoteVoters(req, VOTE_UID)).rejects.toBe(upstream);

      expect(fetchAllQueryResources).not.toHaveBeenCalled();
    });

    it.each(['active', 'ended', 'ACTIVE', 'Ended'])('returns every invitee with status and current ballot on a named %s vote (AC-1)', async (status) => {
      proxyRequest.mockResolvedValue({ ...namedVote, status });
      fetchAllQueryResources.mockResolvedValue([
        row({
          uid: 'b-voted',
          user_name: 'Blake Example',
          vote_status: IndexedVoteResponseStatus.RESPONDED,
          vote_creation_time: '2026-10-02T09:30:00Z',
          abstained: false,
          poll_answers: [genericAnswer, rankedAnswer],
          comment_responses: [comment],
        }),
        row({
          uid: 'b-abstained',
          user_name: 'Casey Example',
          vote_status: IndexedVoteResponseStatus.RESPONDED,
          vote_creation_time: '2026-10-03T11:00:00Z',
          abstained: true,
          poll_answers: [],
          comment_responses: [comment],
        }),
        row({ uid: 'b-pending', user_name: 'Avery Example' }),
      ]);

      const voters = await service.getVoteVoters(req, VOTE_UID);

      expect(voters).toEqual([
        {
          uid: 'b-pending',
          user_name: 'Avery Example',
          user_email: 'avery@acme-motors.example',
          username: 'avery-example',
          user_org_name: 'Acme Motors',
          user_role: 'Member',
          user_voting_status: 'Voting Rep',
          profile_picture: 'https://avatars.example/avery.png',
          status: VoteVoterStatus.NOT_VOTED,
          submitted_at: undefined,
          poll_answers: undefined,
          comment_responses: undefined,
        },
        expect.objectContaining({
          uid: 'b-voted',
          status: VoteVoterStatus.VOTED,
          submitted_at: '2026-10-02T09:30:00Z',
          poll_answers: [
            { ...genericAnswer, ranked_user_choice: [] },
            { ...rankedAnswer, user_choice: [] },
          ],
          comment_responses: [comment],
        }),
        expect.objectContaining({
          uid: 'b-abstained',
          status: VoteVoterStatus.ABSTAINED,
          submitted_at: '2026-10-03T11:00:00Z',
          poll_answers: [],
          comment_responses: [comment],
        }),
      ]);
    });

    it('normalizes omitted choice arrays without mutating the indexed answers', async () => {
      const unanswered = { question_id: 'q-3', prompt: 'Optional question', type: 'generic' };
      fetchAllQueryResources.mockResolvedValue([
        row({ vote_status: IndexedVoteResponseStatus.RESPONDED, poll_answers: [genericAnswer, rankedAnswer, unanswered] }),
      ]);

      const [voter] = await getNamedVoters();

      expect(voter.poll_answers).toEqual([
        { ...genericAnswer, ranked_user_choice: [] },
        { ...rankedAnswer, user_choice: [] },
        { ...unanswered, user_choice: [], ranked_user_choice: [] },
      ]);
      expect(genericAnswer).not.toHaveProperty('ranked_user_choice');
      expect(rankedAnswer).not.toHaveProperty('user_choice');
      expect(unanswered).not.toHaveProperty('user_choice');
      expect(unanswered).not.toHaveProperty('ranked_user_choice');
    });

    it('never forwards fields outside the voter projection, such as SES tracking or the org id', async () => {
      fetchAllQueryResources.mockResolvedValue([
        { ...row({ user_org_id: 'org-1', vote_creation_time: '2026-10-02T09:30:00Z' }), ses_message_id: 'ses-1', user_id: 'auth0|synthetic' },
      ]);

      const [voter] = await service.getVoteVoters(req, VOTE_UID);

      expect(Object.keys(voter).sort()).toEqual(
        [
          'comment_responses',
          'poll_answers',
          'profile_picture',
          'status',
          'submitted_at',
          'uid',
          'user_email',
          'user_name',
          'user_org_name',
          'user_role',
          'user_voting_status',
          'username',
        ].sort()
      );
    });

    it.each([
      { label: 'responded without a submission time', overrides: { vote_status: IndexedVoteResponseStatus.RESPONDED }, expected: VoteVoterStatus.VOTED },
      { label: 'ended without a submission time', overrides: { vote_status: IndexedVoteResponseStatus.ENDED }, expected: VoteVoterStatus.VOTED },
      {
        label: 'an ended abstention without a submission time',
        overrides: { vote_status: IndexedVoteResponseStatus.ENDED, abstained: true },
        expected: VoteVoterStatus.ABSTAINED,
      },
      {
        label: 'a submission time with an ended status',
        overrides: { vote_status: IndexedVoteResponseStatus.ENDED, vote_creation_time: '2026-10-02T09:30:00Z' },
        expected: VoteVoterStatus.VOTED,
      },
      {
        label: 'an abstention marked responded without a submission time',
        overrides: { vote_status: IndexedVoteResponseStatus.RESPONDED, abstained: true },
        expected: VoteVoterStatus.ABSTAINED,
      },
      {
        label: 'awaiting response after the poll ended',
        overrides: { vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE_BUT_POLL_ENDED },
        expected: VoteVoterStatus.NOT_VOTED,
      },
      { label: 'an abstained flag on an unsubmitted row', overrides: { abstained: true }, expected: VoteVoterStatus.NOT_VOTED },
    ])('derives the status from $label', async ({ overrides, expected }) => {
      fetchAllQueryResources.mockResolvedValue([row(overrides)]);

      const [voter] = await service.getVoteVoters(req, VOTE_UID);

      expect(voter.status).toBe(expected);
    });

    it('drops removed voters, rows with another parent, rows without a uid and duplicates, keeping legacy poll_id-only rows', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({ uid: 'legacy', vote_uid: undefined, poll_id: VOTE_UID }),
        row({ uid: 'legacy', vote_uid: undefined, poll_id: VOTE_UID }),
        row({ uid: 'current', poll_id: VOTE_UID }),
        row({ uid: 'removed', voter_removed: true }),
        row({ uid: 'foreign', vote_uid: 'another-vote', poll_id: VOTE_UID }),
        row({ uid: 'unparented', vote_uid: undefined }),
        row({ uid: undefined }),
      ]);

      const voters = await getNamedVoters();

      expect(voters.map((voter) => voter.uid).sort()).toEqual(['current', 'legacy']);
    });

    it('sorts voters by name, placing unnamed voters first', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({ uid: 'b-zed', user_name: 'Zed Example' }),
        row({ uid: 'b-unnamed', user_name: undefined }),
        row({ uid: 'b-avery', user_name: 'Avery Example' }),
      ]);

      const voters = await getNamedVoters();

      expect(voters.map((voter) => voter.uid)).toEqual(['b-unnamed', 'b-avery', 'b-zed']);
    });

    it('drains the vote-scoped vote_response rows with failOnPartial, through the user-token proxy, after the vote lookup', async () => {
      fetchAllQueryResources.mockImplementation(async (_req: Request, fetchPage: (pageToken?: string) => Promise<unknown>) => {
        await fetchPage();
        await fetchPage('next-token');
        return [];
      });
      proxyRequest.mockResolvedValueOnce(namedVote).mockResolvedValue({ resources: [] });

      await service.getVoteVoters(req, VOTE_UID);

      expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
      expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', `/votes/${VOTE_UID}`, 'GET');
      expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'vote_response',
        filters_or: [`vote_uid:${VOTE_UID}`, `poll_id:${VOTE_UID}`],
      });
      expect(proxyRequest).toHaveBeenNthCalledWith(3, req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'vote_response',
        filters_or: [`vote_uid:${VOTE_UID}`, `poll_id:${VOTE_UID}`],
        page_token: 'next-token',
      });
    });

    it('rejects instead of returning a partial voter list when the page set is incomplete', async () => {
      const partial = new MicroserviceError('Incomplete query-service page set', 502, 'BAD_GATEWAY', {});
      fetchAllQueryResources.mockRejectedValue(partial);

      await expect(service.getVoteVoters(req, VOTE_UID)).rejects.toBe(partial);

      expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
    });

    it('logs counts only — never voter names or emails', async () => {
      fetchAllQueryResources.mockResolvedValue([row({ uid: 'b-1' }), row({ uid: 'b-2', voter_removed: true })]);

      await service.getVoteVoters(req, VOTE_UID);

      expect(logger.debug).toHaveBeenCalledWith(req, 'get_vote_voters', 'Mapped vote voters', {
        vote_uid: VOTE_UID,
        row_count: 2,
        voter_count: 1,
        participation_only: false,
      });
      const loggedMetadata = JSON.stringify(vi.mocked(logger.debug).mock.calls);
      expect(loggedMetadata).not.toContain('avery@acme-motors.example');
      expect(loggedMetadata).not.toContain('Avery Example');
    });
  });

  describe('endVote (#4143)', () => {
    it('checks writer access before any proxy call', async () => {
      const forbidden = new MicroserviceError('Forbidden', 403, 'FORBIDDEN', {});
      assertVoteWrite.mockRejectedValueOnce(forbidden);

      await expect(service.endVote(req, CANONICAL_UID)).rejects.toBe(forbidden);

      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('posts to the upstream end action with no body and returns the vote', async () => {
      proxyRequest.mockResolvedValue({ uid: CANONICAL_UID, status: 'ended' });

      const vote = await service.endVote(req, CANONICAL_UID);

      expect(assertVoteWrite).toHaveBeenCalledWith(req, CANONICAL_UID, 'end_vote');
      expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_SERVICE', `/votes/${CANONICAL_UID}/end`, 'POST');
      expect(vote).toEqual({ uid: CANONICAL_UID, status: 'ended' });
    });

    it('lets an upstream rejection (409 not started, 400 past its end time) through unchanged', async () => {
      const conflict = new MicroserviceError('poll has not started', 409, 'CONFLICT', {});
      proxyRequest.mockRejectedValue(conflict);

      await expect(service.endVote(req, CANONICAL_UID)).rejects.toBe(conflict);
    });
  });

  describe('sendVoteBallots and vote link proxies (#4363)', () => {
    afterEach(() => vi.restoreAllMocks());

    const bulkResendCalls = () => proxyRequest.mock.calls.filter(([, , path]) => String(path).endsWith('/bulk_resend'));

    it('checks writer access before resolving recipients', async () => {
      const forbidden = new MicroserviceError('Forbidden', 403, 'FORBIDDEN', {});
      assertVoteWrite.mockRejectedValueOnce(forbidden);
      const recipients = vi.spyOn(service, 'getVoteReminderRecipients');

      await expect(service.sendVoteBallots(req, CANONICAL_UID)).rejects.toBe(forbidden);

      expect(recipients).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('sends personalized links to exactly the resolved non-responder uids', async () => {
      vi.spyOn(service, 'getVoteReminderRecipients').mockResolvedValue([{ uid: 'r-1' }, { uid: 'r-2' }]);
      proxyRequest.mockResolvedValue(undefined);

      const result = await service.sendVoteBallots(req, CANONICAL_UID);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${CANONICAL_UID}/bulk_resend`, 'POST', undefined, {
        recipient_ids: ['r-1', 'r-2'],
        personalized_links: true,
      });
      expect(result).toEqual({ sent: 2, skipped: 0 });
    });

    it('makes no upstream call when everyone has voted', async () => {
      vi.spyOn(service, 'getVoteReminderRecipients').mockResolvedValue([]);

      const result = await service.sendVoteBallots(req, CANONICAL_UID);

      expect(bulkResendCalls()).toHaveLength(0);
      expect(result).toEqual({ sent: 0, skipped: 0 });
    });

    it('counts a rejected batch as skipped and still sends the others', async () => {
      const uids = Array.from({ length: VOTE_SEND_BALLOTS_BATCH_SIZE + 3 }, (_, i) => ({ uid: `r-${i}` }));
      vi.spyOn(service, 'getVoteReminderRecipients').mockResolvedValue(uids);
      proxyRequest.mockRejectedValueOnce(new MicroserviceError('invalid recipient', 400, 'BAD_REQUEST', {})).mockResolvedValue(undefined);

      const result = await service.sendVoteBallots(req, CANONICAL_UID);

      expect(result).toEqual({ sent: 3, skipped: VOTE_SEND_BALLOTS_BATCH_SIZE });
    });

    it('stops after a timeout or 5xx, reporting the unsent remainder as skipped, so a possibly-queued batch is never re-sent', async () => {
      const uids = Array.from({ length: VOTE_SEND_BALLOTS_BATCH_SIZE * 2 + 5 }, (_, i) => ({ uid: `r-${i}` }));
      vi.spyOn(service, 'getVoteReminderRecipients').mockResolvedValue(uids);
      proxyRequest.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new MicroserviceError('unavailable', 503, 'UNAVAILABLE', {}));

      const result = await service.sendVoteBallots(req, CANONICAL_UID);

      expect(result).toEqual({ sent: VOTE_SEND_BALLOTS_BATCH_SIZE, skipped: VOTE_SEND_BALLOTS_BATCH_SIZE + 5 });
      expect(bulkResendCalls()).toHaveLength(2);
    });

    it('throws when nothing could be sent', async () => {
      vi.spyOn(service, 'getVoteReminderRecipients').mockResolvedValue([{ uid: 'r-1' }]);
      const upstream = new MicroserviceError('down', 503, 'UNAVAILABLE', {});
      proxyRequest.mockRejectedValue(upstream);

      await expect(service.sendVoteBallots(req, CANONICAL_UID)).rejects.toBe(upstream);
    });

    it('forwards the ballot read and writes unchanged with no bearer token', async () => {
      proxyRequest.mockResolvedValue({ vote_uid: CANONICAL_UID });
      const body = { vote_token: 'v1.synthetic.token' };

      await service.getVoteLinkBallot(req, body);
      await service.submitVoteLinkResponse(req, 'POST', { ...body, abstain: true });
      await service.submitVoteLinkResponse(req, 'PUT', { ...body, abstain: true });

      expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_SERVICE', '/vote_links/ballot', 'POST', undefined, body, undefined, { bearerToken: '' });
      expect(proxyRequest).toHaveBeenNthCalledWith(
        2,
        req,
        'LFX_V2_SERVICE',
        '/vote_links/responses',
        'POST',
        undefined,
        { ...body, abstain: true },
        undefined,
        {
          bearerToken: '',
        }
      );
      expect(proxyRequest).toHaveBeenNthCalledWith(3, req, 'LFX_V2_SERVICE', '/vote_links/responses', 'PUT', undefined, { ...body, abstain: true }, undefined, {
        bearerToken: '',
      });
    });
  });

  describe('sendVoteReminders (#3769)', () => {
    beforeEach(() => {
      vi.spyOn(service, 'getVoteReminderRecipients').mockResolvedValue([{ uid: 'r-1' }, { uid: 'r-2' }]);
    });
    afterEach(() => vi.restoreAllMocks());

    it('checks writer access before reading recipients or sending', async () => {
      const forbidden = new MicroserviceError('Forbidden', 403, 'FORBIDDEN', {});
      assertVoteWrite.mockRejectedValueOnce(forbidden);
      await expect(service.sendVoteReminders(req, CANONICAL_UID, ['r-1'])).rejects.toBe(forbidden);
      expect(service.getVoteReminderRecipients).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('marks an unavailable writer check as a confirmed pre-send failure', async () => {
      const unavailable = new MicroserviceError('Access unavailable', 503, 'ACCESS_CHECK_UNAVAILABLE');
      assertVoteWrite.mockRejectedValueOnce(unavailable);
      const failure = await service.sendVoteReminders(req, CANONICAL_UID, ['r-1']).catch((error: unknown) => error);
      expect(failure).toMatchObject({ statusCode: 503, code: VOTE_REMINDER_PRECHECK_FAILED, originalError: unavailable });
      expect((failure as MicroserviceError).toResponse()).toMatchObject({ code: VOTE_REMINDER_PRECHECK_FAILED });
      expect(service.getVoteReminderRecipients).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('preserves the inactive-vote conflict from the eligibility check', async () => {
      const inactive = new ConflictError('Inactive vote', VOTE_REMINDER_INACTIVE);
      vi.mocked(service.getVoteReminderRecipients).mockRejectedValueOnce(inactive);
      await expect(service.sendVoteReminders(req, CANONICAL_UID, ['r-1'])).rejects.toBe(inactive);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it.each(['vote lookup', 'query drain'])('marks a failed %s as not sent without attempting bulk_resend', async (phase) => {
      vi.mocked(service.getVoteReminderRecipients).mockRestore();
      const upstream = new MicroserviceError('Read failed', 502, 'BAD_GATEWAY', { transportFailure: true });
      proxyRequest.mockResolvedValue({ uid: CANONICAL_UID, status: 'active', end_time: new Date(Date.now() + 60000).toISOString() });
      if (phase === 'vote lookup') proxyRequest.mockRejectedValueOnce(upstream);
      else fetchAllQueryResources.mockRejectedValueOnce(upstream);
      const failure = await service.sendVoteReminders(req, CANONICAL_UID, ['r-1']).catch((error: unknown) => error);
      expect(failure).toMatchObject({ statusCode: 502, code: VOTE_REMINDER_PRECHECK_FAILED, originalError: upstream });
      expect((failure as MicroserviceError).toResponse()).toMatchObject({ code: VOTE_REMINDER_PRECHECK_FAILED });
      expect((failure as MicroserviceError).toResponse()).not.toHaveProperty('transport');
      expect(proxyRequest.mock.calls.every((call) => call[3] === 'GET')).toBe(true);
      expect(fetchAllQueryResources).toHaveBeenCalledTimes(phase === 'query drain' ? 1 : 0);
    });

    it('rejects the whole stale selection without sending an eligible subset', async () => {
      vi.mocked(service.getVoteReminderRecipients).mockResolvedValue([{ uid: 'r-2' }]);
      await expect(service.sendVoteReminders(req, CANONICAL_UID, ['r-1', 'r-2'])).rejects.toMatchObject({
        statusCode: 409,
        code: VOTE_REMINDER_SELECTION_STALE,
      });
      expect(assertVoteWrite).toHaveBeenCalledWith(req, CANONICAL_UID, 'send_vote_reminders');
      expect(assertVoteWrite.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(service.getVoteReminderRecipients).mock.invocationCallOrder[0]);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('does not send when fresh eligibility cannot be verified', async () => {
      const originalError = new Error('query failed');
      vi.mocked(service.getVoteReminderRecipients).mockRejectedValue(originalError);
      await expect(service.sendVoteReminders(req, CANONICAL_UID, ['r-1'])).rejects.toMatchObject({
        statusCode: 500,
        code: VOTE_REMINDER_PRECHECK_FAILED,
        originalError,
      });
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('POSTs the recipient IDs to the vote bulk_resend endpoint with the user token and returns the count', async () => {
      proxyRequest.mockResolvedValue(undefined);

      const result = await service.sendVoteReminders(req, CANONICAL_UID, ['r-1', 'r-2']);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', `/votes/${CANONICAL_UID}/bulk_resend`, 'POST', undefined, {
        recipient_ids: ['r-1', 'r-2'],
      });
      // No ApiRequestOptions argument: the user's own bearer token is used, never an M2M override.
      expect(proxyRequest.mock.calls[0]).toHaveLength(6);
      expect(result).toEqual({ recipient_count: 2 });
    });

    it('encodes the vote uid in the upstream path', async () => {
      proxyRequest.mockResolvedValue(undefined);

      await service.sendVoteReminders(req, HOSTILE_UID, ['r-1']);

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_SERVICE', '/votes/abc%2Fdef/bulk_resend', 'POST', undefined, { recipient_ids: ['r-1'] });
    });

    it.each([408, 500, 503, 504])('does not mark an upstream %s send failure as a pre-send failure', async (status) => {
      const upstream = new MicroserviceError('Send outcome unknown', status, 'UPSTREAM_FAILURE', { transportFailure: true });
      proxyRequest.mockRejectedValueOnce(upstream);
      await expect(service.sendVoteReminders(req, CANONICAL_UID, ['r-1'])).rejects.toBe(upstream);
      expect(upstream.toResponse()).not.toMatchObject({ code: VOTE_REMINDER_PRECHECK_FAILED });
    });

    it('propagates an upstream 400 unchanged', async () => {
      const upstream = new MicroserviceError('poll is not active', 400, 'BAD_REQUEST', { service: 'LFX_V2_SERVICE' });
      proxyRequest.mockRejectedValue(upstream);

      await expect(service.sendVoteReminders(req, CANONICAL_UID, ['r-1'])).rejects.toBe(upstream);
    });
  });

  describe('getVoteSummaryRecipients (#3662)', () => {
    const VOTE_UID = 'v0000000-0000-0000-0000-00000000c001';
    const row = (overrides: Partial<IndexedVoteResponse> = {}): IndexedVoteResponse => ({
      uid: 'b-1',
      vote_uid: VOTE_UID,
      user_name: 'Avery Example',
      user_email: 'avery@acme-motors.example',
      username: 'avery-example',
      user_org_name: 'Acme Motors',
      user_role: 'Member',
      user_voting_status: 'Voting Rep',
      profile_picture: 'https://avatars.example/avery.png',
      vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE,
      voter_removed: false,
      vote_creation_time: '',
      ...overrides,
    });

    it('drops removed voters, rows with another parent, rows without a uid and duplicates', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({ uid: 'current' }),
        row({ uid: 'current' }),
        row({ uid: 'removed', voter_removed: true }),
        row({ uid: 'foreign', vote_uid: 'another-vote' }),
        row({ uid: 'unparented', vote_uid: undefined }),
        row({ uid: undefined }),
      ]);

      const recipients = await service.getVoteSummaryRecipients(req, VOTE_UID);

      expect(recipients.map((recipient) => recipient.uid)).toEqual(['current']);
    });

    it('sorts recipients by name, placing unnamed recipients first', async () => {
      fetchAllQueryResources.mockResolvedValue([
        row({ uid: 'b-zed', user_name: 'Zed Example' }),
        row({ uid: 'b-unnamed', user_name: undefined }),
        row({ uid: 'b-avery', user_name: 'Avery Example' }),
      ]);

      const recipients = await service.getVoteSummaryRecipients(req, VOTE_UID);

      expect(recipients.map((recipient) => recipient.uid)).toEqual(['b-unnamed', 'b-avery', 'b-zed']);
    });

    it('returns only identity fields — never ballot content', async () => {
      fetchAllQueryResources.mockResolvedValue([row({ poll_answers: [{ question_id: 'q-1', prompt: 'Approve?', type: 'generic', user_choice: [] }] })]);

      const [recipient] = await service.getVoteSummaryRecipients(req, VOTE_UID);

      expect(Object.keys(recipient).sort()).toEqual(['uid', 'user_email', 'user_name', 'username'].sort());
    });

    it('preserves the LFID identity of a voter without a display name or email', async () => {
      fetchAllQueryResources.mockResolvedValue([row({ user_name: undefined, user_email: undefined, username: 'avery-example' })]);
      const [recipient] = await service.getVoteSummaryRecipients(req, VOTE_UID);
      expect(recipient).toEqual({ uid: 'b-1', user_name: undefined, user_email: undefined, username: 'avery-example' });
    });

    it('reads vote_response rows without checking pseudo_anonymity or vote status', async () => {
      fetchAllQueryResources.mockResolvedValue([row()]);

      await service.getVoteSummaryRecipients(req, VOTE_UID);

      expect(proxyRequest).not.toHaveBeenCalled();
      expect(fetchAllQueryResources).toHaveBeenCalledWith(req, expect.any(Function), { failOnPartial: true });
    });
  });

  describe('getVoteSummaryPreview (#4830)', () => {
    const endedVote = { ...voteFixture, uid: CANONICAL_UID, name: 'Spring Election', status: 'ended' };

    beforeEach(() => {
      proxyRequest.mockResolvedValue(endedVote);
      vi.spyOn(service, 'getVoteSummaryRecipients').mockResolvedValue([
        { uid: 'r-1', user_name: 'Avery Example', user_email: 'avery@acme-motors.example' },
        { uid: 'r-2', user_name: 'Blake Example' },
        { uid: 'r-3', user_name: 'Casey Example', user_email: 'shared@acme-motors.example' },
        { uid: 'r-4', user_name: 'Drew Example', user_email: 'SHARED@acme-motors.example' },
      ]);
    });
    afterEach(() => vi.restoreAllMocks());

    it.each(['active', 'draft', 'disabled', undefined])('refuses a vote that has not ended (status %j) without reading recipients', async (status) => {
      proxyRequest.mockResolvedValue({ ...endedVote, status });

      await expect(service.getVoteSummaryPreview(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 409, code: VOTE_SUMMARY_NOT_ENDED });
      expect(service.getVoteSummaryRecipients).not.toHaveBeenCalled();
    });

    it('splits ready and missing-email voters and counts unique and shared addresses', async () => {
      const preview = await service.getVoteSummaryPreview(req, CANONICAL_UID);

      expect(preview.ready.map(({ uid }) => uid)).toEqual(['r-1', 'r-3', 'r-4']);
      expect(preview.missing_email.map(({ uid }) => uid)).toEqual(['r-2']);
      expect(preview.unique_email_count).toBe(2);
      expect(preview.shared_email_voter_count).toBe(2);
    });

    it('returns identity fields only and logs counts, never addresses', async () => {
      const preview = await service.getVoteSummaryPreview(req, CANONICAL_UID);

      expect(Object.keys(preview).sort()).toEqual(['missing_email', 'ready', 'shared_email_voter_count', 'unique_email_count']);
      for (const recipient of [...preview.ready, ...preview.missing_email]) {
        expect(Object.keys(recipient).every((key) => ['uid', 'user_name', 'user_email', 'username'].includes(key))).toBe(true);
      }
      expect(JSON.stringify(vi.mocked(logger.debug).mock.calls)).not.toContain('@acme-motors.example');
    });

    it('keeps username-only voters identifiable in the missing-email preview', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([{ uid: 'r-lfid', username: 'drew-example' }]);
      const preview = await service.getVoteSummaryPreview(req, CANONICAL_UID);
      expect(preview.missing_email).toEqual([{ uid: 'r-lfid', username: 'drew-example' }]);
      expect(preview.unique_email_count).toBe(0);
    });

    it('does not send anything', async () => {
      await service.getVoteSummaryPreview(req, CANONICAL_UID);

      expect(sendEmail).not.toHaveBeenCalled();
    });
  });

  describe('sendVoteSummary (#3662)', () => {
    const endedVote = { ...voteFixture, uid: CANONICAL_UID, name: 'Spring Election', status: 'ended' };
    const resultsFixture: VoteResultsResponse = {
      poll_results: [
        {
          question: { question_id: 'q-1', prompt: 'Approve the charter?', type: 'single_choice', choices: [{ choice_id: 'c-yes', choice_text: 'Yes' }] },
          generic_choice_votes: [{ choice_id: 'c-yes', vote_count: 3, percentage: 100 }],
          ranked_choice_votes: [],
        },
      ],
      comment_results: [],
      num_recipients: 5,
      num_votes_cast: 3,
      num_abstained: 0,
      poll_end_time: '2026-01-01T00:00:00Z',
    };
    const recipientsFixture = [
      { uid: 'r-1', user_name: 'Avery Example', user_email: 'avery@acme-motors.example' },
      { uid: 'r-2', user_name: 'Blake Example', user_email: 'blake@acme-motors.example' },
    ];
    const [avery, blake] = recipientsFixture;
    const withOutcome = (recipient: VoteSummaryRecipient, outcome: VoteSummaryRecipientOutcome): VoteSummaryRecipientResult => ({ ...recipient, outcome });

    beforeEach(() => {
      proxyRequest.mockResolvedValue(endedVote);
      vi.spyOn(service, 'getVoteResults').mockResolvedValue(resultsFixture);
      vi.spyOn(service, 'getVoteSummaryRecipients').mockResolvedValue(recipientsFixture);
    });
    afterEach(() => vi.restoreAllMocks());

    it('checks writer access before reading the vote, results or recipients', async () => {
      const forbidden = new MicroserviceError('Forbidden', 403, 'FORBIDDEN', {});
      assertVoteWrite.mockRejectedValueOnce(forbidden);

      await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toBe(forbidden);

      expect(proxyRequest).not.toHaveBeenCalled();
      expect(service.getVoteResults).not.toHaveBeenCalled();
      expect(service.getVoteSummaryRecipients).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it.each(['active', 'draft', 'disabled', undefined])(
      'refuses a vote that has not ended (status %j) before reading results or recipients',
      async (status) => {
        proxyRequest.mockResolvedValue({ ...endedVote, status });

        await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 409, code: VOTE_SUMMARY_NOT_ENDED });

        expect(service.getVoteResults).not.toHaveBeenCalled();
        expect(service.getVoteSummaryRecipients).not.toHaveBeenCalled();
        expect(sendEmail).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['held results', { ...resultsFixture, results_held: true }],
      ['results without an abstention count', { ...resultsFixture, num_abstained: undefined }],
    ])('refuses to email %s as a final summary', async (_label, results) => {
      vi.mocked(service.getVoteResults).mockResolvedValue(results);

      await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({
        statusCode: 502,
        code: VOTE_SUMMARY_PRECHECK_FAILED,
      });
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('preserves usernames in per-voter results without attempting email for a missing address', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([{ uid: 'r-lfid', username: 'drew-example' }]);
      const result = await service.sendVoteSummary(req, CANONICAL_UID);
      expect(result.recipients).toEqual([{ uid: 'r-lfid', username: 'drew-example', outcome: 'skipped' }]);
      expect(result.skipped_count).toBe(1);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it('sends one email per recipient and returns the sent count', async () => {
      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(service.getVoteResults).toHaveBeenCalledWith(req, CANONICAL_UID, { canWrite: true });

      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(result).toEqual({
        recipient_count: 2,
        failed_count: 0,
        skipped_count: 0,
        uncertain_count: 0,
        recipients: [withOutcome(avery, 'sent'), withOutcome(blake, 'sent')],
      });
    });

    it('sends the identical rendered email to every recipient — never personalized per voter', async () => {
      await service.sendVoteSummary(req, CANONICAL_UID);

      const [firstCall, secondCall] = sendEmail.mock.calls;
      expect(firstCall[1]).toMatchObject({ to: 'avery@acme-motors.example' });
      expect(secondCall[1]).toMatchObject({ to: 'blake@acme-motors.example' });
      expect(firstCall[1].subject).toBe(secondCall[1].subject);
      expect(firstCall[1].html).toBe(secondCall[1].html);
      expect(firstCall[1].text).toBe(secondCall[1].text);
    });

    it('does not send to recipients with no email and reports them as skipped', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([...recipientsFixture, { uid: 'r-3', user_name: 'No Email' }]);

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(result).toEqual({
        recipient_count: 2,
        failed_count: 0,
        skipped_count: 1,
        uncertain_count: 0,
        recipients: [withOutcome(avery, 'sent'), withOutcome(blake, 'sent'), withOutcome({ uid: 'r-3', user_name: 'No Email' }, 'skipped')],
      });
    });

    it('deduplicates recipients sharing the same email before sending', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([
        ...recipientsFixture,
        { uid: 'r-dup', user_name: 'Dup', user_email: 'AVERY@acme-motors.example' },
      ]);

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(result.recipient_count).toBe(2);
      // Collapsed by a shared email is not skipped: that voter got the same email via the sibling row.
      expect(result.skipped_count).toBe(0);
    });

    it.each([
      ['sent', () => sendEmail.mockResolvedValue({ email_id: 'email-sent' })],
      ['failed', () => sendEmail.mockResolvedValueOnce({ email_id: 'email-sent' }).mockResolvedValueOnce({})],
      [
        'uncertain',
        () =>
          sendEmail
            .mockResolvedValueOnce({ email_id: 'email-sent' })
            .mockRejectedValueOnce(new MicroserviceError('Unable to reach the email service', 502, 'EMAIL_SEND_FAILED', { transportFailure: true })),
      ],
    ] as const)("gives voters sharing an address that address's %s outcome (#4830)", async (outcome, arrange) => {
      const sharer = { uid: 'r-dup', user_name: 'Blake Alias', user_email: 'BLAKE@acme-motors.example' };
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([...recipientsFixture, sharer]);
      arrange();

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(result.recipients).toEqual([withOutcome(avery, 'sent'), withOutcome(blake, outcome), withOutcome(sharer, outcome)]);
    });

    it('logs counts only, never recipient names or addresses (#4830)', async () => {
      await service.sendVoteSummary(req, CANONICAL_UID);

      expect(logger.info).toHaveBeenCalledWith(req, 'send_vote_summary', 'Sent vote close summary', {
        vote_uid: CANONICAL_UID,
        recipient_count: 2,
        failed_count: 0,
        skipped_count: 0,
        uncertain_count: 0,
      });
    });

    it('counts a partial send failure without throwing, and logs a warning for the failed recipient', async () => {
      sendEmail
        .mockResolvedValueOnce({ email_id: 'email-sent' })
        .mockRejectedValueOnce(new MicroserviceError('Rejected before sending', 502, 'EMAIL_SEND_FAILED', {}));

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(result).toEqual({
        recipient_count: 1,
        failed_count: 1,
        skipped_count: 0,
        uncertain_count: 0,
        recipients: [withOutcome(avery, 'sent'), withOutcome(blake, 'failed')],
      });
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'send_vote_summary',
        'Summary email was not confirmed sent to one recipient',
        expect.objectContaining({ vote_uid: CANONICAL_UID, recipient_uid: 'r-2', outcome: 'failed' })
      );
    });

    // #3662: emailService.sendEmail resolves without throwing when sending is disabled or the
    // recipient is filtered — it only omits `email_id`. A recipient whose send was
    // accepted-but-not-sent must count as failed, not sent.
    it('counts a fulfilled-but-unsent reply (no email_id) as a failure, not a send', async () => {
      sendEmail.mockResolvedValueOnce({ email_id: 'email-sent' }).mockResolvedValueOnce({});

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(result).toEqual({
        recipient_count: 1,
        failed_count: 1,
        skipped_count: 0,
        uncertain_count: 0,
        recipients: [withOutcome(avery, 'sent'), withOutcome(blake, 'failed')],
      });
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'send_vote_summary',
        'Summary email was not confirmed sent to one recipient',
        expect.objectContaining({ vote_uid: CANONICAL_UID, recipient_uid: 'r-2', outcome: 'failed' })
      );
    });

    it('throws a retry-safe 502 when every send is confirmed failed, reporting none sent', async () => {
      sendEmail.mockRejectedValue(new MicroserviceError('Rejected before sending', 502, 'EMAIL_SEND_FAILED', {}));

      await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({
        statusCode: 502,
        code: VOTE_SUMMARY_SEND_FAILED,
        message: 'No summaries were sent. Please try again.',
      });
    });

    it('lists every voter in the 502 details without exposing identities to error logs (#4830)', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([...recipientsFixture, { uid: 'r-3', user_name: 'No Email' }]);
      sendEmail.mockRejectedValue(new MicroserviceError('Rejected before sending', 502, 'EMAIL_SEND_FAILED', {}));

      const error = await service.sendVoteSummary(req, CANONICAL_UID).catch((caught: unknown) => caught);

      expect((error as MicroserviceError).toResponse()['details']).toEqual({
        recipient_count: 0,
        failed_count: 2,
        skipped_count: 1,
        uncertain_count: 0,
        recipients: [withOutcome(avery, 'failed'), withOutcome(blake, 'failed'), withOutcome({ uid: 'r-3', user_name: 'No Email' }, 'skipped')],
      });

      const failure = error as MicroserviceError;
      for (const logValue of [failure.getLogContext(), customErrorSerializer(failure), failure]) {
        const serialized = JSON.stringify(logValue);
        expect(serialized).not.toContain('recipients');
        for (const recipient of recipientsFixture) {
          expect(serialized).not.toContain(recipient.user_name);
          expect(serialized).not.toContain(recipient.user_email);
        }
      }
    });

    it('treats a rejected email-service reply (not marked as a transport failure) as failed, not uncertain', async () => {
      sendEmail.mockRejectedValue(new MicroserviceError('The email service rejected the email', 502, 'EMAIL_SEND_FAILED', {}));

      await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 502, code: VOTE_SUMMARY_SEND_FAILED });
    });

    it.each([new Error('Unexpected send error'), new TypeError('Unexpected reply'), new MicroserviceError('Unknown error', 502, 'UNKNOWN', {}), undefined])(
      'treats an unrecognized rejection %j as uncertain rather than retry-safe',
      async (reason) => {
        sendEmail.mockRejectedValue(reason);

        await expect(service.sendVoteSummary(req, CANONICAL_UID)).resolves.toEqual({
          recipient_count: 0,
          failed_count: 0,
          skipped_count: 0,
          uncertain_count: 2,
          recipients: [withOutcome(avery, 'uncertain'), withOutcome(blake, 'uncertain')],
        });
        expect(sendEmail).toHaveBeenCalledTimes(2);
        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'send_vote_summary',
          'Summary email was not confirmed sent to one recipient',
          expect.objectContaining({ outcome: 'uncertain' })
        );
      }
    );

    it('counts a transport-marked rejection as uncertain, not failed, and logs it', async () => {
      sendEmail
        .mockResolvedValueOnce({ email_id: 'email-sent' })
        .mockRejectedValueOnce(new MicroserviceError('Unable to reach the email service', 502, 'EMAIL_SEND_FAILED', { transportFailure: true }));

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(result).toEqual({
        recipient_count: 1,
        failed_count: 0,
        skipped_count: 0,
        uncertain_count: 1,
        recipients: [withOutcome(avery, 'sent'), withOutcome(blake, 'uncertain')],
      });
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'send_vote_summary',
        'Summary email was not confirmed sent to one recipient',
        expect.objectContaining({ recipient_uid: 'r-2', outcome: 'uncertain' })
      );
    });

    it('reports sent, failed, uncertain and skipped together on a mixed send', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([
        ...recipientsFixture,
        { uid: 'r-3', user_name: 'Casey Example', user_email: 'casey@acme-motors.example' },
        { uid: 'r-4', user_name: 'Drew Example', user_email: 'drew@acme-motors.example' },
        { uid: 'r-5', user_name: 'No Email' },
      ]);
      sendEmail
        .mockResolvedValueOnce({ email_id: 'email-sent' })
        .mockRejectedValueOnce(new MicroserviceError('Rejected before sending', 502, 'EMAIL_SEND_FAILED', {}))
        .mockRejectedValueOnce(new MicroserviceError('Unable to reach the email service', 502, 'EMAIL_SEND_FAILED', { transportFailure: true }))
        .mockResolvedValueOnce({});

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(result).toEqual({
        recipient_count: 1,
        failed_count: 2,
        skipped_count: 1,
        uncertain_count: 1,
        recipients: [
          withOutcome(avery, 'sent'),
          withOutcome(blake, 'failed'),
          withOutcome({ uid: 'r-3', user_name: 'Casey Example', user_email: 'casey@acme-motors.example' }, 'uncertain'),
          withOutcome({ uid: 'r-4', user_name: 'Drew Example', user_email: 'drew@acme-motors.example' }, 'failed'),
          withOutcome({ uid: 'r-5', user_name: 'No Email' }, 'skipped'),
        ],
      });
    });

    it('returns 200 with counts, not a 502, when every send is uncertain', async () => {
      sendEmail.mockRejectedValue(new MicroserviceError('Unable to reach the email service', 502, 'EMAIL_SEND_FAILED', { transportFailure: true }));

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(result).toEqual({
        recipient_count: 0,
        failed_count: 0,
        skipped_count: 0,
        uncertain_count: 2,
        recipients: [withOutcome(avery, 'uncertain'), withOutcome(blake, 'uncertain')],
      });
    });

    it('returns skipped counts without sending when no invited voter has an email', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([
        { uid: 'r-1', user_name: 'No Email One' },
        { uid: 'r-2', user_name: 'No Email Two' },
      ]);

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(sendEmail).not.toHaveBeenCalled();
      expect(result).toEqual({
        recipient_count: 0,
        failed_count: 0,
        skipped_count: 2,
        uncertain_count: 0,
        recipients: [withOutcome({ uid: 'r-1', user_name: 'No Email One' }, 'skipped'), withOutcome({ uid: 'r-2', user_name: 'No Email Two' }, 'skipped')],
      });
    });

    describe('pre-send failures', () => {
      it('marks an unexpected failure reading the results as VOTE_SUMMARY_PRECHECK_FAILED, with nothing sent', async () => {
        vi.mocked(service.getVoteResults).mockRejectedValue(new Error('boom'));

        await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 500, code: VOTE_SUMMARY_PRECHECK_FAILED });
        expect(sendEmail).not.toHaveBeenCalled();
      });

      it('keeps the upstream status when a pre-send read fails with a service error', async () => {
        vi.mocked(service.getVoteSummaryRecipients).mockRejectedValue(new MicroserviceError('Bad gateway', 502, 'UPSTREAM', {}));

        await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 502, code: VOTE_SUMMARY_PRECHECK_FAILED });
        expect(sendEmail).not.toHaveBeenCalled();
      });

      it('passes a 429 through unchanged', async () => {
        const limited = new MicroserviceError('Too many requests', 429, 'RATE_LIMITED', {});
        assertVoteWrite.mockRejectedValueOnce(limited);

        await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toBe(limited);
      });

      it('passes a not-ended conflict through unchanged', async () => {
        proxyRequest.mockResolvedValue({ ...endedVote, status: 'active' });

        await expect(service.sendVoteSummary(req, CANONICAL_UID)).rejects.toMatchObject({ statusCode: 409, code: VOTE_SUMMARY_NOT_ENDED });
      });
    });

    it('does not throw when there are no recipients at all — nothing to send', async () => {
      vi.mocked(service.getVoteSummaryRecipients).mockResolvedValue([]);

      const result = await service.sendVoteSummary(req, CANONICAL_UID);

      expect(sendEmail).not.toHaveBeenCalled();
      expect(result).toEqual({ recipient_count: 0, failed_count: 0, skipped_count: 0, uncertain_count: 0, recipients: [] });
    });

    it('renders first-choice vote counts and percentages for a ranked-choice question', async () => {
      vi.mocked(service.getVoteResults).mockResolvedValue({
        ...resultsFixture,
        poll_results: [
          {
            question: { question_id: 'q-2', prompt: 'Rank the candidates', type: 'single_choice', choices: [{ choice_id: 'c-a', choice_text: 'Alex' }] },
            generic_choice_votes: [],
            ranked_choice_votes: [{ choice_id: 'c-a', rank_counts: [{ rank: 1, count: 2 }], condorcet_matrix: [] }],
          },
        ],
      });

      await service.sendVoteSummary(req, CANONICAL_UID);

      const { html, text } = sendEmail.mock.calls[0][1];
      expect(html).toContain('Alex (first-choice votes)');
      expect(html).toContain('2 (100%)');
      expect(text).toContain('Alex (first-choice votes): 2 (100%)');
    });

    it('reports 0% for a ranked-choice question with no first-choice votes at all', async () => {
      vi.mocked(service.getVoteResults).mockResolvedValue({
        ...resultsFixture,
        poll_results: [
          {
            question: { question_id: 'q-2', prompt: 'Rank the candidates', type: 'single_choice', choices: [{ choice_id: 'c-a', choice_text: 'Alex' }] },
            generic_choice_votes: [],
            ranked_choice_votes: [{ choice_id: 'c-a', rank_counts: [], condorcet_matrix: [] }],
          },
        ],
      });

      await service.sendVoteSummary(req, CANONICAL_UID);

      const { html } = sendEmail.mock.calls[0][1];
      expect(html).toContain('0 (0%)');
    });
  });
});
