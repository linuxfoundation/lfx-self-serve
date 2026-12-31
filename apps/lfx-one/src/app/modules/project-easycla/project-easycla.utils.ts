// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_NOT_FOUND_CODES,
  PROJECT_CLA_WIZARD_ERRORS,
  PROJECT_GITHUB_ORG_COPY,
  PROJECT_GITLAB_GROUP_COPY,
} from '@lfx-one/shared/constants';
import type {
  Project,
  ProjectClaFailureState,
  ProjectClaGroupDetailPageState,
  ProjectClaWizardCreateFailure,
  ProjectClaWizardPageState,
} from '@lfx-one/shared/interfaces';
import { githubOrgRejectionCopy, gitlabGroupRejectionCopy } from '@lfx-one/shared/utils';

export function projectNotActiveDetail(project: Project): string {
  return `${project.name} is ${project.stage || 'not Active'}.`;
}

export function projectClaFailureState(error: unknown): ProjectClaFailureState {
  if (error instanceof HttpErrorResponse) {
    const code = (error.error as { code?: unknown } | null)?.code;
    // The browser guard has already let this user in, so a server refusal here must stay retryable.
    if (code === PROJECT_CLA_ERROR_CODES.lensDisabled) return { kind: 'unavailable' };
    if (code === PROJECT_CLA_ERROR_CODES.projectUnavailable) return { kind: 'not-available' };
    if (error.status === 403) return { kind: 'no-access' };
  }
  return { kind: 'unavailable' };
}

/**
 * The wizard has no "not available" page: the guard let the user in, so anything but a refusal stays retryable.
 * Two answers are refusals: a 403, and a 409 where the server says why this project cannot have the wizard.
 */
export function projectClaWizardFailureState(error: unknown): ProjectClaWizardPageState {
  if (!(error instanceof HttpErrorResponse)) return { kind: 'unavailable' };
  if (error.status === 403) return { kind: 'no-access' };
  const body = error.error as { code?: unknown; error?: unknown } | null;
  if (error.status === 409 && body?.code === PROJECT_CLA_ERROR_CODES.rejected && typeof body.error === 'string' && body.error) {
    return { kind: 'refused', detail: body.error };
  }
  return { kind: 'unavailable' };
}

/**
 * What a refused or failed create means for the wizard. A name taken, or projects that changed in the meantime, are things the user can fix.
 * No answer, `502` and `504` may mean the CLA Group exists all the same, so their text sends the user to the list first.
 */
export function projectClaCreateFailure(error: unknown): ProjectClaWizardCreateFailure {
  if (!(error instanceof HttpErrorResponse)) return { kind: 'failed', message: PROJECT_CLA_WIZARD_ERRORS.createFailed };
  const body = error.error as { code?: unknown; error?: unknown } | null;
  const code = body?.code;
  if (code === PROJECT_CLA_ERROR_CODES.claGroupNameTaken) return { kind: 'name-taken' };
  if (code === PROJECT_CLA_ERROR_CODES.claGroupProjectTaken) return { kind: 'projects-changed', message: PROJECT_CLA_WIZARD_ERRORS.projectTaken };
  // The lens refuses a selection its fresh project list no longer allows, for example a Project Group whose project got a CLA Group.
  if (code === PROJECT_CLA_ERROR_CODES.rejected && body?.error === PROJECT_CLA_WIZARD_ERRORS.selectionInvalid) {
    return { kind: 'projects-changed', message: PROJECT_CLA_WIZARD_ERRORS.selectionInvalid };
  }
  if (error.status === 403) return { kind: 'no-access' };
  const unconfirmed = error.status === 0 || error.status === 502 || error.status === 504;
  return { kind: 'failed', message: unconfirmed ? PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed : PROJECT_CLA_WIZARD_ERRORS.createFailed };
}

/** The server's own wording for a refused edit of a CLA Group, which is never EasyCLA's raw text. Anything else gets the action's message. */
export function projectClaEditErrorCopy(error: unknown, fallback: string): string {
  if (error instanceof HttpErrorResponse && error.status !== 400) {
    const body = error.error as { error?: unknown } | null;
    if (typeof body?.error === 'string' && body.error !== '') return body.error;
  }
  return fallback;
}

export function githubOrgAddErrorCopy(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { code?: unknown; error?: unknown } | null;
    if (body?.code === PROJECT_CLA_ERROR_CODES.rejected) return githubOrgRejectionCopy(typeof body.error === 'string' ? body.error : null);
    if (error.status === 400) return PROJECT_GITHUB_ORG_COPY.rejectedFallback;
  }
  return PROJECT_GITHUB_ORG_COPY.addFailed;
}

export function gitlabGroupAddErrorCopy(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { code?: unknown; error?: unknown } | null;
    if (body?.code === PROJECT_CLA_ERROR_CODES.rejected) return gitlabGroupRejectionCopy(typeof body.error === 'string' ? body.error : null);
    if (error.status === 400) return PROJECT_GITLAB_GROUP_COPY.rejectedFallback;
  }
  return PROJECT_GITLAB_GROUP_COPY.addFailed;
}

export function projectClaGroupDetailFailureState(error: unknown): ProjectClaGroupDetailPageState {
  if (error instanceof HttpErrorResponse) {
    const code = (error.error as { code?: unknown } | null)?.code;
    if ((typeof code === 'string' && PROJECT_CLA_NOT_FOUND_CODES.has(code)) || error.status === 400) return { kind: 'not-found' };
  }
  return projectClaFailureState(error);
}
