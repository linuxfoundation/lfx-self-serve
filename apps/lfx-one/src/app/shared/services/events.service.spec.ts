// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EventsService } from './events.service';

describe('EventsService.getMyPass', () => {
  let service: EventsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EventsService, provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(EventsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('keys the pass by slug and sends the row event id along', () => {
    service.getMyPass('sczbp3', 'lfpl7ZCH2OcerPMbRR').subscribe();
    const req = http.expectOne((r) => r.url === '/api/events/sczbp3/my-pass');
    expect(req.request.params.get('eventId')).toBe('lfpl7ZCH2OcerPMbRR');
    req.flush({});
  });

  it('keys the pass by the event id alone when the row has no slug', () => {
    service.getMyPass(null, 'lfpl7ZCH2OcerPMbRR').subscribe();
    const req = http.expectOne('/api/events/by-event/lfpl7ZCH2OcerPMbRR/my-pass');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({});
  });

  it('sends no eventId when there is none', () => {
    service.getMyPass('sczbp3').subscribe();
    const req = http.expectOne((r) => r.url === '/api/events/sczbp3/my-pass');
    expect(req.request.params.has('eventId')).toBe(false);
    req.flush({});
  });
});
