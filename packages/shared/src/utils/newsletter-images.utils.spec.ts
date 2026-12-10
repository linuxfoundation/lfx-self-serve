// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { AudienceContentImage, NewsletterBodyImageChoice } from '../interfaces';
import { imageSlotLine, imageSlotLinesIn, newsletterBodyImagesStagingConfig, noteImageLinks, withImageSlotLines } from './newsletter-images.utils';

const image = (position: number, alt?: string): AudienceContentImage => ({
  src: 'https://f.hubspotusercontent10.net/hubfs/1/p.png',
  position,
  ...(alt ? { alt } : {}),
});

const choice = (partial: Partial<NewsletterBodyImageChoice>): NewsletterBodyImageChoice => ({
  slot: 1,
  mode: 'keep',
  assetId: '',
  imageUrl: '',
  alt: '',
  link: '',
  ready: true,
  previewUrl: '',
  previewName: '',
  ...partial,
});

const BODY = '<h2>One</h2><p>a</p><h2>Two</h2><p>b</p><h2>Three</h2><p>c</p>';

describe('imageSlotLine', () => {
  it('writes the line campaign-service reads, with the caption escaped and cleared of brackets and tags', () => {
    expect(imageSlotLine(2)).toBe('<p>[Image 2]</p>');
    expect(imageSlotLine(1, ' Team <b>photo</b> ] & crew ')).toBe('<p>[Image 1: Team photo &amp; crew]</p>');
  });

  it('cuts a long caption: the line is a placeholder, not the alt text', () => {
    expect(imageSlotLine(1, 'x'.repeat(200))).toBe(`<p>[Image 1: ${'x'.repeat(80)}]</p>`);
  });
});

describe('imageSlotLinesIn', () => {
  it('finds the slot lines in order, through inline tags and spacing, and ignores ordinary text', () => {
    const body = '<p>Intro</p><p>[Image 2: the team]</p><p>[ image 1 ]</p><p><em>[Image 3]</em></p><p>Image 4</p><p>[Image]</p>';
    expect(imageSlotLinesIn(body)).toEqual([2, 1, 3]);
  });
});

describe('withImageSlotLines', () => {
  it('puts each slot line before the section at the matching share of the copy, with the previous alt text as its caption', () => {
    expect(withImageSlotLines(BODY, [image(0, 'Keynote'), image(0.5), image(1)])).toBe(
      '<p>[Image 1: Keynote]</p><h2>One</h2><p>a</p><h2>Two</h2><p>b</p><p>[Image 2]</p><h2>Three</h2><p>c</p><p>[Image 3]</p>'
    );
  });

  it('keeps reading order when two slots land on the same section, and appends when the copy has no sections', () => {
    expect(withImageSlotLines(BODY, [image(0.4), image(0.45)])).toBe(
      '<h2>One</h2><p>a</p><p>[Image 1]</p><p>[Image 2]</p><h2>Two</h2><p>b</p><h2>Three</h2><p>c</p>'
    );
    expect(withImageSlotLines('<p>only</p>', [image(0.2)])).toBe('<p>only</p><p>[Image 1]</p>');
  });

  it('leaves a slot line that is already there, so an edited body is not given a second one', () => {
    const edited = '<h2>One</h2><p>[Image 1: moved]</p><p>a</p><h2>Two</h2><p>b</p>';
    expect(withImageSlotLines(edited, [image(1), image(1)])).toBe(`${edited}<p>[Image 2]</p>`);
    expect(withImageSlotLines(BODY, [])).toBe(BODY);
  });

  it('clamps a position outside 0..1 and leaves out images past the limit', () => {
    const many = Array.from({ length: 12 }, () => image(1));
    expect(imageSlotLinesIn(withImageSlotLines(BODY, many))).toHaveLength(10);
    expect(withImageSlotLines(BODY, [image(-3)])).toMatch(/^<p>\[Image 1\]<\/p><h2>One/);
    expect(withImageSlotLines(BODY, [image(Number.NaN)])).toMatch(/<p>\[Image 1\]<\/p>$/);
  });
});

/**
 * The body and the notes are model and operator text, so the parsing here must stay linear on
 * hostile input: each shape below made the regular expressions it replaced backtrack
 * polynomially (CodeQL, #7068). Each run has to finish well inside the bound; the old
 * expressions took seconds on the same strings.
 */
describe('hostile input', () => {
  const N = 50_000;
  const within = (ms: number, run: () => unknown): void => {
    const start = performance.now();
    run();
    expect(performance.now() - start).toBeLessThan(ms);
  };

  it('stays linear on a run of unclosed tags, paragraphs and headings', () => {
    within(250, () => imageSlotLine(1, '<'.repeat(N)));
    within(250, () => imageSlotLinesIn('<p\t'.repeat(N)));
    within(250, () => imageSlotLinesIn('<p>' + '<p>a'.repeat(N)));
    within(250, () => imageSlotLinesIn('<p><' + '<'.repeat(N) + '</p>'));
    within(250, () => withImageSlotLines('<h2\t'.repeat(N), [image(0.5)]));
  });

  it('reads the same shapes the expressions did: case, attributes, nested tags and unclosed tags', () => {
    expect(imageSlotLinesIn('<P class="x">[Image 1]</P><p\n>[Image 2]</p><pre>[Image 9]</pre><p>[Image <b>3</b>]</p>')).toEqual([1, 2, 3]);
    expect(imageSlotLinesIn('<p>[Image 4]')).toEqual([]);
    expect(imageSlotLine(1, 'a < b')).toBe('<p>[Image 1: a b]</p>');
    expect(withImageSlotLines('<H2 id="a">One</H2><p>a</p><h20>x</h20><h2>Two</h2>', [image(0.5)])).toBe(
      '<H2 id="a">One</H2><p>a</p><h20>x</h20><p>[Image 1]</p><h2>Two</h2>'
    );
  });
});

describe('noteImageLinks', () => {
  it('keeps the image addresses and Drive file links in the notes, in order and in download form', () => {
    const notes = [
      'Keynote photo https://cdn.example.com/keynote.JPG?w=800 and the agenda https://example.org/agenda',
      'Team: https://drive.google.com/file/d/1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ/view?usp=sharing',
      'Logo https://cdn.example.com/logo.webp, slides https://example.org/deck.pdf',
    ].join('\n');
    expect(noteImageLinks(notes)).toEqual([
      'https://cdn.example.com/keynote.JPG?w=800',
      'https://drive.google.com/uc?export=download&id=1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ',
      'https://cdn.example.com/logo.webp',
    ]);
    expect(noteImageLinks(undefined)).toEqual([]);
  });
});

describe('newsletterBodyImagesStagingConfig', () => {
  it('sends nothing when every slot keeps, so the draft keeps the previous images untold', () => {
    expect(newsletterBodyImagesStagingConfig([])).toEqual({});
    expect(newsletterBodyImagesStagingConfig([choice({ slot: 1 }), choice({ slot: 2, mode: 'upload', assetId: '', ready: false })])).toEqual({});
  });

  it('puts slot N at index N-1, an empty entry for a kept or unready slot, and only the set link and alt text', () => {
    expect(
      newsletterBodyImagesStagingConfig([
        choice({ slot: 3, mode: 'link', imageUrl: 'https://cdn.example.com/c.png', alt: 'C' }),
        choice({ slot: 1, mode: 'upload', assetId: 'asset-1', link: 'https://example.org/', ready: true }),
        choice({ slot: 2, mode: 'notes', imageUrl: 'https://cdn.example.com/b.png', ready: false }),
      ])
    ).toEqual({ bodyImages: [{ assetId: 'asset-1', link: 'https://example.org/' }, {}, { imageUrl: 'https://cdn.example.com/c.png', alt: 'C' }] });
  });

  it('fills a gap before a later slot with empty entries and stops at the limit', () => {
    const sent = newsletterBodyImagesStagingConfig([choice({ slot: 12, mode: 'link', imageUrl: 'https://cdn.example.com/l.png' })]);
    expect(sent).toEqual({});
    const two = newsletterBodyImagesStagingConfig([choice({ slot: 2, mode: 'link', imageUrl: 'https://cdn.example.com/l.png' })]);
    expect(two).toEqual({ bodyImages: [{}, { imageUrl: 'https://cdn.example.com/l.png' }] });
  });
});
