// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NavbarCollapseService } from '@app/shared/services/navbar-collapse.service';
import { UserService } from '@app/shared/services/user.service';
import { EVENT_REGISTER_STEPS, IMPERSONATION_BANNER_HEIGHT_PX } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { RegisterFrameComponent } from './register-frame.component';

describe('RegisterFrameComponent', () => {
  const impersonating = signal(false);

  function create(current: number): ComponentFixture<RegisterFrameComponent> {
    impersonating.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: UserService, useValue: { impersonating } },
        { provide: NavbarCollapseService, useValue: { railAtAnyWidth: signal(true) } },
      ],
    });
    const fixture = TestBed.createComponent(RegisterFrameComponent);
    fixture.componentRef.setInput('steps', EVENT_REGISTER_STEPS);
    fixture.componentRef.setInput('current', current);
    fixture.detectChanges();
    return fixture;
  }

  const find = (fixture: ComponentFixture<RegisterFrameComponent>, testId: string): HTMLElement =>
    (fixture.nativeElement as HTMLElement).querySelector(`[data-testid="${testId}"]`) as HTMLElement;

  it('pins the header under the impersonation banner', () => {
    const fixture = create(0);
    expect(find(fixture, 'event-register-header').style.top).toBe('0px');
    impersonating.set(true);
    fixture.detectChanges();
    expect(find(fixture, 'event-register-header').style.top).toBe(`${IMPERSONATION_BANNER_HEIGHT_PX}px`);
  });

  it('emits a finished step, and holds it while a registration is being sent', () => {
    const fixture = create(2);
    const picked: number[] = [];
    fixture.componentInstance.stepSelected.subscribe((index) => picked.push(index));
    const ticket = find(fixture, 'event-register-nav-ticket') as HTMLButtonElement;

    ticket.click();
    expect(picked).toEqual([0]);

    fixture.componentRef.setInput('locked', true);
    fixture.detectChanges();
    expect(ticket.disabled).toBe(true);
    expect((find(fixture, 'event-register-nav-questions') as HTMLButtonElement).disabled).toBe(false);
  });
});
