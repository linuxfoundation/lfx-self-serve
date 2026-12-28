// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ORG_COMPANY_CODE_COPY_FAILED_MESSAGE, ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE } from '@lfx-one/shared/constants';
import { EventsService } from '@services/events.service';
import { FeatureFlagService } from '@services/feature-flag.service';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OrgEventsCodesService } from './org-events-codes.service';

import type { OrgCompanyCodeRow, OrgEvent } from '@lfx-one/shared/interfaces';

const CODE: OrgCompanyCodeRow = {
  uid: 'c1',
  eventUid: 'event-one',
  eventName: 'Open Source Summit',
  eventSlug: 'oss',
  method: 'percent',
  value: 100,
  currency: '',
  capacity: 10,
  used: 3,
  expiresOn: '2999-03-01',
  active: true,
  codeHint: 'AB12',
  sharedCount: 0,
  startDate: '2999-03-01',
};
const EVENT = { eventId: 'event-one', eventName: 'Open Source Summit' } as OrgEvent;

describe('OrgEventsCodesService', () => {
  afterEach(() => vi.restoreAllMocks());

  async function connect({ codes = [CODE], canShare = true, list$, summary$, reveal$, history$ }: Record<string, any> = {}) {
    const events = {
      getOrgCompanyCodes: vi.fn(() => list$ ?? of({ codes, canShare, domains: ['acme.example'] })),
      getOrgEventShareSummary: vi.fn(() => summary$ ?? of({ sharingAvailable: true, events: [] })),
      getOrgCompanyCode: vi.fn(() => reveal$ ?? of({ code: 'DEMO-CODE' })),
      getOrgCompanyCodeShares: vi.fn(() => history$ ?? of({ shares: [] })),
      getOrgEvents: vi.fn(() => of({ data: [], total: 0 })),
    };
    TestBed.configureTestingModule({
      providers: [
        OrgEventsCodesService,
        { provide: EventsService, useValue: events },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(true) } },
      ],
    });
    const service = TestBed.inject(OrgEventsCodesService);
    const orgUid = signal<string | null>('acc-1');
    service.connect(orgUid);
    TestBed.tick();
    const cell = () => service.cells().get('event-one');
    return { service, events, orgUid, cell };
  }

  const clipboard = (writeText: unknown) => Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

  it('shows and hides a code an admin asks for', async () => {
    const { service, cell } = await connect();

    await service.act(EVENT, 'show');
    expect(cell()?.revealed).toBe('DEMO-CODE');
    await service.act(EVENT, 'show');
    expect(cell()?.revealed).toBeUndefined();
  });

  it('shows a Viewer only the hint, and never reads the code', async () => {
    const { service, events, cell } = await connect({ canShare: false });

    service.prepare(EVENT);
    await service.act(EVENT, 'show');

    expect(cell()?.revealed).toBe('•••• AB12');
    expect(cell()?.actions).toEqual(['show']);
    expect(events.getOrgCompanyCode).not.toHaveBeenCalled();
  });

  it('copies the code, and the register link carrying it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    clipboard(writeText);
    const { service, cell } = await connect();

    await service.act(EVENT, 'copy-code');
    await service.act(EVENT, 'copy-link');

    expect(writeText.mock.calls.map((call) => call[0])).toEqual(['DEMO-CODE', `${window.location.origin}/events/oss/register?code=DEMO-CODE`]);
    expect(cell()?.notice).toBe('Copied.');
  });

  it('offers the value by hand when the clipboard refuses', async () => {
    clipboard(vi.fn().mockRejectedValue(new Error('denied')));
    const { service, cell } = await connect();

    await service.act(EVENT, 'copy-code');

    expect(cell()).toMatchObject({ error: ORG_COMPANY_CODE_COPY_FAILED_MESSAGE, manualValue: 'DEMO-CODE' });
  });

  it('registers a colleague on the register page', async () => {
    const { service } = await connect();
    const navigate = vi.spyOn(service as any, 'navigate').mockImplementation(() => undefined);

    await service.act(EVENT, 'register');

    expect(navigate).toHaveBeenCalledWith(`${window.location.origin}/events/oss/register?for=other&code=DEMO-CODE`);
  });

  it('says when the code cannot be read', async () => {
    const { service, cell } = await connect({ reveal$: throwError(() => new HttpErrorResponse({ status: 403 })) });

    await service.act(EVENT, 'show');

    expect(cell()?.error).toBe(ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE);
  });

  it.each([
    [403, false],
    [404, false],
    [503, true],
  ])('treats a %i on the list as a refusal or an outage', async (status, failed) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { service } = await connect({ list$: throwError(() => new HttpErrorResponse({ status })) });

    expect(service.loadFailed()).toBe(failed);
    expect(service.codesFor(false)).toEqual([]);
  });

  it('reports a share count outage instead of reading it as unreleased', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { service } = await connect({ summary$: throwError(() => new HttpErrorResponse({ status: 503 })) });

    expect(service.loadFailed()).toBe(true);
    expect(log).toHaveBeenCalled();
  });

  it('claims no uses left while the history of a shared code cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { cell } = await connect({ codes: [{ ...CODE, sharedCount: 2 }], history$: throwError(() => new HttpErrorResponse({ status: 503 })) });

    expect(cell()?.chip?.label).toBe('Free');
  });

  it('reads no history for a code that is over or was never shared', async () => {
    const { events } = await connect({ codes: [CODE, { ...CODE, uid: 'c2', eventUid: 'event-two', active: false, sharedCount: 3 }] });

    expect(events.getOrgCompanyCodeShares).not.toHaveBeenCalled();
  });

  it('leaves a coded event older than the range out of the drawn rows', async () => {
    const { service } = await connect({ codes: [{ ...CODE, startDate: '2020-01-01', expiresOn: '2020-01-02' }] });

    expect(service.unlistedRows(true, '', [], '365d')).toEqual([]);
    expect(service.unlistedRows(true, '', [], 'all').map((row) => row.eventId)).toEqual(['event-one']);
  });

  it('drops a code read for a company already left', async () => {
    const { service, orgUid, cell } = await connect();
    const pending = service.act(EVENT, 'show');
    orgUid.set(null);
    TestBed.tick();
    await pending;

    expect(cell()).toBeUndefined();
  });

  it('forgets a share count outage when the company is left', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { service, orgUid } = await connect({ summary$: throwError(() => new HttpErrorResponse({ status: 503 })) });

    orgUid.set(null);
    TestBed.tick();

    expect(service.loadFailed()).toBe(false);
  });

  it('drops the share counts of a read a retry has replaced', async () => {
    const first = new Subject<unknown>();
    const { service, events } = await connect({ summary$: first });
    events.getOrgEventShareSummary.mockReturnValue(of({ sharingAvailable: true, events: [{ eventUid: 'event-two', sharedCount: 2 }] }));

    service.reload();
    TestBed.tick();
    first.next({ sharingAvailable: true, events: [] });

    expect(service.eventSharedCounts().get('event-two')).toBe(2);
  });

  it('places a code on the tab the events list has it on, whatever its dates say', async () => {
    const { service, events } = await connect({ codes: [{ ...CODE, startDate: undefined, expiresOn: '2020-01-01' }] });
    events.getOrgEvents.mockImplementation(((_uid: string, params: { isPast: boolean }) =>
      of({ data: params.isPast ? [] : [{ eventId: 'event-one' }], total: 1 })) as never);

    service.reload();
    TestBed.tick();

    expect(service.codesFor(false).map((code) => code.uid)).toEqual(['c1']);
    expect(service.codesFor(true)).toEqual([]);
  });
});
