// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

// The `@lfx-one/shared/*` alias isn't wired into this app's vitest config — a real, unmocked
// import re-triggers the Angular JIT-compilation failure (matches weekly-brief.service.spec.ts's
// convention). Most values below are inert mock strings/numbers this file's assertions don't
// depend on being "real" — except AI_REQUEST_CONFIG and MEETING_AGENDA_MAX_LENGTH, which the
// timeout-split and agenda-clamping tests below assert against directly. Those two are pulled from
// their real files via direct relative imports inside this async factory (bypassing the
// '@lfx-one/shared/constants' alias, which resolves to the barrel — all constants files, including
// ones with the Angular-tainted transitive imports this mock exists to avoid; the two direct files
// only pull in their own plain sibling imports), so the mock structurally cannot drift from the
// values AiService actually uses in production.
vi.mock('@lfx-one/shared/constants', async () => {
  const actual = await import('../../../../../packages/shared/src/constants/ai.constants');
  const meeting = await import('../../../../../packages/shared/src/constants/meeting.constants');
  return {
    AI_AGENDA_SYSTEM_PROMPT: 'agenda prompt',
    AI_BRIEF_ACTION_ITEMS_SYSTEM_PROMPT: 'brief action items prompt',
    AI_BRIEF_STATUS_SYSTEM_PROMPT: 'brief status prompt',
    WEEKLY_BRIEF_HEADLINE_MAX_LENGTH: 160,
    WEEKLY_BRIEF_STATUS_DISPLAY: { on_track: {}, at_risk: {}, off_track: {} },
    AI_MODEL: 'mock-model',
    AI_NEWSLETTER_SYSTEM_PROMPT: 'newsletter prompt',
    AI_RECONCILIATION_SYSTEM_PROMPT: 'reconciliation prompt',
    AI_REQUEST_CONFIG: actual.AI_REQUEST_CONFIG,
    DURATION_ESTIMATION: { BASE_DURATION: 15, TIME_PER_ITEM: 10, MINIMUM_DURATION: 30, MAXIMUM_DURATION: 240 },
    // Pulled from the real file for the same reason as AI_REQUEST_CONFIG: the cap is asserted against
    // directly below, so a hand-copied literal could drift from the value AiService actually clamps to.
    MEETING_AGENDA_MAX_LENGTH: meeting.MEETING_AGENDA_MAX_LENGTH,
    NEWSLETTER_AI_MAX_TOKENS: 12_000,
    NEWSLETTER_SUBJECT_MAX_LENGTH: 200,
    WEEKLY_BRIEF_ACTION_ITEM_OWNER_ROLE_MAX_LENGTH: 100,
    WEEKLY_BRIEF_ACTION_ITEM_TEXT_MAX_LENGTH: 300,
    WEEKLY_BRIEF_ACTION_ITEMS_MAX: 5,
  };
});
// Re-exported from the real leaf file rather than hand-copied. `meeting.constants` (imported above
// for MEETING_AGENDA_MAX_LENGTH) reads `ArtifactVisibility` off this same module at load time, so a
// mock that only declares `MeetingType` makes the whole file fail to collect. `meeting.enum` imports
// nothing of its own, so pulling it in directly costs nothing and keeps the values honest — the
// hand-copied literals had already drifted lowercase against the real capitalized ones.
vi.mock('@lfx-one/shared/enums', async () => ({
  ...(await import('../../../../../packages/shared/src/enums/meeting.enum')),
}));
vi.mock('@lfx-one/shared/interfaces', () => ({}));
// Real implementation, not a stub: the clamping tests below assert on the agenda string the service
// returns, so a stubbed truncator would test the stub. `string.utils` imports nothing of its own.
vi.mock('@lfx-one/shared/utils', async () => ({
  truncateToUtf16Units: (await import('../../../../../packages/shared/src/utils/string.utils')).truncateToUtf16Units,
}));

import { AI_REQUEST_CONFIG } from '@lfx-one/shared/constants';
import type { Request } from 'express';

import { AI_ERROR_DETAIL_LIMIT } from '../helpers/ai-error.helper';
import { AiService } from './ai.service';
import { logger } from './logger.service';

const req = {} as unknown as Request;

/** Builds a minimal OpenAI-shaped chat-completion Response stand-in. */
function mockChatResponse(content: string): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    // `makeAiRequest` reads the body as text and parses it (#4500), so the body is the JSON text.
    text: async () => JSON.stringify({ choices: [{ message: { content } }] }),
  } as unknown as Response;
}

describe('AiService.extractBriefActionItems (LFXV2-3043)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: AiService;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new AiService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks(); // un-spies AbortSignal.timeout even if a test fails before its own mockRestore()
    process.env = { ...originalEnv };
  });

  it('returns the extracted items on a well-formed response', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [{ text: 'Onboard the new member', suggested_owner_role: 'chair' }] })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'The committee discussed onboarding.' });

    expect(result.items).toEqual([{ text: 'Onboard the new member', suggested_owner_role: 'chair', owner_group: 'community' }]);
  });

  it('returns an empty items array for a genuinely quiet week', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [] })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'Nothing notable happened this week.' });

    expect(result.items).toEqual([]);
  });

  it('truncates to WEEKLY_BRIEF_ACTION_ITEMS_MAX even if the model returns more', async () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ text: `Item ${i}` }));
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'brief' });

    expect(result.items).toHaveLength(5);
  });

  it('clamps an over-length text/suggested_owner_role instead of trusting the length asked for in the schema', async () => {
    const longText = 'x'.repeat(400);
    const longRole = 'y'.repeat(150);
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [{ text: longText, suggested_owner_role: longRole }] })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'brief' });

    expect(result.items[0].text).toHaveLength(300);
    expect(result.items[0].suggested_owner_role).toHaveLength(100);
  });

  it('drops malformed items (missing/non-string text) instead of throwing', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [{ text: 'Valid item' }, { suggested_owner_role: 'no text field' }, null, 42] })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'brief' });

    expect(result.items).toEqual([{ text: 'Valid item', suggested_owner_role: undefined, owner_group: 'community' }]);
  });

  it('drops whitespace-only text instead of caching a blank row (PR #1362 review)', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [{ text: '   ' }, { text: '\n\t' }, { text: 'Real item' }] })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'brief' });

    expect(result.items).toEqual([{ text: 'Real item', suggested_owner_role: undefined, owner_group: 'community' }]);
  });

  it('normalizes a null suggested_owner_role (the strict-schema-required shape) to undefined', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [{ text: 'Item with no inferable owner', suggested_owner_role: null }] })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'brief' });

    expect(result.items).toEqual([{ text: 'Item with no inferable owner', suggested_owner_role: undefined, owner_group: 'community' }]);
  });

  it('keeps a Linux Foundation owner group and defaults anything else to community', async () => {
    const items = [
      { text: 'Staff task', owner_group: 'linux_foundation' },
      { text: 'Other task', owner_group: 'unknown' },
    ];
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items })));

    const result = await service.extractBriefActionItems(req, { brief_text: 'brief' });

    expect(result.items.map((item) => item.owner_group)).toEqual(['linux_foundation', 'community']);
  });

  it('sends a schema where every property in the items schema is also in required (strict-mode requirement, PR #1362 review)', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [] })));

    await service.extractBriefActionItems(req, { brief_text: 'brief' });

    const [, options] = fetchMock.mock.calls[0];
    const body = JSON.parse(options.body);
    const itemSchema = body.response_format.json_schema.schema.properties.items.items;
    expect(itemSchema.required).toEqual(expect.arrayContaining(Object.keys(itemSchema.properties)));
    expect(itemSchema.properties.suggested_owner_role.type).toEqual(['string', 'null']);
  });

  it('throws when AI_PROXY_URL/AI_API_KEY are unset (isAiConfigured() false) — never calls fetch', async () => {
    process.env['AI_PROXY_URL'] = '';
    process.env['AI_API_KEY'] = '';
    service = new AiService();

    await expect(service.extractBriefActionItems(req, { brief_text: 'brief' })).rejects.toThrow(/AI service not configured/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws when the AI proxy responds with a non-2xx status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, statusText: 'Internal Server Error', text: async () => 'boom' } as unknown as Response);

    await expect(service.extractBriefActionItems(req, { brief_text: 'brief' })).rejects.toThrow(/Failed to extract brief action items/);
  });

  it('preserves the original failure cause in the thrown error message instead of discarding it (PR #1362 review — Cursor Bugbot)', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized', text: async () => '{"error":"Invalid API key"}' } as unknown as Response);

    await expect(service.extractBriefActionItems(req, { brief_text: 'brief' })).rejects.toThrow(/401 Unauthorized.*Invalid API key/);
  });

  it('fails cleanly on a 2xx that is not JSON, naming the proxy and redacting the body (#4500)', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => '<html>gateway page echoing Bearer test-key</html>',
    } as unknown as Response);

    const error: Error = await service.extractBriefActionItems(req, { brief_text: 'brief' }).then(
      () => {
        throw new Error('expected a refusal');
      },
      (e: unknown) => e as Error
    );

    expect(error.message).toMatch(/AI proxy returned a response that is not a JSON object \(200\): <html>gateway page echoing Bearer \[redacted\]<\/html>/);
    expect(error.message).not.toContain('test-key');
    expect(error.message).not.toMatch(/Unexpected token|is not valid JSON/);
  });

  it('bounds the fetch with an AbortSignal timeout, not an unbounded request', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [] })));

    await service.extractBriefActionItems(req, { brief_text: 'brief' });

    const [, options] = fetchMock.mock.calls[0];
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('uses the tighter EXTRACTION_TIMEOUT_MS, not the generous default TIMEOUT_MS used by the POST-driven generators', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: [] })));

    await service.extractBriefActionItems(req, { brief_text: 'brief' });

    // Asserts against the real constant (the mock factory imports it directly — see the
    // vi.mock('@lfx-one/shared/constants', ...) comment above), not a value duplicated in this
    // file, so this can't pass while silently testing a stale bound.
    expect(timeoutSpy).toHaveBeenCalledWith(AI_REQUEST_CONFIG.EXTRACTION_TIMEOUT_MS);
  });

  it('sanity: EXTRACTION_TIMEOUT_MS is actually tighter than TIMEOUT_MS, not just differently named', () => {
    // The two tests above verify the right constant reaches the right call site, but since the
    // mock IS the real constant (not a duplicated value), they'd both stay green even if someone
    // misconfigured EXTRACTION_TIMEOUT_MS to be >= TIMEOUT_MS — the split would be pointless but
    // "correctly" wired. This is the one invariant worth checking independently of the mock.
    expect(AI_REQUEST_CONFIG.EXTRACTION_TIMEOUT_MS).toBeLessThan(AI_REQUEST_CONFIG.TIMEOUT_MS);
  });

  it('does not log at ERROR on failure — the only caller (WeeklyBriefService) always degrades and logs WARN itself', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, statusText: 'Internal Server Error', text: async () => 'boom' } as unknown as Response);

    await expect(service.extractBriefActionItems(req, { brief_text: 'brief' })).rejects.toThrow();

    expect(logger.error).not.toHaveBeenCalled();
  });

  it('throws when the response body is not a valid items array', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ items: 'not an array' })));

    await expect(service.extractBriefActionItems(req, { brief_text: 'brief' })).rejects.toThrow(/Failed to extract brief action items/);
  });
});

describe('AiService.generateMeetingAgenda', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: AiService;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new AiService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('gets the generous default timeout, not the tight extraction bound (LFXV2-3043)', async () => {
    const { MeetingType } = await import('@lfx-one/shared/enums');
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ agenda: 'agenda text', duration: 30 })));

    await service.generateMeetingAgenda(req, { meetingType: MeetingType.MAINTAINERS, title: 'Sanity check', projectName: 'Debug Project' });

    expect(timeoutSpy).toHaveBeenCalledWith(AI_REQUEST_CONFIG.TIMEOUT_MS);
  });

  // The caller-facing message is deliberately generic, so `cause` is the only thing carrying the
  // upstream detail. A future edit that drops the options bag would keep this suite green without
  // this assertion, and the real failure would vanish from every handler that inspects the cause.
  it('keeps the upstream failure reachable through error.cause', async () => {
    const { MeetingType } = await import('@lfx-one/shared/enums');
    fetchMock.mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized', text: async () => '{"error":"Invalid API key"}' } as unknown as Response);

    const failure = await service
      .generateMeetingAgenda(req, { meetingType: MeetingType.MAINTAINERS, title: 'Sanity check', projectName: 'Debug Project' })
      .then(() => null)
      .catch((error: Error) => error);

    expect(failure?.message).toBe('Failed to generate meeting agenda');
    expect((failure?.cause as Error | undefined)?.message).toMatch(/401 Unauthorized.*Invalid API key/);
  });

  // GH-1464: the helper is reachable before Details & Access is filled in, so `buildPrompt` has to
  // omit each absent descriptor rather than emit an "undefined" clause the model would read as text.
  describe('prompt shape with partial descriptors', () => {
    async function promptFor(request: Parameters<AiService['generateMeetingAgenda']>[1]): Promise<string> {
      fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ agenda: 'agenda text', duration: 30 })));

      await service.generateMeetingAgenda(req, request);

      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      return body.messages.find((message: { role: string }) => message.role === 'user').content;
    }

    it('omits the title and project clauses when only a goal is supplied', async () => {
      const prompt = await promptFor({ context: 'Plan the Q3 release' });

      expect(prompt).toContain('Additional context: Plan the Q3 release');
      expect(prompt).not.toContain('titled');
      // The project clause reads `for the <name> project` — the type fallback also says "project".
      expect(prompt).not.toContain('for the ');
      expect(prompt).not.toContain('undefined');
    });

    it('omits the context clause when only a title is supplied', async () => {
      const prompt = await promptFor({ title: 'TAC Monthly' });

      expect(prompt).toContain('titled "TAC Monthly"');
      expect(prompt).not.toContain('Additional context');
      expect(prompt).not.toContain('undefined');
    });

    it('describes a project team meeting when no meeting type is chosen', async () => {
      const prompt = await promptFor({ title: 'TAC Monthly' });

      expect(prompt).toContain('for a project team meeting');
    });

    it('states the character cap in both the prompt and the response schema', async () => {
      const prompt = await promptFor({ title: 'TAC Monthly', maxCharacters: 1200 });
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);

      expect(prompt).toContain('must not exceed 1200 characters');
      expect(body.response_format.json_schema.schema.properties.agenda.description).toContain('1200 characters');
    });

    // The prompt used to read the raw request while the schema and the outbound clamp read the resolved
    // cap, so the three could disagree — the model was told "-5 characters" while the schema advertised
    // something else. Both non-positive and absent caps resolve to the default, matching the policy
    // `resolveAgendaMaxCharacters` states at the HTTP boundary.
    it.each([
      ['no cap', undefined],
      ['a zero cap', 0],
      ['a negative cap', -5],
    ])('resolves %s to the default in both the prompt and the schema', async (_label, maxCharacters) => {
      const { MEETING_AGENDA_MAX_LENGTH } = await import('@lfx-one/shared/constants');
      const prompt = await promptFor({ title: 'TAC Monthly', maxCharacters });
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);

      expect(prompt).toContain(`must not exceed ${MEETING_AGENDA_MAX_LENGTH} characters`);
      expect(body.response_format.json_schema.schema.properties.agenda.description).toContain(`${MEETING_AGENDA_MAX_LENGTH} characters`);
    });
  });

  // The schema description's cap and the prompt's cap are both hints the model can ignore. The composer
  // writes the returned agenda into a control carrying `Validators.maxLength(MEETING_AGENDA_MAX_LENGTH)`
  // programmatically — past the textarea's native cap — so an over-cap agenda would leave the whole
  // form invalid and Save silently inert. Hence the clamp on the way out.
  describe('agenda length clamping', () => {
    it('clamps an over-cap agenda from the JSON path', async () => {
      fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ agenda: 'x'.repeat(1500), duration: 30 })));

      const result = await service.generateMeetingAgenda(req, { title: 'TAC Monthly', maxCharacters: 1200 });

      expect(result.agenda).toHaveLength(1200);
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'generate_meeting_agenda',
        expect.stringContaining('truncating'),
        expect.objectContaining({ source: 'json' })
      );
    });

    it('clamps an over-cap agenda from the plain-text fallback path', async () => {
      fetchMock.mockResolvedValue(mockChatResponse('y'.repeat(1500)));

      const result = await service.generateMeetingAgenda(req, { title: 'TAC Monthly', maxCharacters: 1200 });

      expect(result.agenda).toHaveLength(1200);
      expect(logger.warning).toHaveBeenCalledWith(
        req,
        'generate_meeting_agenda',
        expect.stringContaining('truncating'),
        expect.objectContaining({ source: 'text_fallback' })
      );
    });

    it('leaves an agenda within the cap untouched and logs nothing', async () => {
      fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ agenda: 'Roll call', duration: 30 })));

      const result = await service.generateMeetingAgenda(req, { title: 'TAC Monthly', maxCharacters: 1200 });

      expect(result.agenda).toBe('Roll call');
      expect(logger.warning).not.toHaveBeenCalled();
    });

    it('falls back to MEETING_AGENDA_MAX_LENGTH when the caller supplies no cap', async () => {
      const { MEETING_AGENDA_MAX_LENGTH } = await import('@lfx-one/shared/constants');
      fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ agenda: 'z'.repeat(MEETING_AGENDA_MAX_LENGTH + 500), duration: 30 })));

      const result = await service.generateMeetingAgenda(req, { title: 'TAC Monthly' });

      expect(result.agenda).toHaveLength(MEETING_AGENDA_MAX_LENGTH);
    });
  });
});

describe('AiService.generateNewsletter', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: AiService;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new AiService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('gets its own NEWSLETTER_TIMEOUT_MS, not the generic default shared with agenda generation', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ subject: 'Subject', bodyHtml: '<p>Body</p>' })));

    await service.generateNewsletter(req, { rawContent: 'notes', contextType: 'project', contextName: 'Debug Project' });

    expect(timeoutSpy).toHaveBeenCalledWith(AI_REQUEST_CONFIG.NEWSLETTER_TIMEOUT_MS);
    expect(AI_REQUEST_CONFIG.NEWSLETTER_TIMEOUT_MS).toBeGreaterThan(AI_REQUEST_CONFIG.TIMEOUT_MS);
  });

  // Same reasoning as the agenda counterpart: the caller-facing message is deliberately generic, so
  // `cause` is the only thing carrying the upstream detail, and dropping the options bag would keep
  // this suite green without the assertion.
  it('keeps the upstream failure reachable through error.cause', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401, statusText: 'Unauthorized', text: async () => '{"error":"Invalid API key"}' } as unknown as Response);

    const failure = await service
      .generateNewsletter(req, { rawContent: 'notes', contextType: 'project', contextName: 'Debug Project' })
      .then(() => null)
      .catch((error: Error) => error);

    expect(failure?.message).toBe('Failed to generate newsletter');
    expect((failure?.cause as Error | undefined)?.message).toMatch(/401 Unauthorized.*Invalid API key/);
  });

  it('clamps an over-length subject, since the schema cannot carry the limit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockChatResponse(JSON.stringify({ subject: 'x'.repeat(250), bodyHtml: '<p>Hi</p>' }))));
    process.env['AI_PROXY_URL'] = 'https://ai-proxy.example.com';
    process.env['AI_API_KEY'] = 'test-key';

    const result = await new AiService().generateNewsletter(req, { rawContent: 'News', contextName: 'Example', contextType: 'project' } as never);

    expect(result.subject).toHaveLength(200);
  });
});

describe('AiService.reconcileAttendees (GH-1672 / PCC-1452 port)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: AiService;
  const originalEnv = { ...process.env };

  const candidates = [
    { candidate_id: 'c0', source: 'invitee' as const, first_name: 'Alice', last_name: 'Smith', email: 'alice@example.com' },
    { candidate_id: 'c1', source: 'committee_member' as const, first_name: 'Bob', last_name: 'Jones' },
  ];
  const attendees = [{ attendee_id: 'a0', zoom_user_name: 'Alice S' }];

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new AiService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('returns the matches on a well-formed response', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ matches: [{ attendee_id: 'a0', matched_candidate_id: 'c0', confidence: 'high' }] })));

    const result = await service.reconcileAttendees(req, { attendees, candidates });

    expect(result.matches).toEqual([{ attendee_id: 'a0', matched_candidate_id: 'c0', confidence: 'high' }]);
  });

  it('rejects a matched_candidate_id that does not resolve against the request candidates (hallucination guard)', async () => {
    fetchMock.mockResolvedValue(
      mockChatResponse(JSON.stringify({ matches: [{ attendee_id: 'a0', matched_candidate_id: 'does-not-exist', confidence: 'high' }] }))
    );

    const result = await service.reconcileAttendees(req, { attendees, candidates });

    // Note: this method only nulls the unresolvable candidate_id — it does not itself downgrade
    // confidence. The caller (AttendanceReconciliationService.matchWithAi) is what treats a
    // resolved-confidence + null-candidate combination as 'none' before ever considering auto-apply.
    expect(result.matches).toEqual([{ attendee_id: 'a0', matched_candidate_id: null, confidence: 'high' }]);
  });

  it('defaults an attendee_id omitted from the response to confidence none instead of dropping it', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ matches: [] })));

    const result = await service.reconcileAttendees(req, { attendees, candidates });

    expect(result.matches).toEqual([{ attendee_id: 'a0', matched_candidate_id: null, confidence: 'none' }]);
  });

  it('normalizes an invalid confidence value to none rather than trusting the model', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ matches: [{ attendee_id: 'a0', matched_candidate_id: 'c0', confidence: 'certain' }] })));

    const result = await service.reconcileAttendees(req, { attendees, candidates });

    expect(result.matches).toEqual([{ attendee_id: 'a0', matched_candidate_id: 'c0', confidence: 'none' }]);
  });

  it('throws on a response with no choices', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, statusText: 'OK', text: async () => JSON.stringify({ choices: [] }) } as unknown as Response);

    await expect(service.reconcileAttendees(req, { attendees, candidates })).rejects.toThrow(/Failed to reconcile attendees/);
  });

  it('throws on empty response content', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(''));

    await expect(service.reconcileAttendees(req, { attendees, candidates })).rejects.toThrow(/Failed to reconcile attendees/);
  });

  it('throws on malformed JSON content', async () => {
    fetchMock.mockResolvedValue(mockChatResponse('not json'));

    await expect(service.reconcileAttendees(req, { attendees, candidates })).rejects.toThrow(/Failed to reconcile attendees/);
  });

  it('throws when matches is not an array', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ matches: 'not an array' })));

    await expect(service.reconcileAttendees(req, { attendees, candidates })).rejects.toThrow(/Failed to reconcile attendees/);
  });

  it('falls back to "unknown" in the prompt when zoom_user_name is falsy', async () => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify({ matches: [] })));

    await service.reconcileAttendees(req, { attendees: [{ attendee_id: 'a1', zoom_user_name: '' }], candidates });

    const [, options] = fetchMock.mock.calls[0];
    const body = JSON.parse(options.body);
    expect(body.messages[1].content).toContain('zoom_display_name: "unknown"');
  });
});

// Parity with the campaign brief path (#3996). `makeAiRequest` posts to the same LiteLLM proxy as
// campaign-proxy.service.ts's aiChat/aiChatStream and had none of the three guards that path
// gained: the error-body read could throw over the status it was reporting, the body was carried
// uncapped, and the key was not stripped. These exercise all three through a production caller —
// extractBriefActionItems — rather than calling the helper with a hand-built input, because what
// is being proved is that the production call site passes the key and goes through the helper at
// all.
describe('AiService error bodies from the AI proxy (#3996 parity)', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: AiService;
  const originalEnv = { ...process.env };
  const apiKey = 'sk-live-abc123';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: apiKey };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new AiService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('strips AI_API_KEY from an error body the proxy echoed back', async () => {
    // A proxy is free to quote the request it rejected, Authorization header and all.
    fetchMock.mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      text: async () => `{"error":"bad key","request":{"Authorization":"Bearer ${apiKey}"}}`,
    } as unknown as Response);

    const err = await service.extractBriefActionItems(req, { brief_text: 'brief' }).catch((e: Error) => e);

    // The message is what reaches logger.warning in WeeklyBriefService — a log line is exactly
    // where the standing rule says the key must never appear.
    expect((err as Error).message).not.toContain(apiKey);
    expect((err as Error).message).toContain('[redacted]');
    expect((err as Error).message).toContain('401 Unauthorized');
  });

  it('bounds an oversized error body instead of putting a whole HTML page in one log line', async () => {
    const page = 'x'.repeat(AI_ERROR_DETAIL_LIMIT + 2_000);
    fetchMock.mockResolvedValue({ ok: false, status: 502, statusText: 'Bad Gateway', text: async () => page } as unknown as Response);

    const err = await service.extractBriefActionItems(req, { brief_text: 'brief' }).catch((e: Error) => e);

    expect((err as Error).message).toContain(`[truncated, ${page.length} chars]`);
    expect((err as Error).message.length).toBeLessThan(page.length);
  });

  it('still reports the status when reading the error body itself fails', async () => {
    // A torn connection on the error body previously threw over the top of the real failure,
    // leaving the status — the one thing worth knowing — nowhere.
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      text: async () => {
        throw new Error('socket hang up');
      },
    } as unknown as Response);

    const err = await service.extractBriefActionItems(req, { brief_text: 'brief' }).catch((e: Error) => e);

    expect((err as Error).message).toContain('503 Service Unavailable');
    expect((err as Error).message).not.toContain('socket hang up');
  });
});

// The guard end to end: the model comes from `AI_MODEL` at runtime, so each case re-imports the
// service after `vi.resetModules()` — the helper memoizes the model per process, and a fresh
// module registry is a fresh process as far as that memo is concerned.
describe('AiService request body per model family (#4460)', () => {
  const originalEnv = { ...process.env };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    fetchMock = vi.fn().mockResolvedValue(mockChatResponse(JSON.stringify({ items: [] })));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  async function sentBody(model: string | undefined): Promise<Record<string, unknown>> {
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    if (model === undefined) delete process.env['AI_MODEL'];
    else process.env['AI_MODEL'] = model;
    const { AiService: FreshAiService } = await import('./ai.service');
    await new FreshAiService().extractBriefActionItems(req, { brief_text: 'The committee met.' });
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  }

  it.each(['claude-sonnet-4-5', 'claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5'])('%s gets temperature', async (model) => {
    const body = await sentBody(model);
    expect(body['model']).toBe(model);
    expect(body['temperature']).toBe(AI_REQUEST_CONFIG.TEMPERATURE);
    expect(body).not.toHaveProperty('top_p');
  });

  it.each(['claude-opus-4-7', 'claude-opus-4-8', 'claude-sonnet-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5', 'amazon-nova-pro'])(
    '%s gets no sampling parameter',
    async (model) => {
      const body = await sentBody(model);
      expect(body['model']).toBe(model);
      expect(body).not.toHaveProperty('temperature');
      expect(body).not.toHaveProperty('top_p');
    }
  );

  it('falls back to the AI_MODEL constant when the env var is unset', async () => {
    // This file mocks the constant to `mock-model`, a name the table does not know — so the
    // fallback is visible and, by the same rule, is sent no temperature.
    const body = await sentBody(undefined);
    expect(body['model']).toBe('mock-model');
    expect(body).not.toHaveProperty('temperature');
  });
});

describe('AiService.extractBriefStatus (#7927)', () => {
  const originalEnv = { ...process.env };
  const req = {} as Parameters<AiService['extractBriefStatus']>[0];
  let fetchMock: ReturnType<typeof vi.fn>;
  let service: AiService;
  const respond = (content: unknown): void => {
    fetchMock.mockResolvedValue(mockChatResponse(JSON.stringify(content)));
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    service = new AiService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  it('returns the status, risk count and a clamped headline', async () => {
    respond({ status: 'at_risk', risk_count: 2, decision_count: -1, headline: 'x'.repeat(400) });

    const line = await service.extractBriefStatus(req, { brief_text: 'brief' });

    expect(line).toMatchObject({ status: 'at_risk', risk_count: 2, decision_count: 0 });
    expect(line.headline).toHaveLength(160);
  });

  it('throws on an unknown status or an empty headline, so no line is shown', async () => {
    for (const content of [
      { status: 'fine', risk_count: 0, headline: 'ok' },
      { status: 'on_track', risk_count: 0, headline: '  ' },
    ]) {
      respond(content);
      await expect(service.extractBriefStatus(req, { brief_text: 'brief' })).rejects.toThrow();
    }
  });
});

// The AI proxy serves these schemas through Bedrock, which answers 400 to the whole request over one
// unsupported keyword. Limits belong in `description` and in the parsing code instead.
describe('AiService structured-output schemas', () => {
  const UNSUPPORTED = [
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
    'minLength',
    'maxLength',
    'pattern',
    'minItems',
    'maxItems',
    'uniqueItems',
    'minProperties',
    'maxProperties',
    'oneOf',
    'not',
  ];
  const calls: [string, (service: AiService) => Promise<unknown>][] = [
    ['generateMeetingAgenda', (service) => service.generateMeetingAgenda(req, { title: 'Sync' } as never)],
    ['generateNewsletter', (service) => service.generateNewsletter(req, { rawContent: 'News', contextName: 'Example', contextType: 'project' } as never)],
    ['extractBriefActionItems', (service) => service.extractBriefActionItems(req, { brief_text: 'A brief.' })],
    ['reconcileAttendees', (service) => service.reconcileAttendees(req, { attendees: [], candidates: [] } as never)],
    ['extractBriefStatus', (service) => service.extractBriefStatus(req, { brief_text: 'A brief.' })],
  ];
  const originalEnv = { ...process.env };

  function unsupported(node: unknown, path: string): string[] {
    if (!node || typeof node !== 'object') return [];
    const schema = node as Record<string, unknown>;
    const found = UNSUPPORTED.filter((keyword) => keyword in schema).map((keyword) => `${path}.${keyword}`);
    if (schema['type'] === 'object' && schema['additionalProperties'] !== false) found.push(`${path}.additionalProperties`);
    // The keys of `properties` are field names, not keywords.
    const properties = Object.entries((schema['properties'] ?? {}) as Record<string, unknown>).flatMap(([name, child]) =>
      unsupported(child, `${path}.${name}`)
    );
    const branches = ['anyOf', 'allOf'].flatMap((key) => ((schema[key] ?? []) as unknown[]).flatMap((child) => unsupported(child, `${path}.${key}`)));
    return [...found, ...properties, ...branches, ...unsupported(schema['items'], `${path}[]`)];
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  it('covers every json_schema request in the service', () => {
    const source = readFileSync(new URL('./ai.service.ts', import.meta.url), 'utf8');
    expect(source.match(/type: 'json_schema'/g)).toHaveLength(calls.length);
  });

  it.each(calls)('%s sends no unsupported keyword', async (_name, call) => {
    process.env = { ...originalEnv, AI_PROXY_URL: 'https://ai-proxy.example.com', AI_API_KEY: 'test-key' };
    const fetchMock = vi.fn().mockResolvedValue(mockChatResponse('{}'));
    vi.stubGlobal('fetch', fetchMock);

    // Only the request matters here: the empty answer makes most methods throw.
    await call(new AiService()).catch(() => undefined);

    const { schema } = JSON.parse(fetchMock.mock.calls[0][1].body).response_format.json_schema;
    expect(unsupported(schema, '$')).toEqual([]);
  });
});
