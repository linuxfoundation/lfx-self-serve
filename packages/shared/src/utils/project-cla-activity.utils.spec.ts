// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { ProjectClaActivityEntry } from '../interfaces/cla.interface';
import { formatClaSignedOnInstant } from './cla-view.utils';
import { isEasyClaEventsNextKey, toProjectClaActivityRow } from './project-cla-activity.utils';

describe('isEasyClaEventsNextKey', () => {
  it.each([
    ['base64 with padding', 'eyJldmVudF9pZCI6eyJTIjoiYWJjIn19'],
    ['base64 with + and /', 'ab+cd/ef=='],
    ['the longest accepted key', 'a'.repeat(2048)],
  ])('accepts %s', (_label, raw) => {
    expect(isEasyClaEventsNextKey(raw)).toBe(true);
  });

  it.each([
    ['an empty string', ''],
    ['a key over 2048 characters', 'a'.repeat(2049)],
    ['a space, as a + decoded from a query string becomes', 'ab cd'],
    ['a URL-safe base64 character', 'ab-cd_ef'],
    ['a non-string', 42],
  ])('rejects %s', (_label, raw) => {
    expect(isEasyClaEventsNextKey(raw)).toBe(false);
  });
});

describe('toProjectClaActivityRow', () => {
  const ENTRY: ProjectClaActivityEntry = {
    id: 'e-1',
    when: '2026-12-01T10:00:00Z',
    actor: 'Sample Admin',
    summary: 'Sample Admin added a GitHub organization.',
    companyName: 'Example Corp',
    projectName: 'Sample Project',
    claGroupName: 'Synthetic CLA Group',
  };

  it('labels the time in the given zone and keeps the text as it came', () => {
    expect(toProjectClaActivityRow(ENTRY, 'UTC')).toEqual({
      entry: ENTRY,
      whenLabel: formatClaSignedOnInstant(ENTRY.when, 'UTC'),
      actor: 'Sample Admin',
      summary: 'Sample Admin added a GitHub organization.',
      companyName: 'Example Corp',
      projectName: 'Sample Project',
      claGroupName: 'Synthetic CLA Group',
    });
  });

  it('shows an em dash for a missing time, actor, summary, company, project or CLA Group', () => {
    const row = toProjectClaActivityRow({ ...ENTRY, when: '', actor: null, summary: ' ', companyName: '', projectName: '', claGroupName: '' });

    expect([row.whenLabel, row.actor, row.summary, row.companyName, row.projectName, row.claGroupName]).toEqual(['—', '—', '—', '—', '—', '—']);
  });
});
