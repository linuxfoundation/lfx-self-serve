// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

/** Writes the open tab of an admin or mentor program page into the URL, so Back from a mentee's details, or a refresh, lands on it again. */
@Injectable({ providedIn: 'root' })
export class ProgramTabUrlService {
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  /**
   * Replaces the tab in the live address, keeping the rest of it and the history entry's state. Not a navigation: opening a
   * mentee right after could cancel one, the Project and Foundation lenses would look the project up again for each tab, and
   * the router would scroll to the top. Built from the live address, since a project switch moves `?project=` without the
   * router seeing it. Skipped while a navigation is in flight, whose own URL comes next.
   */
  public write(tab: string): void {
    if (this.router.getCurrentNavigation()) return;
    const urlTree = this.router.parseUrl(this.location.path(true));
    urlTree.queryParams['tab'] = tab;
    this.location.replaceState(this.router.serializeUrl(urlTree), '', this.location.getState());
  }
}
