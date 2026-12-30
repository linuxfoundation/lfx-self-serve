// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AKRITES_STEWARD_COMMITTEE_UID } from '@lfx-one/shared/constants';
import type { AkritesSearchStewardResult } from '@lfx-one/shared/interfaces';
import { describe, expect, it } from 'vitest';

import { AkritesService } from './akrites.service';
import { UserService } from './user.service';

describe('AkritesService steward search', () => {
  it('shows no company for a steward recorded as having none (#7730)', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: UserService, useValue: {} }],
    });
    const http = TestBed.inject(HttpTestingController);
    let stewards: AkritesSearchStewardResult[] = [];

    TestBed.inject(AkritesService)
      .searchStewards()
      .subscribe((results) => (stewards = results));
    http.expectOne(`/api/committees/${AKRITES_STEWARD_COMMITTEE_UID}/members`).flush([
      { username: 'solo', first_name: 'Sol', last_name: 'One', organization: { name: 'Individual - No Account' } },
      { username: 'vendor', first_name: 'Val', last_name: 'Two', organization: { name: 'Vendor Corp' } },
    ]);

    expect(stewards.map((steward) => steward.organization)).toEqual([null, 'Vendor Corp']);
    http.verify();
  });
});
