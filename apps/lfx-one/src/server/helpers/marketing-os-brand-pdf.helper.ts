// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { lfxColors, MARKETING_OS_LF_LOGOS } from '@lfx-one/shared/constants';
import { MarketingOsBrandBook, MarketingOsBrandBookEntry } from '@lfx-one/shared/interfaces';
import { marketingOsApprovedMaterials, marketingOsBookSections, marketingOsDraftFromBook } from '@lfx-one/shared/utils';
import { Resvg } from '@resvg/resvg-js';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

import { loadPdfFontFile } from './pdf-template.helper';

// The path is always a bundled asset from the exact allowlist. Never fetch a book's URLs.
export function marketingOsLogoSvg(url: string): Buffer | null {
  const asset = MARKETING_OS_LF_LOGOS.get(url);
  if (!asset) return null;
  const file = [join(dirname(fileURLToPath(import.meta.url)), '../browser', asset), join(process.cwd(), 'public', asset)].find((path) => existsSync(path));
  return file ? readFileSync(file) : null;
}

/** A searchable offline edition of the approved reader, with PDF bookmarks for each populated section. */
export async function marketingOsBrandPdf(book: MarketingOsBrandBook, foundationName: string, foundationId: string): Promise<Buffer> {
  const draft = marketingOsDraftFromBook(book);
  const sections = marketingOsBookSections(draft);
  const name = draft.kit?.name || foundationName;
  const edition = [book.version && `Version ${book.version}`, `Approved ${book.approvedAt.slice(0, 10)}`].filter(Boolean).join('    /    ');
  const { blue, gray, white } = lfxColors;
  const left = 54;
  const doc = new PDFDocument({ size: 'LETTER', margins: { top: 76, bottom: 72, left, right: left }, info: { Title: `${name} — Brand Book` } });
  const width = doc.page.width - left * 2;
  const right = left + width;
  doc.registerFont('Body', loadPdfFontFile('meeting-export', 'Inter-Regular.ttf'));
  doc.registerFont('Bold', loadPdfFontFile('meeting-export', 'Inter-Bold.ttf'));
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const result = new Promise<Buffer>((resolve, reject) => {
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
  });

  // Resvg only sees the four static LF assets that ship with the app.
  const artwork = new Map<string, Buffer>();
  const logos = foundationId === 'tlf' ? marketingOsApprovedMaterials(draft, new Date().toISOString().slice(0, 10)).logos : [];
  for (const { url } of logos) {
    if (artwork.has(url)) continue;
    const svg = marketingOsLogoSvg(url);
    if (svg) artwork.set(url, new Resvg(svg, { font: { loadSystemFonts: false }, fitTo: { mode: 'width', value: 800 } }).render().asPng());
  }
  const logo = (url: string, x: number, y: number, w: number, h: number) => {
    const png = artwork.get(url);
    if (!png) return;
    doc.rect(x, y, w, h).fill(url.endsWith('-white.svg') ? blue[900] : white);
    doc.image(png, x + 12, y + 10, { fit: [w - 24, h - 20], align: 'center', valign: 'center' });
  };
  const mark = Array.from(artwork.keys()).find((url) => url.endsWith('-white.svg')) ?? artwork.keys().next().value;
  doc.rect(0, 0, doc.page.width, doc.page.height).fill(blue[900]);
  if (mark) logo(mark, left, 48, mark.includes('horizontal') ? 260 : 195, 76);
  doc.rect(left, 229, 58, 6).fill(blue[500]);
  doc.font('Bold').fontSize(60).fillColor(white).text('Brand Book', left, 255);
  doc.fontSize(26).fillColor(blue[300]).text(name, left, 343, { width, height: 138, ellipsis: true });
  if (draft.framework?.tagline)
    doc.font('Body').fontSize(18).fillColor(white).text(draft.framework.tagline, left, 500, { width, lineGap: 5, height: 158, ellipsis: true });
  doc.rect(left, 685, width, 1).fill(blue[700]);
  doc.font('Bold').fontSize(11).fillColor(white).text(edition, left, 707, { lineBreak: false });

  let page = 1;
  let current = '';
  const body = () => doc.font('Body').fontSize(11).fillColor(gray[800]);
  doc.on('pageAdded', () => {
    page++;
    doc.rect(left, 53, width, 1).fill(gray[200]).rect(left, 53, 40, 2).fill(blue[500]);
    doc.font('Bold').fontSize(9).fillColor(blue[700]).text('BRAND BOOK', left, 29, { lineBreak: false, characterSpacing: 1 });
    doc.fillColor(gray[600]).text(current, right - doc.widthOfString(current), 29, { lineBreak: false });
    doc.rect(left, doc.page.height - 53, width, 1).fill(gray[200]);
    doc
      .font('Body')
      .fillColor(gray[600])
      .text(edition, left, doc.page.height - 37, { lineBreak: false });
    doc
      .font('Bold')
      .fillColor(blue[900])
      .text(String(page).padStart(2, '0'), right - 15, doc.page.height - 37, { lineBreak: false });
    body();
    doc.x = left;
    doc.y = doc.page.margins.top;
  });
  const reserve = (height: number) => {
    if (doc.y + height > doc.page.maxY()) doc.addPage();
  };
  const options = { width: width - 135, lineGap: 3 };
  const rowHeight = (entry: MarketingOsBrandBookEntry) => Math.min(body().heightOfString(entry.value, options), 150) + 16;
  const row = (entry: MarketingOsBrandBookEntry) => {
    reserve(rowHeight(entry));
    const startPage = page;
    const y = doc.y;
    doc
      .font('Bold')
      .fontSize(10)
      .fillColor(blue[700])
      .text(entry.label, left, y + 1, { width: 118, lineGap: 2 });
    const bottom = doc.y;
    body()
      .fillColor(entry.href ? blue[700] : gray[800])
      .text(entry.value, left + 135, y, { ...options, link: entry.href, underline: !!entry.href });
    doc.y = Math.max(doc.y, page === startPage ? bottom : 0) + 14;
  };

  sections.forEach((section, index) => {
    current = section.label;
    if (!index) doc.addPage();
    else if (section.kind === 'text') reserve(50 + rowHeight(section.entries[0]));
    else if (section.kind === 'list') reserve(62 + Math.min(150, body().heightOfString(section.items[0], { width: width - 22, lineGap: 3 })));
    else reserve(section.key === 'logos' ? 210 : 132);
    doc.outline.addItem(section.label);
    const top = doc.y;
    doc
      .font('Bold')
      .fontSize(12)
      .fillColor(blue[700])
      .text(String(index + 1).padStart(2, '0'), left, top + 8);
    doc
      .fontSize(23)
      .fillColor(blue[900])
      .text(section.label, left + 36, top, { width: width - 36 });
    doc.y += 18;
    if (section.kind === 'text') section.entries.forEach(row);
    if (section.kind === 'list') {
      for (const item of section.items) {
        const listOptions = { width: width - 22, lineGap: 3 };
        reserve(Math.min(150, body().heightOfString(item, listOptions)) + 12);
        doc.circle(left + 4, doc.y + 7, 2.5).fill(blue[600]);
        body().text(item, left + 22, doc.y, listOptions);
        doc.y += 12;
      }
    }
    if (section.kind === 'records') {
      section.records.forEach((entries, at) => {
        const url = section.key === 'logos' ? entries.find((entry) => artwork.has(entry.value))?.value : undefined;
        reserve(url ? 152 : 78);
        if (at && doc.y > doc.page.margins.top) {
          doc.rect(left, doc.y, width, 0.7).fill(gray[200]);
          doc.y += 12;
        }
        if (url) {
          logo(url, left + 135, doc.y, 185, 65);
          doc.y += 76;
        }
        entries.forEach(row);
      });
    }
    if (section.kind === 'colors') {
      for (const swatch of section.swatches) {
        reserve(48);
        const y = doc.y;
        doc.rect(left, y, 116, 36).fillAndStroke(swatch.value, gray[200]);
        doc
          .font('Bold')
          .fontSize(11)
          .fillColor(swatch.textOn)
          .text(swatch.value, left + 12, y + 11, { lineBreak: false });
        doc.fillColor(gray[800]).text(swatch.name, left + 135, y + 10, { width: width - 135 });
        doc.y = Math.max(doc.y + 10, y + 47);
      }
    }
    doc.y += 19;
  });
  doc.end();
  return result;
}
