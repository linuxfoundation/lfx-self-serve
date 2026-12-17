---
title: CLAs
description: View your signed Individual CLAs and your Corporate CLA coverage in LFX Self Serve, start signing a new one, and ask a CLA manager to approve or remove your coverage.
audience: [all]
product_area: Account
tags: [account, cla, easycla, icla, ccla, identities, signing]
last_updated: 2026-12-09
intercom_collection: Account
---

These steps apply to any signed-in user on LFX Self Serve.

**CLAs** is a page in **Account & Settings** that lists the Contributor License Agreements (CLAs) EasyCLA has on file for you. A CLA is the agreement that covers your contributions to a Linux Foundation project that requires one. The CLAs page answers: _which agreements have I signed, under which projects am I covered, and does any of them need attention?_

From this page you can also start signing a new CLA, and ask your employer's CLA managers to approve or remove your Corporate CLA coverage. Neither is completed here, but the two end differently: signing hands you off to the EasyCLA Contributor Console, while a manager request is sent from this page and a CLA manager then acts on it in the Company Lens. See [What Self Serve does not do](#what-self-serve-does-not-do).

For broader EasyCLA concepts (what a CLA is, project and corporate consoles, troubleshooting), see the [EasyCLA documentation](https://docs.linuxfoundation.org/lfx/easycla).

## Where do I find CLAs?

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select [**Account & Settings**](https://app.lfx.dev/account) in the card with your name at the top of the left sidebar.
3. Select **CLAs**, under **Account**, or go directly to [`/account/clas`](https://app.lfx.dev/account/clas).

Agreements are matched from your signed-in session and your linked [email, GitHub and GitLab identities](https://app.lfx.dev/account/identities). You never search or type a project name to see your existing agreements.

## What is the difference between ICLA and CCLA?

An **ICLA** (Individual CLA) is _your_ paperwork, signed as yourself. A **CCLA** (Corporate CLA) is signed by a company CLA manager and covers its employees via the company's **Approved List**. If you're on that list, the CLAs page shows your coverage under it as a row of its own. Both an ICLA and CCLA coverage can appear on the CLAs page, and the **Status** column says whether each one still applies.

| Type                      | What it means                                                                             | On CLAs                                                                              | Document                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| **ICLA** (Individual CLA) | You signed as yourself for a project                                                      | Listed                                                                               | **Download PDF** when EasyCLA has the signed file and the ICLA is not **Invalidated**     |
| **CCLA** (Corporate CLA)  | Your employer's agreement; you were approved under it via the company's **Approved List** | Your coverage is listed (shows the employer name), and stays listed if it later ends | No individual PDF. The row's menu offers requests to your employer's CLA managers instead |

## What does the CLAs list show?

Under the **CLAs** heading, a line reads: _Your signed ICLAs (Individual CLA) and CCLA coverage (Corporate CLA), matched to your Identities. Already-connected GitLab accounts are matched too. New GitLab linking is coming soon._ Its **Learn more** link opens this article.

When agreements are found, the page shows a table with these columns:

| Column      | Contents                                                                                                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project** | Project logo (or a placeholder) and project name, with the CLA group name under it                                                                                |
| **Type**    | `ICLA`, `CCLA · <company name>`, or just `CCLA` when the employer name is not on record                                                                           |
| **Status**  | Whether the agreement is in force. See [What do the status labels mean?](#what-do-the-status-labels-mean)                                                         |
| **Signed**  | The date the agreement was signed, and, when EasyCLA recorded it, the account it was signed under                                                                 |
| ⋯ (actions) | The actions available for that row, such as **Download PDF** or **Request removal from CCLA**. See [What can I do from a CLA row?](#what-can-i-do-from-a-cla-row) |

On a narrow screen, the table scrolls sideways.

Under the table, **Missing one? Link your email or GitHub accounts** opens [Identities](https://app.lfx.dev/account/identities).

Agreements that are no longer in force stay on the list with a status that says so, rather than disappearing. That is deliberate: seeing that an agreement was invalidated is more useful than seeing nothing.

### Why does the CLAs page say I have no CLAs?

If nothing matches your linked identities, you see:

- **No CLAs on file yet**
- _We haven’t found any signed ICLAs or CCLA coverage for your linked identities._

Two buttons follow: **Sign CLA** starts [signing a new CLA](#how-do-i-sign-a-new-cla), and **Link identities** opens [Identities](https://app.lfx.dev/account/identities). An empty list does not always mean you never signed. See [Why don't my signed CLAs show up?](#why-don-t-my-signed-clas-show-up).

### What if the list doesn't load?

If the page can't reach EasyCLA, it shows **Couldn't load your CLAs** with _Something went wrong loading your agreements. Please try again._ Select **Retry** to load the list again.

## What do the status labels mean?

The **Status** column tells you whether an agreement still covers your contributions. These are the labels it uses:

| Status              | What it means                                                                                                                                                                    | Applies to          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **Valid**           | The agreement is in force and covers your contributions. Nothing to do.                                                                                                          | ICLA, CCLA coverage |
| **Needs attention** | You were approved once, but the agreement no longer covers you, most often because you have dropped off your employer's **Approved List**.                                       | CCLA coverage only  |
| **Invalidated**     | The agreement is no longer in force. A CLA manager removed you from your employer's **Approved List**, a project maintainer invalidated your ICLA, or the CLA group was deleted. | ICLA, CCLA coverage |
| **Revoked**         | Your employer was flagged by sanctions screening. This is set by EasyCLA, cannot be changed from Self Serve, and leaves no actions on the row.                                   | CCLA coverage only  |
| **Superseded**      | The agreement was signed on an older document version than the CLA group's current one.                                                                                          | ICLA, CCLA coverage |
| **—**               | EasyCLA couldn't report a status for this coverage. The row still offers **Request removal from CCLA**.                                                                          | CCLA coverage only  |

Some statuses add a second line under the label.

When your CCLA coverage needs attention because you are no longer on the Approved List, that line reads _No longer matches \<company\>'s approval criteria._

When the status is **Invalidated** or **Revoked**, the second line is the date EasyCLA recorded for that change, written as _Invalidated · Sep 1, 2026_ or _Revoked · Sep 1, 2026_ in the same calendar-day format as the **Signed** column. The label stands alone if EasyCLA has no date. Older invalidated agreements often have no date, because EasyCLA started storing it later.

**Invalidated and Revoked are not the same thing**, and the page keeps them visibly apart on purpose. **Revoked** is only ever a sanctions-screening outcome. Being removed from an Approved List (including at your own request) or having a maintainer invalidate your ICLA shows as **Invalidated**, so that an ordinary administrative change is never presented as a screening result.

## Which identity was a CLA signed under?

When EasyCLA recorded the account used to sign, the **Signed** cell adds a second line under the date:

- _Signed as \<username\> (GitHub)_
- _Signed as \<username\> (GitLab)_
- _Signed as \<username\> (Gerrit)_, also used for agreements identified by LF login or email address, which have no separate platform of their own
- _Signed as \<identity\>_, with no platform label, when EasyCLA recorded an identity but no recognised platform for it

This line is informational. It records the account used at signing time, which is useful when you sign from more than one account and are working out why a project still asks you to sign. It is historical: EasyCLA reports whatever it recorded when the agreement was signed, so the account named does not have to be an identity currently linked to your profile.

The line is omitted when EasyCLA has no signing identity on record for that agreement. That applies equally to ICLAs and CCLA coverage: a missing line means missing data, not a difference between the two types.

## What can I do from a CLA row?

Each row ends with a **⋯** menu listing only the actions available for that agreement. A row with no available actions shows no **⋯** at all.

| Action                        | When it appears                                                          |
| ----------------------------- | ------------------------------------------------------------------------ |
| **Download PDF**              | On an ICLA that is not **Invalidated**, when EasyCLA has its signed file |
| **Request CCLA approval**     | On CCLA coverage that is no longer on your employer's **Approved List**  |
| **Request removal from CCLA** | On any CCLA coverage that is not **Revoked**                             |
| **Contact CLA manager**       | On **Valid** or **Needs attention** CCLA coverage                        |

You will not see a **⋯** on:

- Any **Revoked** row. These are read-only.
- An **Invalidated** ICLA

If EasyCLA records you as a CLA manager for that company's Corporate CLA, the request dialog also shows a **Manage in Company Lens** link, which opens that Corporate CLA on your employer's [EasyCLA](../../company/easycla/) page. If Self Serve cannot tell which company holds the agreement, it opens EasyCLA for the company you have selected, or asks you to select one; switch to your employer there.

## How do I sign a new CLA?

You start signing from the CLAs page and finish in the EasyCLA Contributor Console. Every step happens in one **Sign a CLA** dialog that asks one question at a time; its title changes with each step.

1. Select **Sign CLA** at the top right of the **CLAs** card (or in the empty state, if you have none yet). It shows once your CLAs have loaded; if the list fails to load, select **Retry** first.
2. In **Project, CLA group or repository**, type at least three characters. You can search by project name, CLA group name, a linked GitHub, GitLab, or Gerrit source (the repository host namespace, not an employer), or paste a repository link.
3. Each result shows its name and, under **Matched by**, why it matched (**Project name**, **CLA group name**, **Linked repository source** or **Repository link**), so you can tell near-identical names apart. A result matched by a repository also shows that repository.
4. Select the right result and choose **Continue**. While Self Serve checks your linked accounts, the dialog shows _Checking your linked accounts…_.
5. Choose the identity to sign under. The step asks **Sign \<CLA group\> as**, and its title depends on where the CLA group's repositories live:
   - **Select a GitHub account** lists your linked GitHub accounts, each marked _For repositories on GitHub_. If you have none linked, the step says _No GitHub accounts are connected to your profile yet. Link one from Identities, then come back to sign._ and offers **Go to Identities**; you can't continue until you link one.
   - **Select a Gerrit account** offers your LF identity, marked _For Gerrit repositories_.
   - **Select a GitHub or Gerrit account** lists your GitHub accounts and your LF identity, each labeled **(GitHub)** or **(Gerrit)**.

   Nothing is selected for you, and the step appears even when there is only one choice: its job is to tell you which identity the agreement will be recorded against. Select **Continue to sign**.

6. If you chose a Gerrit identity and the CLA group offers both agreement types, **What type of contributor are you?** asks you to pick **Individual Contributor** (content you own) or **Corporate Contributor** (content owned by your employer), then **Continue**. A type you already hold under that identity is unavailable, with the reason _You already have this agreement for this CLA group signed with this identity._
7. Self Serve hands you off to the EasyCLA Contributor Console, which presents and records the agreement. When you finish there, you are returned to the CLAs page.

If the CLA group's repositories are only on GitLab, the dialog's **GitLab CLA signing** step says _Signing CLA using GitLab is not supported from Self Serve_ instead. Select **Close**, and sign in EasyCLA directly.

If no CLA group matches, the dialog says _No CLA groups match “\<term\>”._ If the search returns more matches than it can display, it says _More CLA groups matched than we can show. Narrow the search to see the rest._

### Why does a search result say "Already signed as"?

In the **Sign a CLA** dialog, a result you already hold a CLA for is tagged **Already signed as** followed by the account it was signed under, such as **Already signed as \<username\> (GitHub)**. When EasyCLA recorded no account, the tag reads **Already signed**.

The result stays selectable, because holding a CLA under one identity does not stop you signing under another. If you have two GitHub accounts linked to your profile and signed with one of them, you can still sign with the other. Holding one contract type also does not stop you signing the other type with the same identity, when the CLA group offers both: an ICLA holder can still gain CCLA coverage under that identity, and the reverse.

Continue past the result and the identity step makes an identity unavailable, and says which agreement it already holds, only when that identity already holds every contract type the group offers. That happens only when the account on the agreement is one of the GitHub accounts linked to your profile, or the CLA was signed under your LF identity through Gerrit. Where no account was recorded on a CLA signed through GitHub, or the CLA was signed through GitLab, the result is still tagged and every identity stays selectable. A CLA signed through Gerrit makes your LF identity unavailable only when that identity already holds every type the group offers, whether or not an account was recorded.

Results are matched per **CLA group**, not per project. A project with more than one CLA group only tags the group you signed.

How each status on an existing CLA affects the identity step, once that agreement matches an identity offered in the step. A matching agreement only makes the identity unavailable when no enabled contract type remains unsigned for it:

| Status on your existing CLA               | Counts as held? | What to do instead                                                                                                                                                                                                      |
| ----------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Valid**                                 | Yes             | If a type remains unsigned (for example CCLA coverage after an ICLA), continue with this identity. Otherwise nothing: that identity is already covered                                                                  |
| **Needs attention** (CCLA coverage)       | Yes             | Signing again does not restore coverage. Use **Request CCLA approval** (offered when you are off the Approved List) or **Contact CLA manager** on the CLAs row to ask your employer's CLA managers to approve you again |
| **Revoked** (CCLA coverage)               | Yes             | This is a sanctions-screening outcome and cannot be changed from Self Serve                                                                                                                                             |
| **Superseded**                            | Yes             | It still counts as held, so it doesn't free up that identity                                                                                                                                                            |
| **—** (no status recorded, CCLA coverage) | Yes             | The status could not be read, so this agreement still counts as held rather than offer you a signature that may do nothing                                                                                              |
| **Invalidated**                           | No              | That agreement no longer covers you, so you can sign again with the same identity                                                                                                                                       |

## How do I ask my CLA manager to approve or remove my CCLA coverage?

Three actions, offered only on a row showing your CCLA coverage, reach the CLA managers who hold your employer's Corporate CLA. None of them changes the agreement itself; a manager acts on it in the Company Lens, on the company's [EasyCLA](../../company/easycla/) page.

- **Request CCLA approval**: offered when your CCLA coverage is no longer on your employer's Approved List. The dialog explains that the CLA managers at your company will be asked to add you to the project's Corporate CLA approval list, and that you're covered once a manager approves it in the Company Lens.
- **Request removal from CCLA**: offered on any CCLA coverage that is not Revoked. It asks the managers to remove you from the project's Corporate CLA approval list.
- **Contact CLA manager**: offered on Valid or Needs attention CCLA coverage. It sends a free-text message (_Send a message to the CLA manager(s) for \<project\>._) rather than a specific request, for anything the other two do not cover.

All three open a dialog with the same title as the action:

1. Self Serve loads the CLA managers for that agreement under **CLA manager(s)** and selects all of them. Clear anyone you would rather not contact; at least one must stay selected.
2. Add a message. **Message (optional)** is optional for a CCLA approval or removal request. For **Contact CLA manager**, **Message** is required, because the message is the whole point of the action. Messages can be up to 4,096 characters; a counter under the field shows how many you've used.
3. Select **Send request**, or **Cancel** to close without sending.

What you see afterwards:

| Outcome              | What it means                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Request sent**     | The managers you selected will be notified.                                                                               |
| **Request recorded** | The request was stored, but no manager email could be delivered. Follow up with your employer's CLA managers another way. |
| No managers listed   | _No CLA manager is currently reachable for this company. Contact Linux Foundation support for help._                      |

**Contact CLA manager** phrases the same two outcomes as _Message sent_ and _Message recorded_, because it carries a message rather than a request.

A recorded request or message is not a failure on your part and does not need re-sending: it means Self Serve stored it but your employer's CLA managers have no deliverable email address on file.

If the managers can't be loaded, the dialog says _Couldn't load the CLA manager(s) for this agreement._ If sending fails, it says _Couldn't send the request. Try again._

## Why don't my signed CLAs show up?

The CLAs page only finds agreements that match an identity linked to your LFX account. Matching uses your LF username, verified emails, and linked GitHub and GitLab accounts. A CLA can be missing from the list when:

- The **email**, **GitHub** or **GitLab** account you used when signing is **not linked** to this LFX profile
- You signed under a **work or secondary email** that is not among your verified / linked emails
- You signed with a **GitHub** or **GitLab username** that is not connected under Identities

**What to do:**

1. Open [Identities](https://app.lfx.dev/account/identities).
2. Link the email or GitHub accounts you used when signing. A GitLab account already connected to your profile is matched too; connecting a new GitLab account from Identities is coming soon.
3. Return to **CLAs**. Linked identities are included on the next load.

If an agreement is still missing after that, see [EasyCLA troubleshooting](https://docs.linuxfoundation.org/lfx/easycla/v2-current/getting-started/easycla-troubleshooting).

## Can I download my signed CLA PDF?

Yes for an **ICLA**: choose **Download PDF** from the row's **⋯** menu. If EasyCLA can't find the signed file, you see **Download failed** with _Could not download the signed document. Please try again._ An **Invalidated** ICLA carries no **⋯** menu at all, so there is nothing to download from it even when EasyCLA still holds the signed file.

No for CCLA coverage. It's under your company's Corporate CLA (CCLA), so there is no individual PDF to download, and the row's menu doesn't offer one.

## What Self Serve does not do

The CLAs page shows your agreements and starts requests about them. It never:

- **Runs the signing ceremony.** The agreement is presented and signed in the EasyCLA Contributor Console. Self Serve only hands you off to it.
- **Approves, invalidates, or revokes an agreement.** Those changes are made by a CLA manager in the Company Lens, by a project maintainer, or by EasyCLA's own screening, never by this page, including when you use **Request removal from CCLA**.
- **Edits your employer's Approved List.**

## Related

- [Account & Settings overview](../): all account pages and navigation
- [Account FAQ](../faq/): short answers to common account questions, including CLAs
- [Identities](../identities/): link the email and GitHub accounts your CLAs are matched against; connected GitLab accounts are matched too
- [Edit your profile](../../profile/edit-profile/): your name, bio, job title, contact email and location
- [EasyCLA in the Company Lens](../../company/easycla/): where a CLA manager manages a company's Corporate CLAs
- [EasyCLA documentation](https://docs.linuxfoundation.org/lfx/easycla): CLA concepts, consoles, and troubleshooting outside Self Serve
