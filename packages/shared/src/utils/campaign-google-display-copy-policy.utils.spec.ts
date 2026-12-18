// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { GoogleDisplayCopyField } from '../interfaces/campaign.interface';
import { googleDisplayCopyPolicyProblem, googleDisplayCopyPolicyViolation } from './campaign-google-display-copy-policy.utils';

// The contract: campaign-service's TestDisplayCopyPolicyViolation (lfx-v2-campaign-service#842,
// internal/platform/googleads/display_copy_policy_test.go), copied row for row. `want` is a substring of the refusal,
// or '' for copy Google allows. The mirror passes only when it agrees on every row.
describe('googleDisplayCopyPolicyViolation', () => {
  const rows: [string, GoogleDisplayCopyField, string, string][] = [
    // Ordinary copy passes on every field.
    ['plain headline', 'headline', 'Join us at KubeCon', ''],
    ['camel-case event names', 'long headline', 'KubeCon + CloudNativeCon Europe 2026, Amsterdam', ''],
    ['short acronyms', 'headline', 'CNCF KCD NYC', ''],
    ['acronym with suffix', 'description', "Meet the CNCF's maintainers at the OSPO summit.", ''],
    ['common abbreviation', 'description', 'Register ASAP: seats are limited.', ''],
    ['listed long acronym', 'headline', 'CHAOSS Community Day', ''],
    ['hyphenated acronym', 'description', 'Hear the latest on RISC-V and SPDX.', ''],
    ['three-letter abbreviation', 'description', 'Held in the U.S.A. this year.', ''],
    ['ellipsis', 'description', "And there's more...", ''],
    ['star rating asterisk', 'description', 'Stay at a 5* hotel next to the venue.', ''],
    ['conditions asterisk', 'description', 'Free entry for maintainers*', ''],
    ['middle dot separator', 'long headline', 'Open Source Summit · Denver · June 2026', ''],
    ['typographic symbols', 'description', 'Linux® and Kubernetes™ talks, 20°C in May.', ''],
    ['dash', 'description', 'Three days -- talks, workshops and more.', ''],
    ['non-cased script', 'headline', 'オープンソースサミット日本', ''],
    ['C++ is a name', 'description', 'Talks on Rust, Go and C++.', ''],
    ['listed LF project in capitals', 'headline', 'SPIFFE and SPIRE deep dive', ''],
    ['listed sponsor in capitals', 'description', 'Sponsored by NVIDIA.', ''],
    ['zero-width joiner in Devanagari', 'description', 'क्\u200Dष', ''],
    // 1. Emoji and unsupported characters — every field, the business name included.
    ['emoji headline', 'headline', 'Join us 🚀', 'emoji'],
    ['emoji description', 'description', 'See you there ✅', 'emoji'],
    ['emoji business name', 'business name', 'Linux Foundation 🐧', 'emoji'],
    ['emoji variation selector', 'description', 'Love open source ❤️', 'emoji'],
    ['arrow emoji', 'description', 'Register now ↗️', 'emoji'],
    ['heavy equals emoji', 'description', 'Rust 🟰 opportunity', 'emoji'],
    ['information emoji', 'description', 'ℹ️ Details inside.', 'emoji'],
    ['double exclamation emoji', 'description', 'Last call ‼️', 'emoji'],
    ['plain arrow', 'description', 'Register now ↗', ''],
    ['copyleft sign', 'description', 'Licensed 🄯 by the community.', ''],
    ['supplemental arrow', 'description', 'Register 🡒 today.', ''],
    ['blood type emoji with selector', 'description', 'Plan 🅰️ for maintainers.', 'emoji'],
    ['text-presentation check mark', 'description', '✓ Hands-on labs included.', ''],
    ['text-presentation star', 'description', 'Rated ★ by attendees.', ''],
    ['trademark with a stray selector', 'business name', 'Kubernetes®\uFE0F', ''],
    ['acronym beside a caseless script', 'headline', 'CNCFカンファレンス', ''],
    ['sharp sign is not an emoji', 'business name', 'C♯ workshop', ''],
    ['registered sign with selector', 'description', 'Linux®️ training', ''],
    ['line of listed names', 'headline', 'AGNTCY CAMARA CHAOSS', ''],
    ['line of short acronyms', 'headline', 'CNCF LFX OSPO SPDX', ''],
    ['line with a listed five-letter acronym', 'headline', 'FINOS ONAP CNCF SPDX', ''],
    ['coupon code', 'description', 'Use SUMMER26 at checkout.', ''],
    ['lower-case version token keeps a line mixed', 'long headline', 'JOIN THE BIG EVENT v2 NOW', ''],
    ['line with an unlisted five-letter word', 'headline', 'CNCF LFX OSPO EVENT', 'capital'],
    ['half-width katakana', 'description', 'ｵｰﾌﾟﾝｿｰｽ', 'katakana'],
    // 2. Exclamation mark — a HEADLINE rule.
    ['exclamation headline', 'headline', 'Register now!', 'exclamation'],
    ['exclamation long headline', 'long headline', 'Join the community in Amsterdam!', 'exclamation'],
    ['full-width exclamation headline', 'headline', 'Register now！', 'exclamation'],
    ['one exclamation in a description', 'description', 'Seats are going fast!', ''],
    ['exclamation in a brand name', 'business name', 'Yahoo!', ''],
    // 3. Bullets and asterisk-wrapped emphasis.
    ['bullet', 'description', 'Talks • Workshops • Parties', 'bullet'],
    ['triangle bullet', 'description', '► Register today', 'bullet'],
    ['dingbat arrow bullet', 'description', '➤ Register today', 'bullet'],
    ['star between digits is not emphasis', 'description', 'Countdown 3*2*1 to launch.', ''],
    ['asterisk emphasis', 'description', 'Get your *free* ticket', 'asterisks'],
    // 4. The same mark repeated consecutively.
    ['double exclamation in a description', 'description', 'Seats are going fast!!', 'repeats'],
    ['double question mark', 'description', 'Ready to contribute??', 'repeats'],
    ['repeated symbol', 'description', 'Save $$ with early pricing', 'repeats'],
    ['two periods', 'description', 'Seats are limited..', 'repeats'],
    ['four periods', 'description', 'Seats are limited....', 'repeats'],
    // 5. Letters separated by periods.
    ['dotted word', 'description', 'Come to F.L.O.W.E.R.S. this June', 'periods'],
    // 6. Gimmicky capitalisation.
    ['all-caps long word', 'headline', 'REGISTER today', 'capital'],
    ['all-caps example', 'description', 'Buy FLOWERS here', 'capital'],
    ['alternating case', 'description', 'Buy FlOwErS here', 'capital'],
    ['all-caps line of short words', 'long headline', 'JOIN US AT THE BIG EVENT', 'capital'],
    ['all-caps line with a single letter', 'long headline', 'JOIN US AT A BIG EVENT', 'capital'],
    ['all-caps brand name allowed', 'business name', 'LINUX FOUNDATION', ''],
  ];

  it.each(rows)('%s', (_name, field, text, want) => {
    const got = googleDisplayCopyPolicyViolation(field, text);
    if (want === '') expect(got).toBe('');
    else expect(got).toContain(want);
  });
});

// cs's TestValidateDisplayCreative_RefusesEditorialPolicyCopy: the field named with Google's 1-based number.
describe('googleDisplayCopyPolicyProblem', () => {
  const base = { headlines: ['Join us at KubeCon'], longHeadline: 'KubeCon Europe 2026', descriptions: ['Talks.'], businessName: 'Linux Foundation' };

  it.each([
    ['second headline', { headlines: ['Join us at KubeCon', 'Register now!'] }, 'headline 2 "Register now!" uses an exclamation mark'],
    ['long headline', { longHeadline: 'KubeCon Europe 2026!' }, 'long headline "KubeCon Europe 2026!"'],
    ['description', { descriptions: ['Talks.', 'Workshops 🚀'] }, 'description 2 "Workshops 🚀" contains an emoji'],
    ['business name', { businessName: 'Linux Foundation 🐧' }, 'business name "Linux Foundation 🐧"'],
  ])('%s', (_name, change, want) => {
    expect(googleDisplayCopyPolicyProblem({ ...base, ...change })).toContain(want);
  });

  it('passes clean copy, an empty creative and blank lines', () => {
    expect(googleDisplayCopyPolicyProblem(base)).toBeNull();
    expect(googleDisplayCopyPolicyProblem({})).toBeNull();
    expect(googleDisplayCopyPolicyProblem({ headlines: ['', '  '] })).toBeNull();
  });

  it("trims with Go's strings.TrimSpace, as campaign-service receives the line", () => {
    // JS trim keeps U+0085 and strips U+FEFF; Go's TrimSpace does the opposite.
    expect(googleDisplayCopyPolicyProblem({ headlines: ['Hi!\u0085'] })).toContain('headline 1 "Hi!" uses');
    expect(googleDisplayCopyPolicyProblem({ headlines: ['\uFEFFHi!'] })).toContain('headline 1 "\uFEFFHi!" uses');
  });

  it('names the first field in campaign-service order', () => {
    expect(googleDisplayCopyPolicyProblem({ ...base, headlines: ['Hi!'], descriptions: ['Talks • Labs'] })).toMatch(/^headline 1 /);
  });
});
