// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  ContentChild,
  ElementRef,
  inject,
  input,
  output,
  Renderer2,
  Signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { OverlayOptions } from 'primeng/api';
import { AutoComplete, AutoCompleteCompleteEvent, AutoCompleteModule, AutoCompleteSelectEvent } from 'primeng/autocomplete';

@Component({
  selector: 'lfx-autocomplete',
  imports: [NgTemplateOutlet, AutoCompleteModule, ReactiveFormsModule],
  templateUrl: './autocomplete.component.html',
  styleUrl: './autocomplete.component.scss',
})
export class AutocompleteComponent {
  // Template reference for content projection
  @ContentChild('empty', { static: false, descendants: false }) public emptyTemplate?: TemplateRef<any>;
  @ContentChild('item', { static: false, descendants: false }) public itemTemplate?: TemplateRef<any>;
  @ContentChild('footer', { static: false, descendants: false }) public footerTemplate?: TemplateRef<any>;

  private readonly renderer = inject(Renderer2);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly autoComplete = viewChild<AutoComplete>('autoComplete');

  public form = input.required<FormGroup>();
  public control = input.required<string>();
  public placeholder = input<string>();
  public suggestions = input<any[]>([]);
  public styleClass = input<string>();
  public inputStyleClass = input<string>();
  public panelStyleClass = input<string>();
  /** Fixed Datadog RUM action name for every suggestion row, as on `lfx-select`: keeps a sensitive answer out of the action name. */
  public optionActionName = input<string>();
  public delay = input<number>(300);
  public minLength = input<number>(1);
  public dataTestId = input<string>();
  public inputId = input<string>();
  public optionLabel = input<string>();
  public optionValue = input<string>();
  public autoOptionFocus = input<boolean>(false);
  public completeOnFocus = input<boolean>(false);
  public autoHighlight = input<boolean>(false);
  public appendTo = input<any>(undefined);
  /**
   * Added to PrimeNG's overlay z-index, so the suggestions can open above a CDK modal. It reaches the
   * overlay through `overlayOptions` (see `computedOverlayOptions`): PrimeNG 20's `p-autocomplete`
   * declares a `baseZIndex` input but never passes it to its `p-overlay`, which reads only `options`.
   */
  public baseZIndex = input<number>(0);
  /** Forwarded to p-autocomplete's `[overlayOptions]`, merged with `baseZIndex` when that is set. */
  public overlayOptions = input<OverlayOptions | undefined>(undefined);
  public dropdown = input<boolean>(false);
  public dropdownMode = input<'blank' | 'current'>('blank');
  public dataKey = input<string>();
  public showClear = input<boolean>(false);
  public readonly = input<boolean>(false);
  public forceSelection = input<boolean>(false);
  public showEmptyMessage = input<boolean>(true);
  public size = input<'small' | 'large'>('small');
  public maxLength = input<number | null>(null);
  // Forwarded to p-autocomplete's [optionDisabled]: the name of a boolean field on each suggestion
  // (or a resolver), so a caller can list a row that is visible but not selectable — e.g. a pending
  // invitee in a scoped people picker (#2594).
  public optionDisabled = input<string | ((item: unknown) => string) | undefined>(undefined);
  // The id(s) of the message describing the field's current error, and whether it is in error —
  // the same pair `lfx-input-text` takes, so a form can wire an autocomplete's error message the
  // way it wires a text input's.
  public describedBy = input<string | undefined>();
  public invalid = input<boolean>(false);
  /** Sets `aria-required`; the visible mark belongs to the caller's label. */
  public required = input<boolean>(false);

  private markedRequired = false;

  public readonly completeMethod = output<AutoCompleteCompleteEvent>();
  public readonly onSelect = output<AutoCompleteSelectEvent>();
  public readonly onClear = output<void>();
  public readonly onBlur = output<void>();

  // Computed style class that includes dropdown-mode and has-clear when applicable
  public readonly computedStyleClass: Signal<string> = this.initComputedStyleClass();
  // The caller's overlay options, with baseZIndex added when it is set
  public readonly computedOverlayOptions: Signal<OverlayOptions | undefined> = this.initComputedOverlayOptions();

  // PrimeNG pass-through that puts the action name on the row, the element it takes the click on
  protected readonly optionPt: Signal<{ option: Record<string, string> } | undefined> = this.initOptionPt();

  public constructor() {
    // PrimeNG styles an invalid autocomplete (`[invalid]`, below) but sets neither aria attribute
    // on its native input and takes no described-by at all, so both land on that input here. An
    // after-render effect, not a component effect: PrimeNG's own input reference is a plain view
    // query that a component effect can visit before it exists and then never revisit. After
    // render the input is in the DOM, and the effect re-runs whenever either input changes.
    // Browser-only by construction (after-render hooks never run on the server), which is where
    // the attributes matter.
    afterRenderEffect(() => {
      const inputElement = this.host.nativeElement.querySelector('input');
      if (!inputElement) {
        return;
      }

      const describedBy = this.describedBy();
      if (describedBy) {
        this.renderer.setAttribute(inputElement, 'aria-describedby', describedBy);
      } else {
        this.renderer.removeAttribute(inputElement, 'aria-describedby');
      }

      if (this.invalid()) {
        this.renderer.setAttribute(inputElement, 'aria-invalid', 'true');
      } else {
        this.renderer.removeAttribute(inputElement, 'aria-invalid');
      }

      // Removes only what it set: the organization and user search wrappers write this attribute themselves.
      if (this.required()) {
        this.renderer.setAttribute(inputElement, 'aria-required', 'true');
        this.markedRequired = true;
      } else if (this.markedRequired) {
        this.renderer.removeAttribute(inputElement, 'aria-required');
        this.markedRequired = false;
      }
    });

    // PrimeNG resolves a keyboard-committed selection (Enter/Tab) by indexing into the live
    // `suggestions` array at `focusedOptionIndex`, not by the object the user actually arrow-keyed
    // onto. If `suggestions` is reassigned (e.g. a new debounced search response lands) while the
    // panel is open and a row is focused, that stale index can now point at a different option —
    // committing the wrong selection on Enter. Resetting the index whenever the array changes
    // forces a fresh arrow-key focus before anything can be committed, closing the race. Mouse
    // click selection is unaffected — PrimeNG binds that path directly to the clicked object.
    // toObservable()+subscribe rather than effect(): this writes a signal owned by the child
    // AutoComplete instance, and writing into external/child state from an effect risks
    // ExpressionChangedAfterItHasBeenCheckedError under zoneless change detection (see the same
    // reasoning in user-search.component.ts).
    // Respect autoOptionFocus rather than always forcing -1: PrimeNG's own suggestions setter
    // already recomputes focusedOptionIndex via findFirstFocusedOptionIndex() when autoOptionFocus
    // is on, but only while its internal `loading` flag is set (i.e. during its own debounced
    // search cycle). A blanket -1 here would stomp that freshly-computed index whenever this
    // subscriber's effect flushes after PrimeNG's own synchronous setter logic runs.
    toObservable(this.suggestions)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        const instance = this.autoComplete();
        if (!instance?.overlayVisible) {
          return;
        }

        const focusedOptionIndex = this.autoOptionFocus() ? instance.findFirstFocusedOptionIndex() : -1;
        instance.focusedOptionIndex.set(focusedOptionIndex);
      });
  }

  public searchCompleted(event: AutoCompleteCompleteEvent): void {
    this.completeMethod.emit(event);
  }

  public optionSelected(event: AutoCompleteSelectEvent): void {
    this.onSelect.emit(event);
  }

  private initComputedStyleClass(): Signal<string> {
    return computed(() => {
      const classes: string[] = [];

      if (this.styleClass()) {
        classes.push(this.styleClass()!);
      }

      if (this.dropdown()) {
        classes.push('dropdown-mode');
      }

      if (this.showClear()) {
        classes.push('has-clear');
      }

      return classes.join(' ');
    });
  }

  private initOptionPt(): Signal<{ option: Record<string, string> } | undefined> {
    return computed(() => {
      const name = this.optionActionName();
      return name ? { option: { 'data-dd-action-name': name } } : undefined;
    });
  }

  private initComputedOverlayOptions(): Signal<OverlayOptions | undefined> {
    return computed(() => {
      const overlayOptions = this.overlayOptions();
      const baseZIndex = this.baseZIndex();

      if (baseZIndex > 0) {
        return { ...overlayOptions, baseZIndex };
      }

      return overlayOptions;
    });
  }
}
