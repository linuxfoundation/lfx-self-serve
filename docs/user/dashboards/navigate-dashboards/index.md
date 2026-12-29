---
title: Navigate Your Dashboard
description: How to switch lenses and use the LFX Self Serve dashboard effectively.
audience: [all]
product_area: Dashboards
tags: [dashboard, lens, navigation, company, employer, home, project picker, favorites]
last_updated: 2026-12-30
intercom_collection: Dashboards
---

The LFX Self Serve dashboard adapts based on your roles and the lens you have selected. This article explains how to switch lenses, what each view contains, and how to use the project context switcher.

## Switch lenses

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Find the lens switcher at the top of the left sidebar, under the Linux Foundation logo.
3. Select one of the available lenses: **Home** (the Me lens), **Foundation**, **Projects**, or **Company**. If you can use both Foundation and Projects, they appear as a single **Projects** tab that lists foundations and projects.
4. The dashboard and left navigation update automatically to reflect the selected lens.

The lens switcher appears only when you can use more than one lens.

On a phone or small screen, the lens switcher sits in the navigation menu. Selecting a lens there shows that lens's menu without leaving the page you are on: pick a page, project, foundation, or company from it to switch, or close the menu to stay where you were.

Your lens selection is saved for 30 days. The next time you sign in, the app restores your last-used lens.

If the navigation shows **Some views couldn't load** at the bottom of its menu, select **Retry** below that message to check your available views again. The message is available even when only **Me** and **Company** appear. On a small screen, open the navigation menu to find it. Views already available remain usable while the check runs; any newly confirmed Foundation or Projects access appears without reloading the page. If the check still cannot finish, the message and Retry remain available.

## Me lens

The **Me** lens, labelled **Home** in the lens switcher, is the default view at `/`. It shows your meetings, your pending actions, and either Foundation Health (board members and executive directors) or Recent Progress (contributors and maintainers). If you hold more than one kind of role, it lists your foundations and projects instead. See [What's on each dashboard](../dashboard-sections/#home-dashboard-me-lens).

In the **Meetings** section, the card labelled **Next Meeting** shows the meeting that is about to start, in progress, or coming up first. In the Me lens these are your meetings. In a project or foundation lens, they are that project's or foundation's meetings. When there is more than one upcoming meeting, the card header shows buttons such as **‹ 1 of 3 ›**. Use them to step through up to five upcoming meetings in place, and back again. The label changes to **Upcoming Meeting** once you move past the first one. The buttons are dimmed at the first and last meeting, and pressing a dimmed button does nothing. Switching lens or project, selecting **Retry**, or leaving the page takes you back to the first meeting.

In a project or foundation lens, the **Last Meeting** card also offers **Transcript** when the meeting has one you can open.

If you manage groups, **My Pending Actions** also shows **Join request** rows across all the groups you can manage, with the applicant's email, optional name, and group. Select **View all** to review requests in the Pending Actions drawer. **Approve** asks you to confirm the applicant and group; **Reject** lets you add optional notes. A request disappears only after your decision is saved, and the drawer stays open while the list refreshes. After the final action is resolved, the drawer shows **All caught up!** and stays open until you close it. Users without managed groups or pending requests see no join-request rows.

Navigating to another page does not cancel a confirmed approval or rejection that is already being saved. If join-request discovery is too slow or unavailable, those rows are omitted for that refresh while the other pending-action sources remain available; a later refresh can load them again.

In the Pending Actions drawer, each **Meetings**, **Votes**, **Surveys** or **Other** section has a **Dismiss all** button in its header. Select it and confirm to dismiss every item in that section at once; dismissed items do not come back in this browser. Items still loading their RSVP options are skipped. **Invitations** and **Applications** have no **Dismiss all**, because those items are resolved by accepting or declining, or by reviewing them.

The drawer updates as the list refreshes, including loading RSVP controls for new meeting actions. If RSVP options fail to load, you can still open the meeting page; the card and drawer try loading those options again when a replacement feed arrives. Once the list is empty, the **My Pending Actions** section fades away after you close the drawer.

## Foundation lens

The **Foundation** lens (`/foundation/overview`) is available to board members, executive directors, LF Staff, and users with a writer role on the foundation (including root writers). It shows foundation-level health metrics, meetings and pending actions; see [What's on each dashboard](../dashboard-sections/#foundation-dashboard). **Projects** (`/foundation/projects`), right after **Dashboard** in the left navigation, lists the foundation's projects when the foundation has project data; see [Foundation Projects](../foundation-projects/). Under **Metrics** in the left navigation, executive directors and LF Staff additionally see **Health Metrics** (`/foundation/health-metrics`), **Participating companies** (`/foundation/participating-orgs`, see [Foundation Participating Companies](../foundation-participating-companies/)) and [Social Listening](../../social-listening/) (`/foundation/social-listening`). Board members also see Social Listening when the foundation's board has **Members Can View Social Listening** turned on.

Under **Marketing**, executive directors see [Campaign Impact](../campaign-impact/) (`/foundation/marketing-impact`) and [Campaigns](../campaigns/) (`/foundation/campaigns`). Linux Foundation staff see Campaign Impact with its social listening summary only.

## Project lens

The **Projects** lens (`/project/overview`) focuses on a single project. Select the project you want to view from the project context picker. The view updates to show that project's committees, meetings, votes, and contributor metrics. **Participating companies** (`/project/participating-orgs`) lists the companies contributing to the project. LF Staff see it on every project; executive directors see it for a foundation they direct and for projects directly under it (projects nested deeper don't show the link, though the page itself still opens from its address). Other roles don't see the page. A member company's name links to its membership page when you can open the company in the Company lens; a non-member's name links to its Company lens home when you can open it there; for LF Staff, a company seen only in open source activity links to its [non-member company](../../company/non-member-companies/) page. Any other name is plain text.

## Company lens

The **Company** lens shows your company's membership status and participation across Linux Foundation projects. Its left navigation has **Dashboard**, **Memberships**, **Projects**, a **Company Engagement** section (People, Code Contributions, Events, Training & Certification, Meetings, Groups and, where it applies, Crowdfunding), **ROI Metrics**, **EasyCLA** and **Company Profile**. See [Company](../../company/) for each page. When you pick a company family in the company selector, listed as **All**, the family's name and **Companies** (for example, **All Acme Companies**), the navigation leaves out **Meetings**, **Groups**, **Crowdfunding**, **ROI Metrics**, **EasyCLA** and **Company Profile**, and opening one of those pages' addresses takes you to the family's **Memberships** page. "Company" here means your company or employer, not a project group or committee. Everyone can open the lens, but your company's pages show only if your company has granted you access. See [Who can access this](../#who-can-access-this).

## Switch project context

When you are in the **Foundation** or **Projects** lens, the context picker sits at the top of the left sidebar, under the lens switcher. It shows the selected foundation or project. Select it to open a list you can search, then select a different foundation or project to update the entire page to that scope. If you can use both lenses, filter the list with **All**, **Foundations** and **Projects**.

### Favorites

Select the star next to a foundation or project in the picker to add it to your favorites, and select it again to remove it. Favorites are listed first when you browse the picker, and they follow you to any browser or device you sign in on. Search results keep their usual order. You can favorite up to 200 foundations and projects.

The picker can show a role label, such as **Contributor**, **Maintainer**, **Board Member**, or **Executive Director**, next to a project or foundation. The label reflects your detected involvement and can change which dashboard and cards you see, but it doesn't grant access. What you can create, edit, or manage on a project is set on the project's **Permissions** page. See [Permissions](../../permissions/).

## Drawers and detail panels

Many dashboard cards open a **drawer** (a side panel) when you select them. Drawers show detailed metrics, charts, or related items without leaving the current page. Close a drawer by selecting the close icon or pressing Escape.

## Related

- [Dashboard overview](../) — lenses and who can see each one
- [Committees](../../committees/) — manage your committees from the dashboard
- [What's on each dashboard](../dashboard-sections/) — the sections and cards on each dashboard
- [Foundation Health Metrics](../foundation-health-metrics/) — health cards and the Health Metrics page
- [Foundation Projects](../foundation-projects/) — the projects in a foundation
