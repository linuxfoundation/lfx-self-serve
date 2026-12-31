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

router.get(`${project}/model-settings`, read, controller.getModelSettings);
router.post(`${project}/model-settings/test`, write, controller.testModelSettings);
router.post(`${project}/model-settings`, write, controller.saveModelSettings);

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
