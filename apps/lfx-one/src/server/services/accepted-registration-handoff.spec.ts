// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';

import { putAcceptedRegistration, takeAcceptedRegistration } from './accepted-registration-handoff';

const reqFor = (sub?: string) => ({ oidc: { user: sub ? { sub } : undefined } }) as never;
const registration = { status: 'Accepted', confirmation_number: 'ABC123' } as never;

describe('accepted-registration-handoff', () => {
  afterEach(() => vi.useRealTimers());

  it('hands the registration over once, for the same person and event', () => {
    putAcceptedRegistration(reqFor('u1'), 'e1', registration);
    expect(takeAcceptedRegistration(reqFor('u1'), 'e1')).toBe(registration);
    expect(takeAcceptedRegistration(reqFor('u1'), 'e1')).toBeNull();
  });

  it('never hands it to another person or another event', () => {
    putAcceptedRegistration(reqFor('u1'), 'e1', registration);
    expect(takeAcceptedRegistration(reqFor('u2'), 'e1')).toBeNull();
    expect(takeAcceptedRegistration(reqFor('u1'), 'e2')).toBeNull();
  });

  it('expires and ignores anonymous requests', () => {
    vi.useFakeTimers();
    putAcceptedRegistration(reqFor('u3'), 'e1', registration);
    vi.advanceTimersByTime(31_000);
    expect(takeAcceptedRegistration(reqFor('u3'), 'e1')).toBeNull();
    putAcceptedRegistration(reqFor(), 'e1', registration);
    expect(takeAcceptedRegistration(reqFor(), 'e1')).toBeNull();
  });

  it('keeps nothing for an impersonated request, and gives nothing to one', () => {
    const impersonated = { impersonationActive: true, oidc: { user: { sub: 'u4' } } } as never;
    putAcceptedRegistration(impersonated, 'e1', registration);
    // Neither the impersonated request nor the real user afterwards sees an entry.
    expect(takeAcceptedRegistration(impersonated, 'e1')).toBeNull();
    expect(takeAcceptedRegistration(reqFor('u4'), 'e1')).toBeNull();

    putAcceptedRegistration(reqFor('u5'), 'e1', registration);
    expect(takeAcceptedRegistration({ impersonationActive: true, oidc: { user: { sub: 'u5' } } } as never, 'e1')).toBeNull();
    expect(takeAcceptedRegistration(reqFor('u5'), 'e1')).toBe(registration);
  });
});
