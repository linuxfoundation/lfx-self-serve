// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpRequest, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { PublicEvent, PublicEventViewer } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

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
    setup().flush({ kind: 'form', form: {} });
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

    expect(viewer?.ticket).toMatchObject({ appleWallet: false, googleWallet: false, ticketName: 'In person' });
  });

  it('keeps the code row when the registration read fails', () => {
    load();
    setup().flush({}, { status: 503, statusText: 'Unavailable' });
    mine().flush(codes);

    expect(viewer?.ticket).toBeNull();
    expect(viewer?.offer).not.toBeNull();
  });

  it('asks nothing for an event registered on Cvent', () => {
    load({ ...event, registration_url: 'https://register.example.org/d/abc' });

    expect(viewer).toEqual({ ticket: null, offer: null });
    http.verify();
  });
});
