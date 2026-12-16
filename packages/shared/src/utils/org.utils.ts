// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OrganizationSuggestion } from '../interfaces';

/** Null-safe normalization for case-insensitive comparison: coalesces nullish to '', trims, lowercases. */
function normalize(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Stable dedupe key for an organization suggestion.
 *
 * Domain is the stronger identity signal, so it wins when present: full URLs
 * (e.g. "https://Example.com/") collapse to their bare host ("example.com").
 * Falls back to the normalized name for free-text orgs that have no domain
 * (the meetings guest flow creates these). Keys are prefixed so a name that
 * happens to equal a bare domain can never collide with a real domain key.
 * Work-history callers can opt in to using the CDP ID for domainless results.
 */
export function normalizeOrgKey(org: Pick<OrganizationSuggestion, 'name' | 'domain' | 'id'>, preserveDistinctCdpIds = false): string {
  const domain = normalize(org.domain);
  if (domain) {
    let host = domain.includes('://') ? safeHost(domain) : domain;
    // Strip a leading www. and anything from the first slash so a bare host, a host with a
    // trailing slash, and a host with a path all key the same. Plain string ops (not regex)
    // to avoid a polynomial-backtracking pattern on slash-heavy input.
    if (host.startsWith('www.')) {
      host = host.slice(4);
    }
    const slashIndex = host.indexOf('/');
    if (slashIndex !== -1) {
      host = host.slice(0, slashIndex);
    }
    return `domain:${host}`;
  }
  if (preserveDistinctCdpIds && org.id) {
    return `id:${org.id}`;
  }
  return `name:${normalize(org.name)}`;
}

/**
 * True when an organization matches a typeahead query by name (case-insensitive
 * substring). Used to filter session-remembered orgs down to the current query
 * before merging them into upstream suggestions. An empty query matches nothing
 * so a blank field never floods the list with every remembered org.
 */
export function matchesOrgQuery(org: Pick<OrganizationSuggestion, 'name'>, query: string): boolean {
  const q = normalize(query);
  if (!q) {
    return false;
  }
  return normalize(org.name).includes(q);
}

/**
 * Merge locally-remembered organization suggestions with upstream (Clearbit)
 * results, local-first and deduped by {@link normalizeOrgKey}.
 *
 * The upstream org typeahead is served live from a third-party company database
 * that never contains user-invented orgs, so an org a user just created inline
 * would otherwise vanish from search. Merging the session's remembered orgs in
 * front of the upstream results keeps them one click away. Local entries win on
 * a key collision so the user's chosen name casing and logo are preserved.
 *
 * A free-text session org (no domain, e.g. "Google" typed inline) and the
 * canonical upstream org for the same name (domain + logo) key differently and
 * would otherwise both show, with the poorer free-text row on top. When a
 * domained entry exists for an unambiguous name, the domainless one is dropped
 * in favor of the richer record — unless the domainless row carries an `id`
 * and the name maps to 2+ different domains, in which case it can't be
 * attributed to any one of them and survives as its own row.
 * Work-history search also keeps distinct CDP IDs when the same name is shared.
 * When a resolved row can be enriched by a directory match, it keeps its position.
 */
export function mergeOrgSuggestions(
  local: OrganizationSuggestion[],
  remote: OrganizationSuggestion[],
  preserveDistinctCdpIds = false
): OrganizationSuggestion[] {
  const combined = [...local, ...remote];

  // First pass: note each name's canonical domained record, every domain key seen under
  // it (to detect an ambiguous name shared by 2+ domains), and any id to carry forward.
  const domainedByName = new Map<string, OrganizationSuggestion>();
  const domainKeysByName = new Map<string, Set<string>>();
  const idByDomainKey = new Map<string, string>();
  const idByName = new Map<string, string>();
  const cdpIdsByName = new Map<string, Set<string>>();
  for (const org of combined) {
    const name = normalize(org.name);
    if (preserveDistinctCdpIds && org.id) {
      const ids = cdpIdsByName.get(name) ?? new Set<string>();
      ids.add(org.id);
      cdpIdsByName.set(name, ids);
    }
    const domain = normalize(org.domain);
    if (domain) {
      if (!domainedByName.has(name)) {
        domainedByName.set(name, org);
      }
      const domainKey = normalizeOrgKey(org);
      if (!domainKeysByName.has(name)) {
        domainKeysByName.set(name, new Set());
      }
      domainKeysByName.get(name)!.add(domainKey);
      if (org.id && !idByDomainKey.has(domainKey)) {
        idByDomainKey.set(domainKey, org.id);
      }
    } else if (org.id && !idByName.has(name)) {
      idByName.set(name, org.id);
    }
  }

  // A directory domain without an explicit CDP ID may match several resolved names.
  // Check all candidates before enriching a hit or assigning an ID to a directory row.
  const ambiguousDirectoryDomains = new Set<string>();
  if (preserveDistinctCdpIds) {
    const candidateIdByDomain = new Map<string, string>();
    for (const [name, domainKeys] of domainKeysByName) {
      for (const id of cdpIdsByName.get(name) ?? []) {
        for (const domainKey of domainKeys) {
          if (idByDomainKey.has(domainKey)) {
            continue;
          }
          const candidateId = candidateIdByDomain.get(domainKey);
          if (candidateId && candidateId !== id) {
            ambiguousDirectoryDomains.add(domainKey);
          }
          candidateIdByDomain.set(domainKey, id);
        }
      }
    }
  }

  const domainedIds = new Set(idByDomainKey.values());
  const seen = new Set<string>();
  const merged: OrganizationSuggestion[] = [];

  for (const org of combined) {
    const name = normalize(org.name);
    const hasConflictingIds = (cdpIdsByName.get(name)?.size ?? 0) > 1;
    const nameIsUnambiguous = !hasConflictingIds && (domainKeysByName.get(name)?.size ?? 0) <= 1;

    if (!normalize(org.domain)) {
      // With conflicting CDP IDs, an unresolved row adds no identity; keep each
      // resolved row unless an explicit domain match already represents that ID.
      if (hasConflictingIds && (!org.id || domainedIds.has(org.id))) {
        continue;
      }
      // A same-name directory row may share a domain with a differently named
      // CDP company. It represents that domain's ID, not this partial hit.
      const domained = domainedByName.get(name);
      const directoryDomainKey = domained ? normalizeOrgKey(domained) : '';
      const domainedId = idByDomainKey.get(directoryDomainKey);
      const domainConflicts = preserveDistinctCdpIds && org.id && ((domainedId && domainedId !== org.id) || ambiguousDirectoryDomains.has(directoryDomainKey));
      const preservedId = nameIsUnambiguous ? idByName.get(name) : org.id;
      let finalOrg = preservedId && !org.id ? { ...org, id: preservedId } : org;
      if (domained && !domainConflicts && (nameIsUnambiguous || !org.id)) {
        if (!preserveDistinctCdpIds || !org.id) {
          continue;
        }
        // Enrich the resolved hit now so it keeps its rank; the later directory row dedupes by domain.
        finalOrg = { ...domained, id: org.id };
      }
      const key = normalizeOrgKey(finalOrg, preserveDistinctCdpIds);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push(finalOrg);
      continue;
    }

    // Prefer an existing id, then a same-domain duplicate's, then a same-name domainless
    // record's id — the latter only when both the name and domain are unambiguous.
    const domainKey = normalizeOrgKey(org);
    const canInferId = nameIsUnambiguous && !ambiguousDirectoryDomains.has(domainKey);
    const preservedId = org.id || idByDomainKey.get(domainKey) || (canInferId ? idByName.get(name) : undefined);
    const finalOrg = preservedId && !org.id ? { ...org, id: preservedId } : org;
    const key = normalizeOrgKey(finalOrg);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push(finalOrg);
  }

  return merged;
}

/** Extracts the host from a URL, returning the raw value unchanged if it is not parseable. */
function safeHost(value: string): string {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return value;
  }
}
