// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';

import { ProgramTabUrlService } from './program-tab-url.service';

describe('ProgramTabUrlService', () => {
  let replaceState: MockInstance<Location['replaceState']>;
  let address: string;

  const write = (tab: string): void => TestBed.inject(ProgramTabUrlService).write(tab);

  beforeEach(() => {
    address = '/project/mentorship/prog_1?project=gridflow&tab=terms#top';

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const location = TestBed.inject(Location);
    vi.spyOn(location, 'path').mockImplementation(() => address);
    vi.spyOn(location, 'getState').mockReturnValue({ navigationId: 4 });
    replaceState = vi.spyOn(location, 'replaceState').mockImplementation(() => undefined);
  });

  it('replaces the tab in the live address, keeping the project, the fragment and the entry state', () => {
    write('mentors');
    expect(replaceState).toHaveBeenCalledWith('/project/mentorship/prog_1?project=gridflow&tab=mentors#top', '', { navigationId: 4 });
  });

  it('adds the tab to an address without one', () => {
    address = '/mentorship/admin/prog_1';
    write('mentors');
    expect(replaceState).toHaveBeenCalledWith('/mentorship/admin/prog_1?tab=mentors', '', { navigationId: 4 });
  });

  it('starts no navigation, so it neither scrolls the page nor runs the guards again', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigateByUrl');
    write('mentors');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('leaves the address alone while a navigation is in flight', () => {
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'getCurrentNavigation').mockReturnValue({ id: 5 } as ReturnType<Router['getCurrentNavigation']>);
    write('mentors');
    expect(replaceState).not.toHaveBeenCalled();
  });
});
