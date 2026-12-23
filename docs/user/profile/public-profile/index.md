---
title: Your Public Profile
description: What your public LFX profile page shows to visitors, its URL, the top bar and theme, and how visibility is controlled.
audience: [all]
product_area: Profile
tags: [profile, public-profile, visibility, badges, contributions]
last_updated: 2026-12-17
intercom_collection: Profile
---

Your public profile is a page that showcases your badges and your project involvement across the Linux Foundation to anyone, with no sign-in required. Every visitor sees the same page, whether they are signed in or not. It is separate from the private [**Profile**](https://app.lfx.dev/profile) area you use when signed in.

Your public profile is only visible when you set it to public. By default it is private. See [Public profile settings](../public-profile-settings/) to make it public and choose what appears.

## Your public profile URL

When your profile is public, it is available at:

```text
app.lfx.dev/u/<username>
```

`<username>` is your LFX username (your LFID), shown after **LFID:** in your account menu at the bottom of the left sidebar. When your profile is public, [Public profile settings](../public-profile-settings/) shows the exact link, with buttons to copy it or open it.

## What visitors can see

The page is a single column. From top to bottom it shows:

1. **Top bar** — see [The top bar](#the-top-bar) below.
2. **Hero** — your photo over a cover band, your name, icon links to your **GitHub** and **LinkedIn** accounts, your job title and company (with the company logo), and your **About me** text from **Personal information** (or, if you have not set one, an older About me text from your previous profile). Your name, job title, company, About me and GitHub and LinkedIn links appear when the **Personal information** switch in [Public profile settings](../public-profile-settings/) is on. A photo you uploaded in LFX shows even when that switch is off. If you have no photo, a person icon shows instead.
3. **Recognitions** — your Credly badges.
4. **Foundations & projects involvement** — the foundations and projects you take part in.
5. **Footer** — legal links and a **Manage cookie preferences.** link.

**Recognitions** and **Foundations & projects involvement** depend on your [public profile settings](../public-profile-settings/) and whether you have badges or contributions to show. If neither section appears, visitors see only the hero and the footer below the top bar.

> **About me:** The **About me** switch hides only the older About me text from your previous profile. To hide the About me you entered in **Personal information**, turn off **Personal information**, which also hides your name, job title, company and GitHub and LinkedIn links. If **About me** is still on, the older About me text then shows in its place, so turn off both switches to hide all About me text.

### Recognitions

**Recognitions** shows the badges you have earned through Credly, as badge images. Selecting a badge opens it on Credly in a new tab. Up to nine badges show at first. If you have more, select **View all (N)** to see them all, and **Show less** to collapse the list again.

### Foundations & projects involvement

**Foundations & projects involvement** lists the foundations and projects you have contributed to. Each one shows its logo, its name, a **Contributor** badge and the years you were active, for example **Since 2021** for a project you are still active in, or **2019 – 2022** for one you were active in before. Projects you are active in this year come first.

Hover over or focus a project to see a card with your total **Commits**, **PRs** and **Issues** for it. Up to nine projects show at first; select **View all (N)** to see the rest.

### Footer

The footer has the Linux Foundation's **Platform Usage**, **Privacy Policy**, **Trademark Usage** and **Policies** links, and a **Manage cookie preferences.** link for visitors. If another website shows the profile inside a frame, the cookie link doesn't appear and LFX collects no analytics there.

## The top bar

The top bar stays at the top of the page as you scroll. On the left it shows a **Powered by LFX** button that opens [app.lfx.dev](https://app.lfx.dev/). Once you scroll down the page, it shows the Linux Foundation logo, your photo, your name and your job title and company instead.

On the right, what the bar shows depends on who is looking:

| Viewer                 | What the top bar shows                                                                                                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signed-out visitor     | The theme button, **Sign in** and **Create LFX account**. Both open the Linux Foundation sign-in page, where a visitor can sign in or create an account, and then return to your profile. On phones, only **Sign in** shows. |
| You, signed in         | The theme button and **Manage my profile**, which opens your [**Profile**](https://app.lfx.dev/profile) page in a new tab. On phones, the button shows its icon only.                                                        |
| Another signed-in user | The theme button only.                                                                                                                                                                                                       |

When you view your own public profile while signed in, the section descriptions speak to you ("Awards you've earned…") instead of describing you in the third person.

### Light and dark theme

The moon button in the top bar (**Switch to dark theme**) switches the page to a dark theme, and the sun button (**Switch to light theme**) switches it back. The page starts in the light theme. The choice belongs to each visitor, not to you: it is remembered in that visitor's browser for their next visit, and it does not change how the page looks for anyone else.

## When your profile is private

If your profile is set to private, a visitor who opens your `/u/<username>` link sees a **Private Profile** message ("This profile is private. This person has chosen not to share a public profile.") instead of any profile content. None of your sections, contributions or personal details are shown. The message offers **Go to Dashboard** and **Contact Support** buttons.

A link to a username that does not exist shows a different **Profile Not Found** message, so the two cases are distinguishable.

If the page can't be loaded for another reason, visitors see **Something went wrong** and "We couldn't load this profile. Please try again later."

## Keeping your public profile up to date

Changes you make in [Public profile settings](../public-profile-settings/) take effect the next time your public profile is regenerated, so a change may not appear instantly. To update the details shown on your public profile, see [Edit your profile](../edit-profile/).

Changes to your job title and About me in **Personal information** appear on your public profile after it is next regenerated, which happens when you next sign in to LFX or save a change in [Public profile settings](../public-profile-settings/). Changing your company in **Personal information** does not update your public profile yet; it keeps showing the company from your previous profile.

## Related

- [Public profile settings](../public-profile-settings/) — make your profile public and choose which sections show
- [Edit your profile](../edit-profile/) — set the name, photo, About me, and other details that appear
- [Badges](../../badges/) — view the credentials that can appear on your public profile
