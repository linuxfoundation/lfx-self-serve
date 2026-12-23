---
title: Schedule a Meeting
description: How to create a project meeting in LFX Self Serve and choose its settings.
audience: [all]
product_area: Meetings
tags: [meetings, schedule, create, recurring, zoom, recording, ai summary, agenda]
last_updated: 2026-12-20
intercom_collection: Meetings
---

This article applies to users with **maintainer**, **board-member**, or **executive-director** personas, or anyone granted **Meeting Coordinator** access for the project. Use it to create a new meeting. Meetings run on Zoom.

## Start a new meeting

1. Sign in to [app.lfx.dev](https://app.lfx.dev) and select **Meetings** from the left navigation.
2. Select **Create Meeting** at the top of the page.
   - In a **Project** or **Foundation** lens, the **Create meeting** window opens straight away, for that project. The button only appears if you can create meetings there.
   - In your personal **Me** lens, a window asks where the meeting belongs. Search for or pick the project, foundation, or group, then select **Create meeting**. The **Create meeting** window opens for your choice.

## The Create meeting window

The window has five sections, listed on the left: **Details & Access**, **Date & schedule**, **Platform & features**, **Invite guests**, and **Agenda & resources**. **Details & Access** and **Date & schedule** are required. Use **Next** and **Back** to move between sections. A section with missing required fields is marked in the list. On a wide screen, a **Preview** on the right shows the meeting as you build it. **Create meeting** appears on the last section, and **Cancel** closes the window.

### Details & Access

- **Title** (required).
- **Meeting type** (required): Technical, Maintainers, Board, Marketing, Legal, or Other. Maintainers can choose Technical, Maintainers, or Other.
- **Visibility** (required):
  - **Public**: listed on the public project calendar and discoverable in the app.
  - **Private**: hidden from the public calendar. Only guests with the meeting link can find it.
- **Join restriction** (required):
  - **Anyone with the link**: anyone who has the meeting link can join.
  - **Invited guests only**: only invited guests can join. This makes the meeting **Restricted**.
- **Meeting organizer**: defaults to the meeting's creator. You can search for someone else.

A new meeting starts with nothing chosen for **Visibility** or **Join restriction**. You have to pick one option in each before you can select **Next** or save. Choosing the **Board** type picks **Private** and **Invited guests only** for you. Switching away from Board clears both again, so you choose them for the new type. You can change either setting yourself at any time.

### Date & schedule

- **Start date** and **Start time** (required). The time must be in the future and no more than 360 days ahead. Zoom deletes meetings that are not started for 12 months, so a new meeting can't be scheduled further out than that.
- **Duration** (required): 15 min, 30 min, 45 min, 1 hour, 90 min, 2 hours, or **Custom** from 5 to 600 minutes.
- **Timezone** (required).
- **Early join**: how long before the start time guests can join: 10 min (the default), 15 min, 30 min, or 1 hour. This is useful for informal networking before the official start.

#### Repeat a meeting

To make the meeting recurring, turn on **Recurring meeting** ("This meeting repeats on a schedule"), then choose a **Cadence**. Pick a start date first, because the options are based on it.

- **Daily**
- **Weekly on** the day of your start date
- **Every weekday**
- **Monthly on** the first, second, third, fourth, or last day of the week matching your start date, such as "Monthly on the 2nd Tuesday"
- **Custom**: repeat every N days, weeks, or months. For weekly meetings, choose specific days of the week. For monthly meetings, choose either a fixed day of the month or a pattern like "the second Tuesday". The series ends **Never**, **On date**, or **After number of occurrences**.

If the start date and the cadence pattern don't match, for example a "Monthly on the 2nd Tuesday" series whose start date falls on a 1st Tuesday, you'll see a warning and can't save until you fix one or the other. This can happen on a meeting created or last edited elsewhere.

### Platform & features

- **Platform**: Zoom.
- **Enable recording**: record the meeting for people who can't attend live.
- **AI meeting summary**: generate key takeaways and action items. When this is on, you can also select **Requires host approval before sharing with guests**, so a summary stays hidden until an organizer or Meeting Host approves it. See [Past Meetings](../past-meetings/).
- **Generate transcripts**: create searchable text transcripts. This needs recording to be on.
- **YouTube auto-upload**: publish recordings to your project's YouTube channel. This needs recording to be on. The meeting date is added to the video's title when it uploads, so the title can be at most 87 characters. If it's longer, you'll see "Meeting title too long for YouTube" with **Go back to Details & Access to shorten the title**.
- **Send reminder email to participants**: email everyone a reminder before the meeting starts. Set how long before the start it goes out, from 2 to 24 hours (plus 0 to 59 minutes). It defaults to 24 hours.

When recording or the AI summary is on, **Who can access recordings & summaries** appears. Choose **Meeting Hosts Only** (organizers and Meeting Hosts), **Meeting Guests** (the default, which adds guests), or **Public** (publicly accessible). Think twice before choosing **Public** for a Private or Restricted meeting. See [Past Meetings](../past-meetings/).

### Invite guests

Search for people to add, select **Add manually** to enter someone's details, or select **Add group** to invite a project group. The list below shows who is invited, on **People** and **Groups** tabs. For all the options, including **Show attendees to guests**, see [Manage Participants](../manage-participants/).

### Agenda & resources

- **Agenda**: write one yourself, or select **Help me write** to open the **AI agenda generator**. Describe the goal of the meeting and generate a draft. Review and edit it before saving, since it's a starting point, not a final agenda. **Templates** offers pre-built agendas for your meeting type.
- **Documents** and **Links**: attach files and links for attendees. See [Meeting Materials](../meeting-materials/).

## Create the meeting

On the last section, select **Create meeting**. You'll see **Meeting created**, and the meeting appears on the **Upcoming** tab of the Meetings page. Invited participants see it in their meetings list.

If you close the window after entering something, you're asked to confirm: select **Discard** to close it, or **Keep editing** to go back.

## After you create a meeting

- Share the meeting link. See [Manage Meetings](../manage-meetings/#share-the-meeting-link).
- Find the host key when the meeting opens. See [Host Controls and the Host Key](../host-controls/).
- Change the agenda or materials before the meeting. See [Meeting Materials](../meeting-materials/).

## Related

- [Meetings overview](../): an overview of the Meetings section
- [Manage Meetings](../manage-meetings/): edit, cancel, or delete meetings
- [Manage Participants](../manage-participants/): invite guests and add groups
- [Meeting Materials](../meeting-materials/): add files and links
- [Host Controls and the Host Key](../host-controls/): claim host in Zoom
