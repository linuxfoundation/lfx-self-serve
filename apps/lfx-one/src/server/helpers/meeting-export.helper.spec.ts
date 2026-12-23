// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import PDFDocument from 'pdfkit';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./pdf-template.helper', async () => {
  const { readFileSync } = await import('node:fs');
  return { loadPdfFontFile: (template: string, file: string) => readFileSync(join(__dirname, '..', 'pdf-templates', template, 'fonts', file)) };
});

import { renderMeetingExportDocx, renderMeetingExportPdf } from './meeting-export.helper';

const CONTENT = {
  title: 'Réunion Ωmega — Transcript',
  meta: 'Sep 25, 2026 · 3:00 PM',
  blocks: [
    { type: 'heading' as const, text: 'Решения' },
    { type: 'bullet' as const, text: 'Ship it' },
    ...Array.from({ length: 120 }, (_, i) => ({
      type: 'paragraph' as const,
      text: `[00:00:${String(i % 60).padStart(2, '0')}] Zoë: ${'long text '.repeat(30)}`,
    })),
  ],
};

// Reads one stored or deflated entry from a zip buffer by name.
function readZipEntry(zip: Buffer, name: string): string {
  let offset = 0;
  while (offset < zip.length - 30 && zip.readUInt32LE(offset) === 0x04034b50) {
    const method = zip.readUInt16LE(offset + 8);
    const size = zip.readUInt32LE(offset + 18);
    const nameLength = zip.readUInt16LE(offset + 26);
    const extraLength = zip.readUInt16LE(offset + 28);
    const entryName = zip.toString('utf8', offset + 30, offset + 30 + nameLength);
    const start = offset + 30 + nameLength + extraLength;
    const data = zip.subarray(start, start + size);
    if (entryName === name) return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    offset = start + size;
  }
  throw new Error(`${name} not found`);
}

describe('renderMeetingExportPdf', () => {
  it('produces a multi-page US Letter PDF with the embedded Inter font', async () => {
    const pdf = await renderMeetingExportPdf(CONTENT);
    const raw = pdf.toString('latin1');

    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).toContain('/MediaBox [0 0 612 792]');
    expect(raw).toMatch(/\/FontName \/[A-Z]{6}\+Inter-Regular/);
    expect(raw).toMatch(/\/FontName \/[A-Z]{6}\+Inter-Bold/);
    expect(Number(/\/Type \/Pages\s*\/Count (\d+)/.exec(raw)?.[1])).toBeGreaterThan(1);
  });
});

describe('renderMeetingExportPdf bullets', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps every bullet at the same x and width across 30 items and a page break', async () => {
    const textSpy = vi.spyOn(PDFDocument.prototype, 'text');
    const bullets = Array.from({ length: 30 }, (_, i) => ({ type: 'bullet' as const, text: `Item ${i} ${'wrapped bullet text '.repeat(12)}` }));

    const pdf = await renderMeetingExportPdf({ title: 'Bullets', meta: '', blocks: bullets });

    expect(pdf.toString('latin1').startsWith('%PDF-')).toBe(true);
    const bulletCalls = textSpy.mock.calls.filter(([text]) => typeof text === 'string' && text.startsWith('Item '));
    expect(bulletCalls).toHaveLength(30);
    // US Letter is 612pt wide: text starts at 56 + 12 and wraps at 612 - 2 * 56 - 12.
    for (const [, x, , options] of bulletCalls) {
      expect(x).toBe(68);
      expect(options).toMatchObject({ width: 488 });
    }
  });
});

describe('renderMeetingExportPdf headings', () => {
  afterEach(() => vi.restoreAllMocks());

  it('never leaves a wrapped heading at the foot of a page', async () => {
    const original = PDFDocument.prototype.text;
    for (let filler = 30; filler <= 60; filler++) {
      const pages = new Map<string, unknown>();
      vi.spyOn(PDFDocument.prototype, 'text').mockImplementation(function (this: PDFKit.PDFDocument, ...args: unknown[]) {
        if (typeof args[0] === 'string' && (args[0].startsWith('Heading') || args[0] === 'After'))
          pages.set(args[0].startsWith('Heading') ? 'Heading' : 'After', this.page);
        return (original as (...params: unknown[]) => PDFKit.PDFDocument).apply(this, args);
      });
      const blocks = [
        ...Array.from({ length: filler }, (_, i) => ({ type: 'paragraph' as const, text: `Line ${i}` })),
        { type: 'heading' as const, text: `Heading ${'that wraps onto a second and third line '.repeat(6)}` },
        { type: 'paragraph' as const, text: 'After' },
      ];

      await renderMeetingExportPdf({ title: 'Headings', meta: '', blocks });

      expect(pages.get('Heading'), `${filler} filler lines`).toBe(pages.get('After'));
    }
  });
});

describe('renderMeetingExportDocx', () => {
  it('writes the bold 16pt title, the meta line and one paragraph per block', async () => {
    const xml = readZipEntry(await renderMeetingExportDocx(CONTENT), 'word/document.xml');

    expect(xml).toContain('Réunion Ωmega — Transcript');
    expect(xml).toMatch(/<w:b\/>.*?<w:sz w:val="32"\/>.*?Réunion/s);
    expect(xml).toContain('Sep 25, 2026 · 3:00 PM');
    expect(xml).toContain('Решения');
    expect(xml).toContain('<w:numPr>');
    expect(xml.match(/<w:p[ >/]/g)?.length).toBe(CONTENT.blocks.length + 3);
  });
});
