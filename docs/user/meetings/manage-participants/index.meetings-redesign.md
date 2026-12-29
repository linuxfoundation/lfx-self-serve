---
title: Manage Participants
description: How to invite guests, add a group, message guests, resend invitations, remove people, and choose who runs a meeting in LFX Self Serve.
audience: [all]
product_area: Meetings
tags: [meetings, participants, guests, invite, registrants, groups, resend invite, add myself, message guests, email guests]
last_updated: 2026-12-28
intercom_collection: Meetings
---

This article applies to users with **maintainer**, **board-member**, or **executive-director** personas, or anyone granted **Meeting Coordinator** access for the project. It explains how to control who is invited to a meeting. If you were invited to a meeting, see [Join a Meeting](../join-meeting/) instead.

The guest list matters beyond invitations. For a **Restricted** meeting, the guest list decides who can join, organizers included: to join one yourself, add yourself with **Add myself**.

## Where you manage guests

- **In the meeting window.** The **Invite guests** section of the **Create meeting** or **Edit meeting** window is where you add and remove guests, add groups, and choose hosts. Changes take effect when you save the meeting.
- **In the meeting's details.** Open a meeting from the list, or open its meeting page, and select the **Guests** tab. It lists who is invited and lets you message guests, resend invitations, change hosts, and remove people. Changes here are saved straight away. **Add Guests** in the tab's **⋯** menu, and **Invite people** in the details, open the **Edit meeting** window at **Invite guests**.

## Add guests

You can invite people one at a time, or invite a whole group.

### Add a person

1. In **Invite guests**, start typing a name or email address in the search field.
2. Select the person from the results to add them to the list. You can also type or paste an email address.

People already on the meeting show as **Invited** in the results, and aren't added twice.

If you can't find the person, select **Add manually** and fill in the guest's details: name and email, and optionally a job title and company. Select **Add guest** to add them.

Each guest is **Required** by default. Change it to **Optional** with the list on the guest's row.

### Add yourself

Creating a meeting doesn't invite you to it. To get the invitation yourself:

- In **Invite guests**, select **Add me**. You're invited when you save the meeting.
- In the meeting's **Guests** tab, choose **Add myself** from the **⋯** menu. For a recurring meeting, choose **A single occurrence** and pick the date, or **All occurrences**. You're invited straight away.
- In the meetings list, choose **Add Myself** from the **⋯** menu of an upcoming meeting you organize but aren't invited to. You're invited straight away, to every date of a recurring meeting, and a notice says **Added to meeting**. If you're already on the guest list, it says so and nothing is sent twice.

You're added as a regular guest with your profile details: your name, job title, and company. The invitation goes to your meeting-invitation email if you set one, otherwise to your primary email. If your profile is missing your first or last name, **Add me** opens the guest form with your details filled in so you can complete it.

- You're added as a guest, not a Meeting Host. To run the meeting, make yourself a host. See [Choose who runs the meeting](#choose-who-runs-the-meeting).
- When you're editing a single occurrence of a recurring meeting, you're added to that occurrence only.
- The option disappears once you're on the list, and comes back if you remove yourself.

If the meeting row says your invitation is still syncing, the invitation is saved but its registration details aren't available yet. Choose **Refresh invitation** to check again, rather than adding yourself a second time.

### Add a group

You can link a group to the meeting to invite its members. Each member is still tracked as an individual guest.

1. In **Invite guests**, select **Add group** and pick one or more groups. Members of the selected groups are added to the invitation list.
2. Open the **Groups** tab to see the groups you added and how many members each has.
3. If a selected group uses voting, use **Voting status:** to choose which voting statuses are allowed. Only members with the statuses you select are invited.

The menu lists only the groups you can manage. If you see "Only groups you can manage are listed," other groups in the project are hidden from you and can't be linked to the meeting. A group the meeting was created for shows a lock icon and can't be removed.

Guests added through a group show **via {group name}** under their name, so you can tell them apart from people you added directly.

If a group can't be linked to the meeting when you save, its guests are still invited, but as direct guests. A **Guests not linked to their group** warning names the guests and the group. They receive the invitation but won't show under the group, and saving the meeting again doesn't link them. If you need them under the group, contact support.

If a group's members fail to load, a notice explains that they haven't been added as guests. Try again before you save.

#### What happens when someone leaves a group

For a public meeting, **Registration on group removal** controls what happens to a guest's registration when they're removed from a linked group:

- **Project default**: follow the project's setting.
- **Cancel registration**: removing someone from the group also cancels their registration on this meeting.
- **Keep registration**: they stay invited to the meeting even after leaving the group.

## Choose who runs the meeting

To let a guest run the meeting, mark them as a **Meeting Host**:

- When you add someone with **Add manually**, select **Meeting Host** in the form.
- In **Invite guests**, select the shield icon (**Make host**) on the guest's row, then save the meeting. Select it again (**Remove host**) to take it away.
- In the **Guests** tab, open the **⋯** menu on the guest's row and choose **Make host** or **Remove host**. It saves straight away.

A host shows a **Host** label in the list. A Meeting Host can see the host key, but can't edit the meeting. See [Host Controls and the Host Key](../host-controls/).

Marking a guest as a host is separate from being an organizer. Only organizers can edit, cancel, or delete a meeting, and change who is invited.

## Review the guest list

In the meeting's details, organizers of an upcoming meeting, and guests who can see its guest list, see a summary of RSVPs, such as "6 of 10 attending · 60%", and the invited people's pictures. When the meeting doesn't collect RSVPs, the summary shows the invited total instead, and keeps showing it after you open **Guests**; select it to open the tab. The **Guests** tab loads the full list the first time you open it. Until then, the summary shows the invited total, or **View guests** if the total can't be loaded; select it to open the tab. The invited total updates within a moment after guests are added or removed. Switching between tabs keeps the list and its filters for the same date.

For a recurring meeting, the guest list for a date shows the guests invited to all occurrences, plus anyone invited to that date only. Someone invited to a single date doesn't appear on the other dates. The invited total counts the same guests, in the meeting's details and on its meeting page, so it can change when you switch to another date.

In the **Guests** tab:

- **Search guests** filters the list by name or email.
- **Filters** narrows the list by **RSVP status** (when the meeting collects RSVPs), **Role**, and **Group**. Applied filters show as chips you can remove.
- Each guest shows their role, such as organizer or host, and their RSVP.

Guests who aren't organizers see the **Guests** tab only when the organizer turned on **Show attendees to guests**. Otherwise the tab says "Guest list isn't shared".

## Message your guests

As an organizer of an upcoming meeting, you can email the guests of one meeting date, for example to share an agenda change or a reminder. Each guest receives an individual email, sent by LFX on your behalf.

Open **Message guests** from:

- the **⋯** menu on the meeting's row in the list;
- the **⋯** menu at the top of the meeting's details or meeting page;
- the **⋯** menu in the **Guests** tab;
- the selection bar in the **Guests** tab. Tick the box next to each guest, or the box next to the search to pick every guest that matches your search and filters. A bar at the bottom of the list shows how many you picked. Select **Message** to write to them. The **×** clears your picks, as does changing the search, the filters, or the date.

**Message guests** isn't offered for past meetings or for a cancelled date. The message is about the date you opened it from. For a recurring meeting, open it from that date's row or details.

In the **Message guests** window:

1. **To** shows who receives the message and how many people that is. Select it to choose **All guests**, or tick any mix of guests **By response** (**Accepted**, **Maybe**, **Awaiting**, **Declined**) and **By committee**. If you came from a selection, it starts with **Selected guests**. A person in several groups gets one email. Guests without an email address are skipped, and the window tells you how many.
2. Edit the **Subject**. It starts as the meeting title and date.
3. Write your **Message**. Every message also carries the meeting title, date and time, and a **Join meeting** button. Guests see the time in the meeting's time zone and in UTC.
4. Select **Send to N People**. It's available once you've written a message, sends straight away, and can't be undone. **Cancel** closes the window.

The note at the bottom says the message is sent as you via LFX, with a link guests can use to contact you at your email address, and that each guest gets their own email.

When the message has gone out, a notice says how many guests it reached. If some emails couldn't be sent, the notice names up to three of those guests. You can send a limited number of messages per meeting each hour. If you reach the limit, try again later.

Closing the window with an unsent message asks **Discard this message?** Select **Discard**, or **Keep Editing** to go back.

## Resend an invitation

As an organizer of an upcoming meeting, you can resend the original invitation to many guests at once:

1. Choose **Resend Invites** from the **⋯** menu on the meeting's row, at the top of its details, or in the **Guests** tab.
2. In the **Resend Invites** window, check **Send to**. It starts with **All guests**. Select it to change who gets it.
3. Select **Resend to N People**, or **Cancel** to close the window.

Guests get the original invitation again. You can't add a note to it.

To resend to guests you picked in the **Guests** tab, select **Resend Invites** in the selection bar. It sends straight away, with no window.

To send one person their invitation again:

- In the **Guests** tab, open the **⋯** menu on the guest's row and choose **Resend invite**.
- In **Invite guests**, select the paper plane icon (**Resend invite**) next to the guest. It's only there for guests already saved to the meeting.

Guests can resend their own invitation with **Resend your Invitation**. See [Join a Meeting](../join-meeting/#resend-your-invitation).

## Remove a guest

- **In Invite guests**, select the **×** next to the guest. When you're creating a meeting, the guest is taken off the list. When you're editing a saved meeting, the removal takes effect when you save. Until then, an **Undo** notice appears above the list.
- **In the Guests tab**, open the **⋯** menu on the guest's row and choose **Remove**. It takes effect straight away.

## Recurring meetings

For a recurring meeting, guests you add in the **Edit meeting** window for the entire series are invited to every occurrence.

**When you edit a single occurrence**, the search field reads **Add guests to this occurrence**, and anyone you add is invited to that date only. Guests invited to the whole series show **Series guest** and can't be removed there. The groups and **Show attendees to guests** aren't shown. To change them, edit the entire series.

## Let guests see who else is invited

**Show attendees to guests** lets guests see who else is invited, and who has accepted, on the meeting in LFX. It sits at the bottom of the **Invite guests** section. Guests who can't see the list still see how many people are invited. Calendar invites never list other guests, whatever this setting says. **Board** meetings never share their guest list with guests, and the switch is locked for that type ("Not available for board meetings").

## Related

- [Meetings overview](../): an overview of the Meetings section
- [Schedule a Meeting](../schedule-meeting/): create a new meeting
- [Manage Meetings](../manage-meetings/): edit, cancel, or delete meetings
- [Host Controls and the Host Key](../host-controls/): who runs the meeting and finds the host key
- [Join a Meeting](../join-meeting/): RSVP, register, and leave a meeting as a guest
