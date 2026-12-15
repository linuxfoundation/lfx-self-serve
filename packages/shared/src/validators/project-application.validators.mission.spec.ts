// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { projectApplicationMissionValidator } from './project-application.validators';

const PREFIX = 'The mission of the project is to ';

describe('projectApplicationMissionValidator (#7153)', () => {
  const validate = (value: unknown) => projectApplicationMissionValidator(PREFIX)({ value } as AbstractControl);

  it.each([PREFIX, PREFIX.trim(), `  ${PREFIX.toUpperCase()}  `])('reports required for the bare prefix %j', (value) => {
    expect(validate(value)).toEqual({ required: true });
  });

  it.each(['', 'Build shared tooling.', `${PREFIX}build shared tooling.`, null])('passes %j', (value) => {
    expect(validate(value)).toBeNull();
  });
});
