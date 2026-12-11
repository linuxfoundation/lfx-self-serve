// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MeetingMessageEmailContext, MeetingMessageEmailMeetingDetails, MeetingMessageEmailRenderOptions } from '../interfaces/meeting-message.interface';
import type { RenderedEmail } from '../interfaces/newsletter.interface';
import { MEETING_MESSAGE_EMAIL_LOGO_HTML } from '../constants/meeting-message.constants';
import { escapeHtml, htmlClipboardToText } from './html-utils';

/**
 * "Thursday, Jan 1, 2026, 9:00 AM EST" in `timeZone`, or null for an invalid start or zone.
 */
function formatMeetingMessageTime(start: Date, timeZone: string): string | null {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
      timeZoneName: 'short',
    }).format(start);
  } catch {
    return null;
  }
}

/**
 * The meeting card's date lines: the meeting's own time zone (with its label, e.g.
 * "America/New_York"), then UTC. Recipient time zones are unknown server-side.
 */
function formatMeetingMessageWhen(meeting: MeetingMessageEmailMeetingDetails): string[] {
  const start = new Date(meeting.start_time);
  if (Number.isNaN(start.getTime())) return [];

  const lines: string[] = [];
  const local = meeting.timezone && meeting.timezone !== 'UTC' ? formatMeetingMessageTime(start, meeting.timezone) : null;
  if (local) lines.push(`${local} (${meeting.timezone})`);
  const utc = formatMeetingMessageTime(start, 'UTC');
  if (utc) lines.push(utc);
  return lines;
}

function renderMeetingCardHtml(meeting: MeetingMessageEmailMeetingDetails): string {
  const when = formatMeetingMessageWhen(meeting)
    .map((line) => `<p style="font-size:15px;color:#374151;margin:0 0 4px 0;">${escapeHtml(line)}</p>`)
    .join('');
  const duration = meeting.duration > 0 ? `<p style="font-size:15px;color:#374151;margin:0 0 4px 0;">Duration: ${meeting.duration} minutes</p>` : '';
  // The button and its paste-this-link fallback match the other LFX emails (newsletter invite, vote summary).
  const joinUrl = meeting.join_url ? escapeHtml(meeting.join_url) : '';
  const join = joinUrl
    ? `<p style="margin:16px 0 0 0;"><a href="${joinUrl}" target="_blank" rel="noopener noreferrer" class="btn" style="color:#ffffff!important;">Join meeting</a></p>
        <p class="btn-note">If the button above doesn't work, paste this into your browser: <a href="${joinUrl}">${joinUrl}</a></p>`
    : '';

  return `<div style="border:1px solid #e5e7eb;border-radius:8px;padding:20px;margin:24px 0;">
        <p style="font-size:16px;color:#111827;font-weight:600;margin:0 0 8px 0;">${escapeHtml(meeting.title)}</p>
        ${when}${duration}${join}
    </div>`;
}

function renderMeetingCardText(meeting: MeetingMessageEmailMeetingDetails): string[] {
  return [
    meeting.title,
    ...formatMeetingMessageWhen(meeting),
    ...(meeting.duration > 0 ? [`Duration: ${meeting.duration} minutes`] : []),
    ...(meeting.join_url ? [`Join meeting: ${meeting.join_url}`] : []),
  ];
}

/**
 * A message from a meeting organizer to the meeting's guests (#6840), in the shared LFX
 * transactional email layout used by `vote-summary-email.helper.ts` (logo header, Linux Foundation
 * footer). The body is the organizer's rich text, which the caller must already have run through
 * `sanitizeMeetingMessageHtml`; every other interpolated value is escaped. The same rendered email
 * is sent unchanged to every recipient. `options.include_logo: false` drops the remote logo header for
 * the in-app preview, whose frame blocks images.
 *
 * The footer names the organizer and links their address with `mailto:`, because the email service
 * sends from its own allowlisted address and has no Reply-To yet (#6841). The meeting card carries
 * no meeting passcode and no calendar link: the BFF has no per-meeting `.ics` URL to link to.
 */
export function renderMeetingMessageEmail(
  context: MeetingMessageEmailContext,
  now: Date = new Date(),
  options: MeetingMessageEmailRenderOptions = {}
): RenderedEmail {
  const year = now.getUTCFullYear();
  const subject = context.subject;
  const organizerName = escapeHtml(context.organizer_name);
  const replyHtml = context.organizer_email
    ? ` Reply to <a href="mailto:${escapeHtml(encodeURI(context.organizer_email))}" style="color:#6b7280;">${escapeHtml(context.organizer_email)}</a>.`
    : '';
  const replyText = context.organizer_email ? ` Reply to ${context.organizer_email}.` : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(subject)}</title>
    <style>
        body { margin: 0; padding: 0; background-color: #ffffff; font-family: Inter, Arial, sans-serif; color: #111827; }
        .wrapper { max-width: 600px; margin: 0 auto; padding: 32px 40px; }
        .logo { margin-bottom: 24px; }
        .logo img { height: 32px; width: auto; display: block; }
        hr { border: none; border-top: 1px solid #e5e7eb; margin: 0 0 32px 0; }
        p, li { font-size: 16px; color: #374151; line-height: 1.6; }
        p { margin: 0 0 16px 0; }
        .body a { color: #009AFF; }
        .btn { display: inline-block; background-color: #009AFF; color: #ffffff !important; text-decoration: none; font-size: 15px; font-weight: 600; padding: 12px 24px; border-radius: 8px; margin-bottom: 12px; }
        .btn-note { font-size: 13px; color: #6b7280; margin: 0; }
        .btn-note a { color: #009AFF; text-decoration: none; word-break: break-all; }
        .sender { font-size: 13px; color: #6b7280; line-height: 1.6; margin: 0 0 32px 0; }
        .footer-hr { border: none; border-top: 1px solid #e5e7eb; margin: 0 0 24px 0; }
        .footer { font-size: 12px; color: #9ca3af; line-height: 1.6; margin: 0; }
        .footer a { color: #9ca3af; }
        @media only screen and (max-width: 620px) {
            .wrapper { padding: 24px 20px; }
        }
    </style>
</head>
<body>
<div class="wrapper">

    ${options.include_logo === false ? '' : MEETING_MESSAGE_EMAIL_LOGO_HTML}

    <div class="body">${context.body_html}</div>

    ${context.meeting ? renderMeetingCardHtml(context.meeting) : ''}

    <p class="sender">Sent by LFX on behalf of ${organizerName}.${replyHtml}</p>

    <hr class="footer-hr">
    <p class="footer">Copyright © ${year} The Linux Foundation ®. All rights reserved. The Linux Foundation has registered trademarks and uses trademarks. For a list of trademarks of The Linux Foundation, please see our <a href="https://www.linuxfoundation.org/trademark-usage">Trademark Usage</a> page. Linux is a registered trademark of Linus Torvalds.</p>

</div>
</body>
</html>`;

  const text = [
    htmlClipboardToText(context.body_html),
    ...(context.meeting ? ['', ...renderMeetingCardText(context.meeting)] : []),
    '',
    `Sent by LFX on behalf of ${context.organizer_name}.${replyText}`,
  ].join('\n');

  return { subject, html, text };
}
