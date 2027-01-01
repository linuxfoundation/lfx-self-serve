// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The share of a Meta ad account's spending limit still left at or under which Monitor warns (#7967). */
export const META_SPENDING_LIMIT_LOW_SHARE = 0.1;

export const META_SPENDING_LIMIT_READ_FAILED_MESSAGE = "The Meta ad account's spending limit could not be read.";

/** The coded refusals of the spending limit read: the ad account, and so its spend, is shared by every foundation. */
export const META_SPENDING_LIMIT_ACCESS_ERRORS = {
  restricted: {
    code: 'META_SPENDING_LIMIT_RESTRICTED',
    message: "The Meta ad account's spending limit can only be read by the LF marketing team, because every foundation shares one ad account.",
  },
  unavailable: {
    code: 'META_SPENDING_LIMIT_ACCESS_UNAVAILABLE',
    message: 'Your access to the Meta spending limit could not be verified. Try again in a few minutes.',
  },
} as const;
