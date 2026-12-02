---
title: Events campaign event and audience
description: Pick the event for an events campaign from the upcoming events on the Plan tab, then build its email audience on the Audience tab, with this event's lists grouped first and its current registrants suppressed per edition.
audience: [executive-director]
product_area: Dashboards
tags: [campaigns, events, audience, hubspot, suppression, registrants, exclusions]
last_updated: 2026-12-02
---

# Events campaign event and audience

An events campaign starts from one event. You pick it once, on the **Plan** tab, and the **Audience** tab builds the email audience for that same event.

## Pick the event on the Plan tab

1. Open **Campaigns**, choose **Events Campaigns** in the first dropdown, and go to the **Plan** tab.
2. Choose the event from the list of upcoming Linux Foundation events. Dates and details are read live from the event's page.
3. If the event isn't listed, choose **Enter a URL instead** and paste the event page's address. **Choose from upcoming events** switches back.

If the list of upcoming events can't be loaded, the tab asks you to paste the address instead and offers **Try again**.

## Build the audience on the Audience tab

The Audience tab uses the event from the brief, so you don't enter it again.

- **Draft from event page** drafts the event's audience: its past registrants, education enrollees in the brand's courses, and the event page's visitors. **Visitors only (not registered)** drafts only the page's visitors. Nothing is created in HubSpot until you preview and confirm.
- Lists found for the event are grouped: **This event** (lists built for this event), **Opt-ins** (people who asked to hear from the project or the Linux Foundation), and **Other lists** (lists you added and lists that need a look before use).
- **List name** is prefilled as the quarter and the event, for example `26Q4 - PyTorch Day Japan 2026`. You can change it before you create the list.

## Exclusions

The **Exclusions** step lists what the send suppresses, grouped as this event's lists, brand opt-outs and the standard suppressions.

- The picked event's **current registrants** are suppressed through a `<edition> - Current Registrants` list, found or created in HubSpot by name, so people who already registered don't get the promotion.
- For a co-located event, list the other editions under **Also suppress the current registrants of these editions**, one per line, with the year (for example `Embedded Linux Conference Asia 2026`). Each edition gets its own registrants list. Lines without a year are ignored and flagged. A line that is too long, or more editions than one send allows, is flagged in red, and compose and attach wait until you fix it.
- **Suppress another list** searches HubSpot for any other list to exclude. A list already in the send can't also be suppressed.

The same exclusions apply whether you create a new master list or use existing lists for the email.

## Related

- [Google campaign settings](../google-campaign-settings/index.md)
- [LinkedIn campaign settings](../linkedin-campaign-settings/index.md)
