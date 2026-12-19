// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MAX_REDDIT_HEADLINE_LENGTH,
  REDDIT_CAROUSEL_HEADLINE_MAX,
  REDDIT_CAROUSEL_MAX_CARDS,
  REDDIT_CAROUSEL_MIN_CARDS,
} from '../constants/campaign.constants';
import type {
  CreativeAssetLibraryState,
  CreativeAssetQueueItem,
  RedditCampaignCreateRequest,
  RedditCarouselCardDraft,
  RedditCarouselCardView,
  RedditConfigRefusal,
  RedditObjective,
  RedditVideoPostOption,
} from '../interfaces/campaign.interface';
import { storedCreativeAssetLabel } from './campaign-google-creative.utils';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { goDestinationUrlParts } from './campaign-reddit-utm.utils';
import { goParseUuid } from './go-uuid.utils';

/**
 * A Reddit carousel post from stored images (#7481): `redditConfig.carouselCards`, held to campaign-service's
 * `checkRedditCarouselShape`, `checkRedditCarouselChoice` and `reddit.ValidateCarouselCardText`
 * (`internal/dispatch/reddit_carousel.go`, `internal/platform/reddit/carousel.go`, #661) in their order, so a create
 * campaign-service would refuse is refused here first. Messages name a card by its position and never echo a headline
 * or a URL (a URL may carry a secret in its query).
 */

const FIELD = 'redditConfig.carouselCards';
const NOT_ENABLED = 'Reddit carousel posts are not enabled on this deployment. Remove the carousel and create again.';
const CARD_COUNT = `A carousel takes ${REDDIT_CAROUSEL_MIN_CARDS} to ${REDDIT_CAROUSEL_MAX_CARDS} cards.`;
const CARD_KEYS = ['imageAssetId', 'headline', 'destinationUrl'] as const;
/** The creatives a carousel replaces: one creative per ad, as for a video post. */
const OTHER_CREATIVE_KEYS = ['postUrl', 'imageUrl', 'imageAssetId', 'videoAssetId', 'thumbnailAssetId'] as const;
/** The keys read beside a carousel, which must be spelled exactly once a carousel is sent. */
const NEIGHBOUR_KEYS = [...OTHER_CREATIVE_KEYS, 'variants', 'objective'] as const;

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** Whether `key` is set to a non-blank string, as campaign-service's best-effort decode reads it (anything else is blank). */
function setText(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  return typeof value === 'string' && goTrimSpace(value) !== '';
}

/**
 * Whether a query string parses as Go's `url.ParseQuery` reads it: no `;` separator, and every `%` a valid escape.
 * campaign-service refuses the card otherwise, since it would silently drop a malformed pair when adding UTMs.
 */
function goQueryParses(query: string): boolean {
  if (query.includes(';')) return false;
  // Go's QueryUnescape only needs each `%` to start two hex digits; the bytes need not be UTF-8 (`%ff` parses).
  return !/%(?![0-9A-Fa-f]{2})/.test(query);
}

/**
 * Why a card's destination URL cannot be sent, or `null`, read as campaign-service's `url.Parse` reads it: an absolute
 * http or https URL with a host, no user info at all, and a raw query (the fragment cut off first) that parses.
 */
function destinationProblem(text: string): string | null {
  const url = goDestinationUrlParts(text);
  if (url === null || (url.scheme !== 'http' && url.scheme !== 'https') || url.hostname === '') return 'must be an absolute http or https URL';
  if (url.hasUser) return 'must not contain a user name or password';
  return goQueryParses(url.rawQuery) ? null : 'has a malformed query string';
}

/**
 * Why `raw`'s carousel cannot be sent, or `null` (#7481). Typed runtime checks, since the create route forwards
 * `redditConfig` as it comes. `enabled` is `canSetRedditCarousel` (URL signing configured and campaign-service's
 * `REDDIT_CAROUSEL_ENABLED` on); `adPerVariantEnabled` is `canSetRedditAdPerVariant`. Refused, in campaign-service's
 * order:
 *
 * - a different spelling of `carouselCards`, or of a card's keys, whatever the flag: it would reach campaign-service past
 *   the checks here;
 * - a value that is not a list of objects with text fields (`null`, or no key at all, is no carousel);
 * - any carousel while this deployment cannot send one, even an empty list, which campaign-service reads as supplied;
 * - a different spelling of a post URL, image, video or `variants` key beside a carousel;
 * - a carousel beside a post URL, an image or a video;
 * - a carousel with the Video Views objective: Reddit runs video ads only for a video goal;
 * - a carousel with 2 or more variants while one ad per variant is on: a carousel is one post and one ad;
 * - variant 1's headline over 300 characters: it heads the carousel post;
 * - fewer than 2 or more than 6 cards;
 * - then per card, in order: the image (required, an asset id), the headline (required, at most 180 characters) and the
 *   destination URL (required, an absolute http or https URL with no credentials and a query that parses).
 *
 * Left to campaign-service: whether each image exists for this brief and is a PNG or JPEG.
 */
export function redditCarouselRefusal(raw: unknown, enabled: boolean, adPerVariantEnabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return null;
  if (Object.keys(config).some((key) => key !== 'carouselCards' && foldKey(key) === foldKey('carouselCards'))) {
    return { field: FIELD, message: 'Send it as "carouselCards", spelled exactly.' };
  }
  const value = config['carouselCards'];
  if (value === undefined || value === null) return null;
  // An oversized list is refused before any card is read: the route takes large bodies, and 7 already says too many.
  if (Array.isArray(value) && value.length > REDDIT_CAROUSEL_MAX_CARDS) {
    if (!enabled) return { field: FIELD, message: NOT_ENABLED };
    return { field: FIELD, message: CARD_COUNT };
  }
  const cards = Array.isArray(value) ? value.map(plainRecord) : null;
  if (cards === null || cards.some((card) => card === null)) {
    return { field: FIELD, message: 'Send the carousel as a list of cards, each with an imageAssetId, a headline and a destinationUrl.' };
  }
  for (const card of cards as Record<string, unknown>[]) {
    for (const key of Object.keys(card)) {
      const known = CARD_KEYS.find((k) => foldKey(k) === foldKey(key));
      if (known !== undefined && known !== key) return { field: FIELD, message: `Send each card's "${known}" spelled exactly.` };
      if (known !== undefined && card[key] !== null && typeof card[key] !== 'string') {
        return { field: FIELD, message: "Send each card's image id, headline and destination URL as text." };
      }
    }
  }
  if (!enabled) {
    return { field: FIELD, message: NOT_ENABLED };
  }
  // Go decodes these case-insensitively too, so a different spelling would slip past the checks below.
  for (const key of Object.keys(config)) {
    const known = NEIGHBOUR_KEYS.find((k) => foldKey(k) === foldKey(key));
    if (known !== undefined && known !== key) return { field: `redditConfig.${known}`, message: `Send "${known}" spelled exactly with a carousel.` };
  }
  if (OTHER_CREATIVE_KEYS.some((key) => setText(config, key))) {
    return { field: FIELD, message: 'A carousel cannot also promote an existing post or carry an image or a video. Keep only the carousel.' };
  }
  // Reddit runs video ads only for a video goal, and campaign-service checks the goal without the creative.
  const objectiveProblem = redditCarouselObjectiveProblem(config['objective'] === 'video_views' ? 'video_views' : null);
  if (objectiveProblem !== null) return { field: 'redditConfig.objective', message: objectiveProblem };
  const variants = config['variants'];
  if (adPerVariantEnabled && Array.isArray(variants) && variants.length >= 2) {
    return { field: 'redditConfig.variants', message: 'A carousel makes one Reddit ad, so send one variant with it.' };
  }
  // Variant 1's headline heads the carousel post whatever the variants capability says; campaign-service refuses it over 300.
  const first = Array.isArray(variants) ? plainRecord(variants[0]) : null;
  // Go decodes `Headline` too, which would carry a long headline past the check below.
  if (first !== null && Object.keys(first).some((key) => key !== 'headline' && foldKey(key) === 'headline')) {
    return { field: 'redditConfig.variants[0].headline', message: 'Send variant 1\'s "headline" spelled exactly with a carousel.' };
  }
  const firstHeadline = first !== null && typeof first['headline'] === 'string' ? [...goTrimSpace(first['headline'])].length : 0;
  if (firstHeadline > MAX_REDDIT_HEADLINE_LENGTH) {
    return {
      field: 'redditConfig.variants[0].headline',
      message: `Variant 1's headline heads the carousel post and is ${firstHeadline} characters. Reddit allows at most ${MAX_REDDIT_HEADLINE_LENGTH}; shorten it in the brief.`,
    };
  }
  if (cards.length < REDDIT_CAROUSEL_MIN_CARDS || cards.length > REDDIT_CAROUSEL_MAX_CARDS) {
    return { field: FIELD, message: CARD_COUNT };
  }
  for (const [index, entry] of (cards as Record<string, unknown>[]).entries()) {
    const card = `${FIELD}[${index}]`;
    const text = (key: (typeof CARD_KEYS)[number]): string => (typeof entry[key] === 'string' ? goTrimSpace(entry[key] as string) : '');
    const imageAssetId = text('imageAssetId');
    if (imageAssetId === '') return { field: `${card}.imageAssetId`, message: `Card ${index + 1} needs an image.` };
    if (goParseUuid(imageAssetId) === null) {
      return { field: `${card}.imageAssetId`, message: `Card ${index + 1}'s image is not a valid asset id. Choose it again.` };
    }
    const headline = text('headline');
    if (headline === '') return { field: `${card}.headline`, message: `Card ${index + 1} needs a headline.` };
    if ([...headline].length > REDDIT_CAROUSEL_HEADLINE_MAX) {
      return { field: `${card}.headline`, message: `Keep card ${index + 1}'s headline to ${REDDIT_CAROUSEL_HEADLINE_MAX} characters.` };
    }
    const destinationUrl = text('destinationUrl');
    if (destinationUrl === '') return { field: `${card}.destinationUrl`, message: `Card ${index + 1} needs a destination URL.` };
    const problem = destinationProblem(destinationUrl);
    if (problem !== null) return { field: `${card}.destinationUrl`, message: `Card ${index + 1}'s destination URL ${problem}.` };
  }
  return null;
}

// === The Implement tab's carousel editor (#7481) ===

/** Whether the carousel is offered: only an explicit yes from `CampaignListResult.redditCarouselEnabled`. */
export function redditCarouselCapability(enabled: boolean | null): boolean {
  return enabled === true;
}

/**
 * Whether a create is a carousel: offered on an explicit yes, and started (it has cards). Then the post is authored from
 * the cards, variant 1 alone heads it, and Create waits until every card is complete. Cards restored after the capability
 * went off are kept, but send nothing: the create is exactly as before.
 */
export function redditCarouselChosen(cards: readonly RedditCarouselCardDraft[], enabled: boolean | null): boolean {
  return redditCarouselCapability(enabled) && cards.length > 0;
}

/** A new empty card linking to `destinationUrl`, keyed after the highest `card-<n>` already in `cards`. */
export function newRedditCarouselCardDraft(cards: readonly RedditCarouselCardDraft[], destinationUrl: string): RedditCarouselCardDraft {
  const next = cards.reduce((max, card) => Math.max(max, Number(/^card-(\d+)$/.exec(card.key)?.[1] ?? 0)), 0) + 1;
  return { key: `card-${next}`, imageAssetId: '', imageAssetBriefId: '', headline: '', destinationUrl };
}

/**
 * The cards a carousel starts from: one per variant headline (at most 6, each cut to the headline limit), padded with
 * empty cards to 2, every card linking to `destinationUrl` (the registration page).
 */
export function redditCarouselStart(headlines: readonly string[], destinationUrl: string): RedditCarouselCardDraft[] {
  const cards: RedditCarouselCardDraft[] = [];
  for (const headline of headlines.slice(0, REDDIT_CAROUSEL_MAX_CARDS)) {
    cards.push({ ...newRedditCarouselCardDraft(cards, destinationUrl), headline: [...headline.trim()].slice(0, REDDIT_CAROUSEL_HEADLINE_MAX).join('') });
  }
  while (cards.length < REDDIT_CAROUSEL_MIN_CARDS) cards.push(newRedditCarouselCardDraft(cards, destinationUrl));
  return cards;
}

/** Why a card's picked image cannot be sent, or `''`: stored for another brief, or no longer in a library that was read. */
function imageProblem(card: RedditCarouselCardDraft, library: CreativeAssetLibraryState, briefId: string): string {
  if (card.imageAssetId === '' || briefId === '') return '';
  if (card.imageAssetBriefId !== briefId) return "Stored for a different brief. Choose an image from this brief's library.";
  if (library.status === 'ready' && !library.assets.some((asset) => asset.id === card.imageAssetId))
    return "No longer in the brief's library. Choose another image.";
  return '';
}

/**
 * The file names this session uploaded into `briefId`'s library, by stored asset id: same-size images otherwise share a
 * metadata label, so a picker could not tell them apart.
 */
export function creativeUploadNamesByAsset(queue: readonly CreativeAssetQueueItem[], briefId: string): Record<string, string> {
  const names: Record<string, string> = {};
  for (const item of queue) if (briefId !== '' && item.briefId === briefId && item.assetId !== '') names[item.assetId] = item.name;
  return names;
}

/**
 * The stored images a card's picker offers, each named by its uploaded file when known (`uploadNames`) and its metadata
 * label otherwise, a held image the library does not list kept by id, and a first "No image" option while one is held.
 */
function imageOptions(library: CreativeAssetLibraryState, held: string, uploadNames: Readonly<Record<string, string>>): RedditVideoPostOption[] {
  const options = library.assets.map((asset) => {
    const label = storedCreativeAssetLabel(asset);
    const name = uploadNames[asset.id];
    return { value: asset.id, label: name ? `${name} (${label})` : label };
  });
  if (held !== '' && !library.assets.some((asset) => asset.id === held)) options.unshift({ value: held, label: `Stored image ${held.slice(0, 8)}` });
  if (held !== '') options.unshift({ value: '', label: 'No image (choose again)' });
  return options;
}

/** Why a card's headline cannot be sent, or `''`, as the create's refusal reads it. */
function headlineError(headline: string): string {
  const text = goTrimSpace(headline);
  if (text === '') return 'Enter a headline.';
  return [...text].length > REDDIT_CAROUSEL_HEADLINE_MAX ? `Keep it to ${REDDIT_CAROUSEL_HEADLINE_MAX} characters.` : '';
}

/** Why a card's link cannot be sent, or `''`, as the create's refusal reads it. */
function destinationUrlError(destinationUrl: string): string {
  const text = goTrimSpace(destinationUrl);
  if (text === '') return 'Enter a link.';
  const problem = destinationProblem(text);
  return problem === null ? '' : `This link ${problem}.`;
}

/** Each card as the editor shows it, with each field's own error. */
export function redditCarouselCardViews(
  cards: readonly RedditCarouselCardDraft[],
  library: CreativeAssetLibraryState,
  briefId: string,
  uploadNames: Readonly<Record<string, string>> = {}
): RedditCarouselCardView[] {
  return cards.map((card, index) => ({
    ...card,
    position: index + 1,
    imageOptions: imageOptions(library, card.imageAssetId, uploadNames),
    imageProblem: imageProblem(card, library, briefId),
    imageError: imageProblem(card, library, briefId) || (card.imageAssetId === '' ? 'Choose an image.' : ''),
    headlineError: headlineError(card.headline),
    destinationUrlError: destinationUrlError(card.destinationUrl),
  }));
}

/**
 * Why a carousel cannot go with `objective`, or `null`: Video Views promotes a video, which a carousel cannot carry, so
 * no carousel is offered for it and cards already made wait (kept) until the objective or the carousel changes.
 */
export function redditCarouselObjectiveProblem(objective: RedditObjective | null): string | null {
  return objective === 'video_views'
    ? 'Video Views promotes a video, so it cannot send a carousel. Choose another objective, or stop using the carousel.'
    : null;
}

/**
 * The request's carousel: nothing unless a carousel is chosen; otherwise every card in order, trimmed, with its image
 * only when it was picked for the brief now open. A pick for another brief is sent as no image, which holds Create
 * (`redditCarouselCreateRefusal`) rather than naming another brief's asset.
 */
export function redditCarouselField(
  cards: readonly RedditCarouselCardDraft[],
  briefId: string,
  enabled: boolean | null
): Pick<RedditCampaignCreateRequest, 'carouselCards'> {
  if (!redditCarouselChosen(cards, enabled)) return {};
  return {
    carouselCards: cards.map((card) => ({
      imageAssetId: card.imageAssetId !== '' && card.imageAssetBriefId === briefId ? card.imageAssetId : '',
      headline: goTrimSpace(card.headline),
      destinationUrl: goTrimSpace(card.destinationUrl),
    })),
  };
}

/**
 * Why a carousel create waits, or `null`; nothing without cards. In order: cards kept from a draft while this deployment
 * cannot send a carousel (Create would drop them); an objective a carousel cannot serve; no brief id (the images are the
 * saved brief's); a picked image the editor marks; then the request the tab would send (`config`: its post, image,
 * video, variants and cards), checked by `redditCarouselRefusal` as the create route will.
 */
export function redditCarouselCreateRefusal(
  cards: readonly RedditCarouselCardDraft[],
  enabled: boolean | null,
  library: CreativeAssetLibraryState,
  briefId: string,
  config: Record<string, unknown>,
  adPerVariantEnabled: boolean,
  objective: RedditObjective | null = null
): string | null {
  if (cards.length === 0) return null;
  if (!redditCarouselCapability(enabled)) {
    return 'This draft holds a carousel, which this deployment cannot send now. Remove the carousel to create without it.';
  }
  const objectiveProblem = redditCarouselObjectiveProblem(objective);
  if (objectiveProblem !== null) return objectiveProblem;
  if (briefId === '') return 'Save the brief to send its carousel.';
  const misfit = redditCarouselCardViews(cards, library, briefId).find((view) => view.imageProblem !== '');
  if (misfit) return `Card ${misfit.position}: ${misfit.imageProblem}`;
  return redditCarouselRefusal(config, true, adPerVariantEnabled)?.message ?? null;
}

/** A stored draft's cards, each with a key not seen before and every field as text: a draft is replayed from unvalidated JSON. */
export function redditCarouselCardsFromDraft(stored: unknown): RedditCarouselCardDraft[] | undefined {
  if (!Array.isArray(stored)) return undefined;
  const seen = new Set<string>();
  const cards: RedditCarouselCardDraft[] = [];
  for (const entry of stored) {
    const card = plainRecord(entry);
    const key = card?.['key'];
    if (card === null || typeof key !== 'string' || seen.has(key)) continue;
    seen.add(key);
    const text = (field: string): string => (typeof card[field] === 'string' ? (card[field] as string) : '');
    cards.push({
      key,
      imageAssetId: text('imageAssetId'),
      imageAssetBriefId: text('imageAssetBriefId'),
      headline: text('headline'),
      destinationUrl: text('destinationUrl'),
    });
  }
  return cards;
}
