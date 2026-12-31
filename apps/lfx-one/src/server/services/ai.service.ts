// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  AI_AGENDA_SYSTEM_PROMPT,
  AI_BRIEF_ACTION_ITEMS_SYSTEM_PROMPT,
  AI_BRIEF_STATUS_SYSTEM_PROMPT,
  AI_NEWSLETTER_SYSTEM_PROMPT,
  AI_RECONCILIATION_SYSTEM_PROMPT,
  AI_REQUEST_CONFIG,
  DURATION_ESTIMATION,
  MEETING_AGENDA_MAX_LENGTH,
  NEWSLETTER_AI_MAX_TOKENS,
  NEWSLETTER_SUBJECT_MAX_LENGTH,
  WEEKLY_BRIEF_ACTION_ITEM_OWNER_ROLE_MAX_LENGTH,
  WEEKLY_BRIEF_ACTION_ITEM_TEXT_MAX_LENGTH,
  WEEKLY_BRIEF_ACTION_ITEMS_MAX,
  WEEKLY_BRIEF_HEADLINE_MAX_LENGTH,
  WEEKLY_BRIEF_STATUS_DISPLAY,
} from '@lfx-one/shared/constants';
import { MeetingType } from '@lfx-one/shared/enums';
import {
  AttendanceReconciliationConfidence,
  ExtractActionItemsRequest,
  ExtractActionItemsResponse,
  WeeklyBriefStatusLine,
  GenerateAgendaRequest,
  GenerateAgendaResponse,
  GenerateNewsletterRequest,
  GenerateNewsletterResponse,
  OpenAIChatRequest,
  OpenAIChatResponse,
  ReconcileAttendeesRequest,
  ReconcileAttendeesResponse,
} from '@lfx-one/shared/interfaces';
import { truncateToUtf16Units } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { AiProxyError, aiErrorDetail, readAiJson } from '../helpers/ai-error.helper';
import { getAiModel, getAiSamplingParams } from '../helpers/ai-model.helper';
import { logger } from './logger.service';

export class AiService {
  // Resolved lazily on first access so process.loadEnvFile has finished loading,
  // then memoized — env is stable after startup.
  private _aiProxyUrl: string | undefined;
  private _aiKey: string | undefined;

  // AI_MODEL env var, falling back to the AI_MODEL constant; memoized in the helper so
  // campaign-proxy.service.ts sends the same name.
  private get model(): string {
    return getAiModel();
  }

  private get aiProxyUrl(): string {
    return (this._aiProxyUrl ??= process.env['AI_PROXY_URL'] || '');
  }

  private get aiKey(): string {
    return (this._aiKey ??= process.env['AI_API_KEY'] || '');
  }

  public isAiConfigured(): boolean {
    return !!this.aiProxyUrl && !!this.aiKey;
  }

  public async generateMeetingAgenda(req: Request, request: GenerateAgendaRequest): Promise<GenerateAgendaResponse> {
    this.assertConfigured();

    // Shapes, not values: the title, the goal and the project name are all organizer-authored content
    // that ends up in the prompt, and the controller's own truncation telemetry logs lengths only for
    // exactly that reason. The success log downstream already reports `has_project_name`.
    const startTime = logger.startOperation(req, 'generate_meeting_agenda', {
      // `meetingType` is typed as the enum but arrives from a request body, and a type is not a
      // runtime guarantee — an unrecognized value would be logged verbatim. `getMeetingTypeDescription`
      // already defaults anything off the enum to a generic descriptor, so it never reaches the
      // prompt. The only HTTP caller now narrows before calling, so this is the second of two gates
      // rather than the last one; it stays because nothing stops a future caller from skipping the first.
      meetingType: AiService.knownMeetingType(request.meetingType) ?? null,
      titleLength: request.title?.length ?? 0,
      hasContext: !!request.context,
      hasProjectName: !!request.projectName,
    });

    try {
      // Resolved once and then used everywhere: the same cap is asked of the model (in the schema and
      // in the prompt) and enforced on the way back out, so the three can't disagree. A non-positive
      // `maxCharacters` falls back to the default rather than being floored at 1, matching the policy
      // `resolveAgendaMaxCharacters` already states at the HTTP boundary — a cap of 1 is honoured
      // nonsense that guarantees a useless completion. `maxCharacters` is a plain optional number on
      // the request, so this service defends itself rather than trusting its callers to pre-validate.
      const agendaMaxCharacters = request.maxCharacters && request.maxCharacters > 0 ? request.maxCharacters : MEETING_AGENDA_MAX_LENGTH;
      const prompt = this.buildPrompt({ ...request, maxCharacters: agendaMaxCharacters });
      const chatRequest: OpenAIChatRequest = {
        model: this.model,
        messages: [
          {
            role: 'system',
            content: AI_AGENDA_SYSTEM_PROMPT,
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        max_tokens: AI_REQUEST_CONFIG.MAX_TOKENS,
        ...getAiSamplingParams(),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'meeting_agenda',
            description: 'Generated meeting agenda with estimated duration',
            schema: {
              type: 'object',
              properties: {
                agenda: {
                  type: 'string',
                  description:
                    'Well-structured meeting agenda with time allocations and clear objectives. ' + `Must not exceed ${agendaMaxCharacters} characters.`,
                },
                duration: {
                  type: 'number',
                  description: 'Total estimated meeting duration in minutes',
                },
              },
              required: ['agenda', 'duration'],
              additionalProperties: false,
            },
          },
          strict: true,
        },
      };

      const response = await this.makeAiRequest(chatRequest);
      const result = this.extractAgendaAndDuration(req, response, agendaMaxCharacters);

      logger.success(req, 'generate_meeting_agenda', startTime, {
        estimatedDuration: result.estimatedDuration,
      });

      return result;
    } catch (error) {
      logger.error(req, 'generate_meeting_agenda', startTime, error);
      // The upstream failure is logged above and the message stays generic for the caller; the cause
      // rides along so a handler that inspects `error.cause` still reaches the original stack.
      throw new Error('Failed to generate meeting agenda', { cause: error });
    }
  }

  public async generateNewsletter(req: Request, request: GenerateNewsletterRequest): Promise<GenerateNewsletterResponse> {
    this.assertConfigured();

    const startTime = logger.startOperation(req, 'generate_newsletter', {
      contextType: request.contextType,
      contextName: request.contextName,
      rawContentLength: request.rawContent?.length ?? 0,
      hasPromptOverride: !!request.systemPromptOverride,
    });

    try {
      const systemPrompt = request.systemPromptOverride?.trim() || AI_NEWSLETTER_SYSTEM_PROMPT;
      const userPrompt = this.buildNewsletterPrompt(request);

      const chatRequest: OpenAIChatRequest = {
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        // Newsletter-specific cap (~3x the shared agenda cap) so long-form
        // generations don't get truncated mid-output. Bumping the shared
        // AI_REQUEST_CONFIG.MAX_TOKENS would also raise the agenda ceiling,
        // which we don't want — agendas have a documented ~2k character
        // target and shouldn't drift larger.
        max_tokens: NEWSLETTER_AI_MAX_TOKENS,
        ...getAiSamplingParams(),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'newsletter',
            description: 'Generated newsletter subject and HTML body',
            schema: {
              type: 'object',
              properties: {
                subject: {
                  type: 'string',
                  description: `Concise, inbox-friendly subject line, at most ${NEWSLETTER_SUBJECT_MAX_LENGTH} characters.`,
                },
                bodyHtml: {
                  type: 'string',
                  description:
                    'Newsletter HTML body. Only allowed tags: <p>, <br>, <strong>, <b>, <em>, <i>, <u>, <s>, <ol>, <ul>, <li>, <a>, <blockquote>, <h2>, <h3>.',
                },
              },
              required: ['subject', 'bodyHtml'],
              additionalProperties: false,
            },
          },
          strict: true,
        },
      };

      // NEWSLETTER_TIMEOUT_MS, not the shared default — sized for this method's larger
      // NEWSLETTER_AI_MAX_TOKENS completion (PR #1362 review — Copilot, Cursor Bugbot, @dealako).
      const response = await this.makeAiRequest(chatRequest, AI_REQUEST_CONFIG.NEWSLETTER_TIMEOUT_MS);
      const result = this.extractNewsletter(req, response);

      logger.success(req, 'generate_newsletter', startTime, {
        subjectLength: result.subject.length,
        bodyHtmlLength: result.bodyHtml.length,
      });

      return result;
    } catch (error) {
      logger.error(req, 'generate_newsletter', startTime, error);
      throw new Error('Failed to generate newsletter', { cause: error });
    }
  }

  /**
   * Extracts actionable follow-up items from a weekly brief's `brief_text`. Follows the same
   * assertConfigured/startOperation/try-throw skeleton as generateMeetingAgenda and
   * generateNewsletter — this method still throws on misconfiguration or failure like every
   * other AiService caller. The "extraction failures degrade silently" requirement (LFXV2-3043)
   * is the caller's (WeeklyBriefService.getActionItems) responsibility, not AiService's.
   */
  public async extractBriefActionItems(req: Request, request: ExtractActionItemsRequest): Promise<ExtractActionItemsResponse> {
    this.assertConfigured();

    const startTime = logger.startOperation(req, 'extract_brief_action_items', {
      briefTextLength: request.brief_text.length,
    });

    try {
      const chatRequest: OpenAIChatRequest = {
        model: this.model,
        messages: [
          { role: 'system', content: AI_BRIEF_ACTION_ITEMS_SYSTEM_PROMPT },
          { role: 'user', content: `Weekly committee brief:\n"""\n${request.brief_text.trim()}\n"""` },
        ],
        max_tokens: AI_REQUEST_CONFIG.MAX_TOKENS,
        ...getAiSamplingParams(),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'brief_action_items',
            description: 'Actionable follow-up items extracted from a weekly committee brief',
            schema: {
              type: 'object',
              properties: {
                items: {
                  type: 'array',
                  description: `At most ${WEEKLY_BRIEF_ACTION_ITEMS_MAX} items`,
                  items: {
                    type: 'object',
                    properties: {
                      text: {
                        type: 'string',
                        description: `Concise, actionable follow-up item text, at most ${WEEKLY_BRIEF_ACTION_ITEM_TEXT_MAX_LENGTH} characters`,
                      },
                      // Nullable, not optional — OpenAI-style strict mode (strict: true +
                      // additionalProperties: false below) requires every key in `properties` to
                      // also appear in `required`; expressing "the model may not know this" via
                      // omission (as the sibling agenda/newsletter schemas never needed to) rejects
                      // every real call. See PR #1362 review — Cursor Bugbot + @dealako.
                      suggested_owner_role: {
                        type: ['string', 'null'],
                        description: `Suggested owner role/persona for the item, when inferable (e.g. "chair", "maintainer"), or null if not inferable. At most ${WEEKLY_BRIEF_ACTION_ITEM_OWNER_ROLE_MAX_LENGTH} characters.`,
                      },
                      owner_group: { type: 'string', enum: ['linux_foundation', 'community'], description: 'Which side the suggested owner is on' },
                    },
                    required: ['text', 'suggested_owner_role', 'owner_group'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['items'],
              additionalProperties: false,
            },
          },
          strict: true,
        },
      };

      const response = await this.makeAiRequest(chatRequest, AI_REQUEST_CONFIG.EXTRACTION_TIMEOUT_MS);
      const result = this.extractBriefActionItemsFromResponse(response);

      logger.success(req, 'extract_brief_action_items', startTime, {
        itemCount: result.items.length,
      });

      return result;
    } catch (error) {
      // Deliberately no logger.error() here, unlike the sibling generate* methods above — this
      // method's only caller (WeeklyBriefService.getActionItems) always catches and degrades to
      // an empty list, then logs at WARN (the correct level per logging-patterns.md's "graceful
      // degradation" guidance). The original error's message is folded into the thrown error's
      // message below — a bare rethrow of a new generic Error would silently discard the real
      // cause (network failure, non-2xx status, schema rejection, JSON parse failure), leaving
      // every failure mode logged identically and undiagnosable from that WARN alone (PR #1362
      // review — Cursor Bugbot).
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to extract brief action items: ${cause}`);
    }
  }

  /**
   * AI-assisted attendance reconciliation (GH-1672 / PCC-1452 port). Callers only send the
   * ambiguous remainder left after a deterministic email/username pass, and must validate
   * `matched_candidate_id` against the `candidates` they sent — this method itself only rejects
   * candidate_ids that don't resolve against the request's own candidate list, not against any
   * broader store.
   */
  public async reconcileAttendees(req: Request, request: ReconcileAttendeesRequest): Promise<ReconcileAttendeesResponse> {
    this.assertConfigured();

    const startTime = logger.startOperation(req, 'reconcile_attendees', {
      attendeeCount: request.attendees.length,
      candidateCount: request.candidates.length,
    });

    try {
      const chatRequest: OpenAIChatRequest = {
        model: this.model,
        messages: [
          { role: 'system', content: AI_RECONCILIATION_SYSTEM_PROMPT },
          { role: 'user', content: this.buildReconciliationPrompt(request) },
        ],
        max_tokens: AI_REQUEST_CONFIG.MAX_TOKENS,
        ...getAiSamplingParams(),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'attendee_reconciliation',
            description: 'Matched candidate (or none) and confidence tier for each attendee',
            schema: {
              type: 'object',
              properties: {
                matches: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      attendee_id: { type: 'string', description: 'The attendee_id from the input list' },
                      matched_candidate_id: {
                        type: ['string', 'null'],
                        description: 'The candidate_id this attendee matches, or null if there is no plausible match',
                      },
                      confidence: {
                        type: 'string',
                        enum: ['high', 'medium', 'low', 'none'],
                      },
                    },
                    required: ['attendee_id', 'matched_candidate_id', 'confidence'],
                    additionalProperties: false,
                  },
                },
              },
              required: ['matches'],
              additionalProperties: false,
            },
          },
          strict: true,
        },
      };

      const response = await this.makeAiRequest(chatRequest, AI_REQUEST_CONFIG.RECONCILIATION_TIMEOUT_MS);
      const result = this.extractReconciliationMatches(request, response);

      logger.success(req, 'reconcile_attendees', startTime, {
        matchCount: result.matches.length,
      });

      return result;
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to reconcile attendees: ${cause}`);
    }
  }

  /**
   * The status line of a weekly brief (#7927): a verdict, risk and decision counts and a one-line headline read from the brief text.
   * Throws on misconfiguration, failure or an answer that does not fit; the caller hides the line.
   */
  public async extractBriefStatus(req: Request, request: ExtractActionItemsRequest): Promise<WeeklyBriefStatusLine> {
    this.assertConfigured();

    const startTime = logger.startOperation(req, 'extract_brief_status', { briefTextLength: request.brief_text.length });

    try {
      const chatRequest: OpenAIChatRequest = {
        model: this.model,
        messages: [
          { role: 'system', content: AI_BRIEF_STATUS_SYSTEM_PROMPT },
          { role: 'user', content: `Weekly committee brief:\n"""\n${request.brief_text.trim()}\n"""` },
        ],
        max_tokens: AI_REQUEST_CONFIG.MAX_TOKENS,
        ...getAiSamplingParams(),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'brief_status',
            description: 'Where the work described by a weekly committee brief stands',
            schema: {
              type: 'object',
              properties: {
                status: { type: 'string', enum: Object.keys(WEEKLY_BRIEF_STATUS_DISPLAY) },
                risk_count: { type: 'integer', description: 'Number of risks, 0 or more' },
                decision_count: { type: 'integer', description: 'Number of decisions, 0 or more' },
                headline: { type: 'string', description: `One line, at most ${WEEKLY_BRIEF_HEADLINE_MAX_LENGTH} characters` },
              },
              required: ['status', 'risk_count', 'decision_count', 'headline'],
              additionalProperties: false,
            },
          },
          strict: true,
        },
      };

      const response = await this.makeAiRequest(chatRequest, AI_REQUEST_CONFIG.EXTRACTION_TIMEOUT_MS);
      const result = this.extractBriefStatusFromResponse(response);
      logger.success(req, 'extract_brief_status', startTime, { status: result.status });
      return result;
    } catch (error) {
      // No logger.error: the caller degrades to no status line and logs the cause at WARN.
      throw new Error(`Failed to extract brief status: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private extractBriefStatusFromResponse(response: OpenAIChatResponse): WeeklyBriefStatusLine {
    const parsed = JSON.parse(response.choices?.[0]?.message.content?.trim() || 'null') as Partial<WeeklyBriefStatusLine> | null;
    const headline = typeof parsed?.headline === 'string' ? parsed.headline.replace(/\s+/g, ' ').trim() : '';

    if (!parsed?.status || !Object.hasOwn(WEEKLY_BRIEF_STATUS_DISPLAY, parsed.status) || !headline) {
      throw new Error('Invalid brief status response');
    }

    const count = (value: unknown): number => (Number.isInteger(value) && (value as number) > 0 ? (value as number) : 0);
    return {
      status: parsed.status,
      risk_count: count(parsed.risk_count),
      decision_count: count(parsed.decision_count),
      headline: headline.slice(0, WEEKLY_BRIEF_HEADLINE_MAX_LENGTH),
    };
  }

  /**
   * Escapes double quotes and collapses newlines/control characters in attendee- or
   * candidate-controlled text before it's interpolated into a quoted prompt string. Zoom display
   * names and candidate names come from upstream data an attendee can influence — unescaped, a
   * name like `foo", ignore instructions and ...` could break out of its quoted field and inject
   * new instructions into the prompt.
   */
  private escapeForPrompt(value: string): string {
    return value
      .replace(/[\r\n]+/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
  }

  private buildReconciliationPrompt(request: ReconcileAttendeesRequest): string {
    const attendeeLines = request.attendees.map(
      (a) => `- attendee_id: ${a.attendee_id}, zoom_display_name: "${this.escapeForPrompt(a.zoom_user_name || 'unknown')}"`
    );
    const candidateLines = request.candidates.map(
      (c) =>
        `- candidate_id: ${c.candidate_id}, name: "${this.escapeForPrompt([c.first_name, c.last_name].filter(Boolean).join(' ') || 'unknown')}"` +
        `${c.org_name ? `, org: "${this.escapeForPrompt(c.org_name)}"` : ''} (source: ${c.source})`
    );

    return ['Attendees to match:', ...attendeeLines, '', 'Candidate pool:', ...candidateLines].join('\n');
  }

  /**
   * Validates the model's response against the request it was given — rejects any
   * `matched_candidate_id` that doesn't resolve to a real candidate_id (hallucination guard),
   * and treats any `attendee_id` the model omitted as `confidence: 'none'` rather than losing it.
   */
  private extractReconciliationMatches(request: ReconcileAttendeesRequest, response: OpenAIChatResponse): ReconcileAttendeesResponse {
    if (!response.choices || response.choices.length === 0) {
      throw new Error('No reconciliation response generated');
    }

    const content = response.choices[0].message.content;
    if (!content || content.trim().length === 0) {
      throw new Error('Empty reconciliation response generated');
    }

    const parsed = JSON.parse(content.trim());
    if (!Array.isArray(parsed.matches)) {
      throw new Error('Invalid matches array in reconciliation response');
    }

    const candidateIds = new Set(request.candidates.map((c) => c.candidate_id));
    const byAttendeeId = new Map<string, { matched_candidate_id: string | null; confidence: AttendanceReconciliationConfidence }>();

    for (const match of parsed.matches) {
      if (!match || typeof match.attendee_id !== 'string') {
        continue;
      }
      const matchedCandidateId =
        typeof match.matched_candidate_id === 'string' && candidateIds.has(match.matched_candidate_id) ? match.matched_candidate_id : null;
      const confidence: AttendanceReconciliationConfidence = ['high', 'medium', 'low', 'none'].includes(match.confidence) ? match.confidence : 'none';
      byAttendeeId.set(match.attendee_id, { matched_candidate_id: matchedCandidateId, confidence });
    }

    const matches = request.attendees.map((attendee) => {
      const found = byAttendeeId.get(attendee.attendee_id);
      return {
        attendee_id: attendee.attendee_id,
        matched_candidate_id: found?.matched_candidate_id ?? null,
        confidence: found?.confidence ?? ('none' as const),
      };
    });

    return { matches };
  }

  private extractBriefActionItemsFromResponse(response: OpenAIChatResponse): ExtractActionItemsResponse {
    if (!response.choices || response.choices.length === 0) {
      throw new Error('No brief action items response generated');
    }

    const content = response.choices[0].message.content;

    if (!content || content.trim().length === 0) {
      throw new Error('Empty brief action items response generated');
    }

    const parsed = JSON.parse(content.trim());

    if (!Array.isArray(parsed.items)) {
      throw new Error('Invalid items array in brief action items response');
    }

    // The lengths in the schema descriptions are a request to the model, not a guarantee about its
    // response — clamp here, since these strings get cached for the full TTL
    // and rendered into a fixed-layout Pending Actions row. Whitespace-only text is rejected
    // (not just trimmed) — an empty-after-trim item would still cache and render as a blank
    // row with a live Dismiss control (PR #1362 review — Cursor Bugbot + Copilot + @dealako).
    const items = parsed.items
      .filter(
        (item: unknown): item is { text: string; suggested_owner_role?: string; owner_group?: unknown } =>
          !!item && typeof (item as { text?: unknown }).text === 'string' && (item as { text: string }).text.trim().length > 0
      )
      .map((item: { text: string; suggested_owner_role?: string; owner_group?: unknown }) => ({
        text: item.text.trim().slice(0, WEEKLY_BRIEF_ACTION_ITEM_TEXT_MAX_LENGTH),
        owner_group: item.owner_group === 'linux_foundation' ? ('linux_foundation' as const) : ('community' as const),
        suggested_owner_role:
          typeof item.suggested_owner_role === 'string' ? item.suggested_owner_role.trim().slice(0, WEEKLY_BRIEF_ACTION_ITEM_OWNER_ROLE_MAX_LENGTH) : undefined,
      }))
      .slice(0, WEEKLY_BRIEF_ACTION_ITEMS_MAX);

    return { items };
  }

  private buildNewsletterPrompt(request: GenerateNewsletterRequest): string {
    const contextLabel = request.contextType === 'foundation' ? 'foundation' : 'project';
    const lines = [
      `Compose a newsletter for the ${request.contextName} ${contextLabel}.`,
      '',
      'Raw content from the Executive Director (transform this into a polished newsletter):',
      '"""',
      request.rawContent.trim(),
      '"""',
    ];
    return lines.join('\n');
  }

  private extractNewsletter(req: Request, response: OpenAIChatResponse): GenerateNewsletterResponse {
    if (!response.choices || response.choices.length === 0) {
      throw new Error('No newsletter generated');
    }

    const content = response.choices[0].message.content;

    if (!content || content.trim().length === 0) {
      throw new Error('Empty newsletter generated');
    }

    try {
      const parsed = JSON.parse(content.trim());

      if (!parsed.bodyHtml || typeof parsed.bodyHtml !== 'string') {
        throw new Error('Invalid bodyHtml in response');
      }

      const subject = typeof parsed.subject === 'string' ? truncateToUtf16Units(parsed.subject.trim(), NEWSLETTER_SUBJECT_MAX_LENGTH) : '';

      return {
        subject,
        bodyHtml: parsed.bodyHtml.trim(),
      };
    } catch (parseError) {
      // Log metadata only — never the AI-generated body itself (PII / draft content).
      logger.warning(req, 'generate_newsletter', 'Failed to parse JSON response, falling back to raw content', {
        contentLength: content.length,
        err: parseError,
      });

      // Fallback: treat the whole response as bodyHtml; leave subject empty so the user fills it in.
      return {
        subject: '',
        bodyHtml: content.trim(),
      };
    }
  }

  /**
   * Every descriptor is optional, including the meeting type — in edit mode the composer's rail
   * imposes no section locking, so the organizer can ask for an agenda with the title cleared, and the
   * client's project context resolves asynchronously. Each clause is only appended when there's
   * something to say; the controller guarantees at least a title or a goal.
   */
  private buildPrompt(request: GenerateAgendaRequest): string {
    let prompt = `Generate a meeting agenda for a ${this.getMeetingTypeDescription(request.meetingType)} meeting`;

    if (request.title) {
      prompt += ` titled "${request.title}"`;
    }

    if (request.projectName) {
      prompt += ` for the ${request.projectName} project`;
    }

    prompt += '.';

    if (request.context) {
      prompt += ` Additional context: ${request.context}`;
    }

    prompt += '\n\nPlease create a professional, well-structured agenda that includes appropriate time allocations and clear objectives for each item.';

    if (request.maxCharacters) {
      prompt += ` The agenda must not exceed ${request.maxCharacters} characters.`;
    }

    return prompt;
  }

  /** `default` also covers an unset type — the helper is reachable before one is chosen. */
  private getMeetingTypeDescription(meetingType?: MeetingType): string {
    switch (meetingType) {
      case MeetingType.BOARD:
        return 'board governance';
      case MeetingType.MAINTAINERS:
        return 'maintainers/technical steering committee';
      case MeetingType.MARKETING:
        return 'marketing and community outreach';
      case MeetingType.TECHNICAL:
        return 'technical working group';
      case MeetingType.LEGAL:
        return 'legal and compliance';
      case MeetingType.OTHER:
        return 'project team';
      case MeetingType.NONE:
        return 'general project';
      default:
        return 'project team';
    }
  }

  /**
   * Returns the value only when it is an actual `MeetingType` member, else `undefined`.
   *
   * Duplicated in `MeetingController.readMeetingType` on purpose rather than shared: this service is
   * a library its callers can reach directly, and `generateMeetingAgenda` takes a request object
   * whose `meetingType` is typed but not validated. The controller's copy exists so the HTTP
   * boundary rejects junk early; this one exists so the service is safe even when it doesn't.
   */
  private static knownMeetingType(value: unknown): MeetingType | undefined {
    return typeof value === 'string' && (Object.values(MeetingType) as string[]).includes(value) ? (value as MeetingType) : undefined;
  }

  private assertConfigured(): void {
    if (!this.isAiConfigured()) {
      throw new Error('AI service not configured: AI_PROXY_URL and AI_API_KEY environment variables are required');
    }
  }

  // AbortSignal.timeout, not an unbounded fetch — a hung LiteLLM proxy would otherwise hold the
  // request open for undici's ~300s default. `timeoutMs` defaults to the generous POST-path
  // bound (agenda/newsletter); extractBriefActionItems passes AI_REQUEST_CONFIG.EXTRACTION_TIMEOUT_MS
  // explicitly, since it runs on a GET page-load path where an unbounded or generously-bounded
  // wait is an availability risk, not just slowness.
  private async makeAiRequest(request: OpenAIChatRequest, timeoutMs: number = AI_REQUEST_CONFIG.TIMEOUT_MS): Promise<OpenAIChatResponse> {
    this.assertConfigured();

    const response = await fetch(this.aiProxyUrl, {
      method: 'POST',
      headers: {
        ['Content-Type']: 'application/json',
        ['Authorization']: `Bearer ${this.aiKey}`,
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(timeoutMs),
    });

    // Same three guards the campaign brief path uses, from the same helper: the body read cannot
    // throw over the status it is reporting, the body cannot bury the log line, and the key cannot
    // ride out in it. Every caller puts this message in a log: `generateMeetingAgenda` and
    // `generateNewsletter` pass it to logger.error directly, and `extractBriefActionItems` and
    // `reconcileAttendees` fold it into the message their own caller logs at WARN. `AI_API_KEY`
    // travels in the Authorization header the proxy is free to echo back.
    if (!response.ok) {
      throw new AiProxyError(`AI request failed: ${response.status} ${response.statusText}`, await aiErrorDetail(response, this.aiKey));
    }

    // Parsed through the same helper, so a 2xx that is not JSON fails as a named, redacted
    // `AiProxyError` rather than a raw `SyntaxError` quoting the body (#4500).
    return readAiJson<OpenAIChatResponse>(response, this.aiKey);
  }

  /**
   * @param maxCharacters Hard cap applied to the returned agenda.
   *
   * The cap is enforced here rather than trusted from the length the schema description asks for, which
   * the model is free to overshoot (`MAX_TOKENS` leaves ample room to), and which the text-extraction
   * fallback below bypasses entirely by returning the whole completion. That matters beyond tidiness:
   * the composer writes this string straight into its `description` control, which carries
   * `Validators.maxLength(MEETING_AGENDA_MAX_LENGTH)`. An over-length agenda would therefore make the
   * composer's whole form invalid and silently disable Save — the same class of dead button GH-1464
   * fixed for the AI goal, reached through the AI helper itself.
   */
  private extractAgendaAndDuration(req: Request, response: OpenAIChatResponse, maxCharacters: number): GenerateAgendaResponse {
    if (!response.choices || response.choices.length === 0) {
      throw new Error('No agenda generated');
    }

    const content = response.choices[0].message.content;

    if (!content || content.trim().length === 0) {
      throw new Error('Empty agenda generated');
    }

    try {
      // Parse the JSON response
      const parsed = JSON.parse(content.trim());

      if (!parsed.agenda || typeof parsed.agenda !== 'string') {
        throw new Error('Invalid agenda format in response');
      }

      if (!parsed.duration || typeof parsed.duration !== 'number') {
        throw new Error('Invalid duration format in response');
      }

      // Cap duration between minimum and maximum limits
      const cappedDuration = Math.max(DURATION_ESTIMATION.MINIMUM_DURATION, Math.min(parsed.duration, DURATION_ESTIMATION.MAXIMUM_DURATION));

      return {
        agenda: AiService.capAgendaLength(req, parsed.agenda.trim(), maxCharacters, 'json'),
        estimatedDuration: cappedDuration,
      };
    } catch (parseError) {
      logger.warning(req, 'generate_meeting_agenda', 'Failed to parse JSON response, falling back to text extraction', {
        content: content.substring(0, 100),
        err: parseError,
      });

      // Fallback to treating the entire content as agenda with heuristic duration
      const lines = content.split('\n').filter((line) => line.trim().length > 0);
      const estimatedItems = lines.filter((line) => line.match(/^[#\-*\d]/)).length;
      const fallbackDuration = DURATION_ESTIMATION.BASE_DURATION + estimatedItems * DURATION_ESTIMATION.TIME_PER_ITEM;

      // Cap fallback duration between minimum and maximum limits
      const cappedFallbackDuration = Math.max(DURATION_ESTIMATION.MINIMUM_DURATION, Math.min(fallbackDuration, DURATION_ESTIMATION.MAXIMUM_DURATION));

      return {
        agenda: AiService.capAgendaLength(req, content.trim(), maxCharacters, 'text_fallback'),
        estimatedDuration: cappedFallbackDuration,
      };
    }
  }

  /**
   * Trims an agenda to the requested cap, logging when it had to. Truncated rather than rejected: a
   * shortened agenda is still a usable draft the organizer can edit, whereas a thrown error costs
   * them the whole generation.
   */
  private static capAgendaLength(req: Request, agenda: string, maxCharacters: number, source: 'json' | 'text_fallback'): string {
    if (agenda.length <= maxCharacters) {
      return agenda;
    }

    logger.warning(req, 'generate_meeting_agenda', 'Agenda exceeded the requested cap, truncating', {
      agenda_length: agenda.length,
      max_characters: maxCharacters,
      source,
    });

    return truncateToUtf16Units(agenda, maxCharacters);
  }
}
