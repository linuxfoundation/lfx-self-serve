// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';

import type { AccessCheckService } from '../services/access-check.service';
import { getArtifactDisplayName, getMailingListDisplayName, getWritableMailingListUids, isArtifactDeleted } from './groupsio-artifact.helper';

describe('isArtifactDeleted', () => {
  it.each([
    [{ deleted_at: '2026-11-01T00:00:00Z' }, true],
    [{ deleted_at: '' }, false],
    [{}, false],
  ])('reads %j as deleted: %s', (artifact, expected) => {
    expect(isArtifactDeleted(artifact)).toBe(expected);
  });
});

describe('getMailingListDisplayName', () => {
  it.each([
    [{ title: 'Maintainers', group_name: 'maintainers' }, 'Maintainers'],
    [{ title: '', group_name: 'technical-committee' }, 'technical-committee'],
    [{ title: '', group_name: '' }, ''],
  ])('names %j as %j', (list, expected) => {
    expect(getMailingListDisplayName(list)).toBe(expected);
  });
});

describe('getArtifactDisplayName', () => {
  it.each([
    [{ name: 'Q3 roadmap', filename: 'old.pdf', link_url: 'https://example.com' }, 'Q3 roadmap'],
    [{ filename: 'old.pdf', link_url: 'https://example.com' }, 'old.pdf'],
    [{ link_url: 'https://example.com' }, 'https://example.com'],
    [{}, 'fallback'],
    [{ name: '', filename: 'old.pdf' }, 'old.pdf'],
  ])('names %j as %s', (artifact, expected) => {
    expect(getArtifactDisplayName(artifact, 'fallback')).toBe(expected);
  });
});

describe('getWritableMailingListUids', () => {
  const req = {} as Request;

  it('returns only the lists the access check grants, checking each distinct list once', async () => {
    const checkAccess = vi.fn().mockResolvedValue(
      new Map([
        ['list-a#writer', true],
        ['list-b#writer', false],
      ])
    );

    const writable = await getWritableMailingListUids(req, { checkAccess } as unknown as AccessCheckService, ['list-a', 'list-b', 'list-a']);

    expect([...writable]).toEqual(['list-a']);
    expect(checkAccess).toHaveBeenCalledWith(req, [
      { resource: 'groupsio_mailing_list', id: 'list-a', access: 'writer' },
      { resource: 'groupsio_mailing_list', id: 'list-b', access: 'writer' },
    ]);
  });

  it('treats a list missing from the result as not writable', async () => {
    const checkAccess = vi.fn().mockResolvedValue(new Map());

    const writable = await getWritableMailingListUids(req, { checkAccess } as unknown as AccessCheckService, ['list-a']);

    expect(writable.size).toBe(0);
  });
});
