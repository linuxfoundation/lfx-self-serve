---
title: Account & Settings
description: Manage your LFX account in Account & Settings — personal information, work history and affiliations, identities, Linux.com email, individual enrollment, CLAs, transactions, email settings, password, and developer settings.
audience: [all]
product_area: Account
tags: [account, settings, personal-information, affiliations, identities, linux-com-email, individual-enrollment, cla, transactions, password, developer]
last_updated: 2026-12-05
intercom_collection: Account
---

**Account & Settings** is where you manage everything tied to your Linux Foundation account: your personal information, work history and affiliations, linked identities, Linux.com email, Individual Supporter membership, Contributor License Agreements, purchase history, and your email addresses, password, and API tokens.

What other people see about you is shown on your [Profile](../profile/) page. Most of what it shows is edited here.

## What you can do

- Update your name, photo, bio, job title, address and contact details, and t-shirt size
- Review and update your work history and project affiliations
- Manage the identities used to attribute your contributions
- Claim a Linux.com email alias and choose where it forwards
- Enroll in the Linux Foundation Individual Supporter plan
- View your Individual CLAs (ICLAs) and your coverage under a Corporate CLA (CCLA), and start signing a new CLA
- View your Linux Foundation purchase history
- Manage your email addresses, password, and developer API tokens

## Who this applies to

All authenticated users have an account. Every user can view and manage their own Account & Settings pages.

## Open Account & Settings

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select [**Account & Settings**](https://app.lfx.dev/account) in the card with your name at the top of the left sidebar, next to **Profile**. You can also open your account menu at the bottom of the sidebar and select **Settings**.

The Open Profile card on the [Profile](../profile/) page links here too: **Edit profile** opens **Personal information**, **Manage identities** opens **Identities**, and **Manage affiliations** opens **Work history & Affiliations**.

## The landing page

[`/account`](https://app.lfx.dev/account) opens a landing page with the heading **Account & Settings** and _Manage your work history, linked identities, agreements, billing and sign-in._ It lists every page under two groups, **Account** and **Settings**. Each row shows the page name and a one-line description. Select a row to open that page.

## Navigation

Every page keeps the **Account & Settings** heading at the top and a left nav with the same two groups. The current page is highlighted. On a screen 860px wide or narrower, the left nav is replaced by a drop-down list under the page description, with the pages grouped under **Account** and **Settings**. Choose a page from it to open that page.

| Group    | Page                        | Route                                                                                 | Documentation                                                  |
| -------- | --------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Account  | Personal information        | [`/account/personal-information`](https://app.lfx.dev/account/personal-information)   | [Edit your profile](../profile/edit-profile/)                  |
| Account  | Work history & Affiliations | [`/account/work-history`](https://app.lfx.dev/account/work-history)                   | [Work history & Affiliations](./work-history/)                 |
| Account  | Identities                  | [`/account/identities`](https://app.lfx.dev/account/identities)                       | [Identities](./identities/)                                    |
| Account  | Linux.com email             | [`/account/linux-email`](https://app.lfx.dev/account/linux-email)                     | [Linux.com email](./linux-email/)                              |
| Account  | Individual Enrollment       | [`/account/individual-enrollment`](https://app.lfx.dev/account/individual-enrollment) | [Individual Enrollment](./individual-enrollment/)              |
| Account  | CLAs                        | [`/account/clas`](https://app.lfx.dev/account/clas)                                   | [CLAs](./my-clas/)                                             |
| Account  | Transactions                | [`/account/transactions`](https://app.lfx.dev/account/transactions)                   | [Transactions](./transactions/)                                |
| Settings | Email settings              | [`/account/email-settings`](https://app.lfx.dev/account/email-settings)               | [Settings: Email settings](./settings/#email-settings)         |
| Settings | Password                    | [`/account/password`](https://app.lfx.dev/account/password)                           | [Settings: Password](./settings/#password)                     |
| Settings | Developer settings          | [`/account/developer-settings`](https://app.lfx.dev/account/developer-settings)       | [Settings: Developer settings](./settings/#developer-settings) |

Old links to account pages under `/profile/...`, such as `/profile/identities`, `/profile/clas` or `/profile/settings#password`, open the matching `/account/...` page.

## Save changes

Pages with editable fields, such as **Personal information** and the forwarding address on **Linux.com email**, don't save as you type. When you change something, **Revert changes** and **Save changes** appear in the page header. On a screen 860px wide or narrower, they sit in a footer at the bottom of the page instead: _You have unsaved changes_, with **Revert** and **Save changes**. If you try to leave with unsaved changes, a **Discard unsaved changes?** dialog asks you to **Keep editing** or **Discard changes**.

Other pages save each action on its own, such as **Change Password** or a menu action on an email address.

## Related sections

- [Profile](../profile/) — the page that shows your work, recognitions and groups, and links to your public profile
- [Edit your profile](../profile/edit-profile/) — the **Personal information** page: name, photo, bio, address and contact details, and t-shirt size
- [Work history & Affiliations](./work-history/) — record your employment history and review how contributions are attributed
- [Identities](./identities/) — link, verify, and remove GitHub, social, and email identities
- [Linux.com email](./linux-email/) — claim a personal `@linux.com` alias and choose where it forwards
- [Individual Enrollment](./individual-enrollment/) — enroll in an Individual Supporter membership and manage auto-renew
- [CLAs](./my-clas/) — view your signed ICLAs and your coverage under a Corporate CLA (CCLA)
- [Transactions](./transactions/) — your Linux Foundation purchase history
- [Settings](./settings/) — email settings, password, and developer settings
- [Account FAQ](./faq/) — short answers about account pages, settings, and billing
