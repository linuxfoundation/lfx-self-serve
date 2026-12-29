// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NextFunction, Request, Response } from 'express';

import { AuthenticationError, BaseApiError, isBaseApiError, MicroserviceError, ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import { redactPersonPath } from '../utils/redact-person-path.util';

/**
 * Derives operation name from request path for logging context
 */
function getOperationFromPath(path: string): string {
  // Convert /api/v1/meetings/123 to api_v1_meetings
  return (
    path
      .replace(/^\//, '') // Remove leading slash
      .replace(/\/[0-9a-f-]{36}/gi, '') // Remove UUIDs
      .replace(/\/\d+/g, '') // Remove numeric IDs
      .replace(/\//g, '_') // Convert slashes to underscores
      .replace(/_+$/, '') || 'api_request'
  ); // Remove trailing underscores
}

/**
 * Maps a body-parser error type to a structured API error, or `undefined` for any other error. The
 * parser's own message is not reused, since it can echo submitted data.
 */
function toBodyParserError(type: string, operation: string, path: string): MicroserviceError | undefined {
  const options = { operation, service: 'body_parser', path };
  switch (type) {
    case 'entity.too.large':
    case 'parameters.too.many':
      return new MicroserviceError('Request body is too large.', 413, 'PAYLOAD_TOO_LARGE', options);
    case 'encoding.unsupported':
    case 'charset.unsupported':
      return new MicroserviceError('Request body encoding is not supported.', 415, 'UNSUPPORTED_MEDIA_TYPE', options);
    case 'request.aborted':
    case 'request.size.invalid':
      return new MicroserviceError('Request body could not be read.', 400, 'BAD_REQUEST', options);
    default:
      return undefined;
  }
}

export function apiErrorHandler(error: Error | BaseApiError, req: Request, res: Response, next: NextFunction): void {
  // express-openid-connect's session-write hook (the patched res.end()) can throw this error after
  // headers were already flushed — e.g. SSE controllers that flush before streaming. Clear the
  // in-memory session before the headersSent check below so a failed write's session still gets
  // cleared (and its cookie not reissued) even on responses we can no longer reshape.
  if (error instanceof AuthenticationError && error.clearSession) {
    req.appSession = null;
  }

  // If response already sent, delegate to default Express error handler
  if (res.headersSent) {
    next(error);
    return;
  }

  // Prefer the controller's registered operation name and start time over path-derived values.
  // Controllers register operations via logger.startOperation(req, 'get_meetings', ...),
  // which won't match the path-derived name (e.g., 'api_meetings').
  const lastOp = logger.getLastOperation(req);
  // Logged in place of `req.path`, which can name a person; the response body still carries the path as sent.
  const loggedPath = redactPersonPath(req.path);
  const operation = lastOp?.operation || getOperationFromPath(loggedPath);
  const startTime = lastOp?.startTime || Date.now();
  // Errors raised before pino-http have no request logger; use LoggerService's infrastructure mode for those.
  const logRequest = req.log ? req : undefined;

  // Body-parser's message and body can contain submitted data; normalize without retaining either.
  if ('type' in error && error.type === 'entity.parse.failed' && 'status' in error && error.status === 400) {
    error = ServiceValidationError.forField('body', 'body must contain valid JSON', { operation });
  }

  // Body-parser's other refusals keep their 4xx status rather than becoming a 500.
  if ('type' in error && typeof error.type === 'string' && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
    const bodyParserError = toBodyParserError(error.type, operation, req.path);
    if (bodyParserError) {
      error = bodyParserError;
    }
  }

  // Handle our structured API errors
  if (isBaseApiError(error)) {
    // Log the error with structured context for CloudWatch
    const logLevel = error.getSeverity();
    const logContext = {
      error_type: error.code,
      status_code: error.statusCode,
      ...error.getLogContext(),
      request_id: req.id,
      path: loggedPath,
      method: req.method,
      user_agent: req.get('User-Agent'),
    };

    if (logLevel === 'error') {
      logger.error(logRequest, operation, startTime, error, logContext, { skipIfLogged: true });
    } else if (logLevel === 'warn') {
      logger.warning(logRequest, operation, `API error: ${error.message}`, { ...logContext, err: error });
    } else {
      logger.debug(logRequest, operation, `API error: ${error.message}`, { ...logContext, err: error });
    }

    // Preserve only the validated cooldown on an upstream rate-limit response.
    if (error instanceof MicroserviceError && error.statusCode === 429 && error.retryAfter) {
      res.setHeader('Retry-After', error.retryAfter);
    }

    // Send structured response
    res.status(error.statusCode).json({
      ...error.toResponse(),
      path: req.path,
    });
    return;
  }

  // Log unhandled errors with CloudWatch-friendly structure
  logger.error(
    logRequest,
    operation,
    startTime,
    error,
    {
      error_type: 'unhandled',
      path: loggedPath,
      method: req.method,
      user_agent: req.get('User-Agent'),
    },
    { skipIfLogged: true }
  );

  // Default error response for unhandled errors
  res.status(500).json({
    error: 'Internal server error',
    code: 'INTERNAL_ERROR',
    path: req.path,
  });
}
