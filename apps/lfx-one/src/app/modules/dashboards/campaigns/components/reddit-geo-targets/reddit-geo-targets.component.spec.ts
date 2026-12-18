// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditGeoTargetsComponent } from './reddit-geo-targets.component';

// The rules (codes, exclusions, the empty-list note) are tested in `campaign-reddit-geo-targets.utils.spec.ts`; these test the wiring.
describe('RedditGeoTargetsComponent', () => {
  let fixture: ComponentFixture<RedditGeoTargetsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The protected handler, reached the way the template reaches it.
  const add = (value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAdd'](value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditGeoTargetsComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditGeoTargetsComponent);
    fixture.componentRef.setInput('geoTargets', ['US', 'CA']);
    fixture.componentRef.setInput('sent', ['US']);
    fixture.componentRef.setInput('excluded', ['MX']);
    fixture.componentRef.setInput('locationsAvailable', true);
    fixture.detectChanges();
  });

  it('marks a country a location replaces and adds a typed one, refusing an excluded one', () => {
    expect(query('reddit-geo-targets-replaced-CA')).not.toBeNull();
    expect(query('reddit-geo-targets-replaced-US')).toBeNull();
    // The country list loads on first focus and never offers a held or excluded country. The first chevron click focuses the
    // field and opens the list before the countries render, and Enter still adds the highlighted one.
    const options = (): string[] =>
      fixture.debugElement.queryAll(By.directive(UiOptionComponent)).map((o) => (o.componentInstance as UiOptionComponent).value());
    const input = fixture.nativeElement.querySelector('[data-testid="reddit-geo-targets-add"] input') as HTMLInputElement;
    expect(options()).toEqual([]);
    (fixture.nativeElement.querySelector('[data-testid="ui-combobox-chevron"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(options()).toContain('GB');
    expect(options()).not.toContain('US');
    expect(options()).not.toContain('MX');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.geoTargets()).toHaveLength(3);

    add('gb');
    add('mx');
    expect(fixture.componentInstance.geoTargets().slice(3)).toEqual(['GB']);
    expect(query('reddit-geo-targets-add-error')?.textContent).toContain('MX is excluded.');
  });

  it('removes a country and asks for one once none is sent', () => {
    query('reddit-geo-targets-remove-US')?.click();
    fixture.componentRef.setInput('sent', []);
    fixture.detectChanges();
    expect(fixture.componentInstance.geoTargets()).toEqual(['CA']);
    expect(query('reddit-geo-targets-note')?.textContent).toContain('add a country, or a region, city or DMA below');
  });
});
