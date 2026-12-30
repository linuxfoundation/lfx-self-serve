// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { PUBLIC_EVENT_PAGE_PATH, publicEventReferrerPolicy } from './public-event-page.middleware';

describe('publicEventReferrerPolicy', () => {
  it.each([
    ['/events/summit?code=SECRET', true],
    ['/events/summit?utm_source=x&CODE=SECRET', true],
    ['/events/summit', false],
    ['/events/summit?utm_source=x', false],
  ])('for %s sets the policy: %s', (originalUrl, sets) => {
    const setHeader = vi.fn();
    const next = vi.fn();
    publicEventReferrerPolicy({ originalUrl } as Request, { setHeader } as unknown as Response, next);

    expect(setHeader.mock.calls).toEqual(sets ? [['Referrer-Policy', 'strict-origin']] : []);
    expect(next).toHaveBeenCalledOnce();
  });

  it.each([
    ['/events/summit', true],
    ['/events/summit/', true],
    ['/events', false],
    ['/events/summit/register', false],
    ['/events/summit/share-kit', false],
  ])('matches %s: %s', (path, matches) => {
    expect(PUBLIC_EVENT_PAGE_PATH.test(path)).toBe(matches);
  });
});
