// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ALLOWED_ORG_LOGO_MIME_TYPES, MAX_ORG_LOGO_SIZE_BYTES, ORG_ACCOUNT_ID_PATTERN } from '@lfx-one/shared/constants';
import express, { NextFunction, Request, Response, Router } from 'express';

import { CdpContributionsController } from '../controllers/cdp-contributions.controller';
import { CdpEventsController } from '../controllers/cdp-events.controller';
import { CdpGroupsController } from '../controllers/cdp-groups.controller';
import { CdpMeetingsController } from '../controllers/cdp-meetings.controller';
import { CdpOverviewController } from '../controllers/cdp-overview.controller';
import { CdpPeopleController } from '../controllers/cdp-people.controller';
import { CdpProfileController } from '../controllers/cdp-profile.controller';
import { CdpProjectsController } from '../controllers/cdp-projects.controller';
import { CdpTrainingController } from '../controllers/cdp-training.controller';
import { OrgIdentityController } from '../controllers/org-identity.controller';
import { MicroserviceError } from '../errors/microservice.error';
import { companyCodeShareRateLimiter } from '../middleware/rate-limit.middleware';
import { blockEmployeeView } from '../middleware/block-employee-view.middleware';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { OrgCompanyCodesController } from '../controllers/org-company-codes.controller';
import { OrgLensAccessController } from '../controllers/org-lens-access.controller';
import { OrgLensAuditLogController } from '../controllers/org-lens-audit-log.controller';
import { OrgLensBoardCommitteeController } from '../controllers/org-lens-board-committee.controller';
import { OrgLensContributionsController } from '../controllers/org-lens-contributions.controller';
import { OrgLensDocumentsController } from '../controllers/org-lens-documents.controller';
import { OrgLensEventsController } from '../controllers/org-lens-events.controller';
import { OrgLensFoundationsController } from '../controllers/org-lens-foundations.controller';
import { OrgLensKeyContactsController } from '../controllers/org-lens-key-contacts.controller';
import { OrgLensMeetingsController } from '../controllers/org-lens-meetings.controller';
import { OrgLensMembershipsController } from '../controllers/org-lens-memberships.controller';
import { OrgLensPeopleController } from '../controllers/org-lens-people.controller';
import { OrgLensProjectDetailController } from '../controllers/org-lens-project-detail.controller';
import { OrgLensProjectsController } from '../controllers/org-lens-projects.controller';
import { OrgLensRoiController } from '../controllers/org-lens-roi.controller';
import { OrgLensGroupsController } from '../controllers/org-lens-groups.controller';
import { OrgLensTrainingController } from '../controllers/org-lens-training.controller';
import { isOrgLensEmployeeViewEnabled } from '../helpers/org-lens-employee-view-flag.helper';
import {
  cdpContributionsByOrgUidParam,
  cdpEventsByParam,
  cdpGroupsByOrgUidParam,
  cdpMeetingsInfluenceByOrgUidParam,
  cdpMeetingsKpiByOrgUidParam,
  cdpMeetingsSpendByOrgUidParam,
  cdpOverviewByOrgUidParam,
  cdpPeopleByOrgUidParam,
  cdpProfileByUidParam,
  cdpProjectsByOrgUidParam,
  cdpTrainingByOrgUidParam,
  cdpTrainingStatsByOrgUidParam,
} from '../middleware/require-cdp-overview.middleware';
import { requireOrgLensAccess } from '../middleware/require-org-lens-access.middleware';

/**
 * Converts the raw body parser's size-limit error (`entity.too.large`) into a 413 that names this
 * route's limit; the global error handler would answer it with a generic 413. Mirrors
 * `profile.route.ts`'s `handlePictureUploadParseError`.
 */
function handleLogoUploadParseError(err: unknown, req: Request, _res: Response, next: NextFunction): void {
  if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.too.large') {
    next(
      new MicroserviceError('Logo exceeds the maximum upload size', 413, 'PAYLOAD_TOO_LARGE', {
        operation: 'upload_org_logo',
        service: 'org_identity_controller',
        path: req.path,
      })
    );
    return;
  }
  next(err);
}

/**
 * Epic #5845 (#5858) — the company Profile page is hidden in the all employee view, and its API (the canonical record
 * read and edit, the addresses read, the logo upload) lives outside `/:orgUid/lens`, keyed `:uid` / `:id`. This adapts
 * those params to `blockEmployeeView`, which reads `:orgUid`. A no-op while the rollout flag is off, so these routes
 * behave exactly as before until the view is switched on; with it on, a caller the read gate refuses gets that gate's
 * 403/503 instead of reaching member-service.
 */
function blockEmployeeViewOnOrgRecord(req: Request, res: Response, next: NextFunction): void {
  if (!isOrgLensEmployeeViewEnabled(req)) {
    next();
    return;
  }
  const orgUid = req.params['uid'] ?? req.params['id'] ?? '';
  // A malformed id reaches the controller's 400 first: it never names a company, so the read gate (and its lookup
  // outages) has nothing to decide.
  if (!ORG_ACCOUNT_ID_PATTERN.test(orgUid)) {
    next();
    return;
  }
  req.params['orgUid'] = orgUid;
  void blockEmployeeView(req, res, next);
}

function buildOrgsRouter(): Router {
  const router = Router();
  const orgLensFoundationsController = new OrgLensFoundationsController();
  const orgLensEventsController = new OrgLensEventsController();
  const orgLensMembershipsController = new OrgLensMembershipsController();
  const orgLensBoardCommitteeController = new OrgLensBoardCommitteeController();
  const orgLensDocumentsController = new OrgLensDocumentsController();
  const orgLensPeopleController = new OrgLensPeopleController();
  const orgLensKeyContactsController = new OrgLensKeyContactsController();
  const orgLensAccessController = new OrgLensAccessController();
  const orgLensAuditLogController = new OrgLensAuditLogController();
  const orgLensGroupsController = new OrgLensGroupsController();
  const orgLensTrainingController = new OrgLensTrainingController();
  const orgLensContributionsController = new OrgLensContributionsController();
  const orgLensMeetingsController = new OrgLensMeetingsController();
  const orgLensProjectsController = new OrgLensProjectsController();
  const orgLensRoiController = new OrgLensRoiController();
  const orgLensProjectDetailController = new OrgLensProjectDetailController();
  const orgIdentityController = new OrgIdentityController();
  const orgCompanyCodesController = new OrgCompanyCodesController();
  const cdpOverviewController = new CdpOverviewController();
  const cdpProfileController = new CdpProfileController();
  const cdpProjectsController = new CdpProjectsController();
  const cdpContributionsController = new CdpContributionsController();
  const cdpPeopleController = new CdpPeopleController();
  const cdpEventsController = new CdpEventsController();
  const cdpTrainingController = new CdpTrainingController();
  const cdpMeetingsController = new CdpMeetingsController();
  const cdpGroupsController = new CdpGroupsController();

  // Spec 020 — org-selector identity & role-grants endpoints.
  router.get('/me/role-grants', (req, res, next) => orgIdentityController.getRoleGrants(req, res, next));
  router.get('/me/roll-up-set', (req, res, next) => orgIdentityController.getRollUpSet(req, res, next));
  // The Company Profile reads accept a CDP id first (LF staff only, never a "view as" session); any other key falls
  // through to the account routes unchanged. Writes, the logo upload and the `/:id` alias stay account-only.
  router.get(
    '/uid/:uid',
    cdpProfileByUidParam((req, res, next) => cdpProfileController.getProfile(req, res, next)),
    blockEmployeeViewOnOrgRecord,
    (req, res, next) => orgIdentityController.getCanonicalRecord(req, res, next)
  );
  // Spec 050 — Org Lens address-segment resolver (slug or SFID → org the caller can read). Auth-only:
  // per-row FGA is applied upstream by query-service with the caller's context (contracts/
  // bff-org-slug-transport.md §3, DR-002). Do NOT mount `require-auditor.middleware.ts` here — that is
  // the root-scoped, staff-only Formations-queue guard. Declared before `/:orgUid/lens` on purpose.
  router.get('/resolve/:segment', (req, res, next) => orgIdentityController.resolveSegment(req, res, next));
  router.put('/uid/:uid', blockEmployeeViewOnOrgRecord, (req, res, next) => orgIdentityController.updateOrg(req, res, next));
  router.get(
    '/uid/:uid/addresses',
    cdpProfileByUidParam((req, res, next) => cdpProfileController.getAddresses(req, res, next)),
    blockEmployeeViewOnOrgRecord,
    (req, res, next) => orgIdentityController.getOrgAddresses(req, res, next)
  );
  // LFXV2-3288 — Org logo upload proxy. Body is the raw image bytes (not multipart), forwarded as-is
  // to member-service's `POST /b2b_orgs/{uid}/logo`.
  //
  // Gated by `blockDuringImpersonation` for the same reason `profile.route.ts` gates picture uploads:
  // the auth middleware forwards the target user's bearer token, so a write while impersonating
  // would replace the target org's shared, externally-visible logo attributed upstream to the
  // target account — a "real, hard-to-retract, externally-visible action" per the middleware's
  // own contract (`impersonation-readonly.middleware.ts`). Reads (GET canonical) remain available.
  router.post(
    '/uid/:uid/logo',
    blockEmployeeViewOnOrgRecord,
    blockDuringImpersonation,
    express.raw({ type: [...ALLOWED_ORG_LOGO_MIME_TYPES], limit: MAX_ORG_LOGO_SIZE_BYTES }),
    handleLogoUploadParseError,
    (req: Request, res: Response, next: NextFunction) => orgIdentityController.uploadLogo(req, res, next)
  );

  // CDP key resolver (lfx-self-serve#2092), declared before the org-membership gate below: a CDP id in `:orgUid`
  // (a company with no linked account) is answered here from the CDP tables behind the LF-staff check. Any other id
  // falls through to the gate and the account routes, unchanged. The Company Profile reads above and these Overview
  // reads, the Projects list, the People reads, the Code Contributions read and the Events, Training, Meetings and
  // Groups reads accept a CDP id; Projects search, project detail, workspaces, key contacts, Company Lens Access, the
  // organization scope, writes and the `/:id` alias stay account-only (the gate refuses a CDP id).
  router.get(
    '/:orgUid/lens/foundations-and-projects',
    cdpOverviewByOrgUidParam((req, res, next) => cdpOverviewController.foundationsAndProjects(req, res, next))
  );
  // Cover both gates, including refusals before either controller runs.
  router.use('/:orgUid/lens/governance-roles', (req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  router.get(
    '/:orgUid/lens/governance-roles',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getGovernanceRoles(req, res, next))
  );
  // The Overview tile, the People → Trainees cards and the Training & Certification page share this read.
  router.get(
    '/:orgUid/lens/training/stats',
    cdpTrainingStatsByOrgUidParam((req, res, next) => cdpTrainingController.getStats(req, res, next))
  );
  router.get(
    '/:orgUid/lens/training/filter-options',
    cdpTrainingByOrgUidParam((req, res, next) => cdpTrainingController.getFilterOptions(req, res, next))
  );
  router.get(
    '/:orgUid/lens/training/groups/employees',
    cdpTrainingByOrgUidParam((req, res, next) => cdpTrainingController.getGroupEmployees(req, res, next))
  );
  router.get(
    '/:orgUid/lens/training/groups',
    cdpTrainingByOrgUidParam((req, res, next) => cdpTrainingController.getGroups(req, res, next))
  );
  router.get(
    '/:orgUid/lens/meetings/kpi',
    cdpMeetingsKpiByOrgUidParam((req, res, next) => cdpMeetingsController.getKpi(req, res, next))
  );
  router.get(
    '/:orgUid/lens/meetings/spend',
    cdpMeetingsSpendByOrgUidParam((req, res, next) => cdpMeetingsController.getSpend(req, res, next))
  );
  router.get(
    '/:orgUid/lens/meetings/influence',
    cdpMeetingsInfluenceByOrgUidParam((req, res, next) => cdpMeetingsController.getInfluence(req, res, next))
  );
  router.get(
    '/:orgUid/lens/groups',
    cdpGroupsByOrgUidParam((req, res, next) => cdpGroupsController.getGroups(req, res, next))
  );
  router.get(
    '/:accountId/lens/events/summary',
    cdpEventsByParam('accountId', (req, res, next) => cdpEventsController.getSummary(req, res, next))
  );
  router.get(
    '/:accountId/lens/events/foundations',
    cdpEventsByParam('accountId', (req, res, next) => cdpEventsController.getFoundations(req, res, next))
  );
  router.get(
    '/:orgUid/lens/events/:eventId/attendees',
    cdpEventsByParam('orgUid', (req, res, next) => cdpEventsController.getAttendees(req, res, next))
  );
  router.get(
    '/:orgUid/lens/events/:eventId/speakers',
    cdpEventsByParam('orgUid', (req, res, next) => cdpEventsController.getSpeakers(req, res, next))
  );
  router.get(
    '/:accountId/lens/events',
    cdpEventsByParam('accountId', (req, res, next) => cdpEventsController.getEvents(req, res, next))
  );
  router.get(
    '/:orgUid/lens/projects',
    cdpProjectsByOrgUidParam((req, res, next) => cdpProjectsController.getProjects(req, res, next))
  );
  router.get(
    '/:orgUid/lens/contributions',
    cdpContributionsByOrgUidParam((req, res, next) => cdpContributionsController.getContributions(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/all',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getAllEmployees(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/former',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getFormerEmployees(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/board-members',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getBoardMembers(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/committee-members',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getCommitteeMembers(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/contributors',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getContributors(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/event-attendees',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getEventAttendees(req, res, next))
  );
  router.get(
    '/:orgUid/lens/people/trainees',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getTrainees(req, res, next))
  );
  // After the named reads above, so none of them is taken for a person key.
  router.get(
    '/:orgUid/lens/people/:personKey/detail',
    cdpPeopleByOrgUidParam((req, res, next) => cdpPeopleController.getEmployeeDetail(req, res, next))
  );

  // Company event codes (#7721): the `event-company-codes` flag answers 404 ahead of every access check below.
  router.use(['/:orgUid/lens/events/company-codes', '/:orgUid/lens/events/shares', '/:orgUid/lens/events/:eventId/shares'], (req, res, next) =>
    orgCompanyCodesController.requireOffered(req, res, next)
  );

  // Org-membership read gate for the whole lens family. Previously only the meetings, ROI and
  // groups handlers called `assertOrgLensRead`; every other route let the caller-supplied `:orgUid`
  // both select and authorize the data, which is the ADR-0038 failure. Mounting it on the shared
  // prefix covers each existing route and any future one by default. Some routes below name the
  // param `:accountId`; the prefix match still binds it as `orgUid`, and both carry the same SFID.
  router.use('/:orgUid/lens', (req, res, next) => requireOrgLensAccess(req, res, next));

  // #5856 — the People page is hidden in the all employee view (epic #5845). Mounted on each prefix, not per route, so every
  // tab, drawer, export and write behind it (and any route added later) answers 403 there. Full view and LF staff pass untouched.
  // `/lens/people/*` serves all five tabs and the person drawers; `/lens/access/*` is the Company Lens Access tab.
  router.use('/:orgUid/lens/people', blockEmployeeView);
  router.use('/:orgUid/lens/access', blockEmployeeView);
  router.get('/:orgUid/lens/governance-roles', blockEmployeeView, (req, res, next) => orgLensPeopleController.getGovernanceRoles(req, res, next));
  router.get('/:orgUid/lens/audit-log', blockEmployeeView, (req, res, next) => orgLensAuditLogController.getAuditLog(req, res, next));

  // #2961 — the gate above is the whole check; this only reports that it passed (204), so the page can
  // ask "may this caller read this organization?" with the server's own answer.
  router.get('/:orgUid/lens/read-check', (req, res) => orgLensAccessController.readCheck(req, res));
  // #3136 — "may this caller edit this organization?" for the Org Lens edit affordances (roster editor or `writer`).
  router.get('/:orgUid/lens/edit-check', (req, res, next) => orgLensAccessController.editCheck(req, res, next));

  // Spec 002: all org-lens routes key off the org account id (18-char SFID). The param is still named
  // `:orgUid` for backward compatibility; the value space is the SFID (validated by assertOrgUid).
  router.get('/:orgUid/lens/foundations-and-projects', (req, res, next) => orgLensFoundationsController.getFoundationsAndProjects(req, res, next));
  // Spec (LFXV2-1898) — Events page keys off the Salesforce accountId (not the b2b_org uuid), so these routes
  // intentionally use `:accountId`. /events is an exact path and won't capture /events/summary or the per-event
  // /attendees and /speakers paths, so ordering isn't strictly required; they're grouped here for readability.
  // Company event codes (#7721, #7814), on top of the lens read gate: admins and Viewers read the list and the share
  // history; only admins reveal a code or share it, never while impersonating. Each code is revealed on its own, as its menu opens.
  const companyCodesViewers = [blockEmployeeView, orgCompanyCodesController.requireViewer.bind(orgCompanyCodesController)];
  const companyCodesAdmins = [blockDuringImpersonation, blockEmployeeView, orgCompanyCodesController.requireAdmin.bind(orgCompanyCodesController)];
  router.get('/:orgUid/lens/events/company-codes', ...companyCodesViewers, (req, res, next) => orgCompanyCodesController.list(req, res, next));
  router.get('/:orgUid/lens/events/company-codes/:codeUid/code', ...companyCodesAdmins, (req, res, next) => orgCompanyCodesController.reveal(req, res, next));
  router.get('/:orgUid/lens/events/company-codes/:codeUid/shares', ...companyCodesViewers, (req, res, next) =>
    orgCompanyCodesController.shares(req, res, next)
  );
  router.post('/:orgUid/lens/events/company-codes/:codeUid/shares', ...companyCodesAdmins, companyCodeShareRateLimiter, (req, res, next) =>
    orgCompanyCodesController.share(req, res, next)
  );
  // Sharing an event without a code (#7832): the same readers and sharers as a code.
  router.get('/:orgUid/lens/events/shares', ...companyCodesViewers, (req, res, next) => orgCompanyCodesController.eventShareSummary(req, res, next));
  router.get('/:orgUid/lens/events/:eventId/shares', ...companyCodesViewers, (req, res, next) => orgCompanyCodesController.eventShares(req, res, next));
  router.post('/:orgUid/lens/events/:eventId/shares', ...companyCodesAdmins, companyCodeShareRateLimiter, (req, res, next) =>
    orgCompanyCodesController.shareEvent(req, res, next)
  );
  router.get('/:accountId/lens/events/summary', (req, res, next) => orgLensEventsController.getOrgEventsSummary(req, res, next));
  router.get('/:accountId/lens/events/foundations', (req, res, next) => orgLensEventsController.getOrgEventFoundations(req, res, next));
  router.get('/:orgUid/lens/events/:eventId/attendees', blockEmployeeView, (req, res, next) => orgLensEventsController.getEventAttendees(req, res, next));
  router.get('/:orgUid/lens/events/:eventId/speakers', blockEmployeeView, (req, res, next) => orgLensEventsController.getEventSpeakers(req, res, next));
  router.get('/:accountId/lens/events', (req, res, next) => orgLensEventsController.getOrgEvents(req, res, next));
  router.get('/:orgUid/lens/memberships/active', blockEmployeeView, (req, res, next) => orgLensMembershipsController.getActiveMemberships(req, res, next));
  router.get('/:orgUid/lens/memberships/expired', blockEmployeeView, (req, res, next) => orgLensMembershipsController.getExpiredMemberships(req, res, next));
  router.get('/:orgUid/lens/memberships/discover', blockEmployeeView, (req, res, next) =>
    orgLensMembershipsController.getDiscoverOpportunities(req, res, next)
  );
  router.get('/:orgUid/lens/memberships/:foundationSlug', blockEmployeeView, (req, res, next) =>
    orgLensMembershipsController.getMembershipDetail(req, res, next)
  );
  router.get('/:orgUid/lens/memberships/:foundationId/projects', blockEmployeeView, (req, res, next) =>
    orgLensMembershipsController.getFoundationProjects(req, res, next)
  );
  router.get('/:orgUid/lens/memberships/:foundationId/seats', blockEmployeeView, (req, res, next) => orgLensBoardCommitteeController.getSeats(req, res, next));
  router.get('/:orgUid/lens/memberships/:foundationId/voting-history', blockEmployeeView, (req, res, next) =>
    orgLensBoardCommitteeController.getVotingHistory(req, res, next)
  );
  router.patch('/:orgUid/lens/memberships/:foundationId/committee-seats/:seatId/reassign', blockEmployeeView, (req, res, next) =>
    orgLensBoardCommitteeController.reassignSeat(req, res, next)
  );
  // Spec 026 — org-wide people picker (key contacts + committee members) for the Reassign modal.
  router.get('/:orgUid/lens/employees', blockEmployeeView, (req, res, next) => orgLensBoardCommitteeController.getEmployees(req, res, next));
  router.get('/:orgUid/lens/memberships/:foundationId/documents', blockEmployeeView, (req, res, next) =>
    orgLensDocumentsController.getMembershipDocuments(req, res, next)
  );
  router.get('/:orgUid/lens/key-contacts/employees', blockEmployeeView, (req, res, next) => orgLensKeyContactsController.getEmployees(req, res, next));
  router.post('/:orgUid/lens/memberships/:foundationId/key-contacts', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.addKeyContact(req, res, next)
  );
  router.put('/:orgUid/lens/memberships/:foundationId/key-contacts/:contactUid', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.replaceKeyContact(req, res, next)
  );
  router.delete('/:orgUid/lens/memberships/:foundationId/key-contacts/:contactUid', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.removeKeyContact(req, res, next)
  );
  // LFXV2-2067 — slug-keyed proxies for the People → Key Contacts tab; skip the sfid→foundation_id bridge.
  router.get('/:orgUid/lens/key-contacts/membership/:foundationSlug', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.getKeyContactCatalogBySlug(req, res, next)
  );
  router.post('/:orgUid/lens/key-contacts/membership/:foundationSlug', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.addKeyContactBySlug(req, res, next)
  );
  router.put('/:orgUid/lens/key-contacts/membership/:foundationSlug/:contactUid', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.replaceKeyContactBySlug(req, res, next)
  );
  router.delete('/:orgUid/lens/key-contacts/membership/:foundationSlug/:contactUid', blockEmployeeView, (req, res, next) =>
    orgLensKeyContactsController.removeKeyContactBySlug(req, res, next)
  );
  router.get('/:orgUid/lens/people/all', (req, res, next) => orgLensPeopleController.getAllEmployees(req, res, next));
  // lfx-self-serve#4311 — former employees (All Employees "Former employees" view). Same guard rationale as below ('former' must not be consumed as a personKey).
  router.get('/:orgUid/lens/people/former', (req, res, next) => orgLensPeopleController.getFormerEmployees(req, res, next));
  // Spec 005 (LFXV2-1873) — People → Key Contacts tab (org-wide, read-only). Membership-scoped reads + writes live above on orgLensKeyContactsController.
  router.get('/:orgUid/lens/people/key-contacts', (req, res, next) => orgLensPeopleController.getKeyContacts(req, res, next));
  // Spec 027 — People → Committee tab (org-wide committee members). Registered BEFORE the `/:personKey/detail`
  // matcher below so 'committee-members' isn't consumed as a personKey.
  router.get('/:orgUid/lens/people/committee-members', (req, res, next) => orgLensPeopleController.getCommitteeMembers(req, res, next));
  router.patch('/:orgUid/lens/people/committee-members/:seatId/reassign', (req, res, next) => orgLensPeopleController.reassignCommitteeMember(req, res, next));
  // People → Board tab (org-wide Board-only members). Registered BEFORE the `/:personKey/detail`
  // matcher below so 'board-members' isn't consumed as a personKey.
  router.get('/:orgUid/lens/people/board-members', (req, res, next) => orgLensPeopleController.getBoardMembers(req, res, next));
  router.patch('/:orgUid/lens/people/board-members/:seatId/reassign', (req, res, next) => orgLensPeopleController.reassignBoardMember(req, res, next));
  // LFXV2-1876 — People → Trainees tab. Keep above the `/:personKey/detail` matcher so 'trainees' isn't consumed as a personKey.
  router.get('/:orgUid/lens/people/trainees', (req, res, next) => orgLensPeopleController.getTrainees(req, res, next));
  // LFXV2-1875 — People → Event Attendees tab. Same guard rationale as above ('event-attendees' must not be consumed as a personKey).
  router.get('/:orgUid/lens/people/event-attendees', (req, res, next) => orgLensPeopleController.getEventAttendees(req, res, next));
  // LFXV2-1874 — People → Contributors tab. Same guard rationale as above ('contributors' must not be consumed as a personKey).
  router.get('/:orgUid/lens/people/contributors', (req, res, next) => orgLensPeopleController.getContributors(req, res, next));
  // LFXV2-3296 — company-affiliated addresses for the governance surfaces, keyed on LF username and never on an
  // address (an address-keyed lookup would let a caller harvest other addresses). Same guard rationale as above.
  router.get('/:orgUid/lens/people/by-username/:username/company-emails', (req, res, next) =>
    orgLensPeopleController.getCompanyEmailsByUsername(req, res, next)
  );
  // Company addresses for a key contact opened without a person key: the addresses on their key-contact records
  // (`?ids=`), plus those of the LF username the server derives from them. Same guard rationale as above ('by-key-contact' is not a personKey).
  router.get('/:orgUid/lens/people/by-key-contact/company-emails', (req, res, next) => orgLensPeopleController.getCompanyEmailsByKeyContacts(req, res, next));
  // The key contact roles one person holds, for the drawer's Key Contacts tab. Registered before the
  // `:personKey` routes for the same reason as the reads above — 'by-username' must not be consumed as a personKey.
  router.get('/:orgUid/lens/people/by-username/:username/key-contacts', (req, res, next) =>
    orgLensPeopleController.getPersonKeyContactsByUsername(req, res, next)
  );
  // lfx-self-serve-ops#894 — person detail for openers that carry only an LF username (Board/Committee/Key Contact/Access).
  router.get('/:orgUid/lens/people/by-username/:username/detail', (req, res, next) => orgLensPeopleController.getEmployeeDetailByUsername(req, res, next));
  router.get('/:orgUid/lens/people/:personKey/detail', (req, res, next) => orgLensPeopleController.getEmployeeDetail(req, res, next));
  // Company addresses for a person key; split from `/detail` so the drawer never waits on the address view.
  router.get('/:orgUid/lens/people/:personKey/company-emails', (req, res, next) => orgLensPeopleController.getCompanyEmails(req, res, next));
  router.get('/:orgUid/lens/people/:personKey/key-contacts', (req, res, next) => orgLensPeopleController.getPersonKeyContacts(req, res, next));

  // Spec 025 — People → Org Lens Access tab (list + manager-only role change / remove).
  router.get('/:orgUid/lens/access/users', (req, res, next) => orgLensAccessController.getUsers(req, res, next));
  router.post('/:orgUid/lens/access/users', (req, res, next) => orgLensAccessController.addUser(req, res, next));
  router.put('/:orgUid/lens/access/users/:email', (req, res, next) => orgLensAccessController.changeRole(req, res, next));
  router.delete('/:orgUid/lens/access/users/:email', (req, res, next) => orgLensAccessController.removeUser(req, res, next));

  // Shared Training / Trainees view: one stats call, one options call, one group-by table + drawer.
  router.get('/:orgUid/lens/training/stats', (req, res, next) => orgLensTrainingController.getTrainingStats(req, res, next));
  router.get('/:orgUid/lens/training/monthly', (req, res, next) => orgLensTrainingController.getTrainingMonthly(req, res, next));
  router.get('/:orgUid/lens/training/filter-options', (req, res, next) => orgLensTrainingController.getFilterOptions(req, res, next));
  router.get('/:orgUid/lens/training/groups/employees', blockEmployeeView, (req, res, next) => orgLensTrainingController.getGroupEmployees(req, res, next));
  router.get('/:orgUid/lens/training/groups', (req, res, next) => orgLensTrainingController.getGroups(req, res, next));

  // LFXV2-2014 — Org Lens Groups page (working groups / committees the org's employees participate in).
  router.get('/:orgUid/lens/groups', blockEmployeeView, (req, res, next) => orgLensGroupsController.getGroups(req, res, next));

  // LFXV2-2735 — Org Lens Meetings insights. Unlike the sibling org-lens routes these carry an
  // org-membership read gate (`assertOrgLensRead`) inside each handler, ahead of any data access.
  router.get('/:orgUid/lens/meetings/kpi', (req, res, next) => orgLensMeetingsController.getKpi(req, res, next));
  router.get('/:orgUid/lens/meetings/spend', (req, res, next) => orgLensMeetingsController.getSpend(req, res, next));
  router.get('/:orgUid/lens/meetings/influence', (req, res, next) => orgLensMeetingsController.getInfluence(req, res, next));

  // LFXV2-2980 — Org Lens ROI Metrics. `assertOrgLensRead` in each handler is the only gate (#6682).
  // Keep every literal /roi/* segment below ahead of any parameterized matcher added at the same
  // depth, or the literal gets captured as the parameter — the trap the /lens/projects/search
  // comment further down records.
  router.get('/:orgUid/lens/roi/summary', (req, res, next) => orgLensRoiController.getSummary(req, res, next));
  router.get('/:orgUid/lens/roi/coverage', (req, res, next) => orgLensRoiController.getCoverage(req, res, next));
  router.get('/:orgUid/lens/roi/annual', (req, res, next) => orgLensRoiController.getAnnual(req, res, next));
  router.get('/:orgUid/lens/roi/investment-breakdown', (req, res, next) => orgLensRoiController.getInvestmentBreakdown(req, res, next));
  router.get('/:orgUid/lens/roi/value-drivers', (req, res, next) => orgLensRoiController.getValueDrivers(req, res, next));
  router.get('/:orgUid/lens/roi/projects', (req, res, next) => orgLensRoiController.getProjects(req, res, next));
  // Parameterized, so it stays below every literal above — `investment-breakdown` would otherwise
  // be captured as a project slug.
  router.get('/:orgUid/lens/roi/projects/:projectSlug/annual', (req, res, next) => orgLensRoiController.getProjectAnnual(req, res, next));
  router.get('/:orgUid/lens/roi/projects/:projectSlug', (req, res, next) => orgLensRoiController.getProjectDetail(req, res, next));

  // LFXV2-1894 — Org Lens Code Contributions page (KPI strip + repositories table + commits feed).
  router.get('/:orgUid/lens/contributions', (req, res, next) => orgLensContributionsController.getContributions(req, res, next));
  // lfx-self-serve-ops#1219 — the account's Insights organization for the Organization scope picker.
  router.get('/:orgUid/lens/org-scope', (req, res, next) => orgLensContributionsController.getOrgScope(req, res, next));

  // The literal /projects/search route MUST be registered before the /projects/:projectSlug matcher
  // below, so 'search' isn't consumed as a project slug.
  router.get('/:orgUid/lens/projects/search', (req, res, next) => orgLensProjectsController.searchProjects(req, res, next));
  router.get('/:orgUid/lens/projects', (req, res, next) => orgLensProjectsController.getProjects(req, res, next));
  // LFXV2-1885 — Org Lens Project Detail sub-page.
  router.get('/:orgUid/lens/projects/:projectSlug/hero', (req, res, next) => orgLensProjectDetailController.getHeroBlock(req, res, next));
  router.get('/:orgUid/lens/projects/:projectSlug/influence', (req, res, next) => orgLensProjectDetailController.getInfluenceBlock(req, res, next));
  router.get('/:orgUid/lens/projects/:projectSlug/trend', (req, res, next) => orgLensProjectDetailController.getTrendBlock(req, res, next));
  router.get('/:orgUid/lens/projects/:projectSlug/leaderboard/technical', (req, res, next) => orgLensProjectDetailController.getTechnicalBoard(req, res, next));
  router.get('/:orgUid/lens/projects/:projectSlug/leaderboard/ecosystem', (req, res, next) => orgLensProjectDetailController.getEcosystemBoard(req, res, next));
  // LFXV2-2934 — score breakdown for one clicked leaderboard row, per dimension.
  router.get('/:orgUid/lens/projects/:projectSlug/leaderboard/technical/organizations/:organizationId', (req, res, next) =>
    orgLensProjectDetailController.getTechnicalBreakdown(req, res, next)
  );
  router.get('/:orgUid/lens/projects/:projectSlug/leaderboard/ecosystem/organizations/:organizationId', blockEmployeeView, (req, res, next) =>
    orgLensProjectDetailController.getEcosystemBreakdown(req, res, next)
  );
  // LFXV2-1885 DN9 — per-card drawer roster (server-side paginated), fetched lazily on drawer open. The all employee view
  // opens no card panel, Technical or Ecosystem Influence alike (epic #5845, #5849): `blockEmployeeView` answers 403.
  router.get('/:orgUid/lens/projects/:projectSlug/cards/:cardKey/roster', blockEmployeeView, (req, res, next) =>
    orgLensProjectDetailController.getCardRoster(req, res, next)
  );
  router.get('/:orgUid/lens/projects/:projectSlug/cards/:cardKey', blockEmployeeView, (req, res, next) =>
    orgLensProjectDetailController.getCardDrawer(req, res, next)
  );
  router.get('/:orgUid/lens/workspaces', (req, res, next) => orgLensProjectsController.getWorkspaces(req, res, next));
  router.post('/:orgUid/lens/workspaces', (req, res, next) => orgLensProjectsController.createWorkspace(req, res, next));
  router.put('/:orgUid/lens/workspaces/:workspaceId', (req, res, next) => orgLensProjectsController.renameWorkspace(req, res, next));
  router.delete('/:orgUid/lens/workspaces/:workspaceId', (req, res, next) => orgLensProjectsController.deleteWorkspace(req, res, next));
  router.post('/:orgUid/lens/workspaces/:workspaceId/projects', (req, res, next) => orgLensProjectsController.addProjectsToWorkspace(req, res, next));
  router.delete('/:orgUid/lens/workspaces/:workspaceId/projects/:slug', (req, res, next) =>
    orgLensProjectsController.removeProjectFromWorkspace(req, res, next)
  );

  // Must stay last so specific /uid and /:orgUid/lens routes match first. Account-only: a CDP id is refused by the
  // canonical-record handler's SFID validation (400), never served here.
  router.get('/:id', blockEmployeeViewOnOrgRecord, (req, res, next) => orgIdentityController.getCanonicalRecord(req, res, next));
  return router;
}

export default buildOrgsRouter();
