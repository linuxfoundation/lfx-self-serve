// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

import { captureRegisterLinkCode, takeRegisterLinkCode } from './register-link-code.util';

const open = (path: string) => {
  const replaceState = vi.fn();
  const win = { location: { href: `https://lfx.example.com${path}` }, history: { state: { navigationId: 1 }, replaceState } };
  captureRegisterLinkCode(win as unknown as Window);
  return replaceState;
};

describe('register link code', () => {
  it('takes the code out of the address bar, keeping the rest, and hands it over once', () => {
    const replaceState = open('/events/summit/register?utm_source=x&code=SECRET#top');
    expect(replaceState).toHaveBeenCalledWith({ navigationId: 1 }, '', '/events/summit/register?utm_source=x#top');
    expect(takeRegisterLinkCode('summit')).toBe('SECRET');
    expect(takeRegisterLinkCode('summit')).toBeNull();
  });

  it('takes the code from the public event page too', () => {
    const replaceState = open('/events/summit?code=SECRET');

    expect(replaceState).toHaveBeenCalledWith({ navigationId: 1 }, '', '/events/summit');
    expect(takeRegisterLinkCode('summit')).toBe('SECRET');
  });

  it('keeps the code for its own event only', () => {
    open('/events/summit/register?code=SECRET');
    expect(takeRegisterLinkCode('other')).toBeNull();
    expect(takeRegisterLinkCode('summit')).toBe('SECRET');
  });

  it('strips any spelling of the param, and reads only the one the page reads', () => {
    const replaceState = open('/events/summit/register/?CODE=SECRET');
    expect(replaceState.mock.calls[0][2]).toBe('/events/summit/register/');
    expect(takeRegisterLinkCode('summit')).toBeNull();
  });

  it.each(['/callback?code=abc&state=s', '/events/summit/share-kit?code=abc', '/events/summit/register?utm_source=x'])('leaves %s alone', (path) => {
    expect(open(path)).not.toHaveBeenCalled();
  });
});
