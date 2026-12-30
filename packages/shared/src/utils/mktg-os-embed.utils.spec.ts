// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  MKTG_OS_EMBED_DENIAL_REASONS,
  MKTG_OS_EMBED_DENIAL_SCREENS,
  MKTG_OS_EMBED_RATE_LIMIT_WINDOW_MS,
  MKTG_OS_EMBED_RATE_LIMIT_MAX,
  MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS,
} from '../constants/mktg-os-embed.constants';
import type { MktgOsEmbedAccessResponse } from '../interfaces/mktg-os-embed.interface';
import {
  hasOwnMktgOsEmbedInstance,
  isMktgOsEmbedDenialReason,
  isMktgOsEmbedFinalDenialReason,
  isMktgOsEmbedPath,
  isMktgOsEmbedTransientTicketFailure,
  mktgOsEmbedBasePath,
  mktgOsEmbedDenialScreenKey,
  mktgOsEmbedPageIcon,
  mktgOsEmbedRematchPath,
  mktgOsEmbedTicketFailureScreen,
  normalizeMktgOsEmbedFramePath,
  normalizeMktgOsEmbedLegacySub,
  normalizeMktgOsEmbedUsername,
  parseMktgOsEmbedFrameMessage,
  parseMktgOsEmbedInstances,
  parseMktgOsEmbedMembershipStatus,
  parseMktgOsEmbedNav,
  resolveMktgOsEmbedOrigin,
  toMktgOsEmbedFramePath,
  toMktgOsEmbedHostUrl,
  truncateMktgOsEmbedName,
} from './mktg-os-embed.utils';

/**
 * The contract between LFX One and the embedded Marketing OS app. Every value here crosses an
 * origin boundary or comes back out of browser storage, so these specs pin what is refused as much
 * as what is read.
 */
describe('ticket-request throttle constant (L-a / L-c / H9)', () => {
  it('spaces browser ticket requests by 3,000 ms, matching the 20/min server ticket budget', () => {
    expect(MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS).toBe(3_000);
    expect(MKTG_OS_EMBED_RATE_LIMIT_WINDOW_MS / MKTG_OS_EMBED_TICKET_REQUEST_MIN_INTERVAL_MS).toBe(MKTG_OS_EMBED_RATE_LIMIT_MAX);
  });
});

describe('isMktgOsEmbedPath', () => {
  it('accepts a rooted path', () => {
    expect(isMktgOsEmbedPath('/group/abc?x=1#top')).toBe(true);
  });

  it('refuses anything that could leave the embedded app', () => {
    for (const path of ['//evil.example/x', 'https://evil.example', 'group/abc', '/a\\b', '', 7, null]) {
      expect(isMktgOsEmbedPath(path)).toBe(false);
    }
  });
});

describe('parseMktgOsEmbedFrameMessage', () => {
  const source = 'openbot-embed';

  it('reads a location message and ignores unknown additive keys', () => {
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'location', path: '/files', futureFlag: true })).toEqual({ type: 'location', path: '/files' });
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'location' })).toBeNull();
  });

  it('reads a ticket request and carries nothing else from it', () => {
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'ticket-request', ticket: 'x', path: '/files' })).toEqual({ type: 'ticket-request' });
  });

  it.each(MKTG_OS_EMBED_DENIAL_REASONS)('reads a ticket-denied message with the reason %s', (reason) => {
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'ticket-denied', reason, ticket: 'x' })).toEqual({ type: 'ticket-denied', reason });
  });

  it.each([
    ['no reason', undefined],
    ['an unknown reason', 'because'],
    ['a reason in another case', 'NOT-A-MEMBER'],
    ['a reason that is not text', 42],
  ])('reads a ticket-denied message with %s as one with no reason', (_what, reason) => {
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'ticket-denied', reason })).toEqual({ type: 'ticket-denied', reason: null });
  });

  it('refuses a message from another source, of an unknown type, or with a path outside the app', () => {
    expect(parseMktgOsEmbedFrameMessage({ source: 'someone-else', type: 'location', path: '/files' })).toBeNull();
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'navigate', path: '/files' })).toBeNull();
    expect(parseMktgOsEmbedFrameMessage({ source, type: 'location', path: '//evil.example' })).toBeNull();
    expect(parseMktgOsEmbedFrameMessage('location')).toBeNull();
    expect(parseMktgOsEmbedFrameMessage(null)).toBeNull();
  });

  it('keeps the well-formed entries of a nav message and drops the rest', () => {
    const message = parseMktgOsEmbedFrameMessage({
      source,
      type: 'nav',
      items: [
        { kind: 'page', label: 'Home', path: '/' },
        { kind: 'page', label: 'Elsewhere', path: 'https://evil.example' },
        { kind: 'script', label: 'Nope', path: '/x' },
        {
          kind: 'group',
          label: 'Bots',
          collapsed: false,
          items: [
            { kind: 'bot', label: 'Rory', path: '/group/1', badge: 3 },
            { kind: 'bot', label: 'No path' },
          ],
        },
      ],
    });

    expect(message).toEqual({
      type: 'nav',
      items: [
        { kind: 'page', label: 'Home', path: '/' },
        { kind: 'group', label: 'Bots', collapsed: false, items: [{ kind: 'bot', label: 'Rory', path: '/group/1', badge: 3 }] },
      ],
    });
  });
});

describe('parseMktgOsEmbedNav', () => {
  it('keeps a badge only when it is a positive number', () => {
    const [zero, text, two] = parseMktgOsEmbedNav([
      { kind: 'bot', label: 'A', path: '/a', badge: 0 },
      { kind: 'bot', label: 'B', path: '/b', badge: '9' },
      { kind: 'bot', label: 'C', path: '/c', badge: 2 },
    ]);

    expect(zero).toEqual({ kind: 'bot', label: 'A', path: '/a' });
    expect(text).toEqual({ kind: 'bot', label: 'B', path: '/b' });
    expect(two).toEqual({ kind: 'bot', label: 'C', path: '/c', badge: 2 });
  });

  it('keeps the mark on sub-pages only when the app asks for it with a true flag, and never for its home', () => {
    const [asked, text, absent, home] = parseMktgOsEmbedNav([
      { kind: 'page', label: 'A', path: '/a', matchSubpaths: true },
      { kind: 'page', label: 'B', path: '/b', matchSubpaths: 'yes' },
      { kind: 'bot', label: 'C', path: '/c' },
      { kind: 'page', label: 'Home', path: '/', matchSubpaths: true },
    ]);

    expect(asked).toEqual({ kind: 'page', label: 'A', path: '/a', matchSubpaths: true });
    expect(text).toEqual({ kind: 'page', label: 'B', path: '/b' });
    expect(absent).toEqual({ kind: 'bot', label: 'C', path: '/c' });
    expect(home).toEqual({ kind: 'page', label: 'Home', path: '/' });
  });

  it('drops navigation links whose path carries a query string or fragment', () => {
    expect(
      parseMktgOsEmbedNav([
        { kind: 'page', label: 'Plain', path: '/files' },
        { kind: 'page', label: 'Query', path: '/files?tab=all' },
        { kind: 'page', label: 'Hash', path: '/files#top' },
      ])
    ).toEqual([{ kind: 'page', label: 'Plain', path: '/files' }]);
  });

  it('reads anything that is not a list as no navigation', () => {
    expect(parseMktgOsEmbedNav({ kind: 'page' })).toEqual([]);
    expect(parseMktgOsEmbedNav(undefined)).toEqual([]);
  });
});

describe('address mirroring', () => {
  it('finds the Marketing OS base under either lens', () => {
    expect(mktgOsEmbedBasePath('/project/mktg-os-agents/files?project=x')).toBe('/project/mktg-os-agents');
    expect(mktgOsEmbedBasePath('/foundation/mktg-os-agents')).toBe('/foundation/mktg-os-agents');
    expect(mktgOsEmbedBasePath('/project/votes')).toBeNull();
  });

  it("leaves LFX One's own parameters out of the embedded address", () => {
    expect(toMktgOsEmbedFramePath('/project/mktg-os-agents/conversations?project=x&bot=rory')).toBe('/conversations?bot=rory');
    expect(toMktgOsEmbedFramePath('/project/mktg-os-agents?project=x')).toBe('/');
    expect(normalizeMktgOsEmbedFramePath('/group/1?project=x&nav=host#latest')).toBe('/group/1#latest');
  });

  it("keeps LFX One's own parameters when the embedded app moves", () => {
    expect(toMktgOsEmbedHostUrl('/project/mktg-os-agents', '/conversations?bot=rory', '/project/mktg-os-agents?project=x')).toBe(
      '/project/mktg-os-agents/conversations?project=x&bot=rory'
    );
    expect(toMktgOsEmbedHostUrl('/project/mktg-os-agents', '/', '/project/mktg-os-agents/files?project=x')).toBe('/project/mktg-os-agents?project=x');
  });

  it('never lets the embedded app set the selected project', () => {
    expect(toMktgOsEmbedHostUrl('/project/mktg-os-agents', '/files?project=other', '/project/mktg-os-agents?project=x')).toBe(
      '/project/mktg-os-agents/files?project=x'
    );
  });

  it('round-trips an address through both directions', () => {
    const host = '/project/mktg-os-agents/group/42?project=x&tab=files';
    const frame = toMktgOsEmbedFramePath(host);
    expect(toMktgOsEmbedHostUrl('/project/mktg-os-agents', frame, host)).toBe(host);
  });
});

describe('project instances', () => {
  it('reads slugs to origins and lower-cases the slug', () => {
    expect(parseMktgOsEmbedInstances('{"AAIF":"https://aaif.marketing.example.org/"}')).toEqual({ aaif: 'https://aaif.marketing.example.org' });
  });

  it('refuses credentials and non-origin addresses', () => {
    for (const address of [
      'https://user@tenant.example.org',
      'https://tenant.example.org/path',
      'https://tenant.example.org?query=1',
      'https://tenant.example.org/#fragment',
    ]) {
      expect(parseMktgOsEmbedInstances(JSON.stringify({ tlf: address }))).toEqual({});
    }
  });
  it('drops an entry that is not an http(s) address', () => {
    expect(parseMktgOsEmbedInstances('{"a":"javascript:alert(1)","b":"not a url","c":7,"d":"http://localhost:9302"}')).toEqual({ d: 'http://localhost:9302' });
  });

  it('rejects remote HTTP outside loopback in every environment', () => {
    const previousEnv = process.env['NODE_ENV'];
    try {
      const raw = JSON.stringify({
        remote: 'http://aaif.marketing.example.org',
        secure: 'https://tlf.marketing.example.org',
        local: 'http://localhost:9302',
        sublocal: 'http://aaif.localhost:9302',
        ipv4: 'http://127.0.0.1:9302',
        ipv6: 'http://[::1]:9302',
        lookalikesuffix: 'http://notlocalhost',
        lookalikeprefix: 'http://localhost.example.org',
        lookalikedomain: 'http://notlocalhost.example.org',
        lookalikeip: 'http://127.0.0.1.example.org',
        lookalikeipv6: 'http://[::2]:9302',
      });
      const restrictedExpected = {
        secure: 'https://tlf.marketing.example.org',
        local: 'http://localhost:9302',
        sublocal: 'http://aaif.localhost:9302',
        ipv4: 'http://127.0.0.1:9302',
        ipv6: 'http://[::1]:9302',
      };

      for (const restrictedEnv of [undefined, 'development', 'test', 'production', 'Production', 'prod', 'staging']) {
        if (restrictedEnv === undefined) {
          delete process.env['NODE_ENV'];
        } else {
          process.env['NODE_ENV'] = restrictedEnv;
        }
        expect(parseMktgOsEmbedInstances(raw)).toEqual(restrictedExpected);
        expect(resolveMktgOsEmbedOrigin({ remote: 'http://aaif.marketing.example.org' }, 'remote')).toBe('');
        expect(resolveMktgOsEmbedOrigin({ local: 'http://127.0.0.1:9302' }, 'local')).toBe('http://127.0.0.1:9302');
        expect(resolveMktgOsEmbedOrigin({ secure: 'https://tlf.marketing.example.org' }, 'secure')).toBe('https://tlf.marketing.example.org');
      }
    } finally {
      if (previousEnv === undefined) {
        delete process.env['NODE_ENV'];
      } else {
        process.env['NODE_ENV'] = previousEnv;
      }
    }
  });

  it('reads malformed text as no instances', () => {
    for (const raw of [undefined, '', 'not json', '[]', '"x"', 'null']) {
      expect(parseMktgOsEmbedInstances(raw)).toEqual({});
    }
  });

  it('sends a project to its own instance, and a project without one nowhere', () => {
    const instances = { aaif: 'https://aaif.marketing.example.org', tlf: 'https://lf.marketing.example.org' };
    expect(resolveMktgOsEmbedOrigin(instances, 'AAIF')).toBe('https://aaif.marketing.example.org');
    expect(resolveMktgOsEmbedOrigin(instances, 'tlf')).toBe('https://lf.marketing.example.org');
    // No fallback: another project is never framed from somebody else's instance.
    expect(resolveMktgOsEmbedOrigin(instances, 'cncf')).toBe('');
    expect(resolveMktgOsEmbedOrigin(instances, undefined)).toBe('');
    expect(resolveMktgOsEmbedOrigin({}, 'aaif')).toBe('');
  });

  it('rejects ambiguous slug or origin mappings', () => {
    expect(parseMktgOsEmbedInstances('{"TLF":"https://a.example.org","tlf":"https://b.example.org"}')).toEqual({});
    expect(parseMktgOsEmbedInstances('{"tlf":"https://a.example.org","pytorch":"https://A.example.org:443/"}')).toEqual({});
  });

  it('never mistakes something every object inherits for a configured instance', () => {
    const instances = parseMktgOsEmbedInstances('{"aaif":"https://aaif.marketing.example.org","__proto__":"https://evil.example.org"}');
    for (const slug of ['constructor', 'toString', 'hasOwnProperty', '__proto__x']) {
      expect(hasOwnMktgOsEmbedInstance(instances, slug)).toBe(false);
      expect(resolveMktgOsEmbedOrigin(instances, slug)).toBe('');
    }
    expect(hasOwnMktgOsEmbedInstance(instances, '__proto__')).toBe(false);
    expect(resolveMktgOsEmbedOrigin(instances, 'cncf')).toBe('');
    expect(hasOwnMktgOsEmbedInstance(instances, 'AAIF')).toBe(true);
  });
});

describe('mktgOsEmbedRematchPath', () => {
  it.each([
    ['the framed page for a project with no instance', '/project/mktg-os-agents/files?project=cncf', true, false, '/project/mktg-os-agents'],
    ['the built-in kit for a project that has an instance', '/project/mktg-os-agents?project=aaif', false, true, '/project/mktg-os-agents'],
    ['the same under the foundation lens', '/foundation/mktg-os-agents/requests?project=tlf', false, true, '/foundation/mktg-os-agents'],
  ])('re-opens Marketing OS from %s', (_what, url, framed, hasInstance, expected) => {
    expect(mktgOsEmbedRematchPath(url, framed, hasInstance)).toBe(expected);
  });

  it.each([
    ['the framed page for a project with an instance', '/project/mktg-os-agents/files?project=aaif', true, true],
    ['the built-in kit for a project with none', '/project/mktg-os-agents?project=cncf', false, false],
    ['another page of LFX One, whatever the project', '/project/meetings?project=aaif', false, true],
    ['an address that only starts like Marketing OS', '/project/mktg-os-agents-old?project=aaif', false, true],
    ['an address outside the lenses', '/mktg-os-agents?project=aaif', false, true],
  ])('leaves %s alone', (_what, url, framed, hasInstance) => {
    expect(mktgOsEmbedRematchPath(url, framed, hasInstance)).toBeNull();
  });
});

describe('mktgOsEmbedPageIcon', () => {
  it.each([
    ['a listed page', '/files', 'fa-light fa-folder-open'],
    ['Inbox (/approvals)', '/approvals', 'fa-light fa-inbox'],
    ['Inbox (/inbox)', '/inbox', 'fa-light fa-inbox'],
    ['the home page', '/', 'fa-light fa-house'],
    ['Browse spaces, over the shorter /spaces', '/spaces/browse', 'fa-light fa-compass'],
    ['a Space page', '/spaces/general', 'fa-light fa-hashtag'],
    ['a legacy group Space link', '/group/brand-1', 'fa-light fa-hashtag'],
    ['Websites (unified site workspace)', '/sites', 'fa-light fa-globe'],
    ['a page below Websites', '/sites/pytorch/pages/42', 'fa-light fa-globe'],
    ['Website Studio', '/website-studio', 'fa-light fa-pen-ruler'],
    ['a page below a listed one', '/website-studio/wpconn_1/pages/42', 'fa-light fa-pen-ruler'],
    ['Site Looper', '/site-growth', 'fa-light fa-chart-line-up'],
    ['Manage Sites, over the shorter /admin', '/admin/sites', 'fa-light fa-sliders'],
    ['a page below Manage Sites', '/admin/sites/wpconn_1', 'fa-light fa-sliders'],
    ['an admin page that is not Manage Sites', '/admin/site-settings', 'fa-light fa-shield-halved'],
    ['a page two levels below a listed one', '/admin/plugins/firecrawl', 'fa-light fa-shield-halved'],
    ['the nearest listed page, not a shorter one', '/channel/new', 'fa-light fa-plus'],
    ['a page nothing lists', '/somewhere/else', 'fa-light fa-file'],
    ['a page that only starts like a listed one', '/filesystem', 'fa-light fa-file'],
  ])('gives %s its icon', (_what, path, icon) => {
    expect(mktgOsEmbedPageIcon(path)).toBe(icon);
  });
});

describe('normalizeMktgOsEmbedUsername', () => {
  it.each([
    ['jdoe', 'jdoe'],
    ['  JDoe  ', 'jdoe'],
    ['j.doe_2-x', 'j.doe_2-x'],
    ['0jane', '0jane'],
    ['\tROOT-Admin\n', 'root-admin'],
    ['a'.repeat(255), 'a'.repeat(255)],
  ])('signs %j as %j', (value, expected) => {
    expect(normalizeMktgOsEmbedUsername(value)).toBe(expected);
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['not text', 42],
    ['empty text', ''],
    ['only spaces', '   '],
    ['a leading dot', '.jdoe'],
    ['a leading dash', '-jdoe'],
    ['an Auth0 subject', 'auth0|jdoe'],
    ['an email', 'jdoe@example.org'],
    ['a space inside', 'j doe'],
    ['a colon, which would split a cache key', 'j:doe'],
    ['a letter outside ASCII', 'jöe'],
    // Each of these would become an ASCII username if it were trimmed or lower-cased first (the reviewer's R4).
    ['the Kelvin sign, which lower-cases to k', '\u212Aelvin'],
    ['a capital I with a dot, which lower-cases to i and a combining dot', 'j\u0130m'],
    ['a trailing byte-order mark', 'root-admin\uFEFF'],
    ['a leading no-break space', '\u00A0root-admin'],
    ['a trailing ideographic space', 'root-admin\u3000'],
    ['a line separator', 'root-admin\u2028'],
    ['too long', 'a'.repeat(256)],
  ])('refuses %s', (_what, value) => {
    expect(normalizeMktgOsEmbedUsername(value)).toBeNull();
  });
});

describe('normalizeMktgOsEmbedLegacySub', () => {
  it('keeps the old key exactly as given, never trimmed or re-cased', () => {
    expect(normalizeMktgOsEmbedLegacySub('auth0|Jane')).toBe('auth0|Jane');
    expect(normalizeMktgOsEmbedLegacySub(' auth0|jane ')).toBe(' auth0|jane ');
    expect(normalizeMktgOsEmbedLegacySub('a'.repeat(255))).toBe('a'.repeat(255));
  });

  it.each([
    ['nothing', undefined],
    ['not text', 7],
    ['empty text', ''],
    ['only spaces', '  '],
    ['too long', 'a'.repeat(256)],
  ])('refuses %s', (_what, value) => {
    expect(normalizeMktgOsEmbedLegacySub(value)).toBeNull();
  });
});

describe('parseMktgOsEmbedMembershipStatus', () => {
  it.each(['active', 'none', 'removed'])('reads %s and ignores unknown additive keys', (status) => {
    expect(parseMktgOsEmbedMembershipStatus(JSON.stringify({ status }))).toBe(status);
    expect(parseMktgOsEmbedMembershipStatus(JSON.stringify({ status, futureField: true }))).toBe(status);
  });

  it.each([
    ['text that is not JSON', 'ok'],
    ['an empty body', ''],
    ['an unknown status', '{"status":"admin"}'],
    ['a status in another case', '{"status":"Active"}'],
    ['a status that is not text', '{"status":true}'],
    ['no status', '{}'],
    ['an unknown field without status', '{"role":"admin"}'],
    ['an array', '["active"]'],
    ['a bare string', '"active"'],
    ['null', 'null'],
  ])('refuses %s', (_what, body) => {
    expect(parseMktgOsEmbedMembershipStatus(body)).toBeNull();
  });
});

describe('truncateMktgOsEmbedName', () => {
  it.each([
    ['a name under the cap, trimmed', '  Jane Doe ', 10, 'Jane Doe'],
    ['a name exactly at the cap', 'x'.repeat(255), 255, 'x'.repeat(255)],
    ['a name over the cap, cut to it', 'x'.repeat(300), 255, 'x'.repeat(255)],
    ['a cut that ends in a space, trimmed again', 'abc defgh', 4, 'abc'],
    ['a cut through a character that takes two units, dropping its half', `abc\u{1F600}def`, 4, 'abc'],
    ['a two-unit character that fits whole', `abc\u{1F600}def`, 5, `abc\u{1F600}`],
  ])('keeps %s', (_what, value, max, expected) => {
    const cut = truncateMktgOsEmbedName(value, max);
    expect(cut).toBe(expected);
    expect(cut.length).toBeLessThanOrEqual(max);
  });

  it.each([undefined, null, 42, {}])('gives no name for %j', (value) => {
    expect(truncateMktgOsEmbedName(value, 255)).toBe('');
  });
});

describe('refusal screens', () => {
  it('knows exactly the refusal codes an instance gives a session', () => {
    expect(MKTG_OS_EMBED_DENIAL_REASONS.every(isMktgOsEmbedDenialReason)).toBe(true);
    expect(isMktgOsEmbedDenialReason('admin')).toBe(false);
    expect(isMktgOsEmbedDenialReason(undefined)).toBe(false);
  });

  it.each([
    ['not-a-member', 'not-a-member'],
    ['removed', 'removed'],
    ['no-role', 'no-role'],
    ['identity-conflict', 'identity-conflict'],
    ['unavailable', 'unavailable'],
    ['origin-refused', 'sign-in-failed'],
    ['ticket-refused', 'sign-in-failed'],
    ['ticket-version', 'sign-in-failed'],
    ['no-username', 'sign-in-failed'],
    [null, 'sign-in-failed'],
  ] as const)('draws the %s refusal as the %s screen', (reason, screen) => {
    expect(mktgOsEmbedDenialScreenKey(reason)).toBe(screen);
  });

  it("sends the four only an admin can fix to the foundation's Marketing OS admin, and offers to try the temporary ones again", () => {
    for (const key of ['not-a-member', 'removed', 'no-role', 'identity-conflict'] as const) {
      expect(MKTG_OS_EMBED_DENIAL_SCREENS[key].action).toBe('contact-admin');
      expect(MKTG_OS_EMBED_DENIAL_SCREENS[key].message).toContain("foundation's Marketing OS admin");
    }
    expect(MKTG_OS_EMBED_DENIAL_SCREENS.unavailable.action).toBe('retry');
    expect(MKTG_OS_EMBED_DENIAL_SCREENS['sign-in-failed'].action).toBe('retry');
    expect(MKTG_OS_EMBED_DENIAL_SCREENS.impersonating.action).toBe('none');
  });

  it('knows which refusal reasons are final enough to replace an already-signed-in frame', () => {
    for (const reason of ['not-a-member', 'removed', 'no-role', 'identity-conflict', 'ticket-version'] as const) {
      expect(isMktgOsEmbedFinalDenialReason(reason)).toBe(true);
    }
    for (const reason of ['unavailable', 'origin-refused', 'ticket-refused', 'no-username', null] as const) {
      expect(isMktgOsEmbedFinalDenialReason(reason)).toBe(false);
    }
  });

  it('recognises transient /ticket HTTP failures from their status alone', () => {
    expect(isMktgOsEmbedTransientTicketFailure({ status: 0, code: null })).toBe(true);
    expect(isMktgOsEmbedTransientTicketFailure({ status: 429, code: 'RATE_LIMITED' })).toBe(true);
    expect(isMktgOsEmbedTransientTicketFailure({ status: 500, code: null })).toBe(true);
    expect(isMktgOsEmbedTransientTicketFailure({ status: 503, code: null })).toBe(true);
    expect(isMktgOsEmbedTransientTicketFailure({ status: 403, code: 'MKTG_OS_EMBED_ACCESS_REQUIRED' })).toBe(false);
    expect(isMktgOsEmbedTransientTicketFailure({ status: 403, code: 'MKTG_OS_EMBED_IMPERSONATION_BLOCKED' })).toBe(false);
  });

  describe('mktgOsEmbedTicketFailureScreen', () => {
    const ORIGIN = 'https://aaif.marketing.example.org';
    const DENIED = { status: 403, code: 'MKTG_OS_EMBED_ACCESS_REQUIRED' };
    const answer = (over: Partial<MktgOsEmbedAccessResponse>): MktgOsEmbedAccessResponse => ({
      member: false,
      reachable: true,
      org: 'aaif',
      origin: ORIGIN,
      ...over,
    });

    it.each([
      ['impersonating, whatever /access says', { status: 403, code: 'MKTG_OS_EMBED_IMPERSONATION_BLOCKED' }, answer({ member: true }), 'impersonating'],
      ['missing LFID identity', { status: 403, code: 'MKTG_OS_EMBED_IDENTITY_REQUIRED' }, answer({ member: false }), 'sign-in-failed'],
      ['rate limited', { status: 429, code: 'RATE_LIMITED' }, answer({ member: true }), 'unavailable'],
      ['no /access answer', DENIED, null, 'unavailable'],
      ['the instance unreachable', DENIED, answer({ reachable: false }), 'unavailable'],
      ['not a member', DENIED, answer({}), 'not-a-member'],
      ['a member LFX One could not sign for', DENIED, answer({ member: true }), 'sign-in-failed'],
      ['no answer from LFX One at all', { status: 0, code: null }, answer({}), 'not-a-member'],
      ['another instance now', DENIED, answer({ origin: 'https://tlf.marketing.example.org' }), null],
      ['no instance now', DENIED, answer({ org: null, origin: null }), null],
    ] as const)('answers %s', (_what, failure, accessAnswer, screen) => {
      expect(mktgOsEmbedTicketFailureScreen(failure, accessAnswer, ORIGIN)).toBe(screen);
    });
  });
});
