---
title: Groups FAQ
description: Frequently asked questions about groups (committees) in LFX Self Serve, including joining, leaving, applications, invitations, and who sees what.
audience: [contributor, maintainer, board-member, executive-director]
product_area: Committees
tags: [committees, groups, faq, governance, join, leave]
last_updated: 2026-12-26
intercom_collection: Committees
---

## Who can create a group?

You need write access to the selected foundation or project, and you create groups from the **Foundation** or **Project** lens. **Create Group** isn't shown in the **Me** lens. Contributors can view groups and join or leave them where the join mode allows. See [Create a Group](../create-committee/).

## How do I join a group?

It depends on the group's join mode. In an **Open** group, select **Join Group**. In an **Apply & Review** group, select **Apply to Join** and optionally add a message. In an **Invite Only** group you need an invitation, and in a **Closed** group only admins add members. See [Join, Apply to, and Leave a Group](../join-and-leave-a-group/).

## How do I find a group I'm not a member of?

Open the **Projects** tab in the sidebar, select the project, then select **Groups**. Any signed-in user can browse a project's groups this way; you don't need a role on the project. If you don't see a **Projects** tab, open the project's public groups list at `app.lfx.dev/projects/<project-slug>/groups` instead. You see the project's public groups, plus private groups you are a member of or manage; other private groups are not listed. Open a group to see its join button. See [Find a group to join](../join-and-leave-a-group/#find-a-group-to-join).

## Where do groups I join show up?

Under **Groups** in the **Me** lens. Pending invitations and applications are listed there too, until you accept or an admin approves you.

## How do I see a project's meetings without joining a group?

In the **Projects** tab, select the project, open **Meetings**, and select **Public Calendar**. Anyone can view the public calendar without signing in, and it shows the project's public meetings. See [See a project's meetings without joining](../join-and-leave-a-group/#see-a-project-s-meetings-without-joining).

## I applied to join. What happens next?

Your badge shows **Application Pending** and the group's managers see your request in **Pending Applications** on the Members tab. They approve or reject it, and you're notified. You can't apply again while one is pending.

## I was invited to a group. How do I accept?

Open the group. A banner at the top has **Accept** and **Decline**. You can also respond from your pending actions on the dashboard. After you select **Decline**, you have about five seconds to select **Undo**.

## How do I leave a group?

Open the group and select **Leave Group** in the header. It takes effect immediately and doesn't ask you to confirm.

## Why can't I see a group I should be in?

Contact LFX support and tell us which group you were expecting to see. If you're signed in, we can already see your account, so that's all we need from you.

Two things cause this: either you're not currently on that group's list, or you are and our records haven't linked you to your login yet. Support will check which and follow up. Your group's chair can also confirm your membership and send you meeting details directly in the meantime.

## Why can't I see the member list or some tabs?

What you see depends on your access and the group's settings. Managers and auditors always see the member list. Everyone else sees it only when the group's **Member Visibility** is **Basic Profile**. In an Invite Only group, members who can send invites also see the **Members** tab so they can use **Invite Someone**. **Votes** appears only when voting is enabled, **Meetings** is shown to visitors only when the group's calendar is public, and **Settings** is for managers and auditors. See [Manage Groups](../manage-committees/#the-group-page).

## How do I add members to a group?

Open the group, go to the **Members** tab, and select **Add Member**. **Find people** searches people in groups you can see, by name, LF username or email; if you manage the group, entering a full primary or verified email also finds that person's LF account. You can always add someone by typing their email, even when the search finds no match. **Add Member** sends a notification email by default; clear the checkbox to add people without one. In an Invite Only group, members who aren't managers see **Invite Someone** instead. See [Manage Groups](../manage-committees/#add-or-remove-members).

## Does adding someone to a group give them a permission?

No. Adding someone to a group makes them a member; it doesn't make them a manager or reviewer. If the **Permission** column on the **Members** tab shows **Manager (inherited)** or **Reviewer (inherited)**, that person already had the permission through the project or foundation permissions, or, for Manager, through the LF formation team. Hover over or tab to the tag to see this. See [Manage Groups](../manage-committees/#add-or-remove-members).

## Can I add many members at once?

Yes. If you can manage the group's members, use **Import Members** on the group's **Members** tab to add up to 500 people from a CSV file, including each person's name, company, role, and voting details. The import adds people directly as members after you review a preview — it does not send invitations, change anyone's permissions, or create groups. You can also select **Import Members** on the **Add Members** step when creating or editing a group; there, members stay pending in the editable list until you select **Done** or **Update Group**. See [Import members from a CSV](../manage-committees/#import-members-from-a-csv).

If you only have email addresses, select **Import Members** and open the **Paste emails** tab: up to 1,000 at once, with names filled in where LFX can find them and typed in the preview otherwise. See [Paste emails instead of a CSV](../manage-committees/#paste-emails-instead-of-a-csv). Imports and pasted lists send notification emails only if you tick the box.

**Add Member** is quicker for a few people: you can paste email addresses or import a meeting's registrants, then review each person's first and last name. With more than 5 addresses, **Add Member** hands the list to the **Paste emails** preview instead. Names are filled in where LFX has them, from search, a meeting or the addresses you type; check them and complete any missing names before adding people. See [Manage Groups](../manage-committees/). CSV imports also require both names for every new member, including people with an LF Account. Groups that require a company need one person at a time in **Add Member**; select **Individual** for someone who doesn't have one. CSV imports still need a company for every person in those groups. Members who can only send invitations see **Invite Someone** instead and cannot import a CSV; invitations still need only an email address.

## Can I keep using LFX while a CSV import runs?

Yes, for imports started from a group's **Members** tab. Select **Continue in background** and keep working anywhere in LFX in the same browser tab. Progress and the finished report stay available from the group's **Members** tab and under its member count in the Groups list view (not the **Card view**) until you select **Dismiss report**, and a notification tells you when the import finishes. On a redesigned Groups page, select **List view** and look in the **Members** column. Returning after the import finishes still refreshes indexed member counts without restarting the import. Keep the tab open: refreshing or closing it interrupts the import and discards the report, although batches already sent may still be added. Imports while creating or editing a group are different: those members are only staged and are saved when you select **Done** or **Update Group**. See [Keep working while an import runs](../manage-committees/#keep-working-while-an-import-runs).

## Can I have the same person in multiple groups?

Yes, a single user can be a member of multiple groups within the same project or across different projects.

## How do I change a group's name, type, or join mode?

Open the group and use **Edit Group**, or open its **Settings** tab and select **Save Changes**. Changing the group type in **Settings** asks you to confirm first; the edit wizard saves it when you select **Update Group**, without a separate confirmation. See [Group Settings](../group-settings/).

## How do I delete a group?

Managers can delete a group themselves. Open the group's **Settings** tab, select **Delete Group** in the **Danger Zone**, and confirm. Deleting permanently removes the group and its meetings, votes, surveys, and member records, and can't be undone. If you can't see **Delete Group**, ask a manager of the group or contact LFX support.

## How do I link a mailing list to a group?

On the group's **Settings** tab, select **+ Add List** under **Associated Mailing Lists**. Members are subscribed automatically when they join. See [Group Settings](../group-settings/#associated-mailing-lists).

## Who do I contact if I need help with groups?

Contact LFX support. Include your project name and the group name in your request.
