// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { VoteController } from '../controllers/vote.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { voteOutcomesRateLimiter, voteWriteRateLimiter } from '../middleware/rate-limit.middleware';

const router = Router();

const voteController = new VoteController();

// Summary responses contain voter identities, including partial/failed send details (#4830); list outcomes (#6221) are per-viewer results.
router.use(['/:uid/summary-recipients', '/:uid/summary', '/outcomes'], (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

// GET /votes - get all votes
router.get('/', (req, res, next) => voteController.getVotes(req, res, next));

// GET /votes/count - get votes count
router.get('/count', (req, res, next) => voteController.getVotesCount(req, res, next));

// GET /votes/summary - scoped management totals (must precede /:uid)
router.get('/summary', (req, res, next) => voteController.getVotesSummary(req, res, next));

// GET /votes/status-counts - per-status tab totals (must precede /:uid)
router.get('/status-counts', (req, res, next) => voteController.getVoteStatusCounts(req, res, next));

// GET /votes/outcomes - compact outcomes of closed votes for the redesigned list (#6221, must precede /:uid)
router.get('/outcomes', voteOutcomesRateLimiter, (req, res, next) => voteController.getVoteOutcomes(req, res, next));

// GET /votes/my-votes - get votes the current user has been invited to
router.get('/my-votes', (req, res, next) => voteController.getMyVotes(req, res, next));

// POST /votes/responses - submit a vote response (ballot)
// Note: literal-segment routes must precede '/:uid' handlers so Express
// doesn't accidentally match 'responses' as a uid for any future POST /:uid/* route.
router.post('/responses', blockDuringImpersonation, (req, res, next) => voteController.createVoteResponse(req, res, next));

// GET /votes/:uid/my-response - current user's pre-allocated vote_response (Me lens cast drawer)
router.get('/:uid/my-response', (req, res, next) => voteController.getMyVoteResponse(req, res, next));

// GET /votes/:uid/my-response/would-end-vote - whether the caller's first submission would end the vote (#4726)
router.get('/:uid/my-response/would-end-vote', (req, res, next) => voteController.getMyWouldEndVote(req, res, next));

// PUT /votes/:uid/my-response - change the current user's own submitted ballot (#4723). The ballot is resolved from the
// caller's own row server-side; blocked in Admin Mode like the first submission.
router.put('/:uid/my-response', blockDuringImpersonation, (req, res, next) => voteController.updateMyVoteResponse(req, res, next));

// GET /votes/:uid/my-ballot - own submitted ballot for Me-lens Review (editable when allowed) and "Your ballot" (#4331, #4723)
router.get('/:uid/my-ballot', (req, res, next) => voteController.getMyVoteBallot(req, res, next));

// GET /votes/:uid/results - get vote results
router.get('/:uid/results', (req, res, next) => voteController.getVoteResults(req, res, next));

// GET /votes/:uid/reminder-recipients - eligible voters who have not voted yet (vote#writer only)
router.get('/:uid/reminder-recipients', (req, res, next) => voteController.getVoteReminderRecipients(req, res, next));

// GET /votes/:uid/summary-recipients - summary recipient preview (vote#writer only, ended votes)
router.get('/:uid/summary-recipients', (req, res, next) => voteController.getVoteSummaryPreview(req, res, next));

// GET /votes/:uid/voters - invited voters with their current ballot, or participation only on pseudo-anonymous votes (vote#writer only)
router.get('/:uid/voters', (req, res, next) => voteController.getVoteVoters(req, res, next));

// GET /votes/:uid - get a single vote
router.get('/:uid', (req, res, next) => voteController.getVoteById(req, res, next));

// POST /votes - create a new vote
router.post('/', voteWriteRateLimiter, (req, res, next) => voteController.createVote(req, res, next));

// PUT /votes/:uid - update a vote
router.put('/:uid', (req, res, next) => voteController.updateVote(req, res, next));

// DELETE /votes/:uid - delete a vote
router.delete('/:uid', (req, res, next) => voteController.deleteVote(req, res, next));

// PUT /votes/:uid/enable - enable a vote
router.put('/:uid/enable', voteWriteRateLimiter, (req, res, next) => voteController.enableVote(req, res, next));

// POST /votes/:uid/reminders - resend the vote email to selected recipients
router.post('/:uid/reminders', voteWriteRateLimiter, (req, res, next) => voteController.sendVoteReminders(req, res, next));

// POST /votes/:uid/send-ballots - email a personalized ballot link to every non-responder (vote#writer only)
router.post('/:uid/send-ballots', voteWriteRateLimiter, (req, res, next) => voteController.sendVoteBallots(req, res, next));

// POST /votes/:uid/extend - extend a vote's deadline
router.post('/:uid/extend', voteWriteRateLimiter, (req, res, next) => voteController.extendVote(req, res, next));

// POST /votes/:uid/end - end an active vote now (vote#writer only; keeps end_time, sets early_end_time)
router.post('/:uid/end', voteWriteRateLimiter, (req, res, next) => voteController.endVote(req, res, next));

// POST /votes/:uid/summary - send the on-demand close summary to every invited voter (#3662)
router.post('/:uid/summary', voteWriteRateLimiter, (req, res, next) => voteController.sendVoteSummary(req, res, next));

export default router;
