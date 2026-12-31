// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * What a rejected lookup deadline reports about the lookup it was guarding.
 *
 * Shared by both employer-affiliation routes (#4225 and #4314) through
 * `withLookupDeadline`, so the two report expiry and failure the same way.
 */
export interface LookupDeadlineContext {
  /** Human-readable subject for the error message, e.g. "Affiliation lookup". */
  readonly subject: string;
  /** `logger.startOperation` name, carried onto the error for triage. */
  readonly operation: string;
  /** Owning service, carried onto the error for triage. */
  readonly service: string;
  /** Error code for expiry. */
  readonly timeoutCode: string;
  /** Error code for a non-`Error` rejection from the lookup itself. */
  readonly failureCode: string;
}
