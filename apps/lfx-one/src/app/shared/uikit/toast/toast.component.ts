// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  Signal,
} from '@angular/core';
import { UiToastAction, UiToastVariant } from '@lfx-one/shared/interfaces';

/**
 * A short message about something that just happened. `UiToastService.show` renders these in a stack at the bottom-right of the window,
 * or the bottom centre for `dark`; the component can also be placed directly. It dismisses itself after `duration` (5s, 3s for `dark`,
 * 8s with actions) and the countdown pauses while the pointer is over the toast or focus is inside it. Only `error` has a close button and
 * stays until it is closed.
 * The message is the projected content; `description` adds a quieter second line.
 *
 * Announced to screen readers as a polite status, or as an alert for `error`. The countdown is read once, when the toast first renders.
 */
@Component({
  selector: 'lfx-ui-toast',
  templateUrl: './toast.component.html',
  styleUrl: './toast.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'hostClasses()',
    '[attr.role]': 'role()',
    'data-testid': 'ui-toast',
    '(pointerenter)': 'onHover(true)',
    '(pointerleave)': 'onHover(false)',
    '(focusin)': 'onFocusIn($event)',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class UiToastComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);

  /** Colour and urgency: `success`, `warning` and `error` are solid; `error` is an alert and stays until closed; `dark` is a short confirmation with a check. */
  public readonly variant = input<UiToastVariant>('default');
  /** A second, quieter line under the message. */
  public readonly description = input<string>('');
  /** Lets a short message keep to one line past the 420px maximum width; it still wraps in a window too narrow for it. */
  public readonly wide = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Up to two action buttons; any more are ignored. Running one dismisses the toast. */
  public readonly actions = input<UiToastAction[]>([]);
  /** Milliseconds before it dismisses itself; `0` for never is for static previews, as only `error` can be closed. Leave unset for 5000, 3000 for `dark`, 8000 with actions, and never for `error`. */
  public readonly duration = input<number | null>(null);
  /** Emits when the toast wants to go away: the countdown ended, the close button or an action was pressed. */
  public readonly dismissed = output<void>();

  protected readonly role: Signal<'alert' | 'status'> = this.initRole();
  protected readonly hostClasses: Signal<string> = this.initHostClasses();
  protected readonly visibleActions: Signal<{ action: UiToastAction; classes: string }[]> = this.initVisibleActions();
  protected readonly dismissClasses: Signal<string> = this.initDismissClasses();
  protected readonly messageClasses: Signal<string> = this.initMessageClasses();
  protected readonly descriptionClasses: Signal<string> = this.initDescriptionClasses();
  protected readonly actionsClasses: Signal<string> = computed(() =>
    this.variant() === 'dark' ? 'ml-[16px] flex shrink-0 gap-[8px]' : 'flex shrink-0 gap-[8px]'
  );

  private readonly resolvedDuration: Signal<number> = this.initResolvedDuration();
  private remaining = 0;
  private startedAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private hovered = false;
  private focused = false;
  private returnTarget: HTMLElement | null = null;
  private leavingWithoutTarget = false;

  public constructor() {
    // afterNextRender never runs on the server, so no timer is left behind there.
    afterNextRender(() => {
      this.remaining = this.resolvedDuration();
      this.resume();
    });
    this.destroyRef.onDestroy(() => {
      this.pause();
      // Removed by `ref.dismiss()` or the service while focus was inside: the removed button would leave focus on the body.
      if (this.focused || this.leavingWithoutTarget) this.restoreFocus();
    });
  }

  protected onHover(hovered: boolean): void {
    this.hovered = hovered;
    this.syncTimer();
  }

  protected onFocusIn(event: FocusEvent): void {
    const from = event.relatedTarget as Node | null;
    // Remember where focus came from; moving between the toast's own buttons keeps the first origin.
    if (!from) this.returnTarget = null;
    else if (!this.host.nativeElement.contains(from) && from instanceof HTMLElement) this.returnTarget = from;
    this.onFocusWithin(true);
  }

  protected onFocusWithin(focused: boolean): void {
    this.focused = focused;
    this.syncTimer();
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    // Focus moving between the toast's own buttons keeps it paused.
    if (next && (event.currentTarget as Node).contains(next)) return;
    // Browsers that blur a removed button report it as focus leaving with no target; destroy runs before this microtask clears the flag.
    this.leavingWithoutTarget = !next;
    if (!next) queueMicrotask(() => (this.leavingWithoutTarget = false));
    this.onFocusWithin(false);
  }

  protected run(action: UiToastAction): void {
    // Focus goes back first so an action that moves focus on purpose, such as opening a dialog, has the last word.
    if (this.focused) this.restoreFocus();
    action.run();
    this.dismissed.emit();
  }

  protected dismiss(): void {
    if (this.focused) this.restoreFocus();
    this.dismissed.emit();
  }

  private initRole(): Signal<'alert' | 'status'> {
    return computed(() => (this.variant() === 'error' ? 'alert' : 'status'));
  }

  private initResolvedDuration(): Signal<number> {
    return computed(() => {
      const given = this.duration();
      if (given !== null) return given;
      if (this.variant() === 'error') return 0;
      if (this.actions().length) return 8000;
      return this.variant() === 'dark' ? 3000 : 5000;
    });
  }

  private initHostClasses(): Signal<string> {
    return computed(() => {
      // Exact px, not rem; 14px root. 12px vertical padding and 420px maximum width are library values.
      const base = 'flex w-fit items-center rounded-ui-md py-[12px] shadow-modal copy-14 forced-colors:border forced-colors:border-[color:CanvasText]';
      const width = this.wide() ? 'max-w-[calc(100vw-32px)]' : 'max-w-[min(420px,calc(100vw-32px))]';
      // Library: 12px gap, 16px/12px sides, 56px min height; the dark feedback toast hugs its line with a 10px gap and 14px/16px sides.
      const box = this.variant() === 'dark' ? 'gap-[10px] pl-[14px] pr-[16px]' : 'min-h-[56px] gap-[12px] pl-[16px] pr-[12px]';
      const variants = {
        default: 'bg-ui-background-100 text-ui-neutral-900',
        success: 'bg-ui-success-600 text-ui-white',
        warning: 'bg-ui-warning-500 text-ui-neutral-900',
        error: 'bg-ui-danger-600 text-ui-white',
        // Background-100 ink is white here, and stays legible when the dark theme flips neutral-900 to a light surface.
        dark: 'bg-ui-neutral-900 text-ui-background-100',
      };
      return `${base} ${width} ${box} ${variants[this.variant()]}`;
    });
  }

  private initVisibleActions(): Signal<{ action: UiToastAction; classes: string }[]> {
    return computed(() =>
      this.actions()
        .slice(0, 2)
        .map((action) => {
          // 12px radius, 10px padding and 6px gap are the default-size button steps.
          const shape = `${this.buttonBase()} gap-[6px] rounded-ui-sm px-[10px] button-14`;
          // shortcut: hover/active mixes spelled out with var(). revisit: when the library ships hover/active mix tokens
          const primary =
            'bg-ui-accent-500 text-ui-white hover:bg-[color-mix(in_srgb,var(--ui-accent-500)_86%,var(--ui-slate-900))] active:bg-[color-mix(in_srgb,var(--ui-accent-500)_76%,var(--ui-slate-900))]';
          const accent = action.primary && this.variant() === 'default';
          if (this.variant() === 'dark') return { action, classes: this.darkActionClasses() };
          return { action, classes: `${shape} ${accent ? primary : this.quietInk()}` };
        })
    );
  }

  private initDismissClasses(): Signal<string> {
    return computed(() => `${this.buttonBase()} aspect-square shrink-0 rounded-ui-full ${this.quietInk()}`);
  }

  private initMessageClasses(): Signal<string> {
    return computed(() => (this.variant() === 'dark' ? 'block font-medium' : 'block'));
  }

  private initDescriptionClasses(): Signal<string> {
    // leading-[20px]: the dark description keeps the toast's 20px line, as in the library.
    return computed(() => `block copy-13 ${this.variant() === 'dark' ? 'leading-[20px] text-ui-neutral-300' : ''}`.trim());
  }

  private syncTimer(): void {
    if (this.hovered || this.focused) this.pause();
    else this.resume();
  }

  // Counts down what is left, so a pause does not restart the full duration.
  private resume(): void {
    if (this.remaining <= 0 || this.timer !== null || this.hovered || this.focused) return;
    this.startedAt = Date.now();
    this.timer = setTimeout(() => {
      this.timer = null;
      this.remaining = 0;
      this.dismissed.emit();
    }, this.remaining);
  }

  private pause(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.remaining = Math.max(1, this.remaining - (Date.now() - this.startedAt));
  }

  // Back to the element focus came from if it is still on the page; otherwise the removed button leaves focus on the body.
  private restoreFocus(): void {
    const target = this.returnTarget;
    if (target?.isConnected && target !== this.document.activeElement) target.focus();
  }

  // shortcut: native buttons in the default-size tertiary look, with its exact 4px focus halo. revisit: when lfx-ui-button gets an on-colour variant (white ink)
  private buttonBase(): string {
    return 'inline-flex h-ui-small cursor-pointer items-center justify-center whitespace-nowrap border border-transparent transition-colors duration-ui-base ease-ui-standard motion-reduce:transition-none focus:outline-none focus-visible:shadow-[0_0_0_4px] focus-visible:shadow-ui-accent-100 forced-colors:focus-visible:outline forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[color:Highlight]';
  }

  // Small filled button with a 2px ring, as the dark feedback toast draws its actions.
  // shortcut: background-100 mixed in at 12/24/32% for rest, hover and pressed. revisit: when the library ships alpha tokens.
  private darkActionClasses(): string {
    return 'inline-flex h-ui-xsmall cursor-pointer items-center justify-center gap-[4px] whitespace-nowrap rounded-[11px] border border-transparent bg-[color-mix(in_srgb,var(--ui-background-100)_12%,transparent)] px-[8px] button-14 text-[13px]/[18px] text-ui-background-100 transition-colors duration-ui-fast ease-ui-standard hover:bg-[color-mix(in_srgb,var(--ui-background-100)_24%,transparent)] active:bg-[color-mix(in_srgb,var(--ui-background-100)_32%,transparent)] focus:outline-none focus-visible:shadow-[0_0_0_2px] focus-visible:shadow-ui-accent-400 motion-reduce:transition-none forced-colors:focus-visible:outline forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-[color:Highlight]';
  }

  // shortcut: literal white at 16% for the hover on success and error toasts. revisit: when the library ships a white-alpha token.
  private quietInk(): string {
    if (this.variant() === 'dark') return 'bg-transparent text-ui-background-100 hover:bg-ui-neutral-800 active:bg-ui-neutral-700';
    return this.variant() === 'success' || this.variant() === 'error'
      ? 'bg-transparent text-ui-white hover:bg-[rgba(255,255,255,0.16)]'
      : 'bg-transparent text-ui-neutral-900 hover:bg-ui-neutral-alpha-50 active:bg-ui-neutral-alpha-100';
  }
}
