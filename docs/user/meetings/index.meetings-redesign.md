---
title: Meetings
description: Schedule, manage, and join project meetings in LFX Self Serve, with Zoom, recordings, attendance, and calendar integration.
audience: [all]
product_area: Meetings
tags: [meetings, schedule, calendar, join, zoom, virtual]
last_updated: 2026-12-19
intercom_collection: Meetings
---

The Meetings section lets you schedule, manage, and join meetings for your Linux Foundation project groups. Meetings include Technical Steering Committee (TSC) calls, working group sessions, and other recurring or one-time project gatherings. Meetings run on Zoom.

## Find what you need

| I want to                                                  | Go to                                            |
| ---------------------------------------------------------- | ------------------------------------------------ |
| Find my meetings, filter the list, or add a calendar       | [Meetings Dashboard and Filters](dashboard/)     |
| Join a meeting, respond to an invitation, or remove myself | [Join a Meeting](join-meeting/)                  |
| Create a meeting                                           | [Schedule a Meeting](schedule-meeting/)          |
| Edit, cancel, duplicate, or delete a meeting               | [Manage Meetings](manage-meetings/)              |
| Invite guests, add a group, or message guests              | [Manage Participants](manage-participants/)      |
| Add or find a meeting's files and links                    | [Meeting Materials](meeting-materials/)          |
| Find the Zoom host key                                     | [Host Controls and the Host Key](host-controls/) |
| See who attended, or find a recording or AI summary        | [Past Meetings](past-meetings/)                  |
| Match Zoom attendees to real people                        | [Reconcile Attendance](reconcile-attendance/)    |
| Get quick answers                                          | [Meetings FAQ](faq/)                             |

## Who can do what

- **Everyone who is signed in** can see the meetings they're invited to and their projects' meetings. Contributors have view-only access.
- **Organizers** create and manage meetings. You're an organizer of a particular meeting when you have organizer access to it, for example because you created it. The **maintainer**, **board-member**, and **executive-director** personas, and **Meeting Coordinator** access, let you create and manage meetings for a project. Organizers manage a meeting's guests and materials, and can reconcile attendance after it runs. An organizer is always a host too.
- **Meeting Hosts** are guests an organizer marked as a host. They can see the host key and run the meeting in Zoom, but they can't edit the meeting.

## Who can see and join a meeting

An organizer sets two things when scheduling a meeting. **Visibility** is **Public** or **Private**. **Join restriction** is **Anyone with the link** or **Invited guests only**, which makes the meeting **Restricted**. Together they decide who can open the meeting, and what they see.

- **Public, with no join restriction**: anyone can open the meeting page and see the meeting's details and how to join. You need to sign in to see materials, the organizer's contact link, and recordings.
- **Private**: hidden from the public calendar and from calendar feeds. Anyone with the meeting link can join, because the link carries the meeting's password, and they don't need an LFX account. People who aren't invited see only the title and what they need to join. They don't see the agenda, materials, or the date and time.
- **Restricted**: only people on the guest list can join, and members of a linked group are on the list. Sign in with the invited account, or enter the invited email address under **Join as a guest**. Organizers are checked against the guest list too, so an organizer who wants to join adds themselves first with **Add myself**. If you need access, ask the organizer to add you. Without access, the link shows **Meeting Not Found**.

See [Join a Meeting](join-meeting/) for the steps. A new meeting starts with neither setting chosen, so you pick both when you schedule it. Choosing the **Board** type picks **Private** and **Invited guests only** for you. A **Board** meeting never shows its guest list to guests.

## Key concepts

- **Meetings list**: the **Upcoming** and **Past** meetings for your current lens, grouped by day. Select a meeting to open its details. See [Meetings Dashboard and Filters](dashboard/).
- **Meeting details**: a panel that slides in from the side of the list. It shows the meeting's date, how to join, your RSVP, the agenda and materials, and the guest list.
- **Meeting page**: the page at `/meetings/{meeting-id}`. It shows the same details as the panel, on a page of its own you can share. Each meeting has one.
- **Occurrence**: one date of a recurring meeting. You can edit or cancel a single occurrence without changing the rest of the series.
- **Past meeting**: a date that has run. Its details show attendance, the recording, the AI summary, and the transcript, and its materials are kept with it.
- **Meeting Not Found page**: shown when a link is invalid or expired, or the meeting was deleted or cancelled. Select **Go to my meetings** to return to your list.

## Related

- [Committees](../committees/): committees hold regular meetings
- [Documents](../documents/): meeting agendas and notes may be stored as documents
- [Events](../events/): for public LFX conferences and events
