// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  buildComposerPreviewOrganizer,
  formatComposerPreviewDuration,
  formatComposerPreviewGuests,
  formatComposerPreviewResources,
  formatComposerPreviewWhen,
} from './meeting-composer-preview.utils';

describe('meeting composer preview labels', () => {
  it.each([
    [null, ''],
    [0, ''],
    [45, '45 min'],
    [60, '1 hour'],
    [90, '1 hour 30 min'],
    [120, '2 hours'],
    [150, '2 hours 30 min'],
  ])('reads %s minutes as "%s"', (minutes, label) => {
    expect(formatComposerPreviewDuration(minutes)).toBe(label);
  });

  it('joins the day, time and duration', () => {
    expect(formatComposerPreviewWhen(new Date(2026, 9, 6), '9:00 AM', 60)).toBe('Tue, Oct 6 · 9:00 AM · 1 hour');
    expect(formatComposerPreviewWhen(new Date(2026, 9, 6), '9:00 AM', null)).toBe('Tue, Oct 6 · 9:00 AM');
  });

  it.each([
    [0, 2, null],
    [1, 0, '1 guest'],
    [3, 1, '3 guests · 1 group'],
    [5, 2, '5 guests · 2 groups'],
  ])('counts %s guests and %s groups', (guests, groups, label) => {
    expect(formatComposerPreviewGuests(guests, groups)).toBe(label);
  });

  it.each([
    [0, 0, null],
    [1, 0, '1 document'],
    [0, 2, '2 links'],
    [2, 1, '2 documents · 1 link'],
  ])('counts %s documents and %s links', (documents, links, label) => {
    expect(formatComposerPreviewResources(documents, links)).toBe(label);
  });

  const host = (name: string, email: string, isHost = true) => ({ name, email, host: isHost });

  it.each([
    ['a create with no organizer picked', { name: '', email: '' }, false, [], { label: 'Organized by You', tip: 'You' }],
    ['an edit with no saved organizer', { name: '', email: '' }, true, [], null],
    ['an organizer who is the viewer', { name: 'Me', email: 'ME@acme.example' }, true, [], { label: 'Organized by You', tip: 'You' }],
    [
      'someone else, with other hosts',
      { name: 'Ana Ruiz', email: 'ana@acme.example' },
      false,
      [host('Ana Ruiz', 'ana@acme.example'), host('Bo Li', 'bo@acme.example'), host('Me', 'me@acme.example'), host('Cy', 'cy@acme.example', false)],
      { label: 'Organized by Ana Ruiz +2', tip: 'Ana Ruiz, Bo Li, You' },
    ],
    ['a hand-typed name with no email', { name: 'Dee', email: '' }, true, [], { label: 'Organized by Dee', tip: 'Dee' }],
  ])('names %s', (_case, owner, isEdit, guests, expected) => {
    expect(buildComposerPreviewOrganizer(owner, 'me@acme.example', isEdit, guests)).toEqual(expected);
  });
});
