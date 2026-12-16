// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { GroupsIOMailingList, GroupsIOService, InheritedGroupsIOService } from '@lfx-one/shared/interfaces';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { MessageService } from 'primeng/api';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { MailingListDashboardComponent } from './mailing-list-dashboard.component';

/** Runs the real dashboard's signals without rendering its template, for state-only assertions (unit-test-cost.md). */
@Component({ selector: 'lfx-mailing-list-dashboard-state-only', template: '' })
class StateOnlyMailingListDashboardComponent extends MailingListDashboardComponent {}

describe('MailingListDashboardComponent service visibility', () => {
  const lists = [
    { uid: 'ml-1', group_name: 'general', title: 'General', public: true },
    { uid: 'ml-2', group_name: 'tech', title: 'Tech', public: true },
  ] as GroupsIOMailingList[];
  const service = { uid: 'svc-1' } as GroupsIOService;

  async function createComponent(options: {
    services: GroupsIOService[];
    lists: GroupsIOMailingList[];
    inherited?: InheritedGroupsIOService[];
    canWrite?: boolean;
    stateOnly?: boolean;
    lens?: 'me' | 'project';
    initialMembershipFailure?: boolean;
    persona?: string;
  }) {
    const getServicesByProject = vi.fn(() => of(options.services));
    const getInheritedServices = vi.fn(() => of(options.inherited ?? []));
    const getMailingListsByProject = vi.fn(() => of(options.lists));
    const getMyMailingLists = vi.fn(() => of([]));
    if (options.initialMembershipFailure) {
      getMyMailingLists.mockReturnValueOnce(throwError(() => new Error('Membership lookup failed')));
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ProjectContextService,
          useValue: { activeContext: signal({ uid: 'p-1', slug: 'osaia' }), canWrite: signal(options.canWrite ?? false) },
        },
        {
          provide: MailingListService,
          useValue: {
            getServicesByProject,
            getInheritedServices,
            getMailingListsByProject,
            getMyMailingLists,
            withPendingSelfMemberships: (lists: unknown) => lists,
          },
        },
        {
          provide: PersonaService,
          useValue: {
            personaLoaded: signal(true),
            hasBoardRole: signal(false),
            hasProjectRole: signal(false),
            currentPersona: signal(options.persona ?? 'contributor'),
          },
        },
        { provide: LensService, useValue: { activeLens: signal(options.lens ?? 'project') } },
        { provide: MessageService, useValue: { add: vi.fn() } },
      ],
    });

    if (!options.stateOnly) {
      // Keep the real Retry control for focus checks; shallow-render the other children.
      TestBed.overrideComponent(MailingListDashboardComponent, { set: { imports: [ButtonComponent], schemas: [NO_ERRORS_SCHEMA] } });
    }
    await TestBed.compileComponents();
    const fixture = TestBed.createComponent(options.stateOnly ? StateOnlyMailingListDashboardComponent : MailingListDashboardComponent);
    await fixture.whenStable();
    const component = fixture.componentInstance;
    const element = fixture.nativeElement as HTMLElement;

    if (options.lens !== 'me') {
      expect(getMailingListsByProject).toHaveBeenCalledWith('p-1');
      expect(getServicesByProject).toHaveBeenCalledWith('p-1');
    }
    return { fixture, component, getServicesByProject, getInheritedServices, getMailingListsByProject, getMyMailingLists, element };
  }

  it('shows readable lists when no service is visible to the caller', async () => {
    const { component, getInheritedServices, element } = await createComponent({ services: [], lists });

    expect(getInheritedServices).toHaveBeenCalledWith('p-1');
    expect(component.hasNoServices()).toBe(true);
    expect(component.totalMailingLists()).toBe(2);
    expect(component.showNoServicesState()).toBe(false);
    expect(element.querySelector('lfx-mailing-list-table')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-lists-foundation-stats"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-no-services-card"]')).toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-new-cta"]')).toBeNull();
  });

  it('shows the no-services state when neither a service nor any list is visible', async () => {
    // A failed list fetch also resolves to [] and lands here.
    const { component, element } = await createComponent({ services: [], lists: [] });

    expect(component.showNoServicesState()).toBe(true);
    expect(element.querySelector('[data-testid="mailing-list-no-services-card"]')).not.toBeNull();
    expect(element.querySelector('lfx-mailing-list-table')).toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-new-cta"]')).toBeNull();
  });

  it('keeps the inner empty state path when a service exists but has no lists', async () => {
    const { component, element } = await createComponent({ services: [service], lists: [] });

    expect(component.hasNoServices()).toBe(false);
    expect(component.showNoServicesState()).toBe(false);
    expect(element.querySelector('[data-testid="mailing-list-project-empty-state"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-no-services-card"]')).toBeNull();
  });

  it('hides list creation from writers when no service is visible', async () => {
    const { component, element } = await createComponent({ services: [], lists, canWrite: true });

    expect(component['canCreateMailingList']()).toBe(false);
    expect(element.querySelector('lfx-mailing-list-table')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-new-cta"]')).toBeNull();
  });

  it('allows list creation for writers when a service is visible', async () => {
    const { component, element } = await createComponent({ services: [service], lists, canWrite: true });

    expect(component['canCreateMailingList']()).toBe(true);
    expect(element.querySelector('[data-testid="mailing-list-new-cta"]')).not.toBeNull();
  });

  it('does not look for an inherited service when the project has its own', async () => {
    const { getInheritedServices } = await createComponent({ services: [service], lists: [] });

    expect(getInheritedServices).not.toHaveBeenCalled();
  });

  it('reuses the cached memberships on first load and bypasses the cache on refresh (#6982)', async () => {
    const { component, getMyMailingLists } = await createComponent({ services: [service], lists, stateOnly: true });

    expect(getMyMailingLists).toHaveBeenCalledTimes(1);
    expect(getMyMailingLists).toHaveBeenLastCalledWith({ skipCache: false });

    component.refreshMailingLists();

    expect(getMyMailingLists).toHaveBeenCalledTimes(2);
    expect(getMyMailingLists).toHaveBeenLastCalledWith({ skipCache: true });
  });

  it('distinguishes a failed Me membership lookup from an empty list and retries without the cache', async () => {
    const { fixture, element, getMyMailingLists } = await createComponent({
      services: [service],
      lists: [],
      lens: 'me',
      initialMembershipFailure: true,
    });

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Unable to load your mailing list subscriptions.');
    expect(element.querySelector('[data-testid="mailing-list-me-empty-state"]')).toBeNull();
    expect(element.querySelector('[data-testid="mailing-lists-me-stats"]')).toBeNull();

    const retry = element.querySelector<HTMLButtonElement>('[data-testid="mailing-list-me-retry"] button')!;
    retry.focus();
    retry.click();
    await fixture.whenStable();

    expect(getMyMailingLists).toHaveBeenCalledTimes(2);
    expect(getMyMailingLists).toHaveBeenLastCalledWith({ skipCache: true });
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-me-empty-state"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-lists-me-stats"]')).not.toBeNull();
    expect(document.activeElement).toBe(element.querySelector('[aria-label="Mailing list subscriptions"]'));
  });

  it('tells readers why Join is hidden outside Me and retries without the cache', async () => {
    const { fixture, element, getMyMailingLists, getMailingListsByProject } = await createComponent({
      services: [service],
      lists,
      initialMembershipFailure: true,
    });
    const region = element.querySelector<HTMLElement>('[role="region"]')!;

    expect(element.querySelector('[data-testid="mailing-list-membership-notice"] [role="alert"]')?.textContent).toContain(
      'Unable to check your subscriptions, so Join is hidden.'
    );
    expect(element.querySelector('lfx-mailing-list-table')).not.toBeNull();

    const retry = element.querySelector<HTMLButtonElement>('[data-testid="mailing-list-membership-notice-retry"] button')!;
    retry.focus();
    retry.click();
    await fixture.whenStable();

    expect(getMyMailingLists).toHaveBeenCalledTimes(2);
    expect(getMyMailingLists).toHaveBeenLastCalledWith({ skipCache: true });
    expect(element.querySelector('[data-testid="mailing-list-membership-notice"]')).toBeNull();
    // Only memberships reload: refetching project lists would swap the page for a spinner and drop focus.
    expect(getMailingListsByProject).toHaveBeenCalledTimes(1);
    expect(region.isConnected).toBe(true);
    expect(document.activeElement).toBe(region);
  });

  it('keeps the Join notice off an empty project, where no Join could appear', async () => {
    const { element } = await createComponent({ services: [service], lists: [], initialMembershipFailure: true });

    expect(element.querySelector('[data-testid="mailing-list-project-empty-state"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-membership-notice"]')).toBeNull();
  });

  it('restores focus to the notice Retry after a repeated failure outside Me', async () => {
    const { fixture, element, getMyMailingLists } = await createComponent({ services: [service], lists, initialMembershipFailure: true });
    const pending = new Subject<never[]>();
    getMyMailingLists.mockReturnValueOnce(pending);
    const retry = () => element.querySelector<HTMLButtonElement>('[data-testid="mailing-list-membership-notice-retry"] button')!;
    retry().focus();
    retry().click();
    await fixture.whenStable();

    pending.error(new Error('Still unavailable'));
    await fixture.whenStable();
    expect(document.activeElement).toBe(retry());
  });

  it.each([
    ['maintainers', { canWrite: true }],
    ['board members', { persona: 'board-member' }],
  ])('does not show the Join notice to %s, who never see Join', async (_label, extra) => {
    const { element } = await createComponent({ services: [service], lists, initialMembershipFailure: true, ...extra });

    expect(element.querySelector('[data-testid="mailing-list-membership-notice"]')).toBeNull();
  });

  it('restores focus to Retry after a repeated failure', async () => {
    const { fixture, element, getMyMailingLists } = await createComponent({
      services: [service],
      lists: [],
      lens: 'me',
      initialMembershipFailure: true,
    });
    const pending = new Subject<never[]>();
    getMyMailingLists.mockReturnValueOnce(pending);
    const retry = () => element.querySelector<HTMLButtonElement>('[data-testid="mailing-list-me-retry"] button')!;
    retry().focus();
    retry().click();
    await fixture.whenStable();
    expect(retry()).toBeNull();
    expect(document.activeElement).toBe(element.querySelector('[aria-label="Mailing list subscriptions"]'));

    pending.error(new Error('Still unavailable'));
    await fixture.whenStable();
    expect(document.activeElement).toBe(retry());
  });

  it('allows list creation for writers when only the parent project has a service', async () => {
    const inherited = { uid: 'svc-parent', domain: 'lists.parent.example' } as InheritedGroupsIOService;
    const { component, element } = await createComponent({ services: [], lists: [], inherited: [inherited], canWrite: true });

    expect(component.hasNoServices()).toBe(false);
    expect(component.showNoServicesState()).toBe(false);
    expect(component['canCreateMailingList']()).toBe(true);
    expect(element.querySelector('[data-testid="mailing-list-no-services-card"]')).toBeNull();
    expect(element.querySelector('[data-testid="mailing-list-new-cta"]')).not.toBeNull();
  });
});
