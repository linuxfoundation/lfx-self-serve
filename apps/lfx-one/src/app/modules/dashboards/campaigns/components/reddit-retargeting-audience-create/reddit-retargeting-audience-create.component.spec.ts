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

  it('offers only Reload audiences after an unconfirmed or abandoned create, across a remount, until its own reload succeeds', () => {
    create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503, error: { message: 'may exist' } })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const guard = TestBed.inject(RedditRetargetingAudienceCreateGuardService);
    const reload = vi.fn();
    const mount = (): void => {
      fixture = TestBed.createComponent(RedditRetargetingAudienceCreateComponent);
      fixture.componentRef.setInput('projectSlug', 'tlf');
      fixture.componentInstance.reloadRequested.subscribe(reload);
      fixture.detectChanges();
    };
    const sendCreate = (): void => {
      call('onOpen');
      call('onNameChange', 'Site visitors');
      call('onCreate');
    };
    const reloadAndRead = (): number => {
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
    guard.readSucceeded('tlf', reloadAndRead());
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-open')).not.toBeNull();

    // A create still pending when the form goes (a tab switch) is held: the remounted form offers only Reload audiences.
    create.mockReturnValue(new Subject<RedditRetargetingAudienceResult>());
    sendCreate();
    fixture.destroy();
    mount();
    expect(query('reddit-retargeting-audience-create-open')).toBeNull();
    expect(query('reddit-retargeting-audience-create-unconfirmed')).not.toBeNull();
    call('onCreate');
    expect(create).toHaveBeenCalledTimes(2);

    // Only the read serving this project's requested reload lets it go: not a first read, another project or an older reload.
    const older = reloadAndRead();
    const requested = reloadAndRead();
    guard.readSucceeded('tlf', 0);
    guard.readSucceeded('cncf', requested);
    guard.readSucceeded('tlf', older);
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create-reload')).not.toBeNull();
    expect(query('reddit-retargeting-audience-create-submit')).toBeNull();

    guard.readSucceeded('tlf', requested);
    fixture.detectChanges();
    expect(query('reddit-retargeting-audience-create')).toBeNull();
    expect(query('reddit-retargeting-audience-create-open')).not.toBeNull();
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
