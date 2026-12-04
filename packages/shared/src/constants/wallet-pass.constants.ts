// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** LaunchDarkly boolean flag: wallet pass on for the evaluated user (testers only at first). */
export const WALLET_PASS_FLAG = 'event-wallet-pass';
/** LaunchDarkly JSON flag: array of event slugs the pass is offered for (Secure Badge ID must be off for the plain QR to scan). */
export const WALLET_PASS_EVENTS_FLAG = 'event-wallet-pass-events';

export const WALLET_PASS_TOKEN_PURPOSE = 'wallet-pass-v1';
export const WALLET_PASS_TOKEN_TTL_MS = 5 * 60 * 1000;
/** The Save to Google Wallet link carries the check-in credential, so it expires. */
export const WALLET_PASS_GOOGLE_LINK_TTL_SECONDS = 60 * 60;
export const WALLET_PASS_SIGNING_KEY_INFO = 'lfx-one:wallet-pass:v1';
export const WALLET_PASS_TOKEN_MAX_LENGTH = 1024;

/** Config names the signing material is read from (values come from the secret store, never the repo). */
export const WALLET_PASS_ENV = {
  appleTypeId: 'WALLET_APPLE_PASS_TYPE_ID',
  appleTeamId: 'WALLET_APPLE_TEAM_ID',
  appleWwdr: 'WALLET_APPLE_WWDR_CERT',
  appleSignerCert: 'WALLET_APPLE_SIGNER_CERT',
  appleSignerKey: 'WALLET_APPLE_SIGNER_KEY',
  appleSignerKeyPassphrase: 'WALLET_APPLE_SIGNER_KEY_PASSPHRASE',
  googleIssuerId: 'WALLET_GOOGLE_ISSUER_ID',
  googleServiceAccountEmail: 'WALLET_GOOGLE_SERVICE_ACCOUNT_EMAIL',
  googlePrivateKey: 'WALLET_GOOGLE_PRIVATE_KEY',
} as const;

export const WALLET_PASS_ORGANIZATION_NAME = 'The Linux Foundation';
