// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MyDocumentItem } from '../interfaces/my-document.interface';
import { getDocumentPrimaryAction } from './document-action.utils';

const doc = (overrides: Partial<MyDocumentItem>): MyDocumentItem => ({
  id: 'committee_link:1',
  name: 'Charter',
  source: 'link',
  foundationName: '',
  groupOrMeetingName: 'TSC',
  groupOrMeetingUid: 'group-1',
  date: '2026-12-01',
  ...overrides,
});

describe('getDocumentPrimaryAction', () => {
  it.each([
    [{ isFolder: true }, 'Open folder'],
    [{ source: 'file' as const, attachmentUid: 'f1' }, 'Download'],
    [{ source: 'link' as const, url: 'https://example.com' }, 'Open link'],
    [{ source: 'recording' as const, url: 'https://example.com/r' }, 'Play recording'],
    [{ source: 'transcript' as const, url: 'https://example.com/t' }, 'Open'],
    [{ source: 'mailing_list' as const, url: 'https://example.com/a', documentKind: 'link' as const }, 'Open link'],
    [{ source: 'mailing_list' as const, url: 'https://example.com/a.pdf', documentKind: 'file' as const }, 'Download'],
  ])('picks the action the row offers (%o)', (overrides, label) => {
    expect(getDocumentPrimaryAction(doc(overrides))?.label).toBe(label);
  });

  it('disables Preview for a summary with no text yet', () => {
    expect(getDocumentPrimaryAction(doc({ source: 'summary', summaryContent: 'Notes' }))).toMatchObject({ kind: 'preview', disabled: false });
    expect(getDocumentPrimaryAction(doc({ source: 'summary' }))).toMatchObject({ kind: 'preview', disabled: true });
  });

  it('has no action when there is nothing to open or download', () => {
    expect(getDocumentPrimaryAction(doc({ source: 'recording' }))).toBeNull();
  });
});
