// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_DOCUMENT_BYTES, MARKETING_OS_FILE_LIMIT } from '@lfx-one/shared/constants';
import { raw, Router } from 'express';

import { MarketingOsController } from '../controllers/marketing-os.controller';
import { requireMarketingOsRequest } from '../middleware/marketing-os-request.middleware';
import { marketingOsReadRateLimiter, marketingOsWriteRateLimiter } from '../middleware/rate-limit.middleware';
import { requireMarketingOsNative } from '../middleware/require-marketing-os-native.middleware';

const router = Router();
const controller = new MarketingOsController();

const read = [marketingOsReadRateLimiter, requireMarketingOsNative, requireMarketingOsRequest];
const write = [marketingOsWriteRateLimiter, requireMarketingOsNative, requireMarketingOsRequest];

const project = '/projects/:projectUid';

router.get(`${project}/session`, read, controller.getSession);

router.get(`${project}/journeys`, read, controller.getEvents);
router.get(`${project}/files`, read, controller.getFiles);
router.get(`${project}/files/:fileId/text`, read, controller.getFileText);
router.get(`${project}/files/:fileId`, read, controller.downloadFile);
router.post(`${project}/files`, write, raw({ type: 'application/octet-stream', limit: MARKETING_OS_FILE_LIMIT, inflate: false }), controller.uploadFile);
router.get(`${project}/conversations/:conversationId/files`, read, controller.getConversationFiles);
router.get(`${project}/creative-work`, read, controller.getCreativeWork);
router.get(`${project}/artifacts`, read, controller.getArtifacts);
router.get(`${project}/artifacts/:artifactId`, read, controller.getArtifact);
router.get(`${project}/artifacts/:artifactId/content`, read, controller.getArtifactContent);
router.put(`${project}/artifacts/:artifactId/content`, write, controller.saveArtifact);
router.get(`${project}/brand-decks/:deckId`, read, controller.getDeck);
router.post(`${project}/brand-decks/:deckId/revisions`, write, controller.saveDeck);

router.get(`${project}/playbooks/overview`, read, controller.getPlaybookOverview);
router.get(`${project}/playbooks/runs/:runId`, read, controller.getPlaybookRun);
router.post(`${project}/playbooks/ingest-url`, write, controller.ingestPlaybookUrl);
router.post(`${project}/playbooks/runs`, write, controller.createPlaybookRun);

router.get(`${project}/spaces`, read, controller.listSpaces);
router.get(`${project}/spaces/playbooks`, read, controller.listSpacePlaybooks);
router.get(`${project}/spaces/my-day`, read, controller.getSpacesMyDay);
router.post(`${project}/spaces/ingest-url`, write, controller.ingestSpaceUrl);
router.post(`${project}/spaces`, write, controller.createSpace);
router.get(`${project}/spaces/:spaceId`, read, controller.getSpace);
router.patch(`${project}/spaces/:spaceId`, write, controller.updateSpace);
router.post(`${project}/spaces/:spaceId/adopt-playbook`, write, controller.adoptSpacePlaybook);
router.get(`${project}/spaces/:spaceId/messages`, read, controller.listSpaceMessages);
router.post(`${project}/spaces/:spaceId/messages`, write, controller.postSpaceMessage);
router.post(`${project}/spaces/:spaceId/messages/:messageId/stop`, write, controller.stopSpaceMessage);
router.post(`${project}/spaces/:spaceId/messages/:messageId/promote`, write, controller.promoteSpaceMessage);
router.post(`${project}/spaces/:spaceId/read`, write, controller.markSpaceRead);
router.post(`${project}/spaces/:spaceId/tasks`, write, controller.createSpaceTask);
router.patch(`${project}/spaces/:spaceId/tasks/:taskId`, write, controller.updateSpaceTask);
router.post(`${project}/spaces/:spaceId/tasks/:taskId/remove`, write, controller.removeSpaceTask);
router.post(`${project}/spaces/:spaceId/milestones`, write, controller.createSpaceMilestone);
router.patch(`${project}/spaces/:spaceId/milestones/:milestoneId`, write, controller.updateSpaceMilestone);
router.post(`${project}/spaces/:spaceId/milestones/:milestoneId/remove`, write, controller.removeSpaceMilestone);
router.get(`${project}/spaces/:spaceId/artifacts/:artifactId`, read, controller.getSpaceArtifact);
router.post(`${project}/spaces/:spaceId/artifacts`, write, controller.createSpaceArtifact);
router.patch(`${project}/spaces/:spaceId/artifacts/:artifactId`, write, controller.updateSpaceArtifact);
router.get(`${project}/spaces/:spaceId/artifacts/:artifactId/versions`, read, controller.listSpaceArtifactVersions);
router.post(`${project}/spaces/:spaceId/artifacts/:artifactId/draft`, write, controller.draftSpaceArtifact);
router.post(`${project}/spaces/:spaceId/artifacts/:artifactId/approve`, write, controller.approveSpaceArtifact);
router.post(`${project}/spaces/:spaceId/decisions`, write, controller.createSpaceDecision);
router.patch(`${project}/spaces/:spaceId/decisions/:decisionId`, write, controller.updateSpaceDecision);
router.post(`${project}/spaces/:spaceId/members`, write, controller.upsertSpaceMember);
router.post(`${project}/spaces/:spaceId/members/remove`, write, controller.removeSpaceMember);
router.post(`${project}/spaces/:spaceId/routines`, write, controller.createSpaceRoutine);
router.patch(`${project}/spaces/:spaceId/routines/:routineId`, write, controller.updateSpaceRoutine);
router.post(`${project}/spaces/:spaceId/routines/:routineId/run`, write, controller.runSpaceRoutine);
router.put(`${project}/spaces/:spaceId/slack`, write, controller.linkSpaceSlack);
router.post(`${project}/spaces/:spaceId/slack/disconnect`, write, controller.disconnectSpaceSlack);

router.get(`${project}/plans`, read, controller.listPlans);
router.post(`${project}/plans`, write, controller.createPlan);
router.get(`${project}/plans/:planId`, read, controller.getPlan);
router.post(`${project}/plans/:planId/save`, write, controller.updatePlan('save'));
router.post(`${project}/plans/:planId/share`, write, controller.updatePlan('share'));
router.get(`${project}/plans/:planId/conversation`, read, controller.getPlanConversation);
router.post(`${project}/plans/:planId/conversation/:turnId/decline`, write, controller.declinePlanTurn);
router.get(`${project}/plans/:planId/materials/:materialId/slides`, read, controller.getPlanSlides);

router.get(`${project}/model-settings`, read, controller.getModelSettings);
router.post(`${project}/model-settings/test`, write, controller.testModelSettings);
router.post(`${project}/model-settings`, write, controller.saveModelSettings);

router.get(`${project}/admin/usage`, read, controller.getModelUsage);
router.get(`${project}/admin/audit-events`, read, controller.getAuditEvents);
router.get(`${project}/admin/audit-events/export`, read, controller.exportAuditCsv);
router.get(`${project}/admin/people`, read, controller.getAdminPeople);
router.get(`${project}/admin/bot-summary`, read, controller.getBotAdminSummary);

router.get(`${project}/admin/controls/credentials`, read, controller.getCredentials);
router.post(`${project}/admin/controls/credentials`, write, controller.addCredential);
router.post(`${project}/admin/controls/credentials/:id/revoke`, write, controller.revokeCredential);

router.get(`${project}/admin/controls/boundaries`, read, controller.getBoundaries);
router.put(`${project}/admin/controls/boundaries/mode`, write, controller.setBoundariesMode);
router.post(`${project}/admin/controls/boundaries/rules`, write, controller.addBoundaryRule);
router.post(`${project}/admin/controls/boundaries/rules/:id/remove`, write, controller.removeBoundaryRule);
router.post(`${project}/admin/controls/boundaries/test`, write, controller.testBoundary);

router.get(`${project}/admin/controls/approvals`, read, controller.getApprovalRules);
router.post(`${project}/admin/controls/approvals`, write, controller.addApprovalRule);
router.patch(`${project}/admin/controls/approvals/:id`, write, controller.patchApprovalRule);

router.get(`${project}/admin/controls/email`, read, controller.getEmailSettings);
router.put(`${project}/admin/controls/email`, write, controller.saveEmailSettings);
router.post(`${project}/admin/controls/email/test`, write, controller.testEmailSettings);

router.get(`${project}/admin/controls/computers`, read, controller.getComputers);
router.post(`${project}/admin/controls/computers`, write, controller.addComputer);
router.patch(`${project}/admin/controls/computers/:id`, write, controller.patchComputer);
router.post(`${project}/admin/controls/computers/:id/remove`, write, controller.removeComputer);
router.post(`${project}/admin/controls/computers/:id/probe`, write, controller.probeComputer);

router.get(`${project}/admin/controls/plugins`, read, controller.getPlugins);
router.post(`${project}/admin/controls/plugins`, write, controller.addPlugin);
router.patch(`${project}/admin/controls/plugins/:key`, write, controller.patchPlugin);
router.post(`${project}/admin/controls/plugins/:key/probe`, write, controller.probePlugin);

router.get(`${project}/admin/controls/skills`, read, controller.getSkills);
router.post(`${project}/admin/controls/skills`, write, controller.addSkill);
router.patch(`${project}/admin/controls/skills/:id`, write, controller.patchSkill);
router.post(`${project}/admin/controls/skills/:id/remove`, write, controller.removeSkill);

router.get(`${project}/admin/org/roles`, read, controller.getOrgRoles);
router.get(`${project}/admin/org/people`, read, controller.getOrgPeople);
router.put(`${project}/admin/org/people/:personId/assignments`, write, controller.saveOrgAssignments);
router.post(`${project}/admin/org/people/:personId/remove`, write, controller.removeOrgPerson);
router.post(`${project}/admin/org/people/:personId/reactivate`, write, controller.reactivateOrgPerson);
router.get(`${project}/admin/org/invites`, read, controller.getOrgInvites);
router.post(`${project}/admin/org/invites`, write, controller.createOrgInvite);
router.post(`${project}/admin/org/invites/:id/revoke`, write, controller.revokeOrgInvite);
router.post(`${project}/admin/org/invites/:id/accept`, write, controller.acceptOrgInvite);
router.get(`${project}/admin/org/access-log`, read, controller.getOrgAccessLog);

router.get(`${project}/connections`, read, controller.getConnections);
router.post(`${project}/connections/:key/toggle`, write, controller.toggleConnection);
router.post(`${project}/connections/:key/test`, write, controller.testConnection);

router.get(`${project}/chat/info`, read, controller.getChatInfo);
router.get(`${project}/chat/conversations`, read, controller.getConversations);
router.get(`${project}/chat/disclosure`, read, controller.getDisclosure);
router.post(`${project}/chat/threads`, write, controller.createThread);
router.get(`${project}/chat/threads/:threadId/messages`, read, controller.getMessages);
router.post(`${project}/chat/agent/:botId/run`, write, controller.run);
// A POST that only reads: it returns the saved conversation and any reply in progress.
router.post(`${project}/chat/agent/:botId/connect`, read, controller.connect);
router.post(`${project}/chat/agent/:botId/stop/:threadId`, write, controller.stopRun);

router.get(`${project}/approvals`, read, controller.getApprovals);
router.get(`${project}/approvals/:approvalId`, read, controller.getApproval);
router.get(`${project}/approvals/:approvalId/live`, read, controller.getApprovalLive);
router.post(`${project}/approvals/:approvalId/decision`, write, controller.decideApproval);

router.get(`${project}/brand-book`, read, controller.getBrandBook);
router.get(`${project}/brand-book/brief`, read, controller.getBrief);
router.get(`${project}/brand-book/export`, read, controller.exportBrandBook);
// A POST that only reads: the address of the logo goes in the body.
router.post(`${project}/brand-book/logo`, read, controller.getLogo);
router.post(`${project}/brand-book/website`, write, controller.brandBookAction('website'));
router.post(`${project}/brand-book/generate`, write, controller.brandBookAction('generate'));
router.post(`${project}/brand-book/draft`, write, controller.brandBookAction('draft'));
router.post(`${project}/brand-book/draft/submit`, write, controller.brandBookAction('draft/submit'));
router.post(`${project}/brand-book/draft/discard`, write, controller.brandBookAction('draft/discard'));
router.post(
  `${project}/brand-book/document`,
  write,
  raw({ type: 'application/octet-stream', limit: MARKETING_OS_DOCUMENT_BYTES, inflate: false }),
  controller.readBrandDocument
);
router.post(`${project}/brand-book/draft/restore`, write, controller.brandBookAction('draft/restore'));
router.post(`${project}/brand-book/access-requests`, write, controller.brandBookAction('access-requests'));
router.post(`${project}/brand-book/access-requests/:requestId/respond`, write, controller.respondToBrandAccess);
router.post(`${project}/brand-book/approve`, write, controller.brandBookAction('approve'));
router.post(`${project}/brand-book/decline`, write, controller.brandBookAction('decline'));
router.post(`${project}/brand-book/restore`, write, controller.brandBookAction('restore'));

export default router;
