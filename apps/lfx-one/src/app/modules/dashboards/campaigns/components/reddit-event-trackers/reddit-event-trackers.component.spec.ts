// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { beforeEach, describe, expect, it } from 'vitest';

import { RedditEventTrackersComponent } from './reddit-event-trackers.component';

// The rules (types, URL shape, the cap) are tested in campaign-reddit-event-trackers.utils.spec.ts; this spec only checks
// the wiring: add, edit and remove reach the model, a row shows its URL's refusal, and the URL is masked.
describe('RedditEventTrackersComponent', () => {
  let fixture: ComponentFixture<RedditEventTrackersComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const emit = (testId: string, event: string, value: unknown): void => {
    fixture.debugElement.query(By.css(`[data-testid="${testId}"]`)).triggerEventHandler(event, value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [RedditEventTrackersComponent] }).compileComponents();
    fixture = TestBed.createComponent(RedditEventTrackersComponent);
    fixture.componentRef.setInput('trackers', []);
    fixture.detectChanges();
  });

  it('adds, edits and removes a tracker, showing its URL refusal on a masked input', () => {
    emit('reddit-event-trackers-add', 'click', undefined);
    emit('reddit-event-trackers-type-0', 'valueChange', 'VIEW');
    emit('reddit-event-trackers-url-0', 'valueChange', 'http://px.example.org/v');
    expect(fixture.componentInstance.trackers()).toEqual([{ type: 'VIEW', url: 'http://px.example.org/v' }]);
    expect(query('reddit-event-trackers-url-0')?.textContent).toContain('full https://');
    expect(query('reddit-event-trackers-url-0')?.closest('[data-dd-privacy="mask"]')).not.toBeNull();

    emit('reddit-event-trackers-remove-0', 'click', undefined);
    expect(fixture.componentInstance.trackers()).toEqual([]);
  });
});
