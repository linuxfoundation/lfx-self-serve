// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PROJECT_CLA_ERROR_CODES } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { projectClaFailureState, projectClaGroupDetailFailureState } from './project-easycla.utils';

function httpError(status: number, code?: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: code ? { code } : null });
}

describe('project EasyCLA failure states', () => {
  describe('projectClaFailureState', () => {
    it.each([
      ['EasyCLA turned off for the user, in the browser', httpError(404, PROJECT_CLA_ERROR_CODES.lensDisabled), true, 'unavailable'],
      ['EasyCLA turned off for the user, on the server', httpError(404, PROJECT_CLA_ERROR_CODES.lensDisabled), false, 'loading'],
      ['a project with no Salesforce id', httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable), true, 'not-available'],
      ['a refusal', httpError(403, PROJECT_CLA_ERROR_CODES.forbidden), true, 'no-access'],
      ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), true, 'unavailable'],
      ['a non-HTTP error', new Error('bug'), true, 'unavailable'],
    ])('maps %s to %s', (_case, error, isBrowser, kind) => {
      expect(projectClaFailureState(error, isBrowser)).toEqual({ kind });
    });
  });

  describe('projectClaGroupDetailFailureState (#7227)', () => {
    it.each([
      ['a group of another project', httpError(404, PROJECT_CLA_ERROR_CODES.claGroupNotInProject)],
      ['a group EasyCLA cannot find', httpError(404, PROJECT_CLA_ERROR_CODES.notFound)],
      ['a malformed id', httpError(400)],
    ])('maps %s to not-found', (_case, error) => {
      expect(projectClaGroupDetailFailureState(error, true)).toEqual({ kind: 'not-found' });
    });

    it('maps everything else as the list does', () => {
      expect(projectClaGroupDetailFailureState(httpError(403, PROJECT_CLA_ERROR_CODES.forbidden), true)).toEqual({ kind: 'no-access' });
      expect(projectClaGroupDetailFailureState(httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable), true)).toEqual({ kind: 'not-available' });
    });
  });
});
