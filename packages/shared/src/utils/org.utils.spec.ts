// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { OrganizationSuggestion } from '../interfaces';
import { matchesOrgQuery, mergeOrgSuggestions, normalizeOrgKey } from './org.utils';

/** Builds an OrganizationSuggestion fixture, defaulting fields so tests set only what they assert on. */
function org(partial: Partial<OrganizationSuggestion>): OrganizationSuggestion {
  return {
    name: 'Acme',
    domain: '',
    ...partial,
  };
}

describe('normalizeOrgKey', () => {
  it('keys by domain when present, ignoring case, scheme, www, and trailing slash', () => {
    expect(normalizeOrgKey(org({ name: 'Example', domain: 'https://WWW.Example.com/' }))).toBe('domain:example.com');
    expect(normalizeOrgKey(org({ name: 'Different Name', domain: 'example.com' }))).toBe('domain:example.com');
  });

  it('falls back to the normalized name when there is no domain', () => {
    expect(normalizeOrgKey(org({ name: '  VelocityEngine ', domain: '' }))).toBe('name:velocityengine');
  });

  it('never collides a name key with a domain key', () => {
    expect(normalizeOrgKey(org({ name: 'example.com', domain: '' }))).not.toBe(normalizeOrgKey(org({ name: 'x', domain: 'example.com' })));
  });

  it('keys a scheme-less host with a path the same as the bare host', () => {
    expect(normalizeOrgKey(org({ name: 'x', domain: 'example.com/path' }))).toBe(normalizeOrgKey(org({ name: 'y', domain: 'example.com' })));
  });

  it('returns a deterministic key without throwing on an unparseable scheme value', () => {
    const key = normalizeOrgKey(org({ name: 'x', domain: 'https://[' }));
    expect(typeof key).toBe('string');
    expect(normalizeOrgKey(org({ name: 'x', domain: 'https://[' }))).toBe(key);
  });
});

describe('matchesOrgQuery', () => {
  it('matches by case-insensitive name substring', () => {
    expect(matchesOrgQuery(org({ name: 'VelocityEngine' }), 'velo')).toBe(true);
    expect(matchesOrgQuery(org({ name: 'VelocityEngine' }), 'ENGINE')).toBe(true);
  });

  it('does not match on an empty or whitespace query', () => {
    expect(matchesOrgQuery(org({ name: 'VelocityEngine' }), '')).toBe(false);
    expect(matchesOrgQuery(org({ name: 'VelocityEngine' }), '   ')).toBe(false);
  });

  it('does not match unrelated names', () => {
    expect(matchesOrgQuery(org({ name: 'Acme' }), 'velo')).toBe(false);
  });
});

describe('mergeOrgSuggestions', () => {
  it('returns local entries ahead of remote entries', () => {
    const local = [org({ name: 'VelocityEngine' })];
    const remote = [org({ name: 'Acme', domain: 'acme.com' })];
    expect(mergeOrgSuggestions(local, remote).map((o) => o.name)).toEqual(['VelocityEngine', 'Acme']);
  });

  it('drops a remote entry that duplicates a local one by domain, keeping the local casing and logo', () => {
    const local = [org({ name: 'Example Inc', domain: 'example.com', logo: 'https://logo/local.png' })];
    const remote = [org({ name: 'example', domain: 'https://www.example.com', logo: 'https://logo/remote.png' })];
    const merged = mergeOrgSuggestions(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual(local[0]);
  });

  it('dedupes by name when neither entry has a domain', () => {
    const local = [org({ name: 'VelocityEngine' })];
    const remote = [org({ name: 'velocityengine' })];
    expect(mergeOrgSuggestions(local, remote)).toHaveLength(1);
  });

  it('passes remote through when local is empty', () => {
    const remote = [org({ name: 'Acme', domain: 'acme.com' }), org({ name: 'Beta', domain: 'beta.com' })];
    expect(mergeOrgSuggestions([], remote)).toEqual(remote);
  });

  it('returns local when remote is empty', () => {
    const local = [org({ name: 'VelocityEngine' })];
    expect(mergeOrgSuggestions(local, [])).toEqual(local);
  });

  it('collapses a domainless session org into the canonical domained one with the same name', () => {
    const local = [org({ name: 'Google', domain: '' })];
    const remote = [org({ name: 'google', domain: 'google.com', logo: 'https://logo/google.png' })];
    const merged = mergeOrgSuggestions(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0].domain).toBe('google.com');
    expect(merged[0].logo).toBe('https://logo/google.png');
  });

  it('dedupes within the local list itself', () => {
    const local = [org({ name: 'VelocityEngine' }), org({ name: 'velocityengine' })];
    expect(mergeOrgSuggestions(local, [])).toHaveLength(1);
  });

  it('preserves a domainless CDP id by merging it onto the matching domained record', () => {
    const remote = [
      org({ name: 'Acme Corp', domain: '', id: 'cdp-123' }),
      org({ name: 'acme corp', domain: 'acme-corp.example', logo: 'https://logo/acme-corp.png' }),
    ];
    const merged = mergeOrgSuggestions([], remote);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual({ name: 'acme corp', domain: 'acme-corp.example', logo: 'https://logo/acme-corp.png', id: 'cdp-123' });
  });

  it('preserves a domainless CDP id regardless of whether the domained record appears first', () => {
    const remote = [
      org({ name: 'acme corp', domain: 'acme-corp.example', logo: 'https://logo/acme-corp.png' }),
      org({ name: 'Acme Corp', domain: '', id: 'cdp-123' }),
    ];
    const merged = mergeOrgSuggestions([], remote);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual({ name: 'acme corp', domain: 'acme-corp.example', logo: 'https://logo/acme-corp.png', id: 'cdp-123' });
  });

  it('keeps a domainless CDP id entry as-is when there is no domained match', () => {
    const remote = [org({ name: 'Acme Corp', domain: '', id: 'cdp-123' })];
    const merged = mergeOrgSuggestions([], remote);
    expect(merged).toEqual(remote);
  });

  it('does not overwrite an id already present on the domained record', () => {
    const remote = [
      org({ name: 'Acme Corp', domain: '', id: 'cdp-name-match' }),
      org({ name: 'acme corp', domain: 'acme-corp.example', id: 'cdp-domain-match' }),
    ];
    const merged = mergeOrgSuggestions([], remote);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('cdp-domain-match');
  });

  it('preserves an id from a same-domain duplicate onto the local record that lacks one', () => {
    const local = [org({ name: 'Acme Corp', domain: 'acme-corp.example', logo: 'https://logo/local.png' })];
    const remote = [org({ name: 'Acme Corp Inc', domain: 'https://www.acme-corp.example/', id: 'cdp-domain-dup' })];
    const merged = mergeOrgSuggestions(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual({ name: 'Acme Corp', domain: 'acme-corp.example', logo: 'https://logo/local.png', id: 'cdp-domain-dup' });
  });

  it('keeps the local id when the local record already has one and a same-domain duplicate does not', () => {
    const local = [org({ name: 'Acme Corp', domain: 'acme-corp.example', id: 'cdp-local' })];
    const remote = [org({ name: 'Acme Corp', domain: 'acme-corp.example' })];
    const merged = mergeOrgSuggestions(local, remote);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('cdp-local');
  });

  it('preserves an id from a same-name domainless duplicate regardless of which one carries it', () => {
    const remoteIdFirst = [org({ name: 'Acme Corp', domain: '', id: 'cdp-dup' }), org({ name: 'acme corp', domain: '' })];
    expect(mergeOrgSuggestions([], remoteIdFirst)).toEqual([{ name: 'Acme Corp', domain: '', id: 'cdp-dup' }]);

    const remoteIdSecond = [org({ name: 'Acme Corp', domain: '' }), org({ name: 'acme corp', domain: '', id: 'cdp-dup' })];
    expect(mergeOrgSuggestions([], remoteIdSecond)).toEqual([{ name: 'Acme Corp', domain: '', id: 'cdp-dup' }]);
  });

  it('does not share an id between two different domains that happen to share a display name', () => {
    const local = [org({ name: 'Acme', domain: 'acme-us.example' })];
    const remote = [org({ name: 'Acme', domain: 'acme-uk.example', id: 'cdp-uk' })];
    const merged = mergeOrgSuggestions(local, remote);
    expect(merged).toHaveLength(2);
    expect(merged.find((o) => o.domain === 'acme-us.example')?.id).toBeUndefined();
    expect(merged.find((o) => o.domain === 'acme-uk.example')?.id).toBe('cdp-uk');
  });

  it('keeps a domainless id-bearing CDP hit as its own row when its name is ambiguous across domains', () => {
    const remote = [
      org({ name: 'Acme', domain: '', id: 'cdp-name-only' }),
      org({ name: 'Acme', domain: 'acme-us.example' }),
      org({ name: 'Acme', domain: 'acme-uk.example' }),
    ];
    const merged = mergeOrgSuggestions([], remote);
    expect(merged).toHaveLength(3);
    expect(merged.find((o) => !o.domain)?.id).toBe('cdp-name-only');
    expect(merged.find((o) => o.domain === 'acme-us.example')?.id).toBeUndefined();
    expect(merged.find((o) => o.domain === 'acme-uk.example')?.id).toBeUndefined();
  });

  it('keeps a partial CDP hit when a same-name directory row shares a different CDP company’s domain', () => {
    const exact = org({ name: 'Acme', domain: 'acme.example', id: 'cdp-exact' });
    const partial = org({ name: 'Acme Holdings', domain: '', id: 'cdp-partial' });
    const directory = org({ name: 'Acme Holdings', domain: 'acme.example' });
    const suggestions = [exact, partial, directory];

    expect(mergeOrgSuggestions([], suggestions, true)).toEqual([exact, partial]);
    expect(mergeOrgSuggestions([], suggestions)).toEqual([exact]);
  });

  it('keeps an exact CDP match ahead of partial matches when enriching it with a directory row', () => {
    const exact = org({ name: 'Acme', id: 'cdp-exact' });
    const partial = org({ name: 'Acme Holdings', id: 'cdp-partial' });
    const directory = org({ name: 'Acme', domain: 'acme.example', logo: 'https://acme.example/logo.svg' });
    const enriched = { ...directory, id: exact.id };
    const suggestions = [exact, partial, directory];

    expect(mergeOrgSuggestions([], suggestions, true)).toEqual([enriched, partial]);
    expect(mergeOrgSuggestions([], suggestions)).toEqual([partial, enriched]);
  });

  it.each([false, true])('keeps both CDP IDs when their directory rows share a domain (remembered hit: %s)', (remembered) => {
    const motors = org({ name: 'Acme Motors', id: 'cdp-motors' });
    const labs = org({ name: 'Acme Labs', id: 'cdp-labs' });
    const motorsDirectory = org({ name: motors.name, domain: 'https://www.acme.example/' });
    const labsDirectory = org({ name: labs.name, domain: 'acme.example' });
    const local = remembered ? [motors] : [];
    const remote = [...(remembered ? [] : [motors]), labs, motorsDirectory, labsDirectory];

    expect(mergeOrgSuggestions(local, remote, true)).toEqual(remembered ? [labs, motors, motorsDirectory] : [motors, labs, motorsDirectory]);
  });

  it('keeps the exact CDP match first when a remembered partial hit already carries its domain', () => {
    const exact = org({ name: 'Acme', domain: 'acme.example', id: 'cdp-exact' });
    const partial = org({ name: 'Acme Holdings', domain: 'acme.example', id: 'cdp-partial', cdpPartial: true });
    const directory = org({ name: 'Acme Holdings', domain: 'acme.example' });
    expect(mergeOrgSuggestions([partial], [exact, directory], true)).toEqual([exact, partial]);
  });

  it('keeps a remembered website when a fresh same-ID row has none and another CDP company shares the name', () => {
    const fresh = org({ name: 'Acme', id: 'cdp-acme', cdpPartial: true });
    const other = org({ name: 'Acme', id: 'cdp-other', cdpPartial: true });
    const remembered = org({ name: 'Acme', domain: 'acme.example', logo: 'https://acme.example/logo.svg', id: 'cdp-acme', cdpPartial: true });

    expect(mergeOrgSuggestions([remembered], [fresh, other], true)).toEqual([{ ...fresh, domain: remembered.domain, logo: remembered.logo }, other]);
  });

  it('preserves partial provenance when enriching the suggestion with a directory website', () => {
    const partial = org({ name: 'Acme Holdings', id: 'cdp-partial', cdpPartial: true });
    const directory = org({ name: 'Acme Holdings', domain: 'acme.example', logo: 'https://acme.example/logo.svg' });
    expect(mergeOrgSuggestions([], [partial, directory], true)).toEqual([{ ...directory, id: partial.id, cdpPartial: true }]);
  });
});
