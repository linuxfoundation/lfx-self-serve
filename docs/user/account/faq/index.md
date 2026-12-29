---
title: Account FAQ
description: Frequently asked questions about account settings, affiliations, identities, CLAs, transactions, and billing in LFX Self Serve.
audience: [all]
product_area: Account
tags:
  [account, faq, api, mcp, settings, sidebar, theme, affiliations, cla, easycla, transactions, billing, privacy, contributions, github, lfid, merge-accounts]
last_updated: 2026-12-29
intercom_collection: Account
---

## What is the difference between Account & Settings and Profile?

[**Profile**](https://app.lfx.dev/profile) is the page that shows your work: your photo, name and bio, recognitions, the foundations and projects you take part in, and your group seats. [**Account & Settings**](https://app.lfx.dev/account) is where you manage your account: personal information, work history and affiliations, identities, Linux.com email, individual enrollment, CLAs, transactions, email settings, password, and developer settings. Both are links in the card with your name at the top of the left sidebar. **Edit profile** on the Profile page opens **Personal information** in Account & Settings. See [Account & Settings](../).

## Is my LFID on the Identities page?

No. The **Identities** page lists the accounts and email addresses linked to your profile. Your LFID (Linux Foundation ID) is your LFX username. It appears under your name in your account menu, and as **Username (read-only)** on [**Personal information**](https://app.lfx.dev/account/personal-information). See [What is my LFID, and where do I find it?](../../profile/faq/#what-is-my-lfid-and-where-do-i-find-it).

## How do I change my email address?

Email addresses are managed on [**Account & Settings › Email settings**](https://app.lfx.dev/account/email-settings). Select **Add email address**, type the address in the dialog, then select **Send Code**. Check that inbox for a 6-digit verification code and enter it in the six boxes. The code-entry guidance explains that the code confirms you own the address; LFX then checks whether it can be linked to your account. Verifying ownership does not guarantee that linking will succeed. A wrong or expired code shows an error. If the code is correct but the address is already linked to an LFX account, an **Email already linked** note shows **You’ve verified this email address, but it’s already linked to an LFX account. Contact support for help with next steps.** — the address is not added. Its **Contact support** button opens a support chat with an editable message already filled in that names the address and asks for it to be added to your account. The **No code yet?** guidance asks you to check the email address and your spam or junk folder; **Contact support** is available from the start. After the cooldown, select **Resend code** once if needed. After one successful resend request, **Still waiting for your code?** appears with a prominent **Contact support** button. You can still enter a code if it arrives later. A failed resend shows **We couldn't request another code. Please try again.** and does not use up your resend allowance. Select **Use a different email** to return to an empty address field and start again; this action is disabled while requesting or verifying a code. To choose which verified address is primary, use **Make Primary** on Email settings. See [Settings](../settings/#email-settings).

## How do I change my password?

Go to [**Account & Settings › Password**](https://app.lfx.dev/account/password). In **Change Password**, fill in **Current Password**, **New Password**, and **Confirm New Password**, then select **Change Password**. If you have forgotten your current password, select **Send Reset Link** under **Account Recovery**. See [Settings](../settings/#password).

## Where are developer settings (API token)?

Go to [**Account & Settings › Developer settings**](https://app.lfx.dev/account/developer-settings). The **API Token** card shows your Personal Access Token. Use the eye button to reveal it and the copy button to copy it. When LFX Insights API tokens are available for your account, you can create and revoke them on the same page. See [Settings](../settings/#developer-settings).

## Can I use the LFX API or MCP Server?

Yes. You'll find your API token on [**Account & Settings › Developer settings**](https://app.lfx.dev/account/developer-settings). The LFX MCP Server needs its own access, separate from your LFX roles. To request access and get started, see the [lfx-mcp repository](https://github.com/linuxfoundation/lfx-mcp).

A few things to know:

- The API and MCP Server work from your LFX roles and permissions, so they don't give you access to projects or companies you aren't part of. If you need access to a project or company, the admins for that project or company can help.
- The API and MCP Server are still evolving, so things may change over time.
- We aren't able to help with API or MCP setup, authentication, or errors here, and we can't confirm whether a token has the access a particular integration needs.

## Are my settings shared across devices?

Account settings (email addresses, password, API tokens) are tied to your LFX account and apply across all devices.

## Can I switch the sidebar to a light theme?

Yes, on desktop. Open your account menu at the bottom of the sidebar and use the **Sidebar theme** switch, just below **Support**: the moon is **Dark** (the default) and the sun is **Light**. Only the sidebar changes; the rest of the page looks the same. Your choice is saved in your browser, so it stays after a refresh and applies in new tabs, but it doesn't follow you to another browser or device. On mobile, the sidebar is always dark and the switch isn't shown.

## Does LFX Self Serve have notification preferences?

LFX Self Serve does not currently include a notification preferences section. Email addresses and your password are managed on [**Email settings**](https://app.lfx.dev/account/email-settings) and [**Password**](https://app.lfx.dev/account/password) in Account & Settings.

## How do I add or edit my work history?

Go to [**Account & Settings › Work history & Affiliations**](https://app.lfx.dev/account/work-history). Select **Add work experience**, enter the company, job title, and dates (or mark **I currently work here**), then select **Add experience**. Use the actions menu on an entry to **Edit** or **Delete** it. Your work history also populates the **Company** choices on [Personal information](../../profile/edit-profile/#set-your-company). See [Work history & Affiliations](../work-history/).

## What are affiliations, and how are my contributions attributed?

Affiliations are the Linux Foundation projects and companies you are associated with. They are calculated automatically from your **verified identities**, your **work experience**, and the overlap between your contribution timestamps and your employment dates — you don't add projects manually. View them under **Project Involvement** on [**Work history & Affiliations**](https://app.lfx.dev/account/work-history), and use **Edit Affiliation** on a project to choose which company each period of your contributions counts for. See [Work history & Affiliations](../work-history/).

## I'm listed as a contributor on a project. How do I get maintainer access?

The **Maintainer** and **Contributor** labels on your projects describe your involvement only; neither grants access. Access to a project (**View**, **Manage**, or **Meeting Coordinator**) is granted by a project manager on the project's **Permissions** page. Contact a project manager for the project and ask them to add you with the role you need. If you don't know who that is, contact support. See [Permissions](../../permissions/).

## Why don't my GitHub contributions show up?

**Project Involvement** lists only Linux Foundation projects that LFX tracks. Other open source projects aren't listed, even if you can see your contributions to them in LFX Insights. Commits, pull requests and issues in a personal repository aren't shown either, even when your GitHub account is linked and verified.

For contributions to a Linux Foundation project to appear, the GitHub account or email address you contributed with must be a **verified** identity on [**Identities**](https://app.lfx.dev/account/identities). Your contributions are listed under **Project Involvement** on [**Work history & Affiliations**](https://app.lfx.dev/account/work-history).

Your public profile settings don't affect this. They only control what other people see at `app.lfx.dev/u/<username>`. See [Do I need a public profile to see my own contributions?](../../profile/faq/#do-i-need-a-public-profile-to-see-my-own-contributions).

## How do I link a GitHub or social account?

Go to [**Account & Settings › Identities**](https://app.lfx.dev/account/identities) and select **Add identity**. Select **Connect** next to GitHub, LinkedIn, or Google, or **Add email** to link and verify an email address. GitLab linking is coming soon. Linked identities attribute your contributions across projects. See [Identities](../identities/).

## What is an unverified identity, and how do I verify it?

An unverified identity is an account connected to your profile that hasn't been confirmed yet. On the [**Identities**](https://app.lfx.dev/account/identities) page, find it under **Unverified identities** and select **Verify** (or **This is not me** if it isn't yours). Verifying keeps your project affiliations and work history accurate. See [Identities](../identities/).

## What is the Linux.com email alias?

The Linux.com email alias is a one-time add-on for Individual Supporters that gives you a personal `@linux.com` address forwarding to an inbox you choose. You need an active Individual Supporter membership to buy it. Email is only forwarded: there's no Linux.com mailbox, and you can't send email from the alias. Manage it on [**Account & Settings › Linux.com email**](https://app.lfx.dev/account/linux-email): purchase the add-on, then claim an alias and choose a **Forward to** address. The alias can't be changed after claiming; the forwarding address can. See [Linux.com email](../linux-email/).

## How do I enroll as an Individual Supporter?

Go to [**Account & Settings › Individual Enrollment**](https://app.lfx.dev/account/individual-enrollment). Review the membership and its benefits, then select **Enroll now** and complete the checkout. See [Individual Enrollment](../individual-enrollment/).

## How do I turn off auto-renew or stop my membership?

If your membership is **Active** and was paid by card, the [**Individual Enrollment**](https://app.lfx.dev/account/individual-enrollment) page shows a **Disable auto-renew** button on the membership card. Select it, then confirm in the **Disable auto-renew?** dialog. Your membership then stays active until its expiration date and won't renew automatically; there is no separate immediate-cancel step. Memberships paid another way, and memberships that are expiring soon or expired, don't show the button. See [Individual Enrollment](../individual-enrollment/).

## Where do I find CLAs?

Go to [**Account & Settings › CLAs**](https://app.lfx.dev/account/clas). For full detail, see [CLAs](../my-clas/).

## What is the difference between an ICLA and a CCLA?

An **ICLA** (Individual CLA) is an agreement you signed as yourself — you can download its PDF from the CLAs page unless the agreement has been invalidated. A **CCLA** (Corporate CLA) is your employer's agreement; you're covered under it once approved via the company's **Approved List**. The CLAs page lists your CCLA coverage with the company name and no individual PDF, and keeps listing it with a status that says so if that coverage later ends. See [CLAs](../my-clas/).

## Why don't my signed CLAs show up on the CLAs page?

The CLAs page matches agreements to your LF username, verified emails, and linked GitHub and GitLab accounts. If those values do not match the identity you used when signing (for example a work email, GitHub or GitLab account that is not linked to this LFX profile), the CLA will not appear. Open [Identities](https://app.lfx.dev/account/identities), link the Email or GitHub accounts you used when signing, then return to **CLAs**. A GitLab account already connected to your profile is matched too; connecting a new GitLab account from Identities is coming soon. More detail: [Why don't my signed CLAs show up?](../my-clas/#why-don-t-my-signed-clas-show-up).

## Can I sign a CLA from the CLAs page?

You can start there. Select **Sign CLA**, search for the project, CLA group, or repository you need to sign for, and choose which identity to sign under — a linked GitHub account, your LF identity for Gerrit, or either, depending on where the CLA group's repositories live. Signing for a GitLab-only CLA group isn't supported from Self Serve. Self Serve then hands you off to the EasyCLA Contributor Console, which presents and records the agreement — the signing itself does not happen in Self Serve. See [How do I sign a new CLA?](../my-clas/#how-do-i-sign-a-new-cla).

## Why does a search result say "Already signed as" when I search for a CLA to sign?

In the **Sign a CLA** dialog, a result you already hold a CLA for is tagged **Already signed as** followed by the account it was signed under. The result stays selectable: holding a CLA under one identity does not stop you signing under another, and holding one contract type — an ICLA (Individual CLA) or coverage under a CCLA (Corporate CLA) — does not stop you signing the other type with the same identity when the group offers both. The identity step greys out an account only when that identity already holds every contract type the group offers — and only when that account is one of the GitHub accounts linked to your profile, or the CLA was signed under your LF identity through Gerrit. Results are matched per CLA group, not per project, so a project with more than one CLA group only tags the group you signed. An **Invalidated** CLA greys out nothing — that agreement no longer covers you, so you can sign again with the same identity. See [Why does a search result say "Already signed as"?](../my-clas/#why-does-a-search-result-say-already-signed-as).

## What do the CLA status labels mean?

**Valid** means the agreement covers your contributions. **Needs attention** means you're no longer covered under your employer's CCLA, usually because you have dropped off its **Approved List**. **Invalidated** means the agreement is no longer in force — someone removed you from an Approved List, a maintainer invalidated your ICLA, or the CLA group was deleted. **Revoked** is reserved for a sanctions-screening outcome against your employer and cannot be changed from Self Serve. **Invalidated** and **Revoked** also show a date under the label when EasyCLA recorded one; if there is no date, the label stands alone. See [What do the status labels mean?](../my-clas/#what-do-the-status-labels-mean).

## Which account was my CLA signed under?

When EasyCLA recorded the account used to sign, the **Signed** column adds a second line under the date, such as _Signed as \<username\> (GitHub)_. It is informational: it records the account used at signing time, which is what to check when a project still asks you to sign something you believe you have already signed. It is historical — the account it names does not have to be an identity currently linked to your profile. The line is omitted when EasyCLA has no signing identity on record for that agreement. See [Which identity was a CLA signed under?](../my-clas/#which-identity-was-a-cla-signed-under).

## Can I download my signed CLA PDF?

You can download a signed **ICLA** (Individual CLA) that has a file on record: open the **⋯** menu on that row on the CLAs page and choose **Download PDF**. If EasyCLA can't find the file, the download fails with **Download failed**. An **Invalidated** ICLA has no **⋯** menu, so there is nothing to download from it even when the signed file still exists. There is no PDF for coverage under a **CCLA** (Corporate CLA), because that coverage sits under your employer's agreement rather than an agreement of your own, so its **⋯** menu has no **Download PDF**. A **Revoked** row has no menu at all. See [Can I download my signed CLA PDF?](../my-clas/#can-i-download-my-signed-cla-pdf).

## How do I ask my employer's CLA manager to approve or remove my CCLA coverage?

Open the **⋯** menu on the CCLA-covered row and choose **Request CCLA approval** (when you are no longer on the Approved List) or **Request removal from CCLA**. Select which CLA managers to notify, optionally add a message, and select **Send request** (or **Cancel**). The request only notifies them — a manager makes the actual change on the company's [EasyCLA](../../company/easycla/) page in the Company Lens. If EasyCLA records you as a CLA manager for that company's Corporate CLA, the dialog also shows **Manage in Company Lens**, which opens that page. To send a manager a message instead, choose **Contact CLA manager**. See [How do I ask my CLA manager to approve or remove my CCLA coverage?](../my-clas/#how-do-i-ask-my-cla-manager-to-approve-or-remove-my-ccla-coverage).

## What purchases appear in my transaction history?

Your transaction history includes all purchases made through the LFX platform under your account, such as training course enrollments, certification exams, and event registrations. See [Transactions](../transactions/).

## Can I download a receipt or invoice?

Not from LFX Self Serve. The [**Transactions**](https://app.lfx.dev/account/transactions) page lists your purchases but has no receipt or invoice download.

- **Training courses, certification exams, bundles, and subscriptions** — download receipts and invoices from the LF Training Portal at [trainingportal.linuxfoundation.org](https://trainingportal.linuxfoundation.org). For a refund or a charge you don't recognize, contact the LF Education support team at [trainingsupport.linuxfoundation.org](https://trainingsupport.linuxfoundation.org) and include your order ID.
- **Individual Supporter memberships** — Individual Supporter purchases are paid by credit card at checkout, so we don’t issue separate invoices for them. A receipt is emailed to you automatically when the payment goes through, and it serves as your proof of payment.
- **Event registrations** — download the invoice receipt PDF from the **Payment Information** section of your registration confirmation email; turn off any pop-up blockers first. If you can't find the email, contact the event team using the contact information on the event's website. For a VAT-compliant invoice, see [My event invoice is missing a VAT number or has the wrong billing details](#my-event-invoice-is-missing-a-vat-number-or-has-the-wrong-billing-details).
- **Anything else** — contact LFX support.

See [Get a receipt or invoice](../transactions/#get-a-receipt-or-invoice).

## My event invoice is missing a VAT number or has the wrong billing details

The invoice receipt PDF from your event registration confirmation email is a pro forma invoice, not a VAT invoice. To get a VAT-compliant invoice — for example, one that shows the supplier's VAT number or a different billing name or address — use the request link printed on that PDF, or contact the event team using the contact information on the event's website. LFX Self Serve can't change or reissue event invoices.

## Why is a purchase missing from my transaction history?

Recent purchases may take up to 48 hours to appear in LFX Self Serve. If a purchase is still missing after 48 hours, contact LFX support with your order confirmation.

## Can I request a refund through LFX Self Serve?

No — there is no refund request in LFX Self Serve. For a training course, certification exam, bundle, or subscription, contact the LF Education support team at [trainingsupport.linuxfoundation.org](https://trainingsupport.linuxfoundation.org) with your order ID. For other purchases, contact LFX support with your order confirmation.

## Who can see my transactions?

You can only see your own transactions. Other users and project administrators cannot access your billing history.

## I was charged incorrectly. Who do I contact?

For a training course, certification exam, bundle, or subscription, contact the LF Education support team at [trainingsupport.linuxfoundation.org](https://trainingsupport.linuxfoundation.org). For other purchases, contact LFX support. Either way, include the transaction date, amount, item name, and order ID so the team can investigate.

## Can I merge two LFX accounts?

Yes. LFX support can merge two LFX accounts into one — for example, a personal account and a work account. There is no merge option in LFX Self Serve. Contact support with the LFX usernames (LFIDs) or email addresses of both accounts and tell them which account to keep. Merging does not move training course or certification exam records. See [Merge two LFX accounts](../identities/#merge-two-lfx-accounts).

## How do I delete my account or personal data?

You can't delete your Linux Foundation account from LFX Self Serve. To request deletion of your account or personal data, email privacyrights@linuxfoundation.org. See the [Linux Foundation Privacy Policy](https://www.linuxfoundation.org/legal/privacy-policy) for how your data is handled. If you want to combine a duplicate account with the one you use, ask support to [merge the accounts](../identities/#merge-two-lfx-accounts) instead of requesting deletion.

## Who do I contact if a setting isn't working?

Contact LFX support. Describe the setting you changed and the behavior you expected.
