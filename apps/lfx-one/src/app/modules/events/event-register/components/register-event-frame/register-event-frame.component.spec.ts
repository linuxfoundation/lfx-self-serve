// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { EVENT_REGISTER_STEPS } from '@lfx-one/shared/constants';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RegisterEventFrameComponent } from './register-event-frame.component';

function render(current: number, locked = false) {
  const fixture = TestBed.createComponent(RegisterEventFrameComponent);
  fixture.componentRef.setInput('steps', EVENT_REGISTER_STEPS);
  fixture.componentRef.setInput('current', current);
  fixture.componentRef.setInput('locked', locked);
  const selected = vi.fn();
  fixture.componentInstance.stepSelected.subscribe(selected);
  fixture.detectChanges();
  const step = (id: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="event-register-nav-${id}"]`)!;
  return { fixture, selected, step };
}

describe('RegisterEventFrameComponent', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lets a finished step be picked, not the current or a later one', () => {
    const { selected, step } = render(1);

    expect([step('ticket').disabled, step('details').disabled, step('questions').disabled]).toEqual([false, true, true]);
    step('ticket').click();
    expect(selected).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('holds every step while locked', () => {
    expect(render(2, true).step('ticket').disabled).toBe(true);
  });

  it('follows what the on-screen keyboard covers, and stops listening when destroyed', async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0 });
    const removed = vi.spyOn(viewport, 'removeEventListener');
    vi.stubGlobal('visualViewport', viewport);
    const { fixture } = render(0);
    await fixture.whenStable();

    viewport.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).style.getPropertyValue('--keyboard-inset')).toBe('300px');

    fixture.destroy();
    expect(removed).toHaveBeenCalledTimes(2);
  });
});
