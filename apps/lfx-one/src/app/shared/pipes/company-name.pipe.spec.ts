// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CompanyNamePipe } from './company-name.pipe';

describe('CompanyNamePipe', () => {
  const pipe = new CompanyNamePipe();

  it.each([
    [{ name: 'Example Company' }, 'Example Company'],
    [{ name: 'Individual - No Account' }, 'No company'],
    [{ name: '' }, ''],
    [null, ''],
    [undefined, ''],
  ])('shows %j as %j', (organization, expected) => {
    expect(pipe.transform(organization)).toBe(expected);
  });
});
