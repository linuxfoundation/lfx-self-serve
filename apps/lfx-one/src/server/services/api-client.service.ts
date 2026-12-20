// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ApiClientConfig, ApiRequestOptions, ApiResponse } from '@lfx-one/shared/interfaces';

import { MicroserviceError } from '../errors';
import { getHttpErrorCode } from '../helpers/http-status.helper';

/** What the client reads when an upstream 4xx arrived but its body could not be read: retryable, never a verdict. */
const BODY_READ_CUT_OFF_MESSAGE = 'The answer was cut off before it arrived. Please try again.';

export class ApiClientService {
  private readonly config: Required<ApiClientConfig>;

  public constructor(config: ApiClientConfig = {}) {
    this.config = {
      timeout: config.timeout || 30000,
      retryAttempts: config.retryAttempts || 3,
      retryDelay: config.retryDelay || 1000,
    };
  }

  public request<T = any>(
    type: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    bearerToken?: string,
    query?: Record<string, any>,
    data?: any,
    customHeaders?: Record<string, string>,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    const fullUrl = this.getFullUrl(url, query);

    if (type === 'GET') {
      return this.makeRequest<T>(type, fullUrl, bearerToken, undefined, customHeaders, options);
    }

    return this.makeRequest<T>(type, fullUrl, bearerToken, data, customHeaders, options);
  }

  /**
   * Make a binary request that returns a Buffer instead of parsing JSON
   * @param type HTTP method
   * @param url Request URL
   * @param bearerToken Optional bearer token for authentication
   * @param query Optional query parameters
   * @param customHeaders Optional custom headers
   * @returns Promise with ApiResponse containing Buffer data
   */
  public binaryRequest(
    type: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    bearerToken?: string,
    query?: Record<string, any>,
    customHeaders?: Record<string, string>
  ): Promise<ApiResponse<Buffer>> {
    const fullUrl = this.getFullUrl(url, query);

    const headers: Record<string, string> = {
      ['User-Agent']: 'LFX-PCC-Server/1.0',
    };

    // Only add Authorization header if bearerToken is provided
    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    }

    // Add custom headers
    if (customHeaders) {
      Object.assign(headers, customHeaders);
    }

    const requestInit: RequestInit = {
      method: type,
      headers,
      signal: AbortSignal.timeout(this.config.timeout),
    };

    return this.executeRequest<Buffer>(fullUrl, requestInit, { binary: true });
  }

  /**
   * Make a streaming request that returns the raw fetch Response so the caller
   * can pipe `response.body` directly to an Express response (or any writable
   * stream) without buffering the payload in memory. Use this for large file
   * downloads where holding the whole payload in RAM would create memory
   * pressure under concurrent load.
   *
   * Throws `MicroserviceError` on non-2xx upstream responses (matching
   * `executeRequest` behavior) so callers can rely on the same error semantics.
   */
  public async streamRequest(
    type: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    url: string,
    bearerToken?: string,
    query?: Record<string, any>,
    customHeaders?: Record<string, string>,
    /** Only `timeoutMs` is read. The abort covers reading the body too, so it bounds the whole transfer. */
    options?: Pick<ApiRequestOptions, 'timeoutMs'>
  ): Promise<Response> {
    const fullUrl = this.getFullUrl(url, query);
    const timeoutMs = options?.timeoutMs ?? this.config.timeout;

    const headers: Record<string, string> = {
      ['User-Agent']: 'LFX-PCC-Server/1.0',
    };

    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    }

    if (customHeaders) {
      Object.assign(headers, customHeaders);
    }

    let response: Response;
    try {
      response = await fetch(fullUrl, {
        method: type,
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
      });
    } catch (error: unknown) {
      // Mirror executeRequest() transport-error classification for consistent MicroserviceError types.
      if (error instanceof Error) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') {
          throw new MicroserviceError(`Request timeout after ${timeoutMs}ms`, 408, 'TIMEOUT', {
            // transportFailure so the response carries `transport: true`: a timeout is
            // BFF-raised like any other transport failure, and a consumer must not have to
            // special-case 408. The marker comes from THIS flag, not from originalError --
            // seven non-transport services set that too.
            originalError: error,
            transportFailure: true,
            operation: 'api_client_stream_timeout',
            service: 'api_client_service',
            path: url,
          });
        }

        // 503, not 500. A transport failure here happens AFTER the request went out, so the
        // upstream may well have processed it — we only lost the answer. campaign-service
        // reserves 500 for "the service faulted before the request was sent, nothing happened"
        // and 503 for "the outcome is unconfirmed"; emitting 500 for a lost connection would
        // tell a caller a non-idempotent write definitely did not happen, and the retry that
        // invites is how a duplicate campaign gets created.
        const errorWithCause = error as Error & { cause?: { code?: string } };
        if (errorWithCause.cause?.code) {
          // FIXED public message; the real one survives in `originalError` for logs. These
          // branches also catch `JSON.parse` failures on a SUCCESSFUL upstream response, and Node
          // embeds a body EXCERPT in that error's message -- the opening bytes of whatever came
          // back, typically an internal HTML error page. `MicroserviceError.toResponse()` returns
          // the message verbatim, so interpolating it handed an authenticated client a fragment of
          // an internal response (Copilot). Applied to all four throw sites in this file, not the
          // one reported: same shape, same leak, in both request paths.
          throw new MicroserviceError('The request could not be completed. Please try again.', 503, errorWithCause.cause.code || 'NETWORK_ERROR', {
            operation: 'api_client_stream_network_error',
            service: 'api_client_service',
            path: url,
            originalError: error,
            transportFailure: true,
          });
        }

        // Fallback for any other Error subclass — keep all transport failures classified.
        throw new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
          operation: 'api_client_stream_network_error',
          service: 'api_client_service',
          path: url,
          originalError: error,
          transportFailure: true,
        });
      }
      throw error;
    }

    if (!response.ok) {
      // BODY READ and JSON PARSE separated, same as executeRequest. One try around both swallowed
      // a mid-body connection drop as if it were unparseable JSON, dropping `transport: true` and
      // letting an unconfirmed write read as an answered refusal. Found in the sibling first and
      // swept here rather than waiting for it to be reported again (Copilot).
      let errorText: string;
      try {
        errorText = await response.text();
      } catch (readError: unknown) {
        if (response.status >= 400 && response.status < 500 && response.status !== 408) {
          throw new MicroserviceError(response.statusText || 'The upstream request was rejected.', response.status, getHttpErrorCode(response.status), {
            operation: 'api_client_stream_request',
            service: 'api_client_service',
            path: url,
            originalError: readError instanceof Error ? readError : undefined,
            // The status arrived, its explanation did not: say so, rather than relay a bare "Not Found".
            clientMessage: BODY_READ_CUT_OFF_MESSAGE,
          });
        }
        const timedOut = readError instanceof Error && (readError.name === 'AbortError' || readError.name === 'TimeoutError');
        throw new MicroserviceError('The request could not be completed. Please try again.', timedOut ? 408 : 503, timedOut ? 'TIMEOUT' : 'NETWORK_ERROR', {
          operation: 'api_client_stream_error_body_read',
          service: 'api_client_service',
          path: url,
          originalError: readError instanceof Error ? readError : undefined,
          transportFailure: true,
        });
      }

      // Only the PARSE is swallowed: a non-JSON body is still an answer, and we already have
      // status + statusText.
      let errorBody: any = null;
      try {
        if (errorText) {
          errorBody = JSON.parse(errorText);
        }
      } catch {
        // Non-JSON error body is fine — we already have status + statusText.
      }
      const errorMessage = errorBody?.message || errorBody?.error || response.statusText;
      throw new MicroserviceError(errorMessage, response.status, getHttpErrorCode(response.status), {
        operation: 'api_client_stream_request',
        service: 'api_client_service',
        path: url,
        errorBody,
      });
    }

    if (!response.body) {
      throw new MicroserviceError('Upstream returned no response body', 502, 'BAD_GATEWAY', {
        operation: 'api_client_stream_request',
        service: 'api_client_service',
        path: url,
      });
    }

    return response;
  }

  private async makeRequest<T>(
    method: string,
    url: string,
    bearerToken?: string,
    data?: any,
    customHeaders?: Record<string, string>,
    options?: ApiRequestOptions
  ): Promise<ApiResponse<T>> {
    const requestTimeoutMs = options?.timeoutMs ?? this.config.timeout;
    const timeoutMs = options?.deadlineAt === undefined ? requestTimeoutMs : Math.min(requestTimeoutMs, options.deadlineAt - Date.now());
    if (timeoutMs <= 0) {
      throw new MicroserviceError('Request deadline exceeded before dispatch', 408, 'TIMEOUT', {
        operation: 'api_client_deadline',
        service: 'api_client_service',
        path: url,
        transportFailure: true,
      });
    }

    // Check if data is FormData (from form-data package for Node.js)
    const isFormData = data && typeof data === 'object' && typeof data.append === 'function' && typeof data.getHeaders === 'function';
    // A raw Buffer body (e.g. proxying a binary file upload) carries its own Content-Type via
    // customHeaders — the caller already validated it, so it's set below with the other custom headers.
    const isBuffer = Buffer.isBuffer(data);

    const headers: Record<string, string> = {
      Accept: 'application/json',
      ['User-Agent']: 'LFX-PCC-Server/1.0',
    };

    // If data is FormData, get its headers (includes Content-Type with boundary)
    if (isFormData) {
      const formDataHeaders = data.getHeaders();
      Object.assign(headers, formDataHeaders);
    } else if (!isBuffer) {
      headers['Content-Type'] = 'application/json';
    }

    // Only add Authorization header if bearerToken is provided
    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    }

    if (customHeaders) {
      Object.assign(headers, customHeaders);
    }

    const requestInit: RequestInit = {
      method,
      headers,
      // A caller's signal (a client disconnect) aborts alongside the timeout, never instead of it.
      signal: options?.signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), options.signal]) : AbortSignal.timeout(timeoutMs),
    };

    if (data && (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE')) {
      // `!Array.isArray` is redundant against `Buffer.isBuffer` at runtime; kept for CodeQL's
      // js/type-confusion, which only clears this assignment once the array shape is excluded.
      if (isBuffer && !Array.isArray(data)) {
        headers['Content-Length'] = String(data.length);
        requestInit.body = data as BodyInit;
      } else if (isFormData) {
        // For FormData (from form-data package in Node.js), we need to:
        // 1. Convert FormData to a buffer (since Node.js fetch doesn't handle streams well)
        // 2. Calculate and set Content-Length header
        try {
          // Get the FormData as a buffer
          const formDataBuffer = data.getBuffer();
          const contentLength = formDataBuffer.length;

          // Set Content-Length header
          headers['Content-Length'] = String(contentLength);

          // Use the buffer as the body
          requestInit.body = formDataBuffer;
        } catch {
          // Fallback: try to use the FormData directly as a stream
          const contentLength = data.getLengthSync?.();
          if (contentLength) {
            headers['Content-Length'] = String(contentLength);
          }
          requestInit.body = data as any;
        }
      } else {
        // For regular JSON data, stringify it
        requestInit.body = JSON.stringify(data);
      }
    }

    return this.executeRequest<T>(url, requestInit, { binary: false, timeoutMs });
  }

  private async executeRequest<T>(
    url: string,
    requestInit: RequestInit,
    options: { binary: boolean; timeoutMs?: number } = { binary: false }
  ): Promise<ApiResponse<T>> {
    try {
      const response = await fetch(url, requestInit);

      if (!response.ok) {
        // BODY READ and JSON PARSE are separated, because they fail for different reasons and
        // only one of them is safe to swallow.
        //
        // A single try around both swallowed a mid-body connection drop or read timeout as if it
        // were unparseable JSON: the resulting MicroserviceError carried no `transport: true`,
        // and the guard in the catch below rethrows an already-classified error untouched -- so
        // an UNCONFIRMED write left looking like an answered upstream refusal, which is the one
        // reading that tells a caller retrying is safe (Copilot).
        let errorText: string;
        try {
          errorText = await response.text();
        } catch (readError: unknown) {
          if (response.status >= 400 && response.status < 500 && response.status !== 408) {
            throw new MicroserviceError(response.statusText || 'The upstream request was rejected.', response.status, getHttpErrorCode(response.status), {
              operation: options.binary ? 'api_client_binary_request' : 'api_client_request',
              service: 'api_client_service',
              path: url,
              originalError: readError instanceof Error ? readError : undefined,
              // The status arrived, its explanation did not: say so, rather than relay a bare "Not Found".
              clientMessage: BODY_READ_CUT_OFF_MESSAGE,
              retryAfter: response.headers.get('Retry-After'),
            });
          }
          // The status arrived; the body did not. Nothing here establishes what upstream did with
          // the request, so it is classified like any other transport failure rather than
          // reported as this status.
          const timedOut = readError instanceof Error && (readError.name === 'AbortError' || readError.name === 'TimeoutError');
          throw new MicroserviceError('The request could not be completed. Please try again.', timedOut ? 408 : 503, timedOut ? 'TIMEOUT' : 'NETWORK_ERROR', {
            operation: 'api_client_error_body_read',
            service: 'api_client_service',
            path: url,
            originalError: readError instanceof Error ? readError : undefined,
            transportFailure: true,
          });
        }

        // Only the PARSE is swallowed. An unparseable body is still an answer -- upstream replied
        // with this status, and the basic HTTP error describes it honestly.
        let errorBody: any = null;
        try {
          if (errorText) {
            errorBody = JSON.parse(errorText);
          }
        } catch {
          // If we can't parse the error body, we'll use the basic HTTP error
        }

        const errorMessage = errorBody?.message || errorBody?.error || response.statusText;

        throw new MicroserviceError(errorMessage, response.status, getHttpErrorCode(response.status), {
          operation: options.binary ? 'api_client_binary_request' : 'api_client_request',
          service: 'api_client_service',
          path: url,
          errorBody: errorBody,
          retryAfter: response.headers.get('Retry-After'),
        });
      }

      // Process response based on binary flag
      let data: T;
      if (options.binary) {
        // Get the response as an ArrayBuffer and convert to Buffer
        const arrayBuffer = await response.arrayBuffer();
        data = Buffer.from(arrayBuffer) as T;
      } else {
        // Parse as JSON
        const text = await response.text();
        data = text ? JSON.parse(text) : null;
      }

      const apiResponse: ApiResponse<T> = {
        data,
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries()),
      };

      return apiResponse;
    } catch (error: unknown) {
      // ALREADY CLASSIFIED errors leave untouched. The non-2xx MicroserviceError is thrown inside
      // this same try (see the !response.ok arm above), so a catch-all fallback re-wraps it: a
      // genuine 403 would depart as a 503 carrying transport:true, and every consumer's
      // definite-vs-unconfirmed split would collapse -- an upstream refusal that provably never
      // dispatched would start reading as "may have happened, do not retry". This guard is what
      // keeps the fallback below scoped to actual fetch rejections.
      if (error instanceof MicroserviceError) {
        throw error;
      }
      if (error instanceof Error) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') {
          throw new MicroserviceError(`Request timeout after ${options.timeoutMs ?? this.config.timeout}ms`, 408, 'TIMEOUT', {
            // transportFailure so the response carries `transport: true`: a timeout is
            // BFF-raised like any other transport failure, and a consumer must not have to
            // special-case 408. The marker comes from THIS flag, not from originalError --
            // seven non-transport services set that too.
            originalError: error,
            transportFailure: true,
            operation: options.binary ? 'api_client_binary_timeout' : 'api_client_timeout',
            service: 'api_client_service',
            path: url,
          });
        }

        // 503, not 500 — see the stream path above: a lost connection is an UNCONFIRMED
        // outcome, not a proof that nothing happened.
        const errorWithCause = error as Error & { cause?: { code?: string } };
        if (errorWithCause.cause?.code) {
          throw new MicroserviceError('The request could not be completed. Please try again.', 503, errorWithCause.cause.code || 'NETWORK_ERROR', {
            operation: options.binary ? 'api_client_binary_network_error' : 'api_client_network_error',
            service: 'api_client_service',
            path: url,
            originalError: error,
            transportFailure: true,
          });
        }

        // Fallback, mirroring the stream path above. `cause.code` is not guaranteed: fetch can
        // reject with an Error whose cause carries none (redirect: 'error' produces exactly that
        // shape), and those fell through to the bare `throw error` below -- reaching the client
        // as an unmarked 500 with no originalError, so nothing downstream could tell it from a
        // deliberate upstream response. That defeats the transport marker every consumer of
        // `transport: true` now depends on.
        throw new MicroserviceError('The request could not be completed. Please try again.', 503, 'NETWORK_ERROR', {
          operation: options.binary ? 'api_client_binary_network_error' : 'api_client_network_error',
          service: 'api_client_service',
          path: url,
          originalError: error,
          transportFailure: true,
        });
      }

      throw error;
    }
  }

  private getFullUrl(url: string, query?: Record<string, any>): string {
    if (!query) {
      return url;
    }

    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) {
        // Handle arrays by appending each value with the same key
        // This creates: tags_all=val1&tags_all=val2
        for (const item of value) {
          params.append(key, String(item));
        }
      } else if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    }

    const queryString = params.toString();
    return queryString ? `${url}?${queryString}` : url;
  }
}
