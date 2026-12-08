// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { GoogleAdsSharedNegativeKeywordListsResult } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GoogleSharedNegativeListsPickerComponent } from './google-shared-negative-lists-picker.component';

const LIST_A = 'customers/1234567890/sharedSets/111';
const LISTS: GoogleAdsSharedNegativeKeywordListsResult = {
  accountId: '1234567890',
  lists: [{ resourceName: LIST_A, id: '111', name: 'Brand negatives', memberCount: 177 }],
  truncated: false,
};

// The rules (labels, the cap, which held lists survive a read) are tested in
// campaign-google-shared-negative-lists.utils.spec.ts; this spec only checks the wiring: the read reaches the
// multi-select, a pick reaches the model, and a refused read shows nothing and drops what was held.
describe('GoogleSharedNegativeListsPickerComponent', () => {
  let fixture: ComponentFixture<GoogleSharedNegativeListsPickerComponent>;
  let getLists: ReturnType<typeof vi.fn<(slug: string) => Observable<GoogleAdsSharedNegativeKeywordListsResult>>>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  function render(selected: string[]): void {
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.componentRef.setInput('selected', selected);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    getLists = vi.fn(() => of(LISTS));
    await TestBed.configureTestingModule({
      imports: [GoogleSharedNegativeListsPickerComponent],
      providers: [{ provide: CampaignService, useValue: { getGoogleAdsSharedNegativeKeywordLists: getLists } }],
    }).compileComponents();
    fixture = TestBed.createComponent(GoogleSharedNegativeListsPickerComponent);
  });

  it("reads the project's lists, shows each with its keyword count, sets the model to the picked ones, and drops them when the project changes", () => {
    render([]);

    expect(getLists).toHaveBeenCalledWith('tlf');
    expect(query('google-shared-negative-lists-picker')?.textContent).toContain('Shared negative keyword lists (0/20)');
    const select = fixture.debugElement.query(By.directive(UiMultiSelectComponent)).componentInstance as unknown as Record<string, () => UiOptionComponent[]>;
    expect(select['optionComponents']().map((option) => option.label())).toEqual(['Brand negatives (177 keywords)']);
    fixture.debugElement.query(By.css('[data-testid="google-shared-negative-lists-picker-select"]')).triggerEventHandler('valuesChange', [LIST_A]);
    expect(fixture.componentInstance.selected()).toEqual([LIST_A]);

    // Another project drops the pick at once, before its own read answers, so a create in between sends nothing stale.
    getLists.mockReturnValue(NEVER);
    fixture.componentRef.setInput('projectSlug', 'other');
    fixture.detectChanges();
    expect(fixture.componentInstance.selected()).toEqual([]);
  });

  it('shows nothing, with no error, and drops the held lists when the read is refused', () => {
    getLists.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render([LIST_A]);

    expect(query('google-shared-negative-lists-picker')).toBeNull();
    expect(fixture.nativeElement.textContent.trim()).toBe('');
    expect(fixture.componentInstance.selected()).toEqual([]);
  });
});
