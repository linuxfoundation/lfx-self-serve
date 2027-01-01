// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_WIZARD_ERRORS, PROJECT_GITHUB_ORG_COPY, PROJECT_GITLAB_GROUP_COPY } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import {
  githubOrgAddErrorCopy,
  gitlabGroupAddErrorCopy,
  projectClaFailureState,
  projectClaGroupDetailFailureState,
  projectClaCreateFailure,
  projectClaWizardFailureState,
} from './project-easycla.utils';

function httpError(status: number, code?: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: code ? { code } : null });
}

describe('project EasyCLA failure states', () => {
  describe('projectClaFailureState', () => {
    it.each([
      ['EasyCLA turned off for the user', httpError(404, PROJECT_CLA_ERROR_CODES.lensDisabled), 'unavailable'],
      ['a project with no Salesforce id', httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable), 'not-available'],
      ['a refusal', httpError(403, PROJECT_CLA_ERROR_CODES.forbidden), 'no-access'],
      ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), 'unavailable'],
      ['a non-HTTP error', new Error('bug'), 'unavailable'],
    ])('maps %s to %s', (_case, error, kind) => {
      expect(projectClaFailureState(error)).toEqual({ kind });
    });
  });

  describe('projectClaGroupDetailFailureState (#7227)', () => {
    it.each([
      ['a group of another project', httpError(404, PROJECT_CLA_ERROR_CODES.claGroupNotInProject)],
      ['a group EasyCLA cannot find', httpError(404, PROJECT_CLA_ERROR_CODES.notFound)],
      ['a malformed id', httpError(400)],
    ])('maps %s to not-found', (_case, error) => {
      expect(projectClaGroupDetailFailureState(error)).toEqual({ kind: 'not-found' });
    });

    it('maps everything else as the list does', () => {
      expect(projectClaGroupDetailFailureState(httpError(403, PROJECT_CLA_ERROR_CODES.forbidden))).toEqual({ kind: 'no-access' });
      expect(projectClaGroupDetailFailureState(httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable))).toEqual({ kind: 'not-available' });
    });
  });

  describe('githubOrgAddErrorCopy (#6711)', () => {
    const rejected = (message: unknown): HttpErrorResponse =>
      new HttpErrorResponse({ status: 400, error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: message } });

    it.each([
      ['a name GitHub does not know', rejected('github organization name not found'), 'GitHub organization name not found, please ensure it is correct'],
      ['an organization already in a project', rejected('github organization already exists'), 'GitHub organization already exists in a project'],
      ['another refusal', rejected('something else'), PROJECT_GITHUB_ORG_COPY.rejectedFallback],
      ['a refusal with no message', rejected(undefined), PROJECT_GITHUB_ORG_COPY.rejectedFallback],
      ['our own name check', httpError(400, 'VALIDATION_ERROR'), PROJECT_GITHUB_ORG_COPY.rejectedFallback],
      ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), PROJECT_GITHUB_ORG_COPY.addFailed],
      ['a non-HTTP error', new Error('bug'), PROJECT_GITHUB_ORG_COPY.addFailed],
    ])('maps %s', (_case, error, copy) => {
      expect(githubOrgAddErrorCopy(error)).toBe(copy);
    });
  });

  describe('gitlabGroupAddErrorCopy (#6712)', () => {
    const rejected = (status: number, message: unknown): HttpErrorResponse =>
      new HttpErrorResponse({ status, error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: message } });

    it.each([
      [
        'a group already in another project',
        rejected(409, 'unable to add or update the GitLab Group/Organization - already taken by another project'),
        'GitLab group already exists in another project',
      ],
      ['another refusal', rejected(400, 'unable to add GitLab organization'), PROJECT_GITLAB_GROUP_COPY.rejectedFallback],
      ['a refusal with no message', rejected(400, undefined), PROJECT_GITLAB_GROUP_COPY.rejectedFallback],
      ['our own URL check', httpError(400, 'VALIDATION_ERROR'), PROJECT_GITLAB_GROUP_COPY.rejectedFallback],
      ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), PROJECT_GITLAB_GROUP_COPY.addFailed],
      ['a non-HTTP error', new Error('bug'), PROJECT_GITLAB_GROUP_COPY.addFailed],
    ])('maps %s', (_case, error, copy) => {
      expect(gitlabGroupAddErrorCopy(error)).toBe(copy);
    });
  });
});

describe('projectClaWizardFailureState (#6716)', () => {
  it.each([
    ['a refusal', httpError(403, PROJECT_CLA_ERROR_CODES.forbidden), 'no-access'],
    ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), 'unavailable'],
    ['a project with no Salesforce id', httpError(404, PROJECT_CLA_ERROR_CODES.projectUnavailable), 'unavailable'],
    ['a non-HTTP error', new Error('bug'), 'unavailable'],
  ])('maps %s to %s', (_case, error, kind) => {
    expect(projectClaWizardFailureState(error)).toEqual({ kind });
  });

  it('keeps the reason of a project the server refuses for good', () => {
    const refusal = new HttpErrorResponse({ status: 409, error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: 'Synthetic reason.' } });

    expect(projectClaWizardFailureState(refusal)).toEqual({ kind: 'refused', detail: 'Synthetic reason.' });
  });

  it('stays retryable when a 409 carries no reason to show', () => {
    expect(projectClaWizardFailureState(httpError(409, PROJECT_CLA_ERROR_CODES.rejected))).toEqual({ kind: 'unavailable' });
  });
});

describe('projectClaCreateFailure (#6716)', () => {
  it.each([
    ['a name another CLA Group uses', httpError(409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken), { kind: 'name-taken' }],
    [
      'a project taken in the meantime',
      httpError(409, PROJECT_CLA_ERROR_CODES.claGroupProjectTaken),
      { kind: 'projects-changed', message: PROJECT_CLA_WIZARD_ERRORS.projectTaken },
    ],
    [
      'a selection the fresh project list no longer allows',
      new HttpErrorResponse({ status: 409, error: { code: PROJECT_CLA_ERROR_CODES.rejected, error: PROJECT_CLA_WIZARD_ERRORS.selectionInvalid } }),
      { kind: 'projects-changed', message: PROJECT_CLA_WIZARD_ERRORS.selectionInvalid },
    ],
    ['a refusal', httpError(403, PROJECT_CLA_ERROR_CODES.forbidden), { kind: 'no-access' }],
    ['another refusal by EasyCLA', httpError(409, PROJECT_CLA_ERROR_CODES.rejected), { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createFailed }],
    ['a bad request', httpError(400), { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createFailed }],
    ['an outage', httpError(502, PROJECT_CLA_ERROR_CODES.unavailable), { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed }],
    ['a timeout', httpError(504, PROJECT_CLA_ERROR_CODES.unavailable), { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed }],
    ['no answer at all', httpError(0), { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed }],
    ['a non-HTTP error', new Error('bug'), { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createFailed }],
  ])('reads %s', (_case, error, expected) => {
    expect(projectClaCreateFailure(error)).toEqual(expected);
  });
});
