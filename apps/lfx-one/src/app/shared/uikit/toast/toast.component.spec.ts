// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OverlayContainer } from '@angular/cdk/overlay';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UI_TOAST_PANE_CLASS } from '@lfx-one/shared/constants';
import { UiToastAction, UiToastVariant } from '@lfx-one/shared/interfaces';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UiToastComponent } from './toast.component';
import { UiToastService } from './toast.service';

@Component({
  selector: 'lfx-ui-test-host',
  imports: [UiToastComponent],
  template:
    '<lfx-ui-toast [variant]="variant()" [description]="description()" [actions]="actions()" [duration]="duration()" (dismissed)="dismissed()">Committee created.</lfx-ui-toast><button id="outside" type="button">Outside</button>',
})
class TestHostComponent {
  public readonly variant = signal<UiToastVariant>('default');
  public readonly description = signal('');
  public readonly actions = signal<UiToastAction[]>([]);
  public readonly duration = signal<number | null>(null);
  public dismissed = vi.fn();
}

// Only the timers and the clock are faked, so the zoneless scheduler is not starved; changes are flushed with detectChanges.
const fakeTimers = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

describe('UiToastComponent', () => {
  let fixture: ComponentFixture<TestHostComponent>;
  let host: TestHostComponent;
  let root: HTMLElement;

  const toast = () => root.querySelector('lfx-ui-toast') as HTMLElement;
  const flush = async () => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
  };
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const pointer = (type: 'pointerenter' | 'pointerleave') => toast().dispatchEvent(new Event(type));
  const focusIn = (target: HTMLElement) => target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  const focusOut = (target: HTMLElement, relatedTarget: HTMLElement | null) =>
    target.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget }));

  const setup = async (configure: (instance: TestHostComponent) => void = () => undefined) => {
    fakeTimers();
    fixture = TestBed.createComponent(TestHostComponent);
    host = fixture.componentInstance;
    configure(host);
    root = fixture.nativeElement as HTMLElement;
    await flush();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [TestHostComponent] }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
  });

  it('renders the projected message', async () => {
    await setup();
    expect(toast().querySelector('[data-testid="ui-toast-message"]')?.textContent?.trim()).toBe('Committee created.');
  });

  it.each([
    ['default', 'status', 'bg-ui-background-100'],
    ['success', 'status', 'bg-ui-success-600'],
    ['warning', 'status', 'bg-ui-warning-500'],
    ['error', 'alert', 'bg-ui-danger-600'],
    ['dark', 'status', 'bg-ui-neutral-900'],
  ] as const)('gives the %s variant role %s and %s', async (variant, role, fill) => {
    await setup((instance) => instance.variant.set(variant));
    expect(toast().getAttribute('role')).toBe(role);
    expect(toast().classList).toContain(fill);
    expect(toast().classList).toContain('rounded-ui-md');
    expect(toast().classList).toContain('shadow-modal');
  });

  it.each([
    ['default', ['min-h-[56px]', 'gap-[12px]', 'pl-[16px]', 'pr-[12px]'], ['gap-[10px]']],
    ['error', ['min-h-[56px]', 'gap-[12px]', 'pl-[16px]', 'pr-[12px]'], ['gap-[10px]']],
    ['dark', ['gap-[10px]', 'pl-[14px]', 'pr-[16px]'], ['min-h-[56px]', 'gap-[12px]']],
  ] as const)('gives the %s variant its box spacing', async (variant, present, absent) => {
    await setup((instance) => instance.variant.set(variant));
    expect(Array.from(toast().classList)).toEqual(expect.arrayContaining([...present, 'py-[12px]']));
    absent.forEach((cls) => expect(toast().classList).not.toContain(cls));
  });

  it('hugs its content up to the 420px library width, then wraps', async () => {
    await setup();
    expect(toast().classList).toContain('w-fit');
    expect(toast().classList).toContain('max-w-[min(420px,calc(100vw-32px))]');
    expect(toast().classList).not.toContain('w-[420px]');
  });

  it('grows past 420px, up to the window, when wide', async () => {
    const wide = TestBed.createComponent(UiToastComponent);
    wide.componentRef.setInput('wide', true);
    await wide.whenStable();
    const classes = (wide.nativeElement as HTMLElement).classList;
    expect(classes).toContain('max-w-[calc(100vw-32px)]');
    expect(classes).not.toContain('max-w-[min(420px,calc(100vw-32px))]');
    wide.destroy();
  });

  describe('dark', () => {
    it('shows a success-400 check, a medium title and a neutral-300 description', async () => {
      await setup((instance) => {
        instance.variant.set('dark');
        instance.description.set('Anyone with the link can join.');
      });
      expect(toast().classList).toContain('text-ui-background-100');
      const icon = toast().querySelector('[data-testid="ui-toast-icon"]') as HTMLElement;
      expect(icon.classList).toContain('fa-circle-check');
      expect(icon.classList).toContain('text-ui-success-400');
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(toast().querySelector('[data-testid="ui-toast-message"]')?.classList).toContain('font-medium');
      const description = toast().querySelector('[data-testid="ui-toast-description"]') as HTMLElement;
      expect(description.textContent).toBe('Anyone with the link can join.');
      expect(Array.from(description.classList)).toEqual(expect.arrayContaining(['copy-13', 'leading-[20px]', 'text-ui-neutral-300']));
    });

    it('has no check and keeps the ink on the description of other variants', async () => {
      await setup((instance) => instance.description.set('Second line.'));
      expect(toast().querySelector('[data-testid="ui-toast-icon"]')).toBeNull();
      expect(toast().querySelector('[data-testid="ui-toast-description"]')?.className).toBe('block copy-13');
    });

    it('draws its actions as small filled buttons with hover, pressed and focus states, 16px off the text', async () => {
      await setup((instance) => {
        instance.variant.set('dark');
        instance.actions.set([{ label: 'View meeting', run: vi.fn() }]);
      });
      const action = toast().querySelector('[data-testid="ui-toast-action"]') as HTMLElement;
      expect(Array.from(action.classList)).toEqual(
        expect.arrayContaining([
          'h-ui-xsmall',
          'bg-[color-mix(in_srgb,var(--ui-background-100)_12%,transparent)]',
          'hover:bg-[color-mix(in_srgb,var(--ui-background-100)_24%,transparent)]',
          'active:bg-[color-mix(in_srgb,var(--ui-background-100)_32%,transparent)]',
          'text-ui-background-100',
          'focus-visible:shadow-ui-accent-400',
        ])
      );
      expect(toast().querySelector('[data-testid="ui-toast-actions"]')?.classList).toContain('ml-[16px]');
    });

    it('dismisses itself after 3 seconds', async () => {
      await setup((instance) => instance.variant.set('dark'));
      await advance(2999);
      expect(host.dismissed).not.toHaveBeenCalled();
      await advance(1);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });
  });

  describe('auto-dismiss', () => {
    it('dismisses itself after 5 seconds', async () => {
      await setup();
      await advance(4999);
      expect(host.dismissed).not.toHaveBeenCalled();
      await advance(1);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('waits 8 seconds when it has an action', async () => {
      await setup((instance) => instance.actions.set([{ label: 'Undo', run: vi.fn() }]));
      await advance(7999);
      expect(host.dismissed).not.toHaveBeenCalled();
      await advance(1);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('never dismisses an error by itself', async () => {
      await setup((instance) => instance.variant.set('error'));
      await advance(60000);
      expect(host.dismissed).not.toHaveBeenCalled();
    });

    it('never dismisses itself when the duration is 0', async () => {
      await setup((instance) => instance.duration.set(0));
      await advance(60000);
      expect(host.dismissed).not.toHaveBeenCalled();
    });

    it('honours an explicit duration, even on an error', async () => {
      await setup((instance) => {
        instance.variant.set('error');
        instance.duration.set(1000);
      });
      await advance(1000);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('stops counting once destroyed', async () => {
      await setup();
      fixture.destroy();
      await advance(10000);
      expect(host.dismissed).not.toHaveBeenCalled();
    });
  });

  describe('pause', () => {
    it('pauses while the pointer is over it and resumes with the time that was left', async () => {
      await setup();
      await advance(3000);
      pointer('pointerenter');
      await advance(60000);
      expect(host.dismissed).not.toHaveBeenCalled();

      pointer('pointerleave');
      await advance(1999);
      expect(host.dismissed).not.toHaveBeenCalled();
      await advance(1);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('pauses while focus is inside it', async () => {
      await setup((instance) => instance.actions.set([{ label: 'Undo', run: vi.fn() }]));
      const action = toast().querySelector('[data-testid="ui-toast-action"]') as HTMLElement;
      await advance(2000);
      focusIn(action);
      await advance(60000);
      expect(host.dismissed).not.toHaveBeenCalled();

      focusOut(action, root.querySelector('#outside'));
      await advance(6000);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('stays paused when focus moves between its own buttons', async () => {
      await setup((instance) =>
        instance.actions.set([
          { label: 'Undo', run: vi.fn() },
          { label: 'View', run: vi.fn() },
        ])
      );
      const [first, second] = Array.from(toast().querySelectorAll<HTMLElement>('[data-testid="ui-toast-action"]'));
      focusIn(first);
      focusOut(first, second);
      focusIn(second);
      await advance(60000);
      expect(host.dismissed).not.toHaveBeenCalled();
    });

    it('stays paused while the pointer is over it even after focus leaves', async () => {
      await setup((instance) => instance.actions.set([{ label: 'Undo', run: vi.fn() }]));
      const action = toast().querySelector('[data-testid="ui-toast-action"]') as HTMLElement;
      pointer('pointerenter');
      focusIn(action);
      focusOut(action, null);
      await advance(60000);
      expect(host.dismissed).not.toHaveBeenCalled();
    });
  });

  describe('close button', () => {
    it.each(['default', 'success', 'warning', 'dark'] as const)('is absent on the %s variant', async (variant) => {
      await setup((instance) => instance.variant.set(variant));
      expect(toast().querySelector('button')).toBeNull();
    });

    it('is named Dismiss on an error and dismisses on press', async () => {
      await setup((instance) => instance.variant.set('error'));
      const dismiss = toast().querySelector('[data-testid="ui-toast-dismiss"]') as HTMLButtonElement;
      expect(dismiss.getAttribute('aria-label')).toBe('Dismiss');
      expect(dismiss.type).toBe('button');
      expect(dismiss.classList).toContain('shrink-0');
      dismiss.click();
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('returns focus to where it came from when pressed', async () => {
      await setup((instance) => instance.variant.set('error'));
      const outside = root.querySelector('#outside') as HTMLButtonElement;
      const dismiss = toast().querySelector('[data-testid="ui-toast-dismiss"]') as HTMLButtonElement;
      outside.focus();
      dismiss.focus();
      dismiss.click();
      expect(document.activeElement).toBe(outside);
    });
  });

  describe('focus return', () => {
    const outside = () => root.querySelector('#outside') as HTMLButtonElement;

    it('returns focus before an action runs, so the action can move it on purpose', async () => {
      const seen: (Element | null)[] = [];
      await setup((instance) => instance.actions.set([{ label: 'Undo', run: () => seen.push(document.activeElement) }]));
      const action = toast().querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement;
      outside().focus();
      action.focus();
      action.click();
      expect(seen).toEqual([outside()]);
    });

    it('keeps the first origin when focus moves between the toast buttons', async () => {
      await setup((instance) =>
        instance.actions.set([
          { label: 'Undo', run: vi.fn() },
          { label: 'View', run: vi.fn() },
        ])
      );
      const [first, second] = Array.from(toast().querySelectorAll<HTMLButtonElement>('[data-testid="ui-toast-action"]'));
      outside().focus();
      first.focus();
      second.focus();
      second.click();
      expect(document.activeElement).toBe(outside());
    });

    it('leaves focus alone when the origin is no longer on the page', async () => {
      await setup((instance) => instance.actions.set([{ label: 'Undo', run: vi.fn() }]));
      const action = toast().querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement;
      const origin = outside();
      origin.focus();
      action.focus();
      const focus = vi.spyOn(origin, 'focus');
      origin.remove();
      action.click();
      expect(focus).not.toHaveBeenCalled();
    });

    it('does not move focus when it was not inside the toast', async () => {
      await setup((instance) => instance.actions.set([{ label: 'Undo', run: vi.fn() }]));
      const focus = vi.spyOn(outside(), 'focus');
      outside().focus();
      focus.mockClear();
      (toast().querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement).click();
      expect(focus).not.toHaveBeenCalled();
    });
  });

  describe('actions', () => {
    it('runs an action and dismisses', async () => {
      const run = vi.fn();
      await setup((instance) => instance.actions.set([{ label: 'Undo', run }]));
      (toast().querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement).click();
      expect(run).toHaveBeenCalledTimes(1);
      expect(host.dismissed).toHaveBeenCalledTimes(1);
    });

    it('shows at most two actions', async () => {
      await setup((instance) =>
        instance.actions.set([
          { label: 'One', run: vi.fn() },
          { label: 'Two', run: vi.fn() },
          { label: 'Three', run: vi.fn() },
        ])
      );
      expect(Array.from(toast().querySelectorAll('[data-testid="ui-toast-action"]')).map((button) => button.textContent?.trim())).toEqual(['One', 'Two']);
    });

    it('gives a primary action the accent fill on a default toast only', async () => {
      await setup((instance) => instance.actions.set([{ label: 'View', run: vi.fn(), primary: true }]));
      expect(toast().querySelector('[data-testid="ui-toast-action"]')?.classList).toContain('bg-ui-accent-500');

      host.variant.set('success');
      await flush();
      const action = toast().querySelector('[data-testid="ui-toast-action"]') as HTMLElement;
      expect(action.classList).not.toContain('bg-ui-accent-500');
      expect(action.classList).toContain('text-ui-white');
    });
  });
});

describe('UiToastService', () => {
  let service: UiToastService;
  let container: HTMLElement;
  let resize: () => void = () => undefined;

  const region = () => container.querySelector('[data-testid="ui-toast-region"]') as HTMLElement | null;
  const toasts = () => Array.from(container.querySelectorAll<HTMLElement>('[data-testid="ui-toast"]'));
  const messages = () => toasts().map((element) => element.querySelector('[data-testid="ui-toast-message"]')?.textContent?.trim());
  const flush = async () => {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
  };

  beforeEach(async () => {
    fakeTimers();
    // jsdom has no ResizeObserver; the stub lets a spec report the bottom-right stack's new height.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        public constructor(callback: () => void) {
          resize = callback;
        }
        public observe(): void {
          return undefined;
        }
        public disconnect(): void {
          return undefined;
        }
      }
    );
    service = TestBed.inject(UiToastService);
    container = TestBed.inject(OverlayContainer).getContainerElement();
    await flush();
  });

  afterEach(() => {
    TestBed.inject(OverlayContainer).ngOnDestroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps a polite live region in the overlay before any toast is shown', () => {
    expect(region()).not.toBeNull();
    expect(region()?.getAttribute('aria-live')).toBe('polite');
    expect(toasts()).toHaveLength(0);
  });

  it('anchors the stack bottom-right above the other overlays', () => {
    const host = region()?.closest('.cdk-global-overlay-wrapper') as HTMLElement;
    expect(host.style.zIndex).toBe('1001');
    const pane = region()?.closest('.cdk-overlay-pane') as HTMLElement;
    expect(pane.style.marginBottom).toBe('16px');
    expect(pane.style.marginRight).toBe('16px');
  });

  it('masks a toast from Session Replay only when asked, for text that names people', async () => {
    service.show({ message: 'Resent to 1 of 2 guests', description: "1 couldn't be resent: Ada.", mask: true });
    service.show({ message: 'Saved.' });
    await flush();

    const toast = (message: string) => toasts().find((item) => item.textContent?.includes(message));
    expect(toast('Resent to 1 of 2 guests')?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(toast('Saved.')?.hasAttribute('data-dd-privacy')).toBe(false);
  });

  it('stacks dark toasts bottom-centre and the rest bottom-right, unless a position is given', async () => {
    const pane = (message: string) =>
      toasts()
        .find((toast) => toast.textContent?.includes(message))
        ?.closest('.cdk-overlay-pane') as HTMLElement;
    const wrapper = (message: string) => pane(message).parentElement as HTMLElement;
    service.show({ message: 'Link copied.', variant: 'dark', description: 'Anyone with the link can join.' });
    service.show({ message: 'Saved.' });
    service.show({ message: 'Moved.', position: 'bottom-center' });
    await flush();

    expect(wrapper('Link copied.').style.justifyContent).toBe('center');
    expect(pane('Link copied.').style.marginBottom).toBe('16px');
    expect(pane('Link copied.').classList.contains(UI_TOAST_PANE_CLASS)).toBe(true);
    expect(pane('Moved.')).toBe(pane('Link copied.'));
    expect(pane('Saved.').style.marginRight).toBe('16px');
    expect(pane('Saved.')).not.toBe(pane('Link copied.'));
    expect(
      toasts()
        .find((toast) => toast.textContent?.includes('Link copied.'))
        ?.querySelector('[data-testid="ui-toast-description"]')?.textContent
    ).toBe('Anyone with the link can join.');
  });

  it('lifts the bottom-centre stack 12px above a non-empty bottom-right stack, and drops it back when that empties', async () => {
    service.show({ message: 'Saved.' });
    service.show({ message: 'Link copied.', variant: 'dark' });
    await flush();
    const pane = (message: string) =>
      toasts()
        .find((toast) => toast.textContent?.includes(message))
        ?.closest('.cdk-overlay-pane') as HTMLElement;
    const right = pane('Saved.');
    const centre = pane('Link copied.');

    Object.defineProperty(right, 'offsetHeight', { configurable: true, value: 56 });
    resize();
    expect(centre.style.marginBottom).toBe('84px');

    Object.defineProperty(right, 'offsetHeight', { configurable: true, value: 0 });
    resize();
    expect(centre.style.marginBottom).toBe('16px');
  });

  it('lines each toast up with its stack edge: right for bottom-right, centre for bottom-centre', async () => {
    service.show({ message: 'Saved.' });
    service.show({ message: 'Link copied.', variant: 'dark' });
    await flush();
    const regionOf = (message: string) =>
      toasts()
        .find((toast) => toast.textContent?.includes(message))
        ?.closest('[data-testid="ui-toast-region"]') as HTMLElement;
    expect(regionOf('Saved.').classList).toContain('items-end');
    expect(regionOf('Link copied.').classList).toContain('items-center');
  });

  it('marks the pane with the toast pane class so a popover does not treat a click on it as outside', () => {
    expect((region()?.closest('.cdk-overlay-pane') as HTMLElement).classList.contains(UI_TOAST_PANE_CLASS)).toBe(true);
  });

  it('shows toasts newest first', async () => {
    service.show({ message: 'First.' });
    service.show({ message: 'Second.' });
    await flush();
    expect(messages()).toEqual(['Second.', 'First.']);
  });

  it('dismisses through the returned handle', async () => {
    const ref = service.show({ message: 'Gone soon.' });
    await flush();
    expect(toasts()).toHaveLength(1);
    ref.dismiss();
    await flush();
    expect(toasts()).toHaveLength(0);
    expect(region()).not.toBeNull();
  });

  it('dismisses everything', async () => {
    service.show({ message: 'One.' });
    service.show({ message: 'Two.' });
    service.dismissAll();
    await flush();
    expect(toasts()).toHaveLength(0);
    expect(service.toasts()).toHaveLength(0);
  });

  it('removes a toast after its countdown', async () => {
    service.show({ message: 'Short.' });
    await flush();
    await vi.advanceTimersByTimeAsync(5000);
    await flush();
    expect(toasts()).toHaveLength(0);
  });

  it('still times a toast shown with a duration of 0', async () => {
    service.show({ message: 'Saved.', duration: 0 });
    await flush();
    await vi.advanceTimersByTimeAsync(5000);
    await flush();
    expect(toasts()).toHaveLength(0);
  });

  it('keeps an error shown with a duration of 0', async () => {
    service.show({ message: 'Could not send.', variant: 'error', duration: 0 });
    await flush();
    await vi.advanceTimersByTimeAsync(60000);
    await flush();
    expect(toasts()).toHaveLength(1);
  });

  it('removes a toast when its action is pressed and leaves the others', async () => {
    service.show({ message: 'Stays.' });
    service.show({ message: 'Goes.', actions: [{ label: 'Undo', run: vi.fn() }] });
    await flush();
    (toasts()[0].querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement).click();
    await flush();
    expect(messages()).toEqual(['Stays.']);
  });

  it('passes the variant, actions and duration to the toast', async () => {
    const run = vi.fn();
    service.show({ message: 'Could not send.', variant: 'error', actions: [{ label: 'Retry', run }] });
    await flush();
    expect(toasts()[0].getAttribute('role')).toBe('alert');
    expect(toasts()[0].querySelector('[data-testid="ui-toast-dismiss"]')).not.toBeNull();
    (toasts()[0].querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement).click();
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    expect(toasts()).toHaveLength(0);
  });

  it('returns focus to where it came from when `ref.dismiss()` removes a toast that holds focus', async () => {
    const origin = document.createElement('button');
    document.body.appendChild(origin);
    const ref = service.show({ message: 'Saved.', actions: [{ label: 'Undo', run: vi.fn() }] });
    await flush();
    const action = toasts()[0].querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement;
    origin.focus();
    action.focus();
    ref.dismiss();
    await flush();
    expect(toasts()).toHaveLength(0);
    expect(document.activeElement).toBe(origin);
    origin.remove();
  });

  it('still returns focus when the browser reports the removed action as focus leaving with no target', async () => {
    const origin = document.createElement('button');
    document.body.appendChild(origin);
    const ref = service.show({ message: 'Saved.', actions: [{ label: 'Undo', run: vi.fn() }] });
    await flush();
    const action = toasts()[0].querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement;
    origin.focus();
    action.focus();
    // Chromium blurs the focused button while removing it, before the toast is destroyed.
    action.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    ref.dismiss();
    await flush();
    expect(document.activeElement).toBe(origin);
    origin.remove();
  });

  it('leaves focus alone when focus left the toast for nowhere earlier and it is dismissed later', async () => {
    const origin = document.createElement('button');
    document.body.appendChild(origin);
    const focus = vi.spyOn(origin, 'focus');
    const ref = service.show({ message: 'Saved.', actions: [{ label: 'Undo', run: vi.fn() }] });
    await flush();
    const action = toasts()[0].querySelector('[data-testid="ui-toast-action"]') as HTMLButtonElement;
    origin.focus();
    action.focus();
    focus.mockClear();
    action.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    await flush();
    ref.dismiss();
    await flush();
    expect(focus).not.toHaveBeenCalled();
    origin.remove();
  });

  it('gives every toast its own id', () => {
    const first = service.show({ message: 'A.' });
    const second = service.show({ message: 'B.' });
    expect(first.id).not.toBe(second.id);
  });
});
