---
title: Manage Terms
description: How a Program Admin creates and manages the terms of an LFX Mentorship program.
audience: [all]
product_area: Mentorship
tags: [mentorship, program-admin, terms, schedule, open, closed, application window]
last_generated: 2026-10-26
last_updated: 2026-12-29
intercom_collection: Mentorship
---

A **term** is a dated run of a program. Applications are always made to a term, not to the program as a whole. Only a Program Admin, or someone with **Manage** access on the program's project or foundation, can create or change a term.

![A program’s Terms tab, with each term’s status, application counts and dates](/images/docs/mentorship/manage-terms.png)

## Before you begin

- You must be a Program Admin on the program, or have **Manage** access on its project or foundation.
- A program may have at most **4 open terms** at once.

## Steps

1. Open [app.lfx.dev/mentorship/admin](https://app.lfx.dev/mentorship/admin) and select the program.
2. Go to the **Terms** tab.
3. Select **Create Term**. Give the term a **Name** of up to 50 characters, pick its start and end month and year, and set its **Application Start Date** and **Application End Date**. Any name and months are allowed; many programs follow the usual Spring (March–May), Summer (June–August) and Fall (September–November) schedule.
4. Edit or delete a term from its row. Deleting asks you to confirm, and is only offered while the term has no applications.
5. Close a term from its row once it has no accepted applicants, or re-open a closed term that has not ended yet. Closing declines the term's pending applications (see below).

The tab is paged ten terms at a time.

## Term status

| Status     | What it means                                      |
| ---------- | -------------------------------------------------- |
| **Open**   | The term is live                                   |
| **Closed** | The term is finished and takes no new applications |

**Open does not by itself mean the term is accepting applications.** A term has its own application start and end dates, and the apply page checks those separately. A running term whose application window has ended stays **Open** but turns applicants away, so set the dates to define the window rather than relying on the status.

## Application window

- **Both dates count in full.** Applications open at 00:00 UTC on the start date. They close once the end date is over everywhere, in the last timezone on Earth (UTC−12): at 12:00 UTC the day after the end date. Mentees in any timezone can apply until the end date is over on their own clock.
- **The window can run into the term**, but must close by the last day of the term's end month.
- **A window that runs past the term's start month shows a warning.** While applications are open the program shows as **Accepting** here and as "Accepting Applications" on the public mentorship site, so mentees can still apply to a term that is well under way. The warning appears below the application dates as soon as you pick the dates, including when you edit a saved term, and recommends an **Application End Date** before the term starts. It does not stop you saving.
- **A new term's application dates cannot be in the past.** When you edit a saved term, past dates are allowed, because the term may already be under way.
- **Typical timing.** Programs usually open applications for about four weeks and choose mentees in the two weeks before the term starts.

**Current Mentees** covers open terms; **Past Mentees** covers closed ones.

## Closing a term

Closing is not a quiet way to free a slot. Before you close one:

- **Every pending application is declined automatically.** The confirmation says so: "Closing this term will automatically decline all pending applications. Continue?"
- **A term with accepted applicants cannot be closed at all.** You are told: "This term cannot be closed until all accepted applicants are either graduated or have their mentorship ended without graduating. Please ensure there are zero accepted applicants before closing the term." Graduate them, or end their mentorship without graduating, first.

A closed term that has not yet ended can be re-opened, as long as the program is under its four-open-term limit.

## Troubleshooting

| What you see                                                                                                                       | What it means                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| "We could not load the terms. Try again."                                                                                          | A transient failure reading the term list.                                                                      |
| "Are you sure you want to delete this term?"                                                                                       | Deleting a term is confirmed before it happens.                                                                 |
| You cannot add another open term                                                                                                   | The program already has four. Close one first.                                                                  |
| "This term cannot be closed until all accepted applicants are either graduated or have their mentorship ended without graduating." | The term still has accepted mentees. Graduate them, or end their mentorship without graduating, before closing. |
| "This term should be closed because it has ended. Please close it to prevent new applications."                                    | The term's end date has passed while it is still open.                                                          |

## Related

- [Review Applications and Decide](../review-applications/)
- [Enroll a Program](../enroll-a-program/)
