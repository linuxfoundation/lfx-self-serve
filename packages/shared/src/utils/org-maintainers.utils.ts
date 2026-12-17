// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_ORG_MAINTAINERS, ORG_MAINTAINERS_OPTIONS } from '../constants/org-people.constants';
import type { OrgMaintainersFilter } from '../interfaces';

/** `maintainers` value → maintainers filter, or `null` when it is not one of the allowed values. */
export function parseOrgMaintainersFilter(value: string | null | undefined): OrgMaintainersFilter | null {
  return ORG_MAINTAINERS_OPTIONS.find((option) => option.value === value)?.value ?? null;
}

/** Maintainers filter → `?maintainers=` URL value, `null` (dropped) at the default. */
export function orgMaintainersUrlParam(filter: OrgMaintainersFilter): OrgMaintainersFilter | null {
  return filter === DEFAULT_ORG_MAINTAINERS ? null : filter;
}
