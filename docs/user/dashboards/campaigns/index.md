---
title: Campaigns
description: Plan, create, monitor and optimize a foundation's events, education and newsletter marketing campaigns from the Campaigns page.
audience: [executive-director]
product_area: Dashboards
tags: [dashboard, foundation, marketing, campaigns, paid marketing, email, survey, newsletter, brief, google ads, linkedin, meta]
last_updated: 2026-12-10
intercom_collection: Dashboards
---

The **Campaigns** page (`/foundation/campaigns`) is where a foundation's executive director plans and creates marketing campaigns. You write a brief, turn it into ads or emails, and then track and tune how they perform.

## Who can see it

The page is available to executive directors. It is under **Marketing** in the left navigation of the Foundation lens. Anyone else who opens it is taken to the Foundation overview.

## Open the page

1. Switch to the **Foundation** lens and select your foundation in the context picker at the top of the sidebar.
2. Select **Campaigns** under **Marketing** in the left navigation.

The breadcrumb at the top shows where you are, for example **Campaigns › Events Campaigns › Paid Marketing**.

## Choose what to work on

Use the two menus at the top of the page:

1. **Program**: **Events Campaigns**, **Education Campaigns** or **Newsletter Campaigns**.
2. **Delivery type** (not shown for newsletters): **Paid Marketing** (the default), **Email** or **Survey & Report**.

## Tabs

| Delivery                       | Tabs                                               |
| ------------------------------ | -------------------------------------------------- |
| **Paid Marketing**             | **Plan**, **Implement**, **Monitor**, **Optimize** |
| **Email**, **Survey & Report** | **Plan**, **Audience**, **Implement**, **Monitor** |
| **Newsletter Campaigns**       | **Plan**, **Implement**, **Monitor**               |

- **Plan**: generate a brief with **Scrape & Generate Brief** (**Generate Brief** for a newsletter), then refine or edit it. Continue with **Proceed to Implement** for paid marketing, or **Choose Audience** for email. If the event page you entered is for an edition that has already started, the brief still generates, and a line in the review banner says so: check that the address is for the upcoming edition. For a saved brief, select **New Brief** to plan the upcoming edition. With **Google Ads** picked under **Ad Channels**, **Google campaign types** sets which Google copy the brief writes. **Search** and **Demand Gen** are both ticked by default. Untick **Demand Gen** to plan Search alone, and the brief has no Demand Gen copy. Untick **Search** to plan Demand Gen alone: the brief then has no Search copy, and its suggested countries, audience and assets note come with the Demand Gen copy. One box always stays ticked. The brief's LinkedIn, Meta and Reddit ad variants are checked the way its Google copy is: text too long for its limit is cut back to its last complete sentence, a date the event doesn't run on is taken out, and every variant names the event.
- **Audience**: build the email audience. For events, see [Events campaign event and audience](../events-campaign-audience/).
- **Implement**: set up the campaign and select **Create Campaign**, or **Stage Email Draft** for email. If **Create Campaign** is unavailable, the page tells you why. For paid marketing, open **Budget across channels** under **Budget & Schedule** to see what each platform's budget spends over the flight, its share of the brief's total budget, and how much of the total is left for other channels or how far over it the budgets go. Daily budgets are counted over the days between the start and end dates, both included, except on X and Reddit, which stop at the start of the end date and so spend a daily budget one day fewer; lifetime budgets are counted once. A budget left empty or at 0 counts as not entered. When the brief has a total budget, each selected Google Ads, LinkedIn, Meta and Reddit budget opens at an even share of it, rounded to the cent so the shares add up to the total; **Budget across channels** then shows them against it. Google divides its share over the flight as a daily budget, and LinkedIn, Meta and Reddit open with theirs as a lifetime budget. A note under each budget says where the figure came from until you change it. Microsoft Advertising and X take no share. A LinkedIn or Reddit share below that platform's minimum is not raised: its minimum message shows, and **Create Campaign** stays unavailable until you raise the budget or shorten the flight. Google's daily budget still never starts below 1 a day, as [Google campaign settings](../google-campaign-settings/) describes. The note is hidden once you change the amount, or turn a lifetime share into a daily budget. A budget you entered, or one saved in a draft, is always kept. Without a total, the Reddit and Meta budgets open at $500 (Reddit never below $5 a day over the flight), and LinkedIn as its settings page describes. Under the Reddit budget, a line says what it comes to a day over the flight, or in total for a daily budget. **Create Campaign** waits while the page checks which Reddit settings it can send, and stays unavailable while the Reddit budget is under $5 a day, naming the amount the flight needs, or there is no post URL and no image, because the campaign would have no ad. The brief suggests subreddits for Reddit but no interests, since Reddit refuses the whole campaign over one interest it doesn't know: when **Communities and interests** is shown, add interests yourself there, and Reddit checks each one when the campaign is created. With **Meta Ads** selected, a line under its budget says what the budget comes to over the flight: a daily budget's total, or a lifetime budget's amount a day. Switching the Meta objective to **Conversions** starts the **Conversion event** on **Complete registration**, the step an event's free registration records; choose another event if the campaign sells tickets. For a brief about an event, the Meta objective starts on **Traffic**, and where Meta conversion events are turned on a **Meta Pixel ID** box shows beside it. Enter a numeric Pixel ID there and the objective moves to **Conversions** with **Complete registration**, so the campaign optimizes for registrations rather than clicks; clear it and the objective goes back to **Traffic**. Until then, a note under the objective says the campaign will optimize for clicks, and why: no Pixel ID is set, the Pixel ID is not numbers only, or Meta conversion events are not turned on yet. An objective, conversion event or optimization goal you choose yourself, or one saved with an earlier draft, is never changed. Briefs for courses keep **Traffic**. In a Meta carousel, an image stored as a logo is marked **logo** in each card's picker, and a card that uses one shows a warning, since the card shows the image full size. With **Microsoft Advertising** selected, its locations start with the countries the brief suggests for Google Ads, or for Meta, Reddit or LinkedIn when the brief does not plan Google Ads. They are held to the event's region, with the event's country first, India and China only for an event held there, and only countries Microsoft can target. For a course brief, the suggested countries are not held to a region, and India and China stay in. A brief that plans only Microsoft Advertising suggests no countries, so the campaign targets the event's country unless you add others. Locations you add or remove, or ones saved in a draft, are always kept.
- **Monitor**: for **Paid Marketing**, each campaign's status, budget, spend, pacing, impressions, clicks, click-through rate and conversions, and keyword performance. For **Email**, **Survey & Report** and **Newsletter Campaigns**, **Sent**, **Delivered**, **Opens**, **Clicks**, **Bounces** and **Unsubscribes** for each email staged in HubSpot. A staged draft reports nothing until it is sent in HubSpot.
- **Optimize**: action items, keywords that spend without converting, keywords with a low quality score, and Display and Demand Gen campaign performance.

On **Implement**, if a saved draft holds a Meta Instagram account ID or EU DSA disclosures, **Create Campaign** waits while the page checks that it can send them, so they are not dropped. Where they cannot be sent, select **Clear** in the notice to create the campaign without them.

With **Microsoft Advertising** selected, **Create Campaign** waits while the page checks whether the campaign's start and end dates can be sent to Microsoft, so a campaign is not created without them before the check has answered. A note in the Microsoft section says so, or asks you to save the brief first if it is not saved yet. If the check fails, select **Retry** in the note. Once the check answers, the note says whether the flight dates are applied to the Microsoft ad group. Under the Microsoft Advertising daily budget, a line says what it comes to over the flight, with the start and end days both counted, for example **About 500 a day, 15,000 over 30 days.** When the flight dates are not applied, the line says the budget runs with no end date instead. X shows the same line under its daily budget, counting one day fewer, since X stops at the start of the end date. Both amounts are in the ad account's own currency.

On **Optimize** and in **Monitor**, a paused X campaign created from LFX Self Serve can be resumed there, like a campaign on any other platform. A campaign brought in from X Ads Manager can be paused here; to resume it, use X Ads Manager.

With **X** selected, the brief also writes two or three tweets that name the event and its dates. They are checked the way the LinkedIn, Meta and Reddit variants are, and a tweet too long for X once the registration link is added is left out, since X counts an emoji as two characters and any link as 23. On **Implement**, the X tweet opens on the first tweet left. A tweet you type, or one saved in a draft, is kept, and is checked only for length.

Where Microsoft negative keywords are turned on, the Microsoft section also has a **Negative keywords** box: searches the campaign never pays for, added when it is created. It opens with the brief's suggested negatives, one per line. For an event, it leaves out any that name a year, "conference" or a word of the event's name, since people search for an event by those; a course's brief keeps its suggestions as they are. Edit the list, or empty it to add none, and choose **Exact** or **Phrase** as the match type for all of them. A list you edited, or one saved in a draft, is kept. **Create Campaign** stays unavailable while a line is one Microsoft would refuse, and the box says which.

Where X location targeting is turned on, the X section has a **Locations** list. It starts with the same countries as Microsoft Advertising: the ones the brief suggests for Google Ads, or for Meta, Reddit or LinkedIn, held to the event's region with the event's country first. A brief that plans only X starts with the event's country. A course brief's countries are not held to a region, and a course brief that plans only X starts with none, so the campaign is not limited to any country. Countries X does not sell ads in are left out. Type a two-letter country code to add one, or select its **x** to remove it. Locations you add or remove, or ones saved in a draft, are always kept. With no locations, or where X location targeting is not turned on, a note says the campaign has no location targeting and can serve in every market X serves once enabled.

Where X website conversions are turned on and the LF X account's web event tag is set up, members of the LF marketing team see **Optimize for** in the X section, with **Website conversions (registrations)** and **Website clicks**. For a brief about an event it starts on **Website conversions**, so the campaign optimizes for registrations recorded by that web event tag rather than for clicks. Otherwise an event's X campaign optimizes for clicks, and a note in the X section says why: X website conversions are not turned on yet, no X web event tag is configured for the LF X account yet, or website conversions on the shared LF X account are set by the LF marketing team. Briefs for courses start on **Website clicks**. A choice you make yourself, or one saved in a draft, is never changed. If you chose **Website conversions** and it can no longer be sent, the same note says the campaign will optimize for clicks, and why.

If the page shows **You don't have access to campaigns for this foundation.**, your access to campaigns does not cover the foundation selected in the context picker.

## Related

- [Google campaign settings](../google-campaign-settings/) — settings for Google Ads campaigns on the Implement tab
- [LinkedIn budget, targeting and ad variants](../linkedin-campaign-settings/) — settings for LinkedIn campaigns
- [Events campaign event and audience](../events-campaign-audience/) — pick the event and build its audience
- [Newsletter campaigns](../newsletter-campaigns/) — plan and stage a newsletter issue
- [Campaign Impact](../campaign-impact/) — see how the foundation's marketing performs
