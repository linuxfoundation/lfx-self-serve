// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_LENS_EMPLOYEE_VIEW_ALLOWED_PATHS } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

const isAllowed = (path: string): boolean => ORG_LENS_EMPLOYEE_VIEW_ALLOWED_PATHS.some((pattern) => pattern.test(path));

describe('all employee view allow-list: roi', () => {
  it.each([
    '/roi/summary',
    '/roi/coverage',
    '/roi/annual',
    '/roi/investment-breakdown',
    '/roi/value-drivers',
    '/roi/projects',
    '/roi/projects/synthetic-project',
    '/roi/projects/synthetic-project/annual',
  ])('allows %s', (path) => {
    expect(isAllowed(path)).toBe(true);
  });

  it.each(['/roi', '/roi/other', '/roi/projects/synthetic-project/other', '/people/all'])('refuses %s', (path) => {
    expect(isAllowed(path)).toBe(false);
  });
});
