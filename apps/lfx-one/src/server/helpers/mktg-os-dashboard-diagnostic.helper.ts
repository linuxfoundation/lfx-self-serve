// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Only locally assigned categories may cross the diagnostic boundary. */
export class DashboardFailure extends Error {
  public static readonly exchangeReasons = [
    'missing-prerequisite',
    'timeout',
    'cancelled',
    'transport',
    'http-denied',
    'rate-limit',
    'other-http',
    'unusable-body',
  ] as const;
  public static readonly reasons = [
    ...DashboardFailure.exchangeReasons,
    'success',
    'disabled',
    'invalid',
    'denied',
    'staff-required',
    'unavailable',
    'disconnect',
    'failure',
    'http-auth',
    'http-limit',
    'http-error',
    'unexpected-session',
    'notification',
    'empty',
    'oversize',
    'envelope',
    'rpc-error',
    'tool-error',
    'tool-missing',
    'tool-config',
    'tool-denied-or-missing',
    'tool-unauthenticated',
    'tool-caller',
    'tool-validation',
    'tool-rate',
    'tool-timeout',
    'tool-token-setup',
    'tool-token-transport',
    'tool-token-http',
    'tool-token-limit',
    'tool-token-denied',
    'tool-token-decode',
    'tool-query-transport',
    'tool-query-decode',
    'tool-query',
    'tool-internal',
    'tool-unavailable',
    'tool-http-server',
    'tool-dimension',
    'tool-criteria',
    'engagement-denied',
    'engagement-unavailable',
    'shape',
    'incomplete',
    'scope',
    'inconsistent',
    'version',
  ] as const;

  public constructor(public readonly reason: (typeof DashboardFailure.reasons)[number]) {
    super('Dashboard unavailable');
  }

  /** Match only known LFX MCP rejection forms. Untrusted text is never an error message or a diagnostic value. */
  public static toolRejection(result: Record<string, unknown>, kind: 'count' | 'engagement'): DashboardFailure {
    const blocks = result['content'];
    if (result['isError'] !== true || Object.keys(result).length !== 2 || !Array.isArray(blocks) || blocks.length !== 1)
      return new DashboardFailure('tool-error');
    const block = blocks[0];
    if (
      !block ||
      typeof block !== 'object' ||
      Array.isArray(block) ||
      Object.keys(block).length !== 2 ||
      block.type !== 'text' ||
      typeof block.text !== 'string' ||
      block.text.length > 4096
    )
      return new DashboardFailure('tool-error');
    const text: string = block.text;
    if (kind === 'engagement') {
      // Lens wraps the HTTP body after this prefix. Never search the body for another category.
      if (text === 'LFX Lens tools not configured') return new DashboardFailure('tool-config');
      if (/^Error \(HTTP 403\): /.test(text)) return new DashboardFailure('engagement-denied');
      if (/^Error \(HTTP 401\): /.test(text)) return new DashboardFailure('tool-unauthenticated');
      if (/^Error \(HTTP 429\): /.test(text)) return new DashboardFailure('tool-rate');
      if (/^Error \(HTTP (408|504)\): /.test(text)) return new DashboardFailure('tool-timeout');
      if (
        /^Error \(HTTP (404|5\d\d)\): /.test(text) ||
        text.startsWith('query API call failed: ') ||
        text.startsWith('API call to /lfx-lens/semantic-layer/dimensions failed: ')
      )
        return new DashboardFailure('engagement-unavailable');
      if (
        /^Error \(HTTP (400|422)\): /.test(text) ||
        text === 'Error: metrics parameter is required for get_dimensions' ||
        text.startsWith('Error: metrics is required. ')
      )
        return new DashboardFailure('tool-validation');
      return new DashboardFailure('tool-error');
    }

    if (text === 'Error: count tool not configured') return new DashboardFailure('tool-config');
    if (text === 'unknown tool "count_lfx_resources"' || text === 'Method not found') return new DashboardFailure('tool-missing');
    if (text.startsWith('Error: failed to extract MCP token: ')) return new DashboardFailure('tool-caller');
    if (
      text.startsWith('Error: type "project_membership" is not countable; valid types: ') ||
      text.startsWith('Error: date_field is required when date_from or date_to is set')
    )
      return new DashboardFailure('tool-validation');

    const prefix = 'Failed to count resources: ';
    if (!text.startsWith(prefix) || text.length === prefix.length) return new DashboardFailure('tool-error');
    const detail = text.slice(prefix.length);
    if (detail === 'Unauthorized (HTTP 401)') return new DashboardFailure('tool-unauthenticated');
    if (detail === 'this resource may not exist or you may not have enough access to complete this operation. Request support @ https://support.lfx.dev')
      return new DashboardFailure('tool-denied-or-missing');
    // Only the leading Goa name and the query service's exact, fixed validation forms are meaningful.
    if (/^InternalServerError(?:: |$)/.test(detail)) return new DashboardFailure('tool-internal');
    if (/^ServiceUnavailable(?:: |$)/.test(detail)) return new DashboardFailure('tool-unavailable');
    if (
      /^BadRequest: (?:date_field "(?:start_date|end_date|created_at|updated_at)"|filter field "(?:project_uid|status)") is not carried by any indexed project_membership document$/.test(
        detail
      )
    )
      return new DashboardFailure('tool-dimension');
    if (/^(?:BadRequest: )?invalid count criteria(?:: |$)/.test(detail)) return new DashboardFailure('tool-criteria');
    if (/^BadRequest(?:Error)?(?:: |$)/.test(detail)) return new DashboardFailure('tool-validation');
    // Goa wraps the count GET. Only inspect the immediate cause, never a URL, nested error or HTTP body.
    const goa = '[query-svc query-resources-count]: ';
    if (detail.startsWith(goa)) {
      const message = detail.slice(goa.length);
      if (message.startsWith('failed to decode response body: ')) return new DashboardFailure('tool-query-decode');
      const get = /^Get "https:\/\/[^"\s?#]+\/query\/resources\/count\?[^"\s]+": /.exec(message);
      if (get) {
        const cause = message.slice(get[0].length);
        if (cause === 'EOF' || cause === 'unexpected EOF' || cause === 'net/http: TLS handshake timeout') return new DashboardFailure('tool-query-transport');
        const token = 'failed to get LFX token: ';
        if (cause.startsWith(token)) {
          const failure = cause.slice(token.length);
          if (failure === 'token exchange client not configured' || /^failed to (?:generate client assertion|create token request): /.test(failure))
            return new DashboardFailure('tool-token-setup');
          if (/^failed to (?:execute token request|read token response): /.test(failure)) return new DashboardFailure('tool-token-transport');
          if (failure.startsWith('failed to parse token response: ')) return new DashboardFailure('tool-token-decode');
          const code = /^token exchange failed with status ([1-5]\d\d): /.exec(failure)?.[1];
          if (code === '429') return new DashboardFailure('tool-token-limit');
          if (code === '401' || code === '403') return new DashboardFailure('tool-token-denied');
          if (code && code !== '200') return new DashboardFailure('tool-token-http');
        }
      }
    }
    // Goa may append an opaque body after the status. Ignore it, including status-like strings in it.
    const status = /^(?:\[query-svc query-resources-count\]: )?invalid response code (\d{3})(?:, body: |$)/.exec(detail)?.[1];
    if (status === '429') return new DashboardFailure('tool-rate');
    if (
      status === '408' ||
      status === '504' ||
      detail === 'context deadline exceeded' ||
      /^(?:\[query-svc query-resources-count\]: )?Get "[^"\r\n]+": context deadline exceeded(?: \(Client.Timeout exceeded while awaiting headers\))?$/.test(
        detail
      )
    )
      return new DashboardFailure('tool-timeout');
    if (status?.startsWith('5')) return new DashboardFailure('tool-http-server');
    return new DashboardFailure('tool-query');
  }
}

/** One event per aggregate request. Never attach a request logger, trace context, exception or input. */
export class DashboardDiagnostic {
  private static readonly counts = ['active', 'started', 'ending', 'created', 'updated'] as const;
  private static readonly stages = [
    'request',
    'binding',
    'membership',
    'directory',
    'exchange',
    'keys',
    'claims',
    'initialize',
    'initialized',
    'active-read',
    'counts',
    ...DashboardDiagnostic.counts,
    'dimensions',
    'metrics',
    'active-companies',
    'engaged-companies',
    'inactive-companies',
    'measurement',
    'directory-recheck',
    'summary',
    'access-recheck',
    'signing',
    'delivery',
  ] as const;
  private stage: (typeof DashboardDiagnostic.stages)[number] = 'request';
  private done = false;
  private readonly outcomes = new Map<(typeof DashboardDiagnostic.counts)[number], (typeof DashboardFailure.reasons)[number] | 'complete' | 'pending'>();

  public at(stage: (typeof DashboardDiagnostic.stages)[number]): void {
    this.stage = stage;
  }

  /** Validate active (including zero), then finish each date pair under the original controller deadline. */
  public async readCounts(signal: AbortSignal, read: (index: number) => Promise<number>): Promise<number[]> {
    this.at('active-read');
    signal.throwIfAborted();
    const active = await read(0);
    signal.throwIfAborted();
    this.outcomes.set('active', 'complete');
    this.at('counts');
    const values = [active];
    for (const pair of [
      [1, 2],
      [3, 4],
    ] as const) {
      signal.throwIfAborted();
      let firstFailure: (typeof DashboardDiagnostic.counts)[number] | undefined;
      const requests = pair.map(async (index) => {
        signal.throwIfAborted();
        const field = DashboardDiagnostic.counts[index];
        this.outcomes.set(field, 'pending');
        try {
          const value = await read(index);
          if (value > active) throw new DashboardFailure('inconsistent');
          this.outcomes.set(field, 'complete');
          return value;
        } catch (error) {
          const reason = this.failureReason(error);
          this.outcomes.set(field, reason);
          firstFailure ??= field;
          throw new DashboardFailure(reason);
        }
      });
      try {
        values.push(...(await Promise.all(requests)));
      } catch (error) {
        await Promise.allSettled(requests);
        if (firstFailure) this.at(firstFailure);
        throw error;
      }
    }
    signal.throwIfAborted();
    return values;
  }

  public fail(error: unknown): void {
    this.finish(this.failureReason(error));
  }

  public finish(reason: (typeof DashboardFailure.reasons)[number]): void {
    if (this.done) return;
    this.done = true;
    let stage = this.stage;
    if (!DashboardDiagnostic.stages.includes(stage) || !DashboardFailure.reasons.includes(reason)) return;
    try {
      // Only failed or interrupted counts add fields. Never distinguish zero from a positive count.
      let counts;
      if (stage === 'counts' || DashboardDiagnostic.counts.some((field) => field === stage)) {
        const pending = DashboardDiagnostic.counts.filter((field) => this.outcomes.get(field) === 'pending');
        if (stage === 'counts' && pending.length === 1) [stage] = pending;
        counts = Object.fromEntries(DashboardDiagnostic.counts.map((field) => [field, this.outcomes.get(field) ?? 'not-attempted']));
      }
      // Local host stderr only. The normal request logger includes identifiers even on an empty event.
      process.stderr.write(JSON.stringify({ dashboardStage: stage, reason, counts }) + '\n');
    } catch {
      // A diagnostic sink must never affect the response.
    }
  }

  private failureReason(error: unknown): (typeof DashboardFailure.reasons)[number] {
    if (error instanceof DashboardFailure && DashboardFailure.reasons.includes(error.reason)) return error.reason;
    return error instanceof SyntaxError ? 'shape' : 'failure';
  }
}
