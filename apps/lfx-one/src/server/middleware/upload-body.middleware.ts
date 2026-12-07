// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT_UPLOAD_CONCURRENCY, MAX_FILE_SIZE_BYTES } from '@lfx-one/shared/constants';
import express, { NextFunction, Request, RequestHandler, Response } from 'express';

import { UPLOAD_BODY_IDLE_MS, UPLOAD_RESERVATION_MAX_HOLD_MS } from '../constants';
import { MicroserviceError } from '../errors';
import { getEffectiveSub } from '../utils/auth-helper';

/**
 * Body parsing for the attachment and document upload routes, which read a whole file into memory.
 *
 * Before any byte is read, the request must declare its `Content-Length` (411 otherwise; browsers
 * always send it for a `File` body), stay within `MAX_FILE_SIZE_BYTES` (413), and fit both the
 * process-wide budget of received upload bytes and the caller's share of it (503). The caller is the
 * effective user, or the client address without one. A body that sends nothing for `bodyIdleMs` is
 * dropped. Otherwise the reservation lasts until the route ends its response, even when the client
 * has already gone, since the route may still hold the body; `UPLOAD_RESERVATION_MAX_HOLD_MS` bounds
 * a route that never does. `express.raw` then holds the body to that declared length:
 * `inflate: false` refuses a compressed body with 415, so the bytes held are the bytes received.
 */
export function createUploadBodyParser(maxInFlightBytes: number, maxCallerBytes: number, bodyIdleMs: number): RequestHandler {
  const raw = express.raw({ type: '*/*', limit: MAX_FILE_SIZE_BYTES, inflate: false });
  let inFlightBytes = 0;
  const callerBytes = new Map<string, number>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const options = { operation: 'upload_body', service: 'upload_body_parser', path: req.path };
    const declared = req.get('content-length');
    if (!declared || !/^\d+$/.test(declared)) {
      next(new MicroserviceError('Request body length is required.', 411, 'LENGTH_REQUIRED', options));
      return;
    }
    const length = Number(declared);
    if (length > MAX_FILE_SIZE_BYTES) {
      next(new MicroserviceError('Request body is too large.', 413, 'PAYLOAD_TOO_LARGE', options));
      return;
    }
    const caller = getEffectiveSub(req) ?? req.ip ?? '';
    const callerHeld = callerBytes.get(caller) ?? 0;
    if (inFlightBytes + length > maxInFlightBytes || callerHeld + length > maxCallerBytes) {
      next(new MicroserviceError('Too many uploads are in progress. Try again shortly.', 503, 'SERVICE_UNAVAILABLE', options));
      return;
    }
    inFlightBytes += length;
    callerBytes.set(caller, callerHeld + length);
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      clearTimeout(fallback);
      clearTimeout(idle);
      inFlightBytes -= length;
      const left = (callerBytes.get(caller) ?? 0) - length;
      if (left > 0) callerBytes.set(caller, left);
      else callerBytes.delete(caller);
    };
    const fallback = setTimeout(release, UPLOAD_RESERVATION_MAX_HOLD_MS);
    fallback.unref();
    // Destroying the request makes the parser report an aborted body, so the route answers and releases.
    const idle = setTimeout(() => req.destroy(), bodyIdleMs);
    idle.unref();
    req.on('data', () => idle.refresh());
    req.once('end', () => clearTimeout(idle));
    const end = res.end.bind(res) as (...args: unknown[]) => Response;
    res.end = ((...args: unknown[]): Response => {
      release();
      return end(...args);
    }) as Response['end'];
    raw(req, res, next);
  };
}

/**
 * Shared by every upload route, so one budget bounds them together. One caller may hold a full batch
 * of the client's parallel uploads, `DOCUMENT_UPLOAD_CONCURRENCY` files at the size limit, and the
 * process holds two such batches, so no single caller can fill it.
 */
export const uploadBodyParser = createUploadBodyParser(
  2 * DOCUMENT_UPLOAD_CONCURRENCY * MAX_FILE_SIZE_BYTES,
  DOCUMENT_UPLOAD_CONCURRENCY * MAX_FILE_SIZE_BYTES,
  UPLOAD_BODY_IDLE_MS
);
