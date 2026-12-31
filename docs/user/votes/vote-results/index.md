---
title: Vote Results
description: How to see live and final results, abstentions, ranked questions, comments, and voters for a vote in LFX Self Serve.
audience: [all]
product_area: Votes
tags: [votes, results, abstain, comments, ranked, condorcet, meek-stv, seats, tallies, voters, majority, quorum]
last_updated: 2026-12-22
intercom_collection: Votes
---

This article explains the vote's page, which shows how a vote is going and how it turned out. What you see depends on whether you manage the vote or are invited to vote on it.

## Open a vote's page

- On the **Votes** dashboard, select **View** on an active vote you manage, or **Results** on an ended vote. Selecting the vote's name does the same.
- In the **Me** lens list, select an ended vote. On an active vote, **Vote** and **Review** open the ballot drawer on the list instead. In the redesigned layout, **Change vote** does too.
- A shared link to a vote (`/votes/:id`) opens its page. If you are invited and still have a ballot to cast, the cast drawer opens on top of it.

The page header shows the vote's title, status and whether ballots are named or pseudo-anonymous. Select **Votes** at the top to go back to the list.

Managers and invited voters also see a **Vote details** card beside the tab content (below it on narrow screens). It lists:

- **Created**, when the vote was created.
- **Group**, the group the vote belongs to.
- **Voting method**, for example **Plurality vote**.
- **Quorum** and **Winning threshold**, on a Majority vote. A threshold reads, for example, **50% or more**, and a rule that isn't set reads **No quorum** or **No threshold (most votes wins)**.
- **Seats to fill**, on a Meek STV vote, for example **3 seats**. It is hidden when the vote has no stored seat count, as with some votes created in PCC.
- **Close date**, when the vote closes or closed. Hover or focus it to see the full time zone name; screen readers announce the full time zone too.
- **Time remaining**, on an active vote, for example **Closes in 4 days**.
- **Ended early**, on a vote that was closed before its deadline, with the early-close date.
- **Voters**, how many voters were invited, when that number is known.
- **Vote questions**, how many questions voters answer on the ballot.
- **Comments**, which reads **Active** when the vote collects written comments, and **Comment prompts**, how many comment questions it asks. **Comments** reflects whether comments are turned on, not whether the vote is still open, so it still reads **Active** after the vote closes. Both rows are hidden when the vote has no comment questions.

Web links in the vote's description are blue and underlined, including plain-text addresses starting with `http://` or `https://`. Selecting one opens it in a new tab, leaving the vote's page open. Supported HTML formatting and links are preserved; descriptions mixing unsupported placeholders and HTML use the [literal fallback](../create-vote/#description-formatting). The same applies in the ballot drawer and on a personalized ballot link; your current ballot choices stay in place. Email and phone links keep their usual behavior.

If a vote closed early, **Closed** in **Vote details** uses the recorded early-close time rather than the scheduled deadline, and an **Ended early** row gives the early-close date. If no early-close time is recorded, **Close date** uses the scheduled deadline. That notice does not mean every invited voter responded; use the participation figures to check how many did.

The vote's description keeps its paragraphs, line breaks, and lists, the same as in the cast drawer.

## If you manage the vote

The page opens on the **Overview** tab and has these tabs:

- **Overview** shows the vote's description, a results card with recent comments. For a vote with one question (not ranked), the card shows a bar for each option with its vote count and percentage. The bars follow the order of the options on the ballot, not the vote counts, and keep that order as figures refresh. For a ranked vote or a vote with several questions, it shows a short summary line per question instead. While voting is open, and until final results load after the vote ends, a ranked question's line reads **Most first choices:** followed by the option most voters ranked first. Once a ranked vote (Condorcet IRV, Instant Runoff or Meek STV) has ended and its final results load, a vote with one question shows an outcome banner instead: a trophy, the word **Winner** (**Elected** for Meek STV) and the winning options in large text, with a short note on how the result was decided, for example **Preferred over every other option in head-to-head comparisons.** On a Meek STV vote with a stored seat count, the note names it: **Elected to fill 3 seats using Meek STV proportional counting.** A tie reads **Tied** and a result without a winner reads **No winner**; both use neutral gray, never the green winner styling. Below the banner, up to three rows show how the other options placed, and a note such as **+2 more options on the Results tab** counts any the card leaves out. A ranked vote with several questions shows one compact line per question instead, with the names and a **Winner**, **Elected**, **Tied** or **No winner** tag. Each compact Meek STV outcome also shows **Filling 3 seats** when the vote has a stored seat count. A one-question Meek STV vote with **No winner** shows the same configured seat count without implying anyone was elected. On a plurality vote, the other layouts include an **Abstain** row with a bar, after the options, when abstaining is allowed or anyone abstained. Under a ranked outcome, abstentions are one line of text instead, such as **4 abstentions · 8%**. On a named vote, managers can select the abstention count to see who abstained. On a Majority vote, the bars show each option's share of the votes cast for an option, each bar has a line at the winning threshold when one is set, and the **Abstain** row or line shows only the count, such as **4 abstentions**, with no bar or percentage. While a manager views an active vote in a visible browser tab, results refresh about every five seconds after each request finishes; returning to the tab refreshes them immediately. Once the vote closes and its results are successfully refreshed, the winning option is marked **Winner**, or tied options are marked **Tied**. A Majority vote marks them only when the option met its rules; see [Majority results](#majority-results). Select **View full results** to open the Results tab. When recent comments appear under **What voters are saying**, a single comment question appears once below the heading and above the comments. With multiple comment questions, each previewed comment shows the question it answers. On a named vote, you can open a voter's ballot by selecting the commenter's name or the comment row outside its text. The comment text stays selectable for copying.
- **Results** shows each question's tallies. The **Overview** tab's status tag reads **Voting in progress** while the vote is active and **Final results**, in green with a check mark, after a successful results refresh following closure. At full participation on a vote that is still active, **Final results** stays gray without a check mark because ballots can still change. While that final read is pending, the tag reads **Totals pending**. For each non-ranked question, every option shows its count and share of the votes, listed in ballot order rather than by vote count. On a Majority vote, that share counts only the votes cast for an option, the same base as the winning threshold. A vote with several questions lists each question separately as **Q1**, **Q2**, and so on. **Abstain**, when the vote allowed abstaining or anyone abstained, comes after the options and shows how many people abstained. Abstentions count as ballots cast but not in any option's tally.
- **Comments** appears when the vote has comment questions. With a single comment question, its heading, comment count, and comments appear directly—there is no accordion. With two or more questions, each has a collapsible panel showing its full question text and comment count. Panels start collapsed so you can see every question immediately. Select a question's header to show or hide its comments. Panels open independently. An expanded panel lists all comments returned by the results service, without page controls. Up to 200 comments are returned per question; if there are more, a notice tells you how many are displayed out of the total. Your panel choices stay in place when switching tabs or refreshing results within the same vote, and reset when you open another vote. On a named vote, managers also see who wrote each comment and when, with **View ballot** links. The tab shows a count of the comments once results load. On a pseudo-anonymous vote the count stays hidden until comments are released after the vote closes.
- **Voters** appears for active and ended votes, and lists each invited voter with their status. On a named vote it also shows their choices, in the columns **Voter**, **Choice**, **Role** and **Submitted**, and you can open a voter's ballot. On a pseudo-anonymous vote it shows only who has responded, never how anyone voted. The tab shows a count of the invited voters.

A tab shows no count when there is nothing to count.

To send a reminder from the vote's page, use **Send reminder** in the page header. On an open Majority vote that hasn't reached its quorum, the quorum card also has a **Send reminder** button that opens the same dialog. There is no separate reminder button in the **Voters** tab.

The header shows the ballot privacy badge (for example, **Named ballot**); hover over it or focus it with the keyboard to read who can see what. The **Vote details** card lists when the vote was created and whether comments are enabled.

Summary cards below the tab strip show participation:

- **Responded** shows how many invited people have responded, with a progress bar that shows abstentions as a separate segment. While results are held, the bar shows overall participation without an abstention breakdown. Select the card to open the **Voters** tab.
- **Comments** shows how many written comments voters have left. This is a different count from **Responded**, because not every voter writes a comment. Select the card to open the **Comments** tab.
- **Not voted yet** shows how many people haven't voted. Its **View voters** button opens the **Voters** tab. Once everyone has voted it says **Everyone has voted**. If there are no eligible voters, it says **No eligible voters**. On an ended vote, the card is called **Did not vote**. The card itself does not send reminders; use **Send reminder** in the page header or, on an open Majority vote below its quorum, on the quorum card.

Active-vote refreshes also check the vote's current status, so a vote ended elsewhere is marked closed without reloading the page. Final-result labels wait for a successful, non-held results refresh after closure. After closure, managers' visible tabs continue reading results while totals are held or a temporary connection or server failure prevents the final read. These reads stop once final results arrive or after 12 completed attempts; temporary failures use a longer retry delay. Returning to the tab does not reset that limit. If results are still unavailable, reload the page to try again.

During background recovery, a temporary connection or server failure keeps the last successful figures visible with **Results may be out of date. Reconnecting automatically.** The notice clears after a successful refresh. After closure, retained figures stay provisional: they have no **Winner** or **Tied** labels, and the status reads **Totals pending** until final results are successfully refreshed. A held response hides totals, abstentions and comments, including any previous figures. If access is denied, results have never loaded successfully, or the final-read retry limit is reached with an error, no old figures are shown.

The buttons at the top right depend on the vote's status:

- **Send reminder** on active votes. See [Send a reminder](../manage-votes/#send-a-reminder).
- **Send ballots now** on active votes. It emails each member who hasn't voted a personal ballot link that doesn't need a login. LFX asks you to confirm how many members will receive it, and the button stays disabled for a couple of minutes afterwards so voters aren't emailed twice. On the vote page a **Ballots sent** message confirms how many members were emailed. When everyone has already voted, the button is disabled and says **Everyone has voted**. If LFX can't load the list of members who haven't voted, it says so and you can try again.
- **Present** and **Copy slide** on active and ended votes. See [Present, Extend, Clone, and Send a Summary](../present-extend-clone/).
- **Cast vote**, if you are also invited and haven't voted yet.

### Majority results

A Majority vote judges its result against the quorum and winning threshold set when it was created. LFX applies the same rules as PCC.

- **Quorum** is met when the share of eligible voters who took part, counting votes and abstentions, reaches the quorum. A vote with no quorum always meets it.
- **Winning threshold** is met when the leading option's share of the votes cast for an option reaches the threshold. Abstentions are left out of this share, and the option bars use the same base, so an option's bar always shows the share quoted in its verdict. Abstentions appear as a separate **Abstain** row with only the count. With no threshold, the option with the most votes wins.

The **Results** tab starts with a one-line note on how the vote is decided, using the vote's own quorum and threshold, for example **A Majority vote counts if at least 50% of eligible voters take part, and the leading option wins if it has 50% or more of the votes cast for an option; equal leaders meeting the threshold tie.** Without a quorum it says **There is no minimum turnout**, and without a threshold it says **the option with the most votes wins**.

Below that note on the **Results** tab, and at the top of the results card on the **Overview** tab, a card shows both rules and the turnout:

- While the vote is open, it says **Quorum reached so far** or **Quorum not reached yet**, with the turnout and the quorum. No option is marked **Winner** or **Tied**, and no verdict is shown, even when everyone has voted.
  - While quorum is not reached yet, a line says how many more voters are needed, for example **4 more voters needed to reach quorum**. It disappears once quorum is reached.
  - Each question gets a line showing the leading option's share of the votes cast for an option against the threshold, for example **Approve leads with 62% of votes cast for an option (needs 50% or more)**, or **(most votes wins)** when there is no threshold. A vote with several questions starts each line with **Q1:**, **Q2:** and so on. Options sharing the lead read, for example, **Approve and Reject are tied at 40% of votes cast for an option (needs 50% or more)**. A question gets no line until someone votes for an option. These lines never name a winner. If rounding makes a share look as though it has reached the threshold when the exact share is still below it, the rule adds **not met yet**, for example **A leads with 67% of votes cast for an option (needs 67% or more, not met yet)** for 2 of 3 option votes.
  - When quorum is not reached yet and the vote closes today or tomorrow, the card turns amber with a warning icon, and the voters-needed line ends with **· Closes today** or **· Closes tomorrow**.
  - Managers also see a **Send reminder** button on the card while quorum is not reached yet. It opens the same reminder dialog as **Send reminder** in the page header.
  - Screen readers announce when the quorum status, or the number of voters needed, changes as the page refreshes.
- After the vote ends and its final results load, it says **Quorum met** or **Quorum not met**. When quorum is not met, it adds **The vote didn't reach quorum, so no option wins.** This card is the one place a missed quorum is explained; each question then reads only **Quorum not met**.

When the vote has a winning threshold, each option bar has a dark line at the threshold, and a note under the options reads, for example, **Winning threshold: 50% or more**. Bar widths use the unrounded share, while percentage labels and verdict shares are rounded to whole numbers. Near the line, use the verdict to confirm whether the threshold was met: the result uses exact vote counts, and a tiny gap may not be visible on screen. For example, 149 of 200 option votes displays as 75% but does not meet a 75% threshold. A vote with no threshold shows no line and no note.

Below each question's options, the verdict reads, for example:

- **Approve won with 4 votes · 67% of votes cast for an option (needs 50% or more)**. The option is marked **Winner**. With no threshold, the end reads **(most votes wins)**.
- **Approve and Reject tied with 3 votes each · 50% of votes cast for an option (needs 50% or more)**. Both options are marked **Tied**.
- **No winner** followed by a short reason: **Quorum not met**, how close the leading option came, such as **Approve led with 48%, below the 50% threshold**, both (**Quorum not met · Approve led with 48%, below the 50% threshold**), or **No votes were cast for an option**. If the leader's share rounds up to the threshold without reaching it, it reads **led with just under 50%**. No option is marked **Winner**.

The **Overview** tab follows the same verdict. Once a one-question vote has ended and its final results load, a banner above the bars shows **Winner**, **Tied** or **No winner**, as ranked votes do: the winning or tied options, or the short reason there is no winner, with a short detail line such as **4 votes · 67% of votes cast for an option (needs 50% or more)** under a winner or tie. A vote with several questions shows one line per question with the names or the short reason and a **Winner**, **Tied** or **No winner** tag. This holds even when no one voted: the Overview shows the **No winner** verdict rather than **No votes were submitted.** On a secret-ballot vote, the quorum card on both tabs still shows the turnout while results are held, because turnout is not secret. While the vote is open below its quorum, it also shows the voters needed, the near-deadline warning and **Send reminder**. It shows no leader lines and no verdict until results are released. A Majority vote created before LFX could store its rules shows **No quorum** and **No threshold (most votes wins)**, so the option with the most votes wins.

### Ranked questions

Some votes rank their options instead of counting one choice. On an Instant Runoff or Meek STV vote, every option is listed by name, and the Results tab explains the voting method at the top. On a Meek STV vote, each question also says how many seats are being filled, for example **Filling 3 seats**, while voting is open and after it ends. It is hidden when the vote has no stored seat count.

Under **Rank distribution**, every option on the ballot is listed in ballot order, so the list doesn't reshuffle as figures refresh. A note explains that this is how voters ranked the options, not the final result. Each option shows how many voters ranked it and how many placed it at each rank (**Rank 1**, **Rank 2**, and so on, through the last rank), with its share of the ballots that ranked that option. A rank nobody gave an option shows 0. If no one has ranked an option yet, it says **No rankings recorded yet.**

Select **View exact rank counts** below the bars to expand a table of options by rank (**1st**, **2nd**, and so on), with the number of voters who ranked each option at each position. On a narrow screen, scroll the table sideways; the option names stay in view.

The outcome is hidden while voting is open. Until it can be shown, each ranked question starts with a status note instead:

- **Voting in progress** while the vote is open: final results will be available once voting has ended.
- **Finalizing results** after voting has ended, until the final totals are confirmed.
- **Not open yet** for a vote that hasn't opened.

If the final results load without any rankings for a question, its note says **Final results** and **Voting has ended. No rankings were recorded for this question.** The exact-count table stays available with zeros; no winner or standings are invented.

After the vote ends and its final results load, the status note is replaced by the outcome:

- A banner names the winner, says the options are tied, or says **No winner could be determined.** Instant runoff explains that the winner had a majority of continuing ballots in the final round. Meek STV names the options elected using proportional counting, with the number of seats when it is known: **Candidate A and Candidate B were elected to fill 2 seats using Meek STV proportional counting.**
- **Standings** list every option in finishing order (**1st**, **2nd**, and so on). The winner is marked **Winner**, or **Tied** when several share first place. Instant-runoff standings show the round each option was knocked out (**Eliminated in round 2**). Meek STV standings show **Elected in round 3**, or **Not elected**.
- On an Instant Runoff vote, **Round-by-round count** follows the standings. It shows how the instant runoff unfolded:
  - A table has one row per option, in standings order, and one column per counting round. Each cell shows the option's votes in that round and its share of that round's continuing ballots.
  - An option is marked **Eliminated** in the round it was knocked out. Later rounds show a dash, because it is no longer in the race.
  - The last column is labelled **Final round** and marks the **Winner**, or every option that tied as **Tied**.
  - Rows under the options show each round's **Continuing ballots**, **Exhausted ballots** (ballots with no remaining choices, counted as a running total) and **Majority needed** to win.
  - Definitions below the table explain the totals: **Continuing ballots** are ballots still counted for an option in that round and the basis for its percentages. **Exhausted ballots** are a running total of ballots with no ranked options remaining, not abstentions. **Majority needed** means more than half of continuing ballots; it is not a participation quorum.
  - **How each round was decided** shows a separate card for each counting round, in order. Each card says who was eliminated with how many votes, and, when transfer details are available, where their ballots moved: how many went to each remaining option, and how many were exhausted. If the voting service omits those details, the card says **Transfer details were not provided.** rather than assuming the ballots were exhausted. The final card follows the service's declared winner or tie, or says that no winner could be determined.
  - When options tied for the fewest votes, the round card says how the tie was settled: by comparing lower-ranked preferences, or picked at random by the voting service. A random choice can differ between reads of the same results.
  - On a narrow screen, scroll the table sideways. Keyboard users can Tab to it and use the arrow keys. The option names stay in view.
- On a Meek STV vote, **Round-by-round count** also follows the standings. It shows how the seats were filled:
  - A table has one row per option, in standings order, and one column per counting round. Each cell shows the option's votes in that round. Meek STV moves parts of votes, so counts can have up to two decimal places, such as **3.33**.
  - An option that reaches the quota and wins a seat is marked **Elected** in that round. In later rounds it is marked **Previously elected**, because it keeps its seat. When the count ends with seats still open, the remaining options take them without reaching the quota; those winners are marked **Elected** in the final round. An option is marked **Eliminated** in the round it was knocked out; later rounds show a dash. If a count is missing, its known election or elimination status still appears alongside any count supplied with that event, or a dash when no count was provided.
  - The last column is labelled **Final round**.
  - Rows under the options show each round's **Total votes**, **Exhausted votes** (votes on ballots with no remaining choices, counted as a running total) and **Quota**, the vote threshold for qualifying for a seat in that round.
  - Definitions below the table explain the totals: **Total votes** are the votes held by the options in that round, rounded down to a whole number. **Exhausted votes** are a running total of votes with no ranked options left to receive them, not abstentions. The **Quota** is the votes held by the options, before rounding down, divided by one more than the number of seats.
  - **How each round was decided** shows a separate card for each counting round, in order. When options are elected after reaching the quota, the card names them and shows their votes and surplus (the votes above the quota). If the option with the fewest votes was eliminated, the card names that option. If the round shows a tie-break for the remaining seats instead, the card names the options that reached the quota but were eliminated in that tie-break. It also says where votes moved at the start of that round: the surplus of the options elected in the round before, and the votes of the option eliminated in the round before, with how much went to each option. The final card also names any options elected to the remaining seats when the count ended, without reaching the quota. A round where nobody was elected or eliminated says **No option reached the quota or was eliminated in this round.**
  - On a narrow screen, scroll the table sideways. Keyboard users can Tab to it and use the arrow keys. The option names stay in view.
- The per-rank breakdown follows under **Rank distribution**.

Managers, invited voters who can see the final results, and the **Present** view all show the outcome, including the round-by-round count. It never appears while the vote is open or before its final results load.

### Condorcet IRV results

A Condorcet IRV vote shows its own results for each question. The winner comes from the voting service; it is not simply the candidate with the most first choices.

- **Final result** puts the outcome first. A prominent card names the winning option and explains whether it beat every other option head-to-head or won through instant-runoff elimination. The method appears as a **Condorcet IRV** or **Instant-runoff fallback** badge. A tie names the tied options and says no single winner could be determined. If no winner could be determined, it says so.
- **Final standings** lists every option in order, with the winner marked **Winner** and tied winners marked **Tied**. When head-to-head wins decided the result, each option shows how many head-to-head matchups it won. When instant-runoff elimination decided it, remaining non-winning options follow the winner in final-round vote-count order, with equal counts ordered by their head-to-head comparison. Eliminated options follow, showing the round they were eliminated in, latest first. When instant-runoff elimination ran but no winner could be determined, the remaining options all share first place.
- **Round-by-round count** follows the final standings when the vote fell back to instant-runoff elimination. It works the same way as the [ranked questions round view](#ranked-questions): each option's votes per round, **Eliminated**, **Final round**, **Winner** or **Tied**, the **Continuing ballots**, **Exhausted ballots** and **Majority needed** rows with definitions, and **How each round was decided** cards explaining where eliminated ballots moved. A Condorcet winner has no rounds, so this section doesn't appear.
- **Head-to-head results** compares every pair of options. Read across a row: the first number counts voters preferring that row's option, and the second counts voters preferring the column's option. Text, icons and shading distinguish wins, losses and ties. A closed Condorcet winner also has a short list of its available matchups above the table. On a narrow screen, scroll the table sideways; keyboard users can Tab to a table and use the arrow keys to scroll it, including the exact-rank-count and ballot-ranking tables when expanded; the option names stay in view, with long names wrapping inside their column.
- **How voters ranked each option** shows a stacked preference bar and the exact count for each rank (**1st**, **2nd**, and so on). Each bar is based on ballots that ranked that option, not all invited voters or responses; ballots omitting the option and abstentions are excluded. These distributions are not the final result, and the option with the most first choices need not win. Select **View exact rank counts** to open the accompanying table. Its counts are not links to individual ballots.
- **Ballot breakdown** comes last and starts collapsed when ranking orders are available. Select **View ballot rankings** to see the five most common orders and how many ballots used each. If there are more than five orders, select **Show all rankings** to see the full list, or **Show 5 most common** to return to the preview. Omitted preferences are marked **Not ranked**. Only managers of a named vote see this breakdown. On a pseudo-anonymous vote, or for voters, it says **Ballot-by-ballot rankings aren't available for this vote.** Managers of a named vote can still view individual ballots on the **Voters** tab.

Before a draft opens, the card says **Not open yet** and **Voting has not opened yet. Results will be available once voting begins.** While the vote is active, it says **Voting in progress** and **The vote is currently in progress. Final results will be available once voting has ended.** After voting ends, until the final totals load, it says **Finalizing results** and **Voting has ended. The final outcome will appear once the final totals are confirmed.** None of these states declares a winner or shows final standings. The head-to-head results, preference distributions and available ballot breakdown show the counts so far. While a manager views the Results tab in a visible browser tab, named ballot rankings refresh independently about every five seconds after each read finishes, even at 100% participation or when revised rankings leave participation unchanged. Reads do not overlap, and hidden tabs, leaving Results, or losing access cancel them. Returning to Results reads again.

After voting ends and final totals arrive, **Ballot rankings are being confirmed.** appears during a 12-attempt refresh window. Successful reads do not end the window early, because ballot data can arrive later than totals. Returning to a hidden browser tab does not reset the limit. If ballot counts or ranks still differ at the end, **Ballot rankings may be out of date. They do not match the final totals.** appears. Leave and reopen Results or reload to try again.

Temporary connection or server failures retry with increasing delays, up to 30 seconds. Previously loaded rankings for the same eligible vote remain visible, including after switching away from Results and returning, with **Ballot rankings may be out of date. The latest refresh failed.** Success clears that failure notice. If ballots have never loaded, the unavailable note appears instead. Access errors stop automatic retries.

### Pseudo-anonymous votes

Totals, abstentions and comments stay hidden until the vote closes, and the page says **Totals appear when voting closes**. On a Meek STV vote with a stored seat count, the Results and Overview notices still show **Filling 3 seats**. That is the configured seat count, not a voting total; rankings and results remain hidden. Once it closes, it may say **Totals are being finalized** until the results are ready. Managers' visible tabs retry within the limit described above; reload the page if totals do not appear. You can still follow who has responded on the **Voters** tab. Comments appear without names for everyone.

## If you are invited to vote

Voters see only their own response while the vote is open. Totals and comments appear after it closes.

| Your situation                    | What the page shows                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| You haven't voted, vote is active | **Results available after voting closes**, a note that you haven't responded yet, and a **Cast vote** button.                                                                                                                                                                                                                                               |
| You voted, vote is active         | **Your vote has been recorded** (or **Your responses to N questions have been recorded**) and your recorded ballot. This page has no ballot-changing controls. To check whether you can edit your own ballot, go to **Me → Votes → Review** (or **Change vote** in the redesigned layout). If **Update Vote** is available, select it after making changes. |
| The vote has closed               | The final results for each question, abstentions, and comments without names. On a named vote, a note says **Your vote is included in these results.** If no one voted, it says **No votes were submitted.**                                                                                                                                                |
| You aren't on the voter list      | **You're not a voter on this vote**. Only invited voters can cast a ballot, and results are shared with voters after the vote closes.                                                                                                                                                                                                                       |
| You were removed from the vote    | **You don't have access to this vote**.                                                                                                                                                                                                                                                                                                                     |

If the final results don't load, the page says **Couldn't load results. Try reloading this page.**

## Related

- [Manage Votes](../manage-votes/)
- [Present, Extend, Clone, and Send a Summary](../present-extend-clone/)
- [Votes FAQ](../faq/)
