---
title: Review Applications and Decide
description: How a Program Admin accepts, declines, withdraws or graduates an LFX Mentorship application, ends a mentorship without graduating, and walks back a graduation, an ended mentorship, a decline or a withdrawal.
audience: [all]
product_area: Mentorship
tags:
  [
    mentorship,
    program-admin,
    applications,
    mentee-details,
    accept,
    decline,
    graduate,
    end-without-graduating,
    undo-graduation,
    re-open,
    withdraw,
    mentees,
    contact,
  ]
last_generated: 2026-10-26
last_updated: 2026-12-29
intercom_collection: Mentorship
---

The **Current Mentees** tab is where a Program Admin decides on applications for the program's open terms. **Past Mentees** shows the same for closed terms.

![A program’s Current Mentees tab, with status, other applications and actions per mentee](/images/docs/mentorship/review-applications.png)

## Before you begin

- You must be a Program Admin on the program, or have **Manage** access on its project or foundation.
- Open the program from [app.lfx.dev/mentorship/admin](https://app.lfx.dev/mentorship/admin).

## Steps

1. Go to the **Current Mentees** tab.
2. Narrow the list with the **Search** box, the **Filter By Status** filter (**All statuses**, or one status) and the **Filter by Term** filter (**All open terms**, or one term). On **Past Mentees** the term filter offers **All closed terms**.
3. Select **View Tasks** on the row to expand the applicant's prerequisite tasks. Next to a submitted file, the eye icon opens it in a new tab (a DOC or DOCX file downloads instead) and the download icon saves it. Use **Add note**, or the note already on the row, for reviewer notes.

   Select the applicant's name to open [Mentee details](#mentee-details). It works whatever the status of the application or the program, on **Past Mentees** too. The row itself does not open anything.

4. Use the row actions:

   | Action                     | What it does                                                                                                                                            |
   | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | **Accept**                 | Puts the applicant on the term. You must choose an attendance type: **Full time** or **Part time**                                                      |
   | **Decline**                | Turns an application under review down. The mentee is told it was declined                                                                              |
   | **Withdraw**               | Pulls an application under review on the mentee's behalf. You can **Re-open** it later                                                                  |
   | **Graduate**               | Marks an accepted mentee as having completed the term                                                                                                   |
   | **End without graduating** | Ends an accepted mentee's mentorship, with the reason and a note. See [Ending a mentorship without graduating](#ending-a-mentorship-without-graduating) |
   | **Undo graduation**        | Moves a graduated mentee back to **Accepted**. See [Undoing a graduation](#undoing-a-graduation)                                                        |
   | **Undo**                   | Moves a mentee whose mentorship ended without graduating back to **Accepted**. See [Undoing an ended mentorship](#undoing-an-ended-mentorship)          |
   | **Re-open**                | Moves a declined or withdrawn application back to review. See [Re-opening an application](#re-opening-an-application)                                   |
   | **Create task**            | Assigns work. See [Create and Assign Tasks](../manage-tasks/)                                                                                           |
   | **Contact Mentee**         | Opens an email to the mentee in your mail app. Offered at every status, and asks for no confirmation                                                    |

   An accepted mentee has two decisions: **Graduate** or **End without graduating**. Decline and Withdraw are for applications still under review.

5. Confirm in the dialog.

The tab is paged ten mentees at a time, and the search waits briefly after your last keystroke before running.

## Mentee details

Mentee details is the page behind a mentee's name. It shows what you need to review an application without leaving LFX:

- **At the top**: the mentee's name, picture, email address and country of residence, the application's status, the date they applied, the program and the term.
- **Profile**: their **Introduction**, **Skills** and profile links, and two answers that are never shown on the public site: **Areas to Improve** and **Additional Notes**.
- **Reviewer note**: the note on this application, which you can add or edit here. See [Leave a Reviewer Note](../reviewer-notes/).
- **Applications in other programs**: every application the mentee made to another program, newest first, with its status and date. Declined and withdrawn ones are included. Select a program's name to open its public page in a new tab. You never see another program's reviewer notes.

Select **View Tasks** to see the mentee's tasks for this program and open or download the files they submitted. **View Public Page** appears only when the mentee has a page on the public site: accepted and graduated mentees of an approved program.

The link at the top left goes back to the tab you came from. The decisions, such as **Accept** and **Decline**, stay on the **Current Mentees** row.

Only the program's admins and mentors, and people with **Manage** access on its project or foundation, can open the page.

## Applicant status

| Status                 | What it means                               |
| ---------------------- | ------------------------------------------- |
| **Applied**            | Submitted; prerequisites not all finished   |
| **Tasks Completed**    | Prerequisites finished, awaiting a decision |
| **Accepted**           | On the term                                 |
| **Declined**           | Turned down                                 |
| **Withdrawn**          | Pulled by the mentee, or on their behalf    |
| **Graduated**          | Finished the term                           |
| **Dropped out**        | Left or stopped responding                  |
| **Removed**            | Asked to stop due to poor performance       |
| **Withdrawn by admin** | Ended for a reason outside their control    |

## Decline by term

**Decline by Term** declines every pending application in one term at once. Accepted mentees are not affected. You pick the term, then confirm. To bring an application back, **Re-open** it on its own row.

If there is no open term, the dialog says so instead.

## Graduating a mentee

If the mentee still has tasks that are not Submitted or Completed, the confirmation says how many. You can still graduate them.

## Ending a mentorship without graduating

When an accepted mentee will not finish the term, pick **End without graduating** on their row. The dialog asks **Why did the mentee not graduate?**, and the answer sets their status:

| Reason                                              | Status                 | Can apply again | Email to the mentee       |
| --------------------------------------------------- | ---------------------- | --------------- | ------------------------- |
| The mentee left or stopped responding               | **Dropped out**        | No              | None                      |
| We asked the mentee to stop due to poor performance | **Removed**            | No              | None                      |
| A reason outside the mentee's control               | **Withdrawn by admin** | Yes             | The usual withdrawn email |
| The mentee was accepted by mistake                  | **Declined**           | Yes             | The usual decline email   |

The reason you pick is added to the end of the application's reviewer note with the date, the status and your name, and never replaces what is there. You can add an **Additional note** of up to 500 characters; it follows the reason in the same entry. The program's mentors can read that note, so don't include health or family details.

No email is sent for **Dropped out** or **Removed**: contact the mentee yourself if you need to. These statuses are not public: the mentee leaves the program's page and the mentee directory. A mentee marked **Dropped out** or **Removed** cannot apply to another mentorship, as with a graduate. A mentee who is **Withdrawn by admin** or **Declined** can apply again in another term.

## Undoing an ended mentorship

If you ended a mentorship by mistake, pick **Undo** on the mentee's row and confirm. The mentee goes back to **Accepted** with the attendance type they had, and no email is sent. The undo is refused for the same reasons as [undoing a graduation](#undoing-a-graduation).

## When an action is refused

Accept, Graduate, Undo graduation, Undo and Re-open can be refused because of the program, the term or the mentee's other applications. The error message says which: for example, "This application can't be accepted: the mentee is still accepted in another mentorship." A mentee can hold only one accepted mentorship at a time, none of these actions works while the program is hidden, and Accept, Undo graduation, Undo and Re-open need the term to be open.

## Undoing a graduation

If you graduated a mentee by mistake, pick **Undo graduation** on their row and confirm. The mentee goes back to **Accepted** with the attendance type they had, and from there the usual actions apply again: you can graduate them, or end their mentorship without graduating. No email is sent, and the graduation email they already received is not recalled.

A mentee can hold only one accepted mentorship at a time, so the undo is refused if they have since been accepted in another program. It is also refused once the term is no longer open, or while the program is hidden.

## Re-opening an application

If an application was declined or withdrawn by mistake, pick **Re-open** on its row and confirm. The application goes back to review, as **Applied** or **Tasks Completed**, and you can decide on it again. No email is sent.

A re-opened application is checked like a new one: it can't be re-opened while the program is hidden, once the term is closed, or while the mentee already has three applications under review. Its existing tasks stay as they were, and if the program added a prerequisite while it was closed, a task for it is added.

## Messages from mentees

An accepted or graduated mentee can message the program from their mentee overview (see [Contact your mentors or Program Admin](../mentee-overview/#contact-your-mentors-or-program-admin)). When they choose **Program Admin**, every Program Admin on the program gets the email; the mentee sees only "Program Admin", not your name or email address, until you reply. The email is titled "Message from _mentee_ about the _program_ mentorship program" and shows the mentee's name and email address, the program, the term, their application status, their message, and who else it went to, including the other Program Admins and any mentors they chose.

- The email can't be replied to. To answer, email the mentee at the address it shows, or use the **Email _mentee_** button in it. You reply from your own email address, so the mentee sees it once you answer.
- Every Program Admin gets the same message, so use **Also Sent To** to agree who answers.
- The message is not saved in LFX, so keep the email if you need it later.

## Troubleshooting

| What you see                                                                                                                  | What it means                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "This application changed. The list has been refreshed."                                                                      | Someone else decided first. Check the new status before acting again.                                                                                    |
| "This application can't be accepted: the mentee is still accepted in another mentorship."                                     | A mentee can hold only one accepted mentorship at a time, even after its term has ended. See [When an action is refused](#when-an-action-is-refused).    |
| "This application can't be accepted: the term is closed."                                                                     | The term closed while you were looking.                                                                                                                  |
| "…: the program is hidden. Unhide it, then try again."                                                                        | Select **Unhide Program** first; see [Hide or Show a Program](../program-visibility/).                                                                   |
| "Another change is still being saved. Try again in a moment."                                                                 | One decision at a time.                                                                                                                                  |
| "This graduation can't be undone: …"                                                                                          | The message names the reason. See [Undoing a graduation](#undoing-a-graduation).                                                                         |
| "This mentee can't go back to Accepted: …"                                                                                    | The message names the reason. See [Undoing an ended mentorship](#undoing-an-ended-mentorship).                                                           |
| "Choose a reason to continue."                                                                                                | **End without graduating** needs a reason. The additional note is optional.                                                                              |
| "This application can't be re-opened: …"                                                                                      | The message names the reason. See [Re-opening an application](#re-opening-an-application).                                                               |
| A message that lists several reasons, such as "the program is hidden, the term is closed, or …"                               | The action was refused, but the service didn't say which of these applies. Check each one.                                                               |
| "This application can't be re-opened: it changed, or the mentee has applied to this term again. The list has been refreshed." | The mentee has applied to the term again since withdrawing, so their newer application is the one to decide on. Otherwise someone else changed it first. |
| "Choose an attendance type to accept the application."                                                                        | Accept requires **Full time** or **Part time**.                                                                                                          |
| "The change couldn't be saved. Please try again."                                                                             | A transient failure; nothing changed.                                                                                                                    |

## Related

- [Create and Assign Tasks](../manage-tasks/)
- [Leave a Reviewer Note](../reviewer-notes/)
- [Export Mentees](../export-mentees/)
- [Manage Terms](../manage-terms/)
