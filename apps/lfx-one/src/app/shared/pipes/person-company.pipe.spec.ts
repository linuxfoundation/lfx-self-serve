// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PersonCompanyPipe } from './person-company.pipe';

describe('PersonCompanyPipe', () => {
  const pipe = new PersonCompanyPipe();

  it.each([
    ['Example Company', 'Example Company'],
    ['Individual - No Account', null],
    ['', null],
    [null, null],
    [undefined, null],
  ])('shows %j as %j', (companyName, expected) => {
    expect(pipe.transform(companyName)).toBe(expected);
  });
});
