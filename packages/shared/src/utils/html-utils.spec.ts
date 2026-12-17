// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  sanitizeDisplayText,
  decodeHtmlEntities,
  emailLinkDestinations,
  escapeHtml,
  firstHtmlImageUrl,
  hasVisibleHtmlText,
  hasVisibleText,
  htmlClipboardToText,
  htmlTextExcerpt,
  htmlToPlainText,
  plainTextToHtml,
  stripHtml,
  stripResourceLoadingHtml,
} from './html-utils';

describe('sanitizeDisplayText', () => {
  it('drops a BIDI override that would visually reverse the name', () => {
    // U+202E reverses everything after it, so a name can RENDER as something other than what it
    // contains -- a spoof invisible to any check that only looks at ASCII.
    expect(sanitizeDisplayText('Acme\u202Emoc.evil')).toBe('Acmemoc.evil');
  });

  it('drops a lone surrogate, which is not a character', () => {
    // [...value] yields an UNPAIRED surrogate as its own element; a well-formed pair is already a
    // single code point above 0xFFFF and never reaches the filter. Encoders downstream either
    // throw on a lone surrogate or substitute U+FFFD, so the value that RENDERS stops matching
    // the value that was checked.
    const out = sanitizeDisplayText('Hello\uD800World');
    expect(out).toBe('HelloWorld');
    expect(/[\uD800-\uDFFF]/.test(out)).toBe(false);
  });

  it('keeps an astral character, whose surrogates are a valid PAIR', () => {
    // The guard must not over-strip: this is the negative case that separates a lone surrogate
    // from an emoji or a CJK extension character, both of which are legitimate sponsor names.
    expect(sanitizeDisplayText('Acme \u{1F680} Corp')).toBe('Acme \u{1F680} Corp');
    expect(sanitizeDisplayText('A\u2066B\u2069C')).toBe('ABC');
  });

  it('drops zero-width and C1 control characters', () => {
    expect(sanitizeDisplayText('Acme\u200BCorp')).toBe('AcmeCorp');
    expect(sanitizeDisplayText('Acme\uFEFFCorp')).toBe('AcmeCorp');
    expect(sanitizeDisplayText('Acme\u0085Corp')).toBe('AcmeCorp');
  });

  it('keeps ordinary punctuation, which is not the risk', () => {
    // Stripping quotes turned `O'Reilly` into `OReilly`. They were never the risk: every
    // consumer escapes structurally -- Angular `[alt]` is a property binding, the Go side
    // JSON-encodes -- so a quote cannot break out of either context.
    expect(sanitizeDisplayText("O'Reilly")).toBe("O'Reilly");
    expect(sanitizeDisplayText('The "Best" Corp')).toBe('The "Best" Corp');
    expect(sanitizeDisplayText('Ben & Jerry’s')).toBe('Ben & Jerry’s');
  });

  it('keeps accented and non-Latin names intact', () => {
    // Over-stripping would refuse legitimate sponsors, which is a real defect rather than a
    // safe default -- the same trap the host denylist kept falling into.
    expect(sanitizeDisplayText('Café München')).toBe('Café München');
    expect(sanitizeDisplayText('日本語スポンサー')).toBe('日本語スポンサー');
    expect(sanitizeDisplayText('Acme & Co')).toBe('Acme & Co');
  });

  // Why the joiners are kept lives in html-utils.ts; this pins the BEHAVIOUR, in both
  // directions plus the joiner-only floor between them.
  it.each([
    ['Devanagari with ZWJ', 'नमस्\u200Dते'],
    ['Telugu with ZWNJ', 'అమ్\u200Cమ'],
    ['an apostrophe', "O'Reilly"],
    ['a curly apostrophe', 'O\u2019Reilly'],
    ['an accent', 'Nestlé'],
    ['an Arabic name', 'مرحبا'],
    ['a joiner between real letters', 'a\u200Db'],
    ['a joiner at the end of real text', 'Acme\u200C'],
  ])('keeps %s intact', (_label, name) => {
    expect(sanitizeDisplayText(name)).toBe(name);
  });

  it.each([
    ['a right-to-left override', 'a\u202Eb'],
    ['a left-to-right override', 'a\u202Db'],
    ['a zero-width space', 'a\u200Bb'],
    ['a left-to-right mark', 'a\u200Eb'],
    ['a right-to-left mark', 'a\u200Fb'],
    ['an arabic letter mark', 'a\u061Cb'],
    ['a word joiner', 'a\u2060b'],
    ['a byte-order mark', 'a\uFEFFb'],
    ['an isolate', 'a\u2066b'],
  ])('still strips %s', (_label, input) => {
    expect(sanitizeDisplayText(input)).toBe('ab');
  });

  // The floor between the two tables above. A joiner-only value renders BLANK while reading as
  // non-empty, so `normalizeSponsors`' `name !== ''` check would admit it and the email would
  // carry a sponsor whose name shows nothing.
  it.each([
    ['a single ZWJ', '\u200D'],
    ['a single ZWNJ', '\u200C'],
    ['several joiners', '\u200D\u200C\u200D'],
    ['joiners around whitespace', '\u200D \u200C'],
  ])('returns empty for %s', (_label, input) => {
    expect(sanitizeDisplayText(input)).toBe('');
  });
});

describe('decodeHtmlEntities', () => {
  it('leaves an out-of-range numeric entity as literal text instead of throwing', () => {
    // `Number.isFinite(999999999)` is true but `String.fromCodePoint(999999999)` throws
    // RangeError. This helper is reachable from SCRAPED third-party HTML, so a finite-only
    // guard turned attacker-influenced input into an exception.
    expect(() => decodeHtmlEntities('&#999999999;')).not.toThrow();
    expect(decodeHtmlEntities('&#999999999;')).toBe('&#999999999;');
    expect(decodeHtmlEntities('&#x110000;')).toBe('&#x110000;');
  });

  it('still decodes valid named, decimal and hex entities', () => {
    expect(decodeHtmlEntities('&amp;')).toBe('&');
    expect(decodeHtmlEntities('&#65;')).toBe('A');
    expect(decodeHtmlEntities('&#x41;')).toBe('A');
  });

  it('decodes in a SINGLE pass, so an escaped entity cannot become a real one', () => {
    // `&amp;#39;` is the literal text `&#39;`. A chained implementation would decode `&amp;`
    // to `&` and then re-read `&#39;` as an apostrophe -- the double-unescape CodeQL flags.
    expect(decodeHtmlEntities('&amp;#39;')).toBe('&#39;');
    expect(decodeHtmlEntities('&amp;lt;')).toBe('&lt;');
  });
});

describe('escapeHtml', () => {
  it('escapes all five HTML-significant characters', () => {
    expect(escapeHtml('I use <div> & "quotes" and \'apostrophes\'')).toBe('I use &lt;div&gt; &amp; &quot;quotes&quot; and &#39;apostrophes&#39;');
  });

  it('escapes in a single pass so existing entities are double-encoded, not corrupted', () => {
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
  });

  it('returns empty string for null / undefined / empty', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml('')).toBe('');
  });

  it('leaves plain text untouched', () => {
    expect(escapeHtml('see https://example.com?a=1~b')).toBe('see https://example.com?a=1~b');
  });
});

describe('plainTextToHtml', () => {
  it('turns blank lines into paragraphs and single newlines into <br>', () => {
    expect(plainTextToHtml('One\ntwo\n\nThree')).toBe('<p>One<br>two</p><p>Three</p>');
  });

  it('normalizes CRLF / CR and drops empty paragraphs from runs of blank lines', () => {
    expect(plainTextToHtml('One\r\n\r\n\r\n  \r\nTwo\rthree')).toBe('<p>One</p><p>Two<br>three</p>');
  });

  it('consumes an odd-length run of blank lines whole and ignores leading / trailing newlines', () => {
    expect(plainTextToHtml('A\n\n\nB')).toBe('<p>A</p><p>B</p>');
    expect(plainTextToHtml('\nA\nB\n')).toBe('<p>A<br>B</p>');
  });

  it('escapes HTML-significant characters in plain text', () => {
    expect(plainTextToHtml('a < b && c > d')).toBe('<p>a &lt; b &amp;&amp; c &gt; d</p>');
  });

  it('returns a value that already contains markup unchanged', () => {
    const html = '<p>Already <strong>HTML</strong></p>';
    expect(plainTextToHtml(html)).toBe(html);
  });

  it('returns empty string for null / undefined / empty', () => {
    expect(plainTextToHtml(null)).toBe('');
    expect(plainTextToHtml(undefined)).toBe('');
    expect(plainTextToHtml('')).toBe('');
  });
});

describe('stripHtml', () => {
  it('removes tags and decodes entities', () => {
    expect(stripHtml('<p>Hello &amp; <strong>World</strong></p>')).toBe('Hello & World');
  });

  it('returns empty string for null / undefined / empty', () => {
    expect(stripHtml(null)).toBe('');
    expect(stripHtml(undefined)).toBe('');
    expect(stripHtml('')).toBe('');
  });

  it.each([
    ['<a<b>c>text', 'text'],
    ['<p<b>x>y', 'y'],
    ['<<p>x', '<x'],
    ['<p>x</p>>', 'x>'],
    ['a < b', 'a < b'],
    ['a > b', 'a > b'],
  ])('strips nested and partial tags in %j to %j', (input, expected) => {
    expect(stripHtml(input)).toBe(expected);
  });

  // A nested run this long takes far longer than the timeout when each nesting level costs a full
  // pass over the string; a single pass finishes in milliseconds.
  it('handles a long run of nested brackets in one pass', { timeout: 5000 }, () => {
    const depth = 200_000;
    expect(stripHtml(`${'<'.repeat(depth)}${'>'.repeat(depth)}`)).toBe('');
    expect(stripHtml(`text${'<'.repeat(depth)}`)).toBe(`text${'<'.repeat(depth)}`);
  });
});

describe('htmlToPlainText', () => {
  it('keeps paragraphs, line breaks and list items on their own lines', () => {
    expect(htmlToPlainText('<p>First &amp; best.</p><p>Second<br>line</p><ul><li>One</li><li>Two</li></ul>')).toBe('First & best.\nSecond\nline\nOne\nTwo');
  });

  it('returns an empty string for null, and text unchanged', () => {
    expect(htmlToPlainText(null)).toBe('');
    expect(htmlToPlainText('plain')).toBe('plain');
  });
});

describe('htmlClipboardToText', () => {
  it('returns empty string for null / undefined / empty', () => {
    expect(htmlClipboardToText(null)).toBe('');
    expect(htmlClipboardToText(undefined)).toBe('');
    expect(htmlClipboardToText('')).toBe('');
  });

  it('converts an anchor with distinct text to Markdown', () => {
    expect(htmlClipboardToText('<a href="https://docs.example.com/guide">contributor guide</a>')).toBe('[contributor guide](https://docs.example.com/guide)');
  });

  it('renders a bare URL when the anchor text equals the href', () => {
    expect(htmlClipboardToText('<a href="https://x.com">https://x.com</a>')).toBe('https://x.com');
  });

  it('uses just the text when the anchor has no href', () => {
    expect(htmlClipboardToText('<a>no href here</a>')).toBe('no href here');
  });

  it('uses just the text when the href is empty', () => {
    expect(htmlClipboardToText('<a href="">link text</a>')).toBe('link text');
  });

  it('preserves multiple anchors in one block', () => {
    const html = '<p>See <a href="https://a.com">A</a> and <a href="https://b.com">B</a>.</p>';
    expect(htmlClipboardToText(html)).toBe('See [A](https://a.com) and [B](https://b.com).');
  });

  it('strips nested formatting inside anchor text', () => {
    expect(htmlClipboardToText('<a href="https://x.com"><strong>bold</strong> link</a>')).toBe('[bold link](https://x.com)');
  });

  it('handles single-quoted href values', () => {
    expect(htmlClipboardToText("<a href='https://x.com'>x</a>")).toBe('[x](https://x.com)');
  });

  it('still finds the href when other attributes come first', () => {
    expect(htmlClipboardToText('<a class="link" data-foo="bar" href="https://x.com">x</a>')).toBe('[x](https://x.com)');
  });

  it('decodes entities in plain text', () => {
    expect(htmlClipboardToText('cats &amp; dogs')).toBe('cats & dogs');
  });

  it('decodes entities inside anchor text', () => {
    expect(htmlClipboardToText('<a href="https://x.com">cats &amp; dogs</a>')).toBe('[cats & dogs](https://x.com)');
  });

  it('decodes entities inside href so query-string URLs survive', () => {
    expect(htmlClipboardToText('<a href="https://example.com?a=1&amp;b=2">link</a>')).toBe('[link](https://example.com?a=1&b=2)');
  });

  it('collapses to a bare URL when text and href differ only by entity encoding', () => {
    const html = '<a href="https://example.com?a=1&amp;b=2">https://example.com?a=1&amp;b=2</a>';
    expect(htmlClipboardToText(html)).toBe('https://example.com?a=1&b=2');
  });

  it('decodes decimal numeric entities (em dash, NBSP, smart quote)', () => {
    expect(htmlClipboardToText('hello&#8212;world&#160;&#8217;tis')).toBe('hello—world ’tis');
  });

  it('decodes hexadecimal numeric entities', () => {
    expect(htmlClipboardToText('em dash &#x2014; and ndash &#x2013;')).toBe('em dash — and ndash –');
  });

  it('turns block boundaries into newlines', () => {
    expect(htmlClipboardToText('<p>Hello</p><p>World</p>')).toBe('Hello\nWorld');
  });

  it('turns <br> into a newline', () => {
    expect(htmlClipboardToText('Line 1<br>Line 2<br/>Line 3')).toBe('Line 1\nLine 2\nLine 3');
  });

  it('preserves list-item line breaks', () => {
    const html = '<ul><li>First item with <a href="https://a.com">A</a></li><li>Second item</li></ul>';
    expect(htmlClipboardToText(html)).toBe('First item with [A](https://a.com)\nSecond item');
  });

  it('collapses runs of 3+ newlines to 2', () => {
    expect(htmlClipboardToText('<p>A</p><br><br><br><br><p>B</p>')).toBe('A\n\nB');
  });

  it('strips remaining tags but keeps surrounding text', () => {
    expect(htmlClipboardToText('<span style="color:red">red text</span>')).toBe('red text');
  });

  it('handles a Notion-style mixed paragraph with a link and inline formatting', () => {
    const html = '<p>Check out the <a href="https://example.com/post">new post</a> — <strong>big</strong> update!</p>';
    expect(htmlClipboardToText(html)).toBe('Check out the [new post](https://example.com/post) — big update!');
  });
});

describe('invisible-only values and surrogate entities', () => {
  it('treats ANY invisible-only value as empty, not just the two joiners', () => {
    // The floor was a denylist naming U+200C and U+200D, so every other invisible-but-kept code
    // point still counted as content and rendered a blank name. Inverted to an allow-list:
    // "does anything here actually render".
    for (const invisible of ['\u200D', '\u200C', '\u2060', '\uFEFF', '\u00AD', '\u180E', '\u200D\u200C']) {
      expect(sanitizeDisplayText(invisible)).toBe('');
    }
  });

  it('strips invisible characters from the MIDDLE of a value, not just whole-value', () => {
    // The gap the earlier tests missed: they only asserted that an invisible-ONLY value came
    // back empty, which a whole-value emptiness check satisfies without removing anything. A
    // soft hyphen inside `Acme\u00ADCorp` survived into recipient-visible sponsor text.
    //
    // Enumerated by CATEGORY, not by individual code point: a denylist of named spellings cannot
    // converge, because the next unnamed one behaves identically.
    for (const [label, input] of [
      ['soft hyphen', 'Acme\u00ADCorp'],
      ['Mongolian vowel separator', 'Acme\u180ECorp'],
      ['word joiner', 'Acme\u2060Corp'],
      ['BOM', 'Acme\uFEFFCorp'],
      ['zero-width space', 'Acme\u200BCorp'],
      ['BIDI override', 'Acme\u202ECorp'],
      ['LRM', 'Acme\u200ECorp'],
      ['ALM', 'Acme\u061CCorp'],
    ] as const) {
      expect(sanitizeDisplayText(input), label).toBe('AcmeCorp');
    }
  });

  it('keeps the orthographic joiners mid-value, and an ordinary space', () => {
    // The negative half. ZWJ/ZWNJ are required orthography in Devanagari, Telugu, Bengali,
    // Arabic and Persian -- a category-wide strip would delete them and corrupt real names,
    // which is the over-strip this carve-out exists to prevent.
    expect(sanitizeDisplayText('Acme\u200DCorp')).toBe('Acme\u200DCorp');
    expect(sanitizeDisplayText('Acme\u200CCorp')).toBe('Acme\u200CCorp');
    expect(sanitizeDisplayText('नमस्\u200Dते')).toBe('नमस्\u200Dते');
    expect(sanitizeDisplayText('Acme Corp')).toBe('Acme Corp');
  });

  it('keeps every value that actually renders', () => {
    // The negative half. Without it, "strip all format characters" passes the test above and
    // deletes real sponsor names -- the over-strip this floor exists to avoid.
    for (const name of ['Acme Corp', '株式会社', '🚀 Labs', 'नमस्ते', "O'Reilly"]) {
      expect(sanitizeDisplayText(name)).toBe(name);
    }
  });

  it('refuses to decode a surrogate-range numeric entity', () => {
    // String.fromCodePoint accepts D800-DFFF without throwing and returns an unpaired surrogate,
    // so `&#xD800;` produced a string that is not well-formed UTF-16 -- the same lone-surrogate
    // class closed elsewhere, reached through the entity decoder.
    expect(decodeHtmlEntities('&#xD800;')).toBe('&#xD800;');
    expect(decodeHtmlEntities('&#55296;')).toBe('&#55296;');
    // Astral characters are a single code point above 0xFFFF and must still decode.
    expect(decodeHtmlEntities('&#x1F680;')).toBe('\u{1F680}');
    expect(decodeHtmlEntities('&#x4E2D;')).toBe('\u4E2D');
  });
});

describe('stripResourceLoadingHtml', () => {
  it('drops text inside svg and math rather than leaking it into the body', () => {
    // sanitize-html KEEPS a disallowed tag's text by default, which is right for `<span>` and
    // wrong here: the text in these is not copy. `<svg><text>` put the string straight into the
    // body recipients receive, with no element left to explain where it came from.
    expect(stripResourceLoadingHtml('<p>a</p><svg><text>LEAK</text></svg><p>b</p>')).toBe('<p>a</p><p>b</p>');
    expect(stripResourceLoadingHtml('<p>a</p><math><mi>LEAK</mi></math><p>b</p>')).toBe('<p>a</p><p>b</p>');
  });

  it('still keeps the text of an ordinary disallowed wrapper', () => {
    // The negative case: dropping a tag must not delete the words inside it. Without this,
    // "add every unknown tag to nonTextTags" passes the svg test above and silently eats real
    // copy. Asserted EXACTLY rather than with toContain, so a change that also dropped the
    // surrounding paragraphs would still fail.
    //
    // `<span>` is ALLOWED, so it survives as a tag; `<section>` is not, and is the case that
    // proves the text of a dropped wrapper is kept rather than deleted with it.
    expect(stripResourceLoadingHtml('<p>a</p><span>KEEP</span><p>b</p>')).toBe('<p>a</p><span>KEEP</span><p>b</p>');
    expect(stripResourceLoadingHtml('<p>a</p><section>KEEP</section><p>b</p>')).toBe('<p>a</p>KEEP<p>b</p>');
  });

  it('drops what an UNCLOSED svg swallows, because the parser nests it inside', () => {
    // Deliberate, and not specific to svg. An unclosed element takes everything after it as its
    // own content -- htmlparser2 reports `+p-p+svg+text-text+p-p-svg` here, and exactly the same
    // shape for an unclosed `<div>`. So `<p>b</p>` really is inside the svg, and dropping it is
    // the parser's reading rather than a sanitizer quirk.
    //
    // Pinned because the alternative is worse in both directions: leaving svg out of nonTextTags
    // leaks `L` into the sent body, and hand-balancing the tag before parsing would mean
    // second-guessing the parser about where the element ends.
    expect(stripResourceLoadingHtml('<p>a</p><svg><text>L</text><p>b</p>')).toBe('<p>a</p>');
    // The CLOSED form is the case that must keep the tail, and it does.
    expect(stripResourceLoadingHtml('<p>a</p><svg><text>L</text></svg><p>b</p>')).toBe('<p>a</p><p>b</p>');
  });

  // An ALLOW-LIST, after a denylist of resource tags was bypassed four ways in one review round.
  // Every one of those is pinned here, plus two nobody reported, because the point is that the
  // rule no longer depends on having named them.
  it.each([
    ['a plain image', '<img src="https://evil.test/x">t'],
    ['an uppercase image', '<IMG SRC="https://evil.test/x">t'],
    ['a newline inside the tag', '<img\nsrc="https://evil.test/x">t'],
    ['the <image> alias', '<image href="https://evil.test/x">t'],
    ['input type=image', '<input type=image src="https://evil.test/x">t'],
    ['an UNQUOTED background attribute', '<td background=https://evil.test/x>t</td>'],
    ['an UNQUOTED style attribute', '<p style=background:url(https://evil.test/x)>t</p>'],
    ['a quoted background attribute', '<p background="https://evil.test/x">t</p>'],
    ['a picture/source set', '<picture><source srcset="https://evil.test/x"></picture>t'],
    ['a video poster', '<video poster="https://evil.test/x"></video>t'],
    ['an iframe', '<iframe src="https://evil.test/x">i</iframe>t'],
    ['an svg image', '<svg><image href="https://evil.test/x"/></svg>t'],
  ])('removes every fetch path in %s', (_label, input) => {
    const out = stripResourceLoadingHtml(input);
    // The URL is gone...
    expect(out).not.toContain('evil.test');
    // ...and so is every attribute that could carry one. `not.toContain` alone passed for a
    // blanket strip, which is the failure this pair exists to separate: four of the bugs found
    // in the hand-rolled versions deleted ordinary copy while removing the URL.
    expect(out).not.toMatch(/\b(src|srcset|background|poster|style)\s*=/i);
    // The surrounding copy SURVIVES. Every fixture above ends in a bare `t`.
    expect(out).toContain('t');
  });

  it('keeps a relative href and drops the shapes that only look like one', () => {
    // Relative is KEPT deliberately -- an earlier hand-rolled version refused it and silently
    // broke ordinary in-site links in generated copy.
    expect(stripResourceLoadingHtml('<a href="/about">x</a>')).toBe('<a href="/about">x</a>');
    expect(stripResourceLoadingHtml('<a href="https://ok.example/p">x</a>')).toBe('<a href="https://ok.example/p">x</a>');
    // `//host` is protocol-relative, not a path: it resolves to a remote origin.
    expect(stripResourceLoadingHtml('<a href="//evil.test/x">x</a>')).toBe('<a>x</a>');
    expect(stripResourceLoadingHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(stripResourceLoadingHtml('<a href="data:text/html,x">x</a>')).toBe('<a>x</a>');
  });

  it('drops the content of every nonTextTags entry, and only those', () => {
    // The three entries added this round plus the pre-existing ones, so a future edit that drops
    // one from the list fails here rather than silently leaking its text into the sent body.
    // `embed` is deliberately absent: it is a VOID element, so htmlparser2 emits `+embed -embed`
    // and the following text is a SIBLING rather than its content -- `nonTextTags` has nothing to
    // suppress. Verified against the tokenizer, and the surviving text is inert: a `<script>` or
    // `<img>` written inside an `<embed>` is still dropped by the allow-list, exactly as it is
    // inside a `<section>`. Listing it here would assert behaviour the parser cannot produce.
    for (const tag of ['script', 'style', 'iframe', 'object', 'noscript', 'textarea', 'title', 'svg', 'math']) {
      expect(stripResourceLoadingHtml(`<p>a</p><${tag}>SECRET</${tag}><p>b</p>`)).not.toContain('SECRET');
    }
    // The embed case, stated as what it actually is rather than omitted.
    expect(stripResourceLoadingHtml('<embed><script>alert(1)</script></embed>')).toBe('');
    expect(stripResourceLoadingHtml('<embed><img src="https://evil.test/x"></embed>')).toBe('');
    // And the negative half: a disallowed tag NOT on that list keeps its words.
    expect(stripResourceLoadingHtml('<p>a</p><section>KEEP</section><p>b</p>')).toContain('KEEP');
  });

  // The copy is the point of the preview: this must not become a blanket strip.
  it.each([
    ['paragraphs and emphasis', '<p><strong>keep</strong> <em>me</em></p>'],
    ['an http anchor', '<a href="https://x.test/r">link</a>'],
    ['lists', '<ul><li>one</li><li>two</li></ul>'],
    ['headings', '<h2>Title</h2>'],
    ['a table', '<table><tbody><tr><td>cell</td></tr></tbody></table>'],
    ['plain text', 'just words'],
  ])('leaves %s intact', (_label, input) => {
    expect(stripResourceLoadingHtml(input)).toBe(input);
  });

  // A SPLICED tag: removing the inner `<img>` leaves `g src="…">` behind as text. That residue
  // is inert -- it cannot reopen a tag -- but copying it verbatim showed raw attribute markup in
  // the preview, so text nodes are escaped rather than passed through.
  it.each([
    ['a spliced img', '<im<img>g src="https://evil.test/x">t'],
    ['a spliced script', '<scr<script>ipt>evil()</script>t'],
    ['a > inside an attribute value', '<img src="a>b" onerror=x>t'],
  ])('leaves no live markup from %s', (_label, input) => {
    const out = stripResourceLoadingHtml(input);
    expect(out).not.toMatch(/<(img|image|script|iframe)\b/i);
    // No `<` survives, so whatever residue remains is a TEXT node and cannot fetch. The URL
    // may still appear as visible text -- that is the parser reading malformed input as text
    // rather than inventing a tag, which is the correct reading.
    expect(out).not.toMatch(/</);
  });

  // A raw `<` in ordinary copy is NOT a tag opener. Treating it as one consumed everything to
  // the next `>`, so `<p>5 < 10 and more</p>` came out as `<p>5 ` -- silent data loss on
  // perfectly valid email copy, which is worse than the fetch this function exists to stop.
  it.each([
    ['a less-than in copy', '<p>5 < 10 and more</p>', '<p>5 &lt; 10 and more</p>'],
    ['a less-than before more markup', '<p>price < $5</p><p>keep</p>', '<p>price &lt; $5</p><p>keep</p>'],
    ['a lone less-than', 'a < b', 'a &lt; b'],
  ])('preserves %s', (_label, input, want) => {
    expect(stripResourceLoadingHtml(input)).toBe(want);
  });

  // Text nodes are decoded before re-escaping, for the same reason attribute values are: the
  // source is already html-escaped, so escaping again showed the reader a literal `&amp;`.
  // Fixed for attributes first and missed here, one line away.
  it.each([
    ['an ampersand entity', '<p>Tom &amp; Jerry</p>', '<p>Tom &amp; Jerry</p>'],
    ['an escaped less-than', '<p>5 &lt; 10</p>', '<p>5 &lt; 10</p>'],
  ])('round-trips %s in text', (_label, input, want) => {
    expect(stripResourceLoadingHtml(input)).toBe(want);
  });

  it('does not double-escape an attribute value', () => {
    // The source value is already html-escaped, so re-escaping turned `a&b` into `a&amp;amp;b`
    // in the rendered link.
    expect(stripResourceLoadingHtml('<a href="https://x.test/a&amp;b">t</a>')).toBe('<a href="https://x.test/a&amp;b">t</a>');
  });

  it('keeps the TEXT of a disallowed tag, but drops code content', () => {
    expect(stripResourceLoadingHtml('<marquee>keep this</marquee>')).toBe('keep this');
    expect(stripResourceLoadingHtml('<p>a</p><script>evil()</script><p>b</p>')).toBe('<p>a</p><p>b</p>');
  });

  // An href may only name an http(s) destination or a relative path. A RELATIVE href is kept
  // deliberately: it cannot reach an external host, so dropping it would lose a working link
  // for no safety gain -- the earlier hand-rolled version dropped it, which was over-strict.
  it.each([
    ['a javascript: url', '<a href="javascript:evil()">t</a>', '<a>t</a>'],
    ['a data: url', '<a href="data:text/html,x">t</a>', '<a>t</a>'],
    ['a protocol-relative url', '<a href="//evil.test/x">t</a>', '<a>t</a>'],
  ])('drops %s', (_label, input, want) => {
    expect(stripResourceLoadingHtml(input)).toBe(want);
  });

  it.each([
    ['an https url', '<a href="https://x.test/r">t</a>'],
    ['a relative path', '<a href="/relative">t</a>'],
  ])('keeps %s', (_label, input) => {
    expect(stripResourceLoadingHtml(input)).toBe(input);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty', ''],
  ])('returns empty for %s', (_label, input) => {
    expect(stripResourceLoadingHtml(input)).toBe('');
  });
});

/**
 * The invisible-character filter was inverted to a Unicode CATEGORY test to stop a denylist of
 * named code points being outrun round after round. That inversion initially over-reached: it
 * deleted all of `\p{Z}` except U+0020, so NBSP and U+3000 -- which are VISIBLE word breaks, not
 * invisible characters -- were removed outright. `山田　太郎` became `山田太郎` and a scraped
 * `Linux&nbsp;Foundation` became `LinuxFoundation`.
 *
 * The two categories answer different questions and now get different treatment: `\p{C}` (format,
 * control, surrogate, private-use) carries no width and is DELETED; `\p{Z}` is a real word break
 * and is NORMALIZED to U+0020 -- which keeps the break while removing the spoofing value of a
 * separator that renders as a space but compares unequal.
 */
describe('sanitizeDisplayText — separators are word breaks, not invisibles', () => {
  it.each([
    ['NBSP', ' ', 'Linux Foundation'],
    ['ideographic space', '　', '山田 太郎'],
    ['narrow NBSP', ' ', '12 000'],
    ['en space', ' ', 'a b'],
    ['thin space', ' ', 'a b'],
  ])('keeps the word break for %s', (_label, separator, expected) => {
    const [left, right] = expected.split(' ');

    expect(sanitizeDisplayText(`${left}${separator}${right}`)).toBe(expected);
  });

  it('normalises separators to a plain space rather than preserving them', () => {
    // An NBSP renders identically to a space but compares unequal, which is the display spoof this
    // function exists to stop -- so the break survives, the ambiguity does not.
    const result = sanitizeDisplayText('Linux Foundation');

    expect(result).not.toContain(' ');
    expect(result).toBe('Linux Foundation');
  });

  it.each([
    ['zero-width space', '​'],
    ['soft hyphen', '­'],
    ['Mongolian vowel separator', '᠎'],
    ['word joiner', '⁠'],
  ])('still deletes %s, which has no width', (_label, invisible) => {
    expect(sanitizeDisplayText(`Foun${invisible}dation`)).toBe('Foundation');
  });

  it('still reports a separator-only value as empty', () => {
    // `hasVisibleText` asks a different question from the filter: a value of nothing but
    // separators renders blank, so it must not pass the floor even though the separators survive.
    expect(sanitizeDisplayText(' 　 ')).toBe('');
  });
});

/**
 * The category test (`\p{C}`/`\p{Z}`) was the fix for a denylist that kept being outrun, but it
 * had a gap of its own: invisible code points OUTSIDE those two categories. HANGUL FILLER is
 * category Lo (a Letter), and VARIATION SELECTOR-16 and COMBINING GRAPHEME JOINER are Mn (Mark) --
 * all three render nothing and all three passed as "visible".
 *
 * The fix is another PROPERTY rather than another list: `Default_Ignorable_Code_Point` is the
 * Unicode property that means exactly "renders nothing", so a default-ignorable added in a future
 * Unicode version needs no change here.
 */
describe('hasVisibleText — invisible code points outside C and Z', () => {
  it.each([
    ['HANGUL FILLER (category Lo)', '\u3164'],
    ['VARIATION SELECTOR-16 (Mn)', '\uFE0F'],
    ['COMBINING GRAPHEME JOINER (Mn)', '\u034F'],
    ['MONGOLIAN FREE VARIATION SELECTOR ONE (Mn)', '\u180B'],
  ])('reports %s as not visible', (_label, invisible) => {
    expect(hasVisibleText(invisible)).toBe(false);
  });

  it.each([
    ['Devanagari with conjuncts', 'नमस्ते'],
    ['Arabic with harakat', 'مُحَمَّد'],
    ['Thai with vowel signs', 'กำ'],
    ['a decomposed accented letter', 'e\u0301'],
    ['BRAILLE PATTERN BLANK, which is a real glyph', '\u2800'],
    ['a lone combining mark, which renders as a dotted circle', '\u0301'],
  ])('still reports %s as visible', (_label, visible) => {
    // Why `\p{M}` must NOT be added to the exclusion: marks carry meaning in these scripts, and
    // a lone mark still puts a glyph on screen.
    expect(hasVisibleText(visible)).toBe(true);
  });
});

/**
 * An `<a href>` in model-written copy is a PROMISE OF A DESTINATION, and campaign-service's
 * api-catalog says of `/email-copy` that its "every href must be the brief's url" prompt is
 * "a prompt instruction, NOT an enforced guarantee ... a caller needing certainty must check the
 * returned body itself."
 *
 * The link is dropped; the TEXT is kept. That matches what the assembly layer already does with
 * a button that has no usable url -- the words are the content, the link is the claim.
 */
describe('stripResourceLoadingHtml — anchor destinations', () => {
  const BRIEF = ['https://events.linuxfoundation.org/kubecon'];

  it('drops an href pointing at a host nobody vouched for, keeping its text', () => {
    const html = '<p>Hi <a href="https://evil.example/phish">Register</a></p>';

    expect(stripResourceLoadingHtml(html, BRIEF)).toBe('<p>Hi <a>Register</a></p>');
  });

  it('keeps an href pointing at a vouched-for host', () => {
    const html = '<p><a href="https://events.linuxfoundation.org/kubecon/register">Register</a></p>';

    expect(stripResourceLoadingHtml(html, BRIEF)).toContain('href="https://events.linuxfoundation.org/kubecon/register"');
  });

  it('keeps a subdomain of a vouched-for host', () => {
    // A brief pointing at `events.linuxfoundation.org` vouches for `cfp.events…` too.
    const html = '<p><a href="https://cfp.events.linuxfoundation.org/submit">Submit</a></p>';

    expect(stripResourceLoadingHtml(html, BRIEF)).toContain('href="https://cfp.events.linuxfoundation.org/submit"');
  });

  it.each([
    ['a suffix that is not a subdomain', 'https://evilevents.linuxfoundation.org/x'],
    ['the vouched host as a prefix of another', 'https://events.linuxfoundation.org.evil.test/x'],
  ])('refuses %s', (_label, href) => {
    // The dot in `.${allowed}` is what separates a subdomain from a lookalike; without it both
    // of these match by bare suffix.
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, BRIEF)).toBe('<p><a>x</a></p>');
  });

  it('treats an EMPTY destination list as vouching for nothing', () => {
    // Not the same as `undefined`. The stages that withhold a button (CFP Launch, Post-Event,
    // Final Countdown) arrive with an empty list, and they are the ones a model is most likely
    // to invent an address for.
    const html = '<p><a href="https://events.linuxfoundation.org/kubecon">Register</a></p>';

    expect(stripResourceLoadingHtml(html, [])).toBe('<p><a>Register</a></p>');
  });

  it('keeps every http(s) anchor when no list is supplied', () => {
    // `undefined` is "no opinion" -- the behaviour for callers with no destination to vouch
    // against, such as the operator-typed variant B body.
    const html = '<p><a href="https://sponsor.example/blog">the post</a></p>';

    expect(stripResourceLoadingHtml(html, undefined)).toContain('href="https://sponsor.example/blog"');
  });

  it('does not widen the allow-list from an unparseable destination', () => {
    // An unparseable destination is not evidence that a host is safe. Contributing nothing is
    // what stops a malformed brief url becoming "allow everything".
    const html = '<p><a href="https://evil.example/p">x</a></p>';

    expect(stripResourceLoadingHtml(html, ['not a url', 'javascript:alert(1)'])).toBe('<p><a>x</a></p>');
  });

  it('is idempotent, so a second pass at the request boundary changes nothing', () => {
    const html = '<p>Go <a href="https://events.linuxfoundation.org/kubecon">here</a> not <a href="https://evil.example/p">there</a></p>';
    const once = stripResourceLoadingHtml(html, BRIEF);

    expect(stripResourceLoadingHtml(once, BRIEF)).toBe(once);
  });

  it('emits the CANONICAL href, not the raw one', () => {
    // WHATWG normalises a backslash to a slash, so this is `events.linuxfoundation.org` with
    // `/@evil.example/` as its path -- a safe host in a shape that reads as a hostile one.
    // Shipping the form that was judged means the mail client sees what this function approved.
    const html = String.raw`<p><a href="https://events.linuxfoundation.org\@evil.example/">x</a></p>`;

    expect(stripResourceLoadingHtml(html, BRIEF)).toBe('<p><a href="https://events.linuxfoundation.org/@evil.example/">x</a></p>');
  });

  it.each([
    ['userinfo naming the vouched host', 'https://events.linuxfoundation.org@evil.example/p'],
    ['userinfo with a password', 'https://events.linuxfoundation.org:x@evil.example/p'],
    ['the vouched host in the PATH', 'https://evil.example/events.linuxfoundation.org'],
    ['a protocol-relative url', '//events.linuxfoundation.org/x'],
  ])('refuses %s', (_label, href) => {
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, BRIEF)).toBe('<p><a>x</a></p>');
  });

  it('keeps a vouched host regardless of case', () => {
    // DNS is case-insensitive, so the host matches and the canonical form is lower-cased.
    const html = '<p><a href="https://EVENTS.LINUXFOUNDATION.ORG/x">x</a></p>';

    expect(stripResourceLoadingHtml(html, BRIEF)).toContain('href="https://events.linuxfoundation.org/x"');
  });

  it('drops a link on a vouched host that names a NON-DEFAULT port', () => {
    // A matching host is not sufficient: `canonicalHttpUrl` refuses any port other than 80/443,
    // the same list `fetchSafeUrl` enforces, because campaign-service fetches hero and sponsor
    // assets server-side. The shared rule is the PORT -- scheme still differs by design.
    const html = '<p><a href="https://events.linuxfoundation.org:8443/x">x</a></p>';

    expect(stripResourceLoadingHtml(html, BRIEF)).toBe('<p><a>x</a></p>');
  });

  it.each([
    ['a root-relative path', '/register', 'https://events.linuxfoundation.org/register'],
    ['a document-relative path', 'register.html', 'https://events.linuxfoundation.org/register.html'],
    ['a fragment', '#agenda', 'https://events.linuxfoundation.org/kubecon#agenda'],
    ['a parent-relative path', '../x', 'https://events.linuxfoundation.org/x'],
    ['a query-only href', '?a=b', 'https://events.linuxfoundation.org/kubecon?a=b'],
  ])('resolves %s against the vouched destination', (_label, href, expected) => {
    // Forwarding a relative href unchanged was wrong for this sink: the body lands in an EMAIL,
    // so `/register` resolves against the mail client's document rather than the event site and
    // arrives as a link to nowhere. Resolving beats dropping -- the reader gets a working link --
    // and the result is judged by the SAME allow-list, so nothing skips the check.
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, BRIEF)).toBe(`<p><a href="${expected}">x</a></p>`);
  });

  it('agrees with itself across layers, whatever the model returns', () => {
    // The three call sites filter the SAME body in sequence: the service against the model's own
    // button url, then the client and controller against `emailCtaDestination()` -- which is ''
    // unless the model's url equals the brief's. What must hold is that the operator's preview
    // and the staged draft are identical, for every shape the model can return.
    const brief = 'https://events.linuxfoundation.org/kubecon';
    const body = `<p>Go <a href="${brief}/register">A</a> and <a href="https://evil.example/p">B</a></p>`;

    for (const modelUrl of [brief, 'https://evil.example/cfp', '']) {
      const fromService = stripResourceLoadingHtml(body, modelUrl === '' ? [] : [modelUrl]);
      // `emailCtaDestination` keeps the model's url ONLY when it matches the brief.
      const validated = modelUrl === brief ? [modelUrl] : [];
      const preview = stripResourceLoadingHtml(fromService, validated);
      const staged = stripResourceLoadingHtml(fromService, validated);

      expect(preview).toBe(staged);
      // And an invented destination never survives to the draft, however it entered.
      expect(staged).not.toContain('evil.example');
    }
  });

  it('drops a relative href when NOTHING is vouched for', () => {
    // An empty list is "vouched for nothing", and that has to mean every link -- a relative one
    // has no base to resolve against either. Keeping them contradicted the stated policy.
    expect(stripResourceLoadingHtml('<p><a href="/register">x</a></p>', [])).toBe('<p><a>x</a></p>');
  });

  it('leaves a relative href alone when no list is supplied', () => {
    // `undefined` is still "no opinion" -- the legacy behaviour for callers with no destination.
    expect(stripResourceLoadingHtml('<p><a href="/register">x</a></p>', undefined)).toContain('href="/register"');
  });

  it.each([
    ['a leading space', ' //evil.example/x'],
    ['a leading tab', '\t//evil.example/x'],
    ['a leading newline', '\n//evil.example/x'],
    ['a slash-backslash pair', '/\\evil.example/path'],
    ['a double backslash', '\\\\evil.example/path'],
    ['a backslash-slash pair', '\\/evil.example/x'],
  ])('refuses %s, which resolves to a host', (_label, href) => {
    // WHATWG strips leading C0/space and normalises `\` to `/`, so each of these resolves to the
    // host `evil.example` and must not be treated as a relative path.
    //
    // NOTE ON WHAT THIS PINS: two independent layers refuse these -- `hasScheme` normalises
    // before deciding, and sanitize-html's `allowProtocolRelative: false` refuses them anyway.
    // This test therefore pins the OUTCOME, not which layer produced it: it still passes if
    // `hasScheme` stops normalising. That is stated rather than hidden, because a test whose name
    // implies more than it checks is worse than no test. `hasScheme` is module-private, and
    // exporting it purely to test it would widen the module's surface for no caller.
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, BRIEF)).toBe('<p><a>x</a></p>');
  });

  it.each([
    ['a tab inside the scheme', 'ht\ttps://evil.example/p'],
    ['a newline inside the scheme', 'ht\ntps://evil.example/p'],
    ['a carriage return inside the scheme', 'ht\rtps://evil.example/p'],
    ['a tab before the colon', 'https\t://evil.example/p'],
    ['a tab after the colon', 'https:\t//evil.example/p'],
    ['a slash, tab, then backslash', '/\t\\evil.example/p'],
    ['a tab between the slashes', '/\t/evil.example/p'],
    ['a leading C0 control', '\x01//evil.example/p'],
  ])('refuses %s', (_label, href) => {
    // WHATWG removes tab, LF and CR from ANYWHERE in a url before parsing, so each of these is
    // `evil.example` to a browser while a regex anchored on `^https?:` sees a relative path.
    //
    // WHAT THIS PINS, precisely. Removing the interior tab/LF/CR strip or the backslash fold
    // leaves the suite green, because `canonicalHttpUrl` calls `new URL()` and WHATWG does both
    // itself -- `canonicalHttpUrl('ht<TAB>tps://evil.example/p')` returns
    // `https://evil.example/p`, which the HOST allow-list then refuses. Those two steps are
    // redundant defence, not the only line.
    //
    // The parts that DO bind are the Unicode-whitespace end-strip and judging on the normalized
    // string rather than the raw one: reverting either fails six cases each.
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, BRIEF)).toBe('<p><a>x</a></p>');
  });

  it.each([
    ['a non-breaking space', '\u00A0https://evil.example/p'],
    ['an ideographic space', '\u3000https://evil.example/p'],
    ['an en space', '\u2002https://evil.example/p'],
    ['a line separator', '\u2028https://evil.example/p'],
    ['a byte-order mark', '\uFEFFhttps://evil.example/p'],
    ['a non-breaking space before //', '\u00A0//evil.example/p'],
  ])('refuses a url prefixed with %s', (_label, href) => {
    // Narrowing the end-strip to C0/space to catch interior tabs opened this: NBSP, U+3000 and
    // U+2028 survived, the value read as relative, and a later `trim()` -- canonicalHttpUrl runs
    // one -- turned it back into a live destination. Both classes are stripped at both ends.
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, BRIEF)).toBe('<p><a>x</a></p>');
  });

  it('refuses every ignorable-character spelling a browser reads as a host', () => {
    // ENUMERATED, not sampled. Three consecutive review rounds each named one spelling
    // (protocol-relative, then interior tab, then NBSP prefix) and each fix opened the next,
    // because each closed the example instead of the class. This asserts the whole cross
    // product: every character WHATWG ignores or a trim() removes, at every position that could
    // change how the host is read.
    const ignorable = [
      0x00, 0x01, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1f, 0x20, 0xa0, 0x1680, 0x2000, 0x2002, 0x2003, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
    ].map((cp) => String.fromCodePoint(cp));
    const shapes = (c: string): string[] => [
      `${c}https://evil.example/p`,
      `ht${c}tps://evil.example/p`,
      `https${c}://evil.example/p`,
      `https:${c}//evil.example/p`,
      `/${c}/evil.example/p`,
      `/${c}\\evil.example/p`,
      `${c}//evil.example/p`,
    ];

    const leaked = ignorable
      .flatMap(shapes)
      // Only a spelling a BROWSER resolves to the hostile host is a leak; the rest are
      // unparseable and refused for a different reason.
      .filter((href) => {
        try {
          return new URL(href, 'https://events.linuxfoundation.org/').hostname === 'evil.example';
        } catch {
          return false;
        }
      })
      .filter((href) => stripResourceLoadingHtml(`<a href="${href}">x</a>`, BRIEF).includes('href'));

    expect(leaked).toEqual([]);
  });

  it('judges a long interior whitespace run in linear time', () => {
    // Guards the trailing-whitespace trim in `normalizeHrefForJudgement` against a regression to
    // an end-anchored regex: the run must survive the leading strip and not reach the end.
    const href = `a${' '.repeat(1_000_000)}b`;
    const started = performance.now();
    stripResourceLoadingHtml(`<a href="${href}">x</a>`, BRIEF);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('keeps a legitimate url whose PATH contains a space', () => {
    // The normalisation must not become an over-denial: stripping control characters is about
    // how the host is read, and an ordinary path is untouched.
    expect(stripResourceLoadingHtml('<p><a href="https://events.linuxfoundation.org/a b">x</a></p>', BRIEF)).toContain(
      'href="https://events.linuxfoundation.org/a%20b"'
    );
  });

  it('refuses a raw javascript: href inside the hook, not only via allowedSchemes', () => {
    // `transformTags` runs BEFORE sanitize-html's scheme check, so the hook sees raw hrefs. This
    // pins that `allowedDestinationHref` refuses the scheme itself -- the property the code
    // actually relies on, rather than the ordering an earlier comment wrongly claimed.
    expect(stripResourceLoadingHtml('<p><a href="javascript:alert(1)">x</a></p>', [])).toBe('<p><a>x</a></p>');
  });

  it('still refuses a non-http scheme even on a vouched-for host', () => {
    expect(stripResourceLoadingHtml('<p><a href="javascript:alert(1)">x</a></p>', BRIEF)).toBe('<p><a>x</a></p>');
  });
});

/**
 * The gate at THREE layers -- the controller, the service and the UI -- and until now it had no
 * direct coverage: the spec tested `hasVisibleText` and `stripHtml` separately, which is not the
 * same as testing their composition. The composition is the point: strip the markup FIRST, or
 * the tag names themselves count as visible characters.
 */
describe('hasVisibleHtmlText', () => {
  it.each([
    ['an empty paragraph', '<p></p>'],
    ['a lone break', '<p><br></p>'],
    ['zero-width spaces', '<p>\u200B\u200B</p>'],
    ['a soft hyphen', '<p>\u00AD</p>'],
    ['a Hangul filler', '<p>\u3164</p>'],
    ['nested empty elements', '<div><p><span></span></p></div>'],
    ['whitespace only', '   '],
    ['the empty string', ''],
  ])('reports %s as having no visible text', (_label, html) => {
    expect(hasVisibleHtmlText(html)).toBe(false);
  });

  it.each([
    ['ordinary copy', '<p>Join us</p>'],
    ['text inside nesting', '<div><p><strong>Register</strong></p></div>'],
    ['a CJK name', '<p>\u5C71\u7530</p>'],
    ['an NBSP between words', '<p>Linux\u00A0Foundation</p>'],
  ])('reports %s as having visible text', (_label, html) => {
    expect(hasVisibleHtmlText(html)).toBe(true);
  });

  it('strips markup BEFORE asking, so tag names never count as content', () => {
    // The composition is what this predicate adds over `hasVisibleText`. Asking the raw string
    // would see `p`, `span` and `div` and call an empty document non-empty.
    expect(hasVisibleText('<p><span></span></p>')).toBe(true);
    expect(hasVisibleHtmlText('<p><span></span></p>')).toBe(false);
  });

  it('treats markup that renders without TEXT as empty', () => {
    // An image-only body has no words. Callers that want to accept one check for it separately;
    // this predicate answers "is there anything to read".
    expect(hasVisibleHtmlText('<p><img src="https://cdn.example.com/x.png"></p>')).toBe(false);
  });
});

describe('stripResourceLoadingHtml — inline styles (#3306)', () => {
  it('keeps the safe typography, colour, spacing, border and width declarations', () => {
    const html =
      '<p style="color: #0f172a; background-color: #ffffff; font-family: Arial, sans-serif; font-size: 16px; font-weight: 700; ' +
      'line-height: 1.5; text-align: center; text-decoration: underline; padding: 8px 12px; margin: 0 0 16px; ' +
      'border: 1px solid #e2e8f0; border-radius: 4px; width: 100%; max-width: 600px">Hello</p>';

    const out = stripResourceLoadingHtml(html);

    for (const declaration of [
      'color:#0f172a',
      'background-color:#ffffff',
      'font-family:Arial, sans-serif',
      'font-size:16px',
      'font-weight:700',
      'line-height:1.5',
      'text-align:center',
      'text-decoration:underline',
      'padding:8px 12px',
      'margin:0 0 16px',
      'border:1px solid #e2e8f0',
      'border-radius:4px',
      'width:100%',
      'max-width:600px',
    ]) {
      expect(out, `${declaration} was stripped`).toContain(declaration);
    }
    expect(out).toContain('Hello');
  });

  it.each([
    ['a url() value', '<p style="background-color: url(https://evil.test/x)">t</p>', 'evil.test'],
    ['an expression() value', '<p style="color: expression(alert(1))">t</p>', 'expression'],
    ['the position property', '<p style="position: absolute">t</p>', 'position'],
    ['position smuggled in a value', '<p style="font: position fixed">t</p>', 'position'],
    ['a behavior declaration', '<p style="behavior: url(x.htc)">t</p>', 'behavior'],
    ['an @import', '<p style="@import url(https://evil.test/x.css)">t</p>', 'import'],
    ['a javascript: value', '<p style="color: javascript:alert(1)">t</p>', 'javascript'],
    ['a property outside the allow-list', '<p style="background-image: linear-gradient(red, blue)">t</p>', 'background-image'],
  ])('strips %s, keeping the text', (_label, html, gone) => {
    const out = stripResourceLoadingHtml(html);

    expect(out).not.toContain(gone);
    // Nothing safe was left in it, so the attribute goes whole.
    expect(out).not.toMatch(/style\s*=/i);
    expect(out).toContain('t');
  });

  it('drops only the dangerous declaration from a mixed style', () => {
    const out = stripResourceLoadingHtml('<span style="color: red; position: absolute; padding: 4px; behavior: url(x.htc)">s</span>');

    expect(out).toBe('<span style="color:red;padding:4px">s</span>');
  });
});

describe('emailLinkDestinations — event-page links (#3306)', () => {
  const CTA = 'https://events.linuxfoundation.org/kubecon/register';

  it('vouches for an extracted link on the call-to-action host, so its href survives the sanitizer', () => {
    const destinations = emailLinkDestinations(CTA, ['https://events.linuxfoundation.org/kubecon/cfp']);
    const html = '<p><a href="https://events.linuxfoundation.org/kubecon/cfp">Submit a talk</a></p>';

    expect(destinations).toEqual([CTA, 'https://events.linuxfoundation.org/kubecon/cfp']);
    expect(stripResourceLoadingHtml(html, destinations)).toContain('href="https://events.linuxfoundation.org/kubecon/cfp"');
  });

  it('vouches for an extracted link on an LF-owned domain even when the event site is elsewhere', () => {
    const destinations = emailLinkDestinations('https://kubecon.example/register', ['https://training.linuxfoundation.org/agenda']);

    expect(destinations).toContain('https://training.linuxfoundation.org/agenda');
  });

  it('strips an injected off-host link, keeping its text', () => {
    const destinations = emailLinkDestinations(CTA, ['https://evil.example/cfp']);
    const html = '<p><a href="https://evil.example/cfp">Submit a talk</a></p>';

    expect(destinations).toEqual([CTA]);
    expect(stripResourceLoadingHtml(html, destinations)).toBe('<p><a>Submit a talk</a></p>');
  });

  it.each([
    ['a javascript: url', 'javascript:alert(1)'],
    ['a data: url', 'data:text/html,<script>alert(1)</script>'],
  ])('refuses %s as a destination, and the sanitizer strips it from the body', (_label, href) => {
    const destinations = emailLinkDestinations(CTA, [href]);

    expect(destinations).toEqual([CTA]);
    expect(stripResourceLoadingHtml(`<p><a href="${href}">x</a></p>`, destinations)).toBe('<p><a>x</a></p>');
  });

  it('with no call-to-action vouches only for LF-owned links', () => {
    expect(emailLinkDestinations('', ['https://kubecon.example/cfp', 'https://events.linuxfoundation.org/x/cfp'])).toEqual([
      'https://events.linuxfoundation.org/x/cfp',
    ]);
  });
});

describe('stripResourceLoadingHtml — review round (#3306)', () => {
  it('resolves no relative href when there is no call-to-action, even with LF links vouched for', () => {
    const destinations = emailLinkDestinations('', ['https://events.linuxfoundation.org/x/cfp']);

    expect(stripResourceLoadingHtml('<p><a href="/register">Register</a></p>', destinations, '')).toBe('<p><a>Register</a></p>');
  });

  it('resolves a relative href against the call-to-action, never against a secondary link', () => {
    const destinations = emailLinkDestinations('https://kubecon.example/eu/register', ['https://training.linuxfoundation.org/venue']);

    const out = stripResourceLoadingHtml('<p><a href="/eu/agenda">Agenda</a></p>', destinations, 'https://kubecon.example/eu/register');

    expect(out).toContain('href="https://kubecon.example/eu/agenda"');
  });

  it('keeps a non-negative margin and drops a negative one or a calc()', () => {
    expect(stripResourceLoadingHtml('<p style="margin: 0 0 16px">t</p>')).toBe('<p style="margin:0 0 16px">t</p>');
    expect(stripResourceLoadingHtml('<p style="margin-top: -2000px">t</p>')).toBe('<p>t</p>');
    expect(stripResourceLoadingHtml('<p style="margin: calc(0px - 100vh) 0">t</p>')).toBe('<p>t</p>');
  });

  it.each([
    ['behavior in a value', 'font-family: behavior'],
    ['@import in a value', "font-family: 'Arial' @import"],
    ['a CSS-escaped url(', 'color: u\\72 l(https://evil.test/x)'],
    ['image-set(', "color: image-set('https://evil.test/a.png' 1x)"],
    ['image(', "color: image('https://evil.test/a.png')"],
  ])('drops a declaration whose value carries %s', (_label, declaration) => {
    expect(stripResourceLoadingHtml(`<p style="${declaration}">t</p>`)).toBe('<p>t</p>');
  });
});

describe('stripResourceLoadingHtml — review round 2 (#3306)', () => {
  it.each([
    ['min()', 'margin-top: min(0px, 0px - (100vh))'],
    ['max()', 'margin-top: max(-100vh, -2000px)'],
    ['clamp()', 'margin: clamp(-2000px, -50vh, 0px) 0'],
  ])('drops a margin computed by %s, which can be negative', (_label, declaration) => {
    expect(stripResourceLoadingHtml(`<p style="${declaration}">t</p>`)).toBe('<p>t</p>');
  });

  it("drops a refused link's styling with its href, so it does not look clickable", () => {
    const html = '<p><a href="https://evil.example/cfp" style="color: #0094ff; font-weight: 700; text-decoration: underline">Submit a talk</a></p>';

    expect(stripResourceLoadingHtml(html, ['https://events.linuxfoundation.org/kubecon'])).toBe('<p><a>Submit a talk</a></p>');
  });

  it("keeps a vouched link's styling", () => {
    const html = '<p><a href="https://events.linuxfoundation.org/kubecon/cfp" style="color: #0094ff">Submit a talk</a></p>';

    expect(stripResourceLoadingHtml(html, ['https://events.linuxfoundation.org/kubecon'])).toContain('style="color:#0094ff"');
  });
});

describe('htmlTextExcerpt', () => {
  it('returns the text of the document, dropping style and script contents', () => {
    const html = '<html><head><title>T</title><style>p{color:red}</style></head><body><h1>Hello</h1><p>World &amp; more</p><script>x()</script></body></html>';

    expect(htmlTextExcerpt(html, 100)).toBe('Hello World & more');
  });

  it('cuts a long text at a word boundary with an ellipsis', () => {
    const excerpt = htmlTextExcerpt(`<p>${'word '.repeat(50)}</p>`, 23);

    expect(excerpt).toBe('word word word word…');
    expect(excerpt.length).toBeLessThanOrEqual(23);
  });

  it('returns an empty string for empty input', () => {
    expect(htmlTextExcerpt(null, 10)).toBe('');
    expect(htmlTextExcerpt('<p>x</p>', 0)).toBe('');
  });
});

describe('firstHtmlImageUrl', () => {
  it('returns the first public https image', () => {
    const html = '<img src="http://cdn.example.com/a.png"><img src="https://cdn.example.com/b.png"><img src="https://cdn.example.com/c.png">';

    expect(firstHtmlImageUrl(html)).toBe('https://cdn.example.com/b.png');
  });

  it('skips tracking pixels and non-http sources', () => {
    const html =
      '<img src="https://t.example.com/p.gif" width="1" height="1"><img src="data:image/png;base64,AAA"><img src="https://cdn.example.com/hero.png">';

    expect(firstHtmlImageUrl(html)).toBe('https://cdn.example.com/hero.png');
  });

  it('returns null when there is no image', () => {
    expect(firstHtmlImageUrl('<p>No images</p>')).toBeNull();
    expect(firstHtmlImageUrl(undefined)).toBeNull();
  });
});
