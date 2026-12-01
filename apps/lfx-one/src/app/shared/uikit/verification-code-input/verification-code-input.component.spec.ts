// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { afterEach, describe, expect, it } from 'vitest';

import { UiVerificationCodeInputComponent } from './verification-code-input.component';

@Component({
  selector: 'lfx-ui-test-code-host',
  imports: [ReactiveFormsModule, UiVerificationCodeInputComponent],
  template: '<lfx-ui-verification-code-input [formControl]="code" testId="code" />',
})
class HostComponent {
  public readonly code = new FormControl('');
}

describe('UiVerificationCodeInputComponent', () => {
  let attached: HTMLElement | null = null;
  afterEach(() => attached?.remove());

  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    attached = fixture.nativeElement as HTMLElement;
    document.body.appendChild(attached);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const box = (index: number) => host.querySelector(`[data-testid="code-${index}"]`) as HTMLInputElement;
    const type = (index: number, value: string) => {
      box(index).value = value;
      box(index).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const key = (index: number, keyName: string) => {
      box(index).dispatchEvent(new KeyboardEvent('keydown', { key: keyName, cancelable: true }));
      fixture.detectChanges();
    };
    return { fixture, host, box, type, key, code: fixture.componentInstance.code };
  }

  it('shows six labelled boxes in a named group', async () => {
    const { host, box } = await render();

    expect(host.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('6-digit verification code');
    expect(box(0).getAttribute('aria-label')).toBe('Digit 1 of 6');
    expect(box(5).getAttribute('aria-label')).toBe('Digit 6 of 6');
    expect(box(6)).toBeNull();
  });

  it('moves to the next box on a digit, drops anything else, and reports the digits typed', async () => {
    const { box, type, code } = await render();

    type(0, '4');
    expect(document.activeElement).toBe(box(1));
    type(1, 'x');
    expect(box(1).value).toBe('');
    type(1, '2');

    expect(code.value).toBe('42');
  });

  it('replaces the digit in a box typed into again, and shows only that digit', async () => {
    const { box, type, code } = await render();
    type(0, '4');

    type(0, '47');

    expect(box(0).value).toBe('7');
    expect(code.value).toBe('7');
  });

  it('moves back on Backspace from an empty box, clearing the digit before it', async () => {
    const { box, type, key, code } = await render();
    type(0, '4');
    type(1, '2');

    key(2, 'Backspace');

    expect(document.activeElement).toBe(box(1));
    expect(code.value).toBe('4');
  });

  it('moves between boxes with the arrow keys', async () => {
    const { box, key } = await render();
    box(2).focus();

    key(2, 'ArrowLeft');
    expect(document.activeElement).toBe(box(1));
    key(1, 'ArrowRight');
    expect(document.activeElement).toBe(box(2));
  });

  it('fills all six from a pasted code, wherever it is pasted', async () => {
    const { fixture, box, code } = await render();
    const paste = new Event('paste', { cancelable: true }) as Event & { clipboardData: { getData: () => string } };
    paste.clipboardData = { getData: () => '12 34-56' };

    box(3).dispatchEvent(paste);
    fixture.detectChanges();

    expect(code.value).toBe('123456');
    expect(box(5).value).toBe('6');
  });

  it('spreads a code the browser fills into one box', async () => {
    const { type, code } = await render();

    type(0, '654321');

    expect(code.value).toBe('654321');
  });

  it('shows a value set on the control, and clears with it', async () => {
    const { fixture, box, code } = await render();

    code.setValue('789');
    fixture.detectChanges();
    expect([box(0).value, box(1).value, box(2).value, box(3).value]).toEqual(['7', '8', '9', '']);

    code.reset();
    fixture.detectChanges();
    expect(box(0).value).toBe('');
  });

  it('disables every box with the control', async () => {
    const { fixture, box, code } = await render();

    code.disable();
    fixture.detectChanges();

    expect(box(0).disabled).toBe(true);
    expect(box(5).disabled).toBe(true);
  });
});
