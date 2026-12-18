// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { CampaignService } from '@services/campaign.service';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CampaignLinkedInBidCurrencyService } from './campaign-linkedin-bid-currency.service';

const readback = (currency: string) => ({ fields: [{ field: 'unit_cost_currency', upstream: currency, comparison: 'unknown' }] });

describe('CampaignLinkedInBidCurrencyService', () => {
  let service: CampaignLinkedInBidCurrencyService;
  let getCampaignSettings: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    getCampaignSettings = vi.fn().mockReturnValue(of(readback('EUR')));
    TestBed.configureTestingModule({ providers: [{ provide: CampaignService, useValue: { getCampaignSettings } }] });
    service = TestBed.inject(CampaignLinkedInBidCurrencyService);
    service.setScope('tlf');
  });

  it('reads a campaign once, so a remounted Optimize tab reuses the answer', () => {
    service.read('tlf', 'b-1', 'c-1');
    service.read('tlf', 'b-1', 'c-1');
    expect(getCampaignSettings).toHaveBeenCalledTimes(1);
    expect(service.currencies()['c-1']).toBe('EUR');
  });

  it('records null, never a default currency, when the read fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getCampaignSettings.mockReturnValue(throwError(() => new Error('upstream')));
    service.read('tlf', 'b-1', 'c-1');
    expect(service.currencies()['c-1']).toBeNull();
  });

  it('forgets everything on a project change and reads again', () => {
    service.read('tlf', 'b-1', 'c-1');
    service.setScope('cncf');
    expect(service.currencies()).toEqual({});
    service.read('cncf', 'b-2', 'c-1');
    expect(getCampaignSettings).toHaveBeenCalledTimes(2);
  });

  it('drops a read that settles after the page left its project', () => {
    const inFlight = new Subject<ReturnType<typeof readback>>();
    getCampaignSettings.mockReturnValue(inFlight);
    service.read('tlf', 'b-1', 'c-1');
    service.setScope('cncf');
    inFlight.next(readback('EUR'));
    expect(service.currencies()).toEqual({});
  });

  it('reads nothing once the campaigns page is released', () => {
    service.releaseScope();
    service.read('tlf', 'b-1', 'c-1');
    expect(getCampaignSettings).not.toHaveBeenCalled();
  });
});
