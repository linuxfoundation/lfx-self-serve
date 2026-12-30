// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, computed, effect, inject, Injectable, Signal, signal, untracked } from '@angular/core';
import { MKTG_OS_EMBED_NAV_STORAGE_PREFIX } from '@lfx-one/shared/constants';
import type { MktgOsEmbedNavNode } from '@lfx-one/shared/interfaces';
import { parseMktgOsEmbedNav } from '@lfx-one/shared/utils';

import { UserService } from './user.service';

/**
 * The embedded Marketing OS app's navigation, per instance and project, as it last reported it.
 *
 * The embed page (`MktgOsEmbedComponent`) writes it from the app's `nav` messages; the sidebar reads
 * it to draw the Marketing OS section. It is remembered in this browser, per signed-in person and
 * per project, so the section stays put on every other page (Votes, Meetings) and across a reload,
 * with the embedded app closed. It is also kept per instance: the links are addresses inside one
 * instance, so a project that moves to an instance of its own starts with nothing rather than with
 * links into the instance it left.
 *
 * This holds what to draw, never whether to draw it. The sidebar decides that from the feature flag
 * and the person's access before it reads anything here, so a remembered list cannot show the
 * section to somebody who may not see it. A different person on the same browser reads a different
 * key and so starts with nothing.
 */
@Injectable({
  providedIn: 'root',
})
export class MktgOsEmbedNavService {
  private readonly userService = inject(UserService);

  /** Instance and project (`navKey`) to navigation. Filled from storage after hydration and whenever the signed-in person changes. */
  private readonly navByProject = signal<Record<string, MktgOsEmbedNavNode[]>>({});
  private readonly hydrated = signal(false);
  private lastStorageKey: string | null = null;
  private readonly storageKey: Signal<string | null> = computed(() => {
    const username = this.userService.viewerUsername();
    return username ? `${MKTG_OS_EMBED_NAV_STORAGE_PREFIX}${username}` : null;
  });

  public constructor() {
    // After the first render, never during it: the server has no storage, so reading it while the
    // sidebar hydrates would draw a section the server-rendered page does not have.
    afterNextRender(() => this.hydrated.set(true));

    // Re-read storage once hydrated and whenever the signed-in identity arrives or changes. When an
    // initial null identity resolves to a signed-in user, preserve any navigation the frame already
    // reported during bootstrap and persist it; when switching away from a signed-in user, replace.
    effect(() => {
      if (!this.hydrated()) {
        return;
      }

      const key = this.storageKey();
      const previousKey = this.lastStorageKey;
      this.lastStorageKey = key;
      const stored = this.readStored(key);
      if (previousKey === null && key !== null) {
        const current = untracked(this.navByProject);
        if (Object.keys(current).length > 0) {
          const merged = { ...stored, ...current };
          this.navByProject.set(merged);
          this.writeStored(key, merged);
          return;
        }
      }

      this.navByProject.set(stored);
    });
  }

  /** The navigation an instance last reported for a project; empty when it has never reported for it here. */
  public itemsFor(projectSlug: string | undefined, instanceOrigin: string): MktgOsEmbedNavNode[] {
    return (projectSlug && instanceOrigin && this.navByProject()[navKey(instanceOrigin, projectSlug)]) || [];
  }

  /** Record what an instance reported for a project, and remember it in this browser. */
  public report(projectSlug: string, instanceOrigin: string, items: MktgOsEmbedNavNode[]): void {
    const next = { ...this.navByProject(), [navKey(instanceOrigin, projectSlug)]: items };
    this.navByProject.set(next);

    const key = this.storageKey();
    if (!key) {
      return;
    }

    this.writeStored(key, next);
  }

  private writeStored(key: string, value: Record<string, MktgOsEmbedNavNode[]>): void {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage full or refused: the section still shows for this visit, it just is not remembered.
    }
  }

  private readStored(key: string | null): Record<string, MktgOsEmbedNavNode[]> {
    if (!key) {
      return {};
    }

    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(key) ?? '{}');
      if (typeof stored !== 'object' || stored === null) {
        return {};
      }

      // Stored text is re-checked like a posted message: it sat in the browser where anything could edit it.
      return Object.fromEntries(Object.entries(stored).map(([key, items]) => [key, parseMktgOsEmbedNav(items)]));
    } catch {
      return {};
    }
  }
}

/** One instance's navigation for one project. An origin holds no space, so the two parts cannot run together. */
function navKey(instanceOrigin: string, projectSlug: string): string {
  return `${instanceOrigin} ${projectSlug}`;
}
