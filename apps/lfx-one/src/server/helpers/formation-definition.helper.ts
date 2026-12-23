// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  FORMATION_DEFINITION_ENUM_VALUES,
  FORMATION_DEFINITION_ERROR_MESSAGES,
  FORMATION_DEFINITION_URL_KEYS,
  FORMATION_DEFINITION_URL_MAX_LENGTH,
} from '@lfx-one/shared/constants';

import { ServiceValidationError } from '../errors';

import type { FormationDefinitionFields } from '@lfx-one/shared/interfaces';

/**
 * Validates a formation-definition body before the upstream call. The write is a full replace, so an absent, null or
 * blank field is left out of the result and upstream clears it. Throws {@link ServiceValidationError} (400) otherwise.
 */
export function validateFormationDefinitionBody(body: unknown): FormationDefinitionFields {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw ServiceValidationError.forField('body', FORMATION_DEFINITION_ERROR_MESSAGES.invalidValue);
  }

  const enums: Record<string, readonly string[]> = FORMATION_DEFINITION_ENUM_VALUES;
  const urlKeys: readonly string[] = FORMATION_DEFINITION_URL_KEYS;
  const result: Record<string, string | boolean> = {};

  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    const isString = Object.hasOwn(enums, key) || urlKeys.includes(key);
    if (!isString && key !== 'has_repositories') {
      throw ServiceValidationError.forField(key, FORMATION_DEFINITION_ERROR_MESSAGES.invalidValue);
    }
    if (value === null || value === undefined) continue;

    if (key === 'has_repositories') {
      if (typeof value !== 'boolean') {
        throw ServiceValidationError.forField(key, FORMATION_DEFINITION_ERROR_MESSAGES.invalidValue);
      }
      result[key] = value;
      continue;
    }

    if (typeof value !== 'string') {
      throw ServiceValidationError.forField(key, FORMATION_DEFINITION_ERROR_MESSAGES.invalidValue);
    }
    const trimmed = value.trim();
    if (!trimmed) continue;

    const valid = urlKeys.includes(key) ? isValidUrl(trimmed) : enums[key].includes(trimmed);
    if (!valid) {
      throw ServiceValidationError.forField(key, FORMATION_DEFINITION_ERROR_MESSAGES.invalidValue);
    }
    result[key] = trimmed;
  }

  return result as FormationDefinitionFields;
}

function isValidUrl(value: string): boolean {
  if (value.length > FORMATION_DEFINITION_URL_MAX_LENGTH) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
