// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_INSTAGRAM_PICKER_REASONS } from '../constants/campaign.constants';
import type { MetaInstagramPickerState } from '../interfaces/campaign.interface';
import { metaInstagramAccountsFromPayload, metaInstagramPickerReason, metaInstagramPickerView } from './campaign-meta-instagram-accounts.utils';

describe('metaInstagramAccountsFromPayload', () => {
  it.each<[string, unknown]>([
    ['nothing', null],
    ['a list', []],
    ['no accounts array', { account_id: 'act_1' }],
  ])('is unreadable for %s', (_name, payload) => {
    expect(metaInstagramAccountsFromPayload(payload)).toBeNull();
  });

  it('camel-cases the list, dropping a bad or repeated id', () => {
    const payload = {
      account_id: 'act_1',
      instagram_accounts: [{ id: '11', username: ' cncf ' }, { id: '11', username: 'again' }, { id: 'x', username: 'bad' }, { id: 12 }, null, { id: '13' }],
    };
    expect(metaInstagramAccountsFromPayload(payload)).toEqual({
      accountId: 'act_1',
      instagramAccounts: [
        { id: '11', username: 'cncf' },
        { id: '13', username: '' },
      ],
    });
    expect(metaInstagramAccountsFromPayload({ instagram_accounts: [] })).toEqual({ accountId: '', instagramAccounts: [] });
  });
});

describe('metaInstagramPickerReason', () => {
  it.each<[number, string]>([
    [403, META_INSTAGRAM_PICKER_REASONS.restricted],
    [503, META_INSTAGRAM_PICKER_REASONS.failed],
    [0, META_INSTAGRAM_PICKER_REASONS.failed],
  ])('says why for a %i', (status, reason) => {
    expect(metaInstagramPickerReason(status)).toBe(reason);
  });
});

describe('metaInstagramPickerView', () => {
  const loaded = (accounts: MetaInstagramPickerState['accounts']): MetaInstagramPickerState => ({ status: 'loaded', accounts, reason: null });
  const two = loaded([
    { id: '11', username: 'cncf' },
    { id: '12', username: '' },
  ]);

  it.each<[string, MetaInstagramPickerState, boolean, object]>([
    ['a read under way', { status: 'loading', accounts: [], reason: null }, false, { mode: 'loading', note: null }],
    ['a refused read', { status: 'unavailable', accounts: [], reason: 'why' }, false, { mode: 'text', note: 'why', canList: false }],
    ['an empty list', loaded([]), true, { mode: 'text', note: META_INSTAGRAM_PICKER_REASONS.empty, canList: false }],
    ['another id to type', two, true, { mode: 'text', note: META_INSTAGRAM_PICKER_REASONS.typing, canList: true }],
  ])('shows %s', (_name, state, typing, expected) => {
    expect(metaInstagramPickerView(state, '11', typing)).toMatchObject({ ...expected, choices: [] });
  });

  it.each<[string, string, string[]]>([
    ['a listed id', ' 11 ', []],
    ['no id', '', []],
    ['an id the list lacks, kept visible', '99', ['Account 99 (not listed)']],
  ])('lists the accounts for %s', (_name, held, extra) => {
    const view = metaInstagramPickerView(two, held, false);
    expect(view.mode).toBe('select');
    expect(view.choices.map((choice) => choice.label)).toEqual(['Choose an account', ...extra, '@cncf (11)', '12', 'Enter another account ID']);
  });
});
