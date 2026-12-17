// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';

// validation.helper.ts's OTHER exports (query-param validators unrelated to getStringQueryParam)
// import `@lfx-one/shared/utils` for `resolvePeriodRange` — that barrel transitively pulls
// Angular (`@angular/common`'s `PlatformLocation`), which fails to JIT-compile outside an Angular
// test bed (confirmed directly: importing this module without this mock throws "JIT compilation
// failed for injectable PlatformLocation"). `@lfx-one/shared/constants` does NOT need mocking — it
// is plain-Node-safe by invariant; see `packages/shared/src/constants/index.spec.ts`, the single
// source of truth for that guarantee — and should not be mocked here regardless: a well-intentioned
// partial stub (e.g. faking the `AKRITES_*` arrays this file's other exports read at module scope
// with `[]`) doesn't even throw, it just silently empties out those exports' real allow-lists —
// worse than the loud failure an entirely-missing stub would produce. getStringQueryParam itself
// has zero dependency on either import; the `utils` mock below exists solely to let the module
// load. `weekly-brief.controller.spec.ts` also now loads the real `getStringQueryParam` (via the
// same `importOriginal` pattern, real `constants` included), so this is no longer the only place
// it runs — but it's still the one place its narrowing behavior (string | string[] | ParsedQs |
// undefined -> string | undefined) is directly, exhaustively pinned by name.
vi.mock('@lfx-one/shared/utils', () => ({}));

import { MAX_SNOWFLAKE_PAGINATION_PAGE } from '@lfx-one/shared/constants';

import { ServiceValidationError } from '../errors';
import {
  clampInteger,
  getStringQueryParam,
  getValidatedIsoDateQueryParam,
  parseOffsetPagination,
  validateFoundationUidParameter,
  validateItemKeyParameter,
  getRequestedFoundationSlug,
} from './validation.helper';

describe('validateItemKeyParameter', () => {
  const req = {} as any;
  const options = { operation: 'test_operation' };

  it('accepts a snake_case item key', () => {
    const next = vi.fn();
    expect(validateItemKeyParameter('domain_dns', req, next, options)).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a hyphenated key shape (the pre-GH-2267 e2e fixture grammar) with a 400 validation error', () => {
    const next = vi.fn();
    expect(validateItemKeyParameter('domain-and-dns-transfer', req, next, options)).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it('rejects a non-string value', () => {
    const next = vi.fn();
    expect(validateItemKeyParameter(undefined, req, next, options)).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('validateFoundationUidParameter', () => {
  const req = {} as any;
  const options = { operation: 'test_operation' };

  it('accepts an absent value — unscoped root is valid', () => {
    const next = vi.fn();
    expect(validateFoundationUidParameter(undefined, req, next, options)).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('accepts a valid project uid', () => {
    const next = vi.fn();
    expect(validateFoundationUidParameter('aaif-uid-1', req, next, options)).toBe(true);
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a value with invalid characters (e.g. a space) with a 400 validation error', () => {
    const next = vi.fn();
    expect(validateFoundationUidParameter('has a space', req, next, options)).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error.statusCode).toBe(400);
  });

  it('rejects a non-string value (e.g. a repeated query param parsed as an array)', () => {
    const next = vi.fn();
    expect(validateFoundationUidParameter(['a', 'b'], req, next, options)).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('rejects a value over the 128-character length cap', () => {
    const next = vi.fn();
    expect(validateFoundationUidParameter('a'.repeat(129), req, next, options)).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('getStringQueryParam', () => {
  it('returns the string value for a plain query param', () => {
    expect(getStringQueryParam({ query: { x: 'y' } } as any, 'x')).toBe('y');
  });

  it('narrows a repeated-key array to undefined — express parses ?x=y&x=y into x: string[], not the first value', () => {
    expect(getStringQueryParam({ query: { x: ['y', 'y'] } } as any, 'x')).toBeUndefined();
  });

  it('narrows an absent key to undefined', () => {
    expect(getStringQueryParam({ query: {} } as any, 'x')).toBeUndefined();
  });

  it('narrows a nested-object value to undefined — express parses ?x[a]=b into x: ParsedQs, not a string', () => {
    expect(getStringQueryParam({ query: { x: { a: 'b' } } } as any, 'x')).toBeUndefined();
  });
});

describe('getValidatedIsoDateQueryParam', () => {
  const req = (value: unknown): Request => ({ query: { startDateFrom: value } }) as unknown as Request;

  it.each([undefined, '', ['a', 'b'], { nested: 'x' }])('treats %j as absent', (value) => {
    expect(getValidatedIsoDateQueryParam(req(value), 'startDateFrom', 'get_my_events')).toBeUndefined();
  });

  it.each([
    '2026-10-01',
    '2026-10-01T04:00:00.000Z',
    '2026-10-01T04:00:00Z',
    '2026-12-31T23:59:59.999Z',
    '2024-02-29',
    '2000-02-29',
    '0099-10-01',
    '0000-02-29',
  ])('preserves the valid date %s', (value) => {
    expect(getValidatedIsoDateQueryParam(req(value), 'startDateFrom', 'get_my_events')).toBe(value);
  });

  it.each([
    'x',
    '2026-02-31',
    '2026-02-29',
    '1900-02-29',
    '2026-00-01',
    '2026-13-01',
    '2026-10-00',
    '2026-04-31',
    '2026-10-01T25:00:00Z',
    '2026-10-01T24:00:00Z',
    '2026-10-01T04:60:00Z',
    '2026-10-01T04:00:60Z',
    '2026-10-01T04:00:00+05:00',
    '2026-10-01 04:00:00',
    '2026-10-01T04:00:00.1Z',
    '2026-10-01T04:00:00.12Z',
    '2026-10-01T04:00:00.1234Z',
    ' 2026-10-01',
    '2026-10-01\n',
  ])('rejects %j with a field-specific 400', (value) => {
    expect(() => getValidatedIsoDateQueryParam(req(value), 'startDateFrom', 'get_my_events')).toThrow(ServiceValidationError);
    expect(() => getValidatedIsoDateQueryParam(req(value), 'startDateFrom', 'get_my_events')).toThrow(
      expect.objectContaining({ statusCode: 400, validationErrors: [expect.objectContaining({ field: 'startDateFrom' })] })
    );
  });
});

describe('clampInteger', () => {
  it.each([
    [5.9, 5],
    [-3, 0],
    [1e25, 10],
    [Number.NaN, 7],
    [Number.POSITIVE_INFINITY, 7],
  ])('bounds %s to an integer in range, falling back for non-finite input', (value, expected) => {
    expect(clampInteger(value, 0, 10, 7)).toBe(expected);
  });
});

describe('parseOffsetPagination', () => {
  const options = { defaultPageSize: 20, maxPageSize: 100 };
  // A bare query bag is all parseOffsetPagination reads; the rest of Request is irrelevant here.
  const parse = (query: Record<string, unknown>) => parseOffsetPagination({ query } as unknown as Request, options);

  it.each(['9999999999999999999999999', '1e25', '99999999999999999999'])('caps an oversized offset=%s at the deepest allowed page', (offset) => {
    expect(parse({ offset, pageSize: '100' }).offset).toBe(MAX_SNOWFLAKE_PAGINATION_PAGE * 100);
  });

  it('scales the offset cap with the page size', () => {
    expect(parse({ offset: '1e25', pageSize: '10' }).offset).toBe(MAX_SNOWFLAKE_PAGINATION_PAGE * 10);
  });

  it.each([
    ['0.5', 0],
    ['40.9', 40],
    ['-3', 0],
    ['abc', 0],
    ['Infinity', 0],
    [undefined, 0],
  ])('normalises offset=%s to %s', (offset, expected) => {
    expect(parse({ offset, pageSize: '20' }).offset).toBe(expected);
  });

  it.each([
    [undefined, 20],
    ['', 20],
    ['0', 20],
    ['-5', 20],
    ['abc', 20],
    ['101', 20],
    ['1.5', 1],
    ['100', 100],
  ])('resolves pageSize=%s to %s — out of range falls back to the default', (pageSize, expected) => {
    expect(parse({ pageSize }).pageSize).toBe(expected);
  });
});

describe('getRequestedFoundationSlug', () => {
  const read = (req: Partial<Request>): string => getRequestedFoundationSlug({ method: 'GET', query: {}, params: {}, ...req } as Request, 'test');

  it('reads the :foundationSlug path param of /api/foundations/:foundationSlug/... routes, so a path-scoped gate sees its foundation', () => {
    expect(read({ params: { foundationSlug: 'agentic-ai-foundation' } })).toBe('agentic-ai-foundation');
  });

  it('prefers the path param over a query value, which a caller could use to name a different foundation', () => {
    expect(read({ params: { foundationSlug: 'agentic-ai-foundation' }, query: { foundationSlug: 'other' } })).toBe('agentic-ai-foundation');
  });

  it('falls back to the query, reads the body on a POST, and returns an empty string when absent', () => {
    expect(read({ query: { foundationSlug: 'cncf' } })).toBe('cncf');
    expect(read({ method: 'POST', body: { foundationSlug: 'lf' } })).toBe('lf');
    expect(read({})).toBe('');
  });

  it('rejects a slug that is present but not a string', () => {
    expect(() => read({ query: { foundationSlug: ['a', 'b'] } })).toThrow();
  });
});
