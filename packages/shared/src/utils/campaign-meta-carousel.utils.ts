// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_AD_FORMATS,
  META_CAROUSEL_LINKS_OFF_MESSAGE,
  META_CAROUSEL_MAX_CARDS,
  META_CAROUSEL_MIN_CARDS,
  META_CAROUSEL_OFF_MESSAGE,
  META_CHAR_LIMITS,
  META_THUMBNAILS_OFF_PROBLEM,
} from '../constants/campaign.constants';
import type {
  CreativeAssetLibraryState,
  LinkedInCarouselImageOption,
  MetaAdFormat,
  MetaAdVariant,
  MetaCarouselCardDraft,
  MetaCarouselCardView,
  MetaCarouselImageContext,
  MetaCarouselOptions,
  MetaConfigRefusal,
  MetaVariantVideoDraft,
} from '../interfaces/campaign.interface';
import { storedCreativeAssetLabel } from './campaign-google-creative.utils';
import { foldKey } from './campaign-linkedin-config.utils';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';
import { metaVideoRefusal } from './campaign-meta-video.utils';
import { metaStoredVideoOptions, metaStoredVideoProblem } from './campaign-meta-video-form.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { goDestinationUrlParts, goQueryParses } from './campaign-reddit-utm.utils';

/**
 * Meta carousel ads (#6331): `metaConfig.format`, and a carousel's cards in `metaConfig.variants`. One set of rules for
 * the create route (which answers a refusal with a 400), mirroring campaign-service's `checkMetaFormat`,
 * `meta.NormalizeFormat`, `meta.CheckCarouselLeadForm` and `meta.ValidateCarousel` (campaign-service#550 gap 10, v1.0.44),
 * in their order. No message repeats what the caller sent: a card is named by its position only.
 */

/** A non-blank string, trimmed, as campaign-service's `strings.TrimSpace(...) != ""`. */
function hasText(value: unknown): value is string {
  return typeof value === 'string' && goTrimSpace(value) !== '';
}

/** `format` trimmed and lower-cased, as `meta.NormalizeFormat` reads it; blank for an absent or blank one. */
function normalizedFormat(raw: Record<string, unknown> | undefined): string {
  const format = raw?.['format'];
  return typeof format === 'string' ? goTrimSpace(format).toLowerCase() : '';
}

/**
 * Why a card's own link cannot be sent, as a clause, or `''` (#8100), read as campaign-service's `validateRegistrationURL`
 * reads it: an absolute https URL with a host, no user info, and a query that parses. Blank is no link. Never echoes it.
 */
export function metaCarouselLinkProblem(link: string): string {
  if (!hasText(link)) return '';
  const url = goDestinationUrlParts(goTrimSpace(link));
  if (url === null || url.scheme !== 'https' || url.hostname === '') return 'must be a full https:// address';
  if (url.hasUser) return 'must not contain a user name or password';
  return goQueryParses(url.rawQuery) ? '' : 'has a malformed query string';
}

/**
 * Why a variant's `linkUrl` cannot be sent, or `null` (#8100), as campaign-service's `checkMetaCardLinks`: first, whatever
 * the flag, another spelling of the key, which campaign-service would read past every check here, and a value that is not
 * text; then any link while `enabled` is not a yes, one outside a carousel, and one {@link metaCarouselLinkProblem} names.
 */
function metaCardLinkRefusal(variants: readonly unknown[], carousel: boolean, enabled: boolean): MetaConfigRefusal | null {
  const cards = variants.map((entry) => metaConfigRecord(entry));
  const field = (i: number): string => `metaConfig.variants[${i}].linkUrl`;
  for (const [i, card] of cards.entries()) {
    if (card && Object.keys(card).some((key) => key !== 'linkUrl' && foldKey(key) === foldKey('linkUrl'))) {
      return { field: field(i), message: `Send variant ${i + 1}'s link as ${field(i)}, spelled exactly.` };
    }
    const value = card?.['linkUrl'];
    if (value !== undefined && value !== null && typeof value !== 'string') return { field: field(i), message: `Variant ${i + 1}'s link must be text.` };
  }
  for (const [i, card] of cards.entries()) {
    const link = card?.['linkUrl'];
    if (!hasText(link)) continue;
    if (!enabled) return { field: field(i), message: META_CAROUSEL_LINKS_OFF_MESSAGE };
    if (!carousel) return { field: field(i), message: 'Only a card of a carousel opens a page of its own.' };
    const problem = metaCarouselLinkProblem(link);
    if (problem !== '') return { field: field(i), message: `Card ${i + 1}'s link ${problem}.` };
  }
  return null;
}

/** Why a card can't run beside a lead form, or `null` (#8102), as campaign-service's `CheckCarouselLeadForm`: a video, or a link of its own. */
function leadFormCardRefusal(variants: readonly unknown[]): MetaConfigRefusal | null {
  for (const [i, entry] of variants.entries()) {
    const card = metaConfigRecord(entry);
    if (hasText(card?.['videoAssetId'])) {
      return { field: `metaConfig.variants[${i}].videoAssetId`, message: `A carousel with a lead form takes image cards only. Use an image on card ${i + 1}.` };
    }
    if (hasText(card?.['linkUrl'])) {
      return { field: `metaConfig.variants[${i}].linkUrl`, message: `Every card of a carousel with a lead form opens the form. Remove card ${i + 1}'s link.` };
    }
  }
  return null;
}

/**
 * Why `raw`'s format cannot be sent, or `null`. `carouselEnabled` is `canSetMetaCarousel()`, `options`
 * the capabilities a card needs beyond it. In campaign-service's order:
 *
 * 1. a `format` of another JSON type than text (null is absent), then a card's own link (`metaCardLinkRefusal`);
 * 2. while carousel ads are off, any format but blank or single, with a message that names no format;
 * 3. a format other than single or carousel;
 * 4. for a carousel: a `leadFormId`, or, where it is taken (#8102), a card beside it that plays a video or has its own link,
 *    since every card opens the form; then 2 to 10 variants; variant 1's `primaryText` (the one message); then per card,
 *    in order, no video unless video cards are on (#8101; the video's own rules are `metaVideoRefusal`'s), a video or an
 *    image (`imageUrl` or `imageAssetId`), and a `primaryText` empty or identical to card 1's.
 */
export function metaCarouselRefusal(raw: unknown, carouselEnabled: boolean, options: MetaCarouselOptions = {}): MetaConfigRefusal | null {
  const record = metaConfigRecord(raw);
  const format = record?.['format'];
  if (format !== undefined && format !== null && typeof format !== 'string') {
    return { field: 'metaConfig.format', message: 'The Meta ad format must be text.' };
  }
  const value = normalizedFormat(record);
  const cards: unknown = record?.['variants'];
  const variants: unknown[] = Array.isArray(cards) ? cards : [];
  const link = metaCardLinkRefusal(variants, value === 'carousel', carouselEnabled && options.cardLinks === true);
  if (link !== null) return link;
  if (value === '' || value === 'single') return null;
  if (!carouselEnabled) return { field: 'metaConfig.format', message: META_CAROUSEL_OFF_MESSAGE };
  if (value !== 'carousel') return { field: 'metaConfig.format', message: `The Meta ad format must be one of ${META_AD_FORMATS.join(', ')}.` };

  const leadForm = hasText(record?.['leadFormId']);
  if (leadForm && options.leadForm !== true) {
    return { field: 'metaConfig.format', message: 'A carousel ad cannot use a lead form. Create single-image ads, or remove the lead form.' };
  }
  const beside = leadForm ? leadFormCardRefusal(variants) : null;
  if (beside !== null) return beside;
  if (variants.length < META_CAROUSEL_MIN_CARDS || variants.length > META_CAROUSEL_MAX_CARDS) {
    return { field: 'metaConfig.format', message: `A carousel needs ${META_CAROUSEL_MIN_CARDS} to ${META_CAROUSEL_MAX_CARDS} variants, one per card.` };
  }
  const first = metaConfigRecord(variants[0])?.['primaryText'];
  if (!hasText(first)) {
    return { field: 'metaConfig.variants[0].primaryText', message: "A carousel's message is card 1's primary text, which is required." };
  }
  const message = goTrimSpace(first);
  for (const [i, entry] of variants.entries()) {
    const card = metaConfigRecord(entry);
    const video = hasText(card?.['videoAssetId']);
    if (video && options.videoCards !== true) {
      return { field: `metaConfig.variants[${i}].videoAssetId`, message: `Card ${i + 1} of a carousel carries an image, not a video.` };
    }
    if (!video && !hasText(card?.['imageUrl']) && !hasText(card?.['imageAssetId'])) {
      return { field: `metaConfig.variants[${i}]`, message: `Card ${i + 1} of a carousel needs an image${options.videoCards ? ' or a video' : ''}.` };
    }
    const text = card?.['primaryText'];
    if (i > 0 && hasText(text) && goTrimSpace(text) !== message) {
      return {
        field: `metaConfig.variants[${i}].primaryText`,
        message: `A carousel has one message, card 1's primary text. Leave card ${i + 1}'s primary text empty or make it identical.`,
      };
    }
  }
  return null;
}

/**
 * The `format` a create sends for an ACCEPTED config ({@link metaCarouselRefusal} is `null`): the normalized value, or
 * `null` to send none for an absent or blank one (campaign-service reads that as single).
 */
export function metaAdFormatToSend(raw: unknown): MetaAdFormat | null {
  const value = normalizedFormat(metaConfigRecord(raw));
  return (META_AD_FORMATS as readonly string[]).includes(value) ? (value as MetaAdFormat) : null;
}

/*
 * The Implement tab's carousel (#6331): whether it is chosen and sent, the cards the editor starts from and shows, what a
 * create sends, why Create waits, and a stored draft's cards. Create is held to `metaCarouselRefusal`, as the create
 * route holds it.
 */

/** Whether this create is a carousel: chosen, and offered on an explicit yes (`CampaignListResult.metaCarouselEnabled`). */
export function metaCarouselChosen(format: MetaAdFormat, enabled: boolean | null): boolean {
  return format === 'carousel' && enabled === true;
}

/** Whether a carousel is chosen while this deployment does not offer it (off, or not read yet): Create is held, never sent as single ads. */
export function metaCarouselUnavailable(format: MetaAdFormat, enabled: boolean | null): boolean {
  return format === 'carousel' && enabled !== true;
}

/**
 * Whether this deployment offers a Meta carousel: its own capability AND the Meta image capability, since every card
 * needs an image or a stored video (#8101), and both come with it. An explicit no from either is no; both unread or one unread is
 * `null` (not yet known), so a restored carousel is held rather than sent or offered.
 */
export function metaCarouselOffered(carouselEnabled: boolean | null, creativeEnabled: boolean | null): boolean | null {
  if (carouselEnabled === false || creativeEnabled === false) return false;
  if (carouselEnabled === true && creativeEnabled === true) return true;
  return null;
}

/** A new empty card, keyed after the highest `card-<n>` already in `cards`. */
export function newMetaCarouselCardDraft(cards: readonly MetaCarouselCardDraft[]): MetaCarouselCardDraft {
  const next = cards.reduce((max, card) => Math.max(max, Number(/^card-(\d+)$/.exec(card.key)?.[1] ?? 0)), 0) + 1;
  return {
    key: `card-${next}`,
    imageAssetId: '',
    imageAssetBriefId: '',
    imageUrl: '',
    headline: '',
    description: '',
    linkUrl: '',
    videoAssetId: '',
    videoAssetBriefId: '',
  };
}

/**
 * The cards and message a first switch to carousel starts from: a card per brief variant (its headline and description),
 * at most 10 and padded with empty cards to 2, and the first variant's primary text as the one message.
 */
export function metaCarouselSeed(variants: readonly MetaAdVariant[]): { cards: MetaCarouselCardDraft[]; message: string } {
  const cards: MetaCarouselCardDraft[] = [];
  for (const variant of variants.slice(0, META_CAROUSEL_MAX_CARDS)) {
    cards.push({ ...newMetaCarouselCardDraft(cards), headline: variant.headline ?? '', description: variant.description ?? '' });
  }
  while (cards.length < META_CAROUSEL_MIN_CARDS) cards.push(newMetaCarouselCardDraft(cards));
  return { cards, message: variants.find((variant) => hasText(variant.primaryText))?.primaryText ?? '' };
}

/**
 * The stored images a card's picker offers, a logo marked as one (#6879), a held image the library does not list kept by id, and, while one is held, a
 * first option (`''`, labelled `noImage`) that clears it.
 */
function metaCarouselImageOptions(library: CreativeAssetLibraryState, held: string, noImage: string): LinkedInCarouselImageOption[] {
  const options = library.assets.map((asset) => ({ value: asset.id, label: `${storedCreativeAssetLabel(asset)}${asset.role === 'logo' ? ' · logo' : ''}` }));
  if (held !== '' && !library.assets.some((asset) => asset.id === held)) options.unshift({ value: held, label: `Stored image ${held.slice(0, 8)}` });
  if (held !== '') options.unshift({ value: '', label: noImage });
  return options;
}

/** Why a card's picked image cannot be sent, or `''`: stored for another brief, or no longer in a library that was read. */
function metaCarouselImageProblem(card: MetaCarouselCardDraft, library: CreativeAssetLibraryState, briefId: string): string {
  if (card.imageAssetId === '' || briefId === '') return '';
  if (card.imageAssetBriefId !== briefId) return "Stored for a different brief. Choose an image from this brief's library.";
  if (library.status === 'ready' && !library.assets.some((asset) => asset.id === card.imageAssetId))
    return "No longer in the brief's library. Choose another image.";
  return '';
}

/**
 * Why a card's picked image may not suit an ad, or `''` (#6879): it was stored as a logo, which a card shows full size.
 * A warning, not a refusal, as Google's C4 check: the operator may mean it. Only an image stored with a role says so.
 */
function metaCarouselImageWarning(card: MetaCarouselCardDraft, library: CreativeAssetLibraryState): string {
  if (card.imageAssetId === '') return '';
  const asset = library.assets.find((candidate) => candidate.id === card.imageAssetId);
  return asset?.role === 'logo' ? 'This image was stored as a logo. A carousel card shows it full size, so choose an ad image unless you mean it.' : '';
}

/** {@link metaCarouselLinkProblem} as the card shows it, or `''`. */
function linkMessage(link: string): string {
  const problem = metaCarouselLinkProblem(link);
  return problem === '' ? '' : `The link ${problem}.`;
}

/** A card's picked video as the video helpers read one. */
function cardVideo(card: MetaCarouselCardDraft): MetaVariantVideoDraft {
  return { assetId: card.videoAssetId, assetName: '', assetBriefId: card.videoAssetBriefId };
}

/**
 * The stored videos a card's picker offers (#8101): the library's, those uploaded since it was read (`fresh`, so a failed
 * reload hides none), and one held for another brief, kept by id so it can be taken off.
 */
function cardVideoOptions(
  card: MetaCarouselCardDraft,
  library: CreativeAssetLibraryState,
  briefId: string,
  uploaded: readonly MetaVariantVideoDraft[],
  fresh: readonly string[]
): LinkedInCarouselImageOption[] {
  const options = metaStoredVideoOptions(
    [cardVideo(card), ...uploaded.filter((video) => fresh.includes(video.assetId))],
    library,
    briefId,
    uploaded,
    'No video (image card)'
  );
  if (options.some((option) => option.value === card.videoAssetId)) return options;
  return [...options, { value: card.videoAssetId, label: `Stored video ${card.videoAssetId.slice(0, 8)}` }];
}

/** Why the cards' video lists are empty, or `''` (#8101): videos are uploaded under a single ad, not in the editor. */
export function metaCarouselVideosNote(library: CreativeAssetLibraryState, fresh: readonly string[] = []): string {
  if (library.status !== 'ready' || fresh.length > 0 || (library.videos ?? []).length > 0) return '';
  return 'No videos are stored for this brief yet. To add one, set the ad format to single ads, upload it under an ad, then switch back.';
}

/** The stored videos the cards name, whatever their brief: the library will not delete them (#8101). */
export function metaCarouselVideoIds(cards: readonly MetaCarouselCardDraft[]): string[] {
  return [...new Set(cards.map((card) => card.videoAssetId).filter((id) => id !== ''))];
}

/** `cards` with `assetId` taken off every card that plays it: a stored video deleted, or taken off the ads in the library (#8101). */
export function metaCarouselCardsWithoutVideo(cards: readonly MetaCarouselCardDraft[], assetId: string): MetaCarouselCardDraft[] {
  return cards.map((card) => (card.videoAssetId === assetId ? { ...card, videoAssetId: '', videoAssetBriefId: '' } : { ...card }));
}

/** Whether a card's own image is used: always on an image card, and on a video card where it is the thumbnail (#8099). */
function imageUsed(card: MetaCarouselCardDraft, thumbnails: boolean): boolean {
  return card.videoAssetId === '' || thumbnails;
}

/** Whether a video card holds a thumbnail where none is taken: said and cleared, never dropped without a word (#8101). */
function thumbnailUnsent(card: MetaCarouselCardDraft, thumbnails: boolean): boolean {
  return card.imageAssetId !== '' && !imageUsed(card, thumbnails);
}

/** Each card as the editor shows it; `uploaded` names the videos uploaded on this tab, `fresh` those the library read predates. */
export function metaCarouselCardViews(
  cards: readonly MetaCarouselCardDraft[],
  library: CreativeAssetLibraryState,
  briefId: string,
  media: { thumbnails?: boolean; uploaded?: readonly MetaVariantVideoDraft[]; fresh?: readonly string[] } = {}
): MetaCarouselCardView[] {
  return cards.map((card, index) => ({
    ...card,
    position: index + 1,
    imageProblem: thumbnailUnsent(card, media.thumbnails === true) ? META_THUMBNAILS_OFF_PROBLEM : metaCarouselImageProblem(card, library, briefId),
    linkProblem: linkMessage(card.linkUrl),
    imageWarning: card.videoAssetId === '' ? metaCarouselImageWarning(card, library) : '',
    // Where no thumbnail is taken, a video card's pick can only be cleared.
    imageOptions: metaCarouselImageOptions(
      imageUsed(card, media.thumbnails === true) ? library : { ...library, assets: [] },
      card.imageAssetId,
      card.videoAssetId === '' ? 'No image (choose again)' : 'Chosen by Meta'
    ),
    imageUrlProblem: card.videoAssetId !== '' && hasText(card.imageUrl) ? 'A video card takes no image URL. Clear it.' : '',
    videoProblem: metaStoredVideoProblem(cardVideo(card), library, briefId, media.fresh ?? []),
    videoOptions: cardVideoOptions(card, library, briefId, media.uploaded ?? [], media.fresh ?? []),
  }));
}

/**
 * The cards as `metaConfig.variants`, in order: card 1 carries the one message as its primary text and later cards none;
 * each its headline, its description when one was typed, and ONE image: a stored image picked for the open brief while
 * uploads are offered, else its pasted URL while images are, never both (campaign-service refuses the two). A link of its
 * own (#8100) and a video stored for the open brief (#8101) are always sent, so Create is held, not the field dropped, where
 * they are no longer offered. A video card carries no image but a stored thumbnail, where one is taken.
 */
export function metaCarouselVariantsForCreate(cards: readonly MetaCarouselCardDraft[], message: string, context: MetaCarouselImageContext): MetaAdVariant[] {
  return cards.map((card, index) => {
    const variant: MetaAdVariant = { primaryText: index === 0 ? goTrimSpace(message) : '', headline: goTrimSpace(card.headline) };
    if (hasText(card.description)) variant.description = goTrimSpace(card.description);
    const stored = context.uploadAvailable && context.briefId !== '' && card.imageAssetId !== '' && card.imageAssetBriefId === context.briefId;
    const video = card.videoAssetId !== '' && context.briefId !== '' && card.videoAssetBriefId === context.briefId;
    if (video) variant.videoAssetId = card.videoAssetId;
    if (stored && imageUsed(card, context.thumbnails === true)) variant.imageAssetId = card.imageAssetId;
    else if (!video && context.creativeAvailable && hasText(card.imageUrl)) variant.imageUrl = goTrimSpace(card.imageUrl);
    if (hasText(card.linkUrl)) variant.linkUrl = goTrimSpace(card.linkUrl);
    return variant;
  });
}

/**
 * Why a carousel create waits, or `null`: a picked video that cannot be sent (#8101); then, only while stored images can be
 * sent at all, a picked image that cannot (each message is under its card); then the request the tab would send, with the lead form it would carry, checked by
 * `metaCarouselRefusal` and `metaVideoRefusal` as the create route will; then a picked thumbnail where none is taken, or an image URL on a video card; then, as campaign-service's `CreateCampaign`
 * checks every variant after the carousel's own rules (`internal/platform/meta/client.go`, v1.0.44), each card's headline (required), then each
 * card's lengths in order: the message (`META_CHAR_LIMITS.primaryText`, card 1's), headline and description. A card is
 * named by its position only.
 */
export function metaCarouselCreateRefusal(
  cards: readonly MetaCarouselCardDraft[],
  message: string,
  library: CreativeAssetLibraryState,
  context: MetaCarouselImageContext,
  leadFormId: string | null
): string | null {
  const thumbnails = context.uploadAvailable && context.thumbnails === true;
  const views = metaCarouselCardViews(cards, library, context.briefId, { thumbnails, fresh: context.fresh });
  const unplayable = views.find((view) => view.videoProblem !== '');
  if (unplayable) return `Meta Ads: choose another video for card ${unplayable.position}.`;
  // Without uploads only an image card's URL is sent, and its picker is hidden: a stored image is not a reason to wait.
  const misfit = context.uploadAvailable ? views.find((view) => view.imageProblem !== '' && imageUsed(view, thumbnails)) : undefined;
  if (misfit) return `Meta Ads: choose another image for card ${misfit.position}.`;
  const variants = metaCarouselVariantsForCreate(cards, message, context);
  const request = { format: 'carousel', variants, ...(leadFormId ? { leadFormId } : {}) };
  const refused =
    metaCarouselRefusal(request, true, context.options) ??
    metaVideoRefusal(request, true, { thumbnails: context.thumbnails, leadForm: context.options?.leadForm });
  if (refused !== null) return `Meta Ads: ${refused.message}`;
  const unsent = views.find((view) => thumbnailUnsent(view, thumbnails));
  if (unsent) return `Meta Ads: the thumbnail on card ${unsent.position} cannot be sent. ${META_THUMBNAILS_OFF_PROBLEM}`;
  const addressed = views.find((view) => view.imageUrlProblem !== '');
  if (addressed) return `Meta Ads: clear the image URL on card ${addressed.position}, or take its video off.`;
  const blank = variants.findIndex((variant) => variant.headline === '');
  if (blank !== -1) return `Meta Ads: give card ${blank + 1} a headline.`;
  // Then each card's copy lengths, counted by code point (Go's RuneCountInString), in campaign-service's order.
  for (const [index, variant] of variants.entries()) {
    const card = index + 1;
    if ([...variant.primaryText].length > META_CHAR_LIMITS.primaryText) return `Meta Ads: keep the message to ${META_CHAR_LIMITS.primaryText} characters.`;
    if ([...variant.headline].length > META_CHAR_LIMITS.headline) return `Meta Ads: keep card ${card}'s headline to ${META_CHAR_LIMITS.headline} characters.`;
    if ([...(variant.description ?? '')].length > META_CHAR_LIMITS.description) {
      return `Meta Ads: keep card ${card}'s description to ${META_CHAR_LIMITS.description} characters.`;
    }
  }
  return null;
}

/** A stored draft's format, or `undefined` for none or one this tab does not know. */
export function metaFormatFromStored(stored: unknown): MetaAdFormat | undefined {
  return (META_AD_FORMATS as readonly unknown[]).includes(stored) ? (stored as MetaAdFormat) : undefined;
}

/** A stored draft's cards, each with a key not seen before and every field as text: a draft is replayed from unvalidated JSON. */
export function metaCarouselCardsFromStored(stored: unknown): MetaCarouselCardDraft[] | undefined {
  if (!Array.isArray(stored)) return undefined;
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const seen = new Set<string>();
  const cards: MetaCarouselCardDraft[] = [];
  for (const entry of stored) {
    const card = metaConfigRecord(entry);
    const key = card?.['key'];
    if (card === undefined || typeof key !== 'string' || seen.has(key)) continue;
    seen.add(key);
    cards.push({
      key,
      imageAssetId: text(card['imageAssetId']),
      imageAssetBriefId: text(card['imageAssetBriefId']),
      imageUrl: text(card['imageUrl']),
      headline: text(card['headline']),
      description: text(card['description']),
      linkUrl: text(card['linkUrl']),
      videoAssetId: text(card['videoAssetId']),
      videoAssetBriefId: text(card['videoAssetBriefId']),
    });
  }
  return cards;
}
