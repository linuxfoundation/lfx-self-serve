// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { PublicEventService } from './public-event.service';

describe('PublicEventService', () => {
  const setup = () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { service: TestBed.inject(PublicEventService), http: TestBed.inject(HttpTestingController) };
  };

  it('reads the public route with the slug encoded', async () => {
    const { service, http } = setup();
    const result = firstValueFrom(service.getPublicEvent('a/b c'));
    http.expectOne('/public/api/events/a%2Fb%20c').flush({ slug: 'a/b c', name: 'Summit' });

    await expect(result).resolves.toEqual({ slug: 'a/b c', name: 'Summit' });
    http.verify();
  });

  it('passes a failure on with its status', async () => {
    const { service, http } = setup();
    const result = firstValueFrom(service.getPublicEvent('summit'));
    http.expectOne('/public/api/events/summit').flush(null, { status: 503, statusText: 'Unavailable' });

    await expect(result).rejects.toMatchObject({ status: 503 });
  });
});
