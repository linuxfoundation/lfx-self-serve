// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT_UPLOAD_CONCURRENCY, MAX_FILE_SIZE_BYTES } from '@lfx-one/shared/constants';
import express, { NextFunction, Request, RequestHandler, Response } from 'express';

import { UPLOAD_RESERVATION_MAX_HOLD_MS } from '../constants';
import { MicroserviceError } from '../errors';

/**
 * Body parsing for the attachment and document upload routes, which read a whole file into memory.
 *
 * Before any byte is read, the request must declare its `Content-Length` (411 otherwise; browsers
 * always send it for a `File` body), stay within `MAX_FILE_SIZE_BYTES` (413), and fit in the
 * process-wide budget of received upload bytes (503). The budget is shared by every caller. The
 * reservation lasts until the route ends its response, even when the client has already gone, since
 * the route may still hold the body; `UPLOAD_RESERVATION_MAX_HOLD_MS` bounds a route that never
 * does. `express.raw` then holds the body to that declared length: `inflate: false` refuses a
 * compressed body with 415, so the bytes held are the bytes received.
 */
export function createUploadBodyParser(maxInFlightBytes: number): RequestHandler {
  const raw = express.raw({ type: '*/*', limit: MAX_FILE_SIZE_BYTES, inflate: false });
  let inFlightBytes = 0;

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
    if (inFlightBytes + length > maxInFlightBytes) {
      next(new MicroserviceError('Too many uploads are in progress. Try again shortly.', 503, 'SERVICE_UNAVAILABLE', options));
      return;
    }
    inFlightBytes += length;
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      clearTimeout(fallback);
      inFlightBytes -= length;
    };
    const fallback = setTimeout(release, UPLOAD_RESERVATION_MAX_HOLD_MS);
    fallback.unref();
    const end = res.end.bind(res) as (...args: unknown[]) => Response;
    res.end = ((...args: unknown[]): Response => {
      release();
      return end(...args);
    }) as Response['end'];
    raw(req, res, next);
  };
}

/**
 * Shared by every upload route, so one budget bounds them together. It holds one full batch of the
 * client's parallel uploads: `DOCUMENT_UPLOAD_CONCURRENCY` files at the size limit.
 */
export const uploadBodyParser = createUploadBodyParser(DOCUMENT_UPLOAD_CONCURRENCY * MAX_FILE_SIZE_BYTES);
