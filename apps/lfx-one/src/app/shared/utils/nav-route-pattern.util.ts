// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ActivatedRouteSnapshot, PRIMARY_OUTLET } from '@angular/router';
import { NAV_LENS_ITEMS_ROUTE_PATTERN, NAV_LENS_ITEMS_UNKNOWN_SOURCE } from '@lfx-one/shared/constants';

/**
 * The route-config pattern of the primary outlet's active route, such as `foundation/meetings` or
 * `project/groups/:id` — never the concrete URL, so no ids or query strings reach telemetry (#6981). Used as the
 * sidebar lens-list attribution header. Falls back to `'unknown'` when no route path matched or the pattern is
 * outside the shape the BFF accepts.
 */
export function navRoutePattern(root: ActivatedRouteSnapshot): string {
  const paths: string[] = [];
  let route: ActivatedRouteSnapshot | undefined = root;
  while (route) {
    const path = route.routeConfig?.path;
    if (path) {
      paths.push(path);
    }
    route = route.children.find((child) => child.outlet === PRIMARY_OUTLET);
  }
  const pattern = paths.join('/');
  return NAV_LENS_ITEMS_ROUTE_PATTERN.test(pattern) ? pattern : NAV_LENS_ITEMS_UNKNOWN_SOURCE;
}
