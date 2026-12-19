// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { RedditTargetingListsDraft } from '@lfx-one/shared/interfaces';
import { CampaignService } from '@services/campaign.service';
import { UiComboboxComponent } from '@shared/uikit/combobox/combobox.component';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RedditTargetingListsComponent } from './reddit-targeting-lists.component';

// The rules (prefix, blanks, repeats, caps) are tested in `campaign-reddit-targeting-lists.utils.spec.ts`; these test the wiring.
describe('RedditTargetingListsComponent', () => {
  let fixture: ComponentFixture<RedditTargetingListsComponent>;

  const query = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const lists = (): RedditTargetingListsDraft => fixture.componentInstance.lists();
  // The protected handler, reached the way the template reaches it.
  const add = (key: string, value: string): void => {
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onAdd'](key, value, {
      writeValue: vi.fn(),
    } as unknown as UiComboboxComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    // The search box is only rendered: its service is never called here.
    await TestBed.configureTestingModule({
      imports: [RedditTargetingListsComponent],
      providers: [{ provide: CampaignService, useValue: {} }],
    }).compileComponents();
    fixture = TestBed.createComponent(RedditTargetingListsComponent);
    fixture.componentRef.setInput('lists', { subreddits: ['r/kubernetes'], interests: ['Technology'] });
    fixture.detectChanges();
  });

  it('shows the seeded lists and adds typed entries, a subreddit without its r/', () => {
    expect(query('reddit-targeting-lists-subreddits-r/kubernetes')?.textContent).toContain('r/kubernetes');

    add('subreddits', 'r/devops');
    add('interests', 'Programming');
    expect(lists()).toEqual({ subreddits: ['r/kubernetes', 'devops'], interests: ['Technology', 'Programming'] });
  });

  it('refuses a blank entry and removes one', () => {
    add('interests', '   ');
    expect(query('reddit-targeting-lists-add-error')?.textContent).toContain('Enter a Reddit interest name or id.');

    query('reddit-targeting-lists-interests-remove-Technology')?.click();
    fixture.detectChanges();
    expect(lists().interests).toEqual([]);
  });

  it('with the lookup on, searches interests instead of taking a typed one and adds a pick under its label', () => {
    fixture.componentRef.setInput('lookupEnabled', true);
    fixture.componentRef.setInput('projectSlug', 'tlf');
    fixture.detectChanges();
    expect(query('reddit-targeting-lists-interests-add')).toBeNull();
    expect(query('reddit-targeting-lists-interests-search')).not.toBeNull();
    expect(query('reddit-targeting-lists-subreddits-add')).not.toBeNull();

    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onPick']({ id: 't5_42', label: 'Gaming (t5_42)', entry: 't5_42' });
    fixture.detectChanges();
    expect(lists().interests).toEqual(['Technology', 't5_42']);
    expect(query('reddit-targeting-lists-interests-t5_42')?.textContent).toContain('Gaming (t5_42)');

    // A pick the list already holds in another case names the held chip (#7503).
    (fixture.componentInstance as unknown as Record<string, (...args: unknown[]) => void>)['onPick']({
      id: 'technology',
      label: 'Tech (technology)',
      entry: 'technology',
    });
    fixture.detectChanges();
    expect(lists().interests).toEqual(['Technology', 't5_42']);
    expect(query('reddit-targeting-lists-interests-Technology')?.textContent).toContain('Tech (technology)');
  });
});
