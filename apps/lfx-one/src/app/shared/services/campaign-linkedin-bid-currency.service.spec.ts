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

  it('records nothing for a failed read, so a later visit asks again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    getCampaignSettings.mockReturnValueOnce(throwError(() => new Error('throttled')));
    service.read('tlf', 'b-1', 'c-1');
    expect(service.currencies()).toEqual({});
    service.read('tlf', 'b-1', 'c-1');
    expect(getCampaignSettings).toHaveBeenCalledTimes(2);
    expect(service.currencies()['c-1']).toBe('EUR');
  });

  it('records null when the readback names no currency', () => {
    getCampaignSettings.mockReturnValue(of({ fields: [] }));
    service.read('tlf', 'b-1', 'c-1');
    expect(service.currencies()['c-1']).toBeNull();
  });

  it("refuses a read for a project that is no longer the page's", () => {
    service.read('cncf', 'b-1', 'c-1');
    expect(getCampaignSettings).not.toHaveBeenCalled();
  });

  it('keeps at most three reads in flight and sends the rest as they settle', () => {
    const replies = Array.from({ length: 5 }, () => new Subject<ReturnType<typeof readback>>());
    replies.forEach((reply) => getCampaignSettings.mockReturnValueOnce(reply));
    for (const id of ['c-1', 'c-2', 'c-3', 'c-4', 'c-5']) {
      service.read('tlf', 'b-1', id);
    }
    expect(getCampaignSettings).toHaveBeenCalledTimes(3);
    replies[0].next(readback('EUR'));
    expect(getCampaignSettings).toHaveBeenCalledTimes(4);
    expect(service.currencies()['c-1']).toBe('EUR');
  });

  it('drops queued reads for a brief no longer shown, keeps the running ones, and asks again on return', () => {
    const replies = Array.from({ length: 3 }, () => new Subject<ReturnType<typeof readback>>());
    replies.forEach((reply) => getCampaignSettings.mockReturnValueOnce(reply));
    for (const id of ['c-1', 'c-2', 'c-3', 'c-4', 'c-5']) {
      service.read('tlf', 'b-1', id);
    }
    service.setVisibleBrief('b-2');
    service.read('tlf', 'b-2', 'c-9');
    replies[0].next(readback('EUR'));

    // c-4 and c-5 never started; the freed slot goes to the brief now shown.
    expect(getCampaignSettings.mock.calls.map((call) => call[2])).toEqual(['c-1', 'c-2', 'c-3', 'c-9']);
    expect(service.currencies()['c-1']).toBe('EUR');

    service.setVisibleBrief('b-1');
    service.read('tlf', 'b-1', 'c-4');
    expect(getCampaignSettings.mock.calls.map((call) => call[2])).toContain('c-4');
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

  it('cancels the reads in flight on a project change, so the next project can read at once', () => {
    const stuck = Array.from({ length: 3 }, () => new Subject<ReturnType<typeof readback>>());
    stuck.forEach((reply) => getCampaignSettings.mockReturnValueOnce(reply));
    for (const id of ['c-1', 'c-2', 'c-3']) {
      service.read('tlf', 'b-1', id);
    }
    service.setScope('cncf');
    expect(stuck.every((reply) => !reply.observed)).toBe(true);
    service.read('cncf', 'b-2', 'c-9');
    expect(getCampaignSettings).toHaveBeenLastCalledWith('cncf', 'b-2', 'c-9');
    expect(service.currencies()['c-9']).toBe('EUR');
  });

  it('reads nothing once the campaigns page is released', () => {
    service.releaseScope();
    service.read('tlf', 'b-1', 'c-1');
    expect(getCampaignSettings).not.toHaveBeenCalled();
  });
});
