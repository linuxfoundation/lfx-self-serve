// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleBriefBusinessNames, googleBusinessNameWithin, googleFoundationBusinessName } from './campaign-google-business-name.utils';

describe('googleFoundationBusinessName (#7401)', () => {
  it.each([
    ['a KubeCon, whatever foundation it was planned under', 'KubeCon + CloudNativeCon Europe 2027', 'tlf', 'CNCF'],
    ['a CNCF event by name', 'CNCF Kubernetes Community Days', '', 'CNCF'],
    ['a PyTorch event, by the full name that fits', 'PyTorch Conference 2027', '', 'PyTorch Foundation'],
    ['an AAIF event planned under the Linux Foundation', 'AGNTCon + MCPCon North America 2027', 'tlf', 'Agentic AI Foundation'],
    ['an event the Linux Foundation presents, though it names KubeCon', 'Open Nexus India Featuring: AGNTSummit + KubeCon', 'cncf', 'Linux Foundation'],
    ['an OpenSSF event', 'OpenSSF Community Day', '', 'OpenSSF'],
    ["the foundation's slug when the name says nothing", 'Agentic Summit', 'aaif', 'Agentic AI Foundation'],
    ['a slug in any case, trimmed', 'Agentic Summit', ' CNCF ', 'CNCF'],
    ['the Linux Foundation for its own slug', 'Open Source Summit North America', 'tlf', 'Linux Foundation'],
    ['nothing for a slug the table does not know', 'Some Summit', 'unknown-foundation', ''],
    ['nothing without a name or slug', undefined, undefined, ''],
  ])('%s', (_case, eventName, slug, expected) => {
    expect(googleFoundationBusinessName(eventName, slug)).toBe(expected);
  });
});

describe('googleBusinessNameWithin (#7401)', () => {
  it.each([
    ['keeps a name that fits, trimmed', '  OpenSSF  ', 'OpenSSF', 'OpenSSF'],
    ['keeps a name exactly 25 wide', 'A'.repeat(25), 'CNCF', 'A'.repeat(25)],
    ['drops an over-width name for the short name, never cutting it', 'Cloud Native Computing Foundation', 'CNCF', 'CNCF'],
    ['uses the short name for a blank name', '   ', 'CNCF', 'CNCF'],
    ['uses the short name for a missing name', undefined, 'CNCF', 'CNCF'],
    ['measures CJK at double width', '云原生计算基金会云原生计算基金会', 'CNCF', 'CNCF'],
    ['is empty when the name is too wide and there is no short name', 'Cloud Native Computing Foundation', '', ''],
    ['is empty when the short name is too wide as well', 'Cloud Native Computing Foundation', 'B'.repeat(26), ''],
  ])('%s', (_case, name, shortName, expected) => {
    expect(googleBusinessNameWithin(name, shortName, 25)).toBe(expected);
  });
});

describe('googleBriefBusinessNames (#7401)', () => {
  it.each([
    ["Demand Gen's first, then Search's", { business_name: 'CNCF' }, { business_name: 'OpenSSF' }, ['CNCF', 'OpenSSF']],
    ["only Search's on a Search-only plan", undefined, { business_name: 'CNCF' }, [undefined, 'CNCF']],
    ['nothing from blocks without one', { headlines: [] }, {}, [undefined, undefined]],
  ])('%s', (_case, demandGen, search, expected) => {
    expect(googleBriefBusinessNames(demandGen as Record<string, unknown> | undefined, search as Record<string, unknown> | undefined)).toEqual(expected);
  });
});
