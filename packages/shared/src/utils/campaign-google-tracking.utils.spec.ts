// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleTrackingDraftFromStored,
  googleTrackingFields,
  googleTrackingFromDraft,
  googleTrackingHeldMessage,
  googleTrackingInputError,
  googleTrackingRefusal,
  parseGoogleCustomParameters,
} from './campaign-google-tracking.utils';

const nine = Array.from({ length: 9 }, (_, i) => ({ key: `k${i}`, value: 'v' }));

describe('googleTrackingRefusal', () => {
  it.each([
    ['absent, flag off', undefined, false, null],
    ['null, flag off', null, false, null],
    ['an lpurl template', { trackingUrlTemplate: '{lpurl}?src={_src}&kw={keyword}' }, true, null],
    ['an https redirect template', { trackingUrlTemplate: 'https://t.example.com/r?url={escapedlpurl}' }, true, null],
    ['a suffix', { finalUrlSuffix: 'ref=lfx&utm_id={campaignid}' }, true, null],
    ['a custom parameter with ValueTrack', { urlCustomParameters: [{ key: 'kw', value: '{keyword}' }] }, true, null],
    ['eight parameters', { urlCustomParameters: nine.slice(0, 8) }, true, null],
    ['anything while the flag is off', { finalUrlSuffix: 'ref=lfx' }, false, 'not enabled on this deployment'],
    ['a non-object', 'x', true, 'must be an object'],
    ['a non-text template', { trackingUrlTemplate: 3 }, true, 'must be text'],
    ['a non-list of parameters', { urlCustomParameters: {} }, true, 'must be a list'],
    ['a template without lpurl', { trackingUrlTemplate: 'https://t.example.com/r' }, true, 'must contain {lpurl}'],
    ['a template on plain http', { trackingUrlTemplate: 'http://t.example.com/r?u={lpurl}' }, true, 'start with {lpurl} or https://'],
    ['a template with another tag first', { trackingUrlTemplate: '{keyword}{lpurl}' }, true, 'start with {lpurl} or https://'],
    ['a template with a space', { trackingUrlTemplate: '{lpurl}?a=b c' }, true, 'must not contain spaces'],
    ['a template too long', { trackingUrlTemplate: `{lpurl}?a=${'x'.repeat(2048)}` }, true, 'at most 2,048 characters'],
    ['a template setting utm_campaign', { trackingUrlTemplate: '{lpurl}?UTM_Campaign=x' }, true, 'must not set utm_campaign'],
    ['a template setting utm_source after &', { trackingUrlTemplate: '{lpurl}&utm_source=x' }, true, 'must not set utm_source'],
    ['a suffix with a leading ?', { finalUrlSuffix: '?a=b' }, true, 'no leading ? or &'],
    ['a suffix with a #', { finalUrlSuffix: 'a=b#c' }, true, 'no #'],
    ['a suffix pair without a value', { finalUrlSuffix: 'a=b&c' }, true, 'key=value pairs'],
    ['a suffix setting utm_term', { finalUrlSuffix: 'a=b&utm_term=x' }, true, 'must not set utm_term'],
    ['a suffix setting an encoded utm_source', { finalUrlSuffix: 'utm%5Fsource=other' }, true, 'must not set utm_source'],
    ['a template setting an encoded utm_medium', { trackingUrlTemplate: '{lpurl}?utm%5fmedium=x' }, true, 'must not set utm_medium'],
    ['a suffix key that is not valid encoding', { finalUrlSuffix: 'a%=b' }, true, 'malformed percent-escape'],
    ['a template key that is not valid encoding', { trackingUrlTemplate: '{lpurl}?a%zz=b' }, true, 'malformed percent-escape'],
    ['a template key that is a custom parameter', { trackingUrlTemplate: '{lpurl}?{_key}=value' }, true, '{tag} in a parameter name'],
    ['a template key built from a tag', { trackingUrlTemplate: 'https://t.example.com/r?utm_{_k}=x&u={lpurl}' }, true, '{tag} in a parameter name'],
    ['a suffix key that is a custom parameter', { finalUrlSuffix: '{_key}=value' }, true, '{tag} in a parameter name'],
    ['a template with {unescapedlpurl}', { trackingUrlTemplate: '{unescapedlpurl}?a=b' }, true, 'must not use {unescapedlpurl}'],
    [
      'a template value with {unescapedlpurl}',
      { trackingUrlTemplate: 'https://t.example.com/r?u={lpurl}&v={UnescapedLpurl}' },
      true,
      'must not use {unescapedlpurl}',
    ],
    [
      'a custom parameter value with {unescapedlpurl}',
      { urlCustomParameters: [{ key: 'u', value: '{unescapedlpurl}' }] },
      true,
      'must not use {unescapedlpurl}',
    ],
    ['an https template with a user and password', { trackingUrlTemplate: 'https://user:pw@t.example.com/r?u={lpurl}' }, true, 'user name or password'],
    ['an https template with @ after the host', { trackingUrlTemplate: 'https://t.example.com/r?u={lpurl}&by=a@b' }, true, null],
    ['an https template with no host before ?', { trackingUrlTemplate: 'https://?url={lpurl}' }, true, 'must name a redirect host'],
    ['an https template with no host before /', { trackingUrlTemplate: 'https:///r?url={lpurl}' }, true, 'must name a redirect host'],
    ['an https template with only a port', { trackingUrlTemplate: 'https://:443/r?url={lpurl}' }, true, 'must name a redirect host'],
    ['an https template whose host is a tag', { trackingUrlTemplate: 'https://{_host}/r?url={lpurl}' }, true, null],
    ['a suffix with {lpurl}', { finalUrlSuffix: 'u={lpurl}' }, true, 'must not use {lpurl}'],
    ['a suffix with {escapedlpurl}', { finalUrlSuffix: 'u={EscapedLpurl}' }, true, 'must not use {lpurl}'],
    ['a suffix with {lpurl+2}', { finalUrlSuffix: 'u={lpurl+2}' }, true, 'must not use {lpurl}'],
    ['a suffix with {ignore}', { finalUrlSuffix: 'a=b{ignore}' }, true, 'or {ignore}'],
    ['nine parameters', { urlCustomParameters: nine }, true, 'at most 8'],
    ['a key with an underscore', { urlCustomParameters: [{ key: 'my_key', value: 'v' }] }, true, 'letters or digits'],
    ['a key too long', { urlCustomParameters: [{ key: 'k'.repeat(17), value: 'v' }] }, true, 'letters or digits'],
    ['the reserved key', { urlCustomParameters: [{ key: 'UtmCampaign', value: 'v' }] }, true, 'is reserved'],
    [
      'a repeated key',
      {
        urlCustomParameters: [
          { key: 'a', value: '1' },
          { key: 'a', value: '2' },
        ],
      },
      true,
      'named twice',
    ],
    ['an empty value', { urlCustomParameters: [{ key: 'a', value: '' }] }, true, '1 to 200 bytes'],
    ['a value adding a key', { urlCustomParameters: [{ key: 'a', value: 'x&utm_source=y' }] }, true, 'no spaces, &, =, ? or #'],
    ['a value of 200 bytes', { urlCustomParameters: [{ key: 'a', value: 'v'.repeat(200) }] }, true, null],
    ['a value of 201 bytes', { urlCustomParameters: [{ key: 'a', value: 'v'.repeat(201) }] }, true, '1 to 200 bytes'],
    ['a value of 100 accented letters (200 bytes)', { urlCustomParameters: [{ key: 'a', value: 'é'.repeat(100) }] }, true, null],
    ['a value of 101 accented letters (202 bytes)', { urlCustomParameters: [{ key: 'a', value: 'é'.repeat(101) }] }, true, '1 to 200 bytes'],
  ])('%s', (_label, value, enabled, expected) => {
    const refusal = googleTrackingRefusal(value, enabled);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });
});

describe('the Implement tab inputs', () => {
  it('parses one key=value per line, keeping a line without = so it is named', () => {
    expect(parseGoogleCustomParameters(' src = kubecon \n\nbad\n')).toEqual([
      { key: 'src', value: 'kubecon' },
      { key: 'bad', value: '' },
    ]);
  });

  it('turns the inputs into the request field, and empty inputs into none', () => {
    const draft = { trackingUrlTemplate: ' {lpurl}?s={_src} ', finalUrlSuffix: '', customParameters: 'src=kubecon' };
    expect(googleTrackingFromDraft(draft)).toEqual({ trackingUrlTemplate: '{lpurl}?s={_src}', urlCustomParameters: [{ key: 'src', value: 'kubecon' }] });
    expect(googleTrackingFromDraft({ trackingUrlTemplate: ' ', finalUrlSuffix: '', customParameters: '\n' })).toBeNull();
    // Trimmed as campaign-service trims (Go): U+0085 is space, U+FEFF is not.
    expect(googleTrackingFromDraft({ trackingUrlTemplate: '', finalUrlSuffix: '\u0085ref=lfx\u0085', customParameters: '' })).toEqual({
      finalUrlSuffix: 'ref=lfx',
    });
    expect(googleTrackingFromDraft({ trackingUrlTemplate: '', finalUrlSuffix: '\ufeff', customParameters: '' })).toEqual({ finalUrlSuffix: '\ufeff' });
    expect(googleTrackingInputError({ ...draft, customParameters: 'bad' })).toContain('needs a value');
  });

  it('sends only the non-empty fields', () => {
    expect(googleTrackingFields({ trackingUrlTemplate: '', finalUrlSuffix: 'ref=lfx', urlCustomParameters: [] })).toEqual({ finalUrlSuffix: 'ref=lfx' });
    expect(googleTrackingFields(undefined)).toEqual({});
    expect(() => googleTrackingFields({ urlCustomParameters: [null] })).not.toThrow();
  });

  it('holds typed tracking the request cannot carry, and says why', () => {
    const typed = { trackingUrlTemplate: '', finalUrlSuffix: 'ref=lfx', customParameters: '' };
    expect(googleTrackingHeldMessage(typed, true, true)).toBeNull();
    expect(googleTrackingHeldMessage({ ...typed, finalUrlSuffix: '' }, false, false)).toBeNull();
    expect(googleTrackingHeldMessage(typed, false, false)).toContain('not available on this deployment');
    expect(googleTrackingHeldMessage(typed, null, false)).toContain('Could not confirm');
  });

  it('restores a stored draft, reading non-text fields as empty', () => {
    expect(googleTrackingDraftFromStored({ finalUrlSuffix: 'ref=lfx', customParameters: 3 })).toEqual({
      trackingUrlTemplate: '',
      finalUrlSuffix: 'ref=lfx',
      customParameters: '',
    });
    expect(googleTrackingDraftFromStored('x')).toBeNull();
  });
});
