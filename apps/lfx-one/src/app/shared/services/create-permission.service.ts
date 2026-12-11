// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { computed, Injectable, Signal } from '@angular/core';

/**
 * Decides whether the rail shows the "Create" button — LFXV2-2838.
 *
 * Unconditional: the button gates on no eligibility probe. Earlier versions sourced it from the
 * create picker's direct-grant-only `GET /api/create-picker/tree`, which hid it for a pure
 * inherited-writer or committee-only-grant user — exactly the class of user the picker rebuild
 * exists to serve, since their only path to a target is the picker's own search.
 *
 * The Create dialog offers every type. Its target picker communicates zero access instead: a
 * no-access state when the user can create the chosen type nowhere, or an empty search result.
 * `writerGuard` remains the actual authority regardless — this only ever narrows the affordance,
 * it never grants access. There is no probe left to run, so this service has no constructor, no
 * injected dependencies, and does no I/O.
 */
@Injectable({
  providedIn: 'root',
})
export class CreatePermissionService {
  /** Always true (see class doc). */
  public readonly canShowCreateButton: Signal<boolean> = computed(() => true);
}
