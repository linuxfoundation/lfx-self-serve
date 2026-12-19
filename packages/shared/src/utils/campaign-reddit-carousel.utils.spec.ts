// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CreativeAssetLibraryState, RedditCarouselCardDraft, StoredCreativeAsset } from '../interfaces/campaign.interface';
import {
  redditCarouselCardsFromDraft,
  redditCarouselCardViews,
  redditCarouselChosen,
  redditCarouselCreateRefusal,
  redditCarouselField,
  redditCarouselRefusal,
  redditCarouselStart,
} from './campaign-reddit-carousel.utils';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const URL1 = 'https://events.example/register';
const card = (imageAssetId = A, headline = 'Join us', destinationUrl = URL1) => ({ imageAssetId, headline, destinationUrl });
const two = (first = card(), second = card(B)) => ({ carouselCards: [first, second] });

describe('redditCarouselRefusal', () => {
  it.each<[string, Record<string, unknown>, boolean, boolean, string | null]>([
    ['no carousel', {}, false, false, null],
    ['a null carousel', { carouselCards: null }, false, false, null],
    ['a valid carousel', two(), true, false, null],
    ['a valid carousel beside one variant under ad per variant', { ...two(), variants: [{ headline: 'h' }] }, true, true, null],
    ['another spelling', { CarouselCards: [] }, true, false, 'Send it as "carouselCards", spelled exactly.'],
    ['not a list', { carouselCards: 'x' }, true, false, 'Send the carousel as a list of cards, each with an imageAssetId, a headline and a destinationUrl.'],
    [
      'a card that is not an object',
      { carouselCards: [card(), 'x'] },
      true,
      false,
      'Send the carousel as a list of cards, each with an imageAssetId, a headline and a destinationUrl.',
    ],
    ['a card key spelled otherwise', { carouselCards: [{ ...card(), Headline: 'x' }, card()] }, true, false, 'Send each card\'s "headline" spelled exactly.'],
    [
      'a card field not text',
      { carouselCards: [{ ...card(), headline: 3 }, card()] },
      true,
      false,
      "Send each card's image id, headline and destination URL as text.",
    ],
    [
      'the flag off, even for an empty list',
      { carouselCards: [] },
      false,
      false,
      'Reddit carousel posts are not enabled on this deployment. Remove the carousel and create again.',
    ],
    [
      'beside a post URL',
      { ...two(), postUrl: 'https://reddit.example/p' },
      true,
      false,
      'A carousel cannot also promote an existing post or carry an image or a video. Keep only the carousel.',
    ],
    [
      'beside a video',
      { ...two(), videoAssetId: A },
      true,
      false,
      'A carousel cannot also promote an existing post or carry an image or a video. Keep only the carousel.',
    ],
    ['blank post URL is no post', { ...two(), postUrl: '  ' }, true, false, null],
    ['two variants under ad per variant', { ...two(), variants: [{}, {}] }, true, true, 'A carousel makes one Reddit ad, so send one variant with it.'],
    ['two variants without ad per variant', { ...two(), variants: [{}, {}] }, true, false, null],
    ['one card', { carouselCards: [card()] }, true, false, 'A carousel takes 2 to 6 cards.'],
    ['seven cards', { carouselCards: Array.from({ length: 7 }, () => card()) }, true, false, 'A carousel takes 2 to 6 cards.'],
    ['a card without an image', two(card('')), true, false, 'Card 1 needs an image.'],
    ['an image id that is not a UUID', two(card(), card('nope')), true, false, "Card 2's image is not a valid asset id. Choose it again."],
    ['a blank headline', two(card(A, '  ')), true, false, 'Card 1 needs a headline.'],
    ['a 180-character headline', two(card(A, 'é'.repeat(180))), true, false, null],
    ['a 181-character headline', two(card(A, 'é'.repeat(181))), true, false, "Keep card 1's headline to 180 characters."],
    ['no destination', two(card(A, 'h', '')), true, false, 'Card 1 needs a destination URL.'],
    ['a relative destination', two(card(A, 'h', '/register')), true, false, "Card 1's destination URL must be an absolute http or https URL."],
    ['an ftp destination', two(card(A, 'h', 'ftp://events.example/x')), true, false, "Card 1's destination URL must be an absolute http or https URL."],
    [
      'credentials in the destination',
      two(card(A, 'h', 'https://u:p@events.example/x')),
      true,
      false,
      "Card 1's destination URL must not contain a user name or password.",
    ],
    ['a semicolon query', two(card(A, 'h', 'https://events.example/x?a=1;b=2')), true, false, "Card 1's destination URL has a malformed query string."],
    ['a bad escape in the query', two(card(A, 'h', 'https://events.example/x?a=%zz')), true, false, "Card 1's destination URL has a malformed query string."],
    ['a good query', two(card(A, 'h', 'https://events.example/x?a=1&b=%20')), true, false, null],
    ['a non-UTF-8 escape Go accepts', two(card(A, 'h', 'https://events.example/x?a=%ff')), true, false, null],
    ['a ? inside the fragment is no query', two(card(A, 'h', 'https://events.example/p#/route?a=1;b=2')), true, false, null],
    [
      'an opaque https URL with no host',
      two(card(A, 'h', 'https:events.example/p')),
      true,
      false,
      "Card 1's destination URL must be an absolute http or https URL.",
    ],
    ['empty user info', two(card(A, 'h', 'https://@events.example/p')), true, false, "Card 1's destination URL must not contain a user name or password."],
    ['a port on the host', two(card(A, 'h', 'https://events.example:8443/p')), true, false, null],
    ['an upper-case scheme', two(card(A, 'h', 'HTTPS://events.example/p')), true, false, null],
    ['a post URL spelled otherwise', { ...two(), PostURL: 'https://reddit.example/p' }, true, false, 'Send "postUrl" spelled exactly with a carousel.'],
    ['variants spelled otherwise', { ...two(), Variants: [{}, {}] }, true, true, 'Send "variants" spelled exactly with a carousel.'],
  ])('%s', (_name, config, enabled, adPerVariant, expected) => {
    expect(redditCarouselRefusal(config, enabled, adPerVariant)?.message ?? null).toBe(expected);
  });
});

const asset = (id: string): StoredCreativeAsset => ({
  id,
  projectId: 'p1',
  briefId: 'b1',
  mimeType: 'image/png',
  width: 1080,
  height: 1080,
  byteSize: 10,
  checksum: 'c',
});
const ready = (...ids: string[]): CreativeAssetLibraryState => ({ status: 'ready', assets: ids.map(asset) });
const draft = (imageAssetId: string, imageAssetBriefId: string, key = 'card-1'): RedditCarouselCardDraft => ({
  key,
  imageAssetId,
  imageAssetBriefId,
  headline: ' Join us ',
  destinationUrl: ` ${URL1} `,
});

describe('the Implement tab helpers', () => {
  it('starts from the variant headlines, padded to two cards, each linking to the registration page', () => {
    expect(redditCarouselStart(['One'], URL1)).toEqual([
      { key: 'card-1', imageAssetId: '', imageAssetBriefId: '', headline: 'One', destinationUrl: URL1 },
      { key: 'card-2', imageAssetId: '', imageAssetBriefId: '', headline: '', destinationUrl: URL1 },
    ]);
    expect(redditCarouselStart(['a', 'b', 'c', 'd', 'e', 'f', 'g'], URL1)).toHaveLength(6);
  });

  it('is chosen only on an explicit yes with cards', () => {
    expect(redditCarouselChosen([draft(A, 'b1')], true)).toBe(true);
    expect(redditCarouselChosen([draft(A, 'b1')], null)).toBe(false);
    expect(redditCarouselChosen([], true)).toBe(false);
  });

  it('sends trimmed cards, and no image for a pick from another brief', () => {
    expect(redditCarouselField([draft(A, 'b1'), draft(B, 'b2', 'card-2')], 'b1', true)).toEqual({
      carouselCards: [
        { imageAssetId: A, headline: 'Join us', destinationUrl: URL1 },
        { imageAssetId: '', headline: 'Join us', destinationUrl: URL1 },
      ],
    });
    expect(redditCarouselField([draft(A, 'b1')], 'b1', false)).toEqual({});
  });

  it('marks a pick from another brief or one the library lost', () => {
    const views = redditCarouselCardViews([draft(A, 'b2'), draft(B, 'b1', 'card-2')], ready(A), 'b1');
    expect(views.map((view) => view.imageProblem)).toEqual([
      "Stored for a different brief. Choose an image from this brief's library.",
      "No longer in the brief's library. Choose another image.",
    ]);
  });

  it.each<[string, RedditCarouselCardDraft[], string, Record<string, unknown>, string | null]>([
    ['not chosen', [], 'b1', {}, null],
    ['no brief yet', [draft(A, 'b1')], '', {}, 'Save the brief to send its carousel.'],
    ['a stale pick', [draft(A, 'b2'), draft(B, 'b1', 'card-2')], 'b1', {}, "Card 1: Stored for a different brief. Choose an image from this brief's library."],
    [
      'the request refused',
      [draft(A, 'b1'), draft(B, 'b1', 'card-2')],
      'b1',
      { ...two(), postUrl: 'https://reddit.example/p' },
      'A carousel cannot also promote an existing post or carry an image or a video. Keep only the carousel.',
    ],
    ['ready', [draft(A, 'b1'), draft(B, 'b1', 'card-2')], 'b1', two(), null],
  ])('create refusal: %s', (_name, cards, briefId, config, expected) => {
    expect(redditCarouselCreateRefusal(cards, true, ready(A, B), briefId, config, false)).toBe(expected);
  });

  it.each<[string, boolean | null]>([
    ['off', false],
    ['unanswered', null],
  ])('holds a create whose draft kept cards while the capability is %s', (_name, enabled) => {
    expect(redditCarouselCreateRefusal([draft(A, 'b1')], enabled, ready(A), 'b1', {}, false)).toBe(
      'This draft holds a carousel, which this deployment cannot send now. Remove the carousel to create without it.'
    );
  });

  it('restores stored cards as text, dropping repeats and keyless entries', () => {
    expect(redditCarouselCardsFromDraft([{ key: 'card-1', headline: 3 }, { key: 'card-1' }, { headline: 'x' }])).toEqual([
      { key: 'card-1', imageAssetId: '', imageAssetBriefId: '', headline: '', destinationUrl: '' },
    ]);
    expect(redditCarouselCardsFromDraft('x')).toBeUndefined();
  });
});
