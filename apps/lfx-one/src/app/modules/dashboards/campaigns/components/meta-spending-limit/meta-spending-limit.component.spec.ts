// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CampaignService } from '@services/campaign.service';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaSpendingLimitComponent } from './meta-spending-limit.component';

// The wording and when to warn are tested in campaign-meta-spending-limit.utils.spec.ts; this spec checks the wiring.
describe('MetaSpendingLimitComponent', () => {
  let fixture: ComponentFixture<MetaSpendingLimitComponent>;
  const getMetaSpendingLimit = vi.fn();
  const line = (): HTMLElement | null => fixture.nativeElement.querySelector('[data-testid="meta-spending-limit"]');

  function render(projectSlug: string): void {
    fixture.componentRef.setInput('projectSlug', projectSlug);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    getMetaSpendingLimit.mockReset();
    await TestBed.configureTestingModule({
      imports: [MetaSpendingLimitComponent],
      providers: [{ provide: CampaignService, useValue: { getMetaSpendingLimit } }],
    }).compileComponents();
    fixture = TestBed.createComponent(MetaSpendingLimitComponent);
  });

  it('announces a reached limit, and shows nothing once the project is one the viewer may not read', () => {
    getMetaSpendingLimit.mockReturnValueOnce(of({ accountId: 'act_1', currency: 'USD', amountSpent: 100, limit: { amount: 100, remaining: 0 } }));
    render('tlf');
    expect(getMetaSpendingLimit).toHaveBeenCalledWith('tlf');
    expect(line()!.getAttribute('role')).toBe('alert');
    expect(line()!.textContent).toContain('has reached its spending limit');

    getMetaSpendingLimit.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    render('cncf');
    expect(getMetaSpendingLimit).toHaveBeenCalledWith('cncf');
    expect(line()).toBeNull();
  });
});
