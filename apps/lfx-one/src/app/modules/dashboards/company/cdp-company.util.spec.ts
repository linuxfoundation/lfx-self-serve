// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { cdpCompanyShellEmptyState } from './cdp-company.util';

describe('cdpCompanyShellEmptyState', () => {
  it('renders "off by design" in place of a routed page the server reports off (the Overview behind its flag)', () => {
    expect(cdpCompanyShellEmptyState('ok', true)).toBe('off-by-design');
  });

  it('renders the routed page when it is on', () => {
    expect(cdpCompanyShellEmptyState('ok', false)).toBeNull();
    expect(cdpCompanyShellEmptyState('ok')).toBeNull();
  });

  it('keeps the page-level states ahead of a section that is off', () => {
    expect(cdpCompanyShellEmptyState('no-company', true)).toBe('no-company');
    expect(cdpCompanyShellEmptyState('low-activity-none', true)).toBe('low-activity-none');
  });
});
