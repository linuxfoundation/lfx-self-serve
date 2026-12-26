// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { MY_FORMATIONS_COPY } from '../constants/formation.constants';
import type { MyFormationRow } from '../interfaces/my-formations.interface';
import { compareMyFormationRows, decorateMyFormationRow, formatNextMeetingLabel } from './my-formations.utils';

const row = (overrides: Partial<MyFormationRow> = {}): MyFormationRow => ({
  uid: 'project-1',
  slug: 'acme-project',
  name: 'Acme Project',
  stage: 'engaged',
  announcement_date: '2099-03-05',
  next_meeting_start: '2099-02-10T15:00:00Z',
  ...overrides,
});

describe('formatNextMeetingLabel', () => {
  it('renders the UTC date of the next meeting', () => {
    expect(formatNextMeetingLabel('2099-02-10T23:30:00Z')).toBe('Feb 10, 2099');
  });

  it.each([null, undefined, '', 'not a date'])('says there is no meeting for %j', (value) => {
    expect(formatNextMeetingLabel(value)).toBe(MY_FORMATIONS_COPY.noMeeting);
  });
});

describe('compareMyFormationRows', () => {
  it('orders by the soonest expected launch, an unset launch last, then by name', () => {
    const rows = [
      row({ uid: 'd', name: 'Delta', announcement_date: null }),
      row({ uid: 'c', name: 'Charlie', announcement_date: '2099-06-01' }),
      row({ uid: 'b', name: 'Bravo', announcement_date: '2099-03-05' }),
      row({ uid: 'a', name: 'Alpha', announcement_date: '2099-03-05' }),
      row({ uid: 'e', name: 'Echo', announcement_date: null }),
    ];

    expect([...rows].sort(compareMyFormationRows).map((r) => r.uid)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('decorateMyFormationRow', () => {
  const now = new Date('2099-01-01T00:00:00Z');

  it('adds the stage chip, launch, next meeting and aria label without any item wording', () => {
    const decorated = decorateMyFormationRow(row(), now);

    expect(decorated.stageLabel).toBe('Engaged');
    expect(decorated.stageSeverity).toBe('accent');
    expect(decorated.launchLabel).toBe('Mar 5, 2099');
    expect(decorated.nextMeetingLabel).toBe('Feb 10, 2099');
    expect(decorated.openAriaLabel).toBe('Open the Acme Project project overview');
    expect(JSON.stringify(decorated)).not.toMatch(/checklist|progress|blocking/i);
  });

  it('marks a passed launch Overdue for an Engaged project only (#7739)', () => {
    const passed = '2098-12-01';

    expect(decorateMyFormationRow(row({ announcement_date: passed }), now)).toMatchObject({ launchRelativeLabel: 'Overdue', launchOverdue: true });
    expect(decorateMyFormationRow(row({ stage: 'exploratory', announcement_date: passed }), now)).toMatchObject({
      launchLabel: 'Dec 1, 2098',
      launchRelativeLabel: '',
      launchOverdue: false,
    });
  });

  it('labels a prospect project "Draft"', () => {
    expect(decorateMyFormationRow(row({ stage: 'prospect' }), now).stageLabel).toBe('Draft');
  });

  it('shows "Not set" for a missing launch and no meeting for a missing next meeting', () => {
    const decorated = decorateMyFormationRow(row({ announcement_date: null, next_meeting_start: null }), now);

    expect(decorated.launchLabel).toBe('Not set');
    expect(decorated.launchRelativeLabel).toBe('');
    expect(decorated.nextMeetingLabel).toBe(MY_FORMATIONS_COPY.noMeeting);
  });
});
