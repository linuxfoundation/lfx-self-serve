// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PROJECT_CCLA_NEXT_KEY_MAX_LENGTH, PROJECT_CCLA_NEXT_KEY_PATTERN } from '../constants/cla.constants';

export function isEasyClaEventsNextKey(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length <= PROJECT_CCLA_NEXT_KEY_MAX_LENGTH && PROJECT_CCLA_NEXT_KEY_PATTERN.test(raw);
}
