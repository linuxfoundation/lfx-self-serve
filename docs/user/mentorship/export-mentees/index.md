---
title: Export Mentees
description: How a Program Admin downloads an LFX Mentorship program's mentees as a CSV.
audience: [all]
product_area: Mentorship
tags: [mentorship, program-admin, export, csv, download, mentees, files]
last_generated: 2026-10-26
last_updated: 2026-12-29
intercom_collection: Mentorship
---

These steps apply to Program Admins and to people with **Manage** access on the program's project or foundation.

**Download by Status** produces a CSV (comma-separated values) file of one tab's applications — open terms on **Current Mentees**, closed terms on **Past Mentees** — for one status or for all of them.

## Before you begin

You must be a Program Admin on the program, or have **Manage** access on its project or foundation.

## Steps

1. Open the program from [app.lfx.dev/mentorship/admin](https://app.lfx.dev/mentorship/admin).
2. Go to **Current Mentees** or **Past Mentees**.
3. Open **Download by Status**.
4. Pick a status, or **All**.

## What the file contains

One row per application, with these columns in this order:

| Column          |
| --------------- |
| Name            |
| Email           |
| Status          |
| Term            |
| Tasks Submitted |
| Applied On      |
| Updated On      |

After these comes one column for each prerequisite task that at least one mentee in the file uploaded a file for, named after the task — for example **Resume** or **Cover Letter**. Each cell holds a link to that mentee's file, or is empty when they uploaded nothing.

The file is named after the tab and the status you picked — for example `current-mentees-accepted.csv` or `past-mentees-all.csv`.

The file contains personal data. Handle and share it accordingly.

## Opening a file link

The links let you and the program's mentors review applicants together, for example in a shared spreadsheet. A link opens the file only for a Program Admin or an approved mentor of the program, or someone with **Manage** access on its project or foundation: the same people who can use **View** and **Download** on the program page. It carries no password or key, so sharing the spreadsheet does not share the files.

1. Select a link. If you are not signed in to LFX, sign in when asked.
2. A PDF or text file opens in the browser tab, the same as **View** on the program page. If your browser is set to download PDFs, the page stays open; select **Download** to save the file under its own name. Any other file, such as a Word document, is downloaded instead; select **Download again** if you need another copy.

Reloading the tab that shows the file does not work. Select the link in the spreadsheet again instead.

A link always opens the mentee's current file for that task, so it keeps working when they replace the file. If they remove it, the link stops working; download the mentee list again for up-to-date links.

**Filtering or searching the table does not narrow the export.** The download takes only the tab you are on and the status you pick in the download menu — a term filter or a search term you typed into the table is not sent. If a download comes back incomplete, narrow it by export status; there is no way to export a single term.

## Troubleshooting

| What you see                                       | What it means                                                                                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Nothing to download"                              | No mentees on this tab have that status.                                                                                                                                              |
| "Download incomplete"                              | The program has more mentees than one download can include; the file holds only the first batch. Narrow by export status and download again.                                          |
| "You don't have access to this program's mentees." | You are no longer a Program Admin on it and don't have **Manage** access on its project or foundation.                                                                                |
| "The download failed. Please try again."           | A transient failure.                                                                                                                                                                  |
| "You don't have access to this file"               | The account you signed in with is not a Program Admin or approved mentor of the program and has no **Manage** access on its project or foundation. Sign in with the right LF account. |
| "This file is no longer available"                 | The mentee removed the file, or the task was deleted. Download the mentee list again for up-to-date links.                                                                            |
| "Your session has expired"                         | Your LFX sign-in ended while the page was open. Select **Sign in again**; you come back to the same file.                                                                             |
| "Some file links are missing"                      | A term has more tasks than one download can read, so some file link cells are empty. Those files are still on the program page.                                                       |

## Related

- [Review Applications and Decide](../review-applications/)
- [Your Programs (Program Admin)](../admin-programs/)
