// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { FileTypeIconPipe } from './file-type-icon.pipe';

const icon = (mimeType: string): string => new FileTypeIconPipe().transform(mimeType);

describe('FileTypeIconPipe', () => {
  it('picks the icon from the MIME type, telling Office Open XML sheets and slides from Word', () => {
    expect(icon('application/pdf')).toBe('fa-light fa-file-pdf');
    expect(icon('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('fa-light fa-file-word');
    expect(icon('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')).toBe('fa-light fa-file-excel');
    expect(icon('application/vnd.openxmlformats-officedocument.presentationml.presentation')).toBe('fa-light fa-file-powerpoint');
    expect(icon('application/msword')).toBe('fa-light fa-file-word');
    expect(icon('image/png')).toBe('fa-light fa-image');
    expect(icon('text/plain')).toBe('fa-light fa-file');
    expect(icon('')).toBe('fa-light fa-file');
  });
});
