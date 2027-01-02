// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Same shape as access-check.service.spec.ts: the `@lfx-one/shared/*` alias isn't wired into
// this app's vitest config, so runtime collaborators are mocked. This file's own imports from
// `@lfx-one/shared/interfaces` are type-only, so esbuild elides them.
const { proxyRequest, proxyRequestWithResponse, logger, isServerFeatureEnabled } = vi.hoisted(() => ({
  proxyRequest: vi.fn(),
  proxyRequestWithResponse: vi.fn(),
  logger: { warning: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn(), success: vi.fn(), startOperation: vi.fn(() => 0) },
  // Typed as taking the flag, matching the real isServerFeatureEnabled(flag). Declared as
  // `vi.fn(() => false)` the mock accepted NO argument, so a per-flag mockImplementation
  // could not typecheck against it -- and only `yarn build` caught that, since check-types
  // skips spec files. The type is declared on the mock rather than as a named parameter so
  // there is no unused binding for no-unused-vars to reject.
  isServerFeatureEnabled: vi.fn<(flag: unknown) => boolean>(() => false),
}));

vi.mock('../helpers/server-feature-flag.helper', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isServerFeatureEnabled,
}));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));

// The real logger reads request fields this spec's `{}` stand-in does not have. Mocked rather
// than fattening `req`, because the log line is not what these tests are about — and a real
// logger would print two warnings per run for the paths that deliberately exercise them.
vi.mock('./logger.service', () => ({ logger }));

import {
  CAMPAIGN_BID_OUTCOME_UNCONFIRMED,
  LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED,
  CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED,
  CAMPAIGN_CREATE_STALE_BRIEF_MESSAGE,
  CAMPAIGN_NEGATIVE_KEYWORDS_OUTCOME_UNCONFIRMED,
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_ADS_MAX_CALLOUTS,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  GOOGLE_ADS_MAX_SITELINKS,
  GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON,
  JOB_LOST_MESSAGE,
  MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH,
  MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
  LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
  REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED,
} from '@lfx-one/shared/constants';
import { REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED } from '@lfx-one/shared/constants/campaign-reddit-targeting-update.constants';
import { readFileSync } from 'node:fs';

import type { Request } from 'express';

import type { CampaignBriefOutput, CampaignType, CreativeAssetRole } from '@lfx-one/shared/interfaces';

import { MicroserviceError } from '../errors/microservice.error';
import { ServiceValidationError } from '../errors/service-validation.error';
import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import {
  adaptJobPollResponse,
  asResumeRefusal,
  CampaignServiceClient,
  creativeAssetUploadBody,
  deriveEventSlug,
  briefDispatchEventName,
  fromBriefResponse,
  isCampaignServiceJobId,
  multiCampaignPlatforms,
  readBriefValidator,
} from './campaign-service.service';

const req = {} as unknown as Request;

function briefWithSlug(slug: string): CampaignBriefOutput {
  return {
    eventDetails: {
      sourceText: '',
      name: 'KubeCon EU 2026',
      dates: '2026-03-23 to 2026-03-26',
      city: 'Amsterdam',
      countryCode: 'NL',
      audience: 'platform engineers',
      themes: ['kubernetes'],
      registrationUrl: 'https://events.linuxfoundation.org/kubecon-eu-2026/',
      speakers: [],
      slug,
      formatNotes: '',
      // The five event-link/description fields are required on `CampaignEventDetails` and are
      // blank here deliberately: this fixture exists to exercise SLUG derivation, and a blank
      // string is what `coerceCampaignEventDetails` yields for a brief whose upstream payload
      // omits them -- so it is the realistic shape, not a placeholder.
      description: '',
      agendaUrl: '',
      cfpUrl: '',
      venueUrl: '',
      sponsorshipUrl: '',
    },
    structuredCopy: { headline: 'Register now' },
    keywords: [{ term: 'kubecon', matchType: 'Exact', intentLevel: 'High', notes: '' }],
    hsUtm: 'kubecon-eu-2026',
    totalBudget: 5000,
    campaignGoal: 'conversions',
    programType: 'events',
    selectedPlatforms: ['google-ads'],
  };
}

const NOT_FOUND = new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody: { code: '404', message: 'the resource was not found' } });

/**
 * An `ApiResponse` as `proxyRequestWithResponse` resolves it.
 *
 * The ETag goes in `headers`, never in `data`, because that is where campaign-service actually
 * puts it: `design/brief.go` maps it to the `ETag` response header on every brief response, so
 * the generated body struct has no such field. A fake that answered `{ etag }` out of the body
 * would pass against an implementation that reads `data.etag` and always gets `undefined` —
 * exactly the bug these specs exist to pin.
 *
 * Lower-cased key, matching `api-client.service.ts`, which builds this map from a fetch
 * `Headers` iteration.
 */
function apiResponse<T>(data: T, headers: Record<string, string> = {}): { data: T; status: number; statusText: string; headers: Record<string, string> } {
  return { data, status: 200, statusText: 'OK', headers };
}

describe('adaptJobPollResponse', () => {
  // The poller terminates on `takeWhile((s) => s.status === 'running', true)`. `queued` is the
  // state every job is in on its first tick, so forwarding it raw stops the poll immediately
  // and reports a finished create with no campaigns — for a job that has not started.
  it('maps queued to running so the first poll does not terminate the job', () => {
    expect(adaptJobPollResponse({ job_id: 'j1', status: 'queued' })).toEqual({ status: 'running' });
  });

  it('maps running to running', () => {
    expect(adaptJobPollResponse({ job_id: 'j1', status: 'running' })).toEqual({ status: 'running' });
  });

  // The mirror-image failure, and NOT a hang — `takeWhile(..., true)` is inclusive, so a raw
  // `succeeded` is emitted and the poll completes promptly. The damage is downstream:
  // `getCreateResult` matches none of its arms on that status, falls through to its last
  // `throw`, and reports "Campaign creation is taking longer than expected" for a job that
  // finished immediately and successfully — with the campaigns it created never rendered.
  it('maps succeeded to done and converts the per-platform results', () => {
    expect(
      adaptJobPollResponse({
        job_id: 'j1',
        status: 'succeeded',
        result: [{ platform: 'google-ads', ok: true, campaign_id: '123' }],
      })
    ).toEqual({
      status: 'done',
      platformResults: [{ platform: 'google-ads', ok: true, campaignId: '123', error: undefined }],
      error: undefined,
    });
  });

  it('passes the HubSpot draft link through to the platform result', () => {
    const adapted = adaptJobPollResponse({
      job_id: 'j1',
      status: 'succeeded',
      result: [{ platform: 'hubspot', ok: true, campaign_id: 'c1', hubspot_url: 'https://app.hubspot.com/email/1/edit/c1/settings' }],
    });

    expect(adapted.platformResults?.[0].hubspotUrl).toBe('https://app.hubspot.com/email/1/edit/c1/settings');
  });

  it('passes the platform warnings through, dropping blank and non-string entries', () => {
    const adapted = adaptJobPollResponse({
      job_id: 'j1',
      status: 'succeeded',
      result: [
        { platform: 'hubspot', ok: true, campaign_id: 'c1', warnings: ['The hero image could not be added.', '  ', 42 as never] },
        { platform: 'google-ads', ok: true, campaign_id: 'g1' },
      ],
    });

    expect(adapted.platformResults?.[0].warnings).toEqual(['The hero image could not be added.']);
    expect(adapted.platformResults?.[1].warnings).toBeUndefined();
  });

  it('collapses duplicate warnings, which the UI keys by their text', () => {
    const adapted = adaptJobPollResponse({
      job_id: 'j1',
      status: 'succeeded',
      result: [{ platform: 'hubspot', ok: true, campaign_id: 'c1', warnings: ['Same.', ' Same. ', 'Other.'] }],
    } as never);

    expect(adapted.platformResults?.[0].warnings).toEqual(['Same.', 'Other.']);
  });

  it('bounds the warnings an upstream response can carry', () => {
    const many = Array.from({ length: 25 }, (_, i) => `warning ${i}`);
    const long = 'x'.repeat(2000);
    const adapted = adaptJobPollResponse({
      job_id: 'j1',
      status: 'succeeded',
      result: [{ platform: 'hubspot', ok: true, campaign_id: 'c1', warnings: [long, ...many] }],
    });

    const warnings = adapted.platformResults?.[0].warnings ?? [];
    expect(warnings).toHaveLength(10);
    expect(warnings[0]).toHaveLength(500);
  });

  // A partial job created real campaigns. Reporting the JOB as failed would hide them; each
  // platform's own `ok` flag carries the per-platform truth.
  it('maps partial to done and keeps both the succeeded and the failed platform', () => {
    const adapted = adaptJobPollResponse({
      job_id: 'j1',
      status: 'partial',
      result: [
        { platform: 'google-ads', ok: true, campaign_id: '123' },
        { platform: 'meta-ads', ok: false, error: 'budget rejected' },
      ],
    });

    expect(adapted.status).toBe('done');
    expect(adapted.platformResults).toEqual([
      { platform: 'google-ads', ok: true, campaignId: '123', error: undefined },
      { platform: 'meta-ads', ok: false, campaignId: undefined, error: 'budget rejected' },
    ]);
  });

  it('maps failed to error and always carries a message', () => {
    expect(adaptJobPollResponse({ job_id: 'j1', status: 'failed' })).toEqual({
      status: 'error',
      platformResults: undefined,
      error: 'campaign creation failed',
    });
    expect(adaptJobPollResponse({ job_id: 'j1', status: 'failed', error: 'no credentials' }).error).toBe('no credentials');
  });

  // An unrecognised status is a contract change, not a terminal state. `done` would claim
  // campaigns exist that nobody verified.
  it('treats an unrecognised status as an error rather than as done', () => {
    const adapted = adaptJobPollResponse({ job_id: 'j1', status: 'cancelled' } as never);
    expect(adapted.status).toBe('error');
    expect(adapted.error).toContain('cancelled');
  });

  // campaign-service reports neither ad-group/keyword/ad counts nor a campaign URL. Synthesising
  // a `result` here would make the implementation tab render "0 ad groups · 0 keywords · 0 ads"
  // and an empty link for a campaign that really has them.
  it('never synthesises a CampaignCreateResponse result', () => {
    const adapted = adaptJobPollResponse({ job_id: 'j1', status: 'succeeded', result: [{ platform: 'google-ads', ok: true, campaign_id: '1' }] });
    expect(adapted.result).toBeUndefined();
  });
});

describe('isCampaignServiceJobId', () => {
  // Creation is NOT cut over: it still mints `job_<epoch>_<rand>` in `campaign-proxy.service.ts`,
  // and campaign-service's `get-job` declares `Format(FormatUUID)` on the path parameter. Routing
  // on the flag alone would 400 every poll the moment the flag was turned on — breaking the exact
  // flow the flag exists to fix. The shape is what makes the two sources distinguishable.
  it('accepts a campaign-service UUID job id', () => {
    expect(isCampaignServiceJobId('3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe(true);
    expect(isCampaignServiceJobId('3F2504E0-4F89-11D3-9A0C-0305E82C3301')).toBe(true);
  });

  it('rejects the in-process job id shape so those polls keep their current source', () => {
    expect(isCampaignServiceJobId('job_1754812800000_a1b2c3')).toBe(false);
    expect(isCampaignServiceJobId('')).toBe(false);
    expect(isCampaignServiceJobId('3f2504e0-4f89-11d3-9a0c-0305e82c330')).toBe(false);
    expect(isCampaignServiceJobId('3f2504e0-4f89-11d3-9a0c-0305e82c3301-extra')).toBe(false);
  });
});

describe('CampaignServiceClient.getJobStatus', () => {
  beforeEach(() => {
    proxyRequest.mockReset();
  });

  // The SLUG goes on the wire, deliberately un-resolved. `create-brief` accepts a slug only
  // (`Pattern(^[a-z0-9]+(-[a-z0-9]+)*$)`, which a UUID fails) and stores exactly that string;
  // `GetJob` then scopes with an EXACT `b.project_id = $2`. Polling under the project's uid
  // would look more canonical and never find the job.
  // Was "scopes the request to the tlf slug". The slug is now the CALLER'S, because creation
  // through campaign-service makes UUID jobs real and a hardcoded 'tlf' would poll another
  // foundation's scope — `GetJob` joins `b.project_id` with an exact comparison, so it would
  // answer `not_found` for a running job, and `not_found` is terminal for the poller (LFXV2-3195).
  it("scopes the request to the CALLER's project slug, not a hardcoded one", async () => {
    proxyRequest.mockResolvedValue({ job_id: 'j1', status: 'queued' });

    await expect(new CampaignServiceClient().getJobStatus(req, 'j1', 'cncf')).resolves.toEqual({ status: 'running' });
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/jobs/j1', 'GET');
  });

  // Still a SLUG on the wire, never a resolved uid: campaign_briefs.project_id stores the exact
  // string the create was made with.
  it('sends the slug verbatim rather than resolving it', async () => {
    proxyRequest.mockResolvedValue({ job_id: 'j1', status: 'queued' });

    await new CampaignServiceClient().getJobStatus(req, 'j1', 'tlf');
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/jobs/j1', 'GET');
  });

  it('encodes both the job id and the slug into the path', async () => {
    proxyRequest.mockResolvedValue({ job_id: 'a/b', status: 'running' });

    await new CampaignServiceClient().getJobStatus(req, 'a/b', 'a/b');
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%2Fb/jobs/a%2Fb', 'GET');
  });

  // The flag-off path returns a `not_found` STATUS for an unknown job, and the poller has an
  // arm for it. A thrown 404 would take a different branch in the component, so the two sides
  // of the cutover would disagree on an outcome only the expired-job case reaches.
  it('translates campaign-service own typed 404 into the not_found status the in-process path returns', async () => {
    proxyRequest.mockRejectedValue(new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody: { code: '404', message: 'the resource was not found' } }));

    await expect(new CampaignServiceClient().getJobStatus(req, 'j1', 'tlf')).resolves.toEqual({
      status: 'not_found',
      error: JOB_LOST_MESSAGE,
    });
  });

  // The cutover's most likely first-deploy failure: the campaign-service route is absent or
  // misrouted and the GATEWAY answers 404. `not_found` is terminal for the poller, so accepting
  // that 404 would tell the user a running campaign was lost AND bury the misconfiguration.
  // Traefik's 404 is plain text, which `api-client.service.ts` leaves as a null `errorBody`.
  it.each([
    ['a plain-text gateway 404 (null body)', null],
    ['an untyped JSON 404', { error: 'not found' }],
    ['a 404 whose code is not the literal string', { code: 404, message: 'nope' }],
  ])('rethrows %s rather than reporting the job lost', async (_label, errorBody) => {
    proxyRequest.mockRejectedValue(new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody }));

    await expect(new CampaignServiceClient().getJobStatus(req, 'j1', 'tlf')).rejects.toMatchObject({ statusCode: 404 });
  });

  // Only 404. Anything else means the status is UNKNOWN, and reporting unknown as `not_found`
  // tells the user their campaign creation was lost when it may be running fine.
  it.each([401, 500, 503])('rethrows a %i rather than reporting the job lost', async (statusCode) => {
    proxyRequest.mockRejectedValue(new MicroserviceError('upstream', statusCode, 'ERR'));

    await expect(new CampaignServiceClient().getJobStatus(req, 'j1', 'tlf')).rejects.toMatchObject({ statusCode });
  });
});

describe('deriveEventSlug', () => {
  // `planning-tab.component.ts` synthesises event details when the scrape produced none, taking
  // the slug from the pasted URL's last path segment — which is `''` for a bare origin. Both
  // `find-brief` and `BriefInput` declare MinLength(1), so an unchecked empty slug is a 400
  // naming a field the user never filled in.
  it.each(['', '   ', '\t\n'])('rejects the empty slug the URL fallback can produce (%j)', (slug) => {
    expect(deriveEventSlug(briefWithSlug(slug))).toBeNull();
  });

  // Trimming DETECTS emptiness; it must not rewrite the value. The slug is the lookup key for
  // every later find, so normalizing here and not wherever the next one is written would make
  // the two disagree about which brief belongs to this event.
  it('returns a padded slug unchanged rather than normalising the lookup key', () => {
    expect(deriveEventSlug(briefWithSlug(' kubecon-eu-2026 '))).toBe(' kubecon-eu-2026 ');
  });
});

describe('CampaignServiceClient.saveBrief', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    proxyRequestWithResponse.mockReset();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  // The documented first-time case: `design/brief.go:302` calls a find-brief 404 "the ordinary
  // first-time-generation case — the caller then generates one and POSTs it to create-brief."
  it('creates the brief when campaign-service reports none for the slug', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"2"' }));

    // `allowEtagFallback` — these exercise the FALLBACK validator, which is now reached only by
    // explicit permission (the user saw a stale-brief warning and proceeded). Without the flag an
    // absent validator means "unknown" and the save is refused.
    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'tlf', 'b-1', null, true)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      // The APPROVAL's validator, not the create's: approve bumps `version`, so the create's
      // ETag is stale the moment it succeeds and would 412 the next write.
      etag: '"2"',
      created: true,
      approved: true,
    });

    // The find sends the FULL key. Upstream keys a brief on (project, event_slug, delivery_type,
    // stage), so a lookup naming only the slug would match an arbitrary member of the event's
    // brief set — the paid plan or any send in its email series.
    expect(proxyRequestWithResponse).toHaveBeenNthCalledWith(1, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs', 'GET', {
      event_slug: 'kubecon-eu-2026',
      delivery_type: 'paid-marketing',
      stage: '',
    });
    expect(proxyRequestWithResponse.mock.calls[1]?.[3]).toBe('POST');
  });

  // A create-409 means another save of this event landed first. It is NOT retried as a replace.
  // The colliding request is whichever POST arrived second, and that is not necessarily the one
  // that STARTED second — so a retry would let a slow earlier save overwrite the newer brief that
  // already succeeded and already told its user "Brief saved." Nothing here can order the two, so
  // the conflict is reported. Concurrency within one session is removed in the component instead,
  // by running its saves one at a time.
  /**
   * The core of LFXV2-3200: a caller that cannot NAME the stored brief must not replace it.
   *
   * Two routes reach a save with no known id, and only one involves a slug mismatch — the other
   * is a reload or a second tab, where the slugs agree perfectly and the page simply never
   * loaded the brief. So this refuses on ownership rather than on any slug comparison, and
   * returns the blocking id so the caller can offer to load it instead of only failing.
   */
  it('does not hand back the id of a brief the caller was told it does not own', async () => {
    // The id was the whole attack. A caller could omit `brief_id`, read `existing.brief.id` out
    // of this refusal, then replay it with `etag_fallback=1` -- the ownership check accepts the
    // echoed id as proof and the fallback supplies a freshly read validator, overwriting content
    // the caller never opened. Withholding the id leaves the replay nothing to replay.
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'someone-elses', version: 3 }, { etag: '"3"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf');

    expect(result.conflict).toBe('unowned-brief-exists');
    expect(result.briefId).toBe('');
    // Belt and braces: the id must not appear anywhere in the payload.
    expect(JSON.stringify(result)).not.toContain('someone-elses');
  });

  it('refuses to replace a stored brief the caller cannot prove it owns', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', null);

    expect(result).toMatchObject({ conflict: 'unowned-brief-exists', briefId: '', created: false, approved: false });
    // One upstream call — the find. No PUT was attempted.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  // A DIFFERENT id is the same refusal as none: holding some other event's brief id is not
  // ownership of this one, and treating it as such is how a stale page overwrites a fresh row.
  it('refuses when the caller names a different brief than the one stored', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-999');

    expect(result).toMatchObject({ conflict: 'unowned-brief-exists', briefId: '' });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('reports a create conflict rather than overwriting the brief that won the race', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND).mockRejectedValueOnce(new MicroserviceError('conflict', 409, 'CONFLICT'));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).rejects.toThrow('conflict');
    // The find and the POST, and nothing after: no re-find, no PUT.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });

  // The page is reachable by an ED of any foundation — `campaignAccessGuard` gates on persona
  // and `projectQueryParamGuard` seeds the context from `?project=` — while campaign-service
  // scopes every brief on its project. A hard-coded `tlf` would file a CNCF ED's brief in TLF's
  // table, under a unique index that then collides it with unrelated TLF work for the same event.
  it("files the brief under the caller's foundation rather than a fixed slug", async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"2"' }));

    await new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'cncf', 'b-1');

    expect(proxyRequestWithResponse.mock.calls.map((call: unknown[]) => call[2])).toEqual([
      '/projects/cncf/briefs',
      '/projects/cncf/briefs',
      '/projects/cncf/briefs/b-1/approve',
    ]);
  });

  // campaign-service writes every brief as `draft` and `replaceBriefQuery` resets an existing one
  // to `draft` on every PUT, while `create-campaigns` and `build-audience` both refuse anything
  // that is not `approved`. Without this call the durable record never reflects the approval the
  // user gave by proceeding to Implementation, and Phase 3 cannot create a campaign from it.
  it('approves the written brief with the validator the write returned', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"2"' }));

    await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true);

    const [, service, path, method, query, body, headers] = proxyRequestWithResponse.mock.calls[2] as unknown[];
    expect([service, path, method, query, body]).toEqual(['LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/approve', 'POST', undefined, undefined]);
    // `approve-brief` declares PreconditionRequired for a missing If-Match, and the only correct
    // value is the one the write just returned.
    expect(headers).toEqual({ 'If-Match': '"1"' });
  });

  // A failed approval is not a failed save. The brief is durable at this point, so reporting an
  // error would tell the user to regenerate a brief that is sitting in the database — and Phase 3
  // has to re-check approval at a version anyway, so it can re-approve.
  it('reports a saved-but-unapproved brief rather than failing the save', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockRejectedValueOnce(new MicroserviceError('forbidden', 403, 'FORBIDDEN'));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      // The write's own validator, still current — and a refusal is what makes that safe to say.
      // Nothing was committed, so no `version = version + 1` ran.
      etag: '"1"',
      created: true,
      approved: false,
    });
  });

  // 412 is a refusal too, but it is the one refusal that also reports the validator is wrong: the
  // approval sends `If-Match: writeEtag`, so a 412 IS the server saying that is not what it holds.
  // Returning it anyway would hand the caller a validator known to be stale, which is worse than
  // handing it none — the next write would 412 on a precondition this layer already knew had
  // failed, instead of re-reading.
  it('does not report "saved" when the brief was removed before approval', async () => {
    // A TYPED 404 -- campaign-service's own, carrying `code: '404'` -- means the row is gone,
    // deleted or archived between the write and the approval. Classified as an ordinary rejected
    // approval it returned the write ETag with NO conflict, so the component rendered
    // "Brief saved." for a brief that no longer exists.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockRejectedValueOnce(new MicroserviceError('gone', 404, 'NOT_FOUND', { errorBody: { code: '404', message: 'brief not found' } }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf');

    expect(result.conflict).toBe('superseded-after-write');
    expect(result.approved).toBe(false);
    // No validator: the row it described is gone.
    expect(result.etag).toBeNull();
  });

  it('withholds the write ETag when the approval is refused as stale', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockRejectedValueOnce(new MicroserviceError('stale', 412, 'PRECONDITION_FAILED'));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      created: true,
      approved: false,
      // Also a CONFLICT, not merely an unapproved save. The 412 says the row's version moved
      // between the write and the approval, so another writer replaced the brief after this save
      // committed — the write is durable but the row may no longer hold it. Without this the
      // component renders "Brief saved.", confirming durability for content that is gone.
      conflict: 'superseded-after-write',
    });
  });

  // The other half of the rule above. A 4xx is a refusal and proves the approval did not commit;
  // a lost response proves nothing. campaign-service may have committed the approve and bumped
  // the version before the connection died, in which case the write's ETag is one version stale —
  // returning it would hand back a validator that is wrong in exactly the case nobody can detect.
  it('reports no validator when the approval outcome is unknown, rather than a possibly stale one', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      // Not a MicroserviceError: the proxy only wraps a response it received. A socket hang-up
      // reaches this catch as the raw transport error.
      .mockRejectedValueOnce(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      created: true,
      approved: false,
    });
  });

  // A 5xx is a response, but it is not a refusal by the thing that would have done the work — a
  // gateway 502 can follow a commit whose reply was lost on the way back.
  it('treats a 5xx approval failure as unknown too, not as a refusal', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockRejectedValueOnce(new MicroserviceError('bad gateway', 502, 'BAD_GATEWAY'));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).resolves.toMatchObject({
      etag: null,
      approved: false,
    });
  });

  // Same refusal to guess as the If-Match guard below: without a validator there is no safe
  // approve to issue, so the brief is left in draft and said to be.
  it('leaves a brief in draft when the write answered without an ETag, instead of guessing one', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND).mockResolvedValueOnce(apiResponse({ id: 'b-1' }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      created: true,
      approved: false,
    });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });

  // Goa builds the body from the payload attributes it does not map elsewhere, and the design
  // declares `Attribute("brief", BriefInput)` with no `Body("brief")` override — so the wire
  // body is `{"brief": {…}}`. A bare brief object 400s on every required field at once, which
  // reads like a mapping bug rather than a missing wrapper.
  it('wraps the payload in the brief envelope the Goa design requires', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"2"' }));

    await new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'tlf', 'b-1', null, true);

    const body = proxyRequestWithResponse.mock.calls[1]?.[5];
    expect(Object.keys(body)).toEqual(['brief']);
    expect(body.brief).toMatchObject({ program_type: 'events', event_slug: 'kubecon-eu-2026', platforms: ['google-ads'] });
  });

  // `BriefInput` has no first-class field for the goal, budget or UTM. Dropping
  // them would make a reloaded brief quietly less complete than the one the user approved.
  it('round-trips the planning fields that BriefInput has no named home for', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"2"' }));

    await new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'tlf', 'b-1', null, true);

    expect(proxyRequestWithResponse.mock.calls[1]?.[5].brief.targeting).toEqual({
      campaignGoal: 'conversions',
      totalBudget: 5000,
      hsUtm: 'kubecon-eu-2026',
    });
  });

  // The find is how a second save reaches `update-brief` at all — not a duplicate-row guard.
  // Migration 000003 puts a partial unique index on `(project_id, event_slug) WHERE status <>
  // 'archived'` and `CreateBrief` maps the violation to `ErrConflict`, so a blind create would
  // 409 rather than duplicate. Without the find, every save after the first would simply fail.
  //
  // This is also the regression test for the ETag being a HEADER: the find's fake answers with
  // an `etag` header and a body that has none, exactly like the real response. Read the body
  // instead and `existing.etag` is `undefined`, the guard below fires, and this test fails on
  // "no ETag" before it ever reaches the PUT.
  it('replaces the existing brief with the header-derived If-Match rather than creating a second one', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 7 }, { etag: '"7"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 8 }, { etag: '"8"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 9 }, { etag: '"9"' }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'tlf', 'b-1', null, true)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: '"9"',
      created: false,
      approved: true,
    });

    const [, service, path, method, query, , headers] = proxyRequestWithResponse.mock.calls[1] as unknown[];
    expect([service, path, method, query]).toEqual(['LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1', 'PUT', undefined]);
    expect(headers).toEqual({ 'If-Match': '"7"' });
  });

  it('recovers a REPLACE whose response was lost', async () => {
    // The same ambiguity as the create path, on the write that was left rethrowing. A timeout can
    // follow a replacement that committed; reporting "could not be saved" then leaves the client
    // holding a stale ETag, and its next attempt is deterministically refused as `stale-brief` --
    // telling the user someone else changed their brief when the someone else was them.
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 4 }, { etag: '"4"' })) // the find
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {})) // the PUT
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'b-1', version: 5, ...envelope.brief }, { etag: '"5"' }));
      })
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 6 }, { etag: '"6"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', '"4"');
    expect(result.briefId).toBe('b-1');
    expect(result.created).toBe(false);
    expect(result.conflict).toBeUndefined();
  });

  it('recognises its own write when the payload omitted optional fields', async () => {
    // `toBriefInput` builds `url` and `event_details` as `undefined` when the brief omits them.
    // `JSON.stringify` drops those keys on the wire, so the stored row comes back with FEWER keys
    // than the in-memory payload — and a key-COUNT comparison then rejects this request's own
    // write, stranding the very row the reconciliation exists to recover.
    // `copy.structured` is the field that actually vanishes: `toBriefInput` sets it straight from
    // `brief.structuredCopy`, so an absent one leaves an undefined-valued key that JSON drops.
    // (`url` does not work as a probe — `storedBriefMatches` compares it at the top level with
    // `?? ''` and never reaches `deepEqual`.)
    const noStructured = { ...briefWithSlug('e'), structuredCopy: undefined } as unknown as CampaignBriefOutput;
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {}))
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        // Round-tripped through JSON exactly as the service would store and return it, so the
        // undefined-valued keys really are absent.
        const stored = JSON.parse(JSON.stringify(envelope.brief)) as Record<string, unknown>;
        return Promise.resolve(apiResponse({ id: 'b-1', version: 1, ...stored }, { etag: '"1"' }));
      })
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 2 }, { etag: '"2"' }));

    const result = await new CampaignServiceClient().saveBrief(req, noStructured, 'e', 'tlf');
    expect(result.briefId).toBe('b-1');
    expect(result.created).toBe(true);
  });

  it('does not accept the unchanged pre-PUT row as proof the replace landed', async () => {
    // A save with UNCHANGED content looks identical before and after the PUT, so a payload match
    // alone accepts the pre-PUT row. The code would then approve that old version while the real
    // PUT may still commit afterwards and reset it to `draft` -- having already reported
    // `approved: true`. A committed replace always bumps the version, so the recovered row must
    // be NEWER than the one the find observed.
    proxyRequestWithResponse
      .mockImplementationOnce(() => Promise.resolve(apiResponse({ id: 'b-1', version: 4 }, { etag: '"4"' }))) // the find
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {})) // the PUT
      // Every recovery read returns the SAME version the find saw, with a matching payload.
      .mockImplementation(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'b-1', version: 4, ...envelope.brief }, { etag: '"4"' }));
      });

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', '"4"')).rejects.toThrow('timeout');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it('keeps reading when the first recovery read still shows the pre-PUT payload', async () => {
    // Where create and replace differ. A create has no row until it commits, so any 200 answers
    // the question. A REPLACE always has a row: the first read can return 200 carrying the OLD
    // payload while the timed-out PUT is still in flight. Breaking there rethrows the timeout
    // moments before the write lands, leaving the client holding a stale ETag for a row that
    // did change.
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 4 }, { etag: '"4"' })) // the find
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {})) // the PUT
      // First recovery read: the row is still the PRE-PUT version.
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 4, program_type: 'events', event_slug: 'e' }, { etag: '"4"' }))
      // Second: the write has landed.
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'b-1', version: 5, ...envelope.brief }, { etag: '"5"' }));
      })
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 6 }, { etag: '"6"' }));

    const save = new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', '"4"');
    await vi.runAllTimersAsync();
    const result = await save;
    expect(result.briefId).toBe('b-1');
    expect(result.conflict).toBeUndefined();
  });

  it("does not claim a replace that landed on someone else's payload", async () => {
    // The row moved, but to content this request did not write. Adopting it would report another
    // writer's brief as this caller's save.
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 4 }, { etag: '"4"' }))
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {}))
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'b-1', version: 5, ...envelope.brief, copy: { structured: { headline: 'not ours' } } }, { etag: '"5"' }));
      });

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', '"4"')).rejects.toThrow('timeout');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it('does not reconcile a replace the server REFUSED', async () => {
    // A 4xx other than 412 is a refusal: nothing committed, so looking again can only find a row
    // this request did not write.
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 4 }, { etag: '"4"' }))
      .mockRejectedValueOnce(new MicroserviceError('bad', 400, 'BAD_REQUEST', {}));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', '"4"')).rejects.toThrow('bad');
    // find + PUT only: no reconciliation read.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });

  it('recovers the id of a create whose response was lost', async () => {
    // The POST commits, its response is lost. Without reconciliation the caller never learns the
    // id, and with no read path in this phase every later save finds that row unnameable and is
    // refused as unowned -- the user stranded behind a row they created seconds earlier.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND) // the initial find: nothing there yet
      .mockRejectedValueOnce(new MicroserviceError('gateway', 502, 'BAD_GATEWAY', {}))
      // Built from the POST body the client actually sent — read off the recorded call rather
      // than hand-copied, so the fixture cannot drift from `toBriefInput`. A committed row echoes
      // what was written, blobs included, which is what makes it recognisable as ours.
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'b-1', version: 1, ...envelope.brief }, { etag: '"1"' }));
      })
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 2 }, { etag: '"2"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf');
    expect(result.briefId).toBe('b-1');
    expect(result.created).toBe(true);
  });

  it('does not adopt a row that has been written more than once', async () => {
    // `version === 1` is what stops this session claiming a row it did not create. A higher
    // version means the row carries edits this POST never made, so adopting it would hand the
    // caller ownership of someone else's work and let the next save replace it.
    //
    // It is one of the two conditions `reconcileLostCreate` ANDs together, and the only one that
    // speaks to the row's HISTORY rather than its current contents: a row can hold exactly the
    // payload this POST sent and still have been written more than once. The sibling test below
    // covers the other condition — `storedBriefMatches` comparing the whole brief, url and
    // platforms included.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('gateway', 502, 'BAD_GATEWAY', {}))
      .mockResolvedValueOnce(apiResponse({ id: 'other', version: 4, program_type: 'events', event_slug: 'e' }, { etag: '"4"' }));

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('gateway');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it("does not adopt another writer's row that differs only in payload", async () => {
    // The case the weaker comparison could not catch: same event and program, so it adopted the
    // row and handed this caller ownership of someone else's brief. `Brief` Reference()s
    // `BriefData` in design/brief.go, so url and platforms come back on the find and CAN be
    // compared -- the response type was under-declaring them, not the service withholding them.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('gateway', 502, 'BAD_GATEWAY', {}))
      .mockResolvedValueOnce(
        apiResponse(
          {
            id: 'other',
            version: 1,
            program_type: 'events',
            event_slug: 'e',
            url: 'https://events.linuxfoundation.org/kubecon-eu-2026/',
            platforms: ['reddit-ads'],
          },
          { etag: '"1"' }
        )
      );

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('gateway');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it('recovers a create that commits AFTER the reconciliation first looks', async () => {
    // Aborting our local fetch does not stop campaign-service. The write can still be in flight
    // upstream, so the first read legitimately 404s and the commit lands a moment later.
    // Returning on that 404 left the caller without the id and every later save refused as
    // unowned -- the stranding this function exists to prevent, in a narrower window.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND) // the initial find: nothing there yet
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {}))
      .mockRejectedValueOnce(NOT_FOUND) // first reconciliation read: the commit has not landed
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'b-1', version: 1, ...envelope.brief }, { etag: '"1"' }));
      })
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 2 }, { etag: '"2"' }));

    const save = new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf');
    await vi.runAllTimersAsync();
    const result = await save;
    expect(result.briefId).toBe('b-1');
    expect(result.created).toBe(true);
  });

  it('does not start another read when the delay itself carries past the budget', async () => {
    // The gap the single pre-sleep check left: a read finishing at 4.5s passes it, then the 1s
    // delay wakes the loop at 5.5s -- past the 5s budget -- and it launched a fresh GET carrying
    // the proxy's own 30s timeout. The budget is now rechecked AFTER the sleep.
    //
    // 4.5s per read puts the second check on the far side of the budget while the first is on the
    // near side, which is the only window that distinguishes the two.
    let reads = 0;
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {}))
      .mockImplementation(() => {
        reads++;
        return new Promise((_resolve, reject) => setTimeout(() => reject(NOT_FOUND), 4500));
      });

    const startedAt = Date.now();
    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('timeout');
    await vi.runAllTimersAsync();
    await rejection;
    expect(reads).toBe(1);
    expect(Date.now() - startedAt).toBe(5500);
  });

  it('stops re-reading once a slow read has spent the budget', async () => {
    // `proxyRequestWithResponse` takes no timeout parameter, so every read here carries the
    // client's own 30s default. Counting only the sleeps -- as an earlier revision's "~2s"
    // claim did -- understated the worst case by an order of magnitude: three hung GETs plus
    // delays is ~92s of a serialized save queue blocked before the original failure surfaces.
    //
    // A read that overruns the budget must therefore stop the loop rather than be followed by
    // two more. This one takes longer than reconcileReadBudgetMs; exactly one reconciliation
    // read should be attempted.
    let reconcileReads = 0;
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {}))
      .mockImplementation(() => {
        reconcileReads++;
        return new Promise((_resolve, reject) => setTimeout(() => reject(NOT_FOUND), 5100));
      });

    const startedAt = Date.now();
    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('timeout');
    await vi.runAllTimersAsync();
    await rejection;
    expect(reconcileReads).toBe(1);
    expect(Date.now() - startedAt).toBe(5100);
  });

  // The recovery read has to name the SAME brief the lost write targeted, which under 000030 means
  // all four parts of the key. Sending only `event_slug` let campaign-service apply its defaults
  // (`paid-marketing`, `''`), so a timed-out EMAIL write reconciled against the PAID brief -- and
  // a 200 for that row could satisfy the version check and hand back another brief's id and ETag.
  it('reconciles against the same delivery type and stage the write used', async () => {
    const emailBrief = { ...briefWithSlug('e'), deliveryType: 'email' as const, emailStage: 'Final Countdown' as const };

    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND) // the pre-save lookup: no brief yet
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {})) // the POST times out
      // Echoed from the POST body actually sent, as the reconciliation tests above do, so the
      // committed row is recognisable as ours and the loop stops rather than exhausting its
      // attempts on a payload mismatch unrelated to what this test is about.
      .mockImplementation(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'brief-9', version: 1, ...envelope.brief }, { etag: '"1"' }));
      });

    await new CampaignServiceClient().saveBrief(req, emailBrief, 'e', 'tlf');

    // Asserting on the recovery GET's QUERY, not merely that a read happened: a read of the WRONG
    // row also happens, and that is precisely the bug. The reconciliation read is the GET issued
    // after the POST, so take the last GET rather than the last call.
    const gets = proxyRequestWithResponse.mock.calls.filter((c) => c[3] === 'GET') as unknown as [unknown, unknown, unknown, string, Record<string, string>][];
    expect(gets.length, 'no reconciliation GET was issued').toBeGreaterThan(0);
    expect(gets.at(-1)?.[4]).toMatchObject({ event_slug: 'e', delivery_type: 'email', stage: 'Final Countdown' });
  });

  // A SIBLING STAGE must not be accepted as this request's committed write. Two sends in one
  // event's series carry identical base payloads before either is edited, so a content-only
  // comparison cannot tell them apart — and a stale or rolling upstream that ignores the `stage`
  // parameter answers the recovery GET with whichever row it finds. Adopting it would hand back
  // the wrong send's id and ETag, and every later save would target that row.
  it('does not adopt a sibling stage as the lost write', async () => {
    const emailBrief = { ...briefWithSlug('e'), deliveryType: 'email' as const, emailStage: 'Final Countdown' as const };

    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND) // pre-save lookup: nothing yet
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {})) // the POST times out
      // The recovery read answers with a DIFFERENT stage of the same event, echoing the sent
      // payload otherwise — exactly what a stage-blind upstream returns.
      .mockImplementation(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(apiResponse({ id: 'brief-sibling', version: 1, ...envelope.brief, stage: 'CFP Launch' }, { etag: '"1"' }));
      });

    const rejection = expect(new CampaignServiceClient().saveBrief(req, emailBrief, 'e', 'tlf')).rejects.toThrow('timeout');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it('gives up rather than guessing when the create never resolves', async () => {
    // Bounded: the request has already spent part of its own budget on the failed POST, so the
    // retry cannot chase a late commit indefinitely. When the attempts run out the ORIGINAL
    // failure is reported -- the honest answer, and one the user can retry from.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('timeout', 408, 'TIMEOUT', {}))
      .mockRejectedValue(NOT_FOUND);

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('timeout');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it("does not adopt another writer's row that differs only in the generated copy", async () => {
    // The case the first-class columns cannot catch, and the reason the opaque blobs are now
    // compared: two briefs for the SAME event normally share program, slug, url and platform
    // selection, differing only in what the generator produced. Without the blobs this row is
    // adopted, approved, and the caller's unsaved content reported as saved.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('gateway', 502, 'BAD_GATEWAY', {}))
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        return Promise.resolve(
          apiResponse({ id: 'other', version: 1, ...envelope.brief, copy: { structured: { headline: 'someone else wrote this' } } }, { etag: '"1"' })
        );
      });

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('gateway');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it('adopts a row whose blobs differ only in key order', async () => {
    // JSONB normalizes key order on storage, so the comparison has to be STRUCTURAL rather than
    // textual: a row that really is ours must still be recognised when the keys come back
    // reordered.
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('gateway', 502, 'BAD_GATEWAY', {}))
      .mockImplementationOnce(() => {
        const envelope = proxyRequestWithResponse.mock.calls[1][5] as { brief: Record<string, unknown> };
        const details = envelope.brief['event_details'] as Record<string, unknown>;
        const reordered = Object.fromEntries(Object.entries(details).reverse());
        return Promise.resolve(apiResponse({ id: 'b-1', version: 1, ...envelope.brief, event_details: reordered }, { etag: '"1"' }));
      })
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 2 }, { etag: '"2"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf');
    expect(result.briefId).toBe('b-1');
  });

  it('does not adopt a row for a different event or program', async () => {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockRejectedValueOnce(new MicroserviceError('gateway', 502, 'BAD_GATEWAY', {}))
      .mockResolvedValueOnce(apiResponse({ id: 'other', version: 1, program_type: 'education', event_slug: 'e' }, { etag: '"1"' }));

    const rejection = expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('gateway');
    await vi.runAllTimersAsync();
    await rejection;
  });

  it('does not reconcile a create the server REFUSED', async () => {
    // A 4xx is a refusal: nothing committed, so looking again can only find someone else's row.
    // The original error is the accurate answer, and the find must not even be attempted.
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND).mockRejectedValueOnce(new MicroserviceError('bad', 400, 'BAD_REQUEST', {}));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('bad');
    // find + POST only: no reconciliation read.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });

  it('does not reconcile a save whose request NEVER LEFT this process', async () => {
    // The transport twin of the 4xx case above, and the one `requestNeverLeft` guards inside
    // `reconcileLostWrite`. A connect-time failure means the POST never reached the service, so
    // there is no lost write to find — spending reconciliation reads on it can only surface
    // someone else's row, and the delay between attempts makes the user wait to be told nothing.
    //
    // Every other transport test drives `createCampaigns`, which returns early at its own
    // `requestNeverLeft` guard and never reaches `reconcileLostWrite`, so this arm was
    // unexercised: deleting its `return null;` left the suite green.
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND).mockRejectedValueOnce(new MicroserviceError('connect ECONNREFUSED', 500, 'ECONNREFUSED', {}));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf')).rejects.toThrow('ECONNREFUSED');
    // find + POST only: no reconciliation read, exactly as for the 4xx refusal.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });

  it('refuses a replace when the caller cannot say which version it last saw', async () => {
    // Two reasons produce a missing validator and they need opposite treatment. This is the
    // UNKNOWN one: the caller's previous write returned no ETag, or its approval outcome was
    // indeterminate, so nobody was warned and nothing was decided. Substituting the validator
    // this request reads itself would bypass the precondition and could overwrite an intervening
    // writer with no conflict ever shown.
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 9 }, { etag: '"9"' }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1')).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      created: false,
      approved: false,
      conflict: 'unverified-validator',
    });
    // The find only: no PUT was attempted.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('allows the fallback once the user has been warned and proceeded', async () => {
    // The EXPLICIT reason: a stale-brief conflict was shown, the user proceeded, and the client
    // dropped the rejected validator. Having none is the decision, so the freshly read one is
    // exactly what proceeding means.
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 9 }, { etag: '"9"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 10 }, { etag: '"10"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 11 }, { etag: '"11"' }));

    const result = await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true);
    expect(result.conflict).toBeUndefined();

    const [, , , , , , headers] = proxyRequestWithResponse.mock.calls[1] as unknown[];
    expect(headers).toEqual({ 'If-Match': '"9"' });
  });

  it("sends the CALLER's last-seen validator, not the one this save just read", async () => {
    // The point of the whole change. Using the find's ETag makes the If-Match ceremonial: that
    // find runs inside this very save, so its validator always matches and the 412 can never
    // fire. If another writer moved the row after this tab last saw it, the PUT would re-fetch
    // THEIR validator and silently overwrite their content.
    proxyRequestWithResponse
      // The find sees version 9 — someone else has written since this caller saw version 7.
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 9 }, { etag: '"9"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 10 }, { etag: '"10"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 11 }, { etag: '"11"' }));

    await new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'tlf', 'b-1', '"7"');

    const [, , , , , , headers] = proxyRequestWithResponse.mock.calls[1] as unknown[];
    // `"7"`, not `"9"`: the server must be the one to decide this is stale.
    expect(headers).toEqual({ 'If-Match': '"7"' });
  });

  it('reports a 412 on the replace as a stale-brief conflict, not an error', async () => {
    // Two writers: this caller owns the brief and named it, but another writer moved it since.
    // The save was REFUSED, not failed — nothing was overwritten, which is the outcome the
    // precondition exists to produce — so it surfaces as a conflict the UI can explain.
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 9 }, { etag: '"9"' }))
      .mockRejectedValueOnce(new MicroserviceError('Precondition Failed', 412, 'PRECONDITION_FAILED', {}));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('kubecon-eu-2026'), 'kubecon-eu-2026', 'tlf', 'b-1', '"7"')).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      created: false,
      approved: false,
      conflict: 'stale-brief',
    });
  });

  // A brief body that happens to carry an `etag` key must not be mistaken for the validator.
  // campaign-service does not send one, but a gateway or a future field addition could, and
  // silently preferring it would reintroduce the original bug in a form no other test catches.
  it('takes the validator from the header even when the body carries an etag-shaped field', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1', etag: '"body-stale"' }, { etag: '"7"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"8"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"9"' }));

    await new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true);

    expect(proxyRequestWithResponse.mock.calls[1]?.[6]).toEqual({ 'If-Match': '"7"' });
  });

  // The gateway 404 case. Read as "no brief yet", a routing outage would turn every save of an
  // already-saved event into a create — which the partial unique index then rejects as a 409.
  // The user is told their brief conflicts with itself, and the update they asked for is lost.
  it.each([
    ['a plain-text gateway 404 (null body)', null],
    ['an untyped JSON 404', { error: 'not found' }],
  ])('rethrows %s rather than treating it as a first-time generation', async (_label, errorBody) => {
    proxyRequestWithResponse.mockRejectedValue(new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).rejects.toMatchObject({ statusCode: 404 });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  // A response that reaches us without the header — a proxy that strips it, say. The version IS
  // a substitute, and not a synthesised one: upstream renders the header from that same value
  // as `"` + the decimal + `"` in one literal, so quoting it reproduces the header's own string
  // rather than guessing at a second serialisation. See `readBriefValidator`.
  it('replaces a brief whose response carried no ETag header, using the version the header is rendered from', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'b-1', version: 7 })).mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"8"' }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).resolves.toMatchObject({ briefId: 'b-1' });
    // The PUT carries the recovered validator, so the precondition is a real check rather than
    // the `etag_fallback` read that always matches itself.
    expect(proxyRequestWithResponse.mock.calls[1]?.[6]).toEqual({ 'If-Match': '"7"' });
  });

  // The throw is still reachable, and must stay so: a body with no usable version leaves nothing
  // to recover, and a PUT with no `If-Match` is the unconditional overwrite this guard exists to
  // prevent.
  it('refuses to replace a brief whose response carried neither an ETag header nor a usable version', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'b-1' }));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).rejects.toThrow(/no ETag/);
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  // A 412 means another writer replaced this brief between the find and the PUT. Re-reading and
  // overwriting would silently discard their work, so the failure is surfaced instead.
  it('does not retry a PreconditionFailed by re-reading and overwriting', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"7"' }))
      .mockRejectedValueOnce(new MicroserviceError('stale', 412, 'PRECONDITION_FAILED'));

    await expect(new CampaignServiceClient().saveBrief(req, briefWithSlug('e'), 'e', 'tlf', 'b-1', null, true)).rejects.toMatchObject({ statusCode: 412 });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });
});

/**
 * A stored brief as `find-brief` returns it, with the four `Any` fields overridable.
 *
 * Typed loosely on purpose: upstream declares `event_details`, `copy`, `keywords` and
 * `targeting` as `Any` and validates none of them, so a spec that could only express
 * well-formed values would be unable to describe the rows `fromBriefResponse` exists for.
 */
function storedBrief(overrides: Record<string, unknown> = {}): any {
  return {
    id: 'b-1',
    project_id: 'tlf',
    program_type: 'events',
    event_slug: 'kubecon-eu-2026',
    status: 'draft',
    version: 1,
    platforms: ['google-ads'],
    event_details: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026' },
    copy: { structured: { headline: 'Register now' }, linkedIn: null, reddit: null, meta: null },
    keywords: [{ term: 'kubecon', matchType: 'Exact', intentLevel: 'High', notes: '' }],
    targeting: { campaignGoal: 'conversions', totalBudget: 5000, hsUtm: 'kubecon-eu-2026', driveFolderUrl: 'https://drive.google.com/drive/folders/abc' },
    ...overrides,
  };
}

describe('briefDispatchEventName', () => {
  it.each([
    ['eventName before name', { event_details: { name: 'UI name', eventName: ' Stored ' } }, 'Stored'],
    ['name when eventName is blank', { event_details: { eventName: ' ', name: ' UI name ' } }, 'UI name'],
    ['event_details before copy', { event_details: { name: 'Details' }, copy: { eventName: 'Copy' } }, 'Details'],
    ['copy when event_details has none', { event_details: { city: 'Paris' }, copy: { eventName: 'Copy' } }, 'Copy'],
    ['a key in other capitals, the later one winning', { event_details: { eventName: 'First', EVENTNAME: 'Second' } }, 'Second'],
    ['nothing from a blob Go cannot decode', { event_details: { name: 'Details', hsToken: 7 }, copy: { name: 'Copy' } }, 'Copy'],
    ['nothing from a blob that is not an object', { event_details: ['Details'], copy: { name: 'Copy' } }, 'Copy'],
    // Go's quirk: the raw whitespace name blocks copy's eventName, then copy's absent name replaces it.
    ["a whitespace name, which keeps copy's eventName out", { event_details: { name: '  ' }, copy: { eventName: 'Copy' } }, ''],
    ['a whitespace name raw when nothing follows', { event_details: { name: '  ' } }, '  '],
    ['a whitespace name raw past a copy Go cannot decode', { event_details: { name: '  ' }, copy: ['Copy'] }, '  '],
  ])('reads %s', (_label, found, expected) => {
    expect(briefDispatchEventName(found)).toBe(expected);
  });
});

describe('fromBriefResponse', () => {
  // The one property that matters most: what a save writes, a load must give back. Anything
  // this drops is work the user did in the Planning tab and would have to redo, without ever
  // being told it went missing — the save reported success.
  it('round-trips a brief written by the save path', async () => {
    proxyRequestWithResponse.mockReset();
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND).mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }));
    // The two Google extension lists are set HERE rather than on `briefWithSlug`, which a few
    // dozen other cases compare request payloads against exactly. Without them this round-trip
    // asserts nothing about either field: both would be absent from the fixture, absent from what
    // `toBriefInput` writes, and absent from what `fromBriefResponse` reads back, so a write or
    // read path that dropped them entirely would still match. They are the newest fields on this
    // contract and the ones a drop would cost the operator most — the lists they edited by hand.
    const original: CampaignBriefOutput = {
      ...briefWithSlug('kubecon-eu-2026'),
      googleCallouts: ['Early bird pricing', 'Co-located events'],
      googleSitelinks: [{ text: 'Register', finalUrl: 'https://events.linuxfoundation.org/kubecon-eu-2026/register/' }],
      googleStructuredSnippets: [{ header: 'Types', values: ['Keynotes', 'Workshops', 'Labs'] }],
    };

    await new CampaignServiceClient().saveBrief(req, original, 'kubecon-eu-2026', 'tlf', 'b-1');
    const written = proxyRequestWithResponse.mock.calls[1]?.[5].brief;

    // The stored row IS what was written. `delivery_type` and `stage` are carried across explicitly
    // because they are COLUMNS rather than part of the opaque JSON: the save sends them as
    // top-level wire fields and the read takes them from there, so a round-trip that dropped them
    // would pass while the identity the storage key depends on was silently lost.
    expect(fromBriefResponse(storedBrief({ ...written, delivery_type: written.delivery_type, stage: written.stage }))).toEqual({
      ...original,
      deliveryType: 'paid-marketing',
      emailStage: undefined,
      // The reader normalizes the scraped fields even when the brief carried none, so a restored
      // brief always has them in hand. Asserted rather than relaxed to `objectContaining`: an
      // exact match is what catches the next field that the write path spreads and the read path
      // forgets, which is the defect this whole pair exists to prevent.
      eventDetails: { ...original.eventDetails, heroImageUrl: '', sponsors: [] },
    });
  });

  // `eventDetails` is non-optional on `CampaignBriefOutput` and every tab reads off it, so a row
  // without a usable one is unopenable. This is the boundary between `unreadable` and a coerced
  // partial brief, and it is the only null a brief written by this UI can produce.
  it.each([
    ['a missing event_details', undefined],
    ['a non-object event_details', 'kubecon'],
    ['an array event_details', []],
  ])('gives up on %s rather than returning a brief nothing can render', (_label, eventDetails) => {
    expect(fromBriefResponse(storedBrief({ event_details: eventDetails }))).toBeNull();
  });

  // A blob carrying no identity of its own is NOT unreadable while the top-level `event_slug`
  // has one: that column is the required key the row was retrieved by, and `event_details` is
  // opaque JSON another client may fill differently. These two cases used to be in the table
  // above, which meant the identity check consulted only the blob and discarded briefs the
  // Implementation tab could name perfectly well.
  it.each([
    ['neither name nor slug', { city: 'Amsterdam' }],
    ['a blank name and slug', { name: '  ', slug: '' }],
  ])('reads a brief whose event_details has %s when the column carries the slug', (_label, eventDetails) => {
    const brief = fromBriefResponse(storedBrief({ event_slug: 'kubecon-eu-2026', event_details: eventDetails }));
    expect(brief).not.toBeNull();
    expect(brief?.eventDetails.slug).toBe('kubecon-eu-2026');
  });

  // Both empty is still unreadable: nothing can name the row at all.
  it.each([
    ['neither name nor slug', { city: 'Amsterdam' }],
    ['a blank name and slug', { name: '  ', slug: '' }],
  ])('gives up when event_details has %s AND the column is empty too', (_label, eventDetails) => {
    expect(fromBriefResponse(storedBrief({ event_slug: '', event_details: eventDetails }))).toBeNull();
  });

  // The service's enum has `membership`; `CampaignProgramType` does not. Rendering one as an
  // events brief would show the wrong labels, URL help and goal list for a brief this client
  // did not write. Unreachable from `toBriefInput` today, which is why it must not be assumed.
  it('gives up on a program_type outside the two this page is built around', () => {
    expect(fromBriefResponse(storedBrief({ program_type: 'membership' }))).toBeNull();
  });

  // A missing keyword list costs the user a section, not the brief — so it degrades rather than
  // failing the whole row. Same for every other field below.
  it.each([
    ['a non-array keywords', 'kubecon'],
    ['a null keywords', null],
  ])('degrades %s to an empty list rather than failing the row', (_label, keywords) => {
    expect(fromBriefResponse(storedBrief({ keywords }))?.keywords).toEqual([]);
  });

  // A term is the only part of a keyword that carries meaning; match type and intent have
  // defaults the Keywords tab already uses. Dropping the termless entries keeps the rest.
  it('drops termless keyword entries and defaults the two enums on the rest', () => {
    const keywords = [{ term: '  ' }, 'kubecon', { term: 'cloud native', matchType: 'Fuzzy', intentLevel: 'Urgent' }];

    expect(fromBriefResponse(storedBrief({ keywords }))?.keywords).toEqual([{ term: 'cloud native', matchType: 'Broad', intentLevel: 'Medium', notes: '' }]);
  });

  // The Implementation tab seeds both extension editors on `!== undefined`, so this is the one
  // field pair where absent and empty must NOT collapse: returning `[]` for a brief written before
  // extension generation shipped would clear an editor the operator had typed into rather than
  // leave it alone. `toBriefInput` writes `null` for a brief that carries no list, which is what
  // lands here.
  it.each([
    ['an absent googleCallouts', undefined],
    ['a null googleCallouts', null],
    ['a non-array googleCallouts', 'Free Admission'],
  ])('restores %s as absent, not as an empty list', (_label, googleCallouts) => {
    expect(fromBriefResponse(storedBrief({ copy: { googleCallouts } }))?.googleCallouts).toBeUndefined();
  });

  // The other side of the same distinction: a list the generator shaped away to nothing WAS
  // recorded, and comes back as the empty list rather than as absent.
  it('restores a stored empty callout list as an empty list', () => {
    expect(fromBriefResponse(storedBrief({ copy: { googleCallouts: [] } }))?.googleCallouts).toEqual([]);
  });

  // Bounded by the same rules the editor applies on an add, so a row written by an older build or
  // another client cannot open the editor holding entries it would refuse the operator for typing.
  it('bounds, trims and de-duplicates a stored callout list the way the editor would', () => {
    const googleCallouts = ['  Free To Attend  ', 'free to attend', 42, '', 'A'.repeat(GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES + 5)];

    expect(fromBriefResponse(storedBrief({ copy: { googleCallouts } }))?.googleCallouts).toEqual([
      'Free To Attend',
      'A'.repeat(GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES),
    ]);
  });

  // The cap is the editor's own: it refuses an add past the maximum rather than growing, so a
  // longer stored list is filled to the cap and the overflow left out.
  it('fills a stored callout list to the cap and drops the overflow', () => {
    const googleCallouts = Array.from({ length: GOOGLE_ADS_MAX_CALLOUTS + 5 }, (_unused, i) => `Callout ${i}`);

    expect(fromBriefResponse(storedBrief({ copy: { googleCallouts } }))?.googleCallouts).toHaveLength(GOOGLE_ADS_MAX_CALLOUTS);
  });

  it.each([
    ['an absent googleSitelinks', undefined],
    ['a null googleSitelinks', null],
    ['a non-array googleSitelinks', 'View the Agenda'],
  ])('restores %s as absent, not as an empty list', (_label, googleSitelinks) => {
    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toBeUndefined();
  });

  // `finalUrl` lands in an href the operator clicks and in an ad's destination, and `copy` is an
  // opaque blob upstream never validated — so the scheme is re-checked here rather than trusted
  // because this app only ever writes URLs `verifyPageLink` confirmed.
  it.each([
    ['a javascript: destination', 'javascript:alert(1)'],
    ['a data: destination', 'data:text/html,<p>x</p>'],
    ['a relative destination', '/agenda'],
    ['an unparseable destination', 'not a url'],
    ['a missing destination', undefined],
    // The four this path accepted while it was a scheme check of its own rather than the shared
    // predicate. Every one parses fine under `new URL()` and is refused by the controller's
    // `googleSitelinkUrlRefusal` at create, so seeding one opened the editor holding a chip the
    // operator could not have typed and could not submit — and the only refusal they would ever
    // see named a row they never added.
    ['embedded credentials', 'https://user:pw@example.test/agenda'],
    ['no // after the scheme', 'https:example.test/agenda'],
    ['a `;` separating query parameters, which Go refuses', 'https://example.test/agenda?track=platform;day=2'],
    ['a stray `%` that is not an escape', 'https://example.test/agenda?q=100%'],
  ])('drops a sitelink with %s', (_label, finalUrl) => {
    const googleSitelinks = [
      { text: 'View the Agenda', finalUrl },
      { text: 'Venue & Travel', finalUrl: 'https://example.test/venue' },
    ];

    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toEqual([
      { text: 'Venue & Travel', finalUrl: 'https://example.test/venue' },
    ]);
  });

  // The byte cap is the editor's add-guard and the controller's dispatch check; without it here a
  // stored row would open the editor holding a chip the operator could not have typed and could not
  // submit. Bytes of the encoded URL, so the boundary is asserted on both sides of the cap.
  it('drops a stored sitelink whose finalUrl is over the byte cap and keeps one exactly at it', () => {
    const prefix = 'https://example.test/';
    const atCap = prefix + 'a'.repeat(GOOGLE_ADS_MAX_FINAL_URL_BYTES - prefix.length);
    const overCap = `${atCap}a`;
    const googleSitelinks = [
      { text: 'View the Agenda', finalUrl: overCap },
      { text: 'Venue & Travel', finalUrl: atCap },
    ];

    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toEqual([{ text: 'Venue & Travel', finalUrl: atCap }]);
  });

  /**
   * Trimmed with Go's space set, not JS's. `googleAdsTrimSpace` follows Go's `unicode.IsSpace`,
   * which includes U+0085 (NEL) — a character JS `trim` leaves exactly where it is. The editor's
   * `addGoogleSitelink` trims the destination that way, so a stored row carrying one is a row the
   * editor itself would accept; trimmed the JS way the leftover U+0085 makes `new URL()` throw and
   * the row is dropped on restore, which the operator reads as the app losing their sitelink.
   */
  it('trims a stored finalUrl with Go\u2019s space set, not JS\u2019s', () => {
    // A stored destination that arrived with a NEL around it. Pinned with an assertion first, so
    // this case cannot quietly stop testing anything: JS `trim` really does leave U+0085 in place,
    // which is the whole reason the restore path cannot use it here.
    const stored = '\u0085 https://example.test/agenda \u0085';
    expect(stored.trim()).not.toBe('https://example.test/agenda');
    const googleSitelinks = [{ text: 'View the Agenda', finalUrl: stored }];

    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toEqual([
      { text: 'View the Agenda', finalUrl: 'https://example.test/agenda' },
    ]);
  });

  // De-duplicated on the LABEL, which is the editor's guard and upstream's rule: Google Ads
  // refuses duplicate sitelink text and is indifferent to two labels sharing one URL.
  it('de-duplicates stored sitelinks on their label, not their destination', () => {
    const googleSitelinks = [
      { text: 'View the Agenda', finalUrl: 'https://example.test/agenda' },
      { text: 'view the agenda', finalUrl: 'https://example.test/schedule' },
      { text: 'Venue & Travel', finalUrl: 'https://example.test/agenda' },
    ];

    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toEqual([
      { text: 'View the Agenda', finalUrl: 'https://example.test/agenda' },
      { text: 'Venue & Travel', finalUrl: 'https://example.test/agenda' },
    ]);
  });

  /**
   * The entry SHAPE, which the callout cases cover for their own list and this one did not.
   *
   * `copy` is an opaque blob campaign-service stores without inspecting, so an entry here can be
   * any JSON value. A string or a `null` in the array reaches `asRecord` first: without that guard
   * the next line indexes `null` and the whole restore throws, losing the brief rather than one
   * sitelink. An entry shaped right but with no usable label is the quieter half — upstream refuses
   * a sitelink with empty text, so carrying one opens the editor on a chip that cannot dispatch.
   */
  it('drops stored sitelinks that are not objects, and objects with no usable label', () => {
    const googleSitelinks = [
      'View the Agenda',
      null,
      42,
      { finalUrl: 'https://example.test/agenda' },
      { text: '   ', finalUrl: 'https://example.test/schedule' },
      { text: 42, finalUrl: 'https://example.test/speakers' },
      { text: 'Venue & Travel', finalUrl: 'https://example.test/venue' },
    ];

    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toEqual([
      { text: 'Venue & Travel', finalUrl: 'https://example.test/venue' },
    ]);
  });

  // The sitelink cap, which is the callout cap's sibling and upstream's own `maxSitelinks`: the
  // editor refuses an add past it, so a longer stored list is filled to the cap rather than
  // opening the editor holding entries the operator can neither have typed nor submit.
  it('fills a stored sitelink list to the cap and drops the overflow', () => {
    const googleSitelinks = Array.from({ length: GOOGLE_ADS_MAX_SITELINKS + 3 }, (_unused, i) => ({
      text: `Sitelink ${i}`,
      finalUrl: `https://example.test/s${i}`,
    }));

    const restored = fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks;

    // Length AND the first entry: a cap that kept the TAIL is a different behaviour, and one the
    // operator would read as the app reordering their sitelinks.
    expect(restored).toHaveLength(GOOGLE_ADS_MAX_SITELINKS);
    expect(restored?.[0]).toEqual({ text: 'Sitelink 0', finalUrl: 'https://example.test/s0' });
  });

  // The description pair is all-or-nothing upstream (`googleads/assets.go`), so a lone line is
  // dropped rather than carried — otherwise the editor opens on a sitelink that cannot dispatch.
  it('keeps a complete description pair and drops a lone description line', () => {
    const googleSitelinks = [
      { text: 'View the Agenda', finalUrl: 'https://example.test/agenda', description1: 'Two days', description2: 'Sixty sessions' },
      { text: 'Venue & Travel', finalUrl: 'https://example.test/venue', description1: 'Hotel block open' },
    ];

    expect(fromBriefResponse(storedBrief({ copy: { googleSitelinks } }))?.googleSitelinks).toEqual([
      { text: 'View the Agenda', finalUrl: 'https://example.test/agenda', description1: 'Two days', description2: 'Sixty sessions' },
      { text: 'Venue & Travel', finalUrl: 'https://example.test/venue' },
    ]);
  });

  // The negative-keyword suggestion list. Absent and empty both leave the Optimize tab's editor
  // blank, unlike the two extension lists above where `[]` clears an editor — but the reader still
  // has to tell a stored list from a missing one, since `undefined` is what the field means for
  // every brief written before this shipped.
  it.each([
    ['an absent negativeKeywords', undefined],
    ['a null negativeKeywords', null],
    ['a non-array negativeKeywords', 'free kubecon'],
  ])('restores %s as absent', (_label, negativeKeywords) => {
    expect(fromBriefResponse(storedBrief({ copy: { negativeKeywords } }))?.negativeKeywords).toBeUndefined();
  });

  // Re-validated through the editor's own parser, so a row written by an older build or another
  // client can never open the editor holding a line it would refuse the operator for typing:
  // whitespace collapsed, a case-insensitive repeat dropped, a line over Google Ads' cap dropped,
  // a line with characters the pattern refuses dropped, and a non-string entry ignored.
  it('bounds and de-duplicates a stored negative-keyword list the way the editor would', () => {
    const negativeKeywords = [
      '  free   kubecon  ',
      'FREE KUBECON',
      42,
      'kubecon [exact]',
      'a'.repeat(MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH + 1),
      'kubecon jobs',
    ];

    expect(fromBriefResponse(storedBrief({ copy: { negativeKeywords } }))?.negativeKeywords).toEqual(['free kubecon', 'kubecon jobs']);
  });

  // The count cap is what one `add-negative-keywords` request may carry, so a longer stored list is
  // filled to it and the overflow left out — head kept, as the callout and sitelink readers do.
  it('fills a stored negative-keyword list to the per-request cap and drops the overflow', () => {
    const negativeKeywords = Array.from({ length: MAX_NEGATIVE_KEYWORDS_PER_REQUEST + 5 }, (_unused, i) => `negative ${i}`);

    const restored = fromBriefResponse(storedBrief({ copy: { negativeKeywords } }))?.negativeKeywords;

    expect(restored).toHaveLength(MAX_NEGATIVE_KEYWORDS_PER_REQUEST);
    expect(restored?.[0]).toBe('negative 0');
  });

  // An unknown platform id reaches a template that indexes icon and label maps by it and
  // renders blank — a checkbox with no name, which the user cannot act on or remove.
  it('drops platform ids the page cannot render', () => {
    expect(fromBriefResponse(storedBrief({ platforms: ['google-ads', 'tiktok-ads'] }))?.selectedPlatforms).toEqual(['google-ads']);
  });

  it('drops a targeting block whose values do not match their fields', () => {
    const targeting = { campaignGoal: 'world-domination', totalBudget: 'lots', hsUtm: 42, driveFolderUrl: null };

    expect(fromBriefResponse(storedBrief({ targeting }))).toMatchObject({
      campaignGoal: null,
      totalBudget: null,
      hsUtm: null,
    });
  });

  // The Drive folder field was removed: nothing read it, and a brief saved before that still
  // carries one in `targeting` (see `storedBrief`). Restoring must not hand it back.
  it('does not restore the removed Drive folder from an older brief', () => {
    expect(fromBriefResponse(storedBrief())).not.toHaveProperty('driveFolderUrl');
  });

  // `Infinity` and `NaN` are `typeof 'number'` and survive a bare typeof check. A budget of
  // Infinity reaches a currency pipe and a create request.
  it.each([
    ['Infinity', Infinity],
    ['NaN', Number.NaN],
  ])('rejects a %s budget rather than passing it to the create request', (_label, totalBudget) => {
    expect(fromBriefResponse(storedBrief({ targeting: { totalBudget } }))?.totalBudget).toBeNull();
  });

  // The variant blocks are rendered by iterating `variants`. A block without one is not a
  // half-populated variant set; it is something else entirely, and the tab would throw on it.
  it.each([
    ['a variant block with no variants array', { headline: 'x' }],
    ['a null variant block', null],
    ['a string variant block', 'linkedIn copy'],
  ])('treats %s as absent rather than handing it to the template', (_label, linkedIn) => {
    expect(fromBriefResponse(storedBrief({ copy: { linkedIn } }))?.linkedInCopy).toBeUndefined();
  });

  it('keeps a variant block that has the array the template iterates', () => {
    // A COMPLETE LinkedIn variant: the template reads `variant.introText.length`
    // (implementation-tab.component.html:338), so a variant missing it is not renderable and is
    // dropped by the case below rather than kept.
    const linkedIn = { variants: [{ introText: 'Come along', headline: 'Join us' }] };

    const restored = fromBriefResponse(storedBrief({ copy: { linkedIn } }))?.linkedInCopy as { variants: unknown[] } | undefined;

    expect(restored?.variants).toEqual(linkedIn.variants);
  });

  it('hardens the structuredCopy blocks the Implementation tab actually restores from', () => {
    // This is the path this app's OWN round-trip takes. Planning's Proceed emits `structuredCopy`
    // and never sets `metaCopy`/`redditCopy`, and `populateFromBrief` reads
    // `structuredCopy['meta_ads']` FIRST — so the guards on the camelCase side sat on a branch
    // this app's briefs never reach. `v.primary_text` (implementation-tab.component.ts) then
    // threw on a null element.
    const structured = {
      meta_ads: { variants: [null, { primary_text: 'p', headline: 'h' }, { headline: 'no primary text' }] },
      reddit_promoted: { variants: [null, { headline: 'r' }] },
    };

    const restored = fromBriefResponse(storedBrief({ copy: { structured } }))?.structuredCopy as Record<string, { variants: unknown[] }>;

    expect(restored['meta_ads'].variants).toEqual([{ primary_text: 'p', headline: 'h' }]);
    expect(restored['reddit_promoted'].variants).toEqual([{ headline: 'r' }]);
  });

  it('leaves structuredCopy blocks it does not render untouched', () => {
    // The blob is opaque and another client may store blocks this build does not know. Dropping
    // them would lose content the next writer still owns.
    const structured = { future_platform: { anything: [null, 1] } };

    const restored = fromBriefResponse(storedBrief({ copy: { structured } }))?.structuredCopy;

    expect(restored).toEqual(structured);
  });

  it('coerces a non-array string list rather than letting for...of throw', () => {
    // `google_search.headlines` reaches a `for...of` in populateFromBrief
    // (implementation-tab.component.ts), so a stored `42` throws "is not iterable" — a
    // different failure from the variant case, and one the variant filter does not touch.
    const structured = { google_search: { headlines: 42, descriptions: ['keep', 7, null] } };

    const restored = fromBriefResponse(storedBrief({ copy: { structured } }))?.structuredCopy as Record<string, Record<string, unknown>>;

    expect(restored['google_search']['headlines']).toEqual([]);
    expect(restored['google_search']['descriptions']).toEqual(['keep']);
  });

  it('drops a LinkedIn variant missing the field the template dereferences', () => {
    // `headline` alone used to survive, and the template then threw on `introText.length`.
    // Required fields are now each variant interface's own string set, so this cannot drift.
    const linkedIn = { variants: [{ headline: 'Join us' }, { introText: 'Come along', headline: 'Join us' }] };

    const restored = fromBriefResponse(storedBrief({ copy: { linkedIn } }))?.linkedInCopy as { variants: unknown[] } | undefined;

    expect(restored?.variants).toEqual([{ introText: 'Come along', headline: 'Join us' }]);
  });

  /**
   * The array fields are COERCED, not merely passed through.
   *
   * `populateFromBrief` assigns `recommendedGeoTargets` straight into a signal typed
   * `LinkedInGeoTarget[]`, and `canSubmit` maps over it — so a stored block saved before that
   * field existed would write `undefined` and throw on Restore. Coercing to `[]` keeps the brief
   * readable and renders as "none selected", which is the truthful answer.
   */
  it('coerces missing array fields on a variant block so a restore cannot throw', () => {
    const linkedIn = { variants: [{ headline: 'Join us' }] };

    const restored = fromBriefResponse(storedBrief({ copy: { linkedIn } }))?.linkedInCopy as Record<string, unknown> | undefined;

    expect(restored?.['recommendedGeoTargets']).toEqual([]);
  });

  it('reads a brief whose identity is only in the top-level event_slug', () => {
    // event_details is opaque JSON another client may fill differently. The top-level column is
    // the REQUIRED key this row was retrieved by, so a blob with neither name nor slug is still
    // identifiable — checking the blob alone discarded a brief the Implementation tab can name.
    const brief = fromBriefResponse(storedBrief({ event_slug: 'event-a', event_details: { city: 'Paris' } }));
    expect(brief).not.toBeNull();
    expect(brief?.eventDetails.slug).toBe('event-a');
  });

  it('reports a brief whose every stored platform is unknown as unreadable', () => {
    // `populateFromBrief` applies the selection only when non-empty
    // (`if (brief.selectedPlatforms?.length)`), so an empty array leaves its `google-ads` default
    // standing — a Reddit-only brief would restore as a Google Ads campaign, the user's real
    // choice silently replaced by one they never made. Unreadable puts that in front of them.
    expect(fromBriefResponse(storedBrief({ platforms: ['tiktok-ads'] }))).toBeNull();
  });

  it('keeps a brief readable when it stores no platforms at all', () => {
    // A different case from the one above: nothing is being contradicted, so the consumer's
    // default is the ordinary one rather than a silent replacement.
    expect(fromBriefResponse(storedBrief({ platforms: [] }))).not.toBeNull();
  });

  it('keeps the platforms it recognises when only SOME are unknown', () => {
    const brief = fromBriefResponse(storedBrief({ platforms: ['tiktok-ads', 'linkedin-ads'] }));
    expect(brief?.selectedPlatforms).toEqual(['linkedin-ads']);
  });

  it('drops array elements the consumers would crash on', () => {
    // `Any` columns are unvalidated on the way in, so a stored row can hold `[null]`. The
    // Implementation tab dereferences elements directly — `v.primaryText.trim()`
    // (implementation-tab.component.ts) and `g.urn` (:243) — so one bad element crashes
    // Restore rather than degrading it.
    const meta = fromBriefResponse(storedBrief({ copy: { meta: { variants: [null, { primaryText: 'ok', headline: 'h' }, 'nope'] } } }))
      ?.metaCopy as unknown as Record<string, unknown>;
    expect(meta['variants']).toEqual([{ primaryText: 'ok', headline: 'h' }]);

    // An empty object is a plain object, so object-ness alone let it through — and canSubmit then
    // called v.primaryText.trim() on it. A Meta variant with headline but no primaryText survives
    // the shared-field filter, so assert canSubmit's own dereference is still safe.
    const bare = fromBriefResponse(storedBrief({ copy: { meta: { variants: [{}, { headline: 'h' }] } } }))?.metaCopy as unknown as Record<string, unknown>;
    expect(bare['variants']).toEqual([]);

    const linkedIn = fromBriefResponse(storedBrief({ copy: { linkedIn: { variants: [], recommendedGeoTargets: [null, { urn: 'urn:li:geo:1' }] } } }))
      ?.linkedInCopy as unknown as Record<string, unknown>;
    expect(linkedIn['recommendedGeoTargets']).toEqual([{ urn: 'urn:li:geo:1' }]);
  });

  it('keeps string elements in the recommendation fields, which are not object arrays', () => {
    // The element type differs BY FIELD, and getting it backwards is its own bug: filtering the
    // `string[]` fields for objects would silently empty every restored keyword and subreddit —
    // worse than the crash above, because it looks like success.
    const reddit = fromBriefResponse(
      storedBrief({ copy: { reddit: { variants: [], recommendedKeywords: ['kubernetes', null, 'cloud'], recommendedSubreddits: ['r/k8s'] } } })
    )?.redditCopy as unknown as Record<string, unknown>;

    expect(reddit['recommendedKeywords']).toEqual(['kubernetes', 'cloud']);
    expect(reddit['recommendedSubreddits']).toEqual(['r/k8s']);
  });

  /**
   * Completeness, not just correctness.
   *
   * The first version of `VARIANT_COPY_ARRAY_FIELDS` named four fields and missed four more,
   * each a `string[]` a consumer iterates — a partial list is worse than none, because it reads
   * as exhaustive. This drives every field the two brief-copy interfaces declare as an array,
   * so adding one to an interface without adding it to the coercion list fails here rather than
   * throwing on a user's Restore.
   */
  it('coerces every array field the platform copy blocks declare', () => {
    const arrayFields = [
      'recommendedGeoTargets',
      'recommendedJobFunctions',
      'recommendedSkills',
      'recommendedGroups',
      'recommendedSubreddits',
      'recommendedInterests',
      'recommendedKeywords',
      'recommendedGeos',
    ];

    const linkedIn = fromBriefResponse(storedBrief({ copy: { linkedIn: { variants: [] } } }))?.linkedInCopy as unknown as Record<string, unknown>;
    const reddit = fromBriefResponse(storedBrief({ copy: { reddit: { variants: [] } } }))?.redditCopy as unknown as Record<string, unknown>;

    for (const field of arrayFields) {
      expect(Array.isArray(linkedIn?.[field]), `linkedInCopy.${field} must be an array, not ${typeof linkedIn?.[field]}`).toBe(true);
      expect(Array.isArray(reddit?.[field]), `redditCopy.${field} must be an array, not ${typeof reddit?.[field]}`).toBe(true);
    }
  });

  // A non-array value in an array field is coerced too — a stored `null` or a string reaches the
  // same `.map()` and fails the same way an absent key does.
  it('coerces a non-array value in an array field', () => {
    const linkedIn = { variants: [{ headline: 'Join us' }], recommendedGeoTargets: null };

    const restored = fromBriefResponse(storedBrief({ copy: { linkedIn } }))?.linkedInCopy as Record<string, unknown> | undefined;

    expect(restored?.['recommendedGeoTargets']).toEqual([]);
  });
});

describe('CampaignServiceClient.loadBrief', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
  });

  it('reports the brief campaign-service holds for the slug', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief(), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf');

    expect(result.status).toBe('loaded');
    expect(result.briefId).toBe('b-1');
    expect(result.brief?.eventDetails.name).toBe('KubeCon EU 2026');
    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs', 'GET', {
      event_slug: 'kubecon-eu-2026',
      delivery_type: 'paid-marketing',
      stage: '',
    });
  });

  // The capability the schema half exists for: one event carries a paid brief AND an email series
  // at once, and each stage is its own brief. Asserts on the KEY SENT rather than the row returned,
  // because the defect this prevents is addressing the wrong member of that set — which a
  // returned-a-brief check cannot see.
  it('addresses each brief in an event by its full identity, so a series is reachable', async () => {
    const asked: Record<string, unknown>[] = [];
    proxyRequestWithResponse.mockImplementation((_r: unknown, _s: unknown, _p: unknown, _m: unknown, query: Record<string, unknown>) => {
      asked.push(query);
      return Promise.resolve(apiResponse(storedBrief({ delivery_type: query['delivery_type'], stage: query['stage'] }), { etag: '"3"' }));
    });
    const client = new CampaignServiceClient();

    await client.loadBrief(req, 'kubecon-eu-2026', 'tlf', 'paid-marketing', '');
    await client.loadBrief(req, 'kubecon-eu-2026', 'tlf', 'email', 'CFP Launch');
    await client.loadBrief(req, 'kubecon-eu-2026', 'tlf', 'email', 'Final Countdown');

    expect(asked).toEqual([
      { event_slug: 'kubecon-eu-2026', delivery_type: 'paid-marketing', stage: '' },
      { event_slug: 'kubecon-eu-2026', delivery_type: 'email', stage: 'CFP Launch' },
      { event_slug: 'kubecon-eu-2026', delivery_type: 'email', stage: 'Final Countdown' },
    ]);
  });

  // Delivery scoping. Storage WAS keyed `(project_id, event_slug)` with no delivery dimension
  // (`uq_campaign_briefs_project_event`), so ONE event had ONE row however many surfaces planned
  // it. Handing that row to whichever surface asked is what kept the email restore path disabled:
  // a paid brief restored into an email plan carries RSA headlines, a keyword list and a platform
  // selection that mean nothing there.
  //
  // LFXV2-3198 replaced that index with `uq_campaign_briefs_project_event_delivery_stage`, so the
  // surfaces are separate ROWS now and cannot collide. These four still pin the contract in both
  // directions: the scoping is defence in depth against a stale upstream mid-rollout, which is
  // exactly when a mismatched row would arrive.
  it('reports a paid brief as absent when an email caller asks for it', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'paid-marketing' }), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'email');

    // `none`, NOT `unreadable`: parsing succeeded. `unreadable` promises a row that exists and
    // could not be opened, which would send the UI down a "your brief is corrupted" path for a
    // brief that is merely someone else's surface.
    expect(result.status).toBe('none');
    expect(result.briefId).toBeNull();
    expect(result.brief).toBeNull();
  });

  it('reports an email brief as absent when a paid caller asks for it', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'email' }), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'paid-marketing')).resolves.toMatchObject({
      status: 'none',
      briefId: null,
    });
  });

  // The STAGE half of the same scoping. A mixed rollout is exactly when an upstream that ignores
  // the `stage` parameter answers with a sibling send — and its copy behind THIS stage's Restore
  // offer is the same wrong-content hazard the delivery-type check above prevents, one dimension
  // over. Reported as `none` for the same reason: the row is not this send's to open.
  it('reports a sibling stage as absent when an email caller asks for a different one', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'email', stage: 'CFP Launch' }), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'email', 'Final Countdown');

    expect(result.status).toBe('none');
    expect(result.briefId).toBeNull();
    expect(result.brief).toBeNull();
  });

  it('returns the brief when BOTH the delivery type and the stage match', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'email', stage: 'Final Countdown' }), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'email', 'Final Countdown');

    expect(result.status).toBe('loaded');
    expect(result.brief).not.toBeNull();
  });

  it('returns the brief when the stored delivery type matches the caller', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'email' }), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'email')).resolves.toMatchObject({
      status: 'loaded',
      briefId: 'b-1',
      storedEventName: 'KubeCon EU 2026',
    });
  });

  // Backward compatibility, and the reason absence means paid rather than "matches everything":
  // a paid caller keeps restoring its existing briefs untouched, and an email caller sees that no
  // email brief exists yet rather than adopting a paid one it cannot use.
  //
  // The behavior is deliberate; the historical justification it once carried was false. Pre-field
  // EMAIL briefs exist too — the email flow persisted them before the field did — and after the
  // backfill they carry this same paid/empty identity and cannot be told apart. Tracked in
  // linuxfoundation/lfx-self-serve#2214; this expectation is unaffected either way.
  it('treats a brief stored without a delivery type as paid', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse(storedBrief(), { etag: '"3"' }))
      .mockResolvedValueOnce(apiResponse(storedBrief(), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf', 'paid-marketing')).resolves.toMatchObject({ status: 'loaded' });
    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf', 'email')).resolves.toMatchObject({ status: 'none' });
  });

  // LFXV2-3204. The read has to HAND BACK the validator it observed, because `replaceBrief`
  // prefers a caller-supplied ETag over the one its own find reads — and only a carried,
  // load-time validator can produce a 412 when another writer moved the row in between. An
  // earlier revision dropped it here, which made the precondition ceremonial: the find inside
  // the save always matched itself, so a concurrent editor was overwritten rather than refused.
  it('carries the ETag it observed, so a save can send it as If-Match', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief(), { etag: 'W/"7"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).resolves.toMatchObject({ status: 'loaded', etag: 'W/"7"' });
  });

  // A stripped header is not a lost validator: the body's `version` is the value that header is
  // rendered from, so the read still hands back something a save can send as `If-Match`.
  it('recovers the validator from the body version when the response carried no ETag header', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ version: 7 }), {}));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).resolves.toMatchObject({ status: 'loaded', etag: '"7"' });
  });

  // A read that produced no validator at all still yields a restorable brief. `null` here is an
  // ABSENT validator, not permission to overwrite — what an absent one licenses is decided by the
  // `absence` the caller records alongside it, never by the null itself.
  it('reports a null ETag rather than inventing one when neither the header nor a usable version arrived', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ version: undefined }), {}));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).resolves.toMatchObject({ status: 'loaded', etag: null });
  });

  // campaign-service creates every brief as `draft` and approval is a SECOND call, so a save whose
  // approve step failed leaves a durable row that campaign creation and audience building both
  // refuse (they gate on `approved`). The restore path suppresses the next save, so nothing
  // retries -- the load has to say which it got or the UI strands the user silently.
  it('reports a stored draft as not approved', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'draft' }), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'e', 'tlf');

    expect(result.status).toBe('loaded');
    expect(result.approved).toBe(false);
  });

  it('reports a stored approved brief as approved', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'approved' }), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'e', 'tlf');

    expect(result.status).toBe('loaded');
    expect(result.approved).toBe(true);
  });

  // Only the exact token counts. An unrecognised status is NOT approval -- claiming approval we
  // cannot verify is the one answer that silently strands the brief downstream.
  it('treats an unrecognised stored status as not approved', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'APPROVED' }), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).resolves.toMatchObject({ approved: false });
  });

  // campaign-service's own typed 404 — the documented first-time case.
  it('reports none when campaign-service says the slug has no brief', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND);

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).resolves.toEqual({
      status: 'none',
      briefId: null,
      brief: null,
      etag: null,
      approved: false,
    });
  });

  // `unreadable` must stay distinct from `none`, and this is the test that pins it. The save
  // path is find-then-UPDATE, so a row reported as "no brief" leads the user to generate a
  // replacement — whose save then silently overwrites the brief that was sitting there.
  it('reports unreadable, NOT none, for a row it cannot map back', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ event_details: null }), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).resolves.toEqual({
      status: 'unreadable',
      briefId: 'b-1',
      brief: null,
      etag: '"3"',
      approved: false,
    });
  });

  // The read is scoped exactly like the write. `/foundation/campaigns` is reachable by an ED of
  // any foundation, and a brief lives in one foundation's table — a fixed `tlf` would 403 a CNCF
  // ED, or offer an LF staffer who also holds TLF access a TLF brief for a CNCF event.
  it("reads from the caller's foundation rather than a fixed slug", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief(), { etag: '"3"' }));

    await new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'cncf');

    expect(proxyRequestWithResponse.mock.calls[0]?.[2]).toBe('/projects/cncf/briefs');
  });

  // The gateway 404 again, and read-side it is the same hazard as write-side: reported as
  // "none", a routing outage invites the user to replace a brief that still exists.
  it.each([
    ['a plain-text gateway 404 (null body)', null],
    ['an untyped JSON 404', { error: 'not found' }],
  ])('rethrows %s rather than reporting none', async (_label, errorBody) => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody }));

    await expect(new CampaignServiceClient().loadBrief(req, 'e', 'tlf')).rejects.toMatchObject({ statusCode: 404 });
  });
});

/**
 * The id read, which `loadBrief` cannot stand in for.
 *
 * `loadBrief` resolves `(project, event_slug, delivery_type, stage)` to whichever row that key
 * names today; this reads the row a request is actually about. The two normally answer with the
 * same brief and are not guaranteed to — and the caller that needs the difference is the create
 * path's pre-dispatch guard, where "a different brief" means a create refused over contents the
 * request never mentioned.
 */
describe('CampaignServiceClient.loadBriefById', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
  });

  it('reads the brief by id, through get-brief rather than the slug collection', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief(), { etag: '"3"' }));

    const result = await new CampaignServiceClient().loadBriefById(req, 'tlf', 'b-1');

    expect(result.status).toBe('loaded');
    expect(result.briefId).toBe('b-1');
    expect(result.etag).toBe('"3"');
    expect(result.storedEventName).toBe('KubeCon EU 2026');
    // No query at all: an id is exact identity upstream, so there is nothing to disambiguate.
    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1', 'GET');
  });

  // The whole point of the method: no delivery-type or stage check. `loadBrief` has one only
  // because a key lookup can answer with a sibling row; an id cannot, so applying the same test
  // here would report a real, correctly-addressed brief as absent.
  it('returns an email brief asked for by id, with no delivery-type test to fail', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'email', stage: 'Final Countdown' }), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBriefById(req, 'tlf', 'b-1')).resolves.toMatchObject({ status: 'loaded', briefId: 'b-1' });
  });

  it('reports a stored draft as not approved, exactly as the slug read does', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'draft' }), { etag: '"3"' }));

    await expect(new CampaignServiceClient().loadBriefById(req, 'tlf', 'b-1')).resolves.toMatchObject({ approved: false });
  });

  it("reads from the caller's foundation rather than a fixed slug", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief(), { etag: '"3"' }));

    await new CampaignServiceClient().loadBriefById(req, 'cncf', 'b-1');

    expect(proxyRequestWithResponse.mock.calls[0]?.[2]).toBe('/projects/cncf/briefs/b-1');
  });

  it("reports none on campaign-service's own typed 404", async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND);

    await expect(new CampaignServiceClient().loadBriefById(req, 'tlf', 'b-1')).resolves.toEqual({
      status: 'none',
      briefId: null,
      brief: null,
      etag: null,
      approved: false,
    });
  });

  // A gateway 404 means "this deployment could not route the call", which is not evidence the
  // brief is absent. Read as `none` it would let the create guard draw a conclusion from an
  // outage — the same hazard `loadBrief` and `findBrief` already gate on the typed body for.
  it.each([
    ['a plain-text gateway 404 (null body)', null],
    ['an untyped JSON 404', { error: 'not found' }],
  ])('rethrows %s rather than reporting none', async (_label, errorBody) => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody }));

    await expect(new CampaignServiceClient().loadBriefById(req, 'tlf', 'b-1')).rejects.toMatchObject({ statusCode: 404 });
  });

  // The read this method feeds — the restore — is the one whose null validator used to send
  // `approveStoredBrief` down a blind re-read, and now refuses outright. Recovering the
  // validator from the body is what keeps that refusal rare rather than routine.
  it('recovers the validator from the body version when the ETag header does not survive the hop', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ version: 7 })));

    await expect(new CampaignServiceClient().loadBriefById(req, 'tlf', 'b-1')).resolves.toMatchObject({ status: 'loaded', etag: '"7"' });
  });
});

/**
 * The validator every brief READ returns.
 *
 * Briefs are the one resource whose `etag` attribute is header-mapped upstream, so Goa keeps it
 * out of the response body — `readEtag(response) ?? response.data.etag`, the idiom the audience
 * and campaign reads use, recovers nothing here. What the body does carry is the `version` the
 * header is rendered from, so quoting it reconstructs the header's own string.
 */
describe('readBriefValidator', () => {
  it('prefers the header when it is present, rather than re-deriving it', () => {
    // Deliberately disagreeing values: the header is the authority, and a derived validator must
    // never silently replace one the server actually sent.
    expect(readBriefValidator({ data: storedBrief({ version: 7 }), status: 200, statusText: 'OK', headers: { etag: '"9"' } } as never)).toBe('"9"');
  });

  it('quotes the body version when no header arrives, matching what the server would have sent', () => {
    expect(readBriefValidator(apiResponse(storedBrief({ version: 7 })) as never)).toBe('"7"');
  });

  // Version 0 is a real version, and `0` is falsy — the one value a truthiness test would drop.
  it('keeps version zero rather than reading it as absent', () => {
    expect(readBriefValidator(apiResponse(storedBrief({ version: 0 })) as never)).toBe('"0"');
  });

  // An int64 past 2^53 is already mangled by `JSON.parse` before this ever sees it, so quoting it
  // would mint an `If-Match` that cannot match anything. No validator is the safer answer: it is
  // refused, with a message, instead of silently failing a precondition the user cannot act on.
  it.each([
    ['a version past the safe-integer range', Number.MAX_SAFE_INTEGER + 2],
    ['a non-numeric version', 'seven'],
    ['an absent version', undefined],
  ])('returns null for %s rather than minting an If-Match that cannot match', (_label, version) => {
    expect(readBriefValidator(apiResponse(storedBrief({ version })) as never)).toBeNull();
  });
});

/**
 * Approving a brief that is ALREADY STORED, which is the only route out of `draft` that writes
 * no content.
 *
 * The restore path suppresses its save on purpose — a PUT would overwrite the stored
 * `event_details`, `copy`, `keywords` and `targeting` with `fromBriefResponse`'s lossy
 * reconstruction — so these tests exist to pin that this method sends exactly one POST and never
 * a write of the brief itself, and that each upstream refusal lands on the conflict the UI can
 * say something true about.
 */
describe('CampaignServiceClient.approveStoredBrief', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    logger.warning.mockClear();
  });

  it('approves with the validator the caller already holds, without re-reading the row', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'approved', version: 2 }), { etag: '"2"' }));

    const result = await new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"1"');

    expect(result).toEqual({ enabled: true, briefId: 'b-1', etag: '"2"', approved: true });
    // One call, and it is the approve. A second call here would mean a read the caller's own
    // validator made unnecessary; a PUT would mean the restore's content loss.
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(proxyRequestWithResponse).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1/approve', 'POST', undefined, undefined, {
      'If-Match': '"1"',
    });
  });

  // `approve-brief` does `version = version + 1` and the ETag mirrors the version, so returning
  // the validator we approved WITH would have the caller's next save refused by its own approval.
  it('returns the new validator the approval minted, not the one it approved with', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'approved' }), { etag: '"7"' }));

    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"6"')).resolves.toMatchObject({ etag: '"7"' });
  });

  it('reports no validator rather than inventing one when the approval response carries no ETag', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'approved' })));

    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"1"')).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      approved: true,
    });
  });

  // The regression this method used to have: it re-read the row and approved with whatever
  // validator came back. The restore approves automatically one round trip after its own read,
  // and campaign creation builds from the approved row — so a writer who replaced the brief in
  // between had THEIR content approved and built on while the user looked at the restore's.
  // Refusing is the fix, and the refusal has to be classified so the UI can name the remedy.
  it('refuses to approve when the caller holds no validator, rather than reading one itself', async () => {
    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', null)).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      approved: false,
      conflict: 'unverified-validator',
    });
    // Zero calls. A GET here is the re-read coming back; a POST is the blind approval itself.
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  // The whole point of the refusal above: a brief replaced between the restore's read and this
  // approve must not be approved silently. With a validator in hand the 412 does that job; the
  // user is told the row moved instead of being told the approval succeeded.
  it('surfaces a brief replaced since the restore as stale-brief, never as a silent approval', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('precondition failed', 412, 'PRECONDITION_FAILED'));

    const result = await new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"3"');

    expect(result).toMatchObject({ approved: false, conflict: 'stale-brief' });
    expect(proxyRequestWithResponse.mock.calls[0]?.[6]).toEqual({ 'If-Match': '"3"' });
  });

  it('reports a stale validator as stale-brief, so the UI can say the row moved', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('precondition failed', 412, 'PRECONDITION_FAILED'));

    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"1"')).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      approved: false,
      conflict: 'stale-brief',
    });
  });

  it("reports campaign-service's own typed 404 on the approve as brief-not-found", async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(NOT_FOUND);

    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"1"')).resolves.toMatchObject({
      approved: false,
      conflict: 'brief-not-found',
    });
  });

  // The second case is the sibling's classification, not an oversight: `approveBrief` also keeps
  // an untyped 404 in its "definitely rejected" arm, where only 412 and 408 are carved out. Only
  // campaign-service's OWN typed 404 means the row is gone; anything else that a 4xx-speaking hop
  // declined is a refusal, and the two methods must not disagree about which is which.
  it.each([
    ['a refusal the service actually made', new MicroserviceError('bad request', 400, 'BAD_REQUEST')],
    ['an untyped 404, exactly as the save-path approval classifies it', new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody: null })],
  ])('reports %s as rejected', async (_label, error) => {
    proxyRequestWithResponse.mockRejectedValueOnce(error);

    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"1"')).resolves.toMatchObject({
      approved: false,
      conflict: 'rejected',
    });
  });

  // Neither of these is evidence the approval was refused: a 5xx may have committed and lost its
  // reply, and `ApiClientService` turns our OWN local abort into `MicroserviceError(408)`. Both
  // must come back without a conflict, so the UI reports "could not be confirmed" rather than
  // naming a conflict that never happened.
  it.each([
    ['an upstream 5xx', new MicroserviceError('boom', 503, 'SERVICE_UNAVAILABLE')],
    ['our own client-side timeout', new MicroserviceError('timeout', 408, 'TIMEOUT')],
    ['a non-HTTP failure', new Error('socket hang up')],
  ])('reports %s as indeterminate, with no conflict named', async (_label, error) => {
    proxyRequestWithResponse.mockRejectedValueOnce(error);

    await expect(new CampaignServiceClient().approveStoredBrief(req, 'tlf', 'b-1', '"1"')).resolves.toEqual({
      enabled: true,
      briefId: 'b-1',
      etag: null,
      approved: false,
    });
  });

  it("addresses the caller's own foundation and escapes the brief id", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ status: 'approved' }), { etag: '"2"' }));

    await new CampaignServiceClient().approveStoredBrief(req, 'cncf', 'b 1/2', '"1"');

    expect(proxyRequestWithResponse.mock.calls[0]?.[2]).toBe('/projects/cncf/briefs/b%201%2F2/approve');
  });
});

/**
 * The create path's CONTRACT with campaign-service, which nothing else in this repo checks.
 *
 * Both defects these tests pin shipped in a branch whose build, lint and full server suite were
 * green: an envelope passed in the wrong argument position sends no request body at all, and a
 * flag pair that is half-set answers `enabled: true` on a path the controller may not fall
 * through. Neither is visible to a type checker — `proxyRequestWithResponse` takes `any` for both
 * `query` and `data` — so an assertion on the call shape is the only thing that can catch them.
 */
describe('CampaignServiceClient.createCampaigns', () => {
  const bothFlagsOn = () => isServerFeatureEnabled.mockReturnValue(true);

  /**
   * Cutover flags ON but the Demand Gen capability flag OFF — the state a deployment is in
   * when campaign-service predates LFXV2-3257 and does not understand
   * `googleAdsConfig.channel`.
   */
  const demandGenUnsupported = () => isServerFeatureEnabled.mockImplementation((flag: unknown) => flag !== ServerFeatureFlag.CampaignServiceDemandGen);

  /**
   * The same state one release later: cutover flags ON, but the deployed campaign-service
   * predates the three newer channels and does not understand `performance-max`, `video` or `display`.
   *
   * A SEPARATE helper from `demandGenUnsupported` rather than a parameter, because the two flags
   * are independent in production: a deployment that has had Demand Gen since LFXV2-3257 is not
   * thereby ready for the three newer channels.
   */
  const googleChannelsUnsupported = () =>
    isServerFeatureEnabled.mockImplementation((flag: unknown) => flag !== ServerFeatureFlag.CampaignServiceGoogleChannels);

  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockReturnValue(false);
  });

  it('is dark when the create flag is off', async () => {
    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res).toEqual({ enabled: false, jobId: null, error: null });
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('is dark when CREATE is on but its JOBS prerequisite is off', async () => {
    // Creation mints a UUID job id, and only the JOBS flag routes UUIDs to campaign-service.
    // With JOBS off the poll takes the in-process branch, which holds no such job — the user is
    // told the campaign is lost while it is running and spending. Strictly worse than not
    // cutting over, and the id-shape backstop cannot help: it tells a UUID from a `job_...` id,
    // it cannot conjure the flag.
    isServerFeatureEnabled.mockImplementation((...args: unknown[]) => args[0] !== 'LFX_CUTOVER_CAMPAIGN_SERVICE_JOBS');

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res).toEqual({ enabled: false, jobId: null, error: null });
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('is dark when CREATE is on but its BRIEFS prerequisite is off', async () => {
    // Not merely "one flag of two": creation posts to /briefs/{id}/campaigns, and only BRIEFS
    // stores a brief to post against. Reporting `enabled: true` here would refuse every request
    // on a branch the controller must NOT fall through, so creation would stop working rather
    // than staying quietly on the legacy path.
    // Only BRIEFS off, so this fails for the brief-id reason and not incidentally via JOBS.
    isServerFeatureEnabled.mockImplementation((...args: unknown[]) => args[0] !== 'LFX_CUTOVER_CAMPAIGN_SERVICE_BRIEFS');

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res).toEqual({ enabled: false, jobId: null, error: null });
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('marks a 202 with no job id as indeterminate, not as a refusal', async () => {
    // Accepted upstream, so the dispatch may still create the campaign; a retry could duplicate it.
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: {} });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.jobId).toBeNull();
    expect(res.indeterminate).toBe(true);
  });

  it('sends the envelope as the request BODY, not as query parameters', async () => {
    // `proxyRequestWithResponse(req, service, path, method, query, data)`. Passing the envelope
    // fifth serializes it into the query string and sends no body, which campaign-service
    // rejects — every create would fail before a job existed.
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-000000000001' } });

    const config = { googleAdsConfig: { budget: 600 } };
    await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], config);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns');
    expect(call[3]).toBe('POST');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ input: { platforms: ['google-ads'], config } });
  });

  it('reports the job id from a 202', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-000000000001' } });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['meta-ads'], { metaConfig: { budgetUsd: 50 } });

    expect(res).toEqual({ enabled: true, jobId: 'a3f1c2d4-0000-4000-8000-000000000001', error: null });
  });

  it('refuses rather than posting when the brief id or project slug is missing', async () => {
    // An empty segment makes `/projects//briefs//campaigns`, a different route that 404s at the
    // gateway — which is not campaign-service saying "no such brief".
    bothFlagsOn();

    const noBrief = await new CampaignServiceClient().createCampaigns(req, '', 'tlf', ['google-ads'], {});
    const noSlug = await new CampaignServiceClient().createCampaigns(req, 'b-1', '', ['google-ads'], {});

    expect(noBrief.enabled).toBe(true);
    expect(noBrief.jobId).toBeNull();
    expect(noBrief.error).toBeTruthy();
    expect(noSlug.jobId).toBeNull();
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  /**
   * The retry wording is safety-critical, not cosmetic.
   *
   * This endpoint answers 202 and dispatches work the request does not wait for, and declares no
   * idempotency key — so on an INDETERMINATE failure the POST may already have committed and real
   * ad spend may already be running. "Please try again" there is an instruction to double-spend.
   * A definite 4xx is different: campaign-service decided, nothing committed, retrying is safe.
   */
  it('tells the user to retry only when the failure is a definite refusal', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('rejected', 400, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.jobId).toBeNull();
    expect(res.error).toContain('nothing was created');
    expect(res.indeterminate, 'a definite refusal was marked indeterminate').toBeUndefined();
    expect(res.error).toContain('try again');
  });

  /**
   * campaign-service's own bidding refusal (#3299) names the field and the reason, and carries no
   * caller value but the amount — so it is the one upstream 400 worth showing. Matched on its exact
   * wording, so any other 400 keeps the generic text.
   */
  it('names an invalid bid that campaign-service refused', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('invalid campaign config: metaConfig.bidding: bidAmount must be greater than zero', 400, 'campaign_service')
    );

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['meta-ads'], { metaConfig: { budget: 100 } });

    expect(res.jobId).toBeNull();
    expect(res.indeterminate).toBeUndefined();
    expect(res.error).toBe(
      'Campaign creation was rejected and nothing was created: invalid campaign config: metaConfig.bidding: bidAmount must be greater than zero'
    );
  });

  /** A Reddit community or interest campaign-service could not resolve (#6108 row 4) names the entry to fix. */
  it.each([
    'invalid campaign config: redditConfig.subreddits: entry 2 ("synth_nowhere") is not a targetable Reddit community',
    'invalid campaign config: redditConfig.interests: entry 1 (value withheld) names 3 Reddit interests; send the interest id instead',
    'invalid campaign config: redditConfig.interests: entry 3 is blank',
  ])('names a Reddit community or interest campaign-service could not resolve: %s', async (message) => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError(message, 400, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['reddit-ads'], { redditConfig: { budget: 100 } });

    expect(res.error).toBe(`Campaign creation was rejected and nothing was created: ${message}`);
  });

  /** A Reddit region, city or DMA Reddit refused in campaign-service's live check (#6108 row 7) names the location to fix. */
  it('names a Reddit location campaign-service could not validate', async () => {
    const message = 'invalid campaign config: redditConfig.subCountryGeoTargets: entry 2 ("US-ZZ") is not a targetable Reddit geolocation';
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError(message, 400, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['reddit-ads'], { redditConfig: { budget: 100 } });

    expect(res.error).toBe(`Campaign creation was rejected and nothing was created: ${message}`);
  });

  it.each([
    // The sub-country cap names no entry, and the create route refuses it before campaign-service sees it.
    ['the sub-country cap', 400, 'invalid campaign config: redditConfig.subCountryGeoTargets: at most 50 geolocation ids, got 51'],
    ['another reddit field', 400, 'invalid campaign config: redditConfig.keywords: entry 1 is blank'],
    ['another config field', 400, 'invalid campaign config: metaConfig.budget: must be positive'],
    ['a googleAdsConfig bidding refusal', 400, 'invalid campaign config: googleAdsConfig.bidding: use googleAdsConfig.biddingStrategy'],
    ['a bidding message on a 409', 409, 'invalid campaign config: metaConfig.bidding: bidAmount must be greater than zero'],
  ])('keeps the generic refusal text for %s', async (_label, status, message) => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError(message, status, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['meta-ads'], { metaConfig: { budget: 100 } });

    expect(res.error).toBe('Campaign creation was rejected and nothing was created. Please try again.');
  });

  /**
   * The brief moved since this page read it (#4983): another tab edited and saved it, which resets it
   * to `draft` and bumps its version. campaign-service refuses the create with one of two messages,
   * and retrying from this tab is refused identically, so the user is told to refresh, not to retry.
   */
  it.each([
    ['the 409 stale approval', 409, 'brief is no longer approved at the expected version; refresh and re-approve, then retry'],
    ['the 400 unapproved brief', 400, 'brief must be approved before creating campaigns'],
  ])('tells the user to refresh after %s', async (_label, status, message) => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError(message, status, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.jobId).toBeNull();
    expect(res.indeterminate, 'a definite refusal was marked indeterminate').toBeUndefined();
    expect(res.error).toBe(CAMPAIGN_CREATE_STALE_BRIEF_MESSAGE);
    expect(res.error).toContain('Refresh the page');
    expect(res.error).not.toContain('Please try again');
  });

  it.each([
    ['a 409 that is not a stale approval', 409, 'another write to this campaign is already in progress; retry shortly'],
    ['the stale wording on a 412', 412, 'brief is no longer approved at the expected version; refresh and re-approve, then retry'],
  ])('keeps the generic refusal text for %s', async (_label, status, message) => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError(message, status, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.error).toBe('Campaign creation was rejected and nothing was created. Please try again.');
  });

  it('does NOT tell the user to retry after an indeterminate failure', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('upstream exploded', 502, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.jobId).toBeNull();
    expect(res.error).toContain('check the ad platforms');
    // The whole point: no bare retry instruction on a request that may already be spending.
    expect(res.error).not.toContain('Please try again');
  });

  it('treats a client-side timeout as indeterminate, not as a refusal', async () => {
    // The api client synthesises `MicroserviceError(408, 'TIMEOUT')` for a timeout. It is a 4xx by
    // status but tells us NOTHING about whether the POST committed — the same carve-out
    // `reconcileLostWrite` makes. Reading it as a definite refusal would restore the retry advice
    // on the single most likely double-spend path.
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('TIMEOUT', 408, 'campaign_service'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.error).toContain('check the ad platforms');
    expect(res.error).not.toContain('Please try again');
  });

  it('treats a non-HTTP throw as indeterminate', async () => {
    // A connection reset never becomes a MicroserviceError at all. It must not fall into the
    // "definitely rejected" branch by default.
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new Error('socket hang up'));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.error).toContain('check the ad platforms');
  });

  /**
   * A selected platform with no config in the envelope is refused before dispatch.
   *
   * Not a harmless omission upstream: `unmarshalPlatformConfig` in campaign-service returns nil
   * for an absent key ("no per-platform config supplied; zero value is fine"), so the dispatcher
   * proceeds with a ZERO-VALUE config and calls Google Ads with budget 0 and no headlines.
   *
   * This lives at the SERVICE layer, not the controller, so it is gated by the cutover flags —
   * an earlier revision put it in the controller where it ran with the flags off and broke
   * demand-gen-only Google creation on the legacy path, which needs no envelope at all.
   */
  it('refuses to post when a selected platform has no config in the envelope', async () => {
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], {});

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    // `enabled: true` with an error, so the controller does NOT fall through to the legacy path —
    // a refusal must not become a duplicate create.
    expect(res.enabled).toBe(true);
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('google-ads');
  });

  it('refuses the whole create when only one platform of several is unconfigured', async () => {
    // A silent partial success is the bug this cutover exists to prevent: the user asked for
    // Google and LinkedIn, and would get LinkedIn only with nothing saying so.
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads', 'linkedin-ads'], {
      linkedInConfig: { budgetUsd: 100 },
    });

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.error).toContain('google-ads');
    expect(res.error).not.toContain('linkedin-ads');
  });

  it('posts when every selected platform is configured', async () => {
    // The contrast. Without it the two tests above would pass on a client that refused everything.
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-000000000009' } });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['linkedin-ads'], { linkedInConfig: { budgetUsd: 100 } });

    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-000000000009');
  });

  /**
   * A transport failure means the bytes never left this process, so nothing upstream can have
   * started — as definite as a 4xx, and safer to retry than one.
   *
   * Observed 2026-08-13 with campaign-service stopped: the create answered "could not be
   * confirmed — check the ad platforms before retrying" for a request that was never sent. The
   * `definitelyRejected` predicate could not catch it, because a connection failure is not a
   * `MicroserviceError` at all — the proxy only wraps errors carrying `.status` and `.code`.
   *
   * Asserts the message does NOT tell the user to go check the ad platforms. Asserting only that
   * some error came back would pass on the old wording.
   */
  it.each([['ECONNREFUSED'], ['ENOTFOUND'], ['EAI_AGAIN'], ['EHOSTUNREACH'], ['ENETUNREACH']])(
    'reports a %s create as definitely-not-created rather than unconfirmed',
    async (code) => {
      bothFlagsOn();
      // The PRODUCTION shape, not a raw Error: `ApiClientService.executeRequest` wraps a Node
      // fetch failure as `MicroserviceError(500, cause.code)` before this service sees it
      // (`api-client.service.ts`). An earlier revision of this test rejected with a raw
      // `Error` carrying a top-level `code` — a shape this client never throws — so it passed
      // against a `requestNeverLeft` that returned false for every MicroserviceError and fixed
      // nothing in production.
      // transportFailure, as ApiClientService now sets it. The guard keys on that DECLARED flag
      // rather than inferring from originalError, because seven non-transport sites set
      // originalError too -- so a fixture omitting it no longer simulates a real transport error.
      const transportError = new MicroserviceError('Request failed: fetch failed', 500, code, {
        operation: 'api_client_network_error',
        service: 'api_client_service',
        transportFailure: true,
      });
      proxyRequestWithResponse.mockRejectedValueOnce(transportError);

      const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['linkedin-ads'], { linkedInConfig: { budgetUsd: 100 } });

      expect(res.enabled).toBe(true);
      expect(res.jobId).toBeNull();
      expect(res.error).toContain('nothing was created');
      expect(res.error).not.toContain('may have started');
      expect(res.error).not.toContain('check the ad platforms');
    }
  );

  /**
   * `ECONNRESET` must stay INDETERMINATE, even though it is a transport error. Node reports it
   * for a reset at any point, and nothing here distinguishes a connect-time reset from one that
   * arrives after the request was sent and processed — where the create may have landed and only
   * the reply was lost.
   *
   * This is the direction that costs money: on a path with no idempotency key, telling the user
   * "nothing was created" invites the retry that duplicates a paid campaign. An earlier revision
   * of this fix had ECONNRESET in the definite set; the sibling approve-path test caught it.
   */
  it('keeps an ECONNRESET create unconfirmed, because the reset may have followed a commit', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('Request failed: socket hang up', 500, 'ECONNRESET', { service: 'api_client_service' })
    );

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['linkedin-ads'], { linkedInConfig: { budgetUsd: 100 } });

    expect(res.error).toContain('could not be confirmed');
    expect(res.error).not.toContain('nothing was created');
    // Structured, so the caller holds the stage without parsing the copy.
    expect(res.indeterminate, 'an unconfirmed create was not marked indeterminate').toBe(true);
  });

  /**
   * The contrast, and the load-bearing half: a 5xx IS genuinely indeterminate — the request
   * reached campaign-service and the outcome is unknown — so it must keep the "may have started"
   * wording. Without this test the fix above could be satisfied by making every failure read as
   * definite, which is the dangerous direction: it would invite exactly the duplicate-create
   * retry the cutover exists to prevent.
   */
  it('still reports a 5xx create as unconfirmed, because the request did reach the service', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('upstream boom', 502, 'INTERNAL_ERROR', { operation: 'create' }));

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['linkedin-ads'], { linkedInConfig: { budgetUsd: 100 } });

    expect(res.error).toContain('could not be confirmed');
  });

  /**
   * LFXV2-3256 — the mapping that unblocks the email channel. Before it, `hubspot` fell to
   * `requiredKey[platform] === undefined` and was refused here, so an email campaign could never
   * reach the dispatcher no matter what the envelope carried.
   *
   * Both directions, because the guard's value is that it fails LOUDLY: mapping `hubspot` without
   * a config builder would be the regression it exists to catch, and dropping the mapping would
   * restore the block this ticket removed. One test alone cannot tell those apart.
   */
  it('dispatches an email campaign once hubspotConfig is present', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-00000000000e' } });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['hubspot'], {
      hubspotConfig: { sourceEmailId: 'email-123' },
    });

    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-00000000000e');
    expect(res.error).toBeNull();
  });

  it('still refuses an email campaign whose hubspotConfig is missing', async () => {
    // The envelope is non-empty but carries the WRONG key, which is the shape a half-built config
    // builder produces. `unmarshalPlatformConfig` would read the absent `hubspotConfig` as a zero
    // value and dispatch a clone of email id "" — so this must never reach the wire.
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['hubspot'], { hsToken: 'tok' });

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.enabled).toBe(true);
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('hubspot');
  });

  /**
   * LFXV2-3312, the Microsoft equivalent of the pair above and added for the same reason: nothing
   * else pins this map entry. The CONTROLLER specs mock `createCampaigns` and inspect the envelope
   * it was handed, so they never execute `hasPlatformConfig` — deleting or misspelling
   * `'microsoft-ads': 'microsoftConfig'` would leave every one of them green while every real
   * Microsoft create was refused as unconfigured.
   *
   * Run with the cutover flags ON, which is the only state in which this guard executes at all.
   */
  it('dispatches a Microsoft campaign once microsoftConfig is present', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-00000000000f' } });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['microsoft-ads'], {
      microsoftConfig: { budget: 300, keywords: [{ text: 'kubernetes', matchType: 'Exact' }], geoTargets: ['US'] },
    });

    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-00000000000f');
    expect(res.error).toBeNull();
  });

  /** The X sibling of the Microsoft pair: nothing else executes the `'twitter-ads': 'twitterConfig'` entry. */
  it('dispatches an X campaign once twitterConfig is present', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-0000000000aa' } });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['twitter-ads'], {
      twitterConfig: { budgetAmount: 75, startDate: '2099-08-01', endDate: '2099-08-31', tweetText: 'Join us' },
    });

    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-0000000000aa');
    expect(res.error).toBeNull();
  });

  it('still refuses a Microsoft campaign whose microsoftConfig is missing', async () => {
    // A non-empty envelope carrying the WRONG key — the shape a half-built builder produces.
    // `unmarshalPlatformConfig` reads the absent `microsoftConfig` as a ZERO VALUE, which would
    // dispatch a campaign with no budget, no keywords and no geo targeting: unservable, and
    // serving everywhere the moment anyone enabled it.
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['microsoft-ads'], { hsToken: 'tok' });

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.enabled).toBe(true);
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('microsoft-ads');
  });

  /**
   * campaign-service DOES have a Demand Gen path as of #130, and the slot key is
   * `(brief_id, platform, variant)` — so a brief can hold a Search row and a Demand Gen row at
   * once and the database does not forbid the pair. What is refused here is a MIXED selection,
   * and the reason is this BFF: `buildGoogleAdsConfig` emits one config with one channel.
   *
   * The mixed selection is the dangerous one because it looks like success: the config carries
   * only the SEARCH budget share, so the create would succeed having silently dropped half the
   * request and half the budget.
   */
  it('refuses a mixed search + demand-gen create rather than silently dropping the demand-gen half', async () => {
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600 } },
      { campaignTypes: ['search', 'demand-gen'] }
    );

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('Demand Gen');
  });

  /**
   * The half this refusal must NOT cover, since LFXV2-3257 ported Demand Gen into
   * campaign-service. Demand-gen-only is now servable — one channel, one campaign row, which the
   * `(brief_id, platform, variant)` slot key holds fine (#130 widened it from the two-column
   * form; a demand-gen retry on a brief that already has Search needs that third column). Only
   * the PAIR is refused, and by THIS service's one-config envelope rather than by the schema.
   *
   * Without this test the guard could be widened back to `includes('demand-gen')` and every
   * sibling would stay green, silently re-blocking the capability this work added.
   */
  it('dispatches a demand-gen-only create rather than refusing it', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-00000000000d' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600, channel: 'demand-gen' } },
      { campaignTypes: ['demand-gen'] }
    );

    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-00000000000d');
    expect(res.error).toBeNull();
  });

  it('does not refuse a non-Google create that happens to carry demand-gen', async () => {
    // `campaignTypes` is a GOOGLE concept, but the Implementation tab sends it unconditionally
    // and nothing clears it when Google is deselected. The form defaults `includeDemandGen` to
    // false now, so the way it arrives set is RETAINED state — ticked and then Google deselected,
    // or restored from a draft saved under the old default. So a LinkedIn-only create still
    // arrives carrying `demand-gen`, and refusing on the type alone gave a Google error for a
    // request Google was never part of.
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-00000000000c' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['linkedin-ads'],
      { linkedInConfig: { budgetUsd: 100 } },
      { campaignTypes: ['search', 'demand-gen'] }
    );

    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-00000000000c');
  });

  /**
   * The silent-Search hazard, and the reason this guard exists rather than a comment.
   *
   * Go's JSON decoder ignores unknown keys, so a campaign-service that predates LFXV2-3257
   * DROPS `googleAdsConfig.channel` and builds its default SEARCH campaign: real budget, no
   * keywords, and per its own docs it "can never serve". Nothing errors — the job reports
   * success and the wrong campaign is found later in Google Ads.
   *
   * Refusing costs one create. The alternative costs money.
   */
  it('refuses a demand-gen create when the deployed service cannot understand the channel', async () => {
    demandGenUnsupported();

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600, channel: 'demand-gen' } },
      { campaignTypes: ['demand-gen'] }
    );

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('Demand Gen');
  });

  /**
   * The guard must be scoped to the request that is actually at risk. A Search-only create
   * carries no `channel` an older service could drop, so gating it on the same flag would
   * refuse the platform's most common create for no reason.
   */
  it('still allows a search-only create when demand gen is unsupported', async () => {
    demandGenUnsupported();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-00000000000f' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600 } },
      { campaignTypes: ['search'] }
    );

    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-00000000000f');
    expect(res.error).toBeNull();
  });

  /**
   * And a non-Google create must not be caught by it: `campaignTypes` is a Google concept the
   * Implementation tab sends unconditionally, so a LinkedIn-only create arrives carrying
   * `demand-gen` with no Google campaign in it at all.
   */
  it('does not refuse a non-google create when demand gen is unsupported', async () => {
    demandGenUnsupported();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-000000000010' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['linkedin-ads'],
      { linkedInConfig: { budgetUsd: 100 } },
      { campaignTypes: ['demand-gen'] }
    );

    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-000000000010');
  });

  /**
   * The three newer channels, pinned the same way Demand Gen's are — the hazard is identical and
   * the guard is a copy, so the tests have to be a copy too or the next edit can break one half
   * while every sibling stays green.
   */
  it.each([
    ['performance-max', 'Performance Max', 'a3f1c2d4-0000-4000-8000-000000000021'],
    ['display', 'Display', 'a3f1c2d4-0000-4000-8000-000000000023'],
  ])('dispatches a %s-only create when the deployment reports the capability', async (channel, _label, jobId) => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: jobId } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600, channel } },
      { campaignTypes: [channel as CampaignType] }
    );

    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
    expect(res.jobId).toBe(jobId);
    expect(res.error).toBeNull();
  });

  /**
   * Video is NOT in the table above and must never be put back into it.
   *
   * The other two channels are gated on a deployment capability; Video is gated on the Google Ads
   * API, which has no mutate that creates a Video campaign at all. `CreateVideoCampaign` returns
   * `ErrVideoCreateUnsupported` as its first statement, so there is no deployment — present or
   * future, flag on or off — that turns a `video` create into a job worth tracking.
   *
   * Pinned with the flag ON deliberately: with it off the capability guard below would refuse this
   * anyway and the test would stay green with the unconditional guard deleted. The flag-on case is
   * the only one that distinguishes the two, which is why it is the one asserted.
   */
  it('refuses a video create even when the deployment reports every channel capability', async () => {
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600, channel: 'video' } },
      { campaignTypes: ['video'] }
    );

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.jobId).toBeNull();
    // The message names the API limit, not a capability the administrator could switch on —
    // "ask an administrator" would send the operator somewhere that cannot help them.
    //
    // Pinned to the SHARED constant, not to a phrase: the legacy road, this road and the disabled
    // tick-box must give one answer to one permanent limitation, and an exact match is what stops
    // the three drifting into three wordings. `campaign.controller.spec.ts` pins the same value.
    expect(res.error).toBe(GOOGLE_VIDEO_CREATE_UNSUPPORTED_REASON);
    expect(res.error).not.toContain('administrator');
    expect(res.error).not.toContain('cutover');
  });

  it.each([
    ['performance-max', 'Performance Max'],
    ['display', 'Display'],
  ])('refuses a %s create when the deployed service cannot understand the channel', async (channel, label) => {
    googleChannelsUnsupported();

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600, channel } },
      { campaignTypes: [channel as CampaignType] }
    );

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.jobId).toBeNull();
    expect(res.error).toContain(label);
  });

  /**
   * The scoping half, and the one a careless widening breaks: the new flag must gate ONLY the
   * three channels it names. Demand Gen has carried its own flag since LFXV2-3257, and a
   * deployment that enabled it then must keep serving it when this newer flag is off.
   */
  it('still allows a demand-gen create when only the newer channels are unsupported', async () => {
    googleChannelsUnsupported();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-000000000024' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600, channel: 'demand-gen' } },
      { campaignTypes: ['demand-gen'] }
    );

    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-000000000024');
    expect(res.error).toBeNull();
  });

  it('does not refuse a non-google create that happens to carry a flagged channel', async () => {
    // Same retained-state path as the demand-gen case above: `campaignTypes` is a Google concept
    // the Implementation tab sends unconditionally, so a LinkedIn-only create can arrive carrying
    // `video` with no Google campaign in it at all.
    googleChannelsUnsupported();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-000000000025' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['linkedin-ads'],
      { linkedInConfig: { budgetUsd: 100 } },
      { campaignTypes: ['video'] }
    );

    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-000000000025');
  });

  /**
   * The one-config envelope refuses ANY pair, not just Search + Demand Gen — and names the
   * channels the user actually ticked rather than a fixed pair, which is the whole reason the
   * message is built from the selection.
   */
  it('refuses a search + video pair and names both channels', async () => {
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600 } },
      { campaignTypes: ['search', 'video'] }
    );

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('Search and Video');
  });

  /**
   * Three channels, because the two-element case hides the list-joining bug: `join(' and ')`
   * renders two correctly and three as "A and B and C".
   */
  it('lists three selected channels with commas and a trailing "and"', async () => {
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600 } },
      { campaignTypes: ['search', 'performance-max', 'video'] }
    );

    expect(res.jobId).toBeNull();
    expect(res.error).toContain('Search, Performance Max and Video');
  });

  it('still creates a search-only google campaign', async () => {
    // The contrast: without it the test above would pass on a client that refused every Google
    // create outright.
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { job_id: 'a3f1c2d4-0000-4000-8000-00000000000b' } });

    const res = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 600 } },
      { campaignTypes: ['search'] }
    );

    expect(res.jobId).toBe('a3f1c2d4-0000-4000-8000-00000000000b');
  });

  it('refuses a platform whose config the envelope does not carry', async () => {
    // An earlier revision waved unmapped platforms through, reasoning this should not police the
    // list. Wrong for the same reason the LinkedIn-strategy guard was: `twitter-ads` is
    // `disabled: true` in the UI constants, but that is a CLIENT guarantee, and the upstream
    // contract accepts it regardless. X is mapped now (`buildTwitterConfig`), so this is the
    // missing-config half: waving it through would queue a job whose dispatcher reads an absent
    // `twitterConfig` as a zero value.
    bothFlagsOn();

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['twitter-ads'], {});

    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
    expect(res.jobId).toBeNull();
    expect(res.error).toContain('twitter-ads');
  });

  it('treats a 202 carrying no job id as unusable rather than a success', async () => {
    bothFlagsOn();
    proxyRequestWithResponse.mockResolvedValueOnce({ data: {} });

    const res = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });

    expect(res.jobId).toBeNull();
    expect(res.error).toBeTruthy();
  });
});

/**
 * The HubSpot template search, which is what makes the email channel usable at all:
 * `hubspotConfig.sourceEmailId` is required with no default, so a user who cannot pick a template
 * cannot stage an email.
 *
 * The argument-position assertions are the point. `proxyRequestWithResponse` takes `query` fifth
 * and `data` sixth, both typed `any`, so passing the query sixth compiles fine and sends it as a
 * body — which a GET discards, silently returning the UNFILTERED list. That failure looks like a
 * working search that ignores what the user typed, and no type checker can catch it.
 */
describe('CampaignServiceClient brief country mapping', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    isServerFeatureEnabled.mockReturnValue(true);
  });

  /** The `event_details` actually sent upstream on the create call. */
  async function persistedDetails(countryCode: string): Promise<Record<string, unknown>> {
    proxyRequestWithResponse
      .mockRejectedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"1"' }))
      .mockResolvedValueOnce(apiResponse({ id: 'b-1' }, { etag: '"2"' }));
    const base = briefWithSlug('mcp-dev-summit-nairobi');
    const brief = { ...base, eventDetails: { ...base.eventDetails, countryCode } };
    await new CampaignServiceClient().saveBrief(req, brief, 'mcp-dev-summit-nairobi', 'tlf', null, null, true);
    // The body is an ENVELOPE -- `{ brief: {...} }` -- so `event_details` sits one level deeper.
    const create = proxyRequestWithResponse.mock.calls.find((c) => c[3] === 'POST');
    const envelope = (create?.[5] ?? {}) as { brief?: Record<string, unknown> };
    return (envelope.brief?.['event_details'] ?? {}) as Record<string, unknown>;
  }

  it('sends the country NAME, which is what the audience builder reads', async () => {
    const details = await persistedDetails('KE');

    // campaign-service reads `json:"country"` and matches it against a HubSpot country property.
    // Sending only `countryCode` failed every audience build with "has no country in its details"
    // -- observed end to end against a live local campaign-service.
    expect(details['country']).toBe('Kenya');
    // The code is still carried: other consumers (geo targeting) key on it.
    expect(details['countryCode']).toBe('KE');
  });

  it('sends the field names campaign-service actually decodes', async () => {
    const details = await persistedDetails('KE');

    // `email_copy.go` REQUIRES eventName and 400s without it; both consumers read `location`.
    // The UI persists `name` and `city`, so without these aliases copy generation fails with
    // "provide at least eventName" -- observed end to end against a live campaign-service.
    // LITERALS, not `toBe(details['name'])`: a self-referential assertion passes when BOTH sides
    // are undefined, so dropping the alias and its source together would be invisible here.
    expect(details['eventName']).toBe('KubeCon EU 2026');
    expect(details['location']).toBe('Amsterdam');
  });

  it('keeps the UI field names alongside the aliases', async () => {
    const details = await persistedDetails('KE');

    // ADDED, not renamed: the wire shape is shared with the paid path, whose consumers read the
    // UI's names. Renaming would fix email and silently break paid.
    expect(details['name']).toBe('KubeCon EU 2026');
    // The VALUE, not merely the key: `toBeDefined()` passes against the very regression the
    // aliases exist to prevent -- a UI name that survived in name only.
    expect(details['city']).toBe('Amsterdam');
  });

  it('sends an empty country rather than the raw code when it is unrecognised', async () => {
    const details = await persistedDetails('ZZ');

    // Upstream fails loudly on an empty country and would build an EMPTY inclusion list for an
    // unmatched one. On a list that decides who receives an email, the loud failure is better.
    expect(details['country']).toBe('');
  });
});

describe('CampaignServiceClient.listAudiences', () => {
  const audience = {
    id: 'aud-1',
    project_id: 'p-1',
    brief_id: 'b-1',
    platform: 'hubspot',
    platform_master_list_id: 'list-9',
    suppression_list_ids: ['sup-1'],
    inclusion_summary: '1,234 contacts',
    status: 'built',
    version: 1,
  };

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    isServerFeatureEnabled.mockReturnValue(true);
  });

  it('answers enabled:false without calling upstream when the flag is off', async () => {
    isServerFeatureEnabled.mockReturnValue(false);

    await expect(new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1')).resolves.toEqual({ enabled: false });
    // The flag being dark is an ordinary deployment state, so it must not spend an upstream call.
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('refuses a dot-segment identifier instead of letting it climb the path', async () => {
    // `encodeURIComponent` passes `..` through unchanged, and percent-decoding happens BEFORE
    // path normalization -- so `/projects/../briefs/b-1/audiences` resolves upstream to
    // `/briefs/b-1/audiences`, dropping the project scope entirely. `encodePathSegment` refuses
    // it as a 400 rather than sending it on to be resolved. Every other path in this client
    // already uses that guard; this one is the only call site that has to be held to it.
    await expect(new CampaignServiceClient().listAudiences(req, '..', 'b-1')).rejects.toThrow(/path_segment/i);
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('refuses an identifier the encoder cannot represent', async () => {
    // `JSON.parse` accepts a lone UTF-16 surrogate, `encodeURIComponent` throws `URIError` on
    // one. Unguarded that surfaces as a 500 for what is a malformed request.
    await expect(new CampaignServiceClient().listAudiences(req, 'tlf', '\uD800')).rejects.toThrow(/path_segment/i);
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('reads the rows from the `audiences` wrapper upstream returns', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ audiences: [audience] }));

    const result = await new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1');

    // Goa's `ListAudiencesResponseBody` wraps the list. Reading the body as a bare array would
    // report "no saved audience" forever, and a reload would push the operator into a duplicate.
    expect(result.enabled).toBe(true);
    expect(result.audiences).toHaveLength(1);
    expect(result.audiences?.[0]).toMatchObject({ id: 'aud-1', briefId: 'b-1', platformMasterListId: 'list-9', status: 'built' });
    expect(result.audiences?.[0].etag).toBeUndefined();
  });

  it('reports a response with no audiences array as an error, not as empty', async () => {
    // `design/audience.go` declares `Required("audiences")` and the implementation returns `[]`
    // for a brief with no rows -- so the ordinary first-visit state arrives as an EXPLICIT empty
    // array, and a missing field means the response is not the one the contract promises.
    //
    // Coercing it to `[]` reported an unreadable response as a successful empty read, which
    // cleared the restore failure guard and re-permitted a non-idempotent HubSpot compose: the
    // exact duplicate-master path that guard exists to close.
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({}));

    const result = await new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1');

    expect(result.audiences, 'a malformed response was reported as a verified empty read').toBeUndefined();
    expect(result.error).toBeTruthy();
  });

  it('treats an EXPLICIT empty array as the ordinary first-visit state', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ audiences: [] }));

    const result = await new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1');

    expect(result).toEqual({ enabled: true, audiences: [] });
  });

  // A row that is not a row is malformed, like a missing array. Filtering these down to `[]`
  // reported a response that DID carry an audience as a verified absence, which re-opened compose.
  it.each([
    ['a null row', [null]],
    ['a row with no id', [{ ...audience, id: '' }]],
    ['a readable row beside an unreadable one', [{ ...audience, id: '' }, audience]],
    // An id alone is not a row: `{ id: 'a' }` mapped to an audience with no platform, so the
    // restore found no HubSpot row and read the response as a verified absence.
    ['a row with only an id', [{ id: 'a' }]],
    ['a row with no platform', [{ ...audience, platform: '' }]],
    ['a row with no brief id', [{ ...audience, brief_id: undefined }]],
    ['a row with no project id', [{ ...audience, project_id: '' }]],
    ['a row with no status', [{ ...audience, status: undefined }]],
    ['a row whose version is not a number', [{ ...audience, version: '1' }]],
  ])('reports %s as an unreadable read, not as an empty or partial one', async (_label, audiences) => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ audiences }));

    const result = await new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1');

    expect(result.audiences, 'an unreadable row was read as a verified result').toBeUndefined();
    expect(result.error).toBeTruthy();
  });

  it('does not let an unrecognised status masquerade as usable', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ audiences: [{ ...audience, status: 'queued' }] }));

    const result = await new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1');

    // `canStageEmail` admits only `built`, so an unknown wire value must not pass through as one.
    expect(result.audiences?.[0].status).toBe('failed');
  });

  it('reports an error result rather than throwing when upstream fails', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new Error('boom'));

    const result = await new CampaignServiceClient().listAudiences(req, 'tlf', 'b-1');

    expect(result.enabled).toBe(true);
    expect(result.error).toBeTruthy();
    expect(result.audiences).toBeUndefined();
  });
});

describe('CampaignServiceClient.generateEmailCopy upstream messages', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    isServerFeatureEnabled.mockReturnValue(true);
  });

  it('keeps a controlled upstream message instead of saying "try again"', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('AI model is not configured; email copy generation is unavailable', 503, 'UNAVAILABLE')
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // A 503 for an unconfigured model never succeeds on a retry, so "Try again" sends the
    // operator round a loop that cannot end. The upstream message names the actual remedy.
    expect(result.error).toContain('not configured');
  });

  it('does not surface raw transport text as an upstream message', async () => {
    // Transport failures used to be 500, so the 5xx rule caught them. They are now 503 — a lost
    // connection is an unconfirmed outcome, not proof nothing happened — which would otherwise
    // make them "controlled" and put a BFF-raised transport message where an operator-facing
    // remedy belongs. The BFF marks its own transport errors by setting `originalError`.
    // ECONNRESET, not NETWORK_ERROR: executeRequest emits `cause.code || 'NETWORK_ERROR'`, so a
    // real fetch failure carries the OS code and the fallback string almost never appears. A
    // spec built on the fallback passed while production still leaked.
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('Request failed: fetch failed', 503, 'ECONNRESET', { originalError: new Error('fetch failed'), transportFailure: true })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.error).not.toContain('fetch failed');
    expect(result.error).toContain('Try again');
  });

  it('falls back to the generic message for an unexpected server error', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('panic: nil map read at 0x4f2a', 500, 'INTERNAL'));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // An unexpected 500 can carry stack or infrastructure detail that is not the operator's to
    // read, and "try again" is honest advice for it.
    expect(result.error).not.toContain('panic');
    expect(result.error).toContain('Try again');
  });
});

/**
 * A NEWSLETTER issue links to the addresses in its notes, on whatever sites its items live on.
 * Judged by the host rule every other email gets (the button's host, or an LF-owned domain), all
 * of them lost their href and the issue reached the preview with no links at all.
 */
describe('CampaignServiceClient.generateEmailCopy for a newsletter issue', () => {
  const newsletterBrief = (sourceText: string): unknown =>
    storedBrief({
      delivery_type: 'newsletter',
      stage: 'Newsletter',
      event_slug: 'acme-newsletter-november-2026',
      event_details: { name: 'Acme Newsletter - November 2026', slug: 'acme-newsletter-november-2026', sourceText, newsletterBrand: 'Acme' },
    });
  const issue = {
    subject: 'Acme Newsletter: the guide is out',
    preheader: 'New members too',
    sections: [
      { type: 'rich_text', html: '<h1>Acme Newsletter</h1><p>Read <a href="https://acme.example/blog/guide/">the guide</a>.</p>' },
      {
        type: 'rich_text',
        html: '<h2>Members</h2><p><a href="https://acme.example/blog/invented">Meet them</a> or <a href="https://linuxfoundation.org/x">here</a>.</p>',
      },
    ],
  };

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    isServerFeatureEnabled.mockReturnValue(true);
  });

  it("keeps the links the brief's notes carry and drops every other link's href", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(issue));
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(newsletterBrief('Guide is out: https://acme.example/blog/guide/.\nNew members joined')));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', 'Newsletter');

    expect(result.copy?.body).toContain('<a href="https://acme.example/blog/guide/">the guide</a>');
    expect(result.copy?.body).toContain('<a>Meet them</a>');
    // An LF-owned host is not vouched for either: a newsletter's links are its notes' and no others.
    expect(result.copy?.body).toContain('<a>here</a>');
    // The notes are read from the stored brief, by id.
    expect(proxyRequestWithResponse.mock.calls[1]?.slice(1, 4)).toEqual(['LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/briefs/b-1', 'GET']);
  });

  it('vouches for nothing when the brief cannot be read, rather than failing the generation', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(issue));
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('upstream timed out', 503, 'UNAVAILABLE'));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', 'Newsletter');

    expect(result.error).toBeUndefined();
    expect(result.copy?.body).toContain('<a>the guide</a>');
  });

  it('takes the link rule from the stored brief, not the requested stage: a newsletter asked for with no stage keeps its note links', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(issue));
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(newsletterBrief('Guide is out: https://acme.example/blog/guide/.')));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy?.body).toContain('<a href="https://acme.example/blog/guide/">the guide</a>');
    expect(result.copy?.body).toContain('<a>Meet them</a>');
  });

  it('keeps the host rule for a brief that is read and is not a newsletter, whatever stage is named', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(issue));
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(
        storedBrief({ delivery_type: 'email', stage: 'Final Countdown', event_details: { name: 'E', sourceText: 'https://acme.example/blog/guide/' } })
      )
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', 'Newsletter');

    // The notes do not vouch for an event email: the brand's link loses its href under the host rule.
    expect(result.copy?.body).toContain('<a>the guide</a>');
  });
});

describe('CampaignServiceClient.newsletterNoteLinks', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
  });

  it("returns the addresses in a newsletter brief's notes", async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(
        storedBrief({
          delivery_type: 'newsletter',
          stage: 'Newsletter',
          event_details: { name: 'N', sourceText: 'A: https://acme.example/a, B: https://acme.example/b.' },
        })
      )
    );

    await expect(new CampaignServiceClient().newsletterNoteLinks(req, 'tlf', 'b-1')).resolves.toEqual(['https://acme.example/a', 'https://acme.example/b']);
  });

  it('answers null for a brief that is not a newsletter, so its body keeps the host rule', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(storedBrief({ delivery_type: 'email', stage: 'Final Countdown', event_details: { name: 'E', sourceText: 'https://acme.example/a' } }))
    );

    await expect(new CampaignServiceClient().newsletterNoteLinks(req, 'tlf', 'b-1')).resolves.toBeNull();
  });

  it('vouches for nothing when the read fails: a brief that may be a newsletter must not fall back to the looser host rule', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('upstream timed out', 503, 'UNAVAILABLE'));

    await expect(new CampaignServiceClient().newsletterNoteLinks(req, 'tlf', 'b-1')).resolves.toEqual([]);
  });

  it('says whether the stored brief was read as a newsletter, and that a failed read was not', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(storedBrief({ delivery_type: 'newsletter', stage: 'Newsletter', event_details: { name: 'N', sourceText: 'https://acme.example/a' } }))
    );
    await expect(new CampaignServiceClient().newsletterBriefNoteLinks(req, 'tlf', 'b-1')).resolves.toEqual({
      links: ['https://acme.example/a'],
      newsletter: true,
      unconfirmed: false,
    });

    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(storedBrief({ delivery_type: 'email', stage: 'Final Countdown', event_details: { name: 'E', sourceText: 'https://acme.example/a' } }))
    );
    await expect(new CampaignServiceClient().newsletterBriefNoteLinks(req, 'tlf', 'b-1')).resolves.toBeNull();

    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('upstream timed out', 503, 'UNAVAILABLE'));
    await expect(new CampaignServiceClient().newsletterBriefNoteLinks(req, 'tlf', 'b-1')).resolves.toEqual({ links: [], newsletter: false, unconfirmed: true });

    // A brief that is not found is unconfirmed too: it may be a newsletter's the deployment cannot see.
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody: { name: 'not_found', message: 'brief not found' } })
    );
    await expect(new CampaignServiceClient().newsletterBriefNoteLinks(req, 'tlf', 'b-1')).resolves.toEqual({ links: [], newsletter: false, unconfirmed: true });
  });
});

describe('CampaignServiceClient.generateEmailCopy', () => {
  // Upstream's real wire shape (LFXV2-2775): `sections`, not `body`/`cta`.
  const copy = {
    subject: 'Join us in Nairobi',
    preheader: 'Two days of MCP',
    sections: [
      { type: 'rich_text', html: '<p>Hello</p>' },
      { type: 'button', text: 'Register', url: 'https://example.com' },
    ],
  };

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    isServerFeatureEnabled.mockReturnValue(true);
  });

  /**
   * The flat-field fallback exists for the OLDER response shape, which had `body`/`cta`/`ctaUrl`
   * instead of `sections`. It used to be chosen per field -- `cta || legacy.cta` -- which mixed
   * the two shapes: an empty value in a sections response is an ANSWER, not a gap, and refilling
   * it from a leftover flat field overrode the operator.
   */
  it('vouches only for the FIRST button, matching what the adapter forwards', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 'S',
        preheader: 'P',
        sections: [
          { type: 'rich_text', html: '<p><a href="https://events.linuxfoundation.org/x">ok</a> <a href="https://second.example/p">no</a></p>' },
          { type: 'button', text: 'Register', url: 'https://events.linuxfoundation.org/kubecon' },
          // A second button's url is discarded by the adapter (`sections.find`), so it must not
          // whitelist its host -- that would leave a clickable unvouched link in the preview.
          { type: 'button', text: 'Other', url: 'https://second.example/p' },
        ],
      })
    );

    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(storedBrief({ delivery_type: 'email', stage: 'Final Countdown', event_details: { name: 'E' } }))
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy?.body).toContain('href="https://events.linuxfoundation.org/x"');
    expect(result.copy?.body).not.toContain('second.example');
  });

  /**
   * #3306. This first pass has only the brief id, so it cannot tell an event page's own link from an
   * invented one. It keeps any link on an LF-owned domain (and the button's host), because a stripped
   * href cannot be restored by the narrower passes after it, and strips every other host.
   */
  it('keeps an LF-owned secondary link even with no button, and strips an off-host one', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 'S',
        preheader: 'P',
        sections: [
          {
            type: 'rich_text',
            html: '<p style="color: #0f172a; position: absolute"><a href="https://events.linuxfoundation.org/kubecon/cfp">CFP</a> <a href="https://evil.example/cfp">fake</a></p>',
          },
        ],
      })
    );

    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse(storedBrief({ delivery_type: 'email', stage: 'Final Countdown', event_details: { name: 'E' } }))
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy?.body).toContain('href="https://events.linuxfoundation.org/kubecon/cfp"');
    expect(result.copy?.body).not.toContain('evil.example');
    expect(result.copy?.body).toContain('fake');
    // The safe inline style survives this pass too; the unsafe declaration does not.
    expect(result.copy?.body).toContain('style="color:#0f172a"');
  });

  it('does not refill an empty sections field from a leftover flat field', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 'S',
        preheader: 'P',
        // A button with no destination: deliberate, and the flat `ctaUrl` beside it is leftover.
        sections: [
          { type: 'rich_text', html: '<p>Hello</p>' },
          { type: 'button', text: 'Register', url: '' },
        ],
        cta: 'Leftover CTA',
        ctaUrl: 'https://leftover.example.com',
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy?.ctaUrl).toBe('');
    expect(result.copy?.ctaUrl).not.toBe('https://leftover.example.com');
  });

  it('refuses a flat response to a STAGE-AWARE request', async () => {
    // campaign-service's api-catalog: "the legacy repackaging is applied only on this no-stage
    // path -- a stage-aware request whose model output regresses to the flat shape is REFUSED
    // rather than silently converted." Accepting it returned copy written without the stage the
    // caller asked for, under a 200. It now falls through to the controlled empty-body error.
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ subject: 'S', preheader: 'P', body: '<p>Legacy body</p>', cta: 'Register', ctaUrl: 'https://example.com' })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', 'Post-Event');

    expect(result.copy).toBeUndefined();
    expect(result.error).toContain('no usable content');
  });

  it('does not treat a PRESENT-but-empty sections array as the legacy shape', async () => {
    // `sections: []` is an ANSWER, not an absent field. `sections.length === 0` could not tell
    // the two apart, so stale flat `body`/`cta` fields resurrected over a valid empty response.
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ subject: 'S', preheader: 'P', sections: [], body: '<p>Stale body</p>', cta: 'Stale', ctaUrl: 'https://stale.example' })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy).toBeUndefined();
    expect(result.error).toContain('no usable content');
  });

  it('still uses the flat fields when sections is absent entirely', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ subject: 'S', preheader: 'P', body: '<p>Legacy body</p>', cta: 'Register', ctaUrl: 'https://example.com' })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // The control for the case above: narrowing the fallback to the legacy SHAPE must not break
    // the shape it exists for.
    expect(result.copy?.body).toContain('Legacy body');
    expect(result.copy?.ctaUrl).toBe('https://example.com');
  });

  it('sends the stage as a QUERY param, not a body', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(copy));

    await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', 'Post-Event');

    // `proxyRequestWithResponse(req, service, path, method, query, data)` -- query is 5th, data
    // 6th, and BOTH are optional and loosely typed, so a swap is silent. Upstream reads `stage`
    // off the query string; sent as a body it would be ignored and the caller would get
    // default-stage copy while believing it asked for another.
    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[4]).toEqual({ stage: 'Post-Event' });
    expect(call[5]).toBeUndefined();
  });

  it('sends the variant alongside the stage, both as QUERY params', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(copy));

    await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', 'Post-Event', 'urgency-fomo');

    // Asserted at THIS boundary because every layer above mocks the client: the controller and
    // component tests would all pass with `variant` dropped here, and the only symptom upstream
    // is default copy -- variant A's arm and variant B's arm become identical and the A/B test
    // compares a draft against itself.
    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[4]).toEqual({ stage: 'Post-Event', variant: 'urgency-fomo' });
    expect(call[5]).toBeUndefined();
  });

  it('sends the variant with no stage when only a variant is named', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(copy));

    await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1', undefined, 'urgency-fomo');

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[4]).toEqual({ variant: 'urgency-fomo' });
  });

  it('sends no stage param at all when the caller names none', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(copy));

    await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // Absence is meaningful upstream: no stage resolves to the default. Sending an empty string
    // would fail its enum instead.
    expect(proxyRequestWithResponse.mock.calls[0][4]).toBeUndefined();
  });

  it('answers enabled:false without calling upstream when the flag is off', async () => {
    isServerFeatureEnabled.mockReturnValue(false);

    await expect(new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1')).resolves.toEqual({ enabled: false });
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('returns the generated copy, folding sections back into body/cta', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(copy));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy?.subject).toBe('Join us in Nairobi');
    // The button section rides along as `cta`, NOT as an anchor baked into `body` — embedding it
    // in both rendered the CTA twice, once inline and once as the native button.
    expect(result.copy?.body).toBe('<p>Hello</p>');
    expect(result.copy?.cta).toBe('Register');
  });

  it('keeps the button section out of body entirely, so its text can never reach the innerHTML sink', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        sections: [
          { type: 'rich_text', html: '<p>Hello</p>' },
          { type: 'button', text: '<script>alert(1)</script>', url: 'javascript:alert(1)' },
        ],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // `body` is the only field rendered through `[innerHTML]`, so the button section must not
    // reach it. That part is unchanged.
    expect(result.copy?.body).toBe('<p>Hello</p>');

    // The label IS sanitized now, and the original reasoning here -- "neither sink is an HTML
    // sink, so carry it unmodified" -- was right about XSS and wrong about the threat that
    // matters for display text. Angular interpolation and the controller's `buttonText` both
    // escape markup, so `<script>` could never execute; but a BIDI override needs no markup and
    // no sink to exploit. It renders the label as something other than what it contains, in a
    // SENT EMAIL, where escaping does not help.
    //
    // So the angle brackets go too -- not because they are dangerous here, but because a button
    // label is short human text ("Register now") where they have no legitimate use, and keeping
    // the shared sanitizer whole is worth more than preserving them on one path.
    expect(result.copy?.cta).toBe('scriptalert(1)/script');
    expect(result.copy?.cta).not.toContain('<');
  });

  it('strips a BIDI override from the button label, which escaping cannot defend against', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        sections: [
          { type: 'rich_text', html: '<p>Hello</p>' },
          { type: 'button', text: 'Register \u202Eeman ruoy\u202C now', url: 'https://x.example/r' },
        ],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // U+202E alone visually REVERSES everything after it, so a label can render as text it does
    // not contain. It reaches a sent email, where no downstream escaping applies.
    expect(result.copy?.cta).not.toContain('\u202E');
    expect(result.copy?.cta).not.toContain('\u202C');
    expect(result.copy?.cta).toContain('Register');
  });

  it('strips a remote image from a rich_text section before it reaches body', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        sections: [{ type: 'rich_text', html: '<p>Join us</p><img src="https://evil.test/probe.png">' }],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // `body` is rendered through `[innerHTML]`. Angular keeps a plain `<img src>` -- it is not
    // an XSS risk -- so the fetch it triggers has to be stopped here, and campaign-service's
    // /email-copy path applies no sanitizer of its own.
    expect(result.copy?.body).not.toContain('<img');
    expect(result.copy?.body).not.toContain('evil.test');
    expect(result.copy?.body).toContain('Join us');
  });

  it('sanitizes the subject and preheader, not only the CTA', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 'Save\u202Eyour seat',
        preheader: 'Join\u202Eus',
        sections: [{ type: 'rich_text', html: '<p>Body</p>' }],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // Same sink as `cta`: model-authored display text rendered in a sent email. A BIDI override
    // in a subject line renders as something other than what it contains, and the subject is the
    // first thing a recipient reads.
    expect(result.copy?.subject).not.toContain('\u202E');
    expect(result.copy?.subject).toContain('your seat');
    expect(result.copy?.preheader).not.toContain('\u202E');
    expect(result.copy?.preheader).toContain('us');
  });

  it('refuses a generation whose body is EMPTY after sanitization', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        // Only resource-loading markup and no copy: this strips to ''.
        sections: [{ type: 'rich_text', html: '<img src="https://evil.test/probe.png">' }],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // Returning it as a SUCCESS with an empty body is the failure mode: downstream reads '' as
    // "blank this field", so a staged draft would lose the body it was meant to set. An error
    // the operator can retry is the honest answer.
    expect(result.error).toBeTruthy();
    expect(result.copy).toBeUndefined();
  });

  it.each([
    ['wrapped in a paragraph', '<p><img src="https://evil.test/probe.png"></p>'],
    ['wrapped in a div', '<div><img src="https://evil.test/probe.png"></div>'],
    ['a lone line break', '<p><br></p>'],
    ['a non-breaking space', '<p>&nbsp;</p>'],
    // Invisible Unicode: `stripHtml` removes tags and JS-whitespace, not format characters, so
    // each of these read as non-empty until the guard asked by Unicode category instead.
    ['a zero-width space', '<p>\u200B</p>'],
    ['a soft hyphen', '<p>\u00AD</p>'],
    ['a word joiner', '<p>\u2060</p>'],
    ['a BIDI mark', '<p>\u200E</p>'],
  ])('refuses a body that is visually empty: %s', async (_label, html) => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ subject: 's', preheader: 'p', sections: [{ type: 'rich_text', html }] }));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // A string-length check passes all four: `<p><img ...></p>` sanitizes to `<p></p>`, which is
    // non-empty as a string and empty to a reader. The guard has to judge rendered TEXT.
    expect(result.error).toBeTruthy();
    expect(result.copy).toBeUndefined();
  });

  it('keeps a LEGACY flat response working instead of refusing it', async () => {
    // A response with no `sections` is the pre-LFXV2-2775 flat shape. The wire type declares
    // sections-only, but that is an assertion about the wire rather than a guarantee from it --
    // and the empty-body guard turns "no sections" into a hard error, so this path would be
    // REFUSED where it previously passed through.
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        body: '<p>Legacy body</p><img src="https://evil.test/probe.png">',
        cta: 'Register\u202Eevil',
        ctaUrl: 'https://events.linuxfoundation.org/register/',
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.error).toBeFalsy();
    expect(result.copy?.body).toContain('Legacy body');
    // The fallback is not a way around the sanitizers: the same strip and display-text rules
    // apply to the flat fields.
    expect(result.copy?.body).not.toContain('evil.test');
    expect(result.copy?.cta).not.toContain('\u202E');
    expect(result.copy?.ctaUrl).toBe('https://events.linuxfoundation.org/register/');
  });

  it('accepts a body whose only content is inside a wrapper', async () => {
    // The negative half: judging on text must not refuse real copy that happens to be nested.
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ subject: 's', preheader: 'p', sections: [{ type: 'rich_text', html: '<ul><li>Item</li></ul>' }] })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.error).toBeFalsy();
    expect(result.copy?.body).toContain('Item');
  });

  it('strips a BIDI override from the URL-less button label rendered into body', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        sections: [
          { type: 'rich_text', html: '<p>Hello</p>' },
          // No url: the documented CFP / Feedback / See-You-There case, where the label is kept
          // INLINE in body rather than riding on cta. It is the same generator-supplied text, so
          // sanitizing only `cta` left this branch open -- escapeHtml encodes markup and does
          // nothing to a BIDI override.
          { type: 'button', text: 'Submit \u202Elasoporp ruoy\u202C now' },
        ],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.copy?.body).not.toContain('\u202E');
    expect(result.copy?.body).not.toContain('\u202C');
    expect(result.copy?.body).toContain('Submit');
  });

  it('keeps a URL-less button label in the body, so the CTA does not vanish', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        sections: [
          { type: 'rich_text', html: '<p>Speak with us</p>' },
          { type: 'button', text: '<b>Submit</b> Your Proposal' },
        ],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // CFP Launch: the generator omits `url` because registration is the wrong destination, and
    // the UI correctly withholds a native button with no destination. Filtering the section out
    // as well made the call to action disappear from the email entirely -- the label IS the
    // content; only the link is missing.
    expect(result.copy?.body).toContain('Submit');
    // `body` is rendered through [innerHTML] and lands in a rich-text widget, so model output
    // must not become markup. The PROPERTY is asserted rather than the mechanism: this used to
    // expect `&lt;b&gt;` specifically, which pinned "escapeHtml ran" rather than "no live markup
    // survives" -- and it broke the moment sanitizeDisplayText began stripping the angle
    // brackets before escapeHtml saw them, even though the guarantee got STRONGER. The label is
    // now defended twice: the brackets are removed, and anything left is escaped.
    expect(result.copy?.body).not.toContain('<b>');
    expect(result.copy?.body).not.toContain('</b>');
    // The MARKUP SHAPE is pinned too -- asserting only "no live markup survives" left this
    // wrapper with no coverage at all. `<div><strong>` is exactly what the wire carries: the
    // sanitizer allows no class attribute, so emitting one here would be markup that never
    // arrives.
    expect(result.copy?.body).toContain('<div><strong>');
    expect(result.copy?.body).not.toContain('class=');
    expect(result.copy?.body).toContain('</strong></div>');
    // Still no destination, so no native button.
    expect(result.copy?.ctaUrl).toBe('');
  });

  it('renders a divider as <hr /> rather than dropping it', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({
        subject: 's',
        preheader: 'p',
        sections: [{ type: 'rich_text', html: '<p>First</p>' }, { type: 'divider' }, { type: 'rich_text', html: '<p>Second</p>' }],
      })
    );

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // A divider carries no content of its own ("divider (no other fields)" upstream), so the
    // only thing dropping it loses is its POSITION -- which is the entire point of a divider.
    // `body` is rendered with innerHTML here and lands in a rich-text widget upstream, so the
    // `<hr />` survives both.
    expect(result.copy?.body).toBe('<p>First</p><hr /><p>Second</p>');
    expect(result.copy?.cta).toBe('');
  });

  it('treats a response with no subject as a failure', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ ...copy, subject: '' }));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    // Staging would otherwise apply an empty subject over the template's own.
    expect(result.error).toBeTruthy();
    expect(result.copy).toBeUndefined();
  });

  it('reports an error result rather than throwing when upstream fails', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new Error('boom'));

    const result = await new CampaignServiceClient().generateEmailCopy(req, 'tlf', 'b-1');

    expect(result.enabled).toBe(true);
    expect(result.error).toBeTruthy();
  });
});

describe('CampaignServiceClient.searchHubSpotEmails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends the query as a query PARAM, not a body', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: [] } });

    await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', 'kubecon');

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/connection-hubspot/emails');
    expect(call[3]).toBe('GET');
    expect(call[4]).toEqual({ q: 'kubecon' });
  });

  it('omits the query entirely when it is empty, rather than sending q=""', async () => {
    // An empty `q` is not the same request as no `q`: the service treats absent as "list the most
    // recent", which is the useful default before a user knows what to search for.
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: [] } });

    await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    const call = proxyRequestWithResponse.mock.calls[0];
    // Both positions, because the failure this guards against is the param moving rather than
    // vanishing: `undefined` fifth with `{ q: '' }` sixth would send it as a discarded body.
    expect(call[4]).toBeUndefined();
    expect(call[5]).toBeUndefined();
  });

  it('sends a brand scope as repeated match params, never with q, and with the long search budget', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: [] } });

    await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '', ['kubecon', 'cloudnativecon']);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[4]).toEqual({ match: ['kubecon', 'cloudnativecon'] });
    expect(call[5]).toBeUndefined();
    expect(call[7]).toEqual({ timeoutMs: 45_000 });
  });

  it('never flags a scoped listing as the capped first screen, however long it is', async () => {
    const emails = Array.from({ length: 500 }, (_, i) => ({ id: String(i + 1), name: `KubeCon ${i}` }));
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails } });

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '', ['kubecon']);

    expect(result.possiblyTruncated).toBe(false);
  });

  it('maps the wire shape onto the shared interface', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({
      data: { emails: [{ id: '112233', name: 'KubeCon promo', subject: 'Join us', state: 'PUBLISHED', updated_at: '2026-08-01T00:00:00Z' }] },
    });

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    expect(result.enabled).toBe(true);
    // snake_case on the wire, camelCase in the app.
    expect(result.emails[0]).toEqual({
      id: '112233',
      name: 'KubeCon promo',
      subject: 'Join us',
      state: 'PUBLISHED',
      updatedAt: '2026-08-01T00:00:00Z',
    });
  });

  it('reports a project with no HubSpot connection as disabled, not as an error', async () => {
    // The steady state everywhere the channel is not set up. Rendering it as a failure would put
    // an error in front of every project that has simply not connected HubSpot yet.
    // campaign-service's OWN typed not-found: "no HubSpot connection configured for this
    // project". The body is what distinguishes it from a gateway 404 — see the test below.
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody: { code: '404', message: 'no HubSpot connection configured for this project' } })
    );

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    expect(result).toEqual({ enabled: false, emails: [], error: null, possiblyTruncated: false });
  });

  it('refuses a missing project rather than requesting an empty path segment', async () => {
    // `/projects//connection-hubspot/emails` is a DIFFERENT route that 404s at the gateway, and a
    // gateway 404 is not the service saying "no such project".
    const result = await new CampaignServiceClient().searchHubSpotEmails(req, '', 'kubecon');

    expect(result.enabled).toBe(true);
    expect(result.error).toBeTruthy();
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('treats a BARE 404 as a failure, not as an unconfigured channel', async () => {
    // A gateway 404 is not the service's 404. An empty path segment, a routing change or an
    // ingress miss all produce one, and reporting those as "no connection" would tell the user to
    // connect something already connected while hiding a real outage. campaign-service's own
    // not-found carries a typed body; this one does not.
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('not found', 404, 'NOT_FOUND', { errorBody: { nope: true } }));

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    expect(result.enabled).toBe(true);
    expect(result.error).toBeTruthy();
  });

  it('flags a capped first screen so a picker cannot present it as the whole portal', async () => {
    // The wire cannot express this: campaign-service returns no pagination field, so a capped 500
    // and a complete 500 are the same bytes. Only an EMPTY query is capped.
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: Array.from({ length: 500 }, (_, i) => ({ id: String(i) })) } });

    const capped = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');
    expect(capped.possiblyTruncated).toBe(true);

    // A FILTERED search is exempt from the 500-row cap and is COMPLETE-OR-ERROR within its
    // 200-page bound — it either matched across every page or it failed, never a partial list. So
    // it is never truncated, and flagging it would tell the user to narrow a search that already
    // returned everything matching. (Not "unbounded": the walk does stop, it just fails loudly
    // rather than answering with a subset.)
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: Array.from({ length: 500 }, (_, i) => ({ id: String(i) })) } });
    const filtered = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', 'kubecon');
    expect(filtered.possiblyTruncated).toBe(false);
  });

  /**
   * Truncation is a property of what campaign-service SENT, not of what survived our id filter.
   *
   * A genuinely capped 500 carrying one id-less row filters to 499 rows, and a post-filter
   * comparison (`499 >= 500`) reports a truncated listing as complete — the precise falsehood the
   * flag exists to prevent, and the case that makes it worth reading the wire count.
   */
  /**
   * A 200 with no `emails` ARRAY is malformed, not an empty portal — and reporting it as
   * `enabled: true` with zero templates is indistinguishable from a portal that genuinely has
   * none. That false absence is the exact failure this whole search is built to avoid.
   *
   * campaign-service draws the same line one layer up: `SearchEmails` treats a nil results array
   * as a decode error, because a genuinely empty portal returns `[]` rather than nothing.
   */
  it('reports a 2xx with no emails array as a failure, not as an empty portal', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ data: {} });

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    expect(result.enabled).toBe(true);
    expect(result.emails).toEqual([]);
    // The error is what separates it from a genuinely empty portal, which returns a null error.
    expect(result.error).toBeTruthy();
  });

  it('flags a capped screen even when a row is dropped for having no id', async () => {
    const wire = Array.from({ length: 500 }, (_, i) => ({ id: String(i) }));
    wire[0] = { id: '' } as (typeof wire)[number];
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: wire } });

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    expect(result.emails).toHaveLength(499);
    expect(result.possiblyTruncated).toBe(true);
  });

  it('drops a row with no id rather than offering an unselectable template', async () => {
    // `id` is what `hubspotConfig.sourceEmailId` takes, and that field is required — so a row
    // without one is a choice the user cannot make. Rendering it would offer a template that
    // fails on submit.
    proxyRequestWithResponse.mockResolvedValueOnce({ data: { emails: [{ name: 'No id here' }, { id: '99', name: 'Real' }] } });

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    expect(result.emails).toHaveLength(1);
    expect(result.emails[0].id).toBe('99');
  });

  it('reports an upstream failure without claiming the channel is unconfigured', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('boom', 503, 'UNAVAILABLE', {}));

    const result = await new CampaignServiceClient().searchHubSpotEmails(req, 'tlf', '');

    // `enabled` stays true: HubSpot IS connected, the read just failed. Reporting `false` would
    // tell the user to connect something they already connected.
    expect(result.enabled).toBe(true);
    expect(result.emails).toEqual([]);
    expect(result.error).toBeTruthy();
  });
});

/**
 * The controller's own spec mocks this whole client, so nothing there can catch a regression in
 * what actually goes on the wire. These tests are the only place the argument POSITIONS, the enum
 * casing and the If-Match header are checked against `proxyRequestWithResponse`'s real signature.
 */
describe('CampaignServiceClient.toggleCampaignStatus', () => {
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', status: 'PAUSED' as const, etag: '3' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the nested campaign path with the status as the BODY, not a query', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'paused' }));

    await new CampaignServiceClient().toggleCampaignStatus(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/status');
    expect(call[3]).toBe('PATCH');
    // Both positions asserted, because the failure mode is the body SHIFTING rather than
    // vanishing: `{ status }` in the fifth slot is sent as a query string with no body at all and
    // no type error, and upstream then reports a missing required `status`.
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ status: 'paused' });
  });

  // Upstream declares Enum("active", "paused"); the shared client type is uppercase. A mismatch is
  // a 400 from the design's own decoder, not a dispatch that quietly does nothing.
  it.each([
    ['PAUSED', 'paused'],
    ['ACTIVE', 'active'],
  ])('lowercases %s to %s on the wire', async (input, wire) => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1' }));

    await new CampaignServiceClient().toggleCampaignStatus(req, { ...args, status: input as 'ACTIVE' | 'PAUSED' });

    expect(proxyRequestWithResponse.mock.calls[0][5]).toEqual({ status: wire });
  });

  // Upstream answers a missing If-Match with 428, so sending it is not optional hardening.
  it('sends the etag as If-Match', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1' }));

    await new CampaignServiceClient().toggleCampaignStatus(req, args);

    expect(proxyRequestWithResponse.mock.calls[0][6]).toEqual({ 'If-Match': '3' });
  });

  it('encodes every path segment so an id cannot escape its position', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'x' }));

    await new CampaignServiceClient().toggleCampaignStatus(req, { ...args, projectSlug: 'a/b', briefId: 'c d', campaignId: 'e?f' });

    expect(proxyRequestWithResponse.mock.calls[0][2]).toBe('/projects/a%2Fb/briefs/c%20d/campaigns/e%3Ff/status');
  });

  it('returns the campaign row the service answered with', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'paused', version: 4, etag: '4' }));

    const result = await new CampaignServiceClient().toggleCampaignStatus(req, args);

    expect(result).toEqual({ id: 'c-1', status: 'paused', version: 4, etag: '4' });
  });
});

describe('CampaignServiceClient.toggleCampaignStatus etag propagation', () => {
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', status: 'PAUSED' as const, etag: '3' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Pause-then-resume is the interaction this feature exists for, and the second call needs a
  // FRESH validator: after a successful toggle the caller's etag is stale, and a stale If-Match is
  // answered upstream with 412. The header is what the response contract guarantees — `etag` is
  // not in the upstream `Campaign` type's Required list, so the body may carry none.
  it('carries the ETag header forward so a follow-up toggle has a fresh validator', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'paused', version: 4 }, { etag: '4' }));

    const result = await new CampaignServiceClient().toggleCampaignStatus(req, args);

    expect(result.etag).toBe('4');
  });

  it('prefers the header over a body etag when both are present', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', etag: 'stale' }, { etag: '9' }));

    const result = await new CampaignServiceClient().toggleCampaignStatus(req, args);

    expect(result.etag).toBe('9');
  });

  it('falls back to the body etag when the response carried no header', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', etag: '7' }));

    const result = await new CampaignServiceClient().toggleCampaignStatus(req, args);

    expect(result.etag).toBe('7');
  });
});

/**
 * The budget write is the toggle's sibling, so these pin the same wire facts (path, argument
 * positions, If-Match, header ETag) plus the one thing the toggle does not have: which failures
 * keep upstream's message and which are rewritten as unconfirmed.
 */
describe('CampaignServiceClient.updateCampaignBudget', () => {
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', budget: 2500.5, budgetType: 'daily' as const, etag: '"3"' };

  /** A campaign-service answer: its own Goa envelope, whose `code` is the status as a string. */
  function upstreamError(status: number, message: string): MicroserviceError {
    return new MicroserviceError(message, status, 'UPSTREAM', { errorBody: { code: String(status), message } });
  }

  async function failureFor(error: unknown): Promise<MicroserviceError> {
    proxyRequestWithResponse.mockRejectedValueOnce(error);
    const caught = await new CampaignServiceClient().updateCampaignBudget(req, args).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MicroserviceError);
    return caught as MicroserviceError;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the nested budget path with the amount and pacing as the BODY', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'active', version: 4 }, { etag: '"4"' }));

    await new CampaignServiceClient().updateCampaignBudget(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[1]).toBe('LFX_V2_CAMPAIGN_SERVICE');
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/budget');
    expect(call[3]).toBe('PATCH');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ budget: 2500.5, budget_type: 'daily' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
  });

  // The amount is in the ad account's own currency, so any rounding or conversion here would
  // write a different figure than the operator typed.
  it('sends the amount exactly as given, without rounding', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1' }));

    await new CampaignServiceClient().updateCampaignBudget(req, { ...args, budget: 0.000001, budgetType: 'lifetime' });

    expect(proxyRequestWithResponse.mock.calls[0][5]).toEqual({ budget: 0.000001, budget_type: 'lifetime' });
  });

  it('encodes every path segment so an id cannot escape its position', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'x' }));

    await new CampaignServiceClient().updateCampaignBudget(req, { ...args, projectSlug: 'a/b', briefId: 'c d', campaignId: 'e?f' });

    expect(proxyRequestWithResponse.mock.calls[0][2]).toBe('/projects/a%2Fb/briefs/c%20d/campaigns/e%3Ff/budget');
  });

  it('returns the row with the ETag header as its fresh validator', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ id: 'c-1', platform: 'google-ads', status: 'active', version: 4, etag: 'stale' }, { etag: '"4"' })
    );

    const result = await new CampaignServiceClient().updateCampaignBudget(req, args);

    expect(result).toEqual({ id: 'c-1', platform: 'google-ads', status: 'active', version: 4, etag: '"4"' });
  });

  it('passes a 400 through with the platform reason upstream gave', async () => {
    const message = 'LinkedIn requires a daily budget of at least 10.00';
    const error = await failureFor(upstreamError(400, message));

    expect(error.statusCode).toBe(400);
    expect(error.toResponse()['error']).toBe(message);
  });

  it('passes a 409 refusal through unchanged', async () => {
    const message = "the campaign's budget is shared with other campaigns; change it in the ad platform";
    const error = await failureFor(upstreamError(409, message));

    expect(error.statusCode).toBe(409);
    expect(error.toResponse()['error']).toBe(message);
  });

  it.each([
    [412, 'ETag mismatch'],
    [428, 'If-Match header required'],
  ])('passes a %s precondition failure through unchanged', async (status, message) => {
    const error = await failureFor(upstreamError(status, message));

    expect(error.statusCode).toBe(status);
    expect(error.toResponse()['error']).toBe(message);
  });

  // campaign-service answers 503 for both outcomes and says which in the message, so an answered
  // 503 must reach the caller in upstream's own words in either case.
  it.each([
    ['unconfirmed', 'the budget change is unconfirmed: it may have been applied. Verify the campaign in Google Ads before retrying'],
    ['definite', 'the budget change could not be applied: Google Ads is unavailable. Nothing was changed'],
  ])("passes campaign-service's own %s 503 message through untouched", async (_kind, message) => {
    const error = await failureFor(upstreamError(503, message));

    expect(error.statusCode).toBe(503);
    expect(error.toResponse()['error']).toBe(message);
  });

  // Nobody answered, so the write may already be on the platform. "Please try again" alone would
  // hide that.
  it('reports a BFF transport failure as unconfirmed, keeping its status and transport marker', async () => {
    const transport = new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
      originalError: new Error('socket hang up'),
      transportFailure: true,
    });

    const error = await failureFor(transport);

    expect(error.statusCode).toBe(503);
    expect(error.toResponse()).toEqual(expect.objectContaining({ error: CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED, code: 'NETWORK_ERROR', transport: true }));
  });

  it('reports a gateway 504 with no campaign-service envelope as unconfirmed', async () => {
    const error = await failureFor(new MicroserviceError('Gateway Timeout', 504, 'GATEWAY_TIMEOUT', { errorBody: { message: 'Gateway Timeout' } }));

    expect(error.statusCode).toBe(504);
    expect(error.toResponse()['error']).toBe(CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED);
  });

  // Each row is built in the exact shape `api-client.service.ts` `executeRequest` throws, so the
  // classification is pinned against what really arrives rather than a hand-simplified error.
  it.each([
    [
      'a BFF timeout',
      new MicroserviceError('Request timeout after 30000ms', 408, 'TIMEOUT', {
        originalError: Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }),
        transportFailure: true,
        operation: 'api_client_timeout',
        service: 'api_client_service',
        path: '/projects/tlf/briefs/b-1/campaigns/c-1/budget',
      }),
      408,
    ],
    [
      'a gateway 503 whose JSON body has a message and no campaign-service code',
      new MicroserviceError('Service Unavailable', 503, 'SERVICE_UNAVAILABLE', {
        operation: 'api_client_request',
        service: 'api_client_service',
        path: '/projects/tlf/briefs/b-1/campaigns/c-1/budget',
        errorBody: { message: 'Service Unavailable' },
      }),
      503,
    ],
    [
      'a 502 carrying an envelope for a different status',
      new MicroserviceError('the budget change could not be applied', 502, 'BAD_GATEWAY', {
        operation: 'api_client_request',
        service: 'api_client_service',
        path: '/projects/tlf/briefs/b-1/campaigns/c-1/budget',
        errorBody: { code: '503', message: 'the budget change could not be applied' },
      }),
      502,
    ],
  ])('reports %s as unconfirmed, keeping its status', async (_label, thrown, status) => {
    const error = await failureFor(thrown);

    expect(error.statusCode).toBe(status);
    expect(error.code).toBe(thrown.code);
    expect(error.toResponse()['error']).toBe(CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED);
  });

  it.each([
    [
      'an answered 500 in the campaign-service envelope',
      new MicroserviceError('internal error', 500, 'INTERNAL_ERROR', {
        operation: 'api_client_request',
        service: 'api_client_service',
        path: '/projects/tlf/briefs/b-1/campaigns/c-1/budget',
        errorBody: { code: '500', message: 'internal error' },
      }),
    ],
    [
      'a 4xx whose error body could not be read',
      new MicroserviceError('Conflict', 409, 'CONFLICT', {
        operation: 'api_client_request',
        service: 'api_client_service',
        path: '/projects/tlf/briefs/b-1/campaigns/c-1/budget',
        originalError: new Error('terminated'),
      }),
    ],
  ])('passes %s through unchanged, as a definite failure', async (_label, thrown) => {
    const error = await failureFor(thrown);

    expect(error).toBe(thrown);
    expect(error.toResponse()['error']).not.toBe(CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED);
    expect(error.toResponse()['transport']).toBeUndefined();
  });

  it('leaves a gateway 4xx refusal alone, since it never dispatched', async () => {
    const error = await failureFor(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));

    expect(error.statusCode).toBe(403);
    expect(error.toResponse()['error']).toBe('Forbidden');
  });
});

/** The targeting write follows the bid write's wire pattern, with its own unconfirmed message. */
describe('CampaignServiceClient.updateCampaignTargeting (#7404)', () => {
  const targeting = { include: [{ skills: ['urn:li:skill:17'] }] };
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', targeting, geoTargets: ['urn:li:geo:103644278'], etag: '"3"' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the targeting path with the targeting and geo_targets as the BODY and the etag as If-Match, and returns the fresh ETag', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'active', version: 4, etag: 'stale' }, { etag: '"4"' }));

    const result = await new CampaignServiceClient().updateCampaignTargeting(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/targeting');
    expect(call[3]).toBe('PATCH');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ targeting, geo_targets: ['urn:li:geo:103644278'] });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
    expect(result.etag).toBe('"4"');
  });

  it('reports a transport failure as an unconfirmed TARGETING change', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
        originalError: new Error('socket hang up'),
        transportFailure: true,
      })
    );

    const caught = (await new CampaignServiceClient().updateCampaignTargeting(req, args).catch((e: unknown) => e)) as MicroserviceError;

    expect(caught.toResponse()['error']).toBe(LINKEDIN_TARGETING_UPDATE_OUTCOME_UNCONFIRMED);
  });
});

describe('CampaignServiceClient.updateRedditCampaignTargeting (#7525)', () => {
  const redditTargeting = { communities: ['kubernetes'], interests: [] };
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', redditTargeting, etag: '"3"' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the targeting path with reddit_targeting as the BODY and the etag as If-Match, and returns the fresh ETag', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'active', version: 4, etag: 'stale' }, { etag: '"4"' }));

    const result = await new CampaignServiceClient().updateRedditCampaignTargeting(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/targeting');
    expect(call[3]).toBe('PATCH');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ reddit_targeting: redditTargeting });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
    expect(result.etag).toBe('"4"');
  });

  it('reports a transport failure as an unconfirmed Reddit targeting change', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
        originalError: new Error('socket hang up'),
        transportFailure: true,
      })
    );

    const caught = (await new CampaignServiceClient().updateRedditCampaignTargeting(req, args).catch((e: unknown) => e)) as MicroserviceError;

    expect(caught.toResponse()['error']).toBe(REDDIT_TARGETING_UPDATE_OUTCOME_UNCONFIRMED);
  });
});

/** The read the targeting panel opens on (#7505): the update's path, GET, no body, the ETag off the header. */
describe('CampaignServiceClient.getCampaignTargeting (#7505)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GETs the targeting path and prefers the ETag header to the body', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ campaign_id: 'c-1', version: 4, etag: 'stale', editable: false }, { etag: '"4"' }));

    const result = await new CampaignServiceClient().getCampaignTargeting(req, { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1' });

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/targeting');
    expect(call[3]).toBe('GET');
    expect(call[5]).toBeUndefined();
    expect(result).toEqual({ campaign_id: 'c-1', version: 4, etag: '"4"', editable: false });
  });
});

/** The LinkedIn end-date write (#7462): the bid write's wire facts, with its own path, body and unconfirmed message. */
describe('CampaignServiceClient.updateCampaignSchedule', () => {
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', endDate: '2027-03-31', etag: '"3"' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the schedule path with end_date as the BODY, the etag as If-Match, and keeps the fresh ETag', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', platform: 'linkedin-ads', status: 'active', version: 4 }, { etag: '"4"' }));

    const result = await new CampaignServiceClient().updateCampaignSchedule(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/schedule');
    expect(call[3]).toBe('PATCH');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ end_date: '2027-03-31' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
    expect(result.etag).toBe('"4"');
  });

  it('sends start_date beside end_date for a Google Ads start change (#7548)', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', platform: 'google-ads', status: 'active', version: 4 }, { etag: '"4"' }));

    await new CampaignServiceClient().updateCampaignSchedule(req, { ...args, platform: 'google-ads', startDate: '2027-03-01' });

    expect(proxyRequestWithResponse.mock.calls[0][5]).toEqual({ end_date: '2027-03-31', start_date: '2027-03-01' });
  });

  it("passes campaign-service's 400 through, and reports an unanswered failure as an unconfirmed END-DATE change", async () => {
    const gate =
      'the requested end date is not accepted: LinkedIn end-date updates are disabled on this deployment (LINKEDIN_ADS_SCHEDULE_UPDATE_ENABLED is not "true")';
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError(gate, 400, 'UPSTREAM', { errorBody: { code: '400', message: gate } }));
    const refused = (await new CampaignServiceClient().updateCampaignSchedule(req, args).catch((e: unknown) => e)) as MicroserviceError;
    expect(refused.toResponse()['error']).toBe(gate);

    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
        originalError: new Error('socket hang up'),
        transportFailure: true,
      })
    );
    const lost = (await new CampaignServiceClient().updateCampaignSchedule(req, args).catch((e: unknown) => e)) as MicroserviceError;
    expect(lost.toResponse()['error']).toBe(LINKEDIN_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED);
  });

  it("reports an unanswered Reddit change in Reddit's words (#7515), and does not send the platform", async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(
      new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
        originalError: new Error('socket hang up'),
        transportFailure: true,
      })
    );
    const lost = (await new CampaignServiceClient()
      .updateCampaignSchedule(req, { ...args, platform: 'reddit-ads' })
      .catch((e: unknown) => e)) as MicroserviceError;
    expect(lost.toResponse()['error']).toBe(REDDIT_SCHEDULE_UPDATE_OUTCOME_UNCONFIRMED);
    expect(proxyRequestWithResponse.mock.calls[0][5]).toEqual({ end_date: '2027-03-31' });
  });
});

/**
 * The bid write is the budget write's sibling: the same wire facts, the same split between
 * upstream's own answers (passed through) and unanswered failures (rewritten as unconfirmed),
 * and its OWN unconfirmed message, so an operator is told to verify the bid, not the budget.
 */
describe('CampaignServiceClient.updateCampaignBid', () => {
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', bid: 2.75, bidType: 'cpc' as const, etag: '"3"' };

  async function failureFor(error: unknown): Promise<MicroserviceError> {
    proxyRequestWithResponse.mockRejectedValueOnce(error);
    const caught = await new CampaignServiceClient().updateCampaignBid(req, args).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MicroserviceError);
    return caught as MicroserviceError;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PATCHes the nested bid path with the bid and its unit as the BODY and the etag as If-Match', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'c-1', status: 'active', version: 4 }, { etag: '"4"' }));

    await new CampaignServiceClient().updateCampaignBid(req, args);

    const call = proxyRequestWithResponse.mock.calls[0];
    expect(call[1]).toBe('LFX_V2_CAMPAIGN_SERVICE');
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/bid');
    expect(call[3]).toBe('PATCH');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({ bid: 2.75, bid_type: 'cpc' });
    expect(call[6]).toEqual({ 'If-Match': '"3"' });
  });

  it('encodes every path segment', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ id: 'x' }));

    await new CampaignServiceClient().updateCampaignBid(req, { ...args, projectSlug: 'a/b', briefId: 'c d', campaignId: 'e?f' });

    expect(proxyRequestWithResponse.mock.calls[0][2]).toBe('/projects/a%2Fb/briefs/c%20d/campaigns/e%3Ff/bid');
  });

  it('returns the row with the ETag header as its fresh validator', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(
      apiResponse({ id: 'c-1', platform: 'microsoft-ads', status: 'active', version: 4, etag: 'stale' }, { etag: '"4"' })
    );

    const result = await new CampaignServiceClient().updateCampaignBid(req, args);

    expect(result).toEqual({ id: 'c-1', platform: 'microsoft-ads', status: 'active', version: 4, etag: '"4"' });
  });

  it.each([
    [400, 'Microsoft Advertising refused the bid: below the minimum of 0.01'],
    [409, 'the campaign bids under an automated strategy; a manual bid would be ignored'],
    [412, 'ETag mismatch'],
    [428, 'If-Match header required'],
    [503, 'the bid change is unconfirmed: verify the bid in the platform before retrying'],
    [503, 'the bid change could not be applied: Microsoft Advertising is unavailable. Nothing was changed'],
  ])("passes campaign-service's own %s through untouched", async (status, message) => {
    const error = await failureFor(new MicroserviceError(message, status, 'UPSTREAM', { errorBody: { code: String(status), message } }));

    expect(error.statusCode).toBe(status);
    expect(error.toResponse()['error']).toBe(message);
  });

  it.each([
    [
      'a BFF transport failure',
      new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
        originalError: new Error('socket hang up'),
        transportFailure: true,
      }),
    ],
    [
      'a BFF timeout',
      new MicroserviceError('Request timeout after 30000ms', 408, 'TIMEOUT', {
        originalError: Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }),
        transportFailure: true,
      }),
    ],
    [
      'a gateway 504 with no campaign-service envelope',
      new MicroserviceError('Gateway Timeout', 504, 'GATEWAY_TIMEOUT', { errorBody: { message: 'Gateway Timeout' } }),
    ],
  ])('reports %s as an unconfirmed BID change, keeping its status and code', async (_label, thrown) => {
    const error = await failureFor(thrown);

    expect(error.statusCode).toBe(thrown.statusCode);
    expect(error.code).toBe(thrown.code);
    expect(error.toResponse()['error']).toBe(CAMPAIGN_BID_OUTCOME_UNCONFIRMED);
    expect(error.toResponse()['error']).not.toBe(CAMPAIGN_BUDGET_OUTCOME_UNCONFIRMED);
  });

  it('leaves a gateway 4xx refusal alone, since it never dispatched', async () => {
    const error = await failureFor(new MicroserviceError('Forbidden', 403, 'FORBIDDEN'));

    expect(error.statusCode).toBe(403);
    expect(error.toResponse()['error']).toBe('Forbidden');
  });
});

/**
 * Negative keywords are NOT atomic and the response is POSITIONAL: results[i] answers
 * negative_keywords[i]. These pin the wire (path, body position, no If-Match) and that the mapped
 * results keep upstream's order exactly, with nothing filtered, sorted or shifted.
 */
describe('CampaignServiceClient.addNegativeKeywords', () => {
  const sent = [
    { text: 'free download', matchType: 'Phrase' as const },
    { text: 'crack', matchType: 'Exact' as const },
    { text: 'torrent', matchType: 'Phrase' as const },
    { text: 'cheap', matchType: 'Exact' as const },
  ];
  const args = { projectSlug: 'tlf', briefId: 'b-1', campaignId: 'c-1', negativeKeywords: sent };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POSTs the batch as the BODY in request order, with no query and no If-Match', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: sent.map((k) => ({ text: k.text, match_type: k.matchType, outcome: 'APPLIED' })),
      applied_count: 4,
    });

    await new CampaignServiceClient().addNegativeKeywords(req, args);

    const call = proxyRequest.mock.calls[0];
    expect(call[1]).toBe('LFX_V2_CAMPAIGN_SERVICE');
    expect(call[2]).toBe('/projects/tlf/briefs/b-1/campaigns/c-1/negative-keywords');
    expect(call[3]).toBe('POST');
    expect(call[4]).toBeUndefined();
    expect(call[5]).toEqual({
      negative_keywords: [
        { text: 'free download', match_type: 'Phrase' },
        { text: 'crack', match_type: 'Exact' },
        { text: 'torrent', match_type: 'Phrase' },
        { text: 'cheap', match_type: 'Exact' },
      ],
    });
    // No headers argument at all: this lever persists nothing and takes no If-Match.
    expect(call).toHaveLength(6);
    // Microsoft Advertising and X refuse a PRESENT revision, even an empty one.
    expect(call[5]).not.toHaveProperty('revision');
  });

  it("sends Reddit's revision in the body, exactly as given, when the caller passes one", async () => {
    const revision = 'sha256:5e1b7f0c2a9d4e3b8c6a1f0e9d8c7b6a';
    const broad = [{ text: 'free download', matchType: 'Broad' as const }];
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [{ text: 'free download', match_type: 'Broad', outcome: 'APPLIED' }],
      applied_count: 1,
    });

    await new CampaignServiceClient().addNegativeKeywords(req, { ...args, negativeKeywords: broad, revision });

    expect(proxyRequest.mock.calls[0][5]).toEqual({ negative_keywords: [{ text: 'free download', match_type: 'Broad' }], revision });
  });

  // Reddit: the new keywords share one PATCH's outcome, and ALREADY_PRESENT ones keep theirs. A
  // mixed batch is answered per item, so the ALREADY_PRESENT entries must survive the mapping.
  it('keeps the ALREADY_PRESENT entries of a mixed Reddit batch at their own positions', async () => {
    const reddit = [
      { text: 'free', matchType: 'Broad' as const },
      { text: 'torrent', matchType: 'Broad' as const },
      { text: 'crack', matchType: 'Broad' as const },
    ];
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { text: 'free', match_type: 'Broad', outcome: 'UNCONFIRMED' },
        { text: 'torrent', match_type: 'Broad', outcome: 'ALREADY_PRESENT' },
        { text: 'crack', match_type: 'Broad', outcome: 'UNCONFIRMED' },
      ],
      applied_count: 1,
    });

    const result = await new CampaignServiceClient().addNegativeKeywords(req, { ...args, negativeKeywords: reddit, revision: 'sha256:abc' });

    expect(result.results.map((r) => r.outcome)).toEqual(['UNCONFIRMED', 'ALREADY_PRESENT', 'UNCONFIRMED']);
    expect(result.appliedCount).toBe(1);
  });

  it.each([
    ['NOT_SENT', 'NOT_SENT'],
    ['REJECTED', 'REJECTED'],
  ])('relays the %s error code of a FAILED X or Reddit keyword', async (_label, code) => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [{ text: 'free', match_type: 'Exact', outcome: 'FAILED', error_code: code }],
      applied_count: 0,
    });

    const result = await new CampaignServiceClient().addNegativeKeywords(req, { ...args, negativeKeywords: [{ text: 'free', matchType: 'Exact' }] });

    expect(result.results[0]).toEqual({ text: 'free', matchType: 'Exact', outcome: 'FAILED', errorCode: code });
  });

  /**
   * THE POSITIONAL REGRESSION. Mixed outcomes with the successes and failures interleaved, so a
   * filter (dropping FAILED), a sort (grouping by outcome) or a de-duplication would each move at
   * least one entry onto a different keyword, and a negative that was never added would be shown
   * as added.
   */
  it('maps every result at its own index, never filtering or reordering', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { text: 'free download', match_type: 'Phrase', outcome: 'APPLIED', negative_keyword_id: '81' },
        { text: 'crack', match_type: 'Exact', outcome: 'FAILED', error_code: 'CampaignServiceNegativeKeywordMatchesKeyword' },
        { text: 'torrent', match_type: 'Phrase', outcome: 'ALREADY_PRESENT' },
        { text: 'cheap', match_type: 'Exact', outcome: 'UNCONFIRMED' },
      ],
      applied_count: 2,
    });

    const result = await new CampaignServiceClient().addNegativeKeywords(req, args);

    expect(result).toEqual({
      campaignId: 'c-1',
      results: [
        { text: 'free download', matchType: 'Phrase', outcome: 'APPLIED', negativeKeywordId: '81' },
        { text: 'crack', matchType: 'Exact', outcome: 'FAILED', errorCode: 'CampaignServiceNegativeKeywordMatchesKeyword' },
        { text: 'torrent', matchType: 'Phrase', outcome: 'ALREADY_PRESENT' },
        { text: 'cheap', matchType: 'Exact', outcome: 'UNCONFIRMED' },
      ],
      appliedCount: 2,
    });
    expect(result.results.map((r) => r.outcome)).toEqual(['APPLIED', 'FAILED', 'ALREADY_PRESENT', 'UNCONFIRMED']);
  });

  // Upstream echoes the text it sent the platform, trimmed and whitespace-collapsed. A difference
  // in whitespace alone is the same keyword; the result reports the SENT keyword, normalised the
  // same way, rather than adopting the echo.
  it('accepts an echo that differs only in whitespace, and reports the keyword it sent', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [{ text: 'free download', match_type: 'Phrase', outcome: 'APPLIED' }],
      applied_count: 1,
    });

    const result = await new CampaignServiceClient().addNegativeKeywords(req, {
      ...args,
      negativeKeywords: [{ text: '  free   download ', matchType: 'Phrase' }],
    });

    expect(result.results).toEqual([{ text: 'free download', matchType: 'Phrase', outcome: 'APPLIED' }]);
  });

  // error_code is untrusted wire data the UI renders: only an identifier-shaped code is relayed.
  it.each([
    ['markup', '<img src=x onerror=alert(1)>'],
    ['a sentence', 'the keyword matches an existing keyword'],
    ['an over-long code', 'X'.repeat(101)],
    ['a non-string', 42],
  ])('omits an error_code that is %s', async (_label, errorCode) => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [{ text: 'crack', match_type: 'Exact', outcome: 'FAILED', error_code: errorCode }],
      applied_count: 0,
    });

    const result = await new CampaignServiceClient().addNegativeKeywords(req, { ...args, negativeKeywords: [sent[1]] });

    expect(result.results).toEqual([{ text: 'crack', matchType: 'Exact', outcome: 'FAILED' }]);
  });

  // An entry that cannot say what happened to its keyword stays AT ITS POSITION as UNCONFIRMED,
  // named by the keyword sent there. Dropping it would shift every later result.
  it('reports an unreadable entry as UNCONFIRMED in place, and recounts appliedCount', async () => {
    proxyRequest.mockResolvedValueOnce({
      campaign_id: 'c-1',
      results: [
        { text: 'free download', match_type: 'Phrase', outcome: 'APPLIED' },
        null,
        { text: 'torrent', match_type: 'Phrase', outcome: 'SOMETHING_NEW' },
        { text: 'cheap', match_type: 'Exact', outcome: 'APPLIED' },
      ],
      applied_count: 4,
    });

    const result = await new CampaignServiceClient().addNegativeKeywords(req, args);

    expect(result.results.map((r) => [r.text, r.outcome])).toEqual([
      ['free download', 'APPLIED'],
      ['crack', 'UNCONFIRMED'],
      ['torrent', 'UNCONFIRMED'],
      ['cheap', 'APPLIED'],
    ]);
    expect(result.appliedCount).toBe(2);
  });

  it.each([
    ['fewer results than keywords sent', { campaign_id: 'c-1', results: [{ text: 'crack', match_type: 'Exact', outcome: 'APPLIED' }], applied_count: 1 }],
    ['no results array', { campaign_id: 'c-1', applied_count: 0 }],
    [
      'another campaign’s id',
      { campaign_id: 'c-9', results: sent.map((k) => ({ text: k.text, match_type: k.matchType, outcome: 'APPLIED' })), applied_count: 4 },
    ],
    // Right count, wrong order: a count-only check would show 'crack' (FAILED upstream) as APPLIED.
    [
      'two results swapped in place',
      {
        campaign_id: 'c-1',
        results: [
          { text: 'crack', match_type: 'Exact', outcome: 'FAILED' },
          { text: 'free download', match_type: 'Phrase', outcome: 'APPLIED' },
          { text: 'torrent', match_type: 'Phrase', outcome: 'APPLIED' },
          { text: 'cheap', match_type: 'Exact', outcome: 'APPLIED' },
        ],
        applied_count: 3,
      },
    ],
    [
      'an entry whose match_type differs from the one sent',
      {
        campaign_id: 'c-1',
        results: sent.map((k, i) => ({ text: k.text, match_type: i === 2 ? 'Exact' : k.matchType, outcome: 'APPLIED' })),
        applied_count: 4,
      },
    ],
    [
      'an entry with no text',
      {
        campaign_id: 'c-1',
        results: sent.map((k, i) =>
          i === 3 ? { match_type: k.matchType, outcome: 'APPLIED' } : { text: k.text, match_type: k.matchType, outcome: 'APPLIED' }
        ),
        applied_count: 4,
      },
    ],
  ])('refuses a 2xx with %s as unconfirmed rather than mapping it', async (_label, body) => {
    proxyRequest.mockResolvedValueOnce(body);

    const caught = await new CampaignServiceClient().addNegativeKeywords(req, args).catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(MicroserviceError);
    const error = caught as MicroserviceError;
    expect(error.statusCode).toBe(502);
    expect(error.toResponse()['error']).toBe(CAMPAIGN_NEGATIVE_KEYWORDS_OUTCOME_UNCONFIRMED);
  });

  it.each([
    [400, 'negative keyword 2 contains consecutive punctuation'],
    [409, 'the campaign was created under a different ad account'],
    [503, 'the negative keywords are unconfirmed: verify before retrying'],
  ])("passes campaign-service's own %s through untouched", async (status, message) => {
    const upstream = new MicroserviceError(message, status, 'UPSTREAM', { errorBody: { code: String(status), message } });
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().addNegativeKeywords(req, args)).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.getMicrosoftAdsKeywords', () => {
  const result = {
    window: 'last_30_days',
    rows: [],
    row_count: 0,
    truncated: false,
    metrics_pending: true,
    conversions_complete: true,
    data_incomplete: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GETs the project-scoped Microsoft keyword read with the window as a QUERY parameter', async () => {
    proxyRequest.mockResolvedValueOnce(result);

    await new CampaignServiceClient().getMicrosoftAdsKeywords(req, 'cncf', 'this_month');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/microsoft-ads/keywords', 'GET', { window: 'this_month' });
    expect(proxyRequest.mock.calls[0]).toHaveLength(5);
  });

  it('sends no window when the caller specifies none, so upstream applies its own default', async () => {
    proxyRequest.mockResolvedValueOnce(result);

    await new CampaignServiceClient().getMicrosoftAdsKeywords(req, 'a b/c');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%20b%2Fc/microsoft-ads/keywords', 'GET', undefined);
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().getMicrosoftAdsKeywords(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors).toEqual([
      { field: 'project', message: 'A keyword read requires the project it is scoped to.', code: 'FIELD_VALIDATION_ERROR' },
    ]);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

/**
 * The list read is the only place a campaign becomes addressable after its creating session ends,
 * so what it returns decides whether a later pause or metrics call can name anything at all. The
 * assertions below are about the two ways it could lie: scoping past the brief, and reporting a
 * not-yet-indexed list as an empty one.
 */
describe('CampaignServiceClient.listBriefCampaigns', () => {
  const doc = (over: Record<string, unknown> = {}) => ({
    id: 'c-1',
    project_id: 'tlf',
    brief_id: 'b-1',
    platform: 'google-ads',
    campaign_name: 'KubeCon',
    status: 'created',
    version: 1,
    ...over,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('scopes by project PARENT and brief FILTER, which are not interchangeable', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    const call = proxyRequest.mock.calls[0];
    expect(call[2]).toBe('/query/resources');
    // `parent` is the FGA boundary the platform authorizes against; `filters` narrows to the
    // brief. There is no `brief:<id>` parent ref, so the brief cannot travel as a parent.
    expect(call[4]).toEqual(expect.objectContaining({ type: 'campaign', parent: 'project:tlf', filters: ['brief_id:b-1'] }));
  });

  // The ticket's one unverified assumption: whether `data.brief_id` is a term field or an analysed
  // one. Analysed, it matches on token overlap and returns another brief's campaigns — putting one
  // brief's spend under another. The re-check is what makes that a dropped row instead of a lie.
  it('drops rows belonging to another brief rather than trusting the filter', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [{ data: doc() }, { data: doc({ id: 'c-2', brief_id: 'b-2-other' }) }],
    });

    const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    expect(result.campaigns.map((c) => c.id)).toEqual(['c-1']);
    expect(logger.warning).toHaveBeenCalledWith(
      expect.anything(),
      'list_brief_campaigns',
      expect.stringContaining('another brief'),
      expect.objectContaining({ returned: 2, kept: 1 })
    );
  });

  // lfx-v2-campaign-service#366: the index carries `adopted: true` on an adopted campaign, absent
  // otherwise. Carried through as a literal `true` only; anything else is dropped, never `false`.
  it('carries adopted: true through and drops any other adopted value', async () => {
    proxyRequest.mockResolvedValueOnce({
      resources: [
        { data: doc({ adopted: true }) },
        { data: doc({ id: 'c-2' }) },
        { data: doc({ id: 'c-3', adopted: 'true' }) },
        { data: doc({ id: 'c-4', adopted: false }) },
      ],
    });

    const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    expect(result.campaigns[0].adopted).toBe(true);
    for (const campaign of result.campaigns.slice(1)) {
      expect('adopted' in campaign).toBe(false);
    }
  });

  /**
   * The all-foreign case, which the mixed test above does not reach: `possiblyStale` is derived
   * from `campaigns.length`, NOT `docs.length`, and only a read where every row is dropped tells
   * the two apart.
   *
   * Both expressions agree on an empty upstream result and on the mixed case, so without this the
   * mutation `possiblyStale: docs.length === 0` survives the whole suite. It matters because the
   * false value renders the flat "No campaigns to show." — asserting a brief has no campaigns on
   * a read that in fact found nothing it could trust.
   */
  it('marks a result possiblyStale when the brief re-check drops every row', async () => {
    isServerFeatureEnabled.mockImplementation(() => false);
    proxyRequest.mockResolvedValueOnce({
      resources: [{ data: doc({ id: 'c-2', brief_id: 'b-2-other' }) }],
    });

    const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    expect(result.campaigns).toEqual([]);
    expect(result.possiblyStale).toBe(true);
  });

  // Indexing is asynchronous, so "not indexed yet" and "none exist" are the same answer here.
  // A caller that read absence as proof would tell a user their campaigns do not exist.
  it('marks an empty result possiblyStale rather than asserting emptiness', async () => {
    // Pinned rather than inherited: `vi.clearAllMocks()` does not reset IMPLEMENTATIONS, so this
    // exact-equality assertion would otherwise depend on whichever flag state an earlier test in
    // the file happened to leave behind. The claim under test is about `possiblyStale`.
    isServerFeatureEnabled.mockImplementation(() => false);
    proxyRequest.mockResolvedValueOnce({ resources: [] });

    const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    expect(result).toEqual({
      campaigns: [],
      possiblyStale: true,
      statusToggleEnabled: false,
      demandGenEnabled: true,
      googleChannelsEnabled: false,
      googleCreativeEnabled: false,
      // TRUE with every flag off, unlike its Google sibling: both creators author the promoted
      // post since #3432, so the capability no longer tracks the cutover (`canCreateRedditCreative`).
      redditCreativeEnabled: true,
      redditAssetUploadEnabled: false,
      // OFF with every flag off: only campaign-service reads a per-campaign pixel (#3484).
      redditConversionPixelEnabled: false,
      redditConversionEventEnabled: false,
      redditTargetingExclusionsEnabled: false,
      redditSubCountryGeoEnabled: false,
      redditTargetingLookupEnabled: false,
      redditBidStrategiesEnabled: false,
      googleGeoTargetTypeEnabled: false,
      googleCountdownEnabled: false,
      googleFrequencyCapEnabled: false,
      googleDemandGenChannelsEnabled: false,
      googleCombinedAudiencesEnabled: false,
      googleContentSuitabilityEnabled: false,
      googleTrackingEnabled: false,
      googleTotalBudgetEnabled: false,
      redditTargetingResolutionEnabled: false,
      redditPlacementsEnabled: false,
      redditBudgetTypeEnabled: false,
      redditAdPerVariantEnabled: false,
      redditDemographicsEnabled: false,
      redditVideoEnabled: false,
      redditCarouselEnabled: false,
      redditPixelListEnabled: false,
      redditRetargetingAudienceCreateEnabled: false,
      redditAllowCommentsEnabled: false,
      redditDisplayUrlEnabled: false,
      redditAttributionWindowEnabled: false,
      redditEventTrackersEnabled: false,
      redditExcludedSubCountryGeoEnabled: false,
      redditNegativeKeywordsAtCreateEnabled: false,
      redditAdGroupBudgetsEnabled: false,
      redditSpendCapEnabled: false,
      redditLeadGenerationEnabled: false,
      redditManualCpmCpvEnabled: false,
      googleAssetUploadEnabled: false,
      metaCreativeEnabled: false,
      metaAssetUploadEnabled: false,
      linkedInAssetUploadEnabled: false,
      linkedInTargetingEditEnabled: false,
      linkedInAccountSelectionEnabled: false,
      linkedInDailyCapEnabled: false,
      linkedInVariantCopyEnabled: false,
      linkedInCallToActionEnabled: false,
      linkedInTextAdsEnabled: false,
      linkedInVideoAdsEnabled: false,
      linkedInTargetCostEnabled: false,
      linkedInTargetingEnabled: false,
      linkedInConversionsEnabled: false,
      linkedInLeadGenEnabled: false,
      linkedInCarouselEnabled: false,
      linkedInDocumentEnabled: false,
      linkedInBoostEnabled: false,
      linkedInDeliveryOptionsEnabled: false,
      linkedInTrafficManualBidEnabled: false,
      linkedInEngagementEnabled: false,
      linkedInLocationFacetEnabled: false,
      linkedInCreativeRotationEnabled: false,
      linkedInExtraTargetingFacetsEnabled: false,
      linkedInScheduleUpdateEnabled: false,
      redditScheduleUpdateEnabled: false,
      googleScheduleUpdateEnabled: false,
      metaScheduleUpdateEnabled: false,
      redditTargetingUpdateEnabled: false,
      redditEntityStatusEnabled: false,
      redditAdCreativeUpdateEnabled: false,
      redditKeywordAddEnabled: false,
      googleKeywordAddEnabled: false,
      metaAdAddEnabled: false,
      googleBidStrategyUpdateEnabled: false,
      googleNegativeKeywordRemoveEnabled: false,
      microsoftAssetUploadEnabled: false,
      // OFF with every flag off: bidding needs the create cutover AND its own flag (#3299).
      biddingEnabled: false,
      // OFF with every flag off, on the same terms: Microsoft dates need the cutover AND their flag (#409).
      microsoftScheduleEnabled: false,
      microsoftNegativeKeywordsEnabled: false,
      twitterGeoTargetsEnabled: false,
      // OFF with every flag off: X create needs the create cutover AND its own flag.
      twitterCreateEnabled: false,
      metaInstagramDsaEnabled: false,
      metaAudienceTargetingEnabled: false,
      metaCallToActionEnabled: false,
      metaConversionEventEnabled: false,
      metaOptimizationGoalEnabled: false,
      metaMoreOptimizationGoalsEnabled: false,
      metaWebsiteLeadsEnabled: false,
      metaAttributionSettingEnabled: false,
      metaInterestTargetingEnabled: false,
      metaBehaviorTargetingEnabled: false,
      metaLocaleTargetingEnabled: false,
      metaRegionTargetingEnabled: false,
      metaDeviceTargetingEnabled: false,
      metaOsTargetingEnabled: false,
      metaAdScheduleEnabled: false,
      metaFrequencyCapEnabled: false,
      metaCarouselEnabled: false,
      metaCarouselCardLinksEnabled: false,
      metaCarouselVideoEnabled: false,
      metaLeadFormMediaEnabled: false,
      metaPixelListEnabled: false,
      metaInstagramAccountListEnabled: false,
      metaAudienceEstimateEnabled: false,
      metaSpendCapEnabled: false,
      metaBrandSafetyEnabled: false,
      metaAdvantageCreativeEnabled: false,
      metaAdvantagePlacementsEnabled: false,
      metaCampaignBudgetEnabled: false,
      metaAdvantagePlusEnabled: false,
      metaSpecialAdCategoriesEnabled: false,
      metaValueBiddingEnabled: false,
      metaCustomConversionEnabled: false,
      metaDynamicCreativeEnabled: false,
      metaBoostPostEnabled: false,
      metaMessageAppEnabled: false,
      metaCallAdsEnabled: false,
      metaCostCapEnabled: false,
      metaMorePlacementsEnabled: false,
      metaStoryImageEnabled: false,
      metaAdSetsEnabled: false,
      metaVideoEnabled: false,
      metaVideoThumbnailEnabled: false,
      googleAudienceSegmentsEnabled: false,
      googleGeoSearchEnabled: false,
      multiCampaignPlatforms: [],
    });
  });

  // The index stores `version`; a write needs `If-Match`. campaign-service's ETag is exactly
  // `"<version>"` WITH quotes (briefETag), and a caller that quoted it differently would get a 412
  // and read it as someone else's concurrent edit rather than as a format bug.
  it('derives the quoted etag from the indexed version', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc({ version: 7 }) }] });

    const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    expect(result.campaigns[0].etag).toBe('"7"');
  });

  it('does not mark a populated result stale', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

    expect(result.possiblyStale).toBe(false);
  });

  // The list read is UNGATED while the toggle route refuses every UUID with the flag off, so the
  // client cannot infer this. The chart ships the flag on, but an override or un-rolled pod still
  // answers off, and that deployment would render controls that can only 400.
  // Asserted in BOTH directions: a field hardcoded to either constant would pass one of these.
  it.each([
    [true, true],
    [false, false],
  ])('reports the deployment status-toggle capability as %s with the list', async (flagOn, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => flag === ServerFeatureFlag.CampaignServiceStatusToggle && flagOn);
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.statusToggleEnabled).toBe(expected);
    } finally {
      // `vi.clearAllMocks()` in this file's beforeEach clears CALLS but not IMPLEMENTATIONS, so a
      // stray mockImplementation here would silently re-answer every later flag question in the
      // suite. Restored to the file's default rather than left for the next test to discover.
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The capability is NOT the raw `CampaignServiceDemandGen` flag.
   *
   * While the create cutover is dark the controller falls through to the legacy creator, which
   * creates demand-gen campaigns perfectly well — so reporting the raw flag would hide a working
   * option for the whole of the staged CREATE-off rollout this chart prescribes.
   *
   * The staged-rollout row is the one that matters and the one a naive implementation fails: all
   * three create prerequisites on is NOT the same as CREATE alone, and demand-gen off only bites
   * once campaign-service actually owns creation.
   */
  it.each([
    // cutover fully on + capability on  -> campaign-service can serve it
    [{ create: true, briefs: true, jobs: true, demandGen: true }, true],
    // cutover fully on + capability off -> the one case that is genuinely unavailable
    [{ create: true, briefs: true, jobs: true, demandGen: false }, false],
    // the staged CREATE-off rollout: legacy owns creation and supports demand gen
    [{ create: false, briefs: true, jobs: true, demandGen: false }, true],
    // a PARTIAL flag set is equivalent to "cutover off" in createCampaigns; it must match here
    [{ create: true, briefs: false, jobs: true, demandGen: false }, true],
    [{ create: true, briefs: true, jobs: false, demandGen: false }, true],
  ])('reports the demand-gen capability from the create path that will actually run (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceDemandGen) return flags.demandGen;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.demandGenEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The INVERSE rule, and the reason this is a second signal rather than a widened one.
   *
   * Performance Max, Video and Display exist only on the campaign-service create path. While the
   * cutover is dark the LEGACY creator owns creation, and it does not know them: its
   * `executeGoogleCampaignCreation` branches on `search` alone and sends EVERY other type to
   * `createDemandGenCampaign`, without rejecting the unknown one. So reporting these as available
   * during the staged rollout offers a control whose only outcome is a Demand Gen campaign nobody
   * asked for.
   *
   * Every row below is the exact opposite of the demand-gen row above it — which is the assertion
   * that stops a later "simplification" from collapsing the two capabilities into one value.
   */
  it.each([
    // cutover fully on + capability on  -> the only state that can serve these three
    [{ create: true, briefs: true, jobs: true, googleChannels: true }, true],
    // cutover fully on + capability off -> the deployed service predates the three newer channels
    [{ create: true, briefs: true, jobs: true, googleChannels: false }, false],
    // staged CREATE-off rollout: legacy owns creation and does NOT know these channels
    [{ create: false, briefs: true, jobs: true, googleChannels: true }, false],
    // a PARTIAL flag set is "cutover off" in createCampaigns and must read the same here
    [{ create: true, briefs: false, jobs: true, googleChannels: true }, false],
    [{ create: true, briefs: true, jobs: false, googleChannels: true }, false],
  ])('reports the google-channels capability only when the cutover owns the create (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceGoogleChannels) return flags.googleChannels;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.googleChannelsEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Bidding capability (#3299) needs the create cutover AND its own flag: the legacy creator
   * never reads `bidding`, and a campaign-service without #332 drops it — either would create the
   * campaign automatic while the operator asked for a manual bid.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, bidding: true }, true],
    [{ create: true, briefs: true, jobs: true, bidding: false }, false],
    [{ create: false, briefs: true, jobs: true, bidding: true }, false],
    [{ create: true, briefs: false, jobs: true, bidding: true }, false],
    [{ create: true, briefs: true, jobs: false, bidding: true }, false],
  ])('reports the bidding capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceBidding) return flags.bidding;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.biddingEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Meta Instagram/DSA capability needs the create cutover AND its own flag: the legacy creator
   * never reads the three keys, and the flag says campaign-service enforces the EU disclosure rule.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, metaDsa: true }, true],
    [{ create: true, briefs: true, jobs: true, metaDsa: false }, false],
    [{ create: false, briefs: true, jobs: true, metaDsa: true }, false],
    [{ create: true, briefs: false, jobs: true, metaDsa: true }, false],
    [{ create: true, briefs: true, jobs: false, metaDsa: true }, false],
  ])('reports the meta instagram/dsa capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceMetaInstagramDsa) return flags.metaDsa;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.metaInstagramDsaEnabled).toBe(expected);
      // Its own key, not the Microsoft schedule one: that flag is off in every row.
      expect(result.microsoftScheduleEnabled).toBe(false);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  // Meta audience targeting (#5905) needs the create cutover AND its own flag, as the Instagram/DSA one does.
  it.each([
    [{ cutover: true, targeting: true }, true],
    [{ cutover: true, targeting: false }, false],
    [{ cutover: false, targeting: true }, false],
  ])('reports the meta audience targeting capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceMetaAudienceTargeting
        ? flags.targeting
        : flags.cutover && flag !== ServerFeatureFlag.CampaignServiceMetaInstagramDsa
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.metaAudienceTargetingEnabled).toBe(expected);
      expect(result.metaInstagramDsaEnabled).toBe(false);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  // The Meta ad choices (#5934) need the create cutover AND each its own flag.
  it.each([
    [{ cutover: true, own: true }, true],
    [{ cutover: true, own: false }, false],
    [{ cutover: false, own: true }, false],
  ])('reports each meta ad choice capability only when the cutover owns the create and its flag is on (%o)', async (flags, expected) => {
    const own = [
      ServerFeatureFlag.CampaignServiceMetaCallToAction,
      ServerFeatureFlag.CampaignServiceMetaConversionEvent,
      ServerFeatureFlag.CampaignServiceMetaOptimizationGoal,
      ServerFeatureFlag.CampaignServiceMetaMoreOptimizationGoals,
      ServerFeatureFlag.CampaignServiceMetaWebsiteLeads,
    ];
    isServerFeatureEnabled.mockImplementation((flag: unknown) => (own.includes(flag as ServerFeatureFlag) ? flags.own : flags.cutover));
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect([
        result.metaCallToActionEnabled,
        result.metaConversionEventEnabled,
        result.metaOptimizationGoalEnabled,
        result.metaMoreOptimizationGoalsEnabled,
        result.metaWebsiteLeadsEnabled,
      ]).toEqual([expected, expected, expected, expected, expected]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  it.each([
    [{ cutover: true, own: true }, true],
    [{ cutover: true, own: false }, false],
    [{ cutover: false, own: true }, false],
  ])('reports each meta device, OS and region capability only when the cutover owns the create and its flag is on (%o)', async (flags, expected) => {
    const own = [
      ServerFeatureFlag.CampaignServiceMetaDeviceTargeting,
      ServerFeatureFlag.CampaignServiceMetaOsTargeting,
      ServerFeatureFlag.CampaignServiceMetaRegionTargeting,
    ];
    isServerFeatureEnabled.mockImplementation((flag: unknown) => (own.includes(flag as ServerFeatureFlag) ? flags.own : flags.cutover));
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect([result.metaDeviceTargetingEnabled, result.metaOsTargetingEnabled, result.metaRegionTargetingEnabled]).toEqual([expected, expected, expected]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  it.each([
    [{ cutover: true, own: true }, true],
    [{ cutover: true, own: false }, false],
    [{ cutover: false, own: true }, false],
  ])('reports each meta delivery and carousel capability only when the cutover owns the create and its flag is on (%o)', async (flags, expected) => {
    const own = [
      ServerFeatureFlag.CampaignServiceMetaAdSchedule,
      ServerFeatureFlag.CampaignServiceMetaFrequencyCap,
      ServerFeatureFlag.CampaignServiceMetaCarousel,
    ];
    isServerFeatureEnabled.mockImplementation((flag: unknown) => (own.includes(flag as ServerFeatureFlag) ? flags.own : flags.cutover));
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect([result.metaAdScheduleEnabled, result.metaFrequencyCapEnabled, result.metaCarouselEnabled]).toEqual([expected, expected, expected]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  it.each([
    [{ cutover: true, own: true }, true],
    [{ cutover: true, own: false }, false],
    [{ cutover: false, own: true }, false],
  ])('reports the meta pixel list, spend cap, brand safety and advantage+ capabilities only with the cutover and their flag (%o)', async (flags, expected) => {
    const own = [
      ServerFeatureFlag.CampaignServiceMetaPixelList,
      ServerFeatureFlag.CampaignServiceMetaInstagramAccountList,
      ServerFeatureFlag.CampaignServiceMetaAudienceEstimate,
      ServerFeatureFlag.CampaignServiceMetaSpendCap,
      ServerFeatureFlag.CampaignServiceMetaBrandSafety,
      ServerFeatureFlag.CampaignServiceMetaAdvantageCreative,
      ServerFeatureFlag.CampaignServiceMetaAdvantagePlacements,
      ServerFeatureFlag.CampaignServiceMetaCampaignBudget,
      ServerFeatureFlag.CampaignServiceMetaAdvantagePlus,
      ServerFeatureFlag.CampaignServiceMetaSpecialAdCategories,
      ServerFeatureFlag.CampaignServiceMetaValueBidding,
      ServerFeatureFlag.CampaignServiceMetaCustomConversion,
      ServerFeatureFlag.CampaignServiceMetaDynamicCreative,
      ServerFeatureFlag.CampaignServiceMetaBoostPost,
      ServerFeatureFlag.CampaignServiceMetaMessageAds,
      ServerFeatureFlag.CampaignServiceMetaCallAds,
      ServerFeatureFlag.CampaignServiceMetaCostCap,
      ServerFeatureFlag.CampaignServiceMetaMorePlacements,
      ServerFeatureFlag.CampaignServiceMetaStoryImage,
      ServerFeatureFlag.CampaignServiceMetaAdSets,
    ];
    isServerFeatureEnabled.mockImplementation((flag: unknown) => (own.includes(flag as ServerFeatureFlag) ? flags.own : flags.cutover));
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect([
        result.metaPixelListEnabled,
        result.metaInstagramAccountListEnabled,
        result.metaAudienceEstimateEnabled,
        result.metaSpendCapEnabled,
        result.metaBrandSafetyEnabled,
        result.metaAdvantageCreativeEnabled,
        result.metaAdvantagePlacementsEnabled,
        result.metaCampaignBudgetEnabled,
        result.metaAdvantagePlusEnabled,
        result.metaSpecialAdCategoriesEnabled,
        result.metaValueBiddingEnabled,
        result.metaCustomConversionEnabled,
        result.metaDynamicCreativeEnabled,
        result.metaBoostPostEnabled,
        result.metaMessageAppEnabled,
        result.metaCallAdsEnabled,
        result.metaCostCapEnabled,
        result.metaMorePlacementsEnabled,
        result.metaStoryImageEnabled,
        result.metaAdSetsEnabled,
      ]).toEqual([
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
        expected,
      ]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Microsoft flight-date capability needs the create cutover AND its own flag: the legacy
   * creator never reads the dates, and a campaign-service without #409 drops them — either would
   * create the campaign with no flight while the operator set one.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, schedule: true }, true],
    [{ create: true, briefs: true, jobs: true, schedule: false }, false],
    [{ create: false, briefs: true, jobs: true, schedule: true }, false],
    [{ create: true, briefs: false, jobs: true, schedule: true }, false],
    [{ create: true, briefs: true, jobs: false, schedule: true }, false],
  ])('reports the microsoft schedule capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceMicrosoftSchedule) return flags.schedule;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.microsoftScheduleEnabled).toBe(expected);
      // Its own key, not the bidding one: the bidding flag is off in every row.
      expect(result.biddingEnabled).toBe(false);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  it.each([
    [{ create: true, briefs: true, jobs: true, geo: true }, true],
    [{ create: true, briefs: true, jobs: true, geo: false }, false],
    [{ create: false, briefs: true, jobs: true, geo: true }, false],
    [{ create: true, briefs: false, jobs: true, geo: true }, false],
    [{ create: true, briefs: true, jobs: false, geo: true }, false],
  ])('reports the google geo search capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceGoogleGeoSearch) return flags.geo;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.googleGeoSearchEnabled).toBe(expected);
      // Its own key, not the schedule one: the schedule flag is off in every row.
      expect(result.microsoftScheduleEnabled).toBe(false);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The X create capability needs the create cutover AND its own flag: the legacy creator has no X
   * path, and the flag is the product decision to open X creation at all.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, twitter: true }, true],
    [{ create: true, briefs: true, jobs: true, twitter: false }, false],
    [{ create: false, briefs: true, jobs: true, twitter: true }, false],
    [{ create: true, briefs: false, jobs: true, twitter: true }, false],
    [{ create: true, briefs: true, jobs: false, twitter: true }, false],
  ])('reports the X create capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceTwitterCreate) return flags.twitter;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');
      expect(result.twitterCreateEnabled).toBe(expected);
      // Reported on the refused-scope answer too, read the same way.
      const refused = await new CampaignServiceClient().listBriefCampaigns(req, '', 'b-1');
      expect(refused.twitterCreateEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Reddit image-upload capability (decision D3) needs the create cutover AND its own flag:
   * the legacy creator never reads `imageAssetId`, and a campaign-service without URL signing
   * refuses it.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, assets: true }, true],
    [{ create: true, briefs: true, jobs: true, assets: false }, false],
    [{ create: false, briefs: true, jobs: true, assets: true }, false],
    [{ create: true, briefs: false, jobs: true, assets: true }, false],
    [{ create: true, briefs: true, jobs: false, assets: true }, false],
  ])('reports the Reddit image-upload capability only when the cutover owns the create and the flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceRedditAssets) return flags.assets;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.redditAssetUploadEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Reddit conversion pixel override (#3484) needs exactly the create cutover: campaign-service
   * prefers it over the connection's pixel, and the legacy creator never reads it.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true }, true],
    [{ create: false, briefs: true, jobs: true }, false],
    [{ create: true, briefs: false, jobs: true }, false],
    [{ create: true, briefs: true, jobs: false }, false],
  ])('reports the Reddit conversion pixel capability only when the cutover owns the create (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.redditConversionPixelEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Google capability is gated the same way and on the same three cutover flags, but on its
   * OWN sibling flag — the two are independent, and the last row is what says so: Reddit's flag on
   * and Google's off must not report Google as enabled. Unlike Reddit's, this flag claims nothing
   * about URL signing: Google Ads takes the image bytes on `assets:mutate`, so a signed-URL
   * deployment is not a precondition here.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, google: true, reddit: false }, true],
    [{ create: true, briefs: true, jobs: true, google: false, reddit: true }, false],
    [{ create: false, briefs: true, jobs: true, google: true, reddit: false }, false],
    [{ create: true, briefs: false, jobs: true, google: true, reddit: false }, false],
    [{ create: true, briefs: true, jobs: false, google: true, reddit: false }, false],
  ])('reports the Google image-upload capability only when the cutover owns the create and its own flag is on (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceGoogleAssets) return flags.google;
      if (flag === ServerFeatureFlag.CampaignServiceRedditAssets) return flags.reddit;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.googleAssetUploadEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The Meta image capabilities: the image itself is the cutover gate alone (the legacy creator
   * reads no Meta image), the upload additionally its own flag — and not Reddit's or Google's.
   */
  it.each([
    [
      { create: true, briefs: true, jobs: true, meta: true, others: false },
      { creative: true, upload: true },
    ],
    [
      { create: true, briefs: true, jobs: true, meta: false, others: true },
      { creative: true, upload: false },
    ],
    [
      { create: false, briefs: true, jobs: true, meta: true, others: false },
      { creative: false, upload: false },
    ],
    [
      { create: true, briefs: false, jobs: true, meta: true, others: false },
      { creative: false, upload: false },
    ],
  ])('reports the Meta image capabilities from the cutover and the Meta-assets flag (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceMetaAssets) return flags.meta;
      if (flag === ServerFeatureFlag.CampaignServiceGoogleAssets || flag === ServerFeatureFlag.CampaignServiceRedditAssets) return flags.others;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.metaCreativeEnabled).toBe(expected.creative);
      expect(result.metaAssetUploadEnabled).toBe(expected.upload);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The LinkedIn upload capability: the cutover AND its own flag, and not any sibling's. There is no
   * LinkedIn image-URL capability to pair it with, since LinkedIn takes no image URL.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, linkedIn: true, others: false }, true],
    [{ create: true, briefs: true, jobs: true, linkedIn: false, others: true }, false],
    [{ create: false, briefs: true, jobs: true, linkedIn: true, others: false }, false],
    [{ create: true, briefs: false, jobs: true, linkedIn: true, others: false }, false],
  ])('reports the LinkedIn upload capability from the cutover and the LinkedIn-assets flag (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInAssets) return flags.linkedIn;
      if (
        flag === ServerFeatureFlag.CampaignServiceGoogleAssets ||
        flag === ServerFeatureFlag.CampaignServiceRedditAssets ||
        flag === ServerFeatureFlag.CampaignServiceMetaAssets
      )
        return flags.others;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.linkedInAssetUploadEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /**
   * The LinkedIn targeting-edit capability (#5546): the cutover alone. The legacy creator reads the
   * ConfigMap and never the edit, and no asset flag has anything to do with it.
   */
  it.each([
    [{ create: true, briefs: true, jobs: true, others: false }, true],
    [{ create: false, briefs: true, jobs: true, others: true }, false],
    [{ create: true, briefs: false, jobs: true, others: true }, false],
    [{ create: true, briefs: true, jobs: false, others: true }, false],
  ])('reports the LinkedIn targeting-edit capability from the cutover alone (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      return flags.others;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.linkedInTargetingEditEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** The LinkedIn account-selection capability (#5809): the cutover AND its own flag, and not any sibling's. */
  it.each([
    [{ cutover: true, selection: true, others: false }, true],
    [{ cutover: true, selection: false, others: true }, false],
    [{ cutover: false, selection: true, others: true }, false],
  ])('reports the LinkedIn account-selection capability from the cutover and its own flag (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (
        flag === ServerFeatureFlag.CampaignServiceCreate ||
        flag === ServerFeatureFlag.CampaignServiceBriefs ||
        flag === ServerFeatureFlag.CampaignServiceJobs
      )
        return flags.cutover;
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInAccountSelection) return flags.selection;
      return flags.others;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.linkedInAccountSelectionEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** The LinkedIn variant capabilities (#5764 rows 16–17): name and description need the cutover, the call to action its flag too. */
  it.each([
    [{ cutover: true, callToAction: true }, true, true],
    [{ cutover: true, callToAction: false }, true, false],
    [{ cutover: false, callToAction: true }, false, false],
  ])('reports the LinkedIn variant capabilities (%o): copy %s, call to action %s', async (flags, copy, callToAction) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceLinkedInCallToAction ? flags.callToAction : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.linkedInVariantCopyEnabled).toBe(copy);
      expect(result.linkedInCallToActionEnabled).toBe(callToAction);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn Text Ads (#5764 row 19): the cutover, bidding (a text create needs a manual bid) and its own flag. */
  it.each([
    [{ cutover: true, bidding: true, textAds: true }, true],
    [{ cutover: true, bidding: true, textAds: false }, false],
    [{ cutover: true, bidding: false, textAds: true }, false],
    [{ cutover: false, bidding: true, textAds: true }, false],
  ])('reports LinkedIn Text Ads (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInTextAds) return flags.textAds;
      if (flag === ServerFeatureFlag.CampaignServiceBidding) return flags.bidding;
      return flags.cutover;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInTextAdsEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn video ads (#5764 row 18): the cutover, the LinkedIn asset flag (the video is a brief asset) and its own flag. */
  it.each([
    [{ cutover: true, assets: true, video: true }, true],
    [{ cutover: true, assets: true, video: false }, false],
    [{ cutover: true, assets: false, video: true }, false],
    [{ cutover: false, assets: true, video: true }, false],
  ])('reports LinkedIn video ads (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInVideo) return flags.video;
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInAssets) return flags.assets;
      return flags.cutover;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInVideoAdsEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn target cost (campaign-service #674): bidding (the target travels inside `bidding`) and its own flag. */
  it.each([
    [{ bidding: true, targetCost: true }, true],
    [{ bidding: false, targetCost: true }, false],
  ])('reports LinkedIn target cost (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInTargetCost) return flags.targetCost;
      if (flag === ServerFeatureFlag.CampaignServiceBidding) return flags.bidding;
      return true;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInTargetCostEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn custom targeting (#5764 rows 8–11): the cutover and its own flag. Bidding plays no part. */
  it.each([
    [{ cutover: true, targeting: true }, true],
    [{ cutover: true, targeting: false }, false],
    [{ cutover: false, targeting: true }, false],
  ])('reports LinkedIn custom targeting (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceLinkedInTargeting ? flags.targeting : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInTargetingEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** Reddit targeting resolution (#6108 row 4): the cutover and its own flag. */
  it.each([
    [{ cutover: true, resolution: true }, true],
    [{ cutover: true, resolution: false }, false],
    [{ cutover: false, resolution: true }, false],
  ])('reports Reddit targeting resolution (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceRedditTargetingResolution ? flags.resolution : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).redditTargetingResolutionEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** Reddit placements, budget type and pixel list (#6108 row 5), one ad per variant (row 6), regions, cities and DMAs (row 7), and demographics (row 9), Google's location targeting mode (#6557) and countdown headline (#7529), Reddit target cost and cost cap (#7480), and the Reddit targeting search (D24): the cutover and each one's own flag. */
  it.each([
    ['redditSubCountryGeoEnabled', ServerFeatureFlag.CampaignServiceRedditSubCountryGeo],
    ['googleGeoTargetTypeEnabled', ServerFeatureFlag.CampaignServiceGoogleGeoTargetType],
    ['googleCountdownEnabled', ServerFeatureFlag.CampaignServiceGoogleCountdown],
    ['googleFrequencyCapEnabled', ServerFeatureFlag.CampaignServiceGoogleFrequencyCap],
    ['googleDemandGenChannelsEnabled', ServerFeatureFlag.CampaignServiceGoogleDemandGenChannels],
    ['googleCombinedAudiencesEnabled', ServerFeatureFlag.CampaignServiceGoogleCombinedAudiences],
    ['googleContentSuitabilityEnabled', ServerFeatureFlag.CampaignServiceGoogleContentSuitability],
    ['googleTrackingEnabled', ServerFeatureFlag.CampaignServiceGoogleTracking],
    ['googleTotalBudgetEnabled', ServerFeatureFlag.CampaignServiceGoogleTotalBudget],
    ['redditPlacementsEnabled', ServerFeatureFlag.CampaignServiceRedditPlacements],
    ['redditBudgetTypeEnabled', ServerFeatureFlag.CampaignServiceRedditDailyBudget],
    ['redditDemographicsEnabled', ServerFeatureFlag.CampaignServiceRedditGenderLanguageDayparting],
    ['redditPixelListEnabled', ServerFeatureFlag.CampaignServiceRedditPixelList],
    ['redditRetargetingAudienceCreateEnabled', ServerFeatureFlag.CampaignServiceRedditAudienceCreate],
    ['redditAdPerVariantEnabled', ServerFeatureFlag.CampaignServiceRedditAdPerVariant],
    ['redditBidStrategiesEnabled', ServerFeatureFlag.CampaignServiceRedditBidStrategies],
    ['redditAllowCommentsEnabled', ServerFeatureFlag.CampaignServiceRedditAllowComments],
    ['redditDisplayUrlEnabled', ServerFeatureFlag.CampaignServiceRedditDisplayUrl],
    ['redditAttributionWindowEnabled', ServerFeatureFlag.CampaignServiceRedditAttributionWindow],
    ['redditEventTrackersEnabled', ServerFeatureFlag.CampaignServiceRedditEventTrackers],
    ['redditExcludedSubCountryGeoEnabled', ServerFeatureFlag.CampaignServiceRedditSubCountryExclusions],
    ['redditNegativeKeywordsAtCreateEnabled', ServerFeatureFlag.CampaignServiceRedditNegativeKeywordsAtCreate],
    ['redditAdGroupBudgetsEnabled', ServerFeatureFlag.CampaignServiceRedditAdGroupBudgets],
    ['redditSpendCapEnabled', ServerFeatureFlag.CampaignServiceRedditSpendCap],
    ['redditLeadGenerationEnabled', ServerFeatureFlag.CampaignServiceRedditLeadGeneration],
    ['redditManualCpmCpvEnabled', ServerFeatureFlag.CampaignServiceRedditManualCpmCpv],
    ['redditAdCreativeUpdateEnabled', ServerFeatureFlag.CampaignServiceRedditAdCreativeUpdate],
    ['redditTargetingLookupEnabled', ServerFeatureFlag.CampaignServiceRedditTargetingLookup],
  ] as const)('reports %s from the cutover and %s', async (field, own) => {
    const read = async (cutover: boolean, enabled: boolean): Promise<boolean | undefined> => {
      isServerFeatureEnabled.mockImplementation((flag: unknown) => (flag === own ? enabled : cutover));
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
      return (await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1'))[field];
    };
    try {
      expect([await read(true, true), await read(true, false), await read(false, true)]).toEqual([true, false, false]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** Meta video ads (#6332): the cutover, the Meta assets flag and its own flag, all three. */
  it('reports metaVideoEnabled only with the cutover, the Meta assets flag and its own flag', async () => {
    const read = async (off: ServerFeatureFlag | null): Promise<boolean | undefined> => {
      isServerFeatureEnabled.mockImplementation((flag: unknown) => flag !== off);
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
      return (await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).metaVideoEnabled;
    };
    try {
      const offs = [null, ServerFeatureFlag.CampaignServiceMetaVideo, ServerFeatureFlag.CampaignServiceMetaAssets, ServerFeatureFlag.CampaignServiceCreate];
      const results = [];
      for (const off of offs) results.push(await read(off));
      expect(results).toEqual([true, false, false, false]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** A Meta option that needs another capability: a yes only with its own flag and that one's. */
  it.each([
    ['metaCarouselCardLinksEnabled', ServerFeatureFlag.CampaignServiceMetaCarouselCardLinks, ServerFeatureFlag.CampaignServiceMetaCarousel],
    ['metaLeadFormMediaEnabled', ServerFeatureFlag.CampaignServiceMetaLeadFormMedia, ServerFeatureFlag.CampaignServiceMetaLeadForms],
    ['metaCarouselVideoEnabled', ServerFeatureFlag.CampaignServiceMetaCarouselVideo, ServerFeatureFlag.CampaignServiceMetaVideo],
  ] as const)('reports %s only with %s and %s', async (field, own, needed) => {
    try {
      const results = [];
      for (const off of [null, own, needed]) {
        isServerFeatureEnabled.mockImplementation((flag: unknown) => flag !== off);
        proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
        results.push((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1'))[field]);
      }
      expect(results).toEqual([true, false, false]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** A Meta video ad's thumbnail (#8099): its own flag, and everything a video ad needs. */
  it('reports metaVideoThumbnailEnabled only with its own flag and video ads', async () => {
    const read = async (off: ServerFeatureFlag | null): Promise<boolean | undefined> => {
      isServerFeatureEnabled.mockImplementation((flag: unknown) => flag !== off);
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
      return (await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).metaVideoThumbnailEnabled;
    };
    try {
      const results = [];
      for (const off of [null, ServerFeatureFlag.CampaignServiceMetaVideoThumbnail, ServerFeatureFlag.CampaignServiceMetaVideo]) results.push(await read(off));
      expect(results).toEqual([true, false, false]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** Reddit video posts (#6108 row 8): the cutover, the Reddit assets flag (URL signing) and its own flag, all three. */
  it('reports redditVideoEnabled only with the cutover, the Reddit assets flag and its own flag', async () => {
    const read = async (off: ServerFeatureFlag | null): Promise<boolean | undefined> => {
      isServerFeatureEnabled.mockImplementation((flag: unknown) => flag !== off);
      proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
      return (await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).redditVideoEnabled;
    };
    try {
      const offs = [null, ServerFeatureFlag.CampaignServiceRedditVideo, ServerFeatureFlag.CampaignServiceRedditAssets, ServerFeatureFlag.CampaignServiceCreate];
      const results = [];
      for (const off of offs) results.push(await read(off));
      expect(results).toEqual([true, false, false, false]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** Reddit targeting exclusions (#6108 row 3): the cutover and its own flag. */
  it.each([
    [{ cutover: true, exclusions: true }, true],
    [{ cutover: true, exclusions: false }, false],
    [{ cutover: false, exclusions: true }, false],
  ])('reports Reddit targeting exclusions (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceRedditTargetingExclusions ? flags.exclusions : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).redditTargetingExclusionsEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** The Reddit conversion event (#6108 row 2): the cutover and its own flag. */
  it.each([
    [{ cutover: true, event: true }, true],
    [{ cutover: true, event: false }, false],
    [{ cutover: false, event: true }, false],
  ])('reports the Reddit conversion event (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceRedditConversionEvent ? flags.event : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).redditConversionEventEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn objective and conversions (#5764 rows 2 and 4): the cutover and its own flag. Bidding plays no part. */
  it.each([
    [{ cutover: true, conversions: true }, true],
    [{ cutover: true, conversions: false }, false],
    [{ cutover: false, conversions: true }, false],
  ])('reports LinkedIn objective and conversions (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceLinkedInConversions ? flags.conversions : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInConversionsEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn lead gen (campaign-service#664): the cutover and its own flag. */
  it.each([
    [{ cutover: true, leadGen: true }, true],
    [{ cutover: true, leadGen: false }, false],
    [{ cutover: false, leadGen: true }, false],
  ])('reports LinkedIn lead gen (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => (flag === ServerFeatureFlag.CampaignServiceLinkedInLeadGen ? flags.leadGen : flags.cutover));
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInLeadGenEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn carousel ads (campaign-service#665): the cutover, the LinkedIn asset flag (each card image is a brief asset) and its own flag. */
  it.each([
    [{ cutover: true, assets: true, carousel: true }, true],
    [{ cutover: true, assets: true, carousel: false }, false],
    [{ cutover: true, assets: false, carousel: true }, false],
    [{ cutover: false, assets: true, carousel: true }, false],
  ])('reports LinkedIn carousel ads (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInCarousel) return flags.carousel;
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInAssets) return flags.assets;
      return flags.cutover;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInCarouselEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn document ads (campaign-service#665): the cutover, the LinkedIn asset flag (the PDF is a brief asset) and its own flag. */
  it.each([
    [{ cutover: true, assets: true, document: true }, true],
    [{ cutover: true, assets: true, document: false }, false],
    [{ cutover: true, assets: false, document: true }, false],
    [{ cutover: false, assets: true, document: true }, false],
  ])('reports LinkedIn document ads (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInDocument) return flags.document;
      if (flag === ServerFeatureFlag.CampaignServiceLinkedInAssets) return flags.assets;
      return flags.cutover;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInDocumentEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** Boosting a LinkedIn post (campaign-service#673): the create cutover and its own flag; no asset path, since nothing is uploaded. */
  it.each([
    [{ cutover: true, boost: true }, true],
    [{ cutover: true, boost: false }, false],
    [{ cutover: false, boost: true }, false],
  ])('reports LinkedIn boost (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => (flag === ServerFeatureFlag.CampaignServiceLinkedInBoost ? flags.boost : flags.cutover));
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInBoostEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn delivery options (campaign-service#667): the create cutover and its own flag, like the boost above. */
  it.each([
    [{ cutover: true, delivery: true }, true],
    [{ cutover: true, delivery: false }, false],
    [{ cutover: false, delivery: true }, false],
  ])('reports LinkedIn delivery options (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceLinkedInDeliveryOptions ? flags.delivery : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInDeliveryOptionsEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn creative rotation (campaign-service#963): the create cutover and its own flag, like the delivery options above. */
  it.each([
    [{ cutover: true, rotation: true }, true],
    [{ cutover: true, rotation: false }, false],
    [{ cutover: false, rotation: true }, false],
  ])('reports LinkedIn creative rotation (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceLinkedInCreativeRotation ? flags.rotation : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInCreativeRotationEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn traffic with a manual bid (campaign-service#676): the create cutover and its own flag. */
  it.each([
    [{ cutover: true, flag: true }, true],
    [{ cutover: true, flag: false }, false],
    [{ cutover: false, flag: true }, false],
  ])('reports LinkedIn traffic with a manual bid (%o) as %s', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) =>
      flag === ServerFeatureFlag.CampaignServiceLinkedInTrafficManualBid ? flags.flag : flags.cutover
    );
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      expect((await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).linkedInTrafficManualBidEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** LinkedIn Engagement and permanent-location targeting (campaign-service#836, #837): the create cutover alone. */
  it.each([
    [{ create: true, briefs: true, jobs: true, others: false }, true],
    [{ create: false, briefs: true, jobs: true, others: true }, false],
  ])('reports LinkedIn Engagement and the location facet from the cutover alone (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      return flags.others;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });
    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');
      expect([result.linkedInEngagementEnabled, result.linkedInLocationFacetEnabled]).toEqual([expected, expected]);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** The LinkedIn daily-cap capability (#5774): the create cutover alone, like the targeting edit above. */
  it.each([
    [{ create: true, briefs: true, jobs: true, others: false }, true],
    [{ create: false, briefs: true, jobs: true, others: true }, false],
  ])('reports the LinkedIn daily-cap capability from the cutover alone (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      return flags.others;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.linkedInDailyCapEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  /** The Microsoft upload capability: the cutover AND its own flag, and not any sibling's. */
  it.each([
    [{ create: true, briefs: true, jobs: true, microsoft: true, others: false }, true],
    [{ create: true, briefs: true, jobs: true, microsoft: false, others: true }, false],
    [{ create: false, briefs: true, jobs: true, microsoft: true, others: false }, false],
    [{ create: true, briefs: false, jobs: true, microsoft: true, others: false }, false],
  ])('reports the Microsoft upload capability from the cutover and the Microsoft-assets flag (%o)', async (flags, expected) => {
    isServerFeatureEnabled.mockImplementation((flag: unknown) => {
      if (flag === ServerFeatureFlag.CampaignServiceCreate) return flags.create;
      if (flag === ServerFeatureFlag.CampaignServiceBriefs) return flags.briefs;
      if (flag === ServerFeatureFlag.CampaignServiceJobs) return flags.jobs;
      if (flag === ServerFeatureFlag.CampaignServiceMicrosoftAssets) return flags.microsoft;
      if (
        flag === ServerFeatureFlag.CampaignServiceGoogleAssets ||
        flag === ServerFeatureFlag.CampaignServiceRedditAssets ||
        flag === ServerFeatureFlag.CampaignServiceMetaAssets
      )
        return flags.others;
      return false;
    });
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }] });

    try {
      const result = await new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1');

      expect(result.microsoftAssetUploadEnabled).toBe(expected);
    } finally {
      isServerFeatureEnabled.mockImplementation(() => false);
    }
  });

  // A TRUNCATED list is worse than an error, which is what failOnPartial buys. The caller cannot
  // tell a short list from a complete one, and the campaigns missing from it are live and
  // spending — so a page-two failure must propagate rather than quietly return page one.
  it('throws rather than returning a truncated list when a later page fails', async () => {
    proxyRequest.mockResolvedValueOnce({ resources: [{ data: doc() }], page_token: 'p2' }).mockRejectedValue(new Error('query service unavailable'));

    await expect(new CampaignServiceClient().listBriefCampaigns(req, 'tlf', 'b-1')).rejects.toThrow();
  });

  // Refused rather than defaulted: a query missing either scope either fails authorization or
  // widens past the brief the caller asked about.
  it.each([
    ['no project', '', 'b-1'],
    ['no brief id', 'tlf', ''],
  ])('refuses a request with %s without calling the query service', async (_label, slug, brief) => {
    isServerFeatureEnabled.mockImplementation(() => false);

    const result = await new CampaignServiceClient().listBriefCampaigns(req, slug, brief);

    expect(proxyRequest).not.toHaveBeenCalled();
    // possiblyStale TRUE on a refusal: nothing was queried, so the empty list must not assert
    // that the brief has no campaigns.
    expect(result).toEqual({
      campaigns: [],
      possiblyStale: true,
      statusToggleEnabled: false,
      demandGenEnabled: true,
      googleChannelsEnabled: false,
      googleCreativeEnabled: false,
      // TRUE with every flag off, unlike its Google sibling: both creators author the promoted
      // post since #3432, so the capability no longer tracks the cutover (`canCreateRedditCreative`).
      redditCreativeEnabled: true,
      redditAssetUploadEnabled: false,
      // OFF with every flag off: only campaign-service reads a per-campaign pixel (#3484).
      redditConversionPixelEnabled: false,
      redditConversionEventEnabled: false,
      redditTargetingExclusionsEnabled: false,
      redditSubCountryGeoEnabled: false,
      redditTargetingLookupEnabled: false,
      redditBidStrategiesEnabled: false,
      googleGeoTargetTypeEnabled: false,
      googleCountdownEnabled: false,
      googleFrequencyCapEnabled: false,
      googleDemandGenChannelsEnabled: false,
      googleCombinedAudiencesEnabled: false,
      googleContentSuitabilityEnabled: false,
      googleTrackingEnabled: false,
      googleTotalBudgetEnabled: false,
      redditTargetingResolutionEnabled: false,
      redditPlacementsEnabled: false,
      redditBudgetTypeEnabled: false,
      redditAdPerVariantEnabled: false,
      redditDemographicsEnabled: false,
      redditVideoEnabled: false,
      redditCarouselEnabled: false,
      redditPixelListEnabled: false,
      redditRetargetingAudienceCreateEnabled: false,
      redditAllowCommentsEnabled: false,
      redditDisplayUrlEnabled: false,
      redditAttributionWindowEnabled: false,
      redditEventTrackersEnabled: false,
      redditExcludedSubCountryGeoEnabled: false,
      redditNegativeKeywordsAtCreateEnabled: false,
      redditAdGroupBudgetsEnabled: false,
      redditSpendCapEnabled: false,
      redditLeadGenerationEnabled: false,
      redditManualCpmCpvEnabled: false,
      googleAssetUploadEnabled: false,
      metaCreativeEnabled: false,
      metaAssetUploadEnabled: false,
      linkedInAssetUploadEnabled: false,
      linkedInTargetingEditEnabled: false,
      linkedInAccountSelectionEnabled: false,
      linkedInDailyCapEnabled: false,
      linkedInVariantCopyEnabled: false,
      linkedInCallToActionEnabled: false,
      linkedInTextAdsEnabled: false,
      linkedInVideoAdsEnabled: false,
      linkedInTargetCostEnabled: false,
      linkedInTargetingEnabled: false,
      linkedInConversionsEnabled: false,
      linkedInLeadGenEnabled: false,
      linkedInCarouselEnabled: false,
      linkedInDocumentEnabled: false,
      linkedInBoostEnabled: false,
      linkedInDeliveryOptionsEnabled: false,
      linkedInTrafficManualBidEnabled: false,
      linkedInEngagementEnabled: false,
      linkedInLocationFacetEnabled: false,
      linkedInCreativeRotationEnabled: false,
      linkedInExtraTargetingFacetsEnabled: false,
      linkedInScheduleUpdateEnabled: false,
      redditScheduleUpdateEnabled: false,
      googleScheduleUpdateEnabled: false,
      metaScheduleUpdateEnabled: false,
      redditTargetingUpdateEnabled: false,
      redditEntityStatusEnabled: false,
      redditAdCreativeUpdateEnabled: false,
      redditKeywordAddEnabled: false,
      googleKeywordAddEnabled: false,
      metaAdAddEnabled: false,
      googleBidStrategyUpdateEnabled: false,
      googleNegativeKeywordRemoveEnabled: false,
      microsoftAssetUploadEnabled: false,
      // OFF with every flag off: bidding needs the create cutover AND its own flag (#3299).
      biddingEnabled: false,
      // OFF with every flag off, on the same terms: Microsoft dates need the cutover AND their flag (#409).
      microsoftScheduleEnabled: false,
      microsoftNegativeKeywordsEnabled: false,
      twitterGeoTargetsEnabled: false,
      // OFF with every flag off: X create needs the create cutover AND its own flag.
      twitterCreateEnabled: false,
      metaInstagramDsaEnabled: false,
      metaAudienceTargetingEnabled: false,
      metaCallToActionEnabled: false,
      metaConversionEventEnabled: false,
      metaOptimizationGoalEnabled: false,
      metaMoreOptimizationGoalsEnabled: false,
      metaWebsiteLeadsEnabled: false,
      metaAttributionSettingEnabled: false,
      metaInterestTargetingEnabled: false,
      metaBehaviorTargetingEnabled: false,
      metaLocaleTargetingEnabled: false,
      metaRegionTargetingEnabled: false,
      metaDeviceTargetingEnabled: false,
      metaOsTargetingEnabled: false,
      metaAdScheduleEnabled: false,
      metaFrequencyCapEnabled: false,
      metaCarouselEnabled: false,
      metaCarouselCardLinksEnabled: false,
      metaCarouselVideoEnabled: false,
      metaLeadFormMediaEnabled: false,
      metaPixelListEnabled: false,
      metaInstagramAccountListEnabled: false,
      metaAudienceEstimateEnabled: false,
      metaSpendCapEnabled: false,
      metaBrandSafetyEnabled: false,
      metaAdvantageCreativeEnabled: false,
      metaAdvantagePlacementsEnabled: false,
      metaCampaignBudgetEnabled: false,
      metaAdvantagePlusEnabled: false,
      metaSpecialAdCategoriesEnabled: false,
      metaValueBiddingEnabled: false,
      metaCustomConversionEnabled: false,
      metaDynamicCreativeEnabled: false,
      metaBoostPostEnabled: false,
      metaMessageAppEnabled: false,
      metaCallAdsEnabled: false,
      metaCostCapEnabled: false,
      metaMorePlacementsEnabled: false,
      metaStoryImageEnabled: false,
      metaAdSetsEnabled: false,
      metaVideoEnabled: false,
      metaVideoThumbnailEnabled: false,
      googleAudienceSegmentsEnabled: false,
      googleGeoSearchEnabled: false,
      multiCampaignPlatforms: [],
    });
  });
});

describe('CampaignServiceClient.getBriefMetrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * The window is the proxy's FIFTH argument, which is `query`. The SIXTH is the request body.
   * Passing it in the body position sends NO query string and raises no type error — both
   * parameters are optional and loosely typed — so campaign-service would apply per-platform
   * defaults while the caller believed it had asked for a window.
   *
   * Asserted positionally rather than with `objectContaining`, because the defect this pins is
   * entirely about WHICH position the value lands in.
   */
  it('sends the window as a query parameter, not a body', async () => {
    proxyRequest.mockResolvedValue({ brief_id: 'b-1', window: 'last_7_days', rows: [], ok_count: 0, action_items: [] });

    await new CampaignServiceClient().getBriefMetrics(req, 'cncf', 'b-1', 'last_7_days');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/briefs/b-1/metrics', 'GET', { window: 'last_7_days' });
    // The body position must be EMPTY. Without this the previous assertion still passes when a
    // future edit adds a body, and the query would keep working while the body silently shipped.
    expect(proxyRequest.mock.calls[0]).toHaveLength(5);
  });

  /**
   * Omitted, not defaulted to `last_30_days`. campaign-service resolves the default PER ROW —
   * `last_7_days` for X Ads, `last_30_days` elsewhere — and an explicit window overrides that for
   * every row, so defaulting here would DISCARD the fallback and turn a servable X row into an
   * `unsupported` one rather than failing outright.
   */
  it('sends no window at all when the caller specifies none', async () => {
    proxyRequest.mockResolvedValue({ brief_id: 'b-1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] });

    await new CampaignServiceClient().getBriefMetrics(req, 'cncf', 'b-1');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/briefs/b-1/metrics', 'GET', undefined);
  });

  /** Both segments are encoded: an unencoded slug would silently change the path. */
  it('encodes both path segments', async () => {
    proxyRequest.mockResolvedValue({ brief_id: 'b/1', window: 'last_30_days', rows: [], ok_count: 0, action_items: [] });

    await new CampaignServiceClient().getBriefMetrics(req, 'a b', 'b/1');

    expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b/briefs/b%2F1/metrics');
  });

  /**
   * An empty segment makes `/projects//briefs//metrics` — a DIFFERENT route that 404s at the
   * gateway. A caller cannot tell that from campaign-service answering "no such brief", so the
   * request is refused before it is sent rather than after.
   */
  it.each([
    ['no project', '', 'b-1'],
    ['no brief id', 'cncf', ''],
  ])('refuses a request with %s without calling the proxy', async (_label, slug, brief) => {
    await expect(new CampaignServiceClient().getBriefMetrics(req, slug, brief)).rejects.toThrow(/requires both the project and the brief/);

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  /**
   * `conversions` and the `no_conversions` rule are part of the contract and must survive the
   * round trip. Both were MISSING from the first version of these types: the fidelity check that
   * approved them compared against a campaign-service worktree parked on an older feature branch
   * rather than against `origin/main`, so it confirmed an outdated contract.
   *
   * `conversions` is FRACTIONAL and OPTIONAL, and those two properties are the whole point.
   * Absent means "this channel does not report it" — X and email never do, and Meta and Reddit do
   * only for a conversions campaign campaign-service created while their flag is on — which
   * is not a measured 0, so a consumer must not default it. And 0.4 of a conversion is real under
   * data-driven attribution, so it must not be rounded or floored to zero.
   */
  it('preserves a fractional conversions value and the no_conversions rule', async () => {
    proxyRequest.mockResolvedValue({
      brief_id: 'b-1',
      window: 'last_30_days',
      rows: [
        {
          campaign_id: 'c-1',
          platform: 'google-ads',
          status: 'ok',
          metrics: {
            campaign_id: 'c-1',
            platform_campaign_id: 'p-1',
            window: 'last_30_days',
            impressions: 1840,
            clicks: 212,
            cost_micros: 1284000,
            ctr: 0.1152,
            conversions: 0.4,
          },
          pacing: { pct: 94.2, label: 'normal' },
        },
        // This Reddit row reports no campaign-level conversion count (not a flagged conversions
        // campaign), so the field is ABSENT here — not zero. The two rows together are what make the distinction assertable.
        {
          campaign_id: 'c-2',
          platform: 'reddit-ads',
          status: 'ok',
          metrics: { campaign_id: 'c-2', platform_campaign_id: 'p-2', window: 'last_30_days', impressions: 10, clicks: 1, cost_micros: 0, ctr: 0.1 },
          pacing: { label: 'unknown' },
        },
      ],
      ok_count: 2,
      action_items: [
        {
          rule: 'no_conversions',
          priority: 'MED',
          campaign_id: 'c-1',
          platform: 'google-ads',
          issue: 'No conversions recorded',
          action: 'Check conversion tracking',
        },
      ],
    });

    const result = await new CampaignServiceClient().getBriefMetrics(req, 'cncf', 'b-1');

    // Neither rounded nor floored to 0 — 0.4 of a conversion is a real value.
    expect(result.rows[0].metrics?.conversions).toBe(0.4);
    // ABSENT stays absent. Defaulting it to 0 would claim Reddit measured zero conversions.
    expect(result.rows[1].metrics?.conversions).toBeUndefined();
    expect(result.action_items[0].rule).toBe('no_conversions');
  });

  /**
   * Pins the two fields against the SHARED TYPES rather than against this file's own fixture.
   *
   * The test above cannot do that job: server specs are typechecked by nothing — `tsconfig.spec.json`
   * includes only `src/app/**` — and `proxyRequest` is an untyped `vi.fn()`, so deleting
   * `conversions` and `no_conversions` from the interfaces leaves it green. That is precisely how
   * both fields went missing in the first place, and a test that cannot detect their removal is
   * not coverage.
   *
   * So this reads the declarations as TEXT. Crude, but it is the only assertion here that fails
   * when the type loses the field, and the failure names what to restore.
   */
  it('keeps conversions and the no_conversions rule declared in the shared types', () => {
    const declarations = readFileSync(new URL('../../../../../packages/shared/src/interfaces/campaign.interface.ts', import.meta.url), 'utf8');

    // Optional, because ABSENT means "this channel does not report it" and is not a measured 0.
    expect(declarations).toContain('conversions?: number;');
    // The fifth rule. campaign-service can return it, so an exhaustive consumer that has never
    // heard of it would drop or mishandle a real action item.
    // Declared through the `BriefMetricsActionRule` union, which `BriefMetricsActionItem.rule` uses.
    expect(declarations).toMatch(/type BriefMetricsActionRule = .*'no_conversions'/);
    expect(declarations).toContain('rule: BriefMetricsActionRule;');
  });

  /**
   * The row shape is returned VERBATIM. A failed row carries no `metrics`, and this client must
   * not zero-fill it on the way through — that substitution is what turns an outage into a
   * measured zero, and it is the whole reason the row carries a status.
   */
  it('passes a failed row through without inventing metrics for it', async () => {
    proxyRequest.mockResolvedValue({
      brief_id: 'b-1',
      window: 'last_30_days',
      rows: [
        {
          campaign_id: 'c-1',
          platform: 'linkedin-ads',
          status: 'ok',
          metrics: {
            campaign_id: 'c-1',
            platform_campaign_id: 'p-1',
            window: 'last_30_days',
            impressions: 1840,
            clicks: 212,
            cost_micros: 1284000,
            ctr: 0.1152,
          },
          pacing: { pct: 94.2, label: 'normal' },
        },
        { campaign_id: 'c-2', platform: 'reddit-ads', status: 'failed', reason: 'the platform read failed' },
      ],
      ok_count: 1,
      action_items: [],
    });

    const result = await new CampaignServiceClient().getBriefMetrics(req, 'cncf', 'b-1');

    expect(result.rows[1].metrics).toBeUndefined();
    expect(result.rows[1].status).toBe('failed');
    // ok_count must survive too: it is what tells a consumer that an empty action_items list
    // covers only 1 of the 2 campaigns.
    expect(result.ok_count).toBe(1);
    expect(result.rows).toHaveLength(2);
  });
});

describe('CampaignServiceClient.getCampaignMetrics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const METRICS = {
    campaign_id: 'c-1',
    platform_campaign_id: 'p-1',
    window: 'last_30_days',
    impressions: 1840,
    clicks: 212,
    cost_micros: 1284000,
    ctr: 0.1152,
  };

  /** Fifth argument, which is `query`, with the body position left empty — as `getBriefMetrics` pins. */
  it('sends the window as a query parameter, not a body', async () => {
    proxyRequest.mockResolvedValue({ ...METRICS, window: 'last_7_days' });

    await new CampaignServiceClient().getCampaignMetrics(req, 'cncf', 'b-1', 'c-1', 'last_7_days');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/briefs/b-1/campaigns/c-1/metrics', 'GET', {
      window: 'last_7_days',
    });
    expect(proxyRequest.mock.calls[0]).toHaveLength(5);
  });

  /**
   * Omitted, not defaulted: upstream gives X Ads `last_7_days` when no window is named, and an
   * explicit `last_30_days` would turn that read into a 400 on the single-campaign endpoint.
   */
  it('sends no window at all when the caller specifies none', async () => {
    proxyRequest.mockResolvedValue(METRICS);

    await new CampaignServiceClient().getCampaignMetrics(req, 'cncf', 'b-1', 'c-1');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/briefs/b-1/campaigns/c-1/metrics', 'GET', undefined);
  });

  it('encodes every path segment', async () => {
    proxyRequest.mockResolvedValue(METRICS);

    await new CampaignServiceClient().getCampaignMetrics(req, 'a b', 'b/1', 'c?1');

    expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/metrics');
  });

  it.each([
    ['no project', '', 'b-1', 'c-1'],
    ['no brief id', 'cncf', '', 'c-1'],
    ['no campaign id', 'cncf', 'b-1', ''],
  ])('refuses a request with %s without calling the proxy', async (_label, slug, brief, campaign) => {
    await expect(new CampaignServiceClient().getCampaignMetrics(req, slug, brief, campaign)).rejects.toBeInstanceOf(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });

  /** Returned verbatim: an absent `conversions` stays absent rather than becoming a measured 0. */
  it('returns the measurement unchanged, leaving an unreported conversions count absent', async () => {
    proxyRequest.mockResolvedValue(METRICS);

    const result = await new CampaignServiceClient().getCampaignMetrics(req, 'cncf', 'b-1', 'c-1');

    expect(result).toEqual(METRICS);
    expect(result.conversions).toBeUndefined();
  });

  /** An upstream refusal (400 unsupported platform, 409 not measurable) is thrown for the error middleware, not mapped to data. */
  it('lets an upstream refusal propagate', async () => {
    const refusal = new MicroserviceError("metrics reads are not supported for this campaign's platform", 400, 'BAD_REQUEST', {
      operation: 'campaign_metrics_read',
      service: 'campaign_service',
    });
    proxyRequest.mockRejectedValue(refusal);

    await expect(new CampaignServiceClient().getCampaignMetrics(req, 'cncf', 'b-1', 'c-1')).rejects.toBe(refusal);
  });
});

/**
 * Wire-shape coverage for the two insight reads.
 *
 * The controller's tests mock these methods wholesale, so nothing there can see what actually
 * reaches the proxy. A path typo, a dropped `encodeURIComponent`, or `window` sliding from the
 * fifth argument (query) to the sixth (body) would leave that suite entirely green while the
 * request went somewhere else — or went out with no window at all, and campaign-service quietly
 * applied its own default instead of the one the caller asked for. Neither raises a type error:
 * both parameters are optional and loosely typed.
 */
describe('CampaignServiceClient google ads insight reads', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const keywordsResult = { window: 'last_30_days', rows: [], row_count: 0, truncated: false };
  const audienceResult = { window: 'last_30_days', buckets: [], bucket_count: 0 };

  describe('HubSpot UTM transport', () => {
    it('adds the campaigns a broad search finds that name the event, as related campaigns (#6505)', async () => {
      const europe2028 = { id: '1', name: 'Kubecon Cloudnativecon Europe 2028', utm: 'eu-2028' };
      proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, _path: unknown, _method: unknown, query: { q: string }) =>
        query.q === 'Kubecon'
          ? {
              campaigns: [europe2028, { id: '2', name: 'KubeCon-EU-2027', utm: 'eu-2027' }, { id: '3', name: 'KubeCon-NA-2026', utm: 'na-2026' }],
              capped: true,
            }
          : { campaigns: [europe2028], capped: false }
      );

      const { payload, related } = await new CampaignServiceClient().searchHubSpotCampaignsForEvent(req, 'cncf', 'Kubecon Cloudnativecon Europe');

      // The event search's answer comes back as it was; the broad search only adds related campaigns.
      expect(payload).toEqual({ campaigns: [europe2028], capped: false });
      expect(related.map((c) => c.name)).toEqual(['KubeCon-EU-2027']);
    });

    it('returns the event search answer and no related campaigns when the broad search fails', async () => {
      proxyRequest.mockImplementation(async (_req: unknown, _svc: unknown, _path: unknown, _method: unknown, query: { q: string }) => {
        if (query.q === 'Kubecon') throw new Error('campaign-service unavailable');
        return { campaigns: [{ id: '1', name: 'Kubecon Cloudnativecon Europe 2028' }], capped: false };
      });

      const { payload, related } = await new CampaignServiceClient().searchHubSpotCampaignsForEvent(req, 'cncf', 'Kubecon Cloudnativecon Europe');

      expect(payload.campaigns.map((c) => c.name)).toEqual(['Kubecon Cloudnativecon Europe 2028']);
      expect(related).toEqual([]);
    });

    // These two are the ONE place in this service where argument POSITION carries meaning that
    // typechecking cannot: `q` must be the fifth argument (query) and `{ name }` the sixth
    // (body). A swap compiles cleanly, and the controller specs mock this layer -- so a POST
    // carrying its payload in the query position would send no body at all and reach upstream
    // as a request naming no campaign, with nothing failing until a live call.
    it('sends the search term as a QUERY parameter, not a body', async () => {
      proxyRequest.mockResolvedValue({ campaigns: [] });

      await new CampaignServiceClient().searchHubSpotCampaigns(req, 'cncf', 'KubeCon NA 2026');

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/connection-hubspot/campaigns', 'GET', {
        q: 'KubeCon NA 2026',
      });
      // Arity pins the position: a sixth argument here would be a body on a GET.
      expect(proxyRequest.mock.calls[0]).toHaveLength(5);
    });

    it.each([
      ['an empty object', {}],
      ['a missing id', { name: 'KubeCon NA 2026' }],
      ['a blank id', { id: '', name: 'KubeCon NA 2026' }],
      ['a missing name', { id: 'c-1' }],
    ])('refuses %s rather than reporting a fabricated create', async (_label, body) => {
      // toUtmCreateResult hard-codes `created: true`, so an unvalidated 2xx would report a campaign
      // that may not exist -- and the UI then blocks Create for it, telling the operator it worked
      // while leaving them unable to retry. A non-idempotent create must not be inferred from a
      // status code alone.
      proxyRequest.mockResolvedValue(body);

      await expect(new CampaignServiceClient().createHubSpotCampaign(req, 'cncf', 'KubeCon NA 2026')).rejects.toThrow(/no usable campaign/i);
    });

    it.each([
      ['a whitespace-only id', { id: '   ', name: 'KubeCon NA 2026' }],
      ['a whitespace-only name', { id: 'c-1', name: '  ' }],
    ])('refuses %s rather than reporting a create', async (_label, created) => {
      // Copilot: the guard tested `id === ''` and only type-checked `name`, so a whitespace-only
      // value passed and a malformed 2xx became `created: true` -- permanently suppressing another
      // create while displaying a blank campaign name. Upstream's contract is non-whitespace.
      proxyRequest.mockResolvedValue(created);

      await expect(new CampaignServiceClient().createHubSpotCampaign(req, 'cncf', 'KubeCon NA 2026')).rejects.toThrow(/no usable campaign/i);
    });

    it('accepts a well-formed create response', async () => {
      proxyRequest.mockResolvedValue({ id: 'c-1', name: 'KubeCon NA 2026', utm: 'tok' });

      await expect(new CampaignServiceClient().createHubSpotCampaign(req, 'cncf', 'KubeCon NA 2026')).resolves.toMatchObject({ id: 'c-1' });
    });

    it('sends the campaign name as a BODY, not a query parameter', async () => {
      // A COMPLETE response: the create path now validates id and name, so a fixture missing
      // either would fail for a reason unrelated to argument placement.
      proxyRequest.mockResolvedValue({ id: 'c-1', name: 'KubeCon NA 2026' });

      await new CampaignServiceClient().createHubSpotCampaign(req, 'cncf', 'KubeCon NA 2026');

      const call = proxyRequest.mock.calls[0];
      expect(call[3]).toBe('POST');
      // Fifth is the QUERY and must be empty; sixth is the BODY and must carry the name.
      expect(call[4]).toBeUndefined();
      expect(call[5]).toEqual({ name: 'KubeCon NA 2026' });
    });
  });

  describe('getGoogleAdsKeywords', () => {
    it('sends the window as a query parameter, not a body', async () => {
      proxyRequest.mockResolvedValue(keywordsResult);

      await new CampaignServiceClient().getGoogleAdsKeywords(req, 'cncf', 'last_7_days');

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/google-ads/keywords', 'GET', { window: 'last_7_days' });
      // The body position must be EMPTY. Without this the assertion above still passes when a
      // future edit adds a body, and the query would keep working while the body silently shipped.
      expect(proxyRequest.mock.calls[0]).toHaveLength(5);
    });

    /**
     * Omitted rather than defaulted here, so campaign-service applies its own documented default
     * (`last_30_days`). Defaulting in this client would hard-code a value the service is free to
     * change, and the two would drift apart silently.
     */
    it('sends no window at all when the caller specifies none', async () => {
      proxyRequest.mockResolvedValue(keywordsResult);

      await new CampaignServiceClient().getGoogleAdsKeywords(req, 'cncf');

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/google-ads/keywords', 'GET', undefined);
    });

    /** An unencoded slug would silently change the path rather than fail. */
    it('encodes the project segment', async () => {
      proxyRequest.mockResolvedValue(keywordsResult);

      await new CampaignServiceClient().getGoogleAdsKeywords(req, 'a b/c');

      expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b%2Fc/google-ads/keywords');
    });

    /**
     * An empty segment makes `/projects//google-ads/keywords` — a DIFFERENT route that 404s at
     * the gateway, which a caller cannot tell apart from campaign-service saying the project has
     * no keywords. Refused before it is sent rather than after.
     */
    it('refuses an empty project without calling the proxy', async () => {
      await expect(new CampaignServiceClient().getGoogleAdsKeywords(req, '')).rejects.toThrow(/requires the project/);

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('getGoogleAdsAudience', () => {
    it('sends the window as a query parameter, not a body', async () => {
      proxyRequest.mockResolvedValue(audienceResult);

      await new CampaignServiceClient().getGoogleAdsAudience(req, 'cncf', 'last_14_days');

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/google-ads/audience', 'GET', { window: 'last_14_days' });
      expect(proxyRequest.mock.calls[0]).toHaveLength(5);
    });

    it('sends no window at all when the caller specifies none', async () => {
      proxyRequest.mockResolvedValue(audienceResult);

      await new CampaignServiceClient().getGoogleAdsAudience(req, 'cncf');

      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/google-ads/audience', 'GET', undefined);
    });

    it('encodes the project segment', async () => {
      proxyRequest.mockResolvedValue(audienceResult);

      await new CampaignServiceClient().getGoogleAdsAudience(req, 'a b/c');

      expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b%2Fc/google-ads/audience');
    });

    it('refuses an empty project without calling the proxy', async () => {
      await expect(new CampaignServiceClient().getGoogleAdsAudience(req, '')).rejects.toThrow(/requires the project/);

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });
});

/**
 * Wire-shape coverage for the campaign-ref lookup and the keyword-action mutation.
 *
 * Same reasoning as the insight reads above, and the same blind spot: the controller suite
 * mocks both methods wholesale, so a wrong path, an unencoded segment, or an argument in the
 * wrong position stays green there. It matters more here than on the reads — one of these
 * MUTATES live campaigns, and `REMOVE` is irreversible.
 *
 * The query/body distinction is the trap in both directions. For a GET, a value in the body
 * position (sixth) sends no query string at all; for a POST, a payload in the query position
 * (fifth) sends no body — and neither raises a type error, because both parameters are optional
 * and loosely typed.
 */
describe('CampaignServiceClient campaign-ref and keyword actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('resolveGoogleAdsCampaign', () => {
    const resolution = { platform_campaign_id: '24183781329', matches: [], match_count: 0 };

    it('sends the platform campaign id as a query parameter on the campaign-ref path', async () => {
      proxyRequest.mockResolvedValue(resolution);

      await new CampaignServiceClient().resolveGoogleAdsCampaign(req, 'cncf', '24183781329');

      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        '/projects/cncf/google-ads/campaign-ref',
        'GET',
        {
          platform_campaign_id: '24183781329',
        },
        undefined,
        undefined,
        // No caller budget in this test -- the fan-out supplies one; everything else takes the
        // client default.
        undefined
      );
      // The body position must stay empty, for the reason the read methods document. Eight args
      // now: headers and options trail it so a caller can bound the call.
      expect(proxyRequest.mock.calls[0]).toHaveLength(8);
    });

    it('encodes the project segment', async () => {
      proxyRequest.mockResolvedValue(resolution);

      await new CampaignServiceClient().resolveGoogleAdsCampaign(req, 'a b/c', '555');

      expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b%2Fc/google-ads/campaign-ref');
    });

    it.each([
      ['no project', '', '555'],
      ['no platform campaign id', 'cncf', ''],
    ])('refuses a lookup with %s without calling the proxy', async (_label, slug, id) => {
      await expect(new CampaignServiceClient().resolveGoogleAdsCampaign(req, slug, id)).rejects.toThrow(
        /requires both the project and the platform campaign id/
      );

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('resolveMicrosoftAdsCampaign', () => {
    it('sends the id on the MICROSOFT campaign-ref path, with the caller budget', async () => {
      proxyRequest.mockResolvedValue({ platform_campaign_id: '413296582', matches: [], match_count: 0 });

      await new CampaignServiceClient().resolveMicrosoftAdsCampaign(req, 'cncf', '413296582', 1234);

      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        '/projects/cncf/microsoft-ads/campaign-ref',
        'GET',
        { platform_campaign_id: '413296582' },
        undefined,
        undefined,
        { timeoutMs: 1234 }
      );
    });

    it('refuses a lookup with no platform campaign id without calling the proxy', async () => {
      await expect(new CampaignServiceClient().resolveMicrosoftAdsCampaign(req, 'cncf', '')).rejects.toThrow(
        /requires both the project and the platform campaign id/
      );

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('applyKeywordActions', () => {
    const actions = [{ ad_group_id: '176216228', criterion_id: '305729261', action: 'PAUSE' as const }];
    const applied = { campaign_id: 'c-1', results: [], applied_count: 1 };

    it('POSTs the actions in the BODY position, not the query', async () => {
      proxyRequest.mockResolvedValue(applied);

      await new CampaignServiceClient().applyKeywordActions(req, 'cncf', 'b-1', 'c-1', actions);

      expect(proxyRequest).toHaveBeenCalledWith(
        req,
        'LFX_V2_CAMPAIGN_SERVICE',
        '/projects/cncf/briefs/b-1/campaigns/c-1/keyword-actions',
        'POST',
        undefined,
        {
          actions,
        },
        // Seventh and eighth: no custom headers, and no caller-supplied timeout in this test --
        // the fan-out passes its remaining budget here, everything else takes the client default.
        undefined,
        undefined
      );
      // Sixth argument present and fifth empty: swapping them would send the payload as a query
      // string with no body, which upstream reads as a request carrying no actions. Eight args
      // now -- headers and options trail the body so the fan-out can pass its remaining budget.
      expect(proxyRequest.mock.calls[0]).toHaveLength(8);
      expect(proxyRequest.mock.calls[0][4]).toBeUndefined();
    });

    it('encodes every path segment', async () => {
      proxyRequest.mockResolvedValue(applied);

      await new CampaignServiceClient().applyKeywordActions(req, 'a b', 'b/1', 'c 1', actions);

      expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b/briefs/b%2F1/campaigns/c%201/keyword-actions');
    });

    it.each([
      ['no project', '', 'b-1', 'c-1'],
      ['no brief', 'cncf', '', 'c-1'],
      ['no campaign', 'cncf', 'b-1', ''],
    ])('refuses a mutation with %s without calling the proxy', async (_label, slug, brief, campaign) => {
      await expect(new CampaignServiceClient().applyKeywordActions(req, slug, brief, campaign, actions)).rejects.toThrow(
        /requires the project, brief and campaign/
      );

      expect(proxyRequest).not.toHaveBeenCalled();
    });

    /**
     * Upstream declares MinLength(1), so an empty batch is a 400 round-trip. Refusing locally
     * matters beyond saving the call: answering an empty request as a success would tell a
     * caller their keywords were paused when no request was ever made.
     */
    it('refuses an empty action batch without calling the proxy', async () => {
      await expect(new CampaignServiceClient().applyKeywordActions(req, 'cncf', 'b-1', 'c-1', [])).rejects.toThrow(/at least one action/);

      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });
});

describe('fromBriefResponse — scraped hero and sponsors survive a reload', () => {
  // The write path persists event details with a `...details` spread while the read path
  // allow-lists fields, so the two diverge by construction: anything added to the brief is saved
  // and then silently dropped on restore. Hero and sponsors were exactly that — the preview and
  // onStageEmailSend omitted both modules in any session that restored a brief rather than
  // scraping it fresh, which is every session after the first.
  it('reads back heroImageUrl and sponsors', () => {
    const restored = fromBriefResponse(
      storedBrief({
        event_slug: 'kubecon-eu-2026',
        event_details: {
          name: 'KubeCon EU 2026',
          slug: 'kubecon-eu-2026',
          heroImageUrl: 'https://events.example/hero.png',
          sponsors: [
            { name: 'Acme', logoUrl: 'https://events.example/acme.png' },
            // No logo: an empty image module is worse than no module, so it is dropped —
            // mirroring planning-tab's own mapping.
            { name: 'NoLogo', logoUrl: '' },
          ],
        },
      })
    );

    expect(restored?.eventDetails?.heroImageUrl).toBe('https://events.example/hero.png');
    expect(restored?.eventDetails?.sponsors).toEqual([{ name: 'Acme', logoUrl: 'https://events.example/acme.png' }]);
  });

  it('returns an empty sponsor list rather than throwing on a malformed blob', () => {
    const restored = fromBriefResponse(
      storedBrief({
        event_slug: 'kubecon-eu-2026',
        event_details: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', sponsors: 'not-an-array' },
      })
    );

    expect(restored?.eventDetails?.sponsors).toEqual([]);
  });
});

describe('CampaignServiceClient account monitors', () => {
  const monitor = { account_id: 'x', days: 30, campaigns: [], action_items: [], totals: { spend: 0, impressions: 0, clicks: 0, campaign_count: 0 } };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['getGoogleAdsAccountMonitor', 'google-ads', '8666746580'],
    ['getLinkedInAdsAccountMonitor', 'linkedin-ads', '512345678'],
    ['getMetaAdsAccountMonitor', 'meta-ads', 'act_100000000000001'],
    ['getRedditAdsAccountMonitor', 'reddit-ads', 't2_abc123'],
    ['getMicrosoftAdsAccountMonitor', 'microsoft-ads', '187654321'],
    ['getTwitterAdsAccountMonitor', 'twitter-ads', '18ce54d4x5t'],
  ] as const)('%s GETs connection-%s/account-monitor with account_id and days as QUERY parameters', async (method, provider, accountId) => {
    proxyRequest.mockResolvedValueOnce(monitor);

    const result = await new CampaignServiceClient()[method](req, 'cncf', accountId, 14);

    expect(result).toBe(monitor);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', `/projects/cncf/connection-${provider}/account-monitor`, 'GET', {
      account_id: accountId,
      days: 14,
    });
    expect(proxyRequest.mock.calls[0]).toHaveLength(5);
  });

  it.each([
    ['getGoogleAdsAccountMonitor', 'google-ads', '8666746580'],
    ['getLinkedInAdsAccountMonitor', 'linkedin-ads', '512345678'],
    ['getMetaAdsAccountMonitor', 'meta-ads', 'act_100000000000001'],
    ['getRedditAdsAccountMonitor', 'reddit-ads', 't2_abc123'],
    ['getTwitterAdsAccountMonitor', 'twitter-ads', '18ce54d4x5t'],
  ] as const)('%s sends scope=account when asked (campaign-service#672)', async (method, provider, accountId) => {
    proxyRequest.mockResolvedValueOnce(monitor);

    await new CampaignServiceClient()[method](req, 'cncf', accountId, 14, 'account');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', `/projects/cncf/connection-${provider}/account-monitor`, 'GET', {
      account_id: accountId,
      days: 14,
      scope: 'account',
    });
  });

  it('omits account_id for a Google Ads monitor read with no account, so campaign-service picks it (#5622)', async () => {
    proxyRequest.mockResolvedValueOnce(monitor);

    await new CampaignServiceClient().getGoogleAdsAccountMonitor(req, 'tlf', undefined, 30);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/connection-google-ads/account-monitor', 'GET', { days: 30 });
  });

  it('omits account_id for a LinkedIn monitor read with no account, so campaign-service picks it (#5889)', async () => {
    proxyRequest.mockResolvedValueOnce(monitor);

    await new CampaignServiceClient().getLinkedInAdsAccountMonitor(req, 'tlf', undefined, 30);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/connection-linkedin-ads/account-monitor', 'GET', { days: 30 });
  });

  it.each(['getMetaAdsAccountMonitor', 'getRedditAdsAccountMonitor', 'getMicrosoftAdsAccountMonitor', 'getTwitterAdsAccountMonitor'] as const)(
    '%s refuses a read with no account, which campaign-service requires, without calling the proxy',
    async (method) => {
      const caught = await new CampaignServiceClient()[method](req, 'tlf', undefined as unknown as string, 30).catch((e: unknown) => e);

      expect((caught as ServiceValidationError).validationErrors[0].field).toBe('accountKey');
      expect(proxyRequest).not.toHaveBeenCalled();
    }
  );

  it('encodes the project as a path segment', async () => {
    proxyRequest.mockResolvedValueOnce(monitor);

    await new CampaignServiceClient().getRedditAdsAccountMonitor(req, 'a b/c', 't2_abc123', 30);

    expect(proxyRequest.mock.calls[0][2]).toBe('/projects/a%20b%2Fc/connection-reddit-ads/account-monitor');
  });

  it('encodes the project for the LinkedIn monitor and refuses an empty account', async () => {
    proxyRequest.mockResolvedValueOnce(monitor);

    await new CampaignServiceClient().getLinkedInAdsAccountMonitor(req, 'lf/ai', '512345678', 7);
    const caught = await new CampaignServiceClient().getLinkedInAdsAccountMonitor(req, 'tlf', '', 7).catch((e: unknown) => e);

    expect(proxyRequest.mock.calls[0][2]).toBe('/projects/lf%2Fai/connection-linkedin-ads/account-monitor');
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(ServiceValidationError);
  });

  it('refuses a path-climbing project without calling the proxy', async () => {
    await expect(new CampaignServiceClient().getMetaAdsAccountMonitor(req, '..', 'act_1', 30)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['', 't2_abc123', 'project'],
    ['cncf', '', 'accountKey'],
  ])('refuses project=%j account=%j without calling the proxy', async (project, accountId, field) => {
    const caught = await new CampaignServiceClient().getRedditAdsAccountMonitor(req, project, accountId, 30).catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe(field);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('GETs the project-scoped HubSpot monitor with only days, and no account', async () => {
    const hubspot = {
      days: 7,
      emails: [],
      action_items: [],
      totals: {},
      emails_checked: 0,
      emails_not_sent_in_window: 0,
      emails_unattributable: 0,
      emails_truncated: false,
    };
    proxyRequest.mockResolvedValueOnce(hubspot);

    const result = await new CampaignServiceClient().getHubSpotAccountMonitor(req, 'a b', 7);

    expect(result).toBe(hubspot);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%20b/connection-hubspot/account-monitor', 'GET', { days: 7 });
  });

  it('refuses an empty project for the HubSpot monitor without calling the proxy', async () => {
    await expect(new CampaignServiceClient().getHubSpotAccountMonitor(req, '', 30)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.getConnection', () => {
  const connection = { id: 'c1', project_id: 'cncf', account_id: '187654321', has_credentials: true, status: 'active' };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['linkedin-ads', 'meta-ads', 'reddit-ads', 'microsoft-ads', 'twitter-ads'] as const)(
    "GETs the project's own connection-%s with no query or body",
    async (provider) => {
      proxyRequest.mockResolvedValueOnce(connection);

      const result = await new CampaignServiceClient().getConnection(req, 'cncf', provider);

      expect(result).toBe(connection);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', `/projects/cncf/connection-${provider}`, 'GET');
    }
  );

  it('encodes the project as a path segment', async () => {
    proxyRequest.mockResolvedValueOnce(connection);

    await new CampaignServiceClient().getConnection(req, 'lf/ai', 'meta-ads');

    expect(proxyRequest.mock.calls[0][2]).toBe('/projects/lf%2Fai/connection-meta-ads');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().getConnection(req, '', 'reddit-ads').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure for the caller to classify', async () => {
    const upstream = new Error('404');
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().getConnection(req, 'cncf', 'linkedin-ads')).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.listGoogleAdsAccounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's Google Ads account discovery with no query or body", async () => {
    const accounts = { accounts: [{ id: '1000000001', label: 'CNCF Search' }] };
    proxyRequest.mockResolvedValueOnce(accounts);

    const result = await new CampaignServiceClient().listGoogleAdsAccounts(req, 'lf/ai');

    expect(result).toBe(accounts);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/connection-google-ads/accounts', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listGoogleAdsAccounts(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure untouched', async () => {
    const upstream = new Error('503');
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().listGoogleAdsAccounts(req, 'cncf')).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.listGoogleAdsConversionActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's conversion-action read with no query or body", async () => {
    const actions = { account_id: '1234567890', conversion_actions: [], conversion_action_count: 0 };
    proxyRequest.mockResolvedValueOnce(actions);

    const result = await new CampaignServiceClient().listGoogleAdsConversionActions(req, 'lf/ai');

    expect(result).toBe(actions);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/google-ads/conversion-actions', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listGoogleAdsConversionActions(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure untouched', async () => {
    const upstream = new Error('503');
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().listGoogleAdsConversionActions(req, 'cncf')).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.listGoogleAdsUserLists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's user-list read with no query or body", async () => {
    const lists = { account_id: '1234567890', user_lists: [], user_list_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(lists);

    const result = await new CampaignServiceClient().listGoogleAdsUserLists(req, 'lf/ai');

    expect(result).toBe(lists);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/google-ads/user-lists', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listGoogleAdsUserLists(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure untouched', async () => {
    const upstream = new Error('503');
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().listGoogleAdsUserLists(req, 'cncf')).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.listGoogleAdsSharedNegativeKeywordLists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's shared negative keyword list read with no query or body", async () => {
    const lists = { account_id: '1234567890', lists: [], list_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(lists);

    const result = await new CampaignServiceClient().listGoogleAdsSharedNegativeKeywordLists(req, 'lf/ai');

    expect(result).toBe(lists);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/google-ads/shared-negative-keyword-lists', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listGoogleAdsSharedNegativeKeywordLists(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listMetaCustomAudiences', () => {
  const audiences = { account_id: 'act_100000001', audiences: [], audience_count: 0, truncated: false };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's custom-audience read, the project encoded, with no query", async () => {
    proxyRequest.mockResolvedValueOnce(audiences);

    expect(await new CampaignServiceClient().listMetaCustomAudiences(req, 'lf/ai')).toBe(audiences);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/custom-audiences', 'GET', undefined);
  });

  it('passes a search as q', async () => {
    proxyRequest.mockResolvedValueOnce(audiences);

    await new CampaignServiceClient().listMetaCustomAudiences(req, 'cncf', 'KubeCon');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/meta-ads/custom-audiences', 'GET', { q: 'KubeCon' });
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listMetaCustomAudiences(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

/** The Reddit custom-audience read (#6108 row 1): wiring only. campaign-service takes no search, so none is sent. */
describe('CampaignServiceClient.listRedditCustomAudiences', () => {
  it("GETs the project's custom-audience read, the project encoded, with no query", async () => {
    const audiences = { account_id: 't2_acct', audiences: [], audience_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(audiences);

    expect(await new CampaignServiceClient().listRedditCustomAudiences(req, 'lf/ai')).toBe(audiences);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/reddit-ads/custom-audiences', 'GET');
  });
});

/** The Reddit retargeting audience create (#7567): wiring only. Sent once, as a POST with the payload. */
describe('CampaignServiceClient.createRedditRetargetingAudience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POSTs the payload to the project's retargeting-audience create, the project encoded", async () => {
    const payload = { name: 'Visitors', type: 'PIXEL_RETARGETING' as const, lookback_window_days: 30, conversion_events: ['PAGE_VISIT' as const] };
    const created = { account_id: 't2_acct', id: 'ca.1', name: 'Visitors', type: 'PIXEL_RETARGETING' };
    proxyRequest.mockResolvedValueOnce(created);

    expect(await new CampaignServiceClient().createRedditRetargetingAudience(req, 'lf/ai', payload)).toBe(created);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/reddit-ads/retargeting-audiences', 'POST', undefined, payload);
  });

  it('refuses an empty project without calling the proxy', async () => {
    const payload = { name: 'Visitors', type: 'PIXEL_RETARGETING' as const, lookback_window_days: 30, conversion_events: ['PAGE_VISIT' as const] };
    const caught = await new CampaignServiceClient().createRedditRetargetingAudience(req, '', payload).catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listRedditPixels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's pixel read, the project encoded", async () => {
    const pixels = { account_id: 't2_acct', pixels: [], pixel_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(pixels);

    expect(await new CampaignServiceClient().listRedditPixels(req, 'lf/ai')).toBe(pixels);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/reddit-ads/pixels', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listRedditPixels(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listLinkedInAudiences', () => {
  const audiences = { account_id: '500000001', audiences: [], audience_count: 0, truncated: false };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's audience read, the project encoded, naming an account only when given", async () => {
    proxyRequest.mockResolvedValue(audiences);

    expect(await new CampaignServiceClient().listLinkedInAudiences(req, 'lf/ai')).toBe(audiences);
    await new CampaignServiceClient().listLinkedInAudiences(req, 'cncf', '500000002');

    expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/linkedin-ads/audiences', 'GET', undefined);
    expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/linkedin-ads/audiences', 'GET', {
      account_id: '500000002',
    });
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listLinkedInAudiences(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listLinkedInLeadForms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's lead form read, the project encoded, naming an account only when given; never with no project", async () => {
    const forms = { account_id: '500000001', forms: [], form_count: 0 };
    proxyRequest.mockResolvedValue(forms);

    expect(await new CampaignServiceClient().listLinkedInLeadForms(req, 'lf/ai')).toBe(forms);
    await new CampaignServiceClient().listLinkedInLeadForms(req, 'cncf', '500000002');
    const caught = await new CampaignServiceClient().listLinkedInLeadForms(req, '').catch((e: unknown) => e);

    expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/linkedin-ads/lead-forms', 'GET', undefined);
    expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/linkedin-ads/lead-forms', 'GET', {
      account_id: '500000002',
    });
    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });
});

describe('CampaignServiceClient.listLinkedInConversions', () => {
  const conversions = { account_id: '500000001', conversions: [], conversion_count: 0 };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's conversion rule read, the project encoded, naming an account only when given", async () => {
    proxyRequest.mockResolvedValue(conversions);

    expect(await new CampaignServiceClient().listLinkedInConversions(req, 'lf/ai')).toBe(conversions);
    await new CampaignServiceClient().listLinkedInConversions(req, 'cncf', '500000002');

    expect(proxyRequest).toHaveBeenNthCalledWith(1, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/linkedin-ads/conversions', 'GET', undefined);
    expect(proxyRequest).toHaveBeenNthCalledWith(2, req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/linkedin-ads/conversions', 'GET', {
      account_id: '500000002',
    });
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listLinkedInConversions(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listMetaLeadForms', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's lead form read, the project encoded", async () => {
    const forms = { page_id: '104000000000001', forms: [], form_count: 0 };
    proxyRequest.mockResolvedValueOnce(forms);

    expect(await new CampaignServiceClient().listMetaLeadForms(req, 'lf/ai')).toBe(forms);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/lead-forms', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listMetaLeadForms(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listMetaPixels', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's pixels read, the project encoded", async () => {
    const answer = { account_id: 'act_1' };
    proxyRequest.mockResolvedValueOnce(answer);

    expect(await new CampaignServiceClient().listMetaPixels(req, 'lf/ai')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/pixels', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listMetaPixels(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listMetaInstagramAccounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's Instagram accounts, and refuses an empty project without calling the proxy", async () => {
    const answer = { account_id: 'act_1' };
    proxyRequest.mockResolvedValueOnce(answer);
    expect(await new CampaignServiceClient().listMetaInstagramAccounts(req, 'lf/ai')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/instagram-accounts', 'GET');

    await expect(new CampaignServiceClient().listMetaInstagramAccounts(req, '')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignServiceClient.estimateMetaAudience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POSTs the config alone, and refuses an empty project without calling the proxy', async () => {
    const answer = { status: 'not_ready' };
    proxyRequest.mockResolvedValueOnce(answer);
    const config = { objective: 'traffic' };
    expect(await new CampaignServiceClient().estimateMetaAudience(req, 'lf/ai', config)).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/audience-estimate', 'POST', undefined, {
      metaConfig: config,
    });

    await expect(new CampaignServiceClient().estimateMetaAudience(req, '', config)).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignServiceClient.getMetaSpendingLimit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's spending limit read, the project encoded, and refuses an empty project", async () => {
    const answer = { account_id: 'act_1' };
    proxyRequest.mockResolvedValueOnce(answer);

    expect(await new CampaignServiceClient().getMetaSpendingLimit(req, 'lf/ai')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledExactlyOnceWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/spending-limit', 'GET');
    await expect(new CampaignServiceClient().getMetaSpendingLimit(req, '')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
  });
});

describe('CampaignServiceClient.listMetaPublisherBlockLists', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's publisher-block-lists read, the project encoded", async () => {
    const answer = { account_id: 'act_1' };
    proxyRequest.mockResolvedValueOnce(answer);

    expect(await new CampaignServiceClient().listMetaPublisherBlockLists(req, 'lf/ai')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/publisher-block-lists', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listMetaPublisherBlockLists(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.listMetaCustomConversions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's custom-conversions read, the project encoded", async () => {
    const answer = { account_id: 'act_1' };
    proxyRequest.mockResolvedValueOnce(answer);

    expect(await new CampaignServiceClient().listMetaCustomConversions(req, 'lf/ai')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/custom-conversions', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listMetaCustomConversions(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.searchMetaTargetingOptions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's targeting search with the kind and query, the project encoded", async () => {
    const answer = { type: 'interest', options: [], option_count: 0 };
    proxyRequest.mockResolvedValueOnce(answer);

    expect(await new CampaignServiceClient().searchMetaTargetingOptions(req, 'lf/ai', 'interest', 'kubernetes')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/meta-ads/targeting-search', 'GET', {
      type: 'interest',
      query: 'kubernetes',
    });
  });
});

describe('CampaignServiceClient.searchRedditTargeting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's Reddit targeting search with the country for a location, without it for an interest, the project encoded", async () => {
    const answer = { type: 'location', options: [], option_count: 0, truncated: false };
    proxyRequest.mockResolvedValue(answer);
    const client = new CampaignServiceClient();

    expect(await client.searchRedditTargeting(req, 'lf/ai', 'location', 'virg', 'US')).toBe(answer);
    expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/reddit-ads/targeting-search', 'GET', {
      type: 'location',
      query: 'virg',
      country: 'US',
      limit: 25,
    });
    await client.searchRedditTargeting(req, 'lf/ai', 'interest', 'tech');
    expect(proxyRequest).toHaveBeenLastCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/reddit-ads/targeting-search', 'GET', {
      type: 'interest',
      query: 'tech',
      limit: 25,
    });
  });

  it('refuses a search without a project before any upstream call', async () => {
    await expect(new CampaignServiceClient().searchRedditTargeting(req, '', 'interest', 'tech')).rejects.toThrow('Validation failed for project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.searchLinkedInTargetingEntities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's LinkedIn targeting entities with the facet and query, the project encoded", async () => {
    const answer = { facet: 'locations', entities: [], entity_count: 0 };
    proxyRequest.mockResolvedValueOnce(answer);

    expect(await new CampaignServiceClient().searchLinkedInTargetingEntities(req, 'lf/ai', 'locations', 'berlin')).toBe(answer);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/linkedin-ads/targeting-entities', 'GET', {
      facet: 'locations',
      query: 'berlin',
    });
  });
});

describe('CampaignServiceClient.listGoogleAdsAudiences', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's Audience resources, type=audience, with the project encoded", async () => {
    const audiences = { account_id: '1234567890', type: 'audience', audiences: [], audience_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(audiences);

    const result = await new CampaignServiceClient().listGoogleAdsAudiences(req, 'lf/ai');

    expect(result).toBe(audiences);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/google-ads/audiences', 'GET', { type: 'audience' });
  });

  it('GETs another type with q when given (#5262)', async () => {
    proxyRequest.mockResolvedValueOnce({ account_id: '1', type: 'user_interest', audiences: [], audience_count: 0, truncated: false });

    await new CampaignServiceClient().listGoogleAdsAudiences(req, 'cncf', 'user_interest', 'cloud');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/cncf/google-ads/audiences', 'GET', {
      type: 'user_interest',
      q: 'cloud',
    });
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listGoogleAdsAudiences(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure untouched', async () => {
    const upstream = new Error('503');
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().listGoogleAdsAudiences(req, 'cncf')).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.suggestGoogleAdsGeoTargets', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's geo target suggest with only the query when nothing else narrows it", async () => {
    const suggestions = { suggestions: [], suggestion_count: 0, truncated: false };
    proxyRequest.mockResolvedValueOnce(suggestions);

    const result = await new CampaignServiceClient().suggestGoogleAdsGeoTargets(req, 'lf/ai', { q: 'Austin' });

    expect(result).toBe(suggestions);
    // No `limit` key at all: upstream applies its own default of 20, and `limit=0` would be refused.
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/google-ads/geo-targets', 'GET', { q: 'Austin' });
  });

  it('passes the country, the location types as an array and the limit under their wire names', async () => {
    proxyRequest.mockResolvedValueOnce({ suggestions: [], suggestion_count: 0, truncated: false });

    await new CampaignServiceClient().suggestGoogleAdsGeoTargets(req, 'tlf', { q: '78701', country_code: 'US', target_types: ['Postal Code'], limit: 20 });

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/google-ads/geo-targets', 'GET', {
      q: '78701',
      country_code: 'US',
      target_types: ['Postal Code'],
      limit: 20,
    });
  });

  it('leaves an empty location type list off the wire', async () => {
    proxyRequest.mockResolvedValueOnce({ suggestions: [], suggestion_count: 0, truncated: false });

    await new CampaignServiceClient().suggestGoogleAdsGeoTargets(req, 'tlf', { q: 'Austin', target_types: [] });

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/google-ads/geo-targets', 'GET', { q: 'Austin' });
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().suggestGoogleAdsGeoTargets(req, '', { q: 'Austin' }).catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect((caught as ServiceValidationError).validationErrors[0].field).toBe('project');
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('propagates an upstream failure untouched', async () => {
    const upstream = new Error('503');
    proxyRequest.mockRejectedValueOnce(upstream);

    await expect(new CampaignServiceClient().suggestGoogleAdsGeoTargets(req, 'cncf', { q: 'Austin' })).rejects.toBe(upstream);
  });
});

describe('CampaignServiceClient.uploadCreativeAsset', () => {
  const BRIEF = '6f9619ff-8b86-d011-b42d-00c04fc964ff';
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
  const stored = {
    id: '3f2504e0-4f89-11d3-9a0c-0305e82c3301',
    project_id: 'tlf',
    brief_id: BRIEF,
    mime_type: 'image/png',
    byte_size: PNG.byteLength,
    checksum: 'ab'.repeat(32),
  };

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
  });

  // The wire is JSON with base64 `bytes`, sent as a Buffer so the API client declares its
  // Content-Length — campaign-service's upload admission charges an undeclared body the whole
  // upload budget and sheds concurrent ones with a 503.
  it('posts the image base64-encoded in a JSON Buffer body to the brief and maps a 201 to created', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ ...apiResponse({ ...stored, created: 'true' }), status: 201 });

    const result = await new CampaignServiceClient().uploadCreativeAsset(req, 'tlf', BRIEF, 'image/png', PNG);

    expect(result).toEqual({ id: stored.id, mimeType: 'image/png', byteSize: PNG.byteLength, checksum: stored.checksum, created: true });
    const [, service, path, method, query, body, headers] = proxyRequestWithResponse.mock.calls[0];
    expect(service).toBe('LFX_V2_CAMPAIGN_SERVICE');
    expect(path).toBe(`/projects/tlf/briefs/${BRIEF}/creative-assets`);
    expect(method).toBe('POST');
    expect(query).toBeUndefined();
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(JSON.parse((body as Buffer).toString('utf8'))).toEqual({ content_type: 'image/png', bytes: PNG.toString('base64') });
    expect(headers).toEqual({ 'Content-Type': 'application/json' });
  });

  // #6839: the role is written into the JSON body, and the role campaign-service stored comes back.
  it('sends a role in the body and returns the role campaign-service stored', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ ...apiResponse({ ...stored, role: 'logo', created: 'true' }), status: 201 });

    const result = await new CampaignServiceClient().uploadCreativeAsset(req, 'tlf', BRIEF, 'image/png', PNG, 'logo');

    expect(result.role).toBe('logo');
    const body = proxyRequestWithResponse.mock.calls[0][5] as Buffer;
    expect(JSON.parse(body.toString('utf8'))).toEqual({ content_type: 'image/png', role: 'logo', bytes: PNG.toString('base64') });
  });

  it('reports an identical image already stored (200) as not created, with the same usable id', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse({ ...stored, created: 'false' }));

    const result = await new CampaignServiceClient().uploadCreativeAsset(req, 'tlf', BRIEF, 'image/png', PNG);

    expect(result.id).toBe(stored.id);
    expect(result.created).toBe(false);
  });

  it.each([
    ['another brief', { ...stored, brief_id: '00000000-0000-0000-0000-000000000000' }],
    ['no id', { ...stored, id: '' }],
    ['a type outside the allowlist', { ...stored, mime_type: 'image/gif' }],
  ])('refuses an answer naming %s with a 502 rather than handing back an id the create cannot use', async (_label, data) => {
    proxyRequestWithResponse.mockResolvedValueOnce({ ...apiResponse(data), status: 201 });

    await expect(new CampaignServiceClient().uploadCreativeAsset(req, 'tlf', BRIEF, 'image/png', PNG)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('lets an upstream refusal through with its own status', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('the image is not a decodable image', 400, 'BAD_REQUEST'));

    await expect(new CampaignServiceClient().uploadCreativeAsset(req, 'tlf', BRIEF, 'image/png', PNG)).rejects.toMatchObject({
      statusCode: 400,
      message: 'the image is not a decodable image',
    });
  });
});

describe('CampaignServiceClient.uploadEmailHeroImage', () => {
  const GIF = Buffer.from('GIF89a\u0001\u0000', 'latin1');
  const hosted = {
    url: 'https://cdn.example.test/hubfs/email-staging/banner-abc123.gif',
    content_type: 'image/gif',
    byte_size: GIF.byteLength,
    width: 600,
    height: 314,
  };

  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
  });

  // Project-scoped, not brief-scoped: the route has no brief id, and the wire is the same two-field JSON the
  // creative-asset upload sends, as a Buffer so the API client declares its Content-Length.
  it('posts the image base64-encoded in a JSON Buffer body to the project HubSpot connection and maps the answer to camelCase', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ ...apiResponse(hosted), status: 201 });

    const result = await new CampaignServiceClient().uploadEmailHeroImage(req, 'tlf', 'image/gif', GIF);

    expect(result).toEqual({ url: hosted.url, contentType: 'image/gif', byteSize: GIF.byteLength, width: 600, height: 314 });
    const [, service, path, method, query, body, headers] = proxyRequestWithResponse.mock.calls[0];
    expect(service).toBe('LFX_V2_CAMPAIGN_SERVICE');
    expect(path).toBe('/projects/tlf/connection-hubspot/images');
    expect(method).toBe('POST');
    expect(query).toBeUndefined();
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(JSON.parse((body as Buffer).toString('utf8'))).toEqual({ content_type: 'image/gif', bytes: GIF.toString('base64') });
    expect(headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('encodes the project into the path rather than concatenating it', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce({ ...apiResponse(hosted), status: 201 });

    await new CampaignServiceClient().uploadEmailHeroImage(req, 'a/b c', 'image/gif', GIF);

    expect(proxyRequestWithResponse.mock.calls[0][2]).toBe('/projects/a%2Fb%20c/connection-hubspot/images');
  });

  // The URL is staged into a sent email and fetched by HubSpot; a 2xx that cannot be trusted is a gateway fault.
  it.each([
    ['no url', { ...hosted, url: undefined }],
    ['an empty url', { ...hosted, url: '' }],
    ['a url that is not http(s)', { ...hosted, url: 'javascript:alert(1)' }],
    ['a private-network url', { ...hosted, url: 'http://169.254.169.254/latest/meta-data' }],
    ['a different type than the one sent', { ...hosted, content_type: 'image/jpeg' }],
    ['no type', { ...hosted, content_type: undefined }],
    ['no size', { ...hosted, byte_size: undefined }],
    ['a zero size', { ...hosted, byte_size: 0 }],
    ['a fractional size', { ...hosted, byte_size: 1.5 }],
    ['no width', { ...hosted, width: undefined }],
    ['a zero height', { ...hosted, height: 0 }],
    ['a size that is not a number', { ...hosted, byte_size: '6' }],
  ])('refuses an answer carrying %s with a 502 rather than handing the browser an image the draft cannot use', async (_label, data) => {
    proxyRequestWithResponse.mockResolvedValueOnce({ ...apiResponse(data), status: 201 });

    const caught = await new CampaignServiceClient().uploadEmailHeroImage(req, 'tlf', 'image/gif', GIF).catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(MicroserviceError);
    expect(caught).toMatchObject({ statusCode: 502 });
  });

  it('lets an upstream refusal through with its own status and reason', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('the image is not a decodable image', 400, 'BAD_REQUEST'));

    await expect(new CampaignServiceClient().uploadEmailHeroImage(req, 'tlf', 'image/gif', GIF)).rejects.toMatchObject({
      statusCode: 400,
      message: 'the image is not a decodable image',
    });
  });

  it('lets a missing HubSpot connection through as the 404 campaign-service answered', async () => {
    proxyRequestWithResponse.mockRejectedValueOnce(new MicroserviceError('no hubspot connection for this project', 404, 'NOT_FOUND'));

    await expect(new CampaignServiceClient().uploadEmailHeroImage(req, 'tlf', 'image/gif', GIF)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('asResumeRefusal', () => {
  const answered = (body: Record<string, unknown>) => new MicroserviceError('upstream text', 409, 'CONFLICT', { errorBody: { code: '409', ...body } });
  const clientText = (error: unknown) => (error as MicroserviceError).toResponse()['error'] as string;

  it("names the platform and keeps campaign-service's sentence", () => {
    const error = asResumeRefusal(answered({ message: 'not fully provisioned' }), 'reddit-ads', 'op') as MicroserviceError;

    expect(error.code).toBe('CAMPAIGN_RESUME_REFUSED');
    expect(clientText(error)).toContain('resume it in Reddit Ads itself.');
    expect(clientText(error)).toContain('Otherwise, the reason given was: not fully provisioned');
  });

  // lfx-v2-campaign-service#366: `reason: "campaign_adopted"` gets its own code and the unhedged message.
  it('re-codes a 409 with reason campaign_adopted as CAMPAIGN_RESUME_REFUSED_ADOPTED with the precise message', () => {
    const error = asResumeRefusal(answered({ message: 'campaign was adopted', reason: 'campaign_adopted' }), 'microsoft-ads', 'op') as MicroserviceError;

    expect(error.code).toBe('CAMPAIGN_RESUME_REFUSED_ADOPTED');
    expect(clientText(error)).toBe(
      'Could not resume this campaign; it is still paused. This campaign was adopted from Microsoft Ads, so LFX One can pause it but not resume it — resume it in Microsoft Ads itself.'
    );
    expect(clientText(error)).not.toContain('If it was adopted');
    expect(error.statusCode).toBe(409);
  });

  it.each([
    ['no reason', { message: 'not fully provisioned' }],
    ['another reason', { message: 'not fully provisioned', reason: 'stale_approval' }],
    // Branched on the field, never the text: a message that mentions adoption changes nothing.
    ['adoption named only in the message', { message: 'campaign_adopted' }],
  ])("keeps #3741's hedged message for a 409 with %s", (_label, body) => {
    const error = asResumeRefusal(answered(body), 'reddit-ads', 'op') as MicroserviceError;

    expect(error.code).toBe('CAMPAIGN_RESUME_REFUSED');
    expect(clientText(error)).toContain('If it was adopted from Reddit Ads');
  });

  it('falls back to a generic platform name for an unknown platform id', () => {
    expect(clientText(asResumeRefusal(answered({ message: 'x' }), 'unknown-ads', 'op'))).toContain('resume it in the ad platform itself.');
  });

  it.each([
    ['no message', {}],
    ['a whitespace-only message', { message: '   ' }],
    ['a non-string message', { message: 42 }],
  ])('omits the reason sentence for %s', (_label, body) => {
    const text = clientText(asResumeRefusal(answered(body), 'google-ads', 'op'));

    expect(text).toContain('resume it in Google Ads itself.');
    expect(text).not.toContain('Otherwise');
  });

  it('passes a non-MicroserviceError through unchanged', () => {
    const error = new Error('boom');
    expect(asResumeRefusal(error, 'google-ads', 'op')).toBe(error);
  });
});

describe('CampaignServiceClient creative-asset library reads', () => {
  const BRIEF = '6f9619ff-8b86-d011-b42d-00c04fc964ff';
  const ASSET_ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
  const upstreamAsset = {
    id: ASSET_ID,
    project_id: 'tlf',
    brief_id: BRIEF,
    mime_type: 'image/png',
    byte_size: 12,
    checksum: 'ab'.repeat(32),
  };
  const mappedAsset = { id: ASSET_ID, projectId: 'tlf', briefId: BRIEF, mimeType: 'image/png', byteSize: 12, checksum: 'ab'.repeat(32) };
  const upstreamList = { assets: [upstreamAsset], count: 1, count_limit: 100, bytes_used: 12, bytes_limit: 536870912 };

  beforeEach(() => {
    proxyRequest.mockReset();
  });

  describe('listCreativeAssets', () => {
    // The limits travel with the list, not only in the 409 an upload returns, so a caller planning a
    // multi-file upload knows before it starts how many assets and bytes the brief may still take.
    it('GETs the brief library and carries the quota back in camelCase', async () => {
      proxyRequest.mockResolvedValueOnce(upstreamList);

      const result = await new CampaignServiceClient().listCreativeAssets(req, 'tlf', BRIEF);

      expect(result).toEqual({ assets: [mappedAsset], videos: [], documents: [], count: 1, countLimit: 100, bytesUsed: 12, bytesLimit: 536870912 });
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', `/projects/tlf/briefs/${BRIEF}/creative-assets`, 'GET');
    });

    // A LinkedIn video (#5764 row 18) shares the store: it is left out of the images, and still counts toward the quota.
    it('lists a stored MP4 apart from the images, keeping the quota as upstream counts it', async () => {
      const VIDEO_ID = '9a7b1c2d-3e4f-4a6b-8c1e-5d4a3f2b4e6f';
      const video = { ...upstreamAsset, id: VIDEO_ID, mime_type: 'video/mp4', byte_size: 102_400 };
      proxyRequest.mockResolvedValueOnce({ ...upstreamList, assets: [upstreamAsset, video], count: 2, bytes_used: 102_412 });

      const result = await new CampaignServiceClient().listCreativeAssets(req, 'tlf', BRIEF);

      expect(result).toEqual({
        assets: [mappedAsset],
        videos: [{ id: VIDEO_ID, byteSize: 102_400, checksum: 'ab'.repeat(32) }],
        documents: [],
        count: 2,
        countLimit: 100,
        bytesUsed: 102_412,
        bytesLimit: 536870912,
      });
    });

    // A PDF (campaign-service#665) shares the store too: listed as a document, never as an image, so the read does not fail.
    it('lists a stored PDF apart from the images and videos', async () => {
      const PDF_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
      const pdf = { ...upstreamAsset, id: PDF_ID, mime_type: 'application/pdf', byte_size: 2048 };
      proxyRequest.mockResolvedValueOnce({ ...upstreamList, assets: [upstreamAsset, pdf], count: 2, bytes_used: 2060 });

      const result = await new CampaignServiceClient().listCreativeAssets(req, 'tlf', BRIEF);

      expect(result).toMatchObject({ assets: [mappedAsset], videos: [], documents: [{ id: PDF_ID, byteSize: 2048, checksum: 'ab'.repeat(32) }], count: 2 });
    });

    // `width`/`height` are OPTIONAL upstream and absent means UNKNOWN, not 0 — the service began
    // recording them in migration 000047, so an older asset has none. A fabricated 0 would read to a
    // slot matcher as "fails every minimum", which is a different and wrong answer.
    it.each([
      ['a recorded pair', { width: 1200, height: 628 }, { width: 1200, height: 628 }],
      ['no dimensions at all', {}, {}],
      ['a zero, which Minimum(1) says this service never recorded', { width: 0, height: 0 }, {}],
      // `Infinity >= 1` is true, so the minimum alone does not close this; `JSON.parse` cannot
      // produce it, but the guard costs nothing and matches how this file checks every other
      // number.
      ['a non-finite pair', { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY }, {}],
    ])('carries %s through without inventing one', async (_label, dimensions, expected) => {
      proxyRequest.mockResolvedValueOnce({ ...upstreamList, assets: [{ ...upstreamAsset, ...dimensions }] });

      const result = await new CampaignServiceClient().listCreativeAssets(req, 'tlf', BRIEF);

      expect(result.assets[0]).toEqual({ ...mappedAsset, ...expected });
    });

    // One unusable entry refuses the WHOLE read: a partly decoded library would show an operator an
    // image they could then try to attach, and the failure would land later, on the ad platform.
    it.each([
      ['an asset with no id', { ...upstreamList, assets: [{ ...upstreamAsset, id: '' }] }],
      ['an asset belonging to another brief', { ...upstreamList, assets: [{ ...upstreamAsset, brief_id: '00000000-0000-0000-0000-000000000000' }] }],
      ['an asset typed outside the allowlist', { ...upstreamList, assets: [{ ...upstreamAsset, mime_type: 'image/gif' }] }],
      ['no assets array', { count: 0, count_limit: 100, bytes_used: 0, bytes_limit: 1 }],
      ['no quota numbers', { assets: [] }],
      ['an asset sized by a non-finite number', { ...upstreamList, assets: [{ ...upstreamAsset, byte_size: Number.POSITIVE_INFINITY }] }],
      ['a non-finite quota number', { ...upstreamList, bytes_limit: Number.NaN }],
    ])('refuses a library naming %s with a 502 and a message an operator can act on', async (_label, body) => {
      proxyRequest.mockResolvedValueOnce(body);

      const caught = await new CampaignServiceClient().listCreativeAssets(req, 'tlf', BRIEF).catch((e: unknown) => e);

      expect((caught as MicroserviceError).statusCode).toBe(502);
      expect((caught as MicroserviceError).toResponse()['error']).toBe('The stored images could not be read. Please try again.');
    });

    it.each([
      ['project', '', BRIEF],
      ['brief_id', 'tlf', ''],
    ])('refuses an empty %s without calling the proxy', async (field, project, brief) => {
      const caught = await new CampaignServiceClient().listCreativeAssets(req, project, brief).catch((e: unknown) => e);

      expect(caught).toBeInstanceOf(ServiceValidationError);
      expect((caught as ServiceValidationError).validationErrors[0].field).toBe(field);
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('getCreativeAsset', () => {
    it('GETs one asset by id', async () => {
      proxyRequest.mockResolvedValueOnce(upstreamAsset);

      const result = await new CampaignServiceClient().getCreativeAsset(req, 'tlf', BRIEF, ASSET_ID);

      expect(result).toEqual(mappedAsset);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', `/projects/tlf/briefs/${BRIEF}/creative-assets/${ASSET_ID}`, 'GET');
    });

    // A 200 echoing another brief's asset would otherwise be handed back as this brief's.
    it('refuses a 200 carrying another brief’s asset with a 502', async () => {
      proxyRequest.mockResolvedValueOnce({ ...upstreamAsset, brief_id: '00000000-0000-0000-0000-000000000000' });

      await expect(new CampaignServiceClient().getCreativeAsset(req, 'tlf', BRIEF, ASSET_ID)).rejects.toMatchObject({ statusCode: 502 });
    });

    it('lets an upstream 404 through with its own status, so a missing asset stays a 404', async () => {
      proxyRequest.mockRejectedValueOnce(new MicroserviceError('creative asset not found', 404, 'NOT_FOUND'));

      await expect(new CampaignServiceClient().getCreativeAsset(req, 'tlf', BRIEF, ASSET_ID)).rejects.toMatchObject({ statusCode: 404 });
    });

    // Same table as the delete sibling, for the same reason: the field named in the refusal is the
    // field the caller has to fix, so an empty brief reports `brief_id`, not `asset_id`.
    it.each([
      ['project', '', BRIEF, ASSET_ID, 'project'],
      ['brief', 'tlf', '', ASSET_ID, 'brief_id'],
      ['asset id', 'tlf', BRIEF, '', 'asset_id'],
    ])('refuses an empty %s without calling the proxy', async (_label, project, brief, asset, field) => {
      const caught = await new CampaignServiceClient().getCreativeAsset(req, project, brief, asset).catch((e: unknown) => e);

      expect(caught).toBeInstanceOf(ServiceValidationError);
      expect((caught as ServiceValidationError).validationErrors[0].field).toBe(field);
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('getCreativeAssetPlan', () => {
    const upstreamPlan = {
      platforms: ['google-ads'],
      assignments: [
        {
          slot_key: 'google-ads:demand-gen:landscape',
          platform: 'google-ads',
          slot: 'landscape',
          label: 'Landscape marketing image',
          requirement: 'required',
          asset_ids: [ASSET_ID],
          min_count: 1,
          max_count: 20,
        },
      ],
      gaps: [{ platform: 'google-ads', label: 'Square marketing image', need: 1, reason: 'no stored image matches 1:1' }],
      unclassified: [],
      unused: [],
    };

    /**
     * `platforms` is a REPEATABLE query parameter upstream (`?platforms=a&platforms=b`), which is
     * what the API client produces for an ARRAY value. A comma-joined string would be read as one
     * platform named "a,b" and silently match nothing, so the array shape is pinned here.
     */
    it('passes several platforms as an array, not a comma-joined string', async () => {
      proxyRequest.mockResolvedValueOnce(upstreamPlan);

      await new CampaignServiceClient().getCreativeAssetPlan(req, 'tlf', BRIEF, ['google-ads', 'reddit']);

      expect(proxyRequest.mock.calls[0][4]).toEqual({ platforms: ['google-ads', 'reddit'] });
    });

    // Absent means every platform the service publishes slot rules for, which is the answer an
    // operator asking "is my library ready" wants — so an empty array must append NO parameter.
    it.each([
      ['an empty array', [] as string[]],
      ['no argument at all', undefined],
    ])('appends no platforms parameter for %s', async (_label, platforms) => {
      proxyRequest.mockResolvedValueOnce(upstreamPlan);

      await new CampaignServiceClient().getCreativeAssetPlan(req, 'tlf', BRIEF, platforms);

      expect(proxyRequest.mock.calls[0][4]).toBeUndefined();
    });

    it('maps assignments and gaps to camelCase', async () => {
      proxyRequest.mockResolvedValueOnce(upstreamPlan);

      const result = await new CampaignServiceClient().getCreativeAssetPlan(req, 'tlf', BRIEF);

      expect(result.assignments[0]).toEqual({
        slotKey: 'google-ads:demand-gen:landscape',
        platform: 'google-ads',
        slot: 'landscape',
        label: 'Landscape marketing image',
        requirement: 'required',
        assetIds: [ASSET_ID],
        minCount: 1,
        maxCount: 20,
      });
      expect(result.gaps[0]).toEqual({ platform: 'google-ads', label: 'Square marketing image', need: 1, reason: 'no stored image matches 1:1' });
    });

    /**
     * `channel` is OPTIONAL on both shapes, and `slot_key` is optional on a gap for a real reason:
     * a requirement can span several slots with none required on its own, and there is then no
     * single slot to name. An empty string in either place would render as a channel named "" in a
     * grid that groups rows by it.
     */
    it('leaves an absent channel and an absent gap slot_key absent rather than blank', async () => {
      proxyRequest.mockResolvedValueOnce(upstreamPlan);

      const result = await new CampaignServiceClient().getCreativeAssetPlan(req, 'tlf', BRIEF);

      expect('channel' in result.assignments[0]).toBe(false);
      expect('channel' in result.gaps[0]).toBe(false);
      expect('slotKey' in result.gaps[0]).toBe(false);
    });

    it('carries a channel through when upstream sent one', async () => {
      proxyRequest.mockResolvedValueOnce({
        ...upstreamPlan,
        assignments: [{ ...upstreamPlan.assignments[0], channel: 'demand-gen' }],
      });

      const result = await new CampaignServiceClient().getCreativeAssetPlan(req, 'tlf', BRIEF);

      expect(result.assignments[0].channel).toBe('demand-gen');
    });

    it.each([
      ['an assignment with no slot_key', { ...upstreamPlan, assignments: [{ ...upstreamPlan.assignments[0], slot_key: '' }] }],
      ['an assignment with non-string asset ids', { ...upstreamPlan, assignments: [{ ...upstreamPlan.assignments[0], asset_ids: [1] }] }],
      ['a gap with no numeric need', { ...upstreamPlan, gaps: [{ ...upstreamPlan.gaps[0], need: 'one' }] }],
      ['a gap with a non-finite need', { ...upstreamPlan, gaps: [{ ...upstreamPlan.gaps[0], need: Number.POSITIVE_INFINITY }] }],
      ['an assignment with a non-finite max_count', { ...upstreamPlan, assignments: [{ ...upstreamPlan.assignments[0], max_count: Number.NaN }] }],
      ['no unclassified array', { ...upstreamPlan, unclassified: undefined }],
    ])('refuses a plan naming %s with a 502 and a message an operator can act on', async (_label, body) => {
      proxyRequest.mockResolvedValueOnce(body);

      const caught = await new CampaignServiceClient().getCreativeAssetPlan(req, 'tlf', BRIEF).catch((e: unknown) => e);

      expect((caught as MicroserviceError).statusCode).toBe(502);
      expect((caught as MicroserviceError).toResponse()['error']).toBe('The image slot coverage could not be read. Please try again.');
    });

    it.each([
      ['project', '', BRIEF, 'project'],
      ['brief', 'tlf', '', 'brief_id'],
    ])('refuses an empty %s without calling the proxy', async (_label, project, brief, field) => {
      const caught = await new CampaignServiceClient().getCreativeAssetPlan(req, project, brief).catch((e: unknown) => e);

      expect(caught).toBeInstanceOf(ServiceValidationError);
      expect((caught as ServiceValidationError).validationErrors[0].field).toBe(field);
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('deleteCreativeAsset', () => {
    // The 204 needs no special handling: the API client parses an empty body as `null` rather than
    // attempting JSON on it, so there is nothing to validate and nothing to return.
    it('DELETEs the asset and resolves on an empty body', async () => {
      proxyRequest.mockResolvedValueOnce(null);

      await expect(new CampaignServiceClient().deleteCreativeAsset(req, 'tlf', BRIEF, ASSET_ID)).resolves.toBeUndefined();
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', `/projects/tlf/briefs/${BRIEF}/creative-assets/${ASSET_ID}`, 'DELETE');
    });

    // The in-use refusal carries its own remedy text, so it is left to pass through untouched.
    it('passes the 409 in-use refusal through with its reason and its own message', async () => {
      const message = 'this image is still referenced by a campaign that has not finished launching';
      proxyRequest.mockRejectedValueOnce(
        new MicroserviceError(message, 409, 'CONFLICT', { errorBody: { code: '409', message, reason: 'creative_asset_in_use' } })
      );

      const caught = await new CampaignServiceClient().deleteCreativeAsset(req, 'tlf', BRIEF, ASSET_ID).catch((e: unknown) => e);

      expect((caught as MicroserviceError).statusCode).toBe(409);
      expect((caught as MicroserviceError).toResponse()['error']).toBe(message);
    });

    // Each field reports ITSELF: a caller who omitted the brief must not be sent to check the
    // asset id, which is the one thing they got right.
    it.each([
      ['project', '', BRIEF, ASSET_ID, 'project'],
      ['brief', 'tlf', '', ASSET_ID, 'brief_id'],
      ['asset id', 'tlf', BRIEF, '', 'asset_id'],
    ])('refuses an empty %s without calling the proxy', async (_label, project, brief, asset, field) => {
      const caught = await new CampaignServiceClient().deleteCreativeAsset(req, project, brief, asset).catch((e: unknown) => e);

      expect(caught).toBeInstanceOf(ServiceValidationError);
      expect((caught as ServiceValidationError).validationErrors[0].field).toBe(field);
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });
});

/**
 * The Survey & Report surface: a stored survey brief must come back AS a survey brief, under its
 * own stage, or the planner's restore and the series' own lookups address a row that never matches.
 */
describe('CampaignServiceClient survey briefs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isServerFeatureEnabled.mockReturnValue(true);
  });

  it('opens a stored survey brief for a survey caller asking for its stage', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'survey', stage: 'Survey Closing' }), { etag: '"4"' }));

    const result = await new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'survey', 'Survey Closing');

    expect(result.status).toBe('loaded');
    expect(result.brief?.deliveryType).toBe('survey');
    expect(result.brief?.emailStage).toBe('Survey Closing');
  });

  it('does not hand a survey brief to a paid caller', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedBrief({ delivery_type: 'survey', stage: 'Survey Promo' }), { etag: '"4"' }));

    await expect(new CampaignServiceClient().loadBrief(req, 'kubecon-eu-2026', 'tlf', 'paid-marketing')).resolves.toMatchObject({ status: 'none' });
  });
});

describe('CampaignServiceClient.createSendWorkflow', () => {
  const wire = {
    flow_id: '1841',
    name: 'Cloud Survey - Workflow',
    edit_url: 'https://app.hubspot.com/workflows/8112310/platform/flow/1841/edit',
    source_flow_id: '1700',
    source_flow_name: 'Survey sequence',
    is_enabled: false,
    send_email_steps: 3,
    dated_steps: 3,
    enrollment_list_ids: ['31027', '31028'],
    suppression_list_ids: ['201', '202'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('posts the request wrapped in `input`, omitting an unnamed source workflow and absent dates', async () => {
    proxyRequest.mockResolvedValueOnce(wire);

    await new CampaignServiceClient().createSendWorkflow(req, 'tlf', { sourceWorkflowUrl: '  ', name: 'Cloud Survey - Workflow', briefIds: ['a', 'b'] });

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/tlf/send-workflows', 'POST', undefined, {
      input: { name: 'Cloud Survey - Workflow', brief_ids: ['a', 'b'] },
    });
  });

  it('sends the dates and a named source workflow when given', async () => {
    proxyRequest.mockResolvedValueOnce(wire);

    await new CampaignServiceClient().createSendWorkflow(req, 'tlf', {
      sourceWorkflowUrl: ' 1700 ',
      name: 'w',
      briefIds: ['a', 'b'],
      sendDates: ['2026-11-02', '2026-11-09'],
    });

    expect(proxyRequest.mock.calls[0][5]).toEqual({
      input: { source_workflow_url: '1700', name: 'w', brief_ids: ['a', 'b'], send_dates: ['2026-11-02', '2026-11-09'] },
    });
  });

  it('maps the snake_case result, list ids included', async () => {
    proxyRequest.mockResolvedValueOnce(wire);

    await expect(new CampaignServiceClient().createSendWorkflow(req, 'tlf', { name: 'w', briefIds: ['a', 'b'] })).resolves.toEqual({
      flowId: '1841',
      name: 'Cloud Survey - Workflow',
      editUrl: wire.edit_url,
      sourceFlowId: '1700',
      sourceFlowName: 'Survey sequence',
      isEnabled: false,
      sendEmailSteps: 3,
      datedSteps: 3,
      enrollmentListIds: ['31027', '31028'],
      suppressionListIds: ['201', '202'],
    });
  });

  it('treats a create with no workflow link as a failure, not a success', async () => {
    proxyRequest.mockResolvedValueOnce({ ...wire, edit_url: '' });

    await expect(new CampaignServiceClient().createSendWorkflow(req, 'tlf', { name: 'w', briefIds: ['a', 'b'] })).rejects.toThrow(/no usable workflow link/);
  });
});

describe('CampaignServiceClient.listTwitterAdsAccounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GETs the project's X Ads account discovery with no query or body", async () => {
    const accounts = { accounts: [{ id: '18ce54d4x5t', label: 'Linux Foundation' }] };
    proxyRequest.mockResolvedValueOnce(accounts);

    const result = await new CampaignServiceClient().listTwitterAdsAccounts(req, 'lf/ai');

    expect(result).toBe(accounts);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/lf%2Fai/connection-twitter-ads/accounts', 'GET');
  });

  it('refuses an empty project without calling the proxy', async () => {
    const caught = await new CampaignServiceClient().listTwitterAdsAccounts(req, '').catch((e: unknown) => e);

    expect(caught).toBeInstanceOf(ServiceValidationError);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

/**
 * #4983 ("ss-3"): a deliberate second campaign on a platform that already has one, offered only on the
 * platforms the deployment lists AND campaign-service supports, and refused by the BFF when it cannot
 * be served as asked.
 */
describe('CampaignServiceClient — create another campaign', () => {
  beforeEach(() => {
    proxyRequestWithResponse.mockReset();
    isServerFeatureEnabled.mockReturnValue(true);
    vi.stubEnv('LFX_CUTOVER_CAMPAIGN_SERVICE_MULTI_CAMPAIGN_PLATFORMS', ' microsoft-ads, google-ads , hubspot');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    isServerFeatureEnabled.mockReset();
  });

  it('offers it only on listed platforms campaign-service supports, and nowhere while the create cutover is dark', () => {
    // The email channel is listed but campaign-service accepts no labels or new_version for it.
    expect(multiCampaignPlatforms()).toEqual(['microsoft-ads', 'google-ads']);

    vi.stubEnv('LFX_CUTOVER_CAMPAIGN_SERVICE_MULTI_CAMPAIGN_PLATFORMS', '');
    expect(multiCampaignPlatforms()).toEqual([]);

    vi.stubEnv('LFX_CUTOVER_CAMPAIGN_SERVICE_MULTI_CAMPAIGN_PLATFORMS', 'microsoft-ads');
    isServerFeatureEnabled.mockReturnValue(false);
    expect(multiCampaignPlatforms()).toEqual([]);
  });

  it('sends new_version with the expected slot versions, stage and tactic only for a confirmed create', async () => {
    proxyRequestWithResponse.mockResolvedValue({ data: { job_id: '3fa85f64-5717-4562-b3fc-2c963f66afa6' } });

    await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['google-ads'],
      { googleAdsConfig: { budget: 100 } },
      {
        another: { funnelStage: 'mid', tactic: 'retargeting', expectedSlotVersions: { 'google-ads': 2 } },
      }
    );
    expect(proxyRequestWithResponse.mock.calls[0][5]).toEqual({
      input: {
        platforms: ['google-ads'],
        config: { googleAdsConfig: { budget: 100 } },
        new_version: true,
        expected_slot_versions: { 'google-ads': 2 },
        funnel_stage: 'mid',
        tactic: 'retargeting',
      },
    });

    // A plain create carries none of it, so a repeat stays a retry upstream.
    await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', ['google-ads'], { googleAdsConfig: { budget: 100 } });
    expect(proxyRequestWithResponse.mock.calls[1][5]).toEqual({ input: { platforms: ['google-ads'], config: { googleAdsConfig: { budget: 100 } } } });
  });

  it.each([
    ['a platform the deployment does not list', ['meta-ads'], { funnelStage: 'top', expectedSlotVersions: { 'meta-ads': 1 } }, "can't be created on meta-ads"],
    ['a stage outside the list', ['microsoft-ads'], { funnelStage: 'awareness', expectedSlotVersions: { 'microsoft-ads': 1 } }, 'funnel stage'],
    ['a free-text tactic', ['microsoft-ads'], { funnelStage: 'top', tactic: 'my | tactic', expectedSlotVersions: { 'microsoft-ads': 1 } }, 'tactic'],
    ['an expectation missing for a platform', ['microsoft-ads', 'google-ads'], { funnelStage: 'top', expectedSlotVersions: { 'microsoft-ads': 1 } }, 'Reload'],
    ['a non-integer expectation', ['microsoft-ads'], { funnelStage: 'top', expectedSlotVersions: { 'microsoft-ads': 0.5 } }, 'Reload'],
  ])('refuses %s before anything is sent', async (_label, platforms, another, message) => {
    const result = await new CampaignServiceClient().createCampaigns(req, 'b-1', 'tlf', platforms, Object.fromEntries(platforms.map((p) => [p, {}])), {
      another: another as never,
    });

    expect(result.jobId).toBeNull();
    expect(result.error).toContain(message);
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });

  it('accepts 0, campaign-service\'s "saw none in the slot", as an expectation', async () => {
    proxyRequestWithResponse.mockResolvedValue({ data: { job_id: '3fa85f64-5717-4562-b3fc-2c963f66afa6' } });

    const result = await new CampaignServiceClient().createCampaigns(
      req,
      'b-1',
      'tlf',
      ['microsoft-ads'],
      { microsoftConfig: {} },
      {
        another: { funnelStage: 'top', expectedSlotVersions: { 'microsoft-ads': 0 } },
      }
    );

    expect(result.error).toBeNull();
    expect((proxyRequestWithResponse.mock.calls[0][5] as { input: { expected_slot_versions: unknown } }).input.expected_slot_versions).toEqual({
      'microsoft-ads': 0,
    });
  });

  it('maps the reuse, slot and labels a job result reports', () => {
    const adapted = adaptJobPollResponse({
      job_id: 'j',
      status: 'succeeded',
      result: [
        {
          platform: 'google-ads',
          ok: true,
          campaign_id: '9',
          reused: true,
          slot_version: 2,
          variant: 'demand-gen',
          funnel_stage: 'mid',
          tactic: 'retargeting',
        },
      ],
    });

    expect(adapted.status === 'done' && adapted.platformResults?.[0]).toEqual(
      expect.objectContaining({ reused: true, slotVersion: 2, variant: 'demand-gen', funnelStage: 'mid', tactic: 'retargeting' })
    );
  });

  it('carries what LinkedIn reported about a campaign it found by name, only beside reused (lfx-v2-campaign-service#722)', () => {
    const reportedCampaign = { status: 'paused', budget_amount: 2500, budget_type: 'lifetime', created_at: '2026-03-02T09:15:00Z' };
    const adapted = adaptJobPollResponse({
      job_id: 'j',
      status: 'succeeded',
      result: [
        { platform: 'linkedin-ads', ok: true, campaign_id: '777', reused: true, reused_campaign: reportedCampaign },
        { platform: 'reddit-ads', ok: true, campaign_id: '8', reused_campaign: reportedCampaign },
        { platform: 'linkedin-ads', ok: true, campaign_id: '779', reused: true, reused_campaign: { status: 'Weird' } },
      ],
    });

    const results = adapted.status === 'done' ? adapted.platformResults : undefined;
    expect(results?.[0].reusedCampaign).toEqual({ status: 'paused', budgetAmount: 2500, budgetType: 'lifetime', createdAt: '2026-03-02T09:15:00Z' });
    expect(results?.[1]).not.toHaveProperty('reusedCampaign');
    // Found by name with nothing usable reported: still marked, so the note does not fall back to campaign-service's record.
    expect(results?.[2].reusedCampaign).toEqual({});
  });
});

// The upload body is written chunk by chunk into one buffer (#5764 row 18); it must be exactly the JSON it replaced.
describe('creativeAssetUploadBody', () => {
  it.each([0, 1, 2, 3, 4, 3 * 256 * 1024 + 1])('matches JSON.stringify for %i bytes', (size) => {
    const bytes = Buffer.from(Array.from({ length: size }, (_v, i) => (i * 37) % 256));
    const expected = JSON.stringify({ content_type: 'video/mp4', bytes: bytes.toString('base64') });
    expect(creativeAssetUploadBody('video/mp4', bytes).toString('utf8')).toBe(expected);
  });

  // The email hero upload builds its body here too, and its GIF is not a creative-asset type.
  it('writes an email hero image type, a GIF included, as the same two-field JSON', () => {
    const bytes = Buffer.from('GIF89a\u0001\u0000', 'latin1');
    expect(creativeAssetUploadBody('image/gif', bytes).toString('utf8')).toBe(JSON.stringify({ content_type: 'image/gif', bytes: bytes.toString('base64') }));
  });

  it.each([
    ['logo', { content_type: 'image/png', role: 'logo', bytes: 'AQID' }],
    ['image', { content_type: 'image/png', role: 'image', bytes: 'AQID' }],
    ['banner', { content_type: 'image/png', bytes: 'AQID' }],
    [undefined, { content_type: 'image/png', bytes: 'AQID' }],
  ])('writes role %s as fixed text (#6839)', (role, expected) => {
    expect(JSON.parse(creativeAssetUploadBody('image/png', Buffer.from([1, 2, 3]), role as CreativeAssetRole).toString('utf8'))).toEqual(expected);
  });
});

describe('CampaignServiceClient.getCampaignAdStrength (#7137)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GETs the encoded per-campaign path with no query or body', async () => {
    proxyRequest.mockResolvedValue({ campaign_id: 'c?1', ads: [], asset_groups: [], truncated: false });

    await new CampaignServiceClient().getCampaignAdStrength(req, 'a b', 'b/1', 'c?1');

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/ad-strength', 'GET');
  });

  it.each([
    ['no project', '', 'b-1', 'c-1'],
    ['no brief id', 'cncf', '', 'c-1'],
    ['no campaign id', 'cncf', 'b-1', ''],
  ])('refuses a request with %s without calling the proxy', async (_label, slug, brief, campaign) => {
    await expect(new CampaignServiceClient().getCampaignAdStrength(req, slug, brief, campaign)).rejects.toBeInstanceOf(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.getCampaignCreativePerformance (#7535)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['no days, leaving the window to campaign-service', undefined, undefined],
    ['days as a query argument, never in the path (the proxy refuses a path holding ?)', 14, { days: 14 }],
  ])('GETs the encoded per-campaign path with %s', async (_label, days, query) => {
    proxyRequest.mockResolvedValue({ campaign_id: 'c?1', creatives: [] });

    await new CampaignServiceClient().getCampaignCreativePerformance(req, 'a b', 'b/1', 'c?1', days);

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/creative-performance',
      'GET',
      query
    );
  });

  it.each([
    ['no project', '', 'b-1', 'c-1'],
    ['no brief id', 'cncf', '', 'c-1'],
    ['no campaign id', 'cncf', 'b-1', ''],
  ])('refuses a request with %s without calling the proxy', async (_label, slug, brief, campaign) => {
    await expect(new CampaignServiceClient().getCampaignCreativePerformance(req, slug, brief, campaign)).rejects.toBeInstanceOf(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.getCampaignConversionPerformance (#7556)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['no days, leaving the window to campaign-service', undefined, undefined],
    ['days as a query argument, never in the path (the proxy refuses a path holding ?)', 14, { days: 14 }],
  ])('GETs the encoded per-campaign path with %s', async (_label, days, query) => {
    proxyRequest.mockResolvedValue({ campaign_id: 'c?1', conversion_rules: [] });

    await new CampaignServiceClient().getCampaignConversionPerformance(req, 'a b', 'b/1', 'c?1', days);

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/conversion-performance',
      'GET',
      query
    );
  });

  it.each([
    ['no project', '', 'b-1', 'c-1'],
    ['no brief id', 'cncf', '', 'c-1'],
    ['no campaign id', 'cncf', 'b-1', ''],
  ])('refuses a request with %s without calling the proxy', async (_label, slug, brief, campaign) => {
    await expect(new CampaignServiceClient().getCampaignConversionPerformance(req, slug, brief, campaign)).rejects.toBeInstanceOf(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.abandonCampaign (#7148)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POSTs the encoded abandon path with If-Match, X-Sync and no body', async () => {
    proxyRequest.mockResolvedValue(null);

    await new CampaignServiceClient().abandonCampaign(req, { projectSlug: 'a b', briefId: 'b/1', campaignId: 'c?1', etag: '"7"' });

    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_CAMPAIGN_SERVICE',
      '/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/abandon',
      'POST',
      undefined,
      undefined,
      {
        'If-Match': '"7"',
        'X-Sync': 'true',
      }
    );
  });

  it('refuses a request with no etag without calling the proxy', async () => {
    await expect(new CampaignServiceClient().abandonCampaign(req, { projectSlug: 'cncf', briefId: 'b-1', campaignId: 'c-1', etag: '' })).rejects.toBeInstanceOf(
      ServiceValidationError
    );

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.saveBrief merge (#7313)', () => {
  /** The event's saved Google brief as campaign-service stores it, with bytes this build does not model. */
  const storedGoogle = () => ({
    id: 'b-1',
    version: 3,
    status: 'approved',
    program_type: 'events',
    event_slug: 'e',
    delivery_type: 'paid-marketing',
    stage: '',
    url: 'https://events.example/register',
    platforms: ['google-ads'],
    event_details: { name: 'Saved name', slug: 'e', unmodelled: 'kept' },
    copy: { structured: { google_search: { variants: [{ unmodelled: 1 }] }, future_block: {} }, googleCallouts: ['Saved'], unmodelled: 1 },
    keywords: [{ term: 'kubecon', matchType: 'Exact', intentLevel: 'High', notes: '' }],
    targeting: { campaignGoal: 'conversions', totalBudget: 5000, hsUtm: 'saved', driveFolderUrl: 'kept' },
  });
  const generatedReddit = (): CampaignBriefOutput => ({
    ...briefWithSlug('e'),
    selectedPlatforms: ['reddit-ads'],
    structuredCopy: { reddit_promoted: { variants: [{ headline: 'Register' }] } },
    keywords: [],
    totalBudget: 900,
  });

  beforeEach(() => proxyRequestWithResponse.mockReset());

  it('adds the platform to a brief the caller never opened, keeping every stored byte it did not take', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse(storedGoogle(), { etag: '"3"' }))
      .mockResolvedValueOnce(apiResponse({ ...storedGoogle(), version: 4, status: 'draft' }, { etag: '"4"' }))
      .mockResolvedValueOnce(apiResponse({ ...storedGoogle(), version: 5 }, { etag: '"5"' }));

    const result = await new CampaignServiceClient().saveBrief(req, generatedReddit(), 'e', 'tlf', null, null, false, {
      take: ['reddit-ads'],
      replace: [],
      eventFields: 'base',
    });

    expect(result).toMatchObject({ briefId: 'b-1', approved: true, mergedBrief: { selectedPlatforms: ['google-ads', 'reddit-ads'] } });
    const [, , path, method, , body, headers] = proxyRequestWithResponse.mock.calls[1] ?? [];
    expect([path, method, headers]).toEqual(['/projects/tlf/briefs/b-1', 'PUT', { 'If-Match': '"3"' }]);
    const stored = storedGoogle();
    expect(body.brief).toMatchObject({
      platforms: ['google-ads', 'reddit-ads'],
      url: stored.url,
      event_details: stored.event_details,
      keywords: stored.keywords,
      targeting: stored.targeting,
    });
    expect(body.brief.copy).toMatchObject({
      structured: { ...stored.copy.structured, reddit_promoted: { variants: [{ headline: 'Register' }] } },
      googleCallouts: ['Saved'],
      unmodelled: 1,
    });
  });

  it('refuses to write over a platform the saved brief holds until the user confirms it, naming no id', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedGoogle(), { etag: '"3"' }));
    const search = { ...briefWithSlug('e'), structuredCopy: { google_search: {} } };

    const result = await new CampaignServiceClient().saveBrief(req, search, 'e', 'tlf', null, null, false, {
      take: ['google-ads'],
      replace: [],
      eventFields: 'base',
    });

    expect(result).toMatchObject({ conflict: 'platform-exists', conflictPlatforms: ['google-ads'], briefId: '' });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('refuses a brief for another program without writing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedGoogle(), { etag: '"3"' }));

    const result = await new CampaignServiceClient().saveBrief(req, { ...generatedReddit(), programType: 'education' }, 'e', 'tlf', null, null, false, {
      take: ['reddit-ads'],
      replace: [],
      eventFields: 'base',
    });

    expect(result).toMatchObject({ conflict: 'merge-refused', mergeRefusal: 'program-type', briefId: '' });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('leaves a draft row unapproved, since the caller reviewed only its own platforms', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse({ ...storedGoogle(), status: 'draft' }, { etag: '"3"' }))
      .mockResolvedValueOnce(apiResponse({ ...storedGoogle(), version: 4, status: 'draft' }, { etag: '"4"' }));

    const result = await new CampaignServiceClient().saveBrief(req, generatedReddit(), 'e', 'tlf', null, null, false, {
      take: ['reddit-ads'],
      replace: [],
      eventFields: 'base',
    });

    expect(result).toMatchObject({ briefId: 'b-1', etag: '"4"', approved: false });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(2);
  });

  it('keeps stored platform ids this build does not recognise and returns the merged brief cleaned as a read', async () => {
    const stored = { ...storedGoogle(), platforms: ['google-ads', 'future-ads'], copy: { structured: { google_search: { headlines: 42 } } } };
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse(stored, { etag: '"3"' }))
      .mockResolvedValueOnce(apiResponse({ ...stored, version: 4 }, { etag: '"4"' }))
      .mockResolvedValueOnce(apiResponse({ ...stored, version: 5 }, { etag: '"5"' }));

    const result = await new CampaignServiceClient().saveBrief(req, generatedReddit(), 'e', 'tlf', null, null, false, {
      take: ['reddit-ads'],
      replace: [],
      eventFields: 'base',
    });

    expect(proxyRequestWithResponse.mock.calls[1]?.[5].brief.platforms).toEqual(['google-ads', 'future-ads', 'reddit-ads']);
    expect(proxyRequestWithResponse.mock.calls[1]?.[5].brief.copy.structured.google_search).toEqual({ headlines: 42 });
    expect(result.mergedBrief?.structuredCopy?.['google_search']).toEqual({ headlines: [] });
  });

  it('does not restore a stored Reddit typed copy a confirmed replacement left out, even one the reader cannot parse', async () => {
    const stored = { ...storedGoogle(), platforms: ['google-ads', 'reddit-ads'], copy: { ...storedGoogle().copy, reddit: { unparsed: true } } };
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse(stored, { etag: '"3"' }))
      .mockResolvedValueOnce(apiResponse({ ...stored, version: 4 }, { etag: '"4"' }))
      .mockResolvedValueOnce(apiResponse({ ...stored, version: 5 }, { etag: '"5"' }));

    await new CampaignServiceClient().saveBrief(req, generatedReddit(), 'e', 'tlf', null, null, false, {
      take: ['reddit-ads'],
      replace: ['reddit-ads'],
      eventFields: 'base',
    });

    expect(proxyRequestWithResponse.mock.calls[1]?.[5].brief.copy.reddit).toBeNull();
  });

  it('keeps a stored goal and keyword list the reader cannot parse', async () => {
    const stored = { ...storedGoogle(), keywords: ['saved keyword'], targeting: { campaignGoal: 'future-goal' } };
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse(stored, { etag: '"3"' }))
      .mockResolvedValueOnce(apiResponse({ ...stored, version: 4 }, { etag: '"4"' }))
      .mockResolvedValueOnce(apiResponse({ ...stored, version: 5 }, { etag: '"5"' }));
    const incoming = { ...generatedReddit(), selectedPlatforms: ['reddit-ads', 'microsoft-ads'] as CampaignBriefOutput['selectedPlatforms'] };

    await new CampaignServiceClient().saveBrief(req, { ...incoming, keywords: briefWithSlug('e').keywords }, 'e', 'tlf', null, null, false, {
      take: ['reddit-ads', 'microsoft-ads'],
      replace: [],
      eventFields: 'base',
    });

    const sent = proxyRequestWithResponse.mock.calls[1]?.[5].brief;
    expect([sent.keywords, sent.targeting.campaignGoal]).toEqual([['saved keyword'], 'future-goal']);
  });

  it('refuses an owner whose last-seen version is not the stored one, before writing', async () => {
    proxyRequestWithResponse.mockResolvedValueOnce(apiResponse(storedGoogle(), { etag: '"3"' }));

    const result = await new CampaignServiceClient().saveBrief(req, generatedReddit(), 'e', 'tlf', 'b-1', '"2"', false, {
      take: ['reddit-ads'],
      replace: [],
      eventFields: 'incoming',
    });

    expect(result).toMatchObject({ conflict: 'merge-refused', mergeRefusal: 'moved', briefId: 'b-1' });
    expect(proxyRequestWithResponse).toHaveBeenCalledTimes(1);
  });

  it('reports a row moved mid-merge as a merge to retry, not a stale brief to save over, and hides the id', async () => {
    proxyRequestWithResponse
      .mockResolvedValueOnce(apiResponse(storedGoogle(), { etag: '"3"' }))
      .mockRejectedValueOnce(new MicroserviceError('precondition failed', 412, 'PRECONDITION_FAILED'));

    const result = await new CampaignServiceClient().saveBrief(req, generatedReddit(), 'e', 'tlf', null, null, false, {
      take: ['reddit-ads'],
      replace: [],
      eventFields: 'base',
    });

    expect(result).toMatchObject({ conflict: 'merge-refused', mergeRefusal: 'moved', briefId: '' });
  });
});

describe('CampaignServiceClient.getCampaignConversionsByAction (#7570)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GETs the encoded per-campaign path with days as a query argument', async () => {
    proxyRequest.mockResolvedValue({ campaign_id: 'c?1', actions: [], view_through_conversions: 0, truncated: false });

    await new CampaignServiceClient().getCampaignConversionsByAction(req, 'a b', 'b/1', 'c?1', 14);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/conversions-by-action', 'GET', {
      days: 14,
    });
  });

  it('refuses a request with an empty segment without calling the proxy', async () => {
    await expect(new CampaignServiceClient().getCampaignConversionsByAction(req, 'cncf', '', 'c-1')).rejects.toBeInstanceOf(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('CampaignServiceClient.getCampaignSearchTerms (#7555)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['no days, leaving the window to campaign-service', undefined, undefined],
    ['days as a query argument, never in the path (the proxy refuses a path holding ?)', 14, { days: 14 }],
  ])('GETs the encoded per-campaign path with %s', async (_label, days, query) => {
    proxyRequest.mockResolvedValue({ campaign_id: 'c?1', terms: [], truncated: false });

    await new CampaignServiceClient().getCampaignSearchTerms(req, 'a b', 'b/1', 'c?1', days);

    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_CAMPAIGN_SERVICE', '/projects/a%20b/briefs/b%2F1/campaigns/c%3F1/search-terms', 'GET', query);
  });

  it.each([
    ['no project', '', 'b-1', 'c-1'],
    ['no brief id', 'cncf', '', 'c-1'],
    ['no campaign id', 'cncf', 'b-1', ''],
  ])('refuses a request with %s without calling the proxy', async (_label, slug, brief, campaign) => {
    await expect(new CampaignServiceClient().getCampaignSearchTerms(req, slug, brief, campaign)).rejects.toBeInstanceOf(ServiceValidationError);

    expect(proxyRequest).not.toHaveBeenCalled();
  });
});
