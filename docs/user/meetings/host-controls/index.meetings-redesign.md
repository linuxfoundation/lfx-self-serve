---
title: Host Controls and the Host Key
description: What the Zoom host key is, who can see it, when it is available, and how to use it to claim host in a meeting.
audience: [all]
product_area: Meetings
tags: [meetings, host, host key, zoom, recording, host controls]
last_updated: 2026-12-19
intercom_collection: Meetings
---

The **host key** is a 6-digit code that lets a person claim host in a Zoom meeting. Use it when you need host controls in the meeting, for example to stop the recording or the AI Companion. LFX Self Serve meetings run on Zoom, so the host key applies to every meeting. LFX shows the key to meeting hosts next to the meeting's **Join** button, so you don't have to look it up in Zoom.

## Who can see the host key

Only meeting hosts can see the key, and you need to be signed in. There are two kinds of host:

- **Organizers** are the people who manage the meeting: its owner, and people with write access to the meeting's project or committee, including users granted **Meeting Coordinator** access. An organizer is always a host too.
- **Meeting Hosts** are guests (participants) who an organizer marked as a **Meeting Host**. They don't need to be organizers. Being a Meeting Host gives them enough access to run the meeting, including the host key, but not to edit it.

Everyone else, including guests and attendees who aren't hosts, never sees the key.

|                                           | Organizer | Meeting Host (guest) | Other guests |
| ----------------------------------------- | --------- | -------------------- | ------------ |
| Host key in the meetings list and details | Yes       | Yes                  | No           |
| Host key on the meeting page              | Yes       | Yes                  | No           |
| Edit, cancel, or delete the meeting       | Yes       | No                   | No           |
| Mark a guest as a Meeting Host            | Yes       | No                   | No           |

If you need to make someone a host, ask an organizer.

## When the host key is available

The key appears when the meeting's **Join** button does, at the meeting's early join time before the start (10 minutes by default). It disappears at the meeting's scheduled end, even though you can still join for a while after that.

For a recurring meeting, the key follows the date that's about to start. Past meetings never show a host key. Because the key can change between occurrences, don't save it for later. Copy it again when you need it.

## Find the host key

LFX shows the key in these places once it's available:

- **On the meeting's row** in the Meetings list, as a **Host key** button next to **Join**.
- **On the Next meeting card** in your Me lens.
- **In the meeting's details**, and on the meeting page at `https://app.lfx.dev/meetings/{meeting-id}`, under the date and **Join Meeting**.

The **Host key** button on a row or card copies the key to your clipboard. Hover over it, or focus it with the keyboard, for the steps to use it in Zoom.

In the meeting's details and on the meeting page, the key is masked. Select **Show host key** to reveal it, and **Copy host key** to copy it. Keeping it masked means it isn't exposed to anyone looking over your shoulder or in a shared screen.

## Use the host key in Zoom

To stop the recording or the AI Companion:

1. Join the meeting.
2. In Zoom, open **Participants → Claim Host**.
3. Enter the host key.

You become the host of the meeting and can use the host controls.

## Make someone a meeting host

Organizers can give a guest the access to run the meeting by marking them as a **Meeting Host**. You can do it when you invite them, or later for a guest who is already on the list.

### When you invite someone

1. Open the meeting window with **Create Meeting**, or with **Edit Meeting** from the meeting's **⋯** menu.
2. Go to the **Invite guests** section and select **Add manually**.
3. In the form, enter the guest's details and select **Meeting Host**.
4. Select **Add guest**. Until you do, the guest isn't on the list.
5. Save the meeting.

### For a guest who is already invited

- **In the meeting's details.** Open the **Guests** tab, open the **⋯** menu on the guest's row, and choose **Make host**. It saves straight away. For a host, the same item reads **Remove host**.
- **In the meeting window.** In the **Invite guests** section, select the shield icon (**Make host**) on the guest's row, then save the meeting. When you edit a single occurrence of a recurring meeting, the icon is only on guests invited to that occurrence alone. To change the others, edit the entire series.

A guest marked as a host shows a **Host** label in the guest list. For the rest of the guest list, see [Manage Participants](../manage-participants/).

## Troubleshooting

- **I don't see the host key.** Make sure you're signed in, and that the meeting's **Join** button is showing. The key isn't shown before the join window opens or after the scheduled end. If you're still missing it, ask an organizer to confirm you're marked as a **Meeting Host**.
- **The key doesn't work in Zoom.** Copy the key again from the meeting's row, details, or page. The key can change between occurrences.
- **I can't find the key after the meeting.** Past meetings never show the host key.

## Related

- [Meetings overview](../): an overview of the Meetings section
- [Schedule a Meeting](../schedule-meeting/): create a new meeting and choose its features
- [Manage Meetings](../manage-meetings/): edit, cancel, or delete meetings
- [Join a Meeting](../join-meeting/): how attendees use the meeting page
