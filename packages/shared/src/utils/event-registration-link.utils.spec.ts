// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { EVENT_SERVICE_LINK_CODE_HOST } from '../constants/event-service-registration.constants';

import {
  canonicalEventPageIdentity,
  extractEventSlugFromUrl,
  extractLinkCodeFromUrl,
  isCventHost,
  mergeRegistrationTracking,
  resolveRegisterTarget,
  toSafeHttpsUrl,
} from './event-registration-link.utils';

describe('toSafeHttpsUrl', () => {
  it('keeps https and prepends it to scheme-less hosts', () => {
    expect(toSafeHttpsUrl('https://a.example.org/x')?.href).toBe('https://a.example.org/x');
    expect(toSafeHttpsUrl('a.example.org/x')?.protocol).toBe('https:');
  });
  it('drops unsafe and non-https targets', () => {
    expect(toSafeHttpsUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeHttpsUrl('http://a.example.org')).toBeNull();
    expect(toSafeHttpsUrl('')).toBeNull();
    expect(toSafeHttpsUrl(null)).toBeNull();
  });
});

describe('extractEventSlugFromUrl', () => {
  it('uses the last path segment', () => {
    expect(extractEventSlugFromUrl('https://events.linuxfoundation.org/agntcon-mcpcon-na-2027/')).toBe('agntcon-mcpcon-na-2027');
  });
  it('returns null for no path or an invalid slug', () => {
    expect(extractEventSlugFromUrl('https://events.linuxfoundation.org/')).toBeNull();
    expect(extractEventSlugFromUrl('https://x.org/Some_Page.html')).toBeNull();
    expect(extractEventSlugFromUrl(null)).toBeNull();
  });
});

describe('canonicalEventPageIdentity and http event pages', () => {
  it('ignores scheme, case, query, fragment and trailing slash', () => {
    const ids = [
      'https://Events.Example.org/My-Event/',
      'https://events.example.org/my-event?utm_source=email',
      'http://events.example.org/my-event/#agenda',
    ].map(canonicalEventPageIdentity);
    expect(new Set(ids).size).toBe(1);
    expect(ids[0]).toBe('events.example.org/my-event');
  });
  it('keeps genuinely different pages apart', () => {
    expect(canonicalEventPageIdentity('https://events.example.org/my-event')).not.toBe(canonicalEventPageIdentity('https://other.example.net/my-event'));
    expect(canonicalEventPageIdentity('https://events.example.org/my-event')).not.toBe(canonicalEventPageIdentity('https://events.example.org/x/my-event'));
  });
  it('is null for an unusable url and reads the slug from an http event page', () => {
    expect(canonicalEventPageIdentity('javascript:alert(1)')).toBeNull();
    expect(canonicalEventPageIdentity(null)).toBeNull();
    expect(extractEventSlugFromUrl('http://events.example.org/my-event-2027/')).toBe('my-event-2027');
  });
});

describe('isCventHost', () => {
  it('matches cvent hosts and subdomains only', () => {
    expect(isCventHost('cvent.me')).toBe(true);
    expect(isCventHost('events.cvent.com')).toBe(true);
    expect(isCventHost('notcvent.com')).toBe(false);
    expect(isCventHost('lu.ma')).toBe(false);
  });
});

describe('mergeRegistrationTracking', () => {
  it('adds default utm tags and campaign', () => {
    const params = new URL(mergeRegistrationTracking('https://cvent.me/abc', '', 'my-event') as string).searchParams;
    expect(params.get('utm_source')).toBe('lfx-one');
    expect(params.get('utm_medium')).toBe('register');
    expect(params.get('utm_campaign')).toBe('my-event');
  });
  it('lets incoming utm replace the target without duplicate keys', () => {
    const out = new URL(mergeRegistrationTracking('https://cvent.me/abc?utm_source=old&keep=1', 'utm_source=x') as string);
    expect(out.searchParams.getAll('utm_source')).toEqual(['x']);
    expect(out.searchParams.get('keep')).toBe('1');
  });
  it('keeps ref and click ids, ignores unrelated incoming keys', () => {
    const out = new URL(mergeRegistrationTracking('https://cvent.me/abc', 'ref=friend&gclid=G1&fbclid=F1&other=z') as string);
    expect(out.searchParams.get('ref')).toBe('friend');
    expect(out.searchParams.get('gclid')).toBe('G1');
    expect(out.searchParams.get('fbclid')).toBe('F1');
    expect(out.searchParams.has('other')).toBe(false);
  });
  it('keeps one value per tracking key, the last valid one, when the incoming query repeats it', () => {
    const out = new URL(mergeRegistrationTracking('https://cvent.me/abc?utm_source=old', `utm_source=x&utm_source=y&ref=a&ref=${'z'.repeat(300)}`) as string);
    expect(out.searchParams.getAll('utm_source')).toEqual(['y']);
    expect(out.searchParams.getAll('ref')).toEqual(['a']);
  });
  it('keeps tracking only, with no defaults, when addDefaults is false', () => {
    const out = new URL(mergeRegistrationTracking('https://lu.ma/e', 'utm_source=x&ref=y', 'my-event', false) as string);
    expect(out.searchParams.get('utm_source')).toBe('x');
    expect(out.searchParams.get('ref')).toBe('y');
    expect(out.searchParams.has('utm_medium')).toBe(false);
    expect(out.searchParams.has('utm_campaign')).toBe(false);
  });
  it('drops over-long incoming values', () => {
    const out = new URL(mergeRegistrationTracking('https://cvent.me/abc', `utm_campaign=${'a'.repeat(300)}&ref=ok`) as string);
    expect(out.searchParams.has('utm_campaign')).toBe(false);
    expect(out.searchParams.get('ref')).toBe('ok');
  });
  it('collapses tracking keys repeated on the stored target to the last value when nothing incoming overrides them', () => {
    const out = new URL(mergeRegistrationTracking('https://cvent.me/abc?utm_source=a&utm_source=b&keep=1&keep=2&ref=r1&ref=r2') as string);
    expect(out.searchParams.getAll('utm_source')).toEqual(['b']);
    expect(out.searchParams.getAll('ref')).toEqual(['r2']);
    expect(out.searchParams.getAll('keep')).toEqual(['1', '2']);
  });
  it('returns null for an unsafe target', () => {
    expect(mergeRegistrationTracking('javascript:alert(1)', '')).toBeNull();
    expect(mergeRegistrationTracking('http://cvent.me/abc', '')).toBeNull();
  });
});

describe('resolveRegisterTarget', () => {
  it('routes native and mixed in-app', () => {
    expect(resolveRegisterTarget({ mode: 'native', url: '/events/e/register' }, 'https://cvent.me/x')).toEqual({ href: '/events/e/register', internal: true });
    expect(resolveRegisterTarget({ mode: 'mixed', url: '/events/e/register' }, null)?.internal).toBe(true);
  });
  it('uses the resolved url for cvent', () => {
    expect(resolveRegisterTarget({ mode: 'cvent', url: 'https://cvent.me/x?utm_source=lfx-one' }, 'https://cvent.me/x')).toEqual({
      href: 'https://cvent.me/x?utm_source=lfx-one',
      internal: false,
    });
  });
  it('gives no target for other or none, and falls back to the legacy url when registration is absent', () => {
    expect(resolveRegisterTarget({ mode: 'other', url: 'https://lu.ma/e' }, null)).toBeNull();
    expect(resolveRegisterTarget({ mode: 'none', url: null }, null)).toBeNull();
    expect(resolveRegisterTarget(undefined, 'https://cvent.me/x')).toEqual({ href: 'https://cvent.me/x', internal: false });
    expect(resolveRegisterTarget(undefined, null)).toBeNull();
  });
  it('rejects an in-app target that is not an events path', () => {
    expect(resolveRegisterTarget({ mode: 'native', url: 'https://evil.example/x' }, null)).toBeNull();
  });
});

describe('extractLinkCodeFromUrl', () => {
  const base = `https://${EVENT_SERVICE_LINK_CODE_HOST}`;

  it('reads the code after /d/, ignoring the rest of the path, the query and the host case', () => {
    expect(extractLinkCodeFromUrl(`${base}/d/5czt8h`)).toBe('5czt8h');
    expect(extractLinkCodeFromUrl(`${base}/d/5czt8h/4W?utm_source=x`)).toBe('5czt8h');
    expect(extractLinkCodeFromUrl(`https://${EVENT_SERVICE_LINK_CODE_HOST.toUpperCase()}/d/5czt8h`)).toBe('5czt8h');
  });

  it('is null for another host, another path shape, a malformed code, or no value', () => {
    expect(extractLinkCodeFromUrl('https://other.example/d/5czt8h')).toBeNull();
    expect(extractLinkCodeFromUrl(`${base}/e/5czt8h`)).toBeNull();
    expect(extractLinkCodeFromUrl(`${base}/d/`)).toBeNull();
    expect(extractLinkCodeFromUrl(`${base}/d/not-a-code`)).toBeNull();
    expect(extractLinkCodeFromUrl(`${base}/d/${'a'.repeat(33)}`)).toBeNull();
    expect(extractLinkCodeFromUrl(null)).toBeNull();
    expect(extractLinkCodeFromUrl('')).toBeNull();
  });
});
