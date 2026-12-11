// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import type { ClaGroupOption, ClaGroupSearchResponse } from '@lfx-one/shared/interfaces';
import { toClaGroupOptionView } from '@lfx-one/shared/utils';
import { MyClasService } from '@services/my-clas.service';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaGroupSelectComponent } from './cla-group-select.component';
import { SEARCH_SETTLE_MS } from './cla-group-select.spec-helper';

/**
 * Covers the picker opened by DialogService (#1251).
 *
 * The dialog owns its own search, so these tests drive the reactive control and assert what
 * reaches the service and what the dialog closes with — the two things the parent depends on.
 */
describe('ClaGroupSelectComponent', () => {
  const VENUS: ClaGroupOption = { claGroupId: 'cg-1', projectName: 'Venus test', claGroupName: 'Venus ICLA', matchTypes: ['project'], organizations: [] };

  /** The route answers with the producer's envelope, not a bare array (#1250). */
  function envelope(results: ClaGroupOption[], overrides: Partial<ClaGroupSearchResponse> = {}): ClaGroupSearchResponse {
    return { searchTerm: 'venus', resultCount: results.length, truncated: false, results, ...overrides };
  }

  let fixture: ComponentFixture<ClaGroupSelectComponent>;
  let getClaGroupOptions: ReturnType<typeof vi.fn>;
  let close: ReturnType<typeof vi.fn>;

  /** The control behind `lfx-input-text`; typing is a `setValue`, as the wrapper does. */
  function queryControl() {
    return (fixture.componentInstance as any).searchForm.get('query');
  }

  function state(testId: string): HTMLElement | null {
    return fixture.nativeElement.querySelector(`[data-testid="cla-group-select-${testId}"]`);
  }

  async function type(value: string): Promise<void> {
    queryControl().setValue(value);
    await new Promise((resolve) => setTimeout(resolve, SEARCH_SETTLE_MS));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.resetTestingModule();
    getClaGroupOptions = vi.fn(() => of(envelope([VENUS])));
    close = vi.fn();

    TestBed.configureTestingModule({
      imports: [ClaGroupSelectComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: DynamicDialogRef, useValue: { close } },
        { provide: DynamicDialogConfig, useValue: { data: { agreements: [] } } },
        { provide: MyClasService, useValue: { getClaGroupOptions } },
      ],
    });

    fixture = TestBed.createComponent(ClaGroupSelectComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('tells an empty box, a too-short term and a term that matched nothing apart', async () => {
    (fixture.componentInstance as any).onFocus();
    fixture.detectChanges();
    expect(state('empty')).not.toBeNull();
    expect(state('keep-typing')).toBeNull();
    expect(state('no-match')).toBeNull();

    await type('cn');
    expect(state('keep-typing')).not.toBeNull();
    expect(state('empty')).toBeNull();
    expect(state('no-match')).toBeNull();

    getClaGroupOptions.mockReturnValue(of(envelope([])));
    await type('nothing matches this');
    // "You have not typed yet", "keep going" and "that term found nothing" are three different
    // answers to "why is the list empty?" — collapsing them is how "my project isn't there"
    // becomes undiagnosable.
    expect(state('no-match')).not.toBeNull();
    expect(state('empty')).toBeNull();
    expect(state('keep-typing')).toBeNull();
  });

  it('hides previously shown results while the term is too short', async () => {
    await type('venus');
    expect(state('cg-1')).not.toBeNull();

    await type('ve');

    expect(state('cg-1')).toBeNull();
    expect(state('keep-typing')).not.toBeNull();
  });

  it('keeps the previous results on screen while the next search is in flight', async () => {
    await type('venus');

    const pending = new Subject<ClaGroupSearchResponse>();
    getClaGroupOptions.mockReturnValueOnce(pending);
    await type('venus test');

    // The producer's cold path is a five-table scan bounded at 15 seconds. Swapping the list for
    // a spinner on every keystroke past the third flashes the modal empty for that whole window.
    expect((fixture.componentInstance as any).loading()).toBe(true);
    expect(state('cg-1')).not.toBeNull();
    expect(state('pending')).not.toBeNull();
  });

  it('shows the spinner alone only when there is nothing yet to keep', async () => {
    const pending = new Subject<ClaGroupSearchResponse>();
    getClaGroupOptions.mockReturnValueOnce(pending);

    await type('venus');

    expect(state('loading')).not.toBeNull();
    expect(state('cg-1')).toBeNull();
  });

  it('asks for a narrower term when the producer capped the set, distinctly from no-match', async () => {
    getClaGroupOptions.mockReturnValue(of(envelope([VENUS], { truncated: true, resultCount: 20 })));

    await type('venus');

    // "There are more than we showed you" and "there are none" are opposite facts.
    expect(state('truncated')).not.toBeNull();
    expect(state('no-match')).toBeNull();
    expect(state('cg-1')).not.toBeNull();
  });

  it('does not claim truncation once a later search comes back uncapped', async () => {
    getClaGroupOptions.mockReturnValueOnce(of(envelope([VENUS], { truncated: true })));
    await type('venus');

    getClaGroupOptions.mockReturnValueOnce(of(envelope([VENUS])));
    await type('venus test');

    expect(state('truncated')).toBeNull();
  });

  it('shows one error for a leaked 400 and a leaked 422 alike', async () => {
    for (const status of [400, 422]) {
      getClaGroupOptions.mockReturnValueOnce(throwError(() => ({ status, error: { code: 604 } })));

      await type(`term ${status}`);

      // Both are the same contributor mistake — the client gate makes them unreachable anyway, so
      // per-status copy would be dead text that promises a distinction the product does not make.
      expect((fixture.componentInstance as any).error()).toBe(true);
      expect(state('error')).not.toBeNull();
      expect(state('no-match')).toBeNull();
    }
  });

  describe('keyboard', () => {
    const MARS: ClaGroupOption = { claGroupId: 'cg-2', projectName: 'Mars test', matchTypes: ['project'], organizations: [] };

    function press(key: string): void {
      (fixture.componentInstance as any).onKeydown(new KeyboardEvent('keydown', { key }));
      fixture.detectChanges();
    }

    beforeEach(async () => {
      getClaGroupOptions.mockReturnValue(of(envelope([VENUS, MARS])));
      await type('venus');
    });

    it('moves the highlight down and up through the results', () => {
      press('ArrowDown');
      expect((fixture.componentInstance as any).highlightedIndex()).toBe(0);

      press('ArrowDown');
      expect((fixture.componentInstance as any).highlightedIndex()).toBe(1);

      press('ArrowUp');
      expect((fixture.componentInstance as any).highlightedIndex()).toBe(0);
    });

    it('selects the highlighted result on Enter', () => {
      press('ArrowDown');
      press('ArrowDown');
      press('Enter');

      expect((fixture.componentInstance as any).selected()).toEqual(toClaGroupOptionView(MARS));
    });

    it('does not select on Enter when nothing is highlighted', () => {
      press('Enter');

      expect((fixture.componentInstance as any).selected()).toBeNull();
    });

    it('closes on Escape without selecting', () => {
      press('ArrowDown');
      press('Escape');

      expect(close).toHaveBeenCalledWith(null);
      expect(close).not.toHaveBeenCalledWith(VENUS);
    });

    it('drops the highlight as soon as the query changes, before the next list arrives', () => {
      press('ArrowDown');
      expect((fixture.componentInstance as any).highlightedIndex()).toBe(0);

      queryControl().setValue('venus test');
      fixture.detectChanges();

      // Enter during the debounce would otherwise confirm the previous highlight.
      expect((fixture.componentInstance as any).highlightedIndex()).toBe(-1);
    });

    it('drops the highlight when a new result set arrives, so Enter cannot pick a stale row', async () => {
      press('ArrowDown');

      getClaGroupOptions.mockReturnValue(of(envelope([MARS])));
      await type('mars test');

      // The highlighted index refers to a position in a list that no longer exists; keeping it
      // would confirm whichever project happened to land at that offset.
      expect((fixture.componentInstance as any).highlightedIndex()).toBe(-1);
    });

    it('cannot confirm a result that the keep-typing copy has already replaced', async () => {
      press('ArrowDown');
      await type('ve');
      press('Enter');

      expect((fixture.componentInstance as any).selected()).toBeNull();
      expect((fixture.componentInstance as any).options()).toEqual([]);
    });

    it('cannot confirm a result after a later search fails', async () => {
      press('ArrowDown');
      getClaGroupOptions.mockReturnValue(throwError(() => new Error('boom')));
      await type('venus test');
      press('Enter');

      expect((fixture.componentInstance as any).error()).toBe(true);
      expect((fixture.componentInstance as any).selected()).toBeNull();
      expect((fixture.componentInstance as any).options()).toEqual([]);
    });
  });

  it('never lets a slower earlier search overwrite the results of a later one', async () => {
    const MARS: ClaGroupOption = { claGroupId: 'cg-2', projectName: 'Mars test', matchTypes: ['project'], organizations: [] };
    const first = new Subject<ClaGroupSearchResponse>();
    const second = new Subject<ClaGroupSearchResponse>();
    getClaGroupOptions.mockReturnValueOnce(first).mockReturnValueOnce(second);

    await type('venus');
    await type('mars test');

    // The producer's cold path is a multi-second five-table scan, so out-of-order answers are the
    // expected case, not a rarity: `switchMap` unsubscribes the first before it can land.
    second.next(envelope([MARS], { searchTerm: 'mars test' }));
    first.next(envelope([VENUS]));
    fixture.detectChanges();

    expect((fixture.componentInstance as any).options()).toEqual([toClaGroupOptionView(MARS)]);
  });
});
