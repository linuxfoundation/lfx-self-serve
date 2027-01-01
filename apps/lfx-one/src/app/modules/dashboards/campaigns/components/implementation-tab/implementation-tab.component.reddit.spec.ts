// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { REDDIT_CALL_TO_ACTIONS } from '@lfx-one/shared/constants';
import type { CampaignBriefOutput, CampaignCreateResult, ProjectContext } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImplementationTabComponent } from './implementation-tab.component';
import { configureGoogleTab, STATE_ONLY, stubCreativeLibraryUpload, tabComponentUnderTest, trackStateOnlyTests } from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();
trackStateOnlyTests();

/**
 * Reddit needs a budget floor like its siblings.
 *
 * Reddit's client rejects a non-positive budget at dispatch ("invalid budget: must be a positive
 * number"), and creation is ASYNC — so without a local guard that surfaces as a dead job the
 * operator has to go and read, rather than as a blocked submit button.
 */
describe('ImplementationTabComponent reddit budget gate', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;

  function canSubmit(): boolean {
    return (fixture.componentInstance as unknown as { canSubmit(): boolean }).canSubmit();
  }

  /** The rendered country chips, by the code each carries (#7423: `lfx-reddit-geo-targets` shows them by name) — see the note in the ordering spec. */
  function geoChipTexts(): string[] {
    const section = fixture.nativeElement.querySelector('[data-testid="implementation-reddit-section"]');
    return [...(section?.querySelectorAll('[data-testid^="reddit-geo-targets-"]') ?? [])]
      .map((el: Element) => /^reddit-geo-targets-([A-Z]{2})$/.exec(el.getAttribute('data-testid') ?? '')?.[1])
      .filter((code): code is string => code !== undefined);
  }

  function setup(budget: number): void {
    const c = fixture.componentInstance as unknown as {
      selectedPlatforms: { set(v: string[]): void };
      redditBudgetUsd: { set(v: number): void };
      redditPostUrl: { set(v: string): void };
      campaignForm: { controls: Record<string, { setValue(v: unknown): void }> };
    };
    c.selectedPlatforms.set(['reddit-ads']);
    c.redditBudgetUsd.set(budget);
    // A post, so the positive control has an ad and is not held by the no-ad refusal (#6877).
    c.redditPostUrl.set('https://www.reddit.com/r/kubernetes/comments/abc123/kubecon/');
    c.campaignForm.controls['eventName'].setValue('KubeCon EU 2026');
    c.campaignForm.controls['registrationUrl'].setValue('https://events.example.com/kubecon');
    c.campaignForm.controls['startDate'].setValue('2026-09-01');
    c.campaignForm.controls['endDate'].setValue('2026-09-30');
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImplementationTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('blocks submit when the reddit budget is zero', () => {
    // The positive control first, so the zero case is held by the budget rule and not by some unrelated guard.
    setup(500);
    expect(canSubmit()).toBe(true);
    setup(0);
    expect(canSubmit()).toBe(false);
  });

  // The rule is table-tested in campaign-reddit-create-gate.utils.spec.ts; this pins the wiring: read state in, notice and reason out (#6877).
  it('holds Create with a notice until the Reddit capability read answers', () => {
    const reason = (): string | null => (fixture.componentInstance as unknown as { createBlockedReason(): string | null }).createBlockedReason();
    const notice = (): Element | null => fixture.nativeElement.querySelector('[data-testid="implementation-reddit-create-capability-pending"]');
    fixture.componentRef.setInput('briefPersistence', { status: 'saved', briefId: '6f9619ff-8b86-d011-b42d-00c04fc964ff', message: null, approved: true });
    fixture.componentRef.setInput('createCapabilityRead', 'pending');
    setup(500);
    expect(notice()).not.toBeNull();
    expect(reason()).toBe('Reddit Ads: resolve the Reddit settings notice.');

    fixture.componentRef.setInput('redditCreativeEnabled', true);
    fixture.componentRef.setInput('createCapabilityRead', 'ready');
    fixture.detectChanges();
    expect(notice()).toBeNull();
    expect(canSubmit()).toBe(true);
  });

  // The rule is table-tested in campaign-reddit-image.utils.spec.ts (`redditImageSizeRefusal`, `settleImageProbe`); this pins
  // the wiring (#7304): leaving the field starts the browser's check, and its answer reaches the error line and Create's reason.
  // jsdom never loads an image, so `Image` is a fake the test answers.
  it('checks the pasted image on blur, holds Create while it loads, and says why while it is vertical', () => {
    const images: { onload: (() => void) | null; naturalWidth: number; naturalHeight: number; src: string }[] = [];
    vi.stubGlobal(
      'Image',
      class {
        public onload: (() => void) | null = null;
        public onerror: (() => void) | null = null;
        public naturalWidth = 0;
        public naturalHeight = 0;
        public src = '';
        public referrerPolicy = '';
        public constructor() {
          images.push(this);
        }
        public removeAttribute(): void {
          // How the component cancels a download; nothing to record here.
        }
      }
    );
    try {
      const c = fixture.componentInstance as unknown as {
        redditPostUrl: { set(v: string): void };
        redditImageUrl: { set(v: string): void };
        createBlockedReason(): string | null;
      };
      fixture.componentRef.setInput('redditCreativeEnabled', true);
      setup(500);
      c.redditPostUrl.set('');
      c.redditImageUrl.set('https://cdn.example.com/promo.png');
      fixture.detectChanges();
      const input = fixture.nativeElement.querySelector('[data-testid="implementation-reddit-image-url"]') as HTMLInputElement;
      input.dispatchEvent(new Event('blur'));
      fixture.detectChanges();
      expect(images.map((image) => image.src)).toEqual(['https://cdn.example.com/promo.png']);
      // A first check still loading holds Create, with no error line and the field not marked invalid yet.
      expect(c.createBlockedReason()).toBe('Reddit Ads: the image size is still being checked.');
      expect(input.getAttribute('aria-invalid')).toBeNull();
      expect(input.getAttribute('aria-describedby')).toBe('reddit-image-url-hint');

      images[0].naturalWidth = 1080;
      images[0].naturalHeight = 1920;
      images[0].onload?.();
      fixture.detectChanges();
      expect(c.createBlockedReason()).toContain('a vertical image');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('reddit-image-url-hint reddit-image-size-error');
      expect(fixture.nativeElement.querySelector('[data-testid="implementation-reddit-image-size-error"]')?.textContent).toContain('1080×1920');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('checks a Reddit image a restored draft brings back', STATE_ONLY, async () => {
    const sources: string[] = [];
    vi.stubGlobal(
      'Image',
      class {
        public onload: (() => void) | null = null;
        public onerror: (() => void) | null = null;
        public referrerPolicy = '';
        public set src(value: string) {
          if (value) sources.push(value);
        }
        public removeAttribute(): void {
          // How the component cancels a download; nothing to record here.
        }
      }
    );
    try {
      const restored = TestBed.createComponent(tabComponentUnderTest());
      // `headlines`, `descriptions` and `countryCode` because `applyDraft` reads them unguarded (see the objective suite).
      restored.componentRef.setInput('draft', {
        eventSlug: 'kubecon-eu-2026',
        redditImageUrl: 'https://cdn.example.com/restored.png',
        countryCode: 'US',
        headlines: [''],
        descriptions: [''],
      });
      restored.componentRef.setInput('briefData', {
        eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', countryCode: 'US', registrationUrl: 'https://events.example.com/k' },
        selectedPlatforms: ['reddit-ads'],
      } as unknown as CampaignBriefOutput);
      restored.detectChanges();
      await restored.whenStable();
      expect(sources).toEqual(['https://cdn.example.com/restored.png']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // The rule is table-tested in campaign-reddit-form.utils.spec.ts (`redditBriefBudgetSeed`); this pins the wiring (#6877).
  it('opens a Reddit-only brief with its total budget', STATE_ONLY, async () => {
    const seeded = TestBed.createComponent(tabComponentUnderTest());
    seeded.componentRef.setInput('briefData', {
      eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', countryCode: 'US', registrationUrl: 'https://events.example.com/k' },
      selectedPlatforms: ['reddit-ads'],
      totalBudget: 3000,
    } as unknown as CampaignBriefOutput);
    seeded.detectChanges();
    await seeded.whenStable();
    expect((seeded.componentInstance as unknown as { redditBudgetUsd(): number }).redditBudgetUsd()).toBe(3000);
  });

  it('warns under the budget when it is below Reddit’s $5 daily minimum for the flight', () => {
    // The rule is table-tested in campaign-reddit-form.utils.spec.ts; this pins the wiring: budget and form dates in, warning out.
    const warning = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="implementation-reddit-budget-floor-warning"]');
    const form = (fixture.componentInstance as unknown as { campaignForm: { controls: Record<string, { setValue(v: unknown): void }> } }).campaignForm;
    setup(150);
    form.controls['startDate'].setValue('2099-08-01');
    form.controls['endDate'].setValue('2099-08-31');
    fixture.detectChanges();
    expect(warning()).toBeNull();
    setup(50);
    form.controls['startDate'].setValue('2099-08-01');
    form.controls['endDate'].setValue('2099-08-31');
    fixture.detectChanges();
    expect(warning()?.textContent).toContain("over this 30-day flight that's $150.00");
    // The per-day line under it, and Create's reason naming the amount (#6993).
    expect(fixture.nativeElement.querySelector('[data-testid="implementation-reddit-budget-per-day"]')?.textContent).toBe('About $1.67 a day over 30 days.');
    expect((fixture.componentInstance as unknown as { createBlockedReason(): string | null }).createBlockedReason()).toContain('$150.00');
  });

  it('renders the reddit config section when reddit is selected', () => {
    setup(500);

    // The section's EXISTENCE is the fix: showRedditSection was computed but bound to nothing,
    // so a Reddit campaign dispatched on values the operator never saw. Query the budget input
    // specifically — a section that rendered a heading and no inputs would still be unusable.
    const section = fixture.nativeElement.querySelector('[data-testid="implementation-reddit-section"]');
    const budget = fixture.nativeElement.querySelector('[data-testid="implementation-reddit-budget"]');
    expect(section).not.toBeNull();
    expect(budget).not.toBeNull();
    expect((budget as HTMLInputElement).value).toBe('500');
  });

  it('shows the country-code fallback when the brief recommends no geo targets', () => {
    setup(500);
    const c = fixture.componentInstance as unknown as { campaignForm: { controls: Record<string, { setValue(v: unknown): void }> } };
    c.campaignForm.controls['countryCode'].setValue('DE');
    fixture.detectChanges();

    // submit() falls back to [countryCode] when the brief recommends no geos, so a preview
    // reading the raw signal would render nothing for a request that targets Germany — the
    // section would hide the very targeting it exists to surface.
    // The chips show the country's name (#7423), so read the code each carries.
    expect(geoChipTexts()).toEqual(['DE']);
  });

  it('blocks submit when the country code is cleared and the brief recommends no geos', () => {
    setup(500);
    const c = fixture.componentInstance as unknown as { campaignForm: { controls: Record<string, { setValue(v: unknown): void }> } };
    // countryCode carries no validator, so clearing it is reachable. submit() previously sent
    // [''] in that state — a value Reddit cannot target, and one the operator could not see
    // because the preview correctly renders nothing.
    c.campaignForm.controls['countryCode'].setValue('');
    fixture.detectChanges();

    expect(geoChipTexts()).toEqual([]);
    expect(canSubmit()).toBe(false);
  });

  it('prefers recommended geos even when they arrive after the country code', () => {
    setup(500);
    const c = fixture.componentInstance as unknown as {
      campaignForm: { controls: Record<string, { setValue(v: unknown): void }> };
      redditGeoTargets: { set(v: string[]): void };
    };
    // The ORDER matters: populateFromBrief patches the form first and assigns recommended geos
    // afterwards. A derivation keyed only on countryCode's valueChanges reads an empty geo list,
    // and nothing re-runs it when the real geos land — so the preview would show the fallback
    // while submit() dispatches the recommended list.
    c.campaignForm.controls['countryCode'].setValue('US');
    fixture.detectChanges();
    c.redditGeoTargets.set(['DE', 'FR']);
    fixture.detectChanges();

    // Assert on the CHIPS, not the section text: the budget label reads "(USD, lifetime)", so a
    // not-toContain('US') over the whole section can never pass — it would fail against correct
    // code and read as a real defect.
    const geos = geoChipTexts();
    expect(geos).toContain('DE');
    expect(geos).toContain('FR');
    // The fallback must be GONE, not merely joined by the recommended list.
    expect(geos).not.toContain('US');
  });

  // #7562: the rules are table rows in `campaign-reddit-bid-strategy.utils.spec.ts`; this checks the flag, the objective and
  // the per-ad-group budgets reach the Bidding control, the request and Create.
  it('sends a manual CPM bid on Awareness with per-ad-group budgets, and holds Create without them', STATE_ONLY, () => {
    fixture.componentRef.setInput('biddingEnabled', true);
    fixture.componentRef.setInput('redditManualCpmCpvEnabled', true);
    fixture.componentRef.setInput('redditAdGroupBudgetsEnabled', true);
    setup(500);
    const c = fixture.componentInstance as unknown as Record<string, any>;
    c['redditObjective'].set('awareness');
    c['redditAdGroupBudgets'].set({ enabled: true, communitiesUsd: null });
    c['onBiddingChange']('reddit-ads', { strategy: 'manual', bidAmount: 5 });
    expect(c['biddingViews']()['reddit-ads']).toMatchObject({ manualLabel: 'Manual CPM bid', error: null });
    expect(c['buildCreateRequest'](['reddit-ads']).redditConfig.bidding).toEqual({ strategy: 'manual', bidAmount: 5 });
    expect(canSubmit()).toBe(true);

    c['redditAdGroupBudgets'].set({ enabled: false, communitiesUsd: null });
    expect(c['biddingViews']()['reddit-ads'].error).toContain('per-ad-group budgets');
    expect(canSubmit()).toBe(false);
  });

  // #7861: the rules are table rows in the bid strategy and spend cap util specs; these check the objective and budget reach them.
  it('offers the strategies the objective takes, and clears one that no longer fits when it changes', STATE_ONLY, () => {
    setup(500);
    const c = fixture.componentInstance as unknown as Record<string, any>;
    c['redditBidStrategy'].set({ strategy: 'targetCost', amount: 2.5 });
    c['onRedditObjectiveChange']({ target: { value: 'traffic' } });
    expect(c['redditBidStrategy']()).toEqual({ strategy: null, amount: null });
    expect(c['redditBidStrategyOptions']().map((option: { value: string }) => option.value)).toEqual(['costCap']);
  });

  it('holds Create for a spend cap until the budget is daily or per ad group', STATE_ONLY, () => {
    for (const flag of ['redditSpendCapEnabled', 'redditBudgetTypeEnabled', 'redditAdGroupBudgetsEnabled']) fixture.componentRef.setInput(flag, true);
    setup(500);
    const c = fixture.componentInstance as unknown as Record<string, any>;
    c['redditSpendCapUsd'].set(800);
    expect(canSubmit()).toBe(false);
    c['redditDelivery'].update((delivery: object) => ({ ...delivery, budgetType: 'daily' }));
    expect(c['redditSpendCapRefusal']()).toBeNull();
    c['redditDelivery'].update((delivery: object) => ({ ...delivery, budgetType: 'lifetime' }));
    c['redditAdGroupBudgets'].set({ enabled: true, communitiesUsd: null });
    expect(c['redditSpendCapRefusal']()).toBeNull();
    expect(canSubmit()).toBe(true);
  });

  // D11: the rules are table rows in `campaign-reddit-bid-strategy.utils.spec.ts`; this checks the strategy reaches the request and Create.
  it('sends a held target cost as the Reddit bidding, and holds Create while it is refused', STATE_ONLY, () => {
    fixture.componentRef.setInput('biddingEnabled', true);
    fixture.componentRef.setInput('redditBidStrategiesEnabled', true);
    setup(500);
    const c = fixture.componentInstance as unknown as Record<string, any>;
    c['redditBidStrategy'].set({ strategy: 'targetCost', amount: 2.5 });
    expect(c['buildCreateRequest'](['reddit-ads']).redditConfig.bidding).toEqual({ strategy: 'targetCost', bidAmount: 2.5 });
    expect(canSubmit()).toBe(true);

    c['redditBidStrategy'].set({ strategy: 'targetCost', amount: null });
    expect(c['buildCreateRequest'](['reddit-ads']).redditConfig.bidding).toEqual({ strategy: 'automatic' });
    expect(canSubmit()).toBe(false);

    // A change is saved to the draft at once, and so is clearing it, so a tab switch neither loses nor restores it.
    const drafts: Record<string, unknown>[] = [];
    fixture.componentInstance.draftChange.subscribe((d) => drafts.push(d as unknown as Record<string, unknown>));
    c['onRedditBidStrategyChange']({ strategy: 'costCap', amount: 3 });
    expect(drafts.at(-1)?.['redditBidStrategy']).toEqual({ strategy: 'costCap', amount: 3 });
    c['onRedditBidStrategyChange']({ strategy: null, amount: null });
    expect(drafts.at(-1)?.['redditBidStrategy']).toBeUndefined();
  });

  it('strips an r/ prefix so the preview matches what dispatches', () => {
    setup(500);
    const c = fixture.componentInstance as unknown as { redditSubreddits: { set(v: string[]): void } };
    // 'r/k8s' is a real stored value — campaign-service.service.spec.ts asserts it survives
    // restore verbatim — and dispatch strips an optional prefix. Rendered under the template's
    // fixed 'r/' it previewed as 'r/r/k8s', so the section promising to show what will be sent
    // showed something else.
    c.redditSubreddits.set(['r/k8s', 'kubernetes']);
    fixture.detectChanges();

    const chips = Array.from(fixture.nativeElement.querySelectorAll('span')).map((el) => (el as HTMLElement).textContent?.trim());
    expect(chips).toContain('r/k8s');
    expect(chips).not.toContain('r/r/k8s');
    expect(chips).toContain('r/kubernetes');
  });

  it('hides the subreddit block when every name normalises away', () => {
    setup(500);
    const c = fixture.componentInstance as unknown as { redditSubreddits: { set(v: string[]): void } };
    // A brief carrying only unusable names: the raw list is non-empty, the effective list is not.
    // Gating on the raw list renders a "Subreddits (0)" heading above an empty chip row.
    c.redditSubreddits.set(['r/', '/r/', '   ']);
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toContain('Subreddits (0)');

    // And a usable name still renders, or the assertion above would pass by hiding the block
    // unconditionally.
    c.redditSubreddits.set(['kubernetes']);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Subreddits (1)');
  });
});

/**
 * The Reddit objective picker, which until now did not exist: `objective` was declared on the
 * request interface and never serialized, so both creators fell back to their own default and
 * every Reddit campaign was built as Conversions with nothing on screen saying so.
 *
 * Structured as Meta's objective suite is, because the same two defects are possible — a picker
 * offering an objective the platform cannot run, and a restored draft silently displaying the
 * first selectable value instead of the stored one.
 */
describe('ImplementationTabComponent reddit objective', () => {
  /** Mount with a persisted draft naming `objective`, as a tab revisit would. */
  async function restoredWithObjective(objective: string, leadGenerationEnabled: boolean | null = null): Promise<ComponentFixture<ImplementationTabComponent>> {
    const restored = TestBed.createComponent(tabComponentUnderTest());
    restored.componentRef.setInput('redditLeadGenerationEnabled', leadGenerationEnabled);
    // `headlines`, `descriptions` and `countryCode` are supplied because `applyDraft` consumes
    // all three unguarded — it iterates the copy arrays and patches `countryCode` straight onto
    // the form, which the Reddit geo preview then trims. Every draft `emitDraft` produces carries
    // them, so this matches the real shape rather than working around anything.
    restored.componentRef.setInput('draft', {
      eventSlug: 'kubecon-eu-2026',
      redditObjective: objective,
      countryCode: 'US',
      headlines: [''],
      descriptions: [''],
    });
    // `redditCopy` carries every recommendation array because `populateFromBrief` assigns them
    // straight through once the key exists, and the read-only chip previews map over the result.
    restored.componentRef.setInput('briefData', {
      eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', countryCode: 'US', registrationUrl: 'https://events.example.com/k' },
      selectedPlatforms: ['reddit-ads'],
      redditCopy: {
        variants: [{ headline: 'Brief reddit headline', destinationUrl: 'https://example.com/brief' }],
        recommendedSubreddits: ['briefsub'],
        recommendedInterests: ['brief-interest'],
        recommendedKeywords: ['brief-keyword'],
        recommendedGeos: ['US'],
      },
    } as unknown as CampaignBriefOutput);
    restored.detectChanges();
    await restored.whenStable();
    return restored;
  }

  function objectiveSelect(f: ComponentFixture<ImplementationTabComponent>): HTMLSelectElement {
    const el = f.nativeElement.querySelector('[data-testid="implementation-reddit-objective"]') as HTMLSelectElement;
    expect(el).not.toBeNull();
    return el;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImplementationTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CampaignService, useValue: { createCampaign: vi.fn(), getLinkedInAccounts: () => of([]), getLinkedInTargetingProfiles: () => of([]) } },
      ],
    }).compileComponents();
  });

  /**
   * A LITERAL list, for the reason the Meta equivalent is one: comparing against the constant the
   * template renders from would agree with whatever that constant contained, and so could never
   * catch an objective appearing or disappearing from the picker.
   */
  it('renders exactly the selectable objectives, in order', async () => {
    const f = await restoredWithObjective('conversions');

    expect(Array.from(objectiveSelect(f).options).map((o) => o.value)).toEqual(['awareness', 'traffic', 'conversions', 'video_views']);
  });

  /**
   * Driven through the REAL draft input rather than by setting the signal: a signal-only test
   * leaves `applyDraft` unexercised, and a coercion added there would silently discard the stored
   * objective while passing.
   */
  it('restores video_views from a persisted draft, selected and enabled', async () => {
    const f = await restoredWithObjective('video_views');
    const select = objectiveSelect(f);

    expect((f.componentInstance as unknown as Record<string, any>)['redditObjective']()).toBe('video_views');
    expect(select.value).toBe('video_views');
    expect(select.options[select.selectedIndex].disabled).toBe(false);
  });

  /** A restore affordance, not a permanent extra option — absent for a normal draft. */
  it('does not render the legacy option when the objective is selectable', async () => {
    const select = objectiveSelect(await restoredWithObjective('traffic'));

    expect(Array.from(select.options).map((o) => o.value)).toEqual(['awareness', 'traffic', 'conversions', 'video_views']);
    expect(Array.from(select.options).some((o) => o.text.includes('(no longer available)'))).toBe(false);
  });

  /** And the selectable value still round-trips, so the assertion above cannot pass by ignoring the draft. */
  it('restores a selectable objective from a persisted draft', async () => {
    const f = await restoredWithObjective('traffic');

    expect((f.componentInstance as unknown as Record<string, any>)['redditObjective']()).toBe('traffic');
    expect(objectiveSelect(f).value).toBe('traffic');
  });

  // #7563: the flag reaches the select. The rule itself is `redditObjectiveOptions` in `campaign-reddit-form.utils.spec.ts`.
  it('offers Lead Generation while the flag is on', async () => {
    const select = objectiveSelect(await restoredWithObjective('lead_generation', true));

    expect(Array.from(select.options).map((o) => o.value)).toEqual(['awareness', 'traffic', 'conversions', 'video_views', 'lead_generation']);
    expect(select.value).toBe('lead_generation');
    expect(select.options[select.selectedIndex].disabled).toBe(false);
  });

  it('keeps a restored Lead Generation visible but unavailable while the flag is off', async () => {
    const select = objectiveSelect(await restoredWithObjective('lead_generation', false));
    const chosen = select.options[select.selectedIndex];

    expect(chosen.value).toBe('lead_generation');
    expect(chosen.disabled).toBe(true);
    expect(chosen.text).toContain('Lead Generation (no longer available)');
  });
});

/**
 * The call-to-action picker's half of the same guard, kept beside the objective's on purpose.
 *
 * The exposure is identical — a restored value that matches no `<option>` makes the browser fall
 * back to index 0, so the control reads "Default (Learn More)" while the signal still holds and
 * still sends the stored label. Latent, like the objective's guard now that every objective is
 * selectable: `REDDIT_CALL_TO_ACTIONS` is the whole upstream set and a stale CTA only becomes
 * possible once Reddit retires a label. Pinned anyway, so the two siblings cannot drift.
 */
describe('ImplementationTabComponent reddit call to action', () => {
  /**
   * Mount with a persisted draft naming `redditCallToAction`, as a tab revisit would.
   *
   * `redditCreativeEnabled: true` is the part the objective's equivalent does not need: the CTA
   * control lives inside the authored-post block, which `redditCreativeAvailable()` withholds
   * until the capability answers yes. Without it the select is simply absent and every assertion
   * below would fail on a null element rather than on the behaviour it names.
   */
  async function restoredWithCallToAction(cta: string): Promise<ComponentFixture<ImplementationTabComponent>> {
    const restored = TestBed.createComponent(tabComponentUnderTest());
    // Same three unguarded `applyDraft` keys the objective suite supplies, for the same reason.
    restored.componentRef.setInput('draft', {
      eventSlug: 'kubecon-eu-2026',
      redditCallToAction: cta,
      countryCode: 'US',
      headlines: [''],
      descriptions: [''],
    });
    restored.componentRef.setInput('redditCreativeEnabled', true);
    restored.componentRef.setInput('briefData', {
      eventDetails: { name: 'KubeCon EU 2026', slug: 'kubecon-eu-2026', countryCode: 'US', registrationUrl: 'https://events.example.com/k' },
      selectedPlatforms: ['reddit-ads'],
      redditCopy: {
        variants: [{ headline: 'Brief reddit headline', destinationUrl: 'https://example.com/brief' }],
        recommendedSubreddits: ['briefsub'],
        recommendedInterests: ['brief-interest'],
        recommendedKeywords: ['brief-keyword'],
        recommendedGeos: ['US'],
      },
    } as unknown as CampaignBriefOutput);
    restored.detectChanges();
    await restored.whenStable();
    return restored;
  }

  function ctaSelect(f: ComponentFixture<ImplementationTabComponent>): HTMLSelectElement {
    const el = f.nativeElement.querySelector('[data-testid="implementation-reddit-call-to-action"]') as HTMLSelectElement;
    expect(el).not.toBeNull();
    return el;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImplementationTabComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ProjectContextService,
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: CampaignService, useValue: { createCampaign: vi.fn(), getLinkedInAccounts: () => of([]), getLinkedInTargetingProfiles: () => of([]) } },
      ],
    }).compileComponents();
  });

  /**
   * The symptom the guard exists to prevent: the screen and the payload disagreeing. Without the
   * trailing option the select would read `Default (Learn More)` here while the signal still held
   * — and still sent — `Get Showtimes Legacy`, which upstream then refuses.
   */
  it('shows a retired call to action rather than falling back to the default option', async () => {
    const select = ctaSelect(await restoredWithCallToAction('Get Showtimes Legacy'));

    expect(select.value).toBe('Get Showtimes Legacy');
    expect(select.options[select.selectedIndex].text).toBe('Get Showtimes Legacy (no longer available)');
  });

  /** Visible so the operator can see what is stored, but not re-choosable. */
  it('renders the retired call to action as disabled', async () => {
    const select = ctaSelect(await restoredWithCallToAction('Get Showtimes Legacy'));

    expect(Array.from(select.options).find((o) => o.value === 'Get Showtimes Legacy')?.disabled).toBe(true);
  });

  /** A restore affordance, not a permanent extra option — absent for a CTA still in the set. */
  it('does not render the retired option when the call to action is current', async () => {
    const select = ctaSelect(await restoredWithCallToAction('Sign Up'));

    expect(select.value).toBe('Sign Up');
    expect(Array.from(select.options).filter((o) => o.disabled)).toEqual([]);
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['', ...REDDIT_CALL_TO_ACTIONS]);
  });
});

/**
 * The results step's Reddit notice. Uses `configureGoogleTab` deliberately: that helper is a
 * plain ImplementationTabComponent harness with nothing Google-specific in its providers, and
 * the results step renders straight off the `results` signal with no capability gate.
 */
describe('ImplementationTabComponent reddit results notice', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  /**
   * A Reddit result exactly as `campaign-proxy.service.ts:2054-2064` builds one, with only the ad
   * count varied. `type` is `'social'` — Reddit has no `CampaignType` of its own — and
   * `adGroupCount` is the literal `1` the proxy hardcodes even when no ad was created, so a
   * notice keyed on the ad group rather than on `adCount` would not fire on the real payload.
   */
  const redditResult = (adCount: number): CampaignCreateResult => ({
    platform: 'reddit-ads',
    type: 'social',
    campaignName: 'Synthetic Summit 2026',
    campaignId: 't3_synthetic',
    adGroupCount: 1,
    keywordCount: 0,
    adCount,
    campaignUrl: 'https://ads.reddit.com/',
    steps: [],
  });

  /** The results step is driven straight off these two protected signals. */
  const atResults = (adCount: number): void => {
    const c = fixture.componentInstance as unknown as {
      results: { set(v: CampaignCreateResult[]): void };
      step: { set(v: 'results'): void };
    };
    c.results.set([redditResult(adCount)]);
    c.step.set('results');
    fixture.detectChanges();
  };

  const notice = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="implementation-reddit-no-ad-notice"]');

  /**
   * The Reddit no-ad notice carries TWO claims that pull against each other, and the notice has
   * been wrong in both directions. Each assertion below pins one of them.
   *
   * (Each reference below names the symbol to look up, not a line number — those drift.)
   *
   * 1. LFX activation never recovers. On the campaign-service arm the both-child-ids guard
   *    (`RedditDispatcher.ToggleStatus` in `internal/dispatch/reddit.go`) takes them from
   *    `redditChildIDs` in the same file, which reads only the persisted Result blob — nothing re-reads Reddit, so an ad attached by
   *    hand in Ads Manager is never discovered. The claim is pinned as "will not change that"
   *    rather than "stays refused" because this notice also renders for legacy-created campaigns:
   *    `results()` is set from the `createCampaign` subscribe (`implementation-tab.component.ts:2087`)
   *    as well as from `pollJob` (`:2688`), and a legacy campaign's toggle takes the legacy arm of
   *    `updateCampaignStatus` (`campaign-proxy.service.ts:1921`), which has no ad-existence guard
   *    and is NOT refused — it just activates a campaign with no ad to serve. Pinning the refusal
   *    would pin a sentence that is false on one of the two arms that render it.
   * 2. The campaign and ad group ALREADY EXIST. This notice renders only on `adCount === 0`,
   *    which is reached with both upstream resources created and PAUSED, so the recovery must
   *    name THIS campaign. Telling the operator to build one orphans the first — the defect
   *    campaign-service recorded at
   *    `docs/knowledge/code/internal-platform-reddit.md:263-265`.
   *
   * Pinned on the clauses that carry the claims rather than the whole sentence, so rewording is
   * free and quietly dropping a correction is not. The second clause keeps "the ad" rather than
   * the bare "to this campaign": the object matters, since what has to be named is the ad landing
   * on the campaign that already exists, and the verb is left loose so Add/Attach both pass.
   *
   * The negative assertion matches a PATTERN, not the one phrase that happened to ship. "Build and
   * launch the campaign" was the instance; the defect is any create-verb aimed at a campaign, and
   * "Create a new campaign in Reddit Ads Manager" would pass a literal `not.toContain` while
   * orphaning the first campaign exactly as before. It deliberately does NOT forbid "launch the
   * campaign" — the campaign exists and launching it from Ads Manager is the right answer — nor
   * the older "attach it to this campaign", which is correct now that the sentence also denies
   * that LFX activation helps. Forbidding a phrase by value is how a guard ends up refusing the
   * correct wording.
   */
  it('tells a Reddit campaign with no ad that LFX will not recover and points at the existing campaign', () => {
    atResults(0);

    expect(notice()).not.toBeNull();
    expect(notice()?.textContent).toContain('activating it from LFX will not change that');
    expect(notice()?.textContent).toContain('the ad to this campaign');
    expect(notice()?.textContent).not.toMatch(/\b(build|create|make|set up)\b[^.]{0,40}\bcampaign\b/i);
  });

  /** The notice is about the no-ad state, so a campaign that got an ad must not carry it. */
  it('omits the Reddit no-ad notice once an ad exists', () => {
    atResults(1);

    expect(notice()).toBeNull();
  });
});

/**
 * The Reddit name and final-URL preview (#7303). The rules are table-tested in campaign-reddit-name.utils.spec.ts and
 * campaign-reddit-utm.utils.spec.ts; these pin the wiring: the saved brief, token, project and Reddit values in, the
 * preview out and on screen.
 */
describe('ImplementationTabComponent reddit create preview', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;

  interface PreviewHost {
    redditPreview(): { campaignName: string; nameKnown: boolean; finalUrls: string[] } | null;
    redditGeoTargets: { set(v: string[]): void };
    redditObjective: { set(v: string): void };
    briefHsToken: { set(v: string | null): void };
    selectedPlatforms: { set(v: string[]): void };
  }

  beforeEach(async () => {
    await configureGoogleTab();
    const ctx = TestBed.inject(ProjectContextService);
    ctx.setRouteLensKind('foundation');
    ctx.setFoundation({ uid: 'uid-cncf', slug: 'cncf', name: 'CNCF' } as ProjectContext, false);
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.componentRef.setInput('redditConversionPixelEnabled', true);
    fixture.componentRef.setInput('briefData', {
      eventDetails: { name: 'KubeCon | EU 2027', slug: 'kubecon-eu-2027', countryCode: 'DE', registrationUrl: 'https://events.example.com/register/' },
      selectedPlatforms: ['reddit-ads'],
    } as unknown as CampaignBriefOutput);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('composes the name and URLs from the saved brief, token, project and Reddit values', STATE_ONLY, () => {
    const c = fixture.componentInstance as unknown as PreviewHost;
    c.redditGeoTargets.set(['JP']);
    c.redditObjective.set('traffic');
    c.briefHsToken.set('123-Kube%20Con');
    const preview = c.redditPreview();
    if (preview === null) throw new Error('expected a preview while campaign-service serves the create');
    expect(preview.nameKnown).toBe(true);
    expect(preview.campaignName).toBe('Events | KubeCon - EU 2027 | APAC | Traffic | Intent | Social | cncf | ToFU');
    // No image is set, so the variants do not each become an ad: one URL whatever the variant count.
    expect(preview.finalUrls).toHaveLength(1);
    expect(preview.finalUrls[0]).toBe(
      'https://events.example.com/register?utm_campaign=123-Kube%20Con&utm_content=variant-1&utm_medium=paid-social&utm_source=reddit&utm_term=kubecon-%7C-eu-2027'
    );
  });

  it('shows the preview in the Reddit section', () => {
    (fixture.componentInstance as unknown as PreviewHost).selectedPlatforms.set(['reddit-ads']);
    fixture.detectChanges();
    const text = (id: string): string => (fixture.nativeElement.querySelector(`[data-testid="${id}"]`)?.textContent ?? '').trim();
    expect(text('implementation-reddit-preview-name')).toBe('Events | KubeCon - EU 2027 | EMEA | Conversions | Intent | Social | cncf | ToFU');
    expect(text('implementation-reddit-preview-url-0')).toContain('https://events.example.com/register?utm_campaign=kubecon-eu-2027');
    // The legacy creator names and tags by other rules, so no preview while it serves the create.
    fixture.componentRef.setInput('redditConversionPixelEnabled', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="implementation-reddit-preview"]')).toBeNull();
  });
});
