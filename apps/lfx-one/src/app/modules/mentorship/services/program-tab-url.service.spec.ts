// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Event,
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationSkipped,
  NavigationSkippedCode,
  NavigationStart,
  Router,
  Scroll,
} from '@angular/router';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProgramTabUrlService } from './program-tab-url.service';

describe('ProgramTabUrlService', () => {
  const URL = '/mentorship/admin/prog_1?tab=terms';
  const route = {} as ActivatedRoute;

  let events: Subject<Event>;
  let navigate: ReturnType<typeof vi.fn>;
  let scrollToPosition: ReturnType<typeof vi.fn>;

  const end = (id: number): NavigationEnd => new NavigationEnd(id, URL, URL);
  const scrolled = async (event: NavigationEnd | NavigationSkipped): Promise<void> => {
    events.next(new Scroll(event, null, null));
    await Promise.resolve();
  };

  beforeEach(() => {
    events = new Subject<Event>();
    navigate = vi.fn().mockResolvedValue(true);
    scrollToPosition = vi.fn();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { events, navigate } },
        { provide: ViewportScroller, useValue: { getScrollPosition: () => [0, 420], scrollToPosition } },
      ],
    });
    TestBed.inject(ProgramTabUrlService).write(route, { tab: 'terms' });
  });

  it('merges the tab into the query without a history entry', () => {
    expect(navigate).toHaveBeenCalledWith([], { relativeTo: route, queryParams: { tab: 'terms' }, queryParamsHandling: 'merge', replaceUrl: true });
  });

  it('puts the page back where it was after the router scrolls to the top, once', async () => {
    events.next(new NavigationStart(7, URL));
    events.next(end(7));
    expect(scrollToPosition).not.toHaveBeenCalled();

    await scrolled(end(7));
    await scrolled(end(7));

    expect(scrollToPosition).toHaveBeenCalledTimes(1);
    expect(scrollToPosition).toHaveBeenCalledWith([0, 420], { behavior: 'instant' });
  });

  it('keeps the page where it was when the tab is already in the URL', async () => {
    const skipped = new NavigationSkipped(7, URL, '', NavigationSkippedCode.IgnoredSameUrlNavigation);
    events.next(skipped);
    await scrolled(skipped);

    expect(scrollToPosition).toHaveBeenCalledTimes(1);
  });

  it('leaves the scroll of another navigation alone, as when a name is opened right after', async () => {
    events.next(new NavigationStart(7, URL));
    events.next(new NavigationCancel(7, URL, '', NavigationCancellationCode.SupersededByNewNavigation));
    events.next(new NavigationStart(8, '/mentorship/admin/prog_1/applications/app_1'));
    await scrolled(end(8));

    expect(scrollToPosition).not.toHaveBeenCalled();
    expect(events.observed).toBe(false);
  });
});
