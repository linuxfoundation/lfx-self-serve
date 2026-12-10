---
title: Edit Your Profile
description: How to update your name, photo, About me, company, address and contact details and t-shirt size on the Personal information page in LFX Self Serve, including removing your photo and the About me character limit.
audience: [all]
product_area: Profile
tags: [profile, edit, personal-information, about-me, bio, photo, remove-photo, address, location, lfid, username]
last_updated: 2026-12-07
intercom_collection: Profile
---

Use the **Personal information** page to keep your account information current. Your profile helps community members identify and connect with you, helps event organizers plan in-person meetups, and ensures you receive contributor recognition and swag. Some of these details also appear on your [Profile page](../) and, when you make it public, on your [public profile](../public-profile/).

## Where profile details live

Your name, photo, About me, company, job title, address and contact details and t-shirt size are edited on **Account & Settings › Personal information** (`/account/personal-information`). The other Account & Settings pages — work history and affiliations, identities, Linux.com email, individual enrollment, CLAs, transactions, and email, password and developer settings — are covered in the [Account](../../account/) section.

## Open Personal information

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. In the left sidebar, select [**Account & Settings**](https://app.lfx.dev/account) in the card with your name.
3. Select **Personal information** on the landing page, or in the left nav under **Account**.

You can also get there from your [**Profile**](https://app.lfx.dev/profile) page: select **Edit profile** under the Open Profile card on the right (on wide screens), or **Add job title and company** or **Add bio** when those details are empty.

## Edit and save your details

1. Update the fields you want to change (see the tables below).
2. As soon as you make a change, **Revert changes** and **Save changes** appear in the page header.
3. Select **Save changes**. A **Personal information updated** message confirms the save.

On a screen 860px wide or narrower, the buttons sit in a footer at the bottom of the page instead: _You have unsaved changes_, with **Revert** and **Save changes**.

**Save changes** saves every change on the page together. **Revert changes** puts every field back to its saved value. A field over its length limit shows an error (for example, **Must be 100 characters or fewer**) and the page won't save until you fix it.

If you have an LFX Mentorship mentor or mentee profile, a new name or picture is also copied onto it, so your public mentorship pages show it too. Your mentorship photo changes only when you upload a new picture, so a photo you added in Mentorship stays until then.

### Leaving with unsaved changes

If you go to another page before saving, a **Discard unsaved changes?** dialog asks what to do:

- **Keep editing** returns you to the page with your changes in place.
- **Discard changes** leaves the page and drops them.

Reloading or closing the browser tab shows your browser's own leave prompt instead.

### If you're asked to sign in again

Some changes need you to confirm your sign-in first. If LFX sends you to sign in, your unsaved field changes are saved when you return. A photo you were uploading isn't kept: choose the file again. If you were removing your photo, select **Remove photo** again.

If you're using the Edit Profile drawer, invalid unsaved fields keep you in the drawer before sign-in. Correct any format errors first: phone numbers support numbers, spaces, hyphens, parentheses and periods, with an optional leading **+**, but not extensions. Postal codes support letters, numbers, spaces and hyphens. Your edits stay in place while you correct them.

### Profile picture

Select **Upload photo** next to your avatar to choose a new image. The upload happens immediately when you pick a file — it is not held until **Save changes**, and **Revert changes** does not undo it. You can also upload a new photo from the top of your [Profile page](../).

- **Accepted formats:** PNG, JPEG, or WEBP.
- **Maximum size:** 2 MB.

To remove your photo, select the trash button (**Remove photo**) beside **Upload photo**. It shows only while you have a photo. The photo is removed straight away, like an upload, and **Profile photo removed** confirms it. LFX then shows your initials in its place in the sidebar, on your Profile page and on Personal information. Removing your photo doesn't change the photo on an LFX Mentorship profile.

### Personal information

| Field                    | Required | Limit / notes                                                        |
| ------------------------ | -------- | -------------------------------------------------------------------- |
| **First name**           | Optional | Up to 50 characters                                                  |
| **Last name**            | Optional | Up to 50 characters                                                  |
| **About me**             | Optional | Up to **2,000 characters** (see below)                               |
| **Company**              | Optional | Chosen from your work history; add a work experience first to set it |
| **Job title**            | Optional | Up to 100 characters                                                 |
| **Username (read-only)** | —        | Your LFID. You cannot change it                                      |

### Find your LFID (username)

Your LFID (Linux Foundation ID) is the same as your **Username**. When a form or a Linux Foundation team asks for your LFID, give them this username, not your email address. It is shown in the **Username (read-only)** field on **Personal information**, after **LFID:** in your account menu in the sidebar, and at the end of your public profile link on the Open Profile card of your Profile page. You can't change it.

### Address and contact

| Field                 | Required | Notes                                                                           |
| --------------------- | -------- | ------------------------------------------------------------------------------- |
| **Country**           | Optional | Selected from a list; type to search it                                         |
| **State / Province**  | Optional | Up to 50 characters                                                             |
| **City**              | Optional | Up to 50 characters                                                             |
| **Postal / Zip code** | Optional | Up to 20 characters                                                             |
| **Address**           | Optional | Up to 200 characters                                                            |
| **Phone number**      | Optional | Up to 20 characters. Only used for urgent event notifications and swag delivery |

### T-shirt size

Optionally select a t-shirt size (Fitted-Cut Small–2XL, or Straight-Cut Small–3XL) so event organizers can send you swag.

## The About Me character limit

The **About me** field holds up to **2,000 characters**. A live counter below the field shows how many you have used (for example, `250 / 2000`). When you reach the limit, additional typing or pasting is cut off so you never exceed it.

Most characters — including a simple emoji — count as one, even though an emoji takes more space to store. A few elaborate emoji (such as flags or combined "family" glyphs) are built from several joined characters and count as more than one. This matches the limit the Linux Foundation applies when your profile is saved.

## Set your company

The **Company** field is chosen from your work history; hover or focus the help icon beside it for a reminder. Until you add a work experience, the field is disabled and reads **No work experience added**. A company you saved before still appears in the list.

To add or change a work experience entry, open [**Work history & Affiliations**](https://app.lfx.dev/account/work-history) — see [Work history & Affiliations](../../account/work-history/). Your work experience populates the **Company** choices here.

## Email, password, and API token

Adding or verifying email addresses, changing your password, and your developer API tokens are managed on the [**Email settings**](https://app.lfx.dev/account/email-settings), [**Password**](https://app.lfx.dev/account/password) and [**Developer settings**](https://app.lfx.dev/account/developer-settings) pages, under **Settings** in Account & Settings — see [Settings](../../account/settings/). Your primary email, the address LFX sends notifications and account messages to, is chosen there too, with **Make Primary**.

Changing your primary email applies immediately and doesn't change where meeting invitations go — they stay on their current address. If LFX first asks you to confirm your account, sign in when prompted; you're brought back to **Email settings**, where you choose **Make Primary** on your new address to finish.

## Related

- [Profile overview](../) — your Profile page and how to reach it
- [Your public profile](../public-profile/) — the page other people can see at `app.lfx.dev/u/<username>`
- [Open Profile settings](../public-profile-settings/) — control whether your profile is public and which sections it shows
- [Account](../../account/) — work history, identities, CLAs, transactions, and settings
- [Settings](../../account/settings/) — email, password, and developer API tokens
