// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { PROJECT_CLA_ERROR_CODES } from '@lfx-one/shared/constants';
import type { ProjectClaGroupDetailPageState } from '@lfx-one/shared/interfaces';

export type ProjectClaFailureState = { kind: 'loading' } | { kind: 'not-available' } | { kind: 'no-access' } | { kind: 'unavailable' };

const NOT_FOUND_CODES: ReadonlySet<string> = new Set([PROJECT_CLA_ERROR_CODES.claGroupNotInProject, PROJECT_CLA_ERROR_CODES.notFound]);

function errorCode(error: HttpErrorResponse): unknown {
  return (error.error as { code?: unknown } | null)?.code;
}

/** The state a failed EasyCLA read leaves the list and the detail page in. */
export function projectClaFailureState(error: unknown, isBrowser: boolean): ProjectClaFailureState {
  if (error instanceof HttpErrorResponse) {
    const code = errorCode(error);
    // The browser guard has already let this user in, so a server refusal here must stay retryable.
    if (code === PROJECT_CLA_ERROR_CODES.lensDisabled) return isBrowser ? { kind: 'unavailable' } : { kind: 'loading' };
    if (code === PROJECT_CLA_ERROR_CODES.projectUnavailable) return { kind: 'not-available' };
    if (error.status === 403) return { kind: 'no-access' };
  }
  return { kind: 'unavailable' };
}

/** As `projectClaFailureState`, plus "not found" for a group that is not the project's or an id that is not a CLA Group id. */
export function projectClaGroupDetailFailureState(error: unknown, isBrowser: boolean): ProjectClaGroupDetailPageState {
  if (error instanceof HttpErrorResponse) {
    const code = errorCode(error);
    if ((typeof code === 'string' && NOT_FOUND_CODES.has(code)) || error.status === 400) return { kind: 'not-found' };
  }
  return projectClaFailureState(error, isBrowser);
}
