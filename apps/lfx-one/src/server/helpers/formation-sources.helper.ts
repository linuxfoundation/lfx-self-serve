// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_MAILING_LIST_UID_REGEX, FORMATION_RECORD_ERROR_MESSAGES, FORMATION_SOURCES_EDITABLE_KEYS, UUID_REGEX } from '@lfx-one/shared/constants';
import { nullifyEmptyStrings } from '@lfx-one/shared/utils';

import { ServiceValidationError } from '../errors';

import type { UpdateFormationSourcesRequest } from '@lfx-one/shared/interfaces';

const INVALID = FORMATION_RECORD_ERROR_MESSAGES.invalidValue;

/** The accepted shape per marker: a committee uid is a UUID, a mailing list uid is any id (v1 lists use a numeric one). */
const UID_SHAPE: Record<(typeof FORMATION_SOURCES_EDITABLE_KEYS)[number], RegExp> = {
  formation_committee_uid: UUID_REGEX,
  formation_mailing_list_uid: FORMATION_MAILING_LIST_UID_REGEX,
};

/**
 * Validates a formation-sources body before any upstream call and returns only the recognised keys. A committee value is a UUID and a mailing list value is an id of
 * letters, digits, `.`, `_` and `-` (v1 lists use a numeric one); either may be an empty
 * string (null counts as empty) to clear the marker. Throws {@link ServiceValidationError} (400) for anything else, an unknown key,
 * or a body with no recognised key.
 */
export function validateFormationSourcesBody(body: unknown): UpdateFormationSourcesRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw ServiceValidationError.forField('body', INVALID);
  }

  const input = body as Record<string, unknown>;
  const editable: readonly string[] = FORMATION_SOURCES_EDITABLE_KEYS;
  const unknownKey = Object.keys(input).find((key) => !editable.includes(key));
  if (unknownKey) {
    throw ServiceValidationError.forField(unknownKey, INVALID);
  }

  const result: Record<string, string> = {};
  for (const key of FORMATION_SOURCES_EDITABLE_KEYS) {
    if (!(key in input)) continue;
    const value = input[key];
    if (value === null) {
      result[key] = '';
      continue;
    }
    if (typeof value !== 'string') {
      throw ServiceValidationError.forField(key, INVALID);
    }
    const trimmed = value.trim();
    if (trimmed !== '' && !UID_SHAPE[key].test(trimmed)) {
      throw ServiceValidationError.forField(key, INVALID);
    }
    result[key] = trimmed;
  }

  if (Object.keys(result).length === 0) {
    throw ServiceValidationError.forField('body', INVALID);
  }
  return result as UpdateFormationSourcesRequest;
}

/**
 * Applies the edits to the stored project settings. Upstream's settings `PUT` is a full replace, so everything stored goes back
 * unchanged. Two details matter for the markers: a marker the caller did not touch is left exactly as stored (an unset marker stays
 * absent, and an absent key keeps the stored value upstream), and a cleared marker is sent as an empty string. It must not be null:
 * upstream reads null as "omitted", which keeps the stored value instead of clearing it.
 */
export function applyFormationSources(stored: Record<string, unknown>, edits: UpdateFormationSourcesRequest): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...nullifyEmptyStrings(stored) };
  for (const key of FORMATION_SOURCES_EDITABLE_KEYS) {
    if (key in edits) {
      merged[key] = edits[key] as string;
    } else if (merged[key] === null) {
      // A null marker read back from upstream means not set; drop the key so it stays absent.
      delete merged[key];
    }
  }
  return merged;
}
