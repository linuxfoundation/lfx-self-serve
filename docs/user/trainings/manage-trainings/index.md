---
title: Manage Trainings
description: How to view your training enrollments, certificates, and certifications in LFX Self Serve, and what each card state and action means.
audience: [all]
product_area: Trainings
tags: [trainings, enrollments, certifications, certificates, manage, status]
last_updated: 2026-12-07
intercom_collection: Trainings
---

Use the Trainings section to view your Linux Foundation training enrollments, certificates of completion, and certifications, and to track your progress.

## Open your trainings

1. Sign in to [app.lfx.dev](https://app.lfx.dev).
2. Select **Training & Certifications** from the left navigation sidebar (route: `/me/training`).
3. Select a tab: **Certifications**, **Enrolled Trainings**, or **Rewards**.

Each training and certification is shown as a card. Cards have no separate details page: everything LFX Self Serve shows about an item is on its card. The card's buttons open the course or exam on the LF Training Portal, or download your certificate.

## What the trainings page shows

Stats displayed at the top: **Certificates Earned**, **Enrolled Trainings**, **Completed Trainings**.

Tabs:

- **Certifications** — certifications you have earned
- **Enrolled Trainings** — courses and certification exams you are enrolled in, and your certificates of completion
- **Rewards** — rewards associated with your learning activity (see [Training Rewards and Coupons](../rewards/))

The **Enrolled Trainings** stat counts both courses and certification exams.

A **Useful links** section in the right sidebar provides links to the LF Training Portal, LF Education & Certification, and Certification Verification Tool.

## Enrolled Trainings tab

The tab groups your cards into up to three sections. A section appears only when it has at least one card.

| Section                        | What it lists                                                | Card action                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **Ongoing Trainings**          | Courses and certification exams with an active enrollment    | **Continue Learning** for a course, **Go to Exam** for a certification exam                                                     |
| **Expired Enrollments**        | Courses and certification exams whose enrollment has expired | An **Expired** badge and **Enroll Again**, which opens the course's page on the LF Training Portal so you can purchase it again |
| **Certificates of Completion** | Courses you have completed                                   | **Download Certificate** — downloads your certificate, when the training platform provides one                                  |

Each card shows the course name, who issues it, a short description, and its level (**Beginner**, **Intermediate**, or **Advanced**) when the course has one.

Cards under **Ongoing Trainings** and **Expired Enrollments** can also show:

- A course status: **Not Started**, **Started**, **Not Completed**, or **Completed**
- **Time Spent** — how long you have spent in the course
- **Enrolled** — the date you enrolled

Each value appears only when the training platform provides it.

Cards under **Certificates of Completion** show **Date Earned**.

### Certification exams you have not passed yet

A certification exam you are enrolled in appears on the **Enrolled Trainings** tab until you pass it:

- While your enrollment is active, the exam is listed under **Ongoing Trainings** with a **Certification Exam** tag. Select **Go to Exam** to open it on the training platform.
- After your enrollment expires, the exam is listed under **Expired Enrollments** with an **Expired** badge. Select **Enroll Again** to purchase it again.

Once you pass, the exam moves to the **Certifications** tab.

## Certifications tab

Each certification card shows the certification name, who issues it, a short description, and these details when they are available:

- **Date Earned** — the date the certification was issued
- **Valid Until** — the date the certification expires, or **No Expiry** if it does not expire
- **Certificate ID** — the ID of your certificate

A badge and the buttons on the card depend on the certification's state:

| Badge             | Meaning                                                                   | Actions                     |
| ----------------- | ------------------------------------------------------------------------- | --------------------------- |
| _(none)_          | The certification is valid                                                | **Download**                |
| **Expiring Soon** | The certification is valid but expires within 90 days                     | **Renew Now**, **Download** |
| **Cert Expired**  | The certification has expired, and you have an active enrollment to renew | **Renew Now**               |
| **Expired**       | The certification has expired, and you have no active enrollment          | **Renew Now**, **Download** |

**Download** appears only when the training platform provides a certificate file. **Renew Now** opens the course on the LF Training Portal when you have an active enrollment, or the course's page there, where you can purchase it again, when you do not.

## Resume or enroll in a training

Enrollment in new training courses is handled on the Linux Foundation training platform, not within LFX Self Serve. In the **Useful links** section in the right sidebar, select **LF Training Portal** to resume a course you're already enrolled in ([trainingportal.linuxfoundation.org](https://trainingportal.linuxfoundation.org)), or **LF Education & Certification** to browse the catalog and enroll in a new course ([training.linuxfoundation.org](https://training.linuxfoundation.org)).

## Empty states

- **Certifications** tab with no certifications — shows **No certifications yet** and a **Browse Certifications →** button that opens [training.linuxfoundation.org](https://training.linuxfoundation.org).
- **Enrolled Trainings** tab with no enrollments and no certificates of completion — shows **No enrolled trainings yet** and a **Browse Courses →** button that opens [training.linuxfoundation.org](https://training.linuxfoundation.org).

## Need help?

LFX Self Serve shows your training in read-only view. For questions about a course, exam, voucher, refund, or invoice, see [Get Help with Training and Certifications](../training-support/).

## Related

- [Training Rewards and Coupons](../rewards/) — reward points, incentives, and coupons
- [Badges](../../badges/) — training completions can earn you LFX badges
- [Transactions](../../account/transactions/) — training purchases appear in your billing history
