// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { GoogleDemandGenChannel } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { CampaignGoogleDemandGenChannelsComponent } from './campaign-google-demand-gen-channels.component';

// The rules (known channels, at least one, image ads off YouTube in-stream) are tested in
// campaign-google-demand-gen-channels.utils.spec.ts; this spec only checks the wiring: each tick reaches the model, and
// a list the rules refuse shows why.
describe('CampaignGoogleDemandGenChannelsComponent', () => {
  let fixture: ComponentFixture<CampaignGoogleDemandGenChannelsComponent>;
  let model: GoogleDemandGenChannel[] | null;

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  // The checkboxes are uikit wrappers, so their handlers are called directly.
  const call = (name: string, ...args: unknown[]): void => {
    (fixture.componentInstance as unknown as Record<string, (...a: unknown[]) => void>)[name](...args);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [CampaignGoogleDemandGenChannelsComponent] }).compileComponents();
    fixture = TestBed.createComponent(CampaignGoogleDemandGenChannelsComponent);
    fixture.componentInstance.channels.subscribe((value) => (model = value));
    fixture.componentRef.setInput('hasImageAd', true);
    fixture.detectChanges();
  });

  it('starts with every channel, takes unticks in order, says why in-stream alone is refused, and turns off', () => {
    call('onToggle', true);
    expect(model).toEqual(['YOUTUBE_IN_STREAM', 'YOUTUBE_IN_FEED', 'YOUTUBE_SHORTS', 'DISCOVER', 'GMAIL', 'DISPLAY']);

    for (const channel of ['YOUTUBE_IN_FEED', 'YOUTUBE_SHORTS', 'DISCOVER', 'GMAIL', 'DISPLAY']) call('onChannelChange', channel, false);
    expect(model).toEqual(['YOUTUBE_IN_STREAM']);
    expect(el('google-demand-gen-channels-error')?.textContent).toContain('Image ads cannot serve on YouTube in-stream');

    call('onChannelChange', 'GMAIL', true);
    expect(model).toEqual(['YOUTUBE_IN_STREAM', 'GMAIL']);
    expect(el('google-demand-gen-channels-error')).toBeNull();

    call('onToggle', false);
    expect(model).toBeNull();
  });
});
