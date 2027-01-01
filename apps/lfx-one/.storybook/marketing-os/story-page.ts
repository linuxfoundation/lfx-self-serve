// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { Component, inject, InjectionToken, type Provider, type Type } from '@angular/core';
import { provideRouter, Router, RouterOutlet, withDisabledInitialNavigation } from '@angular/router';
import { MarketingOsService } from '@services/marketing-os.service';
import { applicationConfig } from '@storybook/angular';

const storyPath = new InjectionToken<string>('Marketing OS sample page');

/** Mount a single page at its real route depth so relative links resolve within the canvas. */
@Component({
  selector: 'lfx-marketing-os-story-page',
  imports: [RouterOutlet],
  template: '<main class="@container min-w-0"><router-outlet /></main>',
})
export class StoryPageComponent {
  public constructor() {
    void inject(Router).navigateByUrl(inject(storyPath));
  }
}

export function page(path: string, component: Type<unknown>, factory: () => object, providers: Provider[] = []) {
  const route = 'project/marketing-os/' + path;
  return applicationConfig({
    providers: [
      provideRouter(
        [
          { path: route, component },
          { path: '**', component: StoryPageComponent, canActivate: [() => false] },
        ],
        withDisabledInitialNavigation()
      ),
      provideLocationMocks(),
      { provide: storyPath, useValue: '/' + route },
      { provide: MarketingOsService, useFactory: factory },
      ...providers,
    ],
  });
}
