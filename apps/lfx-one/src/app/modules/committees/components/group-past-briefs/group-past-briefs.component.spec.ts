// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { WeeklyBrief } from '@lfx-one/shared/interfaces';
import { WeeklyBriefService } from '@services/weekly-brief.service';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupPastBriefsComponent } from './group-past-briefs.component';

function brief(i: number): WeeklyBrief {
  return {
    uid: `b-${i}`,
    window_start: '2026-08-02T00:00:00Z',
    window_end: '2026-08-08T23:59:59Z',
    state: 'generated',
    brief_text: `Brief ${i}`,
  } as WeeklyBrief;
}

describe('GroupPastBriefsComponent', () => {
  let listWeeklyBriefs: ReturnType<typeof vi.fn>;
  let intersect: () => void;

  beforeEach(() => {
    listWeeklyBriefs = vi.fn();
    // jsdom has no IntersectionObserver; this one reports the end as in view on demand.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        public observe = vi.fn();
        public disconnect = vi.fn();
        public constructor(callback: IntersectionObserverCallback) {
          intersect = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
      }
    );
    TestBed.configureTestingModule({ imports: [GroupPastBriefsComponent], providers: [{ provide: WeeklyBriefService, useValue: { listWeeklyBriefs } }] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('loads the next page when the end of the list comes into view, then says all are loaded', async () => {
    listWeeklyBriefs
      .mockReturnValueOnce(of({ data: [brief(1), brief(2)], page_token: 'next' }))
      .mockReturnValueOnce(of({ data: [brief(3)], page_token: undefined }));
    const fixture = TestBed.createComponent(GroupPastBriefsComponent);
    fixture.componentRef.setInput('committeeId', 'c-1');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('[data-testid="group-past-briefs-entry"]')).toHaveLength(2);
    expect(el.querySelector('[data-testid="group-past-briefs-done"]')).toBeNull();

    intersect();
    await fixture.whenStable();
    expect(listWeeklyBriefs).toHaveBeenLastCalledWith('c-1', { limit: 10, page_token: 'next' });
    expect(el.querySelectorAll('[data-testid="group-past-briefs-entry"]')).toHaveLength(3);
    expect(el.querySelector('[data-testid="group-past-briefs-done"]')?.textContent).toContain('All 3 briefs loaded');
  });

  it('says so when there are no past briefs', async () => {
    listWeeklyBriefs.mockReturnValue(of({ data: [] }));
    const fixture = TestBed.createComponent(GroupPastBriefsComponent);
    fixture.componentRef.setInput('committeeId', 'c-1');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-testid="group-past-briefs-empty"]')).not.toBeNull();
  });

  it('offers a retry instead of "all loaded" when a later page fails', async () => {
    listWeeklyBriefs
      .mockReturnValueOnce(of({ data: [brief(1)], page_token: 'next' }))
      .mockReturnValueOnce(throwError(() => new Error('502')))
      .mockReturnValueOnce(of({ data: [brief(2)], page_token: undefined }));
    const fixture = TestBed.createComponent(GroupPastBriefsComponent);
    fixture.componentRef.setInput('committeeId', 'c-1');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    intersect();
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="group-past-briefs-done"]')).toBeNull();
    (el.querySelector('[data-testid="group-past-briefs-more-retry"] button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(listWeeklyBriefs).toHaveBeenLastCalledWith('c-1', { limit: 10, page_token: 'next' });
    expect(el.querySelector('[data-testid="group-past-briefs-done"]')?.textContent).toContain('All 2 briefs loaded');
  });

  it('keeps loading past a first page with nothing shareable', async () => {
    listWeeklyBriefs
      .mockReturnValueOnce(of({ data: [{ ...brief(1), state: 'error' }], page_token: 'next' }))
      .mockReturnValueOnce(of({ data: [brief(2)], page_token: undefined }));
    const fixture = TestBed.createComponent(GroupPastBriefsComponent);
    fixture.componentRef.setInput('committeeId', 'c-1');
    fixture.componentRef.setInput('visible', true);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-testid="group-past-briefs-empty"]')).toBeNull();
    intersect();
    await fixture.whenStable();
    expect(el.querySelectorAll('[data-testid="group-past-briefs-entry"]')).toHaveLength(1);
  });
});
