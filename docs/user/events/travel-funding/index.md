---
title: Apply for Travel Funding
description: Request travel funding to attend a Linux Foundation event that is accepting travel fund applications in LFX Self Serve, and get reimbursed after the event
audience: [all]
product_area: Events
tags: [events, travel-funding, travel-fund, attendance, reimbursement]
last_updated: 2026-12-17
intercom_collection: Events
---

The Travel Fund helps open-source developers and community members attend Linux Foundation events they would otherwise be unable to attend due to a lack of funding. Priority is given to applicants from underrepresented groups and those from lower-socioeconomic backgrounds. You apply for travel funding from the **Travel Funding** tab on the Events page.

> **Note:** If your employer is able to cover the cost of attending the event, please do not apply — the fund is intended for community members who have no other way to attend.

## Steps

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select **Events** from the left navigation sidebar.
3. Open the **Travel Funding** tab.
4. Select **New Funding Application**.
5. **Choose an Event** — select the event you want to attend, then select **Next Step**. The list shows events that offer travel funding and are still accepting applications. You do not need to be registered for the event. A standing community option, for events outside the Linux Foundation calendar, appears last with no dates and stays in the list whatever time filter you pick.
6. **Terms and Conditions** — review them and select **I Agree**.
7. **About Me** — connect your GitHub account if you haven't already (see [Online presence](#online-presence)), fill in your details (see [About Me fields](#about-me-fields)), then select **Next Step**. If you chose the community option, this step first asks about that event (see [Community event fields](#community-event-fields)). CNCF and PyTorch events ask some questions of their own (see [CNCF events](#cncf-events) and [PyTorch events](#pytorch-events)).
8. **Expenses** — enter your estimated costs (see [Expenses fields](#expenses-fields)).
9. Select **Submit Application**. Use **Previous Step** to go back and change an earlier step.

### Online presence

Every travel fund application needs a **verified GitHub account**: one you have linked to your LFX account by signing in to GitHub. You can't type a GitHub username. The **Online presence** section at the top of the **About Me** step has three cards:

- **GitHub** \* — if a GitHub account is linked to your LFX account, the card shows **Connected** and _Connected as @your-username_, and there is nothing else to do. If you have linked more than one, the first one is used.
- **LinkedIn** — optional. Paste your LinkedIn profile URL or type your handle; a full URL is shortened to the handle, and the card shows **Valid** once it looks right.
- **Website** — optional. A full address starting with `http://` or `https://`, up to 500 characters.

If no GitHub account is linked, the card says _GitHub is required — please connect your GitHub account._ and **Next Step** stays disabled. To connect one:

1. Select **Connect GitHub**.
2. Sign in to GitHub and approve the request. You may first be asked to confirm your LFX account.
3. You come back to the **Travel Funding** tab, and your application reopens on the **About Me** step with your answers kept, including the email you chose, except the underrepresented-group answers, which you give again. The GitHub card now shows your account.

If you cancel the GitHub sign-in, you come back with your answers kept and no error. If connecting fails, the card says _Couldn't connect GitHub. Please try again._ If that GitHub account is already linked to a different LFX account, the card says so; connect a different GitHub account, or contact support. If your linked accounts can't be checked, the card says _Couldn't check your linked GitHub account. Please try again._ and offers **Try again**. Your application is kept for 10 minutes while you connect; after that, start a new one. If you unlink your GitHub account after the **About Me** step, **Submit Application** takes you back to **About Me** to connect it again. **Connect GitHub** and **Submit Application** are not available while you are impersonating another user.

To link or remove GitHub accounts outside an application, see [Identities](../../account/identities/).

### About Me fields

Fields marked `*` are required.

- **First Name** \* and **Last Name** \*
- **Email** \* — choose one of your verified email addresses: your primary email (selected for you) or a verified alternate. To add one, see [Identities](../../account/identities/#add-an-email-address) or [Email settings](../../account/settings/#email-settings). If the email you chose can't be confirmed as one of your verified emails when you submit, **Submit Application** takes you back to **About Me** to choose again.
- **What country are you a citizen of?** \*
- **Company** \* — search for your company by name and choose it from the list. If it isn't listed, choose **+ Add** at the bottom of the list and enter its **Company URL** and **Company Name**; the new company is then selected. If another company already uses that website's domain, you're told which one.
- **Can you receive funds from your organization?** \* — **No** (the default) or **Partial Assistance** <!-- company-copy-ignore -->
- **If you checked Partial Assistance above, please explain what the company will or will not pay for** — appears only when you choose **Partial Assistance** (optional)
- **Briefly describe your involvement in open source communities and why you'd like to attend** \*
- **Do you belong to an underrepresented and/or marginalized group? Check all that apply:** — **LGBTQIA+**, **Woman**, **Person with Disability**, **Other**, or **Prefer not to answer** (optional)
- **You selected Other. Specify your group** \* — appears only when you check **Other**, up to 255 characters
- **How many nights of accommodation do you need?** \* — a whole number, up to 4 nights
- **What country would you be travelling from?** \*
- **Are you attending on behalf of a company?** \*
- **Are you willing to write a blog about the event?** \*

If you go back and choose a different event, your answers to the funding question and to any CNCF or PyTorch questions are cleared, and the funding answer returns to **No**.

### CNCF events

For a CNCF event, the **About Me** step changes:

- The company field is labelled **Company / Organization / Student / Independent**. <!-- company-copy-ignore -->
- The funding question reads **Do you work for a company or organization that will assist with payment of your registration and/or travel to this event?** \* and offers **Yes**, **Partial Assistance** or **No** (the default). <!-- company-copy-ignore -->
- The open source involvement question and **Are you attending on behalf of a company?** are not asked.
- **What country would you be travelling from?** has a note asking you to check visa requirements with your local embassy before you apply.

It also asks these questions. Fields marked `*` are required:

- **Why you would like a scholarship to attend this event? Please be as specific as possible explaining your need, as well as why you selected this specific event & location** \* — up to 750 characters
- **Have you received travel funding (as a speaker or scholarship recipient) from CNCF for any events in the past 12 months?** \* — Yes or No
- **Are you an active Kubernetes maintainer?** \* — Yes or No
- **Are you a CNCF Ambassador?** \* — Yes or No
- **Are you an active CNCF project maintainer?** \* — Yes or No. Your name must appear on the [CNCF project maintainers list](https://github.com/cncf/foundation/blob/main/project-maintainers.csv).
- **List the CNCF project(s) that you have contributed to** — up to 1,000 characters (optional)

On the **Expenses** step, a CNCF event reads: _Applicable expenses include airfare, accommodations, visa fee, ground transportation to and from the airport only._ The step has no separate visa fee row.

### PyTorch events

A PyTorch event asks every question in [About Me fields](#about-me-fields), plus:

- **Are you an active PyTorch contributor or maintainer?** \* — Yes or No

### Community event fields

If you chose the community option, the **About Me** step starts with a **Community Event** section. All of its fields are required:

- **Event name**
- **Event location - Country**, **Event location - Street Address**, **Event location - City**, **Event location - State/Province**, and **Event location - Postal code**
- **Event start date** — the event must start after today
- **Event end date** — on or after the start date

### Expenses fields

The **Estimated Travel Expenses** step asks for your best estimate in each category. All amounts are in USD, and each row has a cost and a **Notes** field:

- **Airfare (coach)** — for example, your departure city and airline
- **Hotel accommodation** — note the number of nights (max 4)
- **Ground transportation** — airport transfers

The step adds up an **Estimated Total:**, which must be greater than $0. A reminder underneath reads: _Lower cost requests are more likely to be approved. Funds may not be used for food, visa costs, non-airport transportation, or baggage fees._ For a CNCF event, the reminder leaves out visa costs.

## What travel funding can cover

- Coach-class airfare
- Accommodation for the event dates, plus one night before the event, up to 4 nights
- Ground transportation to and from the airport

## What travel funding does not cover

- Meals and food
- Visa costs, except for CNCF events, which list a visa fee as an applicable expense
- Baggage fees
- Ground transportation that is not to or from the airport

## Approval

Applications are reviewed by the Linux Foundation events team. A few things to keep in mind:

- Funding decisions are final.
- Applicants are generally not funded for multiple events in the same year, or for two years running.
- Lower-cost requests are more likely to be approved, so keep your estimated expenses as reasonable as possible.

## Application status

After you submit, your request appears on the **Travel Funding** tab with its current **Status**: **Submitted**, **Approved**, **Denied**, or **Expired**. Each entry also shows the event name, location, application date, and deadline. Use **Search travel funding...** or the **Status** filter to find a request. Until you submit one, the tab shows _No travel funding requests yet_.

## Reimbursement

If your application is approved, you pay for your travel yourself and the Linux Foundation reimburses you after the event, through Expensify.

### How do I submit my expense report?

1. Wait until the event is over and your receipts are final.
2. Look for an email from Expensify adding you to the **Travel Fund Policy**. If you didn't get one, create an account at [expensify.com](https://www.expensify.com) with the email address your travel fund acceptance was sent to.
3. In Expensify, select **Travel Fund Policy** in the upper-left corner.
4. Create an expense report, add each expense with its receipt, and submit it.

### What is the deadline?

Submit your expense report and receipts within 45 days after your travel ends. If we do not receive your receipts within 45 days of the completion of the event, we will not be able to reimburse you. Reimbursement is paid within 45 business days after your final report is approved.

### What receipts do I need?

- An actual receipt for every expense, showing the date and the amount paid. A screenshot of a credit card statement is not accepted, and an expense without a receipt is not reimbursed.
- For airfare: your round-trip itinerary and the ticket cost, with the form of payment.
- For travel outside the United States: the conversion rate you used and the date you used it. You can write these on the receipt. Conversion fees and bank fees are not reimbursed.

### How will I be paid?

- **In the United States:** add your U.S. bank account in Expensify.
- **Outside the United States:** you are paid by wire transfer. Download the [Wire Transfer Bank Details form](/files/travel-funding/wire-transfer-bank-details.pdf), fill it in and sign it, then add it to your expense report as a $0 expense or as a comment. Expensify may prompt you for a U.S. bank account or a global reimbursement policy; you can ignore that prompt.

### Do I need to attend the whole event?

Yes - Full Event Attendance is required in order to be reimbursed. If our onsite registration system does not show you as ‘checked in’, you will be asked to provide proof of attendance in order to be reimbursed. Community Event travel fund recipients must show proof of attendance (i.e.: picture of your badge or picture of you at the event with event signage).

## Start from a link

A link to `/events?tab=travel-funding&event=<event id>` opens the Travel Funding tab and starts an application for that event. If the event isn't accepting travel fund applications, the dialog stays on **Choose an Event** and a notification says **Event not found**, asking you to choose an event from the list instead.

## Can't submit an application?

**New Funding Application** is always available. If submitting your application shows _Your account is missing the required Salesforce ID. Please contact support._, select **Contact Support** in the message. LFX support needs to fix your account before your application can go through.

## Questions

For questions about travel funding, contact the events team at [travelfund@linuxfoundation.org](mailto:travelfund@linuxfoundation.org).

## Related

- [Events overview](../) — an overview of the Events section
- [Request a Visa Support Letter](../visa-letters/) — travel documentation support for international attendees
- [Download an Attendance Certificate](../attendance-certificates/) — get your certificate after an event
