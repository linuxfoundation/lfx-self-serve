---
title: Public Profile Settings
description: Make your LFX profile public or private and choose which sections appear on your public profile page, in the Open Profile settings drawer.
audience: [all]
product_area: Profile
tags: [profile, public-profile, visibility, privacy, settings]
last_updated: 2026-12-17
intercom_collection: Profile
---

Public profile settings control whether your [public profile](../public-profile/) is visible and which sections it exposes. You manage them in the **Open Profile settings** drawer. Your profile is private by default, so nothing is shown publicly until you make it public.

## Open the settings

1. Sign in to [app.lfx.dev](https://app.lfx.dev) and select [**Profile**](https://app.lfx.dev/profile) in the left sidebar.
2. On the right side of the page, find the Open Profile card. It shows your public profile link and whether your profile is public or private.
3. Open the drawer from the card:
   - If your profile is private, the card reads **Show the world what you build**. Select **Make my profile public**.
   - If your profile is public, the card reads **Your profile is public**. Select the gear button (**Open Profile settings**) next to **View my public profile**.
   - If LFX couldn't read your current setting, the card shows an **Open Profile settings** button instead.

The **Open Profile settings** drawer opens from the right side. **Make my profile public** only opens the drawer; nothing changes until you save. The Open Profile card shows on wider screens only (wider than 1024 pixels).

## Make your profile public or private

At the top of the drawer, the **Profile visibility** switch has two options:

- **Private** (default) — your profile is hidden and no sections are exposed.
- **Public** — your profile is visible at `app.lfx.dev/u/<username>`.

When you switch to **Public**, **General profile information**, **About me** and **Personal information** are turned on for you, and a link to your public profile appears below the switch. Use the copy button (**Copy link**) to copy it to your clipboard, or **Open** to open the page in a new tab. You can turn any section on or off afterward.

Switching back to **Private** turns every section off. While the profile is private, the section switches are dimmed and can't be changed.

## Choose which sections appear

When your profile is public, you can adjust the section switches on the **Blocks** and **Personal data** tabs. Not every switch corresponds to a separate section on your public page.

### Blocks tab

| Switch                    | What it shows                                        |
| ------------------------- | ---------------------------------------------------- |
| **Project contributions** | Commits, pull requests, and issues across projects.  |
| **Committees & groups**   | Committee and group memberships and roles.           |
| **Event speaking**        | Talks and sessions you have presented at events.     |
| **Training enrollment**   | Training programs you have enrolled in or completed. |
| **Certifications**        | Certifications you have earned.                      |
| **Badges**                | Credentialing badges earned across projects.         |
| **Skills**                | Skills listed on your profile.                       |

### Personal data tab

| Switch                          | What it shows                                                                                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **General profile information** | Groups About me and Personal information. Turning it off hides both.                                                                                               |
| **About me**                    | An older About me text from your previous profile. It shows only when your current About me is not shown.                                                          |
| **Personal information**        | Your name, job title, company, About me, and GitHub and LinkedIn links at the top of your public profile. A photo you uploaded in LFX shows even when this is off. |

**About me** and **Personal information** sit under **General profile information**. Turning **General profile information** on or off turns both of them on or off with it, and it stays on while either of them is on.

> **What controls the top of your public profile:** **Personal information** shows your name, job title, company, GitHub and LinkedIn links and the About me you entered in **Personal information**. Turn it off to hide all of them. A photo you uploaded in LFX still shows when it is off. **About me** shows only an older About me text from your previous profile, and only when your current About me is not shown. **General profile information** doesn't control anything on its own; it turns the other two on or off together. See [Your public profile](../public-profile/).

The public page shows your profile header. It can also show **Foundations & projects involvement** and **Recognitions** when there are contributions or badges to display. **Committees & groups**, **Event speaking**, **Training enrollment**, **Certifications** and **Skills** don't have separate sections on the public page.

## Save or cancel your changes

Changes in the drawer are not saved until you select **Save changes** at the bottom of the drawer. The button is available once you have changed something. Saving also closes the drawer, and a message confirms it:

- **Your profile is now public** or **Your profile is now private** when you changed the **Profile visibility** switch.
- **Open Profile settings saved** when you changed only the section switches.

The Open Profile card on your Profile page updates as soon as the drawer closes.

Select **Cancel** to close the drawer without saving. The next time you open it, it shows your saved settings again.

If saving fails, the drawer stays open with your changes and shows "Couldn't save your Open Profile settings. Please try again." If your settings can't be loaded when the drawer opens, it shows "Couldn't load your Open Profile settings." with a **Try again** button.

Saved changes take effect the next time your public profile is regenerated, so they may not appear on your public page instantly.

## Related

- [Your public profile](../public-profile/) — what visitors see at `app.lfx.dev/u/<username>`
- [Edit your profile](../edit-profile/) — set the name, photo, About me, and other details that appear
