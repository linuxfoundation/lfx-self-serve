---
title: Past Meetings
description: How to find a past meeting, read its attendance, watch its recording or read its AI summary, and delete them as an organizer in LFX Self Serve.
audience: [all]
product_area: Meetings
tags: [meetings, past meetings, attendance, participants, recording, transcript, ai summary, delete recording]
last_updated: 2026-12-30
intercom_collection: Meetings
---

Once a meeting has run, it moves from the **Upcoming** tab to the **Past** tab. Its details show who attended, and give access to the recording, transcript, and AI summary if the organizer turned them on. The meeting's materials move onto the past meeting too, where they're managed separately. See [Meeting Materials](../meeting-materials/).

## Find a past meeting

1. Sign in to [app.lfx.dev](https://app.lfx.dev) and open **Meetings**.
2. Select the **Past** tab. It shows your meeting history, including meetings organized by other people.
3. Select a meeting to open its details next to the list.

Each row shows the meeting's attendance, such as "6 of 10 attended · 60%", an **Attended** tag if you were there, and **Recording**, **AI Summary**, and **Transcript** buttons when those exist and you can open them. In the Me lens, the **Last meeting** card on the right shows your most recent past meeting the same way.

Organizers who open a past meeting's title in a new tab (Ctrl-click, or Cmd-click on a Mac) reach an older details page for the meeting, with the same attendance, recording, and summary.

## The meeting details

For a past meeting, the details show:

- The date and time, with the meeting's visibility, type, groups, and organizers. For a recurring meeting, use the arrows or the date to move to another date of the series.
- **Attendance**: how many people attended out of those invited, as a share, with the attendees' pictures. When not everyone fits, select **View all** to open the **Participants** tab. A meeting with low attendance shows "This meeting was poorly attended."
- **Reconcile Attendance**, for organizers. It lets them review how people in the Zoom attendance record were matched to LFX users and correct the matches. See [Reconcile Attendance](../reconcile-attendance/).
- **Meeting Tools**: **Recording**, **AI Summary**, and **View Transcript**. A greyed-out button means that item doesn't exist or isn't available to you.
- The **Agenda & Materials** tab, with the agenda and the files and links of that date.
- The **Participants** tab, when you can see who attended.

At the top, **Copy link** sits next to a **⋯** menu, which offers organizers **Duplicate Meeting** and **Delete Meeting**. Deleting removes the whole meeting, every date of a recurring series included. See [Duplicate a meeting](../manage-meetings/#duplicate-a-meeting) and [Delete a meeting](../manage-meetings/#delete-a-meeting).

## Participants

The **Participants** tab lists everyone who was invited or attended, with their role, email, and voting status when the meeting was linked to a group that uses voting.

- **Search participants** filters the list by name or email.
- **Filters** narrows the list by **Attendance** (**Attended** or **Absent**), **Invite** (**Invited** or **Not invited**, for someone who joined without being on the guest list), **Role**, **Group**, and **Voting** (**Voting Reps**, when a linked group uses voting). Applied filters show as chips you can remove.

### Who can see who attended

Organizers can always see the participants. Guests see them only when the organizer turned on **Show attendees to guests**. Anyone else who can open the meeting sees the attendance totals, but not who was there.

## Recording, transcript, and AI summary

The recording, transcript, and AI summary exist only if the organizer turned them on when scheduling the meeting. See [Schedule a Meeting](../schedule-meeting/).

### Who can see them

You need to be **signed in** and able to open the meeting. Two things decide who can use the recording, transcript, and AI summary.

**Who can open the meeting.**

- For a **public meeting with no join restriction**, any signed-in user.
- Otherwise, organizers, people who were invited, people who attended, and members of a group linked to the meeting.

**The organizer's setting.** Organizers choose **Who can access recordings & summaries** when they turn these features on:

- **Meeting Hosts Only**: only organizers and Meeting Hosts.
- **Meeting Guests** (the default): organizers, Meeting Hosts, and guests.
- **Public**: publicly accessible. Think twice before choosing this for a Private or Restricted meeting, because it makes the recording, transcript, and summary available to people outside the meeting.

So a public meeting's recording isn't open to every signed-in user when its setting is **Meeting Hosts Only**.

### Watch the recording

Select **Recording** on the meeting's row, the **Last meeting** card, or in **Meeting Tools**. The **⋯** next to it offers **Copy recording link**.

### Read the transcript

Select **Transcript** on the meeting's row or the **Last meeting** card, or **View Transcript** in its **Meeting Tools**. The **Transcript** window lists who said what, with timestamps.

### AI summary approval

When an organizer turns on the AI meeting summary, they can also select **Requires host approval before sharing with guests**. This is off by default.

- **If approval isn't required**, the summary is available to people with access as soon as it's ready.
- **If approval is required**, the summary stays hidden from everyone except organizers and Meeting Hosts until one of them approves it.

To review a summary:

1. On the meeting's row or the **Last meeting** card, select **Review summary**. You can also open **AI Summary** in the meeting's **Meeting Tools**.
2. Read the summary in the **AI Summary** window. It shows **Awaiting your review** until someone approves it. To change it, select **Edit**, make your changes, and select **Save**.
3. Select **Approve** to share it. The window then shows **Approved**.

Only organizers and Meeting Hosts can edit or approve a summary. Being a Meeting Host doesn't give anyone the other organizer permissions, such as editing or deleting the meeting.

### Delete a recording, transcript, or AI summary

Organizers can delete a past meeting's recording, transcript, or AI summary, for example when a meeting covered something that shouldn't be kept. Each one is deleted on its own, so you can delete the recording and keep the summary.

1. Find the **Recording**, **AI Summary**, or **View Transcript** button in the meeting's **Meeting Tools**. **Recording** and **AI Summary** also appear on the meeting's row and the **Last meeting** card.
2. Select the **⋯** next to it, then **Delete recording**, **Delete AI summary**, or **Delete transcript**. You can also select **Delete** in the summary window, or **Delete transcript** in the transcript window.
3. Confirm in the window that opens.

You can also delete a transcript from the **Transcript** button on the meeting's row or the **Last meeting** card: open it, then select **Delete transcript** in the window. Those two **Transcript** buttons then go away.

Deleting removes it for everyone, and from everywhere else it appears in LFX, such as **Documents**. Afterwards the button stays but is greyed out and crossed out, and hovering over it shows, for example, "Recording deleted by meeting organizer". A deleted AI summary can't be brought back. A recording or transcript can, for 30 days.

Only organizers can delete these. Meeting Hosts and guests don't see the delete option.

### Restore a recording or transcript

Zoom keeps a deleted recording or transcript in its trash for 30 days, so an organizer can bring it back during that time.

1. Find the greyed-out button in the meeting's **Meeting Tools**. A deleted recording also shows on the meeting's row and the **Last meeting** card.
2. Select the **⋯** next to it, then **Restore recording** or **Restore transcript**. On the meeting's row, **Restore recording** is in the **⋯** menu at the end of the row.

The recording or transcript comes back for everyone. It can take a minute to show up again. Restoring one doesn't restore the other. If Zoom no longer has the file because the 30 days have passed or its trash was emptied, you'll see a message saying it can't be restored. A deleted AI summary can't be restored through LFX.

Only organizers see the restore option.

## Related

- [Reconcile Attendance](../reconcile-attendance/): match Zoom attendees to real people
- [Meetings overview](../): an overview of the Meetings section
- [Meeting Materials](../meeting-materials/): manage a past meeting's files and links
- [Join a Meeting](../join-meeting/): the meeting page and its Meeting Tools
- [Schedule a Meeting](../schedule-meeting/): turn on the recording, transcript, and AI summary
