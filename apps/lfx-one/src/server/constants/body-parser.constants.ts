// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * JSON and urlencoded body limit for `/api` and `/public/api`. The largest legitimate public body is a
 * vote-link response (50 prompts of up to 5000 characters each), which stays under this in UTF-8.
 */
export const DEFAULT_BODY_LIMIT = '1mb';

/** JSON and urlencoded body limit for the routes listed below, whose legitimate payloads can exceed the default. */
export const LARGE_BODY_LIMIT = '15mb';

/**
 * POST routes that take the larger limit, as Express paths. Each one carries documents, logos or
 * newsletter/rich-text bodies that can exceed 1 MB:
 * - mktg-agents: generate inputs (brand-kit logos are sized against 15 MB, see `BRAND_KIT_MAX_LOGO_PAYLOAD_CHARS`)
 * - newsletters and editions: `body_layout` up to 800 KB plus `body_html`
 * - campaigns/create: two HubSpot HTML bodies plus the campaign
 * - mailing lists: the rich-text description has no size cap, and a sync apply carries uncapped add/remove lists
 */
export const LARGE_BODY_POST_ROUTES = [
  '/api/mktg-agents/chat',
  '/api/mktg-agents/brand-kit/generate',
  '/api/mktg-agents/foundation-message/generate',
  '/api/mktg-agents/boilerplates/generate',
  '/api/mktg-agents/icp/generate',
  '/api/mktg-agents/faq/generate',
  '/api/mktg-agents/linkedin-post/generate',
  '/api/projects/:projectUid/newsletters',
  '/api/projects/:projectUid/newsletters/test-send',
  '/api/projects/:projectUid/newsletters/render-preview',
  '/api/projects/:projectUid/newsletter-publications/:publicationUid/editions',
  '/api/campaigns/create',
  '/api/mailing-lists',
  '/api/mailing-lists/:id/sync-apply',
  '/api/mailing-lists/:id/sync-apply/start',
];

/** PUT routes that take the larger limit; same reasons as `LARGE_BODY_POST_ROUTES`. */
export const LARGE_BODY_PUT_ROUTES = ['/api/projects/:projectUid/newsletters/:newsletterUid', '/api/mailing-lists/:id'];
