<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Meeting Messages and Bulk Invite Resend

## Overview

A meeting organizer can email a message to the meeting's guests and resend the meeting invitation to many guests at once (#6840). Both run in the BFF:

| Route                                        | Controller method                        | Service method                               | Limiter                                                      |
| -------------------------------------------- | ---------------------------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| `POST /api/meetings/:uid/messages`           | `MeetingController.sendMeetingMessage`   | `MeetingMessageService.sendMeetingMessage`   | `meetingMessageRateLimiter`, `meetingMessageTestRateLimiter` |
| `POST /api/meetings/:uid/registrants/resend` | `MeetingController.resendMeetingInvites` | `MeetingMessageService.resendMeetingInvites` | `meetingInviteResendRateLimiter`                             |

Request and response types live in `packages/shared/src/interfaces/meeting-message.interface.ts` (`SendMeetingMessageRequest`, `SendMeetingMessageResponse`, `ResendMeetingInvitesRequest`, `ResendMeetingInvitesResponse`, `MeetingMessageAudience`). Limits and error codes live in `packages/shared/src/constants/meeting-message.constants.ts`. Both routes are blocked during impersonation: a message goes out in the organizer's name, and a bulk resend re-emails every selected guest under the caller's identity.

## Authorization

Both routes require the caller to be an organizer of the meeting: `checkSingleAccessStrict` on `v1_meeting#organizer`, the same probe as `MeetingService.getAuthorizedCompleteRegistrants`. A denial is a 403; an authorizer that cannot answer stays a 5xx.

The BFF has to enforce this itself. The message goes out over NATS (`lfx.email-service.send_email`) and the bulk resend fans out ITX calls; neither path runs FGA for the BFF (see [Query Service Authorization](./query-service-authorization.md)). The organizer check runs before the roster is read and before anything is sent.

## Audience

The request names an audience instead of a list of addresses, so a client can never send to an address that is not a guest:

- `all` selects every guest; otherwise the audience is the union of `responses` (`accepted`, `maybe`, `declined`, `pending`), read like the guest lists: the applicable RSVP, else the calendar invite state when the meeting collects responses (`getRegistrantAttendanceStatus`), `committee_uids` (v2 committee UIDs) and `registrant_uids` (rows the organizer selected).
- For a recurring meeting, `occurrence_id` keeps series-wide guests and guests of that occurrence, and RSVPs are resolved for that date with `selectApplicableRsvp`. A row's own scope is read from `occurrence_id` or, on query-index rows, `occurrence`.
- `selectMeetingMessageRecipients` and `countMeetingMessageRecipients` in `packages/shared/src/utils/meeting-message.utils.ts` resolve it, so the client's live count and the server agree. The server reads the complete roster with RSVPs (`getMeetingRegistrants(..., includeRsvp: true, occurrenceId, failOnPartial: true)`). Roster rows carry the v1 committee SFID, so the service maps them to v2 UIDs (`resolveCommitteeV2UidMappings`) before matching `committee_uids`. A lookup that did not answer fails the request with 503 before anything is sent, so a selected group is never silently dropped.
- Guests are deduped by registrant, then by email address (`groupMeetingMessageRecipientsByEmail`), so a person with a direct row and a committee row gets one email. An empty audience, or one that matches nobody, is a 400.

## Sending a message

1. Validate the body (`parseSendMeetingMessageRequest`): a trimmed subject up to `MEETING_MESSAGE_SUBJECT_MAX_LENGTH`, a body up to `MEETING_MESSAGE_BODY_MAX_LENGTH` with visible text after sanitizing, and a non-empty audience unless it is a test.
2. Check the organizer, load the meeting, and refuse a cancelled occurrence with 409 `MEETING_MESSAGE_OCCURRENCE_CANCELLED`.
3. Resolve the recipients, or for `test: true` only the organizer's own verified address, with the subject prefixed by `[Test]` and a space.
4. Render once with `renderMeetingMessageEmail` (`packages/shared/src/utils/meeting-message-email.utils.ts`, shared so the UI preview renders the same email), in the shared LFX email layout:
   - the body, sanitized with `sanitizeMeetingMessageHtml` to the editor's tags (`MEETING_MESSAGE_ALLOWED_TAGS`) and http, https or mailto links;
   - with `include_meeting_details`, a card with the title, the start in the meeting's own time zone (with its zone name) and in UTC, because recipient time zones are unknown server-side, the duration, and a **Join meeting** button to the LFX meeting page (`?occurrence=` for an occurrence). The card never carries the meeting passcode. There is no **Add to calendar** link: the BFF has no per-meeting `.ics` URL;
   - a footer "Sent by LFX on behalf of {organizer}. Reply to {organizer email}" with a `mailto:` link, and `from_display_name` "{organizer} via LFX". The email service has no Reply-To yet.
5. Send one email per address in batches of `MEETING_MESSAGE_SEND_CONCURRENCY` with `settleInBatches`. Outcomes follow `VoteService.sendVoteSummary`: **sent** (an `email_id` came back), **failed** (confirmed not sent), **uncertain** (transport failure, `EMAIL_SEND_UNCONFIRMED`, or an unexpected error: do not blindly retry), **filtered** (accepted without an `email_id`: sending disabled or the recipient filtered out, as in non-production; neither sent nor failed), **skipped** (guest without an address). One failure never stops the rest. Only when every attempt was confirmed failed does the route answer 502 `MEETING_MESSAGE_SEND_FAILED`, with the counts in `details`. A failure before the first email keeps its 400/403/404/409/429 status or becomes `MEETING_MESSAGE_PRECHECK_FAILED`, so a retry cannot duplicate a send.

Logs carry counts and registrant UIDs only, never names or addresses. `failed_recipients` in the response carries the names of confirmed-failed guests for the organizer.

## Bulk invite resend

`resendMeetingInvites` refuses a cancelled occurrence with 409 like a message, resolves the audience the same way, keeps one row per address (the row scoped to the occurrence when there is one) and drops guests without an address. It calls the existing per-registrant ITX resend (`POST /itx/meetings/:id/registrants/:rid/resend`, the caller's own token) in batches of `MEETING_INVITE_RESEND_CONCURRENCY`, counting **sent**, **failed** (a 4xx the meeting service answered) and **uncertain** (timeout, lost response or server error: the invitation may have gone out). Only when every resend was confirmed failed does it answer 502 `MEETING_INVITE_RESEND_FAILED` with the counts. A failure before the first resend keeps its 400/403/404/409/429 status or becomes `MEETING_MESSAGE_PRECHECK_FAILED`, as for messages, so the client knows a retry is safe. The ITX resend takes no custom note. The single-registrant route `POST /api/meetings/:uid/registrants/:registrantId/resend` is unchanged.

## Rate limits

Per pod (in-memory store), every attempt counts:

| Limiter                          | Key            | Window | Max                                         |
| -------------------------------- | -------------- | ------ | ------------------------------------------- |
| `meetingMessageRateLimiter`      | user + meeting | 1 h    | `MEETING_MESSAGE_RATE_LIMIT_MAX` (10)       |
| `meetingMessageTestRateLimiter`  | user           | 1 h    | `MEETING_MESSAGE_TEST_RATE_LIMIT_MAX` (30)  |
| `meetingInviteResendRateLimiter` | user + meeting | 1 h    | `MEETING_INVITE_RESEND_RATE_LIMIT_MAX` (10) |

## Deferred to #6841

- Message history and per-recipient delivery status (opens, bounces).
- Leaving out guests whose address bounced before.
- A real Reply-To header (needs lfx-v2-email-service support); today the footer carries a `mailto:` link.
- An upstream `bulk_resend` for meeting invitations, replacing the per-registrant fan-out.

## Related

- [NATS Integration](./nats-integration.md) — the email service subject
- [Rate Limiting](./rate-limiting.md)
- [Query Service Authorization](./query-service-authorization.md)
