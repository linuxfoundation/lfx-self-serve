// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { FormControl } from '@angular/forms';
import type { ActivatedRoute, Router } from '@angular/router';
import { DEFAULT_ORG_MAINTAINERS, ORG_MAINTAINERS_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { OrgMaintainersFilter } from '@lfx-one/shared/interfaces';
import { orgMaintainersUrlParam, parseOrgMaintainersFilter } from '@lfx-one/shared/utils';
import { distinctUntilChanged, map } from 'rxjs';

/** The maintainers filter a route's `?maintainers=` selects (all contributors, the default, when absent or unknown). */
export function readOrgMaintainers(route: ActivatedRoute): OrgMaintainersFilter {
  return parseOrgMaintainersFilter(route.snapshot.queryParamMap.get(ORG_MAINTAINERS_QUERY_PARAM)) ?? DEFAULT_ORG_MAINTAINERS;
}

/**
 * Keeps the maintainers picker and `?maintainers=` in step (lfx-self-serve#7359): a pick is written to the URL (dropped
 * at the default), and a query-only navigation sets the picker, so the Overview's Maintainer roles card can link here
 * with `?maintainers=only`. Each side acts only when the other differs, so neither echoes the other. Call from an
 * injection context (constructor).
 */
export function syncOrgMaintainersWithUrl(control: FormControl<OrgMaintainersFilter>, route: ActivatedRoute, router: Router): void {
  control.valueChanges.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe((maintainers) => {
    if (maintainers === readOrgMaintainers(route)) return;
    void router.navigate([], {
      relativeTo: route,
      queryParams: { [ORG_MAINTAINERS_QUERY_PARAM]: orgMaintainersUrlParam(maintainers) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  });

  route.queryParamMap
    .pipe(
      map((params) => parseOrgMaintainersFilter(params.get(ORG_MAINTAINERS_QUERY_PARAM)) ?? DEFAULT_ORG_MAINTAINERS),
      distinctUntilChanged(),
      takeUntilDestroyed()
    )
    .subscribe((maintainers) => {
      if (maintainers !== control.value) control.setValue(maintainers);
    });
}
