// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MARKETING_OS_ACCOUNT_HEADER,
  MARKETING_OS_ACCOUNT_PATTERN,
  MARKETING_OS_ACCESS_ENDED_CODES,
  MARKETING_OS_BRAND_SCHEMA_HEADER,
  MARKETING_OS_BRAND_SCHEMA_VERSION,
  MARKETING_OS_ERROR_MESSAGES,
  MARKETING_OS_FILE_LIMIT,
  MARKETING_OS_GATEWAY_PREFIX,
  MARKETING_OS_LOGO_TYPES,
  MARKETING_OS_MAX_AUDIT_EXPORT_BYTES,
  MARKETING_OS_MAX_ERROR_BYTES,
  MARKETING_OS_MAX_LOGO_BYTES,
  MARKETING_OS_READ_TIMEOUT_MS,
  MARKETING_OS_WRITE_TIMEOUT_MS,
} from '@lfx-one/shared/constants';
import type {
  MarketingOsAdminPeopleQuery,
  MarketingOsAdminPeopleResponse,
  MarketingOsCampaignRun,
  MarketingOsPlaybookOverview,
  MarketingOsPlaybookSource,
  MarketingOsApproval,
  MarketingOsApprovalDecisionRequest,
  MarketingOsApprovalDecisionResponse,
  MarketingOsApprovalLive,
  MarketingOsAuditExportResult,
  MarketingOsComputeExportResult,
  MarketingOsAuditQuery,
  MarketingOsAuditResponse,
  MarketingOsBotAdminSummary,
  MarketingOsBrandBookAction,
  MarketingOsBrandBookState,
  MarketingOsBrandLogoRequest,
  MarketingOsBriefResult,
  MarketingOsChatDisclosure,
  MarketingOsChatInfo,
  MarketingOsChatMessage,
  MarketingOsChatRunRequest,
  MarketingOsChatStopResponse,
  MarketingOsConversationsResponse,
  MarketingOsFileHeaders,
  MarketingOsJsonResult,
  MarketingOsLogoResult,
  MarketingOsModelSaveRequest,
  MarketingOsModelSaveResult,
  MarketingOsModelSettings,
  MarketingOsModelTestRequest,
  MarketingOsModelTestResult,
  MarketingOsModelUsageResponse,
  MarketingOsSavedModel,
  MarketingOsSession,
  MarketingOsUpstreamRequest,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { isBaseApiError, MicroserviceError } from '../errors';
import { getCodeForStatus, getDefaultMessageForStatus } from '../helpers/http-status.helper';
import { redactPersonPath } from '../utils/redact-person-path.util';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

const SERVICE = 'LFX_V2_MARKETING_OS_SERVICE';

/**
 * Passes a person's requests to their project's Marketing OS with their own bearer token. Access, validation and every
 * business rule stay with the service; this adds the address, the `MOS-Account` relay, time limits and error mapping.
 * Callers validate IDs before they reach a path.
 */
export class MarketingOsService {
  public constructor(private readonly proxy: MicroserviceProxyService = new MicroserviceProxyService()) {}

  public getSession(req: Request, projectUid: string): Promise<MarketingOsJsonResult<MarketingOsSession>> {
    return this.json(req, { projectUid, path: '/session', method: 'GET' });
  }

  public getJourneys(req: Request, projectUid: string): Promise<MarketingOsJsonResult<{ events: { id: string; title: string; date: string }[] }>> {
    return this.json(req, { projectUid, path: '/api/journeys', method: 'GET' });
  }

  public getFiles(req: Request, projectUid: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: '/api/files', method: 'GET' });
  }

  public getFileText(req: Request, projectUid: string, fileId: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/files/${fileId}/text`, method: 'GET' });
  }

  public uploadFile(req: Request, projectUid: string, name: string, type: string, key: string, bytes: Uint8Array<ArrayBuffer>): Promise<MarketingOsJsonResult> {
    return this.json(req, {
      projectUid,
      path: '/api/files',
      method: 'POST',
      search: { name },
      rawBody: bytes,
      headers: { 'Content-Type': type, 'Idempotency-Key': key },
      timeoutMs: 120_000,
    });
  }

  public downloadFile(req: Request, projectUid: string, fileId: string): Promise<Uint8Array> {
    const request: MarketingOsUpstreamRequest = { projectUid, path: `/api/files/${fileId}`, method: 'GET', headers: { Accept: '*/*' }, timeoutMs: 120_000 };
    return this.withTimeout(request, async (signal) => {
      const response = await this.send(req, { ...request, signal });
      if (!/^attachment(?:;|$)/i.test(response.headers.get('content-disposition') ?? '')) throw await this.unexpected(response, request);
      const bytes = await readBytes(response, MARKETING_OS_FILE_LIMIT);
      if (!bytes) throw await this.unexpected(response, request);
      return bytes;
    });
  }

  public getConversationFiles(req: Request, projectUid: string, conversationId: string, cursor?: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/conversations/${conversationId}/files`, method: 'GET', search: { cursor } });
  }

  public getCreativeWork(req: Request, projectUid: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: '/api/creative-work', method: 'GET' });
  }

  public getArtifacts(req: Request, projectUid: string, cursor?: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: '/api/artifacts', method: 'GET', search: { cursor } });
  }

  public getArtifact(req: Request, projectUid: string, artifactId: string, content: boolean): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/artifacts/${artifactId}${content ? '/content' : ''}`, method: 'GET' });
  }

  public saveArtifact(
    req: Request,
    projectUid: string,
    artifactId: string,
    version: string,
    key: string,
    body: Record<string, unknown>
  ): Promise<MarketingOsJsonResult> {
    return this.json(req, {
      projectUid,
      path: `/api/artifacts/${artifactId}/content`,
      method: 'PUT',
      headers: { 'If-Match': version, 'Idempotency-Key': key },
      body,
    });
  }

  public getDeck(req: Request, projectUid: string, deckId: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/brand-decks/${deckId}`, method: 'GET' });
  }

  public saveDeck(req: Request, projectUid: string, deckId: string, body: Record<string, unknown>): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/brand-decks/${deckId}/revisions`, method: 'POST', body });
  }

  // The gateway checks the current project, ownership, visibility and revision on each operation.
  public listPlans(req: Request, projectUid: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: '/api/plans', method: 'GET' });
  }

  public getPlan(req: Request, projectUid: string, planId: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/plans/${planId}`, method: 'GET' });
  }

  public createPlan(req: Request, projectUid: string, body: Record<string, unknown>): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: '/api/plans', method: 'POST', body });
  }

  public updatePlan(req: Request, projectUid: string, planId: string, action: 'save' | 'share', body: Record<string, unknown>): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/plans/${planId}/${action}`, method: 'POST', body });
  }

  public getPlanConversation(req: Request, projectUid: string, planId: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/plans/${planId}/conversation`, method: 'GET' });
  }

  public getPlanSlides(req: Request, projectUid: string, planId: string, materialId: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/plans/${planId}/materials/${materialId}/slides`, method: 'GET' });
  }

  public declinePlanTurn(req: Request, projectUid: string, planId: string, turnId: string): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/plans/${planId}/conversation/${turnId}/decline`, method: 'POST', body: {} });
  }

  // The gateway checks the caller's current admin grant on every request. Only public fields may return to the browser.
  public async getModelSettings(req: Request, projectUid: string): Promise<MarketingOsJsonResult<MarketingOsModelSettings>> {
    const result = await this.json<MarketingOsModelSettings>(req, { projectUid, method: 'GET', path: '/api/model-settings' });
    const { saved, standard, paused, revision, options } = result.data;
    const { ollama, openrouter } = options;
    const { provider, model, keyReference } = standard;
    return {
      ...result,
      data: {
        saved: publicSavedModel(saved),
        standard: { provider, model, keyReference },
        paused,
        revision,
        options: {
          ...(ollama && { ollama: { models: ollama.models, message: ollama.message } }),
          ...(openrouter && {
            openrouter: {
              models: openrouter.models,
              keys: openrouter.keys.filter((name) => /^OPENROUTER_[A-Z0-9_]{1,60}$/.test(name)),
              paidCalls: openrouter.paidCalls,
              exact: openrouter.exact,
              hasKey: openrouter.hasKey,
              requiresKey: openrouter.requiresKey === true,
              suggestedModel: openrouter.suggestedModel,
            },
          }),
        },
      },
    };
  }

  public async testModelSettings(
    req: Request,
    projectUid: string,
    body: MarketingOsModelTestRequest
  ): Promise<MarketingOsJsonResult<MarketingOsModelTestResult>> {
    const result = await this.json<MarketingOsModelTestResult>(req, { projectUid, method: 'POST', path: '/api/model-settings/test', body });
    if (result.data.ok === true) return { ...result, data: { ok: true } };
    const code = publicModelCode(result.data.code, 'MODEL_NOT_CHECKED');
    return { ...result, data: { ok: false, code, message: MARKETING_OS_ERROR_MESSAGES[code] } };
  }

  public async saveModelSettings(
    req: Request,
    projectUid: string,
    body: MarketingOsModelSaveRequest
  ): Promise<MarketingOsJsonResult<MarketingOsModelSaveResult>> {
    const result = await this.json<MarketingOsModelSaveResult>(req, { projectUid, method: 'POST', path: '/api/model-settings', body });
    const saved = result.data.saved;
    if ('follow' in body && saved === null) return { ...result, data: { saved: null } };
    // A reply to a credential-bearing write can confirm only the exact public choice that was sent.
    if (
      'choice' in body &&
      saved?.revision === body.revision + 1 &&
      saved.provider === body.choice.provider &&
      saved.model === body.choice.model &&
      saved.keyReference === body.choice.keyReference &&
      typeof saved.createdAt === 'string' &&
      Number.isFinite(Date.parse(saved.createdAt))
    ) {
      return { ...result, data: { saved: publicSavedModel(saved) } };
    }
    throw new MicroserviceError('Unexpected model settings response', 502, 'BAD_GATEWAY', { operation: 'save_marketing_os_model_settings', service: SERVICE });
  }

  // ── Admin: Usage, Audit, People & Bot summary ───────────────────────────────

  public getModelUsage(req: Request, projectUid: string, range: { from?: string; to?: string }): Promise<MarketingOsJsonResult<MarketingOsModelUsageResponse>> {
    return this.json(req, {
      projectUid,
      path: '/api/platform-usage',
      method: 'GET',
      search: { from: range.from, to: range.to },
    });
  }

  public getAuditEvents(req: Request, projectUid: string, query: MarketingOsAuditQuery): Promise<MarketingOsJsonResult<MarketingOsAuditResponse>> {
    return this.json(req, {
      projectUid,
      path: '/api/admin/audit-events',
      method: 'GET',
      search: {
        from: query.from,
        to: query.to,
        limit: query.limit !== undefined ? String(query.limit) : undefined,
        cursor: query.cursor,
        search: query.search,
        eventType: query.eventType,
      },
    });
  }

  public async exportAuditCsv(req: Request, projectUid: string, query: Omit<MarketingOsAuditQuery, 'limit' | 'cursor'>): Promise<MarketingOsAuditExportResult> {
    const request: MarketingOsUpstreamRequest = {
      projectUid,
      path: '/api/admin/audit-events/export',
      method: 'GET',
      search: {
        from: query.from,
        to: query.to,
        search: query.search,
        eventType: query.eventType,
      },
      headers: { Accept: 'text/csv, text/plain' },
      timeoutMs: MARKETING_OS_READ_TIMEOUT_MS,
    };
    return this.withTimeout(request, async (signal) => {
      const response = await this.send(req, { ...request, signal });
      if (!response.headers.get('content-type')?.startsWith('text/csv')) throw await this.unexpected(response, request);
      const bytes = await readBytes(response, MARKETING_OS_MAX_AUDIT_EXPORT_BYTES);
      if (!bytes) throw await this.unexpected(response, request);
      const truncatedRaw = response.headers.get('openbot-export-truncated');
      const truncatedCount = truncatedRaw && /^\d+$/.test(truncatedRaw) ? Number(truncatedRaw) : null;
      return {
        csv: new TextDecoder().decode(bytes),
        truncatedCount,
        ...this.fileHeaders(response),
      };
    });
  }

  public async exportComputeCsv(req: Request, projectUid: string, range: { from: string; to: string }): Promise<MarketingOsComputeExportResult> {
    const request: MarketingOsUpstreamRequest = {
      projectUid,
      path: '/api/admin/computer-usage/export',
      method: 'GET',
      search: range,
      headers: { Accept: 'text/csv, text/plain' },
      timeoutMs: MARKETING_OS_READ_TIMEOUT_MS,
    };
    return this.withTimeout(request, async (signal) => {
      const response = await this.send(req, { ...request, signal });
      if (!response.headers.get('content-type')?.startsWith('text/csv')) throw await this.unexpected(response, request);
      const bytes = await readBytes(response, MARKETING_OS_MAX_AUDIT_EXPORT_BYTES);
      if (!bytes) throw await this.unexpected(response, request);
      return { csv: new TextDecoder().decode(bytes), ...this.fileHeaders(response) };
    });
  }

  public getAdminPeople(req: Request, projectUid: string, query: MarketingOsAdminPeopleQuery): Promise<MarketingOsJsonResult<MarketingOsAdminPeopleResponse>> {
    return this.json(req, {
      projectUid,
      path: '/api/admin/people',
      method: 'GET',
      search: { search: query.search, cursor: query.cursor },
    });
  }

  public getBotAdminSummary(req: Request, projectUid: string, days: 7 | 30 | 90): Promise<MarketingOsJsonResult<MarketingOsBotAdminSummary>> {
    return this.json(req, {
      projectUid,
      path: '/api/bot-admin/summary',
      method: 'GET',
      search: { days: String(days) },
    });
  }

  /** Generic validated JSON relay for Admin Controls, Org People/Roles/Invites/Access Log, and Connections. */
  public adminJson<T = unknown>(
    req: Request,
    projectUid: string,
    path: string,
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    options: { search?: Record<string, string | undefined>; body?: unknown } = {}
  ): Promise<MarketingOsJsonResult<T>> {
    return this.json<T>(req, {
      projectUid,
      path,
      method,
      ...(options.search && { search: options.search }),
      ...(options.body !== undefined && { body: options.body }),
    });
  }

  // ── Chat ────────────────────────────────────────────────────────────────────

  public getPlaybookOverview(req: Request, projectUid: string): Promise<MarketingOsJsonResult<MarketingOsPlaybookOverview>> {
    return this.json(req, { projectUid, path: '/api/journeys/playbooks/overview', method: 'GET' });
  }

  public getPlaybookRun(req: Request, projectUid: string, runId: string): Promise<MarketingOsJsonResult<MarketingOsCampaignRun>> {
    return this.json(req, { projectUid, path: `/api/journeys/playbooks/runs/${runId}`, method: 'GET' });
  }

  public ingestPlaybookUrl(req: Request, projectUid: string, url: string): Promise<MarketingOsJsonResult<MarketingOsPlaybookSource>> {
    return this.json(req, { projectUid, path: '/api/journeys/playbooks/ingest-url', method: 'POST', body: { url } });
  }

  public createPlaybookRun(req: Request, projectUid: string, body: Record<string, unknown>): Promise<MarketingOsJsonResult<{ id: string }>> {
    return this.json(req, { projectUid, path: '/api/journeys/playbooks/runs', method: 'POST', body });
  }

  public getChatInfo(req: Request, projectUid: string): Promise<MarketingOsJsonResult<MarketingOsChatInfo>> {
    return this.json(req, { projectUid, path: '/api/chat/info', method: 'GET' });
  }

  public getConversations(req: Request, projectUid: string, botId: string | undefined, cursor: string | undefined) {
    return this.json<MarketingOsConversationsResponse>(req, { projectUid, path: '/api/conversations', method: 'GET', search: { botId, cursor } });
  }

  /** Asks the service for a new thread ID. It accepts only IDs it issued. */
  public createThread(req: Request, projectUid: string): Promise<MarketingOsJsonResult<{ threadId: string }>> {
    return this.json(req, { projectUid, path: '/api/conversation-threads', method: 'POST', body: {} });
  }

  /** The service reads a thread for one Bot, so `agentId` is required. */
  public getMessages(req: Request, projectUid: string, threadId: string, agentId: string) {
    return this.json<{ messages: MarketingOsChatMessage[] }>(req, {
      projectUid,
      path: `/api/chat/threads/${threadId}/messages`,
      method: 'GET',
      search: { agentId },
    });
  }

  /** Whether this chat's text would go to an outside model service. */
  public getDisclosure(req: Request, projectUid: string, threadId: string): Promise<MarketingOsJsonResult<MarketingOsChatDisclosure>> {
    return this.json(req, { projectUid, path: '/api/chat/attachments', method: 'GET', search: { threadId } });
  }

  /** Starts one reply. Never retried: a second run would ask the model twice. */
  public openRun(req: Request, projectUid: string, botId: string, body: MarketingOsChatRunRequest, signal: AbortSignal): Promise<Response> {
    return this.stream(req, { projectUid, path: `/api/chat/agent/${botId}/run`, method: 'POST', body, signal });
  }

  /** Rejoins a reply in progress, or returns the saved conversation. Starts nothing. */
  public openConnect(req: Request, projectUid: string, botId: string, threadId: string, signal: AbortSignal): Promise<Response> {
    return this.stream(req, { projectUid, path: `/api/chat/agent/${botId}/connect`, method: 'POST', body: { threadId }, signal });
  }

  public stopRun(req: Request, projectUid: string, botId: string, threadId: string, runId: string | undefined) {
    return this.json<MarketingOsChatStopResponse>(req, {
      projectUid,
      path: `/api/chat/agent/${botId}/stop/${threadId}`,
      method: 'POST',
      body: runId ? { runId } : {},
    });
  }

  // ── Approvals ───────────────────────────────────────────────────────────────

  public getApprovals(req: Request, projectUid: string, threadId: string | undefined): Promise<MarketingOsJsonResult<{ approvals: MarketingOsApproval[] }>> {
    return this.json(req, { projectUid, path: '/api/approvals', method: 'GET', search: { threadId } });
  }

  public getApproval(req: Request, projectUid: string, approvalId: string): Promise<MarketingOsJsonResult<{ approval: MarketingOsApproval }>> {
    return this.json(req, { projectUid, path: `/api/approvals/${approvalId}`, method: 'GET' });
  }

  public getApprovalLive(req: Request, projectUid: string, approvalId: string): Promise<MarketingOsJsonResult<{ live: MarketingOsApprovalLive }>> {
    return this.json(req, { projectUid, path: `/api/approvals/${approvalId}/live`, method: 'GET' });
  }

  /** Approving runs the action before it answers, so this waits as long as any write. */
  public decideApproval(
    req: Request,
    projectUid: string,
    approvalId: string,
    body: MarketingOsApprovalDecisionRequest
  ): Promise<MarketingOsJsonResult<MarketingOsApprovalDecisionResponse>> {
    return this.json(req, { projectUid, path: `/api/approvals/${approvalId}/decision`, method: 'POST', body });
  }

  // ── Brand Book ──────────────────────────────────────────────────────────────

  public getBrandBook(req: Request, projectUid: string): Promise<MarketingOsJsonResult<MarketingOsBrandBookState>> {
    return this.json(req, { projectUid, path: '/api/brand-book', method: 'GET', headers: this.brandHeaders() });
  }

  public brandBookAction(req: Request, projectUid: string, action: MarketingOsBrandBookAction, body: unknown): Promise<MarketingOsJsonResult> {
    return this.json(req, { projectUid, path: `/api/brand-book/${action}`, method: 'POST', body, headers: this.brandHeaders() });
  }

  /** The approved book as Markdown. A POST upstream, because the approved version it was asked for is named in the body. */
  public async getBrief(req: Request, projectUid: string, approvedId: string): Promise<MarketingOsBriefResult> {
    const request: MarketingOsUpstreamRequest = {
      projectUid,
      path: '/api/brand-book/brief',
      method: 'POST',
      body: { kind: 'approved', approvedId },
      headers: this.brandHeaders(),
    };
    return this.withTimeout(request, async (signal) => {
      const response = await this.send(req, { ...request, signal });
      if (!response.headers.get('content-type')?.startsWith('text/markdown')) throw await this.unexpected(response, request);
      return { markdown: await response.text(), ...this.fileHeaders(response) };
    });
  }

  /** One logo of the approved book. The service decides whether its address may be read, and refuses any other. */
  public async getLogo(req: Request, projectUid: string, body: MarketingOsBrandLogoRequest): Promise<MarketingOsLogoResult> {
    const request: MarketingOsUpstreamRequest = {
      projectUid,
      path: '/api/brand-book/logo',
      method: 'POST',
      body,
      headers: { ...this.brandHeaders(), Accept: MARKETING_OS_LOGO_TYPES.join(', ') },
      timeoutMs: MARKETING_OS_READ_TIMEOUT_MS,
    };
    return this.withTimeout(request, async (signal) => {
      const response = await this.send(req, { ...request, signal });
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
      if (!MARKETING_OS_LOGO_TYPES.includes(contentType)) throw await this.unexpected(response, request);
      const bytes = await readBytes(response, MARKETING_OS_MAX_LOGO_BYTES);
      if (!bytes) throw await this.unexpected(response, request);
      return { bytes, contentType, ...this.fileHeaders(response) };
    });
  }

  private brandHeaders(): Record<string, string> {
    return { [MARKETING_OS_BRAND_SCHEMA_HEADER]: MARKETING_OS_BRAND_SCHEMA_VERSION };
  }

  private fileHeaders(response: Response): MarketingOsFileHeaders {
    return {
      contentDisposition: response.headers.get('content-disposition'),
      contentSecurityPolicy: response.headers.get('content-security-policy'),
      crossOriginResourcePolicy: response.headers.get('cross-origin-resource-policy'),
    };
  }

  private json<T>(req: Request, request: MarketingOsUpstreamRequest): Promise<MarketingOsJsonResult<T>> {
    return this.withTimeout(request, async (signal) => {
      const response = await this.send(req, { ...request, signal });
      if (!response.headers.get('content-type')?.startsWith('application/json')) throw await this.unexpected(response, request);
      return { status: response.status, data: (await response.json()) as T, account: response.headers.get(MARKETING_OS_ACCOUNT_HEADER) };
    });
  }

  /** The caller's signal bounds the whole stream, so no other timer applies. */
  private async stream(req: Request, request: MarketingOsUpstreamRequest): Promise<Response> {
    try {
      const response = await this.send(req, { ...request, headers: { Accept: 'text/event-stream' } });
      if (!response.headers.get('content-type')?.startsWith('text/event-stream')) throw await this.unexpected(response, request);
      return response;
    } catch (error) {
      throw this.transportError(error, request);
    }
  }

  /** Bounds a request and its body together. */
  private async withTimeout<T>(request: MarketingOsUpstreamRequest, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const timeoutMs = request.timeoutMs ?? (request.method === 'GET' ? MARKETING_OS_READ_TIMEOUT_MS : MARKETING_OS_WRITE_TIMEOUT_MS);
    try {
      return await run(AbortSignal.timeout(timeoutMs));
    } catch (error) {
      throw this.transportError(error, request);
    }
  }

  private async send(req: Request, request: MarketingOsUpstreamRequest): Promise<Response> {
    const account = req.get(MARKETING_OS_ACCOUNT_HEADER);
    const requiresGrant =
      request.path === '/api/journeys' ||
      request.path.startsWith('/api/journeys/playbooks/') ||
      (request.path.endsWith('/run') && !!(request.body as MarketingOsChatRunRequest | undefined)?.forwardedProps?.page) ||
      /^\/api\/(?:files|creative-work|artifacts|brand-decks|conversations\/[^/]+\/files)(?:\/|$)/.test(request.path) ||
      request.path.startsWith('/api/plans') ||
      request.path.startsWith('/api/model-settings') ||
      request.path.startsWith('/api/admin/') ||
      request.path.startsWith('/api/platform-usage') ||
      request.path.startsWith('/api/connections') ||
      request.path === '/api/bot-admin/summary';
    if (requiresGrant && (!account || !MARKETING_OS_ACCOUNT_PATTERN.test(account))) {
      throw new MicroserviceError('Marketing OS grant required', 403, 'ACCOUNT_CHANGED', { operation: 'marketing_os_request', service: SERVICE });
    }
    const path = `/projects/${request.projectUid}${MARKETING_OS_GATEWAY_PREFIX}${request.path}`;
    logger.debug(req, 'marketing_os_request', 'Calling Marketing OS', { method: request.method, path: redactPersonPath(request.path), has_account: !!account });

    const response = await this.proxy.proxyRawRequest(req, SERVICE, path, {
      method: request.method,
      search: request.search,
      headers: {
        Accept: 'application/json',
        ...(request.body !== undefined && { 'Content-Type': 'application/json' }),
        ...(account && MARKETING_OS_ACCOUNT_PATTERN.test(account) && { [MARKETING_OS_ACCOUNT_HEADER]: account }),
        ...request.headers,
      },
      ...(request.body !== undefined && { body: JSON.stringify(request.body) }),
      ...(request.rawBody !== undefined && { body: request.rawBody }),
      signal: request.signal,
    });
    if (!response.ok) throw await this.refusal(response, request);
    return response;
  }

  /** The service's refusal, with its own code so the page can tell one 409 from another. Its words go to the page, not the log. */
  private async refusal(response: Response, request: MarketingOsUpstreamRequest): Promise<MicroserviceError> {
    const body = await readErrorBody(response);
    // A failed test or save may involve a key. Never forward free text, arbitrary error codes, or response details.
    if (request.path.startsWith('/api/model-settings')) {
      const code = publicModelCode(body['code'], getCodeForStatus(response.status));
      return new MicroserviceError(getDefaultMessageForStatus(response.status), response.status, code, {
        operation: 'marketing_os_request',
        service: SERVICE,
        path: redactPersonPath(request.path),
        clientMessage: MARKETING_OS_ERROR_MESSAGES[code],
      });
    }
    const code = typeof body['code'] === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(body['code']) ? body['code'] : getCodeForStatus(response.status);
    const words = [body['message'], body['error']].find((value): value is string => typeof value === 'string' && !!value.trim());
    return new MicroserviceError(getDefaultMessageForStatus(response.status), response.status, code, {
      operation: 'marketing_os_request',
      service: SERVICE,
      path: redactPersonPath(request.path),
      clientMessage: MARKETING_OS_ERROR_MESSAGES[code] ?? words?.slice(0, 500),
      retryAfter: response.headers.get('retry-after'),
    });
  }

  /** A success that is not what was asked for, such as a sign-in page from something in between. */
  private async unexpected(response: Response, request: MarketingOsUpstreamRequest): Promise<MicroserviceError> {
    await response.body?.cancel().catch(() => undefined);
    return new MicroserviceError('Marketing OS sent an unexpected response', 502, 'BAD_GATEWAY', {
      operation: 'marketing_os_request',
      service: SERVICE,
      path: redactPersonPath(request.path),
    });
  }

  private transportError(error: unknown, request: MarketingOsUpstreamRequest): unknown {
    const path = redactPersonPath(request.path);
    const sensitive = path !== request.path || request.path.startsWith('/api/model-settings');
    if (isBaseApiError(error) || (!sensitive && error instanceof Error && 'statusCode' in error)) return error;
    // Ended by the relay itself, which knows why.
    if (request.signal?.aborted) return error;
    const timedOut = error instanceof Error && error.name === 'TimeoutError';
    return new MicroserviceError(
      timedOut ? 'Marketing OS timed out' : 'Marketing OS could not be reached',
      timedOut ? 504 : 503,
      timedOut ? 'UPSTREAM_TIMEOUT' : 'SERVICE_UNAVAILABLE',
      {
        operation: 'marketing_os_request',
        service: SERVICE,
        path,
        // A parser or transport error can quote a private URL or credential-bearing request.
        originalError: !sensitive && error instanceof Error ? error : undefined,
        transportFailure: true,
      }
    );
  }
}

function publicSavedModel(saved: MarketingOsSavedModel | null): MarketingOsSavedModel | null {
  if (saved === null) return null;
  const { provider, model, keyReference, revision, createdAt } = saved;
  return { provider, model, keyReference, revision, createdAt };
}

function publicModelCode(code: unknown, fallback: string): string {
  return typeof code === 'string' && (Object.hasOwn(MARKETING_OS_ERROR_MESSAGES, code) || MARKETING_OS_ACCESS_ENDED_CODES.includes(code)) ? code : fallback;
}

/** Reads a bounded part of an error body. Anything that is not a JSON object reads as empty. */
async function readErrorBody(response: Response): Promise<Record<string, unknown>> {
  try {
    const bytes = await readBytes(response, MARKETING_OS_MAX_ERROR_BYTES);
    const body: unknown = bytes && JSON.parse(new TextDecoder().decode(bytes));
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** A whole body, or `null` when it is longer than allowed. */
async function readBytes(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(parts, size);
      size += value.byteLength;
      if (size > maxBytes) return null;
      parts.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
