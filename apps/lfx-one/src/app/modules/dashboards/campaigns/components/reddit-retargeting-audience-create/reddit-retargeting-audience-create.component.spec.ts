// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED } from '@lfx-one/shared/constants';
import type { RedditRetargetingAudienceCreateRequest, RedditRetargetingAudienceResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditRetargetingAudienceCreateComponent } from './reddit-retargeting-audience-create.component';

const CREATED: RedditRetargetingAudienceResult = {
  accountId: 't2_synthaccount',
  id: 'ca.1001',
  name: 'Site visitors',
  type: 'PIXEL_RETARGETING',
  status: 'PENDING',
};

// The rules (name, type, lookback, lists) and the failure reading are table rows in
// `campaign-reddit-retargeting-audience.utils.spec.ts`; these test the wiring: form -> request -> outputs.
describe('RedditRetargetingAudienceCreateComponent', () => {
  let fixture: ComponentFixture<RedditRetargetingAudienceCreateComponent>;
  let create: ReturnType<typeof vi.fn<(slug: string, request: RedditRetargetingAudienceCreateRequest) => Observable<RedditRetargetingAudienceResult>>>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const call = (name: string, ...args: unknown[]): void => {
    (fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>)[name](...args);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    create = vi.fn(() => of(CREATED));
    await TestBed.configureTestingModule({
      imports: [RedditRetargetingAudienceCreateComponent],
      providers: [{ provide: CampaignService, useValue: { createRedditRetargetingAudience: create } }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditRetargetingAudienceCreateComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.detectChanges();
  });

  it('sends the checked form once and emits the created audience, holding a form that fails a rule', () => {
    const created = vi.fn();
    fixture.componentInstance.created.subscribe(created);
    query('reddit-retargeting-audience-create-open')?.click();
    fixture.detectChanges();

    call('onCreate');
    expect(query('reddit-retargeting-audience-create-refusal')?.textContent).toContain('audience name');
    expect(create).not.toHaveBeenCalled();

    call('onNameChange', '  Site visitors ');
    call('onConversionEventChange', 'SIGN_UP', true);
    call('onCreate');

    expect(create).toHaveBeenCalledWith('tlf', {
      name: 'Site visitors',
      type: 'PIXEL_RETARGETING',
      lookbackWindowDays: 30,
      conversionEvents: ['PAGE_VISIT', 'SIGN_UP'],
    });
    expect(created).toHaveBeenCalledWith(CREATED);
    expect(query('reddit-retargeting-audience-create')).toBeNull();
  });

  it('offers only Reload audiences after an unconfirmed create, never sending it again', () => {
    create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503, error: { message: 'may exist' } })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = vi.fn();
    fixture.componentInstance.reloadRequested.subscribe(reload);
    call('onOpen');
    call('onNameChange', 'Site visitors');
    call('onCreate');

    expect(query('reddit-retargeting-audience-create-unconfirmed')?.textContent).toContain(REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED);
    expect(query('reddit-retargeting-audience-create-submit')).toBeNull();
    call('onCreate');
    expect(create).toHaveBeenCalledTimes(1);

    query('reddit-retargeting-audience-create-reload')?.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
