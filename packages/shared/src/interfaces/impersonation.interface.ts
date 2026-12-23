// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { UiOptionLabelParts } from './uikit.interface';

/**
 * Decoded claims from an LFX access token (JWT payload).
 */
export interface LfxAccessTokenClaims {
  sub: string;
  'http://lfx.dev/claims/email'?: string;
  'http://lfx.dev/claims/username'?: string;
  'http://lfx.dev/claims/can_impersonate'?: boolean;
  exp?: number;
  aud?: string | string[];
  iss?: string;
  [key: string]: unknown;
}

/**
 * Target user information during impersonation
 */
export interface ImpersonationUser {
  sub: string;
  email: string;
  username: string;
  name?: string;
  picture?: string;
}

/**
 * Information about the admin performing impersonation
 */
export interface Impersonator {
  sub: string;
  email: string;
  name: string;
}

/**
 * Request body for starting impersonation
 */
export interface ImpersonationStartRequest {
  targetUser: string;
}

/**
 * Response for impersonation status check
 */
export interface ImpersonationStatusResponse {
  impersonating: boolean;
  targetUser?: ImpersonationUser;
  impersonator?: Impersonator;
}

/**
 * Response after successfully starting impersonation
 */
export interface ImpersonationStartResponse {
  impersonating: boolean;
  targetUser: ImpersonationUser;
}

/**
 * The page-blocking impersonation change in flight; the page reloads once it completes.
 */
export type ImpersonationTransition = 'starting' | 'switching' | 'stopping';

/**
 * What the impersonation dialog is opened with. `switching` is true when the banner opens it to swap the active target
 * rather than start a session.
 */
export interface ImpersonationDialogData {
  switching?: boolean;
}

/**
 * One row of the impersonation picker: the person, the name the row and the field show, and that name split around the
 * typed text, which the row shows in weight 500.
 */
export interface ImpersonationPickerRow {
  person: ImpersonationSuggestion;
  label: string;
  labelParts: UiOptionLabelParts;
}

/**
 * A person offered by the impersonation picker, from the directory search or the recents list.
 * `targetUser` is the string the start request sends.
 */
export interface ImpersonationSuggestion {
  targetUser: string;
  email: string;
  username: string;
  name?: string;
  picture?: string;
}

/**
 * A previously impersonated profile, persisted client-side for quick re-selection.
 */
export interface RecentImpersonation extends ImpersonationSuggestion {
  lastUsedAt: number;
}

/**
 * One user as returned by the auth-service `lfx.auth-service.user.search` reply. `username` is the LFID; `email`
 * is present only when the identity provider has verified it.
 */
export interface ImpersonationUserSearchResult {
  user_id: string;
  username: string;
  name?: string;
  email?: string;
}

/**
 * Response of `GET /api/impersonate/users`: the people the picker can offer, best match first.
 */
export interface ImpersonationUserSearchResponse {
  results: ImpersonationSuggestion[];
}
