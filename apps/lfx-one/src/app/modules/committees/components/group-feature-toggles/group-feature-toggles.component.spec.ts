// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FormControl, FormGroup } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { COMMITTEE_SETTINGS_FEATURES } from '@lfx-one/shared/constants';
import { describe, expect, it } from 'vitest';

import { GroupFeatureTogglesComponent } from './group-feature-toggles.component';

describe('GroupFeatureTogglesComponent', () => {
  async function render(category: string | null) {
    const form = new FormGroup(Object.fromEntries(COMMITTEE_SETTINGS_FEATURES.map((feature) => [feature.key, new FormControl(false)])));
    const fixture = TestBed.createComponent(GroupFeatureTogglesComponent);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('category', category);
    fixture.componentRef.setInput('testIdPrefix', 'test');
    await fixture.whenStable();
    const row = (key: string) => fixture.nativeElement.querySelector(`[data-testid="test-feature-${key}"]`) as HTMLElement | null;
    return { fixture, form, row };
  }

  it('shows Board-only features to Board groups only', async () => {
    expect((await render('Working Group')).row('members_can_view_social_listening')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render('Board')).row('members_can_view_social_listening')).not.toBeNull();
  });

  it('fills the tile and the icon when a feature turns on', async () => {
    const { fixture, form, row } = await render('Working Group');
    const tile = () => row('enable_voting')?.querySelector('span[aria-hidden="true"]');
    expect(tile()?.className).toContain('grayscale');

    form.controls['enable_voting'].setValue(true);
    await fixture.whenStable();
    expect(tile()?.className).toContain('bg-emerald-600');
    expect(tile()?.querySelector('i')?.className).toContain('fa-solid');
  });
});
