---
title: Newsletter campaigns
description: Draft one issue of a brand's newsletter on the Campaigns page — pick the brand and its previous issues, write the issue from your notes, reuse the previous issue's recipients, and stage the draft in HubSpot.
audience: [executive-director]
product_area: Dashboards
tags: [campaigns, newsletter, email, hubspot, brand, issue, notes, draft, staging, recipients, plan, implement]
last_updated: 2026-12-30
intercom_collection: Dashboards
---

**Newsletter Campaigns** drafts one issue of a brand's newsletter and stages it as an email draft in HubSpot. The issue is written from your notes alone, in the structure and voice of the brand's previous newsletters. Nothing is scraped, and no item, date or link that is not in your notes is added. Each issue is its own brief, named by the brand and the issue.

## Where to find it

1. Open **Campaigns** in the Foundation lens.
2. In the first selector, choose **Newsletter Campaigns**. It is listed after **Events Campaigns** and **Education Campaigns**.

A newsletter has three tabs: **Plan**, **Implement** and **Monitor**. It has no **Audience** tab; its recipients are set on **Implement**.

## Plan the issue

In **Which newsletter issue?**:

1. Choose the **Brand**. The list shows the brands that have sent a newsletter from the HubSpot portal, most recent first. The first load can take up to a minute: a **Reading the portal** panel shows which read is running and for how long, both here and while the brand's previous newsletters are found.
2. Enter the **Issue**, for example the month or issue number.
3. Under **Previous newsletters**, check which issues to learn from. The most recent issues start ticked; untick any you don't want. The first ticked issue in the list is marked **Template**: the new issue is cloned from it and reuses its recipients. If no sent newsletter is found for the brand, check the brand spelling.
4. Write your **Notes for this issue**: the items, dates and links it should carry. Only the links in your notes appear in the issue. Notes over the character limit are refused, not cut.
5. Optionally, under **Offers and news from the brand's site**, enter up to three pages to check (pre-filled from the links in the last issue) and choose **Find offers & news**. Add any suggestion you want to your notes.
6. Choose **Generate Brief**.
7. Review the brief, then choose **Proceed to Implement**. If you edited the brief, the button reads **Save & Proceed to Implement**. Nothing is written and no recipients are attached until you do.

If a brief was already saved for the same brand and issue, it is offered under **Saved brief**, and its notes fill the notes box until you edit them.

## Implement and stage

On the **Implement** tab:

- **Preparing this issue** appears at the top while the page is working: attaching the recipients and writing the draft when you arrive, and creating the HubSpot draft when you stage. It lists the steps and the seconds the running one has taken.
- **Send audience** reuses the template issue's recipients when all its lists can still be used. Reading them can take up to a minute. Otherwise it shows suggested recipients: review both the **Send to** and **Exclude** lists, then choose **Use these recipients**. **Who this issue goes to** describes the attached lists in plain words.
- The issue is written from your notes automatically when you proceed to **Implement**. Wait for the draft, then review the preview and edit it if needed. If writing fails, choose **Generate email content** to try again; choose **Regenerate** only to rewrite an existing draft.
- **Header image** shows the picture the template issue opens with. Keep it, **Upload an image** (a PNG or JPEG up to 10 MB), or **Use an image link**: a direct link to an image, or a Google Drive share link to one. A Drive file must be shared as **Anyone with the link**; LFX fetches it when the draft is staged. A replacement goes exactly where the previous header sat, so the header's layout does not change. Alt text and the link the image opens are prefilled from the previous header and can be edited. The **Preview** opens with the header you chose: the previous issue's picture, your uploaded file, or the name of a linked image (a linked image is shown as a picture only when HubSpot or a Linux Foundation event site hosts it). **Change image** in the preview takes you back to **Header image**.
- **Images** lists the pictures in the template issue's content, one slot each: **Image 1**, **Image 2** and so on, in reading order. Each is kept where it was unless you replace it, and the draft marks its place with a line such as `[Image 1: The team]`, which the image takes when the draft is staged. For each slot, keep the previous issue's image, **Upload an image**, or **Use an image link**, as for the header. An image link in your notes (a direct link to a PNG, JPEG or GIF, or a Google Drive share link) is offered to the slot of the same number. WebP, AVIF and SVG links are not used, because HubSpot drafts can only be given PNG, JPEG and GIF images. A direct image link is chosen for it until you choose otherwise; a Google Drive link is only offered, because its address cannot show whether the file is an image, so choose it yourself once you know it is one; a link beyond the template issue's images gets a slot of its own, added after the content. Alt text and the link an image opens are prefilled from the previous issue's image. Up to 10 slots are staged. Each `[Image N]` line is a paragraph of its own at the top level of the copy; if the copy wraps everything in one block, the lines go after it, and a line typed inside another block is moved out so it does not appear in the email as text. The **Preview** shows the body's `[Image N]` lines as text and, below the body, a card per slot with the picture the draft will carry there: the previous issue's picture, your uploaded file, or the name of a linked image (shown as a picture only when HubSpot or a Linux Foundation event site hosts it). **Change images** in the preview takes you back to **Images**.
- If the issue is cloned from an older newsletter rather than the brand's latest, **Header image** and **Images** are not offered: LFX reads the images of the latest issue only, so the draft keeps the chosen issue's header and images where they were, and a note says so. To change images, tick the latest issue on **Plan**.
- **Run an A/B test** to try two subject lines. Tick it, then enter or generate a **Variant B subject** and, if you like, a **Variant B preheader**; the issue's content is the same in both. A generated variant B leads with a different item from your notes than subject A does. HubSpot sends subject A and subject B to a sample of the list and the winner to the rest. The variant appears beside the draft in HubSpot's A/B panel. HubSpot cannot A/B test an email that sends by recipients' time zones: if the previous issue is set up that way, staging says so, and you can untick the test or pick another previous issue on the Plan tab. After staging, a line under the draft message says whether variant B was created, with its id, or that HubSpot reported none.
- Choose **Stage Email Draft**. While the button is disabled, the reason is shown as text beside it, for example that the recipients are still being attached. Staging clones the template issue and replaces its content with what you see, one block per item. The template issue's header, footer, social links, fonts and colours are usually kept, and its header image unless you replaced it. Its content images are kept at their `[Image N]` lines unless you filled those slots; its buttons are not carried over. A staging warning says how many of the previous issue's images the draft keeps, and names any slot whose image could not be added. If its footer can't be kept, the draft gets the standard Linux Foundation footer instead and a warning says so.

Read any staging warnings, then check the draft, including its footer, in HubSpot before sending. LFX stages the draft; it never sends it.

## Monitor

The **Monitor** tab reads the send statistics of the issue's staged email from HubSpot. A draft that nobody has sent yet is listed under **drafts have no numbers yet**, with the campaign and HubSpot's reason. This is the normal state of a staged draft, not an error: opens and clicks appear after someone sends the draft in HubSpot. An issue sent more than 30 days ago is outside what the tab reads.
