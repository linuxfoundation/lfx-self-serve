---
title: Create a Group
description: How to create a group (committee) in LFX Self Serve with the four-step wizard, including type, join mode, voting, and members.
audience: [maintainer, board-member, executive-director]
product_area: Committees
tags: [committees, groups, create, wizard, join-mode, governance]
last_updated: 2026-12-30
intercom_collection: Committees
---

This article applies to users with write access to the selected foundation or project. You create a group with a four-step wizard: **Group Type**, **Basic Information**, **Settings**, and **Add Members**.

## Before you begin

Switch to the **Foundation** or **Project** lens that should own the group. **Create Group** is offered at the top of the Groups page in those lenses only; it is not shown in the **Me** lens. If you don't see the button, you don't have write access to the selected foundation or project.

## Steps

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Switch to your **Foundation** or **Project** lens.
3. Select **Groups** in the left navigation, then **Create Group**.
4. Work through the steps below. The header shows "Step _N_ of 4". Select **Next** to move forward and **Previous** to go back. **Next** stays unavailable until the current step's required fields are complete.

### Step 1: Group Type

Choose the type that best describes the group, such as Technical Steering Committee, Working Group, Special Interest Group, or Other. The list depends on your role; maintainers see a shorter list than executive directors (for example, Board and Maintainers aren't offered). The type organizes and identifies the group within the project. You can change it later in [Group Settings](../group-settings/). The step bar labels this step **Category**.

Choose **Formation Group** for a group that organizes people during a project's formation, before launch.

Choose **Newsletter** for a group that receives a newsletter. A newsletter can only be sent to a group of this type, and its members are the recipients. See [Newsletters](../../mailing-lists/newsletters/).

### Step 2: Basic Information

- **Group Name** (required)
- **Parent Group** (optional): pick another group to make this one a sub-group. Leave it empty for a top-level group.
- **Description**
- **Group Website**: a full URL such as `https://example.com`. This is separate from the **Repository** link in Step 3.

### Step 3: Settings

- **Member Profile Visibility**: **Hidden** or **Basic Profile**. This controls whether people who aren't managers or auditors can see the member list.
- **How Can People Join the Group?** (join mode): **Open — anyone can join**, **Invite Only — members send invites**, **Apply & Review** (shown on the group as **Apply to Join**), or **Closed — admin adds members**.
- **Connected Channels**: a **Chat Channel** link (Slack, Discord, or another chat URL) and a **Repository** link (GitHub, GitLab, or another repository URL). The platform is detected from the URL. Associated mailing lists are added after the group exists, from the group's **Settings** tab.
- **Group Features**, each a toggle:
  - **Business Email Required**: members must have a business email address.
  - **Enable Voting** (recommended): lets members vote on group matters.
  - **Enable Audit**: tracks and logs group activity for compliance.
  - **Make Group Public** (recommended): makes the group visible to all users.
  - **Enable SSO Group**: syncs membership with a Single Sign-On provider.
  - **Show Meeting Attendees**: lets guests see who else is invited to the group's meetings. Board meetings never share their guest list.
  - **Members Can View Social Listening**: lets the board's members view [Social Listening](../../social-listening/) for the whole foundation. Shown for Board groups only. Off by default. Applies to the foundation's own board, not its projects' groups.

  With **Business Email Required** or **Enable Voting** on, members joining the group must give a company name and URL. When you add someone yourself, you can select **Individual** if they don't have one.

Select **Create Group**. The group is saved at this point, before you add members.

**Add Members** uses the settings saved when you select **Create Group**. Unsaved changes to earlier **Settings** fields do not change the member requirements.

### Step 4: Add Members

Add the first members, or skip this step. You can invite by email, add people with details, or import members. Importing takes a CSV file (**Upload CSV**) or a list of addresses (**Paste emails**). See [Import members from a CSV](../manage-committees/#import-members-from-a-csv). Nothing you stage here is saved until you select **Done**.

**Add with details**, pasted emails and CSV imports require a first and last name for each new member; empty or whitespace-only names are not accepted. CSV files must include the `first_name` and `last_name` columns. **Invite by email** does not require names because it stages invitations rather than creating members immediately.

Creating a group doesn't make you a member of it. To join, select **Add myself**, to the right of the add buttons. It stages you as a member using the name and email from your profile, and it's saved with the others when you select **Done** (or **Update Group** when editing). If the group has voting or requires a business email, or your profile is missing your first or last name, **Add myself** opens **Add with details** with your name and email already filled in, so you can complete the remaining fields. You don't get a notification email about adding yourself; if you edit the staged row to another person's email, they receive the normal notification instead. If an invitation to the group is still pending for you, it's withdrawn once you're saved as a member. The button disappears once you're on the member list or have a staged invitation. It's also available in **Edit Group** on the **Add Members** step.

- **Done** saves the staged members and takes you back to the Groups page.
- **Skip For Now** leaves without adding anyone. The group already exists, and you can add members later.

If some members fail to save, you stay on the step so you can retry rather than lose them.

Before saving staged additions, the wizard checks the group's required company and voting details. If anything is missing, a message identifies the member to edit on **Add Members**, and your staged changes are kept. Complete the required details before selecting **Done** again.

## After creation

The group appears on the Groups page for its foundation or project. Open it to see its tabs. Use **Edit Group** to rerun the wizard on an existing group. See [Manage Groups](../manage-committees/).

## Permissions

Creating a group needs write access to the selected foundation or project. The create page itself is also protected: if you open it without write access, you can't use it.

## Related

- [Manage Groups](../manage-committees/) — edit, add members, and delete
- [Group Settings](../group-settings/) — change join mode, visibility, mailing lists, and features later
- [Join, Apply to, and Leave a Group](../join-and-leave-a-group/) — what people see for each join mode
- [Votes](../../votes/) — set up votes for a voting group
