// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import type { OrgClaGroup } from '@lfx-one/shared/interfaces';
import { describe, expect, it, vi } from 'vitest';

import { OrgEasyclaCardComponent } from './org-easycla-card.component';

describe('OrgEasyclaCardComponent', () => {
  function claGroup(overrides: Partial<OrgClaGroup> = {}): OrgClaGroup {
    return {
      id: 'signature-uuid-1',
      claGroupName: 'Nimbus Foundation CLA',
      claGroupId: 'cla-group-uuid-1',
      foundationName: 'Nimbus Foundation',
      projects: [{ projectName: 'Cascade' }, { projectName: 'Driftwood' }],
      signed: true,
      status: 'signed',
      needsClaManager: false,
      claManagersCount: 2,
      viewerIsClaManager: false,
      ...overrides,
    };
  }

  async function render(group: OrgClaGroup, canEditCompany = false): Promise<ComponentFixture<OrgEasyclaCardComponent>> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [OrgEasyclaCardComponent],
      providers: [provideNoopAnimations()],
    }).compileComponents();

    const fixture = TestBed.createComponent(OrgEasyclaCardComponent);
    fixture.componentRef.setInput('claGroup', group);
    fixture.componentRef.setInput('canEditCompany', canEditCompany);
    fixture.detectChanges();
    return fixture;
  }

  function textOf(fixture: ComponentFixture<OrgEasyclaCardComponent>, id: string): string | undefined {
    return fixture.nativeElement.querySelector(`[data-testid="${id}"]`)?.textContent?.trim();
  }

  function coverageLink(fixture: ComponentFixture<OrgEasyclaCardComponent>): HTMLButtonElement | null {
    return fixture.nativeElement.querySelector('[data-testid="org-easycla-card-coverage-link"]');
  }

  function allText(fixture: ComponentFixture<OrgEasyclaCardComponent>, id: string): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`)).map((el) => (el as HTMLElement).textContent?.trim() ?? '');
  }

  describe('view only', () => {
    function viewOnlyPill(fixture: ComponentFixture<OrgEasyclaCardComponent>): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="org-easycla-card-view-only"]');
    }

    it('marks a signed CCLA the viewer is not a CLA Manager of', async () => {
      const fixture = await render(claGroup({ viewerIsClaManager: false }));

      expect(viewOnlyPill(fixture)?.textContent?.trim()).toBe('View only');
    });

    it('leaves a CCLA the viewer manages unmarked', async () => {
      const fixture = await render(claGroup({ viewerIsClaManager: true }));

      expect(viewOnlyPill(fixture)).toBeNull();
    });

    it('leaves an unsigned agreement unmarked, since anyone may start signing it', async () => {
      const fixture = await render(claGroup({ signed: false, status: 'not-started', viewerIsClaManager: false }));

      expect(viewOnlyPill(fixture)).toBeNull();
    });

    it('leaves a CCLA with no CLA Manager unmarked for someone who can edit the company', async () => {
      const fixture = await render(claGroup({ viewerIsClaManager: false, claManagersCount: 0 }), true);

      expect(viewOnlyPill(fixture)).toBeNull();
    });

    it('marks a CCLA with no CLA Manager for someone who cannot edit the company', async () => {
      const fixture = await render(claGroup({ viewerIsClaManager: false, claManagersCount: 0 }));

      expect(viewOnlyPill(fixture)).not.toBeNull();
    });

    it('marks a signed agreement that is also sanctioned, which is no less read-only', async () => {
      const fixture = await render(claGroup({ status: 'sanctioned', viewerIsClaManager: false }));

      expect(viewOnlyPill(fixture)).not.toBeNull();
    });
  });

  describe('identity', () => {
    it('names the CLA Group', async () => {
      const fixture = await render(claGroup());

      expect(textOf(fixture, 'org-easycla-card-title')).toBe('Nimbus Foundation CLA');
    });

    // The page it sits on has one `h1` and nothing else at level 2 while the grid is rendered, so
    // an `h3` here would make a screen reader step h1 → h3 past a level that names nothing.
    it('titles the card at the level below the page heading', async () => {
      const fixture = await render(claGroup());

      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-card-title"]')?.tagName).toBe('H2');
    });

    it('shows the signing entity when the server sent one', async () => {
      const fixture = await render(claGroup({ signingEntityName: 'Vertex Robotics GmbH', status: 'signed' }));

      expect(textOf(fixture, 'org-easycla-card-signing-entity')).toBe('Signed by Vertex Robotics GmbH');
    });

    // The subline is a claim of its own, sitting under the status pill. Saying "Signed by" beneath
    // a pill reading "Not started" makes the card deny and affirm the same agreement at once.
    it('does not say the entity signed when the agreement is not signed', async () => {
      const fixture = await render(claGroup({ signingEntityName: 'Vertex Robotics GmbH', status: 'not-started' }));

      expect(textOf(fixture, 'org-easycla-card-signing-entity')).toBe('Signing entity: Vertex Robotics GmbH');
      expect(textOf(fixture, 'org-easycla-card-signing-entity')).not.toContain('Signed by');
    });

    // Sanctioned is what the status collapses to when an agreement is both signed and sanctioned,
    // so it carries no signedness of its own and the subline must not supply one.
    it('stays non-committal about signing on a sanctioned agreement', async () => {
      const fixture = await render(claGroup({ signingEntityName: 'Vertex Robotics GmbH', status: 'sanctioned' }));

      expect(textOf(fixture, 'org-easycla-card-signing-entity')).not.toContain('Signed by');
    });

    // The server suppresses it when it matches the organization's own name, which is the common
    // case — repeating the page title under every heading is noise.
    it('shows no signing-entity subline when the server omitted it', async () => {
      const fixture = await render(claGroup({ signingEntityName: undefined }));

      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-card-signing-entity"]')).toBeNull();
    });
  });

  describe('coverage', () => {
    it('names the project directly when the CLA Group covers exactly one', async () => {
      const fixture = await render(claGroup({ projects: [{ projectName: 'Cascade' }] }));

      expect(allText(fixture, 'org-easycla-card-coverage')).toEqual(['Cascade']);
    });

    it('names the foundation and counts the projects when it covers several', async () => {
      const fixture = await render(claGroup());

      expect(allText(fixture, 'org-easycla-card-coverage')).toEqual(['Nimbus Foundation']);
      expect(allText(fixture, 'org-easycla-card-coverage-link')).toEqual(['Covers 2 projects']);
    });

    it('falls back to the count alone when the foundation is unknown', async () => {
      const fixture = await render(claGroup({ foundationName: undefined }));

      expect(allText(fixture, 'org-easycla-card-coverage')).toEqual([]);
      expect(allText(fixture, 'org-easycla-card-coverage-link')).toEqual(['Covers 2 projects']);
    });

    // The foundation-wide case. The source omits the entry whose project is the foundation itself,
    // so an agreement covering a whole foundation arrives with no projects at all — showing nothing
    // would hide the only coverage it has, on the card whose search can match that very name.
    it('names the foundation when the agreement covers it and carries no projects', async () => {
      const fixture = await render(claGroup({ projects: [], foundationName: 'Nimbus Foundation' }));

      expect(allText(fixture, 'org-easycla-card-coverage')).toEqual(['Nimbus Foundation']);
    });

    it('renders no coverage element when neither a project nor a foundation is known', async () => {
      const fixture = await render(claGroup({ projects: [], foundationName: undefined }));

      expect(allText(fixture, 'org-easycla-card-coverage')).toEqual([]);
    });

    // Only the projects count is a control. An activatable foundation name promises a list of what
    // the foundation holds and would open the list of what this one agreement covers instead.
    it('renders every chip but the projects count as static text', async () => {
      const fixture = await render(claGroup());
      const chips = fixture.nativeElement.querySelectorAll('[data-testid="org-easycla-card-coverage"]');

      expect(chips).toHaveLength(1);
      for (const chip of chips) {
        expect((chip as HTMLElement).tagName).toBe('SPAN');
        expect((chip as HTMLElement).querySelector('a, button')).toBeNull();
      }
    });

    it('asks the page to show the covered projects when the count is activated', async () => {
      const fixture = await render(claGroup());
      const asked = vi.fn();
      fixture.componentInstance.coverageRequested.subscribe(asked);

      coverageLink(fixture)?.click();

      expect(asked).toHaveBeenCalledOnce();
    });

    // The list overlays each card with a stretched link whose container turns pointer events off.
    // Without this the chip is unclickable for a mouse user while still looking like a control.
    it('re-enables pointer events on the chip the stretched link would otherwise swallow', async () => {
      const fixture = await render(claGroup());

      expect(coverageLink(fixture)?.className).toContain('pointer-events-auto');
    });

    it('says what activating the chip does, not just what it counts', async () => {
      const fixture = await render(claGroup());

      expect(coverageLink(fixture)?.getAttribute('aria-label')).toBe('Covers 2 projects — show the projects this agreement covers');
    });

    it('offers no control when the single covered project is already named', async () => {
      const fixture = await render(claGroup({ projects: [{ projectName: 'Cascade' }] }));

      expect(coverageLink(fixture)).toBeNull();
    });

    it('offers no control when the agreement covers a foundation and carries no projects', async () => {
      const fixture = await render(claGroup({ projects: [], foundationName: 'Nimbus Foundation' }));

      expect(coverageLink(fixture)).toBeNull();
    });
  });

  describe('status', () => {
    it('reads as signed for an ordinary agreement', async () => {
      const fixture = await render(claGroup({ status: 'signed' }));

      expect(textOf(fixture, 'org-easycla-card-status')).toContain('Signed');
    });

    it('shows no status pill when the signing entity is flagged', async () => {
      const fixture = await render(claGroup({ status: 'sanctioned' }));

      expect(fixture.nativeElement.querySelector('[data-testid="org-easycla-card-status"]')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Sanctioned');
    });

    // The word matters more than the styling here: an unsigned agreement described as signed
    // is a false statement about the organization's legal position.
    it('reads as not started for an unsigned agreement, never as signed', async () => {
      const fixture = await render(claGroup({ status: 'not-started' }));

      expect(textOf(fixture, 'org-easycla-card-status')).toContain('Not started');
      expect(textOf(fixture, 'org-easycla-card-status')).not.toContain('Signed');
    });
  });

  describe('needs a CLA manager', () => {
    it('carries no indicator for an agreement with no CLA manager', async () => {
      const fixture = await render(claGroup({ needsClaManager: true, claManagersCount: 0 }));

      expect(fixture.nativeElement.textContent).not.toContain('Needs a CLA Manager');
    });
  });

  describe('statistics', () => {
    it('shows the manager count', async () => {
      const fixture = await render(claGroup({ claManagersCount: 3 }));

      expect(textOf(fixture, 'org-easycla-card-manager-count')).toBe('3');
    });

    it('agrees in number with a single manager', async () => {
      const fixture = await render(claGroup({ claManagersCount: 1 }));

      expect(fixture.nativeElement.textContent).toContain('CLA Manager');
      expect(fixture.nativeElement.textContent).not.toContain('CLA Managers');
    });

    it('agrees in number with no managers', async () => {
      const fixture = await render(claGroup({ claManagersCount: 0 }));

      expect(fixture.nativeElement.textContent).toContain('CLA Managers');
    });

    // A CLA service deployment predating the count sends nothing. A zero here would assert the
    // agreement approves nobody — a claim about a company's legal configuration that an absent
    // field cannot support.
    it('shows the approval-entries stat as unavailable rather than as zero', async () => {
      const fixture = await render(claGroup());

      expect(textOf(fixture, 'org-easycla-card-approval-count')).toBe('—');
      expect(textOf(fixture, 'org-easycla-card-approval-count')).not.toBe('0');
      expect(fixture.nativeElement.textContent).toContain('approval entries');
    });

    it('renders a real approval-criteria count when one is supplied', async () => {
      const fixture = await render(claGroup({ approvalCriteriaCount: 7 }));

      expect(textOf(fixture, 'org-easycla-card-approval-count')).toBe('7');
    });

    it('renders a supplied count of zero as zero, not as unavailable', async () => {
      const fixture = await render(claGroup({ approvalCriteriaCount: 0 }));

      expect(textOf(fixture, 'org-easycla-card-approval-count')).toBe('0');
    });

    // Agreement in number, as the manager label beside it already does. Invisible while every
    // value was a placeholder; a populated count of one exposed it.
    it('says "approval entry" for exactly one', async () => {
      const fixture = await render(claGroup({ approvalCriteriaCount: 1 }));

      expect(textOf(fixture, 'org-easycla-card-approval-label')).toBe('approval entry');
    });

    it('says "approval entries" for a count that is not one', async () => {
      const fixture = await render(claGroup({ approvalCriteriaCount: 4 }));

      expect(textOf(fixture, 'org-easycla-card-approval-label')).toBe('approval entries');
    });

    it('keeps the plural when no count is available, since none has been stated', async () => {
      const fixture = await render(claGroup());

      expect(textOf(fixture, 'org-easycla-card-approval-label')).toBe('approval entries');
    });
  });
});
