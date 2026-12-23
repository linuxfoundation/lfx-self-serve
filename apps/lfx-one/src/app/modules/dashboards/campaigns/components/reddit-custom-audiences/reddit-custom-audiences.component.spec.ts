// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DEFAULT_REDDIT_CUSTOM_AUDIENCES, REDDIT_CUSTOM_AUDIENCE_PICKER_REASONS } from '@lfx-one/shared/constants';
import type { RedditCustomAudiencesDraft, RedditCustomAudiencesResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { RedditRetargetingAudienceCreateGuardService } from '@services/reddit-retargeting-audience-create-guard.service';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditCustomAudiencesComponent } from './reddit-custom-audiences.component';

const AUDIENCES: RedditCustomAudiencesResult = {
  accountId: 't2_synthaccount',
  audiences: [{ id: 'aud_registrants', name: 'Past registrants', type: 'CUSTOMER_LIST', status: 'VALID', sizeLower: 12000, sizeUpper: 14100 }],
  truncated: false,
};

// The rules (id shape, overlap, cap) are tested in `campaign-reddit-custom-audiences.utils.spec.ts`; these test the wiring.
describe('RedditCustomAudiencesComponent', () => {
  let fixture: ComponentFixture<RedditCustomAudiencesComponent>;
  let getRedditCustomAudiences: ReturnType<typeof vi.fn<(slug: string) => Observable<RedditCustomAudiencesResult>>>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const audiences = (): RedditCustomAudiencesDraft => fixture.componentInstance.audiences();
  // The protected handler, reached the way the template reaches it.
  const addAudience = (key: string, value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAddAudience'](key, value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  function render(enabled: boolean, held: Partial<RedditCustomAudiencesDraft> = {}): void {
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('enabled', enabled);
    fixture.componentRef.setInput('audiences', { ...DEFAULT_REDDIT_CUSTOM_AUDIENCES, ...held });
    fixture.detectChanges();
  }

  beforeEach(async () => {
    getRedditCustomAudiences = vi.fn(() => of(AUDIENCES));
    await TestBed.configureTestingModule({
      imports: [RedditCustomAudiencesComponent],
      providers: [
        {
          provide: CampaignService,
          useValue: { getRedditCustomAudiences, createRedditRetargetingAudience: () => throwError(() => new HttpErrorResponse({ status: 503 })) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditCustomAudiencesComponent);
  });

  it("lists the ad account's audiences and adds a picked one, refusing it in the other list", () => {
    render(true);

    expect(getRedditCustomAudiences).toHaveBeenCalledWith('tlf');
    addAudience('customAudienceIds', 'aud_registrants');
    expect(audiences().customAudienceIds).toEqual(['aud_registrants']);
    expect(query('reddit-custom-audiences-customAudienceIds-aud_registrants')?.textContent).toContain('Past registrants');

    addAudience('excludedCustomAudienceIds', 'aud_registrants');
    expect(query('reddit-custom-audiences-add-error')?.textContent).toContain('other list');
    expect(audiences().excludedCustomAudienceIds).toEqual([]);
  });

  it('shows nothing and reads nothing without the capability and without picks', () => {
    render(false);

    expect(query('reddit-custom-audiences')).toBeNull();
    expect(getRedditCustomAudiences).not.toHaveBeenCalled();
  });

  it('keeps held picks removable without the capability, offering no box', () => {
    render(false, { excludedCustomAudienceIds: ['aud_old'] });

    expect(query('reddit-custom-audiences-excludedCustomAudienceIds-add')).toBeNull();
    query('reddit-custom-audiences-excludedCustomAudienceIds-remove-aud_old')?.click();
    fixture.detectChanges();
    expect(audiences().excludedCustomAudienceIds).toEqual([]);
  });

  it('offers Create audience only with createEnabled, and selects and lists a created audience', () => {
    render(true);
    expect(query('reddit-retargeting-audience-create-open')).toBeNull();
    fixture.componentRef.setInput('createEnabled', true);
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-open')).not.toBeNull();

    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAudienceCreated']({
      accountId: 't2_synthaccount',
      id: 'ca.2002',
      name: 'Site visitors',
      type: 'PIXEL_RETARGETING',
      status: 'PENDING',
    });
    fixture.detectChanges();

    expect(audiences().customAudienceIds).toEqual(['ca.2002']);
    expect(query('reddit-custom-audiences-customAudienceIds-ca.2002')?.textContent).toContain('Site visitors');
    expect(getRedditCustomAudiences).toHaveBeenCalledTimes(2);

    // Reload audiences reads the list for the reload id it was given: a truncated read without the audience leaves the
    // project's unconfirmed create held as incomplete, and a complete one releases it.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const guard = TestBed.inject(RedditRetargetingAudienceCreateGuardService);
    guard.create('tlf', { name: 'Lost audience', type: 'PIXEL_RETARGETING', lookbackWindowDays: 30, conversionEvents: ['PAGE_VISIT'] }, {});
    const reloadAudiences = (): void => {
      (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onReloadAudiences'](guard.requestReload('tlf'));
      fixture.detectChanges();
    };
    getRedditCustomAudiences.mockReturnValueOnce(of({ ...AUDIENCES, truncated: true }));
    reloadAudiences();
    expect(guard.lockFor('tlf')?.incompleteRead).toBe(true);
    reloadAudiences();
    expect(guard.lockFor('tlf')).toBeNull();
  });

  it('keeps labels across a failed reload, and holds Create audience while the targeted list is full', () => {
    const full = Array.from({ length: 99 }, (_, i) => `aud_${i}`);
    render(true, { customAudienceIds: ['aud_registrants', ...full] });
    fixture.componentRef.setInput('createEnabled', true);
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-full')?.textContent).toContain('already hold 100');

    getRedditCustomAudiences.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAudienceCreated']({
      accountId: 't2_synthaccount',
      id: 'ca.2002',
      name: 'Site visitors',
      type: 'PIXEL_RETARGETING',
      status: 'PENDING',
    });
    fixture.detectChanges();

    expect(getRedditCustomAudiences).toHaveBeenCalledTimes(2);
    expect(query('reddit-custom-audiences-customAudienceIds-aud_registrants')?.textContent).toContain('Past registrants');
    expect(query('reddit-custom-audiences-add-error')?.textContent).toContain('Site visitors (ca.2002)');
    expect(audiences().customAudienceIds).not.toContain('ca.2002');

    // Another project's read that fails keeps none of the previous project's names.
    fixture.componentRef.setInput('projectSlug', 'cncf');
    fixture.detectChanges();
    expect(query('reddit-custom-audiences-customAudienceIds-aud_registrants')?.textContent?.trim()).toBe('aud_registrants');
  });

  it('keeps the typed boxes when the list cannot be read', () => {
    getRedditCustomAudiences.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(true);

    expect(query('reddit-custom-audiences-picker-unavailable')?.textContent).toContain(REDDIT_CUSTOM_AUDIENCE_PICKER_REASONS.failed);
    addAudience('excludedCustomAudienceIds', 'aud_typed');
    expect(audiences().excludedCustomAudienceIds).toEqual(['aud_typed']);
  });
});
