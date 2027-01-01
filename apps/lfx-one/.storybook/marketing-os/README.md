<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Marketing OS in Angular Storybook

Run `yarn storybook` from the repository root and open **Marketing OS**. Use the individual story canvas to run interactions. To build the static catalog, run `yarn build-storybook`.

These examples import the native Angular pages directly. The Storybook project registers these feature examples separately from the shared UI kit. Keep feature code in the Marketing OS module. Production components must never import a story.

## What to exercise

Compare Files with and without private upload access. In Artifacts, check Library, Partial Failure, View Only, Edit Slide and Stale Document. In Chat, open Details in Card Without Tools. Inspect a single-period breakdown as both a horizontal chart and a sortable table. These examples use synthetic data. A real event briefing requires an authorized event in the current project, the CMO Agent and a gateway that returns confirmed dated observations.

In **Plans**, compare Catalog, Shared Revision and Review Suggestions. Only the owner sees editing controls and private materials. Stale Revision keeps the refused edit available to copy. Loading, Empty and Unavailable use separate states. The examples do not change a project or request a model response.

In **Brand Book**, compare Approved Reader with Manage. Readers can request access. Managers can preview the reader experience. Inspect the pillars in Messaging Framework and the palette in Visual Identity. Edit Identity takes a change to the comparison step. Private Draft opens the review drawer, and Outdated Draft explains why the author must reconcile changes first. Website Source stops at the filled address and provider disclosure. It never reads a site or sends text to a model.

In **Admin**, compare Overview with Marketing Admin to see how technical settings depend on access. Last Administrator opens a locked role. Roles Unavailable keeps the people list visible and disables invitations. Email saves settings in the canvas without sending a message.

In **Connections**, compare Personal and Admin. A connection based on LFX permissions has no disconnect control. Connect Calendar moves an example app to the connected list. Retry starts with a failed read and recovers in memory, as it does in Brand Book.

| Group | Try                                                                                                                       | Expected                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Agent | Select Compact, Welcome, Working, Waiting, Done, Brand Manager or Fallback. Vary the size in Controls.                    | The small mark fits next to the name. Check the larger expression with normal and reduced motion.                                                             |
| Chat  | In Welcome, press Tab in the composer. Try Escape with an empty composer on a fresh canvas.                               | A suggestion is editable before sending. Escape dismisses the suggestion. Computer remains disabled.                                                          |
| Chat  | Compare Brand Manager, Writing, Waiting for Approval and Connection Lost. Try Stop and Reconnect in the relevant stories. | The correct identity, action and activity are visible. Reconnect shows a local completed sample.                                                              |
| Chat  | Open Properties With Draft.                                                                                               | The draft survives. The wording action cannot replace it.                                                                                                     |
| Chat  | Compare Completed with Reply Details.                                                                                     | Two completed steps, one file source, a document name and a card. The refused fetch is absent. Details docks on wide screens and opens in a drawer on phones. |
| Chat  | Open Library, Card Without Tools and Reuse Card.                                                                          | Finished replies can be expanded. A document name has no download link. A card with no tool calls can populate an unsent draft and return keyboard focus.     |
| Inbox | Compare Loading, Empty and Retry. Try Again recovers the sample queue.                                                    | Loading stays pending until you switch stories. The empty state and failure are distinct.                                                                     |
| Inbox | Open Requests, then Decline Confirmation. Use Back or enter a reason and confirm. Visit Reviewed.                         | Back leaves the sample request open. A decision moves it to the session receipts.                                                                             |

Check at desktop and short phone widths. Keep the long title, filename and unrendered Markdown input in the fixtures so wrapping and formatting regressions remain visible.

## Boundaries

Each canvas uses synthetic data and fresh in-memory providers. The app shell, account access, service calls, delivery, persisted history and cross-page navigation are outside these examples. Send starts a sample response. Copy and Download use the browser's normal clipboard and local file functions. Reload to discard sample state.

The Marketing OS routes in this branch do not include a standalone Websites audit or editor, a dedicated email editor or a one-pager editor. Website Source belongs to Brand Book and Email is an admin settings page. Use Artifacts for the document and slide editing flows that are available here.

Run the Storybook TypeScript project with `yarn tsc --noEmit -p .storybook/tsconfig.stories.json` from `apps/lfx-one`. A static build checks compilation and discovery. Run the play functions in a browser to check draft protection, output handling and the review drawer.

## Figures in Chat

Use normal motion and reduced motion at desktop and phone widths. On the latest reply, the plot reveals over 620 ms. The number, chart scale, measured zeros and missing observations stay fixed. Move the mouse, tap a week, then use the arrow keys. Selection updates immediately while the highlight settles over 250 ms. Opening Exact values fades the table in over 300 ms.

Check the steps and Library in Chat, the artifact list and preview, My Day, Playbooks and campaign tabs, Files and Inbox. Newly inserted content settles over 400 ms. Check the same behavior in Brand Book and Plans in the combined app. Keyboard focus must remain visible and a status message must be readable immediately. With reduced motion, the new effects should be absent. No exit effect may retain removed content.

Use Registration Goal, Weekly Trend, Compare Weeks and Registration Channels for the four summit examples (MOS-107 through MOS-110). Explore Weeks and Sort Channels check keyboard selection, exact values and sorting. Partial Figures includes a measured zero and a missing week. No Figures, Loading Figures, Failed Figures and Revoked Figures cover nonnumeric states.

The service already returns a dated cumulative count in a successful `read_initiative_event` result when a checkpoint exists. Only that count and the event goal belong on the meter. The other examples exercise the proposed AG-UI `CUSTOM` event named `lfx.chat-data` with an assistant `messageId` and a validated snapshot in `value`. On replay the corresponding assistant message carries the snapshot in `figure`. The gateway must authorize the saved result for each read and send a replacement with status `revoked` when access ends. The weekly and channel examples have no live feed. Never reconstruct them from chat text or cumulative counts.
