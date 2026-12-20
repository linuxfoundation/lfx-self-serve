// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED } from '@lfx-one/shared/constants';
import type { RedditRetargetingAudienceCreateRequest, RedditRetargetingAudienceResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { RedditRetargetingAudienceCreateGuardService } from '@services/reddit-retargeting-audience-create-guard.service';
import { Observable, of, Subject, throwError } from 'rxjs';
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

  it('offers only Reload audiences after an unconfirmed or abandoned create, across a remount, until a later reload reads it', () => {
    const unavailable = (): HttpErrorResponse => new HttpErrorResponse({ status: 503, error: { message: 'may exist' } });
    create.mockReturnValue(throwError(unavailable));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const guard = TestBed.inject(RedditRetargetingAudienceCreateGuardService);
    const reload = vi.fn();
    const complete = (id: number): void => guard.readSucceeded('tlf', { reload: id, truncated: false, audiences: [] });
    const sendCreate = (): void => {
      call('onOpen');
      call('onNameChange', 'Site visitors');
      call('onCreate');
    };
    const createdAudience = vi.fn();
    const remount = (): void => {
      fixture.destroy();
      fixture = TestBed.createComponent(RedditRetargetingAudienceCreateComponent);
      fixture.componentRef.setInput('projectSlug', 'tlf');
      fixture.componentInstance.reloadRequested.subscribe(reload);
      fixture.componentInstance.created.subscribe(createdAudience);
      fixture.detectChanges();
    };
    const reloadAudiences = (): number => {
      query('reddit-retargeting-audience-create-reload')?.click();
      fixture.detectChanges();
      return reload.mock.calls.at(-1)?.[0] as number;
    };
    fixture.componentInstance.reloadRequested.subscribe(reload);

    // A 503: Reddit may have made it, so the form offers only Reload audiences and never sends it again.
    sendCreate();
    expect(query('reddit-retargeting-audience-create-unconfirmed')?.textContent).toContain(REDDIT_RETARGETING_AUDIENCE_CREATE_UNCONFIRMED);
    expect(query('reddit-retargeting-audience-create-submit')).toBeNull();
    call('onCreate');
    expect(create).toHaveBeenCalledTimes(1);
    complete(reloadAudiences());
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-open')).not.toBeNull();

    // The guard owns the create, so a remount mid-flight keeps it pending: Reload is offered, but cannot release it.
    const pending = new Subject<RedditRetargetingAudienceResult>();
    create.mockReturnValue(pending);
    sendCreate();
    remount();
    expect(query('reddit-retargeting-audience-create-pending')).not.toBeNull();
    call('onCreate');
    expect(create).toHaveBeenCalledTimes(2);
    const early = reloadAudiences();
    complete(early);
    pending.error(unavailable());
    complete(early);
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-unconfirmed')).not.toBeNull();

    // A reload after it settled whose list is cut short cannot prove it absent: check Reddit Ads, then allow creating again.
    guard.readSucceeded('tlf', { reload: reloadAudiences(), truncated: true, audiences: [{ id: 'aud_other', name: 'Other' }] });
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-incomplete')?.textContent).toContain('Check Reddit Ads for an audience with that name');
    expect(query('reddit-retargeting-audience-create-submit')).toBeNull();
    query('reddit-retargeting-audience-create-acknowledge')?.click();
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-open')).not.toBeNull();
    expect(create).toHaveBeenCalledTimes(2);

    // A create that succeeds after its form went is shown once by the next form for the project (maybe another brief's):
    // not selected there, but named with its id, the list read again, and nothing sent again.
    const lateSuccess = new Subject<RedditRetargetingAudienceResult>();
    create.mockReturnValue(lateSuccess);
    sendCreate();
    fixture.destroy();
    lateSuccess.next(CREATED);
    const reloadsBefore = reload.mock.calls.length;
    remount();
    expect(createdAudience).not.toHaveBeenCalled();
    expect(query('reddit-retargeting-audience-create-created')?.textContent).toContain(
      'Audience Site visitors (ca.1001) was created. Add it from the list if this brief should target it.'
    );
    expect(reload.mock.calls.length).toBe(reloadsBefore + 1);
    expect(create).toHaveBeenCalledTimes(3);

    // A definite refusal that lands while no form is mounted reopens the next form with its message.
    const lateRefusal = new Subject<RedditRetargetingAudienceResult>();
    create.mockReturnValue(lateRefusal);
    sendCreate();
    fixture.destroy();
    lateRefusal.error(new HttpErrorResponse({ status: 400, error: { error: 'Reddit refused the pixel', code: 'VALIDATION_ERROR' } }));
    remount();
    expect(query('reddit-retargeting-audience-create-failed')).not.toBeNull();
    expect(query('reddit-retargeting-audience-create-submit')).not.toBeNull();
    expect(createdAudience).not.toHaveBeenCalled();

    // Another project closes the form and carries nothing it showed.
    fixture.componentRef.setInput('projectSlug', 'cncf');
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create')).toBeNull();
    expect(query('reddit-retargeting-audience-create-failed')).toBeNull();

    // A refusal kept for a project while the form shows another is shown on returning to it, not wiped by the switch.
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.detectChanges();
    const refusedWhileAway = new Subject<RedditRetargetingAudienceResult>();
    create.mockReturnValue(refusedWhileAway);
    sendCreate();
    fixture.componentRef.setInput('projectSlug', 'cncf');
    fixture.detectChanges();
    refusedWhileAway.error(new HttpErrorResponse({ status: 400, error: { error: 'Reddit refused the pixel', code: 'VALIDATION_ERROR' } }));
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-failed')).toBeNull();
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-failed')).not.toBeNull();
  });

  it('holds Create audience with the reason while the targeted list is full', () => {
    fixture.componentRef.setInput('capacityRefusal', 'The targeted audiences already hold 100.');
    fixture.detectChanges();

    expect(query('reddit-retargeting-audience-create-open')?.querySelector('button')?.disabled).toBe(true);
    expect(query('reddit-retargeting-audience-create-full')?.textContent).toContain('already hold 100');
    call('onOpen');
    call('onNameChange', 'Site visitors');
    call('onCreate');
    expect(create).not.toHaveBeenCalled();
  });
});
