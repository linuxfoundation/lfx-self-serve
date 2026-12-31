// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MARKETING_OS_ACCOUNT_CHANGED_HEADER,
  MARKETING_OS_ACCOUNT_HEADER,
  MARKETING_OS_CMO_BOT_ID,
  MARKETING_OS_FILE_POLICY,
  MARKETING_OS_FILE_MIMES,
  MARKETING_OS_ID_PATTERN,
  MARKETING_OS_MAX_BRAND_BYTES,
  MARKETING_OS_MAX_CAMPAIGN_BYTES,
  MARKETING_OS_MAX_INGEST_BYTES,
  MARKETING_OS_MAX_CHAT_BYTES,
  MARKETING_OS_MAX_DECISION_BYTES,
  MARKETING_OS_MAX_MODEL_SETTINGS_BYTES,
  MARKETING_OS_MAX_NOTE_LENGTH,
  MARKETING_OS_MAX_URL_LENGTH,
  MARKETING_OS_NOTES_LENGTH,
  MARKETING_OS_PROJECT_UID_PATTERN,
} from '@lfx-one/shared/constants';
import type {
  MarketingOsApprovalDecisionRequest,
  MarketingOsBrandBookAction,
  MarketingOsBrandLogoRequest,
  MarketingOsChatRunRequest,
  MarketingOsFileHeaders,
  MarketingOsJsonResult,
  MarketingOsModelChoice,
  MarketingOsModelSaveRequest,
  MarketingOsModelTestRequest,
  MarketingOsPlaybookSource,
} from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { marketingOsBrandHtml } from '../helpers/marketing-os-brand-html.helper';
import { marketingOsBrandPdf } from '../helpers/marketing-os-brand-pdf.helper';
import { closeMarketingOsStreams, relayMarketingOsStream } from '../helpers/marketing-os-sse.helper';
import { logger } from '../services/logger.service';
import { MktgSourceTextService } from '../services/mktg-source-text.service';
import { MarketingOsService } from '../services/marketing-os.service';
import { addShutdownHook, isShuttingDown } from '../utils/shutdown';

/** `/api/marketing-os/projects/:projectUid/*`: checks the shape of each request and passes it to the project's Marketing OS. */
export class MarketingOsController {
  public readonly getSession = this.jsonHandler('get_marketing_os_session', (req, projectUid) => this.service.getSession(req, projectUid));

  public readonly getEvents = this.jsonHandler('get_marketing_os_events', async (req, projectUid) => {
    const result = await this.service.getJourneys(req, projectUid);
    const events = result.data?.events;
    if (!Array.isArray(events)) throw invalid('events', 'The events are unavailable.');
    return {
      ...result,
      data: {
        events: events
          .filter((event) => event && typeof event.id === 'string' && isUuid(event.id) && typeof event.title === 'string' && typeof event.date === 'string')
          .map(({ id, title, date }) => ({ id, title, date })),
      },
    };
  });

  public readonly getFiles = this.jsonHandler('get_marketing_os_files', (req, projectUid) => this.service.getFiles(req, projectUid));
  public readonly getFileText = this.jsonHandler('get_marketing_os_file_text', (req, projectUid) =>
    this.service.getFileText(req, projectUid, uuid(req.params['fileId'], 'fileId'))
  );
  public readonly uploadFile = this.jsonHandler('upload_marketing_os_file', (req, projectUid) => {
    const name = req.query['name'];
    const type = req.get('X-MOS-File-Type');
    if (typeof name !== 'string' || !name || name.length > 160 || /[\p{C}\\/]/u.test(name) || name.includes('..'))
      throw invalid('name', 'Choose a valid file name.');
    if (!type || !Object.values(MARKETING_OS_FILE_MIMES).includes(type) || !req.is('application/octet-stream') || !Buffer.isBuffer(req.body)) {
      throw invalid('file', 'Choose a supported file.');
    }
    return this.service.uploadFile(req, projectUid, name, type, uuid(req.get('Idempotency-Key'), 'requestId'), new Uint8Array(req.body));
  });

  public readonly getConversationFiles = this.jsonHandler('get_marketing_os_outputs', (req, projectUid) =>
    this.service.getConversationFiles(
      req,
      projectUid,
      id(req.params['conversationId'], 'conversationId'),
      cursor(req.query['cursor'], /^[A-Za-z0-9_-]{72,160}$/)
    )
  );
  public readonly getCreativeWork = this.jsonHandler('get_marketing_os_work', (req, projectUid) => this.service.getCreativeWork(req, projectUid));
  public readonly getArtifacts = this.jsonHandler('get_marketing_os_artifacts', (req, projectUid) =>
    this.service.getArtifacts(req, projectUid, cursor(req.query['cursor'], /^[A-Za-z0-9_-]{43}$/))
  );
  public readonly getArtifact = this.jsonHandler('get_marketing_os_artifact', (req, projectUid) =>
    this.service.getArtifact(req, projectUid, artifactId(req.params['artifactId']), false)
  );
  public readonly getArtifactContent = this.jsonHandler('get_marketing_os_document', (req, projectUid) =>
    this.service.getArtifact(req, projectUid, artifactId(req.params['artifactId']), true)
  );
  public readonly saveArtifact = this.jsonHandler('save_marketing_os_document', (req, projectUid) => {
    const version = req.get('If-Match');
    if (!version || !/^"[1-9]\d{0,6}"$/.test(version)) throw invalid('version', 'Choose the current document version.');
    return this.service.saveArtifact(
      req,
      projectUid,
      artifactId(req.params['artifactId']),
      version,
      uuid(req.get('Idempotency-Key'), 'requestId'),
      jsonObject(req.body, MARKETING_OS_MAX_CHAT_BYTES)
    );
  });
  public readonly getDeck = this.jsonHandler('get_marketing_os_presentation', (req, projectUid) =>
    this.service.getDeck(req, projectUid, uuid(req.params['deckId'], 'deckId'))
  );
  public readonly saveDeck = this.jsonHandler('save_marketing_os_presentation', (req, projectUid) =>
    this.service.saveDeck(req, projectUid, uuid(req.params['deckId'], 'deckId'), jsonObject(req.body, MARKETING_OS_MAX_CHAT_BYTES))
  );

  public readonly getPlaybookOverview = this.jsonHandler('marketing_os_playbook_overview', (req, projectUid) =>
    this.service.getPlaybookOverview(req, projectUid)
  );
  public readonly getPlaybookRun = this.jsonHandler('marketing_os_playbook_run', (req, projectUid) =>
    this.service.getPlaybookRun(req, projectUid, uuid(req.params['runId'], 'runId'))
  );
  public readonly ingestPlaybookUrl = this.jsonHandler('marketing_os_playbook_ingest', (req, projectUid) => {
    const url = jsonObject(req.body, MARKETING_OS_MAX_INGEST_BYTES)['url'];
    return this.service.ingestPlaybookUrl(req, projectUid, playbookUrl(url));
  });
  public readonly createPlaybookRun = this.jsonHandler('marketing_os_playbook_create', (req, projectUid) => {
    const body = jsonObject(req.body, MARKETING_OS_MAX_CAMPAIGN_BYTES);
    const templateIdOrSlug = id(body['templateIdOrSlug'], 'templateIdOrSlug');
    const inputs = jsonObject(body['inputs'], MARKETING_OS_MAX_CAMPAIGN_BYTES);
    for (const key of Object.keys(inputs)) id(key, 'inputs');
    if (Object.values(inputs).some((value) => typeof value !== 'string' || value.length > 4000))
      throw invalid('inputs', 'Each answer can contain up to 4,000 characters.');
    const sourceExtract = body['sourceExtract'] == null ? null : playbookSource(body['sourceExtract']);
    return this.service.createPlaybookRun(req, projectUid, { templateIdOrSlug, inputs, sourceExtract });
  });

  public readonly getModelSettings = this.jsonHandler('get_marketing_os_model_settings', (req, projectUid) => this.service.getModelSettings(req, projectUid));

  public readonly testModelSettings = this.jsonHandler('test_marketing_os_model_settings', (req, projectUid) =>
    this.service.testModelSettings(req, projectUid, modelTest(modelBody(req)))
  );

  public readonly saveModelSettings = this.jsonHandler('save_marketing_os_model_settings', (req, projectUid) =>
    this.service.saveModelSettings(req, projectUid, modelSave(modelBody(req)))
  );

  public readonly getChatInfo = this.jsonHandler('get_marketing_os_chat_info', (req, projectUid) => this.service.getChatInfo(req, projectUid));

  public readonly getConversations = this.jsonHandler('get_marketing_os_conversations', (req, projectUid) =>
    this.service.getConversations(req, projectUid, optionalId(req.query['botId'], 'botId'), optionalText(req.query['cursor'], 'cursor'))
  );

  public readonly createThread = this.jsonHandler('create_marketing_os_thread', (req, projectUid) => this.service.createThread(req, projectUid));

  public readonly getMessages = this.jsonHandler('get_marketing_os_messages', (req, projectUid) =>
    this.service.getMessages(req, projectUid, id(req.params['threadId'], 'threadId'), id(req.query['agentId'], 'agentId'))
  );

  public readonly getDisclosure = this.jsonHandler('get_marketing_os_chat_disclosure', (req, projectUid) =>
    this.service.getDisclosure(req, projectUid, id(req.query['threadId'], 'threadId'))
  );

  public readonly stopRun = this.jsonHandler('stop_marketing_os_run', (req, projectUid) =>
    this.service.stopRun(
      req,
      projectUid,
      id(req.params['botId'], 'botId'),
      id(req.params['threadId'], 'threadId'),
      optionalId((req.body as { runId?: unknown } | undefined)?.runId, 'runId')
    )
  );

  public readonly getApprovals = this.jsonHandler('get_marketing_os_approvals', (req, projectUid) =>
    this.service.getApprovals(req, projectUid, optionalId(req.query['threadId'], 'threadId'))
  );

  public readonly getApproval = this.jsonHandler('get_marketing_os_approval', (req, projectUid) =>
    this.service.getApproval(req, projectUid, uuid(req.params['approvalId'], 'approvalId'))
  );

  public readonly getApprovalLive = this.jsonHandler('get_marketing_os_approval_live', (req, projectUid) =>
    this.service.getApprovalLive(req, projectUid, uuid(req.params['approvalId'], 'approvalId'))
  );

  public readonly decideApproval = this.jsonHandler('decide_marketing_os_approval', (req, projectUid) =>
    this.service.decideApproval(req, projectUid, uuid(req.params['approvalId'], 'approvalId'), decision(req.body))
  );

  public readonly getBrandBook = this.jsonHandler('get_marketing_os_brand_book', (req, projectUid) => this.service.getBrandBook(req, projectUid));

  public readonly respondToBrandAccess = this.jsonHandler('marketing_os_brand_access_response', (req, projectUid) =>
    this.service.brandBookAction(
      req,
      projectUid,
      `access-requests/${uuid(req.params['requestId'], 'requestId')}/respond`,
      jsonObject(req.body, MARKETING_OS_MAX_DECISION_BYTES)
    )
  );

  /** Read into the editor only. The file never goes to the model or storage. */
  public readonly readBrandDocument = this.jsonHandler('marketing_os_brand_document', async (req, projectUid) => {
    if (!Buffer.isBuffer(req.body)) throw invalid('file', 'Choose a PDF or Word document');
    const header = req.body.subarray(0, 1024).toString('latin1');
    const pdf = header.includes('%PDF-');
    if (!pdf && !header.startsWith('PK\u0003\u0004')) throw invalid('file', 'Choose a PDF or Word document');
    const { data, account } = await this.service.getBrandBook(req, projectUid);
    if (!data.canManage || !data.canGenerateFromWebsite) {
      throw new MicroserviceError('Brand Book editing unavailable', 403, 'BRAND_MANAGEMENT_REQUIRED', {
        operation: 'marketing_os_brand_document',
        service: 'marketing_os_controller',
      });
    }
    const read = await new MktgSourceTextService().readFile(req, pdf ? 'notes.pdf' : 'notes.docx', req.body, MARKETING_OS_NOTES_LENGTH);
    if (!read.text) throw invalid('file', 'Choose a Word document or a PDF with selectable text');
    const text = read.text.slice(0, MARKETING_OS_NOTES_LENGTH).replace(/[\ud800-\udbff]$/, '');
    return { account, status: 200, data: { text, shortened: read.truncated } };
  });

  public constructor(private readonly service: MarketingOsService = new MarketingOsService()) {
    addShutdownHook(closeMarketingOsStreams);
  }

  public readonly downloadFile: RequestHandler = async (req, res, next) => {
    try {
      const bytes = await this.service.downloadFile(req, projectId(req.params['projectUid']), uuid(req.params['fileId'], 'fileId'));
      setFileHeaders(res, 'application/octet-stream', {}, 'attachment');
      res.setHeader('Cache-Control', 'private, no-store');
      res.end(bytes);
    } catch (error) {
      refuse(res, error, next);
    }
  };

  public readonly run: RequestHandler = async (req, res, next) => {
    await this.relay(req, res, next, 'run_marketing_os_chat', () => {
      const body = runRequest(req.body);
      if (body.forwardedProps.page && req.params['botId'] !== MARKETING_OS_CMO_BOT_ID) throw invalid('page', 'Select the CMO Agent to ask about an event.');
      return (projectUid, botId, signal) => this.service.openRun(req, projectUid, botId, body, signal);
    });
  };

  public readonly connect: RequestHandler = async (req, res, next) => {
    await this.relay(req, res, next, 'connect_marketing_os_chat', () => {
      const threadId = id((req.body as { threadId?: unknown } | undefined)?.threadId, 'threadId');
      return (projectUid, botId, signal) => this.service.openConnect(req, projectUid, botId, threadId, signal);
    });
  };

  /** Recheck access and the selected edition. Only the approved projection reaches either renderer. */
  public readonly exportBrandBook: RequestHandler = async (req, res, next) => {
    const operation = 'export_marketing_os_brand_book';
    const startTime = logger.startOperation(req, operation);
    try {
      const projectUid = projectId(req.params['projectUid']);
      const approvedId = id(req.query['approvedId'], 'approvedId');
      const format = req.query['format'];
      if (format !== 'html' && format !== 'pdf') throw invalid('format', 'Choose HTML or PDF');
      const { data } = await this.service.getBrandBook(req, projectUid);
      if (data.current?.id !== approvedId) {
        throw new MicroserviceError('Refresh to download the approved edition', 409, 'BRAND_BOOK_CHANGED', { operation, service: 'marketing_os_controller' });
      }
      const { data: session } = await this.service.getSession(req, projectUid);
      const name = data.foundationName || session.foundation.name || 'Brand Book';
      const file =
        format === 'pdf'
          ? await marketingOsBrandPdf(data.current, name, session.foundation.id)
          : marketingOsBrandHtml(data.current, name, session.foundation.id);
      setFileHeaders(res, format === 'pdf' ? 'application/pdf' : 'text/html; charset=utf-8', {}, `attachment; filename="brand-book.${format}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      logger.success(req, operation, startTime, { project_uid: projectUid });
      res.send(file);
    } catch (error) {
      refuse(res, error, next);
    }
  };

  public readonly getBrief: RequestHandler = async (req, res, next) => {
    const operation = 'get_marketing_os_brand_brief';
    const startTime = logger.startOperation(req, operation);
    try {
      const projectUid = projectId(req.params['projectUid']);
      const brief = await this.service.getBrief(req, projectUid, id(req.query['approvedId'], 'approvedId'));
      setFileHeaders(res, 'text/markdown; charset=utf-8', brief, 'attachment; filename="brand-book.md"');
      logger.success(req, operation, startTime, { project_uid: projectUid });
      res.send(brief.markdown);
    } catch (error) {
      refuse(res, error, next);
    }
  };

  public readonly getLogo: RequestHandler = async (req, res, next) => {
    const operation = 'get_marketing_os_brand_logo';
    const startTime = logger.startOperation(req, operation);
    try {
      const projectUid = projectId(req.params['projectUid']);
      const logo = await this.service.getLogo(req, projectUid, logoRequest(req.body));
      setFileHeaders(res, logo.contentType, logo, 'attachment');
      logger.success(req, operation, startTime, { project_uid: projectUid });
      res.send(Buffer.from(logo.bytes));
    } catch (error) {
      refuse(res, error, next);
    }
  };

  /** One handler per Brand Book action, so the address can only be one of the known ones. */
  public brandBookAction(action: MarketingOsBrandBookAction): RequestHandler {
    return this.jsonHandler(`marketing_os_brand_${action.replace('/', '_')}`, (req, projectUid) =>
      this.service.brandBookAction(req, projectUid, action, jsonObject(req.body, MARKETING_OS_MAX_BRAND_BYTES))
    );
  }

  private async relay(
    req: Request,
    res: Response,
    next: NextFunction,
    operation: string,
    prepare: () => (projectUid: string, botId: string, signal: AbortSignal) => Promise<globalThis.Response>
  ): Promise<void> {
    if (isShuttingDown()) {
      res.status(503).json({ error: 'The server is restarting. Try again in a moment.', code: 'SERVICE_UNAVAILABLE' });
      return;
    }
    const startTime = logger.startOperation(req, operation);
    try {
      const projectUid = projectId(req.params['projectUid']);
      const botId = id(req.params['botId'], 'botId');
      const open = prepare();
      const outcome = await relayMarketingOsStream(req, res, (signal) => open(projectUid, botId, signal));
      // Leaving the page is ordinary; a reply cut off by the service is not.
      if (outcome === 'broken') {
        logger.warning(req, operation, 'Marketing OS stream broke after it started', { project_uid: projectUid, bot_id: botId });
      } else {
        logger.success(req, operation, startTime, { project_uid: projectUid, bot_id: botId, outcome });
      }
    } catch (error) {
      refuse(res, error, next);
    }
  }

  private jsonHandler(operation: string, call: (req: Request, projectUid: string) => Promise<MarketingOsJsonResult>): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      const startTime = logger.startOperation(req, operation);
      try {
        const projectUid = projectId(req.params['projectUid']);
        const result = await call(req, projectUid);
        if (result.account) res.setHeader(MARKETING_OS_ACCOUNT_HEADER, result.account);
        logger.success(req, operation, startTime, { project_uid: projectUid });
        res.status(result.status).json(result.data);
      } catch (error) {
        refuse(res, error, next);
      }
    };
  }
}

/** Passes an error on, with the header the service sets when the page was opened with a grant that has been replaced. */
function refuse(res: Response, error: unknown, next: NextFunction): void {
  if (!res.headersSent && error instanceof MicroserviceError && error.code === 'ACCOUNT_CHANGED') res.setHeader(MARKETING_OS_ACCOUNT_CHANGED_HEADER, '1');
  next(error);
}

/** The service's own headers for a file. Where it sent none, the strict ones it uses today. */
function setFileHeaders(res: Response, contentType: string, headers: Partial<MarketingOsFileHeaders>, disposition: string): void {
  res.setHeader('Content-Type', contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', headers.contentDisposition ?? disposition);
  res.setHeader('Content-Security-Policy', headers.contentSecurityPolicy ?? MARKETING_OS_FILE_POLICY);
  res.setHeader('Cross-Origin-Resource-Policy', headers.crossOriginResourcePolicy ?? 'same-origin');
}

function invalid(field: string, message: string): ServiceValidationError {
  return ServiceValidationError.forField(field, message, { operation: 'marketing_os_validate', service: 'marketing_os_controller' });
}

function artifactId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{22}$/.test(value)) throw invalid('artifactId', 'Choose an available document.');
  return value;
}

function cursor(value: unknown, pattern: RegExp): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !pattern.test(value)) throw invalid('cursor', 'Refresh the list and try again.');
  return value;
}

/** The service's own rule, so an address it could never match is refused here. */
function projectId(value: unknown): string {
  if (typeof value !== 'string' || !MARKETING_OS_PROJECT_UID_PATTERN.test(value)) throw invalid('projectUid', 'projectUid must be a project UID');
  return value;
}

/** The service matches only the canonical lowercase form. */
function uuid(value: unknown, field: string): string {
  if (typeof value !== 'string' || !isUuid(value)) throw invalid(field, `${field} must be a UUID`);
  return value.toLowerCase();
}

function id(value: unknown, field: string): string {
  if (typeof value !== 'string' || !MARKETING_OS_ID_PATTERN.test(value)) throw invalid(field, `${field} is not valid`);
  return value;
}

function playbookUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > MARKETING_OS_MAX_URL_LENGTH || !URL.canParse(value)) throw invalid('url', 'Enter a website address.');
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw invalid('url', 'Enter a website address.');
  return value;
}

/** Mirror the page reader's field limits. Only its declared fields belong in the saved snapshot. */
function playbookSource(value: unknown): MarketingOsPlaybookSource {
  const source = jsonObject(value, MARKETING_OS_MAX_CAMPAIGN_BYTES);
  const text = (item: unknown, limit: number): string => {
    if (typeof item !== 'string' || item.length > limit) throw invalid('sourceExtract', 'Check the extracted page text.');
    return item;
  };
  const list = (key: string, count: number, validate: (item: unknown) => string): string[] => {
    const items = source[key];
    if (!Array.isArray(items) || items.length > count) throw invalid('sourceExtract', 'Check the extracted page details.');
    return items.map(validate);
  };
  return {
    url: playbookUrl(source['url']),
    finalUrl: playbookUrl(source['finalUrl']),
    title: text(source['title'], 300),
    description: text(source['description'], 600),
    headings: list('headings', 20, (item) => text(item, 240)),
    detectedDates: list('detectedDates', 12, (item) => text(item, 80)),
    registrationLinks: list('registrationLinks', 10, playbookUrl),
    excerpt: text(source['excerpt'], 4000),
    fetchedAt: text(source['fetchedAt'], 80),
  };
}

function optionalId(value: unknown, field: string): string | undefined {
  return value === undefined ? undefined : id(value, field);
}

function optionalText(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !value || value.length > 2_000) throw invalid(field, `${field} is not valid`);
  return value;
}

function jsonObject(value: unknown, maxBytes: number): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('body', 'Send a JSON object');
  if (Buffer.byteLength(JSON.stringify(value)) > maxBytes) {
    throw new MicroserviceError('Marketing OS request is too large', 413, 'PAYLOAD_TOO_LARGE', {
      operation: 'marketing_os_validate',
      service: 'marketing_os_controller',
      clientMessage: 'This is too long. Shorten it and try again.',
    });
  }
  return value as Record<string, unknown>;
}

/** Only the parts of a run this page uses are passed on, and only the new message: the service keeps the history. */
function runRequest(value: unknown): MarketingOsChatRunRequest {
  const body = jsonObject(value, MARKETING_OS_MAX_CHAT_BYTES);
  const messages = Array.isArray(body['messages']) ? (body['messages'] as Record<string, unknown>[]) : [];
  const message = messages.at(-1);
  if (message?.['role'] !== 'user' || typeof message['content'] !== 'string' || !message['content'].trim()) {
    throw invalid('messages', 'The last message must be text from the user');
  }
  const told = body['forwardedProps'] as Partial<MarketingOsChatRunRequest['forwardedProps']> | undefined;
  const page = told?.page;
  if (page !== undefined && (page?.kind !== 'initiative-event' || page.section !== 'briefing' || Object.keys(page).length !== 3)) {
    throw invalid('page', 'Select an event from this project.');
  }
  return {
    threadId: id(body['threadId'], 'threadId'),
    runId: id(body['runId'], 'runId'),
    messages: [{ id: id(message['id'], 'messages.id'), role: 'user', content: message['content'] }],
    // Anything but an explicit yes counts as "not told", which the service may refuse.
    forwardedProps: {
      outsideShown: told?.outsideShown === true,
      ...(page && { page: { kind: page.kind, section: page.section, id: uuid(page.id, 'eventId') } }),
      filesOutside: { message: told?.filesOutside?.message === true, chat: told?.filesOutside?.chat === true },
    },
  };
}

/** Remove the parsed body from the request before the proxy and any downstream error handling see it. */
function modelBody(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  req.body = undefined;
  if (!req.is('application/json')) throw invalid('body', 'Send a JSON object');
  return jsonObject(body, MARKETING_OS_MAX_MODEL_SETTINGS_BYTES);
}

function modelChoice(value: unknown): MarketingOsModelChoice {
  const body = jsonObject(value, MARKETING_OS_MAX_MODEL_SETTINGS_BYTES);
  const { provider, model, keyReference } = body;
  if (Object.keys(body).length !== 3 || typeof model !== 'string' || !model.trim() || model.length > 256) {
    throw invalid('choice', 'Choose a provider and model');
  }
  if (provider === 'ollama' && keyReference === null) return { provider, model, keyReference };
  if (provider === 'openrouter' && typeof keyReference === 'string' && /^OPENROUTER_[A-Z0-9_]{1,60}$/.test(keyReference)) {
    return { provider, model, keyReference };
  }
  throw invalid('choice', 'Choose a supported provider and key reference');
}

function modelCredential(choice: MarketingOsModelChoice, apiKey: unknown): { apiKey?: string } {
  if (apiKey === undefined) return {};
  if (choice.provider !== 'openrouter' || typeof apiKey !== 'string' || !/^[!-~]{16,512}$/.test(apiKey)) {
    throw invalid('apiKey', 'Enter a valid OpenRouter API key');
  }
  return { apiKey };
}

function modelTest({ apiKey, ...body }: Record<string, unknown>): MarketingOsModelTestRequest {
  const choice = modelChoice(body);
  return { ...choice, ...modelCredential(choice, apiKey) };
}

function modelSave({ revision, apiKey, ...body }: Record<string, unknown>): MarketingOsModelSaveRequest {
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0 || revision > 2_000_000_000) {
    throw invalid('revision', 'Send the current model settings revision');
  }
  if (Object.keys(body).length !== 1) throw invalid('body', 'Choose a model or follow the server default');
  const { follow } = body;
  if ((follow === 'ollama' || follow === 'openrouter') && apiKey === undefined) return { follow, revision };
  const choice = modelChoice(body['choice']);
  return { choice, revision, ...modelCredential(choice, apiKey) };
}

function logoRequest(value: unknown): MarketingOsBrandLogoRequest {
  const { approvedId, url } = jsonObject(value, MARKETING_OS_MAX_URL_LENGTH * 2);
  if (typeof url !== 'string' || !url || url.length > MARKETING_OS_MAX_URL_LENGTH) throw invalid('url', 'url is not valid');
  return { approvedId: uuid(approvedId, 'approvedId'), url };
}

function decision(value: unknown): MarketingOsApprovalDecisionRequest {
  const body = jsonObject(value, MARKETING_OS_MAX_DECISION_BYTES);
  const { decision: answer, digest, seen, note } = body;
  if (typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) throw invalid('digest', 'digest is not valid');
  if (answer === 'approve') {
    if (seen !== undefined && typeof seen !== 'string') throw invalid('seen', 'seen must be text');
    return { decision: 'approve', digest, ...(seen !== undefined && { seen }) };
  }
  if (answer !== 'decline') throw invalid('decision', 'decision must be approve or decline');
  if (note !== undefined && (typeof note !== 'string' || note.length > MARKETING_OS_MAX_NOTE_LENGTH)) throw invalid('note', 'note is not valid');
  return { decision: 'decline', digest, ...(typeof note === 'string' && note.trim() && { note: note.trim() }) };
}
