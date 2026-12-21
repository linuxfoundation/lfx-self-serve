// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { linkedInConfigKeyRefusal } from './campaign-linkedin-config.utils';
import {
  linkedInCreativeSelectionChoice,
  linkedInCreativeSelectionCreateRefusal,
  linkedInCreativeSelectionForCreate,
  linkedInCreativeSelectionRefusal,
  linkedInCreativeSelectionShown,
} from './campaign-linkedin-creative-rotation.utils';

const FIELD = 'linkedInConfig.creativeSelection';

describe('linkedInCreativeSelectionRefusal', () => {
  it.each([
    ['no linkedInConfig', null, false],
    ['no rotation, even while off', {}, false],
    // campaign-service#963 reads null and "" as omitted.
    ['null, even while off', { creativeSelection: null }, false],
    ['empty, even while off', { creativeSelection: '' }, false],
    ['the even rotation', { creativeSelection: 'ROUND_ROBIN' }, true],
    ['the default, spelled out', { creativeSelection: 'OPTIMIZED' }, true],
  ])('accepts %s', (_label, raw, enabled) => {
    expect(linkedInCreativeSelectionRefusal(raw, enabled)).toBeNull();
  });

  it.each([
    ['another casing', { creativeSelection: 'round_robin' }, true, 'must be'],
    ['a boolean', { creativeSelection: true }, true, 'must be'],
    ['the even rotation while this deployment cannot send it', { creativeSelection: 'ROUND_ROBIN' }, false, 'not enabled'],
    ['the default spelled out while this deployment cannot send it', { creativeSelection: 'OPTIMIZED' }, false, 'not enabled'],
  ])('refuses %s', (_label, raw, enabled, message) => {
    const refused = linkedInCreativeSelectionRefusal(raw, enabled);
    expect(refused?.field).toBe(FIELD);
    expect(refused?.message).toContain(message);
  });

  it('never echoes the caller value', () => {
    expect(linkedInCreativeSelectionRefusal({ creativeSelection: '<script>' }, true)?.message).not.toContain('<script>');
  });

  it('lets the key through the allow-list spelled exactly, and names a differently cased one', () => {
    expect(linkedInConfigKeyRefusal({ creativeSelection: 'ROUND_ROBIN' })).toBeNull();
    expect(linkedInConfigKeyRefusal({ CreativeSelection: 'ROUND_ROBIN' })?.field).toBe(FIELD);
  });
});

describe('linkedInCreativeSelectionChoice', () => {
  it.each([
    ['ROUND_ROBIN', 'ROUND_ROBIN'],
    ['OPTIMIZED', 'OPTIMIZED'],
    ['round_robin', null],
    [null, null],
    [undefined, null],
  ])('reads %s as %s', (value, expected) => {
    expect(linkedInCreativeSelectionChoice(value)).toBe(expected);
  });
});

describe('the Implement tab rules', () => {
  it.each([
    ['not chosen, on', null, true, {}],
    ['the even rotation, on', 'ROUND_ROBIN', true, { creativeSelection: 'ROUND_ROBIN' }],
    ['the default chosen, on', 'OPTIMIZED', true, { creativeSelection: 'OPTIMIZED' }],
    ['the even rotation, unread', 'ROUND_ROBIN', null, {}],
    ['the even rotation, off', 'ROUND_ROBIN', false, {}],
  ] as const)('sends %s', (_label, selection, enabled, expected) => {
    expect(linkedInCreativeSelectionForCreate(selection, enabled)).toEqual(expected);
  });

  it.each([
    ['on', null, true, true],
    ['unread, nothing chosen', null, null, false],
    ['off, the default chosen', 'OPTIMIZED', false, false],
    ['off, the even rotation held', 'ROUND_ROBIN', false, true],
  ] as const)('shows the choice: %s', (_label, selection, enabled, expected) => {
    expect(linkedInCreativeSelectionShown(selection, enabled)).toBe(expected);
  });

  it.each([
    ['nothing chosen, off', null, false, null],
    ['the default chosen, off: LinkedIn rotates the same way', 'OPTIMIZED', false, null],
    ['the even rotation, on', 'ROUND_ROBIN', true, null],
    ['the even rotation, unread', 'ROUND_ROBIN', null, "can't be confirmed yet"],
    ['the even rotation, off', 'ROUND_ROBIN', false, 'not available right now'],
  ] as const)('holds Create: %s', (_label, selection, enabled, expected) => {
    const refusal = linkedInCreativeSelectionCreateRefusal(selection, enabled);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});
