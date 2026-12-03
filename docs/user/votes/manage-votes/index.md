---
title: Manage Votes
description: How to find, edit, delete, cancel, vote on, and send reminders for votes in LFX Self Serve.
audience: [all]
product_area: Votes
tags: [votes, manage, drafts, cancel, cast, results, reminders, mailing-list, copy-link, filter, voting-type]
last_updated: 2026-12-03
intercom_collection: Votes
---

This article is for people who manage votes for a project, foundation, or group, and for anyone who needs to cast a ballot. It covers the actions on each row of the **Votes** dashboard.

## Find a vote

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Switch to your **Project** or **Foundation** lens, then select **Votes** from the left navigation sidebar.
3. The dashboard opens on the **Active** tab. Select **All**, **Draft**, or **Ended** to see votes with other statuses.
4. Use the search box, the **All Groups** filter and the **All Voting Types** filter to narrow the list.

The **All Voting Types** filter sits to the right of **All Groups**. Choose **Plurality vote**, **Majority vote**, **Ranked choice (Condorcet IRV)**, **Instant runoff vote** or **Meek STV** to show only votes that use that method. Every method is listed, even ones you can't choose when creating a vote. Older votes saved without a voting method count as **Plurality vote**. The voting type combines with search, group and the status tab, and changing it returns the list to its first page. On the Project and Foundation dashboards, it checks the complete indexed set of votes you can access before pagination. The dashboard's status-tab counts follow it too. Choose **All Voting Types** to remove only this filter, or select **Reset filters** to clear every filter. The **Sort** control after it sets the order of the list; see [Sort votes](../#sort-votes).

The same filter appears in the **Me** lens, where it filters your returned personal feed before pagination, and on a group's **Votes** tab. Group tabs filter only their loaded feed, currently their first 100 votes with active votes first and then the newest created; a matching vote outside that feed won't appear. Group tabs don't show dashboard status counts or summary cells.

In the **Group** column, select a group's name to open its details page. A vote with no group shows a dash. On a group's own **Votes** tab the name is plain text, since you are already on that group's page.

## What each row offers

The buttons on a row depend on the vote's status and on whether you can manage votes there. On the Project and Foundation dashboards, and on a group's **Votes** tab, people who can manage votes see the buttons below. Anyone else sees **Vote** or **Review** on active votes and **Results** on ended votes, with no buttons on drafts.

| Status     | Buttons on the row   | What they do                                                         |
| ---------- | -------------------- | -------------------------------------------------------------------- |
| **Draft**  | **Edit**, **Delete** | Edit the draft, or delete it. Drafts have no **⋮** menu.             |
| **Active** | **View**             | Opens the vote's page with live results.                             |
| **Ended**  | **Results**          | Opens the vote's page on the **Results** tab with the final results. |

Active and ended votes also have a **⋮** (**More actions**) menu. Selecting a row's name does the same as the main button.

### The ⋮ menu

| Item                              | Who sees it                                                                                                                | When                   |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| **Copy link**                     | Anyone who can see the row                                                                                                 | Active and ended votes |
| **Present**                       | People who can manage the vote                                                                                             | Active and ended votes |
| **Extend**                        | People who can manage the vote                                                                                             | Active votes           |
| **Send reminder**                 | People who can manage the vote                                                                                             | Active votes           |
| **Send reminder to mailing list** | People who can manage the vote                                                                                             | Active votes           |
| **Close vote**                    | People who can manage the vote                                                                                             | Active votes           |
| **Cancel vote**                   | People who can manage the vote, on the Project and Foundation dashboards and a group's **Votes** tab (not the **Me** lens) | Active votes           |
| **Send summary**                  | People who can manage the vote                                                                                             | Ended votes            |
| **Clone**                         | People who can manage votes for the project, foundation, or group                                                          | Active and ended votes |

**Present**, **Extend**, **Close vote**, **Send summary**, and **Clone** are covered in [Present, Extend, Clone, and Send a Summary](../present-extend-clone/). **Cancel vote**, reminders and **Copy link** are below.

## Edit or delete a draft

Only drafts can be edited. An active vote can't be edited. To end it early and keep its results, use [**Close vote**](../present-extend-clone/#close-the-vote-early). To delete it, use [**Cancel vote**](#cancel-an-active-vote). If an active vote has a mistake, [clone it](../present-extend-clone/#clone-a-vote) into a corrected vote.

1. Open the **Draft** tab.
2. Select **Edit** on the draft. The create form opens with your saved answers, and you can jump between steps freely. The voting method can't be changed.
3. Change what you need, then select **Save as Draft** to keep it as a draft or **Open Vote** on the last step to open it.

To delete a draft, select **Delete** on its row and confirm. Deleting can't be undone.

See [Create a Vote](../create-vote/) for what each field means.

## Cancel an active vote

Cancelling deletes an open vote, for example one that was opened by mistake. People who can manage the vote see **Cancel vote** in its **⋮** menu on the Project and Foundation **Votes** dashboards and on a group's **Votes** tab. It isn't offered in the **Me** lens. You can cancel a vote even after some members have voted.

1. Find the active vote and select the **More** (⋮) menu on its row.
2. Select **Cancel vote**. LFX names the vote and warns that it will be deleted.
3. Select **Cancel vote** to confirm, or **Keep vote** (or press **Esc**) to back out without changing anything.

After you confirm, a **Vote cancelled** message appears and the vote disappears from the list. Cancelling:

- permanently deletes the vote and every response submitted so far,
- can't be undone,
- emails the invited voters that the vote was cancelled.

Once a vote has ended, whether it was closed early, ended because everyone voted, or reached its deadline, it can't be cancelled and **Cancel vote** isn't shown. If the vote ends while you are confirming, LFX tells you it has already ended and refreshes the list. If cancelling fails for another reason, LFX shows an error and the vote stays as it was.

| Action          | Applies to   | What happens                                                                                                                   |
| --------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **Delete**      | Drafts       | Deletes a draft that was never opened.                                                                                         |
| **Close vote**  | Active votes | Ends voting now. The vote and its results are kept. See [Close the vote early](../present-extend-clone/#close-the-vote-early). |
| **Cancel vote** | Active votes | Deletes the vote and all its responses, and notifies the invited voters.                                                       |

## Cast your vote

You vote from the **Me** lens, where **Votes** lists the votes you are invited to. You can also open a vote's page, for example from a reminder email, and select **Cast vote**.

1. Find the active vote. Its button reads **Vote** if you haven't voted yet. Select **Vote**, or select the vote's name. A drawer opens with the vote's details and questions. The description keeps its paragraphs, line breaks, and lists, subject to the [description formatting rules](../create-vote/#description-formatting) for mixed placeholders and HTML. On a small screen a long description scrolls inside its own box so the ballot stays in view.
2. Answer each question. Single-selection questions use radio buttons to pick one option. Multiple-selection questions use checkboxes, so select all that apply. For ranked-choice questions, drag an option from anywhere on its card (on a touchscreen, press and hold it briefly first) or use the arrow buttons to put the options in your preferred order, with your first choice at the top.
3. If the vote has comment questions, optionally answer them under **Additional Comments (Optional)**. Each comment can be up to 5,000 characters.
4. If the vote allows abstaining, you can select **Abstain from this vote** instead. An abstention is recorded as a non-vote and overrides your choices, though any comments are still submitted.
5. Select **Submit Vote** at the bottom of the drawer. If the vote doesn't allow changes, a notice at the top of the ballot, before the vote's description, says **Once you submit, your vote can't be changed.** The **Submit Vote** button stays pinned to the bottom of the drawer.

The same notice appears when you vote elsewhere. In Pending Actions on your dashboard it sits above the **Submit** button and, when the vote allows abstaining, the **Abstain** checkbox. On a personalized ballot link it sits above **Submit Vote** at the bottom of the page.

On a Majority vote, a **How this vote is decided** note above the questions explains the vote's rules before you submit. In the drawer, it appears only after the vote's details have loaded successfully; if the first detail request fails, the note stays hidden rather than guessing the saved rules. It states the quorum, such as **This vote counts only if 50% or more of eligible voters take part.**, or **No minimum turnout: the vote counts however many eligible voters take part.** when none is set. It states the winning threshold, such as **The option with more votes than every other option wins if it receives 50% or more of the votes cast for an option. Tied leaders do not produce a winner.**, or **The option with more votes than every other option wins. Tied leaders do not produce a winner.** when none is set. When the vote allows abstaining, it adds **Abstaining counts toward turnout but not toward any option.** The note also appears under the question in Pending Actions on your dashboard, when you review your ballot, and in **Your ballot** on the vote's page. A personalized ballot link doesn't show it yet. Plurality and ranked-choice ballots have no note.

If you are the last invited member who hasn't responded, submitting ends the vote. Before your first ballot is recorded, a **Submitting will end this vote** dialog asks you to confirm. Select **Submit and end vote** to submit your ballot and end the vote, or **Go back** to return to your ballot without submitting. You can't change your choices, comments or abstention afterward. The dialog appears whether or not the vote allows changes. It works the same in the ballot drawer, in Pending Actions on your dashboard, and on a personalized ballot link. Changing a ballot you already submitted never shows it. If the check can't be completed, your ballot is submitted without the dialog.

After you submit, the row's button changes to **Review** and your **Your vote** column shows **Voted**. In the **Me** lens, **Review** opens the same drawer with your recorded choices, rankings, abstention and comments. When changes are allowed, edit your response and select **Update Vote** to resubmit it, or use your personalized ballot link. When changes are not allowed, the drawer stays read-only and says **Your vote is final and can't be changed.** The **Your ballot** section on the voter view of the vote's page shows what is recorded without offering ballot changes. Results stay hidden until the vote closes. If the vote has ended or you've been removed from it, LFX Self Serve tells you so and your ballot can't be changed. If too many ballots arrive from your network at once, you're asked to wait a moment and try again.

The creator's management page has no ballot-changing controls. If you also manage the vote and are an invited voter, switch to **Me → Votes → Review** to change your own ballot when allowed. Managing a vote never lets you change anyone else's response.

When changing a ranked multiple-selection ballot in the Me-lens **Review** drawer, only your recorded choices are ranked. Editing a comment does not rank any additional option. Use **Add to ranking** next to an option under **Not ranked** to include it, or the option's remove button to leave it unranked. Drag an option from anywhere on its card (on a touchscreen, press and hold it briefly first) or use the arrow buttons to reorder your selected options. Keep at least one ranked option unless you abstain, then select **Update Vote**.

Personalized links preserve recorded rankings on named votes too, with the same explicit add/remove controls for ranked multiple-selection questions. Pseudo-anonymous links do not display or prefill your previous choices; when changing a private ballot, enter your intended answers again.

To replace a recorded abstention with ranked answers, clear **Abstain from this vote** first. For ranked single-selection questions, select **Rank all options**, then reorder them. For ranked multiple-selection questions, use **Add to ranking** to select your options. Until you explicitly select ranks, editing a comment while keeping Abstain selected does not add preferences.

### While impersonating another user

In **Admin Mode**, you cannot cast or change another user's ballot. You may inspect a named ballot read-only when your existing access permits it. Pseudo-anonymous ballots, and ballots whose privacy setting cannot be verified, hide the target voter's choices, abstention and ballot comments. My Votes, the vote page and Pending Actions explain the restriction. These limits apply only while impersonating; they do not change your own voting or normal vote-management permissions.

## Share a link

Select **⋮ → Copy link** to copy a direct link to the vote. See [Sharing a link to a vote](../#sharing-a-link-to-a-vote) for who can open it.

## View results

Select a vote's name, or **View** on an active vote or **Results** on an ended vote, to open its page. Managers see live results while the vote is open. Voters see only their own response until the vote closes. See [Vote Results](../vote-results/) for what each tab shows.

On a pseudo-anonymous vote, totals, abstentions and comments stay hidden until the vote closes and its results are finalized. Managers can see who has responded on the **Voters** tab, but not how anyone voted, both while the vote is open and after it closes. Comments appear without names or dates once results are released.

When a vote closes, invited voters see the final totals and comments. Voters see comments without names. On named votes, only users who can manage the vote see who wrote each comment; pseudo-anonymous comments remain unattributed for everyone. For people who weren't invited to a vote, or were removed from it, the vote's page shows only its title, status and a message that they aren't a voter. The server blocks their access to results and comments.

## Send a reminder

Remind eligible voters who haven't voted yet on an active vote. Only users who can manage the vote, such as project or group writers, see this option.

1. Open the votes dashboard, or the **Votes** tab of a group.
2. Find an active vote and select the **More** (⋮) menu on its row.
3. Select **Send reminder**. A dialog lists every eligible voter who hasn't voted yet, with all of them selected.
4. Clear the voters you don't want to remind, or use the header checkbox to select or clear everyone.
5. Select **Send**. Each selected voter receives the vote email again.

If everyone has voted, the dialog says so and there is no one to remind. If the vote has closed, it explains that reminders can no longer be sent.

The voter list is checked again before sending. If a selected voter is no longer eligible, no reminders are sent for that batch. Reload the voter list and choose recipients again. A voter who submits while reminders are being queued may still receive one.

If the access or voter-list checks fail before sending starts, the dialog confirms that no reminders were sent and asks you to try again.

While sending, the dialog's close button, Escape, and Cancel are disabled. If the connection is lost or the request times out, the outcome may be unconfirmed: reminders might already have been queued. Retrying may send duplicate emails.

## Send a reminder to the mailing list

Draft a reminder to the vote's group mailing list in your own email app. LFX doesn't send this message: you review it and send it yourself. Only users who can manage the vote see this option, and only on active votes.

1. Find an active vote and select the **More** (⋮) menu on its row.
2. Select **Send reminder to mailing list**. Your email app opens a draft addressed to the group's mailing list. The draft names the vote, its closing date and time, and links to the vote.
3. If the group has several mailing lists, LFX first asks which one to use. Pick a list and select **Open in email**.
4. Review and edit the draft in your email app, then send it.

The message goes to everyone on the list, including people who have already voted or can't vote. If nothing opens, check that your device has a default email app set up.

If the group has no mailing list, LFX tells you so. Use **Copy link** to share the vote another way, or **Send reminder** to email the voters directly.

## Switch project context

Votes are scoped to a project or foundation. Use the lens switcher to change your active context.

## Related

- [Create a Vote](../create-vote/): steps to create a new vote
- [Present, Extend, Clone, and Send a Summary](../present-extend-clone/)
- [Vote results](../vote-results/)
- [Votes overview](../): an overview of the Votes section
