// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { PublicEvent, PublicEventViewer } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PublicEventViewerService } from './public-event-viewer.service';

const event: PublicEvent = { slug: 'test-summit', name: 'Test Summit', price_from: 200, currency: 'USD' };
const registered = { kind: 'registered', eventName: 'Test Summit', confirmationNumber: 'C1', ticketName: 'In person', canCancel: true, registerOthers: true };
const codes = {
  codes: [
    {
      eventUid: 'e1',
      eventName: 'Test Summit',
      companyName: 'Example Co',
      discount: { method: 'percent', value: 100 },
      expiresOn: '2027-01-31',
      registerPath: '/events/test-summit/register?code=HELD',
    },
  ],
};
const pass = { passUrls: { apple: '/api/apple', google: null } };
const off = { status: 404, statusText: 'Not Found' };

describe('PublicEventViewerService', () => {
  let http: HttpTestingController;
  let viewer: PublicEventViewer | undefined;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    viewer = undefined;
  });

  const load = (value: PublicEvent = event) =>
    TestBed.inject(PublicEventViewerService)
      .load(value)
      .subscribe((next) => (viewer = next));
  const request = (path: string) => http.expectOne((req: HttpRequest<unknown>) => req.url === path);
  const setup = () => request('/api/events/test-summit/register/setup');
  const mine = () => request('/api/events/company-codes/mine');
  const myPass = () => request('/api/events/test-summit/my-pass');
  const byEventPass = () => request('/api/events/by-event/test-summit/my-pass');

  it('shows the ticket, and no code row, to a registered visitor', () => {
    load();
    setup().flush(registered);
    mine().flush(codes);
    myPass().flush(pass);

    expect(viewer).toEqual({
      ticket: { ticketName: 'In person', canCancel: true, registerOthers: true, appleWallet: true, googleWallet: false },
      offer: null,
    });
  });

  it('offers the company code to a visitor who is not registered', () => {
    load();
    setup().flush({ kind: 'form', form: {}, discountCodes: true });
    mine().flush(codes);

    expect(viewer?.ticket).toBeNull();
    expect(viewer?.offer).toMatchObject({ companyName: 'Example Co', discountLabel: '100% off', price: 'Free' });
    http.verify();
  });

  it('shows no ticket, Manage, Cancel or colleague link with event-registration off', () => {
    load();
    setup().flush({ kind: 'unavailable' });
    mine().flush({ codes: [] });

    expect(viewer).toEqual({ ticket: null, offer: null });
    http.verify();
  });

  it('shows no code row with event-company-codes off, keeping the ticket', () => {
    load();
    setup().flush(registered);
    mine().flush({}, off);
    myPass().flush(pass);

    expect(viewer?.offer).toBeNull();
    expect(viewer?.ticket).not.toBeNull();
  });

  it('shows no wallet button with event-wallet-pass off, keeping the ticket', () => {
    load();
    setup().flush(registered);
    mine().flush({ codes: [] });
    myPass().flush({}, off);
    byEventPass().flush({}, off);

    expect(viewer?.ticket).toMatchObject({ appleWallet: false, googleWallet: false, ticketName: 'In person' });
  });

  it.each([
    ['registration is not offered', { kind: 'unavailable' }],
    ['the register form takes no codes', { kind: 'form', form: {} }],
  ])('shows no code row when %s', (_label, state) => {
    load();
    setup().flush(state);
    mine().flush(codes);

    expect(viewer?.offer).toBeNull();
  });

  it('shows no code row when the registration read fails, and logs the status only', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load();
    setup().flush({}, { status: 503, statusText: 'Unavailable' });
    mine().flush(codes);

    expect(viewer).toEqual({ ticket: null, offer: null });
    expect(error).toHaveBeenCalledWith('Public event registration could not be read', 503);
  });

  it('finds the pass by event ID when the page was opened on the ID', () => {
    load();
    setup().flush(registered);
    mine().flush({ codes: [] });
    myPass().flush({}, off);
    byEventPass().flush(pass);

    expect(viewer?.ticket).toMatchObject({ appleWallet: true, passByEventId: true });
  });

  it('gives up on a read that never answers, so Register is not held', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load();
    setup();
    mine().flush(codes);
    vi.advanceTimersByTime(PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS);

    expect(viewer).toEqual({ ticket: null, offer: null });
    vi.useRealTimers();
  });

  it('asks nothing for an event registered on Cvent', () => {
    load({ ...event, registration_url: 'https://register.example.org/d/abc' });

    expect(viewer).toEqual({ ticket: null, offer: null });
    http.verify();
  });
});
