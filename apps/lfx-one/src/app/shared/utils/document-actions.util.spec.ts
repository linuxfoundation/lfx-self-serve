// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MyDocumentItem } from '@lfx-one/shared/interfaces';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { downloadDocument, openDocumentUrl } from './document-actions.util';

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

describe('document actions', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['https://example.com/a', true],
    ['javascript:alert(1)', false],
    ['not a url', false],
  ])('opens %s in a new tab: %s', (url, opened) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openDocumentUrl(doc({ url }));
    expect(open).toHaveBeenCalledTimes(opened ? 1 : 0);
    if (opened) expect(open).toHaveBeenCalledWith(url, '_blank', 'noopener,noreferrer');
  });

  it('downloads through the BFF url as is, and a bare url through the proxy with the name', () => {
    const anchors: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      anchors.push(this);
    });

    downloadDocument(doc({ downloadUrl: '/api/committees/g/documents/d/download' }));
    downloadDocument(doc({ name: 'Q4 plan.pdf', url: 'https://example.com/a b.pdf' }));

    expect(anchors[0].getAttribute('href')).toBe('/api/committees/g/documents/d/download');
    expect(anchors[0].hasAttribute('download')).toBe(false);
    expect(anchors[1].getAttribute('href')).toBe('/api/documents/download?url=https%3A%2F%2Fexample.com%2Fa%20b.pdf&filename=Q4%20plan.pdf');
    expect(anchors[1].download).toBe('Q4 plan.pdf');
  });
});
