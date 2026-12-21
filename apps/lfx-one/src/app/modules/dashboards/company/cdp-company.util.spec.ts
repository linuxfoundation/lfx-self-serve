// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { cdpCompanyRedirectPage, cdpCompanyShellEmptyState, cdpReadEmptyState } from './cdp-company.util';

describe('cdpCompanyRedirectPage', () => {
  it.each([
    ['projects', 'projects'],
    ['easycla', 'easycla'],
    ['roi', 'roi'],
    ['memberships', 'overview'],
    ['constructor', 'overview'],
    ['', 'overview'],
    [undefined, 'overview'],
  ])('keeps %j on a merge redirect as %j', (path, expected) => {
    expect(cdpCompanyRedirectPage(path)).toBe(expected);
  });
});

describe('cdpCompanyShellEmptyState', () => {
  it('renders "off by design" in place of a routed page the page does not mark on', () => {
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

describe('cdpReadEmptyState', () => {
  it.each([
    [new HttpErrorResponse({ status: 404, error: { code: 'NOT_FOUND' } }), 'no-company'],
    [new HttpErrorResponse({ status: 503, error: { code: 'ROLE_GRANTS_UNAVAILABLE' } }), 'section-could-not-verify'],
    [new HttpErrorResponse({ status: 503, error: { code: 'SECTION_COULD_NOT_VERIFY' } }), 'section-could-not-verify'],
    [new HttpErrorResponse({ status: 503, error: { code: 'SECTION_COULD_NOT_LOAD' } }), 'section-could-not-load'],
    [new Error('network down'), 'section-could-not-load'],
  ])('maps a failed CDP read to its shared Company Lens empty state (%#)', (error, expected) => {
    expect(cdpReadEmptyState(error)).toBe(expected);
  });
});
