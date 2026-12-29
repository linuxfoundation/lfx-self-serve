// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { init } from '@launchdarkly/node-server-sdk';
import { LAUNCHDARKLY_SERVER_INIT_TIMEOUT_SECONDS } from '@lfx-one/shared/constants';
import { ServerFlagUserContext } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { getEffectiveUsername } from '../utils/auth-helper';
import { logger } from './logger.service';

import type { LDClient, LDContext } from '@launchdarkly/node-server-sdk';

/**
 * Per-user LaunchDarkly flag evaluation for the BFF.
 *
 * The browser evaluates flags through the OpenFeature Web SDK, which cannot gate an Express
 * handler, and `server-feature-flag.helper.ts` only reads env vars, which cannot target
 * individual users. This service is the one place the server asks LaunchDarkly about a user.
 *
 * The context is `{ kind: 'user', key }`, keyed by `getEffectiveUsername(req)`: the IdP-asserted LF
 * username claim (Authelia: `preferred_username`), or the impersonated user's username. It is
 * deliberately not the browser's `targetingKey` order, which prefers display claims
 * (`preferred_username`, `username`) that must not decide access. Target server-evaluated flags by
 * LFID username.
 *
 * Needs `LD_SDK_KEY`, the **server-side** SDK key. `LD_CLIENT_ID` is a client-side ID and cannot be
 * used here. Without the key, or until the SDK has connected once, every evaluation returns the
 * caller's default, so callers must pass the safe value (fail closed for access checks).
 *
 * Once connected, the SDK evaluates from its last known flag data, including during a later
 * LaunchDarkly outage (standard server SDK behavior; `initialized()` is not a live connectivity
 * check). A targeting change made during an outage therefore takes effect when the SDK reconnects.
 * This is accepted: failing closed on every blip would lock out legitimate users, and removing a
 * user from a flag never revokes credentials they already hold.
 *
 * Lazy singleton: the SDK connects on the first evaluation, so pods and tests that never evaluate
 * a flag never open a streaming connection.
 */
export class LaunchDarklyServerService {
  private static instance: LaunchDarklyServerService | null = null;
  private client: LDClient | null = null;
  /** The first connection wait, shared by every evaluation that arrives before it settles; resolves `null` on timeout. */
  private firstConnection: Promise<LDClient | null> | null = null;
  private closed = false;
  private missingKeyLogged = false;

  public static getInstance(): LaunchDarklyServerService {
    if (!LaunchDarklyServerService.instance) {
      LaunchDarklyServerService.instance = new LaunchDarklyServerService();
    }
    return LaunchDarklyServerService.instance;
  }

  /** Closes the client only if it was ever created, so server shutdown never opens a connection to close it. */
  public static shutdownIfInitialized(): Promise<void> {
    return LaunchDarklyServerService.instance?.shutdown() ?? Promise.resolve();
  }

  /** Drops the singleton (for tests). */
  public static resetInstance(): void {
    LaunchDarklyServerService.instance?.client?.close();
    LaunchDarklyServerService.instance = null;
  }

  /** Whether the SDK has connected, so evaluations are answered by flag data rather than the caller's default. */
  public isReady(): boolean {
    return this.client?.initialized() ?? false;
  }

  /**
   * Whether `flagKey` is on for the authenticated user. Returns `defaultValue` when there is no
   * username on the session, no SDK key, LaunchDarkly has not connected in time, or evaluation
   * throws. Never throws.
   * @param context replaces the username context, for a UI-only flag that must match the browser's evaluation.
   */
  public async isFlagEnabled(req: Request, flagKey: string, defaultValue = false, context?: ServerFlagUserContext): Promise<boolean> {
    return this.evaluate(req, flagKey, defaultValue, context, (client, ldContext) => client.boolVariation(flagKey, ldContext, defaultValue));
  }

  /**
   * The JSON value of `flagKey` for the authenticated user, with the same context, fail-safe and never-throws
   * behavior as `isFlagEnabled`. Returns `defaultValue` when evaluation is not possible. The SDK does not
   * validate the shape of a JSON variation, so callers must treat the result as untrusted input.
   */
  public async getJsonFlag<T>(req: Request, flagKey: string, defaultValue: T, context?: ServerFlagUserContext): Promise<T> {
    return this.evaluate(req, flagKey, defaultValue, context, (client, ldContext) => client.jsonVariation(flagKey, ldContext, defaultValue) as Promise<T>);
  }

  private async evaluate<T>(
    req: Request,
    flagKey: string,
    defaultValue: T,
    context: ServerFlagUserContext | undefined,
    read: (client: LDClient, ldContext: LDContext) => Promise<T>
  ): Promise<T> {
    try {
      const contextKey = context?.key ?? getEffectiveUsername(req);
      if (!contextKey) {
        logger.warning(req, 'evaluate_server_flag', 'No username on session; using flag default', { flag: flagKey });
        return defaultValue;
      }

      const client = await this.getReadyClient(req);
      if (!client) {
        return defaultValue;
      }

      return await read(client, { ...context, kind: 'user', key: contextKey });
    } catch (error) {
      logger.warning(req, 'evaluate_server_flag', 'Flag evaluation failed; using flag default', {
        flag: flagKey,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return defaultValue;
    }
  }

  private async getReadyClient(req: Request): Promise<LDClient | null> {
    const sdkKey = process.env['LD_SDK_KEY'];
    if (!sdkKey) {
      // An unset key is a valid, safe configuration, so warn once per process instead of on every request.
      if (this.missingKeyLogged) {
        logger.debug(req, 'evaluate_server_flag', 'LD_SDK_KEY is not set; using flag default');
      } else {
        this.missingKeyLogged = true;
        logger.warning(req, 'evaluate_server_flag', 'LD_SDK_KEY is not set; server flag evaluation is disabled');
      }
      return null;
    }

    if (this.closed) {
      return null;
    }

    this.client ??= init(sdkKey);

    // Only the first connection is waited for, and every evaluation that arrives meanwhile shares that
    // one wait (the page fires several requests at once). While LaunchDarkly stays unreachable the SDK
    // keeps retrying; the settled `null` answers at once, so later requests never add the timeout.
    if (this.client.initialized()) {
      return this.client;
    }
    this.firstConnection ??= this.waitForFirstConnection(this.client, req);
    return this.firstConnection;
  }

  private async waitForFirstConnection(client: LDClient, req: Request): Promise<LDClient | null> {
    try {
      await client.waitForInitialization({ timeout: LAUNCHDARKLY_SERVER_INIT_TIMEOUT_SECONDS });
      return client;
    } catch (error) {
      // The SDK keeps connecting in the background; once it reports ready, later requests use it.
      logger.warning(req, 'evaluate_server_flag', 'LaunchDarkly not ready; using flag default', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * After shutdown no request may open a new connection; evaluations fail closed. Pending analytics
   * events are flushed first, because `close()` is synchronous and discards them; a failed flush
   * never blocks the close. The server bounds this call with its drain timeout.
   */
  private async shutdown(): Promise<void> {
    this.closed = true;
    const client = this.client;
    this.client = null;
    if (!client) {
      return;
    }

    try {
      await client.flush();
    } catch (error) {
      logger.warning(undefined, 'launchdarkly_shutdown', 'Failed to flush LaunchDarkly events before closing', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
    client.close();
  }
}
