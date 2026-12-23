// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_DEFINITION_ENUM_VALUES, FORMATION_DEFINITION_URL_MAX_LENGTH } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { validateFormationDefinitionBody } from './formation-definition.helper';

describe('validateFormationDefinitionBody', () => {
  it('returns the trimmed fields', () => {
    expect(
      validateFormationDefinitionBody({
        software_license: ' MIT ',
        governance_document_url: 'https://cascade-data.example/governance',
        has_repositories: false,
      })
    ).toEqual({ software_license: 'MIT', governance_document_url: 'https://cascade-data.example/governance', has_repositories: false });
  });

  it('leaves out null and blank fields, which clears them upstream', () => {
    expect(validateFormationDefinitionBody({ software_license: '', data_license: null, contribution_agreement_url: '  ', has_repositories: null })).toEqual({});
  });

  it.each(Object.entries(FORMATION_DEFINITION_ENUM_VALUES))('accepts every listed %s value', (key, values) => {
    for (const value of values) {
      expect(validateFormationDefinitionBody({ [key]: value })).toEqual({ [key]: value });
    }
  });

  it.each([
    ['a non-object', 'nope'],
    ['an array', []],
    ['an unknown key', { uid: 'project-1' }],
    ['a prototype key', { toString: 'x' }],
    ['an unlisted license', { software_license: 'WTFPL' }],
    ['a non-string license', { data_license: 1 }],
    ['a non-boolean has_repositories', { has_repositories: 'yes' }],
    ['a non-http URL', { governance_document_url: 'ftp://cascade-data.example' }],
    ['a relative URL', { contribution_agreement_url: '/agreement' }],
    ['an oversized URL', { governance_document_url: `https://cascade-data.example/${'a'.repeat(FORMATION_DEFINITION_URL_MAX_LENGTH)}` }],
  ])('rejects %s with a 400', (_label, body) => {
    expect(() => validateFormationDefinitionBody(body)).toThrow(expect.objectContaining({ statusCode: 400 }));
  });
});
