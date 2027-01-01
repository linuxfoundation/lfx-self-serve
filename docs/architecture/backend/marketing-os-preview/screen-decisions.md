<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Marketing OS screen decisions in Angular

These numbers follow the 41 choices in the Marketing OS design handbook, `docs/designv3/screens.md` (23 December 2026). **Keep** preserves an existing v3 interaction where available. The other choices use Affect UI as a visual reference and the LFX One [UI kit](../../../../apps/lfx-one/src/app/shared/uikit/README.md) for implementation. BoardUI supplies chart references. Neither library needs to ship in the Angular application.

**Present** identifies an Angular surface. **Partial** names a specific limitation. **Deferred** means there is no matching workflow in this preview. These are source mappings. Storybook uses sample records, and a working story alone cannot establish access, persistence or availability in a deployed project.

Start with the [route table](../../../../apps/lfx-one/src/app/modules/marketing-os/marketing-os.routes.ts), [feature components](../../../../apps/lfx-one/src/app/modules/marketing-os/components) and [Storybook exercise guide](../../../../apps/lfx-one/.storybook/marketing-os/README.md). The historical CMO bot is labeled CMO Agent in the UI.

## Conversations, context and decisions

| ID  | Choice                       | Scope in Angular and what to check                                                                                                                                                |
| --- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | CMO Agent conversation       | **Present.** In Chat → Completed, read the answer before Steps and Details. Only completed steps count.                                                                           |
| 02  | Start a conversation         | **Present.** In Welcome, insert a starter into the composer. Verify that it waits for Send and leaves an existing draft alone.                                                    |
| 03  | Chat beside a brief          | **Keep · Deferred.** Documents open in their own editor. A Details drawer does not implement a split brief editor. Preserve the editor’s unsaved changes guard.                   |
| 04  | History and sources          | **Present.** Open Chat History, then Details on a reply. What it read lists permitted sources for that reply.                                                                     |
| 05  | Brand Manager properties     | **Partial.** Properties offers prompts and Brand Book actions. Prompt insertion must preserve drafts. The single removable skill chip is separate work.                           |
| 06  | Files in the conversation    | **Present.** In Library, distinguish Saved in this chat from reply excerpts. Check file preview and download errors without losing the conversation.                              |
| 07  | CMO Agent to Brand Manager   | **Deferred.** Choosing Brand Manager switches agents. The preview has no dedicated handoff with a private brief, provider, cost cap and receipt.                                  |
| 08  | Ask about this page          | **Partial.** Ask Brand Manager opens Chat from the Brand Book. A docked question beside a plan or book with a page chip is outside this route.                                    |
| 09  | Brand Manager conversation   | **Partial.** Follow the private draft link to Review changes. This does not establish a compliance result against a particular file revision.                                     |
| 10  | Message box and attachments  | **Partial.** The expanding text box preserves Enter, Shift+Enter, Stop and provider disclosure. Private uploads start in [Files](files.md). A composer attachment tray is absent. |
| 11  | Working indicator            | **Present.** In Writing, check the activity label, agent expression and Stop. Do not infer progress from time spent.                                                              |
| 12  | Tool calls and retry         | **Present.** Expand Steps and Details to inspect permitted summaries. Reconnect recovers a conversation without repeating a tool action.                                          |
| 13  | Question above the composer  | **Deferred.** The event picker and approval banner have separate purposes. Neither is a multiple-choice clarification prompt.                                                     |
| 14  | Approval and receipt         | **Keep · Present.** Open an Inbox request, back out of Decline, then confirm once. Inspect the receipt and disabled decisions. Chat receipts last for the workspace session.      |
| 15  | Citations and source details | **Present.** Check source links and plain titles in Details. [Plans](plans.md) keeps private material with the owner and handles an unavailable source in place.                  |
| 16  | Streaming and recovery       | **Present.** In Connection Lost, check partial text and Reconnect. A returned event question requires another explicit send.                                                      |
| 17  | Message actions              | **Present.** Copy a finished reply. In Library, expand an excerpt and try Use in chat and Download .txt. Existing draft text must survive.                                        |
| 18  | Plan steps in chat           | **Deferred.** Recorded tool steps describe completed work. The plan editor owns section review. Chat has no executable plan step list.                                            |
| 19  | Suggested wording            | **Present.** The wording component shows identified edits inline and falls back to before/after blocks for ambiguous matches. Compare against the current approval before review. |
| 20  | Task and output card         | **Partial.** Card Without Tools and Reply Details show content and output names. A named output alone grants no download or task ownership.                                       |
| 21  | Return to a long chat        | **Keep · Present.** In History With Notice, follow a tall reply to the end manually. Check that trailing notices and subsequent updates respect the scroll position.              |
| 22  | Live page beside chat        | **Deferred.** Agent Computer is disabled. This choice grants no browser session or remote control.                                                                                |
| 23  | Figures in a reply           | **Present.** Check keyboard selection, Exact values, missing readings, measured zeros and revoked snapshots. [Event questions](event-questions.md) documents the data boundary.   |
| 24  | Agent directory              | **Partial.** The Chat switcher lists available agents with their marks. It has no separate directory grid or presence indicators.                                                 |
| 25  | Agent profile and skills     | **Keep · Partial.** Admin → Skills manages shared commands. Profiles and per-agent skill assignment are separate from the Properties prompts in 05.                               |
| 26  | Inbox and decisions          | **Present.** Open and Reviewed share the queue. Switching tabs must preserve a pending decision. Verify the loading, failure and empty views separately.                          |

## Editing and administration

| ID  | Choice                   | Scope in Angular and what to check                                                                                                                                                      |
| --- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 27  | Brand Book review        | **Present.** Check Use, Read and permission-dependent Manage in the [Brand Book](brand-book.md). Compare a private draft, then check the stale approval warning.                        |
| 28  | Marketing plan review    | **Present.** In Review Suggestions and Stale Revision, check the revision, selected changes, explicit application and reader restrictions.                                              |
| 29  | Presentation outline     | **Partial.** The [editor](artifacts.md) supports slide navigation, preview and versioned editing. Check the stale save warning above retained text. A thumbnail reorder view is absent. |
| 30  | Website findings         | **Deferred.** This route table has no website audit or developer brief. Brand Book website input is a different task.                                                                   |
| 31  | Model usage              | **Present.** Admin → Model usage shows the time window, calls, tokens, cost and failures. Distinguish stale data from an empty period.                                                  |
| 32  | Model settings           | **Keep · Present.** In [Model settings](model-settings.md), test a provider separately from saving. Protect the key value and preserve failed and stale states.                         |
| 33  | Page editor and comments | **Deferred.** Website editing and reviewer comments require the separate Websites workflow. Document editing grants no site access.                                                     |
| 34  | Private assignments      | **Deferred.** The private task board remains a design example. Campaign milestones and Inbox requests are separate records.                                                             |

## Shared behavior

| ID  | Choice                      | Scope in Angular and what to check                                                                                                                                                                              |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 35  | Back, breadcrumbs and tabs  | **Keep · Present.** Return from a document, switch Brand Book modes and navigate campaign tabs with the keyboard. Preserve project scope, focus and unsaved edits.                                              |
| 36  | Rows, counts and filters    | **Present.** Filter Files and check the count, no matches and reset. Load earlier outputs and more documents without clearing existing rows.                                                                    |
| 37  | Buttons and feedback        | **Present.** Check saving, success and failure in the editors. A failed load has a local retry. A stale save keeps the draft and offers the latest version.                                                     |
| 38  | Fields and choices          | **Present.** Check campaign fields, plan text areas and admin choices for aligned labels, disabled states, focus and validation. Native file picking and the growing composer have distinct keyboard semantics. |
| 39  | Menus, popovers and dialogs | **Present.** Exercise Properties, Details and Discard changes. Verify Escape, safe initial focus and focus restoration to the opener.                                                                           |
| 40  | Loading, empty and offline  | **Present.** Compare Files → Loading, Empty and Retry with Chat → Connection Lost. Keep recovery available with reduced motion.                                                                                 |
| 41  | Action and file icons       | **Present.** Check file and download labels, icon-only accessible names, agent marks and fallback. Preserve navigation and use the host icon set.                                                               |

## Acceptance on a populated build

Use the same cases at 1280 × 960 and 390 × 667. Check unbroken filenames, long plan and document titles, alert text beside its retry action, keyboard focus and reduced motion. A narrow table can scroll inside its container. The page itself should fit. Test a viewer and an editor separately. Verify saved versions, permission changes, conversation reload and authorized chart data in the signed-in workspace before recording those outcomes as accepted.
