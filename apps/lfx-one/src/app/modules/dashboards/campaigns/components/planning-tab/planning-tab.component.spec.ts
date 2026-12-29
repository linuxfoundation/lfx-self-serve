// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { HashAwareSpyLocation } from '@shared/testing/hash-aware-spy-location';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import type {
  CampaignBriefLoadResult,
  CampaignBriefOutput,
  CampaignEventDetails,
  CampaignProgramTypeOption,
  CampaignSSEEventType,
  CampaignUpcomingEvent,
  HubSpotUtmLookupResult,
  SSEEvent,
} from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { PlanningTabComponent } from './planning-tab.component';

/**
 * APP-SIDE specs for brief read-back behavior: loading a saved brief from the database when the
 * user types an event URL, offering restore, and handling failures and foundation changes.
 *
 * The server-side implementation of `loadBrief` is tested in the campaign-service Go tests.
 * What is only observable here is what the USER is told: whether a brief is on offer, what
 * warning is shown if one cannot be restored, whether the offer clears on foundation changes,
 * and whether stale lookups are cancelled when the slug changes.
 */
describe('PlanningTabComponent brief read-back', () => {
  const exampleBrief = {
    eventDetails: { slug: 'kubecon-eu-2026', name: 'KubeCon EU 2026' },
    selectedPlatforms: ['google-ads'],
    // A saved section, so the brief covers the Google tile and is offered (#7313, rule 1).
    structuredCopy: { google_search: {} },
  } as unknown as CampaignBriefOutput;

  const foundationA = {
    uid: 'foundation-a-uid',
    slug: 'foundation-a',
    name: 'Foundation A',
  };

  const foundationB = {
    uid: 'foundation-b-uid',
    slug: 'foundation-b',
    name: 'Foundation B',
  };

  let fixture: ComponentFixture<PlanningTabComponent>;
  let campaignService: { loadBrief: Mock };
  let projectContextService: ProjectContextService;

  // Debounce is 500ms; advanced on virtual time, so the 50ms margin costs nothing.
  const BRIEF_LOOKUP_DEBOUNCE_WAIT_MS = 550;

  // The lookup debounce runs on virtual time (#5980): RxJS `debounceTime` schedules through
  // `setInterval` and reads `Date`, so only those are faked. Angular's `setTimeout`-based
  // scheduler stays real, so `whenStable()` behaves exactly as before.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    // Pinned so a fixture dated this year is not read as an earlier edition next year (#6654).
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
  });

  afterEach(() => {
    fixture?.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  // Required input for the component
  const programTypeConfig: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  /**
   * Access protected members via type casting, matching campaigns.component.spec.ts pattern.
   * The component wraps `protected readonly` signals, which are not directly exposed.
   */
  function savedBrief(): CampaignBriefOutput | null {
    return (fixture.componentInstance as unknown as { savedBrief(): CampaignBriefOutput | null }).savedBrief();
  }

  function savedBriefWarning(): string | null {
    return (fixture.componentInstance as unknown as { savedBriefWarning(): string | null }).savedBriefWarning();
  }

  /** Type the event URL into the form and trigger the debounced lookup. */
  async function typeEventUrl(url: string): Promise<void> {
    const component = fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } }; onUrlInput(): void };
    component.briefForm.controls.url.setValue(url);
    fixture.detectChanges();
    // Trigger the input handler (protected method accessed via cast).
    component.onUrlInput();
    // Wait for debounce
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();
  }

  /** Simulate a foundation change by calling setFoundation on the ProjectContextService. */
  async function switchFoundation(foundation: typeof foundationA): Promise<void> {
    projectContextService.setFoundation(foundation, false);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      // Real CampaignService against HTTP testing backend, with only `loadBrief` spied.
      // Other methods stay pending, representing the "loading" state.
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    campaignService = { loadBrief: vi.fn() };
    vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockImplementation(campaignService.loadBrief);
    vi.spyOn(TestBed.inject(CampaignService), 'listEventBriefs').mockReturnValue(of({ briefs: [] }));
    projectContextService = TestBed.inject(ProjectContextService);

    // Seed the foundation with a starting value so toObservable can emit it.
    // Set the route lens kind to 'foundation' so activeContext returns the foundation selection.
    projectContextService.setRouteLensKind('foundation');
    projectContextService.setFoundation(foundationA, false);

    fixture = TestBed.createComponent(PlanningTabComponent);
    // Set the required input before detecting changes.
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('looks a survey up under the slug it is saved under -- a Google Form by its title, not `viewform`', async () => {
    campaignService.loadBrief.mockReturnValue(EMPTY);
    fixture.componentRef.setInput('deliveryType', 'survey');
    fixture.componentRef.setInput('emailStage', 'Survey Promo');
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as { briefForm: { controls: { sourceText: { setValue(v: string): void } } } };
    component.briefForm.controls.sourceText.setValue('2026 Cloud Native Survey\nTwelve questions.');

    await typeEventUrl('https://docs.google.com/forms/d/e/1FAIpQ/viewform');

    expect(campaignService.loadBrief).toHaveBeenLastCalledWith('2026-cloud-native-survey', 'foundation-a', 'survey', 'Survey Promo');
  });

  it('restores a saved Google Form survey, guarding on the slug the lookup used', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((sub) => sub.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-s', etag: 'W/"v1"', approved: true }))
    );
    fixture.componentRef.setInput('deliveryType', 'survey');
    fixture.componentRef.setInput('emailStage', 'Survey Promo');
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as {
      briefForm: { controls: { sourceText: { setValue(v: string): void } } };
      restoreSavedBrief(): void;
      restoreSavedBriefRequested: { subscribe(fn: (v: { briefId: string }) => void): void };
    };
    component.briefForm.controls.sourceText.setValue('2026 Cloud Native Survey');
    await typeEventUrl('https://docs.google.com/forms/d/e/1FAIpQ/viewform');
    const emitted: { briefId: string }[] = [];
    component.restoreSavedBriefRequested.subscribe((v) => emitted.push(v));

    component.restoreSavedBrief();

    // The guard compared `viewform` with the title slug, so the offered Restore did nothing.
    expect(emitted.map((e) => e.briefId)).toEqual(['brief-s']);

    // Still refused once the link is cleared, though the title alone would derive the same slug.
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue('');
    component.restoreSavedBrief();
    expect(emitted).toHaveLength(1);
  });

  it('derives the lookup slug again when the surface changes between Email and Survey', async () => {
    campaignService.loadBrief.mockReturnValue(EMPTY);
    fixture.componentRef.setInput('deliveryType', 'email');
    fixture.componentRef.setInput('emailStage', 'Registration Push');
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as { briefForm: { controls: { sourceText: { setValue(v: string): void } } } };
    component.briefForm.controls.sourceText.setValue('2026 Cloud Native Survey');
    await typeEventUrl('https://docs.google.com/forms/d/e/1FAIpQ/viewform');
    expect(campaignService.loadBrief).toHaveBeenLastCalledWith('viewform-forms-d-e-1faipq', 'foundation-a', 'email', 'Registration Push');

    fixture.componentRef.setInput('deliveryType', 'survey');
    fixture.componentRef.setInput('emailStage', 'Survey Promo');
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    // The same link is the survey's TITLE to the survey lookup, not its address.
    expect(campaignService.loadBrief).toHaveBeenLastCalledWith('2026-cloud-native-survey', 'foundation-a', 'survey', 'Survey Promo');
  });

  it('re-runs a survey lookup when its title changes, since the title is half of its identity', async () => {
    campaignService.loadBrief.mockReturnValue(EMPTY);
    fixture.componentRef.setInput('deliveryType', 'survey');
    fixture.componentRef.setInput('emailStage', 'Survey Promo');
    fixture.detectChanges();
    await fixture.whenStable();
    await typeEventUrl('https://docs.google.com/forms/d/e/1FAIpQ/viewform');
    const component = fixture.componentInstance as unknown as { briefForm: { controls: { sourceText: { setValue(v: string): void } } } };

    component.briefForm.controls.sourceText.setValue('Developer Survey 2027');
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    expect(campaignService.loadBrief).toHaveBeenLastCalledWith('developer-survey-2027', 'foundation-a', 'survey', 'Survey Promo');
  });

  it('counts the survey source as campaign-service does and will not generate past the limit', async () => {
    fixture.componentRef.setInput('deliveryType', 'survey');
    fixture.detectChanges();
    const component = fixture.componentInstance as unknown as {
      briefForm: { controls: { sourceText: { setValue(v: string): void }; url: { setValue(v: string): void } } };
      canGenerate(): boolean;
      sourceTextLength(): number;
    };
    component.briefForm.controls.url.setValue('https://surveys.example.com/r/cloud-2026');

    // Whitespace runs count as one, as the server counts them.
    component.briefForm.controls.sourceText.setValue('a  \n\n b');
    expect(component.sourceTextLength()).toBe(3);

    component.briefForm.controls.sourceText.setValue('x'.repeat(3000));
    expect(component.canGenerate()).toBe(true);
    component.briefForm.controls.sourceText.setValue('x'.repeat(3001));
    fixture.detectChanges();
    expect(component.canGenerate()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="planning-source-text-too-long"]')).not.toBeNull();

    // Within the counted limit but past the raw ceiling the BFF also refuses: mostly whitespace.
    component.briefForm.controls.sourceText.setValue('a' + ' '.repeat(24_000) + 'b');
    fixture.detectChanges();
    expect(component.sourceTextLength()).toBe(3);
    expect(component.canGenerate(), 'the BFF refuses the raw size').toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="planning-source-text-too-long"]')?.textContent).toContain('mostly blank space');
  });

  it('offers a saved brief for restore when the lookup returns status=loaded', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );

    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    expect(campaignService.loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'paid-marketing', '');
    expect(savedBrief()).toEqual(exampleBrief);
    expect(savedBriefWarning()).toBeNull();
  });

  // The rules are table-tested in campaign-brief-merge.utils.spec.ts (`savedBriefTileSeed`, `savedBriefCoversSelection`);
  // these pin the wiring (#7313, rules 8 and 1).
  describe('a saved brief and the platform tiles (#7313)', () => {
    const savedRedditBrief = {
      ...exampleBrief,
      selectedPlatforms: ['reddit-ads'],
      structuredCopy: { reddit_promoted: { variants: [] } },
    } as unknown as CampaignBriefOutput;
    const tiles = () => fixture.componentInstance as unknown as { selectedPlatforms(): Set<string>; togglePlatform(platform: string): void };
    const offer = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-saved-brief"]');

    beforeEach(() => {
      campaignService.loadBrief.mockReturnValue(of({ status: 'loaded', brief: savedRedditBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }));
    });

    it('starts untouched tiles on the saved platforms, offers the brief, and goes back when the brief goes', async () => {
      await typeEventUrl('https://events.example.com/kubecon-eu-2026');
      fixture.detectChanges();

      expect([...tiles().selectedPlatforms()]).toEqual(['reddit-ads']);
      expect(offer()).not.toBeNull();

      // Another event with no saved brief: the seeded tiles go back to the default rather than carry over.
      campaignService.loadBrief.mockReturnValue(of({ status: 'none', brief: null, briefId: null, etag: null, approved: false }));
      await typeEventUrl('https://events.example.com/osff-london-2026');
      fixture.detectChanges();

      expect([...tiles().selectedPlatforms()]).toEqual(['google-ads']);
    });

    it('keeps tiles the operator chose, and offers no brief that lacks one of them', async () => {
      tiles().togglePlatform('linkedin-ads');
      await typeEventUrl('https://events.example.com/kubecon-eu-2026');
      fixture.detectChanges();

      expect([...tiles().selectedPlatforms()]).toEqual(['google-ads', 'linkedin-ads']);
      expect(offer()).toBeNull();
    });
  });

  it('still offers restore when the stored brief slug differs from the url segment', async () => {
    // The lookup runs BEFORE generation, so its keys come from the url (its slug and its page); persistence
    // keys on `eventDetails.slug`, which the scraper returns and may normalise or resolve through
    // a redirect. Copilot flagged the divergence as a missed-row bug.
    //
    // It is not one, and this pins why. The parent builds its ownership key from the RESTORED
    // brief's own `eventDetails.slug` (`ownershipKey` in campaigns.component.ts), not from the url
    // -- and the restored brief came back FROM the row, so it is filed under exactly that name.
    // The two keys already agree where it matters.
    //
    // A regression guard, not a fix. It exists because the obvious repair -- adopting the stored
    // slug as `currentSlug` -- BREAKS this: `restoreSavedBrief` compares `currentSlug` against
    // `extractSlug(url)` to refuse a restore for an event the user navigated away from, so
    // overwriting it makes an unchanged url fail its own guard and silently disables the button.
    // This test fails if anyone tries that again.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) =>
        s.next({
          status: 'loaded',
          brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe-2026' } },
          briefId: 'brief-123',
          etag: 'W/"v1"',
          approved: true,
        })
      )
    );

    // The url segment is `kubecon-eu-2026`; the STORED brief is named `kubecon-europe-2026`.
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(campaignService.loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'paid-marketing', '');

    const emitted: { brief: CampaignBriefOutput }[] = [];
    const component = fixture.componentInstance as unknown as {
      restoreSavedBrief(): void;
      restoreSavedBriefRequested: { subscribe(fn: (v: { brief: CampaignBriefOutput }) => void): void };
    };
    component.restoreSavedBriefRequested.subscribe((v) => emitted.push(v));
    component.restoreSavedBrief();

    // Restore fires, and carries the STORED slug -- which is what the parent keys ownership on.
    expect(emitted).toHaveLength(1);
    expect(emitted[0].brief.eventDetails?.slug).toBe('kubecon-europe-2026');
  });

  describe('a brief stored under a year-suffixed slug (#5492)', () => {
    const year = 2026; // The year the clock is pinned to (#6654): read at collection, before the pin.
    const loaded = (slug: string): CampaignBriefLoadResult => ({
      status: 'loaded',
      brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
      briefId: 'brief-year',
      etag: 'W/"v1"',
      approved: true,
    });
    const none: CampaignBriefLoadResult = { status: 'none', briefId: null, brief: null, etag: null, approved: false } as unknown as CampaignBriefLoadResult;

    function lookedUpSlugs(): string[] {
      return campaignService.loadBrief.mock.calls.map((call) => call[0] as string);
    }

    it('offers the nearest edition that has not started when several years are stored (#6885)', async () => {
      // This year's edition has already happened (the clock is pinned to June), so it is skipped; the upcoming one is
      // offered, not the one after it, which a reload or a link used to get.
      const dated = (edition: number, dates: string): [string, CampaignBriefLoadResult] => {
        const slug = `kubecon-cloudnativecon-europe-${edition}`;
        return [slug, { ...loaded(slug), brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug, dates } } } as CampaignBriefLoadResult];
      };
      const stored = new Map([dated(year, `March 2-5, ${year}`), dated(year + 1, `March 15-18, ${year + 1}`), dated(year + 2, `April 24-27, ${year + 2}`)]);
      campaignService.loadBrief.mockImplementation((slug: string) => of(stored.get(slug) ?? none));

      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-europe/');

      expect(savedBrief()?.eventDetails.slug).toBe(`kubecon-cloudnativecon-europe-${year + 1}`);
    });

    it('retries a miss with this year and the next two, nearest first, and offers the first one found', async () => {
      const stored = `kubecon-cloudnativecon-europe-${year + 1}`;
      campaignService.loadBrief.mockImplementation((slug: string) => of(slug === stored ? loaded(stored) : none));

      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-europe/');

      expect(lookedUpSlugs()).toEqual(['kubecon-cloudnativecon-europe', `kubecon-cloudnativecon-europe-${year}`, stored]);
      expect(savedBrief()?.eventDetails.slug).toBe(stored);

      // Restorable from the URL that names the event, though the row is filed under the year slug.
      const emitted: { briefId: string }[] = [];
      const component = fixture.componentInstance as unknown as {
        restoreSavedBrief(): void;
        restoreSavedBriefRequested: { subscribe(fn: (v: { briefId: string }) => void): void };
      };
      component.restoreSavedBriefRequested.subscribe((v) => emitted.push(v));
      component.restoreSavedBrief();
      expect(emitted.map((e) => e.briefId)).toEqual(['brief-year']);
    });

    it('stops at the bare slug when it is found, and tries no year when the url already names one', async () => {
      campaignService.loadBrief.mockImplementation((slug: string) => of(loaded(slug)));
      await typeEventUrl('https://events.example.com/open-source-summit-korea/');
      expect(lookedUpSlugs()).toEqual(['open-source-summit-korea']);

      campaignService.loadBrief.mockClear();
      campaignService.loadBrief.mockImplementation(() => of(none));
      await typeEventUrl('https://events.example.com/open-source-summit-europe-2027/');
      expect(lookedUpSlugs()).toEqual(['open-source-summit-europe-2027']);
      expect(savedBrief()).toBeNull();
    });

    it('skips a brief dated in an earlier year and keeps looking (#6654)', async () => {
      const lastYears: CampaignBriefLoadResult = {
        ...loaded('kubecon-cloudnativecon-europe'),
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-cloudnativecon-europe', dates: `April 1-4, ${year - 1}` } },
      } as CampaignBriefLoadResult;
      campaignService.loadBrief.mockImplementation((slug: string) => of(slug === 'kubecon-cloudnativecon-europe' ? lastYears : none));

      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-europe/');

      expect(lookedUpSlugs()).toEqual(['kubecon-cloudnativecon-europe', ...[0, 1, 2].map((n) => `kubecon-cloudnativecon-europe-${year + n}`)]);
      expect(savedBrief()).toBeNull();
    });

    it('looks past a brief that names no edition and offers a dated one for this edition, else keeps it (#6803)', async () => {
      const undated: CampaignBriefLoadResult = {
        ...loaded('kubecon-cloudnativecon-europe'),
        briefId: 'brief-undated',
        brief: {
          ...exampleBrief,
          eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-cloudnativecon-europe', name: 'Kubecon Cloudnativecon Europe', dates: '' },
        },
      } as CampaignBriefLoadResult;
      const edition = `kubecon-cloudnativecon-europe-${year + 1}`;
      const dated: CampaignBriefLoadResult = {
        ...loaded(edition),
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: edition, dates: `March 15-18, ${year + 1}` } },
      } as CampaignBriefLoadResult;
      const stored = new Map<string, CampaignBriefLoadResult>([
        ['kubecon-cloudnativecon-europe', undated],
        [edition, dated],
      ]);
      campaignService.loadBrief.mockImplementation((slug: string) => of(stored.get(slug) ?? none));

      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-europe/');
      expect(savedBrief()?.eventDetails.slug).toBe(edition);

      campaignService.loadBrief.mockImplementation((slug: string) => of(slug === 'kubecon-cloudnativecon-europe' ? undated : none));
      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-japan/');
      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-europe/');
      expect(savedBrief()?.eventDetails.slug).toBe('kubecon-cloudnativecon-europe');
    });

    it('judges the year keys against an event picked from the list, so another edition is not offered (#6851)', async () => {
      const dated = (edition: number): CampaignBriefLoadResult =>
        ({
          ...loaded(`kubecon-cloudnativecon-europe-${edition}`),
          brief: {
            ...exampleBrief,
            eventDetails: { ...exampleBrief.eventDetails, slug: `kubecon-cloudnativecon-europe-${edition}`, dates: `March 15-18, ${edition}` },
          },
        }) as CampaignBriefLoadResult;
      const stored = new Map([year + 1, year + 2].map((edition) => [`kubecon-cloudnativecon-europe-${edition}`, dated(edition)]));
      campaignService.loadBrief.mockImplementation((slug: string) => of(stored.get(slug) ?? none));
      const url = 'https://events.example.com/kubecon-cloudnativecon-europe/';

      // Typed, the URL names no edition: the nearest year key holding a brief is offered (#6885).
      await typeEventUrl(url);
      expect(savedBrief()?.eventDetails.slug).toBe(`kubecon-cloudnativecon-europe-${year + 1}`);

      // Picking the later edition of that same page leaves the slug unchanged, so the pick itself must clear the offer
      // and look again, judging each year key against the picked edition.
      const picker = fixture.componentInstance as unknown as { onEventPicked(event: CampaignUpcomingEvent): void };
      picker.onEventPicked({ id: '1', name: 'KubeCon Europe', url, startDate: `${year + 2}-03-15`, virtual: false });
      expect(savedBrief()).toBeNull();
      await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
      await fixture.whenStable();
      expect(savedBrief()?.eventDetails.slug).toBe(`kubecon-cloudnativecon-europe-${year + 2}`);

      // Picking it again looks again, so an offer that slipped in while the pick did not apply is judged anew.
      const calls = campaignService.loadBrief.mock.calls.length;
      picker.onEventPicked({ id: '1', name: 'KubeCon Europe', url, startDate: `${year + 2}-03-15`, virtual: false });
      await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
      await fixture.whenStable();
      expect(campaignService.loadBrief.mock.calls.length).toBeGreaterThan(calls);
      expect(savedBrief()?.eventDetails.slug).toBe(`kubecon-cloudnativecon-europe-${year + 2}`);
    });

    it('looks past an unreadable row under a nearer year to the picked edition (#6885)', async () => {
      const later = `kubecon-cloudnativecon-europe-${year + 2}`;
      const stored = new Map<string, CampaignBriefLoadResult>([
        [
          `kubecon-cloudnativecon-europe-${year + 1}`,
          { status: 'unreadable', brief: null, briefId: 'brief-x', etag: 'W/"v1"', approved: false } as CampaignBriefLoadResult,
        ],
        [
          later,
          {
            ...loaded(later),
            brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: later, dates: `March 15-18, ${year + 2}` } },
          } as CampaignBriefLoadResult,
        ],
      ]);
      campaignService.loadBrief.mockImplementation((slug: string) => of(stored.get(slug) ?? none));
      const url = 'https://events.example.com/kubecon-cloudnativecon-europe/';
      await typeEventUrl(url);

      const picker = fixture.componentInstance as unknown as { onEventPicked(event: CampaignUpcomingEvent): void };
      picker.onEventPicked({ id: '1', name: 'KubeCon Europe', url, startDate: `${year + 2}-03-15`, virtual: false });
      await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
      await fixture.whenStable();

      expect(savedBrief()?.eventDetails.slug).toBe(later);
    });

    it('does not bring back a held answer for another edition once an event is picked mid-lookup (#6885)', async () => {
      const thisYear = `kubecon-cloudnativecon-europe-${year}`;
      const monthOnly = {
        ...loaded(thisYear),
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: thisYear, dates: `March ${year}` } },
      } as CampaignBriefLoadResult;
      const nextYear = new Subject<CampaignBriefLoadResult>();
      const answers = new Map<string, Observable<CampaignBriefLoadResult>>([
        [thisYear, of(monthOnly)],
        [`kubecon-cloudnativecon-europe-${year + 1}`, nextYear.asObservable()],
      ]);
      campaignService.loadBrief.mockImplementation((slug: string) => answers.get(slug) ?? of(none));
      const url = 'https://events.example.com/kubecon-cloudnativecon-europe/';
      await typeEventUrl(url);

      const picker = fixture.componentInstance as unknown as { onEventPicked(event: CampaignUpcomingEvent): void };
      picker.onEventPicked({ id: '1', name: 'KubeCon Europe', url, startDate: `${year + 1}-03-15`, virtual: false });
      nextYear.next(none);
      nextYear.complete();
      await fixture.whenStable();

      expect(savedBrief()).toBeNull();
    });

    it('reports a failed lookup as it is, without guessing further', async () => {
      campaignService.loadBrief.mockImplementation(() => throwError(() => new Error('upstream down')));

      await typeEventUrl('https://events.example.com/kubecon-cloudnativecon-europe/');

      expect(lookedUpSlugs()).toEqual(['kubecon-cloudnativecon-europe']);
      expect(savedBriefWarning()).toBe('Could not check whether this event already has a saved brief.');
    });

    it('does not guess years for a survey, whose slug is not a url segment', async () => {
      campaignService.loadBrief.mockImplementation(() => of(none));
      fixture.componentRef.setInput('deliveryType', 'survey');
      fixture.componentRef.setInput('emailStage', 'Survey Promo');
      fixture.detectChanges();
      await fixture.whenStable();
      campaignService.loadBrief.mockClear();

      await typeEventUrl('https://surveys.example.com/r/cloud-native-survey');

      expect(lookedUpSlugs()).toEqual(['cloud-native-survey']);
    });
  });

  describe('after generation, a brief stored under the generated slug (#5492)', () => {
    const none: CampaignBriefLoadResult = { status: 'none', briefId: null, brief: null, etag: null, approved: false } as unknown as CampaignBriefLoadResult;

    interface Generating {
      handleSSEEvent(event: { type: string; data: unknown }): void;
      reset(): void;
      openSavedBriefToEdit(): void;
      openSavedBriefRequested: { subscribe(fn: (v: { briefId: string }) => void): void };
    }

    /** Finish a generation whose scraped event carries `slug`, as the generate stream does. */
    function finishGeneration(slug: string): void {
      const component = fixture.componentInstance as unknown as Generating;
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', slug } });
      component.handleSSEEvent({ type: 'done', data: null });
      fixture.detectChanges();
    }

    it('keys a generated event brief with its edition year (#6654)', async () => {
      campaignService.loadBrief.mockImplementation(() => of(none));
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      const component = fixture.componentInstance as unknown as Generating & { eventDetails(): { slug: string } | null };
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });

      expect(component.eventDetails()?.slug).toBe('kubecon-europe-2027');
    });

    it('keeps the edition brief the url lookup offered after generation, not an undated one under the year-less slug (#6803)', async () => {
      const undated = {
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe', name: 'Kubecon Europe', dates: '' } },
        briefId: 'brief-undated',
        etag: 'W/"v1"',
        approved: true,
      } as CampaignBriefLoadResult;
      const edition = {
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe-2027', dates: 'March 23-26, 2027' } },
        briefId: 'brief-2027',
        etag: 'W/"v1"',
        approved: true,
      } as CampaignBriefLoadResult;
      const stored = new Map<string, CampaignBriefLoadResult>([
        ['kubecon-europe', undated],
        ['kubecon-europe-2027', edition],
      ]);
      campaignService.loadBrief.mockImplementation((slug: string) => of(stored.get(slug) ?? none));
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      expect(savedBrief()?.eventDetails.slug).toBe('kubecon-europe-2027');

      const component = fixture.componentInstance as unknown as Generating & { eventDetails(): { slug: string } | null };
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
      component.handleSSEEvent({ type: 'done', data: null });
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.eventDetails()?.slug).toBe('kubecon-europe-2027');
      expect(savedBrief()?.eventDetails.slug).toBe('kubecon-europe-2027');
    });

    it('keeps the key of a pre-edition brief for this edition when the url lookup answers after generation (#6654)', async () => {
      const pending = new Subject<CampaignBriefLoadResult>();
      campaignService.loadBrief.mockImplementation((slug: string) => (slug === 'kubecon-europe' ? pending.asObservable() : of(none)));
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      const component = fixture.componentInstance as unknown as Generating & { eventDetails(): { slug: string } | null };
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
      expect(component.eventDetails()?.slug).toBe('kubecon-europe-2027');

      pending.next({
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe', dates: 'March 23-26, 2027' } },
        briefId: 'brief-legacy',
        etag: 'W/"v1"',
        approved: true,
      } as CampaignBriefLoadResult);
      pending.complete();
      await fixture.whenStable();

      expect(component.eventDetails()?.slug).toBe('kubecon-europe');
    });

    it('finds a pre-edition brief for this edition under the page slug when it differs from the url, and keeps its key (#6654)', async () => {
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === 'kubecon-europe'
            ? ({
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe', dates: 'March 23-26, 2027' } },
                briefId: 'brief-legacy',
                etag: 'W/"v1"',
                approved: true,
              } as CampaignBriefLoadResult)
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-eu/');

      const component = fixture.componentInstance as unknown as Generating & { eventDetails(): { slug: string } | null };
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
      component.handleSSEEvent({ type: 'done', data: null });
      await fixture.whenStable();

      expect(campaignService.loadBrief.mock.calls.map(([slug]) => slug).slice(-2)).toEqual(['kubecon-europe-2027', 'kubecon-europe']);
      expect(component.eventDetails()?.slug).toBe('kubecon-europe');
      expect(savedBrief()?.eventDetails.slug).toBe('kubecon-europe');
    });

    it('does not offer another edition when the url lookup answers after generation (#6654)', async () => {
      const pending = new Subject<CampaignBriefLoadResult>();
      campaignService.loadBrief.mockImplementation((slug: string) => (slug === 'kubecon-europe' ? pending.asObservable() : of(none)));
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      const component = fixture.componentInstance as unknown as Generating & { eventDetails(): { slug: string } | null };
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });

      pending.next({
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe', dates: 'March 20-23, 2028' } },
        briefId: 'brief-2028',
        etag: 'W/"v1"',
        approved: true,
      } as CampaignBriefLoadResult);
      pending.complete();
      await fixture.whenStable();

      expect(savedBrief()).toBeNull();
      expect(component.eventDetails()?.slug).toBe('kubecon-europe-2027');
    });

    it('still offers the edition that just ran to a post-event send when the url lookup answers after generation (#6654)', async () => {
      fixture.componentRef.setInput('emailStage', 'Post-Event');
      fixture.detectChanges();
      const pending = new Subject<CampaignBriefLoadResult>();
      campaignService.loadBrief.mockImplementation((slug: string) => (slug === 'kubecon-europe' ? pending.asObservable() : of(none)));
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      const component = fixture.componentInstance as unknown as Generating;
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });

      pending.next({
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe', dates: 'March 23-26, 2026' } },
        briefId: 'brief-2026',
        etag: 'W/"v1"',
        approved: true,
      } as CampaignBriefLoadResult);
      pending.complete();
      await fixture.whenStable();

      expect(savedBrief()?.eventDetails.dates).toBe('March 23-26, 2026');
    });

    it('does not offer another edition when the url lookup answers while the brief is being regenerated (#6666)', async () => {
      const pending = new Subject<CampaignBriefLoadResult>();
      campaignService.loadBrief.mockImplementation((slug: string) => (slug === 'kubecon-europe' ? pending.asObservable() : of(none)));
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      const component = fixture.componentInstance as unknown as Generating & { generate(): void; eventDetails(): { slug: string } | null };
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
      // Regenerate: the new stream has not sent its `event` yet, so the draft is off the page.
      vi.spyOn(TestBed.inject(CampaignService), 'generateBrief').mockReturnValue(new Subject<SSEEvent<CampaignSSEEventType>>().asObservable());
      component.generate();
      expect(component.eventDetails()).toBeNull();

      pending.next({
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: 'kubecon-europe', dates: 'March 20-23, 2028' } },
        briefId: 'brief-2028',
        etag: 'W/"v1"',
        approved: true,
      } as CampaignBriefLoadResult);
      pending.complete();
      await fixture.whenStable();

      expect(savedBrief()).toBeNull();
    });

    it('does not offer a later edition to a post-event send (#6666)', async () => {
      fixture.componentRef.setInput('emailStage', 'Post-Event');
      fixture.detectChanges();
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === 'kubecon-europe'
            ? ({
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug, dates: 'March 23-26, 2027' } },
                briefId: 'brief-2027',
                etag: 'W/"v1"',
                approved: true,
              } as CampaignBriefLoadResult)
            : none
        )
      );

      await typeEventUrl('https://events.example.com/kubecon-europe/');

      expect(savedBrief()).toBeNull();
    });

    it('moves the edition key, and drops the old edition offer, when the dates are corrected on the review step (#6654)', async () => {
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === 'kubecon-europe-2026'
            ? ({
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
                briefId: 'brief-2026',
                etag: 'W/"v1"',
                approved: true,
              } as CampaignBriefLoadResult)
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      const component = fixture.componentInstance as unknown as Generating & {
        eventDetails(): { slug: string } | null;
        emailEditForm: { controls: Record<string, { setValue(v: string): void }> };
        enterEmailEditMode(): void;
        saveEmailEdit(): void;
      };
      // A page slug that already names the year: kept as it is, and offered under that key.
      component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2026', slug: 'kubecon-europe-2026' } });
      component.handleSSEEvent({ type: 'done', data: null });
      await fixture.whenStable();
      expect(component.eventDetails()?.slug).toBe('kubecon-europe-2026');
      expect(savedBrief()?.eventDetails.slug).toBe('kubecon-europe-2026');

      component.enterEmailEditMode();
      component.emailEditForm.controls['dates'].setValue('March 23-26, 2027');
      component.saveEmailEdit();
      await fixture.whenStable();

      expect(component.eventDetails()?.slug).toBe('kubecon-europe-2027');
      expect(campaignService.loadBrief.mock.calls.map(([slug]) => slug)).toContain('kubecon-europe-2027');
      expect(savedBrief()).toBeNull();
    });

    it('looks the generated slug up when it differs from the url and offers what it finds on the review step', async () => {
      const generated = 'kubecon-europe-2031';
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === generated
            ? {
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: generated } },
                briefId: 'brief-gen',
                etag: 'W/"v1"',
                approved: true,
              }
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      expect(savedBrief()).toBeNull();

      finishGeneration(generated);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(campaignService.loadBrief).toHaveBeenLastCalledWith(generated, 'foundation-a', 'paid-marketing', '');
      expect(savedBrief()?.eventDetails.slug).toBe(generated);
      const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
      expect(banner?.textContent).toContain('its platforms are added to the saved brief');

      // Open to edit acts on it from the review step.
      const component = fixture.componentInstance as unknown as Generating;
      const opened: { briefId: string }[] = [];
      component.openSavedBriefRequested.subscribe((v) => opened.push(v));
      component.openSavedBriefToEdit();
      expect(opened.map((o) => o.briefId)).toEqual(['brief-gen']);
    });

    it('replaces an offer found under another slug with the brief the save would collide with', async () => {
      const generated = 'kubecon-europe-2031';
      const briefFor = (slug: string, briefId: string): CampaignBriefLoadResult => ({
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
        briefId,
        etag: 'W/"v1"',
        approved: true,
      });
      campaignService.loadBrief.mockImplementation((slug: string) => {
        if (slug === 'kubecon-europe') return of(briefFor('kubecon-europe', 'brief-url'));
        return of(slug === generated ? briefFor(generated, 'brief-gen') : none);
      });
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      expect(savedBrief()?.eventDetails.slug).toBe('kubecon-europe');

      finishGeneration(generated);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(savedBrief()?.eventDetails.slug).toBe(generated);
      const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
      expect(banner?.textContent).toContain('its platforms are added to the saved brief');
    });

    it('does not claim an offer under another slug blocks the save', async () => {
      // The url lookup found an earlier edition; the save is keyed on the generated slug, where nothing is stored.
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === 'kubecon-europe'
            ? {
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
                briefId: 'brief-url',
                etag: 'W/"v1"',
                approved: true,
              }
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-europe/');

      finishGeneration('kubecon-europe-2031');
      await fixture.whenStable();
      fixture.detectChanges();

      const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
      expect(banner?.textContent).toContain('if you want it instead of this one');
      expect(banner?.textContent).not.toContain("can't be saved over it");
    });

    it('also looks the generated slug up when the stream ends without a done event', async () => {
      const generated = 'kubecon-europe-2031';
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === generated
            ? {
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
                briefId: 'brief-gen',
                etag: 'W/"v1"',
                approved: true,
              }
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      vi.spyOn(TestBed.inject(CampaignService), 'generateBrief').mockReturnValue(
        of({ type: 'event', data: { name: 'KubeCon Europe', slug: generated } } as unknown as SSEEvent<CampaignSSEEventType>)
      );

      (fixture.componentInstance as unknown as { generate(): void }).generate();
      await fixture.whenStable();

      expect(savedBrief()?.eventDetails.slug).toBe(generated);
    });

    it('keeps the offer found on the save key when an older url lookup answers after it', async () => {
      const year = new Date().getFullYear();
      const generated = 'kubecon-europe-2031';
      const pendingYearGuess = new Subject<CampaignBriefLoadResult>();
      campaignService.loadBrief.mockImplementation((slug: string) => {
        if (slug === `kubecon-europe-${year + 2}`) return pendingYearGuess;
        if (slug === generated) {
          return of({
            status: 'loaded',
            brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
            briefId: 'brief-gen',
            etag: 'W/"v1"',
            approved: true,
          });
        }
        return of(none);
      });
      // The url lookup is still waiting on its first year guess when the generation finishes.
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      finishGeneration(generated);
      await fixture.whenStable();
      expect(savedBrief()?.eventDetails.slug).toBe(generated);

      pendingYearGuess.next({
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: `kubecon-europe-${year + 2}` } },
        briefId: 'brief-older-guess',
        etag: 'W/"v1"',
        approved: true,
      });
      await fixture.whenStable();
      fixture.detectChanges();

      expect(savedBrief()?.eventDetails.slug).toBe(generated);
      const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
      expect(banner?.textContent).toContain('its platforms are added to the saved brief');
    });

    describe('a brief the year guess found under the generated slug', () => {
      const year = 2026; // The year the clock is pinned to (#6654): read at collection, before the pin.
      const generated = `kubecon-europe-${year + 1}`;

      async function foundBeforeGenerating(result: CampaignBriefLoadResult): Promise<void> {
        campaignService.loadBrief.mockImplementation((slug: string) => of(slug === generated ? result : none));
        await typeEventUrl('https://events.example.com/kubecon-europe/');
        finishGeneration(generated);
        await fixture.whenStable();
        fixture.detectChanges();
      }

      const loadedUnderGenerated: CampaignBriefLoadResult = {
        status: 'loaded',
        brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug: generated } },
        briefId: 'brief-gen',
        etag: 'W/"v1"',
        approved: true,
      };

      it('mounts the review live region empty before the review step, then fills it, so the offer is announced', async () => {
        campaignService.loadBrief.mockImplementation((slug: string) => of(slug === generated ? loadedUnderGenerated : none));
        await typeEventUrl('https://events.example.com/kubecon-europe/');
        fixture.detectChanges();
        // Found before Generate: the region already exists, and says nothing yet.
        const live = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]') as HTMLElement | null;
        expect(live).not.toBeNull();
        expect(live?.textContent?.trim()).toBe('');

        finishGeneration(generated);
        await fixture.whenStable();
        fixture.detectChanges();

        // The same element, its contents changed, which is what a screen reader announces.
        expect(fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]')).toBe(live);
        expect(live?.textContent).toContain('A saved brief was found for');
      });

      it('says Proceed adds this brief to it when someone else owns it (#7313)', async () => {
        // The usual #5492 path: the year guess finds the stored edition before Generate is pressed.
        await foundBeforeGenerating(loadedUnderGenerated);

        const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
        expect(banner?.textContent).toContain('its platforms are added to the saved brief');
        const live = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]') as HTMLElement | null;
        expect(live?.textContent).toContain('A saved brief was found for');
        expect(live?.textContent).toContain("Proceeding adds this brief's platforms to it.");
      });

      it('offers no actions when the saved brief lacks a ticked platform, and says Proceed adds to it (#7313, rule 1)', async () => {
        (fixture.componentInstance as unknown as { togglePlatform(platform: string): void }).togglePlatform('linkedin-ads');
        await foundBeforeGenerating(loadedUnderGenerated);

        const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
        expect(banner?.textContent).toContain('It lacks a platform ticked here');
        expect(fixture.nativeElement.querySelector('[data-testid="planning-review-restore-brief"]')).toBeNull();
        const live = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]') as HTMLElement | null;
        expect(live?.textContent).toContain("Proceeding adds this brief's platforms to it.");
      });

      // The rule is table-tested in campaign-brief-merge.utils.spec.ts (`briefCombinedWithSaved`); this pins the wiring
      // (#7313): the offer under the generated slug in, the combined brief out on Proceed.
      it('hands Implement the saved platforms with the generated one on Proceed', async () => {
        // The operator picks Google themselves, so the found brief does not move the tiles (#7313, rule 8).
        const tiles = fixture.componentInstance as unknown as { togglePlatform(platform: string): void };
        tiles.togglePlatform('google-ads');
        tiles.togglePlatform('google-ads');
        await foundBeforeGenerating({
          ...loadedUnderGenerated,
          brief: {
            ...exampleBrief,
            eventDetails: { ...exampleBrief.eventDetails, slug: generated },
            keywords: [],
            selectedPlatforms: ['linkedin-ads'],
            structuredCopy: { linkedin_sponsored: { introText: 'Saved' } },
          } as unknown as CampaignBriefOutput,
        });
        const proceeded: CampaignBriefOutput[] = [];
        fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
        (fixture.componentInstance as unknown as { onProceedToImplementation(): void }).onProceedToImplementation();

        expect(proceeded).toHaveLength(1);
        expect(proceeded[0].selectedPlatforms).toEqual(['linkedin-ads', 'google-ads']);
        // What the save sends: only the generated platform, so the saved one is not refused as already there.
        expect(proceeded[0].mergeAdds?.platforms).toEqual(['google-ads']);
        expect(proceeded[0].structuredCopy).toHaveProperty('linkedin_sponsored');
      });

      it('does not claim it blocks the save when this session owns it, as after a Proceed', async () => {
        fixture.componentRef.setInput('ownedBriefIds', new Set(['brief-gen']));
        await foundBeforeGenerating(loadedUnderGenerated);

        const banner = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]') as HTMLElement | null;
        expect(banner?.textContent).toContain('if you want it instead of this one');
        expect(banner?.textContent).not.toContain("can't be saved over it");
        const live = fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]') as HTMLElement | null;
        expect(live?.textContent).toContain('A saved brief was found for');
        expect(live?.textContent).not.toContain("can't be saved over it");
      });

      it('keeps the unreadable-brief warning on the review step when it is on the save slug', async () => {
        await foundBeforeGenerating({ status: 'unreadable', brief: null, briefId: 'brief-x', etag: 'W/"v1"', approved: false } as CampaignBriefLoadResult);

        expect(fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-warning"]')?.textContent).toContain('could not be opened');
        expect(fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]')?.textContent).toContain('could not be opened');
      });
    });

    it('still applies the url lookup for a different event typed after the save-key offer', async () => {
      const generated = 'kubecon-europe-2031';
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === generated || slug === 'open-source-summit-korea'
            ? {
                status: 'loaded',
                brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, slug } },
                briefId: `brief-${slug}`,
                etag: 'W/"v1"',
                approved: true,
              }
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      finishGeneration(generated);
      await fixture.whenStable();
      expect(savedBrief()?.eventDetails.slug).toBe(generated);

      await typeEventUrl('https://events.example.com/open-source-summit-korea/');

      expect(savedBrief()?.eventDetails.slug).toBe('open-source-summit-korea');
    });

    it('does not warn on the review step about an unreadable brief stored under another edition', async () => {
      const year = new Date().getFullYear();
      campaignService.loadBrief.mockImplementation((slug: string) =>
        of(
          slug === `kubecon-europe-${year + 2}`
            ? ({ status: 'unreadable', brief: null, briefId: 'brief-x', etag: 'W/"v1"', approved: false } as CampaignBriefLoadResult)
            : none
        )
      );
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      expect(savedBriefWarning()).toContain('could not be opened');

      finishGeneration(`kubecon-europe-${year + 1}`);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-warning"]')).toBeNull();
      // Nor read out to a screen reader: the live region says no more than the page shows (#5551).
      expect(fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief-live"]')?.textContent?.trim()).toBe('');
    });

    it('makes no extra lookup when the generated slug is the one the url lookup already used', async () => {
      campaignService.loadBrief.mockImplementation(() => of(none));
      await typeEventUrl('https://events.example.com/open-source-summit-europe-2027/');
      campaignService.loadBrief.mockClear();

      finishGeneration('open-source-summit-europe-2027');
      await fixture.whenStable();

      expect(campaignService.loadBrief).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('[data-testid="planning-review-saved-brief"]')).toBeNull();
    });

    it('drops an answer that arrives after the page has started over', async () => {
      campaignService.loadBrief.mockImplementation(() => of(none));
      await typeEventUrl('https://events.example.com/kubecon-europe/');
      const pending = new Subject<CampaignBriefLoadResult>();
      campaignService.loadBrief.mockImplementation(() => pending);

      finishGeneration('kubecon-europe-2031');
      (fixture.componentInstance as unknown as Generating).reset();
      pending.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-late', etag: 'W/"v1"', approved: true });
      await fixture.whenStable();

      expect(savedBrief()).toBeNull();
    });
  });

  it('warns when the stored brief was never approved', async () => {
    // campaign-service creates every brief as `draft`; approval is a SECOND call. A save whose
    // approve step failed leaves a durable but unusable row -- campaign creation and audience
    // building both gate on `approved`. Restoring suppresses the next save, so nothing retries,
    // and without this warning the user gets a brief that silently cannot proceed.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: false }))
    );

    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    // Still offered -- it is real, restorable content, and reviewing it is the point.
    expect(savedBrief()).toEqual(exampleBrief);
    expect(savedBriefWarning()).toContain('never approved');
    // The paid restore is wired to `onRestoreSavedBrief`, which approves the stored row.
    expect(savedBriefWarning()).toContain('Restoring it approves the stored brief.');
  });

  it('does not promise an approval on the email channel, which does not approve', async () => {
    // One component serves both channels, but only the paid restore reaches
    // `approveRestoredBrief`; the email tab is wired to `onRestoreSavedEmailBrief`, which
    // restores without approving. Carrying the paid sentence here would be a promise the code
    // never keeps.
    fixture.componentRef.setInput('deliveryType', 'email');
    // Settled before the lookup: a delivery-type change clears the saved-brief state on its own
    // subscription, and letting that reset land after the lookup would blank the warning under
    // test for the wrong reason.
    fixture.detectChanges();
    await fixture.whenStable();

    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: false }))
    );

    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    expect(savedBriefWarning()).toContain('never approved');
    expect(savedBriefWarning()).not.toContain('approves the stored brief');
  });

  it('announces the unapproved warning alongside the restore offer', async () => {
    // The offer used to win outright, which was right while a warning meant there was nothing to
    // restore. A loaded-but-unapproved brief now sets BOTH -- announcing only the offer drops the
    // half that says the brief cannot be used downstream, so a screen-reader user hears
    // "restore is available" and nothing about why it will not proceed.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: false }))
    );

    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    const announcement = (fixture.componentInstance as unknown as { savedBriefAnnouncement(): string }).savedBriefAnnouncement();
    expect(announcement).toContain('Open to edit and restore actions are available.');
    expect(announcement).toContain('never approved');
  });

  it('does not warn when the stored brief is approved', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );

    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    expect(savedBriefWarning()).toBeNull();
  });

  it('replaces the offer as soon as a different event url is typed', async () => {
    // The invariant: the page must never offer event A while the field NAMES event B.
    //
    // Asserted INSIDE the debounce window, deliberately. Waiting it out lets the second lookup
    // answer `none`, and `applySavedBrief` nulls `savedBrief` on its own — so the assertion would
    // pass whether or not the eager clear ran, which is the false-pass shape this file already
    // had to fix once for `skip(1)`. Verified by deleting the eager clear: this fails, and the
    // debounce-waiting version did not.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-a', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    // Type event B and stop before the debounce fires: no lookup has answered yet, so anything
    // still on screen is there because the input handler left it.
    const component = fixture.componentInstance as unknown as {
      briefForm: { controls: { url: { setValue(v: string): void } } };
      onUrlInput(): void;
    };
    component.briefForm.controls.url.setValue('https://events.example.com/oss-na-2026');
    component.onUrlInput();
    fixture.detectChanges();

    expect(savedBrief()).toBeNull();
    expect(savedBriefWarning()).toBeNull();
  });

  it('refuses to restore once the field no longer names the offered event', async () => {
    // The offer is deliberately KEPT while the url is empty or half-typed: clearing it there
    // strands it, because `onUrlChange` issues a lookup only when the slug CHANGES and retyping
    // the same url is correctly a no-op. But keeping it VISIBLE must not mean acting on it — the
    // panel reads "A brief was already saved for <A>" while the field is being edited toward B,
    // and restoring then hands Implementation a brief for the event the user is leaving.
    const emitted: unknown[] = [];
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-a', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    const component = fixture.componentInstance as unknown as {
      briefForm: { controls: { url: { setValue(v: string): void } } };
      onUrlInput(): void;
      restoreSavedBrief(): void;
      restoreSavedBriefRequested: { subscribe(fn: (v: unknown) => void): void };
    };
    component.restoreSavedBriefRequested.subscribe((v) => emitted.push(v));

    // While the field still names event A, restore works — the case the offer exists for.
    component.restoreSavedBrief();
    expect(emitted).toHaveLength(1);

    // Now the user starts retyping: the field is momentarily empty.
    component.briefForm.controls.url.setValue('');
    component.onUrlInput();
    fixture.detectChanges();

    // The offer is still on screen (not stranded)...
    expect(savedBrief()).toEqual(exampleBrief);
    // ...but must no longer be applicable.
    component.restoreSavedBrief();
    expect(emitted).toHaveLength(1);
  });

  it('emits a null etag when the load response omitted the field entirely', async () => {
    // `etag` crosses an HTTP boundary, so the declared `string | null` describes the CURRENT
    // server. Mid-rolling-deploy an older pod omits the field and JSON yields `undefined` — a
    // value the type forbids and the wire produces anyway. Normalising it HERE, at the
    // boundary, gives absence one spelling; otherwise `undefined` reaches the parent, fails its
    // `=== null` test, withholds the overwrite licence, and refuses the first save after every
    // restore as `unverified-validator` for the length of the deploy.
    //
    // The fixture omits `etag` deliberately and casts, because a well-typed literal cannot
    // express the shape an older pod actually sends.
    const emitted: { etag: string | null }[] = [];
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) =>
        s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', approved: true } as unknown as CampaignBriefLoadResult)
      )
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    const component = fixture.componentInstance as unknown as {
      restoreSavedBrief(): void;
      restoreSavedBriefRequested: { subscribe(fn: (v: { etag: string | null }) => void): void };
    };
    component.restoreSavedBriefRequested.subscribe((v) => emitted.push(v));

    component.restoreSavedBrief();

    expect(emitted).toHaveLength(1);
    // `toBeNull`, not `toBeFalsy` — `undefined` is falsy too, and passing it through is the bug.
    expect(emitted[0].etag).toBeNull();
  });

  it('clears the free-text brief fields on reset, but keeps the url', async () => {
    const component = fixture.componentInstance as unknown as {
      reset(): void;
      briefForm: { patchValue(v: Record<string, string>): void; controls: Record<string, { value: string }> };
    };

    // `loadBrief` defaults to a bare `vi.fn()` that returns undefined, and typing a url triggers a
    // lookup whose `.pipe` would throw on it -- an unhandled error this test is not about.
    campaignService.loadBrief.mockReturnValue(EMPTY);
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    component.briefForm.patchValue({ targetAudience: 'platform engineers', valueProp: 'hands-on kubernetes tracks' });

    component.reset();
    await fixture.whenStable();

    // These two described the brief just DISCARDED. Leaking them into the next New Brief click
    // pre-filled the new brief with the old event's audience and pitch
    // (LFX-Campaigns-Email-QA-Report B5).
    expect(component.briefForm.controls['targetAudience'].value).toBe('');
    expect(component.briefForm.controls['valueProp'].value).toBe('');

    // The url is deliberately NOT cleared: `onUrlInput` only issues a lookup when the slug
    // CHANGES, so blanking it here would strand the restore offer with no keystroke able to
    // bring it back. Asserted so a future "clear everything" does not quietly undo that.
    expect(component.briefForm.controls['url'].value).toBe('https://events.example.com/kubecon-eu-2026');
  });

  it('keeps the restore offer across Cancel', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    // Cancel / New Brief. It discards the GENERATED brief; it says nothing about the stored one,
    // which is still there and still the user's.
    (fixture.componentInstance as unknown as { reset(): void }).reset();
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    // Clearing it stranded the offer permanently rather than hiding it: `onUrlChange` issues a
    // lookup only when the slug CHANGES, and reset leaves the url untouched, so retyping the same
    // url is correctly a no-op and no keystroke could bring the offer back. The next Proceed then
    // created a second row and hit the unowned-brief conflict.
    expect(savedBrief()).toEqual(exampleBrief);
    // And no re-fetch is needed to achieve it — the offer depends on `(slug, foundation)`, which
    // reset does not touch. A second lookup here would mean the fix was papering over a clear.
    expect(campaignService.loadBrief).toHaveBeenCalledTimes(1);
  });

  it('warns about an unreadable brief when lookup returns status=unreadable', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'unreadable', brief: null, briefId: 'brief-456', etag: 'W/"v1"', approved: false }))
    );

    await typeEventUrl('https://events.example.com/old-event');

    expect(campaignService.loadBrief).toHaveBeenCalled();
    expect(savedBrief()).toBeNull();
    expect(savedBriefWarning()).toContain('could not be opened');
    // The warning must NOT promise a replace. An unreadable brief cannot be restored, so the
    // page never holds its id and the save is refused as unowned (LFXV2-3200) — telling the user
    // their new brief will replace the old one describes an outcome that cannot happen, and
    // leaves them with no explanation when the save is refused.
    expect(savedBriefWarning()).toContain('cannot be saved over it');
    expect(savedBriefWarning()).not.toContain('will replace it');
  });

  it('warns when lookup fails (catchError transforms to null)', async () => {
    campaignService.loadBrief.mockReturnValue(throwError(() => new Error('Network error')));

    await typeEventUrl('https://events.example.com/failed-lookup');

    expect(campaignService.loadBrief).toHaveBeenCalled();
    expect(savedBrief()).toBeNull();
    expect(savedBriefWarning()).toContain('Could not check whether this event already has a saved brief');
  });

  /**
   * A lookup that is still open when the URL changes must not be allowed to answer. `switchMap`
   * unsubscribes it; `mergeMap` would let it land, and because the user has by then typed a
   * DIFFERENT event, the brief it offers belongs to neither the URL on screen nor the one the
   * restore button would hand forward.
   *
   * Each URL is typed a full debounce apart on purpose. Type them back to back and
   * `debounceTime(500)` collapses the pair into a single emission, so only one lookup ever
   * starts and the test proves nothing about cancellation.
   */
  it('cancels a lookup that is still open when the slug changes', async () => {
    const oldLookup = new Subject<CampaignBriefLoadResult>();
    const newLookup = new Observable<CampaignBriefLoadResult>((s) =>
      s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-new', etag: 'W/"v1"', approved: true })
    );

    // First URL: its lookup starts and stays open — `oldLookup` never emits yet.
    campaignService.loadBrief.mockReturnValueOnce(oldLookup);
    await typeEventUrl('https://events.example.com/old-event');
    expect(campaignService.loadBrief).toHaveBeenCalledTimes(1);

    // Second URL, while the first lookup is still in flight.
    campaignService.loadBrief.mockReturnValueOnce(newLookup);
    await typeEventUrl('https://events.example.com/new-event');

    expect(campaignService.loadBrief).toHaveBeenCalledTimes(2);
    expect(savedBrief()?.eventDetails?.name).toBe('KubeCon EU 2026');

    // The first lookup answers last. Nothing is listening, so it cannot displace the newer brief.
    oldLookup.next({
      status: 'loaded',
      brief: { ...exampleBrief, eventDetails: { ...exampleBrief.eventDetails, name: 'Old Event' } },
      briefId: 'brief-old',
      etag: 'W/"v1"',
      approved: true,
    });
    await fixture.whenStable();

    expect(savedBrief()?.eventDetails?.name).toBe('KubeCon EU 2026');
  });

  /**
   * When the foundation changes, the component must clear the saved brief and warning
   * IMMEDIATELY, not wait for the re-lookup to complete. This prevents the old foundation's
   * brief from being offered under the new foundation, where it would be wrong to restore.
   */
  it('clears the brief offer immediately when foundation changes, independent of re-lookup timing', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );

    // Seed a brief under foundation A.
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    // Simulate a re-lookup under the new foundation that takes a while to complete.
    const slowNewFoundationLookup = new Subject<CampaignBriefLoadResult>();
    campaignService.loadBrief.mockReturnValue(slowNewFoundationLookup);

    // Change the foundation. The brief should clear IMMEDIATELY, before the new lookup answers.
    await switchFoundation(foundationB);
    await fixture.whenStable();

    expect(savedBrief()).toBeNull();
    expect(savedBriefWarning()).toBeNull();

    // The eager clear above is synchronous, but the re-lookup is not: the pipeline debounces the
    // (slug, foundation) pair by 500ms. Waiting it out is what separates "cleared immediately"
    // from "cleared and never looked again" — without this the assertion below reads the call
    // made under the PREVIOUS foundation and passes for the wrong reason.
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    // The new lookup should still fire under the new foundation.
    expect(campaignService.loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-b', 'paid-marketing', '');

    // When it completes, the brief is offered again (under the new foundation).
    slowNewFoundationLookup.next({
      status: 'loaded',
      brief: { ...exampleBrief, selectedPlatforms: ['linkedin-ads'] },
      briefId: 'brief-under-b',
      etag: 'W/"v1"',
      approved: true,
    });
    await fixture.whenStable();

    expect(savedBrief()).not.toBeNull();
    expect(savedBrief()?.selectedPlatforms).toContain('linkedin-ads');
  });

  /**
   * Regression: if `skip(1)` were removed from the foundation-change subscription, the initial
   * foundation would trigger an immediate clear, leaving `savedBrief` empty forever (toObservable
   * replays the current value on subscribe). This test would fail on that bug.
   */
  it('does not clear on initial subscription to the foundation observable (skip(1) guards against replay)', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );

    // Type a URL; the lookup completes and sets the brief.
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    // A DIFFERENT slug, deliberately. Retyping the same one proves nothing here: `onUrlInput`
    // clears `savedBrief` eagerly and `distinctUntilChanged` then drops the unchanged
    // (slug, foundation) pair, so no lookup re-runs and the signal stays null whether or not
    // `skip(1)` is present. Only a slug that actually reaches `loadBrief` can show that the
    // foundation-change subscription did NOT fire on its replayed initial value.
    await typeEventUrl('https://events.example.com/kubecon-na-2026');

    expect(savedBrief()).toEqual(exampleBrief);
  });

  /**
   * Verify the combineLatest key includes both slug AND foundation. A brief under foundation-a
   * must not re-use the cached lookup result when the foundation changes to foundation-b,
   * even if the slug is the same. A failed test here indicates the `distinctUntilChanged` key is wrong.
   */
  it('re-runs lookup when foundation changes even if the slug is the same', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );

    // Lookup under foundation A.
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(campaignService.loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'paid-marketing', '');
    const firstCallCount = campaignService.loadBrief.mock.calls.length;

    // Switch foundation without changing the slug. This should trigger another lookup.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) =>
        s.next({ status: 'loaded', brief: { ...exampleBrief, selectedPlatforms: ['linkedin-ads'] }, briefId: 'brief-under-b', etag: 'W/"v1"', approved: true })
      )
    );
    await switchFoundation(foundationB);
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    expect(campaignService.loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-b', 'paid-marketing', '');
    expect(campaignService.loadBrief.mock.calls.length).toBeGreaterThan(firstCallCount);
  });

  /**
   * Regression: `distinctUntilChanged` must sit BEFORE `debounceTime`.
   *
   * With the debounce first, a key change does not reach `switchMap` for another 500ms, so the
   * PREVIOUS lookup stays subscribed across the window and its late response repopulates the
   * offer for a slug the user has already left. Comparing first means the change reaches
   * `switchMap` immediately and it unsubscribes the in-flight request.
   *
   * The first lookup is a Subject that answers only AFTER the slug changed, which is what makes
   * the two orderings distinguishable: under the buggy order its value still lands.
   */
  it('re-fetches the offer when the url changes and reverts inside the debounce window', async () => {
    // `distinctUntilChanged` must sit BEFORE `debounceTime`, and this is the case that proves it:
    // with the debounce first, a key that changes and reverts inside the 500ms window never
    // reaches the comparer as an intermediate value. The eager clear in `onUrlInput` has already
    // wiped `savedBrief`, the comparer then drops the reverted pair as unchanged, and no lookup
    // runs -- the offer stranded for a brief that exists.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-a', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    const component = fixture.componentInstance as unknown as {
      briefForm: { controls: { url: { setValue(v: string): void } } };
      onUrlInput(): void;
    };

    // Change and revert WITHOUT waiting out the debounce.
    component.briefForm.controls.url.setValue('https://events.example.com/oss-na-2026');
    component.onUrlInput();
    component.briefForm.controls.url.setValue('https://events.example.com/kubecon-eu-2026');
    component.onUrlInput();
    fixture.detectChanges();

    // The eager clear fired, so the offer is gone right now...
    expect(savedBrief()).toBeNull();

    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    // ...and must come back, because the original slug has to be looked up again.
    expect(savedBrief()).toEqual(exampleBrief);
  });

  it('drops an in-flight lookup when the slug changes before it answers', async () => {
    const slowFirstLookup = new Subject<CampaignBriefLoadResult>();
    campaignService.loadBrief.mockReturnValue(slowFirstLookup);

    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(campaignService.loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'paid-marketing', '');

    // Move to a different event before the first lookup answers. Its result is now stale.
    //
    // Typed WITHOUT waiting out the debounce, which is the whole point: under the buggy order
    // (debounce before distinct) the new key sits in the debounce window for 500ms while the
    // first lookup stays subscribed, so its late value still lands. Using the normal
    // `typeEventUrl` helper here would wait the window out first and both orderings would pass.
    const secondLookup = new Subject<CampaignBriefLoadResult>();
    campaignService.loadBrief.mockReturnValue(secondLookup);
    const component = fixture.componentInstance as unknown as {
      briefForm: { controls: { url: { setValue(v: string): void } } };
      onUrlInput(): void;
    };
    component.briefForm.controls.url.setValue('https://events.example.com/kubecon-na-2026');
    fixture.detectChanges();
    component.onUrlInput();

    // The abandoned lookup answers late. Nothing must come of it.
    slowFirstLookup.next({ status: 'loaded', brief: exampleBrief, briefId: 'stale-brief', etag: 'W/"v1"', approved: true });
    await fixture.whenStable();

    expect(savedBrief()).toBeNull();
  });

  /**
   * Clearing the URL field and retyping the SAME one must leave the offer intact.
   *
   * The naive guard — clear whenever the slug differs — loses it: emptying the field sets the
   * tracked slug to '' with no lookup issued, so retyping clears the offer again and pushes a
   * slug `distinctUntilChanged` may drop as unchanged, leaving nothing to re-fetch it. The
   * tracked slug therefore records what was last LOOKED UP rather than what was last typed.
   */
  it('keeps the restore offer when the url is cleared and the same one retyped', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    await typeEventUrl('');
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    expect(savedBrief()).toEqual(exampleBrief);
  });

  /**
   * Restoring must emit on `restoreSavedBriefRequested`, NOT `proceedToImplementation`.
   *
   * The parent persists whatever arrives on `proceedToImplementation`. A restored brief came
   * out of campaign-service moments earlier, so routing it there makes a read perform a write:
   * `saveBrief` finds the row and PUTs, bumping `version`, and what it writes is
   * `fromBriefResponse`'s reconstruction rather than the stored bytes — `event_details`,
   * `copy`, `keywords` and `targeting` are opaque in the service design, so anything the
   * adapter does not model is silently replaced. Asserting the CHANNEL is what pins that.
   */
  it('emits a restored brief on the restore output, not the generate output', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(savedBrief()).toEqual(exampleBrief);

    const restored: { brief: CampaignBriefOutput; briefId: string }[] = [];
    const generated: CampaignBriefOutput[] = [];
    fixture.componentInstance.restoreSavedBriefRequested.subscribe((e) => restored.push(e));
    fixture.componentInstance.proceedToImplementation.subscribe((b) => generated.push(b));

    (fixture.componentInstance as unknown as { restoreSavedBrief(): void }).restoreSavedBrief();
    await fixture.whenStable();

    // `approved` rides along with the id: campaign-service refuses a create from an unapproved
    // brief, and the parent files a restored brief as create-ready without it. `readAt` is the
    // refresh token this lookup was dispatched under — 0 for a page's first read, which is what
    // tells the parent this offer does NOT post-date anything it has written.
    expect(restored).toEqual([{ brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true, readAt: 0 }]);
    expect(generated).toEqual([]);
  });

  /**
   * The restore carries the brief ID, and that is load-bearing rather than incidental.
   *
   * The parent sends it with the next save as proof of ownership; without it the server treats
   * the save as unowned and REFUSES to replace, so a restored brief could never be saved back
   * (LFXV2-3200). Asserted separately from the channel test above because the two can regress
   * independently — emitting on the right output with a missing id is a silent half-fix.
   */
  it('carries the brief id with the restored brief', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-xyz', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    const restored: { brief: CampaignBriefOutput; briefId: string }[] = [];
    fixture.componentInstance.restoreSavedBriefRequested.subscribe((e) => restored.push(e));

    (fixture.componentInstance as unknown as { restoreSavedBrief(): void }).restoreSavedBrief();
    await fixture.whenStable();

    expect(restored).toHaveLength(1);
    expect(restored[0].briefId).toBe('brief-xyz');
  });

  /**
   * The cache this component keeps has to be invalidatable from outside, or the parent's writes
   * are invisible here forever.
   *
   * The lookup caches per `(slug, project, delivery, stage)` and this component is
   * visibility-toggled rather than destroyed, so the answer outlives every row change the parent
   * makes. The save-without-approval path depends on exactly this: the lookup legitimately found
   * NOTHING, the save then created the row, and the banner tells the user to go to Planning and
   * restore it. Without the token the key is unchanged, `distinctUntilChanged` drops the
   * re-emission, no second lookup runs, and no Restore button ever appears — a message naming an
   * action the product cannot perform.
   */
  it('re-runs the lookup when the parent reports it changed the stored row', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'none', brief: null, briefId: null, etag: null, approved: false }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    expect(campaignService.loadBrief).toHaveBeenCalledTimes(1);
    expect(savedBrief()).toBeNull();

    // The parent saved the row this lookup had just found nothing for.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-new', etag: 'W/"v1"', approved: false }))
    );
    fixture.componentRef.setInput('savedBriefRefreshToken', 1);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    expect(campaignService.loadBrief).toHaveBeenCalledTimes(2);
    expect(savedBrief()).toEqual(exampleBrief);
  });

  /**
   * The offer must carry the token its own lookup was DISPATCHED under, because that is the only
   * thing telling the parent whether this answer post-dates the parent's last write to the row.
   * Read at response time instead, an answer that left before a write could come back claiming
   * to be newer than it — and the parent would discard a record that is in fact the current one.
   */
  it('stamps the restore offer with the token its lookup was dispatched under', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: false }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');

    // The parent wrote to the row and announced it; this lookup runs after that.
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v2"', approved: true }))
    );
    fixture.componentRef.setInput('savedBriefRefreshToken', 7);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    const restored: { readAt: number }[] = [];
    fixture.componentInstance.restoreSavedBriefRequested.subscribe((e) => restored.push(e));
    (fixture.componentInstance as unknown as { restoreSavedBrief(): void }).restoreSavedBrief();
    await fixture.whenStable();

    expect(restored).toHaveLength(1);
    expect(restored[0].readAt).toBe(7);
  });

  /**
   * The token is OPAQUE — only change matters — so an unchanged one must not cost a request.
   * Re-setting the same value is what every unrelated change detection pass does.
   */
  it('does not re-run the lookup when the token is set to the value it already holds', async () => {
    campaignService.loadBrief.mockReturnValue(
      new Observable<CampaignBriefLoadResult>((s) => s.next({ status: 'loaded', brief: exampleBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }))
    );
    await typeEventUrl('https://events.example.com/kubecon-eu-2026');
    expect(campaignService.loadBrief).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('savedBriefRefreshToken', 0);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    expect(campaignService.loadBrief).toHaveBeenCalledTimes(1);
  });

  /**
   * And a bump before any URL has been typed must not fire a lookup for an empty slug. The token
   * observable emits immediately (it is a signal), so adding it to the `combineLatest` could have
   * started the pipeline on its own; `slugInput$` is a plain Subject with no initial value, which
   * is what keeps the gate closed.
   */
  it('does not look anything up when the token bumps before a url is entered', async () => {
    fixture.componentRef.setInput('savedBriefRefreshToken', 1);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(BRIEF_LOOKUP_DEBOUNCE_WAIT_MS);
    await fixture.whenStable();

    expect(campaignService.loadBrief).not.toHaveBeenCalled();
  });
});

/**
 * #4983: open the event's saved brief in the Plan editor, and edit an existing brief without being
 * able to move it to another event.
 */
describe('PlanningTabComponent editing an existing brief', () => {
  const storedBrief = {
    eventDetails: {
      slug: 'kubecon-eu-2026',
      name: 'KubeCon EU 2026',
      registrationUrl: 'https://events.example.com/kubecon-eu-2026',
      dates: '',
      city: '',
      countryCode: '',
      audience: '',
      themes: [],
      speakers: [],
      formatNotes: '',
      description: '',
      agendaUrl: '',
      cfpUrl: '',
      venueUrl: '',
      sponsorshipUrl: '',
    },
    structuredCopy: { google_search: { headlines: ['Stored headline'], descriptions: ['Stored description'] } },
    keywords: [{ term: 'kubecon', matchType: 'Exact', intentLevel: 'High', notes: '' }],
    hsUtm: 'utm-stored',
    totalBudget: 5000,
    campaignGoal: 'conversions',
    programType: 'events',
    deliveryType: 'paid-marketing',
    selectedPlatforms: ['google-ads', 'reddit-ads'],
    googleCallouts: [],
    redditCopy: { variants: [{ headline: 'Stored reddit headline' }] },
  } as unknown as CampaignBriefOutput;

  const programTypeConfig: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  interface EditInternals {
    step(): string;
    isEditing(): boolean;
    editingExistingBrief(): boolean;
    keywords(): { term: string }[];
    editSearchHeadlines: { set(v: string[]): void };
    eventDetails: { set(v: unknown): void };
    briefForm: FormGroup;
    openSavedBriefToEdit(): void;
    onUrlInput(): void;
    onProceedToImplementation(): void;
    reset(): void;
  }

  let fixture: ComponentFixture<PlanningTabComponent>;
  let loadBrief: Mock;
  const internals = (): EditInternals => fixture.componentInstance as unknown as EditInternals;
  const el = (testId: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`);

  // The lookup debounce runs on virtual time (#5980): RxJS `debounceTime` schedules through
  // `setInterval` and reads `Date`, so only those are faked. Angular's `setTimeout`-based
  // scheduler stays real, so `whenStable()` behaves exactly as before.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    // Pinned so a fixture dated this year is not read as an earlier edition next year (#6654).
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
  });

  afterEach(() => {
    fixture?.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();
    loadBrief = vi.fn();
    vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockImplementation(loadBrief);
    vi.spyOn(TestBed.inject(CampaignService), 'listEventBriefs').mockReturnValue(of({ briefs: [] }));
    const context = TestBed.inject(ProjectContextService);
    context.setRouteLensKind('foundation');
    context.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  const openInEditor = async (requestId = 1): Promise<void> => {
    fixture.componentRef.setInput('editRequest', { brief: storedBrief, requestId });
    fixture.detectChanges();
    await fixture.whenStable();
  };

  // The stored copy holds a Search block only, so the Plan step's Google campaign types reopen as Search alone (#6828).
  it('restores Search alone from a Search-only brief', async () => {
    await openInEditor();

    expect((fixture.componentInstance as unknown as { planDemandGen(): boolean }).planDemandGen()).toBe(false);
  });

  // Copy All copies the checked copy, not the raw stream the server's brief check has since trimmed (#6828).
  it('copies the brief copy rather than the streamed text', async () => {
    await openInEditor();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const internal = fixture.componentInstance as unknown as { copyBuffer: { set(v: string): void }; copyToClipboard(): void; briefCopyText(): string };
    internal.copyBuffer.set('{"google_search":{},"google_display":{}}');

    internal.copyToClipboard();
    vi.unstubAllGlobals();

    expect(writeText).toHaveBeenCalledWith(JSON.stringify(storedBrief.structuredCopy, null, 2));
    // The raw-copy pane renders the same text, so what is shown and what is copied agree.
    expect(internal.briefCopyText()).toBe(JSON.stringify(storedBrief.structuredCopy, null, 2));
  });

  it('offers Open to edit beside Restore, and emits the offer with its provenance rather than proceeding', async () => {
    loadBrief.mockReturnValue(of({ status: 'loaded', brief: storedBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }));
    internals().briefForm.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    internals().onUrlInput();
    await vi.advanceTimersByTimeAsync(550);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el('planning-open-saved-brief'), 'no Open to edit action on the restore offer').not.toBeNull();
    const opened: unknown[] = [];
    const restored: unknown[] = [];
    const proceeded: unknown[] = [];
    fixture.componentInstance.openSavedBriefRequested.subscribe((v) => opened.push(v));
    fixture.componentInstance.restoreSavedBriefRequested.subscribe((v) => restored.push(v));
    fixture.componentInstance.proceedToImplementation.subscribe((v) => proceeded.push(v));

    internals().openSavedBriefToEdit();

    // The id and validator go with it: the parent records ownership from them before the editor
    // opens, so the edited brief can be saved over this row.
    expect(opened).toEqual([{ brief: storedBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true, readAt: 0 }]);
    expect(restored).toEqual([]);
    expect(proceeded).toEqual([]);
  });

  it('opens a requested brief on the review step, in the editor, with the stored copy', async () => {
    await openInEditor();

    expect(internals().step()).toBe('review');
    expect(internals().editingExistingBrief()).toBe(true);
    expect(internals().isEditing(), 'the brief opened read-only, not in the editor').toBe(true);
    expect(
      internals()
        .keywords()
        .map((k) => k.term)
    ).toEqual(['kubecon']);
    expect(el('planning-success-banner')?.textContent).toContain("Editing this event's brief");
  });

  it('holds the event fixed while editing: the URL is read-only and Proceed keeps the stored slug', async () => {
    await openInEditor();

    expect(internals().briefForm.controls['url'].disabled, 'the URL stayed editable on an existing brief').toBe(true);
    // The event is named by its slug, the row's key: the Registration URL beside it is editable (#5490).
    expect(el('planning-edit-existing-url')?.textContent?.trim()).toBe('kubecon-eu-2026');

    const proceeded: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
    internals().editSearchHeadlines.set(['Edited headline']);
    // Whatever the planner holds as the event, Proceed files the brief under the STORED event.
    internals().eventDetails.set({ ...storedBrief.eventDetails, slug: 'some-other-event' });
    internals().onProceedToImplementation();

    expect(proceeded).toHaveLength(1);
    expect(proceeded[0].eventDetails.slug).toBe('kubecon-eu-2026');
    expect((proceeded[0].structuredCopy?.['google_search'] as { headlines: string[] }).headlines).toEqual(['Edited headline']);
    // What this planner does not model rides through from the stored brief instead of being dropped.
    expect(proceeded[0].redditCopy).toEqual(storedBrief.redditCopy);
    expect(proceeded[0].googleCallouts, 'an emptied callout list came back as absent').toEqual([]);
    expect(proceeded[0].hsUtm).toBe('utm-stored');
  });

  it('opens a brief with no Google copy read-only, so Proceed adds no empty Google blocks, and keeps an absent goal absent', async () => {
    const redditOnly = {
      ...storedBrief,
      structuredCopy: { reddit_ads: { variants: [{ headline: 'Stored reddit headline' }] } },
      keywords: [],
      campaignGoal: null,
      selectedPlatforms: ['reddit-ads'],
    } as unknown as CampaignBriefOutput;
    fixture.componentRef.setInput('editRequest', { brief: redditOnly, requestId: 7 });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(internals().step()).toBe('review');
    expect(internals().isEditing(), 'the Google-only editor opened on a brief with no Google copy').toBe(false);

    const proceeded: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
    internals().onProceedToImplementation();

    expect(proceeded[0].structuredCopy?.['google_search']).toBeUndefined();
    expect(proceeded[0].campaignGoal, 'a goal nobody chose was stored').toBeNull();
  });

  it('closes a previous edit session when the next brief opens without the editor', async () => {
    await openInEditor(1);
    expect(internals().isEditing()).toBe(true);

    const copyless = { ...storedBrief, structuredCopy: null, keywords: [], selectedPlatforms: ['reddit-ads'] } as unknown as CampaignBriefOutput;
    fixture.componentRef.setInput('editRequest', { brief: copyless, requestId: 2 });
    fixture.detectChanges();
    await fixture.whenStable();

    expect(internals().isEditing(), "the previous brief's editor stayed open").toBe(false);
    const proceeded: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
    internals().onProceedToImplementation();
    expect(proceeded[0].structuredCopy, "the previous brief's Google copy was written into this one").toBeNull();
    expect(proceeded[0].keywords).toEqual([]);
  });

  it('writes no Google block the brief did not have when only its keywords are edited', async () => {
    const keywordsOnly = { ...storedBrief, structuredCopy: { reddit_ads: { variants: [] } } } as unknown as CampaignBriefOutput;
    fixture.componentRef.setInput('editRequest', { brief: keywordsOnly, requestId: 3 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(internals().isEditing()).toBe(true);

    const proceeded: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
    internals().onProceedToImplementation();

    expect(proceeded[0].structuredCopy?.['google_search'], 'an empty Search block was added').toBeUndefined();
    expect(proceeded[0].structuredCopy?.['google_display'], 'an empty Display block was added').toBeUndefined();
    expect(proceeded[0].structuredCopy?.['reddit_ads']).toEqual({ variants: [] });
  });

  it('keeps the stored HubSpot token and the stored LinkedIn copy when neither was changed here', async () => {
    const linkedInCopy = {
      variants: [{ introText: 'Stored intro', headline: 'Stored LinkedIn headline', imageAssetId: 'asset-1' }],
      recommendedGeoTargets: [],
      recommendedTargetingProfile: 'cloud-native',
    };
    const withLinkedIn = {
      ...storedBrief,
      selectedPlatforms: ['google-ads', 'linkedin-ads'],
      structuredCopy: {
        google_search: { headlines: ['Stored headline'], descriptions: ['Stored description'] },
        linkedin_sponsored: { variants: [{ intro_text: 'Stored intro', headline: 'Stored LinkedIn headline' }] },
      },
      linkedInCopy,
    } as unknown as CampaignBriefOutput;
    fixture.componentRef.setInput('editRequest', { brief: withLinkedIn, requestId: 4 });
    fixture.detectChanges();
    await fixture.whenStable();
    // A lookup for whatever the URL field named answered after the brief opened.
    (fixture.componentInstance as unknown as { hsUtm: { set(v: string | null): void } }).hsUtm.set('utm-of-another-event');

    const proceeded: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
    internals().editSearchHeadlines.set(['Edited headline']);
    internals().onProceedToImplementation();

    expect(proceeded[0].hsUtm, "another event's token was saved on this brief").toBe('utm-stored');
    expect(proceeded[0].linkedInCopy, 'a Google-only edit rebuilt the LinkedIn copy and dropped its fields').toEqual(linkedInCopy);
  });

  it('writes a Google block the brief lacked once the editor gives it text', async () => {
    const keywordsOnly = { ...storedBrief, structuredCopy: { reddit_ads: { variants: [] } } } as unknown as CampaignBriefOutput;
    fixture.componentRef.setInput('editRequest', { brief: keywordsOnly, requestId: 5 });
    fixture.detectChanges();
    await fixture.whenStable();

    const proceeded: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
    internals().editSearchHeadlines.set(['A new search headline']);
    internals().onProceedToImplementation();

    expect((proceeded[0].structuredCopy?.['google_search'] as { headlines: string[] }).headlines).toEqual(['A new search headline']);
    expect(proceeded[0].structuredCopy?.['google_display']).toBeUndefined();
  });

  it('forgets an abandoned HubSpot lookup, so the same URL can be looked up again later', async () => {
    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = 'Kubecon Eu 2026';
    await openInEditor(6);

    expect((fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent).toBe('');
  });

  it('frees the event again on New Brief', async () => {
    await openInEditor();
    internals().reset();
    fixture.detectChanges();

    expect(internals().editingExistingBrief()).toBe(false);
    expect(internals().briefForm.controls['url'].enabled).toBe(true);
    expect(internals().step()).toBe('input');
  });

  it('applies each request once, so a repeated value does not reopen a brief the user left', async () => {
    await openInEditor(1);
    internals().reset();
    fixture.detectChanges();

    fixture.componentRef.setInput('editRequest', { brief: storedBrief, requestId: 1 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(internals().step()).toBe('input');

    await openInEditor(2);
    expect(internals().step()).toBe('review');
  });

  /**
   * #5490: the paid editor's Registration URL. The scrape leaves it empty for an event page with no
   * registration link yet, every ad platform refuses a create whose saved brief has none, and this
   * field is the only place to set it.
   */
  describe('Registration URL (#5490)', () => {
    interface UrlInternals {
      isEditing(): boolean;
      eventDetails(): CampaignEventDetails | null;
      paidEditForm: FormGroup;
      paidEditError(): string;
      editSearchHeadlines: { set(v: string[]): void };
      saveEdits(): void;
      cancelEdit(): void;
      onProceedToImplementation(): void;
    }
    const urlInternals = (): UrlInternals => fixture.componentInstance as unknown as UrlInternals;
    const typeUrl = (value: string): void => urlInternals().paidEditForm.controls['registrationUrl'].setValue(value);

    it('seeds the field from the brief and saves a corrected https URL with it, on the stored event', async () => {
      await openInEditor();
      fixture.detectChanges();
      expect(el('planning-registration-url-edit'), 'no Registration URL field in the paid editor').not.toBeNull();
      expect(urlInternals().paidEditForm.controls['registrationUrl'].value).toBe('https://events.example.com/kubecon-eu-2026');

      const proceeded: CampaignBriefOutput[] = [];
      fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
      typeUrl('  https://events.example.com/kubecon-eu-2026/register/  ');
      urlInternals().onProceedToImplementation();

      expect(proceeded).toHaveLength(1);
      expect(proceeded[0].eventDetails.registrationUrl).toBe('https://events.example.com/kubecon-eu-2026/register/');
      // The URL is not the row's key, so the brief stays on its event.
      expect(proceeded[0].eventDetails.slug).toBe('kubecon-eu-2026');
      expect(proceeded[0].eventDetails.name).toBe('KubeCon EU 2026');
    });

    it('sets a URL on a brief generated without one, and the strip stops warning', async () => {
      const noUrl = { ...storedBrief, eventDetails: { ...storedBrief.eventDetails, registrationUrl: '' } } as unknown as CampaignBriefOutput;
      fixture.componentRef.setInput('editRequest', { brief: noUrl, requestId: 11 });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(el('planning-registration-url-missing'), 'an empty registration URL was not called out').not.toBeNull();
      expect(el('planning-registration-url-value')).toBeNull();

      typeUrl('https://events.example.com/kubecon-eu-2026/register/');
      urlInternals().saveEdits();
      fixture.detectChanges();

      expect(urlInternals().isEditing()).toBe(false);
      expect(urlInternals().eventDetails()?.registrationUrl).toBe('https://events.example.com/kubecon-eu-2026/register/');
      expect(el('planning-registration-url-missing')).toBeNull();
      expect(el('planning-registration-url-value')?.textContent?.trim()).toBe('https://events.example.com/kubecon-eu-2026/register/');
    });

    it.each([
      ['an http:// address, which Meta refuses', 'http://events.example.com/register'],
      ['an address with no scheme', 'events.example.com/register'],
      ['https: without //, which Go reads as having no host', 'https:events.example.com/register'],
      ['a third slash after https://, which Go also reads as having no host', 'https:///events.example.com/register'],
      ['a private host', 'https://localhost/register'],
      ['a user name and password', 'https://user:secret@events.example.com/register'],
      ['a semicolon in the query, which Go refuses', 'https://events.example.com/register?ref=a;b'],
      ['a malformed percent escape', 'https://events.example.com/register%zz'],
      ['an empty @ userinfo', 'https://@events.example.com/register'],
      ['an emptied field', '   '],
    ])('refuses %s: the editor stays open with its message, and nothing is applied or emitted', async (_label, value) => {
      await openInEditor();
      const proceeded: CampaignBriefOutput[] = [];
      fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
      urlInternals().editSearchHeadlines.set(['Edited headline']);
      typeUrl(value);

      urlInternals().onProceedToImplementation();
      fixture.detectChanges();

      expect(proceeded, 'the brief was handed on with the refused URL').toEqual([]);
      expect(urlInternals().isEditing()).toBe(true);
      expect(el('planning-registration-url-error')?.textContent?.trim()).toBe('Enter the full registration link, starting with https://.');
      expect(urlInternals().eventDetails()?.registrationUrl).toBe('https://events.example.com/kubecon-eu-2026');
      // Refused before anything was applied, so the copy edit is not half-saved either.
      expect((fixture.componentInstance as unknown as { getSearchCopy(): { headlines: string[] } }).getSearchCopy().headlines).toEqual(['Stored headline']);
    });

    it('scrolls the refusal into view, since Save & Proceed sits below the copy editor', async () => {
      const scrolled: Element[] = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element) {
        scrolled.push(this);
      };
      try {
        await openInEditor();
        typeUrl('http://events.example.com/register');

        urlInternals().onProceedToImplementation();
        fixture.detectChanges();
        await fixture.whenStable();

        expect(scrolled.map((node) => node.getAttribute('data-testid'))).toEqual(['planning-registration-url-error']);
      } finally {
        Element.prototype.scrollIntoView = original;
      }
    });

    it('saves a URL onto a stored brief that carries no registrationUrl at all, instead of throwing', async () => {
      const withoutUrl: Partial<CampaignEventDetails> = { ...storedBrief.eventDetails };
      delete withoutUrl.registrationUrl;
      const legacy = { ...storedBrief, eventDetails: withoutUrl } as unknown as CampaignBriefOutput;
      fixture.componentRef.setInput('editRequest', { brief: legacy, requestId: 13 });
      fixture.detectChanges();
      await fixture.whenStable();

      typeUrl('https://events.example.com/kubecon-eu-2026/register/');
      urlInternals().saveEdits();

      expect(urlInternals().isEditing()).toBe(false);
      expect(urlInternals().eventDetails()?.registrationUrl).toBe('https://events.example.com/kubecon-eu-2026/register/');
    });

    it('does not judge a URL the operator left unchanged, so an http one already on the brief does not block a copy edit', async () => {
      const httpBrief = {
        ...storedBrief,
        eventDetails: { ...storedBrief.eventDetails, registrationUrl: 'http://events.example.com/kubecon-eu-2026' },
      } as unknown as CampaignBriefOutput;
      fixture.componentRef.setInput('editRequest', { brief: httpBrief, requestId: 12 });
      fixture.detectChanges();
      await fixture.whenStable();
      const proceeded: CampaignBriefOutput[] = [];
      fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));
      urlInternals().editSearchHeadlines.set(['Edited headline']);

      urlInternals().onProceedToImplementation();

      expect(proceeded).toHaveLength(1);
      expect(proceeded[0].eventDetails.registrationUrl).toBe('http://events.example.com/kubecon-eu-2026');
      expect((proceeded[0].structuredCopy?.['google_search'] as { headlines: string[] }).headlines).toEqual(['Edited headline']);
    });

    it('carries the URL on a freshly generated brief too, where there is no stored brief to lay it over', async () => {
      const c = fixture.componentInstance as unknown as {
        step: { set(v: string): void };
        eventDetails: { set(v: unknown): void };
        structuredCopy: { set(v: unknown): void };
        enterEditMode(): void;
      };
      c.step.set('review');
      c.eventDetails.set({ ...storedBrief.eventDetails, registrationUrl: '' });
      c.structuredCopy.set(storedBrief.structuredCopy);
      c.enterEditMode();
      fixture.detectChanges();
      expect(internals().editingExistingBrief()).toBe(false);
      const proceeded: CampaignBriefOutput[] = [];
      fixture.componentInstance.proceedToImplementation.subscribe((b) => proceeded.push(b));

      typeUrl('https://events.example.com/kubecon-eu-2026/register/');
      urlInternals().onProceedToImplementation();

      expect(proceeded).toHaveLength(1);
      expect(proceeded[0].eventDetails.registrationUrl).toBe('https://events.example.com/kubecon-eu-2026/register/');
    });

    it('Save Edits refuses the same way, and Cancel discards the edit and its message', async () => {
      await openInEditor();
      typeUrl('http://events.example.com/register');
      urlInternals().saveEdits();
      expect(urlInternals().isEditing()).toBe(true);
      expect(urlInternals().paidEditError()).not.toBe('');

      urlInternals().cancelEdit();

      expect(urlInternals().isEditing()).toBe(false);
      expect(urlInternals().paidEditError()).toBe('');
      expect(urlInternals().eventDetails()?.registrationUrl).toBe('https://events.example.com/kubecon-eu-2026');
    });
  });

  // #7378: the Display copy's call to action is a select that keeps and flags an off-list value, its long headlines
  // are edited and saved with it, and the counters measure Google's width.
  it('flags an off-list call to action, saves edited long headlines, and counts a double-width line twice', async () => {
    const displayBrief = {
      ...storedBrief,
      structuredCopy: {
        ...storedBrief.structuredCopy,
        google_display: {
          headlines: ['大会'],
          long_headlines: ['Stored long headline'],
          descriptions: ['Stored display description'],
          call_to_action: 'Register Now',
        },
      },
    } as unknown as CampaignBriefOutput;
    const c = fixture.componentInstance as unknown as {
      enterEditMode(): void;
      saveEdits(): void;
      cancelEdit(): void;
      paidEditForm: FormGroup;
      getDisplayCopy(): Record<string, unknown>;
    };
    const control = (name: string) => c.paidEditForm.get(name)!;
    const byTest = (attr: string): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector(`[data-test="${attr}"]`);
    // Opening a brief with Google copy opens the editor, its call to action and long headlines on the paid edit form.
    fixture.componentRef.setInput('editRequest', { brief: displayBrief, requestId: 21 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(byTest('planning-display-cta-select'), 'the call to action is not an lfx-select').not.toBeNull();
    expect(control('callToAction').value, 'the saved off-list call to action was dropped').toBe('Register Now');
    expect(el('planning-display-cta-unlisted')).not.toBeNull();
    expect((byTest('planning-display-long-headline-input') as HTMLInputElement | null)?.value).toBe('Stored long headline');
    expect(el('planning-display-copy-edit')?.textContent).toContain('4/30');

    c.cancelEdit();
    fixture.detectChanges();
    expect(el('planning-display-cta-unlisted-saved'), 'the saved off-list call to action was not flagged').not.toBeNull();
    expect(el('planning-display-long-headlines')?.textContent).toContain('Stored long headline');

    c.enterEditMode();
    fixture.detectChanges();
    control('longHeadlines.0.text').setValue('Edited long headline');
    control('callToAction').setValue('Book Now');
    fixture.detectChanges();
    expect(el('planning-display-cta-unlisted')).toBeNull();
    c.saveEdits();
    fixture.detectChanges();

    expect(c.getDisplayCopy()['long_headlines']).toEqual(['Edited long headline']);
    expect(c.getDisplayCopy()['call_to_action']).toBe('Book Now');
    expect(el('planning-display-cta-unlisted-saved')).toBeNull();
  });

  // Survey too: it rides the email planner's restore, which has no per-send editor to open.
  it.each(['email', 'survey'] as const)('offers no Open to edit on the %s planner', async (deliveryType) => {
    fixture.componentRef.setInput('deliveryType', deliveryType);
    fixture.detectChanges();
    loadBrief.mockReturnValue(of({ status: 'loaded', brief: storedBrief, briefId: 'brief-123', etag: 'W/"v1"', approved: true }));
    internals().briefForm.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    internals().onUrlInput();
    await vi.advanceTimersByTimeAsync(550);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el('planning-restore-brief')).not.toBeNull();
    expect(el('planning-open-saved-brief')).toBeNull();
  });
});

/**
 * LFXV2-3201: the planner serves both delivery types from one component, moded by `deliveryType`.
 *
 * These pin the three things that differ, because each can regress on its own and two of the
 * three fail SILENTLY — a stray `platforms` on the request still returns a valid brief, and a
 * re-shown Ad Channels card still lets the user proceed. Only the `canGenerate` regression is
 * loud, and it is the one that blocked the channel before this ticket.
 */
describe('PlanningTabComponent delivery-type mode', () => {
  let fixture: ComponentFixture<PlanningTabComponent>;
  let generateBrief: Mock;

  const programTypeConfig: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  function canGenerate(): boolean {
    return (fixture.componentInstance as unknown as { canGenerate(): boolean }).canGenerate();
  }

  /** Fill only the fields the form marks required, so validity is the sole remaining variable. */
  function fillRequiredFields(): void {
    const form = (fixture.componentInstance as unknown as { briefForm: FormGroup }).briefForm;
    form.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    fixture.detectChanges();
  }

  /**
   * Deselect every ad platform, which the paid default pre-populates with google-ads.
   *
   * Writes the signal rather than clicking, because in email mode the Ad Channels card is not
   * rendered and there IS no click path. That is the point: the email assertion below is that
   * `canGenerate` does not consult the platform set at all, so it must hold for a set the UI
   * cannot produce. The paid case is the one where a user reaches this state by clicking.
   */
  function clearPlatforms(): void {
    (fixture.componentInstance as unknown as { selectedPlatforms: { set(v: Set<string>): void } }).selectedPlatforms.set(new Set());
    fixture.detectChanges();
  }

  async function build(deliveryType?: 'paid-marketing' | 'email'): Promise<void> {
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    if (deliveryType) {
      fixture.componentRef.setInput('deliveryType', deliveryType);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  // The lookup debounce runs on virtual time (#5980): RxJS `debounceTime` schedules through
  // `setInterval` and reads `Date`, so only those are faked. Angular's `setTimeout`-based
  // scheduler stays real, so `whenStable()` behaves exactly as before.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    // Pinned so a fixture dated this year is not read as an earlier edition next year (#6654).
    vi.setSystemTime(new Date('2026-06-01T00:00:00Z'));
  });

  afterEach(() => {
    fixture?.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    // Never completes: generate() stays in flight, so the request argument is observable without
    // the component advancing past 'generating' and clearing the state under test.
    generateBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'generateBrief').mockImplementation(generateBrief);

    const projectContextService = TestBed.inject(ProjectContextService);
    projectContextService.setRouteLensKind('foundation');
    projectContextService.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
  });

  it('hides the Ad Channels card in email mode', async () => {
    await build('email');
    // querySelector, not debugElement.query: the latter walks the LOGICAL tree and resolves nodes
    // that are no longer rendered, which would make this assertion vacuous.
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-platforms-section"]')).toBeNull();
  });

  it('keeps the Ad Channels card in paid mode', async () => {
    await build('paid-marketing');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-platforms-section"]')).not.toBeNull();
  });

  it('defaults to paid mode when deliveryType is not bound', async () => {
    // The input is additive: the paid container binds nothing, so an omitted binding must keep
    // exactly the pre-3201 behaviour rather than silently switching a live tab to email.
    await build();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-platforms-section"]')).not.toBeNull();
  });

  /**
   * Email looks a saved brief up, and asks for it AS EMAIL.
   *
   * This test previously asserted the opposite — that email suppressed the lookup entirely —
   * because storage was keyed `(foundation, event)` with no delivery dimension BEFORE LFXV2-3198, so the row an
   * email caller found was whatever surface wrote last, and a paid brief restored into an email
   * plan brings RSA headlines and a keyword list that mean nothing there.
   *
   * The row now records which surface authored it and `loadBrief` reports a brief from the other
   * surface as absent, so the suppression is no longer what keeps the two apart — the delivery
   * argument is. Asserting on the ARGUMENT rather than merely on the call is the point: a lookup
   * that fired without it would silently be answered as paid, which is the defect this replaces.
   */
  // The stage is part of the lookup key, so switching sends must re-ask rather than filter. One
  // event holds a CFP Launch and a Registration Push at once; asking without the stage found the
  // paid brief's empty stage and answered "no brief" for a series sitting in storage.
  it('re-asks when the email stage changes, because each send is its own brief', async () => {
    const loadBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockImplementation(loadBrief);
    vi.spyOn(TestBed.inject(CampaignService), 'listEventBriefs').mockReturnValue(of({ briefs: [] }));

    await build('email');
    fixture.componentRef.setInput('emailStage', 'CFP Launch');
    const component = fixture.componentInstance as unknown as { briefForm: FormGroup; onUrlInput(): void };
    component.briefForm.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    fixture.detectChanges();
    component.onUrlInput();
    await vi.advanceTimersByTimeAsync(600);
    await fixture.whenStable();

    expect(loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'email', 'CFP Launch');

    // Seed a restore offer, or the clearing assertion below is vacuous: `savedBrief` is null for
    // the whole test otherwise, so it would pass with the clearing removed. Verified -- without
    // this line, dropping `emailStage$` from the clearing subscription still passed.
    (fixture.componentInstance as unknown as { savedBrief: { set(v: unknown): void } }).savedBrief.set({
      eventDetails: { slug: 'kubecon-eu-2026' },
    });

    // A different send of the same series is a DIFFERENT brief, so this must issue its own lookup.
    loadBrief.mockClear();
    fixture.componentRef.setInput('emailStage', 'Final Countdown');
    fixture.detectChanges();
    // BEFORE the debounce. The offer must clear the moment the stage changes, not when the
    // replacement lookup answers -- otherwise the previous stage's Restore button stays clickable
    // for the whole 500ms window and restores the wrong send. The foundation-switch tests above
    // assert the same thing for their half of the key.
    expect(
      (fixture.componentInstance as unknown as { savedBrief(): unknown }).savedBrief(),
      'the previous stage Restore offer survived into the debounce window'
    ).toBeNull();

    await vi.advanceTimersByTimeAsync(600);
    await fixture.whenStable();

    expect(loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'email', 'Final Countdown');
  });

  // A stage change invalidated the restore OFFER but left the GENERATED draft standing: the
  // review step, its event details and any in-flight generate all survived. The previous stage's
  // draft was then Proceed-able under the new stage's label, and `onProceedToImplementation`
  // stamps the CURRENT stage onto whatever content is there -- persisting one stage's copy as a
  // different send.
  it('discards a generated draft when the stage changes', async () => {
    await build('email');
    fixture.componentRef.setInput('emailStage', 'CFP Launch');
    fixture.detectChanges();

    const priv = fixture.componentInstance as unknown as {
      step: { set(v: string): void; (): string };
      eventDetails: { set(v: unknown): void; (): unknown };
    };
    // A draft sitting on the review step, as after a completed generate.
    priv.step.set('review');
    priv.eventDetails.set({ slug: 'kubecon-eu-2026', name: 'KubeCon EU 2026' });

    fixture.componentRef.setInput('emailStage', 'Final Countdown');
    fixture.detectChanges();

    expect(priv.step(), 'the previous stage draft stayed on the review step').toBe('input');
    expect(priv.eventDetails(), 'the previous stage event details survived the stage change').toBeNull();
  });

  // The stage-change reset must not take the HubSpot state with it. That state is keyed by project
  // and event, neither of which a stage change touches, and nothing re-runs the lookup afterwards
  // (`lastLookedUpEvent` is unchanged, so it early-returns) -- so losing it silently drops
  // attribution from every brief generated after a stage switch.
  it('keeps the HubSpot utm across a stage change', async () => {
    await build('email');
    fixture.componentRef.setInput('emailStage', 'CFP Launch');
    fixture.detectChanges();

    const priv = fixture.componentInstance as unknown as {
      hsUtm: { set(v: string | null): void; (): string | null };
      step: { set(v: string): void; (): string };
      hsUtmChosenByOperator: boolean;
      handleSSEEvent(e: { type: string; data: unknown }): void;
    };
    priv.hsUtm.set('kubecon-eu-2026-utm');
    priv.hsUtmChosenByOperator = true;
    priv.step.set('review');

    fixture.componentRef.setInput('emailStage', 'Final Countdown');
    fixture.detectChanges();

    expect(priv.step(), 'the draft should still be discarded').toBe('input');
    expect(priv.hsUtm(), 'the stage-change reset cleared the HubSpot utm').toBe('kubecon-eu-2026-utm');
    // The operator's choice survives too (#6552): the next generation's own answer does not replace it.
    priv.handleSSEEvent({ type: 'hubspot_utm', data: { hsUtm: 'someone-elses-token' } });
    expect(priv.hsUtm(), 'a generation replaced the token the operator chose').toBe('kubecon-eu-2026-utm');
  });

  it('looks a saved brief up in email mode, scoped to the email surface', async () => {
    const loadBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockImplementation(loadBrief);
    vi.spyOn(TestBed.inject(CampaignService), 'listEventBriefs').mockReturnValue(of({ briefs: [] }));

    await build('email');
    // The stage is BOUND, as the parent always binds it. `(email, '')` is not an identity any
    // brief can have -- paid has no series, an email send is always some stage -- and campaign
    // service refuses the pair with a 400. The input's `''` default is reachable only by mounting
    // this component standalone, which is a test artifact: every one of the twelve email types
    // maps to a stage, so `selectedEmailStage()` is never empty in the running app.
    fixture.componentRef.setInput('emailStage', 'Registration Push');
    const component = fixture.componentInstance as unknown as { briefForm: FormGroup; onUrlInput(): void };
    component.briefForm.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    fixture.detectChanges();
    component.onUrlInput();
    await vi.advanceTimersByTimeAsync(600);
    await fixture.whenStable();

    expect(loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'email', 'Registration Push');
  });

  it('still looks up a saved brief in paid mode', async () => {
    const loadBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockImplementation(loadBrief);
    vi.spyOn(TestBed.inject(CampaignService), 'listEventBriefs').mockReturnValue(of({ briefs: [] }));

    await build('paid-marketing');
    const component = fixture.componentInstance as unknown as { briefForm: FormGroup; onUrlInput(): void };
    component.briefForm.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    fixture.detectChanges();
    component.onUrlInput();
    await vi.advanceTimersByTimeAsync(600);
    await fixture.whenStable();

    expect(loadBrief).toHaveBeenCalled();
  });

  /**
   * The server refuses an email refine, so offering the button would walk the user into a
   * guaranteed error. Asserted on the review step, which is the only place it renders.
   */
  it('does not offer Refine Brief in email mode', async () => {
    await build('email');
    (fixture.componentInstance as unknown as { step: { set(v: string): void } }).step.set('review');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-refine-brief-btn"]')).toBeNull();
  });

  it('offers Refine Brief in paid mode', async () => {
    await build('paid-marketing');
    (fixture.componentInstance as unknown as { step: { set(v: string): void } }).step.set('review');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-refine-brief-btn"]')).not.toBeNull();
  });

  // Wiring only (#6560): the rules live in campaign-brief-targeting.utils.spec.ts and the block's rows in its own spec.
  it('shows the Google targeting block for a brief whose Google copy has targeting, and hides it otherwise', async () => {
    await build('paid-marketing');
    const priv = fixture.componentInstance as unknown as { step: { set(v: string): void }; structuredCopy: { set(v: Record<string, unknown> | null): void } };
    const block = (): HTMLElement | null => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-brief-targeting"]');
    priv.step.set('review');
    priv.structuredCopy.set({
      google_search: {
        headlines: ['Register now'],
        recommended_geos: ['ES'],
        recommended_audience: { approach: 'prospecting', segments: ['In-market: Cloud'] },
      },
    });
    fixture.detectChanges();

    expect(block()?.textContent).toContain('Spain');
    expect(block()?.textContent).toContain('In-market: Cloud');

    priv.structuredCopy.set({ google_search: { headlines: ['Register now'] } });
    fixture.detectChanges();

    expect(block()).toBeNull();
  });

  /**
   * Edit and Copy All are as wrong for email as Refine was, and guarding only Refine left the two
   * worse ones behind: Edit opens an EMPTY editor whose Save Edits writes empty
   * `google_search`/`google_display` objects onto an email brief, and Copy All silently copies an
   * empty buffer. Both entry points to Edit are covered — the header one and the action row.
   */
  it('hides the ad-copy actions in email mode', async () => {
    await build('email');
    (fixture.componentInstance as unknown as { step: { set(v: string): void } }).step.set('review');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="planning-refine-brief-btn"]')).toBeNull();
    expect(host.querySelector('[data-testid="planning-edit-brief-btn"]')).toBeNull();
    expect(host.querySelector('[data-testid="planning-copy-all-btn"]')).toBeNull();
    expect(host.querySelector('[data-testid="planning-edit-btn"]')).toBeNull();
    // Delivery-agnostic, so it must SURVIVE — otherwise this test would pass on a template that
    // rendered no review step at all.
    expect(host.querySelector('[data-testid="planning-proceed-btn"]')).not.toBeNull();
  });

  it('keeps the ad-copy actions in paid mode', async () => {
    await build('paid-marketing');
    const inst = fixture.componentInstance as unknown as Record<string, any>;
    inst['step'].set('review');
    // Copy All is additionally gated on the buffer it copies, so a paid brief that HAS copy is
    // what proves the actions survive. Without this the assertion below would pass for the wrong
    // reason on a brief that simply had nothing to copy.
    inst['copyBuffer'].set('{"google_search":{"headlines":["a"]}}');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="planning-refine-brief-btn"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="planning-edit-brief-btn"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="planning-copy-all-btn"]')).not.toBeNull();
  });

  /**
   * A Microsoft-ONLY paid brief is not email, so `!isEmail()` admits it, but it has no ad copy:
   * Microsoft contributes no copy keys, so `campaign-proxy` emits an empty `copy_structured` and
   * streams no copy token, leaving `copyBuffer` empty. Copy All then wrote an EMPTY clipboard with
   * no feedback — the same silent failure the email guard exists to prevent.
   *
   * Asserted on the buffer rather than on the platform name so the guard also covers any future
   * copy-less platform. Refine and Edit deliberately SURVIVE here: unlike email, this brief has a
   * non-null `structuredCopy` (the empty object), so both are functional.
   */
  it('hides Copy All on a paid brief that produced no ad copy', async () => {
    await build('paid-marketing');
    const inst = fixture.componentInstance as unknown as Record<string, any>;
    inst['step'].set('review');
    inst['copyBuffer'].set('');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="planning-copy-all-btn"]')).toBeNull();
    // Not the email guard firing by accident: the other two ad-copy actions are still rendered.
    expect(host.querySelector('[data-testid="planning-refine-brief-btn"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="planning-edit-brief-btn"]')).not.toBeNull();
  });

  it('hides the Budget card in email mode', async () => {
    await build('email');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-budget-section"]')).toBeNull();
  });

  // The card no longer offers a Google Drive image folder: nothing read it, and ad images come from
  // the Implement tab's Upload images library.
  it('keeps the Budget card in paid mode, without the removed Drive folder field', async () => {
    await build('paid-marketing');
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="planning-budget-section"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="planning-drive-url-input"]')).toBeNull();
  });

  // Goal, Target Audience and Value Prop are read only by the PAID prompt builders, every one of
  // which is gated off for email -- so on an event email the card was three inputs that changed nothing.
  it('hides the Campaign Details card for an event email and keeps it for paid', async () => {
    await build('email');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-details-section"]')?.classList.contains('hidden')).toBe(true);

    await build('paid-marketing');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-details-section"]')?.classList.contains('hidden')).toBe(false);
  });

  /**
   * The card being hidden is not on its own enough. The control still exists, so a value can
   * reach it without the card rendering — restoring a paid brief repopulates the form. The server
   * appends "Total Campaign Budget: $N" to the copy prompt, so a stray value would put a paid-ad
   * number into an email brief rather than merely go unread.
   */
  it('drops a populated budget from the email generation request', async () => {
    await build('email');
    fillRequiredFields();
    const form = (fixture.componentInstance as unknown as { briefForm: FormGroup }).briefForm;
    form.controls['totalBudget'].setValue('5000');
    fixture.detectChanges();

    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    // Arg 0 is the project slug the BFF's FGA middleware scopes access to — a wrong or empty
    // value here would 403 a legitimately-scoped campaign manager without this test noticing.
    expect(generateBrief.mock.calls[0][0]).toBe('foundation-a');
    expect(generateBrief.mock.calls[0][1].totalBudget).toBeUndefined();
  });

  it('sends a populated budget in paid mode', async () => {
    await build('paid-marketing');
    fillRequiredFields();
    const form = (fixture.componentInstance as unknown as { briefForm: FormGroup }).briefForm;
    form.controls['totalBudget'].setValue('5000');
    fixture.detectChanges();

    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    expect(generateBrief.mock.calls[0][0]).toBe('foundation-a');
    expect(generateBrief.mock.calls[0][1].totalBudget).toBe(5000);
  });

  // #7041: the token picked on Plan travels with the request, so generation does not look the event up again.
  it('sends the HubSpot token the Plan tab holds with the generation request', async () => {
    await build('paid-marketing');
    fillRequiredFields();
    const plan = fixture.componentInstance as unknown as {
      lastLookedUpEvent: string;
      briefForm: { controls: { url: { value: string; setValue(value: string): void } } };
      extractEventName(url: string): string;
      selectHsMatch(hsUtm: string, name: string): void;
      onUrlInput(): void;
      generate(): void;
    };
    plan.lastLookedUpEvent = plan.extractEventName(plan.briefForm.controls.url.value.trim());
    plan.selectHsMatch('KubeCon-EU-2027', 'KubeCon EU 2027');
    fixture.detectChanges();

    plan.generate();
    await fixture.whenStable();

    expect(generateBrief.mock.calls[0][1].hsUtm).toBe('KubeCon-EU-2027');
  });

  it("does not send the previous event's HubSpot token when the URL changed before its lookup ran", async () => {
    await build('paid-marketing');
    fillRequiredFields();
    const plan = fixture.componentInstance as unknown as {
      lastLookedUpEvent: string;
      briefForm: { controls: { url: { value: string; setValue(value: string): void } } };
      extractEventName(url: string): string;
      selectHsMatch(hsUtm: string, name: string): void;
      onUrlInput(): void;
      generate(): void;
    };
    plan.lastLookedUpEvent = plan.extractEventName(plan.briefForm.controls.url.value.trim());
    plan.selectHsMatch('KubeCon-EU-2027', 'KubeCon EU 2027');
    plan.briefForm.controls.url.setValue('https://events.linuxfoundation.org/open-source-summit-north-america/');
    plan.onUrlInput();

    plan.generate();
    await fixture.whenStable();

    expect(generateBrief.mock.calls[0][1].hsUtm).toBeUndefined();
  });

  it('allows generation in email mode with no ad platform selected', async () => {
    await build('email');
    fillRequiredFields();
    clearPlatforms();
    expect(canGenerate()).toBe(true);
  });

  it('still requires an ad platform in paid mode', async () => {
    await build('paid-marketing');
    fillRequiredFields();
    clearPlatforms();
    expect(canGenerate()).toBe(false);
  });

  it('omits platforms from the generation request in email mode', async () => {
    await build('email');
    fillRequiredFields();
    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    expect(generateBrief).toHaveBeenCalledTimes(1);
    expect(generateBrief.mock.calls[0][0]).toBe('foundation-a');
    const request = generateBrief.mock.calls[0][1];
    // Absent, not empty: `[]` would claim the user deselected every channel rather than that ad
    // channels do not apply. `toBeUndefined` alone would pass on an explicit `platforms: undefined`,
    // so assert the key is not present at all.
    expect('platforms' in request).toBe(false);
    // The discriminator is the half that actually works. Omitting `platforms` alone does NOT stop
    // ad generation — the server reads an absent list as the paid default — so without this
    // assertion, deleting `deliveryType` from the request would leave this test green while
    // restoring the exact AI spend the test is named for.
    expect(request.deliveryType).toBe('email');
  });

  it('sends platforms in the generation request in paid mode', async () => {
    await build('paid-marketing');
    fillRequiredFields();
    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    expect(generateBrief).toHaveBeenCalledTimes(1);
    expect(generateBrief.mock.calls[0][0]).toBe('foundation-a');
    expect(generateBrief.mock.calls[0][1].platforms).toEqual(['google-ads']);
    expect(generateBrief.mock.calls[0][1].googleCampaignTypes).toEqual(['search', 'demand-gen']);
  });

  // The Plan step's Google campaign types (#6828): unticking Demand Gen plans Search alone.
  it('sends Search alone once Demand Gen is unticked', async () => {
    await build('paid-marketing');
    fixture.detectChanges();
    const demandGen = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="planning-google-type-demand-gen"] [data-testid="ui-checkbox-input"]'
    ) as HTMLInputElement;
    demandGen.checked = false;
    demandGen.dispatchEvent(new Event('change'));
    fillRequiredFields();
    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    expect(generateBrief.mock.calls[0][1].googleCampaignTypes).toEqual(['search']);
  });

  // Demand Gen can be planned alone (#6901): unticking Search sends Demand Gen alone, and only the last ticked box locks.
  it('sends Demand Gen alone once Search is unticked', async () => {
    await build('paid-marketing');
    fixture.detectChanges();
    const box = (type: string): HTMLInputElement =>
      (fixture.nativeElement as HTMLElement).querySelector(
        `[data-testid="planning-google-type-${type}"] [data-testid="ui-checkbox-input"]`
      ) as HTMLInputElement;
    box('search').checked = false;
    box('search').dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(box('demand-gen').disabled).toBe(true);
    expect(box('search').disabled).toBe(false);
    fillRequiredFields();
    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    expect(generateBrief.mock.calls[0][1].googleCampaignTypes).toEqual(['demand-gen']);
  });

  /**
   * X in the picker (`twitterCreateEnabled`). `CAMPAIGN_PLATFORMS` keeps it `disabled: true`; only an
   * explicit yes makes the tile selectable, and a chosen X travels to the generator, which serves it
   * with no copy or keywords.
   */
  describe('X tile', () => {
    const tile = (): HTMLButtonElement =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-platform-twitter-ads"]') as HTMLButtonElement;

    it.each([
      ['unanswered', null],
      ['answered no', false],
    ])('keeps X "Coming soon" and unclickable while the capability is %s', async (_label, enabled) => {
      await build('paid-marketing');
      fixture.componentRef.setInput('twitterCreateEnabled', enabled);
      fixture.detectChanges();

      expect(tile().disabled).toBe(true);
      expect(tile().textContent).toContain('Coming soon');
      tile().click();
      expect((fixture.componentInstance as unknown as { isPlatformSelected(p: string): boolean }).isPlatformSelected('twitter-ads')).toBe(false);
    });

    it('makes X selectable on an explicit yes, and sends it to the generator with the rest', async () => {
      await build('paid-marketing');
      fixture.componentRef.setInput('twitterCreateEnabled', true);
      fixture.detectChanges();

      expect(tile().disabled).toBe(false);
      expect(tile().textContent).not.toContain('Coming soon');
      tile().click();
      fixture.detectChanges();
      fillRequiredFields();
      (fixture.componentInstance as unknown as { generate(): void }).generate();
      await fixture.whenStable();

      expect(generateBrief.mock.calls[0][1].platforms).toEqual(['google-ads', 'twitter-ads']);
      const selected = (fixture.componentInstance as unknown as { selectedPlatforms(): Set<string> }).selectedPlatforms();
      expect([...selected]).toEqual(['google-ads', 'twitter-ads']);
    });

    /**
     * Before any brief exists the parent has no per-brief answer, so the picker reads the
     * deployment's own (`GET /api/campaigns/twitter/create-capability`), and the parent's wins once it has one.
     */
    it.each([
      [{ enabled: true }, null, false],
      [{ enabled: false }, null, true],
      [{ enabled: true }, false, true],
    ])('reads the deployment answer %o with a parent answer of %s, leaving the tile disabled: %s', async (deployment, parent, disabled) => {
      vi.spyOn(TestBed.inject(CampaignService), 'getTwitterCreateCapability').mockReturnValue(of(deployment));
      await build('paid-marketing');
      fixture.componentRef.setInput('twitterCreateEnabled', parent);
      fixture.detectChanges();

      expect(tile().disabled).toBe(disabled);
    });

    it('reads the deployment answer for the active foundation, sending its slug', async () => {
      const read = vi.spyOn(TestBed.inject(CampaignService), 'getTwitterCreateCapability').mockReturnValue(of({ enabled: true }));
      await build('paid-marketing');

      expect(read).toHaveBeenCalledWith('foundation-a');
    });

    it('does not read the deployment answer with no foundation selected, and keeps X disabled', async () => {
      const read = vi.spyOn(TestBed.inject(CampaignService), 'getTwitterCreateCapability').mockReturnValue(of({ enabled: true }));
      TestBed.inject(ProjectContextService).clearFoundation(false);
      await build('paid-marketing');

      expect(read).not.toHaveBeenCalled();
      expect(tile().disabled).toBe(true);
    });

    it('keeps X disabled when the deployment read fails and the parent has no answer', async () => {
      vi.spyOn(TestBed.inject(CampaignService), 'getTwitterCreateCapability').mockReturnValue(throwError(() => new Error('down')));
      await build('paid-marketing');

      expect(tile().disabled).toBe(true);
    });

    it('offers Refine for an X-only selection, whose tweets are generated (#7017)', async () => {
      await build('paid-marketing');
      const c = fixture.componentInstance as unknown as { refineApplies(): boolean; selectedPlatforms: { set(v: Set<string>): void } };

      c.selectedPlatforms.set(new Set(['twitter-ads']));
      expect(c.refineApplies()).toBe(true);
      c.selectedPlatforms.set(new Set());
      expect(c.refineApplies()).toBe(false);
    });

    it('lets a selected X be cleared after the capability is withdrawn, and not chosen again', async () => {
      await build('paid-marketing');
      fixture.componentRef.setInput('twitterCreateEnabled', true);
      fixture.detectChanges();
      tile().click();
      fixture.componentRef.setInput('twitterCreateEnabled', false);
      fixture.detectChanges();

      expect(tile().disabled).toBe(false);
      tile().click();
      fixture.detectChanges();

      const selected = (fixture.componentInstance as unknown as { isPlatformSelected(p: string): boolean }).isPlatformSelected('twitter-ads');
      expect(selected).toBe(false);
      expect(tile().disabled).toBe(true);
    });
  });

  /**
   * LFXV2 issue #2439: `generate()` never unsubscribed a prior in-flight stream before starting a
   * new one, so both fetch streams ran concurrently and whichever answered LAST won regardless of
   * which the user was looking at. This pins the fix's actual mechanism -- retiring the old
   * `briefSubscription` before replacing it -- rather than the delivery race a raw-Subscriber
   * test can't reproduce (RxJS's `Subscriber.unsubscribe()` sets `isStopped` synchronously, so a
   * superseded stream's own already-queued `.next()` calls are blocked at the RxJS layer whether
   * or not `generateGeneration` exists; see that field's comment).
   */
  it('unsubscribes the prior generate stream before starting a new one', async () => {
    await build('paid-marketing');
    fillRequiredFields();

    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();
    const firstSubscription = (fixture.componentInstance as unknown as { briefSubscription: { closed: boolean } }).briefSubscription;

    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();

    expect(firstSubscription.closed, 'the prior generate stream was left subscribed').toBe(true);
  });

  /**
   * Mirrors 'drops a stale refine event through generateIsCurrent even when the delivery path
   * itself is not torn down' further below, but for `generate()`'s own callback -- the guard this
   * fix actually adds on the incident path itself. The 'unsubscribes the prior generate stream'
   * test above only proves RxJS's own `unsubscribe()` teardown; it would still pass if
   * `generateIsCurrent(generation)` were deleted from `generate()`'s `next`/`error`/`complete`
   * handlers. This bypasses that teardown the same way the refine test does, by reaching for the
   * captured Subscriber's `destination` directly, so the assertion turns on `generateIsCurrent`
   * itself, not on `unsubscribe()`.
   *
   * See the refine test's comment below for the RxJS 7.x `Subscriber.destination` internals this
   * depends on (pinned via `rxjs: ~7.8.2`).
   */
  it('drops a stale generate event through generateIsCurrent even when the delivery path itself is not torn down', async () => {
    let capturedSubscriber: { destination: { next(event: SSEEvent<CampaignSSEEventType>): void; isStopped?: boolean; closed?: boolean } } | undefined;
    const generateBriefStream = vi.fn().mockImplementation(
      () =>
        new Observable<SSEEvent<CampaignSSEEventType>>((subscriber) => {
          capturedSubscriber = subscriber as unknown as {
            destination: { next(event: SSEEvent<CampaignSSEEventType>): void; isStopped?: boolean; closed?: boolean };
          };
        })
    );
    vi.spyOn(TestBed.inject(CampaignService), 'generateBrief').mockImplementation(generateBriefStream);

    await build('paid-marketing');
    fillRequiredFields();
    const component = fixture.componentInstance as unknown as {
      structuredCopy: () => Record<string, unknown> | null;
      statusMessages: () => string[];
      generate(): void;
    };

    component.generate();
    await fixture.whenStable();
    // Captured before the second generate() unsubscribes this Subscriber, which would otherwise
    // null out its `destination` field -- this holds the ConsumerObserver itself, independent of
    // that field, so the later unsubscribe cannot erase our handle to it.
    const staleDestination = capturedSubscriber?.destination;
    expect(staleDestination, 'the generate stream Subscriber was never captured').toBeDefined();

    // Proves the capture is a live handle whose next() reaches the component's callback at all,
    // before anything has been unsubscribed.
    staleDestination!.next({ type: 'status', data: 'Generating...' });
    expect(component.statusMessages()).toContain('Generating...');

    component.generate();
    await fixture.whenStable();

    // After the unsubscribe above: the handle must still be an un-gated ConsumerObserver, not a
    // Subscriber whose own isStopped/closed would silently swallow the event below. If a future
    // RxJS/takeUntilDestroyed shape changes what `destination` is, this fails loudly here instead
    // of letting the stale-event assertion below pass vacuously for the wrong reason.
    expect(
      (staleDestination!.isStopped ?? false) || (staleDestination!.closed ?? false),
      'the delivery path was torn down by RxJS, so this test cannot isolate generateIsCurrent'
    ).toBe(false);

    staleDestination!.next({ type: 'copy_structured', data: { subject: 'Wrong Event From Stale Stream' } });

    expect(component.structuredCopy(), 'a stale generate event wrote into structuredCopy despite generateIsCurrent').toBeNull();
  });

  it('unsubscribes the in-flight generate stream on reset() (Cancel)', async () => {
    await build('paid-marketing');
    fillRequiredFields();

    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as { reset(): void; briefSubscription: { closed: boolean } };
    const subscription = component.briefSubscription;

    component.reset();

    expect(subscription.closed, 'reset() left the in-flight generate stream subscribed').toBe(true);
  });

  /**
   * LFXV2 issue #2439 remediation: the foundation-change handler previously advanced
   * `createGeneration` (invalidating an in-flight HubSpot create/lookup) but never touched
   * `briefSubscription`/`generateGeneration`, so a brief-generate stream started under
   * foundation A kept writing into `eventDetails`/`structuredCopy`/`step` after a switch to B.
   * The handler now opens with `reset()`, the same call proven above for Cancel, so it inherits
   * the identical unsubscribe guarantee.
   */
  it('unsubscribes the in-flight generate stream on a foundation switch', async () => {
    await build('paid-marketing');
    fillRequiredFields();

    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as { briefSubscription: { closed: boolean } };
    const subscription = component.briefSubscription;

    const projectContextService = TestBed.inject(ProjectContextService);
    projectContextService.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(subscription.closed, 'a foundation switch left the in-flight generate stream subscribed').toBe(true);
  });

  // Mirrors 'discards a generated draft when the stage changes' above: a foundation switch must
  // discard the GENERATED draft too, not just the create/lookup/restore-offer state that
  // `createGeneration` already guarded. Before the fix, a draft generated under A survived on the
  // review step and `onProceedToImplementation` would persist A's content as B's brief.
  it('discards a generated draft when the foundation changes', async () => {
    await build('paid-marketing');
    fillRequiredFields();

    const priv = fixture.componentInstance as unknown as {
      step: { set(v: string): void; (): string };
      eventDetails: { set(v: unknown): void; (): unknown };
    };
    priv.step.set('review');
    priv.eventDetails.set({ slug: 'kubecon-eu-2026', name: 'KubeCon EU 2026' });

    const projectContextService = TestBed.inject(ProjectContextService);
    projectContextService.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(priv.step(), 'the previous foundation draft stayed on the review step').toBe('input');
    expect(priv.eventDetails(), 'the previous foundation event details survived the switch').toBeNull();
  });

  it('unsubscribes a prior generate stream before starting a refine stream', async () => {
    const refineBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'refineBrief').mockImplementation(refineBrief);

    await build('paid-marketing');
    fillRequiredFields();
    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as {
      structuredCopy: { set(v: Record<string, unknown>): void };
      refineFeedback: { set(v: string): void };
      submitRefine(): void;
      briefSubscription: { closed: boolean };
    };
    const generateSubscription = component.briefSubscription;
    component.structuredCopy.set({ subject: 'Join us at KubeCon EU 2026' });

    component.refineFeedback.set('Make it shorter');
    component.submitRefine();

    expect(generateSubscription.closed, 'submitRefine() left the in-flight generate stream subscribed').toBe(true);
    // The goal rides along, so a refine keeps a conversions brief to High-intent keywords (#6447).
    expect(refineBrief.mock.calls[0]?.[1]).toMatchObject({ campaignGoal: 'conversions' });
  });

  /**
   * `generateGeneration` is kept as defense-in-depth beyond `unsubscribe()` (see that field's
   * comment) for a future `sse.service.ts` shape where a stream's delivery path might outlive its
   * own logical subscription -- exactly what a real `unsubscribe()` already forecloses, so it
   * can't be used to prove this guard matters. This bypasses RxJS's own teardown by invoking the
   * captured `Subscriber`'s inner `destination` directly rather than the `Subscriber` itself, so
   * the assertion turns on `generateIsCurrent` inside `submitRefine()`'s own callback -- not RxJS's
   * `isStopped` -- which is the property this guard exists to prove. A live-event probe (before
   * anything unsubscribes) proves the captured handle actually reaches the callback, and a second
   * check (after the superseding unsubscribe) proves `destination` is still the un-gated
   * ConsumerObserver rather than a Subscriber whose own `isStopped`/`closed` would otherwise
   * swallow the stale event below for the wrong reason. A future RxJS/takeUntilDestroyed shape
   * that changes this fails loudly at one of those checks instead of letting this test pass
   * vacuously.
   *
   * Depends on RxJS 7.x `Subscriber.destination` internals (pinned via `rxjs: ~7.8.2` in
   * apps/lfx-one/package.json) -- a failure here after an RxJS upgrade is that shape moving, not
   * a product regression.
   */
  it('drops a stale refine event through generateIsCurrent even when the delivery path itself is not torn down', async () => {
    let capturedSubscriber: { destination: { next(event: SSEEvent<CampaignSSEEventType>): void; isStopped?: boolean; closed?: boolean } } | undefined;
    const refineBrief = vi.fn().mockImplementation(
      () =>
        new Observable<SSEEvent<CampaignSSEEventType>>((subscriber) => {
          capturedSubscriber = subscriber as unknown as {
            destination: { next(event: SSEEvent<CampaignSSEEventType>): void; isStopped?: boolean; closed?: boolean };
          };
        })
    );
    vi.spyOn(TestBed.inject(CampaignService), 'refineBrief').mockImplementation(refineBrief);

    await build('paid-marketing');
    fillRequiredFields();
    (fixture.componentInstance as unknown as { generate(): void }).generate();
    await fixture.whenStable();
    const component = fixture.componentInstance as unknown as {
      structuredCopy: { (): Record<string, unknown> | null; set(v: Record<string, unknown>): void };
      refineFeedback: { set(v: string): void };
      refineStatusMessages: () => string[];
      submitRefine(): void;
    };
    component.structuredCopy.set({ subject: 'Join us at KubeCon EU 2026' });

    component.refineFeedback.set('Make it shorter');
    component.submitRefine();
    // Captured before the next submitRefine() unsubscribes this Subscriber, which would otherwise
    // null out its `destination` field -- this holds the ConsumerObserver itself, independent of
    // that field, so the later unsubscribe cannot erase our handle to it.
    const staleDestination = capturedSubscriber?.destination;
    expect(staleDestination, 'the refine stream Subscriber was never captured').toBeDefined();

    // Proves the capture is a live handle whose next() reaches the component's callback at all,
    // before anything has been unsubscribed.
    staleDestination!.next({ type: 'status', data: 'Refining...' });
    expect(component.refineStatusMessages()).toContain('Refining...');

    component.refineFeedback.set('Make it even shorter');
    component.submitRefine();

    // After the unsubscribe above: the handle must still be an un-gated ConsumerObserver, not a
    // Subscriber whose own isStopped/closed would silently swallow the event below. If a future
    // RxJS/takeUntilDestroyed shape changes what `destination` is, this fails loudly here instead
    // of letting the stale-event assertion below pass vacuously for the wrong reason.
    expect(
      (staleDestination!.isStopped ?? false) || (staleDestination!.closed ?? false),
      'the delivery path was torn down by RxJS, so this test cannot isolate generateIsCurrent'
    ).toBe(false);

    staleDestination!.next({ type: 'copy_structured', data: { subject: 'Wrong Event From Stale Stream' } });

    expect(component.structuredCopy()).toEqual({ subject: 'Join us at KubeCon EU 2026' });
  });

  /**
   * The Refine button is hidden in email mode, but `submitRefine` must still refuse rather than
   * rely on that. The `currentCopy` guard would otherwise SWALLOW the case — an email brief
   * generates no copy, so `structuredCopy` is null and the method returned silently, leaving
   * anyone who reached Refine (a restored paid brief, a future caller) pressing Regenerate and
   * watching nothing happen. Asserted with copy present so the refusal, not the guard, is what
   * this pins.
   */
  it('refuses an email refine with a message instead of silently doing nothing', async () => {
    const refineBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'refineBrief').mockImplementation(refineBrief);

    await build('email');
    const component = fixture.componentInstance as unknown as {
      structuredCopy: { set(v: Record<string, unknown>): void };
      refineFeedback: { set(v: string): void };
      errorMessage(): string | null;
      submitRefine(): void;
    };
    component.structuredCopy.set({ subject: 'Join us at KubeCon EU 2026' });
    component.refineFeedback.set('Make the subject shorter');
    component.submitRefine();
    await fixture.whenStable();

    expect(refineBrief).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe('Refining email copy is not supported yet.');
  });

  it('sends platforms in the refine request in paid mode', async () => {
    const refineBrief = vi.fn().mockReturnValue(new Subject());
    vi.spyOn(TestBed.inject(CampaignService), 'refineBrief').mockImplementation(refineBrief);

    await build('paid-marketing');
    const component = fixture.componentInstance as unknown as {
      structuredCopy: { set(v: Record<string, unknown>): void };
      refineFeedback: { set(v: string): void };
      submitRefine(): void;
    };
    component.structuredCopy.set({ searchHeadlines: ['Attend KubeCon EU 2026'] });
    component.refineFeedback.set('Make the headlines punchier');
    component.submitRefine();
    await fixture.whenStable();

    expect(refineBrief).toHaveBeenCalledTimes(1);
    expect(refineBrief.mock.calls[0][0]).toBe('foundation-a');
    expect(refineBrief.mock.calls[0][1].platforms).toEqual(['google-ads']);
  });
});

/**
 * LFXV2-2770: the email brief is a SCRAPE, and the scrape is what gets the date or the city wrong.
 * The generator is instructed to use these fields verbatim, so without an editor the only remedy
 * for a wrong value is to fix the event page upstream and re-scrape.
 */
describe('PlanningTabComponent email brief editing', () => {
  let fixture: ComponentFixture<PlanningTabComponent>;

  const programTypeConfig: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  const scraped = {
    name: 'MCP Dev Summit Nairobi',
    dates: 'March 3-4, 2026',
    city: 'Nairobi',
    countryCode: 'KE',
    audience: 'Developers',
    themes: [],
    registrationUrl: 'https://events.example.com/mcp-dev-summit-nairobi/',
    speakers: [],
    slug: 'mcp-dev-summit-nairobi',
    formatNotes: '',
  };

  interface EmailEditInternals {
    eventDetails: {
      set(v: unknown): void;
      (): { name: string; dates: string; city: string; audience: string; registrationUrl: string } | null;
    };
    isEditingEmailBrief(): boolean;
    emailEditForm: { controls: Record<string, { value: string | null; setValue(v: string): void }> };
    enterEmailEditMode(): void;
    saveEmailEdit(): void;
    cancelEmailEdit(): void;
  }

  function internals(): EmailEditInternals {
    return fixture.componentInstance as unknown as EmailEditInternals;
  }

  /**
   * The brief card lives inside the `step() === 'review'` branch, so a fixture left on the form
   * step renders nothing and every DOM assertion here would pass vacuously.
   */
  async function buildWithScrape(deliveryType: 'paid-marketing' | 'email' | 'survey' = 'email'): Promise<void> {
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.componentRef.setInput('deliveryType', deliveryType);
    fixture.detectChanges();
    await fixture.whenStable();
    internals().eventDetails.set(scraped);
    (fixture.componentInstance as unknown as { step: { set(v: string): void } }).step.set('review');
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    const projectContextService = TestBed.inject(ProjectContextService);
    projectContextService.setRouteLensKind('foundation');
    projectContextService.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
  });

  it("shows a survey brief's source text, and lets the operator correct it", async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'Closes 30 November.' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="planning-email-brief-source"]')?.textContent).toContain('Closes 30 November.');

    internals().enterEmailEditMode();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test="planning-email-edit-source"]')).not.toBeNull();
    internals().emailEditForm.controls['sourceText'].setValue('Closes 7 December.');
    internals().saveEmailEdit();

    expect((internals().eventDetails() as unknown as { sourceText: string }).sourceText).toBe('Closes 7 December.');
  });

  it("moves a Google Form survey's slug with an edited title, so its lookup still finds it", async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({
      ...scraped,
      registrationUrl: 'https://docs.google.com/forms/d/e/1FAIpQ/viewform',
      slug: 'old-title',
      sourceText: 'Old Title',
    });
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('2027 Developer Survey\nTen questions.');

    internals().saveEmailEdit();

    expect((internals().eventDetails() as unknown as { slug: string }).slug).toBe('2027-developer-survey');
  });

  it('refuses an emptied survey source in the editor and keeps it open with a field error', async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'Closes 30 November.' });
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('   \n  ');

    internals().saveEmailEdit();
    fixture.detectChanges();

    expect(internals().isEditingEmailBrief()).toBe(true);
    expect((internals().eventDetails() as unknown as { sourceText: string }).sourceText).toBe('Closes 30 November.');
    expect(fixture.nativeElement.querySelector('[data-testid="planning-email-edit-error"]')?.textContent).toContain('Paste the survey or report text');
  });

  it('does not hand off the old brief when the open edit is refused', async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'short' });
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('x'.repeat(3001));
    const handedOff: unknown[] = [];
    (fixture.componentInstance as unknown as { proceedToImplementation: { subscribe(f: (v: unknown) => void): void } }).proceedToImplementation.subscribe((v) =>
      handedOff.push(v)
    );

    (fixture.componentInstance as unknown as { onProceedToImplementation(): void }).onProceedToImplementation();

    // The editor stays open with its error; the previous facts do not go forward.
    expect(handedOff).toEqual([]);
    expect(internals().isEditingEmailBrief()).toBe(true);
  });

  it("refuses to save a survey source edit past campaign-service's limit", async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'short' });
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('x'.repeat(3001));

    internals().saveEmailEdit();

    expect(internals().isEditingEmailBrief()).toBe(true);
    expect((internals().eventDetails() as unknown as { sourceText: string }).sourceText).toBe('short');
  });

  it('refuses a survey source edit past the raw size, even when its spacing collapses to a short count', async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'short' });
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue(`A${' '.repeat(24000)}B`);

    internals().saveEmailEdit();

    expect(internals().isEditingEmailBrief()).toBe(true);
    expect((internals().eventDetails() as unknown as { sourceText: string }).sourceText).toBe('short');
  });

  it.each([[''], ['/survey'], ['not a link']])('refuses a survey link edit that is not a full web address (%j)', async (bad) => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'Title', registrationUrl: 'https://surveys.example.com/s/one' });
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['registrationUrl'].setValue(bad);

    internals().saveEmailEdit();

    expect(internals().isEditingEmailBrief()).toBe(true);
    expect(internals().eventDetails()?.registrationUrl).toBe('https://surveys.example.com/s/one');
  });

  it('refuses a Google Form title edit that leaves the survey with no slug', async () => {
    await buildWithScrape('survey');
    const formUrl = 'https://docs.google.com/forms/d/e/1FAIpQ/viewform';
    internals().eventDetails.set({ ...scraped, sourceText: 'Developer Survey', registrationUrl: formUrl, slug: 'developer-survey' } as never);
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('開発者調査');

    internals().saveEmailEdit();

    expect(internals().isEditingEmailBrief()).toBe(true);
    expect((internals().eventDetails() as unknown as { sourceText: string }).sourceText).toBe('Developer Survey');
  });

  it('clears a refused edit when the editor is cancelled and reopened', async () => {
    await buildWithScrape('survey');
    internals().eventDetails.set({ ...scraped, sourceText: 'short' });
    const refusal = fixture.componentInstance as unknown as { emailEditError(): string };
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('x'.repeat(3001));
    internals().saveEmailEdit();
    expect(refusal.emailEditError()).not.toBe('');

    internals().cancelEmailEdit();
    expect(refusal.emailEditError()).toBe('');

    internals().enterEmailEditMode();
    expect(refusal.emailEditError()).toBe('');
  });

  it("moves a survey's saved-brief lookup to the slug an edited title saves under", async () => {
    await buildWithScrape('survey');
    const formUrl = 'https://docs.google.com/forms/d/e/1FAIpQ/viewform';
    internals().eventDetails.set({ ...scraped, sourceText: 'Old Title', registrationUrl: formUrl });
    const form = fixture.componentInstance as unknown as {
      briefForm: { controls: Record<string, { value: string; setValue(v: string): void }> };
      currentSlug: string;
    };
    form.briefForm.controls['url'].setValue(formUrl);
    form.briefForm.controls['sourceText'].setValue('Old Title');
    expect(form.currentSlug).toBe('old-title');

    internals().enterEmailEditMode();
    internals().emailEditForm.controls['sourceText'].setValue('New Title');
    internals().saveEmailEdit();

    expect((internals().eventDetails() as unknown as { slug: string }).slug).toBe('new-title');
    expect(form.currentSlug).toBe('new-title');
  });

  it('renders the scraped brief so the user can see what generation will use', async () => {
    await buildWithScrape();
    const name = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-email-brief-name"]');
    // The VALUE, not just presence: an empty card would still satisfy a presence check.
    expect(name?.textContent?.trim()).toBe('MCP Dev Summit Nairobi');
  });

  it('seeds the editor from the scrape rather than opening blank', async () => {
    await buildWithScrape();
    internals().enterEmailEditMode();
    // An editor that opened blank would silently blank the brief on save.
    expect(internals().emailEditForm.controls['name'].value).toBe('MCP Dev Summit Nairobi');
    expect(internals().isEditingEmailBrief()).toBe(true);
  });

  it('writes the edit back into eventDetails, which is what generation reads', async () => {
    await buildWithScrape();
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['dates'].setValue('March 10-11, 2026');
    internals().saveEmailEdit();
    // Asserting the DESTINATION: an edit that stopped at the form would show the corrected date
    // on screen while content generation still sent the wrong one upstream.
    expect(internals().eventDetails()?.dates).toBe('March 10-11, 2026');
    expect(internals().isEditingEmailBrief()).toBe(false);
  });

  it('discards edits on cancel', async () => {
    await buildWithScrape();
    internals().enterEmailEditMode();
    internals().emailEditForm.controls['name'].setValue('Something else entirely');
    internals().cancelEmailEdit();
    expect(internals().eventDetails()?.name).toBe('MCP Dev Summit Nairobi');
  });

  it('flushes an open editor when the user clicks Proceed without saving', async () => {
    await buildWithScrape();
    const emitted: unknown[] = [];
    (fixture.componentInstance as unknown as { proceedToImplementation: { subscribe(f: (v: unknown) => void): void } }).proceedToImplementation.subscribe((v) =>
      emitted.push(v)
    );

    internals().enterEmailEditMode();
    internals().emailEditForm.controls['dates'].setValue('March 10-11, 2026');
    // Deliberately NOT calling saveEmailEdit: clicking Proceed straight from an open editor is
    // the ordinary path, and dropping the correction there sends the stale scrape to generation
    // while the user is looking at their edit on screen.
    (fixture.componentInstance as unknown as { onProceedToImplementation(): void }).onProceedToImplementation();

    expect((emitted[0] as { eventDetails: { dates: string } }).eventDetails.dates).toBe('March 10-11, 2026');
  });

  /**
   * A failed extraction must not INVENT a country.
   *
   * The fallback record is empty in every field except the name and slug, which are derived from
   * the URL the user typed -- but `countryCode` was hardcoded `'US'`, and it does not stay in the
   * UI: it reaches campaign-service's audience builder as `country`. So a failed scrape for a
   * Nairobi event built a UNITED STATES audience. Real, plausible and wrong, which is worse than
   * an audience that refuses to build.
   */
  /**
   * The country became editable BECAUSE the fallback stopped inventing one.
   *
   * Empty is the honest answer for a failed extraction, but without a field to correct it an
   * operator could not build a country-scoped audience at all — the fix would have traded a wrong
   * audience for no audience.
   */
  it('carries an operator-corrected country code into the emitted brief', async () => {
    await buildWithScrape();
    const emitted: unknown[] = [];
    (fixture.componentInstance as unknown as { proceedToImplementation: { subscribe(f: (v: unknown) => void): void } }).proceedToImplementation.subscribe((v) =>
      emitted.push(v)
    );

    internals().enterEmailEditMode();
    // Lower-case in, upper-case out: `countryNameFor` looks the code up case-sensitively.
    internals().emailEditForm.controls['countryCode'].setValue('ke');
    (fixture.componentInstance as unknown as { onProceedToImplementation(): void }).onProceedToImplementation();

    expect((emitted[0] as { eventDetails: { countryCode: string } }).eventDetails.countryCode).toBe('KE');
  });

  it('does not invent a country when event extraction produced nothing', async () => {
    // Built WITHOUT a scrape, so `eventDetails()` is null and the fallback record is what gets
    // emitted -- the state this test is about. `buildWithScrape` would set it and hide the case.
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.componentRef.setInput('deliveryType', 'email');
    fixture.detectChanges();
    await fixture.whenStable();

    const emitted: unknown[] = [];
    (fixture.componentInstance as unknown as { proceedToImplementation: { subscribe(f: (v: unknown) => void): void } }).proceedToImplementation.subscribe((v) =>
      emitted.push(v)
    );

    // No scrape: `eventDetails()` is null, so the fallback record is what gets emitted.
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue(
      'https://events.example.com/mcp-dev-summit-nairobi'
    );
    (fixture.componentInstance as unknown as { onProceedToImplementation(): void }).onProceedToImplementation();

    expect((emitted[0] as { eventDetails: { countryCode: string } }).eventDetails.countryCode).toBe('');
  });

  it('closes the editor when a new brief is generated', async () => {
    await buildWithScrape();
    internals().enterEmailEditMode();
    expect(internals().isEditingEmailBrief()).toBe(true);

    (fixture.componentInstance as unknown as { reset(): void }).reset();

    // The flag outliving its brief means the NEXT brief opens straight into an editor seeded from
    // the previous event, and saving then overwrites the new scrape with the old one.
    expect(internals().isEditingEmailBrief()).toBe(false);
  });

  it('does not render the brief card in paid mode', async () => {
    await buildWithScrape('paid-marketing');
    // Paid already has its own structured-copy editor plus the compact strip; a second card
    // would be a duplicate surface.
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-email-brief"]')).toBeNull();
  });

  it('drops the compact strip in email mode so the details are not shown twice', async () => {
    await buildWithScrape();
    // Targets the STRIP's own testid. Asserting on the card's testid instead could never fail:
    // the card is the only thing carrying it, so the count is 1 whether or not the strip renders.
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-event-strip"]')).toBeNull();
  });

  it('keeps the compact strip in paid mode', async () => {
    await buildWithScrape('paid-marketing');
    // The other half of the guard: scoping the strip to paid must not remove it from paid.
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-event-strip"]')).not.toBeNull();
  });

  // #6819: wiring only; the rule is `campaignBriefIsEarlierEdition`, tested in the shared package.
  it('says when the brief is for an edition that has already started, and not for an upcoming one', async () => {
    await buildWithScrape('paid-marketing');
    const pastEdition = (): Element | null => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-past-edition"]');

    internals().eventDetails.set({ ...scraped, dates: 'March 3-4, 2020' });
    fixture.detectChanges();
    expect(pastEdition()?.textContent).toContain('(March 3-4, 2020)');

    internals().eventDetails.set({ ...scraped, dates: 'March 3-4, 2099' });
    fixture.detectChanges();
    expect(pastEdition()).toBeNull();
  });

  it('passes the Post-Event stage to the rule, so the edition that just ran gets no warning', async () => {
    await buildWithScrape();
    const ran = new Date();
    ran.setDate(ran.getDate() - 30);
    const dates = `${ran.toLocaleString('en-US', { month: 'long' })} ${ran.getDate()}, ${ran.getFullYear()}`;
    internals().eventDetails.set({ ...scraped, dates });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-past-edition"]')).not.toBeNull();

    // A stage change resets the planner to the input step, so the review is put back before the
    // absence is asserted, and its presence anchors that assertion.
    fixture.componentRef.setInput('emailStage', 'Post-Event');
    fixture.detectChanges();
    internals().eventDetails.set({ ...scraped, dates });
    (fixture.componentInstance as unknown as { step: { set(v: string): void } }).step.set('review');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-review-step"]')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-past-edition"]')).toBeNull();
  });
  // The scrape is best-effort: a page that does not state its dates or venue yields an `event`
  // payload with those keys MISSING, while `CampaignEventDetails` declares every field as a
  // non-optional `string`. The stream handler previously asserted that shape with a cast instead
  // of building it, so `undefined` reached the template -- and `{{ details.dates }}` renders the
  // literal text "undefined" rather than nothing, which also landed in the edit form's inputs.
  //
  // Driven through the real SSE path rather than by exporting the helper: the defect was never in
  // the conversion alone, it was that nothing converted at all between the socket and the signal.
  it('turns a scrape that omitted fields into empty strings, never the string "undefined"', async () => {
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.detectChanges();
    await fixture.whenStable();
    const handler = fixture.componentInstance as unknown as { handleSSEEvent(e: SSEEvent<CampaignSSEEventType>): void };

    // Exactly what a page with no listed dates or venue produces: name and audience only.
    handler.handleSSEEvent({ type: 'event', data: { name: 'KubeCon EU', audience: 'developers' } } as SSEEvent<CampaignSSEEventType>);
    fixture.detectChanges();

    const details = internals().eventDetails() as CampaignEventDetails | null;
    expect(details).not.toBeNull();
    expect(details?.dates).toBe('');
    expect(details?.city).toBe('');
    // The specific regression: the rendered page must not contain the word rendered by an
    // undefined interpolation.
    expect(JSON.stringify(details)).not.toContain('undefined');
    // Arrays default to empty rather than undefined, so `@for` over them cannot throw.
    expect(details?.themes).toEqual([]);
    expect(details?.speakers).toEqual([]);
    // And what the scrape DID return survives untouched.
    expect(details?.name).toBe('KubeCon EU');
    expect(details?.audience).toBe('developers');
  });

  // A payload of the wrong shape entirely -- an upstream contract change, or an error object --
  // must not put a non-string into a field the template interpolates.
  it('ignores values of the wrong type rather than passing them through', async () => {
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.detectChanges();
    await fixture.whenStable();
    const handler = fixture.componentInstance as unknown as { handleSSEEvent(e: SSEEvent<CampaignSSEEventType>): void };

    handler.handleSSEEvent({ type: 'event', data: { name: 42, dates: null, themes: 'not-an-array' } } as unknown as SSEEvent<CampaignSSEEventType>);
    fixture.detectChanges();

    const details = internals().eventDetails() as CampaignEventDetails | null;
    expect(details?.name).toBe('');
    expect(details?.dates).toBe('');
    expect(details?.themes).toEqual([]);
  });

  interface ExtensionInternals {
    handleSSEEvent(e: SSEEvent<CampaignSSEEventType>): void;
    handleRefineSSEEvent(e: SSEEvent<CampaignSSEEventType>, feedback: string): void;
    googleCallouts(): string[];
    googleSitelinks(): { text: string; finalUrl: string }[];
    negativeKeywords(): string[];
    onProceedToImplementation(): void;
    reset(): void;
  }

  function extensions(): ExtensionInternals {
    return fixture.componentInstance as unknown as ExtensionInternals;
  }

  async function buildForExtensions(): Promise<void> {
    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  // The two extension events are carried straight through to the Implementation tab's editors,
  // so an unhandled type here is a silently dropped list -- the generator ran, the operator was
  // told it ran, and the editor opens empty.
  it('holds the callout and sitelink lists the generate stream sends', async () => {
    await buildForExtensions();

    extensions().handleSSEEvent({ type: 'callouts', data: ['Free To Attend'] } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({
      type: 'sitelinks',
      data: [{ text: 'View the Agenda', finalUrl: 'https://events.example.com/agenda' }],
    } as SSEEvent<CampaignSSEEventType>);

    expect(extensions().googleCallouts()).toEqual(['Free To Attend']);
    expect(extensions().googleSitelinks()).toEqual([{ text: 'View the Agenda', finalUrl: 'https://events.example.com/agenda' }]);
  });

  // The REFINE stream has no arm for either, because the server's refine path yields neither:
  // re-generating an extension list would overwrite whatever the operator has since edited into
  // it. A handler that quietly accepted them would undo that decision from the client side.
  it('ignores callouts and sitelinks arriving on the refine stream', async () => {
    await buildForExtensions();
    extensions().handleSSEEvent({ type: 'callouts', data: ['Free To Attend'] } as SSEEvent<CampaignSSEEventType>);

    extensions().handleRefineSSEEvent({ type: 'callouts', data: ['Replaced'] } as SSEEvent<CampaignSSEEventType>, 'more technical');

    expect(extensions().googleCallouts()).toEqual(['Free To Attend']);
  });

  // The negative-keyword list rides the same stream and is held the same way, but goes to the
  // OPTIMIZE tab's editor rather than the Implementation tab's: an unhandled type here is the same
  // silent drop, and the operator is told the list was generated while the editor opens blank.
  it('holds the negative-keyword list the generate stream sends', async () => {
    await buildForExtensions();

    extensions().handleSSEEvent({ type: 'negativeKeywords', data: ['free kubecon', 'kubecon jobs'] } as SSEEvent<CampaignSSEEventType>);

    expect(extensions().negativeKeywords()).toEqual(['free kubecon', 'kubecon jobs']);
  });

  // The same rule as the callouts and sitelinks above, reached by a different route: a refinement
  // regenerates the keywords and leaves the negatives standing. `streamRefinedBrief` never scrapes,
  // so it has no event details to rebuild a negative-keyword suggestion from, and a regeneration
  // there would replace a list grounded in the event page with one built from the URL alone.
  // Pinned here because the cost of getting it wrong is invisible: an arm added on this side
  // without the matching server yield is dead code that reads as a working feature.
  it('keeps the generated negative keywords through a refinement', async () => {
    await buildForExtensions();
    extensions().handleSSEEvent({ type: 'negativeKeywords', data: ['free kubecon'] } as SSEEvent<CampaignSSEEventType>);

    extensions().handleRefineSSEEvent({ type: 'keywords', data: [{ term: 'kubecon tickets' }] } as SSEEvent<CampaignSSEEventType>, 'more technical');

    expect(extensions().negativeKeywords()).toEqual(['free kubecon']);
  });

  // New Brief must leave nothing of the discarded brief behind: a stale sitelink points the next
  // event's ad at the previous event's agenda page.
  it('clears the generated lists on reset', async () => {
    await buildForExtensions();
    extensions().handleSSEEvent({ type: 'callouts', data: ['Free To Attend'] } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({
      type: 'sitelinks',
      data: [{ text: 'View the Agenda', finalUrl: 'https://events.example.com/agenda' }],
    } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({ type: 'negativeKeywords', data: ['free kubecon'] } as SSEEvent<CampaignSSEEventType>);

    extensions().reset();

    expect(extensions().googleCallouts()).toEqual([]);
    expect(extensions().googleSitelinks()).toEqual([]);
    // Carried on the same clear for the same reason: the previous event's exclusions are the wrong
    // list to open the next event's editor with.
    expect(extensions().negativeKeywords()).toEqual([]);
  });

  /**
   * The same clear, at the OTHER site that needs it — and the one the reset test above cannot
   * stand in for.
   *
   * `generate()` clears both lists before the new stream starts. Without it, a second generate
   * that produces no extensions — a page with no linkable sections, a model call that failed and
   * degraded to a status line — hands the Implementation tab the PREVIOUS event's lists, which
   * `onProceedToImplementation` emits as present values because they are non-empty. That is the
   * stale-sitelink defect the reset test names, reached by regenerating rather than by New Brief.
   */
  it('clears the generated lists when a new generation starts', async () => {
    await buildForExtensions();
    // Never completes, so the component stays in 'generating' and the cleared signals are
    // observable rather than overwritten by the new stream's own events.
    vi.spyOn(TestBed.inject(CampaignService), 'generateBrief').mockReturnValue(new Subject() as never);

    extensions().handleSSEEvent({ type: 'callouts', data: ['Free To Attend'] } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({
      type: 'sitelinks',
      data: [{ text: 'View the Agenda', finalUrl: 'https://events.example.com/agenda' }],
    } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({ type: 'negativeKeywords', data: ['free kubecon'] } as SSEEvent<CampaignSSEEventType>);

    // `generate()` returns early unless the form validates, which would make the assertions below
    // pass with the clears deleted.
    const form = (fixture.componentInstance as unknown as { briefForm: FormGroup }).briefForm;
    form.controls['url'].setValue('https://events.example.com/kubecon-eu-2026');
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { generate(): void }).generate();

    expect(extensions().googleCallouts()).toEqual([]);
    expect(extensions().googleSitelinks()).toEqual([]);
    expect(extensions().negativeKeywords()).toEqual([]);
  });

  /**
   * The hand-off is where `[]` and absence stop meaning the same thing. `populateFromBrief` and
   * `applyDraft` seed the Implementation tab's editors on `!== undefined`, so an emitted `[]`
   * CLEARS an editor the operator may have filled by hand, and stores `[]` on the saved row —
   * making the `null`-vs-`[]` contract those two functions are built on unreachable.
   *
   * Both halves are asserted, because an emitter hard-coded to `undefined` would pass the empty
   * case on its own.
   */
  it('emits the extension lists only when the generator produced them', async () => {
    await buildForExtensions();
    const emitted: CampaignBriefOutput[] = [];
    fixture.componentInstance.proceedToImplementation.subscribe((brief: CampaignBriefOutput) => emitted.push(brief));

    extensions().onProceedToImplementation();

    expect(emitted[0].googleCallouts).toBeUndefined();
    expect(emitted[0].googleSitelinks).toBeUndefined();
    // Held to the same rule, though nothing is cleared by an empty negative list: one reader of
    // these three emits should not have to hold two rules for them.
    expect(emitted[0].negativeKeywords).toBeUndefined();

    extensions().handleSSEEvent({ type: 'callouts', data: ['Free To Attend'] } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({
      type: 'sitelinks',
      data: [{ text: 'View the Agenda', finalUrl: 'https://events.example.com/agenda' }],
    } as SSEEvent<CampaignSSEEventType>);
    extensions().handleSSEEvent({ type: 'negativeKeywords', data: ['free kubecon'] } as SSEEvent<CampaignSSEEventType>);
    extensions().onProceedToImplementation();

    expect(emitted[1].googleCallouts).toEqual(['Free To Attend']);
    expect(emitted[1].googleSitelinks).toEqual([{ text: 'View the Agenda', finalUrl: 'https://events.example.com/agenda' }]);
    expect(emitted[1].negativeKeywords).toEqual(['free kubecon']);
  });
});

describe('PlanningTabComponent — HubSpot UTM states', () => {
  const foundationA = { uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' };
  const programTypeConfig: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  let fixture: ComponentFixture<PlanningTabComponent>;
  let lookup: Mock;
  let create: Mock;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    // A DEFAULT return, because the component re-runs the lookup on a foundation change and
    // tests that switch foundations do not always set one first. Without it the spy returns
    // undefined and `.pipe` throws an UNHANDLED error — which does not fail any individual
    // test, so the suite reports all-green locally while CI fails the run on the error count.
    // Tests that care about the answer override this with their own mockReturnValue.
    lookup = vi.fn(() => EMPTY);
    create = vi.fn();
    vi.spyOn(TestBed.inject(CampaignService), 'lookupHubSpotUtm').mockImplementation(lookup);
    vi.spyOn(TestBed.inject(CampaignService), 'createHubSpotUtm').mockImplementation(create);

    const ctx = TestBed.inject(ProjectContextService);
    ctx.setRouteLensKind('foundation');
    ctx.setFoundation(foundationA, false);

    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.detectChanges();
  });

  /** Reach the component's private lookup/create the way a click would. */
  function instance(): Record<string, { set(v: unknown): void } & (() => unknown)> {
    return fixture.componentInstance as unknown as Record<string, { set(v: unknown): void } & (() => unknown)>;
  }

  /**
   * Put a url in the field that the component will read back as `eventName`, and return that
   * read-back value.
   *
   * The round trip is NOT the identity: `extractEventName` title-cases each slug word, so
   * "KubeCon NA 2026" comes back as "Kubecon Na 2026". Tests must use the value the COMPONENT
   * derives, or `createInHubSpot`'s guard — which compares the live field against the event the
   * offer was raised for — refuses a create a real user could make.
   *
   * Written without emitting: these tests drive `lookupHubSpot` directly, and letting the
   * control fire would start a second, debounced lookup racing the one under test.
   */
  function setUrlFor(eventName: string): string {
    const slug = eventName.toLowerCase().replace(/ /g, '-');
    (
      fixture.componentInstance as unknown as {
        briefForm: { controls: { url: { setValue(v: string, o?: { emitEvent: boolean }): void } } };
      }
    ).briefForm.controls.url.setValue(`https://events.example.com/${slug}`, { emitEvent: false });
    return slug
      .split('-')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
      .join(' ');
  }

  function runLookup(result: unknown, eventName = 'KubeCon NA 2026'): void {
    // The lookup is driven with the name the FIELD yields, not the caller's spelling, so the
    // panel and the field agree — which is the state a real user is ever in, and the only one
    // in which createInHubSpot will act.
    const derived = setUrlFor(eventName);
    lookup.mockReturnValue(
      new Observable((s) => {
        s.next(result);
        s.complete();
      })
    );
    (fixture.componentInstance as unknown as { lookupHubSpot(name: string): void }).lookupHubSpot(derived);
    fixture.detectChanges();
  }

  /**
   * The create is the whole hazard: it writes into a namespace shared account-wide, and a
   * capped search has not proved the campaign is absent. Both directions are asserted so the
   * guard cannot be satisfied by suppressing the button unconditionally.
   */
  it('offers no create when the lookup was inconclusive, and offers one when it was not', () => {
    for (const [capped, wantButton] of [
      [true, false],
      [false, true],
    ] as const) {
      // A DIFFERENT event name each pass: lookupHubSpot returns early when the event is
      // unchanged, so a repeat with the same name would silently skip the second lookup and
      // assert against the first pass's rendering.
      runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped, inconclusive: capped }, `KubeCon NA 2026 ${capped}`);

      const el = fixture.nativeElement as HTMLElement;
      expect(!!el.querySelector('[data-testid="planning-hubspot-create-btn"]'), `capped=${capped}: create button`).toBe(wantButton);
      expect(!!el.querySelector('[data-testid="planning-hubspot-capped"]'), `capped=${capped}: capped notice`).toBe(!wantButton);
    }
  });

  /**
   * An AMBIGUOUS lookup must still reach the picker.
   *
   * The mapper deliberately reports found:false for a tie or a too-weak match, rather than
   * applying a token nobody chose — but it returns the candidates it refused to choose between.
   * Those arrive on the not-found path, which previously dropped them, leaving the operator with
   * no picker AND no create (inconclusive suppresses that too): a dead end where the one thing
   * they need, choosing between two named campaigns, was the thing removed.
   */
  it('renders the picker for an ambiguous lookup that returned candidates', () => {
    runLookup({
      found: false,
      hs_utm: null,
      campaign_name: '',
      all_matches: [
        { name: 'KubeCon Europe 2026', hs_utm: 'eu-token' },
        { name: 'KubeCon China 2026', hs_utm: 'cn-token' },
      ],
      capped: false,
      inconclusive: true,
    });

    const el = fixture.nativeElement as HTMLElement;
    const picker = el.querySelector('[data-testid="planning-hubspot-matches"]');
    expect(picker, 'the picker must render when candidates came back').toBeTruthy();
    expect(picker?.textContent).toContain('KubeCon Europe 2026');
    expect(picker?.textContent).toContain('KubeCon China 2026');
    // Create stays suppressed on purpose: one of these may BE this event under another name,
    // and creating would duplicate it in a namespace shared portal-wide.
    expect(!!el.querySelector('[data-testid="planning-hubspot-create-btn"]')).toBe(false);
    // ...so the caption must not offer it either. Every path that fills the picker without a
    // selected token also hides Create, so a caption naming it would contradict the notice
    // directly above on the one screen where both appear.
    expect(picker?.textContent).not.toContain('create a new campaign');
  });

  /** The lookup has no year, so it offers every edition; the edition's year picks one once it is known (#6935). */
  it("selects the offered campaign named for the edition's year once the generated event gives the year", () => {
    runLookup(
      {
        found: false,
        hs_utm: null,
        campaign_name: '',
        all_matches: [
          { name: 'KubeCon-EU-2026', hs_utm: 'eu-2026' },
          { name: 'KubeCon-EU-2027', hs_utm: 'eu-2027' },
        ],
        capped: false,
        inconclusive: true,
      },
      'KubeCon Europe'
    );
    const component = fixture.componentInstance as unknown as { hsUtm(): string | null; handleSSEEvent(event: { type: string; data: unknown }): void };
    expect(component.hsUtm(), 'no year yet, so nothing is picked').toBeNull();

    component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
    component.handleSSEEvent({ type: 'hubspot_utm', data: { hsUtm: null } });
    fixture.detectChanges();

    expect(component.hsUtm()).toBe('eu-2027');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-hubspot-status"]')?.textContent).toContain(
      'Matched this edition: KubeCon-EU-2027'
    );
  });

  it("matches again when the edition's dates are corrected to another year", () => {
    runLookup(
      {
        found: false,
        hs_utm: null,
        campaign_name: '',
        all_matches: [
          { name: 'KubeCon-EU-2026', hs_utm: 'eu-2026' },
          { name: 'KubeCon-EU-2027', hs_utm: 'eu-2027' },
        ],
        capped: false,
        inconclusive: true,
      },
      'KubeCon Europe'
    );
    const component = fixture.componentInstance as unknown as {
      hsUtm(): string | null;
      handleSSEEvent(event: { type: string; data: unknown }): void;
      emailEditForm: { controls: Record<string, { setValue(v: string): void }> };
      enterEmailEditMode(): void;
      saveEmailEdit(): void;
    };
    component.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
    expect(component.hsUtm()).toBe('eu-2027');

    // The generation's own answer naming the same campaign keeps it the edition's match.
    component.handleSSEEvent({ type: 'hubspot_utm', data: { hsUtm: 'eu-2027' } });

    const correctDates = (dates: string): void => {
      component.enterEmailEditMode();
      component.emailEditForm.controls['dates'].setValue(dates);
      component.saveEmailEdit();
    };
    correctDates('March 23-26, 2029');
    expect(component.hsUtm(), 'no campaign names 2029').toBeNull();
    correctDates('March 23-26, 2026');
    expect(component.hsUtm()).toBe('eu-2026');
  });

  it('matches the edition picked from the event list for a page already looked up', () => {
    runLookup(
      {
        found: false,
        hs_utm: null,
        campaign_name: '',
        all_matches: [
          { name: 'KubeCon-EU-2026', hs_utm: 'eu-2026' },
          { name: 'KubeCon-EU-2027', hs_utm: 'eu-2027' },
        ],
        capped: false,
        inconclusive: true,
      },
      'KubeCon Europe'
    );
    const component = fixture.componentInstance as unknown as { hsUtm(): string | null; onEventPicked(event: CampaignUpcomingEvent): void };
    const pick = (startDate: string): void =>
      component.onEventPicked({ id: '1', name: 'KubeCon Europe', url: 'https://events.example.com/kubecon-europe', startDate, virtual: false });

    pick('2027-03-15');
    expect(component.hsUtm()).toBe('eu-2027');
    pick('2026-03-15');
    expect(component.hsUtm()).toBe('eu-2026');

    // A generated event naming another year than the pick matches that year.
    const generated = component as unknown as { handleSSEEvent(event: { type: string; data: unknown }): void };
    generated.handleSSEEvent({ type: 'event', data: { name: 'KubeCon Europe', dates: 'March 23-26, 2027', slug: 'kubecon-europe' } });
    expect(component.hsUtm()).toBe('eu-2027');
  });

  /**
   * An unconfirmed create withdraws the create offer, deliberately — the campaign may already
   * exist. That leaves a fresh lookup as the only way to establish what happened, and
   * `lookupHubSpot` returns early while the event is unchanged, so retyping the same url is a
   * no-op. Without this control the operator is told to check and try again with nothing on the
   * page able to try.
   */
  it('offers a re-check after an unconfirmed create, and the re-check actually runs a lookup', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    create.mockReturnValue(
      new Observable((s) => {
        s.next({ created: false });
        s.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // The offer is withdrawn and the unknown is surfaced as a control, not just copy.
    expect(instance()['hsNotFound']()).toBe(false);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="planning-hubspot-create-btn"]')).toBeNull();
    const recheck = el.querySelector('[data-testid="planning-hubspot-recheck-btn"]') as HTMLButtonElement | null;
    expect(recheck).not.toBeNull();

    // And it must actually issue a lookup — clearing lastLookedUpEvent is what defeats the
    // early return, so a re-check that forgot to would silently do nothing.
    const before = lookup.mock.calls.length;
    lookup.mockReturnValue(
      new Observable((s) => {
        s.next({ found: true, hs_utm: 'kubecon-na-2026', campaign_name: 'KubeCon NA 2026', all_matches: [] });
        s.complete();
      })
    );
    recheck!.click();
    fixture.detectChanges();

    expect(lookup.mock.calls.length).toBe(before + 1);
    expect(instance()['hsUtm']()).toBe('kubecon-na-2026');
    // Resolved, so the re-check control goes away.
    expect(instance()['hsUnconfirmed']()).toBe(false);
  });

  /**
   * The component stays mounted when an ED switches foundations, and campaign-service selects
   * the HubSpot connection BY PROJECT -- so the same event name under a different foundation is
   * a different question. With the URL unchanged, an answer for foundation A must not populate
   * foundation B's panel, or B's brief carries A's token.
   */
  it('drops a lookup answer once the foundation has changed', () => {
    const pending = new Subject<unknown>();
    lookup.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');

    // The ED switches foundations while the lookup is in flight. The url field is untouched.
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();

    pending.next({ found: true, hs_utm: 'foundation-a-token', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false });
    fixture.detectChanges();

    expect(instance()['hsUtm'](), "foundation A's token landed on foundation B's panel").toBeFalsy();
  });

  /**
   * The stale-response guard stops a LATE answer landing; it does nothing about one that already
   * landed. campaign-service picks the HubSpot connection BY PROJECT, so a token found under
   * foundation A is an answer to a question nobody asked about B -- and the url does not change,
   * so nothing else re-runs the lookup. Left in place it rolls into B's brief, and A's Create
   * button stays live against B's portal.
   */
  it('re-asks the HubSpot question under the new foundation, rather than clearing and stopping', () => {
    // Put a url in the field, since the re-lookup reads the event from it.
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue(
      'https://events.example.com/kubecon-na-2026'
    );
    runLookup(
      { found: true, hs_utm: 'foundation-a-token', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false },
      // extractEventName title-cases the slug, and the guard compares against THAT -- so the
      // captured event must be what the component would derive from the field, not the raw slug.
      'Kubecon Na 2026'
    );
    expect(instance()['hsUtm']()).toBe('foundation-a-token');

    // The new foundation's portal answers differently.
    const before = lookup.mock.calls.length;
    lookup.mockReturnValue(
      new Observable((s) => {
        s.next({ found: true, hs_utm: 'foundation-b-token', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false });
        s.complete();
      })
    );
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();

    // Clearing alone left the panel DEAD: the component stays mounted and the url does not
    // change, so urlInput$ never fires and nothing else starts a lookup. The block stayed
    // hidden -- no create, no re-check -- until the operator retyped the same url.
    expect(lookup.mock.calls.length, 'the foundation change cleared the panel without re-asking').toBe(before + 1);
    expect(instance()['hsUtm'](), "foundation A's token survived into foundation B").toBe('foundation-b-token');
  });

  it('offers Create again for the same event under a different foundation', () => {
    // This ASSERTED THE OPPOSITE until Copilot pointed out the premise was false. The old
    // comment read "a different foundation is a different HubSpot portal" -- but the namespace
    // is the PORTAL, and two projects pointing at one portal is common under the LF umbrella
    // (campaign-service.service.ts:1374). No response carries a portal id, so the client cannot
    // tell the two cases apart.
    //
    // Between the two errors, this fails toward the recoverable one: a create genuinely needed
    // under a different portal is briefly withheld and the re-check resolves it once the lookup
    // answers there. The other direction writes a duplicate nobody can delete.
    const ctx = TestBed.inject(ProjectContextService);
    const first = new Subject<unknown>();
    create.mockReturnValue(first);
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    first.next({ created: true, hs_utm: 'tok', campaign_name: 'KubeCon NA 2026' });
    first.complete();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    fixture.detectChanges();

    // dealako, round 4 (blocking): keyed by event alone, this withheld Create PERMANENTLY for
    // that name under every other portal, above a false "Created in HubSpot" status -- and the
    // re-check reads the new portal, never finds it, and cannot clear the record. The key now
    // carries the foundation, so the suppression applies only where the create was made.
    //
    // KNOWN RESIDUAL RISK, recorded rather than hidden (Copilot, and it is right): foundation B
    // may share A's portal, in which case this not-found is HubSpot's post-create indexing lag
    // and offering Create can duplicate the campaign created at the start of this test. The
    // component cannot tell -- no lookup or create response carries a portal id.
    //
    // Chosen deliberately over the alternative, which dealako blocked: withholding here made
    // Create permanently unreachable under every OTHER portal with no way to recover. A
    // recoverable duplicate risk beats an unrecoverable lockout, and the in-flight guard still
    // covers the window where the duplicate is actually likely. When the response carries portal
    // identity, this expectation should flip to asserting the shared-portal case stays blocked.
    expect(instance()['hsCreateBlocked'](), 'Create stayed withheld under a portal where the campaign may not exist').toBe(false);
    expect(instance()['hsNotFound'](), 'should be a normal not-found under the new portal').toBe(true);
  });

  it('does not re-offer Create after a superseded create already succeeded', () => {
    // RED FIRST: this documents the gap Cursor found before any fix exists for it.
    //
    // A superseded create still makes a real campaign upstream. Its result is rightly discarded
    // for rendering -- the operator moved on -- but once nothing is in flight, returning to that
    // same event under the SAME foundation re-offers Create for a campaign that now exists. Two
    // projects on one HubSpot portal share the namespace, so the duplicate cannot be removed
    // from this UI.
    const ctx = TestBed.inject(ProjectContextService);
    const first = new Subject<unknown>();
    create.mockReturnValue(first);
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    // Supersede it, then come back to the same foundation.
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();

    // The superseded create SUCCEEDS upstream.
    first.next({ created: true, hs_utm: null, campaign_name: 'KubeCon NA 2026' });
    first.complete();
    fixture.detectChanges();

    // Back to the original foundation, same event, and the lookup still says not-found because
    // HubSpot has not indexed it yet.
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    fixture.detectChanges();

    expect(instance()['hsCreatesInFlight'](), 'nothing should still be in flight').toBe(0);
    expect(instance()['hsCreateBlocked'](), 'Create was re-offered for an event that already has a campaign').toBe(true);
    // AND the operator has a way out. Blocking without a recovery path is the worse failure: a
    // disabled button plus a false "No campaign found" is a dead end, because retyping the same
    // url starts no new lookup either.
    expect(instance()['hsUnconfirmed'](), 'blocked Create with no re-check to recover through').toBe(true);
    expect(instance()['hsNotFound'](), 'showed a false not-found for a campaign that exists').toBe(false);
    // Matched on the stable claim -- that the status says it was CREATED and is not yet
    // visible -- rather than a full sentence, which has now been reworded twice.
    expect(String(instance()['hsStatus']())).toMatch(/^Created\b/);
  });

  it('preserves upstream text on a 400 instead of always saying "check the name"', () => {
    // campaign-service uses 400 for 39 distinct reasons, including "invalid credentials payload"
    // and a refused event URL -- not only name validation. Flattening them all to "check the
    // name and try again" sends an operator to retype an input that cannot fix a credential
    // problem.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 400, error: { error: 'invalid credentials payload' } })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(String(instance()['hsStatus']())).toContain('invalid credentials payload');
    expect(String(instance()['hsStatus']()), 'buried the real reason under a name prompt').not.toContain('check the name');
  });

  it('falls back to the name prompt when a 400 carries no upstream text', () => {
    // The hard-coded copy is still right when there is nothing better to say.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 400 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(String(instance()['hsStatus']())).toContain('check the name');
  });

  it.each([
    ['a 503', 503],
    ['a status-less transport failure', 0],
  ])('records a possibly-created campaign after %s, so a re-check cannot re-offer Create', (_label, status) => {
    // An UNCONFIRMED create may well have committed. Recording only definite successes left a
    // duplicate path: the offered re-check can return empty while HubSpot is still indexing the
    // campaign that did land, and Create was re-enabled for a campaign that exists.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => (status ? { status } : new Error('socket hang up'))));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // The re-check comes back empty -- HubSpot has not indexed it yet.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'Create was re-offered after a create that may have committed').toBe(true);
  });

  it('does not retire the record on INCONCLUSIVE re-checks', () => {
    // A capped or otherwise incomplete search has not established absence, so counting it as a
    // miss would retire the protection on evidence that proves nothing -- and re-enable Create
    // after an unconfirmed POST that may well have landed. Same "absence is not proof" rule the
    // create offer runs on, applied to what RETIRES it.
    const inconclusive = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true };
    const recheckWith = (r: unknown) => {
      lookup.mockReturnValue(
        new Observable((s) => {
          s.next(r);
          s.complete();
        })
      );
      (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
      fixture.detectChanges();
    };

    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // Three inconclusive re-checks -- more than the limit -- must not retire anything.
    recheckWith(inconclusive);
    recheckWith(inconclusive);
    recheckWith(inconclusive);

    expect(instance()['hsCreateBlocked'](), 'inconclusive searches retired the record and re-offered Create').toBe(true);
  });

  it('does not claim "Created" for a create that never confirmed', () => {
    // dealako, round 6 (blocking): the record is written by two arms that know different things.
    // The success arm saw `created: true`. The ERROR arm writes on any status that is not a
    // definite refusal -- a transport 503, where nothing may have happened at all. Telling both
    // "Created, but HubSpot has not indexed it yet" asserts as fact something only one of them
    // established, and for the 503 class it sends the operator to hunt for a campaign that was
    // never attempted -- the exact harm the error arm warns about at its own write site.
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    lookup.mockReturnValue(
      new Observable((o) => {
        o.next(empty);
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    const status = String(instance()['hsStatus']());
    expect(status, 'asserted "Created" for an outcome that was never confirmed').not.toMatch(/^Created\b/);
    expect(status, 'did not tell the operator the create may never have happened').toMatch(/may never have been created/);
    // Suppression is unchanged: an unconfirmed create may still have landed.
    expect(instance()['hsCreateBlocked'](), 'honest copy came at the cost of the duplicate guard').toBe(true);
  });

  it('warns on A->B when the stale create settles after B already looked up', () => {
    // Copilot's SECOND symptom on the same early return: on a one-way A -> B, B's lookup returns
    // not-found while the create is in flight. Once it settles, hsCreatesInFlight falls to zero
    // and Create is enabled again -- correct, B may be a different portal -- but B's panel never
    // got the shared-portal warning, because the record arrived after its lookup rendered.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    const pending = new Subject<unknown>();

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    runLookup(empty, 'KubeCon NA 2026');

    pending.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
    pending.complete();
    fixture.detectChanges();

    // Create stays available -- B may be a different portal (round-4 constraint).
    expect(instance()['hsCreateBlocked'](), 'withheld Create under another foundation').toBe(false);
    // But the operator must be told the name may already be taken on a shared portal.
    expect(String(instance()['hsStatus']()), 'no shared-portal warning after the stale create settled').toMatch(/created earlier in this session/);
  });

  it('reconciles the panel when a stale create FAILS after the new lookup', () => {
    // cursor: the reconciliation was gated on `result?.created`, so it lived only in the success
    // arm. The error arm writes the same two records and then returns on a non-current
    // generation, so a 503 after a foundation switch stranded the panel exactly as a stale
    // success did. Fixing the symptom in one arm is what let this survive.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    const pending = new Subject<unknown>();

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();
    runLookup(empty, 'KubeCon NA 2026');

    // The superseded create FAILS, unconfirmed -- the POST may still have committed.
    pending.error({ status: 503 });
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'precondition: an unconfirmed record should block Create').toBe(true);
    expect(instance()['hsNotFound'](), 'stranded: a disabled Create above a false not-found').toBe(false);
    expect(instance()['hsUnconfirmed'](), 'stranded: no re-check control to recover through').toBe(true);
    // And it must not claim the campaign was created -- nothing confirmed it.
    expect(String(instance()['hsStatus']()), 'asserted "Created" for an unconfirmed failure').not.toMatch(/^Created/);
  });

  it('reconciles the panel when a stale create settles after the new lookup', () => {
    // Copilot: records are written BEFORE the ownership guards (right -- a superseded create
    // still made a real campaign), but the early return then leaves the PANEL untouched. So on
    // A -> B -> A the sets say "blocked" while the rendered state still says not-found:
    // hsCreateBlocked true, hsNotFound true, hsUnconfirmed false. A disabled Create with no
    // re-check control and no explanation -- recoverable only by reload.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    const pending = new Subject<unknown>();

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // A -> B -> A while the create is still in flight.
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();

    // The new lookup under A returns not-found FIRST...
    runLookup(empty, 'KubeCon NA 2026');
    // ...and only then does the superseded create settle, successfully.
    pending.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
    pending.complete();
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'precondition: the record should block Create').toBe(true);
    expect(instance()['hsNotFound'](), 'stranded: a disabled Create above a false not-found').toBe(false);
    expect(instance()['hsUnconfirmed'](), 'stranded: no re-check control to recover through').toBe(true);
  });

  it('does not claim "created" cross-foundation for an unconfirmed attempt', () => {
    // Copilot: `hsCreatedEventNames` is written by BOTH create arms, so the cross-foundation
    // warning asserted "was created earlier in this session" for entries whose request may never
    // have left the BFF. Same defect dealako blocked on for the same-foundation message -- I
    // fixed that one and left its sibling saying the same untrue thing.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    runLookup(empty, 'KubeCon NA 2026');

    const status = String(instance()['hsStatus']());
    expect(status, 'asserted a campaign was created on the strength of an unconfirmed attempt').not.toMatch(/was created earlier/);
    expect(status, 'dropped the shared-portal warning entirely').toMatch(/ATTEMPTED/);
    // Still not withheld: a different foundation may be a different portal (round-4 constraint).
    expect(instance()['hsCreateBlocked'](), 'withheld Create under another foundation').toBe(false);
  });

  it('gives the readonly token field an accessible name', () => {
    // Copilot: the `<label>` closed before this input and carried no `for`, so assistive tech
    // announced a readonly field with no name -- the operator hears a value with no idea what it
    // is. Asserted through the ASSOCIATION rather than a string, so the visible label stays the
    // single source of the name.
    runLookup(
      { found: true, hs_utm: 'kubecon-na-2026', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false },
      'KubeCon NA 2026'
    );

    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('[data-testid="planning-hubspot-utm-value"]') as HTMLInputElement | null;
    expect(input, 'the token field did not render').not.toBeNull();
    const label = el.querySelector(`label[for="${input!.id}"]`);
    expect(label, 'the readonly token field has no accessible name').not.toBeNull();
    expect(label!.textContent, 'the label does not name what the field holds').toContain('HubSpot UTM token');
    // The id must be INSTANCE-SCOPED. Paid and email planning tabs are visibility-toggled rather
    // than swapped with `@if`, so both stay mounted -- a hardcoded id appeared twice and `for`
    // bound to the first match, typically the hidden panel, leaving the visible field unnamed
    // (cursor). Asserted through deliveryType rather than a literal, so the derivation is what
    // is pinned.
    expect(input!.id, 'the token field id is not scoped to this instance').toContain('paid-marketing');
  });

  it('suppresses Create cross-foundation when the search was INCONCLUSIVE', () => {
    // dealako (#2079, blocking): the cross-foundation branch set hsNotFound and hsUnconfirmed but
    // never hsCreateSuppressed. The template gates Create on `hsNotFound() && !hsUtm() &&
    // !hsCreateSuppressed()`, so an inconclusive search under foundation B rendered an ENABLED
    // Create -- under the foundation most likely to share a portal with the campaign just
    // created under A.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(
      new Observable((o) => {
        o.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // Foundation B, and its lookup cannot prove completeness.
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    // recheckHubSpot(), not runLookup(): lookupHubSpot returns early when lastLookedUpEvent
    // already matches, so a second runLookup for the same event is a no-op and the branch under
    // test never runs.
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCreateSuppressed'](), 'an inconclusive cross-foundation search offered Create').toBe(true);
  });

  it('pairs the completeness signal with the suppression on the cross-foundation arm', () => {
    // dealako (#2079, round 7): the arm set hsCreateSuppressed but never its twin
    // hsCompletenessUnproven, while every other site writes the two together. Create was withheld
    // correctly, but the amber panel explained it as an ordinary no-match -- so the operator was
    // given the wrong remedy (narrow the term, rather than check the name).
    //
    // Asserts BOTH: suppression alone was already true before the fix, so a test that checked
    // only that would pass against the bug.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(
      new Observable((o) => {
        o.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    // capped: the one shape whose remedy differs from a plain no-match.
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCreateSuppressed'](), 'an inconclusive cross-foundation search offered Create').toBe(true);
    expect(instance()['hsCompletenessUnproven'](), 'the capped search rendered the plain no-match remedy').toBe(true);
  });

  it('treats an ABSENT completeness field on the cross-foundation arm as unproven', () => {
    // dealako (#1923): the `capped !== false` fix here shipped with no test that distinguishes it
    // from the bug it replaced -- the two tests reaching this arm pass `capped: true` and
    // `capped: false`, and `=== true` handles both identically. Only an ABSENT field separates
    // them, which is exactly the old-pod shape the fix exists for.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(
      new Observable((o) => {
        o.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    // No `capped`, no `inconclusive` -- a response from a pod that predates both fields.
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: false, hs_utm: null, campaign_name: '', all_matches: [] } as never);
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCompletenessUnproven'](), 'an absent completeness field read as proven-complete').toBe(true);
    expect(instance()['hsCreateSuppressed'](), 'an unprovable cross-foundation response licensed a create').toBe(true);
  });

  it('clears the completeness signal when the cross-foundation search PROVES completeness', () => {
    // The other direction: hsCompletenessUnproven is a persistent signal, so an arm that never
    // writes it also LEAKS the previous lookup's value into this result. A proven-complete search
    // must clear it, not inherit it.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(
      new Observable((o) => {
        o.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    // First a capped search, to put the signal UP.
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();
    expect(instance()['hsCompletenessUnproven']()).toBe(true);

    // Then a proven-complete one, which must bring it back down.
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCompletenessUnproven'](), 'a stale capped signal leaked into a complete search').toBe(false);
  });

  it('does not claim a settled miss when the response cannot state its completeness', () => {
    // cursor (#1923): the Create guard requires an explicit `false` from both completeness
    // fields, but the COPY read `=== true` -- so an OLD-POD response, with the fields absent
    // entirely, fell through both arms to the settled "No matching campaign in HubSpot". Create
    // was correctly hidden while the live region announced an absence the response never
    // established.
    //
    // Reachable on any rolling deploy: the chart brings up a new replica set with no session
    // affinity, so a new bundle can call a pod whose response predates these fields.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [] } as never, 'KubeCon NA 2026');

    expect(instance()['hsCreateSuppressed'](), 'an unprovable response licensed a create').toBe(true);
    expect(String(instance()['hsStatus']()), 'an unprovable response was announced as a settled miss').not.toBe('No matching campaign in HubSpot');
    expect(instance()['hsCompletenessUnproven'](), 'completeness was treated as proven for a response that never stated it').toBe(true);
  });

  it('still reports a settled miss when the response PROVES both', () => {
    // The other direction: a response that does state completeness must keep the confident copy,
    // or the fix would make every clean empty search sound uncertain.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');

    expect(instance()['hsCreateSuppressed']()).toBe(false);
    expect(String(instance()['hsStatus']())).toBe('No matching campaign in HubSpot');
    expect(instance()['hsCompletenessUnproven']()).toBe(false);
  });

  it('warns under a DIFFERENT foundation without withholding Create', () => {
    // Copilot, raised twice: two foundations can share one HubSpot portal, where campaign names
    // are one namespace. After a create under A settles, hsCreatesInFlight is zero and B's own
    // lookup can be legitimately empty while HubSpot indexes -- so B saw a confident
    // "No campaign found" for a campaign that already exists on its portal.
    //
    // The in-flight guard never covered this: it falls to zero when the POST settles, and the
    // duplicate window is the INDEXING lag that starts there.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(
      new Observable((o) => {
        o.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // A DIFFERENT foundation, same event. Its own lookup is empty -- HubSpot has not indexed it.
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    runLookup(empty, 'KubeCon NA 2026');

    expect(String(instance()['hsStatus']()), 'reported a confident absence for a name that may exist on this portal').toMatch(
      /created earlier in this session/
    );
    expect(instance()['hsUnconfirmed'](), 'the cross-foundation warning did not surface').toBe(true);
    // The round-4 constraint, asserted alongside: an event-only key that WITHHOLDS Create is
    // unrecoverable, because the re-check reads the new portal and can never clear the record.
    // A different foundation may be a different portal, where creating is exactly right.
    expect(instance()['hsCreateBlocked'](), 'withheld Create under another foundation -- the round-4 lockout').toBe(false);
  });

  it('treats an authorization refusal as definite, not unconfirmed', () => {
    // Copilot (blocking): 401/403 were DEFINITE at the record site and UNCONFIRMED at the message
    // site -- two hand-maintained status lists that drifted. The record was correctly not
    // written, and the operator was still told the campaign might exist, lost the Create button,
    // and had to re-check to settle what the boundary had already settled.
    //
    // Both statuses asserted: 403 is the refusal requireCampaignManager actually returns, 401 the
    // unauthenticated one, and a list that covers only the common case is how this drifted.
    for (const status of [401, 403]) {
      const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
      runLookup(empty, `KubeCon NA 20${status}`);
      create.mockReturnValue(throwError(() => ({ status })));
      (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
      fixture.detectChanges();

      expect(instance()['hsUnconfirmed'](), `${status} reported an unconfirmed outcome for a refused request`).toBe(false);
      expect(instance()['hsCreateBlocked'](), `${status} withdrew Create after a request that never dispatched`).toBe(false);
      expect(String(instance()['hsStatus']()), `${status} blamed HubSpot for our own permission refusal`).toContain('permission');
    }
  });

  it('never re-enables Create from empty re-checks alone, however many', () => {
    // Copilot (blocking): a count of empty searches cannot establish absence. `inconclusive:
    // false` means the search COMPLETED, not that the record is missing -- HubSpot's index is
    // eventually consistent, so a campaign created seconds ago returns a complete, truthful,
    // empty result. Any threshold therefore expires on index lag and re-offers Create after a
    // POST that may have landed, duplicating paid spend.
    //
    // Six revisions tuned that threshold. This asserts it is GONE: only positive evidence
    // retires the record.
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    const recheck = () => {
      lookup.mockReturnValue(
        new Observable((s) => {
          s.next(empty);
          s.complete();
        })
      );
      (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
      fixture.detectChanges();
    };

    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // Well past every threshold this guard has ever carried.
    for (let i = 0; i < 6; i++) recheck();

    expect(instance()['hsCreateBlocked'](), 'empty re-checks retired the record and re-offered Create').toBe(true);
    expect(instance()['hsNotFound'](), 'reported a confident not-found for a campaign that may exist').toBe(false);
    expect(instance()['hsUnconfirmed'](), 'operator left with no re-check control').toBe(true);
  });

  it('records a possibly-created campaign when the response omits created', () => {
    // Copilot: only a truthy `created` was recorded, but the else arm tells the operator the
    // campaign "may or may not have been created". So a POST that COMMITTED and returned a
    // malformed body wrote no record -- and the next empty lookup restored Create, letting the
    // operator duplicate it by acting on the very warning that described the risk.
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    runLookup(empty, 'KubeCon NA 2026');
    // 2xx, but the body does not say `created`.
    create.mockReturnValue(
      new Observable((o) => {
        o.next({ hs_utm: null, campaign_name: '' });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'an unconfirmed 2xx left Create on offer').toBe(true);
    // And it must NOT claim the campaign was created -- nothing confirmed it.
    expect(String(instance()['hsStatus']()), 'asserted a create the response never confirmed').not.toMatch(/^Created/);
  });

  it('keeps the shared-portal fence while ANOTHER foundation still holds a record', () => {
    // Copilot, raised twice: the name fences are GLOBAL -- "was this name created under any
    // foundation this session?" -- but retirement deleted them alongside a single
    // `foundation|event` record. So a positive find under A removed B's shared-portal warning,
    // and a third foundation on B's portal could then see a confident not-found during lag.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    const confirmed = { created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' };

    // Foundation A creates.
    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(
      new Observable((o) => {
        o.next(confirmed);
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // Foundation B creates the SAME event name with a different internal whitespace spelling.
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    runLookup(empty, 'KubeCon  NA 2026');
    expect(String(instance()['hsStatus']()), 'the normalized cross-foundation fence was not applied').toMatch(/campaign named for this event/);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    // Back to A, where the lookup now POSITIVELY finds it -- retiring A's record only.
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: true, hs_utm: 'kubecon-na-2026', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as { hsCreatedEventNames(): Set<string> };
    // The fence is keyed on the NORMALISED name (lowercased, whitespace collapsed) -- that is the
    // whole point of the normalisation, since A and B spell the same event differently. Asserting
    // the display casing passed only while the set stored raw names.
    expect(component.hsCreatedEventNames().has('kubecon na 2026'), "A's resolution dropped the fence B still needs").toBe(true);
  });

  it('records a create the operator navigated away from', () => {
    // Copilot (planning-tab:860): the create was bound to `takeUntilDestroyed`, so leaving the
    // page ABORTED a non-idempotent POST mid-flight. Neither arm ran, so nothing recorded that a
    // campaign may exist -- and campaign-service may already have created it. Returning before
    // HubSpot indexed it then re-offered Create, which is the duplicate this component exists to
    // prevent, reached by navigating away.
    //
    // Same fix and reasoning as the optimization tab's keyword mutations: `take(1)` bounds the
    // subscription without cancelling it.
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    const pending = new Subject<unknown>();
    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as { hsCreatedEvents(): Set<string> };
    fixture.destroy();

    // The create SUCCEEDS after the operator has left.
    pending.next({ created: true, hs_utm: null, campaign_name: 'Kubecon Na 2026' });
    pending.complete();

    // SCOPE OF THIS ASSERTION, stated precisely because an earlier version of it overstated the
    // guarantee: this proves the request was NOT cancelled and its outcome arm ran. It does NOT
    // prove the duplicate guard survives navigation -- the sets are instance signals, so a
    // REMOUNT starts empty and Create can be offered again for a campaign that exists.
    //
    // That gap is real and is not closed here (Copilot). Closing it needs the possibly-created
    // state in a longer-lived service, or upstream idempotency (#2086). What this test pins is
    // the half that IS fixed: an aborted request recorded nothing at all, so even returning to
    // the SAME instance re-offered Create.
    expect(component.hsCreatedEvents().size, 'the create was cancelled by navigation, or its outcome dropped').toBeGreaterThan(0);
  });

  it.each([
    ['both completeness fields absent (an OLD pod)', { found: false, hs_utm: null, campaign_name: '', all_matches: [] }],
    ['inconclusive absent', { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false }],
    ['capped absent', { found: false, hs_utm: null, campaign_name: '', all_matches: [], inconclusive: false }],
  ])('suppresses Create when the response cannot state completeness: %s', (_label, result) => {
    // Copilot: `inconclusive === true` is FALSE for a missing field. The chart default spins up a
    // full new replica set alongside the old with no session affinity, so a browser served a new
    // bundle can call an OLD pod whose response predates these fields -- and that same old
    // response carries the old capped 10-row search. The one moment the signal is absent is the
    // moment the search behind it was least complete, and `=== true` offered Create precisely
    // then.
    runLookup(result as never, 'KubeCon NA 2026');

    expect(instance()['hsCreateSuppressed'](), 'a response that cannot state completeness licensed a create').toBe(true);
  });

  it('offers Create only when BOTH fields explicitly say the search was complete', () => {
    // The other direction, so the assertion above cannot be satisfied by always suppressing.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');

    expect(instance()['hsCreateSuppressed'](), 'a proven-complete empty search failed to license a create').toBe(false);
  });

  it('retires on a superseded find only once the panel shows that key again', () => {
    // Two reviewers, two opposite failure modes, and this is the shape that satisfies both.
    //
    // Retiring BELOW the render guards discards a superseded positive find, leaving Create
    // suppressed with the answer in hand. Retiring ABOVE them unconditionally lets a STALE find
    // clear the record while a newer not-found renders -- and the template gates Create on
    // `hsNotFound() && !hsUtm() && !hsCreateSuppressed()`, never on hsCreateBlocked, so Create is
    // offered for a campaign that exists.
    //
    // The test is `panelStillShows`, not the generation counter: the record is keyed
    // foundation|event, so what matters is whether the answer describes the key on screen.
    const ctx = TestBed.inject(ProjectContextService);
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();
    expect(instance()['hsCreateBlocked']()).toBe(true);

    // A re-check is in flight when the operator switches away.
    const pending = new Subject<unknown>();
    lookup.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();

    // It positively finds the campaign while B is on screen. It must NOT retire here -- B's panel
    // is rendering its own answer, and clearing A's record now is the duplicate-offering case.
    pending.next({ found: true, hs_utm: 'kubecon-na-2026', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false });
    pending.complete();
    fixture.detectChanges();

    const component = fixture.componentInstance as unknown as { hsCreatedEvents(): Set<string> };
    expect(component.hsCreatedEvents().size, 'a stale find cleared the record while another panel was showing').toBeGreaterThan(0);

    // The other direction is already covered by `retires the record when a re-check POSITIVELY
    // finds the campaign` and `retires the record on a TOKENLESS positive find too`, which drive
    // a CURRENT lookup and assert the record clears. Repeating that here would only re-test them;
    // what is unique to this case is that a STALE find must NOT clear it, asserted above.
  });

  it('retires the record on a TOKENLESS positive find too', () => {
    // dealako (#2079, blocking): neither found arm removed the entry, so `hsCreateBlocked` stayed
    // true for the component's lifetime and the "cleared only by a positive find" contract had no
    // implementation behind it. This is the tokenless half -- gating retirement on `hs_utm` would
    // leave Create suppressed forever for a campaign HubSpot has simply not tokenised yet.
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();
    expect(instance()['hsCreateBlocked'](), 'precondition: the unconfirmed create should block').toBe(true);

    // FOUND, but HubSpot has assigned no token yet.
    lookup.mockReturnValue(
      new Observable((o) => {
        o.next({ found: true, hs_utm: null, campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false });
        o.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'a positive find left Create suppressed for the session').toBe(false);
  });

  it('retires the record when a re-check POSITIVELY finds the campaign', () => {
    // dealako, round 5 (blocking): the record must have an exit, or an operator is stranded
    // until a reload. The exit is positive evidence -- the lookup actually finding it -- which
    // is the only thing that answers the question the record poses.
    const empty = { found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false };
    runLookup(empty, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();
    expect(instance()['hsCreateBlocked']()).toBe(true);

    // HubSpot has now indexed it.
    lookup.mockReturnValue(
      new Observable((s) => {
        s.next({ found: true, hs_utm: 'kubecon-na-2026', campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false });
        s.complete();
      })
    );
    (fixture.componentInstance as unknown as { recheckHubSpot(): void }).recheckHubSpot();
    fixture.detectChanges();

    expect(instance()['hsUtm'](), 'the token HubSpot assigned was not applied').toBe('kubecon-na-2026');
    expect(instance()['hsNotFound'](), 'a found campaign still reported not-found').toBe(false);
  });

  it.each([
    ['401', 401],
    ['403', 403],
  ])('does NOT record a %s, which is refused at the boundary', (_label, status) => {
    // requireCampaignManager refuses an unauthorised project BEFORE the POST reaches the
    // controller, so nothing was created. Recording it told the operator a campaign may exist
    // and made them spend two futile re-checks clearing a record that should never have existed.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'a boundary refusal was recorded as possibly-created').toBe(false);
  });

  it('does NOT record a 400, which proves nothing was created', () => {
    // The other direction: over-recording would withhold Create after a refusal the operator can
    // actually fix by correcting the name, which is the case the offer exists for.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    create.mockReturnValue(throwError(() => ({ status: 400, error: { error: 'name rejected' } })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'withheld Create after a definite refusal').toBe(false);
  });

  it('keeps re-check available when the campaign is found but still tokenless', () => {
    // After a create returns without hs_utm, the first re-check can legitimately FIND the
    // campaign before HubSpot has assigned its token. The lookup clears hsUnconfirmed when it
    // starts, and this branch never restored it -- so the only control that settles the question
    // disappeared and the operator was stranded until a reload.
    runLookup({ found: true, hs_utm: null, campaign_name: 'KubeCon NA 2026', all_matches: [], capped: false, inconclusive: false }, 'KubeCon NA 2026');
    fixture.detectChanges();

    expect(instance()['hsUnconfirmed'](), 're-check vanished on a found-but-tokenless campaign').toBe(true);
    expect(String(instance()['hsStatus']())).toContain('no UTM token');
    // Create stays hidden -- the campaign exists, so offering it would duplicate.
    expect(instance()['hsNotFound']()).toBe(false);
  });

  /**
   * The hazard this file already named -- "which is how a duplicate campaign gets made in a
   * shared namespace" -- is now closed one step EARLIER than these tests assumed.
   *
   * They were written when a foundation switch could start a SECOND create while the first was
   * in flight, and pinned the narrower property that a stale response must not re-enable the
   * button. But the second dispatch is itself the duplicate: two projects on the same HubSpot
   * portal share the namespace, and the campaign cannot be removed from this UI. So the second
   * create is now REFUSED outright while any create is unsettled, and these assert that.
   */
  it('refuses a second create while one dispatched before the switch is unsettled', () => {
    // Through the FIELD, so the panel and the url agree — createInHubSpot refuses to act
    // otherwise, and a real user can only reach the button from that state.
    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = setUrlFor('KubeCon NA 2026');
    const first = new Subject<unknown>();
    create.mockReturnValue(first);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    // The operator switches foundation; a create starts for the new one and is still running.
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    // Through the FIELD, so the panel and the url agree — createInHubSpot refuses to act
    // otherwise, and a real user can only reach the button from that state.
    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = setUrlFor('KubeCon NA 2026');
    const second = new Subject<unknown>();
    create.mockReturnValue(second);
    const callsBefore = create.mock.calls.length;
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    // REFUSED: the first create is still unsettled, so no second POST goes out at all. That is
    // the duplicate, and it cannot be undone from this UI once it lands.
    expect(create.mock.calls.length, 'dispatched a second create while the first was unsettled').toBe(callsBefore);
    // The control stays blocked for the same reason.
    expect(instance()['hsCreateBlocked']()).toBe(true);

    // The OLD foundation's create now settles, and only then does the offer come back.
    first.error(new Error('stale create failed'));
    fixture.detectChanges();

    expect(instance()['hsCreateBlocked'](), 'stayed blocked after every create settled').toBe(false);
  });

  /**
   * The lookup side has the identical hazard: an A -> B -> A round trip while an A lookup is in
   * flight leaves the old response matching on event AND foundation, so an equality check lets
   * it clear the flag a newer A lookup is holding.
   */
  it('does not let a round-tripped stale lookup clear a newer search', () => {
    const first = new Subject<never>();
    lookup.mockReturnValue(first);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');

    const ctx = TestBed.inject(ProjectContextService);
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();

    // A newer lookup for the SAME event under the SAME foundation is now in flight.
    const second = new Subject<never>();
    lookup.mockReturnValue(second);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');
    expect(instance()['hsSearching']()).toBe(true);

    first.error(new Error('stale lookup failed'));
    fixture.detectChanges();

    expect(instance()['hsSearching'](), 'a round-tripped stale lookup declared the newer one finished').toBe(true);
  });

  /**
   * The same round trip must not let a stale lookup RENDER either.
   *
   * Clearing the flag and applying the answer are separate hazards. panelStillShows compares
   * VALUES, so after A -> B -> A for the same event the stale response matches again and its
   * result would overwrite the newer one — and a stale not-found leaves hsNotFound true with no
   * token, which re-offers Create for a search already superseded. Only the generation counter
   * can tell two identical-looking lookups apart.
   */
  /**
   * A foundation switch must invalidate an in-flight CREATE, not just free the button.
   *
   * The handler clears hsCreating and re-runs the lookup (which bumps lookupGeneration), but
   * nothing advanced createGeneration — so a create still in flight stayed "current". After an
   * A -> B -> A round trip panelStillShows matches again and stops refusing, and the superseded
   * create's answer lands on a panel it was never asked about.
   *
   * The lookup has to run FIRST: createInHubSpot returns early unless lastLookedUpEvent is set,
   * so a test that skips it never starts a create and passes whether or not the fix is present.
   */
  it('invalidates an in-flight create across a round-trip foundation switch', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });

    const pending = new Subject<unknown>();
    create.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    const ctx = TestBed.inject(ProjectContextService);
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();

    // Back on A, so panelStillShows matches again — only createGeneration can refuse this.
    pending.next({ created: true, hs_utm: 'stale-token', campaign_name: 'Stale' });
    pending.complete();
    fixture.detectChanges();

    expect(instance()['hsUtm'](), 'a superseded create wrote its token after a round trip').not.toBe('stale-token');
  });

  it('does not let a round-tripped stale lookup render its answer', () => {
    const first = new Subject<HubSpotUtmLookupResult>();
    lookup.mockReturnValue(first);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');

    const ctx = TestBed.inject(ProjectContextService);
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();

    // A newer lookup for the SAME event under the SAME foundation supersedes the first.
    const second = new Subject<HubSpotUtmLookupResult>();
    lookup.mockReturnValue(second);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');

    // The superseded lookup answers LAST, with a different campaign.
    first.next({ found: true, hs_utm: 'stale-token', campaign_name: 'Stale Campaign', all_matches: [], capped: false, inconclusive: false });
    first.complete();
    fixture.detectChanges();

    expect(instance()['hsUtm'](), 'a superseded lookup wrote its token over a newer search').not.toBe('stale-token');
  });

  /**
   * The ERROR arms need the generation guard too.
   *
   * Guarding only the success path left the failure path trusting panelStillShows alone, which
   * matches again after A -> B -> A. A stale FAILURE then overwrites hsStatus and sets
   * hsUnconfirmed on a newer search — and nothing on the success path clears hsUnconfirmed, so
   * the panel stays stuck reporting a failure that never happened to it.
   */
  it('does not let a round-tripped stale lookup error overwrite a newer search', () => {
    const first = new Subject<HubSpotUtmLookupResult>();
    lookup.mockReturnValue(first);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');

    const ctx = TestBed.inject(ProjectContextService);
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();

    const second = new Subject<HubSpotUtmLookupResult>();
    lookup.mockReturnValue(second);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');

    // The superseded lookup FAILS last.
    first.error(new Error('stale lookup failed'));
    fixture.detectChanges();

    expect(instance()['hsStatus'](), 'a superseded lookup reported its failure on a newer search').not.toBe('HubSpot lookup failed');
    expect(instance()['hsUnconfirmed'](), 'a superseded failure left the panel stuck unconfirmed').toBe(false);
  });

  /**
   * The create OFFER survives a url edit, deliberately -- the HubSpot state is not reset until
   * the 500ms debounced lookup starts. But acting on it in that window would create a campaign
   * for an event the operator has already left, into a namespace nobody can clean up from here.
   */
  it('refuses a create once the url no longer names the event the offer was raised for', () => {
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue(
      'https://events.example.com/kubecon-na-2026'
    );
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'Kubecon Na 2026');

    // The operator types a different event. The debounce has NOT fired, so the offer is still
    // on screen and lastLookedUpEvent still names the old one.
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue(
      'https://events.example.com/some-other-conference-2027'
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    expect(create, 'created a campaign for an event the operator had left').not.toHaveBeenCalled();
  });

  /**
   * An EMPTY field is not permission either, and panelStillShows alone does not cover it: that
   * helper deliberately keeps the captured event through a mid-edit url, which is right for
   * deciding whether an in-flight ANSWER may be rendered and wrong for an irreversible write.
   * restoreSavedBrief draws the same line.
   */
  it('refuses a create while the url field is empty', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    // The offer is on screen, raised by that lookup.
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-hubspot-create-btn"]')).not.toBeNull();

    // The operator clears the field. The offer REMAINS visible, deliberately -- but it now names
    // an event the field does not.
    (
      fixture.componentInstance as unknown as {
        briefForm: { controls: { url: { setValue(v: string, o?: { emitEvent: boolean }): void } } };
      }
    ).briefForm.controls.url.setValue('', { emitEvent: false });
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    expect(create, 'created a campaign from an empty url field').not.toHaveBeenCalled();
  });

  /**
   * campaign-service separates the create's outcomes by STATUS, and collapsing them here threw
   * that away at the last step: a 400/404 proves nothing was created, so telling the operator the
   * campaign "may or may not" exist sends them to hunt for something never attempted -- and
   * withdraws the offer they could have acted on.
   *
   * The set stops at 400/404. Widening it to 500 overshot into the opposite and worse error: the
   * BFF's own 500 covers faults at any position, including after the campaign exists.
   */
  it('does not claim HubSpot truncated when capped only means completeness is unproven', () => {
    // campaign-service defines `capped` as "true when the search could NOT be shown to be
    // complete" -- which covers an ABSENT or CONTRADICTORY total, not just HubSpot returning
    // fewer than it matched (design/connection.go). Saying "there are more it did not return"
    // therefore stated a fact the response never established.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true }, 'Event capped');
    fixture.detectChanges();

    const status = String(instance()['hsStatus']());
    expect(status, 'capped must not be reported as proven truncation').not.toMatch(/there are more it did not/i);
    expect(status).toMatch(/could not be shown to be complete/i);
  });

  it('announces the create outcome through a live region that is always in the DOM', () => {
    // A create outcome that only a sighted user can read is not delivered. The button that
    // started the create can disappear from under the focus that triggered it, and the message
    // can say "may or may not have been created" -- the one outcome a user must not miss.
    //
    // The region must exist BEFORE the text does: an aria-live element created by @if with its
    // content already present is not reliably announced.
    const host = fixture.nativeElement as HTMLElement;
    const live = () => host.querySelector('[data-testid="planning-hubspot-status-live"]');

    // Present while there is nothing to say -- that is the whole point.
    expect(live(), 'the live region must be mounted before any status exists').not.toBeNull();
    expect(live()?.getAttribute('aria-live')).toBe('polite');

    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, 'Event live');
    create.mockReturnValue(throwError(() => ({ status: 503 })));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(live()?.textContent).toMatch(/may or may not/i);
    // The visible copy is hidden from AT so the message is not announced twice.
    expect(host.querySelector('[data-testid="planning-hubspot-status"]')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('distinguishes a definite create failure from an unconfirmed one', () => {
    for (const [status, offerStaysUp, expected] of [
      [400, true, /check the name/i],
      [404, true, /connect HubSpot/i],
      // 500 is UNCONFIRMED, not proof. campaign-service does reserve 500 for the pre-send
      // position -- but this status is not read from campaign-service, it is read from our own
      // BFF, which raises 500 for a fault at ANY position (error-handler.middleware.ts:92 for any
      // non-BaseApiError; ApiClientService JSON.parses the body AFTER a 2xx). A malformed success
      // body therefore arrives as 500 with the campaign ALREADY created, and re-offering Create
      // there makes the duplicate this handler exists to prevent.
      [500, false, /may or may not/i],
      [503, false, /may or may not/i],
      // Unclassifiable: a non-idempotent create must fail CLOSED, so it reads as unconfirmed.
      [0, false, /may or may not/i],
    ] as const) {
      runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false }, `Event ${status}`);
      create.mockReturnValue(throwError(() => ({ status })));
      (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
      fixture.detectChanges();

      expect(String(instance()['hsStatus']()), `status ${status}`).toMatch(expected);
      // Nothing created -> the offer stays actionable. Unconfirmed -> it is withdrawn, because
      // the campaign may already exist and a retry would duplicate it.
      expect(instance()['hsNotFound'](), `status ${status}: create offer`).toBe(offerStaysUp);
      expect(instance()['hsUnconfirmed'](), `status ${status}: unconfirmed control`).toBe(!offerStaysUp);
    }
  });

  /**
   * Ownership of `hsCreating` cannot be keyed on a value the user can navigate BACK to. A round
   * trip A -> B -> A leaves the original create matching the active foundation again, so it
   * would release the flag a newer create is holding and re-enable the button under a running
   * request -- the same duplicate hazard, reached by a different route.
   */
  it('does not let a create released by a round-trip foundation switch re-enable the button', () => {
    // Through the FIELD, so the panel and the url agree — createInHubSpot refuses to act
    // otherwise, and a real user can only reach the button from that state.
    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = setUrlFor('KubeCon NA 2026');
    const first = new Subject<unknown>();
    create.mockReturnValue(first);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    const ctx = TestBed.inject(ProjectContextService);
    ctx.setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
    fixture.detectChanges();
    // ...and straight back to A, so the first create's captured foundation matches once more.
    ctx.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    fixture.detectChanges();

    // Through the FIELD, so the panel and the url agree — createInHubSpot refuses to act
    // otherwise, and a real user can only reach the button from that state.
    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = setUrlFor('KubeCon NA 2026');
    const second = new Subject<unknown>();
    create.mockReturnValue(second);
    const callsBefore = create.mock.calls.length;
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    // The round trip makes the FIRST create's captured foundation match again, which is what
    // made generation counting necessary. But the dispatch is refused regardless: an unsettled
    // create blocks the next one whatever foundation the panel is showing.
    expect(create.mock.calls.length, 'a round trip let a second create through').toBe(callsBefore);
    expect(instance()['hsCreateBlocked']()).toBe(true);

    // A 400: the ONE class of failure that proves nothing was created, so the offer may return.
    // A status-less error would now be recorded as possibly-created instead -- deliberately,
    // since it cannot prove the POST did not commit -- and this test is about generation
    // ownership, not about that classification.
    first.error(Object.assign(new Error('stale create failed'), { status: 400 }));
    fixture.detectChanges();

    // Settled, so the offer returns -- and the stale response still must not have rendered.
    expect(instance()['hsCreateBlocked'](), 'stayed blocked after the only create settled').toBe(false);
  });

  /**
   * The spinner must clear even when the user has retyped the url mid-flight.
   *
   * `panelStillShows` also asks whether the LIVE url still names the captured event, which goes
   * false the moment the user types -- while the only request in flight is still this one. Gating
   * the shared `hsSearching` flag on it therefore freezes the spinner permanently: nothing else
   * can clear it, because `lookupHubSpot`'s early return means no new lookup starts for an
   * unchanged event. Releasing the flag asks the narrower "is this still the latest lookup?".
   */
  it('clears the search flag when the url was retyped before the answer arrived', () => {
    const pending = new Subject<unknown>();
    lookup.mockReturnValue(pending);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('KubeCon NA 2026');
    expect(instance()['hsSearching']()).toBe(true);

    // The user starts typing a different event. The debounce has NOT fired, so no second lookup
    // exists -- this one is still the only request in flight.
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue(
      'https://events.example.com/some-other-conference-2027'
    );
    pending.error(new Error('hubspot down'));
    fixture.detectChanges();

    expect(instance()['hsSearching'](), 'the spinner froze with no request in flight').toBe(false);
  });

  /**
   * An inconclusive-but-not-truncated result must suppress the create just the same, while
   * saying something TRUE about why. Claiming HubSpot returned fewer than it matched, when it
   * returned everything, points the operator at narrowing a term instead of checking the name.
   */
  /**
   * `capped: true` must not be reported as TRUNCATION either.
   *
   * campaign-service sets capped whenever completeness cannot be PROVEN — including HubSpot
   * omitting `total` altogether — not only when it truncated. The old copy said "it matched more
   * than it could return", which is fabricated for a response that never claimed a total, and
   * sends the operator to narrow a search term when the remedy is to check the name. The BFF
   * cannot separate the two: both arrive in one boolean.
   */
  it('does not claim truncation even when capped is set', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true }, 'KubeCon NA 2026 capped');

    const el = fixture.nativeElement as HTMLElement;
    const notice = el.querySelector('[data-testid="planning-hubspot-capped"]');
    expect(notice).not.toBeNull();
    expect(notice?.textContent, 'stated truncation the response never claimed').not.toMatch(/matched more than it could return/i);
    // What IS known: the search was not confirmed complete.
    expect(notice?.textContent).toMatch(/did not confirm|check HubSpot/i);
    expect(el.querySelector('[data-testid="planning-hubspot-create-btn"]'), 'create offered on a capped search').toBeNull();
  });

  it('suppresses the create on an inconclusive result without claiming truncation', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: true }, 'KubeCon NA 2026');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="planning-hubspot-create-btn"]'), 'create offered on an inconclusive search').toBeNull();
    const notice = el.querySelector('[data-testid="planning-hubspot-capped"]');
    expect(notice).not.toBeNull();
    expect(notice?.textContent, 'claimed truncation that did not happen').not.toMatch(/matched more than it could return/i);
    expect(notice?.textContent).toMatch(/check HubSpot directly/i);
  });

  /**
   * hsSearching is shared across lookups, unlike hsCreating. An OLDER request's failure must not
   * declare a NEWER in-flight lookup finished -- that drops the spinner while a request is still
   * running, so the panel reads as settled when it is not.
   */
  it('does not let a stale lookup failure clear a newer search', () => {
    const first = new Subject<never>();
    lookup.mockReturnValue(first);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('Event A');

    // A newer lookup starts and is still in flight.
    const second = new Subject<never>();
    lookup.mockReturnValue(second);
    (fixture.componentInstance as unknown as { lookupHubSpot(n: string): void }).lookupHubSpot('Event B');
    expect(instance()['hsSearching']()).toBe(true);

    // The OLD one now fails.
    first.error(new Error('stale failure'));
    fixture.detectChanges();

    expect(instance()['hsSearching'](), 'a stale failure declared the newer lookup finished').toBe(true);
  });

  /**
   * hsCreating tracks whether a REQUEST is in flight, which is a fact about the subscription
   * rather than about which event is on screen. Releasing it after the stale guard left the
   * button disabled and "Creating..." frozen on the new event's panel with nothing to clear it.
   */
  it('releases the creating flag even when the answer arrives stale', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });

    const late = new Subject<unknown>();
    create.mockReturnValue(late);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    expect(instance()['hsCreating']()).toBe(true);

    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = 'Some Other Event';
    late.next({ created: true, hs_utm: 'x', campaign_name: 'KubeCon NA 2026' });
    fixture.detectChanges();

    expect(instance()['hsCreating']()).toBe(false);
  });

  /**
   * A create that SUCCEEDED without a token still needs the re-check: HubSpot assigns the token
   * asynchronously, and lookupHubSpot's early return means retyping the same url cannot fetch
   * it. Clearing the control there leaves no way to ever retrieve it.
   */
  /**
   * The message must not claim HubSpot has assigned nothing. The marketing create is not
   * documented to return `hs_utm` at all, so an absent token means only that THIS RESPONSE did
   * not carry one -- the campaign may already have a token the next lookup can read.
   */
  it('does not claim HubSpot assigned no token when the create response simply lacked one', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    create.mockReturnValue(
      new Observable((s) => {
        s.next({ created: true, hs_utm: null, campaign_name: 'KubeCon NA 2026' });
        s.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    const status = String(instance()['hsStatus']());
    // It DID create -- that much is known and must be stated.
    expect(status).toContain('Created');
    // But not what HubSpot did or did not assign.
    expect(status, 'stated as fact something the response cannot establish').not.toMatch(/has not assigned/i);
    expect(status).toMatch(/not known yet/i);
  });

  it('keeps the re-check available when a created campaign has no token yet', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    create.mockReturnValue(
      new Observable((s) => {
        s.next({ created: true, hs_utm: null, campaign_name: 'KubeCon NA 2026' });
        s.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    // Create stays hidden -- the campaign exists.
    expect(el.querySelector('[data-testid="planning-hubspot-create-btn"]')).toBeNull();
    // But the one action that can still make progress is offered.
    expect(el.querySelector('[data-testid="planning-hubspot-recheck-btn"]')).not.toBeNull();
  });

  /**
   * A FAILED re-check established nothing, and this arm leaves lastLookedUpEvent set -- so
   * without restoring the control the same event shows neither Create nor a re-check and the
   * only exit is a page reload.
   */
  it('restores the re-check when the lookup itself fails', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    create.mockReturnValue(
      new Observable((s) => {
        s.next({ created: false });
        s.complete();
      })
    );
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    lookup.mockReturnValue(throwError(() => new Error('hubspot down')));
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="planning-hubspot-recheck-btn"]')!.click();
    fixture.detectChanges();

    expect(instance()['hsSearching']()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-hubspot-recheck-btn"]')).not.toBeNull();
  });

  /**
   * lastLookedUpEvent only updates when the 500ms debounced lookup FIRES. Between the user
   * typing event B and that debounce elapsing it still names event A, so a create for A landing
   * in that window passed a lastLookedUpEvent check and wrote A's token into B's panel.
   */
  it('drops a create answer once the url field names a different event', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });

    const late = new Subject<unknown>();
    create.mockReturnValue(late);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    // The user types event B. The debounce has NOT fired, so lastLookedUpEvent still says A.
    (fixture.componentInstance as unknown as { briefForm: { controls: { url: { setValue(v: string): void } } } }).briefForm.controls.url.setValue(
      'https://events.example.com/some-other-conference-2027'
    );
    late.next({ created: true, hs_utm: 'event-a-utm', campaign_name: 'KubeCon NA 2026' });
    fixture.detectChanges();

    expect(instance()['hsUtm']()).toBeFalsy();
  });

  /**
   * The create is slow enough for the operator to retype the url and start a lookup for a
   * different event while it is in flight. Event A's answer must not land on event B's panel.
   */
  it('drops a create answer for an event the operator has already left', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });

    const late = new Subject<unknown>();
    create.mockReturnValue(late);
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();

    // The operator moves on before the create answers.
    (fixture.componentInstance as unknown as { lastLookedUpEvent: string }).lastLookedUpEvent = 'Some Other Event';
    late.next({ created: true, hs_utm: 'event-a-utm', campaign_name: 'KubeCon NA 2026' });
    fixture.detectChanges();

    expect(instance()['hsUtm']()).toBeFalsy();
    expect(String(instance()['hsStatus']() ?? '')).not.toContain('KubeCon NA 2026');
  });

  /**
   * A campaign that EXISTS but has no token is a real match. Offering to create it would
   * duplicate a campaign that is already there, in a namespace shared account-wide.
   */
  it('does not offer to create a campaign that exists without a token', () => {
    runLookup({ found: true, hs_utm: null, campaign_name: 'KubeCon NA 2026', all_matches: [] });

    expect(instance()['hsNotFound']()).toBe(false);
    // The brief gets no token, which is honest — HubSpot has none to report against.
    expect(instance()['hsUtm']()).toBeFalsy();
    expect(String(instance()['hsStatus']())).toContain('no UTM token');
  });

  /**
   * A create that SUCCEEDED must not read as a failure just because HubSpot has not assigned the
   * token yet. Requiring hs_utm too would leave the Create button up and invite a retry that
   * writes a SECOND campaign into the connected PORTAL's namespace — upstream has no duplicate check, by
   * design, because that check belongs with the operator.
   *
   * `created` is trustworthy on its own: upstream refuses an id-less create rather than
   * reporting one as success.
   */
  it('treats a create with no token yet as success, not failure', () => {
    // A lookup must have run first: createInHubSpot early-returns without lastLookedUpEvent,
    // so without this the test would pass against a method that never executed.
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    create.mockReturnValue(
      new Observable((s) => {
        s.next({ created: true, hs_utm: null, campaign_name: 'KubeCon NA 2027' });
        s.complete();
      })
    );

    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(create).toHaveBeenCalled();

    expect(String(instance()['hsStatus']())).toContain('Created');
    expect(String(instance()['hsStatus']())).not.toContain('Failed');
    expect(instance()['hsNotFound']()).toBe(false);
  });

  it('still offers to create when nothing matched', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });

    expect(instance()['hsNotFound']()).toBe(true);
  });

  /**
   * When the best match is TOKENLESS, it is excluded from `all_matches` — that list's element
   * type has a non-nullable hs_utm, so a tokenless campaign cannot be represented there without
   * inventing the value.
   *
   * The picker's old `length > 1` threshold assumed the selected match was always IN the list,
   * so "more than one" meant "at least one alternative". With a tokenless winner, a single
   * tokened alternative left the list at length 1 and stayed hidden — and the user had no way to
   * take the one token actually available.
   */
  it('offers a lone alternative when the best match has no token', () => {
    runLookup({
      found: true,
      hs_utm: null,
      campaign_name: 'KubeCon NA 2026',
      all_matches: [{ name: 'KubeCon NA 2026 sponsors', hs_utm: 'sponsors' }],
    });

    expect(instance()['hsHasAlternatives']()).toBe(true);
    expect(fixture.nativeElement.querySelector('[data-testid="planning-hubspot-matches"]')).not.toBeNull();
  });

  // The selected match alone is not an alternative — showing a one-item picker of the thing
  // already chosen is noise.
  it('does not offer a picker when the only match is the one already selected', () => {
    runLookup({
      found: true,
      hs_utm: 'kubecon-na-2026',
      campaign_name: 'KubeCon NA 2026',
      all_matches: [{ name: 'KubeCon NA 2026', hs_utm: 'kubecon-na-2026' }],
    });

    expect(instance()['hsHasAlternatives']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="planning-hubspot-matches"]')).toBeNull();
  });

  /**
   * The exposure warning is REQUIRED by the upstream contract, not decoration. HubSpot's campaign
   * namespace is the whole LF portal, so a campaign created here is visible to every other
   * foundation's campaign managers — and the name is whatever event text the operator typed.
   */
  it('warns that a created campaign is visible to everyone on the connected account', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });

    const warning = fixture.nativeElement.querySelector('[data-testid="planning-hubspot-global-warning"]');
    expect(warning).not.toBeNull();
    expect(warning?.textContent).toMatch(/everyone working in that account/i);
    // Paired positive: the Create button must still be offered, so this cannot pass merely
    // because the whole block failed to render.
    expect(fixture.nativeElement.querySelector('[data-testid="planning-hubspot-create-btn"]')).not.toBeNull();
  });

  /**
   * A FAILED create withdraws the button. The outcome is unknown, not failed — upstream reports
   * an id-less 2xx as an error precisely because the campaign may already exist, and classifies
   * every other failure unconfirmed for the same reason. Leaving the button up invites a retry
   * that creates a SECOND campaign in a namespace every project on that portal shares.
   */
  it('withdraws the create button when the outcome is unknown', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    expect(fixture.nativeElement.querySelector('[data-testid="planning-hubspot-create-btn"]')).not.toBeNull();

    create.mockReturnValue(throwError(() => new Error('upstream timeout')));
    (fixture.componentInstance as unknown as { createInHubSpot(): void }).createInHubSpot();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-testid="planning-hubspot-create-btn"]')).toBeNull();
    expect(String(instance()['hsStatus']())).toMatch(/check HubSpot/i);
  });

  it('uses the token when the match has one', () => {
    runLookup({ found: true, hs_utm: 'kubecon-na-2026', campaign_name: 'KubeCon NA 2026', all_matches: [] });

    expect(instance()['hsUtm']()).toBe('kubecon-na-2026');
    expect(instance()['hsNotFound']()).toBe(false);
  });

  /**
   * A lookup that misses (#6552) offers the token as typed. A refused entry shows why and sets no
   * token; an accepted one becomes the brief's token, shown where a looked-up token is.
   */
  it('takes a typed token after a missed lookup, and refuses one with a space', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: true, inconclusive: true });
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('[data-testid="planning-hubspot-manual-input"] input') as HTMLInputElement;
    const use = el.querySelector('[data-testid="planning-hubspot-manual-use-btn"]') as HTMLButtonElement;

    input.value = 'kubecon eu';
    input.dispatchEvent(new Event('input'));
    use.click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="planning-hubspot-manual-error"]')?.textContent).toContain('no spaces');
    expect(instance()['hsUtm']()).toBeNull();

    input.value = ' kubecon-eu-2027 ';
    input.dispatchEvent(new Event('input'));
    use.click();
    fixture.detectChanges();
    expect(instance()['hsUtm']()).toBe('kubecon-eu-2027');
    expect((el.querySelector('[data-testid="planning-hubspot-utm-value"]') as HTMLInputElement).value).toBe('kubecon-eu-2027');
    expect(el.querySelector('[data-testid="planning-hubspot-manual"]')).toBeNull();
  });

  /**
   * A token the operator typed is not replaced when the brief generation reports its own HubSpot
   * answer (#6552): that answer comes from the lookup that missed, so Proceed would save it instead.
   */
  it('keeps a typed token when the generation reports a different one', () => {
    runLookup({ found: false, hs_utm: null, campaign_name: '', all_matches: [], capped: false, inconclusive: false });
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('[data-testid="planning-hubspot-manual-input"] input') as HTMLInputElement;
    input.value = 'kubecon-eu-2027';
    input.dispatchEvent(new Event('input'));
    (el.querySelector('[data-testid="planning-hubspot-manual-use-btn"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    (fixture.componentInstance as unknown as { handleSSEEvent(e: { type: string; data: unknown }): void }).handleSSEEvent({
      type: 'hubspot_utm',
      data: { hsUtm: 'someone-elses-token' },
    });
    expect(instance()['hsUtm']()).toBe('kubecon-eu-2027');
  });
});

/**
 * #4756. The paid planner keeps the event URL in `?event=` so a reload, a second tab or a shared
 * link prefills it and offers the saved brief again, instead of opening blank.
 *
 * `HashAwareSpyLocation` stands in for the address bar: it is what both `replaceState` and the planner's
 * reader go through, so these tests see exactly what the browser would.
 */
describe('PlanningTabComponent event URL in the page address', () => {
  const EVENT_URL = 'https://events.example.com/kubecon-eu-2026';
  const programTypeConfig = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  } as CampaignProgramTypeOption;

  let loadBrief: Mock;
  let location: HashAwareSpyLocation;

  async function mount(address: string, deliveryType: 'paid-marketing' | 'email' = 'paid-marketing'): Promise<ComponentFixture<PlanningTabComponent>> {
    location.replaceState(address);
    const fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.componentRef.setInput('deliveryType', deliveryType);
    fixture.detectChanges();
    // Past the lookup's 500ms debounce on fake time: no real wait, and no race with the debounce.
    // `whenStable()` is not used here: the zoneless scheduler runs on the faked `setTimeout`, so
    // advancing time is what lets it run.
    await settle(500);
    return fixture;
  }

  /** Advance fake time (running the debounce and the change-detection scheduler), then render. */
  async function settle(ms = 0): Promise<void> {
    await vi.advanceTimersByTimeAsync(ms);
    TestBed.tick();
  }

  function urlField(fixture: ComponentFixture<PlanningTabComponent>): string {
    return (fixture.componentInstance as unknown as { briefForm: FormGroup }).briefForm.controls['url'].value;
  }

  function type(fixture: ComponentFixture<PlanningTabComponent>, url: string): void {
    const component = fixture.componentInstance as unknown as { briefForm: FormGroup; onUrlInput(): void };
    component.briefForm.controls['url'].setValue(url);
    component.onUrlInput();
  }

  function eventParam(): string | null {
    return new URL(location.path(), 'https://app.example').searchParams.get('event');
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: Location, useClass: HashAwareSpyLocation },
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    loadBrief = vi.fn().mockReturnValue(of({ status: 'none', brief: null, briefId: null, etag: null, approved: false } as CampaignBriefLoadResult));
    vi.spyOn(TestBed.inject(CampaignService), 'loadBrief').mockImplementation(loadBrief);
    vi.spyOn(TestBed.inject(CampaignService), 'listEventBriefs').mockReturnValue(of({ briefs: [] }));
    const context = TestBed.inject(ProjectContextService);
    context.setRouteLensKind('foundation');
    context.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);
    location = TestBed.inject(Location) as HashAwareSpyLocation;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prefills the event URL from the address and looks up its saved brief', async () => {
    const fixture = await mount(`/campaigns?project=foundation-a&event=${encodeURIComponent(EVENT_URL)}`);

    expect(urlField(fixture)).toBe(EVENT_URL);
    expect(loadBrief).toHaveBeenCalledWith('kubecon-eu-2026', 'foundation-a', 'paid-marketing', '');
  });

  /** A link or a reload knows the edition only from the saved brief offered for it, so that brief's year picks (#6970). */
  it("selects the offered HubSpot campaign named for the saved brief's edition when opened from the address", async () => {
    const url = 'https://events.example.com/kubecon-cloudnativecon-europe/';
    const year = new Date().getFullYear() + 1;
    const slug = `kubecon-cloudnativecon-europe-${year}`;
    loadBrief.mockImplementation((key: string) =>
      of(
        (key === slug
          ? {
              status: 'loaded',
              brief: { eventDetails: { name: 'KubeCon + CloudNativeCon Europe', dates: `March 15-18, ${year}`, slug } },
              briefId: 'brief-eu',
              etag: null,
              approved: true,
            }
          : { status: 'none', brief: null, briefId: null, etag: null, approved: false }) as unknown as CampaignBriefLoadResult
      )
    );
    const matches = [year - 1, year, year + 1].map((edition) => ({ name: `KubeCon-EU-${edition}`, hs_utm: `eu-${edition}` }));
    vi.spyOn(TestBed.inject(CampaignService), 'lookupHubSpotUtm').mockReturnValue(
      of({ found: false, hs_utm: null, campaign_name: '', all_matches: matches, capped: false, inconclusive: true } as HubSpotUtmLookupResult)
    );

    const fixture = await mount(`/campaigns?project=foundation-a&event=${encodeURIComponent(url)}`);
    await settle(1000);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="planning-hubspot-status"]')?.textContent).toContain(
      `Matched this edition: KubeCon-EU-${year}`
    );
  });

  it.each([
    ['a non-http URL', 'javascript:alert(1)'],
    ['an unparseable value', 'not a url'],
    ['an over-long value', `https://events.example.com/${'a'.repeat(2100)}`],
  ])('ignores %s in the address', async (_label, value) => {
    const fixture = await mount(`/campaigns?event=${encodeURIComponent(value)}`);

    expect(urlField(fixture)).toBe('');
    expect(loadBrief).not.toHaveBeenCalled();
  });

  it('writes a typed event URL to the address, keeping the other parameters', async () => {
    const fixture = await mount('/campaigns?project=foundation-a');

    type(fixture, EVENT_URL);

    expect(eventParam()).toBe(EVENT_URL);
    expect(new URL(location.path(), 'https://app.example').searchParams.get('project')).toBe('foundation-a');
  });

  it('keeps the #fragment of the address when it writes or removes the parameter', async () => {
    const fixture = await mount('/campaigns?project=foundation-a#plan');

    type(fixture, EVENT_URL);
    expect(location.path(true)).toMatch(/#plan$/);

    type(fixture, '');
    expect(location.path(true)).toBe('/campaigns?project=foundation-a#plan');
  });

  it('removes the parameter when the field is cleared or holds no usable URL', async () => {
    const fixture = await mount(`/campaigns?event=${encodeURIComponent(EVENT_URL)}`);

    type(fixture, '');
    expect(eventParam()).toBeNull();

    type(fixture, 'events.example.com/kubecon');
    expect(eventParam()).toBeNull();
  });

  it('leaves the parameter to the paid planner: the email planner neither reads nor writes it', async () => {
    const fixture = await mount(`/campaigns?event=${encodeURIComponent(EVENT_URL)}`, 'email');

    expect(urlField(fixture)).toBe('');

    type(fixture, 'https://events.example.com/open-source-summit');
    expect(eventParam()).toBe(EVENT_URL);
  });

  it('keeps the parameter through a foundation switch that rewrites the address', async () => {
    const fixture = await mount('/campaigns?project=foundation-a');
    type(fixture, EVENT_URL);
    // `setFoundation` with its URL sync ON, as the sidebar switch calls it: it rewrites the address,
    // and must keep the `?event=` the replaceState above wrote.
    TestBed.inject(ProjectContextService).setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' });
    await settle();

    expect(eventParam()).toBe(EVENT_URL);
    expect(new URL(location.path(), 'https://app.example').searchParams.get('project')).toBe('foundation-b');
  });
});

describe('PlanningTabComponent newsletter mode', () => {
  let fixture: ComponentFixture<PlanningTabComponent>;
  let generateBrief: Mock;

  const programTypeConfig: CampaignProgramTypeOption = {
    id: 'events',
    label: 'Events',
    breadcrumbLabel: 'Events',
    urlLabel: 'Event URL',
    urlPlaceholder: 'https://events.example.com/event-name',
    urlHelp: 'Enter the event registration URL',
    goalLabel: 'Event conversions',
    audiencePlaceholder: 'Enter target audience',
    valuePropPlaceholder: 'Enter value proposition',
  };

  interface NewsletterInternals {
    briefForm: FormGroup;
    canGenerate(): boolean;
    generate(): void;
    newsletterReferences: { set(v: unknown[]): void };
    newsletterReferencesState: { set(v: string): void };
    newsletterBrandsState: { set(v: string): void };
    newsletterReferencesBrand: { set(v: string): void };
    selectedReferenceIds(): string[];
    onToggleNewsletterReference(id: string): void;
  }

  function internals(): NewsletterInternals {
    return fixture.componentInstance as unknown as NewsletterInternals;
  }

  function fill(brand: string, issue: string, notes: string): void {
    const form = internals().briefForm;
    form.controls['newsletterBrand'].setValue(brand);
    form.controls['newsletterIssue'].setValue(issue);
    form.controls['sourceText'].setValue(notes);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlanningTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    generateBrief = vi.fn().mockReturnValue(new Subject());
    const campaignService = TestBed.inject(CampaignService);
    vi.spyOn(campaignService, 'generateBrief').mockImplementation(generateBrief);
    vi.spyOn(campaignService, 'getAudienceBrandNewsletters').mockReturnValue(of([]));
    vi.spyOn(campaignService, 'getAudienceNewsletterBrands').mockReturnValue(
      of([{ brand: 'OpenSSF', latestEmailName: '26Q2 - OpenSSF - Newsletter - October', latestSentAt: '2026-11-02T15:00:00Z', issues: 12 }])
    );

    const projectContextService = TestBed.inject(ProjectContextService);
    projectContextService.setRouteLensKind('foundation');
    projectContextService.setFoundation({ uid: 'foundation-a-uid', slug: 'foundation-a', name: 'Foundation A' }, false);

    fixture = TestBed.createComponent(PlanningTabComponent);
    fixture.componentRef.setInput('programTypeConfig', programTypeConfig);
    fixture.componentRef.setInput('deliveryType', 'newsletter');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('offers the brands that have sent a newsletter as a dropdown, not free text', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="planning-newsletter-brand-select"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="planning-newsletter-brand-input"]')).toBeNull();
    expect((fixture.componentInstance as unknown as { newsletterBrandOptions(): { value: string }[] }).newsletterBrandOptions().map((o) => o.value)).toEqual([
      'OpenSSF',
    ]);
  });

  it('shows the newsletter card and no link field', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="planning-newsletter-section"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="planning-url-input"]')).toBeNull();
  });

  it('generates only once brand, issue and notes are all given, with no link', () => {
    expect(internals().canGenerate()).toBe(false);
    fill('OpenSSF', 'November 2026', '');
    expect(internals().canGenerate()).toBe(false);
    fill('OpenSSF', '', 'Scorecard v5 released');
    expect(internals().canGenerate()).toBe(false);
    fill('OpenSSF', 'November 2026', 'Scorecard v5 released');
    // Not until the brand's previous issues have been read for THIS brand (the lookup settles 500 ms
    // after the last keystroke): until then the loaded issues are another brand's.
    expect(internals().canGenerate()).toBe(false);
    internals().newsletterReferencesBrand.set('OpenSSF');
    expect(internals().canGenerate()).toBe(true);
  });

  it('can still generate after New Brief: the newsletter has no link field, so its url control stays disabled', () => {
    fill('OpenSSF', 'November 2026', 'Scorecard v5 released');
    internals().newsletterReferencesBrand.set('OpenSSF');
    expect(internals().canGenerate()).toBe(true);

    (fixture.componentInstance as unknown as { reset(): void }).reset();
    fill('OpenSSF', 'November 2026', 'Scorecard v5 released');
    internals().newsletterReferencesBrand.set('OpenSSF');
    fixture.detectChanges();

    expect(internals().briefForm.controls['url'].disabled).toBe(true);
    expect(internals().canGenerate()).toBe(true);
  });

  it("never sends or generates with another brand's previous issues while the new brand is being read", () => {
    fill('OpenSSF', 'November 2026', 'Scorecard v5 released');
    const email = (emailId: string) => ({
      emailId,
      emailName: `OpenSSF Newsletter ${emailId}`,
      sentAt: '',
      hubspotUrl: '',
      includedLists: [],
      suppressionLists: [],
    });
    internals().newsletterReferencesBrand.set('OpenSSF');
    internals().newsletterReferences.set([email('30')]);
    internals().newsletterReferencesState.set('loaded');
    expect(internals().selectedReferenceIds()).toEqual(['30']);

    fill('CNCF', 'November 2026', 'Scorecard v5 released');
    fixture.detectChanges();

    expect(internals().selectedReferenceIds()).toEqual([]);
    expect(internals().canGenerate()).toBe(false);
  });

  /**
   * The portal reads behind the brand list and the previous issues take tens of seconds. The panel
   * names the read that is running (product feedback, 2026-12-03); one panel at a time.
   */
  it('shows which portal read is running, in place of a loading line', () => {
    const host = fixture.nativeElement as HTMLElement;
    const states = (panel: Element | null): string[] =>
      Array.from(panel?.querySelectorAll('[data-testid="campaigns-newsletter-progress-step"]') ?? []).map((step) => step.getAttribute('data-state') ?? '');

    internals().newsletterBrandsState.set('loading');
    fixture.detectChanges();
    expect(states(host.querySelector('[data-testid="planning-newsletter-brands-loading"]'))).toEqual(['active', 'pending']);
    expect(host.querySelector('[data-testid="planning-newsletter-references-loading"]')).toBeNull();

    internals().newsletterBrandsState.set('loaded');
    internals().newsletterReferencesState.set('loading');
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="planning-newsletter-brands-loading"]')).toBeNull();
    expect(states(host.querySelector('[data-testid="planning-newsletter-references-loading"]'))).toEqual(['done', 'active']);
    // The tab keeps its own sr-only live regions; within the newsletter section, the panel is the only one.
    expect(host.querySelector('[data-testid="planning-newsletter-section"]')?.querySelectorAll('[role="status"]').length).toBe(1);
  });

  it('sends the issue, the notes and the ticked previous issues, newest first', async () => {
    fill('OpenSSF', 'November 2026', ' Scorecard v5 released ');
    const email = (emailId: string) => ({
      emailId,
      emailName: `OpenSSF Newsletter ${emailId}`,
      sentAt: '',
      hubspotUrl: '',
      includedLists: [],
      suppressionLists: [],
    });
    internals().newsletterReferencesBrand.set('OpenSSF');
    internals().newsletterReferences.set([email('30'), email('20'), email('10')]);
    internals().newsletterReferencesState.set('loaded');
    internals().onToggleNewsletterReference('20');
    fixture.detectChanges();

    internals().generate();
    await fixture.whenStable();

    expect(generateBrief.mock.calls[0][1]).toMatchObject({
      deliveryType: 'newsletter',
      newsletterBrand: 'OpenSSF',
      newsletterIssue: 'November 2026',
      sourceText: 'Scorecard v5 released',
      referenceEmailIds: ['30', '10'],
    });
  });

  /**
   * Issue ids belong to one foundation's HubSpot portal. With the brand still typed, a foundation
   * switch used to leave the previous foundation's issues ticked, and their ids went into the next
   * brief: Implement then tried to clone an email from the other portal.
   */
  it("drops the previous foundation's issues and reads the brand again when the foundation changes", async () => {
    vi.useFakeTimers();
    try {
      const read = vi.mocked(TestBed.inject(CampaignService).getAudienceBrandNewsletters);
      read.mockImplementation((project: string) =>
        of([
          {
            emailId: project === 'foundation-a' ? 'a-1' : 'b-1',
            emailName: `OpenSSF Newsletter (${project})`,
            sentAt: '2026-10-07T15:00:00Z',
            hubspotUrl: '',
            includedLists: [],
            suppressionLists: [],
          },
        ])
      );
      const selected = (): string[] => (fixture.componentInstance as unknown as { selectedReferenceIds(): string[] }).selectedReferenceIds();

      fill('OpenSSF', 'November 2026', 'Scorecard v5 released');
      await vi.advanceTimersByTimeAsync(600);
      fixture.detectChanges();
      expect(selected()).toEqual(['a-1']);

      TestBed.inject(ProjectContextService).setFoundation({ uid: 'foundation-b-uid', slug: 'foundation-b', name: 'Foundation B' }, false);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(read).toHaveBeenLastCalledWith('foundation-b', 'OpenSSF', expect.any(Number));
      expect(selected(), "foundation A's issue id was still ticked under foundation B").toEqual(['b-1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ticks and unticks a previous issue from its checkbox', () => {
    internals().newsletterReferences.set([
      { emailId: '30', emailName: 'OpenSSF Newsletter 30', sentAt: '2026-10-07T15:00:00Z', hubspotUrl: '', includedLists: [], suppressionLists: [] },
    ]);
    internals().newsletterReferencesState.set('loaded');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const box = el.querySelector<HTMLInputElement>('[data-testid="planning-newsletter-reference-checkbox-30"] input[type="checkbox"]');

    expect(box?.checked).toBe(true);
    expect(el.querySelector('[data-testid="planning-newsletter-reference-30"]')?.textContent).toContain('sent 2026-10-07');
    box?.click();
    fixture.detectChanges();

    expect((fixture.componentInstance as unknown as { selectedReferenceIds(): string[] }).selectedReferenceIds()).toEqual([]);
  });
});
