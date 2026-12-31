// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';
import { MarketingOsBrandBook } from '@lfx-one/shared/interfaces';
import { extractText } from 'unpdf';
import { describe, expect, it } from 'vitest';

import { marketingOsBrandPdf } from './marketing-os-brand-pdf.helper';

describe('marketingOsBrandPdf', () => {
  const url = 'https://www.linuxfoundation.org/hubfs/lf-stacked-color.svg';
  const book: MarketingOsBrandBook = {
    id: 'current',
    version: 2,
    approvedAt: '2026-12-30T12:00:00Z',
    guidance: {
      summary: 'An open home for developers and companies to collaborate on open technology projects.',
      audience: 'Developers, maintainers and companies.',
      voice: 'Direct, welcoming and inclusive.',
      keyMessages: 'Open collaboration builds trust.',
      terminology: 'Use the full project name.',
      framework: {
        tagline: 'A place to collaborate.',
        pillars: [{ title: 'Open collaboration', message: 'Give people a place to work together.', proofPoints: ['The first proof point.'] }],
      },
      kit: {
        name: 'Example Foundation',
        website: 'https://foundation.example/',
        colors: [
          { name: 'Deep blue', value: '#003778' },
          { name: 'Bright blue', value: '#0094FF' },
          { name: 'Violet', value: '#5B1DE7' },
        ],
        logos: [
          { url, label: 'Stacked mark' },
          { url: 'https://www.linuxfoundation.org/hubfs/lf-horizontal-white.svg', label: 'White mark' },
        ],
        rules: ['Use the correct mark for the background.'],
        audiences: [{ name: 'Maintainers', description: 'People who lead a community.' }],
      },
    },
  };

  it('keeps text searchable across all section types and embeds local marks, bookmarks and links', async () => {
    const pdf = await marketingOsBrandPdf(book, 'Foundation', 'tlf');
    const { text, totalPages } = await extractText(new Uint8Array(pdf), { mergePages: true });
    expect(totalPages).toBeGreaterThan(1);
    for (const phrase of [
      'Example Foundation',
      'Approved 2026-12-30',
      'Open collaboration builds trust.',
      'The first proof point.',
      '#003778',
      'White mark',
      'Use the correct mark',
      'People who lead a community.',
    ])
      expect(text).toContain(phrase);
    const raw = pdf.toString('latin1');
    expect(raw).toContain('/Subtype /Image');
    expect(raw).toContain('/Outlines');
    expect(raw).toContain('/URI (https://foundation.example/)');
  });

  it('wraps long copy across pages and preserves the end of the last record', async () => {
    const longBook = {
      ...book,
      guidance: {
        ...book.guidance,
        kit: { ...book.guidance.kit, writingStyle: 'Write a concise introduction for your audience. '.repeat(80) + 'End of long guidance.' },
      },
    };
    const pdf = await marketingOsBrandPdf(longBook, 'Foundation', 'another');
    const { text, totalPages } = await extractText(new Uint8Array(pdf), { mergePages: true });
    expect(totalPages).toBeGreaterThan(3);
    expect(text).toContain('End of long guidance.');
    expect(text).toContain('People who lead a community.');
    expect(pdf.toString('latin1')).not.toContain('/Subtype /Image');
  });

  it('does not embed managed marks or addresses resembling the bundled logo', async () => {
    const kit = {
      logos: [
        { url, label: 'Managed' },
        { url: url + '?other', label: 'Different' },
      ],
      assets: [{ id: 'mark', url, label: 'Managed', kind: 'logo', usage: 'ask-first', purpose: 'Permission required' }],
    };
    const pdf = await marketingOsBrandPdf({ ...book, guidance: { ...book.guidance, kit } }, 'Foundation', 'tlf');
    expect(pdf.toString('latin1')).not.toContain('/Subtype /Image');
  });
});
