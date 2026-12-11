---
title: Foundation Projects
description: See every project in a foundation with its groups, channels, maintainers, stars, contributors and recent commits, and open any project in the Projects lens.
audience: [all]
product_area: Dashboards
tags: [dashboard, foundation, projects, groups, channels, maintainers, contributors, commits, insights]
last_updated: 2026-12-07
intercom_collection: Dashboards
---

The **Projects** page in the Foundation lens (`/foundation/projects`) lists every project in the foundation you selected. Each row shows how active the project is and whether it has groups and communication channels set up. Select a project's name to open it in the Projects lens.

## Who can see it

**Projects** appears in the left navigation of the Foundation lens, right after **Dashboard**, for board members, executive directors, Linux Foundation staff and users with a writer role on the foundation. It appears only when the selected foundation has project data. A foundation with no project data does not show the link.

## Open the page

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Switch to the **Foundation** lens and select a foundation in the context picker at the top of the sidebar.
3. Select **Projects** in the left navigation.

If no foundation is selected, the page shows **Select a foundation to view its projects**.

## What you see

The page header reads "All projects under _foundation_. Monitor health, activity, and contributor metrics." Under it are three summary cards:

| Card                          | What it shows                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Total Projects**            | How many projects the foundation has                                                                    |
| **Active (90d)**              | How many of them had commits in the last 90 days                                                        |
| **Active Contributors (90d)** | The active contributors of all the projects added together. Someone active in two projects counts twice |

### The projects table

| Column            | What it shows                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project Name**  | The project, with the date its data was last updated underneath                                                                             |
| **Groups**        | Whether the project has groups. Hover the icon to see how many                                                                              |
| **Channels**      | Whether the project has mailing lists and a chat channel. Hover each icon to see the count, or **Chat configured** / **No chat configured** |
| **Maintainers**   | The number of maintainers                                                                                                                   |
| **Stars**         | The number of repository stars                                                                                                              |
| **Contributors**  | The project's active contributors                                                                                                           |
| **Commits (90d)** | Commits in the last 90 days                                                                                                                 |

The last column has **View on Insights**, which opens the project in LFX Insights in a new tab.

If the foundation has sub-foundations, the page shows one table for each, under the sub-foundation's name. Tables with more than 10 projects are split into pages of 10, 25 or 50 rows.

## Filter and search

- Use the filter pills to narrow the list: **All**, **With Groups**, **Without Groups**, **With Channels** and **Without Channels**. Each pill shows how many projects it matches. A channel is a mailing list or a chat channel.
- Type in **Search projects...** to find a project by name.

The filter goes back to **All** when you switch foundation.

## Open a project

If you can use the **Projects** lens, select a project's name to switch to it and open that project's dashboard. If the name is greyed out with **Project lens unavailable for this row**, the project cannot be opened in the Projects lens.

Access to this page comes from your foundation roles, but opening a project needs the Projects lens, which comes from a project role, such as maintainer or committee member, or project admin access. If your only roles are foundation-level, such as a board seat, executive director or Linux Foundation staff, selecting a name does not open the project and you stay on the Foundation dashboard. Use **View on Insights** to see the project instead. See [Who can see each lens](../#who-can-see-each-lens).

## Messages you may see

| Message                                   | What it means                                                                                                                       |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **No projects match your search**         | No project name matches what you typed. Try another term or clear the search                                                        |
| **No projects match the selected filter** | No project matches the selected pill. Select **All** to see every project                                                           |
| **No project data available**             | There is no project-level data for the selected foundation or group. Select a specific sub-foundation in the context picker instead |

## Related

- [Navigate Your Dashboard](../navigate-dashboards/) — switch lenses and change the foundation you are viewing
- [Dashboard overview](../) — lenses and who can see each one
