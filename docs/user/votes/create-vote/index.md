---
title: Create a Vote
description: How to create a vote in LFX Self Serve with the three-step form, including the voting method, questions, comment questions, abstain, drafts, and cloning.
audience: [maintainer, board-member, executive-director]
product_area: Votes
tags: [votes, create, questions, abstain, draft, governance, elections, condorcet, instant-runoff, meek-stv, seats, ranked, majority, quorum]
last_updated: 2026-12-07
intercom_collection: Votes
---

This article is for people who manage votes for a project, foundation, or group. It walks through the **Create Vote** form, which has three steps: **Basic Information**, **Question & Options**, and **Review and Open Vote**.

## Before you begin

- Select the correct project or foundation in the lens switcher. A new vote belongs to the context you have selected.
- You need permission to manage votes for that context. If you don't see **Create Vote**, contact your project administrator.
- Decide which group the vote is for. The group decides who can vote.

## Start a vote

You can start from two places:

- **Votes dashboard:** switch to your **Project** or **Foundation** lens, select **Votes** in the left navigation, then select **Create Vote** at the top of the page.
- **A group's Votes tab:** open the group, select its **Votes** tab, and select **Create Vote**. The group is filled in and locked, and a note at the top says the vote will be created for that group.

In both places, **Create Vote** opens a **Vote type** list. Select **Plurality vote**, **Majority vote**, **Instant Runoff**, **Condorcet IRV** or **Meek STV** to open the form with that method preselected. When a project or foundation has no votes yet, the **Create Vote** button in the empty Votes dashboard starts a plurality vote; you can change it in the form's **Voting Method** list.

The form's **Previous**, **Cancel**, **Save as Draft**, and **Next** buttons stay at the top of the page. On the last step, **Next** becomes **Open Vote**.

## Step 1: Basic Information

| Field                                 | What to enter                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vote Title**                        | Required. At least three characters. When you pick a group, it is filled in with the group name followed by "Vote" (for example, **Technical Steering Committee Vote**), with a "Pre-filled" note under it. Change it as you like: once you edit it, switching groups keeps your title.                                                                 |
| **Description**                       | Optional context shown to voters. When you pick a group, it is filled in with a short note asking the group's members to vote, which you can edit or clear; once you edit it, switching groups keeps your text. It is a plain-text box: line breaks, blank lines, and indentation you type are kept when voters see it. There is no formatting toolbar. |
| **Group**                             | Required. The group whose members can vote. Locked when you start from a group's Votes tab.                                                                                                                                                                                                                                                             |
| **Eligible Participants**             | Required. Starts as **All Members of the Group**. Choose **Voting Reps Only**, **Voting Reps and Alternates**, or **All Members of the Group**.                                                                                                                                                                                                         |
| **Voting Method**                     | Required. Preselected from your **Vote type** choice. See [Voting methods](#voting-methods).                                                                                                                                                                                                                                                            |
| **Quorum**, **Winning Threshold**     | Majority votes only. They appear under **Voting Method** when you choose **Majority**. See [Majority rules](#majority-rules).                                                                                                                                                                                                                           |
| **Seats to fill**                     | Meek STV votes only. It appears under **Voting Method** when you choose **Meek STV**. See [Seats to fill](#seats-to-fill).                                                                                                                                                                                                                              |
| **Close Date**                        | Required. The day the vote closes, in the timezone you pick below. Starts seven days from today; if that falls on a Saturday or Sunday, it starts on the following Monday instead.                                                                                                                                                                      |
| **Close Time**                        | Required. For example, `11:59 PM`.                                                                                                                                                                                                                                                                                                                      |
| **Timezone**                          | Required. The close date and time must be in the future. A time that doesn't exist in that timezone because of a daylight saving change is rejected, so pick another time.                                                                                                                                                                              |
| **Allow Abstain**                     | **Yes** lets voters abstain instead of choosing an option. **No** (the default) means voters must choose.                                                                                                                                                                                                                                               |
| **Allow voters to change their vote** | **Yes** (the default) lets voters change their choices, comment or abstention until the vote ends. **No** makes a submitted ballot final; voters see a notice before they submit.                                                                                                                                                                       |

Select **Next** when the required fields are filled in.

### Voting methods

- **Plurality** (the default): voters pick from the options, and the option with the most votes wins.
- **Majority**: voters pick one option. The leading option must reach the winning threshold to win, and you can require a minimum turnout (quorum). See [Majority rules](#majority-rules).
- **Instant Runoff**: voters rank the options. The option with the fewest first choices is eliminated and its ballots move to each voter's next choice, round by round, until one option has a majority.
- **Condorcet IRV**: voters rank the options; the winner beats every other option head-to-head, with instant-runoff elimination when no such winner exists.
- **Meek STV**: voters rank the options to fill several seats. Each elected option keeps only the votes it needs, and the surplus moves to the voters' next choices until every seat is filled. See [Seats to fill](#seats-to-fill).

You can select any ranked method in the **Vote type** list or the form's **Voting Method** list.

A Condorcet IRV vote needs at least three eligible voters before it can open. If the group has fewer, a warning shows how many it has, and **Next** and **Open Vote** stay unavailable until you pick another group or widen **Eligible Participants**. You can still save a draft. If LFX can't check how many people are eligible, a note says so and you can continue. A Meek STV vote needs more eligible voters than seats; see [Seats to fill](#seats-to-fill). Instant Runoff has no minimum number of eligible voters. Existing Instant Runoff, Condorcet IRV and Meek STV votes, including drafts created in PCC, keep their method and can still be managed.

New votes default to Plurality unless you choose another method. A direct creation link requesting Majority, Instant Runoff, Condorcet IRV or Meek STV also preselects it. After a vote is created, including when you edit a draft, its method can't be changed.

### Majority rules

When you choose **Majority**, two settings appear under **Voting Method**:

- **Quorum**: the share of eligible voters who must take part for the vote to count. Votes and abstentions both count as taking part. Choose **No quorum**, **25%**, **50%** or **75%**. A new Majority vote starts at **No quorum**. Once LFX knows how many people in the group can vote, a line such as **50% = 10 of 20 eligible voters must take part** shows how many must take part; it never holds up **Next**.
- **Winning Threshold**: the share of the votes cast for an option that the leading option needs to win. Abstentions don't count toward this share. Choose **No threshold (most votes wins)**, where the option with the most votes wins, **50% or more** or **75% or more**. Reaching the percentage exactly is enough. A new Majority vote starts at **50% or more**.

For either setting, choose **Custom** to enter your own percentage: a whole number from 1 to 100. A custom threshold shows as, for example, **60% or more** on the review step and in the vote's details. **Next** stays unavailable until a custom value is valid. **Save as Draft** and **Open Vote** refuse invalid custom values with a warning. If you jump to Review while editing a draft, an invalid custom rule is labeled **Invalid custom value**; selecting **Open Vote** returns you to Basics to correct it.

Quorum and winning threshold are saved with the vote and shown in its details. When a Majority vote closes and its final results load, a leading option is marked **Winner** only if it meets the winning threshold and quorum was met. If either rule is not met, the results show **No winner** with the reason. Options tied for the lead are marked **Tied** when the rules are met.

Editing a Majority draft keeps its method, quorum and winning threshold.

### Seats to fill

When you choose **Meek STV**, a **Seats to fill** setting appears under **Voting Method**. It is how many options will be elected. A new Meek STV vote starts at **2**. Enter a whole number from 2 to 10.

- Every question needs more options than seats. If a question has too few, a warning on **Question & Options** names it and says what to change, for example **Seats to fill is 3, so every question needs at least 4 options. Add options to question 2 or lower Seats to fill.**
- The group needs more eligible voters than seats. If it has too few, a warning shows how many it has. If **Seats to fill** is above 2, you can lower it. Otherwise, pick another group or widen **Eligible Participants**. If LFX can't check how many people are eligible, a note says so and you can continue.

**Next** stays unavailable until each rule is met, and **Open Vote** refuses a vote that breaks one with a message that says what to change. **Save as Draft** doesn't check these rules.

If you switch to another method and back, **Seats to fill** keeps the number you entered; other methods don't use it. The seat count is saved with the vote and shown on the review step. Editing a Meek STV draft keeps its seat count.

## Step 2: Question & Options

Each question has:

- **Question:** required, at least 10 characters.
- **Response Type:** **Single selection (radio buttons)** lets each voter pick one option. **Multiple selection (checkboxes)** lets voters pick several. Instant Runoff, Condorcet IRV and Meek STV questions have no response type: a note says voters rank the options in order of preference. Majority questions have no response type either: a note says voters pick one option for each question. A Majority draft created in PCC with a multiple-selection question is saved as single selection when you edit it.
- **Options:** every question needs at least two. Select **Add Option** for more, and the **✕** next to an option removes it once a question has more than two. Every option must have text. On a Meek STV vote, every question needs more options than seats; see [Seats to fill](#seats-to-fill).

To ask more than one question in the same vote, select **Add Another Question**. Questions are numbered, and once there is more than one you can remove any of them with the trash icon.

### Comment questions

Below the questions, **Comment Questions** let you ask voters an open-ended question, such as "Why did you vote this way?" Voters answer them in an optional **Additional Comments** section of the ballot.

- Select **Add Comment Question** to add one. You can add up to 50.
- Each comment question is required to have text and can be up to 500 characters. A counter under the box shows how much you have used.
- Select the trash icon to remove one.

## Step 3: Review and Open Vote

The review step summarizes the vote's details, including its **Voting Method** (with **Quorum** and **Winning Threshold** for a Majority vote, and **Seats to fill** for a Meek STV vote), questions, and comment questions. The description appears below its label with plain-text line breaks and spacing preserved. If it contains only spaces, tabs, or line breaks, the description section is hidden and the vote is saved without a description. Supported HTML descriptions display their formatting. Select **Edit** on a card to jump back to that step and change it.

When everything looks right, select **Open Vote**. A confirmation asks whether to open it now, and warns that once opened, notifications are sent and voting begins immediately. Select **Yes, open vote** to continue, or **Cancel** to go back.

If the close time passes while you are on the form, you see a **Deadline expired** message and LFX takes you back to step 1 to pick a new deadline.

### Description formatting

Plain text keeps its line breaks and indentation. Supported HTML is sanitized and displays its formatting; a source newline next to an explicit HTML line break does not add another blank line, even with empty formatting or link elements in between, and the next line's indentation stays intact.

If a description mixes bare unsupported placeholders such as `<username>`, `<first_name>`, or `<alice@example.org>` with HTML, its visible source displays literally, including its tags and entity spellings such as `&copy;`. This also preserves unmatched closing placeholders. It avoids silently losing saved text, but formatting tags in that ambiguous description do not apply. Angle-bracket text inside HTML attributes does not trigger this fallback. HTML comments and discarded active content stay hidden, even when no supported HTML remains. This same rule is used in the review, ballot drawer, personalized ballot, vote page, and presenter.

## Save a draft instead

Select **Save as Draft** on any step to save your work without opening the vote. A draft needs only a **Vote Title** and a **Group**. Any comment questions you added must not be blank, and a **Custom** quorum or winning threshold on a Majority vote must be a whole number from 1 to 100. On a Meek STV vote, the seat rules don't apply to a draft. A seat count outside 2 to 10 isn't saved: a new draft gets the default of 2, and an edited draft keeps the count it had. When a question has fewer options than the seat count being saved, the draft adds placeholder options, starting with the lowest unused **Option** number (such as **Option 1**), so it can be saved. Drafts are not visible to voters, and no notifications are sent.

Drafts appear under the **Draft** tab on the Votes dashboard. See [Manage Votes](../manage-votes/) to edit, open, or delete a draft.

## Create a vote from an existing one

To reuse a vote's questions and settings, select **⋮ → Clone** on its row. This opens the **Create Vote** form prefilled:

- The title starts with **Copy of**.
- The questions, options, comment questions, eligible participants, **Allow Abstain**, and **Allow voters to change their vote** settings are copied. Check **Eligible Participants** before you open the copy: if the original included observers or emeritus members, the clone is set to **All Members of the Group**, which can include more people than the original.
- A Majority vote is cloned as a Majority vote with the same **Quorum** and **Winning Threshold**.
- If the original deadline is still in the future it is kept. Otherwise the close date is set seven days from today at `11:59 PM` in your timezone.

Ranked-choice votes and secret-ballot votes can't be cloned yet. LFX shows **Cannot clone** and leaves you on a new **Create Vote** form, with nothing copied from the original.

Review and change anything you like, then open the vote or save it as a draft. **Clone** is covered with the other row actions in [Present, Extend, Clone, and Send a Summary](../present-extend-clone/).

## After you open the vote

The vote appears on the **Votes** dashboard with an **Active** status, and eligible voters can cast their ballots until it closes. You can [send reminders](../manage-votes/#send-a-reminder), [extend the deadline](../present-extend-clone/#extend-the-deadline), or [present the vote](../present-extend-clone/#present-a-vote) from its row.

An active vote can't be edited. If you need to change a question or option, check [Manage Votes](../manage-votes/) for what is available.

## Permissions

Only users who can manage votes for the project, foundation, or group can create them. Everyone else can view and vote on the votes they are invited to.

## Related

- [Manage Votes](../manage-votes/): edit drafts, send reminders, and share a link
- [Present, Extend, Clone, and Send a Summary](../present-extend-clone/)
- [Vote results](../vote-results/)
- [Groups](../../committees/): a group's members are the voter set for its votes
