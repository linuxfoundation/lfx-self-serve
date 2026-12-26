// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FeatureFlagService } from '@services/feature-flag.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { describe, expect, it } from 'vitest';

import { EventsTableComponent } from './events-table.component';

import type { EventsResponse, FoundationEvent } from '@lfx-one/shared/interfaces';

const event = (id: string, hasWorkspace = false): FoundationEvent => ({
  id,
  name: `Event ${id}`,
  category: null,
  url: 'https://example.org',
  registrationUrl: null,
  date: 'Apr 28, 2027',
  location: 'Somewhere',
  status: 'Active',
  isPast: false,
  attendees: null,
  hasWorkspace,
});

const CVENT = 'lfjF2pAJZ9AeKwPl9i';
const GATEWAZE = 'gatewaze_0b6f2c1e-1111-2222-3333-444455556666';
const COMMUNITY = '566_46_a092M00001JV3GBQA1';

/** `withWorkspace` is what the server marked `hasWorkspace`; the table never guesses it from the id. */
function render(options: {
  selectedSlug?: string | null;
  flag?: boolean;
  canView?: boolean;
  ids: string[];
  isPast?: boolean;
  withWorkspace?: string[];
  servedOnly?: boolean;
}): HTMLElement {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(options.flag ?? true) } },
      { provide: ProjectContextService, useValue: { selectedFoundation: () => (options.selectedSlug ? { slug: options.selectedSlug } : null) } },
      { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => options.canView ?? true } },
    ],
  });
  const fixture = TestBed.createComponent(EventsTableComponent);
  const response: EventsResponse = {
    data: options.ids.map((id) => ({
      ...event(id, (options.withWorkspace ?? [CVENT]).includes(id)),
      ...(options.servedOnly ? { servedOnly: true as const, url: '', status: null } : {}),
    })),
    total: options.ids.length,
    offset: 0,
    pageSize: 10,
  };
  fixture.componentRef.setInput('eventsResponse', response);
  fixture.componentRef.setInput('isPastEvents', options.isPast ?? false);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`);
const nameLink = (el: HTMLElement, id: string) => q(el, `event-name-${id}`) as HTMLAnchorElement;
const actionButton = (el: HTMLElement, id: string) => q(el, `event-action-button-${id}`);

describe('EventsTableComponent row links', () => {
  describe('an event with a workspace', () => {
    it('carries the selected foundation as the project, not a stale one from the address', () => {
      const el = render({ ids: [CVENT], selectedSlug: 'foundation-b' });

      expect(nameLink(el, CVENT).getAttribute('href')).toContain('project=foundation-b');
    });

    it('opens the workspace from its name, in the app, with no separate Workspace sub-link', () => {
      const el = render({ ids: [CVENT] });

      expect(nameLink(el, CVENT).getAttribute('href')).toContain(`/foundation/events/${CVENT}`);
      expect(nameLink(el, CVENT).getAttribute('target')).toBeNull();
      expect(q(el, `event-workspace-link-${CVENT}`)).toBeNull();
      expect(nameLink(el, CVENT).querySelector('.fa-arrow-up-right-from-square')).toBeNull();
    });

    it('has a primary Workspace button into the workspace, and a secondary Event page button, on an upcoming row', () => {
      const el = render({ ids: [CVENT] });
      const workspace = q(el, `event-workspace-button-${CVENT}`)!;
      const page = actionButton(el, CVENT)!;

      expect(workspace.textContent).toContain('Workspace');
      expect(workspace.querySelector('a')?.getAttribute('href')).toContain(`/foundation/events/${CVENT}`);
      expect(workspace.querySelector('a')?.getAttribute('target')).not.toBe('_blank');
      expect(page.textContent).toContain('Event page');
      expect(page.textContent).not.toContain('View Details');
      expect(page.innerHTML).toContain('fa-arrow-up-right-from-square');
      expect(page.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
    });

    it('has a primary View Recap button into the workspace, and a secondary Event page button, on a past row', () => {
      const el = render({ ids: [CVENT], isPast: true });
      const recap = q(el, `event-workspace-button-${CVENT}`)!;

      expect(recap.textContent).toContain('View Recap');
      expect(recap.textContent).not.toContain('Workspace');
      expect(recap.querySelector('a')?.getAttribute('href')).toContain(`/foundation/events/${CVENT}`);
      expect(actionButton(el, CVENT)?.textContent).toContain('Event page');
      expect(actionButton(el, CVENT)?.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
    });
  });

  describe.each([
    ['a Gatewaze row', GATEWAZE],
    ['a community-calendar row', COMMUNITY],
  ])('%s, which has no workspace', (_label, id) => {
    it('opens the public page from its name, in a new tab, with an external icon', () => {
      const el = render({ ids: [id] });

      expect(nameLink(el, id).getAttribute('href')).toBe('https://example.org');
      expect(nameLink(el, id).getAttribute('target')).toBe('_blank');
      expect(nameLink(el, id).querySelector('.fa-arrow-up-right-from-square')).not.toBeNull();
    });

    it('has View event in the action column and no workspace link anywhere', () => {
      const el = render({ ids: [id] });

      expect(actionButton(el, id)?.textContent).toContain('View event');
      expect(actionButton(el, id)?.textContent).not.toContain('Event page');
      expect(actionButton(el, id)?.textContent).not.toContain('Workspace');
      expect(q(el, `event-workspace-button-${id}`)).toBeNull();
      expect(el.querySelector('[href*="/foundation/events/"]')).toBeNull();
    });

    it('keeps View Recap to the public page on a past row, as before', () => {
      const el = render({ ids: [id], isPast: true });

      expect(actionButton(el, id)?.textContent).toContain('View Recap');
      expect(actionButton(el, id)?.querySelector('a')?.getAttribute('href')).toBe('https://example.org');
      expect(q(el, `event-workspace-button-${id}`)).toBeNull();
    });
  });

  it.each([
    ['the flag is off', { flag: false, canView: true }],
    ['the viewer cannot see executive dashboards', { flag: true, canView: false }],
  ])('treats a Cvent row like any other, public page only, when %s', (_label, access) => {
    const el = render({ ...access, ids: [CVENT] });

    expect(nameLink(el, CVENT).getAttribute('href')).toBe('https://example.org');
    expect(el.querySelector('[href*="/foundation/events/"]')).toBeNull();
    expect(actionButton(el, CVENT)?.textContent).toContain('View event');
  });

  it('follows the server, not the id: an odd-looking id the server marked links in, a Cvent-shaped one it did not mark does not', () => {
    const el = render({ ids: ['-5', CVENT], withWorkspace: ['-5'] });

    expect(nameLink(el, '-5').getAttribute('href')).toContain('/foundation/events/-5');
    expect(q(el, 'event-workspace-button--5')).not.toBeNull();
    expect(nameLink(el, CVENT).getAttribute('href')).toBe('https://example.org');
    expect(q(el, `event-workspace-button-${CVENT}`)).toBeNull();
  });

  it('never leads a click to the unavailable page: mixed rows link into the app only for the Cvent one', () => {
    const el = render({ ids: [CVENT, GATEWAZE, COMMUNITY] });

    // The Cvent row has two ways in (its name and its Workspace button); the other rows have none.
    expect(el.querySelectorAll('[href*="/foundation/events/"]').length).toBe(2);
    expect(el.querySelectorAll(`[data-testid="event-row-${CVENT}"] [href*="/foundation/events/"]`).length).toBe(2);
  });
});

describe('EventsTableComponent event-service-only rows (#7626)', () => {
  it('keeps every warehouse row of a full page when such rows are pinned above it', () => {
    const ids = Array.from({ length: 10 }, (_, index) => `w${index}`);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: FeatureFlagService, useValue: { getBooleanFlag: () => signal(true) } },
        { provide: ProjectContextService, useValue: { selectedFoundation: () => null } },
        { provide: PersonaService, useValue: { canViewExecutiveDashboards: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(EventsTableComponent);
    const served = { ...event('served', true), servedOnly: true as const };
    fixture.componentRef.setInput('eventsResponse', { data: [served, ...ids.map((id) => event(id))], total: 25, offset: 0, pageSize: 10 });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelectorAll('[data-testid^="event-row-"]')).toHaveLength(11);
    expect(q(el, 'event-row-w9')).not.toBeNull();
  });

  it.each([false, true])('offers only the workspace (past: %s)', (isPast) => {
    const el = render({ ids: [CVENT], servedOnly: true, isPast });

    expect(q(el, `event-workspace-button-${CVENT}`)).not.toBeNull();
    expect(actionButton(el, CVENT)).toBeNull();
    expect(nameLink(el, CVENT).getAttribute('href')).toContain(`/foundation/events/${CVENT}`);
  });

  it('shows the name as text, with no link or button, to someone without the workspace', () => {
    const el = render({ ids: [CVENT], servedOnly: true, canView: false });

    expect(q(el, `event-name-${CVENT}`)?.tagName).toBe('SPAN');
    expect(q(el, `event-workspace-button-${CVENT}`)).toBeNull();
    expect(actionButton(el, CVENT)).toBeNull();
  });
});
