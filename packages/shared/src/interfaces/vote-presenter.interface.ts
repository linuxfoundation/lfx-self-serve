// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Vote } from './poll.interface';

/** Phases of the presenter view; `ended` renders the result state, everything else is a non-result state. */
export type VotePresenterPhase = 'loading' | 'active' | 'reconnecting' | 'ended' | 'empty' | 'error';

/** One successful poll: the vote payload plus when the browser received it (drives "Updated N seconds ago"). */
export interface VotePresenterSnapshot {
  vote: Vote;
  receivedAtMs: number;
}

/** Outcome of one poll attempt. `failures` counts consecutive failures so a caller can show "Reconnecting". */
export type VisibilityPollEvent<T> = { kind: 'ok'; value: T } | { kind: 'error'; error: unknown; failures: number };

/** Tuning for createVisibilityPoll. */
export interface VisibilityPollOptions<T> {
  /** Delay between a successful poll and the next. */
  intervalMs: number;
  /** Floor of the retry delay, and the base the retry ceiling doubles from per consecutive failure. */
  backoffBaseMs: number;
  /** Ceiling for the retry delay; equal to `backoffBaseMs` for a constant retry interval (no spread). */
  backoffMaxMs: number;
  /** Optional visible/focus burst coalescing; initial reads and hidden-tab cancellation stay immediate. */
  wakeDebounceMs?: number;
  /** Returning false after a successful poll stops the loop until the next wake while visible (tab return, window focus or reconnect). */
  shouldContinue?: (value: T) => boolean;
  /** Source of the retry delay's jitter, in [0, 1); tests pin it, production leaves `Math.random`. */
  random?: () => number;
  /** `false` keeps the un-randomised doubling (base, 2·base, 4·base … capped): the Votes presenter's fixed cadence. */
  jitter?: boolean;
}

/** Result of exporting the vote slide PNG. */
export type VoteSlideExportResult = 'copied' | 'downloaded' | 'failed';

/** Turns the slide element into a PNG blob; injectable so tests need not run html-to-image in jsdom. */
export type VoteSlideRenderer = (element: HTMLElement) => Promise<Blob | null>;

/** The big count on the open state, split so the number can be set at display size. */
export interface VotePresenterCountParts {
  value: string;
  rest: string;
}

/** One option row of the result tally. */
export interface VotePresenterTallyRow {
  id: string;
  text: string;
  count: number;
  percent: number;
  /** Bar geometry, kept separate from the rounded percent label for Majority votes. */
  barPercent: number;
  barClass: string;
}

/** One question's tally on the result state. */
export interface VotePresenterTallyQuestion {
  questionId: string;
  question: string;
  rows: VotePresenterTallyRow[];
  /** Majority winning threshold drawn as a tick on every bar (#6485); null when there is none */
  thresholdPercent: number | null;
}

/** Rendering state of the client-generated QR: `pending` while the encoder loads, `failed` if it could not encode. */
export type VoteQrState = 'pending' | 'ready' | 'failed';
