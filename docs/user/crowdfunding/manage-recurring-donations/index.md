---
title: Manage Recurring Donations
description: How to view recurring donation details, hide your name on a recurring donation, and cancel a recurring subscription in LFX Self Serve.
audience: [all]
product_area: Crowdfunding
tags: [crowdfunding, recurring donations, cancel, subscription, manage, anonymous]
last_updated: 2026-12-07
intercom_collection: Crowdfunding
---

This article explains how to view your recurring donation details and how to cancel a recurring donation subscription in LFX Self Serve. A recurring donation is a monthly subscription that automatically charges your saved payment method each billing cycle. You can cancel it at any time from the recurring donations list or from its detail page.

## Before you begin

- Sign in to LFX Self Serve at [app.lfx.dev](https://app.lfx.dev) with your Linux Foundation account.
- You must have at least one recurring donation. The **Recurring Donations** section appears on the Donations page only when you have one.

## View recurring donation details

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select **Crowdfunding → Donations** from the left navigation sidebar.
3. Find the donation in the **Recurring Donations** list.
4. Select the donation to open its detail page.

The detail page shows:

- Initiative name, fund type, and description, with **View Initiative** to open the initiative on the public crowdfunding site in a new tab
- Monthly amount and subscription status:
  - **Active** — the subscription is running and charges will continue on the next billing date
  - **Past due** — the latest charge didn't go through and will be retried. If every retry fails, the subscription is canceled. The detail page links to **Payment Methods** so you can update your card
  - **Pending** — the first payment hasn't been completed yet, for example because your bank still needs you to confirm it
  - **Paused** — the subscription is temporarily on hold and no charges are being processed
  - **Canceled** — the subscription has been canceled and will not be charged again
  - **Inactive** — the subscription isn't running and can't be canceled from LFX Self Serve. If you think it should still be active, contact LFX support
- Billing description
- Start date and total amount contributed to date
- **Next Charge** date for an active subscription, or **Paused Since** for a paused one
- **Your Name** — **Shown**, or **Hidden: shown as Anonymous** when you have hidden your name on this subscription, with **Hide my name** or **Show my name** to change it
- **Charge History**, listing the period, date charged, and amount of each past charge. Select **Load more** to see older charges.

Select **Back to Donations** to return to the Donations page.

## Hide or show your name on a recurring donation

Hiding your name on a recurring donation lists every charge of the subscription, past and future, as **Anonymous** wherever donations are listed, including to the initiative's team. The amount still shows, and if you donated on behalf of a company its name and logo still show. Only you can see that the donation is yours.

1. Open the recurring donation detail page (see steps above).
2. Under **Your Name**, select **Hide my name**. To show your name again, select **Show my name**.

A confirmation message appears and **Your Name** updates. You can make the same change from the **More options** menu (⋯) on the subscription in the **Recurring Donations** list, or on any of its charges in **Donation History** (see [View Donations](../view-donations/#hide-or-show-your-name)). Canceled subscriptions keep this setting and can still change it.

## Cancel a recurring donation

You can cancel from the detail page or directly from the list.

**From the detail page:**

1. Open the recurring donation detail page (see steps above).
2. Select **Cancel**.
3. In the **Cancel Recurring Donation** dialog, select **Cancel Donation**. Select **Keep** to leave the subscription running.

**From the list:**

1. Go to **Crowdfunding → Donations**.
2. In the **Recurring Donations** list, select the **More options** menu (⋯) on the donation.
3. Select **Cancel**, then **Cancel Donation** to confirm.

Cancelling a recurring donation stops all future charges for that subscription immediately and cannot be undone. Past charges are not refunded. The subscription stays in your **Recurring Donations** list with a red **Canceled** status, and neither its detail page nor its **More options** menu offers **Cancel** any more. An **Inactive** subscription doesn't offer **Cancel** either. Past charges remain visible in its charge history and in your donation history on the [View Donations](../view-donations/) page.

## Frequently asked

**Will I be charged again after I cancel a recurring donation?**
No. Cancelling a recurring donation stops all future charges immediately. You will not be billed on any future billing date for that subscription.

**Can I get a refund after cancelling?**
Cancelling a recurring donation does not refund any past charges. Only future charges are stopped.

**Why is my canceled donation still in the list?**
Canceled subscriptions stay in your **Recurring Donations** list, marked **Canceled**, so you can still review their charge history. They are not charged again.

**Can I restart a canceled recurring donation?**
No. Cancellation cannot be undone. To give monthly again, start a new recurring donation from the initiative's page on the [LFX Crowdfunding site](https://crowdfunding.linuxfoundation.org).

**Does hiding my name on a recurring donation affect past charges?**
Yes. The setting belongs to the subscription, so it applies to every charge of it, including charges made before you changed it.

**What does a Past due subscription mean?**
The latest charge on the subscription didn't go through, for example because the card expired or was declined. The charge will be retried. To keep the donation running, update your card in **Payment Methods** on the **Crowdfunding → Donations** page (see [Manage Payment Methods](../manage-payment-methods/)). If every retry fails, the subscription is canceled. You can also cancel it yourself.

**What does an Inactive subscription mean?**
An Inactive subscription isn't running, so it offers no **Cancel**. It stays in your list so you can still review its charge history and change whether your name is shown. If you think it should still be active, contact LFX support.

**What does a Paused subscription mean?**
A Paused subscription is temporarily on hold. No charges are processed while the subscription is paused, and no action is needed from you. The subscription resumes automatically when the pause period ends.

## Related

- [View Donations](../view-donations/) — see your full donation history including one-time contributions
- [Manage Payment Methods](../manage-payment-methods/) — add or remove the payment methods used for donations
