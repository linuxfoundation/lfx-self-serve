---
title: Google campaign settings
description: Set an ad schedule, device bid adjustments, Demand Gen bidding and languages, sitelinks, demographic exclusions, observation and targeting, who to reach in your locations, excluded locations, Display placement exclusions, Display optimized targeting, a Display frequency cap, excluded content on Display and Demand Gen, Display ad copy checks, Display bidding, conversion actions, audience segments, Search partners, display paths, keyword bids, pinned headlines and descriptions, a countdown to the event, a total budget for the flight, more ads, event and topic keyword ad groups, negative keywords, shared negative keyword lists, a Demand Gen video ad, several Demand Gen ads, named Demand Gen and Display ad groups, Demand Gen audiences and demographics, Display audiences, Performance Max search themes, audience signals and final URL expansion, Search ad images, business logo and business name, ad extensions, a Search lead form and device exclusions for a Google Ads campaign on the Campaigns page's Implement tab, review the brief's Google targeting, and set the brief's registration URL and HubSpot UTM token.
audience: [executive-director]
product_area: Dashboards
tags:
  [
    campaigns,
    paid marketing,
    google ads,
    ad schedule,
    devices,
    bid adjustment,
    demographics,
    location targeting,
    excluded locations,
    placement exclusions,
    frequency cap,
    content suitability,
    display path,
    keyword bids,
    pinning,
    countdown,
    responsive search ads,
    negative keywords,
    shared negative keyword lists,
    search partners,
    conversion actions,
    audience segments,
    demand gen,
    bidding,
    languages,
    sitelinks,
    ad extensions,
    lead form,
    youtube,
    video ads,
    ad groups,
    audiences,
    performance max,
    search themes,
    images,
    business name,
    audience signals,
    implement,
    registration url,
    hubspot,
    utm,
    targeting,
  ]
last_updated: '2027-01-02'
intercom_collection: Dashboards
---

When you create a Google Ads campaign from the **Campaigns** page in the Foundation lens, the **Implement** tab lets you limit when the campaign runs, change how much it bids on each device, and keep it from serving to some age ranges, genders or places. It also lets you pick the conversion actions the campaign counts. On a Search campaign it also lets you add Google's search partners, set the ad's display path, add up to two more ads, add negative keywords, and add ad images, a business logo and a business name. Every setting is optional. If you leave them alone, the campaign serves all day, every day, at the same bid on every device, to every age and gender, everywhere it targets, which is Google's default, on Google Search only, with one ad and no negative keywords beyond any filled in from the brief.

## Where to find them

1. Open **Campaigns** in the Foundation lens and choose **Paid Marketing**.
2. Open the **Implement** tab for a brief that includes Google Ads.
3. Tick a campaign type, such as **Search Campaign**. The tab opens with the types the brief planned ticked: **Search Campaign** for a brief with Search copy, and Demand Gen as well when it has Demand Gen copy. To plan Search alone, untick **Demand Gen** under **Google campaign types** on the **Plan** tab before generating the brief; to plan Demand Gen alone, untick **Search** there instead, and the tab opens with only Demand Gen ticked and the brief's countries. You can tick more than one: each ticked type is created as its own Google campaign when you select **Create Campaign**, and a **Daily budget split** appears where you set each type's whole-percent share of the daily budget. It starts even and must add up to 100%. Beside each share are its amount a day and, once the start and end dates are set, about how much it spends over the whole flight, so you can see how the total divides between the types. The types are created one after another, and if one is refused before it starts, the types after it are not sent; fix the reason and select **Create Campaign** again, and a type already created is returned rather than created twice. **Campaign Details** previews the name each campaign gets in Google Ads, one per ticked type, in the team's naming convention: `Events | <event> | <region> | Conversions | <targeting> | <ad format> | <CNCF or LF Events> | <funnel>`, such as `Events | KubeCon + CloudNativeCon Europe 2027 | EMEA | Conversions | Prospecting | Search | CNCF | BoFU`. When the event name has no year, the year of the event's start date is added after it, so `KubeCon EU` becomes `KubeCon EU 2027`. The region comes from the event's country, and a short id is added at the end to keep each name unique. **Targeting (Google campaign name)**, under the preview, sets the targeting part of every name: **Prospecting** (the default), **Retargeting**, **Intent** or **Other**. Choose **Intent** when one campaign both prospects and retargets. It also names a Demand Gen or Display campaign's ad group, such as "Retargeting", unless the campaign is split into named ad groups, which keep the names you give them. The settings below are shown for the first ticked type; each type is sent only the settings it supports. The **Ad schedule** and **Devices** sections appear below the language settings when the type supports them, followed by **Demographic exclusions**, **Excluded locations** and **More demographics**. On Search, **Networks**, **Display path**, **More ads** and **Negative keywords** appear below **Search ad headlines** and **Search ad descriptions**. Those two headings name the ad their copy is for: only the Search ad uses it. Demand Gen takes its copy from its own **Demand Gen Creative** section.

### What you need, and what is optional

The top of the **Implement** tab holds what every Google campaign needs: its details, budget and dates, locations, and the ads themselves. Everything else sits below the ads under **Optional Google settings**, in closed groups:

- **Who sees the ads**: languages, ad schedule, devices, demographics, audience segments, and who, where or what to leave out.
- **Extra links, ads and negative keywords**: sitelinks, callouts and other ad extras, and for Search the display path, more ads, search partners and negative keywords.
- **Bidding and conversions**: the bidding strategy and the conversion actions to count.
- **Tracking and landing pages**: advanced tracking and final URL expansion, where your campaign type and deployment offer them.

You can create a campaign without opening any of them. A closed group says **Using defaults**, or names what is set. The brief fills in some of them for you, such as sitelinks or the bidding strategy for an event. If a setting in a group stops **Create Campaign**, the group opens and says **Needs a fix**. The settings described on the rest of this page are in these groups unless they are part of the ads.

Before a Google campaign can be created, LFX One checks which campaign types and settings your deployment can send. While it checks, a notice above the campaign types says so. If the brief is not saved yet, the notice asks you to save it first, because the check is made against the saved brief. If the event already has a saved brief that you didn't open, your brief isn't saved, but the check still answers, so every setting shows while you choose **Open to edit** or **Replace saved brief**. If the check fails, select **Retry**. **Create Campaign** stays unavailable for Google Ads until the check has answered, so a campaign is never created as Search only, without its bidding, languages or negative keywords, because the check had not finished.

| Campaign type   | Ad schedule                                    | Devices                       | Demographic exclusions | Excluded locations | More demographics                                             |
| --------------- | ---------------------------------------------- | ----------------------------- | ---------------------- | ------------------ | ------------------------------------------------------------- |
| Search          | Yes, adjust with Manual CPC or Maximize Clicks | Yes, adjust with Manual CPC   | Yes                    | Yes                | Observe; exclude income                                       |
| Display         | Yes, adjust with Maximize Clicks               | Exclude only                  | Yes                    | Yes                | Target only; exclude income and parental status               |
| Performance Max | Windows only                                   | Exclude only, with TV screens | No                     | Yes                | No                                                            |
| Demand Gen      | Windows only                                   | Exclude only, with TV screens | No                     | Yes                | No; see [Demographics (Demand Gen)](#demographics-demand-gen) |

## Ad schedule

Most event campaigns leave the ad schedule blank and serve all day, so its windows sit behind **Set times (optional; most campaigns leave this blank and serve all day)**. Select it to add windows. It opens by itself when the campaign already has a window, for example from a saved draft.

Add a window for each day and time range the campaign should run. Each window has a day, a **From** time, a **To** time and an optional **Bid adjustment (%)**.

- Times are in quarter hours, in the Google Ads account's time zone. **From** runs from 00:00 to 23:45 and **To** from 01:00 to 24:00. Choose **24:00** as the **To** time to run until midnight.
- **Add window** adds an all-day window on the first day of the week (from Monday) that has none yet, so seven clicks give you every day of the week. Once every day has a window, it fills the first free time left in the week, for example the morning of a day you set to start at 09:00. It never adds a window that overlaps one you already have: when there is no free time left, it is unavailable and says why. The reason names any day that already has 6 windows, and any day whose only free time ends before 01:00, since Google Ads cannot end a window that early.
- A bid adjustment runs from -90% to +900%. Leave the box blank for no adjustment. Google Ads does not accept -100% on a window, so to stop the campaign serving at a time, leave that time out of the schedule: once you add windows, the campaign serves only in them.
- You can add up to 42 windows, and at most 6 on any one day.
- Windows on the same day cannot overlap. Windows that only touch are fine, so 09:00–12:00 and 12:00–17:00 can both be listed.

Google Ads uses ad schedule bid adjustments only with **Manual CPC** or **Maximize Clicks**, where the campaign type offers them. Under Maximize Conversions, Target CPA, Maximize Conversion Value or Target ROAS, Google ignores them, so LFX One won't create the campaign with one, even at 0%. Your windows still decide when the campaign serves under every strategy; only the **Bid adjustment (%)** box goes away, and the **Ad schedule** section says which strategy is in force. Display campaigns can adjust windows with Maximize Clicks. Performance Max campaigns cannot use either strategy here, so they take windows without adjustments. Demand Gen campaigns take windows without adjustments under every strategy, Maximize Clicks included, and the **Ad schedule** section says so.

If you set an adjustment and then switch to a strategy that ignores it, the adjustment is kept for a switch back, shown read-only, and a notice says so. **Create Campaign** stays unavailable until you select **Clear adjustment** on that window, or choose Manual CPC or Maximize Clicks. If you switch to Demand Gen instead, the same happens, and only **Clear adjustment** lets you create the campaign there.

## Devices

For **Mobile phones**, **Computers** and **Tablets**, and **TV screens** on Demand Gen and Performance Max, choose one of:

- **Default bid**: no change.
- **Adjust bid**: enter a percentage from -90% to +900%. Only offered when the bidding strategy is **Manual CPC**.
- **Exclude**: the campaign does not serve on that device. Works with every bidding strategy.

LFX One sends device bid adjustments only with **Manual CPC**, and won't create the campaign with one under any other strategy, even at 0%. Under Maximize Conversions, Maximize Conversion Value or Target ROAS, Google Ads doesn't apply device bid adjustments, except excluding a device. Under Target CPA, Google Ads would apply one as an adjustment to that device's target CPA, and under Maximize Clicks it would apply one to the bid, but LFX One doesn't send them there. Search campaigns use Manual CPC unless you pick another strategy. Display campaigns cannot use Manual CPC here, so on Display you can only keep the default bid or exclude a device. The **Devices** section says which strategy is in force when **Adjust bid** is not offered.

Demand Gen and Performance Max campaigns take a device only as an exclusion, under every strategy, so on those two you can only keep the default bid or exclude a device. They are also the only campaign types that offer **TV screens**. If you exclude TV screens and then switch to Search or Display, the exclusion is kept for a switch back and a notice says it will not be sent.

On Performance Max, keep at least one device: a campaign that excludes all four could not serve anywhere, so a message appears under **Devices** and **Create Campaign** stays unavailable until you set one of them back to **Default bid**.

If you set an adjustment under Manual CPC and then switch to another strategy, the adjustment is kept for a switch back and a notice says so. **Create Campaign** stays unavailable until you set that device to **Default bid** or **Exclude**, or choose Manual CPC again. If you switch to Demand Gen or Performance Max instead, the same happens, and only **Default bid** or **Exclude** lets you create the campaign there.

## Demographic exclusions

Tick an age range (18 to 24, 25 to 34, 35 to 44, 45 to 54, 55 to 64, 65 or more) or a gender (Male, Female) to stop the campaign serving to it. **Unknown**, in both lists, is the people Google could not classify. With nothing ticked, the campaign serves to everyone. Unknown is often most of the audience, so if you tick it here or in **More demographics** a warning names the list and says it can cost most of the campaign's reach. The exclusion is still sent if you keep it.

## Different countries for Demand Gen

When **Search Campaign** and **Demand Gen** are both ticked, **Google Geo Targets** shows **Use different countries for Demand Gen**, on deployments where each Google campaign type is created as its own campaign through the campaign service. Elsewhere every type targets the same countries. It is off by default, and every campaign then targets the same countries.

- Tick it to give Demand Gen its own countries. Its list starts as a copy of the countries above, which then apply to every other campaign type.
- Add and remove Demand Gen countries the same way. If you remove them all and add no postal code, Demand Gen targets the event country.
- Untick it to go back to one list for both campaigns.
- Postal codes and excluded locations still apply to every campaign, and a place cannot be excluded if any campaign targets it. Radius targets are not sent on Demand Gen, as before. Each campaign's countries and postal codes together must stay within Google's limit.

## Who to reach in your locations

Once this option is turned on for your deployment, **Who to reach in these locations** appears at the bottom of **Google Geo Targets**. It applies to every campaign type.

- **Presence** (the default) shows the ads to people in, or regularly in, the places you target.
- **Presence or interest** also shows them to people searching for, or interested in, those places, such as someone planning a trip to the event city.
- If a saved draft holds **Presence or interest** but it cannot be sent, for example because the option has been turned off, a notice says so and **Create Campaign** waits. Select **Use Presence** to create the campaign for people in its locations only.

## Excluded locations

The campaign does not serve in the places listed here.

- Pick countries from the **Countries** list. It offers the same countries as the targeted country list.
- To exclude a city, region, metro or postal code, search for it by name or postal code in **Place or postal code** and pick it from the results. A place already excluded is listed but can't be picked again. Where the search isn't available, type the place's numeric Google geo target id in **Geo target id** and choose **Exclude**.
- Each excluded place shows as a chip, with Google's name for a place you picked from the search. Select its **×** to remove it.
- You can exclude up to 500 places. This limit is separate from the 500 places you can target.
- A place cannot be both targeted and excluded, even when the two are written differently, such as `US` and its id `2840`. A new brief fills in the target countries it recommends for the event: the host country first, then only countries in the event's own region, or the US and Canada (plus Mexico for an event there) for an event in North America. India and China are suggested only for an event held there, because clicks in India cost so much less that they would take the whole budget; you can still add either by hand. If you remove them all and add no postal code or radius, the campaign targets the event country, so you cannot exclude that country either.

## More demographics

The **More demographics** section applies to every ad group in the campaign. Targeting or excluding these narrows a campaign's reach and is rarely recommended for event campaigns, so its options sit behind **Show options**. They open by themselves when something is already ticked, for example from a saved draft. With nothing ticked, the campaign serves to everyone. **Unknown** is the people Google could not classify.

- **Observe** (Search only): tick **Age**, **Gender** or **Household income** to see how each group performs and adjust bids for it in Google Ads, without narrowing who sees the ads. You cannot observe a dimension whose every value you excluded.
- **Target only** (Display only): tick values under **Age**, **Gender**, **Household income** or **Parental status** to show the ads only to those people. A group with nothing ticked reaches all of it. A value cannot be both targeted and excluded.
- **Exclude household income** (Search and Display): tick an income group (Top 10%, 11-20%, 21-30%, 31-40%, 41-50%, Lower 50%) to stop the campaign serving to it.
- **Exclude parental status** (Display only): tick **Parent** or **Not a parent** to stop the campaign serving to it.

## Placement exclusions (Display only)

On a Display campaign, a **Placement exclusions** box appears below **More demographics**. List the websites the campaign's ads must never appear on, one per line.

- Enter each website as a bare domain, such as `example.com` or `news.example.com`. Leave out `https://`, any path such as `/news`, and any port. LFX One does not strip them for you; it holds **Create Campaign** and says which entry to fix.
- Write an international domain in its `xn--` form.
- You can list up to 500 websites. Blank lines are ignored, and a website listed twice, even in different capitals, is excluded once.
- `example.com` and `www.example.com` are sent as written. Neither is turned into the other, so list both if you mean both.

The exclusions cover the whole campaign. If you switch to another campaign type, the box disappears and a notice says the websites you entered will not be sent. They are kept, so switching back to Display restores them.

## Optimized targeting (Display only)

On a Display campaign, an **Optimized targeting** box appears below the placement exclusions. It is off by default, and the campaign is created as before: Google shows the ads only to the audiences you picked. Tick **Let Google widen the audience (optimized targeting)** to let Google also show them to other people it expects to convert. The setting applies to every Display ad group. If you switch to another campaign type, the box disappears and the setting is not sent.

## Frequency cap (Display only)

Once this option is turned on for your deployment, a **Frequency cap** box appears on a Display campaign, below **Optimized targeting**. It is off by default, and Google decides how often each person sees the ads.

- Tick **Limit how often one person sees the ads**, then set **At most** (a whole number from 1 to 1,000) impressions **per day**, **per week** or **per month**. It starts at 3 per day.
- The cap counts impressions of all the campaign's ads to the same person, across every Display ad group.
- If you switch to another campaign type, the box disappears and the cap is not sent, as with optimized targeting. It is kept, so switching back to Display restores it. Demand Gen does not offer a cap yet.
- If a saved draft holds a cap that cannot be sent, for example because the option has been turned off, a notice says so and **Create Campaign** waits. Select **Remove the frequency cap** to create the campaign without one.

## Demand Gen channels (Demand Gen only)

Once this option is turned on for your deployment, a **Demand Gen channels** box appears in the Google section of a Demand Gen campaign. It is off by default, and Google serves the ads on all Demand Gen channels.

- Tick **Choose the channels the ads serve on**. Every channel starts ticked: **YouTube in-stream**, **YouTube in-feed**, **YouTube Shorts**, **Discover**, **Gmail** and **Display**. Untick the ones to leave out. At least one must stay ticked.
- The choice applies to every Demand Gen ad group in the campaign.
- Image ads cannot serve on YouTube in-stream, so an image ad with **YouTube in-stream** as the only channel is refused. Tick another channel too, or use a video ad.
- If you switch to another campaign type, the box disappears and the choice is not sent. It is kept, so switching back to Demand Gen restores it.
- If a saved draft holds a channel choice that cannot be sent, for example because the option has been turned off, a notice says so and **Create Campaign** waits. Select **Serve on all channels** to create the campaign without one.

## Excluded content (Display and Demand Gen)

Once this option is turned on for your deployment, an **Excluded content** box appears on a Display or Demand Gen campaign (on Display, below the frequency cap). Every box is empty by default, and the campaign follows the content settings of the Google Ads account.

- Tick each kind of content the campaign's ads should not appear beside, for example **Sexually suggestive**, **Death and tragedy**, **Sensitive social issues**, **Profanity and rough language**, a content rating such as **Content rated MA (mature audiences)**, or **Live streaming videos**.
- The exclusions apply to the whole campaign.
- Performance Max and Search do not offer them: Google does not take content exclusions on those campaigns. If you switch to another campaign type, the box disappears and nothing is sent. Your ticks are kept, so switching back restores them.
- Brand lists and placement lists for brand safety are not offered here.
- If a saved draft holds exclusions that cannot be sent, for example because the option has been turned off, a notice says so and **Create Campaign** waits. Select **Remove the excluded content** to create the campaign without them.

## Advanced tracking

Once this option is turned on for your deployment, an **Advanced tracking** box appears in the Google section, on every campaign type. All three fields are optional, and leaving them empty changes nothing.

- **Tracking template**: where Google sends each click before the landing page. It must start with `{lpurl}` or `https://` and contain `{lpurl}`, which Google replaces with the landing page URL, for example `{lpurl}?source={_src}`. It can't use `{unescapedlpurl}` (use `{lpurl}` or `{escapedlpurl}`), and an `https://` address must name the host it redirects through (`https://?url={lpurl}` or `https://:443/r?url={lpurl}` has none) and can't carry a user name or password before it.
- **Final URL suffix**: `key=value` pairs joined by `&` that Google adds to the landing page URL, for example `ref=lfx`. It can't use `{lpurl}` or another tag that inserts the landing page URL, or `{ignore}`.
- **Custom parameters**: one `name=value` per line, up to 8. Use one in the template as `{_name}`. A name is 1 to 16 letters or digits; a value is 1 to 200 bytes, where a plain letter or digit counts as 1 and an accented letter such as `é` as 2, with no spaces, `&`, `=`, `?` or `#`. `utmcampaign` can't be used as a name.
- LFX still adds `utm_source`, `utm_medium`, `utm_campaign`, `utm_term` and `utm_content` to every link, so the template and suffix can't set any of them. A parameter name in the template or suffix must be plain text: it can't hold a `{tag}` such as `{_name}` (use tags in values instead), and a `%` in a name must be a valid escape such as `%5F`. The box says what to fix, and **Create Campaign** waits until it is fixed.
- If a saved draft holds tracking that cannot be sent, for example because the option has been turned off, a notice says so and **Create Campaign** waits. Select **Clear advanced tracking** to create the campaign without it.

## Display ad copy Google refuses

Google refuses some Display ad text under its editorial policy, and LFX One checks the headlines, long headline, descriptions and business name before you create the campaign. If a line breaks a rule, a message under the creative names the field, such as "Display headline 2", and **Create Campaign** stays unavailable until you change it. With named Display ad groups, the message names the ad group too. The rules:

- No emoji, in any field, including the business name.
- No exclamation mark in a headline or the long headline. A description may have one.
- No bullet points (•, ►) and no words wrapped in asterisks for emphasis, such as `*free*`. `5* hotel` and a trailing `*` are fine.
- No punctuation or symbol repeated back to back, such as `!!`, `??` or `$$`, and no `..` or `....`. An ellipsis (`...`) is fine.
- No letters separated by periods, such as `F.L.O.W.E.R.S.` Abbreviations such as `U.S.A.` are fine.
- No words in capitals for emphasis: an all-capitals word of six letters or more, a longer line written entirely in capitals such as `JOIN US AT THE BIG EVENT`, or alternating case such as `FlOwErS`. Acronyms of five letters or fewer, such as CNCF or OSPO, and project names written in capitals, such as CHAOSS or SPIFFE, are fine.

The business name is a brand name, so only the emoji rule applies to it.

## Display bidding

A Display campaign can bid with **Maximize Clicks**, **Maximize Conversions** (the default), **Target CPA**, **Maximize Conversion Value** or **Target ROAS**. Target CPA needs a **Target CPA** in the account currency, and Maximize Conversions takes one optionally. Manual CPC is not offered on Display.

## Demand Gen bidding and languages

A Demand Gen campaign can bid with **Maximize Clicks**, the default, or with **Maximize Conversions**, **Target CPA** or **Maximize Conversion Value**. Target CPA needs a **Target CPA** in the account currency, and Maximize Conversions takes one optionally. Target ROAS is not offered on Demand Gen, and neither is the **Target ROAS** box under Maximize Conversion Value: LFX One's campaign service does not send a target ROAS on Demand Gen. A target ROAS you entered on another campaign type is kept but not sent.

Under a conversion strategy, a Demand Gen campaign bids toward the [conversion actions](#conversion-actions) you pick, or toward the account's own conversion goals if you leave them blank.

You can also pick the languages a Demand Gen campaign serves in, as on the other campaign types. Every Google campaign starts with **English**; remove it to serve in every language, or add others.

## Change the bid strategy after launch

Where your deployment allows it, a Google Ads campaign on **Optimize** has **Bid strategy**. It shows the campaign's current bid strategy and target, read from Google Ads. To change them, choose a **Strategy** from the ones the campaign type offers (the same ones as when you create it), enter its target if it has one, and select **Save**. **Target CPA** needs a target CPA in the account currency, and **Maximize Conversions** takes one optionally. **Target ROAS** needs a target ROAS as a ratio (4 means 400%), and **Maximize Conversion Value** takes one optionally. Maximize Conversions with a target CPA is shown as Target CPA, and Maximize Conversion Value with a target ROAS as Target ROAS, as Google Ads reports them. Leaving an optional target empty removes the campaign's target. Only the bidding changes; status, budget and targeting stay as they are. A campaign created outside LFX One, a removed campaign, or one governed by a portfolio bid strategy can't be changed here, and the card says so. If the change can't be confirmed, check the campaign's bidding in Google Ads before you save again.

## Sitelinks and other ad extensions

Ad extensions add links and details to your ads. Which ones a campaign takes depends on its type:

| Campaign type   | Sitelinks | Callouts and structured snippets | Call extensions, promotions, prices and lead form |
| --------------- | --------- | -------------------------------- | ------------------------------------------------- |
| Search          | Yes       | Yes                              | Yes                                               |
| Performance Max | Yes       | Yes                              | No                                                |
| Demand Gen      | Yes       | No                               | No                                                |
| Display         | No        | No                               | No                                                |

**Google Sitelinks** add extra links to the ad. For each sitelink, enter the **Link text** and the **Destination URL**, and optionally two description lines, then select **+ Add sitelink**.

- You can add up to 20 sitelinks.
- Link text can be up to 25 characters. Two sitelinks cannot have the same link text, even in different capitals.
- Fill in both description lines or neither. Each can be up to 35 characters.
- The destination must be a full `http://` or `https://` address with no embedded user name or password, up to 2,084 bytes.

The brief fills in up to six sitelinks from the event page's own links: the agenda, speakers, venue, why-attend, registration-fees, co-located events and FAQ pages, whichever the page links to, except one that is the same page as the ad's own link. If that gives fewer than six, it adds the event's own schedule, keynote, tracks, convince-your-boss, who-attends and visa pages, when the event page links to them. Each drafted sitelink also gets its two description lines, written from its link text, its page and the event's name, city and dates. The brief hasn't read the pages behind the links, so check that each line is true of its page. A sitelink whose lines would break the limits or the ad copy rules below is left without them. It never adds a sponsorship, call for proposals or volunteer page, because those don't help someone decide to attend, or a scholarship, financial aid or travel funding page, which the ad copy rules below keep out of every sitelink. Google wants six sitelinks for a good ad strength. An event page with few links, such as a save-the-date page, can still give fewer than six, so add more yourself in that case. With fewer than four, the **Worth a look before Create** box below says so. The brief also fills in up to six **Google Callouts** and up to three **Google Structured Snippets**. The brief only drafts snippets under three of Google's headers that fit an event or a course (**Types**, **Courses** or **Amenities**), with three to ten values the event page supports, so the brief may suggest none. Review all three lists before you create the campaign.

When it creates the campaign, LFX One's campaign service adds the campaign's tracking parameters to each sitelink destination, as it does to the ad's own link, so you don't need to add them yourself.

On a Search campaign, **Google Call Extensions**, **Google Promotions** and **Google Price Extensions** sit in a collapsed section, **Call, promotion and price extensions (optional)**, because event campaigns rarely use them. Select the section to open it. It opens by itself when one of the three already has an entry, for example from a saved draft.

### Search lead form

On a Search campaign, **Google Lead Form (optional)** adds a form that opens from the ad. The person fills it in inside Google instead of visiting your registration page, and Google keeps their details in the Google Ads account. A campaign can have one lead form. Select **Add a lead form**, then fill in:

- **Business name** (up to 25 characters), **Headline** (up to 30) and **Description** (up to 200).
- **Button**, such as **Sign up** or **Register**, and **Button text** (up to 30 characters).
- **Privacy policy URL**: required by Google. It must be a full `http://` or `https://` address, and it isn't tagged with the campaign's tracking parameters.
- **Questions**: tick at least one. **Full name** and **Email** start ticked. Google doesn't allow **Full name** together with **First name** or **Last name**, so ticking one of them unticks the other.
- Optionally, a thank-you screen: fill in both **Thank-you headline** (up to 25 characters) and **Thank-you description** (up to 200), or neither, and a **Thank-you button**. Leave them blank to use Google's default screen.
- Optionally, a **Lead goal**: **More leads** or **More qualified leads**. Leave it blank to use Google's default.

The first thing Google would refuse is shown under the box it is about, and **Create** waits until it is fixed. Select **Remove lead form** to drop it. You can't set the form's background image yet, so Google shows its default background.

On a Performance Max campaign, **Google Sitelinks**, **Google Callouts** and **Google Structured Snippets** appear, with the same limits as on Search, and apply to the whole campaign. Call extensions, promotions, prices and a lead form you entered on a Search campaign are kept but not sent on Performance Max, and a notice says to switch back to Search to keep them.

On a Demand Gen campaign, **Google Sitelinks** is the only ad extension section that appears. If you entered callouts, structured snippets, call extensions, promotions, prices or a lead form on a Search campaign and then switch to Demand Gen, they are kept but not sent, and a notice says so. On Display, sitelinks are kept but not sent too, and a notice says to switch to Search, Demand Gen or Performance Max to keep them.

## Conversion actions

On Search, Display and Demand Gen campaigns, the bidding settings include **Conversion Actions**: the conversions the campaign counts. Under a conversion bidding strategy, such as **Maximize Conversions**, the campaign also bids toward them. Leave it blank to use the Google Ads account's own conversion goals.

Performance Max campaigns do not offer **Conversion Actions** here, and use the account's own conversion goals.

For an Events Campaigns brief, the bidding strategy starts at **Maximize Conversions** on every campaign type, instead of the channel default. Once the list loads, **Conversion Actions** starts with the account's **Events site - GA4 (web) confirmation_page_reached** action, the one action of the **Event Registrations** goal that event campaigns optimise for. Because Google keeps one goal per set of actions, the campaign uses that Event Registrations goal rather than a new one. A line under the picker says whether the current pick is one of the account goals or makes LFX set a campaign-level conversion goal in Google Ads: the goal that already holds exactly those actions, or a new one. An account goal is every primary action of one category and source, such as purchases on the website. Picking exactly those makes the campaign use the account goal rather than a new one (unless the campaign has no entry for that goal in Google Ads), but the goal counts every foundation's actions of that kind, because all foundations share one Google Ads account. You can change either one. Settings you saved earlier for the brief are kept. If the account has no action with that name, or you can't see the list, the box starts empty. Education Campaigns briefs keep the channel default.

- **Pick conversion actions** lists the account's enabled conversion actions, each with its category and, when known, its source (such as Website or App). **Primary** marks one that counts toward the account's conversions by default. Picking one adds its id to the **Conversion Actions** box.
- Only the LF marketing team sees the list. Every foundation shares one Google Ads account, so the list names every foundation's conversion actions. Everyone else types ids into the box.
- You can still type ids into the box, one per line, as an id such as 987654321 or a full `customers/<id>/conversionActions/<id>` name. Picking keeps the ids you typed.
- If the list cannot be shown, a note above the **Conversion Actions** box says why: your account cannot read it, it is not available here yet, or it could not be read for this project's Google Ads account. Type the ids instead.
- If the account has no enabled conversion actions, a note says so. Type ids, or leave the box blank to use the account's own goals.

## Audience segments (Search only)

Search campaigns can watch how existing Google Ads audiences perform, such as your customer lists and website visitor lists. The **Google Audience Segments** section appears only for the LF marketing team, because every foundation shares one Google Ads account.

The lists apply to the whole campaign, including any ad group added later, for example from **Optimize**. They only observe: Google reports on them without narrowing who sees the ads.

- **Pick a user list** lists the account's user lists. Type part of a name to narrow the list, then choose one to add it. Each entry shows the list's type, such as **Customer list** or **Website visitors**, and says when Google reports that it is not eligible for Search.
- When the lists still left to pick fall into more than one group, a **List type** filter above the picker narrows it to **Customer lists (CRM, HubSpot)**, **Website and app visitors**, **Combined lists** or **Other**, offering only the groups those lists fall into. It starts on **All types**, only changes what the picker shows, and keeps the lists you have already added. It disappears once the lists left to pick are all of one group.
- A list you have added is not offered again. You can still type a list's full name, such as `customers/<id>/userLists/<id>`, into the box below the picker, for a list the picker does not show.
- If the list cannot be shown, a note in the section says why: it is not available here, or it could not be read for this project's Google Ads account. Type the list names instead.
- If the account has more user lists than the picker shows, a note says so. Type the name of any list that is not listed.
- A list id must be written as Google Ads shows it, a positive number with no leading zeros. If a saved brief holds a list written another way, a message in the section names it and **Create Campaign** stays unavailable until you remove it.
- You can add up to 20 lists. Each must belong to the campaign's own Google Ads account. A list from another account is refused when you create the campaign, and the Google Ads campaign is not created.

**Excluded user lists**, at the bottom of the same section, keeps people on a list from seeing the Search ads at all, for example the event's current registrant list, so the budget goes to people who have not registered yet. **Exclude a user list** offers the same lists as the picker above. A list is either observed or excluded, never both, so a list added to one is not offered in the other. Nothing is excluded until you pick a list.

## Networks, display path, more ads and negative keywords (Search only)

**Networks**: a Search campaign always shows on Google Search. Tick **Include Google search partners** to also show it on Google's search partner sites. It is off by default.

**Display path** sets the text Google shows after your domain in the ad, as in example.com/kubecon/na.

- **Path 1** and **Path 2** take up to 15 characters each. Characters in Chinese, Japanese and Korean, and other full-width characters, count as two.
- A path cannot hold spaces or any of / ? # & =.
- **Path 2** needs **Path 1**.

**More ads** adds responsive search ads to the campaign's ad group. The **Search ad headlines** and **Search ad descriptions** sections are ad 1.

- Select **Add another ad** for ad 2 and ad 3. Google Ads takes at most 3 ads in one ad group.
- Each ad needs at least one headline and one description. It takes up to 15 headlines of 30 characters and up to 4 descriptions of 90 characters. In headlines and descriptions, on ad 1 too, Chinese, Japanese, Korean and other full-width characters count as two.
- An ad can have its own display path. If you leave it blank, the ad uses the **Display path** above.
- If a headline or description on ad 1 is too wide, a message appears under **Search ad headlines** or **Search ad descriptions**. Google Ads uses only the first 15 different headlines and 4 different descriptions of an ad, so lines after those are not checked and are not sent.
- **Remove ad** deletes an ad.

**Keyword ad groups.** When some of the brief's keywords name the event, such as "kubecon japan", and others are about its topics, such as "kubernetes ai conference japan", the Search campaign is created with two ad groups: **Event**, with the keywords that name the event, and **Topics**, with the rest. Each ad group gets every ad, so the copy and the bid are the same in both. Each theme is reported separately in Google Ads, where you can also bid on each separately. Before you select **Create Campaign**, a line under the campaign types says how the keywords will be split. A keyword names the event when it contains the event's name without its year or region, such as "kubecon", "cloudnativecon" or "open source summit", including when it spells the name with spaces, such as "kube con" or "cloud native con". When every keyword names the event, or none does, the campaign has one ad group, as before.

**Negative keywords** are searches the campaign never pays for. They are added when the campaign is created.

- The box starts with the negative keywords suggested by the brief, up to 60, leaving out any that Google Ads would not accept. They are sent with the campaign unless you edit them or empty the box.
- Enter one keyword per line, up to 60 keywords of up to 80 characters each. Use only letters, digits, spaces and & ' - .
- **Match type** (Exact, Phrase or Broad) applies to every keyword in the box. Exact is the default.
- You can add more negative keywords from **Optimize** once the campaign is live.
- Where your deployment allows it, a live Search campaign has **Add keywords** on **Optimize**. Type a keyword and press Enter, then pick its match type (**Phrase**, **Exact** or **Broad**) and, if you like, a **Max CPC** bid. Leave the bid empty to use the ad group's bid; a bid is used only when the campaign bids Manual CPC, and a campaign that bids another way refuses one. You can add up to 20 keywords at a time, each up to 80 characters of letters, digits, spaces and `& ' . -`. Under **Ad group**, choose the ad group to add to. The list names the ad groups with keywords in the keyword report, so an ad group can be missing from it. When you choose none, the keywords go to the campaign's only ad group; a campaign with more than one, such as an Event and a Topics ad group, refuses them and asks you to choose. Select **Add keywords** and confirm. Each keyword then shows **Added**, **Already in the ad group**, **Not added** or **Not confirmed**, with the ad group it was sent to. While the add runs, the campaign's keywords cannot be paused or removed, and the add waits for a pause or removal that is running. A keyword the ad group already holds paused with the same match type is **Not added**: resume it in Google Ads instead. **Not confirmed** means the keyword may or may not have been added, so check the campaign's keywords before you add it again.

**Shared negative keyword lists** are lists of negative keywords kept once in the Google Ads account and attached to many campaigns. On a Search campaign, a **Shared negative keyword lists** picker below the negative keywords lets you attach lists the account already has. The lists themselves are built and edited in Google Ads.

Where your deployment allows it, a live Search campaign also has **Negatives** on **Optimize**. It reads the campaign's negative keywords and attached shared negative keyword lists from Google Ads. Select **Remove** beside a negative keyword or **Detach** beside a list and confirm; ads can then show for the searches it blocked. To attach more lists, pick them in the **Shared negative keyword lists** picker and select **Attach lists**. Only marketing operations staff see the picker, and only they can attach or detach lists: **Detach** is shown to everyone, but Google Ads changes are refused for anyone else. One change to a campaign's keywords runs at a time, and the panel reads the negatives again after each. A change that shows as unconfirmed may or may not have been made, so check the negatives before trying it again.

- The picker appears only for the LF marketing team, because every foundation shares one Google Ads account. For everyone else, or when the lists cannot be read, nothing is shown and the campaign is created without them.
- Each list shows its name and how many keywords it holds.
- You can attach up to 20 lists. They are attached when the campaign is created, and only to a Search campaign.

## Keyword bids and pinned lines (Search only)

**Keyword bids.** When the bidding strategy is **Manual CPC**, a **Keyword bids** table appears below **Max CPC Bid**, with one row for each of the brief's Search keywords.

- Type a max CPC bid beside a keyword to bid that amount on it, in the ad account's currency, from 0.01 to 100000. Leave it blank to bid the ad group's bid.
- The table appears only under Manual CPC, because Google Ads ignores a keyword's own bid under every other strategy. Bids are not sent when you choose another strategy.
- A keyword listed twice with the same match type, even in different capitals, has one row.
- Bids stay when you leave the tab and come back. Each bid belongs to its keyword, so a bid on a keyword the brief no longer lists is not sent.

**Pinned lines.** Beside each headline and description of ad 1, and of ads 2 and 3 under **More ads**, a picker pins the line to a position of its own ad. Headlines take **Position 1**, **Position 2** or **Position 3**; descriptions take **Position 1** or **Position 2**. **Any position**, the default, lets Google Ads show the line anywhere.

- Several lines can share a position; Google Ads rotates them.
- Every position must still be fillable: by a line pinned to it, or by a different line left at **Any position**. For example, pinning all three headlines to Position 1 leaves Positions 2 and 3 empty, so a message appears under the section and **Create Campaign** stays unavailable until you unpin a line or add another.
- The same text pinned to two positions is refused; keep one pin.
- Each ad's pins are checked against that ad's own lines. A message about ad 2 or ad 3 appears under **More ads** and starts with the ad's number.
- A pin follows its line: removing a line removes its pin, and the lines below keep theirs.
- Pins stay when you leave the tab and come back. Ad 1's pins are cleared when its copy is filled in again from a new brief.

## Countdown to the event (Search only)

Once this option is turned on for your deployment, **Count down to the event** appears below the headlines on a Search campaign. Tick it to add one headline that counts down to the event, such as "Starts in 3 days". It is off by default.

- **The headline.** Write `{COUNTDOWN}` where the countdown goes; it starts as **Starts in {COUNTDOWN}**. Google Ads shows the countdown in days, hours or minutes. Keep `{COUNTDOWN}` exactly once, and don't use any other `{` or `}`, because Google Ads reads braces as its own codes.
- **The counter** beside it counts the way Google Ads does: the countdown counts as 8 characters, whatever the date, and the rest of the text counts as usual, with CJK and full-width characters counting double. It must fit in 30.
- **Event starts** is filled in from the brief's event dates. Change it if the brief has no dates or the wrong ones. It must be after today, by the date in UTC; a countdown to a date already passed never shows. The countdown runs to the start of that day.
- **Start showing … days before** is when the countdown first appears. Leave it blank for Google Ads' default of 5, or enter another number of days, 1 or more.
- The headline is added to every ad, ads 2 and 3 under **More ads** included, on top of the ad's own headlines. It is never pinned, so each ad keeps at least three headlines without a countdown and keeps serving after the date, when Google Ads stops showing the countdown headline. An ad that already has 15 headlines has no room for it, and an ad that pins a headline to each of Positions 1, 2 and 3 would never show it, because Google Ads shows only pinned lines in a pinned position. Either way a message appears and **Create Campaign** stays unavailable until you remove a headline, unpin a position or turn the countdown off.
- If the campaign never runs while the countdown shows, because it ends before the countdown first shows or starts on or after the event, an amber note under the countdown says so. It does not stop you creating the campaign, but Google Ads may not show the countdown headline. The note says "may" because Google's documentation disagrees on which time zone the countdown uses.
- If your deployment stops offering the countdown while it is ticked, it stays ticked with a message, and **Create Campaign** stays unavailable until you turn it off.
- The countdown is not kept when you leave the tab.

## Images, logo and business name (Search only)

A Search campaign can show images, a business logo and a business name beside its ads. The **Search Creative** section appears below the ad descriptions when Search is the campaign type. Every field in it is optional: leave them empty and the campaign serves on its ads alone.

- **Business name**: up to 25 characters. Chinese, Japanese, Korean and other full-width characters count as two.
- **Square ad images (1:1)**: square images of at least 300 x 300 pixels.
- **Landscape ad images (1.91:1)**: landscape images of at least 600 x 314 pixels. Google Ads takes up to 20 ad images, square and landscape together.
- **Business logo (1:1)**: one square image of at least 128 x 128 pixels.

Paste one `https://` image link per line, or pick or upload images from the brief's image library where it is offered. Each image can be up to 5 MB. If you add more ad images or logos than Google Ads takes, a message says so and **Create Campaign** stays unavailable until you remove some.

An image you upload into a logo field, such as **Business logo** here or a logo field on a Performance Max, Demand Gen or Display ad, is kept in the brief's image library as a logo. An image you upload into any other image field is kept as an ad image. An image you upload in the **Upload images** box is kept as a logo when its file name contains "logo" (for example `cncf-logo.png`), and as an ad image otherwise, so name your logo files that way. An image keeps the first of these it was stored as: uploading the same image again into the other kind of field does not change it. **Use suggested images** suggests a logo only for logo fields, never for an ad image field on any platform, and never suggests an ad image as a logo. It fills a Google logo field only with an image kept as a logo: if the library has none, the field stays empty for you to add or upload a logo there yourself, and the image coverage list shows a logo slot that needs a logo as **Missing** rather than **Covered**, unless you have already filled it in the form. This is rolling out: until it reaches your LFX One, uploads are not yet kept as logos and a logo can still be suggested for an ad image field. Until then, and for an image added to the library some other way or uploaded before logos were kept apart, a message tells you when your logo went into an ad image field.

When you upload an image into any Google image field, here or on a Performance Max, Demand Gen or Display ad, and it is not the shape that field takes, you are offered a crop instead of the upload. Google Ads has no 16:9 shape, for example, so a 1920 x 1080 image needs one. The crop keeps the centre of the image and shows a preview of each shape you can choose: 1.91:1, 1:1 or 4:5, for each image field of that ad that takes one of those shapes and still has room, with the size in pixels the cropped image will be. A logo is cropped only into a logo field, and an ad image only into an ad image field. Choose one and select **Crop and upload**, and the cropped image is uploaded to the brief's image library and added to the field you chose, which may be a different field of the same ad. Select **Cancel** to upload nothing. While a crop is open, **Create Campaign** waits for you to crop and upload the image or cancel it. If the image is too small for every shape on offer, a message gives the smallest size each one takes, and nothing is uploaded. No image is cropped to 9:16 or 4:1: for a 9:16 or 4:1 field, upload an image made for that shape.

Each image's size and shape are checked before anything is created. The images, logo and business name are then added to the campaign after it is created, all together or not at all. They are added before the campaign's ads, so if Google Ads refuses them, the campaign has already been created without them and without its ads and keywords. Finish it in Google Ads, or create it again here with images, a logo and a business name Google Ads accepts. That is why the images and logo are never filled in from the brief: they are sent only when you add them. The business name is filled in from the brief, as on the other campaign types, when it fits in 25 characters (see [Copy, dates and budget filled in from the brief](#copy-dates-and-budget-filled-in-from-the-brief)).

## Google targeting in the brief

When a brief includes Google Ads, the **Plan** tab shows a **Google targeting** block under the suggested keywords, so you can check who the campaign will reach before you select **Proceed to Implement**:

- **Locations**: the countries the brief recommends. For an event in a country Google targeting supports here, they are all in the event's own region, and India and China are included only for an event held there. Refining the brief does not add a country from another region: add it on the **Implement** tab. These are the countries the **Implement** tab starts with (see [Excluded locations](#excluded-locations)).
- **Audience**: whether to reach new people (prospecting), people you already know (target lists, such as past attendees or site visitors), or both, with a few audience segment types you can build in Google Ads and a short reason. Similar audiences (lookalikes) are never suggested, because Google retired them. Briefs with a conversions or lead generation goal lean toward target lists; awareness, traffic and engagement briefs lean toward prospecting. These are suggestions only: nothing is created or added to the campaign from them.
- **Assets**: a short note on the creative assets the campaigns need, such as images and a logo for Demand Gen and Performance Max. It does not cover sitelinks or callouts: those are on the Implement tab, as the brief drafted them.

The block is saved with the brief. A brief generated before this block existed shows only its locations, or no block at all.

## Registration URL

Every campaign sends people to the brief's **Registration URL**, and a campaign can't be created while the saved brief has none. When the event page has no registration link yet, the brief uses the event page itself, and the generation log says so. Change it to the registration page once registration opens. When a brief still has none, the **Plan** tab says so under the event name.

To set or correct it:

1. On the **Implement** tab, select **Edit brief**. The brief opens on the **Plan** tab. If its editor is not open, select **Edit Brief**.
2. Under **Registration URL**, enter the full address, starting with `https://`.
3. Select **Save & Proceed to Implement**. The brief is saved with the new address and approved again.

Typing an address into **Registration URL** on the **Implement** tab does not change the saved brief, so it does not fix a brief that has none.

## HubSpot UTM token

Every ad's link carries the brief's **HubSpot UTM token** as its `utm_campaign`, so HubSpot can report on the traffic. This applies to every platform the brief creates campaigns on, not only Google Ads. The **Plan** tab looks the token up in HubSpot from the event name. The lookup searches the event name without its year, so it can offer the campaigns of several editions, such as `KubeCon-EU-2026` and `KubeCon-EU-2027`. When exactly one of them names the year of the edition you picked or generated, it is selected for you and the status says **Matched this edition**. The others stay listed under **Other matches**, so you can pick another one. A page opened from a link or a reload takes the year from the saved brief it offers for the event. When the lookup does not find the campaign, or finds one without a token, type the token as HubSpot shows it into the box under **HubSpot UTM token**, then select **Use this token**. You can also paste a link that carries `utm_campaign`, and its value is used. A link without one, such as the registration page, is refused. A token can't contain spaces or `|`, and it can be up to 256 characters long. Changing the event URL starts a new lookup and clears the token you entered. Generating the brief uses the token selected here, and its log says **Using the HubSpot campaign you picked**. It looks the event up again only when no token is selected.

## Total budget for the flight

Once this option is turned on for your deployment, a **Spend this as a total for the whole flight** box appears under the Google Ads budget on a Search, Performance Max or Demand Gen campaign. It is off by default, and the budget is an average daily amount.

- Tick it to make the budget the total Google may spend over the whole flight. The field is then called **Google Ads Total Budget**.
- A total budget needs a start date and an end date, and a flight of 3 to 90 days, start and end days included. Demand Gen allows up to 365 days. Otherwise a message under the budget says why, and **Create Campaign** waits.
- Google doesn't let a campaign switch between a daily and a total budget after it is created.
- Ticking or clearing the box converts the amount for you once the dates are set: a daily budget becomes the total over the flight's days, and a total becomes the daily amount that spends it, rounded down to the cent. Check the amount after switching.
- Display campaigns and creates with several campaign types take only a daily budget. If a total is ticked there, or the option is turned off for your deployment, a notice says so and **Create Campaign** waits. Select **Use a daily budget** to go on with a daily budget.

## Copy, dates and budget filled in from the brief

When you open the **Implement** tab for a brief, some fields start with values from the brief. You can change any of them.

- **Flight dates**: the **Start Date** is today. The **End Date** is the event's first day when the brief gives an event date after today, and otherwise 30 days from today. The Google daily budget starts at Google's share of the brief's total budget, divided by the days from today through the end date, both days counted. The total is split evenly across the brief's selected Google Ads, LinkedIn, Meta and Reddit platforms, so Google alone takes all of it, and a note under the budget says so until you change it. The budget never starts below 1 a day. If the total would give less than that:
  - When Google Ads is the brief's only platform, the **End Date** is brought forward to the last day the total covers at 1 a day, so the flight stays within the brief's total. A total too small to cover two days gets a two-day flight at 1 a day.
  - When the brief has other platforms too, the **End Date** is kept, because their campaigns share it, and the Google budget starts at 1 a day.
  - When LinkedIn is on the brief and its share can't cover LinkedIn's $10 a day up to the event, the **End Date** starts on the last day the share covers, for every platform, and the Google budget is divided over that shorter flight.

  When the flight spends more than the brief's share for Google, a note under the Google budget says so. Lower the daily budget or shorten the flight to stay within the plan.

- **Google campaign name**: **Campaign Details** shows the name each ticked Google campaign type will get. It shows only while Google Ads is selected. LinkedIn and Meta campaigns are named when they are created; the Reddit section previews its own campaign's name (see [Campaigns](../campaigns/)).
- **Demand Gen Creative** (image ad): headlines, descriptions and the business name. Headlines come from the brief's Demand Gen copy first, keeping only those of 30 characters or fewer, and then from its Search headlines. A longer headline is left out, not shortened. When the brief is generated, it is asked to write its Demand Gen headlines about what the event offers, such as what you learn or who you meet, because these ads reach people who aren't searching for it, and to name the city or the dates in at most one of them. When the brief is generated, a headline that gives only a place and a date, such as "Yokohama, August 25-26", is removed, and if no headline names the event, one with its name is added first. The list is then filled up to five from the Search headlines that fit. Check the headlines before you create the campaign: a brief generated before this check, or edited by hand, may not follow it.
- **Display Creative**: headlines, descriptions and the business name, chosen the same way, plus a **Long headline**: the first of the brief's own long headlines, which a brief planned with Demand Gen is asked to write (up to 90 characters, naming the event), or else the first Demand Gen headline the headlines did not use, or else the first Search description the descriptions did not use. When none is left, it is built from the event's name, city and dates, such as "Join KubeCon + CloudNativeCon North America 2028 in Denver, December 11-14, 2028". A call to action from the brief is kept only if it is one Google accepts (see below).
- **Performance Max Creative**: headlines, long headlines, descriptions and the business name. The long headlines are the brief's own (a brief planned with Demand Gen is asked to write five, up to 90 characters, each naming the event), then its Demand Gen headlines. The Demand Gen image ad takes no long headlines, so the brief's five are used here and on the Display ad. The descriptions include one of 60 characters or fewer when the brief has one (see [Performance Max descriptions](#performance-max-descriptions)).
- **Search Creative**: the business name only. The images and logo are left for you to add (see [Images, logo and business name](#images-logo-and-business-name-search-only)).

The business name is the foundation or project presenting the event, as the brief names it, when it fits in 25 characters. A longer name is never shortened at a word: it is replaced by the foundation's name, in full where it fits and otherwise shortened, such as "CNCF" for "Cloud Native Computing Foundation", or left empty when the foundation isn't known. An event the Linux Foundation presents, such as Open Source Summit, keeps "Linux Foundation" even when its name mentions a project's event. On a brief planned with Search only, which has no Demand Gen copy, the brief still carries the foundation's name as the business name when the foundation is known, so the Search, Display and Performance Max business names are filled in from it and **Create** doesn't wait on an empty one. That name isn't shown on the **Plan** tab; check or change it on the **Implement** tab.

When the brief is generated, its Google copy is also checked in two more ways. A description too long for its limit is cut back to its last complete sentence, so it never ends on the first word of the next one. A description that is one long sentence, with no complete sentence to cut back to, is removed instead, as long as Google Ads still has the descriptions it needs. A headline or description that names a day the event doesn't run on, such as "Aug 27" for an event on August 25–26, is removed; if removing it would leave fewer lines than Google Ads needs, only the date is taken out.

For an event brief, the Google copy is asked for by job, because Google can show any two headlines side by side. Each of the 15 Search headlines does one job: the event name, a register call to action, the date, the venue or city, the format, the speakers, the topics, what sets the event apart, what it is, its community and its host. Only the event-name and register headlines name the event. The four Search descriptions give four different reasons, in order: who it is for, what you will learn and from whom, the date and place with a call to action, and the value for your team and community. The Demand Gen headlines also take one job each, with the event named in one of them. Because Demand Gen reaches people who haven't heard of the event, its headlines and long headlines are also asked to be direct response: each says something concrete that only this event offers and gives a reason to register, never generic positioning such as "The Premier Event", and one long headline invites you to register with the event's name, dates and city (or says it is online). This shapes what the brief writes; nothing removes a headline for doing the same job as another.

For an event brief, before those checks, every Google headline and description, and the business name, is held to the Linux Foundation's ad copy rules for events. A course brief is not, so its copy can still offer a bundle discount. A headline, long headline or description that breaks one of these rules is first sent back to be rewritten, up to three times, and a rewrite that keeps to the rules and fits takes its place. A line is removed, even if that leaves fewer lines than Google Ads needs, when it, or its last rewrite, still has:

- early bird, discount, urgency or scarcity wording, such as "register early", "save $200", "last chance" or "seats limited";
- scholarships or financial aid, such as "financial aid" or "fee waiver";
- another event's name or city, such as "Open Source Summit" in KubeCon copy, or "Amsterdam" for an event in Barcelona, or a year other than the event's (an edition that runs over New Year owns both years);
- "Linux Foundation" in the copy of an event a project presents, such as KubeCon (CNCF), PyTorch Conference or AGNTCon. An event the Linux Foundation presents keeps it, even when it features a project's event: Open Nexus India features KubeCon, so its business name stays "Linux Foundation".

An em dash (—) or a pipe (|) is replaced with a comma. An en dash in a date range, such as "March 15–18", is kept. If an ad is left with too few headlines or descriptions, add your own before you create the campaign. A business name that breaks a rule, such as "Linux Foundation" for KubeCon, is replaced by the presenting foundation's name, such as "CNCF", when the foundation is known (see [Copy, dates and budget filled in from the brief](#copy-dates-and-budget-filled-in-from-the-brief)). Otherwise it is left empty: type the presenting project's name in the **Business name** box. Copy you type on this tab is not checked against these rules.

Some lines are worth a second look without being wrong, so the tab lists them in a **Worth a look before Create** box under the Search ad's descriptions and in the **Demand Gen Creative** and **Display Creative** sections. On Display it judges the headlines, the long headline and the descriptions of the single ad, or of each named ad group's ad while the campaign is split, starting each line with the ad group's number and, once it has one, its name. The box judges what is on the tab, whether the brief wrote it or you typed it, and never stops you creating the campaign. It names:

- two headlines that say nearly the same thing: they share two or more words besides the event name, or one headline is another with one word swapped, such as "Register for AGNTCon 2027" and "Register for MCPCon 2027";
- the event name in more than one headline, besides the register headline;
- a description that repeats a headline, or a Display ad's long headline, in ordinary words; giving the venue or the date beside the headline that names them is fine;
- short forms to spell out, such as "NA", "Oct 22", "cert" or "2 Days" (AI, MCP and API are fine);
- job, salary or hiring promises, such as "get hired" or "employers";
- how many lines are well under their limit: a headline under 24 of 30 characters, a description or a Display long headline under 80 of 90, or a display path under 12 of 15. A date headline can stay short;
- on Search, fewer than 4 sitelinks, which the ad copy rules ask every Search campaign to have. A save-the-date page often gives none, so add the schedule, venue, travel or FAQ page yourself.

A course brief's copy is not checked.

A note on each of these creative sections says the copy came from the brief, while it still does. Copy from the brief makes the ad a started one, so add the required images below it to create the ad, or clear the copy to create the campaign without one. Copy you typed before you left the tab is kept when you come back.

### Call to action

**Call to action** is a list of the button texts Google Ads accepts for that ad. Google Ads refuses any other text, such as "Register" or "Get Started", and only after the campaign has been created. Leave it on **None** and Google chooses the button. An event brief starts with a registration button, **Sign Up** (or **Book Now** when the brief picked it), never **Learn More**. You can still change it.

- **Display ad:** Apply Now, Book Now, Call Now, Contact Us, Download, Explore, Get Offer, Get Quote, Install, Learn More, Order Now, Read More, See More, Shop Now, Sign Up, Subscribe, Try now and Visit Site.
- **Demand Gen image ad:** Apply Now, Book Now, Call Now, Contact Us, Donate Now, Download, Get Offer, Get Quote, Learn More, See More, Shop Now, Sign Up, Subscribe and Visit Site. The list is not the Display one: Install, Explore and Read More, for example, work only on Display, and Donate Now only on Demand Gen.
- **Demand Gen video ad:** choose from the list described under [Demand Gen video ads](#demand-gen-video-ads).

If a saved ad holds a call to action outside its list, a message under **Call to action** says so and **Create Campaign** stays unavailable until you choose one from the list or **None**.

### After you create

Each Google Ads campaign in the results has an **Open in Google Ads** link. It opens the campaign in the Google Ads account you are signed in to; if that is a different account, switch to the campaign's account in Google Ads.

In **Already created for this event**, **Check Ad Strength** on a Google Ads campaign also shows Google's policy approval: a badge beside the rating gives the campaign's worst, such as **Disapproved** or **Approved (limited)**, and each ad lists its own. A disapproved ad doesn't serve, so open it in Google Ads, read the policy reason, then fix and resubmit it or appeal. Once the campaign runs, **Monitor** shows Google's status for it, such as **Eligible** or **Limited**, with its conversion value, ROAS and Search impression share, as [Campaigns](../campaigns/) describes.

If a campaign already existed for this brief and campaign type, it is returned instead of a new one being created, and the result says **Existing campaign returned; nothing new was created.** Under that line it says when the campaign was first created, whether it is paused or running, and its budget, each when the brief's campaign list has it. The budget is shown in the ad account's currency. The existing campaign keeps the budget, copy and settings it was created with; nothing set on the **Implement** tab is applied to it. Open it in Google Ads to check it.

Each edition of an event gets its own brief, saved under the event name and year, for example `kubecon-cloudnativecon-europe-2027`, even when the event page address is the same every year. So the brief of an edition that has already started, and its campaigns, is not offered or reused for the next one. A brief saved before briefs carried the year is still used for the same edition. If such a brief names no date or year at all, it is offered only when no brief is saved for a specific edition, so this year's brief is not hidden behind an old undated one.

For Google Ads, **Image slot coverage** lists the image slots of each ticked campaign type whose creative section is shown: Demand Gen, Display, Performance Max and Search. A type you did not tick is not listed, and neither is one whose creative section is not shown, because no images are sent for it. Video image slots are never listed, because the tab sends no Video images.

## Performance Max descriptions

Google Ads shows a short description on small placements, so a Performance Max campaign needs at least one description of **60 characters or fewer**. Chinese, Japanese, Korean and full-width characters count double.

A newly generated brief usually includes a description that short, and the **Performance Max Creative** section is filled in with it. When the brief plans Demand Gen, the short description is one of its Demand Gen descriptions, so all four Search descriptions stay full length; a brief that plans only Search gets it among its Search descriptions. When the brief's descriptions are all longer, one is shortened back to the complete sentences that fit within 60 characters, if it has any; a description is never cut mid-sentence for this, because the same line is also used in your Search or Demand Gen ad. So a brief, new or old, may have none. If none of yours is short enough, a message appears under **Descriptions** and **Create Campaign** stays unavailable. Shorten one description, or add a short one, to continue.

## Performance Max search themes

Search themes tell Google which searches a Performance Max campaign is for, such as "kubernetes conference". They are a hint, not targeting: Google may still show the ads on other searches. The **Google Search Themes** box appears below the **Performance Max Creative** section when Performance Max is the campaign type.

- Enter one search theme per line. Blank lines are ignored.
- You can add up to 50 search themes, each up to 80 characters.
- Two search themes cannot be the same, even in different capitals.
- Search themes belong to the campaign's asset group, which Google Ads builds from the Performance Max creative. If you enter search themes and leave the creative empty, a message says so and **Create Campaign** stays unavailable. Fill in the creative or remove the search themes.

If a search theme would be refused, a message appears under the box and **Create Campaign** stays unavailable until you fix it. If you switch to another campaign type, the box disappears and a notice says your search themes will not be sent. They are kept, so switching back to Performance Max restores them.

If LFX can't confirm that search themes can be sent, for example while that check is still running or after it fails, the box is hidden and a notice says how many search themes will not be sent. When the check failed, select **Retry** to check again. This notice does not hold **Create Campaign**: a campaign created before the check succeeds is created without the search themes.

## Performance Max final URL expansion

A Performance Max campaign sends people to the campaign's landing page by default. A **Final URL expansion** box appears under **Tracking and landing pages** when Performance Max is the campaign type. It is off by default, and the campaign is created as before. Tick **Let Google choose the landing page (final URL expansion)** to let Google send people to other pages of the same site when it expects a better result. If you switch to another campaign type, the box disappears and the setting is not sent.

## Performance Max audience signal

An audience signal tells Google which people are likely to convert, using one Google Ads Audience the account already has, such as an Audience built from your customer lists or website visitors. Like a search theme, it is a hint, not targeting: Google may still show the ads to other people. The Audience itself is built in Google Ads. The **Google Audience Signal** section appears under **Who sees the ads** when Performance Max is the campaign type, and only for the LF marketing team, because every foundation shares one Google Ads account.

- **Pick an Audience** lists the account's Audiences by name, the same list the Demand Gen **Audience** picker shows. Type part of a name to narrow the list, then choose one. A campaign takes one audience signal. The picked Audience is shown by name with a remove button; remove it to pick another.
- If the Audiences cannot be listed, a note says why: the picker is not available here, or the Audiences could not be read for this project's Google Ads account. If the account has no Audiences, or more than the picker shows, a note says that too. The picker lists the first 500 by name.
- The audience signal belongs to the campaign's asset group, which Google Ads builds from the Performance Max creative. If you pick one and leave the creative empty, a message says so and **Create Campaign** stays unavailable.
- If the audience signal would be refused by Google Ads, for example an Audience from another Google Ads account, a message under the picker says why and **Create Campaign** stays unavailable until you remove it.
- If you switch to another campaign type, the section disappears and a notice says your audience signal will not be sent. It is kept, so switching back to Performance Max restores it.
- If a saved campaign holds an audience signal that cannot be sent, a notice above the ads says why, and shows the audience signal when its section is not shown. **Create Campaign** stays unavailable until it is sent or removed, so the audience signal is never dropped. The notice says you are not on the LF marketing team, that audience signals are not available on this deployment, that your access is still being checked, that it can be checked once the brief is saved, or that it could not be checked, with **Retry**. Choose **Remove audience signal** to create without it.

Leave the picker alone and the campaign is created exactly as before, with no audience signal.

## Demand Gen video ads

Each Demand Gen ad is an image ad or a YouTube video ad. Choose one under **Ad format** in the **Demand Gen Creative** section. **Image ad** is the default.

When you choose **Video ad (YouTube)**, the section shows the video ad's fields:

- **YouTube video IDs**: 1 to 5 videos, one per line. Enter the bare video ID, such as dQw4w9WgXcQ, not a link. An ID uses only letters, digits, - and \_.
- **Headlines**: 1 to 5, up to 40 characters each.
- **Long headlines**: 1 to 5, up to 90 characters each.
- **Descriptions**: 1 to 5, up to 90 characters each.
- **Business name**: required once you fill in any field, up to 25 characters.
- **Call to action**: optional. Choose Sign up, Learn more, Book now, Visit site, Watch now, Apply now, Contact us, Download, Get quote, Subscribe or Shop now, or leave it on None.
- **Logo image (1:1)**: exactly one square logo of at least 128 x 128 pixels, as an `https://` link or from the brief's image library.

In headlines, long headlines, descriptions and the business name, Chinese, Japanese, Korean and other full-width characters count as two, and a line can't repeat another in the same list, even in different capitals.

When you choose **Video ad (YouTube)** and the video ad is still empty, its headlines, long headlines, descriptions, business name and call to action are filled in from the brief where it has them, and a note says so. Only a call to action from the list above is filled in. The YouTube videos and the logo are left for you to add: add both to create the video ad, or clear the copy to create the campaign without one. If you go back to **Image ad** without changing the filled-in copy, the video ad is emptied again.

If the image ad has copy, including copy filled in from the brief, and you then choose the video ad, or the other way round, that ad is kept but not sent, and a note under **Ad format** says so. Choose the other format again to send it instead. If you leave every video field empty, the campaign is created without an ad, as it is with an empty image ad.

## Demand Gen ad groups

A Demand Gen campaign can be split into named ad groups, such as Retargeting and Prospecting, each with its own ad. Tick **Split into named ad groups** in the **Demand Gen Creative** section. The first ad group appears, and **Add ad group** adds more, up to 5. **Remove ad group** removes one.

For each ad group:

- **Name**: required. Google Ads names the ad group by this name, such as "Retargeting". Together with the event name and " - Demand Gen | ", it can be up to 255 characters, or 244 for an ad group with a single video ad, because Google Ads names that video ad after the ad group plus " - Video ad". With several ads, each video ad is named after the ad group plus " - " and the ad's name instead (see below). Each ad group needs a different name, and names that differ only in capitals count as the same.
- **Image ad** or **Video ad (YouTube)**: choose one. The ad group shows that ad's fields, with the same rules as the campaign's single ad above. Paste image links; the brief's image library is not offered for ad groups.

Every ad group needs a complete ad. Until every ad group has a name and a complete ad, a message under the ad groups explains what to fix and **Create Campaign** stays unavailable. The same happens if you remove every ad group while the checkbox is ticked: add one, or untick the checkbox.

While the campaign is split, the single image ad or video ad you entered, and any further ads, are kept but not sent, and a note under the checkbox says so. Untick the checkbox to send the single ad instead. Your ad groups are then kept but not sent, and the note says that too.

## Several Demand Gen ads

A Demand Gen ad group can run up to 5 ads. Select **Add another ad** under the ad, in the **Demand Gen Creative** section or inside a named ad group. The ad above becomes ad 1 and gets an **Ad 1 name** box, and **Ad 2** appears below it. **Remove ad** removes one of the added ads; when none is left, the ad group goes back to its one ad.

For each ad:

- **Name**: required. Each ad in an ad group needs a different name, and names that differ only in capitals count as the same. Google Ads names a video ad after its ad group, then " - " and this name, such as "KubeCon NA - Display - Teaser". That name can be up to 255 characters. An image ad's name labels it here and is not sent to Google Ads.
- **Image ad** or **Video ad (YouTube)**: choose one. The ad shows that format's fields, with the same rules as the single ad above. For ad 2 and later, paste image links; the brief's image library is offered for ad 1 of the campaign's own ad group only.

Every ad needs a complete creative. Until every ad has a name and a complete creative, a message under the ads (or, in named ad groups, under the ad groups) explains what to fix and **Create Campaign** stays unavailable.

Several video ads in one ad group is the arrangement Google Ads has been checked to accept. Several image ads, or image and video ads mixed, in one ad group are sent the same way but have not been checked against Google Ads. If Google Ads refuses one of them, the campaign and its ad group may already exist when that ad fails.

## Audiences (Demand Gen)

A Demand Gen ad group can target one Google Ads Audience, such as an Audience built from your customer lists, website visitors and custom segments. The Audience itself is built in Google Ads; here you pick one the account already has. Only the LF marketing team sees the **Audience** picker, because every foundation shares one Google Ads account.

- **Pick an Audience** lists the account's Audiences by name. Type part of a name to narrow the list, then choose one. The picked Audience is shown by name with a remove button; remove it to pick another.
- The campaign's single ad group has one picker, under its ad in the **Demand Gen Creative** section. When the campaign is split into named ad groups, each ad group has its own picker.
- While the campaign is split, an Audience picked for the single ad group is kept but not sent, and a note under **Split into named ad groups** says so. Untick the checkbox to send it. An ad group's Audience is likewise kept but not sent while the checkbox is unticked.
- If the Audiences cannot be listed, a note says why: the picker is not available here, or the Audiences could not be read for this project's Google Ads account. If the account has no Audiences, or more than the picker shows, a note says that too. The picker lists the first 500 by name.
- If an Audience would be refused by Google Ads, for example one from another Google Ads account, a message at the end of the **Demand Gen Creative** section says why and **Create Campaign** stays unavailable until you remove it.
- If a saved campaign holds an Audience that cannot be sent, a notice above the ads says why and lists the Audience when the **Demand Gen Creative** section is not shown. This includes a Demand Gen campaign selected together with a Search campaign. **Create Campaign** stays unavailable until it is sent or removed, so the Audience is never dropped. The notice says you are not on the LF marketing team, that Audiences are not available on this deployment, that your access is still being checked, that it can be checked once the brief is saved, or that it could not be checked, with **Retry**. Choose **Remove audience** (**Remove audiences** for several) to take them out, which clears the notice. While the **Demand Gen Creative** section is shown, each ad group then still needs demographics before you can create the campaign.

While the **Demand Gen Creative** section is shown, every Demand Gen ad group needs an audience: an Audience, or demographics that name at least one value. While the single ad group, or any named ad group, has neither, a message at the end of the **Demand Gen Creative** section says so and **Create Campaign** waits, so a campaign that targets its locations alone is not created here. If the Audience picker is not offered to you, the message suggests setting demographics, or asking the LF marketing team to create the campaign with an Audience.

## Demographics (Demand Gen)

A Demand Gen ad group can be narrowed by age, gender, household income and parental status. Google Ads does not take these on a Demand Gen ad group directly, so LFX One's campaign service builds the values you tick into a new Google Ads Audience for that ad group. Anyone who can create the campaign can set them; they are not limited to the LF marketing team.

- The single ad group's **Demographics** sit under its ad in the **Demand Gen Creative** section, below **Audience**. When the campaign is split into named ad groups, each ad group has its own, so ad groups can reach different people. This works with image ads and video ads alike.
- Tick values under **Age**, **Gender**, **Household income** or **Parental status** to show the ads only to those people. A group with nothing ticked reaches all of it.
- **Unknown** adds the people Google could not classify. It needs at least one other value ticked in the same group.
- A group with every value ticked, **Unknown** included, narrows nothing, so Google Ads leaves it out of the Audience and a note says so. If every group you ticked is like that, **Create Campaign** stays unavailable until you untick a value.
- Demand Gen takes no observed demographics. To leave a group open, as an observed group on Search would be, tick nothing in it. For example, to reach everyone but people aged 18 to 24 and 55 or more, tick 25 to 34, 35 to 44, 45 to 54 and **Unknown** under **Age**, and leave **Household income** and **Parental status** unticked.
- An ad group takes one Audience. While an ad group has an Audience picked, its **Demographics** are replaced by a note, and while it has demographics ticked, its **Audience** picker is replaced by a note. Remove one to set the other.
- While the campaign is split, the single ad group's demographics are kept but not sent, and a note under **Split into named ad groups** says so. An ad group's demographics are likewise kept but not sent while the checkbox is unticked.
- If demographics would be refused by Google Ads, for example beside an Audience on a saved campaign, a message at the end of the **Demand Gen Creative** section says why and **Create Campaign** stays unavailable until you fix it.
- While an ad group has demographics ticked, **Clear demographics** under its boxes unticks them all at once. Use it when a saved campaign holds a value that has no box, which cannot be unticked one by one.
- If a saved campaign holds demographics that cannot be sent, a notice above the ads says why and lists the ad groups when the **Demand Gen Creative** section is not shown. **Create Campaign** stays unavailable until they are sent or cleared. The notice says that Demand Gen demographics are not available on this deployment, that the check is still running, that it can be made once the brief is saved, or that it could not be made, with **Retry**. Choose **Clear demographics** to take them out, which clears the notice. While the **Demand Gen Creative** section is shown, each ad group then still needs an Audience before you can create the campaign.

Tick nothing and the ad group has no demographic Audience, so it needs an Audience from the picker before you can create the campaign.

## Display ad groups

A Display campaign can be split into named ad groups, such as Retargeting and Prospecting, each with its own responsive display ad. Tick **Split into named ad groups** in the **Display Creative** section. The first ad group appears, and **Add ad group** adds more, up to 5. **Remove ad group** removes one.

For each ad group:

- **Name**: required. Google Ads names the ad group by this name, such as "Retargeting". Together with the event name and " - Display Network | ", it can be up to 255 characters. Each ad group needs a different name, and names that differ only in capitals count as the same.
- **The ad**: the same fields and rules as the campaign's single Display ad. Each image field takes pasted image links and, where the brief's image library is available, the same picker as the single ad: pick a stored image that fits the field, or upload one. Removing an ad group takes its images with it; the stored images stay in the brief's library.
- **Copy the single ad into this group**: shown once the campaign's single Display ad holds text or an image. It replaces the ad group's ad with a copy of the single ad, its text and its images, so you can start each ad group from it, including images placed by **Use suggested images**. When the ad group's ad already has text or images, you're asked to confirm first; select **Replace** to copy or **Cancel** to keep it. An empty ad group is copied into straight away. The ad group's name and audiences stay as they were.

Every ad group needs a complete ad. Until every ad group has a name and a complete ad, a message under the ad groups explains what to fix and **Create Campaign** stays unavailable. The same happens if you remove every ad group while the checkbox is ticked: add one, or untick the checkbox.

While the campaign is split, the single Display ad you entered is kept but not sent, and a note under the checkbox says so. Untick the checkbox to send the single ad instead. Your ad groups are then kept but not sent, and the note says that too. Placement exclusions cover every ad group. Each ad group takes its own audiences: see Audiences (Display).

## Audiences (Display)

A Display ad group can target existing audiences from the Google Ads account: user lists, custom audiences, custom affinity segments and interests (Google's affinity and in-market categories). The audiences picked for an ad group are its targeting. Optimized targeting is off unless you tick it (see Optimized targeting above), so Google Ads shows the ads only to these audiences; ticked, Google may also reach people beyond them. The audiences themselves are built in Google Ads; here you pick ones the account already has. The campaign can also exclude user lists. Only the LF marketing team sees these pickers, because every foundation shares one Google Ads account.

- In the **Display Creative** section, the campaign's single ad group has four pickers: **User lists**, **Custom audiences**, **Custom affinity segments** and **Interests**. When the campaign is split into named ad groups, each ad group has its own four pickers instead.
- Where your deployment supports it, there is also a **Combined audiences** picker, for combined audiences already built in Google Ads, on the single ad group and on each named ad group. If a saved brief holds combined audiences but your deployment can't send them, Create waits until you remove them.
- **Excluded user lists** keeps the campaign's ads away from people on those lists. It covers the whole campaign, every ad group included, whether or not the campaign is split. A user list cannot be both targeted and excluded.
- Each picker lists the account's entries by name. Type part of a name to narrow the list, then choose one. Each pick is shown by name with a remove button. Google Ads takes up to 20 in each list; with more, a message says so and **Create Campaign** stays unavailable.
- When the user lists still left to pick in a **User lists** or **Excluded user lists** picker fall into more than one group, a **List type** filter above it narrows that picker to **Customer lists (CRM, HubSpot)**, **Website and app visitors**, **Combined lists** or **Other**, the same groups as the Search audience segment picker. Each picker has its own filter. It starts on **All types**, only changes what that picker shows, and keeps the lists you have already added.
- Google's interests are a long list, so the picker shows the first 500 by name. Type in **Search interests** and choose **Search** (or press Enter) to list the interests whose names contain what you typed.
- While the campaign is split, audiences picked for the single ad group are kept but not sent, and a note says so. Untick **Split into named ad groups** to send them. An ad group's audiences are likewise kept but not sent while the checkbox is unticked.
- If a list cannot be read, a note under its picker says why. If the account has none of a kind, or more than the picker shows, a note says that too.
- If an audience would be refused by Google Ads, for example one from another Google Ads account, a message at the end of the **Display Creative** section says why and **Create Campaign** stays unavailable until you remove it.
- If a saved campaign holds Display audiences that cannot be sent, a notice above the ads says why and lists them. **Create Campaign** stays unavailable until they are sent or removed, so they are never dropped. The notice says you are not on the LF marketing team, that Display audiences are not available on this deployment, that your access is still being checked, that it can be checked once the brief is saved, or that it could not be checked, with **Retry**. Choose **Remove audience** (**Remove audiences** for several) to create without them.

Leave the pickers alone and the campaign is created exactly as before, with no audiences.

## If something is wrong

While **Create Campaign** is unavailable, a line under it says what is holding it, such as an empty **Registration URL** or a section to fix. If a create is refused, the reason appears beside the button.

If a window, adjustment, exclusion, excluded place, placement exclusion, display path, ad, video ad, Demand Gen ad, ad group, negative keyword, Performance Max description, search theme or audience signal would be refused by Google Ads, a message appears under the section and **Create Campaign** stays unavailable until you fix it. Messages give Google's bid modifier rather than a percentage: -20% is a bid modifier of 0.8, and +50% is 1.5.

On a Demand Gen, Performance Max or Display ad, a headline or description (and, on Performance Max, a long headline) can't repeat another in the same list, even in different capitals. A pasted image link, on these ads and in the **Search Creative** section, must be a full `https://` address, and the same image can't appear twice in one image field. Any of these shows a message under the field, and **Create Campaign** stays unavailable until you fix it.

If you switch to a campaign type that does not take one of these settings, the section disappears and a notice tells you that your windows, device settings, demographic exclusions or other demographic settings will not be sent. They are kept, so switching back restores them. Search partners, display paths, more ads and negative keywords are kept the same way when you switch away from Search, and a notice says they will not be sent. Conversion actions you entered are kept the same way when you switch to Performance Max, and a notice in the bidding settings says they will not be sent. Excluded locations are sent for every campaign type. Placement exclusions are sent on Display only, and kept with a notice on the other campaign types. Sitelinks are sent on Search, Demand Gen and Performance Max, callouts and structured snippets on Search and Performance Max, and call extensions, promotions and prices on Search only; each is kept the same way on the other campaign types, with a notice.
