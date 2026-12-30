---
title: Events and Event Attendees
description: How the Company lens Events page and People → Event Attendees count and list people at events, what each filter (Range, Foundation, Count, Show) does, what is shown about each person, what the attendees and speakers panels for an event show, and what a company family roll-up shows.
audience: [all]
product_area: Company
tags:
  [
    company,
    org,
    org-lens,
    events,
    event-attendees,
    registered,
    attended,
    employee-match,
    company-email,
    filters,
    all-employees,
    speakers,
    roll-up,
    company-family,
    non-member,
  ]
last_updated: 2026-12-29
intercom_collection: Company
---

These steps apply to anyone with access to at least one company in the Company lens. The Events page, People → Event Attendees and the **Event Attendees** and **Event Speakers** cards on the [Company Overview](../company-overview/) all use the same definitions, so the same selection gives the same number on each of them. A CLA (Contributor License Agreement) Manager or initial CLA Manager designee with no other role on a company sees only its **EasyCLA** page, not these pages.

## What is counted

- Every number counts **people**, each once, not registrations. A person who registered for three events is one person in a total and three events in their own row.
- **All** (the default) counts everyone who registered or attended, each person once, except cancelled and denied registrations. A person who attended without a registration on record is counted too.
- **Registered** counts everyone who registered, except cancelled and denied registrations.
- **Attended** counts only people marked as attended. Only events that have ended are counted. Upcoming events have no attendance yet, so they always show registrations, whether **All**, **Registered** or **Attended** is picked.
- People figures count events that have ended. Upcoming events appear on the Events page only.
- **Speakers** are accepted speakers. The Events page also shows how many speaker proposals were submitted.

## Who is listed

Everyone counted on the Events page and People → Event Attendees is listed by name in People → Event Attendees and in an event's attendees drawer, so you can review who is counted. A person is counted only when the email address on their registration, or on their speaker record, is a company address. Someone who has a company address but registered or submitted a talk with a personal address is not counted, listed or shown as a speaker for that registration. If a company has no registrations or speaker records with a company email, the page simply shows no attendees or speakers. Links that still carry the retired `?attribution=` parameter are ignored.

Job titles are shown only for the company's current employees on the roster, as on People → Trainees; everyone else is shown by name only. A person whose name or title on record is an email address appears without it: as **Registered attendee** when there is no usable name, and with no title. Email addresses are never shown in these lists. With **Count** set to **All**, the attendees drawer shows each person as **Registered or attended**. An event's speakers drawer lists the company's accepted and submitted speakers for that event, whether or not they registered.

## Events page

Open **Events** in the Company lens sidebar. The three tiles at the top, **Upcoming Events**, **Past Events** and **Total Events**, follow the filters below, except search, status and the tab you are on. **Discover Events** in the page header opens [events.linuxfoundation.org](https://events.linuxfoundation.org/) in a new tab, where you can browse other Linux Foundation events.

| Filter                    | What it does                                                                                                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Range** (Past tab only) | Past events that ended within the last 30 days, 90 days, 1 year or 2 years, or all time. The default is 2 years.                                                                                |
| **Foundation**            | Events of one foundation. The default is **All Foundations**; the list offers the foundations that have events under the current **Show**.                                                      |
| **Count**                 | **All** (default, registered or attended), **Registered** or **Attended**. It is disabled on the Upcoming tab, where registrations are always counted.                                          |
| **Show**                  | **My org's activity** (default): events where the company has registrants, a submitted speaker or a sponsorship. **All foundation events** also lists events with no activity from the company. |

Each tab lists events with **Event Name** (opens the event's page in a new tab), **Foundation**, **Date**, **Location**, **Event Attendees**, **Event Speakers** (_Accepted / Submitted_), and **Event Sponsor** (Yes or No). Sort by **Event Name**, **Date** or **Location**. On the **Upcoming** tab an **Action** column offers **Register** (the event's registration page) or **View** (the event's page). Narrow the list with **Search events...** and the status filter: **All Statuses**, **Registered**, **Speaker Submitted**, **Speaker Accepted**, or **Event Sponsor**.

The **Event Attendees** column header and cells explain what the number counts when you point at them. Select an attendee count to open the people behind it.

### Company event codes

When your company has codes, company admins, Company Admin Viewers and others who can view the company see a strip with the number of codes on the current tab and how many expire soon, a **Show events with codes** filter, and a **Your code** column. Events with a code are listed even when the company has no other activity there. A company has one code per event.

The column shows the discount and the uses left, or why the code cannot be used. Its **...** menu offers, depending on your access and the code's state: **Show code**, **Copy code**, **Copy register link**, **Register a colleague** and **Shared with**. Only company admins can copy the code, copy the register link or register a colleague; others see only a hint of the code. Sessions viewing as another user never see codes.

On the **Upcoming** tab, company admins also get **Share**, which emails colleagues at the company's own domains. With a code, it sends the code, and each person holds one use until they register. For an event without a code, it sends the event's register link, and the row then shows **Shared with N people**. On the **Past** tab the counts are shown for reference only, with no **Share**; where a row has both a code and a shared link, the link reads **Link shared with N people**. Counts for a shared link are removed 90 days after the event ends. Sharing without a code appears only where that service is available.

If the page cannot read the event data, it says so instead of showing zero. The tiles show **Event counts could not be loaded.**, and the Upcoming or Past table shows **Events could not be loaded** with a **Retry** button that reads the counts, the foundation list and the open tab again.

### What do the attendees and speakers panels show?

Selecting an event's attendee count or speaker count opens a panel that names the company's people at that event. Both panels have a **Search people...** box that matches names and job titles, and list each person with their job title when known. Email addresses are never shown.

| Panel     | Opens from                                                                     | What it shows                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Attendees | The **Event Attendees** count                                                  | The title is the company's name followed by **Attendees**, and the line under it is the event name and how many people are counted, such as **14 counted**. Everyone counted is listed by name, so the list matches the count (see [Who is listed](#who-is-listed)). Each person carries the **Count** you picked: **Registered or attended**, **Registered** or **Attended**. A count of **0** cannot be selected |
| Speakers  | The **Event Speakers** count, shown as accepted / submitted, such as **2 / 5** | The title is the company's name followed by **Speakers**, and the line under it is the event name and how many of the company's speaker proposals were accepted and submitted, such as **2 accepted of 5 submitted**. Each speaker is marked **Accepted** or **Submitted**. A count of **0 / 0** cannot be selected                                                                                                |

When a panel has no one to show, it says **No attendees found for this event.** or **No speakers found for this event.** A search that matches no one says **No attendees match your search.** or **No speakers match your search.** If a panel fails to load, it says **Could not load attendees. Close this panel and open it again to retry.** or **Could not load speakers. Close this panel and open it again to retry.**

The filters are kept in the page address (`?range=`, `?foundation=`, `?participation=`, `?eventScope=`, `?status=`), left out while they are at their defaults, and carried when you switch between the Upcoming and Past tabs. **Clear filters** returns all of them, and the search and status, to their defaults.

### What does the Events page show for a non-member company?

LF staff can open the Events page of a [non-member company](../non-member-companies/), a company seen in open source activity that has no company account, at `/company/<company id>/events`. It is the same page, with a few differences:

- It lists the events of the Linux Foundation foundations shown on the company's **Overview**, upcoming ones included, and every event the company's people registered for, attended or spoke at.
- People are matched to the company by their work email address only, so a count of 0 can still miss someone who registered with another address.
- Speakers are accepted speakers only. **Event Speakers** reads _accepted / —_, and the speaker panel's line says only how many were accepted.
- **Event Sponsor** reads **Not available**, and the status filter offers neither **Speaker Submitted** nor **Event Sponsor**: no company account records them.
- The panels show names without job titles.

### What does the Events page show for a company family?

When you pick a company family in the company selector, listed as **All**, the family's name and **Companies** (for example, **All Acme Companies**), the Events page covers every company in that family that you have access to.

- The tables have one row per event and company. An event that two of the family's companies took part in appears twice, once for each, with the event's details repeated, and a **Company** column after **Event Name** names each row's company.
- **Event Attendees**, **Event Speakers** and **Event Sponsor** on a row are that company's own figures. The tiles and the tab counts count rows, so two companies at one event count as two.
- A **Company** filter narrows the tiles, the tab counts and the tables to one company. It is kept in the page address (`?company=`), and **Clear filters** resets it.
- **Show** is not offered: a family view lists only events where each company has activity.
- Selecting a row's attendee or speaker count opens that company's panel, titled with its name.
- If some of the family's companies are left out because you do not have access to them, or could not all be loaded, a notice on the page says so.

## People → Event Attendees

Open **People** and then **Event Attendees**. The filters are **Range**, **Foundation**, **Event** and **Count**; they mean the same as above. **Range** and **Count** are kept in the page address and applied to the numbers themselves; **Foundation**, **Event** and the search narrow the people listed.

- The tiles describe the current **Range** and **Count**:
  - **Attendees**, **Speakers**, **Events** and **Foundations** are the company's totals for the selection. When you narrow the list with search, **Foundation** or **Event**, all four count the people listed instead (for Speakers, the listed people shown with a speaker role; for Events and Foundations, the events and foundations those people took part in), so the four tiles always agree with each other.
- A person with a roster profile opens the person drawer when you select their name. A person without one is shown by name only.
- Select a row to see the events that person registered for or attended in the selected range.

## Company Overview

The Overview cards always use the defaults: registrations and speaker records made with a company email, **All** (registered or attended) and the last 2 years. They have no filters. Their headline counts each person once, so it is not the sum of the monthly points in the chart. To see other **Count** or **Range** selections, open the Events page or People → Event Attendees.

## People → All Employees

The **Event Attendees** tile on **People** → **All Employees** is the same number as **Attendees** on People → Event Attendees at its defaults (company-email registrations, **All**) for the same company and **Range**: the people who registered or attended a foundation event in that range. It does not change with the project scope, because events are Linux Foundation events; the exception is **Non-LF projects**, which have no events, where the tile counts the listed employees who took part in an event. It does not change with the **Employment** view or the **Team members** filter either. If the figure cannot be read, the tile shows a dash (—) instead of counting something else.
