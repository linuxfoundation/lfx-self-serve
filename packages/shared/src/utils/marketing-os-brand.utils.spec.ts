// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MARKETING_OS_BRAND_KIT_LISTS, MARKETING_OS_BRAND_PILLAR_LIST } from '../constants/marketing-os.constants';
import type { MarketingOsBrandBookDraft, MarketingOsBrandBookRevision, MarketingOsBrandBookState } from '../interfaces/marketing-os.interface';
import {
  isMarketingOsRevisionReviewable,
  marketingOsBookChanges,
  marketingOsBookSections,
  marketingOsEditorDraft,
  marketingOsEditorRow,
  marketingOsEditorValue,
  marketingOsFieldChanges,
  marketingOsKeepApproved,
  marketingOsReadableLogos,
  marketingOsSafeUrl,
  marketingOsSwatch,
  marketingOsVersions,
  marketingOsVisibleFields,
} from './marketing-os-brand.utils';

const quoted = (text: string) => ({ text, excerpt: text });
const draft: MarketingOsBrandBookDraft = {
  summary: quoted('A summary'),
  audience: quoted('Developers'),
  voice: quoted('Plain'),
  keyMessages: quoted('Open'),
  terminology: quoted('Project'),
  framework: { vision: 'See far', pillars: [{ title: 'Open', message: 'Two\nlines | and a bar', proofPoints: ['One', 'Two'], quotes: ['Said'] }] },
  kit: {
    name: 'Example',
    website: 'https://brand.example/',
    colors: [{ name: 'Ink', value: '#0A1B2C' }],
    rules: ['First\nrule'],
    examples: [{ after: 'Better' }],
    claims: [{ id: 'claim-1', text: 'True', source: 'Report', verifiedOn: '2026-01-01', expiresOn: '2026-12-31' }],
    assets: [
      { id: 'asset-1', label: 'Old', kind: 'logo', purpose: 'Site', usage: 'unrestricted', url: 'https://brand.example/a.svg' },
      { id: 'asset-2', label: 'New', kind: 'logo', purpose: 'Site', usage: 'ask-first', text: 'Copy', clearSpace: 12, replaces: 'asset-1' },
    ],
  },
};

describe('keeping approved fields', () => {
  it('restores the chosen wording, framework, and lists without mutating either version', () => {
    const changed = {
      ...draft,
      summary: quoted('New'),
      voice: quoted('Bold'),
      framework: { vision: 'New', pillars: [] },
      kit: { ...draft.kit, colors: [{ name: 'Red', value: '#ff0000' }], rules: ['New'] },
    };
    const fields = marketingOsFieldChanges(draft, changed);
    const selected = new Set(fields.filter((field) => !field.label.includes('Voice')).map((field) => field.label));
    const saved = marketingOsKeepApproved(draft, changed, selected);
    expect(saved.summary).toEqual({ text: 'A summary', excerpt: null });
    expect(saved.voice.text).toBe('Bold');
    expect(saved.framework).toEqual(draft.framework);
    expect(saved.kit).toEqual(draft.kit);
    expect(changed.summary.text).toBe('New');
    expect(changed.kit.rules).toEqual(['New']);
  });
  it('removes new optional sections when all their fields are reverted', () => {
    const before = { ...draft, kit: undefined, framework: undefined };
    const fields = marketingOsFieldChanges(before, draft);
    const saved = marketingOsKeepApproved(before, draft, new Set(fields.map((row) => row.label)));
    expect(saved.kit).toBeUndefined();
    expect(saved.framework).toBeUndefined();
  });
});

describe('the reader', () => {
  it('shows every part that has something in it, and none that is empty', () => {
    expect(marketingOsBookSections(draft).map(({ key, kind }) => `${key}:${kind}`)).toEqual([
      'chapters:text',
      'framework:text',
      'pillars:records',
      'kit:text',
      'colors:colors',
      'rules:list',
      'examples:records',
      'claims:records',
      'assets:records',
    ]);
  });

  it('names choices and replaced assets in words, and links only safe addresses', () => {
    const assets = marketingOsBookSections(draft).find((section) => section.key === 'assets');
    expect(assets).toMatchObject({
      records: [
        expect.arrayContaining([{ label: 'Address', value: 'https://brand.example/a.svg', href: 'https://brand.example/a.svg' }]),
        expect.arrayContaining([
          { label: 'Who can use it', value: 'Ask first', href: null },
          { label: 'Replaces', value: 'Old', href: null },
        ]),
      ],
    });
    const unsafe = marketingOsBookSections({ ...draft, kit: { links: [{ label: 'Bad', url: 'javascript:alert(1)' }] } });
    expect(unsafe.at(-1)).toMatchObject({ records: [[{ label: 'Label' }, { value: 'javascript:alert(1)', href: null }]] });
  });

  it('compares two versions field by field, with parts only one of them has', () => {
    expect(marketingOsFieldChanges(draft, draft)).toEqual([]);
    const after = {
      ...draft,
      summary: { text: 'A longer summary', excerpt: null },
      kit: { ...draft.kit, rules: undefined, traits: [{ name: 'Warm', description: 'Kind' }] },
    };
    const changes = marketingOsFieldChanges(draft, after);
    expect(changes).toHaveLength(3);
    expect(changes[0]).toMatchObject({ before: ['A summary'], after: ['A longer summary'], passages: [] });
    expect(changes[1]).toMatchObject({ before: [], list: true, passages: [] });
    expect(changes[2]).toMatchObject({ before: ['First\nrule'], after: [], passages: [] });
  });

  it('matches only edited lines and flags a changed fact', () => {
    const withRules = (rules: string[]) => ({ ...draft, kit: { ...draft.kit, rules } });
    const first = 'Keep it simple.';
    const second = 'Launch on July 1.';
    const before = withRules([first, second]);
    const [change] = marketingOsFieldChanges(before, withRules([first, 'Launch on July 5.']));
    expect(change.passages).toHaveLength(1);
    expect(change.passages[0].factNote).toBe('The date changes from July 1 to July 5. Check it first.');
    expect(change.passages[0].parts).toContainEqual({ kind: 'added', text: '5' });
    expect(marketingOsFieldChanges(before, withRules([second, first]))[0].passages).toEqual([]);
    expect(marketingOsFieldChanges(before, withRules([first]))[0].passages).toEqual([]);
  });

  it('uses complete values for rewrites, reordered lines and structured data', () => {
    const before = { ...draft, summary: quoted('A community of developers'), kit: { ...draft.kit, rules: ['We build it', 'We build together'] } };
    const after = {
      ...draft,
      summary: quoted('Projects built for everyone'),
      kit: { ...draft.kit, rules: ['We build together', 'We build it'], colors: [{ name: 'New', value: '#123456' }] },
    };
    const changes = marketingOsFieldChanges(before, after);
    expect(changes).toHaveLength(3);
    expect(changes.every((change) => !change.passages.length)).toBe(true);
  });

  it('names what a version changes and what it would remove', () => {
    const after = { ...draft, framework: undefined, summary: { text: 'Another', excerpt: null }, voice: { text: 'Plain', excerpt: null } };
    expect(marketingOsBookChanges(draft, after)).toEqual({ changed: ['chapters'], removed: ['Messaging framework', 'Messaging pillars'] });
    // The same words without their quote are the same words.
    expect(marketingOsBookChanges(draft, { ...draft, voice: { text: 'Plain', excerpt: null } })).toEqual({ changed: [], removed: [] });
  });
});

describe('logos the service can read', () => {
  const book = (more: object) => ({
    current: { id: 'now', approvedAt: '', guidance: { kit: { logos: ['a', 'b'].map((label) => ({ label, url: `https://brand.example/${label}.png` })) } } },
    ...more,
  });
  it.each([
    ['none when it says nothing', {}, []],
    ['none when it says no', { canDownloadLogos: false }, []],
    ['all when it may read any', { canDownloadLogos: true }, ['https://brand.example/a.png', 'https://brand.example/b.png']],
    [
      'only the listed ones when it is limited',
      { previewLogos: ['https://brand.example/b.png', 'https://other.example/c.png'] },
      ['https://brand.example/b.png'],
    ],
    ['none without an approved book', { canDownloadLogos: true, current: null }, []],
  ])('are %s', (_name, more, urls) => {
    expect(marketingOsReadableLogos(book(more) as unknown as MarketingOsBrandBookState)).toEqual(urls);
  });
});

describe('the draft editor', () => {
  it('returns the same draft when nothing was edited', () => {
    expect(marketingOsEditorDraft(marketingOsEditorValue(draft), draft)).toEqual({ draft, errors: {} });
  });

  it('drops the source quote of a chapter once its text changes', () => {
    const value = marketingOsEditorValue(draft);
    value.fields['chapter.summary'] = 'Rewritten';
    const { draft: saved } = marketingOsEditorDraft(value, draft);
    expect(saved?.summary).toEqual({ text: 'Rewritten', excerpt: null });
    expect(saved?.voice).toEqual(quoted('Plain'));
  });

  it('leaves out emptied sections and rows', () => {
    const value = marketingOsEditorValue(draft);
    for (const key of Object.keys(value.fields)) if (!key.startsWith('chapter.')) value.fields[key] = ' ';
    for (const key of Object.keys(value.lists))
      value.lists[key] = value.lists[key].map((row) => Object.fromEntries(Object.keys(row).map((part) => [part, ''])));
    const { draft: saved, errors } = marketingOsEditorDraft(value, draft);
    expect(errors).toEqual({});
    expect(saved).not.toHaveProperty('framework');
    expect(saved).not.toHaveProperty('kit');
  });

  it('keeps the ID a new row was added with and forgets a replacement whose asset was removed', () => {
    const claims = MARKETING_OS_BRAND_KIT_LISTS.find((list) => list.key === 'claims')!;
    const value = marketingOsEditorValue(draft);
    value.lists['assets'] = [value.lists['assets'][1]];
    value.lists['claims'].push({
      ...marketingOsEditorRow(claims, 'new-id'),
      text: 'Also true',
      source: 'Survey',
      verifiedOn: '2026-02-01',
      expiresOn: '2026-02-01',
    });
    const { draft: saved } = marketingOsEditorDraft(value, draft);
    expect(saved?.kit?.claims?.map((claim) => claim.id)).toEqual(['claim-1', 'new-id']);
    expect(saved?.kit?.assets?.[0]).not.toHaveProperty('replaces');
  });

  it.each([
    ['chapter.summary', (value: ReturnType<typeof marketingOsEditorValue>) => (value.fields['chapter.summary'] = '')],
    ['kit.website', (value: ReturnType<typeof marketingOsEditorValue>) => (value.fields['kit.website'] = 'http://brand.example')],
    ['colors.0.value', (value: ReturnType<typeof marketingOsEditorValue>) => (value.lists['colors'][0]['value'] = 'blue')],
    ['claims.0.expiresOn', (value: ReturnType<typeof marketingOsEditorValue>) => (value.lists['claims'][0]['expiresOn'] = '2025-01-01')],
    ['claims.0.verifiedOn', (value: ReturnType<typeof marketingOsEditorValue>) => (value.lists['claims'][0]['verifiedOn'] = '2026-02-30')],
    ['assets.0.url', (value: ReturnType<typeof marketingOsEditorValue>) => (value.lists['assets'][0]['url'] = '')],
    ['assets.1.clearSpace', (value: ReturnType<typeof marketingOsEditorValue>) => (value.lists['assets'][1]['clearSpace'] = '200')],
    ['rules', (value: ReturnType<typeof marketingOsEditorValue>) => (value.lists['lookupRules'] = Array.from({ length: 24 }, () => ({ text: 'Rule' })))],
    [
      'kit',
      (value: ReturnType<typeof marketingOsEditorValue>) =>
        (value.lists['links'] = Array.from({ length: 24 }, () => ({ label: 'Long', url: `https://brand.example/${'a'.repeat(1000)}` }))),
    ],
  ])('refuses to save and names %s', (address, change) => {
    const value = marketingOsEditorValue(draft);
    change(value);
    const result = marketingOsEditorDraft(value, draft);
    expect(result.draft).toBeNull();
    expect(Object.keys(result.errors)).toEqual([address]);
  });

  it('shows the filled numbered inputs of a pillar and the next empty one', () => {
    const row = { ...marketingOsEditorRow(MARKETING_OS_BRAND_PILLAR_LIST), 'proofPoints.0': 'One' };
    const keys = marketingOsVisibleFields(MARKETING_OS_BRAND_PILLAR_LIST, row).map((field) => field.key);
    expect(keys).toEqual(['title', 'value', 'message', 'proofPoints.0', 'proofPoints.1', 'quotes.0']);
  });
});

it.each([
  ['#ffffff', '21.0', 'black', true],
  ['#000000', '21.0', 'white', true],
  ['#0094FF', '6.6', 'black', true],
])('measures the contrast of %s', (value, contrast, textOn, passesAa) => {
  expect(marketingOsSwatch('Color', value)).toEqual({ name: 'Color', value: value.toUpperCase(), contrast, textOn, passesAa });
});

it('has no swatch for a value that is not a color', () => {
  expect(marketingOsSwatch('Color', 'red;background:url(x)')).toBeNull();
});

it.each([
  ['https://brand.example/a', 'https://brand.example/a'],
  ['http://brand.example', null],
  ['javascript:alert(1)', null],
  ['https://user:pass@brand.example', null],
  [undefined, null],
])('allows only plain https addresses: %s', (value, expected) => {
  expect(marketingOsSafeUrl(value)).toBe(expected);
});

describe('versions', () => {
  const revision = (id: string, more: Partial<MarketingOsBrandBookRevision>): MarketingOsBrandBookRevision => ({
    id,
    createdAt: '2026-03-01T00:00:00Z',
    approvedAt: null,
    declinedAt: null,
    declineNote: null,
    baseId: 'now',
    source: { title: 'Source', text: 'Text' },
    draft,
    ...more,
  });
  const state: MarketingOsBrandBookState = {
    current: { id: 'now', approvedAt: '2026-02-01T00:00:00Z', guidance: { summary: '', audience: '', voice: '', keyMessages: '', terminology: '' } },
    privateDraft: null,
    canManage: true,
    revisions: [
      revision('now', { approvedAt: '2026-02-01T00:00:00Z' }),
      revision('open', {}),
      revision('stale', { baseId: 'before', createdAt: '2026-02-20T00:00:00Z' }),
      revision('no', { declinedAt: '2026-02-11T00:00:00Z', createdAt: '2026-02-10T00:00:00Z' }),
      revision('before', { approvedAt: '2026-01-02T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }),
    ],
  };

  it('lists the approved version once, then the others newest first', () => {
    expect(marketingOsVersions(state).map(({ id, status }) => [id, status])).toEqual([
      ['now', 'approved'],
      ['open', 'review'],
      ['stale', 'outdated'],
      ['no', 'declined'],
      ['before', 'previous'],
    ]);
  });

  it('opens a first proposal for review when nothing is approved', () => {
    expect(isMarketingOsRevisionReviewable(revision('first', { baseId: null }), null)).toBe(true);
    expect(isMarketingOsRevisionReviewable(revision('first', { baseId: null }), state.current)).toBe(false);
  });
});
