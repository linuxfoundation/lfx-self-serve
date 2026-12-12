// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WalletPassBrand } from '../interfaces';

/** LaunchDarkly boolean flag, the only rollout switch: wallet pass on for the evaluated user (Manish now, everyone at launch). */
export const WALLET_PASS_FLAG = 'event-wallet-pass';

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
  /** Optional: defaults to `WALLET_GOOGLE_DEFAULT_ISSUER_ID`. */
  googleIssuerId: 'WALLET_GOOGLE_ISSUER_ID',
  /** The service-account key JSON as downloaded from Google Cloud, either as-is or base64-encoded (one line, easier in a .env file). */
  googleServiceAccountKey: 'WALLET_GOOGLE_SERVICE_ACCOUNT_KEY',
} as const;

/** The LFX Google Wallet issuer. An issuer ID is an identifier, not a secret; only the service-account key is. */
export const WALLET_GOOGLE_DEFAULT_ISSUER_ID = '3388000000023255302';
export const WALLET_GOOGLE_WALLET_SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
export const WALLET_GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const WALLET_GOOGLE_API_BASE_URL = 'https://walletobjects.googleapis.com/walletobjects/v1';
export const WALLET_GOOGLE_REQUEST_TIMEOUT_MS = 8000;

export const WALLET_PASS_ORGANIZATION_NAME = 'The Linux Foundation';

/** Where the pass links back to when the BFF has no public base URL configured. */
export const WALLET_PASS_DEFAULT_APP_URL = 'https://app.lfx.dev';

/**
 * Pass branding by foundation slug (`WalletPassRegistration.foundation`). AAIF values are the default; add an entry as each foundation
 * supplies its brand kit. The logo is the LF mark until the foundation logos land.
 */
export const WALLET_PASS_DEFAULT_BRAND: WalletPassBrand = {
  issuerName: 'The Linux Foundation',
  backgroundColor: '#003778',
  labelColor: '#B3C7E0',
  valueColor: '#FFFFFF',
  logoUrl: 'https://app.lfx.dev/images/logo_lf_icon.png',
  codeOfConductUrl: 'https://events.linuxfoundation.org/about/code-of-conduct/',
};

/** Google Wallet save-link base; the skinny JWT is appended. */
export const WALLET_GOOGLE_SAVE_URL = 'https://pay.google.com/gp/v/save/';

export const WALLET_PASS_BRANDS: Readonly<Record<string, WalletPassBrand>> = {};

/**
 * INTERIM: the only Cvent event the interim registration lookup serves (TEST ONE PAGE FORM 2027). Replaced when the lfx-v2-event-service
 * endpoint lands; every other event keeps failing as unavailable.
 */
export const WALLET_PASS_INTERIM_CVENT_EVENT_ID = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';

/** Log operation name of the interim Cvent registration lookup. */
export const WALLET_PASS_CVENT_LOOKUP_OPERATION = 'wallet_pass_cvent_lookup';

/** Contacts that share an email are rare; this bounds the attendee reads a single pass request triggers. Past it the lookup reports unavailable, never "not registered". */
export const WALLET_PASS_MAX_CONTACTS_CHECKED = 5;

/** Log operation name of the event-service registration lookup. */
export const WALLET_PASS_EVENT_SERVICE_OPERATION = 'wallet_pass_event_service_lookup';

/** How long an Accepted registration is kept in server memory per person and event (the event service rate-limits this read per person). */
export const WALLET_PASS_REGISTRATION_CACHE_TTL_MS = 5 * 60 * 1000;
/** Upper bound on cached registrations; the oldest entries go first. */
export const WALLET_PASS_REGISTRATION_CACHE_MAX_ENTRIES = 1000;
/** How long a slug -> event_uid resolution is remembered (a resolution says nothing about a person). */
export const WALLET_PASS_EVENT_UID_CACHE_TTL_MS = 5 * 60 * 1000;
/** Upper bound on cached slug resolutions (slugs come from the URL, so the set is attacker-sized); the oldest entries go first. */
export const WALLET_PASS_EVENT_UID_CACHE_MAX_ENTRIES = 1000;
/** Event service event_uid: an opaque key; the warehouse EVENT_ID and the config id both fit this. */
export const WALLET_PASS_EVENT_UID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
/**
 * Warehouse EVENT_IDs with this prefix come from Gatewaze (events that are not in Cvent). The event service does not key on them, so such an id is
 * never sent to it, whatever its source (the registration row or the config).
 */
export const WALLET_PASS_UNSUPPORTED_EVENT_UID_PREFIX = 'gatewaze_';
/** How long an event's `/settings` answer is remembered; the events list asks once per registered event on every load. */
export const WALLET_PASS_SETTINGS_CACHE_TTL_MS = 60 * 1000;

/** Log operation name of the slug -> event_uid resolver. */
export const WALLET_PASS_EVENT_UID_RESOLVE_OPERATION = 'resolve_event_uid';
