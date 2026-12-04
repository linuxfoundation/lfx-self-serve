// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MEETING_EXPORT_META_COLOR, MEETING_EXPORT_PDF_LAYOUT } from '@lfx-one/shared/constants';
import { MeetingExportDocument } from '@lfx-one/shared/interfaces';
import { Document, Packer, Paragraph, TextRun } from 'docx';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';

import { resolvePdfTemplateDir } from './pdf-template.helper';

let interFonts: { regular: Buffer; bold: Buffer } | undefined;

// Inter (OFL), the app font, covers Latin, Greek and Cyrillic, so accented and non-Latin names keep their glyphs.
function loadInterFonts(): { regular: Buffer; bold: Buffer } {
  if (!interFonts) {
    const dir = join(resolvePdfTemplateDir('meeting-export'), 'fonts');
    interFonts = { regular: readFileSync(join(dir, 'Inter-Regular.ttf')), bold: readFileSync(join(dir, 'Inter-Bold.ttf')) };
  }
  return interFonts;
}

// shortcut: renders in-process, ~0.7s for 20k cues; MeetingService caps transcripts at 5 MB. revisit: if exports stall the BFF.
/** US Letter PDF: bold title, meta line, then the blocks with wrapping and automatic page breaks. */
export function renderMeetingExportPdf(content: MeetingExportDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const fonts = loadInterFonts();
    const { margin, titleSize, bodySize, bulletIndent } = MEETING_EXPORT_PDF_LAYOUT;
    const doc = new PDFDocument({ size: 'LETTER', margin, info: { Title: content.title } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Every block passes its own x and width, so no block inherits the previous one's indent.
    const width = doc.page.width - margin * 2;
    doc.registerFont('Body', fonts.regular);
    doc.registerFont('Bold', fonts.bold);

    doc.font('Bold').fontSize(titleSize).text(content.title);
    if (content.meta) {
      doc.font('Body').fontSize(bodySize).fillColor(MEETING_EXPORT_META_COLOR).text(content.meta).fillColor('black');
    }
    doc.moveDown();

    for (const block of content.blocks) {
      if (block.type === 'heading') {
        doc.moveDown(0.5).font('Bold').fontSize(bodySize).text(block.text, margin, doc.y, { width });
      } else if (block.type === 'bullet') {
        doc.font('Body').fontSize(bodySize);
        // Break first so the bullet glyph never sits alone at the foot of a page.
        if (doc.y + doc.currentLineHeight(true) > doc.page.maxY()) doc.addPage();
        const top = doc.y;
        doc.text('•', margin, top, { lineBreak: false });
        doc.text(block.text, margin + bulletIndent, top, { width: width - bulletIndent, paragraphGap: 2 });
      } else {
        doc.font('Body').fontSize(bodySize).text(block.text, margin, doc.y, { width, paragraphGap: 2 });
      }
    }

    doc.end();
  });
}

/** Word document: bold 16pt title, meta line, then one paragraph per block. */
export function renderMeetingExportDocx(content: MeetingExportDocument): Promise<Buffer> {
  const children = [
    // docx sizes are half-points.
    new Paragraph({ children: [new TextRun({ text: content.title, bold: true, size: 32 })] }),
    ...(content.meta ? [new Paragraph({ children: [new TextRun({ text: content.meta, color: MEETING_EXPORT_META_COLOR.slice(1) })] })] : []),
    new Paragraph({}),
    ...content.blocks.map((block) => {
      if (block.type === 'heading') return new Paragraph({ children: [new TextRun({ text: block.text, bold: true })], spacing: { before: 160 } });
      if (block.type === 'bullet') return new Paragraph({ text: block.text, bullet: { level: 0 } });
      return new Paragraph({ text: block.text });
    }),
  ];
  return Packer.toBuffer(new Document({ title: content.title, sections: [{ children }] }));
}
