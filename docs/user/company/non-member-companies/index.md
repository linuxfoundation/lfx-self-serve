---
title: Non-member companies
description: Find and open a non-member company — a company seen in open source activity that has no company account — as LF staff, what each of its pages shows, and what the messages on a non-member company address mean.
audience: [all]
product_area: Company
tags: [company, org, org-lens, non-member, search, switcher, lf-staff, participating-companies, people, code-contributions, easycla, roi]
last_updated: 2026-12-21
intercom_collection: Company
---

A non-member company is a company seen in open source activity (code contributions in the projects LFX Insights shows) that has no company account at the Linux Foundation. LF staff can find and open non-member companies in the Company lens. Nobody else sees them: for anyone outside LF staff, a non-member company address reads the same as an address that opens no company.

In the company switcher, **Non-member** also labels a company that has a company account but is not an LF member. This guide covers the companies without a company account: the ones seen only in open source activity that LF staff can open here.

## How do I find a non-member company?

You find one with the company switcher search, as LF staff.

1. Select **Company** in the lens switcher.
2. Select the company switcher at the top of the sidebar and type at least two letters of the company's name.
3. Companies with a company account are listed first, as they always are. Below them, up to 20 non-member companies whose name matches are listed, each tagged **Non-member** under its name. A loading line may show for a moment after the other results appear. When only non-member companies match, the list says **No companies with a company account found**.
4. Select a non-member company to open its **Overview**.

Selecting a non-member company does not change the company you have selected in the switcher. While a non-member company page is open, the switcher card shows that company with the **Non-member** tag and no role; when you leave the page, it shows your selected company again. If the list says **Non-member search unavailable**, the non-member list could not be read right now or is out of date; try again later. The other results are not affected.

On a Project lens **Participating companies** page, LF staff can also open a non-member company by selecting its name in the list.

## What does a non-member company page show?

A non-member company page lives at `/company/<company id>`, where the company id is a long identifier of letters, numbers and hyphens. Only the **People** page, the **Commits** tab of **Code Contributions**, the attendee and speaker panels of **Events**, the people panel of **Training & Certification** and the seat-holder panel of **Groups** name the company's people; every other page shows counts. No page has edit, invite or settings controls, and no page shows email addresses or other contact details. Its sidebar offers:

- **Overview** — the same Overview a company with a company account but no membership gets: active contributors, maintainer roles, foundation coverage, event attendees and speakers, training, and the **Foundations and Projects** table. Unlike an account's, that table leaves out of Outside LF a project whose address (slug) an LFX project also uses, and a project LFX Insights has not marked as inside or outside the Linux Foundation. Figures that come from a membership (the **Foundations** count, **Company Role** and **Voting Status**) read **Not available**, because the company has no company account to hold a membership. The Overview has no **View all on Memberships page** link, and its project rows do not open project pages.
- **Projects** — the same Projects page a company with a company account gets, as a read-only list: the company's top 50 projects, Linux Foundation projects and projects outside it (listed under Outside LF, with the same two exclusions as the Overview), with the same columns (health, technical and ecosystem influence, the one-year influence trend, contributors and participants). Project names and counts are plain text. The page has no **Add Project** or **More filters**. The workspace selector and the **Employees** filter are shown disabled, because a company like this has the default workspace only and the page never carries the names of people. Ecosystem influence leaves out memberships and event sponsorships, which only a company account can have.
- **People** — the same People page a company with a company account gets, read-only, with the names, projects and activity counts of the company's people. **All Employees**, **Board**, **Committee**, **Contributors**, **Event Attendees** and **Trainees** list the people the company's activity is credited to, including people matched to the company by inference rather than by a stated employer, and each person opens the same detail panel. On **Contributors** and in a person's code list, a Linux Foundation project appears only if you can view it, as on **Code Contributions**; a project outside the Linux Foundation is listed under Outside LF, as on the **Overview** and **Projects** pages. Counts include every project. **Key Contacts** and **Company Lens Access** read **Not available for non-member companies**, because both belong to a company account; for the same reason, the **Key Contact** and **Company Lens Access** columns of **All Employees** read **Not available**, its key-contact and company-email filters are not shown, and a person's panel shows no company emails or key-contact roles. Board and committee seats cannot be edited from this page.
- **Code Contributions** — the same Code Contributions page a company with a company account gets: the **Projects with Activity**, **Repositories** and **Code contributions** cards, the **Repositories** table with each repository's project, source, code count, first and last contribution, and the **Commits** tab listing each commit with its committer, in Linux Foundation projects and projects outside it. The time range, project type, code count, foundation, project and search filters work as they do for an account. Committers are named as on the **People** page, with no photo, and an email address in a commit message shows as `[email hidden]`. The page has no **Employees** filter and a committer's name opens no person panel. There is no **Team members** or **Company scope**: the page counts only the company's LFX Insights page in the repositories LFX Insights counts, and team members are always left out. A Linux Foundation project appears only if you can view it; a project outside the Linux Foundation appears unless an LFX project uses the same address (slug). A repository of a project left out counts nowhere on the page.
- **Company Profile** — the same Company Profile page a company with a company account gets: the company's name, logo, top project and last active month. The account fields (**Description**, **Website**, **Employees**, **Industry**, **Sector**, **Last Updated** and **Billing Address**) read **Not available**, the page carries **No linked company account**, and there is no **Edit Profile**.
- **Events** — the same Events page a company with a company account gets: the **Upcoming**, **Past** and **Total** tiles, the **Upcoming** and **Past** tabs, the time range, foundation, **Count** and **Show** filters, and the attendee and speaker panels. It lists the events of the Linux Foundation foundations on the company's **Overview**, upcoming ones included, and every event the company's people registered for, attended or spoke at. People are matched to the company by their work email address. Speakers are accepted speakers only, so **Event Speakers** reads _accepted / —_ and the speaker panel lists no submitted talks; **Event Sponsor** reads **Not available**, and the status filter has no **Speaker Submitted** or **Event Sponsor**, because no company account records them. Panels show names without job titles.
- **Training & Certification** — the same Training & Certification page a company with a company account gets: the same cards, the **Certifications** and **Trainings** tabs, the filters and **Group by**, and the panel naming the people behind a number, without job titles. **Training-program roster members** reads that the company has no LF Education training program on record.
- **Meetings** — the same Meetings page a company with a company account gets: the four cards, **Where this company's people spend time** and **How attendance impacts project influence**, with the same time ranges. Its figures are estimates, as the page says. Influence rows show **Not available** in **Rank among companies**, because no group of comparable companies is measured for a company like this, and in the expanded breakdown **Event Sponsorships** reads **Not available**, because sponsorships come from company accounts. The page names no person, and its project names open no project page.
- **Groups** — the same Groups page a company with a company account gets, for the groups other than boards: the **Total Groups** and **Total Seats** tiles, the type tiles, the search and filters, the seat-holder panel and **Export to CSV**. Each row shows how many different people hold seats in the group; **Total Seats** counts seat records, so a person with two seats on one group counts once in the row and twice in the total. Rows and the panel open no group page and no membership page, and the panel names the people it can identify, without email addresses, so it can list fewer people than the row's count.
- **ROI Metrics** and **EasyCLA** — each opens in its usual sidebar place and reads **Not available: no linked company account**. ROI figures and CLA signatures exist only for a company account, so these pages show none for a non-member company. That does not mean the company has none: it may have signed a CLA under a company account it is not linked to.

**Meetings** and **Groups** show **Not available** instead of an empty page for a company that is listed only because of its recent activity: no meeting attendance or group seat is ever credited to such a company, so there is no count to show, not even zero. A company that does have credited records and none in the range shows the usual empty message. Every page shows every figure, however small. Every other Company lens page is greyed in the sidebar with the reason **Not available for non-member companies**.

## What do the messages on a non-member company address mean?

| Message                                                        | What it means                                                                                                                                 |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **No company at this address**                                 | The address opens no non-member company you can see: it is unknown, it is not a company id, or non-member companies are not available to you. |
| **No activity in the last 2 years — last active** _month year_ | The company has had no counted activity in the last 2 years, so it shows no figures.                                                          |
| **Not enough activity to show — last active** _month year_     | The company has some recent activity, but too little to show its figures to you.                                                              |
| **Access could not be verified**                               | Whether you can see non-member companies could not be checked right now. Select **Retry**.                                                    |

On a company with one of the two activity messages, the sidebar lists no pages: the message is all the page shows.

A company whose recent activity comes from a single contributor is opened in full, listed in the switcher and linked from **Participating companies**, like any other non-member company. Every page shows every figure, however small.

An old address of a company that was merged into another opens the company it was merged into. An address of a company that now has a company account opens that company's Company lens home, if you can open it.

## Related sections

- [Choose and switch a company](../choose-a-company/) — the company switcher and what a company in a page address means
- [Navigate dashboards](../../dashboards/navigate-dashboards/) — the Project lens **Participating companies** page
