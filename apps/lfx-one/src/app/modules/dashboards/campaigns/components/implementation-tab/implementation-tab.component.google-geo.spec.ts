// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GOOGLE_ADS_MAX_GEO_TARGETS, GOOGLE_ADS_MAX_PROXIMITY_TARGETS } from '@lfx-one/shared/constants';
import type { CampaignImplementationDraft } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImplementationTabComponent } from './implementation-tab.component';
import {
  configureGoogleTab,
  GOOGLE_BASE_DRAFT,
  restoreGoogleDraft,
  seedChannel,
  stubCreativeLibraryUpload,
  STATE_ONLY,
  tabComponentUnderTest,
  trackStateOnlyTests,
} from './implementation-tab.spec-helper';

stubCreativeLibraryUpload();
trackStateOnlyTests();

/**
 * The Google geo chips.
 *
 * The control is a `<select>` over the supported map's own keys, so the only guards left are the
 * ones a select cannot express — the cap, and not adding a code twice.
 */
describe('ImplementationTabComponent google geo targets', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('adds a code once and refuses a duplicate or a blank', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    const code = c['googleGeoOptions'][0];

    c['addGoogleGeoTarget'](code);
    c['addGoogleGeoTarget'](code);
    c['addGoogleGeoTarget']('');

    expect(c['googleGeoTargets']()).toEqual([code]);
  });

  /**
   * The cap is upstream's, on the ONE `geoTargets` list countries and postal-code ids share, so the
   * map's 30 countries alone cannot reach it — the rest of the list is postal-code ids.
   */
  it('refuses a country add once countries and postal codes together reach the cap', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    const [last, ...rest] = c['googleGeoOptions'];
    for (const code of rest) c['addGoogleGeoTarget'](code);
    c['googlePostalGeoTargets'].set(Array.from({ length: GOOGLE_ADS_MAX_GEO_TARGETS - rest.length }, (_, i) => String(9031900 + i)));

    c['addGoogleGeoTarget'](last);

    expect(c['googleGeoTargets']()).toHaveLength(rest.length);
    expect(c['googleGeoTargetCount']()).toBe(GOOGLE_ADS_MAX_GEO_TARGETS);
  });

  it('removes a chip by index', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    const [first, second] = c['googleGeoOptions'];
    c['addGoogleGeoTarget'](first);
    c['addGoogleGeoTarget'](second);

    c['removeGoogleGeoTarget'](0);

    expect(c['googleGeoTargets']()).toEqual([second]);
  });

  /**
   * The fallback is `[countryCode]` UNFILTERED. Filtering it to the supported list here would look
   * tidier and be worse: a country Google cannot target on this path would submit an EMPTY geo
   * list, and an empty list is not a refusal — it is a campaign with no geographic restriction.
   */
  it('falls back to the event country, trimmed and upper-cased, until a chip exists', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    c['campaignForm'].controls.countryCode.setValue('  de  ');
    fixture.detectChanges();

    expect(c['googleGeoFallbackCode']()).toBe('DE');
    expect(c['googleEffectiveGeoTargets']()).toEqual(['DE']);

    const code = c['googleGeoOptions'][0];
    c['addGoogleGeoTarget'](code);

    expect(c['googleEffectiveGeoTargets']()).toEqual([code]);
  });

  /** An empty country stays a single empty entry, so the BFF's own guard names it in the error. */
  it('does not turn an empty country into an empty geo list', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    c['campaignForm'].controls.countryCode.setValue('');
    fixture.detectChanges();

    expect(c['googleEffectiveGeoTargets']()).toEqual(['']);
  });

  it('round-trips the chips through a draft', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    let emitted: CampaignImplementationDraft | undefined;
    fixture.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (emitted = d));
    const code = c['googleGeoOptions'][1];
    c['addGoogleGeoTarget'](code);

    // What a save would have persisted — asserted rather than assumed, so the restore below is
    // replaying the real emitted shape and not a value this test invented.
    expect(emitted?.googleGeoTargets).toEqual([code]);

    c['googleGeoTargets'].set([]);
    restoreGoogleDraft(fixture, c, { googleGeoTargets: [code] });

    expect(c['googleGeoTargets']()).toEqual([code]);
  });

  /** The chips are COPIED out of the draft, so the parent's array cannot be mutated through them. */
  it('does not share the restored array with the draft', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    const saved = [c['googleGeoOptions'][1]];

    restoreGoogleDraft(fixture, c, { googleGeoTargets: saved });
    c['addGoogleGeoTarget'](c['googleGeoOptions'][2]);

    expect(saved).toHaveLength(1);
  });

  /** A draft saved before this section shipped carries no key, and must not clear the chips. */
  it('leaves the chips alone when the draft carries no geo key', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    const code = c['googleGeoOptions'][1];
    c['addGoogleGeoTarget'](code);

    restoreGoogleDraft(fixture, c, {});

    expect(c['googleGeoTargets']()).toEqual([code]);
  });

  /** The rule is `googleChannelCountryTargets`; this checks each channel's build reads it (#6899). */
  it('sends Demand Gen its own countries and Search the main list once the option is on (#6899)', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true, includeDemandGen: true });
    const [main, own] = c['googleGeoOptions'];
    c['addGoogleGeoTarget'](main);
    expect(c['googleDemandGenOwnCountriesOffered']()).toBe(true);

    c['onGoogleDemandGenOwnCountriesToggle'](true);
    c['removeGoogleDemandGenGeoTarget'](0);
    c['onGoogleDemandGenGeoTargetAdd'](own);

    expect(c['withGoogleChannel']('search', () => c['googleEffectiveGeoTargets']())).toEqual([main]);
    expect(c['withGoogleChannel']('demand-gen', () => c['googleEffectiveGeoTargets']())).toEqual([own]);
  });

  it("refuses an exclusion that clashes with Demand Gen's own countries only (#6899)", STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true, includeDemandGen: true });
    const [main, own] = c['googleGeoOptions'];
    c['addGoogleGeoTarget'](main);
    c['onGoogleDemandGenOwnCountriesToggle'](true);
    c['removeGoogleDemandGenGeoTarget'](0);
    c['onGoogleDemandGenGeoTargetAdd'](own);

    c['googleExcludedGeoTargets'].set([own]);

    expect(c['googleExcludedGeoTargetsError']()).not.toBeNull();
  });

  it("round-trips Demand Gen's own countries through a draft (#6899)", STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true, includeDemandGen: true });
    let emitted: CampaignImplementationDraft | undefined;
    fixture.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (emitted = d));
    c['onGoogleDemandGenOwnCountriesToggle'](true);
    c['onGoogleDemandGenGeoTargetAdd'](c['googleGeoOptions'][2]);
    const saved = emitted?.googleDemandGenGeoTargets;
    expect(saved).toEqual([c['googleGeoOptions'][2]]);

    c['googleDemandGenGeoTargets'].set(null);
    restoreGoogleDraft(fixture, c, { googleDemandGenGeoTargets: saved });

    expect(c['googleDemandGenGeoTargets']()).toEqual(saved);
  });
});

/**
 * Postal-code and radius targets — the two finer halves of Google's location plan.
 *
 * Postal codes reach the wire as raw geo target constant ids in the SAME `geoTargets` list as the
 * countries, because that is the only spelling upstream's `resolveGeoList` takes; there is no lookup
 * from a postal code to its id anywhere on this road. Radius targets are `proximityTargets`, a point
 * in decimal degrees and a radius in an explicit unit, refused upstream on Demand Gen alone.
 */
describe('ImplementationTabComponent google postal-code and radius targets', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;

  const SYDNEY_DRAFT = { latitude: ' -33.8688 ', longitude: '151.2093', radius: '25', radiusUnit: 'KILOMETERS' };
  const SYDNEY = { latitude: -33.8688, longitude: 151.2093, radius: 25, radiusUnit: 'KILOMETERS' };

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  /** The focusable `<input>` an `lfx-input-text` renders, which is where its ARIA lands. */
  const inputOf = (testId: string): HTMLInputElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"] input`);

  /** Typed through the wrapper's own control — the form, not a signal, is the source of truth. */
  const typePostal = (c: Record<string, any>, text: string): void => {
    c['googlePostalGeoForm'].controls.postalId.setValue(text);
    fixture.detectChanges();
  };

  /** Same, for the radius sub-form. */
  const typeProximity = (c: Record<string, any>, patch: Record<string, string>): void => {
    c['googleProximityForm'].patchValue(patch);
    fixture.detectChanges();
  };

  describe('postal codes', () => {
    it('adds a canonical id, trimmed, and refuses a blank or a repeat', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });

      expect(c['addGooglePostalGeoTarget'](' 9031945 ')).toBe(true);
      expect(c['addGooglePostalGeoTarget']('9031945')).toBe(false);
      expect(c['addGooglePostalGeoTarget']('   ')).toBe(false);

      expect(c['googlePostalGeoTargets']()).toEqual(['9031945']);
    });

    /**
     * One case per local refusal upstream's `resolveGeoEntry` makes, each named by its own line so
     * the operator is told which fix applies while the text is still in the box.
     */
    it.each([
      ['a postal code typed as itself', 'SW1A 1AA', 'implementation-google-postal-not-id', 'google-postal-not-id'],
      ['a leading zero', '02840', 'implementation-google-postal-not-canonical', 'google-postal-not-canonical'],
    ])('refuses %s and names why', (_label, text, testId, errorId) => {
      const c = seedChannel(fixture, { includeSearch: true });
      typePostal(c, text);

      expect(c['addGooglePostalGeoTarget'](text)).toBe(false);
      expect(c['googlePostalGeoTargets']()).toEqual([]);
      expect(query(testId)).not.toBeNull();
      const input = inputOf('implementation-google-postal-add');
      expect(input?.getAttribute('aria-invalid')).toBe('true');
      expect(input?.getAttribute('aria-describedby')).toBe(errorId);
    });

    it('names a repeat in the box, and points the clean box at its hint', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGooglePostalGeoTarget']('9031945');
      typePostal(c, '');
      expect(inputOf('implementation-google-postal-add')?.getAttribute('aria-describedby')).toBe('google-postal-hint');

      typePostal(c, '9031945');

      expect(query('implementation-google-postal-duplicate')).not.toBeNull();
    });

    it('keeps refused text in the box and clears it on a successful add', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      typePostal(c, '02840');

      c['onGooglePostalGeoAdd']();
      fixture.detectChanges();
      expect(inputOf('implementation-google-postal-add')?.value).toBe('02840');

      typePostal(c, '9031945');
      c['onGooglePostalGeoAdd']();
      fixture.detectChanges();
      expect(inputOf('implementation-google-postal-add')?.value).toBe('');
      expect(c['googlePostalGeoDraft']()).toBe('');
      expect(c['googlePostalGeoTargets']()).toEqual(['9031945']);
    });

    /** Enter in the wrapper's input bubbles to the host listener, as it did on the raw box. */
    it('adds on Enter in the wrapped input', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      fixture.detectChanges();
      const input = inputOf('implementation-google-postal-add') as HTMLInputElement;
      input.value = '9031945';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      fixture.detectChanges();

      expect(c['googlePostalGeoTargets']()).toEqual(['9031945']);
    });

    it('counts against the cap the countries share, and refuses past it', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      for (const code of c['googleGeoOptions']) c['addGoogleGeoTarget'](code);
      const room = GOOGLE_ADS_MAX_GEO_TARGETS - c['googleGeoTargets']().length;
      for (let i = 0; i < room; i++) c['addGooglePostalGeoTarget'](String(9031900 + i));
      fixture.detectChanges();

      expect(c['addGooglePostalGeoTarget']('9099999')).toBe(false);
      expect(c['googleGeoTargetCount']()).toBe(GOOGLE_ADS_MAX_GEO_TARGETS);
      expect(query('implementation-google-postal-full')).not.toBeNull();
      expect(query('implementation-google-geo-full')).not.toBeNull();
    });

    it('removes a chip by index', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGooglePostalGeoTarget']('9031945');
      c['addGooglePostalGeoTarget']('9031946');

      c['removeGooglePostalGeoTarget'](0);

      expect(c['googlePostalGeoTargets']()).toEqual(['9031946']);
    });

    it('sends the ids after the countries in the one geo list', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleGeoTarget']('CA');
      c['addGooglePostalGeoTarget']('9031945');

      expect(c['googleEffectiveGeoTargets']()).toEqual(['CA', '9031945']);
    });

    /**
     * Google serves the UNION of the location criteria, so falling back to the event country beside a
     * postal code would buy the whole country. The fallback line must stop claiming it, too.
     */
    it('drops the event-country fallback once a postal code is added, and says so', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      fixture.detectChanges();
      expect(query('implementation-google-geo-default')).not.toBeNull();

      c['addGooglePostalGeoTarget']('9031945');
      fixture.detectChanges();

      expect(c['googleEffectiveGeoTargets']()).toEqual(['9031945']);
      expect(query('implementation-google-geo-default')).toBeNull();
      expect(query('implementation-google-geo-finer-only')).not.toBeNull();
    });

    /** No channel fence: `validateGeoPlan` reads `geoTargets` on Demand Gen too, at the ad group. */
    it('is offered and sent on demand-gen', () => {
      const c = seedChannel(fixture, { includeDemandGen: true });
      c['addGooglePostalGeoTarget']('9031945');
      fixture.detectChanges();

      expect(c['googlePostalGeoAvailable']()).toBe(true);
      expect(query('implementation-google-postal-section')).not.toBeNull();
      expect(c['googleEffectiveGeoTargets']()).toEqual(['9031945']);
    });

    /**
     * The legacy road resolves `geoTargets` through the 30-country map and DROPS anything else, so an
     * id sent there would vanish. Held, not sent, and the event-country fallback stands.
     */
    it.each([[null], [false]])('withholds the section and the ids while googleCreativeEnabled is %s', (capability) => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGooglePostalGeoTarget']('9031945');
      fixture.componentRef.setInput('googleCreativeEnabled', capability);
      fixture.detectChanges();

      expect(query('implementation-google-postal-section')).toBeNull();
      expect(c['googleEffectiveGeoTargets']()).toEqual(['US']);
      expect(c['googlePostalGeoTargets']()).toEqual(['9031945']);
    });

    it('submits the ids in geoTargets', STATE_ONLY, async () => {
      const createCampaign = vi.spyOn(TestBed.inject(CampaignService), 'createCampaign').mockReturnValue(of({ jobId: 'job-1' }) as never);
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleGeoTarget']('CA');
      c['addGooglePostalGeoTarget']('9031945');
      fixture.detectChanges();
      expect(c['canSubmit']()).toBe(true);

      c['submit']();
      await fixture.whenStable();

      expect(createCampaign.mock.calls[0][0].geoTargets).toEqual(['CA', '9031945']);
    });

    it('round-trips the chips through a draft, copied rather than shared', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      let emitted: CampaignImplementationDraft | undefined;
      fixture.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (emitted = d));
      c['addGooglePostalGeoTarget']('9031945');

      expect(emitted?.googlePostalGeoTargets).toEqual(['9031945']);

      const saved = [...(emitted?.googlePostalGeoTargets ?? [])];
      c['googlePostalGeoTargets'].set([]);
      restoreGoogleDraft(fixture, c, { googlePostalGeoTargets: saved });
      c['addGooglePostalGeoTarget']('9031946');

      expect(c['googlePostalGeoTargets']()).toEqual(['9031945', '9031946']);
      expect(saved).toEqual(['9031945']);
    });

    it('leaves the chips alone when the draft carries no postal key', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGooglePostalGeoTarget']('9031945');

      restoreGoogleDraft(fixture, c, {});

      expect(c['googlePostalGeoTargets']()).toEqual(['9031945']);
    });
  });

  describe('radius targets', () => {
    it('adds a target with its numbers parsed and its unit as picked', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });

      expect(c['addGoogleProximityTarget'](SYDNEY_DRAFT)).toBe(true);

      expect(c['googleProximityTargets']()).toEqual([SYDNEY]);
    });

    /** One case per branch of `validateProximityTargets`, plus the unit upstream will not default. */
    it.each([
      ['a latitude past 90', { latitude: '90.5' }],
      ['a longitude past -180', { longitude: '-180.01' }],
      ['a latitude that is not a number', { latitude: 'north' }],
      ['a zero radius', { radius: '0' }],
      ['a negative radius', { radius: '-5' }],
      ['no unit', { radiusUnit: '' }],
      ['a radius over the kilometre ceiling', { radius: '800.5' }],
      ['a radius over the mile ceiling', { radius: '501', radiusUnit: 'MILES' }],
      ['a blank longitude', { longitude: ' ' }],
    ])('refuses %s', (_label, patch) => {
      const c = seedChannel(fixture, { includeSearch: true });

      expect(c['addGoogleProximityTarget']({ ...SYDNEY_DRAFT, ...patch })).toBe(false);
      expect(c['googleProximityTargets']()).toEqual([]);
    });

    /** Upstream refuses only `radius > max`, so each unit's own ceiling is a create Google takes. */
    it.each([
      ['500', 'MILES'],
      ['800', 'KILOMETERS'],
    ])('accepts exactly %s %s', STATE_ONLY, (radius, radiusUnit) => {
      const c = seedChannel(fixture, { includeSearch: true });

      expect(c['addGoogleProximityTarget']({ ...SYDNEY_DRAFT, radius, radiusUnit })).toBe(true);
    });

    it('refuses an exact repeat but not the same point at another radius', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);

      expect(c['addGoogleProximityTarget'](SYDNEY_DRAFT)).toBe(false);
      expect(c['addGoogleProximityTarget']({ ...SYDNEY_DRAFT, radius: '30' })).toBe(true);
      expect(c['googleProximityTargets']()).toHaveLength(2);
    });

    it('refuses an add at the cap', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      for (let i = 0; i < GOOGLE_ADS_MAX_PROXIMITY_TARGETS; i++) c['addGoogleProximityTarget']({ ...SYDNEY_DRAFT, radius: String(i + 1) });
      fixture.detectChanges();

      expect(c['addGoogleProximityTarget']({ ...SYDNEY_DRAFT, radius: '99' })).toBe(false);
      expect(query('implementation-google-proximity-full')).not.toBeNull();
    });

    it.each([
      ['latitude', { latitude: '91' }, 'implementation-google-proximity-latitude-invalid', 'implementation-google-proximity-latitude'],
      ['longitude', { longitude: '181' }, 'implementation-google-proximity-longitude-invalid', 'implementation-google-proximity-longitude'],
      ['radius', { radius: '0' }, 'implementation-google-proximity-radius-invalid', 'implementation-google-proximity-radius'],
      ['radius ceiling', { radius: '900' }, 'implementation-google-proximity-radius-too-large', 'implementation-google-proximity-radius'],
    ])('names a bad %s while it is typed and withholds the add', (_label, patch, alertId, inputId) => {
      const c = seedChannel(fixture, { includeSearch: true });
      typeProximity(c, { ...SYDNEY_DRAFT, ...patch });

      expect(query(alertId)).not.toBeNull();
      expect(inputOf(inputId)?.getAttribute('aria-invalid')).toBe('true');
      expect(inputOf(inputId)?.getAttribute('aria-describedby')).toBe(alertId.replace('implementation-', ''));
      expect((query('implementation-google-proximity-add') as HTMLButtonElement).disabled).toBe(true);
    });

    /** The disabled add button carries the reason, as each box carries its own. */
    it('points the add button at the duplicate line', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);
      typeProximity(c, SYDNEY_DRAFT);

      expect(query('implementation-google-proximity-duplicate')?.id).toBe('google-proximity-duplicate');
      expect(query('implementation-google-proximity-add')?.getAttribute('aria-describedby')).toBe('google-proximity-duplicate');

      typeProximity(c, { radius: '30' });
      expect(query('implementation-google-proximity-add')?.getAttribute('aria-describedby')).toBeNull();
    });

    it('names the picked unit ceiling in the over-radius line', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      typeProximity(c, { ...SYDNEY_DRAFT, radius: '600', radiusUnit: 'MILES' });

      expect(query('implementation-google-proximity-radius-too-large')?.textContent).toContain('500 miles');
    });

    it('withholds the add until every box and the unit are filled, then enables it', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      typeProximity(c, { ...SYDNEY_DRAFT, radiusUnit: '' });
      expect((query('implementation-google-proximity-add') as HTMLButtonElement).disabled).toBe(true);

      typeProximity(c, { radiusUnit: 'KILOMETERS' });

      expect((query('implementation-google-proximity-add') as HTMLButtonElement).disabled).toBe(false);
    });

    it('clears the sub-form only on a successful add', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      typeProximity(c, { ...SYDNEY_DRAFT, latitude: '91' });
      c['onGoogleProximityAdd']();
      expect(c['googleProximityDraft']().latitude).toBe('91');

      typeProximity(c, { latitude: '-33.8688' });
      c['onGoogleProximityAdd']();

      expect(c['googleProximityDraft']()).toEqual({ latitude: '', longitude: '', radius: '', radiusUnit: '' });
      expect(c['googleProximityTargets']()).toEqual([SYDNEY]);
    });

    it('removes a target by index', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);
      c['addGoogleProximityTarget']({ ...SYDNEY_DRAFT, radius: '30' });

      c['removeGoogleProximityTarget'](0);

      expect(c['googleProximityTargets']()).toEqual([{ ...SYDNEY, radius: 30 }]);
    });

    it.each([
      ['search', { includeSearch: true }],
      ['performance-max', { includePerformanceMax: true }],
      ['display', { includeDisplay: true }],
    ])('opens the section on %s, which upstream accepts radius targets on', (channel, patch) => {
      const c = seedChannel(fixture, patch);
      fixture.detectChanges();

      expect(c['googleProximityChannel']()).toBe(channel);
      expect(query('implementation-google-proximity-section')).not.toBeNull();
    });

    /** `validateGeoPlan` refuses proximity on Demand Gen, so the list is held and said to be held. */
    it('withholds a list added under search once the channel moves to demand-gen, and says so', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);
      expect(c['googleProximityPayload']()).toEqual({ proximityTargets: [SYDNEY] });

      c['campaignForm'].patchValue({ includeSearch: false, includeDemandGen: true });
      fixture.detectChanges();

      expect(c['googleProximityChannel']()).toBeNull();
      expect(c['googleProximityPayload']()).toEqual({});
      expect(c['googleProximityTargets']()).toHaveLength(1);
      expect(query('implementation-google-proximity-section')).toBeNull();
      expect(query('implementation-google-proximity-withheld')?.textContent).toContain('Demand Gen');
      // Held radii no longer suppress the country fallback, since none of them is being sent.
      expect(c['googleEffectiveGeoTargets']()).toEqual(['US']);
    });

    it.each([[null], [false]])('withholds the section and the payload while googleCreativeEnabled is %s', (capability) => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);
      fixture.componentRef.setInput('googleCreativeEnabled', capability);
      fixture.detectChanges();

      expect(c['googleProximityPayload']()).toEqual({});
      expect(query('implementation-google-proximity-section')).toBeNull();
    });

    /** A radius-only campaign sends no geo list: a country beside the radius would buy the country. */
    it('sends no geo list on a radius-only campaign rather than the event country', () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);
      fixture.detectChanges();

      expect(c['googleEffectiveGeoTargets']()).toEqual([]);
      expect(query('implementation-google-geo-finer-only')).not.toBeNull();
      expect(query('implementation-google-geo-none')).toBeNull();
    });

    it('submits the radius targets as proximityTargets, beside the countries', STATE_ONLY, async () => {
      const createCampaign = vi.spyOn(TestBed.inject(CampaignService), 'createCampaign').mockReturnValue(of({ jobId: 'job-1' }) as never);
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleGeoTarget']('AU');
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);
      fixture.detectChanges();
      expect(c['canSubmit']()).toBe(true);

      c['submit']();
      await fixture.whenStable();

      const request = createCampaign.mock.calls[0][0] as unknown as Record<string, unknown>;
      expect(request['geoTargets']).toEqual(['AU']);
      expect(request['proximityTargets']).toEqual([SYDNEY]);
    });

    it('omits proximityTargets from a submit with none', STATE_ONLY, async () => {
      const createCampaign = vi.spyOn(TestBed.inject(CampaignService), 'createCampaign').mockReturnValue(of({ jobId: 'job-1' }) as never);
      const c = seedChannel(fixture, { includeSearch: true });

      c['submit']();
      await fixture.whenStable();

      expect(createCampaign.mock.calls[0][0]).not.toHaveProperty('proximityTargets');
    });

    it('round-trips the targets through a draft, entries copied rather than shared', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      let emitted: CampaignImplementationDraft | undefined;
      fixture.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (emitted = d));
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);

      expect(emitted?.googleProximityTargets).toEqual([SYDNEY]);

      const saved = [{ ...SYDNEY }];
      c['googleProximityTargets'].set([]);
      restoreGoogleDraft(fixture, c, { googleProximityTargets: saved });
      c['googleProximityTargets']()[0].radius = 99;

      expect(saved[0].radius).toBe(25);
    });

    it('leaves the targets alone when the draft carries no radius key', STATE_ONLY, () => {
      const c = seedChannel(fixture, { includeSearch: true });
      c['addGoogleProximityTarget'](SYDNEY_DRAFT);

      restoreGoogleDraft(fixture, c, {});

      expect(c['googleProximityTargets']()).toEqual([SYDNEY]);
    });
  });
});

/**
 * Who the locations reach (#6557). The values and what each sends are table rows in
 * `campaign-google-geo-target-type.utils.spec.ts`, and the radios are tested in the child's own spec; these
 * test the wiring, driven through the child's binding so a handler that never emits fails here.
 */
describe('ImplementationTabComponent google location targeting mode', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;
  const control = () => fixture.nativeElement.querySelector('lfx-campaign-google-geo-target-type');

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('offers the choice only while the deployment sends it, and a pick reaches the draft and the request', () => {
    let emitted: CampaignImplementationDraft | undefined;
    fixture.componentRef.instance.draftChange.subscribe((d: CampaignImplementationDraft) => (emitted = d));
    const c = seedChannel(fixture, { includeSearch: true });
    expect(control()).toBeNull();

    fixture.componentRef.setInput('googleGeoTargetTypeEnabled', true);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('geoTargetType');
    fixture.debugElement.query((el) => el.name === 'lfx-campaign-google-geo-target-type').triggerEventHandler('valueChange', 'presence-or-interest');
    expect(emitted?.googleGeoTargetType).toBe('presence-or-interest');
    expect(c['googleTargetingPayload']()).toMatchObject({ geoTargetType: 'presence-or-interest' });

    fixture.componentRef.setInput('googleGeoTargetTypeEnabled', false);
    fixture.detectChanges();
    expect(control()).toBeNull();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('geoTargetType');
  });

  it('restores a saved mode, ignores one campaign-service would refuse, and resets to presence', STATE_ONLY, () => {
    const c = seedChannel(fixture, { includeSearch: true });
    restoreGoogleDraft(fixture, c, { googleGeoTargetType: 'presence-or-interest' });
    expect(c['googleGeoTargetType']()).toBe('presence-or-interest');

    c['resetGoogleFields']();
    expect(c['googleGeoTargetType']()).toBe('presence');
    restoreGoogleDraft(fixture, c, { googleGeoTargetType: 'interest' });
    expect(c['googleGeoTargetType']()).toBe('presence');
  });

  it('holds Create on a restored Presence or interest it cannot send, until the operator uses Presence', () => {
    const c = seedChannel(fixture, { includeSearch: true });
    restoreGoogleDraft(fixture, c, { googleGeoTargetType: 'presence-or-interest' });
    // The base draft ticks no campaign type: with no Google channel there is nothing to hold yet.
    expect(c['googleGeoTargetTypeHeldWarning']()).toBe('');
    c['campaignForm'].patchValue({ includeSearch: true });
    fixture.detectChanges();
    const notice = () => fixture.nativeElement.querySelector('[data-testid="implementation-google-geo-target-type-held"]');

    expect(notice()?.textContent).toContain('Could not confirm');
    expect(c['createBlockedReason']()).toBe('Google Ads: resolve the "Presence or interest" notice.');

    fixture.debugElement.query((el) => el.attributes['data-testid'] === 'implementation-google-geo-target-type-use-presence').triggerEventHandler('onClick');
    fixture.detectChanges();
    expect(notice()).toBeNull();
    expect(c['createBlockedReason']() ?? '').not.toContain('Presence or interest');
  });
});

/**
 * The Display frequency cap (#7531): wiring only. The rules are table rows in
 * `campaign-google-frequency-cap.utils.spec.ts`. It sits beside the location targeting mode because both are
 * capability-flagged Google settings, and this file's test count keeps the per-test budget (#5980).
 */
describe('ImplementationTabComponent google display frequency cap', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;
  const query = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('offers, sends, holds and restores the Display frequency cap (#7531)', () => {
    const c = seedChannel(fixture, { includeDisplay: true });
    // Offered only on an explicit yes.
    expect(c['googleFrequencyCapAvailable']()).toBe(false);
    fixture.componentRef.setInput('googleFrequencyCapEnabled', true);
    fixture.detectChanges();
    expect(query('implementation-google-frequency-cap-section')).not.toBeNull();
    c['onGoogleFrequencyCapChange']({ impressions: 4, timeUnit: 'week' });
    expect(c['googleTargetingPayload']()).toMatchObject({ googleFrequencyCap: { impressions: 4, timeUnit: 'week' } });
    expect(c['googleFrequencyCapHeldWarning']()).toBe('');

    // Turned off while a cap is held: nothing sent, the notice says why and holds Create, and Remove frees it.
    fixture.componentRef.setInput('googleFrequencyCapEnabled', false);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleFrequencyCap');
    expect(query('implementation-google-frequency-cap-held')?.textContent).toContain('not available on this deployment');
    expect(c['createBlockedReason']()).toBe('Google Ads: resolve the frequency cap notice.');
    c['onGoogleFrequencyCapChange'](null);
    expect(c['createBlockedReason']() ?? '').not.toContain('frequency cap');

    // A half-typed cap in a draft comes back with its error and holds Create, rather than turning into none.
    fixture.componentRef.setInput('googleFrequencyCapEnabled', true);
    fixture.componentRef.setInput('draft', { ...GOOGLE_BASE_DRAFT, googleFrequencyCap: { impressions: 0, timeUnit: 'day' } });
    c['applyDraft']();
    // The base draft's channel flags land with it; Display is put back so the cap is offered.
    c['campaignForm'].patchValue({ includeSearch: false, includeDisplay: true });
    expect(c['googleFrequencyCap']()).toEqual({ impressions: 0, timeUnit: 'day' });
    expect(c['googleFrequencyCapError']()).toContain('from 1 to 1,000');
    expect(c['createBlockedReason']()).toBe('Google Ads: fix the frequency cap.');
    c['onGoogleFrequencyCapChange']({ impressions: 5, timeUnit: 'day' });
    expect(c['createBlockedReason']() ?? '').not.toContain('frequency cap');

    // Off Display the cap is held quietly, as optimized targeting is: kept in the draft, not sent, not blocking.
    c['campaignForm'].patchValue({ includeDisplay: false, includeSearch: true });
    expect(c['googleFrequencyCap']()).toEqual({ impressions: 5, timeUnit: 'day' });
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleFrequencyCap');
    expect(c['createBlockedReason']() ?? '').not.toContain('frequency cap');
  });

  // Advanced tracking (#7571): wiring only; the rules are table rows in `campaign-google-tracking.utils.spec.ts`.
  it('offers, sends and holds Advanced tracking (#7571)', () => {
    const c = seedChannel(fixture, { includeSearch: true });
    expect(query('implementation-google-tracking-section')).toBeNull();
    fixture.componentRef.setInput('googleTrackingEnabled', true);
    fixture.detectChanges();
    expect(query('implementation-google-tracking-section')).not.toBeNull();
    c['onGoogleTrackingChange']({ trackingUrlTemplate: '', finalUrlSuffix: 'ref=lfx', customParameters: 'src=kubecon' });
    expect(c['googleTargetingPayload']()).toMatchObject({
      googleTracking: { finalUrlSuffix: 'ref=lfx', urlCustomParameters: [{ key: 'src', value: 'kubecon' }] },
    });

    // Turned off while tracking is typed: nothing sent, the notice holds Create, and Clear frees it.
    fixture.componentRef.setInput('googleTrackingEnabled', false);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleTracking');
    expect(query('implementation-google-tracking-held')?.textContent).toContain('not available on this deployment');
    expect(c['createBlockedReason']()).toBe('Google Ads: resolve the advanced tracking notice.');
    c['onGoogleTrackingChange'](c['emptyGoogleTracking']);
    expect(c['createBlockedReason']() ?? '').not.toContain('advanced tracking');
  });

  // Content exclusions (#7592): wiring only; the rules are table rows in `campaign-google-content-suitability.utils.spec.ts`.
  it('offers, sends and holds content exclusions (#7592)', () => {
    const c = seedChannel(fixture, { includeDisplay: true });
    expect(query('implementation-google-content-suitability-section')).toBeNull();
    fixture.componentRef.setInput('googleContentSuitabilityEnabled', true);
    fixture.detectChanges();
    expect(query('implementation-google-content-suitability-section')).not.toBeNull();
    c['onGoogleExcludedContentLabelsChange'](['TRAGEDY', 'SOCIAL_ISSUES']);
    expect(c['googleTargetingPayload']()).toMatchObject({ googleExcludedContentLabels: ['TRAGEDY', 'SOCIAL_ISSUES'] });

    // Turned off while labels are ticked: nothing sent, the notice holds Create, and Remove frees it.
    fixture.componentRef.setInput('googleContentSuitabilityEnabled', false);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleExcludedContentLabels');
    expect(query('implementation-google-content-suitability-held')?.textContent).toContain('not available on this deployment');
    expect(c['createBlockedReason']()).toBe('Google Ads: resolve the excluded content notice.');
    c['onGoogleExcludedContentLabelsChange']([]);
    expect(c['createBlockedReason']() ?? '').not.toContain('excluded content');
  });
});

/**
 * The Google total budget (#7574): wiring only. The rules are table rows in `campaign-google-total-budget.utils.spec.ts`.
 * Beside the other capability-flagged Google settings, within this file's per-test budget (#5980).
 */
describe('ImplementationTabComponent google total budget', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;
  const query = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('offers, sends, checks the flight for, holds and restores a total budget (#7574)', () => {
    const c = seedChannel(fixture, { includeSearch: true });
    // Offered only on an explicit yes.
    expect(c['googleTotalBudgetAvailable']()).toBe(false);
    fixture.componentRef.setInput('googleTotalBudgetEnabled', true);
    fixture.detectChanges();
    expect(query('implementation-google-lifetime-budget')).not.toBeNull();
    c['campaignForm'].patchValue({ startDate: '2027-01-01', endDate: '2027-01-31' });
    c['onGoogleLifetimeBudgetChange'](true);
    expect(c['googleTargetingPayload']()).toMatchObject({ googleLifetimeBudget: true });
    expect(c['createBlockedReason']() ?? '').not.toContain('total budget');

    // A flight past 90 days cannot carry it: Create waits with the reason under the budget.
    c['campaignForm'].patchValue({ endDate: '2027-06-30' });
    expect(c['googleTotalBudgetError']()).toContain('3 to 90 days');
    expect(c['createBlockedReason']()).toBe('Google Ads: fix the flight for the total budget.');
    c['campaignForm'].patchValue({ endDate: '2027-01-31' });

    // Turned off while a total is chosen: nothing sent, the notice holds Create, and "Use a daily budget" frees it.
    fixture.componentRef.setInput('googleTotalBudgetEnabled', false);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleLifetimeBudget');
    expect(query('implementation-google-lifetime-budget-held')?.textContent).toContain('not available on this deployment');
    expect(c['createBlockedReason']()).toBe('Google Ads: resolve the total budget notice.');
    // Still read as a total while held, until switched back.
    expect(query('implementation-budget')?.closest('div')?.querySelector('label')?.textContent).toContain('Total Budget');
    c['onGoogleLifetimeBudgetChange'](false);
    expect(c['createBlockedReason']() ?? '').not.toContain('total budget');

    // A switch the flight cannot convert clears the amount rather than reading it under the other period.
    c['campaignForm'].patchValue({ budgetUsd: 3000, endDate: '' });
    c['onGoogleLifetimeBudgetChange'](true);
    expect(c['campaignForm'].controls.budgetUsd.value).toBeNull();
    c['onGoogleLifetimeBudgetChange'](false);

    // A draft holding a total brings it back.
    fixture.componentRef.setInput('googleTotalBudgetEnabled', true);
    fixture.componentRef.setInput('draft', { ...GOOGLE_BASE_DRAFT, googleLifetimeBudget: true });
    c['applyDraft']();
    expect(c['googleLifetimeBudget']()).toBe(true);
  });
});

/**
 * The Demand Gen channels (#7591): wiring only. The rules are table rows in
 * `campaign-google-demand-gen-channels.utils.spec.ts`. Beside the frequency cap for the same reason it sits here: both are
 * capability-flagged Google settings, and this file's test count keeps the per-test budget (#5980).
 */
describe('ImplementationTabComponent google demand gen channels', () => {
  let fixture: ComponentFixture<ImplementationTabComponent>;
  const query = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  beforeEach(async () => {
    await configureGoogleTab();
    fixture = TestBed.createComponent(tabComponentUnderTest());
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('offers, sends, holds and restores the Demand Gen channels (#7591)', () => {
    const c = seedChannel(fixture, { includeDemandGen: true });
    // Offered only on an explicit yes.
    expect(c['googleDemandGenChannelsAvailable']()).toBe(false);
    fixture.componentRef.setInput('googleDemandGenChannelsEnabled', true);
    fixture.detectChanges();
    expect(query('implementation-google-demand-gen-channels-section')).not.toBeNull();
    c['onGoogleDemandGenChannelsChange'](['YOUTUBE_SHORTS', 'DISCOVER']);
    expect(c['googleTargetingPayload']()).toMatchObject({ googleDemandGenChannels: ['YOUTUBE_SHORTS', 'DISCOVER'] });

    // In-stream alone beside an image ad that is sent is refused with the rule's reason; an empty image ad is not sent,
    // so it is not refused. (This seed's ad group has no audience, which holds Create first, so the reason is read from
    // the error the block uses.)
    c['onGoogleDemandGenChannelsChange'](['YOUTUBE_IN_STREAM']);
    c['campaignForm'].controls['demandGenCreative'].reset();
    expect(c['googleDemandGenChannelsError']()).toBeNull();
    c['campaignForm'].controls['demandGenCreative'].patchValue({
      headlines: 'Join us',
      descriptions: 'Register today',
      businessName: 'LF',
      callToActionText: 'Go',
    });
    expect(c['googleDemandGenChannelsError']()).toContain('Image ads cannot serve on YouTube in-stream');

    // Turned off while a choice is held: nothing sent, the notice holds Create, and serving on all channels frees it.
    fixture.componentRef.setInput('googleDemandGenChannelsEnabled', false);
    fixture.detectChanges();
    expect(c['googleTargetingPayload']()).not.toHaveProperty('googleDemandGenChannels');
    expect(query('implementation-google-demand-gen-channels-held')?.textContent).toContain('not available on this deployment');
    c['onGoogleDemandGenChannelsChange'](null);
    expect(c['googleDemandGenChannelsHeldWarning']()).toBe('');

    // A draft's list comes back, unknown channels dropped.
    fixture.componentRef.setInput('googleDemandGenChannelsEnabled', true);
    fixture.componentRef.setInput('draft', { ...GOOGLE_BASE_DRAFT, googleDemandGenChannels: ['GMAIL', 'MAPS'] });
    c['applyDraft']();
    expect(c['googleDemandGenChannels']()).toEqual(['GMAIL']);
  });
});
