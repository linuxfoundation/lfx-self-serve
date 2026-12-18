// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { OrgTrainingGroupEmployee } from '@lfx-one/shared/interfaces';
import { OrgLensTrainingService } from '@shared/services/org-lens-training.service';
import { PersonDetailDrawerService } from '@shared/services/person-detail-drawer.service';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { OrgTrainingGroupEmployeesDrawerComponent } from './org-training-group-employees-drawer.component';

async function open(
  data: OrgTrainingGroupEmployee[]
): Promise<{ fixture: ComponentFixture<OrgTrainingGroupEmployeesDrawerComponent>; openPerson: ReturnType<typeof vi.fn> }> {
  const openPerson = vi.fn();
  await TestBed.configureTestingModule({
    imports: [OrgTrainingGroupEmployeesDrawerComponent],
    providers: [
      provideNoopAnimations(),
      { provide: OrgLensTrainingService, useValue: { getGroupEmployees: vi.fn(() => of({ label: 'Course', total: data.length, data })) } },
      { provide: PersonDetailDrawerService, useValue: { open: openPerson } },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(OrgTrainingGroupEmployeesDrawerComponent);
  fixture.componentRef.setInput('orgUid', 'cdp-1');
  fixture.componentRef.setInput('query', { range: '730d' });
  fixture.componentRef.setInput('params', { groupBy: 'course', groupValue: 'c1', tab: 'trainings', status: 'completed' });
  fixture.detectChanges();
  fixture.componentRef.setInput('visible', true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, openPerson };
}

describe('OrgTrainingGroupEmployeesDrawerComponent', () => {
  it('shows a learner with no name as a plain row: no button, no person opened, and no person key in the page', async () => {
    const { openPerson } = await open([
      { contactId: 'unnamed-0', name: 'Learner', jobTitle: null, openable: false },
      { contactId: 'cdp:member-1', name: 'Ada Lovelace', jobTitle: null },
    ]);

    const unnamed = document.body.querySelector('[data-testid="org-training-group-employee-person-unnamed-0"]') as HTMLElement;
    expect(unnamed.tagName).not.toBe('BUTTON');
    expect(unnamed.textContent).toContain('Learner');
    unnamed.click();
    expect(openPerson).not.toHaveBeenCalled();

    (document.body.querySelector('[data-testid="org-training-group-employee-person-cdp:member-1"]') as HTMLButtonElement).click();
    expect(openPerson).toHaveBeenCalledTimes(1);
    expect(openPerson).toHaveBeenCalledWith(expect.objectContaining({ personKey: 'cdp:member-1', name: 'Ada Lovelace' }));
  });
});
