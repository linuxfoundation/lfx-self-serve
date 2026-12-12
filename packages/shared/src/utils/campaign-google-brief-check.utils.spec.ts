// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  checkDemandGenHeadlines,
  checkGoogleLinesAgainstEventDates,
  fitGoogleDescription,
  fitGoogleDescriptions,
  googleBriefEventFacts,
  googleDisplayLongHeadlineFallbacks,
  googlePerformanceMaxLongHeadlineSource,
  googleEventNameHeadline,
  googleHeadlineNamesEvent,
  googleImageAdHeadlineSource,
  googleShortDescriptionCut,
  hasDateOutsideEvent,
  isPlaceAndDateOnlyHeadline,
  parseGoogleEventDayRange,
} from './campaign-google-brief-check.utils';

describe('googleBriefEventFacts', () => {
  it('reads either record shape and turns anything not a string into an empty string', () => {
    expect(googleBriefEventFacts({ name: 'KubeCon Japan', dates: 1, city: null, country_code: 'JP' })).toEqual({
      name: 'KubeCon Japan',
      dates: '',
      city: '',
      countryCode: 'JP',
    });
    expect(googleBriefEventFacts({ countryCode: 'DE' })).toEqual({ name: '', dates: '', city: '', countryCode: 'DE' });
    expect(googleBriefEventFacts(undefined)).toEqual({ name: '', dates: '', city: '', countryCode: '' });
  });
});

describe('fitGoogleDescriptions (B2, B10, #6794)', () => {
  const whole = 'Meet the maintainers of the projects you run.';
  const sentenceCut = 'Meet the maintainers of the projects you run! Register now for early pricing today';
  const wordCut = 'Two days of GitOps talks and labs with the people who build Argo CD and its tools';
  const other = 'Learn from the people who build Kubernetes.';
  const cut = 'Two days of GitOps talks and labs with the people who build';
  const otherCut = 'Hands-on labs and talks from the maintainers of every graduated CNCF project in one place';
  const fit = (lines: unknown[], minLines = 2): string[] => fitGoogleDescriptions(lines, { maxWidth: 60, minLines });
  it.each<[string, unknown[], string[]]>([
    ['drops a line the fit could only cut mid-sentence', [whole, wordCut, other], [whole, other]],
    ['keeps a line cut back to a whole sentence', [sentenceCut, wordCut, whole], ['Meet the maintainers of the projects you run!', whole]],
    ['keeps the earliest cut line when dropping would go below the minimum', [wordCut, whole, wordCut], [cut, whole]],
    [
      'keeps distinct cut lines the minimum needs, never a repeat',
      [wordCut, wordCut, otherCut],
      [cut, 'Hands-on labs and talks from the maintainers of every'],
    ],
    ['leaves lines that fit alone', [whole, 'Network with experts. Register'], [whole, 'Network with experts. Register']],
    ['drops empty, blank and non-string entries without counting them', ['', ' ', null, 42, wordCut, whole], [cut, whole]],
    ['does not count a repeat toward the minimum', [whole, wordCut, whole.toUpperCase()], [whole, cut, whole.toUpperCase()]],
    [
      'counts a line broken over two lines as a repeat, as the Implement tab folds it',
      ['Register now.', 'Register\nnow.', wordCut],
      ['Register now.', 'Register now.', cut],
    ],
  ])('%s', (_name, lines, expected) => {
    expect(fit(lines)).toEqual(expected);
  });

  describe('with the event days (August 25-26)', () => {
    const eventDays = parseGoogleEventDayRange('August 25-26, 2027');
    const dated = (lines: unknown[], minLines = 2, maxWidth = 90): string[] => fitGoogleDescriptions(lines, { maxWidth, minLines, eventDays });
    it.each<[string, unknown[], number, string[]]>([
      ['drops a wrong-date line while the ad keeps its minimum', ['Early bird ends Jul 15.', whole, other], 2, [whole, other]],
      [
        'repairs a wrong-date line before keeping a cut one',
        [wordCut, 'Join us on Aug 27 to meet maintainers.', whole],
        2,
        ['Join us to meet maintainers.', whole],
      ],
      ['keeps a cut line before an unusable wrong-date one', [wordCut, 'Early bird ends Jul 15.', whole], 2, [cut, whole]],
      [
        'repairs a cut line that names a wrong date when nothing else is left, fitting it again once the date is gone',
        ['Meet maintainers on Aug 27 and explore cloud native, AI and platform engineering talks today'],
        1,
        ['Meet maintainers and explore cloud native, AI and platform'],
      ],
    ])('%s', (_name, lines, minLines, expected) => {
      expect(dated(lines, minLines, 60)).toEqual(expected);
    });

    it('judges a line as cut, so a date past the limit does not drop it', () => {
      expect(dated(['Meet the maintainers who build Kubernetes. Early bird pricing ends on July 15 for all passes', 'Register now.'], 2)).toEqual([
        'Meet the maintainers who build Kubernetes.',
        'Register now.',
      ]);
    });

    it('checks the dates a cut creates ("Aug 25 and 30 sessions" cut to "Aug 25 and 30")', () => {
      const line = 'Join developers for cloud native talks and hands-on labs in Yokohama on Aug 25 and 30 sessions.';
      expect(dated([line, 'Register now.', whole], 2)).toEqual(['Register now.', whole]);
    });

    it('trims a lead-in the second date strip leaves at the end of a cut line', () => {
      const line = 'Join developers for cloud native talks and hands-on labs in Yokohama with Aug 25 and 30 sessions.';
      expect(dated([line, 'Register now.'], 2)).toEqual(['Join developers for cloud native talks and hands-on labs in Yokohama', 'Register now.']);
    });

    it('takes out a wrong date the refit makes again when the minimum needs the line', () => {
      const line = 'Join developers for cloud native talks and hands-on labs in Yokohama on Aug 25 and 30 sessions.';
      expect(dated([line, 'Register now.'], 2)).toEqual(['Join developers for cloud native talks and hands-on labs in Yokohama', 'Register now.']);
    });
  });
});

describe('fitGoogleDescription (B2)', () => {
  it.each([
    [
      'drops the first word of a next sentence',
      'Join the cloud native community in Yokohama and learn cutting-edge tech. August brings more',
      90,
      'Join the cloud native community in Yokohama and learn cutting-edge tech.',
    ],
    [
      'keeps a sentence that ends with "!"',
      'Meet the maintainers of the projects you run! Register now for early pricing today',
      60,
      'Meet the maintainers of the projects you run!',
    ],
    [
      'keeps the word cut when there is no whole sentence to fall back to',
      'Two days of GitOps talks and labs with the people who build Argo CD and its tools',
      60,
      'Two days of GitOps talks and labs with the people who build',
    ],
    ['leaves a line that already fits alone', 'Network with experts. Register', 90, 'Network with experts. Register'],
    [
      'does not treat a month abbreviation as a sentence end',
      'See you in Barcelona from Mar. 23 with talks on Kubernetes, security and platform',
      60,
      'See you in Barcelona from Mar. 23 with talks on Kubernetes',
    ],
    [
      'does not end a sentence at a month abbreviation mid-sentence (#6732)',
      'Join the Aug. summit in Japan to meet maintainers and learn cloud native skills from industry experts.',
      90,
      'Join the Aug. summit in Japan to meet maintainers and learn cloud native skills',
    ],
    [
      'falls back to the whole sentence when the cut removes the day after a month abbreviation (#6732)',
      'Meet maintainers in Japan. Join us on Aug. 27 for hands-on labs and keynotes',
      42,
      'Meet maintainers in Japan.',
    ],
    [
      'does not treat dotted letters as a sentence end',
      'Meet the community in the U.S. this fall for talks on Kubernetes and security',
      60,
      'Meet the community in the U.S. this fall for talks',
    ],
  ])('%s', (_name, text, width, expected) => {
    expect(fitGoogleDescription(text, width)).toBe(expected);
  });

  it('measures by the given width, so a CJK line is cut by display width', () => {
    const weight = (char: string): number => (/[　-鿿]/u.test(char) ? 2 : 1);
    expect(fitGoogleDescription('会議に参加。詳細はこちらをご覧ください', 16, weight)).toBe('会議に参加。');
  });
});

describe('googleShortDescriptionCut (#6850)', () => {
  const sentenceThenMore = 'Meet the maintainers in Barcelona. Learn from the engineers who build Kubernetes.';
  const oneSentence = 'Connect with the cloud native community in Barcelona, March 15-18, 2027';
  const cjkWidth = (char: string): number => (/[\u3000-\u9fff]/u.test(char) ? 2 : 1);

  it.each([
    ['a Search line cut back to its first sentence', [sentenceThenMore], [], { list: 'search', index: 0, text: 'Meet the maintainers in Barcelona.' }],
    ['nothing when every line could only be cut at a word', [oneSentence], [oneSentence], null],
    ['nothing when Demand Gen already holds a short line', [sentenceThenMore], ['Register today.'], null],
    [
      'a Demand Gen line when only Demand Gen has a sentence that fits',
      [oneSentence],
      ['Join us in Barcelona. Hands-on labs, talks and the hallway track.'],
      { list: 'demandGen', index: 0, text: 'Join us in Barcelona.' },
    ],
    [
      'the shorter of two Search lines first',
      [`Register for KubeCon today. ${oneSentence}`, 'Save your seat now. Hands-on labs and talks for everyone there.'],
      [],
      { list: 'search', index: 1, text: 'Save your seat now.' },
    ],
    [
      'a blank or non-string entry skipped, keeping the index',
      ['   ', 42, sentenceThenMore],
      [],
      { list: 'search', index: 2, text: 'Meet the maintainers in Barcelona.' },
    ],
    ['nothing with no lines', [], [], null],
    [
      'a Demand Gen line first when both ads have a sentence that fits (#7143)',
      [sentenceThenMore],
      ['Join us in Barcelona. Hands-on labs, talks and the hallway track.'],
      { list: 'demandGen', index: 0, text: 'Join us in Barcelona.' },
    ],
  ] as const)('%s', (_label, search, demandGen, expected) => {
    expect(googleShortDescriptionCut(search, demandGen, 60)).toEqual(expected);
  });

  it('measures a CJK line by display width', () => {
    const line = `${'会'.repeat(25)}。${'会'.repeat(10)}`;
    expect(googleShortDescriptionCut([line], [], 60, cjkWidth)).toEqual({ list: 'search', index: 0, text: `${'会'.repeat(25)}。` });
    expect(googleShortDescriptionCut(['会'.repeat(31)], [], 60, cjkWidth)).toBeNull();
  });
});

describe('parseGoogleEventDayRange', () => {
  it.each([
    ['August 25–26, 2026', { start: 825, end: 826 }],
    ['25-26 August 2026', { start: 825, end: 826 }],
    ['Sep 30 – Oct 2, 2026', { start: 930, end: 1002 }],
    ['March 23-26, 2027', { start: 323, end: 326 }],
    ['August 25 to 26, 2026', { start: 825, end: 826 }],
    ['25 through 27 August 2026', { start: 825, end: 827 }],
  ])('reads %s', (dates, expected) => {
    expect(parseGoogleEventDayRange(dates)).toMatchObject(expected);
  });

  it('keeps a range over New Year in order', () => {
    const range = parseGoogleEventDayRange('Dec 30, 2026 – Jan 2, 2027');
    expect(range).toMatchObject({ start: 1230, end: 1302, wraps: true });
    expect(hasDateOutsideEvent('Kick off the year Jan 1', range!)).toBe(false);
    expect(hasDateOutsideEvent('Back on Jan 5', range!)).toBe(true);
  });

  it('reads the earliest and latest day, not the first and last written', () => {
    expect(parseGoogleEventDayRange('June 23–25, 2026 (co-located events June 22)')).toMatchObject({ start: 622, end: 625, wraps: false });
  });

  it.each([[''], ['4 weeks, self-paced'], [null], ['2027']])('returns null for %s', (dates) => {
    expect(parseGoogleEventDayRange(dates)).toBeNull();
  });
});

describe('hasDateOutsideEvent (B10)', () => {
  const range = parseGoogleEventDayRange('August 25–26, 2026')!;

  it.each([
    ['Meet Kubernetes Experts Aug 27', true],
    ['Yokohama, August 25-26', false],
    ['Join us 25–26 August', false],
    ['Keynotes on the 24th of August', true],
    ['See you Aug 25 to 27', true],
    ['Yokohama, August 25 to 26', false],
    ['See you Aug 25 and 27', true],
    ['Join us August 25 & 26', false],
    ['Join us Aug 25 and 2 days of labs', false],
    ['Join us Aug 25 and 30 sessions', false],
    ['Join us Aug 27 and 50 speakers', true],
    ['Join us Aug 25 and 26 September', true],
    ['Join us Aug 25 and 26 in Yokohama', false],
    ['Join us Aug 25 and 27, 2026', true],
    ['Join us Aug 25 and 27 to meet maintainers.', true],
    ['Join us Aug 25 and 27。', true],
    ['Aug 25 and 27 - Yokohama', true],
    ['Join us Aug 25 and 26-hour hackathons', false],
    ['Join us Aug 25 and 26-28', true],
    ['Join us Aug 25 and 26–28 in Yokohama', true],
    ['Join us Aug 25 and 25-26', false],
    ['Join us Aug 25 and 26 – 28', true],
    ['Join us Aug 25 and 27 – 32', true],
    ['Join us Aug 25 and 27 – 26', true],
    ['Join us Aug 25 and 26 – 32 sessions', false],
    ['Aug 25 and 27 | Yokohama', true],
    ['Join us Aug 25 and 27: keynotes and labs', true],
    ['Join us Aug 25 and 26 may sell out', false],
    ['Join us Aug 25 and 26 september', true],
    ['Join us Aug 25 and 26 May', true],
    ['Doors open Sept 9:00 AM on Aug 25', false],
    ['Register before May', false],
    ['Over 300 sessions in 2 days', false],
  ])('%s → %s', (line, expected) => {
    expect(hasDateOutsideEvent(line, range)).toBe(expected);
  });
});

describe('checkGoogleLinesAgainstEventDates (B10)', () => {
  const range = parseGoogleEventDayRange('August 25–26, 2026');

  it('drops a line with a wrong date while enough lines remain', () => {
    expect(
      checkGoogleLinesAgainstEventDates(['Meet Kubernetes Experts Aug 27', 'Register Now', 'Cloud Native in Japan', 'Learn from maintainers'], range, 3)
    ).toEqual(['Register Now', 'Cloud Native in Japan', 'Learn from maintainers']);
  });

  it('takes the wrong date out instead when dropping would leave too few lines', () => {
    expect(checkGoogleLinesAgainstEventDates(['Meet Kubernetes experts on Aug 27.', 'Register now for KubeCon Japan.'], range, 2)).toEqual([
      'Meet Kubernetes experts.',
      'Register now for KubeCon Japan.',
    ]);
  });

  it.each([
    ['a year after the date', 'Meet experts on Aug 27, 2026.', 'Meet experts.'],
    ['a date mid-line', 'Join us on Aug 27 to meet maintainers.', 'Join us to meet maintainers.'],
    ['a date after a comma', 'Meet experts in Yokohama, Aug 27.', 'Meet experts in Yokohama.'],
    ['a from-to range', 'Join us from Aug 27 to Aug 28 in Japan.', 'Join us in Japan.'],
  ])('takes the whole date phrase out of %s', (_name, line, expected) => {
    expect(checkGoogleLinesAgainstEventDates([line, 'Register now.'], range, 2)).toEqual([expected, 'Register now.']);
  });

  it('drops a line the date completes rather than leave it broken', () => {
    expect(checkGoogleLinesAgainstEventDates(['Early bird ends Jul 15', 'Register now.'], range, 2)).toEqual(['Register now.']);
  });

  it('drops only the sentence the date completes, keeping the rest of the line', () => {
    expect(checkGoogleLinesAgainstEventDates(['Doors open Aug 27. Meet the maintainers.', 'Register now.'], range, 2)).toEqual([
      'Meet the maintainers.',
      'Register now.',
    ]);
  });

  it('repairs only the sentence with the wrong date, leaving one with the event date as it is', () => {
    expect(checkGoogleLinesAgainstEventDates(['Doors open Aug 25. Workshops on Aug 27.', 'Register now.'], range, 2)).toEqual([
      'Doors open Aug 25. Workshops.',
      'Register now.',
    ]);
  });

  it('reads a month abbreviation that ends a sentence as its end, keeping the next sentence', () => {
    expect(checkGoogleLinesAgainstEventDates(['Doors open 27 Aug. Meet the maintainers.', 'Register now.'], range, 2)).toEqual([
      'Meet the maintainers.',
      'Register now.',
    ]);
  });

  it('keeps a month abbreviation inside a sentence when a lower-case word follows it', () => {
    expect(checkGoogleLinesAgainstEventDates(['Labs run from Mar. through June. Doors open Aug 27.', 'Register now.'], range, 2)).toEqual([
      'Labs run from Mar. through June.',
      'Register now.',
    ]);
  });

  it('returns the lines unchanged without readable event dates', () => {
    expect(checkGoogleLinesAgainstEventDates(['Meet experts Aug 27'], null, 1)).toEqual(['Meet experts Aug 27']);
  });
});

describe('event name in Demand Gen headlines (B3)', () => {
  const kubecon = 'KubeCon + CloudNativeCon Europe 2027';

  it.each([
    ['KubeCon Europe is back', kubecon, true],
    ['kubecon, europe', kubecon, true],
    ['AI Infrastructure Insights', kubecon, false],
    ['Open Source Summit India returns', 'Open Source Summit India 2026', true],
    ['Open Source India returns', 'Open Source Summit India 2026', false],
    ['Register now for ArgoCon', 'ArgoCon Europe 2027', true],
    ['Visit ONS in Antwerp', 'ONS Europe 2026', true],
    ['Open source returns', 'Open Source Summit India 2026', false],
    ['Anything', '', false],
    ['Open Nexus India is coming', 'Open Nexus India Featuring: AGNTSummit + KubeCon', true],
    ['Open Nexus returns', 'Open Nexus India Featuring: AGNTSummit + KubeCon', false],
  ])('googleHeadlineNamesEvent(%s, %s) → %s', (line, name, expected) => {
    expect(googleHeadlineNamesEvent(line, name)).toBe(expected);
  });

  it.each([
    [kubecon, 40, 'KubeCon + CloudNativeCon Europe 2027'],
    [kubecon, 30, 'KubeCon Europe 2027'],
    [kubecon, 10, 'KubeCon'],
    ['Open Source Summit India 2026', 30, 'Open Source Summit India 2026'],
    ['Open Source Summit India 2026', 25, 'Open Source Summit India'],
    [kubecon, 5, ''],
    ['Open Source Summit North America 2026', 30, 'Open Source Summit'],
    ['Open Source Summit + Embedded Linux Conference North America', 30, 'Open Source Summit'],
    ['ArgoCon Europe 2027', 10, 'ArgoCon'],
    // #6821: a colon ending a word splits the name, and the joining word it leaves is dropped.
    ['Open Nexus India Featuring: AGNTSummit + KubeCon + CloudNativeCon + Open Source Summit + PyTorch Conference', 30, 'Open Nexus India'],
    ['Open Nexus India Featuring: AGNTSummit + KubeCon', 30, 'Open Nexus India'],
    ['Open Nexus India feat.: AGNTSummit + KubeCon', 30, 'Open Nexus India'],
    ['Open Nexus India Featuring: AGNTSummit + PyTorch Conference India', 30, 'Open Nexus India'],
    ['Open Nexus India ft.: AGNTSummit + KubeCon', 30, 'Open Nexus India'],
    ['Open Nexus India with: AGNTSummit + KubeCon', 30, 'Open Nexus India'],
    ['Open Nexus India &: AGNTSummit + KubeCon', 30, 'Open Nexus India'],
    // Stacked joins all go, and so does the punctuation before them.
    ['Open Nexus India, and featuring: AGNTSummit + KubeCon', 30, 'Open Nexus India'],
    // A part with no joining word keeps its punctuation.
    ['Open Nexus India Inc.: AGNTSummit + KubeCon', 30, 'Open Nexus India Inc.'],
    // A leading part that ends in the region's letters but not the word still gets the region.
    ['Open NexusIndia Featuring: AGNTSummit + KubeCon India', 30, 'Open NexusIndia India'],
  ])('googleEventNameHeadline(%s, %i) → %s', (name, width, expected) => {
    expect(googleEventNameHeadline(name, width)).toBe(expected);
  });

  const japan = { name: 'KubeCon + CloudNativeCon Japan 2026', city: 'Yokohama', countryCode: 'JP' };

  it.each([
    ['Yokohama, August 25-26', true],
    ['In Japan this August', true],
    ['Aug 25-26 2026', true],
    ['Yokohama Aug 25 through 26', true],
    ['Master Cloud Native in Japan', false],
    ['Register Now', false],
    ['', false],
  ])('isPlaceAndDateOnlyHeadline(%s) → %s', (line, expected) => {
    expect(isPlaceAndDateOnlyHeadline(line, japan)).toBe(expected);
  });

  const limits = { max: 5, maxWidth: 30 };

  it('drops place-and-date headlines, puts the event name first and fills from Search', () => {
    const headlines = ['AI Infrastructure Insights', 'Yokohama, August 25-26', 'Master Cloud Native in Japan'];
    const search = ['Register for KubeCon Japan', 'Yokohama, August 25-26', 'Meet the maintainers', 'A Search headline too long for Demand Gen'];

    expect(checkDemandGenHeadlines(headlines, search, japan, limits)).toEqual([
      'KubeCon + CloudNativeCon Japan',
      'AI Infrastructure Insights',
      'Master Cloud Native in Japan',
      'Register for KubeCon Japan',
      'Meet the maintainers',
    ]);
  });

  it('adds no name headline when one already names the event', () => {
    const headlines = ['KubeCon Japan is back', 'AI Infrastructure Insights'];
    expect(checkDemandGenHeadlines(headlines, [], japan, limits)).toEqual(headlines);
  });

  it('keeps the original list rather than return none', () => {
    expect(checkDemandGenHeadlines(['Yokohama, August 25-26'], [], { city: 'Yokohama' }, limits)).toEqual(['Yokohama, August 25-26']);
  });

  it('leaves place-and-date headlines out of the image ad seed, Search ones included', () => {
    expect(googleImageAdHeadlineSource(['KubeCon Japan'], ['KubeCon Japan', 'Register Now', 'Yokohama, August 25-26'], japan)).toEqual([
      'KubeCon Japan',
      'KubeCon Japan',
      'Register Now',
    ]);
  });

  it('holds the list to the maximum, keeping the name headline', () => {
    const headlines = ['One', 'Two', 'Three', 'Four', 'Five'];
    const checked = checkDemandGenHeadlines(headlines, [], japan, limits);
    expect(checked).toHaveLength(5);
    expect(checked[0]).toBe('KubeCon + CloudNativeCon Japan');
  });

  it('moves a name headline past the maximum to the front rather than cut it', () => {
    const headlines = ['One', 'Two', 'Three', 'Four', 'Five', 'KubeCon Japan is back'];
    expect(checkDemandGenHeadlines(headlines, [], japan, limits)).toEqual(['KubeCon Japan is back', 'One', 'Two', 'Three', 'Four']);
  });

  it('adds no second copy of a shortened name headline already in the list', () => {
    const headlines = ['Open Source Summit', 'Learn Linux from maintainers'];
    expect(checkDemandGenHeadlines(headlines, [], { name: 'Open Source Summit North America 2026' }, limits)).toEqual(headlines);
  });
});

describe('googlePerformanceMaxLongHeadlineSource', () => {
  it.each<[string, unknown[], unknown[], unknown[]]>([
    ["puts the brief's own long headlines first", ['Long one.', 'Long two.'], ['Short'], ['Long one.', 'Long two.', 'Short']],
    ['falls back to the Demand Gen headlines for a brief saved before #7086', [], ['Short one', 'Short two'], ['Short one', 'Short two']],
    ['is empty when the brief has neither', [], [], []],
  ])('%s', (_label, longHeadlines, demandGen, expected) => {
    expect(googlePerformanceMaxLongHeadlineSource(longHeadlines, demandGen)).toEqual(expected);
  });
});

describe('googleDisplayLongHeadlineFallbacks', () => {
  const na2028 = { name: 'KubeCon + CloudNativeCon North America 2028', dates: 'December 11-14, 2028', city: 'Denver', countryCode: 'US' };

  it('offers the name, city and dates first, then less, then shorter forms of the name, each held to the copy rules', () => {
    expect(googleDisplayLongHeadlineFallbacks(na2028)).toEqual([
      'Join KubeCon + CloudNativeCon North America 2028 in Denver, December 11-14, 2028',
      'Join KubeCon + CloudNativeCon North America 2028, December 11-14, 2028',
      'Join KubeCon + CloudNativeCon North America 2028 in Denver',
      'Join KubeCon + CloudNativeCon North America 2028',
      'Join KubeCon + CloudNativeCon North America',
      'Join KubeCon North America 2028',
      'Join KubeCon North America',
      'Join KubeCon',
    ]);
  });

  it('keeps the dates when there is no separate city to name', () => {
    expect(googleDisplayLongHeadlineFallbacks({ name: 'KubeCon Japan Yokohama', city: 'Yokohama', dates: 'July 29-30, 2027' })[0]).toBe(
      'Join KubeCon Japan Yokohama, July 29-30, 2027'
    );
    expect(googleDisplayLongHeadlineFallbacks({ name: 'KubeCon Japan Yokohama', city: '', dates: 'July 29-30, 2027' })[0]).toBe(
      'Join KubeCon Japan Yokohama, July 29-30, 2027'
    );
  });

  it('does not repeat a city the name holds, and has nothing to say without a name', () => {
    expect(googleDisplayLongHeadlineFallbacks({ name: 'KubeCon Japan Yokohama', city: 'Yokohama', dates: '' })[0]).toBe('Join KubeCon Japan Yokohama');
    expect(googleDisplayLongHeadlineFallbacks({ name: '  ', city: 'Denver', dates: 'December 11-14, 2028' })).toEqual([]);
  });

  it('repairs or drops a line the copy rules refuse', () => {
    expect(googleDisplayLongHeadlineFallbacks({ name: 'OSS Summit | Europe', city: '', dates: '' })[0]).toBe('Join OSS Summit, Europe');
  });
});
