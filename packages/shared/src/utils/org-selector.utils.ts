// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_ROLE_AUTHORITY_ORDER } from '../constants';
import type { OrgItem, OrgRoleGrantSets, OrgRolePersona } from '../interfaces';

/** Filter-grammar safety allowlist for usernames — accepts every char OIDC username/nickname claims actually use AND excludes the query-service separators `:` and `,`. Not a strict OIDC-claim format check. */
const FILTER_SAFE_USERNAME = /^[A-Za-z0-9._+\-@|]+$/;

/** `FILTER_SAFE_USERNAME` runs joined by single ASCII spaces: no leading, trailing or doubled space, and still never `:` or `,`. */
const PATH_SAFE_USERNAME = /^[A-Za-z0-9._+\-@|]+(?: [A-Za-z0-9._+\-@|]+)*$/;

/** Filter-grammar safety allowlist for path-segment identifiers — covers UUIDs and Salesforce IDs as a superset (`[A-Za-z0-9_-]`) AND excludes the query-service separators `:` and `,`. Not a strict UUID/SF-ID format check. */
const FILTER_SAFE_IDENTIFIER = /^[A-Za-z0-9_-]+$/;

/** True when the value can be safely interpolated into a `writers.username:<value>` / `auditors.username:<value>` query-service filter without altering the filter shape. */
export function isFilterSafeUsername(value: string): boolean {
  return value.length > 0 && value.length <= 256 && FILTER_SAFE_USERNAME.test(value);
}

/**
 * True when the value is a valid `:username` path parameter on the Org Lens person drawer routes: the
 * {@link isFilterSafeUsername} characters plus single inner spaces, which some legacy LF usernames hold
 * (lfx-self-serve-ops#2484). Only for values that are bound as query parameters or compared in memory; a
 * value interpolated into a query-service filter or a cache key must pass {@link isFilterSafeUsername},
 * which stays without the space because its other callers build both from the session username.
 */
export function isPathSafeUsername(value: string): boolean {
  return value.length > 0 && value.length <= 256 && PATH_SAFE_USERNAME.test(value);
}

/** True when the value can be safely interpolated into a `uid:<value>` / `sfid:<value>` query-service filter without altering the filter shape. Note: this is a SAFETY check, not a strict UUID/SF-ID format validator. */
export function isFilterSafeIdentifier(value: string): boolean {
  return value.length > 0 && value.length <= 64 && FILTER_SAFE_IDENTIFIER.test(value);
}

/**
 * The one `OrgItem.status` value the app gives meaning to: an LF membership that is currently in
 * force. `status` is an `omitempty` passthrough from the indexed doc — free-form upstream text
 * that other consumers only render — so the comparison is normalized (trim, case-fold) rather
 * than a literal, and callers degrade to "not known active" for anything else.
 */
const ORG_MEMBERSHIP_STATUS_ACTIVE = 'active';

/** True when the indexed membership status reads as currently active; false for absent, null or any other value. */
export function isActiveStatus(status: string | null | undefined): boolean {
  return status?.trim().toLowerCase() === ORG_MEMBERSHIP_STATUS_ACTIVE;
}

/** Switcher rows whose name contains the search term, case-insensitively; every row for a blank term. Shared by the BFF and the client so both halves of the list filter alike. */
export function filterOrgItemsByName(items: OrgItem[], name: string | undefined): OrgItem[] {
  const trimmed = name?.trim().toLowerCase();
  if (!trimmed) return items;
  return items.filter((item) => item.name.toLowerCase().includes(trimmed));
}

/** `best_match` when searching (prefix-rank first, then alphabetical), alphabetical otherwise. Returns a new array. */
export function sortOrgItemsByName(items: OrgItem[], name: string | undefined): OrgItem[] {
  const trimmed = name?.trim().toLowerCase();
  if (trimmed) {
    return [...items].sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(trimmed) ? 0 : 1;
      const bStarts = b.name.toLowerCase().startsWith(trimmed) ? 0 : 1;
      return aStarts - bStarts || a.name.localeCompare(b.name);
    });
  }
  return [...items].sort((a, b) => a.name.localeCompare(b.name));
}

/** The highest-authority persona the viewer holds on `uid`, or null with no grant at all. */
export function resolveOrgRolePersona(uid: string, grants: OrgRoleGrantSets): OrgRolePersona | null {
  for (const [persona, set] of ORG_ROLE_AUTHORITY_ORDER) {
    if (grants[set].has(uid)) return persona;
  }
  return null;
}
