---
title: Meeting Materials
description: How to add, organize, and find files and links for a meeting in LFX Self Serve.
audience: [all]
product_area: Meetings
tags: [meetings, materials, files, links, documents, attachments, agenda]
last_updated: 2026-12-31
intercom_collection: Meetings
---

Meeting materials are the files and links attached to a meeting, such as slides, a design doc, or a repository. Organizers add them so attendees can prepare, and so there is a record of what was shared. Files appear as **Primary Materials** and links as **Supporting Materials**.

Only people who can open the meeting can see its materials. See [Who can see materials](#who-can-see-materials).

## Add materials while you create or edit a meeting

Organizers need a **maintainer**, **board-member**, or **executive-director** persona, or **Meeting Coordinator** access for the project.

1. Open the meeting editor with **Create Meeting**, or **Edit** on a meeting card.
2. Go to the **Agenda & resources** section.
3. Under **Documents**, select **Click to upload files or drag and drop**, or drop files onto the area. Each file you pick is listed with its size, and you can remove it with the **×** before you save.
4. Under **Links**, select **Add link**. Enter a **Title** and a full URL that starts with `https://`, then select **Add link**.
5. Save the meeting.

When you edit only one occurrence of a recurring meeting, this section doesn't include documents or links. To change them, edit the entire series, or use [the Manage Materials panel](#manage-materials-on-an-existing-meeting).

## Manage materials on an existing meeting

You can change a meeting's materials from where you see them, without opening the editor. Select:

- **Edit materials** on the meeting's card in the Meetings list
- **Manage** on the **Meeting Materials** panel of the meeting's join page
- **Manage** on the **Resources** panel of a past meeting's details page

Each opens the **Manage Materials** panel, with these parts:

- **Applies to** (recurring meetings only): whether the files and links you add apply to one occurrence or the whole series. See [Recurring meetings](#recurring-meetings).
- **Upload Files**: lists **New Files** you've picked and **Existing Files** already on the meeting.
- **Add Links**: enter a **Link title** and a URL, then add it. Existing links are listed under **Existing Links**.

### What saves when

- **Links** are added as soon as you add them. You'll see a "Link Added" message.
- **Files**, **removals**, and **scope changes** wait for you. Files you've picked show under **New Files**, and anything you change on an existing item shows as **Unsaved**. Select **Save Changes** to apply everything, or **Cancel** to throw the changes away.
- To remove an existing file or link, mark it for removal. Until you save, you can undo it.

### File limits

- Each file can be up to **100 MB**.
- Supported types are PDF, Word, Excel, and PowerPoint documents, images (JPEG, PNG, GIF, WebP, and SVG), and text files (plain text, Markdown, CSV, and RTF).
- You can't pick the same file name twice in one session, and a file name can't start with a dot or contain `..`.

If a file isn't accepted, you'll see a **File Upload Error** that says why.

## Add materials to a single occurrence

For a recurring meeting, you can add materials to just one date, for example slides that only apply to that session.

1. Open the occurrence you want, either from its card in the Meetings list or from the meeting's join page (use the occurrence navigation to pick the date).
2. Select **Edit materials** on the card, or **Manage** on the **Meeting Materials** panel.
3. Under **Applies to**, choose **This occurrence**. The panel shows the date it will apply to.
4. Upload files or add links, then select **Save Changes**.

The materials appear only on that date's card and page. The meeting editor can't do this: when you edit a single occurrence there, documents and links aren't included. Use **Edit materials** or **Manage** instead.

## Recurring meetings

On a recurring meeting, materials apply to **one occurrence** or to **all occurrences**:

- Under **Applies to**, choose **This occurrence** or **All occurrences** (every date in the series) before you add files or links. New materials default to the current occurrence when the picker is available; choose **All occurrences** explicitly to apply them series-wide.
- Each existing item shows a **This occurrence** or **All occurrences** label. Use **Limit to this occurrence** or **Apply to all occurrences** to change it, then **Save Changes**.
- Materials for one occurrence appear only on that date's card and page, and only registrants of that date are notified of them. Materials for all occurrences appear on every date.
- You can limit materials only to an upcoming occurrence that hasn't been cancelled. If an occurrence is rescheduled, its materials move with it.

## Find a meeting's materials

- **On the meeting card.** The **Materials** area lists the files and links, with a count. On a recurring meeting, they are grouped under **This occurrence** and **All occurrences**.
- **On the join page.** The **Meeting Materials** panel lists **Primary Materials** (files you can download) and **Supporting Materials** (links). An **Updated** tag appears when something was added or changed in the last 7 days.
- **On a past meeting.** The **Resources** panel on the meeting's details page lists its files and links. Organizers always see this panel, so they can add to it. Everyone else sees it only when it has something in it.

## Files emailed to a board's mailing list

When a meeting belongs to a governing board whose mailing list receives attachments, the meeting can also show a **From the mailing list** section, below its own materials. It lists the files and links that were emailed to the board's list, so you don't have to look for them in your inbox. This section is being rolled out gradually, so you may not see it yet.

- **What appears.** A file or link shows on a meeting date if it arrived after the previous meeting started and up to the start of this one. For the first meeting of a series, including a board meeting scheduled on its own, it starts after the board's previous meeting, or looks back 60 days if there isn't one. A meeting held for more than one board counts each board's list from that board's own previous meeting. A file whose name gives a board meeting's date, and no other date, shows on that meeting instead, even if it was emailed later. This doesn't apply to files named as a draft or redline, or first emailed more than 180 days after the date in their name; those go by when they were emailed. Minutes always show on the meeting they name, including minutes sent as a link. For a link to minutes, the date in the file name counts before any date in its folder. A cancelled date doesn't count as a meeting, so what arrived before it shows on the next date that is held. Something emailed more than once shows with the meeting it was first sent for and the one it was most recently sent for. For files already on the list when they were first imported into LFX, only the most recent time they were sent counts.
- **How many.** A meeting date shows at most 25, with files ahead of links and the most recent first in line. The section says when there are more; find the rest on the mailing list.
- **What each row shows.** The file or link, the mailing list it came from, the date it was emailed, and the email's subject and sender. Select the subject to open the original message on Groups.io.
- **Where you see it.** On a meeting's details drawer and on a past meeting's details page, for governing boards only.
- **Who sees it.** Only people who can see the mailing list. Being invited to the meeting isn't enough: a guest who isn't on the list doesn't see these files, even though they see the meeting's own materials. The mailing list's own permissions decide, not the meeting's.
- **Read-only.** These files stay on the mailing list. Organizers can't add, change, or remove them from the meeting's **Manage Materials** panel. Removing a file from the mailing list removes it from the meeting too.

## After the meeting runs

When a meeting runs and becomes a past meeting, its materials are put onto the past meeting. From then on, a past meeting's materials are managed separately from the upcoming meeting's. You can add, remove, or change them on the past meeting's **Resources** panel, using **Manage**, without affecting the upcoming meeting.

## Who can see materials

You need to be **signed in** to see materials, and you need access to the meeting itself. Being signed in alone isn't enough for a private meeting.

For an upcoming meeting:

- **Public meeting with no join restriction:** anyone who is signed in can see its materials.
- **Private or Restricted meeting:** only people invited to the meeting, including people added through a linked group, and organizers can see its materials.
- **Someone who joins a private meeting with only its password link** sees the title and what they need to join. They don't see the agenda, materials, or the date and time, even if they're signed in.

For a past meeting:

- **Public meeting with no join restriction:** anyone who is signed in.
- **Otherwise:** organizers, people who were invited, people who actually attended, and members of a group linked to the meeting.

Only organizers can add, change, or remove materials.

## Related

- [Past Meetings](../past-meetings/) — attendance, recording, and summary for a meeting that has run
- [Meetings overview](../) — an overview of the Meetings section
- [Schedule a Meeting](../schedule-meeting/) — create a meeting and its agenda
- [Manage Meetings](../manage-meetings/) — edit, cancel, or delete meetings
- [Join a Meeting](../join-meeting/) — how attendees see materials on the join page
