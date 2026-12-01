// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { describe, expect, it, vi } from 'vitest';

import { ProfileAffiliationsComponent } from '../../profile/affiliations/profile-affiliations.component';
import { AccountWorkHistoryPageComponent } from './account-work-history-page.component';
import { AccountWorkHistoryComponent } from './account-work-history.component';

@Component({ selector: 'lfx-account-work-history', template: '' })
class StubWorkHistoryComponent {
  public readonly workExperienceChanged = output<void>();
  public readonly onAdd = vi.fn();
}

@Component({ selector: 'lfx-profile-affiliations', template: '' })
class StubAffiliationsComponent {
  public readonly hideHeader = input(false);
  public readonly compact = input(false);
  public readonly addWorkExperience = output<void>();
  public readonly refreshWorkExperience = vi.fn();
}

describe('AccountWorkHistoryPageComponent', () => {
  async function render() {
    TestBed.overrideComponent(AccountWorkHistoryPageComponent, {
      remove: { imports: [AccountWorkHistoryComponent, ProfileAffiliationsComponent] },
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
