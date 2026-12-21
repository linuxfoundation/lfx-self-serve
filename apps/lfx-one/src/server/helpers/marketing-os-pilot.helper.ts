// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LF_FOUNDATION_ROOT_SLUG } from '@lfx-one/shared/constants';
import { MarketingOsPilotOperation } from '@lfx-one/shared/interfaces';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const API_BASE = '/marketing-os/api/site-health';
const API_REQUEST = new RegExp(`^${API_BASE}/requests/(${UUID})(?:/(approve|deny|brief))?$`);
const ASSET = /^\/marketing-os\/assets\/([a-zA-Z0-9_-]+-[a-f0-9]{16,64}\.(?:js|css|woff2))$/;
const PROJECT_QUERY = `project=${LF_FOUNDATION_ROOT_SLUG}`;

/**
 * Resolves a browser request to one of the eight operations Marketing OS serves, or `null`.
 *
 * Takes the raw request target on purpose. Matching before any decoding means an encoded alias, a second selector or an
 * extra query parameter is simply not one of the allowed strings, so none of them needs its own check. The query is
 * exact too: `project=tlf` on the page and the API, nothing at all on an asset.
 */
export function matchMarketingOsPilotOperation(method: string, target: string): MarketingOsPilotOperation | null {
  const mark = target.indexOf('?');
  const path = mark === -1 ? target : target.slice(0, mark);
  const query = mark === -1 ? null : target.slice(mark + 1);

  const asset = ASSET.exec(path);
  if (asset) {
    return method === 'GET' && query === null ? { kind: 'asset', method, suffix: `/assets/${asset[1]}` } : null;
  }

  if (query !== PROJECT_QUERY) {
    return null;
  }

  if (path === '/marketing-os/site-health') {
    return method === 'GET' ? { kind: 'page', method, suffix: '/page' } : null;
  }
  if (path === API_BASE) {
    return method === 'GET' ? { kind: 'api', method, suffix: '' } : null;
  }
  if (path === `${API_BASE}/requests`) {
    return method === 'POST' ? { kind: 'api', method, suffix: '/requests' } : null;
  }

  const request = API_REQUEST.exec(path);
  if (!request) {
    return null;
  }
  const [, id, action] = request;
  if (!action) {
    return method === 'GET' ? { kind: 'api', method, suffix: `/requests/${id}` } : null;
  }
  return method === 'POST' ? { kind: action === 'brief' ? 'brief' : 'api', method, suffix: `/requests/${id}/${action}` } : null;
}
