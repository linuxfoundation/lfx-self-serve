// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

export declare const MENTOR_INVITE_UPSTREAM_PATH: string;
export declare const MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN: RegExp;
export declare const CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN: RegExp;
export declare function redactCredentialUrl(rawUrl: string): string;
export declare function isUpstreamPeopleSearch(url: URL): boolean;
export declare function isUpstreamMarketingOsUpload(url: URL): boolean;
export declare function isUpstreamMarketingOsAdminPii(url: URL): boolean;
export declare const ICLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN: RegExp;
export declare function isUpstreamIclaSignatureSearch(url: URL): boolean;
export declare const CCLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN: RegExp;
export declare function isUpstreamCclaSignatureSearch(url: URL): boolean;
export declare const CLA_EVENTS_SEARCH_UPSTREAM_PATH_PATTERN: RegExp;
export declare function isUpstreamClaEventsSearch(url: URL): boolean;
