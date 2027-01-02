// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_CAROUSEL_LINKS_OFF_MESSAGE, META_CAROUSEL_OFF_MESSAGE } from '../constants/campaign.constants';
import type { CreativeAssetLibraryState, MetaCarouselCardDraft, MetaCarouselImageContext } from '../interfaces/campaign.interface';
import {
  metaAdFormatToSend,
  metaCarouselCardsFromStored,
  metaCarouselCardsWithoutVideo,
  metaCarouselCardViews,
  metaCarouselChosen,
  metaCarouselOffered,
  metaCarouselCreateRefusal,
  metaCarouselLinkProblem,
  metaCarouselRefusal,
  metaCarouselSeed,
  metaCarouselUnavailable,
  metaCarouselVariantsForCreate,
  metaCarouselVideoIds,
  metaCarouselVideosNote,
} from './campaign-meta-carousel.utils';

const card = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  primaryText: '',
  headline: 'h',
  imageUrl: 'https://cdn.example/a.png',
  ...extra,
});
const cards = (n: number): Record<string, unknown>[] => Array.from({ length: n }, (_, i) => card(i === 0 ? { primaryText: 'Join us' } : {}));

describe('metaCarouselRefusal', () => {
  it.each<[string, unknown, boolean]>([
    ['no format', { variants: cards(1) }, false],
    ['a null format', { format: null, variants: cards(1) }, false],
    ['a blank format', { format: '  ', variants: cards(1) }, false],
    ['single, in any case, while off', { format: ' SINGLE ', variants: cards(1), leadFormId: '123' }, false],
    ['a carousel of 2 cards', { format: 'carousel', variants: cards(2) }, true],
    ['a carousel of 10 cards, in another case', { format: ' Carousel ', variants: cards(10) }, true],
    [
      'a carousel whose later cards repeat the message, an asset image on one',
      { format: 'carousel', variants: [card({ primaryText: 'Join us' }), card({ primaryText: ' Join us ', imageUrl: undefined, imageAssetId: 'a-1' })] },
      true,
    ],
    ['a carousel with a blank lead form', { format: 'carousel', variants: cards(2), leadFormId: ' ' }, true],
    ['no config', undefined, false],
  ])('accepts %s', (_case, raw, enabled) => {
    expect(metaCarouselRefusal(raw, enabled)).toBeNull();
  });

  // campaign-service's order: the type, the gate, the value, the lead form, the count, the message, then each card.
  it.each<[string, unknown, boolean, string, string]>([
    ['a non-text format, even while off', { format: 1 }, false, 'metaConfig.format', 'The Meta ad format must be text.'],
    ['a carousel while off', { format: 'carousel', variants: cards(2) }, false, 'metaConfig.format', META_CAROUSEL_OFF_MESSAGE],
    ['an unknown format while off, naming no format', { format: 'video' }, false, 'metaConfig.format', META_CAROUSEL_OFF_MESSAGE],
    ['an unknown format while on', { format: 'video' }, true, 'metaConfig.format', 'The Meta ad format must be one of single, carousel.'],
    [
      'a lead form, before the cards',
      { format: 'carousel', variants: cards(1), leadFormId: '123' },
      true,
      'metaConfig.format',
      'A carousel ad cannot use a lead form. Create single-image ads, or remove the lead form.',
    ],
    ['one card', { format: 'carousel', variants: cards(1) }, true, 'metaConfig.format', 'A carousel needs 2 to 10 variants, one per card.'],
    ['11 cards', { format: 'carousel', variants: cards(11) }, true, 'metaConfig.format', 'A carousel needs 2 to 10 variants, one per card.'],
    ['no variants list', { format: 'carousel', variants: 'x' }, true, 'metaConfig.format', 'A carousel needs 2 to 10 variants, one per card.'],
    [
      "a blank card 1 message, before a later card's",
      { format: 'carousel', variants: [card({ primaryText: ' ' }), card({ primaryText: 'Other' })] },
      true,
      'metaConfig.variants[0].primaryText',
      "A carousel's message is card 1's primary text, which is required.",
    ],
    [
      'a video card, before its missing image',
      { format: 'carousel', variants: [...cards(1), card({ videoAssetId: 'v-1', imageUrl: '' })] },
      true,
      'metaConfig.variants[1].videoAssetId',
      'Card 2 of a carousel carries an image, not a video.',
    ],
    [
      'a card with no image, before its second message',
      { format: 'carousel', variants: [...cards(1), card({ imageUrl: ' ', primaryText: 'Other' })] },
      true,
      'metaConfig.variants[1]',
      'Card 2 of a carousel needs an image.',
    ],
    [
      'a card that is not an object',
      { format: 'carousel', variants: [...cards(1), 'x'] },
      true,
      'metaConfig.variants[1]',
      'Card 2 of a carousel needs an image.',
    ],
    [
      'a second message',
      { format: 'carousel', variants: [...cards(2), card({ primaryText: 'Other' })] },
      true,
      'metaConfig.variants[2].primaryText',
      "A carousel has one message, card 1's primary text. Leave card 3's primary text empty or make it identical.",
    ],
  ])('refuses %s', (_case, raw, enabled, field, message) => {
    expect(metaCarouselRefusal(raw, enabled)).toEqual({ field, message });
  });
});

describe('metaAdFormatToSend', () => {
  it.each<[string, unknown, boolean, string | null]>([
    ['one link, as Go trims it', { format: 'carousel', variants: [...cards(1), card({ linkUrl: ' https://e.example/a ' })] }, true, null],
    ['a link padded as only Go reads it', { format: 'carousel', variants: [...cards(1), card({ linkUrl: '\u0085https://e.example/a' })] }, true, null],
    ['a link of a character Go keeps, while off', { variants: [card(), card({ linkUrl: '\uFEFF' })] }, false, META_CAROUSEL_LINKS_OFF_MESSAGE],
    [
      'a link padded with a character Go keeps',
      { format: 'carousel', variants: [...cards(1), card({ linkUrl: '\uFEFFhttps://e.example/a' })] },
      true,
      "Card 2's link must be a full https:// address.",
    ],
    ['blank and null links while off', { variants: [card({ linkUrl: ' ' }), card({ linkUrl: null })] }, false, null],
    ['a link while off', { format: 'carousel', variants: [...cards(1), card({ linkUrl: 'https://e.example' })] }, false, META_CAROUSEL_LINKS_OFF_MESSAGE],
    ['a link on a single ad', { variants: [card(), card({ linkUrl: 'https://e.example' })] }, true, 'Only a card of a carousel opens a page of its own.'],
    [
      'a bad link, before the cards',
      { format: 'carousel', variants: [card(), card({ linkUrl: 'e.example' })] },
      true,
      "Card 2's link must be a full https:// address.",
    ],
    ['a link that is not text, even while off', { variants: [card(), card({ linkUrl: 1 })] }, false, "Variant 2's link must be text."],
    [
      'another spelling, even while off',
      { variants: [card(), card({ LinkURL: 'https://e.example' })] },
      false,
      "Send variant 2's link as metaConfig.variants[1].linkUrl, spelled exactly.",
    ],
  ])("reads a card's own link (#8100): %s", (_case, raw, cardLinks, message) => {
    expect(metaCarouselRefusal(raw, true, { cardLinks })).toEqual(message === null ? null : { field: 'metaConfig.variants[1].linkUrl', message });
  });

  it.each([
    ['', ''],
    ['https://e.example/a?b=%20c#d', ''],
    ['http://e.example', 'must be a full https:// address'],
    ['https://:443', 'must be a full https:// address'],
    ['https://user:secret@e.example', 'must not contain a user name or password'],
    ['https://e.example/?a=1;b=2', 'has a malformed query string'],
  ])('checks the link %j', (link, problem) => {
    expect(metaCarouselLinkProblem(link)).toBe(problem);
  });

  it.each<[unknown, string | null]>([
    [{ format: ' Carousel ' }, 'carousel'],
    [{ format: 'SINGLE' }, 'single'],
    [{ format: ' ' }, null],
    [{ format: null }, null],
    [{}, null],
    [undefined, null],
  ])('sends %j as %s', (raw, expected) => {
    expect(metaAdFormatToSend(raw)).toBe(expected);
  });
});

describe('the Implement tab carousel', () => {
  const draft = (key: string, extra: Partial<MetaCarouselCardDraft> = {}): MetaCarouselCardDraft => ({
    key,
    imageAssetId: '',
    imageAssetBriefId: '',
    imageUrl: '',
    linkUrl: '',
    videoAssetId: '',
    videoAssetBriefId: '',
    headline: '',
    description: '',
    ...extra,
  });
  const ctx: MetaCarouselImageContext = { uploadAvailable: true, creativeAvailable: true, briefId: 'b1' };
  const library: CreativeAssetLibraryState = {
    status: 'ready',
    assets: [{ id: 'img-1', projectId: 'p', briefId: 'b1', mimeType: 'image/png', byteSize: 1, checksum: 'c', width: 1080, height: 1080 }],
  };
  const ready = [
    draft('card-1', { imageAssetId: 'img-1', imageAssetBriefId: 'b1', headline: 'Keynotes' }),
    draft('card-2', { imageUrl: 'https://cdn/b.png', headline: 'Workshops' }),
  ];

  it.each([
    ['carousel', true, true, false],
    ['carousel', false, false, true],
    // Not read yet: held, never sent.
    ['carousel', null, false, true],
    ['single', true, false, false],
  ] as const)('format %s with the capability %s: chosen %s, unavailable %s', (format, enabled, chosen, unavailable) => {
    expect(metaCarouselChosen(format, enabled)).toBe(chosen);
    expect(metaCarouselUnavailable(format, enabled)).toBe(unavailable);
  });

  it.each([
    [true, true, true],
    // No images: no card could carry one, so the carousel is not offered.
    [true, false, false],
    [false, true, false],
    [true, null, null],
    [null, true, null],
    [null, null, null],
  ] as const)('carousel %s with images %s: offered %s', (carouselEnabled, creativeEnabled, offered) => {
    expect(metaCarouselOffered(carouselEnabled, creativeEnabled)).toBe(offered);
  });

  it.each([
    ['no variants: two empty cards and no message', [], 2, ['', ''], ''],
    ['one variant: its headline, then an empty card', [{ primaryText: 'Join', headline: 'A', description: 'd' }], 2, ['A', ''], 'Join'],
    ['twelve variants: the first ten', Array.from({ length: 12 }, (_, i) => ({ primaryText: '', headline: `H${i}` })), 10, ['H0', 'H1'], ''],
  ])('seeds %s', (_name, variants, count, headlines, message) => {
    const seed = metaCarouselSeed(variants);
    expect(seed.cards).toHaveLength(count);
    expect(seed.cards.slice(0, 2).map((c) => c.headline)).toEqual(headlines);
    expect(new Set(seed.cards.map((c) => c.key)).size).toBe(count);
    expect(seed.message).toBe(message);
  });

  it('sends card 1 the message and later cards none, each with one image', () => {
    const cards = [...ready, draft('card-3', { imageAssetId: 'img-1', imageAssetBriefId: 'b1', imageUrl: 'https://cdn/c.png', description: ' Talks ' })];
    expect(metaCarouselVariantsForCreate(cards, ' Join us ', ctx)).toEqual([
      { primaryText: 'Join us', headline: 'Keynotes', imageAssetId: 'img-1' },
      { primaryText: '', headline: 'Workshops', imageUrl: 'https://cdn/b.png' },
      { primaryText: '', headline: '', description: 'Talks', imageAssetId: 'img-1' },
    ]);
  });

  it.each([
    ['uploads off: the URL only', { uploadAvailable: false }, [undefined, 'https://cdn/c.png']],
    ['images off: the stored image only', { creativeAvailable: false }, ['img-1', undefined]],
    ['another brief: the URL only', { briefId: 'b2' }, [undefined, 'https://cdn/c.png']],
  ])('picks the image a card can send, %s', (_name, overrides, [assetId, url]) => {
    const card = draft('card-1', { imageAssetId: 'img-1', imageAssetBriefId: 'b1', imageUrl: 'https://cdn/c.png' });
    const [sent] = metaCarouselVariantsForCreate([card], 'm', { ...ctx, ...overrides });
    expect([sent.imageAssetId, sent.imageUrl]).toEqual([assetId, url]);
  });

  it.each([
    ['ready cards', ready, 'Join us', null, null],
    ['no message', ready, ' ', null, "card 1's primary text, which is required"],
    ['one card', ready.slice(0, 1), 'Join us', null, '2 to 10 variants'],
    ['a card with no image', [ready[0], draft('card-2', { headline: 'Workshops' })], 'Join us', null, 'Card 2 of a carousel needs an image.'],
    // campaign-service's CreateCampaign: every card's headline, after the carousel's own rules.
    ['a blank headline', [ready[0], draft('card-2', { imageUrl: 'https://cdn/b.png', headline: '  ' })], 'Join us', null, 'Meta Ads: give card 2 a headline.'],
    ['a headline of 40 characters', [ready[0], draft('card-2', { imageUrl: 'https://cdn/b.png', headline: 'x'.repeat(40) })], 'Join us', null, null],
    [
      'a headline over 40 characters',
      [ready[0], draft('card-2', { imageUrl: 'https://cdn/b.png', headline: 'x'.repeat(41) })],
      'Join us',
      null,
      "Meta Ads: keep card 2's headline to 40 characters.",
    ],
    ['a message of 125 characters', ready, 'm'.repeat(125), null, null],
    ['a message over 125 characters', ready, 'm'.repeat(126), null, 'Meta Ads: keep the message to 125 characters.'],
    [
      'a description of 30 characters',
      [ready[0], draft('card-2', { imageUrl: 'https://cdn/b.png', headline: 'Talks', description: 'd'.repeat(30) })],
      'Join us',
      null,
      null,
    ],
    [
      'a description over 30 characters',
      [ready[0], draft('card-2', { imageUrl: 'https://cdn/b.png', headline: 'Talks', description: 'd'.repeat(31) })],
      'Join us',
      null,
      "Meta Ads: keep card 2's description to 30 characters.",
    ],
    ['a lead form', ready, 'Join us', '123', 'cannot use a lead form'],
    [
      'an image stored for another brief',
      [ready[0], draft('card-2', { imageAssetId: 'x', imageAssetBriefId: 'b2' })],
      'Join us',
      null,
      'choose another image for card 2',
    ],
    [
      'an image gone from the library',
      [ready[0], draft('card-2', { imageAssetId: 'gone', imageAssetBriefId: 'b1' })],
      'Join us',
      null,
      'choose another image for card 2',
    ],
  ])('holds Create for %s', (_name, cards, message, leadFormId, expected) => {
    const refusal = metaCarouselCreateRefusal(cards, message, library, ctx, leadFormId);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
    if (expected !== null) expect(refusal?.startsWith('Meta Ads: ')).toBe(true);
  });

  it('sends a typed link, and holds Create for it where links are not offered (#8100)', () => {
    const linked = [ready[0], draft('card-2', { imageUrl: 'https://cdn/b.png', headline: 'Workshops', linkUrl: '\u0085https://e.example/b ' })];
    expect(metaCarouselVariantsForCreate(linked, 'm', ctx).map((variant) => variant.linkUrl)).toEqual([undefined, 'https://e.example/b']);
    expect(metaCarouselCreateRefusal(linked, 'm', library, { ...ctx, options: { cardLinks: true } }, null)).toBeNull();
    expect(metaCarouselCreateRefusal(linked, 'm', library, ctx, null)).toBe(`Meta Ads: ${META_CAROUSEL_LINKS_OFF_MESSAGE}`);
  });

  it.each<[string, Partial<MetaCarouselCardDraft>, string | null]>([
    ['image cards', {}, null],
    ['a video card', { videoAssetId: 'v', videoAssetBriefId: 'b1' }, 'Meta Ads: A carousel with a lead form takes image cards only. Use an image on card 2.'],
    ["a card's own link", { linkUrl: 'https://e.example' }, "Meta Ads: Every card of a carousel with a lead form opens the form. Remove card 2's link."],
  ])('with a lead form, where one is taken (#8102), reads %s', (_name, extra, expected) => {
    const options = { leadForm: true, cardLinks: true, videoCards: true };
    const stored = { ...library, videos: [{ id: 'v', byteSize: 1, checksum: 'abcdef01' }] };
    expect(metaCarouselCreateRefusal([ready[0], { ...ready[1], ...extra }], 'm', stored, { ...ctx, options }, '123')).toBe(expected);
  });

  describe('video cards (#8101)', () => {
    const VIDEO = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
    const NEW = '3f2504e0-4f89-11d3-9a0c-0305e82c3302';
    const stored: CreativeAssetLibraryState = { ...library, videos: [{ id: VIDEO, byteSize: 1, checksum: 'abcdef0123' }] };
    const on: MetaCarouselImageContext = { ...ctx, options: { videoCards: true } };
    const play = draft('card-2', {
      videoAssetId: VIDEO,
      videoAssetBriefId: 'b1',
      headline: 'W',
      imageAssetId: 'img-1',
      imageAssetBriefId: 'b1',
      imageUrl: 'https://cdn/b.png',
    });

    it('sends the video in place of the image, with a stored thumbnail only where one is taken', () => {
      const media = (context: MetaCarouselImageContext): unknown[] => {
        const sent = metaCarouselVariantsForCreate([ready[0], play], 'm', context)[1];
        return [sent.videoAssetId, sent.imageAssetId, sent.imageUrl];
      };
      expect(media(on)).toEqual([VIDEO, undefined, undefined]);
      expect(media({ ...on, thumbnails: true })).toEqual([VIDEO, 'img-1', undefined]);
    });

    it.each<[string, Partial<MetaCarouselCardDraft>, MetaCarouselImageContext, string | null]>([
      ['a stored video', { imageAssetId: '', imageUrl: '' }, on, null],
      ['a video card that keeps an image URL', { imageAssetId: '' }, on, 'Meta Ads: clear the image URL on card 2, or take its video off.'],
      ['a video while video cards are off', {}, ctx, 'Meta Ads: Card 2 of a carousel carries an image, not a video.'],
      ["another brief's video", { videoAssetBriefId: 'b2' }, on, 'Meta Ads: choose another video for card 2.'],
      ['a video no longer stored', { videoAssetId: 'gone' }, on, 'Meta Ads: choose another video for card 2.'],
      [
        'a thumbnail where none is taken',
        {},
        on,
        'Meta Ads: the thumbnail on card 2 cannot be sent. Thumbnails for video ads are not available right now. Let Meta choose.',
      ],
      ['a video newer than the library read', { videoAssetId: NEW, imageAssetId: '', imageUrl: '' }, { ...on, fresh: [NEW] }, null],
      ['a thumbnail that is gone', { imageAssetId: 'gone' }, { ...on, thumbnails: true }, 'Meta Ads: choose another image for card 2.'],
      ['neither', { videoAssetId: '', videoAssetBriefId: '', imageAssetId: '', imageUrl: '' }, on, 'Meta Ads: Card 2 of a carousel needs an image or a video.'],
    ])('takes or holds %s', (_name, extra, context, expected) => {
      const first = draft('card-1', { imageUrl: 'https://cdn/a.png', headline: 'K' });
      expect(metaCarouselCreateRefusal([first, { ...play, ...extra }], 'm', stored, context, null)).toBe(expected);
    });

    it("offers the brief's videos by name, and keeps one of another brief so it can be taken off", () => {
      const other = draft('card-3', { videoAssetId: 'other-123456', videoAssetBriefId: 'b2' });
      const [named, kept] = metaCarouselCardViews([play, other], stored, 'b1', { uploaded: [{ assetId: VIDEO, assetName: 'promo.mp4', assetBriefId: 'b1' }] });
      expect(named.videoOptions).toEqual([
        { value: '', label: 'No video (image card)' },
        { value: VIDEO, label: 'promo.mp4' },
      ]);
      expect(kept.videoOptions.at(-1)).toEqual({ value: 'other-123456', label: 'Stored video other-12' });
      expect(kept.videoProblem).toContain('different brief');
      expect([metaCarouselVideosNote(stored), metaCarouselVideosNote(library) === '']).toEqual(['', false]);
    });

    it('offers an upload the library read predates to an empty card, and only clears a thumbnail where none is taken', () => {
      const uploaded = [
        { assetId: 'new', assetName: 'new.mp4', assetBriefId: 'b1' },
        { assetId: 'deleted', assetName: 'old.mp4', assetBriefId: 'b1' },
      ];
      const [empty, held] = metaCarouselCardViews([draft('card-1'), play], { ...library, status: 'error' }, 'b1', { uploaded, fresh: ['new'] });
      expect(empty.videoOptions.map((option) => option.label)).toEqual(['No video (image card)', 'new.mp4']);
      expect(held.imageOptions.map((option) => option.value)).toEqual(['', 'img-1']);
      expect(held.imageProblem).toContain('not available');
      expect(metaCarouselVideosNote(library, ['new'])).toBe('');
    });

    it('names the videos in use, takes a deleted one off, and restores them from a draft', () => {
      expect(metaCarouselVideoIds([play, { ...play, key: 'card-4' }, ready[0]])).toEqual([VIDEO]);
      expect(metaCarouselVideoIds(metaCarouselCardsWithoutVideo([play], VIDEO))).toEqual([]);
      expect(metaCarouselCardsFromStored([play])).toEqual([play]);
    });
  });

  // Uploads off: only each card's URL is sent and the picker is hidden, so a stored pick is never the reason.
  it.each([
    ['another brief, with a URL', draft('card-2', { imageAssetId: 'x', imageAssetBriefId: 'b2', imageUrl: 'https://cdn/b.png', headline: 'W' }), null],
    [
      'gone from the library, with a URL',
      draft('card-2', { imageAssetId: 'gone', imageAssetBriefId: 'b1', imageUrl: 'https://cdn/b.png', headline: 'W' }),
      null,
    ],
    ['another brief, no URL', draft('card-2', { imageAssetId: 'x', imageAssetBriefId: 'b2', headline: 'W' }), 'Meta Ads: Card 2 of a carousel needs an image.'],
  ])('with uploads off, holds Create for a stored image from %s as the URL-only request: %s', (_name, second, expected) => {
    const first = draft('card-1', { imageUrl: 'https://cdn/a.png', headline: 'Keynotes' });
    expect(metaCarouselCreateRefusal([first, second], 'Join us', library, { ...ctx, uploadAvailable: false }, null)).toBe(expected);
  });

  it('shows each card with its position, its image problem and its picker', () => {
    const [first, second] = metaCarouselCardViews([ready[0], draft('card-2', { imageAssetId: 'gone', imageAssetBriefId: 'b1' })], library, 'b1');
    expect(first).toMatchObject({ position: 1, imageProblem: '' });
    expect(first.imageOptions.map((o) => o.value)).toEqual(['', 'img-1']);
    expect(second.imageProblem).toContain('No longer');
    expect(second.imageOptions.map((o) => o.value)).toEqual(['', 'gone', 'img-1']);
    expect(metaCarouselCardViews([draft('card-1')], { status: 'loading', assets: [] }, 'b1')[0].imageOptions).toEqual([]);
  });

  it('marks a stored logo in the picker and warns when a card picks it, without holding Create', () => {
    const withLogo: CreativeAssetLibraryState = {
      status: 'ready',
      assets: [
        { ...library.assets[0], role: 'image' },
        { id: 'logo-1', projectId: 'p', briefId: 'b1', mimeType: 'image/png', byteSize: 1, checksum: 'c', width: 512, height: 512, role: 'logo' },
      ],
    };
    const cards = [ready[0], draft('card-2', { imageAssetId: 'logo-1', imageAssetBriefId: 'b1', headline: 'Workshops' })];
    const [first, second] = metaCarouselCardViews(cards, withLogo, 'b1');
    expect(first.imageWarning).toBe('');
    expect(second.imageWarning).toContain('stored as a logo');
    expect(second.imageOptions.map((o) => o.label)).toEqual([
      'No image (choose again)',
      expect.not.stringContaining('logo'),
      expect.stringMatching(/ · logo$/),
    ]);
    expect(metaCarouselCreateRefusal(cards, 'Join us', withLogo, ctx, null)).toBeNull();
  });

  it('gives no warning for an image stored without a role', () => {
    expect(metaCarouselCardViews(ready, library, 'b1').map((view) => view.imageWarning)).toEqual(['', '']);
  });
});
