---
title: Identities
description: Link, verify, and remove the social and email identities used to attribute your work in LFX Self Serve; GitLab linking is coming soon
audience: [all]
product_area: Account
tags: [account, identities, github, gitlab, email, verification, meeting-invitations, merge-accounts]
last_updated: 2026-12-05
intercom_collection: Account
---

The **Identities** page is where you manage the accounts used to identify you and attribute your contributions across Linux Foundation projects: your GitHub and social accounts and your verified email addresses. Keeping these linked and verified helps ensure accurate project affiliations and work history. It is part of **Account & Settings**, at `/account/identities`. GitLab account linking is coming soon.

## What you can do

- Link a new GitHub, LinkedIn, Google, or email identity to your account
- Verify an identity that is connected but not yet confirmed
- Remove an identity you no longer want linked
- Ask support to merge a second LFX account into this one

Your personal `@linux.com` alias has its own page. See [Linux.com email](../linux-email/).

## Open Identities

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select [**Account & Settings**](https://app.lfx.dev/account) in the card with your name at the top of the left sidebar.
3. Select **Identities**, under **Account**, or go directly to [`/account/identities`](https://app.lfx.dev/account/identities).

On the [Profile](../../profile/) page, **Manage identities** in the Open Profile card opens the same page.

## Verified and unverified identities

The **Identities** card (_Manage the accounts used to identify you and attribute contributions._) groups your identities in two lists:

- **Unverified identities**: accounts connected to your profile that still need confirmation. The list explains: _You have unverified identities connected to your profile. Please verify them to validate your project affiliations and work history._ Each row has **Verify** and **This is not me**.
- **Verified identities**: accounts you have confirmed. Each row has a **⋯** menu with **Remove**.

Your primary email is always listed with a **Primary** badge. If your sign-in hasn't confirmed it as verified, it shows under **Unverified identities** with the note _This is your primary email. It can't be verified or removed here — contact support if it should show as verified._ instead of **Verify** and **This is not me**.

The **Primary** badge follows your current primary email. Changing it with **Make Primary** on [Email settings](../settings/#email-settings) updates the badge without signing out and back in.

> **Note:** A single identity can only be linked to one LFX account. For email addresses, LFX asks for the code first and only tells you the address is already linked after you enter the correct code: the code is what proves you own the inbox. If the identity is linked to another LFX account that is also yours, ask support to merge the two accounts. See [Merge two LFX accounts](#merge-two-lfx-accounts).

## Add an identity

1. Select **Add identity** at the top right of the **Identities** card.
2. The **Add identity** dialog lists each provider with a short description. Choose one:
   - **GitHub**, **LinkedIn**, or **Google**: select **Connect** and complete the provider's sign-in. You return to the Identities page, where LFX confirms _Identity linked successfully._ If that account is already connected to your own account, LFX shows **Already connected** with _This identity is already connected to your account._ instead. Nothing new is linked.
   - **GitLab** shows **Coming soon** and its **Connect** button is disabled. You can't start a new GitLab connection yet.
   - **Email**: select **Add email**. Follow [Add an email address](#add-an-email-address).

### Add an email address

1. Enter the address in **Email address** and select **Send verification code**. **Back** returns to the provider list.
2. The dialog shows _Check [email] for a 6-digit verification code. Enter it to confirm you own this address. We’ll then check whether it can be linked to your account._, with your address in place of [email].
3. Type the code in **Enter verification code** and select **Verify email**.

Verifying may first ask you to authorize changes to your profile. When the address is linked, the dialog closes and your identities refresh.

If something goes wrong, the dialog shows a message under the code field:

- A wrong or expired code shows an error. Enter the code again or request a new one.
- If the code is correct but the address is already linked to an LFX account, you see _You’ve verified this email address, but it’s already linked to an LFX account._ with a **Contact support** link. It opens a support chat with a message already filled in that names the address and asks for it to be added to your account. You can edit or delete the message before sending. The address is not added, and a new code won't change the outcome.
- If the address is already connected to your own account, LFX confirms _This email is already connected to your account._ instead of adding it a second time.

If the code doesn't arrive, the **No code yet?** note asks you to check the email address and your spam or junk folder, with a **Contact support** button. After the countdown (**Resend code in Ns**), select **Resend code** once if needed. A failed resend shows _We couldn't request another code. Please try again._ and does not use up your resend. After one successful resend, the note changes to **Still waiting for your code?** with _If it hasn't arrived, contact support for help. You can still enter the code here if it arrives later._ To use a different address, select **Back**.

## Verify an unverified identity

1. Find the account under **Unverified identities** and select **Verify**.
2. The **Verify identity** dialog shows the identity and its provider.
   - For a social account, select **Continue with [provider]** to sign in to the provider with this account. If the account is already connected to yours, LFX shows **Already connected** and refreshes your identities. That message is not a new verification: if the row still shows under **Unverified identities** after the refresh, contact support rather than signing in again.
   - For an email address, the dialog says _We’ll send a 6-digit code to [email] to confirm you own this address._ Select **Send verification code**, enter the code, and select **Verify**. The same messages, **No code yet?** note, **Resend code** and **Contact support** options apply as in [Add an email address](#add-an-email-address).

To verify an email identity, use its own **Verify** action and enter the code sent to that inbox. Signing in to LinkedIn proves access to LinkedIn, not to an email address. Check the email row after the refresh and, if it is still unverified, verify it with its own code.

If an unverified identity is not yours, select **This is not me**. The **This is not you?** dialog explains that the identity will be removed from your profile and its activity will no longer be attributed to you. Select **Remove identity** to confirm.

## Remove an identity

1. Open the **⋯** menu on a verified identity and select **Remove**.
2. In **Remove verified identity**, check _I understand that removing this verified identity may affect my contribution attribution_, then select **Remove identity**.

If LFX cannot unlink the account, it shows _Failed to remove identity. Please try again._ The identity stays connected. Try again later.

Some identities can't be removed. Their **Remove** option is disabled, and hovering over it explains why:

- **Your primary email**: _This email is your primary email and receives meeting invitations. Choose a different one in Email settings before removing it._ If you sign in with Google or an email login that uses your primary address, that login can still be removed to unlink it. The primary email stays listed.
- **The email that receives meeting invitations**: _This email is set for meeting invitations. Choose a different one in Email settings before removing it._ Choose a different meeting-invitation address on [Email settings](../settings/#email-settings) first.

> **Note:** Removing an identity can't be undone. See the [Linux Foundation Privacy Policy](https://www.linuxfoundation.org/legal/privacy-policy) for what data is kept and why.

## Merge two LFX accounts

If you have more than one LFX account (for example, a personal account and a work account), LFX support can merge them into one. There is no merge option in LFX Self Serve.

To request a merge, contact support and include:

- The LFX usernames (LFIDs) or email addresses of both accounts
- Which account you want to keep

Merging LFX accounts does not move training course or certification exam records between accounts.

## If the Identities page shows a message

- **Identity service unavailable**: _Identity verification status cannot be loaded right now. Please try again in a few minutes._
- _This identity is already linked to another LFX account. A single identity can only be linked to one account._: the account you just signed in with belongs to a different LFX account. If you believe this is an error, select **contact support** in the message, or **Dismiss** to close it. If that other account is also yours, ask support to [merge the two accounts](#merge-two-lfx-accounts).
- **No identities found**: _No connected accounts were found for your profile. Link GitHub, LinkedIn, Google or an email address so your contributions are attributed to you._ Select **Add identity** to link one.

## Related

- [Account & Settings overview](../): all account pages and navigation
- [Linux.com email](../linux-email/): claim a personal `@linux.com` alias and choose where it forwards
- [CLAs](../my-clas/): linked Email, GitHub and GitLab identities are how signed CLAs are matched to you
- [Settings](../settings/): add and verify email addresses, choose the meeting-invitation address, and manage your password and API tokens
- [Account FAQ](../faq/): short answers about identities, settings, and CLAs
