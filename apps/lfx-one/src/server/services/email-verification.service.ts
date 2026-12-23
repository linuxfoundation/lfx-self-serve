// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NATS_CONFIG } from '@lfx-one/shared/constants';
import { NatsSubjects } from '@lfx-one/shared/enums';
import {
  AddAliasNatsResponse,
  Auth0Identity,
  EmailManagementData,
  EmailUsernameLookup,
  LinkIdentityNatsResponse,
  ListIdentitiesNatsResponse,
  ResetPasswordLinkNatsResponse,
  SendEmailVerificationResponse,
  UnlinkIdentityNatsResponse,
  VerifyEmailOtpNatsResponse,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { AuthenticationError, MicroserviceError } from '../errors';
import { logger } from './logger.service';
import { NatsService } from './nats.service';

// Auth-service sends misses and provider errors in one envelope with no error code, so only these exact messages are a miss.
const USER_NOT_FOUND_MESSAGES: ReadonlySet<unknown> = new Set(['user not found', 'not found', 'user not found by criteria']);

/**
 * Service for email identity verification via NATS
 * Handles the 3-step flow: send verification code → verify OTP → link identity
 */
export class EmailVerificationService {
  private natsService: NatsService;

  public constructor() {
    this.natsService = new NatsService();
  }

  /**
   * Send a verification code to an email address
   * @param req - Express request object for logging
   * @param email - Email address to send the code to
   * @returns Response indicating success or failure
   */
  public async sendVerificationCode(req: Request, email: string): Promise<SendEmailVerificationResponse> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'send_email_verification_code', 'Sending verification code via NATS', { email });

    try {
      const response = await this.natsService.request(NatsSubjects.EMAIL_SEND_VERIFICATION, codec.encode(email), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const parsed: SendEmailVerificationResponse = JSON.parse(responseText);

      logger.debug(req, 'send_email_verification_code', 'Full NATS send-code response', {
        raw_response: responseText,
        parsed_keys: Object.keys(parsed),
        parsed_response: parsed,
      });

      return parsed;
    } catch (error) {
      logger.warning(req, 'send_email_verification_code', 'NATS send verification code failed', {
        email,
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the email verification service. Please try again later.',
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Failed to send verification code. Please try again.',
      };
    }
  }

  /**
   * Verify an OTP code for an email address
   *
   * When the caller's Flow C management token is supplied it is sent as `user.auth_token`, which
   * lets auth-service recognize an address already connected to that account and reply with a
   * token-free `data.status: 'already_connected'` success. Only ever pass the user's own Flow C
   * token here — an M2M token never resolves to the user and can fail the verification instead.
   * Omit it to keep the legacy tokenless request.
   *
   * @param req - Express request object for logging
   * @param email - Email address being verified
   * @param otp - The OTP code to verify
   * @param userManagementToken - Optional Flow C management token identifying the caller
   * @returns Response with identity token on a new-address success, or a status-only own-account success
   */
  public async verifyOtp(req: Request, email: string, otp: string, userManagementToken?: string): Promise<VerifyEmailOtpNatsResponse> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'verify_email_otp', 'Verifying email OTP via NATS', { has_user_token: !!userManagementToken });

    try {
      const payload = JSON.stringify(userManagementToken ? { user: { auth_token: userManagementToken }, email, otp } : { email, otp });
      const response = await this.natsService.request(NatsSubjects.EMAIL_VERIFY_OTP, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const parsed: VerifyEmailOtpNatsResponse = JSON.parse(responseText);

      logger.debug(req, 'verify_email_otp', 'Received OTP verification response', {
        success: parsed.success,
        has_token: !!parsed.data?.id_token,
        status: parsed.data?.status,
        error: parsed.error,
        message: parsed.message,
        response_keys: Object.keys(parsed),
        data_keys: parsed.data ? Object.keys(parsed.data) : [],
      });

      return parsed;
    } catch (error) {
      logger.warning(req, 'verify_email_otp', 'NATS verify OTP failed', {
        email,
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the verification service. Please try again later.',
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Failed to verify code. Please try again.',
      };
    }
  }

  /**
   * Resolve an email address to the username that owns it
   * @param req - Express request object for logging
   * @param email - Email address to look up
   * @returns Username string or null if not found
   */
  public async resolveEmailToUsername(req: Request, email: string): Promise<string | null> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'resolve_email_to_username', 'Looking up username for email', { email });

    try {
      const response = await this.natsService.request(NatsSubjects.EMAIL_TO_USERNAME, codec.encode(email), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);

      if (!responseText || responseText === 'null' || responseText === '""') {
        logger.warning(req, 'resolve_email_to_username', 'No username found for email', { email });
        return null;
      }

      // Try parsing as JSON — error responses come as {"success":false,"error":"..."}
      try {
        const parsed = JSON.parse(responseText);
        if (typeof parsed === 'object' && parsed !== null && (parsed.success === false || parsed.error)) {
          logger.warning(req, 'resolve_email_to_username', 'Email lookup returned error', {
            email,
            error: parsed.error,
          });
          return null;
        }
        // JSON-encoded string like "\"john.doe\""
        if (typeof parsed === 'string') {
          logger.debug(req, 'resolve_email_to_username', 'Resolved email to username', { email, username: parsed });
          return parsed;
        }
      } catch {
        // Not JSON — treat raw text as the username (success case)
      }

      logger.debug(req, 'resolve_email_to_username', 'Resolved email to username', { email, username: responseText });
      return responseText;
    } catch (error) {
      logger.warning(req, 'resolve_email_to_username', 'Failed to resolve email to username', {
        email,
        err: error,
      });
      return null;
    }
  }

  /**
   * Which username holds an address, telling a confirmed miss apart from a lookup that failed. Logs neither the address
   * nor the provider's error text, which can carry private details.
   */
  public async lookupUsernameByEmail(req: Request, email: string): Promise<EmailUsernameLookup> {
    const codec = this.natsService.getCodec();

    try {
      const response = await this.natsService.request(NatsSubjects.EMAIL_TO_USERNAME, codec.encode(email), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });
      let reply = codec.decode(response.data).trim();

      try {
        const parsed = JSON.parse(reply);
        if (typeof parsed === 'string') {
          reply = parsed.trim();
        } else if (typeof parsed === 'object' && parsed !== null && (parsed.success === false || parsed.error)) {
          if (USER_NOT_FOUND_MESSAGES.has(parsed.error)) return { status: 'not_found' };
          logger.warning(req, 'lookup_username_by_email', 'Email lookup returned an error');
          return { status: 'failed' };
        }
      } catch {
        // Not JSON: the reply is the raw username.
      }

      return reply ? { status: 'found', username: reply } : { status: 'failed' };
    } catch (error) {
      logger.warning(req, 'lookup_username_by_email', 'Email lookup request failed', { err: error });
      return { status: 'failed' };
    }
  }

  /**
   * Resolve an email address to the auth0 sub that owns it (fallback for resolveEmailToUsername)
   * Uses EMAIL_TO_SUB NATS subject which has a different handler that may succeed when EMAIL_TO_USERNAME fails
   * @param req - Express request object for logging
   * @param email - Email address to look up
   * @returns Sub string or null if not found
   */
  public async resolveEmailToSub(req: Request, email: string): Promise<string | null> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'resolve_email_to_sub', 'Looking up sub for email (fallback)', { email });

    try {
      const response = await this.natsService.request(NatsSubjects.EMAIL_TO_SUB, codec.encode(email), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);

      if (!responseText || responseText === 'null' || responseText === '""') {
        logger.warning(req, 'resolve_email_to_sub', 'No sub found for email', { email });
        return null;
      }

      // Try parsing as JSON — error responses come as {"success":false,"error":"..."}
      try {
        const parsed = JSON.parse(responseText);
        if (typeof parsed === 'object' && parsed !== null && (parsed.success === false || parsed.error)) {
          logger.warning(req, 'resolve_email_to_sub', 'Email-to-sub lookup returned error', {
            email,
            error: parsed.error,
          });
          return null;
        }
        // JSON-encoded string like "\"auth0|abc123\""
        if (typeof parsed === 'string') {
          logger.debug(req, 'resolve_email_to_sub', 'Resolved email to sub', { email, sub: parsed });
          return parsed;
        }
      } catch {
        // Not JSON — treat raw text as the sub (success case)
      }

      logger.debug(req, 'resolve_email_to_sub', 'Resolved email to sub', { email, sub: responseText });
      return responseText;
    } catch (error) {
      logger.warning(req, 'resolve_email_to_sub', 'Failed to resolve email to sub', {
        email,
        err: error,
      });
      return null;
    }
  }

  /**
   * Link an identity to a user account
   * @param req - Express request object for logging
   * @param authToken - Management token with update:current_user_identities scope
   * @param identityToken - Identity token from OTP verification
   * @returns Response indicating success or failure
   */
  public async linkIdentity(req: Request, authToken: string, identityToken: string): Promise<LinkIdentityNatsResponse> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'link_identity', 'Linking identity via NATS');

    try {
      const payload = JSON.stringify({
        user: { auth_token: authToken },
        link_with: { identity_token: identityToken },
      });

      const response = await this.natsService.request(NatsSubjects.USER_IDENTITY_LINK, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const parsed: LinkIdentityNatsResponse = JSON.parse(responseText);

      logger.debug(req, 'link_identity', 'Full NATS link-identity response', {
        raw_response: responseText,
        parsed_keys: Object.keys(parsed),
        parsed_response: parsed,
      });

      return parsed;
    } catch (error) {
      logger.warning(req, 'link_identity', 'NATS link identity failed', {
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the identity linking service. Please try again later.',
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Failed to link identity. Please try again.',
      };
    }
  }

  /**
   * Get all emails for the authenticated user from auth-service
   * @param req - Express request object for logging
   * @param userIdentifier - User's subject ID (e.g. auth0|123456789), username, or email — sent as raw string to auth-service which resolves it without JWT audience validation
   * @returns Primary email and list of alternate emails
   */
  public async getUserEmails(req: Request, userIdentifier: string): Promise<EmailManagementData | null> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'get_user_emails', 'Fetching user emails via NATS');

    try {
      const payload = JSON.stringify({ user: { auth_token: userIdentifier } });
      const response = await this.natsService.request(NatsSubjects.USER_EMAILS_READ, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const parsed = JSON.parse(responseText);

      if (!parsed.success || !parsed.data) {
        logger.warning(req, 'get_user_emails', 'NATS user_emails.read returned unsuccessful', {
          error: parsed.error,
          message: parsed.message,
        });
        return null;
      }

      logger.debug(req, 'get_user_emails', 'Fetched user emails', {
        alternate_count: parsed.data.alternate_emails?.length ?? 0,
      });

      return parsed.data as EmailManagementData;
    } catch (error) {
      logger.warning(req, 'get_user_emails', 'Failed to fetch user emails via NATS', {
        err: error,
      });
      return null;
    }
  }

  /**
   * Set an alternate email as the primary email for the user
   * @param req - Express request object for logging
   * @param authToken - Management token with sufficient scope (Flow C or M2M)
   * @param email - The email address to make primary
   * @returns Response indicating success or failure
   */
  public async setPrimaryEmail(req: Request, authToken: string, email: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'set_primary_email', 'Setting primary email via NATS', { email });

    try {
      const payload = JSON.stringify({ user: { auth_token: authToken }, email });
      const response = await this.natsService.request(NatsSubjects.USER_EMAILS_SET_PRIMARY, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const parsed = JSON.parse(responseText);

      logger.debug(req, 'set_primary_email', 'NATS set_primary_email response', {
        success: parsed.success,
        error: parsed.error,
      });

      return parsed;
    } catch (error) {
      logger.warning(req, 'set_primary_email', 'NATS set primary email failed', {
        email,
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the email service. Please try again later.',
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Failed to update primary email. Please try again.',
      };
    }
  }

  /**
   * Claim a system-managed alias (e.g. `<alias>@linux.com`) as a verified
   * linked identity on the caller's account, via auth-service `add_alias`.
   *
   * Requires a management token carrying the `update:current_user_identities`
   * scope (the same Flow C token used by link/unlink/set-primary), since the
   * claim creates and links an Auth0 identity. Once claimed the alias is
   * immutable and surfaces in `user_emails.read` as an alternate email.
   *
   * @param req - Express request object for logging
   * @param managementToken - Flow C management token (update:current_user_identities)
   * @param alias - Local part of the desired address (no `@` or domain)
   * @param domain - Domain to claim under; must be in auth-service ALLOWED_ALIAS_DOMAINS
   */
  public async addAlias(req: Request, managementToken: string, alias: string, domain: string): Promise<AddAliasNatsResponse> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'add_alias', 'Claiming alias via NATS', { domain });

    try {
      const payload = JSON.stringify({ user: { auth_token: managementToken }, alias, domain });
      const response = await this.natsService.request(NatsSubjects.ADD_ALIAS, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const parsed: AddAliasNatsResponse = JSON.parse(codec.decode(response.data));

      logger.debug(req, 'add_alias', 'Received add alias response', { success: parsed.success, error: parsed.error });

      return parsed;
    } catch (error) {
      logger.warning(req, 'add_alias', 'NATS add alias failed', { domain, err: error });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return { success: false, error: 'alias_service_unavailable' };
      }

      return { success: false, error: 'internal_error' };
    }
  }

  /**
   * Unlink an identity from a user account
   * @param req - Express request object for logging
   * @param authToken - Management token with update:current_user_identities scope
   * @param provider - Identity provider (e.g., 'github', 'linkedin')
   * @param identityId - The provider-specific user ID to unlink
   * @returns Response indicating success or failure
   */
  public async unlinkIdentity(req: Request, authToken: string, provider: string, identityId: string): Promise<UnlinkIdentityNatsResponse> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'unlink_identity', 'Unlinking identity via NATS', { provider, identity_id: identityId });

    try {
      const payload = JSON.stringify({
        user: { auth_token: authToken },
        unlink: { provider, identity_id: identityId },
      });

      const response = await this.natsService.request(NatsSubjects.USER_IDENTITY_UNLINK, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const responseText = codec.decode(response.data);
      const parsed: UnlinkIdentityNatsResponse = JSON.parse(responseText);

      logger.debug(req, 'unlink_identity', 'Full NATS unlink-identity response', {
        raw_response: responseText,
        parsed_keys: Object.keys(parsed),
        parsed_response: parsed,
      });

      return parsed;
    } catch (error) {
      logger.warning(req, 'unlink_identity', 'NATS unlink identity failed', {
        provider,
        identity_id: identityId,
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the identity unlinking service. Please try again later.',
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Failed to unlink identity. Please try again.',
      };
    }
  }

  /**
   * Send a password reset link via auth-service NATS
   * @param req - Express request object for logging
   * @param managementToken - Flow C management token (must carry update:current_user_metadata scope)
   */
  public async sendPasswordResetLink(req: Request, managementToken: string): Promise<ResetPasswordLinkNatsResponse> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'send_password_reset_link', 'Requesting password reset link via NATS');

    try {
      const payload = JSON.stringify({ token: managementToken });

      const response = await this.natsService.request(NatsSubjects.PASSWORD_RESET_LINK, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const parsed: ResetPasswordLinkNatsResponse = JSON.parse(codec.decode(response.data));
      return parsed;
    } catch (error) {
      logger.warning(req, 'send_password_reset_link', 'NATS send password reset link failed', {
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return {
          success: false,
          error: 'Service temporarily unavailable',
          message: 'Unable to reach the password reset service. Please try again later.',
        };
      }

      return {
        success: false,
        error: 'Internal server error',
        message: 'Failed to send password reset email. Please try again.',
      };
    }
  }

  /**
   * Change the user's password via auth-service NATS
   * @param req - Express request object for logging
   * @param managementToken - Flow C management token (must carry update:current_user_metadata scope)
   * @param currentPassword - The user's current password
   * @param newPassword - The desired new password
   */
  public async changePassword(
    req: Request,
    managementToken: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message?: string; error?: string }> {
    const codec = this.natsService.getCodec();

    logger.debug(req, 'change_password', 'Changing password via NATS');

    try {
      const payload = JSON.stringify({ token: managementToken, current_password: currentPassword, new_password: newPassword });
      const response = await this.natsService.request(NatsSubjects.PASSWORD_UPDATE, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });

      const parsed = JSON.parse(codec.decode(response.data));
      return parsed;
    } catch (error) {
      logger.warning(req, 'change_password', 'NATS change password failed', {
        err: error,
      });

      if (error instanceof Error && (error.message.includes('timeout') || error.message.includes('503'))) {
        return { success: false, error: 'Service temporarily unavailable', message: 'Unable to reach the password service. Please try again later.' };
      }

      return { success: false, error: 'Internal server error', message: 'Failed to change password. Please try again.' };
    }
  }

  /**
   * Non-throwing variant for callers that can degrade gracefully (e.g. email backfill).
   * Returns an empty array on failure. Use listIdentities() when identity data is critical.
   */
  public async listIdentitiesSafe(req: Request): Promise<Auth0Identity[]> {
    try {
      return await this.listIdentities(req);
    } catch (error) {
      logger.warning(req, 'list_identities_safe', 'Identity list unavailable — continuing without it', { err: error });
      return [];
    }
  }

  /**
   * List the effective user's linked identities via NATS.
   *
   * auth-service only lists identities for a principal proven by a token it verifies, so the
   * request's bearer token is sent — never a bare sub, username, or email, which it rejects with
   * "a valid JWT token is required". During impersonation `req.bearerToken` is the target's
   * impersonation token, so the target's identities are returned.
   * @param req - Express request carrying the effective user's bearer token
   * @returns Array of Auth0 linked identities
   * @throws {AuthenticationError} 401 when the request has no bearer token
   * @throws {MicroserviceError} 503 when the auth service is unavailable
   */
  public async listIdentities(req: Request): Promise<Auth0Identity[]> {
    const authToken = req.bearerToken;
    if (!authToken) {
      throw new AuthenticationError('Authentication required to list identities', {
        operation: 'list_identities',
        service: 'email_verification_service',
        path: req.path,
      });
    }

    const codec = this.natsService.getCodec();

    logger.debug(req, 'list_identities', 'Listing user identities via NATS');

    let parsed: ListIdentitiesNatsResponse;
    try {
      const payload = JSON.stringify({ user: { auth_token: authToken } });
      const response = await this.natsService.request(NatsSubjects.USER_IDENTITY_LIST, codec.encode(payload), {
        timeout: NATS_CONFIG.REQUEST_TIMEOUT,
      });
      const responseText = codec.decode(response.data);
      parsed = JSON.parse(responseText);

      logger.debug(req, 'list_identities', 'Raw NATS USER_IDENTITY_LIST response', {
        raw_response: responseText,
        parsed_success: parsed.success,
        parsed_data: parsed.data,
        parsed_error: parsed.error,
      });
    } catch (error) {
      logger.warning(req, 'list_identities', 'Failed to list identities via NATS', { err: error });
      throw this.authServiceUnavailable('list_identities');
    }

    if (!parsed.success || !parsed.data) {
      logger.warning(req, 'list_identities', 'NATS identity list returned unsuccessful', {
        error: parsed.error,
        message: parsed.message,
      });
      throw this.authServiceUnavailable('list_identities');
    }

    logger.debug(req, 'list_identities', 'Fetched identities via NATS', { identity_count: parsed.data.length });
    return parsed.data;
  }

  private authServiceUnavailable(operation: string): MicroserviceError {
    return new MicroserviceError('Auth service temporarily unavailable', 503, 'AUTH_SERVICE_UNAVAILABLE', {
      operation,
      service: 'email_verification_service',
    });
  }
}
