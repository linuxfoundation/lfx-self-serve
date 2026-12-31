---
title: Manage Groups
description: How to view a group's tabs, edit a group, manage members and applications, import members from a CSV or a pasted email list, and delete a group.
audience: [contributor, maintainer, board-member, executive-director]
product_area: Committees
tags: [committees, manage, members, governance, csv, import]
last_updated: 2026-12-29
intercom_collection: Committees
---

This article applies to managers of a group, and to users with write access to the selected foundation or project. Use the Groups section to view a group's details, update it, and manage its members.

## View all groups

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select **Groups** from the left navigation sidebar.
3. The page lists the groups for your active lens: your own memberships in **Me**, or all groups for the project or foundation in the **Project** and **Foundation** lenses.
4. Select a group name to open it.

## The group page

A group's page (route: `/groups/:id`) shows its name, a **Public** or **Private** tag, your membership badge, and tabs. Tabs depend on your access:

| Tab           | Who sees it                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| **Overview**  | Everyone who can open the group                                                                             |
| **About**     | Everyone who can open the group                                                                             |
| **Members**   | Managers and auditors, anyone when Member Visibility is **Basic Profile**, and members who can send invites |
| **Votes**     | Members and managers, only when the group has voting enabled                                                |
| **Meetings**  | Members and managers; also visitors when the group's calendar is public                                     |
| **Surveys**   | Members and managers                                                                                        |
| **Documents** | Everyone who can open the group                                                                             |
| **Settings**  | Managers and auditors (auditors view only)                                                                  |

See [Group Overview and About](../group-overview-and-about/) for the first two tabs and [Group Settings](../group-settings/) for the last.

To link directly to a tab, append `?tab=members` to the group URL for the Members roster, or use `tab=votes`, `tab=meetings`, or `tab=documents` for those tabs. Missing or invalid tab values open Overview. A recognized tab that is not visible to you also falls back to Overview; deep links do not change your access to the group.

## Edit a group

1. Open the group.
2. Select **Edit Group** in the header. The button appears for managers who also have write access to the group's project or foundation; other managers can use the **Settings** tab instead. The edit page (route: `/groups/:id/edit`) is the same four-step wizard used to create a group, filled in with the group's current values.
3. Move between steps freely; in edit mode the steps are not locked in order. See [Create a Group](../create-committee/) for what each step contains.
4. On the last step, select **Update Group** to save your changes together with any staged member changes.

On **Add Members**, adding or editing a staged member uses the **Business Email Required** and **Enable Voting** values currently selected in **Settings**, even before you select **Update Group**. If you turn voting off, editing a staged member no longer requires role or voting details; company details are still required if **Business Email Required** remains on. If the person doesn't have a company, select **Individual** instead.

If you enable either requirement after staging a new member, **Update Group** checks the staged additions before saving anything. If details are missing, a message identifies the member and required fields. Edit that row on **Add Members**, complete the details, and select **Update Group** again. Your staged changes are kept.

When you rename a group in the edit wizard, a public-facing name that matched the original group name follows the new name, including when you make the group public in the same update. A distinct public-facing alias is preserved.

To change only the name, type, parent, join mode, features, or chat channel, you can also use the group's **Settings** tab, which saves with **Save Changes**. Changing the group type there asks you to confirm first; the edit wizard saves it when you select **Update Group**, without a separate confirmation. Associated mailing lists are managed on the **Settings** tab and save as soon as you confirm them, without **Save Changes**.

## Add or remove members

1. Open the group and go to the **Members** tab.
2. Select **Add Member**, then find people or type their emails. **Find people** searches people already in groups you can see, by name, LF username or email. If you manage the group, entering someone's full primary or verified email also finds their LF account, even when they're in no group you can see; the result shows the **LF Account** label. If you've already picked that account from search, a result for another email on the same account shows **Added** while the first address is still in the list. A partial address or a name only searches groups you can see. A result that isn't linked to an LF account says **Not linked to an LF account**, and adding it creates a member who isn't linked to any LF account; to link one, add them by their account email instead. When nothing matches, the search says so and reminds you that no match doesn't mean the person has no LF account: you can always add or invite them by typing or pasting their email in **Email addresses**. Review each person's **First name** and **Last name** before confirming. Search and meeting imports fill in available names. If you manage the group, names are also filled in for addresses you type or paste (5 or fewer), shortly after you stop typing: first from members of groups and meetings you can see, then from the person's LF account, labeled **Existing record** or **LF account**. A name written as `Name <email>` in **Email addresses** fills the fields too, labeled **Typed**. A name you type in a field is never replaced. Names aren't looked up while impersonating. Check the names, and complete any that are missing. Both names are required, must contain more than whitespace, and can be up to 100 characters each. **Add Members** stays unavailable until every person has valid names. If the group has voting, you can also set the new member's **Voting status** when adding them. If the group requires a company, choose the person's company, or select **Individual** if they don't have one. Voting status dates can still be set from **Edit**. (This applies when you add members directly, not when you send invitations.) For managers, **Add Member** followed by **Import Members** appears on the right of the member filter pills, above search and dropdown filters. On narrower screens, the controls wrap as needed. Members who can only send invitations see **Invite Someone** instead; sending an invitation does not require names. When you add someone directly, a pending invitation to the same email is removed. A pending invitation sent to another verified email on the same LF account is removed too, without showing you that address. If that check can't finish, an **Invitation Check Incomplete** message says so, and you can review the **Pending** tab.
   When you add people directly, **Send notification email** is selected by default. Clear it to add them without an email.
   If you type or paste **more than 5** addresses into **Email addresses** when adding people directly, the button reads **Review _N_ addresses**. It opens **Import members** on its **Paste emails** tab, with your list already previewed. Names you had already filled in and the role you chose come with it, and those names replace any written beside the addresses in your list. Notification emails are off there unless you tick the box. Nothing is added until you confirm. While an import is running for the group, wait for it to finish; if the group has an import report, dismiss it first. Groups that require a company still add one person at a time.

3. Each row has an actions menu with **Send Message** (opens your mail app with the member's address), **Copy email** (copies the address, to paste into web mail), **Edit** (change role, voting status, or permission), and **Remove** (asks you to confirm). If you can't manage the group, each row has **Send Message** and **Copy email** buttons instead. The **Add Members** step of **Edit Group** has the same two buttons on each member.

The roster shows **Name**, **Email** (hidden from visitors), **Company**, and, when the group has voting, **Role** and **Voting Status**. When engagement metrics are turned on for your account, **Meetings** and **Engagement** columns appear for people with access to them. The last column is **Permission**. **Company** shows **Individual** for a member recorded as not having one. To change that later, use **Edit** in the member's actions menu. In a group that requires a company, **Individual** isn't available when **Appointed By** is **Membership Entitlement**, because that seat comes from their company's membership.

**Permission** shows **Manager**, **Reviewer** or **Member**. **Manager (inherited)** and **Reviewer (inherited)** mean the person holds that permission through the project or foundation permissions, not through this group. Adding someone to a group doesn't grant them a permission. Hover over or tab to an inherited tag to see this explanation. To change an inherited permission, change it where it's granted, on the project or foundation **Permissions** page. If you manage or review the group, LF formation team members on the roster also show **Manager (inherited)**: they can manage every group as part of that team, so it isn't listed or changed on a **Permissions** page.

To sort the roster, select a column header: **Name**, **Email**, **Company**, **Role**, **Voting Status**, or **Permission**. Select the same header again to reverse the order. Sorting is case-insensitive, members with no value for that column always appear last, and the sort applies to the whole filtered list, not just the current page. Pending invitations stay grouped after members and are sorted among themselves.

The Members tab loads the complete roster before enabling **Add Member** and **Import Members**. If loading fails, a persistent error offers **Retry**, and those actions stay unavailable instead of treating a partial or failed load as an empty group. A successful empty roster still offers **Add the first member**. If Retry repeatedly reaches the safe loading limit for a very large group, contact support. The separate **Invite Someone** flow for members whose roster is hidden is unchanged.

### Pending invitations

When a group has invitations waiting, managers see a **Pending** tab next to **All** on the Members tab, with a count. It lists each pending invitation. Use the invitation's actions menu to revoke it; you confirm in the **Revoke Invitation** dialog. Each invitation shows when it expires, or **No expiration** for an older invitation that never expires, which can be revoked but not resent. Once it has expired it is tagged **Invitation expired**, and its actions menu offers **Resend invitation**, which sends the person a new invitation with a fresh expiry and keeps the role and company from the original.

### Pending applications

In a group whose join mode is **Apply & Review**, managers see a **Pending Applications** section whenever applications are waiting.

1. Select **Approve** on an application and confirm. The applicant becomes a member.
2. Or select **Reject**, optionally add a note, and select **Reject Application**.

See [Join, Apply to, and Leave a Group](../join-and-leave-a-group/) for what the applicant sees.

## Import members from a CSV

If you can manage a group's members, you can add many people at once from a CSV file. Import is available on an existing group's **Members** tab, in **Edit Group → Add Members**, and on the **Add Members** step when you create a new group. It does not send invitations or create groups. **Import members** has two tabs, **Upload CSV** and **Paste emails**. If you only have email addresses, see [Paste emails instead of a CSV](#paste-emails-instead-of-a-csv).

### Import from the Members tab

1. Open the group and go to its **Members** tab.
2. Select **Import Members**, after **Add Member** on the right of the member filter pills. The button becomes available after the complete member roster and pending invitations finish loading. If the roster fails, use **Retry** in its error message. Import also refreshes both lists before opening the dialog; if either fresh list cannot be loaded completely, no import opens and you can try again. While an import for the group is running or its report is kept, the button reads **View import progress** or **View import report** and reopens it instead of starting another import.
3. Select **Download template**. The template contains only the columns that apply to this group. Open **Column reference** to see which columns are required and the complete accepted role and appointed-by values.
4. Fill in one member per row and save the file as **CSV UTF-8 (comma delimited)**. Column order and capitalization don't matter, and spaces, hyphens and underscores in column names are ignored, so `First Name` matches `first_name` and `E-mail` matches `email`. Columns the import doesn't use are ignored and listed in a notice above the preview.
5. Select **Choose CSV file**. Nothing is added yet — you see a preview of every row first.
6. Review the preview. Each row is **Ready**, **Invalid**, or **Skipped**, and invalid rows list their problems. Select a status pill above the table, such as **Invalid (3)**, to show only those rows, or **All** to show every row again. Invalid rows don't block the import: they are skipped and nothing is sent for them. To fix them, select **Download invalid rows** to save a CSV with their original values and an **errors** column describing each problem, or correct your file and choose it again. You can also remove a row from the preview.
7. Optionally select **Send notification emails to added members**. Notifications are off by default for imports, unlike **Add Member**.
8. Select **Add _N_ members**. If the file has invalid rows, the button says how many are skipped, for example **Add 27 members (skip 3 invalid)**. Rows are added in batches, one batch at a time. While the import runs, each row shows **Not yet submitted**, **Adding…**, or **Pending** until it settles. A small spinner beside **Importing members…** shows activity, with an **_X_ of _Y_ processed** count that updates as batch results arrive. Processed rows include added, skipped, and failed outcomes; check each row's status to see whether it was added. During automatic recovery, the spinner and **Importing members…** remain visible, with **Waiting for the service. We'll retry automatically.** beneath them. No action is needed from you; the count stays unchanged until more results are confirmed. A retry run preserves **Outcome unknown** for an unconfirmed earlier attempt until that row is sent again.

Status filters stay available while the import runs and in the results. If the selected status no longer has rows, the table returns to **All** and keeps showing all rows until you select another status.

### Paste emails instead of a CSV

1. Open **Import Members** (on the group's **Members** tab, or on the **Add Members** step when you create or edit a group) and select the **Paste emails** tab. Switching tabs keeps what you had on each one.
2. Paste up to 1,000 addresses, separated by commas, semicolons, spaces or new lines. `Name <email>` entries keep the name you give. Repeated addresses are listed once, and anything that isn't an email address is reported and left out.
3. Optionally select **Send notification emails to added members**. Notifications are off by default.
4. Select **Preview**. LFX fills in first and last names it can find, first from members of groups and meetings you can see, then from the person's LF account. Each name is labeled **Typed**, **Existing record** or **LF account**, so check them before adding anyone.
5. For rows still missing a name, type the **First name** and **Last name** in the table. A row becomes **Ready** once it has both. Rows left without both names are not added; **Download rows missing names** saves them as a CSV you can fill in and import later.
6. Select **Add _N_ members** (or **Import _N_ members** while creating or editing a group).

A pasted list can't carry a company, so for groups with voting or a business email requirement use a CSV. Names aren't looked up while impersonating, and members can't be added in bulk then.

### Keep working while an import runs

You don't have to wait in the dialog. While rows are being added, select **Continue in background** (or press Escape) to close it. The import keeps running while you use other pages in LFX, as long as the browser tab stays open. Refreshing or closing the tab, or restarting the browser, interrupts the import and discards its report, although batches already sent may still be added. Your browser may ask you to confirm before you leave the tab while an import is running.

- **Members tab:** a message above the member list shows the import's progress with confirmed counts, for example **Importing members from CSV: 25 of 30 processed**, or that it is stopping. During an automatic retry wait, it keeps saying **Importing** and adds **Waiting for the service. We'll retry automatically.** Select **View progress** to reopen the dialog where it is; reopening never sends rows again or restarts the import. **Add Member**, filters and the rest of the page stay available.
- **Groups list:** in the list view, under the group's member count, **Importing _X_/_Y_**, **Stopping import** or **View import report** appears. **Importing _X_/_Y_** stays visible during automatic retry waits; the count updates only when more results are confirmed. Select it to open the progress or report without opening the group. If your Groups page has the redesigned layout, select **List view** to find the same entry in its **Members** column. The **Card view** of your groups does not show it; use the group's **Members** tab instead. The member count itself only changes once LFX confirms the new members.
- **When it finishes:** a notification names the group and says whether the import completed, partly completed, finished without adding members, failed with no members added, stopped, or has outcomes that are unknown. The member list and the Groups list refresh on their own, including when you return after the import finishes. The Groups list keeps its rows visible during these refreshes. Confirmed new members may take a moment to appear; a report with no confirmed additions does not promise new members.
- **Reports stay until you dismiss them:** the Members tab message then shows the outcome with **View report** and **Dismiss report**, and **View import report** stays in the Groups list view. Closing the report only hides it. **Dismiss report** clears it so you can start a new import into that group; if some rows could still be retried or have an unknown outcome, you are asked to confirm first. Dismissing never removes members who were already added.

One import can run per group at a time; imports into different groups run independently. Import progress and reports are visible only to you, in the tab where you started them, and only while you can still manage the group. If you sign out, switch accounts, or lose permission to manage the group, the import stops sending new rows and its report is removed. Starting, switching or stopping impersonation in this tab also discards its imports and reports, even if the impersonation change fails or the page does not reload; batches already sent may still be added. Imports while creating or editing a group are not affected: they still wait for **Done** or **Update Group**.

### Fix and re-import downloaded rows

The invalid-rows download keeps the group's template columns plus any other known columns supplied on invalid rows, including voting values that must be cleared for a non-voting group. The **errors** column describes the problems; it is ignored on re-import, and validation runs again against the corrected member values.

Keep the **lfx_import_encoding** column and its **text-v1** values unchanged. To prevent spreadsheet formulas without changing member identities, formula-leading values and values already starting with **lfx-text:** have one **lfx-text:** safety prefix added. Keep that first prefix when editing the value after it. For example, **lfx-text:+person@example.com** is restored to **+person@example.com** on import, not to an address with an extra apostrophe. Other values, including literal apostrophes, are unchanged.

Correct the member values, save as **CSV UTF-8 (comma delimited)**, and choose the downloaded file again. You do not need to remove **errors** or the encoding column. An unsupported or missing encoding value is rejected rather than guessing how to restore the values.

### Import while creating or editing a group

1. When creating a group, select **Create Group** on the **Settings** step to reach **Add Members**. When editing, open **Edit Group** and go to the **Add Members** step.
2. Select **Import Members** alongside **Invite by email**, **Add with details**, and **Add myself**. To add yourself instead, see [Add Members](../create-committee/#step-4-add-members).
3. Download the template or choose a CSV file, then review the preview. Required company and voting fields reflect the group's current settings in the form.
4. Optionally select **Send notification emails to added members**. Notifications are off by default for imports; this choice is retained when you edit staged members or move between steps.
5. Select **Import _N_ members**. As on the Members tab, invalid rows are skipped and the button says how many, for example **Import 27 members (skip 3 invalid)**; use **Download invalid rows** to fix them later. The dialog closes and the imported members appear in the editable list with a **New** badge. Nothing has been saved yet; you can edit or remove them before saving.
6. Select **Done** (when creating) or **Update Group** (when editing) to save the pending member additions along with your other changes. Imported members are saved in batches after your other member changes. If the service asks to slow down, saving pauses and resumes automatically, up to three times. A cooldown longer than two minutes stops automatic recovery. Wait until that cooldown ends before trying again; selecting **Done** or **Update Group** again does not send imported members early. Cancelling the CSV preview, selecting **Skip For Now**, or leaving without saving does not add those members or revoke their invitations. When creating, the group itself has already been saved; only the pending members are discarded.

**Done** and **Update Group** stay unavailable while member or group details are loading or could not be loaded. No pending changes are submitted in that state. Once the members step loads successfully, you can save; your staged additions, edits, removals, and invitations remain pending.

People already in the group or already staged in the form are skipped. If someone turns out to already be in the group when you save, they count as saved and a notification says how many; their CSV details are not applied. If a save was interrupted and the retry then finds the person already in the group, they also count as saved, but a separate warning says their CSV details may not have been applied and asks you to review their pending invitations from the **Pending** tab, because they are not revoked automatically. The form reports totals in a notification rather than the Members tab's per-row results. Members that could not be saved stay in the list, so you can select **Done** or **Update Group** again to retry them. Occasionally a person counted as already in the group also stays in the list; a retry skips them again. If that person's earlier addition could not be confirmed, the warning to review their pending invitations remains on later saves while they stay in the list, including when you moved back to Settings during saving. If this wizard already confirmed that it added the person, later retries do not show the message saying their CSV details were not applied. After an imported member is successfully added, matching pending invitations are revoked. If cleanup fails, a warning directs you to revoke them from the **Pending** tab; the added member is not resubmitted when you retry other failed changes.

### What the CSV needs

- `email`, `first_name`, and `last_name` columns are always required. Every new member needs both names, even if they already have an LF Account. Names cannot be empty or whitespace-only and can be up to 100 characters each. `email` must contain one valid email address, not a comma- or semicolon-separated list. Job title, LinkedIn profile, role and its dates, and appointed by are optional.
- Groups with voting or a business email requirement need `organization_name` and a full `https://` `organization_website` for every row. In any group, if you give one of the two you must give both.
- Voting groups also need `role` and `voting_status` (Voting Rep, Alternate Voting Rep, Observer, or Emeritus) for every row. Leave the voting columns empty for groups without voting.
- Dates use `YYYY-MM-DD`, and an end date cannot be before its start date.
- A file can have up to 500 member rows and be up to 5 MB. Split larger lists into several files.
- Role, voting status, and appointed by values are not case-sensitive, and extra spaces are ignored: `chair` is read as **Chair**. Ready rows in the preview show the value that will be saved.
- If a file isn't saved as UTF-8 (for example, Excel's **CSV (Comma delimited)**), it is read as Windows (Western European) text and a notice says so. Check that names with accents look right in the preview before adding anyone.
- Usernames, member status, and group permissions can't be set from a CSV. Imported people get standard member access; change permissions afterwards from the member's **Edit** option.

### Members-tab results and retry

- People already in the group, and repeats of an email earlier in the file, are skipped and left unchanged. Emails are compared without regard to capitalization or surrounding spaces.
- After the import, each row shows **Added**, **Skipped**, **Failed**, **Outcome unknown**, or **Not yet submitted** with the reason. Skipped invalid rows stay listed as **Invalid**, and **Download invalid rows** is still available. Select a status pill, such as **Failed**, to show only those rows. Select **Retry _N_** to send the **Not yet submitted** rows, unresolved attempts and any failed rows that can still succeed. Added and skipped rows are never resubmitted, and rows the service rejected as invalid are not retried — fix them in the file and import it again.
- If the service asks the import to slow down, or a batch hits a temporary problem, the import waits and retries on its own, up to 3 times per run. Rows awaiting an automatic retry show a neutral **Pending** status; no action is needed while **Importing members…** remains visible. A server cooldown longer than two minutes stops automatic recovery rather than retrying early; the dialog shows the earliest retry time. **Retry** stays unavailable until a known cooldown ends, even after **Stop import**. The cooldown notice disappears and **Retry** becomes available when the wait ends. Once automatic recovery is exhausted, review the outcomes before retrying.
- Select **Stop import** at any time during the import to end it. While rows show the **Pending** status and the import is waiting for an automatic retry, the import stops right away. Otherwise the button shows **Stopping…** while the batch already being sent finishes, and later rows are not sent. Rows that were never sent stay **Not yet submitted**. A submitted row whose response was lost stays **Outcome unknown**, not Failed or Added; review the refreshed roster before retrying.
- When recovery finds an existing membership, the row is **Skipped**, not proof that this import added the person or applied the CSV details. Review the existing member and any pending invitation; skipped rows do not trigger invitation cleanup.
- If your session expires, you lose permission to manage the group, or the group can no longer be found, the import stops with the next step to take, and rows that were not sent are marked **Not yet submitted** so you can retry them later.
- If an added person had a pending invitation, it is revoked. If that cleanup fails, the person is still added and the row says so; revoke the invitation from the **Pending** tab. Session, permission, and missing-invitation errors during cleanup also stop new member requests, but never resubmit the members already added. The error appears immediately, even while other invitation cleanup requests finish; **Stopping…** is reserved for selecting **Stop import** yourself. A cleanup that is rate limited only adds the warning and does not stop the import.
- Select **Close** to hide the report and return to the roster. The roster refreshes when the import finishes, whether or not the dialog is open, and the finish notification appears once for each import or retry. The report stays available from the Members tab and the Groups list view until you select **Dismiss report**.

## Delete a group

Managers can delete a group themselves.

1. Open the group and go to the **Settings** tab.
2. In the **Danger Zone** at the bottom, select **Delete Group**.
3. Confirm in the **Delete Group** dialog.

Deleting permanently removes the group and its associated meetings, votes, surveys, and member records. It cannot be undone, so confirm that you have the right group first.

## Switch context

Groups are scoped to a project or foundation. Use the lens switcher at the top of the left sidebar to change between your **Home** (Me), **Foundation** or **Projects** views, and the context picker under it to change the project or foundation. The list updates to match the selected context.

## Related

- [Create a Group](../create-committee/) — steps to create a new group
- [Group Settings](../group-settings/) — join mode, mailing lists, features, and deletion
- [Group Overview and About](../group-overview-and-about/) — the first two tabs
- [Votes](../../votes/) — run polls for group decisions
