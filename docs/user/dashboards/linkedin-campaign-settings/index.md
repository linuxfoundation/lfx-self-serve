---
title: LinkedIn budget, targeting and ad variants
description: Set a LinkedIn budget and an optional daily cap beside a lifetime budget, search for the locations a LinkedIn campaign targets and choose recent or permanent location, choose the Engagement objective for image, video and carousel ads, choose how LinkedIn rotates the ads, see and narrow what a LinkedIn targeting profile targets, edit each ad variant's intro text, headline, name and description, add or remove variants, give each variant its own image on the Campaigns page's Implement tab, and change a live campaign's targeting and end date on the Optimize tab.
audience: [executive-director]
product_area: Dashboards
tags:
  [
    campaigns,
    paid marketing,
    linkedin ads,
    sponsored content,
    budget,
    daily cap,
    target cost,
    automatic bidding,
    manual bidding,
    website visits,
    website conversions,
    engagement,
    permanent location,
    ad rotation,
    event campaigns,
    lifetime budget,
    targeting,
    end date,
    locations,
    member groups,
    skills,
    ad variants,
    intro text,
    headline,
    ad name,
    description,
    images,
    implement,
    optimize,
  ]
last_updated: 2026-12-21
intercom_collection: Dashboards
---

When you create a LinkedIn campaign from the **Campaigns** page in the Foundation lens, each ad variant in the LinkedIn section becomes its own ad in the campaign. The **Implement** tab fills the variants in from the brief, and you can edit each one's intro text and headline, add or remove variants, and give each variant its own image. You can also see what the chosen targeting profile targets and take entries out of it.

## Where to find them

1. Open **Campaigns** in the Foundation lens and choose **Paid Marketing**.
2. Open the **Implement** tab for a brief that includes LinkedIn Ads.
3. In the **LinkedIn Sponsored Content** section, scroll to **Ad variants**. The heading shows how many variants there are, out of the most you can have.

Each ad's link carries the brief's HubSpot UTM token, set on the **Plan** tab. If the lookup there misses the campaign, you can type the token yourself (see [HubSpot UTM token](../google-campaign-settings/#hubspot-utm-token)).

## Ad account

The **Ad Account** line in the LinkedIn section tells you where the campaign is created. It is set by the project's LinkedIn connection: the campaign goes into that connection's ad account, or into LF's shared LinkedIn account if the project has no LinkedIn connection of its own. You can't choose a different account here yet.

## Budget

The **LinkedIn Budget (USD)** box sets how much the campaign may spend. Leave **Lifetime budget** off and it is a daily budget (at least $10). Turn it on and it is the total for the whole campaign (at least $100).

Under the box, a line shows what the budget means over the campaign's start and end dates, counting both days. For a lifetime budget it is the spend per day, for example "About $10 a day over 45 days." For a daily budget it is the total, for example "$500 a day over 45 days, about $22,500 in total." With a daily cap set, the line is not shown, because the cap sets what LinkedIn spends each day. If you leave the page open past the end of the UTC day, the line and the minimum below update on their own as the campaign loses a day.

LinkedIn spreads a lifetime budget evenly over the campaign's dates and needs at least $10 of it a day, so a lifetime budget with no daily cap must be at least $10 for every day of the campaign, and never under $100. For example, a 45-day campaign needs at least $450. Below that, a message appears under the box and **Create** stays disabled with "LinkedIn Ads: LinkedIn needs at least $450 for a 45-day flight. Raise the budget or shorten the flight." Days are counted in UTC, and a start date that has already begun counts from today.

When the brief has a total budget, the box starts with LinkedIn's share of it and **Lifetime budget** on. The total is split evenly across the brief's selected Google Ads, LinkedIn, Meta and Reddit platforms, so a $20,000 brief for all four starts LinkedIn at $5,000. A note under the box says "Seeded from the brief total ($20,000), split evenly across Google Ads, LinkedIn, Meta and Reddit." until you change the amount. A share below LinkedIn's minimum for the flight is not raised. Instead, when the event is so far away that the share can't cover $10 a day up to its first day, the **End Date** starts earlier, on the last day the share covers at $10 a day, so **Create** is not held: a $300 share starts a 30-day campaign. Every platform on the brief uses the same **End Date**, so theirs moves too. A share under $100 covers no campaign, so the **End Date** is kept, the minimum message shows and **Create** stays disabled until you raise the budget. Without a total, the box starts with the lifetime budget the brief's LinkedIn strategy recommends, if it has one, and otherwise at a $500 daily budget. A budget you entered, or one saved in a draft, is always kept.

With **Lifetime budget** on, you can also set an optional **Daily cap (USD)**: the most LinkedIn spends on any one day. For example, a $1,000 lifetime budget with a $20 daily cap. The cap must be at least $10 and no more than the lifetime budget. Leave it empty for no cap.

If the cap is under $10 or over the lifetime budget, a message appears under it and **Create** stays disabled with "LinkedIn Ads: fix the daily cap." Turning **Lifetime budget** off removes the cap.

A campaign with a daily cap runs without its own end date in LinkedIn Campaign Manager. The brief's campaign group stops it on the campaign's end date instead. If the brief already has a campaign group that ends later than this campaign, or never ends, the create is refused.

After the campaign is created, you can change its lifetime budget on the **Optimize** tab and the daily cap stays as it is. Keep **Budget pacing** on **Lifetime** there: switching a capped campaign to **Daily** is refused. A new lifetime budget below the daily cap is also refused; lower the cap first. To change the daily cap itself, use LinkedIn Campaign Manager.

## Target cost

With automatic bidding, you can set an optional **Target cost (USD)** under the LinkedIn bidding choice. It is sent with automatic bidding as the campaign's unit cost, in USD; how LinkedIn applies it is still being confirmed. For example, 17.88. Leave it empty for no target.

The target must be more than 0, no more than 1,000,000 and use at most two decimal places. Otherwise a message appears under it and **Create** stays disabled until you fix or clear it.

The box is only there with automatic bidding, and only where your deployment supports a target cost. Switch to manual bidding and the target is not sent. If you typed a target and the campaign settings are still loading, **Create** waits until they load, so the campaign is never created without the target you entered. If they can't be loaded, clear the target cost to continue.

## Event campaigns default to website conversions

For a brief about an event, the **Campaign objective** starts on **Website conversions** once the ad account's conversion rules load, so the campaign optimizes for registrations rather than clicks. While the rules load, **Create** waits, unless you choose an objective yourself. Switching to another ad account checks that account's rules the same way. If the account has only one enabled conversion rule, or only one registration rule, it is picked for you. With several, pick the rules to track; **Create** waits until you do. You can change the objective at any time, and a choice you made, or one saved with your draft, is never replaced.

This needs your deployment to support LinkedIn conversion tracking and the ad account to have at least one enabled conversion rule. Without them, the campaign is created as before, optimizing for website visits, and a note under the **Campaign objective** says so and why: for example, "This event campaign will optimize for clicks (website visits), not registrations: the ad account has no enabled conversion rule. Add one in LinkedIn Campaign Manager." The note goes away when you choose an objective yourself, a manual bid or a document ad.

Briefs for courses keep the **Set by bidding (default)** objective.

A brief whose **Campaign Goal** is **Lead Generation** starts on **Lead generation (LinkedIn form)** instead, where your deployment offers LinkedIn lead gen, for events and courses alike; pick the form under **Lead gen form**. You can change it, and a choice you made, or one saved with your draft, is never replaced.

## Website visits with a manual bid

Where your deployment supports it, you can choose **Website visits** as the **Campaign objective** and **Manual max CPC bid** together. The campaign is created as a website visits campaign with your bid as its maximum cost per click, for example $45; LinkedIn may charge less per click. While website visits is chosen, the manual bidding option says "Creates a website-visits campaign with a manual cost-per-click bid."

Leave the objective on **Set by bidding (default)** and a manual bid still creates a website conversions campaign, as before. Where your deployment doesn't support it, website visits with a manual bid keeps **Create** disabled with "The traffic objective takes automatic bidding only"; choose automatic bidding or the website conversions objective to continue.

## Engagement for image, video and carousel ads

Where your deployment supports it, the **Campaign objective** offers **Engagement** for single image, video and carousel ads. An Engagement campaign optimizes for clicks and social actions on the ad (likes, comments and shares) rather than website visits, and LinkedIn charges it per thousand impressions. The campaign name says "Engagement".

- It takes automatic bidding only. With **Engagement** chosen, a manual bid shows "Engagement campaigns take automatic bidding only. Choose Automatic." under the LinkedIn bidding choice, and **Create** stays disabled until you choose automatic bidding or another objective.
- It takes no target cost, so the **Target cost (USD)** box is hidden and nothing is sent while Engagement is chosen.
- It isn't offered for text ads or boosted posts. A document ad is already an engagement ad with **Engagement (default)**, so it isn't offered as a separate choice there. If you switch to one of those formats with **Engagement** chosen, **Create** stays disabled with the reason; choose another objective or format.

## Delivery options

Where your deployment supports them, **Delivery options** has two checkboxes under the LinkedIn bidding choice. Both are off by default, and a campaign created with both off is set up the same way as before.

- **Audience Expansion** lets LinkedIn also reach members similar to your targeting.
- **LinkedIn Audience Network** also shows the ads on partner apps and sites outside LinkedIn. You can't use it with text ads or with the lead generation objective, so the checkbox is greyed out and not sent while either is chosen.

A campaign that reuses an existing LinkedIn campaign keeps that campaign's own settings. When LinkedIn already has a campaign of the same name for this event, the results say "Existing campaign returned; nothing new was created." with when LinkedIn first created it, whether it is running, paused, a draft or ended, and its budget, rather than reporting a new campaign. Its bid, budget and other settings stay as they were. If you turned an option on and the campaign settings are still loading, **Create** waits until they load. If they can't be loaded, turn the options off to continue.

## Ad rotation

Where your deployment supports it, **Ad rotation** below the delivery options chooses how LinkedIn shares impressions between the campaign's ads:

- **Show the best performers more (default)**: LinkedIn shows the ads it expects to do best more often. This is how every LinkedIn campaign was created before.
- **Rotate evenly**: LinkedIn rotates the ads as evenly as it can. Use it to compare ads fairly, for example while testing new copy.

The choice is saved with your draft. If you chose **Rotate evenly** and the campaign settings are still loading, **Create** waits until they load, so the campaign never goes out favoring the best performers instead. Where your deployment doesn't support it, **Create** stays disabled with "the even creative rotation is not available right now"; choose **Show the best performers more** to continue. A campaign that reuses an existing LinkedIn campaign keeps that campaign's own rotation.

## Locations

The LinkedIn section starts with the locations the brief recommends. For an event, those are the host country and countries in its own region; India and China are suggested only for an event held there, because their much cheaper clicks would take most of the budget. To change them:

- To add a location, type at least 2 characters of a country, region or city in the search box under the location list, then pick a result. A location you already added is listed but can't be picked again.
- To remove a location, select the **x** on its chip.

A campaign needs at least one location. While the list is empty, **Create** stays disabled with "LinkedIn Ads: add at least one location."

The campaign name includes a region taken from the first location: NA, EMEA, APAC, India or LATAM. A city or state counts as the country it is in, so a Madrid event whose first location is Spain or Madrid is named EMEA. The first location is named "Global" when it names no country, such as a metropolitan area or a whole region like "Europe", or when it is in a country the campaign service has no region for.

### Recent or permanent location

Where your deployment supports it, **Location match** under the location search chooses which members the locations reach:

- **Recent or permanent location (default)**: members whose profile location is in the chosen places, or who are or were recently there. This is how every LinkedIn campaign was created before, and choosing it sends nothing new.
- **Permanent location only**: only members whose profile location is in the chosen places, leaving out members who are only visiting. Use it for a local audience, for example an event's host city.

The choice applies to the targeting profile and to custom targeting alike, and it is saved with your draft. If you chose **Permanent location only** and the campaign settings are still loading, **Create** waits until they load, so the campaign never goes out reaching recent visitors too. Where your deployment doesn't support it, **Create** stays disabled with "permanent-location targeting is not available right now"; choose **Recent or permanent location** to continue.

When LinkedIn already has a campaign of the same name for this event, that campaign is not switched to permanent location only: the campaign service stops before adding ads to it so its targeting can be checked in LinkedIn Campaign Manager.

When the event name has no year, the campaign name adds the event's year from the brief, so "KubeCon Europe" becomes "KubeCon Europe 2027". If the brief gives no year, none is added. Each brief also gets its own campaign group in LinkedIn Campaign Manager, whose name ends with a short code from the brief, so next year's campaign never reuses this year's.

## Edit a variant

Each variant has an **Intro text** box (the body of the post) and a **Headline** box (shown below the link card). They start with the brief's copy. When the brief is generated or refined, its variants are checked before you see them: text too long for its limit is cut back to its last complete sentence, a date the event doesn't run on is taken out, a variant whose text could only be cut mid-sentence, or that needed a date taken out, is dropped as long as another one is left, and a variant that never names the event gets its name at the start of the headline. A count under each box shows how many characters the text uses:

| Field      | Most characters |
| ---------- | --------------- |
| Intro text | 600             |
| Headline   | 200             |

Spaces at the start and end are not counted. An em dash (—) or en dash (–) is sent as a comma and a space, and counted that way, so the count can differ from what you typed. A dash at the very start or end is dropped.

Both fields are required. If a field is empty, holds only spaces or a single dash, or is over its limit, a message appears under it and **Create** stays disabled with "LinkedIn Ads: fix the ad variant text." Shorten or fill in the text to continue. Longer text is not cut for you.

## Name and describe each ad

Where your deployment supports it, each variant also has two optional fields:

- **Ad name**: how the ad is listed in LinkedIn Campaign Manager and in reporting, up to 255 characters. Left empty, the ad is named after the event and its variant number, for example "KubeCon EU 2026 | variant-2". Each ad in a campaign needs its own name. If two variants have the same name, a message appears under the second one and **Create** stays disabled with "LinkedIn Ads: fix the ad name or description."
- **Description**: the line shown under the headline in the ad, up to 300 characters, counted the way intro text and headlines are. Left empty, the ad has no description.

## Add or remove variants

- Select **Add variant** to add an empty variant at the end, then write its intro text and headline. You can have up to 15 variants, LinkedIn's limit on active ads in a campaign. **Add variant** is disabled at 15.
- Select **Remove variant** on a variant to delete it. A campaign needs at least one variant, so **Remove variant** is disabled when only one is left.

If the brief holds more than 15 variants, **Create** stays disabled until you remove enough of them.

## Give each variant its own image

When LinkedIn ad images are available on your deployment, each variant has an **Image** picker. The image you choose is used only for that variant's ad. A variant without an image is created without one.

- Choose a PNG or JPEG of up to 5 MB, at least 640x360 (horizontal), 360x360 (square) or 360x640 (vertical). A file of another type or over 5 MB is refused before it uploads.
- The brief must be saved first. The pickers are disabled while the brief has not been saved or is saving.
- One image uploads at a time. While a variant's image is uploading, or its upload has failed, the other variants' pickers are disabled with a note naming that variant. **Create** waits until the upload finishes.
- **Cancel upload** stops an upload in progress, and **Remove uploaded image** takes the image off that variant. Removing a variant also cancels its upload.

Your edits and images are kept when you switch to another tab and back, as long as you stay on the same event.

### Image notices

**Create** stays disabled while a variant shows one of these notices under its picker. Each notice has a **Remove image** button, and the failed check also has **Retry**:

- The upload did not complete. Remove it, or choose the image again.
- The image was uploaded for a different brief. Remove it, then upload it again.
- LinkedIn ad images are not available on this deployment. Remove the image to create the campaign without it.
- LinkedIn ad image support could not be confirmed. Retry the check, or remove the image.
- LinkedIn ad image support can't be checked until the brief is saved. Save the brief, or remove the image.
- Checking LinkedIn ad image support…, shown while the check runs.

## Targeting profile

The **Targeting Profile** buttons in the LinkedIn section choose who sees the ads: **Cloud Native / CNCF** or **AI / MCP**. The brief picks one to start with. Under the buttons, the section lists what the chosen profile targets:

- **Member groups**: LinkedIn groups, shown by their LinkedIn ID (for example `urn:li:group:12345`).
- **Skills**: LinkedIn skills, shown by their LinkedIn ID (for example `urn:li:skill:12345`).

In the chosen locations, LinkedIn shows the ads to members who are in any of these groups, have any of these skills, or work in one of a fixed set of job functions. The campaign service adds the same job functions to every LinkedIn campaign, and they can't be changed here. Each heading shows how many entries this campaign keeps, then the profile's total, for example **Member groups (1 of 2)**.

### Remove entries

When targeting changes are available on your deployment, each group and skill has a remove button (×). Removing one takes it out of this campaign only. The profile itself does not change.

- **Reset to profile** puts back everything you removed. It appears once you have removed something.
- Choosing the other profile starts again from that profile's full list, so anything you removed is put back. If the brief chose a custom profile, neither button is selected, but the lists show Cloud Native / CNCF's groups and skills, which is what LinkedIn uses. Choosing Cloud Native / CNCF then keeps your removals.
- If you remove every group and skill, a note says the campaign reaches everyone in those job functions in the chosen locations. You can still create the campaign.
- You can't add groups or skills. Only entries already in the profile can be kept or removed.

Your removals are kept when you switch to another tab and back on the same event. Generating a brief for another event starts from the full profile.

If targeting changes aren't available, the lists are shown without remove buttons. **Create** stays disabled while removals you made earlier can't be sent: "LinkedIn Ads: targeting changes are not available right now. Reset the targeting profile." If the profile's details didn't load, the section says so, and **Create** stays disabled while you hold removals until you reload the page or select **Reset to profile**.

### Age, gender and years of experience

Where your deployment supports it, **Custom targeting** also offers **Age ranges** (18–24, 25–34, 35–54, 55+), **Genders** (Female, Male) and **Years of experience** (1 to 12+ years). Pick them in a clause like any other fixed list. Age ranges and genders can only be included, not excluded. For years of experience, pick one value as a minimum, or two to set a minimum and a maximum.

While one of these lists is shown, the editor reminds you that LinkedIn tools may not be used to discriminate based on personal characteristics like gender, age, race, or ethnicity. These choices are available only when you create a campaign, not under **Change targeting** after launch: change a live campaign that uses them in LinkedIn Campaign Manager. Where your deployment doesn't support them, they aren't offered, and a draft that already holds one keeps **Create** disabled until you remove it.

## Change targeting after launch

Once a LinkedIn campaign is live, you can change who it targets from the **Optimize** tab, where your deployment sends custom LinkedIn targeting.

1. On **Optimize**, find the LinkedIn campaign in the campaign list and select **Change targeting**. The panel reads the campaign's current targeting from LinkedIn and opens on it: its clauses, exclusions and locations, and the way LinkedIn matches the locations (**Recent or permanent location** or **Permanent location only**).
2. Change the audience with the same editor as custom targeting at create: add or remove clauses (people must match every clause, and any value within one) and exclusions. Values LinkedIn's lists name show their names; others show their kind and LinkedIn id, such as **Skill #17**. Ad segments the campaign already targets are kept, but no others are offered here, because the campaign may be on a different ad account from the project's default: add those in LinkedIn Campaign Manager.
3. Under **Locations**, add or remove countries, regions or cities. At least one is required.
4. Select **Save targeting**. The panel cannot be edited until LinkedIn answers.

The change replaces the campaign's whole audience on LinkedIn: every clause, exclusion and location in the panel, and nothing else. Status, budget and bid are not changed, and the campaign keeps its language: if no clause names an interface language, LinkedIn keeps English (US). With all 10 clauses used, one must name an interface language. **Always excluded (staff)** lists the companies every LinkedIn campaign excludes. They are shown so you know they stay, and every save keeps them.

Reading and changing a live campaign's targeting needs the global marketing ops role. If the targeting can't be read, the panel says why and offers **Try again**; it never opens an empty editor. If the targeting can't be changed here, the panel shows it as LinkedIn serves it, says why, and **Save targeting** stays unavailable: for example while campaign-service has LinkedIn targeting updates turned off, or when the campaign targets something this editor can't show. Change it in LinkedIn Campaign Manager instead. If the campaign changes while the panel is open, **Save targeting** waits: close the panel and open it again to load the current targeting.

**Change targeting** is unavailable, with the reason beside it, for a campaign that is not created on LinkedIn yet, one that was adopted, or one that was removed. Change those in LinkedIn Campaign Manager. If the change can't be confirmed, the panel says it may have been applied: check the targeting in LinkedIn Campaign Manager before you try again. If someone else changed the campaign while you were viewing it, refresh the campaign list and make the change again.

## Change the end date after launch

Where your deployment allows it, you can move a live LinkedIn campaign's end date from the **Optimize** tab.

1. On **Optimize**, find the LinkedIn campaign in the campaign list and select **Change end date**.
2. Pick the new end date. The campaign runs through the end of that day in UTC, so the earliest date offered is today in UTC, which in the Americas can already be tomorrow's date in the evening.
3. Select **Save end date**. The panel cannot be edited until LinkedIn answers.

You can make the flight longer or shorter. Only the end date changes: the start date, status, budget, bid and targeting stay as they are. If the campaign's group ends before the new date, LinkedIn moves the group's end too.

LinkedIn can still refuse the date, and the panel then says why in plain words. For example: the date is not after the campaign's start; the campaign has a lifetime budget that would fall under LinkedIn's minimum of $10 a day over the longer flight (raise the budget first, or pick an earlier date); or the campaign has already ended, is archived or completed, or has a lifetime budget with a daily cap. If changing end dates is not turned on yet, the panel says so: change the date in LinkedIn Campaign Manager instead.

**Change end date** is unavailable, with the reason beside it, for a campaign that is not created on LinkedIn yet, one that was adopted, or one that was removed. Change those in LinkedIn Campaign Manager. If the change can't be confirmed, the panel says it may have been applied: check the end date in LinkedIn Campaign Manager before you try again. The panel then keeps the date you tried and offers **Retry** with it, even once that date has passed and the picker no longer offers it, so LFX can record the end LinkedIn already holds. If someone else changed the campaign while you were viewing it, the change is not confirmed either: refresh the campaign list and check the end date in LinkedIn Campaign Manager before you change it again.
