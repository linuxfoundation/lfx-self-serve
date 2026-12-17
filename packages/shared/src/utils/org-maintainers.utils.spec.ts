// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { orgMaintainersUrlParam, parseOrgMaintainersFilter } from './org-maintainers.utils';

// lfx-self-serve#7359 — People → Contributors Maintainers filter.
describe('parseOrgMaintainersFilter', () => {
  it.each(['all', 'only'] as const)('reads %s', (value) => {
    expect(parseOrgMaintainersFilter(value)).toBe(value);
  });

  it.each([null, undefined, '', 'Only', 'true', 'maintainers'])('reads %s as not allowed', (value) => {
    expect(parseOrgMaintainersFilter(value)).toBeNull();
  });
});

describe('orgMaintainersUrlParam', () => {
  it('drops the default (all contributors) and keeps only', () => {
    expect(orgMaintainersUrlParam('all')).toBeNull();
    expect(orgMaintainersUrlParam('only')).toBe('only');
  });
});
