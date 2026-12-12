// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { GoogleAdsConversionActionOption } from '../interfaces/campaign.interface';
import { GOOGLE_CUSTOM_CONVERSION_GOAL_NOTE } from '../constants/campaign.constants';
import {
  googleAccountGoalSeedIds,
  googleConversionActionLabel,
  googleConversionGoalNote,
  googleConversionActionsTextWithPicked,
  googlePickedConversionActionIds,
} from './campaign-google-conversion-actions.utils';

const action = (id: string, overrides: Partial<GoogleAdsConversionActionOption> = {}): GoogleAdsConversionActionOption => ({
  id,
  resourceName: `customers/1234567890/conversionActions/${id}`,
  name: `Action ${id}`,
  category: 'SIGNUP',
  primaryForGoal: false,
  ...overrides,
});
const ACTIONS = [action('111'), action('222'), action('333')];

describe('googlePickedConversionActionIds', () => {
  it('reads the listed actions the text names, by id or resource name, in list order', () => {
    expect(googlePickedConversionActionIds(' 333 \n\ncustomers/1234567890/conversionActions/111\n999', ACTIONS)).toEqual(['111', '333']);
    expect(googlePickedConversionActionIds('', ACTIONS)).toEqual([]);
  });
});

describe('googleConversionActionsTextWithPicked', () => {
  it('writes picked actions as ids in list order, then every other typed line as it was', () => {
    expect(googleConversionActionsTextWithPicked('999\n', ['333', '111'], ACTIONS)).toBe('111\n333\n999');
  });

  it('keeps the spelling a picked action was already typed in', () => {
    expect(googleConversionActionsTextWithPicked('customers/1234567890/conversionActions/222', ['222', '111'], ACTIONS)).toBe(
      '111\ncustomers/1234567890/conversionActions/222'
    );
  });

  it('removes an unpicked listed action and leaves the text unchanged when the picks are unchanged', () => {
    expect(googleConversionActionsTextWithPicked('111\n222\n999', ['222'], ACTIONS)).toBe('222\n999');
    expect(googleConversionActionsTextWithPicked('111\n999', ['111'], ACTIONS)).toBe('111\n999');
  });
});

describe('googleConversionActionLabel', () => {
  it('shows the name, the category in words and whether the action is primary', () => {
    expect(googleConversionActionLabel(action('1', { name: 'Event Registrations', category: 'SUBMIT_LEAD_FORM', primaryForGoal: true }))).toBe(
      'Event Registrations · Submit lead form · Primary'
    );
    expect(googleConversionActionLabel(action('2', { name: 'Upload', category: '' }))).toBe('Upload');
  });
});

// #7140: an account goal is a category and origin pair; a pick bids toward it only when it is exactly that pair's
// primary actions (lfx-v2-campaign-service#764).
const purchase = (id: string, overrides: Partial<GoogleAdsConversionActionOption> = {}): GoogleAdsConversionActionOption =>
  action(id, { category: 'PURCHASE', origin: 'WEBSITE', primaryForGoal: true, ...overrides });
const GOALS = [
  purchase('1'),
  purchase('2'),
  purchase('3', { primaryForGoal: false }),
  purchase('4', { origin: 'APP' }),
  action('5', { origin: 'WEBSITE', primaryForGoal: true }),
];

describe('googleAccountGoalSeedIds', () => {
  it.each([
    ['widens a primary seed to every primary action of its category and origin', '1', GOALS, ['1', '2']],
    ['keeps a secondary seed alone', '3', GOALS, ['3']],
    [
      'keeps the seed alone when the list carries no origin',
      '1',
      [action('1', { category: 'PURCHASE', primaryForGoal: true }), action('2', { category: 'PURCHASE', primaryForGoal: true })],
      ['1'],
    ],
    ['keeps the seed alone when a primary action has no origin', '1', [...GOALS, purchase('6', { origin: '' })], ['1']],
    ['keeps an id the list does not hold', '9', GOALS, ['9']],
  ])('%s', (_label, seed, actions, expected) => {
    expect(googleAccountGoalSeedIds(seed, actions)).toEqual(expected);
  });
});

describe('googleConversionGoalNote', () => {
  it.each([
    ['nothing picked', '', GOALS, null],
    ['a list with no origin', '1', [action('1', { primaryForGoal: true })], null],
    ['exactly the goal, by id or resource name', '2\ncustomers/1234567890/conversionActions/1', GOALS, 'account-goal'],
    ['part of the goal', '1', GOALS, 'custom-goal'],
    ['the goal plus a secondary action', '1\n2\n3', GOALS, 'custom-goal'],
    ['the goal plus an id the list does not hold', '1\n2\n999', GOALS, 'custom-goal'],
    ['a goal while another primary action has no origin', '1\n2', [...GOALS, purchase('6', { origin: '' })], 'custom-goal'],
  ])('%s', (_label, text, actions, kind) => {
    expect(googleConversionGoalNote(text, actions)?.kind ?? null).toBe(kind);
  });

  it('names the goal, and says what a custom goal means', () => {
    expect(googleConversionGoalNote('1\n2', GOALS)?.message).toBe(
      "This pick is the account's Purchase (Website) goal: the campaign bids toward it and no new conversion goal is created."
    );
    expect(googleConversionGoalNote('1', GOALS)?.message).toBe(GOOGLE_CUSTOM_CONVERSION_GOAL_NOTE);
  });
});
