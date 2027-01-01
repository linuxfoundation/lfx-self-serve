// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_MORE_PLACEMENTS, META_PLACEMENTS_WITHOUT_OWN_IMAGE } from '../constants/campaign.constants';
import type { CreativeAssetLibraryState, StoredCreativeAsset } from '../interfaces/campaign.interface';
import {
  metaStoryImageOptions,
  metaStoryImageRefusal,
  metaStoryImagesNote,
  metaStoryImageStoredProblem,
  metaStoryImageVariantRefusal,
  metaVariantsWithStoryImage,
} from './campaign-meta-story-image.utils';

const URL = 'https://example.com/story.png';
const OWN = { imageUrl: 'https://example.com/own.png' };
const STORED = { imageAssetId: '11111111-1111-4111-8111-111111111111' };
const VIDEO = { videoAssetId: '22222222-2222-4222-8222-222222222222' };
const STORY_ID = '33333333-3333-4333-8333-333333333333';
const OK = { placements: { stories: true }, variants: [OWN] };

describe('sending a Stories image (#7991)', () => {
  it('sets it on every image ad and leaves a video ad as it is', () => {
    expect(metaVariantsWithStoryImage([OWN, VIDEO, STORED], { storyImageUrl: URL })).toEqual([
      { ...OWN, storyImageUrl: URL },
      VIDEO,
      { ...STORED, storyImageUrl: URL },
    ]);
    const variants = [OWN];
    expect(metaVariantsWithStoryImage([OWN], { storyImageAssetId: STORY_ID })).toEqual([{ ...OWN, storyImageAssetId: STORY_ID }]);
    expect(metaVariantsWithStoryImage(variants, {})).toBe(variants);
    expect(metaVariantsWithStoryImage(undefined, { storyImageUrl: URL })).toBeUndefined();
  });

  it.each([
    [[OWN, { storyImageUrl: URL }], 'metaConfig.variants[1]'],
    [[{ StoryImageAssetID: 'x' }], 'metaConfig.variants[0]'],
    [[{ storyImageUrl: 7 }], 'metaConfig.variants[0]'],
    [[{ storyImageUrl: null }, OWN], undefined],
    ['text', undefined],
  ])('one set on the variants %j: %j', (variants, field) => {
    expect(metaStoryImageVariantRefusal(variants)?.field).toBe(field);
  });
});

describe('metaStoryImageRefusal (#7991)', () => {
  const ALLOWED_MORE = META_MORE_PLACEMENTS.map(({ value }) => value).filter((value) => !META_PLACEMENTS_WITHOUT_OWN_IMAGE.includes(value));

  it.each<[string, unknown, Record<string, unknown>]>([
    ['a blank value, whatever else is set', ' ', { advantagePlacements: true }],
    ['Stories with the default feeds, on traffic when no objective is sent', URL, OK],
    ['leads without a lead form', URL, { ...OK, objective: 'Leads', leadFormId: ' ' }],
    ['the single format and switches that are off', URL, { ...OK, format: 'single', advantageCreative: false, dynamicCreative: false }],
    ['every one of the more placements Meta can give an image', URL, { ...OK, morePlacements: ALLOWED_MORE }],
    [
      'one of them as the only other placement',
      URL,
      { ...OK, placements: { stories: true, facebookFeed: false, instagramFeed: false }, morePlacements: ['facebookVideoFeeds'] },
    ],
    ['an escaped path, a % in the query and an @ after the host', 'https://example.com/50%25/a@2x/b.png?w=50%&u=a@b', OK],
    ['a host with an escaped letter outside ASCII', 'https://b%C3%BCcher.example/story.png', OK],
    ['stored images beside a video ad', URL, { ...OK, variants: [STORED, VIDEO] }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaStoryImageRefusal({ ...meta, storyImageUrl: value })).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['a number', 7, OK, 'must be text'],
    ['http', 'http://example.com/story.png', OK, 'full https address'],
    ['no scheme', 'example.com/story.png', OK, 'full https address'],
    ['no host', 'https:///story.png', OK, 'full https address'],
    ['a port alone', 'https://:443/story.png', OK, 'full https address'],
    ['a line break', 'https://example.com/st\nory.png', OK, 'full https address'],
    ['a password in the address', 'https://user:secret@example.com/story.png', OK, 'full https address'],
    ['an empty user name', 'https://@example.com/story.png', OK, 'full https address'],
    ['a backslash in the host', 'https://exa\\mple.com/story.png', OK, 'full https address'],
    ['a second host after a backslash', 'https://example.com\\@example.org/story.png', OK, 'full https address'],
    ['a control character', 'https://example.com/st\u0000ory.png', OK, 'full https address'],
    ['an escaped letter in the host', 'https://%65xample.com/story.png', OK, 'full https address'],
    ['a brace in the host', 'https://exa{mple.com/story.png', OK, 'full https address'],
    ['a backtick in the host', 'https://exa`mple.com/story.png', OK, 'full https address'],
    ['a bare % in the path', 'https://example.com/50%-off.png', OK, 'written as %25'],
    ['a promoted Facebook post', URL, { ...OK, boostPost: '1_2' }, 'existing post'],
    ['a promoted Instagram post', URL, { ...OK, boostInstagramMedia: '1' }, 'existing post'],
    ['a carousel', URL, { ...OK, format: 'carousel' }, 'not on a carousel'],
    ['ads that call', URL, { ...OK, callPhoneNumber: '+14155550100' }, 'call a phone number'],
    ['ads that open a chat, before their objective', URL, { ...OK, objective: 'engagement', messageApp: 'messenger' }, 'open a chat'],
    ['a lead form', URL, { ...OK, objective: 'leads', leadFormId: '222' }, 'lead form'],
    ['dynamic creative', URL, { ...OK, dynamicCreative: true }, 'dynamic creative'],
    ['Advantage+ creative', URL, { ...OK, advantageCreative: true }, 'Advantage+ creative'],
    ['engagement', URL, { ...OK, objective: ' Engagement ' }, 'this objective'],
    ['Advantage+ placements', URL, { variants: [OWN], advantagePlacements: true }, 'Advantage+ placements'],
    ['Stories not turned on', URL, { variants: [OWN] }, 'needs the Stories placement'],
    ['Audience Network', URL, { ...OK, placements: { stories: true, audienceNetwork: true } }, 'the Audience Network placement'],
    ['Reels', URL, { ...OK, placements: { stories: true, reels: true } }, 'the Reels placement'],
    ['Messenger Inbox', URL, { ...OK, placements: { stories: true, messengerInbox: true } }, 'the Messenger Inbox placement'],
    ['Threads', URL, { ...OK, morePlacements: ['facebookSearch', 'threadsFeed'] }, 'the Threads feed placement'],
    ['Stories alone', URL, { ...OK, placements: { stories: true, facebookFeed: false, instagramFeed: false } }, 'a placement besides Stories'],
    ['only video ads', URL, { ...OK, variants: [VIDEO] }, 'image ads only'],
    ['no ads', URL, { placements: { stories: true } }, 'image ads only'],
    ['an ad without an image', URL, { ...OK, variants: [OWN, { headline: 'Go' }] }, 'an image of their own'],
    ['an ad image under another spelling', URL, { ...OK, variants: [{ ...OWN, imageurl: URL }] }, 'imageUrl under exactly that name'],
    ["the ads' own image", URL, { ...OK, variants: [{ imageUrl: ` ${URL} ` }] }, "the ads' own image"],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaStoryImageRefusal({ ...meta, storyImageUrl: value });
    expect(refusal?.field).toBe('metaConfig.storyImageUrl');
    expect(refusal?.message).toContain(message);
    expect(refusal?.message).not.toContain('example.com');
  });
});

describe('a stored Stories image (#7992)', () => {
  const asset = (over: Partial<StoredCreativeAsset>): StoredCreativeAsset => ({
    id: '',
    projectId: 'p-1',
    briefId: 'b-1',
    mimeType: 'image/png',
    byteSize: 1,
    checksum: 'abcdef0123456789',
    ...over,
  });
  const library = (over: Partial<CreativeAssetLibraryState> = {}): CreativeAssetLibraryState => ({
    status: 'ready',
    assets: [asset({ id: STORY_ID }), asset({ id: STORED.imageAssetId, role: 'logo' })],
    ...over,
  });

  it.each<[string, Record<string, unknown>, string | undefined]>([
    ['a stored image beside an address of the ads', { ...OK, storyImageAssetId: STORY_ID }, undefined],
    ['a stored image beside another stored one', { ...OK, variants: [STORED], storyImageAssetId: STORY_ID }, undefined],
    [
      "the ads' own stored image, in another spelling",
      { ...OK, variants: [STORED], storyImageAssetId: STORED.imageAssetId.toUpperCase().replaceAll('-', '') },
      "the ads' own image",
    ],
    ['both a stored image and an address', { ...OK, storyImageAssetId: STORY_ID, storyImageUrl: URL }, 'not both'],
    ['an id that is not one', { ...OK, storyImageAssetId: 'story' }, 'stored for this brief'],
    ['a number', { ...OK, storyImageAssetId: 7 }, 'must be text'],
    ['a setting it cannot run with', { ...OK, storyImageAssetId: STORY_ID, advantageCreative: true }, 'Advantage+ creative'],
  ])('%s', (_name, meta, message) => {
    const refusal = metaStoryImageRefusal(meta);
    expect(refusal?.field).toBe(message === undefined ? undefined : 'metaConfig.storyImageAssetId');
    if (message !== undefined) expect(refusal?.message).toContain(message);
  });

  it('offers none, then the stored images, keeping a picked one the library does not list', () => {
    const options = metaStoryImageOptions(library(), STORY_ID);
    expect(options.map(({ value }) => value)).toEqual(['', STORY_ID, STORED.imageAssetId]);
    expect(options[2].label).toContain('logo');
    expect(metaStoryImageOptions(library({ status: 'loading', assets: [] }), STORY_ID)[1]).toEqual({ value: STORY_ID, label: 'Stored image 33333333' });
  });

  it.each<[CreativeAssetLibraryState['status'], string]>([
    ['idle', 'Save the brief'],
    ['loading', 'Loading'],
    ['error', "Couldn't load"],
    ['ready', 'No images are stored'],
  ])('says why there is nothing to pick: %s', (status, note) => {
    expect(metaStoryImagesNote({ status, assets: [] })).toContain(note);
    expect(metaStoryImagesNote(library())).toBeNull();
  });

  it('holds a picked image only once a library that was read lacks it', () => {
    expect(metaStoryImageStoredProblem(library({ assets: [] }), STORY_ID)).toContain('no longer');
    expect(metaStoryImageStoredProblem(library(), STORY_ID)).toBeNull();
    expect(metaStoryImageStoredProblem(library({ status: 'loading', assets: [] }), STORY_ID)).toBeNull();
    expect(metaStoryImageStoredProblem(library({ assets: [] }), '')).toBeNull();
  });
});
