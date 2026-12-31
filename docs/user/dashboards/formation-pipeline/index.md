---
title: Formation pipeline
description: See every project the formation team is bringing into The Linux Foundation, by stage, and filter, sort and export the list.
audience: [all]
product_area: Dashboards
tags: [formation, pipeline, formations, stages, draft, exploratory, engaged, on hold, archived, formation lead, foundation, csv, export]
last_updated: 2026-12-31
intercom_collection: Dashboards
---

The **Pipeline** tab lists every project the formation team is bringing into The Linux Foundation, one row per project, by stage. Formation team members see all of it; Linux Foundation staff see a read-only version without Draft and Confidential projects.

## Who can see it

Formation team members see the **Pipeline** tab on the **Formations** page when The Linux Foundation is the selected foundation. It is the first tab and the one that opens by default; **Project proposals** is the other. Linux Foundation staff outside the formation team see a read-only version (below). Everyone else does not see the Formations entry in the sidebar, and opening the page sends them to the foundation overview. The Formations feature must also be enabled for your account.

### Linux Foundation staff

Linux Foundation staff who are not on the formation team also see the **Pipeline** tab. They do not see the **Project proposals** tab. Their view is read-only and leaves out **Draft** and **Confidential** projects entirely: those projects do not appear in the rows, the stage pills, the stat cards or the CSV export, and a line above the table says "Draft projects are visible to the formation team only." The view opens on Exploratory, Engaged and On hold. Contractors are not Linux Foundation staff and do not see the tab.

## What you see

Each row is a project that has not become Active yet, or that has left the pipeline:

| Column                | What it shows                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Project**           | The project name, with its foundation underneath. The foundation is the nearest foundation above the project, which is not always its direct parent.                                                                                                                                                                                                                                       |
| **Stage**             | **Draft**, **Exploratory**, **Engaged**, **On hold**, **Disengaged** or **Archived**.                                                                                                                                                                                                                                                                                                      |
| **Expected launch**   | The announcement date, with how far away it is, such as **In 8 days** or **In 9 weeks**. A launch within 30 days is amber. A past date on an **Engaged** project reads **Overdue**, also in amber. A past date at any other stage shows on its own. The dashboard's **Project in formation** block and **My Formations** follow the same rule. **Not set** means no date has been entered. |
| **Formation lead**    | The formation lead for the project. Hover over the name, or tab to it, to see the email. **Not set** means no lead has been entered yet. Leads fill in as the formation lead field is rolled out.                                                                                                                                                                                          |
| **Formation date**    | When the project was formed, if set.                                                                                                                                                                                                                                                                                                                                                       |
| **Legal entity**      | The legal entity name, if set.                                                                                                                                                                                                                                                                                                                                                             |
| **ED / PM**           | The executive director and the program manager. **Not assigned** and **No PM yet** mean the role is empty.                                                                                                                                                                                                                                                                                 |
| **Opportunity owner** | The opportunity owner, if set.                                                                                                                                                                                                                                                                                                                                                             |
| **Updated**           | How long ago the project was last updated.                                                                                                                                                                                                                                                                                                                                                 |

The test projects used for development, and anything under them, are left out of the list, the counts and the export.

Select a column heading to sort by it. Select it again to reverse the order. The list opens sorted by **Expected launch**: upcoming dates first, then past dates, then **Not set**.

Select a project name to open it. Every project opens its own dashboard. While the project is in formation (Draft, Exploratory, Engaged, On hold or Confidential), the dashboard starts with a **Project in formation** block that shows the project's stage, the expected launch date and the Formation Lead (when you can see them), above a strip that marks the current stage: Draft, Exploratory, Engaged, then Active. The formation team also sees a [Formation status](#formation-status) card and the companies involved in the project, and can edit the formation details there: stage, Formation Lead and legal entity. Anyone with admin access to the project also gets an **Other fields in admin tool** link in the block. The block replaces the header subtitle and the Formation card in the right column, so the stage is shown once. Once the project is Active, Disengaged or Archived, the block goes away and the subtitle and Formation card return (Active and Archived projects show neither). Old links to the separate formation page open the project dashboard. After you save a stage change, the dashboard reads the project again; if that read fails because of a network or server problem, the dashboard keeps the last loaded details and shows a warning with **Retry**.

While a project is in formation, anyone who can open the project sees this dashboard, including from a Pipeline link or an old formation link. That is true even if you do not have the **Projects** lens: the page lists that project's meetings (without the **View all** link), and the menu stays as it was. Once the project leaves formation, you see your usual dashboard again.

## Stages and the stage pills

The pills above the list choose which stages you see:

- **In pipeline** is the default. It shows the projects the team is actively working: **Draft**, **Exploratory**, **Engaged** and **On hold**. (Linux Foundation staff see the same stages without Draft and Confidential; see [Linux Foundation staff](#linux-foundation-staff).)
- **All** shows every stage, including **Disengaged** and **Archived**.
- **Draft**, **Exploratory**, **Engaged**, **On hold**, **Disengaged** and **Archived** each show one stage. The number in brackets is how many projects are in it. **Disengaged** and **Confidential** appear only when they have projects. (Linux Foundation staff see the same stages without Draft and Confidential; see [Linux Foundation staff](#linux-foundation-staff).)

**Draft** is the name the formation team uses for a project that has been created but not yet explored. The formation record and **My Formations** use the same name. The **Archived** card reads **No longer active**: many archived projects launched before they were archived.

The cards above the pills show the same stages. Select a card to filter by that stage, and select it again to return to **In pipeline**. The **Engaged** card also tells you how many launch in the next 30 days.

## Filter and search

- **Foundation** narrows the list to one foundation and everything beneath it. The choices come from the foundations your projects sit under. Select **All foundations** to clear it. The counts on the pills and cards follow the foundation.
- **Foundation type** narrows the list by the project's direct parent. **Directly under LF** projects have The Linux Foundation as their parent, which is where new foundations and directed funds sit. **Under an existing foundation** projects have another project as their parent. **No parent yet** projects have none. Select **All projects** to clear it. The counts follow it, and it works together with the stage, foundation and search.
- **Technical activity type**, **Technology** and **Industry** narrow the list by the classification set on each project. Each is a multi-select: pick one or more values, and a project stays when it has **any** of the values you picked in that filter. Used together, a project must match every filter you set. The values listed are the ones present in the projects you are looking at, sorted, each with the number of projects that have it; they follow the stage, foundation, foundation type, search and the other two filters. A project can have several values, or none: while any of these three filters is set, projects with no value for it are hidden, and they all show again when you clear the filters. The counts on the pills and cards follow them.
- **Search projects** matches part of a project name, whatever the case. The counts follow your search.

If your filters hide every project, the list says so and offers **Reset filters**.

Your stage, foundation, foundation type, classification filters, search and sort are kept in the page address, so you can bookmark a view or send the link to a colleague and they see the same list. Leaving the **Pipeline** tab clears them.

## Export the list as a CSV

Select **Export CSV** to download the projects you are looking at, across all pages, with the same columns in the same order. The file is named `formation-pipeline-` followed by today's date. **Formation lead** is one column, and **ED** and **PM** are separate columns in the file. Three columns at the end, **Technical activity type**, **Technology** and **Industry**, list each project's values separated by a semicolon. It opens in Excel with names in any language.

## Formation status

Where the group Weekly Brief is available, formation team members see a **Formation status** card in the **Project in formation** block, under the stage strip. It shows this week's brief from the project's formation committee under **Launch status summary**, with the action items found in it in a second card. You can generate and email the brief from here; editing it and sharing it to Slack stay on the group's page.

Which group the card reads:

- The committee picked as the **Formation committee** (see [Choose the committee and mailing list to read](#choose-the-committee-and-mailing-list-to-read)).
- With none picked and only one group on the project, that group, labelled **the only group on this project**.
- With several groups and none picked, the card asks you to pick one in **Edit formation details**.
- With no group yet, it says so, with a **Create group** link if you can edit the project.

The card shows the brief's text, the week it covers, whether it has been edited or approved, the sources it names and when it was last updated. Above the text, a status line reads the brief as **On track**, **At risk** or **Off track**, with a count of risks and a one-line headline. The brief and the status line are written by AI, so check them before passing them on. When the status line cannot be worked out, it is left out.

**Action items** are picked out of the brief by AI and split into **Linux Foundation** and **Community members**, by the role suggested to own each one. They are suggestions: there are no checkboxes, due dates or named owners.

The card also says when the brief was emailed to the group, and whether it has changed since. A share to Slack is not recorded, so **No email share on record** does not rule one out.

### Generate and email from the card

If you can edit the group:

- **Generate brief** writes this week's brief. Once there is one, the refresh icon next to the title regenerates it, replacing any edits. Weekly generation limits are the same as on the group's page. The card checks for the result for a short while; if it takes longer, select **Refresh**.
- **Email to group** sends the brief to all members of the group after you confirm. You also need to be able to edit the group's project, and the group needs a mailing list; otherwise the button is disabled and the card says why.

While you are viewing as someone else, both are done as you. The buttons follow the access of the person you are viewing as, and the action also needs that access on your own account.

**Edit in group** takes you to the group's page. If you cannot edit the group, the link reads **Open in group** and there are no Generate or Email buttons. Members of the group do not see this card. If the brief cannot be loaded, or you do not have access to it, the card says **Formation status is not available right now**.

## Companies involved in a project

Open a project from the pipeline and, below its items, formation team members see **Companies involved in this project**. It lists every company found in the project's committees, its last six past meetings and its mailing lists, one row per company, with six counts above the table: companies involved, fully signed, not an LF member yet, on the mailing list, attending meetings and LF members.

Each row shows the company, where it was found (**Committee**, **Meetings**, **Mailing list**, **From profile**, **From email domain**), how many of its people are subscribed to the project's lists, how many of the last six meetings someone from the company attended, its enrollment in the project and its LF membership. Companies are matched by their account when one is known and otherwise by name, ignoring case, punctuation and endings such as Inc or LLC, so two differently spelled names show as two rows.

When a committee member has no company on their record but has an LFX account with a current, confirmed job in their work history, they are counted under that employer. A company found only this way also shows **From profile**. A job with an end date, or one the person has not confirmed, is not used, and a change to someone's work history can take about 15 minutes to show. Their employer is used only when their public profile shows a company: the profile must be public and **Personal information** must be on (see [Public profile settings](../../profile/public-profile-settings/)). Profiles are private until someone makes them public, so otherwise the person is matched by email domain. A visibility change applies after the public profile is next regenerated, and can take about 15 more minutes to show.

Anyone else with no company on their record (and no employer found this way), whether a committee member, subscriber or attendee, is counted under the company their email domain belongs to, if it is a known one. A company found only this way shows **From email domain**. Check both, and if one is wrong, set the person's company on their record. Nothing is saved to the record for you. Personal addresses (for example Gmail or Outlook) are never matched by domain. A record that says **Individual - No Account** counts as having no company, so that person is matched in the same way. A company found by domain is shown by its name on file; when there is none, the row shows the domain itself with a note that the company name is not on file. On a project with many people or domains, or when a lookup is slow, some may be missing, or counted by email domain instead of their profile, for now. The section then says **Still finding companies for N members**, so treat the list and counts as incomplete. Select **Retry** to look again; each try picks up more, and the message goes away once no lookup is left unfinished. A CSV exported while either message shows has `partial` in its file name. A company domain that was recently added to the company records can take up to a day to be recognized.

The Linux Foundation is left off the list, and LF staff are not counted.

**Enrollment** shows **Fully signed**, with the purchase date when there is one, when the company has an Active, Purchased or At Risk membership of the project. It shows **Not applicable** when the project is unfunded, supported by its parent project, or has a funding model without membership. Otherwise it shows a dash; the section does not yet know whether a company has started enrolling.

LF membership shows **Member** or **Not a member** from the company's account record, and a dash when that is not known: a company with no account, a record that could not be loaded, or one you do not have access to. A dash does not mean "not a member".

A count is hidden when the information behind it could not be loaded in full. If a read is cut short, the section says **Some enrollment or membership details could not be loaded**; select **Retry**.

When the formation team has marked the project's formation committee, the section reads only that committee; when it has marked the formation mailing list, it reads only that list. A source with no marker, or whose marker matches nothing on the project, reads all of its committees or mailing lists. The section itself is read-only; to choose the markers, see below.

### Set the Formation Lead

Formation team members who can edit the project set the Formation Lead from the project dashboard. Next to the **Project in formation** heading, select the pencil icon (**Edit formation details**). Under **Formation Lead**, search for a person and pick them, or select **Enter details manually** and type the name and email of a contact who does not have an LFX account. To clear the lead, use the clear button in the search box (or empty both typed fields). Select **Save changes**.

The block shows the new lead right away. The pipeline list reads the project's search index, so it can take a short while to show it; the admin tool is updated by sync, which also takes a short while. While you are impersonating another user, the drawer says editing is not available and **Save changes** is disabled, so nothing in it can be changed.

### Choose the committee and mailing list to read

Formation team members who can edit the project set the markers from the project dashboard. Next to the **Project in formation** heading, select the pencil icon (**Edit formation details**) and use the **Formation committee** and **Formation mailing list** pickers. Each lists only the project's own committees or mailing lists, and **Not set** goes back to reading all of them. Select **Save changes** to apply the markers together with any other change in the drawer. If one part saves and the other fails, the drawer stays open and says which one saved, so you can retry the other.

The companies table reads the markers from the project's search index, so it can take a short while after you save before it shows the new source. Reload the page to see it.

Search by company, filter by where a company was found or by LF membership (**LF members** or **Not a member**), and use **Export CSV** to download the rows you are looking at (company names and counts only). Only formation team members see this section; everyone else sees the page without it.

## On a phone

Below 600 pixels wide the table becomes a list of cards, with the stage pills scrolling sideways. Each card shows the stage, expected launch, formation lead and ED / PM. Select **Load more** to see further projects. **Export CSV** is an icon button.

## My Formations

**My Formations** (under **Me**) lists the projects in formation that you are part of, across all foundations and projects. A project is listed while it is in **Draft**, **Exploratory**, **Engaged** or **On hold**, and when you hold a direct role on it (for example as its executive director or program manager) or sit on one of its groups.

Each row shows the project, its stage, its expected launch date and the date of its next meeting, or **No meeting scheduled**. The soonest launch is first. Select a project name to open the project. Use the stage tabs and the search box to narrow the list.

The formation team and Linux Foundation staff also see a link to the **Pipeline**, which lists every project in formation. If you are on the formation team or staff and hold no formations yourself, that link is all the page shows.

A project whose formation lead is the only link to you is not listed yet; ask the formation team to add you to the project or one of its groups.
