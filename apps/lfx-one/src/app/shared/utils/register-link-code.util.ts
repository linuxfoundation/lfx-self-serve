// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTER_DISCOUNT_CODE_PARAM } from '@lfx-one/shared/constants';
import { discountCodePageSlug } from '@lfx-one/shared/utils';

// Browser memory only: `main.ts` is the one writer and never runs on the server.
let held: { slug: string; code: string } | null = null;

/**
 * Takes a register link's discount `?code=` out of the address bar and keeps it for the register page, or the public event page that links to it. Run before the app starts, so the
 * router, RUM, analytics and the support widget never see a URL that carries it (#7722). Other params and the history state stay.
 */
export function captureRegisterLinkCode(win: Window = window): void {
  const url = new URL(win.location.href);
  const slug = discountCodePageSlug(url.pathname);
  const keys = [...url.searchParams.keys()].filter((key) => key.toLowerCase() === EVENT_REGISTER_DISCOUNT_CODE_PARAM);
  if (slug === null || keys.length === 0) {
    return;
  }
  const code = url.searchParams.get(EVENT_REGISTER_DISCOUNT_CODE_PARAM);
  for (const key of keys) {
    url.searchParams.delete(key);
  }
  held = code ? { slug, code } : null;
  win.history.replaceState(win.history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

/** The held code, once, and only for the event its link named. */
export function takeRegisterLinkCode(slug: string): string | null {
  if (held?.slug !== slug) {
    return null;
  }
  const { code } = held;
  held = null;
  return code;
}
