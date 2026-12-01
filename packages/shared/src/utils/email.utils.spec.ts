// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  emailsEqual,
  isMailtoSafeEmail,
  isMeetingInvitePrimarySentinel,
  isValidEmail,
  maskEmailForDisplay,
  maskEmailForLogs,
  parseEmailList,
  parseNamedEmailList,
  redactEmailAddresses,
} from './email.utils';

describe('isValidEmail', () => {
  it('accepts a well-formed address', () => {
    expect(isValidEmail('alice@example.com')).toBe(true);
  });

  it('trims surrounding whitespace before testing', () => {
    expect(isValidEmail('  alice@example.com  ')).toBe(true);
  });

  it.each([['no-at'], ['missing@tld'], ['@example.com'], ['alice@'], ['a b@example.com'], ['']])('rejects %p', (value) => {
    expect(isValidEmail(value)).toBe(false);
  });

  it('rejects null and undefined', () => {
    expect(isValidEmail(null)).toBe(false);
    expect(isValidEmail(undefined)).toBe(false);
  });
});

describe('isMailtoSafeEmail', () => {
  it.each([['alice@example.com'], ['first.last+tag@mail.corp.example'], ['a_b-c@sub-domain.example.org']])('accepts %p', (value) => {
    expect(isMailtoSafeEmail(value)).toBe(true);
  });

  it.each([
    ['a@example.com?bcc=b@example.org'],
    ['victim@example.com%0D%0ABcc:attacker@example.com'],
    ['a@example.com,b@example.org'],
    ['a@example.com;b@example.org'],
    ['a@example.com#frag'],
    ['a@b@example.com'],
    [' alice@example.com'],
    ['alice@example'],
    ['alice@.example.com'],
    [''],
    [null],
    [undefined],
  ])('rejects %p', (value) => {
    expect(isMailtoSafeEmail(value)).toBe(false);
  });
});

describe('parseEmailList', () => {
  it('returns empty buckets for empty/nullish input', () => {
    expect(parseEmailList('')).toEqual({ valid: [], invalid: [], duplicates: [] });
    expect(parseEmailList(null)).toEqual({ valid: [], invalid: [], duplicates: [] });
    expect(parseEmailList(undefined)).toEqual({ valid: [], invalid: [], duplicates: [] });
  });

  it('splits on commas, semicolons, whitespace, and newlines', () => {
    const raw = 'a@example.com, b@example.com; c@example.com\nd@example.com\te@example.com';
    expect(parseEmailList(raw).valid).toEqual(['a@example.com', 'b@example.com', 'c@example.com', 'd@example.com', 'e@example.com']);
  });

  it('normalizes to lowercase and trims each token', () => {
    expect(parseEmailList('  Alice@Example.COM ').valid).toEqual(['alice@example.com']);
  });

  it('de-duplicates case-insensitively, preserving first-seen order, and reports each dup once', () => {
    const result = parseEmailList('alice@example.com, ALICE@example.com, bob@example.com, alice@example.com');
    expect(result.valid).toEqual(['alice@example.com', 'bob@example.com']);
    expect(result.duplicates).toEqual(['alice@example.com']);
  });

  it('collects invalid tokens separately with original casing and keeps valid ones', () => {
    const result = parseEmailList('Good@Example.com, not-an-email, also bad@, real@corp.io');
    expect(result.valid).toEqual(['good@example.com', 'real@corp.io']);
    expect(result.invalid).toEqual(['not-an-email', 'also', 'bad@']);
  });

  it('ignores empty tokens produced by trailing/duplicate separators', () => {
    expect(parseEmailList(',,a@example.com,,\n\n').valid).toEqual(['a@example.com']);
  });
});

describe('emailsEqual', () => {
  it('matches identical addresses', () => {
    expect(emailsEqual('alice@example.com', 'alice@example.com')).toBe(true);
  });

  it('ignores casing differences between upstreams', () => {
    expect(emailsEqual('Alice@Example.COM', 'alice@example.com')).toBe(true);
  });

  it('ignores surrounding whitespace', () => {
    expect(emailsEqual('  alice@example.com ', 'alice@example.com')).toBe(true);
  });

  it('rejects different addresses', () => {
    expect(emailsEqual('alice@example.com', 'bob@example.com')).toBe(false);
  });

  it.each([
    [null, 'alice@example.com'],
    ['alice@example.com', null],
    [undefined, undefined],
    ['', ''],
  ])('returns false when either side is missing (%p, %p)', (a, b) => {
    expect(emailsEqual(a, b)).toBe(false);
  });
});

describe('redactEmailAddresses', () => {
  it('replaces a single embedded address', () => {
    expect(redactEmailAddresses('alice@example.com is not an active, verified address')).toBe('[redacted-email] is not an active, verified address');
  });

  it('replaces every address when more than one is embedded', () => {
    expect(redactEmailAddresses('alice@example.com and bob@example.com both failed')).toBe('[redacted-email] and [redacted-email] both failed');
  });

  it('leaves text unchanged when no address is present', () => {
    expect(redactEmailAddresses('something else broke')).toBe('something else broke');
  });

  it.each([
    ['', ''],
    [null, ''],
    [undefined, ''],
  ])('returns an empty string for %p', (value, expected) => {
    expect(redactEmailAddresses(value)).toBe(expected);
  });
});

describe('isMeetingInvitePrimarySentinel', () => {
  it('recognizes the sentinel', () => {
    expect(isMeetingInvitePrimarySentinel('primary')).toBe(true);
  });

  it.each(['Primary', 'PRIMARY', '  primary  '])('matches upstream case-insensitively and trims (%p)', (value) => {
    expect(isMeetingInvitePrimarySentinel(value)).toBe(true);
  });

  it.each(['primary@example.com', 'alice@example.com', '', null, undefined])('rejects anything else (%p)', (value) => {
    expect(isMeetingInvitePrimarySentinel(value)).toBe(false);
  });
});

describe('maskEmailForLogs', () => {
  it('replaces the mailbox with *** and keeps the domain', () => {
    expect(maskEmailForLogs('Ada.Lovelace@Example.COM')).toBe('***@example.com');
  });

  it('trims surrounding whitespace before masking', () => {
    expect(maskEmailForLogs('  ada@example.com  ')).toBe('***@example.com');
  });

  it('reports an absent address without inventing a shape', () => {
    expect(maskEmailForLogs('')).toBe('(none)');
    expect(maskEmailForLogs(null)).toBe('(none)');
    expect(maskEmailForLogs(undefined)).toBe('(none)');
  });

  // Anything that is not a single-@ address is collapsed wholesale: these reach the helper when a
  // caller passes a username instead of an email, and echoing the unrecognised value back into
  // the log is exactly the leak the helper exists to prevent.
  it.each(['notanemail', '@example.com', 'ada@', 'ada@example@com'])('collapses non-addresses (%p)', (value) => {
    expect(maskEmailForLogs(value)).toBe('[redacted-email]');
  });
});

describe('maskEmailForDisplay', () => {
  it('keeps the start of the mailbox and host and the top-level domain', () => {
    expect(maskEmailForDisplay('jane.doe+news@example.org')).toBe('ja***@exam***.org');
  });

  it('shows less of a short mailbox or host', () => {
    expect(maskEmailForDisplay('abc@acme.test')).toBe('a***@a***.test');
    expect(maskEmailForDisplay('ab@xy.test')).toBe('a***@x***.test');
  });

  it('shows nothing of a one-character mailbox or host', () => {
    expect(maskEmailForDisplay('a@x.test')).toBe('***@***.test');
    expect(maskEmailForDisplay('a@example.test')).toBe('***@exam***.test');
  });

  it('keeps only the last label of a multi-label domain', () => {
    expect(maskEmailForDisplay('jane.doe@mail.example.test')).toBe('ja***@mail***.test');
  });

  it('lowercases the domain and trims whitespace', () => {
    expect(maskEmailForDisplay('  Ada@Example.COM ')).toBe('A***@exam***.com');
  });

  it('collapses anything that is not an address to ***', () => {
    expect(maskEmailForDisplay('')).toBe('***');
    expect(maskEmailForDisplay(null)).toBe('***');
    expect(maskEmailForDisplay('not-an-email')).toBe('***');
    expect(maskEmailForDisplay('a@b@example.com')).toBe('***');
    expect(maskEmailForDisplay('@example.com')).toBe('***');
    expect(maskEmailForDisplay('ada@localhost')).toBe('***');
  });
});

describe('parseNamedEmailList', () => {
  it.each([
    ['a@acme.example, b@acme.example', ['a@acme.example', 'b@acme.example']],
    ['a@acme.example;b@acme.example', ['a@acme.example', 'b@acme.example']],
    ['a@acme.example b@acme.example\nc@acme.example', ['a@acme.example', 'b@acme.example', 'c@acme.example']],
    ['(a@acme.example), "b@acme.example".', ['a@acme.example', 'b@acme.example']],
    ['hello world, not-an-address', []],
    ['oops@, ok@acme.example', ['oops@', 'ok@acme.example']],
    ["'team@acme.example, o'neil@acme.example", ["'team@acme.example", "o'neil@acme.example"]],
    ["'quoted@acme.example'", ['quoted@acme.example']],
  ])('reads the addresses in %j', (raw, emails) => {
    expect(parseNamedEmailList(raw).map((entry) => entry.email)).toEqual(emails);
  });

  it('keeps the name of a Name <email> entry, in order with bare addresses', () => {
    expect(parseNamedEmailList('x@acme.example, Ada Lovelace <ada@acme.example>; "Grace Hopper" <grace@acme.example>, <anon@acme.example>')).toEqual([
      { name: '', email: 'x@acme.example' },
      { name: 'Ada Lovelace', email: 'ada@acme.example' },
      { name: 'Grace Hopper', email: 'grace@acme.example' },
      { name: '', email: 'anon@acme.example' },
    ]);
  });

  it('ends a name at a bare address before it, and keeps a quoted name with a comma whole', () => {
    expect(parseNamedEmailList('a@acme.example Ada <ada@acme.example>, "Lovelace, Ada" <ada2@acme.example>')).toEqual([
      { name: '', email: 'a@acme.example' },
      { name: 'Ada', email: 'ada@acme.example' },
      { name: 'Lovelace, Ada', email: 'ada2@acme.example' },
    ]);
  });

  it('returns nothing for empty input', () => {
    expect(parseNamedEmailList(null)).toEqual([]);
    expect(parseNamedEmailList('')).toEqual([]);
  });
});
