// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { MetaAdSetDraft } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { MetaAdSetsEditorComponent } from './meta-ad-sets-editor.component';

// The rules are tested in campaign-meta-ad-sets-form.utils.spec.ts; this spec only checks that each control reaches the parent.
describe('MetaAdSetsEditorComponent', () => {
  let fixture: ComponentFixture<MetaAdSetsEditorComponent>;
  let adSets: MetaAdSetDraft[];

  const query = (testId: string) => fixture.debugElement.query(By.css(`[data-testid="${testId}"]`));
  const emit = (testId: string, event: string, value?: unknown): void => {
    query(testId).triggerEventHandler(event, value);
    fixture.componentRef.setInput('adSets', adSets);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    adSets = [];
    await TestBed.configureTestingModule({ imports: [MetaAdSetsEditorComponent] }).compileComponents();
    fixture = TestBed.createComponent(MetaAdSetsEditorComponent);
    fixture.componentRef.setInput('adSets', adSets);
    fixture.componentRef.setInput('budgetUsd', 50);
    fixture.componentRef.setInput('countries', ['US']);
    fixture.componentInstance.adSetsChange.subscribe((next) => (adSets = next));
    fixture.detectChanges();
  });

  it('splits, edits, adds, removes and goes back to one ad set', () => {
    emit('meta-ad-sets-editor-toggle', 'checkedChange', true);
    emit('meta-ad-sets-editor-name-1', 'valueChange', 'Europe');
    emit('meta-ad-sets-editor-budget-1', 'valueChange', '10');
    emit('meta-ad-sets-editor-countries-1', 'valueChange', 'DE');
    expect(adSets).toEqual([
      { name: 'Ad set 1', budget: '50', countries: 'US' },
      { name: 'Europe', budget: '10', countries: 'DE' },
    ]);
    expect(query('meta-ad-sets-editor-remove-0')).toBeNull();
    emit('meta-ad-sets-editor-add', 'onClick');
    emit('meta-ad-sets-editor-remove-0', 'onClick');
    expect(adSets.map((adSet) => adSet.name)).toEqual(['Europe', 'Ad set 3']);

    fixture.componentRef.setInput('campaignBudget', true);
    fixture.componentRef.setInput('error', 'Ad set 2: Add a country.');
    fixture.detectChanges();
    expect(query('meta-ad-sets-editor-budget-0')).toBeNull();
    expect(query('meta-ad-sets-editor-error').nativeElement.textContent).toContain('Ad set 2');

    emit('meta-ad-sets-editor-toggle', 'checkedChange', false);
    expect(adSets).toEqual([]);
  });
});
