// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MicroserviceError } from '../errors';

/** What the rejected deadline reports about the lookup it was guarding. */
export interface LookupDeadlineContext {
  /** Human-readable subject for the error message, e.g. "Affiliation lookup". */
  readonly subject: string;
  /** `logger.startOperation` name, carried onto the error for triage. */
  readonly operation: string;
  /** Owning service, carried onto the error for triage. */
  readonly service: string;
  /** Error code for expiry; the rejection path appends `_FAILED` in place of `_TIMEOUT`. */
  readonly timeoutCode: string;
  readonly failureCode: string;
}

/**
 * Caps an optional enrichment lookup at `timeoutMs`, following `OrganizationService.withCdpTimeout`.
 *
 * Both employer-affiliation routes (#4225 and #4314) read CDP and then the warehouse to pick between
 * two empty-state wordings. Neither answer is worth holding a request open indefinitely: #4225 rides
 * the page-blocking role-grants response, and #4314 holds an Express handler, a CDP call and a
 * Snowflake connection that the client has its own, shorter patience for. Expiry is reported as a
 * failed lookup by each caller, which degrades to an honest wording rather than to an error page.
 *
 * The underlying request is not cancelled; it is simply no longer waited on.
 */
export function withLookupDeadline<T>(lookup: Promise<T>, timeoutMs: number, context: LookupDeadlineContext): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new MicroserviceError(`${context.subject} exceeded ${timeoutMs}ms budget`, 504, context.timeoutCode, {
            operation: context.operation,
            service: context.service,
          })
        ),
      timeoutMs
    );
    lookup.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(
          error instanceof Error
            ? error
            : new MicroserviceError(`${context.subject} rejected: ${String(error)}`, 500, context.failureCode, {
                operation: context.operation,
                service: context.service,
              })
        );
      }
    );
  });
}
