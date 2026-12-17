// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { VOTE_GROUP_FILTER_MAX } from '@lfx-one/shared/constants';
import { PollType, VoteSort } from '@lfx-one/shared/enums';
import { UiMultiSelectComponent } from '@shared/uikit/multi-select/multi-select.component';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VotesToolbarComponent } from './votes-toolbar.component';

const OPTIONS = [
  { label: 'All Groups', value: null },
  { label: 'Alpha Group', value: 'Alpha Group' },
  { label: 'Beta Group', value: 'Beta Group' },
];

describe('VotesToolbarComponent', () => {
  let fixture: ComponentFixture<VotesToolbarComponent>;
  let emitted: { search: string[]; groups: string[][]; pollType: (PollType | null)[]; sort: VoteSort[]; clearAll: number };

  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const searchField = (): HTMLInputElement => el('votes-toolbar-search')?.querySelector('input') as HTMLInputElement;
  const chips = (): string[] =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="ui-chip-label"]') as NodeListOf<HTMLElement>).map((chip) =>
      (chip.textContent ?? '').replace(/\s+/g, ' ').trim()
    );
  const set = async (inputs: Record<string, unknown>): Promise<void> => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
  };
  const slash = (target: EventTarget = document.body): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
    target.dispatchEvent(event);
    return event;
  };

  beforeEach(async () => {
    // Control RxJS timers before construction schedules the initial debounce; leave Angular scheduling real.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await TestBed.configureTestingModule({ imports: [VotesToolbarComponent] }).compileComponents();
    fixture = TestBed.createComponent(VotesToolbarComponent);
    fixture.componentRef.setInput('groupOptions', OPTIONS);
    emitted = { search: [], groups: [], pollType: [], sort: [], clearAll: 0 };
    const instance = fixture.componentInstance;
    instance.searchChange.subscribe((value) => emitted.search.push(value));
    instance.groupsChange.subscribe((value) => emitted.groups.push(value));
    instance.pollTypeChange.subscribe((value) => emitted.pollType.push(value));
    instance.sortChange.subscribe((value) => emitted.sort.push(value));
    instance.clearAll.subscribe(() => emitted.clearAll++);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it('is a labelled search region with Search, Groups, Voting type and Sort', () => {
    expect(el('votes-toolbar')?.getAttribute('role')).toBe('search');
    expect(searchField().getAttribute('aria-label')).toBe('Search votes');
    expect(el('votes-toolbar-groups')).not.toBeNull();
    expect(el('votes-toolbar-type')?.querySelector('[data-testid="ui-select-trigger"]')?.getAttribute('aria-label')).toBe('Voting type');
    expect(el('votes-toolbar-sort')?.querySelector('[data-testid="ui-select-trigger"]')?.getAttribute('aria-label')).toBe('Sort votes');
    expect(el('votes-toolbar-chips')).toBeNull();
  });

  it('offers the groups as a searchable multi-select capped at the filter maximum, without the All Groups row', () => {
    const groups = fixture.debugElement.query((node) => node.componentInstance instanceof UiMultiSelectComponent).componentInstance as UiMultiSelectComponent;
    expect(groups.searchable()).toBe(true);
    expect(groups.maxValues()).toBe(VOTE_GROUP_FILTER_MAX);
    expect((fixture.componentInstance as unknown as { groupChoices: () => { value: string }[] }).groupChoices().map((option) => option.value)).toEqual([
      'Alpha Group',
      'Beta Group',
    ]);
  });

  it('reports the search 300ms after typing stops', async () => {
    searchField().value = 'budget';
    searchField().dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();

    await vi.advanceTimersByTimeAsync(299);
    expect(emitted.search).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(emitted.search).toEqual(['budget']);
  });

  it('keeps a typed trailing space when the host stores the trimmed search, and resets on an external change', async () => {
    searchField().value = 'budget ';
    searchField().dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    await vi.advanceTimersByTimeAsync(300);
    expect(emitted.search).toEqual(['budget ']);

    // The dashboard trims what it stores and passes it back in.
    await set({ search: 'budget' });
    expect(searchField().value).toBe('budget ');

    // Clear all / Clear filters change the host's search to something else: the field follows.
    await set({ search: '' });
    expect(searchField().value).toBe('');
  });

  it.each([
    [false, ['Closing soonest', 'Closing latest', 'Recently closed', 'Newest created', 'Oldest created']],
    [true, ['Closing soonest', 'Lowest turnout', 'Closing latest', 'Recently closed', 'Newest created', 'Oldest created']],
  ])('offers Lowest turnout only when enabled (%s, #6781)', async (offerLowestTurnout, labels) => {
    await set({ offerLowestTurnout });

    expect((fixture.componentInstance as unknown as { sortOptions: () => { label: string }[] }).sortOptions().map((option) => option.label)).toEqual(labels);
  });

  it('reports a picked voting type, All Voting Types as null, and a picked sort', () => {
    const toolbar = fixture.componentInstance as unknown as { onPollTypeChange(value: string | null): void; onSortChange(value: string | null): void };

    toolbar.onPollTypeChange(PollType.MAJORITY);
    toolbar.onPollTypeChange('all');
    expect(emitted.pollType).toEqual([PollType.MAJORITY, null]);

    toolbar.onSortChange(VoteSort.CREATED_NEWEST);
    toolbar.onSortChange(null);
    expect(emitted.sort).toEqual([VoteSort.CREATED_NEWEST]);
  });

  it('shows a chip per group and the voting type, each removable', async () => {
    await set({ groups: ['Alpha Group', 'Beta Group'], pollType: PollType.MAJORITY });

    expect(chips()).toEqual(['Group Alpha Group', 'Group Beta Group', 'Type Majority vote']);

    const dismiss = fixture.nativeElement.querySelectorAll('[data-testid="ui-chip-dismiss"]') as NodeListOf<HTMLButtonElement>;
    dismiss[0].click();
    dismiss[2].click();

    expect(emitted.groups).toEqual([['Beta Group']]);
    expect(emitted.pollType).toEqual([null]);
  });

  it('clears all filters and moves focus to the search', async () => {
    await set({ groups: ['Alpha Group'] });

    (el('votes-toolbar-clear-all')?.querySelector('button') as HTMLButtonElement).click();

    expect(emitted.clearAll).toBe(1);
    expect(document.activeElement).toBe(searchField());
  });

  it.each(['', 'old search'])('drops pending search on Clear all when the applied search is %j', async (search) => {
    await set({ search, groups: ['Alpha Group'], pollType: PollType.MAJORITY });
    fixture.componentInstance.clearAll.subscribe(() => {
      fixture.componentRef.setInput('search', '');
      fixture.componentRef.setInput('groups', []);
      fixture.componentRef.setInput('pollType', null);
    });
    searchField().value = 'budget';
    searchField().dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    await vi.advanceTimersByTimeAsync(299);

    (el('votes-toolbar-clear-all')?.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await vi.advanceTimersByTimeAsync(601);

    expect(searchField().value).toBe('');
    expect(chips()).toEqual([]);
    expect(emitted.clearAll).toBe(1);
    expect(emitted.search).toEqual([]);
    expect(document.activeElement).toBe(searchField());
  });

  it('focuses the search on /, but not while typing in a field or inside a dialog', () => {
    const event = slash();
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(searchField());
    searchField().blur();

    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();
    expect(slash(field).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(field);
    field.remove();

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const inside = document.createElement('button');
    dialog.appendChild(inside);
    document.body.appendChild(dialog);
    expect(slash(inside).defaultPrevented).toBe(false);
    dialog.remove();

    // PrimeNG's modal drawer (the vote-cast drawer) renders role="complementary", not a dialog role.
    const drawer = document.createElement('div');
    drawer.setAttribute('role', 'complementary');
    drawer.className = 'p-drawer';
    const drawerButton = document.createElement('button');
    drawer.appendChild(drawerButton);
    document.body.appendChild(drawer);
    drawerButton.focus();
    expect(slash(drawerButton).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(drawerButton);
    drawer.remove();
  });

  it('ignores / with a modifier key', () => {
    const event = new KeyboardEvent('keydown', { key: '/', ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });
});
