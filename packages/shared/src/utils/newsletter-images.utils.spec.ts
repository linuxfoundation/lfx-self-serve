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

  it('stays linear on 200k characters of unclosed tags, quotes, comments and nesting', () => {
    const M = 200_000;
    const shapes = [
      '<'.repeat(M),
      '<p\t'.repeat(M / 3),
      '<h2 '.repeat(M / 4),
      '<a href="' + 'x'.repeat(M),
      '<!--' + 'x'.repeat(M),
      '<!' + '<'.repeat(M),
      '</a'.repeat(M / 3),
      '<script>' + '</'.repeat(M / 2),
      '<p>' + '&'.repeat(M) + '</p>',
      '<p>'.repeat(M / 4) + 'a</p>'.repeat(M / 5),
      '<p>a'.repeat(M / 4) + '</p>'.repeat(M / 4),
      '<!---->'.repeat(M / 7) + '<!--',
    ];
    for (const shape of shapes) {
      within(250, () => imageSlotLinesIn(shape));
      within(250, () => withImageSlotLines(shape, [image(0.5), image(1)]));
    }
  });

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

/**
 * The slot lines must land where campaign-service reads them: at the top level of the body, never
 * inside a tag, an unterminated comment or an element the copy wraps itself in. These are the
 * shapes the review of #7068 raised, then a seeded fuzz over the same building blocks.
 */
describe('withImageSlotLines: where a line can go', () => {
  it('places lines by the original text when the copy holds characters that change length when lower-cased', () => {
    const body = '<p>İstanbul İzmir</p><h2>One</h2><p>a</p><h2>Two</h2><p>b</p>';
    const out = withImageSlotLines(body, [image(0.5)]);
    expect(out).toBe('<p>İstanbul İzmir</p><h2>One</h2><p>a</p><p>[Image 1]</p><h2>Two</h2><p>b</p>');
    expect(imageSlotLinesIn(out)).toEqual([1]);
  });

  it('does not take a heading that runs on into another tag for a section of its own', () => {
    const body = '<h2 class="a" <p>One</h2><p>a</p><h2>Two</h2><p>b</p>';
    const out = withImageSlotLines(body, [image(0.5)]);
    expect(out).toBe('<h2 class="a" <p>One</h2><p>a</p><p>[Image 1]</p><h2>Two</h2><p>b</p>');
    expect(imageSlotLinesIn(out)).toEqual([1]);
  });

  it('writes the lines outside copy that wraps itself in an element, and lifts a nested line out', () => {
    const body = '<div class="NewsText"><h2>One</h2><p>a</p><p>[Image 1]</p><h2>Two</h2><p>b</p></div>';
    const out = withImageSlotLines(body, [image(0), image(1)]);
    expect(out).toBe('<div class="NewsText"><h2>One</h2><p>a</p><h2>Two</h2><p>b</p></div><p>[Image 1]</p><p>[Image 2]</p>');
    expect(imageSlotLinesIn(out)).toEqual([1, 2]);
  });

  it('keeps a slot line nested in a top-level paragraph, whose whole text campaign-service reads as the line', () => {
    const body = '<p><p>[Image 1]</p></p><h2>One</h2><p>a</p>';
    expect(imageSlotLinesIn(body)).toEqual([1]);
    const out = withImageSlotLines(body, [image(0), image(1)]);
    expect(out, 'slot 1 keeps its line; slot 2 gets one').toBe('<p><p>[Image 1]</p></p><h2>One</h2><p>a</p><p>[Image 2]</p>');
    expect(imageSlotLinesIn(out)).toEqual([1, 2]);
  });

  it('lifts out a nested slot line that holds another, with the one inside it', () => {
    const body = '<div><p>[Image 2]<p>[Image 1]</p></p></div><h2>One</h2>';
    const out = withImageSlotLines(body, [image(0), image(1)]);
    expect(out).toBe('<div></div><p>[Image 1]</p><h2>One</h2><p>[Image 2]</p>');
    expect(imageSlotLinesIn(out)).toEqual([1, 2]);
  });

  it('leaves a nested paragraph closed by another element’s end tag where it is, so the nesting around it is unchanged', () => {
    // `</div>` closes the paragraph and leaves the `<div>` open, as campaign-service reads it, so
    // everything after it is nested: the line goes at the last top-level point, before the `<div>`.
    const body = '<div><p>[Image 1]</div><h2>One</h2>';
    const out = withImageSlotLines(body, [image(1)]);
    expect(out).toBe('<p>[Image 1]</p><div><p>[Image 1]</div><h2>One</h2>');
    expect(imageSlotLinesIn(out)).toEqual([1]);
  });

  it('reads a slot line only at the top level, as campaign-service does', () => {
    expect(imageSlotLinesIn('<div><p>[Image 1]</p></div><table><tr><td><p>[Image 2]</p></td></tr></table><p>[Image 3]</p>')).toEqual([3]);
  });

  it('never writes into a tag, a comment or an element left open at the end of the copy', () => {
    expect(withImageSlotLines('<p>a</p><h2 class="x', [image(1)])).toBe('<p>a</p><p>[Image 1]</p><h2 class="x');
    expect(withImageSlotLines('<p>a</p><!-- note', [image(1)])).toBe('<p>a</p><p>[Image 1]</p><!-- note');
    expect(withImageSlotLines('<p>a</p><div><p>b', [image(1)])).toBe('<p>a</p><p>[Image 1]</p><div><p>b');
    expect(withImageSlotLines('<p title="a > b">a</p>', [image(1)])).toBe('<p title="a > b">a</p><p>[Image 1]</p>');
    expect(withImageSlotLines('<p>a</p><script>x = "<h2>";</script>', [image(1)])).toBe('<p>a</p><script>x = "<h2>";</script><p>[Image 1]</p>');
  });

  it('reads a line through entities and comments as campaign-service reads its visible text', () => {
    expect(imageSlotLinesIn('<p>&#91;Image&nbsp;2&#93;</p><p><!-- x -->[Image 4]</p><p>[Image 5: a &amp; b]</p>')).toEqual([2, 4, 5]);
  });

  it('decodes every HTML5 character reference, the legacy ones written without a semicolon included', () => {
    expect(imageSlotLinesIn('<p>&lbrack;Image&NewLine;1&rbrack;</p><p>[Image&nbsp3]</p><p>&LeftBracket;Image 6&RightBracket;</p>')).toEqual([1, 3]);
    // `&LeftBracket;` is not a reference at all, in HTML5 or campaign-service, so that line is text.
    const body = '<h2>One</h2><p>&lbrack;Image&Tab;1: the team&rbrack;</p><h2>Two</h2>';
    expect(withImageSlotLines(body, [image(0.5, 'c1')]), 'a line spelled with references is the slot’s line').toBe(body);
  });

  it('reads a slot line whatever the length of its caption, as campaign-service does', () => {
    const caption = 'x'.repeat(1_000);
    const body = `<h2>One</h2><p>[Image 1: ${caption}]</p>`;
    expect(imageSlotLinesIn(body)).toEqual([1]);
    expect(withImageSlotLines(body, [image(1)]), 'no second line for the same slot').toBe(body);
  });
});

describe('withImageSlotLines: seeded fuzz', () => {
  // A small linear congruential generator, so every run sees the same bodies.
  const random = (seed: number): (() => number) => {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  };
  const BLOCKS = [
    'plain text ',
    'İ',
    'ẞ',
    '😀',
    'e\u0301',
    '&nbsp;',
    '&amp; ',
    '<h2>Section</h2>',
    '<H2 class="lead">Section</H2>',
    '<p>Para</p>',
    '<p><em>Para</em> two</p>',
    '<P>UPPER</P>',
    '<div class="a>b">',
    '</div>',
    '<table><tr><td>',
    '</td></tr></table>',
    '<!-- comment > -->',
    '<br>',
    '<img src="x.png" alt="a > b">',
    '<p>[Image 2]</p>',
    '<p><p>[Image 1]</p></p>',
    '<p>[Image 3]<p>x</p></p>',
    '<div><p>[Image 2]<p>[Image 1]</p></p></div>',
    '<section><p>[Image 3]</p></section>',
  ];
  const TAILS = ['', '', '', '<h2 class="open', '<!-- open', '<a href="x', '<div><p>left open', '<'];

  it('always writes each kept slot once at the top level, keeps the rest of the copy, and is stable', () => {
    const next = random(7068);
    for (let run = 0; run < 2500; run++) {
      let body = '';
      const pieces = 1 + Math.floor(next() * 14);
      for (let k = 0; k < pieces; k++) body += BLOCKS[Math.floor(next() * BLOCKS.length)];
      body += TAILS[Math.floor(next() * TAILS.length)];
      const count = 1 + Math.floor(next() * 4);
      const images = Array.from({ length: count }, (_, k) => image(next(), `c${k + 1}`));
      const out = withImageSlotLines(body, images);
      const before = imageSlotLinesIn(body);
      const after = imageSlotLinesIn(out);
      const where = JSON.stringify(body);
      for (let slot = 1; slot <= count; slot++) {
        const expected = Math.max(1, before.filter((s) => s === slot).length);
        expect(after.filter((s) => s === slot).length, `slot ${slot} in ${where}`).toBe(expected);
      }
      // Run again, nothing changes: every kept slot already has its line, and nothing is left to lift.
      expect(withImageSlotLines(out, images), where).toBe(out);
      // Only slot lines are added or lifted: with paragraph tags and slot-line text taken out, the copies match.
      const text = (html: string): string => html.replace(/<\/?p>/g, '').replace(/\[Image \d+(?:: c\d+)?\]/g, '');
      expect(text(out), where).toBe(text(body));
    }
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
    ]);
    expect(noteImageLinks(undefined)).toEqual([]);
  });

  it('offers only the formats campaign-service can re-host: no WebP, AVIF or SVG link fills a slot', () => {
    const notes =
      'https://cdn.example.com/a.webp https://cdn.example.com/b.avif https://cdn.example.com/c.svg https://cdn.example.com/d.GIF https://cdn.example.com/e.jpeg';
    expect(noteImageLinks(notes)).toEqual(['https://cdn.example.com/d.GIF', 'https://cdn.example.com/e.jpeg']);
    expect(noteImageLinks('https://cdn.example.com/webp/photo https://cdn.example.com/png.dir/x')).toEqual([]);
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
