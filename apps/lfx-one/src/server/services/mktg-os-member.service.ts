// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MktgOsDashboardRequest,
  MktgOsEmbedPerson,
  MktgOsMemberEngagement,
  MktgOsMemberResult,
  MktgOsMemberSummaryRequest,
  MktgOsMemberSummaryResult,
  Project,
} from '@lfx-one/shared/interfaces';
import { parseMemberSummary } from '@lfx-one/shared/utils/mktg-os-embed.utils';
import type { Request } from 'express';
import { JWKS, JWT } from 'jose';

import { DashboardDiagnostic, DashboardFailure } from '../helpers/mktg-os-dashboard-diagnostic.helper';
import { readBoundedBody } from '../helpers/mktg-os-instance-call.helper';
import { exchangeRefreshTokenForAudience } from '../utils/refresh-token-exchange.util';

/** Dev-only. Neither the frame nor the model chooses an endpoint, token, tool, or project UID. */
export class MktgOsMemberService {
  private readonly issuer = 'https://linuxfoundation-dev.auth0.com/';
  private readonly audience = 'https://lfx-mcp.dev.v2.cluster.linuxfound.info/mcp';
  private readonly version = '2025-06-18';
  private readonly api = 'https://lfx-api.dev.v2.cluster.linuxfound.info/';
  private readonly summaryAnchors: Record<MktgOsMemberSummaryRequest['project'], string> = {
    tlf: 'a27394a3-7a6c-4d0f-9e0f-692d8753924f',
    'agentic-ai-foundation': 'dd3528a3-9be1-4a77-bf91-2c0b704ac211',
    pytorch: '00d582b6-496d-4a92-9091-842324348e20',
  };

  public enabled(): boolean {
    return (
      process.env['MKTG_OS_MCP_DEV_ENABLED'] === 'true' &&
      process.env['PCC_AUTH0_ISSUER_BASE_URL'] === this.issuer &&
      process.env['PCC_AUTH0_AUDIENCE'] === this.api
    );
  }

  public async search(req: Request, person: MktgOsEmbedPerson, slug: string, searchName: string, signal: AbortSignal): Promise<MktgOsMemberResult> {
    if (!this.enabled() || !req.bearerToken) return { ok: false };

    // The fixed LF dev resolver uses the initiating OIDC bearer and the same deadline as MCP.
    if (slug !== 'tlf') return { ok: false };
    const resolved = await fetch(this.api + 'projects/slug-to-uid/tlf', {
      signal,
      redirect: 'error',
      headers: { Authorization: `Bearer ${req.bearerToken}` },
    });
    const body = resolved.ok && (await readBoundedBody(resolved, 4096));
    if (!body) return { ok: false };
    const project = JSON.parse(body);
    signal.throwIfAborted();
    if (typeof project?.uid !== 'string' || !project.uid.trim() || project.uid.length > 128) return { ok: false };

    const token = await this.initialize(req, person, signal);
    if (!token) return { ok: false };
    const result = await this.rpc(token, signal, 2, 'tools/call', {
      name: 'search_members',
      arguments: { project_uid: project.uid, search_name: searchName, page_size: 10 },
    });
    return memberCompanies(result, project.uid);
  }

  /** Fixed count queries only. No record lists, arbitrary predicates, cross-project joins or partial totals. */
  public async summary(
    req: Request,
    person: MktgOsEmbedPerson,
    request: MktgOsDashboardRequest,
    signal: AbortSignal,
    diagnostic: DashboardDiagnostic = new DashboardDiagnostic()
  ): Promise<MktgOsMemberSummaryResult | MktgOsMemberEngagement> {
    diagnostic.at('directory');
    if (!this.enabled() || !req.bearerToken) return { ok: false };
    const bearer = req.bearerToken;
    const { project } = request;
    const uid = await this.summaryRoot(bearer, person.username, project, signal);
    const token = await this.initialize(req, person, signal, request.type === 'lfx-member-engagement', diagnostic);
    if (!token) return { ok: false };

    // The query service normalizes timestamps to whole seconds and date-only bounds to UTC calendar days.
    const now = Math.floor(Date.now() / 1000) * 1000;
    if (request.type === 'lfx-member-engagement') {
      const result = await this.engagement(token, project, new Date(now), signal, diagnostic);
      diagnostic.at('directory-recheck');
      await this.summaryRoot(bearer, person.username, project, signal);
      return result;
    }
    const { days } = request;
    const stamp = (offset: number) => new Date(now + offset * 86400000).toISOString();
    const date = (offset: number) => stamp(offset).slice(0, 10);
    const asOf = stamp(0);
    const ranges = [
      {},
      { date_field: 'start_date', date_from: date(1 - days), date_to: date(0) },
      { date_field: 'end_date', date_from: date(0), date_to: date(days - 1) },
      { date_field: 'created_at', date_from: stamp(-days), date_to: asOf },
      { date_field: 'updated_at', date_from: stamp(-days), date_to: asOf },
    ];
    const [activeMemberships, started, ending, created, updated] = await diagnostic.readCounts(signal, async (index) => {
      const result = await this.rpc(token, signal, 2 + index, 'tools/call', {
        name: 'count_lfx_resources',
        arguments: { type: 'project_membership', filters_all: ['project_uid:' + uid, 'status:Active'], ...ranges[index] },
      });
      return memberCount(result);
    });
    signal.throwIfAborted();
    diagnostic.at('directory-recheck');
    await this.summaryRoot(bearer, person.username, project, signal);
    diagnostic.at('summary');
    const summary = parseMemberSummary({ ok: true, project, days, visibility: 'caller', activeMemberships, started, ending, created, updated, asOf }, request);
    if (!summary.ok) diagnostic.finish('inconsistent');
    return summary;
  }

  /** Bind counts to the exact root. Never use picker results or follow an ancestor here. */
  private async summaryRoot(bearer: string, actor: string, slug: MktgOsMemberSummaryRequest['project'], signal: AbortSignal): Promise<string> {
    if (!bearer || !actor || !Object.hasOwn(this.summaryAnchors, slug)) throw new Error('Invalid workspace');
    const uid = this.summaryAnchors[slug];
    const [root, index] = await Promise.all([
      this.directoryGet<Project>('projects/' + uid, bearer, signal),
      this.directoryGet<{ uid: string }>('projects/slug-to-uid/' + slug, bearer, signal),
    ]);
    if (index.uid !== uid || root.uid !== uid || root.slug !== slug || root.stage !== 'Active') throw new Error('Invalid workspace');
    return uid;
  }

  private async directoryGet<T>(path: string, bearer: string, signal: AbortSignal): Promise<T> {
    signal.throwIfAborted();
    const url = new URL(path, this.api);
    url.searchParams.set('v', '1');
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: { Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Directory unavailable');
    }
    const value = await readBoundedBody(response, 2_000_000);
    if (!value) throw new Error('Empty directory response');
    return JSON.parse(value) as T;
  }

  /** MCP semantic layer recipe 25. Only a server-selected month and a checked foundation may enter this query. */
  private async engagement(
    token: string,
    project: MktgOsDashboardRequest['project'],
    now: Date,
    signal: AbortSignal,
    diagnostic: DashboardDiagnostic
  ): Promise<MktgOsMemberEngagement> {
    diagnostic.at('dimensions');
    const metrics = 'member_orgs_active,member_orgs_with_any_touch,member_orgs_zero_activity';
    const foundation = 'touch_key__foundation_slug';
    const period = 'metric_time__month';
    const dimensions = toolJson(
      await this.rpc(token, signal, 2, 'tools/call', {
        name: 'explore_lfx_semantic_layer',
        arguments: { action: 'get_dimensions', metrics },
      })
    );
    if (
      !Array.isArray(dimensions) ||
      !dimensions.some((d) => d?.name === foundation) ||
      !dimensions.some(
        (d) =>
          d?.name === period ||
          (d?.name === 'metric_time' &&
            Array.isArray(d.queryable_time_granularities) &&
            d.queryable_time_granularities.some((unit: unknown) => typeof unit === 'string' && unit.toLowerCase() === 'month'))
      )
    )
      throw new DashboardFailure('shape');
    diagnostic.at('metrics');
    const first = priorReportingMonthStart(now);
    const result = toolJson(
      await this.rpc(token, signal, 3, 'tools/call', {
        name: 'query_lfx_semantic_layer',
        arguments: {
          metrics,
          group_by: foundation + ',' + period,
          limit: 1,
          where: `{{ Dimension('touch_key__foundation_slug') }} = '${project}' AND {{ TimeDimension('metric_time','MONTH') }} = '${first}'`,
        },
      })
    );
    if (
      !record(result) ||
      result['row_count'] !== 1 ||
      result['truncated'] !== false ||
      !Array.isArray(result['data']) ||
      result['data'].length !== 1 ||
      !record(result['data'][0]) ||
      !Array.isArray(result['columns'])
    )
      throw new DashboardFailure('incomplete');
    const expected = [foundation, period, ...metrics.split(',')].sort().join(',');
    const row = result['data'][0];
    for (const keys of [result['columns'], Object.keys(row)]) {
      if (
        keys.length !== 5 ||
        !keys.every((k) => typeof k === 'string' && /^[A-Za-z_]+$/.test(k)) ||
        keys
          .map((k) => k.toLowerCase())
          .sort()
          .join(',') !== expected
      )
        throw new DashboardFailure('shape');
    }
    const values = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase(), v]));
    const observed = values[period];
    if (
      values[foundation] !== project ||
      typeof observed !== 'string' ||
      ![first, first + 'T00:00:00', first + 'T00:00:00Z', first + 'T00:00:00+00:00', first + 'T00:00:00.000Z'].includes(observed)
    )
      throw new DashboardFailure('scope');
    diagnostic.at('active-companies');
    const activeCompanies = checkedCount(values['member_orgs_active']);
    diagnostic.at('engaged-companies');
    const engagedCompanies = checkedCount(values['member_orgs_with_any_touch']);
    diagnostic.at('inactive-companies');
    const inactiveCompanies = checkedCount(values['member_orgs_zero_activity']);
    diagnostic.at('measurement');
    if (activeCompanies === 0 || engagedCompanies + inactiveCompanies !== activeCompanies) throw new DashboardFailure('inconsistent');
    return { ok: true, visibility: 'staff', project, month: first.slice(0, 7), activeCompanies, engagedCompanies, inactiveCompanies, asOf: now.toISOString() };
  }

  private async initialize(
    req: Request,
    person: MktgOsEmbedPerson,
    signal: AbortSignal,
    staffOnly = false,
    diagnostic?: DashboardDiagnostic
  ): Promise<string | null> {
    diagnostic?.at('exchange');
    const clientId = process.env['PCC_AUTH0_CLIENT_ID'];
    const clientSecret = process.env['PCC_AUTH0_CLIENT_SECRET'];
    if (!this.enabled() || !clientId || !clientSecret || !req.bearerToken) {
      diagnostic?.finish('missing-prerequisite');
      return null;
    }
    // Never reuse the Gateway cache slot. Auth0 can answer 200 with the original API audience.
    const token = await exchangeRefreshTokenForAudience(
      req,
      {
        issuerBaseUrl: this.issuer,
        clientId,
        clientSecret,
        audience: this.audience,
        scope: 'read:all',
        signal,
      },
      diagnostic
    );
    if (!token) return null;
    signal.throwIfAborted();
    diagnostic?.at('keys');
    const response = await fetch(`${this.issuer}.well-known/jwks.json`, { signal, redirect: 'error' });
    const keys = response.ok && (await readBoundedBody(response, 65536));
    if (!keys) return null;
    diagnostic?.at('claims');
    const claims = JWT.verify(token, JWKS.asKeyStore(JSON.parse(keys)), {
      algorithms: ['RS256'],
      issuer: this.issuer,
      subject: person.legacySub,
      audience: this.audience,
    }) as Record<string, unknown>;
    const aud = claims['aud'];
    if (
      (aud !== this.audience && !(Array.isArray(aud) && aud.length === 1 && aud[0] === this.audience)) ||
      ('azp' in claims && claims['azp'] !== clientId) ||
      ('client_id' in claims && claims['client_id'] !== clientId) ||
      typeof claims['exp'] !== 'number' ||
      claims['scope'] !== 'read:all' ||
      (claims['client_id'] ?? claims['azp']) !== clientId ||
      person.legacySub.endsWith('@clients')
    ) {
      diagnostic?.finish('denied');
      return null;
    }

    if (staffOnly) {
      const staff = claims['http://lfx.dev/claims/lf_staff'];
      if (staff !== true) {
        diagnostic?.finish(staff === false || staff === undefined ? 'staff-required' : 'denied');
        return null;
      }
    }

    diagnostic?.at('initialize');
    const init = await this.rpc(token, signal, 1, 'initialize', {
      protocolVersion: this.version,
      capabilities: {},
      clientInfo: { name: 'lfx-one-marketing-os', version: '1.0' },
    });
    if (init['protocolVersion'] !== this.version) {
      diagnostic?.finish('version');
      return null;
    }
    diagnostic?.at('initialized');
    await this.rpc(token, signal, null, 'notifications/initialized', {});
    return token;
  }

  /** LFX MCP uses stateless Streamable HTTP. Accept only the reply matching this request. */
  private async rpc(token: string, signal: AbortSignal, id: number | null, method: string, params: object): Promise<Record<string, unknown>> {
    const response = await fetch(this.audience, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': this.version,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: id ?? undefined, method, params }),
    });
    if (!response.ok || response.headers.has('mcp-session-id')) {
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403) throw new DashboardFailure('http-auth');
      if (response.status === 429) throw new DashboardFailure('http-limit');
      throw new DashboardFailure(response.ok ? 'unexpected-session' : 'http-error');
    }
    const body = await readBoundedBody(response, 256 * 1024);
    if (id === null) {
      if (response.status === 202 && body === '') return {};
      throw new DashboardFailure('notification');
    }
    if (!body) throw new DashboardFailure(body === null ? 'oversize' : 'empty');
    const mime = response.headers.get('content-type')?.split(';')[0].trim();
    const messages: string[] = [];
    if (mime === 'application/json') messages.push(body);
    if (mime === 'text/event-stream') {
      for (const block of body.split(/\r?\n\r?\n/)) {
        const data = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5))
          .join('\n');
        if (data.trim()) messages.push(data);
      }
    }
    if (messages.length !== 1) throw new DashboardFailure('envelope');
    for (const message of messages) {
      const reply: unknown = JSON.parse(message);
      if (record(reply) && 'error' in reply) throw new DashboardFailure('rpc-error');
      if (record(reply) && reply['jsonrpc'] === '2.0' && reply['id'] === id && !('error' in reply) && record(reply['result'])) return reply['result'];
    }
    throw new DashboardFailure('envelope');
  }
}

/** Lens recipe 25 uses Pacific calendar months. Anchor the label to the same instant as the signed UTC asOf, even across midnight. */
function priorReportingMonthStart(asOf: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric' }).formatToParts(asOf);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) throw new DashboardFailure('scope');
  // UTC arithmetic here only formats a date label and handles January rollover.
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** These MCP tools emit one JSON text block. Never relay the block or the generated query. */
function toolJson(result: Record<string, unknown>, kind: 'count' | 'engagement' = 'engagement'): unknown {
  if (result['isError'] === true) throw DashboardFailure.toolRejection(result, kind);
  const content = result['content'];
  if (
    (result['isError'] !== undefined && result['isError'] !== false) ||
    'structuredContent' in result ||
    !Array.isArray(content) ||
    content.length !== 1 ||
    !record(content[0]) ||
    content[0]['type'] !== 'text' ||
    typeof content[0]['text'] !== 'string' ||
    content[0]['text'].length > 131072
  )
    throw new DashboardFailure('shape');
  return JSON.parse(content[0]['text']);
}

function checkedCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 2147483647) throw new DashboardFailure('shape');
  return value;
}

/** A lower bound, missing value or error is never zero. */
function memberCount(result: Record<string, unknown>): number {
  const payload = toolJson(result, 'count');
  if (
    !record(payload) ||
    payload['complete'] !== true ||
    payload['visibility'] !== 'caller' ||
    typeof payload['note'] !== 'string' ||
    Object.keys(payload).length !== 4
  )
    throw new DashboardFailure(record(payload) && payload['complete'] === false ? 'incomplete' : 'shape');
  return checkedCount(payload['count']);
}

/** Never relay MCP text, contact fields, opaque page tokens or a row outside the selected project. */
function memberCompanies(result: Record<string, unknown>, projectUid: string): MktgOsMemberResult {
  const payload = result['structuredContent'];
  if (result['isError'] || !record(payload) || !Array.isArray(payload['resources']) || payload['resources'].length > 10) return { ok: false };
  const companies = [];
  for (const item of payload['resources']) {
    const data = record(item) && item['data'];
    if (!record(data) || data['project_uid'] !== projectUid || data['status'] !== 'Active') return { ok: false };
    const name = data['company_name'];
    const tier = data['tier_name'];
    if (typeof name !== 'string' || !name.trim() || name.length > 255) return { ok: false };
    companies.push({ name, ...(typeof tier === 'string' && tier.length <= 255 && tier ? { tier } : {}) });
  }
  return { ok: true, companies, hasMore: !!payload['page_token'] };
}
