---
title: What's on each dashboard
description: The sections and cards on the Home, Foundation and Projects dashboards — Meetings, My Pending Actions, Recent Progress, Foundation Health, My Foundations and Projects, Marketing Overview, company involvement, Quick links and the staff card.
audience: [all]
product_area: Dashboards
tags: [dashboard, home, me, foundation, project, recent progress, foundation health, quick links, staff, roles, pending actions, meetings]
last_updated: 2026-12-29
intercom_collection: Dashboards
---

Each lens opens on a **Dashboard**, and what it shows depends on the lens and your roles. This article lists the sections on each one. For the lenses themselves, see [Dashboard overview](../).

## Home dashboard (Me lens)

The Me lens is labelled **Home** in the sidebar. Its dashboard opens at `/` and looks different depending on whether LFX detects one role for you or more than one.

### Confirm your name and company

If your work history has no current job, a **Confirm your name and company** card appears at the top of the Home dashboard. It never blocks the page.

- Check your first and last name, search for your company, and enter your job title and start date. **Save** adds it to your [work history](../../account/work-history/) as your current job.
- If you have no company, select **Individual / no company**, then **Save**. Only your name is saved, and the card does not come back.
- **Not now** hides the card for 30 days. **Don't ask again** hides it for good.

These choices are remembered in your browser, so the card can appear again on another device. The card does not appear while someone is impersonating you.

### If you have one role

1. **Meetings**: your **Next Meeting** and **Last Meeting**, with **View all** links to the Meetings page. See [Navigate Your Dashboard](../navigate-dashboards/#me-lens) for paging through upcoming meetings.
2. **My Pending Actions**: things waiting for you, such as votes, surveys, meeting RSVPs and join requests. Select **View all** to open them in a drawer.
3. One of:
   - **Foundation Health**, if you are a board member or executive director. It shows the foundation you last selected in the Foundation lens. See [Foundation Health Metrics](../foundation-health-metrics/).
   - **Recent Progress**, if you are a contributor or maintainer. See [Recent Progress](#recent-progress) below.

The line under the title names your role and projects, for example "Your contributor activity on _project_" or "Your maintainer activity across 3 projects."

### If you have more than one role

If you hold several kinds of role, for example a board seat and a maintainer role, the dashboard reads "This is a collection of your activities across all roles, foundations, and projects." It shows:

1. **Meetings**
2. **My Pending Actions**
3. **My Foundations and Projects** (or **My Foundations** or **My Projects** if you only have one kind). It starts with summary tiles:
   - **Foundations** and **Projects**: how many you are involved in, with a breakdown by role, such as "Executive Director (1), Board Member (2)"
   - **Surveys Open**: your surveys that are still open
   - **Meetings This Week**: meetings from the start of this week (Sunday) to its end

   Then a table of each foundation and project you are involved in:

   | Column        | What it shows                                                                                                                                                  |
   | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | **Name**      | The foundation or project. Foundations show their number of projects and members; projects show their foundation                                               |
   | **Type**      | **Foundation** or **Project**. Shown only when you have both                                                                                                   |
   | **Your Role** | Your highest role there, such as **Executive Director**, **Chair**, **Director**, **Maintainer** or **Contributor**. Hover it to see the activity LFX detected |
   | **Voting**    | Your board voting status, such as **Voting Rep**, **Alternate Voting Rep** or **Observer**                                                                     |

   Foundations are listed first. Select a row to open that foundation in the Foundation lens or that project in the Projects lens.

This view does not include Recent Progress or Foundation Health. Open a foundation or project from the table to see them.

## Foundation dashboard

The Foundation lens dashboard (`/foundation/overview`) is headed with the foundation's name, such as **_Foundation_ Overview**.

**Board members**, and anyone else in the Foundation lens who is not an executive director or Linux Foundation staff, see:

1. **Foundation Health**: the foundation's health cards. See [Foundation Health Metrics](../foundation-health-metrics/).
2. **Meetings** for the foundation, and **My Pending Actions**.
3. **_Company_'s Involvement**: how your company takes part in the foundation. See [Company involvement in a foundation](../company-involvement/).
4. On the right, **Quick links** and **Foundation Staff**.

**Executive directors** see the same sections, with **Marketing Overview** after Foundation Health. Marketing Overview is a row of marketing cards for the foundation. Filter them with **All**, **North Star** and **Brand**, and select a card to open its detail panel when it has one. For a fuller view, see [Campaign Impact](../campaign-impact/).

**Linux Foundation staff** see **Foundation Health** and **Marketing Overview** only.

## Projects dashboard

The Projects lens dashboard (`/project/overview`) is headed with the project's name, such as **_Project_ Overview**. It shows:

1. **Recent Progress** for the project. See [Recent Progress](#recent-progress) below. For a project that is still in formation, the **Project in formation** block takes its place. See [Project in formation](#project-in-formation) below.
2. **Meetings** for the project, and **My Pending Actions**.
3. On the right, **Quick links** and **Project Staff**.

## Project in formation

While a project is in formation, its Projects dashboard shows a **Project in formation** block instead of Recent Progress, and a **FORMATION** tag next to the project name. Everyone who can open the project sees it. A project that has left formation (Disengaged) shows Recent Progress again, keeps the **FORMATION** tag, and has a **Formation** card on the right.

The block shows:

- The project's formation stage, such as **Engaged**, and the stage strip beneath it.
- **Expected launch**, when you are allowed to read the project's settings, with how far away it is under the date, such as **In 14 weeks**. It turns amber within 30 days, and reads **Overdue** for a past date on an **Engaged** project.
- **Formation Lead**, for the formation team and Linux Foundation staff only.

Some parts depend on who you are:

- The formation team sees a [Formation status](../formation-pipeline/#formation-status) card with the formation committee's weekly brief and its action items (where the Weekly Brief is available; those who can edit the group can generate and email the brief there), a company list under the block, and, when they can also edit the project, a pencil icon (**Edit formation details**) next to the block's heading. It changes the stage, Formation Lead and legal entity, and sets which committee and mailing list the company list reads. Saving is not available while you are impersonating another user.
- People who can read the project's settings see a people card on the right. If you can edit the project, it has an **Invite** button.

## Recent Progress

**Recent Progress** is a row of metric cards. Use the arrows to scroll through them. The cards are for reading only and do not open a panel.

On the Home dashboard, contributors see their own activity:

| Card                     | What it shows                                 |
| ------------------------ | --------------------------------------------- |
| **Active Weeks Streak**  | Your current streak of weeks with activity    |
| **Pull Requests Merged** | Your pull requests merged in the last 30 days |
| **Code Commits**         | Your commits in the last 30 days              |

On the Projects dashboard, and on the Home dashboard for maintainers, the cards show the selected project. Filter them with **All**, **Code** and **Project Health**:

| Card                             | Group          | What it shows                                                                                      |
| -------------------------------- | -------------- | -------------------------------------------------------------------------------------------------- |
| **Open vs Closed Issues Trend**  | Code           | The issue resolution rate. Hover for opened, closed and median time to close                       |
| **PR Review & Merge Velocity**   | Code           | Average days to merge. Hover for pull requests merged, average reviewers and pending pull requests |
| **Code Commits**                 | Code           | Total commits                                                                                      |
| **Contributors Mentored**        | Project Health | Total contributors mentored                                                                        |
| **Unique Contributors per Week** | Project Health | Active contributors. Hover for new and returning contributors                                      |
| **Health Score**                 | Project Health | The average health score                                                                           |

## Quick links

**Quick links** on the Foundation and Projects dashboards offers shortcuts to create things for the foundation or project you are viewing:

- **Create meeting**, if you can create meetings there
- **Create group** and **Create mailing list**, if you can edit the foundation or project

You see only the links you are allowed to use. If you can use none of them, the section is hidden.

## Foundation Staff and Project Staff

The staff card lists the Linux Foundation staff who support the foundation or project, each with a role such as **Executive Director** or **Program Manager** and a **Send email** button. A role with nobody assigned shows **Not Set**. If you can edit the project, select a name or **Not Set** to change it. The search covers people in groups you can see, by name, LF username or email; if the person isn't listed, select **Enter details manually** to enter their email. Some roles show **Managed in PCC/Salesforce** and can only be changed there.

Saving a change on the staff card, or sending an invitation from the people card, is not available while you are impersonating another user: the dialog says so and the button is disabled.

## Related

- [Dashboard overview](../) — lenses and who can see each one
- [Navigate Your Dashboard](../navigate-dashboards/) — switch lenses and change project or foundation
- [Foundation Health Metrics](../foundation-health-metrics/) — the Foundation Health cards
- [Company involvement in a foundation](../company-involvement/) — the company involvement cards
