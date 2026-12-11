---
title: Votes
description: Create votes, cast your ballot, and view results for project governance decisions in LFX Self Serve.
audience: [maintainer, board-member, executive-director]
product_area: Votes
tags: [votes, governance, decisions, elections, filter, voting-type, sort]
last_updated: 2026-12-11
intercom_collection: Votes
---

All authenticated users can view votes and cast a ballot on the ones they are eligible for. Creating and managing votes requires permission to manage votes for the project, foundation, or group.

The Votes section lets you create and manage votes for formal project governance decisions. Votes are used for committee elections, policy approvals, and other decisions that require a recorded community response.

## What you can do

- View all votes for your project or foundation
- [Create a vote](create-vote/) with one or more questions, comment questions, and an optional abstain choice
- Cast your vote on an open vote: select **Vote**, or **Review** once you have voted
- [See results](vote-results/): a vote's page shows the tallies, abstentions, comments, and who has voted
- [Manage votes](manage-votes/): edit or delete drafts, cancel or close active votes, send reminders, and copy a link from the **⋮** row menu
- [Present, extend, clone, or send a summary](present-extend-clone/) from the same row menu

## Navigation

To view and cast votes, select **Votes** from the left navigation sidebar in the **Me** lens (route: `/votes`) — this lists the votes you're eligible for across your projects and foundations. Votes opens on the **Active** tab; select **All** or **Ended** to see your other votes. Selecting an active vote you haven't voted on yet opens its ballot right on the list, so you can vote without leaving the page. Selecting **Review** on an active vote you've already voted on opens the same ballot drawer with your recorded choices. When changes are allowed, edit your choices, abstention or comments and select **Update Vote** to resubmit your own ballot. Otherwise, the drawer is read-only and explains that your vote is final. You can also use your personalized ballot link when changes are allowed. Selecting any other vote opens its page.

After **Ended**, the **Voted** and **Not Voted** tabs filter your votes by your own response rather than by status. **Voted** lists votes you have submitted a ballot on, including abstentions. **Not Voted** lists votes still waiting for your ballot, including ended votes you didn't vote on. Both tabs can include active and ended votes, and each row keeps its own status. An ended vote you didn't vote on offers only **Results**. If LFX can't confirm your response to a vote, that vote appears under **All**, **Active** or **Ended**, but in neither response tab. For an active vote with an unknown response, select **View details** to open its page; the action does not claim that you have or haven't voted. Like the status tabs, both show a count when it is 1 or more. These tabs appear only in **Me**, never on the Project, Foundation or group Votes lists.

To manage votes for a specific context, switch to your **Project** or **Foundation** lens using the lens switcher, then select **Votes** from the left navigation sidebar. The votes dashboard (route: `/project/votes` or `/foundation/votes`) lists the votes for your active project or foundation context and opens on the **Active** tab. Use the tabs to filter: **All**, **Active**, **Draft**, **Ended**. Select **All** to see votes with every status.

In the Project and Foundation lenses, selecting the current status tab again keeps your current page, unless a closing-soon shortcut is selected. Selecting a different status returns to the first page and loads matching votes.

### Redesigned Votes list (when enabled)

When the redesigned Votes list is enabled for your account, **Me** opens on **Needs your vote**, with **Open**, **Closed**, and **All** tabs. **Needs your vote** includes only open votes that LFX confirms are awaiting your ballot. When every open vote in the current view has a confirmed submitted response, the empty state says **Nothing needs your vote**. If an open vote's response is unknown, the page instead explains that LFX couldn't confirm every response and offers **View open votes**. Select it to inspect those votes on **Open**; an unknown response does not mean you have or haven't voted. The existing list remains unchanged when the redesign is not enabled.

On the redesigned Project and Foundation lists, closing a vote refreshes the rows and status-tab counts. Count badges are omitted while the search index still reports a vote you closed as open, or cannot confirm its indexed status; the tabs and rows remain usable. A later list refresh restores the badges once the count response confirms the tracked votes as closed. Switching project or foundation does not carry that count warning into the other context. Pagination totals still come from a separate request and are not an atomic snapshot of the tab counts.

### Filter by voting type

Every Votes list (the **Me** lens, the Project and Foundation dashboards, and a group's **Votes** tab) has an **All Voting Types** filter to the right of **All Groups**. On a small screen the filters stack under the search box. Choose **Plurality vote**, **Majority vote**, **Ranked choice (Condorcet IRV)**, **Instant runoff vote** or **Meek STV** to see only votes that use that method. Older votes saved without a voting method count as **Plurality vote**. A vote with a method LFX doesn't recognize appears only under **All Voting Types**.

The voting type combines with search, **Group** and the status tab, and changing it returns the list to its first page. On the Project and Foundation dashboards it filters the complete indexed set of votes you can access, before pagination. In **Me**, it filters your returned personal feed before pagination. A group's **Votes** tab filters only its loaded feed, currently its first 100 votes with active votes first and then the newest created; a matching vote outside that feed won't appear.

On the dashboards, the status-tab counts follow the voting type. The summary cells above the tabs don't: they keep their totals for the whole context. Selecting a summary cell keeps your voting type. Group tabs don't show these status counts or summary cells. Choose **All Voting Types** to remove only this filter; **Reset filters** clears it with the other filters. The filter only narrows the list: it doesn't change which votes you can see or what you can do with them.

### Sort votes

Every Votes list has a **Sort** control after **All Voting Types** that shows the current order, for example **Sort: Closing soonest**. On a small screen it stacks under the other filters. Select it and choose an order; a check mark shows the selected one:

- **Closing soonest**: active votes with the nearest deadline first, then ended votes, latest scheduled deadline first.
- **Closing latest**: votes with the latest deadline first.
- **Recently closed**: ended votes with the most recent actual closing time first. A vote that was closed early is placed by the time it was closed; any other ended vote is placed by its scheduled deadline. Ended votes without a known closing time come next, newest created first. Active votes follow, nearest deadline first, and drafts and votes without a deadline appear last.
- **Newest created** and **Oldest created**: by the date the vote was created.

Under **Closing soonest** and **Closing latest**, drafts and votes without a valid deadline appear last, newest created first; they are never given a deadline they don't have. **Recently closed** never gives a vote a closing time it doesn't have, and an active vote is never listed as closed. Under the creation-date orders, a vote without a creation date appears last. The **Due** column header isn't a sort control.

For **Recently closed**, a closing time must include a full date, time and time zone. A date alone or a timestamp without a time zone is treated as unknown, rather than assuming midnight or your device's time zone.

Each status tab opens with its own order: **Active**, **All**, **Voted** and **Not Voted** use **Closing soonest**, **Ended** uses **Recently closed**, and **Draft** uses **Newest created**. Selecting a different tab resets the order to that tab's default, and **Reset filters** restores **Closing soonest**. The order stays selected while you search, filter or change pages, and choosing a new one returns the list to its first page.

On the Project and Foundation dashboards, the order applies to every matching vote, not just the visible page. In **Me**, it orders your returned personal feed. A group's **Votes** tab orders only its loaded feed of up to 100 votes, so choosing an order doesn't bring in votes outside that feed. Sorting doesn't change which votes you can see or what you can do with them.

During an update, if a Project or Foundation dashboard reaches an older server that does not support **Recently closed** yet, the list switches to **Closing latest** and returns to the first page. The Sort control shows that fallback order, and screen-reader users hear an announcement of the change. If you have already chosen another order or switched status tabs, a delayed rejection does not replace your newer choice or announce a fallback for the tab you left. You can choose **Recently closed** again after the update.

### Project and Foundation summaries

Two summary cells appear above the status tabs:

- **Votes Closing in the Next 7 Days** counts active votes with a deadline strictly after now and within the next seven 24-hour periods. Draft and ended votes do not count.
- **Active Votes** counts all indexed-active votes you can access in the selected context, not only those you were invited to. An overdue or invalid deadline does not remove an otherwise active vote from this total.

Active status is matched without regard to letter case in both summaries and their matching lists, including legacy votes with inconsistent status casing. These votes retain the same actions as other active votes.

Both counts respect **Group**, cover every matching vote rather than only the visible page, and ignore search, voting type, status tabs, and pagination. A Foundation summary uses that foundation's selected context; it does not combine descendant projects.

Select **Votes Closing in the Next 7 Days** to switch to **Active** and show only closing-soon votes. Select it again to clear only the shortcut and keep **Active** selected. Select **Active Votes** to clear closing-only mode and show active votes from page one, even if Active was already selected. Search, Group, voting type, and rows per page are preserved. Selecting any status tab clears closing-only mode; **Reset filters** clears it and the table filters and selects **All**. Empty filtered lists retain the controls and Reset action.

While the summary loads, counts show dashes and the cells are disabled. A successful empty scope shows zero. A failed summary shows unavailable counts and **Unable to load vote summary** with **Retry**; the list remains usable, and Retry reloads only the summary.

While a replacement list or its total is loading, pagination is hidden so the previous mode's count is not presented as current. Search, Group, and status controls remain available. Pagination returns once the matching rows and total are available.

Changing context or Group, refreshing the list, or returning after creating/editing a vote reloads the totals. Closing selection also refreshes the summary. Totals and list pages use separate time snapshots and may differ near a deadline; they do not update continuously while idle. Changes may take time to appear in the search index. Votes and existing creation, voting, and result permissions are unchanged.

### Empty lists

When a list has no votes, the message names the situation:

- With only a status tab selected, the message names that status — for example **No active votes**, **No draft votes**, or **No ended votes yet**. On **Active**, select **All** to see votes with other statuses.
- In **Me**, with only **Voted** or **Not Voted** selected, **No votes you've voted on** or **No votes without your vote** appears.
- When a search, Group, voting type, foundation or project filter, or a summary shortcut is also applied, **No votes match your filters** appears instead. It does not mean that no votes exist with the selected status.
- On **All** with no other filters, **No votes yet** appears. In the Project and Foundation lenses, only users who can create votes are offered **Create Vote**; other users are told that votes for the project or foundation will appear there.

Search ignores leading and trailing spaces, so a search of only spaces does not filter the list. **Reset filters** clears every filter and selects **All**.

If **Votes** returns an incomplete list and no returned votes match your view, **Some votes could not be loaded** appears instead of an empty-status or no-match message. Select **Retry** to reload without changing your status tab or filters. Any returned votes that match your view remain usable.

In **Me**, if only part of your response history loads, confirmed submitted ballots stay under **Voted**. Other returned votes have an unknown response until a successful reload confirms it: they stay out of **Not Voted**, and active votes offer **View details** rather than **Vote**.

### Sharing a link to a vote

Select **⋮ → Copy link** on an active or ended vote to copy a direct link to it, which you can paste into an email, a chat or a mailing list. Draft votes have no link.

Opening the link signs you in if needed and opens the vote in **Votes**: you can cast your vote if you're invited and haven't voted yet, and otherwise you see the vote. Project and group managers see the same view they get from the Votes dashboard. People who don't have access to the vote see **Page not found**.

### Your vote

In **Votes**, the **Your vote** column shows your participation rather than a response count. A solid green circle-check means **Voted**; hover over or focus the icon to see its tooltip. A muted dash means **Not voted**. Both indicators have accessible labels and apply to active and ended votes. The separate **Status** column shows whether the vote is active or ended. Project, Foundation, and group vote tables retain their response summaries.

### Votes summary

Two summary cells above the table help you find approaching deadlines and outstanding responses:

- **Votes Closing in the Next 7 Days** counts active votes with a deadline after the current time and within seven days, including votes you have already responded to. **Next** shows the nearest matching deadline.
- **Need Your Vote** counts active votes explicitly awaiting your response, regardless of their deadline. **Earliest deadline** shows the earliest valid deadline among those votes. An overdue vote still marked active can appear here.

Counts describe the returned personal feed within your selected foundation, project, and group, not just the visible page. Search, voting type, status tabs, and summary selection do not change these totals. Dates use your local timezone; the time snapshot refreshes when votes load successfully or you select a summary cell, not continuously while the page is idle.

Select a cell to filter the table and switch to **Active**. Select the same cell again to clear only the summary filter, leaving **Active** selected; select the other cell to switch filters. Search, group, voting type, foundation, project, and rows per page are preserved, and the table returns to its first page. Selecting any tab, including **Active** again, **Voted** or **Not Voted**, clears the summary filter.

If your filters have no matches, the empty list keeps the controls available. **Reset filters** clears the summary and table filters and selects **All**. If a scope change removes the selected group, only that group selection is cleared.

Votes group choices use consistent English alphabetical ordering across browser and server locales.

While loading, the cells show dashes and cannot be selected. A successfully loaded empty feed shows zero. If loading fails, counts are unavailable and **Unable to load your votes** appears instead of the no-invitations message. Select **Retry** to reload without losing your search and group controls.

## Key concepts

- **Vote**: A formal decision with one or more questions and an eligible voter set
- **Eligible Participants**: Who in the vote's group can vote: voting reps only, voting reps and alternates, or all members of the group
- **Vote result**: The tally of responses. Voters see it after the vote closes; managers can see live tallies while it is open

## Project context

Votes are scoped to a specific project or foundation. To manage votes for a different project, use the lens switcher to change your active context. To vote, you don't need to switch: **Me → Votes** lists every vote you are invited to.

## Related sections

- [Committees](../committees/) — committee members are often the eligible voter set for votes
- [Surveys](../surveys/) — for collecting general feedback rather than formal decisions
