// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OrgLensEmployerAffiliation } from './org-lens-empty-state.interface';

/**
 * #4314 — what the client's employer probe got back.
 *
 * A discriminated union rather than a nullable affiliation, because the two outcomes mean different
 * things to the classifier: `answered` carries a verdict the server established (including a
 * successful `unresolved`), while `failed` means the request did not land. Only `failed` may render
 * `could-not-load` with its Retry, and a successful unknown must never arrive wearing an outage.
 */
export type AffiliationAnswer = { status: 'answered'; affiliation: OrgLensEmployerAffiliation } | { status: 'failed' };

/**
 * #4314 — one probe result, keyed by the question it answers.
 *
 * `key` is what was asked about, so an answer for a superseded question is never read as the current
 * one. The previous answer is carried through a re-ask — the shared Retry, or a work-history edit —
 * so the state it produced stays on screen instead of the page falling back to a skeleton;
 * `inFlight` says a request is out for `key`.
 */
export interface AffiliationProbe {
  key: string | null;
  answer: AffiliationAnswer | null;
  inFlight: boolean;
}
