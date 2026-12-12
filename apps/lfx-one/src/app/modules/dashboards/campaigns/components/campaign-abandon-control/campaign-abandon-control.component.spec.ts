// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignAbandonControlComponent } from './campaign-abandon-control.component';

// Wiring only (#5980 rule 2): which rows qualify and what each refusal says are tested in campaign-abandon.utils.spec.ts.
describe('CampaignAbandonControlComponent (#7148)', () => {
  let fixture: ComponentFixture<CampaignAbandonControlComponent>;
  let abandonCampaign: ReturnType<typeof vi.fn>;
  let abandoned: ReturnType<typeof vi.fn<(id: string) => void>>;

  beforeEach(async () => {
    abandonCampaign = vi.fn(() => of(undefined));
    await TestBed.configureTestingModule({
      imports: [CampaignAbandonControlComponent],
      providers: [{ provide: CampaignService, useValue: { abandonCampaign } }],
    }).compileComponents();
    fixture = TestBed.createComponent(CampaignAbandonControlComponent);
    fixture.componentRef.setInput('projectSlug', 'cncf');
    fixture.componentRef.setInput('briefId', 'b-1');
    fixture.componentRef.setInput('campaignId', 'c-1');
    fixture.componentRef.setInput('etag', '"4"');
    fixture.componentRef.setInput('platformLabel', 'Google Ads');
    abandoned = vi.fn<(id: string) => void>();
    fixture.componentInstance.abandoned.subscribe((id) => abandoned(id));
    fixture.detectChanges();
  });

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const click = (testId: string): void => {
    el(testId)?.click();
    fixture.detectChanges();
  };

  it('sends nothing until confirmed, then sends the row ids and etag and tells the parent', () => {
    click('implementation-abandon-ask-c-1');
    expect(abandonCampaign).not.toHaveBeenCalled();
    expect(el('implementation-abandon-confirm-text-c-1')?.textContent).toContain('The campaign on Google Ads is not changed');

    click('implementation-abandon-confirm-c-1');

    expect(abandonCampaign).toHaveBeenCalledWith('cncf', 'b-1', 'c-1', '"4"');
    expect(abandoned).toHaveBeenCalledWith('c-1');
  });

  it('shows the refusal on the row and does not tell the parent', () => {
    abandonCampaign.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'the create for this campaign is still running', code: 'CONFLICT' } }))
    );
    click('implementation-abandon-ask-c-1');
    click('implementation-abandon-confirm-c-1');

    expect(el('implementation-abandon-error-c-1')?.textContent?.trim()).toBe('the create for this campaign is still running');
    expect(abandoned).not.toHaveBeenCalled();
  });
});
