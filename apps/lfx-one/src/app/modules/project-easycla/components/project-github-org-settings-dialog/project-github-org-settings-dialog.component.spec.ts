// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PROJECT_GITHUB_REPO_COPY } from '@lfx-one/shared/constants';
import type { ProjectGithubOrgSettingsDialogData } from '@lfx-one/shared/interfaces';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ProjectGithubOrgSettingsDialogComponent, projectGithubOrgSettingsDialogConfig } from './project-github-org-settings-dialog.component';

@Component({ selector: 'lfx-project-github-org-settings-dialog-state', template: '' })
class OrgSettingsDialogStateComponent extends ProjectGithubOrgSettingsDialogComponent {}

describe('ProjectGithubOrgSettingsDialogComponent (#6711)', () => {
  let save: Mock<ProjectGithubOrgSettingsDialogData['save']>;
  let close: ReturnType<typeof vi.fn>;

  const mount = (): OrgSettingsDialogStateComponent => {
    const data: ProjectGithubOrgSettingsDialogData = { organizationName: 'synthetic-org', config: { autoEnabled: true, branchProtectionEnabled: false }, save };
    TestBed.configureTestingModule({
      providers: [
        { provide: DynamicDialogConfig, useValue: projectGithubOrgSettingsDialogConfig(data) },
        { provide: DynamicDialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(OrgSettingsDialogStateComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    save = vi.fn(() => of(undefined));
    close = vi.fn();
  });

  it('starts from the current values with Save disabled', () => {
    const component = mount();

    expect(component['form'].getRawValue()).toEqual({ autoEnabled: true, branchProtectionEnabled: false });
    expect(component['changed']()).toBe(false);
    component['save']();
    expect(save).not.toHaveBeenCalled();
  });

  it('enables Save only while a value differs from the current one', () => {
    const component = mount();

    component['form'].controls.branchProtectionEnabled.setValue(true);
    expect(component['changed']()).toBe(true);
    component['form'].controls.branchProtectionEnabled.setValue(false);
    expect(component['changed']()).toBe(false);
  });

  it('saves both values and closes as saved', () => {
    const component = mount();
    component['form'].controls.autoEnabled.setValue(false);

    component['save']();

    expect(save).toHaveBeenCalledWith({ autoEnabled: false, branchProtectionEnabled: false });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('stays open with an error when the save fails', () => {
    save.mockReturnValue(throwError(() => new Error('down')));
    const component = mount();
    component['form'].controls.autoEnabled.setValue(false);

    component['save']();

    expect(close).not.toHaveBeenCalled();
    expect(component['error']()).toBe(PROJECT_GITHUB_REPO_COPY.saveFailed);
    expect(component['saving']()).toBe(false);
    expect(TestBed.inject(DynamicDialogConfig).closable).toBe(true);
  });

  it('cannot be cancelled or dismissed while a save is running', () => {
    save.mockReturnValue(new Subject<void>());
    const component = mount();
    component['form'].controls.autoEnabled.setValue(false);

    component['save']();
    component['cancel']();

    const config = TestBed.inject(DynamicDialogConfig);
    expect(close).not.toHaveBeenCalled();
    expect(config.closable).toBe(false);
    expect(config.closeOnEscape).toBe(false);
  });

  it('closes as not saved on Cancel', () => {
    mount()['cancel']();
    expect(close).toHaveBeenCalledWith(false);
  });
});
