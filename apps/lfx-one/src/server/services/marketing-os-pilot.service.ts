// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LF_FOUNDATION_ROOT_SLUG, MARKETING_OS_SITE_HEALTH_FLAG, UUID_REGEX } from '@lfx-one/shared/constants';
import { MarketingOsPilotError, MarketingOsPilotOperation, MarketingOsPilotResponse } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import {
  MARKETING_OS_PILOT_ERROR_CODE_PATTERN,
  MARKETING_OS_PILOT_ERROR_MESSAGE_MAX_LENGTH,
  MARKETING_OS_PILOT_FALLBACK_CODES,
  MARKETING_OS_PILOT_JSON_TYPE,
  MARKETING_OS_PILOT_RESPONSE_LIMIT_BYTES,
  MARKETING_OS_PILOT_SUCCESS_TYPES,
  MARKETING_OS_PILOT_TIMEOUT_MS,
} from '../constants';
import { isBaseApiError, MicroserviceError, ResourceNotFoundError } from '../errors';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';

const SERVICE = 'marketing_os_pilot_service';

/**
 * Marketing OS Site Health pilot. Decides whether the signed-in user is in the pilot, confirms the TLF project as that
 * user, and relays one allowed operation through the LFX gateway with their own access token.
 */
export class MarketingOsPilotService {
  public constructor(
    private readonly flags: LaunchDarklyServerService = LaunchDarklyServerService.getInstance(),
    private readonly projects: ProjectService = new ProjectService(),
    private readonly proxy: MicroserviceProxyService = new MicroserviceProxyService()
  ) {}

  /**
   * The approved TLF project UID, once the flag is on for this user and their own project lookup returns that exact
   * project. Off, out of scope and mismatched all answer 404. A lookup that could not be completed answers 503, and is
   * never read as TLF.
   */
  public async resolveProjectUid(req: Request): Promise<string> {
    const notFound = (): ResourceNotFoundError =>
      new ResourceNotFoundError('Site Health', undefined, { operation: 'marketing_os_pilot_scope', service: SERVICE });

    if (!(await this.flags.isFlagEnabled(req, MARKETING_OS_SITE_HEALTH_FLAG, false))) {
      throw notFound();
    }

    const approvedUid = (process.env['MARKETING_OS_PILOT_PROJECT_UID'] ?? '').trim().toLowerCase();
    if (!UUID_REGEX.test(approvedUid)) {
      logger.warning(req, 'marketing_os_pilot_scope', 'MARKETING_OS_PILOT_PROJECT_UID is not a project UID; the pilot stays off');
      throw notFound();
    }

    let project: { uid?: string; slug?: string };
    try {
      project = await this.projects.getProjectBySlug(req, LF_FOUNDATION_ROOT_SLUG);
    } catch (error) {
      const status = isBaseApiError(error) ? error.statusCode : 0;
      if (status === 401) throw error;
      if (status === 403 || status === 404) throw notFound();
      throw this.unavailable('marketing_os_pilot_scope', error);
    }

    if (project.slug !== LF_FOUNDATION_ROOT_SLUG || project.uid?.toLowerCase() !== approvedUid) {
      logger.warning(req, 'marketing_os_pilot_scope', 'Resolved project does not match the approved pilot project');
      throw notFound();
    }
    return approvedUid;
  }

  /** Sends one operation upstream. Nothing is retried: a lost answer to a POST leaves its outcome unknown. */
  public async relay(
    req: Request,
    projectUid: string,
    operation: MarketingOsPilotOperation,
    body: unknown,
    signal: AbortSignal
  ): Promise<MarketingOsPilotResponse> {
    let upstream: Response;
    let content: Buffer;
    try {
      upstream = await this.proxy.proxyExactRequest(
        req,
        'LFX_V2_SERVICE',
        `/projects/${projectUid}/marketing-os/site-health${operation.suffix}`,
        operation.method,
        operation.method === 'POST' ? body : undefined,
        AbortSignal.any([signal, AbortSignal.timeout(MARKETING_OS_PILOT_TIMEOUT_MS)])
      );
      content = await this.readBounded(upstream);
    } catch (error) {
      throw this.unavailable('marketing_os_pilot_relay', error);
    }

    const type = (upstream.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (upstream.ok) {
      const contentType = MARKETING_OS_PILOT_SUCCESS_TYPES[operation.kind].get(type);
      if (!contentType) {
        throw this.unavailable('marketing_os_pilot_relay', new Error(`Unexpected content type for ${operation.kind}`));
      }
      return { status: upstream.status, contentType, body: content };
    }

    const error = this.safeError(upstream.status, type === 'application/json' ? content : null);
    if (!error) {
      throw this.unavailable('marketing_os_pilot_relay', new Error(`Upstream answered ${upstream.status}`));
    }
    return { status: upstream.status, contentType: MARKETING_OS_PILOT_JSON_TYPE, body: Buffer.from(JSON.stringify(error)) };
  }

  /**
   * Reduces an upstream error to `{ code, message? }`. Only a body carrying a Marketing OS style code is quoted. The
   * gateway's own refusals keep their status with a fixed code, so its wording and any token detail stay on the server.
   */
  private safeError(status: number, content: Buffer | null): MarketingOsPilotError | null {
    if (content) {
      try {
        const parsed = JSON.parse(content.toString('utf8')) as { code?: unknown; message?: unknown } | null;
        if (typeof parsed?.code === 'string' && MARKETING_OS_PILOT_ERROR_CODE_PATTERN.test(parsed.code)) {
          return typeof parsed.message === 'string'
            ? { code: parsed.code, message: parsed.message.slice(0, MARKETING_OS_PILOT_ERROR_MESSAGE_MAX_LENGTH) }
            : { code: parsed.code };
        }
      } catch {
        // Not a Marketing OS error body; fall back to the status.
      }
    }
    const code = MARKETING_OS_PILOT_FALLBACK_CODES[status];
    return code ? { code } : null;
  }

  private async readBounded(response: Response): Promise<Buffer> {
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (response.body) {
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.byteLength;
        // Leaving the loop cancels the stream.
        if (size > MARKETING_OS_PILOT_RESPONSE_LIMIT_BYTES) throw new Error('Upstream response is too large');
        chunks.push(chunk);
      }
    }
    return Buffer.concat(chunks);
  }

  private unavailable(operation: string, error: unknown): MicroserviceError {
    return new MicroserviceError('Site Health is unavailable right now.', 503, 'UNAVAILABLE', {
      operation,
      service: SERVICE,
      originalError: error instanceof Error ? error : undefined,
    });
  }
}
