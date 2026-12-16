---
title: Your Programs (Program Admin)
description: How a Program Admin finds the LFX Mentorship programs they administer and opens one to manage it.
audience: [all]
product_area: Mentorship
tags: [mentorship, program-admin, programs, status, admin, logo, public-page]
last_generated: 2026-10-26
last_updated: 2026-12-16
intercom_collection: Mentorship
---

The Admin area lists every mentorship program you administer, whatever state it is in.

## Before you begin

- Sign in at [app.lfx.dev](https://app.lfx.dev).
- You must be a Program Admin on at least one program. If you administer none, the list is empty and you can enroll one.
- Program Admins can't add other Program Admins in LFX Self Serve. The **Mentors** tab on a program invites mentors only.

## Steps

1. Open [app.lfx.dev/mentorship/admin](https://app.lfx.dev/mentorship/admin).
2. Narrow the list with the **Search** box and the **Filter By Status** filter (**All statuses**, or one status).
3. Select a program card to open its detail page, with its **Current Mentees**, **Past Mentees**, **Mentors** and **Terms** tabs. A program in **Pending Review** shows only **Terms**.
4. To offer a new program, select **Enroll a Program**. See [Enroll a Program](../enroll-a-program/).

The list shows twelve programs at a time. Select **Load more** to see the next twelve.

## Add a missing logo

A program in **Pending Review**, **Accepting**, **In Progress**, **Upcoming** or **Completed** that has no logo shows a **Logo missing** hint on its card, with an **Add logo** button.

1. Select **Add logo** on the card.
2. Pick a JPG or PNG file, 420 × 420 px, 2 MB or smaller.

You see **Logo added.** and the list reloads.

## Program page header

Under the program's name and status, the header shows the date the program was **Created** and the **Program admin** who submitted it, with their email. Only Program Admins can open this page, so mentees and mentors can't see the Program admin's contact details in LFX Self Serve.

### Accept mentor requests

Below that, the **Accept mentor requests** switch chooses whether mentors can ask to join the program. It is off by default, for new programs and for every program enrolled before the setting existed. Flipping it saves at once, and you see **Mentor requests turned on.** or **Mentor requests turned off.**

Mentors can ask to join only while the switch is on, the program is approved and visible, and it has a term that has not ended. Requests therefore stop by themselves after the last term ends, and start again when you add the next term. While the switch is on but requests are closed for one of those reasons, the header says **Mentors can't ask to join yet: the program must be approved and visible, with a term that has not ended.**

The switch does not affect invitations: you can always invite mentors from the **Mentors** tab. Requests already waiting stay on the **Mentors** tab, and you can still approve or decline them after you turn the switch off. You can also set it in the program's form, on the **Program Setup** step.

## Program page actions

The top of a program's detail page has these actions:

| Action               | What it does                                                                                                                                                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **View Public Page** | Opens the program's page on [mentorship.linuxfoundation.org](https://mentorship.linuxfoundation.org) in a new tab. It shows only on an approved program (**Accepting**, **In Progress**, **Upcoming** or **Completed**); a program in **Pending Review**, **Rejected** or **Hidden** has no public page to open |
| **Edit Program**     | Opens the program's form with its saved answers. Changes are saved when you select **Update**, and do not change the program's review status                                                                                                                                                                    |
| **Hide Program**     | In the **⋯** menu on an approved program: **Accepting**, **In Progress**, **Upcoming** or **Completed**. See [Hide or Show a Program](../program-visibility/)                                                                                                                                                   |
| **Unhide Program**   | In the **⋯** menu on a **Hidden** program. See [Hide or Show a Program](../program-visibility/)                                                                                                                                                                                                                 |

The **⋯** menu sits next to **Edit Program**. A program in **Pending Review** or **Rejected** has no **⋯** menu.

## Program status

An approved program takes its status from its terms. When more than one fits, the first one in this table applies: a program with one term taking applications and another already running is **Accepting**.

| Status             | What it means                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Accepting**      | Approved, and a term is taking applications today                                                                                                    |
| **In Progress**    | Approved, and a term is running now (between its start and end time)                                                                                 |
| **Upcoming**       | Approved, and a term's applications have not opened yet, or it has no terms yet                                                                      |
| **In Progress**    | Approved, with an open term that fits none of the rows above: its applications have closed but it has not started, or it has ended but is not closed |
| **Pending Review** | Submitted and awaiting Linux Foundation review                                                                                                       |
| **Completed**      | Every one of its terms is closed                                                                                                                     |
| **Rejected**       | Not approved during review                                                                                                                           |
| **Hidden**         | Removed from public listings                                                                                                                         |

## Troubleshooting

| What you see                                               | What it means                                                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| "No access to this program"                                | You are not a Program Admin on this program, so you can't manage it.               |
| "We could not load this program. Try again."               | A transient failure reading the program.                                           |
| "You don't have permission to change this program's logo." | Your account can't change this program. Ask another Program Admin to add the logo. |

## Related

- [Enroll a Program](../enroll-a-program/)
- [Review Applications and Decide](../review-applications/)
- [Manage Terms](../manage-terms/)
- [Manage a Program's Mentors](../manage-mentors/)
- [Hide or Show a Program](../program-visibility/)
