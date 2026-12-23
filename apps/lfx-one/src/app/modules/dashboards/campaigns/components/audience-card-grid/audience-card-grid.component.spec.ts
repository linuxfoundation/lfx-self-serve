// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { AUDIENCE_SIGNAL_GROUPS, AUDIENCE_SIGNAL_INFO, AUDIENCE_SIGNAL_ORDER } from '@lfx-one/shared/constants';
import type { AudienceCardBucket, AudienceDiscoveredList } from '@lfx-one/shared/interfaces';

import { AudienceCardGridComponent } from './audience-card-grid.component';

function list(overrides: Partial<AudienceDiscoveredList> = {}): AudienceDiscoveredList {
  return {
    listId: '101',
    name: 'Synthetic Summit 2026 - Registrants',
    signal: 'event_registration',
    size: 1200,
    reason: 'Name matches the event and the filter selects on registration.',
    listType: 'DYNAMIC',
    hubspotUrl: 'https://app.hubspot.com/contacts/1/objectLists/101',
    ...overrides,
  };
}

function bucket(signal: AudienceCardBucket['signal'], lists: AudienceDiscoveredList[]): AudienceCardBucket {
  return {
    signal,
    label: AUDIENCE_SIGNAL_INFO[signal].label,
    description: AUDIENCE_SIGNAL_INFO[signal].description,
    accentClass: AUDIENCE_SIGNAL_INFO[signal].accentClass,
    lists,
  };
}

describe('AudienceCardGridComponent', () => {
  let fixture: ComponentFixture<AudienceCardGridComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AudienceCardGridComponent] }).compileComponents();
    fixture = TestBed.createComponent(AudienceCardGridComponent);
  });

  function host(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function render(buckets: AudienceCardBucket[], extra: { selectedIds?: ReadonlySet<string>; disabled?: boolean } = {}): void {
    fixture.componentRef.setInput('buckets', buckets);
    fixture.componentRef.setInput('selectedIds', extra.selectedIds ?? new Set<string>());
    fixture.componentRef.setInput('disabled', extra.disabled ?? false);
    fixture.detectChanges();
  }

  it('files every signal under exactly one section', () => {
    // A signal in no section is discovered, held in state and never rendered.
    const grouped = AUDIENCE_SIGNAL_GROUPS.flatMap((group) => group.signals);

    expect([...grouped].sort()).toEqual([...AUDIENCE_SIGNAL_ORDER].sort());
  });

  it("gathers the event's own lists under one heading, opt-ins under another, and the rest last", () => {
    render([
      bucket('uncertain', [list({ listId: '901', signal: 'uncertain' })]),
      bucket('lf_newsletter_opt_in', [list({ listId: '401', signal: 'lf_newsletter_opt_in' })]),
      bucket('page_view', [list({ listId: '201', signal: 'page_view' })]),
      bucket('event_registration', [list()]),
      bucket('last_sent', []),
    ]);

    const sections = [...host().querySelectorAll('[data-testid^="audience-card-grid-group-"]')];
    expect(sections.map((section) => section.getAttribute('data-testid'))).toEqual([
      'audience-card-grid-group-event',
      'audience-card-grid-group-opt_ins',
      'audience-card-grid-group-other',
    ]);
    expect(sections[0].querySelector('h4')?.textContent?.trim()).toBe('This event');
    expect([...sections[0].querySelectorAll('[data-testid^="audience-bucket-"]')].map((card) => card.getAttribute('data-testid'))).toEqual([
      'audience-bucket-event_registration',
      'audience-bucket-page_view',
    ]);
  });

  it('drops a section with nothing in it', () => {
    render([bucket('event_registration', [list()]), bucket('project_opt_in', []), bucket('uncertain', [])]);

    expect(host().querySelector('[data-testid="audience-card-grid-group-event"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="audience-card-grid-group-opt_ins"]')).toBeNull();
    expect(host().querySelector('[data-testid="audience-card-grid-group-other"]')).toBeNull();
  });

  it('hides buckets that classified nothing rather than rendering nine empty cards', () => {
    // The container always builds all nine buckets from AUDIENCE_SIGNAL_ORDER, so filtering to the
    // populated ones is this component's job. Without it, a discovery that found two lists renders
    // seven empty cards and the two real results are lost in them.
    render([bucket('event_registration', [list()]), bucket('page_view', []), bucket('uncertain', [])]);

    expect(host().querySelector('[data-testid="audience-bucket-event_registration"]')).not.toBeNull();
    expect(host().querySelector('[data-testid="audience-bucket-page_view"]'), 'an empty bucket was rendered').toBeNull();
  });

  it('shows the empty state when every bucket is empty', () => {
    render([bucket('event_registration', []), bucket('uncertain', [])]);

    expect(host().querySelector('[data-testid="audience-card-grid-empty"]')).not.toBeNull();
  });

  it('renders `uncertain` as a real bucket instead of dropping it', () => {
    // `uncertain` is the classifier's fallback. Hiding it would silently discard lists the
    // classifier could not place -- exactly the lists that need an operator's eyes.
    render([bucket('uncertain', [list({ listId: '999', signal: 'uncertain', name: 'Synthetic - Ambiguous' })])]);

    expect(host().querySelector('[data-testid="audience-bucket-uncertain"]')).not.toBeNull();
  });

  it('emits the list id on toggle and stays silent when disabled', () => {
    const emitted: string[] = [];
    render([bucket('event_registration', [list()])]);
    fixture.componentInstance.toggleList.subscribe((id) => emitted.push(id));

    const toggle = host().querySelector<HTMLElement>('[data-testid="audience-card-grid-toggle-101"]');
    toggle?.click();
    expect(emitted).toEqual(['101']);

    // Degraded mode disables every write action; a toggle that still emitted would let the
    // container build a selection it cannot compose.
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    toggle?.click();
    expect(emitted, 'a disabled toggle still emitted').toEqual(['101']);
  });

  it('emits the list id on Exclude, reads as on once excluded, and stays silent when disabled', () => {
    const excluded: string[] = [];
    render([bucket('event_registration', [list()])]);
    fixture.componentInstance.toggleExclude.subscribe((id) => excluded.push(id));

    const exclude = (): HTMLElement | null => host().querySelector<HTMLElement>('[data-testid="audience-card-grid-exclude-101"]');
    expect(exclude()?.getAttribute('aria-pressed')).toBe('false');
    exclude()?.click();
    expect(excluded).toEqual(['101']);

    // The container owns the excluded set; once it feeds the id back, the button must read as on.
    fixture.componentRef.setInput('excludedIds', new Set<string>(['101']));
    fixture.detectChanges();
    expect(exclude()?.getAttribute('aria-pressed')).toBe('true');
    expect(exclude()?.textContent?.trim()).toBe('Excluded');

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    exclude()?.click();
    expect(excluded, 'a disabled Exclude still emitted').toEqual(['101']);
  });

  it('renders "size unknown" rather than "0 contacts" for a list with no reported size', () => {
    // HubSpot omits size on some search results. "0 contacts" reads as "this list is empty",
    // which is the opposite of what an absent size means.
    render([bucket('event_registration', [list({ size: undefined })])]);

    const text = host().textContent ?? '';
    expect(text).toContain('size unknown');
    expect(text).not.toContain('0 contacts');
  });

  it('links to HubSpot only when the list has a URL', () => {
    // A blank URL renders href="", which opens this app instead of the list.
    render([bucket('event_registration', [list(), list({ listId: '102', hubspotUrl: '' })])]);

    const link = host().querySelector<HTMLAnchorElement>('[data-testid="audience-card-grid-link-101"]');
    expect(link?.getAttribute('href')).toBe('https://app.hubspot.com/contacts/1/objectLists/101');
    expect(host().querySelector('[data-testid="audience-card-grid-link-102"]'), 'a blank URL rendered a link back to this app').toBeNull();
  });

  describe('select all / clear', () => {
    it('emits every shown list that is neither included nor excluded, and clears only included ones', () => {
      const selected: string[][] = [];
      const cleared: string[][] = [];
      fixture.componentInstance.selectAll.subscribe((refs) => selected.push(refs.map((r) => r.listId)));
      fixture.componentInstance.clearAll.subscribe((ids) => cleared.push(ids));
      fixture.componentRef.setInput('excludedIds', new Set(['102']));
      render([bucket('event_registration', [list(), list({ listId: '102' }), list({ listId: '103' })])], { selectedIds: new Set(['101']) });

      host().querySelector<HTMLButtonElement>('[data-testid="audience-card-grid-select-all"]')?.click();
      host().querySelector<HTMLButtonElement>('[data-testid="audience-card-grid-clear"]')?.click();

      expect(selected, 'an excluded list is never swept into Include').toEqual([['103']]);
      expect(cleared).toEqual([['101']]);
    });

    it('does nothing while disabled', () => {
      const selected: unknown[] = [];
      fixture.componentInstance.selectAll.subscribe((refs) => selected.push(refs));
      render([bucket('event_registration', [list()])], { disabled: true });

      host().querySelector<HTMLButtonElement>('[data-testid="audience-card-grid-select-all"]')?.click();

      expect(selected).toEqual([]);
    });
  });

  it('never sweeps uncertain lists into Include with Select all', () => {
    const selected: string[][] = [];
    fixture.componentInstance.selectAll.subscribe((refs) => selected.push(refs.map((r) => r.listId)));
    render([bucket('event_registration', [list()]), bucket('uncertain', [list({ listId: '888', name: 'LF Global Opt-Outs', signal: 'uncertain' })])]);

    host().querySelector<HTMLButtonElement>('[data-testid="audience-card-grid-select-all"]')?.click();

    expect(selected).toEqual([['101']]);
  });
});
