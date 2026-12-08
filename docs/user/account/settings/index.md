---
title: Settings
description: Manage your email addresses, meeting-invitation email, password, two-factor authentication, and developer API tokens in Account & Settings.
audience: [all]
product_area: Account
tags: [account, settings, email, password, developer, api-token, insights-api, security, meeting-invitations]
last_updated: 2026-12-05
intercom_collection: Account
---

The **Settings** group of **Account & Settings** manages your account security and access credentials. It has three pages:

| Page                                      | Route                                                                           | What it holds                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [Email settings](#email-settings)         | [`/account/email-settings`](https://app.lfx.dev/account/email-settings)         | Your email addresses and which one receives meeting invitations    |
| [Password](#password)                     | [`/account/password`](https://app.lfx.dev/account/password)                     | Change your password, send a reset link, two-factor authentication |
| [Developer settings](#developer-settings) | [`/account/developer-settings`](https://app.lfx.dev/account/developer-settings) | Your Personal Access Token and LFX Insights API tokens             |

## What you can do

- Add and verify email addresses
- Choose your primary address and which verified address receives meeting invitations
- Change your password or send a reset link
- View and copy your Personal Access Token
- Create and revoke LFX Insights API tokens, when they are available for your account

## Open Settings

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select [**Account & Settings**](https://app.lfx.dev/account) in the card with your name at the top of the left sidebar. You can also open your account menu at the bottom of the sidebar and select **Settings**.
3. Select **Email settings**, **Password**, or **Developer settings**, under **Settings**.

Old links to the settings sections under `/profile/settings`, such as `/profile/settings#password`, open the matching page.

## Email settings

The **Email Addresses** card (_Manage your email addresses. All email addresses are verified before they can be used._) lists every address on your account. Badges mark the **Primary** address (with _Used for account communications_ under it), the address that receives **Meeting Invites**, and each **Verified** address. On a narrow screen the badges wrap below the address. Rows with actions have a **⋯** menu:

| Action                          | When it appears                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| **Make Primary**                | On a verified address that is not already primary                                   |
| **Use for Meeting Invitations** | On a verified address that does not already receive meeting invitations             |
| **Delete**                      | On your primary address, and on other addresses when you have more than one address |

**Delete** is disabled on your primary address (_You can’t delete your primary email._) and on the address that receives meeting invitations (_This email is set for meeting invitations._). Hover over or focus the disabled item to see the reason. Choose a different meeting-invitation address first. Otherwise, **Delete** opens a **Delete email address?** dialog: _[email] will be removed from your account. Activity linked to it may no longer be attributed to you. This action can’t be undone._ Select **Delete email address** to confirm.

Your primary address is the one LFX sends notifications and account messages to. **Make Primary** is the only place to change it.

The **Meeting Invites** badge marks the address that receives meeting invitations: your primary address until you choose another. Meeting invitations stay on that address when you change your primary email. Use **Use for Meeting Invitations** on another verified address to move them. Notes above the card tell you if your meeting-invitation email couldn't be loaded (reload the page) or if invitations go to an address that isn't listed (choose an address or contact support).

### Add an email address

1. Select **Add email address** at the top of the **Email Addresses** card. The **Add email address** dialog opens.
2. Type the address in **Email address** (_Confirm you own the email address before we check whether it can be linked to your account._) and select **Send Code**. While the request is pending, the button shows a spinner and is disabled.
3. The dialog becomes **Verify email address** and shows _Check [email] for a 6-digit verification code. Enter it to confirm you own this address. We’ll then check whether it can be linked to your account._, with your address in place of [email]. The code proves inbox ownership, not that linking will succeed.
4. Enter the code in the six boxes under **Enter verification code** and select **Verify**. Each digit moves you to the next box, and you can paste the whole code at once. When the address is added, the dialog closes.

Only **Cancel** closes the dialog: clicking outside it or pressing Escape doesn't. **Cancel** also clears what you entered.

If the code is wrong or has expired, you see an error. Enter the code again or request a new one. If the code is correct but the address is already linked to an LFX account, an **Email already linked** note shows _You’ve verified this email address, but it’s already linked to an LFX account. Contact support for help with next steps._ The address is not added, and a new code won't change the outcome. Select **Contact support** in the note to open a support chat with a message already filled in: it names the address and asks for it to be added to the account you're signed in to. You can edit or delete the message before sending it. If the address belongs to another LFX account of yours, support can [merge the two accounts](../identities/#merge-two-lfx-accounts).

If the code doesn't arrive, the **No code yet?** note asks you to check the email address and your spam or junk folder, with a **Contact support** button. After the countdown (**Resend code in Ns**), select **Resend code** once if needed. A failed resend shows _We couldn't request another code. Please try again._ and does not use up your resend. After one successful resend, **Still waiting for your code?** appears with a **Contact support** button. You can still enter a code if it arrives later.

Select **Use a different email** to go back to the first step with an empty address field and start again. This is disabled while a code is being requested or checked. If the address is already connected to your account, you see _This email is already connected to your account._ rather than a new address being added.

Verifying may first ask you to authorize changes to your profile. When you return, LFX may show one of these notices: **Already connected** if the email is already part of your account; **Email already linked** if the code was correct but the address is linked to an LFX account (its **Contact support** button opens a support chat with an editable message already filled in); or **Email not verified** if verification did not finish, in which case select **Send Code** to start again. If the short-lived context for the already-linked message has expired, the chat opens with a general message; add the address before sending.

## Password

The **Password** page has three cards.

### Change Password

_Keep your account secure by using a strong password and enabling two-factor authentication._

1. Fill in **Current Password**, **New Password**, and **Confirm New Password**. The eye button in each field shows or hides what you typed.
2. Select **Change Password**. **Cancel** clears the form.

Once you start typing a new password, a **Password Strength** badge (**Weak**, **Fair**, **Good** or **Strong**) and a checklist appear: _Requirements (must meet at least 3 of 4 criteria):_ **At least 8 characters**, **Lowercase letter (a-z)**, **Uppercase letter (A-Z)**, **Number (0-9)**, and **Special character (!@#$%^&\*)**. Each item is checked as you meet it. The new password must be at least 8 characters long **and** include at least three of the four character types (lowercase, uppercase, number, special character); a shorter password doesn't qualify however many types it uses. **Change Password** stays disabled until the new password meets both rules. If the two new passwords differ, you see _Passwords do not match_.

If you don't know your current password, select **Start the account recovery process.** after _Forgot your password?_ under **Current Password**. It sends a reset link straight away.

### Account Recovery

_Can’t remember your password? We’ll email a link to your primary address so you can set a new one._ Select **Send Reset Link**. LFX confirms _Password reset link sent to [email]_ and asks you to check your inbox and follow the link.

### Two-Factor Authentication

The card shows _Two-factor authentication settings are currently unavailable._ The **Set up 2FA** button is disabled.

## Developer settings

A **Security Guidelines** note at the top explains how to handle your tokens: they are short-lived or revocable, should never be shared publicly or committed to version control, and, for LFX Insights API tokens, each integration should get its own token so you can revoke one without affecting the others.

### API Token

The **API Token** card shows your **Personal Access Token**, masked. Select the eye button (**Show token**) to reveal it and the copy button (**Copy token**) to copy it. The button briefly shows **Copied**. If no token can be loaded, the card says _API token is currently unavailable._ The token is short-lived and automatically regenerated by the system.

### LFX Insights API Tokens

When LFX Insights API tokens are available for your account, an **LFX Insights API Tokens** card appears below. These tokens give access to the LFX Insights API, so you can pull project health and contribution data into your own dashboards, reports, and tools. The card links to the **LFX Insights docs**.

Each token row shows its name, a masked value, and when it was created, last used, and expires.

**Create a token:**

1. Select **New token** (at the top right of the card, or in the empty state _No LFX Insights API tokens yet_).
2. In **New LFX Insights API token**, enter a **Token name** (_Name it after the script or tool that will use it._) and choose an **Expiration**: **30 days**, **60 days**, **90 days** (the default), **1 year**, or **No expiration**.
3. Select **Create token**.
4. Copy the token from the dialog. _Copy this token now. You won’t be able to see it again._ The **Using it** section shows how to send it as a bearer token. Select **Close** when you're done.

If you already have a token with that name, or you have reached the maximum number of tokens, the dialog tells you. Remove an expired token or revoke one you no longer use, then try again.

**Revoke a token:** select **Revoke** on its row. The **Revoke token?** dialog warns: _Anything using [name] will lose access to the LFX Insights API within 10 minutes. This action can’t be undone._ Select **Revoke token** to confirm.

**Remove an expired token:** an expired token shows **Expired** with its date. Select **Remove** on its row.

If LFX Insights API tokens aren't enabled for your account, the card shows _LFX Insights API tokens aren't enabled for your account yet_ and a link to **LFX Support** to ask for access. If eligibility can't be checked or the tokens can't load, select **Retry**.

## Save changes

The settings pages don't use the page header's save bar. Each action saves on its own: **Send Code** / **Verify** in the **Add email address** dialog for a new email, the **⋯** menu actions for an existing email, **Change Password** or **Send Reset Link** for your password, and **Create token**, **Revoke** or **Remove** for LFX Insights API tokens.

## Related

- [Account & Settings overview](../): all account pages and navigation
- [Edit your profile](../../profile/edit-profile/): the **Personal information** page: your name, photo, bio, address and contact details
- [Identities](../identities/): link and verify the identities used to attribute your work
- [Account FAQ](../faq/): common questions about settings, transactions, and CLAs
