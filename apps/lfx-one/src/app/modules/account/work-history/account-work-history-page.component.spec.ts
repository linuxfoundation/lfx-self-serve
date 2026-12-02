// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it, vi } from 'vitest';

import { AccountWorkHistoryPageComponent } from './account-work-history-page.component';
import { AccountWorkHistoryComponent } from './account-work-history.component';
import { AccountProjectInvolvementComponent } from './project-involvement/account-project-involvement.component';

@Component({ selector: 'lfx-account-work-history', template: '' })
class StubWorkHistoryComponent {
  public readonly workExperienceChanged = output<void>();
  public readonly onAdd = vi.fn();
}

@Component({ selector: 'lfx-account-project-involvement', template: '' })
class StubAffiliationsComponent {
  public readonly addWorkExperience = output<void>();
  public readonly refreshWorkExperience = vi.fn();
}

describe('AccountWorkHistoryPageComponent', () => {
  async function render() {
    TestBed.overrideComponent(AccountWorkHistoryPageComponent, {
      remove: { imports: [AccountWorkHistoryComponent, AccountProjectInvolvementComponent] },
      add: { imports: [StubWorkHistoryComponent, StubAffiliationsComponent] },
    });
    const fixture = TestBed.createComponent(AccountWorkHistoryPageComponent);
    await fixture.whenStable();
    const workHistory = fixture.debugElement.query(By.directive(StubWorkHistoryComponent)).componentInstance as StubWorkHistoryComponent;
    const affiliations = fixture.debugElement.query(By.directive(StubAffiliationsComponent)).componentInstance as StubAffiliationsComponent;
    return { fixture, workHistory, affiliations };
  }

  it('reloads the affiliations when the work history changes', async () => {
    const { workHistory, affiliations } = await render();

    workHistory.workExperienceChanged.emit();

    expect(affiliations.refreshWorkExperience).toHaveBeenCalled();
  });

  it('opens the Work history card’s add dialog from Project Involvement', async () => {
    const { workHistory, affiliations } = await render();

    affiliations.addWorkExperience.emit();

    expect(workHistory.onAdd).toHaveBeenCalled();
  });
});
