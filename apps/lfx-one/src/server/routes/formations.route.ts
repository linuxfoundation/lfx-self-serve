// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import {
  getFormationCompanies,
  getFormationItem,
  getFormationPeople,
  getFormationSources,
  getFormationStatusBrief,
  getProjectFormation,
  updateFormationItem,
  updateFormationItemAssignment,
  updateFormationItemStatus,
  updateFormationSources,
} from '../controllers/formation.controller';
import { requireAuditor } from '../middleware/require-auditor.middleware';
import { requireLiveFormation } from '../middleware/require-live-formation.middleware';
import { auditImpersonatedWrite } from '../middleware/impersonation-readonly.middleware';

const router = Router();

// Project-page checklist (GH-1958) — standard authenticated-user access, same as every other
// `/api/projects/:slug/*` read. A gating item's completion access is enforced entirely by the API
// gateway (writer_guard + team:formation membership) on the actual write route, not here or in the
// controller (GH-2576 Phase 2).
router.get('/projects/:slug/formation', getProjectFormation);

// People on this formation (#2724) — the formation page's people card, served from the project's
// settings roles. The service's own strict `auditor_guard` access check is the gate (a deny is masked
// as not-found, an access-check outage fails loudly), and the settings read behind it degrades to an
// `unavailable` state for a caller upstream 403s (global-grant staff) instead of failing the card.
// The drill-down mounts the card unconditionally (#7028), so this path needs no `requireAuditor` twin.
router.get('/projects/:slug/formation/people', getFormationPeople);

// Shared fail-closed gate (GH-2328): every item mutation below is denied (409 CHECKLIST_READ_ONLY)
// unless the formation's upstream lifecycle is `'live'`. `router.use`'s prefix match covers all
// three write routes (and any future one registered under this same prefix) automatically;
// `requireLiveFormation` itself skips GET/HEAD/OPTIONS, so the read-only `getFormationItem` route
// just below is unaffected.
router.use('/formations/:projectUid/items/:itemKey', requireLiveFormation);

// Items are addressed by (project_uid, item_key), matching the real service's contract (GH-2267
// Phase 2). GH-2576 Phase 2 replaced the earlier six-route/`awaiting_acceptance` write model with
// the three routes `lfx-v2-formation-service` actually shipped at tag v0.1.4 — note `/status` and
// `/assignment` are POST, not PATCH. `updateFormationItem`'s bare PATCH is registered last purely by
// convention (Express matches on exact path shape plus method — `/assignment`/`/status` are a
// different segment count and a different verb, so registration order can't actually shadow them
// here; GH-2613 review).
// Companies involved in a formation project (#5477): formation team only, enforced in the service before any upstream read.
router.get('/formations/:projectUid/companies', getFormationCompanies);

// The formation committee's weekly brief (#7896), read only: formation team only, enforced in the service before any upstream read.
router.get('/formations/:projectUid/status-brief', getFormationStatusBrief);

// Formation committee and mailing list markers (#7190) and Formation Lead (#7827): formation team + project writer, enforced in the service
// before any upstream read. The write is allowed and audited while impersonating.
router.get('/formations/:projectUid/sources', getFormationSources);
router.put('/formations/:projectUid/sources', auditImpersonatedWrite, updateFormationSources);

router.get('/formations/:projectUid/items/:itemKey', getFormationItem);
// Item writes are allowed and audited while impersonating.
router.post('/formations/:projectUid/items/:itemKey/assignment', auditImpersonatedWrite, updateFormationItemAssignment);
router.post('/formations/:projectUid/items/:itemKey/status', auditImpersonatedWrite, updateFormationItemStatus);
router.patch('/formations/:projectUid/items/:itemKey', auditImpersonatedWrite, updateFormationItem);

// Queue drill-down checklist read (LFXV2-3386, #2690 review): the same controller and response as
// `GET /projects/:slug/formation` above, but auditor-gated. The drill-down
// route's `formationsQueueAuditorGuard` defers to a post-hydration client check by design, so
// without this gate the checklist would render into the SSR response for a non-root-auditor who
// still has per-project upstream access. The plain project-page read above stays ungated — it
// serves `/project/formation`'s per-project audience; this alias enforces the queue's root-auditor
// contract server-side for the foundation drill-down only.
router.get('/formations/:slug/checklist', requireAuditor, getProjectFormation);

export default router;
