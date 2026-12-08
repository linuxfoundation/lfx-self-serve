---
title: Profile
description: Your Profile page in LFX Self Serve — your photo, name, role and bio, your recognitions, project involvement and group seats, and your public profile.
audience: [all]
product_area: Profile
tags: [profile, about-me, photo, recognitions, badges, involvement, groups, public-profile, visibility]
last_updated: 2026-12-05
intercom_collection: Profile
---

Your **Profile** page (`/profile`) shows who you are and what you do across Linux Foundation programs: your photo, name, role and bio, the badges you have earned, the projects you take part in and the groups you hold seats on. Your personal details are stored with your Linux Foundation account (Auth0, via the LFX auth service) and control how you appear to other community members.

You edit your details on the **Personal information** page in **Account & Settings**, and you choose how much of your profile is public in the **Open Profile settings** drawer.

For account management beyond your identity — work history and affiliations, connected identities, Linux.com email, individual enrollment, CLAs, transactions, and email, password and developer settings — see the [Account](../account/) section.

## Your personal profile

The information below covers **your individual** LFX identity — the profile tied to the email address you use to log in.

### What you can do

- See your photo, name, job title, company, location and bio in one place
- Upload a new profile photo straight from the page
- Review your badges, the projects you take part in and the groups you hold seats on
- Jump to the pages that edit your details, identities and affiliations
- Publish a public profile and choose which sections it shows

### Who this applies to

All authenticated users have a profile. Every user can view and edit their own profile.

### Navigation

Go to **app.lfx.dev**. In the left sidebar, the card with your name has two links:

- [**Profile**](https://app.lfx.dev/profile) opens your Profile page.
- [**Account & Settings**](https://app.lfx.dev/account) opens the Account & Settings landing page, which lists every account and settings page. See [Account](../account/).

The **Settings** item in your account menu also opens Account & Settings.

## What your Profile page shows

### Your photo, name and bio

The top of the page shows:

- **Your photo.** Hover over it (or tap it on a touch screen) and select **Upload photo**, or **Upload new photo** if you already have one, to choose a new image. It uploads as soon as you pick a file. Accepted formats are PNG, JPEG or WEBP, up to 2 MB.
- **Your name**, with a GitHub button beside it when a GitHub account is linked to your profile.
- **Your job title and company**, with your company's logo when it matches an entry in your work history, and your **location** (city and country).
- **Your bio** (About me).
- **Member since:** the date you created your account.

If you have no job title or company yet, select **Add job title and company**. If you have no bio, a note offers **Add bio**. Both open [Personal information](./edit-profile/), where you edit every detail shown here.

### Sections

Below the header, the page has three sections. Each has a **Missing a …?** hint (hover or focus it for an explanation) and a shortcut on the right.

| Section                                | What it shows                                                                                                                                                                                                                                  | Shortcut                                                                           |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Recognitions**                       | The badges you have earned through Credly, with a **Speaking** tag on event-speaking badges. Hover or focus a badge for its description and issue date; select it to open it on Credly. Badges you haven't accepted yet are not shown.         | [**Earn badges**](https://app.lfx.dev/me/training) opens Training & Certifications |
| **Foundations & projects involvement** | The projects you take part in, each with your role (**Maintainer** or **Contributor**) and the years you were active, current ones first. Hover or focus a project for your role and dates.                                                    | [**Manage affiliations**](https://app.lfx.dev/account/work-history)                |
| **Group participation**                | The governing boards, technical steering committees and working groups you hold a seat on. Each card shows the foundation or project, the group's type and its member count. Hover or focus a card for your role; select it to open the group. | [**Find groups**](https://app.lfx.dev/groups)                                      |

Each section shows up to nine items (six groups) at first. Select **View all (N)** to see the rest, and **Show less** to collapse it again. A section with nothing to show says so, for example **No badges yet**.

Badges come from Credly, and projects and groups are matched to the emails and accounts on your profile. If something is missing, add the email or account you use in [**Identities**](https://app.lfx.dev/account/identities) — see [Identities](../account/identities/).

### When no activity is found

If all three sections are empty, the page shows **We haven't found any activity for you yet**, with **Add an email** and **Connect GitHub** buttons. Both open [**Identities**](https://app.lfx.dev/account/identities), where you add the emails and accounts you use in open source so LFX can match your work to you.

### The Open Profile card and links

On screens wider than 1024 pixels, a panel on the right holds the **Open Profile card**. It shows your public profile link (`<host>/u/<username>`) with a **Public** or **Private** status icon:

- While your profile is private, the card reads **Show the world what you build** and offers **Make my profile public**.
- While your profile is public, the card reads **Your profile is public** and offers **View my public profile**, which opens your public page, and a gear button, **Open Profile settings**.
- If your visibility can't be read, the card shows an **Open Profile settings** button instead.

Below the card are three links:

- **Edit profile** opens [**Personal information**](https://app.lfx.dev/account/personal-information) — see [Edit your profile](./edit-profile/).
- **Manage identities** opens [**Identities**](https://app.lfx.dev/account/identities).
- **Manage affiliations** opens [**Work history & Affiliations**](https://app.lfx.dev/account/work-history).

On narrower screens the panel is hidden. Use the sidebar's [**Account & Settings**](https://app.lfx.dev/account) link to reach the same pages. The **Open Profile settings** drawer opens only from the card, so use a wider window to change your public profile.

## Your public profile

Separate from your private details, you can publish a **public profile** — a page at `app.lfx.dev/u/<username>` that showcases your contributions and credentials to anyone. It is private by default.

To make it public and choose which sections appear, open the **Open Profile settings** drawer from the Open Profile card on your Profile page: select **Make my profile public** while your profile is private, or the gear button (**Open Profile settings**) while it is public. The drawer has **Blocks** and **Personal data** tabs. Nothing saves until you select **Save changes**, which also closes the drawer; **Cancel** closes it without saving.

- [Your public profile](./public-profile/) — what visitors can see
- [Open Profile settings](./public-profile-settings/) — make it public and control its sections

## Your company's profile

Your company's logo, description, website and addresses are on a separate page in the Company lens. See [Company Profile](../company/company-profile/).

## Related sections

- [Edit your profile](./edit-profile/) — update your name, photo, About me, address and contact details on the Personal information page
- [Your public profile](./public-profile/) — the page others can see at `app.lfx.dev/u/<username>`
- [Open Profile settings](./public-profile-settings/) — control whether your profile is public and what it shows
- [Account](../account/) — work history, identities, Linux.com email, individual enrollment, CLAs, transactions and settings
- [Badges](../badges/) — view your earned credentials
- [Trainings](../trainings/) — view your enrolled training programs
