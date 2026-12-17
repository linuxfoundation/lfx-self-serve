// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { goQueryEscape, hubSpotTokenQueryValue, redditUtmParams, redditUtmUrl } from './campaign-reddit-utm.utils';

/** The query campaign-service appends for event slug `k`, event name `KubeCon`, variant 1 (keys sorted). */
const K = 'utm_campaign=k&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon';

describe('redditUtmParams', () => {
  it.each<[string, { eventName: string; eventSlug: string; hsToken: string }, number, Record<string, string>]>([
    [
      'the slug, without a token',
      { eventName: 'KubeCon EU 2027', eventSlug: 'kubecon-eu-2027', hsToken: '' },
      0,
      { utm_source: 'reddit', utm_medium: 'paid-social', utm_campaign: 'kubecon-eu-2027', utm_term: 'kubecon-eu-2027', utm_content: 'variant-1' },
    ],
    [
      'the token over the slug, and the variant number',
      { eventName: 'KubeCon', eventSlug: 'k', hsToken: 'hs1' },
      2,
      { utm_source: 'reddit', utm_medium: 'paid-social', utm_campaign: 'hs1', utm_term: 'kubecon', utm_content: 'variant-3' },
    ],
    [
      'the name words joined by -, with no slug; runs of space count once',
      { eventName: '  KubeCon   EU\t2027 ', eventSlug: '', hsToken: '' },
      0,
      { utm_source: 'reddit', utm_medium: 'paid-social', utm_campaign: 'kubecon-eu-2027', utm_term: 'kubecon-eu-2027', utm_content: 'variant-1' },
    ],
    [
      'Go lower-casing: İ is i and a final Σ is σ',
      { eventName: 'İstanbul ΣUMMIT', eventSlug: '', hsToken: '' },
      0,
      { utm_source: 'reddit', utm_medium: 'paid-social', utm_campaign: 'istanbul-σummit', utm_term: 'istanbul-σummit', utm_content: 'variant-1' },
    ],
  ])('%s', (_label, input, index, expected) => {
    expect(redditUtmParams(input, index)).toEqual(expected);
  });
});

describe('goQueryEscape and hubSpotTokenQueryValue', () => {
  it.each<[string, string]>([
    ['a b', 'a+b'],
    ["!*'()~-_.", '%21%2A%27%28%29~-_.'],
    ['ü/&=', '%C3%BC%2F%26%3D'],
  ])('QueryEscape(%j) is %j', (text, expected) => {
    expect(goQueryEscape(text)).toBe(expected);
  });

  it.each<[string, string]>([
    ['52245355-Open%20Source%20Summit', '52245355-Open%20Source%20Summit'],
    [' a b&c#d=e ', 'a%20b%26c%23d%3De'],
    ['bare % and %4', 'bare%20%25%20and%20%254'],
    ['a+b~', 'a+b~'],
    ['   ', ''],
  ])('HSTokenQueryValue(%j) is %j', (token, expected) => {
    expect(hubSpotTokenQueryValue(token)).toBe(expected);
  });
});

/** Every expected URL below is campaign-service's own output for the same input (Go 1.26 `net/url`). */
describe('redditUtmUrl', () => {
  const params = (eventName: string, eventSlug: string, hsToken: string, index = 0): Record<string, string> =>
    redditUtmParams({ eventName, eventSlug, hsToken }, index);

  it.each<[string, string, Record<string, string>, string, string]>([
    [
      'no path: no / is added',
      'https://events.example.com',
      params('KubeCon EU 2027', 'kubecon-eu-2027', ''),
      '',
      'https://events.example.com?utm_campaign=kubecon-eu-2027&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
    ],
    [
      'a bare / is dropped',
      'https://events.example.com/',
      params('KubeCon EU 2027', 'kubecon-eu-2027', '', 1),
      '',
      'https://events.example.com?utm_campaign=kubecon-eu-2027&utm_content=variant-2&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
    ],
    [
      'padding trimmed, one trailing / dropped, the host case kept',
      '  https://Events.Example.com/register/  ',
      params('KubeCon EU 2027', 'kubecon-eu-2027', ''),
      '',
      'https://Events.Example.com/register?utm_campaign=kubecon-eu-2027&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-eu-2027',
    ],
    [
      'the query kept, a utm_ key overwritten, keys sorted, + read as a space',
      'https://events.example.com/reg?ref=home&utm_source=old&b=a+b',
      params('KubeCon', 'k', '', 2),
      '',
      'https://events.example.com/reg?b=a+b&ref=home&utm_campaign=k&utm_content=variant-3&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon',
    ],
    ['the fragment stays last', 'https://events.example.com/reg/#tickets', params('KubeCon', 'k', ''), '', `https://events.example.com/reg?${K}#tickets`],
    [
      'a / in the query is not the path',
      'https://events.example.com/reg?next=/#t',
      params('KubeCon', 'k', ''),
      '',
      `https://events.example.com/reg?next=%2F&${K}#t`,
    ],
    [
      'an encoded token is sent as it is; its raw bytes are escaped once',
      'https://events.example.com/reg',
      params('Open Source Summit', 'oss', '52245355-Open%20Source%20Summit Europe & 2027'),
      '52245355-Open%20Source%20Summit Europe & 2027',
      'https://events.example.com/reg?utm_campaign=52245355-Open%20Source%20Summit%20Europe%20%26%202027&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=open-source-summit',
    ],
    [
      'an encoded / in the path is kept',
      'https://events.example.com/a%2F/',
      params('X', 'x', ''),
      '',
      'https://events.example.com/a%2F?utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x',
    ],
    [
      'a raw space and non-ASCII in the path are escaped',
      'https://events.example.com/a b/ü',
      params('Ünïcode Summit', '', ''),
      '',
      'https://events.example.com/a%20b/%C3%BC?utm_campaign=%C3%BCn%C3%AFcode-summit&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=%C3%BCn%C3%AFcode-summit',
    ],
    [
      'a space in the fragment is escaped',
      'https://events.example.com/reg#a b',
      params('X', 'x', ''),
      '',
      'https://events.example.com/reg?utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x#a%20b',
    ],
    [
      'pairs Go cannot read are dropped (bad escape, ;); a key-less pair is kept',
      'https://events.example.com/reg?a=%zz&b=2;c=3&d=4&=e&f',
      params('X', 'x', ''),
      '',
      'https://events.example.com/reg?=e&d=4&f=&utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x',
    ],
    [
      'the scheme lower-cased, an empty ? dropped',
      'HTTPS://events.example.com?',
      params('X', 'x', ''),
      '',
      'https://events.example.com?utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x',
    ],
    [
      'a URL Go cannot parse (bad port) gets the parameters appended',
      'https://events.example.com:abc/reg',
      params('X', 'x', ''),
      '',
      'https://events.example.com:abc/reg?utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x',
    ],
    [
      'appended with & when the unparseable URL has a query (bad path escape)',
      'https://events.example.com/%zz?a=1',
      params('X', 'x', ''),
      '',
      'https://events.example.com/%zz?a=1&utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x',
    ],
    [
      'an opaque URL is kept as it is',
      'mailto:events@example.com',
      params('X', 'x', ''),
      '',
      'mailto:events@example.com?utm_campaign=x&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=x',
    ],
  ])('%s', (_label, base, utmParams, hsToken, expected) => {
    expect(redditUtmUrl(base, utmParams, hsToken)).toBe(expected);
  });
});
