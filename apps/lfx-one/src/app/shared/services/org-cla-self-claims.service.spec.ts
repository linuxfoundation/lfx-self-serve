// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { OrgClaSelfClaimsService } from './org-cla-self-claims.service';

describe('OrgClaSelfClaimsService', () => {
  it('reports a claim as pending for that organization only', () => {
    const service = new OrgClaSelfClaimsService();

    service.record('org-a', 'signature-1');

    expect(service.pending('org-a')).toBe(true);
    expect(service.pending('org-b')).toBe(false);
  });

  it('forgets one organization’s claims and keeps the rest', () => {
    const service = new OrgClaSelfClaimsService();
    service.record('org-a', 'signature-1');
    service.record('org-a', 'signature-2');
    service.record('org-b', 'signature-1');

    service.forget('org-a');

    expect(service.pending('org-a')).toBe(false);
    expect(service.pending('org-b')).toBe(true);
  });

  it('forgets every claim once a new CLA list is requested', () => {
    const service = new OrgClaSelfClaimsService();
    service.record('org-a', 'signature-1');
    service.record('org-b', 'signature-2');

    service.forgetAll();

    expect(service.pending('org-a')).toBe(false);
    expect(service.pending('org-b')).toBe(false);
  });
});
