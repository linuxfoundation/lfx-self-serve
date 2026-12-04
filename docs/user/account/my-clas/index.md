---
title: CLAs
description: View your signed Individual CLAs and your Corporate CLA coverage in LFX Self Serve, start signing a new one, and ask a CLA manager to approve or remove your coverage.
audience: [all]
product_area: Account
tags: [account, cla, easycla, icla, ccla, identities, signing]
last_updated: 2026-12-01
intercom_collection: Account
---

These steps apply to any signed-in user on LFX Self Serve.

**CLAs** is a tab under the Profile & Account hub that lists the Contributor License Agreements (CLAs) EasyCLA has on file for you. A CLA is the agreement that covers your contributions to a Linux Foundation project that requires one. The CLAs tab answers: _which agreements have I signed, under which projects am I covered, and does any of them need attention?_

From this tab you can also start signing a new CLA, and ask your employer's CLA managers to approve or remove your Corporate CLA coverage. Neither is completed here, but the two end differently: signing hands you off to the EasyCLA Contributor Console, while a manager request is submitted from this tab and a CLA manager then acts on it in the Company Lens. See [What Self Serve does not do](#what-self-serve-does-not-do).

For broader EasyCLA concepts (what a CLA is, project and corporate consoles, troubleshooting), see the [EasyCLA documentation](https://docs.linuxfoundation.org/lfx/easycla).

## Where do I find CLAs?

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select [**Profile & Account**](/profile) from the left navigation sidebar.
3. Open the **CLAs** tab, or go directly to `/profile/clas`.

Agreements are matched from your signed-in session and your linked [Email, GitHub and GitLab identities](/profile/identities). You never search or type a project name to see your existing agreements.

## What is the difference between ICLA and CCLA?

An **ICLA** (Individual CLA) is _your_ paperwork, signed as yourself. A **CCLA** (Corporate CLA) is signed by a company CLA manager and covers its employees via the company's **Approved List** — if you're on that list, the CLAs tab shows your coverage under it as a row of its own. Both an ICLA and CCLA coverage can appear on the CLAs tab, and the **Status** column says whether each one still applies.

| Type                      | What it means                                                                             | On CLAs                                                                              | Document                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| **ICLA** (Individual CLA) | You signed as yourself for a project                                                      | Listed                                                                               | **Download PDF** unless the ICLA is **Invalidated**; if EasyCLA can't find the signed file, the download fails with _Download failed_ |
| **CCLA** (Corporate CLA)  | Your employer's agreement; you were approved under it via the company's **Approved List** | Your coverage is listed (shows the employer name), and stays listed if it later ends | No individual PDF — where the row has a **⋮** menu, it shows _Covered by Corporate CLA (CCLA)_                                        |

## What does the CLAs list show?

An info banner at the top of the tab reads: _Your signed ICLAs (Individual CLA) and CCLA coverage (Corporate CLA), matched to your Identities. Missing one? Link your Email or GitHub accounts → Already-connected GitLab accounts are matched too; new GitLab linking is coming soon._ The link opens [Identities](/profile/identities).

When agreements are found, the CLAs tab shows a table with these columns:

| Column      | Contents                                                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project** | Project logo (or a placeholder), project name, and — when it differs — the CLA group name as secondary text                                              |
| **Type**    | `ICLA`, `CCLA · <company name>`, or just `CCLA` when the employer name is not on record                                                                  |
| **Status**  | Whether the agreement is in force — see [What do the status labels mean?](#what-do-the-status-labels-mean)                                               |
| **Signed**  | The date the agreement was signed, and — when EasyCLA recorded it — the account it was signed under                                                      |
| ⋮ (actions) | The actions available for that row, such as **Download PDF** or **Request Removal** — see [What can I do from a CLA row?](#what-can-i-do-from-a-cla-row) |

Agreements that are no longer in force stay on the list with a status that says so, rather than disappearing. That is deliberate: seeing that an agreement was invalidated is more useful than seeing nothing.

### Why does the CLAs tab say I have no CLAs?

If nothing matches your linked identities, you see:

- **No CLAs on file yet**
- _We haven't found any signed ICLAs or CCLA coverage for your linked identities._

The **Learn about CLAs** button opens this article. An empty list does not always mean you never signed — see [Why don't my signed CLAs show up?](#why-don-t-my-signed-clas-show-up).

### What if the list doesn't load?

If the tab can't reach EasyCLA, it shows **Couldn't load your CLAs** — _Something went wrong loading your agreements. Please try again._ Select **Retry** to load the list again.

## What do the status labels mean?

The **Status** column on the CLAs tab tells you whether an agreement still covers your contributions. These are the labels it uses:

| Status              | What it means                                                                                                                                                                    | Applies to          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **Valid**           | The agreement is in force and covers your contributions. Nothing to do.                                                                                                          | ICLA, CCLA coverage |
| **Needs attention** | You were approved once, but the agreement no longer covers you — most often because you have dropped off your employer's **Approved List**.                                      | CCLA coverage only  |
| **Invalidated**     | The agreement is no longer in force. A CLA manager removed you from your employer's **Approved List**, a project maintainer invalidated your ICLA, or the CLA group was deleted. | ICLA, CCLA coverage |
| **Revoked**         | Your employer was flagged by sanctions screening. This is set by EasyCLA, cannot be changed from Self Serve, and leaves no actions on the row.                                   | CCLA coverage only  |
| **—**               | EasyCLA couldn't report a status for this coverage. The row still offers **Request Removal**.                                                                                    | CCLA coverage only  |

Some statuses add a second line under the label.

When your CCLA coverage needs attention because you are no longer on the Approved List, that line reads _No longer matches \<company\>'s approval criteria._

When the status is **Invalidated** or **Revoked**, the second line is the date EasyCLA recorded for that change — written as _Invalidated · Sep 1, 2026_ or _Revoked · Sep 1, 2026_, in the same calendar-day format as the **Signed** column — or the label stands alone if EasyCLA has no date. Older invalidated agreements often have no date, because EasyCLA started storing it later.

**Invalidated and Revoked are not the same thing**, and the tab keeps them visibly apart on purpose. **Revoked** is only ever a sanctions-screening outcome. Being removed from an Approved List — including at your own request — or having a maintainer invalidate your ICLA shows as **Invalidated**, so that an ordinary administrative change is never presented as a screening result.

## Which identity was a CLA signed under?

When EasyCLA recorded the account used to sign, the **Signed** cell adds a second line under the date:

- _Signed as \<username\> (GitHub)_
- _Signed as \<username\> (GitLab)_
- _Signed as \<username\> (Gerrit)_ — also used for agreements identified by LF login or email address, which have no separate platform of their own
- _Signed as \<identity\>_ — with no platform label, when EasyCLA recorded an identity but no recognised platform for it

This line is informational. It records the account used at signing time, which is useful when you sign from more than one account and are working out why a project still asks you to sign. It is historical: EasyCLA reports whatever it recorded when the agreement was signed, so the account named does not have to be an identity currently linked to your profile.

The line is omitted when EasyCLA has no signing identity on record for that agreement. That applies equally to ICLAs and CCLA coverage — a missing line means missing data, not a difference between the two types.

## What can I do from a CLA row?

Each row ends with a **⋮** menu listing only the actions available for that agreement. A row with no available actions shows no **⋮** at all.

| Action                     | When it appears                                                                                                                              |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Download PDF**           | On an ICLA that is not **Invalidated**                                                                                                       |
| **Download PDF** (greyed)  | On CCLA coverage that is not **Revoked**, annotated _Covered by Corporate CLA (CCLA)_ — CCLA coverage has no individual document to download |
| **Request approval**       | On CCLA coverage that is no longer on your employer's **Approved List**                                                                      |
| **Request Removal**        | On any CCLA coverage that is not **Revoked**                                                                                                 |
| **Contact CLA Manager**    | On **Valid** or **Needs attention** CCLA coverage                                                                                            |
| **Manage in Company Lens** | On a CCLA row where EasyCLA records you as a CLA manager for that company's Corporate CLA                                                    |

**Manage in Company Lens** opens that Corporate CLA on your employer's [EasyCLA](../../company/easycla/) page, where CLA managers approve and remove coverage. If Self Serve cannot tell which company holds the agreement, it opens EasyCLA for the company you have selected, or asks you to select one; switch to your employer there.

You will not see a **⋮** on:

- Any **Revoked** row — these are read-only
- An **Invalidated** ICLA

## How do I sign a new CLA?

You start signing from the CLAs tab and finish in the EasyCLA Contributor Console:

1. Select **Sign CLA** at the top right of the CLAs tab. The button is unavailable until your CLAs have loaded; if the list fails to load, select **Retry** first.
2. In the **Sign a CLA** dialog, type at least three characters. You can search by project name, CLA group name, a linked GitHub, GitLab, or Gerrit source (the repository host namespace, not an employer), or by pasting a repository link.
3. Each result shows why it matched — project name, CLA group name, linked repository source, or repository link — so you can tell near-identical names apart.
4. Select the right result and choose **Continue to sign**.
5. Choose the identity to sign under. What the step offers depends on where the CLA group's repositories live:
   - **GitHub repositories** — **Select a GitHub account** lists your linked GitHub accounts. If you have none linked, the step says _No GitHub accounts are connected to your profile yet. Link one from Identities, then come back to sign._ and offers **Go to Identities**; you can't continue until you link one.
   - **Gerrit repositories** — **Select a Gerrit account** offers your LF identity.
   - **Both** — **Select a GitHub or Gerrit account** lists your GitHub accounts and your LF identity, each labeled **(GitHub)** or **(Gerrit)**.

   Nothing is selected for you, and the step appears even when there is only one choice — its job is to tell you which identity the agreement will be recorded against. Select **Continue to sign** again.

6. If you chose a Gerrit identity and the CLA group offers both agreement types, **What type of contributor are you?** asks you to pick **Individual Contributor** (content you own) or **Corporate Contributor** (content owned by your employer). A type you already hold under that identity is unavailable — _You already have this agreement for this CLA group signed with this identity._
7. Self Serve hands you off to the EasyCLA Contributor Console, which presents and records the agreement. When you finish there, you are returned to the CLAs tab.

If the CLA group's repositories are only on GitLab, a **GitLab CLA signing** dialog says _Signing CLA using GitLab is not supported from Self Serve_ instead, and you sign in EasyCLA directly.

If the search returns more matches than it can display, narrow the term — the dialog tells you when results were truncated.

### Why does a search result say "Already signed as"?

In the **Sign a CLA** dialog, a result you already hold a CLA for is tagged **Already signed as** followed by the account it was signed under. Hover the result to see which agreement you hold — an ICLA (Individual CLA) or coverage under a CCLA (Corporate CLA).

The result stays selectable, because holding a CLA under one identity does not stop you signing under another. If you have two GitHub accounts linked to your profile and signed with one of them, you can still sign with the other. Holding one contract type also does not stop you signing the other type with the same identity, when the CLA group offers both: an ICLA holder can still gain CCLA coverage under that identity, and the reverse.

The tag names an account only when EasyCLA recorded one. Continue past the result and the identity step greys out an identity only when that identity already holds every contract type the group offers — and only when the account on the agreement is one of the GitHub accounts linked to your profile, or the CLA was signed under your LF identity through Gerrit. Where no account was recorded on a CLA signed through GitHub, or the CLA was signed through GitLab, the result is still tagged and every identity stays selectable. A CLA signed through Gerrit greys out your LF identity only when that identity already holds every type the group offers, whether or not an account was recorded.

Results are matched per **CLA group**, not per project. A project with more than one CLA group only tags the group you signed.

How each status on an existing CLA affects the identity step, once that agreement matches an identity offered in the step. A matching agreement only greys the identity when no enabled contract type remains unsigned for it:

| Status on your existing CLA               | Counts as held? | What to do instead                                                                                                                                                                                                 |
| ----------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Valid**                                 | Yes             | If a type remains unsigned (for example CCLA coverage after an ICLA), continue with this identity. Otherwise nothing — that identity is already covered                                                            |
| **Needs attention** (CCLA coverage)       | Yes             | Signing again does not restore coverage. Use **Request approval** (offered when you are off the Approved List) or **Contact CLA Manager** on the CLAs row to ask your employer's CLA managers to approve you again |
| **Revoked** (CCLA coverage)               | Yes             | This is a sanctions-screening outcome and cannot be changed from Self Serve                                                                                                                                        |
| **—** (no status recorded, CCLA coverage) | Yes             | The status could not be read, so this agreement still counts as held rather than offer you a signature that may do nothing                                                                                         |
| **Invalidated**                           | No              | That agreement no longer covers you, so you can sign again with the same identity                                                                                                                                  |

## How do I ask my CLA manager to approve or remove my CCLA coverage?

Three actions, offered only on a row showing your CCLA coverage, reach the CLA managers who hold your employer's Corporate CLA. None of them changes the agreement itself; a manager acts on it in the Company Lens, on the company's [EasyCLA](../../company/easycla/) page.

- **Request approval** — offered when your CCLA coverage is no longer on your employer's Approved List. It asks the managers to approve you again.
- **Request Removal** — offered on any CCLA coverage that is not Revoked. It asks the managers to remove your coverage, which starts the process of invalidating it on your behalf.
- **Contact CLA Manager** — offered on Valid or Needs-attention CCLA coverage. It sends a free-text message rather than a specific request, for anything the other two do not cover.

All three open the same dialog:

1. Self Serve loads the CLA managers for that agreement and pre-selects all of them. Clear anyone you would rather not contact.
2. Add a **Message**. This is optional for **Request approval** and **Request Removal**. It is required for **Contact CLA Manager**, where the message is the whole point of the action — **Send** stays disabled until you write one.
3. Select **Send**.

What you see afterwards:

| Outcome              | What it means                                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Request sent**     | The managers you selected will be notified.                                                                               |
| **Request recorded** | The request was stored, but no manager email could be delivered. Follow up with your employer's CLA managers another way. |
| No managers listed   | _No CLA manager is currently reachable for this company._ Contact Linux Foundation support for help.                      |

**Contact CLA Manager** phrases the same two outcomes as _Message sent_ and _Message recorded_, because it carries a message rather than a request.

A recorded request or message is not a failure on your part and does not need re-sending — it means Self Serve stored it but your employer's CLA managers have no deliverable email address on file.

## Why don't my signed CLAs show up?

The CLAs tab only finds agreements that match an identity linked to your LFX account. Matching today uses your LF username, verified emails, and linked GitHub and GitLab accounts. A CLA can be missing from the list when:

- The **email**, **GitHub** or **GitLab** account you used when signing is **not linked** to this LFX profile
- You signed under a **work or secondary email** that is not among your verified / linked emails
- You signed with a **GitHub** or **GitLab username** that is not connected under Identities

**What to do:**

1. Open [Identities](/profile/identities).
2. Link the Email or GitHub accounts you used when signing. A GitLab account already connected to your profile is matched too; connecting a new GitLab account from Identities is coming soon.
3. Return to **CLAs** — linked identities are included on the next load.

If an agreement is still missing after that, see [EasyCLA troubleshooting](https://docs.linuxfoundation.org/lfx/easycla/v2-current/getting-started/easycla-troubleshooting).

## Can I download my signed CLA PDF?

Yes for an **ICLA** — choose **Download PDF** from the row's **⋮** menu. If EasyCLA can't find the signed file, you see **Download failed** — _Could not download the signed document. Please try again._ An **Invalidated** ICLA carries no **⋮** menu at all, so there is nothing to download from it even when EasyCLA still holds the signed file.

No for CCLA coverage. It's under your company's Corporate CLA (CCLA), so there is no individual PDF to download. On a row with a **⋮** menu, the menu shows **Download PDF** greyed out and annotated _Covered by Corporate CLA (CCLA)_. A **Revoked** row has no menu at all, so it shows nothing.

## What Self Serve does not do

The CLAs tab shows your agreements and starts requests about them. It never:

- **Runs the signing ceremony.** The agreement is presented and signed in the EasyCLA Contributor Console. Self Serve only hands you off to it.
- **Approves, invalidates, or revokes an agreement.** Those changes are made by a CLA manager in the Company Lens, by a project maintainer, or by EasyCLA's own screening — never by this tab, including when you use **Request Removal**.
- **Edits your employer's Approved List.**

## Related

- [Account overview](../) — all account areas and navigation
- [Account FAQ](../faq/) — short answers to common account questions, including CLAs
- [Identities](../identities/) — link the Email and GitHub accounts your CLAs are matched against; connected GitLab accounts are matched too
- [Edit your profile](../../profile/edit-profile/) — name, photo, About Me, primary email, and location
- [EasyCLA in the Company Lens](../../company/easycla/) — where a CLA manager manages a company's Corporate CLAs
- [EasyCLA documentation](https://docs.linuxfoundation.org/lfx/easycla) — CLA concepts, consoles, and troubleshooting outside Self Serve
