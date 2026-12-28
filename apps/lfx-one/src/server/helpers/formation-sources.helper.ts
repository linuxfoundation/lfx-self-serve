// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  FORMATION_LEAD_EMAIL_MAX_LENGTH,
  FORMATION_LEAD_EMAIL_REGEX,
  FORMATION_LEAD_NAME_MAX_LENGTH,
  FORMATION_RECORD_ERROR_MESSAGES,
  FORMATION_SOURCE_UID_SHAPE,
  FORMATION_SOURCES_EDITABLE_KEYS,
} from '@lfx-one/shared/constants';
import { nullifyEmptyStrings } from '@lfx-one/shared/utils';

import { ServiceValidationError } from '../errors';

import type { FormationLeadContact, UpdateFormationSourcesRequest } from '@lfx-one/shared/interfaces';

const INVALID = FORMATION_RECORD_ERROR_MESSAGES.invalidValue;

/**
 * Validates a formation-sources body before any upstream call and returns only the recognised keys. A committee value is a UUID and a mailing list value is an id of
 * letters, digits, `.`, `_` and `-` (v1 lists use a numeric one); either may be an empty
 * string (null counts as empty) to clear the marker. `formation_lead` is `{}` to clear, or a non-blank name with a valid email. Throws {@link ServiceValidationError} (400) for anything else, an unknown key,
 * or a body with no recognised key.
 */
export function validateFormationSourcesBody(body: unknown): UpdateFormationSourcesRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw ServiceValidationError.forField('body', INVALID);
  }

  const input = body as Record<string, unknown>;
  const editable: readonly string[] = FORMATION_SOURCES_EDITABLE_KEYS;
  const unknownKey = Object.keys(input).find((key) => !editable.includes(key) && key !== 'formation_lead');
  if (unknownKey) {
    throw ServiceValidationError.forField(unknownKey, INVALID);
  }

  const result: Record<string, unknown> = {};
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
    if (trimmed !== '' && !FORMATION_SOURCE_UID_SHAPE[key].test(trimmed)) {
      throw ServiceValidationError.forField(key, INVALID);
    }
    result[key] = trimmed;
  }

  if ('formation_lead' in input) {
    result['formation_lead'] = validateFormationLead(input['formation_lead']);
  }

  if (Object.keys(result).length === 0) {
    throw ServiceValidationError.forField('body', INVALID);
  }
  return result as UpdateFormationSourcesRequest;
}

/**
 * Applies the edits to the stored project settings. The Formation Lead is replaced only when sent, and `{}` goes through as is,
 * which is how upstream clears it. Upstream's settings `PUT` is a full replace, so everything stored goes back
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
  if (edits.formation_lead) {
    merged['formation_lead'] = edits.formation_lead;
  }
  return merged;
}

function validateFormationLead(value: unknown): FormationLeadContact | Record<string, never> {
  const invalid = () => ServiceValidationError.forField('formation_lead', INVALID);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw invalid();
  }

  const input = value as Record<string, unknown>;
  if (Object.keys(input).length === 0) {
    return {};
  }
  if (Object.keys(input).some((key) => key !== 'name' && key !== 'email') || typeof input['name'] !== 'string' || typeof input['email'] !== 'string') {
    throw invalid();
  }

  const name = input['name'].trim();
  const email = input['email'].trim();
  if (!name || name.length > FORMATION_LEAD_NAME_MAX_LENGTH || email.length > FORMATION_LEAD_EMAIL_MAX_LENGTH || !FORMATION_LEAD_EMAIL_REGEX.test(email)) {
    throw invalid();
  }
  return { name, email };
}
