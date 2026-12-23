---
title: Votes FAQ
description: Frequently asked questions about creating, voting on, and managing votes in LFX Self Serve.
audience: [all]
product_area: Votes
tags: [votes, faq, governance, elections, abstain, results, present, clone, cancel, email]
last_updated: 2026-12-23
intercom_collection: Votes
---

## Who can create a vote?

Users who can manage votes for the project, foundation, or group, typically the **maintainer**, **board-member**, and **executive-director** personas. Everyone else can vote on the votes they are invited to but won't see **Create Vote**. See [Create a Vote](../create-vote/).

## Who can vote?

The person who creates the vote picks **Eligible Participants** from the vote's group: **Voting Reps Only**, **Voting Reps and Alternates**, or **All Members of the Group**. You can vote only if you are in that set. If you think you should be, contact your project administrator.

## I can't find my voting email. Who sends it?

Automated vote invitations, reminders, personal ballot links and cancellation notices come from **voting@lfx.linuxfoundation.org**. Search your inbox for that address, and check your spam, junk or promotions folder. To make sure future vote emails reach you, add the address to your contacts or your email allowlist. Reminders sent through **Send reminder to mailing list** come from the vote manager's own email account instead.

You don't need the email to vote. Go to **Me → Votes** to see every vote you're invited to, and select **Vote** on an active vote. If a vote you expected isn't listed, see **Why can't I see a vote I should be able to vote in?** below. If you haven't voted yet and need a personal ballot link, ask the person managing the vote to open the vote's page and select **Send ballots now** while the vote is open. If you've already voted and the vote is still active, use **Me → Votes → Review** (or **Change vote** in the redesigned layout) instead. Once the vote has ended, go to **Me → Votes → Ended** and select **Results**.

## Can I change my vote after submitting?

It depends on your ballot. Go to **Me → Votes** and select **Review** to open your recorded ballot. In the redesigned layout, the button reads **Change vote** when you can still change your ballot. If **Update Vote** is available, edit your choices, comment or abstention, then select it to resubmit. You can also use your personalized ballot link if it allows changes. If the creator turned changes off or your ballot can't be edited, you can review it without changing it. If the vote has ended or you've been removed from it, LFX Self Serve tells you so and your ballot can't be changed. If too many ballots arrive from your network at once, you're asked to wait a moment and try again.

The creator's management page has no ballot-changing controls. Invited voters who also manage the vote must use **Me → Votes → Review** (or **Change vote** in the redesigned layout) to change their own ballot. Management access does not allow changing anyone else's ballot. In the Me-lens ballot drawer, and on personalized links for named votes, a comment-only change preserves your recorded ranking; include previously unranked options in a ranked multiple-selection question only by selecting **Add to ranking**. Pseudo-anonymous links do not prefill previous answers: enter your intended choices again. To replace a recorded ranked single-selection abstention, clear **Abstain from this vote**, then select **Rank all options** and reorder.

## Why did I see "Submitting will end this vote"?

A vote ends as soon as every invited member has responded. If you are the last member who hasn't, your ballot ends the vote, so LFX Self Serve asks you to confirm before submitting it. Select **Submit and end vote** to submit, or **Go back** to keep your ballot open. The last responder's ballot can't be changed afterward, even on a vote that allows changes, because the vote has ended. The check happens when you submit your ballot, so if another member responds at the same moment, you might not see the dialog.

## Can I follow a description link without leaving my ballot?

Yes. Web links in a vote description are blue and underlined and open in a new tab, so the vote and any choices you have made stay in the original tab. Plain-text addresses starting with `http://` or `https://` become clickable too; the description's formatting and existing links stay intact. This works on the vote's page, in the ballot drawer, and on a personalized ballot link. Email and phone links keep their usual behavior.

Links with an empty destination, malformed web links, and links to private or local network addresses are blocked and do not open. If a description link does nothing, ask the vote creator to check the address and provide a public web link.

## What does Abstain do?

If the creator turned on **Allow Abstain**, voters can select **Abstain from this vote** instead of choosing options. An abstention is recorded as a non-vote and replaces any choices you made. Abstentions are shown separately in the [results](../vote-results/), and any comments you wrote are still submitted. On a Majority vote, abstentions are shown as a count only and are left out of the option percentages and the winning threshold.

## What are comment questions?

Comment questions are optional open-ended questions the creator adds, such as "Why did you vote this way?" Voters answer them under **Additional Comments (Optional)**. Comment responses appear in the results. On a named vote, managers see who wrote each comment. Voters see the comments too once the vote closes, without names. Comments on a pseudo-anonymous vote are unattributed for everyone. Write comments as if others can read them.

## Who can see the results?

- **Voters** see only their own response while the vote is open, with no tallies. After it closes they see the final results.
- **People who manage the vote** see live results while it is open and final results after it closes, on the vote's page.
- A shared link to a vote opens its page. If you are invited and still have a ballot to cast, the cast drawer opens on top of it.
- Anyone watching a [presenter screen](../present-extend-clone/#present-a-vote) sees only how many people have voted until the vote ends.

## Are votes anonymous?

Votes created in LFX One are not secret ballots, and the Create Vote form has no setting for it. A vote that was set up as a secret ballot elsewhere is marked that way. For those votes, the presenter says **Ballots are secret**. Secret-ballot votes can't be cloned yet. On a named vote, only people who manage the vote see the commenter's name; on a pseudo-anonymous vote, comments are unattributed for everyone. For questions about how a specific vote handles anonymity, contact your project administrator.

## Can a vote be extended?

Yes, while it is still active. Select **⋮ → Extend** on the vote's row and choose a later close date and time. See [Extend the deadline](../present-extend-clone/#extend-the-deadline). Once a vote has ended it can't be reopened or extended. [Clone](../present-extend-clone/#clone-a-vote) it into a new vote instead.

## Can I edit or close an active vote?

You can close it, but not edit it. Only drafts can be edited. To fix a mistake, clone the vote and open the corrected copy. Ranked-choice and secret-ballot votes can't be cloned yet.

People who can manage the vote can end it early with **⋮ → Close vote**. Closing keeps the vote and its results. See [Close the vote early](../present-extend-clone/#close-the-vote-early).

## What's the difference between Delete, Close vote, and Cancel vote?

- **Delete** removes a draft that was never opened.
- **Close vote** ends an active vote now. The vote and its results are kept.
- **Cancel vote** permanently deletes an active vote and every response, and emails the invited voters that it was cancelled. It can't be undone, and it isn't available once the vote has ended.

See [Cancel an active vote](../manage-votes/#cancel-an-active-vote).

## How do I show a vote in a meeting?

Select **⋮ → Present** on the vote's row. See [Present a vote](../present-extend-clone/#present-a-vote).

## How do I reuse an earlier vote?

Select **⋮ → Clone**. The questions and settings are copied into a new **Create Vote** form. See [Create a vote from an existing one](../create-vote/#create-a-vote-from-an-existing-one).

## What is the difference between Votes and Surveys?

**Votes** are formal governance decisions with defined voter eligibility, specific options, and recorded results. **Surveys** collect general feedback and opinions from a broader audience. Use Votes for committee decisions and elections; use Surveys for community feedback.

## Why can't I see a vote I should be able to vote in?

Go to **Me → Votes**. It lists every vote you are invited to across all your projects and foundations, so you don't need to switch to a project or foundation lens to vote. The list opens on the **Active** tab; select **All** or **Ended** to see your other votes, or **Voted** or **Not Voted** to see the votes you have or haven't voted on. The Project and Foundation **Votes** dashboards are for managing votes.

If the vote isn't listed in **Me → Votes**, you may not be in its **Eligible Participants**. Contact the person managing the vote or your project administrator.

## Who do I contact if there is an error with a vote result?

Contact LFX support. Include the vote name, the project, and a description of the discrepancy.
