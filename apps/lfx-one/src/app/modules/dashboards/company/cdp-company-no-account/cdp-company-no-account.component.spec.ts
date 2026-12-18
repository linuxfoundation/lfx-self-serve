// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { IntercomService } from '@services/intercom.service';
import { MessageService } from 'primeng/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CDP_COMPANY_ROUTES } from '../cdp-company.routes';

describe('CdpCompanyNoAccountComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(CDP_COMPANY_ROUTES), MessageService, { provide: IntercomService, useValue: { show: vi.fn() } }],
    });
  });

  it.each([
    ['easycla', 'EasyCLA', 'CLA signatures come from a company account, and this company has no linked company account, so this page cannot show any for it.'],
    ['roi', 'ROI Metrics', 'ROI figures come from a company account, and this company has no linked company account, so this page cannot show any for it.'],
  ])('/%s opens its own page on "no linked company account"', async (key, title, reason) => {
    const harness = await RouterTestingHarness.create(`/${key}`);
    const root = harness.routeNativeElement as HTMLElement;
    const all = (suffix: string): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(`[data-testid="cdp-company-${key}-${suffix}"]`));

    expect(all('page-title').map((el) => el.textContent?.trim())).toEqual([title]);
    expect(all('title').map((el) => el.textContent?.trim())).toEqual(['Not available: no linked company account']);
    expect(all('description').map((el) => el.textContent?.trim())).toEqual([reason]);
    expect(all('state')[0]?.getAttribute('data-state')).toBe('no-company-account');
  });
});
