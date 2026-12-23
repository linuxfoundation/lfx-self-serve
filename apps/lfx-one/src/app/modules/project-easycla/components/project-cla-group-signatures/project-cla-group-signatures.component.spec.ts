// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { SelectButtonComponent } from '@components/select-button/select-button.component';
import { beforeEach, describe, expect, it } from 'vitest';

import { ProjectCclaSignaturesComponent } from '../project-ccla-signatures/project-ccla-signatures.component';
import { ProjectIclaSignaturesComponent } from '../project-icla-signatures/project-icla-signatures.component';
import { ProjectClaGroupSignaturesComponent } from './project-cla-group-signatures.component';

@Component({ selector: 'lfx-project-icla-signatures', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class IclaListStub {
  public readonly projectUid = input.required<string>();
  public readonly claGroupId = input.required<string>();
  public readonly iclaEnabled = input.required<boolean>();
  public readonly isLfStaff = input.required<boolean>();
}

@Component({ selector: 'lfx-project-ccla-signatures', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class CclaListStub {
  public readonly projectUid = input.required<string>();
  public readonly claGroupId = input.required<string>();
  public readonly cclaEnabled = input.required<boolean>();
  public readonly isLfStaff = input.required<boolean>();
}

@Component({ selector: 'lfx-select-button', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class SelectButtonStub {
  public readonly form = input.required<FormGroup>();
  public readonly control = input.required<string>();
  public readonly options = input<unknown[]>([]);
  public readonly optionLabel = input<string>('label');
  public readonly optionValue = input<string>('value');
}

describe('ProjectClaGroupSignaturesComponent (#6714)', () => {
  beforeEach(() => {
    TestBed.overrideComponent(ProjectClaGroupSignaturesComponent, {
      remove: { imports: [ProjectIclaSignaturesComponent, ProjectCclaSignaturesComponent, SelectButtonComponent] },
      add: { imports: [IclaListStub, CclaListStub, SelectButtonStub] },
    });
  });

  function render(iclaEnabled: boolean, cclaEnabled: boolean): ComponentFixture<ProjectClaGroupSignaturesComponent> {
    const fixture = TestBed.createComponent(ProjectClaGroupSignaturesComponent);
    fixture.componentRef.setInput('projectUid', '00000000-0000-4000-8000-000000000001');
    fixture.componentRef.setInput('claGroupId', '00000000-0000-4000-8000-0000000000c1');
    fixture.componentRef.setInput('iclaEnabled', iclaEnabled);
    fixture.componentRef.setInput('cclaEnabled', cclaEnabled);
    fixture.componentRef.setInput('isLfStaff', true);
    fixture.detectChanges();
    return fixture;
  }

  const shown = (fixture: ComponentFixture<ProjectClaGroupSignaturesComponent>) => {
    const element = fixture.nativeElement as HTMLElement;
    return {
      icla: element.querySelector('lfx-project-icla-signatures') !== null,
      ccla: element.querySelector('lfx-project-ccla-signatures') !== null,
      switch: element.querySelector('[data-testid="project-cla-group-signatures-type"]') !== null,
    };
  };

  it('offers the switch when the group uses both CLA types, opening on Signed ICLAs', () => {
    expect(shown(render(true, true))).toEqual({ icla: true, ccla: false, switch: true });
  });

  it('shows Signed CCLAs when chosen', () => {
    const fixture = render(true, true);

    fixture.debugElement.query(By.directive(SelectButtonStub)).injector.get(SelectButtonStub).form().controls['type'].setValue('ccla');
    fixture.detectChanges();

    expect(shown(fixture)).toEqual({ icla: false, ccla: true, switch: true });
  });

  it('shows only the CCLA list, with no switch, for a CCLA-only group', () => {
    expect(shown(render(false, true))).toEqual({ icla: false, ccla: true, switch: false });
  });

  it('shows only the ICLA list, with no switch, for an ICLA-only group', () => {
    expect(shown(render(true, false))).toEqual({ icla: true, ccla: false, switch: false });
  });

  it('leaves a group with neither type to the ICLA list, which shows its not-enabled state', () => {
    expect(shown(render(false, false))).toEqual({ icla: true, ccla: false, switch: false });
  });
});
