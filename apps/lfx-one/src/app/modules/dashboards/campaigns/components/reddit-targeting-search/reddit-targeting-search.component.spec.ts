// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { REDDIT_TARGETING_SEARCH_BUSY_MESSAGE, REDDIT_TARGETING_SEARCH_DEBOUNCE_MS } from '@lfx-one/shared/constants';
import type { RedditTargetingSearchChoice, RedditTargetingSearchResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditTargetingSearchComponent } from './reddit-targeting-search.component';

// The rules (which options are kept, the row labels, what a pick adds, the failure text) are tested in
// campaign-reddit-targeting-search.utils.spec.ts; this checks the wiring: a typed query reaches the search with the
// country after the debounce, a picked row is emitted, and a failed search shows why without logging the query.
const RESULT: RedditTargetingSearchResult = { type: 'location', options: [{ id: 'US-VA', name: 'Virginia', kind: 'region', country: 'US' }], truncated: true };

describe('RedditTargetingSearchComponent', () => {
  let fixture: ComponentFixture<RedditTargetingSearchComponent>;
  let searchRedditTargeting: ReturnType<typeof vi.fn>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const call = (name: string, ...args: unknown[]): void => (fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>)[name](...args);

  async function search(text: string): Promise<void> {
    call('onSearch', { query: text, originalEvent: new Event('input') });
    await vi.advanceTimersByTimeAsync(REDDIT_TARGETING_SEARCH_DEBOUNCE_MS);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.useFakeTimers();
    searchRedditTargeting = vi.fn(() => of(RESULT));
    await TestBed.configureTestingModule({
      imports: [RedditTargetingSearchComponent],
      providers: [{ provide: CampaignService, useValue: { searchRedditTargeting } }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditTargetingSearchComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('type', 'location');
    fixture.componentRef.setInput('country', 'US');
    fixture.componentRef.setInput('testId', 'geo-search');
    fixture.componentRef.setInput('label', 'Regions, cities and DMAs (0/50)');
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('searches the typed query in the country after the debounce, lists the rows and emits a pick', async () => {
    await search(' virg ');
    expect(searchRedditTargeting).toHaveBeenCalledWith('tlf', 'location', 'virg', 'US');
    expect(query('geo-search-label')?.getAttribute('for')).toBe('geo-search-search');
    expect(query('geo-search-truncated')).not.toBeNull();

    const picked: RedditTargetingSearchChoice[] = [];
    fixture.componentInstance.picked.subscribe((choice) => picked.push(choice));
    const choice = { id: 'US-VA', label: 'Virginia · region', entry: 'US-VA' };
    call('onSelect', { value: choice, originalEvent: new Event('click') });
    expect(picked).toEqual([choice]);
  });

  it('shows why a search failed and logs only its status', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    searchRedditTargeting.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503, url: '/api/campaigns/reddit/targeting-search?query=virg' })));
    await search('virg');
    expect(query('geo-search-error')?.textContent).toContain(REDDIT_TARGETING_SEARCH_BUSY_MESSAGE);
    expect(errorSpy).toHaveBeenCalledWith('Reddit targeting search failed:', 503);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain('virg');
    errorSpy.mockRestore();
  });
});
