---
title: Work history & Affiliations
description: Manage your work history and see how your project affiliations and contribution attribution are calculated in LFX Self Serve
audience: [all]
product_area: Account
tags: [account, work-history, affiliations, project-involvement, attribution, maintainer]
last_updated: 2026-12-29
intercom_collection: Account
---

The **Work history & Affiliations** page is where you record your employment history and review how your open-source contributions are attributed to companies. It has two sections, **Work history** and **Project Involvement**, and is part of **Account & Settings**, at `/account/work-history`.

## What you can do

- Add, edit, and delete work experience entries, and mark your current employer
- See how your project contributions are attributed to companies over time
- Choose which company each period of your contributions to a project counts for
- Confirm or change whether a project lists you as a maintainer or a contributor

## Open Work history & Affiliations

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select [**Account & Settings**](https://app.lfx.dev/account) in the card with your name at the top of the left sidebar.
3. Select **Work history & Affiliations**, under **Account**, or go directly to [`/account/work-history`](https://app.lfx.dev/account/work-history).

## Work history

Your employment history determines which company your contributions are attributed to. Your work experience also populates the **Company** choices on the **Personal information** page (see [Set your company](../../profile/edit-profile/#set-your-company)).

The **Work history** card starts with _Your contributions are automatically attributed based on your verified identities and work history._ Your entries appear in a table with **Company**, **Job Title**, and **Dates** columns, newest first. Each row shows the company's logo, and a current job ends in **Present**. On a narrow screen, the table scrolls sideways.

If you have no entries yet, the card shows _No work history yet_ — _Add the companies you’ve worked for so your contributions are attributed to the right employer._ — with an **Add work experience** button.

### Add a work experience

If you have no current job here, the Home dashboard also offers to add one: see [Confirm your name and company](../../dashboards/dashboard-sections/#confirm-your-name-and-company).

1. Select **Add work experience** at the top of the card.
2. In the **Add work experience** dialog, fill in every field:
   - **Company** — search for your employer and pick it. Many companies LFX already knows are listed under their registered name, so typing part of the name, or the full legal name (for example, _Acme Motors, Inc._), can find them. If yours isn't listed, you can add it with its website.
     Among LFX search results, exact matches appear before partial matches.
     If several matches have the same name and no website listed, those suggestions can’t be selected. Search by your employer’s website to tell them apart.
     After many searches in a short time, partial-name matches pause for about a minute; other suggestions keep appearing.
   - **Job title** — for example, `Senior Software Engineer`.
   - **Start date** — month and year.
   - **End date** — month and year, or select **I currently work here** to mark it as your current role. This hides and clears the end date.
3. Select **Add experience**. The button stays disabled until every field is filled in. If the end date comes before the start date, the dialog says _End date can’t be before the start date._

> **Note:** This information is used to compute your project affiliations.

### Edit or delete a work experience

- Open the **⋯** menu on an entry and select **Edit**. The **Edit work experience** dialog opens; change the fields, then select **Save changes**.
- To remove an entry, select **Delete** in the same menu. The **Delete work experience** dialog asks _Are you sure you want to delete this work experience? This action cannot be undone._ and shows the entry's company, job title and dates. Confirm with **Delete experience**.

## Project Involvement (affiliations)

The **Project Involvement** card shows _Your affiliation for each project you’re involved in, whether through code, events, training, or other activity._ Affiliations are calculated automatically — you don't add projects manually.

Only Linux Foundation projects that LFX tracks appear here. Other open source projects aren't shown, even if you can see your contributions to them in LFX Insights. Activity in a personal repository isn't shown either.

Your contributions are attributed based on three inputs:

- **Verified identities** — your connected accounts (such as GitHub) and verified email addresses link activity to you.
- **Work experience** — tells us which company you represented during each time period.
- **Contribution timestamp overlap** — matching when you contributed against your employment dates attributes each contribution to the right company.

Each project has its own card with the project's logo and name, your role, and the companies your contributions count for, each with its dates (**Present** for an open period). On a wide screen the cards are laid out in up to three columns. A project with no affiliation yet shows **No project specific affiliation set — add one** instead of companies; select it to set one.

### Edit a project's affiliations

Open the **⋯** menu on a project's card and select **Edit Affiliation**. The **Edit project affiliation(s)** dialog opens with the project's name under the title and _Your contributions may only be affiliated with one company at a time. Toggle companies on or off and set affiliation period dates below._

Each company from your work history has its own card with a switch, its logo and its employment dates.

1. Turn a company on with its switch, or select its row. LFX adds one affiliation period for each job you held there. A company you turn off is left out when you save.
2. Under **Affiliation period(s):**, set each period's **Start** month and year, and its **End** month and year. Select **Present** for a period that is still open; the end then reads **End: Present**.
3. To add another period, select **Add affiliation period**. It's available once every period for that company is complete. To remove a period, select its trash button; it shows when a company has more than one period.
4. Select **Save changes**. **Affiliations updated successfully.** confirms the save.

The years you can choose are limited to your time at that company. A period with a problem shows it underneath: _Start date must be before end date_, _Dates must fall within your work history at [company]_, or _Select an end date or mark as Present_. If two companies' periods overlap, _Affiliation periods overlap. Contributions can only be affiliated with one company at a time._ appears at the top and the overlapping periods are highlighted. **Save changes** stays disabled until every problem is fixed.

_Time periods without a company are treated as independent contributions._ When a company period covers time you had marked as independent, LFX shortens the independent period to fit.

If you haven't added any work history, the dialog asks you to add it first. If your work history is still being verified, it says _Your work history is pending verification. Once your work experience has been verified, your companies will appear here for affiliation._ In both cases there's nothing to save, so close the dialog.

Saving keeps the role shown on the project's card. A project that had no affiliation gets the role LFX detected for it.

### Maintainer and Contributor labels

Each project card shows a **Maintainer** or **Contributor** badge. It comes from the project's data: either the project's repository configuration file or maintainer activity LFX detected. When the role comes from a repository file, a **Source** link next to the badge opens that file.

- When LFX detects that you may be a maintainer, the badge shows a question-mark icon. Select it to open the **Verify your role** dialog (_Our system detected that you may be a maintainer on [project]. Can you confirm your role?_) and choose **Yes, I’m a maintainer** or **No, I’m a contributor**.
- A confirmed **Maintainer** badge opens a menu. Select **Contributor** to change your role.

> **Note:** This label describes your involvement only. It does not grant any access to the project, and a **Contributor** label can't be changed to **Maintainer** here. Access to a project is granted by a project manager on the project's **Permissions** page. See [Permissions](../../permissions/).

If you haven't connected any identities or added work experience yet, the card shows _No project affiliations yet_. Once you have connected an identity, even one you haven't verified yet, or added work experience, it shows _No project contributions found_ until LFX finds contributions to a Linux Foundation project that it tracks. Only verified identities are used to find your contributions, so if you see this message, check that the accounts you contribute with are verified on the [Identities](../identities/) page. Both messages show buttons to **Verify identities** and **Add work experience**.

## While impersonating

When you view this page while impersonating another user, you can't change anything. The buttons and menus are disabled and their tooltip explains why: _This action is unavailable while impersonating another user_. Role badges are shown without their menu.

## Related

- [Account & Settings overview](../) — all account pages and navigation
- [Identities](../identities/) — verified identities feed contribution attribution
- [Edit your profile](../../profile/edit-profile/#set-your-company) — the Company field on **Personal information** is populated from your work history
- [Account FAQ](../faq/) — short answers about affiliations and account pages
- [Permissions](../../permissions/) — how access to a project is actually granted
