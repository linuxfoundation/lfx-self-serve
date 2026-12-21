// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Same shape as campaign-service.service.spec.ts: the `@lfx-one/shared/*` alias is not wired into
// this app's vitest config, so runtime collaborators are mocked.
const { logger } = vi.hoisted(() => ({
  logger: { warning: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn(), success: vi.fn(), startOperation: vi.fn(() => 0) },
}));

vi.mock('./logger.service', () => ({ logger }));
// The brief's keyword history read (#6559). Empty by default, so every stream test keeps the prompt it had.
const { getKeywordHistoryForSeries } = vi.hoisted(() => ({ getKeywordHistoryForSeries: vi.fn(async () => [] as unknown[]) }));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getKeywordHistoryForSeries = getKeywordHistoryForSeries;
  },
}));
vi.mock('./linkedin-ads.service', () => ({ executeLinkedInCampaignCreation: vi.fn(), resolveGeoTargets: vi.fn() }));
vi.mock('./meta-ads.service', () => ({ executeMetaCampaignCreation: vi.fn(), updateMetaCampaignStatus: vi.fn() }));
vi.mock('./reddit-ads.service', () => ({ executeRedditCampaignCreation: vi.fn(), updateRedditCampaignStatus: vi.fn() }));
// The Google Ads client only: `enums` stay real so the legacy creators' payloads carry the SDK's values.
const { gadsCampaignsCreate } = vi.hoisted(() => ({ gadsCampaignsCreate: vi.fn() }));
vi.mock('google-ads-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('google-ads-api')>();
  const customer = {
    campaignBudgets: { create: vi.fn(async () => ({ results: [{ resource_name: 'customers/1/campaignBudgets/2' }] })) },
    campaigns: { create: gadsCampaignsCreate },
  };
  class GoogleAdsApi {
    public Customer(): typeof customer {
      return customer;
    }
  }
  return { ...actual, GoogleAdsApi };
});
vi.mock('../helpers/url-validation', () => ({
  validateScrapeUrl: vi.fn(async (u: string) => u),
  // The scrape is not what these tests are about; return empty markup so the stream moves
  // straight on to the copy stage. The `{ html, ok, status }` shape is load-bearing — the caller
  // checks `ok` and aborts the whole stream on a falsy value, which would make every assertion
  // below pass for the wrong reason.
  // `finalUrl` included: without it `pageUrl` stayed undefined in every test and both call
  // sites fell through to `body.url`, so the redirect behavior was unexercised.
  fetchSafeUrl: vi.fn(async (url: string) => ({ html: '<html><body></body></html>', ok: true, status: 200, finalUrl: url })),
}));

import {
  CAMPAIGN_DELIVERY_TYPES,
  GENERATED_GOOGLE_COPY_WIDTHS,
  GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES,
  GOOGLE_ADS_MAX_FINAL_URL_BYTES,
  GOOGLE_BRIEF_CALLOUT_COUNT,
  GOOGLE_COPY_RULE_REWRITE_ATTEMPTS,
  MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH,
  MAX_NEGATIVE_KEYWORDS_PER_REQUEST,
  META_CHAR_LIMITS,
} from '@lfx-one/shared/constants';
import type { Request } from 'express';
import { enums } from 'google-ads-api';

import { fetchSafeUrl } from '../helpers/url-validation';
import {
  buildCampaignName,
  buildFinalUrl,
  CampaignProxyService,
  ensureShortGoogleDescription,
  extractableHtml,
  filterGeneratedKeywords,
  truncateAdCopy,
} from './campaign-proxy.service';
import { googleDescriptionLengthPrompt, googleSearchEventCopyJobsPrompt } from '@lfx-one/shared/utils/campaign-google-copy-jobs.utils';

const req = {} as unknown as Request;

/**
 * Derived from the same constant the service interpolates, so adding a delivery type updates this
 * expectation with the code instead of failing on a hand-written list — a second literal here
 * would be the drift this message was just changed to prevent.
 *
 * Asserted by EQUALITY rather than `.includes('deliveryType')`: the substring is satisfied by the
 * word alone, so it passed whether the list rendered correctly, empty, or as `[object Object]` —
 * it could not fail for the thing under test.
 *
 * Built through a `Set` to mirror production's exact transform, not just its output. The two are
 * byte-identical while the ids are unique, so this is defensive: were the constant ever to gain a
 * duplicate id, deriving from the raw array would let this test pass while production — which
 * spreads a Set — rendered something different.
 */
const expectedUnsupportedMessage = `Unsupported deliveryType. Supported: ${[...new Set(CAMPAIGN_DELIVERY_TYPES.map((d) => d.id))].join(', ')}.`;

/**
 * The email brief must not generate ad copy — and `platforms` being absent CANNOT carry that,
 * because the generator reads an absent list as the paid default `['google-ads']`.
 *
 * These tests exist because the client-side half of LFXV2-3201 looked complete while the server
 * silently undid it: omitting `platforms` produced Google RSA copy and a keyword list anyway.
 * They assert on which AI calls are made, which is the only place that defect is visible.
 */
describe('CampaignProxyService email delivery type', () => {
  let service: CampaignProxyService;
  /** System prompts of every AI call the stream made, in order. */
  let aiCalls: string[];
  /** User prompts of every AI call the stream made, in order. */
  let aiUserPrompts: string[];

  /** Drain an SSE generator into a plain array so it can be asserted on. */
  async function drain(gen: AsyncGenerator<{ type: string; data: unknown }>): Promise<{ type: string; data: unknown }[]> {
    const events: { type: string; data: unknown }[] = [];
    for await (const e of gen) events.push(e);
    return events;
  }

  // Captured so `afterEach` can put it back, matching `ai.service.spec.ts`.
  //
  // Hygiene rather than a live bug fix, and worth being precise about which: a review round said
  // the two AI vars below contaminate later specs because `vitest.config.ts` enables neither
  // `unstubGlobals` nor `unstubEnvs`. That part is true, but the config ALSO sets no isolation
  // override, so Vitest's default `isolate: true` gives each FILE a fresh environment — I probed
  // it with a throwaway spec asserting `AI_PROXY_URL` was unset, and it passed with this teardown
  // removed. So nothing leaks across files today.
  //
  // Kept anyway: the guarantee is a default, not a decision this file made, and turning isolation
  // off for speed is an ordinary thing to do later. Restoring what you stub costs nothing and
  // stops that change from quietly breaking a missing-AI-configuration test elsewhere.
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  beforeEach(() => {
    aiCalls = [];
    aiUserPrompts = [];
    process.env['AI_PROXY_URL'] = 'https://ai.example.test/v1/chat';
    process.env['AI_API_KEY'] = 'test-key';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: { body?: string }) => {
        const parsed = JSON.parse(init?.body ?? '{}') as { messages?: { role: string; content: string }[] };
        aiCalls.push(parsed.messages?.find((m) => m.role === 'system')?.content ?? '');
        // The USER message too, in its own list. `aiCalls` records only system prompts, so a
        // platform label restored in a user prompt — where the keyword instruction actually lives
        // — was invisible to every test here: reverting one to "Google Search keywords" left all
        // 1880 specs green. Kept separate rather than pushed into `aiCalls` so the existing
        // `generatedKeywords`/`generatedAdCopy` helpers keep matching only system prompts.
        aiUserPrompts.push(parsed.messages?.find((m) => m.role === 'user')?.content ?? '');
        // Valid JSON for every stage, so nothing fails for a reason unrelated to the test.
        //
        // `body` must be a real readable stream, not null: the copy stage uses `aiChatStream`,
        // which reads `response.body`. A null body throws inside the try and the stream yields an
        // 'error' event — which still counts the AI call for our purposes, but leaves the paid
        // contrast test unable to distinguish "call made" from "stage reached and failed".
        const sse = 'data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: [DONE]\n\n';
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: '{}' } }] }),
          body: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(sse));
              controller.close();
            },
          }),
        };
      })
    );

    service = new CampaignProxyService();
  });

  /** Did any AI call carry the ad-copy platform specifications? */
  function generatedAdCopy(): boolean {
    return aiCalls.some((p) => p.includes('PLATFORM SPECIFICATIONS'));
  }

  /**
   * Did any AI call use the keyword-strategist prompt?
   *
   * Matches on `keyword strategist` rather than the full sentence. The prompt named only Google
   * Ads until Microsoft was wired onto the same stage, and rewording it silently unhooked this
   * helper: `includes('Google Ads keyword strategist')` went false for every call, so four tests
   * asserting the keyword stage RAN began asserting it had not — a rename read as a behavior
   * change. The shorter substring survives naming the platforms without matching an unrelated
   * prompt, since no other system prompt in this file mentions keywords.
   */
  function generatedKeywords(): boolean {
    return aiCalls.some((p) => p.includes('keyword strategist'));
  }

  /**
   * `/brief/generate` has a SECOND refinement mode — `refineFeedback` + `previousCopy` — which is
   * another door onto the same refusal. Left open it skipped the scrape (because `isRefinement`)
   * and every generator (because `isEmail`) and then emitted `done`: a successful no-op, worse
   * than an error because the caller is told the work happened.
   */
  it('refuses an email REFINEMENT sent through the generate stream', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        {
          url: 'https://events.example.com/kubecon-eu-2026',
          deliveryType: 'email',
          refineFeedback: 'shorter subject',
          previousCopy: { subject: 'Join us' },
        },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events.some((e) => e.type === 'error')).toBe(true);
    // NOT a quiet `done`: the whole point is that the caller is not told the refinement happened.
    expect(events.some((e) => e.type === 'done')).toBe(false);
    expect(generatedAdCopy()).toBe(false);
  });

  // #7041: the token the Plan tab holds is used as sent, never looked up again by the scraped name.
  it('uses the HubSpot token the request carries instead of looking the event up', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2027', platforms: ['google-ads'], hsUtm: 'KubeCon-EU-2027' },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events).toContainEqual({ type: 'status', data: 'Using the HubSpot campaign you picked...' });
    // Not echoed back either: the Plan tab may have matched another edition's token to the scraped dates meanwhile.
    expect(events.some((e) => e.type === 'hubspot_utm')).toBe(false);
    expect(events.some((e) => e.type === 'status' && e.data === 'Looking up HubSpot campaign...')).toBe(false);
  });

  // #7041: a page with no registration link (registration not open yet) gets the page itself, and the log says so.
  it('uses the event page as the registration URL when the page gives none', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-na-2027/', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect((events.find((e) => e.type === 'event')?.data as { registrationUrl?: string } | undefined)?.registrationUrl).toBe(
      'https://events.example.com/kubecon-na-2027/'
    );
    expect(events.some((e) => e.type === 'status' && String(e.data).startsWith('No registration link was found on the event page'))).toBe(true);
  });

  /**
   * LFXV2-3312. Microsoft became SELECTABLE in the Plan tab when `disabled: true` was dropped from
   * the shared constant, and the Plan tab sends `selectedPlatforms` straight to this stream — so a
   * `SUPPORTED_PLATFORMS` that omits it makes the very first step of a Microsoft campaign fail
   * with "Unsupported platforms". The channel would be offered and unusable.
   *
   * Asserted as a REACHED-done rather than only an absent error: an early refusal also emits no
   * ad copy, so "no error" alone would pass against the bug this pins.
   */
  it('accepts microsoft-ads for brief generation, which the Plan tab can now select', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['microsoft-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events.some((e) => e.type === 'error')).toBe(false);
    expect(events.some((e) => e.type === 'done')).toBe(true);
    // Microsoft contributes no copy KEY of its own — its dispatcher auto-composes the ad upstream —
    // but the keyword generator must still run, because keywords are the one brief-derived input
    // `microsoftConfig` consumes, and a campaign without them can never serve.
    expect(generatedKeywords()).toBe(true);
    // And that the prompt NAMES Microsoft. `generatedKeywords()` deliberately matches only
    // `keyword strategist` so a rewording cannot unhook it (see its doc above) — but that
    // looseness means it also passes against the old Google-only prompt. Without this line,
    // reverting KEYWORD_SYSTEM_PROMPT to "for Google Ads" would leave every test green while
    // the model was told to write keywords for the wrong platform.
    expect(aiCalls.some((p) => p.includes('Google Ads and Microsoft Advertising'))).toBe(true);
  });

  /**
   * A Microsoft-ONLY brief contributes no ad-copy keys, so the copy stage is SKIPPED rather than
   * called with an empty schema. This is not a tidiness fix: that stage `return`s the whole stream
   * on failure, so a pointless call failing would abort before the keyword stage — the one stage
   * Microsoft actually needs — and dead-end the first step of the channel.
   */
  it('skips the ad-copy stage for a Microsoft-only brief but still generates keywords', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['microsoft-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(generatedAdCopy()).toBe(false);
    expect(generatedKeywords()).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'error')).toBe(false);
    // Still emits `copy_structured`, with an empty object. Without it the client leaves
    // `structuredCopy` null and `submitRefine` returns silently at its own guard — Refine would
    // do nothing for a Microsoft-only brief, with no message explaining why.
    expect(events.find((e) => e.type === 'copy_structured')?.data).toEqual({});
  });

  /** Microsoft alongside a copy-contributing platform must still generate that platform's copy. */
  it('still generates ad copy when Microsoft is selected with a copy-contributing platform', async () => {
    await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['microsoft-ads', 'meta-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(generatedAdCopy()).toBe(true);
  });

  it('skips the copy stage on REFINE for a Microsoft-only brief and still regenerates keywords', async () => {
    const events = await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: {}, currentKeywords: [], feedback: 'more technical', platforms: ['microsoft-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(generatedAdCopy()).toBe(false);
    expect(generatedKeywords()).toBe(true);
    expect(events.some((e) => e.type === 'error')).toBe(false);
  });

  /**
   * The keyword instruction lives in the USER prompt, not the system one, so pinning only the
   * system message left the platform label unguarded: reverting a user prompt to "Google Search
   * keywords" kept all 1880 specs green while restoring exactly the conflicting guidance this
   * change removed — a system message naming both platforms beside a user message naming one.
   *
   * Asserted on BOTH paths because there are three such prompts and they drift independently:
   * `buildKeywordPrompt` has an event branch and a training/certification branch, and
   * `buildRefineKeywordPrompt` is a third.
   */
  it('asks for platform-neutral keywords on a Microsoft-only generate', async () => {
    await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['microsoft-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const keywordPrompt = aiUserPrompts.find((p) => p.includes('keywords'));
    expect(keywordPrompt).toBeDefined();
    // Positive AND negative: the positive alone would pass on a prompt that named both.
    expect(keywordPrompt).toContain('paid search keywords');
    expect(keywordPrompt).not.toMatch(/Google Search keywords/i);
  });

  /**
   * The education branch of `buildKeywordPrompt`, selected by `programType === 'education'`. It is
   * a THIRD prompt and drifts independently — reverting it alone left the two tests above green,
   * which is why it gets its own case rather than being assumed covered by them.
   */
  it('asks for platform-neutral keywords on a Microsoft-only education generate', async () => {
    await drain(
      service.streamBrief(
        req,
        { url: 'https://training.example.com/cka', platforms: ['microsoft-ads'], programType: 'education' },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const keywordPrompt = aiUserPrompts.find((p) => p.includes('keywords'));
    expect(keywordPrompt).toBeDefined();
    // Confirms this is the education branch and not the event one, so a future edit that stops
    // selecting it cannot leave this test passing against the wrong prompt.
    expect(keywordPrompt).toContain('training/certification program');
    expect(keywordPrompt).toContain('paid search keywords');
    expect(keywordPrompt).not.toMatch(/Google Search keywords/i);
  });

  it('asks for platform-neutral keywords on a Microsoft-only refine', async () => {
    await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: {}, currentKeywords: [], feedback: 'more technical', platforms: ['microsoft-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const keywordPrompt = aiUserPrompts.find((p) => p.includes('keywords'));
    expect(keywordPrompt).toBeDefined();
    expect(keywordPrompt).toContain('paid search keywords');
    expect(keywordPrompt).not.toMatch(/Google Search keywords/i);
  });

  /**
   * X, selectable in the Plan tab behind `twitterCreateEnabled`, gets its tweets from the copy stage
   * (#7017) and needs no keywords: an X-only brief skips the keyword stage rather than paying for
   * the Google default.
   */
  it('accepts an X-only brief, generating its copy and skipping the keyword stage', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['twitter-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events.some((e) => e.type === 'error')).toBe(false);
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(generatedAdCopy()).toBe(true);
    expect(generatedKeywords()).toBe(false);
  });

  /** The contrast: a platform this service genuinely cannot serve is still refused by name. */
  it('still refuses a platform the brief generator does not know', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['tiktok-ads' as never] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const error = events.find((e) => e.type === 'error');
    expect(error).toBeDefined();
    expect(String(error?.data)).toContain('tiktok-ads');
    // The message enumerates the live set, so it names microsoft-ads as supported rather than
    // carrying a stale hand-written list.
    expect(String(error?.data)).toContain('microsoft-ads');
  });

  it('does not generate ad copy for an email brief, and still completes', async () => {
    const events = await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'email' }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(generatedAdCopy()).toBe(false);

    // The absence assertion alone is satisfied by an email brief that FAILS — remove 'email' from
    // the supported delivery types and the stream errors out early, generating no ad copy and
    // passing. So assert the stream reached `done` and emitted no `error`: the email path must be
    // usable, not merely quiet.
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'error')).toBe(false);
  });

  it('does not generate keywords for an email brief', async () => {
    await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'email' }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );
    expect(generatedKeywords()).toBe(false);
  });

  /**
   * The contrast that makes the two above meaningful. `platforms` is absent here too — the ONLY
   * difference is `deliveryType` — so this pins that absence still means the paid default and
   * that the email tests are not passing for some unrelated reason.
   */
  it('still generates ad copy and keywords when platforms is absent but the type is paid', async () => {
    await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026' }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );
    expect(generatedAdCopy()).toBe(true);
    expect(generatedKeywords()).toBe(true);
  });

  /**
   * The dangerous direction of a bad value: a typo falls through `=== 'email'` as paid marketing,
   * so a request that MEANT to suppress ad generation would cause it instead. Rejected rather
   * than defaulted, matching how the adjacent `platforms` and `programType` fields behave.
   */
  it('rejects an unrecognised deliveryType instead of treating it as paid', async () => {
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'emial' as 'email' },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.some((e) => e.type === 'error' && String(e.data) === expectedUnsupportedMessage)).toBe(true);
    expect(generatedAdCopy()).toBe(false);
    expect(generatedKeywords()).toBe(false);
  });

  it('rejects an unrecognised deliveryType on refine', async () => {
    const events = await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: { google_search: {} }, currentKeywords: [], feedback: 'shorter', deliveryType: 'emial' as 'email' },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events.some((e) => e.type === 'error' && String(e.data) === expectedUnsupportedMessage)).toBe(true);
    expect(generatedAdCopy()).toBe(false);
  });

  /**
   * A caller CAN send `{deliveryType: 'email', platforms: ['linkedin-ads']}` — the types allow it
   * and this server does not own the client. The LinkedIn strategy branch keys on the platform
   * list alone, so without an explicit email check it would spend an AI call generating a
   * targeting strategy for a brief that has no ad channels.
   */
  it('does not generate a LinkedIn strategy for an email brief that names linkedin-ads', async () => {
    await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'email', platforms: ['linkedin-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );
    expect(aiCalls.some((p) => p.includes('LinkedIn Ads strategist'))).toBe(false);
    expect(generatedAdCopy()).toBe(false);
  });

  it('still generates a LinkedIn strategy for a paid brief naming linkedin-ads', async () => {
    await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['linkedin-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );
    expect(aiCalls.some((p) => p.includes('LinkedIn Ads strategist'))).toBe(true);
  });

  /**
   * Refine re-runs the ad-copy generator, which composes its prompt from per-platform sections
   * and ends with "Keys: <joined>". With no platforms that asks the model for an object with no
   * keys — a broken call, not a cheap one — so an email refine is refused rather than answered.
   */
  it('refuses to refine an email brief instead of issuing an empty ad-copy call', async () => {
    const events = await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: { subject: 'Join us' }, currentKeywords: [], feedback: 'shorter', deliveryType: 'email' },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events.some((e) => e.type === 'error')).toBe(true);
    expect(generatedAdCopy()).toBe(false);
  });

  it('still refines a paid brief', async () => {
    await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: { google_search: {} }, currentKeywords: [], feedback: 'punchier' },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );
    expect(generatedAdCopy()).toBe(true);
  });
  describe('newsletter delivery type', () => {
    it('writes the brief from the notes, keyed on brand and issue: no fetch, no model call', async () => {
      vi.mocked(fetchSafeUrl).mockClear();
      const events = await drain(
        service.streamBrief(
          req,
          {
            url: '',
            deliveryType: 'newsletter',
            newsletterBrand: ' OpenSSF ',
            newsletterIssue: 'November 2026',
            sourceText: '  Scorecard v5 released\nMember spotlight  ',
            referenceEmailIds: ['111', '222'],
          },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(vi.mocked(fetchSafeUrl)).not.toHaveBeenCalled();
      expect(aiCalls).toEqual([]);
      expect(events.find((e) => e.type === 'event')?.data).toMatchObject({
        name: 'OpenSSF Newsletter - November 2026',
        slug: 'openssf-newsletter-november-2026',
        sourceText: 'Scorecard v5 released\nMember spotlight',
        newsletterBrand: 'OpenSSF',
        newsletterIssue: 'November 2026',
        referenceEmailIds: ['111', '222'],
        registrationUrl: '',
      });
      expect(events.at(-1)?.type).toBe('done');
    });
  });

  describe('survey delivery type', () => {
    const surveyRequest = {
      url: 'https://surveys.example.com/r/cloud-native-2026',
      deliveryType: 'survey' as const,
      sourceText: '\n  2026 Cloud Native Survey\nTwelve questions, closes 30 November.',
      targetAudience: ' platform engineers ',
    };

    it('writes the brief from the pasted document: no fetch, no model call', async () => {
      vi.mocked(fetchSafeUrl).mockClear();
      const events = await drain(service.streamBrief(req, surveyRequest, new AbortController().signal) as AsyncGenerator<{ type: string; data: unknown }>);

      expect(vi.mocked(fetchSafeUrl)).not.toHaveBeenCalled();
      expect(aiCalls).toEqual([]);
      const details = events.find((e) => e.type === 'event')?.data as Record<string, unknown>;
      // The first non-empty line names it; the promoted URL is the button destination and slug.
      expect(details).toMatchObject({
        sourceText: '2026 Cloud Native Survey\nTwelve questions, closes 30 November.',
        name: '2026 Cloud Native Survey',
        slug: 'cloud-native-2026',
        registrationUrl: 'https://surveys.example.com/r/cloud-native-2026',
        audience: 'platform engineers',
      });
      expect(events.at(-1)?.type).toBe('done');
    });

    it('names a Google Form after its title, not after the `viewform` every form ends in', async () => {
      const events = await drain(
        service.streamBrief(
          req,
          { ...surveyRequest, url: 'https://docs.google.com/forms/d/e/1FAIpQ/viewform' },
          new AbortController().signal
        ) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );

      // Two forms in one project would otherwise share one brief, keyed on the slug.
      expect((events.find((e) => e.type === 'event')?.data as Record<string, unknown>)['slug']).toBe('2026-cloud-native-survey');
    });

    it('refuses a source over the limit instead of cutting it', async () => {
      const events = await drain(
        service.streamBrief(req, { ...surveyRequest, sourceText: 'x'.repeat(3001) }, new AbortController().signal) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );

      expect(events).toHaveLength(1);
      expect(events[0].type).toBe('error');
      expect(String(events[0].data)).toContain('3000-character limit');
    });

    it('refuses a survey with nothing pasted rather than inventing its facts', async () => {
      const events = await drain(
        service.streamBrief(req, { ...surveyRequest, sourceText: '   ' }, new AbortController().signal) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(events).toEqual([{ type: 'error', data: 'Paste the survey or report text to write the email from.' }]);
    });

    it('refuses to refine a survey brief, as it does an email one', async () => {
      const events = await drain(
        service.streamRefinedBrief(
          req,
          { currentCopy: {}, currentKeywords: [], feedback: 'shorter', deliveryType: 'survey' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(events).toEqual([{ type: 'error', data: 'Refining email copy is not supported yet.' }]);
      expect(aiCalls).toEqual([]);
    });
  });
});

/**
 * Isolated from the delivery-type block above deliberately.
 *
 * `createCampaign` starts a REAL job and polls it, so it outlives the test that started it and
 * would clobber that block's shared `fetch` stub — its `aiCalls` recorder came back empty for
 * four sibling tests when this lived there. Its own describe means its background work cannot
 * reach them.
 */
/**
 * The model is asked for bare JSON and usually obliges, but it wraps the payload in a ```json
 * fence often enough that this broke every email brief in local testing: `JSON.parse` rejects the
 * fence, extraction throws, and the catch downgrades it to "continuing with the URL only". The
 * stream then completes with a 200 and no `event` frame at all, so the UI has no event details to
 * show and the failure reads as a page the AI could not understand.
 *
 * `stripJsonFences` already existed and was already applied to the copy and keyword stages — the
 * defect was that extraction and the LinkedIn strategy stage never called it. So this pins the
 * omission, not the helper.
 */
describe('CampaignProxyService model JSON fences', () => {
  let service: CampaignProxyService;
  const originalEnv = { ...process.env };

  async function drain(gen: AsyncGenerator<{ type: string; data: unknown }>): Promise<{ type: string; data: unknown }[]> {
    const events: { type: string; data: unknown }[] = [];
    for await (const e of gen) events.push(e);
    return events;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  /** Stub every AI call to answer with `payload`, verbatim — fence and all. */
  function stubAiReturning(payload: string): void {
    process.env['AI_PROXY_URL'] = 'https://ai.example.test/v1/chat';
    process.env['AI_API_KEY'] = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ choices: [{ message: { content: payload } }] }),
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: [DONE]\n\n'));
            controller.close();
          },
        }),
      }))
    );
    service = new CampaignProxyService();
  }

  const details =
    '{"name":"KubeCon EU 2026","dates":"March 3-4, 2026","city":"Amsterdam","country_code":"NL","audience":"Developers","themes":[],"registration_url":"https://events.example.com/kubecon-eu-2026","speakers":[],"slug":"kubecon-eu-2026","format_notes":""}';

  it('extracts event details from a fenced response', async () => {
    stubAiReturning('```json\n' + details + '\n```');
    const events = await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'email' }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    const eventFrame = events.find((e) => e.type === 'event');
    // Asserting the frame AND its payload: before the fix no `event` frame was emitted at all,
    // and a frame carrying an empty name would be just as broken for the UI downstream.
    expect(eventFrame).toBeDefined();
    expect((eventFrame?.data as { name: string }).name).toBe('KubeCon EU 2026');
  });

  it('does not tell the model to null a registration URL that is not an anchor', async () => {
    // Registration is often driven from a scripted button, not an `<a href>`, and it is the one URL
    // not verified against the page's anchors. Under the shared anchor-only rule the model was told
    // to return null for exactly those pages, and the brief lost its primary call to action.
    stubAiReturning(details);
    await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'email' }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    const fetchMock = globalThis.fetch as unknown as { mock: { calls: [string, { body?: string }][] } };
    // Matched on the parsed HOST, not a string prefix (which also matches `ai.example.test.evil`).
    const isAiCall = (url: string): boolean => {
      try {
        return new URL(url).host === 'ai.example.test';
      } catch {
        return false;
      }
    };
    const prompts = fetchMock.mock.calls.filter(([url]) => isAiCall(String(url))).map(([, init]) => String(init?.body ?? ''));
    const extraction = prompts.find((body) => body.includes('registration_url'));

    expect(extraction, 'no extraction prompt was sent').toBeDefined();
    expect(extraction).toContain('For registration_url');
    expect(extraction, 'the anchor-only rule still covers every *_url').not.toContain('For every *_url field');
    // Still told not to fabricate it: registration is the one URL emitted WITHOUT anchor
    // verification, so a URL composed from the site's shape would ship as the primary CTA.
    // Whitespace-normalized: the prompt wraps lines, and the JSON body escapes the newlines.
    const registrationRule = (extraction?.slice(extraction.indexOf('For registration_url')) ?? '').replace(/(\\n|\s)+/g, ' ');
    expect(registrationRule, 'the anti-fabrication rule was dropped for the unverified field').toContain("never derive it from the site's URL pattern");
    expect(registrationRule, 'the model was pointed at script bodies it never receives').not.toMatch(/\bscript\b/);
  });

  it('still extracts details from an unfenced response', async () => {
    stubAiReturning(details);
    const events = await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', deliveryType: 'email' }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect((events.find((e) => e.type === 'event')?.data as { name: string }).name).toBe('KubeCon EU 2026');
  });
});

/**
 * The two Google ad extensions the brief now generates, and the gate they sit behind.
 *
 * Sitelinks are model-free — they come from the page's own hrefs through `verifyPageLink` — while
 * callouts are a model call, so the two fail in different ways and are asserted separately. Both
 * are guarded on a non-empty list rather than yielded unconditionally: an empty array is a value
 * the Implementation tab assigns, so yielding one would clear a list the operator is holding.
 */
describe('CampaignProxyService Google extensions', () => {
  let service: CampaignProxyService;
  const originalEnv = { ...process.env };

  async function drain(gen: AsyncGenerator<{ type: string; data: unknown }>): Promise<{ type: string; data: unknown }[]> {
    const events: { type: string; data: unknown }[] = [];
    for await (const e of gen) events.push(e);
    return events;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  const AGENDA_URL = 'https://events.example.com/agenda';
  const CFP_URL = 'https://events.example.com/cfp';
  const SPEAKERS_URL = 'https://events.example.com/speakers';

  /**
   * One payload answers every AI call in the stream, which is what makes this block short: the
   * extraction stage reads the event fields off it and the callout stage reads `callouts` off the
   * same object, since `shapeGoogleCallouts` accepts the wrapped form the model intermittently returns.
   *
   * The callout list is deliberately dirty — a case variant, surrounding spaces, a non-string, an
   * entry exactly at the rune cap and one a single rune past it — so the assertion pins the shaping
   * rather than a pass-through, and pins both sides of the cap.
   */
  const payload = JSON.stringify({
    name: 'KubeCon EU 2026',
    slug: 'kubecon-eu-2026',
    agenda_url: AGENDA_URL,
    speakers_url: SPEAKERS_URL,
    callouts: [
      'Free To Attend',
      'free to attend',
      '  Hands-On Labs  ',
      42,
      'B'.repeat(GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES),
      'A'.repeat(GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES + 1),
    ],
  });

  /**
   * Stub every AI call to answer with a payload, and the scrape to carry the hrefs that payload
   * names. Both are overridable so a test can hand the generator its own event fields and its own
   * page without rewriting the stub.
   *
   * `scrape: false` queues no page at all, for the refinement mode that never fetches one.
   * `failCallouts: true` fails the ONE AI call that carries the extensions-strategist system
   * prompt, leaving extraction and copy answering normally — the only way to reach the callout
   * catch without also breaking the stages before it.
   *
   * `failNegatives: true` is the same trick for the negative-keyword call. It cannot match on the
   * system prompt the way the callout arm does: `NEGATIVE_KEYWORD_SYSTEM_PROMPT` and
   * `KEYWORD_SYSTEM_PROMPT` differ by two words, so a marker taken from it would fail the positive
   * keyword call as well and the negative catch would never be the thing under test. The user
   * prompt's opening line is unique to this one call.
   *
   * `copy` is what the streamed copy call answers, `{}` when not given. `rewrite` is what the Google description rewrite
   * call answers (#7088); without it that call gets `payload`, which is not a list of rewrites, so every line is kept.
   */
  function stubStream(
    overrides: {
      payload?: string;
      html?: string;
      scrape?: boolean;
      failCallouts?: boolean;
      failNegatives?: boolean;
      failSnippets?: boolean;
      copy?: string;
      /** The copy rule rewrite answers, one per call; the last repeats (#7145). */
      ruleRewrite?: string | string[];
      failRuleRewrite?: boolean;
      rewrite?: string;
      /** What the Reddit headline rewrite call answers (#7476). */
      redditRewrite?: string;
      sitelinkDescriptions?: string;
      failSitelinkDescriptions?: boolean;
    } = {}
  ): void {
    const body = overrides.payload ?? payload;
    const ruleRewrites = overrides.ruleRewrite === undefined ? undefined : ([] as string[]).concat(overrides.ruleRewrite);
    let ruleRewriteCall = 0;
    const streamed = JSON.stringify({ choices: [{ delta: { content: overrides.copy ?? '{}' } }] });
    process.env['AI_PROXY_URL'] = 'https://ai.example.test/v1/chat';
    process.env['AI_API_KEY'] = 'test-key';
    // Queued per test rather than set for the block: an unconsumed `mockImplementation` would
    // outlive this describe and hand the file's other blocks markup they do not expect. Which is
    // also why `scrape: false` queues NOTHING rather than queuing a page the refinement will not
    // consume — a left-over `…Once` is handed to whichever test fetches next.
    if (overrides.scrape !== false) {
      vi.mocked(fetchSafeUrl).mockResolvedValueOnce({
        html: overrides.html ?? `<html><body><a href="${AGENDA_URL}">Agenda</a><a href="${SPEAKERS_URL}">Speakers</a></body></html>`,
        ok: true,
        status: 200,
        finalUrl: 'https://events.example.com/kubecon-eu-2026',
      });
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: { body?: string }) => {
        // Matched on the system prompt rather than on call ORDER: the stages before this one vary
        // by brief (an email brief makes no copy call at all), so an index would pin the wrong
        // request the moment anything upstream changed.
        if (overrides.failCallouts && String(init?.body ?? '').includes('Google Ads extensions strategist')) {
          return { ok: false, status: 503, text: async () => 'upstream unavailable', json: async () => ({}), body: null };
        }
        if (overrides.failSnippets && String(init?.body ?? '').includes('Google Ads structured snippets for this')) {
          return { ok: false, status: 503, text: async () => 'upstream unavailable', json: async () => ({}), body: null };
        }
        if (overrides.failRuleRewrite && String(init?.body ?? '').includes('You rewrite Google Ads lines for an event')) {
          return { ok: false, status: 503, text: async () => 'upstream unavailable', json: async () => ({}), body: null };
        }
        if (ruleRewrites && String(init?.body ?? '').includes('You rewrite Google Ads lines for an event')) {
          const content = ruleRewrites[Math.min(ruleRewriteCall++, ruleRewrites.length - 1)];
          return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content } }] }), body: null };
        }
        if (overrides.failNegatives && String(init?.body ?? '').includes('negative keywords for a paid search campaign')) {
          return { ok: false, status: 503, text: async () => 'upstream unavailable', json: async () => ({}), body: null };
        }
        const sitelinkCall = String(init?.body ?? '').includes('You write the two description lines of Google Ads sitelinks');
        if (overrides.failSitelinkDescriptions && sitelinkCall) {
          return { ok: false, status: 503, text: async () => 'upstream unavailable', json: async () => ({}), body: null };
        }
        if (overrides.sitelinkDescriptions !== undefined && sitelinkCall) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ choices: [{ message: { content: overrides.sitelinkDescriptions } }] }),
            body: null,
          };
        }
        if (overrides.redditRewrite !== undefined && String(init?.body ?? '').includes('You shorten Reddit ad headlines')) {
          return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: overrides.redditRewrite } }] }), body: null };
        }
        if (overrides.rewrite !== undefined && String(init?.body ?? '').includes('You shorten Google Ads descriptions')) {
          return { ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: overrides.rewrite } }] }), body: null };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: body } }] }),
          body: new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(`data: ${streamed}\n\ndata: [DONE]\n\n`));
              controller.close();
            },
          }),
        };
      })
    );
    service = new CampaignProxyService();
  }

  it('emits sitelinks built from the page’s own verified links', async () => {
    stubStream();

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // The fixed labels, in `SITELINK_SOURCES_EVENTS` order. The stub's default answer to the description call is not
    // one pair per sitelink, so none gets descriptions (#7093).
    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([
      { text: 'View the Agenda', finalUrl: AGENDA_URL },
      { text: 'Featured Speakers', finalUrl: SPEAKERS_URL },
    ]);
  });

  it('adds the description lines the one sitelink call writes, keeping a sitelink whose pair is refused without (#7093)', async () => {
    stubStream({
      sitelinkDescriptions: JSON.stringify([
        ['Every talk and workshop by day', 'Plan your days at the event'],
        ['Meet the people behind the talks', 'Meet the people behind the talks'],
      ]),
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([
      { text: 'View the Agenda', finalUrl: AGENDA_URL, description1: 'Every talk and workshop by day', description2: 'Plan your days at the event' },
      { text: 'Featured Speakers', finalUrl: SPEAKERS_URL },
    ]);
  });

  it('still emits the sitelinks, without descriptions, when the description call fails (#7093)', async () => {
    stubStream({ failSitelinkDescriptions: true });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([
      { text: 'View the Agenda', finalUrl: AGENDA_URL },
      { text: 'Featured Speakers', finalUrl: SPEAKERS_URL },
    ]);
  });

  it('drafts six on-goal sitelinks, never the call for papers or sponsorship, when the page links every source (#6736 B7)', async () => {
    const links = {
      agenda_url: AGENDA_URL,
      cfp_url: CFP_URL,
      venue_url: 'https://events.example.com/venue',
      sponsorship_url: 'https://events.example.com/sponsor',
      speakers_url: SPEAKERS_URL,
      attend_url: 'https://events.example.com/why-attend',
      pricing_url: 'https://events.example.com/register/fees',
      colocated_url: 'https://events.example.com/co-located',
      faq_url: 'https://events.example.com/faq',
    };
    const html = `<html><body>${Object.values(links)
      .map((href) => `<a href="${href}">link</a>`)
      .join('')}</body></html>`;
    stubStream({ payload: JSON.stringify({ ...JSON.parse(payload), ...links }), html });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect((events.find((e) => e.type === 'sitelinks')?.data as { text: string }[]).map((s) => s.text)).toEqual([
      'View the Agenda',
      'Featured Speakers',
      'Venue & Travel',
      'Why Attend',
      'Registration Fees',
      'Co-located Events',
    ]);
  });

  it('fills up to six from the page’s own links to the standard attendee pages when the extracted keys give fewer (#6835 B7)', async () => {
    const event = 'https://events.example.com/kubecon-eu-2026';
    const fill = [
      `${event}/program/schedule-at-a-glance/`,
      `${event}/attend/scholarships-travel-funding/`,
      `${event}/attend/convince-your-boss/`,
      `${event}/attend/visa-request/`,
      `${event}/attend/see-whos-attending/`,
      'https://events.example.com/kubecon-na-2026/program/keynote-speakers/',
    ];
    const html = `<html><body>${[AGENDA_URL, SPEAKERS_URL, ...fill].map((href) => `<a href="${href}">link</a>`).join('')}</body></html>`;
    stubStream({ html });

    const events = await drain(
      service.streamBrief(req, { url: event, platforms: ['google-ads'] }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // The two extracted keys first, then four of the page's own attendee pages; never another event's page.
    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([
      { text: 'View the Agenda', finalUrl: AGENDA_URL },
      { text: 'Featured Speakers', finalUrl: SPEAKERS_URL },
      { text: 'View the Schedule', finalUrl: fill[0] },
      { text: 'Convince Your Boss', finalUrl: fill[2] },
      { text: 'Who Attends', finalUrl: fill[4] },
      { text: 'Visa Letters', finalUrl: fill[3] },
    ]);
  });

  it('skips a filled page that repeats a drafted destination or label, and never fills an education brief (#6835 B7)', async () => {
    const event = 'https://events.example.com/kubecon-eu-2026';
    // Each guard has a case only it catches. The keyed agenda is a fragment of the schedule page the fill table also
    // matches: a different href and label, the same destination. The keyed co-located page is one the fill table does
    // not match, and the overview it does match is a different destination with the same label.
    const links = { agenda_url: `${event}/program/schedule#day-one`, colocated_url: `${event}/co-located-events/schedule/` };
    const linked = [links.agenda_url, `${event}/program/schedule/`, links.colocated_url, `${event}/co-located-events/`, `${event}/attend/visa-request/`];
    const html = `<html><body>${linked.map((href) => `<a href="${href}">link</a>`).join('')}</body></html>`;
    const answer = JSON.stringify({
      ...JSON.parse(payload),
      speakers_url: null,
      venue_url: null,
      attend_url: null,
      pricing_url: null,
      faq_url: null,
      ...links,
    });
    const texts = async (programType?: 'education'): Promise<string[]> => {
      stubStream({ payload: answer, html });
      const events = await drain(
        service.streamBrief(
          req,
          { url: event, platforms: ['google-ads'], ...(programType && { programType }) },
          new AbortController().signal
        ) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );
      return ((events.find((e) => e.type === 'sitelinks')?.data ?? []) as { text: string }[]).map((s) => s.text);
    };

    expect(await texts()).toEqual(['View the Agenda', 'Co-located Events', 'Visa Letters']);
    expect(await texts('education')).toEqual(['Course Outline']);
  });

  it('drops a sitelink that is the ad’s own registration page, one the page does not link, and a call for papers under another key (#6512, #6736)', async () => {
    const registration = 'https://events.example.com/register/';
    const links = {
      agenda_url: AGENDA_URL,
      attend_url: CFP_URL,
      venue_url: 'https://events.example.com/venue',
      pricing_url: 'https://events.example.com/register#fees',
    };
    const html = `<html><body><a href="${AGENDA_URL}">a</a><a href="${CFP_URL}">c</a><a href="${links.venue_url}">v</a><a href="${registration}">r</a><a href="${links.pricing_url}">f</a></body></html>`;
    const answer = { ...JSON.parse(payload), ...links, registration_url: registration, speakers_url: 'https://events.example.com/not-on-the-page' };
    stubStream({ payload: JSON.stringify(answer), html });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect((events.find((e) => e.type === 'sitelinks')?.data as { text: string }[]).map((s) => s.text)).toEqual(['View the Agenda', 'Venue & Travel']);
  });

  /**
   * The other half of that table, and the reason it was split.
   *
   * The Google-extension gate admits Education briefs, and the education extraction prompt fills
   * the SAME two keys with different pages: `agenda_url` is the syllabus, `venue_url` the delivery
   * details. Labelled from the event table, an online course opened the Implementation editor
   * holding 'Venue & Travel' on a page with no venue — ad copy that misdescribes its own
   * destination, and the one thing the table's own comment promises cannot happen.
   */
  it('labels an education brief’s sitelinks for a course, not an event', async () => {
    const SYLLABUS_URL = 'https://events.example.com/cka/syllabus';
    const DELIVERY_URL = 'https://events.example.com/cka/delivery-details';

    stubStream({
      payload: JSON.stringify({
        name: 'Certified Kubernetes Administrator',
        slug: 'cka',
        agenda_url: SYLLABUS_URL,
        venue_url: DELIVERY_URL,
        callouts: [],
      }),
      html: `<html><body><a href="${SYLLABUS_URL}">Syllabus</a><a href="${DELIVERY_URL}">Delivery</a></body></html>`,
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/cka', platforms: ['google-ads'], programType: 'education' },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Asserted as the whole list so the EVENT wording cannot also be present, and so a builder
    // that fell back to the event table on an unknown program type fails here rather than
    // producing a list that merely contains the right two entries.
    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([
      { text: 'Course Outline', finalUrl: SYLLABUS_URL },
      { text: 'Training Details', finalUrl: DELIVERY_URL },
    ]);
  });

  it('emits callouts shaped the way the editor would accept them', async () => {
    stubStream();

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Both sides of the rune cap, and the asymmetry that matters: the at-cap entry survives whole
    // and the one-past-cap entry is GONE, not shortened. Truncating would make the generator the
    // only place in the feature that invents wording — `addGoogleCallout` refuses over-long text
    // rather than rewriting it, and so does upstream's `validateCallouts`.
    expect(events.find((e) => e.type === 'callouts')?.data).toEqual(['Free To Attend', 'Hands-On Labs', 'B'.repeat(GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES)]);
  });

  /**
   * The byte cap on a sitelink destination, which the generator is the one path into the editor
   * that could skip: `addGoogleSitelink` refuses an over-long URL the operator types, the
   * controller refuses the create, and the brief-restore path drops a stored row. A seeded row that
   * skipped it would open the editor holding a chip the operator cannot have typed and cannot
   * submit, whose only exit is deleting a row they did not add.
   *
   * A real page href can run past 2084 bytes — a registration or agenda link carrying a long
   * tracking query is the ordinary shape — so this is a live branch, not a theoretical one. Both
   * URLs are ASCII, so their byte length is their character length.
   */
  it('drops a verified page link whose destination runs past the final-url byte cap', async () => {
    const overBase = 'https://events.example.com/agenda?q=';
    const atBase = 'https://events.example.com/speakers?q=';
    const overCapUrl = overBase + 'a'.repeat(GOOGLE_ADS_MAX_FINAL_URL_BYTES + 1 - overBase.length);
    const atCapUrl = atBase + 'a'.repeat(GOOGLE_ADS_MAX_FINAL_URL_BYTES - atBase.length);
    expect(new TextEncoder().encode(overCapUrl).length).toBe(GOOGLE_ADS_MAX_FINAL_URL_BYTES + 1);
    expect(new TextEncoder().encode(atCapUrl).length).toBe(GOOGLE_ADS_MAX_FINAL_URL_BYTES);

    stubStream({
      payload: JSON.stringify({ name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', agenda_url: overCapUrl, speakers_url: atCapUrl, callouts: [] }),
      html: `<html><body><a href="${overCapUrl}">Agenda</a><a href="${atCapUrl}">Speakers</a></body></html>`,
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Asserted as the whole list, not with a `not.toContain`: the at-cap entry has to still be
    // there, or a guard that dropped everything would pass this test.
    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([{ text: 'Featured Speakers', finalUrl: atCapUrl }]);
  });

  /**
   * The other half of the same dead end, and the one `verifyPageLink` leaves open.
   *
   * Being a real href on the event's own page settles provenance, not servability.
   * `normalizeForCompare` admits only http(s) and `pageHref` rebuilds from `host`, so scheme,
   * hostname and embedded credentials cannot be wrong on this path — but a `;` separating query
   * parameters survives it, and older registration and tracking links really do use one. Go's
   * `url.ParseQuery` refuses it, so `googleSitelinkUrlRefusal` refuses the create; seeding it would
   * open the editor holding a chip the operator cannot have typed and cannot submit.
   */
  it('drops a verified page link whose query uses a `;` separator Go refuses', async () => {
    const semicolonUrl = 'https://events.example.com/agenda?track=platform;day=2';
    const cleanUrl = 'https://events.example.com/speakers?track=platform&day=2';

    stubStream({
      payload: JSON.stringify({ name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', agenda_url: semicolonUrl, speakers_url: cleanUrl, callouts: [] }),
      html: `<html><body><a href="${semicolonUrl}">Agenda</a><a href="${cleanUrl}">Speakers</a></body></html>`,
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // The whole list, so a guard that dropped both would not pass.
    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([{ text: 'Featured Speakers', finalUrl: cleanUrl }]);
  });

  // The whole block is gated on Google being selected: every other platform ignores these two
  // extension types, so generating them would spend an AI call on a list nothing can dispatch.
  it('emits neither for a brief with no Google channel', async () => {
    stubStream();

    const events = await drain(
      service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['meta-ads'] }, new AbortController().signal) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Paired with a reached `done`: a stream that refused early also emits neither event, so the
    // absence alone would pass against a brief that never got as far as the gate.
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'sitelinks' || e.type === 'callouts')).toBe(false);
  });

  // The Plan step's Google campaign types (#6828): Search alone asks for no Demand Gen copy, and drops one the model returns anyway.
  it('asks for and keeps only the Search block when Demand Gen is not planned', async () => {
    stubStream({ copy: JSON.stringify({ google_search: { headlines: ['KubeCon EU 2026'] }, google_display: { headlines: ['KubeCon EU 2026'] } }) });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'], googleCampaignTypes: ['search'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const copyCall = vi
      .mocked(fetch)
      .mock.calls.map(([, init]) => String((init as { body?: string } | undefined)?.body ?? ''))
      .find((body) => body.includes('PLATFORM SPECIFICATIONS'));
    expect(copyCall).toContain('Keys: \\"google_search\\".');
    expect(copyCall).not.toContain('GOOGLE DEMAND GEN');
    // With no Demand Gen, Search is the only ad left to carry Performance Max's short line (#7143).
    expect(copyCall).toContain(googleDescriptionLengthPrompt(GENERATED_GOOGLE_COPY_WIDTHS.searchDescription, GENERATED_GOOGLE_COPY_WIDTHS.shortDescription));
    // The Search block carries the event's foundation as its business name (#7401), as no Demand Gen block can.
    expect(events.find((e) => e.type === 'copy_structured')?.data).toEqual({ google_search: { headlines: ['KubeCon EU 2026'], business_name: 'CNCF' } });
  });

  // Demand Gen alone (#6901): no Search spec or block, and the targeting is asked for in the Demand Gen block.
  it('asks for and keeps only the Demand Gen block, with the targeting in it, when Demand Gen is planned alone', async () => {
    stubStream({
      copy: JSON.stringify({ google_search: { headlines: ['KubeCon EU 2026'] }, google_display: { headlines: ['KubeCon EU 2026'], recommended_geos: ['ES'] } }),
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'], googleCampaignTypes: ['demand-gen'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const copyCall = vi
      .mocked(fetch)
      .mock.calls.map(([, init]) => String((init as { body?: string } | undefined)?.body ?? ''))
      .find((body) => body.includes('PLATFORM SPECIFICATIONS'));
    expect(copyCall).toContain('Keys: \\"google_display\\".');
    expect(copyCall).not.toContain('GOOGLE SEARCH (RSA)');
    expect(copyCall).toContain(googleDescriptionLengthPrompt(GENERATED_GOOGLE_COPY_WIDTHS.demandGenDescription));
    expect(copyCall).toContain('recommended_geos (in \\"google_display\\")');
    const copy = events.find((e) => e.type === 'copy_structured')?.data as Record<string, Record<string, unknown>>;
    expect(Object.keys(copy)).toEqual(['google_display']);
    expect(copy['google_display']['recommended_geos']).toEqual(['ES']);
  });

  // A description past 90 is sent back once to be rewritten (#7088); a rewrite that fits replaces it, and one that does not
  // leaves the line to the fitting, as before.
  describe('rewriting over-long Google descriptions (#7088)', () => {
    const over = 'Learn to build, secure and scale cloud native platforms from the maintainers who run them every day in production.';
    const rewritten = 'Learn to build, secure and scale cloud native platforms from the maintainers who run them.';
    const descriptions = [
      over,
      'Built for platform engineers and teams running Kubernetes and cloud native systems.',
      'Bring your team to compare notes with peers who solve the same platform problems you do.',
      'Two days of talks in Amsterdam.',
    ];
    const brief = async (rewrite: string): Promise<string[]> => {
      stubStream({ copy: JSON.stringify({ google_search: { headlines: ['KubeCon EU 2026'], descriptions } }), rewrite });
      const events = await drain(
        service.streamBrief(
          req,
          { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'], googleCampaignTypes: ['search'] },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );
      const copy = events.find((e) => e.type === 'copy_structured')?.data as Record<string, Record<string, unknown>>;
      return copy['google_search']['descriptions'] as string[];
    };
    const rewriteCall = (): string | undefined =>
      vi
        .mocked(fetch)
        .mock.calls.map(([, init]) => String((init as { body?: string } | undefined)?.body ?? ''))
        .find((body) => body.includes('You shorten Google Ads descriptions'));

    it('sends only the over-long line and keeps a rewrite that fits', async () => {
      const kept = await brief(JSON.stringify([rewritten]));
      expect(rewriteCall()).toContain(JSON.stringify(`1. (80 to 88 characters) ${JSON.stringify(over)}`).slice(1, -1));
      expect(kept).toEqual([rewritten, ...descriptions.slice(1)]);
    });

    it('leaves the line to the fitting when the answer cannot be read', async () => {
      const kept = await brief('not a list');
      expect(rewriteCall()).toBeDefined();
      // One long sentence has no whole sentence to cut back to, so the fitting drops it: the ad keeps its minimum without it.
      expect(kept).toEqual(descriptions.slice(1));
    });
  });

  // A Reddit headline with no whole sentence inside 100 characters is sent back once (#7476), instead of only being left out.
  it('keeps the rewrite of a Reddit headline whose one sentence runs past the limit (#7476)', async () => {
    const over = `Join KubeCon EU 2026 in Amsterdam to meet the maintainers of the cloud native projects you run in production every day`;
    const rewritten = 'Meet the maintainers of the cloud native projects you run at KubeCon EU 2026.';
    stubStream({ copy: JSON.stringify({ reddit_promoted: { variants: [{ headline: over }] } }), redditRewrite: JSON.stringify([rewritten]) });
    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['reddit-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );
    const copy = events.find((e) => e.type === 'copy_structured')?.data as Record<string, Record<string, unknown>>;
    expect(copy['reddit_promoted']['variants']).toEqual([{ headline: rewritten }]);
  });

  describe('rewriting Google lines that break the ad copy rules (#7096)', () => {
    const headlines = ['KubeCon EU 2026', 'Early Bird Pricing Ends Soon', 'Meet the Maintainers'];
    const brief = async (ruleRewrite: string | string[] | undefined, failRuleRewrite = false): Promise<string[]> => {
      stubStream({ copy: JSON.stringify({ google_search: { headlines } }), ruleRewrite, failRuleRewrite });
      const events = await drain(
        service.streamBrief(
          req,
          { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'], googleCampaignTypes: ['search'] },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );
      const copy = events.find((e) => e.type === 'copy_structured')?.data as Record<string, Record<string, unknown>>;
      return copy['google_search']['headlines'] as string[];
    };

    it('keeps a rewrite of the line that breaks a rule, in its place', async () => {
      expect(await brief(JSON.stringify(['Learn From the Maintainers']))).toEqual(['KubeCon EU 2026', 'Learn From the Maintainers', 'Meet the Maintainers']);
    });

    it('leaves the line to the rule check, which drops it, when the answer cannot be read', async () => {
      expect(await brief('not a list')).toEqual(['KubeCon EU 2026', 'Meet the Maintainers']);
    });

    const ruleRewriteCalls = (): number =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([, init]) => String((init as { body?: string } | undefined)?.body ?? '').includes('You rewrite Google Ads lines for an event'))
        .length;

    it('tries a line again when its rewrite still breaks a rule, and keeps the second rewrite (#7145)', async () => {
      expect(await brief([JSON.stringify(['Last Chance to Register']), JSON.stringify(['Learn From the Maintainers'])])).toEqual([
        'KubeCon EU 2026',
        'Learn From the Maintainers',
        'Meet the Maintainers',
      ]);
      expect(ruleRewriteCalls()).toBe(2);
    });

    it(`stops after ${GOOGLE_COPY_RULE_REWRITE_ATTEMPTS} calls and leaves the line to the rule check (#7145)`, async () => {
      expect(await brief(JSON.stringify(['Last Chance to Register']))).toEqual(['KubeCon EU 2026', 'Meet the Maintainers']);
      expect(ruleRewriteCalls()).toBe(GOOGLE_COPY_RULE_REWRITE_ATTEMPTS);
    });

    it('makes no further call after the rewrite call fails, and leaves the line to the rule check (#7145)', async () => {
      expect(await brief(undefined, true)).toEqual(['KubeCon EU 2026', 'Meet the Maintainers']);
      expect(ruleRewriteCalls()).toBe(1);
    });
  });

  // A refinement through streamBrief keeps the types of the copy it revises, as the dedicated refine endpoint does.
  it('keeps a Search-only brief Search-only when refining it through streamBrief', async () => {
    stubStream({
      scrape: false,
      copy: JSON.stringify({ google_search: { headlines: ['KubeCon EU 2026'] }, google_display: { headlines: ['KubeCon EU 2026'] } }),
    });

    const events = await drain(
      service.streamBrief(
        req,
        {
          url: 'https://events.example.com/kubecon-eu-2026',
          platforms: ['google-ads'],
          refineFeedback: 'more technical',
          previousCopy: { google_search: { headlines: ['KubeCon EU 2026'] } },
        },
        new AbortController().signal,
        'tlf'
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    // No extraction on this path, so the business name's foundation comes from the URL's KubeCon, not the tlf project (#7401).
    expect(events.find((e) => e.type === 'copy_structured')?.data).toEqual({ google_search: { headlines: ['KubeCon EU 2026'], business_name: 'CNCF' } });
  });

  it('keeps a Search-only brief Search-only on the refine endpoint', async () => {
    stubStream({
      scrape: false,
      copy: JSON.stringify({ google_search: { headlines: ['KubeCon EU 2026'] }, google_display: { headlines: ['KubeCon EU 2026'] } }),
    });

    const events = await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: { google_search: { headlines: ['KubeCon EU 2026'] } }, currentKeywords: [], feedback: 'more technical', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    const copyCall = vi
      .mocked(fetch)
      .mock.calls.map(([, init]) => String((init as { body?: string } | undefined)?.body ?? ''))
      .find((body) => body.includes('PLATFORM SPECIFICATIONS'));
    expect(copyCall).not.toContain('GOOGLE DEMAND GEN');
    expect(events.find((e) => e.type === 'copy_structured')?.data).toEqual({ google_search: { headlines: ['KubeCon EU 2026'] } });
  });

  // Refinement reworks copy the operator is already looking at and never re-scrapes, so it has no
  // verified links to build sitelinks from — and re-generating callouts there would overwrite an
  // extension list the operator may have edited by hand for a reason unrelated to the feedback.
  it('emits neither on a refinement', async () => {
    stubStream();

    const events = await drain(
      service.streamRefinedBrief(
        req,
        { currentCopy: {}, currentKeywords: [], feedback: 'more technical', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'sitelinks' || e.type === 'callouts')).toBe(false);
  });

  /**
   * The door the `!isRefinement` half of the gate actually guards — the test above does not.
   *
   * `streamRefinedBrief` has no extension block at all, so deleting `!isRefinement &&` from
   * `streamBrief`'s gate leaves that one green. `/brief/generate` has its OWN refinement mode
   * (`refineFeedback` + `previousCopy`), and that is the call that arrives here having skipped the
   * scrape: `pageLinks` is empty, so every sitelink would fail verification and the block would
   * yield an EMPTY list over the operator's edited one — a wipe, not a no-op, since absent and
   * empty are the same value on this wire. Regenerated callouts would discard their edits the
   * same way.
   */
  it('emits neither when streamBrief itself is called in refinement mode', async () => {
    // No page is queued: a refinement never calls `fetchSafeUrl`, and a left-over `…Once` would
    // be handed to whichever test scrapes next.
    stubStream({ scrape: false });

    const events = await drain(
      service.streamBrief(
        req,
        {
          url: 'https://events.example.com/kubecon-eu-2026',
          platforms: ['google-ads'],
          refineFeedback: 'more technical',
          previousCopy: { google_rsa: { headlines: ['Join us in Amsterdam'] } },
        },
        new AbortController().signal
      ) as AsyncGenerator<{ type: string; data: unknown }>
    );

    // Paired with `done` for the same reason as the platform-gate case: a stream that refused
    // early emits neither event either.
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'sitelinks' || e.type === 'callouts')).toBe(false);
  });

  /**
   * The brief drafts six callouts (`GOOGLE_BRIEF_CALLOUT_COUNT`), well under the twenty
   * `campaign.controller.ts` accepts (`GOOGLE_ADS_MAX_CALLOUTS`); the prompt asks for more
   * candidates so over-long ones can be dropped and six still remain.
   */
  it('stops at the six callouts a brief drafts (#6736 C3)', async () => {
    const overCap = Array.from({ length: GOOGLE_BRIEF_CALLOUT_COUNT + 4 }, (_, i) => `Callout ${i + 1}`);
    stubStream({ payload: JSON.stringify({ name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', callouts: overCap }) });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // The first six, asserted whole rather than by length alone: a cap that kept an arbitrary
    // six, or the tail, is a different behaviour the operator would read as reordered copy.
    expect(events.find((e) => e.type === 'callouts')?.data).toEqual(overCap.slice(0, GOOGLE_BRIEF_CALLOUT_COUNT));
  });

  /**
   * The response shape the prompt actually asks for.
   *
   * `CALLOUT_SYSTEM_PROMPT` asks for "a valid JSON array of strings"; the wrapped
   * `{ callouts: [...] }` form every other case here uses is the one the model returns
   * intermittently and `shapeGoogleCallouts` tolerates. With only the wrapped form covered, a
   * regression in the PRIMARY branch would drop every callout on every brief and no test would
   * notice.
   */
  it('reads the bare array the callout prompt asks for', async () => {
    stubStream({ payload: JSON.stringify(['Free To Attend', '  Hands-On Labs  ']) });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Shaped, not passed through: the same payload answers the extraction call, so this also
    // confirms an unwrapped response is read as callouts rather than as event fields.
    expect(events.find((e) => e.type === 'callouts')?.data).toEqual(['Free To Attend', 'Hands-On Labs']);
  });

  /**
   * The try/catch, whose absence is invisible until it matters: the callout call is the LAST
   * generator in the stream, so an uncaught failure aborts the generator after copy and keywords
   * have already been produced, and the client — which commits the brief on `done` — throws all
   * of it away over one optional extension list.
   */
  it('emits the structured snippets the model drafts under a Google header, shaped (#6737)', async () => {
    const snippets = [
      { header: 'types', values: ['Keynotes', 'Workshops', 'Lightning Talks'] },
      { header: 'Speakers', values: ['A', 'B', 'C'] },
    ];
    stubStream({ payload: JSON.stringify({ structured_snippets: snippets }) });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.find((e) => e.type === 'structuredSnippets')?.data).toEqual([{ header: 'Types', values: ['Keynotes', 'Workshops', 'Lightning Talks'] }]);
    // The page's description and format notes reach the snippet prompt, where formats and amenities are often named.
    const snippetBody = vi
      .mocked(fetch)
      .mock.calls.map(([, init]) => String((init as { body?: string } | undefined)?.body ?? ''))
      .find((body) => body.includes('Google Ads structured snippets for this'));
    expect(snippetBody).toContain('Format:');
    expect(snippetBody).toContain('Description:');
  });

  it('keeps the callouts when only the structured snippet call fails (#6737)', async () => {
    stubStream({ payload: JSON.stringify(['Free To Attend', 'Hands-On Labs']), failSnippets: true });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.find((e) => e.type === 'callouts')?.data).toEqual(['Free To Attend', 'Hands-On Labs']);
    expect(events.some((e) => e.type === 'structuredSnippets')).toBe(false);
    expect(events.filter((e) => e.type === 'status').map((e) => e.data)).toContain('Structured snippet generation failed, skipping...');
    expect(events.some((e) => e.type === 'done')).toBe(true);
  });

  it('degrades to a status line when the callout call fails, and still reaches done', async () => {
    stubStream({ failCallouts: true });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.some((e) => e.type === 'callouts')).toBe(false);
    expect(events.filter((e) => e.type === 'status').map((e) => e.data)).toContain('Callout generation failed, skipping...');
    expect(events.some((e) => e.type === 'done')).toBe(true);
    // And the model-free half of the block is untouched by the model call's failure — which is
    // what says the catch wraps the callout call rather than the whole gate.
    expect(events.find((e) => e.type === 'sitelinks')?.data).toEqual([
      { text: 'View the Agenda', finalUrl: AGENDA_URL },
      { text: 'Featured Speakers', finalUrl: SPEAKERS_URL },
    ]);
  });

  /**
   * The negative-keyword stage, which sits inside the KEYWORD gate rather than this one and so is
   * exercised here only because a google-ads brief passes both.
   *
   * It is shaped by the editor's own parser rather than by hand-written filtering, so these cases
   * pin the contract that parser imposes on a generated list — not the parser itself, which
   * `campaign.utils` already covers. The reason it matters: this list is the only thing that ever
   * pre-fills the Optimize tab's editor, and a suggestion the editor would refuse the operator for
   * typing would open the box already failing its own validator.
   */
  it('emits negative keywords shaped the way the editor would accept them', async () => {
    const atCap = 'a'.repeat(MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH);
    stubStream({
      payload: JSON.stringify({
        name: 'KubeCon EU 2026',
        slug: 'kubecon-eu-2026',
        negativeKeywords: ['free kubecon', 'Free KubeCon', '  kubecon   jobs  ', 42, atCap, 'b'.repeat(MAX_GOOGLE_NEGATIVE_KEYWORD_TEXT_LENGTH + 1)],
      }),
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Four behaviours in one assertion, each of which the editor applies to a typed line: inner
    // whitespace collapses, a case variant of an entry already taken is refused, a non-string never
    // reaches the parser at all, and the cap DROPS rather than truncates — the at-cap entry
    // survives whole while the one character past it is gone, because a generator that shortened a
    // keyword would be inventing an exclusion the operator never approved.
    expect(events.find((e) => e.type === 'negativeKeywords')?.data).toEqual(['free kubecon', 'kubecon jobs', atCap]);
  });

  /**
   * The response shape the prompt actually asks for, and the two it tolerates — the same split the
   * callout cases above cover, for the same reason: with only one branch tested, a regression in
   * the other drops every negative keyword on every brief silently.
   *
   * The snake_case spelling is covered because the prompt's own key is `negative_keywords` in the
   * instructions it gives the model, so it is the wrapper the model is most likely to echo.
   */
  it('reads the bare array the negative-keyword prompt asks for', async () => {
    stubStream({ payload: JSON.stringify(['free kubecon', '  kubecon jobs  ']) });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.find((e) => e.type === 'negativeKeywords')?.data).toEqual(['free kubecon', 'kubecon jobs']);
  });

  it('reads the snake_case wrapper the model echoes from the prompt', async () => {
    stubStream({
      payload: JSON.stringify({ name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', negative_keywords: ['free kubecon', 'kubecon jobs'] }),
    });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.find((e) => e.type === 'negativeKeywords')?.data).toEqual(['free kubecon', 'kubecon jobs']);
  });

  /**
   * The count cap, which is the SEND-time refusal moved earlier: `add-negative-keywords` takes at
   * most `MAX_NEGATIVE_KEYWORDS_PER_REQUEST` in one request, so a suggestion longer than that would
   * fill the editor with a list the operator has to prune before anything can leave.
   */
  it('stops at the negative-keyword cap one request may carry', async () => {
    const overCap = Array.from({ length: MAX_NEGATIVE_KEYWORDS_PER_REQUEST + 5 }, (_unused, i) => `negative ${i + 1}`);
    stubStream({ payload: JSON.stringify({ name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', negativeKeywords: overCap }) });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    // Asserted whole, not by length: keeping an arbitrary slice would reorder the model's own
    // ranking, which is the only signal saying which exclusions matter most.
    expect(events.find((e) => e.type === 'negativeKeywords')?.data).toEqual(overCap.slice(0, MAX_NEGATIVE_KEYWORDS_PER_REQUEST));
  });

  /**
   * The try/catch, which protects more here than the callout one does: this call sits inside the
   * keyword gate, so an uncaught failure would abort the stream after the POSITIVE keywords have
   * been produced and the client — which commits the brief on `done` — would discard those too,
   * over a list that is only ever a suggestion.
   */
  it('degrades to a status line when the negative-keyword call fails, and still reaches done', async () => {
    stubStream({ failNegatives: true });

    const events = await drain(
      service.streamBrief(
        req,
        { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] },
        new AbortController().signal
      ) as AsyncGenerator<{
        type: string;
        data: unknown;
      }>
    );

    expect(events.some((e) => e.type === 'negativeKeywords')).toBe(false);
    expect(events.filter((e) => e.type === 'status').map((e) => e.data)).toContain('Negative keyword generation failed, skipping...');
    expect(events.some((e) => e.type === 'done')).toBe(true);
    // And the callout call, which runs after this one, is untouched — what says the catch wraps the
    // negative-keyword call rather than swallowing the rest of the stream with it.
    expect(events.find((e) => e.type === 'callouts')?.data).toEqual(['Free To Attend', 'Hands-On Labs', 'B'.repeat(GOOGLE_ADS_MAX_CALLOUT_TEXT_RUNES)]);
  });
});

describe('CampaignProxyService legacy platform gate', () => {
  const req = {} as unknown as Request;
  const service = new CampaignProxyService();

  /**
   * Microsoft is the FIRST channel that requires the cutover flags, so the legacy path is the
   * thing that answers when they are dark: `createCampaigns` reports `enabled: false`, the request
   * falls through here, and `supportedPlatforms` must produce an explicit "Unsupported
   * platform(s)" error.
   *
   * Locked by a test because the failure mode of getting it wrong is SILENT. Every entry in that
   * list has an `execute<Platform>Dispatch` behind it and Microsoft has none — it exists only as
   * `MicrosoftDispatcher` in campaign-service — so adding `microsoft-ads` to the list to "fix" a
   * refusal would turn the error into a create that quietly does nothing, reporting success for a
   * campaign that was never made. The omission is deliberate; this is what says so in code.
   */
  it('refuses microsoft-ads on the legacy path rather than creating nothing', async () => {
    const result = await service.createCampaign(req, {
      eventName: 'KubeCon EU 2026',
      eventSlug: 'kubecon-eu-2026',
      platforms: ['microsoft-ads'],
      // SUPPLIED so this test cannot reach HubSpot. `executeCampaignCreation` calls
      // `resolveHubSpotUtm` whenever `hsToken` is absent, and that helper does not merely READ —
      // it calls `hubspotCreateCampaign`. This block's `afterEach` restores the real environment
      // and the real global `fetch`, so on a machine with HUBSPOT_ACCESS_TOKEN set, a unit test
      // asserting a platform refusal would have created a campaign in HubSpot. Only the token
      // being unset stood between this and a real write.
      //
      // A dummy value rather than a stub: it short-circuits the branch entirely, so the test
      // cannot depend on how the lookup is mocked, and nothing downstream reads it — the create
      // is refused before any dispatch.
      hsToken: 'test-hs-token',
    } as unknown as Parameters<typeof service.createCampaign>[1]);

    const text = JSON.stringify(result);
    // The platform is NAMED, so an operator can see which one was refused.
    expect(text).toContain('microsoft-ads');
    expect(text).toMatch(/Unsupported platform/i);
    // And the four that ARE wired are still offered, so the message says what to do instead.
    expect(text).toContain('google-ads');
  });
});

describe('extractableHtml', () => {
  // The regression this function exists to prevent. Measured on the Open Source Summit Japan page:
  // 151,727 bytes total, of which 62,784 are `<style>` and 38,281 are `<script>`; the venue string
  // sits at byte 30,351, just past the old blind `slice(0, 30_000)`. The extractor was handed a
  // window that was almost entirely CSS, reported the facts absent, and downstream copy invented
  // replacements. These pin the properties that make that impossible rather than the byte counts,
  // which belong to one page and would rot.
  it('keeps prose that a fixed 30k slice would have cut, by removing style and script first', () => {
    const html = `<style>${'a{color:red}'.repeat(3000)}</style><p>Tokyo, December 7-9 2026</p>`;

    expect(html.slice(0, 30_000)).not.toContain('Tokyo');
    expect(extractableHtml(html)).toContain('Tokyo, December 7-9 2026');
  });

  // JSON-LD is where event pages most reliably publish `startDate`/`endDate`/`location` as
  // machine-readable schema.org data -- exactly the fields the extraction prompt asks for. An
  // earlier revision stripped every `<script>`, which discarded it and kept the "no date survived"
  // failure alive for any page whose dates live only there.
  it('preserves application/ld+json while stripping every other script', () => {
    const html =
      `<script type="application/ld+json">{"startDate":"2027-03-15","location":"Barcelona"}</script>` + `<script>var tracking = 1;</script><p>prose</p>`;

    const out = extractableHtml(html);

    expect(out).toContain('"startDate":"2027-03-15"');
    expect(out).toContain('Barcelona');
    expect(out).not.toContain('var tracking');
    expect(out).toContain('prose');
  });

  // Prepended, not appended: the cap truncates the TAIL, so a page long enough to hit it must not
  // be able to push the structured facts out of the window.
  it('keeps json-ld even when the stripped body fills the entire cap', () => {
    const html = `<script type="application/ld+json">{"startDate":"2027-03-15"}</script><p>${'x'.repeat(200_000)}</p>`;

    expect(extractableHtml(html)).toContain('"startDate":"2027-03-15"');
  });

  it('removes style, svg and comments', () => {
    const out = extractableHtml('<style>.a{color:red}</style><svg><path d="M0"/></svg><!-- note --><p>kept</p>');

    expect(out).not.toContain('color:red');
    expect(out).not.toContain('<path');
    expect(out).not.toContain('note');
    expect(out).toContain('kept');
  });

  // The cap is the only bound on what reaches the prompt, so it has to hold for input that
  // survives stripping entirely.
  it('caps the stripped body', () => {
    expect(extractableHtml('<p>' + 'y'.repeat(200_000) + '</p>').length).toBeLessThanOrEqual(60_000);
  });

  // The case the cap test above CANNOT reach, and the one that matters most. An earlier revision
  // composed the result as `jsonLd + stripped.slice(0, 60_000)`, bounding only the second term:
  // a 500KB `ld+json` block produced 500,055 characters against a documented 60,000 cap. The
  // preserved-JSON-LD fix introduced that hole, which is why each arm needs its own assertion --
  // a test that feeds only prose exercises the one path that was already bounded.
  //
  // JSON-LD is the more attacker-controllable of the two: it is machine-written and invisible on
  // the rendered page. `fetchSafeUrl` now bounds the DOWNLOAD at 5 MiB, but that is two orders of
  // magnitude above the prompt budget and says nothing about how much of a permitted body is
  // structured data -- a 1 MiB page well inside the ceiling can be almost entirely `ld+json`.
  // This cap is what bounds the PROMPT, and it is the only one that does.
  it('caps the composed result, not merely the stripped body', () => {
    const hugeLd = `<script type="application/ld+json">${'x'.repeat(500_000)}</script><p>short</p>`;
    const hugeBoth = `<script type="application/ld+json">${'x'.repeat(500_000)}</script><p>${'y'.repeat(500_000)}</p>`;

    expect(extractableHtml(hugeLd).length).toBeLessThanOrEqual(60_000);
    expect(extractableHtml(hugeBoth).length).toBeLessThanOrEqual(60_000);
  });

  // Budgeted rather than truncated wholesale: an oversized JSON-LD block must not starve the prose
  // of the entire budget, or a page whose facts are in prose loses them to a block of markup.
  it('leaves budget for prose when json-ld is oversized', () => {
    const out = extractableHtml(`<script type="application/ld+json">${'x'.repeat(500_000)}</script><p>Tokyo</p>`);

    expect(out).toContain('Tokyo');
  });

  // HTML permits whitespace between a closing tag's name and its `>`, and browsers honour it, so
  // `</script >` closes the element exactly as `</script>` does. A stripper anchored on `</script>`
  // matches neither and leaves the WHOLE element -- body included -- in the output. Reported by
  // CodeQL as "Bad HTML filtering regexp"; all four patterns here had it, not only the one flagged.
  //
  // Asserted per-variant rather than in one blob because each `.replace` is its own regex: a fix
  // applied to `script` alone would still pass a test that only fed it a script tag.
  it.each([
    ['space', '<script>alert(1)</script >'],
    ['tab', '<script>alert(1)</script\t>'],
    ['newline', '<script>alert(1)</script\n>'],
    // CodeQL's SECOND report, after a `\s*>` fix closed only the whitespace cases. An end tag is
    // `</` name then anything up to `>`, so junk after the name still closes the element.
    ['whitespace then junk', '<script>alert(1)</script\t\n bar>'],
    ['attribute-shaped junk', '<script>alert(1)</script foo=bar>'],
  ])('strips a script closed with %s before the bracket', (_label, markup) => {
    const out = extractableHtml(`<p>before</p>${markup}<p>after</p>`);

    expect(out).not.toContain('alert(1)');
    expect(out).toContain('before');
    expect(out).toContain('after');
  });

  // The leading `\s` in `<\/script(\s[^>]*)?>` is load-bearing. Without it the pattern would also
  // swallow `</scriptx>`, which names a different tag and closes nothing — so everything from the
  // opening tag to the next real `</script>` would vanish, silently deleting page content.
  it('does not treat a longer tag name as a closing script tag', () => {
    const out = extractableHtml('<p>before</p><script>alert(1)</scriptx>INSIDE</script><p>after</p>');

    // `</scriptx>` closes nothing, so the element runs to the REAL `</script>` and everything
    // between goes with it. Asserting only that `alert(1)` is gone would not discriminate: the
    // `\s`-less pattern also removes it, just by stopping at the wrong tag. What separates the
    // two is whether `INSIDE` — text after the decoy and still inside the script — survives.
    expect(out).not.toContain('alert(1)');
    expect(out).not.toContain('INSIDE');
    expect(out).not.toContain('</script');
    expect(out).toContain('before');
    expect(out).toContain('after');
  });

  it('strips style and svg closed with whitespace before the bracket', () => {
    const out = extractableHtml('<style>.a{color:red}</style ><svg><path d="M0"/></svg ><p>kept</p>');

    expect(out).not.toContain('color:red');
    expect(out).not.toContain('<path');
    expect(out).toContain('kept');
  });

  // The JSON-LD matcher is a fourth copy of the same closing pattern. It fails the OTHER way: a
  // block closed `</script >` goes unmatched here and is then stripped as an ordinary script, so
  // the structured event facts the extraction depends on are silently lost rather than leaked.
  it('preserves json-ld closed with whitespace before the bracket', () => {
    const out = extractableHtml('<script type="application/ld+json">{"startDate":"2027-03-15"}</script ><p>x</p>');

    expect(out).toContain('"startDate":"2027-03-15"');
  });

  // `data-type="application/ld+json"` is not the `type` attribute. Matching any attribute name
  // ENDING in `type` copied an ordinary script into `jsonLd`, where it survived the strip below
  // and reached the extraction prompt as attacker-controllable text — the same leak the end-tag
  // fixes closed, through the attribute side instead.
  it.each([
    ['data-type decoy', '<script type="text/javascript" data-type="application/ld+json">alert(1)</script>'],
    ['xtype decoy', '<script xtype="application/ld+json">alert(1)</script>'],
  ])('does not treat %s as json-ld', (_label, markup) => {
    const out = extractableHtml(`${markup}<p>KEPT</p>`);

    expect(out).not.toContain('alert(1)');
    expect(out).toContain('KEPT');
  });

  // The real attribute must still match, including the spacing HTML permits around `=`.
  it.each([
    ['plain', '<script type="application/ld+json">{"startDate":"2027-03-15"}</script>'],
    ['spaced equals', '<script type = "application/ld+json">{"startDate":"2027-03-15"}</script>'],
    ['single quotes', '<script type=\'application/ld+json\'>{"startDate":"2027-03-15"}</script>'],
    ['other attributes', '<script id="ld" type="application/ld+json" defer>{"startDate":"2027-03-15"}</script>'],
  ])('preserves json-ld written with %s', (_label, markup) => {
    expect(extractableHtml(`${markup}<p>x</p>`)).toContain('"startDate":"2027-03-15"');
  });

  // A custom element sharing a stripped tag's PREFIX must not start a match. `<svg-icon>` begins
  // with `<svg`, so without a boundary assertion the strip ran from there to the next real
  // `</svg>` and deleted every bit of event prose in between. That is the opposite failure from
  // the closing-tag cases above: not content surviving that should be stripped, but content
  // stripped that should survive — and on an extraction prompt, silently losing the event's own
  // description is the worse of the two.
  it.each([
    ['svg-icon', '<svg-icon>KEEP THIS PROSE</svg-icon><svg><path d="M0"/></svg>'],
    ['style-guide', '<style-guide>KEEP THIS PROSE</style-guide><style>.a{color:red}</style>'],
    ['scriptorium', '<scriptorium>KEEP THIS PROSE</scriptorium><script>alert(1)</script>'],
  ])('does not let <%s> start a strip', (_label, markup) => {
    const out = extractableHtml(`${markup}<p>after</p>`);

    expect(out, 'a prefix-sharing custom element swallowed the prose after it').toContain('KEEP THIS PROSE');
    expect(out).toContain('after');
    // The REAL element is still stripped; the boundary must not weaken that.
    expect(out).not.toContain('<path');
    expect(out).not.toContain('color:red');
    expect(out).not.toContain('alert(1)');
  });

  // A pathological page must not stall the SSR event loop. Every stripper is lazy-quantified, so
  // an unclosed `<style ` makes each start position scan to end-of-document for a close that never
  // arrives -- quadratic in the count, and Node is single-threaded, so the whole BFF freezes for
  // every concurrent user while it runs. Any authenticated user can supply the scrape URL.
  //
  // The assertion is a TIME budget rather than a length one, because length is not what hurts:
  // capping the OUTPUT leaves the work already done. 2s is deliberately loose against the ~0.4s
  // this should take -- CI machines are slower and a flaky perf test is worse than none -- but it
  // is far below the ~6s the unbounded version took on this exact input.
  it('does not stall on an adversarial page of unclosed tags', () => {
    const evil = '<style '.repeat(80_000);

    const started = Date.now();
    const out = extractableHtml(`${evil}<p>Tokyo</p>`);
    const elapsed = Date.now() - started;

    // 4s, not 2s. Locally this is ~0.4s and the unbounded version was ~6.1s, so the budget only has
    // to separate those two -- and a shared CI runner sits between them: 2s failed there at 2212ms
    // while the cap was working correctly. A perf assertion that fails on a slow runner teaches
    // people to re-run CI, which is worse than no assertion.
    expect(elapsed, `extractableHtml took ${elapsed}ms on 80k unclosed <style tokens; the input cap is not applied`).toBeLessThan(4000);
    expect(out.length).toBeLessThanOrEqual(60_000);
  });

  // The source cap must not become the binding constraint on ordinary pages: what a large
  // templated page strips down to has to stay above the OUTPUT cap, or truncation would start
  // deciding what the prompt sees instead of the 60k budget doing it.
  //
  // Asserted as "still fills the output cap", not "this specific prose survives" -- a first
  // version of this test put prose after 81k of boilerplate and failed, but on the pre-existing
  // 60k output slice rather than on the new truncation. That would have pinned the wrong thing.
  it('leaves a large templated page still filling the output cap', () => {
    const boiler = '<div class="wrapper"><span class="x">   </span></div>\n'.repeat(1500);

    const out = extractableHtml(`${boiler}<p>KubeCon Europe, Amsterdam</p>${boiler}`);

    expect(out.length, 'the source cap now binds before the output cap does').toBe(60_000);
  });

  // Prose EARLY in such a page -- where an event's own description sits -- must survive both caps.
  it('keeps prose that precedes the boilerplate', () => {
    const boiler = '<div class="wrapper"><span class="x">   </span></div>\n'.repeat(1500);

    expect(extractableHtml(`<p>KubeCon Europe, Amsterdam</p>${boiler}`)).toContain('Amsterdam');
  });

  // The JSON-LD matcher runs BEFORE the source cap, so it needs its own bound. Its lazy span makes
  // every UNMATCHED opening rescan the rest of the document — quadratic in the opening count, and
  // measured at ~7.7s for 40k openings. An earlier version of this file claimed this matcher was
  // "anchored and costs ~1ms": true against `<style` input, wrong for its own worst case.
  it('does not stall on a page full of unmatched json-ld openings', () => {
    // `'<script '` with NO `>` anywhere, which is the shape that actually stalls. An earlier
    // version of this test used `'<script type="application/ld+json">'.repeat(...)`: every token
    // contains `>`, so the greedy attribute span never backtracks, the count short-circuits at 65
    // openings, and the whole thing finished in 1ms — green while the production stall was intact.
    // On this input the same code path took ~13.5s across both JSON-LD passes.
    const evil = '<script '.repeat(50_000);

    const started = Date.now();
    const out = extractableHtml(`${evil}<p>Tokyo</p>`);
    const elapsed = Date.now() - started;

    // 4s for the same reason as the sibling test above: separate this from the ~13.5s the
    // unbounded attribute spans cost, with room for a loaded CI runner in between.
    expect(elapsed, `extractableHtml took ${elapsed}ms on 40k unmatched json-ld openings`).toBeLessThan(4000);
    expect(out.length).toBeLessThanOrEqual(60_000);
  });

  // At the FULL download ceiling, which is the largest body that can now reach this function.
  //
  // This is what makes `MAX_JSON_LD_SCAN_CHARS` honest about its own role: with the attribute
  // spans bounded the JSON-LD passes are LINEAR, so 5 MiB costs ~1s rather than growing
  // quadratically, and the 1 MiB scan cap is defence in depth rather than the thing holding this
  // up. Removing that cap alone does not fail a test, and the comment says so instead of implying
  // it is load-bearing.
  it('stays bounded at the full fetch ceiling', () => {
    const fiveMiB = '<script '.repeat((5 * 1024 * 1024) / 8);

    const started = Date.now();
    extractableHtml(fiveMiB);

    expect(Date.now() - started, 'the json-ld passes are not linear at the download ceiling').toBeLessThan(6000);
  });

  // The REMOVAL pass is capped like the two above it. A body with one valid block early and
  // unmatched openings past the cap used to send this pass over the whole 5 MiB -- 491ms versus
  // 99ms bounded. Not a stall on its own now that the attribute spans are bounded, but a cap that
  // one of three passes ignores stops being true the moment something else is relaxed.
  it('bounds the json-ld removal pass, not just the match', () => {
    const body = `<script type="application/ld+json">{"startDate":"2027-03-15"}</script>${'<script '.repeat((5 * 1024 * 1024) / 8)}`;

    const started = Date.now();
    const out = extractableHtml(body);

    expect(Date.now() - started, 'the removal pass scanned past MAX_JSON_LD_SCAN_CHARS').toBeLessThan(4000);
    // The block found inside the cap is still preserved -- bounding must not cost the extraction.
    expect(out).toContain('"startDate":"2027-03-15"');
  });

  // The closing-tag STRIP used `.replace(/<\/script[^>]*>$/i, '')` on the collected body: unanchored
  // at the front, with `[^>]*` running forward to the next `>` before `$` is tested. Every `</script`
  // literal the block's own close scan (`rawTextBlockEnd`) does NOT recognise as a real close -- its
  // `(?=[\s>])` lookahead rejects `</scriptx` -- is a fresh backtracking candidate for that regex.
  // A body of many `</scriptx` tokens followed by one lone `>` and then the real `</script>` makes
  // `rawTextBlockEnd` treat the whole thing as one element (every inner token fails its lookahead),
  // so the strip regex sees all of them as start candidates whose `[^>]*` must each scan forward to
  // that one inner `>` and then backtrack. Quadratic in the token count; GH-549 measured tens of
  // seconds on ~116k tokens. The fix slices the body up to the close position `rawTextBlockEnd`
  // already computed instead of re-finding and stripping the close tag with a regex.
  it('does not stall stripping a json-ld body full of near-miss close tokens', () => {
    // 100k, not 20k: at 20k tokens the OLD regex itself only took ~1.3-1.5s, well inside a 4s
    // budget -- three reviewers independently caught that the old code would pass this test too,
    // so it could not detect its own regression. 100k decoys (~900KB, still under the 1 MiB
    // MAX_SCAN_CHARS cap) pushed the old regex to ~46.5s measured directly against the fix's
    // slice-based version, which stays in the tens of milliseconds -- a budget comfortably between
    // the two, with room for a loaded CI runner.
    const decoys = '</scriptx'.repeat(100_000);
    const html = `<script type="application/ld+json">{"startDate":"2027-03-15"}${decoys}>REST</script><p>Tokyo</p>`;

    const started = Date.now();
    const out = extractableHtml(html);
    const elapsed = Date.now() - started;

    expect(elapsed, `extractableHtml took ${elapsed}ms stripping a json-ld body with 100k near-miss close tokens`).toBeLessThan(4000);
    expect(out).toContain('"startDate":"2027-03-15"');
    // The real closing tag must still be stripped out of the preserved json-ld.
    expect(out).not.toContain('</script>');
    expect(out).toContain('Tokyo');
  });

  // A flat `slice(0, MAX_SOURCE_CHARS)` cut whichever block 150k landed inside, taking its closing
  // tag with it -- the stripper then could not match, and 150k of CSS filled the budget as prose
  // while the text after it was lost. This is the fixed-slice failure the helper exists to fix,
  // recreated at a different offset, so it is pinned per strippable tag rather than once.
  describe.each([
    ['style', `<style>${'a'.repeat(160_000)}</style>`],
    ['script', `<script>${'x'.repeat(160_000)}</script>`],
    ['svg', `<svg>${'x'.repeat(160_000)}</svg>`],
  ])('keeps prose after a %s block that straddles the source cap', (tag, block) => {
    it('drops the block and keeps the text behind it', () => {
      const out = extractableHtml(`${block}<p>Tokyo</p>`);

      expect(out, `the ${tag} block survived the cap and filled the budget`).not.toContain(`<${tag}`);
      expect(out).toContain('Tokyo');
    });
  });

  // The budget is spent on PROSE, so text on both sides of a straddling block survives.
  it('keeps prose from before and after a straddling block', () => {
    const out = extractableHtml(`<p>Osaka</p><style>${'a'.repeat(160_000)}</style><p>Tokyo</p>`);

    expect(out).toContain('Osaka');
    expect(out).toContain('Tokyo');
  });

  // Skipping blocks whole must not become the new hazard: the walk searches forward for each
  // close, and a body whose blocks never close would run that search to EOF from every opening.
  // `indexOf` does not backtrack, so this is linear where the strippers are quadratic -- the same
  // input costs ~460s if the strippers ever see it unbounded.
  it('stays bounded when no strippable block ever closes', () => {
    const openings = '<script '.repeat((5 * 1024 * 1024) / 8);

    const started = Date.now();
    const out = extractableHtml(openings);

    expect(Date.now() - started, 'the prose-budget walk scanned quadratically').toBeLessThan(4000);
    expect(out.trim()).toBe('');
  });

  // The opening pattern and the strippers are both `/i`, so the close search must be too. A
  // case-sensitive search does not find `</SCRIPT>`, and the block is then treated as unclosed:
  // its CONTENTS are kept as prose and spend the budget, and on a large enough block they push the
  // real text out entirely. Uppercase tags are ordinary in CMS and legacy markup.
  //
  // The assertion is on the block CONTENTS, not on the trailing prose. A first draft asserted only
  // that `Tokyo` survived, which it does either way on a short block -- the test passed against a
  // deliberately case-sensitive search and proved nothing.
  describe.each([
    ['SCRIPT', '<SCRIPT>var leaked=1;</SCRIPT>', 'var leaked=1'],
    ['STYLE', '<STYLE>.leaked{color:red}</STYLE>', '.leaked'],
    ['SVG', '<SVG><desc>leaked</desc></SVG>', 'leaked'],
  ])('finds an uppercase </%s> close', (tag, block, contents) => {
    it('skips the block instead of keeping its contents as prose', () => {
      const out = extractableHtml(`${block}<p>Tokyo</p>${'word '.repeat(40_000)}`);

      expect(out, `the uppercase ${tag} block was treated as unclosed`).not.toContain(contents);
      expect(out).toContain('Tokyo');
    });
  });

  // The same defect at the scale where it also costs the prose: a large uppercase block treated as
  // unclosed fills the entire budget, and the text after it is gone.
  it('does not let an uppercase block consume the whole budget', () => {
    const out = extractableHtml(`<SCRIPT>${'x'.repeat(200_000)}</SCRIPT><p>Tokyo</p>`);

    expect(out).toContain('Tokyo');
  });

  // A self-closing `<svg/>` has no close tag. Returning early on "no close found" discarded every
  // word after an inline icon; inline icons sit between words on ordinary pages.
  it('keeps prose after a self-closing svg', () => {
    const out = extractableHtml(`<svg width="10" height="10"/><p>Tokyo</p>${'word '.repeat(40_000)}`);

    expect(out).toContain('Tokyo');
  });

  // A raw-text block that never closes takes the rest of the document with it, and MUST.
  //
  // An earlier revision skipped just the opening tag and kept walking, which reads as the
  // forgiving choice but is not: everything after an unclosed `<script>` is still script BODY, so
  // "keeping the prose" meant copying executable text into the extraction prompt. A 1.2 MiB script
  // whose close lay past the scan bound filled the entire 60k prompt with itself that way.
  //
  // The two cannot both hold -- that is the contradiction this replaced -- and this is the safe
  // half: a page whose script never closes is malformed, and losing its tail costs a page that was
  // already unparseable, while the other choice costs every well-formed page that hits the bound.
  it('drops the remainder of a raw-text block that never closes', () => {
    const out = extractableHtml(`<script>x<p>Tokyo</p>${'word '.repeat(40_000)}`);

    expect(out).not.toContain('Tokyo');
  });

  // The consequence that matters, stated as its own case: a block whose close lies beyond
  // `MAX_SCAN_CHARS` is unclosed as far as this function can prove, so its body never becomes
  // prose. This is the case Copilot reported against the previous revision.
  it('does not copy a raw-text body that straddles the scan bound', () => {
    const out = extractableHtml(`<script>${'x'.repeat(1_200_000)}</script><p>Tokyo</p>`);

    expect(out, 'a 1.2 MiB script body reached the extraction prompt').not.toContain('xxxxx');
  });

  // Self-closing tags must be detected from the OPENING tag, not by failing to find a close.
  // Searching for an absent close runs to the scan bound from every icon -- 100k inline `<svg/>`
  // cost ~5s that way, against ~8ms here. Guards the fix for the previous test from regressing
  // into a performance bug.
  it('stays linear on a page dense with self-closing svgs', () => {
    const body = `${'<svg/>'.repeat(100_000)}<p>Tokyo</p>${'word '.repeat(40_000)}`;

    const started = Date.now();
    const out = extractableHtml(body);

    expect(Date.now() - started, 'the self-closing path searched for an absent close tag').toBeLessThan(2000);
    expect(out).toContain('Tokyo');
  });

  // The strippers replace each block with `' '`. The walk must too, or the same markup produces
  // different words depending only on whether the page was above or below the cap.
  it('leaves a separator where a skipped block was', () => {
    const out = extractableHtml(`Held in Tokyo<style>.a{}</style>Japan, March 15 2027.${'word '.repeat(40_000)}`);

    expect(out).toMatch(/Tokyo\s+Japan/);
  });

  // The close search must require the same boundary the strippers do. Without `(?=[\s>])`,
  // `</scriptx>` was accepted as the end of `<script>`, so everything from the decoy to the real
  // close -- still script body -- was kept as prose and spent the budget.
  describe.each([
    ['script', '<script>var leaked=1;</scriptx>DECOYED BODY</script>', 'DECOYED BODY'],
    ['style', '<style>.a{}</stylesheet>DECOYED CSS</style>', 'DECOYED CSS'],
    ['svg', '<svg><x/></svgx>DECOYED SVG</svg>', 'DECOYED SVG'],
  ])('rejects a decoy close for %s', (tag, block, decoyed) => {
    it('does not treat a longer tag name as the end of the block', () => {
      const out = extractableHtml(`${block}<p>Tokyo</p>${'word '.repeat(40_000)}`);

      expect(out, `a decoy close ended the ${tag} block early`).not.toContain(decoyed);
      expect(out).toContain('Tokyo');
    });
  });

  // The boundary must not reject LEGITIMATE closes: `</script >` carries trailing whitespace and
  // is what the stripper below already accepts.
  it('still finds a close that carries trailing whitespace', () => {
    const out = extractableHtml(`<script>x</script ><p>Tokyo</p>${'word '.repeat(40_000)}`);

    expect(out).not.toContain('<script');
    expect(out).toContain('Tokyo');
  });

  // `<svg>` is the one strippable element that NESTS, and a non-greedy regex stops at the FIRST
  // close -- leaving the rest of the outer element as prose, which reaches the extraction prompt.
  // This is true below the source cap too, so it is not something the walk can compensate for.
  describe.each([
    ['one level', '<svg><svg>x</svg><text>SECRET</text></svg>'],
    ['two levels', '<svg><svg><svg>x</svg></svg><text>SECRET</text></svg>'],
    ['nested with a self-closing sibling', '<svg><svg/><text>SECRET</text></svg>'],
  ])('strips a nested svg (%s)', (_label, block) => {
    it('does not leave the outer body behind', () => {
      expect(extractableHtml(`${block}<p>Tokyo</p>`)).not.toContain('SECRET');
    });
  });

  // Depth tracking must not swallow what follows a well-formed element, nor treat a self-closing
  // icon as an unbalanced open -- that would leave the scan permanently nested and drop the page.
  it('keeps prose between and after svg blocks', () => {
    const out = extractableHtml('<svg>a</svg>Held in<svg/>Tokyo, March 2027.');

    expect(out).toContain('Held in');
    expect(out).toContain('Tokyo');
  });

  // An svg that never closes: drop what it opened rather than letting raw markup through, which
  // is how the walk treats an unclosed block too.
  it('drops the remainder of an svg that never closes', () => {
    expect(extractableHtml('<svg><text>SECRET</text>')).not.toContain('SECRET');
  });

  // `<svg>` legitimately contains `<style>` -- exported icons and maps do it routinely -- so the
  // walk's close search must bound at the next opening of the SAME tag, not of any strippable tag.
  // Bounding at any opening treated such an svg as unclosed and kept its markup as prose.
  it('does not treat an svg containing a style block as unclosed', () => {
    const icon = '<svg viewBox="0 0 10 10"><style>.c{fill:red}</style><path d="M0 0"/></svg>';

    const out = extractableHtml(`${icon}<p>Tokyo</p>${'word '.repeat(40_000)}`);

    expect(out, 'the nested style ended the svg early').not.toContain('M0 0');
    expect(out).toContain('Tokyo');
  });

  // Same defect reached through a raw-text body: a script whose CONTENT mentions another tag.
  it('does not end a script at a tag name inside its own body', () => {
    const body = `<script>const tpl = '<style>'; SECRET_SCRIPT_TEXT;</script><p>Tokyo</p>${'word '.repeat(40_000)}`;

    const out = extractableHtml(body);

    expect(out).not.toContain('SECRET_SCRIPT_TEXT');
    expect(out).toContain('Tokyo');
  });

  // The nested-svg cases above are all SHORT, so they exercise the stripper and never reach
  // `boundedSource`. Above the source cap the walk decides where a block ends, and bounding svg
  // like a raw-text element made a nested one look unclosed: the walk skipped only the opening
  // tags and copied the outer tail through, where the stripper saw an unmatched close and left the
  // body in the prompt. These force the capped path.
  describe.each([
    ['one level', '<svg><svg>x</svg><text>SECRET</text></svg>'],
    ['two levels', '<svg><svg><svg>x</svg></svg><text>SECRET</text></svg>'],
    ['uppercase', '<SVG><SVG>x</SVG><text>SECRET</text></SVG>'],
  ])('strips a nested svg above the source cap (%s)', (_label, block) => {
    it('does not leak the outer body through the walk', () => {
      const out = extractableHtml(`${block}<p>Tokyo</p>${'word '.repeat(40_000)}`);

      expect(out, 'the nested svg was treated as unclosed by the walk').not.toContain('SECRET');
      expect(out).toContain('Tokyo');
    });
  });

  // An svg that never closes: everything after it is still inside the element, so the walk must
  // drop the remainder rather than copy markup through for the stripper to find unmatched.
  it('drops the remainder of an unclosed svg above the source cap', () => {
    const out = extractableHtml(`<svg><text>SECRET</text><p>Tokyo</p>${'word '.repeat(40_000)}`);

    expect(out).not.toContain('SECRET');
  });

  // Depth tracking must not swallow a well-formed block's siblings or its trailing prose.
  it('keeps prose after a nested svg above the source cap', () => {
    const out = extractableHtml(`Held in Tokyo<svg><svg>a</svg>b</svg>Japan.${'word '.repeat(40_000)}`);

    expect(out).toMatch(/Tokyo\s+Japan/);
  });

  // A commented-out `<svg` or `<script` is not markup, but the walk cannot tell: it sees the token,
  // treats it as a block opening, and hunts for a close that never comes -- taking the rest of the
  // page with it. Comments are therefore removed before the cap and before any tag-aware pass.
  describe.each([
    ['svg', '<!-- <svg placeholder -->'],
    ['script', '<!-- <script src="x" -->'],
    ['style', '<!-- <style media="print" -->'],
  ])('a commented-out %s opening', (tag, comment) => {
    it('does not end the document', () => {
      const out = extractableHtml(`${comment}<p>Tokyo</p>${'word '.repeat(40_000)}`);

      expect(out, `the commented ${tag} token was walked as real markup`).toContain('Tokyo');
    });
  });

  it('drops what a comment contains', () => {
    expect(extractableHtml(`<!-- SECRET --><p>Tokyo</p>${'word '.repeat(40_000)}`)).not.toContain('SECRET');
  });

  // Removing comments first must not cost the raw-text case: `<!--` inside a script STRING is not
  // a comment, and treating it as an unterminated one would swallow the rest of the page. The
  // remainder is left in place instead -- the script block is stripped downstream anyway.
  it('keeps prose after an unterminated comment token', () => {
    const out = extractableHtml(`<script>var a = "<!-- x";</script><p>Tokyo</p>${'word '.repeat(40_000)}`);

    expect(out).toContain('Tokyo');
  });

  // The comment pass runs BEFORE the source cap, so it must not backtrack. A lazy
  // `<!--[\s\S]*?-->` rescans to end of input from every unmatched `<!-- ` -- 67ms/248ms/996ms/
  // 3987ms at 50k/100k/200k/400k, and ~27s on 1 MiB even with the input bounded, because the bound
  // limits what it sees and not how many times it rescans that. `indexOf` does neither.
  it('stays linear on a page dense with unterminated comment openings', () => {
    const body = '<!-- '.repeat((5 * 1024 * 1024) / 5);

    const started = Date.now();
    extractableHtml(body);

    expect(Date.now() - started, 'the comment pass backtracked').toBeLessThan(2000);
  });

  // `stripSvgBlocks` depth-tracks but has no notion of raw text, so an `<svg` token inside a
  // script STRING opened a block that never closed and took the rest of the page with it. Script
  // and style are therefore removed before the svg pass. The walk already skips raw-text blocks
  // whole, which is why this only bit inputs under the source cap.
  it('does not open an svg block on a tag name inside a script string', () => {
    const out = extractableHtml(`<script>el.innerHTML = "<svg viewBox='0 0 16 16'>" + paths;</script><p>Tokyo</p>`);

    expect(out, 'the svg token inside the script body was treated as markup').toContain('Tokyo');
  });

  // A capped attribute span silently failed to recognise a root `<svg>` carrying more than 512
  // characters of attributes -- ordinary in Illustrator exports and chart roots -- so the whole
  // element survived into the prompt. Removing the cap is not the fix: `[^>]*>` backtracks across
  // the document on unmatched `<svg ` tokens. The tag END is found with `indexOf` instead, which
  // has neither failure.
  describe.each([
    ['under the source cap', ''],
    ['above the source cap', 'word '.repeat(40_000)],
  ])('an svg whose open tag exceeds 512 characters of attributes (%s)', (_label, padding) => {
    it('is still recognised and stripped', () => {
      const long = `<svg class="${'c'.repeat(600)}"><text>SECRET</text></svg>`;

      const out = extractableHtml(`${long}<p>Tokyo</p>${padding}`);

      expect(out, 'the long-attribute svg was not recognised').not.toContain('SECRET');
      expect(out).toContain('Tokyo');
    });
  });

  // The tag scan must stay linear: an unbounded attribute span ran for over ten minutes here.
  it('stays linear on a page dense with unmatched svg openings', () => {
    const body = '<svg '.repeat((5 * 1024 * 1024) / 5);

    const started = Date.now();
    extractableHtml(body);

    expect(Date.now() - started, 'the svg tag scan backtracked').toBeLessThan(2000);
  });

  // A `<!--` inside a script body is raw TEXT, not a comment. Recognising it as one paired it with
  // the next real `-->` far below and deleted everything between -- the script's own close tag and
  // the page's prose along with it.
  it('does not pair a comment marker inside a script with a later real close', () => {
    const out = extractableHtml(`<script>const marker='<!--'</script><p>Tokyo</p><!-- footer -->`);

    expect(out, 'the marker inside the script body was read as a comment').toContain('Tokyo');
    expect(out).not.toContain('marker');
  });

  // Commented-out schema is disabled markup. Collecting it fed the model a stale event's dates
  // alongside the live ones, and the stale set could win.
  it('ignores json-ld inside a comment while keeping the live block', () => {
    const stale = '<!-- <script type="application/ld+json">{"startDate":"1999-01-01"}</script> -->';
    const live = '<script type="application/ld+json">{"startDate":"2027-03-15"}</script>';

    const out = extractableHtml(`${stale}${live}<p>Tokyo</p>`);

    expect(out).toContain('2027-03-15');
    expect(out, 'commented-out schema reached the prompt').not.toContain('1999-01-01');
  });

  // One scan means one answer. These are the shapes that used to make two passes disagree; each
  // was a separate defect before the passes were merged.
  describe.each([
    ['a comment containing an svg opening', `<!-- <svg placeholder --><p>Tokyo</p>`, 'placeholder'],
    ['a comment containing a script opening', `<!-- <script src="x" --><p>Tokyo</p>`, 'src='],
    ['an svg token inside a script string', `<script>el.innerHTML = "<svg viewBox='0 0'>" + p;</script><p>Tokyo</p>`, 'innerHTML'],
    ['a style token inside a script string', `<script>const t = '<style>';</script><p>Tokyo</p>`, 'const t'],
  ])('resolves %s in a single pass', (_label, body, markup) => {
    it('keeps the prose and drops the markup', () => {
      const out = extractableHtml(body);

      expect(out).toContain('Tokyo');
      expect(out).not.toContain(markup);
    });
  });

  // The prose budget must not stop the scan. Merging the old passes into one loop coupled them,
  // so a `ld+json` block sitting after 150k of prose was never reached -- and which facts the
  // extraction received then depended on where in the page the schema happened to sit. Footer
  // schema is ordinary, so this is the common half of that split, not the rare one.
  describe.each([
    ['one long run between two blocks', `<style>.a{}</style>${'word '.repeat(40_000)}<style>.b{}</style>`],
    ['many small blocks', `${'<style>.a{}</style>' + 'word '.repeat(200)}`.repeat(200)],
  ])('json-ld that follows a full prose budget (%s)', (_label, prefix) => {
    it('is still collected', () => {
      const out = extractableHtml(`${prefix}<script type="application/ld+json">{"startDate":"2027-03-15"}</script>`);

      expect(out, 'the prose budget terminated the scan before the schema').toContain('2027-03-15');
    });
  });

  // The slash is IGNORED on HTML raw-text elements: a browser reads `<script/>body</script>` as a
  // script whose content is `body`. Treating it as an empty element resumed prose extraction at
  // once and sent that body -- and its closing tag -- to the prompt. Only `svg`, which is foreign
  // content, is genuinely self-closing.
  describe.each([
    ['script', '<script/>SECRET_BODY</script>', 'SECRET_BODY'],
    ['style', '<style/>.secret{color:red}</style>', '.secret'],
  ])('a slash-closed %s is not an empty element', (tag, block, hidden) => {
    it('keeps its content out of the prompt', () => {
      const out = extractableHtml(`${block}<p>Tokyo</p>`);

      expect(out, `the slash-closed ${tag} body reached the prompt`).not.toContain(hidden);
      expect(out).toContain('Tokyo');
    });
  });

  // The other half: `svg` IS self-closing, so this must not regress into treating `<svg/>` as an
  // element that swallows the rest of the page.
  it('still treats a slash-closed svg as an empty element', () => {
    expect(extractableHtml('<svg/><p>Tokyo</p>')).toContain('Tokyo');
  });

  // A commented `<svg>` or `</svg>` INSIDE an svg is text, not a tag. The depth scan runs beneath
  // the main loop, which already consumes comments, so it has to do the same -- otherwise the two
  // readers disagree, which is the defect class the single scan exists to remove, reappearing one
  // level down. It broke both ways: a commented OPENING left the element looking unclosed and
  // dropped every word after it; a commented CLOSE ended it early and leaked the real body.
  it('does not count a commented svg opening as nesting', () => {
    const out = extractableHtml('<svg><!-- <svg> --></svg><p>Event details</p>');

    expect(out, 'the commented opening left the svg looking unclosed').toContain('Event details');
  });

  it('does not let a commented svg close end the element early', () => {
    const out = extractableHtml('<svg><!-- </svg> --><text>SECRET</text></svg><p>Tokyo</p>');

    expect(out, 'the commented close ended the svg early').not.toContain('SECRET');
    expect(out).toContain('Tokyo');
  });

  // Real nesting must still count, or the fix above becomes a way to smuggle markup through.
  it('still counts real nesting alongside a comment', () => {
    const out = extractableHtml('<svg><!-- x --><svg>y</svg><text>SECRET</text></svg><p>Tokyo</p>');

    expect(out).not.toContain('SECRET');
    expect(out).toContain('Tokyo');
  });

  // `>` is ordinary inside an attribute value, so the tag scan has to know when it is inside one.
  // A plain `indexOf('>')` ended the tag early, the self-closing check then read the wrong
  // character, the element looked unclosed, and every following word was dropped.
  describe.each([
    ['self-closing', '<svg aria-label="next >"/>'],
    ['with a close tag', '<svg aria-label="a > b"><path/></svg>'],
  ])('an svg with a > inside an attribute (%s)', (_label, block) => {
    it('does not end the tag early', () => {
      expect(extractableHtml(`${block}<p>Tokyo</p>`), 'the attribute > ended the tag').toContain('Tokyo');
    });
  });

  // Inside an svg, a `<!--` or a tag-like token can be the CONTENT of a nested raw-text element
  // rather than markup. Counting those broke the depth in both directions.
  it('does not treat a comment marker inside a nested style as a comment', () => {
    const out = extractableHtml('<svg><style>a{content:"<!--"}</style><path/></svg><p>Tokyo</p>');

    expect(out).toContain('Tokyo');
  });

  it('does not let a close tag inside a nested style end the svg', () => {
    const out = extractableHtml('<svg><style>a{content:"</svg>"}</style><text>SECRET</text></svg><p>Tokyo</p>');

    expect(out, 'the css string ended the svg early').not.toContain('SECRET');
    expect(out).toContain('Tokyo');
  });

  // A `type` attribute mentioned inside ANOTHER attribute's value is not a type declaration.
  it('does not classify a script as json-ld from text inside another attribute', () => {
    const out = extractableHtml(`<script data-note=" type='application/ld+json'">alert(1)</script><p>Tokyo</p>`);

    expect(out, 'a quoted attribute value was read as the type attribute').not.toContain('alert(1)');
    expect(out).toContain('Tokyo');
  });

  // The inert walk carries a forward cursor and bounds each search to the window it needs. Both
  // matter: re-deriving from the element start was quadratic on NESTING (6.4s at 1k levels), and
  // an unbounded lookahead was quadratic on SIBLINGS (24.7s on 5 MiB of ordinary svg markup).
  it('stays linear across many sibling svg elements', () => {
    const body = '<svg><text>x</text></svg>'.repeat(32_000);

    const started = Date.now();
    extractableHtml(body);

    expect(Date.now() - started, 'the inert walk scanned past its window').toBeLessThan(2000);
  });

  it('stays linear on deeply nested svg carrying comments', () => {
    const body = `${'<svg><!-- x -->'.repeat(8_000)}y${'</svg>'.repeat(8_000)}`;

    const started = Date.now();
    extractableHtml(body);

    expect(Date.now() - started, 'the inert walk re-derived regions per tag').toBeLessThan(2000);
  });

  // HTML permits unquoted attribute values, so the JSON-LD test must accept all three forms. Only
  // the quoted ones were recognised, and an unquoted block was stripped as an ordinary script --
  // losing exactly the structured data the extraction is for.
  describe.each([
    ['double-quoted', '<script type="application/ld+json">'],
    ['single-quoted', "<script type='application/ld+json'>"],
    ['unquoted', '<script type=application/ld+json>'],
  ])('json-ld declared with a %s type', (_label, open) => {
    it('is collected', () => {
      const out = extractableHtml(`${open}{"startDate":"2027-03-15"}</script><p>Tokyo</p>`);

      expect(out).toContain('2027-03-15');
    });
  });

  // Widening to unquoted must not widen to the wrong things.
  it('does not collect a script whose unquoted type is something else', () => {
    const out = extractableHtml(`<script type=text/javascript>{"startDate":"2027-03-15"}</script><p>Tokyo</p>`);

    expect(out).not.toContain('2027-03-15');
  });

  it('does not collect an unquoted type mentioned inside another attribute', () => {
    const out = extractableHtml(`<script data-note=" type=application/ld+json">alert(1)</script><p>Tokyo</p>`);

    expect(out).not.toContain('alert(1)');
    expect(out).toContain('Tokyo');
  });

  // Inside an `<svg>` the content is FOREIGN, where a slash really does close the element --
  // unlike the HTML raw-text rule applied at the top level. Treating `<style/>` as unclosed there
  // reported the whole graphic unclosed and dropped every word after it.
  describe.each([
    ['style', '<svg><style/><path/></svg>'],
    ['script', '<svg><script/><path/></svg>'],
  ])('a self-closing %s inside an svg', (tag, block) => {
    it('does not make the graphic look unclosed', () => {
      expect(extractableHtml(`${block}<p>Tokyo</p>`), `the self-closing ${tag} swallowed the page`).toContain('Tokyo');
    });
  });

  // The existing linearity tests keep an svg token BETWEEN the inert regions, so the walk's window
  // shrinks each iteration and they stayed green at ~5ms while this shape stalled. Many regions
  // inside ONE element is the case that does not shrink -- the searches have to RESUME rather than
  // restart, or N regions cost O(N x window).
  it('stays linear on one svg holding many comments', () => {
    const body = `<svg>${'<!---->'.repeat(80_000)}<path/></svg><p>Tokyo</p>`;

    const started = Date.now();
    const out = extractableHtml(body);

    expect(Date.now() - started, 'the inert walk restarted its searches per region').toBeLessThan(2000);
    expect(out).toContain('Tokyo');
  });

  // Same shape for the attribute walk: one tag with very many attributes. An unanchored test at
  // each boundary re-scanned the whole tag remainder, so this cost ~18s at the 1 MiB scan bound.
  it('stays linear on a script tag carrying many attributes', () => {
    const body = `<script ${'a '.repeat(200_000)}>x</script><p>Tokyo</p>`;

    const started = Date.now();
    const out = extractableHtml(body);

    expect(Date.now() - started, 'the attribute test scanned the tag remainder per boundary').toBeLessThan(2000);
    expect(out).toContain('Tokyo');
  });

  // A quote only OPENS an attribute value when it follows `=`. Entering quote mode on ANY quote
  // made a stray apostrophe in an unquoted value -- `<svg data-x=it's>` -- open a phantom value
  // that ran to the next matching quote anywhere in the document, so the tag never ended and the
  // page tail was dropped. WHATWG puts such a quote into the value and lets `>` still close.
  it('does not open a quoted value on an apostrophe in an unquoted attribute', () => {
    const out = extractableHtml(`<svg data-x=it's><text>SECRET</text></svg><p>Tokyo's venue</p>`);

    expect(out, 'a stray apostrophe swallowed the rest of the page').toContain('Tokyo');
    expect(out).not.toContain('SECRET');
  });

  // The inert-region search must skip candidates inside an attribute VALUE, like the tag scan and
  // the json-ld test already do. A `<script`/`<style`/`<!--` written in an attribute is text: read
  // as a real opening, its close is never found and the page tail goes with it.
  describe.each([
    ['a script token', '<svg><g data-x="<script>"/><svg>a</svg>b</svg>'],
    ['a style token', '<svg><g data-x="<style>"/><path/></svg>'],
    ['a comment token', '<svg><g data-x="<!--"/><path/></svg>'],
  ])('%s inside an svg attribute value', (_label, block) => {
    it('is not treated as an inert opening', () => {
      expect(extractableHtml(`${block}<p>Tokyo</p>`), 'an attribute value ended the svg walk').toContain('Tokyo');
    });
  });

  // The reviewer's packed shapes: one inert kind inside ONE `<svg>`, so the window grows. The
  // sibling and nesting tests keep an svg token between regions and stay green while these fail.
  describe.each([
    ['comments', `<svg>${'<!-- c -->'.repeat(104_850)}</svg>`],
    ['raw text', `<svg>${'<style>a</style>'.repeat(65_530)}</svg>`],
  ])('an svg packed with %s', (_label, body) => {
    it('stays linear', () => {
      const started = Date.now();
      extractableHtml(body);

      expect(Date.now() - started, 'the inert walk rescanned its window per region').toBeLessThan(3000);
    });
  });

  // Each unit is exactly one inert lookahead step (4096 - 8 chars), so every window the walk takes
  // starts just before an attribute value packed with candidates. Deciding whether each candidate
  // sat inside the value by rescanning the window from its start cost about a second on this
  // page; one forward pass costs a few milliseconds. The bound sits far from both and below the
  // scan's own 500 ms time budget, so it catches the rescan even with the budget removed; `Tokyo`
  // catches it with the budget in place, since the scan then stops before reaching it.
  describe.each([
    ['comment', '<!--'],
    ['style', '<style '],
    ['script', '<script '],
  ])('an svg whose attribute values are packed with %s openings', (_label, token) => {
    it('is searched in one pass per window', () => {
      const room = 4088 - '<g a=""/>'.length;
      const unit = `<g a="${token.repeat(Math.floor(room / token.length))}${'z'.repeat(room % token.length)}"/>`;
      const html = `<svg>${unit.repeat(250)}</svg><p>Tokyo</p>`;

      const started = Date.now();
      const out = extractableHtml(html);
      const elapsed = Date.now() - started;

      expect(elapsed, `extractableHtml took ${elapsed}ms on quoted ${token} candidates`).toBeLessThan(400);
      expect(out).toContain('Tokyo');
    });
  });

  // The scan's time budget, driven by a fake clock: the first reading sets the deadline and every
  // reading after `tripAfter` is past it.
  describe('when the scan runs out of time', () => {
    const tripClockAfter = (tripAfter: number) => {
      let readings = 0;
      return vi.spyOn(performance, 'now').mockImplementation(() => (readings++ < tripAfter ? 0 : Number.MAX_SAFE_INTEGER));
    };

    beforeEach(() => {
      logger.debug.mockClear();
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    const expectTimeoutLogged = () =>
      expect(logger.debug).toHaveBeenCalledWith(undefined, 'campaign_page_scan', expect.any(String), expect.objectContaining({ budget_ms: 500 }));

    it('keeps the prose read so far and stops', () => {
      tripClockAfter(10);

      const out = extractableHtml(`<p>early</p>${'<i>'.repeat(100)}<p>late</p>`);

      expect(out).toContain('early');
      expect(out).not.toContain('late');
      expectTimeoutLogged();
    });

    it('logs nothing when the scan finishes in time', () => {
      extractableHtml('<p>before</p><svg><style>a</style></svg><p>after</p>');

      expect(logger.debug).not.toHaveBeenCalledWith(undefined, 'campaign_page_scan', expect.anything(), expect.anything());
    });

    it('drops an svg it could not finish walking, with everything after it', () => {
      tripClockAfter(20);

      const nested = '<svg><style>INSIDE</style></svg>'.repeat(50);
      const out = extractableHtml(`<p>before</p><svg>${nested}</svg><p>after</p>`);

      expect(out).toContain('before');
      expect(out).not.toContain('INSIDE');
      expect(out).not.toContain('after');
      expectTimeoutLogged();
    });
  });

  it('returns an empty string for input that is entirely strippable', () => {
    expect(extractableHtml('<style>.a{color:red}</style>').trim()).toBe('');
  });
});

/**
 * The HubSpot campaign lookup. Two contracts are load-bearing and neither is visible from the
 * shape of the result: a token this code did not receive from HubSpot must never be invented,
 * and a capped search must say so rather than pass as proof of absence.
 */
describe('CampaignProxyService HubSpot campaign lookup', () => {
  let service: CampaignProxyService;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    service = new CampaignProxyService();
    // Every test in this block MUST have the stub installed before it runs. `hubspotSearchCampaign`
    // calls the real global fetch, so a test sitting outside this beforeEach would reach HubSpot
    // for real on any machine with HUBSPOT_ACCESS_TOKEN set.
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('HUBSPOT_ACCESS_TOKEN', 'test-hs-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function hsResponds(body: unknown): void {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
  }

  it('reports a campaign with no hs_utm as having no token, rather than inventing one', async () => {
    // `${id}-${name}` is not a token HubSpot ever issued. A link built from it attributes traffic
    // to a campaign HubSpot cannot report on, so the spend LOOKS tracked while the attribution
    // goes nowhere — strictly worse than saying the token is absent.
    hsResponds({ total: 1, results: [{ id: '42', properties: { hs_name: 'KubeCon EU 2026' } }] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    expect(result.hs_utm).toBeNull();
    expect(JSON.stringify(result)).not.toContain('42-KubeCon');
    // And it is not offered as a selectable alternative either: the picker writes the chosen
    // token into the field, so a tokenless row has nothing to select.
    expect(result.all_matches).toEqual([]);
  });

  it.each([
    ['omits utm_campaign entirely when HubSpot issued no token', undefined, false],
    ['carries a real token through', 'kubecon-na-2026', true],
  ])('%s', (_label, hsToken, expectPresent) => {
    // `body.hsToken || slug` fabricated a plausible event-slug token HubSpot never minted -- the
    // exact behavior this cutover removes from the LOOKUP path, reinstated one layer down in
    // the tracking URL where it is harder to see. A fabricated token is indistinguishable from a
    // real one and attributes traffic to a campaign HubSpot cannot report on; an absent
    // parameter is visibly absent and reads as untagged rather than mis-tagged.
    const url = buildFinalUrl(
      { registrationUrl: 'https://events.example.com/kubecon', eventName: 'KubeCon NA 2026', eventSlug: 'kubecon-na-2026', hsToken } as never,
      'search'
    );

    expect(url.includes('utm_campaign='), 'utm_campaign presence').toBe(expectPresent);
    if (expectPresent) expect(url).toContain('utm_campaign=kubecon-na-2026');
    // utm_term legitimately carries the slug, so the assertion above must be on the PARAMETER.
    expect(url).toContain('utm_term=kubecon-na-2026');
  });

  it("does not take another campaign's token after creating one", async () => {
    // The create path follows up with a FUZZY name search at limit:1, so results[0] is whatever
    // HubSpot ranked first for that name -- on a portal with an older similarly named campaign,
    // that is not the campaign just created. Taking it assigned the OLD campaign's token and id
    // to the NEW one, so the new campaign's links would have reported into the old campaign's
    // attribution. Only the row carrying our uuid can describe our campaign.
    fetchMock
      // 1. the create itself
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'new-uuid' }), text: async () => '{}' })
      // 2. the follow-up search returns an OLDER campaign of a similar name
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ results: [{ id: 'old-uuid', properties: { hs_utm: 'someone-elses-token' } }] }),
        text: async () => '{}',
      });

    const result = await service.createHubSpotUtm(req, 'KubeCon NA 2026');

    expect(result.hs_utm, "took another campaign's UTM token").not.toBe('someone-elses-token');
    expect(result.hs_utm).toBeNull();
    expect(result.created).toBe(true);
  });

  it.each([
    ['no id at all', {}],
    ['a null id', { id: null }],
    ['a non-string id', { id: 12345 }],
    ['a blank id', { id: '   ' }],
  ])('refuses a create 2xx carrying %s rather than reporting a creation', async (_label, body) => {
    // dealako (#1923): the create response was read through `as { id: string }`, an unchecked
    // cast, so a malformed 2xx yielded `undefined` and this path went on to report a definite
    // creation off it. The campaign-service arm sits behind the same flag, and it already refuses
    // an id-less 2xx before claiming `created: true`.
    //
    // Deleting the guard and restoring the cast left the suite green, which is what this covers.
    // BOTH fetches are queued, even though the guard should stop at the first. Queueing only the
    // create made the revert fail on `Cannot read properties of undefined (reading 'catch')` --
    // the follow-up search getting no mock -- rather than on the creation claim. The test failed
    // either way, so it looked binding while pinning a mock-arity artifact instead of the guard
    // (dealako + asitha). With the search mocked, a reverted guard reaches the real path and the
    // assertion fails on what it is actually about.
    fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => body, text: async () => '{}' });
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ results: [] }), text: async () => '{}' });

    await expect(service.createHubSpotUtm(req, 'KubeCon NA 2026')).rejects.toThrow(/no usable campaign id/i);
  });

  it('still creates when the 2xx carries a usable id', async () => {
    // The guard must not become a blanket refusal: a well-formed create still goes through.
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ id: 'new-uuid' }), text: async () => '{}' }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ results: [{ id: 'new-uuid', properties: { hs_utm: 'kubecon-na-2026' } }] }),
      text: async () => '{}',
    });

    const result = await service.createHubSpotUtm(req, 'KubeCon NA 2026');

    expect(result.created).toBe(true);
    expect(result.hs_utm).toBe('kubecon-na-2026');
  });

  it('refuses to auto-apply when two candidates tie on score', async () => {
    // scoreCampaignName now compares NORMALISED names, so two campaigns differing only by
    // whitespace score the SAME where the double-space row used to lose outright. `sort` is
    // stable, so matches[0] is then whichever row HubSpot returned first -- an ordering that says
    // nothing about relevance -- and the planning tab writes a `found` token straight into the
    // event's links with no operator step.
    //
    // This is the PRODUCTION DEFAULT path (LFX_CUTOVER_CAMPAIGN_SERVICE_HUBSPOT_UTM ships false),
    // so it needs the same gate the mapper path has rather than a tie-break from HubSpot's order.
    hsResponds({
      total: 2,
      results: [
        { id: '1', properties: { hs_name: 'KubeCon  NA 2026', hs_utm: 'wrong-token' } },
        { id: '2', properties: { hs_name: 'KubeCon NA 2026', hs_utm: 'right-token' } },
      ],
    });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon NA 2026');

    expect(result.found, 'auto-applied a token on a tie decided by HubSpot row order').toBe(false);
    expect(result.hs_utm).toBeNull();
    // Both still travel so the operator can pick.
    expect(result.all_matches).toHaveLength(2);
    expect(result.inconclusive).toBe(true);
  });

  it('withholds a tokenless found from a client that does not declare the capability', async () => {
    // An EXACT match that carries no UTM token. This path reports it as `found: true` with a null
    // token -- a tokenless campaign still counts as a match, which is what suppresses the
    // duplicate create -- but the PREVIOUS bundle branches on `found && hs_utm` and reads
    // anything else as absence, so it offers Create for a campaign that already exists.
    //
    // Reachable on any rolling deploy (new replica set, no session affinity), and this is the
    // PRODUCTION DEFAULT path, so it is the one shipping today.
    hsResponds({ total: 1, results: [{ id: '7', properties: { hs_name: 'KubeCon EU 2026' } }] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    // Downgraded to a shape the old bundle CAN read...
    expect(result.found, 'a tokenless found reached a client that cannot parse it').toBe(false);
    expect(result.hs_utm).toBeNull();
    // ...but never as proven absence, which is what would license the create.
    expect(result.inconclusive, 'an existing campaign was reported as proven absence').toBe(true);
  });

  it('reports the tokenless found to a client that DOES declare the capability', async () => {
    hsResponds({ total: 1, results: [{ id: '7', properties: { hs_name: 'KubeCon EU 2026' } }] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026', true);

    expect(result.found).toBe(true);
    expect(result.hs_utm).toBeNull();
    expect(result.campaign_name).toBe('KubeCon EU 2026');
  });

  it('refuses a LONE weak match, matching the mapper path', async () => {
    // dealako (#2079): refusing ties alone still auto-applied a single weak match. One campaign
    // sharing one long word with the event name scores on containment and wins by default, and
    // the planning tab writes its UTM straight into the brief's links.
    //
    // The mapper path requires an exact NORMALISED match before `found: true`. Two paths behind
    // one flag must not disagree about what counts as a match, or flipping
    // LFX_CUTOVER_CAMPAIGN_SERVICE_HUBSPOT_UTM silently changes which campaign a brief attributes
    // to -- and this is the production default, so the weak answer is the one shipping today.
    hsResponds({ total: 1, results: [{ id: '9', properties: { hs_name: 'KubeCon EU 2025 Sponsor Booth', hs_utm: 'unrelated-token' } }] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon NA 2026');

    expect(result.found, 'auto-applied a weak single match the mapper path would refuse').toBe(false);
    expect(result.hs_utm).toBeNull();
    // The candidate still travels, so the operator can pick it deliberately.
    expect(result.all_matches).toHaveLength(1);
    expect(result.inconclusive).toBe(true);
  });

  it('carries a real hs_utm through untouched', async () => {
    // The other direction, so the guard above cannot be satisfied by nulling every token.
    hsResponds({ total: 1, results: [{ id: '42', properties: { hs_name: 'KubeCon EU 2026', hs_utm: 'kubecon-eu-2026' } }] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    expect(result.hs_utm).toBe('kubecon-eu-2026');
    expect(result.found).toBe(true);
  });

  it('does not create a second campaign when a tokenless one already exists', async () => {
    // The bug this guards: `found && hsUtm` skipped the create only when a token was PRESENT.
    // Once tokenless matches correctly return null, that condition became false for a campaign
    // that EXISTS -- so brief generation and the legacy create would make a duplicate for the
    // same event, every time they ran. Creating a second campaign is not a way to obtain the
    // first one's token.
    //
    // Driven through createCampaign with hsToken ABSENT, because that is the only route to the
    // module-private resolver -- and it is the route that would actually duplicate.
    hsResponds({ total: 1, results: [{ id: '42', properties: { hs_name: 'KubeCon EU 2026' } }] });

    await service.createCampaign(req, {
      eventName: 'KubeCon EU 2026',
      eventSlug: 'kubecon-eu-2026',
      platforms: ['microsoft-ads'],
    } as unknown as Parameters<typeof service.createCampaign>[1]);
    // The job runs detached; let its first await settle.
    await new Promise((r) => setTimeout(r, 0));

    const created = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/marketing/v3/campaigns'));
    expect(created, 'a campaign that already exists must not be created again').toHaveLength(0);
  });

  it('does not auto-create when the search was inconclusive but not truncated', async () => {
    // The guard has to ask the WIDER question. `capped` and `inconclusive` were one field until
    // `capped` was narrowed to truncation only -- and a search HubSpot answered IN FULL, whose
    // rows the local scorer rejected, reports `capped: false` while one of those rows may be
    // exactly the campaign a create would duplicate. Keying on `capped` here silently
    // reintroduced the duplicate-create bug.
    //
    // Total equals the returned count (not truncated), but the row does not score against the
    // query (inconclusive).
    hsResponds({ total: 1, results: [{ id: '42', properties: { hs_name: 'Totally Unrelated Thing', hs_utm: 'u' } }] });

    await service.createCampaign(req, {
      eventName: 'KubeCon EU 2026',
      eventSlug: 'kubecon-eu-2026',
      platforms: ['microsoft-ads'],
    } as unknown as Parameters<typeof service.createCampaign>[1]);
    await new Promise((r) => setTimeout(r, 0));

    const created = fetchMock.mock.calls.filter((c) => String(c[0]).includes('/marketing/v3/campaigns'));
    expect(created, 'auto-created a campaign on a search that settled nothing').toHaveLength(0);
  });

  it('asks HubSpot for its per-request maximum, not a smaller number', async () => {
    // The cap is part of the duplicate-avoidance contract: every row it omits is a campaign a
    // caller can duplicate, and a limit BELOW the API maximum makes `capped` fire on searches
    // HubSpot would happily have answered in full -- suppressing the create for no reason.
    // 200 since September 2024; nothing else asserted this, so lowering it was invisible.
    hsResponds({ total: 0, results: [] });

    await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    const body = JSON.parse(String((fetchMock.mock.calls[0][1] as { body: string }).body));
    expect(body.limit, 'asked HubSpot for fewer rows than it will return').toBe(200);
  });

  it('refuses a malformed 2xx rather than reading it as an empty search', async () => {
    // A body with no `results` array is a response we could not parse. Defaulting it to `[]`
    // turned that into an AUTHORITATIVE absence -- and absence is what the caller acts on by
    // creating a campaign, so a HubSpot hiccup became a duplicate.
    hsResponds({ total: 0 });

    await expect(service.lookupHubSpotUtm(req, 'KubeCon EU 2026')).rejects.toThrow(/malformed/i);
  });

  it('treats an absent total as unknown completeness, not zero', async () => {
    // Defaulting the total to 0 made `capped` false and reported the search as PROVEN complete,
    // which is precisely the licence to create.
    hsResponds({ results: [] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    expect(result.found).toBe(false);
    expect(result.capped, 'an unknown completeness read as proven-complete').toBe(true);
    expect(result.inconclusive).toBe(true);
  });

  it('reports capped when HubSpot matched more campaigns than it returned', async () => {
    hsResponds({ total: 250, results: [{ id: '1', properties: { hs_name: 'Unrelated', hs_utm: 'u' } }] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    expect(result.capped).toBe(true);
  });

  it('does not report capped on a complete result set', async () => {
    // Derived from HubSpot's total, not from the returned count: an exactly-full page and a
    // truncated one are the same length, and a warning that never clears is one operators learn
    // to ignore.
    hsResponds({ total: 0, results: [] });

    const result = await service.lookupHubSpotUtm(req, 'KubeCon EU 2026');

    expect(result.capped).toBe(false);
    expect(result.found).toBe(false);
  });
});

/**
 * `aiChatStream` used to throw `AI streaming request failed (${status})` and nothing else, while
 * its sibling `aiChat` carried the proxy's body. A 401 from the LiteLLM proxy therefore reached
 * the operator as a bare status, and took days to attribute (#3996).
 *
 * Each case asserts on **both** sinks, because the fix is a split and either half alone is the bug
 * back again: the proxy's body must reach `logger.warning`, which is where the operator reads it,
 * and must not reach the SSE `error` event, which is what the browser is handed.
 */
describe('CampaignProxyService streaming AI failures', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  const EXTRACTION = JSON.stringify({ name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026' });

  /**
   * The streaming call is told apart from every other AI call by `stream: true` in its own request
   * body — the one property only `aiChatStream` sets. Matching on call order instead would pin the
   * wrong request the moment a stage was added before the copy stage.
   *
   * `chatResponse` fails the non-streaming calls instead, which is how the `aiChat` half of the
   * shared helper is reached — the extraction stage is the first `aiChat` caller in `streamBrief`.
   */
  function stubAi(
    streamResponse: { ok: boolean; status: number; text?: string; body?: ReadableStream<Uint8Array> | null },
    apiKey = 'test-key',
    chatResponse?: { ok: boolean; status: number; text: string }
  ): CampaignProxyService {
    process.env['AI_PROXY_URL'] = 'https://ai.example.test/v1/chat';
    process.env['AI_API_KEY'] = apiKey;
    logger.warning.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: { body?: string }) => {
        if (String(init?.body ?? '').includes('"stream":true')) {
          return {
            ok: streamResponse.ok,
            status: streamResponse.status,
            text: async () => streamResponse.text ?? '',
            json: async () => ({}),
            body: streamResponse.body ?? null,
          };
        }
        if (chatResponse) {
          return { ok: chatResponse.ok, status: chatResponse.status, text: async () => chatResponse.text, json: async () => ({}), body: null };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ choices: [{ message: { content: EXTRACTION } }] }),
          body: null,
        };
      })
    );
    return new CampaignProxyService();
  }

  /**
   * Drains an SSE generator and returns its `error` event's payload — the exact string the browser
   * is handed. Takes the generator rather than the service so both `aiChatStream` callers can be
   * driven through it — a helper pinned to one caller leaves the other's logging unpinned.
   */
  async function errorEvent(gen: AsyncGenerator<{ type: string; data: unknown }>): Promise<string> {
    const events: { type: string; data: unknown }[] = [];
    for await (const e of gen) events.push(e);
    return String(events.find((e) => e.type === 'error')?.data ?? '');
  }

  function briefStream(service: CampaignProxyService): AsyncGenerator<{ type: string; data: unknown }> {
    return service.streamBrief(req, { url: 'https://events.example.com/kubecon-eu-2026', platforms: ['google-ads'] }, new AbortController().signal);
  }

  function refineStream(service: CampaignProxyService): AsyncGenerator<{ type: string; data: unknown }> {
    return service.streamRefinedBrief(
      req,
      { currentCopy: { headlines: ['Attend KubeCon EU 2026'] }, currentKeywords: [], feedback: 'Make the headlines shorter.', platforms: ['google-ads'] },
      new AbortController().signal
    );
  }

  /** The `err` handed to `logger.warning` under `operation`, as the message the log line will carry. */
  function loggedMessage(operation: string): string {
    const call = logger.warning.mock.calls.find((c: unknown[]) => c[1] === operation);
    return String((call?.[3] as { err?: Error } | undefined)?.err?.message ?? '');
  }

  it('puts the proxy’s response body in the server log on a failed streaming request', async () => {
    const service = stubAi({ ok: false, status: 401, text: 'Invalid proxy credential for host litellm.example.test' });

    const browserMessage = await errorEvent(briefStream(service));

    // The host and the word "credential" are the whole point: a bare `(401)` names neither, and
    // naming them is what turns a multi-day diagnosis into a one-line read. This stage logged
    // nothing whatsoever before the fix, so the body had nowhere to land.
    expect(loggedMessage('campaign_brief_copy')).toBe('AI streaming request failed (401): Invalid proxy credential for host litellm.example.test');

    // …and the browser gets the status without the upstream's prose.
    expect(browserMessage).toBe('Ad copy generation failed: AI streaming request failed (401)');
  });

  it('keeps the proxy’s body out of the SSE event even when it holds a credential', async () => {
    const service = stubAi({ ok: false, status: 403, text: 'rejected Authorization: Bearer sk-live-abc+123' }, 'sk-live-abc+123');

    const browserMessage = await errorEvent(briefStream(service));

    expect(browserMessage).toBe('Ad copy generation failed: AI streaming request failed (403)');
    expect(browserMessage).not.toContain('sk-live-abc+123');

    // The key travels in the `Authorization` header, so a proxy that echoes the request back puts
    // it in the body — and the body still goes to the log. `+` is in the key on purpose: a
    // regex-based redaction would read it as a quantifier and leave the key in place.
    expect(loggedMessage('campaign_brief_copy')).toBe('AI streaming request failed (403): rejected Authorization: Bearer [redacted]');
  });

  it('redacts the key on the non-streaming sibling too', async () => {
    const service = stubAi({ ok: true, status: 200, body: null }, 'sk-live-abc+123', {
      ok: false,
      status: 403,
      text: 'rejected Authorization: Bearer sk-live-abc+123',
    });

    await errorEvent(briefStream(service));

    // `aiChat` and `aiChatStream` share one helper precisely so this cannot drift again — the
    // asymmetry between them is what #3996 was. Extraction is non-fatal, so this stage logs and
    // the brief continues.
    expect(loggedMessage('campaign_brief_extract')).toBe('AI request failed (403): rejected Authorization: Bearer [redacted]');
  });

  it('fails the non-streaming call cleanly on a 2xx that is not JSON (#4500)', async () => {
    const service = stubAi({ ok: true, status: 200, body: null }, 'sk-live-abc+123', {
      ok: true,
      status: 200,
      text: '<html>gateway page echoing Bearer sk-live-abc+123</html>',
    });

    await errorEvent(briefStream(service));

    // A raw `response.json()` threw V8's `SyntaxError` here, which names neither the proxy nor the
    // status and quotes the body unredacted. Extraction is non-fatal, so this stage logs and the
    // brief continues.
    expect(loggedMessage('campaign_brief_extract')).toBe(
      'AI proxy returned a response that is not a JSON object (200): <html>gateway page echoing Bearer [redacted]</html>'
    );
  });

  it('bounds the body rather than putting a whole error page in one log line', async () => {
    const service = stubAi({ ok: false, status: 502, text: `<html>${'x'.repeat(900)}</html>` });

    await errorEvent(briefStream(service));

    // A LiteLLM 502 can be a full HTML page. Unbounded, it lands whole in `Error.message` and so in
    // a single log line; the count is kept so the reader knows the body was longer than shown.
    const logged = loggedMessage('campaign_brief_copy');
    expect(logged.startsWith('AI streaming request failed (502): <html>xxx')).toBe(true);
    expect(logged.endsWith(' [truncated, 913 chars]')).toBe(true);
  });

  it('reports a successful response with no body as its own condition', async () => {
    const service = stubAi({ ok: true, status: 200, body: null });

    // Not `failed (200)`. The old collapsed condition described a success as a failure, which is
    // the sentence that sends the next reader looking for a 200-level error.
    expect(await errorEvent(briefStream(service))).toBe('Ad copy generation failed: AI streaming request returned no response body (200)');
  });

  it('applies the same split to the other aiChatStream caller, the refine stage', async () => {
    const service = stubAi({ ok: false, status: 401, text: 'Invalid proxy credential for host litellm.example.test' });

    const browserMessage = await errorEvent(refineStream(service));

    // `streamRefinedBrief` is the second — and last — `aiChatStream` caller, and like the copy
    // stage it logged nothing at all before #3996. The parity this PR is about is only real if
    // both callers are pinned: one tested caller and one untested one is the same asymmetry
    // between `aiChat` and `aiChatStream` that #3996 set out to remove.
    expect(loggedMessage('campaign_refine_copy')).toBe('AI streaming request failed (401): Invalid proxy credential for host litellm.example.test');
    expect(browserMessage).toBe('Brief refinement failed: AI streaming request failed (401)');
    expect(browserMessage).not.toContain('litellm.example.test');
  });
});

/**
 * The brief generator's copy limits (#5378, #5384, #5494) and its keyword targeting (#5383).
 */
describe('CampaignProxyService generated copy and keywords', () => {
  /** Google's display width: CJK and full-width characters count double (`ad_copy.go`'s `googleAdsCharWeight`). */
  const weight = (text: string): number => [...text].reduce((sum, char) => sum + (/[\u3000-\u9fff\uff00-\uff60]/u.test(char) ? 2 : 1), 0);
  const words = (count: number, word = 'cloud'): string => Array.from({ length: count }, () => word).join(' ');

  describe('truncateAdCopy', () => {
    // #7041: the display ad's long headlines are held to the copy rules and fitted to its 90, like every other Google line.
    it('holds the Demand Gen block long headlines to the copy rules and the display width', () => {
      const long = 'Join KubeCon + CloudNativeCon Europe in Barcelona and learn from the maintainers who build cloud native';
      const copy: Record<string, unknown> = { google_display: { long_headlines: [long, 'Meet KubeCon | Europe maintainers.', 7] } };

      truncateAdCopy(copy);

      const fitted = (copy['google_display'] as { long_headlines: string[] }).long_headlines;
      expect(fitted).toEqual([
        'Join KubeCon + CloudNativeCon Europe in Barcelona and learn from the maintainers who build',
        'Meet KubeCon, Europe maintainers.',
      ]);
    });

    it('keeps at most five long headlines, the most Performance Max takes (#7086)', () => {
      const copy: Record<string, unknown> = {
        google_display: { long_headlines: Array.from({ length: 7 }, (_, i) => `Meet the maintainers, session ${i + 1}.`) },
      };

      truncateAdCopy(copy);

      expect((copy['google_display'] as { long_headlines: string[] }).long_headlines).toHaveLength(5);
    });

    it('cuts Google descriptions over 90 back to their last whole sentence, never mid-word (#5378, #6679 B2)', () => {
      const line = 'Two days of GitOps talks and labs with the people who build it. Learn Argo CD, Rollouts & Events';
      // A short line already present, so the #5494 net below leaves the long ones as fitted.
      const copy: Record<string, unknown> = { google_search: { descriptions: [line] }, google_display: { descriptions: [line, 'Register today.'] } };

      truncateAdCopy(copy);

      for (const key of ['google_search', 'google_display']) {
        const [fitted] = (copy[key] as { descriptions: string[] }).descriptions;
        expect(fitted).toBe('Two days of GitOps talks and labs with the people who build it.');
      }
    });

    // #6794 (B2): one long sentence has no whole sentence to cut back to, so its word cut would reach Google mid-phrase.
    it('drops a Google description that could only be cut mid-sentence while its ad keeps its minimum', () => {
      const cutOnly = 'Explore Kubernetes, AI infrastructure, and CNCF projects with hands-on sessions and expert speakers';
      const copy: Record<string, unknown> = {
        google_search: { descriptions: [cutOnly, 'Register today for KubeCon.', 'Meet the maintainers who build Kubernetes.'] },
        google_display: { descriptions: [cutOnly, 'Register today.', 'Meet the maintainers.'] },
      };

      truncateAdCopy(copy);

      expect((copy['google_search'] as { descriptions: string[] }).descriptions).toEqual([
        'Register today for KubeCon.',
        'Meet the maintainers who build Kubernetes.',
      ]);
      expect((copy['google_display'] as { descriptions: string[] }).descriptions).toEqual(['Register today.', 'Meet the maintainers.']);
    });

    it('runs the event-date check before the description fit, so neither takes an ad under its minimum', () => {
      const cutOnly = 'Explore Kubernetes, AI infrastructure, and CNCF projects with hands-on sessions and expert speakers';
      const offDate = 'Early bird ends Jul 15.';
      const copy: Record<string, unknown> = {
        google_search: { descriptions: [cutOnly, offDate, 'Register now.'] },
        google_display: { descriptions: ['Meet maintainers on Aug 27 and explore cloud native, AI and platform engineering talks'] },
      };

      truncateAdCopy(copy, { name: 'KubeCon + CloudNativeCon Japan 2026', dates: 'August 25–26, 2026', city: 'Yokohama', countryCode: 'JP' });

      const search = (copy['google_search'] as { descriptions: string[] }).descriptions;
      const display = (copy['google_display'] as { descriptions: string[] }).descriptions;
      expect(search).toHaveLength(2);
      expect(search[0]).toMatch(/^Explore Kubernetes/);
      expect(search[1]).toBe('Register now.');
      expect(display).toHaveLength(1);
      expect(display[0]).not.toMatch(/Aug 27/);
    });

    it("holds the Google copy to the reviewer's hard-fail rules before fitting it (#6995)", () => {
      const copy: Record<string, unknown> = {
        google_search: { headlines: ['KubeCon — Register Now', 'Early Bird Ends Soon', 'Two Days in Amsterdam', 'Learn From Maintainers'] },
        google_display: { business_name: 'The Linux Foundation', call_to_action: 'Learn More' },
      };

      truncateAdCopy(copy, { name: 'KubeCon + CloudNativeCon Europe 2027', dates: 'March 15–18, 2027', city: 'Barcelona', countryCode: 'ES' });

      expect((copy['google_search'] as { headlines: string[] }).headlines).toEqual(['KubeCon, Register Now', 'Learn From Maintainers']);
      expect(copy['google_display']).toMatchObject({ business_name: '', call_to_action: 'Sign Up' });
    });

    it('replaces a business name the rules drop with the foundation\'s short name, never with "Linux Foundation" on a project\'s event (#7401)', () => {
      const event = { name: 'KubeCon + CloudNativeCon Europe 2027', dates: 'March 15–18, 2027', city: 'Barcelona', countryCode: 'ES' };
      const withCncf: Record<string, unknown> = { google_display: { business_name: 'The Linux Foundation' } };
      const withLf: Record<string, unknown> = { google_display: { business_name: 'The Linux Foundation' } };

      truncateAdCopy(withCncf, event, undefined, 'CNCF');
      truncateAdCopy(withLf, event, undefined, 'Linux Foundation');

      expect(withCncf['google_display']).toMatchObject({ business_name: 'CNCF' });
      expect(withLf['google_display']).toMatchObject({ business_name: '' });
    });

    it('holds a Search headline the date repair leaves behind to the rules again (#6995)', () => {
      const copy: Record<string, unknown> = { google_search: { headlines: ['Register Aug 27 Early', 'Cloud Native in Japan', 'Learn From Maintainers'] } };

      truncateAdCopy(copy, { name: 'KubeCon + CloudNativeCon Japan 2026', dates: 'August 25–26, 2026', city: 'Yokohama', countryCode: 'JP' });

      expect((copy['google_search'] as { headlines: string[] }).headlines).toEqual(['Cloud Native in Japan', 'Learn From Maintainers']);
    });

    it('repairs the punctuation of an event name the Demand Gen check adds (#6995)', () => {
      const copy: Record<string, unknown> = { demand_gen: { headlines: ['Cloud Native in Japan', 'Learn From Maintainers'] } };

      truncateAdCopy(copy, { name: 'OSS Japan — Tokyo', dates: 'December 8–9, 2026', city: 'Tokyo', countryCode: 'JP' });

      const headlines = (copy['demand_gen'] as { headlines: string[] }).headlines;
      expect(headlines).toContain('OSS Japan, Tokyo');
      expect(headlines.join(' ')).not.toMatch(/—/);
    });

    it('leaves a course brief to its own copy rules, so a bundle discount stays (#6995)', () => {
      const copy: Record<string, unknown> = { google_search: { headlines: ['Save 20% on Bundles', 'Learn Kubernetes Online', 'Get Certified'] } };

      truncateAdCopy(copy, undefined, 'education');

      expect((copy['google_search'] as { headlines: string[] }).headlines).toEqual(['Save 20% on Bundles', 'Learn Kubernetes Online', 'Get Certified']);
    });

    it("checks the Google copy against the event's name and dates when it has them (#6679 B3, B10)", () => {
      const copy: Record<string, unknown> = {
        google_search: { headlines: ['Register for KubeCon Japan', 'Meet Kubernetes Experts Aug 27', 'Cloud native in Japan', 'Learn from maintainers'] },
        google_display: { headlines: ['AI Infrastructure Insights', 'Yokohama, August 25-26'] },
      };

      truncateAdCopy(copy, { name: 'KubeCon + CloudNativeCon Japan 2026', dates: 'August 25–26, 2026', city: 'Yokohama', countryCode: 'JP' });

      expect((copy['google_search'] as { headlines: string[] }).headlines).toEqual([
        'Register for KubeCon Japan',
        'Cloud native in Japan',
        'Learn from maintainers',
      ]);
      expect((copy['google_display'] as { headlines: string[] }).headlines).toEqual([
        'KubeCon + CloudNativeCon Japan',
        'AI Infrastructure Insights',
        'Register for KubeCon Japan',
        'Cloud native in Japan',
        'Learn from maintainers',
      ]);
    });

    it("holds the Google geos to the event's region and drops retired segments (#6734 B4, B8)", () => {
      const copy: Record<string, unknown> = {
        google_search: {
          recommended_geos: ['JP', 'KR', 'IN', 'US'],
          recommended_audience: { approach: 'prospecting', segments: ['Similar audiences: past attendees', 'In-market: Cloud'] },
        },
      };

      truncateAdCopy(copy, { name: 'KubeCon + CloudNativeCon Japan 2026', dates: 'August 25–26, 2026', city: 'Yokohama', countryCode: 'JP' });

      const search = copy['google_search'] as { recommended_geos: string[]; recommended_audience: { segments: string[] } };
      expect(search.recommended_geos).toEqual(['JP', 'KR']);
      expect(search.recommended_audience.segments).toEqual(['In-market: Cloud']);
    });

    it('cuts Search headlines to 30 on a word boundary and drops a line nothing survives', () => {
      const copy: Record<string, unknown> = { google_search: { headlines: ['Register for ArgoCon Europe today', '&'.repeat(31), 'Join us'] } };

      truncateAdCopy(copy);

      expect((copy['google_search'] as { headlines: string[] }).headlines).toEqual(['Register for ArgoCon Europe', 'Join us']);
    });

    it("writes Demand Gen headlines to the image ad's 30, not 40 (#5384)", () => {
      const headline = 'Register now for ArgoCon in Barcelona';
      expect(headline.length).toBeGreaterThan(30);
      expect(headline.length).toBeLessThanOrEqual(40);
      const copy: Record<string, unknown> = { google_display: { headlines: [headline], business_name: 'Cloud Native Computing Foundation' } };

      truncateAdCopy(copy);

      const display = copy['google_display'] as { headlines: string[]; business_name: string };
      expect(display.headlines).toEqual(['Register now for ArgoCon']);
      // Never cut at a word (#7401): with no foundation to fall back to, a name too wide is left empty.
      expect(display.business_name).toBe('');
    });

    it("drops a business name too wide for Google and uses the foundation's short name (#7401)", () => {
      const copy: Record<string, unknown> = { google_display: { business_name: 'Cloud Native Computing Foundation' } };

      truncateAdCopy(copy, undefined, undefined, 'CNCF');

      expect(copy['google_display']).toMatchObject({ business_name: 'CNCF' });
    });

    it("gives a Search-only plan's Search block the foundation's business name, and adds no Demand Gen block (#7401)", () => {
      const copy: Record<string, unknown> = { google_search: { headlines: ['Learn From Maintainers'] } };

      truncateAdCopy(
        copy,
        { name: 'KubeCon + CloudNativeCon Europe 2027', dates: 'March 15–18, 2027', city: 'Barcelona', countryCode: 'ES' },
        undefined,
        'CNCF'
      );

      expect(copy['google_search']).toMatchObject({ business_name: 'CNCF' });
      expect(copy).not.toHaveProperty('google_display');
    });

    it.each([
      ['too wide', 'Cloud Native Computing Foundation'],
      ['dropped by the rules', 'The Linux Foundation'],
      ['blank', ''],
    ])("replaces a Search-only plan's business name the refine brought back %s (#7401)", (_case, name) => {
      const copy: Record<string, unknown> = { google_search: { headlines: ['Learn From Maintainers'], business_name: name } };

      truncateAdCopy(
        copy,
        { name: 'KubeCon + CloudNativeCon Europe 2027', dates: 'March 15–18, 2027', city: 'Barcelona', countryCode: 'ES' },
        undefined,
        'CNCF'
      );

      expect(copy['google_search']).toMatchObject({ business_name: 'CNCF' });
    });

    it('measures Google copy by display width, so a CJK description is held to 90 wide', () => {
      const copy: Record<string, unknown> = { google_search: { descriptions: ['会'.repeat(46), words(10)] } };

      truncateAdCopy(copy);

      const [cjk] = (copy['google_search'] as { descriptions: string[] }).descriptions;
      expect(cjk).toBe('会'.repeat(45));
      expect(weight(cjk)).toBe(90);
    });

    it('fits the nested platforms shape and the older demand_gen key the same way', () => {
      const copy: Record<string, unknown> = {
        platforms: {
          google_search: { headlines: ['Register for ArgoCon Europe today'] },
          demand_gen: { headlines: ['Register now for ArgoCon in Barcelona'] },
        },
      };

      truncateAdCopy(copy);

      const nested = copy['platforms'] as Record<string, { headlines: string[] }>;
      expect(nested['google_search'].headlines).toEqual(['Register for ArgoCon Europe']);
      expect(nested['demand_gen'].headlines).toEqual(['Register now for ArgoCon']);
    });

    it('cuts LinkedIn and Meta copy on a word boundary too, at their own limits, and leaves out such a Reddit headline', () => {
      const copy: Record<string, unknown> = {
        linkedin_sponsored: { variants: [{ headline: words(41) }] },
        reddit_promoted: { variants: [{ headline: words(61) }] },
        meta_ads: { variants: [{ primary_text: words(200) }] },
      };

      truncateAdCopy(copy);

      const li = (copy['linkedin_sponsored'] as { variants: { headline: string }[] }).variants[0].headline;
      const rd = (copy['reddit_promoted'] as { variants: { headline: string }[] }).variants;
      const ma = (copy['meta_ads'] as { variants: { primary_text: string }[] }).variants[0].primary_text;
      expect(li).toBe(words(33));
      // Reddit leaves out a headline it could only cut mid-sentence (#7302): the headline is all the ad shows.
      expect(rd).toEqual([]);
      expect(ma.length).toBeLessThanOrEqual(META_CHAR_LIMITS.primaryText);
      expect(ma.endsWith('cloud')).toBe(true);
    });

    it('holds LinkedIn, Reddit and Meta variants to the event: whole sentences, its dates, its name (#6860)', () => {
      const event = { name: 'KubeCon Japan 2026', dates: 'August 25-26, 2026', city: 'Yokohama', countryCode: 'JP' };
      const copy: Record<string, unknown> = {
        linkedin_sponsored: { variants: [{ headline: 'Register Now', intro_text: 'Meet the maintainers on Aug 27 in Yokohama.' }] },
        reddit_promoted: { variants: [{ headline: 'Who else is going to Yokohama this August?', body: '' }] },
        meta_ads: { variants: [{ headline: 'Save Your Spot', primary_text: `Two days of cloud native talks. ${words(30)}` }] },
      };

      truncateAdCopy(copy, event);

      const li = (copy['linkedin_sponsored'] as { variants: Record<string, string>[] }).variants[0];
      const rd = (copy['reddit_promoted'] as { variants: Record<string, string>[] }).variants[0];
      const ma = (copy['meta_ads'] as { variants: Record<string, string>[] }).variants[0];
      expect(li).toEqual({ headline: 'KubeCon Japan 2026: Register Now', intro_text: 'Meet the maintainers in Yokohama.' });
      expect(rd['headline']).toBe('KubeCon Japan 2026: Who else is going to Yokohama this August?');
      expect(ma['primary_text']).toBe('Two days of cloud native talks.');
      expect(ma['headline']).toBe('KubeCon Japan 2026: Save Your Spot');
    });

    it('gives the Google copy a description of 60 or fewer when the model wrote none (#5494)', () => {
      const long = (n: number): string => `${words(13)} ${n}`.padEnd(85, '!');
      const copy: Record<string, unknown> = {
        google_search: { descriptions: [long(1), long(2), 'Meet the maintainers in Barcelona. Learn from the engineers who build it.', long(3)] },
        google_display: { descriptions: [long(4)] },
      };

      truncateAdCopy(copy);

      const search = (copy['google_search'] as { descriptions: string[] }).descriptions;
      expect(search).toHaveLength(4);
      expect(search.filter((line) => weight(line) <= 60)).toEqual(['Meet the maintainers in Barcelona.']);
    });
  });

  describe('ensureShortGoogleDescription', () => {
    const over = (n: number): string => `${words(14)} number ${n}`;
    const sentenced = 'Meet the maintainers in Barcelona. Learn from the engineers who build Kubernetes.';

    it('cuts a Search line back to the whole sentences that fit, in place, keeping the count', () => {
      const search = { descriptions: [over(1), sentenced] };

      ensureShortGoogleDescription(search, { descriptions: [over(2)] });

      expect(search.descriptions).toEqual([over(1), 'Meet the maintainers in Barcelona.']);
    });

    it('cuts a Demand Gen line, which is tried first (#7143)', () => {
      const search = { descriptions: [over(1)] };
      const demandGen = { descriptions: [sentenced] };

      ensureShortGoogleDescription(search, demandGen);

      expect([search.descriptions, demandGen.descriptions]).toEqual([[over(1)], ['Meet the maintainers in Barcelona.']]);
    });

    // #6850: a cut at a word ("…community in Barcelona, March") would also reach the Search ad.
    it('leaves the copy as written when every line could only be cut at a word', () => {
      const search = { descriptions: [over(1), words(13)] };

      ensureShortGoogleDescription(search, undefined);

      expect(search.descriptions).toEqual([over(1), words(13)]);
    });

    /** 31 ideographs are 31 characters but 62 wide by Google's count, so they are not short and have no sentence to keep. */
    it('measures by Google display width', () => {
      const search = { descriptions: [`${'会'.repeat(25)}。${'会'.repeat(10)}`, '会'.repeat(31)] };

      ensureShortGoogleDescription(search, undefined);

      expect(search.descriptions).toEqual([`${'会'.repeat(25)}。`, '会'.repeat(31)]);
    });
  });

  describe('filterGeneratedKeywords', () => {
    const kw = (term: string): { term: string } => ({ term });

    it.each([
      'KubeCon alternative Barcelona',
      'ArgoCon alternatives',
      'alternatives to KubeCon',
      'ArgoCon vs KubeCon',
      'ArgoCon vs. KubeCon',
      'Argo versus Flux',
      'ArgoCon competitor',
      'GitOps event instead of KubeCon',
    ])('drops the competitor term %j (#5383)', (term) => {
      expect(filterGeneratedKeywords([kw(term)], '2027', false)).toEqual([]);
    });

    it('keeps topic terms that hold those words outside a comparison shape', () => {
      const terms = [
        'vsphere conference',
        'alternatively argo',
        'argocon barcelona',
        'alternative energy summit',
        'open source alternative energy summit',
        'linux alternative fuels conference',
        'vs code conference',
        'learn vs code summit',
      ];
      expect(filterGeneratedKeywords(terms.map(kw), '2027', false).map((k) => k.term)).toEqual(terms);
    });

    it('drops a term naming another year when the event year is known, and keeps it otherwise', () => {
      const terms = ['argocon 2027', 'flux conference 2026', 'gitops summit'];
      expect(filterGeneratedKeywords(terms.map(kw), '2027', false).map((k) => k.term)).toEqual(['argocon 2027', 'gitops summit']);
      expect(filterGeneratedKeywords(terms.map(kw), null, false).map((k) => k.term)).toEqual(terms);
    });

    it('passes education keywords through, whose prompt asks for alternative certifications', () => {
      expect(filterGeneratedKeywords([kw('CKA alternative certification 2025')], '2027', true)).toHaveLength(1);
    });
  });

  describe('through the brief stream', () => {
    const originalEnv = { ...process.env };
    let systemPrompts: string[];
    let userPrompts: string[];

    afterEach(() => {
      vi.unstubAllGlobals();
      process.env = { ...originalEnv };
    });

    async function drain(gen: AsyncGenerator<{ type: string; data: unknown }>): Promise<{ type: string; data: unknown }[]> {
      const events: { type: string; data: unknown }[] = [];
      for await (const e of gen) events.push(e);
      return events;
    }

    /** One payload answers every non-streamed call (extraction reads the event, the keyword stage reads `keywords`); `copy` is the streamed copy. */
    function stub(payload: Record<string, unknown>, copy: Record<string, unknown>): CampaignProxyService {
      systemPrompts = [];
      userPrompts = [];
      process.env['AI_PROXY_URL'] = 'https://ai.example.test/v1/chat';
      process.env['AI_API_KEY'] = 'test-key';
      const sse = `data: ${JSON.stringify({ choices: [{ delta: { content: JSON.stringify(copy) } }] })}\n\ndata: [DONE]\n\n`;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, init?: { body?: string }) => {
          const parsed = JSON.parse(init?.body ?? '{}') as { messages?: { role: string; content: string }[] };
          systemPrompts.push(parsed.messages?.find((m) => m.role === 'system')?.content ?? '');
          userPrompts.push(parsed.messages?.find((m) => m.role === 'user')?.content ?? '');
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ choices: [{ message: { content: JSON.stringify(payload) } }] }),
            body: new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(sse));
                controller.close();
              },
            }),
          };
        })
      );
      return new CampaignProxyService();
    }

    const event = { name: 'ArgoCon Europe 2027', dates: 'March 22, 2027', city: 'Barcelona', themes: ['GitOps'], audience: 'Platform engineers' };
    const keywords = ['argocon 2027', 'KubeCon alternative Barcelona', 'flux conference 2026', 'gitops conference barcelona'].map((term) => ({
      term,
      match_type: 'Phrase',
      intent_level: 'High',
      notes: '',
    }));

    it('asks for Demand Gen headlines within 30 and one description within 60, and fits what comes back', async () => {
      const service = stub(event, {
        google_search: {
          headlines: ['Register for ArgoCon Europe today'],
          descriptions: [`Meet the maintainers in Barcelona, Spain. ${words(10)} innovation.`],
        },
        google_display: { headlines: ['Register now for ArgoCon in Barcelona'], descriptions: [words(16)] },
      });

      const events = await drain(
        service.streamBrief(req, { url: 'https://events.example.com/argocon', platforms: ['google-ads'] }, new AbortController().signal) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );

      const copyPrompt = systemPrompts.find((p) => p.includes('GOOGLE DEMAND GEN')) ?? '';
      expect(copyPrompt).toContain('headlines: 5 variations, each ≤ 30 characters (STRICT — the Demand Gen image ad takes 30)');
      expect(copyPrompt).toContain('at least ONE description must be ≤ 60 characters');
      // #7143: with Demand Gen planned, it carries the short line and Search keeps four full-length descriptions.
      expect(copyPrompt.split('GOOGLE DEMAND GEN')[0]).not.toContain('at least ONE description must be');
      expect(copyPrompt).toContain('5. Demand Gen headlines are 30 chars max');
      expect(copyPrompt).not.toContain('40');

      const copy = events.find((e) => e.type === 'copy_structured')?.data as Record<string, { headlines: string[]; descriptions: string[] }>;
      // The fitted Search headline fills the Demand Gen list too (#6679), ahead of the Implement tab's own padding.
      expect(copy['google_display'].headlines).toEqual(['Register now for ArgoCon', 'Register for ArgoCon Europe']);
      expect(copy['google_search'].descriptions).toEqual(['Meet the maintainers in Barcelona, Spain.']);
    });

    it('asks for the Google audience and assets note and bounds what comes back (#6560)', async () => {
      const service = stub(event, {
        google_search: {
          headlines: ['Register today'],
          descriptions: ['Join us.'],
          recommended_geos: ['ES', 'FR'],
          recommended_audience: {
            approach: ' BOTH ',
            segments: [' Customer list: past attendees ', 'customer list: past attendees', ''],
            rationale: 'Remarketing first.',
          },
          assets_note: `  Images and a logo for Demand Gen. ${words(60)}`,
        },
      });

      const events = await drain(
        service.streamBrief(req, { url: 'https://events.example.com/argocon', platforms: ['google-ads'] }, new AbortController().signal) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );

      const copyPrompt = systemPrompts.find((p) => p.includes('GOOGLE SEARCH (RSA)')) ?? '';
      expect(copyPrompt).toContain('- recommended_audience (in "google_search")');
      expect(copyPrompt).toContain('approach: one of "prospecting", "target_lists", "both"');
      expect(copyPrompt).toContain('When the Campaign Goal is conversions or lead generation, lean "target_lists" or "both"');
      expect(copyPrompt).toContain('- assets_note (in "google_search"): ≤ 200 characters');

      const search = (events.find((e) => e.type === 'copy_structured')?.data as Record<string, Record<string, unknown>>)['google_search'];
      expect(search['recommended_geos']).toEqual(['ES', 'FR']);
      expect(search['recommended_audience']).toEqual({ approach: 'both', segments: ['Customer list: past attendees'], rationale: 'Remarketing first.' });
      expect((search['assets_note'] as string).startsWith('Images and a logo for Demand Gen.')).toBe(true);
      expect((search['assets_note'] as string).length).toBeLessThanOrEqual(200);
    });

    it("gives an event brief's Google copy its jobs, and leaves a course's prompt alone (#7002)", async () => {
      const service = stub(event, { google_search: { headlines: ['Register today'], descriptions: ['Join us.'] } });

      await drain(
        service.streamBrief(req, { url: 'https://events.example.com/argocon', platforms: ['google-ads'] }, new AbortController().signal) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );
      await drain(
        service.streamBrief(
          req,
          { url: 'https://training.example.com/cka', platforms: ['google-ads'], programType: 'education' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      const [eventPrompt, coursePrompt] = systemPrompts.filter((p) => p.includes('GOOGLE SEARCH (RSA)'));
      expect(eventPrompt).toContain(googleSearchEventCopyJobsPrompt());
      expect(coursePrompt).not.toContain(googleSearchEventCopyJobsPrompt());
    });

    it('gives the refine copy prompt the campaign goal the audience approach depends on (#6560)', async () => {
      const service = stub({}, { google_search: { headlines: ['Register today'], descriptions: ['Join us.'] } });

      await drain(
        service.streamRefinedBrief(
          req,
          { currentCopy: {}, currentKeywords: [], feedback: 'more technical', platforms: ['google-ads'], campaignGoal: 'conversions' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      const refinePrompt = userPrompts.find((p) => p.startsWith('I have existing ad copy that needs refinement')) ?? '';
      expect(refinePrompt).toContain('Campaign Goal: conversions');
    });

    it('tells the keyword generator not to target other events and drops the terms it writes anyway (#5383)', async () => {
      const service = stub({ ...event, keywords }, {});

      const events = await drain(
        service.streamBrief(req, { url: 'https://events.example.com/argocon', platforms: ['google-ads'] }, new AbortController().signal) as AsyncGenerator<{
          type: string;
          data: unknown;
        }>
      );

      const keywordPrompt = userPrompts.find((p) => p.startsWith('Generate 25-40 high-intent paid search keywords for this event.')) ?? '';
      expect(keywordPrompt).toContain('Never target another event.');
      expect(keywordPrompt).not.toContain('alternative events');
      expect((events.find((e) => e.type === 'keywords')?.data as { term: string }[]).map((k) => k.term)).toEqual([
        'argocon 2027',
        'gitops conference barcelona',
      ]);
    });

    it('keeps a conversions brief to High-intent keywords, drops negatives that name a year, and asks for 8-10 callouts (#6447, #6736)', async () => {
      const high = ['argocon', 'argocon 2027', 'argocon europe', 'gitops conference', 'gitops summit barcelona'].map((term) => ({
        term,
        match_type: 'Exact',
        intent_level: 'High',
        notes: '',
      }));
      const service = stub(
        {
          ...event,
          keywords: [...high, { term: 'platform engineering', match_type: 'Phrase', intent_level: 'Medium', notes: '' }],
          negativeKeywords: ['argocon 2026', '2027', 'free argocon'],
        },
        {}
      );

      const events = await drain(
        service.streamBrief(
          req,
          { url: 'https://events.example.com/argocon', platforms: ['google-ads'], campaignGoal: 'conversions' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect((events.find((e) => e.type === 'keywords')?.data as { term: string }[]).map((k) => k.term)).toEqual(high.map((k) => k.term));
      expect(events.find((e) => e.type === 'negativeKeywords')?.data).toEqual(['free argocon']);
      expect(userPrompts.find((p) => p.startsWith('Generate 25-40 high-intent paid search keywords for this event.'))).toContain(
        'This is a CONVERSIONS campaign'
      );
      const negativesPrompt = userPrompts.find((p) => p.includes('negative keywords for a paid search campaign')) ?? '';
      expect(negativesPrompt).toContain("Never exclude a year or a past edition's name");
      expect(negativesPrompt).toContain('(for example "argocon europe 2026")');
      expect(negativesPrompt).not.toContain('tutorials');
      expect(userPrompts.some((p) => p.startsWith('Generate 8-10 Google Ads callout extensions'))).toBe(true);
    });

    it('feeds the series keyword history into the keyword prompt of a Google event brief (#6559)', async () => {
      getKeywordHistoryForSeries.mockResolvedValueOnce([
        { KEYWORD_TEXT: 'ArgoCon 2026', CLICKS: 120, IMPRESSIONS: 2000, SPEND: 90 },
        { KEYWORD_TEXT: 'gitops event', CLICKS: 0, IMPRESSIONS: 8000, SPEND: 40 },
      ]);
      const service = stub({ ...event, keywords }, {});

      await drain(
        service.streamBrief(
          req,
          { url: 'https://events.example.com/argocon', platforms: ['google-ads'] },
          new AbortController().signal,
          'cncf'
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(getKeywordHistoryForSeries).toHaveBeenCalledWith(req, 'cncf', 'ArgoCon');
      const keywordPrompt = userPrompts.find((p) => p.startsWith('Generate 25-40 high-intent paid search keywords for this event.')) ?? '';
      expect(keywordPrompt).toContain('- "argocon 2026": 120 clicks, 6% CTR');
      expect(keywordPrompt).toContain('"Performed in earlier ArgoCon campaigns"');
      expect(keywordPrompt).toContain('- "gitops event"');
    });

    it.each([
      ['an education brief', { programType: 'education' as const }, 'cncf', event.name],
      ['a brief without Google', { platforms: ['meta-ads' as const] }, 'cncf', event.name],
      ['an empty foundation (the read is always scoped to one)', {}, '', event.name],
      ['an event name that gives no series', {}, 'cncf', 'Summit 2027'],
    ])('does not read keyword history for %s (#6559)', async (_label, overrides, foundationSlug, name) => {
      getKeywordHistoryForSeries.mockClear();
      const service = stub({ ...event, name, keywords }, {});

      await drain(
        service.streamBrief(
          req,
          { url: 'https://events.example.com/argocon', platforms: ['google-ads'], ...overrides },
          new AbortController().signal,
          foundationSlug
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(getKeywordHistoryForSeries).not.toHaveBeenCalled();
      expect(userPrompts.some((p) => p.includes('KEYWORD HISTORY'))).toBe(false);
    });

    it('keeps the keyword prompt without history when the read answers nothing (#6559)', async () => {
      const service = stub({ ...event, keywords }, {});

      const events = await drain(
        service.streamBrief(
          req,
          { url: 'https://events.example.com/argocon', platforms: ['google-ads'] },
          new AbortController().signal,
          'cncf'
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      const keywordPrompt = userPrompts.find((p) => p.startsWith('Generate 25-40 high-intent paid search keywords for this event.')) ?? '';
      expect(keywordPrompt).toContain('Never target another event.');
      expect(keywordPrompt).not.toContain('KEYWORD HISTORY');
      expect(events.some((e) => e.type === 'keywords')).toBe(true);
    });

    it('applies the same rule and filter on refine', async () => {
      const service = stub({ keywords }, {});

      const events = await drain(
        service.streamRefinedBrief(
          req,
          {
            currentCopy: {},
            currentKeywords: [],
            feedback: 'more technical',
            platforms: ['google-ads'],
            eventDetails: { name: event.name, dates: event.dates, city: event.city } as never,
          },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      const keywordPrompt = userPrompts.find((p) => p.startsWith('Regenerate keywords')) ?? '';
      expect(keywordPrompt).toContain('Never target another event.');
      expect((events.find((e) => e.type === 'keywords')?.data as { term: string }[]).map((k) => k.term)).toEqual([
        'argocon 2027',
        'gitops conference barcelona',
      ]);
    });

    it('keeps a conversions refine to High-intent keywords too (#6447)', async () => {
      const high = ['argocon', 'argocon europe', 'gitops conference', 'gitops summit', 'argocon barcelona'].map((term) => ({
        term,
        match_type: 'Exact',
        intent_level: 'High',
        notes: '',
      }));
      const service = stub({ keywords: [...high, { term: 'platform engineering', match_type: 'Phrase', intent_level: 'Medium', notes: '' }] }, {});

      const events = await drain(
        service.streamRefinedBrief(
          req,
          {
            currentCopy: {},
            currentKeywords: [],
            feedback: 'more technical',
            platforms: ['google-ads'],
            campaignGoal: 'conversions',
            eventDetails: { name: event.name, dates: event.dates, city: event.city } as never,
          },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(userPrompts.find((p) => p.startsWith('Regenerate keywords'))).toContain('This is a CONVERSIONS campaign');
      expect((events.find((e) => e.type === 'keywords')?.data as { term: string }[]).map((k) => k.term)).toEqual(high.map((k) => k.term));
    });

    it('leaves an education brief on its default conversions goal with every keyword, on generate and refine (#6447)', async () => {
      const mixed = [
        { term: 'cka certification', match_type: 'Exact', intent_level: 'High', notes: '' },
        { term: 'kubernetes training', match_type: 'Phrase', intent_level: 'Medium', notes: '' },
      ];
      const service = stub(
        {
          name: 'CKA',
          keywords: [
            ...Array(5)
              .fill(mixed[0])
              .map((k, i) => ({ ...k, term: `${k.term} ${i}` })),
            mixed[1],
          ],
        },
        {}
      );
      const terms = (events: { type: string; data: unknown }[]) => (events.find((e) => e.type === 'keywords')?.data as { term: string }[]).map((k) => k.term);

      const generated = await drain(
        service.streamBrief(
          req,
          { url: 'https://training.example.com/cka', platforms: ['google-ads'], programType: 'education', campaignGoal: 'conversions' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );
      const refined = await drain(
        service.streamRefinedBrief(
          req,
          { currentCopy: {}, currentKeywords: [], feedback: 'more', platforms: ['google-ads'], programType: 'education', campaignGoal: 'conversions' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      expect(terms(generated)).toContain('kubernetes training');
      expect(terms(refined)).toContain('kubernetes training');
      expect(userPrompts.find((p) => p.startsWith('Regenerate keywords'))).not.toContain('This is a CONVERSIONS campaign');
    });

    it('leaves an education refine prompt and its keywords without the event rule and filter', async () => {
      const service = stub({ keywords: [{ term: 'CKA alternative certification', match_type: 'Phrase' }] }, {});

      const events = await drain(
        service.streamRefinedBrief(
          req,
          { currentCopy: {}, currentKeywords: [], feedback: 'more technical', platforms: ['google-ads'], programType: 'education' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      const keywordPrompt = userPrompts.find((p) => p.startsWith('Regenerate keywords')) ?? '';
      expect(keywordPrompt).not.toBe('');
      expect(keywordPrompt).not.toContain('Never target another event.');
      expect((events.find((e) => e.type === 'keywords')?.data as { term: string }[]).map((k) => k.term)).toEqual(['CKA alternative certification']);
    });

    it('leaves the education keyword prompt without the event rule', async () => {
      const service = stub({ name: 'Certified Kubernetes Administrator', keywords: [] }, {});

      await drain(
        service.streamBrief(
          req,
          { url: 'https://training.example.com/cka', platforms: ['google-ads'], programType: 'education' },
          new AbortController().signal
        ) as AsyncGenerator<{ type: string; data: unknown }>
      );

      const keywordPrompt = userPrompts.find((p) => p.includes('paid search keywords for this training/certification program')) ?? '';
      expect(keywordPrompt).not.toBe('');
      expect(keywordPrompt).not.toContain('Never target another event.');
    });

    // The checks are table-tested in campaign-social-copy-check.utils.spec.ts; this pins the wiring (#7017): both copy
    // prompts ask for `x_promoted`, and what comes back loses the tweet X would refuse.
    it.each(['generate', 'refine'])('asks for X tweets on %s and drops one X would refuse', async (path) => {
      const tweet = 'ArgoCon Europe 2027 comes to Barcelona on March 22. Meet the GitOps maintainers.';
      const service = stub(event, { x_promoted: { variants: [{ text: `ArgoCon ${'日'.repeat(200)}。` }, { text: tweet }] } });
      const stream =
        path === 'generate'
          ? service.streamBrief(req, { url: 'https://events.example.com/argocon', platforms: ['twitter-ads'] }, new AbortController().signal)
          : service.streamRefinedBrief(
              req,
              { currentCopy: {}, currentKeywords: [], feedback: 'shorter', platforms: ['twitter-ads'], eventDetails: event as never },
              new AbortController().signal
            );

      const events = await drain(stream as AsyncGenerator<{ type: string; data: unknown }>);

      const copyPrompt = systemPrompts.find((p) => p.includes('PLATFORM SPECIFICATIONS')) ?? '';
      expect(copyPrompt).toContain('X PROMOTED TWEET (key: "x_promoted")');
      expect(copyPrompt).toContain('text: ≤ 256 characters');
      expect(copyPrompt).toContain('Keys: "x_promoted".');
      expect(userPrompts.some((p) => p.includes('"x_promoted"'))).toBe(true);
      const copy = events.find((e) => e.type === 'copy_structured')?.data as Record<string, { variants: unknown[] }>;
      expect(copy['x_promoted'].variants).toEqual([{ text: tweet }]);
    });
  });
});

/**
 * The suggestions read is the one place a model's answer becomes links an operator may send to a
 * whole newsletter list, so what is pinned here is what is dropped: a link the page does not
 * carry, an offer that has already closed, and a page that could not be read.
 */
describe('CampaignProxyService newsletter suggestions', () => {
  const originalEnv = { ...process.env };
  const PAGE = 'https://example.org/news';
  const PAGE_HTML =
    '<html><body><a href="https://example.org/offer">Offer</a><a href="/report">Report</a><a href="https://example.org/old">Old</a></body></html>';
  let service: CampaignProxyService;
  /** The model's answer for the next page read, as the JSON text it would return. */
  let modelAnswer: string;

  beforeEach(() => {
    logger.warning.mockClear();
    logger.debug.mockClear();
    process.env['AI_PROXY_URL'] = 'https://ai.example.test/v1/chat';
    process.env['AI_API_KEY'] = 'test-key';
    modelAnswer = '[]';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ choices: [{ message: { content: modelAnswer } }] }) }))
    );
    vi.mocked(fetchSafeUrl).mockReset();
    vi.mocked(fetchSafeUrl).mockImplementation(async (url: string) => ({ html: PAGE_HTML, ok: true, status: 200, finalUrl: url }));
    service = new CampaignProxyService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
    // Put back the file-level default so later describes read the page they expect.
    vi.mocked(fetchSafeUrl).mockReset();
    vi.mocked(fetchSafeUrl).mockImplementation(async (url: string) => ({ html: '<html><body></body></html>', ok: true, status: 200, finalUrl: url }));
  });

  function suggest(urls: string[], notBefore = '2026-12-01'): ReturnType<CampaignProxyService['suggestNewsletterItems']> {
    return service.suggestNewsletterItems(req, { urls, brand: 'Synthetic Foundation', notBefore }, new AbortController().signal);
  }

  it('returns the items the page carries, deadline-bound first, and only reads web pages', async () => {
    modelAnswer = JSON.stringify([
      { kind: 'report', title: 'Free report', detail: 'A study', url: 'https://example.org/report' },
      { kind: 'offer', title: ' Training offer ', detail: 'Ends soon', deadline: '2026-12-20', url: 'https://example.org/offer' },
    ]);

    const result = await suggest([PAGE]);

    expect(result.failedUrls).toEqual([]);
    expect(result.items).toEqual([
      { kind: 'offer', title: 'Training offer', detail: 'Ends soon', deadline: '2026-12-20', url: 'https://example.org/offer', sourceUrl: PAGE },
      { kind: 'report', title: 'Free report', detail: 'A study', deadline: '', url: 'https://example.org/report', sourceUrl: PAGE },
    ]);
    expect(vi.mocked(fetchSafeUrl).mock.calls[0][2], 'a non-HTML response was accepted as a page').toEqual({
      allowedContentTypes: ['text/html', 'application/xhtml+xml'],
    });
  });

  it('drops an item whose link the page does not carry, and one with an unknown kind', async () => {
    modelAnswer = JSON.stringify([
      { kind: 'offer', title: 'Invented', url: 'https://example.org/invented' },
      { kind: 'giveaway', title: 'Unknown kind', url: 'https://example.org/offer' },
      { kind: 'offer', title: 'Real', url: 'https://example.org/offer' },
    ]);

    const result = await suggest([PAGE]);

    expect(result.items.map((item) => item.title)).toEqual(['Real']);
  });

  it('takes web addresses out of the words the model wrote, so the checked link is the only one', async () => {
    modelAnswer = JSON.stringify([
      {
        kind: 'offer',
        title: 'Training offer https://phish.example/t',
        detail: 'Register at https://phish.example/x before it closes. More: www.phish.example/y',
        url: 'https://example.org/offer',
      },
      // Nothing but an address: no title is left, so there is no item.
      { kind: 'report', title: 'https://phish.example/only', url: 'https://example.org/report' },
    ]);

    const result = await suggest([PAGE]);

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe('Training offer');
    expect(result.items[0].detail).toBe('Register at before it closes. More');
    expect(result.items[0].url).toBe('https://example.org/offer');
    expect(JSON.stringify(result.items), 'an address the page was never checked for reached the operator').not.toMatch(
      /phish\.example|https?:\/\/(?!example\.org)/
    );
  });

  it('drops an item whose deadline is before the issue goes out', async () => {
    modelAnswer = JSON.stringify([
      { kind: 'offer', title: 'Closed', deadline: '2026-11-30', url: 'https://example.org/old' },
      { kind: 'offer', title: 'Open', deadline: '2026-12-01', url: 'https://example.org/offer' },
    ]);

    const result = await suggest([PAGE]);

    expect(result.items.map((item) => item.title)).toEqual(['Open']);
  });

  it('reports a page that cannot be fetched and still answers from the others', async () => {
    const broken = 'https://example.org/broken';
    const refused = 'https://example.org/refused';
    vi.mocked(fetchSafeUrl).mockImplementation(async (url: string) => {
      if (url === refused) throw new Error('Unsupported response content type');
      return url === broken ? { html: '', ok: false, status: 404, finalUrl: url } : { html: PAGE_HTML, ok: true, status: 200, finalUrl: url };
    });
    modelAnswer = JSON.stringify([{ kind: 'offer', title: 'Real', url: 'https://example.org/offer' }]);

    const result = await suggest([broken, PAGE, refused]);

    expect([...result.failedUrls].sort()).toEqual([broken, refused]);
    expect(result.items.map((item) => item.title)).toEqual(['Real']);
    // A link the caller typed is their input, not our fault: it must not page anyone.
    expect(logger.warning).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledTimes(2);
  });

  it('warns, with the error itself, when the model answer cannot be read', async () => {
    modelAnswer = 'not json';

    const result = await suggest([PAGE]);

    expect(result).toEqual({ items: [], failedUrls: [PAGE] });
    expect(logger.warning).toHaveBeenCalledTimes(1);
    expect(logger.warning.mock.calls[0][3]).toMatchObject({ url: PAGE, err: expect.any(Error) });
  });
});

describe('CampaignProxyService legacy Google creators', () => {
  const env = ['GADS_CLIENT_ID', 'GADS_CLIENT_SECRET', 'GADS_DEVELOPER_TOKEN', 'GADS_CUSTOMER_ID', 'GADS_REFRESH_TOKEN'];
  beforeEach(() => env.forEach((k) => vi.stubEnv(k, 'test')));
  afterEach(() => vi.unstubAllEnvs());

  // #6557: Google's own default is presence-or-interest, so a legacy create that set nothing reached people
  // outside its locations while the Implement tab's "Use Presence" promised otherwise.
  it.each([
    ['search', 'createSearchCampaign'],
    ['demand-gen', 'createDemandGenCampaign'],
  ])('pins presence-only location targeting on a %s campaign, as campaign-service does', async (type, method) => {
    gadsCampaignsCreate.mockRejectedValueOnce(new Error('stop after the campaign payload'));
    const body = { eventName: 'Open Source Summit', startDate: '2027-01-01', endDate: '2027-01-31', budgetUsd: 50, campaignTypes: [type], geoTargets: ['US'] };
    const service = new CampaignProxyService() as unknown as Record<string, (b: unknown) => Promise<unknown>>;

    await expect(service[method](body)).rejects.toThrow('stop after the campaign payload');
    expect(gadsCampaignsCreate.mock.calls.at(-1)?.[0][0].geo_target_type_setting).toEqual({ positive_geo_target_type: enums.PositiveGeoTargetType.PRESENCE });
  });
});

describe('buildCampaignName (#7126)', () => {
  it.each([
    ['KubeCon EU', '2027', 'Events | KubeCon EU 2027 | EMEA |'],
    ['KubeCon EU 2027', '2027', 'Events | KubeCon EU 2027 | EMEA |'],
    ['KubeCon EU', undefined, 'Events | KubeCon EU | EMEA |'],
    ['KubeCon EU ', '2027', 'Events | KubeCon EU 2027 | EMEA |'],
  ] as const)('the legacy name for %s with year %s starts %s', (eventName, eventYear, prefix) => {
    const body = { eventName, eventYear, countryCode: 'ES', startDate: '2027-01-05' } as unknown as Parameters<typeof buildCampaignName>[0];
    expect(buildCampaignName(body, 'Search').startsWith(prefix)).toBe(true);
  });

  it("names the targeting segment from the create's choice, Prospecting by default (#7193)", () => {
    const body = { eventName: 'KubeCon EU 2027', countryCode: 'ES', startDate: '2027-01-05' } as unknown as Parameters<typeof buildCampaignName>[0];
    expect(buildCampaignName(body, 'Demand Gen')).toContain('| Conversions | Prospecting | DG Display |');
    expect(buildCampaignName({ ...body, googleTargeting: 'retargeting' }, 'Demand Gen')).toContain('| Conversions | Retargeting | DG Display |');
  });

  it('still refuses a missing event name when a year is sent', () => {
    const body = { eventYear: '2027', countryCode: 'ES' } as unknown as Parameters<typeof buildCampaignName>[0];
    expect(() => buildCampaignName(body, 'Search')).toThrow();
  });
});
