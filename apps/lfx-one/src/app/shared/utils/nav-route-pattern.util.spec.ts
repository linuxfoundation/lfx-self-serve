// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ActivatedRouteSnapshot, PRIMARY_OUTLET } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { navRoutePattern } from './nav-route-pattern.util';

interface FakeRoute {
  path?: string;
  outlet?: string;
  children?: FakeRoute[];
}

/** A minimal snapshot tree: only `routeConfig.path`, `outlet` and `children` are read. */
function snapshot({ path, outlet = PRIMARY_OUTLET, children = [] }: FakeRoute): ActivatedRouteSnapshot {
  return {
    routeConfig: path === undefined ? null : { path },
    outlet,
    children: children.map(snapshot),
  } as unknown as ActivatedRouteSnapshot;
}

describe('navRoutePattern (#6981)', () => {
  it.each<[string, FakeRoute, string]>([
    ['joins nested route-config paths', { children: [{ path: 'foundation', children: [{ path: 'meetings' }] }] }, 'foundation/meetings'],
    ['keeps parameter placeholders, never concrete ids', { children: [{ path: 'project', children: [{ path: 'groups/:id' }] }] }, 'project/groups/:id'],
    ['skips empty-path layout routes', { children: [{ path: '', children: [{ path: 'foundation', children: [{ path: '' }] }] }] }, 'foundation'],
    [
      'follows the primary outlet, not a named one',
      {
        children: [
          { path: 'drawer', outlet: 'aux' },
          { path: 'project', children: [{ path: 'overview' }] },
        ],
      },
      'project/overview',
    ],
    ['accepts the wildcard route', { children: [{ path: '**' }] }, '**'],
    ['falls back to unknown when no route has a path', { children: [{ path: '' }] }, 'unknown'],
    ['falls back to unknown for an overlong pattern', { children: [{ path: 'a'.repeat(161) }] }, 'unknown'],
    ['falls back to unknown for characters outside the accepted shape', { children: [{ path: 'meetings?x=1' }] }, 'unknown'],
  ])('%s', (_name, tree, expected) => {
    expect(navRoutePattern(snapshot(tree))).toBe(expected);
  });
});
