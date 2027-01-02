// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { META_INSTAGRAM_PICKER_OTHER, META_INSTAGRAM_PICKER_REASONS } from '@lfx-one/shared/constants';
import type { MetaInstagramAccountsResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MetaInstagramPickerComponent } from './meta-instagram-picker.component';

/** Wiring only: the labels and fallbacks are tested in campaign-meta-instagram-accounts.utils.spec.ts. */
describe('MetaInstagramPickerComponent', () => {
  let fixture: ComponentFixture<MetaInstagramPickerComponent>;
  let getMetaInstagramAccounts: ReturnType<typeof vi.fn<(slug: string) => Observable<MetaInstagramAccountsResult>>>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const emit = (testId: string, event: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).triggerEventHandler(event, value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    getMetaInstagramAccounts = vi.fn(() => of({ accountId: 'act_1', instagramAccounts: [{ id: '11', username: 'cncf' }] }));
    await TestBed.configureTestingModule({
      imports: [MetaInstagramPickerComponent],
      providers: [{ provide: CampaignService, useValue: { getMetaInstagramAccounts } }],
    }).compileComponents();
    fixture = TestBed.createComponent(MetaInstagramPickerComponent);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('accountId', '');
  });

  it('picks a listed account, or takes a typed one and goes back to the list', () => {
    fixture.detectChanges();
    expect(getMetaInstagramAccounts).toHaveBeenCalledWith('tlf');
    emit('meta-instagram-picker-select', 'valueChange', '11');
    expect(fixture.componentInstance.accountId()).toBe('11');

    emit('meta-instagram-picker-select', 'valueChange', META_INSTAGRAM_PICKER_OTHER);
    expect(fixture.componentInstance.accountId()).toBe('11');
    expect(query('meta-instagram-picker-id')?.contains(document.activeElement)).toBe(true);
    emit('meta-instagram-picker-id', 'valueChange', '99');
    expect(fixture.componentInstance.accountId()).toBe('99');
    emit('meta-instagram-picker-list', 'onClick', undefined);
    expect(query('meta-instagram-picker-select')?.contains(document.activeElement)).toBe(true);
  });

  it('offers only the typed box, with why and the error, when the list is refused', () => {
    getMetaInstagramAccounts.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fixture.componentRef.setInput('error', 'Needed here.');
    fixture.detectChanges();
    expect(query('meta-instagram-picker-note')?.textContent).toContain(META_INSTAGRAM_PICKER_REASONS.restricted);
    expect(query('meta-instagram-picker-id')?.textContent).toContain('Needed here.');
    expect(query('meta-instagram-picker-list')).toBeNull();
  });
});
