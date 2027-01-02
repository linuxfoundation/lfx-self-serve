// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { CampaignOptionGroupView } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignOptionGroupComponent } from './campaign-option-group.component';

@Component({
  selector: 'lfx-option-group-host',
  imports: [CampaignOptionGroupComponent],
  template: `<lfx-campaign-option-group title="Who sees the ads" [view]="view()"><input data-testid="inside" /></lfx-campaign-option-group>`,
})
class HostComponent {
  public readonly view = signal<CampaignOptionGroupView>({ shown: true, changed: [], problem: false });
}

/** Wiring only: what counts as changed and the wording are tested in campaign-option-group.utils.spec.ts. */
describe('CampaignOptionGroupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  const details = (): HTMLDetailsElement => fixture.nativeElement.querySelector('details');

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  it('starts closed with its content kept, opens on a problem, and stays open once it is fixed', () => {
    expect(details().open).toBe(false);
    expect(details().querySelector('[data-testid="inside"]')).not.toBeNull();
    expect(details().textContent).toContain('Using defaults');

    fixture.componentInstance.view.set({ shown: true, changed: ['Devices'], problem: true });
    fixture.detectChanges();
    expect(details().open).toBe(true);
    expect(details().textContent).toContain('Needs a fix. Set: Devices');
    details().dispatchEvent(new Event('toggle'));

    fixture.componentInstance.view.set({ shown: true, changed: ['Devices'], problem: false });
    fixture.detectChanges();
    expect(details().open).toBe(true);
  });
});
