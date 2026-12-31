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
const fee = (amount: number) => ({ amount_minor: amount, currency: 'USD' });
const form = {
  kind: 'form',
  discountCodes: true,
  form: { tickets: [{ registration_type_id: 'r1', admission_item_id: 'a1', name: 'In person', fee: fee(20000), registration: 'cvent' }] },
};
const applies = { valid: true, price_before: fee(20000), price_after: fee(0), route: 'native' };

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
  const discountCheck = () => request('/api/events/test-summit/register/discount-check');
  const myPass = () => request('/api/events/test-summit/my-pass');
  const byEventPass = () => request('/api/events/by-event/test-summit/my-pass');

  it('shows the ticket to a registered visitor, without reading company codes', () => {
    load();
    setup().flush(registered);

    expect(viewer?.ticket).toMatchObject({ ticketName: 'In person', canCancel: true, appleWallet: false });
    myPass().flush(pass);
    expect(viewer).toEqual({
      ticket: { ticketName: 'In person', canCancel: true, registerOthers: true, appleWallet: true, googleWallet: false },
      offer: null,
    });
    http.verify();
  });

  it('offers the company code, priced by checking it against the ticket', () => {
    load();
    setup().flush(form);
    mine().flush(codes);
    const check = discountCheck();
    expect(check.request.body).toEqual({ registrationTypeId: 'r1', admissionItemId: 'a1', discountCode: 'HELD' });
    check.flush(applies);

    expect(viewer?.offer).toMatchObject({ companyName: 'Example Co', discountLabel: '100% off', originalPrice: 'From $200', price: 'Free' });
    http.verify();
  });

  it.each([
    ['the code is limited to other tickets', { ...applies, valid: false }, undefined],
    ['the check fails', {}, { status: 429, statusText: 'Too Many Requests' }],
  ])('shows the code row without a price when %s', (_label, body, options) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load();
    setup().flush(form);
    mine().flush(codes);
    discountCheck().flush(body, options);

    expect(viewer?.offer).toEqual({ companyName: 'Example Co', discountLabel: '100% off', registerPath: codes.codes[0].registerPath });
  });

  it.each([
    ['event-registration is off', { kind: 'unavailable' }],
    ['the register form takes no codes', { ...form, discountCodes: false }],
  ])('shows nothing, and reads no codes, when %s', (_label, state) => {
    load();
    setup().flush(state);

    expect(viewer).toEqual({ ticket: null, offer: null });
    http.verify();
  });

  it('shows no code row with event-company-codes off', () => {
    load();
    setup().flush(form);
    mine().flush({}, off);

    expect(viewer).toEqual({ ticket: null, offer: null });
    http.verify();
  });

  it('shows no wallet button with event-wallet-pass off, keeping the ticket', () => {
    load();
    setup().flush(registered);
    myPass().flush({}, off);
    byEventPass().flush({}, off);

    expect(viewer?.ticket).toMatchObject({ appleWallet: false, googleWallet: false, ticketName: 'In person' });
  });

  it('logs a failed registration read by status only', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load();
    setup().flush({}, { status: 503, statusText: 'Unavailable' });

    expect(viewer).toEqual({ ticket: null, offer: null });
    expect(error).toHaveBeenCalledWith('Public event registration could not be read', 503);
  });

  it('finds the pass by event ID when the page was opened on the ID', () => {
    load();
    setup().flush(registered);
    myPass().flush({}, off);
    byEventPass().flush(pass);

    expect(viewer?.ticket).toMatchObject({ appleWallet: true, passByEventId: true });
  });

  it('gives up on a read that never answers, so Register is not held', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load();
    setup();
    vi.advanceTimersByTime(PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS);

    expect(viewer).toEqual({ ticket: null, offer: null });
    vi.useRealTimers();
  });

  it('shows the code row before its price, so Register does not wait for the check', () => {
    load();
    setup().flush(form);
    mine().flush(codes);

    expect(viewer?.offer).toEqual({ companyName: 'Example Co', discountLabel: '100% off', registerPath: codes.codes[0].registerPath });
    discountCheck().flush(applies);
    expect(viewer?.offer?.price).toBe('Free');
  });

  it('holds Register for one deadline across the reads, not one for each', () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    load();
    const registration = setup();
    vi.advanceTimersByTime(PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS - 1);
    registration.flush(form);
    mine();
    expect(viewer).toBeUndefined();
    vi.advanceTimersByTime(1);

    expect(viewer).toEqual({ ticket: null, offer: null });
    vi.useRealTimers();
  });

  it('asks nothing for an event registered on Cvent', () => {
    load({ ...event, registration_url: 'https://register.example.org/d/abc' });

    expect(viewer).toEqual({ ticket: null, offer: null });
    http.verify();
  });
});
