// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  capCodePointEdit,
  codePointLength,
  foldForSearch,
  formatTag,
  isMailingListId,
  joinAsSentenceList,
  nameSearchKeys,
  sanitizePlainText,
  slugify,
  splitIntoParagraphs,
  stripDiacritics,
  stripMarkdown,
  truncateToUtf16Units,
  utf8ByteLength,
} from './string.utils';

describe('stripDiacritics', () => {
  it('folds precomposed and decomposed accents to the base letter', () => {
    expect(stripDiacritics('München')).toBe('Munchen');
    expect(stripDiacritics('Jose\u0301')).toBe('Jose');
  });

  it('leaves case and unaccented text untouched', () => {
    expect(stripDiacritics('ZOË Smith')).toBe('ZOE Smith');
    expect(stripDiacritics('plain text')).toBe('plain text');
  });
});

describe('foldForSearch', () => {
  it('maps a CJK compatibility ideograph to its unified form', () => {
    expect(foldForSearch('王小\uF92E')).toBe(foldForSearch('王小冷'));
    expect(foldForSearch('王小\uF92E')).toBe('王小冷');
  });

  it('removes plain, ideographic, no-break and zero-width spaces', () => {
    expect(foldForSearch('王小 冷')).toBe('王小冷');
    expect(foldForSearch('王小\u3000冷')).toBe('王小冷');
    expect(foldForSearch('王小\u00A0冷')).toBe('王小冷');
    expect(foldForSearch('王小\u200B冷')).toBe('王小冷');
  });

  it('drops accents and lowercases', () => {
    expect(foldForSearch('José Ramírez')).toBe('joseramirez');
  });

  it('maps full-width letters to ASCII', () => {
    expect(foldForSearch('ＪＯＳＥ')).toBe('jose');
  });

  it('folds null and undefined to an empty string', () => {
    expect(foldForSearch(null)).toBe('');
    expect(foldForSearch(undefined)).toBe('');
  });
});

describe('nameSearchKeys', () => {
  it('matches a two-part CJK name in either order', () => {
    expect(nameSearchKeys('明华 李', null, null)).toEqual(['明华李', '李明华']);
  });

  it('matches a two-part Latin name in either order', () => {
    expect(nameSearchKeys('Ada Lovelace', 'Ada', 'Lovelace')).toEqual(['adalovelace', 'lovelaceada']);
  });

  it('gives one key per rotation of a three-part name, folded', () => {
    expect(nameSearchKeys('Juan Carlos Pérez', null, null)).toEqual(['juancarlosperez', 'carlosperezjuan', 'perezjuancarlos']);
  });

  it('preserves Greek final sigma in spaced and compact rotations', () => {
    const keys = nameSearchKeys('ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ', null, null);
    for (const parts of [
      ['ΝΙΚΟΣ', 'ΝΙΚΟΛΑΟΣ', 'ΠΑΠΑΣ'],
      ['ΝΙΚΟΛΑΟΣ', 'ΠΑΠΑΣ', 'ΝΙΚΟΣ'],
      ['ΠΑΠΑΣ', 'ΝΙΚΟΣ', 'ΝΙΚΟΛΑΟΣ'],
    ]) {
      for (const separator of [' ', '', '\u3000', '\u200b']) {
        const query = parts.join(separator);
        expect(keys.some((key) => key.includes(foldForSearch(query)))).toBe(true);
      }
    }
  });

  it.each([
    'ΝΙΚΟΣ\u200BΝΙΚΟΛΑΟΣ ΠΑΠΑΣ',
    'ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ\u200BΠΑΠΑΣ',
    'ΝΙΚΟΣ\u200DΝΙΚΟΛΑΟΣ ΠΑΠΑΣ',
    'ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ\u200DΠΑΠΑΣ',
    'ΝΙΚΟΣ\u00ADΝΙΚΟΛΑΟΣ ΠΑΠΑΣ',
    'ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ\u00ADΠΑΠΑΣ',
  ])('preserves an exact Greek display name with mixed separators: %s', (name) => {
    expect(nameSearchKeys(name, null, null)).toContain(foldForSearch(name));
  });

  it('preserves spaced and compact Greek name orders when only the stored parts provide the full name', () => {
    const keys = nameSearchKeys('ΝΙΚΟΣ', ' ΝΙΚΟΣ ', 'ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ');
    for (const query of ['ΝΙΚΟΣ ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ', 'ΝΙΚΟΣΝΙΚΟΛΑΟΣΠΑΠΑΣ', 'ΝΙΚΟΛΑΟΣ ΠΑΠΑΣ ΝΙΚΟΣ', 'ΝΙΚΟΛΑΟΣΠΑΠΑΣΝΙΚΟΣ']) {
      expect(keys.some((key) => key.includes(foldForSearch(query)))).toBe(true);
    }
  });

  it('splits on ideographic and zero-width spaces like foldForSearch removes them', () => {
    expect(nameSearchKeys('明华　李', null, null)).toEqual(['明华李', '李明华']);
    expect(nameSearchKeys('明华​李', null, null)).toEqual(['明华李', '李明华']);
  });

  it('adds both orders of the stored parts for an incomplete display name', () => {
    expect(nameSearchKeys('Mei', 'Mei', 'Chen')).toEqual(['mei', 'chenmei', 'meichen']);
    expect(nameSearchKeys('Chen', 'Mei', 'Chen')).toEqual(['chen', 'chenmei', 'meichen']);
    expect(nameSearchKeys(null, 'Mei', 'Chen')).toEqual(['chenmei', 'meichen']);
    const keys = nameSearchKeys('Mei', 'Mei', 'Chen');
    for (const query of ['Mei Chen', 'meichen', 'Chen Mei', 'chenmei']) {
      expect(keys.some((key) => key.includes(foldForSearch(query)))).toBe(true);
    }
  });

  it('skips the pair when either part is missing', () => {
    expect(nameSearchKeys('Mei', 'Mei', null)).toEqual(['mei']);
    expect(nameSearchKeys('Mei', ' ', 'Chen')).toEqual(['mei']);
  });

  it('returns no keys for a missing or blank name', () => {
    expect(nameSearchKeys(null, null, null)).toEqual([]);
    expect(nameSearchKeys(undefined, undefined, undefined)).toEqual([]);
    expect(nameSearchKeys('  ', null, null)).toEqual([]);
  });

  it('collapses duplicate keys', () => {
    expect(nameSearchKeys('Lee Lee', 'Lee', 'Lee')).toEqual(['leelee']);
  });
});

describe('utf8ByteLength', () => {
  it('counts ASCII as one byte, an accented letter as two, CJK as three and an emoji as four', () => {
    expect(utf8ByteLength('hello')).toBe(5);
    expect(utf8ByteLength('')).toBe(0);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('日')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
  });
});

describe('codePointLength', () => {
  it('counts ASCII the same as String.length', () => {
    expect(codePointLength('hello')).toBe(5);
  });

  it('returns 0 for an empty string', () => {
    expect(codePointLength('')).toBe(0);
  });

  it('counts a non-BMP emoji as one code point (String.length counts two UTF-16 units)', () => {
    expect('😀'.length).toBe(2);
    expect(codePointLength('😀')).toBe(1);
  });

  it('measures a repeated emoji by code point, matching the Go rune cap', () => {
    const bio = '😀'.repeat(2000);
    expect(bio.length).toBe(4000);
    expect(codePointLength(bio)).toBe(2000);
  });

  it('counts BMP characters (including surrogate-free CJK) as one each', () => {
    expect(codePointLength('café')).toBe(4);
    expect(codePointLength('日本語')).toBe(3);
  });
});

// Cases mirror the CLA backend's own TestSanitizePlainText, so a producer change shows up as a
// failure here rather than as an opaque upstream 400.
describe('sanitizePlainText', () => {
  it('returns an empty string for input that is only whitespace and control characters', () => {
    expect(sanitizePlainText('')).toBe('');
    expect(sanitizePlainText(' \r\n \x07\x1b \t ')).toBe('');
  });

  it('normalizes CR and CRLF to LF', () => {
    expect(sanitizePlainText('one\r\ntwo\rthree')).toBe('one\ntwo\nthree');
  });

  it('keeps tabs and newlines', () => {
    expect(sanitizePlainText('keep\ttabs\nand lines')).toBe('keep\ttabs\nand lines');
  });

  it('drops other control characters', () => {
    expect(sanitizePlainText('bell\x07 stripped\x00')).toBe('bell stripped');
  });

  it('trims the result', () => {
    expect(sanitizePlainText('  trimmed \n')).toBe('trimmed');
  });

  it('leaves an emoji intact, so the cap still counts it as one code point', () => {
    expect(sanitizePlainText('hi 😀')).toBe('hi 😀');
  });
});

describe('capCodePointEdit', () => {
  it('returns the value unchanged when within the cap', () => {
    expect(capCodePointEdit('ab', 'abc', 5)).toBe('abc');
  });

  it('clips an over-cap paste into an empty field to exactly max code points', () => {
    expect(capCodePointEdit('', '😀'.repeat(2001), 2000)).toBe('😀'.repeat(2000));
  });

  it('drops the inserted char, not trailing content, when inserting at the start of a full field', () => {
    const full = 'a'.repeat(2000);
    // Insert 'z' at the front → 'z' + 2000 a's; the excess 'z' is rejected, the 2000 a's are kept.
    expect(capCodePointEdit(full, `z${full}`, 2000)).toBe(full);
  });

  it('drops the inserted run in the middle, preserving the head and tail', () => {
    // previous = "aaXbb" style: insert a long run between head and tail of a full value.
    const previous = `${'a'.repeat(1000)}${'b'.repeat(1000)}`;
    const next = `${'a'.repeat(1000)}${'x'.repeat(50)}${'b'.repeat(1000)}`;
    expect(capCodePointEdit(previous, next, 2000)).toBe(previous);
  });

  it('rejects an over-cap append, keeping the existing content', () => {
    const full = '😀'.repeat(2000);
    expect(capCodePointEdit(full, `${full}😀`, 2000)).toBe(full);
  });

  it('counts by code point so the clip lands on a whole emoji, never a lone surrogate', () => {
    const result = capCodePointEdit('', '😀'.repeat(2001), 2000);
    expect(codePointLength(result)).toBe(2000);
    expect(result.endsWith('😀')).toBe(true);
  });

  it('known limitation: a select-all replace whose paste coincidentally shares a trailing code point can displace one boundary code point', () => {
    // Select-all + over-cap paste of different content that ends like the previous value ('.'). The
    // shared '.' is misread as an unchanged suffix, so the result is first-3-of-paste + '.' ("WXY.")
    // rather than the first 4 code points ("WXYZ"). Documented trade-off — see capCodePointEdit's
    // "Known limitation" note; a faithful fix needs the input's real selection range. The cap itself
    // still holds: the result is always exactly `max` code points.
    const result = capCodePointEdit('abc.', 'WXYZ.', 4);
    expect(result).toBe('WXY.');
    expect(codePointLength(result)).toBe(4);
  });
});

describe('slugify', () => {
  it('lowercases and joins words with a single hyphen', () => {
    expect(slugify('Alpha Project')).toBe('alpha-project');
  });

  it('collapses runs of non-alphanumeric characters (including existing hyphens) into one hyphen', () => {
    expect(slugify('Alpha  --  Project!!')).toBe('alpha-project');
  });

  it('trims leading and trailing hyphens produced by leading/trailing punctuation', () => {
    expect(slugify('  Foundation  ')).toBe('foundation');
    expect(slugify('-Other Groups-')).toBe('other-groups');
  });

  it('two labels that differ only in punctuation slugify to the same value (the collision case callers must disambiguate)', () => {
    expect(slugify('Alpha Project')).toBe(slugify('Alpha-Project'));
  });
});

describe('splitIntoParagraphs', () => {
  it('returns a single paragraph when the text has no blank lines', () => {
    expect(splitIntoParagraphs('First line\nsecond line')).toEqual(['First line\nsecond line']);
  });

  it('splits paragraphs on blank lines', () => {
    expect(splitIntoParagraphs('First paragraph.\n\nSecond paragraph.')).toEqual(['First paragraph.', 'Second paragraph.']);
  });

  it('treats lines containing only spaces or tabs as blank', () => {
    expect(splitIntoParagraphs('First.\n \t \nSecond.')).toEqual(['First.', 'Second.']);
  });

  it('collapses three or more consecutive line breaks into a single paragraph split', () => {
    expect(splitIntoParagraphs('First.\n\n\n\nSecond.')).toEqual(['First.', 'Second.']);
  });

  it('handles Windows-style CRLF line endings', () => {
    expect(splitIntoParagraphs('First.\r\n\r\nSecond.')).toEqual(['First.', 'Second.']);
  });

  it('trims each paragraph and drops empty results', () => {
    expect(splitIntoParagraphs('  First.  \n\n   \n\n  Second.  ')).toEqual(['First.', 'Second.']);
  });

  it('returns an empty array for empty or whitespace-only input', () => {
    expect(splitIntoParagraphs('')).toEqual([]);
    expect(splitIntoParagraphs('  \n\n  ')).toEqual([]);
  });
});

describe('formatTag', () => {
  // Moved here with the function itself (#2689) — see string.utils.ts for why it left social-listening.utils.
  it('title-cases tags and special-cases ai', () => {
    expect(formatTag('ai_agents')).toBe('AI Agents');
    expect(formatTag('ai')).toBe('AI');
    expect(formatTag('cloud_native')).toBe('Cloud Native');
    expect(formatTag('')).toBe('');
  });
});

describe('stripMarkdown', () => {
  it('keeps inline and fenced code content, dropping only the backtick markers', () => {
    expect(stripMarkdown('Run `kubectl get pods` first')).toBe('Run kubectl get pods first');
    expect(stripMarkdown('```\nhelm install\n```')).toBe('helm install');
  });

  it('drops images but collapses links to their label', () => {
    expect(stripMarkdown('![alt](https://x.test/img.png) see [docs](https://x.test)')).toBe('see docs');
  });

  it('strips headings only at line start, preserving mid-text # sequences', () => {
    expect(stripMarkdown('# Title\nbody')).toBe('Title\nbody');
    expect(stripMarkdown('C# developer')).toBe('C# developer');
  });
});

describe('truncateToUtf16Units', () => {
  it('returns the value untouched when it is within the cap', () => {
    expect(truncateToUtf16Units('agenda', 10)).toBe('agenda');
    expect(truncateToUtf16Units('agenda', 6)).toBe('agenda');
  });

  it('clips to exactly the cap in UTF-16 units', () => {
    expect(truncateToUtf16Units('abcdef', 3)).toBe('abc');
    expect(truncateToUtf16Units('x'.repeat(2001), 2000)).toHaveLength(2000);
  });

  it('drops a boundary code unit rather than splitting a surrogate pair', () => {
    // '🎉' is a surrogate pair, so a cap of 3 would otherwise land between its two units.
    const value = `ab🎉cd`;
    const truncated = truncateToUtf16Units(value, 3);

    expect(truncated).toBe('ab');
    // The real guard: no lone surrogate survived the cut.
    expect([...truncated]).toHaveLength(2);
  });

  it('keeps a surrogate pair whole when the cut falls after it', () => {
    expect(truncateToUtf16Units('ab🎉cd', 4)).toBe('ab🎉');
  });

  it('returns an empty string for a non-positive cap', () => {
    expect(truncateToUtf16Units('agenda', 0)).toBe('');
    expect(truncateToUtf16Units('agenda', -5)).toBe('');
  });

  it('carries a lone surrogate the caller already had straight through', () => {
    // The contract is that the *cut* never produces an unpaired code unit — not that the result is
    // well-formed UTF-16. A malformed input is returned as given, whether it is inside the cap or
    // away from the boundary of a cut, because this is a length cap and not a sanitiser: the public
    // registration and AI-prompt callers pass untrusted JSON and need the value they were handed.
    expect(truncateToUtf16Units('\ud800', 10)).toBe('\ud800');
    expect(truncateToUtf16Units('\udc00', 10)).toBe('\udc00');
    expect(truncateToUtf16Units('a\udc00bcdef', 4)).toBe('a\udc00bc');
  });

  it('keeps an unpaired high surrogate sitting exactly on the boundary', () => {
    // The case the "wherever it sits" half of the contract turns on, and the one a single-sided check
    // gets wrong: the last kept unit is a high surrogate, so it looks like half a pair, but the unit
    // being cut is a plain 'c'. Nothing was split, so nothing may be dropped — this must keep all
    // three units, not two.
    expect(truncateToUtf16Units('ab\ud800c', 3)).toBe('ab\ud800');
    // Same boundary, and here the next unit really is the low half — so the pair would be split and
    // the high surrogate goes. These two differ only in the unit past the cap, which is why both
    // halves have to be read.
    expect(truncateToUtf16Units('ab\ud800\udc00', 3)).toBe('ab');
    // A trailing high surrogate with nothing after it is inside the cap, so the cut never happens.
    expect(truncateToUtf16Units('ab\ud800', 3)).toBe('ab\ud800');
  });
});

describe('joinAsSentenceList', () => {
  it('returns a single label unchanged', () => {
    expect(joinAsSentenceList(['Email address'])).toBe('Email address');
  });

  it('joins two labels with a bare and', () => {
    expect(joinAsSentenceList(['Meeting ID', 'Email address'])).toBe('Meeting ID and Email address');
  });

  // The case a plain join(' and ') gets wrong — three items chant instead of reading as a list.
  it('commas all but the last label for three or more', () => {
    expect(joinAsSentenceList(['Meeting ID', 'Email address', 'First name'])).toBe('Meeting ID, Email address and First name');
  });

  it('returns an empty string for no labels', () => {
    expect(joinAsSentenceList([])).toBe('');
  });
});

describe('isMailingListId', () => {
  it.each([
    ['a UUID', '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d', true],
    ['a numeric group id', '145863', true],
    ['an empty string', '', false],
    ['a path traversal', '../145863', false],
    ['a signed number', '-145863', false],
    ['a decimal', '145.863', false],
    ['a number with a suffix', '145863abc', false],
    ['a number too long to be an id', '1'.repeat(25), false],
  ])('treats %s as valid: %s', (_label, value, expected) => {
    expect(isMailingListId(value)).toBe(expected);
  });
});
