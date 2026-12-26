// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { matchMarketingOsPilotOperation } from './marketing-os-pilot.helper';

const ID = '0b9f6a52-7c1e-4d3a-9f58-2e6d1c4b8a70';
const API = '/marketing-os/api/site-health';

describe('matchMarketingOsPilotOperation', () => {
  it.each([
    ['GET', '/marketing-os/site-health?project=tlf', 'page', '/page'],
    ['GET', '/marketing-os/assets/app-0123456789abcdef.js', 'asset', '/assets/app-0123456789abcdef.js'],
    ['GET', `${API}?project=tlf`, 'api', ''],
    ['POST', `${API}/requests?project=tlf`, 'api', '/requests'],
    ['GET', `${API}/requests/${ID}?project=tlf`, 'api', `/requests/${ID}`],
    ['POST', `${API}/requests/${ID}/approve?project=tlf`, 'api', `/requests/${ID}/approve`],
    ['POST', `${API}/requests/${ID}/deny?project=tlf`, 'api', `/requests/${ID}/deny`],
    ['POST', `${API}/requests/${ID}/brief?project=tlf`, 'brief', `/requests/${ID}/brief`],
  ])('maps %s %s', (method, target, kind, suffix) => {
    expect(matchMarketingOsPilotOperation(method, target)).toEqual({ kind, method, suffix });
  });

  it.each([
    ['no project', 'GET', API],
    ['another project', 'GET', `${API}?project=acme-foundation`],
    ['a second selector', 'GET', `${API}?project=tlf&project=acme-foundation`],
    ['an extra parameter', 'GET', `${API}?project=tlf&foundationId=other`],
    ['an encoded selector', 'GET', `${API}?project=%74lf`],
    ['a query on an asset', 'GET', '/marketing-os/assets/app-0123456789abcdef.js?project=tlf'],
    ['an empty query on an asset', 'GET', '/marketing-os/assets/app-0123456789abcdef.js?'],
    ['an unhashed asset', 'GET', '/marketing-os/assets/app.js'],
    ['a source map', 'GET', '/marketing-os/assets/app-0123456789abcdef.js.map'],
    ['a nested asset', 'GET', '/marketing-os/assets/x/app-0123456789abcdef.js'],
    ['the manifest', 'GET', '/marketing-os/assets/manifest.json'],
    ['a dot segment', 'GET', `${API}/requests/../requests?project=tlf`],
    ['an encoded alias', 'GET', '/marketing-os/%61pi/site-health?project=tlf'],
    ['a trailing slash', 'GET', `${API}/?project=tlf`],
    ['an uppercase request ID', 'GET', `${API}/requests/${ID.toUpperCase()}?project=tlf`],
    ['an ID that is not a UUID', 'GET', `${API}/requests/1?project=tlf`],
    ['an unknown action', 'POST', `${API}/requests/${ID}/publish?project=tlf`],
    ['GET on a decision', 'GET', `${API}/requests/${ID}/approve?project=tlf`],
    ['HEAD', 'HEAD', `${API}?project=tlf`],
    ['DELETE', 'DELETE', `${API}/requests/${ID}?project=tlf`],
  ])('refuses %s', (_name, method, target) => {
    expect(matchMarketingOsPilotOperation(method, target)).toBeNull();
  });
});
