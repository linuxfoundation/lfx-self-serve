// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * True when a Snowflake error indicates the referenced table/view doesn't exist (or isn't
 * authorized) yet — the expected shape for a not-yet-deployed dbt model, distinct from a
 * malformed query (e.g. a wrong column name) against a table that does exist. Extracted from
 * `SnowflakeService.isMissingObjectError` so callers — including specs — can depend on the real
 * predicate instead of a hand-copied regex that can drift silently.
 *
 * Pass `expectedObject` to ask the narrower question "is THIS object the missing one?" — enough to
 * choose a fallback tier, and enough to keep a missing core table out of a caller's exemption.
 */
export function isMissingObjectError(error: unknown, expectedObject?: string): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const isMissingObject = /does not exist or not authorized/i.test(message);
  if (!isMissingObject || !expectedObject) {
    return isMissingObject;
  }

  // Snowflake names the object it blames. Without a name there is nothing to match, so the caller's
  // narrower expectation is not met and the error keeps its normal failure handling.
  const objectMatch = /\b(?:object|table|view|schema|database)\s+(?:'([^']+)'|"([^"]+)"|([^\s,;]+?))\s+does not exist or not authorized/i.exec(message);
  const blamedObject = objectMatch?.[1] ?? objectMatch?.[2] ?? objectMatch?.[3];
  if (!blamedObject) {
    return false;
  }

  // Compare on the qualified name's last segment so a caller can name the table alone, but require a
  // dot at the boundary: `FOO.BAR_REGISTRATIONS` must not satisfy an expectation of `REGISTRATIONS`.
  const actual = blamedObject.replace(/"/g, '').toUpperCase();
  const expected = expectedObject.replace(/"/g, '').toUpperCase();
  return actual === expected || actual.endsWith(`.${expected}`);
}

/**
 * True when the local connection pool refused the query because every connection was busy and its
 * waiting queue was already full (generic-pool's `acquire`). The query never reached Snowflake, so
 * this is backpressure from this process, not evidence that Snowflake is unhealthy. Acquire timeouts
 * are deliberately excluded: they also occur when Snowflake is unreachable and no connection can be
 * created, which the circuit breaker must still see.
 */
export function isPoolQueueFullError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /max waitingClients count exceeded/i.test(message);
}

/**
 * True when Snowflake rejects an out-of-range `LIMIT` (002010) or `OFFSET` (002011) row count.
 * `LIMIT`/`OFFSET` are interpolated literals, so this error is caused by the request rather than by
 * Snowflake being unhealthy. Kept although `isStatementFaultError` now covers class-42/22 errors too, because it
 * also matches on the code or message alone. Lost-access errors (`isAccessLossError`) must still reach the breaker.
 */
export function isInvalidRowCountError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const errorCode = typeof error === 'object' && error !== null && 'code' in error ? String(error.code ?? '') : '';
  const normalizedErrorCode = errorCode.replace(/^0+/, '');
  return normalizedErrorCode === '2010' || normalizedErrorCode === '2011' || /invalid row count '[^']*' in (?:limit|result offset) clause/i.test(message);
}

/**
 * True when Snowflake cannot recognize a Date/Time/Timestamp/Numeric/Boolean value, typically from a
 * malformed request bind. These are value faults, not availability failures. Matches only this error
 * family (or the confirmed numeric code 100038) on the message or code alone; `isStatementFaultError` covers other
 * compilation and data errors, and authentication and lost-access errors still count.
 */
export function isValueConversionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const errorCode = typeof error === 'object' && error !== null && 'code' in error ? String(error.code ?? '') : '';
  const normalizedErrorCode = errorCode.replace(/^0+/, '');
  return normalizedErrorCode === '100038' || /\b(?:date|time|timestamp|numeric value|boolean value) '[^']*' is not recognized/i.test(message);
}

/**
 * True when Snowflake rejects a column reference, optionally for one expected identifier. Snowflake names the
 * reference as written, so an aliased column (`r.IS_CDP_TEAM_MEMBER`) comes back qualified (`'R.IS_CDP_TEAM_MEMBER'`):
 * quotes are stripped and a qualified name matches on its last part.
 */
export function isInvalidIdentifierError(error: unknown, expectedIdentifier?: string): boolean {
  const message = error instanceof Error ? error.message : String(error);
  let errorCode = '';
  if (typeof error === 'object' && error !== null && 'code' in error) {
    errorCode = String((error as { code?: unknown }).code ?? '');
  }
  const normalizedErrorCode = errorCode.replace(/^0+/, '');
  const isInvalidIdentifier = /invalid identifier/i.test(message) || /\berror code:\s*0*904\b/i.test(message) || normalizedErrorCode === '904';
  if (!isInvalidIdentifier || !expectedIdentifier) {
    return isInvalidIdentifier;
  }

  const identifierMatch = /invalid identifier\s+(?:'([^']+)'|"([^"]+)"|([^\s,;]+))/i.exec(message);
  const actual = (identifierMatch?.[1] ?? identifierMatch?.[2] ?? identifierMatch?.[3])?.replace(/["']/g, '').toUpperCase();
  const expected = expectedIdentifier.replace(/["']/g, '').toUpperCase();
  return actual !== undefined && (actual === expected || actual.endsWith(`.${expected}`));
}

/**
 * True when an error can mean the service lost access to Snowflake objects or compute, rather than that one
 * statement was wrong: an object that "does not exist or not authorized" (002003 / 42S02, which is also how a
 * revoked GRANT reads), insufficient privileges (003001 / 42501), a session with no current database or schema
 * (090105 / 090106, which can mean a revoked USAGE grant), no usable warehouse (000606), or a resource monitor stopping the
 * warehouse. Matched on the code, the SQLSTATE and the message, so a missing field can't hide one.
 * These keep counting toward the circuit breaker even though Snowflake reports some of them as SQL errors.
 */
export function isAccessLossError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const fields = typeof error === 'object' && error !== null ? (error as { code?: unknown; sqlState?: unknown }) : {};
  const errorCode = String(fields.code ?? '').replace(/^0+/, '');
  const sqlState = typeof fields.sqlState === 'string' ? fields.sqlState.toUpperCase() : '';
  return (
    errorCode === '2003' ||
    errorCode === '3001' ||
    errorCode === '606' ||
    errorCode === '90105' ||
    errorCode === '90106' ||
    sqlState === '42S02' ||
    sqlState === '42501' ||
    /does not exist or not authorized|insufficient privileges|no active warehouse|resource monitor|does not have a current (?:database|schema)/i.test(message)
  );
}

/**
 * True when Snowflake executed nothing because the statement itself was rejected: a compilation error (SQLSTATE
 * class 42, such as a syntax error or an invalid identifier) or a data exception (class 22, such as an
 * unconvertible value, a division by zero or an out-of-range row count). The statement's text or binds caused
 * it, so it says nothing about Snowflake's health and must not count toward the circuit breaker.
 *
 * Deliberately conservative, so an unclassified error still counts: it needs the snowflake-sdk
 * `OperationFailedError` that carries the SQLSTATE Snowflake returned, and it excludes `isAccessLossError`.
 * Network, HTTP, authentication, session, timeout, warehouse and pool errors never match.
 */
export function isStatementFaultError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const { name, sqlState } = error as { name?: unknown; sqlState?: unknown };
  if (name !== 'OperationFailedError' || typeof sqlState !== 'string') {
    return false;
  }
  const sqlStateClass = sqlState.slice(0, 2).toUpperCase();
  return (sqlStateClass === '22' || sqlStateClass === '42') && !isAccessLossError(error);
}
