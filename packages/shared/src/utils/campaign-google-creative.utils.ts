// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_CHANNELS_WITH_CREATIVE,
  GOOGLE_CREATIVE_FIELD_SPECS,
  GOOGLE_CREATIVE_IMAGE_MAX_BYTES,
  GOOGLE_CREATIVE_IMAGE_RATIO_TOLERANCE,
  GOOGLE_CREATIVE_REQUEST_KEYS,
  GOOGLE_CREATIVE_RUNE_COUNTED_CONTROLS,
  GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS,
  GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY,
  GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY,
  GOOGLE_ADS_MAX_PERFORMANCE_MAX_SEARCH_THEMES,
  GOOGLE_ADS_MAX_SEARCH_THEME_RUNES,
  GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH,
  googleAdsDecodedText,
  googleAdsEchoed,
  googleAdsToLower,
  googleAdsTrimSpace,
  googleAdsUrlParseFlaw,
} from '../constants/campaign.constants';
import type {
  GoogleCreativeFieldRefusal,
  GoogleCreativeFieldSpec,
  GoogleCreativeImageRef,
  GoogleCreativeImageShape,
  GoogleCreativeWireFields,
  StoredCreativeAsset,
} from '../interfaces/campaign.interface';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';
import { goParseUuid } from './go-uuid.utils';
import { codePointLength } from './string.utils';

/**
 * A Google creative field value's length as campaign-service measures it for that field, to compare
 * with the field's `width` in `GOOGLE_CREATIVE_FIELD_SPECS`.
 *
 * Headlines, long headlines, descriptions and business names are bounded by `textWeight`
 * (`validateCreativeText` and the business-name checks in `pmax_creative.go`, `demandgen_creative.go`
 * and `display_creative.go`), where a double-width character counts twice, so a 46-ideograph
 * description that fits 90 code points is still refused upstream. The fields in
 * {@link GOOGLE_CREATIVE_RUNE_COUNTED_CONTROLS} are bounded by rune count, which
 * {@link codePointLength} is. The caller trims; this measures what it is given.
 */
export function googleCreativeFieldWidth(control: string, text: string): number {
  return GOOGLE_CREATIVE_RUNE_COUNTED_CONTROLS.includes(control) ? codePointLength(text) : googleAdsTextWeight(text);
}

/**
 * How far an image's aspect ratio sits from a Google slot's target, as a fraction of the target.
 *
 * campaign-service's `ShapeRule.ratioDrift` (`internal/creative/slot.go`), and the same function
 * serves as both the gate and the ranking key for the reason upstream gives: a ranking computed
 * differently from the gate could prefer an image the gate refuses. Zero for an image with no
 * recorded height, which {@link googleCreativeImageFit} reports as unknown before asking.
 */
export function googleCreativeImageDrift(asset: Pick<StoredCreativeAsset, 'width' | 'height'>, shape: GoogleCreativeImageShape): number {
  if (!asset.width || !asset.height) return 0;
  const want = shape.ratioW / shape.ratioH;
  const got = asset.width / asset.height;
  return Math.abs(got - want) / want;
}

/**
 * Whether a stored image meets a Google slot's shape — `ShapeRule.fits` over the dimensions the
 * library recorded at upload — and its byte cap, `GOOGLE_CREATIVE_IMAGE_MAX_BYTES`, which upstream's
 * `SlotSpec.Eligible` checks first and which an image of any shape can fail.
 *
 * `unknown` is its own answer, as upstream's classifier keeps it: an asset stored before
 * campaign-service recorded dimensions has none, and "not measured" is not "the wrong shape". The
 * Implement tab neither offers such an image nor blocks one already held, and campaign-service
 * still decodes the bytes and checks the shape before anything is created.
 */
export function googleCreativeImageFit(
  asset: Partial<Pick<StoredCreativeAsset, 'width' | 'height' | 'byteSize'>>,
  shape: GoogleCreativeImageShape
): 'fits' | 'misfit' | 'unknown' {
  if (asset.byteSize !== undefined && asset.byteSize > GOOGLE_CREATIVE_IMAGE_MAX_BYTES) return 'misfit';
  if (!asset.width || !asset.height) return 'unknown';
  if (asset.width < shape.minWidth || asset.height < shape.minHeight) return 'misfit';
  return googleCreativeImageDrift(asset, shape) <= GOOGLE_CREATIVE_IMAGE_RATIO_TOLERANCE ? 'fits' : 'misfit';
}

/** A slot's ratio as an operator reads it: `1.91:1` for upstream's 191:100, and the lowest-terms ratio otherwise. */
export function googleCreativeImageRatioLabel(shape: GoogleCreativeImageShape): string {
  return shape.ratioH === 100 ? `${shape.ratioW / 100}:1` : `${shape.ratioW}:${shape.ratioH}`;
}

/**
 * A Google slot's shape as a sentence, e.g. `1.91:1 (within 1%), at least 600x314 px, up to 5 MB`.
 *
 * The 1.91:1 marketing ratio is stated upstream as 191:100 and rendered in the form Google and the
 * catalogue labels use; every other ratio is already in lowest terms.
 */
export function googleCreativeImageRequirement(shape: GoogleCreativeImageShape): string {
  const ratio = googleCreativeImageRatioLabel(shape);
  const tolerance = Math.round(GOOGLE_CREATIVE_IMAGE_RATIO_TOLERANCE * 100);
  return `${ratio} (within ${tolerance}%), at least ${shape.minWidth}x${shape.minHeight} px, up to ${GOOGLE_CREATIVE_IMAGE_MAX_BYTES / (1024 * 1024)} MB`;
}

/**
 * A stored image as an operator can tell it apart from its neighbours: its size, its type and the
 * head of its id. The library records no file name, so the id is what separates two images of the
 * same size; eight characters is the first uuid group.
 */
export function storedCreativeAssetLabel(asset: Pick<StoredCreativeAsset, 'id' | 'mimeType' | 'width' | 'height'>): string {
  const size = asset.width && asset.height ? `${asset.width}x${asset.height}` : 'Size unknown';
  const type = asset.mimeType === 'image/png' ? 'PNG' : 'JPEG';
  return `${size} ${type} · ${asset.id.slice(0, 8)}`;
}

/**
 * Whether a Performance Max creative's descriptions lack the short one Google requires (#5219).
 *
 * campaign-service's `validatePerformanceMaxCreative` (`pmax_creative.go`) refuses a started
 * Performance Max creative unless at least one description has a display width of
 * {@link GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH} or less, measured by `textWeight` — the same
 * double-width count {@link googleAdsTextWeight} mirrors — on the trimmed line. It refuses before the
 * budget, but the job then reports only "platform campaign creation failed".
 *
 * Judged only once a non-blank description is present: a list with none is the minimum-count rule's
 * business, and a creative with nothing in it is a create upstream accepts. A non-string entry and a
 * blank line are skipped, as the request builders drop both before the wire.
 */
export function googlePerformanceMaxShortDescriptionMissing(descriptions: unknown): boolean {
  if (!Array.isArray(descriptions)) return false;
  const lines = descriptions
    .filter((line): line is string => typeof line === 'string')
    .map((line) => googleAdsTrimSpace(line))
    .filter((line) => line !== '');
  if (lines.length === 0) return false;
  return !lines.some((line) => googleAdsTextWeight(line) <= GOOGLE_PERFORMANCE_MAX_SHORT_DESCRIPTION_WIDTH);
}

/**
 * Why campaign-service would refuse a Performance Max search-theme list, or `null` when it would not.
 * One judge for the Implement tab, which holds Create on it, and the BFF, which refuses with the same
 * sentence.
 *
 * `validatePerformanceMaxSignals` (`pmax_signals.go`, v1.0.31) in its own order: the cap on the
 * SUBMITTED list ({@link GOOGLE_ADS_MAX_PERFORMANCE_MAX_SEARCH_THEMES}) before any entry, then each
 * entry, first bad one wins — blank, over {@link GOOGLE_ADS_MAX_SEARCH_THEME_RUNES} runes, or a repeat
 * keyed on Go's `strings.ToLower`. A repeat is REFUSED, not collapsed, as upstream refuses it.
 *
 * The entries are judged as given: both callers normalise them with `googleAdsDecodedText` first (a lone
 * surrogate becomes U+FFFD, as Go decodes it, then Go's trim), so they judge the same strings. The
 * channel and the asset-group rule are the caller's, because they need the request around the list.
 * `index` is reported from 1; upstream numbers from 0.
 */
export function googlePerformanceMaxSearchThemesRefusal(themes: readonly string[]): string | null {
  if (themes.length > GOOGLE_ADS_MAX_PERFORMANCE_MAX_SEARCH_THEMES) {
    return `Google Ads accepts at most ${GOOGLE_ADS_MAX_PERFORMANCE_MAX_SEARCH_THEMES} search themes on a Performance Max asset group, and this one has ${themes.length}. Remove some and create again.`;
  }
  const seen = new Set<string>();
  for (const [index, theme] of themes.entries()) {
    if (theme === '') return `Google Ads search themes cannot include a blank entry (search theme ${index + 1}). Remove it and create again.`;
    const runes = [...theme].length;
    if (runes > GOOGLE_ADS_MAX_SEARCH_THEME_RUNES) {
      return `Google Ads accepts search themes of at most ${GOOGLE_ADS_MAX_SEARCH_THEME_RUNES} characters, and search theme ${index + 1} (${googleAdsEchoed(theme)}) has ${runes}. Shorten it and create again.`;
    }
    const key = googleAdsToLower(theme);
    if (seen.has(key)) {
      return `Google Ads refuses a Performance Max asset group that lists the search theme ${googleAdsEchoed(theme)} more than once. Remove the repeat and create again.`;
    }
    seen.add(key);
  }
  return null;
}

/** One creative catalogue, reduced to what the BFF's normalizer needs: its request key and each field's shape. */
export function googleCreativeWireFields(key: string, fields: readonly GoogleCreativeFieldSpec[]): GoogleCreativeWireFields {
  return {
    key,
    lists: fields.filter((f) => f.kind === 'list').map((f) => f.control),
    images: fields.filter((f) => f.image !== undefined).map((f) => f.control),
    scalars: fields.filter((f) => f.kind === 'text').map((f) => f.control),
  };
}

/**
 * Which `googleAdsConfig` creative key each Google channel uses, and which of its fields are lists
 * rather than scalars — derived from the shared catalogue, never restated.
 *
 * The BFF's normalizer needs exactly two things per field: its name, and whether an array or a
 * string is the valid shape. Both are already stated in `GOOGLE_CREATIVE_FIELD_SPECS`, which the
 * Implementation tab reads to build the form that produces these bodies. Restating them — which the
 * controller's table used to do — meant the form and the normalizer could disagree about a field's
 * shape, and the disagreement would surface as a body Google rejects after the campaign already
 * exists. `display.longHeadline` is the live example: a **scalar** where Performance Max's
 * `longHeadlines` is a list.
 *
 * `images` is the subset of `lists` whose entries may also be a stored-asset ref
 * (`{ imageAssetId }`) — the fields the catalogue gives an image shape. `youtubeVideoIds` is a list
 * but not an image slot, so an object there is dropped as before.
 *
 * One entry per channel's image creative. Demand Gen's second creative, its video ad, is
 * {@link GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS}. `video` has no entry on purpose — see
 * `GOOGLE_VIDEO_CREATE_SUPPORTED`. `search`'s entry is its campaign assets, `searchAssets` (#5262);
 * its ad copy rides as top-level `headlines`/`descriptions`/`keywords`, not under a creative key.
 */
export const GOOGLE_CREATIVE_WIRE_FIELDS: Readonly<Record<string, GoogleCreativeWireFields>> = Object.fromEntries(
  GOOGLE_CHANNELS_WITH_CREATIVE.map((channel) => [
    channel,
    googleCreativeWireFields(GOOGLE_CREATIVE_REQUEST_KEYS[channel], GOOGLE_CREATIVE_FIELD_SPECS[channel]),
  ])
);

/**
 * The Demand Gen VIDEO ad's wire shape (#5226): the second creative Demand Gen can carry, under its own
 * key, sent INSTEAD of `demandGenCreative`. Kept out of {@link GOOGLE_CREATIVE_WIRE_FIELDS} because that
 * table is one image creative per channel.
 */
export const GOOGLE_DEMAND_GEN_VIDEO_WIRE_FIELDS: GoogleCreativeWireFields = googleCreativeWireFields(
  GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY,
  GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS
);

/**
 * The sentence for a closed-list creative value outside its list (#1614, F13): the Implement tab shows
 * it under the field, and the BFF refuses a create with it, so both say the same thing.
 */
export function googleCreativeOptionMessage(label: string, value: string): string {
  return `Google Ads does not accept "${googleAdsEchoed(value)}" as the ${label.toLowerCase()}. Choose one from the list, or None, and create again.`;
}

/** The first closed-list field of one creative whose value is outside its list, named with its sentence, or `null`. */
function googleCreativeOptionsRefusal(fields: readonly GoogleCreativeFieldSpec[], creative: unknown): GoogleCreativeFieldRefusal | null {
  if (creative === null || typeof creative !== 'object' || Array.isArray(creative)) return null;
  const raw = creative as Record<string, unknown>;
  for (const field of fields) {
    if (field.options === undefined) continue;
    const value = raw[field.control];
    if (typeof value !== 'string') continue;
    const trimmed = googleAdsTrimSpace(value);
    if (trimmed !== '' && !field.options.some((option) => option.value === trimmed)) {
      return { field: field.control, message: googleCreativeOptionMessage(field.label, trimmed) };
    }
  }
  return null;
}

/**
 * Why a create's Google call to action would be refused, or `null` (#1614, F13): the first creative on
 * the request whose closed-list field — every Google call to action — holds a value outside its list.
 *
 * Read on the RAW body, because campaign-service checks the text of the Demand Gen image ad's and the
 * responsive display ad's call to action only from v1.0.36 (#595); earlier releases check its length,
 * and Google refuses an unlisted one only at
 * `adGroupAds:mutate`, after the campaign and its ad group exist. Only the channel being created is
 * read, as the BFF sends only that channel's creatives: Demand Gen's image and video ads, alone, as
 * several ads, or in named ad groups; Display's single ad and named ad groups. Performance Max has no
 * call-to-action field, and Search and Video have no creative here.
 *
 * The refusal names the field it is about — `callToActionText` on the image and Display ads,
 * `callToAction` on the video ad — so the BFF reports the one the operator has to change.
 */
export function googleCallToActionRefusal(body: Readonly<Record<string, unknown>>, channel: unknown): GoogleCreativeFieldRefusal | null {
  const entries = (list: unknown): Record<string, unknown>[] =>
    Array.isArray(list) ? list.filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === 'object' && !Array.isArray(entry)) : [];
  const imageFields = GOOGLE_CREATIVE_FIELD_SPECS['demand-gen'];
  const videoFields = GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS;
  const demandGenAd = (ad: Record<string, unknown>): GoogleCreativeFieldRefusal | null =>
    googleCreativeOptionsRefusal(imageFields, ad['creative']) ?? googleCreativeOptionsRefusal(videoFields, ad['videoCreative']);
  if (channel === 'demand-gen') {
    const single =
      googleCreativeOptionsRefusal(imageFields, body[GOOGLE_CREATIVE_REQUEST_KEYS['demand-gen']]) ??
      googleCreativeOptionsRefusal(videoFields, body[GOOGLE_DEMAND_GEN_VIDEO_REQUEST_KEY]);
    if (single !== null) return single;
    for (const ad of entries(body[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY])) {
      const refusal = demandGenAd(ad);
      if (refusal !== null) return refusal;
    }
    for (const group of entries(body[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY])) {
      const refusal =
        demandGenAd(group) ??
        entries(group['ads'])
          .map(demandGenAd)
          .find((found) => found !== null) ??
        null;
      if (refusal !== null) return refusal;
    }
    return null;
  }
  if (channel === 'display') {
    const displayFields = GOOGLE_CREATIVE_FIELD_SPECS['display'];
    const single = googleCreativeOptionsRefusal(displayFields, body[GOOGLE_CREATIVE_REQUEST_KEYS['display']]);
    if (single !== null) return single;
    for (const group of entries(body[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY])) {
      const refusal = googleCreativeOptionsRefusal(displayFields, group['creative']);
      if (refusal !== null) return refusal;
    }
  }
  return null;
}

/**
 * The copy lists campaign-service holds to `validateCreativeText` (`demandgen_creative.go`), which
 * refuses a line repeating an earlier one under Go's `strings.ToLower`. Display, Demand Gen (image and
 * video) and Performance Max route their headlines, long headlines and descriptions through it.
 */
const GOOGLE_CREATIVE_REPEAT_CHECKED_CONTROLS: readonly string[] = ['headlines', 'longHeadlines', 'descriptions'];

/**
 * The position (from 0) of the first copy line repeating an earlier one, or -1, keyed as
 * `validateCreativeText` keys it: Go's `strings.ToLower` ({@link googleAdsToLower}) of the line trimmed
 * by Go's `strings.TrimSpace` ({@link googleAdsTrimSpace}). The Go trim is applied even to lines the
 * caller already trimmed, because JS `trim()` keeps a U+0085 Go strips. The caller drops blanks.
 */
export function googleCreativeTextRepeatIndex(lines: readonly string[]): number {
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const key = googleAdsToLower(googleAdsTrimSpace(line));
    if (seen.has(key)) return index;
    seen.add(key);
  }
  return -1;
}

/** `https://` followed by an authority: the scheme case-insensitively, then everything up to the path, query or fragment. */
const HTTPS_AUTHORITY_PATTERN = /^https:\/\/([^/?#]*)/i;

/**
 * Whether campaign-service would accept this pasted image URL before fetching it (`validateImageEntries`):
 * an `https` URL with a host, which Go's `net/url` parses.
 *
 * Upstream parses with `url.Parse` and refuses a URL it rejects, then requires `Scheme` to be https and
 * `Host` non-empty. {@link googleAdsUrlParseFlaw} mirrors the parse (a bad port, a bad `%` escape, a
 * control character, a byte Go refuses in the host or userinfo). The pattern reads the other two: the
 * scheme, and the authority with any `user@` part removed (Go's `Host` excludes the userinfo). A
 * scheme-relative, opaque (`https:host`) or host-less (`https:///x`, `https://user@/x`) entry is refused,
 * as upstream refuses it; so is userinfo holding a character Go's `validUserinfo` refuses, which the
 * parse mirror judges. The caller trims.
 */
export function googleCreativeImageUrlUsable(url: string): boolean {
  if (googleAdsUrlParseFlaw(url)) return false;
  const match = HTTPS_AUTHORITY_PATTERN.exec(url);
  if (match === null) return false;
  const authority = match[1];
  return authority.slice(authority.lastIndexOf('@') + 1) !== '';
}

/**
 * One list field's entries as the BFF forwards them and upstream then reads them: strings decoded as
 * Go's JSON decoder decodes them (a lone surrogate becomes U+FFFD) and trimmed with Go's rules
 * ({@link googleAdsDecodedText}); blanks under that trim (including a lone U+0085) and other shapes
 * dropped, as the BFF's `googleStringList` / `googleImageRefList` drop them before the wire (upstream
 * would refuse a blank, never drop it); stored-asset ids canonicalised.
 * The one normalisation the Implement tab's lines and the BFF's raw body both go through, the Demand
 * Gen video ad's logo slot included.
 */
export function googleCreativeRawEntries(value: unknown): GoogleCreativeImageRef[] {
  if (!Array.isArray(value)) return [];
  const entries: GoogleCreativeImageRef[] = [];
  for (const entry of value) {
    if (typeof entry === 'string') {
      const text = googleAdsDecodedText(entry);
      if (text !== '') entries.push(text);
      continue;
    }
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const id = (entry as Record<string, unknown>)['imageAssetId'];
    const trimmed = typeof id === 'string' ? googleAdsTrimSpace(id) : '';
    // Canonicalised as campaign-service's `uuid.Parse` does, so the plain, braced, `urn:uuid:` and
    // hyphenless spellings of one asset are one image; an id upstream cannot parse keeps its spelling.
    if (trimmed !== '') entries.push({ imageAssetId: goParseUuid(trimmed) ?? trimmed });
  }
  return entries;
}

/** `Headlines` → `Headline`: the creative list labels are regular plurals. */
export function googleCreativeSingularLabel(label: string): string {
  return label.endsWith('s') ? label.slice(0, -1) : label;
}

/**
 * Why campaign-service would refuse one creative list's entries, as one sentence about the field, or
 * `null` (#7376, #7377). One judge for the Implement tab, which flags the field and holds Create on it,
 * and the BFF, which refuses the create with the same sentence; upstream refuses both only after Create,
 * as the opaque "platform campaign creation failed".
 *
 * - A copy list (headlines, long headlines, descriptions): a line repeating an earlier one, compared
 *   under Go's `strings.ToLower` as `validateCreativeText` compares them.
 * - An image slot (`validateImageEntries`): a pasted URL that is not a well-formed https URL with a
 *   host, or a repeat within the slot. URLs are compared exactly, as upstream compares the entry
 *   strings; a stored image (`{ imageAssetId }`) repeated in one slot is refused too, because upstream
 *   resolves both to the same stored-asset entry.
 *
 * The entries are taken as the caller has them (the tab's split lines, or the request's raw list) and
 * normalised here ({@link googleCreativeRawEntries}), so both callers judge the same strings. An entry
 * is named by its position from 1, never echoed: a pasted link can carry credentials in its userinfo
 * or query, which the BFF's refusal would otherwise put into the logged validation error.
 */
export function googleCreativeListEntriesProblem(field: GoogleCreativeFieldSpec, raw: readonly unknown[]): string | null {
  const entries = googleCreativeRawEntries(raw);
  if (field.image !== undefined) {
    const seen = new Set<string>();
    for (const [index, entry] of entries.entries()) {
      const which = `Entry ${index + 1} in ${field.label}`;
      let key: string;
      if (typeof entry === 'string') {
        if (!googleCreativeImageUrlUsable(entry)) return `${which} is not a well-formed https URL with a host.`;
        key = `url:${entry}`;
      } else {
        key = `asset:${entry.imageAssetId}`;
      }
      if (seen.has(key)) return `${which} repeats an earlier image.`;
      seen.add(key);
    }
    return null;
  }
  if (!GOOGLE_CREATIVE_REPEAT_CHECKED_CONTROLS.includes(field.control)) return null;
  const index = googleCreativeTextRepeatIndex(entries.filter((entry): entry is string => typeof entry === 'string'));
  if (index === -1) return null;
  return `${googleCreativeSingularLabel(field.label)} ${index + 1} repeats an earlier one; Google Ads compares them ignoring case.`;
}

/** The first list field of one raw creative {@link googleCreativeListEntriesProblem} refuses, named, or `null`. */
function googleCreativeEntriesRefusalIn(
  fields: readonly GoogleCreativeFieldSpec[],
  creative: unknown,
  owner: string,
  path: string
): GoogleCreativeFieldRefusal | null {
  if (creative === null || typeof creative !== 'object' || Array.isArray(creative)) return null;
  const raw = creative as Record<string, unknown>;
  for (const field of fields) {
    if (field.kind !== 'list') continue;
    const problem = googleCreativeListEntriesProblem(field, Array.isArray(raw[field.control]) ? (raw[field.control] as unknown[]) : []);
    if (problem !== null) return { field: `${path}.${field.control}`, message: `${owner}: ${problem} Correct it and create again.` };
  }
  return null;
}

/**
 * Why a create's Google creative entries would be refused, or `null` (#7376, #7377): the first image
 * creative on the request with a repeated headline, long headline or description, a pasted image URL
 * that is malformed or repeated in its slot, or one stored image held twice in a slot
 * ({@link googleCreativeListEntriesProblem}).
 *
 * Read on the RAW body, as {@link googleCallToActionRefusal} reads it and for the same reason: only the
 * channel being created, and each place that channel carries an image creative — Display's single ad and
 * named ad groups, Demand Gen's image ad alone, as several ads or in named ad groups, Performance Max's
 * asset group and Search's campaign assets. Demand Gen's video ad has its own judge
 * (`googleDemandGenVideoCreativeRefusal`), which applies the same rules.
 */
export function googleCreativeEntriesRefusal(request: unknown, channel: unknown): GoogleCreativeFieldRefusal | null {
  if (request === null || typeof request !== 'object' || Array.isArray(request)) return null;
  const body = request as Readonly<Record<string, unknown>>;
  // Each object entry of a list with its ORIGINAL index, so a refusal's path names the entry the request
  // holds (`demandGenAdGroups[1].ads[0].creative.logoImages`), as the stored-image checks name theirs.
  const entries = (list: unknown): [number, Record<string, unknown>][] =>
    Array.isArray(list)
      ? list.flatMap((entry, index): [number, Record<string, unknown>][] =>
          entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? [[index, entry as Record<string, unknown>]] : []
        )
      : [];
  switch (channel) {
    case 'demand-gen': {
      const fields = GOOGLE_CREATIVE_FIELD_SPECS['demand-gen'];
      const key = GOOGLE_CREATIVE_REQUEST_KEYS['demand-gen'];
      const owner = 'Demand Gen image ad';
      const single = googleCreativeEntriesRefusalIn(fields, body[key], owner, key);
      if (single !== null) return single;
      for (const [index, ad] of entries(body[GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY])) {
        const path = `${GOOGLE_DEMAND_GEN_ADS_REQUEST_KEY}[${index}].creative`;
        const refusal = googleCreativeEntriesRefusalIn(fields, ad['creative'], `${owner} ${index + 1}`, path);
        if (refusal !== null) return refusal;
      }
      for (const [index, group] of entries(body[GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY])) {
        const where = `${owner} in ad group ${index + 1}`;
        const groupPath = `${GOOGLE_DEMAND_GEN_AD_GROUPS_REQUEST_KEY}[${index}]`;
        const groupRefusal = googleCreativeEntriesRefusalIn(fields, group['creative'], where, `${groupPath}.creative`);
        if (groupRefusal !== null) return groupRefusal;
        for (const [adIndex, ad] of entries(group['ads'])) {
          const refusal = googleCreativeEntriesRefusalIn(fields, ad['creative'], `${where}, ad ${adIndex + 1}`, `${groupPath}.ads[${adIndex}].creative`);
          if (refusal !== null) return refusal;
        }
      }
      return null;
    }
    case 'display': {
      const fields = GOOGLE_CREATIVE_FIELD_SPECS['display'];
      const key = GOOGLE_CREATIVE_REQUEST_KEYS['display'];
      const single = googleCreativeEntriesRefusalIn(fields, body[key], 'Display ad', key);
      if (single !== null) return single;
      for (const [index, group] of entries(body[GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY])) {
        const path = `${GOOGLE_DISPLAY_AD_GROUPS_REQUEST_KEY}[${index}].creative`;
        const refusal = googleCreativeEntriesRefusalIn(fields, group['creative'], `Display ad in ad group ${index + 1}`, path);
        if (refusal !== null) return refusal;
      }
      return null;
    }
    case 'performance-max': {
      const key = GOOGLE_CREATIVE_REQUEST_KEYS['performance-max'];
      return googleCreativeEntriesRefusalIn(GOOGLE_CREATIVE_FIELD_SPECS['performance-max'], body[key], 'Performance Max asset group', key);
    }
    case 'search': {
      const key = GOOGLE_CREATIVE_REQUEST_KEYS['search'];
      return googleCreativeEntriesRefusalIn(GOOGLE_CREATIVE_FIELD_SPECS['search'], body[key], 'Search campaign assets', key);
    }
    default:
      return null;
  }
}
