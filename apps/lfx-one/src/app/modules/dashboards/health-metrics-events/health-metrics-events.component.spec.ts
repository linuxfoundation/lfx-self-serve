// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, model, output, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { HEALTH_METRICS_EVENTS_AT_A_GLANCE_UNMEASURED, HEALTH_METRICS_EVENTS_SECTIONS } from '@lfx-one/shared/constants';
import { AnalyticsService } from '@services/analytics.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { BehaviorSubject, NEVER, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HealthMetricsChromeService } from '../health-metrics-gate/health-metrics-chrome.service';
import { EventsAtAGlanceComponent } from './components/events-at-a-glance/events-at-a-glance.component';
import { EventsGeographyComponent } from './components/events-geography/events-geography.component';
import { EventsOrganizationsComponent } from './components/events-organizations/events-organizations.component';
import { EventsPastEventsComponent } from './components/events-past-events/events-past-events.component';
import { EventsRegistrationForecastComponent } from './components/events-registration-forecast/events-registration-forecast.component';
import { EventsRegistrationsGrowthComponent } from './components/events-registrations-growth/events-registrations-growth.component';
import { EventsRevenueComponent } from './components/events-revenue/events-revenue.component';
import { EventsSpeakersComponent } from './components/events-speakers/events-speakers.component';
import { EventsSponsorshipComponent } from './components/events-sponsorship/events-sponsorship.component';
import { HealthMetricsEventsComponent } from './health-metrics-events.component';

import type { HealthMetricsEventsAtAGlance, HealthMetricsEventsAtAGlanceStatus, HealthMetricsEventsForecastPicker } from '@lfx-one/shared/interfaces';

const GLANCE: HealthMetricsEventsAtAGlance = { periods: [], upcomingEvents: 4, upcomingEventsAnyYear: 4, hasEvents: true };

/** Stands in for the at-a-glance section, whose projection its own spec covers; the test reads its inputs. */
@Component({ selector: 'lfx-events-at-a-glance', template: '<div data-testid="events-kpi-stub"></div>' })
class AtAGlanceStubComponent {
  public readonly glance = input.required<HealthMetricsEventsAtAGlance>();
  public readonly status = input.required<HealthMetricsEventsAtAGlanceStatus>();
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for the forecast section, whose reads its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-registration-forecast', template: '<div data-testid="events-forecast-stub"></div>' })
class ForecastStubComponent {
  public readonly pickedEventId = input<string | null>(null);
  public readonly countsChange = output<string>();
  public readonly pickerChange = output<HealthMetricsEventsForecastPicker>();
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Past events, whose reads its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-past-events', template: '<div data-testid="events-past-stub"></div>' })
class PastStubComponent {
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Registrations & growth, whose read its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-registrations-growth', template: '<div data-testid="events-reg-stub"></div>' })
class RegistrationsGrowthStubComponent {
  public readonly metric = input<string>('registrations');
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Revenue, whose read its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-revenue', template: '<div data-testid="events-rev-stub"></div>' })
class RevenueStubComponent {
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Sponsorship, whose read its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-sponsorship', template: '<div data-testid="events-spon-stub"></div>' })
class SponsorshipStubComponent {
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Speakers & proposals, whose read its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-speakers', template: '<div data-testid="events-spk-stub"></div>' })
class SpeakersStubComponent {
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Companies at events, whose read its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-organizations', template: '<div data-testid="events-orgs-stub"></div>' })
class OrganizationsStubComponent {
  public readonly segment = model<string>('all');
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

/** Stands in for Geographic distribution, whose read its own spec covers; the test drives its outputs. */
@Component({ selector: 'lfx-events-geography', template: '<div data-testid="events-geo-stub"></div>' })
class GeographyStubComponent {
  public readonly settled = output<boolean | null>();
  public readonly reading = output<void>();
}

// Covers only what Events wires into the shell: its copy, section bodies and sub-nav. The scroll-spy
// and deep-link behaviour is the shell's own spec.
describe('HealthMetricsEventsComponent', () => {
  const originalScrollIntoView = Element.prototype.scrollIntoView;
  let fixture: ComponentFixture<HealthMetricsEventsComponent>;
  let getEventsAtAGlance: ReturnType<typeof vi.fn>;
  let selectedFoundation: ReturnType<typeof signal<{ slug: string } | null>>;

  async function setup(
    initialFragment: string | null = null,
    glance: HealthMetricsEventsAtAGlance | Error | Observable<never> = GLANCE,
    initialSlug: string | null = 'acme',
    queryParams: Record<string, string> = {}
  ): Promise<void> {
    getEventsAtAGlance = vi.fn().mockReturnValue(read(glance));
    selectedFoundation = signal<{ slug: string } | null>(initialSlug === null ? null : { slug: initialSlug });
    await TestBed.configureTestingModule({
      imports: [HealthMetricsEventsComponent],
      providers: [
        HealthMetricsChromeService,
        { provide: AnalyticsService, useValue: { getEventsAtAGlance } },
        { provide: ProjectContextService, useValue: { selectedFoundation } },
        { provide: UserService, useValue: { impersonating: signal(false) } },
        {
          provide: ActivatedRoute,
          useValue: {
            fragment: new BehaviorSubject<string | null>(initialFragment).asObservable(),
            snapshot: { queryParamMap: convertToParamMap(queryParams) },
          },
        },
      ],
    })
      .overrideComponent(HealthMetricsEventsComponent, {
        remove: {
          imports: [
            EventsAtAGlanceComponent,
            EventsRegistrationForecastComponent,
            EventsPastEventsComponent,
            EventsRegistrationsGrowthComponent,
            EventsRevenueComponent,
            EventsSponsorshipComponent,
            EventsSpeakersComponent,
            EventsOrganizationsComponent,
            EventsGeographyComponent,
          ],
        },
        add: {
          imports: [
            AtAGlanceStubComponent,
            ForecastStubComponent,
            PastStubComponent,
            RegistrationsGrowthStubComponent,
            RevenueStubComponent,
            SponsorshipStubComponent,
            SpeakersStubComponent,
            OrganizationsStubComponent,
            GeographyStubComponent,
          ],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(HealthMetricsEventsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function sectionsReport(note: string): Promise<void> {
    const forecast = fixture.debugElement.query(By.directive(ForecastStubComponent)).componentInstance as ForecastStubComponent;
    const pastStub = fixture.debugElement.query(By.directive(PastStubComponent)).componentInstance as PastStubComponent;
    atAGlanceStub().settled.emit(false);
    forecast.countsChange.emit(note);
    forecast.settled.emit(false);
    pastStub.settled.emit(false);
    (fixture.debugElement.query(By.directive(RegistrationsGrowthStubComponent)).componentInstance as RegistrationsGrowthStubComponent).settled.emit(false);
    (fixture.debugElement.query(By.directive(RevenueStubComponent)).componentInstance as RevenueStubComponent).settled.emit(false);
    (fixture.debugElement.query(By.directive(SponsorshipStubComponent)).componentInstance as SponsorshipStubComponent).settled.emit(false);
    const speakersStub = fixture.debugElement.query(By.directive(SpeakersStubComponent)).componentInstance as SpeakersStubComponent;
    speakersStub.settled.emit(false);
    const orgsStub = fixture.debugElement.query(By.directive(OrganizationsStubComponent)).componentInstance as OrganizationsStubComponent;
    orgsStub.settled.emit(false);
    const geoStub = fixture.debugElement.query(By.directive(GeographyStubComponent)).componentInstance as GeographyStubComponent;
    geoStub.settled.emit(false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function read(glance: HealthMetricsEventsAtAGlance | Error | Observable<never>): Observable<HealthMetricsEventsAtAGlance> {
    if (glance instanceof Observable) return glance;

    return glance instanceof Error ? throwError(() => glance) : of(glance);
  }

  async function selectFoundation(slug: string | null): Promise<void> {
    selectedFoundation.set(slug === null ? null : { slug });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function atAGlanceStub(): AtAGlanceStubComponent {
    return fixture.debugElement.query(By.directive(AtAGlanceStubComponent)).componentInstance as AtAGlanceStubComponent;
  }

  beforeEach(() => {
    // Not implemented in jsdom, and the deep-link path calls it on a real section element.
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it('renders the nine sections in order, each with its body', async () => {
    await setup();
    const rendered = [...fixture.nativeElement.querySelectorAll('[data-testid^="events-section-"]')] as HTMLElement[];

    expect(rendered.map((element) => element.id)).toEqual(HEALTH_METRICS_EVENTS_SECTIONS.map((section) => `sec-evt-${section.key}`));
    rendered.forEach((element, index) => {
      const key = HEALTH_METRICS_EVENTS_SECTIONS[index].key;
      expect(element.textContent).toContain(HEALTH_METRICS_EVENTS_SECTIONS[index].heading);
      if (key === 'kpi') {
        expect(element.querySelector('[data-testid="events-kpi-stub"]')).not.toBeNull();
      } else if (key === 'forecast') {
        expect(element.querySelector('[data-testid="events-forecast-stub"]')).not.toBeNull();
      } else if (key === 'past') {
        expect(element.querySelector('[data-testid="events-past-stub"]')).not.toBeNull();
      } else if (key === 'reg') {
        expect(element.querySelector('[data-testid="events-reg-stub"]')).not.toBeNull();
      } else if (key === 'rev') {
        expect(element.querySelector('[data-testid="events-rev-stub"]')).not.toBeNull();
      } else if (key === 'spon') {
        expect(element.querySelector('[data-testid="events-spon-stub"]')).not.toBeNull();
      } else if (key === 'spk') {
        expect(element.querySelector('[data-testid="events-spk-stub"]')).not.toBeNull();
      } else if (key === 'orgs') {
        expect(element.querySelector('[data-testid="events-orgs-stub"]')).not.toBeNull();
      } else {
        expect(element.querySelector('[data-testid="events-geo-stub"]')).not.toBeNull();
      }
      expect(element.textContent).not.toContain('Awaiting data');
    });
  });

  it('lists every section in the sub-nav, with no note before a read', async () => {
    await setup();
    const nav = fixture.nativeElement.querySelector('[data-testid="events-sub-nav"]');

    for (const section of HEALTH_METRICS_EVENTS_SECTIONS) {
      expect(fixture.nativeElement.querySelector(`[data-testid="events-sub-nav-${section.key}"]`).textContent).toContain(section.label);
    }
    expect(nav.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('hides the forecast section and its sub-nav item for a completed year, and brings them back for year to date', async () => {
    await setup();
    const chrome = TestBed.inject(HealthMetricsChromeService);
    const forecastSection = (): HTMLElement => fixture.nativeElement.querySelector('[data-testid="events-section-forecast"]');
    const forecastItem = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="events-sub-nav-forecast"]');

    chrome.selectedRange.set('COMPLETED_YEAR');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(forecastSection().classList).toContain('hidden');
    expect(forecastSection().classList).not.toContain('flex');
    expect(forecastItem()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="events-sub-nav-past"]')).not.toBeNull();

    chrome.selectedRange.set('YTD');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(forecastSection().classList).toContain('flex');
    expect(forecastSection().classList).not.toContain('hidden');
    expect(forecastItem()).not.toBeNull();
  });

  it('shows the note the forecast reports on its sub-nav item', async () => {
    await setup();
    await sectionsReport('2 will miss goal');

    expect(fixture.nativeElement.querySelector('[data-testid="events-sub-nav-forecast"]').textContent).toContain('2 will miss goal');
  });

  it("puts the forecast's event select in its header once it reports events, and hands a pick back to it", async () => {
    await setup();
    const forecast = fixture.debugElement.query(By.directive(ForecastStubComponent)).componentInstance as ForecastStubComponent;
    expect(fixture.nativeElement.querySelector('[data-testid="events-registration-forecast-event"]')).toBeNull();

    forecast.pickerChange.emit({
      options: [
        { eventId: 'evt-1', label: 'Open Source Summit' },
        { eventId: 'evt-2', label: 'Member Summit' },
      ],
      eventId: 'evt-1',
    });
    await sectionsReport('');
    const select = fixture.nativeElement.querySelector('[data-testid="events-controls-forecast"] [data-testid="events-registration-forecast-event"]');
    expect(select).not.toBeNull();

    fixture.componentInstance['forecastEventId'].set('evt-2');
    fixture.detectChanges();
    expect(forecast.pickedEventId()).toBe('evt-2');
  });

  it('puts the Registrations / Attendees switch in the growth header and hands the pick to the section', async () => {
    await setup();
    await sectionsReport('');
    const growth = fixture.debugElement.query(By.directive(RegistrationsGrowthStubComponent)).componentInstance as RegistrationsGrowthStubComponent;
    expect(fixture.nativeElement.querySelector('[data-testid="events-controls-reg"] [data-testid="events-registrations-growth-metric"]')).not.toBeNull();
    expect(growth.metric()).toBe('registrations');

    fixture.componentInstance['onGrowthMetricChange']('attendees');
    fixture.detectChanges();
    expect(growth.metric()).toBe('attendees');

    fixture.componentInstance['onGrowthMetricChange']('bogus');
    fixture.detectChanges();
    expect(growth.metric()).toBe('attendees');
  });

  it("puts the All / Members / Non-members switch in the companies header, starting on the URL's segment", async () => {
    await setup(null, GLANCE, 'acme', { orgSegment: 'non-members' });
    await sectionsReport('');
    const orgs = fixture.debugElement.query(By.directive(OrganizationsStubComponent)).componentInstance as OrganizationsStubComponent;
    const options = [...fixture.nativeElement.querySelectorAll('[data-testid="events-controls-orgs"] [data-testid^="events-orgs-segment-"]')];
    expect(options.map((option) => (option as HTMLElement).dataset['testid'])).toEqual([
      'events-orgs-segment-all',
      'events-orgs-segment-members',
      'events-orgs-segment-non-members',
    ]);
    expect(orgs.segment()).toBe('non-members');

    fixture.componentInstance['onOrgSegmentChange']('members');
    fixture.detectChanges();
    expect(orgs.segment()).toBe('members');

    fixture.componentInstance['onOrgSegmentChange']('partners');
    fixture.detectChanges();
    expect(orgs.segment()).toBe('all');

    // The section's reset writes back through the two-way binding.
    orgs.segment.set('members');
    fixture.detectChanges();
    expect(fixture.componentInstance['orgSegment']()).toBe('members');
  });

  it("shows only the forecast's note in the sub-nav, as the design does", async () => {
    await setup();
    await sectionsReport('2 will miss goal');

    expect(fixture.nativeElement.querySelector('[data-testid="events-sub-nav-spk-note"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-testid$="-note"][data-testid^="events-sub-nav-"]').length).toBe(1);
  });

  it('scrolls to the section a deep link names', async () => {
    await setup('spon');
    const scrollIntoView = Element.prototype.scrollIntoView as ReturnType<typeof vi.fn>;
    // The shell re-lands a held deep link once every data section has settled.
    scrollIntoView.mockClear();
    await sectionsReport('');

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('[aria-current="true"]').getAttribute('data-testid')).toBe('events-sub-nav-spon');
  });

  it('reads the foundation at a glance once and hands the result to the section', async () => {
    await setup();

    expect(getEventsAtAGlance).toHaveBeenCalledWith({ foundationSlug: 'acme' });
    expect(atAGlanceStub().glance()).toEqual(GLANCE);
    expect(atAGlanceStub().status()).toBe('ready');
  });

  it('keeps the tab rendering when the read fails, with only the section marked failed', async () => {
    await setup(null, new Error('warehouse down'));

    expect(atAGlanceStub().status()).toBe('failed');
    expect(fixture.nativeElement.querySelector('[data-testid="events-forecast-stub"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="events-empty"]')).toBeNull();
  });

  it('keeps the shell for a foundation with no events until every section settles empty, then shows the Events blank card', async () => {
    await setup(null, { ...GLANCE, upcomingEvents: 0, hasEvents: false });
    expect(fixture.nativeElement.querySelector('[data-testid="events-blank"]')).toBeNull();

    const stubs = [
      AtAGlanceStubComponent,
      ForecastStubComponent,
      PastStubComponent,
      RegistrationsGrowthStubComponent,
      RevenueStubComponent,
      SponsorshipStubComponent,
      SpeakersStubComponent,
      OrganizationsStubComponent,
      GeographyStubComponent,
    ];
    for (const type of stubs)
      (fixture.debugElement.query(By.directive(type)).componentInstance as { settled: { emit(empty: boolean): void } }).settled.emit(true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="events-blank"] h2').textContent).toBe('No event data yet');
    expect(fixture.nativeElement.querySelector('[data-testid="health-metrics-events-page"]').className).toContain('hidden');
  });

  it("drops a landed empty state back to loading on a foundation switch, never showing the next one's as empty", async () => {
    await setup(null, { ...GLANCE, upcomingEvents: 0, hasEvents: false });
    const next = new Subject<HealthMetricsEventsAtAGlance>();
    getEventsAtAGlance.mockReturnValue(next.asObservable());

    selectedFoundation.set({ slug: 'globex' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(getEventsAtAGlance).toHaveBeenLastCalledWith({ foundationSlug: 'globex' });
    expect(fixture.nativeElement.querySelector('[data-testid="events-empty"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="events-sub-nav"]')).not.toBeNull();
    expect(atAGlanceStub().status()).toBe('loading');

    next.next(GLANCE);
    fixture.detectChanges();

    expect(atAGlanceStub().status()).toBe('ready');
    expect(atAGlanceStub().glance()).toEqual(GLANCE);
  });

  it('settles the section when the foundation is cleared mid-read, so the shell stops waiting on it', async () => {
    await setup(null, NEVER);
    expect(atAGlanceStub().status()).toBe('loading');

    await selectFoundation(null);

    expect(getEventsAtAGlance).toHaveBeenCalledTimes(1);
    expect(atAGlanceStub().status()).toBe('ready');
    expect(atAGlanceStub().glance()).toEqual(HEALTH_METRICS_EVENTS_AT_A_GLANCE_UNMEASURED);
    expect(fixture.nativeElement.querySelector('[data-testid="events-empty"]')).toBeNull();
  });

  it('reads again and returns to loading when a foundation is picked after a clear, then settles on the next clear', async () => {
    await setup();
    await selectFoundation(null);
    const next = new Subject<HealthMetricsEventsAtAGlance>();
    getEventsAtAGlance.mockReturnValue(next.asObservable());

    await selectFoundation('globex');

    expect(getEventsAtAGlance).toHaveBeenLastCalledWith({ foundationSlug: 'globex' });
    expect(atAGlanceStub().status()).toBe('loading');

    await selectFoundation(null);

    expect(next.observed).toBe(false);
    expect(atAGlanceStub().status()).toBe('ready');
  });

  it('holds the section at loading while no foundation has resolved yet', async () => {
    await setup(null, GLANCE, null);

    expect(getEventsAtAGlance).not.toHaveBeenCalled();
    expect(atAGlanceStub().status()).toBe('loading');
  });

  it('renders the shell straight away while the read is still in flight', async () => {
    await setup(null, NEVER);

    expect(atAGlanceStub().status()).toBe('loading');
    expect(fixture.nativeElement.querySelector('[data-testid="events-sub-nav"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="events-empty"]')).toBeNull();
  });
});
