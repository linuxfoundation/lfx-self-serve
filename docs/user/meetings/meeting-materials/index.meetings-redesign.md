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

## Find a meeting's materials

Open the meeting from the Meetings list, or open its meeting page, and look at the **Agenda & Materials** tab. It shows:

- **Agenda**: the meeting's agenda. A long agenda is shortened, with a control to show the rest.
- **Materials**: **Primary Materials** (files you can download) and **Supporting Materials** (links you can open). An **Updated** tag appears when something was added or changed in the last 7 days.

On a recurring meeting, each item is labelled **This occurrence** or **All occurrences**, so you can tell which ones belong to the date you're looking at.

## Add materials to an upcoming meeting

Organizers need a **maintainer**, **board-member**, or **executive-director** persona, or **Meeting Coordinator** access for the project.

Materials of an upcoming meeting are part of the meeting itself, so you add them in the meeting window:

1. Open the window in one of these ways:
   - **Create Meeting**, for a new meeting.
   - **Edit Meeting** from the meeting's **⋯** menu.
   - **Edit Materials**, or **Add Materials** when there are none yet, in the meeting's **Agenda & Materials** tab.
2. Go to the **Agenda & resources** section.
3. Under **Documents**, select **browse**, or drop files onto the area. Each file you pick is listed with its size, and you can remove it before you save.
4. Under **Links**, select **Add link**. Enter a **Title** and a full **URL** that starts with `https://`, then select **Add link**.
5. Save the meeting.

On a recurring meeting, materials you add here apply to every date in the series. **Edit Materials** opens the window for the entire series straight away. When you edit a single occurrence, the window doesn't include documents or links.

Materials that were added to a single date earlier keep their **This occurrence** label and stay on that date only.

### Edit the agenda

Select **Edit Agenda**, or **Add Agenda** when there is none yet, in the **Agenda & Materials** tab. The meeting window opens at **Agenda & resources**. For a recurring meeting, you first choose whether to edit **A single occurrence** or **The entire series**, so you can give one date its own agenda. See [Manage Meetings](../manage-meetings/#edit-a-recurring-meeting).

### File limits

- Each file can be up to **100 MB**.
- Supported types are PDF, Word, Excel, and PowerPoint documents, images (JPEG, PNG, GIF, WebP, and SVG), and text files (plain text, Markdown, CSV, and RTF).
- A file name can't start with a dot or contain `..`.

If a file isn't accepted, you'll see a message that says why.

## Manage a past meeting's materials

When a meeting date runs and becomes a past meeting, its materials are put onto that past meeting. From then on, a past meeting's materials are managed separately from the upcoming meeting's, so changes don't affect future dates.

1. Open the past meeting from the **Past** tab.
2. In the **Agenda & Materials** tab, select **Edit Materials**, or **Add Materials** when there are none yet. The **Manage Materials** panel opens.
3. Under **Upload Files**, select **Click to upload files or drag and drop**. Files you pick show under **New Files**, and files already there show under **Existing Files**.
4. Under **Add Links**, enter a link title and URL, then add it. Existing links are listed under **Existing Links**.
5. To remove an existing file or link, mark it for removal. Until you save, you can undo it.
6. Select **Save Changes** to apply everything, or **Cancel** to throw the changes away.

Links are added as soon as you add them, and you'll see **Link added**. Files and removals wait for **Save Changes**.

## Files emailed to a board's mailing list

When a meeting belongs to a governing board whose mailing list receives attachments, the **Agenda & Materials** tab can also show a **From the mailing list** section, below the meeting's own materials. It lists the files and links that were emailed to the board's list, so you don't have to look for them in your inbox. This section is being rolled out gradually, so you may not see it yet.

- **What appears.** A file or link shows on a meeting date if it arrived after the previous meeting started and up to the start of this one. For the first meeting of a series, including a board meeting scheduled on its own, it starts after the board's previous meeting, or looks back 60 days if there isn't one. A meeting held for more than one board counts each board's list from that board's own previous meeting. A file whose name gives a board meeting's date, and no other date, shows on that meeting instead, even if it was emailed later. This doesn't apply to files named as a draft or redline, or first emailed more than 180 days after the date in their name; those go by when they were emailed. Minutes always show on the meeting they name, including minutes sent as a link. For a link to minutes, the date in the file name counts before any date in its folder. A cancelled date doesn't count as a meeting, so what arrived before it shows on the next date that is held. Something emailed more than once shows with the meeting it was first sent for and the one it was most recently sent for. For files already on the list when they were first imported into LFX, only the most recent time they were sent counts.
- **How many.** A meeting date shows at most 25, with files ahead of links and the most recent first in line. The section says when there are more; find the rest on the mailing list.
- **What each row shows.** The file or link, the mailing list it came from, the date it was emailed, and the email's subject and sender. Select the subject to open the original message on Groups.io.
- **Who sees it.** Only people who can see the mailing list. Being invited to the meeting isn't enough: a guest who isn't on the list doesn't see these files, even though they see the meeting's own materials. The mailing list's own permissions decide, not the meeting's.
- **Read-only.** These files stay on the mailing list. Organizers can't add, change, or remove them from the meeting. Removing a file from the mailing list removes it from the meeting too.

## Who can see materials

You need to be **signed in** to see materials, and you need access to the meeting itself. If you aren't signed in, the tab shows **Sign in to view materials**.

For an upcoming meeting:

- **Public meeting with no join restriction:** anyone who is signed in can see its materials.
- **Private or Restricted meeting:** only people invited to the meeting, including people added through a linked group, and organizers can see its materials.
- **Someone who joins a private meeting with only its password link** sees the title and what they need to join. They don't see the agenda, materials, or the date and time, even if they're signed in.

For a past meeting:

- **Public meeting with no join restriction:** anyone who is signed in.
- **Otherwise:** organizers, people who were invited, people who actually attended, and members of a group linked to the meeting.

Only organizers can add, change, or remove materials.

## Related

- [Past Meetings](../past-meetings/): attendance, recording, and summary for a meeting that has run
- [Meetings overview](../): an overview of the Meetings section
- [Schedule a Meeting](../schedule-meeting/): create a meeting and its agenda
- [Manage Meetings](../manage-meetings/): edit, cancel, or delete meetings
- [Join a Meeting](../join-meeting/): how attendees see materials on the meeting page
