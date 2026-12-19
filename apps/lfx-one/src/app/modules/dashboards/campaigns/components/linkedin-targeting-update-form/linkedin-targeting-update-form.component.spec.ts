// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { LINKEDIN_TARGETING_READ_FAILURE_FALLBACK, LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON } from '@lfx-one/shared/constants';
import type { CampaignServiceLinkedInTargetingRead, LinkedInTargetingUpdateSubmission } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { LinkedInTargetingUpdateFormComponent } from './linkedin-targeting-update-form.component';

// Wiring only: what a read opens on and why Save is held are table-tested in campaign-linkedin-targeting-update.utils.spec.ts,
// and the editor's own wiring in its spec.
const US = 'urn:li:geo:103644278';
const READ: CampaignServiceLinkedInTargetingRead = {
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  version: 3,
  etag: '"3"',
  geo_targets: [US],
  location_facet: 'locations',
  targeting: { include: [{ skills: ['urn:li:skill:17'] }] },
  employer_exclusions: ['urn:li:organization:208777'],
  editable: true,
};

describe('LinkedInTargetingUpdateFormComponent', () => {
  let fixture: ComponentFixture<LinkedInTargetingUpdateFormComponent>;
  let submitted: Mock;
  let getLinkedInAudiences: Mock;
  let getCampaignTargeting: Mock;

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const button = (testId: string): HTMLButtonElement | null => (q(testId)?.querySelector('button') as HTMLButtonElement | null) ?? null;
  const save = (): void => {
    button('optimization-campaign-li-targeting-submit-c-1')!.click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    getLinkedInAudiences = vi.fn(() => of({ accountId: '1', audiences: [] }));
    getCampaignTargeting = vi.fn(() => of(READ));
    await TestBed.configureTestingModule({
      imports: [LinkedInTargetingUpdateFormComponent],
      providers: [
        provideNoopAnimations(),
        { provide: CampaignService, useValue: { getLinkedInAudiences, getCampaignTargeting, searchLinkedInGeoTargets: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LinkedInTargetingUpdateFormComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    fixture.componentRef.setInput('rowEtag', '"3"');
    submitted = vi.fn();
    fixture.componentInstance.submitTargeting.subscribe((submission: LinkedInTargetingUpdateSubmission) => submitted(submission));
  });

  it('opens on the live targeting, shows the staff exclusions read-only, and saves it with the read ETag', () => {
    fixture.detectChanges();

    expect(getCampaignTargeting).toHaveBeenCalledWith('tlf', 'b-1', 'c-1');
    expect(q('linkedin-targeting-editor')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('United States');
    expect(q('optimization-campaign-li-targeting-staff-exclusions-c-1')!.textContent).toContain('Company #208777');
    save();

    expect(submitted).toHaveBeenCalledWith({
      change: {
        draft: { clauses: [{ skills: [{ urn: 'urn:li:skill:17', name: 'Skill #17' }] }], exclude: {}, segmentsAccountId: null },
        geoTargets: [{ urn: US, label: 'United States' }],
      },
      etag: '"3"',
    });
  });

  it("says why a read that can't be sent back is held, shows it as text, and locks Save", () => {
    getCampaignTargeting.mockReturnValue(of({ ...READ, editable: false, not_editable_reason: 'LinkedIn targeting updates are disabled on this deployment' }));
    fixture.detectChanges();

    expect(q('optimization-campaign-li-targeting-not-editable-c-1')!.textContent).toContain('LinkedIn targeting updates are disabled on this deployment.');
    // As text, not an inert editor, so screen readers keep it.
    expect(q('optimization-campaign-li-targeting-read-only-c-1')!.textContent).toContain('Skills: Skill #17');
    expect(q('optimization-campaign-li-targeting-read-only-c-1')!.textContent).toContain('United States');
    expect(q('linkedin-targeting-editor')).toBeNull();
    expect(button('optimization-campaign-li-targeting-submit-c-1')!.disabled).toBe(true);
    save();
    expect(submitted).not.toHaveBeenCalled();
  });

  it('shows a failed read with a retry and no editor or Save, then opens once the retry loads', () => {
    getCampaignTargeting.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503, error: { error: 'x', code: 'SERVICE_UNAVAILABLE' } })));
    fixture.detectChanges();

    expect(q('optimization-campaign-li-targeting-read-failed-c-1')!.textContent).toContain(LINKEDIN_TARGETING_READ_FAILURE_FALLBACK);
    expect(q('linkedin-targeting-editor')).toBeNull();
    expect(q('optimization-campaign-li-targeting-submit-c-1')).toBeNull();

    button('optimization-campaign-li-targeting-read-retry-c-1')!.click();
    fixture.detectChanges();

    expect(getCampaignTargeting).toHaveBeenCalledTimes(2);
    expect(q('linkedin-targeting-editor')).not.toBeNull();
  });

  it('ignores an older read that answers after a newer one', () => {
    const older = new Subject<CampaignServiceLinkedInTargetingRead>();
    getCampaignTargeting.mockReturnValueOnce(older);
    fixture.detectChanges();
    (fixture.componentInstance as unknown as { loadLiveTargeting(): void }).loadLiveTargeting();
    fixture.detectChanges();

    older.next({ ...READ, editable: false });
    fixture.detectChanges();

    expect(q('optimization-campaign-li-targeting-not-editable-c-1')).toBeNull();
    expect(q('linkedin-targeting-editor')).not.toBeNull();
  });

  it('holds Save once a write on the row passes the read the panel opened on', () => {
    fixture.detectChanges();
    expect(q('optimization-campaign-li-targeting-blocked-c-1')).toBeNull();

    fixture.componentRef.setInput('rowEtag', '"4"');
    fixture.detectChanges();

    expect(q('optimization-campaign-li-targeting-blocked-c-1')!.textContent!.trim()).toBe(LINKEDIN_TARGETING_UPDATE_BLOCKED_PREFILL_STALE_REASON);
    save();
    expect(submitted).not.toHaveBeenCalled();
  });

  it("gives the editor this row's ids, reads no ad segments, and locks the fields while a save is in flight", () => {
    fixture.detectChanges();

    expect(q('linkedin-targeting-update-c-1-clause-0-facets')).not.toBeNull();
    expect(getLinkedInAudiences).not.toHaveBeenCalled();
    expect(q('optimization-campaign-li-targeting-fields-c-1')!.hasAttribute('inert')).toBe(false);

    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();

    expect(q('optimization-campaign-li-targeting-fields-c-1')!.hasAttribute('inert')).toBe(true);
  });
});
