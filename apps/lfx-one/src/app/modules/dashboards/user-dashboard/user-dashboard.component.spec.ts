// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PendingActionsService } from '@services/pending-actions.service';
import { PersonaService } from '@services/persona.service';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { UserDashboardComponent } from './user-dashboard.component';

async function subtitleFor(detected: { projectName: string | null }[]): Promise<string> {
  TestBed.configureTestingModule({
    providers: [
      { provide: PersonaService, useValue: { currentPersona: signal('contributor'), detectedProjects: signal(detected) } },
      { provide: PendingActionsService, useValue: { getPendingActions: vi.fn(() => of([])), invalidate: vi.fn() } },
    ],
  });
  TestBed.overrideComponent(UserDashboardComponent, { set: { template: '', imports: [], providers: [] } });
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(UserDashboardComponent);
  await fixture.whenStable();
  return (fixture.componentInstance as unknown as { subtitleText: Signal<string> }).subtitleText();
}

describe('UserDashboardComponent subtitle', () => {
  // The server leaves unreadable projects out of the list, so they are neither named nor counted here.
  it.each([
    { detected: [], expected: 'Your activity, meetings, and actions across all projects.' },
    { detected: [{ projectName: 'Readable Project' }], expected: 'Your contributor activity on Readable Project.' },
  ])('reads "$expected"', async ({ detected, expected }) => {
    expect(await subtitleFor(detected)).toBe(expected);
  });
});
