---
title: Meetings Dashboard and Filters
description: How to find meetings, filter the list, answer pending RSVPs, and subscribe to a project's meeting calendar in LFX Self Serve.
audience: [all]
product_area: Meetings
tags: [meetings, dashboard, filters, rsvp, calendar, subscribe, upcoming, past]
last_updated: 2026-12-30
intercom_collection: Meetings
---

The **Meetings** page lists the meetings you're invited to, organize, or follow. This article explains what's on it, how to filter it, and how to add a project's meetings to your calendar.

## Open the dashboard

Select **Meetings** from the left navigation. What you see depends on your lens:

- **Me lens** (your personal view): meetings you're invited to or organizing, across all your projects. **Create Meeting** asks which project the meeting is for. See [Schedule a Meeting](../schedule-meeting/). If no upcoming meetings are listed, you'll see "No upcoming meetings: Meetings from your committees and projects will appear here."
- **Foundation or Project lens**: the foundation's or project's meetings, together with the meetings of its sub-projects. You only see the sub-project meetings you have access to. **Create Meeting** appears if you can create meetings for this project. If none are scheduled, you'll see "No meetings yet: Schedule a meeting to get started."
- **Company lens**: a meeting analytics view for the company. It has no **Create Meeting** button.

The Me, Foundation, and Project lenses share the same list, scoped differently.

## Upcoming and Past

Two tabs control when the meeting happens. **Upcoming** is selected by default. **Past** shows your meeting history, including meetings organized by other people. Each tab shows how many meetings it holds. To open a past meeting, see [Past Meetings](../past-meetings/).

Meetings are grouped under a heading for each day. More meetings load as you scroll down. A date that has just ended moves to **Past**, and keeps its **Join** button until the join window closes.

The page address keeps only the tab: a link to the **Past** tab opens on **Past**. Your search and filters aren't kept in the address, and they aren't remembered the next time you open the page.

## The right column

On a wide screen, a column on the right shows highlights next to the list.

### Me lens: Next meeting and Last meeting

- **Next meeting** shows your next upcoming meeting, with **Join Meeting**. Before the join window opens, it says "You may only join the meeting up to N minutes before the start time." Once the meeting starts, it says "The meeting is in progress." When several meetings start at the same time, use the arrows next to the heading, such as **1 of 3**, to step between them. If you have nothing scheduled, the card says "Your calendar is clear."
- **Last meeting** shows your most recent past meeting, with its attendance and, when they exist, **Recording**, **AI Summary**, and **Transcript** buttons. See [Past Meetings](../past-meetings/).

Each card has a **⋯** menu with the same actions as the meeting's row. On a medium-width screen, the two cards sit above the list instead. They aren't shown on a phone.

### Foundation or Project lens: calendar

- A **mini calendar** marks the days that have meetings. Hover over a day to see its meetings, and select a day to show that day's meetings in the list. Selecting a day clears your search and filters. Use the arrows to change the month.
- **Expand** opens a full **Calendar** with **Month** and **Week** views, **Today**, and arrows to move between months or weeks. Select a meeting in the calendar to open its details.
- **Subscribe** adds the project's meetings to your own calendar. See [Subscribe to a calendar](#subscribe-to-a-calendar).
- **Public Calendar** opens the project's public meeting calendar in a new tab. It's read-only and anyone can use it without signing in. If a website shows it inside a frame, the cookie banner doesn't appear inside the frame and LFX collects no analytics there.
- **Share link** copies the public calendar's address, so you can send it to anyone.

The column appears once the project has at least one meeting. It isn't shown on narrower screens.

## Search and filter

- **Search** opens a search field. Type to find meetings by name. Clear the field, or press **Escape**, to close it.
- **Filters** opens a panel. Each filter you set shows as a chip below the tabs, and the **Filters** button shows how many are applied. Select the **×** on a chip to remove that filter, or **Reset Filters** in the panel to clear them all.

The filters available depend on your lens and tab.

**In the Me lens:**

- **Foundation** or **Foundation/Project**, depending on your role, limits the list to one foundation or project.
- **Meeting type** limits the list to one type, such as Technical or Board.
- On the **Upcoming** tab only:
  - **RSVP**: **Any RSVP**, **Needs response**, **Going**, **Not going**, or **Maybe**. See [Filter by your response](#filter-by-your-response).
  - **Organized by me** shows only meetings you organize.
  - **Hide declined meeting series** hides a series when you declined every one of its listed dates. Declining a single date doesn't hide the series, and meetings you organize always stay visible. The option has no effect while **RSVP** is set to **Not going**.

**In the Foundation or Project lens:**

- **Project** limits the list to one project in the tree, such as the foundation itself or one of its sub-projects. It appears when the foundation or project has sub-projects, and each row then names its project.
- **Group** limits the list to one group.
- **Group type** limits the list to groups of one type, such as Board or Working Group.
- **Meeting type** limits the list to one type.

Filters combine with each other and with your search. Switching between **Upcoming** and **Past** clears the filters. If nothing matches, you'll see "No results found" with **Reset filters**.

## Filter by your response

In the Me lens, the **RSVP** filter on the **Upcoming** tab narrows the list by your answer:

- **Any RSVP**: every upcoming meeting, including ones you declined and ones that don't collect RSVPs.
- **Needs response**: meetings that collect RSVPs where you haven't answered.
- **Going**, **Not going**, and **Maybe**: meetings where your answer matches.

Declining doesn't remove a meeting from the list. To hide series you declined, turn on **Hide declined meeting series**.

## Pending RSVPs

When meetings are waiting for your answer, a **Pending RSVPs** button appears at the top of the page, with a count. Select it to open a panel that lists them, with **Yes**, **Maybe**, and **No** on each. For a recurring meeting, the panel lists only its next unanswered date. Answered meetings leave the panel. A meeting whose time changed after you answered returns to the panel with **Needs reconfirmation · previously …** under its buttons. See [Respond to an invitation](../join-meeting/#respond-to-an-invitation-rsvp).

## Meeting rows

Each meeting appears as a row with a date tile and its details:

- **Date tile.** The month and day, with a badge when the meeting is **Private** or **Restricted**.
- **Project.** In the Me lens, and in a foundation or project with sub-projects, the row names the meeting's project above the title. Select it to open the project.
- **Title and time.** The date, time, and, for a recurring meeting, how often it repeats.
- **Type, groups, and organizers.** Tags for the meeting type and its groups, and **Organized by:** with the organizers' pictures.
- **Your RSVP.** When a meeting collects RSVPs, the row shows **Yes**, **Maybe**, and **No**. After you answer, it shows **Going**, **Maybe**, or **Not going**; select it to change your answer. If the host changed the time, length, or repeat pattern, the buttons return with **Needs reconfirmation · previously …** under them. See [Join a Meeting](../join-meeting/#respond-to-an-invitation-rsvp).
- **Join.** Inside the join window, the row shows **Join**, and **Host key** for organizers and Meeting Hosts. See [Host Controls and the Host Key](../host-controls/).
- **Register.** In a project's list, a public meeting you aren't invited to shows **Register** instead of the RSVP buttons.
- **Attendance.** When you can see the guest list, the row shows how many people are attending, such as "6 of 10 attending · 60%". On a past meeting it shows how many attended, and an **Attended** tag when you were there.
- **⋯ menu.** Actions for the meeting. Organizers see **Edit Meeting**, **Copy Meeting Link**, **Duplicate Meeting**, **Message guests**, **Resend Invites**, **Cancel Occurrence** (on a date of a recurring meeting), and **Delete Meeting**. Guests see **Copy Meeting Link**, **Resend your Invitation**, and **Remove Myself**. See [Manage Meetings](../manage-meetings/) and [Manage Participants](../manage-participants/).

Select a row, or its title, to open the meeting's details next to the list. To open the meeting page in a new tab instead, hold Ctrl (Cmd on a Mac) while you select the title.

## Meeting details

The details panel shows:

- The meeting's project, title, visibility, type, groups, enabled features, and organizers. Select a group's name to open the group.
- **Copy link**, which copies the meeting's link, and a **⋯** menu with the actions you can take. See [Manage Meetings](../manage-meetings/).
- For a recurring meeting, arrows to step between dates, and the date itself, which opens a list of **Upcoming** and **Past** dates to jump to. A cancelled date shows **Cancelled**, and the next date shows **Next**.
- The date and time, with **Join Meeting**, your RSVP, or **Register for Meeting**. See [Join a Meeting](../join-meeting/).
- The host key, for organizers and Meeting Hosts while the meeting is joinable.
- For an upcoming meeting, a summary of RSVPs and invited people, with **Invite people** for organizers.
- For a past meeting, attendance and **Meeting Tools**. See [Past Meetings](../past-meetings/).
- The **Agenda & Materials** tab, and a **Guests** tab (**Participants** once the date has ended) when you can see the guest list. See [Meeting Materials](../meeting-materials/) and [Manage Participants](../manage-participants/).

## Subscribe to a calendar

There's no button to download a single meeting as an ICS file. To keep a project's or foundation's meetings in your calendar app, subscribe to its live feed instead:

1. In your Foundation or Project lens, open **Meetings** and select **Subscribe** in the right column. You can also choose **Subscribe to Calendar** from the **⋯** menu on a public meeting's meeting page.
2. In the **Subscribe to calendar** window, copy the **Calendar feed URL**, or choose **Google Calendar**, **Outlook.com**, **Outlook 365**, or **Apple Calendar** to add it directly.

Subscribing keeps your calendar up to date when meetings are added or changed. The feed leaves out **Private** meetings. **Restricted** meetings that are otherwise public still appear on it. The feed and the public calendar cover the selected foundation or project only, not its sub-projects.

## Related

- [Meetings overview](../): an overview of the Meetings section
- [Schedule a Meeting](../schedule-meeting/): create a new meeting
- [Manage Meetings](../manage-meetings/): edit, cancel, or delete meetings
- [Join a Meeting](../join-meeting/): RSVP, register, and join
- [Past Meetings](../past-meetings/): attendance, recording, and summary
