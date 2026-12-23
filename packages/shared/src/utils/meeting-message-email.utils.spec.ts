// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { MeetingMessageEmailContext } from '../interfaces/meeting-message.interface';
import { renderMeetingMessageEmail } from './meeting-message-email.utils';

const CONTEXT: MeetingMessageEmailContext = {
  subject: 'Briefing',
  body_html: '<p>Please RSVP.</p>',
  organizer_name: 'Ada Lovelace',
  organizer_email: 'ada@example.org',
  meeting: null,
};
const NOW = new Date('2026-12-08T12:00:00Z');

describe('renderMeetingMessageEmail', () => {
  it('renders the LFX logo header by default', () => {
    expect(renderMeetingMessageEmail(CONTEXT, NOW).html).toContain('lfx-logo-color.png');
  });

  // The in-app preview frame blocks every image, so it asks for the email without the remote logo.
  it('leaves the logo header out when include_logo is false', () => {
    const { html } = renderMeetingMessageEmail(CONTEXT, NOW, { include_logo: false });

    expect(html).not.toContain('<img');
    expect(html).toContain('<p>Please RSVP.</p>');
    expect(html).toContain('Sent by LFX on behalf of Ada Lovelace.');
  });
});
