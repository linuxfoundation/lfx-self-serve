// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { LinkedInTargetingUpdateChange } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { LinkedInTargetingUpdateFormComponent } from './linkedin-targeting-update-form.component';

// Wiring only: the rules (what a change may send, why it is refused) are table-tested in
// campaign-linkedin-targeting-update.utils.spec.ts, and the editor's own wiring in its spec.
const VALID: LinkedInTargetingUpdateChange = {
  draft: { clauses: [{ skills: [{ urn: 'urn:li:skill:17', name: 'Kubernetes' }] }], exclude: {}, segmentsAccountId: null },
  geoTargets: [{ urn: 'urn:li:geo:103644278', label: 'United States' }],
};

describe('LinkedInTargetingUpdateFormComponent', () => {
  let fixture: ComponentFixture<LinkedInTargetingUpdateFormComponent>;
  let submitted: Mock;
  let getLinkedInAudiences: Mock;

  const q = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const save = (): void => {
    (q('optimization-campaign-li-targeting-submit-c-1')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    getLinkedInAudiences = vi.fn(() => of({ accountId: '1', audiences: [] }));
    await TestBed.configureTestingModule({
      imports: [LinkedInTargetingUpdateFormComponent],
      providers: [provideNoopAnimations(), { provide: CampaignService, useValue: { getLinkedInAudiences, searchLinkedInGeoTargets: vi.fn() } }],
    }).compileComponents();
    fixture = TestBed.createComponent(LinkedInTargetingUpdateFormComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('campaignName', 'KubeCon EU');
    submitted = vi.fn();
    fixture.componentInstance.submitTargeting.subscribe((change: LinkedInTargetingUpdateChange) => submitted(change));
  });

  it('starts from the confirmed targeting, shows its locations in the create-time editor, and emits it on Save', () => {
    fixture.componentRef.setInput('initial', VALID);
    fixture.detectChanges();

    expect(q('linkedin-targeting-editor')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('United States');
    save();

    expect(submitted).toHaveBeenCalledWith(VALID);
  });

  it('says why an empty panel cannot be saved and emits nothing', () => {
    fixture.detectChanges();
    save();

    expect(submitted).not.toHaveBeenCalled();
    expect(q('optimization-campaign-li-targeting-refusal-c-1')!.textContent).toContain('Add at least one included targeting clause.');
  });

  it("gives the editor this row's ids, reads no ad segments, and locks the fields while a save is in flight", () => {
    fixture.componentRef.setInput('initial', VALID);
    fixture.detectChanges();

    expect(q('linkedin-targeting-update-c-1-clause-0-facets')).not.toBeNull();
    expect(getLinkedInAudiences).not.toHaveBeenCalled();
    expect(q('optimization-campaign-li-targeting-fields-c-1')!.hasAttribute('inert')).toBe(false);

    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();

    expect(q('optimization-campaign-li-targeting-fields-c-1')!.hasAttribute('inert')).toBe(true);
  });
});
