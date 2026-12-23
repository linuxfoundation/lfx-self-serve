// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ViewportScroller } from '@angular/common';
import { Component, output, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, NavigationEnd, NavigationSkipped, provideRouter, Router, Scroll } from '@angular/router';
import { HEALTH_METRICS_L2_JUMP_REAIM_MS, HEALTH_METRICS_L2_OFFSET_SETTLE_MS, HEALTH_METRICS_L2_PENDING_SECTION_TTL_MS } from '@lfx-one/shared/constants';
import { UserService } from '@services/user.service';
import { BehaviorSubject, filter, firstValueFrom, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthMetricsChromeService } from '../../health-metrics-gate/health-metrics-chrome.service';
import { HealthMetricsL2SectionControlsDirective } from './health-metrics-l2-section-controls.directive';
import { HealthMetricsL2SectionDirective } from './health-metrics-l2-section.directive';
import { HealthMetricsL2ShellComponent } from './health-metrics-l2-shell.component';

import type { HealthMetricsL2Blank, HealthMetricsL2Section, HealthMetricsL2SubNavItem } from '@lfx-one/shared/interfaces';

// Two data sections and a trailing one the host projects no body for — the shape a tab has while
// one section's data is still blocked.
const SECTIONS: HealthMetricsL2Section[] = [
  {
    key: 'alpha',
    label: 'Alpha',
    heading: 'Alpha heading',
    description: 'Alpha copy',
    note: { tone: 'caution', parts: [{ text: 'Alpha caution' }] },
    empty: { icon: 'fa-light fa-ticket', source: 'once the foundation has an event on the calendar' },
  },
  {
    key: 'beta',
    label: 'Beta',
    heading: 'Beta heading',
    description: 'Beta copy',
    note: { tone: 'healthy', parts: [{ text: 'Beta note' }] },
    provisional: true,
    empty: { icon: 'fa-light fa-ticket', source: 'once the foundation has an event on the calendar' },
  },
  {
    key: 'gamma',
    label: 'Gamma',
    heading: 'Gamma heading',
    description: 'Gamma copy',
    note: { tone: 'summary', parts: [{ text: 'Gamma note' }] },
    empty: { icon: 'fa-light fa-ticket', source: 'once the foundation has an event on the calendar' },
  },
];
const DATA_SECTIONS = ['alpha', 'beta'];
const ITEMS: HealthMetricsL2SubNavItem[] = SECTIONS.map((section) => ({ key: section.key, label: section.label, note: '2 dormant' }));
const BLANK: HealthMetricsL2Blank = {
  icon: 'fa-light fa-ticket',
  noun: 'event',
  lead: 'Event results appear once the foundation has events on the calendar.',
  reasons: ['No event has been scheduled', 'Events run under another foundation are counted there'],
  pastActivity: 'event activity',
};

// Stands in for a header control (a select, switch or toggle) a tab projects into a section's header.
@Component({ selector: 'lfx-test-control', template: '<button type="button">Control</button>' })
class TestControlComponent {}

// Stands in for a tab's section body: the shell only reacts to what the tab relays from these.
@Component({ selector: 'lfx-test-section', template: '<p>Section body</p>' })
class TestSectionComponent {
  public readonly sectionPicked = output<string>();
  public readonly reading = output<void>();
  public readonly settled = output<boolean | null>();
}

// Composes the shell the way a tab does, relaying each section's reads to it. Set through
// `overrideComponent`, since lint caps an inline template at three lines.
const HOST_TEMPLATE = `
  <lfx-health-metrics-l2-shell
    #shell
    [sections]="sections"
    idPrefix="sec-test-"
    [dataSections]="dataSections"
    [subNavItems]="items"
    [hiddenSections]="hiddenSections()"
    [blank]="blank"
    navLabel="Test sections"
    testIdPrefix="test">
    <ng-template lfxHealthMetricsL2Section="alpha">
      <lfx-test-section (sectionPicked)="shell.scrollToSection($event)" (reading)="shell.sectionReading('alpha')" (settled)="shell.sectionSettled('alpha', $event)" />
    </ng-template>
    <ng-template lfxHealthMetricsL2SectionControls="alpha">
      <lfx-test-control data-testid="test-alpha-control" />
    </ng-template>
    <ng-template lfxHealthMetricsL2Section="beta">
      <lfx-test-section (reading)="shell.sectionReading('beta')" (settled)="shell.sectionSettled('beta', $event)" />
    </ng-template>
  </lfx-health-metrics-l2-shell>
`;

@Component({
  selector: 'lfx-test-host',
  template: '',
})
class TestHostComponent {
  protected readonly sections = SECTIONS;
  // Writable so a test can build a tab whose sections are all placeholders.
  public dataSections: readonly string[] = DATA_SECTIONS;
  protected readonly items = ITEMS;
  protected readonly blank = BLANK;
  // Writable so a test can hide a section the way a tab does for a period.
  public readonly hiddenSections = signal<readonly string[]>([]);
}

// Captures every observer the component builds so a test can fire entries at it directly; the real
// one never intersects in jsdom.
class FakeIntersectionObserver implements IntersectionObserver {
  public static instances: FakeIntersectionObserver[] = [];

  public readonly root = null;
  public readonly rootMargin: string;
  public readonly thresholds: readonly number[] = [0];
  public readonly observed: Element[] = [];
  public disconnected = false;

  public constructor(
    public readonly callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit
  ) {
    this.rootMargin = options?.rootMargin ?? '';
    FakeIntersectionObserver.instances.push(this);
  }

  public observe(target: Element): void {
    this.observed.push(target);
  }
  public unobserve(): void {
    /* no-op */
  }
  public disconnect(): void {
    this.disconnected = true;
  }
  public takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  public fire(target: Element, isIntersecting: boolean): void {
    this.callback([{ target, isIntersecting } as unknown as IntersectionObserverEntry], this);
  }
}

// Stands in for the document-resize watcher the shell installs after first paint; jsdom has no real
// implementation, so this both satisfies `typeof ResizeObserver !== 'undefined'` and lets a test fire
// the same callback the component would get from a real footer settling.
class FakeResizeObserver implements ResizeObserver {
  public static instances: FakeResizeObserver[] = [];

  public constructor(public readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }

  public observe(): void {
    /* no-op */
  }
  public unobserve(): void {
    /* no-op */
  }
  public disconnect(): void {
    /* no-op */
  }

  public trigger(): void {
    this.callback([], this);
  }
}

describe('HealthMetricsL2ShellComponent', () => {
  // Both are patched onto objects this suite does not own, so they are restored after every test.
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  const originalInnerHeight = window.innerHeight;
  let fixture: ComponentFixture<TestHostComponent>;
  let chrome: HealthMetricsChromeService;
  let fragment: BehaviorSubject<string | null>;
  let scroller: { getScrollPosition: ReturnType<typeof vi.fn>; scrollToPosition: ReturnType<typeof vi.fn> };

  function headingOf(key: string): Element {
    return fixture.nativeElement.querySelector(`#sec-test-${key}-heading`);
  }

  // Each observer is found by what it watches: the headings, or one of the two hidden sentinels.
  function latestObserver(watches: (target: Element) => boolean): FakeIntersectionObserver {
    const observer = [...FakeIntersectionObserver.instances].reverse().find((candidate) => candidate.observed.some(watches));
    if (!observer) throw new Error('no observer watches that target');
    return observer;
  }

  function spyObserver(): FakeIntersectionObserver {
    return latestObserver((target) => !target.hasAttribute('aria-hidden'));
  }

  function endObserver(): FakeIntersectionObserver {
    return latestObserver((target) => target.matches('[data-testid="test-scroll-end-sentinel"]'));
  }

  function startObserver(): FakeIntersectionObserver {
    return latestObserver((target) => target.hasAttribute('aria-hidden') && !target.matches('[data-testid="test-scroll-end-sentinel"]'));
  }

  function child(key: 'alpha' | 'beta'): TestSectionComponent {
    const index = key === 'alpha' ? 0 : 1;
    return fixture.debugElement.queryAll(By.directive(TestSectionComponent))[index].componentInstance as TestSectionComponent;
  }

  /** Every data section settling, which is what releases a held deep link. */
  function allSettle(): void {
    child('alpha').settled.emit(false);
    child('beta').settled.emit(false);
  }

  function scrollIntoView(): ReturnType<typeof vi.fn> {
    return Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>;
  }

  /** Waits out the debounce the shell puts on a new sticky offset. */
  async function offsetSettled(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, HEALTH_METRICS_L2_OFFSET_SETTLE_MS + 50));
    fixture.detectChanges();
  }

  async function flush(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function activeKey(): string | null {
    return fixture.nativeElement.querySelector('[aria-current="true"]')?.getAttribute('data-testid')?.replace('test-sub-nav-', '') ?? null;
  }

  /**
   * `initialFragment` is seeded before creation because that is when the real `ActivatedRoute`
   * replays it — the deep-link path only exists on that first emission.
   */
  async function setup(initialFragment: string | null = null, platformId?: string, dataSections: readonly string[] = DATA_SECTIONS): Promise<void> {
    fragment = new BehaviorSubject<string | null>(initialFragment);

    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        HealthMetricsChromeService,
        provideRouter([{ path: '**', component: TestSectionComponent }]),
        { provide: ViewportScroller, useValue: scroller },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        { provide: ActivatedRoute, useValue: { fragment: fragment.asObservable() } },
        ...(platformId ? [{ provide: PLATFORM_ID, useValue: platformId }] : []),
      ],
    })
      .overrideComponent(TestHostComponent, {
        set: {
          template: HOST_TEMPLATE,
          imports: [
            HealthMetricsL2SectionControlsDirective,
            HealthMetricsL2SectionDirective,
            HealthMetricsL2ShellComponent,
            TestControlComponent,
            TestSectionComponent,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(TestHostComponent);
    chrome = fixture.debugElement.injector.get(HealthMetricsChromeService);
    fixture.componentInstance.dataSections = dataSections;
    fixture.detectChanges();
    // Flushes `afterNextRender`, which is where the scroll-spy is wired up.
    await fixture.whenStable();
    fixture.detectChanges();
  }

  /** Rebuilds the fixture, for a test that needs a different URL or document at creation. */
  async function resetup(initialFragment: string | null = null, platformId?: string, dataSections?: readonly string[]): Promise<void> {
    fixture.destroy();
    TestBed.resetTestingModule();
    FakeIntersectionObserver.instances = [];
    FakeResizeObserver.instances = [];
    await setup(initialFragment, platformId, dataSections);
  }

  // jsdom lays out nothing, so the end sentinel's page-relative top is stubbed: below the fold, only
  // scrolling can reach it and both sentinels are observed; above it, neither is.
  let endSentinelTop = 0;
  function stubEndSentinelTop(px: number): void {
    endSentinelTop = px;
  }

  /** The heading band's bottom margin: everything below the top 30% of the viewport left under the header. */
  function bandBottomPx(offset: number): number {
    return Math.round(Math.max(window.innerHeight - offset, 0) * 0.7);
  }

  beforeEach(async () => {
    scroller = { getScrollPosition: vi.fn(() => [0, 640] as [number, number]), scrollToPosition: vi.fn() };
    FakeIntersectionObserver.instances = [];
    FakeResizeObserver.instances = [];
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this.matches('[data-testid$="-scroll-end-sentinel"]') ? endSentinelTop : 0;
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    stubEndSentinelTop(window.innerHeight + 50);
    // Not implemented in jsdom, and the deep-link path calls it on a real section element.
    Element.prototype.scrollIntoView = vi.fn();

    await setup();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    // The getElementById spies below would otherwise survive into the next TestBed render.
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('renders every section with its prefixed anchor id, copy and projected body', () => {
    for (const section of SECTIONS) {
      const element = fixture.nativeElement.querySelector(`[data-testid="test-section-${section.key}"]`);

      expect(element.getAttribute('id')).toBe(`sec-test-${section.key}`);
      expect(element.textContent).toContain(section.heading);
      expect(element.textContent).toContain(section.description);
    }
    expect(fixture.nativeElement.querySelector('[data-testid="test-section-beta"]').textContent).toContain('Section body');
  });

  it('holds an anchored placeholder for a section the tab projects no body for', () => {
    const gamma = fixture.nativeElement.querySelector('[data-testid="test-section-gamma"]');

    expect(gamma.textContent).toContain('Awaiting data');
    expect(gamma.textContent).not.toContain('Section body');
  });

  function byTestId(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  }

  // The design's card header: an 18px title over a one-line 12px neutral-500 description.
  it('titles each section at 18px over a 12px neutral-500 description', () => {
    const header = byTestId('test-header-alpha') as HTMLElement;

    expect(header.querySelector('h2')?.className).toContain('text-[18px]');
    for (const cls of ['text-[12px]', 'leading-[16px]', 'text-gray-500']) expect(header.querySelector('p')?.className).toContain(cls);
    expect(header.firstElementChild?.className).toContain('flex-[1_1_260px]');
  });

  it('projects a tab’s header controls on the right of its section’s header only', () => {
    const controls = byTestId('test-controls-alpha') as HTMLElement;

    expect(controls.parentElement).toBe(byTestId('test-header-alpha'));
    expect(controls.querySelector('[data-testid="test-alpha-control"]')).not.toBeNull();
    for (const cls of ['gap-[10px]', 'flex-wrap', 'max-[640px]:has-[lfx-ui-select]:w-full']) expect(controls.className).toContain(cls);
    expect(byTestId('test-controls-beta')).toBeNull();
  });

  it('renders a caution as a warning note and a verdict as its labelled note', () => {
    expect(byTestId('test-note-alpha')?.querySelector('[data-testid="health-metrics-footnote-note"]')?.className).toContain('bg-ui-warning-50');
    expect(byTestId('test-note-beta')?.textContent).toContain('Healthy:');
    expect(byTestId('test-note-beta')?.textContent).toContain('Beta note');
  });

  // A note explains a body, so a section still awaiting data shows neither.
  it('hides the note of a section awaiting data', () => {
    expect(byTestId('test-note-gamma')).toBeNull();
    expect(byTestId('test-section-gamma')?.textContent).not.toContain('Gamma note');
  });

  // The design's Provisional badge: a small subtle warning badge with a keyboard-reachable tooltip.
  it('badges only a provisional heading, with its tooltip', () => {
    const badge = byTestId('test-heading-badge-beta') as HTMLElement;

    expect(badge.textContent?.trim()).toBe('Provisional');
    for (const cls of ['bg-ui-warning-100', 'text-ui-warning-700']) expect(badge.className).toContain(cls);
    expect(badge.className).not.toContain('uppercase');
    expect(badge.getAttribute('tabindex')).toBe('0');
    expect(badge.getAttribute('role')).toBe('img');
    expect(badge.getAttribute('aria-label')).toBe('Provisional');
    // The tooltip describes the badge, so the tip is announced once, after the name.
    const describedBy = badge.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent?.trim()).toBe('Figures are preliminary and not yet reconciled with finance, so they may change.');
    expect(byTestId('test-heading-badge-alpha')).toBeNull();
  });

  it('labels the sub-nav and starts with the first section active', () => {
    expect(fixture.nativeElement.querySelector('[data-testid="test-sub-nav"]').getAttribute('aria-label')).toBe('Test sections');
    expect(activeKey()).toBe('alpha');
  });

  // The design scrolls the page beside the sticky sub-nav; an inner scroller would nest a scrollbar and pin the footer.
  it('lets the page scroll the sections rather than an inner pane', () => {
    const column = fixture.nativeElement.querySelector('[data-testid="health-metrics-test-page"]').lastElementChild as HTMLElement;

    expect(column.className).not.toMatch(/overflow-y-auto|lg:h-/);
    expect(column.style.getPropertyValue('--l2-panes-height')).toBe('');
  });

  it('lands a picked section just below the sticky header, and pins the nav 8px lower', () => {
    const alpha = fixture.nativeElement.querySelector('[data-testid="test-section-alpha"]') as HTMLElement;

    const column = alpha.parentElement as HTMLElement;

    // The header sticks at every width, so the margin applies at every width, reading the offset the column carries.
    expect(alpha.className).toContain('scroll-mt-[var(--l2-sticky-top)]');
    expect(alpha.className).not.toContain('lg:scroll-mt');
    expect(column.style.getPropertyValue('--l2-sticky-top')).toBe(`${chrome.stickyTopPx()}px`);
    expect(fixture.nativeElement.querySelector('lfx-health-metrics-l2-sub-nav').style.getPropertyValue('--hmn-top')).toBe(`${chrome.stickyTopPx() + 8}px`);

    chrome.headerHeightPx.set(120);
    fixture.detectChanges();

    expect(column.style.getPropertyValue('--l2-sticky-top')).toBe(`${chrome.stickyTopPx()}px`);
  });

  it('leaves the scroll spy alone when a document resize keeps the sections below the fold', async () => {
    const spyBefore = spyObserver();

    // Sections settling after first paint; the end sentinel still starts below the first screen.
    stubEndSentinelTop(window.innerHeight + 90);
    FakeResizeObserver.instances[0].trigger();
    // The debounced subscriber runs on a real timer; 200ms clears the 150ms debounceTime with margin.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await flush();

    expect(spyObserver()).toBe(spyBefore);
  });

  it('rebuilds the scroll spy when a document resize pushes the sections past the fold', async () => {
    // Starts with the sections ending above the fold, so only the heading observer exists.
    stubEndSentinelTop(0);
    await resetup();

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    const spyBefore = spyObserver();

    stubEndSentinelTop(window.innerHeight * 3);
    FakeResizeObserver.instances[0].trigger();
    // 200ms clears the 150ms debounceTime with margin.
    await new Promise((resolve) => setTimeout(resolve, 200));
    await flush();

    // The rebuild tears down the heading observer and creates a new heading observer plus the start
    // and end sentinel observers, now that only scrolling can reach the end.
    expect(spyObserver()).not.toBe(spyBefore);
    expect(FakeIntersectionObserver.instances).toHaveLength(4);
  });

  it('observes each section heading below the measured sticky header', () => {
    const observer = spyObserver();

    expect(observer.observed).toHaveLength(SECTIONS.length);
    expect(observer.rootMargin).toBe(`-${chrome.stickyTopPx()}px 0px -${bandBottomPx(chrome.stickyTopPx())}px 0px`);
  });

  // A percentage bottom margin is of the whole viewport, so on a short window it would close the band
  // below the header entirely; a pixel band keeps the top 30% of what is left open.
  it('keeps the band open on a short window, and resizes it with the viewport', async () => {
    const offset = chrome.stickyTopPx();
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 400 });
    const before = spyObserver();

    window.dispatchEvent(new Event('resize'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await flush();

    expect(before.disconnected).toBe(true);
    expect(spyObserver().rootMargin).toBe(`-${offset}px 0px -${Math.round((400 - offset) * 0.7)}px 0px`);
  });

  it('rebuilds the observer once the re-measured sticky header settles, not on every frame of its animation', async () => {
    const before = spyObserver();

    chrome.headerHeightPx.set(128);
    fixture.detectChanges();
    chrome.headerHeightPx.set(120);
    fixture.detectChanges();
    expect(before.disconnected).toBe(false);

    await offsetSettled();

    expect(before.disconnected).toBe(true);
    const rebuilt = spyObserver();
    expect(rebuilt.rootMargin).toBe(`-136px 0px -${bandBottomPx(136)}px 0px`);

    // The same height again leaves the rebuilt observer alone.
    chrome.headerHeightPx.set(120);
    fixture.detectChanges();
    await offsetSettled();
    expect(rebuilt.disconnected).toBe(false);
  });

  it('keeps a jump waiting through an offset change that is not the header compacting', async () => {
    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-gamma"]').click();
    fixture.detectChanges();

    chrome.headerHeightPx.set(chrome.headerHeightPx() + 10);
    fixture.detectChanges();
    await offsetSettled();
    expect(scrollIntoView()).toHaveBeenCalledTimes(1);

    chrome.headerHeightPx.set(chrome.headerHeightPx() - 50);
    fixture.detectChanges();
    await offsetSettled();
    expect(scrollIntoView()).toHaveBeenCalledTimes(2);
  });

  it('lets the reader take over a deep link jump after the link is released', async () => {
    fragment.next('gamma');
    allSettle();
    await flush();
    const jumps = scrollIntoView().mock.calls.length;

    window.dispatchEvent(new WheelEvent('wheel'));
    chrome.headerHeightPx.set(chrome.headerHeightPx() - 40);
    fixture.detectChanges();
    await offsetSettled();

    expect(scrollIntoView()).toHaveBeenCalledTimes(jumps);
  });

  it('drops a jump the reader takes over before the header settles', async () => {
    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-gamma"]').click();
    fixture.detectChanges();

    window.dispatchEvent(new WheelEvent('wheel'));
    chrome.headerHeightPx.set(chrome.headerHeightPx() - 40);
    fixture.detectChanges();
    await offsetSettled();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  it('leaves a jump that has already landed alone when the header compacts later', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-gamma"]').click();
    fixture.detectChanges();

    now.mockReturnValue(1_000 + HEALTH_METRICS_L2_JUMP_REAIM_MS + 1);
    chrome.headerHeightPx.set(chrome.headerHeightPx() - 40);
    fixture.detectChanges();
    await offsetSettled();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('re-aims a section jump when the header compacts on its way, but not when it grows back', async () => {
    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-gamma"]').click();
    fixture.detectChanges();
    expect(scrollIntoView()).toHaveBeenCalledTimes(1);

    chrome.headerHeightPx.set(chrome.headerHeightPx() - 40);
    fixture.detectChanges();
    await offsetSettled();
    expect(scrollIntoView()).toHaveBeenCalledTimes(2);

    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-beta"]').click();
    fixture.detectChanges();
    chrome.headerHeightPx.set(chrome.headerHeightPx() + 40);
    fixture.detectChanges();
    await offsetSettled();
    expect(scrollIntoView()).toHaveBeenCalledTimes(3);
  });

  it('lights exactly one item, the topmost intersecting heading', () => {
    const observer = spyObserver();

    observer.fire(headingOf('gamma'), true);
    observer.fire(headingOf('beta'), true);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[aria-current="true"]')).toHaveLength(1);
    expect(activeKey()).toBe('beta');

    // Scrolling the earlier heading out hands the highlight to the next one down, not to nothing.
    observer.fire(headingOf('beta'), false);
    fixture.detectChanges();
    expect(activeKey()).toBe('gamma');
  });

  it('keeps the last active item when nothing is intersecting mid-scroll', () => {
    const observer = spyObserver();

    observer.fire(headingOf('beta'), true);
    fixture.detectChanges();
    observer.fire(headingOf('beta'), false);
    fixture.detectChanges();

    expect(activeKey()).toBe('beta');
  });

  it('follows a section fragment, and ignores one that is not a section', () => {
    const scrollIntoViewSpy = vi.fn();
    vi.spyOn(document, 'getElementById').mockReturnValue({ scrollIntoView: scrollIntoViewSpy } as unknown as HTMLElement);

    fragment.next('beta');
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });

    // The allowlist is what keeps an arbitrary fragment from driving the rail.
    fragment.next('sec-test-beta');
    fragment.next('delta');
    fragment.next(null);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1);
  });

  it('hides a section the tab hides, drops its sub-nav item, ignores a link to it, and shows it again', () => {
    const scrollIntoViewSpy = vi.fn();
    vi.spyOn(document, 'getElementById').mockReturnValue({ scrollIntoView: scrollIntoViewSpy } as unknown as HTMLElement);

    fixture.componentInstance.hiddenSections.set(['gamma']);
    fixture.detectChanges();
    // Kept mounted, so it can still report and the scroll spy keeps its heading.
    expect(byTestId('test-section-gamma')?.classList).toContain('hidden');
    expect(byTestId('test-section-gamma')?.classList).not.toContain('flex');
    expect(byTestId('test-sub-nav-gamma')).toBeNull();
    expect(byTestId('test-sub-nav-beta')).not.toBeNull();

    fragment.next('gamma');
    fixture.detectChanges();
    expect(activeKey()).toBe('alpha');
    expect(scrollIntoViewSpy).not.toHaveBeenCalled();

    fixture.componentInstance.hiddenSections.set([]);
    fixture.detectChanges();
    expect(byTestId('test-section-gamma')?.classList).toContain('flex');
    expect(byTestId('test-section-gamma')?.classList).not.toContain('hidden');
    expect(byTestId('test-sub-nav-gamma')).not.toBeNull();
  });

  it('scrolls to the section the sub-nav emits', () => {
    const scrollIntoViewSpy = vi.fn();
    const focusSpy = vi.fn();
    vi.spyOn(document, 'getElementById').mockReturnValue({ scrollIntoView: scrollIntoViewSpy, focus: focusSpy } as unknown as HTMLElement);

    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-gamma"]').click();
    fixture.detectChanges();

    expect(activeKey()).toBe('gamma');
    expect(scrollIntoViewSpy).toHaveBeenCalledOnce();
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('scrolls to a fragment that was already in the URL before the sections existed', async () => {
    await resetup('gamma');

    expect(activeKey()).toBe('gamma');
    // The fragment emits before the view exists, so this only happens if the deep link is replayed
    // after render.
    expect(scrollIntoView()).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('lights the last section when the end sentinel is reached', () => {
    const sentinel = fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]');

    expect(endObserver().observed).toEqual([sentinel]);

    endObserver().fire(sentinel, true);
    fixture.detectChanges();

    // The last section is too short for its heading to reach the activation band, so the sentinel is
    // the only thing that can activate it.
    expect(activeKey()).toBe('gamma');
  });

  // A jump straight back to the top (Home, or an instant scroll) never sweeps the first heading through the band.
  it('lights the first section when the start sentinel comes back into view below the header', () => {
    endObserver().fire(fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]'), true);
    fixture.detectChanges();
    expect(activeKey()).toBe('gamma');

    const start = startObserver();
    expect(start.rootMargin).toBe(`-${chrome.stickyTopPx()}px 0px 0px 0px`);
    start.fire(start.observed[0], true);
    fixture.detectChanges();

    expect(activeKey()).toBe('alpha');
  });

  // A tab can hide its first or last section for a period (Events hides its forecast, its first section, in a past year).
  it('starts on, and returns to, the first and last sections still on the page, never a hidden one', () => {
    fixture.componentInstance.hiddenSections.set(['alpha']);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');

    fixture.componentInstance.hiddenSections.set(['alpha', 'gamma']);
    fixture.detectChanges();
    endObserver().fire(fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]'), true);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');

    fixture.componentInstance.hiddenSections.set(['alpha']);
    fixture.detectChanges();
    const start = startObserver();
    start.fire(start.observed[0], true);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');
  });

  it('keeps the active section when another one is hidden', () => {
    endObserver().fire(fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]'), true);
    fixture.detectChanges();
    expect(activeKey()).toBe('gamma');

    fixture.componentInstance.hiddenSections.set(['alpha']);
    fixture.detectChanges();
    expect(activeKey()).toBe('gamma');
  });

  it('lights the first section again when the tab shows it while the reader is at the top', () => {
    fixture.componentInstance.hiddenSections.set(['alpha']);
    fixture.detectChanges();
    const start = startObserver();
    start.fire(start.observed[0], true);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');

    fixture.componentInstance.hiddenSections.set([]);
    fixture.detectChanges();
    expect(activeKey()).toBe('alpha');
  });

  it('moves to the section now last when the tab hides the last one while the reader is at the bottom', () => {
    endObserver().fire(fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]'), true);
    fixture.detectChanges();
    expect(activeKey()).toBe('gamma');

    fixture.componentInstance.hiddenSections.set(['gamma']);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');
  });

  // A sentinel can stay in view after the heading spy has moved the nav on.
  it('keeps the section the heading spy lit while the end sentinel is in view and the tab hides the first one', () => {
    endObserver().fire(fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]'), true);
    spyObserver().fire(headingOf('beta'), true);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');

    fixture.componentInstance.hiddenSections.set(['alpha']);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');
  });

  it('keeps the section the heading spy lit while the start sentinel is in view and the tab hides the last one', () => {
    const start = startObserver();
    start.fire(start.observed[0], true);
    spyObserver().fire(headingOf('beta'), true);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');

    fixture.componentInstance.hiddenSections.set(['gamma']);
    fixture.detectChanges();
    expect(activeKey()).toBe('beta');
  });

  it('drops a held deep link when the tab hides its section before the next read settles', async () => {
    await resetup('gamma');
    expect(activeKey()).toBe('gamma');

    fixture.componentInstance.hiddenSections.set(['gamma']);
    fixture.detectChanges();
    scrollIntoView().mockClear();
    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).not.toHaveBeenCalled();
    expect(activeKey()).toBe('alpha');

    // Released, so showing the section again and settling the last read does not jump back to it.
    fixture.componentInstance.hiddenSections.set([]);
    child('alpha').settled.emit(false);
    await flush();
    expect(scrollIntoView()).not.toHaveBeenCalled();
    expect(activeKey()).toBe('alpha');
  });

  // The page can still scroll here, on the footer alone; the sentinels are skipped all the same.
  it('skips the sentinels while the sections end above the fold', async () => {
    stubEndSentinelTop(window.innerHeight - 100);
    await resetup();

    // Otherwise the end sentinel intersects from first paint and pins the rail to the last section.
    expect(FakeIntersectionObserver.instances).toHaveLength(1);
  });

  it('re-runs the deep-link scroll only once the settled section has painted', async () => {
    await resetup('gamma');

    scrollIntoView().mockClear();
    child('beta').settled.emit(false);

    // Scrolling in the emitting turn would read the offsets from before the rows were laid out.
    expect(scrollIntoView()).not.toHaveBeenCalled();

    await flush();
    expect(scrollIntoView()).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
  });

  it('observes the end sentinel once a settled section pushes it past the fold', async () => {
    // Short placeholder sections can leave the first pass ending above the fold.
    stubEndSentinelTop(0);
    await resetup();

    expect(FakeIntersectionObserver.instances).toHaveLength(1);

    stubEndSentinelTop(window.innerHeight * 3);
    child('beta').settled.emit(false);
    await flush();

    const sentinel = fixture.nativeElement.querySelector('[data-testid="test-scroll-end-sentinel"]');
    expect(endObserver().observed).toEqual([sentinel]);
  });

  it('drops a pending deep link once the user picks a section themselves', async () => {
    await resetup('gamma');

    fixture.nativeElement.querySelector('[data-testid="test-sub-nav-beta"]').click();
    fixture.detectChanges();
    child('beta').settled.emit(false);
    await flush();

    // The deep link resolving late would otherwise drag the page back off the section just picked.
    expect(activeKey()).toBe('beta');
  });

  // Bound on the window, so each one must still land when it is dispatched deep inside a section —
  // which is where a reader's wheel, touch or keypress actually originates.
  it.each(['wheel', 'touchmove', 'keydown'])('drops a pending deep link on a reader %s inside a section', async (type) => {
    await resetup('gamma');

    scrollIntoView().mockClear();
    const intent = type === 'keydown' ? new KeyboardEvent(type, { key: 'PageDown', bubbles: true }) : new Event(type, { bubbles: true });
    headingOf('alpha').dispatchEvent(intent);

    child('beta').settled.emit(false);
    await flush();

    // A read that fails and later succeeds would otherwise drag the page back to the linked anchor.
    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  // Every keystroke in the app shell bubbles to the window, so an unfiltered handler would drop the
  // deep link on a Tab press.
  it('keeps a pending deep link through a keystroke that does not scroll', async () => {
    await resetup('gamma');

    scrollIntoView().mockClear();
    headingOf('alpha').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));

    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // A row binds `keydown.space` and calls `preventDefault()` on it — that key opened a drawer, it
  // did not move the page, so the deep link must survive it.
  it('keeps a pending deep link through a space that a row has already handled', async () => {
    await resetup('gamma');

    scrollIntoView().mockClear();
    const heading = headingOf('alpha');
    heading.addEventListener('keydown', (event: Event) => event.preventDefault(), { once: true });
    heading.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));

    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // Space and the arrow keys type or move a caret inside a field, and Space on a button activates
  // it without marking the event defaultPrevented; none of them scrolls.
  it.each([
    ['an input', () => document.createElement('input')],
    ['a button', () => document.createElement('button')],
    [
      'a contentEditable element',
      () => {
        const host = document.createElement('div');
        host.contentEditable = 'true';
        // jsdom does not derive `isContentEditable` from the attribute.
        Object.defineProperty(host, 'isContentEditable', { value: true });
        return host;
      },
    ],
  ])('keeps a pending deep link through a space typed into %s', async (_label, makeTarget) => {
    await resetup('gamma');

    scrollIntoView().mockClear();
    const target = makeTarget();
    document.body.appendChild(target);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    target.remove();

    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // Fake timers cover only the arm-and-wait: `whenStable` below needs the real scheduler.
  it('lets a pending deep link expire rather than scrolling into a read that never settles', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fragment.next('gamma');
    vi.advanceTimersByTime(HEALTH_METRICS_L2_PENDING_SECTION_TTL_MS + 1);
    vi.useRealTimers();

    scrollIntoView().mockClear();
    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  it('restarts the deadline on the next fragment rather than letting the first one fire', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fragment.next('gamma');
    vi.advanceTimersByTime(HEALTH_METRICS_L2_PENDING_SECTION_TTL_MS - 1000);
    fragment.next('beta');
    // Past the first fragment's deadline, well inside the second's.
    vi.advanceTimersByTime(2000);
    vi.useRealTimers();

    scrollIntoView().mockClear();
    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // A page clamp re-reads without ever settling the first read, so the deadline has to restart
  // against the new read rather than expiring on the fragment that armed it.
  it('restarts the deadline when a section reports a fresh read', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fragment.next('gamma');
    vi.advanceTimersByTime(HEALTH_METRICS_L2_PENDING_SECTION_TTL_MS - 1000);
    child('beta').reading.emit();
    // Past the deadline the fragment armed, well inside the one the read restarted.
    vi.advanceTimersByTime(2000);
    vi.useRealTimers();

    scrollIntoView().mockClear();
    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // Whichever section settles first, the other is still loading and owns releasing the key.
  it.each([
    ['alpha', 'beta'],
    ['beta', 'alpha'],
  ] as const)('re-anchors a pending deep link when %s settles, and again when %s settles last', async (first, last) => {
    fragment.next('gamma');
    scrollIntoView().mockClear();

    child(first).settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);

    child(last).settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(2);

    // Every data section has settled, so the key is released: a further settle does not re-scroll.
    child(first).settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(2);
  });

  it('scrolls to the section a cross-link emits, and drops the pending deep link', async () => {
    fragment.next('gamma');
    scrollIntoView().mockClear();

    child('alpha').sectionPicked.emit('beta');
    await flush();

    expect(activeKey()).toBe('beta');
    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.getAttribute('data-testid')).toBe('test-section-beta');
    expect(document.activeElement?.getAttribute('aria-labelledby')).toBe(document.querySelector('[data-testid="test-section-beta"] h2')?.id);

    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // Only Space is swallowed by a button. Activating a filter is exactly when a reader scrolls on,
  // so every other scroll key still counts with that button focused.
  it('drops a pending deep link on a PageDown pressed with a button focused', async () => {
    fragment.next('gamma');
    fixture.detectChanges();

    scrollIntoView().mockClear();
    const target = document.createElement('button');
    document.body.appendChild(target);
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    target.remove();

    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  // Every read restarts the deadline, and each restart arms again. Without the guard in
  // `observeReaderIntent` those arms would stack a fresh handler on each stream every time.
  it('registers the reader-intent listeners once across repeated arms', async () => {
    const addEventListener = vi.spyOn(window, 'addEventListener');
    fragment.next('gamma');
    fixture.detectChanges();

    // Two further reads starting, each re-arming the key already pending.
    child('beta').reading.emit();
    fixture.detectChanges();
    child('beta').reading.emit();
    await flush();

    for (const type of ['wheel', 'touchmove', 'keydown']) {
      expect(addEventListener.mock.calls.filter(([registered]) => registered === type)).toHaveLength(1);
    }
  });

  // The handlers sit on three of the browser's hottest event streams, so a settled read has to
  // give them back rather than leave them running for the rest of the page's life.
  // The release scrolls to the section, and that jump keeps them until its re-aim window closes.
  it('unregisters the reader-intent listeners once every section has settled and the jump has landed', async () => {
    const removeEventListener = vi.spyOn(window, 'removeEventListener');
    fragment.next('gamma');
    fixture.detectChanges();

    allSettle();
    await flush();
    await new Promise((resolve) => setTimeout(resolve, HEALTH_METRICS_L2_JUMP_REAIM_MS + 50));

    for (const type of ['wheel', 'touchmove', 'keydown']) expect(removeEventListener).toHaveBeenCalledWith(type, expect.any(Function));
  });

  // The listeners are registered per arm: registering them once at construction left a link armed
  // after the first settle with nothing but the TTL protecting it.
  it('cancels a deep link armed after an earlier read has already settled', async () => {
    child('beta').settled.emit(false);
    await flush();

    // A filter change starts a fresh read, which is what lets the next fragment arm again.
    child('beta').reading.emit();
    fixture.detectChanges();
    fragment.next('gamma');
    fixture.detectChanges();

    scrollIntoView().mockClear();
    headingOf('alpha').dispatchEvent(new Event('wheel', { bubbles: true }));

    child('beta').settled.emit(false);
    await flush();

    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  // A tab of placeholders has nothing to settle, so only the first render can land the link.
  it('replays an initial fragment once for a tab with no data sections', async () => {
    await resetup('gamma', undefined, []);

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);

    // Released straight after that replay: a later settle finds no held key to scroll back to.
    fixture.debugElement.query(By.directive(HealthMetricsL2ShellComponent)).componentInstance.sectionSettled('alpha');
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  it('schedules no expiry timer on the server, where the deep link is never replayed', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    await resetup('gamma', 'server');

    // A pending Node timer would hold the SSR render open for the whole TTL.
    expect(setTimeoutSpy).not.toHaveBeenCalledWith(expect.any(Function), HEALTH_METRICS_L2_PENDING_SECTION_TTL_MS);
  });

  it('does not hold a fragment that arrives after every section has settled', async () => {
    allSettle();
    await flush();

    scrollIntoView().mockClear();
    fragment.next('gamma');
    fixture.detectChanges();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);

    child('beta').reading.emit();
    child('beta').settled.emit(false);
    await flush();

    // The anchors are stable by now, so the next filter change must not re-scroll to the fragment.
    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
  });

  // The first full settle must not be the last: a period change re-reads each section, so a fragment
  // arriving during that reflow needs the same hold the first load gets.
  it.each(['alpha', 'beta'] as const)('holds a fragment that arrives while a later %s read is in flight', async (key) => {
    allSettle();
    await flush();

    child(key).reading.emit();
    fixture.detectChanges();

    scrollIntoView().mockClear();
    fragment.next('gamma');
    fixture.detectChanges();

    expect(scrollIntoView()).toHaveBeenCalledTimes(1);

    child(key).settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(2);

    // The key is released now, so a later settle is not another yank back to the anchor.
    child(key).settled.emit(false);
    await flush();

    expect(scrollIntoView()).toHaveBeenCalledTimes(2);
  });

  it('keeps a reloading section at its height until the result has painted', async () => {
    const section = fixture.nativeElement.querySelector('#sec-test-alpha') as HTMLElement;
    Object.defineProperty(section, 'offsetHeight', { configurable: true, value: 480 });

    child('alpha').reading.emit();
    expect(section.style.minHeight).toBe('480px');

    child('alpha').settled.emit(false);
    await flush();
    expect(section.style.minHeight).toBe('');
  });

  it('keeps the height a newer read re-held before the settled result painted', async () => {
    const section = fixture.nativeElement.querySelector('#sec-test-alpha') as HTMLElement;
    Object.defineProperty(section, 'offsetHeight', { configurable: true, value: 480 });

    child('alpha').reading.emit();
    child('alpha').settled.emit(false);
    child('alpha').reading.emit();
    await flush();

    expect(section.style.minHeight).toBe('480px');
  });

  it('keeps a section at its height until every read rendering in it has painted', async () => {
    const shell = fixture.debugElement.query(By.directive(HealthMetricsL2ShellComponent)).componentInstance as HealthMetricsL2ShellComponent;
    const section = fixture.nativeElement.querySelector('#sec-test-alpha') as HTMLElement;
    Object.defineProperty(section, 'offsetHeight', { configurable: true, value: 480 });

    shell.sectionReading('alpha');
    shell.sectionReading('alpha-bridge', 'alpha');
    shell.sectionSettled('alpha');
    await flush();
    expect(section.style.minHeight).toBe('480px');

    shell.sectionSettled('alpha-bridge', false, 'alpha');
    await flush();
    expect(section.style.minHeight).toBe('');
  });

  describe('empty sections', () => {
    function query(testId: string): HTMLElement | null {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
    }

    function shell(): HealthMetricsL2ShellComponent {
      return fixture.debugElement.query(By.directive(HealthMetricsL2ShellComponent)).componentInstance as HealthMetricsL2ShellComponent;
    }

    it('swaps a section that settled empty for the compact empty state, hiding its body, controls, note and sub-nav note', async () => {
      child('alpha').settled.emit(true);
      child('beta').settled.emit(false);
      await flush();

      expect(query('test-section-empty-alpha')?.textContent).toContain('Nothing recorded yet');
      expect(query('test-section-empty-alpha')?.textContent).toContain('This fills in once the foundation has an event on the calendar.');
      expect(query('test-section-alpha')?.querySelector('lfx-test-section')?.parentElement?.className).toContain('hidden');
      expect(query('test-note-alpha')).toBeNull();
      expect(query('test-controls-alpha')?.className).toContain('hidden');
      expect(query('test-sub-nav-alpha-note')).toBeNull();
      expect(query('test-sub-nav-beta-note')).not.toBeNull();
      expect(query('test-section-empty-beta')).toBeNull();
      expect(query('test-blank')).toBeNull();
    });

    it('brings the body back while the section reads again', async () => {
      child('alpha').settled.emit(true);
      await flush();
      child('alpha').reading.emit();
      await flush();

      expect(query('test-section-empty-alpha')).toBeNull();
    });

    it('replaces the tab with its blank card once every data section settles empty, worded for the period', async () => {
      child('alpha').settled.emit(true);
      child('beta').settled.emit(true);
      await flush();

      expect(query('test-blank')?.querySelector('h2')?.textContent).toBe('No event data yet');
      expect(query('test-blank-lead')?.textContent).toBe(BLANK.lead);
      expect(query('health-metrics-test-page')?.className).toContain('hidden');

      chrome.selectedRange.set('COMPLETED_YEAR');
      await flush();

      const year = new Date().getFullYear() - 1;
      expect(query('test-blank')?.querySelector('h2')?.textContent).toBe(`No event data for ${year}`);
      expect(query('test-blank-lead')?.textContent).toBe(`No event activity was recorded for the foundation in ${year}.`);
      expect(query('test-section-empty-alpha')?.textContent).toContain(`Nothing in ${year}`);
    });

    it('leaves out a section with no verdict, but needs at least one empty one', async () => {
      child('alpha').settled.emit(null);
      child('beta').settled.emit(true);
      await flush();

      expect(query('test-blank')).not.toBeNull();
      expect(query('test-section-empty-alpha')).toBeNull();

      child('beta').settled.emit(null);
      await flush();

      expect(query('test-blank')).toBeNull();
    });

    it('keeps the tab while any data section is unsettled or has data', async () => {
      child('alpha').settled.emit(true);
      await flush();
      expect(query('test-blank')).toBeNull();

      child('beta').settled.emit(false);
      await flush();
      expect(query('test-blank')).toBeNull();
    });

    it('keeps the tab while a read outside the listed data sections has data', async () => {
      shell().sectionReading('alpha-extra', 'alpha');
      child('alpha').settled.emit(true);
      child('beta').settled.emit(true);
      await flush();
      expect(query('test-blank')).toBeNull();

      shell().sectionSettled('alpha-extra', false, 'alpha');
      await flush();
      expect(query('test-blank')).toBeNull();
    });

    it('empties a section only once every read rendering in it has settled empty', async () => {
      shell().sectionReading('alpha');
      shell().sectionReading('alpha-bridge', 'alpha');
      shell().sectionSettled('alpha', true);
      await flush();
      expect(query('test-section-empty-alpha')).toBeNull();

      shell().sectionSettled('alpha-bridge', true, 'alpha');
      await flush();
      expect(query('test-section-empty-alpha')).not.toBeNull();
    });
  });

  describe('scroll position across query-only navigations', () => {
    // TestBed never starts the router's scroller, so this emits the `Scroll` it sends once a navigation ends.
    async function navigateThenRouterScroll(url: string, beforeScroll?: () => void): Promise<void> {
      const router = TestBed.inject(Router);
      const done = firstValueFrom(router.events.pipe(filter((event) => event instanceof NavigationEnd || event instanceof NavigationSkipped)));
      await router.navigateByUrl(url);
      beforeScroll?.();
      (router.events as unknown as Subject<Scroll>).next(new Scroll(await done, null, null));
      await Promise.resolve();
    }

    beforeEach(async () => {
      await TestBed.inject(Router).navigateByUrl('/health?tab=1');
      scroller.scrollToPosition.mockClear();
    });

    it('puts the page back where it was when only the query string changes', async () => {
      await navigateThenRouterScroll('/health?tab=1&filter=lapsed');

      expect(scroller.scrollToPosition).toHaveBeenCalledWith([0, 640], { behavior: 'instant' });
    });

    it('puts the page back when a write restates the current URL', async () => {
      await navigateThenRouterScroll('/health?tab=1');

      expect(scroller.scrollToPosition).toHaveBeenCalledWith([0, 640], { behavior: 'instant' });
    });

    it('leaves the router to scroll a path change to the top', async () => {
      await navigateThenRouterScroll('/other');

      expect(scroller.scrollToPosition).not.toHaveBeenCalled();
    });

    it('replays a section jump the router scroll cut short, after putting the page back', async () => {
      // As the "Never attended" drill-down does once its filter write resolves.
      await navigateThenRouterScroll('/health?tab=1&filter=never', () => {
        child('alpha').sectionPicked.emit('beta');
        scrollIntoView().mockClear();
      });

      expect(scroller.scrollToPosition).toHaveBeenCalledWith([0, 640], { behavior: 'instant' });
      expect(scrollIntoView()).toHaveBeenCalledTimes(1);
      expect(scrollIntoView().mock.contexts[0]).toBe(fixture.nativeElement.querySelector('#sec-test-beta'));
      expect(scroller.scrollToPosition.mock.invocationCallOrder[0]).toBeLessThan(scrollIntoView().mock.invocationCallOrder[0]);
    });
  });

  it('disconnects every observer on destroy', () => {
    const heading = spyObserver();
    const start = startObserver();
    const end = endObserver();

    fixture.destroy();

    expect(heading.disconnected).toBe(true);
    expect(start.disconnected).toBe(true);
    expect(end.disconnected).toBe(true);
  });
});
