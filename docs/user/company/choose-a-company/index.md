---
title: Choose and switch a company
description: Pick the company you are viewing in the Company lens, switch to another one, view every company you have access to in one company family together, read the company in a page address, and understand the messages on a link that does not open a company.
audience: [all]
product_area: Company
tags: [company, org, org-lens, switcher, switch-company, roll-up, company-family, url, not-found, access]
last_updated: 2026-12-10
intercom_collection: Company
---

These steps apply to anyone with access to at least one company in the Company lens, such as a company admin (editor or viewer), a CLA (Contributor License Agreement) Manager, or an initial CLA Manager designee (the person nominated to sign the company's corporate CLA and become its first CLA Manager). Admin and viewer access to a company is granted by that company's own Company Lens administrators, not by the Linux Foundation.

The company switcher at the top of the sidebar names what you are viewing, and every page in the lens (**Dashboard**, **Memberships**, **Projects**, and the rest) follows it. Usually that is one company. When you have an admin or viewer role on two or more companies in one company family, you can also view those companies together; see [What is a company family roll-up?](#what-is-a-company-family-roll-up).

## How do I choose a company in the Company lens?

You choose a company from the company switcher at the top of the sidebar, once you are in the Company lens.

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select **Company** in the lens switcher. On a larger screen, you land on the **Dashboard** of the selected company. On a phone or small screen, selecting **Company** in the navigation menu only shows that lens's menu: select **Dashboard** in it to open the page. If your only role on that company is CLA Manager or initial CLA Manager designee, you land on its **EasyCLA** page instead, because that is the only page you can open for it, and on a phone or small screen **EasyCLA** is the only page in its menu. See [Where do I find EasyCLA?](../easycla/#where-do-i-find-easycla).
3. Select the company switcher at the top of the sidebar. It shows the company's logo, its name, and your role on it.
4. Select a company from the list. A check mark marks the one you are viewing.

The first time you open the Company lens, LFX selects one of your companies for you. It is not always the one where you have the most access, so check the name in the company switcher and switch if you need a different one. Your browser remembers the company you last selected for 30 days.

If you can open only one company, the switcher shows that company without a list to open, because there is nothing to switch to.

## How do I switch to a different company?

Open the company switcher at the top of the sidebar and select another company. You stay on the same page, now showing the company you picked, unless your only role on that company is CLA Manager or initial CLA Manager designee: then you land on its **EasyCLA** page, the only page you can open for it.

1. Select the company switcher at the top of the sidebar.
2. Select the company you want. On a keyboard, use the arrow keys to move through the list and press Enter to select.

After a switch, the browser's Back button returns you to the company you were viewing before. If the address you switched from had no company in it, such as `/company` or `/company/projects`, Back takes you to the page you visited before that one instead. If you switched from a page that says why a link did not open a company, Back returns you to that page. An **Employees** selection on a page does not carry over to the new company, because it was a list of the previous company's people.

## What is a company family roll-up?

A company family roll-up shows, on the same pages, every company in one company family where you have an admin or viewer role, instead of one company at a time. A company family is a parent company and the companies under it, such as its subsidiaries.

- **When you are offered one:** for each company family in which you have an admin or viewer role, including an inherited one, on two or more companies. If you have two or more companies in each of two families, you are offered a roll-up for each family.
- **What it covers:** the companies in that family where you have an admin or viewer role. Companies where your only role is CLA Manager or initial CLA Manager designee are not part of a roll-up.
- **How it is listed:** first in the company switcher, above your companies, as **All**, the family's name and **Companies** (for example, **All Acme Companies**), with the line **Combined view of related companies** and how many companies it covers, such as **3 companies**.

## How do I view the companies in a family together?

You view them together by selecting the family's roll-up in the company switcher.

1. Select the company switcher at the top of the sidebar.
2. Select the roll-up at the top of the list, such as **All Acme Companies**. On a keyboard, use the arrow keys to reach it and press Enter.

The roll-up opens on its **Memberships** page. To go back to one company, open the company switcher and select that company.

These pages show a company family, and each explains what it shows for one:

- [Company Overview](../company-overview/#what-does-the-company-overview-show-for-a-company-family) (**Dashboard**)
- [Memberships](../memberships/#what-does-the-memberships-page-show-for-a-company-family)
- [Projects](../projects/#what-does-the-projects-page-show-for-a-company-family)
- [People](../people/#what-does-the-people-page-show-for-a-company-family)
- [Code Contributions](../code-contributions/#what-does-the-code-contributions-page-show-for-a-company-family)
- [Events](../faq/#what-does-the-events-page-show-for-a-company-family)
- [Training & Certification](../training/#what-does-the-training-amp-certification-page-show-for-a-company-family)

**Meetings**, **Groups**, **ROI Metrics**, **EasyCLA**, **Company Profile** and **Crowdfunding** cover one company at a time. For a company family, the sidebar has none of these six pages, and opening any of them, such as from a bookmark, takes you to the family's **Memberships** page. To use one of them, select one company in the company switcher.

If your access changes so that a roll-up is no longer offered to you, LFX switches you to one of your companies, in the same family when you have one there, and reloads the page for it.

## What does my role in the company switcher mean?

The line under the company's name in the switcher is your role on that company. Hover over it to see what it lets you do.

| Role in the switcher                 | What it means                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| **Company Admin Editor**             | You can view and edit this company's profile, members and settings                                                             |
| **Company Admin Viewer**             | You can view this company's details, but not edit them                                                                         |
| **Company Admin Editor (Inherited)** | You can view and edit this company through your admin access to a related company                                              |
| **Company Admin Viewer (Inherited)** | You can view this company through your access to a related company                                                             |
| **(Original)** after a direct role   | Your role was granted directly on this company. The label is added when some of your other access comes from related companies |
| **CLA Manager**                      | You are a CLA Manager or initial CLA Manager designee for this company. Only its **EasyCLA** page opens                        |

In the list of companies, hovering over an inherited role shows **Inherited from your access to** followed by the related company's name. If the line says **Member** or **Non-member** instead of a role, you have no admin role on that company, and the label tells you whether it is an LF member.

## Why is a company missing from the switcher?

The company switcher lists the companies where you have an admin or viewer role, including a role inherited from a related company, and the companies where your only role is CLA Manager or initial CLA Manager designee. A company can be missing when you have none of these roles on it, when part of your list did not load, or when your CLA Manager role was added in the last 30 minutes and has not reached the Company lens yet.

Companies where you have an admin or viewer role come first. Companies where your only role is CLA Manager or initial CLA Manager designee follow them, labelled **CLA Manager**, and each opens on its **EasyCLA** page. A company where you have both an admin or viewer role and a CLA Manager role is listed once, with your admin or viewer role, and opens the full lens.

Messages in the switcher:

- **No companies found** — you have no companies to list.
- **Some of your companies may be missing from this list. Retry to reload.** — part of your list, or your company family roll-ups, did not load. Select **Retry** to reload it. You can still select the companies and roll-ups that are listed.

## What does the company in a page address mean?

Every Company lens page address names the company it shows, in the form `/company/<company>/<page>`. For example, `app.lfx.dev/company/<company>/projects` opens the **Projects** page of that company.

- `<company>` is the company's short name, in lowercase letters, numbers, and hyphens. A company without a short name is addressed by its 18-character account ID, which starts with `001`.
- `/company/<company>` on its own opens that company's **Dashboard**, or its **EasyCLA** page when your only role on it is CLA Manager or initial CLA Manager designee.
- A link you share names the company, so the person who opens it sees the same company, as long as they have access to it.
- An older address without a company, such as `/company/projects`, still opens. It shows the company you have selected, which may not be the one the sender was viewing. The address usually fills in that company's name when the page loads, but not always, so before you share a link, check that it reads `/company/<company>/<page>`.
- `/company/family-<account ID>/<page>` is a company family roll-up, where `<account ID>` is the 18-character account ID of the family's top company. Opening it switches you to that roll-up. A link you share opens the roll-up for someone who has an admin or viewer role on two or more companies in that family; anyone else who has a company is switched to one of their own companies.

Opening an address for a company you have access to switches your selection to that company, as if you had picked it in the switcher. Your browser remembers a roll-up you select for 30 days, the same as a company.

## What happens when a link does not open a company?

When a link names a company that does not exist, that you do not have access to, or that cannot be loaded right now, you land on a page that says why, in place of the company's pages. The page never names the company in the link, so a link cannot reveal a company you have no access to. A link that names the company by its short name also lands here when the lookup fails for a moment, so try a link you trust again before asking for access.

| Message                                                                                                                                               | What it means and what to do                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **You do not have access to this company**, with **This link points to a company that is not on your list.**                                          | The company in the link is not one you have access to, but you have access to others. Select one of the companies listed under the message to open it. If your list has not loaded, no companies are listed. To get access to the company in the link, select **Ask for access to the company in this link**.                                                                        |
| **You do not have access to this company**, with **Access is granted by the company's own Company Lens administrators, not by the Linux Foundation.** | You do not have access to any company in the Company lens. Ask your company's Company Lens administrators to grant you access. If you are not sure who they are, your company's open source program office (OSPO) is a good place to start. For help, select **Contact support**. To see public open source activity without access, select **See public activity in LFX Insights**. |
| **Some companies could not be loaded**                                                                                                                | A temporary problem loading your companies. Nothing has been removed from your access. Select **Retry**.                                                                                                                                                                                                                                                                             |

## Related sections

- [Company](../) — what the Company lens covers
- [EasyCLA](../easycla/) — corporate CLAs (Contributor License Agreements) for the selected company
- [Company FAQ](../faq/) — short answers about the Company lens
