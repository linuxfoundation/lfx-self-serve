// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { driveFileId, normalizeDriveShareLink } from './drive-link.utils';

const ID = '1aB_cD-eF9gH0iJkLmNoPqRsTuVwXyZ';
const DOWNLOAD = `https://drive.google.com/uc?export=download&id=${ID}`;

describe('Google Drive share links', () => {
  it.each([
    `https://drive.google.com/file/d/${ID}/view?usp=sharing`,
    `https://drive.google.com/file/d/${ID}/view`,
    `https://drive.google.com/file/d/${ID}`,
    `https://drive.google.com/u/1/file/d/${ID}/view`,
    `https://drive.google.com/open?id=${ID}`,
    `https://drive.google.com/uc?id=${ID}`,
    `https://drive.google.com/uc?export=view&id=${ID}`,
    `https://docs.google.com/uc?id=${ID}&export=download`,
    `  https://drive.google.com/file/d/${ID}/view  `,
  ])('turns %s into the download form', (link) => {
    expect(driveFileId(link)).toBe(ID);
    expect(normalizeDriveShareLink(link)).toBe(DOWNLOAD);
  });

  it.each([
    ['a Docs document, which exports but never downloads as an image', `https://docs.google.com/document/d/${ID}/edit`],
    ['a Drive folder', `https://drive.google.com/drive/folders/${ID}`],
    ['a look-alike host', `https://drive.google.com.example/file/d/${ID}/view`],
    ['an id too short to be one', 'https://drive.google.com/file/d/abc/view'],
    ['an ordinary image URL', 'https://cdn.example.com/header.png'],
    ['not a URL', 'header.png'],
    ['an empty value', ''],
  ])('leaves %s alone', (_label, value) => {
    expect(driveFileId(value)).toBe('');
    expect(normalizeDriveShareLink(value)).toBe(value.trim());
  });

  it('does not rebuild an already-normalised link into a different one', () => {
    expect(normalizeDriveShareLink(DOWNLOAD)).toBe(DOWNLOAD);
  });

  /** A file shared under Drive's 2021 security update cannot be fetched without its resource key. */
  describe('the resource key', () => {
    const KEY = '0-AbCdEf_gh-IjKl';
    const KEYED = `${DOWNLOAD}&resourcekey=${KEY}`;

    it.each([
      ['a share link', `https://drive.google.com/file/d/${ID}/view?usp=sharing&resourcekey=${KEY}`],
      ['an open link', `https://drive.google.com/open?id=${ID}&resourcekey=${KEY}`],
      ['a download link', `https://drive.google.com/uc?export=download&id=${ID}&resourcekey=${KEY}`],
      ['a download link with the key first', `https://drive.google.com/uc?resourcekey=${KEY}&id=${ID}`],
    ])('is kept from %s', (_label, link) => {
      expect(normalizeDriveShareLink(link)).toBe(KEYED);
      expect(normalizeDriveShareLink(KEYED), 'the result stays as it is').toBe(KEYED);
    });

    it('is left out when the link has none, or carries something that is not one', () => {
      expect(normalizeDriveShareLink(`https://drive.google.com/file/d/${ID}/view?usp=sharing`)).toBe(DOWNLOAD);
      expect(normalizeDriveShareLink(`https://drive.google.com/file/d/${ID}/view?resourcekey=a%26export%3Dview`)).toBe(DOWNLOAD);
      expect(normalizeDriveShareLink(`https://drive.google.com/file/d/${ID}/view?resourcekey=`)).toBe(DOWNLOAD);
    });
  });
});
