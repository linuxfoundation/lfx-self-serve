// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_PIXEL_PICKER_REASONS } from '../constants/campaign.constants';
import type { MetaPixelPickerState, MetaPixelPickerView } from '../interfaces/campaign.interface';
import { metaPixelPickerReason, metaPixelPickerView, metaPixelsFromPayload } from './campaign-meta-pixels.utils';

describe('metaPixelsFromPayload', () => {
  it.each<[string, unknown]>([
    ['not an object', 'pixels'],
    ['an array', []],
    ['no pixels', { account_id: 'act_1', pixel_count: 0 }],
    ['pixels that are not a list', { account_id: 'act_1', pixels: {}, pixel_count: 0 }],
  ])('reads %s as unreadable', (_name, payload) => {
    expect(metaPixelsFromPayload(payload)).toBeNull();
  });

  it.each<[string, unknown, unknown]>([
    ['an account with no pixel', { account_id: 'act_1', pixels: [], pixel_count: 0 }, { accountId: 'act_1', pixels: [], pixelCount: 0 }],
    [
      'pixels camel-cased, a blank fire time left out, bad and repeated ids dropped',
      {
        account_id: 'act_1',
        pixels: [
          { id: '111', name: 'Events site', last_fired_time: '2026-12-01T17:30:00Z' },
          { id: '222', name: '', last_fired_time: ' ' },
          { id: 'abc', name: 'Not numeric' },
          { id: '111', name: 'Repeat' },
          null,
          { name: 'No id' },
        ],
        pixel_count: 6,
      },
      {
        accountId: 'act_1',
        pixels: [
          { id: '111', name: 'Events site', lastFiredTime: '2026-12-01T17:30:00Z' },
          { id: '222', name: '' },
        ],
        pixelCount: 2,
      },
    ],
    ['a missing account id as blank', { pixels: [{ id: '9', name: 7 }] }, { accountId: '', pixels: [{ id: '9', name: '' }], pixelCount: 1 }],
  ])('reads %s', (_name, payload, expected) => {
    expect(metaPixelsFromPayload(payload)).toEqual(expected);
  });
});

describe('metaPixelPickerReason', () => {
  it.each<[number, string]>([
    [403, META_PIXEL_PICKER_REASONS.restricted],
    [404, META_PIXEL_PICKER_REASONS.failed],
    [503, META_PIXEL_PICKER_REASONS.failed],
    [0, META_PIXEL_PICKER_REASONS.failed],
  ])('says why for a %i', (status, reason) => {
    expect(metaPixelPickerReason(status)).toBe(reason);
  });
});

describe('metaPixelPickerView', () => {
  const loaded = (pixels: MetaPixelPickerState['pixels']): MetaPixelPickerState => ({ status: 'loaded', pixels, reason: null });

  it.each<[string, MetaPixelPickerState, string, MetaPixelPickerView]>([
    ['loading', { status: 'loading', pixels: [], reason: null }, '', { mode: 'loading', choices: [], heldIdUnlisted: false, note: null }],
    [
      'a failed read: the typed box with why',
      { status: 'unavailable', pixels: [], reason: META_PIXEL_PICKER_REASONS.restricted },
      '123',
      { mode: 'text', choices: [], heldIdUnlisted: false, note: META_PIXEL_PICKER_REASONS.restricted },
    ],
    ['an empty account: the typed box', loaded([]), '', { mode: 'text', choices: [], heldIdUnlisted: false, note: META_PIXEL_PICKER_REASONS.empty }],
    [
      'named, unnamed and never-fired pixels, the held one listed',
      loaded([
        { id: '111', name: 'Events site', lastFiredTime: '2026-12-01T17:30:00Z' },
        { id: '222', name: '', lastFiredTime: '2026-12-01T17:30:00Z' },
        { id: '333', name: 'Training' },
      ]),
      ' 111 ',
      {
        mode: 'select',
        choices: [
          { value: '111', label: 'Events site (111)' },
          { value: '222', label: '222' },
          { value: '333', label: 'Training (333), never fired' },
        ],
        heldIdUnlisted: false,
        note: null,
      },
    ],
    [
      'a held id the list lacks, kept visible',
      loaded([{ id: '111', name: '111', lastFiredTime: 'x' }]),
      '999',
      { mode: 'select', choices: [{ value: '111', label: '111' }], heldIdUnlisted: true, note: null },
    ],
  ])('shows %s', (_name, state, held, expected) => {
    expect(metaPixelPickerView(state, held)).toEqual(expected);
  });
});
