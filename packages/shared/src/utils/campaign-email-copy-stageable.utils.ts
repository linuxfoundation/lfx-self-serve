// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EmailBriefCopy } from '../interfaces/campaign.interface';
import { hasVisibleHtmlText, sanitizeDisplayText } from './html-utils';

/**
 * Whether this copy can be staged -- whether it carries words of its own.
 *
 * Staging CLONES a template email and then overwrites the clone's subject and body. Upstream
 * treats both as optional: campaign-service's `hubspotConfig.subject` is documented "unset leaves
 * the cloned draft's subject line" and `bodyHtml` the same (internal/dispatch/hubspot.go). So a
 * send staged with no copy keeps the TEMPLATE's subject and body, and reads as a finished draft
 * of whatever campaign the template came from.
 *
 * This guards that documented behaviour, not an observed incident: no staging run is known to
 * have produced template-worded drafts this way. A three-send series that did produce three
 * identical drafts was investigated and had a DIFFERENT cause -- every send carried the same
 * stage's generated copy, which this predicate accepts, because each send's copy was present and
 * non-blank. Do not cite this predicate as the fix for that.
 *
 * BOTH fields are required: either one blank leaves that field as the template wrote it, and a
 * new body under the template's subject line is no better than the reverse.
 *
 * The preheader deliberately is NOT required. A generator may legitimately omit one, and refusing
 * otherwise good copy over it would block real work. A blank preheader does leave the template's
 * preheader in place -- the one residue of this failure that this predicate does not catch.
 *
 * The body is judged AS IT WILL BE STAGED, not as generated: `stagedBodyHtml` is the caller's sanitised body (the single
 * send's `emailBodyHtmlForSend`, a series send's `sequenceSendContent`). A generated body that is non-empty raw but strips
 * to nothing -- a tracking pixel, a remote stylesheet -- ships empty, and with an empty body the hero, button and sponsors
 * are withheld too, so campaign-service skips the rebuild and the cloned template's body survives: the very failure this
 * guards. `emailBodyIsStageable` settled the same question one layer over, on the same grounds.
 */
export function isStageableEmailCopy(copy: EmailBriefCopy | null | undefined, stagedBodyHtml: string): boolean {
  if (copy === null || copy === undefined) {
    return false;
  }
  // The subject as the controller sends it (`sanitizeDisplayText`): one of only invisible characters or markup is
  // dropped there, so it is blank here too, or the draft would keep the template's subject behind a passing guard.
  return sanitizeDisplayText((copy.subject ?? '').trim()) !== '' && hasVisibleHtmlText(stagedBodyHtml);
}
