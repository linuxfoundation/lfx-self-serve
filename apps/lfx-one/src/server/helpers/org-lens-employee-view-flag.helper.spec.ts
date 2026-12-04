// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isOrgLensEmployeeViewEnabled } from './org-lens-employee-view-flag.helper';

const ENABLED = 'LFX_ORG_LENS_EMPLOYEE_VIEW_ENABLED';
const req = {} as unknown as Request;

describe('isOrgLensEmployeeViewEnabled', () => {
  beforeEach(() => {
    delete process.env[ENABLED];
  });

  afterEach(() => {
    delete process.env[ENABLED];
  });

  it('is closed when the flag is not set', () => {
    expect(isOrgLensEmployeeViewEnabled(req)).toBe(false);
  });

  it('is open when the flag is on', () => {
    process.env[ENABLED] = 'true';
    expect(isOrgLensEmployeeViewEnabled(req)).toBe(true);
  });
});
