// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaPartnerRefusal } from './campaign-meta-partner.utils';

describe('metaPartnerRefusal (#7985)', () => {
  it.each<[string, Record<string, unknown>]>([
    ['no partner', { boostPost: '11_22' }],
    ['a Page alone', { partnerPageId: ' 111 ' }],
    ['an Instagram account alone', { partnerInstagramUserId: '222', instagramUserId: '333' }],
    ['both', { partnerPageId: '111', partnerInstagramUserId: '222' }],
    ['blank ones beside a promoted post', { partnerPageId: ' ', partnerInstagramUserId: null, boostPost: '11_22' }],
  ])('takes %s', (_name, meta) => {
    expect(metaPartnerRefusal(meta)).toBeNull();
  });

  it.each<[string, Record<string, unknown>, string, string]>([
    ['a Page that is not text', { partnerPageId: 111 }, 'partnerPageId', 'must be text'],
    ['a Page link', { partnerPageId: 'https://facebook.example/acme' }, 'partnerPageId', 'a number of up to 20 digits'],
    ['an Instagram name', { partnerInstagramUserId: '@acme' }, 'partnerInstagramUserId', 'a number of up to 20 digits'],
    ['an id of 21 digits', { partnerPageId: '1'.repeat(21) }, 'partnerPageId', 'a number of up to 20 digits'],
    ['the own Instagram account', { partnerInstagramUserId: '333', instagramUserId: ' 333 ' }, 'partnerInstagramUserId', "can't be the campaign's own"],
    ['a promoted post', { partnerPageId: '111', boostPost: '11_22' }, 'partnerPageId', "can't name a partner"],
    ['a promoted Instagram post', { partnerPageId: '111', boostInstagramMedia: '33' }, 'partnerPageId', "Instagram post can't name a partner"],
  ])('refuses %s', (_name, meta, key, message) => {
    const refusal = metaPartnerRefusal(meta);
    expect(refusal?.field).toBe(`metaConfig.${key}`);
    expect(refusal?.message).toContain(message);
  });
});
