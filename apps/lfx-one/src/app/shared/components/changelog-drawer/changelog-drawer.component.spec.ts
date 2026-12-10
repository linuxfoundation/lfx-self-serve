// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CHANGELOG_CONFIG } from '@lfx-one/shared/constants';
import { ChangelogRelease, ChangelogReleasesResponse } from '@lfx-one/shared/interfaces';
import { ChangelogService } from '@services/changelog.service';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { map, NEVER, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChangelogDrawerComponent } from './changelog-drawer.component';

function release(overrides: Partial<ChangelogRelease> = {}): ChangelogRelease {
  return {
    id: 'r1',
    version: '1.0.359',
    date: '2026-11-11T12:00:00.000Z',
    summary: 'Meetings & Votes improvements',
    intro: [],
    sections: [
      { kind: 'features', label: 'Features', items: [[{ text: 'Meetings', bold: true }, { text: ' — Delete past recordings.' }]] },
      { kind: 'fixes', label: 'Bug Fixes', items: [[{ text: 'See ' }, { text: 'docs', href: 'https://docs.lfx.dev/' }]] },
      { kind: 'performance', label: 'Performance', items: [[{ text: 'Faster pages.' }]] },
      { kind: 'other', label: '', items: [[{ text: 'Unheaded note.' }]] },
    ],
    ...overrides,
  };
}

describe('ChangelogDrawerComponent', () => {
  let fixture: ComponentFixture<ChangelogDrawerComponent>;
  let getReleases: ReturnType<typeof vi.fn>;
  let markViewed: ReturnType<typeof vi.fn>;
  const unseenChangelogCount = signal(0);

  // A fresh read unless the test says otherwise.
  const reply = (releases$: Observable<ChangelogRelease[]>, fresh = true): Observable<ChangelogReleasesResponse> =>
    releases$.pipe(map((data) => ({ data, fresh })));

  async function create(releases$: Observable<ChangelogRelease[]>, fresh = true): Promise<HTMLElement> {
    getReleases.mockReturnValue(reply(releases$, fresh));
    await TestBed.configureTestingModule({
      imports: [ChangelogDrawerComponent],
      providers: [provideNoopAnimations(), { provide: ChangelogService, useValue: { getReleases, markViewed, unseenChangelogCount } }],
    }).compileComponents();
    fixture = TestBed.createComponent(ChangelogDrawerComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const q = (el: HTMLElement, id: string): HTMLElement | null => el.querySelector(`[data-testid="${id}"]`);
  const all = (el: HTMLElement, id: string): HTMLElement[] => Array.from(el.querySelectorAll(`[data-testid="${id}"]`));

  beforeEach(() => {
    TestBed.resetTestingModule();
    getReleases = vi.fn();
    markViewed = vi.fn();
    unseenChangelogCount.set(0);
  });

  it('asks for a fresh read when there are unseen updates, and marks them seen once it loads', async () => {
    unseenChangelogCount.set(2);
    await create(of([release()]));
    expect(getReleases).toHaveBeenCalledWith(true);
    expect(markViewed).toHaveBeenCalledTimes(1);
  });

  it('takes the cached copy when nothing is unseen', async () => {
    await create(of([]), false);
    expect(getReleases).toHaveBeenCalledWith(false);
    expect(markViewed).not.toHaveBeenCalled();
  });

  // The cached copy can miss a release published since it was read; marking sets the cutoff to now and would hide that release.
  it('does not mark the updates seen from a cached copy', async () => {
    unseenChangelogCount.set(1);
    await create(of([release()]), false);
    expect(all(fixture.nativeElement, 'changelog-drawer-release')).toHaveLength(1);
    expect(markViewed).not.toHaveBeenCalled();
  });

  it('does not mark the updates seen while loading or when the load fails', async () => {
    unseenChangelogCount.set(1);
    await create(NEVER);
    TestBed.resetTestingModule();
    await create(throwError(() => new Error('boom')));
    expect(markViewed).not.toHaveBeenCalled();
  });

  it('renders the DS header: title, subtitle, Changelog link and close', async () => {
    const el = await create(of([]));
    expect(q(el, 'ui-drawer-title')?.textContent?.trim()).toBe("What's New");
    expect(q(el, 'ui-drawer-subtitle')?.textContent?.trim()).toBe('Latest updates and improvements to LFX Self-Serve');
    const link = q(el, 'changelog-drawer-site-link')?.querySelector('a');
    expect(link?.getAttribute('href')).toBe(CHANGELOG_CONFIG.SITE_URL);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.getAttribute('aria-label')).toBe('Changelog (opens in a new tab)');
    expect(q(el, 'ui-drawer-close')).not.toBeNull();
    // The host styles these two DS drawer parts by their test ids (no drawer input for them yet), so they must keep rendering.
    expect(q(el, 'ui-drawer-body')).not.toBeNull();
  });

  it('shows the skeleton while loading', async () => {
    const el = await create(NEVER);
    expect(q(el, 'changelog-drawer-loading')?.getAttribute('aria-busy')).toBe('true');
    expect(q(el, 'changelog-drawer-content')).toBeNull();
  });

  it('renders each release with its version, date, summary and sections', async () => {
    const el = await create(of([release(), release({ id: 'r2', version: null, sections: [] })]));
    const releases = all(el, 'changelog-drawer-release');
    expect(releases).toHaveLength(2);

    const first = releases[0];
    expect(q(first, 'changelog-drawer-version')?.textContent?.trim()).toBe('v1.0.359');
    expect(q(first, 'changelog-drawer-date')?.textContent?.trim()).toBe('Nov 11, 2026');
    expect(q(first, 'changelog-drawer-date')?.getAttribute('datetime')).toBe('2026-11-11T12:00:00.000Z');
    expect(q(first, 'changelog-drawer-summary')?.textContent?.trim()).toBe('Meetings & Votes improvements');
    // The contrast (solid neutral) version badge.
    expect(q(first, 'changelog-drawer-version')?.className).toContain('bg-ui-neutral-600');
    // Every headed section gets a badge with its own icon; an unheaded one gets none.
    const badges = all(first, 'changelog-drawer-section-badge');
    expect(badges.map((b) => b.textContent?.trim())).toEqual(['Features', 'Bug Fixes', 'Performance']);
    expect(['fa-box-open', 'fa-bug', 'fa-gauge-high'].map((icon, n) => badges[n].querySelector('i')?.classList.contains(icon))).toEqual([true, true, true]);
    expect(badges[1].className).toContain('!text-ui-warning-700');
    expect(q(first, 'changelog-drawer-section-other')?.querySelector('lfx-ui-badge')).toBeNull();
    expect(q(first, 'changelog-drawer-section-features')?.textContent).toContain('Features');
    expect(q(first, 'changelog-drawer-section-features')?.querySelector('strong')?.textContent).toBe('Meetings');
    expect(q(first, 'changelog-drawer-section-fixes')?.textContent).toContain('Bug Fixes');
    const docs = q(first, 'changelog-drawer-section-fixes')?.querySelector('li a');
    expect(docs?.getAttribute('href')).toBe('https://docs.lfx.dev/');
    expect(docs?.getAttribute('rel')).toBe('noopener noreferrer');

    // No version badge and no sections when the entry has none.
    expect(q(releases[1], 'changelog-drawer-version')).toBeNull();
    expect(releases[1].querySelector('section')).toBeNull();

    const more = q(el, 'changelog-drawer-view-more')?.querySelector('a');
    expect(more?.getAttribute('href')).toBe(CHANGELOG_CONFIG.SITE_URL);
    expect(more?.textContent?.trim()).toBe('View more in Changelog');
    expect(more?.getAttribute('aria-label')).toBe('View more in Changelog (opens in a new tab)');
  });

  it('renders the intro with its bold and links, and none when it is empty', async () => {
    const intro = [{ text: 'Read ' }, { text: 'this', bold: true }, { text: ' in ' }, { text: 'the docs', href: 'https://docs.lfx.dev/' }];
    const el = await create(of([release({ intro }), release({ id: 'r2' })]));
    const [first, second] = all(el, 'changelog-drawer-release');
    const shown = q(first, 'changelog-drawer-intro');
    expect(shown?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Read this in the docs');
    expect(shown?.querySelector('strong')?.textContent).toBe('this');
    expect(shown?.querySelector('a')?.getAttribute('href')).toBe('https://docs.lfx.dev/');
    expect(q(second, 'changelog-drawer-intro')).toBeNull();
  });

  it('shows the empty state when there are no releases', async () => {
    const el = await create(of([]));
    expect(q(el, 'changelog-drawer-empty')).not.toBeNull();
    expect(q(el, 'changelog-drawer-view-more')).toBeNull();
  });

  it('shows the error state and retries', async () => {
    const el = await create(throwError(() => new Error('boom')));
    expect(q(el, 'changelog-drawer-error')).not.toBeNull();

    getReleases.mockReturnValue(reply(of([release()])));
    (q(el, 'changelog-drawer-retry')?.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(getReleases).toHaveBeenCalledTimes(2);
    expect(all(el, 'changelog-drawer-release')).toHaveLength(1);
  });

  it('opens 640px wide through the drawer service', () => {
    const open = vi.fn();
    ChangelogDrawerComponent.open({ open } as unknown as UiDrawerService);
    expect(open).toHaveBeenCalledWith(ChangelogDrawerComponent, { width: 640 });
  });
});
