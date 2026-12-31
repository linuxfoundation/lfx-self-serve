---
title: Events campaign event and audience
description: Pick the event for an events campaign from the upcoming events on the Plan tab, then build its email audience on the Audience tab, with this event's lists grouped first and its current registrants suppressed per edition.
audience: [executive-director]
product_area: Dashboards
tags: [campaigns, events, audience, hubspot, suppression, registrants, exclusions]
last_updated: 2026-12-30
---

An events campaign starts from one event. You pick it once, on the **Plan** tab, and the **Audience** tab builds the email audience for that same event.

## Pick the event on the Plan tab

1. Open **Campaigns**, choose **Events Campaigns** in the first dropdown, and go to the **Plan** tab.
2. Choose the event from the list of upcoming Linux Foundation events. Dates and details are read live from the event's page.
3. If the event isn't listed, choose **Enter a URL instead** and paste the event page's address. **Choose from upcoming events** switches back.

If the list of upcoming events can't be loaded, the tab asks you to paste the address instead and offers **Try again**.

## Build the audience on the Audience tab

The Audience tab walks you through five steps, one at a time. A step rail at the top shows where you are and summarises each finished step in one line; a bar at the bottom shows the counts so far and carries the one button that moves you on.

1. **Event** — the event from the brief, so you don't enter it again. Use **Change** only for the rare other page. The event is wanted, not required: **Next** goes on without one, and nothing is then drafted from its page, but you can still build the audience by hand or reuse lists.
2. **Who to reach** — when there is an event, a list is already drafted from its page when you arrive: its past registrants, education enrollees in the brand's courses, and the event page's visitors. Review the criteria and create the list, use **Visitors only (not registered)** or describe the audience yourself to draft again, or switch to **Use existing lists** to find the event's lists in HubSpot and reuse an earlier send's audience. Nothing is created in HubSpot until you preview and confirm.
   Under **Advanced: mailability gate and extra filters**, the gate is the brand's master list, found for you. When none is found for the brand, the section opens by itself: pick one of the portal's master lists from the dropdown, or type the brand and choose **Check what it would hold**. The brand's master list is built from the same lists every master in the portal is: the brand's opt-in contacts, the education enrollees and the event registrations. The screen lists what it found, and **Create** writes that one list to HubSpot and uses it as the gate. A brand with no opt-in list can't have a master list yet: the screen names the list to create in HubSpot first. If the brand already has one, the screen offers it instead of creating another.
3. **Exclusions** — ticked for you (see below). Untick what doesn't apply and add anything else to suppress.
4. **Review and attach** — what the email will reach, in plain English, with **Preview audience size**. **Use these lists for this email** at the bottom attaches the lists as they are; **Or combine them into one HubSpot master list** is under a disclosure for the rare send that needs one.
5. **Quality check** — the checks to run against the attached audience before scheduling the send.

Finished steps collapse to their one-line summary on the rail. Click a finished step on the rail, or **Back** at the bottom, to go back and change it; the later steps keep what you chose.

- Lists found for the event are grouped: **This event** (lists built for this event), **Opt-ins** (people who asked to hear from the project or the Linux Foundation), and **Other lists** (lists you added and lists that need a look before use).
- **List name** is prefilled as the quarter and the event, for example `26Q4 - PyTorch Day Japan 2026`. You can change it before you create the list.

## Exclusions

The **Exclusions** step lists what the send suppresses, grouped as this event's lists, brand opt-outs and the standard suppressions. The standard suppressions and this event's current registrants are ticked for you; at least one must stay ticked.

- The picked event's **current registrants** are suppressed through a `<edition> - Current Registrants` list, found or created in HubSpot by name, so people who already registered don't get the promotion.
- For a co-located event, list the other editions under **Also suppress the current registrants of these editions**, one per line, with the year (for example `Embedded Linux Conference Asia 2026`). Each edition gets its own registrants list. Lines without a year are ignored and flagged. A line that is too long, or more editions than one send allows, is flagged in red, and compose and attach wait until you fix it.
- **Suppress another list** searches HubSpot for any other list to exclude. A list already in the send can't also be suppressed.

The same exclusions apply whether you create a new master list or use existing lists for the email.

## Related

- [Google campaign settings](../google-campaign-settings/index.md)
- [LinkedIn campaign settings](../linkedin-campaign-settings/index.md)
