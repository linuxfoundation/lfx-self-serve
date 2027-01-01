---
title: Manage Participants
description: How to invite guests, add a group, message guests, resend invitations, remove people, and choose who runs a meeting in LFX Self Serve.
audience: [all]
product_area: Meetings
tags: [meetings, participants, guests, invite, registrants, groups, resend invite, add myself, message guests, email guests]
last_updated: 2026-12-30
intercom_collection: Meetings
---

This article applies to users with **maintainer**, **board-member**, or **executive-director** personas, or anyone granted **Meeting Coordinator** access for the project. It explains how to control who is invited to a meeting. If you were invited to a meeting, see [Join a Meeting](../join-meeting/) instead.

The guest list matters beyond invitations. For a **Restricted** meeting, the guest list, together with the meeting's organizers, decides who can get past the registrant check on the join page.

## Open the guest list

You can manage guests in two places:

- **While creating or editing a meeting.** Open the **Invite guests** section of the meeting editor. When you create a meeting, nobody is invited until you save.
- **From a meeting card.** On an upcoming meeting you organize, **Invite people** opens the guest list with the **Add guest** form already open, and **Guests** or **View all** opens it for browsing. Changes you make here are saved straight away.

## Add guests

You can invite people one at a time, or invite a whole group.

### Add a person

1. In **Search and add guests**, start typing a name, LF username or email address. The search covers people in meetings you can see.
2. Select the person from the results to add them to the **Invited** list.

Each result shows **LF Account** when the person is linked to an LF account. Otherwise it says **Not linked to an LF account**; to link one, invite them by their account email instead. When nothing matches, the search says that no one you can see matches, that this doesn't mean the person has no LF account, and that you can still add them by their email.

If you can't find the person, select **Add manually** and fill in the guest's details: name and email, and optionally a job title and company. Select **Add guest** to add them.

If the person is already on the list, you'll see an **Already invited** message instead of a duplicate.

### Add yourself

Creating a meeting doesn't invite you to it. To get the invitation yourself, select **Add myself**. It's next to the **Invited** count in the meeting editor, and next to **Add Guest** in the guest list of a meeting card or the join page. In the editor you're invited when you save the meeting; in a meeting card's or the join page's guest list you're invited straight away.

You're added as a regular guest with your profile details: your name, job title and company. The invitation goes to your meeting-invitation email if you set one, otherwise to your primary email. If your meeting-invitation email setting can't be loaded, **Add myself** isn't offered, so the invitation never goes to the wrong address. If your profile is missing your first or last name, the editor opens the guest form with your details filled in so you can complete it. Guest lists outside the editor don't offer **Add myself** in that case, so use **Add Guest** instead.

- You're added as a guest, not a Meeting Host. To run the meeting, select **Make host** on your row.
- When you're editing a single occurrence of a recurring meeting, you're added to that occurrence only.
- In a meeting card's or the join page's guest list for a recurring meeting, you're added to every occurrence, unless you've opened **Add Guest** and chosen **Only** that date under **Invite to**.
- **Add myself** disappears once you're on the list, whether under your meeting-invitation, primary or sign-in email, or under another address listed with your LFID, as a group member's invitation is. For recurring meetings, this includes an invitation to just one occurrence. If you remove yourself, it comes back.

On the meetings list, an upcoming meeting you organize but aren't invited to also shows **Add Myself** on its card. Selecting it invites you straight away, to every occurrence of a recurring meeting, and the button changes to **Remove Myself**. While a self-invitation is being saved from either the card or the guest list, other self-add actions for that meeting wait for it to finish, even if you close the guest list. After it is saved, you can normally remove yourself straight away, and the card, guest list and attendance overview keep the confirmed guest state. If the card says your invitation is still syncing, it has been saved but its registration details aren't available yet. **Remove Myself** stays available to retry; if you see **Invitation syncing**, try it again shortly rather than adding yourself again. The card first checks the full guest list, so if you're already on it you're told so and nothing is sent twice. If another organizer has re-invited you since you removed yourself, the card includes that invitation in its guest count without losing the earlier removal adjustment. If the guest list can't be loaded, you see an error and you aren't added. If your profile is missing your first or last name, or your meeting-invitation email setting can't be loaded, the card opens the guest list on the **Add Guest** form so you can invite yourself there. If the meeting-invitation email setting is unavailable, you choose the address yourself; a manual invitation matching your signed-in email or LFID still updates your card and waits for any self-invitation already being saved. Removing that guest from the guest list updates the card too; if you have another invitation to the meeting, you remain invited.

### Add a group

You can link a group to the meeting to invite its members. Each member is still tracked as an individual guest.

1. In the groups panel, select the groups to link to the meeting. Members of the selected groups are added to the invitation list automatically.
2. If a selected group uses voting, a **Voting Status Selection** field lets you choose which voting statuses are allowed. Only members with the statuses you select are invited.
3. The panel shows how many groups are selected and how many unique members will be added.

The panel lists only the groups you can manage, including access you have through the project. If it shows a note that only groups you can manage are listed, other groups in the project are hidden from you and cannot be linked to the meeting. A group already linked to a saved meeting stays visible when you edit it.

Guests added through a group show a **via {group name}** label in the list, so you can tell them apart from people you added directly.

If a group can't be linked to the meeting when you save, its guests are still invited, but as direct guests. A **Guests not linked to their group** warning names the guests and the group. They receive the invitation but won't show under the group, and saving the meeting again doesn't link them. If you need them under the group, contact support.

Wait for every selected group's members to load before saving invitation changes. If a group's members fail to load, the groups panel explains that they have not been added as guests and offers **Try again**. Saving stays disabled until loading succeeds; changing the group selection or voting-status filter waits for successful reconciliation too. An unchanged saved selection does not require opening **Invite guests** just to save an unrelated meeting edit.

If the roster reaches a safe loading limit, the panel explains that saving with an incomplete roster is blocked. Try again if the problem was temporary. If it persists, remove the group selection where it is editable to continue, or cancel and contact support. A group fixed by the meeting's creation context cannot be removed from that editor.

#### What happens when someone leaves a group

For a public meeting, **Registration on group removal** controls what happens to a guest's registration when they're removed from a linked group:

- **Use project default** — follow the project's setting.
- **Cancel registration** — removing someone from the group also cancels their registration on this meeting.
- **Keep registration** — they stay invited to the meeting even after leaving the group.

## Choose who runs the meeting

To let a guest run the meeting, mark them as a **Meeting Host** in the **Add guest** form, or select **Make host** on their row later. Select **Remove host** to take it away. They show a **Host** label in the list. A Meeting Host can see the host key on the meeting's join page, but can't edit the meeting. See [Host Controls and the Host Key](../host-controls/).

Marking a guest as a host is separate from being an organizer. Only organizers can edit, cancel, or delete a meeting, and change who is invited.

## Review the invited list

The **Invited** card shows how many people are invited. When the meeting collects RSVPs, it also shows how many have accepted, for example "6 of 10 accepted". Hover over that line (or focus it with the keyboard) to see the full breakdown of accepted, declined, and awaiting a reply.

On a meeting's join page, the **People Invited** card shows only how many people are invited until you open the guest list, with **Show Members**, the invited count, or **Invite people**. When the meeting collects RSVPs, it then shows how many replied **Yes**, **Maybe**, and **No**. For a recurring meeting, the invited count and the guest list are those of the date shown. The guest list loads for the date you opened it on. If you close it and switch to another date, the card shows only the invited count again until you open the list on that date.

On a phone, each guest's row shows their status as text: **Accepted**, **Declined**, **Invite declined** (they declined the calendar invitation without replying to the RSVP), **Maybe**, or **Pending**. A guest whose earlier answer no longer applies shows **Needs reconfirmation · previously Accepted** (or Declined, or Maybe). This happens after an organizer changes when the meeting happens, such as its start time, length, or repeat pattern, and sends updated invitations. Guests are asked to answer again, and until they do they are not counted as accepted or declined. Changing only the topic or agenda does not ask guests to answer again. A guest with no name on file appears as **Guest**.

Use **Search people...** to filter a long list by name or email. Organizers of an upcoming meeting also see a checkbox on each guest's row and **Select all**, which selects every guest the current search and filters show. Changing the search or a filter clears the selection. In the guest list on the meeting card, the role filter shows only **Organizers**, or only **Hosts**, meaning guests marked as a Meeting Host who aren't organizers. Organizers are hosts already, so they appear under **Organizers** and not under **Hosts**.

## Message your guests

As an organizer of an upcoming meeting, you can email the guests of one meeting date, for example to share an agenda change or a reminder. Each guest receives an individual email, sent by LFX on your behalf.

Open the composer in any of these ways:

- On a meeting card, select the envelope icon (**Message guests**).
- In the guest list of a meeting card or the join page, open the **⋯** menu next to the filters and choose **Message guests**.
- On the join page, select the envelope icon next to **Copy meeting link**.
- In the guest list, select guests with the checkboxes, then select **Message** in the bar that stays at the bottom of the screen while guests are selected. Select **×** in the bar to clear the selection.

**Message guests** isn't offered for past meetings or for a cancelled occurrence.

The message is about the occurrence you came from, or the next one for a recurring meeting. In the composer:

1. **Send to** shows who receives the message and how many people that is. Open the dropdown to choose **All guests**, guests **By response** (**Accepted**, **Maybe**, **Awaiting** or **Declined**, when the meeting collects responses), guests **By committee** (when guests were added from a committee), or, when you opened the composer from a selection, **Selected guests**. Groups combine, and a person on the list more than once gets one email. Guests without an email address are skipped, and the composer tells you how many.
2. Edit the **Subject**. It starts as the meeting title and date.
3. Write your **Message**. You can use bold, italic, links and bulleted lists. Every message also carries the meeting title, date and time, and a **Join meeting** button; guests see the time in the meeting's time zone and in UTC.
4. Select **Send to N People**. It's available once you've written a message and sends straight away. Sending can't be undone. **Cancel** closes the composer.

The note at the bottom of the composer says the message is sent as you via LFX, with a link guests can use to contact you at your email address, and that each guest gets their own email.

When the message has gone out, a notice says how many guests it reached. If some emails couldn't be sent, the notice names up to three of those guests and says how many others there were. If nothing could be sent, your draft stays open so you can try again. You can send a limited number of messages per meeting each hour. If you reach it, try again later.

Closing the composer with an unsent message asks you to confirm that you want to discard it.

## Resend an invitation

As an organizer of an upcoming meeting, you can resend the original invitation to many guests at once:

1. Do one of these:
   - On the meeting card, select **Resend Invite**. If you're also a guest of the meeting, choose **Resend invites** from the menu; **Resend your invitation** resends only yours.
   - In the guest list of a meeting card or the join page, open the **⋯** menu next to the filters and choose **Resend invites**, or select guests with the checkboxes and then **Resend Invites** in the bar at the bottom of the screen.
   - On the join page, select the paper plane icon next to **Copy meeting link**.
2. In the **Resend invites** dialog, check **Send to**. It's for the occurrence you came from, and starts with **All guests**, or with the guests you selected. Open the dropdown to change it.
3. Select **Resend to N People**, or **Cancel** to close the dialog.

Guests get the original invitation again. You can't add a note to it.

To send one person their invitation again:

1. Edit the meeting and open **Invite guests**.
2. Select the paper plane icon (**Resend invite**) next to the guest. On a phone, open the **⋮** menu on the guest's row and choose **Resend invite**.
3. Confirm in the **Resend invitation** dialog.

Resend is only available once the meeting is saved and the guest has been saved to it, so you won't see it for guests you've just added but haven't saved.

Guests can also resend their own invitation: it's the **Resend Invite** button on the meeting card and on the meeting's join page.

## Remove a guest

Select the **×** next to the guest to remove them from the list. On a phone, open the **⋮** menu on the guest's row and choose **Remove**.

- When you're creating a meeting, the guest is simply taken off the list. To invite them again, add them again.
- When you're editing a saved meeting, the removal takes effect when you save. Until then, an **Undo** notice appears above the list, so you can bring them back.

## Message guests and resend invites in the redesigned Meetings view (preview)

The redesigned Meetings view is in preview and isn't available to everyone yet. If you see it, organizers of an upcoming meeting can email its guests and resend invitations to many guests at once. Neither option appears for past meetings or for a cancelled date.

In this preview, the guest list loads when you first open **Guests** in the meeting's details, not when you open the meeting. Before then, the page shows the invited total when available, which for a recurring meeting is the total for the date shown; select that total or **View guests** in the side card to open the list. Invited guests who can't see the guest list still see the invited total in the side card, but can't select it to open the list. If you register for a meeting from its details, or add or remove guests, the total updates within a moment. If you organize the meeting, it also updates when you remove yourself. The RSVP breakdown and guest avatars load after you open it. For a meeting that doesn't collect RSVPs, the invited total stays in the side card after you open the list, instead of the RSVP breakdown. Switching back to **Agenda & Materials** and then **Guests** keeps the list and its filters for the same date.

Open them from:

- the **⋯** menu on a meeting in the list (**Message guests** and **Resend Invites**);
- the **⋯** menu at the top of the meeting's details;
- the **Guests** tab of the meeting's details, in the **⋯** menu next to **Filters**, which also holds **Add Guests** and **Add myself**.

Each opens in a dialog about the date you opened it from: for a recurring meeting, open it from that date's row or details.

### Choose who gets it

The **To** field (**Send to** in **Resend Invites**) shows who gets the email and how many people that is. Select it to choose **All guests**, or tick any mix of guests **By response** (**Accepted**, **Maybe**, **Awaiting**, **Declined**) and **By committee**. Everyone in any of the groups you tick gets one email, even if they belong to several groups. Guests without an email address are skipped, and the dialog tells you how many.

To pick people yourself, tick the box next to each guest in the **Guests** tab, or the box left of the search to pick every guest that matches your search and filters. A bar at the bottom of the list shows how many you picked. **Message** opens **Message guests** with **Selected guests** already chosen. **Resend Invites** resends their original invitation straight away, with no dialog. The **×** clears your picks, as does changing the search, the filters or the date.

### Send a message

**Message guests** shows who it's from (your name via LFX, with a link guests can use to contact you at your email address; replying to the email itself does not reach you yet), a **Subject** filled in with the meeting title and date, and the **Message**. Every message also carries the meeting title, date and time, and a **Join meeting** button under your text. The email shows the time in the meeting's time zone and in UTC.

**Send to N People** is available once you've written a message. It sends straight away, each guest getting their own email, and can't be undone. **Cancel** closes the dialog.

A message tells you how many guests it reached. If some emails couldn't be sent, it names up to three of those guests. If you close the dialog with a draft, you're asked whether to discard it.

### Resend invitations in bulk

**Resend Invites** starts with all guests. Change who gets it with the **Send to** field, then select **Resend to N People** to send them the original invitation again. You can't add a note to it.

## Recurring meetings

For a recurring meeting, guests are invited to **All occurrences** by default.

The guest list for a date shows the guests invited to all occurrences, plus anyone invited to that date only. Someone invited to a single date doesn't appear on the other dates. On the join page and in the meeting's details, the invited total counts the same guests, so it can change from one date to the next. On a meeting card, the **People Invited** summary and the number at the top of the guest list count the same guests. If that date's guest list can't be loaded, the summary says **Guest count unavailable**.

- **From a meeting card or the join page**, the **Add guest** form asks whether to invite the guest to **All occurrences** (the default) or only the date shown.
- **When you edit a single occurrence**, the editor shows **Add guests to this occurrence**. Each guest is labelled **All occurrences** or **This occurrence**. You can remove only the guests labelled **This occurrence**. Guests invited to the whole series are read-only there, and the group settings and **Show attendees to guests** are not shown. To change them, edit the entire series.

## Let guests see who else is invited

**Show attendees to guests** lets guests see who else is invited, and who has accepted, on the meeting in LFX. Guests who can't see the list still see how many people are invited. Calendar invites never list other guests, whatever this setting says. **Board** meetings never share their guest list with guests, and the switch is locked for that type. On a **Restricted** (invited guests only) meeting you can turn the switch on in the **Invite guests** section like on any other meeting, and it stays on when you edit the meeting again.

## Related

- [Meetings overview](../) — an overview of the Meetings section
- [Schedule a Meeting](../schedule-meeting/) — create a new meeting
- [Manage Meetings](../manage-meetings/) — edit, cancel, or delete meetings
- [Host Controls and the Host Key](../host-controls/) — who runs the meeting and finds the host key
- [Join a Meeting](../join-meeting/) — RSVP, register, and leave a meeting as a guest
