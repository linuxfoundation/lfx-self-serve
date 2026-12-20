// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DEFAULT_REDDIT_POST_OPTIONS } from '@lfx-one/shared/constants';
import type { RedditPostOptionsOffered } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { RedditPostOptionsComponent } from './reddit-post-options.component';

// The rules (what is offered, what is sent, the display URL checks) are tested in
// campaign-reddit-post-options.utils.spec.ts; this spec only checks the wiring: each control's edit reaches the model, and
// each option shows only where it is offered.
describe('RedditPostOptionsComponent', () => {
  let fixture: ComponentFixture<RedditPostOptionsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const emit = (testId: string, event: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).triggerEventHandler(event, value);
    fixture.detectChanges();
  };

  function render(offered: RedditPostOptionsOffered): void {
    fixture.componentRef.setInput('offered', offered);
    fixture.componentRef.setInput('postOptions', { ...DEFAULT_REDDIT_POST_OPTIONS });
    fixture.detectChanges();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditPostOptionsComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditPostOptionsComponent);
  });

  it('carries each control to the model', () => {
    render({ allowComments: true, displayUrl: true, attributionWindow: true, trafficGoal: true });

    emit('reddit-post-options-allow-comments', 'checkedChange', true);
    emit('reddit-post-options-display-url', 'valueChange', 'https://events.example.org');
    emit('reddit-post-options-attribution-window', 'valueChange', 'SEVEN_DAY_CLICKS');
    emit('reddit-post-options-traffic-goal', 'valueChange', 'LANDING_PAGE_VISIT');

    expect(fixture.componentInstance.postOptions()).toEqual({
      allowComments: true,
      displayUrl: 'https://events.example.org',
      attributionWindow: 'SEVEN_DAY_CLICKS',
      trafficGoal: 'LANDING_PAGE_VISIT',
    });
  });

  it('shows only the offered options, and nothing when none is', () => {
    render({ allowComments: false, displayUrl: false, attributionWindow: true, trafficGoal: false });
    expect(query('reddit-post-options-attribution-window')).not.toBeNull();
    expect(query('reddit-post-options-allow-comments')).toBeNull();
    expect(query('reddit-post-options-traffic-goal')).toBeNull();

    render({ allowComments: false, displayUrl: false, attributionWindow: false, trafficGoal: false });
    expect(query('reddit-post-options')).toBeNull();
  });
});
