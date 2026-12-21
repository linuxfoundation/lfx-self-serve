---
title: Manage Meetings
description: How to edit, cancel, duplicate, and delete project meetings in LFX Self Serve.
audience: [all]
product_area: Meetings
tags: [meetings, manage, edit, cancel, delete, duplicate, recurring, occurrence]
last_updated: 2026-12-21
intercom_collection: Meetings
---

This article applies to users with **maintainer**, **board-member**, or **executive-director** personas, or anyone granted **Meeting Coordinator** access for the project. Use this guide to update, cancel, duplicate, or delete meetings that already exist. To create one, see [Schedule a Meeting](../schedule-meeting/).

## Find the meeting

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select **Meetings** from the left navigation, in your **Project** or **Foundation** lens, or in your personal **Me** lens, which lists meetings across your projects.
3. Find the meeting on the **Upcoming** tab.

The actions are in a **⋯** menu, in three places: on the meeting's row in the list, at the top of the meeting's details, and at the top of the meeting page. On a meeting you organize, the menu offers:

- **Edit Meeting**
- **Copy Meeting Link**, in the row's menu. At the top of the meeting's details and the meeting page, it's the **Copy link** button next to the **⋯**.
- **Duplicate Meeting**
- **Message guests** and **Resend Invites**. See [Manage Participants](../manage-participants/#message-your-guests).
- **Cancel Occurrence**, on a date of a recurring meeting
- **Delete Meeting**

On a past meeting's row, the **⋯** menu offers **Copy Meeting Link** and, for organizers, **Duplicate Meeting** and **Delete Meeting**. If its recording was deleted, organizers also see **Restore recording**. See [Past Meetings](../past-meetings/). At the top of its details, **Copy link** is the button next to the **⋯** menu, which holds **Duplicate Meeting** and **Delete Meeting**. A meeting that has run can't be edited, only copied into a new one or deleted.

Deleting from a past date deletes the whole meeting it belongs to. For a recurring meeting, that is the entire series, every upcoming date included. To stop a single upcoming date instead, open that date from the **Upcoming** tab and choose **Cancel Occurrence**.

## Edit a meeting

Choose **Edit Meeting** from the **⋯** menu. The **Edit meeting** window opens with the same sections you used to create it: **Details & Access**, **Date & schedule**, **Platform & features**, **Invite guests**, and **Agenda & resources**. Select a section in the list on the left to jump to it. See [Schedule a Meeting](../schedule-meeting/) for what each section does.

- **Save changes** stays disabled until you change something.
- You can only edit upcoming meetings. A meeting that has already run is a past meeting. See [Past Meetings](../past-meetings/).
- Zoom deletes meetings that are not started for 12 months, so a date change can be refused if it is too far past the meeting's last start (or its creation, if it never started). The message includes the date the limit counts from. Choose an earlier date and save again.
- If you see "You don't have permission to edit this meeting," ask an organizer to grant you access. The meeting is still there, but your access to change it isn't.
- If someone else changed the meeting while you were editing it, a notice asks you to **Reload** to see the latest version. Your edits are lost, so make them again after reloading.

### Edit a recurring meeting

For a meeting that's part of a series, **Edit Meeting** first asks "This is a recurring meeting. What would you like to edit?" Choose one and select **Continue**:

- **A single occurrence**: change one date only. Pick the date from the **Occurrence** list, which opens on the one you selected.
- **The entire series**: edit the title, schedule, guests, and settings for every upcoming occurrence.

A note at the top of the window says which one you're editing: **Editing a single occurrence** or **Editing the entire series**.

**When you edit a single occurrence**, you can change its title, date, start time, duration, and agenda. Times are read in the series' own timezone. Changes there never affect the rest of the series.

- **Guests** invited to every occurrence show **Series guest** and can't be removed there. Anyone you add is invited to that occurrence only, and you can remove them again. See [Manage Participants](../manage-participants/).
- **Documents and links** aren't part of a single-occurrence edit. They belong to the whole series. See [Meeting Materials](../meeting-materials/).
- **Everything else**, including the recurrence pattern and features, belongs to the whole series. Each section notes which settings it leaves out.
- To switch, select **Edit the entire series** in the note. Switching discards the changes you made to the occurrence.

**When you edit the entire series**, the note says "Changes apply to every upcoming occurrence."

If any occurrence in the series was moved to a different date with a single-occurrence edit, editing the whole series lists those occurrences with their original and current dates. Review the list before you save: saving the series may reset any of them to their default time if that date no longer fits the updated schedule.

## Cancel one occurrence

Choose **Cancel Occurrence** from the **⋯** menu on the date you want to cancel. In the meeting's details, use the date arrows first to show the date you want. You can also select **Cancel occurrence** at the bottom of the **Edit meeting** window while you edit a single occurrence.

The **Cancel Occurrence** window shows the meeting and date. You can add an optional **Reason (optional)**, which is included in the cancellation email sent to guests. Select **Cancel Occurrence** to confirm. This cancels that date for every guest, not just for you, notifies guests, and can't be undone. The rest of the series continues.

To stop attending one date yourself, answer **No** to it instead. See [Join a Meeting](../join-meeting/#respond-to-an-invitation-rsvp).

## Delete a meeting

Choose **Delete Meeting** from the **⋯** menu. The **Delete meeting** window shows the meeting and, for a one-time meeting, how many guests it has. Add an optional **Reason (optional)** for the cancellation email, then select **Delete Meeting**.

While you edit a one-time meeting, you can also select **Delete meeting** at the bottom of the **Edit meeting** window. It asks **Delete meeting?** with the meeting's details: select **Delete meeting** to confirm, or **Keep meeting** to go back.

- **A one-time meeting** is permanently deleted.
- **A recurring meeting** is deleted with every meeting in the series. To remove only one date, use [Cancel Occurrence](#cancel-one-occurrence).

Deleting removes the meeting for every guest and can't be undone.

## Duplicate a meeting

Choose **Duplicate Meeting** from the **⋯** menu of an upcoming or past meeting. This opens the **Duplicate meeting** window, prefilled with the original's title, type, description, agenda, duration, timezone, platform features, visibility and join restriction, recurrence, and invited guests and groups.

Nothing is created yet. Review the prefilled sections, set a new date and time, and select **Duplicate meeting** to create the new meeting. Recordings, summaries, and attendance from the original meeting are never copied, only its settings and guest list.

If the original meeting's guest list can't be loaded, the window still opens so you can duplicate it, with a notice and an empty guest list. Add guests before saving.

## Share the meeting link

Each meeting has its own page at `/meetings/{meeting-id}`. To copy its link, use **Copy Meeting Link** in the **⋯** menu of a row, or **Copy link** at the top of the meeting's details or meeting page. Then share it with attendees. For a **Private** meeting, the copied link carries the meeting's password. A link copied from a past date opens that date. See [Join a Meeting](../join-meeting/) for what attendees see.

## Subscribe to a calendar feed

There's no button to download a single meeting as an ICS file. To keep a project's or foundation's meetings in your calendar app, select **Subscribe** on the Meetings page in your Foundation or Project lens. See [Meetings Dashboard and Filters](../dashboard/#subscribe-to-a-calendar).

## Related

- [Meetings Dashboard and Filters](../dashboard/): find meetings, filter the list, and subscribe to a calendar
- [Schedule a Meeting](../schedule-meeting/): create a new meeting and choose its settings
- [Manage Participants](../manage-participants/): invite guests, add groups, message guests, and remove people
- [Meeting Materials](../meeting-materials/): add and organize files and links
- [Host Controls and the Host Key](../host-controls/): find the Zoom host key and make a guest a meeting host
- [Past Meetings](../past-meetings/): attendance, recording, and summary after a meeting runs
- [Join a Meeting](../join-meeting/): how attendees use the meeting page
